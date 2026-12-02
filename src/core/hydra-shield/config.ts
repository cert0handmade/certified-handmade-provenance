/** Opt-in Hydra Shield preference. Disabled by default and stored locally only. */

export const HYDRA_SHIELD_STORAGE_KEY = 'chm_hydra_shield_v1';
export const HYDRA_SHIELD_CHANGED_EVENT = 'chm-hydra-shield-changed';

export function isHydraShieldEnabled(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(HYDRA_SHIELD_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setHydraShieldEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(HYDRA_SHIELD_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Storage is optional; the feature simply stays off when unavailable.
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new Event(HYDRA_SHIELD_CHANGED_EVENT));
  }
}
