/**
 * Waku fallback transport for CHM-SYNC-v1.
 *
 * Only the already NIP-44/NIP-59 encrypted gift-wrap envelope is forwarded to
 * Waku; this module never sees or re-encrypts plaintext sync data. `@waku/sdk`
 * is imported dynamically so the primary bundle does not pay for libp2p unless
 * the fallback is actually used.
 *
 * Every function is best-effort: it resolves to a result object and never
 * rejects, so callers can fire-and-forget it from the primary Nostr flow.
 */

import {
  FALLBACK_SCHEMA_SYNC,
  WAKU_BOOTSTRAP_TIMEOUT_MS,
  WAKU_FILTER_TIMEOUT_MS,
  WAKU_FILTER_WINDOW_MS,
  WAKU_PUSH_TIMEOUT_MS,
  WAKU_SYNC_CONTENT_TOPIC,
} from './config';
import { errorMessage, isBrowserRuntime, isRecord, withTimeout } from './utils';

export { WAKU_SYNC_CONTENT_TOPIC } from './config';

type WakuModule = typeof import('@waku/sdk');
type WakuNode = Awaited<ReturnType<WakuModule['createLightNode']>>;

export interface WakuSyncPayload {
  /** Recipient device Nostr pubkey (hex). Used for client-side filtering only. */
  recipientNostrPubkeyHex: string;
  /** Signed NIP-59 gift-wrap event (already encrypted by the Nostr layer). */
  event: unknown;
  outboxId?: string;
  sentAt?: string;
}

export interface WakuSyncEnvelope {
  v: 1;
  schema: typeof FALLBACK_SCHEMA_SYNC;
  kind: 'sync';
  recipient: string;
  event: unknown;
  outboxId?: string;
  sentAt: string;
}

export interface WakuPushResult {
  ok: boolean;
  messageId?: string;
  peersAccepted?: number;
  error?: string;
}

export interface WakuSyncMessage {
  contentTopic: string;
  envelope: WakuSyncEnvelope;
  messageId?: string;
}

export interface WakuFetchResult {
  ok: boolean;
  messages: WakuSyncMessage[];
  error?: string;
}

export interface WakuFetchOptions {
  /** Overrides the default `/certified-handmade/1/sync/proto` topic. */
  contentTopic?: string;
  /** Keeps only envelopes addressed to this recipient (hex pubkey). */
  recipientPubkeyHex?: string;
  /** How long the Filter subscription stays open while collecting messages. */
  windowMs?: number;
  /** Peer discovery + subscribe budget. */
  timeoutMs?: number;
}

let wakuModulePromise: Promise<WakuModule | null> | null = null;
let wakuNodePromise: Promise<WakuNode | null> | null = null;

function loadWakuModule(): Promise<WakuModule | null> {
  if (!wakuModulePromise) {
    wakuModulePromise = import('@waku/sdk').catch(() => {
      // Allow a later retry (for example after a flaky chunk request).
      wakuModulePromise = null;
      return null;
    });
  }
  return wakuModulePromise;
}

async function getWakuNode(module: WakuModule): Promise<WakuNode | null> {
  if (!wakuNodePromise) {
    wakuNodePromise = (async () => {
      const node = await module.createLightNode({
        defaultBootstrap: true,
        userAgent: 'certified-handmade-fallback/1',
      });
      await node.start();
      return node;
    })().catch(() => {
      wakuNodePromise = null;
      return null;
    });
  }
  return wakuNodePromise;
}

function isHexPubkey(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value);
}

function parseEnvelope(raw: string): WakuSyncEnvelope | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  if (parsed.schema !== FALLBACK_SCHEMA_SYNC || parsed.v !== 1 || parsed.kind !== 'sync') return null;
  if (!isHexPubkey(parsed.recipient)) return null;
  if (!isRecord(parsed.event)) return null;
  return {
    v: 1,
    schema: FALLBACK_SCHEMA_SYNC,
    kind: 'sync',
    recipient: parsed.recipient.toLowerCase(),
    event: parsed.event,
    ...(typeof parsed.outboxId === 'string' ? { outboxId: parsed.outboxId } : {}),
    sentAt: typeof parsed.sentAt === 'string' ? parsed.sentAt : new Date().toISOString(),
  };
}

/**
 * Mirrors an encrypted sync envelope to Waku via Light Push.
 * Never blocks or rejects: the Nostr relay write is the primary path.
 */
export async function pushSyncToWaku(
  payload: WakuSyncPayload,
  options?: { contentTopic?: string; timeoutMs?: number },
): Promise<WakuPushResult> {
  try {
    if (!isBrowserRuntime()) return { ok: false, error: 'Waku is unavailable in this runtime' };
    if (!isHexPubkey(payload.recipientNostrPubkeyHex) || !isRecord(payload.event)) {
      return { ok: false, error: 'Invalid sync envelope for Waku fallback' };
    }
    const module = await loadWakuModule();
    if (!module) return { ok: false, error: 'Waku SDK could not be loaded' };
    const node = await getWakuNode(module);
    if (!node) return { ok: false, error: 'Waku light node could not start' };

    const timeoutMs = options?.timeoutMs ?? WAKU_BOOTSTRAP_TIMEOUT_MS;
    try {
      await node.waitForPeers([module.Protocols.LightPush], timeoutMs);
    } catch {
      // send() will surface a concrete failure below.
    }

    const envelope: WakuSyncEnvelope = {
      v: 1,
      schema: FALLBACK_SCHEMA_SYNC,
      kind: 'sync',
      recipient: payload.recipientNostrPubkeyHex.toLowerCase(),
      event: payload.event,
      ...(payload.outboxId ? { outboxId: payload.outboxId } : {}),
      sentAt: payload.sentAt ?? new Date().toISOString(),
    };

    const encoder = node.createEncoder({
      contentTopic: options?.contentTopic ?? WAKU_SYNC_CONTENT_TOPIC,
    });
    const result = await withTimeout(
      node.lightPush.send(encoder, {
        payload: module.utf8ToBytes(JSON.stringify(envelope)),
      }),
      WAKU_PUSH_TIMEOUT_MS,
      'Waku Light Push',
    );
    const accepted = result.successes.length;
    if (accepted === 0) {
      return {
        ok: false,
        error: result.failures[0]?.error ?? 'No Waku peer accepted the message',
      };
    }
    return { ok: true, peersAccepted: accepted };
  } catch (error: unknown) {
    return { ok: false, error: errorMessage(error) };
  }
}

/**
 * Fallback receiver: subscribes to the Waku sync topic with Filter when every
 * Nostr relay is unreachable. Returns decrypted-envelope candidates only; the
 * caller still runs the normal NIP-59 unwrap and signature validation.
 */
export async function fetchSyncFromWaku(
  topicFilter?: string | WakuFetchOptions,
  options?: WakuFetchOptions,
): Promise<WakuFetchResult> {
  try {
    if (!isBrowserRuntime()) return { ok: false, messages: [], error: 'Waku is unavailable in this runtime' };
    const merged: WakuFetchOptions =
      typeof topicFilter === 'string'
        ? { ...options, contentTopic: topicFilter }
        : { ...topicFilter, ...options };
    const contentTopic = merged.contentTopic ?? WAKU_SYNC_CONTENT_TOPIC;
    const timeoutMs = merged.timeoutMs ?? WAKU_FILTER_TIMEOUT_MS;
    const windowMs = merged.windowMs ?? WAKU_FILTER_WINDOW_MS;

    const module = await loadWakuModule();
    if (!module) return { ok: false, messages: [], error: 'Waku SDK could not be loaded' };
    const node = await getWakuNode(module);
    if (!node) return { ok: false, messages: [], error: 'Waku light node could not start' };

    try {
      await node.waitForPeers([module.Protocols.Filter], timeoutMs);
    } catch {
      return { ok: false, messages: [], error: 'No Waku Filter peer available' };
    }

    const decoder = node.createDecoder({ contentTopic });
    const messages: WakuSyncMessage[] = [];
    const seen = new Set<string>();
    const recipientFilter = isHexPubkey(merged.recipientPubkeyHex)
      ? merged.recipientPubkeyHex.toLowerCase()
      : null;

    const subscribed = await node.filter.subscribe(decoder, (message) => {
      try {
        const raw = module.bytesToUtf8(message.payload);
        const envelope = parseEnvelope(raw);
        if (!envelope) return;
        if (recipientFilter && envelope.recipient !== recipientFilter) return;
        const eventId =
          isRecord(envelope.event) && typeof envelope.event.id === 'string'
            ? envelope.event.id
            : `${envelope.sentAt}:${messages.length}`;
        if (seen.has(eventId)) return;
        seen.add(eventId);
        messages.push({ contentTopic, envelope });
      } catch {
        // Ignore malformed frames; Waku is an untrusted public network.
      }
    });

    if (!subscribed) {
      return { ok: false, messages: [], error: 'Waku Filter subscription was rejected' };
    }

    await new Promise<void>((resolve) => {
      globalThis.setTimeout(resolve, windowMs);
    });

    try {
      await node.filter.unsubscribe(decoder);
    } catch {
      // Subscription teardown is best-effort.
    }

    return { ok: messages.length > 0, messages };
  } catch (error: unknown) {
    return { ok: false, messages: [], error: errorMessage(error) };
  }
}
