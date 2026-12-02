import { Loader2, RefreshCw, X } from 'lucide-react';
import { useI18n } from '../i18n/context';

interface SiteUpdateBannerProps {
  open: boolean;
  updating: boolean;
  online: boolean;
  error: string | null;
  onUpdate: () => void;
  onLater: () => void;
}

/**
 * Slide-down site-update layer. It sits above the header so a long-lived tab
 * cannot keep running an older deployment unnoticed.
 */
export function SiteUpdateBanner({
  open,
  updating,
  online,
  error,
  onUpdate,
  onLater,
}: SiteUpdateBannerProps) {
  const { t } = useI18n();
  if (!open) return null;

  return (
    <div className="fixed inset-x-0 top-0 z-[100] px-3 pt-3 sm:px-4 sm:pt-4 pointer-events-none">
      <div
        role="status"
        aria-live="polite"
        data-testid="site-update-banner"
        className="animate-update-slide-down pointer-events-auto mx-auto max-w-2xl rounded-2xl border ga-border-strong ga-card-solid p-4 shadow-2xl"
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 rounded-full ga-status-info p-2 shrink-0" aria-hidden="true">
            <RefreshCw className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold ga-text">{t.pwa.siteUpdatedTitle}</p>
            <p className="mt-1 text-[11px] sm:text-xs leading-relaxed ga-text-secondary">
              {online ? t.pwa.siteUpdatedBody : t.pwa.siteUpdatedOffline}
            </p>
            {error && (
              <p
                role="alert"
                className="mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] ga-status-error"
              >
                {error}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onLater}
            disabled={updating}
            aria-label={t.pwa.siteUpdatedLater}
            className="shrink-0 rounded-full p-1.5 ga-text-muted hover:ga-text transition-colors disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onLater}
            disabled={updating}
            data-testid="site-update-later"
            className="ga-btn-secondary rounded-xl px-3.5 py-2 text-xs font-medium min-h-[40px] disabled:opacity-50 cursor-pointer"
          >
            {t.pwa.siteUpdatedLater}
          </button>
          <button
            type="button"
            onClick={onUpdate}
            disabled={updating || !online}
            data-testid="site-update-now"
            className="ga-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold min-h-[40px] disabled:opacity-50 cursor-pointer"
          >
            {updating ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{updating ? t.pwa.siteUpdatedBusy : t.pwa.siteUpdatedButton}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
