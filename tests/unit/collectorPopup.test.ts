// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Tab = { id: number; url: string };
type ExecuteOptions = { target?: { tabId: number }; files?: string[]; func?: unknown; args?: unknown[] };

interface ChromeMock {
  i18n: { getMessage: (key: string, substitutions?: string[]) => string };
  storage: {
    local: {
      get: (defaults: Record<string, unknown>) => Promise<Record<string, unknown>>;
      set: (values: Record<string, unknown>) => Promise<void>;
    };
  };
  tabs: {
    query: () => Promise<Tab[]>;
    get: (id: number) => Promise<Tab>;
    create: (options: { url: string }) => Promise<unknown>;
    sendMessage: (id: number, message: unknown) => Promise<unknown>;
  };
  scripting: {
    executeScript: (options: ExecuteOptions) => Promise<unknown[]>;
  };
  runtime: { sendMessage: (message: unknown) => Promise<unknown> };
}

const popupHtml = readFileSync('connectors/chrome/popup.html', 'utf8');
const bodyHtml = popupHtml
  .slice(popupHtml.indexOf('<body>') + 6, popupHtml.indexOf('</body>'))
  .replace(/<script[\s\S]*?<\/script>/g, '');

const deviantArt: Tab = {
  id: 1,
  url: 'https://www.deviantart.com/h0ll0wl/art/Bubble-Tea-1268665583',
};

function setupChrome(options: {
  tab: Tab;
  overlayRunning?: boolean;
  failOverlay?: boolean;
  storage?: Record<string, unknown>;
}) {
  const storage: Record<string, unknown> = { ...options.storage };
  const calls = {
    executeScript: [] as ExecuteOptions[],
    stop: [] as { id: number; message: unknown }[],
  };
  const chrome: ChromeMock = {
    i18n: {
      getMessage: (key, substitutions) => substitutions?.length ? `${key}:${substitutions.join(',')}` : key,
    },
    storage: {
      local: {
        get: async defaults => ({ ...defaults, ...storage }),
        set: async values => { Object.assign(storage, values); },
      },
    },
    tabs: {
      query: async () => [options.tab],
      get: async () => options.tab,
      create: async () => ({}),
      sendMessage: async (id, message) => {
        calls.stop.push({ id, message });
        return {};
      },
    },
    scripting: {
      executeScript: async scriptOptions => {
        calls.executeScript.push(scriptOptions);
        if (scriptOptions.func) return [{ result: options.overlayRunning ?? false }];
        if (scriptOptions.files?.includes('overlay.js') && options.failOverlay) throw new Error('inject failed');
        return [{ result: '' }];
      },
    },
    runtime: { sendMessage: async () => ({ type: 'QUEUED', pageOnly: false }) },
  };
  vi.stubGlobal('chrome', chrome);
  return { chrome, storage, calls };
}

async function loadPopup() {
  await import('../../connectors/chrome/popup.js');
}

beforeEach(() => {
  document.body.innerHTML = bodyHtml;
  document.documentElement.lang = 'en';
  document.documentElement.dir = 'ltr';
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('Collector popup page switch', () => {
  it('shows the current site domain and an off switch without host access', async () => {
    const { calls } = setupChrome({ tab: deviantArt, overlayRunning: false });
    await loadPopup();
    await vi.waitFor(() => expect(document.querySelector('#site-section')!.hidden).toBe(false));
    expect(document.querySelector('#site-toggle-label')!.textContent).toBe(
      'siteToggleLabel:www.deviantart.com',
    );
    expect(document.querySelector('#site-toggle')!.getAttribute('aria-checked')).toBe('false');
    expect(document.querySelector('#site-toggle-state')!.textContent).toBe('siteToggleOff');
    expect(calls.executeScript.some(call => call.files?.includes('overlay.js'))).toBe(false);
  });

  it('injects the overlay on the current page when turned on', async () => {
    const { calls } = setupChrome({ tab: deviantArt, overlayRunning: false });
    await loadPopup();
    await vi.waitFor(() => expect(document.querySelector('#site-section')!.hidden).toBe(false));
    await vi.waitFor(() => expect((document.querySelector('#site-toggle') as HTMLButtonElement).disabled).toBe(false));
    (document.querySelector('#site-toggle') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(
      document.querySelector('#site-toggle')!.getAttribute('aria-checked'),
    ).toBe('true'));
    expect(calls.executeScript).toContainEqual({ target: { tabId: 1 }, files: ['overlay.js'] });
    expect(document.querySelector('#site-toggle-state')!.textContent).toBe('siteToggleOn');
    expect(document.querySelector('#info')!.textContent).toBe('siteEnabled:www.deviantart.com');
  });

  it('stops the overlay when turned off', async () => {
    const { calls } = setupChrome({ tab: deviantArt, overlayRunning: true });
    await loadPopup();
    await vi.waitFor(() => expect(
      document.querySelector('#site-toggle')!.getAttribute('aria-checked'),
    ).toBe('true'));
    await vi.waitFor(() => expect((document.querySelector('#site-toggle') as HTMLButtonElement).disabled).toBe(false));
    (document.querySelector('#site-toggle') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(
      document.querySelector('#site-toggle')!.getAttribute('aria-checked'),
    ).toBe('false'));
    expect(calls.stop).toContainEqual({
      id: 1,
      message: expect.objectContaining({ type: 'STOP', protocolVersion: 1 }),
    });
    expect(document.querySelector('#site-toggle-state')!.textContent).toBe('siteToggleOff');
    expect(document.querySelector('#info')!.textContent).toBe('siteDisabled:www.deviantart.com');
  });

  it('keeps the switch off and explains when overlay injection fails', async () => {
    const { calls } = setupChrome({ tab: deviantArt, overlayRunning: false, failOverlay: true });
    await loadPopup();
    await vi.waitFor(() => expect(document.querySelector('#site-section')!.hidden).toBe(false));
    await vi.waitFor(() => expect((document.querySelector('#site-toggle') as HTMLButtonElement).disabled).toBe(false));
    (document.querySelector('#site-toggle') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(document.querySelector('#info')!.textContent).toBe('siteToggleFailed'));
    expect(document.querySelector('#site-toggle')!.getAttribute('aria-checked')).toBe('false');
    expect(calls.executeScript.some(call => call.files?.includes('overlay.js'))).toBe(true);
  });
});

describe('Collector popup gallery and privacy states', () => {
  it('injects the relay on the configured gallery tab', async () => {
    const galleryTab: Tab = { id: 2, url: 'https://www.certified-handmade.com/collect' };
    const { calls } = setupChrome({
      tab: galleryTab,
      storage: { galleryOrigin: 'https://www.certified-handmade.com' },
    });
    await loadPopup();
    await vi.waitFor(() => expect(document.querySelector('#gallery-sync')!.hidden).toBe(false));
    expect(calls.executeScript).toContainEqual({ target: { tabId: 2 }, files: ['relay.js'] });
    expect(document.querySelector('#site-section')!.hidden).toBe(true);
  });

  it('hides the site switch on private AI chat URLs', async () => {
    const { calls } = setupChrome({ tab: { id: 3, url: 'https://chatgpt.com/c/abc' } });
    await loadPopup();
    await vi.waitFor(() => expect(document.querySelector('#info')!.textContent).toBe('privateChat'));
    expect(document.querySelector('#site-section')!.hidden).toBe(true);
    expect(calls.executeScript.some(call => call.files?.includes('overlay.js'))).toBe(false);
  });
});
