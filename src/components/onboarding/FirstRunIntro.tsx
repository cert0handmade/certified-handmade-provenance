import { CloudOff, FileSignature, HeartHandshake, KeyRound, QrCode, ShieldCheck, Sparkles } from 'lucide-react';
import { ProofPreviewCard } from './ProofPreviewCard';
import { useI18n } from '../../i18n/context';

/**
 * First-run value proposition shown only when no local signing key exists.
 * Returning artists never see it, so the workspace stays one tap away.
 */
export function FirstRunIntro() {
  const { t } = useI18n();
  const o = t.simple.firstRun;

  const steps = [
    { icon: KeyRound, title: o.step1Title, desc: o.step1Desc },
    { icon: FileSignature, title: o.step2Title, desc: o.step2Desc },
    { icon: QrCode, title: o.step3Title, desc: o.step3Desc },
  ];

  return (
    <section
      data-testid="first-run-intro"
      aria-labelledby="first-run-intro-title"
      className="ga-card min-w-0 rounded-3xl p-5 sm:p-6"
    >
      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-center">
        <div className="min-w-0 space-y-3.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border ga-border-strong ga-surface-subtle px-3 py-1 text-[11px] font-semibold ga-text-accent">
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{o.badge}</span>
          </span>

          <div className="space-y-1.5">
            <h1
              id="first-run-intro-title"
              className="text-xl font-bold tracking-tight ga-text sm:text-2xl"
            >
              {o.title}
            </h1>
            <p className="max-w-xl text-xs leading-relaxed ga-text-secondary sm:text-sm">
              {o.subtitle}
            </p>
          </div>

          <ol className="grid min-w-0 gap-2 sm:grid-cols-3">
            {steps.map((step, index) => {
              const Icon = step.icon;
              return (
                <li
                  key={step.title}
                  className="min-w-0 rounded-2xl border ga-border ga-surface-subtle p-3"
                >
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ga-accent)] text-[11px] font-bold text-white">
                      {index + 1}
                    </span>
                    <Icon className="h-4 w-4 shrink-0 ga-text-accent" aria-hidden="true" />
                  </div>
                  <p className="mt-2 text-xs font-semibold leading-snug ga-text">{step.title}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed ga-text-secondary">
                    {step.desc}
                  </p>
                </li>
              );
            })}
          </ol>

          <ul className="flex flex-wrap gap-1.5 text-[10px] font-medium">
            <li className="inline-flex items-center gap-1 rounded-full border ga-border-strong ga-surface-subtle px-2.5 py-1 ga-text-secondary">
              <ShieldCheck className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
              {o.trustLocal}
            </li>
            <li className="inline-flex items-center gap-1 rounded-full border ga-border-strong ga-surface-subtle px-2.5 py-1 ga-text-secondary">
              <CloudOff className="h-3 w-3 shrink-0 ga-text-accent" aria-hidden="true" />
              {o.trustNoUpload}
            </li>
            <li className="inline-flex items-center gap-1 rounded-full border ga-border-strong ga-surface-subtle px-2.5 py-1 ga-text-secondary">
              <HeartHandshake className="h-3 w-3 shrink-0 text-rose-500 dark:text-rose-300" aria-hidden="true" />
              {o.trustFree}
            </li>
          </ul>
        </div>

        <ProofPreviewCard />
      </div>
    </section>
  );
}
