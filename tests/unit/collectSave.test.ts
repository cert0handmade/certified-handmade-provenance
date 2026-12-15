// @vitest-environment node
import { createCipheriv, pbkdf2Sync } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import vectors from '../../docs/collect/chmsave-vectors.json';
import { decodeFile, MAX_FILE_BYTES } from '../../src/core/collect/format';
import { decryptSave, encryptSave } from '../../src/core/collect/save';

const { passphrase, saveBase64 } = vectors[0];
const sample = Buffer.from(saveBase64, 'base64');
const end = 12 + sample.readUInt32BE(8);
const header = sample.toString('utf8', 12, end);

it.each(vectors.map((vector, i) => [i, vector] as const))('reads Python vector #%i with its original AAD', async (count, vector) => {
  const restored = await decryptSave(new Blob([Buffer.from(vector.saveBase64, 'base64')]), passphrase);
  expect(await restored.text()).toBe(vector.plaintext);
  expect(decodeFile(await restored.text()).items).toHaveLength(count);
});

it('uses fresh salt and IV for each save and round trips UTF-8', async () => {
  const plain = vectors[1].plaintext;
  const a = await encryptSave(plain, passphrase);
  const b = await encryptSave(plain, passphrase);
  async function inspect(file: Blob) {
    const bytes = Buffer.from(await file.arrayBuffer());
    expect(bytes.toString('ascii', 0, 8)).toBe('CHMSAVE1');
    expect(bytes.includes('example.org')).toBe(false);
    return JSON.parse(bytes.toString('utf8', 12, 12 + bytes.readUInt32BE(8)));
  }
  const first = await inspect(a);
  const second = await inspect(b);
  expect(first.iterations).toBe(600000);
  expect(first.salt).not.toBe(second.salt);
  expect(first.iv).not.toBe(second.iv);
  expect(await (await decryptSave(a, passphrase)).text()).toBe(plain);
});

function withHeader(text: string) {
  const prefix = Buffer.from(sample.subarray(0, 12));
  prefix.writeUInt32BE(Buffer.byteLength(text), 8);
  return new Blob([prefix, text, sample.subarray(end)]);
}

it('authenticates whitespace, ciphertext and tag; never trims or normalizes passwords', async () => {
  for (const password of [passphrase.trim(), passphrase.normalize()]) {
    await expect(decryptSave(new Blob([sample]), password)).rejects.toThrow('authentication');
  }
  for (const offset of [end, sample.length - 1]) {
    const copy = Buffer.from(sample);
    copy[offset] ^= 1;
    await expect(decryptSave(new Blob([copy]), passphrase)).rejects.toThrow('authentication');
  }
  await expect(decryptSave(withHeader(header.replace(' ', '\t')), passphrase)).rejects.toThrow('authentication');
  await expect(decryptSave(new Blob([sample.subarray(0, -1)]), passphrase)).rejects.toThrow('authentication');
});

it('rejects unsupported or malformed parameters before authentication', async () => {
  for (const h of [header.replace('600000', '599999'), header.replace('600000', '2000001'),
    header.replace('600000', '600000.1'), header.replace('SHA256', 'SHA512'), header.replace('AES', 'BAD'),
    header.replace('gzip', 'zip'), header.replace('AAEC', 'A+EC'), header.replace('EBES', 'E'),
    header.replace('{', '{"v":1,'), header.replace('{', '{"x":1,'), '{', ' '.repeat(4097)]) {
    await expect(decryptSave(withHeader(h), passphrase)).rejects.toThrow('header');
  }
  await expect(decryptSave(withHeader(header.replace('"v": 1', '"v": 2')), passphrase)).rejects.toThrow('version');
  await expect(decryptSave(new Blob([sample.subarray(0, end + 12)]), passphrase)).rejects.toThrow('truncated');
  await expect(decryptSave(new Blob(['INVALID DATA']), passphrase)).rejects.toThrow('format');
});

it('rejects oversized input before reading it, and refuses unrestorable exports', async () => {
  class HugeFile extends Blob { get size() { return 65 * 1024 ** 2; } }
  await expect(decryptSave(new HugeFile(), passphrase)).rejects.toThrow('size');
  await expect(encryptSave('あ'.repeat(Math.ceil(MAX_FILE_BYTES / 3)), passphrase)).rejects.toThrow('size');
  await expect(encryptSave('{}', '')).rejects.toThrow('passphrase');
});

it('round trips a large multibyte payload at the exact byte limit', async () => {
  const text = '"' + '星'.repeat((MAX_FILE_BYTES - 2) / 3) + '"';
  const result = await decryptSave(await encryptSave(text, passphrase), passphrase);
  expect(result.size).toBe(MAX_FILE_BYTES);
  expect(await result.text()).toBe(text);
});

it('stops even authenticated gzip expansion at the existing Collect limit', async () => {
  const { salt, iv } = JSON.parse(header);
  const key = pbkdf2Sync(passphrase, Buffer.from(salt, 'base64url'), 600000, 32, 'sha256');
  const cipher = createCipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
  const aad = sample.subarray(0, end);
  cipher.setAAD(aad);
  const encrypted = cipher.update(gzipSync(Buffer.alloc(MAX_FILE_BYTES + 1)));
  const bomb = new Blob([aad, encrypted, cipher.final(), cipher.getAuthTag()]);
  await expect(decryptSave(bomb, passphrase)).rejects.toThrow('size');
});
