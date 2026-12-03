import { type SeriesRecord, useSeriesStore } from '@/lib/stores/series-store';

/**
 * Series membership for list screens.
 *
 * Only watch pages state which playlist ("清單") a video belongs to — list
 * pages carry no series data — so the index (series-store) is learned from
 * watch pages: by the detail screen on every open.
 */

/** The series a video belongs to, once a watch page has been seen for it. */
export function useVideoSeries(videoId: string): SeriesRecord | undefined {
  const playlistId = useSeriesStore((s) => s.byVideo[videoId]);
  return useSeriesStore((s) => (playlistId ? s.series[playlistId] : undefined));
}
