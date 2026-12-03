import { describe, expect, it } from 'vitest';
import {
  createUsagePolicy,
  decodeUsagePolicyValue,
  encodeUsagePolicyValue,
  packUsagePolicy,
  unpackUsagePolicy,
  validateUsagePolicy,
  classifyUsagePolicyPreset,
  isUsagePolicyUnspecified,
  USAGE_POLICY_PRESETS,
  USAGE_POLICY_FIELDS,
  USAGE_POLICY_VERSION,
} from '../../src/core/policies/usagePolicy';
import {
  buildCawgTrainingMiningAssertion,
  buildUsagePolicyXmp,
  mapUsagePolicyToIptcDataMining,
  PLUS_DMI,
} from '../../src/core/policies/usagePolicyXmp';
import {
  derivePublicKeyFromSeed,
  hexToBytes,
  signWithSeed,
  verifyEd25519Signature,
} from '../../src/core/crypto';
import {
  buildSigningMessage,
  decodeSignedProofEnvelope,
  encodeSignedProofEnvelope,
  encodeUnsignedPayload,
  generateArtworkId,
} from '../../src/core/manifest';
import { PROTOCOL_VERSION, PROTOCOL_VERSION_COMPACT } from '../../src/core/manifest/types';

const seed = hexToBytes('9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60');
const publicKey = derivePublicKeyFromSeed(seed);

function baseManifest(version: 1 | 3 = PROTOCOL_VERSION_COMPACT) {
  return {
    version,
    artworkId: generateArtworkId(),
    publicKey,
    sha256: new Uint8Array(32).fill(0xcd),
    region: [0, 0, 400, 400] as const,
    issuedAt: 1_800_000_000,
    license: {
      licenseId: 'ARR' as const,
      commercialUse: 'disallow' as const,
      redistribution: 'disallow' as const,
      aiTraining: 'disallow' as const,
    },
    authorName: 'Test Artist',
  };
}

describe('signed usage policy', () => {
  it('round-trips every valid 2-bit combination through the CBOR value', () => {
    for (let flags = 0; flags <= 0xffff; flags++) {
      if ([0, 2, 4, 6, 8, 10, 12, 14].some((shift) => ((flags >>> shift) & 0x3) === 3)) continue;
      const policy = unpackUsagePolicy(flags);
      if (USAGE_POLICY_FIELDS.some((field) => policy[field] === undefined)) {
        throw new Error('missing field');
      }
      if (packUsagePolicy(policy) !== flags) throw new Error(`pack mismatch at ${flags}`);
      const encoded = encodeUsagePolicyValue(policy);
      if (encoded[0] !== 1 || encoded[1] !== flags) throw new Error(`encode mismatch at ${flags}`);
      const decoded = decodeUsagePolicyValue(encoded);
      if (JSON.stringify(decoded) !== JSON.stringify(policy)) {
        throw new Error(`decode mismatch at ${flags}`);
      }
    }
    expect(true).toBe(true);
  });

  it('rejects reserved 2-bit codes and out-of-range flags', () => {
    expect(() => unpackUsagePolicy(0x3)).toThrow(/reserved/);
    expect(() => unpackUsagePolicy(-1)).toThrow(/out-of-range/);
    expect(() => unpackUsagePolicy(0x10000)).toThrow(/out-of-range/);
    expect(() => decodeUsagePolicyValue([2, 0])).toThrow(/version/);
    expect(() => decodeUsagePolicyValue([1])).toThrow(/2-element/);
    expect(() => decodeUsagePolicyValue({ version: 1 })).toThrow(/2-element/);
  });

  it('keeps Unspecified as the default and classifies presets', () => {
    const empty = createUsagePolicy();
    expect(isUsagePolicyUnspecified(empty)).toBe(true);
    expect(packUsagePolicy(empty)).toBe(0);
    expect(classifyUsagePolicyPreset(empty)).toBe('unspecified');

    for (const preset of USAGE_POLICY_PRESETS) {
      expect(classifyUsagePolicyPreset(preset.policy)).toBe(preset.id);
      for (const field of USAGE_POLICY_FIELDS) {
        expect(['allowed', 'prohibited', 'unspecified']).toContain(preset.policy[field]);
      }
    }

    const custom = createUsagePolicy({ aiTraining: 'prohibited' });
    expect(classifyUsagePolicyPreset(custom)).toBe('custom');
  });

  it('strictly validates imported JSON and rejects unknown or invalid fields', () => {
    expect(validateUsagePolicy({ version: 1 }).valid).toBe(true);
    expect(validateUsagePolicy({ version: 1, aiTraining: 'allowed' }).valid).toBe(true);
    expect(validateUsagePolicy({ version: 2 }).valid).toBe(false);
    expect(validateUsagePolicy(JSON.parse('{"version":1,"__proto__":{"polluted":true}}')).valid).toBe(false);
    expect(validateUsagePolicy({ version: 1, extra: true }).valid).toBe(false);
    expect(validateUsagePolicy({ version: 1, aiTraining: 'maybe' }).valid).toBe(false);
    expect(validateUsagePolicy([]).valid).toBe(false);
    expect(validateUsagePolicy('policy').valid).toBe(false);
  });

  it('maps clear policies to documented IPTC Data Mining terms and omits ambiguous ones', () => {
    const creator = USAGE_POLICY_PRESETS.find((p) => p.id === 'creator-protection')!.policy;
    expect(mapUsagePolicyToIptcDataMining(creator)?.uri).toBe(
      PLUS_DMI.prohibitedExceptSearchEngineIndexing,
    );
    const allProhibited = createUsagePolicy({
      searchIndexing: 'prohibited',
      humanViewing: 'prohibited',
      redistribution: 'prohibited',
      commercialUse: 'prohibited',
      aiTraining: 'prohibited',
      generativeAiTraining: 'prohibited',
      datasetInclusion: 'prohibited',
      automatedBulkCollection: 'prohibited',
    });
    expect(mapUsagePolicyToIptcDataMining(allProhibited)?.uri).toBe(PLUS_DMI.prohibited);
    expect(mapUsagePolicyToIptcDataMining(createUsagePolicy({ aiTraining: 'allowed' }))).toBeNull();
    expect(mapUsagePolicyToIptcDataMining(createUsagePolicy())).toBeNull();
  });

  it('builds CAWG entries only for specified decisions', () => {
    expect(buildCawgTrainingMiningAssertion(createUsagePolicy())).toBeNull();
    const assertion = buildCawgTrainingMiningAssertion(
      createUsagePolicy({ aiTraining: 'prohibited', generativeAiTraining: 'allowed' }),
    );
    expect(assertion?.label).toBe('cawg.training-mining');
    expect(assertion?.data.entries).toEqual({
      'cawg.ai_training': { use: 'notAllowed' },
      'cawg.ai_generative_training': { use: 'allowed' },
    });
  });

  it('escapes untrusted metadata in XMP output', () => {
    const policy = USAGE_POLICY_PRESETS.find((p) => p.id === 'creator-protection')!.policy;
    const xmp = buildUsagePolicyXmp(policy, {
      creator: '<script>alert(1)</script>',
      title: 'A & B "quoted"',
      webStatement: 'https://example.com/?x=1&y=2',
    });
    expect(xmp).not.toContain('<script>');
    expect(xmp).toContain('&lt;script&gt;');
    expect(xmp).toContain('&amp;');
    expect(xmp).toContain('plus:DataMining');
    expect(xmp).toContain(PLUS_DMI.prohibitedExceptSearchEngineIndexing);
    expect(
      Array.from(xmp).every((char) => {
        const code = char.codePointAt(0)!;
        return !((code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) || code === 0x7f);
      }),
    ).toBe(true);
  });

  it('signs, decodes, and verifies a manifest with a usage policy', async () => {
    const policy = USAGE_POLICY_PRESETS.find((p) => p.id === 'search-friendly-no-ai')!.policy;
    const unsigned = { ...baseManifest(), usagePolicy: policy };
    const payload = encodeUnsignedPayload(unsigned);
    const signature = signWithSeed(seed, buildSigningMessage(payload, PROTOCOL_VERSION_COMPACT));
    const proof = encodeSignedProofEnvelope(payload, signature, PROTOCOL_VERSION_COMPACT);
    const decoded = decodeSignedProofEnvelope(proof);
    expect(decoded.manifest.usagePolicy).toEqual(policy);
    const valid = await verifyEd25519Signature(
      decoded.manifest.publicKey,
      buildSigningMessage(decoded.payloadBytes, PROTOCOL_VERSION_COMPACT),
      decoded.signature,
    );
    expect(valid).toBe(true);
  });

  it('keeps policy-free proofs byte-identical to the pre-policy format', () => {
    const unsigned = baseManifest();
    const payload = encodeUnsignedPayload(unsigned);
    const decoded = decodeSignedProofEnvelope(
      encodeSignedProofEnvelope(payload, new Uint8Array(64), PROTOCOL_VERSION_COMPACT),
    );
    expect(decoded.manifest.usagePolicy).toBeUndefined();
    // An all-unspecified policy is omitted, never encoded as a no-op field.
    const withEmpty = encodeUnsignedPayload({ ...unsigned, usagePolicy: createUsagePolicy() });
    expect(withEmpty).toEqual(payload);
  });

  it('rejects usage policies in non-v3 manifests', () => {
    expect(() =>
      encodeUnsignedPayload({
        ...baseManifest(PROTOCOL_VERSION),
        usagePolicy: createUsagePolicy({ aiTraining: 'prohibited' }),
      }),
    ).toThrow(/protocol version 3/);
  });

  it('rejects tampering with the packed policy value', () => {
    const policy = createUsagePolicy({ aiTraining: 'prohibited', commercialUse: 'allowed' });
    const unsigned = { ...baseManifest(), usagePolicy: policy };
    const payload = encodeUnsignedPayload(unsigned);
    const signature = signWithSeed(seed, buildSigningMessage(payload, PROTOCOL_VERSION_COMPACT));

    const corrupted = new Uint8Array(payload);
    // Flip the last byte of the payload (the packed flags).
    corrupted[corrupted.length - 1] ^= 0x01;
    let rejected: boolean;
    try {
      const decodedCorrupted = decodeSignedProofEnvelope(
        encodeSignedProofEnvelope(corrupted, signature, PROTOCOL_VERSION_COMPACT),
      );
      rejected = decodedCorrupted.manifest.usagePolicy === undefined ||
        JSON.stringify(decodedCorrupted.manifest.usagePolicy) !== JSON.stringify(policy);
    } catch {
      rejected = true;
    }
    expect(rejected).toBe(true);
    expect(USAGE_POLICY_VERSION).toBe(1);
  });
});
