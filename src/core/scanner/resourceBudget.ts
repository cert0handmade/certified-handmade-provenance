/**
 * Single source of truth for scanner resource limits (invariant I6).
 *
 * Every scanner path — browser page, worker bridge, ZIP importer, Node CLI,
 * PNG codec, JPEG codec — reads its limits from this module so a hostile file
 * cannot pick the weakest path. The numbers are deliberately conservative for
 * mobile Safari, where a single tab commonly has ~1 GB of address space and
 * canvas/ImageData copies multiply the cost of one decoded image:
 *
 *  - One 32 MP RGBA8 raster is 128 MB. Decoding it through `createImageBitmap`
 *    plus canvas/ImageData historically peaks at 3-4x that, so a batch must
 *    only ever decode one image at a time (worker limiter below).
 *  - A ZIP entry is decompressed into memory *in addition* to the archive
 *    buffer. 64 MiB compressed + 96 MiB decompressed keeps the transient peak
 *    below ~200 MB before the raster decoder runs.
 *  - Deflate cannot expand faster than 1032:1 (258-byte matches encoded with
 *    roughly two bits). Any entry whose declared uncompressed size exceeds
 *    compressedSize * 1032 is a lie and is rejected *before* fflate allocates
 *    the declared buffer.
 *  - Structured cloning an entire batch into the worker duplicates every byte;
 *    the bridge now dispatches one image at a time and caps the queued batch.
 *  - Manifests are parsed as JSON text, so their byte limit is checked before
 *    reading (CLI) or before `File.text()` (browser).
 */

export type ResourceBudgetCode =
  | 'batch-bytes'
  | 'batch-items'
  | 'archive-bytes'
  | 'archive-entries'
  | 'archive-entry-bytes'
  | 'archive-decompressed-bytes'
  | 'archive-ratio'
  | 'archive-duplicate'
  | 'archive-nested'
  | 'archive-structure'
  | 'image-bytes'
  | 'image-pixels'
  | 'image-raster-bytes'
  | 'png-structure'
  | 'png-inflate'
  | 'jpeg-memory'
  | 'manifest-bytes'
  | 'manifest-entries'
  | 'deadline';

export class ResourceBudgetError extends Error {
  readonly code: ResourceBudgetCode;

  constructor(code: ResourceBudgetCode, message: string) {
    super(message);
    this.name = 'ResourceBudgetError';
    this.code = code;
  }
}

export interface ScannerResourceBudget {
  /** Compressed bytes accepted in one browser import / CLI batch. */
  readonly batchMaxBytes: number;
  /** Images accepted in one browser import / CLI batch. */
  readonly batchMaxItems: number;
  /** Compressed size of a single ZIP archive. */
  readonly archiveMaxBytes: number;
  /** Total central-directory entries (files *and* directories). */
  readonly archiveMaxEntries: number;
  /** Declared and actual uncompressed size of one entry. */
  readonly archiveMaxEntryBytes: number;
  /** Sum of all uncompressed entry sizes in one archive. */
  readonly archiveMaxDecompressedBytes: number;
  /** Maximum possible deflate expansion ratio (LZ77 258-byte matches). */
  readonly archiveMaxDeflateRatio: number;
  /** Nested archives are rejected rather than silently skipped. */
  readonly archiveMaxNestedDepth: number;
  /** Largest image file read into memory (matches MAX_FILE_BYTES). */
  readonly imageMaxFileBytes: number;
  /** Largest RGBA8 raster (matches MAX_TOTAL_PIXELS). */
  readonly imageMaxPixels: number;
  /** Bytes for one RGBA8 raster: width * height * 4. */
  readonly imageMaxRasterBytes: number;
  /** Chunks walked in one PNG file (bounds chunk-table attacks). */
  readonly pngMaxChunks: number;
  /** Total tEXt/iTXt/zTXt bytes mapped into strings by fast-png. */
  readonly pngMaxTextBytes: number;
  /** jpeg-js internal allocation guard, below its 512 MB default. */
  readonly jpegMaxDecodeMemoryMb: number;
  /** One local manifest file. */
  readonly manifestMaxFileBytes: number;
  /** Manifest files imported in one action. */
  readonly manifestMaxFiles: number;
  /** Manifest entries kept in memory. */
  readonly manifestMaxEntries: number;
  /** Total manifest text kept in memory. */
  readonly manifestMaxTotalBytes: number;
  /** A worker scan message may not start another concurrent scan. */
  readonly workerMaxConcurrentScans: number;
  /** Inactivity deadline for one decoded image (watchdog). */
  readonly workerPerItemDeadlineMs: number;
}

const MIB = 1024 * 1024;

export const RESOURCE_BUDGET: Readonly<ScannerResourceBudget> = Object.freeze({
  batchMaxBytes: 128 * MIB,
  batchMaxItems: 500,
  archiveMaxBytes: 64 * MIB,
  archiveMaxEntries: 1000,
  archiveMaxEntryBytes: 32 * MIB,
  archiveMaxDecompressedBytes: 96 * MIB,
  archiveMaxDeflateRatio: 1032,
  archiveMaxNestedDepth: 0,
  imageMaxFileBytes: 50 * MIB,
  imageMaxPixels: 33_554_432,
  imageMaxRasterBytes: 33_554_432 * 4,
  pngMaxChunks: 4096,
  pngMaxTextBytes: 1 * MIB,
  jpegMaxDecodeMemoryMb: 128,
  manifestMaxFileBytes: 2 * MIB,
  manifestMaxFiles: 20,
  manifestMaxEntries: 1000,
  manifestMaxTotalBytes: 8 * MIB,
  workerMaxConcurrentScans: 1,
  workerPerItemDeadlineMs: 90_000,
});

/** RGBA8 bytes required by a raster, guarding against NaN/overflow input. */
export function rasterByteLength(width: number, height: number): number {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
    throw new ResourceBudgetError('image-pixels', 'Image dimensions must be positive integers');
  }
  const bytes = width * height * 4;
  if (!Number.isSafeInteger(bytes)) {
    throw new ResourceBudgetError('image-pixels', 'Image dimensions overflow the raster budget');
  }
  return bytes;
}

/** Rejects a declared/decoded raster that cannot fit the scanner budget. */
export function assertRasterBudget(
  width: number,
  height: number,
  budget: ScannerResourceBudget = RESOURCE_BUDGET,
): void {
  if (width < 1 || height < 1) {
    throw new ResourceBudgetError('image-pixels', 'Image dimensions must be positive');
  }
  if (width * height > budget.imageMaxPixels) {
    throw new ResourceBudgetError(
      'image-pixels',
      `Image pixel count (${width * height}) exceeds the ${budget.imageMaxPixels} pixel budget`,
    );
  }
  const bytes = rasterByteLength(width, height);
  if (bytes > budget.imageMaxRasterBytes) {
    throw new ResourceBudgetError(
      'image-raster-bytes',
      `Image raster requires ${bytes} bytes, over the ${budget.imageMaxRasterBytes} byte budget`,
    );
  }
}

/** Adds `amount` to a running total, rejecting before the total exceeds `limit`. */
export function chargeBudget(
  used: number,
  amount: number,
  limit: number,
  code: ResourceBudgetCode,
  label: string,
): number {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new ResourceBudgetError(code, `${label}: invalid size`);
  }
  const next = used + amount;
  if (!Number.isSafeInteger(next) || next > limit) {
    throw new ResourceBudgetError(code, `${label} exceeds the ${limit} byte budget`);
  }
  return next;
}
