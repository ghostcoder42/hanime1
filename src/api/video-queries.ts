import { fetchUserVideos, fetchVideoDetail, fetchVideoList } from '@/lib/hanime1/scraper';
import type { ListResult, VideoDetail, VideoListItem, VideoListParams } from '@/lib/hanime1/types';
import { useSeriesStore } from '@/lib/stores/series-store';
import { createInfiniteQuery, createQuery } from 'react-query-kit';

/**
 * Fetch a watch page and index what it states about the video's series (see
 * series-store) — the only place the site reveals series membership.
 */
export async function fetchDetailIndexed(
  id: string,
  opts: { quiet?: boolean } = {}
): Promise<VideoDetail> {
  const detail = await fetchVideoDetail(id, opts);
  useSeriesStore.getState().learn(detail);
  return detail;
}

/** Infinite feed used by Home (sort=latest) and Search (query/genre/tags). */
export const useSearchVideos = createInfiniteQuery<
  ListResult<VideoListItem>,
  VideoListParams,
  Error
>({
  queryKey: ['videos', 'search'],
  initialPageParam: 1,
  fetcher: async (variables, { pageParam }) => fetchVideoList({ ...variables, page: pageParam }),
  getNextPageParam: (lastPage) => lastPage.nextPage,
});

export const useVideoDetail = createQuery<VideoDetail, { id: string }, Error>({
  queryKey: ['video'],
  fetcher: (variables) => fetchDetailIndexed(variables.id),
  // The fetcher already times out after 15s; with the default 2 retries a
  // dead network keeps the watch screen spinning for ~48s before the error
  // screen appears, which reads as a freeze. Fail once, let the user retry.
  retry: 0,
});

/** Single page of a user's uploads (the site's user page has no pagination). */
export const useUserVideos = createQuery<ListResult<VideoListItem>, { id: string }, Error>({
  queryKey: ['user'],
  fetcher: (variables) => fetchUserVideos(variables.id),
});
