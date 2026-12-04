/**
 * Optional decentralized fallback transports for Certified Handmade.
 *
 * Primary transport: Nostr relays (unchanged).
 * Secondary transport: Helia + public IPFS gateways for public proof, reaction
 * and encrypted sync-envelope mirrors.
 *
 * The former Waku Light Push / Filter transport was removed because starting a
 * default-bootstrap Waku light node made third-party DNS-over-HTTPS requests
 * and extra peer connections that the relay-consent UI did not disclose.
 *
 * Nothing here is on the critical path: callers fire-and-forget writes and only
 * consult the read helpers after the Nostr path has failed.
 */

export * from './atprotoProof';
export * from './config';
export * from './ipfsProof';
export * from './localIndex';
export * from './p2pSync';
export * from './resolve';
export {
  appendOptionalCidToUrl,
  extractCidFromInput,
  normalizeCid,
  readOptionalCidFromUrl,
  withTimeout,
} from './utils';
