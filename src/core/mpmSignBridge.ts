/**
 * CHM Core-side MPM Signer Bridge Validator (postMessage v1.0.0)
 *
 * Keeps CHM Core's Ed25519 private key strictly inside Core's origin while
 * allowing trusted CHM-MPM (https://multiple-purpose-modules.certified-handmade.com)
 * to request manifest signatures with mandatory domain separation.
 */

export const ALLOWED_MPM_ORIGINS: readonly string[] = [
  'https://multiple-purpose-modules.certified-handmade.com',
];

export const MPM_DOMAIN_PREFIX = 'CHM-MPM-MANIFEST1\0' as const;

export interface IncomingMpmSignRequest {
  type: 'CHM_SIGN_REQUEST';
  contractVersion: '1.0.0';
  requestId: string;
  domainPrefix: typeof MPM_DOMAIN_PREFIX;
  payloadSha256Hex: string;
  signingBytesBase64Url: string;
  displaySummary: {
    projectTitle: string;
    assetCount: number;
    mediaTypes: string[];
    rootAssetSha256Short: string;
  };
}

export interface ValidatedMpmSignRequest {
  request: IncomingMpmSignRequest;
  signingBytes: Uint8Array;
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const bin = atob(padded + '='.repeat(padLen));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

/**
 * Strictly validates an incoming postMessage sign request from CHM-MPM.
 * Rejects any cross-protocol signing attempt lacking the exact MPM domain prefix.
 */
export function validateIncomingMpmSignRequest(
  eventOrigin: string,
  data: unknown,
  allowedOrigins: readonly string[] = ALLOWED_MPM_ORIGINS,
): ValidatedMpmSignRequest | null {
  if (!allowedOrigins.includes(eventOrigin)) return null;
  if (!data || typeof data !== 'object') return null;

  const msg = data as Record<string, unknown>;
  if (msg.type !== 'CHM_SIGN_REQUEST') return null;
  if (msg.contractVersion !== '1.0.0') return null;
  if (typeof msg.requestId !== 'string' || msg.requestId.length < 4) return null;
  if (msg.domainPrefix !== MPM_DOMAIN_PREFIX) return null;
  if (
    typeof msg.payloadSha256Hex !== 'string' ||
    !/^[0-9a-f]{64}$/i.test(msg.payloadSha256Hex)
  ) {
    return null;
  }
  if (typeof msg.signingBytesBase64Url !== 'string' || msg.signingBytesBase64Url.length === 0) {
    return null;
  }

  let signingBytes: Uint8Array;
  try {
    signingBytes = base64UrlToBytes(msg.signingBytesBase64Url);
  } catch {
    return null;
  }

  // Cross-protocol guard: signingBytes MUST start with exact "CHM-MPM-MANIFEST1\0"
  const prefixBytes = new TextEncoder().encode(MPM_DOMAIN_PREFIX);
  if (signingBytes.length <= prefixBytes.length) return null;
  for (let i = 0; i < prefixBytes.length; i++) {
    if (signingBytes[i] !== prefixBytes[i]) return null;
  }

  return {
    request: msg as unknown as IncomingMpmSignRequest,
    signingBytes,
  };
}
