import { hostMatchesAnyDomain, parseHostname } from '../../core/security/hostMatch';

/**
 * Support / commission platform labels.
 *
 * Matching runs against the parsed hostname only, so a link whose path or query
 * merely mentions a platform (`https://example.invalid/?next=ko-fi.com`) is
 * never mislabelled. Order matters: the first matching entry wins.
 */
export const SUPPORT_PLATFORM_LABELS: ReadonlyArray<{
  domains: readonly string[];
  label: string;
}> = [
  { domains: ['ko-fi.com'], label: 'Ko-fi' },
  { domains: ['patreon.com'], label: 'Patreon' },
  { domains: ['subscribestar.com', 'subscribestar.adult'], label: 'SubscribeStar' },
  { domains: ['fanbox.cc'], label: 'FANBOX' },
  { domains: ['fantia.jp'], label: 'Fantia' },
  { domains: ['booth.pm'], label: 'BOOTH' },
  { domains: ['skeb.jp'], label: 'Skeb' },
  { domains: ['skima.jp'], label: 'SKIMA' },
  { domains: ['coconala.com'], label: 'ココナラ' },
  { domains: ['tsunagu.cloud'], label: 'つなぐ' },
  { domains: ['ci-en.net', 'ci-en.dlsite.com'], label: 'Ci-en' },
  { domains: ['dlsite.com'], label: 'DLsite' },
  { domains: ['suzuri.jp'], label: 'SUZURI' },
  { domains: ['vgen.co'], label: 'VGen' },
  { domains: ['buymeacoffee.com'], label: 'Buy Me a Coffee' },
  { domains: ['gumroad.com'], label: 'Gumroad' },
  { domains: ['boosty.to'], label: 'Boosty' },
  { domains: ['throne.com'], label: 'Throne' },
  { domains: ['artistree.io'], label: 'Artistree' },
  { domains: ['ofuse.me'], label: 'OFUSE' },
  { domains: ['doneru.jp'], label: 'Doneru' },
];

/** Human-readable platform label for a support link, or `Support` when unknown. */
export function supportPlatformLabel(url: string): string {
  const host = parseHostname(url);
  if (!host) return 'Support';
  const matched = SUPPORT_PLATFORM_LABELS.find((entry) =>
    hostMatchesAnyDomain(host, entry.domains),
  );
  return matched?.label ?? 'Support';
}
