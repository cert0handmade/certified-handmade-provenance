/**
 * Hydra Shield recovery payload.
 *
 * The payload is intentionally tiny and *content independent*: it carries only
 * the random 16-byte key that already identifies an encrypted `/p/#...` online
 * proof. It never contains the canonical artwork hash, the Ed25519 signature,
 * the proof bytes or the final proof URL, so watermarking pixels cannot create
 * a circular hash/sign dependency.
 *
 * Layout (24 bytes):
 *   0..1   magic "HY" (0x48 0x59)
 *   2      payload version (1)
 *   3      flags (bit 0 = 16-byte key; reserved, must be 0)
 *   4..19  recovery key (16 bytes)
 *   20..23 CRC-32 (big endian) over bytes 0..19
 */

export const HYDRA_SHIELD_MAGIC = 0x4859;
export const HYDRA_SHIELD_VERSION = 1;
export const HYDRA_SHIELD_KEY_BYTES = 16;
export const HYDRA_SHIELD_PAYLOAD_BYTES = 24;

const FLAG_KEY_16 = 0x00;
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) === 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export interface HydraShieldPayload {
  version: number;
  key: Uint8Array;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function encodeHydraShieldPayload(key: Uint8Array): Uint8Array {
  if (key.length !== HYDRA_SHIELD_KEY_BYTES) {
    throw new Error('Hydra Shield recovery key must be exactly 16 bytes');
  }
  const payload = new Uint8Array(HYDRA_SHIELD_PAYLOAD_BYTES);
  payload[0] = (HYDRA_SHIELD_MAGIC >>> 8) & 0xff;
  payload[1] = HYDRA_SHIELD_MAGIC & 0xff;
  payload[2] = HYDRA_SHIELD_VERSION;
  payload[3] = FLAG_KEY_16;
  payload.set(key, 4);
  const crc = crc32(payload.subarray(0, 20));
  payload[20] = (crc >>> 24) & 0xff;
  payload[21] = (crc >>> 16) & 0xff;
  payload[22] = (crc >>> 8) & 0xff;
  payload[23] = crc & 0xff;
  return payload;
}

export function decodeHydraShieldPayload(bytes: Uint8Array): HydraShieldPayload | null {
  if (bytes.length !== HYDRA_SHIELD_PAYLOAD_BYTES) return null;
  if (bytes[0] !== ((HYDRA_SHIELD_MAGIC >>> 8) & 0xff) || bytes[1] !== (HYDRA_SHIELD_MAGIC & 0xff)) {
    return null;
  }
  if (bytes[2] !== HYDRA_SHIELD_VERSION || bytes[3] !== FLAG_KEY_16) return null;
  const expected =
    ((bytes[20]! << 24) | (bytes[21]! << 16) | (bytes[22]! << 8) | bytes[23]!) >>> 0;
  if (crc32(bytes.subarray(0, 20)) !== expected) return null;
  return { version: bytes[2]!, key: bytes.slice(4, 20) };
}

export function generateHydraShieldKey(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(HYDRA_SHIELD_KEY_BYTES));
}
