/// <reference types="vite/client" />
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import type { PrecacheEntry } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

interface SwConnectionLike {
  saveData?: boolean;
  effectiveType?: string;
  downlink?: number;
}

function isSwLowBandwidth(): boolean {
  const conn = (navigator as Navigator & { connection?: SwConnectionLike }).connection;
  if (!conn) return false;
  if (conn.saveData === true) return true;
  if (conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g') return true;
  if (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 0.25) return true;
  return false;
}

interface SwGlobalScope {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
  skipWaiting(): Promise<void>;
  clients: {
    claim(): Promise<void>;
  };
  addEventListener(type: 'message', listener: (event: SwMessageEvent) => void): void;
  addEventListener(type: 'activate', listener: (event: SwExtendableEvent) => void): void;
  addEventListener(type: 'fetch', listener: (event: SwFetchEvent) => void): void;
}

interface SwExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}

interface SwMessageEvent extends SwExtendableEvent {
  data?: { type?: string } | null;
}

interface SwFetchEvent extends SwExtendableEvent {
  request: Request;
  respondWith(response: Response | Promise<Response>): void;
}

const SHARE_TARGET_CACHE_NAME = 'chm-share-target-v1';
const SHARE_TARGET_CACHE_KEY = '/__shared-artwork__';

cleanupOutdatedCaches();
const fullManifest = (self as unknown as SwGlobalScope).__WB_MANIFEST;
const entriesToPrecache = isSwLowBandwidth()
  ? fullManifest.filter((entry) => {
      const url = typeof entry === 'string' ? entry : entry.url;
      return url === 'index.html' || url === '/index.html' || url === 'lite.html' || url === '/lite.html';
    })
  : fullManifest;
precacheAndRoute(entriesToPrecache);
void (self as unknown as SwGlobalScope).skipWaiting();

registerRoute(
  ({ url }) => url.origin === self.location.origin && url.pathname.startsWith('/assets/'),
  new CacheFirst({
    cacheName: 'chm-runtime-assets-v2',
    plugins: [
      {
        // Never cache SPA text/html fallback responses under /assets/* (prevents
        // stale hashed JS/CSS chunks from being poisoned with index.html).
        cacheWillUpdate: async ({ response }) => {
          if (!response || response.status !== 200) return null;
          const contentType = response.headers.get('content-type') ?? '';
          if (contentType.includes('text/html')) return null;
          return response;
        },
      },
    ],
  }),
);

const navigationFallback = createHandlerBoundToURL('/index.html');
registerRoute(
  new NavigationRoute(
    async (options) => {
      // Prefer a fresh app shell online so new routes work immediately after a
      // deploy; keep the precached shell as the offline fallback.
      try {
        const response = await fetch(options.request);
        if (response.ok) return response;
      } catch {
        // Offline or network failure: fall through to the precached shell.
      }
      return navigationFallback(options);
    },
    {
      denylist: [/^\/assets\//, /^\/lite(?:\.html)?$/],
    },
  ),
);

(self as unknown as SwGlobalScope).addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    void (self as unknown as SwGlobalScope).skipWaiting();
  }
});

(self as unknown as SwGlobalScope).addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      caches.delete('chm-runtime-assets-v1').catch(() => false),
      (self as unknown as SwGlobalScope).clients.claim(),
    ]),
  );
});

function extractProofFragment(formData: FormData): string {
  const candidates = [formData.get('url'), formData.get('text'), formData.get('title')];
  for (const val of candidates) {
    if (typeof val !== 'string') continue;
    const match = val.match(/#?proof=([A-Za-z0-9_-]+)/);
    if (match && match[1]) {
      return `#proof=${match[1]}`;
    }
  }
  return '';
}

function findSharedImageFile(formData: FormData): File | null {
  const primary = formData.get('image');
  if (primary instanceof File && primary.size > 0) {
    return primary;
  }
  for (const value of formData.values()) {
    if (value instanceof File && value.size > 0) {
      return value;
    }
  }
  return null;
}

(self as unknown as SwGlobalScope).addEventListener('fetch', (event) => {
  const reqUrl = new URL(event.request.url);
  if (
    event.request.method === 'POST' &&
    reqUrl.origin === self.location.origin &&
    reqUrl.pathname === '/share-target'
  ) {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          const imageFile = findSharedImageFile(formData);
          const proofHash = extractProofFragment(formData);

          if (imageFile) {
            const cache = await caches.open(SHARE_TARGET_CACHE_NAME);
            const encodedName = encodeURIComponent(imageFile.name || 'shared-artwork.png');
            await cache.put(
              SHARE_TARGET_CACHE_KEY,
              new Response(imageFile, {
                headers: {
                  'Content-Type': imageFile.type || 'image/png',
                  'X-Shared-Filename': encodedName,
                },
              }),
            );
            return Response.redirect(`/verify?shared=1${proofHash}`, 303);
          }

          return Response.redirect(`/verify${proofHash}`, 303);
        } catch {
          return Response.redirect('/verify', 303);
        }
      })(),
    );
  }
});
