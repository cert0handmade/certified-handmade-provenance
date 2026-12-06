import { zipSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  buildSourceProjectProofTag,
  formatSourceProjectError,
  MAX_SOURCE_PROJECT_BYTES,
  parseSourceProjectProofTag,
  SourceProjectVerificationError,
  verifySourceProjectFile,
} from '../../src/core/security/sourceProjectVerifier';

function buildMinimalValidPsd(
  layerCount = 3,
  width = 800,
  height = 600,
  emptyLayerIndices: number[] = [],
): Uint8Array {
  const layerRecs: Uint8Array[] = [];
  const layerChans: Uint8Array[] = [];
  for (let i = 0; i < layerCount; i++) {
    const isEmpty = emptyLayerIndices.includes(i);
    const lw = isEmpty ? 0 : 2;
    const lh = isEmpty ? 0 : 2;
    const chDataLen = 2 + lw * lh;
    const rec = new Uint8Array(18 + 4 * 6 + 16 + 12);
    const rv = new DataView(rec.buffer);
    rv.setInt32(0, 0, false);
    rv.setInt32(4, 0, false);
    rv.setInt32(8, lh, false);
    rv.setInt32(12, lw, false);
    rv.setUint16(16, 4, false);
    let p = 18;
    for (const cid of [0, 1, 2, -1]) {
      rv.setInt16(p, cid, false);
      rv.setUint32(p + 2, chDataLen, false);
      p += 6;
    }
    rec.set([0x38, 0x42, 0x49, 0x4d], p); // '8BIM'
    rec.set([0x6e, 0x6f, 0x72, 0x6d], p + 4); // 'norm'
    rec[p + 8] = 255; // opacity
    rec[p + 9] = 0; // clipping
    rec[p + 10] = 0; // flags
    rec[p + 11] = 0; // filler
    rv.setUint32(p + 12, 12, false); // extraDataLen
    rv.setUint32(p + 16, 0, false); // mask
    rv.setUint32(p + 20, 0, false); // blend ranges
    rec[p + 24] = 2;
    rec[p + 25] = 0x4c; // 'L'
    rec[p + 26] = 0x31 + i;
    layerRecs.push(rec);

    for (let c = 0; c < 4; c++) {
      const ch = new Uint8Array(chDataLen);
      if (lw * lh > 0) ch.fill(255, 2);
      layerChans.push(ch);
    }
  }
  const recsLen = layerRecs.reduce((s, r) => s + r.byteLength, 0);
  const chansLen = layerChans.reduce((s, c) => s + c.byteLength, 0);
  const layerInfoLen = 2 + recsLen + chansLen;
  const layerMaskLen = 4 + layerInfoLen;

  const bytes = new Uint8Array(26 + 4 + 4 + 4 + layerMaskLen);
  const view = new DataView(bytes.buffer);
  bytes.set([0x38, 0x42, 0x50, 0x53], 0); // '8BPS'
  view.setUint16(4, 1, false);
  view.setUint16(12, 4, false);
  view.setUint32(14, height, false);
  view.setUint32(18, width, false);
  view.setUint16(22, 8, false);
  view.setUint16(24, 3, false);
  view.setUint32(26, 0, false);
  view.setUint32(30, 0, false);
  view.setUint32(34, layerMaskLen, false);
  view.setUint32(38, layerInfoLen, false);
  view.setInt16(42, layerCount, false);
  let off = 44;
  for (const r of layerRecs) {
    bytes.set(r, off);
    off += r.byteLength;
  }
  for (const c of layerChans) {
    bytes.set(c, off);
    off += c.byteLength;
  }
  return bytes;
}

function buildMinimalValidClip(sqlitePageSize = 4096): Uint8Array {
  const prefix = new TextEncoder().encode('CSFCHUNK\0\0\0\0CHNKHead\0\0\0\0');
  const sqliteHeader = new Uint8Array(100);
  sqliteHeader.set(new TextEncoder().encode('SQLite format 3\0'), 0);
  const view = new DataView(sqliteHeader.buffer);
  view.setUint16(16, sqlitePageSize === 65536 ? 1 : sqlitePageSize, false);
  const schema = new TextEncoder().encode(
    'CREATE TABLE Canvas (MainId INT); CREATE TABLE Layer (LayerId INT, Name TEXT);',
  );
  const out = new Uint8Array(prefix.byteLength + sqliteHeader.byteLength + schema.byteLength);
  out.set(prefix, 0);
  out.set(sqliteHeader, prefix.byteLength);
  out.set(schema, prefix.byteLength + sqliteHeader.byteLength);
  return out;
}

function buildValidKritaZip(layerCount = 3, width = 1600, height = 1200): Uint8Array {
  const layersXml = Array.from(
    { length: layerCount },
    (_, i) => `<layer name="Layer ${i + 1}" nodetype="paintlayer" filename="layer${i + 1}" visible="1" opacity="255"/>`,
  ).join('\n');
  const maindocXml = `<?xml version="1.0" encoding="UTF-8"?>
<DOC xmlns="http://www.calligra.org/DTD/krita" kritaVersion="5.2.2">
  <IMAGE width="${width}" height="${height}" name="Artwork">
    <layers>
      ${layersXml}
    </layers>
  </IMAGE>
</DOC>`;
  return zipSync({
    mimetype: strToU8('application/x-krita'),
    'maindoc.xml': strToU8(maindocXml),
    'mergedimage.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  });
}

function buildValidProcreateZip(chunkCount = 4): Uint8Array {
  const files: Record<string, Uint8Array> = {
    'Document.archive': strToU8('bplist00\x00\x01ProcreateDocument'),
  };
  for (let i = 0; i < chunkCount; i++) {
    files[`uuid-layer-1/0~${i}.chunk`] = new Uint8Array([1, 2, 3, 4]);
  }
  return zipSync(files);
}

function makeFakeFile(name: string, bytes: Uint8Array, overrideSize?: number) {
  return {
    name,
    size: overrideSize ?? bytes.byteLength,
    async arrayBuffer() {
      return bytes.slice().buffer;
    },
  };
}

describe('sourceProjectVerifier', () => {
  it('verifies a valid multi-layer PSD as structurally_verified with verified layerCount', async () => {
    const psdBytes = buildMinimalValidPsd(4, 1920, 1080);
    const result = await verifySourceProjectFile(makeFakeFile('character_final.psd', psdBytes));

    expect(result.verified).toBe(true);
    expect(result.projectFormat).toBe('PSD');
    expect(result.verificationStrength).toBe('structurally_verified');
    expect(result.layerCountVerified).toBe(true);
    expect(result.layerCount).toBe(4);
    expect(result.width).toBe(1920);
    expect(result.height).toBe(1080);
    expect(result.sourceCommitmentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(result.sourceFileSha256).toBeInstanceOf(Uint8Array);
    expect(result.sourceFileSha256.byteLength).toBe(32);
    expect(result.sanitizedBasename).toBe('character_final.psd');
    // Ensure no raw binary fields exist on the returned object (safe for Google Drive / IndexedDB metadata)
    expect(Object.keys(result)).not.toContain('bytes');
    expect(Object.keys(result)).not.toContain('rawBytes');
    expect(Object.keys(result)).not.toContain('buffer');
    expect(Object.keys(result)).not.toContain('file');

    const tag = buildSourceProjectProofTag(result);
    const parsed = parseSourceProjectProofTag(['original', tag]);
    expect(parsed).toEqual({
      projectFormat: 'PSD',
      layerCount: 4,
      layerCountVerified: true,
      verificationStrength: 'structurally_verified',
      commitmentHashPrefix: result.sourceCommitmentHash.slice(0, 16),
    });
  });

  it('verifies a valid Krita (.kra) ZIP archive by parsing maindoc.xml <layer> elements', async () => {
    const kraBytes = buildValidKritaZip(3, 1600, 1200);
    const result = await verifySourceProjectFile(makeFakeFile('painting.kra', kraBytes));

    expect(result.verified).toBe(true);
    expect(result.projectFormat).toBe('KRA');
    expect(result.verificationStrength).toBe('structurally_verified');
    expect(result.layerCountVerified).toBe(true);
    expect(result.layerCount).toBe(3);
    expect(result.width).toBe(1600);
    expect(result.height).toBe(1200);
  });

  it('rejects a single-layer Krita (.kra) file', async () => {
    const singleLayerKra = buildValidKritaZip(1, 800, 600);
    await expect(
      verifySourceProjectFile(makeFakeFile('single.kra', singleLayerKra)),
    ).rejects.toMatchObject({ reasonCode: 'KRA_SINGLE_LAYER_REJECTED' });
  });

  it('verifies a valid CLIP (.clip) file as partially_verified without fabricating layerCount', async () => {
    const clipBytes = buildMinimalValidClip(4096);
    const result = await verifySourceProjectFile(makeFakeFile('illustration.clip', clipBytes));

    expect(result.verified).toBe(true);
    expect(result.projectFormat).toBe('CLIP');
    expect(result.verificationStrength).toBe('partially_verified');
    expect(result.layerCountVerified).toBe(false);
    expect(result.layerCount).toBe(0);
    expect(result.sourceCommitmentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rejects a CLIP file with an invalid SQLite 3 page size header', async () => {
    const badClip = buildMinimalValidClip(1234); // not a power of 2
    await expect(
      verifySourceProjectFile(makeFakeFile('corrupt.clip', badClip)),
    ).rejects.toMatchObject({ reasonCode: 'INVALID_CLIP_SQLITE_HEADER' });
  });

  it('verifies a valid Procreate (.procreate) ZIP as partially_verified without treating tile chunks as layers', async () => {
    const procreateBytes = buildValidProcreateZip(6);
    const result = await verifySourceProjectFile(
      makeFakeFile('sketch.procreate', procreateBytes),
    );

    expect(result.verified).toBe(true);
    expect(result.projectFormat).toBe('PROCREATE');
    expect(result.verificationStrength).toBe('partially_verified');
    expect(result.layerCountVerified).toBe(false);
    expect(result.layerCount).toBe(0);
  });

  it('reports SAI2 as insufficient_evidence without fabricating layerCount', async () => {
    const sai2Bytes = new Uint8Array(128);
    sai2Bytes.set(new TextEncoder().encode('SAI-CANVAS-TYPE0'), 0);
    const result = await verifySourceProjectFile(makeFakeFile('lineart.sai2', sai2Bytes));

    expect(result.verified).toBe(true);
    expect(result.projectFormat).toBe('SAI2');
    expect(result.verificationStrength).toBe('insufficient_evidence');
    expect(result.layerCountVerified).toBe(false);
    expect(result.layerCount).toBe(0);

    // Loose substring "SAI2" without SAI-CANVAS-TYPE0 header must be rejected
    const fakeSai2 = new Uint8Array(128);
    fakeSai2.set(new TextEncoder().encode('NOT-REAL-SAI2-DATA'), 0);
    await expect(
      verifySourceProjectFile(makeFakeFile('fake.sai2', fakeSai2)),
    ).rejects.toMatchObject({ reasonCode: 'INVALID_SAI2_SIGNATURE' });
  });

  it('rejects a flat PNG renamed to .psd or .clip (extension spoofing)', async () => {
    const pngMagic = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
    let caught: unknown;
    try {
      await verifySourceProjectFile(makeFakeFile('fake_renamed.psd', pngMagic));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(SourceProjectVerificationError);
    expect((caught as SourceProjectVerificationError).reasonCode).toBe(
      'SPOOFED_FLAT_IMAGE_EXTENSION',
    );
    expect(formatSourceProjectError(caught, 'ja')).toContain('拡張子を偽装');
    expect(formatSourceProjectError(caught, 'en')).toContain('renamed');
  });

  it('rejects a flat image wrapped in a fake ZIP archive renamed to .kra or .procreate', async () => {
    const fakeZip = zipSync({
      'image.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    });
    await expect(
      verifySourceProjectFile(makeFakeFile('wrapped.kra', fakeZip)),
    ).rejects.toMatchObject({ reasonCode: 'INVALID_KRA_STRUCTURE' });

    await expect(
      verifySourceProjectFile(makeFakeFile('wrapped.procreate', fakeZip)),
    ).rejects.toMatchObject({ reasonCode: 'INVALID_PROCREATE_STRUCTURE' });
  });

  it('rejects truncated ZIP archives missing End of Central Directory', async () => {
    const truncated = new Uint8Array([
      0x50, 0x4b, 0x03, 0x04,
      ...new TextEncoder().encode('Document.archive layer1.chunk layer2.chunk'),
    ]);
    await expect(
      verifySourceProjectFile(makeFakeFile('truncated.procreate', truncated)),
    ).rejects.toMatchObject({ reasonCode: 'TRUNCATED_PROCREATE_ZIP' });
  });

  it('rejects oversized source project files before reading into memory', async () => {
    const tiny = new Uint8Array(64);
    await expect(
      verifySourceProjectFile(makeFakeFile('huge.psd', tiny, MAX_SOURCE_PROJECT_BYTES + 1)),
    ).rejects.toMatchObject({ reasonCode: 'OVERSIZED_SOURCE_FILE' });
  });

  it('rejects a single-layer PSD file and a 2-layer PSD with an empty second layer', async () => {
    const singleLayerPsd = buildMinimalValidPsd(1, 512, 512);
    await expect(
      verifySourceProjectFile(makeFakeFile('flat_single.psd', singleLayerPsd)),
    ).rejects.toThrow(/requires a project with at least two layers containing pixels.*does not indicate how the artwork was made/);

    const emptySecondLayerPsd = buildMinimalValidPsd(2, 512, 512, [1]);
    await expect(
      verifySourceProjectFile(makeFakeFile('empty_second.psd', emptySecondLayerPsd)),
    ).rejects.toThrow(/Only 1 of 2 PSD layers contain visible pixels.*Empty layers do not count/);
  });
});
