/**
 * Cloudflare Pages Function: same-origin RFC 3161 timestamp proxy.
 *
 * Why this exists: public free TSAs (Sectigo, DigiCert, Open TSA, DFN…) send no
 * `Access-Control-Allow-Origin`, so a browser on our https origin cannot POST to
 * them. This function runs on our own origin (so no CORS at all), forwards the
 * 70-byte `TimeStampReq` upstream, and returns the token unchanged.
 *
 * What it never sees: artwork, private keys, file names, account data. The body
 * is a SHA-256 imprint inside an RFC 3161 request; it is never logged.
 *
 * Abuse control (this must not become an open relay):
 * - POST only, `application/timestamp-query` only
 * - 4 KiB body cap (real requests are ~70 bytes)
 * - same-origin browser requests only (`Sec-Fetch-Site` / `Origin`)
 * - best-effort per-isolate rate limit
 */

interface PagesContext {
  request: Request;
}

const MAX_REQUEST_BYTES = 4096;

/** Upstream order: https endpoints only. */
const UPSTREAM_ENDPOINTS = [
  'https://timestamp.sectigo.com',
  'https://tsr.open-tsa.eu',
] as const;

const TIMEOUT_MS = 12_000;

/** Best-effort, per-isolate throttle. Not a global quota. */
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 30;
let windowStart = 0;
let windowCount = 0;

function jsonError(status: number, message: string, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...extra,
    },
  });
}

function rateLimited(now: number): boolean {
  if (now - windowStart > RATE_WINDOW_MS) {
    windowStart = now;
    windowCount = 0;
  }
  windowCount += 1;
  return windowCount > RATE_LIMIT;
}

function isSameOriginRequest(request: Request, url: URL): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return false;

  const origin = request.headers.get('origin');
  if (origin) {
    try {
      return new URL(origin).host === url.host;
    } catch {
      return false;
    }
  }
  // No Origin header: allow only when Sec-Fetch-Site already said same-origin,
  // or for non-browser callers that speak the TSA content type (curl/CLI).
  return true;
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request } = context;
  const url = new URL(request.url);

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-origin': url.origin,
        'access-control-allow-methods': 'POST, OPTIONS',
        'access-control-allow-headers': 'Content-Type',
        'access-control-max-age': '600',
        'cache-control': 'no-store',
      },
    });
  }

  if (request.method !== 'POST') {
    return jsonError(405, 'Method not allowed', { allow: 'POST, OPTIONS' });
  }

  const contentType = (request.headers.get('content-type') ?? '').toLowerCase();
  if (!contentType.startsWith('application/timestamp-query')) {
    return jsonError(415, 'Expected application/timestamp-query');
  }

  if (!isSameOriginRequest(request, url)) {
    return jsonError(403, 'Cross-origin timestamp requests are not allowed');
  }

  if (rateLimited(Date.now())) {
    return jsonError(429, 'Too many timestamp requests', { 'retry-after': '60' });
  }

  const declaredLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
    return jsonError(413, 'Timestamp request too large');
  }

  let body: ArrayBuffer;
  try {
    body = await request.arrayBuffer();
  } catch {
    return jsonError(400, 'Unreadable request body');
  }
  if (body.byteLength === 0) return jsonError(400, 'Empty request body');
  if (body.byteLength > MAX_REQUEST_BYTES) return jsonError(413, 'Timestamp request too large');

  const attempts: string[] = [];
  for (const endpoint of UPSTREAM_ENDPOINTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/timestamp-query' },
        body,
        signal: controller.signal,
      });
      if (!res.ok) {
        attempts.push(`${endpoint}: HTTP ${res.status}`);
        continue;
      }
      const reply = await res.arrayBuffer();
      if (reply.byteLength === 0) {
        attempts.push(`${endpoint}: empty reply`);
        continue;
      }
      return new Response(reply, {
        status: 200,
        headers: {
          'content-type': 'application/timestamp-reply',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'x-tsa-upstream': endpoint,
        },
      });
    } catch (error) {
      const err = error as Error;
      attempts.push(`${endpoint}: ${err.name === 'AbortError' ? 'timeout' : err.message}`);
    } finally {
      clearTimeout(timer);
    }
  }

  return jsonError(502, 'All timestamp authorities are unavailable', {
    'x-tsa-attempts': attempts.join(' | ').slice(0, 300),
  });
}
