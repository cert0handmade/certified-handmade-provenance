import { describe, expect, it } from 'vitest';
import {
  CANONICAL_ORIGIN,
  resolveEdgeSeoPatch,
  SUPPORTED_LOCALES,
} from '../../functions/_lib/seoRewrite';

describe('resolveEdgeSeoPatch (Cloudflare Pages multilingual SEO)', () => {
  it('returns null when hl query is omitted or unsupported', () => {
    expect(resolveEdgeSeoPatch(new URL('https://www.certified-handmade.com/'))).toBeNull();
    expect(resolveEdgeSeoPatch(new URL('https://www.certified-handmade.com/docs'))).toBeNull();
    expect(resolveEdgeSeoPatch(new URL('https://www.certified-handmade.com/?hl=xx'))).toBeNull();
  });

  it('produces self-referencing canonical and localized metadata for Japanese home', () => {
    const patch = resolveEdgeSeoPatch(new URL('https://www.certified-handmade.com/?hl=ja'));
    expect(patch).not.toBeNull();
    expect(patch!.locale.lang).toBe('ja');
    expect(patch!.locale.dir).toBe('ltr');
    expect(patch!.locale.ogLocale).toBe('ja_JP');
    expect(patch!.canonicalUrl).toBe(`${CANONICAL_ORIGIN}/?hl=ja`);
    expect(patch!.isHomePath).toBe(true);
    expect(patch!.locale.homeTitle).toContain('手描き証明');
  });

  it('sets RTL direction for Arabic and preserves sub-route path in canonical', () => {
    const patch = resolveEdgeSeoPatch(new URL('https://www.certified-handmade.com/create?hl=ar'));
    expect(patch).not.toBeNull();
    expect(patch!.locale.lang).toBe('ar');
    expect(patch!.locale.dir).toBe('rtl');
    expect(patch!.canonicalUrl).toBe(`${CANONICAL_ORIGIN}/create?hl=ar`);
    expect(patch!.isHomePath).toBe(false);
  });

  it('covers all 13 explicit hreflang locales declared in sitemap.xml', () => {
    const expected = ['en', 'ja', 'zh-CN', 'zh-TW', 'ko', 'ru', 'uk', 'es', 'fr', 'de', 'pt', 'it', 'ar'];
    for (const code of expected) {
      expect(SUPPORTED_LOCALES[code]).toBeDefined();
      const patch = resolveEdgeSeoPatch(new URL(`https://www.certified-handmade.com/verify?hl=${code}`));
      expect(patch?.canonicalUrl).toBe(`${CANONICAL_ORIGIN}/verify?hl=${code}`);
    }
  });
});
