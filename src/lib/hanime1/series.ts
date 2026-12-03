import { decode, firstMatch, parseCard, stripTags } from './html';
import type { VideoListItem, VideoSeries } from './types';

/** Fallback bound for the header scan when its closing marker is missing. */
const HEADER_SCAN_LIMIT = 3000;

/**
 * Parse the series playlist ("清單") a watch page belongs to; undefined when
 * the sidebar is the uploader's videos ("社團", linked to `/user/ID/uploaded`)
 * or absent.
 *
 * The page renders only a 41-entry window around the current video but always
 * embeds the complete id list (`allIds`, newest first) — ids outside the
 * window become placeholder episodes that still open, just without a title or
 * thumbnail.
 */
export function parseSeries(html: string): VideoSeries | undefined {
  const headerStart = html.indexOf('id="playlist-top-block"');
  const blockStart = html.indexOf('id="playlist-scroll"');
  if (headerStart === -1 || blockStart === -1) return undefined;

  // Confined to the header element — a lazy scan of the whole page could pick
  // up an unrelated playlist link further down.
  const headerEnd = html.indexOf('id="hide-playlist-btn"', headerStart);
  const headerHtml = html.slice(
    headerStart,
    headerEnd === -1 ? headerStart + HEADER_SCAN_LIMIT : headerEnd
  );
  const header = headerHtml.match(
    /<a href="[^"]*\/playlist\?list=(\d+)[^"]*"[^>]*>([\s\S]*?)<\/a>/
  );
  if (!header) return undefined;

  // The page renders the list twice (mobile block + desktop sidebar); the
  // first copy ends at the lazy-load script. One chunk per entry — it runs up
  // to the next entry's opening tag.
  const block = html.slice(blockStart, html.indexOf('</script>', blockStart));
  const cards = new Map<string, VideoListItem>();
  for (const chunk of block.split(/<div class="playlist-hover-wrap[^"]*"/).slice(1)) {
    const id = firstMatch(chunk, /data-href="[^"]*watch\?v=(\d+)"/);
    if (id) cards.set(id, parseCard(id, chunk) ?? { id, title: '', thumbnail: '' });
  }
  const newestFirst = html
    .match(/let allIds = \[([^\]]*)\]/)?.[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean) ?? [...cards.keys()];

  const episodes = newestFirst.reverse().map((id, i) => ({
    ...(cards.get(id) ?? { id, title: '', thumbnail: '' }),
    position: i + 1,
  }));
  return {
    id: header[1],
    name: decode(stripTags(header[2]).replace(/\s+/g, ' ')).trim(),
    author: firstMatch(headerHtml, /\/user\/\d+"[^>]*>\s*([^<]+?)\s*</),
    total: episodes.length,
    episodes,
  };
}
