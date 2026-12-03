import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchArtworkLikeStatus,
  publishArtworkLike,
} from '../../src/core/nostr/proofRelay';
import { createSignedNostrEvent } from '../../src/core/nostr/nip01';
import { generateNostrKeypair } from '../../src/core/nostr/secp256k1';

/**
 * Privacy regression tests for the NIP-25 heart-like feature.
 *
 * Invariant: liking an artwork must not read the visitor's IP address, must not
 * publish any network- or device-derived identifier, and must never call
 * `/cdn-cgi/trace`.
 */

const RELAY = 'wss://relay.invalid';
const LIKED_STORAGE_KEY = 'chm_liked_artworks_daily_v2';
const ARTWORK_ID = 'a'.repeat(64);

type Emit = (type: string, payload?: unknown) => void;

class FakeWebSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  static CLOSED = 3;

  readyState = FakeWebSocket.OPEN;
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: ((event: unknown) => void) | null = null;

  sent: string[] = [];

  constructor(
    private readonly url: string,
    private readonly respond: (sent: string, emit: Emit) => void,
  ) {
    queueMicrotask(() => {
      if (this.url.includes('fail')) {
        this.onerror?.({});
      } else {
        this.onopen?.({});
      }
    });
  }

  send(data: string): void {
    this.sent.push(data);
    this.respond(data, (type, payload) => {
      this.onmessage?.({ data: JSON.stringify([type, ...(payload as unknown[] ?? [])]) });
    });
  }

  close(): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({});
  }
}

function signedReaction(artworkIdHex: string, tag: string) {
  const keypair = generateNostrKeypair();
  return createSignedNostrEvent(
    {
      kind: 7,
      created_at: Math.floor(Date.now() / 1000),
      tags: [
        ['t', `chm-like:${artworkIdHex}`],
        ['t', 'certified-handmade'],
        ['d', tag],
      ],
      content: '+',
    },
    keypair.secretKey,
  );
}

function installRelay(reactions: Array<Record<string, unknown>>) {
  const sockets: FakeWebSocket[] = [];
  vi.stubGlobal(
    'WebSocket',
    class extends FakeWebSocket {
      constructor(url: string) {
        super(url, (sent, emit) => {
          const parsed = JSON.parse(sent) as unknown[];
          if (parsed[0] === 'REQ') {
            const subId = String(parsed[1]);
            for (const reaction of reactions) {
              emit('EVENT', [subId, reaction]);
            }
            emit('EOSE', [subId]);
          } else if (parsed[0] === 'EVENT') {
            const event = parsed[1] as { id: string };
            emit('OK', [event.id, true, '']);
          }
        });
        sockets.push(this);
      }
    },
  );
  return sockets;
}

beforeEach(() => {
  window.localStorage.removeItem(LIKED_STORAGE_KEY);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.removeItem(LIKED_STORAGE_KEY);
});

describe('heart-like privacy', () => {
  it('never contacts /cdn-cgi/trace or any HTTP endpoint', async () => {
    // A production-like origin matters: the removed implementation skipped the
    // IP lookup only on localhost, so a localhost-only test could not catch it.
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { hostname: 'www.certified-handmade.com', origin: 'https://www.certified-handmade.com' },
    });
    installRelay([signedReaction(ARTWORK_ID, 'ipday:deadbeef')]);
    const fetchSpy = vi.fn(() => Promise.reject(new Error('network must not be used')));
    vi.stubGlobal('fetch', fetchSpy);

    await fetchArtworkLikeStatus(ARTWORK_ID, [RELAY]);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('deduplicates reactions by pubkey and ignores legacy ipday tags', async () => {
    const first = signedReaction(ARTWORK_ID, 'ipday:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    const second = signedReaction(ARTWORK_ID, 'ipday:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
    installRelay([first, second]);

    const status = await fetchArtworkLikeStatus(ARTWORK_ID, [RELAY]);

    // Different ephemeral pubkeys => two independent likes; the legacy ipday
    // tag must not merge them into one "per-IP" identity.
    expect(status.count).toBe(2);
  });

  it('publishes no IP hash or device identifier with a like', async () => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { hostname: 'www.certified-handmade.com', origin: 'https://www.certified-handmade.com' },
    });
    // If the code ever reads Cloudflare's trace endpoint again, it gets a real
    // looking IP and would derive a publishable per-IP hash.
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, text: async () => 'ip=203.0.113.7\n' })));
    const sockets = installRelay([]);

    const published = await publishArtworkLike(ARTWORK_ID, [RELAY]);
    expect(published).toBe(true);

    const eventMessage = sockets
      .flatMap((socket) => socket.sent)
      .map((raw) => JSON.parse(raw) as unknown[])
      .find((message) => message[0] === 'EVENT');
    expect(eventMessage).toBeTruthy();

    const event = eventMessage![1] as { tags: string[][] };
    const tagNames = event.tags.map((tag) => tag[0]);
    expect(tagNames).not.toContain('d');
    expect(JSON.stringify(event.tags)).not.toMatch(/ipday:/i);
    // Only the public artwork id and the project tag may be attached.
    expect(tagNames.every((name) => name === 't')).toBe(true);
  });
});
