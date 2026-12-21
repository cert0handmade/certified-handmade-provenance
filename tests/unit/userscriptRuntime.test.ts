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
    );
  });

  it('on iOS: navigates the current tab instead of calling window.open, and raises the panel', async () => {
    vi.stubGlobal('navigator', {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      platform: 'iPhone',
      maxTouchPoints: 5,
      language: 'en-US',
      onLine: true,
    });
    const assign = vi.fn();
    vi.stubGlobal('location', {
      protocol: 'https:',
      origin: 'https://www.deviantart.com',
      href: pageUrl,
      assign,
    });
    const open = vi.fn(() => ({ opener: null }));
    vi.stubGlobal('open', open);

    await import('../../connectors/userscripts/chm-collect.user.js');

    const panel = document.getElementById('chm-collect-panel')!;
    // 12px would sit under Safari's compact bottom toolbar.
    expect(panel.getAttribute('data-chm-ios')).toBe('true');
    const style = document.getElementById('chm-collect-style')!.textContent ?? '';
    expect(style).toContain('72px');

    panel.querySelectorAll('button')[0].click();
    expect(assign).toHaveBeenCalledWith(
      `https://www.certified-handmade.com/collect#v=1&add=${encodeURIComponent(pageUrl)}`,
    );
    expect(open).not.toHaveBeenCalled();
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
    );
    expect(panel.querySelector('[data-chm-status]')!.textContent).toMatch(/No preview image found/);
  });
});
