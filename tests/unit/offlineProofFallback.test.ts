import { afterEach, describe, expect, it } from 'vitest';
import {
  base64UrlEncode,
  computePublicKeyFingerprint,
  derivePublicKeyFromSeed,
  encryptKeyBackup,
  hexToBytes,
} from '../../src/core/crypto';
import type { CanonicalRaster } from '../../src/core/image';
import {
  createHydraShieldArtworkPng,
  createInImageSignedArtworkPng,
  createSignedArtworkPng,
} from '../../src/core/manifest/signArtwork';
import type { AuthorKeyRecord } from '../../src/core/storage/keyStore';

function makeRaster(w = 220, h = 180): CanonicalRaster {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      data[i] = (x * 9 + y * 3) & 0xff;
      data[i + 1] = (x * 5 + y * 11) & 0xff;
      data[i + 2] = (x ^ y) & 0xff;
      data[i + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

async function makeIdentity(): Promise<AuthorKeyRecord> {
  const seed32 = hexToBytes(
    '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60',
  );
  const publicKey = derivePublicKeyFromSeed(seed32);
  const fp = await computePublicKeyFingerprint(publicKey);
  const encryptedBackup = await encryptKeyBackup({
    seed32,
    publicKey32: publicKey,
    passphrase: 'offline-fallback-test-passphrase',
    label: 'Offline Fallback Artist',
    iterations: 100_000,
  });
  return {
    id: `test-${fp.shortDisplay}`,
    label: 'Offline Fallback Artist',
    publicKey,
    publicKeyBase64Url: base64UrlEncode(publicKey),
    fingerprintHex: fp.fullHex,
    fingerprintShort: fp.shortDisplay,
    storageMode: 'noble-encrypted-seed',
    encryptedBackup,
    hasBackupDownloaded: true,
    lastBackupAt: '2026-01-01T00:00:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('offline QR fallback while relays are unavailable', () => {
  const originalOnLine = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');

  afterEach(() => {
    if (originalOnLine) {
      Object.defineProperty(Navigator.prototype, 'onLine', originalOnLine);
    }
  });

  it('saves a signed artwork with a self-contained QR and reports relay progress', async () => {
    Object.defineProperty(Navigator.prototype, 'onLine', {
      configurable: true,
      get: () => false,
    });

    const authorKey = await makeIdentity();
    const progress: Array<{ stage: string; detail?: string }> = [];

    const signed = await createSignedArtworkPng(
      {
        artworkRaster: makeRaster(),
        authorKey,
        passphraseIfEncrypted: 'offline-fallback-test-passphrase',
        authorName: 'Offline Fallback Artist',
        artworkTitle: 'Relay Storm',
        license: {
          licenseId: 'ARR',
          commercialUse: 'disallow',
          redistribution: 'disallow',
          aiTraining: 'disallow',
        },
        onlineCompactQr: true,
        allowOfflineFallback: true,
        burnOptions: {
          placement: 'bottom-right',
          theme: 'dark-slate',
          marginPx: 12,
          showLabel: false,
        },
      },
      (stage, _percent, detail) => progress.push({ stage, detail }),
    );

    expect(signed.onlineProofPending).toBe(true);
    expect(signed.proofUrl.startsWith('HTTPS://CERTIFIED-HANDMADE.COM/#')).toBe(true);
    expect(signed.proofUrl).not.toContain('https://www.certified-handmade.com/p/');
    expect(signed.pngBytes.byteLength).toBeGreaterThan(0);
    expect(signed.proofBytes.byteLength).toBeGreaterThan(0);

    const stages = progress.map((entry) => entry.stage);
    expect(stages).toContain('hashing');
    expect(stages).toContain('signing');
    expect(stages).toContain('publishing-relay');
    expect(stages).toContain('embedding-qr');
    expect(stages).toContain('encoding-png');
    expect(
      progress.some((entry) => entry.stage === 'publishing-relay' && entry.detail === '0/2'),
    ).toBe(true);
  });

  it('also saves an in-image masked artwork when the online proof cannot be published', async () => {
    Object.defineProperty(Navigator.prototype, 'onLine', {
      configurable: true,
      get: () => false,
    });

    const authorKey = await makeIdentity();
    const signed = await createInImageSignedArtworkPng({
      artworkRaster: makeRaster(520, 520),
      authorKey,
      passphraseIfEncrypted: 'offline-fallback-test-passphrase',
      authorName: 'Offline Fallback Artist',
      artworkTitle: 'Masked Storm',
      license: {
        licenseId: 'ARR',
        commercialUse: 'disallow',
        redistribution: 'disallow',
        aiTraining: 'disallow',
      },
      onlineCompactQr: true,
      allowOfflineFallback: true,
      qrOptions: {
        x: 250,
        y: 250,
        boxSize: 240,
        opacity: 1,
        style: 'frosted-light',
        eccLevel: 'M',
      },
    });

    expect(signed.onlineProofPending).toBe(true);
    expect(signed.proofUrl.startsWith('HTTPS://CERTIFIED-HANDMADE.COM/#')).toBe(true);
    expect(signed.pngBytes.byteLength).toBeGreaterThan(0);
    expect(signed.qrMask[2]).toBeGreaterThan(0);
  });

  it('keeps the Hydra Shield publish key so the retry reuses the same lookup', async () => {
    Object.defineProperty(Navigator.prototype, 'onLine', {
      configurable: true,
      get: () => false,
    });

    const authorKey = await makeIdentity();
    const signed = await createHydraShieldArtworkPng({
      artworkRaster: makeRaster(320, 320),
      authorKey,
      passphraseIfEncrypted: 'offline-fallback-test-passphrase',
      authorName: 'Offline Fallback Artist',
      artworkTitle: 'Hidden Storm',
      license: {
        licenseId: 'ARR',
        commercialUse: 'disallow',
        redistribution: 'disallow',
        aiTraining: 'disallow',
      },
      allowOfflineFallback: true,
    });

    expect(signed.onlineProofPending).toBe(true);
    expect(signed.proofUrl.startsWith('HTTPS://CERTIFIED-HANDMADE.COM/#')).toBe(true);
    expect(signed.onlineProofRetryKey).toBeInstanceOf(Uint8Array);
    expect(signed.onlineProofRetryKey).toHaveLength(16);
    signed.onlineProofRetryKey?.fill(0);
  });
});
