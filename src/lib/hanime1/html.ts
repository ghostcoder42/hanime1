/**
 * Low-level HTML helpers and the video-card parser shared by the page parsers
 * (search/browse lists in ./scraper, the series playlist in ./series).
 *
 * ⚠️ Hermes (RN's JS engine) does **not** populate `matchAll(...).groups` for
 * named captures the way V8 does. Use **positional** capture groups
 * (`match[1..n]`) exclusively and avoid `.groups`.
 */
import type { VideoListItem } from './types';

/** Iterate all regex matches positionally (Hermes-safe; no `.groups`). */
export function forEachMatch(
  input: string,
  pattern: RegExp,
  cb: (m: RegExpExecArray) => void
): void {
  pattern.lastIndex = 0;
  let m = pattern.exec(input);
  while (m !== null) {
    cb(m);
    m = pattern.exec(input);
  }
}

/** Decode the handful of HTML entities the site emits inside text fields. */
export function decodeHTMLEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number.parseInt(dec, 10)));
}

export function decode(text: string): string {
  try {
    return decodeHTMLEntities(text);
  } catch {
    return text;
  }
}

export function stripTags(html: string): string {
  return html.replace(/<[^>]*>/g, '');
}

/** decodeURIComponent that never throws (a stray `%` must not kill the parse). */
export function safeDecodeURIComponent(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function firstMatch(html: string, pattern: RegExp): string | undefined {
  const m = html.match(pattern);
  return m?.[1] ? decode(m[1].trim()) : undefined;
}

/**
 * Parse a single video card from the inner HTML of its wrapping element.
 * Homepage (`/search?sort=…`) cards are rich (`main-thumb`, `duration`,
 * `stat-item`, `subtitle`), genre/search cards (`/search?genre=…`) are
 * minimal (`<img>` + `home-rows-videos-title`), and watch-page playlist
 * entries put the title in `video-title` and the author in `meta-author`,
 * so each field falls through the layouts. Returns null if the markup has no
 * `<img>` (i.e. not actually a card — filters out stray text links).
 */
export function parseCard(id: string, inner: string): VideoListItem | null {
  if (!/<img/i.test(inner)) return null;

  const thumbnail =
    firstMatch(inner, /class="main-thumb"\s+src="([^"]+)"/) ??
    firstMatch(inner, /<img[^>]*src="([^"]+)"/i);

  const title =
    firstMatch(inner, /class="home-rows-videos-title">\s*([^<]+)</) ??
    firstMatch(inner, /class="title">([^<]+)</) ??
    firstMatch(inner, /class="video-title">\s*<a[^>]*>([^<]+)</);

  const duration = firstMatch(inner, /class="duration">\s*([^<]+)</);
  const author =
    firstMatch(inner, /class="subtitle">\s*<a[^>]*>([^<]+)</) ??
    firstMatch(inner, /class="meta-author">\s*<a[^>]*>([^<]+)</);
  const uploadedRelative =
    firstMatch(inner, /class="subtitle-time">([^<]+)</) ??
    firstMatch(inner, /class="meta-stats">[\s\S]*?<span>([^<]+)</);

  // stat-items: [0] = like ratio (wraps a thumb_up icon), [1] = views text
  const stats: string[] = [];
  forEachMatch(inner, /<div class="stat-item">([\s\S]*?)<\/div>/g, (mm) => {
    stats.push(stripTags(mm[1]).trim());
  });
  const likeRatio = stats[0]?.replace('thumb_up', '').trim();
  const views = stats[1]?.trim();

  return {
    id,
    title: title ?? '',
    thumbnail: thumbnail ?? '',
    duration,
    views,
    likeRatio,
    author,
    uploadedRelative,
  };
}
