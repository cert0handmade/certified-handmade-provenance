import { expect, it } from 'vitest';
import { bookmark, decodeFile, pageUrl } from '../../src/core/collect/format';

const entry = { id: crypto.randomUUID(), addedAt: 1, rooms: ['空'], url: 'https://example.org/1' };
const file = (items: unknown[]) => JSON.stringify({ version: 1, items });

it('accepts a minimal portable reference without merging URLs', () => {
  expect(decodeFile(file([entry, { ...entry, id: crypto.randomUUID() }]))).toHaveLength(2);
  expect(pageUrl('https://example.org')).toBe('https://example.org/');
});

it.each(['http://x.org', 'data:image/png;base64,a', 'https://a:b@x.org', 'https://x.org/?token=x',
  'https://x.org/p/#seed', 'https://x.org/%23secret', 'https://x.org/\nfoo', 'https://x.org/\\foo'])('rejects %s', url => {
  expect(() => pageUrl(url)).toThrow();
});

it('rejects smuggled fields, invalid versions, duplicate keys and malformed records', () => {
  for (const value of [{ ...entry, assets: [] }, { ...entry, token: 'a' }, { ...entry, id: 1 },
    { ...entry, rooms: ['x','x'] }, { ...entry, rooms: ['a'.repeat(33)] }, { ...entry, addedAt: -1 }]) {
    expect(() => decodeFile(file([value]))).toThrow();
  }
  expect(() => decodeFile(file([entry, entry]))).toThrow();
  expect(() => decodeFile('{"version":2,"version":1,"items":[]}')).toThrow();
  expect(() => decodeFile('{"version":2,"items":[]}')).toThrow();
});

it('enforces the actual 1 KiB bookmark budget even for individually valid fields', () => {
  const rooms = Array.from({length:8}, (_,i) => `${i}${'展'.repeat(31)}`);
  expect(() => bookmark({ ...entry, rooms, url: 'https://example.org/' + 'a'.repeat(300) })).toThrow();
});
