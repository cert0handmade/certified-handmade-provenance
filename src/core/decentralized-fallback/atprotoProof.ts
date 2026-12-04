/**
 * AT Protocol (Bluesky PDS) decentralized fallback transport for Certified Handmade.
 *
 * - Zero third-party SDK dependencies (uses standard fetch + XRPC REST).
 * - Zero background discovery, zero DNS-over-HTTPS, zero unsolicited connections.
 * - Read path (verification) requires NO login: calls public `com.atproto.repo.getRecord`.
 * - Write path is strictly opt-in: requires user-supplied PDS URL, DID, and session token.
 * - Only lightweight proof metadata / ciphertext is stored—never artwork pixels or private keys.
 */

import { getAdaptiveTimeoutMs } from '../network/lowBandwidth';
import { withTimeout } from './utils';

export const ATPROTO_PROOF_COLLECTION = 'com.certifiedhandmade.proof';
export const DEFAULT_ATPROTO_PUBLIC_PDS = 'https://bsky.social';
export const ATPROTO_FETCH_TIMEOUT_MS = 6_000;

export interface ParsedAtProtoProofUri {
  uri: string;
  did: string;
  collection: string;
  rkey: string;
  pdsUrl: string;
}

export interface AtProtoProofRecord {
  $type: typeof ATPROTO_PROOF_COLLECTION;
  version: 1;
  proofBase64Url: string;
  lookupHash?: string;
  artworkId?: string;
  createdAt: string;
}

export interface AtProtoFetchResult {
  ok: boolean;
  proofBytes?: Uint8Array;
  atUri?: string;
  error?: string;
}

export interface AtProtoPublishParams {
  pdsUrl: string;
  did: string;
  accessJwt: string;
  rkey: string;
  proofBase64Url: string;
  lookupHash?: string;
  artworkId?: string;
  fetchImpl?: typeof fetch;
}

export interface AtProtoPublishResult {
  ok: boolean;
  uri?: string;
  cid?: string;
  error?: string;
}

const DID_RE = /^did:(?:plc:[a-z2-7]{24}|web:[a-zA-Z0-9._:%-]+)$/;
const RKEY_RE = /^[A-Za-z0-9._~:-]{1,128}$/;

export function normalizeHttpsPdsUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

/**
 * Parses either a bare `at://<did>/com.certifiedhandmade.proof/<rkey>` URI
 * or an HTTPS URL containing `?at=at://...` (with optional `&pds=https://...`).
 */
export function parseAtProtoProofUri(input: string): ParsedAtProtoProofUri | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();

  let rawAtUri = trimmed;
  let explicitPds: string | null = null;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const atParam = url.searchParams.get('at');
      if (!atParam) return null;
      rawAtUri = atParam.trim();
      explicitPds = normalizeHttpsPdsUrl(url.searchParams.get('pds'));
    } catch {
      return null;
    }
  }

  if (!rawAtUri.startsWith('at://')) return null;
  const withoutScheme = rawAtUri.slice('at://'.length);
  const parts = withoutScheme.split('/');
  if (parts.length !== 3) return null;

  const [did, collection, rkey] = parts;
  if (!DID_RE.test(did)) return null;
  if (collection !== ATPROTO_PROOF_COLLECTION) return null;
  if (!RKEY_RE.test(rkey)) return null;

  const pdsUrl = explicitPds ?? DEFAULT_ATPROTO_PUBLIC_PDS;

  return {
    uri: `at://${did}/${collection}/${rkey}`,
    did,
    collection,
    rkey,
    pdsUrl,
  };
}

function decodeBase64UrlToBytes(b64url: string): Uint8Array | null {
  try {
    const normalized = b64url.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLen);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Read-only, unauthenticated XRPC lookup of a `com.certifiedhandmade.proof` record.
 */
export async function fetchProofFromAtProto(
  input: string,
  options?: { pdsUrl?: string; fetchImpl?: typeof fetch; timeoutMs?: number },
): Promise<AtProtoFetchResult> {
  const parsed = parseAtProtoProofUri(input);
  if (!parsed) {
    return { ok: false, error: 'Invalid AT Protocol proof URI' };
  }

  const pdsBase = normalizeHttpsPdsUrl(options?.pdsUrl) ?? parsed.pdsUrl;
  const endpoint = new URL('/xrpc/com.atproto.repo.getRecord', pdsBase);
  endpoint.searchParams.set('repo', parsed.did);
  endpoint.searchParams.set('collection', parsed.collection);
  endpoint.searchParams.set('rkey', parsed.rkey);

  const fetchFn = options?.fetchImpl ?? fetch;
  const timeoutMs = getAdaptiveTimeoutMs(options?.timeoutMs ?? ATPROTO_FETCH_TIMEOUT_MS);

  try {
    const response = await withTimeout(
      fetchFn(endpoint.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
      }),
      timeoutMs,
      'AT Protocol lookup timed out',
    );
    if (!response.ok) {
      return { ok: false, atUri: parsed.uri, error: `AT Protocol HTTP ${response.status}` };
    }
    const body = (await response.json()) as { value?: Partial<AtProtoProofRecord> };
    const value = body?.value;
    if (!value || typeof value.proofBase64Url !== 'string' || !value.proofBase64Url) {
      return { ok: false, atUri: parsed.uri, error: 'AT Protocol record missing proofBase64Url' };
    }
    const proofBytes = decodeBase64UrlToBytes(value.proofBase64Url);
    if (!proofBytes || proofBytes.length === 0) {
      return { ok: false, atUri: parsed.uri, error: 'Invalid base64url proof payload in AT Protocol record' };
    }
    return { ok: true, proofBytes, atUri: parsed.uri };
  } catch (err) {
    return {
      ok: false,
      atUri: parsed.uri,
      error: err instanceof Error ? err.message : 'AT Protocol lookup failed',
    };
  }
}

/**
 * Opt-in write path: publishes a lightweight proof record to the user's own PDS.
 */
export async function publishProofToAtProto(params: AtProtoPublishParams): Promise<AtProtoPublishResult> {
  const pdsBase = normalizeHttpsPdsUrl(params.pdsUrl);
  if (!pdsBase) return { ok: false, error: 'PDS URL must be a valid https:// origin' };
  if (!DID_RE.test(params.did)) return { ok: false, error: 'Invalid AT Protocol DID' };
  if (!RKEY_RE.test(params.rkey)) return { ok: false, error: 'Invalid record key (rkey)' };
  if (!params.accessJwt.trim()) return { ok: false, error: 'Missing accessJwt' };

  const record: AtProtoProofRecord = {
    $type: ATPROTO_PROOF_COLLECTION,
    version: 1,
    proofBase64Url: params.proofBase64Url,
    ...(params.lookupHash ? { lookupHash: params.lookupHash } : {}),
    ...(params.artworkId ? { artworkId: params.artworkId } : {}),
    createdAt: new Date().toISOString(),
  };

  const fetchFn = params.fetchImpl ?? fetch;
  const timeoutMs = getAdaptiveTimeoutMs(ATPROTO_FETCH_TIMEOUT_MS);

  try {
    const endpoint = new URL('/xrpc/com.atproto.repo.putRecord', pdsBase);
    const response = await withTimeout(
      fetchFn(endpoint.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.accessJwt}`,
        },
        body: JSON.stringify({
          repo: params.did,
          collection: ATPROTO_PROOF_COLLECTION,
          rkey: params.rkey,
          record,
        }),
      }),
      timeoutMs,
      'AT Protocol publish timed out',
    );
    if (!response.ok) {
      return { ok: false, error: `AT Protocol publish HTTP ${response.status}` };
    }
    const data = (await response.json()) as { uri?: string; cid?: string };
    return {
      ok: true,
      uri: data.uri ?? `at://${params.did}/${ATPROTO_PROOF_COLLECTION}/${params.rkey}`,
      cid: data.cid,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'AT Protocol publish failed',
    };
  }
}
