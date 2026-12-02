import { beforeEach, describe, expect, it } from 'vitest';
import { ONLINE_PROOF_BASE, onlineProofLookup } from '../../src/core/nostr/onlineProof';
import {
  findProofCid,
  findReactionCids,
  proofIndexKeys,
  recordProofCid,
  recordReactionCid,
} from '../../src/core/decentralized-fallback/localIndex';
import { resolveProofInputFallback } from '../../src/core/decentralized-fallback/resolve';
import { fetchProofFromIpfs } from '../../src/core/decentralized-fallback/ipfsProof';
import {
  appendOptionalCidToUrl,
  extractCidFromInput,
  normalizeCid,
  readOptionalCidFromUrl,
} from '../../src/core/decentralized-fallback/utils';

// Real Helia dag-json CID shape (CIDv1, base32, version 1).
const CID = 'bagaaieraxrj44bea7f7twfhxb3sshaho6qblktyko7tl2jfdp57a2k2vvrya';
const EVENT_ID = 'a'.repeat(64);

describe('decentralized fallback utilities', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('accepts CIDs and rejects proof tokens', () => {
    expect(normalizeCid(CID)).toBe(CID);
    expect(normalizeCid(CID.toUpperCase())).toBe(CID);
    expect(normalizeCid(`ipfs://${CID}`)).toBeNull();
    expect(extractCidFromInput(`ipfs://${CID}`)).toBe(CID);
    expect(extractCidFromInput(`https://dweb.link/ipfs/${CID}/file.json`)).toBe(CID);
    expect(normalizeCid('Qm0'.padEnd(46, '0'))).toBeNull();
    expect(normalizeCid(`proof-${'a'.repeat(400)}`)).toBeNull();
    expect(extractCidFromInput('A'.repeat(300))).toBeNull();
  });

  it('adds an optional cid without disturbing the fragment', () => {
    const url = `HTTPS://CERTIFIED-HANDMADE.COM/N/${EVENT_ID.toUpperCase()}`;
    const withCid = appendOptionalCidToUrl(url, CID);
    expect(withCid).toBe(`${url}?cid=${CID}`);
    expect(appendOptionalCidToUrl(withCid, CID)).toBe(withCid);
    expect(readOptionalCidFromUrl(withCid)).toBe(CID);

    const online = `${ONLINE_PROOF_BASE}#2${'1'.repeat(39)}`;
    const onlineWithCid = appendOptionalCidToUrl(online, CID);
    expect(onlineWithCid.endsWith(`#2${'1'.repeat(39)}`)).toBe(true);
    expect(onlineWithCid.startsWith(`${ONLINE_PROOF_BASE}?cid=`)).toBe(true);
  });

  it('never stores the encrypted /p/ URL fragment (decryption key) in the CID index', async () => {
    const onlineUrl = `${ONLINE_PROOF_BASE}#2${'1'.repeat(39)}`;
    const lookup = await onlineProofLookup(new Uint8Array(16));
    const keys = proofIndexKeys({ proofUrl: onlineUrl, onlineLookup: lookup });
    expect(keys.some((key) => key.startsWith('u:'))).toBe(false);
    expect(keys).toContain(`l:${lookup}`);

    const nostrUrl = `HTTPS://CERTIFIED-HANDMADE.COM/N/${EVENT_ID.toUpperCase()}`;
    const nostrKeys = proofIndexKeys({ proofUrl: nostrUrl, nostrEventId: EVENT_ID });
    expect(nostrKeys).toContain(`u:${nostrUrl}`);
    expect(nostrKeys).toContain(`n:${EVENT_ID}`);
  });

  it('round-trips proof and reaction CID hints locally', () => {
    recordProofCid([`n:${EVENT_ID}`], CID);
    expect(findProofCid([`n:${EVENT_ID}`])).toBe(CID);
    recordReactionCid('artwork-1', CID);
    recordReactionCid('artwork-1', CID);
    expect(findReactionCids('artwork-1')).toEqual([CID]);
  });

  it('returns null instead of throwing when no IPFS hint exists', async () => {
    expect(await resolveProofInputFallback('not-a-cid')).toBeNull();
    const result = await fetchProofFromIpfs('not-a-cid');
    expect(result.ok).toBe(false);
  });
});
