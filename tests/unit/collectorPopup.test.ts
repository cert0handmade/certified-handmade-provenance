// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Tab = { id: number; url: string };
type Script = { id: string; matches: string[]; js: string[]; runAt: string };

interface ChromeMock {
  i18n: { getMessage: (key: string, substitutions?: string[]) => string };
  storage: {
    local: {
      get: (defaults: Record<string, unknown>) => Promise<Record<string, unknown>>;
      set: (values: Record<string, unknown>) => Promise<void>;
    };
  };
  tabs: {
    query: (query?: { url?: string }) => Promise<Tab[]>;
    get: (id: number) => Promise<Tab>;
    create: (options: { url: string }) => Promise<unknown>;
    sendMessage: (id: number, message: unknown) => Promise<unknown>;
  };
  scripting: {
    executeScript: (options: unknown) => Promise<unknown[]>;
    getRegisteredContentScripts: (filter: { ids: string[] }) => Promise<Script[]>;
    registerContentScripts: (scripts: Script[]) => Promise<void>;
    unregisterContentScripts: (filter: { ids: string[] }) => Promise<void>;
  };
  permissions: {
    contains: (permissions: { origins: string[] }) => Promise<boolean>;
    request: (permissions: { origins: string[] }) => Promise<boolean>;
    remove: (permissions: { origins: string[] }) => Promise<boolean>;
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
const sitePattern = 'https://www.deviantart.com/*';
const scriptId = 'chm-site-www.deviantart.com';
const siteScript: Script = {
  id: scriptId, matches: [sitePattern], js: ['overlay.js'], runAt: 'document_idle',
};

function setupChrome(options: {
  tab: Tab;
  hasPermission?: boolean;
  granted?: boolean;
  registered?: Script[];
  storage?: Record<string, unknown>;
}) {
  const storage: Record<string, unknown> = { ...options.storage };
  const registered = new Map<string, Script>((options.registered ?? []).map(script => [script.id, script]));
  const calls = {
    executeScript: [] as unknown[],
    register: [] as Script[],
    unregister: [] as string[],
    stop: [] as { id: number; message: unknown }[],
    remove: [] as string[],
    request: [] as string[],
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
      query: async query => {
        if (query?.url) {
          const prefix = query.url.replace(/\/\*$/, '');
          return [options.tab].filter(tab => tab.url.startsWith(prefix));
        }
        return [options.tab];
      },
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
        return [{ result: '' }];
      },
      getRegisteredContentScripts: async ({ ids }) => ids
        .map(id => registered.get(id))
        .filter((script): script is Script => Boolean(script)),
      registerContentScripts: async scripts => {
        calls.register.push(...scripts);
        for (const script of scripts) registered.set(script.id, script);
      },
      unregisterContentScripts: async ({ ids }) => {
        calls.unregister.push(...ids);
        for (const id of ids) registered.delete(id);
      },
    },
    permissions: {
      contains: async () => options.hasPermission ?? false,
      request: async permissions => {
        calls.request.push(...permissions.origins);
        return options.granted ?? true;
      },
      remove: async permissions => {
        calls.remove.push(...permissions.origins);
        return true;
      },
    },
    runtime: { sendMessage: async () => ({ type: 'QUEUED', pageOnly: false }) },
  };
  vi.stubGlobal('chrome', chrome);
  return { chrome, storage, registered, calls };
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

describe('Collector popup site switch', () => {
  it('shows the current site domain and an off switch without requesting access', async () => {
    const { calls } = setupChrome({ tab: deviantArt });
    await loadPopup();
    await vi.waitFor(() => expect(document.querySelector('#site-section')!.hidden).toBe(false));
    expect(document.querySelector('#site-toggle-label')!.textContent).toBe(
      'siteToggleLabel:www.deviantart.com',
    );
    expect(document.querySelector('#site-toggle')!.getAttribute('aria-checked')).toBe('false');
    expect(document.querySelector('#site-toggle-state')!.textContent).toBe('siteToggleOff');
    expect(calls.request).toEqual([]);
    expect(calls.register).toEqual([]);
  });

  it('requests only the current origin, registers the overlay and stores the enabled site', async () => {
    const { storage, calls } = setupChrome({ tab: deviantArt, granted: true });
    await loadPopup();
    await vi.waitFor(() => expect(document.querySelector('#site-section')!.hidden).toBe(false));
    await vi.waitFor(() => expect((document.querySelector('#site-toggle') as HTMLButtonElement).disabled).toBe(false));
    (document.querySelector('#site-toggle') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(
      document.querySelector('#site-toggle')!.getAttribute('aria-checked'),
    ).toBe('true'));
    expect(calls.request).toEqual([sitePattern]);
    expect(calls.register).toEqual([siteScript]);
    expect(calls.executeScript).toContainEqual({ target: { tabId: 1 }, files: ['overlay.js'] });
    expect(storage.enabledSites).toEqual(['https://www.deviantart.com']);
    expect(document.querySelector('#site-toggle-state')!.textContent).toBe('siteToggleOn');
    expect(document.querySelector('#info')!.textContent).toBe('siteEnabled:www.deviantart.com');
  });

  it('keeps the switch off and explains when site access is denied', async () => {
    const { calls } = setupChrome({ tab: deviantArt, granted: false });
    await loadPopup();
    await vi.waitFor(() => expect(document.querySelector('#site-section')!.hidden).toBe(false));
    await vi.waitFor(() => expect((document.querySelector('#site-toggle') as HTMLButtonElement).disabled).toBe(false));
    (document.querySelector('#site-toggle') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(document.querySelector('#info')!.textContent).toBe('sitePermissionDenied'));
    expect(document.querySelector('#site-toggle')!.getAttribute('aria-checked')).toBe('false');
    expect(calls.register).toEqual([]);
  });

  it('unregisters, stops overlays, removes the permission and clears the stored site when turned off', async () => {
    const { storage, calls } = setupChrome({
      tab: deviantArt,
      hasPermission: true,
      registered: [siteScript],
      storage: { enabledSites: ['https://www.deviantart.com'] },
    });
    await loadPopup();
    await vi.waitFor(() => expect(
      document.querySelector('#site-toggle')!.getAttribute('aria-checked'),
    ).toBe('true'));
    await vi.waitFor(() => expect((document.querySelector('#site-toggle') as HTMLButtonElement).disabled).toBe(false));
    (document.querySelector('#site-toggle') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(
      document.querySelector('#site-toggle')!.getAttribute('aria-checked'),
    ).toBe('false'));
    expect(calls.unregister).toContain(scriptId);
    expect(calls.stop).toContainEqual({
      id: 1,
      message: expect.objectContaining({ type: 'STOP', protocolVersion: 1 }),
    });
    expect(calls.remove).toEqual([sitePattern]);
    expect(storage.enabledSites).toEqual([]);
    expect(document.querySelector('#site-toggle-state')!.textContent).toBe('siteToggleOff');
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
    expect(calls.request).toEqual([]);
  });
});
