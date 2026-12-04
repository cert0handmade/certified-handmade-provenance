/**
 * URL safety guard for creator websites and SNS links.
 *
 * Policy (simplified): accept any ordinary https:// URL unless it is
 * demonstrably harmful.
 *
 * Blocked:
 * - non-HTTPS, raw IPs, localhost, embedded credentials, punycode homographs
 * - URL shorteners that hide the destination
 * - piracy / cyberlocker hosts and warez-style labels
 * - adult-content platforms, adult host labels and adult path/query markers
 * - gambling / spam host labels
 * - direct executable / archive dropper URLs
 * - non-default ports, malformed DNS names, oversized URLs
 *
 * Everything else — personal sites, portfolios, commission pages, profile
 * pages, Japanese hand-drawn commerce platforms — is allowed. This is a
 * deny-list, not a whitelist, by design.
 */

const BLOCKED_SHORTENER_HOSTS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'v.gd',
  'buff.ly',
  'cutt.ly',
  'rb.gy',
  'shorturl.at',
  'rebrand.ly',
  'lnkd.in',
  'tiny.cc',
  'adf.ly',
  'bc.vc',
  'ouo.io',
  'shrinkme.io',
  's.id',
  'x.gd',
]);

const BLOCKED_PIRACY_HOSTS = new Set([
  'mega.nz',
  'mega.co.nz',
  'rapidgator.net',
  'uploaded.net',
  'nitroflare.com',
  'katfile.com',
  'mexashare.com',
  'fikper.com',
  'ddownload.com',
  'turbobit.net',
  'hitfile.net',
  'uploadgig.com',
  '1fichier.com',
  'mediafire.com',
  '4shared.com',
  'zippyshare.com',
  'anonfiles.com',
  'bayfiles.com',
  'gofile.io',
  'pixeldrain.com',
  'terabox.com',
  'doodstream.com',
  'streamtape.com',
  'voe.sx',
  'mixdrop.co',
  'upstream.to',
  'filemoon.sx',
  'mp4upload.com',
  'nyaa.si',
  '1337x.to',
  'rarbg.to',
  'thepiratebay.org',
]);

const PIRACY_HOST_LABELS = new Set([
  'warez',
  'torrent',
  'crack',
  'keygen',
  'nulled',
  'pirate',
  'piracy',
]);

const BLOCKED_ADULT_HOSTS = new Set([
  'pornhub.com',
  'xvideos.com',
  'xnxx.com',
  'xhamster.com',
  'redtube.com',
  'youporn.com',
  'spankbang.com',
  'eporner.com',
  'beeg.com',
  'txxx.com',
  'hanime.tv',
  'nhentai.net',
  'e-hentai.org',
  'exhentai.org',
  'fakku.net',
  'hitomi.la',
  'rule34.xxx',
  'gelbooru.com',
  'danbooru.donmai.us',
  'e621.net',
  'sankakucomplex.com',
  'onlyfans.com',
  'fansly.com',
  'chaturbate.com',
  'stripchat.com',
  'cam4.com',
  'bongacams.com',
  'livejasmin.com',
  'manyvids.com',
  'kink.com',
  'brazzers.com',
  'realitykings.com',
  'bangbros.com',
  'naughtyamerica.com',
  'adultfriendfinder.com',
  'f95zone.to',
  'javlibrary.com',
  'javbus.com',
  'missav.com',
  '18comic.vip',
  'hentaihaven.xxx',
  'pururin.io',
]);

const ADULT_HOST_LABELS = new Set([
  'porn',
  'xxx',
  'hentai',
  'adult',
  'r18',
  'r-18',
  'ero',
  'eroge',
  'nsfw',
]);

const ADULT_ROUTE =
  /(?:^|\/)(?:porn|xxx|hentai|adult|r18|r-18|ero|eroge|nsfw)(?:\/|$)|[?&](?:adult|r18|r-18|nsfw)=(?:1|true|yes)/i;

const SPAM_HOST_LABELS = new Set([
  'casino',
  'betting',
  'forex',
  'pharmacy',
  'viagra',
  'paydayloan',
]);

const DANGEROUS_PATH_EXTENSIONS = [
  '.exe',
  '.msi',
  '.bat',
  '.cmd',
  '.ps1',
  '.sh',
  '.apk',
  '.dmg',
  '.pkg',
  '.scr',
  '.vbs',
  '.jar',
  '.iso',
  '.dll',
  '.zip',
  '.rar',
  '.7z',
  '.tar',
  '.gz',
  '.lnk',
  '.hta',
];

const MAX_URL_LENGTH = 2048;

export interface UrlValidationResult {
  ok: boolean;
  normalizedUrl?: string;
  reasonJa?: string;
  reasonEn?: string;
}

function normalizeHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/\.+$/, '');
}

function hostMatchesDomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function isIpOrLocalHost(hostname: string): boolean {
  if (hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    return true;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) {
    return true;
  }
  if (hostname.includes(':') || hostname.startsWith('[')) {
    return true;
  }
  return false;
}

function isValidDnsHost(host: string): boolean {
  if (!host.includes('.') || host.length > 253) return false;
  const labels = host.split('.');
  if (labels.length < 2) return false;
  for (const label of labels) {
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) return false;
  }
  // A TLD is never all-numeric; this also rejects decimal/hex IP forms.
  return /^[a-z]{2,63}$/.test(labels[labels.length - 1]);
}

function reject(reasonJa: string, reasonEn: string): { error: UrlValidationResult } {
  return { error: { ok: false, reasonJa, reasonEn } };
}

function validateBaseSafeHttpsUrl(raw: string): { url?: URL; error?: UrlValidationResult } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return reject('URLを入力してください。', 'Please enter a URL.');
  }
  if (trimmed.length > MAX_URL_LENGTH) {
    return reject('URLが長すぎます。', 'URL is too long.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return reject(`URLの形式が正しくありません: ${trimmed}`, `Invalid URL format: ${trimmed}`);
  }

  if (parsed.protocol !== 'https:') {
    return reject(
      `安全のため https:// で始まるURLのみ登録できます: ${trimmed}`,
      `Only https:// URLs are allowed for security: ${trimmed}`,
    );
  }

  if (parsed.username || parsed.password) {
    return reject(
      `認証情報を含む不審なURLは登録できません: ${trimmed}`,
      `URLs containing embedded credentials are blocked: ${trimmed}`,
    );
  }

  if (parsed.port && parsed.port !== '443') {
    return reject(
      `HTTPSの標準ポート以外は登録できません: ${trimmed}`,
      `Non-default HTTPS ports are not allowed: ${trimmed}`,
    );
  }

  const host = normalizeHostname(parsed.hostname);
  if (!host || isIpOrLocalHost(host)) {
    return reject(
      `IPアドレスやローカルURLは登録できません: ${trimmed}`,
      `IP addresses and local URLs are not allowed: ${trimmed}`,
    );
  }

  if (!isValidDnsHost(host)) {
    return reject(
      `ホスト名が不正です: ${trimmed}`,
      `Hostname is not a valid public DNS name: ${trimmed}`,
    );
  }

  if (host.split('.').some((label) => label.startsWith('xn--'))) {
    return reject(
      `なりすまし防止のためPunycodeドメインは登録できません: ${trimmed}`,
      `Punycode/IDN homograph domains are blocked: ${trimmed}`,
    );
  }

  if (BLOCKED_SHORTENER_HOSTS.has(host)) {
    return reject(
      `短縮URL (${host}) はマルウェア誘導防止のため登録できません。直接のURLを入力してください。`,
      `URL shorteners (${host}) are blocked to prevent hidden redirects. Use the direct URL.`,
    );
  }

  const piracyHost = [...BLOCKED_PIRACY_HOSTS].find((domain) => hostMatchesDomain(host, domain));
  if (piracyHost || host.split('.').some((label) => PIRACY_HOST_LABELS.has(label))) {
    return reject(
      `海賊版・ファイル共有系のサイト (${host}) は登録できません。`,
      `Piracy/file-sharing hosts (${host}) are not allowed.`,
    );
  }

  const adultHost = [...BLOCKED_ADULT_HOSTS].find((domain) => hostMatchesDomain(host, domain));
  if (adultHost) {
    return reject(
      `アダルトサイト (${host}) へのリンクは登録できません。`,
      `Links to adult-content platforms (${host}) are not allowed.`,
    );
  }

  if (host.split('.').some((label) => ADULT_HOST_LABELS.has(label))) {
    return reject(
      `アダルト関連のドメイン (${host}) は登録できません。`,
      `Adult-related domains (${host}) are not allowed.`,
    );
  }

  if (ADULT_ROUTE.test(`${parsed.pathname}${parsed.search}`)) {
    return reject(
      'アダルト関連のパス・クエリを含むURLは登録できません。',
      'URLs with adult-content markers in the path or query are not allowed.',
    );
  }

  if (host.split('.').some((label) => SPAM_HOST_LABELS.has(label))) {
    return reject(
      `スパム・ギャンブル関連のドメイン (${host}) は登録できません。`,
      `Spam/gambling-related domains (${host}) are not allowed.`,
    );
  }

  const lowerPath = parsed.pathname.toLowerCase();
  if (DANGEROUS_PATH_EXTENSIONS.some((ext) => lowerPath.endsWith(ext))) {
    return reject(
      `実行ファイルや圧縮ファイルへの直接リンクは登録できません: ${trimmed}`,
      `Direct links to executables or archives are blocked: ${trimmed}`,
    );
  }

  parsed.hostname = host;
  return { url: parsed };
}

/**
 * Retained name for callers that add SNS links. The policy is now the same
 * for every URL: allow it unless it is harmful.
 */
export function validateTrustedSnsUrl(raw: string): UrlValidationResult {
  const base = validateBaseSafeHttpsUrl(raw);
  if (base.error || !base.url) return base.error!;
  return { ok: true, normalizedUrl: base.url.toString() };
}

/**
 * Retained name for callers that add personal websites / portfolio links.
 * Any safe, non-harmful https URL is accepted.
 */
export function validateTrustedWebsiteUrl(raw: string): UrlValidationResult {
  const base = validateBaseSafeHttpsUrl(raw);
  if (base.error || !base.url) return base.error!;
  return { ok: true, normalizedUrl: base.url.toString() };
}
