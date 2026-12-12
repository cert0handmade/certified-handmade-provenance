import {
  buildTimeStampRequest,
  createTsaNonce,
  parseTimeStampResponse,
  tsaNonceToHex,
} from './rfc3161';
import type { TsaTokenInfo } from './rfc3161';
import { browserTsaTargets, SAME_ORIGIN_TSA_PATH } from './endpoints';

export interface TsaFetchSuccess {
  ok: true;
  endpoint: string;
  tokenBytes: Uint8Array;
  info: TsaTokenInfo;
  nonceHex: string;
}

export interface TsaFetchFailure {
  ok: false;
  /** Human-readable reason suitable for the UI. */
  reason: string;
  /** Per-endpoint diagnostics, in the order they were tried. */
  attempts: { endpoint: string; error: string }[];
}

export type TsaFetchResult = TsaFetchSuccess | TsaFetchFailure;

const REQUEST_TIMEOUT_MS = 12_000;
const MAX_REPLY_BYTES = 256 * 1024;

async function postTimestamp(endpoint: string, body: Uint8Array): Promise<Uint8Array> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/timestamp-query' },
      body: body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer,
      signal: controller.signal,
      // The hashes we send are not secrets, but never attach cookies.
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength === 0) throw new Error('empty reply');
    if (buf.byteLength > MAX_REPLY_BYTES) throw new Error('reply too large');
    return buf;
  } catch (error) {
    const err = error as Error;
    if (err.name === 'AbortError') throw new Error('timeout', { cause: error });
    if (err instanceof TypeError) {
      // fetch() rejects with TypeError on CORS / network failure.
      throw new Error('blocked (CORS or network)', { cause: error });
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ask a free public TSA to stamp `hash` (the artwork SHA-256).
 *
 * Tries each browser-reachable endpoint once, in order, then the same-origin
 * Pages Function if present. Never throws: signing must continue at a lower
 * proof level when no TSA is reachable.
 */
export async function requestTimestamp(params: {
  hash: Uint8Array;
  expectedSha256Hex: string;
  origin?: string;
}): Promise<TsaFetchResult> {
  const attempts: { endpoint: string; error: string }[] = [];
  const targets = browserTsaTargets(params.origin);

  for (const endpoint of targets) {
    const isSameOrigin = endpoint.endsWith(SAME_ORIGIN_TSA_PATH);
    // A missing Pages Function answers 404 with HTML; probe it quietly and only
    // report it when it is the last option.
    for (let tryIndex = 0; tryIndex < 2; tryIndex += 1) {
      const nonce = createTsaNonce();
      try {
        const request = buildTimeStampRequest({ hash: params.hash, nonce });
        const reply = await postTimestamp(endpoint, request);
        const info = parseTimeStampResponse(reply, tsaNonceToHex(nonce));

        if (info.status !== 'granted') throw new Error(`status ${info.status}`);
        if (info.messageImprintHex !== params.expectedSha256Hex.toLowerCase()) {
          throw new Error('imprint mismatch');
        }
        if (!info.genTime) throw new Error('no genTime');

        return {
          ok: true,
          endpoint,
          tokenBytes: reply,
          info,
          nonceHex: tsaNonceToHex(nonce),
        };
      } catch (error) {
        const message = (error as Error).message;
        attempts.push({ endpoint, error: message });
        // Only retry transient failures on the same endpoint, once.
        const transient = message === 'timeout' || message === 'empty reply';
        if (!transient || tryIndex === 1) break;
      }
    }
    if (isSameOrigin && attempts.at(-1)?.error === 'HTTP 404') {
      // Not deployed: drop the noise from the user-facing diagnostics.
      attempts.pop();
    }
  }

  const reason =
    attempts.length === 0
      ? 'No TSA endpoint available'
      : attempts.every((a) => a.error.includes('blocked'))
        ? 'TSA unreachable from this browser (CORS). Use the CLI: npm run tsa'
        : `TSA unavailable: ${attempts.at(-1)?.error ?? 'unknown error'}`;

  return { ok: false, reason, attempts };
}
