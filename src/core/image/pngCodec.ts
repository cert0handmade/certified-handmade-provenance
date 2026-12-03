import { Unzlib } from 'fflate';
import { decode as decodePng, encode as encodePng, hasPngSignature } from 'fast-png';
import { MAX_IMAGE_DIMENSION, MAX_OUTPUT_DIMENSION } from '../manifest/types';
import type { ArtworkRegion } from '../manifest/types';
import {
  RESOURCE_BUDGET,
  ResourceBudgetError,
  assertRasterBudget,
  type ScannerResourceBudget,
} from '../scanner/resourceBudget';

export const MAX_FILE_BYTES = RESOURCE_BUDGET.imageMaxFileBytes; // 50 MB
export const MAX_TOTAL_PIXELS = RESOURCE_BUDGET.imageMaxPixels; // 32 MP (~134 MB RGBA8)

const PNG_CHANNELS: Record<number, number> = {
  0: 1, // greyscale
  2: 3, // truecolour
  3: 1, // indexed
  4: 2, // greyscale + alpha
  6: 4, // truecolour + alpha
};

// Adam7 pass geometry: [xStart, yStart, xStep, yStep].
const ADAM7_PASSES: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
];

interface PngChunk {
  type: string;
  data: Uint8Array;
}

interface ParsedPng {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  interlace: number;
  chunks: PngChunk[];
  idat: Uint8Array[];
  /** Exact number of filtered scanline bytes the zlib stream must produce. */
  expectedFilteredBytes: number;
}

function u16be(bytes: Uint8Array, offset: number): number {
  return (bytes[offset]! << 8) | bytes[offset + 1]!;
}

function u32be(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
    0
  );
}

function pngStructureError(message: string): never {
  throw new ResourceBudgetError('png-structure', message);
}

function filteredScanlineBytes(
  width: number,
  height: number,
  bitDepth: number,
  colorType: number,
  interlace: number,
): number {
  const channels = PNG_CHANNELS[colorType];
  if (!channels) pngStructureError(`Malformed PNG: unsupported colour type ${colorType}`);
  const bitsPerPixel = channels * bitDepth;
  if (interlace === 0) {
    return (Math.ceil((width * bitsPerPixel) / 8) + 1) * height;
  }
  if (interlace === 1) {
    let total = 0;
    for (const [xStart, yStart, xStep, yStep] of ADAM7_PASSES) {
      const passWidth = width > xStart ? Math.ceil((width - xStart) / xStep) : 0;
      const passHeight = height > yStart ? Math.ceil((height - yStart) / yStep) : 0;
      if (passWidth > 0 && passHeight > 0) {
        total += (Math.ceil((passWidth * bitsPerPixel) / 8) + 1) * passHeight;
      }
    }
    return total;
  }
  pngStructureError(`Malformed PNG: unsupported interlace method ${interlace}`);
}

/**
 * Walks the PNG chunk table with strict bounds checks. Chunk lengths are
 * compared against the remaining file size *before* slicing, and the total
 * ancillary text is capped so a hostile tEXt/iTXt blob cannot be mapped into a
 * multi-megabyte JavaScript string by fast-png.
 */
function parsePngStructure(
  bytes: Uint8Array,
  budget: ScannerResourceBudget,
): ParsedPng {
  if (!hasPngSignature(bytes)) pngStructureError('Invalid PNG signature');
  if (bytes.length < 8 + 25 + 12) pngStructureError('Truncated PNG file');

  let offset = 8;
  let chunkCount = 0;
  let header: PngHeaderInfo | null = null;
  let interlace = 0;
  let sawIend = false;
  let textBytes = 0;
  const chunks: PngChunk[] = [];
  const idat: Uint8Array[] = [];

  while (offset < bytes.length) {
    if (offset + 8 > bytes.length) pngStructureError('Truncated PNG chunk header');
    const length = u32be(bytes, offset);
    const type = String.fromCharCode(
      bytes[offset + 4]!,
      bytes[offset + 5]!,
      bytes[offset + 6]!,
      bytes[offset + 7]!,
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    // Every chunk carries a 4-byte CRC after its payload.
    if (dataEnd + 4 > bytes.length) {
      pngStructureError(`Truncated PNG chunk ${type}`);
    }
    if (++chunkCount > budget.pngMaxChunks) {
      throw new ResourceBudgetError(
        'png-structure',
        `PNG contains more than ${budget.pngMaxChunks} chunks`,
      );
    }
    const data = bytes.subarray(dataStart, dataEnd);

    if (!header && type !== 'IHDR') {
      pngStructureError('Malformed PNG: first chunk must be IHDR');
    }
    switch (type) {
      case 'IHDR': {
        if (header) pngStructureError('Malformed PNG: duplicate IHDR chunk');
        if (length !== 13) pngStructureError('Malformed PNG: invalid IHDR length');
        header = inspectPngHeader(bytes);
        interlace = data[12]!;
        break;
      }
      case 'IDAT':
        idat.push(data);
        break;
      case 'IEND':
        sawIend = true;
        break;
      case 'tEXt':
      case 'zTXt':
      case 'iTXt':
        textBytes += length;
        if (textBytes > budget.pngMaxTextBytes) {
          throw new ResourceBudgetError(
            'png-structure',
            `PNG metadata exceeds the ${budget.pngMaxTextBytes} byte text budget`,
          );
        }
        break;
      default:
        break;
    }

    chunks.push({ type, data });
    offset = dataEnd + 4;
    if (type === 'IEND') break;
  }

  if (!header) pngStructureError('Malformed PNG: missing IHDR chunk');
  if (!sawIend) pngStructureError('Truncated PNG: missing IEND chunk');
  if (idat.length === 0) pngStructureError('Malformed PNG: missing IDAT chunk');

  const expectedFilteredBytes = filteredScanlineBytes(
    header.width,
    header.height,
    header.bitDepth,
    header.colorType,
    interlace,
  );
  return {
    width: header.width,
    height: header.height,
    bitDepth: header.bitDepth,
    colorType: header.colorType,
    interlace,
    chunks,
    idat,
    expectedFilteredBytes,
  };
}

/**
 * Bounded pre-inflate. `fast-png` inflates IDAT with no output limit, so an
 * 8 KB PNG that declares 1x1 pixels but carries a zlib stream of 8 MB happily
 * decodes after allocating 8 MB (measured). We inflate the same stream through
 * fflate's streaming decoder, aborting as soon as it exceeds the exact number
 * of bytes the IHDR geometry requires, and reject short streams too.
 */
function assertPngInflatedWithinBudget(
  png: ParsedPng,
  budget: ScannerResourceBudget,
): void {
  const rasterBytes = png.width * png.height * 4;
  const maxFiltered = rasterBytes + MAX_OUTPUT_DIMENSION;
  if (png.expectedFilteredBytes > maxFiltered || png.expectedFilteredBytes > budget.imageMaxRasterBytes + MAX_OUTPUT_DIMENSION) {
    throw new ResourceBudgetError(
      'png-inflate',
      `PNG filtered scanline size (${png.expectedFilteredBytes}) exceeds the raster budget`,
    );
  }

  let produced = 0;
  let exceeded = false;
  const inflator = new Unzlib((chunk) => {
    produced += chunk.length;
    if (produced > png.expectedFilteredBytes) {
      exceeded = true;
      // Throwing out of the callback aborts inflate immediately; fflate keeps
      // only a 32 KB window, so at most expected + 32 KB was materialised.
      throw new ResourceBudgetError(
        'png-inflate',
        `PNG image data inflates beyond the ${png.expectedFilteredBytes} bytes declared by IHDR`,
      );
    }
  });

  try {
    for (const chunk of png.idat) inflator.push(chunk, false);
    inflator.push(new Uint8Array(0), true);
  } catch (error) {
    if (error instanceof ResourceBudgetError) throw error;
    throw new ResourceBudgetError('png-inflate', 'Malformed PNG: image data failed to inflate');
  }
  if (exceeded) {
    throw new ResourceBudgetError(
      'png-inflate',
      'PNG image data inflates beyond the IHDR geometry',
    );
  }
  if (produced !== png.expectedFilteredBytes) {
    throw new ResourceBudgetError(
      'png-inflate',
      `PNG image data is truncated (${produced} of ${png.expectedFilteredBytes} bytes)`,
    );
  }
}

function withDeadline<T>(promise: Promise<T>, deadlineMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new ResourceBudgetError('deadline', `${label} exceeded the ${deadlineMs} ms decode deadline`));
    }, deadlineMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}


export interface CanonicalRaster {
  width: number;
  height: number;
  data: Uint8Array; // Un-premultiplied RGBA8, length = width * height * 4
}

export interface PngHeaderInfo {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
}

function getImageDataFromBitmap(
  bitmap: ImageBitmap,
  width: number,
  height: number,
): Uint8Array {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Failed to create 2D OffscreenCanvas context');
    }
    ctx.drawImage(bitmap, 0, 0);
    const imgData = ctx.getImageData(0, 0, width, height);
    // View, not copy: ImageData is discarded immediately and a second
    // width*height*4 copy is what pushes mobile devices into OOM.
    return new Uint8Array(imgData.data.buffer, imgData.data.byteOffset, imgData.data.byteLength);
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Failed to create 2D canvas context');
    }
    ctx.drawImage(bitmap, 0, 0);
    const imgData = ctx.getImageData(0, 0, width, height);
    return new Uint8Array(imgData.data.buffer, imgData.data.byteOffset, imgData.data.byteLength);
  }
  throw new Error('No 2D canvas context available to decode image');
}

export interface EncodedImageDimensions {
  format: 'jpeg' | 'webp';
  width: number;
  height: number;
}

function readU16le(bytes: Uint8Array, offset: number): number {
  return bytes[offset]! | (bytes[offset + 1]! << 8);
}

function readU32le(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset]! |
      (bytes[offset + 1]! << 8) |
      (bytes[offset + 2]! << 16) |
      (bytes[offset + 3]! << 24)) >>>
    0
  );
}

/**
 * Reads JPEG SOF dimensions without decoding pixels. This lets every decode
 * path reject an oversized decompression bomb *before* allocating the RGBA
 * frame buffer ("SOF before pixels").
 */
export function readJpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  let segments = 0;
  while (offset + 4 <= bytes.length && ++segments <= 4096) {
    if (bytes[offset] !== 0xff) {
      offset++;
      continue;
    }
    const marker = bytes[offset + 1]!;
    if (marker === 0xff) {
      offset++;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null;
    const segmentLength = u16be(bytes, offset + 2);
    if (segmentLength < 2 || offset + 2 + segmentLength > bytes.length) return null;
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      if (segmentLength < 7 || offset + 9 > bytes.length) return null;
      const height = u16be(bytes, offset + 5);
      const width = u16be(bytes, offset + 7);
      return { width, height };
    }
    offset += 2 + segmentLength;
  }
  return null;
}

/** Reads WebP canvas dimensions from VP8X / VP8 / VP8L headers. */
export function readWebpDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (
    bytes.length < 30 ||
    String.fromCharCode(bytes[0]!, bytes[1]!, bytes[2]!, bytes[3]!) !== 'RIFF' ||
    String.fromCharCode(bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!) !== 'WEBP'
  ) {
    return null;
  }
  let offset = 12;
  let chunks = 0;
  while (offset + 8 <= bytes.length && ++chunks <= 64) {
    const fourcc = String.fromCharCode(
      bytes[offset]!,
      bytes[offset + 1]!,
      bytes[offset + 2]!,
      bytes[offset + 3]!,
    );
    const size = readU32le(bytes, offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    if (dataEnd > bytes.length) return null;
    if (fourcc === 'VP8X') {
      if (size < 10) return null;
      const width = 1 + (bytes[dataStart + 4]! | (bytes[dataStart + 5]! << 8) | (bytes[dataStart + 6]! << 16));
      const height = 1 + (bytes[dataStart + 7]! | (bytes[dataStart + 8]! << 8) | (bytes[dataStart + 9]! << 16));
      return { width, height };
    }
    if (fourcc === 'VP8 ') {
      if (size < 10 || bytes[dataStart + 3] !== 0x9d || bytes[dataStart + 4] !== 0x01 || bytes[dataStart + 5] !== 0x2a) {
        return null;
      }
      const width = readU16le(bytes, dataStart + 6) & 0x3fff;
      const height = readU16le(bytes, dataStart + 8) & 0x3fff;
      return { width, height };
    }
    if (fourcc === 'VP8L') {
      if (size < 5 || bytes[dataStart] !== 0x2f) return null;
      const bits = readU32le(bytes, dataStart + 1);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    offset = dataEnd + (size & 1); // RIFF chunks are even-padded
  }
  return null;
}

/** Best-effort dimensions for formats the browser decodes natively. */
export function readEncodedImageDimensions(bytes: Uint8Array): EncodedImageDimensions | null {
  const jpeg = readJpegDimensions(bytes);
  if (jpeg) return { format: 'jpeg', ...jpeg };
  const webp = readWebpDimensions(bytes);
  if (webp) return { format: 'webp', ...webp };
  return null;
}

export function inspectPngHeader(bytes: Uint8Array): PngHeaderInfo {
  if (!hasPngSignature(bytes)) {
    throw new Error('Invalid PNG signature');
  }
  if (bytes.length < 33) {
    throw new Error('Truncated PNG file');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ihdrLength = view.getUint32(8, false);
  const chunkType = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (chunkType !== 'IHDR' || ihdrLength !== 13) {
    throw new Error('Malformed PNG: missing or invalid IHDR chunk');
  }
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  const bitDepth = bytes[24];
  const colorType = bytes[25];

  if (width < 1 || height < 1) {
    throw new Error('PNG dimensions must be positive');
  }
  if (width > MAX_OUTPUT_DIMENSION || height > MAX_OUTPUT_DIMENSION) {
    throw new Error(
      `PNG dimensions (${width}x${height}) exceed safety limit (${MAX_OUTPUT_DIMENSION}px)`,
    );
  }
  if (width * height > MAX_TOTAL_PIXELS) {
    throw new Error(`PNG pixel count (${width * height}) exceeds safety limit (${MAX_TOTAL_PIXELS})`);
  }
  return { width, height, bitDepth, colorType };
}

function normalizeSampleTo8Bit(sample: number, depth: number): number {
  if (depth === 8) return sample & 0xff;
  if (depth === 16) return (sample >> 8) & 0xff;
  const maxVal = (1 << depth) - 1;
  return Math.round((sample / maxVal) * 255);
}

export function decodePngToCanonicalRgba8(
  bytes: Uint8Array,
  budget: ScannerResourceBudget = RESOURCE_BUDGET,
): CanonicalRaster {
  const maxBytes = Math.min(MAX_FILE_BYTES, budget.imageMaxFileBytes);
  if (bytes.byteLength > maxBytes) {
    throw new ResourceBudgetError(
      'image-bytes',
      `File size exceeds maximum allowed ${maxBytes} bytes`,
    );
  }
  inspectPngHeader(bytes);
  const png = parsePngStructure(bytes, budget);
  assertPngInflatedWithinBudget(png, budget);
  assertRasterBudget(png.width, png.height, budget);

  const decoded = decodePng(bytes, { checkCrc: true });
  const { width, height, data, depth, channels, palette, transparency } = decoded;

  if (width < 1 || height < 1 || width > MAX_OUTPUT_DIMENSION || height > MAX_OUTPUT_DIMENSION) {
    throw new Error('Decoded PNG dimensions out of allowed bounds');
  }

  const pixelCount = width * height;
  const rgba = new Uint8Array(pixelCount * 4);

  if (palette && palette.length > 0) {
    for (let i = 0; i < pixelCount; i++) {
      const idx = data[i];
      const entry = palette[idx];
      const out = i * 4;
      if (!entry) {
        rgba[out] = 0;
        rgba[out + 1] = 0;
        rgba[out + 2] = 0;
        rgba[out + 3] = 255;
        continue;
      }
      rgba[out] = entry[0] ?? 0;
      rgba[out + 1] = entry[1] ?? 0;
      rgba[out + 2] = entry[2] ?? 0;
      if (entry.length >= 4) {
        rgba[out + 3] = entry[3];
      } else if (transparency && idx < transparency.length) {
        rgba[out + 3] = transparency[idx] & 0xff;
      } else {
        rgba[out + 3] = 255;
      }
    }
    return { width, height, data: rgba };
  }

  if (channels === 4 && depth === 8 && data instanceof Uint8Array) {
    rgba.set(data);
    return { width, height, data: rgba };
  }

  if (channels === 4) {
    for (let i = 0; i < pixelCount; i++) {
      const src = i * 4;
      const dst = i * 4;
      rgba[dst] = normalizeSampleTo8Bit(data[src], depth);
      rgba[dst + 1] = normalizeSampleTo8Bit(data[src + 1], depth);
      rgba[dst + 2] = normalizeSampleTo8Bit(data[src + 2], depth);
      rgba[dst + 3] = normalizeSampleTo8Bit(data[src + 3], depth);
    }
    return { width, height, data: rgba };
  }

  if (channels === 3) {
    const trnsR = transparency && transparency.length >= 3 ? transparency[0] : -1;
    const trnsG = transparency && transparency.length >= 3 ? transparency[1] : -1;
    const trnsB = transparency && transparency.length >= 3 ? transparency[2] : -1;

    for (let i = 0; i < pixelCount; i++) {
      const src = i * 3;
      const dst = i * 4;
      const rRaw = data[src];
      const gRaw = data[src + 1];
      const bRaw = data[src + 2];
      rgba[dst] = normalizeSampleTo8Bit(rRaw, depth);
      rgba[dst + 1] = normalizeSampleTo8Bit(gRaw, depth);
      rgba[dst + 2] = normalizeSampleTo8Bit(bRaw, depth);
      rgba[dst + 3] = rRaw === trnsR && gRaw === trnsG && bRaw === trnsB ? 0 : 255;
    }
    return { width, height, data: rgba };
  }

  if (channels === 2) {
    for (let i = 0; i < pixelCount; i++) {
      const src = i * 2;
      const dst = i * 4;
      const g = normalizeSampleTo8Bit(data[src], depth);
      rgba[dst] = g;
      rgba[dst + 1] = g;
      rgba[dst + 2] = g;
      rgba[dst + 3] = normalizeSampleTo8Bit(data[src + 1], depth);
    }
    return { width, height, data: rgba };
  }

  if (channels === 1) {
    const trnsGray = transparency && transparency.length >= 1 ? transparency[0] : -1;
    for (let i = 0; i < pixelCount; i++) {
      const gRaw = data[i];
      const g = normalizeSampleTo8Bit(gRaw, depth);
      const dst = i * 4;
      rgba[dst] = g;
      rgba[dst + 1] = g;
      rgba[dst + 2] = g;
      rgba[dst + 3] = gRaw === trnsGray ? 0 : 255;
    }
    return { width, height, data: rgba };
  }

  throw new Error(`Unsupported PNG channel count: ${channels}`);
}

export function encodeCanonicalRgba8ToPng(
  raster: CanonicalRaster,
  textMetadata?: Record<string, string>,
): Uint8Array {
  if (raster.data.length !== raster.width * raster.height * 4) {
    throw new Error('RGBA8 buffer length does not match dimensions');
  }
  return encodePng({
    width: raster.width,
    height: raster.height,
    data: raster.data,
    depth: 8,
    channels: 4,
    text: textMetadata,
  });
}

export function extractRegionFromRaster(
  raster: CanonicalRaster,
  region: ArtworkRegion,
): CanonicalRaster {
  const [rx, ry, rw, rh] = region;
  if (rx < 0 || ry < 0 || rw < 1 || rh < 1) {
    throw new Error('Invalid region dimensions');
  }
  if (rx + rw > raster.width || ry + rh > raster.height) {
    throw new Error(
      `Region [${rx}, ${ry}, ${rw}, ${rh}] exceeds image bounds (${raster.width}x${raster.height})`,
    );
  }
  if (rx === 0 && ry === 0 && rw === raster.width && rh === raster.height) {
    return {
      width: rw,
      height: rh,
      data: new Uint8Array(raster.data),
    };
  }
  const out = new Uint8Array(rw * rh * 4);
  const srcStride = raster.width * 4;
  const dstStride = rw * 4;
  for (let row = 0; row < rh; row++) {
    const srcOffset = (ry + row) * srcStride + rx * 4;
    const dstOffset = row * dstStride;
    out.set(raster.data.subarray(srcOffset, srcOffset + dstStride), dstOffset);
  }
  return { width: rw, height: rh, data: out };
}

export async function readImageBytes(
  fileOrBytes: Blob | Uint8Array,
  budget: ScannerResourceBudget = RESOURCE_BUDGET,
): Promise<Uint8Array> {
  const length = fileOrBytes instanceof Uint8Array ? fileOrBytes.byteLength : fileOrBytes.size;
  if (length === 0) throw new Error('Empty image file');
  const maxBytes = Math.min(MAX_FILE_BYTES, budget.imageMaxFileBytes);
  if (length > maxBytes) {
    throw new ResourceBudgetError(
      'image-bytes',
      `File exceeds ${Math.round(maxBytes / (1024 * 1024))} MB safety limit`,
    );
  }
  return fileOrBytes instanceof Uint8Array ? fileOrBytes : new Uint8Array(await fileOrBytes.arrayBuffer());
}

export async function decodeImageFileToCanonicalRgba8(
  fileOrBytes: File | Blob | Uint8Array,
  budget: ScannerResourceBudget = RESOURCE_BUDGET,
): Promise<{ raster: CanonicalRaster; sourceFormat: 'png' | 'browser-raster' }> {
  const bytes = await readImageBytes(fileOrBytes, budget);

  if (hasPngSignature(bytes)) {
    return {
      raster: decodePngToCanonicalRgba8(bytes, budget),
      sourceFormat: 'png',
    };
  }

  // Reject oversized JPEG/WebP *before* the native decoder allocates its
  // frame buffer. Unknown formats fall through to the decoder and are checked
  // again afterwards.
  const declared = readEncodedImageDimensions(bytes);
  if (declared) {
    if (declared.width < 1 || declared.height < 1) {
      throw new Error('Image dimensions must be positive');
    }
    if (declared.width > MAX_IMAGE_DIMENSION || declared.height > MAX_IMAGE_DIMENSION) {
      throw new ResourceBudgetError(
        'image-pixels',
        `Image dimensions (${declared.width}x${declared.height}) exceed safety limits`,
      );
    }
    assertRasterBudget(declared.width, declared.height, budget);
  }

  // Fallback for JPEG, WebP, etc. using browser image decoder (works in Workers via OffscreenCanvas)
  const blob =
    fileOrBytes instanceof Uint8Array
      ? // Cast avoids a second copy of up to 50 MB; Blob copies the view bytes.
        new Blob([bytes as unknown as BlobPart])
      : fileOrBytes;
  let bitmap: ImageBitmap | null = null;
  try {
    if (typeof createImageBitmap === 'function') {
      bitmap = await withDeadline(
        createImageBitmap(blob, {
          imageOrientation: 'from-image',
          premultiplyAlpha: 'none',
          colorSpaceConversion: 'none',
        }),
        budget.workerPerItemDeadlineMs,
        'Image decode',
      );
      const width = bitmap.width;
      const height = bitmap.height;
      if (
        width < 1 ||
        height < 1 ||
        width > MAX_IMAGE_DIMENSION ||
        height > MAX_IMAGE_DIMENSION ||
        width * height > MAX_TOTAL_PIXELS
      ) {
        throw new ResourceBudgetError(
          'image-pixels',
          `Image dimensions (${width}x${height}) exceed safety limits`,
        );
      }
      assertRasterBudget(width, height, budget);
      return {
        raster: { width, height, data: getImageDataFromBitmap(bitmap, width, height) },
        sourceFormat: 'browser-raster',
      };
    }
  } finally {
    bitmap?.close();
  }

  if (typeof document === 'undefined') {
    throw new Error('Image decoder unavailable in this worker/runtime environment');
  }

  // Legacy HTMLImageElement fallback (main thread only)
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unsupported or corrupted image file'));
      el.src = url;
    });
    const width = img.naturalWidth;
    const height = img.naturalHeight;
    if (
      width < 1 ||
      height < 1 ||
      width > MAX_IMAGE_DIMENSION ||
      height > MAX_IMAGE_DIMENSION ||
      width * height > MAX_TOTAL_PIXELS
    ) {
      throw new ResourceBudgetError(
        'image-pixels',
        `Image dimensions (${width}x${height}) exceed safety limits`,
      );
    }
    assertRasterBudget(width, height, budget);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Failed to create 2D canvas context');
    }
    ctx.drawImage(img, 0, 0);
    const imgData = ctx.getImageData(0, 0, width, height);
    return {
      raster: {
        width,
        height,
        data: new Uint8Array(imgData.data.buffer, imgData.data.byteOffset, imgData.data.byteLength),
      },
      sourceFormat: 'browser-raster',
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function isPngBytes(bytes: Uint8Array): boolean {
  return hasPngSignature(bytes);
}

export function assertArtworkInputBounds(raster: CanonicalRaster): void {
  if (
    raster.width < 1 ||
    raster.height < 1 ||
    raster.width > MAX_IMAGE_DIMENSION ||
    raster.height > MAX_IMAGE_DIMENSION
  ) {
    throw new Error(`Artwork dimensions must be between 1 and ${MAX_IMAGE_DIMENSION}px`);
  }
  if (raster.width * raster.height > MAX_TOTAL_PIXELS) {
    throw new Error('Artwork pixel count exceeds maximum allowed');
  }
}
