import type { CanonicalRaster } from '../image/pngCodec';
import { buildOnlineProofUrlFromKey } from '../nostr/onlineProof';
import { extractHydraShield } from './watermark';
import { hydraPerceptualCandidates } from './fallback';
import type { HydraPerceptualMethod } from './fallback';

export type HydraRecoveryMethod = 'watermark' | HydraPerceptualMethod;

export interface HydraProofCandidate {
  proofUrl: string;
  key: Uint8Array;
  method: HydraRecoveryMethod;
  confidence: number;
  offset: { x: number; y: number };
}

export interface HydraShieldRecovery {
  /** The existing `/p/#...` verification URL reconstructed from the payload. */
  proofUrl: string;
  /** 16-byte decryption key recovered from the watermark (also present in proofUrl). */
  key: Uint8Array;
  version: number;
  confidence: number;
  offset: { x: number; y: number };
  method?: HydraRecoveryMethod;
}

/**
 * Recovers the minimum sufficient lookup information from a Hydra Shield
 * watermark and maps it onto the project's existing encrypted `/p/#...` URL.
 * It deliberately does not create a second proof format or certificate network.
 */
export function recoverHydraShieldProofUrl(raster: CanonicalRaster): HydraShieldRecovery | null {
  const extracted = extractHydraShield(raster);
  if (!extracted) return null;
  return {
    proofUrl: buildOnlineProofUrlFromKey(extracted.key),
    key: extracted.key,
    version: extracted.version,
    confidence: extracted.confidence,
    offset: extracted.offset,
    method: 'watermark',
  };
}

/**
 * Ordered recovery candidates: the exact pixel watermark first, then the
 * dHash/pHash lookups published as SNS-resilient mirrors. The caller still has
 * to fetch and cryptographically verify whichever candidate resolves.
 */
export function recoverHydraShieldProofCandidates(raster: CanonicalRaster): HydraProofCandidate[] {
  const candidates: HydraProofCandidate[] = [];
  const watermark = recoverHydraShieldProofUrl(raster);
  if (watermark) {
    candidates.push({
      proofUrl: watermark.proofUrl,
      key: watermark.key,
      method: 'watermark',
      confidence: watermark.confidence,
      offset: watermark.offset,
    });
  }
  for (const candidate of hydraPerceptualCandidates(raster)) {
    if (candidates.some((existing) => existing.proofUrl === candidate.proofUrl)) continue;
    candidates.push({
      proofUrl: candidate.proofUrl,
      key: candidate.key,
      method: candidate.method,
      confidence: 0,
      offset: { x: 0, y: 0 },
    });
  }
  return candidates;
}
