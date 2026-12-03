import { fetchOnlineProof } from '../nostr/proofRelay';
import { resolveOnlineProofFallbackBytes } from '../decentralized-fallback';
import { ONLINE_PROOF_BASE } from '../nostr/onlineProof';
import { recoverHydraShieldProofCandidates } from '../hydra-shield';
import type { HydraRecoveryMethod } from '../hydra-shield';
import { computePublicKeyFingerprint, verifyEd25519Signature } from '../crypto/ed25519';
import { checkArtworkIntegrity } from './artworkIntegrity';
import { computeMaskCoverageStats } from '../image/inImageQr';
import { decodeImageFileToCanonicalRgba8 } from '../image/pngCodec';
import type { CanonicalRaster } from '../image/pngCodec';
import {
  UnsupportedProtocolVersionError,
  buildSigningMessage,
  decodeSignedProofEnvelope,
} from '../manifest/cborCodec';
import { extractProofBytesFromInput } from '../manifest/proofUrl';
import type {
  ArtworkIntegrityStatus,
  AuthorIdentityStatus,
  LocalKeyNoticeStatus,
  SignatureStatus,
  VerificationKeyNoticeSummary,
  VerificationResult,
} from '../manifest/types';
import { decodeQrFromCanonicalRaster } from '../qr/qrDecoder';
import {
  findKeyNoticesByPublicKey,
  findTrustedKeyByPublicKey,
} from '../storage/keyStore';
import type { StoredKeyNoticeRecord, TrustedKeyRecord } from '../storage/keyStore';

export type TrustedKeyLookup = (publicKey32: Uint8Array) => Promise<TrustedKeyRecord | undefined>;
export type KeyNoticeLookup = (publicKey32: Uint8Array) => Promise<StoredKeyNoticeRecord[]>;

export async function verifyProofAndArtwork(params: {
  proofInput: string;
  artworkRaster?: CanonicalRaster | null;
  lookupTrustedKey?: TrustedKeyLookup;
  lookupKeyNotices?: KeyNoticeLookup;
}): Promise<VerificationResult> {
  const {
    proofInput,
    artworkRaster = null,
    lookupTrustedKey = findTrustedKeyByPublicKey,
    lookupKeyNotices = findKeyNoticesByPublicKey,
  } = params;

  const errors: string[] = [];
  const warnings: string[] = [];

  let remoteProof: Uint8Array | null = null;
  if (proofInput.trim().startsWith(ONLINE_PROOF_BASE)) {
    try {
      remoteProof = await fetchOnlineProof(proofInput);
    } catch (error: unknown) {
      // Nostr-first: only try the IPFS/Helia mirror after every relay failed.
      const fallback = await resolveOnlineProofFallbackBytes(proofInput).catch(() => null);
      if (!fallback?.proofBytes) throw error;
      remoteProof = fallback.proofBytes;
    }
  }
  let proofBytes: Uint8Array;
  try {
    proofBytes = remoteProof ?? extractProofBytesFromInput(proofInput);
  } catch (err) {
    return {
      protocolVersion: null,
      signatureStatus: 'invalid',
      integrityStatus: 'not-checked',
      identityStatus: 'unknown',
      manifest: null,
      proofBytes: null,
      publicKeyFingerprintHex: null,
      publicKeyFingerprintShort: null,
      trustedKeyLabel: null,
      matchedMode: null,
      computedArtworkSha256Hex: null,
      proofBytesLength: null,
      errors: [err instanceof Error ? err.message : 'Failed to parse proof payload'],
      warnings: [],
    };
  }

  let decoded;
  try {
    decoded = decodeSignedProofEnvelope(proofBytes);
  } catch (err) {
    if (err instanceof UnsupportedProtocolVersionError) {
      return {
        protocolVersion: err.version,
        signatureStatus: 'unsupported',
        integrityStatus: 'not-checked',
        identityStatus: 'unknown',
        manifest: null,
        proofBytes,
        publicKeyFingerprintHex: null,
        publicKeyFingerprintShort: null,
        trustedKeyLabel: null,
        matchedMode: null,
        computedArtworkSha256Hex: null,
        proofBytesLength: proofBytes.length,
        errors: [err.message],
        warnings: [],
      };
    }
    return {
      protocolVersion: null,
      signatureStatus: 'invalid',
      integrityStatus: 'not-checked',
      identityStatus: 'unknown',
      manifest: null,
      proofBytes,
      publicKeyFingerprintHex: null,
      publicKeyFingerprintShort: null,
      trustedKeyLabel: null,
      matchedMode: null,
      computedArtworkSha256Hex: null,
      proofBytesLength: proofBytes.length,
      errors: [err instanceof Error ? err.message : 'Invalid CBOR manifest structure'],
      warnings: [],
    };
  }

  const { manifest, payloadBytes, signature } = decoded;
  const signingMessage = buildSigningMessage(payloadBytes, manifest.version);
  const sigValid = await verifyEd25519Signature(manifest.publicKey, signingMessage, signature);
  const signatureStatus: SignatureStatus = sigValid ? 'valid' : 'invalid';
  if (!sigValid) {
    errors.push('Ed25519 signature verification failed: manifest or signature was tampered with.');
  }

  const fp = await computePublicKeyFingerprint(manifest.publicKey);
  let trustedRecord: TrustedKeyRecord | undefined;
  try {
    trustedRecord = await lookupTrustedKey(manifest.publicKey);
  } catch {
    trustedRecord = undefined;
  }

  const isConfirmedTrust = Boolean(trustedRecord && trustedRecord.verificationState !== 'unconfirmed');
  const trustedKeyUnconfirmed = Boolean(trustedRecord && trustedRecord.verificationState === 'unconfirmed');
  const identityStatus: AuthorIdentityStatus = isConfirmedTrust ? 'locally-trusted' : 'unknown';

  if (trustedKeyUnconfirmed) {
    warnings.push(
      'Signer key is saved locally in unconfirmed state; confirm the full SHA-256 fingerprint out-of-band before treating it as trusted.',
    );
  }

  // Query local revocation / rotation notices without rewriting historical artwork signature validity
  let matchedNotices: StoredKeyNoticeRecord[];
  try {
    matchedNotices = await lookupKeyNotices(manifest.publicKey);
  } catch {
    matchedNotices = [];
  }

  const nowUnix = Math.floor(Date.now() / 1000);
  const keyNotices: VerificationKeyNoticeSummary[] = matchedNotices.map((n) => ({
    id: n.id,
    noticeType: n.noticeType,
    reason: n.reason,
    subjectFingerprintShort: n.subjectFingerprintShort,
    replacementFingerprintShort: n.replacementFingerprintShort,
    replacementPublicKeyBase64Url: n.replacementPublicKeyBase64Url,
    noticeIssuedAt: n.noticeIssuedAt,
    verifiedAt: nowUnix,
    note: n.note,
  }));

  let keyNoticeStatus: LocalKeyNoticeStatus = 'none-local';
  if (keyNotices.length > 0) {
    const hasRevocation = keyNotices.some((n) => n.noticeType === 'revocation');
    keyNoticeStatus = hasRevocation ? 'revocation-notice' : 'rotation-notice';
    warnings.push(
      keyNoticeStatus === 'revocation-notice'
        ? 'A locally imported signed revocation notice exists for this signing key. Historical signature math is unchanged, but verify the key status out-of-band.'
        : 'A locally imported signed key rotation notice exists for this signing key.',
    );
  }

  let qrMaskCoveragePct: number | null = null;
  let qrMaskCoverageTier: VerificationResult['qrMaskCoverageTier'] = null;
  if (manifest.qrMask) {
    const cov = computeMaskCoverageStats(manifest.region[2], manifest.region[3], manifest.qrMask);
    qrMaskCoveragePct = cov.coveragePct;
    qrMaskCoverageTier = cov.tier;
    if (cov.tier === 'high') {
      warnings.push(
        `Protocol v${manifest.version} qrMask excludes ${cov.coveragePct}% of artwork area from SHA-256 hashing (>30%). Inspect the excluded region carefully.`,
      );
    } else if (cov.tier === 'caution') {
      warnings.push(
        `Protocol v${manifest.version} qrMask excludes ${cov.coveragePct}% of artwork area from SHA-256 hashing (>15%).`,
      );
    }
  }

  let integrityStatus: ArtworkIntegrityStatus = 'not-checked';
  let matchedMode: VerificationResult['matchedMode'] = null;
  let computedArtworkSha256Hex: string | null = null;

  if (artworkRaster) {
    const integrity = await checkArtworkIntegrity(manifest, artworkRaster);
    integrityStatus = integrity.integrityStatus;
    matchedMode = integrity.matchedMode;
    computedArtworkSha256Hex = integrity.computedArtworkSha256Hex;
    errors.push(...integrity.errors);
    warnings.push(...integrity.warnings);
  }

  return {
    protocolVersion: manifest.version,
    signatureStatus,
    integrityStatus,
    identityStatus,
    manifest,
    proofBytes,
    publicKeyFingerprintHex: fp.fullHex,
    publicKeyFingerprintShort: fp.shortDisplay,
    trustedKeyLabel: trustedRecord?.label ?? null,
    trustedKeyUnconfirmed,
    keyNoticeStatus,
    keyNotices,
    qrMaskCoveragePct,
    qrMaskCoverageTier,
    matchedMode,
    computedArtworkSha256Hex,
    proofBytesLength: proofBytes.length,
    errors,
    warnings,
  };
}

export async function verifyImageWithEmbeddedQr(params: {
  fileOrBytes: File | Blob | Uint8Array;
  lookupTrustedKey?: TrustedKeyLookup;
  lookupKeyNotices?: KeyNoticeLookup;
  /**
   * Explicit opt-in for public dHash/pHash proof lookups when no embedded
   * watermark is found. These lookups are derived from image pixels, so they
   * leak the image fingerprint to the relays that host them and can be
   * published by anyone who holds the image. Defaults to false (offline-safe
   * apart from the watermark's own lookup).
   */
  allowPerceptualDiscovery?: boolean;
}): Promise<{
  qrRawText: string;
  qrStrategy: string;
  imageWidth: number;
  imageHeight: number;
  sourceFormat: 'png' | 'browser-raster';
  raster: CanonicalRaster;
  verification: VerificationResult;
  hydraShield?: {
    recovered: boolean;
    method: HydraRecoveryMethod;
    confidence: number;
    offset: { x: number; y: number };
    /** `embedded-watermark` is bound into the artwork; perceptual lookups are discovery only. */
    recoveryTrust: 'embedded-watermark' | 'public-perceptual-lookup';
  } | null;
}> {
  const { raster, sourceFormat } = await decodeImageFileToCanonicalRgba8(params.fileOrBytes);
  const qr = decodeQrFromCanonicalRaster(raster);
  let proofInput: string;
  let qrStrategy: string;
  let hydraShield:
    | {
        recovered: boolean;
        method: HydraRecoveryMethod;
        confidence: number;
        offset: { x: number; y: number };
        recoveryTrust: 'embedded-watermark' | 'public-perceptual-lookup';
      }
    | null = null;

  if (qr) {
    proofInput = qr.rawText;
    qrStrategy = qr.strategy;
  } else {
    const candidates = recoverHydraShieldProofCandidates(raster, {
      includePerceptual: params.allowPerceptualDiscovery === true,
    });
    if (candidates.length === 0) {
      throw new Error(
        params.allowPerceptualDiscovery === true
          ? 'No readable Certified Handmade QR code or Hydra Shield watermark found in this image. Use the original Certified Handmade export, or open the proof link (#proof=...) or .chproof.json.'
          : 'No readable Certified Handmade QR code or Hydra Shield watermark found in this image. Visual (perceptual-hash) mirror lookup is off by default because it discloses an image fingerprint; enable it explicitly to search public mirrors, or open the proof link (#proof=...) or .chproof.json.',
      );
    }

    const hasWatermarkCandidate = candidates.some((candidate) => candidate.method === 'watermark');
    let accepted:
      | { candidate: (typeof candidates)[number]; verification: Awaited<ReturnType<typeof verifyProofAndArtwork>> }
      | null = null;
    let lastError: unknown = null;
    for (const candidate of candidates) {
      try {
        const verification = await verifyProofAndArtwork({
          proofInput: candidate.proofUrl,
          artworkRaster: raster,
          lookupTrustedKey: params.lookupTrustedKey,
          lookupKeyNotices: params.lookupKeyNotices,
        });
        if (verification.signatureStatus === 'valid') {
          accepted = { candidate, verification };
          break;
        }
        accepted ??= { candidate, verification };
      } catch (error) {
        lastError = error;
      } finally {
        candidate.key.fill(0);
      }
    }

    if (!accepted) {
      // Only surface relay errors when an actual watermark was found. Perceptual
      // mirrors are speculative lookups for every unsigned image; their network
      // failures must not be presented as "the online proof is unavailable".
      const detail =
        hasWatermarkCandidate && lastError instanceof Error ? ` (${lastError.message})` : '';
      throw new Error(
        `No readable Certified Handmade QR code or Hydra Shield watermark/proof was found in this image. Use the original Certified Handmade export, or open the proof link (#proof=...) or .chproof.json.${detail}`,
      );
    }

    const { candidate, verification } = accepted;
    proofInput = candidate.proofUrl;
    qrStrategy =
      candidate.method === 'watermark'
        ? 'hydra-shield-watermark'
        : `hydra-shield-${candidate.method}-fallback`;
    const recoveryTrust =
      candidate.method === 'watermark' ? 'embedded-watermark' : 'public-perceptual-lookup';
    hydraShield = {
      recovered: true,
      method: candidate.method,
      confidence: candidate.confidence,
      offset: candidate.offset,
      recoveryTrust,
    };
    if (recoveryTrust === 'public-perceptual-lookup') {
      verification.warnings.push(
        'Proof URL was recovered from a perceptual-hash mirror. The image was likely recompressed or resized by a social platform, so its canonical pixel hash may not match the original.',
      );
      verification.warnings.push(
        'This lookup key is derived from image pixels, so anyone who holds this image can compute it and publish a competing proof under the same lookup. Treat the discovered proof as a research lead: confirm it with the artist or a trusted channel before relying on it.',
      );
    }

    return {
      qrRawText: proofInput,
      qrStrategy,
      imageWidth: raster.width,
      imageHeight: raster.height,
      sourceFormat,
      raster,
      verification,
      hydraShield,
    };
  }

  const verification = await verifyProofAndArtwork({
    proofInput,
    artworkRaster: raster,
    lookupTrustedKey: params.lookupTrustedKey,
    lookupKeyNotices: params.lookupKeyNotices,
  });
  return {
    qrRawText: proofInput,
    qrStrategy,
    imageWidth: raster.width,
    imageHeight: raster.height,
    sourceFormat,
    raster,
    verification,
    hydraShield,
  };
}
