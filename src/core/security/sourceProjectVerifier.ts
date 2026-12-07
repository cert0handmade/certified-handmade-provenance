import { inflateSync } from 'fflate';
import { bytesToHex, sha256 } from '../crypto/sha256';
import {
  MAX_PSD_DIMENSION,
  MAX_PSD_PIXELS,
  parsePsdLayerRecords,
} from '../parsers/psdParser';
import { ProjectParseError } from '../parsers/base';
import {
  AffinityFormatError,
  extractAffinityMember,
  parseAffinityContainer,
  readAffinityDocumentMetrics,
} from '../parsers/affinityFormat';
import { parseClipSqliteLayerCount } from '../parsers/sqliteClipParser';

export type SourceProjectFormat = 'PSD' | 'CLIP' | 'PROCREATE' | 'KRA' | 'SAI2' | 'AF';

/**
 * Explicit verification strength for source working-project files.
 * A format must never receive a stronger status than its parser actually validates.
 *
 * - `structurally_verified`: Document structure and multi-layer records (>= 2 layers) were
 *   explicitly parsed and validated (e.g., PSD/PSB layer records with active pixels, Krita maindoc.xml).
 * - `partially_verified`: Container and document metadata were validated, but the full internal
 *   layer tree is not parsed; layer count is NOT claimed as verified.
 * - `insufficient_evidence`: Only a format header signature was detected; internal structure
 *   and layer count cannot be reliably verified.
 * - `invalid`: File is malformed, truncated, spoofed, or fails structural checks.
 */
export type SourceVerificationStrength =
  | 'structurally_verified'
  | 'partially_verified'
  | 'insufficient_evidence'
  | 'invalid';

export const MAX_SOURCE_PROJECT_BYTES = 512 * 1024 * 1024; // 512 MiB
export const MAX_ZIP_ENTRIES = 10_000;
export const MAX_ZIP_XML_BYTES = 8 * 1024 * 1024; // 8 MiB decompression cap

export interface SourceProjectVerificationResult {
  verified: true;
  projectFormat: SourceProjectFormat;
  /** Explicit strength of the structural verification performed for this format. */
  verificationStrength: SourceVerificationStrength;
  /** True only when the parser actually enumerated and verified layer records. */
  layerCountVerified: boolean;
  /**
   * Verified layer count when `layerCountVerified` is true; `0` when the format's
   * internal layer tree is not parsed (never manufactured from optimistic fallbacks).
   */
  layerCount: number;
  /** Non-reversible SHA-256 hex commitment of (project bytes || random 16-byte salt). */
  sourceCommitmentHash: string;
  /** Raw 32-byte SHA-256 of the working project file for automatic Protocol v3 evidenceHashes (CBOR key 16) binding. */
  sourceFileSha256: Uint8Array;
  /** Sanitized basename (no directory path) for optional Protocol v3 evidenceHashes label. */
  sanitizedBasename: string;
  width?: number;
  height?: number;
  fileSizeBytes: number;
  /** Human-readable note explaining verification scope or limitations. */
  verificationNote?: string;
}

export interface SourceProjectFileLike {
  name: string;
  size?: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export class SourceProjectVerificationError extends Error {
  readonly reasonCode: string;
  readonly reasonMessageJa: string;

  constructor(reasonCode: string, messageEn: string, messageJa: string) {
    super(messageEn);
    this.name = 'SourceProjectVerificationError';
    this.reasonCode = reasonCode;
    this.reasonMessageJa = messageJa;
  }
}

export const SUPPORTED_SOURCE_PROJECT_EXTENSIONS = [
  '.psd',
  '.clip',
  '.procreate',
  '.kra',
  '.sai2',
  '.af',
  '.afdesign',
  '.afphoto',
] as const;

export const SOURCE_PROJECT_ACCEPT_ATTR =
  '.psd,.clip,.procreate,.kra,.sai2,.af,.afdesign,.afphoto';

function hasBytesAt(haystack: Uint8Array, offset: number, needle: number[]): boolean {
  if (offset < 0 || offset + needle.length > haystack.byteLength) return false;
  for (let i = 0; i < needle.length; i++) {
    if (haystack[offset + i] !== needle[i]) return false;
  }
  return true;
}

function indexOfAscii(haystack: Uint8Array, ascii: string, maxSearchBytes?: number): number {
  const limit = Math.min(haystack.byteLength, maxSearchBytes ?? haystack.byteLength);
  const needleLen = ascii.length;
  if (needleLen === 0 || limit < needleLen) return -1;
  const first = ascii.charCodeAt(0);
  for (let i = 0; i <= limit - needleLen; i++) {
    if (haystack[i] !== first) continue;
    let match = true;
    for (let j = 1; j < needleLen; j++) {
      if (haystack[i + j] !== ascii.charCodeAt(j)) {
        match = false;
        break;
      }
    }
    if (match) return i;
  }
  return -1;
}

function isSpoofedFlatImage(bytes: Uint8Array): boolean {
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (hasBytesAt(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return true;
  // JPEG: FF D8 FF
  if (hasBytesAt(bytes, 0, [0xff, 0xd8, 0xff])) return true;
  // WebP: RIFF....WEBP
  if (
    hasBytesAt(bytes, 0, [0x52, 0x49, 0x46, 0x46]) &&
    hasBytesAt(bytes, 8, [0x57, 0x45, 0x42, 0x50])
  ) {
    return true;
  }
  // GIF: GIF87a / GIF89a
  if (hasBytesAt(bytes, 0, [0x47, 0x49, 0x46, 0x38])) return true;
  // BMP: BM
  if (hasBytesAt(bytes, 0, [0x42, 0x4d])) return true;
  return false;
}

function verifyPsdStructure(bytes: Uint8Array): { width: number; height: number; layerCount: number } {
  if (bytes.byteLength < 38) {
    throw new SourceProjectVerificationError(
      'INVALID_PSD_TOO_SMALL',
      'Invalid PSD file: file is too small to contain a valid PSD header and layer structure.',
      '無効なPSDファイルです: 有効なPSDヘッダおよびレイヤー構造を含んでいません。',
    );
  }
  // Magic: '8BPS'
  if (!hasBytesAt(bytes, 0, [0x38, 0x42, 0x50, 0x53])) {
    throw new SourceProjectVerificationError(
      'INVALID_PSD_SIGNATURE',
      'Invalid PSD file: missing 8BPS signature. Renamed flat images are not accepted.',
      '無効なPSDファイルです: 8BPSシグネチャが見つかりません。1枚絵の拡張子偽装は許可されていません。',
    );
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint16(4, false);
  if (version !== 1 && version !== 2) {
    throw new SourceProjectVerificationError(
      'INVALID_PSD_VERSION',
      'Invalid PSD file: unsupported PSD/PSB version.',
      '無効なPSDファイルです: 未対応のPSD/PSBバージョンです。',
    );
  }

  const channels = view.getUint16(12, false);
  const height = view.getUint32(14, false);
  const width = view.getUint32(18, false);
  const depth = view.getUint16(22, false);
  if (
    channels < 1 ||
    channels > 56 ||
    width < 1 ||
    width > MAX_PSD_DIMENSION ||
    height < 1 ||
    height > MAX_PSD_DIMENSION ||
    width * height > MAX_PSD_PIXELS
  ) {
    throw new SourceProjectVerificationError(
      'INVALID_PSD_DIMENSIONS',
      `Invalid PSD file: canvas dimensions (${width}×${height}) or channel count are out of safe local bounds (max ${MAX_PSD_DIMENSION}px, ${MAX_PSD_PIXELS / 1_000_000} MP).`,
      `無効なPSDファイルです: キャンバス寸法（${width}×${height}）またはチャンネル数が安全上限を超えています。`,
    );
  }

  let parsed: ReturnType<typeof parsePsdLayerRecords>;
  try {
    parsed = parsePsdLayerRecords(bytes, version, depth);
  } catch (err) {
    if (err instanceof ProjectParseError) {
      throw new SourceProjectVerificationError(err.code, err.message, err.messageJa);
    }
    throw err;
  }

  if (parsed.layerCount < 2) {
    throw new SourceProjectVerificationError(
      'PSD_SINGLE_LAYER_REJECTED',
      `This PSD has ${parsed.layerCount} layer(s). This signing workflow requires a project with at least two layers containing pixels. A single layer does not indicate how the artwork was made.`,
      `このPSDには${parsed.layerCount}枚のレイヤーがあります。この署名手順には、ピクセルを含むレイヤーが2枚以上必要です。レイヤーが1枚でも、作品の制作方法を示すものではありません。`,
    );
  }

  if (parsed.activePixelLayerCount < 2) {
    throw new SourceProjectVerificationError(
      'PSD_INSUFFICIENT_ACTIVE_LAYERS',
      `Only ${parsed.activePixelLayerCount} of ${parsed.layerCount} PSD layers contain visible pixels. This signing workflow requires at least two. Empty layers do not count.`,
      `PSDの${parsed.layerCount}枚のレイヤーのうち、非透明のピクセルを含むのは${parsed.activePixelLayerCount}枚です。この署名手順には2枚以上必要です。空のレイヤーは数えません。`,
    );
  }

  return { width, height, layerCount: parsed.layerCount };
}

interface FormatVerificationOutcome {
  verificationStrength: SourceVerificationStrength;
  layerCountVerified: boolean;
  layerCount: number;
  width?: number;
  height?: number;
  verificationNote?: string;
}

interface ParsedZipEntry {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

function parseZipCentralDirectory(bytes: Uint8Array, format: 'PROCREATE' | 'KRA'): ParsedZipEntry[] {
  if (bytes.byteLength < 22 || !hasBytesAt(bytes, 0, [0x50, 0x4b, 0x03, 0x04])) {
    throw new SourceProjectVerificationError(
      `INVALID_${format}_ZIP`,
      `Invalid ${format} file: missing ZIP archive signature.`,
      `無効な${format}ファイルです: ZIPアーカイブ構造が確認できませんでした。`,
    );
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('utf-8');

  // Locate End of Central Directory (PK\x05\x06) scanning backwards
  const minEocd = Math.max(0, bytes.byteLength - 65557);
  let eocdOffset = -1;
  for (let i = bytes.byteLength - 22; i >= minEocd; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new SourceProjectVerificationError(
      `TRUNCATED_${format}_ZIP`,
      `Invalid ${format} file: ZIP archive is truncated or missing its End of Central Directory record.`,
      `無効な${format}ファイルです: ZIPアーカイブが破損または途中で切れています。`,
    );
  }

  const cdEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  if (cdEntries === 0 || cdEntries > MAX_ZIP_ENTRIES) {
    throw new SourceProjectVerificationError(
      `INVALID_${format}_ZIP_ENTRIES`,
      `Invalid ${format} file: ZIP entry count (${cdEntries}) is empty or exceeds safe limit (${MAX_ZIP_ENTRIES}).`,
      `無効な${format}ファイルです: ZIPエントリ数（${cdEntries}）が不正または安全上限を超えています。`,
    );
  }

  if (cdOffset + cdSize > eocdOffset) {
    throw new SourceProjectVerificationError(
      `TRUNCATED_${format}_ZIP`,
      `Invalid ${format} file: ZIP Central Directory extends past the end of the archive.`,
      `無効な${format}ファイルです: ZIPセントラルディレクトリが破損しています。`,
    );
  }

  const entries: ParsedZipEntry[] = [];
  for (let i = 0; i < cdEntries; i++) {
    if (cdOffset + 46 > bytes.byteLength) {
      throw new SourceProjectVerificationError(
        `TRUNCATED_${format}_ZIP`,
        `Invalid ${format} file: truncated ZIP Central Directory entry.`,
        `無効な${format}ファイルです: ZIPエントリ情報が途中で切れています。`,
      );
    }
    if (
      bytes[cdOffset] !== 0x50 ||
      bytes[cdOffset + 1] !== 0x4b ||
      bytes[cdOffset + 2] !== 0x01 ||
      bytes[cdOffset + 3] !== 0x02
    ) {
      throw new SourceProjectVerificationError(
        `CORRUPT_${format}_ZIP`,
        `Invalid ${format} file: malformed ZIP Central Directory header.`,
        `無効な${format}ファイルです: ZIPヘッダ構造が不正です。`,
      );
    }

    const compressionMethod = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const uncompressedSize = view.getUint32(cdOffset + 24, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    if (cdOffset + 46 + nameLen > bytes.byteLength) {
      throw new SourceProjectVerificationError(
        `TRUNCATED_${format}_ZIP`,
        `Invalid ${format} file: truncated ZIP entry filename.`,
        `無効な${format}ファイルです: ZIPエントリ名が途中で切れています。`,
      );
    }

    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    entries.push({
      name,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
  }

  return entries;
}

function readZipEntryBounded(
  bytes: Uint8Array,
  entry: ParsedZipEntry,
  maxBytes: number,
  format: 'PROCREATE' | 'KRA',
): Uint8Array {
  if (entry.uncompressedSize > maxBytes || entry.compressedSize > maxBytes) {
    throw new SourceProjectVerificationError(
      `OVERSIZED_${format}_ENTRY`,
      `Invalid ${format} file: archive entry "${entry.name}" exceeds safe decompression limit (${maxBytes} bytes).`,
      `無効な${format}ファイルです: アーカイブ内のエントリが安全上限サイズを超えています。`,
    );
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const lh = entry.localHeaderOffset;
  if (lh + 30 > bytes.byteLength || !hasBytesAt(bytes, lh, [0x50, 0x4b, 0x03, 0x04])) {
    throw new SourceProjectVerificationError(
      `CORRUPT_${format}_ZIP`,
      `Invalid ${format} file: local file header for "${entry.name}" is missing or corrupt.`,
      `無効な${format}ファイルです: アーカイブ内のローカルヘッダが破損しています。`,
    );
  }
  const localNameLen = view.getUint16(lh + 26, true);
  const localExtraLen = view.getUint16(lh + 28, true);
  const dataStart = lh + 30 + localNameLen + localExtraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > bytes.byteLength) {
    throw new SourceProjectVerificationError(
      `TRUNCATED_${format}_ZIP`,
      `Invalid ${format} file: archive entry "${entry.name}" is truncated.`,
      `無効な${format}ファイルです: アーカイブ内のデータが途中で切れています。`,
    );
  }

  const raw = bytes.subarray(dataStart, dataEnd);
  if (entry.compressionMethod === 0) {
    return raw;
  }
  if (entry.compressionMethod === 8) {
    try {
      const inflated = inflateSync(raw);
      if (inflated.byteLength > maxBytes) {
        throw new SourceProjectVerificationError(
          `OVERSIZED_${format}_ENTRY`,
          `Invalid ${format} file: decompressed entry "${entry.name}" exceeds safe size limit.`,
          `無効な${format}ファイルです: 展開後のデータが安全上限サイズを超えています。`,
        );
      }
      return inflated;
    } catch (err) {
      if (err instanceof SourceProjectVerificationError) throw err;
      throw new SourceProjectVerificationError(
        `CORRUPT_${format}_ZIP`,
        `Invalid ${format} file: failed to decompress archive entry "${entry.name}".`,
        `無効な${format}ファイルです: アーカイブ内のデータ展開に失敗しました。`,
      );
    }
  }

  throw new SourceProjectVerificationError(
    `UNSUPPORTED_${format}_COMPRESSION`,
    `Invalid ${format} file: unsupported ZIP compression method (${entry.compressionMethod}) for "${entry.name}".`,
    `無効な${format}ファイルです: 未対応のZIP圧縮方式です。`,
  );
}

function verifyClipStructure(bytes: Uint8Array): FormatVerificationOutcome {
  // CLIP STUDIO PAINT header starts with 'CSFCHUNK' and must be large enough for a chunk + SQLite header
  if (bytes.byteLength < 128 || indexOfAscii(bytes, 'CSFCHUNK', 64) !== 0) {
    throw new SourceProjectVerificationError(
      'INVALID_CLIP_SIGNATURE',
      'Invalid CLIP file: missing CSFCHUNK header. Renamed flat images are not accepted.',
      '無効なCLIPファイルです: CSFCHUNKヘッダが見つかりません。1枚絵の拡張子偽装は許可されていません。',
    );
  }

  // Must contain embedded SQLite 3 database header
  const searchLimit = Math.min(bytes.byteLength, 2 * 1024 * 1024);
  const sqliteOffset = indexOfAscii(bytes, 'SQLite format 3\0', searchLimit);
  if (sqliteOffset === -1 || sqliteOffset + 100 > bytes.byteLength) {
    throw new SourceProjectVerificationError(
      'INVALID_CLIP_NO_SQLITE',
      'Invalid CLIP file: embedded SQLite 3 project database header was not found or is truncated.',
      '無効なCLIPファイルです: 内部のSQLiteデータベース構造が確認できませんでした。',
    );
  }

  // Validate SQLite 3 page size field (bytes 16..17 of SQLite header: power of 2 in [512, 32768] or 1 for 65536)
  const view = new DataView(bytes.buffer, bytes.byteOffset + sqliteOffset, 100);
  const rawPageSize = view.getUint16(16, false);
  const pageSize = rawPageSize === 1 ? 65536 : rawPageSize;
  const isPowerOfTwo = pageSize >= 512 && pageSize <= 65536 && (pageSize & (pageSize - 1)) === 0;
  if (!isPowerOfTwo) {
    throw new SourceProjectVerificationError(
      'INVALID_CLIP_SQLITE_HEADER',
      'Invalid CLIP file: embedded SQLite 3 header has an invalid page size.',
      '無効なCLIPファイルです: 内部SQLiteヘッダのページサイズが不正です。',
    );
  }

  const schemaSearchLimit = Math.min(bytes.byteLength, 4 * 1024 * 1024);
  const hasCanvas = indexOfAscii(bytes, 'Canvas', schemaSearchLimit) !== -1;
  const hasLayer = indexOfAscii(bytes, 'Layer', schemaSearchLimit) !== -1;
  if (!hasCanvas || !hasLayer) {
    throw new SourceProjectVerificationError(
      'INVALID_CLIP_NO_LAYERS',
      'Invalid CLIP file: required Canvas and Layer schema markers were not found in the project database.',
      '無効なCLIPファイルです: キャンバス・レイヤー管理テーブルが確認できませんでした。',
    );
  }

  const parsedSqlite = parseClipSqliteLayerCount(bytes, sqliteOffset, pageSize);
  if (parsedSqlite.parsed) {
    if (parsedSqlite.layerCount < 2) {
      throw new SourceProjectVerificationError(
        'INVALID_CLIP_SINGLE_LAYER',
        `Invalid CLIP file: only ${parsedSqlite.layerCount} layer record(s) found in the embedded SQLite Layer table. At least 2 layers are required.`,
        `無効なCLIPファイルです: 内部SQLiteのLayerテーブルにレイヤーが${parsedSqlite.layerCount}枚しか確認できませんでした（2枚以上必要です）。`,
      );
    }
    return {
      verificationStrength: 'structurally_verified',
      layerCountVerified: true,
      layerCount: parsedSqlite.layerCount,
    };
  }

  // Honest fallback: CSFCHUNK + SQLite 3 header + Canvas/Layer schema markers are verified,
  // but individual SQLite Layer rows could not be enumerated, so layerCount is NOT manufactured.
  return {
    verificationStrength: 'partially_verified',
    layerCountVerified: false,
    layerCount: 0,
    verificationNote:
      'CLIP CSFCHUNK container and embedded SQLite 3 header verified; individual SQLite Layer rows are not parsed, so layer count is unverified.',
  };
}

function verifyZipProjectStructure(
  bytes: Uint8Array,
  format: 'PROCREATE' | 'KRA',
): FormatVerificationOutcome {
  const entries = parseZipCentralDirectory(bytes, format);
  const entryNames = entries.map((e) => e.name);

  if (format === 'PROCREATE') {
    const docArchive = entries.find(
      (e) => e.name === 'Document.archive' || e.name.endsWith('/Document.archive'),
    );
    if (!docArchive || (docArchive.compressedSize === 0 && docArchive.uncompressedSize === 0)) {
      throw new SourceProjectVerificationError(
        'INVALID_PROCREATE_STRUCTURE',
        'Invalid Procreate file: non-empty Document.archive entry was not found in the ZIP Central Directory.',
        '無効なProcreateファイルです: ZIP内にDocument.archiveが見つかりませんでした。',
      );
    }

    const hasChunkEntry = entries.some(
      (e) => e.name.endsWith('.chunk') && (e.compressedSize > 0 || e.uncompressedSize > 0),
    );
    if (!hasChunkEntry) {
      throw new SourceProjectVerificationError(
        'INVALID_PROCREATE_NO_CHUNKS',
        'Invalid Procreate file: no tile .chunk entries were found in the project archive.',
        '無効なProcreateファイルです: キャンバスデータ（.chunk）が見つかりませんでした。',
      );
    }

    // Procreate .chunk files are 256x256 tile chunks, NOT layers. Do not report chunk count as layer count.
    return {
      verificationStrength: 'partially_verified',
      layerCountVerified: false,
      layerCount: 0,
      verificationNote:
        'Procreate ZIP Central Directory, Document.archive, and tile chunks verified; binary plist layer tree is not parsed, so layer count is unverified.',
    };
  }

  // KRA (Krita) — validate ZIP Central Directory, mimetype/mergedimage, and parse maindoc.xml <layer> elements
  const mainDocEntry = entries.find((e) => e.name === 'maindoc.xml');
  const mimetypeEntry = entries.find((e) => e.name === 'mimetype');
  const hasMergedImage = entryNames.includes('mergedimage.png');

  let hasValidKritaMimetype = false;
  if (mimetypeEntry) {
    const mimeBytes = readZipEntryBounded(bytes, mimetypeEntry, 256, 'KRA');
    const mimeText = new TextDecoder('utf-8').decode(mimeBytes).trim();
    hasValidKritaMimetype = mimeText === 'application/x-krita';
  }

  if (!mainDocEntry || (!hasValidKritaMimetype && !hasMergedImage)) {
    throw new SourceProjectVerificationError(
      'INVALID_KRA_STRUCTURE',
      'Invalid Krita (.kra) file: missing maindoc.xml or Krita mimetype/mergedimage.png entry in ZIP archive.',
      '無効なKrita（.kra）ファイルです: maindoc.xmlまたはKritaプロジェクト構造が見つかりませんでした。',
    );
  }

  const mainDocBytes = readZipEntryBounded(bytes, mainDocEntry, MAX_ZIP_XML_BYTES, 'KRA');
  const mainDocXml = new TextDecoder('utf-8').decode(mainDocBytes);

  if (!/<DOC\b/i.test(mainDocXml) || !/<IMAGE\b/i.test(mainDocXml)) {
    throw new SourceProjectVerificationError(
      'INVALID_KRA_MAINDOC',
      'Invalid Krita (.kra) file: maindoc.xml is missing required <DOC> or <IMAGE> document structure.',
      '無効なKrita（.kra）ファイルです: maindoc.xml に必要なドキュメント構造（DOC/IMAGE）がありません。',
    );
  }

  const widthMatch = /<IMAGE\b[^>]*\bwidth=["'](\d+)["']/i.exec(mainDocXml);
  const heightMatch = /<IMAGE\b[^>]*\bheight=["'](\d+)["']/i.exec(mainDocXml);
  const width = widthMatch ? Number(widthMatch[1]) : undefined;
  const height = heightMatch ? Number(heightMatch[1]) : undefined;

  // Count actual <layer ...> XML elements in maindoc.xml (excluding group/mask-only tags if not <layer>)
  const layerMatches = mainDocXml.match(/<layer\b[^>]*>/gi);
  const parsedLayerCount = layerMatches ? layerMatches.length : 0;

  if (parsedLayerCount < 2) {
    throw new SourceProjectVerificationError(
      'KRA_SINGLE_LAYER_REJECTED',
      `This Krita (.kra) document has ${parsedLayerCount} layer(s) in maindoc.xml. This signing workflow requires at least two layers. A single layer does not indicate how the artwork was made.`,
      `このKrita（.kra）ファイルの maindoc.xml には${parsedLayerCount}枚のレイヤーしかありません。この署名手順には2枚以上のレイヤーが必要です。`,
    );
  }

  return {
    verificationStrength: 'structurally_verified',
    layerCountVerified: true,
    layerCount: parsedLayerCount,
    width,
    height,
    verificationNote: `Krita ZIP archive and maindoc.xml parsed (${parsedLayerCount} layer elements verified).`,
  };
}

function verifyAffinityStructure(bytes: Uint8Array): FormatVerificationOutcome {
  let container;
  try {
    container = parseAffinityContainer(bytes);
  } catch (error) {
    if (error instanceof AffinityFormatError) {
      throw new SourceProjectVerificationError(
        error.code,
        `Invalid Affinity document: ${error.message}`,
        '無効なAffinityドキュメントです: コンテナ構造を検証できませんでした。',
      );
    }
    throw error;
  }

  if (!container.docDat) {
    throw new SourceProjectVerificationError(
      'MISSING_AFFINITY_DOCUMENT',
      'Invalid Affinity document: the archive has no doc.dat document payload.',
      '無効なAffinityドキュメントです: doc.dat が見つかりません。',
    );
  }

  const metrics = (() => {
    try {
      return readAffinityDocumentMetrics(extractAffinityMember(bytes, container.docDat));
    } catch {
      return null;
    }
  })();

  // Affinity objectCount includes non-layer objects; do not report objectCount as a verified layer count.
  return {
    verificationStrength: 'partially_verified',
    layerCountVerified: false,
    layerCount: 0,
    width: metrics?.width,
    height: metrics?.height,
    verificationNote:
      'Affinity binary container and doc.dat payload verified; internal layer tree is not parsed, so layer count is unverified.',
  };
}

function verifySai2Structure(bytes: Uint8Array): FormatVerificationOutcome {
  // Require exact SAI-CANVAS-TYPE0 magic at offset 0 (reject loose substring matches)
  const hasSai2Header = indexOfAscii(bytes, 'SAI-CANVAS-TYPE0', 32) === 0;
  if (!hasSai2Header || bytes.byteLength < 64) {
    throw new SourceProjectVerificationError(
      'INVALID_SAI2_SIGNATURE',
      'Invalid SAI2 file: missing SAI-CANVAS-TYPE0 binary canvas header.',
      '無効なSAI2ファイルです: SAI2固有のバイナリヘッダ（SAI-CANVAS-TYPE0）が確認できませんでした。',
    );
  }

  // SAI2's proprietary binary format is undocumented and its layer table is not parsed.
  // Report insufficient_evidence honestly instead of fabricating layerCount: 2.
  return {
    verificationStrength: 'insufficient_evidence',
    layerCountVerified: false,
    layerCount: 0,
    verificationNote:
      'SAI2 header signature detected, but SAI2 binary layer structure is not parsed; layer count is unverified.',
  };
}

/**
 * Verifies a local source working project file (.psd, .clip, .procreate, .kra, .sai2, .af)
 * 100% client-side in memory and immediately releases the raw binary buffer.
 * Never persists or transmits the working project file itself.
 */
export async function verifySourceProjectFile(
  file: SourceProjectFileLike,
): Promise<SourceProjectVerificationResult> {
  const lowerName = (file.name || '').toLowerCase().trim();
  let expectedFormat: SourceProjectFormat | null = null;
  if (lowerName.endsWith('.psd')) expectedFormat = 'PSD';
  else if (lowerName.endsWith('.clip')) expectedFormat = 'CLIP';
  else if (lowerName.endsWith('.procreate')) expectedFormat = 'PROCREATE';
  else if (lowerName.endsWith('.kra')) expectedFormat = 'KRA';
  else if (lowerName.endsWith('.sai2')) expectedFormat = 'SAI2';
  else if (
    lowerName.endsWith('.af') ||
    lowerName.endsWith('.afdesign') ||
    lowerName.endsWith('.afphoto')
  ) {
    expectedFormat = 'AF';
  }

  if (!expectedFormat) {
    throw new SourceProjectVerificationError(
      'UNSUPPORTED_SOURCE_FORMAT',
      'Unsupported source project format. Please select a genuine .psd, .clip, .procreate, .kra, .sai2, or Affinity (.af/.afdesign/.afphoto) working file.',
      '未対応の作業データ形式です。.psd / .clip / .procreate / .kra / .sai2 / .af（Affinity）のいずれかの作業ファイルを選択してください。',
    );
  }

  if (typeof file.size === 'number' && file.size > MAX_SOURCE_PROJECT_BYTES) {
    throw new SourceProjectVerificationError(
      'OVERSIZED_SOURCE_FILE',
      `Source project file exceeds the safe local verification limit (${Math.round(MAX_SOURCE_PROJECT_BYTES / (1024 * 1024))} MiB).`,
      `作業データファイルがローカル検証の安全上限（${Math.round(MAX_SOURCE_PROJECT_BYTES / (1024 * 1024))} MiB）を超えています。`,
    );
  }

  const buffer: ArrayBuffer = await file.arrayBuffer();
  const bytes: Uint8Array = new Uint8Array(buffer);
  const fileSizeBytes = bytes.byteLength;

  try {
    if (fileSizeBytes === 0) {
      throw new SourceProjectVerificationError(
        'EMPTY_SOURCE_FILE',
        'Source project file is empty.',
        '作業データファイルが空です。',
      );
    }

    if (fileSizeBytes > MAX_SOURCE_PROJECT_BYTES) {
      throw new SourceProjectVerificationError(
        'OVERSIZED_SOURCE_FILE',
        `Source project file exceeds the safe local verification limit (${Math.round(MAX_SOURCE_PROJECT_BYTES / (1024 * 1024))} MiB).`,
        `作業データファイルがローカル検証の安全上限（${Math.round(MAX_SOURCE_PROJECT_BYTES / (1024 * 1024))} MiB）を超えています。`,
      );
    }

    // Reject renamed flat images immediately
    if (isSpoofedFlatImage(bytes)) {
      throw new SourceProjectVerificationError(
        'SPOOFED_FLAT_IMAGE_EXTENSION',
        'Rejected: This file is a flat image (PNG/JPEG/WebP/GIF/BMP) renamed to a project extension. Genuine working project data is required.',
        '拒絶されました: 1枚絵画像（PNG/JPEG/WebP等）の拡張子を偽装したファイルは使用できません。本物の作業データを選択してください。',
      );
    }

    let outcome: FormatVerificationOutcome;

    if (expectedFormat === 'PSD') {
      const psd = verifyPsdStructure(bytes);
      outcome = {
        verificationStrength: 'structurally_verified',
        layerCountVerified: true,
        layerCount: psd.layerCount,
        width: psd.width,
        height: psd.height,
        verificationNote: `PSD/PSB header and layer records parsed (${psd.layerCount} layers with >= 2 active pixel layers).`,
      };
    } else if (expectedFormat === 'CLIP') {
      outcome = verifyClipStructure(bytes);
    } else if (expectedFormat === 'PROCREATE' || expectedFormat === 'KRA') {
      outcome = verifyZipProjectStructure(bytes, expectedFormat);
    } else if (expectedFormat === 'SAI2') {
      outcome = verifySai2Structure(bytes);
    } else {
      outcome = verifyAffinityStructure(bytes);
    }

    // Compute raw SHA-256 for automatic Protocol v3 evidenceHashes (CBOR key 16) binding
    const sourceFileSha256 = await sha256(bytes);

    // Compute one-way salted SHA-256 commitment hash of the working file
    const salt = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(salt);
    }
    const combined = new Uint8Array(bytes.byteLength + salt.byteLength);
    combined.set(bytes, 0);
    combined.set(salt, bytes.byteLength);
    const digest = await sha256(combined);
    const sourceCommitmentHash = bytesToHex(digest);

    const rawBase = (file.name || 'working-project').split(/[\\/]/).pop() ?? 'working-project';
    const sanitizedBasename = rawBase.replace(/[\r\n\t\0]/g, '').trim().slice(0, 96) || 'working-project';

    return {
      verified: true,
      projectFormat: expectedFormat,
      verificationStrength: outcome.verificationStrength,
      layerCountVerified: outcome.layerCountVerified,
      layerCount: outcome.layerCount,
      sourceCommitmentHash,
      sourceFileSha256,
      sanitizedBasename,
      width: outcome.width,
      height: outcome.height,
      fileSizeBytes,
      verificationNote: outcome.verificationNote,
    };
  } finally {
    // Raw project bytes and buffer go out of scope here and are never persisted or transmitted.
  }
}

export function formatSourceProjectError(err: unknown, locale: 'ja' | 'en' = 'en'): string | null {
  if (err instanceof SourceProjectVerificationError) {
    return locale === 'ja' ? err.reasonMessageJa : err.message;
  }
  return null;
}

/**
 * Encodes lightweight source-project verification metadata into a compact manifest tag
 * so it is cryptographically signed inside Ed25519 proofs without storing any raw project data.
 */
export function buildSourceProjectProofTag(info: SourceProjectVerificationResult): string {
  return `chm-src:${info.projectFormat}:${info.layerCount}:${info.sourceCommitmentHash.slice(0, 16)}`;
}

export interface ParsedSourceProjectBadge {
  projectFormat: SourceProjectFormat;
  layerCount: number;
  layerCountVerified: boolean;
  verificationStrength: SourceVerificationStrength;
  commitmentHashPrefix: string;
}

function inferVerificationStrengthFromTag(
  format: SourceProjectFormat,
  layerCount: number,
  explicitCode?: string,
): { verificationStrength: SourceVerificationStrength; layerCountVerified: boolean } {
  if (explicitCode === 'sv') {
    return { verificationStrength: 'structurally_verified', layerCountVerified: layerCount > 0 };
  }
  if (explicitCode === 'pv') {
    return { verificationStrength: 'partially_verified', layerCountVerified: false };
  }
  if (explicitCode === 'ie') {
    return { verificationStrength: 'insufficient_evidence', layerCountVerified: false };
  }
  if (format === 'PSD' && layerCount >= 2) {
    return { verificationStrength: 'structurally_verified', layerCountVerified: true };
  }
  if (format === 'KRA' && layerCount >= 2) {
    return { verificationStrength: 'structurally_verified', layerCountVerified: true };
  }
  if (format === 'SAI2') {
    return { verificationStrength: 'insufficient_evidence', layerCountVerified: false };
  }
  return { verificationStrength: 'partially_verified', layerCountVerified: false };
}

export function parseSourceProjectProofTag(tags?: string[]): ParsedSourceProjectBadge | null {
  if (!tags || tags.length === 0) return null;
  for (const tag of tags) {
    const m =
      /^chm-src:(PSD|CLIP|PROCREATE|KRA|SAI2|AF):(\d+):([0-9a-f]{8,64})(?::(sv|pv|ie))?$/i.exec(
        tag.trim(),
      );
    if (m) {
      const projectFormat = m[1].toUpperCase() as SourceProjectFormat;
      const layerCount = Number(m[2]);
      const { verificationStrength, layerCountVerified } = inferVerificationStrengthFromTag(
        projectFormat,
        layerCount,
        m[4]?.toLowerCase(),
      );
      return {
        projectFormat,
        layerCount,
        layerCountVerified,
        verificationStrength,
        commitmentHashPrefix: m[3].toLowerCase(),
      };
    }
  }
  return null;
}
