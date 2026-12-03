import { decodeImageFileToCanonicalRgba8 } from '../image/pngCodec';
import type { CanonicalRaster } from '../image/pngCodec';
import { hashCanonicalRaster } from '../image/canonicalRaster';
import { bytesToHex } from '../crypto/sha256';
import { computePerceptualHashes, hammingDistance64 } from '../image/perceptualHash';
import { decodeQrFromCanonicalRaster } from '../qr/qrDecoder';
import { extractHydraShield } from '../hydra-shield';
import { extractProofBytesFromInput } from '../manifest/proofUrl';
import {
  UnsupportedProtocolVersionError,
  buildSigningMessage,
  decodeSignedProofEnvelope,
} from '../manifest/cborCodec';
import { verifyEd25519Signature } from '../crypto/ed25519';
import { checkArtworkIntegrity } from '../verify/artworkIntegrity';
import { ONLINE_PROOF_BASE, parseOnlineProofUrl } from '../nostr/onlineProof';
import type {
  LocalManifestEntry,
  ScanMatch,
  ScanMatchKind,
  ScanOptions,
  ScanResult,
  ScanStatus,
} from './types';

const DEFAULT_PERCEPTUAL_THRESHOLD = 20; // combined dHash+pHash Hamming distance (0..128)

function emptyResult(fileName: string, byteLength: number): ScanResult {
  return {
    fileName,
    byteLength,
    qr: { detected: false },
    watermark: null,
    proof: null,
    match: null,
    status: 'inconclusive',
    warnings: [],
    errors: [],
  };
}

/**
 * Artwork ids are displayed as dashed UUIDs but imported manifests may carry a
 * dashless 32-hex form. Compare a single normalized form so the two spellings
 * cannot create duplicate identities (and so matching is only ever driven by a
 * signature-checked id).
 */
function normalizeArtworkId(value: string | undefined): string | undefined {
  if (!value) return undefined;
  return value.replace(/-/g, '').toLowerCase();
}

function matchEntry(
  entry: LocalManifestEntry,
  params: {
    sha256Hex: string;
    dHashBits: bigint;
    pHashBits: bigint;
    artworkIdHex?: string;
    watermarkKeyHex?: string;
    threshold: number;
  },
): { kind: ScanMatchKind; hamming?: number } | null {
  if (entry.sha256Hex && entry.sha256Hex === params.sha256Hex) return { kind: 'exact-hash' };
  const entryArtworkId = normalizeArtworkId(entry.artworkIdHex);
  const scannedArtworkId = normalizeArtworkId(params.artworkIdHex);
  if (entryArtworkId && scannedArtworkId && entryArtworkId === scannedArtworkId) {
    return { kind: 'artwork-id' };
  }
  if (
    entry.onlineProofKeyHex &&
    params.watermarkKeyHex &&
    entry.onlineProofKeyHex === params.watermarkKeyHex
  ) {
    return { kind: 'watermark-key' };
  }
  if (entry.dHashHex && entry.pHashHex) {
    const dh = hammingDistance64(BigInt(`0x${entry.dHashHex}`), params.dHashBits);
    const ph = hammingDistance64(BigInt(`0x${entry.pHashHex}`), params.pHashBits);
    if (dh + ph <= params.threshold) return { kind: 'perceptual', hamming: dh + ph };
  }
  return null;
}

/**
 * Scans one image entirely on-device. It does not fetch anything: online-proof
 * URLs are resolved only when the caller supplies matching local proof bytes.
 */
export async function scanImageBytes(
  bytes: Uint8Array,
  fileName: string,
  entries: readonly LocalManifestEntry[],
  options: ScanOptions = {},
): Promise<ScanResult> {
  const result = emptyResult(fileName, bytes.byteLength);
  let raster: CanonicalRaster;
  try {
    raster = options.decodeRaster
      ? (await options.decodeRaster(bytes, fileName)).raster
      : (await decodeImageFileToCanonicalRgba8(bytes)).raster;
  } catch (error) {
    result.status = 'error';
    result.errors.push(error instanceof Error ? error.message : 'Unsupported image');
    return result;
  }
  result.width = raster.width;
  result.height = raster.height;

  const digest = await hashCanonicalRaster(raster);
  result.sha256Hex = bytesToHex(digest);
  const perceptual = computePerceptualHashes(raster);
  result.dHashHex = perceptual.dHashHex;
  result.pHashHex = perceptual.pHashHex;

  // Visible QR provenance.
  let qrText: string | null;
  try {
    qrText = decodeQrFromCanonicalRaster(raster)?.rawText ?? null;
  } catch {
    qrText = null;
  }
  if (qrText) {
    result.qr = {
      detected: true,
      text: qrText.slice(0, 512),
      onlineProofOnly: qrText.startsWith(ONLINE_PROOF_BASE),
    };
  }

  // Invisible watermark (optional; expensive on large batches).
  if (options.detectWatermark !== false) {
    try {
      const extracted = extractHydraShield(raster);
      if (extracted) {
        result.watermark = {
          detected: true,
          confidence: extracted.confidence,
          keyHex: bytesToHex(extracted.key),
        };
        extracted.key.fill(0);
      } else {
        result.watermark = { detected: false };
      }
    } catch (error) {
      result.watermark = { detected: false };
      result.warnings.push(
        error instanceof Error ? `Watermark check skipped: ${error.message}` : 'Watermark check skipped',
      );
    }
  }

  let proofInput: string | null = null;
  let proofSource: 'qr' | 'local-manifest' = 'qr';
  let matchedEntry: LocalManifestEntry | null = null;
  let match: { kind: ScanMatchKind; hamming?: number } | null;
  let verifiedArtworkId: string | undefined;
  const watermarkKeyHex = result.watermark?.keyHex;

  if (qrText) {
    const onlineKey = parseOnlineProofUrl(qrText);
    if (onlineKey) {
      const keyHex = bytesToHex(onlineKey);
      const local = entries.find(
        (entry) => entry.onlineProofKeyHex === keyHex && entry.proofInput && !parseOnlineProofUrl(entry.proofInput),
      );
      if (local?.proofInput) {
        proofInput = local.proofInput;
        proofSource = 'local-manifest';
        matchedEntry = local;
      }
    } else if (!qrText.startsWith(ONLINE_PROOF_BASE)) {
      try {
        extractProofBytesFromInput(qrText);
        proofInput = qrText;
      } catch {
        result.warnings.push('QR code detected, but it does not contain a Certified Handmade proof.');
      }
    }
  }

  if (!proofInput && watermarkKeyHex) {
    const local = entries.find(
      (entry) =>
        entry.onlineProofKeyHex === watermarkKeyHex &&
        entry.proofInput &&
        !parseOnlineProofUrl(entry.proofInput),
    );
    if (local?.proofInput) {
      proofInput = local.proofInput;
      proofSource = 'local-manifest';
      matchedEntry = local;
    }
  }

  const verifyAttachedProof = async (
    input: string,
    source: 'qr' | 'local-manifest',
    entry: LocalManifestEntry | null,
  ): Promise<string | undefined> => {
    try {
      const decoded = decodeSignedProofEnvelope(extractProofBytesFromInput(input));
      const signatureValid = await verifyEd25519Signature(
        decoded.manifest.publicKey,
        buildSigningMessage(decoded.payloadBytes, decoded.manifest.version),
        decoded.signature,
      );
      const integrity = await checkArtworkIntegrity(decoded.manifest, raster);
      result.proof = {
        source,
        signatureStatus: signatureValid ? 'valid' : 'invalid',
        integrityStatus: integrity.integrityStatus,
        artworkIdHex: decoded.manifest.artworkIdHex,
        authorName: decoded.manifest.authorName,
        artworkTitle: decoded.manifest.artworkTitle,
        usagePolicy: decoded.manifest.usagePolicy,
        matchedEntryId: entry?.id,
      };
      if (!signatureValid) {
        result.errors.push('Ed25519 signature verification failed for the attached proof.');
      }
      if (integrity.integrityStatus === 'mismatched' && signatureValid) {
        result.warnings.push(
          'The Ed25519 signature is valid, but these exact pixels do not match the signed artwork hash (recompressed, resized, or cropped copy).',
        );
      }
      result.errors.push(...integrity.errors);
      if (decoded.manifest.usagePolicy) {
        result.warnings.push(
          'A signed usage policy is attached. It communicates creator permissions but cannot enforce them.',
        );
      }
      // Only a signature-checked artwork id may influence local matching.
      // An unverified id is attacker-chosen metadata and must stay display-only.
      // Only a signature-checked artwork id may influence local matching.
      // An unverified id is attacker-chosen metadata and must stay display-only.
      return signatureValid ? decoded.manifest.artworkIdHex : undefined;
    } catch (error) {
      const unsupported = error instanceof UnsupportedProtocolVersionError;
      result.proof = {
        source,
        signatureStatus: unsupported ? 'unsupported' : 'invalid',
        integrityStatus: 'not-checked',
        matchedEntryId: entry?.id,
      };
      result.errors.push(error instanceof Error ? error.message : 'Proof could not be verified');
      return undefined;
    }
  };

  if (proofInput) {
    verifiedArtworkId = await verifyAttachedProof(proofInput, proofSource, matchedEntry);
  }

  const findBestMatch = (artworkIdHex?: string): {
    match: { kind: ScanMatchKind; hamming?: number } | null;
    entry: LocalManifestEntry | null;
  } => {
    const rank: Record<ScanMatchKind, number> = {
      'exact-hash': 4,
      'artwork-id': 3,
      'watermark-key': 2,
      perceptual: 1,
    };
    let best: { kind: ScanMatchKind; hamming?: number } | null = null;
    let bestEntry: LocalManifestEntry | null = null;
    for (const entry of entries) {
      const found = matchEntry(entry, {
        sha256Hex: result.sha256Hex!,
        dHashBits: perceptual.dHashBits,
        pHashBits: perceptual.pHashBits,
        artworkIdHex,
        watermarkKeyHex,
        threshold: options.perceptualThreshold ?? DEFAULT_PERCEPTUAL_THRESHOLD,
      });
      if (!found) continue;
      if (!best || rank[found.kind] > rank[best.kind]) {
        best = found;
        bestEntry = entry;
        if (found.kind === 'exact-hash' || found.kind === 'artwork-id') break;
      }
    }
    return { match: best, entry: bestEntry };
  };

  const firstMatch = findBestMatch(verifiedArtworkId);
  match = firstMatch.match;
  matchedEntry = firstMatch.entry ?? matchedEntry;

  // A locally imported manifest may carry the full proof: verify it when the
  // image matched it and no QR/watermark supplied a proof.
  if (
    !result.proof &&
    matchedEntry?.proofInput &&
    !parseOnlineProofUrl(matchedEntry.proofInput)
  ) {
    verifiedArtworkId = await verifyAttachedProof(
      matchedEntry.proofInput,
      'local-manifest',
      matchedEntry,
    );
    if (verifiedArtworkId) {
      const refined = findBestMatch(verifiedArtworkId);
      match = refined.match ?? match;
      matchedEntry = refined.entry ?? matchedEntry;
    }
  }

  if (match && matchedEntry) {
    const collidingEntries = entries.filter(
      (entry) =>
        entry.id !== matchedEntry!.id &&
        matchEntry(entry, {
          sha256Hex: result.sha256Hex!,
          dHashBits: perceptual.dHashBits,
          pHashBits: perceptual.pHashBits,
          artworkIdHex: verifiedArtworkId,
          watermarkKeyHex,
          threshold: options.perceptualThreshold ?? DEFAULT_PERCEPTUAL_THRESHOLD,
        })?.kind === match!.kind,
    );
    const scanMatch: ScanMatch = {
      kind: match.kind,
      entryId: matchedEntry.id,
      entryLabel: matchedEntry.label,
      hammingDistance: match.hamming,
      ...(collidingEntries.length > 0 ? { collision: true } : {}),
    };
    result.match = scanMatch;
    if (collidingEntries.length > 0) {
      result.warnings.push(
        'Multiple locally imported entries share this lookup hint (identifier collision). Treat the match as ambiguous until the signed manifests are inspected.',
      );
    }
  }

  const signatureStatus = result.proof?.signatureStatus;
  const qrOnlineOnly = Boolean(result.qr.onlineProofOnly);

  let status: ScanStatus = 'inconclusive';
  if (signatureStatus === 'valid') {
    status = 'verified-signature';
  } else if (signatureStatus === 'invalid' || signatureStatus === 'unsupported') {
    status = 'signature-invalid';
  } else if (result.match?.kind === 'exact-hash') {
    status = 'exact-match';
  } else if (result.match?.kind === 'perceptual') {
    status = 'probable-visual-match';
  } else if (result.watermark?.detected) {
    status = 'watermark-detected';
  } else if (qrOnlineOnly || (result.qr.detected && !result.proof)) {
    status = 'manifest-unavailable';
  } else if (result.errors.length > 0) {
    status = 'error';
  }
  result.status = status;

  if (status === 'verified-signature') {
    result.warnings.push(
      'Signature verified locally. This proves key control and manifest integrity, not authorship or copyright.',
    );
  }
  if (status === 'exact-match') {
    result.warnings.push(
      'Pixels exactly match a locally imported manifest hash. This is not a stolen-image determination.',
    );
  }
  if (status === 'probable-visual-match') {
    result.warnings.push(
      `Visual similarity to a locally imported work (combined Hamming distance ${result.match?.hammingDistance ?? '?'}/128). Similarity is not proof of copying or theft.`,
    );
  }
  if (status === 'watermark-detected') {
    result.warnings.push(
      'A Hydra Shield recovery watermark was detected. It is a lookup hint, not a signature; no manifest was available offline.',
    );
  }
  if (status === 'manifest-unavailable') {
    result.warnings.push(
      'A Certified Handmade marker was found, but its proof could not be resolved offline. Import the proof file locally or reconnect to the original relay.',
    );
  }
  if (status === 'signature-invalid') {
    result.errors.push('The attached proof failed cryptographic verification. Do not trust its claims.');
  }

  return result;
}

/** Sequential batch scan with progress and cooperative cancellation. */
export async function scanBatch(
  items: ReadonlyArray<{ fileName: string; bytes: Uint8Array }>,
  entries: readonly LocalManifestEntry[],
  options: ScanOptions & {
    onProgress?: (processed: number, total: number, current: string) => void;
  } = {},
): Promise<ScanResult[]> {
  const results: ScanResult[] = [];
  for (let index = 0; index < items.length; index++) {
    if (options.signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError');
    const item = items[index]!;
    options.onProgress?.(index, items.length, item.fileName);
    results.push(await scanImageBytes(item.bytes, item.fileName, entries, options));
  }
  options.onProgress?.(items.length, items.length, '');
  return results;
}
