#!/usr/bin/env node
/**
 * chm-tsa-health — verify that the free RFC 3161 endpoints still answer.
 *
 * Free TSAs have no SLA: any of them can stop accepting requests without
 * notice. Run this before a release (or from a scheduled job) and record the
 * date in /docs so "TSA works" is a checked claim rather than an assumption.
 *
 * Usage: node scripts/chm-tsa-health.mjs [--json]
 */

import { createHash, randomBytes } from 'node:crypto';

const ENDPOINTS = [
  { id: 'sectigo', url: 'https://timestamp.sectigo.com', role: 'primary (/api/tsa upstream)' },
  { id: 'open-tsa', url: 'https://tsr.open-tsa.eu', role: 'fallback (/api/tsa upstream)' },
  { id: 'aimoda', url: 'https://rfc3161.ai.moda', role: 'browser CORS gateway fallback' },
];

const json = process.argv.includes('--json');

function encLen(n) {
  if (n < 0x80) return [n];
  const bytes = [];
  let rest = n;
  while (rest > 0) {
    bytes.unshift(rest & 0xff);
    rest >>= 8;
  }
  return [0x80 | bytes.length, ...bytes];
}
const tlv = (tag, body) => [tag, ...encLen(body.length), ...body];

function buildRequest(hash, nonce) {
  const oid = [0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01];
  const imprint = tlv(0x30, [...tlv(0x30, [...oid, 0x05, 0x00]), ...tlv(0x04, [...hash])]);
  const n = Array.from(nonce);
  if (n[0] & 0x80) n.unshift(0);
  return Buffer.from(tlv(0x30, [0x02, 0x01, 0x01, ...imprint, ...tlv(0x02, n), 0x01, 0x01, 0xff]));
}

const payload = randomBytes(32);
const hash = createHash('sha256').update(payload).digest();

const rows = [];
for (const endpoint of ENDPOINTS) {
  const started = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    const res = await fetch(endpoint.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/timestamp-query' },
      body: buildRequest(hash, randomBytes(8)),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const bytes = new Uint8Array(await res.arrayBuffer());
    rows.push({
      ...endpoint,
      ok: res.ok && bytes.byteLength > 0,
      status: res.status,
      bytes: bytes.byteLength,
      ms: Date.now() - started,
    });
  } catch (error) {
    rows.push({ ...endpoint, ok: false, status: null, bytes: 0, ms: Date.now() - started, error: error.message });
  }
}

if (json) {
  process.stdout.write(`${JSON.stringify({ checkedAt: new Date().toISOString(), rows }, null, 2)}\n`);
} else {
  process.stdout.write(`TSA health — ${new Date().toISOString()}\n`);
  for (const row of rows) {
    const mark = row.ok ? 'OK  ' : 'FAIL';
    process.stdout.write(
      `${mark} ${row.id.padEnd(9)} ${String(row.status ?? '-').padEnd(4)} ${String(row.bytes).padStart(6)}B ${String(row.ms).padStart(6)}ms  ${row.url}\n`,
    );
  }
}

process.exit(rows.some((row) => row.ok) ? 0 : 1);
