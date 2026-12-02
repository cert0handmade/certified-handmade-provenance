import { useEffect, useId, useState } from 'react';
import {
  HYDRA_SHIELD_CHANGED_EVENT,
  isHydraShieldEnabled,
  setHydraShieldEnabled,
} from '../core/hydra-shield';
import { useI18n } from '../i18n/context';

interface HydraShieldToggleProps {
  variant: 'issue' | 'verify' | 'simple';
  /** Disable the control when the selected QR mode cannot carry the watermark. */
  disabled?: boolean;
  className?: string;
}

/**
 * Opt-in control for Hydra Shield. The preference is local-only and defaults
 * to off, so existing issuance and verification flows are unchanged unless the
 * user explicitly enables it.
 */
export function HydraShieldToggle({
  variant,
  disabled = false,
  className = '',
}: HydraShieldToggleProps) {
  const { t } = useI18n();
  const [enabled, setEnabled] = useState(isHydraShieldEnabled);
  const hintId = useId();

  useEffect(() => {
    const sync = () => setEnabled(isHydraShieldEnabled());
    window.addEventListener(HYDRA_SHIELD_CHANGED_EVENT, sync);
    return () => window.removeEventListener(HYDRA_SHIELD_CHANGED_EVENT, sync);
  }, []);

  const label =
    variant === 'verify'
      ? t.hydraShield.verifyLabel
      : variant === 'simple'
        ? t.hydraShield.simpleLabel
        : t.hydraShield.toggleLabel;
  const hint =
    variant === 'verify'
      ? t.hydraShield.verifyHint
      : variant === 'simple'
        ? disabled
          ? t.hydraShield.simpleOuterHint
          : t.hydraShield.simpleHint
        : t.hydraShield.toggleHint;

  return (
    <div className={`rounded-xl border ga-border p-3 ${className}`}>
      <label
        className={`flex items-start gap-2.5 text-sm ${
          disabled ? 'ga-text-muted cursor-not-allowed' : 'ga-text cursor-pointer'
        }`}
      >
        <input
          type="checkbox"
          checked={enabled}
          disabled={disabled}
          onChange={(event) => setHydraShieldEnabled(event.target.checked)}
          data-testid={`hydra-shield-${variant}-toggle`}
          aria-describedby={hintId}
          className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--ga-primary-bg)] disabled:opacity-50"
        />
        <span className="font-medium leading-snug">{label}</span>
      </label>
      <p id={hintId} className="mt-1.5 ms-6 text-[11px] leading-relaxed ga-text-muted">
        {hint}
      </p>
    </div>
  );
}
