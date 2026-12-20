import { importCaptures } from './store';
import { capturePageUrl, imageUrl } from './url';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const bytes = (s: string) => new TextEncoder().encode(s).length;
const onGallery = () => window === window.top && location.pathname === '/collect';

type Captures = Parameters<typeof importCaptures>[0];

function validBatch(data: Record<string, unknown>): data is Record<string, unknown> & { captures: Captures } {
  const rows = data.captures;
  if (Object.keys(data).length !== 4 || !Array.isArray(rows) || rows.length > 100 || Object.keys(rows).length !== rows.length) return false;
  const seen = new Set<string>();
  try {
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Object.keys(row).some(k => !['captureId', 'pageUrl', 'imageUrl', 'title'].includes(k))) return false;
      const { captureId, pageUrl, title } = row;
      if (typeof captureId !== 'string' || !uuid.test(captureId) || seen.has(captureId)) return false;
      seen.add(captureId);
      if (typeof pageUrl !== 'string' || pageUrl.length > 4096 || capturePageUrl(pageUrl) !== pageUrl) return false;
      if ('imageUrl' in row && (typeof row.imageUrl !== 'string' || row.imageUrl.length > 4096 || imageUrl(row.imageUrl) !== row.imageUrl)) return false;
      if ('title' in row && (typeof title !== 'string' || title.length > 512 || bytes(title) > 512)) return false;
    }
    return bytes(JSON.stringify(data)) <= 256 * 1024;
  } catch { return false; }
}

/** Only the pending captures cross this same-window boundary, never gallery contents. */
export function connectCollector(onSaved: () => void, onError: () => void, onDetected?: () => void): () => void {
  if (!onGallery()) return () => {};
  let closed = false;
  let importing = false;
  let pending = '';
  let timer: number | undefined;

  function pull() {
    if (closed || importing || !onGallery()) return;
    clearTimeout(timer);
    pending = crypto.randomUUID();
    window.postMessage({ type: 'PULL_CAPTURES', protocolVersion: 1, requestId: pending }, window.location.origin);
  }

  function retry() {
    clearTimeout(timer);
    timer = window.setTimeout(pull, 5000);
  }

  async function receive(event: MessageEvent) {
    if (closed || importing || !onGallery() || event.origin !== window.location.origin || event.source !== window) return;
    const data = event.data;
    if (data?.protocolVersion !== 1 || typeof data.requestId !== 'string' || !uuid.test(data.requestId)) return;
    if (data.type === 'HELLO' && Object.keys(data).length === 3) {
      onDetected?.();
      pull(); // content script started late, or ACK persisted: drain the next batch
      return;
    }
    if (data.requestId !== pending) return;
    if (data.type === 'ERROR' && Object.keys(data).length === 3) {
      retry();
      onError();
      return;
    }
    if (data.type !== 'CAPTURE_BATCH' || !validBatch(data)) return;
    onDetected?.();
    clearTimeout(timer);
    pending = '';
    if (!data.captures.length) return;
    importing = true;
    try {
      await importCaptures(data.captures);
    } catch {
      if (!closed && onGallery()) {
        retry();
        onError();
      }
      return;
    } finally { importing = false; }
    if (closed || !onGallery()) return;
    window.postMessage({ type: 'ACK_CAPTURES', requestId: data.requestId, protocolVersion: 1,
      captureIds: data.captures.map(row => row.captureId) }, window.location.origin);
    retry(); // lost ACK response or suspended service worker
    onSaved();
  }

  window.addEventListener('message', receive);
  window.addEventListener('focus', pull);
  pull();
  return () => {
    closed = true;
    clearTimeout(timer);
    window.removeEventListener('message', receive);
    window.removeEventListener('focus', pull);
  };
}
