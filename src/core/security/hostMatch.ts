/**
 * Hostname matching used for platform detection and link labelling.
 *
 * Comparing raw URL strings is unsafe: `https://example.invalid/?next=twitter.com`
 * and `https://twitter.com.attacker.invalid/` both contain the substring
 * "twitter.com", so a substring check labels an unrelated or hostile link as
 * that platform (CWE-20, js/incomplete-url-substring-sanitization).
 *
 * Always parse the URL first, then compare whole hostname labels so that
 * `pixiv.net` matches `pixiv.net`, `www.pixiv.net` and `accounts.pixiv.net`,
 * but never `evil-pixiv.net` or `pixiv.net.attacker.invalid`.
 */

const MAX_HOSTNAME_LENGTH = 253;

/** Lowercased hostname without trailing dots or a single leading `www.`. */
export function normalizeHostname(hostname: string): string {
  let host = hostname.trim().toLowerCase();
  while (host.endsWith('.')) {
    host = host.slice(0, -1);
  }
  if (host.startsWith('www.')) {
    host = host.slice(4);
  }
  return host;
}

/**
 * Parsed, normalized hostname of an absolute http(s) URL, or `undefined` when
 * the input is not a URL with a usable hostname. Scheme-less input such as
 * `ko-fi.com/me` is treated as https, matching the profile URL sanitizer.
 */
export function parseHostname(rawUrl: string): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;

  let parsed: URL | undefined;
  try {
    parsed = new URL(trimmed);
  } catch {
    try {
      parsed = new URL(`https://${trimmed}`);
    } catch {
      return undefined;
    }
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
  const hostname = parsed.hostname;
  if (!hostname || hostname.length > MAX_HOSTNAME_LENGTH) return undefined;
  return normalizeHostname(hostname);
}

/**
 * True when `host` is exactly `domain` or a subdomain of it. Labels are compared
 * as whole strings, so lookalike domains and embedded hosts never match.
 */
export function hostMatchesDomain(host: string, domain: string): boolean {
  const normalizedHost = normalizeHostname(host);
  const normalizedDomain = normalizeHostname(domain);
  if (!normalizedHost || !normalizedDomain) return false;

  const hostLabels = normalizedHost.split('.');
  const domainLabels = normalizedDomain.split('.');
  if (domainLabels.length > hostLabels.length) return false;

  const offset = hostLabels.length - domainLabels.length;
  return domainLabels.every((label, index) => label === hostLabels[offset + index]);
}

/** True when `host` matches at least one of `domains`. */
export function hostMatchesAnyDomain(host: string, domains: readonly string[]): boolean {
  return domains.some((domain) => hostMatchesDomain(host, domain));
}

/** First hostname label (`pixiv` for `www.pixiv.net`); empty when unparsable. */
export function hostFirstLabel(host: string): string {
  const normalized = normalizeHostname(host);
  const firstDot = normalized.indexOf('.');
  return firstDot === -1 ? normalized : normalized.slice(0, firstDot);
}
