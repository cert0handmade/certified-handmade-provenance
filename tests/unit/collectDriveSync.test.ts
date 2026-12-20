import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COLLECT_DRIVE_FILENAME,
  COLLECT_DRIVE_ROLE,
  syncCollectWithGoogleDrive,
} from '../../src/core/collect/driveSync';
import * as store from '../../src/core/collect/store';

vi.mock('../../src/core/collect/store', () => ({
  exportCollection: vi.fn(),
  listItems: vi.fn(),
  previewImport: vi.fn(),
}));

describe('syncCollectWithGoogleDrive', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('downloads remote bookmarks, merges new items, and uploads merged compact JSON', async () => {
    const commit = vi.fn().mockResolvedValue(undefined);
    vi.mocked(store.previewImport).mockResolvedValue({
      added: 2,
      duplicates: 1,
      conflicts: 0,
      commit,
    });
    const mergedJson = JSON.stringify({
      format: 'chm-collect',
      version: 1,
      items: [{ id: '1' }, { id: '2' }, { id: '3' }],
    });
    vi.mocked(store.exportCollection).mockResolvedValue(mergedJson);

    const authManager = {
      getAccessTokenOrThrow: vi.fn().mockReturnValue('fake-token'),
    } as never;

    const driveClient = {
      ensureVaultRootFolder: vi.fn().mockResolvedValue({ folder: { id: 'folder-1' } }),
      listAppFiles: vi.fn().mockResolvedValue([{ id: 'file-1', name: COLLECT_DRIVE_FILENAME }]),
      downloadJsonFile: vi.fn().mockResolvedValue({
        format: 'chm-collect',
        version: 1,
        items: [{ id: '2' }, { id: '3' }],
      }),
      upsertJsonFile: vi.fn().mockResolvedValue({ id: 'file-1' }),
    } as never;

    const result = await syncCollectWithGoogleDrive({ authManager, driveClient });

    expect(store.previewImport).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(driveClient.upsertJsonFile).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: 'fake-token',
        folderId: 'folder-1',
        existingFileId: 'file-1',
        opaqueFileName: COLLECT_DRIVE_FILENAME,
        appProperties: {
          chmRole: COLLECT_DRIVE_ROLE,
          chmSchema: '1',
        },
      }),
    );
    expect(result.totalCount).toBe(3);
    expect(result.addedFromDrive).toBe(2);
    expect(result.byteSize).toBe(new TextEncoder().encode(mergedJson).byteLength);
  });

  it('uploads local bookmarks when no remote file exists yet', async () => {
    const mergedJson = JSON.stringify({
      format: 'chm-collect',
      version: 1,
      items: [{ id: '1' }],
    });
    vi.mocked(store.exportCollection).mockResolvedValue(mergedJson);

    const authManager = {
      getAccessTokenOrThrow: vi.fn().mockReturnValue('fake-token'),
    } as never;

    const driveClient = {
      ensureVaultRootFolder: vi.fn().mockResolvedValue({ folder: { id: 'folder-1' } }),
      listAppFiles: vi.fn().mockResolvedValue([]),
      downloadJsonFile: vi.fn(),
      upsertJsonFile: vi.fn().mockResolvedValue({ id: 'new-file-1' }),
    } as never;

    const result = await syncCollectWithGoogleDrive({ authManager, driveClient });

    expect(store.previewImport).not.toHaveBeenCalled();
    expect(driveClient.downloadJsonFile).not.toHaveBeenCalled();
    expect(driveClient.upsertJsonFile).toHaveBeenCalledWith(
      expect.objectContaining({
        existingFileId: undefined,
        opaqueFileName: COLLECT_DRIVE_FILENAME,
      }),
    );
    expect(result.totalCount).toBe(1);
    expect(result.addedFromDrive).toBe(0);
  });
});
