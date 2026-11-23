/**
 * Window brightness around the brightness gesture: seeds the worklet's level
 * from the system and restores the pre-screen value on unmount.
 */
import * as Brightness from 'expo-brightness';
import { type RefObject, useEffect, useRef } from 'react';
import type { SharedValue } from 'react-native-reanimated';
import { clamp } from './player-shared';

export function useWindowBrightness(
  brightnessSV: SharedValue<number>,
  /** Raised by the gesture once it has changed the window brightness. */
  touchedRef: RefObject<boolean>
): void {
  // Snapshot the pre-gesture window brightness once so it can be restored
  // when leaving the screen.
  const snapshotRef = useRef<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    Brightness.getBrightnessAsync()
      .then((b) => {
        if (!cancelled) {
          brightnessSV.value = clamp(b, 0.02, 1);
          snapshotRef.current = b;
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (touchedRef.current && snapshotRef.current !== null) {
        Brightness.setBrightnessAsync(snapshotRef.current).catch(() => {});
      }
    };
  }, [brightnessSV, touchedRef]);
}
