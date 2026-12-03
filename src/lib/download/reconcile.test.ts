jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///doc/',
  getInfoAsync: jest.fn().mockResolvedValue({ exists: true }),
  readDirectoryAsync: jest.fn().mockResolvedValue([]),
  deleteAsync: jest.fn().mockResolvedValue(undefined),
}));

import { removeItem } from '@/lib/storage';
import { type DownloadMetadata, reconcileDownloads, saveDownloadMetadata } from './index';
import * as FileSystem from 'expo-file-system/legacy';

const mockRead = FileSystem.readDirectoryAsync as jest.Mock;
const mockDelete = FileSystem.deleteAsync as jest.Mock;

const entry = (videoId: string, uri: string): DownloadMetadata => ({
  videoId,
  title: `Title ${videoId}`,
  thumbnail: '',
  uri,
  size: 1,
  resolution: 720,
  downloadedAt: 0,
});

beforeEach(() => {
  // Wipe the persisted download map between tests (in-memory mmkv mock).
  removeItem('download_metadata');
  mockRead.mockClear().mockResolvedValue([]);
  mockDelete.mockClear().mockResolvedValue(undefined);
});

describe('reconcileDownloads', () => {
  it('deletes an unowned partial but spares the resume point of an active task', async () => {
    mockRead.mockResolvedValue(['42.mp4', '7.mp4']);

    const removed = await reconcileDownloads(new Set(['7']));

    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledWith('file:///doc/videos/42.mp4', { idempotent: true });
    expect(removed).toEqual(['42']);
  });

  it('keeps the title-named file an entry owns and still removes a stale duplicate', async () => {
    saveDownloadMetadata(entry('9', 'file:///doc/videos/Some title [9].mp4'));
    mockRead.mockResolvedValue(['Some title [9].mp4', 'Some title.mp4']);

    const removed = await reconcileDownloads();

    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledWith('file:///doc/videos/Some title.mp4', {
      idempotent: true,
    });
    expect(removed).toEqual(['Some title']);
  });
});
