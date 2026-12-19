// @vitest-environment-options {"url":"https://art.test/page"}
import { afterEach, describe, expect, it } from 'vitest';
import {
  normalizeEnabledSites, originFromMatchPattern, siteHostFromOrigin, siteMatchPattern,
  siteOriginFromUrl, siteScriptId, withSiteEnabled,
} from '../../connectors/chrome/site.js';
import { extractPagePreview } from '../../connectors/chrome/page-preview.js';

afterEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('site toggle helpers', () => {
  it('derives a canonical HTTPS origin and match pattern', () => {
    expect(siteOriginFromUrl('https://www.deviantart.com/h0ll0wl/art/Bubble-Tea-1268665583')).toBe(
      'https://www.deviantart.com',
    );
    expect(siteOriginFromUrl('http://www.deviantart.com/art')).toBeNull();
    expect(siteOriginFromUrl('https://www.deviantart.com:8443/art')).toBeNull();
    expect(siteOriginFromUrl('not a url')).toBeNull();
    expect(siteHostFromOrigin('https://www.deviantart.com')).toBe('www.deviantart.com');
    expect(siteMatchPattern('https://www.deviantart.com')).toBe('https://www.deviantart.com/*');
    expect(siteScriptId('https://www.deviantart.com')).toBe('chm-site-www.deviantart.com');
    expect(originFromMatchPattern('https://www.deviantart.com/*')).toBe('https://www.deviantart.com');
    expect(originFromMatchPattern('http://localhost/*')).toBeNull();
  });

  it('normalizes enabled sites and toggles one origin without duplicates', () => {
    expect(normalizeEnabledSites([
      'https://www.deviantart.com',
      'https://www.deviantart.com/',
      'https://www.deviantart.com/path',
      'http://example.org',
      'https://example.org:8443',
      'https://*.example.org',
      'https://art.test',
    ])).toEqual(['https://www.deviantart.com', 'https://art.test']);
    expect(withSiteEnabled(['https://art.test'], 'https://www.deviantart.com', true)).toEqual([
      'https://art.test', 'https://www.deviantart.com',
    ]);
    expect(withSiteEnabled(['https://art.test', 'https://www.deviantart.com'], 'https://art.test', false)).toEqual([
      'https://www.deviantart.com',
    ]);
  });
});

describe('page preview extraction', () => {
  it('reads social image metadata only from the expected origin', () => {
    document.head.innerHTML = '<meta property="og:image" content="/preview.jpg">';
    expect(extractPagePreview('https://art.test')).toBe('/preview.jpg');
    expect(extractPagePreview('https://other.test')).toBe('');
  });

  it('prefers a large playable video source over metadata', () => {
    document.head.innerHTML = '<meta property="og:image" content="/preview.jpg">';
    document.body.innerHTML = '<video width="320" height="240" src="/clip.mp4"></video>';
    const video = document.querySelector('video')!;
    video.getBoundingClientRect = () => ({ width: 320, height: 240 } as DOMRect);
    expect(extractPagePreview('https://art.test')).toBe('https://art.test/clip.mp4');
  });

  it('falls back to a large video poster', () => {
    document.body.innerHTML = '<video poster="/poster.jpg"></video>';
    const video = document.querySelector('video')!;
    video.getBoundingClientRect = () => ({ width: 320, height: 240 } as DOMRect);
    expect(extractPagePreview('https://art.test')).toBe('/poster.jpg');
  });
});
