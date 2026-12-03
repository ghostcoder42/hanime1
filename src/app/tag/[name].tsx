import { useSearchVideos } from '@/api/video-queries';
import { ScreenErrorBoundary } from '@/components/error-boundary';
import { SafeAreaView } from '@/components/safe-area-view';
import { VideoGrid } from '@/components/video-grid';
import { useSeriesProbe } from '@/lib/hooks';
import { useTranslate } from '@/lib/i18n/utils';
import { networkErrorMessage } from '@/lib/network/errors';
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Text, View } from 'react-native';

export { ScreenErrorBoundary as ErrorBoundary };

export default function TagScreen() {
  const t = useTranslate();
  const params = useLocalSearchParams<{ name: string; type?: string }>();
  const name = params.name;
  // `query` tags (franchise/character, e.g. #絕區零) must be searched as free
  // text — the `tags[]` filter knows nothing about them.
  const searchTags = params.type === 'query' ? undefined : [name];
  const query = params.type === 'query' ? name : undefined;
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    refetch,
    isFetching,
    isError,
    error,
  } = useSearchVideos({ variables: { tags: searchTags, query } });

  const items = useMemo(() => data?.pages.flatMap((p) => p.items) ?? [], [data]);
  // A `query` tag is a text search; an attribute tag (`tags[]`) is browsing.
  useSeriesProbe(items, params.type === 'query');

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['bottom']}>
      <View className="px-4 pb-2 pt-2">
        <Text className="text-xl font-bold text-foreground" numberOfLines={1}>
          #{name}
        </Text>
      </View>
      <VideoGrid
        items={items}
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
        }}
        onRefresh={() => refetch()}
        isRefreshing={isFetching && !isLoading}
        isFetchingNextPage={isFetchingNextPage}
        isLoading={isLoading}
        errorText={isError ? networkErrorMessage(error, t) : undefined}
        onRetry={() => refetch()}
        contentContainerStyle={{ paddingBottom: 24 }}
      />
    </SafeAreaView>
  );
}
