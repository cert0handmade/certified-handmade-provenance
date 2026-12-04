import { describe, expect, it, vi } from 'vitest';
import {
  getAdaptiveTimeoutMs,
  isConnectionConstrained,
  isLowBandwidthMode,
  parseLiteQueryParam,
} from '../../src/core/network/lowBandwidth';
import {
  ATPROTO_PROOF_COLLECTION,
  fetchProofFromAtProto,
  normalizeHttpsPdsUrl,
  parseAtProtoProofUri,
  publishProofToAtProto,
} from '../../src/core/decentralized-fallback/atprotoProof';
import { decodeP2pSignal, encodeP2pSignal } from '../../src/core/decentralized-fallback/p2pSync';

describe('lowBandwidth adaptive mode', () => {
  it('detects constrained connections (saveData, slow-2g, 2g, low downlink)', () => {
    expect(isConnectionConstrained(null)).toBe(false);
    expect(isConnectionConstrained({ effectiveType: '4g', downlink: 10 })).toBe(false);
    expect(isConnectionConstrained({ saveData: true, effectiveType: '4g' })).toBe(true);
    expect(isConnectionConstrained({ effectiveType: 'slow-2g' })).toBe(true);
    expect(isConnectionConstrained({ effectiveType: '2g' })).toBe(true);
    expect(isConnectionConstrained({ effectiveType: '3g', downlink: 0.1 })).toBe(true);
  });

  it('parses ?lite query parameter overrides', () => {
    expect(parseLiteQueryParam('?lite=1')).toBe('on');
    expect(parseLiteQueryParam('?lite=0')).toBe('off');
    expect(parseLiteQueryParam('?lite=auto')).toBe('auto');
    expect(parseLiteQueryParam('?hl=ja')).toBeNull();
  });

  it('respects explicit preference over connection hint and scales timeout', () => {
    expect(isLowBandwidthMode({ effectiveType: '4g' }, 'on')).toBe(true);
    expect(isLowBandwidthMode({ effectiveType: '2g' }, 'off')).toBe(false);
    expect(isLowBandwidthMode({ effectiveType: '2g' }, 'auto')).toBe(true);
    expect(getAdaptiveTimeoutMs(4000, false)).toBe(4000);
    expect(getAdaptiveTimeoutMs(4000, true)).toBe(10000);
    expect(getAdaptiveTimeoutMs(20000, true)).toBe(30000);
  });
});

describe('AT Protocol proof fallback', () => {
  const validDid = 'did:plc:abcdefghijklmnopqrstuvwx';
  const validUri = `at://${validDid}/${ATPROTO_PROOF_COLLECTION}/proof001`;

  it('validates HTTPS PDS URLs strictly', () => {
    expect(normalizeHttpsPdsUrl('https://bsky.social/xrpc')).toBe('https://bsky.social');
    expect(normalizeHttpsPdsUrl('http://insecure.example')).toBeNull();
    expect(normalizeHttpsPdsUrl('https://user:pass@bsky.social')).toBeNull();
  });

  it('parses bare at:// URIs and ?at= URL hints', () => {
    const bare = parseAtProtoProofUri(validUri);
    expect(bare?.did).toBe(validDid);
    expect(bare?.rkey).toBe('proof001');
    expect(bare?.pdsUrl).toBe('https://bsky.social');

    const withQuery = parseAtProtoProofUri(
      `https://www.certified-handmade.com/verify?at=${encodeURIComponent(validUri)}&pds=https%3A%2F%2Fpds.example.org`,
    );
    expect(withQuery?.uri).toBe(validUri);
    expect(withQuery?.pdsUrl).toBe('https://pds.example.org');

    expect(parseAtProtoProofUri('at://did:plc:invalid/wrong.collection/1')).toBeNull();
  });

  it('fetches and decodes proof bytes via unauthenticated XRPC', async () => {
    const sampleBytes = new Uint8Array([0x43, 0x48, 0x4d, 0x33]); // "CHM3"
    const b64url = btoa('CHM3').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ value: { $type: ATPROTO_PROOF_COLLECTION, version: 1, proofBase64Url: b64url } }),
    });

    const result = await fetchProofFromAtProto(validUri, {
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(result.ok).toBe(true);
    expect(result.proofBytes).toEqual(sampleBytes);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(String(mockFetch.mock.calls[0][0])).toContain('/xrpc/com.atproto.repo.getRecord');
  });

  it('publishes opt-in proof record via putRecord', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ uri: validUri, cid: 'bafyreiblah' }),
    });

    const res = await publishProofToAtProto({
      pdsUrl: 'https://bsky.social',
      did: validDid,
      accessJwt: 'test-jwt',
      rkey: 'proof001',
      proofBase64Url: 'Q0hNMw',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(res.ok).toBe(true);
    expect(res.uri).toBe(validUri);
    expect(res.cid).toBe('bafyreiblah');
  });
});

describe('WebRTC P2P sync signal codec', () => {
  it('round-trips valid offer/answer SDP signals and rejects malformed inputs', () => {
    const encoded = encodeP2pSignal({ v: 1, type: 'offer', sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n' });
    const decoded = decodeP2pSignal(encoded);
    expect(decoded).toEqual({ v: 1, type: 'offer', sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n' });
    expect(decodeP2pSignal('not-valid-base64!!!')).toBeNull();
  });
});
