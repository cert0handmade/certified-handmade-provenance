export const DEFAULT_GALLERY_ORIGIN = 'https://www.certified-handmade.com';

/**
 * Gallery deployments are origins, never arbitrary paths. Public deployments
 * must use HTTPS; HTTP is accepted only for local self-hosted development.
 */
export function normalizeGalleryOrigin(raw) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.pathname !== '/' && url.pathname !== '') return null;
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return null;
  if (!url.hostname || url.hostname.includes('*')) return null;
  return url.origin;
}

export function galleryHostPermission(origin) {
  const url = new URL(origin);
  return `${url.protocol}//${url.hostname}/*`;
}

export function galleryContentPattern(origin) {
  const url = new URL(origin);
  return `${url.protocol}//${url.hostname}/collect*`;
}
