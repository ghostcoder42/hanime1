import { useVideoDetail } from '@/api/video-queries';
import { ScreenErrorBoundary } from '@/components/error-boundary';
import { GesturePlayer } from '@/components/player/gesture-player';
import { SafeAreaView } from '@/components/safe-area-view';
import { EpisodeRail } from '@/components/watch/episode-rail';
import { useWatchLayout } from '@/components/watch/use-watch-layout';
import { VideoMeta } from '@/components/watch/video-meta';
import { toOfflineDetail } from '@/lib/download/offline-detail';
import {
  useEpisodeSwitch,
  usePlaybackSettings,
  useVideoDownload,
  useVideoFullscreen,
  useWatchPlayer,
} from '@/lib/hooks';
import { useTranslate } from '@/lib/i18n/utils';
import { AppNetworkError, networkErrorMessage } from '@/lib/network/errors';
import { useDownloadedStore, useHistoryStore } from '@/lib/stores';
import { useLocalSearchParams, useNavigation } from 'expo-router';
import { useVideoPlayer } from 'expo-video';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { showMessage } from 'react-native-flash-message';
import Animated from 'react-native-reanimated';

export { ScreenErrorBoundary as ErrorBoundary };

export default function WatchScreen() {
  const t = useTranslate();
  const params = useLocalSearchParams<{ id: string }>();
  const id = params.id;

  const {
    data: queryData,
    isLoading,
    isError,
    error,
    refetch,
  } = useVideoDetail({
    variables: { id },
  });
  const addToHistory = useHistoryStore((s) => s.addToHistory);

  const [selectedResolution, setSelectedResolution] = useState<number | null>(null);

  // Offline-first: render from local metadata immediately; download.uri
  // stays the player source after fresh data lands, so playback continues.
  const download = useDownloadedStore((s) => s.downloads.find((d) => d.videoId === id) ?? null);
  const offlineDetail = download ? toOfflineDetail(download) : null;
  const data = queryData ?? offlineDetail ?? undefined;

  // 404/410 = removed from the site. With a local download the screen stays
  // playable; notify once. Other failures stay silent while offline data shows.
  const isRemoved = isError && error instanceof AppNetworkError && error.kind === 'notFound';
  const removedNotifiedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!isRemoved || !offlineDetail || removedNotifiedFor.current === id) return;
    removedNotifiedFor.current = id;
    showMessage({ message: t('detail.videoRemoved'), type: 'warning', position: 'top' });
  }, [isRemoved, offlineDetail, id, t]);

  useEffect(() => {
    if (data) {
      addToHistory({
        id: data.id,
        title: data.title,
        thumbnail: data.thumbnail,
        duration: data.duration,
        author: data.author,
      });
    }
  }, [data, addToHistory]);

  const resolution = selectedResolution ?? data?.sources[0]?.resolution ?? null;
  const activeSource = useMemo(
    () => data?.sources.find((s) => s.resolution === resolution) ?? data?.sources[0],
    [data, resolution]
  );

  const downloadState = useVideoDownload({
    videoId: id,
    videoUrl: activeSource?.url,
    title: data?.title ?? '',
    thumbnail: data?.thumbnail ?? '',
    resolution: activeSource?.resolution ?? 0,
    author: data?.author,
  });

  // Prefer the local file when downloaded (works fully offline).
  const videoSource = download?.uri ?? activeSource?.url;

  const { autoplay } = usePlaybackSettings();
  const navigation = useNavigation();
  // Focus guard shared with the player's construction callback (see below)
  // and useWatchPlayer.
  const isFocusedRef = useRef(true);

  const player = useVideoPlayer(videoSource ?? null, (p) => {
    p.loop = true;
    // Android defaults this to false: without it the long-press 2× boost
    // raises the pitch along with the speed (iOS and web default to true).
    p.preservesPitch = true;
    // Feed the custom control bar's progress updates (auto-hides when nothing
    // listens).
    p.timeUpdateEventInterval = 0.25;
    // Autoplay must be baked into construction: a play() after the source
    // lands races the native prepare and can be dropped. See use-watch-player.
    if (autoplay && isFocusedRef.current) {
      try {
        p.play();
      } catch {
        // Source not prepared yet — statusChange retry re-asserts autoplay.
      }
    }
  });

  useWatchPlayer({ player, autoplay, videoSource, navigation, isFocusedRef });

  // In-app fullscreen: style change only, playback never restarts.
  const [fullscreen, setFullscreen] = useState(false);
  useVideoFullscreen({
    fullscreen,
    navigation,
    onExitFullscreen: () => setFullscreen(false),
  });

  const { pendingId, switchTo } = useEpisodeSwitch(id);

  // The page scrolls as one and carries the player along (see
  // use-watch-layout). Fullscreen is a style change only, so the player
  // instance (and playback) survives.
  const layout = useWatchLayout(fullscreen);

  // Only gate on loading when there is nothing local to show — a downloaded
  // video must never sit behind a spinner while its metadata refreshes.
  if (isLoading && !offlineDetail) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator color="#fb7185" />
      </View>
    );
  }

  if (!data) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-8">
        <Text className="text-center text-sm leading-5 text-muted-foreground">
          {isRemoved
            ? t('detail.videoRemoved')
            : isError
              ? networkErrorMessage(error, t)
              : t('common.error')}
        </Text>
        <Pressable onPress={() => refetch()} className="mt-3 rounded-full bg-primary px-4 py-2">
          <Text className="text-primary-foreground">{t('common.retry')}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background" onLayout={layout.onLayout}>
      <SafeAreaView className="flex-1" edges={['bottom']}>
        {/* The whole page, the video's slot included. */}
        <Animated.ScrollView
          onScroll={layout.onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={{ paddingTop: layout.videoHeight, paddingBottom: 32 }}
        >
          <VideoMeta
            detail={data}
            resolution={resolution}
            onSelectResolution={setSelectedResolution}
            downloadState={downloadState}
          >
            {data.series ? (
              <EpisodeRail
                series={data.series}
                currentId={id}
                pendingId={pendingId}
                onSelect={switchTo}
              />
            ) : null}
          </VideoMeta>
        </Animated.ScrollView>
      </SafeAreaView>

      {/* Player band, painted above the page and shifted along with its
          scroll: the video scrolls away with the content, while a drag on it
          is still always a player gesture. box-none: the band is opaque (it
          hides the page passing behind the margins) but only the video may
          take touches — the margins belong to the page. */}
      <Animated.View
        pointerEvents="box-none"
        className={fullscreen ? 'absolute inset-0' : 'absolute left-0 right-0 top-0'}
        style={fullscreen ? undefined : layout.bandStyle}
      >
        <View pointerEvents="box-none" className="h-full w-full items-center bg-background">
          {videoSource ? (
            <GesturePlayer
              player={player}
              fullscreen={fullscreen}
              onToggleFullscreen={setFullscreen}
              title={data.title}
              style={layout.playerStyle}
            />
          ) : (
            <View style={layout.playerStyle} className="items-center justify-center bg-black">
              <Text className="text-white/70">No stream source</Text>
            </View>
          )}
        </View>
      </Animated.View>
    </View>
  );
}
