import { createOutbox } from './outbox.js';

const local = chrome.storage.local;
const ready = local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
const send = createOutbox(chrome.runtime.id, async () => {
  await ready;
  return (await local.get({ queue: [] })).queue;
}, queue => local.set({ queue }));

chrome.runtime.onMessage.addListener((message, sender, respond) => {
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
    if (!row.offered || row.owner.startsWith('menu-') || remaining.has(row.item.captureId)) continue;
    chrome.tabs.sendMessage(row.tabId, {
      type: 'SAVED', protocolVersion: 1, requestId: crypto.randomUUID(), captureId: row.item.captureId,
    }, { documentId: row.owner }).catch(() => {}); // tab closed or navigated
  }
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'chm', contexts: ['image'], documentUrlPatterns: ['https://*/*'],
    title: chrome.i18n.getUILanguage().startsWith('ja') ? 'CHMに収集' : 'Collect in CHM' });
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
    await chrome.action.setBadgeText({ tabId, text: result.pageOnly ? 'URL' : '+1' });
  } catch { await chrome.action.setBadgeText({ tabId, text: '!' }); }
});
