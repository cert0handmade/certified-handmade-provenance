/** Small, dependency-free helpers shared by the fallback transports. */

export function isBrowserRuntime(): boolean {
  return typeof globalThis !== 'undefined' && typeof globalThis.WebSocket !== 'undefined';
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'unknown error';
}

/**
 * Resolves with the given promise, or rejects with a timeout error.
 * The underlying promise keeps running; callers that race must attach their own
 * catch handler so a late rejection never becomes an unhandled rejection.
 */
export function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label = 'operation'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = globalThis.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        globalThis.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        globalThis.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** True when `fetch` exists and the browser reports an online connection. */
export function canUseNetwork(): boolean {
  if (typeof fetch !== 'function') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  return true;
}

/** Returns a lowercase, trimmed CID-like token or null. */
export function normalizeCid(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 160) return null;
  // CIDv0 (base58btc, always Qm...) or CIDv1 multibase:
  //   b/B + base32 (version 1 starts with 'a'/'A'), k/K + base36, z + base58btc.
  if (/^Qm[1-9A-HJ-NP-Za-km-z]{44}$/.test(trimmed)) return trimmed;
  if (/^b[a-z2-7]{20,120}$/.test(trimmed)) return trimmed;
  if (/^B[A-Z2-7]{20,120}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^k[0-9a-z]{20,120}$/.test(trimmed)) return trimmed;
  if (/^K[0-9A-Z]{20,120}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^z[1-9A-HJ-NP-Za-km-z]{20,120}$/.test(trimmed)) return trimmed;
  return null;
}

/** Accepts a bare CID, `ipfs://<cid>` or a gateway URL ending in `/ipfs/<cid>`. */
export function extractCidFromInput(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const bare = normalizeCid(trimmed);
  if (bare) return bare;
  const ipfsScheme = /^ipfs:\/\/([^/?#]+)/i.exec(trimmed);
  if (ipfsScheme) return normalizeCid(ipfsScheme[1]);
  const gateway = /\/ipfs\/([^/?#]+)/i.exec(trimmed);
  if (gateway) return normalizeCid(gateway[1]);
  return null;
}

/**
 * Adds an optional `cid` query parameter to a proof URL.
 * The existing `/N/<id>` route ignores unknown query parameters, so older
 * readers keep working; the CID is only a progressive-enhancement hint.
 */
export function appendOptionalCidToUrl(url: string, cid: string | null): string {
  if (!cid || typeof url !== 'string') return url;
  const hashIndex = url.indexOf('#');
  const base = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const fragment = hashIndex >= 0 ? url.slice(hashIndex) : '';
  if (/[?&]cid=/i.test(base)) return url;
  return `${base}${base.includes('?') ? '&' : '?'}cid=${encodeURIComponent(cid)}${fragment}`;
}

/** Reads `?cid=` from a proof URL / arbitrary proof input. */
export function readOptionalCidFromUrl(input: string): string | null {
  if (typeof input !== 'string') return null;
  const match = /[?&]cid=([^&#\s]+)/i.exec(input);
  if (!match) return null;
  try {
    return normalizeCid(decodeURIComponent(match[1]));
  } catch {
    return normalizeCid(match[1]);
  }
}
