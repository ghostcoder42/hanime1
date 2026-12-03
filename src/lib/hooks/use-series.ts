import { queryClient } from '@/api/common/query-client';
import { fetchDetailIndexed, useVideoDetail } from '@/api/video-queries';
import { AppNetworkError } from '@/lib/network/errors';
import { type SeriesRecord, useSeriesStore } from '@/lib/stores/series-store';
import { useEffect } from 'react';

/**
 * Series membership for list screens.
 *
 * Only watch pages state which playlist ("清單") a video belongs to — list
 * pages carry no series data — so the index (series-store) is learned from
 * watch pages: by the detail screen on every open, and here by probing search
 * results in the background so tiles can show a series badge up front.
 */

/** Re-check a video's membership after this long (playlists grow). */
const SERIES_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Upper bound per list. One probe settles a whole series, so a page of episodes costs one request. */
const MAX_PROBES_PER_LIST = 8;
/** Let the list's own images start before spending bandwidth on probes. */
const PROBE_DELAY_MS = 1500;
/** Back off after a failure — longer when the site's firewall pushed back. */
const COOLDOWN_MS = { blocked: 10 * 60_000, other: 60_000 } as const;

const inFlight = new Set<string>();
const probeState = { cooldownUntil: 0 };

/** Test hook — clears the in-flight set and any cooldown. */
export function resetSeriesProbe(): void {
  inFlight.clear();
  probeState.cooldownUntil = 0;
}

/** The series a video belongs to, once a watch page has been seen for it. */
export function useVideoSeries(videoId: string): SeriesRecord | undefined {
  const playlistId = useSeriesStore((s) => s.byVideo[videoId]);
  return useSeriesStore((s) => (playlistId ? s.series[playlistId] : undefined));
}

function isStale(videoId: string): boolean {
  const checkedAt = useSeriesStore.getState().checkedAt[videoId];
  return checkedAt === undefined || Date.now() - checkedAt > SERIES_TTL_MS;
}

/**
 * Probe videos in order until the budget runs out, learning each one's
 * series. Sequential and re-checked before every request: a probe that lands
 * on one episode indexes its whole series, so the remaining episodes of that
 * series cost nothing.
 */
export async function probeSeries(ids: string[], isCancelled: () => boolean): Promise<void> {
  let budget = MAX_PROBES_PER_LIST;
  for (const id of ids) {
    if (isCancelled() || budget === 0 || Date.now() < probeState.cooldownUntil) return;
    if (inFlight.has(id) || !isStale(id)) continue;
    inFlight.add(id);
    budget -= 1;
    try {
      const detail = await fetchDetailIndexed(id, { quiet: true });
      // Already in hand — opening the video later must not fetch the same page again.
      queryClient.setQueryData(useVideoDetail.getKey({ id }), detail);
    } catch (err) {
      if (err instanceof AppNetworkError && err.kind === 'notFound') {
        useSeriesStore.getState().learn({ id, series: undefined });
        continue;
      }
      const blocked = err instanceof AppNetworkError && err.kind === 'blocked';
      probeState.cooldownUntil = Date.now() + (blocked ? COOLDOWN_MS.blocked : COOLDOWN_MS.other);
      return;
    } finally {
      inFlight.delete(id);
    }
  }
}

/**
 * Learn series membership for a list's items in the background. Only meant
 * for search results (`enabled`), never for feeds the user scrolls endlessly.
 */
export function useSeriesProbe(items: { id: string }[], enabled: boolean): void {
  // Lists are rebuilt on every render; key the effect on the ids alone.
  const key = items.map((item) => item.id).join(',');
  useEffect(() => {
    if (!enabled || !key) return;
    let cancelled = false;
    const timer = setTimeout(
      () => void probeSeries(key.split(','), () => cancelled),
      PROBE_DELAY_MS
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, enabled]);
}
