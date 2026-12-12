import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sha256Sync, bytesToHex } from '../../src/core/crypto/sha256';
import {
  buildTsaAttestation,
  buildTsaAttestationTags,
  checkTsaAttestation,
  parseTsaAttestation,
  TSA_ATTESTATION_KIND,
  TSA_ATTESTATION_TOPIC,
} from '../../src/core/tsa/attestation';
import { parseTimeStampResponse } from '../../src/core/tsa/rfc3161';

const token = new Uint8Array(readFileSync(resolve(__dirname, '../fixtures/tsa/sectigo-sha256.tsr')));
const info = parseTimeStampResponse(token);
const ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

describe('TSA Nostr attestation', () => {
  it('binds the artwork hash, token digest, TSA time and host', () => {
    const attestation = buildTsaAttestation({
      artworkSha256Hex: ABC,
      tokenBytes: token,
      info,
      endpoint: 'https://www.certified-handmade.com/api/tsa',
    });

    expect(attestation.hash).toBe(ABC);
    expect(attestation.genTime).toBe('2026-12-12T08:44:02.000Z');
    expect(attestation.tokenSha256).toBe(bytesToHex(sha256Sync(token)));
    expect(attestation.tsaHost).toBe('www.certified-handmade.com');
    expect(attestation.policyOid).toBe('1.3.6.1.4.1.6449.2.1.1');
  });

  it('refuses to attest a token for a different hash', () => {
    expect(() =>
      buildTsaAttestation({
        artworkSha256Hex: 'f'.repeat(64),
        tokenBytes: token,
        info,
        endpoint: 'https://tsa.example',
      }),
    ).toThrow(/imprint/i);
  });

  it('emits NIP-78 addressable tags that a verifier can query by hash', () => {
    const attestation = buildTsaAttestation({
      artworkSha256Hex: ABC,
      tokenBytes: token,
      info,
      endpoint: 'https://tsa.example',
    });
    const tags = buildTsaAttestationTags(attestation);
    expect(TSA_ATTESTATION_KIND).toBe(30078);
    expect(tags).toContainEqual(['d', `chm-tsa:${ABC}`]);
    expect(tags).toContainEqual(['t', TSA_ATTESTATION_TOPIC]);
    expect(tags).toContainEqual(['x', ABC]);
    expect(tags).toContainEqual(['tsa-time', '2026-12-12T08:44:02.000Z']);
    expect(tags).toContainEqual(['tsa-token-sha256', attestation.tokenSha256]);
  });

  it('verifies against the same artwork and the same .tsr', () => {
    const attestation = buildTsaAttestation({
      artworkSha256Hex: ABC,
      tokenBytes: token,
      info,
      endpoint: 'https://tsa.example',
    });
    expect(checkTsaAttestation({ attestation, artworkSha256Hex: ABC }).ok).toBe(true);
    expect(
      checkTsaAttestation({ attestation, artworkSha256Hex: ABC, tokenBytes: token }).ok,
    ).toBe(true);
  });

  it('detects a hash mismatch and a swapped token', () => {
    const attestation = buildTsaAttestation({
      artworkSha256Hex: ABC,
      tokenBytes: token,
      info,
      endpoint: 'https://tsa.example',
    });

    const wrongHash = checkTsaAttestation({ attestation, artworkSha256Hex: 'a'.repeat(64) });
    expect(wrongHash.ok).toBe(false);
    expect(wrongHash.errors.join()).toMatch(/hash/i);

    const wrongToken = checkTsaAttestation({
      attestation,
      artworkSha256Hex: ABC,
      tokenBytes: new Uint8Array([1, 2, 3]),
    });
    expect(wrongToken.ok).toBe(false);
    expect(wrongToken.errors.join()).toMatch(/token digest/i);
  });

  it('round-trips through the tolerant parser and rejects junk', () => {
    const attestation = buildTsaAttestation({
      artworkSha256Hex: ABC,
      tokenBytes: token,
      info,
      endpoint: 'https://tsa.example',
    });
    const parsed = parseTsaAttestation({ ...attestation, extra: 'ignored' });
    expect(parsed).toEqual(attestation);

    expect(parseTsaAttestation(null)).toBeNull();
    expect(parseTsaAttestation({ ...attestation, v: 2 })).toBeNull();
    expect(parseTsaAttestation({ ...attestation, hash: 'nope' })).toBeNull();
    expect(parseTsaAttestation({ ...attestation, algo: 'SHA-1' })).toBeNull();
  });
});
