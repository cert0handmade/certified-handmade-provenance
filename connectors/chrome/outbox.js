import { capturePageUrl, imageUrl, isPrivateChatUrl } from './url.js';
import { DEFAULT_GALLERY_ORIGIN, normalizeGalleryOrigin } from './gallery.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const size = data => new TextEncoder().encode(JSON.stringify(data)).length;

function check(ok) {
  if (!ok) throw new Error('Invalid collector request');
}

// One writer per worker. Never depend on an in-memory queue surviving suspension.
export function createOutbox(extensionId, read, write, getGalleryOrigin = async () => DEFAULT_GALLERY_ORIGIN) {
  const deliveries = new Map();
  async function handle(message, sender) {
    let galleryOrigin = DEFAULT_GALLERY_ORIGIN;
    try { galleryOrigin = normalizeGalleryOrigin(await getGalleryOrigin()) ?? DEFAULT_GALLERY_ORIGIN; } catch { /* use the official gallery */ }
    const { type, protocolVersion, requestId } = message;
    check(sender.id === extensionId && sender.frameId === 0 && typeof sender.documentId === 'string' && sender.documentId &&
      Number.isInteger(sender.tab?.id) && sender.tab.id >= 0 && sender.origin === new URL(sender.url).origin);
    check(protocolVersion === 1 && typeof requestId === 'string' && uuid.test(requestId));
    const reply = { protocolVersion, requestId };
    const length = Object.keys(message).length;
    const doc = sender.documentId;
    if (type === 'CAPTURE' || type === 'UNDO') {
      check(length === 4 && sender.origin !== galleryOrigin && sender.origin !== DEFAULT_GALLERY_ORIGIN);
      const pageUrl = capturePageUrl(sender.url);
      check(!isPrivateChatUrl(pageUrl));
      check(size(pageUrl) <= 3700); // 8 KiB bookmark includes the URLs again in dedupKey
      const rows = await read();
      if (type === 'UNDO') {
        const row = rows.find(r => r.item.captureId === message.captureId);
        check(row && row.owner === doc && !row.offered);
        await write(rows.filter(r => r !== row));
        return { ...reply, type: 'REMOVED' };
      }
      check(typeof message.imageUrl === 'string' && message.imageUrl.length <= 4096);
      let image;
      try { image = imageUrl(message.imageUrl); } catch { /* keep only the public page */ }
      if (image && size(pageUrl) + size(image) > 3700) image = undefined;
      const existing = rows.find(({ item }) => item.pageUrl === pageUrl && item.imageUrl === image);
      const item = existing?.item ?? { captureId: crypto.randomUUID(), pageUrl, ...(image && { imageUrl: image }) };
      if (!existing) {
        check(rows.length < 1000);
        await write([...rows, { item, owner: doc, tabId: sender.tab.id }]);
      }
      return { ...reply, type: 'QUEUED', captureId: item.captureId, pageOnly: !image, undoable: !existing };
    }

    check(sender.origin === galleryOrigin && new URL(sender.url).pathname === '/collect');
    if (type === 'PULL_CAPTURES') {
      check(length === 3);
      const rows = await read();
      const batch = { ...reply, type: 'CAPTURE_BATCH', captures: [] };
      let bytes = size(batch);
      let changed = false;
      for (const row of rows.slice(0, 100)) {
        bytes += size(row.item) + 1;
        if (bytes > 256 * 1024) break;
        batch.captures.push(row.item);
        if (!row.offered) {
          // Once delivered, undo could race a committed import or a lost ACK.
          row.offered = true;
          changed = true;
        }
      }
      if (changed) await write(rows);
      deliveries.delete(doc);
      if (batch.captures.length) {
        if (deliveries.size >= 32) deliveries.delete(deliveries.keys().next().value);
        deliveries.set(doc, { requestId, ids: batch.captures.map(c => c.captureId) });
      }
      return batch;
    }

    const delivery = deliveries.get(doc);
    const ids = message.captureIds;
    check(type === 'ACK_CAPTURES' && length === 4 && delivery?.requestId === requestId &&
      Array.isArray(ids) && ids.length === delivery.ids.length && delivery.ids.every((id, i) => id === ids[i]));
    const rows = await read();
    await write(rows.filter(({ item }) => !ids.includes(item.captureId)));
    deliveries.delete(doc);
    return { ...reply, type: 'HELLO' };
  }

  let tail = Promise.resolve();
  return (message, sender) => {
    const result = tail.then(() => handle(message, sender));
    tail = result.catch(() => {});
    return result;
  };
}
