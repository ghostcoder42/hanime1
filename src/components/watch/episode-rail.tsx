/**
 * The series' episodes under the watch-screen metadata: a horizontal rail in
 * episode order (first upload first) that bleeds to the screen edges. The
 * current episode is highlighted and kept centred; tapping another one
 * switches to it in place.
 */
import { StyledImage } from '@/components/native-styled';
import type { VideoSeries } from '@/lib/hanime1/types';
import { useTranslate } from '@/lib/i18n/utils';
import { useCallback, useEffect, useRef } from 'react';
import type { ScrollViewInstance } from 'react-native';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

const GAP = 12;

/** Card width follows the window so the rail shows a few cards on any screen. */
function cardWidth(windowWidth: number): number {
  return Math.round(Math.min(Math.max(windowWidth * 0.22, 150), 256));
}

export function EpisodeRail({
  series,
  currentId,
  pendingId,
  onSelect,
}: {
  series: VideoSeries;
  currentId: string;
  /** Episode whose detail is being fetched for a switch. */
  pendingId: string | null;
  onSelect: (id: string) => void;
}) {
  const t = useTranslate();
  const { width } = useWindowDimensions();
  const card = cardWidth(width);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const currentIndex = series.episodes.findIndex((episode) => episode.id === currentId);

  const centerCurrent = useCallback(
    (animated: boolean) => {
      if (currentIndex < 0) return;
      const x = Math.max(0, currentIndex * (card + GAP) - (width - card) / 2);
      scrollRef.current?.scrollTo({ x, animated });
    },
    [currentIndex, card, width]
  );

  // First centring must wait for the content layout; later ones (a switch,
  // a rotation) follow `centerCurrent` changing.
  const awaitingLayout = useRef(true);
  useEffect(() => {
    if (!awaitingLayout.current) centerCurrent(true);
  }, [centerCurrent]);

  return (
    <View className="mt-4">
      <View className="flex-row items-center gap-2">
        <Text className="text-xs font-semibold uppercase text-muted-foreground">
          {t('detail.episodes')}
        </Text>
        <Text className="text-xs text-muted-foreground">
          {t('detail.episodeCount', { count: series.total })}
        </Text>
      </View>
      <Text className="mt-0.5 text-sm font-medium text-foreground" numberOfLines={1}>
        {series.name}
      </Text>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        // Bleed to the screen edges from inside the parent's horizontal padding.
        style={{ marginHorizontal: -16 }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, gap: GAP }}
        onContentSizeChange={() => {
          if (!awaitingLayout.current) return;
          awaitingLayout.current = false;
          centerCurrent(false);
        }}
      >
        {series.episodes.map((episode) => {
          const isCurrent = episode.id === currentId;
          return (
            <Pressable
              key={episode.id}
              onPress={() => onSelect(episode.id)}
              disabled={isCurrent || pendingId !== null}
              testID="episode-card"
              className="shrink-0"
              style={{ width: card }}
            >
              <View
                className={`relative aspect-[16/9] overflow-hidden rounded-lg border-2 bg-muted ${
                  isCurrent ? 'border-primary' : 'border-transparent'
                }`}
              >
                {episode.thumbnail ? (
                  <StyledImage
                    source={episode.thumbnail}
                    className="h-full w-full"
                    contentFit="cover"
                    recyclingKey={episode.id}
                  />
                ) : null}
                <View className="absolute left-1 top-1 rounded bg-black/70 px-1.5 py-0.5">
                  <Text className="text-[10px] font-semibold text-white">
                    {t('detail.episodeNumber', { n: episode.position })}
                  </Text>
                </View>
                {isCurrent ? (
                  <View className="absolute inset-x-0 bottom-0 items-center bg-primary py-0.5">
                    <Text className="text-[10px] font-semibold text-primary-foreground">
                      {t('detail.currentEpisode')}
                    </Text>
                  </View>
                ) : episode.duration ? (
                  <View className="absolute bottom-1 right-1 rounded bg-black/70 px-1 py-0.5">
                    <Text className="text-[10px] font-medium text-white">{episode.duration}</Text>
                  </View>
                ) : null}
                {episode.id === pendingId ? (
                  <View className="absolute inset-0 items-center justify-center bg-black/60">
                    <ActivityIndicator color="#fb7185" />
                  </View>
                ) : null}
              </View>
              {/* Episodes the page left unrendered have no title — the position stands in. */}
              <Text
                className={`mt-1 text-xs leading-4 ${
                  isCurrent ? 'font-semibold text-primary' : 'font-medium text-foreground'
                }`}
                numberOfLines={2}
              >
                {episode.title || t('detail.episodeNumber', { n: episode.position })}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
