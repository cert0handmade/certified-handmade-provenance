import type { CanonicalRaster } from '../src/core/image/pngCodec';

export function psnr(a: CanonicalRaster, b: CanonicalRaster): number {
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error('PSNR requires identical dimensions');
  }
  let sum = 0;
  let count = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const diff = a.data[i + c]! - b.data[i + c]!;
      sum += diff * diff;
      count++;
    }
  }
  const mse = sum / count;
  return mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
}

function toLuma(raster: CanonicalRaster): Float64Array {
  const out = new Float64Array(raster.width * raster.height);
  for (let i = 0; i < out.length; i++) {
    const p = i * 4;
    out[i] = 0.299 * raster.data[p]! + 0.587 * raster.data[p + 1]! + 0.114 * raster.data[p + 2]!;
  }
  return out;
}

/** Global SSIM over non-overlapping 8x8 windows (deterministic, fast). */
export function ssim(a: CanonicalRaster, b: CanonicalRaster): number {
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error('SSIM requires identical dimensions');
  }
  const la = toLuma(a);
  const lb = toLuma(b);
  const window = 8;
  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;
  let total = 0;
  let windows = 0;
  for (let wy = 0; wy + window <= a.height; wy += window) {
    for (let wx = 0; wx + window <= a.width; wx += window) {
      let sumA = 0;
      let sumB = 0;
      let sumAA = 0;
      let sumBB = 0;
      let sumAB = 0;
      for (let y = 0; y < window; y++) {
        for (let x = 0; x < window; x++) {
          const va = la[(wy + y) * a.width + wx + x]!;
          const vb = lb[(wy + y) * a.width + wx + x]!;
          sumA += va;
          sumB += vb;
          sumAA += va * va;
          sumBB += vb * vb;
          sumAB += va * vb;
        }
      }
      const n = window * window;
      const meanA = sumA / n;
      const meanB = sumB / n;
      const varA = sumAA / n - meanA * meanA;
      const varB = sumBB / n - meanB * meanB;
      const cov = sumAB / n - meanA * meanB;
      total += ((2 * meanA * meanB + C1) * (2 * cov + C2)) /
        ((meanA * meanA + meanB * meanB + C1) * (varA + varB + C2));
      windows++;
    }
  }
  return windows === 0 ? 1 : total / windows;
}

export function fileSizeKiB(bytes: Uint8Array): number {
  return Math.round((bytes.byteLength / 1024) * 10) / 10;
}
