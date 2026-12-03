import type { CanonicalRaster } from '../image/pngCodec';
import type { ArtworkRegion } from '../manifest/types';
import { DCT_BLOCK_SIZE, forwardDct8, inverseDct8 } from './dct';
import {
  HYDRA_SHIELD_PAYLOAD_BYTES,
  decodeHydraShieldPayload,
  encodeHydraShieldPayload,
} from './payload';
import type { HydraShieldPayload } from './payload';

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
/** Standard embedding step (unchanged, keeps existing images decodable). */
const QIM_STEP = 32;
/** Enhanced embedding step: stronger parity, slightly larger pixel delta. */
const ENHANCED_QIM_STEP = 40;
/** Decoder tries the standard step first, then the enhanced step. */
const QIM_STEPS = [QIM_STEP, ENHANCED_QIM_STEP] as const;
/** CRC-guided repair examines only the weakest payload bits. */
const MAX_REPAIR_BITS = 8;
const MAX_REPAIR_FLIPS = 2;
const STANDARD_ATTEMPTS = 3;
const ENHANCED_ATTEMPTS = 5;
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

export type HydraShieldStrength = 'standard' | 'enhanced';

export interface HydraShieldEmbedOptions {
  /** Blocks touching this region are left untouched (for example the QR mask). */
  excludeRegion?: ArtworkRegion;
  /**
   * `standard` reproduces the original v1 embedding exactly (one coefficient
   * pair per slot, QIM step 32). `enhanced` repeats the same bit in all three
   * coefficient pairs with a wider step. Both remain readable by the standard
   * decoder, so existing verifiers keep working.
   */
  strength?: HydraShieldStrength;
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
  pairs: ReadonlyArray<readonly [number, number]>,
  step: number,
  maxAttempts: number,
): { squaredError: number; channels: number } {
  let squaredError = 0;
  let channels = 0;

  // Pixel rounding/clamping can flip the quantisation parity for smooth or
  // nearly white blocks. Re-embed against the actual pixels until every pair
  // really reads back as the requested bit (bounded to avoid visible banding).
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const luma = new Float64Array(BLOCK_PIXELS);
    readBlockLuma(raster, bx, by, luma);
    const coeff = new Float64Array(BLOCK_PIXELS);
    forwardDct8(luma, coeff);

    for (const [u, v] of pairs) {
      const a = v * BLOCK + u;
      const b = u * BLOCK + v;
      const diff = coeff[a]! - coeff[b]!;
      const bin = Math.round(diff / step);
      if (qimParity(bin) !== bit) {
        const up = bin + 1;
        const down = bin - 1;
        const next = Math.abs(diff - up * step) <= Math.abs(diff - down * step) ? up : down;
        const adjustment = (next * step - diff) / 2;
        coeff[a] = coeff[a]! + adjustment;
        coeff[b] = coeff[b]! - adjustment;
      }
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
    if (
      pairs.every(([u, v]) => {
        const checkDiff = checkCoeff[v * BLOCK + u]! - checkCoeff[u * BLOCK + v]!;
        return qimParity(Math.round(checkDiff / step)) === bit;
      })
    ) {
      break;
    }
  }

  return { squaredError, channels };
}

interface ScoreCollection {
  /** scores[stepIndex][pairIndex][slot] */
  scores: Float64Array[][];
  weights: Uint32Array[][];
  blocksUsed: number;
}

function collectScores(
  raster: CanonicalRaster,
  candidate: OffsetCandidate,
  sampleModulo = 1,
): ScoreCollection {
  const { bw, bh } = gridSize(raster, candidate);
  const scores = QIM_STEPS.map(() => COEFF_PAIRS.map(() => new Float64Array(PAYLOAD_BITS)));
  const weights = QIM_STEPS.map(() => COEFF_PAIRS.map(() => new Uint32Array(PAYLOAD_BITS)));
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
        for (let stepIndex = 0; stepIndex < QIM_STEPS.length; stepIndex++) {
          const bit = qimParity(Math.round(diff / QIM_STEPS[stepIndex]!));
          scores[stepIndex]![pairIndex]![slot] += bit === 1 ? 1 : -1;
          weights[stepIndex]![pairIndex]![slot]++;
        }
      }
      blocksUsed++;
    }
  }
  return { scores, weights, blocksUsed };
}

interface DecodeOptions {
  aggregate: boolean;
  stepIndex: number;
}

/**
 * Soft vote for one payload bit. `aggregate` combines all three coefficient
 * pairs (used by enhanced embedding); otherwise the slot's designated pair is
 * read exactly like the original v1 decoder.
 */
function voteFor(
  collection: ScoreCollection,
  rotation: number,
  j: number,
  options: DecodeOptions,
): { score: number; weight: number } | null {
  const raw = (j - rotation + PAYLOAD_BITS) % PAYLOAD_BITS;
  let score = 0;
  let weight = 0;
  if (options.aggregate) {
    for (let pairIndex = 0; pairIndex < COEFF_PAIRS.length; pairIndex++) {
      score += collection.scores[options.stepIndex]![pairIndex]![raw]!;
      weight += collection.weights[options.stepIndex]![pairIndex]![raw]!;
    }
  } else {
    const pairIndex = j % COEFF_PAIRS.length;
    score = collection.scores[options.stepIndex]![pairIndex]![raw]!;
    weight = collection.weights[options.stepIndex]![pairIndex]![raw]!;
  }
  if (weight === 0) return null;
  return { score, weight };
}

/** Cheap 16-bit magic pre-check that allocates nothing. */
function hasMagic(
  collection: ScoreCollection,
  rotation: number,
  options: DecodeOptions,
): boolean {
  for (let j = 0; j < MAGIC_BITS.length; j++) {
    const vote = voteFor(collection, rotation, j, options);
    if (!vote) return false;
    if ((vote.score >= 0 ? 1 : 0) !== MAGIC_BITS[j]) return false;
  }
  return true;
}

interface DecodedBits {
  bits: Uint8Array;
  margins: Float64Array;
  confidence: number;
}

function decodeBits(
  collection: ScoreCollection,
  rotation: number,
  options: DecodeOptions,
): DecodedBits | null {
  const bits = new Uint8Array(PAYLOAD_BITS);
  const margins = new Float64Array(PAYLOAD_BITS);
  let marginSum = 0;
  for (let j = 0; j < PAYLOAD_BITS; j++) {
    const vote = voteFor(collection, rotation, j, options);
    if (!vote) return null;
    bits[j] = vote.score >= 0 ? 1 : 0;
    margins[j] = Math.abs(vote.score) / vote.weight;
    marginSum += margins[j]!;
  }
  return { bits, margins, confidence: marginSum / PAYLOAD_BITS };
}

function findMagicRotation(collection: ScoreCollection): boolean {
  for (let stepIndex = 0; stepIndex < QIM_STEPS.length; stepIndex++) {
    for (const aggregate of [false, true]) {
      const options = { stepIndex, aggregate };
      for (let rotation = 0; rotation < PAYLOAD_BITS; rotation++) {
        if (hasMagic(collection, rotation, options)) return true;
      }
    }
  }
  return false;
}

/**
 * Decodes the payload, then (only when the CRC rejects it) retries with up to
 * two single-bit flips among the eight weakest payload bits. CRC-32 plus the
 * 16-bit magic keep the false-positive probability negligible while recovering
 * marginal images that a hard bit decision would lose.
 */
function decodePayloadWithRepair(
  decoded: DecodedBits,
): { payload: HydraShieldPayload; flips: number } | null {
  const direct = decodeHydraShieldPayload(bitsToBytes(decoded.bits));
  if (direct) return { payload: direct, flips: 0 };

  const candidates: number[] = [];
  for (let j = MAGIC_BITS.length; j < PAYLOAD_BITS; j++) candidates.push(j);
  candidates.sort((a, b) => decoded.margins[a]! - decoded.margins[b]!);
  const weakest = candidates.slice(0, MAX_REPAIR_BITS);

  const attempt = (indices: number[]): HydraShieldPayload | null => {
    const repaired = new Uint8Array(decoded.bits);
    for (const index of indices) repaired[index] ^= 1;
    return decodeHydraShieldPayload(bitsToBytes(repaired));
  };

  if (MAX_REPAIR_FLIPS >= 1) {
    for (const index of weakest) {
      const payload = attempt([index]);
      if (payload) return { payload, flips: 1 };
    }
  }
  if (MAX_REPAIR_FLIPS >= 2) {
    for (let a = 0; a < weakest.length; a++) {
      for (let b = a + 1; b < weakest.length; b++) {
        const payload = attempt([weakest[a]!, weakest[b]!]);
        if (payload) return { payload, flips: 2 };
      }
    }
  }
  return null;
}

function decodeFullAt(
  raster: CanonicalRaster,
  candidate: OffsetCandidate,
): HydraShieldExtractResult | null {
  const collection = collectScores(raster, candidate);
  for (let stepIndex = 0; stepIndex < QIM_STEPS.length; stepIndex++) {
    for (const aggregate of [false, true]) {
      const options = { stepIndex, aggregate };
      for (let rotation = 0; rotation < PAYLOAD_BITS; rotation++) {
        if (!hasMagic(collection, rotation, options)) continue;
        const decoded = decodeBits(collection, rotation, options);
        if (!decoded) continue;
        const result = decodePayloadWithRepair(decoded);
        if (!result) continue;
        // A repaired bit set is still CRC-valid, but report lower confidence.
        const confidence = Math.max(0, Math.min(1, decoded.confidence * (1 - 0.1 * result.flips)));
        return {
          version: result.payload.version,
          key: result.payload.key,
          confidence,
          offset: { x: candidate.x, y: candidate.y },
          blocksUsed: collection.blocksUsed,
        };
      }
    }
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

  const strength: HydraShieldStrength = options.strength ?? 'standard';
  const step = strength === 'enhanced' ? ENHANCED_QIM_STEP : QIM_STEP;
  const maxAttempts = strength === 'enhanced' ? ENHANCED_ATTEMPTS : STANDARD_ATTEMPTS;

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
      const pairs =
        strength === 'enhanced' ? COEFF_PAIRS : [COEFF_PAIRS[slot % COEFF_PAIRS.length]!];
      const result = embedBit(out, bx, by, bits[slot]!, pairs, step, maxAttempts);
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
