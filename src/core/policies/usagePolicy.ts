/**
 * Signed Content Usage Policy (Protocol v3 manifest extension, key 19).
 *
 * The policy is an optional, explicitly opt-in declaration. It is embedded in
 * the Ed25519-signed manifest, so it cannot be altered without invalidating the
 * signature. It is a *signal*, not a technical enforcement mechanism: it says
 * what the creator permits, but non-compliant crawlers can ignore it.
 *
 * Encoding: `usagePolicy` is stored as the two-element array
 * `[USAGE_POLICY_VERSION, packedFlags]` where `packedFlags` holds eight 2-bit
 * decisions in declaration order. Code 3 is reserved and rejected so future
 * revisions cannot be silently re-interpreted by this decoder.
 *
 * Default is "no policy at all" (the manifest key is omitted). A policy with
 * every field unspecified is also treated as absent when signing.
 */

export type UsageDecision = 'allowed' | 'prohibited' | 'unspecified';

export const USAGE_DECISIONS: readonly UsageDecision[] = [
  'allowed',
  'prohibited',
  'unspecified',
] as const;

/** Stable order used by both the CBOR bit packing and UI rendering. */
export const USAGE_POLICY_FIELDS = [
  'searchIndexing',
  'humanViewing',
  'redistribution',
  'commercialUse',
  'aiTraining',
  'generativeAiTraining',
  'datasetInclusion',
  'automatedBulkCollection',
] as const;

export type UsagePolicyField = (typeof USAGE_POLICY_FIELDS)[number];
export type UsagePolicyDimensions = Record<UsagePolicyField, UsageDecision>;

export const USAGE_POLICY_VERSION = 1 as const;

export interface UsagePolicy extends UsagePolicyDimensions {
  version: typeof USAGE_POLICY_VERSION;
}

export type UsagePolicyPresetId =
  | 'unspecified'
  | 'creator-protection'
  | 'search-friendly-no-ai'
  | 'custom';

export interface UsagePolicyPreset {
  id: Exclude<UsagePolicyPresetId, 'custom'>;
  label: string;
  labelJa: string;
  description: string;
  descriptionJa: string;
  policy: UsagePolicy;
}

const DECISION_TO_CODE: Record<UsageDecision, number> = {
  unspecified: 0,
  allowed: 1,
  prohibited: 2,
};
const CODE_TO_DECISION: Record<number, UsageDecision | undefined> = {
  0: 'unspecified',
  1: 'allowed',
  2: 'prohibited',
};

export const USAGE_POLICY_FIELD_LABELS: Record<
  UsagePolicyField,
  { en: string; ja: string; help: string }
> = {
  searchIndexing: {
    en: 'Search engine indexing',
    ja: '検索エンジンのインデックス',
    help: 'Allows search engines to list the artwork so people can find it. This is not the same as bulk collection.',
  },
  humanViewing: {
    en: 'Human viewing',
    ja: '人間による閲覧',
    help: 'Allows people to look at the artwork on a screen or in print.',
  },
  redistribution: {
    en: 'Redistribution',
    ja: '再配布',
    help: 'Allows re-posting or sharing copies of the artwork elsewhere.',
  },
  commercialUse: {
    en: 'Commercial use',
    ja: '商用利用',
    help: 'Allows use in products, advertising, or other paid activities.',
  },
  aiTraining: {
    en: 'AI / machine-learning training',
    ja: 'AI・機械学習の学習利用',
    help: 'Allows use as training data for non-generative models such as classifiers.',
  },
  generativeAiTraining: {
    en: 'Generative AI training',
    ja: '生成AIの学習利用',
    help: 'Allows use as training data for models that generate new images or media.',
  },
  datasetInclusion: {
    en: 'Dataset inclusion',
    ja: 'データセットへの収録',
    help: 'Allows bundling the artwork into a dataset that is shared or sold.',
  },
  automatedBulkCollection: {
    en: 'Automated bulk collection',
    ja: '自動一括収集',
    help: 'Allows crawlers or bots to collect the artwork at scale, beyond normal search indexing.',
  },
};

function emptyDimensions(): UsagePolicyDimensions {
  return {
    searchIndexing: 'unspecified',
    humanViewing: 'unspecified',
    redistribution: 'unspecified',
    commercialUse: 'unspecified',
    aiTraining: 'unspecified',
    generativeAiTraining: 'unspecified',
    datasetInclusion: 'unspecified',
    automatedBulkCollection: 'unspecified',
  };
}

export function createUsagePolicy(
  overrides: Partial<UsagePolicyDimensions> = {},
): UsagePolicy {
  const dimensions = emptyDimensions();
  for (const field of USAGE_POLICY_FIELDS) {
    const value = overrides[field];
    if (value !== undefined) dimensions[field] = assertDecision(value, field);
  }
  return { version: USAGE_POLICY_VERSION, ...dimensions };
}

function assertDecision(value: unknown, field: string): UsageDecision {
  if (value !== 'allowed' && value !== 'prohibited' && value !== 'unspecified') {
    throw new Error(`Invalid usage policy decision for ${field}`);
  }
  return value;
}

export const USAGE_POLICY_PRESETS: readonly UsagePolicyPreset[] = [
  {
    id: 'unspecified',
    label: 'No policy declared',
    labelJa: 'ポリシーを宣言しない',
    description: 'No extra usage policy is added. Only the license you already chose applies.',
    descriptionJa: '追加の利用ポリシーを付けません。選択済みのライセンスのみが適用されます。',
    policy: createUsagePolicy(),
  },
  {
    id: 'creator-protection',
    label: 'Creator Protection',
    labelJa: 'クリエイター保護',
    description:
      'Search indexing and human viewing allowed. Redistribution, commercial use, AI training, datasets, and bulk collection prohibited.',
    descriptionJa:
      '検索インデックスと人間の閲覧は許可。再配布・商用利用・AI学習・データセット収録・一括収集は禁止。',
    policy: createUsagePolicy({
      searchIndexing: 'allowed',
      humanViewing: 'allowed',
      redistribution: 'prohibited',
      commercialUse: 'prohibited',
      aiTraining: 'prohibited',
      generativeAiTraining: 'prohibited',
      datasetInclusion: 'prohibited',
      automatedBulkCollection: 'prohibited',
    }),
  },
  {
    id: 'search-friendly-no-ai',
    label: 'Search Friendly / No AI Training',
    labelJa: '検索に優しい / AI学習なし',
    description:
      'Search indexing, human viewing, and ordinary sharing allowed. AI training, generative AI training, datasets, and bulk collection prohibited.',
    descriptionJa:
      '検索インデックス・人間の閲覧・通常の共有は許可。AI学習・生成AI学習・データセット収録・一括収集は禁止。',
    policy: createUsagePolicy({
      searchIndexing: 'allowed',
      humanViewing: 'allowed',
      redistribution: 'allowed',
      commercialUse: 'unspecified',
      aiTraining: 'prohibited',
      generativeAiTraining: 'prohibited',
      datasetInclusion: 'prohibited',
      automatedBulkCollection: 'prohibited',
    }),
  },
];

export function getUsagePolicyPreset(id: UsagePolicyPresetId): UsagePolicyPreset | undefined {
  return USAGE_POLICY_PRESETS.find((preset) => preset.id === id);
}

export function isUsagePolicyUnspecified(policy: UsagePolicy | undefined | null): boolean {
  if (!policy) return true;
  return USAGE_POLICY_FIELDS.every((field) => policy[field] === 'unspecified');
}

export function classifyUsagePolicyPreset(policy: UsagePolicy): UsagePolicyPresetId {
  if (isUsagePolicyUnspecified(policy)) return 'unspecified';
  const matched = USAGE_POLICY_PRESETS.find(
    (preset) =>
      preset.id !== 'unspecified' &&
      USAGE_POLICY_FIELDS.every((field) => preset.policy[field] === policy[field]),
  );
  return matched ? matched.id : 'custom';
}

/**
 * Strict validation for imported JSON. Rejects unknown keys, non-objects,
 * wrong versions, and prototype-pollution style payloads.
 */
export function validateUsagePolicy(value: unknown): {
  valid: boolean;
  errors: string[];
  policy?: UsagePolicy;
} {
  const errors: string[] = [];
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { valid: false, errors: ['usagePolicy must be an object'] };
  }
  const record = value as Record<string, unknown>;
  const allowedKeys = new Set<string>(['version', ...USAGE_POLICY_FIELDS]);
  for (const key of Object.keys(record)) {
    if (!allowedKeys.has(key)) errors.push(`Unknown usagePolicy field: ${key}`);
  }
  if (record.version !== USAGE_POLICY_VERSION) {
    errors.push(`Unsupported usagePolicy version (expected ${USAGE_POLICY_VERSION})`);
  }
  const dimensions = emptyDimensions();
  for (const field of USAGE_POLICY_FIELDS) {
    const raw = record[field];
    if (raw === undefined) continue;
    try {
      dimensions[field] = assertDecision(raw, field);
    } catch {
      errors.push(`usagePolicy.${field} must be allowed, prohibited, or unspecified`);
    }
  }
  if (errors.length > 0) return { valid: false, errors };
  return { valid: true, errors, policy: { version: USAGE_POLICY_VERSION, ...dimensions } };
}

export function packUsagePolicy(policy: UsagePolicy): number {
  if (policy.version !== USAGE_POLICY_VERSION) {
    throw new Error(`Unsupported usagePolicy version: ${String(policy.version)}`);
  }
  let flags = 0;
  USAGE_POLICY_FIELDS.forEach((field, index) => {
    const code = DECISION_TO_CODE[assertDecision(policy[field], field)];
    flags |= code << (index * 2);
  });
  return flags >>> 0;
}

export function unpackUsagePolicy(flags: number): UsagePolicy {
  if (!Number.isSafeInteger(flags) || flags < 0 || flags > 0xffff) {
    throw new Error('usagePolicy flags contain reserved or out-of-range bits');
  }
  const dimensions = emptyDimensions();
  USAGE_POLICY_FIELDS.forEach((field, index) => {
    const code = (flags >>> (index * 2)) & 0x3;
    const decision = CODE_TO_DECISION[code];
    if (!decision) {
      throw new Error('usagePolicy flags contain a reserved 2-bit code');
    }
    dimensions[field] = decision;
  });
  return { version: USAGE_POLICY_VERSION, ...dimensions };
}

/** Canonical CBOR value for manifest key 19. */
export function encodeUsagePolicyValue(policy: UsagePolicy): [number, number] {
  return [USAGE_POLICY_VERSION, packUsagePolicy(policy)];
}

export function decodeUsagePolicyValue(value: unknown): UsagePolicy {
  if (!Array.isArray(value) || value.length !== 2) {
    throw new Error('usagePolicy must be a 2-element array');
  }
  const [version, flags] = value;
  if (version !== USAGE_POLICY_VERSION) {
    throw new Error(`Unsupported usagePolicy version: ${String(version)}`);
  }
  if (typeof flags !== 'number') {
    throw new Error('usagePolicy flags must be an integer');
  }
  return unpackUsagePolicy(flags);
}

export function summarizeUsagePolicy(
  policy: UsagePolicy,
  locale: 'en' | 'ja' = 'en',
): Array<{ field: UsagePolicyField; label: string; decision: UsageDecision }> {
  return USAGE_POLICY_FIELDS.map((field) => ({
    field,
    label: USAGE_POLICY_FIELD_LABELS[field][locale],
    decision: policy[field],
  }));
}

/** Human-readable sentence used in XMP `dc:rights` and portable proof notes. */
export function describeUsagePolicy(policy: UsagePolicy, locale: 'en' | 'ja' = 'en'): string {
  if (isUsagePolicyUnspecified(policy)) {
    return locale === 'ja'
      ? '追加の利用ポリシーは宣言されていません。'
      : 'No additional usage policy is declared.';
  }
  const parts = summarizeUsagePolicy(policy, locale).map(({ label, decision }) => {
    const word =
      decision === 'allowed'
        ? locale === 'ja'
          ? '許可'
          : 'allowed'
        : decision === 'prohibited'
          ? locale === 'ja'
            ? '禁止'
            : 'prohibited'
          : locale === 'ja'
            ? '未指定'
            : 'unspecified';
    return `${label}: ${word}`;
  });
  return parts.join(locale === 'ja' ? ' / ' : '; ');
}
