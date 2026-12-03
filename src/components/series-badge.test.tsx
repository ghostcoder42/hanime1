import { useSeriesStore } from '@/lib/stores';
import { cleanup, render } from '@testing-library/react-native';
import { SeriesBadge } from './series-badge';

// The hooks barrel reaches expo-router, which Jest cannot load unmocked.
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));

const item = { id: '2', title: '', thumbnail: '' };

/** Index a 3-episode series (first upload → latest) through a watch page. */
function learnSeries() {
  useSeriesStore.getState().learn({
    id: '2',
    series: {
      id: '10',
      name: 'Series 10',
      total: 3,
      episodes: ['1', '2', '3'].map((id, i) => ({ id, title: '', thumbnail: '', position: i + 1 })),
    },
  });
}

beforeEach(() => {
  useSeriesStore.setState({ series: {}, byVideo: {}, checkedAt: {} });
});
afterEach(cleanup);

describe('SeriesBadge', () => {
  it('states the episode number above the series size', async () => {
    learnSeries();

    const { getByTestId, getByText } = await render(<SeriesBadge videoId={item.id} />);

    expect(getByTestId('series-badge')).toBeTruthy();
    expect(getByText('EP 2')).toBeTruthy();
    expect(getByText('Series · 3 eps')).toBeTruthy();
  });

  it('keeps only the number when compact', async () => {
    learnSeries();

    const { getByText, queryByText } = await render(<SeriesBadge videoId={item.id} compact />);

    expect(getByText('EP 2')).toBeTruthy();
    expect(queryByText('Series · 3 eps')).toBeNull();
  });

  it('renders nothing for a video no watch page has covered', async () => {
    const { queryByTestId } = await render(<SeriesBadge videoId={item.id} />);

    expect(queryByTestId('series-badge')).toBeNull();
  });
});
