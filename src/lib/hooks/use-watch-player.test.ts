import type { VideoPlayer } from 'expo-video';
import { act, cleanup, renderHook } from '@testing-library/react-native';
import { useWatchPlayer } from './use-watch-player';

// The hook reads the player's `playing` / `status` events on every render;
// tests drive them through this shared snapshot.
jest.mock('expo', () => {
  const events = { isPlaying: false, status: 'loading' };
  return {
    events,
    useEvent: (_player: unknown, name: string) =>
      name === 'playingChange' ? { isPlaying: events.isPlaying } : { status: events.status },
  };
});

// Runs the focus effect like a mounted screen would: set up on mount, clean up on unmount.
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => () => void) => {
    require('react').useEffect(effect, [effect]);
  },
}));

const { events } = require('expo') as { events: { isPlaying: boolean; status: string } };

type Player = { play: jest.Mock; pause: jest.Mock; addListener: jest.Mock };

function makePlayer(): Player {
  return {
    play: jest.fn(),
    pause: jest.fn(),
    addListener: jest.fn(() => () => {}),
  };
}

/** Mount the hook on a source; `emit` delivers a player event, `swap` switches the source in place. */
async function setup(autoplay = true) {
  const player = makePlayer();
  const isFocusedRef = { current: true };
  const { rerender, unmount } = await renderHook(
    ({ source }: { source: string }) =>
      useWatchPlayer({
        player: player as unknown as VideoPlayer,
        autoplay,
        videoSource: source,
        navigation: player,
        isFocusedRef,
      }),
    { initialProps: { source: 'a.mp4' } }
  );
  let source = 'a.mp4';
  const render = () => rerender({ source });
  return {
    player,
    isFocusedRef,
    unmount,
    plays: () => player.play.mock.calls.length,
    emit: async (patch: Partial<typeof events>) => {
      await act(async () => {
        Object.assign(events, patch);
        await render();
      });
    },
    swap: async (next: string) => {
      source = next;
      await act(async () => {
        await render();
      });
    },
  };
}

/** Bring the first source up to a playing state (ready + playing). */
async function playing(setupResult: Awaited<ReturnType<typeof setup>>) {
  await setupResult.emit({ status: 'readyToPlay' });
  await setupResult.emit({ isPlaying: true });
}

beforeEach(() => {
  events.isPlaying = false;
  events.status = 'loading';
});
afterEach(cleanup);

describe('useWatchPlayer', () => {
  it('re-asserts autoplay once the source is ready (the initial pause is not the user)', async () => {
    const { plays, emit } = await setup();
    const onMount = plays();

    await emit({ status: 'readyToPlay', isPlaying: false });

    expect(onMount).toBeGreaterThan(0);
    expect(plays()).toBeGreaterThan(onMount);
  });

  it('never plays with autoplay off', async () => {
    const { player, emit, swap } = await setup(false);

    await emit({ status: 'readyToPlay' });
    await swap('b.mp4');
    await emit({ status: 'readyToPlay' });

    expect(player.play).not.toHaveBeenCalled();
  });

  it('lets a manual pause win over autoplay retries', async () => {
    const s = await setup();
    await playing(s);
    await s.emit({ isPlaying: false }); // the user pauses
    const paused = s.plays();

    // a mid-stream stall buffers again and becomes ready — must not resume
    await s.emit({ status: 'loading' });
    await s.emit({ status: 'readyToPlay' });

    expect(s.plays()).toBe(paused);
  });

  it('autoplays a source swapped in place although the user had paused', async () => {
    const s = await setup();
    await playing(s);
    await s.emit({ isPlaying: false }); // the user pauses, then picks another episode
    const paused = s.plays();

    await s.swap('b.mp4');

    expect(s.plays()).toBeGreaterThan(paused);
  });

  it("doesn't mistake the loading gap of a source swap for a user pause", async () => {
    const s = await setup();
    await playing(s);
    await s.swap('b.mp4');
    // the native player reports "not playing" while the new source loads
    await s.emit({ status: 'loading', isPlaying: false });
    const loading = s.plays();

    await s.emit({ status: 'readyToPlay', isPlaying: false });

    expect(s.plays()).toBeGreaterThan(loading); // the readiness retry is not muted
  });

  it('restores "pause wins" once the swapped source has played', async () => {
    const s = await setup();
    await playing(s);
    // a swapped source always loads again before it can play
    await s.swap('b.mp4');
    await s.emit({ status: 'loading' });
    await playing(s);
    await s.emit({ isPlaying: false }); // the user pauses the new episode
    const paused = s.plays();

    await s.emit({ status: 'loading' });
    await s.emit({ status: 'readyToPlay' });

    expect(s.plays()).toBe(paused);
  });

  it('pauses the player when the screen goes away', async () => {
    const s = await setup();
    await s.emit({ status: 'readyToPlay' });

    await s.unmount();

    expect(s.player.pause).toHaveBeenCalledTimes(1);
    expect(s.isFocusedRef.current).toBe(false);
  });
});
