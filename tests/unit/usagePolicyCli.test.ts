import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  derivePublicKeyFromSeed,
  hexToBytes,
  signWithSeed,
} from '../../src/core/crypto';
import { bytesToHex } from '../../src/core/crypto/sha256';
import {
  buildSigningMessage,
  createPortableProofBundle,
  encodeSignedProofEnvelope,
  encodeUnsignedPayload,
  generateArtworkId,
} from '../../src/core/manifest';
import { PROTOCOL_VERSION_COMPACT } from '../../src/core/manifest/types';
import { createUsagePolicy } from '../../src/core/policies/usagePolicy';

const seed = hexToBytes('9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60');
const publicKey = derivePublicKeyFromSeed(seed);

function buildBundleFile(withPolicy: boolean): { dir: string; bundlePath: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chm-policy-cli-'));
  const payload = encodeUnsignedPayload({
    version: PROTOCOL_VERSION_COMPACT,
    artworkId: generateArtworkId(),
    publicKey,
    sha256: new Uint8Array(32).fill(0x5a),
    region: [0, 0, 300, 300],
    issuedAt: 1_800_000_000,
    license: {
      licenseId: 'ARR',
      commercialUse: 'disallow',
      redistribution: 'disallow',
      aiTraining: 'disallow',
    },
    authorName: 'CLI Artist',
    usagePolicy: withPolicy
      ? createUsagePolicy({
          searchIndexing: 'allowed',
          aiTraining: 'prohibited',
          generativeAiTraining: 'prohibited',
        })
      : undefined,
  });
  const signature = signWithSeed(seed, buildSigningMessage(payload, PROTOCOL_VERSION_COMPACT));
  const proof = encodeSignedProofEnvelope(payload, signature, PROTOCOL_VERSION_COMPACT);
  const bundle = createPortableProofBundle({
    protocolVersion: 3,
    artworkId: bytesToHex(new Uint8Array(16).fill(7)),
    publicKeyFingerprint: bytesToHex(publicKey).slice(0, 16),
    proofBytes: proof,
  });
  const bundlePath = path.join(dir, 'proof.chproof.json');
  fs.writeFileSync(bundlePath, JSON.stringify(bundle), 'utf8');
  return { dir, bundlePath };
}

describe('independent CLI usage-policy parity', () => {
  it('Node CLI decodes the signed usage policy', () => {
    const { dir, bundlePath } = buildBundleFile(true);
    try {
      const out = execFileSync('node', ['tools/chm-verify.mjs', '--proof', bundlePath, '--json'], {
        encoding: 'utf8',
        cwd: process.cwd(),
      });
      const summary = JSON.parse(out).summary ?? JSON.parse(out);
      expect(summary.usagePolicy?.searchIndexing).toBe('allowed');
      expect(summary.usagePolicy?.aiTraining).toBe('prohibited');
      expect(summary.usagePolicy?.generativeAiTraining).toBe('prohibited');
      expect(summary.signatureValid).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('Node CLI omits usagePolicy for policy-free proofs', () => {
    const { dir, bundlePath } = buildBundleFile(false);
    try {
      const out = execFileSync('node', ['tools/chm-verify.mjs', '--proof', bundlePath, '--json'], {
        encoding: 'utf8',
        cwd: process.cwd(),
      });
      const summary = JSON.parse(out).summary ?? JSON.parse(out);
      expect(summary.usagePolicy).toBeNull();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  const goAvailable = (() => {
    try {
      execFileSync('go', ['version'], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  })();

  it.skipIf(!goAvailable)('Go CLI decodes the same signed usage policy', () => {
    const { dir, bundlePath } = buildBundleFile(true);
    try {
      const out = execFileSync('go', ['run', '.', '--proof', bundlePath, '--json'], {
        encoding: 'utf8',
        cwd: path.join(process.cwd(), 'tools/chm-verify'),
      });
      const summary = JSON.parse(out);
      expect(summary.usagePolicy?.searchIndexing).toBe('allowed');
      expect(summary.usagePolicy?.aiTraining).toBe('prohibited');
      expect(summary.usagePolicy?.automatedBulkCollection).toBe('unspecified');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
