/**
 * One-off: capture real site HTML as test fixtures + sanity-check the parsers.
 * Run: `bun run scripts/capture-fixtures.ts`
 * Not shipped — used to seed src/lib/hanime1/fixtures and validate parsing.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const BASE = 'https://hanimeone.me';
const FIX_DIR = resolve(process.cwd(), 'src/lib/hanime1/fixtures');

async function get(path: string): Promise<string> {
  const res = await fetch(`${BASE}${path}`, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  return res.text();
}

function save(name: string, html: string): void {
  const file = resolve(FIX_DIR, name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  console.log(`saved ${name} (${html.length} bytes)`);
}

const listHtml = await get('/search?sort=%E6%9C%80%E6%96%B0%E4%B8%8A%E5%82%B3');
save('video-list.html', listHtml);

const idMatch = listHtml.match(/watch\?v=(\d+)/);
const id = idMatch?.[1];
if (!id) throw new Error('no video id found on list page');
console.log('first id:', id);

const detailHtml = await get(`/watch?v=${id}`);
save('video-detail.html', detailHtml);

// The feed's first video usually carries only the uploader list ("社團"), so
// the series fixture ("清單") needs a video that belongs to a playlist. Search
// results are newest-first, so the first hit is the series' latest episode.
const seriesListHtml = await get(`/search?query=${encodeURIComponent('援助交配')}`);
const seriesId = seriesListHtml.match(/watch\?v=(\d+)/)?.[1];
if (!seriesId) throw new Error('no series video id found');
const seriesHtml = await get(`/watch?v=${seriesId}`);
save('video-detail-series.html', seriesHtml);

// sanity checks
const cardCount = (listHtml.match(/video-item-container/g) || []).length;
const sourceCount = (detailHtml.match(/<source\s+src=/g) || []).length;
console.log('cards:', cardCount, '| <source> tags:', sourceCount);
console.log('has pagination.next:', /aria-label="pagination\.next"/.test(listHtml));
console.log('series page has playlist link:', /\/playlist\?list=\d+/.test(seriesHtml));
