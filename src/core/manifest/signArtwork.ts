import { ONLINE_PROOF_PREVIEW } from '../nostr/onlineProof';
import { computePublicKeyFingerprint } from '../crypto/ed25519';
import { hashCanonicalRaster, hashMaskedArtworkRegion } from '../image/canonicalRaster';
import { CAMERA_QR_MIN_MODULE_PX, CAMERA_QR_QUIET_MODULES, autoQrContrast, clampInImageQrOptions, sampleMaskLuma, fitCameraQrOverlay, overlayQrIntoArtwork } from '../image/inImageQr';
import type { ClampedInImageQrOptions, InImageQrOptions } from '../image/inImageQr';
import { assertArtworkInputBounds, encodeCanonicalRgba8ToPng } from '../image/pngCodec';
import type { CanonicalRaster } from '../image/pngCodec';
import { burnQrIntoRaster, chooseDefaultModulePx, computeBurnLayout } from '../image/qrBurner';
import type { BurnLayout, QrBurnOptions } from '../image/qrBurner';
import { decodeQrFromRegion } from '../qr/qrDecoder';
import { generateQrMatrix } from '../qr/qrGenerator';
import { signWithAuthorKey } from '../storage/keyStore';
import type { AuthorKeyRecord } from '../storage/keyStore';
import {
  buildSigningMessage,
  encodeSignedProofEnvelope,
  encodeUnsignedPayload,
  formatUuidHex,
  generateArtworkId,
} from './cborCodec';
import {
  publishOnlineProof,
  publishOnlineProofFallbacks,
  publishOnlineProofWithKey,
  publishProofToNostrRelays,
} from '../nostr/proofRelay';
import type { RelayConfirmReporter } from '../nostr/proofRelay';
import { buildCompactBase45ProofUrl, buildProofUrl } from './proofUrl';
import {
  embedHydraShield,
  generateHydraShieldKey,
  hydraPerceptualCandidates,
} from '../hydra-shield';
import type { HydraShieldStrength } from '../hydra-shield';
import { isUsagePolicyUnspecified } from '../policies/usagePolicy';
import type { UsagePolicy } from '../policies/usagePolicy';
import {
  DEFAULT_VERIFY_BASE_URL,
  PROTOCOL_VERSION,
  PROTOCOL_VERSION_COMPACT,
  PROTOCOL_VERSION_MASKED,
} from './types';
import type {
  ArtworkRegion,
  CompactSnsLink,
  CreationEnvironmentData,
  CreationMethod,
  CreatorProfileLink,
  EvidenceHashRecord,
  LicenseDeclaration,
  SignedManifest,
  UnsignedManifest,
} from './types';

export interface CompactPublicMetadataParams {
  protocolVersion?: 1 | 2 | 3;
  description?: string;
  tags?: string[];
  website?: string;
  snsLinks?: CompactSnsLink[];
  portfolioLinks?: CreatorProfileLink[];
  creationMethod?: CreationMethod;
  creationEnvironment?: CreationEnvironmentData;
  evidenceHashes?: EvidenceHashRecord[];
  policyNote?: string;
  /** Optional signed content usage policy (forces protocol v3 when present). */
  usagePolicy?: UsagePolicy;
}

export interface SignedArtworkResult {
  pngBytes: Uint8Array;
  raster: CanonicalRaster;
  layout: BurnLayout;
  manifest: SignedManifest;
  proofBytes: Uint8Array;
  proofUrl: string;
  /** Best-effort IPFS/Helia mirror of the signed proof (optional, never signed). */
  ipfsCid?: string;
  qrVersion: number;
  qrModules: number;
  qrVerifiedReadable: boolean;
  /**
   * True when the artwork was saved with a self-contained (offline) QR because
   * the decentralized relays could not confirm the online proof in time.
   * The caller may retry publication without losing the signed local file.
   */
  onlineProofPending?: boolean;
  /** In-memory key needed to retry publication with the same `/p/#` lookup. */
  onlineProofRetryKey?: Uint8Array;
}

export interface InImageSignedArtworkResult {
  pngBytes: Uint8Array;
  raster: CanonicalRaster;
  qrMask: ArtworkRegion;
  clampedOptions: ClampedInImageQrOptions;
  manifest: SignedManifest;
  proofBytes: Uint8Array;
  proofUrl: string;
  /** Best-effort IPFS/Helia mirror of the signed proof (optional, never signed). */
  ipfsCid?: string;
  qrVersion: number;
  qrModules: number;
  qrVerifiedReadable: boolean;
  /** True when the published pixels carry a Hydra Shield recovery watermark. */
  hydraShieldApplied?: boolean;
  /** PSNR of the embedded watermark, when applied. */
  hydraShieldPsnr?: number;
  onlineProofPending?: boolean;
  onlineProofRetryKey?: Uint8Array;
}

export interface HydraShieldSignedArtworkResult {
  pngBytes: Uint8Array;
  raster: CanonicalRaster;
  manifest: SignedManifest;
  proofBytes: Uint8Array;
  proofUrl: string;
  /** Best-effort IPFS/Helia mirror of the signed proof (optional, never signed). */
  ipfsCid?: string;
  hydraShieldApplied: boolean;
  hydraShieldPsnr?: number;
  /** Number of SNS-resilient perceptual-hash proof mirrors published. */
  hydraFallbacksPublished?: number;
  onlineProofPending?: boolean;
  onlineProofRetryKey?: Uint8Array;
}

/** Progress reported by the signing pipeline (includes relay publication). */
export type SigningProgressStage =
  | 'hashing'
  | 'signing'
  | 'publishing-relay'
  | 'embedding-qr'
  | 'encoding-png';

export type SigningProgressReporter = (
  stage: SigningProgressStage,
  percent: number,
  detail?: string,
) => void;

export interface OfflineProofFallbackOptions {
  /**
   * When relays are offline or stall, return a signed artwork with a
   * self-contained offline QR instead of throwing away the work.
   */
  allowOfflineFallback?: boolean;
}

function relayReporterFor(
  onProgress?: SigningProgressReporter,
): RelayConfirmReporter | undefined {
  if (!onProgress) return undefined;
  return (progress) => {
    const ratio = progress.needed > 0 ? progress.confirmed / progress.needed : 1;
    onProgress(
      'publishing-relay',
      55 + Math.round(Math.min(1, ratio) * 20),
      `${progress.confirmed}/${progress.needed}`,
    );
  };
}

function shouldUseV3(
  params: CompactPublicMetadataParams & { license: LicenseDeclaration },
): boolean {
  if (params.protocolVersion === PROTOCOL_VERSION_COMPACT) return true;
  if (
    params.description !== undefined ||
    (params.tags && params.tags.length > 0) ||
    params.website !== undefined ||
    (params.snsLinks && params.snsLinks.length > 0) ||
    (params.portfolioLinks && params.portfolioLinks.length > 0) ||
    params.creationMethod !== undefined ||
    params.creationEnvironment !== undefined ||
    (params.evidenceHashes && params.evidenceHashes.length > 0) ||
    params.policyNote !== undefined ||
    (params.usagePolicy !== undefined && !isUsagePolicyUnspecified(params.usagePolicy)) ||
    params.license.allowsDerivatives !== undefined ||
    params.license.allowsModifications !== undefined ||
    params.license.requiresAttribution !== undefined
  ) {
    return true;
  }
  return false;
}

function pickOptionalV3Fields(params: CompactPublicMetadataParams) {
  return {
    ...(params.description !== undefined ? { description: params.description } : {}),
    ...(params.tags && params.tags.length > 0 ? { tags: params.tags } : {}),
    ...(params.website !== undefined ? { website: params.website } : {}),
    ...(params.snsLinks && params.snsLinks.length > 0 ? { snsLinks: params.snsLinks } : {}),
    ...(params.portfolioLinks && params.portfolioLinks.length > 0
      ? { portfolioLinks: params.portfolioLinks }
      : {}),
    ...(params.creationMethod !== undefined ? { creationMethod: params.creationMethod } : {}),
    ...(params.creationEnvironment !== undefined
      ? { creationEnvironment: params.creationEnvironment }
      : {}),
    ...(params.evidenceHashes && params.evidenceHashes.length > 0
      ? { evidenceHashes: params.evidenceHashes }
      : {}),
    ...(params.policyNote !== undefined ? { policyNote: params.policyNote } : {}),
    ...(params.usagePolicy !== undefined && !isUsagePolicyUnspecified(params.usagePolicy)
      ? { usagePolicy: params.usagePolicy }
      : {}),
  };
}

export async function createSignedArtworkPng(
  params: CompactPublicMetadataParams & {
    artworkRaster: CanonicalRaster;
    authorKey: AuthorKeyRecord;
    passphraseIfEncrypted?: string;
    authorName?: string;
    artworkTitle?: string;
    license: LicenseDeclaration;
    burnOptions: QrBurnOptions;
    verifyBaseUrl?: string;
    compactBase45Url?: boolean;
    nostrUltraCompactQr?: boolean;
    onlineCompactQr?: boolean;
    /** Opt-in invisible Hydra Shield recovery watermark (in-image QR only). */
    hydraShield?: boolean;
    issuedAt?: number;
  } & OfflineProofFallbackOptions,
  onProgress?: SigningProgressReporter,
): Promise<SignedArtworkResult> {
  const {
    artworkRaster,
    authorKey,
    passphraseIfEncrypted,
    authorName,
    artworkTitle,
    license,
    burnOptions: requestedBurnOptions,
    verifyBaseUrl = DEFAULT_VERIFY_BASE_URL,
    compactBase45Url = false,
    nostrUltraCompactQr = false,
    onlineCompactQr = false,
    hydraShield = false,
    allowOfflineFallback = false,
    issuedAt = Math.floor(Date.now() / 1000),
  } = params;
  onProgress?.('hashing', 20);

  const burnOptions = onlineCompactQr ? {
    ...requestedBurnOptions,
    quietZoneModules: CAMERA_QR_QUIET_MODULES,
    modulePx: Math.max(CAMERA_QR_MIN_MODULE_PX, requestedBurnOptions.modulePx || chooseDefaultModulePx(
      artworkRaster.width, artworkRaster.height, generateQrMatrix(ONLINE_PROOF_PREVIEW, 'M', true).size, CAMERA_QR_QUIET_MODULES,
    )),
  } : requestedBurnOptions;
  assertArtworkInputBounds(artworkRaster);

  if (hydraShield) {
    throw new Error(
      'Hydra Shield requires in-image QR mode with an online compact proof (/p/ link). Use the in-image QR studio to attach a recovery watermark.',
    );
  }

  const effectiveVersion = shouldUseV3(params) ? PROTOCOL_VERSION_COMPACT : PROTOCOL_VERSION;
  const v3Fields = effectiveVersion === PROTOCOL_VERSION_COMPACT ? pickOptionalV3Fields(params) : {};

  const sha256 = await hashCanonicalRaster(artworkRaster);
  const artworkId = generateArtworkId();
  const artworkIdHex = formatUuidHex(artworkId);
  const dummySig = new Uint8Array(64);

  // Converge QR module size and artwork region coordinates (max 3 iterations)
  let currentRegion: ArtworkRegion = [
    burnOptions.marginPx,
    burnOptions.marginPx,
    artworkRaster.width,
    artworkRaster.height,
  ];
  let qrModules = 45;

  for (let pass = 0; pass < 3; pass++) {
    const prelimManifest: UnsignedManifest = {
      version: effectiveVersion,
      artworkId,
      publicKey: authorKey.publicKey,
      sha256,
      region: currentRegion,
      issuedAt,
      license,
      authorName,
      artworkTitle,
      ...v3Fields,
    };
    const prelimPayload = encodeUnsignedPayload(prelimManifest);
    const prelimProof = encodeSignedProofEnvelope(prelimPayload, dummySig, effectiveVersion);
    const prelimUrl = onlineCompactQr ? ONLINE_PROOF_PREVIEW : buildProofUrl(prelimProof, verifyBaseUrl);
    const prelimQr = generateQrMatrix(prelimUrl, 'M', onlineCompactQr);
    const prelimLayout = computeBurnLayout(
      artworkRaster.width,
      artworkRaster.height,
      prelimQr.size,
      burnOptions,
    );

    const sameRegion =
      prelimLayout.artRegion[0] === currentRegion[0] &&
      prelimLayout.artRegion[1] === currentRegion[1] &&
      prelimLayout.artRegion[2] === currentRegion[2] &&
      prelimLayout.artRegion[3] === currentRegion[3];

    qrModules = prelimQr.size;
    currentRegion = prelimLayout.artRegion;
    if (sameRegion && pass > 0) {
      break;
    }
  }

  const unsignedManifest: UnsignedManifest = {
    version: effectiveVersion,
    artworkId,
    publicKey: authorKey.publicKey,
    sha256,
    region: currentRegion,
    issuedAt,
    license,
    authorName,
    artworkTitle,
    ...v3Fields,
  };

  const payloadBytes = encodeUnsignedPayload(unsignedManifest);
  const signingMessage = buildSigningMessage(payloadBytes, effectiveVersion);
  onProgress?.('signing', 40);
  const signature = await signWithAuthorKey(authorKey, signingMessage, passphraseIfEncrypted);
  const proofBytes = encodeSignedProofEnvelope(payloadBytes, signature, effectiveVersion);
  let proofUrl: string;
  let onlineProofPending = false;
  if (onlineCompactQr) {
    onProgress?.('publishing-relay', 55, '0/2');
    try {
      proofUrl = await publishOnlineProof(proofBytes, undefined, relayReporterFor(onProgress));
    } catch (err) {
      if (!allowOfflineFallback) throw err;
      onlineProofPending = true;
      proofUrl = buildCompactBase45ProofUrl(proofBytes);
    }
  } else if (nostrUltraCompactQr) {
    const published = await publishProofToNostrRelays(proofBytes).catch(() => null);
    proofUrl = published
      ? published.proofUrl
      : compactBase45Url
        ? buildCompactBase45ProofUrl(proofBytes)
        : buildProofUrl(proofBytes, verifyBaseUrl);
  } else {
    proofUrl = compactBase45Url
      ? buildCompactBase45ProofUrl(proofBytes)
      : buildProofUrl(proofBytes, verifyBaseUrl);
  }
  onProgress?.('embedding-qr', 82);
  const qrMatrix = generateQrMatrix(proofUrl, 'M', onlineCompactQr);

  // Verify layout matches converged module count
  const convergedLayout = computeBurnLayout(
    artworkRaster.width,
    artworkRaster.height,
    qrMatrix.size,
    burnOptions,
  );
  if (
    !onlineCompactQr && (convergedLayout.artRegion[0] !== currentRegion[0] ||
    convergedLayout.artRegion[1] !== currentRegion[1] ||
    qrMatrix.size !== qrModules)
  ) {
    // Re-sign once with exact converged region if boundary crossed
    unsignedManifest.region = convergedLayout.artRegion;
    const retryPayload = encodeUnsignedPayload(unsignedManifest);
    const retryMsg = buildSigningMessage(retryPayload, effectiveVersion);
    const retrySig = await signWithAuthorKey(authorKey, retryMsg, passphraseIfEncrypted);
    const retryProof = encodeSignedProofEnvelope(retryPayload, retrySig, effectiveVersion);
    const retryUrl = buildProofUrl(retryProof, verifyBaseUrl);
    const retryQr = generateQrMatrix(retryUrl, 'M');
    return finalizeSignedPng({
      artworkRaster,
      unsignedManifest,
      signature: retrySig,
      proofBytes: retryProof,
      proofUrl: retryUrl,
      qrMatrix: retryQr,
      artworkIdHex,
      burnOptions,
      onlineProofPending,
    });
  }

  onProgress?.('encoding-png', 92);
  return finalizeSignedPng({
    artworkRaster,
    unsignedManifest,
    signature,
    proofBytes,
    proofUrl,
    qrMatrix,
    artworkIdHex,
    burnOptions,
    onlineProofPending,
  });
}

async function finalizeSignedPng(params: {
  artworkRaster: CanonicalRaster;
  unsignedManifest: UnsignedManifest;
  signature: Uint8Array;
  proofBytes: Uint8Array;
  proofUrl: string;
  qrMatrix: ReturnType<typeof generateQrMatrix>;
  artworkIdHex: string;
  burnOptions: QrBurnOptions;
  onlineProofPending?: boolean;
}): Promise<SignedArtworkResult> {
  const {
    artworkRaster,
    unsignedManifest,
    signature,
    proofBytes,
    proofUrl,
    qrMatrix,
    artworkIdHex,
    burnOptions,
    onlineProofPending,
  } = params;

  const fp = await computePublicKeyFingerprint(unsignedManifest.publicKey);
  const titleLine = unsignedManifest.artworkTitle
    ? unsignedManifest.artworkTitle
    : unsignedManifest.authorName
      ? `By ${unsignedManifest.authorName}`
      : `Artwork ${artworkIdHex.slice(0, 8).toUpperCase()}`;

  const labelLines = burnOptions.labelLines ?? [
    'CERTIFIED HANDMADE · PROVENANCE',
    titleLine,
    `KEY ${fp.shortDisplay}`,
    `LIC ${unsignedManifest.license.licenseId} · ID ${artworkIdHex.slice(0, 13)}`,
  ];

  const { raster, layout } = burnQrIntoRaster(artworkRaster, qrMatrix, {
    ...burnOptions,
    labelLines,
  });

  const decodedCheck = decodeQrFromRegion(
    raster,
    [layout.qrBox.x, layout.qrBox.y, layout.qrBox.size, layout.qrBox.size],
    4,
  );
  const qrVerifiedReadable = decodedCheck !== null && decodedCheck.rawText === proofUrl;

  const pngBytes = encodeCanonicalRgba8ToPng(raster, {
    Software: `Certified Handmade v${unsignedManifest.version}`,
    'CHM-Protocol': String(unsignedManifest.version),
    'CHM-Artwork-ID': artworkIdHex,
  });

  return {
    pngBytes,
    raster,
    layout,
    manifest: {
      ...unsignedManifest,
      artworkIdHex,
      signature,
    },
    proofBytes,
    proofUrl,
    qrVersion: qrMatrix.version,
    qrModules: qrMatrix.size,
    qrVerifiedReadable,
    ...(onlineProofPending ? { onlineProofPending: true } : {}),
  };
}

/**
 * Signs an artwork using Protocol v2 (`qrMask`) or v3 (`qrMask` + compact public details)
 * and embeds a semi-transparent or styled QR code directly inside the illustration at the
 * user's manually chosen coordinates.
 * Every pixel outside `qrMask` is hashed into the signed SHA-256 digest and preserved untouched.
 */
export async function createInImageSignedArtworkPng(
  params: CompactPublicMetadataParams & {
    artworkRaster: CanonicalRaster;
    authorKey: AuthorKeyRecord;
    passphraseIfEncrypted?: string;
    authorName?: string;
    artworkTitle?: string;
    license: LicenseDeclaration;
    qrOptions: InImageQrOptions;
    verifyBaseUrl?: string;
    compactBase45Url?: boolean;
    nostrUltraCompactQr?: boolean;
    onlineCompactQr?: boolean;
    /** Opt-in invisible Hydra Shield recovery watermark (in-image QR only). */
    hydraShield?: boolean;
    /** Watermark embedding strength; defaults to the original standard mode. */
    hydraShieldStrength?: HydraShieldStrength;
    issuedAt?: number;
  } & OfflineProofFallbackOptions,
  onProgress?: SigningProgressReporter,
): Promise<InImageSignedArtworkResult> {
  const {
    artworkRaster,
    authorKey,
    passphraseIfEncrypted,
    authorName,
    artworkTitle,
    license,
    qrOptions,
    verifyBaseUrl = DEFAULT_VERIFY_BASE_URL,
    compactBase45Url = false,
    nostrUltraCompactQr = false,
    onlineCompactQr = false,
    hydraShield = false,
    hydraShieldStrength = 'standard',
    allowOfflineFallback = false,
    issuedAt = Math.floor(Date.now() / 1000),
  } = params;
  onProgress?.('hashing', 20);

  assertArtworkInputBounds(artworkRaster);

  const effectiveVersion = shouldUseV3(params)
    ? PROTOCOL_VERSION_COMPACT
    : PROTOCOL_VERSION_MASKED;
  const v3Fields = effectiveVersion === PROTOCOL_VERSION_COMPACT ? pickOptionalV3Fields(params) : {};

  const fitted = onlineCompactQr
    ? fitCameraQrOverlay(artworkRaster.width, artworkRaster.height,
      generateQrMatrix(ONLINE_PROOF_PREVIEW, qrOptions.eccLevel, true).size, qrOptions)
    : clampInImageQrOptions(artworkRaster.width, artworkRaster.height, qrOptions);
  const region: ArtworkRegion = [0, 0, artworkRaster.width, artworkRaster.height];
  // Only a borderless QR imitates the artwork; a plate keeps its own contrast.
  const autoContrast = onlineCompactQr && fitted.borderless
    ? autoQrContrast(sampleMaskLuma(artworkRaster, [fitted.x, fitted.y, fitted.boxSize, fitted.boxSize]))
    : null;
  const clamped = autoContrast
    ? { ...fitted, style: autoContrast.style, opacity: autoContrast.opacity }
    : fitted;
  const qrMask: ArtworkRegion = [clamped.x, clamped.y, clamped.boxSize, clamped.boxSize];

  let workingRaster = artworkRaster;
  let hydraKey: Uint8Array | null = null;
  let hydraShieldPsnr: number | undefined;
  let hydraShieldApplied = false;
  if (hydraShield) {
    if (!onlineCompactQr) {
      throw new Error('Hydra Shield requires online compact proof mode (/p/ links).');
    }
    hydraKey = generateHydraShieldKey();
    const embedded = embedHydraShield(artworkRaster, hydraKey, {
      excludeRegion: qrMask,
      strength: hydraShieldStrength,
    });
    workingRaster = embedded.raster;
    hydraShieldPsnr = embedded.psnr;
    hydraShieldApplied = true;
  }

  // Watermark first, then hash the watermarked pixels outside qrMask. The key
  // was generated before hashing and is not derived from the proof or hash.
  const { digest: sha256 } = await hashMaskedArtworkRegion(workingRaster, region, qrMask);
  const artworkId = generateArtworkId();
  const artworkIdHex = formatUuidHex(artworkId);

  const unsignedManifest: UnsignedManifest = {
    version: effectiveVersion,
    artworkId,
    publicKey: authorKey.publicKey,
    sha256,
    region,
    qrMask,
    issuedAt,
    license,
    authorName,
    artworkTitle,
    ...v3Fields,
  };

  const payloadBytes = encodeUnsignedPayload(unsignedManifest);
  const signingMessage = buildSigningMessage(payloadBytes, effectiveVersion);
  onProgress?.('signing', 40);
  const signature = await signWithAuthorKey(authorKey, signingMessage, passphraseIfEncrypted);
  const proofBytes = encodeSignedProofEnvelope(payloadBytes, signature, effectiveVersion);
  let proofUrl: string;
  let onlineProofPending = false;
  let onlineProofRetryKey: Uint8Array | undefined;
  if (onlineCompactQr) {
    onProgress?.('publishing-relay', 55, '0/2');
    if (hydraKey) {
      const keyForPublish = hydraKey;
      let retryCandidate = allowOfflineFallback ? Uint8Array.from(keyForPublish) : undefined;
      try {
        proofUrl = await publishOnlineProofWithKey(
          proofBytes,
          keyForPublish,
          undefined,
          relayReporterFor(onProgress),
        );
      } catch (err) {
        if (!allowOfflineFallback) throw err;
        onlineProofPending = true;
        proofUrl = buildCompactBase45ProofUrl(proofBytes);
        onlineProofRetryKey = retryCandidate;
        retryCandidate = undefined;
      } finally {
        keyForPublish.fill(0);
        retryCandidate?.fill(0);
      }
    } else {
      try {
        proofUrl = await publishOnlineProof(
          proofBytes,
          undefined,
          relayReporterFor(onProgress),
        );
      } catch (err) {
        if (!allowOfflineFallback) throw err;
        onlineProofPending = true;
        proofUrl = buildCompactBase45ProofUrl(proofBytes);
      }
    }
  } else if (nostrUltraCompactQr) {
    const published = await publishProofToNostrRelays(proofBytes).catch(() => null);
    proofUrl = published
      ? published.proofUrl
      : compactBase45Url
        ? buildCompactBase45ProofUrl(proofBytes)
        : buildProofUrl(proofBytes, verifyBaseUrl);
  } else {
    proofUrl = compactBase45Url
      ? buildCompactBase45ProofUrl(proofBytes)
      : buildProofUrl(proofBytes, verifyBaseUrl);
  }
  onProgress?.('embedding-qr', 82);
  const qrMatrix = generateQrMatrix(proofUrl, clamped.eccLevel, onlineCompactQr);

  let { raster, clamped: finalClamped } = overlayQrIntoArtwork(
    workingRaster,
    qrMatrix,
    clamped,
    !onlineCompactQr,
  );

  let qrVerifiedReadable = decodeQrFromRegion(raster, qrMask, 8)?.rawText === proofUrl;
  if (onlineCompactQr && clamped.borderless && !qrVerifiedReadable) {
    // Borderless keeps the artist's chosen module colour. Only the transparent
    // gap changes, never the polarity or a plate the artist did not ask for.
    if (clamped.quietZoneModules > 2) {
      const retried = overlayQrIntoArtwork(
        workingRaster,
        qrMatrix,
        { ...clamped, quietZoneModules: 2 },
        false,
      );
      if (decodeQrFromRegion(retried.raster, qrMask, 8)?.rawText === proofUrl) {
        raster = retried.raster;
        finalClamped = retried.clamped;
        qrVerifiedReadable = true;
      }
    }
  }
  if (onlineCompactQr && !clamped.borderless && !qrVerifiedReadable) {
    // Last resort for plate modes: a plate inside the signed mask keeps a dark
    // artwork readable. Only pixels inside the mask change, so the hash stands.
    ({ raster, clamped: finalClamped } = overlayQrIntoArtwork(
      workingRaster, qrMatrix, { ...clamped, opacity: 1, style: 'frosted-light' }, false,
    ));
    qrVerifiedReadable = decodeQrFromRegion(raster, qrMask, 8)?.rawText === proofUrl;
  }

  onProgress?.('encoding-png', 92);
  const pngBytes = encodeCanonicalRgba8ToPng(raster, {
    Software: `Certified Handmade v${effectiveVersion}`,
    'CHM-Protocol': String(effectiveVersion),
    'CHM-Artwork-ID': artworkIdHex,
  });

  return {
    pngBytes,
    raster,
    qrMask,
    clampedOptions: finalClamped,
    manifest: {
      ...unsignedManifest,
      artworkIdHex,
      signature,
    },
    proofBytes,
    proofUrl,
    qrVersion: qrMatrix.version,
    qrModules: qrMatrix.size,
    qrVerifiedReadable,
    hydraShieldApplied,
    hydraShieldPsnr,
    ...(onlineProofPending ? { onlineProofPending: true } : {}),
    ...(onlineProofRetryKey ? { onlineProofRetryKey } : {}),
  };
}

/**
 * Signs an artwork using only the invisible Hydra Shield watermark, with no
 * visible QR code burned into the image.
 *
 * The full watermarked raster is hashed and signed, and the encrypted proof is
 * published online under the same 16-byte key embedded in the pixels. Recovery
 * reconstructs the existing `/p/#...` URL; there is no QR overlay and therefore
 * no QR/watermark interaction at all.
 */
export async function createHydraShieldArtworkPng(
  params: CompactPublicMetadataParams & {
    artworkRaster: CanonicalRaster;
    authorKey: AuthorKeyRecord;
    passphraseIfEncrypted?: string;
    authorName?: string;
    artworkTitle?: string;
    license: LicenseDeclaration;
    hydraShieldStrength?: HydraShieldStrength;
    issuedAt?: number;
  } & OfflineProofFallbackOptions,
  onProgress?: SigningProgressReporter,
): Promise<HydraShieldSignedArtworkResult> {
  const {
    artworkRaster,
    authorKey,
    passphraseIfEncrypted,
    authorName,
    artworkTitle,
    license,
    hydraShieldStrength = 'standard',
    allowOfflineFallback = false,
    issuedAt = Math.floor(Date.now() / 1000),
  } = params;
  onProgress?.('hashing', 20);

  assertArtworkInputBounds(artworkRaster);

  const effectiveVersion = shouldUseV3(params) ? PROTOCOL_VERSION_COMPACT : PROTOCOL_VERSION_MASKED;
  const v3Fields = effectiveVersion === PROTOCOL_VERSION_COMPACT ? pickOptionalV3Fields(params) : {};

  const key = generateHydraShieldKey();
  let raster: CanonicalRaster;
  let hydraShieldPsnr: number;
  try {
    const embedded = embedHydraShield(artworkRaster, key, { strength: hydraShieldStrength });
    raster = embedded.raster;
    hydraShieldPsnr = embedded.psnr;
  } catch (error) {
    key.fill(0);
    throw error;
  }

  const perceptualCandidates = hydraPerceptualCandidates(raster);
  const region: ArtworkRegion = [0, 0, raster.width, raster.height];
  const sha256 = await hashCanonicalRaster(raster);
  const artworkId = generateArtworkId();
  const artworkIdHex = formatUuidHex(artworkId);

  const unsignedManifest: UnsignedManifest = {
    version: effectiveVersion,
    artworkId,
    publicKey: authorKey.publicKey,
    sha256,
    region,
    issuedAt,
    license,
    authorName,
    artworkTitle,
    ...v3Fields,
  };

  let proofBytes: Uint8Array;
  let proofUrl: string;
  let signature: Uint8Array;
  let hydraFallbacksPublished = 0;
  let onlineProofPending = false;
  let onlineProofRetryKey: Uint8Array | undefined;
  try {
    const payloadBytes = encodeUnsignedPayload(unsignedManifest);
    const signingMessage = buildSigningMessage(payloadBytes, effectiveVersion);
    onProgress?.('signing', 40);
    signature = await signWithAuthorKey(authorKey, signingMessage, passphraseIfEncrypted);
    proofBytes = encodeSignedProofEnvelope(payloadBytes, signature, effectiveVersion);
    onProgress?.('publishing-relay', 55, '0/2');
    try {
      proofUrl = await publishOnlineProofWithKey(
        proofBytes,
        key,
        undefined,
        relayReporterFor(onProgress),
      );
      // Best-effort mirrors under perceptual-hash lookups so SNS recompression or
      // uniform resizing can still recover the existing proof URL.
      hydraFallbacksPublished = await publishOnlineProofFallbacks(
        proofBytes,
        perceptualCandidates.map((candidate) => candidate.key),
      );
    } catch (err) {
      if (!allowOfflineFallback) throw err;
      onlineProofPending = true;
      proofUrl = buildCompactBase45ProofUrl(proofBytes);
      onlineProofRetryKey = Uint8Array.from(key);
    }
  } finally {
    key.fill(0);
    for (const candidate of perceptualCandidates) candidate.key.fill(0);
  }

  onProgress?.('encoding-png', 92);
  const pngBytes = encodeCanonicalRgba8ToPng(raster, {
    Software: `Certified Handmade v${effectiveVersion}`,
    'CHM-Protocol': String(effectiveVersion),
    'CHM-Artwork-ID': artworkIdHex,
    'CHM-Hydra-Shield': '1',
  });

  return {
    pngBytes,
    raster,
    manifest: {
      ...unsignedManifest,
      artworkIdHex,
      signature,
    },
    proofBytes,
    proofUrl,
    hydraShieldApplied: true,
    hydraShieldPsnr,
    hydraFallbacksPublished,
    ...(onlineProofPending ? { onlineProofPending: true } : {}),
    ...(onlineProofRetryKey ? { onlineProofRetryKey } : {}),
  };
}
