import { base64UrlDecode, base64UrlEncode, sha256Hex } from '../crypto/sha256';
import { MAX_PROOF_BYTES } from '../manifest/types';

export const ONLINE_PROOF_BASE = 'https://www.certified-handmade.com/p/';
export const ONLINE_PROOF_PREVIEW = `${ONLINE_PROOF_BASE}#2${'1'.repeat(39)}`;
const utf8 = new TextEncoder();
const aad = (key: Uint8Array) => utf8.encode(`CHM-ONLINE-PROOF-v${key.length === 16 ? 2 : 1}`);

function encodeSeed(seed: Uint8Array): string {
  let value = 0n;
  for (const byte of seed) value = (value << 8n) | BigInt(byte);
  return value.toString().padStart(39, '0');
}

async function importProofCipher(key: Uint8Array, usage: 'encrypt' | 'decrypt') {
  if (key.length === 32) {
    return crypto.subtle.importKey('raw', Uint8Array.from(key), 'AES-GCM', false, [usage]);
  }
  const seed = await crypto.subtle.importKey('raw', Uint8Array.from(key), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: utf8.encode('CHM-ONLINE-PROOF-AES-v2') },
    seed, { name: 'AES-GCM', length: 256 }, false, [usage],
  );
}
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
export const MAX_ONLINE_CONTENT_CHARS = Math.ceil((MAX_PROOF_BYTES + NONCE_BYTES + TAG_BYTES) * 4 / 3);

export function parseOnlineProofUrl(input: string): Uint8Array | null {
  if (input.length > 256) return null;
  try {
    const url = new URL(input.trim());
    if (`${url.origin}${url.pathname}` !== ONLINE_PROOF_BASE || url.search || url.username || url.password) return null;
    const compact = /^#2([0-9]{39})$/.exec(url.hash);
    if (compact) {
      let value = BigInt(compact[1]);
      if (value >= 1n << 128n) return null;
      const seed = new Uint8Array(16);
      for (let i = seed.length - 1; i >= 0; i--) {
        seed[i] = Number(value & 255n);
        value >>= 8n;
      }
      return seed;
    }
    const match = /^#1([A-Za-z0-9_-]{43})$/.exec(url.hash);
    if (!match) return null;
    const key = base64UrlDecode(match[1]);
    return key.length === 32 && base64UrlEncode(key) === match[1] ? key : null;
  } catch {
    return null;
  }
}

export function onlineProofLookup(key: Uint8Array): Promise<string> {
  return sha256Hex(new TextEncoder().encode(`CHM-ONLINE-LOOKUP-v${key.length === 16 ? 2 : 1}:${base64UrlEncode(key)}`));
}

/**
 * Builds the canonical `/p/#...` verification URL for an existing key.
 * Reused by Hydra Shield so a recovered watermark points at the exact same
 * online-proof lookup rather than introducing a competing proof format.
 */
export function buildOnlineProofUrlFromKey(key: Uint8Array): string {
  if (key.length === 16) {
    return `${ONLINE_PROOF_BASE}#2${encodeSeed(key)}`;
  }
  if (key.length === 32) {
    return `${ONLINE_PROOF_BASE}#1${base64UrlEncode(key)}`;
  }
  throw new Error('Online proof key must be 16 or 32 bytes');
}

/**
 * Seals a proof with a caller-supplied key. Hydra Shield generates the key
 * before hashing, embeds it in the image, and then passes the same key here so
 * the watermark can reconstruct the existing lookup without a circular
 * hash -> URL -> watermark dependency.
 */
export async function sealOnlineProofWithKey(
  proof: Uint8Array,
  key: Uint8Array,
): Promise<{ url: string; lookup: string; content: string }> {
  if (!proof.length || proof.length > MAX_PROOF_BYTES) throw new Error('Invalid proof size');
  if (key.length !== 16 && key.length !== 32) throw new Error('Online proof key must be 16 or 32 bytes');
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const cipherKey = await importProofCipher(key, 'encrypt');
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: aad(key) }, cipherKey, Uint8Array.from(proof),
  ));
  const envelope = new Uint8Array(nonce.length + ciphertext.length);
  envelope.set(nonce);
  envelope.set(ciphertext, nonce.length);
  return {
    url: buildOnlineProofUrlFromKey(key),
    lookup: await onlineProofLookup(key),
    content: base64UrlEncode(envelope),
  };
}

export async function sealOnlineProof(proof: Uint8Array): Promise<{ url: string; lookup: string; content: string }> {
  const key = crypto.getRandomValues(new Uint8Array(16));
  try {
    return await sealOnlineProofWithKey(proof, key);
  } finally {
    key.fill(0);
  }
}

export async function openOnlineProof(content: string, key: Uint8Array): Promise<Uint8Array> {
  if ((key.length !== 32 && key.length !== 16) || content.length > MAX_ONLINE_CONTENT_CHARS || !/^[A-Za-z0-9_-]+$/.test(content)) throw new Error('Invalid encrypted proof');
  const envelope = Uint8Array.from(base64UrlDecode(content));
  if (envelope.length <= NONCE_BYTES + TAG_BYTES || envelope.length > MAX_PROOF_BYTES + NONCE_BYTES + TAG_BYTES) throw new Error('Invalid encrypted proof');
  const cipherKey = await importProofCipher(key, 'decrypt');
  return new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: envelope.subarray(0, NONCE_BYTES), additionalData: aad(key) }, cipherKey, envelope.subarray(NONCE_BYTES),
  ));
}
