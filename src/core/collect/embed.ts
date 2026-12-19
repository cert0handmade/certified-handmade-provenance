import { parseNoteUrl } from './preview';
import { capturePageUrl, imageUrl as normalizeImageUrl, isPrivateChatUrl, pixivEmbedImage } from './url';

const MAX_JSON_BYTES = 256 * 1024;
const MAX_HTML_BYTES = 512 * 1024;
const TIMEOUT_MS = 12_000;

export type EmbedImage = {
  imageUrl: string;
  provider: 'Pixiv' | 'Misskey' | 'Mastodon' | 'Bluesky' | 'YouTube' | 'Page metadata';
};

type JsonObject = Record<string, unknown>;

function object(value: unknown): JsonObject | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : null;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function safeImage(raw: unknown, base: string, page: string): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const resolved = new URL(raw.trim(), base).href;
    const normalized = normalizeImageUrl(resolved);
    return normalized && normalized !== page ? normalized : null;
  } catch {
    return null;
  }
}

async function fetchLimited(url: string, init: RequestInit, limit: number): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      ...init,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('Preview unavailable');
    const reader = response.body?.getReader();
    if (!reader) {
      const text = await response.text();
      if (new TextEncoder().encode(text).length > limit) throw new Error('Preview too large');
      return text;
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new Error('Preview too large');
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder().decode(bytes);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url: string, init: RequestInit = {}): Promise<unknown> {
  return JSON.parse(await fetchLimited(url, init, MAX_JSON_BYTES));
}

function pageBase(raw: string): URL | null {
  try {
    return new URL(capturePageUrl(raw));
  } catch {
    return null;
  }
}

async function misskeyImage(page: URL): Promise<string | null> {
  const target = parseNoteUrl(page.href);
  if (!target) return null;
  const data = await fetchJson(`https://${target.host}/api/notes/show`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ noteId: target.noteId }),
  });
  const files = list(object(data)?.files);
  for (const value of files) {
    const file = object(value);
    if (!file) continue;
    const type = typeof file.type === 'string' ? file.type : '';
    if (type && !type.startsWith('image/')) continue;
    const found = safeImage(file.thumbnailUrl, page.href, page.href) ??
      safeImage(file.url, page.href, page.href);
    if (found) return found;
  }
  return null;
}

function mastodonStatusId(page: URL): string | null {
  const match = /^\/@[^/]+\/(\d+)\/?$/.exec(page.pathname) ??
    /^\/users\/[^/]+\/statuses\/(\d+)\/?$/.exec(page.pathname);
  return match?.[1] ?? null;
}

async function mastodonImage(page: URL): Promise<string | null> {
  const id = mastodonStatusId(page);
  if (!id) return null;
  const data = await fetchJson(`https://${page.host}/api/v1/statuses/${id}`, {
    headers: { Accept: 'application/json' },
  });
  for (const value of list(object(data)?.media_attachments)) {
    const media = object(value);
    if (!media || media.type !== 'image') continue;
    const found = safeImage(media.preview_url, page.href, page.href) ??
      safeImage(media.url, page.href, page.href);
    if (found) return found;
  }
  return null;
}

function blueskyPost(page: URL): { actor: string; rkey: string } | null {
  if (page.hostname !== 'bsky.app') return null;
  const match = /^\/profile\/([^/]+)\/post\/([^/]+)\/?$/.exec(page.pathname);
  if (!match) return null;
  return { actor: decodeURIComponent(match[1]), rkey: match[2] };
}

async function blueskyImage(page: URL): Promise<string | null> {
  const target = blueskyPost(page);
  if (!target) return null;
  let did = target.actor;
  if (!did.startsWith('did:')) {
    const resolved = await fetchJson(`https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(target.actor)}`);
    const resolvedDid = object(resolved)?.did;
    if (typeof resolvedDid !== 'string') return null;
    did = resolvedDid;
  }
  const uri = `at://${did}/app.bsky.feed.post/${target.rkey}`;
  const data = await fetchJson(`https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?uri=${encodeURIComponent(uri)}&depth=0`);
  const post = object(object(data)?.thread)?.post;
  for (const value of list(object(object(post)?.embed)?.images)) {
    const image = object(value);
    if (!image) continue;
    const found = safeImage(image.thumb, page.href, page.href) ??
      safeImage(image.fullsize, page.href, page.href);
    if (found) return found;
  }
  return null;
}

function youtubeImage(page: URL): string | null {
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'].includes(page.hostname)) return null;
  const id = page.hostname === 'youtu.be'
    ? /^\/([A-Za-z0-9_-]{11})(?:\/|$)/.exec(page.pathname)?.[1]
    : /^\/shorts\/([A-Za-z0-9_-]{11})(?:\/|$)/.exec(page.pathname)?.[1] ??
      /^\/live\/([A-Za-z0-9_-]{11})(?:\/|$)/.exec(page.pathname)?.[1] ??
      /^\/embed\/([A-Za-z0-9_-]{11})(?:\/|$)/.exec(page.pathname)?.[1] ??
      page.searchParams.get('v')?.match(/^[A-Za-z0-9_-]{11}$/)?.[0];
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
}

function pageMetadataImage(html: string, page: string): string | null {
  if (typeof DOMParser === 'undefined') return null;
  const document = new DOMParser().parseFromString(html, 'text/html');
  const selectors = [
    'meta[property="og:image"]',
    'meta[property="og:image:secure_url"]',
    'meta[property="og:image:url"]',
    'meta[name="og:image"]',
    'meta[property="og:video:image"]',
    'meta[name="twitter:image"]',
    'meta[property="twitter:image"]',
    'meta[name="twitter:image:src"]',
    'meta[property="twitter:player:image"]',
    'meta[itemprop="image"]',
    'link[rel="image_src"]',
  ];
  for (const selector of selectors) {
    for (const element of document.querySelectorAll(selector)) {
      const raw = element.getAttribute('content') ?? element.getAttribute('href') ?? '';
      const found = safeImage(raw, page, page);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Resolve one image preview URL from an explicitly chosen public artwork page.
 * Uses only public endpoints and page metadata; no credentials or CHM proxy.
 * A site must permit CORS, otherwise the optional Collector can read the page's
 * image metadata under user-granted site access.
 */
export async function fetchEmbedImage(rawUrl: string): Promise<EmbedImage> {
  const page = pageBase(rawUrl);
  if (!page) throw new Error('Invalid Collect URL');
  if (isPrivateChatUrl(page.href)) throw new Error('Private chat preview disabled');
  const pixiv = pixivEmbedImage(page.href);
  if (pixiv) return { imageUrl: pixiv, provider: 'Pixiv' };
  const youtube = youtubeImage(page);
  if (youtube) return { imageUrl: youtube, provider: 'YouTube' };

  if (parseNoteUrl(page.href)) {
    const misskey = await misskeyImage(page);
    if (misskey) return { imageUrl: misskey, provider: 'Misskey' };
    throw new Error('No image preview available');
  }

  if (mastodonStatusId(page)) {
    const mastodon = await mastodonImage(page);
    if (mastodon) return { imageUrl: mastodon, provider: 'Mastodon' };
    throw new Error('No image preview available');
  }

  if (blueskyPost(page)) {
    const bluesky = await blueskyImage(page);
    if (bluesky) return { imageUrl: bluesky, provider: 'Bluesky' };
    throw new Error('No image preview available');
  }

  const html = await fetchLimited(page.href, { headers: { Accept: 'text/html' } }, MAX_HTML_BYTES);
  const metadata = pageMetadataImage(html, page.href);
  if (metadata) return { imageUrl: metadata, provider: 'Page metadata' };
  throw new Error('No image preview available');
}
