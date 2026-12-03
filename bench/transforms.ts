/**
 * Deterministic image transforms used by the watermark robustness benchmark.
 * Everything runs locally in pure JavaScript; no network, no GPU, no model.
 */
import jpeg from 'jpeg-js';
import { decode as decodePng, encode as encodePng } from 'fast-png';
import type { CanonicalRaster } from '../src/core/image/pngCodec';

export interface TransformCase {
  id: string;
  label: string;
  apply: (raster: CanonicalRaster) => CanonicalRaster;
}

export function cloneRaster(raster: CanonicalRaster): CanonicalRaster {
  return {
    width: raster.width,
    height: raster.height,
    data: new Uint8Array(raster.data),
  };
}

export function encodeJpeg(raster: CanonicalRaster, quality: number): Uint8Array {
  return new Uint8Array(
    jpeg.encode({ data: raster.data, width: raster.width, height: raster.height }, quality).data,
  );
}

export function decodeJpeg(bytes: Uint8Array): CanonicalRaster {
  const decoded = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 256 });
  return {
    width: decoded.width,
    height: decoded.height,
    data: new Uint8Array(decoded.data),
  };
}

export function jpegRoundTrip(raster: CanonicalRaster, quality: number): CanonicalRaster {
  return decodeJpeg(encodeJpeg(raster, quality));
}

export function pngRoundTrip(raster: CanonicalRaster): CanonicalRaster {
  const bytes = encodePng({
    width: raster.width,
    height: raster.height,
    data: raster.data,
    depth: 8,
    channels: 4,
  });
  const decoded = decodePng(bytes, { checkCrc: true });
  return {
    width: decoded.width,
    height: decoded.height,
    data: new Uint8Array(decoded.data),
  };
}

function sampleBilinear(
  raster: CanonicalRaster,
  sx: number,
  sy: number,
  out: Uint8Array,
  offset: number,
): void {
  const x0 = Math.max(0, Math.min(raster.width - 1, Math.floor(sx)));
  const y0 = Math.max(0, Math.min(raster.height - 1, Math.floor(sy)));
  const x1 = Math.max(0, Math.min(raster.width - 1, x0 + 1));
  const y1 = Math.max(0, Math.min(raster.height - 1, y0 + 1));
  const fx = Math.max(0, Math.min(1, sx - x0));
  const fy = Math.max(0, Math.min(1, sy - y0));
  for (let c = 0; c < 4; c++) {
    const p00 = raster.data[(y0 * raster.width + x0) * 4 + c]!;
    const p10 = raster.data[(y0 * raster.width + x1) * 4 + c]!;
    const p01 = raster.data[(y1 * raster.width + x0) * 4 + c]!;
    const p11 = raster.data[(y1 * raster.width + x1) * 4 + c]!;
    out[offset + c] = Math.round(
      (p00 * (1 - fx) * (1 - fy) +
        p10 * fx * (1 - fy) +
        p01 * (1 - fx) * fy +
        p11 * fx * fy),
    );
  }
}

export function resizeBilinear(
  raster: CanonicalRaster,
  targetWidth: number,
  targetHeight: number,
): CanonicalRaster {
  const out: CanonicalRaster = {
    width: targetWidth,
    height: targetHeight,
    data: new Uint8Array(targetWidth * targetHeight * 4),
  };
  for (let y = 0; y < targetHeight; y++) {
    const sy = ((y + 0.5) * raster.height) / targetHeight - 0.5;
    for (let x = 0; x < targetWidth; x++) {
      const sx = ((x + 0.5) * raster.width) / targetWidth - 0.5;
      sampleBilinear(raster, sx, sy, out.data, (y * targetWidth + x) * 4);
    }
  }
  return out;
}

export function cropRaster(
  raster: CanonicalRaster,
  x: number,
  y: number,
  width: number,
  height: number,
): CanonicalRaster {
  const out: CanonicalRaster = {
    width,
    height,
    data: new Uint8Array(width * height * 4),
  };
  for (let row = 0; row < height; row++) {
    const src = ((y + row) * raster.width + x) * 4;
    out.data.set(raster.data.subarray(src, src + width * 4), row * width * 4);
  }
  return out;
}

export function rotateRaster(raster: CanonicalRaster, degrees: number): CanonicalRaster {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const cx = raster.width / 2;
  const cy = raster.height / 2;
  const out: CanonicalRaster = {
    width: raster.width,
    height: raster.height,
    data: new Uint8Array(raster.width * raster.height * 4),
  };
  for (let y = 0; y < raster.height; y++) {
    for (let x = 0; x < raster.width; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const sx = cos * dx + sin * dy + cx;
      const sy = -sin * dx + cos * dy + cy;
      sampleBilinear(raster, sx, sy, out.data, (y * raster.width + x) * 4);
    }
  }
  return out;
}

/** Approximates a screenshot/resample pipeline: downscale then restore size. */
export function screenshotRaster(raster: CanonicalRaster, factor = 0.6): CanonicalRaster {
  const small = resizeBilinear(
    raster,
    Math.max(1, Math.round(raster.width * factor)),
    Math.max(1, Math.round(raster.height * factor)),
  );
  return resizeBilinear(small, raster.width, raster.height);
}

export function adjustColor(
  raster: CanonicalRaster,
  options: { brightness?: number; contrast?: number; saturation?: number },
): CanonicalRaster {
  const brightness = options.brightness ?? 0;
  const contrast = options.contrast ?? 1;
  const saturation = options.saturation ?? 1;
  const out = cloneRaster(raster);
  for (let i = 0; i < out.data.length; i += 4) {
    let r = out.data[i]!;
    let g = out.data[i + 1]!;
    let b = out.data[i + 2]!;
    r = (r - 128) * contrast + 128 + brightness;
    g = (g - 128) * contrast + 128 + brightness;
    b = (b - 128) * contrast + 128 + brightness;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    r = luma + (r - luma) * saturation;
    g = luma + (g - luma) * saturation;
    b = luma + (b - luma) * saturation;
    out.data[i] = Math.max(0, Math.min(255, Math.round(r)));
    out.data[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
    out.data[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
  }
  return out;
}

export function repeatedEncoding(raster: CanonicalRaster, rounds = 3, quality = 75): CanonicalRaster {
  let current = raster;
  for (let i = 0; i < rounds; i++) current = jpegRoundTrip(current, quality);
  return current;
}

export function buildTransformCases(): TransformCase[] {
  return [
    { id: 'jpeg-90', label: 'JPEG q90', apply: (r) => jpegRoundTrip(r, 90) },
    { id: 'jpeg-75', label: 'JPEG q75', apply: (r) => jpegRoundTrip(r, 75) },
    { id: 'jpeg-50', label: 'JPEG q50', apply: (r) => jpegRoundTrip(r, 50) },
    { id: 'png', label: 'PNG re-encode', apply: (r) => pngRoundTrip(r) },
    {
      id: 'resize-75',
      label: 'Resize 75%',
      apply: (r) => resizeBilinear(r, Math.round(r.width * 0.75), Math.round(r.height * 0.75)),
    },
    {
      id: 'resize-150',
      label: 'Resize 150%',
      apply: (r) => resizeBilinear(r, Math.round(r.width * 1.5), Math.round(r.height * 1.5)),
    },
    {
      id: 'crop-15',
      label: 'Crop 85% (offset 13,11)',
      apply: (r) =>
        cropRaster(
          r,
          13,
          11,
          Math.round(r.width * 0.85),
          Math.round(r.height * 0.85),
        ),
    },
    {
      id: 'crop-40',
      label: 'Crop 60% (offset 29,17)',
      apply: (r) =>
        cropRaster(
          r,
          29,
          17,
          Math.round(r.width * 0.6),
          Math.round(r.height * 0.6),
        ),
    },
    { id: 'rotate-1', label: 'Rotate 1°', apply: (r) => rotateRaster(r, 1) },
    { id: 'rotate-5', label: 'Rotate 5°', apply: (r) => rotateRaster(r, 5) },
    { id: 'screenshot', label: 'Screenshot resample 60%', apply: (r) => screenshotRaster(r, 0.6) },
    {
      id: 'color',
      label: 'Brightness/contrast/saturation',
      apply: (r) => adjustColor(r, { brightness: 8, contrast: 1.08, saturation: 0.85 }),
    },
    {
      id: 'metadata-strip',
      label: 'Metadata strip (PNG text removed)',
      apply: (r) => pngRoundTrip(r),
    },
    { id: 'reencode-x3', label: 'Repeated JPEG x3 q75', apply: (r) => repeatedEncoding(r, 3, 75) },
    {
      id: 'combined',
      label: 'Resize 90% + JPEG q75 + color + crop 5%',
      apply: (r) => {
        const resized = resizeBilinear(r, Math.round(r.width * 0.9), Math.round(r.height * 0.9));
        const color = adjustColor(resized, { brightness: 5, contrast: 1.05 });
        const encoded = jpegRoundTrip(color, 75);
        return cropRaster(
          encoded,
          7,
          9,
          Math.round(encoded.width * 0.95),
          Math.round(encoded.height * 0.95),
        );
      },
    },
  ];
}
