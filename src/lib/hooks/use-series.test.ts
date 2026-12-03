import { queryClient } from '@/api/common/query-client';
import { useVideoDetail } from '@/api/video-queries';
import type { VideoDetail } from '@/lib/hanime1/types';
import { AppNetworkError } from '@/lib/network/errors';
import { useSeriesStore } from '@/lib/stores/series-store';
import { act, cleanup, renderHook } from '@testing-library/react-native';
import { probeSeries, resetSeriesProbe, useSeriesProbe, useVideoSeries } from './use-series';

const mockFetchVideoDetail = jest.fn();
jest.mock('@/lib/hanime1/scraper', () => ({
  fetchVideoDetail: (...a: unknown[]) => mockFetchVideoDetail(...a),
}));

const never = () => false;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const NOW = 1_800_000_000_000;

/** What a watch page says about `id`: standalone, or in series 10 with these episodes. */
function detail(id: string, episodeIds?: string[]): VideoDetail {
  return {
    id,
    title: `Video ${id}`,
    thumbnail: '',
    tags: [],
    sources: [],
    series: episodeIds && {
      id: '10',
      name: 'Series 10',
      total: episodeIds.length,
      episodes: episodeIds.map((episodeId, i) => ({
        id: episodeId,
        title: `Ep ${i + 1}`,
        thumbnail: '',
        position: i + 1,
      })),
    },
  };
}

const ids = (count: number) => Array.from({ length: count }, (_, i) => String(i + 1));

beforeEach(() => {
  jest.clearAllMocks();
  mockFetchVideoDetail.mockReset();
  resetSeriesProbe();
  queryClient.clear();
  useSeriesStore.setState({ series: {}, byVideo: {}, checkedAt: {} });
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
});
afterEach(() => {
  cleanup();
  (Date.now as jest.Mock).mockRestore();
});
// Query-cache GC timers would otherwise keep the worker alive after the file.
afterAll(() => queryClient.clear());

describe('probeSeries', () => {
  it('indexes a whole series from one probe and skips its other episodes', async () => {
    mockFetchVideoDetail.mockImplementation(async (id) => detail(id, ['3', '2', '1']));

    await probeSeries(['3', '2', '1'], never);

    expect(mockFetchVideoDetail).toHaveBeenCalledTimes(1);
    expect(mockFetchVideoDetail).toHaveBeenCalledWith('3', { quiet: true });
    expect(useSeriesStore.getState().byVideo).toEqual({ 1: '10', 2: '10', 3: '10' });
  });

  it('seeds the detail cache so opening the video needs no refetch', async () => {
    const fetched = detail('3', ['3', '2', '1']);
    mockFetchVideoDetail.mockResolvedValue(fetched);

    await probeSeries(['3'], never);

    expect(queryClient.getQueryData(useVideoDetail.getKey({ id: '3' }))).toEqual(fetched);
  });

  it('stops at the per-list budget', async () => {
    mockFetchVideoDetail.mockImplementation(async (id) => detail(id));

    await probeSeries(ids(12), never);

    expect(mockFetchVideoDetail).toHaveBeenCalledTimes(8);
    expect(Object.keys(useSeriesStore.getState().checkedAt).sort()).toEqual(ids(8));
  });

  it('skips videos checked recently and re-checks them after a week', async () => {
    useSeriesStore.getState().learn({ id: '1', series: undefined });
    useSeriesStore.setState((s) => ({ checkedAt: { ...s.checkedAt, 2: NOW - 8 * DAY } }));
    mockFetchVideoDetail.mockImplementation(async (id) => detail(id));

    await probeSeries(['1', '2'], never);

    expect(mockFetchVideoDetail).toHaveBeenCalledTimes(1);
    expect(mockFetchVideoDetail).toHaveBeenCalledWith('2', { quiet: true });
  });

  it('backs off for ten minutes when the site firewall pushes back', async () => {
    mockFetchVideoDetail.mockRejectedValue(new AppNetworkError('blocked', { status: 403 }));

    await probeSeries(['1', '2'], never);
    expect(mockFetchVideoDetail).toHaveBeenCalledTimes(1); // the rest of the list is abandoned

    (Date.now as jest.Mock).mockReturnValue(NOW + 9 * MINUTE);
    await probeSeries(['3'], never);
    expect(mockFetchVideoDetail).toHaveBeenCalledTimes(1);

    (Date.now as jest.Mock).mockReturnValue(NOW + 11 * MINUTE);
    await probeSeries(['3'], never);
    expect(mockFetchVideoDetail).toHaveBeenCalledTimes(2);
  });

  it('backs off briefly after a network failure', async () => {
    mockFetchVideoDetail.mockRejectedValue(new AppNetworkError('offline'));

    await probeSeries(['1', '2'], never);
    (Date.now as jest.Mock).mockReturnValue(NOW + 30_000);
    await probeSeries(['3'], never);
    expect(mockFetchVideoDetail).toHaveBeenCalledTimes(1);

    (Date.now as jest.Mock).mockReturnValue(NOW + 2 * MINUTE);
    await probeSeries(['3'], never);
    expect(mockFetchVideoDetail).toHaveBeenCalledTimes(2);
  });

  it('marks a removed video as standalone and keeps going', async () => {
    mockFetchVideoDetail.mockImplementation(async (id) => {
      if (id === '1') throw new AppNetworkError('notFound', { status: 404 });
      return detail(id);
    });

    await probeSeries(['1', '2'], never);

    expect(mockFetchVideoDetail).toHaveBeenCalledTimes(2);
    const state = useSeriesStore.getState();
    expect(state.checkedAt).toEqual({ 1: NOW, 2: NOW });
    expect(state.byVideo).toEqual({});
  });

  it('never probes the same video twice at once', async () => {
    let release: (d: VideoDetail) => void = () => {};
    mockFetchVideoDetail.mockImplementation(
      () =>
        new Promise<VideoDetail>((resolve) => {
          release = resolve;
        })
    );

    const first = probeSeries(['1'], never);
    const second = probeSeries(['1'], never);
    expect(mockFetchVideoDetail).toHaveBeenCalledTimes(1);

    release(detail('1'));
    await Promise.all([first, second]);
  });

  it('stops between requests once cancelled', async () => {
    let cancelled = false;
    mockFetchVideoDetail.mockImplementation(async (id) => {
      cancelled = true;
      return detail(id);
    });

    await probeSeries(['1', '2'], () => cancelled);

    expect(mockFetchVideoDetail).toHaveBeenCalledTimes(1);
  });
});

describe('useSeriesProbe', () => {
  const items = ids(3).map((id) => ({ id }));

  beforeEach(() => {
    jest.useFakeTimers();
    mockFetchVideoDetail.mockImplementation(async (id) => detail(id));
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('probes the list once the images have had a head start', async () => {
    await renderHook(() => useSeriesProbe(items, true));
    expect(mockFetchVideoDetail).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(1500);
    });

    expect(mockFetchVideoDetail).toHaveBeenCalledTimes(3);
  });

  it('does nothing while disabled (feeds the user merely browses)', async () => {
    await renderHook(() => useSeriesProbe(items, false));

    await act(async () => {
      jest.advanceTimersByTime(5000);
    });

    expect(mockFetchVideoDetail).not.toHaveBeenCalled();
  });

  it('cancels the round when the screen goes away before the delay', async () => {
    const { unmount } = await renderHook(() => useSeriesProbe(items, true));
    await unmount();

    await act(async () => {
      jest.advanceTimersByTime(5000);
    });

    expect(mockFetchVideoDetail).not.toHaveBeenCalled();
  });

  it('re-runs only when the ids change', async () => {
    const { rerender } = await renderHook<void, { list: { id: string }[] }>(
      ({ list }) => useSeriesProbe(list, true),
      { initialProps: { list: items } }
    );
    await rerender({ list: items.map((item) => ({ ...item })) }); // same ids, new objects

    await act(async () => {
      jest.advanceTimersByTime(1500);
    });

    expect(mockFetchVideoDetail).toHaveBeenCalledTimes(3);
  });
});

describe('useVideoSeries', () => {
  it('returns the series record once a watch page indexed the video', async () => {
    const { result } = await renderHook(() => useVideoSeries('2'));

    await act(async () => {
      expect(result.current).toBeUndefined();
      useSeriesStore.getState().learn(detail('3', ['3', '2', '1']));
    });

    expect(result.current).toEqual({
      id: '10',
      name: 'Series 10',
      author: undefined,
      videoIds: ['1', '2', '3'],
    });
  });
});
