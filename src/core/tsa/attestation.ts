/**
 * TSA attestation: a compact, shareable record that "hash H had a timestamp
 * token T granted at time G".
 *
 * Why publish it at all: the token alone proves the *time*, but not that anyone
 * else saw it then. Publishing the attestation to Nostr gives an independent,
 * append-only, free record that a third party can fetch and compare.
 *
 * What is published: the artwork SHA-256, the token's own SHA-256, the TSA time,
 * the policy OID, and the endpoint host. The 6 KB token itself is *not* needed
 * on relays — the digest is enough to bind the published record to the `.tsr`
 * the artist keeps.
 */

import { sha256Sync, bytesToHex } from '../crypto/sha256';
import type { TsaTokenInfo } from './rfc3161';

export const TSA_ATTESTATION_VERSION = 1 as const;
/** NIP-78 application-specific data. Addressable via the `d` tag. */
export const TSA_ATTESTATION_KIND = 30078;
export const TSA_ATTESTATION_TOPIC = 'certified-handmade-tsa';

export interface TsaAttestation {
  v: typeof TSA_ATTESTATION_VERSION;
  /** Artwork SHA-256, lowercase hex. */
  hash: string;
  /** SHA-256 of the raw .tsr bytes, lowercase hex. */
  tokenSha256: string;
  /** ISO-8601 UTC time asserted by the TSA. */
  genTime: string;
  policyOid: string | null;
  /** Endpoint host that issued the token (no path, no query). */
  tsaHost: string;
  algo: 'SHA-256';
}

export interface TsaAttestationInput {
  artworkSha256Hex: string;
  tokenBytes: Uint8Array;
  info: TsaTokenInfo;
  endpoint: string;
}

export function buildTsaAttestation(input: TsaAttestationInput): TsaAttestation {
  const { info } = input;
  if (!info.genTime) throw new Error('Attestation requires a TSA timestamp');
  if (!info.messageImprintHex) throw new Error('Attestation requires a token imprint');
  if (info.messageImprintHex !== input.artworkSha256Hex.toLowerCase()) {
    throw new Error('Token imprint does not match the artwork hash');
  }

  let parsedEndpoint: URL;
  try {
    parsedEndpoint = new URL(input.endpoint);
  } catch {
    throw new Error('Attestation requires an absolute TSA endpoint', { cause: input.endpoint });
  }
  const host = parsedEndpoint.host;

  return {
    v: TSA_ATTESTATION_VERSION,
    hash: input.artworkSha256Hex.toLowerCase(),
    tokenSha256: bytesToHex(sha256Sync(input.tokenBytes)),
    genTime: info.genTime,
    policyOid: info.policyOid,
    tsaHost: host,
    algo: 'SHA-256',
  };
}

/** Tags for a NIP-78 addressable event; `d` makes it replaceable per hash. */
export function buildTsaAttestationTags(attestation: TsaAttestation): string[][] {
  return [
    ['d', `chm-tsa:${attestation.hash}`],
    ['t', TSA_ATTESTATION_TOPIC],
    ['x', attestation.hash],
    ['tsa', attestation.tsaHost],
    ['tsa-time', attestation.genTime],
    ['tsa-token-sha256', attestation.tokenSha256],
    ...(attestation.policyOid ? [['tsa-policy', attestation.policyOid]] : []),
  ];
}

export interface TsaAttestationCheck {
  ok: boolean;
  errors: string[];
}

/** Verify a published event against the artwork hash and the local `.tsr`. */
export function checkTsaAttestation(params: {
  attestation: TsaAttestation;
  artworkSha256Hex: string;
  tokenBytes?: Uint8Array;
}): TsaAttestationCheck {
  const errors: string[] = [];
  const expected = params.artworkSha256Hex.toLowerCase();

  if (params.attestation.v !== TSA_ATTESTATION_VERSION) {
    errors.push('unsupported attestation version');
  }
  if (params.attestation.hash !== expected) {
    errors.push('attestation hash does not match the artwork');
  }
  if (params.attestation.algo !== 'SHA-256') {
    errors.push('unsupported imprint algorithm');
  }
  if (Number.isNaN(Date.parse(params.attestation.genTime))) {
    errors.push('attestation time is not a valid timestamp');
  }
  if (params.tokenBytes) {
    const digest = bytesToHex(sha256Sync(params.tokenBytes));
    if (digest !== params.attestation.tokenSha256) {
      errors.push('published token digest does not match the attached .tsr');
    }
  }
  return { ok: errors.length === 0, errors };
}

/** Parse an attestation from an event's content, tolerating extra fields. */
export function parseTsaAttestation(raw: unknown): TsaAttestation | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.v !== TSA_ATTESTATION_VERSION) return null;
  if (typeof obj.hash !== 'string' || !/^[0-9a-f]{64}$/.test(obj.hash)) return null;
  if (typeof obj.tokenSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(obj.tokenSha256)) return null;
  if (typeof obj.genTime !== 'string') return null;
  if (obj.algo !== 'SHA-256') return null;
  return {
    v: TSA_ATTESTATION_VERSION,
    hash: obj.hash,
    tokenSha256: obj.tokenSha256,
    genTime: obj.genTime,
    policyOid: typeof obj.policyOid === 'string' ? obj.policyOid : null,
    tsaHost: typeof obj.tsaHost === 'string' ? obj.tsaHost : '',
    algo: 'SHA-256',
  };
}
