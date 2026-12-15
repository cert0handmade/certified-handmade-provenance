import { base64UrlDecode, base64UrlEncode } from '../crypto/sha256';
import {
  bookmark, decodeFile, encodeFile, makeMeta, MAX_FILE_BYTES, MAX_ITEMS, normalizeRooms,
  type Base, type Bookmark, type Meta, type Portable, type Source,
} from './format';
import { checkProof, type CheckedProof } from './proof';
import { pageUrl } from './url';

export type VerificationRecord = {
  status: 'proof_available' | 'verified' | 'failed' | 'unavailable';
  checkedAt?: string;
  verifierVersion?: string;
  scope?: string;
};

export type Item = Base & Meta & {
  proof?: CheckedProof;
  url?: string;
  verification: VerificationRecord;
};

export type NewItemOptions = {
  title?: string;
  creatorLabel?: string;
  tags?: string[];
  note?: string;
  rooms?: string[];
  source?: Source;
};

type Entry = { row: Bookmark; bytes?: Uint8Array };
type Stores = { bookmarks: IDBObjectStore; proofs: IDBObjectStore };

const DB_NAME = 'chm-collect-v1';
const DB_VERSION = 2;
const VERIFIER_VERSION = '1.21.1';

type OldRow = {
  id: string; addedAt: number; rooms?: string[]; url?: string;
  workKey?: string; proofDigest?: string; schemaVersion?: number;
};

function upgrade(db: IDBDatabase, tx: IDBTransaction | null): void {
  let bookmarks: IDBObjectStore;
  if (!db.objectStoreNames.contains('bookmarks')) {
    bookmarks = db.createObjectStore('bookmarks', { keyPath: 'id' });
    bookmarks.createIndex('workKey', 'workKey', { unique: true });
    bookmarks.createIndex('dedupKey', 'dedupKey', { unique: false });
    bookmarks.createIndex('updatedAt', 'updatedAt', { unique: false });
  } else {
    bookmarks = tx!.objectStore('bookmarks');
    if (!bookmarks.indexNames.contains('dedupKey')) bookmarks.createIndex('dedupKey', 'dedupKey', { unique: false });
    if (!bookmarks.indexNames.contains('updatedAt')) bookmarks.createIndex('updatedAt', 'updatedAt', { unique: false });
  }
  if (!db.objectStoreNames.contains('proofs')) db.createObjectStore('proofs');

  // Non-destructive v1 -> v2 migration: keep id/rooms/url/proof references and
  // proof bytes untouched, adding the metadata fields introduced in v2.
  const cursorReq = bookmarks.openCursor();
  cursorReq.onerror = () => { throw cursorReq.error; };
  cursorReq.onsuccess = () => {
    const cursor = cursorReq.result;
    if (!cursor) return;
    const old = cursor.value as OldRow;
    if (old.schemaVersion !== 1) {
      const iso = new Date((old.addedAt ?? 0) * 1000).toISOString();
      const row = bookmark({
        id: old.id,
        addedAt: old.addedAt,
        rooms: old.rooms ?? [],
        schemaVersion: 1,
        tags: [],
        source: 'url' in old ? 'manual' : 'verify',
        createdAt: iso,
        updatedAt: iso,
        dedupKey: 'url' in old ? old.url! : `chm:${old.workKey}`,
        ...('url' in old
          ? { url: old.url! }
          : { workKey: old.workKey!, proofDigest: old.proofDigest! }),
      } as Bookmark);
      cursor.update(row);
    }
    cursor.continue();
  };
}

// A single transaction serializes duplicate detection and writes across tabs.
// Never await cryptography inside an IDB transaction (it may auto-commit).
function access<T>(mode: IDBTransactionMode, run: (rows: Bookmark[], db: Stores) => T): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, DB_VERSION);
    open.onupgradeneeded = () => upgrade(open.result, open.transaction);
    open.onerror = () => reject(open.error);
    let blocked = false;
    open.onblocked = () => { blocked = true; reject(new Error('Collect unavailable: storage blocked')); };
    open.onsuccess = () => {
      const db = open.result;
      try {
        if (blocked) return;
        const tx = db.transaction(['bookmarks', 'proofs'], mode);
        const bookmarks = tx.objectStore('bookmarks');
        const proofs = tx.objectStore('proofs');
        let result: T;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(tx.error ?? new Error('Collect aborted'));
        const read = bookmarks.getAll(undefined, MAX_ITEMS + 1);
        read.onsuccess = () => {
          try {
            if (read.result.length > MAX_ITEMS) throw new Error('Collection too large');
            result = run(read.result.map((row) => bookmark(row as Bookmark)), { bookmarks, proofs });
          } catch (error) {
            tx.abort();
            reject(error);
          }
        };
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}

function itemFromRow(row: Bookmark, proof?: CheckedProof): Item {
  const { id, addedAt, rooms, schemaVersion, title, creatorLabel, tags, note, source, createdAt, updatedAt, dedupKey } = row;
  const meta: Meta = {
    schemaVersion, ...(title !== undefined ? { title } : {}),
    ...(creatorLabel !== undefined ? { creatorLabel } : {}), tags, ...(note !== undefined ? { note } : {}),
    source, createdAt, updatedAt, dedupKey,
  };
  if ('url' in row) {
    return { id, addedAt, rooms, ...meta, url: row.url, verification: { status: 'unavailable' } };
  }
  return {
    id, addedAt, rooms, ...meta, proof,
    verification: {
      status: 'verified', checkedAt: new Date().toISOString(),
      verifierVersion: VERIFIER_VERSION, scope: 'signature-only',
    },
  };
}

export async function listItems(): Promise<Item[]> {
  const reads = await access('readonly', (rows, { proofs }) => rows.map(row => ({
    row, read: 'proofDigest' in row ? proofs.get(row.proofDigest) : undefined,
  })));
  const items: Item[] = [];
  for (const { row, read } of reads) {
    if ('url' in row) items.push(itemFromRow(row));
    else {
      const proof = await checkProof(base64UrlEncode(read?.result));
      if (proof.workKey !== row.workKey || proof.proofDigest !== row.proofDigest) throw new Error('Proof mismatch');
      items.push(itemFromRow(row, proof));
    }
  }
  return items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id));
}

function newBase(options: NewItemOptions): Base & Meta {
  const now = new Date();
  return {
    id: crypto.randomUUID(),
    addedAt: Math.floor(now.getTime() / 1000),
    rooms: normalizeRooms(options.rooms ?? []),
    ...makeMeta({ ...options, source: options.source ?? 'manual', now: now.toISOString() }),
  };
}

function signed(base: Base & Meta, proof: CheckedProof): Entry {
  const { workKey, proofDigest, token } = proof;
  return {
    row: bookmark({ ...base, workKey, proofDigest, dedupKey: `chm:${workKey}` }),
    bytes: base64UrlDecode(token),
  };
}

function insert({ bookmarks, proofs }: Stores, { row, bytes }: Entry) {
  bookmarks.add(row);
  if ('proofDigest' in row) proofs.add(bytes, row.proofDigest);
}

export type SaveResult = { status: 'saved'; id: string } | { status: 'existing'; id: string };

export async function addUrl(url: string, options: NewItemOptions = {}): Promise<SaveResult> {
  const normalized = pageUrl(url);
  const base = newBase({ ...options, source: options.source ?? 'manual' });
  const row = bookmark({ ...base, dedupKey: normalized, url: normalized } as Bookmark);
  return access('readwrite', (rows, stores) => {
    const found = rows.find((r) => r.dedupKey === normalized);
    if (found) return { status: 'existing' as const, id: found.id };
    if (rows.length >= MAX_ITEMS) throw new Error('Collection full');
    insert(stores, { row });
    return { status: 'saved' as const, id: row.id };
  });
}

function existing(rows: Bookmark[], proof: CheckedProof) {
  const row = rows.find(r => 'workKey' in r && r.workKey === proof.workKey);
  if (!row || !('proofDigest' in row)) return 'missing';
  return row.proofDigest === proof.proofDigest ? 'saved' : 'revision';
}

export function workStatus(proof: CheckedProof) {
  return access('readonly', rows => existing(rows, proof));
}

export async function saveProof(token: string, options: NewItemOptions = {}) {
  const proof = await checkProof(token);
  const base = newBase({ ...options, source: 'verify' });
  const entry = signed(base, proof);
  return access('readwrite', (rows, stores) => {
    const status = existing(rows, proof);
    if (status !== 'missing') return { status, undo: null } as const;
    if (rows.length >= MAX_ITEMS) throw new Error('Collection full');
    insert(stores, entry);
    return { status: 'saved' as const, undo: itemFromRow(entry.row, proof) };
  });
}

function expectedRow(item: Item): Bookmark {
  const { id, addedAt, rooms, schemaVersion, title, creatorLabel, tags, note, source, createdAt, updatedAt, dedupKey, url, proof } = item;
  const base = {
    id, addedAt, rooms, schemaVersion,
    ...(title !== undefined ? { title } : {}),
    ...(creatorLabel !== undefined ? { creatorLabel } : {}),
    tags, ...(note !== undefined ? { note } : {}),
    source, createdAt, updatedAt, dedupKey,
  };
  return bookmark(proof
    ? { ...base, workKey: proof.workKey, proofDigest: proof.proofDigest } as Bookmark
    : { ...base, url: url! } as Bookmark);
}

function unchanged(rows: Bookmark[], item: Item): Bookmark {
  const row = rows.find(r => r.id === item.id);
  if (!row || JSON.stringify(row) !== JSON.stringify(expectedRow(item))) throw new Error('Stale bookmark');
  return row;
}

export function removeItem(item: Item) {
  return access('readwrite', (rows, { bookmarks, proofs }) => {
    const row = unchanged(rows, item);
    bookmarks.delete(row.id);
    if ('proofDigest' in row) proofs.delete(row.proofDigest);
  });
}

export type ItemPatch = {
  title?: string | null;
  creatorLabel?: string | null;
  tags?: string[];
  note?: string | null;
  rooms?: string[];
};

export function updateItem(item: Item, patch: ItemPatch) {
  return access('readwrite', (rows, { bookmarks }) => {
    const row = unchanged(rows, item);
    const now = new Date().toISOString();
    const next: Record<string, unknown> = {
      ...row,
      ...(patch.rooms !== undefined ? { rooms: normalizeRooms(patch.rooms) } : {}),
      updatedAt: now,
    };
    if (patch.title !== undefined) { if (patch.title === null || !patch.title.trim()) delete next.title; else next.title = patch.title; }
    if (patch.creatorLabel !== undefined) { if (patch.creatorLabel === null || !patch.creatorLabel.trim()) delete next.creatorLabel; else next.creatorLabel = patch.creatorLabel; }
    if (patch.note !== undefined) { if (patch.note === null || !patch.note.trim()) delete next.note; else next.note = patch.note; }
    if (patch.tags !== undefined) next.tags = patch.tags;
    bookmarks.put(bookmark(next as unknown as Bookmark));
  });
}

export function setRooms(item: Item, rooms: string[]) {
  return updateItem(item, { rooms });
}

export async function exportCollection(): Promise<string> {
  const items = (await listItems()).map((item) => {
    const {
      id, addedAt, rooms, schemaVersion, title, creatorLabel, tags, note, source, createdAt, updatedAt, dedupKey, proof, url,
    } = item;
    return {
      id, addedAt, rooms, schemaVersion,
      ...(title !== undefined ? { title } : {}),
      ...(creatorLabel !== undefined ? { creatorLabel } : {}),
      tags, ...(note !== undefined ? { note } : {}),
      source, createdAt, updatedAt, dedupKey,
      ...(proof ? { token: proof.token } : { url: url! }),
    } as Portable;
  });
  return encodeFile(items);
}

async function prepare(record: Portable): Promise<Entry> {
  const {
    id, addedAt, rooms, title, creatorLabel, tags, note, createdAt, updatedAt, dedupKey: claimedDedup,
  } = record;
  const nowIso = new Date(addedAt * 1000).toISOString();
  const base: Base & Meta = {
    id, addedAt, rooms,
    schemaVersion: 1,
    ...(title !== undefined ? { title } : {}),
    ...(creatorLabel !== undefined ? { creatorLabel } : {}),
    tags: tags ?? [],
    ...(note !== undefined ? { note } : {}),
    source: 'import',
    createdAt: createdAt ?? nowIso,
    updatedAt: updatedAt ?? createdAt ?? nowIso,
    dedupKey: '',
  };
  if ('url' in record) {
    const url = pageUrl(record.url);
    const dedupKey = claimedDedup || url;
    if (dedupKey !== url) throw new Error('Invalid dedup key');
    return { row: bookmark({ ...base, dedupKey, url } as Bookmark) };
  }
  const proof = await checkProof(record.token);
  const dedupKey = `chm:${proof.workKey}`;
  if (claimedDedup && claimedDedup !== dedupKey) throw new Error('Invalid dedup key');
  return signed({ ...base, dedupKey }, proof);
}

export async function previewImport(file: File) {
  if (file.size > MAX_FILE_BYTES) throw new Error('File too large');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  const decoded = decodeFile(text);
  const incoming: Entry[] = [];
  for (const item of decoded.items) incoming.push(await prepare(item));
  const snapshot = await access('readonly', rows => rows);
  const byId = new Map(snapshot.map(row => [row.id, row]));
  const byDedup = new Map(snapshot.map(row => [row.dedupKey, row]));
  const byWork = new Map<string, Bookmark>();
  for (const row of snapshot) if ('workKey' in row) byWork.set(row.workKey, row);
  const seenIncoming = new Set<string>();
  const incomingByDedup = new Map<string, Bookmark>();
  let conflicts = 0;
  let duplicates = 0;
  const additions: Entry[] = [];
  const sameContent = (a: Bookmark, b: Bookmark) => JSON.stringify({ ...a, id: '' }) === JSON.stringify({ ...b, id: '' });
  for (const entry of incoming) {
    const row = entry.row;
    const old = byId.get(row.id);
    if (old) {
      const sameKind = 'url' in row ? 'url' in old && old.url === row.url : 'workKey' in old && old.workKey === row.workKey;
      if (!sameKind) throw new Error('Conflicting bookmark ID');
      const same = sameContent(old, row);
      if (same) duplicates++; else conflicts++;
      continue;
    }
    const dedupMatch = byDedup.get(row.dedupKey) ?? ('workKey' in row ? byWork.get(row.workKey) : undefined);
    if (dedupMatch) {
      const sameKind = 'url' in row ? 'url' in dedupMatch && dedupMatch.url === row.url : 'workKey' in dedupMatch && dedupMatch.workKey === row.workKey;
      if (sameKind && sameContent(dedupMatch, row)) duplicates++;
      else conflicts++;
      continue;
    }
    const prior = incomingByDedup.get(row.dedupKey);
    if (prior) {
      const sameKind = 'url' in row ? 'url' in prior && prior.url === row.url : 'workKey' in prior && prior.workKey === row.workKey;
      if (sameKind && sameContent(prior, row)) duplicates++;
      else conflicts++;
      continue;
    }
    if (seenIncoming.has(row.id) || seenIncoming.has(row.dedupKey)) { conflicts++; continue; }
    seenIncoming.add(row.id);
    seenIncoming.add(row.dedupKey);
    incomingByDedup.set(row.dedupKey, row);
    additions.push(entry);
  }
  if (snapshot.length + additions.length > MAX_ITEMS) throw new Error('Collection full');
  return {
    added: additions.length, duplicates, conflicts,
    commit: () => access('readwrite', (rows, stores) => {
      if (JSON.stringify(rows) !== JSON.stringify(snapshot)) throw new Error('Stale preview');
      for (const entry of additions) insert(stores, entry);
    }),
  };
}
