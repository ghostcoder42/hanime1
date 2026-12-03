import { type ActiveDownload, useActiveDownloadsStore } from '@/lib/stores/active-downloads-store';
import { useSeriesStore } from '@/lib/stores';
import { cleanup, render } from '@testing-library/react-native';
import { ActiveDownloadRow, DownloadRow } from './download-rows';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/components/native-styled', () => ({ StyledImage: () => null }));
jest.mock('@/components/icon', () => ({ Icon: () => null }));
jest.mock('@/lib/download/download-video', () => ({
  cancelDownload: jest.fn(),
  pauseDownload: jest.fn(),
  retryDownload: jest.fn(),
}));

const task: ActiveDownload = {
  videoId: '2',
  title: 'Ep 2',
  thumbnail: 'https://example.com/t.jpg',
  progress: 0.5,
  status: 'downloading',
  startedAt: 0,
};

const download = {
  videoId: '2',
  title: 'Ep 2',
  thumbnail: 'https://example.com/t.jpg',
  uri: 'file://x',
  size: 0,
  resolution: 720,
  downloadedAt: 0,
};

/** Index the 3-episode series `task.videoId` is the middle episode of. */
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
  useActiveDownloadsStore.setState({ tasks: {} });
});
afterEach(cleanup);

describe('download rows', () => {
  it('tag an in-flight download with its episode number', async () => {
    learnSeries();

    const { getByTestId, getByText, queryByText } = await render(<ActiveDownloadRow task={task} />);

    expect(getByTestId('active-download-row')).toBeTruthy();
    expect(getByText('EP 2')).toBeTruthy();
    expect(queryByText('Series · 3 eps')).toBeNull(); // the small thumbnail has no room
  });

  it('tag a finished download with its episode number', async () => {
    learnSeries();

    const { getByTestId, getByText } = await render(
      <DownloadRow item={download} onRemove={jest.fn()} />
    );

    expect(getByTestId('download-delete')).toBeTruthy();
    expect(getByText('EP 2')).toBeTruthy();
  });

  it('show no tag for a video outside any known series', async () => {
    const { queryByTestId } = await render(<ActiveDownloadRow task={{ ...task, videoId: '9' }} />);

    expect(queryByTestId('series-badge')).toBeNull();
  });
});
