/**
 * Deterministic, procedurally generated benchmark fixtures.
 *
 * No third-party image is redistributed. All pixels come from a seeded PRNG so
 * results are reproducible on any machine and in CI.
 */
import type { CanonicalRaster } from '../src/core/image/pngCodec';

export interface BenchmarkFixture {
  id: string;
  description: string;
  raster: CanonicalRaster;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function blank(width: number, height: number): CanonicalRaster {
  return { width, height, data: new Uint8Array(width * height * 4) };
}

function setPixel(
  raster: CanonicalRaster,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a = 255,
): void {
  const i = (y * raster.width + x) * 4;
  raster.data[i] = r;
  raster.data[i + 1] = g;
  raster.data[i + 2] = b;
  raster.data[i + 3] = a;
}

/** Smooth gradients with hard geometric edges: a typical digital illustration. */
function gradientGeometry(size: number): CanonicalRaster {
  const raster = blank(size, size);
  const rand = mulberry32(0x1234abcd);
  const circles = Array.from({ length: 14 }, () => ({
    x: rand() * size,
    y: rand() * size,
    r: size * (0.04 + rand() * 0.18),
    color: [40 + rand() * 200, 40 + rand() * 200, 40 + rand() * 200] as const,
  }));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      let r = 30 + 190 * u;
      let g = 60 + 150 * v;
      let b = 210 - 160 * (u + v) * 0.5;
      for (const circle of circles) {
        const dx = x - circle.x;
        const dy = y - circle.y;
        if (dx * dx + dy * dy <= circle.r * circle.r) {
          r = circle.color[0];
          g = circle.color[1];
          b = circle.color[2];
        }
      }
      // Fine line work / hatching.
      if ((x + y) % 37 === 0 || (x - y + size) % 53 === 0) {
        r = Math.max(0, r - 45);
        g = Math.max(0, g - 45);
        b = Math.max(0, b - 45);
      }
      setPixel(raster, x, y, r, g, b);
    }
  }
  return raster;
}

/** Painted texture with brush-like strokes and varied local detail. */
function paintedTexture(size: number): CanonicalRaster {
  const raster = blank(size, size);
  const rand = mulberry32(0x51ee7);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const wave = Math.sin(x * 0.11 + Math.sin(y * 0.037) * 2.1) * 0.5 + 0.5;
      const wave2 = Math.cos(y * 0.083 + x * 0.021) * 0.5 + 0.5;
      setPixel(
        raster,
        x,
        y,
        90 + 120 * wave,
        70 + 130 * wave2,
        140 + 90 * (1 - wave * wave2),
      );
    }
  }
  for (let stroke = 0; stroke < 220; stroke++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const angle = rand() * Math.PI * 2;
    const length = size * (0.02 + rand() * 0.12);
    const tone = rand();
    for (let step = 0; step < length; step++) {
      const x = Math.round(cx + Math.cos(angle) * step + Math.sin(step * 0.4) * 2);
      const y = Math.round(cy + Math.sin(angle) * step + Math.cos(step * 0.3) * 2);
      if (x < 1 || y < 1 || x >= size - 1 || y >= size - 1) continue;
      const r = 40 + 200 * tone;
      const g = 30 + 190 * (1 - tone);
      const b = 60 + 160 * Math.abs(0.5 - tone) * 2;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) setPixel(raster, x + dx, y + dy, r, g, b);
      }
    }
  }
  return raster;
}

/** Low-texture grayscale: the hardest common case for DCT-QIM. */
function smoothGrayscale(size: number): CanonicalRaster {
  const raster = blank(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const value = 118 + 60 * Math.sin(u * 2.4 + v * 1.7) * 0.5 + 26 * v;
      setPixel(raster, x, y, value, value, value);
    }
  }
  return raster;
}

export function buildBenchmarkFixtures(size = 384): BenchmarkFixture[] {
  return [
    {
      id: 'gradient-geometry',
      description: 'Gradients, hard-edged shapes, and fine hatching',
      raster: gradientGeometry(size),
    },
    {
      id: 'painted-texture',
      description: 'Painterly texture with brush strokes and local detail',
      raster: paintedTexture(size),
    },
    {
      id: 'smooth-grayscale',
      description: 'Smooth low-texture grayscale (stress case)',
      raster: smoothGrayscale(size),
    },
  ];
}
