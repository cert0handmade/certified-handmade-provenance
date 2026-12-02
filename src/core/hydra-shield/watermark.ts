import type { CanonicalRaster } from '../image/pngCodec';
import type { ArtworkRegion } from '../manifest/types';
import { DCT_BLOCK_SIZE, forwardDct8, inverseDct8 } from './dct';
import {
  HYDRA_SHIELD_PAYLOAD_BYTES,
  decodeHydraShieldPayload,
  encodeHydraShieldPayload,
} from './payload';

/**
 * Invisible QIM watermark over 8x8 luma DCT blocks.
 *
 * Every block carries one payload bit in the relative magnitude of a pair of
 * mid-frequency coefficients. Blocks are mapped to payload bits with the
 * translation-tolerant linear map
 *
 *   slot = (blockX + 16 * blockY) mod payloadBits
 *
 * A crop/translation shifts every slot by the same constant, so the decoder
 * aggregates by slot and tries all cyclic rotations. A 16 x 12 block region
 * (128 x 96 px) therefore carries every payload bit at least once, and larger
 * artwork receives many redundant votes per bit.
 *
 * Trust-boundary rule: this module only reads/writes pixels. It never receives
 * a proof hash, signature or URL. Callers must embed *before* the canonical
 * artwork hash is computed, so the signed hash describes the published pixels.
 */

const BLOCK = DCT_BLOCK_SIZE;
const BLOCK_PIXELS = BLOCK * BLOCK;
const QIM_STEP = 32;
const MIN_BLOCK_ALPHA = 64;
const MAX_SAMPLED_BLOCKS = 50_000;
const PAYLOAD_BITS = HYDRA_SHIELD_PAYLOAD_BYTES * 8;
/** Rows advance by 16 slots; 16 x 12 blocks cover all 192 slots exactly once. */
const SLOT_ROW_STRIDE = 16;

/** Mid-frequency coefficient pairs (u, v); both are symmetric neighbours. */
const COEFF_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [3, 2],
  [4, 1],
  [4, 2],
];

const MAGIC_BITS = bytesToBits(Uint8Array.of(0x48, 0x59));

export class HydraShieldCapacityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HydraShieldCapacityError';
  }
}

export interface HydraShieldEmbedOptions {
  /** Blocks touching this region are left untouched (for example the QR mask). */
  excludeRegion?: ArtworkRegion;
}

export interface HydraShieldEmbedResult {
  raster: CanonicalRaster;
  /** Peak signal-to-noise ratio over RGB channels; the watermark targets > 40 dB. */
  psnr: number;
  /** Number of 8x8 blocks that received a payload bit. */
  blocksUsed: number;
}

export interface HydraShieldExtractResult {
  version: number;
  key: Uint8Array;
  /** Mean soft-vote margin over all payload bits, clamped to 0..1. */
  confidence: number;
  /** Pixel offset of the recovered 8x8 grid (useful for small crops). */
  offset: { x: number; y: number };
  /** Number of whole blocks consumed while decoding. */
  blocksUsed: number;
}

interface OffsetCandidate {
  x: number;
  y: number;
}

function bytesToBits(bytes: Uint8Array): Uint8Array {
  const bits = new Uint8Array(bytes.length * 8);
  for (let i = 0; i < bytes.length; i++) {
    for (let bit = 0; bit < 8; bit++) {
      bits[i * 8 + bit] = (bytes[i]! >>> bit) & 1;
    }
  }
  return bits;
}

function bitsToBytes(bits: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < bytes.length; i++) {
    let value = 0;
    for (let bit = 0; bit < 8; bit++) {
      value |= (bits[i * 8 + bit]! & 1) << bit;
    }
    bytes[i] = value;
  }
  return bytes;
}

function slotOf(bx: number, by: number): number {
  return (bx + SLOT_ROW_STRIDE * by) % PAYLOAD_BITS;
}

function gridSize(raster: CanonicalRaster, candidate: OffsetCandidate): { bw: number; bh: number } {
  return {
    bw: Math.max(0, Math.floor((raster.width - candidate.x) / BLOCK)),
    bh: Math.max(0, Math.floor((raster.height - candidate.y) / BLOCK)),
  };
}

function samplingStride(totalBlocks: number): number {
  return totalBlocks <= MAX_SAMPLED_BLOCKS
    ? 1
    : Math.ceil(totalBlocks / MAX_SAMPLED_BLOCKS);
}

function readBlockLuma(
  raster: CanonicalRaster,
  bx: number,
  by: number,
  block: Float64Array,
  originX = 0,
  originY = 0,
): number {
  const { data, width } = raster;
  let alphaSum = 0;
  for (let y = 0; y < BLOCK; y++) {
    const row = (originY + by * BLOCK + y) * width;
    for (let x = 0; x < BLOCK; x++) {
      const index = (row + originX + bx * BLOCK + x) * 4;
      const r = data[index]!;
      const g = data[index + 1]!;
      const b = data[index + 2]!;
      alphaSum += data[index + 3]!;
      block[y * BLOCK + x] = 0.299 * r + 0.587 * g + 0.114 * b;
    }
  }
  return alphaSum / BLOCK_PIXELS;
}

function writeBlockDelta(
  raster: CanonicalRaster,
  bx: number,
  by: number,
  sourceLuma: Float64Array,
  spatial: Float64Array,
  originX = 0,
  originY = 0,
): { squaredError: number; channels: number } {
  const { data, width } = raster;
  let squaredError = 0;
  let channels = 0;
  for (let y = 0; y < BLOCK; y++) {
    const row = (originY + by * BLOCK + y) * width;
    for (let x = 0; x < BLOCK; x++) {
      const index = (row + originX + bx * BLOCK + x) * 4;
      const delta = Math.round(spatial[y * BLOCK + x]!) - Math.round(sourceLuma[y * BLOCK + x]!);
      for (let c = 0; c < 3; c++) {
        const oldValue = data[index + c]!;
        const nextValue = Math.max(0, Math.min(255, oldValue + delta));
        squaredError += (nextValue - oldValue) * (nextValue - oldValue);
        data[index + c] = nextValue;
        channels++;
      }
    }
  }
  return { squaredError, channels };
}

function qimParity(value: number): number {
  return ((value % 2) + 2) % 2;
}

/**
 * Quantisation Index Modulation on the difference of one coefficient pair.
 * Moving to the nearest bin of the requested parity changes the difference by
 * at most QIM_STEP, which keeps the spatial distortion around 1 luma level.
 */
function embedBit(
  raster: CanonicalRaster,
  bx: number,
  by: number,
  bit: number,
  pairIndex: number,
): { squaredError: number; channels: number } {
  let squaredError = 0;
  let channels = 0;
  const [u, v] = COEFF_PAIRS[pairIndex]!;
  const a = v * BLOCK + u;
  const b = u * BLOCK + v;

  // Pixel rounding/clamping can flip the quantisation parity for smooth or
  // nearly white blocks. Re-embed against the actual pixels until the block
  // really reads back as the requested bit (bounded to avoid visible banding).
  for (let attempt = 0; attempt < 3; attempt++) {
    const luma = new Float64Array(BLOCK_PIXELS);
    readBlockLuma(raster, bx, by, luma);
    const coeff = new Float64Array(BLOCK_PIXELS);
    forwardDct8(luma, coeff);
    const diff = coeff[a]! - coeff[b]!;
    const bin = Math.round(diff / QIM_STEP);
    if (qimParity(bin) !== bit) {
      const up = bin + 1;
      const down = bin - 1;
      const next = Math.abs(diff - up * QIM_STEP) <= Math.abs(diff - down * QIM_STEP) ? up : down;
      const adjustment = (next * QIM_STEP - diff) / 2;
      coeff[a] = coeff[a]! + adjustment;
      coeff[b] = coeff[b]! - adjustment;
    }

    const spatial = new Float64Array(BLOCK_PIXELS);
    inverseDct8(coeff, spatial);
    const result = writeBlockDelta(raster, bx, by, luma, spatial);
    squaredError += result.squaredError;
    channels += result.channels;

    const checkLuma = new Float64Array(BLOCK_PIXELS);
    readBlockLuma(raster, bx, by, checkLuma);
    const checkCoeff = new Float64Array(BLOCK_PIXELS);
    forwardDct8(checkLuma, checkCoeff);
    const checkDiff = checkCoeff[a]! - checkCoeff[b]!;
    if (qimParity(Math.round(checkDiff / QIM_STEP)) === bit) break;
  }

  return { squaredError, channels };
}

interface ScoreCollection {
  scores: Float64Array[];
  weights: Uint32Array[];
  blocksUsed: number;
}

function collectScores(
  raster: CanonicalRaster,
  candidate: OffsetCandidate,
  sampleModulo = 1,
): ScoreCollection {
  const { bw, bh } = gridSize(raster, candidate);
  const scores = COEFF_PAIRS.map(() => new Float64Array(PAYLOAD_BITS));
  const weights = COEFF_PAIRS.map(() => new Uint32Array(PAYLOAD_BITS));
  if (bw <= 0 || bh <= 0) return { scores, weights, blocksUsed: 0 };

  const stride = samplingStride(bw * bh);
  const luma = new Float64Array(BLOCK_PIXELS);
  const coeff = new Float64Array(BLOCK_PIXELS);
  let blocksUsed = 0;

  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      if (sampleModulo > 1 && (bx + by) % sampleModulo !== 0) continue;
      const slot = slotOf(bx, by);
      if (stride > 1 && slot % stride !== 0) continue;
      if (readBlockLuma(raster, bx, by, luma, candidate.x, candidate.y) < MIN_BLOCK_ALPHA) {
        continue;
      }
      forwardDct8(luma, coeff);
      for (let pairIndex = 0; pairIndex < COEFF_PAIRS.length; pairIndex++) {
        const [u, v] = COEFF_PAIRS[pairIndex]!;
        const diff = coeff[v * BLOCK + u]! - coeff[u * BLOCK + v]!;
        const bit = qimParity(Math.round(diff / QIM_STEP));
        scores[pairIndex]![slot] += bit === 1 ? 1 : -1;
        weights[pairIndex]![slot]++;
      }
      blocksUsed++;
    }
  }
  return { scores, weights, blocksUsed };
}

function decodeWithRotation(
  collection: ScoreCollection,
  rotation: number,
  magicOnly: boolean,
): { bits: Uint8Array; confidence: number } | null {
  const bits = new Uint8Array(PAYLOAD_BITS);
  const limit = magicOnly ? MAGIC_BITS.length : PAYLOAD_BITS;
  let marginSum = 0;
  for (let j = 0; j < limit; j++) {
    const raw = (j - rotation + PAYLOAD_BITS) % PAYLOAD_BITS;
    const pairIndex = j % COEFF_PAIRS.length;
    const weight = collection.weights[pairIndex]![raw]!;
    if (weight === 0) return null;
    const score = collection.scores[pairIndex]![raw]!;
    bits[j] = score >= 0 ? 1 : 0;
    if (!magicOnly) marginSum += Math.abs(score) / weight;
  }
  if (magicOnly) {
    for (let i = 0; i < MAGIC_BITS.length; i++) {
      if (bits[i] !== MAGIC_BITS[i]) return null;
    }
  }
  return {
    bits,
    confidence: magicOnly ? 0 : marginSum / PAYLOAD_BITS,
  };
}

function findMagicRotation(collection: ScoreCollection): number | null {
  for (let rotation = 0; rotation < PAYLOAD_BITS; rotation++) {
    if (decodeWithRotation(collection, rotation, true)) return rotation;
  }
  return null;
}

function decodeFullAt(
  raster: CanonicalRaster,
  candidate: OffsetCandidate,
): HydraShieldExtractResult | null {
  const collection = collectScores(raster, candidate);
  for (let rotation = 0; rotation < PAYLOAD_BITS; rotation++) {
    const decoded = decodeWithRotation(collection, rotation, false);
    if (!decoded) continue;
    const payload = decodeHydraShieldPayload(bitsToBytes(decoded.bits));
    if (!payload) continue;
    return {
      version: payload.version,
      key: payload.key,
      confidence: Math.max(0, Math.min(1, decoded.confidence)),
      offset: { x: candidate.x, y: candidate.y },
      blocksUsed: collection.blocksUsed,
    };
  }
  return null;
}

const SEARCH_PIXEL_OFFSETS = BLOCK;

function blockTouchesRegion(
  bx: number,
  by: number,
  region: ArtworkRegion | undefined,
): boolean {
  if (!region) return false;
  const x0 = bx * BLOCK;
  const y0 = by * BLOCK;
  const x1 = x0 + BLOCK - 1;
  const y1 = y0 + BLOCK - 1;
  const [rx, ry, rw, rh] = region;
  return !(x1 < rx || x0 > rx + rw - 1 || y1 < ry || y0 > ry + rh - 1);
}

export function embedHydraShield(
  raster: CanonicalRaster,
  key: Uint8Array,
  options: HydraShieldEmbedOptions = {},
): HydraShieldEmbedResult {
  const payload = encodeHydraShieldPayload(key);
  const bits = bytesToBits(payload);
  const bw = Math.floor(raster.width / BLOCK);
  const bh = Math.floor(raster.height / BLOCK);
  const totalBlocks = bw * bh;
  if (totalBlocks < PAYLOAD_BITS) {
    throw new HydraShieldCapacityError(
      `Image is too small for a Hydra Shield watermark: ${bw}x${bh} blocks, need at least ${PAYLOAD_BITS} (about ${Math.ceil(Math.sqrt(PAYLOAD_BITS)) * BLOCK}px square).`,
    );
  }

  const out: CanonicalRaster = {
    width: raster.width,
    height: raster.height,
    data: new Uint8Array(raster.data),
  };
  const stride = samplingStride(totalBlocks);
  const covered = new Uint8Array(PAYLOAD_BITS);
  let blocksUsed = 0;
  let squaredError = 0;
  let channels = 0;

  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      const slot = slotOf(bx, by);
      if (stride > 1 && slot % stride !== 0) continue;
      // Never disturb pixels that the QR overlay will draw over. This keeps the
      // QR exactly as rendered by the non-Hydra pipeline and avoids wasting
      // payload bits on pixels the hash already excludes.
      if (blockTouchesRegion(bx, by, options.excludeRegion)) continue;
      if (readBlockLuma(out, bx, by, new Float64Array(BLOCK_PIXELS)) < MIN_BLOCK_ALPHA) {
        continue;
      }
      const result = embedBit(out, bx, by, bits[slot]!, slot % COEFF_PAIRS.length);
      squaredError += result.squaredError;
      channels += result.channels;
      covered[slot] = 1;
      blocksUsed++;
    }
  }

  if (covered.some((value) => value === 0)) {
    throw new HydraShieldCapacityError(
      'Image geometry does not provide at least one opaque 8x8 block per Hydra Shield payload bit. Use a larger or less extreme-aspect-ratio artwork.',
    );
  }
  if (blocksUsed < PAYLOAD_BITS) {
    throw new HydraShieldCapacityError(
      'Not enough opaque image blocks to carry a Hydra Shield watermark.',
    );
  }

  const mse = channels > 0 ? squaredError / channels : 0;
  const psnr = mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
  return { raster: out, psnr, blocksUsed };
}

export function extractHydraShield(raster: CanonicalRaster): HydraShieldExtractResult | null {
  const direct = decodeFullAt(raster, { x: 0, y: 0 });
  if (direct) return direct;

  // Small crops move the original 8x8 grid by a non-multiple of 8. The slot
  // rotation already absorbs translation; this only recovers pixel alignment.
  const totalBlocks = Math.floor(raster.width / BLOCK) * Math.floor(raster.height / BLOCK);
  const sampleModulo = totalBlocks > 4096 ? 4 : 1;
  for (let oy = 0; oy < SEARCH_PIXEL_OFFSETS; oy++) {
    for (let ox = 0; ox < SEARCH_PIXEL_OFFSETS; ox++) {
      if (ox === 0 && oy === 0) continue;
      const candidate = { x: ox, y: oy };
      // Sampling keeps an opted-in miss on a large unmarked image bounded; a
      // magic hit is always confirmed with a full CRC-checked pass.
      const shortlist = collectScores(raster, candidate, sampleModulo);
      if (findMagicRotation(shortlist) === null) continue;
      const full = decodeFullAt(raster, candidate);
      if (full) return full;
    }
  }
  return null;
}
