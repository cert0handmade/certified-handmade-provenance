import jpeg from 'jpeg-js';
import { decodePngToCanonicalRgba8, isPngBytes } from '../image/pngCodec';
import type { CanonicalRaster } from '../image/pngCodec';

const MAX_JPEG_BYTES = 50 * 1024 * 1024;
const MAX_PIXELS = 33_554_432;

function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/**
 * Node-only raster decoder for the local scanner CLI. The browser uses its own
 * decoder; this path handles PNG and baseline/progressive JPEG without a native
 * dependency. WebP is intentionally rejected with a clear message.
 */
export async function decodeRasterNode(
  bytes: Uint8Array,
  fileName: string,
): Promise<{ raster: CanonicalRaster; sourceFormat: string }> {
  if (isPngBytes(bytes)) {
    return { raster: decodePngToCanonicalRgba8(bytes), sourceFormat: 'png' };
  }
  if (isJpeg(bytes)) {
    if (bytes.byteLength > MAX_JPEG_BYTES) throw new Error('JPEG exceeds the 50 MB limit');
    const decoded = jpeg.decode(bytes, {
      useTArray: true,
      formatAsRGBA: true,
      maxMemoryUsageInMB: 256,
    });
    if (
      decoded.width < 1 ||
      decoded.height < 1 ||
      decoded.width * decoded.height > MAX_PIXELS
    ) {
      throw new Error(`JPEG dimensions (${decoded.width}x${decoded.height}) exceed safety limits`);
    }
    return {
      raster: { width: decoded.width, height: decoded.height, data: new Uint8Array(decoded.data) },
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
