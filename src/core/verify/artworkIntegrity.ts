import { hashArtworkRegion, hashCanonicalRaster, hashMaskedArtworkRegion } from '../image/canonicalRaster';
import { bytesToHex, constantTimeEqual } from '../crypto/sha256';
import type { CanonicalRaster } from '../image/pngCodec';
import type { ArtworkIntegrityStatus, UnsignedManifest } from '../manifest/types';

export interface ArtworkIntegrityCheck {
  integrityStatus: ArtworkIntegrityStatus;
  matchedMode: 'embedded-region' | 'full-artwork' | 'in-image-masked' | null;
  computedArtworkSha256Hex: string | null;
  errors: string[];
  warnings: string[];
}

/**
 * Pure, network-free artwork hash check shared by the verifier and the local
 * batch scanner. It never mutates the manifest and never fetches anything.
 */
export async function checkArtworkIntegrity(
  manifest: UnsignedManifest,
  artworkRaster: CanonicalRaster,
): Promise<ArtworkIntegrityCheck> {
  const errors: string[] = [];
  const warnings: string[] = [];
  let integrityStatus: ArtworkIntegrityStatus;
  let matchedMode: ArtworkIntegrityCheck['matchedMode'] = null;
  let computedArtworkSha256Hex: string | null = null;

  const [rx, ry, rw, rh] = manifest.region;
  if (manifest.qrMask) {
    const matchesExactSize = artworkRaster.width === rw && artworkRaster.height === rh;
    const fitsRegion = rx + rw <= artworkRaster.width && ry + rh <= artworkRaster.height;
    if (matchesExactSize || fitsRegion) {
      const targetRegion = matchesExactSize ? ([0, 0, rw, rh] as const) : manifest.region;
      const { digest, hex } = await hashMaskedArtworkRegion(
        artworkRaster,
        targetRegion,
        manifest.qrMask,
      );
      computedArtworkSha256Hex = hex;
      if (constantTimeEqual(digest, manifest.sha256)) {
        integrityStatus = 'matched';
        matchedMode = 'in-image-masked';
      } else {
        integrityStatus = 'mismatched';
        errors.push(
          'Artwork SHA-256 digest (outside QR mask) does not match the signed manifest.',
        );
      }
    } else {
      integrityStatus = 'mismatched';
      errors.push(
        `Image dimensions (${artworkRaster.width}x${artworkRaster.height}) are smaller than declared region [${rx}, ${ry}, ${rw}x${rh}].`,
      );
    }
  } else if (artworkRaster.width === rw && artworkRaster.height === rh) {
    const digest = await hashCanonicalRaster(artworkRaster);
    computedArtworkSha256Hex = bytesToHex(digest);
    if (constantTimeEqual(digest, manifest.sha256)) {
      integrityStatus = 'matched';
      matchedMode = 'full-artwork';
    } else {
      integrityStatus = 'mismatched';
      errors.push('Artwork SHA-256 digest does not match the signed manifest.');
    }
  } else if (rx + rw <= artworkRaster.width && ry + rh <= artworkRaster.height) {
    const { digest, hex } = await hashArtworkRegion(artworkRaster, manifest.region);
    computedArtworkSha256Hex = hex;
    if (constantTimeEqual(digest, manifest.sha256)) {
      integrityStatus = 'matched';
      matchedMode = 'embedded-region';
    } else {
      integrityStatus = 'mismatched';
      errors.push(
        `Extracted artwork region [${rx}, ${ry}, ${rw}x${rh}] SHA-256 does not match the signed manifest.`,
      );
    }
  } else {
    integrityStatus = 'mismatched';
    errors.push(
      `Image dimensions (${artworkRaster.width}x${artworkRaster.height}) are smaller than declared region [${rx}, ${ry}, ${rw}x${rh}].`,
    );
  }

  return { integrityStatus, matchedMode, computedArtworkSha256Hex, errors, warnings };
}
