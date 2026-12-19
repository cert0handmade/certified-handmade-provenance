import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createOutbox } from '../../connectors/chrome/outbox.js';
import { renderPolicy } from '../../connectors/chrome/sync-url.mjs';
import {
  DEFAULT_GALLERY_ORIGIN, normalizeGalleryOrigin,
} from '../../connectors/chrome/gallery.js';

const origin = 'https://www.certified-handmade.com';
const gallery = { id: 'chm', origin, frameId: 0, documentId: 'gallery', tab: { id: 3 }, url: `${origin}/collect` };
const artist = { ...gallery, origin: 'https://art.test', documentId: 'artist', url: 'https://art.test/1?utm_source=x' };
const request = (type: string) => ({ type, requestId: crypto.randomUUID(), protocolVersion: 1 });
const capture = { ...request('CAPTURE'), imageUrl: 'https://art.test/1.png' };

function setup(galleryOrigin?: string) {
  let items: unknown[] = [];
  const restart = () => createOutbox('chm', async () => structuredClone(items),
    async (rows: unknown[]) => { items = structuredClone(rows); },
    galleryOrigin ? async () => galleryOrigin : undefined);
  return { send: restart(), restart };
}

it('keeps the installable extension on the same URL policy as the web app', () => {
  expect(readFileSync('connectors/chrome/url.js', 'utf8')).toBe(renderPolicy());
});

it('normalizes gallery origins and rejects unsafe ones', () => {
  expect(DEFAULT_GALLERY_ORIGIN).toBe('https://www.certified-handmade.com');
  expect(normalizeGalleryOrigin('https://gallery.example.org/')).toBe('https://gallery.example.org');
  expect(normalizeGalleryOrigin('http://localhost:5173')).toBe('http://localhost:5173');
  for (const raw of [
    'http://gallery.example.org', 'https://gallery.example.org/path', 'https://user:pass@gallery.example.org',
    'javascript:alert(1)', 'https://*.example.org', 'https://gallery.example.org.', '',
  ]) expect(normalizeGalleryOrigin(raw), raw).toBeNull();
});

it('supports a configured self-hosted gallery origin without accepting captures from it', async () => {
  const customOrigin = 'https://gallery.example.org';
  const { send } = setup(customOrigin);
  const customGallery = { ...gallery, origin: customOrigin, url: `${customOrigin}/collect`, documentId: 'custom-gallery' };
  const [item] = await Promise.all([send(capture, artist), send(capture, artist)]);
  expect((await send(request('PULL_CAPTURES'), customGallery)).captures).toHaveLength(1);
  await expect(send(request('PULL_CAPTURES'), gallery)).rejects.toThrow();
  await expect(send(capture, customGallery)).rejects.toThrow();
  await expect(send(capture, { ...artist, origin: customOrigin, url: `${customOrigin}/collect`, documentId: 'bad' })).rejects.toThrow();
  expect(item.captureId).toBeTruthy();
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

it('refuses captures from private AI chat URLs', async () => {
  const { send } = setup();
  const chat = { ...artist, origin: 'https://chatgpt.com', url: 'https://chatgpt.com/c/123' };
  await expect(send(capture, chat)).rejects.toThrow();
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

it('keeps a DeviantArt public CDN image URL with its token', async () => {
  const { send } = setup();
  const path = '/f/fcdd50ba-6241-472d-aaa5-08654a175254/dkzbwmn-9cb6be39-fe45-493c-9ba2-47ff9798f8c6.jpg';
  const payload = btoa(JSON.stringify({
    aud: ['urn:service:image.operations'],
    obj: [[{ path }]],
  })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const image = `https://images-wixmp-ed30a86b8c4ca887773594c2.wixmp.com${path}/v1/fill/w_802,h_996,q_70,strp/bubble_tea_by_h0ll0wl_dkzbwmn-pre.jpg?token=eyJhbGciOiJIUzI1NiJ9.${payload}.signature`;
  const result = await send({ ...capture, imageUrl: image }, artist);
  expect(result.pageOnly).toBe(false);
  const batch = await send(request('PULL_CAPTURES'), gallery);
  expect(batch.captures[0].imageUrl).toBe(image);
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
