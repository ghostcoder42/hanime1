import type { VideoDetail } from '@/lib/hanime1/types';
import { getItem, setItem } from '@/lib/storage';
import { create } from 'zustand';

/** A site playlist ("清單") — the site's unit of a series. */
export type SeriesRecord = {
  id: string;
  name: string;
  author?: string;
  /** Newest first, as the site lists them. */
  videoIds: string[];
};

type SeriesIndex = {
  series: Record<string, SeriesRecord>;
  /** videoId → playlist id. */
  byVideo: Record<string, string>;
  /** videoId → when a watch page last confirmed its membership (or that it has none). */
  checkedAt: Record<string, number>;
};

/**
 * The video's 1-based episode number, matching the watch screen's episode
 * list: playlists are listed newest-first, so the first upload is episode 1.
 */
export function episodeNumberOf(series: SeriesRecord, videoId: string): number | undefined {
  const newestFirst = series.videoIds.indexOf(videoId);
  return newestFirst === -1 ? undefined : series.videoIds.length - newestFirst;
}

const KEY = 'series_index';

type SeriesStore = SeriesIndex & {
  /** Record what a watch page stated about its video's series. */
  learn: (detail: Pick<VideoDetail, 'id' | 'series'>) => void;
};

const EMPTY: SeriesIndex = { series: {}, byVideo: {}, checkedAt: {} };

export const useSeriesStore = create<SeriesStore>((set, get) => ({
  ...EMPTY,
  ...getItem<SeriesIndex>(KEY),

  learn: (detail) => {
    const prev = get();
    const next: SeriesIndex = {
      series: { ...prev.series },
      byVideo: { ...prev.byVideo },
      checkedAt: { ...prev.checkedAt },
    };
    const now = Date.now();
    const { series } = detail;
    if (series) {
      const videoIds = series.episodes.map((episode) => episode.id).reverse();
      // Drop videos the playlist no longer lists (unless another series claimed them since).
      for (const id of prev.series[series.id]?.videoIds ?? []) {
        if (next.byVideo[id] === series.id && !videoIds.includes(id)) delete next.byVideo[id];
      }
      next.series[series.id] = {
        id: series.id,
        name: series.name,
        author: series.author,
        videoIds,
      };
      for (const id of videoIds) {
        next.byVideo[id] = series.id;
        next.checkedAt[id] = now;
      }
    } else {
      const staleId = next.byVideo[detail.id];
      const stale = staleId ? next.series[staleId] : undefined;
      if (stale) {
        next.series[staleId] = {
          ...stale,
          videoIds: stale.videoIds.filter((id) => id !== detail.id),
        };
      }
      delete next.byVideo[detail.id];
      next.checkedAt[detail.id] = now;
    }
    setItem(KEY, next);
    set(next);
  },
}));
