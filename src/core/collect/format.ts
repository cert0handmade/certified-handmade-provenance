import { encode } from 'cborg';

export const maxItems = 1000;
export const maxBytes = 4 * 1024 * 1024;
const bytes = (s: string) => new TextEncoder().encode(s).length;

export type Base = { id: string; addedAt: number; rooms: string[] };
export type Bookmark = Base & ({ url: string } | { workKey: string; proofDigest: string });
export type Portable = Base & ({ url: string } | { token: string });

function requireValid(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid Collect record');
}

export function pageUrl(raw: string): string {
  requireValid(typeof raw === 'string' && raw.length <= 768 && /^https:\/\/[^/]/i.test(raw));
  requireValid(!/[\s\\?#@\p{Cc}\p{Cf}]|%(?:23|3f|40|25)/iu.test(raw));
  const url = new URL(raw);
  requireValid(!url.username && !url.password && url.href.length <= 768);
  return url.href;
}

function fields(value: unknown): Base {
  requireValid(value && typeof value === 'object' && !Array.isArray(value));
  const { id, addedAt, rooms } = value as Base;
  requireValid(typeof id === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id));
  requireValid(Number.isSafeInteger(addedAt) && addedAt >= 0 && addedAt <= 253402300799);
  requireValid(Array.isArray(rooms) && rooms.length <= 8 && new Set(rooms).size === rooms.length);
  for (const name of rooms) {
    requireValid(typeof name === 'string' && name.trim() === name && name.length > 0 && name.length <= 32);
    requireValid(!/[\p{Cc}\p{Cf}\p{Cs}]|:\/\/|data:|nsec1/iu.test(name));
  }
  return { id, addedAt, rooms };
}

export function bookmark(value: Bookmark): Bookmark {
  const base = fields(value);
  let row: Bookmark;
  if ('url' in value) row = { ...base, url: pageUrl(value.url) };
  else {
    for (const key of [value.workKey, value.proofDigest]) {
      requireValid(typeof key === 'string' && /^[a-f0-9]{64}$/.test(key));
    }
    row = { ...base, workKey: value.workKey, proofDigest: value.proofDigest };
  }
  requireValid(bytes(JSON.stringify(row)) <= 1024 && encode(row).length <= 1024);
  return row;
}

// The local interchange format is intentionally compact JSON. Re-encoding catches
// duplicate keys (including escaped names), unknown fields and noncanonical input.
export function decodeFile(text: string): Portable[] {
  requireValid(bytes(text) <= maxBytes);
  const file = JSON.parse(text);
  requireValid(file?.version === 1 && Array.isArray(file.items) && file.items.length <= maxItems);
  const seen = new Set<string>();
  const items = file.items.map((value: Portable) => {
    const base = fields(value);
    requireValid(!seen.has(base.id));
    seen.add(base.id);
    if ('url' in value) return { ...base, url: pageUrl(value.url) };
    requireValid(typeof value.token === 'string' && /^[A-Za-z0-9_-]{1,2731}$/.test(value.token));
    return { ...base, token: value.token };
  });
  requireValid(JSON.stringify({ version: 1, items }) === text);
  return items;
}
