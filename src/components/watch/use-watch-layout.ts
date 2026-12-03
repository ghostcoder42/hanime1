/**
 * Where the watch screen puts the player.
 *
 * The page scrolls as one, the player with it. The player stays an overlay
 * above the page, shifted along by the page's scroll offset: a drag on the
 * video is therefore always a player gesture (volume/brightness), never a
 * scroll, and the page scrolls from below it and from the margins beside
 * it. Portrait leaves no margin, landscape keeps a slim one either side so
 * there is always somewhere to scroll from.
 */
import { useCallback, useState } from 'react';
import {
  type LayoutChangeEvent,
  PixelRatio,
  type StyleProp,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';
import {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Landscape: the blank either side of the band, as a share of the screen width. */
const MARGIN_SHARE = 0.04;

const FULLSCREEN_STYLE: ViewStyle[] = [
  { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  { zIndex: 100 },
];

export function useWatchLayout(fullscreen: boolean) {
  const window = useWindowDimensions();
  const bottomInset = useSafeAreaInsets().bottom;
  // The screen root starts under the native header, so it isn't the window;
  // the window size stands in until the first layout.
  const [root, setRoot] = useState({ width: 0, height: 0 });
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setRoot((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
  }, []);

  const width = root.width || window.width;
  const height = root.height || window.height;

  const density = PixelRatio.get();
  let videoWidth = width;
  let videoHeight = (width * 9) / 16;
  if (width > height) {
    const screenPx = Math.round(width * density);
    const usablePx = Math.round((height - bottomInset) * density);
    // Never taller than the screen: on a phone held sideways that, not the margin, is the limit.
    const widest = Math.min(
      screenPx - 2 * Math.round(screenPx * MARGIN_SHARE),
      (usablePx * 16) / 9
    );
    // Whole pixels: a width that is a multiple of 16px keeps the 16:9 height whole too.
    const videoPx = Math.floor(widest / 16) * 16;
    videoWidth = videoPx / density;
    videoHeight = (videoPx * 9) / 16 / density;
  }

  /** The page's scroll offset; the inline band is shifted by its negative. */
  const offsetSV = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler(({ contentOffset: { y } }) => {
    offsetSV.value = y;
  });
  const bandStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -offsetSV.value }] }));

  const playerStyle: StyleProp<ViewStyle> = fullscreen
    ? FULLSCREEN_STYLE
    : { width: videoWidth, height: videoHeight };

  return { onLayout, onScroll, bandStyle, videoHeight, playerStyle };
}
