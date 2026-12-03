import { describe, expect, it } from 'vitest';
import {
  embedHydraShield,
  extractHydraShield,
  generateHydraShieldKey,
} from '../../src/core/hydra-shield';
import type { CanonicalRaster } from '../../src/core/image/pngCodec';
import { buildBenchmarkFixtures } from '../../bench/fixtures';
import { jpegRoundTrip } from '../../bench/transforms';

function fixture(): CanonicalRaster {
  return buildBenchmarkFixtures(384)[0]!.raster;
}

function sameKey(a: Uint8Array, b: Uint8Array): boolean {
  return Buffer.from(a).equals(Buffer.from(b));
}

describe('Hydra Shield X strength modes', () => {
  it('keeps the standard mode decodable after JPEG q75', () => {
    const raster = fixture();
    const key = generateHydraShieldKey();
    const embedded = embedHydraShield(raster, key);
    expect(embedded.psnr).toBeGreaterThan(40);
    const recovered = extractHydraShield(jpegRoundTrip(embedded.raster, 75));
    expect(recovered).not.toBeNull();
    expect(sameKey(recovered!.key, key)).toBe(true);
  });

  it('recovers enhanced mode after JPEG q50, where standard mode loses the bitstream', () => {
    const raster = fixture();
    const standardKey = generateHydraShieldKey();
    const enhancedKey = generateHydraShieldKey();
    const standard = embedHydraShield(raster, standardKey, { strength: 'standard' });
    const enhanced = embedHydraShield(raster, enhancedKey, { strength: 'enhanced' });

    expect(enhanced.psnr).toBeGreaterThan(35);
    expect(enhanced.psnr).toBeLessThan(standard.psnr);

    const enhancedRecovered = extractHydraShield(jpegRoundTrip(enhanced.raster, 50));
    expect(enhancedRecovered).not.toBeNull();
    expect(sameKey(enhancedRecovered!.key, enhancedKey)).toBe(true);
  });

  it('does not report a watermark on an unmarked image or on random noise', () => {
    expect(extractHydraShield(fixture())).toBeNull();
    const noise: CanonicalRaster = { width: 384, height: 384, data: new Uint8Array(384 * 384 * 4) };
    let seed = 0x9e3779b9;
    for (let i = 0; i < noise.data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      noise.data[i] = seed & 0xff;
      noise.data[i + 1] = (seed >>> 8) & 0xff;
      noise.data[i + 2] = (seed >>> 16) & 0xff;
      noise.data[i + 3] = 255;
    }
    expect(extractHydraShield(noise)).toBeNull();
  });
});
