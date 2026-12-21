#!/usr/bin/env node
/**
 * measure-web-vitals — reproducible Core Web Vitals sampling for the built app.
 *
 * The performance budget in the implementation plan asks for measured numbers
 * under fixed conditions rather than claims, so every figure in
 * docs/PERFORMANCE.md can be regenerated with this script.
 *
 * It measures a cold, uncached mobile session on a throttled link:
 *   - viewport 390x844, deviceScaleFactor 2, touch, mobile UA
 *   - 4x CPU slowdown
 *   - 1.6 Mbps down / 750 kbps up / 150 ms latency
 *
 * Usage:
 *   npm run preview -- --port 4173        # in another shell
 *   node scripts/measure-web-vitals.mjs --route / --runs 3
 *
 * Notes:
 *   - Each run uses a fresh browser context, so nothing is served from the
 *     HTTP cache or a previous service worker.
 *   - The service worker is real, not blocked. Its precache adds background
 *     bytes after load, so `transferredKB` includes one-time PWA population as
 *     well as the critical path. For the critical path alone, compare the
 *     built `index`/`vendor`/`CSS` sizes printed by `npm run build`.
 */
import { chromium } from 'playwright';

function parseArgs(argv) {
  const args = {
    base: 'http://127.0.0.1:4173',
    route: '/',
    runs: 3,
    settle: 5000,
    json: null,
    downKbps: 1600,
    latencyMs: 150,
    cpu: 4,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (flag === '--base') args.base = value;
    else if (flag === '--route') args.route = value;
    else if (flag === '--runs') args.runs = Number(value);
    else if (flag === '--settle') args.settle = Number(value);
    else if (flag === '--down-kbps') args.downKbps = Number(value);
    else if (flag === '--latency-ms') args.latencyMs = Number(value);
    else if (flag === '--cpu') args.cpu = Number(value);
    else if (flag === '--json') args.json = value;
    else if (flag === '--help' || flag === '-h') {
      console.log(
        'usage: node scripts/measure-web-vitals.mjs [--base url] [--route /] [--runs 3] [--settle 5000] ' +
          '[--down-kbps 1600] [--latency-ms 150] [--cpu 4] [--json out.json]',
      );
      process.exit(0);
    }
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));

async function measureOnce(browser, route) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: args.latencyMs,
    downloadThroughput: (args.downKbps * 1024) / 8,
    uploadThroughput: (Math.max(750, args.downKbps / 2) * 1024) / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: args.cpu });

  const requests = [];
  page.on('response', async (response) => {
    try {
      const request = response.request();
      requests.push({
        url: request.url(),
        type: request.resourceType(),
        bytes: (await response.body()).length,
      });
    } catch {
      // A response body can be unavailable (e.g. aborted navigations).
    }
  });

  await page.addInitScript(() => {
    window.__vitals = { cls: 0, lcp: 0, longTasks: [] };
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.__vitals.cls += entry.value;
        }
      }).observe({ type: 'layout-shift', buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.__vitals.lcp = entry.startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.__vitals.longTasks.push(Math.round(entry.duration));
      }).observe({ type: 'longtask', buffered: true });
    } catch {
      // Very old engines: keep the zeros.
    }
  });

  await page.goto(args.base + route, { waitUntil: 'load', timeout: 60_000 });
  await page.waitForTimeout(args.settle);
  const vitals = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const paints = performance.getEntriesByType('paint');
    return {
      ...window.__vitals,
      fcp: Math.round(paints.find((p) => p.name === 'first-contentful-paint')?.startTime ?? 0),
      domContentLoaded: Math.round(nav?.domContentLoadedEventEnd ?? 0),
      load: Math.round(nav?.loadEventEnd ?? 0),
    };
  });
  await context.close();

  const byType = {};
  for (const request of requests) {
    const bucket = (byType[request.type] ??= { count: 0, bytes: 0 });
    bucket.count += 1;
    bucket.bytes += request.bytes;
  }
  return {
    route,
    lcp: Math.round(vitals.lcp),
    fcp: vitals.fcp,
    cls: Number(vitals.cls.toFixed(4)),
    domContentLoaded: vitals.domContentLoaded,
    load: vitals.load,
    longTasks: vitals.longTasks.length,
    longestTask: Math.max(0, ...vitals.longTasks),
    requests: requests.length,
    bytes: requests.reduce((sum, r) => sum + r.bytes, 0),
    byType,
  };
}

const browser = await chromium.launch();
const runs = [];
for (let i = 0; i < Math.max(1, args.runs); i += 1) {
  runs.push(await measureOnce(browser, args.route));
}
await browser.close();

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const summary = {
  route: args.route,
  runs: runs.length,
  lcpMs: Math.round(median(runs.map((r) => r.lcp))),
  fcpMs: Math.round(median(runs.map((r) => r.fcp))),
  cls: Number(median(runs.map((r) => r.cls)).toFixed(4)),
  longestTaskMs: Math.max(...runs.map((r) => r.longestTask)),
  requests: Math.round(median(runs.map((r) => r.requests))),
  transferredKB: Math.round(median(runs.map((r) => r.bytes)) / 1024),
  jsKB: Math.round((median(runs.map((r) => r.byType.script?.bytes ?? 0))) / 1024),
  cssKB: Math.round((median(runs.map((r) => r.byType.stylesheet?.bytes ?? 0))) / 1024),
};

console.log(JSON.stringify({ summary, runs }, null, 2));
if (args.json) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(args.json, `${JSON.stringify({ summary, runs }, null, 2)}\n`);
}