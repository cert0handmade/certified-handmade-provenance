import { minimumCameraQrBoxSize } from '../../core/image/inImageQr';
import { ONLINE_PROOF_PREVIEW } from '../../core/nostr/onlineProof';
import { generateQrMatrix } from '../../core/qr/qrGenerator';
import { decodeQrFromCanonicalRaster } from '../../core/qr/qrDecoder';
import { computePublicKeyFingerprint } from '../../core/crypto/ed25519';
import { base64UrlEncode, bytesToHex } from '../../core/crypto/sha256';
import { extractProofBytesFromInput } from '../../core/manifest/proofUrl';
import { parseOnlineProofUrl } from '../../core/nostr/onlineProof';
import { fetchProofFromNostrRelays } from '../../core/nostr/proofRelay';
import { resolveNostrProofFallbackBytes } from '../../core/decentralized-fallback';
import { hashCanonicalRaster } from '../../core/image/canonicalRaster';
import { decodeImageFileToCanonicalRgba8 } from '../../core/image/pngCodec';
import type { CanonicalRaster } from '../../core/image/pngCodec';
import { rasterToPreviewDataUrl } from '../../core/image/previewDataUrl';
import {
  createHydraShieldArtworkPng,
  createInImageSignedArtworkPng,
  createSignedArtworkPng,
} from '../../core/manifest/signArtwork';
import { LICENSE_DEFINITIONS } from '../../core/manifest/types';
import type { CompactSnsLink, CreationMethod, LicenseDeclaration, LicenseId } from '../../core/manifest/types';
import { createAuthorKey, listAuthorKeys } from '../../core/storage/keyStore';
import { assertArtworkSafeAsync } from '../../core/security/artworkSafetyGate';
import {
  buildSourceProjectProofTag,
  type SourceProjectFileLike,
  type SourceProjectVerificationResult,
  verifySourceProjectFile,
} from '../../core/security/sourceProjectVerifier';
import { verifyProofAndArtwork } from '../../core/verify/verifier';
import type {
  FileSystemGalleryAdapter,
  IndexedDbGalleryAdapter,
} from '../../services/galleryStorage';
import type { GalleryArtworkItem, GalleryDeckCatalog } from '../../types/gallerydeck';

export const MIN_GALLERY_CAMERA_QR_PX = minimumCameraQrBoxSize(generateQrMatrix(ONLINE_PROOF_PREVIEW, 'M', true).size);
export const MIN_GALLERY_BORDERLESS_QR_PX = minimumCameraQrBoxSize(generateQrMatrix(ONLINE_PROOF_PREVIEW, 'M', true).size, true);
const HIGH_CORRECTION_QR_MIN_PX = minimumCameraQrBoxSize(generateQrMatrix(ONLINE_PROOF_PREVIEW, 'H', true).size);

export interface RecoveredArtworkProof {
  /** base64url-encoded proof bytes, the same form stored in `GalleryArtworkItem.proofToken`. */
  token?: string;
  /** Original URL text when the QR encoded one, kept for display / Nostr fallback. */
  url?: string;
}

/**
 * Rebuilds a signed proof from the QR text burned into a signed artwork.
 *
 * Restores from Google Drive / `.gdvault` used to persist only the artwork
 * metadata, so a restored item claimed `signed` while carrying no proof. The
 * signed PNG still contains the proof QR, so this recovers the real
 * cryptographic payload instead of trusting the stale status flag.
 */
export function recoverProofFromQrText(rawText: string): RecoveredArtworkProof | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  // Online compact QR (`https://…/p/#2<seed>`): the proof itself lives on Nostr
  // relays, so keep the link and let verification fetch + cache the payload.
  if (parseOnlineProofUrl(trimmed)) {
    return { url: trimmed };
  }
  try {
    const bytes = extractProofBytesFromInput(trimmed);
    if (!bytes || bytes.byteLength === 0) return null;
    return {
      token: base64UrlEncode(bytes),
      ...(/^https?:\/\//i.test(trimmed) ? { url: trimmed } : {}),
    };
  } catch {
    return null;
  }
}

export function recoverProofFromRaster(raster: CanonicalRaster): RecoveredArtworkProof | null {
  const qr = decodeQrFromCanonicalRaster(raster);
  return qr ? recoverProofFromQrText(qr.rawText) : null;
}

export async function recoverProofFromImageBytes(
  bytes: Uint8Array,
  mimeType: string,
  fileName = 'artwork.png',
): Promise<RecoveredArtworkProof | null> {
  try {
    const file = new File([bytes.slice()], fileName, { type: mimeType || 'image/png' });
    const { raster } = await decodeImageFileToCanonicalRgba8(file);
    return recoverProofFromRaster(raster);
  } catch {
    return null;
  }
}

function generateItemId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `art-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function buildLicenseDeclaration(licenseId: LicenseId): LicenseDeclaration {
  const def = LICENSE_DEFINITIONS.find((d) => d.id === licenseId) ?? LICENSE_DEFINITIONS[0];
  return {
    licenseId: def.id,
    commercialUse: def.allowsCommercialDefault,
    redistribution: def.allowsRedistributionDefault,
    aiTraining: 'disallow',
  };
}

/**
 * Generates a compact thumbnail data URL from a CanonicalRaster so the catalog
 * stays lightweight and fast for Steam Deck carousel rendering.
 */
function buildThumbnailDataUrl(raster: CanonicalRaster): string {
  return rasterToPreviewDataUrl(raster) ?? '';
}

/**
 * Imports a user-selected image file 100% client-side, computes its canonical RGBA8 hash,
 * stores the full binary in IndexedDB, and returns a new GalleryArtworkItem.
 */
export async function importArtworkFileToDeck(
  file: File,
  idbAdapter: IndexedDbGalleryAdapter,
  fsAdapter?: FileSystemGalleryAdapter,
  sourceProjectFile?: SourceProjectFileLike,
): Promise<GalleryArtworkItem> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { raster } = await decodeImageFileToCanonicalRgba8(file);
  await assertArtworkSafeAsync({
    fileName: file.name,
    rawBytes: bytes,
    raster,
  });
  let sourceProof: SourceProjectVerificationResult | undefined;
  if (sourceProjectFile) {
    // Verified 100% locally in memory; raw working project bytes are NEVER saved to IndexedDB or Google Drive
    sourceProof = await verifySourceProjectFile(sourceProjectFile);
  }
  const sha256Bytes = await hashCanonicalRaster(raster);
  const sha256Hex = bytesToHex(sha256Bytes);
  const thumbnailDataUrl = buildThumbnailDataUrl(raster);

  const id = generateItemId();
  const blobRef = `blob:${id}`;
  await idbAdapter.saveBlob(blobRef, bytes, file.type || 'image/png');
  if (fsAdapter?.isLinked()) {
    await fsAdapter.writeArtworkFile(file.name, bytes).catch(() => {});
  }

  const now = Date.now();
  return {
    id,
    title: '',
    createdAt: file.lastModified || now,
    importedAt: now,
    updatedAt: now,
    width: raster.width,
    height: raster.height,
    mimeType: file.type || 'image/png',
    fileSizeBytes: bytes.byteLength,
    thumbnailDataUrl,
    blobRef,
    localFileName: file.name,
    provenanceStatus: 'unverified',
    qrMode: 'none',
    artworkSha256Hex: sha256Hex,
    tags: [],
    collections: [],
    ...(sourceProof
      ? {
          sourceProjectFormat: sourceProof.projectFormat,
          sourceLayerCount: sourceProof.layerCount,
          sourceCommitmentHash: sourceProof.sourceCommitmentHash,
        }
      : {}),
  };
}

/**
 * Re-links artwork thumbnails and full-resolution blobs from the user's fixed local folder
 * after browser cookie/cache eviction or Google Drive metadata-only DB restore.
 */
export async function relinkCatalogFromLocalFolder(
  catalog: GalleryDeckCatalog,
  fsAdapter: FileSystemGalleryAdapter,
  idbAdapter: IndexedDbGalleryAdapter,
): Promise<{ catalog: GalleryDeckCatalog; relinkedCount: number }> {
  if (!fsAdapter.isLinked()) {
    return { catalog, relinkedCount: 0 };
  }
  let relinkedCount = 0;
  const updatedItems: GalleryArtworkItem[] = [];

  for (const item of catalog.items) {
    if (item.deleted || (item.thumbnailDataUrl && item.blobRef) || !item.localFileName) {
      updatedItems.push(item);
      continue;
    }
    const file = await fsAdapter.readArtworkFile(item.localFileName);
    if (!file) {
      updatedItems.push(item);
      continue;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { raster } = await decodeImageFileToCanonicalRgba8(file);
      const thumbnailDataUrl = buildThumbnailDataUrl(raster);
      const blobRef = item.blobRef ?? `blob:${item.id}`;
      await idbAdapter.saveBlob(blobRef, bytes, file.type || 'image/png');
      relinkedCount += 1;
      updatedItems.push({
        ...item,
        thumbnailDataUrl,
        blobRef,
      });
    } catch {
      updatedItems.push(item);
    }
  }

  return {
    catalog: {
      ...catalog,
      localFolderName: fsAdapter.getDirectoryName() ?? catalog.localFolderName,
      items: updatedItems,
    },
    relinkedCount,
  };
}

/**
 * Signs an unverified artwork directly in-place using the existing Ed25519 + QR pipeline.
 * Automatically creates a local Ed25519 author key if the user doesn't have one yet.
 */
export async function certifyArtworkInDeck(params: {
  item: GalleryArtworkItem;
  idbAdapter: IndexedDbGalleryAdapter;
  licenseId?: LicenseId;
  authorName?: string;
  artworkTitle?: string;
  description?: string;
  website?: string;
  snsLinks?: CompactSnsLink[];
  portfolioLinks?: Array<{ url: string; label?: string }>;
  tags?: string[];
  creationMethod?: CreationMethod;
  qrMode?: 'in-image' | 'outer-border' | 'hydra';
  sourceProjectFile?: SourceProjectFileLike;
  inImagePlacement?: {
    x: number;
    y: number;
    boxSize: number;
    opacity: number;
    borderless?: boolean;
    style?: 'frosted-light' | 'frosted-dark' | 'modules-dark' | 'modules-light';
  };
}): Promise<GalleryArtworkItem> {
  const {
    item,
    idbAdapter,
    licenseId = 'ARR',
    authorName,
    artworkTitle,
    description,
    website,
    snsLinks,
    portfolioLinks,
    tags,
    creationMethod,
    qrMode = 'in-image',
    sourceProjectFile,
    inImagePlacement,
  } = params;
  await assertArtworkSafeAsync({
    fileName: item.localFileName,
    title: artworkTitle ?? item.title,
    description: description ?? item.description,
    tags: tags ?? item.tags,
  });
  let sourceProof: SourceProjectVerificationResult | undefined;
  if (sourceProjectFile) {
    sourceProof = await verifySourceProjectFile(sourceProjectFile);
  }
  const blobKey = item.blobRef ?? `blob:${item.id}`;
  const storedBlob = await idbAdapter.loadBlob(blobKey);
  if (!storedBlob) {
    throw new Error('Original image data is not cached on this device. Re-import the image to certify.');
  }

  let keys = await listAuthorKeys();
  if (keys.length === 0) {
    const { record } = await createAuthorKey({ label: 'GalleryDeck Artist Key' });
    keys = [record];
  }
  const authorKey = keys[0];

  const file = new File([storedBlob.bytes.slice()], `${item.title || 'artwork'}.png`, {
    type: storedBlob.mimeType || 'image/png',
  });
  const { raster } = await decodeImageFileToCanonicalRgba8(file);

  const resolvedTitle = artworkTitle || item.title || undefined;
  const cleanDescription = description?.trim() || undefined;
  const baseTags =
    tags && tags.length > 0
      ? tags.map((t) => t.replace(/^#+/, '').trim()).filter(Boolean).slice(0, 14)
      : [];
  if (sourceProof) {
    baseTags.push(buildSourceProjectProofTag(sourceProof));
  }
  const cleanTags = baseTags.length > 0 ? baseTags : undefined;

  const signed =
    qrMode === 'hydra'
      ? await createHydraShieldArtworkPng({
          artworkRaster: raster,
          authorKey,
          license: buildLicenseDeclaration(licenseId),
          authorName: authorName || item.authorName || authorKey.label,
          artworkTitle: resolvedTitle,
          description: cleanDescription,
          tags: cleanTags,
          website,
          snsLinks,
          portfolioLinks,
          creationMethod,
        })
      : qrMode === 'outer-border'
      ? await createSignedArtworkPng({
          artworkRaster: raster,
          onlineCompactQr: true,
          authorKey,
          license: buildLicenseDeclaration(licenseId),
          authorName: authorName || item.authorName || authorKey.label,
          artworkTitle: resolvedTitle,
          description: cleanDescription,
          tags: cleanTags,
          website,
          snsLinks,
          portfolioLinks,
          creationMethod,
          burnOptions: {
            placement: 'bottom-right',
            marginPx: 16,
            theme: 'dark-slate',
            showLabel: true,
          },
        })
      : await createInImageSignedArtworkPng({
          artworkRaster: raster,
          onlineCompactQr: true,
          authorKey,
          license: buildLicenseDeclaration(licenseId),
          authorName: authorName || item.authorName || authorKey.label,
          artworkTitle: resolvedTitle,
          description: cleanDescription,
          tags: cleanTags,
          website,
          snsLinks,
          portfolioLinks,
          creationMethod,
          qrOptions: (() => {
            const defaultBoxSize = Math.max(
              180,
              Math.min(340, Math.round(Math.min(raster.width, raster.height) * 0.22)),
            );
            const boxSize = inImagePlacement?.boxSize ?? defaultBoxSize;
            const borderless = inImagePlacement?.borderless === true;
            const compact = borderless || Math.min(boxSize, raster.width, raster.height) < HIGH_CORRECTION_QR_MIN_PX;
            return {
              x: inImagePlacement?.x ?? Math.max(12, raster.width - boxSize - 16),
              y: inImagePlacement?.y ?? Math.max(12, raster.height - boxSize - 16),
              boxSize,
              opacity: borderless
                ? 0.5
                : compact ? 1 : (inImagePlacement?.opacity ?? 1),
              style: borderless
                ? inImagePlacement?.style === 'modules-light' ? 'modules-light' : 'modules-dark'
                : compact ? 'frosted-light' : (inImagePlacement?.style ?? 'frosted-light'),
              borderless,
              eccLevel: compact ? 'M' as const : 'H' as const,
              quietZoneModules: 2,
            };
          })(),
        });

  const signedBlobRef = `blob:${item.id}:signed`;
  await idbAdapter.saveBlob(signedBlobRef, signed.pngBytes, 'image/png');

  const fingerprint = await computePublicKeyFingerprint(authorKey.publicKey);
  const signedThumbnail = buildThumbnailDataUrl(signed.raster);
  const proofToken = base64UrlEncode(signed.proofBytes);
  const now = Date.now();

  return {
    ...item,
    title: resolvedTitle ?? item.title,
    description: description ?? item.description,
    tags: tags ?? item.tags,
    authorName: authorName || item.authorName || authorKey.label,
    updatedAt: now,
    width: signed.raster.width,
    height: signed.raster.height,
    mimeType: 'image/png',
    fileSizeBytes: signed.pngBytes.byteLength,
    thumbnailDataUrl: signedThumbnail,
    blobRef: signedBlobRef,
    provenanceStatus: 'signed',
    qrMode:
      qrMode === 'hydra'
        ? 'hydra'
        : qrMode === 'outer-border'
          ? 'outer-border'
          : 'in-image-mask',
    publicKeyFingerprint: fingerprint.shortDisplay,
    artworkSha256Hex: bytesToHex(signed.manifest.sha256),
    licenseId,
    proofToken,
    proofUrl: signed.proofUrl,
    verifiedAt: now,
    qrReadable: 'qrVerifiedReadable' in signed ? signed.qrVerifiedReadable : true,
    verificationSummary:
      qrMode === 'hydra'
        ? 'Ed25519 signature & Hydra Shield watermark'
        : 'qrVerifiedReadable' in signed && signed.qrVerifiedReadable
          ? 'Ed25519 signature & QR verified'
          : 'Signed. The QR may be hard to scan on this background.',
  };
}

/**
 * Runs the existing `/verify` cryptographic integrity check against the stored artwork blob.
 */
export async function verifyArtworkInDeck(params: {
  item: GalleryArtworkItem;
  idbAdapter: IndexedDbGalleryAdapter;
}): Promise<GalleryArtworkItem> {
  const { item, idbAdapter } = params;
  let proofInput = item.proofToken || item.proofUrl;

  let artworkRaster: CanonicalRaster | null = null;
  if (item.blobRef) {
    const stored = await idbAdapter.loadBlob(item.blobRef);
    if (stored) {
      try {
        const file = new File([stored.bytes.slice()], `${item.title || 'artwork'}.png`, {
          type: stored.mimeType || 'image/png',
        });
        artworkRaster = (await decodeImageFileToCanonicalRgba8(file)).raster;
      } catch {
        artworkRaster = null;
      }
    }
  }

  // Repairs catalogs restored from Google Drive / `.gdvault` before proof payloads
  // were stored in the manifest: the status says "signed" but no proof token exists.
  let recovered: RecoveredArtworkProof | null = null;
  if (!proofInput && artworkRaster) {
    recovered = recoverProofFromRaster(artworkRaster);
    const recoveredInput = recovered?.token ?? recovered?.url;
    if (recoveredInput) {
      proofInput = recoveredInput;
    }
  }

  if (!proofInput) {
    const now = Date.now();
    return {
      ...item,
      // Bump the timestamp so the multi-tier merge cannot resurrect the stale
      // "signed" record and silently flip the artwork back after a reload.
      updatedAt: now,
      provenanceStatus: 'unverified',
      verifiedAt: now,
      verificationSummary: artworkRaster
        ? 'No proof QR found in the stored image. Re-certify to attach a new proof.'
        : 'No cryptographic proof attached',
    };
  }

  // If only a Nostr /N/<eventId> URL is stored, resolve the signed proofBytes automatically
  const nostrMatch = proofInput.match(/\/[nN]\/([0-9a-fA-F]{64})(?:$|[?#])/);
  if (nostrMatch) {
    const resolvedBytes = await fetchProofFromNostrRelays(nostrMatch[1]).catch(async (err: unknown) => {
      // All relays unreachable: try the optional IPFS/Helia mirror.
      const fallback = await resolveNostrProofFallbackBytes(nostrMatch[1]).catch(() => null);
      if (!fallback?.proofBytes) throw err;
      return fallback.proofBytes;
    });
    proofInput = base64UrlEncode(resolvedBytes);
  }

  const result = await verifyProofAndArtwork({
    proofInput,
    artworkRaster,
  });

  const isValid =
    result.signatureStatus === 'valid' &&
    (artworkRaster === null || result.integrityStatus === 'matched');

  const now = Date.now();
  // Cache the proof locally after an online fetch so later verifications work offline.
  const recoveredToken = result.proofBytes ? base64UrlEncode(result.proofBytes) : recovered?.token;
  return {
    ...item,
    updatedAt: now,
    proofToken: recoveredToken ?? item.proofToken,
    proofUrl: recovered?.url ?? item.proofUrl,
    provenanceStatus: isValid ? 'signed' : 'invalid',
    publicKeyFingerprint: result.publicKeyFingerprintShort ?? item.publicKeyFingerprint,
    verifiedAt: now,
    verificationSummary: isValid
      ? `Valid Ed25519 (${result.integrityStatus})`
      : result.errors[0] || `Verification failed (${result.signatureStatus}/${result.integrityStatus})`,
  };
}
