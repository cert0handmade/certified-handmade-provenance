import zlib from 'node:zlib';
import { encode as encodePng } from 'fast-png';
import { describe, expect, it } from 'vitest';
import {
  AffinityFormatError,
  extractAffinityMember,
  isAffinityContainer,
  parseAffinityContainer,
  readAffinityDocumentMetrics,
} from '../../src/core/parsers/affinityFormat';
import { AffinityProjectParser } from '../../src/core/parsers/affinityParser';
import { ProjectParseError } from '../../src/core/parsers/base';
import {
  buildSourceProjectProofTag,
  parseSourceProjectProofTag,
  verifySourceProjectFile,
} from '../../src/core/security/sourceProjectVerifier';

const INF_TAG = 0x666e4923;
const FT4_TAG = 0x34544623;
const FIL_TAG = 0x6c694623;
const PROT_TAG = 0x746f7250;
const PRSN_TAG = 0x5072736e;

function makePreviewPng(width = 320, height = 200): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 240;
    data[i + 1] = 236;
    data[i + 2] = 225;
    data[i + 3] = 255;
  }
  return encodePng({ width, height, data, depth: 8, channels: 4 });
}

/** Builds a `doc.dat` tree with an `SprB` canvas record and `Visi` object records. */
function makeDocDat(
  width: number,
  height: number,
  objectCount: number,
  hidden: number[] = [],
): Uint8Array {
  const parts: Uint8Array[] = [];
  const push = (bytes: number[]) => parts.push(Uint8Array.from(bytes));
  const pushAscii = (text: string) => parts.push(new TextEncoder().encode(text));

  // Inner document magic + persona + software banner, mirroring real files.
  push([0x00, 0xff, 0x4b, 0x53, 0x02, 0x00]);
  pushAscii('sreP');
  push([0x01, 0x00]);
  pushAscii('Affinity Designer');
  push([0x00]);
  pushAscii('MacOS');
  push([0x00]);

  // SprB: tag + 16 reserved bytes, then little-endian f64 width/height.
  const sprb = new Uint8Array(36);
  sprb.set([0x42, 0x72, 0x70, 0x53], 0); // "BrpS"
  new DataView(sprb.buffer).setFloat64(20, width, true);
  new DataView(sprb.buffer).setFloat64(28, height, true);
  parts.push(sprb);

  for (let i = 0; i < objectCount; i += 1) {
    // Visi: tag + visibility byte, exactly as observed in real `doc.dat` trees.
    push([0x69, 0x73, 0x69, 0x56, hidden.includes(i) ? 0x00 : 0x01]);
  }

  const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function canZstdCompress(): boolean {
  return typeof (zlib as unknown as { zstdCompressSync?: unknown }).zstdCompressSync === 'function';
}

function zstdCompress(bytes: Uint8Array): Uint8Array {
  const compress = (zlib as unknown as { zstdCompressSync: (input: Uint8Array) => Buffer })
    .zstdCompressSync;
  return new Uint8Array(compress(bytes));
}

interface BuildOptions {
  docDat: Uint8Array;
  preview?: Uint8Array | null;
  version?: number;
  compress?: boolean;
  magic?: number[];
  fileName?: string;
  includeDocDat?: boolean;
}

function buildAffinityFile(options: BuildOptions): Uint8Array {
  const version = options.version ?? 11;
  const preview = options.preview === undefined ? makePreviewPng() : options.preview;
  const useCompression = options.compress ?? false;
  const docDatPayload = useCompression ? zstdCompress(options.docDat) : options.docDat;
  const compression = useCompression ? 2 : 0;

  const headerLength = version > 7 ? 72 : 64;
  const docDatOffset = headerLength;
  const payloadLength = 4 + docDatPayload.byteLength; // "#Fil" + payload
  const previewOffset = docDatOffset + payloadLength;
  const fatOffset = previewOffset + (preview ? preview.byteLength : 0);

  // ---- FAT block ----
  const nameBytes = new TextEncoder().encode(options.includeDocDat === false ? 'previews.dat' : 'doc.dat');
  const fatEntryLength = 4 + 1 + 8 * 3 + 4 + 1 + 4 + 4 + 2 + nameBytes.byteLength;
  const fatLength = 4 + 8 * 5 + 4 * 3 + 2 + 1 + fatEntryLength;
  const total = fatOffset + fatLength;

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  const bytes = options.magic ?? [0x00, 0xff, 0x4b, 0x41];
  out.set(bytes.slice(0, 4), 0);

  let p = 4;
  view.setUint16(p, version, true);
  p += 2;
  view.setUint16(p, 0, true);
  p += 2;
  view.setUint32(p, PRSN_TAG, true);
  p += 4;
  view.setUint32(p, INF_TAG, true);
  p += 4;
  view.setBigUint64(p, BigInt(fatOffset), true);
  p += 8;
  view.setBigUint64(p, BigInt(previewOffset), true);
  p += 8;
  view.setBigUint64(p, BigInt(payloadLength), true);
  p += 8;
  view.setBigUint64(p, 0n, true);
  p += 8;
  view.setBigUint64(p, 1750000000n, true); // creation date
  p += 8;
  view.setUint32(p, 7, true); // revision
  p += 4;
  view.setUint32(p, 1, true);
  p += 4;
  if (version > 7) {
    view.setUint32(p, PROT_TAG, true);
    p += 4;
    view.setUint32(p, 9, true);
    p += 4;
  }

  // ---- doc.dat member payload ----
  expect(p).toBe(docDatOffset);
  view.setUint32(docDatOffset, FIL_TAG, true);
  out.set(docDatPayload, docDatOffset + 4);
  if (preview) out.set(preview, previewOffset);

  // ---- FAT block ----
  let f = fatOffset;
  view.setUint32(f, FT4_TAG, true);
  f += 4;
  view.setBigUint64(f, 0n, true); // next
  f += 8;
  view.setBigUint64(f, 1750000000n, true);
  f += 8;
  view.setBigUint64(f, 0n, true);
  f += 8;
  view.setBigUint64(f, 0n, true);
  f += 8;
  view.setBigUint64(f, 0n, true);
  f += 8;
  view.setUint32(f, 1, true); // files_count
  f += 4;
  view.setUint32(f, 0, true);
  f += 4;
  view.setUint32(f, 0, true);
  f += 4;
  view.setUint16(f, 0, true); // dirs_count
  f += 2;
  view.setUint8(f, 0);
  f += 1;

  view.setUint32(f, 1, true); // id
  f += 4;
  view.setUint8(f, 0); // flag 0 -> named file
  f += 1;
  view.setBigUint64(f, BigInt(docDatOffset), true);
  f += 8;
  view.setBigUint64(f, BigInt(options.docDat.byteLength), true);
  f += 8;
  view.setBigUint64(f, BigInt(docDatPayload.byteLength), true);
  f += 8;
  view.setUint32(f, 0, true); // crc32
  f += 4;
  view.setUint8(f, compression);
  f += 1;
  f += 4; // unknown (tag != #FAT)
  f += 4; // unknown (tag == #FT4)
  view.setUint16(f, nameBytes.byteLength, true);
  f += 2;
  out.set(nameBytes, f);
  f += nameBytes.byteLength;

  expect(f).toBe(total);
  return out;
}

function toFile(name: string, bytes: Uint8Array) {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return {
    name,
    size: bytes.byteLength,
    slice: (start = 0, end = bytes.byteLength) => new Blob([buffer.slice(start, end)]),
    arrayBuffer: async () => buffer,
  };
}

describe('Affinity (.af) container reader', () => {
  it('parses the archive header, FAT chain and doc.dat member', () => {
    const docDat = makeDocDat(1200, 800, 4, [2]);
    const file = buildAffinityFile({ docDat });

    expect(isAffinityContainer(file)).toBe(true);
    const container = parseAffinityContainer(file);
    expect(container.version).toBe(11);
    expect(container.classTag).toBe(PRSN_TAG);
    expect(container.files).toHaveLength(1);
    expect(container.docDat?.name).toBe('doc.dat');

    const extracted = extractAffinityMember(file, container.docDat!);
    expect(extracted.byteLength).toBe(docDat.byteLength);

    const metrics = readAffinityDocumentMetrics(extracted);
    expect(metrics).not.toBeNull();
    expect(metrics?.width).toBe(1200);
    expect(metrics?.height).toBe(800);
    expect(metrics?.objectCount).toBe(4);
    expect(metrics?.visibleObjectCount).toBe(3);
    expect(metrics?.software).toBe('Affinity Designer');
  });

  it('rejects a file without the Affinity archive signature', () => {
    const file = buildAffinityFile({ docDat: makeDocDat(64, 64, 2), magic: [0x89, 0x50, 0x4e, 0x47] });
    expect(isAffinityContainer(file)).toBe(false);
    expect(() => parseAffinityContainer(file)).toThrowError(AffinityFormatError);
    try {
      parseAffinityContainer(file);
    } catch (error) {
      expect((error as AffinityFormatError).code).toBe('INVALID_CONTAINER_MAGIC');
    }
  });

  it('rejects an unsupported archive version', () => {
    const file = buildAffinityFile({ docDat: makeDocDat(64, 64, 2), version: 3 });
    try {
      parseAffinityContainer(file);
      throw new Error('expected parseAffinityContainer to throw');
    } catch (error) {
      expect((error as AffinityFormatError).code).toBe('UNSUPPORTED_CONTAINER_VERSION');
    }
  });

  it.skipIf(!canZstdCompress())('decompresses zstd doc.dat payloads', () => {
    const docDat = makeDocDat(900, 600, 3);
    const file = buildAffinityFile({ docDat, compress: true });
    const container = parseAffinityContainer(file);
    expect(container.docDat?.compression).toBe(2);
    const extracted = extractAffinityMember(file, container.docDat!);
    expect(extracted.byteLength).toBe(docDat.byteLength);
    expect(readAffinityDocumentMetrics(extracted)?.width).toBe(900);
  });
});

describe('AffinityProjectParser', () => {
  const parser = new AffinityProjectParser();

  it('accepts .af, .afdesign, .afphoto and .afpub extensions', () => {
    for (const name of ['poster.af', 'icon.AFDESIGN', 'photo.afphoto', 'zine.afpub']) {
      expect(parser.canParse(name)).toBe(true);
    }
    expect(parser.canParse('poster.psd')).toBe(false);
  });

  it('reports real canvas size, object counts and Affinity signature', async () => {
    const file = buildAffinityFile({ docDat: makeDocDat(1920, 1080, 6, [1, 4]) });
    const result = await parser.inspect(toFile('lineart.af', file) as never);

    expect(result.format).toBe('AF');
    expect(result.softwareSignature).toContain('Affinity Designer');
    expect(result.magicNumberValid).toBe(true);
    expect(result.layerMetrics.canvas_width).toBe(1920);
    expect(result.layerMetrics.canvas_height).toBe(1080);
    expect(result.layerMetrics.layer_count).toBe(6);
    expect(result.layerMetrics.visible_layer_count).toBe(4);
    expect(result.layerMetrics.has_multi_layer_structure).toBe(true);
    expect(result.layers).toHaveLength(6);
    expect(result.layers[1].visible).toBe(false);
    expect(result.sourceProjectSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('labels .afdesign and .afphoto documents with their own format', async () => {
    const file = buildAffinityFile({ docDat: makeDocDat(800, 800, 3) });
    const design = await parser.inspect(toFile('mark.afdesign', file) as never);
    const photo = await parser.inspect(toFile('retouch.afphoto', file) as never);
    expect(design.format).toBe('AFDESIGN');
    expect(photo.format).toBe('AFPHOTO');
  });

  it('merges to the lossless preview bitmap embedded in the document', async () => {
    const preview = makePreviewPng(320, 200);
    const file = buildAffinityFile({ docDat: makeDocDat(1600, 1000, 2), preview });
    const inspection = await parser.inspect(toFile('art.af', file) as never);
    const merged = await parser.mergeToPng(toFile('art.af', file) as never, inspection);

    expect(merged.mergedPngBytes.byteLength).toBe(preview.byteLength);
    expect(merged.width).toBe(320);
    expect(merged.height).toBe(200);
    expect(merged.mergedImageSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rejects renamed files that only claim an Affinity extension', async () => {
    const png = makePreviewPng(64, 64);
    await expect(parser.inspect(toFile('fake.af', png) as never)).rejects.toBeInstanceOf(
      ProjectParseError,
    );
  });

  it('rejects containers without a doc.dat document payload', async () => {
    const file = buildAffinityFile({
      docDat: makeDocDat(500, 500, 2),
      includeDocDat: false,
    });
    await expect(parser.inspect(toFile('empty.af', file) as never)).rejects.toMatchObject({
      code: 'MISSING_AFFINITY_DOCUMENT',
    });
  });
});

describe('Affinity source project verification', () => {
  it('verifies .af working files and reports canvas size and object count', async () => {
    const file = buildAffinityFile({ docDat: makeDocDat(2400, 1600, 5) });
    const result = await verifySourceProjectFile(toFile('cover.af', file) as never);
    expect(result.verified).toBe(true);
    expect(result.projectFormat).toBe('AF');
    expect(result.verificationStrength).toBe('partially_verified');
    expect(result.layerCountVerified).toBe(false);
    expect(result.layerCount).toBe(0);
    expect(result.width).toBe(2400);
    expect(result.height).toBe(1600);
    expect(result.sanitizedBasename).toBe('cover.af');
    expect(result.sourceFileSha256).toBeInstanceOf(Uint8Array);
  });

  it('encodes and parses AF source-project proof tags', () => {
    const tag = buildSourceProjectProofTag({
      verified: true,
      projectFormat: 'AF',
      verificationStrength: 'partially_verified',
      layerCountVerified: false,
      layerCount: 0,
      sourceCommitmentHash: 'abcdef0123456789'.repeat(4),
      sourceFileSha256: new Uint8Array(32),
      sanitizedBasename: 'cover.af',
      width: 2400,
      height: 1600,
      fileSizeBytes: 1024,
    });
    expect(tag.startsWith('chm-src:AF:0:')).toBe(true);
    const parsed = parseSourceProjectProofTag([tag]);
    expect(parsed?.projectFormat).toBe('AF');
    expect(parsed?.layerCount).toBe(0);
    expect(parsed?.verificationStrength).toBe('partially_verified');
    expect(parsed?.layerCountVerified).toBe(false);
  });

  it('rejects flat images renamed to .af', async () => {
    const png = makePreviewPng(48, 48);
    await expect(verifySourceProjectFile(toFile('spoof.af', png) as never)).rejects.toMatchObject({
      reasonCode: 'SPOOFED_FLAT_IMAGE_EXTENSION',
    });
  });
});
