import { queryClient } from '@/api/common/query-client';
import { fetchDetailIndexed, useVideoDetail } from '@/api/video-queries';
import { useTranslate } from '@/lib/i18n/utils';
import { networkErrorMessage } from '@/lib/network/errors';
import { useDownloadedStore } from '@/lib/stores';
import { useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { showMessage } from 'react-native-flash-message';

/**
 * Switch the watch screen to another episode of the same series in place
 * (`setParams`): the screen, its player and its scroll position survive, and
 * Back still leaves the series instead of unwinding one screen per episode.
 *
 * The target's detail is fetched first. Swapping the player's source to null
 * while a detail loads tears the stream down twice, and a failed switch must
 * leave the current episode playing.
 */
export function useEpisodeSwitch(currentId: string) {
  const router = useRouter();
  const t = useTranslate();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const switching = useRef(false);

  const switchTo = useCallback(
    async (id: string) => {
      if (switching.current || id === currentId) return;
      // A downloaded episode needs no network — the watch screen renders it
      // from local metadata.
      if (useDownloadedStore.getState().has(id)) {
        router.setParams({ id });
        return;
      }
      switching.current = true;
      setPendingId(id);
      try {
        await queryClient.fetchQuery({
          queryKey: useVideoDetail.getKey({ id }),
          queryFn: () => fetchDetailIndexed(id),
          // Same reasoning as the detail query: retrying a dead network reads as a freeze.
          retry: 0,
        });
      } catch (err) {
        showMessage({ message: networkErrorMessage(err, t), type: 'danger', position: 'top' });
        return;
      } finally {
        switching.current = false;
        setPendingId(null);
      }
      router.setParams({ id });
    },
    [currentId, router, t]
  );

  return { pendingId, switchTo };
}
