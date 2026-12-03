/**
 * Rows of the library's Downloads tab: in-flight tasks with their controls,
 * and finished downloads (tap opens the video).
 */
import { Icon } from '@/components/icon';
import { StyledImage } from '@/components/native-styled';
import { SeriesBadge } from '@/components/series-badge';
import type { DownloadMetadata } from '@/lib/download';
import { cancelDownload, pauseDownload, retryDownload } from '@/lib/download/download-video';
import { useTranslate } from '@/lib/i18n/utils';
import type { ActiveDownload } from '@/lib/stores/active-downloads-store';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

function formatBytes(bytes: number): string {
  if (!bytes) return '';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function formatDate(ts: number): string {
  return ts ? new Date(ts).toLocaleDateString() : '';
}

function Cover({ uri, videoId }: { uri: string; videoId: string }) {
  return (
    <View className="relative mr-3 h-16 w-28 overflow-hidden rounded bg-muted">
      <StyledImage source={uri} className="h-full w-full" contentFit="cover" />
      <SeriesBadge videoId={videoId} compact />
    </View>
  );
}

export function ActiveDownloadRow({ task }: { task: ActiveDownload }) {
  const t = useTranslate();
  const [busy, setBusy] = useState(false);
  const indeterminate = task.progress < 0;
  const pct = indeterminate ? 0 : Math.round(task.progress * 100);
  const barWidth = indeterminate ? 40 : pct;
  const errored = task.status === 'error';
  const paused = task.status === 'paused';

  const onCancel = async () => {
    setBusy(true);
    await cancelDownload(task.videoId);
  };

  // A failed task is removed (and its partial file cleaned) via the same
  // cancel path — there is no resumable left, it just clears the task.
  const onRetry = async () => {
    setBusy(true);
    const restarted = await retryDownload(task.videoId);
    // false = still offline / source gone; the task stays errored so the
    // user can delete it instead.
    if (!restarted) setBusy(false);
  };

  const onPause = async () => {
    setBusy(true);
    await pauseDownload(task.videoId);
    setBusy(false);
  };

  const statusText =
    task.status === 'error'
      ? `${t('library.failed')}${task.error ? `: ${task.error}` : ''}`
      : paused
        ? t('library.paused')
        : task.status === 'cancelled'
          ? t('library.cancelled')
          : indeterminate
            ? `${t('library.downloading')}…`
            : `${t('library.downloading')} · ${pct}%`;

  return (
    <View className="flex-row items-center px-4 py-2" testID="active-download-row">
      <Cover uri={task.thumbnail} videoId={task.videoId} />
      <View className="flex-1">
        <Text className="text-sm font-medium text-foreground" numberOfLines={2}>
          {task.title}
        </Text>
        <Text className="text-xs text-muted-foreground">{statusText}</Text>
        <View className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
          <View
            className={
              task.status === 'error'
                ? 'h-full bg-destructive'
                : paused
                  ? 'h-full bg-muted-foreground/50'
                  : 'h-full bg-sky-500'
            }
            style={{ width: `${barWidth}%` }}
          />
        </View>
      </View>
      {errored || paused ? (
        <View className="ml-2 flex-row gap-2">
          <Pressable
            onPress={onRetry}
            disabled={busy}
            className="items-center justify-center rounded-full bg-primary px-3 py-1.5"
            testID="active-download-resume"
          >
            <Text className="text-xs font-medium text-primary-foreground">
              {busy ? '…' : t('common.resume')}
            </Text>
          </Pressable>
          <Pressable
            onPress={onCancel}
            disabled={busy}
            className="items-center justify-center rounded-full bg-muted px-3 py-1.5"
            testID="active-download-delete"
          >
            <Text className="text-xs font-medium text-foreground">{t('common.delete')}</Text>
          </Pressable>
        </View>
      ) : (
        <View className="ml-2 flex-row gap-2">
          <Pressable
            onPress={onPause}
            disabled={busy || task.status !== 'downloading'}
            className="items-center justify-center rounded-full bg-muted px-3 py-1.5"
            testID="active-download-pause"
          >
            <Text className="text-xs font-medium text-foreground">{t('common.pause')}</Text>
          </Pressable>
          <Pressable
            onPress={onCancel}
            disabled={busy || task.status === 'cancelled'}
            className="items-center justify-center rounded-full bg-muted px-3 py-1.5"
            testID="active-download-cancel"
          >
            <Text className="text-xs font-medium text-foreground">
              {busy ? '…' : t('common.cancel')}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

export function DownloadRow({
  item,
  onRemove,
}: {
  item: DownloadMetadata;
  onRemove: (videoId: string) => void;
}) {
  const t = useTranslate();
  const router = useRouter();

  const confirmRemove = () => {
    Alert.alert(
      t('library.deleteDownloadTitle'),
      t('library.deleteDownloadMsg', { title: item.title }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => onRemove(item.videoId),
        },
      ]
    );
  };

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/watch/[id]', params: { id: item.videoId } })}
      className="flex-row items-center px-4 py-2"
    >
      <Cover uri={item.thumbnail} videoId={item.videoId} />
      <View className="flex-1">
        <Text className="text-sm font-medium text-foreground" numberOfLines={2}>
          {item.title}
        </Text>
        {item.author ? <Text className="text-xs text-muted-foreground">{item.author}</Text> : null}
        <Text className="text-xs text-muted-foreground">
          {item.resolution}p{item.size ? ` · ${formatBytes(item.size)}` : ''} ·{' '}
          {formatDate(item.downloadedAt)}
        </Text>
      </View>
      <Pressable
        onPress={confirmRemove}
        hitSlop={8}
        className="ml-2 items-center justify-center rounded-full bg-muted p-2"
        testID="download-delete"
      >
        <Icon name="trash" size={16} color="#ef4444" />
      </Pressable>
    </Pressable>
  );
}
