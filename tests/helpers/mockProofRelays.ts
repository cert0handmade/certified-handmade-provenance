import type { BrowserContext } from '@playwright/test';
import type { NostrEvent } from '../../src/core/nostr/nip01';

/** Simulates proof storage without connecting to public relay infrastructure. */
export async function mockProofRelays(context: BrowserContext, options?: { readable?: () => boolean; events?: Map<string, Map<string, NostrEvent>> }) {
  // Playwright routes page WebSockets, not dedicated worker WebSockets.
  // Exercise the existing inline fallback so fixtures never reach public relays.
  await context.addInitScript(() => {
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        if (String(url).includes('imageCrypto.worker')) throw new Error('Use inline image worker for relay fixture');
        super(url, options);
      }
    };
  });
  const events = options?.events ?? new Map<string, Map<string, NostrEvent>>();
  await context.routeWebSocket(/^wss:\/\/(relay\.damus\.io|nos\.lol|relay\.primal\.net|relay\.snort\.social)\/?$/, (socket) => {
    const store = events.get(socket.url()) ?? new Map<string, NostrEvent>();
    events.set(socket.url(), store);
    const send = (message: unknown[]) => socket.send(JSON.stringify(message));
    socket.onMessage((raw) => {
      const [type, first, filter] = JSON.parse(String(raw));
      if (type === 'EVENT') {
        const event = first as NostrEvent;
        store.set(event.id, event);
        send(['OK', event.id, true, '']);
      } else if (type === 'REQ') {
        if (options?.readable?.() !== false) {
          for (const event of store.values()) {
            if (filter?.ids?.includes(event.id) || event.tags.some(([name, value]) => name === 'd' && filter?.['#d']?.includes(value))) {
              send(['EVENT', first, event]);
            }
          }
        }
        send(['EOSE', first]);
      }
    });
  });
  return events;
}
