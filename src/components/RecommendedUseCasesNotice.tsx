import { AlertCircle, CheckCircle2, Sparkles } from 'lucide-react';
import { useI18n } from '../i18n/context';

interface RecommendedUseCasesNoticeProps {
  /** Compact variant for embedding inside cards or post-signing panels. */
  compact?: boolean;
  testId?: string;
}

/**
 * Highlights recommended use cases for lossless signed PNGs (client/commission
 * deliveries, supporter originals, portfolio proof) and gently warns about
 * automatic SNS image recompression.
 */
export function RecommendedUseCasesNotice({
  compact = false,
  testId = 'recommended-use-cases-notice',
}: RecommendedUseCasesNoticeProps) {
  const { t } = useI18n();
  const u = t.simple.useCases;

  return (
    <section
      data-testid={testId}
      className={`rounded-2xl border ga-border ga-surface-subtle min-w-0 ${
        compact ? 'p-3.5 space-y-2.5' : 'p-4 sm:p-5 space-y-3'
      }`}
    >
      <div className="space-y-2">
        <h3 className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold ga-text">
          <Sparkles className="h-3.5 w-3.5 shrink-0 ga-text-accent" aria-hidden="true" />
          <span>{u.title}</span>
        </h3>
        <ul className="flex flex-wrap gap-1.5">
          {u.items.map((item) => (
            <li
              key={item}
              className="inline-flex items-center gap-1 rounded-full border ga-border-strong ga-surface px-2.5 py-1 text-[11px] font-medium ga-text-secondary"
            >
              <CheckCircle2
                className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-300"
                aria-hidden="true"
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>

      <div
        data-testid={`${testId}-sns-warning`}
        className="ga-status-warning flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] leading-relaxed"
      >
        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 space-y-0.5">
          <p className="font-semibold">{u.snsNoticeTitle}</p>
          <p className="opacity-90">{u.snsNoticeBody}</p>
        </div>
      </div>
    </section>
  );
}
