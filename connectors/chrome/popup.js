import { capturePageUrl } from './url.js';
import { origin } from './outbox.js';

const ja = chrome.i18n.getUILanguage().startsWith('ja');
document.documentElement.lang = ja ? 'ja' : 'en';
const info = document.querySelector('#info');
const manual = document.querySelector('#manual');
const pageSave = document.querySelector('#page');
const site = document.querySelector('#site');
const gallery = document.querySelector('#gallery');
gallery.textContent = ja ? 'ギャラリーを開く' : 'Open gallery';
gallery.onclick = () => chrome.tabs.create({ url: `${origin}/collect` });
manual.textContent = ja ? 'このページだけに付箋を表示' : 'Show on this page';
pageSave.textContent = ja ? 'このページのプレビューを保存' : 'Save page preview';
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
  pageSave.onclick = async () => {
    pageSave.disabled = true;
    try {
      const [injection] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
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
      const raw = injection?.result;
      if (typeof raw !== 'string' || !raw) {
        info.textContent = ja ? 'このページにプレビュー画像が見つかりません。' : 'No preview image found on this page.';
        return;
      }
      const current = await chrome.tabs.get(tab.id);
      if (new URL(current.url).origin !== url.origin) throw new Error();
      const result = await chrome.runtime.sendMessage({
        type: 'PAGE_CAPTURE', protocolVersion: 1, requestId: crypto.randomUUID(),
        tabId: tab.id, pageUrl: current.url, imageUrl: new URL(raw, current.url).href,
      });
      if (result?.type !== 'QUEUED') throw new Error();
      info.textContent = result.pageOnly
        ? (ja
          ? '画像URLは安全な公開URLとして保存できませんでした。作品ページのみ登録しました。'
          : 'The image URL was not stored as a safe public URL; only the artwork page was queued.')
        : (ja
          ? 'キューに登録しました。ギャラリーを開いて保存してください。'
          : 'Queued. Open the gallery to save it.');
    } catch {
      info.textContent = ja ? 'ページのプレビューを保存できませんでした。' : 'Could not save the page preview.';
    } finally {
      pageSave.disabled = false;
    }
  };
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
