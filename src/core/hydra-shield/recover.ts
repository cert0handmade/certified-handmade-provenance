import type { CanonicalRaster } from '../image/pngCodec';
import { buildOnlineProofUrlFromKey } from '../nostr/onlineProof';
import { extractHydraShield } from './watermark';

export interface HydraShieldRecovery {
  /** The existing `/p/#...` verification URL reconstructed from the payload. */
  proofUrl: string;
  /** 16-byte decryption key recovered from the watermark (also present in proofUrl). */
  key: Uint8Array;
  version: number;
  confidence: number;
  offset: { x: number; y: number };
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
  };
}
