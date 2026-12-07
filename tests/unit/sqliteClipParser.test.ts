import { describe, expect, it } from 'vitest';
import { parseClipSqliteLayerCount } from '../../src/core/parsers/sqliteClipParser';
import {
  SourceProjectVerificationError,
  verifySourceProjectFile,
} from '../../src/core/security/sourceProjectVerifier';

/**
 * Builds a minimal, spec-compliant 3-page SQLite 3 database wrapped in a
 * CLIP STUDIO PAINT `CSFCHUNK` container:
 * - Page 1: sqlite_schema leaf (Canvas -> rootpage 2, Layer -> rootpage 3)
 * - Page 2: Canvas leaf (1 row)
 * - Page 3: Layer leaf (`layerRowCount` rows)
 */
function buildRealBtreeClip(layerRowCount: number, pageSize = 4096): Uint8Array {
  const prefix = new TextEncoder().encode('CSFCHUNK\0\0\0\0CHNKHead\0\0\0\0');
  const db = new Uint8Array(pageSize * 3);

  // Page 1: SQLite 3 database header (bytes 0..99)
  db.set(new TextEncoder().encode('SQLite format 3\0'), 0);
  const hdrView = new DataView(db.buffer, 0, 100);
  hdrView.setUint16(16, pageSize === 65536 ? 1 : pageSize, false);
  db[18] = 1; // write version
  db[19] = 1; // read version
  db[21] = 64; // max embedded payload fraction
  db[22] = 32; // min embedded payload fraction
  db[23] = 32; // leaf payload fraction
  hdrView.setUint32(28, 3, false); // database size in pages

  function encodeSchemaCell(rowid: number, tableName: string, rootpage: number, sql: string): Uint8Array {
    const enc = new TextEncoder();
    const typeBytes = enc.encode('table');
    const nameBytes = enc.encode(tableName);
    const tblBytes = enc.encode(tableName);
    const sqlBytes = enc.encode(sql);

    // Record header: [headerSize, st(type), st(name), st(tbl), st(rootpage=int8), st(sql)]
    const stType = typeBytes.length * 2 + 13;
    const stName = nameBytes.length * 2 + 13;
    const stTbl = tblBytes.length * 2 + 13;
    const stRoot = 1; // 1-byte signed int
    const stSql = sqlBytes.length * 2 + 13;

    const recordHeader = new Uint8Array([6, stType, stName, stTbl, stRoot, stSql]);
    const payloadLen =
      recordHeader.length + typeBytes.length + nameBytes.length + tblBytes.length + 1 + sqlBytes.length;

    const cell = new Uint8Array(2 + payloadLen);
    cell[0] = payloadLen; // varint (< 128)
    cell[1] = rowid; // varint (< 128)
    let p = 2;
    cell.set(recordHeader, p);
    p += recordHeader.length;
    cell.set(typeBytes, p);
    p += typeBytes.length;
    cell.set(nameBytes, p);
    p += nameBytes.length;
    cell.set(tblBytes, p);
    p += tblBytes.length;
    cell[p++] = rootpage;
    cell.set(sqlBytes, p);
    return cell;
  }

  const canvasCell = encodeSchemaCell(1, 'Canvas', 2, 'CREATE TABLE Canvas(Id INT)');
  const layerCell = encodeSchemaCell(2, 'Layer', 3, 'CREATE TABLE Layer(Id INT)');

  // Page 1 B-tree leaf header starts at byte 100
  const p1View = new DataView(db.buffer, 100, 12);
  db[100] = 0x0d; // table leaf
  p1View.setUint16(3, 2, false); // 2 cells
  const cell1Off = pageSize - canvasCell.length;
  const cell2Off = cell1Off - layerCell.length;
  p1View.setUint16(5, cell2Off, false); // cell content area start
  db.set(canvasCell, cell1Off);
  db.set(layerCell, cell2Off);
  // Cell pointer array at 108..111
  const p1Ptrs = new DataView(db.buffer, 108, 4);
  p1Ptrs.setUint16(0, cell1Off, false);
  p1Ptrs.setUint16(2, cell2Off, false);

  // Page 2: Canvas leaf (1 row)
  const p2Base = pageSize;
  db[p2Base] = 0x0d;
  new DataView(db.buffer, p2Base, 8).setUint16(3, 1, false);

  // Page 3: Layer leaf (`layerRowCount` rows)
  const p3Base = pageSize * 2;
  db[p3Base] = 0x0d;
  new DataView(db.buffer, p3Base, 8).setUint16(3, layerRowCount, false);

  const out = new Uint8Array(prefix.byteLength + db.byteLength);
  out.set(prefix, 0);
  out.set(db, prefix.byteLength);
  return out;
}

function asProjectFile(name: string, bytes: Uint8Array) {
  return {
    name,
    size: bytes.byteLength,
    arrayBuffer: async () =>
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  };
}

describe('sqliteClipParser & CLIP structural verification', () => {
  it('enumerates multi-layer CLIP SQLite Layer rows and upgrades to structurally_verified', async () => {
    const clipBytes = buildRealBtreeClip(5);
    const parsed = parseClipSqliteLayerCount(clipBytes, 24, 4096);
    expect(parsed).toEqual({ parsed: true, layerCount: 5, hasCanvasTable: true });

    const res = await verifySourceProjectFile(asProjectFile('character.clip', clipBytes));
    expect(res.projectFormat).toBe('CLIP');
    expect(res.verificationStrength).toBe('structurally_verified');
    expect(res.layerCountVerified).toBe(true);
    expect(res.layerCount).toBe(5);
  });

  it('rejects single-layer CLIP files when SQLite Layer table has fewer than 2 rows', async () => {
    const singleLayerClip = buildRealBtreeClip(1);
    await expect(
      verifySourceProjectFile(asProjectFile('flat.clip', singleLayerClip)),
    ).rejects.toMatchObject({
      name: 'SourceProjectVerificationError',
      reasonCode: 'INVALID_CLIP_SINGLE_LAYER',
    } satisfies Partial<SourceProjectVerificationError>);
  });

  it('falls back safely when embedded SQLite data is smaller than one page', () => {
    const tiny = new Uint8Array(200);
    const parsed = parseClipSqliteLayerCount(tiny, 24, 4096);
    expect(parsed.parsed).toBe(false);
  });
});
