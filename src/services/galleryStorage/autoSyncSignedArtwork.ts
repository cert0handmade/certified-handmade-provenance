import { computePublicKeyFingerprint } from '../../core/crypto/ed25519';
import { base64UrlEncode, bytesToHex } from '../../core/crypto/sha256';
import type { CanonicalRaster } from '../../core/image/pngCodec';
import { rasterToPreviewDataUrl } from '../../core/image/previewDataUrl';
import type { LicenseId } from '../../core/manifest/types';
import type { GalleryArtworkItem, GalleryDeckCatalog, GalleryQrMode } from '../../types/gallerydeck';
import { loadInitialCatalog } from './index';
import { IndexedDbGalleryAdapter } from './indexedDbAdapter';

export type CreateQrCreationMode = 'outer-frame' | 'in-image' | 'hydra';

export interface AutoSyncSignedArtworkInput {
  pngBytes: Uint8Array;
  raster: CanonicalRaster;
  proofBytes: Uint8Array;
  proofUrl: string;
  mode: CreateQrCreationMode;
  sha256: Uint8Array;
  publicKey: Uint8Array;
  licenseId?: LicenseId;
  title?: string;
  description?: string;
  authorName?: string;
  tags?: string[];
  qrReadable?: boolean;
  sourceProjectFormat?: GalleryArtworkItem['sourceProjectFormat'];
  sourceLayerCount?: number;
  sourceCommitmentHash?: string;
  idbAdapter?: IndexedDbGalleryAdapter;
}

export interface AutoSyncSignedArtworkResult {
  item: GalleryArtworkItem;
  updatedExisting: boolean;
  catalog: GalleryDeckCatalog;
}

function generateArtworkId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `art-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function mapCreateModeToGalleryQrMode(mode: CreateQrCreationMode): GalleryQrMode {
  if (mode === 'hydra') return 'hydra';
  if (mode === 'outer-frame') return 'outer-border';
  return 'in-image-mask';
}

function safeThumbnailDataUrl(raster: CanonicalRaster): string {
  try {
    return rasterToPreviewDataUrl(raster) ?? '';
  } catch {
    return '';
  }
}

/**
 * Automatically saves a newly certified artwork from `/create` into the local
 * GalleryDeck IndexedDB catalog + blob store so it immediately appears on `/gallerydeck`.
 *
 * - Idempotent: if an active item with the same `artworkSha256Hex` or `proofToken`
 *   already exists, it updates that entry in-place instead of duplicating it.
 * - Local-first: stores only the signed PNG blob and lightweight catalog metadata in
 *   IndexedDB (never stores raw `.psd`/`.clip` working files).
 */
export async function saveSignedArtworkToGalleryDeck(
  input: AutoSyncSignedArtworkInput,
): Promise<AutoSyncSignedArtworkResult> {
  const adapter = input.idbAdapter ?? new IndexedDbGalleryAdapter();
  const catalog = await loadInitialCatalog(adapter);

  const artworkSha256Hex = bytesToHex(input.sha256);
  const proofToken = base64UrlEncode(input.proofBytes);
  const fingerprint = await computePublicKeyFingerprint(input.publicKey);
  const now = Date.now();
  const qrMode = mapCreateModeToGalleryQrMode(input.mode);

  const existing = catalog.items.find(
    (entry) =>
      !entry.deleted &&
      ((entry.artworkSha256Hex && entry.artworkSha256Hex === artworkSha256Hex) ||
        (entry.proofToken && entry.proofToken === proofToken)),
  );

  const itemId = existing?.id ?? generateArtworkId();
  const blobRef = `blob:${itemId}:signed`;
  await adapter.saveBlob(blobRef, input.pngBytes, 'image/png');

  const resolvedTitle =
    input.title?.trim() || existing?.title || `Artwork ${artworkSha256Hex.slice(0, 8)}`;
  const cleanDescription = input.description?.trim() || existing?.description;
  const cleanAuthorName = input.authorName?.trim() || existing?.authorName;
  const cleanTags =
    input.tags && input.tags.length > 0
      ? input.tags.map((t) => t.replace(/^#+/, '').trim()).filter(Boolean).slice(0, 14)
      : existing?.tags ?? [];

  const nextItem: GalleryArtworkItem = {
    ...(existing ?? {}),
    id: itemId,
    title: resolvedTitle,
    description: cleanDescription,
    authorName: cleanAuthorName,
    createdAt: existing?.createdAt ?? now,
    importedAt: existing?.importedAt ?? now,
    updatedAt: now,
    width: input.raster.width,
    height: input.raster.height,
    mimeType: 'image/png',
    fileSizeBytes: input.pngBytes.byteLength,
    thumbnailDataUrl: safeThumbnailDataUrl(input.raster) || existing?.thumbnailDataUrl || '',
    blobRef,
    provenanceStatus: 'signed',
    qrMode,
    publicKeyFingerprint: fingerprint.shortDisplay,
    artworkSha256Hex,
    licenseId: input.licenseId ?? existing?.licenseId,
    tags: cleanTags,
    collections: existing?.collections ?? [],
    proofToken,
    proofUrl: input.proofUrl,
    verifiedAt: now,
    verificationSummary:
      qrMode === 'hydra'
        ? 'Certified on /create (Hydra Shield Ed25519)'
        : 'Certified on /create (Ed25519 + QR)',
    qrReadable: input.qrReadable ?? existing?.qrReadable,
    sourceProjectFormat: input.sourceProjectFormat ?? existing?.sourceProjectFormat,
    sourceLayerCount: input.sourceLayerCount ?? existing?.sourceLayerCount,
    sourceCommitmentHash: input.sourceCommitmentHash ?? existing?.sourceCommitmentHash,
    deleted: false,
  };

  const remaining = catalog.items.filter((entry) => entry.id !== itemId);
  const nextCatalog: GalleryDeckCatalog = {
    ...catalog,
    updatedAt: now,
    items: [nextItem, ...remaining],
  };

  await adapter.saveCatalog(nextCatalog);

  return {
    item: nextItem,
    updatedExisting: Boolean(existing),
    catalog: nextCatalog,
  };
}
