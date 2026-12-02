/** Opt-in Hydra Shield preference. Session-scoped and off by default. */

export const HYDRA_SHIELD_STORAGE_KEY = 'chm_hydra_shield_v1';
export const HYDRA_SHIELD_CHANGED_EVENT = 'chm-hydra-shield-changed';

// Older builds stored an opt-in in localStorage, so it survived browser
// restarts. Hydra Shield is experimental: clear that legacy flag once and keep
// the opt-in scoped to the current tab/session.
if (typeof localStorage !== 'undefined') {
  try {
    localStorage.removeItem(HYDRA_SHIELD_STORAGE_KEY);
  } catch {
    // ignore unavailable storage
  }
}

function sessionStore(): Storage | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

export function isHydraShieldEnabled(): boolean {
  const storage = sessionStore();
  if (!storage) return false;
  try {
    return storage.getItem(HYDRA_SHIELD_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setHydraShieldEnabled(enabled: boolean): void {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(HYDRA_SHIELD_STORAGE_KEY);
    } catch {
      // ignore unavailable storage
    }
  }
  const storage = sessionStore();
  if (storage) {
    try {
      storage.setItem(HYDRA_SHIELD_STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // Storage is optional; the feature simply stays off when unavailable.
    }
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new Event(HYDRA_SHIELD_CHANGED_EVENT));
  }
}
