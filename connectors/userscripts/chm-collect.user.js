// ==UserScript==
// @name         CHM Collect
// @namespace    https://www.certified-handmade.com/collect
// @version      1.2.0
// @description  Adds mobile-friendly CHM Collect buttons on public HTTPS artwork pages. Opens the Collect confirmation screen; nothing is saved until you confirm.
// @author       cert0handmade
// @license      MIT
// @homepageURL  https://github.com/cert0handmade/certified-handmade-provenance
// @supportURL   https://github.com/cert0handmade/certified-handmade-provenance/issues
// @downloadURL  https://github.com/cert0handmade/certified-handmade-provenance/releases/download/chrome-collector-v1.4.1/chm-collect.user.js
// @updateURL    https://github.com/cert0handmade/certified-handmade-provenance/releases/download/chrome-collector-v1.4.1/chm-collect.user.js
// @match        https://www.deviantart.com/*
// @match        https://deviantart.com/*
// @match        https://fav.me/*
// @match        https://www.pixiv.net/*
// @match        https://pixiv.net/*
// @match        https://x.com/*
// @match        https://twitter.com/*
// @match        https://bsky.app/*
// @match        https://misskey.io/*
// @match        https://mastodon.social/*
// @match        https://www.artstation.com/*
// @match        https://www.behance.net/*
// @match        https://www.tumblr.com/*
// @match        https://www.instagram.com/*
// @exclude      https://chatgpt.com/c/*
// @exclude      https://chatgpt.com/g/*/c/*
// @exclude      https://chat.openai.com/c/*
// @exclude      https://chat.openai.com/g/*/c/*
// @exclude      https://claude.ai/chat/*
// @exclude      https://claude.ai/project/*/chat/*
// @exclude      https://gemini.google.com/app/*
// @exclude      https://grok.com/chat/*
// @exclude      https://x.com/i/grok/*
// @exclude      https://twitter.com/i/grok/*
// @exclude      https://chat.deepseek.com/a/chat/*
// @exclude      https://chat.deepseek.com/chat/*
// @exclude      https://copilot.microsoft.com/chats/*
// @exclude      https://poe.com/chat/*
// @exclude      https://www.perplexity.ai/search/*
// @run-at       document-idle
// @grant        none
// @noframes
// ==/UserScript==
(() => {
  'use strict';
  const BASE = 'https://www.certified-handmade.com'; // Change for self-hosting.
  const PANEL_ID = 'chm-collect-panel';
  const STYLE_ID = 'chm-collect-style';
  if (location.protocol !== 'https:' || location.origin === BASE) return;
  if (document.getElementById(PANEL_ID)) return;

  // iPadOS 13+ reports a desktop "MacIntel" user agent, so touch points have to
  // be part of the check.
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);

  const ja = /^ja\b/i.test(navigator.language || '');
  const labels = ja ? {
    add: 'CHMに追加',
    preview: 'プレビュー保存',
    hide: 'CHMボタンを隠す',
    addTitle: 'このページをCHM Collectの確認画面で開きます（自動保存しません）',
    previewTitle: 'このページのプレビュー画像URLも一緒に確認画面へ渡します',
    noPreview: 'プレビュー画像が見つかりませんでした。ページのみ開きます。',
  } : {
    add: 'Add to CHM',
    preview: 'Save preview',
    hide: 'Hide CHM buttons',
    addTitle: 'Open this page in the CHM Collect confirmation screen (nothing is saved automatically)',
    previewTitle: 'Pass this page’s preview image URL to the confirmation screen too',
    noPreview: 'No preview image found. Opening the page only.',
  };

  const PRIVATE_CHAT_PATHS = {
    'chatgpt.com': [/^\/c(?:\/|$)/i, /^\/g\/[^/]+\/c(?:\/|$)/i],
    'www.chatgpt.com': [/^\/c(?:\/|$)/i, /^\/g\/[^/]+\/c(?:\/|$)/i],
    'chat.openai.com': [/^\/c(?:\/|$)/i, /^\/g\/[^/]+\/c(?:\/|$)/i],
    'gemini.google.com': [/^\/app(?:\/|$)/i],
    'bard.google.com': [/^\/chat(?:\/|$)/i],
    'claude.ai': [/^\/chat(?:\/|$)/i, /^\/project\/[^/]+\/chat(?:\/|$)/i],
    'grok.com': [/^\/chat(?:\/|$)/i],
    'www.grok.com': [/^\/chat(?:\/|$)/i],
    'x.com': [/^\/i\/grok(?:\/|$)/i],
    'twitter.com': [/^\/i\/grok(?:\/|$)/i],
    'chat.deepseek.com': [/^\/a\/chat(?:\/|$)/i, /^\/chat(?:\/|$)/i],
    'copilot.microsoft.com': [/^\/chats(?:\/|$)/i],
    'poe.com': [/^\/chat(?:\/|$)/i],
    'www.poe.com': [/^\/chat(?:\/|$)/i],
    'perplexity.ai': [/^\/search(?:\/|$)/i],
    'www.perplexity.ai': [/^\/search(?:\/|$)/i],
    'you.com': [/^\/chat(?:\/|$)/i],
    'character.ai': [/^\/chat(?:\/|$)/i],
    'c.ai': [/^\/chat(?:\/|$)/i],
    'chat.mistral.ai': [/^\/chat(?:\/|$)/i],
    'meta.ai': [/^\/chat(?:\/|$)/i],
  };

  function isPrivateChatUrl(raw) {
    try {
      const url = new URL(raw);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
      const patterns = PRIVATE_CHAT_PATHS[url.hostname.toLowerCase()];
      return Boolean(patterns?.some(pattern => pattern.test(url.pathname)));
    } catch {
      return false;
    }
  }

  function isAllowedUrl(raw) {
    try {
      const url = new URL(raw);
      return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
        !isPrivateChatUrl(url.href);
    } catch {
      return false;
    }
  }

  function captureUrl(pageUrl, imageUrl) {
    const base = `${BASE}/collect#v=1&add=${encodeURIComponent(pageUrl)}`;
    return imageUrl ? `${base}&image=${encodeURIComponent(imageUrl)}` : base;
  }

  function openCapture(pageUrl, imageUrl) {
    const target = captureUrl(pageUrl, imageUrl);
    // Safari on iOS regularly refuses window.open() from injected scripts; it
    // can return a window object without ever showing a tab, which makes the
    // fallback below unreachable and the button look dead. Navigating the
    // current tab always works, and Back returns to the artwork page.
    if (isIOS) {
      location.assign(target);
      return;
    }
    const opened = window.open(target, '_blank');
    if (opened) {
      opened.opener = null;
    } else {
      location.assign(target);
    }
  }

  function extractPreview() {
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

  function resolvePreview(raw, pageUrl) {
    if (!raw) return '';
    try {
      const resolved = new URL(raw, pageUrl).href;
      if (!resolved.startsWith('https://') || resolved.length > 4096 || resolved === pageUrl) return '';
      return isAllowedUrl(resolved) ? resolved : '';
    } catch {
      return '';
    }
  }

  function addStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #${PANEL_ID} {
        position: fixed;
        right: calc(12px + env(safe-area-inset-right, 0px));
        /* iOS Safari draws its own compact toolbar over the bottom ~50-60px of
           the page and env(safe-area-inset-bottom) is 0 in a normal tab, so a
           12px offset puts the buttons underneath it and they cannot be tapped. */
        bottom: calc(${isIOS ? '72px' : '12px'} + env(safe-area-inset-bottom, 0px));
        z-index: 2147483647;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 8px;
        font: 600 14px/1.2 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      #${PANEL_ID} button {
        min-height: 44px;
        padding: 10px 14px;
        border: 1px solid rgba(0, 0, 0, .2);
        border-radius: 12px;
        background: #0b4f8a;
        color: #fff;
        font: inherit;
        cursor: pointer;
        box-shadow: 0 2px 10px rgba(0, 0, 0, .25);
      }
      #${PANEL_ID} button:hover { background: #09406f; }
      #${PANEL_ID} button:focus-visible { outline: 3px solid #041b38; outline-offset: 2px; }
      #${PANEL_ID} button[data-chm-secondary] { background: #fff; color: #074b95; border-color: #2866a7; }
      #${PANEL_ID} button[data-chm-secondary]:hover { background: #edf6ff; }
      #${PANEL_ID} button[data-chm-hide] {
        min-height: 44px;
        padding: 8px 12px;
        border-radius: 999px;
        background: rgba(0, 0, 0, .65);
        color: #fff;
        font-size: 12px;
      }
      #${PANEL_ID} [data-chm-status] {
        max-width: 240px;
        padding: 6px 10px;
        border-radius: 8px;
        background: rgba(0, 0, 0, .75);
        color: #fff;
        font-size: 12px;
        font-weight: 500;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function buildPanel() {
    const panel = document.createElement('div');
    panel.id = PANEL_ID;
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', 'CHM Collect');
    if (isIOS) panel.setAttribute('data-chm-ios', 'true');

    const status = document.createElement('div');
    status.setAttribute('data-chm-status', '');
    status.setAttribute('role', 'status');
    status.hidden = true;

    const add = document.createElement('button');
    add.type = 'button';
    add.textContent = labels.add;
    add.title = labels.addTitle;
    add.setAttribute('aria-label', labels.addTitle);
    add.addEventListener('click', () => {
      const pageUrl = location.href;
      if (!isAllowedUrl(pageUrl)) return;
      openCapture(pageUrl);
    });

    const preview = document.createElement('button');
    preview.type = 'button';
    preview.setAttribute('data-chm-secondary', '');
    preview.textContent = labels.preview;
    preview.title = labels.previewTitle;
    preview.setAttribute('aria-label', labels.previewTitle);
    preview.addEventListener('click', () => {
      const pageUrl = location.href;
      if (!isAllowedUrl(pageUrl)) return;
      const imageUrl = resolvePreview(extractPreview(), pageUrl);
      if (!imageUrl) {
        status.textContent = labels.noPreview;
        status.hidden = false;
        window.setTimeout(() => { status.hidden = true; }, 4000);
        openCapture(pageUrl);
        return;
      }
      openCapture(pageUrl, imageUrl);
    });

    const hide = document.createElement('button');
    hide.type = 'button';
    hide.setAttribute('data-chm-hide', '');
    hide.textContent = ja ? '隠す' : 'Hide';
    hide.title = labels.hide;
    hide.setAttribute('aria-label', labels.hide);
    hide.addEventListener('click', () => { panel.remove(); });

    panel.append(status, add, preview, hide);
    (document.body || document.documentElement).appendChild(panel);
  }

  addStyle();
  buildPanel();

  // One line so a user (or the Safari Web Inspector console) can tell the script
  // was injected at all. No page data, no identifiers, no network.
  try {
    console.info('[CHM Collect] ready', isIOS ? 'ios' : 'desktop');
  } catch {
    // Console access can be restricted; injection itself already succeeded.
  }
})();
