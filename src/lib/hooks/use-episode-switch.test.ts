import { queryClient } from '@/api/common/query-client';
import { useVideoDetail } from '@/api/video-queries';
import type { VideoDetail } from '@/lib/hanime1/types';
import { AppNetworkError } from '@/lib/network/errors';
import { useDownloadedStore } from '@/lib/stores';
import { act, cleanup, renderHook } from '@testing-library/react-native';
import { useEpisodeSwitch } from './use-episode-switch';

const mockFetchVideoDetail = jest.fn();
const mockSetParams = jest.fn();
jest.mock('@/lib/hanime1/scraper', () => ({
  fetchVideoDetail: (...a: unknown[]) => mockFetchVideoDetail(...a),
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ setParams: mockSetParams }),
}));
jest.mock('react-native-flash-message', () => ({ showMessage: jest.fn() }));

const { showMessage } = require('react-native-flash-message') as { showMessage: jest.Mock };

const detail = (id: string): VideoDetail => ({
  id,
  title: `Video ${id}`,
  thumbnail: '',
  tags: [],
  sources: [{ resolution: 720, url: `https://v/${id}.mp4` }],
});

beforeEach(() => {
  jest.clearAllMocks();
  mockFetchVideoDetail.mockReset();
  mockFetchVideoDetail.mockImplementation(async (id) => detail(id));
  queryClient.clear();
  useDownloadedStore.setState({ downloads: [], ids: new Set() });
});
afterEach(cleanup);
// Query-cache GC timers would otherwise keep the worker alive after the file.
afterAll(() => queryClient.clear());

describe('useEpisodeSwitch', () => {
  it('switches in place once the target episode is prefetched', async () => {
    let release: (d: VideoDetail) => void = () => {};
    mockFetchVideoDetail.mockImplementation(
      () =>
        new Promise<VideoDetail>((resolve) => {
          release = resolve;
        })
    );
    const { result } = await renderHook(() => useEpisodeSwitch('1'));

    await act(async () => {
      void result.current.switchTo('2');
    });
    expect(result.current.pendingId).toBe('2'); // the card shows a spinner while fetching
    expect(mockFetchVideoDetail).toHaveBeenCalledWith('2', {});
    expect(mockSetParams).not.toHaveBeenCalled(); // never before the detail is in hand

    await act(async () => {
      release(detail('2'));
    });
    // cached before the switch lands → the player never sees a null source
    expect(queryClient.getQueryData(useVideoDetail.getKey({ id: '2' }))).toEqual(detail('2'));
    expect(mockSetParams).toHaveBeenCalledTimes(1);
    expect(mockSetParams).toHaveBeenCalledWith({ id: '2' });
    expect(result.current.pendingId).toBeNull();
  });

  it('ignores the current episode', async () => {
    const { result } = await renderHook(() => useEpisodeSwitch('1'));

    await act(async () => {
      await result.current.switchTo('1');
    });

    expect(mockFetchVideoDetail).not.toHaveBeenCalled();
    expect(mockSetParams).not.toHaveBeenCalled();
  });

  it('swallows taps while a switch is in flight', async () => {
    let release: (d: VideoDetail) => void = () => {};
    mockFetchVideoDetail.mockImplementation(
      () =>
        new Promise<VideoDetail>((resolve) => {
          release = resolve;
        })
    );
    const { result } = await renderHook(() => useEpisodeSwitch('1'));

    await act(async () => {
      void result.current.switchTo('2');
      void result.current.switchTo('3');
    });
    await act(async () => {
      release(detail('2'));
    });

    expect(mockFetchVideoDetail).toHaveBeenCalledTimes(1);
    expect(mockSetParams).toHaveBeenCalledTimes(1);
    expect(mockSetParams).toHaveBeenCalledWith({ id: '2' });
  });

  it('shows the network error and stays on the current episode when the prefetch fails', async () => {
    mockFetchVideoDetail.mockRejectedValue(new AppNetworkError('offline'));
    const { result } = await renderHook(() => useEpisodeSwitch('1'));

    await act(async () => {
      await result.current.switchTo('2');
    });

    expect(mockSetParams).not.toHaveBeenCalled();
    expect(showMessage).toHaveBeenCalledTimes(1);
    expect(showMessage.mock.calls[0][0].type).toBe('danger');
    expect(result.current.pendingId).toBeNull();
  });

  it('switches to a downloaded episode without any request', async () => {
    useDownloadedStore.setState({ ids: new Set(['3']) });
    const { result } = await renderHook(() => useEpisodeSwitch('1'));

    await act(async () => {
      await result.current.switchTo('3');
    });

    expect(mockFetchVideoDetail).not.toHaveBeenCalled();
    expect(mockSetParams).toHaveBeenCalledWith({ id: '3' });
  });

  it('reuses a fresh cached detail instead of fetching it again', async () => {
    queryClient.setQueryData(useVideoDetail.getKey({ id: '2' }), detail('2'));
    const { result } = await renderHook(() => useEpisodeSwitch('1'));

    await act(async () => {
      await result.current.switchTo('2');
    });

    expect(mockFetchVideoDetail).not.toHaveBeenCalled();
    expect(mockSetParams).toHaveBeenCalledWith({ id: '2' });
  });
});
