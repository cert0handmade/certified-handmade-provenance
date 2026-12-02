/**
 * Optional decentralized fallback transports for Certified Handmade.
 *
 * Primary transport: Nostr relays (unchanged).
 * Secondary transports:
 *  - Waku Light Push / Filter for encrypted CHM-SYNC-v1 payloads;
 *  - Helia + public IPFS gateways for public proof and reaction payloads.
 *
 * Nothing here is on the critical path: callers fire-and-forget writes and only
 * consult the read helpers after the Nostr path has failed.
 */

export * from './config';
export * from './ipfsProof';
export * from './localIndex';
export * from './resolve';
export * from './wakuSync';
export {
  appendOptionalCidToUrl,
  extractCidFromInput,
  normalizeCid,
  readOptionalCidFromUrl,
  withTimeout,
} from './utils';
