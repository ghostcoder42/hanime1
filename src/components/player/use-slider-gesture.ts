/**
 * Progress-bar gesture: touching the track jumps there, dragging scrubs
 * (with the same live follow as the video-area drag), release commits the
 * exact target.
 */
import { Gesture } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import { useMemo } from 'react';
import { clamp } from './player-shared';
import type { PlayerGestureCallbacks, PlayerGestureValues } from './use-player-gestures';

export function useSliderGesture(cb: PlayerGestureCallbacks, sv: PlayerGestureValues) {
  return useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .onBegin((e) => {
          'worklet';
          const frac = clamp(e.x / Math.max(sv.trackWSV.value, 1), 0, 1);
          sv.sliderSV.value = frac;
          sv.lastSliderSeekSV.value = -1;
          const now = Date.now();
          sv.textMsSV.value = now;
          sv.seekMsSV.value = now;
          const dur0 = sv.durationSV.value;
          if (dur0 > 0) runOnJS(cb.jsScrubMove)(frac * dur0, dur0);
        })
        .onUpdate((e) => {
          'worklet';
          const frac = clamp(e.x / Math.max(sv.trackWSV.value, 1), 0, 1);
          sv.sliderSV.value = frac;
          const dur = sv.durationSV.value;
          if (dur <= 0) return;
          const t = frac * dur;
          const now = Date.now();
          if (now - sv.textMsSV.value >= 40) {
            // 25Hz display
            sv.textMsSV.value = now;
            runOnJS(cb.jsScrubMove)(t, dur);
          }
          if (
            sv.lastSliderSeekSV.value < 0 ||
            (now - sv.seekMsSV.value >= 250 && Math.abs(t - sv.lastSliderSeekSV.value) >= 0.5)
          ) {
            sv.lastSliderSeekSV.value = t;
            sv.seekMsSV.value = now;
            runOnJS(cb.jsSeekTo)(t);
          }
        })
        .onFinalize(() => {
          'worklet';
          runOnJS(cb.jsCommitScrub)(sv.sliderSV.value);
        }),
    [cb, sv]
  );
}
