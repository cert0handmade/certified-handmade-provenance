import { sha256Sync } from '../crypto/sha256';
import { computeDHash64, computePHash64 } from '../image/perceptualHash';
import type { CanonicalRaster } from '../image/pngCodec';
import { buildOnlineProofUrlFromKey } from '../nostr/onlineProof';

export type HydraPerceptualMethod = 'dhash' | 'phash';

export interface HydraPerceptualCandidate {
  method: HydraPerceptualMethod;
  hashHex: string;
  key: Uint8Array;
  proofUrl: string;
}

const utf8 = new TextEncoder();

function toHex64(value: bigint): string {
  return value.toString(16).padStart(16, '0');
}

/**
 * Derived fallback key for a 64-bit perceptual hash.
 *
 * The proof is published under both a dHash-derived and a pHash-derived lookup.
 * If an SNS save recompresses or uniformly resizes the artwork, at least one of
 * these hashes usually survives even when the pixel watermark does not. The
 * derived key is public (anyone with the image can compute it); the proof and
 * its Ed25519 signature remain the source of truth.
 */
export function deriveHydraPerceptualKey(hashHex: string): Uint8Array {
  return sha256Sync(utf8.encode(`CHM-HYDRA-PERCEPTUAL-v1:${hashHex}`)).slice(0, 16);
}

export function hydraPerceptualCandidates(raster: CanonicalRaster): HydraPerceptualCandidate[] {
  const entries: Array<{ method: HydraPerceptualMethod; hashHex: string }> = [
    { method: 'dhash', hashHex: toHex64(computeDHash64(raster)) },
    { method: 'phash', hashHex: toHex64(computePHash64(raster)) },
  ];
  return entries.map(({ method, hashHex }) => {
    const key = deriveHydraPerceptualKey(hashHex);
    return { method, hashHex, key, proofUrl: buildOnlineProofUrlFromKey(key) };
  });
}
