import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildTimeStampRequest,
  parseTimeStampResponse,
  parseDer,
  verifyTsaToken,
  createTsaNonce,
  tsaNonceToHex,
} from '../../src/core/tsa/rfc3161';

const fixture = (name: string) =>
  new Uint8Array(readFileSync(resolve(__dirname, '../fixtures/tsa', name)));

// SHA-256("abc") — the imprint the fixture tokens were granted for.
const ABC_SHA256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

describe('RFC 3161 free-TSA client', () => {
  it('builds a DER TimeStampReq with SHA-256 imprint, nonce and certReq', () => {
    const hash = Uint8Array.from(Buffer.from(ABC_SHA256, 'hex'));
    const nonce = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
    const req = buildTimeStampRequest({ hash, nonce });

    const root = parseDer(req);
    expect(root.tag).toBe(0x30);
    // version
    expect(root.children[0]?.tag).toBe(0x02);
    expect(root.children[0]?.value[0]).toBe(1);
    // messageImprint -> algorithm OID must be SHA-256, digest must match
    const imprint = root.children[1];
    expect(imprint?.tag).toBe(0x30);
    const digest = imprint?.children[1]?.value ?? new Uint8Array();
    expect(Buffer.from(digest).toString('hex')).toBe(ABC_SHA256);
    // nonce echoed as INTEGER, certReq as BOOLEAN TRUE
    const tail = root.children.slice(2).map((c) => c.tag);
    expect(tail).toContain(0x02);
    expect(tail).toContain(0x01);
  });

  it('parses a real Sectigo grant token (status, genTime, imprint, policy)', () => {
    const info = parseTimeStampResponse(fixture('sectigo-sha256.tsr'));
    expect(info.status).toBe('granted');
    expect(info.statusCode).toBe(0);
    expect(info.messageImprintHex).toBe(ABC_SHA256);
    expect(info.imprintAlgorithmOid).toBe('2.16.840.1.101.3.4.2.1');
    expect(info.policyOid).toBe('1.3.6.1.4.1.6449.2.1.1');
    // Fixture was granted 2026-12-12 08:44:02 GMT
    expect(info.genTime).toBe('2026-12-12T08:44:02.000Z');
    // We never claim CMS signature verification in-browser.
    expect(info.signatureVerified).toBe(false);
  });

  it('parses a real Open TSA grant token for the same imprint', () => {
    const info = parseTimeStampResponse(fixture('open-tsa-sha256.tsr'));
    expect(info.status).toBe('granted');
    expect(info.messageImprintHex).toBe(ABC_SHA256);
    expect(info.policyOid).toBe('1.3.6.1.4.1.59085.1.1');
    expect(info.genTime).not.toBeNull();
  });

  it('accepts a token whose imprint matches and rejects a different hash', () => {
    const good = verifyTsaToken({
      tokenBytes: fixture('sectigo-sha256.tsr'),
      artworkSha256Hex: ABC_SHA256,
    });
    expect(good.parseOk).toBe(true);
    expect(good.imprintMatches).toBe(true);
    expect(good.error).toBeNull();
    expect(good.info?.genTime).toBe('2026-12-12T08:44:02.000Z');

    const bad = verifyTsaToken({
      tokenBytes: fixture('sectigo-sha256.tsr'),
      artworkSha256Hex: 'f'.repeat(64),
    });
    expect(bad.imprintMatches).toBe(false);
    expect(bad.error).toMatch(/different hash/i);
  });

  it('fails closed on tokens that carry no TSTInfo', () => {
    // A syntactically valid SEQUENCE wrapping INTEGER 0: not a TimeStampResp.
    const result = verifyTsaToken({
      tokenBytes: new Uint8Array([0x30, 0x03, 0x02, 0x01, 0x00]),
      artworkSha256Hex: ABC_SHA256,
    });
    expect(result.parseOk).toBe(false);
    expect(result.info?.hasToken).toBe(false);
    expect(result.imprintMatches).toBe(false);
    expect(result.error).toMatch(/no TSTInfo/i);
  });

  it('fails closed on structurally broken DER instead of throwing', () => {
    const result = verifyTsaToken({
      tokenBytes: new Uint8Array([0x30, 0x82, 0xff, 0xff, 0x00]),
      artworkSha256Hex: ABC_SHA256,
    });
    expect(result.parseOk).toBe(false);
    expect(result.info).toBeNull();
    expect(result.error).toMatch(/malformed/i);
  });

  it('detects a nonce mismatch (replay protection)', () => {
    const nonce = Uint8Array.from([9, 9, 9, 9, 9, 9, 9, 9]);
    const info = parseTimeStampResponse(fixture('sectigo-sha256.tsr'), tsaNonceToHex(nonce));
    // The fixture was requested without this nonce, so it must not match.
    expect(info.nonceMatches).toBe(false);
  });

  it('creates unpredictable 8-byte nonces', () => {
    const a = createTsaNonce();
    const b = createTsaNonce();
    expect(a).toHaveLength(8);
    expect(tsaNonceToHex(a)).not.toBe(tsaNonceToHex(b));
  });
});
