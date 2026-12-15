import { encode, rfc8949EncodeOptions } from 'cborg';
import { verifyEd25519Signature } from '../crypto/ed25519';
import { base64UrlDecode, sha256Hex } from '../crypto/sha256';
import { buildSigningMessage, decodeSignedProofEnvelope } from '../manifest/cborCodec';
import { MAX_PROOF_BYTES } from '../manifest/types';

const WORK_DOMAIN = new TextEncoder().encode('CHM-WORK-ID-v1\0');
const MAX_TOKEN_CHARS = Math.ceil((MAX_PROOF_BYTES * 4) / 3);

export type CheckedProof = {
  workKey: string;
  proofDigest: string;
  token: string;
  title: string;
  author: string;
};

/** Verifies only the signed manifest, not the artwork or the signer's identity. */
export async function checkProof(token: string): Promise<CheckedProof> {
  if (typeof token !== 'string' || token.length > MAX_TOKEN_CHARS) {
    throw new Error('Invalid proof token type or length');
  }
  const bytes = base64UrlDecode(token);
  const { manifest, payloadBytes, signature, version } = decodeSignedProofEnvelope(bytes, { rejectTrailingBytes: true });
  const message = buildSigningMessage(payloadBytes, version);
  if (!(await verifyEd25519Signature(manifest.publicKey, message, signature))) {
    throw new Error('Ed25519 signature verification failed');
  }

  const identity = encode([manifest.publicKey, manifest.artworkId], rfc8949EncodeOptions);
  return {
    workKey: await sha256Hex(new Uint8Array([...WORK_DOMAIN, ...identity])),
    proofDigest: await sha256Hex(bytes),
    token,
    title: manifest.artworkTitle ?? '',
    author: manifest.authorName ?? '',
  };
}
