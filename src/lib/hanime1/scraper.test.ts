import { appendErrorLog } from '@/lib/logs/error-log';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fetchPage, parseVideoDetail, parseVideoList } from './scraper';

jest.mock('@/lib/logs/error-log', () => ({ appendErrorLog: jest.fn() }));

function fixture(name: string): string {
  return readFileSync(resolve(__dirname, 'fixtures', name), 'utf8');
}

/**
 * Helpers that assert STRUCTURE rather than values tied to the moment the
 * fixture was captured. Counts and `lastPage` grow over time on the live site,
 * so we assert ranges + relationships + per-item shape — these stay valid when
 * the fixture is re-cached.
 */
function expectWellFormedItems(items: ReturnType<typeof parseVideoList>['items']) {
  expect(items.length).toBeGreaterThan(0);
  const ids = new Set<string>();
  for (const item of items) {
    expect(item.id).toMatch(/^\d+$/);
    expect(ids.has(item.id)).toBe(false); // no duplicate ids
    ids.add(item.id);
    expect(item.title.length).toBeGreaterThan(0);
    expect(item.thumbnail).toMatch(/^https?:\/\//);
    // cards must never leak the external sponsored-ad domain
    expect(item.thumbnail).not.toContain('erodalabs');
  }
}

describe('parseVideoList — homepage feed', () => {
  // /search?sort=最新上傳 — rich cards (video-item-container) with stats.
  const result = parseVideoList(fixture('video-list.html'), 1);

  it('parses a full page of cards and skips sponsored ads', () => {
    // A real page has dozens of cards; the 2 erodalabs ads (external href, no
    // watch?v= id) are filtered. Asserting a range survives re-caching.
    expect(result.items.length).toBeGreaterThan(50);
    expectWellFormedItems(result.items);
  });

  it('extracts duration + like ratio + views from the rich layout', () => {
    const item = result.items[0];
    expect(item.duration).toMatch(/^\d+:\d+$/);
    expect(item.likeRatio).toMatch(/%$/);
    expect(item.views).toBeTruthy();
  });

  it('reads pagination relationships (not the volatile last-page number)', () => {
    expect(result.nextPage).toBe(2); // page 1 always advances to 2 on a multi-page feed
    expect(result.lastPage).toBeGreaterThan(1);
  });

  it('treats an empty page as terminal even when pagination.next markers exist', () => {
    // Live-verified shape: past-the-end pages render zero cards but still
    // carry pagination.next markers. Trusting them made the infinite query
    // walk empty pages forever.
    const html = `
      <ul class="pagination">
        <li><a href="/search?page=1" aria-label="pagination.previous">‹</a></li>
        <li><a href="/search?page=2" aria-label="pagination.next">›</a></li>
      </ul>
      <div id="search-result"></div>`;
    const result = parseVideoList(html, 2);
    expect(result.items).toEqual([]);
    expect(result.nextPage).toBeNull();
    expect(result.lastPage).toBeNull();
  });
});

describe('parseVideoList — genre search page', () => {
  // /search?genre=裏番 — minimal cards (home-rows-videos) with only title +
  // thumbnail. The anchor-based parser must handle both layouts.
  const result = parseVideoList(fixture('video-list-genre.html'), 1);

  it('parses genre cards and skips the erolabs ad', () => {
    expect(result.items.length).toBeGreaterThan(30);
    expectWellFormedItems(result.items);
  });

  it('has pagination', () => {
    expect(result.lastPage).toBeGreaterThan(1);
  });
});

describe('parseVideoDetail', () => {
  const detail = parseVideoDetail(fixture('video-detail.html'), '407277');

  it('keeps the passed id', () => {
    expect(detail.id).toBe('407277');
  });

  it('parses a non-empty title', () => {
    expect(detail.title.length).toBeGreaterThan(0);
  });

  it('parses MP4 sources sorted by resolution desc (each signed)', () => {
    expect(detail.sources.length).toBeGreaterThan(0);
    const resolutions = detail.sources.map((s) => s.resolution);
    const sorted = [...resolutions].sort((a, b) => b - a);
    expect(resolutions).toEqual(sorted); // highest first
    for (const s of detail.sources) {
      expect(s.url).toContain('.mp4');
      expect(s.url).toContain('secure='); // signed URL — required for playback
    }
  });

  it('parses views + upload date', () => {
    expect(detail.uploadedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(detail.viewsText).toContain('次');
  });

  it('parses an author when present', () => {
    expect(typeof detail.author).toBe('string');
  });

  it('parses the author id linking to the user page', () => {
    expect(detail.authorId).toMatch(/^\d+$/);
  });

  it('parses both kinds of tags from single-video-tag blocks', () => {
    expect(detail.tags.length).toBeGreaterThan(0);
    for (const tag of detail.tags) {
      expect(['tag', 'query']).toContain(tag.kind);
      expect(tag.name.length).toBeGreaterThan(0);
      // the '#' prefix and the '(N)' use count must not leak into the name
      expect(tag.name).not.toMatch(/^[#\s]/);
      expect(tag.name).not.toMatch(/\(\d+\)$/);
    }
    // the fixture page has both attribute tags (tags%5B%5D=…) and
    // franchise/character tags (/search?query=…)
    expect(detail.tags.some((tag) => tag.kind === 'tag')).toBe(true);
    expect(detail.tags.some((tag) => tag.kind === 'query')).toBe(true);
  });

  it('never throws on malformed percent-encoding in tag hrefs', () => {
    // Empty label forces the href-param fallback; a stray `%` must not raise
    // a URIError that would fail the whole detail parse.
    const html = '<div class="single-video-tag"><a href="/search?tags%5B%5D=50%off"></a></div>';
    const detail = parseVideoDetail(html, '1');
    expect(detail.tags).toEqual([{ name: '50%off', kind: 'tag' }]);
  });
});

describe('parseVideoDetail — series playlist', () => {
  // /watch?v=<newest episode of "援助交配"> — the sidebar is a series
  // playlist ("清單", linked to /playlist?list=…).
  const CURRENT_ID = '408312';
  const seriesFixture = fixture('video-detail-series.html');
  const detail = parseVideoDetail(seriesFixture, CURRENT_ID);

  it('parses the playlist id, name, author and total', () => {
    expect(detail.series?.id).toMatch(/^\d+$/);
    expect(detail.series?.name.length).toBeGreaterThan(0);
    expect(detail.series?.author?.length).toBeGreaterThan(0);
    expect(detail.series?.total).toBe(detail.series?.episodes.length);
    // the capture script takes the newest search hit, i.e. the latest episode
    expect(detail.series?.total).toBeGreaterThan(1);
  });

  it('lists every episode from first to latest with a sequential position', () => {
    const episodes = detail.series?.episodes ?? [];
    expect(episodes.map((e) => e.position)).toEqual(episodes.map((_, i) => i + 1));
    // the site numbers its episodes in the title: oldest is "… 1", newest "… N"
    expect(episodes[0].title.trim().endsWith('1')).toBe(true);
    expect(episodes[episodes.length - 1].title.trim().endsWith(`${episodes.length}`)).toBe(true);
    expect(episodes[episodes.length - 1].id).toBe(CURRENT_ID);
  });

  it('parses each episode card (unique id, thumbnail, duration, stats)', () => {
    const ids = new Set<string>();
    for (const ep of detail.series?.episodes ?? []) {
      expect(ep.id).toMatch(/^\d+$/);
      expect(ids.has(ep.id)).toBe(false);
      ids.add(ep.id);
      expect(ep.title.length).toBeGreaterThan(0);
      expect(ep.thumbnail).toMatch(/^https?:\/\//);
      expect(ep.duration).toMatch(/^\d+:\d+$/);
      expect(ep.views).toBeTruthy();
      expect(ep.uploadedRelative).toBeTruthy();
    }
  });

  it('is undefined when the sidebar is the uploader list ("社團")', () => {
    expect(parseVideoDetail(fixture('video-detail.html'), '407277').series).toBeUndefined();
  });

  it('is undefined without a playlist block', () => {
    expect(parseVideoDetail('<html><body>nothing</body></html>', '1').series).toBeUndefined();
  });

  it('ignores an unrelated playlist link elsewhere on the page', () => {
    // The 社團 page with a stray playlist link appended at the very bottom —
    // the header scan must not reach it.
    const html = fixture('video-detail.html').replace(
      '</body>',
      '<a href="https://hanimeone.me/playlist?list=1&amp;sort=latest">x</a></body>'
    );
    expect(parseVideoDetail(html, '407277').series).toBeUndefined();
  });

  it('keeps ids the page did not render as placeholder episodes', () => {
    // Only a 41-entry window is rendered; `allIds` (duplicated for the mobile
    // and desktop copies) still lists every id, newest first.
    const html = seriesFixture.replaceAll('37176];', '37176,111,222];');
    const series = parseVideoDetail(html, CURRENT_ID).series;
    expect(series?.total).toBe(14);
    expect(series?.episodes.slice(0, 3)).toEqual([
      { id: '222', title: '', thumbnail: '', position: 1 },
      { id: '111', title: '', thumbnail: '', position: 2 },
      expect.objectContaining({ id: '37176', position: 3, title: expect.stringContaining('1') }),
    ]);
  });

  it('falls back to the rendered entries when allIds is missing', () => {
    const html = seriesFixture.replace(/let allIds = \[[^\]]*\];/g, '');
    const series = parseVideoDetail(html, CURRENT_ID).series;
    expect(series?.total).toBe(detail.series?.total);
    expect(series?.episodes).toEqual(detail.series?.episodes);
  });
});

describe('fetchPage', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
    jest.clearAllMocks();
  });

  it('throws AppNetworkError with kind + status for non-2xx responses', async () => {
    globalThis.fetch = (async () => ({
      ok: false,
      status: 404,
      text: async () => '',
    })) as unknown as typeof fetch;
    await expect(fetchPage('/watch?v=1')).rejects.toMatchObject({
      name: 'AppNetworkError',
      kind: 'notFound',
      status: 404,
    });
  });

  it('records a failure in the in-app error log', async () => {
    globalThis.fetch = (async () => ({
      ok: false,
      status: 500,
      text: async () => 'boom',
    })) as unknown as typeof fetch;
    await expect(fetchPage('/watch?v=1')).rejects.toThrow();
    expect(appendErrorLog).toHaveBeenCalledTimes(1);
    expect(appendErrorLog).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'serverError', status: 500 })
    );
  });

  it('skips the error log for quiet (background) requests', async () => {
    globalThis.fetch = (async () => ({
      ok: false,
      status: 403,
      text: async () => '',
    })) as unknown as typeof fetch;
    await expect(fetchPage('/watch?v=1', { quiet: true })).rejects.toMatchObject({
      kind: 'blocked',
    });
    expect(appendErrorLog).not.toHaveBeenCalled();
  });
});
