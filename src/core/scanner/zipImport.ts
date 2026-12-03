import { Inflate } from 'fflate';
import {
  RESOURCE_BUDGET,
  ResourceBudgetError,
  chargeBudget,
  type ScannerResourceBudget,
} from './resourceBudget';

/**
 * Strict ZIP image extraction.
 *
 * The central directory is parsed and validated before any output buffer is
 * allocated. Each image entry is then inflated through fflate's streaming
 * `Inflate`, which lets us enforce the byte budget *as bytes arrive* instead of
 * trusting the declared uncompressed size. `unzipSync` would allocate
 * `entry.originalSize` up-front, so a 114-byte archive that merely declares
 * 32 MB per entry could force hundreds of megabytes of zero-filled allocation;
 * that API is not used here.
 *
 * The parser also rejects duplicate names, nested archives, path traversal,
 * absolute paths, encrypted entries, malformed ZIP64 records, and per-entry /
 * per-archive decompressed sizes over the shared resource budget.
 */

const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_EOCD = 0x06054b50;
const SIG_EOCD64 = 0x06064b50;
const SIG_EOCD64_LOCATOR = 0x07064b50;

const ZIP64_EXTRA_ID = 0x0001;
const ZIP64_SENTINEL_16 = 0xffff;
const ZIP64_SENTINEL_32 = 0xffffffff;

const IMAGE_EXTENSIONS = /\.(png|jpe?g|webp)$/i;
const NESTED_ARCHIVE_EXTENSIONS = /\.(zip|zipx|7z|rar|tar|gz|tgz|bz2|xz|cab|iso)$/i;

export interface ExtractedZipImage {
  fileName: string;
  bytes: Uint8Array;
}

function structureError(message: string): never {
  throw new ResourceBudgetError('archive-structure', message);
}

function readU16(bytes: Uint8Array, offset: number): number {
  if (offset < 0 || offset + 2 > bytes.length) structureError('ZIP is truncated');
  return bytes[offset]! | (bytes[offset + 1]! << 8);
}

function readU32(bytes: Uint8Array, offset: number): number {
  if (offset < 0 || offset + 4 > bytes.length) structureError('ZIP is truncated');
  return (
    (bytes[offset]! |
      (bytes[offset + 1]! << 8) |
      (bytes[offset + 2]! << 16) |
      (bytes[offset + 3]! << 24)) >>>
    0
  );
}

function readU64(bytes: Uint8Array, offset: number): number {
  const low = readU32(bytes, offset);
  const high = readU32(bytes, offset + 4);
  if (high > 0x1fffff) structureError('ZIP64 size field is out of range');
  return low + high * 0x1_0000_0000;
}

function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    if (character.charCodeAt(0) < 0x20) return true;
  }
  return false;
}

function assertSafeEntryName(name: string): void {
  if (name.length === 0 || name.length > 512) {
    throw new ResourceBudgetError('archive-structure', 'ZIP entry has an invalid name');
  }
  if (name.includes('\0') || name.includes('\\') || hasControlCharacter(name)) {
    throw new ResourceBudgetError(
      'archive-structure',
      'ZIP entry name contains invalid characters',
    );
  }
  if (name.startsWith('/') || /^[A-Za-z]:/.test(name)) {
    throw new ResourceBudgetError('archive-structure', 'ZIP entry uses an absolute path');
  }
  if (name.split('/').some((segment) => segment === '..')) {
    throw new ResourceBudgetError('archive-structure', 'ZIP entry attempts path traversal');
  }
}

function decodeEntryName(raw: Uint8Array, utf8: boolean): string {
  try {
    return new TextDecoder(utf8 ? 'utf-8' : 'latin1').decode(raw);
  } catch {
    structureError('ZIP entry name is not valid text');
  }
}

interface CentralEntry {
  nameBytes: Uint8Array;
  name: string;
  flags: number;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  /** Offset of the first compressed payload byte in the archive. */
  dataStart: number;
  isDirectory: boolean;
}

interface Zip64Sizes {
  uncompressedSize?: number;
  compressedSize?: number;
  localHeaderOffset?: number;
  diskStart?: number;
}

function parseZip64Extra(
  extra: Uint8Array,
  needs: {
    uncompressedSize: boolean;
    compressedSize: boolean;
    localHeaderOffset: boolean;
    diskStart: boolean;
  },
): Zip64Sizes {
  const out: Zip64Sizes = {};
  let cursor = 0;
  while (cursor + 4 <= extra.length) {
    const id = readU16(extra, cursor);
    const size = readU16(extra, cursor + 2);
    const dataStart = cursor + 4;
    if (dataStart + size > extra.length) structureError('ZIP64 extra field is truncated');
    if (id === ZIP64_EXTRA_ID) {
      let field = dataStart;
      const fieldEnd = dataStart + size;
      const take = (): number => {
        if (field + 8 > fieldEnd) structureError('ZIP64 extra field is missing required sizes');
        const value = readU64(extra, field);
        field += 8;
        return value;
      };
      if (needs.uncompressedSize) out.uncompressedSize = take();
      if (needs.compressedSize) out.compressedSize = take();
      if (needs.localHeaderOffset) out.localHeaderOffset = take();
      if (needs.diskStart) out.diskStart = take();
    }
    cursor = dataStart + size;
  }
  return out;
}

function findEndOfCentralDirectory(bytes: Uint8Array): number {
  if (bytes.length < 22) structureError('ZIP is too small to contain an end record');
  const stop = Math.max(0, bytes.length - 22 - 0xffff);
  for (let offset = bytes.length - 22; offset >= stop; offset--) {
    if (readU32(bytes, offset) === SIG_EOCD) return offset;
  }
  structureError('ZIP end-of-central-directory record is missing');
}

interface EndRecord {
  totalEntries: number;
  centralDirectoryOffset: number;
  centralDirectorySize: number;
}

function readEndRecord(bytes: Uint8Array, budget: ScannerResourceBudget): EndRecord {
  const eocd = findEndOfCentralDirectory(bytes);
  const diskNumber = readU16(bytes, eocd + 4);
  const centralDirectoryDisk = readU16(bytes, eocd + 6);
  if (diskNumber !== 0 || centralDirectoryDisk !== 0) {
    structureError('Multi-disk ZIP archives are not supported');
  }

  let entriesOnDisk = readU16(bytes, eocd + 8);
  let totalEntries = readU16(bytes, eocd + 10);
  let centralDirectorySize = readU32(bytes, eocd + 12);
  let centralDirectoryOffset = readU32(bytes, eocd + 16);

  const needsZip64 =
    entriesOnDisk === ZIP64_SENTINEL_16 ||
    totalEntries === ZIP64_SENTINEL_16 ||
    centralDirectorySize === ZIP64_SENTINEL_32 ||
    centralDirectoryOffset === ZIP64_SENTINEL_32;

  if (needsZip64) {
    const locator = eocd - 20;
    if (locator < 0 || readU32(bytes, locator) !== SIG_EOCD64_LOCATOR) {
      structureError('ZIP64 locator is missing');
    }
    if (readU32(bytes, locator + 4) !== 0 || readU32(bytes, locator + 16) !== 1) {
      structureError('Multi-disk ZIP64 archives are not supported');
    }
    const eocd64 = readU64(bytes, locator + 8);
    if (eocd64 + 56 > bytes.length || readU32(bytes, eocd64) !== SIG_EOCD64) {
      structureError('ZIP64 end-of-central-directory record is invalid');
    }
    if (readU32(bytes, eocd64 + 16) !== 0 || readU32(bytes, eocd64 + 20) !== 0) {
      structureError('Multi-disk ZIP64 archives are not supported');
    }
    const entriesOnDisk64 = readU64(bytes, eocd64 + 24);
    const totalEntries64 = readU64(bytes, eocd64 + 32);
    const size64 = readU64(bytes, eocd64 + 40);
    const offset64 = readU64(bytes, eocd64 + 48);
    if (entriesOnDisk64 !== totalEntries64) {
      structureError('ZIP64 entry counts are inconsistent');
    }
    entriesOnDisk = entriesOnDisk64;
    totalEntries = totalEntries64;
    centralDirectorySize = size64;
    centralDirectoryOffset = offset64;
  }

  if (entriesOnDisk !== totalEntries) {
    structureError('ZIP entry counts are inconsistent');
  }
  if (totalEntries > budget.archiveMaxEntries) {
    throw new ResourceBudgetError(
      'archive-entries',
      `ZIP contains too many entries (${totalEntries} > ${budget.archiveMaxEntries})`,
    );
  }
  if (
    centralDirectoryOffset + centralDirectorySize > bytes.length ||
    centralDirectorySize > bytes.length
  ) {
    structureError('ZIP central directory is outside the archive');
  }
  return { totalEntries, centralDirectoryOffset, centralDirectorySize };
}

function readCentralEntry(
  bytes: Uint8Array,
  offset: number,
  budget: ScannerResourceBudget,
): CentralEntry {
  if (readU32(bytes, offset) !== SIG_CENTRAL) {
    structureError('ZIP central directory entry is malformed');
  }
  const flags = readU16(bytes, offset + 8);
  const method = readU16(bytes, offset + 10);
  const rawCompressedSize = readU32(bytes, offset + 20);
  const rawUncompressedSize = readU32(bytes, offset + 24);
  const nameLength = readU16(bytes, offset + 28);
  const extraLength = readU16(bytes, offset + 30);
  const commentLength = readU16(bytes, offset + 32);
  const rawDiskStart = readU16(bytes, offset + 34);
  const rawLocalHeaderOffset = readU32(bytes, offset + 42);
  const nextOffset =
    offset + 46 + nameLength + extraLength + commentLength;
  if (nextOffset > bytes.length) structureError('ZIP central directory is truncated');

  const nameBytes = bytes.subarray(offset + 46, offset + 46 + nameLength);
  const extraStart = offset + 46 + nameLength;
  const extra = bytes.subarray(extraStart, extraStart + extraLength);

  const needsZip64 =
    rawCompressedSize === ZIP64_SENTINEL_32 ||
    rawUncompressedSize === ZIP64_SENTINEL_32 ||
    rawLocalHeaderOffset === ZIP64_SENTINEL_32 ||
    rawDiskStart === ZIP64_SENTINEL_16;
  const zip64 = needsZip64
    ? parseZip64Extra(extra, {
        uncompressedSize: rawUncompressedSize === ZIP64_SENTINEL_32,
        compressedSize: rawCompressedSize === ZIP64_SENTINEL_32,
        localHeaderOffset: rawLocalHeaderOffset === ZIP64_SENTINEL_32,
        diskStart: rawDiskStart === ZIP64_SENTINEL_16,
      })
    : {};

  const uncompressedSize =
    rawUncompressedSize === ZIP64_SENTINEL_32
      ? zip64.uncompressedSize
      : rawUncompressedSize;
  const compressedSize =
    rawCompressedSize === ZIP64_SENTINEL_32 ? zip64.compressedSize : rawCompressedSize;
  const localHeaderOffset =
    rawLocalHeaderOffset === ZIP64_SENTINEL_32
      ? zip64.localHeaderOffset
      : rawLocalHeaderOffset;
  const diskStart = rawDiskStart === ZIP64_SENTINEL_16 ? zip64.diskStart : rawDiskStart;

  if (
    uncompressedSize === undefined ||
    compressedSize === undefined ||
    localHeaderOffset === undefined ||
    diskStart === undefined
  ) {
    structureError('ZIP64 entry is missing required size fields');
  }
  if (diskStart !== 0) structureError('Multi-disk ZIP entries are not supported');
  if (localHeaderOffset + 30 > bytes.length) {
    structureError('ZIP entry local header is outside the archive');
  }

  const name = decodeEntryName(nameBytes, (flags & 0x800) !== 0);
  assertSafeEntryName(name);

  // The filter never extracts a non-image entry, but validating every name
  // keeps traversal/absolute-path archives from being accepted silently.
  if (flags & 0x1 || flags & 0x40) {
    throw new ResourceBudgetError(
      'archive-structure',
      'Encrypted ZIP entries are not supported (remove the password and re-export)',
    );
  }

  const isDirectory = name.endsWith('/');
  if (!isDirectory) {
    if (NESTED_ARCHIVE_EXTENSIONS.test(name)) {
      throw new ResourceBudgetError(
        'archive-nested',
        `Nested archive is not supported: ${name}`,
      );
    }
    // Unsupported compression on a skipped (non-image) entry is harmless:
    // fflate never touches it. Image entries are validated strictly.
    if (IMAGE_EXTENSIONS.test(name)) {
      if (method !== 0 && method !== 8) {
        throw new ResourceBudgetError(
          'archive-structure',
          `ZIP entry uses unsupported compression method ${method}: ${name}`,
        );
      }
      if (method === 0 && uncompressedSize !== compressedSize) {
        structureError(`Stored ZIP entry declares mismatched sizes: ${name}`);
      }
      if (
        method === 8 &&
        uncompressedSize > 0 &&
        uncompressedSize > compressedSize * budget.archiveMaxDeflateRatio + 64
      ) {
        throw new ResourceBudgetError(
          'archive-ratio',
          `ZIP entry declares ${uncompressedSize} bytes but its deflate stream is only ${compressedSize} bytes: ${name}`,
        );
      }
    }
  }

  // Cross-check the local header so fflate cannot be pointed at another
  // entry's bytes via a mismatched central-directory offset.
  if (readU32(bytes, localHeaderOffset) !== SIG_LOCAL) {
    structureError(`ZIP entry local header is malformed: ${name}`);
  }
  const localFlags = readU16(bytes, localHeaderOffset + 6);
  const localMethod = readU16(bytes, localHeaderOffset + 8);
  const localNameLength = readU16(bytes, localHeaderOffset + 26);
  const localExtraLength = readU16(bytes, localHeaderOffset + 28);
  const localNameStart = localHeaderOffset + 30;
  if (localNameStart + localNameLength + localExtraLength > bytes.length) {
    structureError(`ZIP entry local header is truncated: ${name}`);
  }
  if (localMethod !== method) structureError(`ZIP entry compression mismatch: ${name}`);
  if ((localFlags & 0x1) !== 0) {
    structureError(`Encrypted ZIP entry local header: ${name}`);
  }
  const localName = bytes.subarray(localNameStart, localNameStart + localNameLength);
  if (
    localName.length !== nameBytes.length ||
    localName.some((value, index) => value !== nameBytes[index])
  ) {
    structureError(`ZIP entry name mismatch between local and central headers: ${name}`);
  }
  const dataStart = localNameStart + localNameLength + localExtraLength;
  if (dataStart + compressedSize > bytes.length) {
    structureError(`ZIP entry data is truncated: ${name}`);
  }

  return {
    nameBytes,
    name,
    flags,
    method,
    compressedSize,
    uncompressedSize,
    localHeaderOffset,
    dataStart,
    isDirectory,
  };
}

export interface ZipArchiveInfo {
  entries: number;
  imageEntries: number;
  declaredImageBytes: number;
}

interface ParsedArchive {
  totalEntries: number;
  entries: CentralEntry[];
}

function readZipEntries(
  bytes: Uint8Array,
  budget: ScannerResourceBudget,
): ParsedArchive {
  if (bytes.byteLength === 0) {
    throw new ResourceBudgetError('archive-structure', 'ZIP file is empty');
  }
  if (bytes.byteLength > budget.archiveMaxBytes) {
    throw new ResourceBudgetError(
      'archive-bytes',
      `ZIP archive exceeds the ${Math.round(budget.archiveMaxBytes / (1024 * 1024))} MB limit`,
    );
  }

  const end = readEndRecord(bytes, budget);
  let cursor = end.centralDirectoryOffset;
  const names = new Set<string>();
  const entries: CentralEntry[] = [];
  let declaredImageBytes = 0;

  for (let index = 0; index < end.totalEntries; index++) {
    const entry = readCentralEntry(bytes, cursor, budget);
    entries.push(entry);
    const nameLength = readU16(bytes, cursor + 28);
    const extraLength = readU16(bytes, cursor + 30);
    const commentLength = readU16(bytes, cursor + 32);
    cursor += 46 + nameLength + extraLength + commentLength;
    if (cursor > bytes.length) structureError('ZIP central directory is truncated');

    if (entry.isDirectory) continue;
    if (names.has(entry.name)) {
      throw new ResourceBudgetError(
        'archive-duplicate',
        `ZIP contains duplicate entry names: ${entry.name}`,
      );
    }
    names.add(entry.name);

    if (!IMAGE_EXTENSIONS.test(entry.name)) continue;
    if (entry.uncompressedSize > budget.archiveMaxEntryBytes) {
      throw new ResourceBudgetError(
        'archive-entry-bytes',
        `ZIP entry exceeds the ${Math.round(budget.archiveMaxEntryBytes / (1024 * 1024))} MB limit: ${entry.name}`,
      );
    }
    if (entry.compressedSize > budget.archiveMaxBytes) {
      throw new ResourceBudgetError(
        'archive-entry-bytes',
        `ZIP entry compressed size exceeds the archive size limit: ${entry.name}`,
      );
    }
    declaredImageBytes = chargeBudget(
      declaredImageBytes,
      entry.uncompressedSize,
      budget.archiveMaxDecompressedBytes,
      'archive-decompressed-bytes',
      `ZIP declared uncompressed size for ${entry.name}`,
    );
  }

  return { totalEntries: end.totalEntries, entries };
}

/**
 * Validates the complete archive before decompression. Exposed for regression
 * tests that need to prove limits are enforced without allocating payloads.
 */
export function inspectZipArchive(
  bytes: Uint8Array,
  budget: ScannerResourceBudget = RESOURCE_BUDGET,
): ZipArchiveInfo {
  const archive = readZipEntries(bytes, budget);
  let imageEntries = 0;
  let declaredImageBytes = 0;
  for (const entry of archive.entries) {
    if (entry.isDirectory || !IMAGE_EXTENSIONS.test(entry.name)) continue;
    imageEntries += 1;
    declaredImageBytes += entry.uncompressedSize;
  }
  return { entries: archive.totalEntries, imageEntries, declaredImageBytes };
}

/**
 * Inflates one entry with a hard ceiling equal to its declared size. The output
 * buffer starts small and grows only as real bytes arrive, so a lying-large
 * declaration cannot force a large up-front allocation. Producing more bytes
 * than declared aborts immediately; producing fewer is reported as a
 * malformed archive instead of silently returning truncated image data.
 */
function inflateEntry(
  entry: CentralEntry,
  bytes: Uint8Array,
  budget: ScannerResourceBudget,
): Uint8Array {
  if (entry.compressedSize > budget.archiveMaxBytes) {
    throw new ResourceBudgetError(
      'archive-entry-bytes',
      `ZIP entry compressed size exceeds the archive size limit: ${entry.name}`,
    );
  }
  if (entry.uncompressedSize > budget.archiveMaxEntryBytes) {
    throw new ResourceBudgetError(
      'archive-entry-bytes',
      `ZIP entry exceeds the ${Math.round(budget.archiveMaxEntryBytes / (1024 * 1024))} MB limit: ${entry.name}`,
    );
  }
  const compressed = bytes.subarray(entry.dataStart, entry.dataStart + entry.compressedSize);
  if (entry.method === 0) {
    if (compressed.byteLength !== entry.uncompressedSize) {
      structureError(`Stored ZIP entry has mismatched sizes: ${entry.name}`);
    }
    // Copy so the returned image does not retain the whole archive buffer.
    return new Uint8Array(compressed);
  }

  let output = new Uint8Array(Math.min(entry.uncompressedSize, 64 * 1024));
  let produced = 0;
  const inflator = new Inflate((chunk) => {
    const end = produced + chunk.length;
    if (end > entry.uncompressedSize) {
      throw new ResourceBudgetError(
        'archive-entry-bytes',
        `ZIP entry produces more bytes than its declared ${entry.uncompressedSize}: ${entry.name}`,
      );
    }
    if (end > output.length) {
      const capacity = Math.min(
        entry.uncompressedSize,
        Math.max(output.length * 2, end),
      );
      const grown = new Uint8Array(capacity);
      grown.set(output.subarray(0, produced));
      output = grown;
    }
    output.set(chunk, produced);
    produced = end;
  });

  try {
    inflator.push(compressed, true);
  } catch (error) {
    if (error instanceof ResourceBudgetError) throw error;
    structureError(`ZIP entry could not be inflated: ${entry.name}`);
  }
  if (produced !== entry.uncompressedSize) {
    structureError(
      `ZIP entry size mismatch (${produced} of ${entry.uncompressedSize} bytes): ${entry.name}`,
    );
  }
  return output.subarray(0, produced);
}

/**
 * Extracts only PNG/JPEG/WebP entries. Everything is validated before the first
 * output allocation; unsupported entries are skipped by name, never extracted.
 */
export function extractImagesFromZip(
  bytes: Uint8Array,
  budget: ScannerResourceBudget = RESOURCE_BUDGET,
): ExtractedZipImage[] {
  const archive = readZipEntries(bytes, budget);
  const out: ExtractedZipImage[] = [];
  let actualTotal = 0;

  for (const entry of archive.entries) {
    if (entry.isDirectory || !IMAGE_EXTENSIONS.test(entry.name)) continue;
    const data = inflateEntry(entry, bytes, budget);
    actualTotal = chargeBudget(
      actualTotal,
      data.byteLength,
      budget.archiveMaxDecompressedBytes,
      'archive-decompressed-bytes',
      `ZIP uncompressed size for ${entry.name}`,
    );
    out.push({ fileName: entry.name, bytes: data });
  }

  return out;
}

export function isSupportedImageName(name: string): boolean {
  return IMAGE_EXTENSIONS.test(name);
}

// Backwards-compatible aliases. Values now come from the shared budget.
export const MAX_ZIP_BYTES = RESOURCE_BUDGET.archiveMaxBytes;
export const MAX_ZIP_ENTRIES = RESOURCE_BUDGET.archiveMaxEntries;
export const MAX_ZIP_ENTRY_BYTES = RESOURCE_BUDGET.archiveMaxEntryBytes;
export const MAX_ZIP_TOTAL_BYTES = RESOURCE_BUDGET.archiveMaxDecompressedBytes;
