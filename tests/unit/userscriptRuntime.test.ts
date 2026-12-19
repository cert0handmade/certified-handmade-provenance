// @vitest-environment-options {"url":"https://www.deviantart.com/h0ll0wl/art/Bubble-Tea-1268665583"}
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const pageUrl = 'https://www.deviantart.com/h0ll0wl/art/Bubble-Tea-1268665583';

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
  vi.resetModules();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('CHM Collect userscript runtime', () => {
  it('adds the mobile panel and opens the page confirmation screen', async () => {
    const open = vi.fn(() => ({ opener: null }));
    vi.stubGlobal('open', open);
    await import('../../connectors/userscripts/chm-collect.user.js');
    const panel = document.getElementById('chm-collect-panel');
    expect(panel).toBeTruthy();
    const buttons = panel!.querySelectorAll('button');
    expect(buttons).toHaveLength(3);
    buttons[0].click();
    expect(open).toHaveBeenCalledWith(
      `https://www.certified-handmade.com/collect#v=1&add=${encodeURIComponent(pageUrl)}`,
      '_blank',
      'noopener',
    );
  });

  it('passes the public preview image URL from og:image', async () => {
    document.head.innerHTML = '<meta property="og:image" content="https://img.example.org/art.jpg">';
    const open = vi.fn(() => ({ opener: null }));
    vi.stubGlobal('open', open);
    await import('../../connectors/userscripts/chm-collect.user.js');
    const buttons = document.getElementById('chm-collect-panel')!.querySelectorAll('button');
    buttons[1].click();
    expect(open).toHaveBeenCalledWith(
      `https://www.certified-handmade.com/collect#v=1&add=${encodeURIComponent(pageUrl)}` +
        `&image=${encodeURIComponent('https://img.example.org/art.jpg')}`,
      '_blank',
      'noopener',
    );
  });

  it('falls back to the page-only capture when no preview is found', async () => {
    const open = vi.fn(() => ({ opener: null }));
    vi.stubGlobal('open', open);
    await import('../../connectors/userscripts/chm-collect.user.js');
    const panel = document.getElementById('chm-collect-panel')!;
    panel.querySelectorAll('button')[1].click();
    expect(open).toHaveBeenCalledWith(
      `https://www.certified-handmade.com/collect#v=1&add=${encodeURIComponent(pageUrl)}`,
      '_blank',
      'noopener',
    );
    expect(panel.querySelector('[data-chm-status]')!.textContent).toMatch(/No preview image found/);
  });
});
