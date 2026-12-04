// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  validateTrustedSnsUrl,
  validateTrustedWebsiteUrl,
} from '../../src/core/security/urlGuard';

describe('harmful-URL deny policy', () => {
  it('accepts ordinary websites, portfolios and profile pages', () => {
    for (const url of [
      'https://artist.example.com/',
      'https://artist.example.com/gallery',
      'https://artist.example.com/works/123',
      'https://artist.example.com/portfolio',
      'https://artist.example.com/about',
      'https://artist.example.com/commissions',
      'https://new-artist.example.net/',
    ]) {
      expect(validateTrustedWebsiteUrl(url).ok, url).toBe(true);
    }
  });

  it('rejects insecure protocols, IPs, punycode and shorteners', () => {
    expect(validateTrustedWebsiteUrl('http://artist.example.com/').ok).toBe(false);
    expect(validateTrustedWebsiteUrl('https://127.0.0.1/').ok).toBe(false);
    expect(validateTrustedWebsiteUrl('https://xn--80ak6aa92e.com/').ok).toBe(false);
    expect(validateTrustedWebsiteUrl('https://bit.ly/abc').ok).toBe(false);
  });

  it('rejects adult, spam and piracy URLs', () => {
    expect(validateTrustedWebsiteUrl('https://onlyfans.com/artist').ok).toBe(false);
    expect(validateTrustedWebsiteUrl('https://artist.example.com/works/adult').ok).toBe(false);
    expect(validateTrustedWebsiteUrl('https://artist.example.com/gallery?r18=1').ok).toBe(false);
    expect(validateTrustedWebsiteUrl('https://casino.example.com/').ok).toBe(false);
    expect(validateTrustedWebsiteUrl('https://mega.nz/file/abc').ok).toBe(false);
    expect(validateTrustedWebsiteUrl('https://mediafire.com/file/abc').ok).toBe(false);
  });

  it('rejects executable and archive links', () => {
    expect(validateTrustedWebsiteUrl('https://artist.example.com/setup.exe').ok).toBe(false);
    expect(validateTrustedWebsiteUrl('https://artist.example.com/archive.zip').ok).toBe(false);
  });
});

describe('SNS links use the same harmful-URL policy', () => {
  it('accepts hand-drawn commerce and ordinary sites', () => {
    const urls = [
      'https://dlsite.com/maniax/',
      'https://www.fantia.jp/artist',
      'https://ci-en.net/creator/1',
      'https://www.fanbox.cc/@artist',
      'https://booth.pm/ja/items/1',
      'https://skeb.jp/@artist',
      'https://pixiv.net/users/1',
      'https://x.com/artist',
      'https://misskey.io/@artist',
      'https://random-artist.example.com/',
    ];
    for (const url of urls) {
      expect(validateTrustedSnsUrl(url).ok, url).toBe(true);
    }
  });

  it('still rejects adult and harmful hosts', () => {
    expect(validateTrustedSnsUrl('https://onlyfans.com/artist').ok).toBe(false);
    expect(validateTrustedSnsUrl('https://subscribestar.adult/artist').ok).toBe(false);
    expect(validateTrustedSnsUrl('https://mega.nz/file/abc').ok).toBe(false);
  });
});
