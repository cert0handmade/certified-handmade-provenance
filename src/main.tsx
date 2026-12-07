import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { buildCanonicalRedirectUrl } from './core/google/config';
import { initLowBandwidthMode } from './core/network/lowBandwidth';
import './index.css';

const APEX_CLEANUP_TIMEOUT_MS = 1500;

async function leaveApexForCanonicalOrigin(canonicalUrl: string): Promise<void> {
  const cleanup = (async () => {
    if (!('serviceWorker' in navigator)) return;
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((registration) => registration.unregister()));
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
  })();

  await Promise.race([
    cleanup.catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, APEX_CLEANUP_TIMEOUT_MS)),
  ]);

  window.location.replace(canonicalUrl);
}

const canonicalUrl = buildCanonicalRedirectUrl(window.location.href);

if (canonicalUrl) {
  void leaveApexForCanonicalOrigin(canonicalUrl);
} else {
  // Recover automatically when a cached index.html references an old hashed chunk
  // that was replaced by a newer deployment.
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    const guardKey = 'chm_chunk_reload_attempted';
    if (window.sessionStorage.getItem(guardKey) === '1') return;
    window.sessionStorage.setItem(guardKey, '1');
    window.location.reload();
  });

  initLowBandwidthMode();
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
