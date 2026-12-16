import { encode } from 'cborg';
import { capturePageUrl, imageUrl, pageUrl } from './url';

export const MAX_ITEMS = 10000;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_BOOKMARK_BYTES = 8 * 1024;
export const MAX_TITLE_BYTES = 512;
export const MAX_NOTE_BYTES = 4096;
export const MAX_CREATOR_BYTES = 256;
export const MAX_TAGS = 16;
export const MAX_TAG_BYTES = 64;
export const MAX_ROOMS = 8;
export const MAX_ROOM_CHARS = 32;

export const SOURCES = ['manual', 'capture', 'verify', 'import', 'share'] as const;
export type Source = (typeof SOURCES)[number];

const utf8 = new TextEncoder();
const bytes = (s: string) => utf8.encode(s).length;

export type Meta = {
  schemaVersion: 1;
  title?: string;
  creatorLabel?: string;
  tags: string[];
  note?: string;
  source: Source;
  createdAt: string;
  updatedAt: string;
  dedupKey: string;
};
export type Base = { id: string; addedAt: number; rooms: string[] };
export type StoredVerification = {
  status: 'proof_available' | 'verified' | 'failed' | 'unavailable';
  checkedAt?: string;
  verifierVersion?: string;
  scope?: string;
  method?: string;
  integrityStatus?: string;
  signatureStatus?: string;
};
type Link = { url: string; imageUrl?: string; verification?: StoredVerification };
export type Bookmark = Base & Meta & (Link | { workKey: string; proofDigest: string });
export type Portable = Base & Partial<Omit<Meta, 'schemaVersion' | 'source' | 'createdAt' | 'updatedAt' | 'tags' | 'dedupKey'>> & {
  schemaVersion?: 1;
  source?: Source;
  createdAt?: string;
  updatedAt?: string;
  tags?: string[];
  dedupKey?: string;
} & (Link | { token: string });

function requireValid(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid Collect record');
}

export const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function hasControls(value: string, allowWhitespace = false): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (allowWhitespace && (code === 9 || code === 10 || code === 13)) continue;
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}

function validIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 40) return false;
  const t = Date.parse(value);
  return Number.isFinite(t) && new Date(t).toISOString() === value;
}

export function normalizeTitle(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  requireValid(typeof value === 'string');
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  requireValid(!hasControls(trimmed) && bytes(trimmed) <= MAX_TITLE_BYTES);
  return trimmed;
}

export function normalizeCreator(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  requireValid(typeof value === 'string');
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  requireValid(!hasControls(trimmed) && bytes(trimmed) <= MAX_CREATOR_BYTES);
  return trimmed;
}

export function normalizeNote(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  requireValid(typeof value === 'string');
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  requireValid(!hasControls(trimmed, true) && bytes(trimmed) <= MAX_NOTE_BYTES);
  return trimmed;
}

export function normalizeTags(value: unknown): string[] {
  if (value === undefined) return [];
  requireValid(Array.isArray(value) && value.length <= MAX_TAGS);
  const out = value.map((raw) => {
    requireValid(typeof raw === 'string');
    const tag = raw.trim().replace(/^#+/, '');
    requireValid(tag.length > 0 && !hasControls(tag) && bytes(tag) <= MAX_TAG_BYTES);
    return tag;
  });
  requireValid(new Set(out).size === out.length);
  return out;
}

export function normalizeRooms(value: unknown): string[] {
  requireValid(Array.isArray(value) && value.length <= MAX_ROOMS);
  const rooms = value.map((raw) => {
    requireValid(typeof raw === 'string');
    const name = raw.trim();
    requireValid(name.length > 0 && name.length <= MAX_ROOM_CHARS && !hasControls(name));
    requireValid(!/:\/\/|data:|nsec1/iu.test(name));
    return name;
  });
  requireValid(new Set(rooms).size === rooms.length);
  return rooms;
}

function normalizeVerification(value: unknown): StoredVerification | undefined {
  if (value === undefined) return undefined;
  requireValid(value && typeof value === 'object' && !Array.isArray(value));
  const raw = value as Record<string, unknown>;
  const allowed = ['status', 'checkedAt', 'verifierVersion', 'scope', 'method', 'integrityStatus', 'signatureStatus'];
  requireValid(Object.keys(raw).every(key => allowed.includes(key)));
  requireValid(['proof_available', 'verified', 'failed', 'unavailable'].includes(raw.status as string));
  const out: StoredVerification = { status: raw.status as StoredVerification['status'] };
  if (raw.checkedAt !== undefined) {
    requireValid(validIsoDate(raw.checkedAt));
    out.checkedAt = raw.checkedAt;
  }
  for (const key of ['verifierVersion', 'scope', 'method', 'integrityStatus', 'signatureStatus'] as const) {
    const item = raw[key];
    if (item !== undefined) {
      requireValid(typeof item === 'string' && !hasControls(item) && bytes(item) <= 256);
      out[key] = item;
    }
  }
  return out;
}

export { pageUrl };

export function linkFields(raw: string, image?: string): Link & { dedupKey: string } {
  // Page-only records predate the capture policy and must remain readable verbatim.
  const url = image === undefined ? pageUrl(raw) : capturePageUrl(raw);
  if (image === undefined) return { url, dedupKey: url };
  const normalized = imageUrl(image);
  // Neither canonical URL can contain a literal space, so this pair is unambiguous.
  return { url, imageUrl: normalized, dedupKey: `${url} ${normalized}` };
}

function baseFields(value: unknown): Base {
  requireValid(value && typeof value === 'object' && !Array.isArray(value));
  const { id, addedAt, rooms } = value as { id: unknown; addedAt: unknown; rooms: unknown };
  requireValid(typeof id === 'string' && UUID.test(id));
  requireValid(Number.isSafeInteger(addedAt) && (addedAt as number) >= 0 && (addedAt as number) <= 253402300799);
  return { id, addedAt: addedAt as number, rooms: normalizeRooms(rooms ?? []) };
}

function metaFields(value: Record<string, unknown>, base: Base): Meta {
  requireValid(value.schemaVersion === undefined || value.schemaVersion === 1);
  const source = (value.source ?? 'manual') as Source;
  requireValid((SOURCES as readonly string[]).includes(source));
  const fallback = new Date(base.addedAt * 1000).toISOString();
  const createdAt = value.createdAt ?? fallback;
  const updatedAt = value.updatedAt ?? createdAt;
  requireValid(validIsoDate(createdAt) && validIsoDate(updatedAt));
  requireValid(typeof updatedAt === 'string' && typeof createdAt === 'string' && Date.parse(updatedAt) >= Date.parse(createdAt));
  const title = normalizeTitle(value.title);
  const creatorLabel = normalizeCreator(value.creatorLabel);
  const tags = normalizeTags(value.tags);
  const note = normalizeNote(value.note);
  if (value.dedupKey !== undefined) requireValid(typeof value.dedupKey === 'string' && bytes(value.dedupKey) <= 4096 && value.dedupKey.length > 0);
  return {
    schemaVersion: 1,
    ...(title !== undefined ? { title } : {}),
    ...(creatorLabel !== undefined ? { creatorLabel } : {}),
    tags,
    ...(note !== undefined ? { note } : {}),
    source,
    createdAt: createdAt as string,
    updatedAt: updatedAt as string,
    dedupKey: typeof value.dedupKey === 'string' ? value.dedupKey : '',
  };
}

/** Validates and canonicalizes a stored bookmark row. */
export function bookmark(value: Bookmark): Bookmark {
  requireValid(value && typeof value === 'object');
  const base = baseFields(value);
  const meta = metaFields(value as unknown as Record<string, unknown>, base);
  let row: Bookmark;
  if ('url' in value) {
    requireValid(!('workKey' in value || 'proofDigest' in value || 'token' in value));
    const verification = normalizeVerification((value as unknown as Record<string, unknown>).verification);
    row = {
      ...base, ...meta, ...linkFields(value.url, value.imageUrl),
      ...(verification && verification.status !== 'unavailable' ? { verification } : {}),
    };
    requireValid(!meta.dedupKey || meta.dedupKey === row.dedupKey);
  } else {
    requireValid(!('imageUrl' in value) && !('verification' in value));
    for (const key of [value.workKey, value.proofDigest]) {
      requireValid(typeof key === 'string' && /^[a-f0-9]{64}$/.test(key));
    }
    row = { ...base, ...meta, dedupKey: meta.dedupKey || `chm:${value.workKey}`, workKey: value.workKey, proofDigest: value.proofDigest };
    requireValid(row.dedupKey === `chm:${row.workKey}`);
  }
  requireValid(bytes(JSON.stringify(row)) <= MAX_BOOKMARK_BYTES && encode(row).length <= MAX_BOOKMARK_BYTES);
  return row;
}

export function makeMeta(input: Partial<Meta> & { source: Source; now?: string }): Meta {
  const now = input.now ?? new Date().toISOString();
  const createdAt = input.createdAt ?? now;
  return {
    schemaVersion: 1,
    ...(normalizeTitle(input.title) !== undefined ? { title: normalizeTitle(input.title) } : {}),
    ...(normalizeCreator(input.creatorLabel) !== undefined ? { creatorLabel: normalizeCreator(input.creatorLabel) } : {}),
    tags: normalizeTags(input.tags),
    ...(normalizeNote(input.note) !== undefined ? { note: normalizeNote(input.note) } : {}),
    source: input.source,
    createdAt,
    updatedAt: input.updatedAt ?? now,
    dedupKey: input.dedupKey ?? '',
  };
}

export type DecodedFile = {
  format: 'chm-collect' | 'legacy';
  exportedAt?: string;
  items: Portable[];
};

function canonicalItemForCompare(
  base: Base,
  meta: Partial<Meta> | null,
  kind: Link | { token: string },
): Record<string, unknown> {
  if (!meta) return { id: base.id, addedAt: base.addedAt, rooms: base.rooms, ...kind };
  const out: Record<string, unknown> = {
    id: base.id,
    addedAt: base.addedAt,
    rooms: base.rooms,
    schemaVersion: 1,
    ...(meta.title !== undefined ? { title: meta.title } : {}),
    ...(meta.creatorLabel !== undefined ? { creatorLabel: meta.creatorLabel } : {}),
    tags: meta.tags,
    ...(meta.note !== undefined ? { note: meta.note } : {}),
    source: meta.source,
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
    dedupKey: meta.dedupKey,
    ...kind,
  };
  return out;
}

// The local interchange format is strict JSON. Re-encoding catches duplicate
// keys, unknown fields and non-canonical input; legacy v1 files remain readable.
export function decodeFile(text: string): DecodedFile {
  requireValid(bytes(text) <= MAX_FILE_BYTES);
  const file = JSON.parse(text) as Record<string, unknown>;
  requireValid(file && typeof file === 'object' && !Array.isArray(file));

  const legacy = file.version === 1 && !('format' in file);
  if (legacy) {
    requireValid(Object.keys(file).sort().join(',') === 'items,version' && Array.isArray(file.items));
  } else {
    requireValid(file.format === 'chm-collect' && file.schemaVersion === 1 && Array.isArray(file.items));
    requireValid(Object.keys(file).every((key) => ['format', 'schemaVersion', 'exportedAt', 'items'].includes(key)));
    requireValid(validIsoDate(file.exportedAt));
  }
  const rawItems = file.items as unknown[];
  requireValid(rawItems.length <= MAX_ITEMS);
  const seenIds = new Set<string>();
  const seenDedup = new Set<string>();
  const items: Portable[] = [];
  const canonical: Record<string, unknown>[] = [];

  for (const raw of rawItems) {
    requireValid(raw && typeof raw === 'object' && !Array.isArray(raw));
    const value = raw as Record<string, unknown>;
    const base = baseFields(value);
    requireValid(!seenIds.has(base.id));
    seenIds.add(base.id);

    const allowed = ['id', 'addedAt', 'rooms', 'url', 'imageUrl', 'token', 'workKey', 'proofDigest',
      'schemaVersion', 'title', 'creatorLabel', 'tags', 'note', 'source', 'createdAt', 'updatedAt', 'dedupKey'];
    for (const key of Object.keys(value)) requireValid(allowed.includes(key) && key !== 'workKey' && key !== 'proofDigest');

    let kind: Link | { token: string };
    let linkKey: string | undefined;
    if ('url' in value) {
      requireValid(!('token' in value));
      const { dedupKey, ...link } = linkFields(value.url as string, value.imageUrl as string | undefined);
      linkKey = dedupKey;
      kind = link;
    } else {
      requireValid(!('imageUrl' in value));
      requireValid(typeof value.token === 'string' && /^[A-Za-z0-9_-]{1,2731}$/.test(value.token));
      kind = { token: value.token };
    }

    if (legacy) {
      requireValid(Object.keys(value).sort().join(',') === (linkKey ? 'addedAt,id,rooms,url' : 'addedAt,id,rooms,token'));
      const fallback = new Date(base.addedAt * 1000).toISOString();
      items.push({
        ...base, ...kind, schemaVersion: 1, source: 'import', tags: [], createdAt: fallback, updatedAt: fallback,
        ...(linkKey ? { dedupKey: linkKey } : {}),
      });
      canonical.push(canonicalItemForCompare(base, null, kind));
      continue;
    }

    const meta = metaFields(value, base);
    const dedupKey = meta.dedupKey || (linkKey ?? '');
    if (linkKey) requireValid(dedupKey === linkKey);
    if (dedupKey) requireValid(!seenDedup.has(dedupKey));
    if (dedupKey) seenDedup.add(dedupKey);
    const item: Portable = {
      id: base.id, addedAt: base.addedAt, rooms: base.rooms, ...kind,
      schemaVersion: 1,
      ...(meta.title !== undefined ? { title: meta.title } : {}),
      ...(meta.creatorLabel !== undefined ? { creatorLabel: meta.creatorLabel } : {}),
      tags: meta.tags,
      ...(meta.note !== undefined ? { note: meta.note } : {}),
      source: meta.source,
      createdAt: meta.createdAt, updatedAt: meta.updatedAt,
      ...(dedupKey ? { dedupKey } : {}),
    };
    items.push(item);
    canonical.push(canonicalItemForCompare(base, { ...meta, dedupKey }, kind));
  }

  const expected = legacy
    ? JSON.stringify({ version: 1, items: canonical })
    : JSON.stringify({ format: 'chm-collect', schemaVersion: 1, exportedAt: file.exportedAt, items: canonical });
  requireValid(expected === text);
  return legacy ? { format: 'legacy', items } : { format: 'chm-collect', exportedAt: file.exportedAt as string, items };
}

export function encodeFile(items: Portable[], exportedAt = new Date().toISOString()): string {
  requireValid(items.length <= MAX_ITEMS && validIsoDate(exportedAt));
  const ids = new Set<string>();
  const keys = new Set<string>();
  const encoded = items.map((item) => {
    const base = baseFields(item);
    const meta = metaFields(item, base);
    requireValid(!ids.has(base.id));
    ids.add(base.id);
    let kind: Link | { token: string };
    if ('url' in item) {
      requireValid(!('token' in item));
      const { dedupKey, ...link } = linkFields(item.url, item.imageUrl);
      requireValid(!meta.dedupKey || meta.dedupKey === dedupKey);
      meta.dedupKey = dedupKey;
      kind = link;
      requireValid(bytes(JSON.stringify({ ...base, ...meta, ...link })) <= MAX_BOOKMARK_BYTES);
    } else {
      requireValid(!('imageUrl' in item) && /^[A-Za-z0-9_-]{1,2731}$/.test(item.token));
      kind = { token: item.token };
    }
    requireValid(meta.dedupKey && !keys.has(meta.dedupKey));
    keys.add(meta.dedupKey);
    return canonicalItemForCompare(base, meta, kind);
  });
  const text = JSON.stringify({ format: 'chm-collect', schemaVersion: 1, exportedAt, items: encoded });
  if (bytes(text) > MAX_FILE_BYTES) throw new Error('File too large');
  return text;
}
