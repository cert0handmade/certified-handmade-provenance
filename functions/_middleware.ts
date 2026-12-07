import { resolveEdgeSeoPatch } from './_lib/seoRewrite';

interface CfElement {
  setAttribute(name: string, value: string): void;
  setInnerContent(content: string): void;
}

interface CfHtmlRewriter {
  on(selector: string, handler: { element(el: CfElement): void }): CfHtmlRewriter;
  transform(response: Response): Response;
}

interface CfHtmlRewriterConstructor {
  new (): CfHtmlRewriter;
}

interface PagesFunctionContext {
  request: Request;
  next: () => Promise<Response>;
}

/**
 * Cloudflare Pages Middleware:
 * When a localized URL (`?hl=ja`, `?hl=zh-CN`, `?hl=ar`, etc.) is requested,
 * rewrites the initial HTML's `<html lang/dir>`, self-referencing `canonical`,
 * `og:url`, `og:locale`, and localized home title/description at the edge so
 * search engines and social crawlers index each hreflang variant properly.
 */
export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  const response = await context.next();
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('text/html')) {
    return response;
  }

  const url = new URL(context.request.url);
  // Missing hashed assets under /assets/* must return 404 rather than the SPA
  // index.html fallback (which triggers MIME-type errors and poisons SW caches).
  if (url.pathname.startsWith('/assets/')) {
    return new Response('Asset not found', {
      status: 404,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
      },
    });
  }

  const patch = resolveEdgeSeoPatch(url);
  if (!patch) {
    return response;
  }

  const Rewriter = (globalThis as unknown as { HTMLRewriter?: CfHtmlRewriterConstructor }).HTMLRewriter;
  if (!Rewriter) {
    return response;
  }

  const rewriter = new Rewriter()
    .on('html', {
      element(el) {
        el.setAttribute('lang', patch.locale.lang);
        el.setAttribute('dir', patch.locale.dir);
      },
    })
    .on('link[rel="canonical"]', {
      element(el) {
        el.setAttribute('href', patch.canonicalUrl);
      },
    })
    .on('meta[property="og:url"]', {
      element(el) {
        el.setAttribute('content', patch.canonicalUrl);
      },
    })
    .on('meta[property="og:locale"]', {
      element(el) {
        el.setAttribute('content', patch.locale.ogLocale);
      },
    });

  if (patch.isHomePath) {
    rewriter
      .on('title', {
        element(el) {
          el.setInnerContent(patch.locale.homeTitle);
        },
      })
      .on('meta[name="description"]', {
        element(el) {
          el.setAttribute('content', patch.locale.homeDescription);
        },
      })
      .on('meta[property="og:title"]', {
        element(el) {
          el.setAttribute('content', patch.locale.homeTitle);
        },
      })
      .on('meta[property="og:description"]', {
        element(el) {
          el.setAttribute('content', patch.locale.homeDescription);
        },
      })
      .on('meta[name="twitter:title"]', {
        element(el) {
          el.setAttribute('content', patch.locale.homeTitle);
        },
      })
      .on('meta[name="twitter:description"]', {
        element(el) {
          el.setAttribute('content', patch.locale.homeDescription);
        },
      });
  }

  const rewritten = rewriter.transform(response);
  const headers = new Headers(rewritten.headers);
  headers.set('X-CHM-Locale', patch.locale.lang);

  return new Response(rewritten.body, {
    status: rewritten.status,
    statusText: rewritten.statusText,
    headers,
  });
}
