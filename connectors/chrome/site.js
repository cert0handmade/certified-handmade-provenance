export const SITE_SCRIPT_PREFIX = 'chm-site-';

/** Returns the HTTPS origin for a public page URL, or null for unsupported URLs. */
export function siteOriginFromUrl(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.port) return null;
    if (!url.hostname || url.hostname.endsWith('.')) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function siteHostFromOrigin(origin) {
  try {
    return new URL(origin).hostname;
  } catch {
    return '';
  }
}

export function siteMatchPattern(origin) {
  return `${origin}/*`;
}

export function siteScriptId(origin) {
  const host = siteHostFromOrigin(origin);
  return `${SITE_SCRIPT_PREFIX}${host.replace(/[^a-z0-9.-]/gi, '_')}`;
}

export function originFromMatchPattern(pattern) {
  if (typeof pattern !== 'string' || !pattern.endsWith('/*')) return null;
  try {
    const url = new URL(pattern.slice(0, -2));
    if (url.protocol !== 'https:' || url.port || url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** Keeps only canonical HTTPS origins; malformed or duplicate entries are dropped. */
export function normalizeEnabledSites(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const raw of value) {
    if (typeof raw !== 'string') continue;
    let url;
    try {
      url = new URL(raw);
    } catch {
      continue;
    }
    if (url.protocol !== 'https:' || url.port || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash) continue;
    if (!url.hostname || url.hostname.endsWith('.') || url.hostname.includes('*')) continue;
    if (!out.includes(url.origin)) out.push(url.origin);
  }
  return out.slice(0, 100);
}

export function withSiteEnabled(enabledSites, origin, enabled) {
  const sites = normalizeEnabledSites(enabledSites).filter(site => site !== origin);
  if (enabled) sites.push(origin);
  return sites;
}
