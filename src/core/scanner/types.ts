import type { UsagePolicy } from '../policies/usagePolicy';

/**
 * Local-only batch scanner result model.
 *
 * A scan never claims an image is "stolen". It reports what could be verified
 * locally and keeps visual similarity explicitly separate from cryptographic
 * matches.
 */
export type ScanStatus =
  | 'verified-signature'
  | 'exact-match'
  | 'probable-visual-match'
  | 'watermark-detected'
  | 'manifest-unavailable'
  | 'signature-invalid'
  | 'inconclusive'
  | 'error';

export type ScanMatchKind = 'exact-hash' | 'perceptual' | 'artwork-id' | 'watermark-key';

export interface LocalManifestEntry {
  id: string;
  label?: string;
  /** Any proof input accepted by `verifyProofAndArtwork` (URL fragment, bundle JSON, base64url). */
  proofInput?: string;
  sha256Hex?: string;
  dHashHex?: string;
  pHashHex?: string;
  artworkIdHex?: string;
  publicKeyBase64Url?: string;
  authorName?: string;
  artworkTitle?: string;
  usagePolicy?: UsagePolicy;
  /** Online-proof lookup key (from a `/p/#...` URL), never a private key. */
  onlineProofKeyHex?: string;
  source: 'proof' | 'reference-image';
}

export interface ScanMatch {
  kind: ScanMatchKind;
  entryId: string;
  entryLabel?: string;
  hammingDistance?: number;
  /** True when more than one local entry matches; the hint is ambiguous. */
  collision?: boolean;
}

export interface ScanProofOutcome {
  source: 'qr' | 'local-manifest';
  signatureStatus: 'valid' | 'invalid' | 'unsupported' | 'not-checked';
  integrityStatus: 'matched' | 'mismatched' | 'not-checked';
  artworkIdHex?: string;
  authorName?: string;
  artworkTitle?: string;
  usagePolicy?: UsagePolicy;
  matchedEntryId?: string;
}

export interface ScanWatermarkOutcome {
  detected: boolean;
  /** DCT-QIM confidence in 0..1. */
  confidence?: number;
  /** 32-char hex of the public lookup key embedded in the pixels. */
  keyHex?: string;
  psnrNote?: string;
}

export interface ScanResult {
  fileName: string;
  byteLength: number;
  width?: number;
  height?: number;
  sha256Hex?: string;
  dHashHex?: string;
  pHashHex?: string;
  qr: {
    detected: boolean;
    text?: string;
    onlineProofOnly?: boolean;
  };
  watermark: ScanWatermarkOutcome | null;
  proof: ScanProofOutcome | null;
  match: ScanMatch | null;
  status: ScanStatus;
  warnings: string[];
  errors: string[];
}

export interface ScanOptions {
  /** Enable DCT-QIM watermark detection (default true). */
  detectWatermark?: boolean;
  /** Max combined Hamming distance for "probable visual match" (default 20/128). */
  perceptualThreshold?: number;
  /** Injected raster decoder (browser default, Node CLI supplies one). */
  decodeRaster?: (bytes: Uint8Array, fileName: string) => Promise<{
    raster: import('../image/pngCodec').CanonicalRaster;
    sourceFormat: string;
  }>;
  signal?: AbortSignal;
}

export interface BatchProgress {
  processed: number;
  total: number;
  current?: string;
}
