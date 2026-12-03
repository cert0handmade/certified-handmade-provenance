/**
 * Browser-only IPFS / Helia fallback for public CHM proof and reaction data.
 *
 * Helia (and `@helia/json`) is imported lazily so the initial `dist` bundle is
 * untouched; only a user who issues a proof, reacts, or hits the Nostr fallback
 * pays for the chunk. Blocks are written to an IndexedDB blockstore, so pinned
 * proofs survive reloads. Public key-less gateways are the cross-device read
 * path when the local blockstore does not have the block.
 */

import type { JSON as JsonCodec } from '@helia/json';
import type { Helia } from 'helia';
import type { CID } from 'multiformats/cid';
import { base64UrlDecode, base64UrlEncode } from '../crypto/sha256';
import { MAX_PROOF_BYTES } from '../manifest/types';
import { verifyNostrEvent } from '../nostr/nip01';
import type { NostrEvent } from '../nostr/nip01';
import { ONLINE_PROOF_BASE, onlineProofLookup, parseOnlineProofUrl } from '../nostr/onlineProof';
import {
  FALLBACK_SCHEMA_PROOF,
  FALLBACK_SCHEMA_REACTION,
  HELIA_BLOCKSTORE_LOCATION,
  HELIA_INIT_TIMEOUT_MS,
  HELIA_LOCAL_READ_TIMEOUT_MS,
  IPFS_GATEWAY_PREFIXES,
  IPFS_GATEWAY_TIMEOUT_MS,
  MAX_FALLBACK_RECORD_BYTES,
  PROOF_PIN_TIMEOUT_MS,
} from './config';
import { findReactionCids, proofIndexKeys, recordProofCid, recordReactionCid } from './localIndex';
import { canUseNetwork, errorMessage, isRecord, normalizeCid, withTimeout } from './utils';

export interface ProofFallbackRecord {
  schema: typeof FALLBACK_SCHEMA_PROOF;
  version: 1;
  createdAt: string;
  proofBase64Url: string;
  proofUrl?: string;
  nostrEventId?: string;
  artworkIdHex?: string;
  publicKeyBase64Url?: string;
  /** SHA-256 lookup used by the encrypted `/p/#...` online-proof flow. */
  onlineLookup?: string;
}

export interface ReactionFallbackRecord {
  schema: typeof FALLBACK_SCHEMA_REACTION;
  version: 1;
  createdAt: string;
  artworkIdHex: string;
  event: NostrEvent;
}

interface HeliaContext {
  helia: Helia;
  json: JsonCodec;
  CID: typeof CID;
}

export interface IpfsFetchResult<T> {
  ok: boolean;
  cid: string;
  value?: T;
  source?: 'local' | 'gateway';
  error?: string;
}

export interface IpfsProofResult extends IpfsFetchResult<ProofFallbackRecord> {
  proofBytes?: Uint8Array;
}

export interface IssuedProofFallbackInput {
  proofBytes: Uint8Array;
  proofUrl?: string;
  artworkIdHex?: string;
  publicKeyBase64Url?: string;
  nostrEventId?: string;
  onlineLookup?: string;
}

/** Extracts the 64-char event id from a `/N/<id>` ultra-compact proof URL. */
export function extractNostrEventIdFromProofUrl(proofUrl: string | undefined): string | null {
  if (!proofUrl) return null;
  const match = /\/n\/([0-9a-f]{64})(?:$|[?#])/i.exec(proofUrl);
  return match ? match[1].toLowerCase() : null;
}

/** Extracts the decryption key from an encrypted `/p/#...` online-proof URL. */
export function extractOnlineProofKey(proofUrl: string | undefined): Uint8Array | null {
  if (!proofUrl || !proofUrl.startsWith(ONLINE_PROOF_BASE)) return null;
  return parseOnlineProofUrl(proofUrl);
}

let heliaContextPromise: Promise<HeliaContext> | null = null;

function getHeliaContext(): Promise<HeliaContext> {
  if (!heliaContextPromise) {
    heliaContextPromise = (async () => {
      const [lightModule, jsonModule, idbModule, cidModule, jsonCodec] = await Promise.all([
        import('helia/light'),
        import('@helia/json'),
        import('blockstore-idb'),
        import('multiformats/cid'),
        // @helia/json stores blocks with the `json` codec (0x0200); Helia needs
        // it registered to pin/walk the DAG later.
        import('multiformats/codecs/json'),
      ]);
      const blockstore = new idbModule.IDBBlockstore(HELIA_BLOCKSTORE_LOCATION);
      await blockstore.open();
      const helia = await lightModule
        .createHeliaLight({
          blockstore,
          codecs: [jsonCodec],
        })
        .start();
      return {
        helia,
        json: jsonModule.json(helia),
        CID: cidModule.CID,
      };
    })().catch((error: unknown) => {
      heliaContextPromise = null;
      throw error;
    });
  }
  return heliaContextPromise;
}

function isBase64UrlToken(value: unknown, maxChars: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maxChars && /^[A-Za-z0-9_-]+$/.test(value);
}

function parseProofRecord(value: unknown): ProofFallbackRecord | null {
  if (!isRecord(value)) return null;
  if (value.schema !== FALLBACK_SCHEMA_PROOF || value.version !== 1) return null;
  if (!isBase64UrlToken(value.proofBase64Url, Math.ceil((MAX_PROOF_BYTES * 4) / 3) + 16)) return null;
  let proofBytes: Uint8Array;
  try {
    proofBytes = base64UrlDecode(value.proofBase64Url);
  } catch {
    return null;
  }
  if (proofBytes.byteLength === 0 || proofBytes.byteLength > MAX_PROOF_BYTES) return null;
  return {
    schema: FALLBACK_SCHEMA_PROOF,
    version: 1,
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : new Date(0).toISOString(),
    proofBase64Url: value.proofBase64Url,
    ...(typeof value.proofUrl === 'string' && value.proofUrl.length <= 2048
      ? { proofUrl: value.proofUrl }
      : {}),
    ...(typeof value.nostrEventId === 'string' && /^[0-9a-f]{64}$/i.test(value.nostrEventId)
      ? { nostrEventId: value.nostrEventId.toLowerCase() }
      : {}),
    ...(typeof value.artworkIdHex === 'string' && /^[0-9a-f-]{32,40}$/i.test(value.artworkIdHex)
      ? { artworkIdHex: value.artworkIdHex.toLowerCase() }
      : {}),
    ...(typeof value.publicKeyBase64Url === 'string' && isBase64UrlToken(value.publicKeyBase64Url, 128)
      ? { publicKeyBase64Url: value.publicKeyBase64Url }
      : {}),
    ...(typeof value.onlineLookup === 'string' && /^[0-9a-f]{64}$/i.test(value.onlineLookup)
      ? { onlineLookup: value.onlineLookup.toLowerCase() }
      : {}),
  };
}

function parseReactionRecord(value: unknown): ReactionFallbackRecord | null {
  if (!isRecord(value)) return null;
  if (value.schema !== FALLBACK_SCHEMA_REACTION || value.version !== 1) return null;
  if (typeof value.artworkIdHex !== 'string' || !/^[0-9a-f-]{32,40}$/i.test(value.artworkIdHex)) {
    return null;
  }
  const event = value.event;
  if (!isRecord(event) || event.kind !== 7) return null;
  const check = verifyNostrEvent(event);
  if (!check.valid) return null;
  return {
    schema: FALLBACK_SCHEMA_REACTION,
    version: 1,
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : new Date(0).toISOString(),
    artworkIdHex: value.artworkIdHex.toLowerCase(),
    event: check.event,
  };
}

async function readLocalJson(cid: CID): Promise<unknown> {
  const context = await withTimeout(
    getHeliaContext(),
    HELIA_INIT_TIMEOUT_MS,
    'Helia initialization',
  );
  const controller = new AbortController();
  try {
    return await withTimeout(
      context.json.get(cid, { signal: controller.signal }),
      HELIA_LOCAL_READ_TIMEOUT_MS,
      'Helia local read',
    );
  } finally {
    // Aborting a settled request is a no-op; this only matters on timeout.
    controller.abort();
  }
}

/**
 * Reads a gateway response with a hard byte budget. A malicious or broken
 * gateway must not be able to make the tab allocate an unbounded body: the
 * declared Content-Length is checked first and streaming stops at the cap.
 */
export async function readCappedResponseText(
  response: Response,
  maxBytes: number,
): Promise<string | null> {
  const declared = Number(response.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  const body = response.body;
  if (!body) {
    const text = await response.text();
    return new TextEncoder().encode(text).byteLength > maxBytes ? null : text;
  }
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Already released/cancelled.
    }
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(out);
}

async function fetchJsonFromGateways(cid: string): Promise<unknown> {
  if (!canUseNetwork()) return null;
  for (const prefix of IPFS_GATEWAY_PREFIXES) {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), IPFS_GATEWAY_TIMEOUT_MS);
    try {
      const response = await fetch(`${prefix}${cid}`, {
        signal: controller.signal,
        cache: 'no-store',
        headers: { accept: 'application/json' },
      });
      if (!response.ok) continue;
      const text = await readCappedResponseText(response, MAX_FALLBACK_RECORD_BYTES);
      if (!text) continue;
      return JSON.parse(text) as unknown;
    } catch {
      // Try the next gateway.
    } finally {
      globalThis.clearTimeout(timer);
    }
  }
  return null;
}

async function readRecord<T>(
  cidInput: string,
  parse: (value: unknown) => T | null,
): Promise<IpfsFetchResult<T>> {
  const cid = normalizeCid(cidInput);
  if (!cid) return { ok: false, cid: cidInput, error: 'Invalid IPFS CID' };

  // 1. Local, already-pinned block (offline-capable).
  try {
    const context = await withTimeout(
      getHeliaContext(),
      HELIA_INIT_TIMEOUT_MS,
      'Helia initialization',
    );
    const parsedCid = context.CID.parse(cid);
    const local = await readLocalJson(parsedCid);
    const record = parse(local);
    if (record) return { ok: true, cid, value: record, source: 'local' };
  } catch {
    // Local block missing (or Helia unavailable in this runtime); fall through.
  }

  // 2. Public key-less gateways.
  const remote = await fetchJsonFromGateways(cid);
  const record = parse(remote);
  if (record) return { ok: true, cid, value: record, source: 'gateway' };

  return { ok: false, cid, error: 'Fallback content not found on IPFS' };
}

async function addRecord<T>(
  record: T,
  timeoutMs: number,
  onLateCid?: (cid: string) => void,
): Promise<string | null> {
  let timedOut = false;
  const work = (async () => {
    const context = await withTimeout(
      getHeliaContext(),
      HELIA_INIT_TIMEOUT_MS,
      'Helia initialization',
    );
    const cid = await context.json.add(record);
    // Pins are advisory here (the block is already in IndexedDB), but pinning
    // keeps the record eligible for blockstore GC if it is ever enabled.
    try {
      for await (const pinnedCid of context.helia.pins.add(cid)) {
        void pinnedCid;
      }
    } catch {
      // Pinning can fail without a persistent datastore; persistence still holds.
    }
    return cid.toString();
  })();

  work
    .then((cid) => {
      if (!timedOut || !onLateCid) return;
      try {
        onLateCid(cid);
      } catch {
        // Never let a consumer callback break the transport.
      }
    })
    .catch(() => {
      // Best-effort only.
    });

  try {
    return await withTimeout(work, timeoutMs, 'IPFS pin');
  } catch {
    timedOut = true;
    return null;
  }
}

/**
 * Pins an already signed proof payload to the local Helia blockstore.
 * Resolves to a CID, or null on timeout/error. The default 1500 ms budget keeps
 * certificate issuance snappy; a late completion still calls `onCid`.
 */
export async function pinProofToHelia(
  proofData: ProofFallbackRecord | Uint8Array,
  options?: { timeoutMs?: number; onCid?: (cid: string) => void },
): Promise<string | null> {
  try {
    const record: ProofFallbackRecord = proofData instanceof Uint8Array
      ? {
          schema: FALLBACK_SCHEMA_PROOF,
          version: 1,
          createdAt: new Date().toISOString(),
          proofBase64Url: base64UrlEncode(proofData),
        }
      : proofData;
    const sanitized = parseProofRecord(record);
    if (!sanitized) return null;
    return await addRecord(
      sanitized,
      options?.timeoutMs ?? PROOF_PIN_TIMEOUT_MS,
      options?.onCid,
    );
  } catch {
    return null;
  }
}

/** Pins a signed NIP-25 reaction event and remembers its CID for fallback reads. */
export async function pinReactionToHelia(
  reactionEvent: NostrEvent,
  options?: { artworkIdHex?: string; timeoutMs?: number; onCid?: (cid: string) => void },
): Promise<string | null> {
  try {
    const artworkIdHex =
      options?.artworkIdHex ??
      reactionEvent.tags
        ?.find((tag) => Array.isArray(tag) && tag[0] === 't' && typeof tag[1] === 'string' && tag[1].startsWith('chm-like:'))
        ?.[1]?.slice('chm-like:'.length);
    if (!artworkIdHex) return null;
    const record: ReactionFallbackRecord = {
      schema: FALLBACK_SCHEMA_REACTION,
      version: 1,
      createdAt: new Date().toISOString(),
      artworkIdHex: artworkIdHex.toLowerCase(),
      event: reactionEvent,
    };
    const sanitized = parseReactionRecord(record);
    if (!sanitized) return null;
    const cid = await addRecord(sanitized, options?.timeoutMs ?? PROOF_PIN_TIMEOUT_MS, (lateCid) => {
      recordReactionCid(artworkIdHex, lateCid);
      options?.onCid?.(lateCid);
    });
    if (cid) {
      recordReactionCid(artworkIdHex, cid);
      options?.onCid?.(cid);
    }
    return cid;
  } catch {
    return null;
  }
}

/** Fetches a raw proof fallback record by CID (local block first, then gateways). */
export async function fetchProofRecordFromIpfs(cid: string): Promise<IpfsProofResult> {
  const result = await readRecord(cid, parseProofRecord);
  if (!result.ok || !result.value) return result;
  try {
    const proofBytes = base64UrlDecode(result.value.proofBase64Url);
    if (proofBytes.byteLength === 0 || proofBytes.byteLength > MAX_PROOF_BYTES) {
      return { ok: false, cid: result.cid, error: 'Fallback proof payload is invalid' };
    }
    return { ...result, proofBytes };
  } catch (error: unknown) {
    return { ok: false, cid: result.cid, error: errorMessage(error) };
  }
}

/** Task-facing alias: fetch a proof by CID and validate it before returning bytes. */
export async function fetchProofFromIpfs(cid: string): Promise<IpfsProofResult> {
  return fetchProofRecordFromIpfs(cid);
}

export interface ReactionFallbackReadResult {
  ok: boolean;
  count: number;
  events: NostrEvent[];
  cids: string[];
  error?: string;
}

/**
 * Counts locally pinned reaction fallbacks for an artwork.
 * Only used after Nostr relays returned nothing; a Nostr-first read is never
 * replaced by this path.
 */
export async function fetchReactionFallbackFromIpfs(
  artworkIdHex: string,
): Promise<ReactionFallbackReadResult> {
  const cleanId = artworkIdHex.trim().toLowerCase();
  const cids = findReactionCids(cleanId).slice(0, 20);
  if (cids.length === 0) return { ok: false, count: 0, events: [], cids: [], error: 'No local reaction fallback' };

  const events: NostrEvent[] = [];
  const seen = new Set<string>();
  const readAll = Promise.all(
    cids.map(async (cid) => {
      try {
        const result = await readRecord(cid, parseReactionRecord);
        const record = result.value;
        if (!result.ok || !record || record.artworkIdHex !== cleanId) return;
        const tag = record.event.tags.find(
          (item) =>
            Array.isArray(item) &&
            item[0] === 't' &&
            typeof item[1] === 'string' &&
            item[1] === `chm-like:${cleanId}`,
        );
        if (!tag) return;
        const ipTag = record.event.tags.find(
          (item) => Array.isArray(item) && item[0] === 'd' && typeof item[1] === 'string' && item[1].startsWith('ipday:'),
        );
        const dedupeKey = ipTag ? ipTag[1] : `pk:${record.event.pubkey}`;
        if (seen.has(dedupeKey)) return;
        seen.add(dedupeKey);
        events.push(record.event);
      } catch {
        // Skip unreadable records.
      }
    }),
  );
  try {
    // Cap the total fallback read so the like button never hangs on gateways.
    await withTimeout(readAll, 6000, 'IPFS reaction fallback');
  } catch {
    // Return whatever was read before the budget expired.
  }

  return { ok: events.length > 0, count: events.length, events: [...events], cids };
}

/**
 * Issues a proof pin and records local CID hints.
 * Fire-and-forget: the returned promise never rejects and never blocks the UI.
 */
export async function pinIssuedProofForFallback(
  input: IssuedProofFallbackInput,
  options?: { timeoutMs?: number; onCid?: (cid: string) => void },
): Promise<string | null> {
  if (!(input.proofBytes instanceof Uint8Array) || input.proofBytes.byteLength === 0) return null;

  let nostrEventId = input.nostrEventId?.toLowerCase();
  if (!nostrEventId) {
    nostrEventId = extractNostrEventIdFromProofUrl(input.proofUrl) ?? undefined;
  }
  let onlineLookup = input.onlineLookup?.toLowerCase();
  if (!onlineLookup && input.proofUrl?.startsWith(ONLINE_PROOF_BASE)) {
    const key = extractOnlineProofKey(input.proofUrl);
    if (key) {
      try {
        onlineLookup = await onlineProofLookup(key);
      } finally {
        key.fill(0);
      }
    }
  }

  const record: ProofFallbackRecord = {
    schema: FALLBACK_SCHEMA_PROOF,
    version: 1,
    createdAt: new Date().toISOString(),
    proofBase64Url: base64UrlEncode(input.proofBytes),
    // Never publish the encrypted online-proof URL: its fragment is the
    // decryption key. The lookup hash is recorded separately for local fallback.
    ...(input.proofUrl && !input.proofUrl.startsWith(ONLINE_PROOF_BASE)
      ? { proofUrl: input.proofUrl }
      : {}),
    ...(input.artworkIdHex ? { artworkIdHex: input.artworkIdHex.toLowerCase() } : {}),
    ...(input.publicKeyBase64Url ? { publicKeyBase64Url: input.publicKeyBase64Url } : {}),
    ...(nostrEventId ? { nostrEventId } : {}),
    ...(onlineLookup ? { onlineLookup } : {}),
  };
  const keys = proofIndexKeys({
    proofUrl: input.proofUrl,
    nostrEventId,
    artworkIdHex: input.artworkIdHex,
    onlineLookup,
  });
  const cid = await pinProofToHelia(record, {
    timeoutMs: options?.timeoutMs ?? PROOF_PIN_TIMEOUT_MS,
    onCid: (lateCid) => {
      recordProofCid(keys, lateCid);
      options?.onCid?.(lateCid);
    },
  });
  if (cid) {
    recordProofCid(keys, cid);
    options?.onCid?.(cid);
  }
  return cid;
}
