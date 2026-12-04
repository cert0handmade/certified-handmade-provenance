/**
 * Zero-dependency WebRTC DataChannel P2P fallback transport for `CHM-SYNC-v1`.
 *
 * Designed specifically to avoid Waku-style unsolicited discovery or DoH traffic:
 * - No default bootstrap nodes or third-party trackers.
 * - Uses browser-native `RTCPeerConnection` with caller-supplied ICE servers
 *   (defaulting to empty `[]` for LAN/direct or explicit user-approved STUN).
 * - Only transports already end-to-end encrypted `CHM-SYNC-v1` envelopes.
 * - Session is opened only when the user explicitly triggers P2P fallback and
 *   closed immediately after transfer completes.
 */

export const CHM_P2P_CHANNEL_LABEL = 'chm-sync-v1';
export const CHM_P2P_MAX_ENVELOPE_BYTES = 256 * 1024; // 256 KiB safety cap

export interface P2pSignalPayload {
  v: 1;
  type: 'offer' | 'answer';
  sdp: string;
}

export interface P2pSyncSession {
  readonly role: 'initiator' | 'responder';
  createOfferSignal(): Promise<string>;
  acceptOfferAndCreateAnswer(encodedOffer: string): Promise<string>;
  acceptAnswer(encodedAnswer: string): Promise<void>;
  sendEncryptedEnvelope(payload: string): void;
  close(): void;
}

export function encodeP2pSignal(signal: P2pSignalPayload): string {
  const json = JSON.stringify(signal);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeP2pSignal(encoded: string): P2pSignalPayload | null {
  try {
    const normalized = encoded.trim().replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const binary = atob(normalized + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<P2pSignalPayload>;
    if (
      parsed.v !== 1 ||
      (parsed.type !== 'offer' && parsed.type !== 'answer') ||
      typeof parsed.sdp !== 'string' ||
      !parsed.sdp.includes('v=0')
    ) {
      return null;
    }
    return { v: 1, type: parsed.type, sdp: parsed.sdp };
  } catch {
    return null;
  }
}

async function waitForIceGatheringComplete(pc: RTCPeerConnection, timeoutMs = 4_000): Promise<void> {
  if (pc.iceGatheringState === 'complete') return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      pc.removeEventListener('icegatheringstatechange', onStateChange);
      resolve();
    }, timeoutMs);
    const onStateChange = () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', onStateChange);
        resolve();
      }
    };
    pc.addEventListener('icegatheringstatechange', onStateChange);
  });
}

export function createP2pSyncSession(options: {
  role: 'initiator' | 'responder';
  iceServers?: RTCIceServer[];
  onEnvelope: (encryptedPayload: string) => void;
  onOpen?: () => void;
  onClose?: () => void;
}): P2pSyncSession {
  if (typeof RTCPeerConnection === 'undefined') {
    throw new Error('WebRTC RTCPeerConnection is not available in this browser');
  }

  // Strictly default to no external STUN/TURN unless explicitly supplied by caller.
  const pc = new RTCPeerConnection({ iceServers: options.iceServers ?? [] });
  let channel: RTCDataChannel | null = null;

  const wireChannel = (dc: RTCDataChannel) => {
    channel = dc;
    dc.onopen = () => options.onOpen?.();
    dc.onclose = () => options.onClose?.();
    dc.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      if (event.data.length > CHM_P2P_MAX_ENVELOPE_BYTES) return;
      options.onEnvelope(event.data);
    };
  };

  if (options.role === 'initiator') {
    wireChannel(pc.createDataChannel(CHM_P2P_CHANNEL_LABEL, { ordered: true }));
  } else {
    pc.ondatachannel = (event) => {
      if (event.channel.label === CHM_P2P_CHANNEL_LABEL) {
        wireChannel(event.channel);
      }
    };
  }

  return {
    role: options.role,
    async createOfferSignal(): Promise<string> {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitForIceGatheringComplete(pc);
      const localSdp = pc.localDescription?.sdp;
      if (!localSdp) throw new Error('Failed to generate WebRTC offer SDP');
      return encodeP2pSignal({ v: 1, type: 'offer', sdp: localSdp });
    },
    async acceptOfferAndCreateAnswer(encodedOffer: string): Promise<string> {
      const signal = decodeP2pSignal(encodedOffer);
      if (!signal || signal.type !== 'offer') {
        throw new Error('Invalid WebRTC offer payload');
      }
      await pc.setRemoteDescription({ type: 'offer', sdp: signal.sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitForIceGatheringComplete(pc);
      const localSdp = pc.localDescription?.sdp;
      if (!localSdp) throw new Error('Failed to generate WebRTC answer SDP');
      return encodeP2pSignal({ v: 1, type: 'answer', sdp: localSdp });
    },
    async acceptAnswer(encodedAnswer: string): Promise<void> {
      const signal = decodeP2pSignal(encodedAnswer);
      if (!signal || signal.type !== 'answer') {
        throw new Error('Invalid WebRTC answer payload');
      }
      await pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
    },
    sendEncryptedEnvelope(payload: string): void {
      if (!channel || channel.readyState !== 'open') {
        throw new Error('P2P sync channel is not open');
      }
      if (payload.length > CHM_P2P_MAX_ENVELOPE_BYTES) {
        throw new Error('Encrypted envelope exceeds P2P size limit');
      }
      channel.send(payload);
    },
    close(): void {
      try {
        channel?.close();
      } catch {
        // ignore close errors
      }
      try {
        pc.close();
      } catch {
        // ignore close errors
      }
    },
  };
}
