/**
 * Deterministic Hydra Shield robustness benchmark.
 *
 * Run with: npm run bench:watermark
 * Results are written to docs/benchmarks/ (JSON + Markdown).
 *
 * This measures the actual DCT-QIM implementation on this machine. It does not
 * substitute marketing claims for measurements, and it never reports a
 * percentage it did not compute.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  embedHydraShield,
  extractHydraShield,
  generateHydraShieldKey,
} from '../src/core/hydra-shield';
import { deriveHydraPerceptualKey } from '../src/core/hydra-shield/fallback';
import { computeDHash64, computePHash64 } from '../src/core/image/perceptualHash';
import type { CanonicalRaster } from '../src/core/image/pngCodec';
import { encodeCanonicalRgba8ToPng } from '../src/core/image/pngCodec';
import { buildBenchmarkFixtures } from './fixtures';
import { fileSizeKiB, psnr, ssim } from './metrics';
import { buildTransformCases, encodeJpeg } from './transforms';

type Strength = 'standard' | 'enhanced';
interface VariantConfig {
  id: string;
  strength: Strength;
  /** Simulates the in-image QR mask by excluding a bottom-right region. */
  mask: boolean;
}
const VARIANTS: VariantConfig[] = [
  { id: 'standard', strength: 'standard', mask: false },
  { id: 'enhanced', strength: 'enhanced', mask: false },
  { id: 'enhanced+mask', strength: 'enhanced', mask: true },
];

function perceptualKeyMatches(original: CanonicalRaster, candidate: CanonicalRaster): boolean {
  const originalD = deriveHydraPerceptualKey(computeDHash64(original).toString(16).padStart(16, '0'));
  const originalP = deriveHydraPerceptualKey(computePHash64(original).toString(16).padStart(16, '0'));
  const candidateKeys = [
    deriveHydraPerceptualKey(computeDHash64(candidate).toString(16).padStart(16, '0')),
    deriveHydraPerceptualKey(computePHash64(candidate).toString(16).padStart(16, '0')),
  ];
  return candidateKeys.some(
    (key) =>
      Buffer.from(key).equals(Buffer.from(originalD)) ||
      Buffer.from(key).equals(Buffer.from(originalP)),
  );
}

function sameKey(a: Uint8Array, b: Uint8Array): boolean {
  return Buffer.from(a).equals(Buffer.from(b));
}

interface Row {
  fixture: string;
  variant: string;
  transform: string;
  watermarkRecovered: boolean;
  perceptualRecovered: boolean;
  confidence: number;
  timeMs: number;
}

describe('Hydra Shield robustness benchmark', () => {
  it(
    'measures standard vs enhanced recovery across deterministic transforms',
    () => {
      const fixtureSize = 384;
      const fixtures = buildBenchmarkFixtures(fixtureSize);
      const transforms = buildTransformCases();
      const rows: Row[] = [];
      const embeddings: Array<{
        fixture: string;
        variant: string;
        psnr: number;
        ssim: number;
        blocks: number;
        embedMs: number;
        pngKiB: number;
        jpeg90KiB: number;
        heapUsedMiB: number;
        controlRecovered: boolean;
        controlTimeMs: number;
      }> = [];

      const falsePositiveSamples: Array<{
        fixture: string;
        kind: string;
        detected: boolean;
      }> = [];

      for (const fixture of fixtures) {
        // Negative control: the unmarked fixture must not yield a watermark.
        const controlStart = performance.now();
        const control = extractHydraShield(fixture.raster);
        falsePositiveSamples.push({
          fixture: fixture.id,
          kind: 'unmarked-fixture',
          detected: control !== null,
        });

        for (const variant of VARIANTS) {
          const key = generateHydraShieldKey();
          const embedStart = performance.now();
          const excludeRegion = variant.mask
            ? ([
                Math.round(fixture.raster.width * 0.55),
                Math.round(fixture.raster.height * 0.55),
                Math.round(fixture.raster.width * 0.4),
                Math.round(fixture.raster.height * 0.4),
              ] as const)
            : undefined;
          const embedded = embedHydraShield(fixture.raster, key, {
            strength: variant.strength,
            excludeRegion,
          });
          const embedMs = performance.now() - embedStart;
          const png = encodeCanonicalRgba8ToPng(embedded.raster);
          const jpeg = encodeJpeg(embedded.raster, 90);

          // Sanity: the just-embedded raster must always decode.
          const direct = extractHydraShield(embedded.raster);
          expect(direct, `${fixture.id}/${variant.id} direct decode`).not.toBeNull();
          expect(sameKey(direct!.key, key)).toBe(true);

          embeddings.push({
            fixture: fixture.id,
            variant: variant.id,
            psnr: psnr(fixture.raster, embedded.raster),
            ssim: ssim(fixture.raster, embedded.raster),
            blocks: embedded.blocksUsed,
            embedMs,
            pngKiB: fileSizeKiB(png),
            jpeg90KiB: fileSizeKiB(jpeg),
            heapUsedMiB: Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10,
            controlRecovered: control !== null,
            controlTimeMs: performance.now() - controlStart,
          });

          for (const transform of transforms) {
            const transformed = transform.apply(embedded.raster);
            const start = performance.now();
            const extracted = extractHydraShield(transformed);
            const elapsed = performance.now() - start;
            const watermarkRecovered = extracted !== null && sameKey(extracted.key, key);
            const perceptualRecovered =
              !watermarkRecovered && perceptualKeyMatches(embedded.raster, transformed);
            rows.push({
              fixture: fixture.id,
              variant: variant.id,
              transform: transform.id,
              watermarkRecovered,
              perceptualRecovered,
              confidence: extracted?.confidence ?? 0,
              timeMs: elapsed,
            });
            extracted?.key.fill(0);
          }
          key.fill(0);
        }
      }

      const aggregate = VARIANTS.map((variant) => {
        const variantRows = rows.filter((row) => row.variant === variant.id);
        const watermark = variantRows.filter((row) => row.watermarkRecovered).length;
        const recovered = variantRows.filter(
          (row) => row.watermarkRecovered || row.perceptualRecovered,
        ).length;
        return {
          variant: variant.id,
          samples: variantRows.length,
          watermarkRecovered: watermark,
          watermarkRate: watermark / variantRows.length,
          anyRecovered: recovered,
          anyRate: recovered / variantRows.length,
          meanExtractMs:
            variantRows.reduce((sum, row) => sum + row.timeMs, 0) / variantRows.length,
          maxExtractMs: Math.max(...variantRows.map((row) => row.timeMs)),
        };
      });

      const byTransform = transforms.map((transform) => {
        const entry: Record<string, unknown> = { id: transform.id, label: transform.label };
        for (const variant of VARIANTS) {
          const subset = rows.filter(
            (row) => row.transform === transform.id && row.variant === variant.id,
          );
          entry[variant.id] = {
            watermark: subset.filter((row) => row.watermarkRecovered).length / subset.length,
            any: subset.filter((row) => row.watermarkRecovered || row.perceptualRecovered).length /
              subset.length,
          };
        }
        return entry;
      });

      const result = {
        generatedAt: new Date().toISOString(),
        environment: {
          node: process.version,
          platform: process.platform,
          arch: process.arch,
          fixtureSize,
          fixtures: fixtures.map((fixture) => ({ id: fixture.id, description: fixture.description })),
          transforms: transforms.map((transform) => ({ id: transform.id, label: transform.label })),
          modelDownloadBytes: 0,
          pipeline: 'DCT-QIM (model-free, fully local)',
        },
        variants: aggregate,
        embeddings,
        byTransform,
        rows,
        falsePositiveSamples,
        limitations: [
          'WebP conversion is not measured: no deterministic, pure-JS WebP encoder is available offline. PNG re-encode is measured instead.',
          'Screenshot rasterization is approximated by a 60% downscale + restore-size bilinear resample, not by a real browser screenshot.',
          'Perceptual recovery assumes the optional dHash/pHash mirrors were published; it does not contact a relay.',
          'TrustMark (independent ONNX watermark backend) was not evaluated in-browser; see docs/TRUSTMARK-FEASIBILITY.md.',
        ],
      };

      const outDir = path.join(process.cwd(), 'docs', 'benchmarks');
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(
        path.join(outDir, 'watermark-benchmark.json'),
        `${JSON.stringify(result, null, 2)}\n`,
        'utf8',
      );

      const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
      const md: string[] = [];
      md.push('# Hydra Shield X — measured watermark robustness');
      md.push('');
      md.push(`Generated: ${result.generatedAt}`);
      md.push('');
      md.push(
        `Fixtures: ${fixtures.length} deterministic ${fixtureSize}×${fixtureSize} images (no third-party assets). ` +
          `Transforms: ${transforms.length}. Node ${process.version} on ${process.platform}/${process.arch}.`,
      );
      md.push('');
      md.push('## Aggregate recovery');
      md.push('');
      md.push('| Variant | Samples | Watermark only | Watermark + perceptual fallback | Mean extract ms | Max extract ms |');
      md.push('| --- | --- | --- | --- | --- | --- |');
      for (const variant of aggregate) {
        md.push(
          `| ${variant.variant} | ${variant.samples} | ${pct(variant.watermarkRate)} (${variant.watermarkRecovered}/${variant.samples}) | ` +
            `${pct(variant.anyRate)} (${variant.anyRecovered}/${variant.samples}) | ` +
            `${variant.meanExtractMs.toFixed(1)} | ${variant.maxExtractMs.toFixed(1)} |`,
        );
      }
      md.push('');
      md.push('## Image quality and size (mean over fixtures)');
      md.push('');
      md.push('| Variant | PSNR (dB) | SSIM | Blocks used | Embed ms | PNG KiB | JPEG q90 KiB | Heap MiB |');
      md.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
      for (const variant of VARIANTS) {
        const subset = embeddings.filter((entry) => entry.variant === variant.id);
        const mean = (pick: (entry: (typeof subset)[number]) => number) =>
          subset.reduce((sum, entry) => sum + pick(entry), 0) / subset.length;
        md.push(
          `| ${variant.id} | ${mean((entry) => entry.psnr).toFixed(2)} | ${mean((entry) => entry.ssim).toFixed(4)} | ` +
            `${Math.round(mean((entry) => entry.blocks))} | ${mean((entry) => entry.embedMs).toFixed(0)} | ` +
            `${mean((entry) => entry.pngKiB).toFixed(1)} | ${mean((entry) => entry.jpeg90KiB).toFixed(1)} | ` +
            `${mean((entry) => entry.heapUsedMiB).toFixed(1)} |`,
        );
      }
      md.push('');
      md.push('## Per-transform recovery (watermark only / watermark + fallback)');
      md.push('');
      md.push('| Transform | Standard | Enhanced | Enhanced + QR mask |');
      md.push('| --- | --- | --- | --- |');
      for (const entry of byTransform) {
        const standard = entry.standard as { watermark: number; any: number };
        const enhanced = entry.enhanced as { watermark: number; any: number };
        const masked = entry['enhanced+mask'] as { watermark: number; any: number };
        md.push(
          `| ${String(entry.label)} | ${pct(standard.watermark)} / ${pct(standard.any)} | ` +
            `${pct(enhanced.watermark)} / ${pct(enhanced.any)} | ` +
            `${pct(masked.watermark)} / ${pct(masked.any)} |`,
        );
      }
      md.push('');
      md.push('## False positives');
      md.push('');
      const falsePositives = falsePositiveSamples.filter((sample) => sample.detected).length;
      md.push(
        `Unmarked control images with a false watermark detection: ${falsePositives}/${falsePositiveSamples.length}.`,
      );
      md.push('');
      md.push('## Limits of these measurements');
      md.push('');
      for (const limitation of result.limitations) md.push(`- ${limitation}`);
      md.push('');
      md.push(
        'Watermarks are hints, not proof of authorship or copyright. The Ed25519-signed manifest remains the source of truth.',
      );
      md.push('');
      fs.writeFileSync(path.join(outDir, 'watermark-benchmark.md'), `${md.join('\n')}\n`, 'utf8');

      expect(aggregate.length).toBe(3);
      expect(falsePositives).toBe(0);
      console.log(md.join('\n'));
    },
    900_000,
  );
});
