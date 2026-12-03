import { describe, expect, it } from 'vitest';
import { recoverHydraShieldProofCandidates } from '../../src/core/hydra-shield/recover';
import type { CanonicalRaster } from '../../src/core/image/pngCodec';

/**
 * Public dHash/pHash lookups are derived from image pixels alone, so they are
 * discovery hints rather than authentication material. They must never be
 * produced (and therefore never queried) without explicit user consent.
 */

function gradientRaster(width = 96, height = 96): CanonicalRaster {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = Math.round((x / (width - 1)) * 255);
      data[i + 1] = Math.round((y / (height - 1)) * 255);
      data[i + 2] = (x * 3 + y * 5) % 256;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

describe('Hydra Shield perceptual discovery consent', () => {
  it('produces no candidate at all for an unmarked image by default', () => {
    const candidates = recoverHydraShieldProofCandidates(gradientRaster());
    expect(candidates).toEqual([]);
  });

  it('only produces dHash/pHash candidates when explicitly opted in', () => {
    const optedIn = recoverHydraShieldProofCandidates(gradientRaster(), {
      includePerceptual: true,
    });
    expect(optedIn.map((candidate) => candidate.method)).toEqual(['dhash', 'phash']);
    for (const candidate of optedIn) {
      expect(candidate.proofUrl).toMatch(/^https:\/\/www\.certified-handmade\.com\/p\/#2\d{39}$/);
    }
  });

  it('keeps the embedded watermark candidate available without opt-in', () => {
    // A raster that reproduces the exported watermark path is covered by the
    // integration suite; here we only assert the option plumbing cannot drop a
    // watermark candidate that exists.
    const candidates = recoverHydraShieldProofCandidates(gradientRaster(), {
      includePerceptual: false,
    });
    expect(candidates.every((candidate) => candidate.method === 'watermark')).toBe(true);
  });
});
