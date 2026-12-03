/**
 * The player's gesture surface: a bare view carrying the composed gesture
 * and reporting its size to the worklets.
 */
import type { LayoutChangeEvent } from 'react-native';
import { View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { ABS_FILL } from './player-shared';
import type { AnyGesture } from './use-player-gestures';

interface PlayerTouchSurfaceProps {
  gesture: AnyGesture;
  onLayout: (e: LayoutChangeEvent) => void;
}

export function PlayerTouchSurface({ gesture, onLayout }: PlayerTouchSurfaceProps) {
  return (
    <GestureDetector gesture={gesture}>
      <View style={ABS_FILL} collapsable={false} onLayout={onLayout} />
    </GestureDetector>
  );
}
