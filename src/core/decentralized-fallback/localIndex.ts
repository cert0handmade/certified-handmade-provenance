/**
 * Local, best-effort index of CIDs for proofs and reactions.
 *
 * IPFS content is self-verifying (the CID derives from the content), but a CID
 * cannot be derived from a Nostr event ID. This index is the local hint that
 * lets the verify screen retry through Helia/gateways when Nostr is unreachable.
 * It never leaves the device and is safe to throw away.
 */

import { FALLBACK_CID_INDEX_STORAGE_KEY } from './config';
import { ONLINE_PROOF_BASE } from '../nostr/onlineProof';
import { isRecord, normalizeCid } from './utils';

interface FallbackIndexState {
  version: 1;
  proofs: Record<string, string>;
  reactions: Record<string, string[]>;
  updatedAt: string;
}

const MAX_PROOF_ENTRIES = 300;
const MAX_REACTION_ARTWORKS = 300;
const MAX_REACTIONS_PER_ARTWORK = 50;

function emptyIndex(): FallbackIndexState {
  return { version: 1, proofs: {}, reactions: {}, updatedAt: new Date().toISOString() };
}

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function trimRecord(map: Record<string, string>, maxEntries: number): void {
  const keys = Object.keys(map);
  if (keys.length <= maxEntries) return;
  for (const key of keys.slice(0, keys.length - maxEntries)) {
    delete map[key];
  }
}

export function readFallbackIndex(): FallbackIndexState {
  const storage = getStorage();
  if (!storage) return emptyIndex();
  try {
    const raw = storage.getItem(FALLBACK_CID_INDEX_STORAGE_KEY);
    if (!raw) return emptyIndex();
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return emptyIndex();
    const proofs: Record<string, string> = {};
    const reactions: Record<string, string[]> = {};
    if (isRecord(parsed.proofs)) {
      for (const [key, value] of Object.entries(parsed.proofs)) {
        if (typeof value === 'string' && normalizeCid(value)) proofs[key] = value;
      }
    }
    if (isRecord(parsed.reactions)) {
      for (const [key, value] of Object.entries(parsed.reactions)) {
        if (!Array.isArray(value)) continue;
        const cids = value
          .map((item) => (typeof item === 'string' ? normalizeCid(item) : null))
          .filter((item): item is string => item !== null);
        if (cids.length > 0) reactions[key] = Array.from(new Set(cids));
      }
    }
    return {
      version: 1,
      proofs,
      reactions,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return emptyIndex();
  }
}

function writeFallbackIndex(state: FallbackIndexState): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    trimRecord(state.proofs, MAX_PROOF_ENTRIES);
    const reactionKeys = Object.keys(state.reactions);
    if (reactionKeys.length > MAX_REACTION_ARTWORKS) {
      for (const key of reactionKeys.slice(0, reactionKeys.length - MAX_REACTION_ARTWORKS)) {
        delete state.reactions[key];
      }
    }
    state.updatedAt = new Date().toISOString();
    storage.setItem(FALLBACK_CID_INDEX_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Quota or private-mode failures are non-fatal.
  }
}

export function recordProofCid(keys: Array<string | null | undefined>, cid: string): void {
  const normalized = normalizeCid(cid);
  if (!normalized) return;
  const state = readFallbackIndex();
  let changed = false;
  for (const key of keys) {
    if (!key) continue;
    if (state.proofs[key] === normalized) continue;
    state.proofs[key] = normalized;
    changed = true;
  }
  if (changed) writeFallbackIndex(state);
}

export function findProofCid(keys: Array<string | null | undefined>): string | null {
  const state = readFallbackIndex();
  for (const key of keys) {
    if (!key) continue;
    const cid = state.proofs[key];
    if (cid) return cid;
  }
  return null;
}

export function recordReactionCid(artworkIdHex: string, cid: string): void {
  const normalized = normalizeCid(cid);
  const key = artworkIdHex.trim().toLowerCase();
  if (!normalized || !key) return;
  const state = readFallbackIndex();
  const current = state.reactions[key] ?? [];
  const next = [normalized, ...current.filter((item) => item !== normalized)].slice(
    0,
    MAX_REACTIONS_PER_ARTWORK,
  );
  state.reactions[key] = next;
  writeFallbackIndex(state);
}

export function findReactionCids(artworkIdHex: string): string[] {
  const key = artworkIdHex.trim().toLowerCase();
  if (!key) return [];
  return readFallbackIndex().reactions[key] ?? [];
}

/** Stable index keys used across the issuance and verification flows. */
export function proofIndexKeys(params: {
  proofUrl?: string | null;
  nostrEventId?: string | null;
  artworkIdHex?: string | null;
  onlineLookup?: string | null;
}): string[] {
  const keys: string[] = [];
  // The `/p/#...` fragment contains the decryption key; never persist the raw
  // URL in the local index. The lookup hash is enough to find the CID again.
  if (params.proofUrl && !params.proofUrl.startsWith(ONLINE_PROOF_BASE)) {
    keys.push(`u:${params.proofUrl}`);
  }
  if (params.nostrEventId) keys.push(`n:${params.nostrEventId.trim().toLowerCase()}`);
  if (params.artworkIdHex) keys.push(`a:${params.artworkIdHex.trim().toLowerCase()}`);
  if (params.onlineLookup) keys.push(`l:${params.onlineLookup.trim().toLowerCase()}`);
  return keys;
}
