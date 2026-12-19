// @vitest-environment-options {"url":"https://art.test/page"}
import { afterEach, describe, expect, it } from 'vitest';
import { extractPagePreview } from '../../connectors/chrome/page-preview.js';

afterEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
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
