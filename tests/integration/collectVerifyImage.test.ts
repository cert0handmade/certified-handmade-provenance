import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  base64UrlEncode,
  computePublicKeyFingerprint,
  derivePublicKeyFromSeed,
  encryptKeyBackup,
  hexToBytes,
} from '../../src/core/crypto';
import type { CanonicalRaster } from '../../src/core/image';
import { createSignedArtworkPng } from '../../src/core/manifest/signArtwork';
import type { AuthorKeyRecord } from '../../src/core/storage/keyStore';
import { verifyCollectImage } from '../../src/core/collect/verifyImage';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function makePatternRaster(width: number, height: number): CanonicalRaster {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = (x * 7 + y * 3) & 0xff;
      data[i + 1] = (x * 2 + y * 11) & 0xff;
      data[i + 2] = (x * 5 + y * 13) & 0xff;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

async function makeTestAuthorKey(seedHex: string): Promise<AuthorKeyRecord> {
  const seed32 = hexToBytes(seedHex);
  const publicKey = derivePublicKeyFromSeed(seed32);
  const fp = await computePublicKeyFingerprint(publicKey);
  const encryptedBackup = await encryptKeyBackup({
    seed32,
    publicKey32: publicKey,
    passphrase: 'test-passphrase-123',
    label: 'Test Artist',
    iterations: 100_000,
  });
  return {
    id: 'test-key-1',
    label: 'Test Artist',
    publicKey,
    publicKeyBase64Url: base64UrlEncode(publicKey),
    fingerprintHex: fp.fullHex,
    fingerprintShort: fp.shortDisplay,
    storageMode: 'noble-encrypted-seed',
    encryptedBackup,
    hasBackupDownloaded: true,
    createdAt: '2026-11-22T00:00:00.000Z',
  };
}

describe('gallery automatic CHM verification', () => {
  it('verifies a real signed CHM image with an embedded QR code', async () => {
    const authorKey = await makeTestAuthorKey('9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60');
    const signed = await createSignedArtworkPng({
      artworkRaster: makePatternRaster(128, 128),
      authorKey,
      passphraseIfEncrypted: 'test-passphrase-123',
      authorName: 'YomiPlush',
      artworkTitle: 'Collect QR Test',
      license: {
        licenseId: 'CC-BY-NC-SA-4.0',
        attributionName: 'YomiPlush',
        commercialUse: 'disallow',
        redistribution: 'allow',
        aiTraining: 'disallow',
      },
      burnOptions: { placement: 'bottom-right', theme: 'dark-slate', marginPx: 24, showLabel: false },
      issuedAt: 1795352786,
    });
    const fetchMock = vi.fn(async () => new Response(signed.pngBytes, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(verifyCollectImage('https://media.example.org/collect-signed.png')).resolves.toMatchObject({
      status: 'verified',
      scope: 'embedded-qr-or-hydra',
      signatureStatus: 'valid',
      integrityStatus: 'matched',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
