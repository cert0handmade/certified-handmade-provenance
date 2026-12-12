import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { onRequest } from '../../functions/api/tsa';

const reply = readFileSync(resolve(__dirname, '../fixtures/tsa/sectigo-sha256.tsr'));
const requestBody = new Uint8Array([0x30, 0x03, 0x02, 0x01, 0x01]);

function makeRequest(init: {
  method?: string;
  origin?: string | null;
  contentType?: string;
  body?: Uint8Array;
  secFetchSite?: string;
} = {}): Request {
  const headers = new Headers();
  headers.set('content-type', init.contentType ?? 'application/timestamp-query');
  if (init.origin !== null) headers.set('origin', init.origin ?? 'https://www.certified-handmade.com');
  if (init.secFetchSite) headers.set('sec-fetch-site', init.secFetchSite);
  const body = init.method === 'GET' ? undefined : (init.body ?? requestBody);
  return new Request('https://www.certified-handmade.com/api/tsa', {
    method: init.method ?? 'POST',
    headers,
    body,
  });
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(reply, { status: 200 })));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Pages Function /api/tsa', () => {
  it('proxies a timestamp request and returns the token unchanged', async () => {
    const res = await onRequest({ request: makeRequest() });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/timestamp-reply');
    expect(res.headers.get('x-tsa-upstream')).toBe('https://timestamp.sectigo.com');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(new Uint8Array(await res.arrayBuffer()).byteLength).toBe(reply.byteLength);
  });

  it('answers CORS preflight for same-origin tooling', async () => {
    const res = await onRequest({ request: makeRequest({ method: 'OPTIONS' }) });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-methods')).toContain('POST');
  });

  it('rejects non-POST methods', async () => {
    const res = await onRequest({ request: makeRequest({ method: 'GET' }) });
    expect(res.status).toBe(405);
  });

  it('rejects non timestamp-query content types', async () => {
    const res = await onRequest({ request: makeRequest({ contentType: 'application/json' }) });
    expect(res.status).toBe(415);
  });

  it('refuses cross-origin callers so it cannot be used as an open relay', async () => {
    const res = await onRequest({ request: makeRequest({ origin: 'https://evil.example' }) });
    expect(res.status).toBe(403);
    const blocked = await onRequest(
      { request: makeRequest({ origin: 'https://evil.example', secFetchSite: 'cross-site' }) },
    );
    expect(blocked.status).toBe(403);
  });

  it('caps the request body well below a normal image size', async () => {
    const res = await onRequest({
      request: makeRequest({ body: new Uint8Array(8192) }),
    });
    expect(res.status).toBe(413);
  });

  it('falls back to the next authority when the first fails', async () => {
    let call = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        call += 1;
        if (call === 1) return new Response('nope', { status: 503 });
        return new Response(reply, { status: 200 });
      }),
    );
    const res = await onRequest({ request: makeRequest() });
    expect(res.status).toBe(200);
    expect(res.headers.get('x-tsa-upstream')).toBe('https://tsr.open-tsa.eu');
  });

  it('returns 502 with attempt details when every authority fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 500 })));
    const res = await onRequest({ request: makeRequest() });
    expect(res.status).toBe(502);
    expect(res.headers.get('x-tsa-attempts')).toContain('sectigo');
  });
});
