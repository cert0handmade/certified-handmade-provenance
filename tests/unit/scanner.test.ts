import jpeg from 'jpeg-js';
import { zipSync } from 'fflate';
import QRCode from 'qrcode';
import { describe, expect, it } from 'vitest';
import {
  base64UrlEncode,
  derivePublicKeyFromSeed,
  hexToBytes,
  signWithSeed,
} from '../../src/core/crypto';
import { bytesToHex } from '../../src/core/crypto/sha256';
import { hashCanonicalRaster } from '../../src/core/image/canonicalRaster';
import { computePerceptualHashes } from '../../src/core/image/perceptualHash';
import { encodeCanonicalRgba8ToPng } from '../../src/core/image/pngCodec';
import type { CanonicalRaster } from '../../src/core/image/pngCodec';
import {
  embedHydraShield,
  generateHydraShieldKey,
} from '../../src/core/hydra-shield';
import {
  buildSigningMessage,
  encodeSignedProofEnvelope,
  encodeUnsignedPayload,
  generateArtworkId,
} from '../../src/core/manifest';
import { buildProofUrl } from '../../src/core/manifest/proofUrl';
import { PROTOCOL_VERSION_COMPACT } from '../../src/core/manifest/types';
import { createUsagePolicy } from '../../src/core/policies/usagePolicy';
import { scanImageBytes } from '../../src/core/scanner/scan';
import { decodeRasterNode } from '../../src/core/scanner/nodeImage';
import {
  buildManifestEntryFromProof,
  buildManifestEntryFromReference,
  parseManifestBundle,
} from '../../src/core/scanner/manifestIndex';
import { extractImagesFromZip } from '../../src/core/scanner/zipImport';
import { csvCell, resultsToCsv } from '../../src/core/scanner/exportFormats';
import type { LocalManifestEntry } from '../../src/core/scanner/types';

const seed = hexToBytes('9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60');
const publicKey = derivePublicKeyFromSeed(seed);

function makeRaster(width = 320, height = 240): CanonicalRaster {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = (x * 3 + y * 5) % 256;
      data[i + 1] = (x * 7 + y * 2) % 256;
      data[i + 2] = (x * 11 + y * 13) % 256;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

async function makeProof(
  raster: CanonicalRaster,
  options: { tamper?: boolean; usagePolicy?: ReturnType<typeof createUsagePolicy> } = {},
): Promise<{ proofUrl: string; proofInput: string; artworkIdHex: string; sha256Hex: string }> {
  const sha256 = await hashCanonicalRaster(raster);
  const artworkId = generateArtworkId();
  const payload = encodeUnsignedPayload({
    version: PROTOCOL_VERSION_COMPACT,
    artworkId,
    publicKey,
    sha256,
    region: [0, 0, raster.width, raster.height],
    issuedAt: 1_800_000_000,
    license: {
      licenseId: 'ARR',
      commercialUse: 'disallow',
      redistribution: 'disallow',
      aiTraining: 'disallow',
    },
    authorName: 'Scanner Artist',
    artworkTitle: 'Scan Fixture',
    usagePolicy: options.usagePolicy,
  });
  let signature = signWithSeed(seed, buildSigningMessage(payload, PROTOCOL_VERSION_COMPACT));
  if (options.tamper) {
    signature = new Uint8Array(signature);
    signature[0] ^= 0xff;
  }
  const proofBytes = encodeSignedProofEnvelope(payload, signature, PROTOCOL_VERSION_COMPACT);
  return {
    proofUrl: buildProofUrl(proofBytes),
    proofInput: buildProofUrl(proofBytes),
    artworkIdHex: bytesToHex(artworkId),
    sha256Hex: bytesToHex(sha256),
  };
}

describe('local batch scanner', () => {
  it('verifies an imported signed proof locally and surfaces the usage policy', async () => {
    const raster = makeRaster();
    const policy = createUsagePolicy({ aiTraining: 'prohibited', searchIndexing: 'allowed' });
    const proof = await makeProof(raster, { usagePolicy: policy });
    const entries: LocalManifestEntry[] = [
      buildManifestEntryFromProof(proof.proofInput, 'My artwork'),
    ];
    const result = await scanImageBytes(
      encodeCanonicalRgba8ToPng(raster),
      'artwork.png',
      entries,
      { detectWatermark: false },
    );
    expect(result.status).toBe('verified-signature');
    expect(result.proof?.usagePolicy).toEqual(policy);
    expect(result.proof?.authorName).toBe('Scanner Artist');
    expect(['exact-hash', 'artwork-id']).toContain(result.match?.kind);
    expect(result.qr.detected).toBe(false);
  });

  it('distinguishes exact hashes from perceptual similarity', async () => {
    const raster = makeRaster();
    const hashes = computePerceptualHashes(raster);
    const exactEntry: LocalManifestEntry = {
      id: 'exact',
      label: 'Exact reference',
      sha256Hex: await (async () => {
        const digest = await hashCanonicalRaster(raster);
        return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
      })(),
      source: 'reference-image',
    };
    const exact = await scanImageBytes(
      encodeCanonicalRgba8ToPng(raster),
      'exact.png',
      [exactEntry],
      { detectWatermark: false },
    );
    expect(exact.status).toBe('exact-match');

    const perceptualEntry = buildManifestEntryFromReference({
      id: 'perc',
      label: 'Visual reference',
      sha256Hex: exactEntry.sha256Hex!,
      dHashHex: hashes.dHashHex,
      pHashHex: hashes.pHashHex,
    });
    const jpegBytes = new Uint8Array(
      jpeg.encode({ data: raster.data, width: raster.width, height: raster.height }, 60).data,
    );
    const perceptual = await scanImageBytes(
      jpegBytes,
      'visual.jpg',
      [perceptualEntry],
      { detectWatermark: false, perceptualThreshold: 40, decodeRaster: decodeRasterNode },
    );
    expect(perceptual.status).toBe('probable-visual-match');
    expect(perceptual.warnings.join(' ')).toMatch(/not proof/i);

    const different = makeRaster();
    for (let i = 0; i < different.data.length; i += 4) {
      different.data[i] = 255 - different.data[i]!;
      different.data[i + 2] = 255 - different.data[i + 2]!;
    }
    const strict = await scanImageBytes(
      encodeCanonicalRgba8ToPng(different),
      'different.png',
      [perceptualEntry],
      { detectWatermark: false, perceptualThreshold: 0 },
    );
    expect(strict.status).not.toBe('probable-visual-match');
  });

  it('flags a tampered signature without claiming theft', async () => {
    const raster = makeRaster();
    const proof = await makeProof(raster, { tamper: true });
    const result = await scanImageBytes(
      encodeCanonicalRgba8ToPng(raster),
      'tampered.png',
      [buildManifestEntryFromProof(proof.proofInput)],
      { detectWatermark: false },
    );
    expect(result.status).toBe('signature-invalid');
    expect(result.errors.join(' ')).toMatch(/signature/i);
    expect(result.status).not.toContain('stolen');
  });

  it('recovers a QR-less Hydra watermark against a locally imported proof and key hint', async () => {
    const original = makeRaster(384, 320);
    const key = generateHydraShieldKey();
    const embedded = embedHydraShield(original, key);
    const proof = await makeProof(embedded.raster);
    const entry = buildManifestEntryFromProof(proof.proofInput);
    entry.onlineProofKeyHex = Array.from(key, (byte) => byte.toString(16).padStart(2, '0')).join('');
    const result = await scanImageBytes(
      encodeCanonicalRgba8ToPng(embedded.raster),
      'hydra.png',
      [entry],
      { detectWatermark: true },
    );
    expect(result.watermark?.detected).toBe(true);
    expect(result.status).toBe('verified-signature');
  });

  it('flags ambiguous identifier collisions instead of silently picking one entry', async () => {
    const raster = makeRaster();
    const digest = await hashCanonicalRaster(raster);
    const sha256Hex = bytesToHex(digest);
    const result = await scanImageBytes(
      encodeCanonicalRgba8ToPng(raster),
      'collision.png',
      [
        { id: 'a', label: 'Creator A', sha256Hex, source: 'reference-image' },
        { id: 'b', label: 'Creator B', sha256Hex, source: 'reference-image' },
      ],
      { detectWatermark: false },
    );
    expect(result.status).toBe('exact-match');
    expect(result.match?.collision).toBe(true);
    expect(result.warnings.join(' ')).toMatch(/collision/i);
  });

  it('returns inconclusive for an unrelated image with no markers', async () => {
    const result = await scanImageBytes(
      encodeCanonicalRgba8ToPng(makeRaster(160, 160)),
      'plain.png',
      [],
      { detectWatermark: false },
    );
    expect(result.status).toBe('inconclusive');
    expect(result.errors).toEqual([]);
  });

  it('strictly validates imported manifest bundles', () => {
    expect(() => parseManifestBundle('{"entries":[{"sha256Hex":"zz"}]}')).toThrow(/hex/);
    expect(() => parseManifestBundle('{"entries":[{"unknown":true}]}')).toThrow(/no proof/);
    expect(() => parseManifestBundle('{"entries":[],"extra":1}')).not.toThrow();
    expect(() => parseManifestBundle('[]')).toThrow(/JSON object/);
    expect(() => parseManifestBundle('x'.repeat(2 * 1024 * 1024 + 1))).toThrow(/2 MB/);
    expect(() =>
      parseManifestBundle(JSON.stringify({ entries: [{ usagePolicy: { version: 2 } }] })),
    ).toThrow(/usagePolicy/);
    expect(() =>
      parseManifestBundle(JSON.stringify({ entries: [{ sha256Hex: 'a'.repeat(64), extra: 1 }] })),
    ).not.toThrow();
    expect(() =>
      parseManifestBundle(
        JSON.stringify({ entries: [{ sha256Hex: 'a'.repeat(64), dHashHex: 'b'.repeat(16), pHashHex: 'c'.repeat(16) }] }),
      ),
    ).not.toThrow();
  });

  it('extracts images from ZIP archives and rejects traversal and bombs', () => {
    const imageBytes = encodeCanonicalRgba8ToPng(makeRaster(32, 32));
    const good = zipSync({
      'art/one.png': imageBytes,
      'notes.txt': new TextEncoder().encode('ignore me'),
    });
    const extracted = extractImagesFromZip(good);
    expect(extracted).toHaveLength(1);
    expect(extracted[0]!.fileName).toBe('art/one.png');

    const traversal = zipSync({ '../evil.png': imageBytes });
    expect(() => extractImagesFromZip(traversal)).toThrow(/traversal/);

    const absolute = zipSync({ '/etc/passwd.png': imageBytes });
    expect(() => extractImagesFromZip(absolute)).toThrow(/absolute/);
  });

  it('neutralizes CSV formula injection and includes hashes', () => {
    const injected = csvCell('=HYPERLINK("http://x")');
    expect(injected).toContain("'=HYPERLINK");
    expect(injected.startsWith('"')).toBe(true);
    expect(csvCell('+1')).toContain("'+1");
    expect(csvCell('normal')).toBe('normal');
    const csv = resultsToCsv([
      {
        fileName: '=cmd.png',
        byteLength: 1,
        sha256Hex: 'a'.repeat(64),
        qr: { detected: false },
        watermark: null,
        proof: null,
        match: null,
        status: 'inconclusive',
        warnings: [],
        errors: [],
      },
    ]);
    expect(csv).toContain("'=cmd.png");
    expect(csv).toContain('Inconclusive');
    expect(csv).toContain('a'.repeat(64));
  });

  it('never returns private-key material in scan output', async () => {
    const raster = makeRaster();
    const proof = await makeProof(raster);
    const result = await scanImageBytes(
      encodeCanonicalRgba8ToPng(raster),
      'keys.png',
      [buildManifestEntryFromProof(proof.proofInput)],
      { detectWatermark: false },
    );
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(base64UrlEncode(seed));
    expect(serialized).not.toMatch(/private/i);
  });
});

describe('scanner trust boundary', () => {
  it('never lets an artwork id from a signature-invalid proof drive local matching', async () => {
    const raster = makeRaster();
    const proof = await makeProof(raster, { tamper: true });

    // Burn the (tampered) proof URL into the image so the scanner actually
    // attaches and verifies it.
    const qr = QRCode.create(proof.proofUrl, { errorCorrectionLevel: 'M' });
    const scale = 3;
    const size = qr.modules.size;
    const quiet = 4 * scale;
    const originX = quiet;
    const originY = raster.height - size * scale - quiet;
    // White quiet zone + background so the QR survives the gradient artwork.
    for (let y = originY - quiet; y < originY + size * scale + quiet; y++) {
      for (let x = originX - quiet; x < originX + size * scale + quiet; x++) {
        if (x < 0 || y < 0 || x >= raster.width || y >= raster.height) continue;
        const i = (y * raster.width + x) * 4;
        raster.data[i] = 255;
        raster.data[i + 1] = 255;
        raster.data[i + 2] = 255;
        raster.data[i + 3] = 255;
      }
    }
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const on = qr.modules.get(x, y);
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) {
            const px = originX + x * scale + dx;
            const py = originY + y * scale + dy;
            const i = (py * raster.width + px) * 4;
            const value = on ? 0 : 255;
            raster.data[i] = value;
            raster.data[i + 1] = value;
            raster.data[i + 2] = value;
            raster.data[i + 3] = 255;
          }
        }
      }
    }

    // A local reference entry that only carries the (attacker-supplied) artwork id.
    const entries: LocalManifestEntry[] = [
      {
        id: 'ref-artwork-id-only',
        label: 'Reference by artwork id',
        artworkIdHex: proof.artworkIdHex,
        source: 'reference-image',
      },
    ];
    const result = await scanImageBytes(
      encodeCanonicalRgba8ToPng(raster),
      'tampered.png',
      entries,
      { detectWatermark: false },
    );
    expect(result.proof?.signatureStatus).toBe('invalid');
    expect(result.status).toBe('signature-invalid');
    // Before the fix the invalid proof's artwork id produced an `artwork-id`
    // match against this entry even though the signature failed.
    expect(result.match).toBeNull();
  });
});

describe('manifest bundle metadata precedence', () => {
  it('rejects unsigned fields that contradict the attached signed proof', async () => {
    const proof = await makeProof(makeRaster());
    const bundle = JSON.stringify({
      entries: [{ proof: proof.proofUrl, sha256Hex: 'f'.repeat(64) }],
    });
    expect(() => parseManifestBundle(bundle)).toThrow(/contradicts the attached signed proof/);
  });

  it('keeps the signed artwork hash when unsigned JSON agrees', async () => {
    const proof = await makeProof(makeRaster());
    const bundle = JSON.stringify({
      entries: [{ proof: proof.proofUrl, sha256Hex: proof.sha256Hex, artworkIdHex: proof.artworkIdHex }],
    });
    const [entry] = parseManifestBundle(bundle);
    expect(entry?.sha256Hex).toBe(proof.sha256Hex);
    // Dashed and dashless spellings normalize to one identity.
    expect(entry?.artworkIdHex).toBe(proof.artworkIdHex.replace(/-/g, ''));
  });
});
