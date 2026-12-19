/**
 * Runs inside the active tab through chrome.scripting.executeScript.
 * Keep this function self-contained: it is serialized and cannot reference
 * imports or variables from the popup module.
 */
export function extractPagePreview(expectedOrigin) {
  if (location.origin !== expectedOrigin) return '';
  let bestVideo = null;
  for (const video of document.querySelectorAll('video')) {
    const rect = video.getBoundingClientRect();
    const area = rect.width * rect.height;
    if (area < 120 * 120) continue;
    const sources = [
      video.currentSrc, video.src,
      ...[...video.querySelectorAll('source')].map(source => source.src),
    ];
    for (const source of sources) {
      if (typeof source !== 'string' || !source.startsWith('https://')) continue;
      try {
        const url = new URL(source);
        const format = url.searchParams.get('format')?.toLowerCase();
        if (!/\.(?:mp4|m4v|webm|mov|ogv)$/i.test(url.pathname) &&
            !['mp4', 'm4v', 'webm', 'mov', 'ogv'].includes(format)) continue;
        if (!bestVideo || area > bestVideo.area) bestVideo = { source, area };
      } catch { /* ignore malformed media URLs */ }
    }
  }
  if (bestVideo) return bestVideo.source;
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
    const element = document.querySelector(selector);
    const value = element?.getAttribute('content') ?? element?.getAttribute('href') ?? '';
    if (value.trim()) return value.trim();
  }
  const posters = [...document.querySelectorAll('video[poster]')]
    .map(video => {
      const rect = video.getBoundingClientRect();
      return { src: video.getAttribute('poster') ?? '', area: rect.width * rect.height };
    })
    .filter(item => item.src && item.area >= 120 * 120)
    .sort((a, b) => b.area - a.area);
  if (posters[0]) return posters[0].src;
  return '';
}
