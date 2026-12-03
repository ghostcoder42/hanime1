import { cleanup, fireEvent, render } from '@testing-library/react-native';
import type { SeriesEpisode, VideoSeries } from '@/lib/hanime1/types';
import { EpisodeRail } from './episode-rail';

function series(episodes: SeriesEpisode[]): VideoSeries {
  return { id: '10', name: 'My Series', total: episodes.length, episodes };
}

const episode = (position: number, overrides: Partial<SeriesEpisode> = {}): SeriesEpisode => ({
  id: String(position),
  title: `Episode ${position}`,
  thumbnail: `https://img/${position}.jpg`,
  position,
  ...overrides,
});

const threeEpisodes = series([episode(1), episode(2), episode(3)]);

afterEach(cleanup);

describe('EpisodeRail', () => {
  it('lists the episodes in episode order under the series name and count', async () => {
    const { getAllByTestId, getAllByText, getByText } = await render(
      <EpisodeRail series={threeEpisodes} currentId="1" pendingId={null} onSelect={() => {}} />
    );

    expect(getByText('My Series')).toBeTruthy();
    expect(getByText('3 episodes')).toBeTruthy();
    expect(getAllByTestId('episode-card')).toHaveLength(3);
    expect(getAllByText(/Episode \d/).map((node) => node.props.children)).toEqual([
      'Episode 1',
      'Episode 2',
      'Episode 3',
    ]);
  });

  it('marks only the current episode as now playing', async () => {
    const { getAllByText } = await render(
      <EpisodeRail series={threeEpisodes} currentId="2" pendingId={null} onSelect={() => {}} />
    );

    expect(getAllByText('Now viewing')).toHaveLength(1);
  });

  it('does not reselect the current episode', async () => {
    const onSelect = jest.fn();
    const { getAllByTestId } = await render(
      <EpisodeRail series={threeEpisodes} currentId="2" pendingId={null} onSelect={onSelect} />
    );

    fireEvent.press(getAllByTestId('episode-card')[1]);

    expect(onSelect).not.toHaveBeenCalled();
  });

  it('selects another episode', async () => {
    const onSelect = jest.fn();
    const { getAllByTestId } = await render(
      <EpisodeRail series={threeEpisodes} currentId="2" pendingId={null} onSelect={onSelect} />
    );

    fireEvent.press(getAllByTestId('episode-card')[2]);

    expect(onSelect).toHaveBeenCalledWith('3');
  });

  it('ignores taps while a switch is pending', async () => {
    const onSelect = jest.fn();
    const { getAllByTestId } = await render(
      <EpisodeRail series={threeEpisodes} currentId="1" pendingId="2" onSelect={onSelect} />
    );

    fireEvent.press(getAllByTestId('episode-card')[2]);

    expect(onSelect).not.toHaveBeenCalled();
  });

  it('labels an episode the page left unrendered by its position', async () => {
    const episodes = series([episode(1), episode(2, { title: '', thumbnail: '' }), episode(3)]);
    const { getAllByText } = await render(
      <EpisodeRail series={episodes} currentId="1" pendingId={null} onSelect={() => {}} />
    );

    // rendered: the position badge only; placeholder: badge + title stand-in
    expect(getAllByText('EP 1')).toHaveLength(1);
    expect(getAllByText('EP 2')).toHaveLength(2);
  });
});
