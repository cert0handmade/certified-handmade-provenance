/**
 * Read-side helpers: turn a proof input (Nostr URL, encrypted online-proof URL,
 * raw CID or gateway URL) into verified-at-the-verifier proof bytes.
 *
 * These helpers only run after the primary Nostr read has failed, or when the
 * caller explicitly supplied an IPFS pointer.
 */

import { ONLINE_PROOF_BASE, onlineProofLookup, parseOnlineProofUrl } from '../nostr/onlineProof';
import { fetchProofFromAtProto, parseAtProtoProofUri } from './atprotoProof';
import {
  extractNostrEventIdFromProofUrl,
  fetchProofRecordFromIpfs,
} from './ipfsProof';
import { findProofCid, proofIndexKeys } from './localIndex';
import { extractCidFromInput, readOptionalCidFromUrl } from './utils';

export interface FallbackResolution {
  ok: boolean;
  proofBytes?: Uint8Array;
  cid?: string;
  atUri?: string;
  source?: 'local' | 'gateway' | 'atproto';
  error?: string;
}

async function resolveCid(cid: string): Promise<FallbackResolution> {
  const result = await fetchProofRecordFromIpfs(cid);
  if (!result.ok || !result.proofBytes) {
    return { ok: false, cid, error: result.error ?? 'IPFS fallback unavailable' };
  }
  return { ok: true, cid, proofBytes: result.proofBytes, source: result.source };
}

/** Resolves an explicit CID / `ipfs://` / gateway URL from the proof input. */
export async function resolveExplicitIpfsProof(input: string): Promise<FallbackResolution | null> {
  const cid = extractCidFromInput(input) ?? readOptionalCidFromUrl(input);
  if (!cid) return null;
  return resolveCid(cid);
}

/**
 * Fallback for an encrypted `/p/#...` online-proof URL.
 * Uses the optional `?cid=` hint first, then the local CID index keyed by the
 * SHA-256 lookup derived from the URL fragment. Nostr is always tried first by
 * the caller; this function never contacts Nostr.
 */
export async function resolveOnlineProofFallbackBytes(onlineUrl: string): Promise<FallbackResolution | null> {
  if (!onlineUrl.startsWith(ONLINE_PROOF_BASE)) return null;

  // An explicit `?cid=` hint is enough; the legacy parser rejects query strings
  // so it must be handled before parsing the encrypted fragment.
  const cidHint = readOptionalCidFromUrl(onlineUrl);
  if (cidHint) return resolveCid(cidHint);

  let parsedUrl = onlineUrl;
  try {
    const url = new URL(onlineUrl);
    url.searchParams.delete('cid');
    parsedUrl = url.toString();
  } catch {
    // Fall back to the raw input.
  }
  const key = parseOnlineProofUrl(parsedUrl);
  if (!key) return null;
  try {
    const lookup = await onlineProofLookup(key);
    const cid = findProofCid(proofIndexKeys({ proofUrl: onlineUrl, onlineLookup: lookup }));
    if (!cid) return null;
    return await resolveCid(cid);
  } finally {
    key.fill(0);
  }
}

/** Fallback for a `/N/<event-id>` proof URL whose relays are all unreachable. */
export async function resolveNostrProofFallbackBytes(nostrEventId: string): Promise<FallbackResolution | null> {
  const id = extractNostrEventIdFromProofUrl(`/n/${nostrEventId}`) ?? null;
  if (!id) return null;
  const cid = findProofCid(proofIndexKeys({ nostrEventId: id }));
  if (!cid) return null;
  return resolveCid(cid);
}

/** Resolves an explicit `at://` URI or `?at=` query hint via AT Protocol public XRPC. */
export async function resolveExplicitAtProtoProof(input: string): Promise<FallbackResolution | null> {
  const parsed = parseAtProtoProofUri(input);
  if (!parsed) return null;
  const result = await fetchProofFromAtProto(parsed.uri, { pdsUrl: parsed.pdsUrl });
  if (!result.ok || !result.proofBytes) {
    return { ok: false, atUri: parsed.uri, error: result.error ?? 'AT Protocol fallback unavailable' };
  }
  return { ok: true, atUri: parsed.uri, proofBytes: result.proofBytes, source: 'atproto' };
}

/**
 * One entry point used by the verify screen:
 * - explicit AT Protocol URI (`at://...` or `?at=`) is resolved via public XRPC;
 * - explicit CID input is resolved directly;
 * - `/N/<id>` uses the local CID index;
 * - `/p/#...` uses `?cid=` or the local lookup index.
 */
export async function resolveProofInputFallback(input: string): Promise<FallbackResolution | null> {
  const trimmed = typeof input === 'string' ? input.trim() : '';
  if (!trimmed) return null;
  const explicitAtProto = await resolveExplicitAtProtoProof(trimmed);
  if (explicitAtProto) return explicitAtProto;
  const explicit = await resolveExplicitIpfsProof(trimmed);
  if (explicit) return explicit;
  if (trimmed.startsWith(ONLINE_PROOF_BASE)) {
    return resolveOnlineProofFallbackBytes(trimmed);
  }
  const eventId = extractNostrEventIdFromProofUrl(trimmed);
  if (eventId) return resolveNostrProofFallbackBytes(eventId);
  return null;
}
