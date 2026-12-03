import { Info, Lock, ShieldCheck } from 'lucide-react';
import {
  USAGE_POLICY_FIELDS,
  USAGE_POLICY_FIELD_LABELS,
  USAGE_POLICY_PRESETS,
  classifyUsagePolicyPreset,
  createUsagePolicy,
} from '../core/policies/usagePolicy';
import type { UsageDecision, UsagePolicy, UsagePolicyField } from '../core/policies/usagePolicy';

const DECISION_LABELS: Record<UsageDecision, { en: string; ja: string }> = {
  allowed: { en: 'Allowed', ja: '許可' },
  prohibited: { en: 'Prohibited', ja: '禁止' },
  unspecified: { en: 'Unspecified', ja: '未指定' },
};

function decisionTone(decision: UsageDecision): string {
  if (decision === 'prohibited') return 'border ga-status-error';
  if (decision === 'allowed') return 'border ga-status-success';
  return 'border ga-surface-subtle ga-border ga-text-secondary';
}

export interface UsagePolicySelectorProps {
  value: UsagePolicy;
  onChange: (policy: UsagePolicy) => void;
  locale?: 'en' | 'ja';
  advanced?: boolean;
  testId?: string;
}

/**
 * Optional signed usage-policy chooser. Defaults to "no policy declared":
 * the manifest field is omitted entirely unless the creator opts in.
 */
export function UsagePolicySelector({
  value,
  onChange,
  locale = 'en',
  advanced = false,
  testId = 'usage-policy-selector',
}: UsagePolicySelectorProps) {
  const isJa = locale === 'ja';
  const activePreset = classifyUsagePolicyPreset(value);

  return (
    <fieldset className="space-y-2.5" data-testid={testId}>
      <legend className="flex items-center gap-1.5 text-xs font-medium ga-text-secondary">
        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{isJa ? '利用ポリシー（任意・署名対象）' : 'Usage policy (optional, signed)'}</span>
      </legend>
      <p className="text-[11px] ga-text-muted leading-relaxed">
        {isJa
          ? '作品の使い方を暗号署名付きで宣言します。初期設定では何も宣言しません。'
          : 'Declare how the artwork may be used, inside the signed proof. Nothing is declared by default.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {USAGE_POLICY_PRESETS.map((preset) => {
          const selected = activePreset === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(createUsagePolicy(preset.policy))}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                selected
                  ? 'border-[var(--ga-accent)] bg-[var(--ga-accent)]/15 ga-text'
                  : 'ga-border ga-surface-subtle ga-text-secondary hover:ga-text'
              }`}
            >
              {isJa ? preset.labelJa : preset.label}
            </button>
          );
        })}
        {activePreset === 'custom' && (
          <span className="rounded-lg border border-[var(--ga-accent)]/40 bg-[var(--ga-accent)]/10 px-2.5 py-1.5 text-xs font-medium ga-text">
            {isJa ? 'カスタム' : 'Custom'}
          </span>
        )}
      </div>

      {advanced && activePreset !== 'unspecified' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          {USAGE_POLICY_FIELDS.map((field: UsagePolicyField) => (
            <div key={field}>
              <label
                htmlFor={`usage-policy-${field}`}
                className="block text-[11px] font-medium ga-text-muted mb-0.5"
              >
                {USAGE_POLICY_FIELD_LABELS[field][isJa ? 'ja' : 'en']}
              </label>
              <select
                id={`usage-policy-${field}`}
                value={value[field]}
                onChange={(event) =>
                  onChange(
                    createUsagePolicy({
                      ...value,
                      [field]: event.target.value as UsageDecision,
                    }),
                  )
                }
                className="ga-input w-full rounded-lg px-2 py-1.5 text-xs min-h-[36px]"
              >
                {(['allowed', 'prohibited', 'unspecified'] as const).map((decision) => (
                  <option key={decision} value={decision}>
                    {DECISION_LABELS[decision][isJa ? 'ja' : 'en']}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}
      <p className="text-[11px] ga-text-muted flex items-start gap-1.5 leading-relaxed">
        <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          {isJa
            ? 'この宣言は権限を伝えるものであり、違反するクローラーを技術的に阻止するものではありません。'
            : 'This communicates your permissions; it cannot technically stop non-compliant crawlers.'}
        </span>
      </p>
    </fieldset>
  );
}

export interface UsagePolicyCardProps {
  policy: UsagePolicy;
  locale?: 'en' | 'ja';
  testId?: string;
}

/** Read-only, verified view of a signed usage policy. */
export function UsagePolicyCard({
  policy,
  locale = 'en',
  testId = 'verified-usage-policy',
}: UsagePolicyCardProps) {
  const isJa = locale === 'ja';
  return (
    <section className="space-y-2" data-testid={testId}>
      <h3 className="flex items-center gap-1.5 text-xs font-semibold ga-text">
        <ShieldCheck className="h-4 w-4 text-[var(--ga-accent)]" aria-hidden="true" />
        <span>{isJa ? '署名済み利用ポリシー' : 'Signed usage policy'}</span>
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {USAGE_POLICY_FIELDS.map((field) => {
          const decision = policy[field];
          return (
            <div
              key={field}
              className={`rounded-xl border px-3 py-2 text-xs ${decisionTone(decision)}`}
            >
              <div className="text-[11px] opacity-80">
                {USAGE_POLICY_FIELD_LABELS[field][isJa ? 'ja' : 'en']}
              </div>
              <div className="font-semibold mt-0.5">
                {DECISION_LABELS[decision][isJa ? 'ja' : 'en']}
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-[11px] ga-text-muted leading-relaxed">
        {isJa
          ? 'このポリシーは署名済みマニフェストに含まれ、改ざんは署名検証で検出されます。ただし技術的な強制力はありません。'
          : 'This policy is part of the signed manifest, so tampering breaks signature verification. It is not technically enforced.'}
      </p>
    </section>
  );
}
