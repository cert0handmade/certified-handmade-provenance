import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanonicalRaster } from '../../src/core/image/pngCodec';
import { decodePngToCanonicalRgba8, encodeCanonicalRgba8ToPng } from '../../src/core/image';
import {
  HYDRA_SHIELD_CHANGED_EVENT,
  HYDRA_SHIELD_KEY_BYTES,
  HYDRA_SHIELD_PAYLOAD_BYTES,
  HYDRA_SHIELD_STORAGE_KEY,
  decodeHydraShieldPayload,
  embedHydraShield,
  encodeHydraShieldPayload,
  extractHydraShield,
  generateHydraShieldKey,
  isHydraShieldEnabled,
  recoverHydraShieldProofUrl,
  setHydraShieldEnabled,
} from '../../src/core/hydra-shield';
import { ONLINE_PROOF_BASE, parseOnlineProofUrl } from '../../src/core/nostr/onlineProof';

function makeTexturedRaster(width = 400, height = 320): CanonicalRaster {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const wave = Math.round(28 * Math.sin(x / 17) + 22 * Math.cos(y / 13));
      data[i] = Math.max(0, Math.min(255, 150 + wave + ((x * 7 + y * 3) % 23)));
      data[i + 1] = Math.max(0, Math.min(255, 120 + wave + ((x * 11 + y * 5) % 19)));
      data[i + 2] = Math.max(0, Math.min(255, 110 + wave + ((x * 13 + y * 17) % 29)));
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

function makeFlatRaster(width = 400, height = 300): CanonicalRaster {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      let color = [250, 246, 238];
      if (x > 60 && x < 220 && y > 80 && y < 300) color = [220, 60, 60];
      if (x > 240 && x < 360 && y > 120 && y < 260) color = [50, 90, 200];
      if (x > 150 && x < 290 && y > 160 && y < 200) color = [30, 30, 40];
      data[i] = color[0]!;
      data[i + 1] = color[1]!;
      data[i + 2] = color[2]!;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

function makeSmoothGrayscaleRaster(width = 420, height = 420): CanonicalRaster {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const v = Math.round(
        188 + 24 * Math.sin(x / 47) + 18 * Math.cos(y / 39) + 9 * Math.sin((x + y) / 19),
      );
      const clipped = Math.max(0, Math.min(255, v));
      data[i] = clipped;
      data[i + 1] = clipped;
      data[i + 2] = clipped;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

function cropRaster(raster: CanonicalRaster, left: number, top: number): CanonicalRaster {
  const width = raster.width - left;
  const height = raster.height - top;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = ((y + top) * raster.width + (x + left)) * 4;
      data.set(raster.data.subarray(from, from + 4), (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

function addNoise(raster: CanonicalRaster, amplitude: number): CanonicalRaster {
  const data = new Uint8Array(raster.data);
  let state = 0x12345678;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  for (let i = 0; i < data.length; i++) {
    if (i % 4 === 3) continue;
    const delta = Math.round((random() - 0.5) * amplitude * 2);
    data[i] = Math.max(0, Math.min(255, data[i] + delta));
  }
  return { width: raster.width, height: raster.height, data };
}

function expectKeyEqual(actual: Uint8Array | undefined, expected: Uint8Array): void {
  expect(actual).toBeDefined();
  expect(Array.from(actual!)).toEqual(Array.from(expected));
}

describe('Hydra Shield payload', () => {
  it('encodes a fixed-size versioned payload carrying only the 16-byte recovery key', () => {
    const key = Uint8Array.from({ length: HYDRA_SHIELD_KEY_BYTES }, (_, i) => (i * 37 + 11) & 0xff);
    const encoded = encodeHydraShieldPayload(key);

    expect(encoded).toHaveLength(HYDRA_SHIELD_PAYLOAD_BYTES);
    expect(Array.from(encoded.subarray(0, 2))).toEqual([0x48, 0x59]);
    expect(encoded[2]).toBe(1);
    expect(encoded[3]).toBe(0);
    expect(Array.from(encoded.subarray(4, 20))).toEqual(Array.from(key));
    // CRC-32 over magic + version + flags + key must be present.
    expect(encoded.subarray(20, 24).some((byte) => byte !== 0)).toBe(true);

    const decoded = decodeHydraShieldPayload(encoded);
    expect(decoded?.version).toBe(1);
    expectKeyEqual(decoded?.key, key);
  });

  it('rejects a single-bit corruption anywhere in the payload', () => {
    const key = generateHydraShieldKey();
    const encoded = encodeHydraShieldPayload(key);
    for (let byte = 0; byte < encoded.length; byte++) {
      for (const bit of [0x01, 0x80]) {
        const corrupted = new Uint8Array(encoded);
        corrupted[byte] ^= bit;
        expect(decodeHydraShieldPayload(corrupted), `byte ${byte} bit ${bit}`).toBeNull();
      }
    }
  });

  it('rejects keys with the wrong length', () => {
    expect(() => encodeHydraShieldPayload(new Uint8Array(15))).toThrow(/16 bytes/);
    expect(generateHydraShieldKey()).toHaveLength(HYDRA_SHIELD_KEY_BYTES);
  });
});

describe('Hydra Shield invisible watermark', () => {
  it('embeds invisibly and recovers the exact key from the raster', () => {
    const original = makeTexturedRaster();
    const key = generateHydraShieldKey();
    const embedded = embedHydraShield(original, key);

    expect(embedded.psnr).toBeGreaterThan(40);
    expect(embedded.raster.width).toBe(original.width);
    expect(embedded.raster.height).toBe(original.height);
    expect(embedded.raster.data.length).toBe(original.data.length);

    // Alpha and dimensions must not change.
    for (let i = 3; i < original.data.length; i += 4) {
      expect(embedded.raster.data[i]).toBe(original.data[i]);
    }

    const extracted = extractHydraShield(embedded.raster);
    expect(extracted).not.toBeNull();
    expect(extracted?.version).toBe(1);
    expectKeyEqual(extracted?.key, key);
    expect(extracted?.confidence).toBeGreaterThan(0.9);
  });

  it('is deterministic for the same raster and key', () => {
    const original = makeTexturedRaster();
    const key = generateHydraShieldKey();
    const first = embedHydraShield(original, key).raster;
    const second = embedHydraShield(original, key).raster;
    expect(Array.from(first.data)).toEqual(Array.from(second.data));
  });

  it('survives lossless PNG encoding and decoding', () => {
    const key = generateHydraShieldKey();
    const embedded = embedHydraShield(makeTexturedRaster(), key);
    const png = encodeCanonicalRgba8ToPng(embedded.raster);
    const decoded = decodePngToCanonicalRgba8(png);

    const extracted = extractHydraShield(decoded);
    expectKeyEqual(extracted?.key, key);
  });

  it('survives mild pixel noise and non-grid-aligned crops', () => {
    const key = generateHydraShieldKey();
    const embedded = embedHydraShield(makeTexturedRaster(), key).raster;

    expectKeyEqual(extractHydraShield(addNoise(embedded, 3))?.key, key);

    const cropped = cropRaster(embedded, 3, 5);
    const recovered = extractHydraShield(cropped);
    expectKeyEqual(recovered?.key, key);
    expect(recovered?.offset).toEqual({ x: 5, y: 3 });

    // Block-aligned and larger crops are absorbed by the slot-rotation search.
    const blockAligned = extractHydraShield(cropRaster(embedded, 8, 8));
    expectKeyEqual(blockAligned?.key, key);
    expect(blockAligned?.offset).toEqual({ x: 0, y: 0 });

    const largerCrop = extractHydraShield(cropRaster(embedded, 11, 12));
    expectKeyEqual(largerCrop?.key, key);
    expect(largerCrop?.offset).toEqual({ x: 5, y: 4 });
  });

  it('recovers from smooth low-texture grayscale artwork', () => {
    const original = makeSmoothGrayscaleRaster();
    const key = generateHydraShieldKey();
    const embedded = embedHydraShield(original, key);

    expect(embedded.psnr).toBeGreaterThan(40);
    const extracted = extractHydraShield(embedded.raster);
    expectKeyEqual(extracted?.key, key);
    expect(extracted?.confidence).toBeGreaterThan(0.9);
  });

  it('remains invisible and recoverable on flat illustration colours', () => {
    const original = makeFlatRaster();
    const key = generateHydraShieldKey();
    const embedded = embedHydraShield(original, key);

    expect(embedded.psnr).toBeGreaterThan(40);
    const extracted = extractHydraShield(embedded.raster);
    expectKeyEqual(extracted?.key, key);
  });

  it('leaves the in-image QR mask untouched and still recovers from the rest', () => {
    const original = makeTexturedRaster();
    const key = generateHydraShieldKey();
    const mask = [120, 80, 160, 160] as const;
    const embedded = embedHydraShield(original, key, { excludeRegion: mask });

    for (let y = mask[1]; y < mask[1] + mask[3]; y++) {
      for (let x = mask[0]; x < mask[0] + mask[2]; x++) {
        const i = (y * original.width + x) * 4;
        expect(embedded.raster.data.subarray(i, i + 4)).toEqual(original.data.subarray(i, i + 4));
      }
    }

    const extracted = extractHydraShield(embedded.raster);
    expectKeyEqual(extracted?.key, key);
  });

  it('refuses to watermark when the QR mask leaves too little coverage', () => {
    const original = makeTexturedRaster(400, 320);
    expect(() =>
      embedHydraShield(original, generateHydraShieldKey(), {
        excludeRegion: [0, 0, original.width, original.height],
      }),
    ).toThrow(/capacity|opaque|geometry/i);
  });

  it('returns null for an unmarked raster and refuses images below payload capacity', () => {
    expect(extractHydraShield(makeTexturedRaster())).toBeNull();
    expect(() => embedHydraShield(makeTexturedRaster(96, 96), generateHydraShieldKey())).toThrow(
      /capacity|too small/i,
    );
  });

  it('reconstructs the existing /p/# online proof URL from the recovered key', () => {
    const key = generateHydraShieldKey();
    const embedded = embedHydraShield(makeTexturedRaster(), key);
    const recovered = recoverHydraShieldProofUrl(embedded.raster);

    expect(recovered).not.toBeNull();
    expect(recovered?.proofUrl.startsWith(ONLINE_PROOF_BASE)).toBe(true);
    const url = new URL(recovered!.proofUrl);
    expect(url.pathname).toBe('/p/');
    expect(url.hash).toMatch(/^#2[0-9]{39}$/);
    expectKeyEqual(parseOnlineProofUrl(recovered!.proofUrl) ?? undefined, key);
  });
});

describe('Hydra Shield preference', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('is disabled by default and stays opt-in for the current session', () => {
    expect(isHydraShieldEnabled()).toBe(false);
    // A legacy persistent opt-in must not silently turn the feature back on.
    localStorage.setItem(HYDRA_SHIELD_STORAGE_KEY, '1');
    expect(isHydraShieldEnabled()).toBe(false);

    setHydraShieldEnabled(true);
    expect(sessionStorage.getItem(HYDRA_SHIELD_STORAGE_KEY)).toBe('1');
    expect(localStorage.getItem(HYDRA_SHIELD_STORAGE_KEY)).toBeNull();
    expect(isHydraShieldEnabled()).toBe(true);
    setHydraShieldEnabled(false);
    expect(isHydraShieldEnabled()).toBe(false);
  });

  it('fails closed for malformed storages and emits a change event', () => {
    sessionStorage.setItem(HYDRA_SHIELD_STORAGE_KEY, 'yes-please');
    expect(isHydraShieldEnabled()).toBe(false);

    const listener = vi.fn();
    window.addEventListener(HYDRA_SHIELD_CHANGED_EVENT, listener);
    setHydraShieldEnabled(true);
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(HYDRA_SHIELD_CHANGED_EVENT, listener);
  });
});
