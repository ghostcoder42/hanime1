import { episodeNumberOf, useSeriesStore } from './series-store';

const mockStore = require('react-native-mmkv').__store as Record<string, string>;

/** A watch page's statement about `id`: it belongs to `seriesId` with these episodes (first → latest). */
function detail(id: string, seriesId: string, episodeIds: string[]) {
  return {
    id,
    series: {
      id: seriesId,
      name: `Series ${seriesId}`,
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

function learn(id: string, seriesId: string | undefined, episodeIds: string[] = []) {
  useSeriesStore
    .getState()
    .learn(seriesId ? detail(id, seriesId, episodeIds) : { id, series: undefined });
}

beforeEach(() => {
  for (const key of Object.keys(mockStore)) delete mockStore[key];
  useSeriesStore.setState({ series: {}, byVideo: {}, checkedAt: {} });
});

describe('useSeriesStore', () => {
  it('indexes a series and every episode from one watch page', () => {
    learn('2', '10', ['1', '2', '3']);

    const state = useSeriesStore.getState();
    expect(state.series[10]).toEqual({
      id: '10',
      name: 'Series 10',
      author: undefined,
      videoIds: ['3', '2', '1'], // newest first, as the site lists them
    });
    expect(state.byVideo).toEqual({ 1: '10', 2: '10', 3: '10' });
    expect(Object.keys(state.checkedAt).sort()).toEqual(['1', '2', '3']);
    expect(JSON.parse(mockStore.series_index).byVideo).toEqual({ 1: '10', 2: '10', 3: '10' });
  });

  it('numbers episodes from the first upload, as the watch screen lists them', () => {
    learn('2', '10', ['1', '2', '3']);
    const series = useSeriesStore.getState().series[10];
    if (!series) throw new Error('series 10 was not indexed');

    expect(episodeNumberOf(series, '1')).toBe(1);
    expect(episodeNumberOf(series, '3')).toBe(3);
    expect(episodeNumberOf(series, '9')).toBeUndefined();
  });

  it('marks a standalone video as checked', () => {
    learn('9', undefined);

    const state = useSeriesStore.getState();
    expect(state.byVideo).toEqual({});
    expect(state.series).toEqual({});
    expect(state.checkedAt[9]).toBeGreaterThan(0);
  });

  it('drops episodes the playlist no longer lists', () => {
    learn('2', '10', ['1', '2', '3']);
    learn('2', '10', ['2', '3']);

    const state = useSeriesStore.getState();
    expect(state.byVideo).toEqual({ 2: '10', 3: '10' });
    expect(state.series[10]?.videoIds).toEqual(['3', '2']);
  });

  it('keeps an episode another series claimed since', () => {
    learn('1', '10', ['1', '2']);
    learn('1', '20', ['1', '7']);
    learn('2', '10', ['2']);

    expect(useSeriesStore.getState().byVideo[1]).toBe('20');
  });

  it('forgets a membership the site no longer reports', () => {
    learn('2', '10', ['1', '2']);
    learn('2', undefined);

    const state = useSeriesStore.getState();
    expect(state.byVideo).toEqual({ 1: '10' });
    expect(state.series[10]?.videoIds).toEqual(['1']);
  });
});

// Last: resetModules swaps the module registry the outer store lives in.
it('restores the index from storage on startup', () => {
  learn('2', '10', ['1', '2']);

  jest.resetModules();
  // A fresh registry starts with empty storage — carry over what was persisted.
  const freshStorage = require('react-native-mmkv').__store as Record<string, string>;
  freshStorage.series_index = mockStore.series_index;
  const freshStore = require('./series-store').useSeriesStore as typeof useSeriesStore;

  expect(freshStore.getState().series[10]?.videoIds).toEqual(['2', '1']);
  expect(freshStore.getState().byVideo).toEqual({ 1: '10', 2: '10' });
});
