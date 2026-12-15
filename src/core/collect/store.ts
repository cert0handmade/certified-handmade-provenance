import { base64UrlDecode, base64UrlEncode } from '../crypto/sha256';
import { bookmark, decodeFile, maxBytes, maxItems, type Base, type Bookmark, type Portable } from './format';
import { checkProof, type CheckedProof } from './proof';

export type Item = Base & { proof?: CheckedProof; url?: string };
type Entry = { row: Bookmark; bytes?: Uint8Array };
type Stores = { bookmarks: IDBObjectStore; proofs: IDBObjectStore };

// A single transaction serializes duplicate detection and writes across tabs.
// Never await cryptography inside an IDB transaction (it may auto-commit).
function access<T>(mode: IDBTransactionMode, run: (rows: Bookmark[], db: Stores) => T): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('chm-collect-v1', 1);
    open.onupgradeneeded = () => {
      const store = open.result.createObjectStore('bookmarks', { keyPath: 'id' });
      store.createIndex('workKey', 'workKey', { unique: true });
      open.result.createObjectStore('proofs');
    };
    open.onerror = () => reject(open.error);
    let blocked = false;
    open.onblocked = () => { blocked = true; reject(new Error('Collect unavailable')); };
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
        const read = bookmarks.getAll(undefined, maxItems + 1);
        read.onsuccess = () => {
          try {
            if (read.result.length > maxItems) throw new Error('Collection too large');
            result = run(read.result.map(bookmark), { bookmarks, proofs });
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

export async function listItems(): Promise<Item[]> {
  const reads = await access('readonly', (rows, { proofs }) => rows.map(row => ({
    row, read: 'proofDigest' in row ? proofs.get(row.proofDigest) : undefined,
  })));
  const items: Item[] = [];
  for (const { row, read } of reads) {
    if ('url' in row) items.push(row);
    else {
      const proof = await checkProof(base64UrlEncode(read?.result));
      if (proof.workKey !== row.workKey || proof.proofDigest !== row.proofDigest) throw new Error('Proof mismatch');
      const { id, addedAt, rooms } = row;
      items.push({ id, addedAt, rooms, proof });
    }
  }
  return items.sort((a, b) => b.addedAt - a.addedAt);
}

function fresh(): Base {
  return { id: crypto.randomUUID(), addedAt: Math.floor(Date.now() / 1000), rooms: [] };
}

function signed(base: Base, proof: CheckedProof): Entry {
  const { workKey, proofDigest, token } = proof;
  return { row: bookmark({ ...base, workKey, proofDigest }), bytes: base64UrlDecode(token) };
}

function insert({ bookmarks, proofs }: Stores, { row, bytes }: Entry) {
  bookmarks.add(row);
  if ('proofDigest' in row) proofs.add(bytes, row.proofDigest);
}

export async function addUrl(url: string): Promise<void> {
  const row = bookmark({ ...fresh(), url });
  await access('readwrite', (rows, stores) => {
    if (rows.length >= maxItems) throw new Error('Collection full');
    insert(stores, { row });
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

export async function saveProof(token: string) {
  const proof = await checkProof(token);
  const base = fresh();
  const entry = signed(base, proof);
  return access('readwrite', (rows, stores) => {
    const status = existing(rows, proof);
    if (status !== 'missing') return { status, undo: null } as const;
    if (rows.length >= maxItems) throw new Error('Collection full');
    insert(stores, entry);
    return { status: 'saved' as const, undo: { ...base, proof } };
  });
}

function unchanged(rows: Bookmark[], item: Item): Bookmark {
  const row = rows.find(r => r.id === item.id);
  const { id, addedAt, rooms, proof, url } = item;
  const base = { id, addedAt, rooms };
  const expected = proof ? signed(base, proof).row : { ...base, url };
  if (!row || JSON.stringify(row) !== JSON.stringify(expected)) throw new Error('Stale bookmark');
  return row;
}

export function removeItem(item: Item) {
  return access('readwrite', (rows, { bookmarks, proofs }) => {
    const row = unchanged(rows, item);
    bookmarks.delete(row.id);
    if ('proofDigest' in row) proofs.delete(row.proofDigest);
  });
}

export function setRooms(item: Item, rooms: string[]) {
  return access('readwrite', (rows, { bookmarks }) => {
    const row = unchanged(rows, item);
    bookmarks.put(bookmark({ ...row, rooms }));
  });
}

export async function exportCollection(): Promise<string> {
  const items = (await listItems()).map(({ id, addedAt, rooms, proof, url }) => ({
    id, addedAt, rooms, ...(proof ? { token: proof.token } : { url }),
  }));
  const text = JSON.stringify({ version: 1, items });
  decodeFile(text);
  return text;
}

async function prepare(record: Portable): Promise<Entry> {
  if ('url' in record) return { row: bookmark(record) };
  const { token, ...base } = record;
  return signed(base, await checkProof(token));
}

export async function previewImport(file: File) {
  if (file.size > maxBytes) throw new Error('File too large');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  const incoming: Entry[] = [];
  for (const item of decodeFile(text)) incoming.push(await prepare(item));
  const snapshot = await access('readonly', rows => rows);
  const ids = new Map(snapshot.map(row => [row.id, row]));
  const works = new Map<string, Bookmark>();
  for (const row of snapshot) if ('workKey' in row) works.set(row.workKey, row);
  let conflicts = 0;
  const additions = incoming.filter(({ row }) => {
    const old = ids.get(row.id) ?? ('workKey' in row ? works.get(row.workKey) : undefined);
    if (old) {
      const same = 'url' in row ? 'url' in old && old.url === row.url : 'workKey' in old && old.workKey === row.workKey;
      if (!same) throw new Error('Conflicting bookmark ID');
      if (JSON.stringify(row.rooms) !== JSON.stringify(old.rooms) ||
          ('proofDigest' in row && 'proofDigest' in old && row.proofDigest !== old.proofDigest)) conflicts++;
      return false;
    }
    if ('workKey' in row) works.set(row.workKey, row);
    return true;
  });
  if (snapshot.length + additions.length > maxItems) throw new Error('Collection full');
  return {
    added: additions.length, duplicates: incoming.length - additions.length - conflicts, conflicts,
    commit: () => access('readwrite', (rows, stores) => {
      if (JSON.stringify(rows) !== JSON.stringify(snapshot)) throw new Error('Stale preview');
      for (const entry of additions) insert(stores, entry);
    }),
  };
}
