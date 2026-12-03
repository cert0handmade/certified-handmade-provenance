import { unzipSync } from 'fflate';

export const MAX_ZIP_BYTES = 200 * 1024 * 1024;
export const MAX_ZIP_ENTRIES = 1000;
export const MAX_ZIP_ENTRY_BYTES = 50 * 1024 * 1024;
export const MAX_ZIP_TOTAL_BYTES = 250 * 1024 * 1024;

const IMAGE_EXTENSIONS = /\.(png|jpe?g|webp)$/i;

export interface ExtractedZipImage {
  fileName: string;
  bytes: Uint8Array;
}

function assertSafeEntryName(name: string): void {
  if (name.length === 0 || name.length > 512) throw new Error('ZIP entry has an invalid name');
  if (name.includes('\0') || name.includes('\\')) throw new Error('ZIP entry name contains invalid characters');
  if (name.startsWith('/') || /^[A-Za-z]:/.test(name)) throw new Error('ZIP entry uses an absolute path');
  if (name.split('/').some((segment) => segment === '..')) {
    throw new Error('ZIP entry attempts path traversal');
  }
}

/**
 * Strict ZIP image extraction with declared-size checks *before* decompression
 * and actual-size checks afterwards. Unsupported entries are skipped by name,
 * never extracted.
 */
export function extractImagesFromZip(bytes: Uint8Array): ExtractedZipImage[] {
  if (bytes.byteLength === 0) throw new Error('ZIP file is empty');
  if (bytes.byteLength > MAX_ZIP_BYTES) throw new Error('ZIP file exceeds the 200 MB limit');

  let entryCount = 0;
  let declaredTotal = 0;
  let actualTotal = 0;
  const out: ExtractedZipImage[] = [];

  const files = unzipSync(bytes, {
    filter: (file) => {
      if (file.name.endsWith('/')) return false;
      assertSafeEntryName(file.name);
      if (!IMAGE_EXTENSIONS.test(file.name)) return false;
      entryCount++;
      if (entryCount > MAX_ZIP_ENTRIES) throw new Error('ZIP contains too many image entries');
      const declared = file.originalSize ?? file.size;
      if (declared > MAX_ZIP_ENTRY_BYTES) {
        throw new Error(`ZIP entry exceeds 50 MB: ${file.name}`);
      }
      declaredTotal += declared;
      if (declaredTotal > MAX_ZIP_TOTAL_BYTES) {
        throw new Error('ZIP declared uncompressed size exceeds 250 MB');
      }
      return true;
    },
  });

  for (const [name, data] of Object.entries(files)) {
    const declared = data.byteLength;
    if (declared > MAX_ZIP_ENTRY_BYTES) throw new Error(`ZIP entry exceeds 50 MB: ${name}`);
    actualTotal += declared;
    if (actualTotal > MAX_ZIP_TOTAL_BYTES) {
      throw new Error('ZIP uncompressed size exceeds 250 MB');
    }
    out.push({ fileName: name, bytes: data });
  }
  return out;
}

export function isSupportedImageName(name: string): boolean {
  return IMAGE_EXTENSIONS.test(name);
}
