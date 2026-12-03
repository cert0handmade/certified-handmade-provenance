import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import {
  RESOURCE_BUDGET,
  ResourceBudgetError,
  chargeBudget,
  rasterByteLength,
  type ScannerResourceBudget,
} from '../../src/core/scanner/resourceBudget';
import { extractImagesFromZip, inspectZipArchive } from '../../src/core/scanner/zipImport';
import {
  decodePngToCanonicalRgba8,
  encodeCanonicalRgba8ToPng,
  readEncodedImageDimensions,
  readJpegDimensions,
} from '../../src/core/image/pngCodec';
import { decodeRasterNode } from '../../src/core/scanner/nodeImage';

// ---------------------------------------------------------------------------
// Small deterministic fixture builders (all fixtures are < 100 KB).
// ---------------------------------------------------------------------------

const utf8 = new TextEncoder();

function zeroBytes(length: number): Uint8Array {
  return new Uint8Array(length);
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function u16le(value: number): Uint8Array {
  return new Uint8Array([value & 0xff, (value >>> 8) & 0xff]);
}

function u32le(value: number): Uint8Array {
  return new Uint8Array([
    value & 0xff,
    (value >>> 8) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 24) & 0xff,
  ]);
}

function u16be(value: number): Uint8Array {
  return new Uint8Array([(value >>> 8) & 0xff, value & 0xff]);
}

function u32be(value: number): Uint8Array {
  return new Uint8Array([
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff,
  ]);
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    let c = (crc ^ byte) & 0xff;
    for (let bit = 0; bit < 8; bit++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = utf8.encode(type);
  return concat(u32be(data.length), typeBytes, data, u32be(crc32(concat(typeBytes, data))));
}

function makePng(options: {
  width: number;
  height: number;
  bitDepth?: number;
  colorType?: number;
  idatRaw?: Uint8Array;
  text?: { keyword: string; value: string };
}): Uint8Array {
  const bitDepth = options.bitDepth ?? 8;
  const colorType = options.colorType ?? 6;
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 1;
  const raw =
    options.idatRaw ??
    (() => {
      const rowBytes = Math.ceil((options.width * channels * bitDepth) / 8) + 1;
      return new Uint8Array(rowBytes * options.height);
    })();
  const ihdr = concat(
    u32be(options.width),
    u32be(options.height),
    new Uint8Array([bitDepth, colorType, 0, 0, 0]),
  );
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
  ];
  if (options.text) {
    parts.push(
      pngChunk('tEXt', concat(utf8.encode(options.text.keyword), new Uint8Array([0]), utf8.encode(options.text.value))),
    );
  }
  parts.push(pngChunk('IDAT', new Uint8Array(zlib.deflateSync(raw))), pngChunk('IEND', new Uint8Array(0)));
  return concat(...parts);
}

interface ZipFixtureEntry {
  name: string;
  data: Uint8Array;
  declaredUncompressed?: number;
  /** Trailing padding that inflates no bytes but raises the compressed size. */
  padCompressed?: number;
}

function buildZip(entries: ZipFixtureEntry[]): Uint8Array {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBytes = utf8.encode(entry.name);
    const padded = zeroBytes(entry.padCompressed ?? 0);
    const compressed = new Uint8Array([...zlib.deflateRawSync(entry.data), ...padded]);
    const declared = entry.declaredUncompressed ?? entry.data.length;
    const local = concat(
      u32le(0x04034b50),
      u16le(20),
      u16le(0x0800),
      u16le(8),
      u16le(0),
      u16le(0),
      u32le(0),
      u32le(compressed.length),
      u32le(declared),
      u16le(nameBytes.length),
      u16le(0),
      nameBytes,
      compressed,
    );
    const central = concat(
      u32le(0x02014b50),
      u16le(20),
      u16le(20),
      u16le(0x0800),
      u16le(8),
      u16le(0),
      u16le(0),
      u32le(0),
      u32le(compressed.length),
      u32le(declared),
      u16le(nameBytes.length),
      u16le(0),
      u16le(0),
      u16le(0),
      u16le(0),
      u32le(0),
      u32le(offset),
      nameBytes,
    );
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const centralDirectory = concat(...centrals);
  const eocd = concat(
    u32le(0x06054b50),
    u16le(0),
    u16le(0),
    u16le(entries.length),
    u16le(entries.length),
    u32le(centralDirectory.length),
    u32le(offset),
    u16le(0),
  );
  return concat(...locals, centralDirectory, eocd);
}

function buildZip64WithEntryCount(count: number): Uint8Array {
  const eocd64 = concat(
    u32le(0x06064b50),
    new Uint8Array(8), // size of remaining ZIP64 EOCD record
    u16le(45),
    u16le(45),
    u32le(0), // this disk
    u32le(0), // central directory disk
    new Uint8Array(8), // entries on disk (overwritten below)
    new Uint8Array(8), // total entries (overwritten below)
    new Uint8Array(8), // central directory size
    new Uint8Array(8), // central directory offset
  );
  const view = new DataView(eocd64.buffer, eocd64.byteOffset, eocd64.byteLength);
  view.setUint32(24, count, true);
  view.setUint32(32, count, true);
  const locator = concat(
    u32le(0x07064b50),
    u32le(0),
    new Uint8Array(8), // ZIP64 EOCD offset = 0
    u32le(1),
  );
  const eocd = concat(
    u32le(0x06054b50),
    u16le(0),
    u16le(0),
    u16le(0xffff),
    u16le(0xffff),
    u32le(0xffffffff),
    u32le(0xffffffff),
    u16le(0),
  );
  return concat(eocd64, locator, eocd);
}

const tinyPng = encodeCanonicalRgba8ToPng({
  width: 2,
  height: 2,
  data: new Uint8Array(16).fill(255),
});

function budgetWith(overrides: Partial<ScannerResourceBudget>): ScannerResourceBudget {
  return { ...RESOURCE_BUDGET, ...overrides };
}

// ---------------------------------------------------------------------------

describe('resource budget primitives', () => {
  it('rejects overflowing raster arithmetic and over-limit charges', () => {
    expect(rasterByteLength(4, 4)).toBe(64);
    expect(() => rasterByteLength(0, 4)).toThrow(ResourceBudgetError);
    expect(() => rasterByteLength(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)).toThrow(
      /overflow/,
    );
    expect(chargeBudget(0, 10, 20, 'batch-bytes', 'test')).toBe(10);
    expect(() => chargeBudget(15, 10, 20, 'batch-bytes', 'test')).toThrow(/budget/);
  });
});

describe('ZIP resource accounting', () => {
  it('rejects a declared size that its deflate stream cannot produce, before allocation', () => {
    // 114-byte archive declaring 32 MB of payload; fflate would allocate the
    // declared buffer up-front.
    const lying = buildZip([
      { name: 'a.png', data: new Uint8Array(64).fill(0x41), declaredUncompressed: 32 * 1024 * 1024 },
    ]);
    expect(lying.byteLength).toBeLessThan(1024);
    expect(() => extractImagesFromZip(lying)).toThrow(ResourceBudgetError);
    try {
      inspectZipArchive(lying);
      throw new Error('expected rejection');
    } catch (error) {
      expect((error as ResourceBudgetError).code).toBe('archive-ratio');
    }
  });

  it('does not trust a declared size the stream cannot produce', () => {
    // Declares 10 bytes but deflates to a full PNG: must not silently truncate.
    const lyingSmall = buildZip([
      { name: 'small.png', data: tinyPng, declaredUncompressed: 10 },
    ]);
    expect(() => extractImagesFromZip(lyingSmall)).toThrow(
      /produces more bytes|size mismatch/i,
    );

    // Declares 32 MB, pads the deflate stream to ~32 KB (so the 1032:1
    // plausibility check passes) but emits only a tiny PNG. fflate's
    // unzipSync would allocate the full 32 MB up-front; streaming must not.
    const lyingLarge = buildZip([
      {
        name: 'large.png',
        data: tinyPng,
        declaredUncompressed: 32 * 1024 * 1024,
        padCompressed: 32 * 1024,
      },
    ]);
    expect(lyingLarge.byteLength).toBeLessThan(64 * 1024);
    expect(() => extractImagesFromZip(lyingLarge)).toThrow(/size mismatch/i);
  });

  it('counts every entry, not only images, against the entry budget', () => {
    const manyTextEntries = Object.fromEntries(
      Array.from({ length: RESOURCE_BUDGET.archiveMaxEntries + 1 }, (_, index) => [
        `note-${index}.txt`,
        utf8.encode('x'),
      ]),
    );
    const archive = zipSync(manyTextEntries);
    expect(archive.byteLength).toBeLessThan(200 * 1024);
    expect(() => extractImagesFromZip(archive)).toThrow(/too many entries/i);
  });

  it('rejects duplicate entry names instead of silently keeping the last one', () => {
    const duplicate = buildZip([
      { name: 'same.png', data: tinyPng },
      { name: 'same.png', data: tinyPng },
    ]);
    try {
      extractImagesFromZip(duplicate);
      throw new Error('expected rejection');
    } catch (error) {
      expect((error as ResourceBudgetError).code).toBe('archive-duplicate');
    }
  });

  it('rejects nested archives instead of silently skipping them', () => {
    const nested = zipSync({
      'art/a.png': tinyPng,
      'inner.zip': new Uint8Array([1, 2, 3]),
    });
    expect(() => extractImagesFromZip(nested)).toThrow(/Nested archive/i);
  });

  it('rejects malformed and truncated archives', () => {
    const valid = buildZip([{ name: 'a.png', data: tinyPng }]);
    expect(() => extractImagesFromZip(valid.slice(0, valid.length - 30))).toThrow(
      /end-of-central-directory|truncated|malformed/i,
    );

    const badCentralSignature = new Uint8Array(valid);
    const centralOffset = valid.length - 22 - 46 - 'a.png'.length;
    badCentralSignature[centralOffset] = 0;
    expect(() => extractImagesFromZip(badCentralSignature)).toThrow(/malformed/i);
  });

  it('enforces ZIP64 entry counts before walking the central directory', () => {
    const zip64 = buildZip64WithEntryCount(RESOURCE_BUDGET.archiveMaxEntries + 1);
    try {
      extractImagesFromZip(zip64);
      throw new Error('expected rejection');
    } catch (error) {
      expect((error as ResourceBudgetError).code).toBe('archive-entries');
    }
  });

  it('enforces per-entry and aggregate budgets with injected small budgets', () => {
    const archive = buildZip([
      { name: 'a.png', data: tinyPng },
      { name: 'b.png', data: tinyPng },
    ]);
    expect(() =>
      extractImagesFromZip(archive, budgetWith({ archiveMaxEntryBytes: 16, archiveMaxDecompressedBytes: 1024 })),
    ).toThrow(/entry exceeds/i);
    expect(() =>
      extractImagesFromZip(archive, budgetWith({ archiveMaxDecompressedBytes: 32 })),
    ).toThrow(/budget/i);
    expect(() => extractImagesFromZip(archive, budgetWith({ archiveMaxBytes: 16 }))).toThrow(
      /archive/i,
    );
  });

  it('still extracts valid images and skips non-image entries', () => {
    const archive = buildZip([
      { name: 'art/a.png', data: tinyPng },
      { name: 'notes.txt', data: utf8.encode('ignore me') },
    ]);
    const extracted = extractImagesFromZip(archive);
    expect(extracted).toHaveLength(1);
    expect(extracted[0]!.fileName).toBe('art/a.png');
  });
});

describe('PNG inflate and structure budget', () => {
  it('rejects an IDAT that inflates past the IHDR geometry (1x1 declaring 4 MB)', () => {
    const bomb = makePng({
      width: 1,
      height: 1,
      idatRaw: new Uint8Array(4 * 1024 * 1024),
    });
    expect(bomb.byteLength).toBeLessThan(16 * 1024);
    try {
      decodePngToCanonicalRgba8(bomb);
      throw new Error('expected rejection');
    } catch (error) {
      expect((error as ResourceBudgetError).code).toBe('png-inflate');
    }
  });

  it('rejects short and truncated image data', () => {
    expect(() =>
      decodePngToCanonicalRgba8(makePng({ width: 4, height: 4, idatRaw: new Uint8Array(5) })),
    ).toThrow(/truncated|inflate/i);
  });

  it('caps chunk count and ancillary text with injected budgets', () => {
    const png = makePng({ width: 1, height: 1 });
    expect(() => decodePngToCanonicalRgba8(png, budgetWith({ pngMaxChunks: 2 }))).toThrow(
      /chunks/i,
    );
    const textPng = makePng({
      width: 1,
      height: 1,
      text: { keyword: 'Comment', value: 'x'.repeat(4096) },
    });
    expect(() =>
      decodePngToCanonicalRgba8(textPng, budgetWith({ pngMaxTextBytes: 1024 })),
    ).toThrow(/metadata/i);
  });

  it('accepts valid PNGs at the default budget', () => {
    const png = makePng({ width: 2, height: 2 });
    const raster = decodePngToCanonicalRgba8(png);
    expect(raster.width).toBe(2);
    expect(raster.height).toBe(2);
    expect(raster.data).toHaveLength(16);
  });
});

describe('encoded image dimension pre-flight', () => {
  function jpegHeader(width: number, height: number): Uint8Array {
    return concat(
      new Uint8Array([0xff, 0xd8]),
      new Uint8Array([0xff, 0xc0]),
      u16be(17),
      new Uint8Array([8]),
      u16be(height),
      u16be(width),
      new Uint8Array([3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1]),
      new Uint8Array([0xff, 0xd9]),
    );
  }

  it('reads JPEG SOF dimensions without decoding pixels', () => {
    expect(readJpegDimensions(jpegHeader(320, 240))).toEqual({ width: 320, height: 240 });
  });

  it('rejects oversized JPEGs before jpeg-js allocates the frame', async () => {
    await expect(decodeRasterNode(jpegHeader(20000, 20000), 'huge.jpg')).rejects.toThrow(
      /exceed safety limits|pixel/i,
    );
  });

  it('parses WebP VP8X / VP8 / VP8L dimensions', () => {
    const vp8x = new Uint8Array(30);
    vp8x.set(utf8.encode('RIFF'), 0);
    vp8x.set(utf8.encode('WEBP'), 8);
    vp8x.set(utf8.encode('VP8X'), 12);
    new DataView(vp8x.buffer).setUint32(16, 10, true);
    // Canvas width-1 (24..26) = 1023, height-1 (27..29) = 639.
    vp8x[24] = 0xff;
    vp8x[25] = 0x03;
    vp8x[26] = 0x00;
    vp8x[27] = 0x7f;
    vp8x[28] = 0x02;
    vp8x[29] = 0x00;
    expect(readEncodedImageDimensions(vp8x)).toEqual({ format: 'webp', width: 1024, height: 640 });
  });
});
