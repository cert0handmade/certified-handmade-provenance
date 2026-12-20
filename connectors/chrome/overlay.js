(() => {
  if (window !== top || location.protocol !== 'https:' || location.port || globalThis.chmOverlay) return;
  globalThis.chmOverlay = true; // isolated world; no state on the page's window
  const msg = (key, substitutions) => chrome.i18n.getMessage(key, substitutions) || key;
  const labels = {
    add: msg('contextMenuTitle'), busy: msg('overlayBusy'), queued: msg('overlayQueued'),
    page: msg('overlayPage'), saved: msg('overlaySaved'), retry: msg('overlayRetry'),
    undo: msg('overlayUndo'),
  };
  const rtl = msg('textDirection') === 'rtl';
  const near = new Set();
  const controls = new Map();
  const states = new WeakMap();
  const saved = new Set();
  const events = new AbortController();
  const source = img => img.currentSrc || img.src;
  let frame;
  let hovered;
  const OVERLAY_CSS = `
    section { display:flex; flex-direction:row-reverse; position:absolute; right:0; opacity:0; pointer-events:none; gap:4px; }
    section.active,section:focus-within,section:hover { opacity:1; pointer-events:auto; }
    @media (any-pointer:coarse) { section { opacity:1;pointer-events:auto; } }
    button { min-width:44px; min-height:44px; padding:6px; font:600 14px system-ui,sans-serif;
      white-space:nowrap; border:2px solid #115caa; border-radius:10px; color:#084985; background:white;
      box-shadow:0 1px 6px #001e4666; cursor:pointer; }
    button:focus-visible { outline:3px solid #041b38; outline-offset:2px; }
    button.done { background:#115caa; color:white; border-color:white; }
    button.icon::before { content:''; display:block; margin:auto; width:18px; height:24px; background:currentColor;
      clip-path:polygon(0 0,100% 0,100% 100%,50% 74%,0 100%,0 0,15% 12%,15% 80%,50% 61%,85% 80%,85% 12%,15% 12%); }
  `;
  const sharedSheet = typeof CSSStyleSheet !== 'undefined' && 'replaceSync' in CSSStyleSheet.prototype
    ? (() => { const s = new CSSStyleSheet(); s.replaceSync(OVERLAY_CSS); return s; })()
    : null;

  function create(img, state) {
    const host = document.createElement('chm-collector');
    host.style.cssText = 'all:initial!important;position:fixed!important;z-index:2147483647!important;pointer-events:none!important';
    const root = host.attachShadow({ mode: 'closed' });
    const box = document.createElement('section');
    box.dir = rtl ? 'rtl' : 'ltr';
    const button = document.createElement('button');
    const undo = document.createElement('button');
    button.setAttribute('aria-live', 'polite');
    undo.textContent = labels.undo;
    box.append(button, undo);
    if (sharedSheet && 'adoptedStyleSheets' in root) {
      root.adoptedStyleSheets = [sharedSheet];
      root.append(box);
    } else {
      const style = document.createElement('style');
      style.textContent = OVERLAY_CSS;
      root.append(style, box);
    }
    document.documentElement.append(host);

    async function act(event, cancel) {
      event.stopPropagation();
      if (!event.isTrusted || state.busy || source(img) !== state.src || location.href !== state.page) return;
      if (cancel ? (!state.undoable || event.detail > 1) : state.captureId) return;
      state.busy = true;
      schedule();
      const requestId = crypto.randomUUID();
      try {
        const imageUrl = state.src.startsWith('https:') && state.src.length <= 4096 ? state.src : '';
        const response = await chrome.runtime.sendMessage({ protocolVersion: 1, requestId,
          ...(cancel ? { type: 'UNDO', captureId: state.captureId } : { type: 'CAPTURE', imageUrl }),
        });
        if (response?.requestId !== requestId || response.type !== (cancel ? 'REMOVED' : 'QUEUED')) throw new Error();
        state.captureId = response.captureId;
        state.undoable = response.undoable;
        state.label = cancel ? 'add' : response.pageOnly ? 'page' : 'queued';
      } catch {
        if (cancel) state.undoable = false;
        else state.label = 'retry';
      } finally {
        state.busy = false;
        schedule();
      }
    }
    button.onclick = event => act(event, false);
    undo.onclick = event => act(event, true);

    let lastLeft = '';
    let lastTop = '';
    return { host, state, position(rect) {
      const nextLeft = `${Math.round(rect.right - 6)}px`;
      const nextTop = `${Math.round(rect.top + 6)}px`;
      if (nextLeft !== lastLeft) { host.style.setProperty('left', nextLeft, 'important'); lastLeft = nextLeft; }
      if (nextTop !== lastTop) { host.style.setProperty('top', nextTop, 'important'); lastTop = nextTop; }
      box.classList.toggle('active', hovered === img || hovered === host || img.matches(':focus') || !!img.closest('a:focus,button:focus'));
      const key = state.busy ? 'busy' : saved.has(state.captureId) ? 'saved' : state.label;
      if (button.title === labels[key]) return;
      button.className = key === 'add' ? 'icon' : state.captureId ? 'done' : '';
      button.title = labels[key];
      button.setAttribute('aria-label', button.title);
      button.textContent = key === 'add' ? '' : button.title;
      button.setAttribute('aria-disabled', String(!!state.captureId || !!state.busy));
      undo.hidden = !state.undoable || key === 'saved' || state.busy;
    } };
  }

  function eligible(img, rect) {
    return img.isConnected && img.complete && img.naturalWidth >= 120 && img.naturalHeight >= 120 &&
      rect.width >= 120 && rect.height >= 120 && getComputedStyle(img).visibility === 'visible' &&
      !img.closest('[class*="avatar" i],[class*="icon" i],[class*="advert" i],[class*="sponsor" i],[class~="ad" i],[id^="ad-" i]');
  }

  function refresh() {
    frame = undefined;
    const rects = new Map();
    for (const img of near) {
      if (img.isConnected) rects.set(img, img.getBoundingClientRect());
    }
    for (const [img, control] of controls) {
      const rect = rects.get(img);
      if (!rect || !eligible(img, rect) ||
          control.state.page !== location.href || control.state.src !== source(img)) {
        control.host.remove();
        controls.delete(img);
      }
    }
    for (const [img, rect] of rects) {
      let control = controls.get(img);
      if (!control) {
        if (!eligible(img, rect)) continue;
        let state = states.get(img);
        if (state?.src !== source(img) || state.page !== location.href) {
          state = { page: location.href, src: source(img), label: 'add' };
          states.set(img, state);
        }
        control = create(img, state);
        controls.set(img, control);
      }
      control.position(rect);
    }
  }

  function schedule(event) {
    if (event?.type === 'pointerover') hovered = event.target;
    if (event?.type === 'pointerout') hovered = event.relatedTarget;
    if (!frame && !events.signal.aborted) frame = requestAnimationFrame(refresh);
  }
  const size = new ResizeObserver(schedule);
  const visible = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) { near.add(target); size.observe(target); }
      else { near.delete(target); size.unobserve(target); }
    }
    schedule();
  }, { rootMargin: '80px' });
  const changes = new MutationObserver(records => {
    let dirty = false;
    for (const record of records) {
      if (record.type === 'attributes') {
        if (record.target instanceof HTMLImageElement) dirty = true;
        continue;
      }
      for (const node of [...record.addedNodes, ...record.removedNodes]) {
        if (!(node instanceof Element)) continue;
        const images = node.matches('img') ? [node] : node.querySelectorAll('img');
        for (const img of images) {
          dirty = true;
          if (img.isConnected) visible.observe(img);
          else { visible.unobserve(img); size.unobserve(img); near.delete(img); }
        }
      }
    }
    if (dirty) schedule();
  });
  for (const img of document.images) visible.observe(img);
  changes.observe(document.documentElement, { subtree: true, childList: true, attributeFilter: ['src', 'srcset', 'sizes'] });
  for (const name of ['load', 'scroll', 'resize', 'pointerover', 'pointerout', 'focusin', 'focusout', 'popstate', 'hashchange']) {
    window.addEventListener(name, schedule, { capture: true, passive: true, signal: events.signal });
  }
  window.navigation?.addEventListener('currententrychange', schedule, { signal: events.signal });
  function receive(message, sender) {
    if (!message || sender.id !== chrome.runtime.id || message.protocolVersion !== 1) return;
    if (message.type === 'SAVED' && typeof message.captureId === 'string') {
      saved.add(message.captureId);
      if (saved.size > 1000) saved.delete(saved.values().next().value);
      schedule();
    } else if (message.type === 'STOP') {
      events.abort();
      cancelAnimationFrame(frame);
      visible.disconnect();
      size.disconnect();
      changes.disconnect();
      for (const { host } of controls.values()) host.remove();
      chrome.runtime.onMessage.removeListener(receive);
      globalThis.chmOverlay = false;
    }
  }
  chrome.runtime.onMessage.addListener(receive);
})();
