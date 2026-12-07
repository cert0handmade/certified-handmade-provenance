import type { EncryptedKeyBackup } from '../crypto/keyBackup';
import { decryptKeyBackup, KEY_BACKUP_FORMAT, KEY_BACKUP_VERSION } from '../crypto/keyBackup';
import { restoreAuthorKeyFromBackup, type AuthorKeyRecord } from '../storage/keyStore';
import { checkGoogleDriveEnvironmentSupport } from './config';
import {
  CHM_APP_PROPERTY_VALUE,
  DRIVE_APPDATA_SPACE,
  GoogleDriveClient,
  type DriveFileMetadata,
} from './driveApi';
import { appPropertyClause, driveParentsClause } from './driveQuery';
import { googleAuthManager, type InMemoryGoogleAuthManager } from './gisAuth';

export const DRIVE_KEY_BACKUP_ROLE = 'key-backup' as const;

export interface DriveEncryptedKeyBackupMeta {
  fileId: string;
  fileName: string;
  modifiedTime?: string;
  fingerprintShort?: string;
  label?: string;
}

export interface DriveKeyBackupOptions {
  authManager?: InMemoryGoogleAuthManager;
  driveClient?: GoogleDriveClient;
  /** If true, opens the Google OAuth consent/account selector when not connected. Defaults to true. */
  connectIfNeeded?: boolean;
}

function assertValidEncryptedKeyBackup(backup: EncryptedKeyBackup): void {
  if (
    !backup ||
    typeof backup !== 'object' ||
    backup.format !== KEY_BACKUP_FORMAT ||
    backup.version !== KEY_BACKUP_VERSION ||
    backup.cipher !== 'AES-256-GCM' ||
    backup.kdf !== 'PBKDF2-SHA256' ||
    typeof backup.ciphertext !== 'string' ||
    backup.ciphertext.length < 32
  ) {
    throw new Error('Only client-side AES-256-GCM encrypted key backups can be uploaded to Google Drive.');
  }
  // Defensive zero-knowledge guard: never allow raw seed or private key fields.
  const raw = backup as unknown as Record<string, unknown>;
  if ('seed32' in raw || 'privateKey' in raw || 'secretKey' in raw || 'rawSeed' in raw) {
    throw new Error('Refusing to upload unencrypted private key material to Google Drive.');
  }
}

async function resolveDriveAccessToken(options?: DriveKeyBackupOptions): Promise<string> {
  const authManager = options?.authManager ?? googleAuthManager;
  const connectIfNeeded = options?.connectIfNeeded ?? true;
  const state = authManager.getState();
  if (state.connected) {
    try {
      return authManager.getAccessTokenOrThrow();
    } catch {
      // Token expired — fall through to reconnect if allowed.
    }
  }
  if (!connectIfNeeded) {
    throw new Error('Google Drive is not connected.');
  }
  const env = checkGoogleDriveEnvironmentSupport();
  if (!env.supported) {
    throw new Error(env.message);
  }
  await authManager.connectInteractive({ prompt: 'select_account' });
  return authManager.getAccessTokenOrThrow();
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

/**
 * Uploads an already client-side AES-256-GCM encrypted key backup (.chkey.json)
 * to the user's hidden Google Drive `appDataFolder`.
 *
 * Zero-knowledge guarantee: only the passphrase-encrypted `EncryptedKeyBackup`
 * envelope is ever transmitted; raw private key bytes never leave the browser.
 */
export async function saveEncryptedKeyBackupToDrive(
  backup: EncryptedKeyBackup,
  options?: DriveKeyBackupOptions & { existingFileId?: string | null },
): Promise<{ fileId: string; modifiedTime: string; fileName: string }> {
  assertValidEncryptedKeyBackup(backup);
  const accessToken = await resolveDriveAccessToken(options);
  const driveClient = options?.driveClient ?? new GoogleDriveClient();

  const { folder } = await driveClient.ensureVaultRootFolder({ accessToken });
  const fpShort = backup.fingerprint.slice(0, 12).toLowerCase();
  const safeName = (backup.label || 'artist-key').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 32) || 'artist-key';
  const opaqueFileName = `chm-key-backup-${safeName}-${fpShort}.chkey.json`;

  let existingFileId = options?.existingFileId ?? undefined;
  if (!existingFileId) {
    const existing = await driveClient.listAppFiles({
      accessToken,
      spaces: DRIVE_APPDATA_SPACE,
      query: `${driveParentsClause(folder.id)} and trashed=false and ${appPropertyClause('chmApp', CHM_APP_PROPERTY_VALUE)} and ${appPropertyClause('chmRole', DRIVE_KEY_BACKUP_ROLE)} and ${appPropertyClause('chmFingerprint', fpShort)}`,
      pageSize: 5,
    });
    if (existing.length > 0) {
      existingFileId = existing[0].id;
    }
  }

  const uploaded = await driveClient.upsertJsonFile({
    accessToken,
    folderId: folder.id,
    existingFileId,
    opaqueFileName,
    appProperties: {
      chmRole: DRIVE_KEY_BACKUP_ROLE,
      chmFingerprint: fpShort,
      chmKeyLabel: backup.label.slice(0, 48),
      chmBackupVersion: String(KEY_BACKUP_VERSION),
    },
    jsonPayload: backup,
  });

  return {
    fileId: uploaded.id,
    modifiedTime: uploaded.modifiedTime ?? new Date().toISOString(),
    fileName: uploaded.name || opaqueFileName,
  };
}

/**
 * Lists encrypted key backups stored in the user's hidden Google Drive `appDataFolder`.
 */
export async function listEncryptedKeyBackupsFromDrive(
  options?: DriveKeyBackupOptions,
): Promise<DriveEncryptedKeyBackupMeta[]> {
  const accessToken = await resolveDriveAccessToken(options);
  const driveClient = options?.driveClient ?? new GoogleDriveClient();
  const { folder } = await driveClient.ensureVaultRootFolder({ accessToken });

  const files: DriveFileMetadata[] = await driveClient.listAppFiles({
    accessToken,
    spaces: DRIVE_APPDATA_SPACE,
    query: `${driveParentsClause(folder.id)} and trashed=false and ${appPropertyClause('chmApp', CHM_APP_PROPERTY_VALUE)} and ${appPropertyClause('chmRole', DRIVE_KEY_BACKUP_ROLE)}`,
    pageSize: 50,
  });

  return files
    .map((f) => ({
      fileId: f.id,
      fileName: f.name,
      modifiedTime: f.modifiedTime,
      fingerprintShort: f.appProperties?.chmFingerprint,
      label: f.appProperties?.chmKeyLabel,
    }))
    .sort((a, b) => (b.modifiedTime ?? '').localeCompare(a.modifiedTime ?? ''));
}

/**
 * Downloads an encrypted key backup JSON from Google Drive `appDataFolder`.
 */
export async function downloadEncryptedKeyBackupFromDrive(
  fileId: string,
  options?: DriveKeyBackupOptions,
): Promise<EncryptedKeyBackup> {
  const accessToken = await resolveDriveAccessToken(options);
  const driveClient = options?.driveClient ?? new GoogleDriveClient();
  const raw = await driveClient.downloadJsonFile<EncryptedKeyBackup>({ accessToken, fileId });
  assertValidEncryptedKeyBackup(raw);
  return raw;
}

/**
 * Non-destructive restore test: downloads the encrypted key backup from Google Drive,
 * decrypts it locally with the user's passphrase, verifies it matches `expectedPublicKey`,
 * and immediately zeroizes the decrypted seed in memory.
 */
export async function verifyEncryptedKeyBackupFromDrive(
  fileId: string,
  passphrase: string,
  expectedPublicKey: Uint8Array,
  options?: DriveKeyBackupOptions,
): Promise<{ matched: boolean; label: string; fingerprint: string }> {
  const encrypted = await downloadEncryptedKeyBackupFromDrive(fileId, options);
  const decrypted = await decryptKeyBackup(encrypted, passphrase);
  try {
    const matched = sameBytes(decrypted.publicKey32, expectedPublicKey);
    return {
      matched,
      label: decrypted.label,
      fingerprint: decrypted.fingerprint,
    };
  } finally {
    decrypted.seed32.fill(0);
  }
}

/**
 * Downloads an encrypted key backup from Google Drive `appDataFolder` and restores
 * it into local IndexedDB using the user's passphrase.
 */
export async function restoreEncryptedKeyBackupFromDrive(
  fileId: string,
  passphrase: string,
  options?: DriveKeyBackupOptions,
): Promise<AuthorKeyRecord> {
  const encrypted = await downloadEncryptedKeyBackupFromDrive(fileId, options);
  return restoreAuthorKeyFromBackup(encrypted, passphrase);
}
