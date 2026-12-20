import {
  CHM_APP_PROPERTY_VALUE,
  DRIVE_APPDATA_SPACE,
  GoogleDriveClient,
} from '../google/driveApi';
import { appPropertyClause, driveParentsClause } from '../google/driveQuery';
import type { InMemoryGoogleAuthManager } from '../google/gisAuth';
import { defaultGoogleDriveProvider } from '../google';
import { exportCollection, listItems, previewImport } from './store';

export const COLLECT_DRIVE_ROLE = 'collect-bookmarks';
export const COLLECT_DRIVE_FILENAME = 'chm-collect-bookmarks.json';

export interface CollectDriveSyncResult {
  totalCount: number;
  addedFromDrive: number;
  byteSize: number;
  syncedAt: string;
}

export interface LocalCollectSummary {
  count: number;
  estimatedBytes: number;
}

export async function getLocalCollectSummary(): Promise<LocalCollectSummary> {
  const [items, json] = await Promise.all([listItems(), exportCollection()]);
  return {
    count: items.length,
    estimatedBytes: new TextEncoder().encode(json).byteLength,
  };
}

export async function syncCollectWithGoogleDrive(options?: {
  authManager?: InMemoryGoogleAuthManager;
  driveClient?: GoogleDriveClient;
}): Promise<CollectDriveSyncResult> {
  const authManager = options?.authManager ?? defaultGoogleDriveProvider.getAuthManager();
  const driveClient = options?.driveClient ?? new GoogleDriveClient();

  const accessToken = authManager.getAccessTokenOrThrow();
  const { folder } = await driveClient.ensureVaultRootFolder({ accessToken });

  const files = await driveClient.listAppFiles({
    accessToken,
    spaces: DRIVE_APPDATA_SPACE,
    query: `${driveParentsClause(folder.id)} and trashed=false and ${appPropertyClause('chmApp', CHM_APP_PROPERTY_VALUE)} and ${appPropertyClause('chmRole', COLLECT_DRIVE_ROLE)}`,
    pageSize: 5,
  });

  let existingFileId: string | undefined;
  let addedFromDrive = 0;

  if (files.length > 0) {
    existingFileId = files[0].id;
    const remotePayload = await driveClient.downloadJsonFile<unknown>({
      accessToken,
      fileId: existingFileId,
    });
    if (remotePayload && typeof remotePayload === 'object') {
      const remoteJson = JSON.stringify(remotePayload);
      const file = new File([remoteJson], COLLECT_DRIVE_FILENAME, { type: 'application/json' });
      const preview = await previewImport(file);
      if (preview.added > 0) {
        await preview.commit();
        addedFromDrive = preview.added;
      }
    }
  }

  const mergedJson = await exportCollection();
  const mergedPayload = JSON.parse(mergedJson) as { items?: unknown[] };
  const byteSize = new TextEncoder().encode(mergedJson).byteLength;

  await driveClient.upsertJsonFile({
    accessToken,
    folderId: folder.id,
    existingFileId,
    opaqueFileName: COLLECT_DRIVE_FILENAME,
    appProperties: {
      chmRole: COLLECT_DRIVE_ROLE,
      chmSchema: '1',
    },
    jsonPayload: mergedPayload,
  });

  return {
    totalCount: Array.isArray(mergedPayload.items) ? mergedPayload.items.length : 0,
    addedFromDrive,
    byteSize,
    syncedAt: new Date().toISOString(),
  };
}
