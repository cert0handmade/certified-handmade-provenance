import jpeg from 'jpeg-js';
import { MAX_IMAGE_DIMENSION } from '../manifest/types';
import {
  decodePngToCanonicalRgba8,
  isPngBytes,
  readJpegDimensions,
} from '../image/pngCodec';
import type { CanonicalRaster } from '../image/pngCodec';
import {
  RESOURCE_BUDGET,
  ResourceBudgetError,
  assertRasterBudget,
  type ScannerResourceBudget,
} from './resourceBudget';

function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/**
 * Node-only raster decoder for the local scanner CLI. The browser uses its own
 * decoder; this path handles PNG and baseline/progressive JPEG without a native
 * dependency. WebP is intentionally rejected with a clear message.
 *
 * JPEG dimensions are read from the SOF marker *before* jpeg-js allocates its
 * frame buffer, and jpeg-js is given an explicit memory ceiling derived from
 * the shared resource budget instead of its 512 MB default.
 */
export async function decodeRasterNode(
  bytes: Uint8Array,
  fileName: string,
  budget: ScannerResourceBudget = RESOURCE_BUDGET,
): Promise<{ raster: CanonicalRaster; sourceFormat: string }> {
  if (isPngBytes(bytes)) {
    return { raster: decodePngToCanonicalRgba8(bytes, budget), sourceFormat: 'png' };
  }
  if (isJpeg(bytes)) {
    if (bytes.byteLength > budget.imageMaxFileBytes) {
      throw new ResourceBudgetError(
        'image-bytes',
        `JPEG exceeds the ${Math.round(budget.imageMaxFileBytes / (1024 * 1024))} MB limit`,
      );
    }
    const declared = readJpegDimensions(bytes);
    if (declared) {
      if (declared.width > MAX_IMAGE_DIMENSION || declared.height > MAX_IMAGE_DIMENSION) {
        throw new ResourceBudgetError(
          'image-pixels',
          `JPEG dimensions (${declared.width}x${declared.height}) exceed safety limits`,
        );
      }
      // Throws before jpeg.decode allocates width*height*4 bytes.
      assertRasterBudget(declared.width, declared.height, budget);
    }
    const decoded = jpeg.decode(bytes, {
      useTArray: true,
      formatAsRGBA: true,
      maxMemoryUsageInMB: budget.jpegMaxDecodeMemoryMb,
      maxResolutionInMP: Math.max(1, Math.floor(budget.imageMaxPixels / 1_000_000)),
    });
    if (
      decoded.width < 1 ||
      decoded.height < 1 ||
      decoded.width * decoded.height > budget.imageMaxPixels
    ) {
      throw new ResourceBudgetError(
        'image-pixels',
        `JPEG dimensions (${decoded.width}x${decoded.height}) exceed safety limits`,
      );
    }
    return {
      // jpeg-js already returns a Uint8Array with useTArray; do not copy it.
      raster: { width: decoded.width, height: decoded.height, data: decoded.data },
      sourceFormat: 'jpeg',
    };
  }
  if (/\.webp$/i.test(fileName)) {
    throw new Error(
      'WebP decoding is not available in the Node CLI. Open the image in a browser scanner, or convert it to PNG/JPEG first.',
    );
  }
  throw new Error('Unsupported image format (PNG and JPEG are supported by the CLI)');
}
