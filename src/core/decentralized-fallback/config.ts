/**
 * Configuration for the optional decentralized fallback transports.
 *
 * Nostr remains the primary transport. Everything in this module is a
 * best-effort, client-only mirror: IPFS/Helia mirrors public proof, reaction and
 * already NIP-44/NIP-59 encrypted sync envelopes so they stay reachable when
 * every configured Nostr relay is down. No third-party discovery service is
 * contacted.
 */

/** IndexedDB database name used by the in-browser Helia blockstore. */
export const HELIA_BLOCKSTORE_LOCATION = 'chm-helia-proofs-v1';

/** localStorage key holding the local CID index (proof <-> CID hints). */
export const FALLBACK_CID_INDEX_STORAGE_KEY = 'chm_decentralized_fallback_index_v1';

/**
 * Public, key-less IPFS gateways used when the local Helia blockstore does not
 * have the block (for example on a second device). dweb.link is first because
 * it is the canonical IPFS Foundation gateway.
 */
export const IPFS_GATEWAY_PREFIXES = [
  'https://dweb.link/ipfs/',
  'https://w3s.link/ipfs/',
  'https://ipfs.io/ipfs/',
] as const;

/** Hard cap for pinning a proof before the certificate UI is allowed to attach a CID. */
export const PROOF_PIN_TIMEOUT_MS = 1500;

/** Helia/IndexedDB lazy startup budget. Never blocks the primary flow. */
export const HELIA_INIT_TIMEOUT_MS = 8000;

/** Local Helia read budget (block is normally already pinned). */
export const HELIA_LOCAL_READ_TIMEOUT_MS = 2500;

/** Public gateway request budget, per gateway. */
export const IPFS_GATEWAY_TIMEOUT_MS = 4500;

/** Upper bound for a single fallback record fetched from IPFS (bytes). */
export const MAX_FALLBACK_RECORD_BYTES = 64 * 1024;

export const FALLBACK_SCHEMA_PROOF = 'chm-proof-fallback-v1';
export const FALLBACK_SCHEMA_REACTION = 'chm-reaction-fallback-v1';
export const FALLBACK_SCHEMA_SYNC = 'chm-sync-fallback-v1';
