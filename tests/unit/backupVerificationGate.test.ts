import { describe, expect, it } from 'vitest';
import {
  getAuthorKeyBackupState,
  getAuthorKeyLastBackupAt,
  isAuthorKeyBackupReady,
  isAuthorKeyBackupStale,
  isAuthorKeyBackupVerified,
  needsAuthorKeyBackupAttention,
} from '../../src/core/storage/keyStore';
import type { AuthorKeyRecord } from '../../src/core/storage/keyStore';

function record(overrides: Partial<AuthorKeyRecord>): AuthorKeyRecord {
  return {
    id: 'test-key',
    label: 'Test Artist',
    publicKey: new Uint8Array(32),
    publicKeyBase64Url: 'test',
    fingerprintHex: '00'.repeat(32),
    fingerprintShort: 'CHM-0000-0000-0000-0000',
    storageMode: 'webcrypto-non-extractable',
    hasBackupDownloaded: false,
    createdAt: new Date(0).toISOString(),
    ...overrides,
  };
}

describe('backup verification gate', () => {
  it('blocks a newly created key until the backup is re-opened', () => {
    const key = record({ hasBackupDownloaded: true, hasBackupVerified: false });
    expect(isAuthorKeyBackupVerified(key)).toBe(false);
  });

  it('passes once the backup file was verified', () => {
    expect(isAuthorKeyBackupVerified(record({ hasBackupVerified: true }))).toBe(true);
  });

  it('grandfathers pre-flag records that already downloaded a backup', () => {
    expect(isAuthorKeyBackupVerified(record({ hasBackupDownloaded: true }))).toBe(true);
  });

  it('blocks keys with no backup at all', () => {
    expect(isAuthorKeyBackupVerified(record({ hasBackupDownloaded: false }))).toBe(false);
    expect(isAuthorKeyBackupVerified(null)).toBe(false);
  });

  it('unlocks Start after a download OR after a successful verification', () => {
    expect(isAuthorKeyBackupReady(record({ hasBackupDownloaded: true }))).toBe(true);
    expect(isAuthorKeyBackupReady(record({ hasBackupVerified: true }))).toBe(true);
    expect(isAuthorKeyBackupReady(record({ lastBackupAt: '2026-01-01T00:00:00.000Z' }))).toBe(
      true,
    );
    expect(isAuthorKeyBackupReady(record({}))).toBe(false);
  });

  it('treats legacy downloaded records as having an effective export timestamp', () => {
    const createdAt = '2026-01-01T00:00:00.000Z';
    expect(
      getAuthorKeyLastBackupAt(record({ hasBackupDownloaded: true, createdAt })),
    ).toBe(createdAt);
    expect(getAuthorKeyLastBackupAt(record({}))).toBeNull();
  });

  it('flags a key that changed after its last export as stale', () => {
    const key = record({
      hasBackupDownloaded: true,
      lastBackupAt: '2026-01-01T00:00:00.000Z',
      lastKeyMutationAt: '2026-02-01T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    expect(isAuthorKeyBackupStale(key)).toBe(true);
    expect(getAuthorKeyBackupState(key)).toBe('stale');
    expect(needsAuthorKeyBackupAttention(key)).toBe(true);
  });

  it('reports verified/exported/missing states and clears the reminder after export', () => {
    const exportedAt = '2026-02-01T00:00:00.000Z';
    const exported = record({
      hasBackupDownloaded: true,
      hasBackupVerified: false,
      lastBackupAt: exportedAt,
      lastKeyMutationAt: '2026-01-01T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    expect(getAuthorKeyBackupState(exported)).toBe('exported');
    expect(needsAuthorKeyBackupAttention(exported)).toBe(false);

    const verified = record({ ...exported, hasBackupVerified: true });
    expect(getAuthorKeyBackupState(verified)).toBe('verified');
    expect(needsAuthorKeyBackupAttention(verified)).toBe(false);

    expect(getAuthorKeyBackupState(record({}))).toBe('missing');
    expect(needsAuthorKeyBackupAttention(record({}))).toBe(true);
  });
});
