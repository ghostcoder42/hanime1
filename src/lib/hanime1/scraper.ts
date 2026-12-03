/**
 * HTML scraper for hanimeone.me.
 *
 * Site is a server-rendered Laravel app. Watch pages embed signed MP4
 * `<source>` URLs directly — no API, no auth, no HLS for the common case.
 *
 * ⚠️ Hermes (RN's JS engine) does **not** populate `matchAll(...).groups` for
 * named captures the way V8 does. We therefore use **positional** capture
 * groups (`match[1..n]`) exclusively and avoid `.groups`.
 */
import { appendErrorLog } from '@/lib/logs/error-log';
import {
  AppNetworkError,
  classifyHttpStatus,
  classifyTransportError,
  httpErrorDetail,
} from '@/lib/network/errors';
import { buildSearchUrl, buildUrl, endpoints } from './endpoints';
import {
  decode,
  firstMatch,
  forEachMatch,
  parseCard,
  safeDecodeURIComponent,
  stripTags,
} from './html';
import { parseSeries } from './series';
import type { ListResult, VideoDetail, VideoListItem, VideoSource, VideoTag } from './types';

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const FETCH_TIMEOUT_MS = 15_000;

/** Record a failure in the error-log file (see Settings → Error log). */
function logNetworkError(err: AppNetworkError): void {
  void appendErrorLog({
    kind: err.kind,
    status: err.status,
    url: err.url,
    detail: err.detail || err.message,
  });
}

/**
 * Fetch a page as text with a desktop UA + timeout. Failures are classified
 * (timeout / Cloudflare block / offline / site-unreachable / …) into
 * `AppNetworkError`s the UI can render specific messages for, and recorded
 * in the in-app error log — unless `quiet` (background requests a user never
 * asked for).
 */
export async function fetchPage(
  pathOrUrl: string,
  opts: { quiet?: boolean } = {}
): Promise<string> {
  const url = pathOrUrl.startsWith('http') ? pathOrUrl : buildUrl(pathOrUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      const err = new AppNetworkError(classifyHttpStatus(res.status), {
        message: `Request failed (${res.status})`,
        status: res.status,
        url,
        detail: httpErrorDetail({ status: res.status, body }),
      });
      if (!opts.quiet) logNetworkError(err);
      throw err;
    }
    return await res.text();
  } catch (err) {
    if (err instanceof AppNetworkError) throw err;
    const appErr = await classifyTransportError(err, url);
    if (!opts.quiet) logNetworkError(appErr);
    throw appErr;
  } finally {
    clearTimeout(timeout);
  }
}

/** Parse the "next page" / "last page" signals from a search/browse page. */
function parsePagination(
  html: string,
  currentPage: number
): {
  nextPage: number | null;
  lastPage: number | null;
} {
  const hasNext = /aria-label="pagination\.next"/.test(html);
  const pageMatches = html.match(/page=(\d+)/g);
  let lastPage: number | null = null;
  if (pageMatches && pageMatches.length > 0) {
    lastPage = Math.max(...pageMatches.map((s) => Number.parseInt(s.replace('page=', ''), 10)));
  }
  return {
    nextPage: hasNext ? currentPage + 1 : null,
    lastPage,
  };
}

/**
 * Parse a search/browse/home page into items + pagination. The homepage feed
 * (`/search?sort=…`) and genre/search pages (`/search?genre=…`) both wrap every
 * card in a `<a href="watch?v=ID">` anchor, so we extract by anchor — that
 * handles both card layouts (`video-item-container` on home, `home-rows-videos`
 * on search) and naturally skips sponsored ads (their anchors point to an
 * external URL with no `watch?v=` id).
 */
export function parseVideoList(html: string, currentPage = 1): ListResult<VideoListItem> {
  const items: VideoListItem[] = [];
  forEachMatch(html, /<a\s[^>]*href="[^"]*watch\?v=(\d+)[^"]*"[^>]*>([\s\S]*?)<\/a>/g, (m) => {
    const item = parseCard(m[1], m[2]);
    if (item) items.push(item);
  });
  // The site's pagination lies on past-the-end pages: an empty result page
  // still renders `pagination.next` markers (verified live: page 2 of a
  // 1-result search — 0 cards, 3 next markers). Trusting it made the
  // infinite query walk empty pages forever, refetching on every scroll
  // bounce. An empty page is always terminal, whatever the markers claim.
  if (items.length === 0) {
    return { items, nextPage: null, lastPage: null };
  }
  const pagination = parsePagination(html, currentPage);
  return { items, nextPage: pagination.nextPage, lastPage: pagination.lastPage };
}

/** Extract all MP4 `<source>` resolutions from a watch page. */
function parseSources(html: string): VideoSource[] {
  const sources: VideoSource[] = [];
  forEachMatch(html, /<source\s+src="([^"]+)"\s+type="video\/mp4"\s+size="(\d+)">/g, (mm) => {
    const url = mm[1];
    const resolution = Number.parseInt(mm[2], 10);
    if (url) sources.push({ resolution, url });
  });
  // Fallback: some players emit a single source without `size`, or an m3u8.
  if (sources.length === 0) {
    const any = firstMatch(html, /<source\s+src="([^"]+)"/);
    if (any) sources.push({ resolution: 0, url: any });
    const hls = firstMatch(html, /(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/);
    if (hls) sources.push({ resolution: 0, url: hls });
  }
  // Highest resolution first for convenient default selection.
  return sources.sort((a, b) => b.resolution - a.resolution);
}

/**
 * Parse the `single-video-tag` blocks of a watch page. The site renders two
 * kinds of tag links:
 *  - attribute filters:  `/search?tags%5B%5D=巨乳` (label + `<span>(1)</span>` count)
 *  - franchise/character: `/search?query=絕區零` (nested `<span>#</span>` prefix)
 * The brackets arrive percent-encoded (`tags%5B%5D`) and the label wraps
 * extra markup, so we strip tags from the anchor text and derive the kind
 * from the href.
 */
function parseTags(html: string): VideoTag[] {
  const tags: VideoTag[] = [];
  const seen = new Set<string>();
  forEachMatch(
    html,
    /class="single-video-tag[\s\S]*?<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g,
    (m) => {
      const href = m[1] ?? '';
      const label = decode(stripTags(m[2] ?? ''))
        .replace(/^#/, '')
        .replace(/\(\d+\)\s*$/, '')
        .trim();
      let kind: VideoTag['kind'] | null = null;
      let paramValue = '';
      if (/([?&]tags(?:%5B%5D|\[\])=)/.test(href)) {
        kind = 'tag';
        paramValue = href.split(/(?:\?|&)tags(?:%5B%5D|\[\])=/)[1]?.split('&')[0] ?? '';
      } else if (/[?&]query=/.test(href)) {
        kind = 'query';
        paramValue = href.split(/(?:\?|&)query=/)[1]?.split('&')[0] ?? '';
      }
      const name = label || decode(safeDecodeURIComponent(paramValue));
      const key = kind ? `${kind}:${name}` : '';
      if (kind && name && !seen.has(key)) {
        seen.add(key);
        tags.push({ name, kind });
      }
    }
  );
  return tags;
}

/** Parse a `/watch?v=ID` page into a full video detail with stream sources. */
export function parseVideoDetail(html: string, id: string): VideoDetail {
  const ogTitle = firstMatch(html, /<meta\s+property="og:title"\s+content="([^"]*)"/);
  const ogDesc = firstMatch(html, /<meta\s+property="og:description"\s+content="([^"]*)"/);
  const ogImage = firstMatch(html, /<meta\s+property="og:image"\s+content="([^"]*)"/);

  const title =
    firstMatch(html, /id="shareBtn-title"[^>]*>([^<]+)</) ??
    ogTitle ??
    firstMatch(html, /<title>([^<]+)<\/title>/) ??
    '';

  const author = firstMatch(html, /id="video-artist-name"[^>]*>([^<]+)</);
  // The user-page link may be absolute (https://host/user/123) or root-relative.
  const authorId = firstMatch(html, /href="(?:https?:\/\/[^/]*?)?\/user\/(\d+)"/);
  const genre = firstMatch(html, /href="\/search\?genre=([^"&]+)"/);

  // "觀看次數：1.1萬次  2026-07-22"
  const viewsBlock = firstMatch(html, /觀看次數[：:]\s*([^\n<]*)/);
  const uploadedDate = viewsBlock?.match(/(\d{4}-\d{2}-\d{2})/)?.[1];
  const viewsText = viewsBlock?.replace(/\d{4}-\d{2}-\d{2}/, '').trim();

  const likePercent = firstMatch(html, /id="video-like-btn"[\s\S]*?(\d+%)&nbsp;/);

  const description =
    firstMatch(html, /class="video-caption-text[^"]*">([\s\S]*?)<\/div>/) ?? ogDesc;
  const sources = parseSources(html);

  return {
    id,
    title: title.trim(),
    thumbnail: ogImage ?? '',
    thumbnailHi: ogImage,
    author,
    authorId,
    genre: genre ? decode(safeDecodeURIComponent(genre)) : undefined,
    viewsText,
    uploadedDate,
    likePercent,
    description: description ? decode(stripTags(description).trim()) : undefined,
    tags: parseTags(html),
    sources,
    series: parseSeries(html),
  };
}

// ── High-level helpers used by the API layer ──────────────────────────────

export async function fetchVideoList(params: {
  sort?: string;
  query?: string;
  genre?: string;
  tags?: string[];
  broad?: boolean;
  page: number;
}): Promise<ListResult<VideoListItem>> {
  const html = await fetchPage(buildSearchUrl(params));
  return parseVideoList(html, params.page);
}

export async function fetchVideoDetail(
  id: string,
  opts: { quiet?: boolean } = {}
): Promise<VideoDetail> {
  const html = await fetchPage(endpoints.watch(id), opts);
  return parseVideoDetail(html, id);
}

/**
 * Fetch a single page of a user's uploaded videos. The site's `/user/{id}`
 * page renders the same `video-item-container` cards but exposes no pagination
 * markup, so this returns a single (first) page with `nextPage: null`.
 */
export async function fetchUserVideos(id: string): Promise<ListResult<VideoListItem>> {
  const html = await fetchPage(endpoints.user(id));
  return parseVideoList(html, 1);
}

export { buildSearchUrl, buildUrl, endpoints };
