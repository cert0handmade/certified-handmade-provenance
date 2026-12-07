import { describe, expect, it, vi } from 'vitest';
import { encryptKeyBackup, type EncryptedKeyBackup } from '../../src/core/crypto/keyBackup';
import { derivePublicKeyFromSeed } from '../../src/core/crypto/ed25519';
import {
  DRIVE_KEY_BACKUP_ROLE,
  listEncryptedKeyBackupsFromDrive,
  saveEncryptedKeyBackupToDrive,
  verifyEncryptedKeyBackupFromDrive,
} from '../../src/core/google/driveKeyBackup';
import type { DriveFileMetadata, GoogleDriveClient } from '../../src/core/google/driveApi';
import type { InMemoryGoogleAuthManager } from '../../src/core/google/gisAuth';
import { SUPPORTED_LOCALES } from '../../src/core/storage/consent';
import { SIMPLE_I18N } from '../../src/i18n/simple';

function createMockDriveEnv() {
  const files = new Map<string, { meta: DriveFileMetadata; payload: unknown }>();
  let nextId = 1;

  const authManager = {
    getState: () => ({
      connected: true,
      account: { accountKey: 'acct-1', emailAddress: 'artist@example.com' },
      lastError: null,
    }),
    getAccessTokenOrThrow: () => 'mock-access-token',
    connectInteractive: vi.fn(),
  } as unknown as InMemoryGoogleAuthManager;

  const driveClient = {
    ensureVaultRootFolder: vi.fn(async () => ({
      folder: {
        id: 'root-folder-1',
        name: 'Certified Handmade',
        mimeType: 'application/vnd.google-apps.folder',
      },
      recovered: false,
      created: false,
    })),
    listAppFiles: vi.fn(async () => Array.from(files.values()).map((entry) => entry.meta)),
    upsertJsonFile: vi.fn(async (params: {
      existingFileId?: string;
      opaqueFileName: string;
      appProperties: Record<string, string>;
      jsonPayload: unknown;
    }) => {
      const id = params.existingFileId ?? `drive-file-${nextId++}`;
      const meta: DriveFileMetadata = {
        id,
        name: params.opaqueFileName,
        mimeType: 'application/json',
        modifiedTime: '2026-12-06T12:00:00.000Z',
        appProperties: params.appProperties,
      };
      files.set(id, { meta, payload: params.jsonPayload });
      return meta;
    }),
    downloadJsonFile: vi.fn(async (params: { fileId: string }) => {
      const entry = files.get(params.fileId);
      if (!entry) throw new Error('File not found');
      return entry.payload;
    }),
  } as unknown as GoogleDriveClient;

  return { authManager, driveClient, files };
}

describe('Google Drive zero-knowledge encrypted key backup', () => {
  it('uploads AES-256-GCM encrypted backup to appDataFolder, lists it, and passes restore test check', async () => {
    const seed32 = new Uint8Array(32);
    seed32.fill(0x42);
    const publicKey32 = derivePublicKeyFromSeed(seed32);
    const passphrase = 'correct-horse-battery-staple';

    const backup = await encryptKeyBackup({
      seed32,
      publicKey32,
      passphrase,
      label: 'Sakura Artist',
      iterations: 100_000,
    });

    const { authManager, driveClient, files } = createMockDriveEnv();

    const saved = await saveEncryptedKeyBackupToDrive(backup, { authManager, driveClient });
    expect(saved.fileId).toBe('drive-file-1');
    expect(saved.fileName).toContain('.chkey.json');

    // Verify stored payload is strictly encrypted and contains no raw seed
    const stored = files.get(saved.fileId);
    expect(stored).toBeDefined();
    expect(stored?.meta.appProperties?.chmRole).toBe(DRIVE_KEY_BACKUP_ROLE);
    const serialized = JSON.stringify(stored?.payload);
    expect(serialized).toContain('AES-256-GCM');
    expect(serialized).not.toContain('seed32');
    expect(serialized).not.toContain('privateKey');

    const listed = await listEncryptedKeyBackupsFromDrive({ authManager, driveClient });
    expect(listed).toHaveLength(1);
    expect(listed[0].fileId).toBe(saved.fileId);
    expect(listed[0].label).toBe('Sakura Artist');

    // Restore test check with correct passphrase succeeds
    const verified = await verifyEncryptedKeyBackupFromDrive(
      saved.fileId,
      passphrase,
      publicKey32,
      { authManager, driveClient },
    );
    expect(verified.matched).toBe(true);
    expect(verified.label).toBe('Sakura Artist');

    // Restore test check with wrong passphrase fails
    await expect(
      verifyEncryptedKeyBackupFromDrive(saved.fileId, 'wrong-passphrase', publicKey32, {
        authManager,
        driveClient,
      }),
    ).rejects.toThrow();
  });

  it('refuses to upload unencrypted or malformed key payloads', async () => {
    const { authManager, driveClient } = createMockDriveEnv();
    const malformed = {
      format: 'certified-handmade-key-backup',
      version: 1,
      kdf: 'PBKDF2-SHA256',
      cipher: 'AES-256-GCM',
      ciphertext: 'a'.repeat(64),
      seed32: 'raw-secret-material',
    } as unknown as EncryptedKeyBackup;

    await expect(
      saveEncryptedKeyBackupToDrive(malformed, { authManager, driveClient }),
    ).rejects.toThrow(/unencrypted private key/i);
  });

  it('provides driveBackup and useCases translations across all 13 locales', () => {
    for (const locale of SUPPORTED_LOCALES) {
      const entry = SIMPLE_I18N[locale];
      expect(entry.driveBackup.optionDriveTitle.length).toBeGreaterThan(3);
      expect(entry.driveBackup.optionLocalTitle.length).toBeGreaterThan(3);
      expect(entry.driveBackup.passphraseWarningBody.length).toBeGreaterThan(10);
      expect(entry.driveBackup.testRestoreBtn.length).toBeGreaterThan(3);
      expect(entry.useCases.items).toHaveLength(4);
      expect(entry.useCases.snsNoticeBody.length).toBeGreaterThan(10);
    }
  });
});
