import { useVideoSeries } from '@/lib/hooks';
import { useTranslate } from '@/lib/i18n/utils';
import { episodeNumberOf } from '@/lib/stores/series-store';
import { Text, View } from 'react-native';

/**
 * Tag on a video's cover stating where the episode sits in its series. Only
 * watch pages reveal series membership (see use-series), so it shows up once
 * one has been seen for the video. `compact` keeps just the number — for the
 * small row thumbnails of the downloads list.
 */
export function SeriesBadge({ videoId, compact = false }: { videoId: string; compact?: boolean }) {
  const t = useTranslate();
  const series = useVideoSeries(videoId);
  if (!series) return null;
  const episode = episodeNumberOf(series, videoId);

  return (
    <View
      testID="series-badge"
      className="absolute right-1 top-1 items-end rounded bg-black/70 px-1 py-0.5"
    >
      {episode ? (
        <Text className="text-[10px] font-semibold text-white">
          {t('detail.episodeNumber', { n: episode })}
        </Text>
      ) : null}
      {compact && episode ? null : (
        <Text className="text-[10px] font-medium text-white/80">
          {t('series.badge', { count: series.videoIds.length })}
        </Text>
      )}
    </View>
  );
}
