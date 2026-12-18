// The page can ask for pending captures or acknowledge a delivery, nothing else.
(() => {
  if (globalThis.__chmRelay) return;
  const origin = location.origin;
  const allowed = () => window.top === window && location.pathname === '/collect';
  const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
  if (!allowed()) return;
  globalThis.__chmRelay = true;
  window.addEventListener('message', async event => {
    if (event.source !== window || event.origin !== origin || !allowed()) return;
    const data = event.data;
    if (data?.protocolVersion !== 1 || !uuid(data.requestId)) return;
    const { type, protocolVersion, requestId } = data;
    const message = { type, protocolVersion, requestId };
    if (type === 'ACK_CAPTURES') {
      const ids = data.captureIds;
      if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100 || !ids.every(uuid)) return;
      message.captureIds = [...ids];
    } else if (type !== 'PULL_CAPTURES') return;
    if (Object.keys(message).length !== Object.keys(data).length) return;
    try {
      const response = await chrome.runtime.sendMessage(message);
      if (allowed() && response?.requestId === requestId) window.postMessage(response, origin);
    } catch {
      if (allowed()) window.postMessage({ type: 'ERROR', protocolVersion, requestId }, origin);
    }
  });
  window.postMessage({ type: 'HELLO', protocolVersion: 1, requestId: crypto.randomUUID() }, origin);
})();
