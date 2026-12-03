/**
 * Free, zero-cost Nostr public relay distribution for ultra-compact QR codes.
 *
 * Publishes ONLY the Ed25519-signed CHM proof payload (~0.5–1 KB, zero image pixels)
 * to multiple free public Nostr relays as a NIP-01 kind 30078 event, returning an
 * ultra-short QR Alphanumeric URL:
 *   HTTPS://CERTIFIED-HANDMADE.COM/N/<64-CHAR-UPPERCASE-HEX-EVENT-ID>
 *
 * Because the URL is 100% QR Alphanumeric mode (~97 chars), it fits into
 * QR Version 4 (33x33 modules) — readable by smartphone cameras even at tiny stamp sizes.
 * Tamper resistance is 100% preserved because the fetched proof is verified locally
 * against the artist's Ed25519 signature.
 */

import { base64UrlDecode, base64UrlEncode } from '../crypto/sha256';
import { MAX_PROOF_BYTES } from '../manifest/types';
import { createSignedNostrEvent, verifyNostrEvent } from './nip01';
import type { NostrEvent } from './nip01';
import { generateNostrKeypair, wipeBytes } from './secp256k1';
import { MAX_ONLINE_CONTENT_CHARS, onlineProofLookup, openOnlineProof, parseOnlineProofUrl, sealOnlineProofWithKey } from './onlineProof';

export const NOSTR_PROOF_RELAYS = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://relay.snort.social',
] as const;

export const NOSTR_PROOF_URL_PREFIX = 'HTTPS://CERTIFIED-HANDMADE.COM/N/';

const NOSTR_PROOF_EVENT_KIND = 30078;
const RELAY_TIMEOUT_MS = 4500;
const CUSTOM_RELAYS_STORAGE_KEY = 'chm_custom_nostr_proof_relays_v1';

/** Progress signal emitted while the encrypted proof is confirmed on relays. */
export interface RelayConfirmProgress {
  /** Number of relays that accepted AND served the proof back to us. */
  confirmed: number;
  /** Confirmations required before the link is considered online. */
  needed: number;
  relay: string;
}

export type RelayConfirmReporter = (progress: RelayConfirmProgress) => void;

/** Automatically skips relays that report payment-required, auth-required, or repeated failures. */
const rejectedRelays = new Set<string>();

function normalizeWssRelayUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol.toLowerCase() !== 'wss:') return null;
    if (parsed.username || parsed.password || !parsed.hostname) return null;
    const host = parsed.hostname.toLowerCase();
    const port = parsed.port ? `:${parsed.port}` : '';
    const path = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    return `wss://${host}${port}${path}${parsed.search || ''}`;
  } catch {
    return null;
  }
}

export function getCustomNostrProofRelays(): string[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_RELAYS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .map((u) => normalizeWssRelayUrl(u))
          .filter((u): u is string => u !== null),
      ),
    );
  } catch {
    return [];
  }
}

export function setCustomNostrProofRelays(relays: string[]): string[] {
  const cleaned = Array.from(
    new Set(
      relays
        .map((u) => normalizeWssRelayUrl(u))
        .filter((u): u is string => u !== null),
    ),
  );
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(CUSTOM_RELAYS_STORAGE_KEY, JSON.stringify(cleaned));
    } catch {
      // ignore storage quota errors
    }
  }
  return cleaned;
}

function isPaidOrRestrictedNotice(reason: string): boolean {
  const lower = reason.toLowerCase();
  return (
    lower.includes('paid') ||
    lower.includes('payment') ||
    lower.includes('auth-required') ||
    lower.includes('restricted') ||
    lower.includes('subscription') ||
    lower.includes('whitelist')
  );
}

function getActiveFreeRelays(relays: readonly string[]): string[] {
  const custom = getCustomNostrProofRelays();
  const freeActive = relays.filter((r) => !rejectedRelays.has(r));
  const combined = Array.from(new Set([...custom, ...(freeActive.length > 0 ? freeActive : relays)]));
  return combined;
}

function publishToSingleRelay(relayUrl: string, event: NostrEvent): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof WebSocket === 'undefined') {
      resolve(false);
      return;
    }
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timer);
      try {
        ws.close();
      } catch {
        // ignore
      }
      resolve(ok);
    };

    let ws: WebSocket;
    try {
      ws = new WebSocket(relayUrl);
    } catch {
      resolve(false);
      return;
    }

    const timer = globalThis.setTimeout(() => finish(false), RELAY_TIMEOUT_MS);

    ws.onopen = () => {
      try {
        ws.send(JSON.stringify(['EVENT', event]));
      } catch {
        finish(false);
      }
    };

    ws.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(String(msg.data)) as unknown[];
        if (Array.isArray(parsed) && parsed[0] === 'OK' && parsed[1] === event.id) {
          const accepted = parsed[2] === true;
          const reason = typeof parsed[3] === 'string' ? parsed[3] : '';
          if (!accepted && isPaidOrRestrictedNotice(reason)) {
            rejectedRelays.add(relayUrl);
          }
          finish(accepted);
        }
      } catch {
        // ignore malformed relay messages
      }
    };

    ws.onerror = () => finish(false);
    ws.onclose = () => finish(false);
  });
}

function fetchFromSingleRelay(
  relayUrl: string,
  eventIdHex: string,
  lookup?: string,
): Promise<NostrEvent | null> {
  return new Promise((resolve) => {
    if (typeof WebSocket === 'undefined') {
      resolve(null);
      return;
    }
    let settled = false;
    const subId = `chm_${Math.random().toString(36).slice(2, 10)}`;
    const finish = (ev: NostrEvent | null) => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timer);
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(['CLOSE', subId]));
        }
        ws.close();
      } catch {
        // ignore
      }
      resolve(ev);
    };

    let ws: WebSocket;
    try {
      ws = new WebSocket(relayUrl);
    } catch {
      resolve(null);
      return;
    }

    const timer = globalThis.setTimeout(() => finish(null), RELAY_TIMEOUT_MS);

    ws.onopen = () => {
      try {
        ws.send(
          JSON.stringify([
            'REQ',
            subId,
            lookup
              ? { kinds: [NOSTR_PROOF_EVENT_KIND], '#d': [lookup], limit: 4 }
              : { ids: [eventIdHex.toLowerCase()], limit: 1 },
          ]),
        );
      } catch {
        finish(null);
      }
    };

    ws.onmessage = (msg) => {
      try {
        if (typeof msg.data !== 'string' || msg.data.length > MAX_ONLINE_CONTENT_CHARS + 8192) return;
        const parsed = JSON.parse(msg.data) as unknown[];
        if (!Array.isArray(parsed)) return;
        if (parsed[0] === 'EVENT' && parsed[1] === subId && parsed[2]) {
          const candidate = parsed[2] as NostrEvent;
          if (
            (lookup
              ? candidate.kind === NOSTR_PROOF_EVENT_KIND &&
                typeof candidate.content === 'string' && candidate.content.length <= MAX_ONLINE_CONTENT_CHARS &&
                candidate.tags.some((tag) => tag[0] === 'd' && tag[1] === lookup) &&
                (!eventIdHex || candidate.id === eventIdHex)
              : candidate.id?.toLowerCase() === eventIdHex.toLowerCase()) &&
            verifyNostrEvent(candidate)
          ) {
            finish(candidate);
          }
        } else if (parsed[0] === 'EOSE' && parsed[1] === subId) {
          finish(null);
        }
      } catch {
        // ignore
      }
    };

    ws.onerror = () => finish(null);
    ws.onclose = () => finish(null);
  });
}

/**
 * Collects every relay event published under a `d` lookup (bounded per relay).
 *
 * A lookup is a public namespace: for caller-derived keys (dHash/pHash
 * mirrors) anyone who holds the image can publish under it. Returning the
 * first matching event would let a third party shadow the legitimate proof, so
 * the caller must be able to see conflicting publications and refuse to pick.
 */
function collectLookupEventsFromSingleRelay(
  relayUrl: string,
  lookup: string,
  maxEvents: number,
): Promise<NostrEvent[]> {
  return new Promise((resolve) => {
    if (typeof WebSocket === 'undefined') {
      resolve([]);
      return;
    }
    const collected: NostrEvent[] = [];
    let settled = false;
    const subId = `chm_lookup_${Math.random().toString(36).slice(2, 10)}`;
    const finish = () => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timer);
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(['CLOSE', subId]));
        }
        ws.close();
      } catch {
        // ignore
      }
      resolve(collected);
    };

    let ws: WebSocket;
    try {
      ws = new WebSocket(relayUrl);
    } catch {
      resolve([]);
      return;
    }

    const timer = globalThis.setTimeout(finish, RELAY_TIMEOUT_MS);

    ws.onopen = () => {
      try {
        ws.send(JSON.stringify([
          'REQ',
          subId,
          { kinds: [NOSTR_PROOF_EVENT_KIND], '#d': [lookup], limit: maxEvents },
        ]));
      } catch {
        finish();
      }
    };

    ws.onmessage = (msg) => {
      try {
        if (typeof msg.data !== 'string' || msg.data.length > MAX_ONLINE_CONTENT_CHARS + 8192) return;
        const parsed = JSON.parse(msg.data) as unknown[];
        if (!Array.isArray(parsed)) return;
        if (parsed[0] === 'EVENT' && parsed[1] === subId && parsed[2]) {
          const candidate = parsed[2] as NostrEvent;
          if (
            candidate.kind === NOSTR_PROOF_EVENT_KIND &&
            typeof candidate.content === 'string' &&
            candidate.content.length <= MAX_ONLINE_CONTENT_CHARS &&
            Array.isArray(candidate.tags) &&
            candidate.tags.some((tag) => tag[0] === 'd' && tag[1] === lookup) &&
            verifyNostrEvent(candidate) &&
            !collected.some((existing) => existing.id === candidate.id)
          ) {
            collected.push(candidate);
            if (collected.length >= maxEvents) finish();
          }
        } else if (parsed[0] === 'EOSE' && parsed[1] === subId) {
          finish();
        }
      } catch {
        // ignore malformed relay output
      }
    };

    ws.onerror = finish;
    ws.onclose = finish;
  });
}

const MAX_LOOKUP_EVENTS_PER_RELAY = 4;

/**
 * Publishes signed proofBytes to free public Nostr relays in parallel.
 * Returns the ultra-compact `/N/<EVENT_ID>` URL if at least 1 relay accepts it,
 * or `null` if offline / all relays fail (caller falls back to offline Base45 URL).
 */
export async function publishProofToNostrRelays(
  proofBytes: Uint8Array,
  relays: readonly string[] = NOSTR_PROOF_RELAYS,
): Promise<{ eventId: string; proofUrl: string } | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  const keypair = generateNostrKeypair();
  let event: NostrEvent;
  try {
    const content = base64UrlEncode(proofBytes);
    event = createSignedNostrEvent(
      {
        kind: NOSTR_PROOF_EVENT_KIND,
        created_at: Math.floor(Date.now() / 1000),
        tags: [
          ['d', `chm-${Date.now().toString(36)}`],
          ['t', 'certified-handmade'],
        ],
        content,
      },
      keypair.secretKey,
    );
  } finally {
    wipeBytes(keypair.secretKey);
  }

  const activeRelays = getActiveFreeRelays(relays);
  const results = await Promise.all(activeRelays.map((url) => publishToSingleRelay(url, event)));
  const okCount = results.filter(Boolean).length;
  if (okCount === 0) {
    return null;
  }

  return {
    eventId: event.id,
    proofUrl: `${NOSTR_PROOF_URL_PREFIX}${event.id.toUpperCase()}`,
  };
}

export async function publishOnlineProof(
  proof: Uint8Array,
  relays: readonly string[] = NOSTR_PROOF_RELAYS,
  onProgress?: RelayConfirmReporter,
): Promise<string> {
  const key = crypto.getRandomValues(new Uint8Array(16));
  try {
    return await publishOnlineProofWithKey(proof, key, relays, onProgress);
  } finally {
    key.fill(0);
  }
}

/**
 * Publishes an online proof encrypted with a caller-supplied key. Hydra Shield
 * uses this so the key embedded in the artwork and the key in `/p/#...` are the
 * same value, without reusing any hash-dependent URL.
 */
export async function publishOnlineProofWithKey(
  proof: Uint8Array,
  key: Uint8Array,
  relays: readonly string[] = NOSTR_PROOF_RELAYS,
  onProgress?: RelayConfirmReporter,
): Promise<string> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('An internet connection is required to issue a QR code.');
  }
  const { url, lookup, content } = await sealOnlineProofWithKey(proof, key);
  const keypair = generateNostrKeypair();
  let event: NostrEvent;
  try {
    event = createSignedNostrEvent({
      kind: NOSTR_PROOF_EVENT_KIND,
      created_at: Math.floor(Date.now() / 1000),
      tags: [['d', lookup], ['t', 'certified-handmade-online-v1']],
      content,
    }, keypair.secretKey);
  } finally {
    wipeBytes(keypair.secretKey);
  }
  // Only use the shared relay list; per-device custom relays may be invisible to readers.
  const activeRelays = [
    ...new Set(relays.map(normalizeWssRelayUrl).filter((r): r is string => Boolean(r))),
  ];
  const NEEDED_CONFIRMATIONS = 2;
  let confirmed = 0;
  // Report the initial state so the UI can show "(0/2)" before the first ACK.
  onProgress?.({ confirmed: 0, needed: NEEDED_CONFIRMATIONS, relay: '' });

  const results = await Promise.all(
    activeRelays.map(async (relay) => {
      if (rejectedRelays.has(relay)) return false;
      if (!(await publishToSingleRelay(relay, event))) return false;
      if (!(await fetchFromSingleRelay(relay, event.id, lookup))) return false;
      confirmed += 1;
      onProgress?.({ confirmed, needed: NEEDED_CONFIRMATIONS, relay });
      return true;
    }),
  );
  if (results.filter(Boolean).length < NEEDED_CONFIRMATIONS) {
    throw new Error('Could not confirm proof storage on two relays. Please try again.');
  }
  return url;
}

/**
 * Best-effort SNS-resilient mirrors: publishes the same signed proof under
 * additional caller-derived keys (dHash / pHash lookups). Failures are
 * tolerated because the primary key/watermark copy is still authoritative.
 */
export async function publishOnlineProofFallbacks(
  proof: Uint8Array,
  keys: readonly Uint8Array[],
  relays: readonly string[] = NOSTR_PROOF_RELAYS,
): Promise<number> {
  const results = await Promise.allSettled(
    keys.map((key) => publishOnlineProofWithKey(proof, key, relays)),
  );
  return results.filter((result) => result.status === 'fulfilled').length;
}

export async function fetchOnlineProof(
  input: string,
  relays: readonly string[] = NOSTR_PROOF_RELAYS,
): Promise<Uint8Array> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Online proof unavailable while offline.');
  }
  const key = parseOnlineProofUrl(input);
  if (!key) throw new Error('Invalid online proof link');
  try {
    const lookup = await onlineProofLookup(key);
    const candidates = await Promise.all(
      [...new Set(relays)].map((relay) =>
        collectLookupEventsFromSingleRelay(relay, lookup, MAX_LOOKUP_EVENTS_PER_RELAY).catch(
          () => [] as NostrEvent[],
        ),
      ),
    );
    const seenEventIds = new Set<string>();
    const decrypted = new Map<string, Uint8Array>();
    let undecryptable = 0;
    for (const list of candidates) {
      for (const event of list) {
        if (seenEventIds.has(event.id)) continue;
        seenEventIds.add(event.id);
        const copy = Uint8Array.from(key);
        try {
          const proof = await openOnlineProof(event.content, copy);
          const hex = Array.from(proof, (byte) => byte.toString(16).padStart(2, '0')).join('');
          if (!decrypted.has(hex)) decrypted.set(hex, proof);
        } catch {
          // Wrong key, corrupt envelope, or a third-party publication under the
          // same lookup. Keep counting: a conflicting publication must not make
          // the legitimate one unreachable, and must not be silently preferred.
          undecryptable += 1;
        } finally {
          copy.fill(0);
        }
      }
    }
    if (decrypted.size === 0) {
      throw new Error(
        undecryptable > 0
          ? 'Online proof events were found under this lookup but none could be decrypted. This can indicate a conflicting publication; try again later.'
          : 'Online proof unavailable or unreadable. Please try again later.',
      );
    }
    if (decrypted.size > 1) {
      throw new Error(
        'Multiple conflicting proofs are published under this lookup. Refusing to choose one automatically; verify the artist out-of-band.',
      );
    }
    return [...decrypted.values()][0]!;
  } finally {
    key.fill(0);
  }
}

/**
 * Fetches and verifies a Nostr-hosted CHM proof event by its 64-char hex ID.
 * Implements automatic read-repair (anti-purge self-healing): whenever a valid
 * signed event is retrieved from any surviving relay, it is silently re-broadcast
 * in the background to all other relays in the pool so purged copies heal automatically.
 */
export async function fetchProofFromNostrRelays(
  eventIdHex: string,
  relays: readonly string[] = NOSTR_PROOF_RELAYS,
): Promise<Uint8Array> {
  const cleanId = eventIdHex.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(cleanId)) {
    throw new Error('Invalid Nostr proof event ID');
  }

  const activeRelays = getActiveFreeRelays(relays);
  let winningRelay: string | null = null;
  const event = await new Promise<NostrEvent | null>((resolve) => {
    let remaining = activeRelays.length;
    let done = false;
    if (remaining === 0) {
      resolve(null);
      return;
    }
    for (const relayUrl of activeRelays) {
      void fetchFromSingleRelay(relayUrl, cleanId).then((ev) => {
        if (done) return;
        if (ev) {
          done = true;
          winningRelay = relayUrl;
          resolve(ev);
          return;
        }
        remaining -= 1;
        if (remaining === 0) {
          done = true;
          resolve(null);
        }
      });
    }
  });

  if (!event || !event.content) {
    throw new Error('Proof event not found on Nostr relays');
  }

  // Anti-purge self-healing: silently re-broadcast the immutable signed event to peer relays
  const peerRelays = relays.filter((r) => r !== winningRelay);
  if (peerRelays.length > 0) {
    void Promise.allSettled(peerRelays.map((r) => publishToSingleRelay(r, event)));
  }

  const bytes = base64UrlDecode(event.content.trim());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_PROOF_BYTES) {
    throw new Error('Fetched Nostr proof payload is invalid or exceeds maximum size');
  }
  return bytes;
}

const LIKED_ARTWORKS_STORAGE_KEY = 'chm_liked_artworks_daily_v2';
const NOSTR_REACTION_KIND = 7;

function getUtcDayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
}

function readLikedArtworkDayMap(): Record<string, string> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(LIKED_ARTWORKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function markArtworkLikedTodayLocally(artworkIdHex: string, dayKey = getUtcDayKey()): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const map = readLikedArtworkDayMap();
    map[artworkIdHex.trim().toLowerCase()] = dayKey;
    window.localStorage.setItem(LIKED_ARTWORKS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function hasLikedArtworkLocally(artworkIdHex: string): boolean {
  const map = readLikedArtworkDayMap();
  return map[artworkIdHex.trim().toLowerCase()] === getUtcDayKey();
}

interface LikeRelayRecord {
  dedupeKey: string;
}

function fetchLikeRecordsFromSingleRelay(
  relayUrl: string,
  tagValue: string,
): Promise<LikeRelayRecord[]> {
  return new Promise((resolve) => {
    if (typeof WebSocket === 'undefined') {
      resolve([]);
      return;
    }
    let settled = false;
    const records = new Map<string, LikeRelayRecord>();
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        ws.close();
      } catch {
        // ignore
      }
      resolve(Array.from(records.values()));
    };

    let ws: WebSocket;
    try {
      ws = new WebSocket(relayUrl);
    } catch {
      resolve([]);
      return;
    }

    const timer = window.setTimeout(finish, RELAY_TIMEOUT_MS);
    const subId = `chmlike_${Math.random().toString(36).slice(2, 10)}`;

    ws.onopen = () => {
      try {
        ws.send(
          JSON.stringify([
            'REQ',
            subId,
            { kinds: [NOSTR_REACTION_KIND], '#t': [tagValue], limit: 500 },
          ]),
        );
      } catch {
        finish();
      }
    };

    ws.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(String(msg.data)) as unknown[];
        if (!Array.isArray(parsed)) return;
        if (parsed[0] === 'EVENT' && parsed[1] === subId && parsed[2]) {
          const candidate = parsed[2] as NostrEvent;
          if (
            candidate.kind === NOSTR_REACTION_KIND &&
            typeof candidate.pubkey === 'string' &&
            verifyNostrEvent(candidate)
          ) {
            // Deduplicate by the (ephemeral) reaction pubkey only. Reaction
            // events never carry network- or device-derived identifiers, so a
            // public relay cannot be used to correlate likers.
            const dedupeKey = `pk:${candidate.pubkey}`;
            records.set(dedupeKey, { dedupeKey });
          }
        } else if (parsed[0] === 'EOSE' && parsed[1] === subId) {
          finish();
        }
      } catch {
        // ignore
      }
    };

    ws.onerror = finish;
    ws.onclose = finish;
  });
}

/**
 * Fetches the deduplicated NIP-25 heart-like count for an artwork from free Nostr relays.
 * Deduplication uses only the ephemeral reaction pubkey; no IP address, device id or
 * other network-derived identifier is read, hashed or published.
 */
export async function fetchArtworkLikeStatus(
  artworkIdHex: string,
  relays: readonly string[] = NOSTR_PROOF_RELAYS,
): Promise<{ count: number; likedToday: boolean }> {
  const cleanId = artworkIdHex.trim().toLowerCase();
  const likedLocally = hasLikedArtworkLocally(cleanId);
  if (!cleanId || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return { count: likedLocally ? 1 : 0, likedToday: likedLocally };
  }
  const tagValue = `chm-like:${cleanId}`;
  const activeRelays = getActiveFreeRelays(relays);
  const results = await Promise.all(
    activeRelays.map((url) => fetchLikeRecordsFromSingleRelay(url, tagValue)),
  );
  const uniqueKeys = new Set<string>();
  for (const list of results) {
    for (const rec of list) {
      uniqueKeys.add(rec.dedupeKey);
    }
  }
  return {
    count: uniqueKeys.size,
    likedToday: likedLocally,
  };
}

export async function fetchArtworkLikeCount(
  artworkIdHex: string,
  relays: readonly string[] = NOSTR_PROOF_RELAYS,
): Promise<number> {
  const status = await fetchArtworkLikeStatus(artworkIdHex, relays);
  return status.count;
}

/**
 * Publishes a NIP-25 heart reaction (kind: 7, content: "+") for an artwork to free
 * public Nostr relays using a fresh ephemeral keypair (no login required). The
 * once-per-day limit is enforced locally only; no network-derived identifier is
 * attached to the event.
 */
export async function publishArtworkLike(
  artworkIdHex: string,
  relays: readonly string[] = NOSTR_PROOF_RELAYS,
  options?: { onSignedEvent?: (event: NostrEvent) => void },
): Promise<boolean> {
  const cleanId = artworkIdHex.trim().toLowerCase();
  if (!cleanId || hasLikedArtworkLocally(cleanId)) {
    return false;
  }
  const dayKey = getUtcDayKey();
  markArtworkLikedTodayLocally(cleanId, dayKey);

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }

  const keypair = generateNostrKeypair();
  let event: NostrEvent;
  try {
    const tags: string[][] = [
      ['t', `chm-like:${cleanId}`],
      ['t', 'certified-handmade'],
    ];
    event = createSignedNostrEvent(
      {
        kind: NOSTR_REACTION_KIND,
        created_at: Math.floor(Date.now() / 1000),
        tags,
        content: '+',
      },
      keypair.secretKey,
    );
  } finally {
    wipeBytes(keypair.secretKey);
  }

  // Dual-write hook: consumers may mirror the already signed reaction to a
  // fallback transport. Never awaited and never allowed to break Nostr publish.
  try {
    options?.onSignedEvent?.(event);
  } catch {
    // ignore fallback hook errors
  }

  const activeRelays = getActiveFreeRelays(relays);
  const results = await Promise.all(activeRelays.map((url) => publishToSingleRelay(url, event)));
  return results.some(Boolean);
}
