#!/usr/bin/env node
/**
 * Zero-dependency production static server for the self-hosted web build.
 *
 * It serves `dist/` with the same SPA fallback and security headers the
 * Cloudflare Pages deployment uses, over plain HTTP, so it can sit behind any
 * TLS-terminating reverse proxy (Caddy, nginx, Cloudflare Tunnel, ...).
 *
 * Usage:
 *   node scripts/serve-dist.mjs [--port 8080] [--host 127.0.0.1] [--dir dist]
 *
 * No npm dependencies, no network calls, no telemetry.
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const APP_VERSION = (() => {
  try {
    return JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')).version;
  } catch {
    return 'unknown';
  }
})();

const DEFAULTS = {
  port: 8080,
  host: '127.0.0.1',
  dir: join(REPO_ROOT, 'dist'),
};

const SECURITY_HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; " +
    "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; " +
    'frame-src https://accounts.google.com/gsi/; img-src \'self\' blob: data: https:; media-src \'self\' blob: data: https:; ' +
    "font-src 'self'; connect-src 'self' blob: wss: https:; worker-src 'self'; " +
    "manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; " +
    "frame-ancestors 'none'",
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy':
    'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
};

const MIME_TYPES = {
  '.avif': 'image/avif',
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.htm': 'text/html; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.mp4': 'video/mp4',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webm': 'video/webm',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
};

const COMPRESSIBLE = new Set([
  '.css',
  '.html',
  '.js',
  '.json',
  '.map',
  '.mjs',
  '.svg',
  '.txt',
  '.webmanifest',
  '.xml',
]);

const gzipCache = new Map();
const GZIP_CACHE_LIMIT = 128;
// Do not buffer very large files in memory just to compress them.
const MAX_GZIP_BYTES = 5 * 1024 * 1024;

function parseArgs(argv) {
  const options = { ...DEFAULTS, help: false, version: false, verbose: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const takeValue = () => {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) {
        fail(`Missing value for ${arg}`);
      }
      i += 1;
      return value;
    };
    switch (arg) {
      case '--port':
        options.port = Number.parseInt(takeValue(), 10);
        break;
      case '--host':
        options.host = takeValue();
        break;
      case '--dir':
        options.dir = resolve(takeValue());
        break;
      case '--verbose':
        options.verbose = true;
        break;
      case '--version':
        options.version = true;
        break;
      case '-h':
      case '--help':
        options.help = true;
        break;
      default:
        fail(`Unknown option: ${arg}`);
    }
  }
  return options;
}

function fail(message) {
  process.stderr.write(`serve-dist: ${message}\n`);
  process.exit(1);
}

function printHelp() {
  process.stdout.write(
    [
      'Certified Handmade self-hosted static server',
      '',
      'Usage: node scripts/serve-dist.mjs [options]',
      '',
      '  --port <n>     TCP port to listen on (default: 8080)',
      '  --host <addr>  Interface to bind (default: 127.0.0.1)',
      '  --dir <path>   Directory to serve (default: <repo>/dist)',
      '  --verbose      Log every request',
      '  --version      Print the app version and exit',
      '  -h, --help     Show this help',
      '',
      'The server speaks plain HTTP. Put it behind Caddy/nginx/Cloudflare Tunnel',
      'so browsers get HTTPS (Web Crypto and service workers require a secure context).',
      '',
    ].join('\n'),
  );
}

function cacheControlFor(pathname) {
  if (pathname === '/' || pathname.endsWith('.html')) return 'no-cache';
  if (pathname === '/sw.js' || pathname === '/manifest.webmanifest') {
    return 'no-cache, no-store, must-revalidate';
  }
  if (pathname.startsWith('/assets/')) return 'public, max-age=31536000, immutable';
  if (pathname.startsWith('/.well-known/')) return 'no-cache';
  return 'public, max-age=3600';
}

function contentTypeFor(filePath) {
  return MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

function gzipFor(filePath, buffer, stats) {
  const key = `${filePath}:${stats.size}:${stats.mtimeMs}`;
  const cached = gzipCache.get(key);
  if (cached) return cached;
  const compressed = gzipSync(buffer, { level: 6 });
  if (gzipCache.size >= GZIP_CACHE_LIMIT) {
    gzipCache.delete(gzipCache.keys().next().value);
  }
  gzipCache.set(key, compressed);
  return compressed;
}

function isValidHostHeader(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 255) return false;
  if (/[\s\x00-\x1f\x7f]/.test(value)) return false;
  const match = /^(\[[0-9a-fA-F:.]+\]|[A-Za-z0-9._-]+)(?::(\d{1,5}))?$/.exec(value);
  if (!match) return false;
  if (match[2] !== undefined) {
    const port = Number(match[2]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return false;
  }
  return true;
}

function applyBaseHeaders(res) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    res.setHeader(name, value);
  }
}

function sendJson(res, statusCode, payload) {
  const body = Buffer.from(`${JSON.stringify(payload)}\n`, 'utf8');
  applyBaseHeaders(res);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendText(res, statusCode, message) {
  const body = Buffer.from(`${message}\n`, 'utf8');
  applyBaseHeaders(res);
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendFile(req, res, filePath, pathname, options) {
  let stats;
  let realFile;
  try {
    stats = statSync(filePath);
    if (!stats.isFile()) return false;
    // Resolve symlinks and keep the served file inside the static root.
    realFile = realpathSync(filePath);
  } catch {
    return false;
  }
  const root = options.realRoot;
  if (root && realFile !== root && !realFile.startsWith(`${root}${sep}`)) {
    return false;
  }

  const etag = `"${stats.size.toString(16)}-${Math.floor(stats.mtimeMs).toString(16)}"`;
  const headers = {
    'Content-Type': contentTypeFor(filePath),
    'Cache-Control': cacheControlFor(pathname),
    'Last-Modified': stats.mtime.toUTCString(),
    ETag: etag,
  };
  applyBaseHeaders(res);

  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return true;
  }

  const type = headers['Content-Type'];
  const wantsGzip = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
  const mime = type.split(';')[0];
  const canGzip =
    wantsGzip &&
    COMPRESSIBLE.has(extname(filePath).toLowerCase()) &&
    stats.size > 1024 &&
    stats.size <= MAX_GZIP_BYTES &&
    mime !== 'image/svg+xml';

  if (canGzip) {
    let buffer;
    try {
      buffer = readFileSync(filePath);
    } catch {
      return false;
    }
    const compressed = gzipFor(filePath, buffer, stats);
    headers['Content-Encoding'] = 'gzip';
    headers['Content-Length'] = compressed.length;
    headers.Vary = 'Accept-Encoding';
    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    res.end(compressed);
    return true;
  }

  headers['Content-Length'] = stats.size;
  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  const stream = createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) sendText(res, 500, 'Internal server error');
    else res.destroy();
  });
  stream.pipe(res);
  return true;
}

function createApp(options) {
  const distDir = options.dir;
  if (!existsSync(distDir) || !statSync(distDir).isDirectory()) {
    fail(`static directory not found: ${distDir} (run "npm run build" first)`);
  }
  const indexPath = join(distDir, 'index.html');
  if (!existsSync(indexPath)) {
    fail(`missing ${indexPath} (run "npm run build" first)`);
  }
  const realRoot = realpathSync(distDir);

  return (req, res) => {
    const startedAt = Date.now();
    const finish = () => {
      if (options.verbose) {
        process.stdout.write(
          `${new Date().toISOString()} ${req.method} ${req.url} -> ${res.statusCode} (${Date.now() - startedAt}ms)\n`,
        );
      }
    };
    res.on('finish', finish);

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      sendText(res, 405, 'Method not allowed');
      return;
    }

    // Validate the Host header shape (proxy-safe, no reflection). DNS-rebinding
    // exposure is bounded by the loopback default bind.
    const hostHeader = req.headers.host;
    if (hostHeader !== undefined && !isValidHostHeader(hostHeader)) {
      sendText(res, 400, 'Bad request');
      return;
    }

    const rawPath = (req.url ?? '/').split('?')[0].split('#')[0];
    if (
      rawPath.includes('\\') ||
      /(^|\/)\.\.(\/|$)/.test(rawPath) ||
      /%2e%2e/i.test(rawPath)
    ) {
      sendText(res, 400, 'Bad request');
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch {
      sendText(res, 400, 'Bad request');
      return;
    }

    if (pathname.includes('\0') || pathname.includes('\\') || pathname.split('/').includes('..')) {
      sendText(res, 400, 'Bad request');
      return;
    }

    if (pathname === '/__chm_health') {
      sendJson(res, 200, {
        app: 'certified-handmade-selfhosted',
        status: 'ok',
        version: APP_VERSION,
      });
      return;
    }

    const normalized = normalize(pathname);
    let filePath = resolve(distDir, `.${normalized}`);
    if (filePath !== distDir && !filePath.startsWith(`${distDir}${sep}`)) {
      sendText(res, 403, 'Forbidden');
      return;
    }

    if (existsSync(filePath) && statSync(filePath).isDirectory()) {
      filePath = join(filePath, 'index.html');
    }

    if (sendFile(req, res, filePath, pathname, { ...options, realRoot })) return;

    // SPA fallback: extensionless paths are client-side routes (/create,
    // /verify, /p, ...). Requests that clearly ask for a file still 404.
    const hasExtension = extname(pathname) !== '';
    if (!hasExtension) {
      if (sendFile(req, res, indexPath, '/', { ...options, realRoot })) return;
    }

    if (pathname.startsWith('/assets/')) {
      sendText(res, 404, 'Not found');
      return;
    }
    sendText(res, 404, 'Not found');
  };
}

const options = parseArgs(process.argv.slice(2));

if (options.version) {
  process.stdout.write(`${APP_VERSION}\n`);
  process.exit(0);
}
if (options.help) {
  printHelp();
  process.exit(0);
}
if (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535) {
  fail(`invalid port: ${options.port}`);
}

const server = createServer(createApp(options));

// Bound per-connection resource usage behind a reverse proxy.
server.requestTimeout = 30_000;
server.headersTimeout = 15_000;
server.keepAliveTimeout = 5_000;
server.maxRequestsPerSocket = 100;

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    fail(
      `port ${options.port} is already in use. Stop the other process or pass --port.`,
    );
  }
  if (error.code === 'EACCES') {
    fail(`not allowed to bind ${options.host}:${options.port} (try a port above 1024).`);
  }
  fail(error.message);
});

server.listen(options.port, options.host, () => {
  const displayHost = options.host === '0.0.0.0' ? '127.0.0.1' : options.host;
  process.stdout.write(
    [
      `Certified Handmade self-hosted server v${APP_VERSION}`,
      `  serving  ${options.dir}`,
      `  url      http://${displayHost}:${options.port}`,
      `  health   http://${displayHost}:${options.port}/__chm_health`,
      '',
      'Plain HTTP only: terminate TLS in front of it (Caddy, nginx, Cloudflare Tunnel).',
      'Press Ctrl+C to stop.',
      '',
    ].join('\n'),
  );
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
