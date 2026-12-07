/**
 * Zero-dependency read-only SQLite 3 B-tree parser for CLIP STUDIO PAINT (.clip)
 * embedded project databases.
 *
 * Extracts the `Layer` table rootpage from `sqlite_schema` (page 1) and counts
 * actual `Layer` table rows by traversing table B-tree pages (leaf 0x0d / interior 0x05)
 * with strict bounds and cycle protection.
 */

const MAX_BTREE_PAGES_VISITED = 2048;
const MAX_BTREE_DEPTH = 16;

export interface ClipSqliteLayerParseResult {
  parsed: true;
  layerCount: number;
  hasCanvasTable: boolean;
}

export interface ClipSqliteLayerParseFallback {
  parsed: false;
  reason: string;
}

export type ClipSqliteParseOutcome = ClipSqliteLayerParseResult | ClipSqliteLayerParseFallback;

/** Read an unsigned SQLite varint (1..9 bytes). Returns [value, nextOffset] or null. */
function readVarint(buf: Uint8Array, offset: number, end: number): [number, number] | null {
  if (offset >= end) return null;
  let value = 0;
  for (let i = 0; i < 8; i++) {
    if (offset + i >= end) return null;
    const byte = buf[offset + i];
    value = value * 128 + (byte & 0x7f);
    if ((byte & 0x80) === 0) {
      return [value, offset + i + 1];
    }
  }
  if (offset + 8 >= end) return null;
  value = value * 256 + buf[offset + 8];
  return [value, offset + 9];
}

/** Decode a SQLite record's first `maxCols` values (text/int/null/etc.) from a payload slice. */
function decodeSqliteRecordColumns(
  buf: Uint8Array,
  payloadStart: number,
  payloadEnd: number,
  maxCols: number,
): Array<string | number | null> | null {
  const headerSizeVar = readVarint(buf, payloadStart, payloadEnd);
  if (!headerSizeVar) return null;
  const [headerSize, headerPosStart] = headerSizeVar;
  if (headerSize < 1 || payloadStart + headerSize > payloadEnd) return null;

  const headerEnd = payloadStart + headerSize;
  const serialTypes: number[] = [];
  let pos = headerPosStart;
  while (pos < headerEnd && serialTypes.length < maxCols) {
    const st = readVarint(buf, pos, headerEnd);
    if (!st) return null;
    serialTypes.push(st[0]);
    pos = st[1];
  }

  let bodyPos = headerEnd;
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const cols: Array<string | number | null> = [];

  for (const st of serialTypes) {
    if (st === 0) {
      cols.push(null);
    } else if (st === 1) {
      if (bodyPos + 1 > payloadEnd) return null;
      const v = new DataView(buf.buffer, buf.byteOffset + bodyPos, 1).getInt8(0);
      cols.push(v);
      bodyPos += 1;
    } else if (st === 2) {
      if (bodyPos + 2 > payloadEnd) return null;
      const v = new DataView(buf.buffer, buf.byteOffset + bodyPos, 2).getInt16(0, false);
      cols.push(v);
      bodyPos += 2;
    } else if (st === 3) {
      if (bodyPos + 3 > payloadEnd) return null;
      const b0 = buf[bodyPos];
      const raw = (b0 << 16) | (buf[bodyPos + 1] << 8) | buf[bodyPos + 2];
      cols.push(b0 & 0x80 ? raw - 0x1000000 : raw);
      bodyPos += 3;
    } else if (st === 4) {
      if (bodyPos + 4 > payloadEnd) return null;
      const v = new DataView(buf.buffer, buf.byteOffset + bodyPos, 4).getInt32(0, false);
      cols.push(v);
      bodyPos += 4;
    } else if (st === 5) {
      if (bodyPos + 6 > payloadEnd) return null;
      let v = 0;
      for (let i = 0; i < 6; i++) v = v * 256 + buf[bodyPos + i];
      cols.push(v);
      bodyPos += 6;
    } else if (st === 6 || st === 7) {
      if (bodyPos + 8 > payloadEnd) return null;
      cols.push(null);
      bodyPos += 8;
    } else if (st === 8) {
      cols.push(0);
    } else if (st === 9) {
      cols.push(1);
    } else if (st >= 12 && st % 2 === 0) {
      const len = (st - 12) / 2;
      if (bodyPos + len > payloadEnd) return null;
      cols.push(null);
      bodyPos += len;
    } else if (st >= 13 && st % 2 === 1) {
      const len = (st - 13) / 2;
      if (bodyPos + len > payloadEnd) return null;
      cols.push(decoder.decode(buf.subarray(bodyPos, bodyPos + len)));
      bodyPos += len;
    } else {
      return null;
    }
  }
  return cols;
}

interface TableSchemaEntry {
  type: string;
  name: string;
  rootpage: number;
}

function getPageSlice(
  db: Uint8Array,
  pageSize: number,
  pageNumber: number,
): { pageStart: number; headerOffset: number; pageEnd: number } | null {
  if (pageNumber < 1) return null;
  const pageStart = (pageNumber - 1) * pageSize;
  const pageEnd = pageStart + pageSize;
  if (pageEnd > db.byteLength) return null;
  return {
    pageStart,
    headerOffset: pageNumber === 1 ? 100 : 0,
    pageEnd,
  };
}

function collectSchemaTables(
  db: Uint8Array,
  pageSize: number,
  pageNumber: number,
  visited: Set<number>,
  depth: number,
  out: TableSchemaEntry[],
): boolean {
  if (depth > MAX_BTREE_DEPTH || visited.size >= MAX_BTREE_PAGES_VISITED) return false;
  if (visited.has(pageNumber)) return false;
  visited.add(pageNumber);

  const slice = getPageSlice(db, pageSize, pageNumber);
  if (!slice) return false;
  const { pageStart, headerOffset, pageEnd } = slice;
  const btreeHeaderStart = pageStart + headerOffset;
  if (btreeHeaderStart + 8 > pageEnd) return false;

  const pageType = db[btreeHeaderStart];
  const view = new DataView(db.buffer, db.byteOffset + btreeHeaderStart, Math.min(12, pageEnd - btreeHeaderStart));
  const cellCount = view.getUint16(3, false);

  if (pageType === 0x0d) {
    // Table B-tree leaf page
    const cellPtrStart = btreeHeaderStart + 8;
    if (cellPtrStart + cellCount * 2 > pageEnd) return false;
    const ptrView = new DataView(db.buffer, db.byteOffset + cellPtrStart, cellCount * 2);
    for (let i = 0; i < cellCount; i++) {
      const cellOff = ptrView.getUint16(i * 2, false);
      const cellAbs = pageStart + cellOff;
      if (cellAbs < btreeHeaderStart + 8 || cellAbs >= pageEnd) return false;

      const payloadLenVar = readVarint(db, cellAbs, pageEnd);
      if (!payloadLenVar) return false;
      const [payloadLen, afterLen] = payloadLenVar;
      const rowidVar = readVarint(db, afterLen, pageEnd);
      if (!rowidVar) return false;
      const payloadStart = rowidVar[1];
      const payloadEnd = Math.min(payloadStart + payloadLen, pageEnd);

      const cols = decodeSqliteRecordColumns(db, payloadStart, payloadEnd, 4);
      if (cols && typeof cols[0] === 'string' && typeof cols[1] === 'string' && typeof cols[3] === 'number') {
        out.push({ type: cols[0], name: cols[1], rootpage: cols[3] });
      }
    }
    return true;
  }

  if (pageType === 0x05) {
    // Table B-tree interior page
    if (btreeHeaderStart + 12 > pageEnd) return false;
    const rightMostChild = view.getUint32(8, false);
    const cellPtrStart = btreeHeaderStart + 12;
    if (cellPtrStart + cellCount * 2 > pageEnd) return false;
    const ptrView = new DataView(db.buffer, db.byteOffset + cellPtrStart, cellCount * 2);

    for (let i = 0; i < cellCount; i++) {
      const cellOff = ptrView.getUint16(i * 2, false);
      const cellAbs = pageStart + cellOff;
      if (cellAbs + 4 > pageEnd) return false;
      const leftChild = new DataView(db.buffer, db.byteOffset + cellAbs, 4).getUint32(0, false);
      if (!collectSchemaTables(db, pageSize, leftChild, visited, depth + 1, out)) return false;
    }
    return collectSchemaTables(db, pageSize, rightMostChild, visited, depth + 1, out);
  }

  return false;
}

function countTableRows(
  db: Uint8Array,
  pageSize: number,
  pageNumber: number,
  visited: Set<number>,
  depth: number,
): number | null {
  if (depth > MAX_BTREE_DEPTH || visited.size >= MAX_BTREE_PAGES_VISITED) return null;
  if (visited.has(pageNumber)) return null;
  visited.add(pageNumber);

  const slice = getPageSlice(db, pageSize, pageNumber);
  if (!slice) return null;
  const { pageStart, headerOffset, pageEnd } = slice;
  const btreeHeaderStart = pageStart + headerOffset;
  if (btreeHeaderStart + 8 > pageEnd) return null;

  const pageType = db[btreeHeaderStart];
  const view = new DataView(db.buffer, db.byteOffset + btreeHeaderStart, Math.min(12, pageEnd - btreeHeaderStart));
  const cellCount = view.getUint16(3, false);

  if (pageType === 0x0d) {
    return cellCount;
  }

  if (pageType === 0x05) {
    if (btreeHeaderStart + 12 > pageEnd) return null;
    const rightMostChild = view.getUint32(8, false);
    const cellPtrStart = btreeHeaderStart + 12;
    if (cellPtrStart + cellCount * 2 > pageEnd) return null;
    const ptrView = new DataView(db.buffer, db.byteOffset + cellPtrStart, cellCount * 2);

    let total = 0;
    for (let i = 0; i < cellCount; i++) {
      const cellOff = ptrView.getUint16(i * 2, false);
      const cellAbs = pageStart + cellOff;
      if (cellAbs + 4 > pageEnd) return null;
      const leftChild = new DataView(db.buffer, db.byteOffset + cellAbs, 4).getUint32(0, false);
      const childCount = countTableRows(db, pageSize, leftChild, visited, depth + 1);
      if (childCount === null) return null;
      total += childCount;
    }
    const rightCount = countTableRows(db, pageSize, rightMostChild, visited, depth + 1);
    if (rightCount === null) return null;
    return total + rightCount;
  }

  return null;
}

/**
 * Attempts to parse the embedded SQLite 3 database inside a `.clip` file starting at `sqliteOffset`
 * and count actual rows in the `Layer` table.
 */
export function parseClipSqliteLayerCount(
  bytes: Uint8Array,
  sqliteOffset: number,
  pageSize: number,
): ClipSqliteParseOutcome {
  const db = bytes.subarray(sqliteOffset);
  if (db.byteLength < pageSize) {
    return { parsed: false, reason: 'Embedded SQLite database is smaller than one page.' };
  }

  const tables: TableSchemaEntry[] = [];
  const schemaOk = collectSchemaTables(db, pageSize, 1, new Set(), 0, tables);
  if (!schemaOk || tables.length === 0) {
    return { parsed: false, reason: 'Could not enumerate sqlite_schema B-tree pages.' };
  }

  const layerTable = tables.find(
    (t) => t.type === 'table' && t.name === 'Layer' && t.rootpage >= 2,
  );
  if (!layerTable) {
    return { parsed: false, reason: 'Layer table rootpage was not found in sqlite_schema.' };
  }

  const hasCanvasTable = tables.some((t) => t.type === 'table' && t.name === 'Canvas');
  const layerCount = countTableRows(db, pageSize, layerTable.rootpage, new Set(), 0);
  if (layerCount === null) {
    return { parsed: false, reason: 'Could not traverse Layer table B-tree pages.' };
  }

  return {
    parsed: true,
    layerCount,
    hasCanvasTable,
  };
}
