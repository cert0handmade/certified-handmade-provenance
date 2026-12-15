import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createOutbox } from '../../connectors/chrome/outbox.js';
import { renderPolicy } from '../../connectors/chrome/sync-url.mjs';

const origin = 'https://www.certified-handmade.com';
const gallery = { id: 'chm', origin, frameId: 0, documentId: 'gallery', tab: { id: 3 }, url: `${origin}/collect` };
const artist = { ...gallery, origin: 'https://art.test', documentId: 'artist', url: 'https://art.test/1?utm_source=x' };
const request = (type: string) => ({ type, requestId: crypto.randomUUID(), protocolVersion: 1 });
const capture = { ...request('CAPTURE'), imageUrl: 'https://art.test/1.png' };

function setup() {
  let items: unknown[] = [];
  const restart = () => createOutbox('chm', async () => structuredClone(items), async (rows: unknown[]) => { items = structuredClone(rows); });
  return { send: restart(), restart };
}

it('keeps the installable extension on the same URL policy as the web app', () => {
  expect(readFileSync('connectors/chrome/url.js', 'utf8')).toBe(renderPolicy());
});

it('survives worker restarts and concurrent clicks; binds ACKs to document, request and delivered IDs', async () => {
  const { send, restart } = setup();
  const [one, two] = await Promise.all([send(capture, artist), send(capture, artist)]);
  expect(one.captureId).toBe(two.captureId);
  const pull = request('PULL_CAPTURES');
  const batch = await send(pull, gallery);
  expect(batch.captures).toEqual([{ captureId: one.captureId, pageUrl: 'https://art.test/1', imageUrl: capture.imageUrl }]);
  const ack = { ...pull, type: 'ACK_CAPTURES', captureIds: [one.captureId] };
  await expect(send(ack, { ...gallery, documentId: 'other' })).rejects.toThrow();
  await expect(send({ ...ack, captureIds: [crypto.randomUUID()] }, gallery)).rejects.toThrow();
  const reopened = restart();
  await expect(reopened(ack, gallery)).rejects.toThrow();
  const next = request('PULL_CAPTURES');
  expect((await reopened(next, gallery)).captures).toEqual(batch.captures);
  await expect(reopened(ack, gallery)).rejects.toThrow();
  await reopened({ ...ack, requestId: next.requestId }, gallery);
  expect((await reopened(pull, gallery)).captures).toEqual([]);
});

it('refuses non-gallery senders, frames, extra fields and invalid versions', async () => {
  const { send } = setup();
  const pull = request('PULL_CAPTURES');
  for (const patch of [artist, { id: 'other' }, { origin: 'null' }, { frameId: 1 }, { url: origin + '/collect/fake' },
    { tab: undefined }, { tab: { id: -1 } }, { documentId: 1 }, { url: 'blob:' + origin + '/collect' }]) {
    await expect(send(pull, { ...gallery, ...patch })).rejects.toThrow();
  }
  await expect(send({ ...pull, protocolVersion: 2 }, gallery)).rejects.toThrow();
  await expect(send({ ...pull, unexpected: true }, gallery)).rejects.toThrow();
  await expect(send(capture, { ...artist, url: artist.url + '&token=abc' })).rejects.toThrow();
});

it('can undo only the originating operation before delivery; signed images become page-only', async () => {
  const { send } = setup();
  const { captureId } = await send({ ...capture, imageUrl: 'https://art.test/a?sig=abc' }, artist);
  const undo = { ...request('UNDO'), captureId };
  await expect(send(undo, { ...artist, documentId: 'other' })).rejects.toThrow();
  await send(undo, artist);
  expect((await send(request('PULL_CAPTURES'), gallery)).captures).toEqual([]);
  const queued = await send({ ...capture, imageUrl: 'https://art.test/a?sig=abc' }, artist);
  expect((await send(request('PULL_CAPTURES'), gallery)).captures).toEqual([{ captureId: queued.captureId, pageUrl: 'https://art.test/1' }]);
  await expect(send({ ...undo, captureId: queued.captureId }, artist)).rejects.toThrow();
});

it('falls back before a long URL pair exceeds the bookmark budget', async () => {
  const { send } = setup();
  const result = await send({ ...capture, imageUrl: 'https://art.test/' + 'a'.repeat(3900) }, artist);
  expect(result.pageOnly).toBe(true);
});

it.each([20, 3500])('splits batches by count and encoded envelope size (%i)', async length => {
  const { send } = setup();
  for (let i = 0; i < 101; i++) await send({ ...capture, imageUrl: `${capture.imageUrl}/${i}/${'aaaa/'.repeat(length / 5)}` }, artist);
  const batch = await send(request('PULL_CAPTURES'), gallery);
  expect(batch.captures.length).toBeGreaterThan(50);
  expect(batch.captures.length).toBeLessThanOrEqual(100);
  expect(new TextEncoder().encode(JSON.stringify(batch)).length).toBeLessThanOrEqual(256 * 1024);
});
