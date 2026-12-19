import { capturePageUrl, isPrivateChatUrl } from './url.js';
import { DEFAULT_GALLERY_ORIGIN, normalizeGalleryOrigin } from './gallery.js';
import { extractPagePreview } from './page-preview.js';

const msg = (key, substitutions) => chrome.i18n.getMessage(key, substitutions) || key;
document.documentElement.lang = msg('localeCode');
document.documentElement.dir = msg('textDirection') === 'rtl' ? 'rtl' : 'ltr';

const info = document.querySelector('#info');
const siteSection = document.querySelector('#site-section');
const siteToggle = document.querySelector('#site-toggle');
const siteToggleLabel = document.querySelector('#site-toggle-label');
const siteToggleState = document.querySelector('#site-toggle-state');
const siteToggleHelp = document.querySelector('#site-toggle-help');
const pageSave = document.querySelector('#page');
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
pageSave.textContent = msg('savePagePreview');
galleryHeading.textContent = msg('gallerySettings');
galleryModeLabel.textContent = msg('galleryLocation');
galleryOfficial.textContent = msg('galleryModeOfficial');
gallerySelf.textContent = msg('galleryModeSelf');
galleryInputLabel.textContent = msg('gallerySelfUrl');
saveGallery.textContent = msg('useGallery');
sync.textContent = msg('sync');
syncHelp.textContent = msg('syncHelp');
siteToggleHelp.textContent = msg('siteToggleHelp');

async function readGalleryOrigin() {
  const stored = (await chrome.storage.local.get({ galleryOrigin: DEFAULT_GALLERY_ORIGIN })).galleryOrigin;
  return normalizeGalleryOrigin(stored) ?? DEFAULT_GALLERY_ORIGIN;
}

function parseUrl(raw) {
  try { return new URL(raw); } catch { return null; }
}

function galleryTabFor(tab, configuredOrigin) {
  const raw = parseUrl(tab.url);
  if (!raw || raw.pathname !== '/collect') return null;
  const origin = normalizeGalleryOrigin(raw.origin);
  if (!origin || (origin !== configuredOrigin && origin !== DEFAULT_GALLERY_ORIGIN)) return null;
  return { origin, configured: origin === configuredOrigin };
}

async function injectOverlay(tabId, expectedOrigin) {
  const current = await chrome.tabs.get(tabId);
  if (current.url && new URL(current.url).origin !== expectedOrigin) throw new Error();
  await chrome.scripting.executeScript({ target: { tabId }, files: ['overlay.js'] });
}

async function injectRelay(tabId, expectedOrigin) {
  const current = await chrome.tabs.get(tabId);
  if (!current.url) throw new Error();
  const raw = new URL(current.url);
  if (raw.origin !== expectedOrigin || raw.pathname !== '/collect') throw new Error();
  await chrome.scripting.executeScript({ target: { tabId }, files: ['relay.js'] });
}

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || typeof tab.url !== 'string') throw new Error();
  const configuredOrigin = await readGalleryOrigin();
  const galleryTab = galleryTabFor(tab, configuredOrigin);
  if (galleryTab) {
    if (!galleryTab.configured) {
      info.textContent = msg('galleryNotConfigured');
      return;
    }
    gallerySync.hidden = false;
    info.textContent = msg('syncStatus');
    const inject = () => injectRelay(tab.id, galleryTab.origin);
    sync.onclick = async () => {
      sync.disabled = true;
      try {
        await inject();
        info.textContent = msg('syncStatus');
      } catch {
        info.textContent = msg('syncFailed');
      } finally {
        sync.disabled = false;
      }
    };
    try {
      await inject();
    } catch {
      info.textContent = msg('syncFailed');
    }
    return;
  }

  if (isPrivateChatUrl(tab.url)) {
    info.textContent = msg('privateChat');
    return;
  }

  const page = new URL(capturePageUrl(tab.url));
  const siteOrigin = page.origin;
  const host = page.hostname;
  info.textContent = host;
  siteSection.hidden = false;
  siteToggleLabel.textContent = msg('siteToggleLabel', [host]);
  siteToggleHelp.textContent = msg('siteToggleHelp');
  siteToggleState.textContent = msg('siteToggleOff');

  pageSave.onclick = async () => {
    pageSave.disabled = true;
    try {
      const [injection] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        args: [siteOrigin],
        func: extractPagePreview,
      });
      const rawPreview = injection?.result;
      if (typeof rawPreview !== 'string' || !rawPreview) {
        info.textContent = msg('noPreview');
        return;
      }
      const current = await chrome.tabs.get(tab.id);
      const pageUrl = current.url || tab.url;
      if (new URL(pageUrl).origin !== siteOrigin) throw new Error();
      let imageUrl = '';
      try {
        const resolved = new URL(rawPreview, pageUrl).href;
        if (resolved.startsWith('https://') && resolved.length <= 4096 && resolved !== pageUrl) {
          imageUrl = resolved;
        }
      } catch { /* queue the page only */ }
      const result = await chrome.runtime.sendMessage({
        type: 'PAGE_CAPTURE', protocolVersion: 1, requestId: crypto.randomUUID(),
        tabId: tab.id, pageUrl, imageUrl,
      });
      if (result?.type !== 'QUEUED') throw new Error();
      info.textContent = result.pageOnly ? msg('pageOnlyQueued') : msg('queued');
    } catch {
      info.textContent = msg('previewFailed');
    } finally {
      pageSave.disabled = false;
    }
  };

  let siteBusy = false;

  const setToggle = (on) => {
    siteToggle.setAttribute('aria-checked', String(on));
    siteToggleState.textContent = msg(on ? 'siteToggleOn' : 'siteToggleOff');
  };
  const setBusy = (busy) => {
    siteBusy = busy;
    siteToggle.disabled = busy;
    siteToggle.setAttribute('aria-busy', String(busy));
    if (busy) siteToggleState.textContent = msg('siteToggleBusy');
  };
  const overlayRunning = async () => {
    try {
      const [result] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => Boolean(globalThis.chmOverlay),
      });
      return Boolean(result?.result);
    } catch {
      return false;
    }
  };
  const stopOverlay = () => chrome.tabs.sendMessage(tab.id, {
    type: 'STOP', protocolVersion: 1, requestId: crypto.randomUUID(),
  }).catch(() => {});

  siteToggle.onclick = async () => {
    if (siteBusy) return;
    const previous = siteToggle.getAttribute('aria-checked') === 'true';
    const next = !previous;
    setBusy(true);
    try {
      if (next) {
        await injectOverlay(tab.id, siteOrigin);
        setToggle(true);
        info.textContent = msg('siteEnabled', [host]);
      } else {
        await stopOverlay();
        setToggle(false);
        info.textContent = msg('siteDisabled', [host]);
      }
    } catch {
      setToggle(previous);
      info.textContent = msg('siteToggleFailed');
    } finally {
      setBusy(false);
    }
  };

  setBusy(true);
  setToggle(await overlayRunning().catch(() => false));
  setBusy(false);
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
  try {
    const galleryOrigin = await readGalleryOrigin();
    await chrome.tabs.create({ url: `${galleryOrigin}/collect` });
  } catch {
    galleryStatus.textContent = msg('galleryStatusLoadFailed');
  }
};

loadGallerySettings().catch(() => {
  galleryStatus.textContent = msg('galleryStatusLoadFailed');
});

init().catch(() => {
  info.textContent = msg('infoUnavailable');
});
