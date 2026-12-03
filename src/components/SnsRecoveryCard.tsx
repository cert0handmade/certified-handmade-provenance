import { FileImage, Link2, ScanLine, ShieldAlert } from 'lucide-react';
import { useI18n } from '../i18n/context';

export interface SnsRecoveryCardProps {
  onPickOriginal: () => void;
  onPasteLink: () => void;
  onScanQr: () => void;
}

/**
 * Replaces raw cryptographic error text in Simple Mode when a social-media
 * re-compressed image no longer carries CHM metadata. Every action is local:
 * re-open the original file, paste the verification link, or scan the QR.
 */
export function SnsRecoveryCard({
  onPickOriginal,
  onPasteLink,
  onScanQr,
}: SnsRecoveryCardProps) {
  const { t } = useI18n();
  const v = t.simple.verify;

  return (
    <section
      data-testid="verify-sns-recovery-card"
      className="ga-status-warning rounded-2xl border p-4 sm:p-5 space-y-3"
      aria-labelledby="verify-sns-recovery-title"
    >
      <div className="flex items-start gap-2.5">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div className="space-y-1 min-w-0">
          <h2 id="verify-sns-recovery-title" className="text-sm sm:text-base font-bold">
            {v.snsRecoveryTitle}
          </h2>
          <p className="text-xs sm:text-sm opacity-90 leading-relaxed">{v.snsRecoveryBody}</p>
          <p className="text-xs font-medium leading-relaxed">{v.snsRecoveryKeepOriginal}</p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row flex-wrap gap-2">
        <button
          type="button"
          onClick={onPickOriginal}
          data-testid="verify-recovery-original-btn"
          className="ga-btn-primary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold cursor-pointer"
        >
          <FileImage className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{v.snsRecoveryOriginalBtn}</span>
        </button>
        <button
          type="button"
          onClick={onPasteLink}
          data-testid="verify-recovery-paste-link-btn"
          className="ga-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold cursor-pointer"
        >
          <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{v.snsRecoveryPasteLinkBtn}</span>
        </button>
        <button
          type="button"
          onClick={onScanQr}
          data-testid="verify-recovery-scan-btn"
          className="ga-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold cursor-pointer"
        >
          <ScanLine className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{v.snsRecoveryScanBtn}</span>
        </button>
      </div>

      <p className="text-[11px] opacity-80 leading-relaxed">{v.snsRecoveryPasteHint}</p>
    </section>
  );
}
