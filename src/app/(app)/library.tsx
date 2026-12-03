import { ScreenErrorBoundary } from '@/components/error-boundary';
import { ActiveDownloadRow, DownloadRow } from '@/components/library/download-rows';
import { SafeAreaView } from '@/components/safe-area-view';
import { VideoGrid } from '@/components/video-grid';
import type { TxKeyPath } from '@/lib/i18n/types';
import { useTranslate } from '@/lib/i18n/utils';
import { useDownloadedStore, useFavoritesStore, useHistoryStore } from '@/lib/stores';
import { useActiveDownloadsStore } from '@/lib/stores/active-downloads-store';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
} from 'react-native';

type Tab = 'history' | 'downloads' | 'favorites';

// Keys only — labels are translated inside LibraryScreen (a hook can't run at
// module scope).
const TAB_KEYS: Tab[] = ['downloads', 'favorites', 'history'];
const TAB_LABEL: Record<Tab, TxKeyPath> = {
  downloads: 'library.downloads',
  favorites: 'library.favorites',
  history: 'library.history',
};

function EmptyState({ label }: { label: string }) {
  return (
    <View className="flex-1 items-center justify-center py-20">
      <Text className="text-muted-foreground">{label}</Text>
    </View>
  );
}

function HistoryTab() {
  const t = useTranslate();
  const history = useHistoryStore((s) => s.history);
  const removeFromHistory = useHistoryStore((s) => s.removeFromHistory);
  const clearHistory = useHistoryStore((s) => s.clearHistory);

  if (history.length === 0) {
    return <EmptyState label={t('library.noHistory')} />;
  }

  const onClear = () =>
    Alert.alert(t('settings.clearHistory'), t('library.clearHistoryConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.clear'), style: 'destructive', onPress: clearHistory },
    ]);

  return (
    <View className="flex-1">
      <View className="flex-row justify-end px-4 py-2">
        <Pressable hitSlop={8} onPress={onClear}>
          <Text className="text-sm text-rose-500">{t('library.clearHistory')}</Text>
        </Pressable>
      </View>
      <VideoGrid
        items={history}
        contentContainerStyle={{ paddingBottom: 24 }}
        extraActions={(item) => [
          {
            id: 'remove-history',
            title: t('library.removeHistory'),
            image: 'trash',
            onPress: () => removeFromHistory(item.id),
          },
        ]}
      />
    </View>
  );
}

function FavoritesTab() {
  const t = useTranslate();
  const favorites = useFavoritesStore((s) => s.favorites);

  if (favorites.length === 0) {
    return <EmptyState label={t('library.noFavorites')} />;
  }

  return <VideoGrid items={favorites} contentContainerStyle={{ paddingBottom: 24 }} />;
}

function DownloadsTab() {
  const t = useTranslate();
  const downloads = useDownloadedStore((s) => s.downloads);
  const loaded = useDownloadedStore((s) => s.loaded);
  const hydrate = useDownloadedStore((s) => s.hydrate);
  const remove = useDownloadedStore((s) => s.remove);
  const activeTasks = useActiveDownloadsStore((s) => s.tasks);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const active = useMemo(
    () => Object.values(activeTasks).sort((a, b) => b.startedAt - a.startedAt),
    [activeTasks]
  );
  const activeIds = useMemo(() => new Set(active.map((t) => t.videoId)), [active]);

  const done = useMemo(
    () => downloads.filter((d) => !activeIds.has(d.videoId)),
    [downloads, activeIds]
  );

  const isEmpty = loaded && active.length === 0 && done.length === 0;

  return (
    <ScrollView
      className="flex-1"
      contentContainerStyle={isEmpty ? { flex: 1 } : { paddingBottom: 24 }}
    >
      {isEmpty ? (
        <EmptyState label={t('library.noDownloads')} />
      ) : (
        <>
          {active.map((task) => (
            <ActiveDownloadRow key={`active-${task.videoId}`} task={task} />
          ))}
          {done.map((entry) => (
            <DownloadRow key={entry.videoId} item={entry} onRemove={remove} />
          ))}
        </>
      )}
    </ScrollView>
  );
}

export { ScreenErrorBoundary as ErrorBoundary };

export default function LibraryScreen() {
  const t = useTranslate();
  const [activeTab, setActiveTab] = useState<Tab>('downloads');
  const pagerRef = useRef<ScrollViewInstance>(null);
  const { width } = useWindowDimensions();
  const TABS = useMemo(() => TAB_KEYS.map((key) => ({ key, label: t(TAB_LABEL[key]) })), [t]);

  const goToPage = useCallback(
    (index: number) => {
      setActiveTab(TABS[index].key);
      pagerRef.current?.scrollTo({ x: index * width, animated: true });
    },
    [width, TABS]
  );

  const onMomentumScrollEnd = useCallback(
    (e: { nativeEvent: { contentOffset: { x: number } } }) => {
      const page = Math.round(e.nativeEvent.contentOffset.x / width);
      if (page >= 0 && page < TABS.length && TABS[page].key !== activeTab) {
        setActiveTab(TABS[page].key);
      }
    },
    [width, activeTab, TABS]
  );

  const renderTab = (tab: Tab) => {
    switch (tab) {
      case 'history':
        return <HistoryTab />;
      case 'downloads':
        return <DownloadsTab />;
      case 'favorites':
        return <FavoritesTab />;
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <Text className="px-4 pb-2 pt-2 text-2xl font-bold text-foreground">
        {t('library.title')}
      </Text>
      <View className="flex-row border-b border-muted pb-0.5">
        {TABS.map((tab, index) => {
          const isActive = tab.key === activeTab;
          return (
            <Pressable
              key={tab.key}
              onPress={() => goToPage(index)}
              className={`flex-1 items-center py-3 ${isActive ? 'border-b-2 border-primary' : ''}`}
            >
              <Text
                className={
                  isActive ? 'text-sm font-medium text-primary' : 'text-sm text-muted-foreground'
                }
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        ref={pagerRef}
        className="flex-1"
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onMomentumScrollEnd}
      >
        {TABS.map((tab) => (
          <View key={tab.key} className="flex-1" style={{ width }}>
            {renderTab(tab.key)}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
