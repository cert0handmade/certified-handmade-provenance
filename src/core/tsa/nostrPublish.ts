/**
 * Publish a signed Nostr event, using NIP-07 for signing when available.
 *
 * We never touch a private key here: if the browser has no NIP-07 signer we
 * return `needsSigner` and the caller offers the JSON for external signing.
 * Relays are free public ones; failures are reported per relay and are not fatal.
 */

export const TSA_PUBLISH_RELAYS = ['wss://relay.damus.io', 'wss://nos.lol'] as const;
const RELAY_TIMEOUT_MS = 8_000;

export interface Nip07Signer {
  getPublicKey(): Promise<string>;
  signEvent(event: {
    created_at: number;
    kind: number;
    tags: string[][];
    content: string;
  }): Promise<{
    id: string;
    pubkey: string;
    created_at: number;
    kind: number;
    tags: string[][];
    content: string;
    sig: string;
  }>;
}

export function getNip07Signer(): Nip07Signer | null {
  const w = globalThis as unknown as { nostr?: Nip07Signer };
  if (!w.nostr || typeof w.nostr.signEvent !== 'function') return null;
  return w.nostr;
}

export interface PublishResult {
  ok: boolean;
  /** Signed event id when signing succeeded. */
  eventId: string | null;
  /** Signed event JSON (for manual publishing / archival). */
  signedEvent: Record<string, unknown> | null;
  /** Relays that accepted the event. */
  acceptedBy: string[];
  /** Per-relay failures. */
  failures: { relay: string; error: string }[];
  /** Set when no NIP-07 signer is installed. */
  needsSigner?: boolean;
}

async function publishToRelay(
  relay: string,
  payload: string,
  eventId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  return new Promise((resolve) => {
    let settled = false;
    let ws: WebSocket | null = null;
    const finish = (result: { ok: true } | { ok: false; error: string }) => {
      if (settled) return;
      settled = true;
      try {
        ws?.close();
      } catch {
        // ignore
      }
      resolve(result);
    };

    const timer = setTimeout(() => finish({ ok: false, error: 'timeout' }), RELAY_TIMEOUT_MS);
    try {
      ws = new WebSocket(relay);
    } catch (error) {
      clearTimeout(timer);
      resolve({ ok: false, error: (error as Error).message });
      return;
    }

    ws.onopen = () => {
      ws?.send(payload);
    };
    ws.onerror = () => {
      clearTimeout(timer);
      finish({ ok: false, error: 'connection error' });
    };
    ws.onclose = () => {
      clearTimeout(timer);
      finish({ ok: false, error: 'closed before OK' });
    };
    ws.onmessage = (message: MessageEvent) => {
      let data: unknown;
      try {
        data = JSON.parse(String(message.data));
      } catch {
        return;
      }
      if (!Array.isArray(data) || data[0] !== 'OK') return;
      const [, id, accepted, reason] = data as [string, string, boolean, string];
      if (id !== eventId) return;
      clearTimeout(timer);
      if (accepted) finish({ ok: true });
      else finish({ ok: false, error: reason || 'rejected' });
    };
  });
}

export async function publishTsaAttestation(params: {
  tags: string[][];
  content: string;
  relays?: readonly string[];
}): Promise<PublishResult> {
  const signer = getNip07Signer();
  if (!signer) {
    return {
      ok: false,
      eventId: null,
      signedEvent: null,
      acceptedBy: [],
      failures: [],
      needsSigner: true,
    };
  }

  let signed: Awaited<ReturnType<Nip07Signer['signEvent']>>;
  try {
    signed = await signer.signEvent({
      created_at: Math.floor(Date.now() / 1000),
      kind: 30078,
      tags: params.tags,
      content: params.content,
    });
  } catch (error) {
    return {
      ok: false,
      eventId: null,
      signedEvent: null,
      acceptedBy: [],
      failures: [{ relay: '(signer)', error: (error as Error).message }],
    };
  }

  const payload = JSON.stringify(['EVENT', signed]);
  const relays = params.relays ?? TSA_PUBLISH_RELAYS;
  const results = await Promise.all(
    relays.map(async (relay) => ({ relay, result: await publishToRelay(relay, payload, signed.id) })),
  );

  const acceptedBy = results.filter((r) => r.result.ok).map((r) => r.relay);
  const failures = results
    .filter((r) => !r.result.ok)
    .map((r) => ({ relay: r.relay, error: (r.result as { error: string }).error }));

  return {
    ok: acceptedBy.length > 0,
    eventId: signed.id,
    signedEvent: signed as unknown as Record<string, unknown>,
    acceptedBy,
    failures,
  };
}
