import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchOnlineProof } from '../../src/core/nostr/proofRelay';
import { sealOnlineProofWithKey } from '../../src/core/nostr/onlineProof';
import { createSignedNostrEvent } from '../../src/core/nostr/nip01';
import { generateNostrKeypair } from '../../src/core/nostr/secp256k1';

/**
 * A proof lookup is a public namespace. When several *decryptable* payloads are
 * published under one lookup (only possible for caller-derived keys such as the
 * dHash/pHash mirrors), verification must report the conflict instead of
 * silently trusting whichever event a relay returned first.
 */

const RELAY = 'wss://relay.invalid';

type Emit = (type: string, payload?: unknown) => void;

class FakeWebSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  static CLOSED = 3;
  readyState = 1;
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: ((event: unknown) => void) | null = null;

  constructor(
    private readonly url: string,
    private readonly respond: (sent: string, emit: Emit) => void,
  ) {
    queueMicrotask(() => this.onopen?.({}));
  }

  send(data: string): void {
    this.respond(data, (type, payload) => {
      this.onmessage?.({ data: JSON.stringify([type, ...((payload as unknown[]) ?? [])]) });
    });
  }

  close(): void {
    this.readyState = 3;
    this.onclose?.({});
  }
}

function installRelay(contentFor: (lookup: string) => string[]): void {
  vi.stubGlobal(
    'WebSocket',
    class extends FakeWebSocket {
      constructor(url: string) {
        super(url, (sent, emit) => {
          const parsed = JSON.parse(sent) as unknown[];
          if (parsed[0] !== 'REQ') return;
          const subId = String(parsed[1]);
          const filter = parsed[2] as { '#d'?: string[] };
          const lookup = filter['#d']?.[0] ?? '';
          for (const content of contentFor(lookup)) {
            const event = createSignedNostrEvent(
              { kind: 30078, tags: [['d', lookup]], content },
              generateNostrKeypair().secretKey,
            );
            emit('EVENT', [subId, event]);
          }
          emit('EOSE', [subId]);
        });
      }
    },
  );
}

async function sealedContent(proof: Uint8Array, key: Uint8Array) {
  return sealOnlineProofWithKey(proof, key);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('online proof lookup conflicts', () => {
  it('returns the single decryptable proof', async () => {
    const key = crypto.getRandomValues(new Uint8Array(16));
    const proof = crypto.getRandomValues(new Uint8Array(64));
    const sealed = await sealedContent(proof, key);
    installRelay(() => [sealed.content]);

    const result = await fetchOnlineProof(sealed.url, [RELAY]);
    expect(Array.from(result)).toEqual(Array.from(proof));
  });

  it('rejects conflicting decryptable proofs instead of picking one', async () => {
    const key = crypto.getRandomValues(new Uint8Array(16));
    const legit = crypto.getRandomValues(new Uint8Array(64));
    const attacker = crypto.getRandomValues(new Uint8Array(64));
    const legitSealed = await sealedContent(legit, key);
    const attackerSealed = await sealedContent(attacker, key);
    installRelay(() => [legitSealed.content, attackerSealed.content]);

    await expect(fetchOnlineProof(legitSealed.url, [RELAY])).rejects.toThrow(/conflicting proofs/i);
  });

  it('still resolves when third-party junk shares the lookup', async () => {
    const key = crypto.getRandomValues(new Uint8Array(16));
    const proof = crypto.getRandomValues(new Uint8Array(48));
    const sealed = await sealedContent(proof, key);
    installRelay(() => ['not-a-valid-encrypted-proof', sealed.content]);

    const result = await fetchOnlineProof(sealed.url, [RELAY]);
    expect(Array.from(result)).toEqual(Array.from(proof));
  });
});
