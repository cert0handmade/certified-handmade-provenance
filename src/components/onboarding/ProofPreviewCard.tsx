import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Fingerprint,
  Loader2,
  RotateCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import { QrMatrixSvg } from '../QrMatrixSvg';
import { useI18n } from '../../i18n/context';

const DEMO_PROOF_URL = 'https://www.certified-handmade.com/verify?demo=sample';

/**
 * A deliberately lightweight, clearly-labelled mock of the finished
 * verification card. It lets a first-time visitor understand the receiving
 * side before they create a key. All values are demo data; the real sample
 * lives at /verify?demo=sample.
 */
export function ProofPreviewCard() {
  const { t } = useI18n();
  const o = t.simple.firstRun;
  const [checking, setChecking] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const runCheck = () => {
    if (checking) return;
    setChecking(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setChecking(false);
      timerRef.current = null;
    }, 900);
  };

  return (
    <aside
      data-testid="verify-preview-card"
      aria-label={o.previewTitle}
      className="w-full min-w-0 rounded-3xl border border-sky-400/30 bg-gradient-to-b from-[#071c38]/95 to-[#041328]/98 p-4 text-sky-50 shadow-[0_24px_70px_rgba(3,18,42,0.45)] sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-sky-300/80">
            {o.previewTitle}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-sky-100/75">
            {o.previewSubtitle}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-sky-300/40 bg-sky-400/10 px-2 py-0.5 text-[10px] font-semibold text-sky-100">
          {o.previewDemoBadge}
        </span>
      </div>

      <div
        role="status"
        aria-live="polite"
        data-testid="verify-preview-status"
        className="mt-3 rounded-2xl border border-emerald-300/45 bg-emerald-400/10 p-3"
      >
        {checking ? (
          <div className="flex items-center gap-2 text-emerald-50">
            <Loader2 className="h-5 w-5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            <span className="text-xs font-semibold">{o.previewChecking}</span>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 text-emerald-50">
              <ShieldCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="text-sm font-bold tracking-tight">{o.previewVerified}</span>
              <CheckCircle2 className="ms-auto h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
            </div>
            <p className="mt-1 ps-7 text-[11px] leading-relaxed text-emerald-100/85">
              {o.previewVerifiedHint}
            </p>
          </>
        )}
      </div>

      <dl className="mt-3 grid grid-cols-1 gap-2 text-[11px] min-[380px]:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-sky-400/20 bg-sky-950/40 px-2.5 py-2">
          <dt className="flex items-center gap-1 text-[10px] text-sky-200/70">
            <User className="h-3 w-3 shrink-0" aria-hidden="true" />
            {o.previewSignerLabel}
          </dt>
          <dd className="mt-0.5 truncate font-semibold text-sky-50">{o.previewSigner}</dd>
        </div>
        <div className="min-w-0 rounded-xl border border-sky-400/20 bg-sky-950/40 px-2.5 py-2">
          <dt className="text-[10px] text-sky-200/70">{o.previewArtworkLabel}</dt>
          <dd className="mt-0.5 truncate font-semibold text-sky-50">{o.previewArtwork}</dd>
        </div>
        <div className="min-w-0 rounded-xl border border-sky-400/20 bg-sky-950/40 px-2.5 py-2">
          <dt className="flex items-center gap-1 text-[10px] text-sky-200/70">
            <Clock3 className="h-3 w-3 shrink-0" aria-hidden="true" />
            {o.previewTimeLabel}
          </dt>
          <dd className="mt-0.5 font-mono text-[10px] leading-relaxed text-sky-50">{o.previewTime}</dd>
        </div>
        <div className="min-w-0 rounded-xl border border-sky-400/20 bg-sky-950/40 px-2.5 py-2">
          <dt className="flex items-center gap-1 text-[10px] text-sky-200/70">
            <Fingerprint className="h-3 w-3 shrink-0" aria-hidden="true" />
            {o.previewFingerprintLabel}
          </dt>
          <dd className="mt-0.5 font-mono text-[10px] leading-relaxed text-sky-50">
            {o.previewFingerprint}
          </dd>
        </div>
      </dl>

      <div className="mt-3 flex items-center gap-3 rounded-2xl border border-sky-400/20 bg-white/[0.04] p-2.5">
        <QrMatrixSvg
          value={DEMO_PROOF_URL}
          ecc="M"
          quietModules={1}
          label={o.previewQrLabel}
          className="h-20 w-20 shrink-0 rounded-lg bg-white p-1"
          testId="verify-preview-qr"
        />
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-sky-50">{o.previewQrLabel}</p>
          <p className="mt-1 text-[10px] leading-relaxed text-sky-200/70">
            {o.previewDemoNote}
          </p>
        </div>
      </div>

      <div className="mt-3 space-y-2">
        <p
          data-testid="verify-preview-try-hint"
          className="text-[11px] font-medium leading-relaxed text-sky-200/90"
        >
          {o.previewTryRealHint}
        </p>
        <Link
          to="/verify?demo=sample"
          data-testid="verify-preview-real-link"
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-sky-400 px-3.5 py-2.5 text-xs font-bold text-[#04142b] shadow-sm transition-colors hover:bg-sky-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <span>{o.previewTryReal}</span>
          <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Link>
        <button
          type="button"
          onClick={runCheck}
          disabled={checking}
          data-testid="verify-preview-replay-btn"
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-950/45 px-3 py-2 text-[11px] font-semibold text-sky-100 transition-colors hover:bg-sky-900/60 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
        >
          <RotateCw
            className={`h-3.5 w-3.5 shrink-0 ${checking ? 'animate-spin motion-reduce:animate-none' : ''}`}
            aria-hidden="true"
          />
          <span>{o.previewReplay}</span>
        </button>
      </div>
    </aside>
  );
}
