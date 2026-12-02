import { useEffect, useState } from 'react';
import {
  HYDRA_SHIELD_CHANGED_EVENT,
  isHydraShieldEnabled,
  setHydraShieldEnabled,
} from '../core/hydra-shield';
import { useI18n } from '../i18n/context';

interface HydraShieldToggleProps {
  variant: 'issue' | 'verify';
  className?: string;
}

/**
 * Opt-in control for Hydra Shield. The preference is local-only and defaults
 * to off, so existing issuance and verification flows are unchanged unless the
 * user explicitly enables it.
 */
export function HydraShieldToggle({ variant, className = '' }: HydraShieldToggleProps) {
  const { t } = useI18n();
  const [enabled, setEnabled] = useState(isHydraShieldEnabled);

  useEffect(() => {
    const sync = () => setEnabled(isHydraShieldEnabled());
    window.addEventListener(HYDRA_SHIELD_CHANGED_EVENT, sync);
    return () => window.removeEventListener(HYDRA_SHIELD_CHANGED_EVENT, sync);
  }, []);

  const label = variant === 'verify' ? t.hydraShield.verifyLabel : t.hydraShield.toggleLabel;
  const hint = variant === 'verify' ? t.hydraShield.verifyHint : t.hydraShield.toggleHint;

  return (
    <div className={`rounded-xl border ga-border p-3 ${className}`}>
      <label className="flex items-start gap-2.5 text-sm ga-text cursor-pointer">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => setHydraShieldEnabled(event.target.checked)}
          data-testid={`hydra-shield-${variant}-toggle`}
          className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--ga-primary-bg)]"
        />
        <span className="font-medium leading-snug">{label}</span>
      </label>
      <p className="mt-1.5 ms-6 text-[11px] leading-relaxed ga-text-muted">{hint}</p>
    </div>
  );
}
