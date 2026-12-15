import { MAX_FILE_BYTES } from './format';

const MAGIC = 'CHMSAVE1';
const PREFIX = 12;
const HEADER_LIMIT = 4096;
const CIPHER_LIMIT = 64 * 1024 ** 2;
const ITERATIONS = 600_000;
const utf8 = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;

function base64url(bytes: Bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function decode(value: unknown, length: number) {
  if (typeof value !== 'string' || !/^[\w-]+$/.test(value) || value.length !== Math.ceil(length * 4 / 3)) {
    throw new Error('header');
  }
  const raw = atob(value.replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
  if (base64url(bytes) !== value) throw new Error('header');
  return bytes;
}

function parseHeader(bytes: Bytes) {
  let text: string;
  let h: Record<string, unknown>;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    h = JSON.parse(text);
  } catch { throw new Error('header'); }
  if (!h || typeof h !== 'object' || Array.isArray(h)) throw new Error('header');
  if (h.v !== 1) throw new Error('version');
  // None of the seven allowed values contains a colon. Count separators too:
  // JSON.parse alone silently accepts duplicate property names.
  const { iterations } = h;
  if (Object.keys(h).length !== 7 || text.split(':').length !== 8 ||
      h.kdf !== 'PBKDF2-SHA256' || h.cipher !== 'AES-256-GCM' || h.compression !== 'gzip' ||
      typeof iterations !== 'number' || !Number.isInteger(iterations) || iterations < ITERATIONS || iterations > 2_000_000) {
    throw new Error('header');
  }
  return { salt: decode(h.salt, 16), iv: decode(h.iv, 12), iterations };
}

async function derive(passphrase: string, salt: Bytes, iterations: number, usage: 'encrypt' | 'decrypt') {
  if (!passphrase) throw new Error('passphrase');
  const bytes = utf8.encode(passphrase);
  try {
    const material = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
      material, { name: 'AES-GCM', length: 256 }, false, [usage]);
  } finally { bytes.fill(0); }
}

export async function encryptSave(json: string, passphrase: string): Promise<Blob> {
  const payload = new Blob([json]);
  if (payload.size > MAX_FILE_BYTES) throw new Error('size');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const header = utf8.encode(JSON.stringify({
    v: 1, kdf: 'PBKDF2-SHA256', iterations: ITERATIONS, salt: base64url(salt),
    cipher: 'AES-256-GCM', iv: base64url(iv), compression: 'gzip',
  }));
  const aad = new Uint8Array(PREFIX + header.length);
  aad.set(utf8.encode(MAGIC));
  new DataView(aad.buffer).setUint32(8, header.length);
  aad.set(header, PREFIX);
  const key = await derive(passphrase, salt, ITERATIONS, 'encrypt');
  const gzip = payload.stream().pipeThrough(new CompressionStream('gzip'));
  const compressed = await new Response(gzip).arrayBuffer();
  if (compressed.byteLength + 16 > CIPHER_LIMIT) throw new Error('size');
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, key, compressed);
  return new Blob([aad, ciphertext], { type: 'application/octet-stream' });
}

async function decompress(compressed: ArrayBuffer) {
  // Bound each input chunk as well: a single transform can enqueue many
  // output chunks before its consumer gets a chance to cancel.
  let offset = 0;
  const stream = new ReadableStream({
    pull(controller) {
      if (offset >= compressed.byteLength) return controller.close();
      controller.enqueue(new Uint8Array(compressed.slice(offset, offset + 4096)));
      offset += 4096;
    },
  });
  const reader = stream.pipeThrough(new DecompressionStream('gzip')).getReader();
  const chunks: BlobPart[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_FILE_BYTES) {
      await reader.cancel();
      throw new Error('size');
    }
    chunks.push(value);
  }
  return new File(chunks, 'collection.chmcollect.json', { type: 'application/json' });
}

/** Authentication is not schema validation. Pass the returned file to previewImport before committing. */
export async function decryptSave(file: Blob, passphrase: string): Promise<File> {
  if (file.size > PREFIX + HEADER_LIMIT + CIPHER_LIMIT) throw new Error('size');
  if (file.size < PREFIX) throw new Error('truncated');
  const prefix = await file.slice(0, PREFIX).arrayBuffer();
  const magic = new TextDecoder().decode(new Uint8Array(prefix, 0, 8));
  if (magic !== MAGIC) throw new Error(magic.startsWith('CHMSAVE') ? 'version' : 'format');
  const length = new DataView(prefix).getUint32(8);
  if (!length || length > HEADER_LIMIT) throw new Error('header');
  const end = PREFIX + length;
  if (file.size <= end + 16) throw new Error('truncated');
  if (file.size - end > CIPHER_LIMIT) throw new Error('size');
  const aad = await file.slice(0, end).arrayBuffer();
  const { salt, iv, iterations } = parseHeader(new Uint8Array(aad, PREFIX));
  const key = await derive(passphrase, salt, iterations, 'decrypt');
  const ciphertext = await file.slice(end).arrayBuffer();
  let compressed: ArrayBuffer;
  try {
    compressed = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, key, ciphertext);
  } catch { throw new Error('authentication'); }
  return decompress(compressed);
}
