import { decompress as zstdDecompress } from 'fzstd';

/**
 * Affinity (.af / .afdesign / .afphoto / .afpub) container reader.
 *
 * Affinity documents are a proprietary archive: a 40–60 byte header, a chain of
 * FAT blocks (#FAT / #FT2 / #FT3 / #FT4) that index named member files
 * (`doc.dat`, `previews.dat`, `structure`, …), and zstd-compressed payloads
 * preceded by a `#Fil` tag.
 *
 * The layout below is validated against real Affinity files and matches the
 * independent `afread` reader (MIT, https://github.com/VMDevCpp/afread):
 *
 *   u32 file_tag (0x414BFF00) | u16 version | u16 flag | u32 class_tag
 *   u32 "#Inf" | u64 fat_offset | u64 thmb_offset | u64 length
 *       | u64 unknown | u64 creation_date | u32 revision | u32 reserved
 *   [version > 7] u32 "Prot" | u32 prot_revision
 *
 * FAT block:
 *   u32 tag | u64 next_offset | u64 creation_date | u64 some_offset
 *       | u64 some_length | u64 unknown | u32 files_count | u32 | u32
 *       | u16 dirs_count | u8
 *   per file: u32 id | u8 flag [| u64 offset | u64 size | u64 compressed_size
 *       | u32 crc32 | u8 compression (| u32 when tag != #FAT)
 *       (| u32 when tag == #FT4)] [flag == 0: u16 name_len | name]
 *
 * We only read the archive metadata and `doc.dat`; we never mutate the file.
 */

export const AFFINITY_EXTENSIONS = ['.af', '.afdesign', '.afphoto', '.afpub'] as const;

const TAG_FILE = 0x414bff00;
const TAG_INF = 0x666e4923; // "#Inf"
const TAG_FAT = 0x54414623; // "#FAT"
const TAG_FT2 = 0x32544623; // "#FT2"
const TAG_FT3 = 0x33544623; // "#FT3"
const TAG_FT4 = 0x34544623; // "#FT4"
const TAG_FIL = 0x6c694623; // "#Fil"

/** Class tags accepted by the Affinity archive header (stored byte-reversed). */
const CLASS_TAGS = new Set<number>([
  0x5072736e, // Prsn
  0x50726566, // Pref
  0x41646a6d, // Adjm
  0x41737450, // AstP
  0x43726f50, // CroP
  0x44657650, // DevP
  0x44637473, // Dcts
  0x446f6350, // DocP
  0x45787050, // ExpP
  0x46696c73, // Fils
  0x47726450, // GrdP
  0x4d616373, // Macs
  0x4f626a73, // Objs
  0x4f537479, // OSty
  0x52427275, // RBru
  0x53687073, // Shps
  0x546f6e50, // TonP
  0x546c5374, // TlSt
  0x56427275, // VBru
  0x41624463, // AbDc
  0x41754372, // AuCr
  0x466c5478, // FlTx
  0x5462466d, // TbFm
  0x546c4578, // TlEx
  0x50726650, // PrfP
  0x6e646373, // ndcs
  0x61667773, // afws
]);

export const AFFINITY_CLASS_NAMES: Record<number, string> = {
  0x5072736e: 'Designer',
  0x50726566: 'Photo',
  0x41646a6d: 'Publisher',
};

export interface AffinityFileEntry {
  name: string;
  id: number;
  flag: number;
  offset: number;
  size: number;
  compressedSize: number;
  compression: number;
}

export interface AffinityContainer {
  version: number;
  classTag: number;
  creationDate: number;
  revision: number;
  fatTag: number;
  files: AffinityFileEntry[];
  docDat: AffinityFileEntry | null;
}

export interface AffinityDocumentMetrics {
  width: number;
  height: number;
  objectCount: number;
  visibleObjectCount: number;
  /** Per-object visibility flags, in document order. */
  visibility: boolean[];
  software: string;
}

export class AffinityFormatError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'AffinityFormatError';
    this.code = code;
  }
}

export function hasAffinityExtension(fileName: string): boolean {
  const lower = (fileName || '').toLowerCase().trim();
  return AFFINITY_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function isAffinityContainer(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 64 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0xff &&
    bytes[2] === 0x4b &&
    bytes[3] === 0x41
  );
}

function readU32(view: DataView, offset: number): number {
  if (offset + 4 > view.byteLength) {
    throw new AffinityFormatError('TRUNCATED_CONTAINER', 'Affinity header is truncated.');
  }
  return view.getUint32(offset, true);
}

function readU16(view: DataView, offset: number): number {
  if (offset + 2 > view.byteLength) {
    throw new AffinityFormatError('TRUNCATED_CONTAINER', 'Affinity header is truncated.');
  }
  return view.getUint16(offset, true);
}

function readU8(view: DataView, offset: number): number {
  if (offset + 1 > view.byteLength) {
    throw new AffinityFormatError('TRUNCATED_CONTAINER', 'Affinity header is truncated.');
  }
  return view.getUint8(offset);
}

/** Reads a little-endian u64 as a JS number, rejecting values beyond 2^53. */
function readU64(view: DataView, offset: number): number {
  if (offset + 8 > view.byteLength) {
    throw new AffinityFormatError('TRUNCATED_CONTAINER', 'Affinity header is truncated.');
  }
  const value = view.getBigUint64(offset, true);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new AffinityFormatError('INVALID_CONTAINER_OFFSET', 'Affinity offset exceeds safe range.');
  }
  return Number(value);
}

function decodeName(bytes: Uint8Array, start: number, length: number): string {
  const end = Math.min(bytes.byteLength, start + length);
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(start, end));
}

/**
 * Parses the Affinity archive header and its FAT chain.
 * Throws `AffinityFormatError` when the file is not a genuine Affinity document.
 */
export function parseAffinityContainer(bytes: Uint8Array): AffinityContainer {
  if (bytes.byteLength < 64) {
    throw new AffinityFormatError(
      'TRUNCATED_CONTAINER',
      'Invalid Affinity file: the archive header is shorter than 64 bytes.',
    );
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fileTag = readU32(view, 0);
  if (fileTag !== TAG_FILE) {
    throw new AffinityFormatError(
      'INVALID_CONTAINER_MAGIC',
      'Invalid Affinity file: missing 00 FF 4B 41 archive signature.',
    );
  }

  const version = readU16(view, 4);
  if (version < 7 || version > 64) {
    throw new AffinityFormatError(
      'UNSUPPORTED_CONTAINER_VERSION',
      `Unsupported Affinity archive version ${version} (expected 7–64).`,
    );
  }

  const classTag = readU32(view, 8);
  if (!CLASS_TAGS.has(classTag)) {
    throw new AffinityFormatError(
      'UNKNOWN_DOCUMENT_CLASS',
      'Invalid Affinity file: unrecognised document persona.',
    );
  }

  let cursor = 12;
  if (readU32(view, cursor) !== TAG_INF) {
    throw new AffinityFormatError(
      'INVALID_INFO_BLOCK',
      'Invalid Affinity file: the "#Inf" archive index is missing.',
    );
  }
  cursor += 4;
  const fatOffset = readU64(view, cursor);
  cursor += 8;
  const thmbOffset = readU64(view, cursor);
  cursor += 8;
  cursor += 8; // length
  cursor += 8; // unknown
  const rawCreation = readU64(view, cursor);
  cursor += 8;
  const revision = readU32(view, cursor);
  cursor += 4;
  cursor += 4; // reserved

  if (version > 7) {
    if (readU32(view, cursor) !== 0x746f7250) {
      // "Prot"
      throw new AffinityFormatError(
        'INVALID_PROTOTYPE_BLOCK',
        'Invalid Affinity file: the "Prot" block is missing.',
      );
    }
  }

  if (fatOffset <= 0 || fatOffset >= bytes.byteLength) {
    throw new AffinityFormatError(
      'INVALID_CONTAINER_OFFSET',
      'Invalid Affinity file: the file allocation table offset is out of range.',
    );
  }
  if (thmbOffset < 0 || thmbOffset > bytes.byteLength) {
    throw new AffinityFormatError(
      'INVALID_CONTAINER_OFFSET',
      'Invalid Affinity file: the thumbnail offset is out of range.',
    );
  }

  // Affinity stores creation time as Unix seconds; tolerate unknown (0) but reject
  // values that cannot be a plausible timestamp so we never sign nonsense metadata.
  const creationDate =
    rawCreation > 0 && rawCreation < Number.MAX_SAFE_INTEGER && rawCreation < 4102444800
      ? rawCreation
      : 0;

  let fatTag = 0;
  const files: AffinityFileEntry[] = [];
  const visited = new Set<number>();
  let offset = fatOffset;

  for (let block = 0; block < 16 && offset !== 0; block += 1) {
    if (offset <= 0 || offset + 57 > bytes.byteLength) {
      throw new AffinityFormatError(
        'INVALID_FAT_OFFSET',
        'Invalid Affinity file: a file allocation table block is out of range.',
      );
    }
    if (visited.has(offset)) {
      throw new AffinityFormatError('CYCLIC_FAT', 'Invalid Affinity file: cyclic FAT chain.');
    }
    visited.add(offset);

    let p = offset;
    const blockTag = readU32(view, p);
    if (blockTag !== TAG_FAT && blockTag !== TAG_FT2 && blockTag !== TAG_FT3 && blockTag !== TAG_FT4) {
      throw new AffinityFormatError(
        'INVALID_FAT_TAG',
        'Invalid Affinity file: unrecognised file allocation table signature.',
      );
    }
    if (fatTag === 0) fatTag = blockTag;
    p += 4;
    const nextOffset = readU64(view, p);
    p += 8;
    p += 8; // creation date
    p += 8; // some offset
    p += 8; // some length
    p += 8; // unknown
    const filesCount = readU32(view, p);
    p += 4;
    p += 4;
    p += 4;
    p += 2; // dirs count
    p += 1;

    if (filesCount > 512) {
      throw new AffinityFormatError(
        'IMPLAUSIBLE_FAT',
        'Invalid Affinity file: implausible file count in the allocation table.',
      );
    }

    for (let i = 0; i < filesCount; i += 1) {
      const id = readU32(view, p);
      p += 4;
      const flag = readU8(view, p);
      p += 1;
      if (flag !== 0 && flag !== 1 && flag !== 2) {
        throw new AffinityFormatError(
          'INVALID_FAT_ENTRY',
          'Invalid Affinity file: malformed file allocation table entry.',
        );
      }

      let entryOffset = 0;
      let entrySize = 0;
      let compressedSize = 0;
      let compression = 0;

      if (flag === 0 || flag === 1) {
        entryOffset = readU64(view, p);
        p += 8;
        entrySize = readU64(view, p);
        p += 8;
        compressedSize = readU64(view, p);
        p += 8;
        p += 4; // crc32
        compression = readU8(view, p);
        p += 1;
        if (blockTag !== TAG_FAT) p += 4;
        if (blockTag === TAG_FT4) p += 4;
      }

      let name = '';
      if (flag === 0) {
        const nameLength = readU16(view, p);
        p += 2;
        if (p + nameLength > bytes.byteLength) {
          throw new AffinityFormatError(
            'TRUNCATED_FILE_NAME',
            'Invalid Affinity file: truncated member file name.',
          );
        }
        name = decodeName(bytes, p, nameLength);
        p += nameLength;
      }

      files.push({ name, id, flag, offset: entryOffset, size: entrySize, compressedSize, compression });
    }

    offset = nextOffset;
  }

  if (files.length === 0) {
    throw new AffinityFormatError(
      'EMPTY_ARCHIVE',
      'Invalid Affinity file: the archive contains no member files.',
    );
  }

  const docDat = files.find((entry) => entry.name.toLowerCase() === 'doc.dat') ?? null;

  return { version, classTag, creationDate, revision, fatTag, files, docDat };
}

/**
 * Extracts a member file payload, unwrapping the optional `#Fil` marker and zstd.
 */
export function extractAffinityMember(bytes: Uint8Array, entry: AffinityFileEntry): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let start = entry.offset;
  if (start <= 0 || start + 4 > bytes.byteLength) {
    throw new AffinityFormatError(
      'INVALID_MEMBER_OFFSET',
      'Invalid Affinity file: member payload offset is out of range.',
    );
  }
  if (readU32(view, start) === TAG_FIL) start += 4;

  const end = start + entry.compressedSize;
  if (entry.compressedSize <= 0 || end > bytes.byteLength) {
    throw new AffinityFormatError(
      'INVALID_MEMBER_LENGTH',
      'Invalid Affinity file: member payload length is out of range.',
    );
  }

  const payload = bytes.subarray(start, end);
  if (entry.compression === 0) {
    return payload.slice();
  }

  // Compression 2 is zstd in every Affinity build we have observed. Other values
  // exist in older archives, so fall back to the raw payload before failing.
  try {
    const inflated = zstdDecompress(payload);
    if (inflated.byteLength > 0) return inflated;
  } catch {
    /* fall through to the stored payload */
  }

  if (payload.byteLength > 0) return payload.slice();
  throw new AffinityFormatError(
    'UNREADABLE_MEMBER',
    'Invalid Affinity file: member payload could not be decompressed.',
  );
}

const TAG_SPRB = [0x42, 0x72, 0x70, 0x53]; // "BrpS" (reversed "SprB")
const TAG_VISI = [0x69, 0x73, 0x69, 0x56]; // "isiV" (reversed "Visi")

function indexOfTag(haystack: Uint8Array, needle: number[], from = 0): number {
  const limit = haystack.byteLength - needle.length;
  for (let i = from; i <= limit; i += 1) {
    let match = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) {
        match = false;
        break;
      }
    }
    if (match) return i;
  }
  return -1;
}

function detectSoftware(doc: Uint8Array): string {
  const text = new TextDecoder('latin1').decode(doc.subarray(0, Math.min(doc.byteLength, 8192)));
  if (text.includes('Affinity Designer')) return 'Affinity Designer';
  if (text.includes('Affinity Photo')) return 'Affinity Photo';
  if (text.includes('Affinity Publisher')) return 'Affinity Publisher';
  if (text.includes('Affinity')) return 'Affinity';
  return 'Affinity';
}

/**
 * Reads the canvas size and object visibility counters out of `doc.dat`.
 *
 * `SprB` holds the document spread bounds: two big-endian doubles for unknown
 * offsets followed by little-endian f64 width/height. `Visi` records are emitted
 * once per object, which gives a conservative object/layer count.
 */
export function readAffinityDocumentMetrics(doc: Uint8Array): AffinityDocumentMetrics | null {
  if (doc.byteLength < 64) return null;

  const view = new DataView(doc.buffer, doc.byteOffset, doc.byteLength);
  const sprb = indexOfTag(doc, TAG_SPRB);

  let width = 0;
  let height = 0;
  if (sprb >= 0 && sprb + 36 <= doc.byteLength) {
    const maybeWidth = view.getFloat64(sprb + 20, true);
    const maybeHeight = view.getFloat64(sprb + 28, true);
    if (
      Number.isFinite(maybeWidth) &&
      Number.isFinite(maybeHeight) &&
      maybeWidth >= 8 &&
      maybeWidth <= 100000 &&
      maybeHeight >= 8 &&
      maybeHeight <= 100000
    ) {
      width = Math.round(maybeWidth);
      height = Math.round(maybeHeight);
    }
  }

  let objectCount = 0;
  let visibleObjectCount = 0;
  const visibility: boolean[] = [];
  let cursor = 0;
  for (;;) {
    const idx = indexOfTag(doc, TAG_VISI, cursor);
    if (idx === -1) break;
    const isVisible = idx + 4 < doc.byteLength && doc[idx + 4] !== 0;
    objectCount += 1;
    visibility.push(isVisible);
    if (isVisible) visibleObjectCount += 1;
    cursor = idx + 4;
  }

  if (width === 0 || height === 0) return null;

  return {
    width,
    height,
    objectCount,
    visibleObjectCount,
    visibility,
    software: detectSoftware(doc),
  };
}

/** Resolves the canvas size and object counts for a validated container. */
export function inspectAffinityContainer(bytes: Uint8Array): {
  container: AffinityContainer;
  metrics: AffinityDocumentMetrics | null;
} {
  const container = parseAffinityContainer(bytes);
  let metrics: AffinityDocumentMetrics | null = null;
  if (container.docDat) {
    try {
      const doc = extractAffinityMember(bytes, container.docDat);
      metrics = readAffinityDocumentMetrics(doc);
    } catch {
      metrics = null;
    }
  }
  return { container, metrics };
}
