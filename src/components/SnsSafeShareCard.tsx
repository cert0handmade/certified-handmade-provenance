import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  QrCode,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useI18n } from '../i18n/context';
import { QrMatrixSvg } from './QrMatrixSvg';

export interface SnsSafeShareCardProps {
  /** Current shareable verification URL (published online URL when available). */
  proofUrl: string;
  /** In-app route that verifies the same proof. */
  verifyRoute: string;
  /** True when the artwork QR is self-contained because relays were unavailable. */
  onlineProofPending: boolean;
  copied: boolean;
  retryBusy: boolean;
  retryError: string | null;
  retryDone: boolean;
  onCopy: () => void;
  onDownloadPng: () => void;
  onDownloadProof: () => void;
  onRetry: () => void;
}

/**
 * Human-first guidance shown immediately after signing. It never exposes relay
 * internals: the technical transport state lives in the Simple Mode
 * "Technical Details" disclosure instead.
 */
export function SnsSafeShareCard({
  proofUrl,
  verifyRoute,
  onlineProofPending,
  copied,
  retryBusy,
  retryError,
  retryDone,
  onCopy,
  onDownloadPng,
  onDownloadProof,
  onRetry,
}: SnsSafeShareCardProps) {
  const { t } = useI18n();
  const c = t.simple.create;

  return (
    <section
      data-testid="create-sns-share-card"
      data-online-proof-pending={onlineProofPending ? 'true' : 'false'}
      aria-labelledby="create-sns-share-title"
      className="rounded-2xl border ga-border-strong ga-surface-subtle p-4 sm:p-5 space-y-4"
    >
      <div className="space-y-1">
        <h3
          id="create-sns-share-title"
          className="flex items-center gap-2 text-sm sm:text-base font-bold ga-text"
        >
          <ShieldCheck className="h-4 w-4 ga-text-accent shrink-0" aria-hidden="true" />
          <span>{c.snsGuideTitle}</span>
        </h3>
        <p className="text-xs ga-text-secondary leading-relaxed">{c.snsGuideBody}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-xl border ga-border ga-card-solid p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold ga-text">
            <Download className="h-3.5 w-3.5 ga-text-accent shrink-0" aria-hidden="true" />
            <span>{c.snsGuideKeepOriginalTitle}</span>
            <span className="rounded-full ga-status-success border px-2 py-0.5 text-[10px] font-medium">
              {c.snsMasterFileBadge}
            </span>
          </div>
          <p className="text-[11px] ga-text-secondary leading-relaxed">
            {c.snsGuideKeepOriginalBody}
          </p>
          <div className="flex flex-wrap gap-2 pt-0.5">
            <button
              type="button"
              onClick={onDownloadPng}
              data-testid="create-sns-download-original"
              className="ga-btn-primary inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t.create.downloadPng}</span>
            </button>
            <button
              type="button"
              onClick={onDownloadProof}
              data-testid="create-sns-download-proof"
              className="ga-btn-secondary inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{c.snsGuideDownloadProofBtn}</span>
            </button>
          </div>
        </div>

        <div className="rounded-xl border ga-border ga-card-solid p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold ga-text">
            <span className="inline-flex items-center gap-2">
              <QrCode className="h-3.5 w-3.5 ga-text-accent shrink-0" aria-hidden="true" />
              <span>{c.snsGuideShareLinkTitle}</span>
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                onlineProofPending ? 'ga-status-warning' : 'ga-status-success'
              }`}
            >
              {onlineProofPending ? c.snsOfflineBadge : c.verificationLinkReady}
            </span>
          </div>
          <p className="text-[11px] ga-text-secondary leading-relaxed">
            {c.snsGuideShareLinkBody}
          </p>

          {onlineProofPending ? (
            <div
              data-testid="create-online-proof-pending"
              className="ga-status-warning rounded-xl border p-3 space-y-2"
            >
              <p className="flex items-start gap-2 text-[11px] leading-relaxed">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong className="block text-xs">{c.snsPendingTitle}</strong>
                  {c.snsPendingBody}
                </span>
              </p>
              <button
                type="button"
                onClick={onRetry}
                disabled={retryBusy}
                data-testid="create-sns-retry-btn"
                className="ga-btn-secondary inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 shrink-0 ${retryBusy ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{retryBusy ? c.snsRetryBusy : c.snsRetryBtn}</span>
              </button>
              {retryError && (
                <p role="alert" className="text-[11px] leading-relaxed">
                  {retryError}
                </p>
              )}
              {retryDone && (
                <p role="status" className="flex items-center gap-1.5 text-[11px] font-medium">
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{c.snsRetrySuccess}</span>
                </p>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-start gap-3">
              <QrMatrixSvg
                value={proofUrl}
                ecc="M"
                quietModules={2}
                label={c.snsGuideQrLabel}
                testId="create-sns-qr"
                className="h-28 w-28 rounded-lg bg-white p-1"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <p className="text-[11px] font-mono ga-text break-all">
                  {proofUrl}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={onCopy}
                    data-testid="create-sns-copy-link"
                    className="ga-btn-secondary inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{copied ? c.snsGuideCopyLinkDone : c.snsGuideCopyLinkBtn}</span>
                  </button>
                  <Link
                    to={verifyRoute}
                    data-testid="create-sns-open-verify"
                    className="ga-btn-secondary inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.simple.create.verifyNowBtn}</span>
                  </Link>
                </div>
              </div>
            </div>
          )}
          {retryDone && !onlineProofPending && (
            <p
              role="status"
              className="flex items-center gap-1.5 text-[11px] font-medium ga-status-success"
            >
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{c.snsRetrySuccess}</span>
            </p>
          )}
        </div>
      </div>

      <p className="text-[11px] ga-text-muted">{c.snsGuidePlatforms}</p>
    </section>
  );
}
