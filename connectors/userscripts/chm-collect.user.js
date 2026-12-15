// ==UserScript==
// @name         CHM Collect button (opt-in)
// @namespace    https://www.certified-handmade.com/collect
// @version      1.0.0
// @description  Adds a small button on explicitly matched HTTPS pages that opens the CHM Collect confirmation screen. No storage, no background requests, no DOM reading.
// @match        https://misskey.io/notes/*
// @run-at       document-idle
// @grant        none
// @noframes
// ==/UserScript==
(() => {
  'use strict';
  const BASE = 'https://www.certified-handmade.com';
  if (document.getElementById('chm-collect-open')) return;
  const button = document.createElement('button');
  button.id = 'chm-collect-open';
  button.type = 'button';
  button.textContent = 'CHM Collectに追加';
  button.title = '開いている確認画面で保存します（自動保存しません）';
  button.style.cssText = [
    'position:fixed', 'right:16px', 'bottom:16px', 'z-index:2147483647',
    'min-height:44px', 'padding:10px 14px', 'border-radius:12px',
    'border:1px solid rgba(0,0,0,.2)', 'background:#0b4f8a', 'color:#fff',
    'font-size:14px', 'font-weight:600', 'cursor:pointer',
    'box-shadow:0 2px 10px rgba(0,0,0,.25)',
  ].join(';');
  button.addEventListener('click', () => {
    const url = location.href;
    if (!/^https:\/\//i.test(url)) return;
    const capture = `${BASE}/collect#v=1&add=${encodeURIComponent(url)}`;
    const opened = window.open(capture, '_blank', 'noopener');
    if (opened) opened.opener = null;
  });
  (document.body || document.documentElement).appendChild(button);
})();
