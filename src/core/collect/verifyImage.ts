import { MAX_FILE_BYTES as MAX_IMAGE_FILE_BYTES } from '../image/pngCodec';
import { verifyImageWithEmbeddedQr } from '../verify/verifier';
import type { StoredVerification } from './format';
import { mediaKind } from './media';
import { imageUrl } from './url';

const VERIFIER_VERSION = '1.21.1';
const MAX_CONCURRENT = 2;
const cache = new Map<string, Promise<StoredVerification>>();
let active = 0;
const queue: Array<() => void> = [];

function schedule<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      active++;
      task().then(resolve, reject).finally(() => {
        active--;
        queue.shift()?.();
      });
    };
    if (active < MAX_CONCURRENT) run();
    else queue.push(run);
  });
}

async function runVerification(normalized: string): Promise<StoredVerification> {
  const base = {
    checkedAt: new Date().toISOString(),
    verifierVersion: VERIFIER_VERSION,
    scope: 'embedded-qr-or-hydra',
  };
  try {
    const response = await fetch(normalized, {
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) return { ...base, status: 'unavailable' };
    const blob = await response.blob();
    if (blob.size > MAX_IMAGE_FILE_BYTES) return { ...base, status: 'unavailable' };
    const result = await verifyImageWithEmbeddedQr({
      fileOrBytes: blob,
      allowPerceptualDiscovery: false,
    });
    const { verification, qrStrategy } = result;
    const verified = verification.signatureStatus === 'valid' && verification.integrityStatus === 'matched';
    return {
      ...base,
      status: verified ? 'verified' : 'failed',
      method: qrStrategy,
      integrityStatus: verification.integrityStatus,
      signatureStatus: verification.signatureStatus,
    };
  } catch {
    return { ...base, status: 'unavailable' };
  }
}

/**
 * Best-effort automatic verification of an embedded CHM QR or Hydra Shield.
 * Only a valid CHM proof whose signature and artwork integrity both match can
 * produce `verified`. CORS-blocked or unreadable images remain unavailable.
 */
export function verifyCollectImage(rawUrl: string): Promise<StoredVerification> {
  let normalized: string;
  try {
    normalized = imageUrl(rawUrl);
  } catch {
    return Promise.resolve({ status: 'unavailable', verifierVersion: VERIFIER_VERSION, scope: 'embedded-qr-or-hydra' });
  }
  if (mediaKind(normalized) !== 'image') {
    return Promise.resolve({ status: 'unavailable', verifierVersion: VERIFIER_VERSION, scope: 'embedded-qr-or-hydra' });
  }
  const existing = cache.get(normalized);
  if (existing) return existing;
  const pending = schedule(() => runVerification(normalized));
  cache.set(normalized, pending);
  return pending;
}
