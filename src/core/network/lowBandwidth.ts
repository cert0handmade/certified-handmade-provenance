/**
 * Adaptive Low-Bandwidth / Dial-up ("Lite") Mode detector and controller.
 *
 * Automatically activates when the browser reports a constrained connection
 * (Data-Saver, slow-2g, 2g, or downlink < 0.25 Mbps) or when explicitly toggled
 * via `?lite=1` or `localStorage`. On fast connections this stays completely
 * inactive so normal users keep the full visual and PWA experience.
 */

export type LowBandwidthPreference = 'auto' | 'on' | 'off';

export interface NetworkConnectionLike {
  saveData?: boolean;
  effectiveType?: string;
  downlink?: number;
  addEventListener?: (type: 'change', listener: () => void) => void;
  removeEventListener?: (type: 'change', listener: () => void) => void;
}

export const LOW_BANDWIDTH_STORAGE_KEY = 'chm_low_bandwidth_mode';
export const LOW_BANDWIDTH_DOWNLINK_THRESHOLD_MBPS = 0.25;

const SLOW_EFFECTIVE_TYPES = new Set(['slow-2g', '2g']);

export function getNavigatorConnection(
  nav: Navigator | undefined = typeof navigator !== 'undefined' ? navigator : undefined,
): NetworkConnectionLike | null {
  if (!nav) return null;
  const candidate = (nav as Navigator & { connection?: NetworkConnectionLike }).connection;
  return candidate && typeof candidate === 'object' ? candidate : null;
}

export function isConnectionConstrained(connection: NetworkConnectionLike | null): boolean {
  if (!connection) return false;
  if (connection.saveData === true) return true;
  if (typeof connection.effectiveType === 'string' && SLOW_EFFECTIVE_TYPES.has(connection.effectiveType)) {
    return true;
  }
  if (
    typeof connection.downlink === 'number' &&
    Number.isFinite(connection.downlink) &&
    connection.downlink > 0 &&
    connection.downlink < LOW_BANDWIDTH_DOWNLINK_THRESHOLD_MBPS
  ) {
    return true;
  }
  return false;
}

export function parseLiteQueryParam(search: string): LowBandwidthPreference | null {
  try {
    const params = new URLSearchParams(search);
    const raw = params.get('lite');
    if (raw === '1' || raw === 'true' || raw === 'on') return 'on';
    if (raw === '0' || raw === 'false' || raw === 'off') return 'off';
    if (raw === 'auto') return 'auto';
  } catch {
    // ignore malformed query strings
  }
  return null;
}

export function getLowBandwidthPreference(): LowBandwidthPreference {
  if (typeof window !== 'undefined') {
    const queryPref = parseLiteQueryParam(window.location.search);
    if (queryPref) return queryPref;
  }
  try {
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem(LOW_BANDWIDTH_STORAGE_KEY) : null;
    if (stored === 'on' || stored === 'off' || stored === 'auto') {
      return stored;
    }
  } catch {
    // ignore storage access errors in restricted contexts
  }
  return 'auto';
}

export function isLowBandwidthMode(
  connection: NetworkConnectionLike | null = getNavigatorConnection(),
  preference: LowBandwidthPreference = getLowBandwidthPreference(),
): boolean {
  if (preference === 'on') return true;
  if (preference === 'off') return false;
  return isConnectionConstrained(connection);
}

export function applyLowBandwidthDocumentFlag(active: boolean): void {
  if (typeof document === 'undefined' || !document.documentElement) return;
  if (active) {
    document.documentElement.dataset.chmLite = 'true';
  } else {
    delete document.documentElement.dataset.chmLite;
  }
}

export function setLowBandwidthPreference(pref: LowBandwidthPreference): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      if (pref === 'auto') {
        localStorage.removeItem(LOW_BANDWIDTH_STORAGE_KEY);
      } else {
        localStorage.setItem(LOW_BANDWIDTH_STORAGE_KEY, pref);
      }
    }
  } catch {
    // ignore storage errors
  }
  const active = isLowBandwidthMode(getNavigatorConnection(), pref);
  applyLowBandwidthDocumentFlag(active);
  return active;
}

export function getAdaptiveTimeoutMs(baseMs: number, active: boolean = isLowBandwidthMode()): number {
  if (!active) return baseMs;
  return Math.min(30_000, Math.round(baseMs * 2.5));
}

export function initLowBandwidthMode(): () => void {
  if (typeof window !== 'undefined') {
    const queryPref = parseLiteQueryParam(window.location.search);
    if (queryPref) {
      setLowBandwidthPreference(queryPref);
    }
  }

  const update = () => {
    applyLowBandwidthDocumentFlag(isLowBandwidthMode());
  };

  update();

  const conn = getNavigatorConnection();
  if (conn && typeof conn.addEventListener === 'function') {
    conn.addEventListener('change', update);
    return () => {
      conn.removeEventListener?.('change', update);
    };
  }
  return () => undefined;
}
