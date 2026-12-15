import { capturePageUrl, isPrivateChatUrl } from './url.js';
import {
  DEFAULT_GALLERY_ORIGIN, galleryContentPattern, galleryHostPermission, normalizeGalleryOrigin,
} from './gallery.js';

const ja = chrome.i18n.getUILanguage().startsWith('ja');
document.documentElement.lang = ja ? 'ja' : 'en';
const info = document.querySelector('#info');
const manual = document.querySelector('#manual');
const pageSave = document.querySelector('#page');
const site = document.querySelector('#site');
const gallery = document.querySelector('#gallery');
const galleryHeading = document.querySelector('#gallery-heading');
const galleryMode = document.querySelector('#gallery-mode');
const galleryModeLabel = document.querySelector('#gallery-mode-label');
const galleryOfficial = document.querySelector('#gallery-mode-official');
const gallerySelf = document.querySelector('#gallery-mode-self');
const galleryInput = document.querySelector('#gallery-origin');
const galleryInputLabel = document.querySelector('#gallery-origin-label');
const saveGallery = document.querySelector('#save-gallery');
const galleryStatus = document.querySelector('#gallery-status');
gallery.textContent = ja ? 'ギャラリーを開く' : 'Open gallery';
gallery.onclick = async () => {
  const galleryOrigin = await readGalleryOrigin();
  await chrome.tabs.create({ url: `${galleryOrigin}/collect` });
};
manual.textContent = ja ? 'このページだけに付箋を表示' : 'Show on this page';
pageSave.textContent = ja ? 'このページのプレビューを保存' : 'Save page preview';
document.querySelector('#help').textContent = ja ? '自動表示には、このサイトの読み取り権限が必要です。' : 'Showing buttons automatically requires access to this site.';
galleryHeading.textContent = ja ? 'ギャラリー設定' : 'Gallery settings';
galleryModeLabel.textContent = ja ? 'ギャラリーの場所' : 'Gallery location';
galleryOfficial.textContent = ja ? '公式（certified-handmade.com）' : 'Official (certified-handmade.com)';
gallerySelf.textContent = ja ? 'セルフホスト' : 'Self-hosted';
galleryInputLabel.textContent = ja ? 'セルフホストのURL' : 'Self-hosted URL';
saveGallery.textContent = ja ? 'このギャラリーを使う' : 'Use this gallery';

async function readGalleryOrigin() {
  const stored = (await chrome.storage.local.get({ galleryOrigin: DEFAULT_GALLERY_ORIGIN })).galleryOrigin;
  return normalizeGalleryOrigin(stored) ?? DEFAULT_GALLERY_ORIGIN;
}

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const configuredOrigin = await readGalleryOrigin();
  const url = new URL(capturePageUrl(tab.url));
  if (url.hostname.includes('*') ||
      (url.pathname === '/collect' && [configuredOrigin, DEFAULT_GALLERY_ORIGIN].includes(url.origin))) throw new Error();
  if (isPrivateChatUrl(url.href)) {
    info.textContent = ja ? '非公開チャットはプレビュー取得対象外です。' : 'Private chats are excluded from preview capture.';
    throw new Error();
  }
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
  galleryStatus.textContent = ja ? `現在: ${current}` : `Current: ${current}`;
}

saveGallery.onclick = async () => {
  saveGallery.disabled = true;
  try {
    const chosen = galleryMode.value === 'official'
      ? DEFAULT_GALLERY_ORIGIN
      : normalizeGalleryOrigin(galleryInput.value);
    if (!chosen) {
      galleryStatus.textContent = ja
        ? 'HTTPSのギャラリーURLを入力してください（httpはlocalhostのみ）。'
        : 'Enter an HTTPS gallery URL (HTTP is allowed only for localhost).';
      return;
    }
    if (chosen !== DEFAULT_GALLERY_ORIGIN) {
      const permission = galleryHostPermission(chosen);
      if (!await chrome.permissions.contains({ origins: [permission] }) &&
          !await chrome.permissions.request({ origins: [permission] })) {
        galleryStatus.textContent = ja
          ? 'このドメインへのアクセス許可が必要です。'
          : 'Access to this domain is required.';
        return;
      }
      await chrome.scripting.unregisterContentScripts({ ids: ['chm-gallery'] }).catch(() => {});
      await chrome.scripting.registerContentScripts([{
        id: 'chm-gallery', matches: [galleryContentPattern(chosen)], js: ['relay.js'], runAt: 'document_start',
      }]);
    } else {
      await chrome.scripting.unregisterContentScripts({ ids: ['chm-gallery'] }).catch(() => {});
    }
    await chrome.storage.local.set({ galleryOrigin: chosen });
    galleryMode.value = chosen === DEFAULT_GALLERY_ORIGIN ? 'official' : 'self';
    galleryInput.value = chosen === DEFAULT_GALLERY_ORIGIN ? '' : chosen;
    updateGalleryInputVisibility();
    galleryStatus.textContent = ja ? `保存しました: ${chosen}` : `Saved: ${chosen}`;
  } catch {
    galleryStatus.textContent = ja ? 'ギャラリーの設定を保存できませんでした。' : 'Could not save the gallery setting.';
  } finally {
    saveGallery.disabled = false;
  }
};

loadGallerySettings().catch(() => {
  galleryStatus.textContent = ja ? 'ギャラリー設定を読み込めませんでした。' : 'Could not load gallery settings.';
});

init().catch(() => {
  info.textContent = ja ? '公開 HTTPS 作品ページで利用できます。' : 'Available on public HTTPS artwork pages.';
});
