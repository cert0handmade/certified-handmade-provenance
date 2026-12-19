import { imageUrl, isPrivateChatUrl, pageUrl } from './url';

export const CAPTURE_VERSION = 1;
export const MAX_CAPTURE_FRAGMENT_BYTES = 16384;

export type CaptureParse =
  | { status: 'none' }
  | { status: 'valid'; url: string; imageUrl?: string }
  | { status: 'invalid'; reason: 'size' | 'format' | 'version' | 'duplicate' | 'unknown' | 'missing' | 'url' | 'image' };

const utf8 = new TextEncoder();

function decodePart(part: string): string | null {
  try {
    return decodeURIComponent(part);
  } catch {
    return null;
  }
}

/**
 * Parses a Capture Protocol v1 fragment (#v=1&add=<encoded URL>) or the legacy
 * #add=<encoded URL> form. Returns {status:'none'} for unrelated anchors so
 * existing in-page fragment routing keeps working.
 */
export function parseCaptureHash(hash: string): CaptureParse {
  if (typeof hash !== 'string' || !hash.startsWith('#') || hash.length === 1) return { status: 'none' };
  const fragment = hash.slice(1);
  if (utf8.encode(fragment).length > MAX_CAPTURE_FRAGMENT_BYTES) return { status: 'invalid', reason: 'size' };

  const rawParts = fragment.split('&');
  const rawKeys = rawParts.map((rawPart) => {
    const eq = rawPart.indexOf('=');
    return decodePart(eq < 0 ? rawPart : rawPart.slice(0, eq));
  });
  if (!rawKeys.includes('add') && !rawKeys.includes('v')) {
    // Malformed percent-encoding in an unrelated anchor is still not ours.
    if (rawKeys.some((key) => key === null)) return { status: 'none' };
    return { status: 'none' };
  }
  const pairs: Array<[string, string]> = [];
  for (const rawPart of rawParts) {
    const eq = rawPart.indexOf('=');
    if (eq < 0) return { status: 'invalid', reason: 'format' };
    const key = decodePart(rawPart.slice(0, eq));
    const value = decodePart(rawPart.slice(eq + 1));
    if (key === null || value === null) return { status: 'invalid', reason: 'format' };
    pairs.push([key, value]);
  }

  const keys = new Set(pairs.map(([key]) => key));
  if (!keys.has('add') && !keys.has('v')) return { status: 'none' };
  if (pairs.some(([key]) => key !== 'add' && key !== 'v' && key !== 'image')) {
    return { status: 'invalid', reason: 'unknown' };
  }
  if (new Set(pairs.map(([key]) => key)).size !== pairs.length) return { status: 'invalid', reason: 'duplicate' };

  const version = pairs.find(([key]) => key === 'v')?.[1];
  if (version !== undefined && version !== '1') return { status: 'invalid', reason: 'version' };
  const add = pairs.find(([key]) => key === 'add')?.[1];
  if (add === undefined || add.length === 0) return { status: 'invalid', reason: 'missing' };

  let url: string;
  try {
    url = pageUrl(add);
  } catch {
    return { status: 'invalid', reason: 'url' };
  }
  const image = pairs.find(([key]) => key === 'image')?.[1];
  if (image === undefined) return { status: 'valid', url };
  let normalizedImage: string;
  try {
    normalizedImage = imageUrl(image);
  } catch {
    return { status: 'invalid', reason: 'image' };
  }
  if (normalizedImage === url || isPrivateChatUrl(normalizedImage)) {
    return { status: 'invalid', reason: 'image' };
  }
  return { status: 'valid', url, imageUrl: normalizedImage };
}

/** Builds the Capture Protocol v1 URL for a configured Collect base URL. */
export function buildCaptureUrl(base: string, page: string, image?: string): string {
  const baseUrl = new URL(pageUrl(base));
  if (baseUrl.search || baseUrl.hash) throw new Error('Invalid Collect base URL');
  const target = pageUrl(page);
  let imageTarget: string | undefined;
  if (image !== undefined) {
    imageTarget = imageUrl(image);
    if (imageTarget === target || isPrivateChatUrl(imageTarget)) {
      throw new Error('Invalid Collect image URL');
    }
  }
  const path = baseUrl.pathname.replace(/\/+$/, '');
  return `${baseUrl.origin}${path}/collect#v=${CAPTURE_VERSION}&add=${encodeURIComponent(target)}` +
    (imageTarget ? `&image=${encodeURIComponent(imageTarget)}` : '');
}

/** Removes only the capture fragment while preserving the path and query. */
export function clearCaptureFragment(href: string): string {
  const url = new URL(href);
  url.hash = '';
  return url.href;
}
