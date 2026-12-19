export const MAX_URL_BYTES = 4096;

const utf8 = new TextEncoder();

function bytes(s: string): number {
  return utf8.encode(s).length;
}

function isReservedIPv4(octets: number[]): boolean {
  const [a, b, c] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && c === 0) return true;
  if (a === 192 && b === 0 && c === 2) return true;
  if (a === 192 && b === 88 && c === 99) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true;
  return false;
}

function parseIPv4(s: string): number[] | null {
  const parts = s.split('.');
  if (parts.length !== 4) return null;
  const out: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith('0')) return null;
    const n = Number(part);
    if (n > 255) return null;
    out.push(n);
  }
  return out;
}

function parseIPv6(s: string): number[] | null {
  let str = s.toLowerCase();
  if (str.length === 0 || str.length > 45) return null;
  // Convert an embedded dotted IPv4 tail to two hextets.
  const lastColon = str.lastIndexOf(':');
  const tail = str.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = parseIPv4(tail);
    if (!v4) return null;
    str = `${str.slice(0, lastColon + 1)}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = str.split('::');
  if (halves.length > 2) return null;
  const parse = (part: string): number[] | null => {
    if (part === '') return [];
    const out: number[] = [];
    for (const piece of part.split(':')) {
      if (!/^[0-9a-f]{1,4}$/.test(piece)) return null;
      out.push(parseInt(piece, 16));
    }
    return out;
  };
  const head = parse(halves[0]);
  if (!head) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  const rest = parse(halves[1]);
  if (!rest) return null;
  const missing = 8 - head.length - rest.length;
  if (missing < 1) return null;
  return [...head, ...Array<number>(missing).fill(0), ...rest];
}

function isReservedIPv6(h: number[]): boolean {
  const first = h[0];
  const allZeroPrefix = (count: number) => h.slice(0, count).every((v) => v === 0);
  if (allZeroPrefix(8)) return true; // ::
  if (allZeroPrefix(7) && h[7] === 1) return true; // ::1
  if (allZeroPrefix(5) && h[5] === 0xffff) return true; // IPv4-mapped
  if (allZeroPrefix(6)) return true; // IPv4-compatible / reserved
  if (first === 0x0064 && h[1] === 0xff9b) return true; // NAT64 64:ff9b::/96
  if (first === 0x2001 && h[1] === 0x0000) return true; // Teredo
  if (first === 0x2001 && h[1] === 0x0db8) return true; // documentation
  if (first === 0x2001 && (h[1] & 0xfff0) === 0x0010) return true; // ORCHID
  if (first === 0x2001 && h[1] === 0x0002) return true; // benchmarking
  if ((first & 0xffc0) === 0xfe80) return true; // link-local
  if ((first & 0xffc0) === 0xfec0) return true; // site-local
  if ((first & 0xfe00) === 0xfc00) return true; // unique local
  if ((first & 0xff00) === 0xff00) return true; // multicast
  return false;
}

function isPublicHostname(hostname: string): boolean {
  if (!hostname) return false;
  if (hostname.startsWith('[') && hostname.endsWith(']')) {
    const v6 = parseIPv6(hostname.slice(1, -1));
    if (!v6) return false;
    return !isReservedIPv6(v6);
  }
  if (hostname.endsWith('.')) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(hostname)) {
    const v4 = parseIPv4(hostname);
    return v4 !== null && !isReservedIPv4(v4);
  }
  if (hostname.includes(':')) return false;
  if (!hostname.includes('.')) return false;
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.lan') ||
    hostname.endsWith('.home.arpa') ||
    hostname.endsWith('.intranet') ||
    hostname.endsWith('.corp')
  ) {
    return false;
  }
  return true;
}

/**
 * Strict HTTPS artwork page URL validator. Accepts query strings and fragments
 * (they can identify a work) but rejects credentials, non-default ports,
 * loopback/private/reserved IP literals, local hostnames and control characters.
 * No DNS resolution or network access is performed.
 */
export function pageUrl(raw: string): string {
  if (typeof raw !== 'string' || raw.length === 0 || bytes(raw) > MAX_URL_BYTES) {
    throw new Error('Invalid Collect URL');
  }
  if (/\s|\\/.test(raw)) throw new Error('Invalid Collect URL');
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) throw new Error('Invalid Collect URL');
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('Invalid Collect URL');
  }
  if (url.protocol !== 'https:') throw new Error('Invalid Collect URL');
  if (url.username || url.password || url.port) throw new Error('Invalid Collect URL');
  if (!isPublicHostname(url.hostname)) throw new Error('Invalid Collect URL');
  if (url.hostname.length > 253 || bytes(url.href) > MAX_URL_BYTES) throw new Error('Invalid Collect URL');
  return url.href;
}

const TRACKING = /^(?:utm_(?:source|medium|campaign|term|content|id|source_platform|creative_format|marketing_tactic)|fbclid|gclid|dclid|msclkid|twclid|igshid|mc_cid|mc_eid)$/i;
const PRIVATE_KEY = /(?:token|signature|password|passwd|secret|credential|session|apikey|accesskey|authorization|email|phone|^xamz|^xgoog|^(?:auth|jwt|sig|sign|key|keypairid|policy|expires|expiry|pwd|sid|code|oauth|hdnts|hdnea|hmac|hashkey|user|userid|uid|address|tel)$)/;

/** New captures and public images use a stricter policy than legacy page-only records. */
export function capturePageUrl(raw: string): string {
  const url = new URL(pageUrl(raw));
  // Keep functional parameters byte-for-byte (including escapes, order and repeated keys).
  if (url.search) {
    const kept = url.search.slice(1).split('&').filter(part => {
      const key = new URLSearchParams(part).keys().next().value;
      return !key || !TRACKING.test(key);
    });
    url.search = kept.join('&');
  }
  // Inspect SPA fragments and embedded query strings as well as the outer query.
  let decoded = url.pathname + url.search + url.hash;
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    throw new Error('Invalid Collect URL');
  }
  if (/[^/@\s]@[^/@\s]+\.[^/@\s]+/.test(decoded)) throw new Error('Invalid Collect URL');
  for (const part of decoded.split(/[?&#;]/)) {
    const key = part.split('=', 1)[0].toLowerCase().replace(/[^a-z0-9]/g, '');
    if (part.includes('=') && PRIVATE_KEY.test(key)) throw new Error('Invalid Collect URL');
  }
  return url.href;
}

const DEVIANTART_CDN_HOST = /^(?:images-)?wixmp-[a-z0-9]+\.wixmp\.com$/i;
const DEVIANTART_IMAGE_PATH = /^\/f\/[0-9a-f-]{36}\/[^/]+\.(?:jpe?g|png|gif|webp|avif|bmp|tiff?)(?:\/v1\/.+\.(?:jpe?g|png|gif|webp|avif|bmp|tiff?))?$/i;
const JWT_PART = /^[A-Za-z0-9_-]+$/;

function deviantArtTokenMatchesPath(token: string, pathname: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts.every(part => JWT_PART.test(part))) return false;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - base64.length % 4) % 4);
    const payload = JSON.parse(atob(padded)) as { aud?: unknown; obj?: unknown };
    if (!Array.isArray(payload.aud) || !payload.aud.includes('urn:service:image.operations')) return false;
    const entries = Array.isArray(payload.obj) ? payload.obj : [];
    const paths: string[] = [];
    for (const entry of entries) {
      const items = Array.isArray(entry) ? entry : [entry];
      for (const item of items) {
        if (item && typeof item === 'object' && typeof (item as { path?: unknown }).path === 'string' &&
            (item as { path: string }).path.length > 0) {
          paths.push((item as { path: string }).path);
        }
      }
    }
    return paths.some(path => pathname.startsWith(path));
  } catch {
    return false;
  }
}

function deviantArtImageUrl(raw: string): string | null {
  try {
    const url = new URL(pageUrl(raw));
    if (!DEVIANTART_CDN_HOST.test(url.hostname)) return null;
    if (!DEVIANTART_IMAGE_PATH.test(url.pathname)) return null;
    if (url.hash) return null;
    const params = [...url.searchParams.entries()];
    if (params.length !== 1 || params[0][0] !== 'token') return null;
    if (!deviantArtTokenMatchesPath(params[0][1], url.pathname)) return null;
    return url.href;
  } catch {
    return null;
  }
}

/**
 * Public image/media URL validator. Same policy as capturePageUrl, with one
 * narrow exception: DeviantArt's public CDN image URLs carry a signed `token`
 * query parameter that is required to load the image. Only known Wixmp CDN
 * hosts, image paths and tokens bound to that path are accepted.
 */
export function imageUrl(raw: string): string {
  try {
    return capturePageUrl(raw);
  } catch (error) {
    const deviant = deviantArtImageUrl(raw);
    if (deviant) return deviant;
    throw error;
  }
}

const PIXIV_HOSTS = new Set(['pixiv.net', 'www.pixiv.net']);
const PIXIV_ARTWORK_PATH = /^\/(?:(?:en|ja|zh|zh-tw|zh-cn|ko|fr|es|de)\/)?artworks\/(\d+)\/?$/;

/**
 * Derive Pixiv's public, official embed preview for an artwork page without
 * fetching the page. Only embeds an explicitly allowed host; it does not proxy
 * or bypass Pixiv's hotlink protections for original image files.
 */
export function pixivEmbedImage(page: string): string | null {
  try {
    const url = new URL(capturePageUrl(page));
    if (!PIXIV_HOSTS.has(url.hostname)) return null;
    const match = PIXIV_ARTWORK_PATH.exec(url.pathname);
    if (!match || match[1].length > 18) return null;
    return `https://embed.pixiv.net/decorate.php?illust_id=${match[1]}`;
  } catch {
    return null;
  }
}

const DEVIANTART_PAGE_HOSTS = new Set(['deviantart.com', 'www.deviantart.com', 'fav.me']);

/** True for public DeviantArt artwork pages and fav.me short links. */
export function isDeviantArtPage(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return false;
    return DEVIANTART_PAGE_HOSTS.has(url.hostname.toLowerCase()) ||
      url.hostname.toLowerCase().endsWith('.deviantart.com');
  } catch {
    return false;
  }
}

const PRIVATE_CHAT_PATHS: Record<string, RegExp[]> = {
  'chatgpt.com': [/^\/c(?:\/|$)/i, /^\/g\/[^/]+\/c(?:\/|$)/i],
  'www.chatgpt.com': [/^\/c(?:\/|$)/i, /^\/g\/[^/]+\/c(?:\/|$)/i],
  'chat.openai.com': [/^\/c(?:\/|$)/i, /^\/g\/[^/]+\/c(?:\/|$)/i],
  'gemini.google.com': [/^\/app(?:\/|$)/i],
  'bard.google.com': [/^\/chat(?:\/|$)/i],
  'claude.ai': [/^\/chat(?:\/|$)/i, /^\/project\/[^/]+\/chat(?:\/|$)/i],
  'grok.com': [/^\/chat(?:\/|$)/i],
  'www.grok.com': [/^\/chat(?:\/|$)/i],
  'x.com': [/^\/i\/grok(?:\/|$)/i],
  'twitter.com': [/^\/i\/grok(?:\/|$)/i],
  'chat.deepseek.com': [/^\/a\/chat(?:\/|$)/i, /^\/chat(?:\/|$)/i],
  'copilot.microsoft.com': [/^\/chats(?:\/|$)/i],
  'poe.com': [/^\/chat(?:\/|$)/i],
  'www.poe.com': [/^\/chat(?:\/|$)/i],
  'perplexity.ai': [/^\/search(?:\/|$)/i],
  'www.perplexity.ai': [/^\/search(?:\/|$)/i],
  'you.com': [/^\/chat(?:\/|$)/i],
  'character.ai': [/^\/chat(?:\/|$)/i],
  'c.ai': [/^\/chat(?:\/|$)/i],
  'chat.mistral.ai': [/^\/chat(?:\/|$)/i],
  'meta.ai': [/^\/chat(?:\/|$)/i],
};

/**
 * Known private AI chat URLs are excluded from automatic preview fetching.
 * Public share paths (/share/...) are intentionally left eligible.
 */
export function isPrivateChatUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    const patterns = PRIVATE_CHAT_PATHS[url.hostname.toLowerCase()];
    return Boolean(patterns?.some(pattern => pattern.test(url.pathname)));
  } catch {
    return false;
  }
}
