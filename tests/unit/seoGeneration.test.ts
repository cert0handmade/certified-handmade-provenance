import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(process.cwd());

describe('SEO, JSON-LD, OGP & AEO (llms.txt) assets', () => {
  it('includes SoftwareApplication, FAQPage, HowTo JSON-LD, multilingual hreflang, and OGP image in index.html', () => {
    const indexHtml = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');

    // Multilingual hreflang
    expect(indexHtml).toContain('hreflang="x-default"');
    expect(indexHtml).toContain('hreflang="en"');
    expect(indexHtml).toContain('hreflang="ja"');
    expect(indexHtml).toContain('hreflang="zh-CN"');
    expect(indexHtml).toContain('hreflang="zh-TW"');
    expect(indexHtml).toContain('hreflang="ko"');

    // Canonical, robots, OGP & Twitter Card
    expect(indexHtml).toContain('rel="canonical" href="https://www.certified-handmade.com/"');
    expect(indexHtml).toContain('name="robots" content="index, follow');
    expect(indexHtml).toContain('property="og:site_name" content="Certified Handmade | 手描き証明"');
    expect(indexHtml).toContain('property="og:image" content="https://www.certified-handmade.com/og-image.png"');
    expect(indexHtml).toContain('name="twitter:card" content="summary_large_image"');
    expect(indexHtml).toContain('name="twitter:site" content="@cert_handmade"');
    expect(indexHtml).toContain('name="twitter:image" content="https://www.certified-handmade.com/og-image.png"');

    // JSON-LD structured data
    const jsonLdMatch = indexHtml.match(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
    );
    expect(jsonLdMatch).not.toBeNull();
    const parsed = JSON.parse(jsonLdMatch![1]);
    const types = parsed['@graph'].flatMap((node: { '@type': string | string[] }) =>
      Array.isArray(node['@type']) ? node['@type'] : [node['@type']],
    );
    expect(types).toContain('Organization');
    expect(types).toContain('WebSite');
    expect(types).toContain('WebApplication');
    expect(types).toContain('SoftwareApplication');
    expect(types).toContain('FAQPage');
    expect(types).toContain('HowTo');

    const sameAs = parsed['@graph'].flatMap(
      (node: { sameAs?: string[] }) => node.sameAs ?? [],
    );
    for (const officialUrl of [
      'https://gravatar.com/cert0handmade',
      'https://x.com/cert_handmade',
      'https://bsky.app/profile/certified-handmade.com',
      'https://www.instagram.com/cert_handmade/',
      'https://note.com/cert_handmade',
      'https://www.youtube.com/@cert_handmade',
      'https://www.pinterest.com/cert_handmade/',
      'https://www.tiktok.com/@cert_handmade',
      'https://www.tumblr.com/cert0handmade',
      'https://www.facebook.com/profile.php?id=61597346931012',
      'https://github.com/cert0handmade',
    ]) {
      expect(sameAs).toContain(officialUrl);
    }

    const graph = parsed['@graph'] as Array<{
      '@type': string | string[];
      sameAs?: string[];
      codeRepository?: string;
    }>;
    const orgNode = graph.find((node) => node['@type'] === 'Organization');
    const appNode = graph.find(
      (node) => Array.isArray(node['@type']) && node['@type'].includes('SoftwareApplication'),
    );

    expect(orgNode?.sameAs).toHaveLength(11);
    expect(new Set(orgNode?.sameAs).size).toBe(11);
    expect(appNode?.sameAs).toHaveLength(11);
    expect(new Set(appNode?.sameAs).size).toBe(11);
    expect(appNode?.codeRepository).toBe(
      'https://github.com/cert0handmade/certified-handmade-provenance',
    );
  });

  it('provides public/llms.txt, public/llms-full.txt, and public/og-image.png', () => {
    const llmsTxt = fs.readFileSync(path.join(repoRoot, 'public/llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(path.join(repoRoot, 'public/llms-full.txt'), 'utf8');

    expect(llmsTxt).toContain('Certified Handmade');
    expect(llmsTxt).toContain('sourceCommitmentHash');
    expect(llmsFullTxt).toContain('Google Drive');
    expect(llmsFullTxt).toContain('C2PA');
    expect(fs.existsSync(path.join(repoRoot, 'public/og-image.png'))).toBe(true);
  });

  it('configures generate-seo-pages.mjs to output multilingual sitemap.xml and robots.txt', () => {
    const script = fs.readFileSync(path.join(repoRoot, 'scripts/generate-seo-pages.mjs'), 'utf8');
    expect(script).toContain('sitemap.xml');
    expect(script).toContain('xhtml:link');
    expect(script).toContain('robots.txt');
    expect(script).toContain('Sitemap: https://www.certified-handmade.com/sitemap.xml');
  });
});
