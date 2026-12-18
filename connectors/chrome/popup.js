import { capturePageUrl, isPrivateChatUrl } from './url.js';
import { DEFAULT_GALLERY_ORIGIN, normalizeGalleryOrigin } from './gallery.js';

const msg = (key, substitutions) => chrome.i18n.getMessage(key, substitutions) || key;
document.documentElement.lang = msg('localeCode');
document.documentElement.dir = msg('textDirection') === 'rtl' ? 'rtl' : 'ltr';

const info = document.querySelector('#info');
const manual = document.querySelector('#manual');
const pageSave = document.querySelector('#page');
const pageActions = document.querySelector('#page-actions');
const gallerySync = document.querySelector('#gallery-sync');
const sync = document.querySelector('#sync');
const syncHelp = document.querySelector('#sync-help');
const gallery = document.querySelector('#gallery');
const galleryNote = document.querySelector('#gallery-note');
const galleryHeading = document.querySelector('#gallery-heading');
const galleryMode = document.querySelector('#gallery-mode');
const galleryModeLabel = document.querySelector('#gallery-mode-label');
const galleryOfficial = document.querySelector('#gallery-mode-official');
const gallerySelf = document.querySelector('#gallery-mode-self');
const galleryInput = document.querySelector('#gallery-origin');
const galleryInputLabel = document.querySelector('#gallery-origin-label');
const saveGallery = document.querySelector('#save-gallery');
const galleryStatus = document.querySelector('#gallery-status');

document.title = msg('extensionName');
document.querySelector('#title').textContent = msg('extensionName');
gallery.textContent = msg('openGallery');
galleryNote.textContent = msg('galleryNote');
manual.textContent = msg('showOnPage');
pageSave.textContent = msg('savePagePreview');
document.querySelector('#help').textContent = msg('help');
galleryHeading.textContent = msg('gallerySettings');
galleryModeLabel.textContent = msg('galleryLocation');
galleryOfficial.textContent = msg('galleryModeOfficial');
gallerySelf.textContent = msg('galleryModeSelf');
galleryInputLabel.textContent = msg('gallerySelfUrl');
saveGallery.textContent = msg('useGallery');
sync.textContent = msg('sync');
syncHelp.textContent = msg('syncHelp');

async function readGalleryOrigin() {
  const stored = (await chrome.storage.local.get({ galleryOrigin: DEFAULT_GALLERY_ORIGIN })).galleryOrigin;
  return normalizeGalleryOrigin(stored) ?? DEFAULT_GALLERY_ORIGIN;
}

function parseUrl(raw) {
  try { return new URL(raw); } catch { return null; }
}

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || typeof tab.url !== 'string') throw new Error();
  const configuredOrigin = await readGalleryOrigin();
  const raw = parseUrl(tab.url);
  if (!raw) throw new Error();
  const origin = normalizeGalleryOrigin(raw.origin);
  if (raw.pathname === '/collect' && origin &&
      (origin === configuredOrigin || origin === DEFAULT_GALLERY_ORIGIN)) {
    if (origin !== configuredOrigin) {
      info.textContent = msg('galleryNotConfigured');
      return;
    }
    gallerySync.hidden = false;
    info.textContent = msg('syncStatus');
    const injectRelay = () => chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['relay.js'] });
    sync.onclick = async () => {
      sync.disabled = true;
      try {
        await injectRelay();
        info.textContent = msg('syncStatus');
      } catch {
        info.textContent = msg('syncFailed');
      } finally {
        sync.disabled = false;
      }
    };
    try {
      await injectRelay();
    } catch {
      info.textContent = msg('syncFailed');
    }
    return;
  }

  if (isPrivateChatUrl(tab.url)) {
    info.textContent = msg('privateChat');
    return;
  }
  const url = new URL(capturePageUrl(tab.url));
  info.textContent = url.hostname;
  pageActions.hidden = false;
  const failed = () => { info.textContent = msg('failedAccess'); };
  const inject = async () => {
    const current = await chrome.tabs.get(tab.id);
    if (current.url && new URL(current.url).origin !== url.origin) throw new Error();
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['overlay.js'] });
    window.close();
  };
  manual.onclick = () => inject().catch(failed);
  pageSave.onclick = async () => {
    pageSave.disabled = true;
    try {
      const [injection] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        args: [url.origin],
        func: (expectedOrigin) => {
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
        },
      });
      const rawPreview = injection?.result;
      if (typeof rawPreview !== 'string' || !rawPreview) {
        info.textContent = msg('noPreview');
        return;
      }
      const current = await chrome.tabs.get(tab.id);
      const pageUrl = current.url || tab.url;
      if (new URL(pageUrl).origin !== url.origin) throw new Error();
      const result = await chrome.runtime.sendMessage({
        type: 'PAGE_CAPTURE', protocolVersion: 1, requestId: crypto.randomUUID(),
        tabId: tab.id, pageUrl, imageUrl: new URL(rawPreview, pageUrl).href,
      });
      if (result?.type !== 'QUEUED') throw new Error();
      info.textContent = result.pageOnly ? msg('pageOnlyQueued') : msg('queued');
    } catch {
      info.textContent = msg('previewFailed');
    } finally {
      pageSave.disabled = false;
    }
  };
}

function updateGalleryInputVisibility() {
  const selfHosted = galleryMode.value === 'self';
  galleryInput.hidden = !selfHosted;
  galleryInputLabel.hidden = !selfHosted;
}

galleryMode.onchange = updateGalleryInputVisibility;

async function loadGallerySettings() {
  const current = await readGalleryOrigin();
  galleryMode.value = current === DEFAULT_GALLERY_ORIGIN ? 'official' : 'self';
  galleryInput.value = current === DEFAULT_GALLERY_ORIGIN ? '' : current;
  updateGalleryInputVisibility();
  galleryStatus.textContent = msg('galleryStatusCurrent', [current]);
}

saveGallery.onclick = async () => {
  saveGallery.disabled = true;
  try {
    const chosen = galleryMode.value === 'official'
      ? DEFAULT_GALLERY_ORIGIN
      : normalizeGalleryOrigin(galleryInput.value);
    if (!chosen) {
      galleryStatus.textContent = msg('galleryStatusInvalid');
      return;
    }
    await chrome.storage.local.set({ galleryOrigin: chosen });
    galleryMode.value = chosen === DEFAULT_GALLERY_ORIGIN ? 'official' : 'self';
    galleryInput.value = chosen === DEFAULT_GALLERY_ORIGIN ? '' : chosen;
    updateGalleryInputVisibility();
    galleryStatus.textContent = msg('galleryStatusSaved', [chosen]);
  } catch {
    galleryStatus.textContent = msg('galleryStatusSaveFailed');
  } finally {
    saveGallery.disabled = false;
  }
};

gallery.onclick = async () => {
  const galleryOrigin = await readGalleryOrigin();
  await chrome.tabs.create({ url: `${galleryOrigin}/collect` });
};

loadGallerySettings().catch(() => {
  galleryStatus.textContent = msg('galleryStatusLoadFailed');
});

init().catch(() => {
  info.textContent = msg('infoUnavailable');
});
