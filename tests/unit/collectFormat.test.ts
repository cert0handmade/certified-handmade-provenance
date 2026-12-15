import { describe, expect, it } from 'vitest';
import {
  bookmark, decodeFile, encodeFile, makeMeta, MAX_BOOKMARK_BYTES, MAX_FILE_BYTES, pageUrl,
} from '../../src/core/collect/format';

const now = '2026-12-15T00:00:00.000Z';
const id = '11111111-1111-4111-8111-111111111111';
const entry = {
  id, addedAt: 1, rooms: ['空'], schemaVersion: 1 as const, tags: ['art'],
  source: 'manual' as const, createdAt: now, updatedAt: now, dedupKey: 'https://example.org/1',
  url: 'https://example.org/1',
};
const newFile = (items: unknown[]) => JSON.stringify({ format: 'chm-collect', schemaVersion: 1, exportedAt: now, items });
const legacyFile = (items: unknown[]) => JSON.stringify({ version: 1, items });

describe('Collect interchange format v2', () => {
  it('round-trips URL metadata through the canonical file format', () => {
    const text = encodeFile([entry], now);
    expect(decodeFile(text).items).toEqual([entry]);
    expect(JSON.parse(text)).toMatchObject({ format: 'chm-collect', schemaVersion: 1, exportedAt: now });
  });

  it('round-trips a proof token with metadata', () => {
    const item = {
      id, addedAt: 1, rooms: [], schemaVersion: 1 as const, title: 'Sunrise', creatorLabel: 'Aya',
      tags: ['#ink', 'paper'], note: 'line\nbreak', source: 'verify' as const, createdAt: now, updatedAt: now,
      dedupKey: 'chm:' + 'a'.repeat(64), token: 'Ab_-cd',
    };
    const decoded = decodeFile(encodeFile([{ ...item, tags: ['ink', 'paper'] }], now)).items[0];
    expect(decoded).toMatchObject({ title: 'Sunrise', creatorLabel: 'Aya', tags: ['ink', 'paper'], note: 'line\nbreak', token: 'Ab_-cd' });
  });

  it('accepts legacy version 1 files without losing records', () => {
    const decoded = decodeFile(legacyFile([{ id, addedAt: 1, rooms: ['空'], url: 'https://example.org/1' }]));
    expect(decoded.format).toBe('legacy');
    expect(decoded.items[0]).toMatchObject({ id, rooms: ['空'], url: 'https://example.org/1', source: 'import', tags: [], createdAt: '1970-01-01T00:00:01.000Z' });
  });

  it('accepts public HTTPS query/fragment URLs and rejects unsafe ones', () => {
    expect(pageUrl('https://example.org/art?x=1#part')).toBe('https://example.org/art?x=1#part');
    for (const url of ['http://example.org/1', 'javascript:alert(1)', 'https://user:pass@example.org/1',
      'https://localhost/1', 'https://127.0.0.1/1', 'https://[::1]/1', 'https://example.org:8443/1',
      'https://example.org/a b', 'https://example.org/a\\b']) {
      expect(() => pageUrl(url), url).toThrow();
    }
    expect(() => pageUrl('https://example.org/a\u0000')).toThrow();
  });

  it('rejects unknown fields, forged versions, duplicate keys, and malformed metadata', () => {
    for (const file of [
      newFile([{ ...entry, assets: [] }]),
      newFile([{ ...entry, verification: { status: 'verified' } }]),
      newFile([{ ...entry, tags: ['a', 'a'] }]),
      newFile([{ ...entry, title: 'x'.repeat(600) }]),
      newFile([{ ...entry, source: 'unknown' }]),
      newFile([{ ...entry, createdAt: 'not-a-date' }]),
      newFile([{ ...entry, updatedAt: '2020-01-01T00:00:00.000Z' }]),
      newFile([{ ...entry, id: 'bad' }]),
      newFile([{ ...entry, dedupKey: 'https://example.org/other' }]),
      newFile([entry, entry]),
      '{"format":"chm-collect","schemaVersion":1,"exportedAt":"2026-12-15T00:00:00.000Z","format":"x","items":[]}',
      '{"format":"chm-collect","schemaVersion":2,"exportedAt":"2026-12-15T00:00:00.000Z","items":[]}',
      JSON.stringify({ version: 1, items: [entry] }),
      'not json',
    ]) {
      expect(() => decodeFile(file), file.slice(0, 120)).toThrow();
    }
  });

  it('enforces tag, note, title, and bookmark byte budgets', () => {
    expect(() => bookmark({ ...entry, tags: Array.from({ length: 17 }, (_, i) => `t${i}`) } as never)).toThrow();
    expect(() => bookmark({ ...entry, note: 'あ'.repeat(1400) } as never)).toThrow(); // 4200 UTF-8 bytes
    expect(() => bookmark({ ...entry, title: 'あ'.repeat(171) } as never)).toThrow(); // 513 UTF-8 bytes
    const longUrl = 'https://example.org/' + 'a'.repeat(3800);
    const row = bookmark({ ...entry, dedupKey: longUrl, url: longUrl } as never);
    expect(row.url).toBe(longUrl);
    expect(new TextEncoder().encode(JSON.stringify(row)).length).toBeLessThanOrEqual(MAX_BOOKMARK_BYTES);
    expect(() => bookmark({ ...entry, note: 'x'.repeat(4096), title: 'y'.repeat(500), url: 'https://example.org/' + 'a'.repeat(3900), dedupKey: 'https://example.org/' + 'a'.repeat(3900) } as never)).toThrow();
  });

  it('bounds file size and item count without unbounded parse', () => {
    expect(() => decodeFile(' '.repeat(MAX_FILE_BYTES + 1))).toThrow();
    const many = Array.from({ length: 10001 }, (_, i) => ({
      ...entry, id: `${String(i).padStart(8, '0')}-1111-4111-8111-111111111111`,
      url: `https://example.org/${i}`, dedupKey: `https://example.org/${i}`,
    }));
    expect(() => decodeFile(newFile(many))).toThrow();
  });

  it('normalizes metadata and keeps user-entered labels unverified', () => {
    const meta = makeMeta({ source: 'manual', title: '  Title  ', creatorLabel: '  Someone  ', tags: [' #Tag '], note: ' hi ', now });
    expect(meta).toMatchObject({ title: 'Title', creatorLabel: 'Someone', tags: ['Tag'], note: 'hi' });
    expect(meta).not.toHaveProperty('verified');
  });
});
