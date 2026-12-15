import { capturePageUrl } from './url.js';
import { origin } from './outbox.js';

const ja = chrome.i18n.getUILanguage().startsWith('ja');
document.documentElement.lang = ja ? 'ja' : 'en';
const info = document.querySelector('#info');
const manual = document.querySelector('#manual');
const site = document.querySelector('#site');
const gallery = document.querySelector('#gallery');
gallery.textContent = ja ? 'ギャラリーを開く' : 'Open gallery';
gallery.onclick = () => chrome.tabs.create({ url: `${origin}/collect` });
manual.textContent = ja ? 'このページだけに付箋を表示' : 'Show on this page';
document.querySelector('#help').textContent = ja ? '自動表示には、このサイトの読み取り権限が必要です。' : 'Showing buttons automatically requires access to this site.';

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = new URL(capturePageUrl(tab.url));
  if (url.origin === origin || url.hostname.includes('*')) throw new Error();
  const id = `chm-${url.hostname}`;
  const matches = [`${url.origin}/*`];
  const [registered] = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
  const files = ['overlay.js'];
  info.textContent = url.hostname;
  document.querySelector('section').hidden = false;
  site.textContent = registered ? (ja ? 'このサイトで停止' : 'Stop on this site')
    : (ja ? 'このサイトで自動表示' : 'Always show on this site');
  const failed = () => { info.textContent = ja ? '表示できません。権限を確認し再試行してください。' : 'Check site access and try again.'; };
  const inject = async () => {
    const current = await chrome.tabs.get(tab.id);
    if (new URL(current.url).origin !== url.origin) throw new Error();
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files });
    window.close();
  };
  manual.onclick = () => inject().catch(failed);
  site.onclick = async () => {
    try {
      if (registered) {
        await chrome.scripting.unregisterContentScripts({ ids: [id] });
        const tabs = await chrome.tabs.query({ url: matches });
        await Promise.all(tabs.map(t => chrome.tabs.sendMessage(t.id, {
          type: 'STOP', protocolVersion: 1, requestId: crypto.randomUUID(),
        }).catch(() => {})));
        await chrome.permissions.remove({ origins: matches });
        window.close();
      } else {
        if (!await chrome.permissions.request({ origins: matches })) return failed();
        await chrome.scripting.registerContentScripts([{ id, matches, js: files }]);
        await inject();
      }
    } catch { failed(); }
  };
}

init().catch(() => {
  info.textContent = ja ? '公開 HTTPS 作品ページで利用できます。' : 'Available on public HTTPS artwork pages.';
});
