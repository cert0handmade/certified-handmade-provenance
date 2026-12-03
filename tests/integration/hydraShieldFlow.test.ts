import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  base64UrlEncode,
  bytesToHex,
  computePublicKeyFingerprint,
  derivePublicKeyFromSeed,
  encryptKeyBackup,
  hexToBytes,
} from '../../src/core/crypto';
import { hashCanonicalRaster, hashMaskedArtworkRegion } from '../../src/core/image/canonicalRaster';
import {
  decodePngToCanonicalRgba8,
  encodeCanonicalRgba8ToPng,
} from '../../src/core/image';
import type { CanonicalRaster } from '../../src/core/image/pngCodec';
import {
  encodeHydraShieldPayload,
  recoverHydraShieldProofUrl,
} from '../../src/core/hydra-shield';
import {
  createHydraShieldArtworkPng,
  createInImageSignedArtworkPng,
  createSignedArtworkPng,
} from '../../src/core/manifest/signArtwork';
import type { NostrEvent } from '../../src/core/nostr/nip01';
import { ONLINE_PROOF_BASE, parseOnlineProofUrl } from '../../src/core/nostr/onlineProof';
import { decodeQrFromCanonicalRaster } from '../../src/core/qr/qrDecoder';
import type { AuthorKeyRecord } from '../../src/core/storage/keyStore';
import { verifyImageWithEmbeddedQr } from '../../src/core/verify/verifier';

function makeTexturedRaster(width = 480, height = 360): CanonicalRaster {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const wave = Math.round(30 * Math.sin(x / 21) + 24 * Math.cos(y / 15));
      data[i] = Math.max(0, Math.min(255, 160 + wave + ((x * 5 + y * 7) % 31)));
      data[i + 1] = Math.max(0, Math.min(255, 130 + wave + ((x * 9 + y * 3) % 27)));
      data[i + 2] = Math.max(0, Math.min(255, 115 + wave + ((x * 11 + y * 13) % 33)));
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

function resizeRaster(raster: CanonicalRaster, scale: number): CanonicalRaster {
  const width = Math.max(1, Math.round(raster.width * scale));
  const height = Math.max(1, Math.round(raster.height * scale));
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(raster.height - 1, Math.floor((y / height) * raster.height));
    for (let x = 0; x < width; x++) {
      const sx = Math.min(raster.width - 1, Math.floor((x / width) * raster.width));
      const si = (sy * raster.width + sx) * 4;
      data.set(raster.data.subarray(si, si + 4), (y * width + x) * 4);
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
    label: 'Hydra Artist',
    iterations: 100_000,
  });
  return {
    id: 'test-hydra-key',
    label: 'Hydra Artist',
    publicKey,
    publicKeyBase64Url: base64UrlEncode(publicKey),
    fingerprintHex: fp.fullHex,
    fingerprintShort: fp.shortDisplay,
    storageMode: 'noble-encrypted-seed',
    encryptedBackup,
    hasBackupDownloaded: true,
    createdAt: '2026-12-01T00:00:00.000Z',
  };
}

class RelaySocket {
  static OPEN = 1;
  static stores = new Map<string, Map<string, NostrEvent>>();
  readyState = 1;
  onopen?: () => void;
  onmessage?: (msg: { data: string }) => void;
  onerror?: () => void;
  onclose?: () => void;

  constructor(readonly url: string) {
    const store = RelaySocket.stores.get(url) ?? new Map<string, NostrEvent>();
    RelaySocket.stores.set(url, store);
    queueMicrotask(() => this.onopen?.());
  }

  close() {}

  send(data: string) {
    const [type, value, filter] = JSON.parse(data);
    const store = RelaySocket.stores.get(this.url)!;
    const reply = (frame: unknown[]) =>
      queueMicrotask(() => this.onmessage?.({ data: JSON.stringify(frame) }));
    if (type === 'EVENT') {
      store.set(value.id, value);
      reply(['OK', value.id, true, '']);
    } else if (type === 'REQ') {
      for (const event of store.values()) {
        if (
          filter?.ids?.includes(event.id) ||
          event.tags.some(([name, tagValue]) => name === 'd' && filter?.['#d']?.includes(tagValue))
        ) {
          reply(['EVENT', value, event]);
        }
      }
      reply(['EOSE', value]);
    }
  }
}

function destroyQr(raster: CanonicalRaster, mask: readonly [number, number, number, number]): CanonicalRaster {
  const data = new Uint8Array(raster.data);
  const [mx, my, mw, mh] = mask;
  for (let y = my; y < my + mh; y++) {
    for (let x = mx; x < mx + mw; x++) {
      const i = (y * raster.width + x) * 4;
      data[i] = 128;
      data[i + 1] = 128;
      data[i + 2] = 128;
      data[i + 3] = 255;
    }
  }
  return { width: raster.width, height: raster.height, data };
}

describe('Hydra Shield end-to-end flow', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    RelaySocket.stores.clear();
  });

  it('watermarks before hashing, reuses the /p/ proof, and recovers without a QR code', async () => {
    vi.stubGlobal('WebSocket', RelaySocket);
    const authorKey = await makeTestAuthorKey(
      '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60',
    );
    const artwork = makeTexturedRaster();

    const signed = await createInImageSignedArtworkPng({
      artworkRaster: artwork,
      authorKey,
      passphraseIfEncrypted: 'test-passphrase-123',
      authorName: 'Hydra Artist',
      artworkTitle: 'Watermarked Proof',
      license: {
        licenseId: 'ARR',
        commercialUse: 'disallow',
        redistribution: 'disallow',
        aiTraining: 'disallow',
      },
      onlineCompactQr: true,
      hydraShield: true,
      qrOptions: {
        x: 30,
        y: 30,
        boxSize: 180,
        opacity: 0.8,
        style: 'frosted-light',
        eccLevel: 'Q',
      },
      issuedAt: 1795500000,
    });

    expect(signed.hydraShieldApplied).toBe(true);
    expect(signed.proofUrl.startsWith(ONLINE_PROOF_BASE)).toBe(true);
    const proofKey = parseOnlineProofUrl(signed.proofUrl);
    expect(proofKey).not.toBeNull();

    // The canonical hash describes the published watermarked pixels outside the QR mask.
    expect(signed.manifest.version).toBe(2);
    const publishedHash = await hashMaskedArtworkRegion(
      signed.raster,
      signed.manifest.region,
      signed.manifest.qrMask!,
    );
    expect(Array.from(publishedHash.digest)).toEqual(Array.from(signed.manifest.sha256));

    // The watermark recovers the exact key already present in the URL.
    const recovered = recoverHydraShieldProofUrl(signed.raster);
    expect(recovered).not.toBeNull();
    expect(Array.from(recovered!.key)).toEqual(Array.from(proofKey!));
    expect(recovered!.proofUrl).toBe(signed.proofUrl);

    // The payload never embeds the signed hash, signature or proof URL.
    const payload = encodeHydraShieldPayload(recovered!.key);
    const payloadHex = Buffer.from(payload).toString('hex');
    expect(payloadHex.includes(bytesToHex(signed.manifest.sha256))).toBe(false);
    expect(payloadHex.includes(Buffer.from(signed.proofUrl).toString('hex'))).toBe(false);

    // QR is readable in the published PNG, and the verifier can check it end to end.
    const qrVerification = await verifyImageWithEmbeddedQr({
      fileOrBytes: signed.pngBytes,
      lookupTrustedKey: async () => undefined,
    });
    expect(qrVerification.verification.signatureStatus).toBe('valid');
    expect(qrVerification.verification.integrityStatus).toBe('matched');

    // Destroy the visible QR; the invisible watermark must still recover the proof.
    const damaged = destroyQr(signed.raster, signed.manifest.qrMask!);
    const damagedPng = encodeCanonicalRgba8ToPng(damaged);
    const recoveredVerification = await verifyImageWithEmbeddedQr({
      fileOrBytes: damagedPng,
      lookupTrustedKey: async () => undefined,
    });
    expect(recoveredVerification.qrStrategy).toBe('hydra-shield-watermark');
    expect(recoveredVerification.qrRawText).toBe(signed.proofUrl);
    expect(recoveredVerification.verification.signatureStatus).toBe('valid');
    expect(recoveredVerification.verification.integrityStatus).toBe('matched');
    expect(recoveredVerification.hydraShield?.recovered).toBe(true);

    // No verification checkbox: the same image must auto-recover.
    const autoRecovered = await verifyImageWithEmbeddedQr({
      fileOrBytes: damagedPng,
      lookupTrustedKey: async () => undefined,
    });
    expect(autoRecovered.qrStrategy).toBe('hydra-shield-watermark');
    expect(autoRecovered.verification.signatureStatus).toBe('valid');

    // PNG round-trip preserves the watermark and therefore the lookup.
    const decoded = decodePngToCanonicalRgba8(signed.pngBytes);
    expect(Array.from(recoverHydraShieldProofUrl(decoded)?.key ?? [])).toEqual(Array.from(proofKey!));
  }, 30_000);

  it('keeps Hydra Shield opt-in at the signing API boundary', async () => {
    const authorKey = await makeTestAuthorKey(
      '4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb',
    );
    await expect(
      createInImageSignedArtworkPng({
        artworkRaster: makeTexturedRaster(),
        authorKey,
        passphraseIfEncrypted: 'test-passphrase-123',
        license: {
          licenseId: 'ARR',
          commercialUse: 'disallow',
          redistribution: 'disallow',
          aiTraining: 'disallow',
        },
        onlineCompactQr: false,
        hydraShield: true,
        qrOptions: {
          x: 20,
          y: 20,
          boxSize: 180,
          opacity: 0.65,
          style: 'frosted-light',
          eccLevel: 'Q',
        },
      }),
    ).rejects.toThrow(/online compact proof/i);

    // The outer-frame layout repositions artwork after embedding, so Hydra Shield
    // deliberately rejects it instead of promising unreliable recovery.
    await expect(
      createSignedArtworkPng({
        artworkRaster: makeTexturedRaster(),
        authorKey,
        passphraseIfEncrypted: 'test-passphrase-123',
        license: {
          licenseId: 'ARR',
          commercialUse: 'disallow',
          redistribution: 'disallow',
          aiTraining: 'disallow',
        },
        onlineCompactQr: true,
        hydraShield: true,
        burnOptions: {
          placement: 'bottom-right',
          theme: 'dark-slate',
          marginPx: 24,
          showLabel: false,
        },
      }),
    ).rejects.toThrow(/in-image QR mode/i);
  });

  it('issues a QR-less Hydra-only certificate that verifies through the watermark', async () => {
    vi.stubGlobal('WebSocket', RelaySocket);
    const authorKey = await makeTestAuthorKey(
      '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60',
    );
    const artwork = makeTexturedRaster();

    const signed = await createHydraShieldArtworkPng({
      artworkRaster: artwork,
      authorKey,
      passphraseIfEncrypted: 'test-passphrase-123',
      authorName: 'Hydra Artist',
      artworkTitle: 'No Visible QR',
      license: {
        licenseId: 'ARR',
        commercialUse: 'disallow',
        redistribution: 'disallow',
        aiTraining: 'disallow',
      },
      issuedAt: 1795500000,
    });

    expect(signed.hydraShieldApplied).toBe(true);
    expect(signed.proofUrl.startsWith(ONLINE_PROOF_BASE)).toBe(true);
    expect(signed.manifest.qrMask).toBeUndefined();
    expect(decodeQrFromCanonicalRaster(signed.raster)).toBeNull();

    const fullHash = await hashCanonicalRaster(signed.raster);
    expect(Array.from(fullHash)).toEqual(Array.from(signed.manifest.sha256));
    const key = parseOnlineProofUrl(signed.proofUrl);
    const recovered = recoverHydraShieldProofUrl(signed.raster);
    expect(Array.from(recovered!.key)).toEqual(Array.from(key!));

    const verified = await verifyImageWithEmbeddedQr({
      fileOrBytes: signed.pngBytes,
      lookupTrustedKey: async () => undefined,
    });
    expect(verified.qrStrategy).toBe('hydra-shield-watermark');
    expect(verified.verification.signatureStatus).toBe('valid');
    expect(verified.verification.integrityStatus).toBe('matched');
    expect(verified.verification.matchedMode).toBe('full-artwork');
  }, 30_000);

  it('recovers the proof URL from a resized Hydra image via perceptual fallback', async () => {
    vi.stubGlobal('WebSocket', RelaySocket);
    const authorKey = await makeTestAuthorKey(
      '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60',
    );
    const artwork = makeTexturedRaster();

    const signed = await createHydraShieldArtworkPng({
      artworkRaster: artwork,
      authorKey,
      passphraseIfEncrypted: 'test-passphrase-123',
      authorName: 'SNS Artist',
      artworkTitle: 'Resized by a Social Platform',
      license: {
        licenseId: 'ARR',
        commercialUse: 'disallow',
        redistribution: 'disallow',
        aiTraining: 'disallow',
      },
      issuedAt: 1795500000,
    });
    expect(signed.hydraFallbacksPublished).toBeGreaterThan(0);

    // Simulate a uniform SNS downscale. The pixel watermark is expected to fail,
    // so only the opt-in perceptual-hash mirrors can resolve it.
    const resized = resizeRaster(signed.raster, 0.7);
    const resizedPng = encodeCanonicalRgba8ToPng(resized);

    // Default (no consent): no public fingerprint lookup may happen.
    await expect(
      verifyImageWithEmbeddedQr({
        fileOrBytes: resizedPng,
        lookupTrustedKey: async () => undefined,
      }),
    ).rejects.toThrow(/perceptual-hash\) mirror lookup is off by default/i);

    // Explicit opt-in: the mirrors are searched and the result is marked as
    // discovery-only rather than an embedded-watermark match.
    const verified = await verifyImageWithEmbeddedQr({
      fileOrBytes: resizedPng,
      lookupTrustedKey: async () => undefined,
      allowPerceptualDiscovery: true,
    });
    expect(verified.qrStrategy).toMatch(/hydra-shield-(dhash|phash)-fallback/);
    expect(verified.verification.signatureStatus).toBe('valid');
    expect(verified.hydraShield?.method).toMatch(/^(dhash|phash)$/);
    expect(verified.hydraShield?.recoveryTrust).toBe('public-perceptual-lookup');
  }, 45_000);
});
