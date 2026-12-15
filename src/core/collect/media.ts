export type MediaKind = 'image' | 'gif' | 'video';

const VIDEO_EXTENSION = /\.(?:mp4|m4v|webm|mov|ogv)$/i;
const GIF_EXTENSION = /\.gif$/i;
const VIDEO_FORMATS = new Set(['mp4', 'm4v', 'webm', 'mov', 'ogv']);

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
