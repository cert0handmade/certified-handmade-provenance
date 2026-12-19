import { createOutbox } from './outbox.js';
import { DEFAULT_GALLERY_ORIGIN, normalizeGalleryOrigin } from './gallery.js';
import {
  normalizeEnabledSites, originFromMatchPattern, siteMatchPattern, siteScriptId,
} from './site.js';

const local = chrome.storage.local;
const ready = local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
const readGalleryOrigin = async () => {
  await ready;
  const stored = (await local.get({ galleryOrigin: DEFAULT_GALLERY_ORIGIN })).galleryOrigin;
  return normalizeGalleryOrigin(stored) ?? DEFAULT_GALLERY_ORIGIN;
};
const send = createOutbox(chrome.runtime.id, async () => {
  await ready;
  return (await local.get({ queue: [] })).queue;
}, queue => local.set({ queue }), readGalleryOrigin);

async function setBadge(tabId, text) {
  try {
    await chrome.action.setBadgeText({ tabId, text });
  } catch { /* the tab may have been closed */ }
}

async function queuePage(message) {
  if (message.protocolVersion !== 1 || typeof message.requestId !== 'string' ||
      typeof message.tabId !== 'number' || typeof message.pageUrl !== 'string' ||
      typeof message.imageUrl !== 'string') throw new Error('Invalid page capture');
  const tab = await chrome.tabs.get(message.tabId);
  if (tab.url && tab.url !== message.pageUrl) throw new Error('Page changed');
  const result = await send({ type: 'CAPTURE', protocolVersion: 1, requestId: message.requestId,
    imageUrl: message.imageUrl }, {
    id: chrome.runtime.id, origin: new URL(message.pageUrl).origin, url: message.pageUrl, frameId: 0,
    documentId: 'page-' + crypto.randomUUID(), tab,
  });
  await setBadge(tab.id, result.pageOnly ? 'URL' : '+1');
  return result;
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type === 'PAGE_CAPTURE') {
    if (sender.id !== chrome.runtime.id || sender.tab) {
      respond({ type: 'ERROR', protocolVersion: 1, requestId: message?.requestId });
      return false;
    }
    queuePage(message).then(respond, () => respond({
      type: 'ERROR', protocolVersion: 1, requestId: message.requestId,
    }));
    return true;
  }
  send(message, sender).then(respond, () => respond({
    type: 'ERROR', protocolVersion: 1, requestId: message?.requestId,
  }));
  return true;
});

// Only inform the original document; never broadcast page or image URLs.
chrome.storage.onChanged.addListener(({ queue }, area) => {
  if (area !== 'local' || !queue?.newValue) return;
  const remaining = new Set(queue.newValue.map(row => row.item.captureId));
  for (const row of queue.oldValue ?? []) {
    if (!row.offered || row.owner.startsWith('menu-') || row.owner.startsWith('page-') || remaining.has(row.item.captureId)) continue;
    chrome.tabs.sendMessage(row.tabId, {
      type: 'SAVED', protocolVersion: 1, requestId: crypto.randomUUID(), captureId: row.item.captureId,
    }, { documentId: row.owner }).catch(() => {}); // tab closed or navigated
  }
});

function createContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'chm', contexts: ['image', 'video'], documentUrlPatterns: ['https://*/*'],
      title: chrome.i18n.getMessage('contextMenuTitle') || 'Collect in CHM',
    });
  });
}

async function reconcileSites() {
  await ready;
  const { enabledSites = [] } = await local.get({ enabledSites: [] });
  const sites = normalizeEnabledSites(enabledSites);
  const next = [];
  for (const origin of sites) {
    const pattern = siteMatchPattern(origin);
    const hasPermission = await chrome.permissions.contains({ origins: [pattern] }).catch(() => false);
    if (!hasPermission) {
      await chrome.scripting.unregisterContentScripts({ ids: [siteScriptId(origin)] }).catch(() => {});
      continue;
    }
    const id = siteScriptId(origin);
    let registered = false;
    try {
      const [script] = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
      registered = Boolean(script);
    } catch { /* ignore */ }
    if (!registered) {
      try {
        await chrome.scripting.registerContentScripts([{
          id, matches: [pattern], js: ['overlay.js'], runAt: 'document_idle',
        }]);
        registered = true;
      } catch { /* ignore */ }
    }
    if (registered) next.push(origin);
    else await chrome.permissions.remove({ origins: [pattern] }).catch(() => {});
  }
  if (next.length !== sites.length) await local.set({ enabledSites: next });
}

chrome.permissions.onRemoved.addListener(async ({ origins }) => {
  try {
    if (!origins?.length) return;
    const removed = new Set(origins.map(originFromMatchPattern).filter(Boolean));
    if (!removed.size) return;
    await ready;
    const { enabledSites = [] } = await local.get({ enabledSites: [] });
    const sites = normalizeEnabledSites(enabledSites);
    const next = sites.filter(origin => !removed.has(origin));
    if (next.length !== sites.length) await local.set({ enabledSites: next });
    for (const origin of removed) {
      await chrome.scripting.unregisterContentScripts({ ids: [siteScriptId(origin)] }).catch(() => {});
    }
  } catch { /* best-effort cleanup */ }
});

chrome.runtime.onInstalled.addListener(() => {
  createContextMenu();
  void reconcileSites().catch(() => {});
});
chrome.runtime.onStartup.addListener(() => {
  createContextMenu();
  void reconcileSites().catch(() => {});
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'chm' || info.frameId || !tab?.id || !info.pageUrl) return;
  const { pageUrl, srcUrl } = info;
  const tabId = tab.id;
  try {
    const result = await send({ type: 'CAPTURE', protocolVersion: 1, requestId: crypto.randomUUID(),
      imageUrl: srcUrl?.startsWith('https:') && srcUrl.length <= 4096 ? srcUrl : '' }, {
      id: chrome.runtime.id, origin: new URL(pageUrl).origin, url: pageUrl, frameId: 0,
      documentId: 'menu-' + crypto.randomUUID(), tab,
    });
    await setBadge(tabId, result.pageOnly ? 'URL' : '+1');
  } catch { await setBadge(tabId, '!'); }
});
