/**
 * Minimal RFC 3161 (Time-Stamp Protocol) support.
 *
 * Scope and honesty notes:
 * - We can *build* a TimeStampReq and *parse* a TimeStampResp in the browser
 *   without any dependency, so a token can be read and cross-checked offline.
 * - We cannot verify the CMS/PKCS#7 signature of the token in the browser
 *   without shipping an X.509 + CMS verifier, so `signatureVerified` is always
 *   `false` here and the UI must say so. Full chain verification is done with
 *   `openssl ts -verify` (documented in /docs).
 * - The imprint we stamp is the artwork SHA-256. No artwork, private key, file
 *   name, or metadata is ever included in the request.
 */

export const TSA_OID_SHA256 = '2.16.840.1.101.3.4.2.1';
const OID_SIGNED_DATA = '1.2.840.113549.1.7.2';
const OID_TST_INFO = '1.2.840.113549.1.9.16.1.4';

export interface DerNode {
  tag: number;
  constructed: boolean;
  /** Primitive payload (empty for constructed nodes). */
  value: Uint8Array;
  children: DerNode[];
}

export type TsaStatus = 'granted' | 'rejected' | 'waiting' | 'unknown';

export interface TsaTokenInfo {
  status: TsaStatus;
  statusCode: number | null;
  /** ISO-8601 UTC timestamp asserted by the TSA, e.g. 2026-12-12T08:44:02.000Z. */
  genTime: string | null;
  /** SHA-256 the TSA actually stamped, as lowercase hex. */
  messageImprintHex: string | null;
  /** Whether the imprint used SHA-256 (the only algorithm we request). */
  imprintAlgorithmOid: string | null;
  policyOid: string | null;
  /** True only when the reply echoed the nonce we sent (replay protection). */
  nonceMatches: boolean | null;
  /** Always false: CMS signature verification is out of scope in-browser. */
  signatureVerified: false;
  /** Whether a TSTInfo was found inside the reply (i.e. a real token exists). */
  hasToken: boolean;
}

export interface TsaVerification {
  /** Parsed token metadata, or null when the token could not be parsed. */
  info: TsaTokenInfo | null;
  /** Whether the token exists and parses as a TimeStampResp. */
  parseOk: boolean;
  /** Whether the stamped imprint equals the artwork hash we have. */
  imprintMatches: boolean;
  /** Human-readable failure reason, null when there is none. */
  error: string | null;
}

// ---------------------------------------------------------------------------
// DER parsing
// ---------------------------------------------------------------------------

// CMS SignedData nests deeply (ContentInfo > SignedData > encapContentInfo >
// explicit tag > OCTET STRING > TSTInfo), so allow a generous but bounded depth.
const MAX_DER_DEPTH = 32;

function readLength(bytes: Uint8Array, offset: number): { length: number; next: number } {
  if (offset >= bytes.length) throw new Error('DER: truncated length');
  const first = bytes[offset] ?? 0;
  if (first < 0x80) return { length: first, next: offset + 1 };
  const count = first & 0x7f;
  if (count === 0) throw new Error('DER: indefinite length is not supported');
  if (count > 4) throw new Error('DER: length too large');
  let length = 0;
  for (let i = 0; i < count; i += 1) {
    const byte = bytes[offset + 1 + i];
    if (byte === undefined) throw new Error('DER: truncated long length');
    length = length * 256 + byte;
  }
  return { length, next: offset + 1 + count };
}

function parseNode(bytes: Uint8Array, offset: number, depth: number): { node: DerNode; next: number } {
  if (depth > MAX_DER_DEPTH) throw new Error('DER: nesting too deep');
  if (offset + 2 > bytes.length) throw new Error('DER: truncated header');
  const tag = bytes[offset] ?? 0;
  const constructed = (tag & 0x20) !== 0;
  const { length, next } = readLength(bytes, offset + 1);
  const start = next;
  const end = start + length;
  if (end > bytes.length) throw new Error('DER: value exceeds buffer');

  if (!constructed) {
    return {
      node: { tag, constructed: false, value: bytes.subarray(start, end), children: [] },
      next: end,
    };
  }

  const children: DerNode[] = [];
  let cursor = start;
  while (cursor < end) {
    const parsed = parseNode(bytes, cursor, depth + 1);
    children.push(parsed.node);
    cursor = parsed.next;
  }
  if (cursor !== end) throw new Error('DER: constructed length mismatch');
  return { node: { tag, constructed: true, value: new Uint8Array(0), children }, next: end };
}

/** Parse a single DER element (and its subtree). Throws on malformed input. */
export function parseDer(bytes: Uint8Array): DerNode {
  const { node, next } = parseNode(bytes, 0, 0);
  if (next !== bytes.length) throw new Error('DER: trailing data after element');
  return node;
}

function decodeOid(value: Uint8Array): string {
  if (value.length === 0) return '';
  const parts: number[] = [];
  let acc = 0;
  for (let i = 0; i < value.length; i += 1) {
    const byte = value[i] ?? 0;
    acc = acc * 128 + (byte & 0x7f);
    if ((byte & 0x80) === 0) {
      parts.push(acc);
      acc = 0;
    }
  }
  const first = parts.shift();
  if (first === undefined) return '';
  const a = Math.min(2, Math.floor(first / 40));
  const b = first - a * 40;
  return [a, b, ...parts].join('.');
}

function decodeInteger(value: Uint8Array): number {
  let acc = 0;
  for (const byte of value) acc = acc * 256 + byte;
  return acc;
}

function decodeGeneralizedTime(value: Uint8Array): string | null {
  const text = new TextDecoder('ascii').decode(value).trim();
  // YYYYMMDDHHMMSS[.fff]Z
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\.\d+)?Z$/.exec(text);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, frac] = m;
  const ms = frac ? Math.round(Number(frac) * 1000) : 0;
  const iso = `${y}-${mo}-${d}T${h}:${mi}:${s}.${String(ms).padStart(3, '0')}Z`;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return iso;
}

function u8ToHex(bytes: Uint8Array): string {
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

// ---------------------------------------------------------------------------
// TimeStampResp parsing
// ---------------------------------------------------------------------------

const STATUS_BY_CODE: Record<number, TsaStatus> = {
  0: 'granted',
  1: 'granted', // grantedWithMods — the token is still usable
  2: 'rejected',
  3: 'waiting',
  4: 'rejected', // revocationWarning
  5: 'rejected', // revocationNotification
};

/**
 * Walk a TimeStampResp down to the encapsulated TSTInfo without assuming exact
 * field ordering beyond RFC 5652 / RFC 3161's fixed prefixes.
 */
function findTstInfo(derRoot: DerNode): DerNode | null {
  const contentInfo = derRoot.children[1];
  if (!contentInfo) return null;
  const contentType = contentInfo.children[0];
  if (!contentType || decodeOid(contentType.value) !== OID_SIGNED_DATA) return null;

  const signedDataWrapper = contentInfo.children[1];
  const signedData = signedDataWrapper?.children[0];
  if (!signedData) return null;

  const encapContentInfo = signedData.children[2];
  if (!encapContentInfo) return null;
  const eContentType = encapContentInfo.children[0];
  if (!eContentType || decodeOid(eContentType.value) !== OID_TST_INFO) return null;

  const eContentHolder = encapContentInfo.children[1];
  const octetString = eContentHolder?.children[0];
  if (!octetString || octetString.constructed) return null;

  return parseDer(octetString.value);
}

export function parseTimeStampResponse(
  tokenBytes: Uint8Array,
  expectedNonceHex?: string,
): TsaTokenInfo {
  let root: DerNode;
  try {
    root = parseDer(tokenBytes);
  } catch (error) {
    throw new Error(`TSA: malformed token (${(error as Error).message})`, { cause: error });
  }

  const statusInfo = root.children[0];
  const statusNode = statusInfo?.children[0];
  const statusCode = statusNode ? decodeInteger(statusNode.value) : null;

  const info: TsaTokenInfo = {
    status: statusCode === null ? 'unknown' : (STATUS_BY_CODE[statusCode] ?? 'unknown'),
    statusCode,
    genTime: null,
    messageImprintHex: null,
    imprintAlgorithmOid: null,
    policyOid: null,
    nonceMatches: expectedNonceHex ? false : null,
    signatureVerified: false,
    hasToken: false,
  };

  let tstInfo: DerNode | null;
  try {
    tstInfo = findTstInfo(root);
  } catch {
    return info;
  }
  if (!tstInfo) return info;
  info.hasToken = true;

  const version = tstInfo.children[0];
  if (!version) return info;

  const policyNode = tstInfo.children[1];
  if (policyNode) info.policyOid = decodeOid(policyNode.value);

  const messageImprint = tstInfo.children[2];
  if (messageImprint) {
    const algId = messageImprint.children[0];
    const algOidNode = algId?.children[0];
    if (algOidNode) info.imprintAlgorithmOid = decodeOid(algOidNode.value);
    const hashNode = messageImprint.children[1];
    if (hashNode) info.messageImprintHex = u8ToHex(hashNode.value);
  }

  const serial = tstInfo.children[3];
  const genTimeNode = tstInfo.children[4];
  if (genTimeNode && genTimeNode.tag === 0x18) {
    info.genTime = decodeGeneralizedTime(genTimeNode.value);
  }

  // Optional fields after genTime: accuracy, ordering, nonce, tsa, extensions.
  // The nonce is an INTEGER; compare its unpadded hex against what we sent.
  if (expectedNonceHex) {
    const expected = expectedNonceHex.toLowerCase();
    info.nonceMatches = tstInfo.children
      .slice(serial ? 4 : 3)
      .filter((child) => child.tag === 0x02)
      .some((child) => u8ToHex(child.value).replace(/^0+(?=[0-9a-f])/, '') === expected);
  }

  return info;
}

// ---------------------------------------------------------------------------
// TimeStampReq encoding
// ---------------------------------------------------------------------------

function encodeLength(length: number): number[] {
  if (length < 0x80) return [length];
  const bytes: number[] = [];
  let remaining = length;
  while (remaining > 0) {
    bytes.unshift(remaining & 0xff);
    remaining >>= 8;
  }
  return [0x80 | bytes.length, ...bytes];
}

function tlv(tag: number, body: number[]): number[] {
  return [tag, ...encodeLength(body.length), ...body];
}

function encodeOid(oid: string): number[] {
  const parts = oid.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.length < 2 || parts.some((p) => Number.isNaN(p) || p < 0)) {
    throw new Error(`TSA: invalid OID ${oid}`);
  }
  const body: number[] = [40 * (parts[0] ?? 0) + (parts[1] ?? 0)];
  for (const part of parts.slice(2)) {
    const stack: number[] = [part & 0x7f];
    let value = part >>> 7;
    while (value > 0) {
      stack.unshift((value & 0x7f) | 0x80);
      value >>>= 7;
    }
    body.push(...stack);
  }
  return tlv(0x06, body);
}

function encodePositiveInteger(bytes: Uint8Array): number[] {
  let start = 0;
  while (start < bytes.length - 1 && bytes[start] === 0) start += 1;
  const body = Array.from(bytes.subarray(start));
  if ((body[0] ?? 0) & 0x80) body.unshift(0);
  return tlv(0x02, body);
}

export interface TimeStampRequestOptions {
  /** SHA-256 of the artwork (32 bytes). Nothing else leaves the device. */
  hash: Uint8Array;
  /** Random 8–16 byte nonce, echoed by the TSA for replay protection. */
  nonce: Uint8Array;
  /** Ask the TSA to include its signing certificate in the token. */
  certReq?: boolean;
}

export function buildTimeStampRequest({ hash, nonce, certReq = true }: TimeStampRequestOptions): Uint8Array {
  if (hash.length !== 32) throw new Error('TSA: hash must be 32 bytes (SHA-256)');
  const messageImprint = tlv(0x30, [
    ...tlv(0x30, [...encodeOid(TSA_OID_SHA256), 0x05, 0x00]),
    ...tlv(0x04, Array.from(hash)),
  ]);
  const body: number[] = [
    0x02,
    0x01,
    0x01, // version 1
    ...messageImprint,
    ...encodePositiveInteger(nonce),
  ];
  if (certReq) body.push(0x01, 0x01, 0xff); // BOOLEAN TRUE
  return new Uint8Array(tlv(0x30, body));
}

// ---------------------------------------------------------------------------
// Verification helper
// ---------------------------------------------------------------------------

export function verifyTsaToken(params: {
  tokenBytes: Uint8Array;
  artworkSha256Hex: string;
  expectedNonceHex?: string;
}): TsaVerification {
  let info: TsaTokenInfo;
  try {
    info = parseTimeStampResponse(params.tokenBytes, params.expectedNonceHex);
  } catch (error) {
    return {
      info: null,
      parseOk: false,
      imprintMatches: false,
      error: (error as Error).message,
    };
  }

  const expected = params.artworkSha256Hex.toLowerCase();
  const imprintMatches = info.messageImprintHex === expected;

  let error: string | null = null;
  if (!info.hasToken) error = 'Not a timestamp token: no TSTInfo found';
  else if (info.status !== 'granted') error = `TSA status: ${info.status}`;
  else if (!info.messageImprintHex) error = 'TSA token has no message imprint';
  else if (!imprintMatches) error = 'TSA token stamps a different hash';
  else if (!info.genTime) error = 'TSA token has no readable timestamp';

  return { info, parseOk: info.hasToken, imprintMatches, error };
}

/** Random nonce for replay protection. */
export function createTsaNonce(): Uint8Array {
  const nonce = new Uint8Array(8);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(nonce);
  } else {
    for (let i = 0; i < nonce.length; i += 1) nonce[i] = Math.floor(Math.random() * 256);
  }
  return nonce;
}

export function tsaNonceToHex(nonce: Uint8Array): string {
  return u8ToHex(nonce);
}

export { u8ToHex as bytesToHexLower };
