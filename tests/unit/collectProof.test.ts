import { createHash } from 'node:crypto';
import { decode, encode } from 'cborg';
import { describe, expect, it } from 'vitest';
import { checkProof } from '../../src/core/collect/proof';
import { derivePublicKeyFromSeed, signWithSeed } from '../../src/core/crypto/ed25519';
import { base64UrlEncode, hexToBytes } from '../../src/core/crypto/sha256';
import {
  buildSigningMessage,
  decodeSignedProofEnvelope,
  encodeSignedProofEnvelope,
  encodeUnsignedPayload,
} from '../../src/core/manifest/cborCodec';

// RFC 8032 test vector 1. Work ID input after the domain: 82 5820 <pk> 50 <id>.
const seed = hexToBytes('9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60');
const workKey = '087d54a8a79fbd8c66bc13badfd5f7987da7143e5db17e9f6bb888f562f7a4b9';

function signedProof(version: 1 | 2 | 3, signer = seed, title?: string) {
  const payload = encodeUnsignedPayload({
    version,
    artworkId: hexToBytes('000102030405060708090a0b0c0d0e0f'),
    publicKey: derivePublicKeyFromSeed(signer),
    sha256: new Uint8Array(32),
    region: [0, 0, 800, 600],
    qrMask: version === 2 ? [580, 380, 180, 180] : undefined,
    issuedAt: 1795352786,
    license: {
      licenseId: 'ARR',
      commercialUse: 'disallow',
      redistribution: 'disallow',
      aiTraining: 'disallow',
    },
    authorName: title ? 'Alice' : undefined,
    artworkTitle: title,
  });
  const signature = signWithSeed(signer, buildSigningMessage(payload, version));
  return encodeSignedProofEnvelope(payload, signature, version);
}

describe('Collect checkProof', () => {
  it.each([1, 2, 3] as const)('identifies the same work and hashes the original v%i envelope', async (version) => {
    const proof = signedProof(version, seed, '月');
    const token = base64UrlEncode(proof);
    await expect(checkProof(token)).resolves.toEqual({
      workKey,
      proofDigest: createHash('sha256').update(proof).digest('hex'),
      token,
      title: '月',
      author: 'Alice',
    });
  });

  it('keeps revisions together but separates different signers of the same artwork ID', async () => {
    const first = await checkProof(base64UrlEncode(signedProof(1)));
    const revised = await checkProof(base64UrlEncode(signedProof(1, seed, 'Revision')));
    const other = await checkProof(base64UrlEncode(signedProof(1, new Uint8Array(32))));
    expect(first).toMatchObject({ title: '', author: '', workKey: revised.workKey });
    expect(first.proofDigest).not.toBe(revised.proofDigest);
    expect(first.workKey).not.toBe(other.workKey);
  });

  it.each([1, 2, 3] as const)('rejects a tampered v%i signature', async (version) => {
    const proof = signedProof(version);
    proof[proof.length - 1] ^= 1;
    await expect(checkProof(base64UrlEncode(proof))).rejects.toThrow(/signature/i);
  });

  it('does not retain unsigned trailing transport data even when legacy verification can read the proof', async () => {
    const [version, flag, compressed, sig] = decode(signedProof(3, seed, 'Sunrise'));
    expect(flag).toBe(1);
    const extra = encode([version, flag, new Uint8Array([...compressed, 1, 2]), sig]);
    expect(decodeSignedProofEnvelope(extra).version).toBe(3);
    await expect(checkProof(base64UrlEncode(extra))).rejects.toThrow(/trailing/i);
  });

  it('rejects an oversized token before base64url decoding', async () => {
    await expect(checkProof('!'.repeat(2732))).rejects.toThrow(/length/i);
  });

  it('accepts only raw canonical base64url, not URLs, padding, or whitespace', async () => {
    const token = base64UrlEncode(signedProof(1));
    for (const input of ['', `#proof=${token}`, `${token}=`, ` ${token}`, `${token}\n`]) {
      await expect(checkProof(input)).rejects.toThrow();
    }
  });

  it('rejects unsupported versions and noncanonical envelopes with intact signatures', async () => {
    const proof = signedProof(1);
    const noncanonical = new Uint8Array([0x98, 3, ...proof.subarray(1)]);
    await expect(checkProof(base64UrlEncode(noncanonical))).rejects.toThrow();
    proof[1] = 4;
    await expect(checkProof(base64UrlEncode(proof))).rejects.toThrow(/unsupported/i);
  });
});
