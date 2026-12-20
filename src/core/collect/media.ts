export type MediaKind = 'image' | 'gif' | 'video';

const VIDEO_EXTENSION = /\.(?:mp4|m4v|webm|mov|ogv)$/i;
const GIF_EXTENSION = /\.gif$/i;
const VIDEO_FORMATS = new Set(['mp4', 'm4v', 'webm', 'mov', 'ogv']);
const X_HOSTS = new Set(['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com']);
const X_STATUS_PATH = /^\/[^/]+\/status\/(\d+)/i;
const X_VIDEO_THUMB_PATH = /^\/(?:ext_tw_video_thumb|amplify_video_thumb|tweet_video_thumb)\//i;

/** Classify a stored media URL without issuing a network request. */
export function mediaKind(src: string): MediaKind {
  try {
    const url = new URL(src);
    const format = url.searchParams.get('format')?.toLowerCase();
    if (VIDEO_EXTENSION.test(url.pathname) || (format !== undefined && VIDEO_FORMATS.has(format))) return 'video';
    if (GIF_EXTENSION.test(url.pathname) || format === 'gif') return 'gif';
  } catch {
    // Invalid values are handled by the display component's error state.
  }
  return 'image';
}

/** Extract a numeric X/Twitter status ID from a post URL, or null if not an X status URL. */
export function xStatusId(pageUrl: string): string | null {
  try {
    const url = new URL(pageUrl);
    if (!X_HOSTS.has(url.hostname.toLowerCase())) return null;
    const match = X_STATUS_PATH.exec(url.pathname);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

/** True when a pbs.twimg.com URL is a static thumbnail for an X video or GIF. */
export function isXVideoThumbnail(src: string): boolean {
  try {
    const url = new URL(src);
    return url.hostname.toLowerCase() === 'pbs.twimg.com' && X_VIDEO_THUMB_PATH.test(url.pathname);
  } catch {
    return false;
  }
}
