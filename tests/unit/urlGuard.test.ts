// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  validateTrustedSnsUrl,
  validateTrustedWebsiteUrl,
} from '../../src/core/security/urlGuard';

describe('validateTrustedWebsiteUrl', () => {
  it('accepts ordinary portfolio and gallery URLs', () => {
    for (const url of [
      'https://artist.example.com/',
      'https://artist.example.com/gallery',
      'https://artist.example.com/works/123',
      'https://artist.example.com/portfolio',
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

  it('rejects adult and spam URLs', () => {
    expect(validateTrustedWebsiteUrl('https://onlyfans.com/artist').ok).toBe(false);
    expect(validateTrustedWebsiteUrl('https://artist.example.com/works/adult').ok).toBe(false);
    expect(validateTrustedWebsiteUrl('https://artist.example.com/gallery?r18=1').ok).toBe(false);
    expect(validateTrustedWebsiteUrl('https://casino.example/').ok).toBe(false);
  });

  it('rejects commission ToS and profile pages as gallery URLs', () => {
    expect(validateTrustedWebsiteUrl('https://artist.example.com/commissions').ok).toBe(false);
    expect(validateTrustedWebsiteUrl('https://artist.example.com/terms-of-service').ok).toBe(false);
    expect(validateTrustedWebsiteUrl('https://artist.example.com/about').ok).toBe(false);
    expect(validateTrustedWebsiteUrl('https://artist.example.com/profile').ok).toBe(false);
  });
});

describe('validateTrustedSnsUrl', () => {
  it('accepts hand-drawn commerce and Japanese illustrator platforms', () => {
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
    ];
    for (const url of urls) {
      expect(validateTrustedSnsUrl(url).ok, url).toBe(true);
    }
  });

  it('rejects live-action adult and non-trusted hosts', () => {
    expect(validateTrustedSnsUrl('https://onlyfans.com/artist').ok).toBe(false);
    expect(validateTrustedSnsUrl('https://subscribestar.adult/artist').ok).toBe(false);
    expect(validateTrustedSnsUrl('https://random.example/artist').ok).toBe(false);
  });
});
