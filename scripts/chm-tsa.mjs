#!/usr/bin/env node
/**
 * chm-tsa — request a free RFC 3161 timestamp for an artwork SHA-256.
 *
 * Why a CLI: public free TSAs do not send CORS headers, so a browser on
 * https://www.certified-handmade.com cannot POST to them directly. This tool
 * runs locally, sends *only* the 32-byte SHA-256 imprint, and writes the TSA
 * reply (.tsr) which you can attach in /verify to reach Lv3.
 *
 * Usage:
 *   node scripts/chm-tsa.mjs --hash <64-hex-sha256> [--out token.tsr]
 *   node scripts/chm-tsa.mjs --file artwork.png   [--out token.tsr]
 *
 * Nothing but the hash leaves the machine.
 */

import { createHash, randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';

const TSA_ENDPOINTS = [
  { name: 'Sectigo', url: 'https://timestamp.sectigo.com' },
  { name: 'Open TSA', url: 'https://tsr.open-tsa.eu' },
];

const OID_SHA256 = '2.16.840.1.101.3.4.2.1';

function usage(code = 0) {
  const text = `chm-tsa — free RFC 3161 timestamp for an artwork hash

  --hash <hex>   SHA-256 of the signed artwork (64 hex chars)
  --file <path>  Read the file and hash it (the artwork is never uploaded)
  --out <path>   Where to write the .tsr token (default: ./<hash8>.tsr)
  --tsa <url>    Override the TSA endpoint (default: ${TSA_ENDPOINTS[0].url})
  --json         Print a JSON result instead of a human summary
  --help         Show this message
`;
  process.stdout.write(text);
  process.exit(code);
}

function parseArgs(argv) {
  const out = { json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') usage(0);
    else if (arg === '--json') out.json = true;
    else if (arg === '--hash') out.hash = argv[++i];
    else if (arg === '--file') out.file = argv[++i];
    else if (arg === '--out') out.out = argv[++i];
    else if (arg === '--tsa') out.tsa = argv[++i];
    else {
      process.stderr.write(`Unknown argument: ${arg}\n`);
      usage(1);
    }
  }
  return out;
}

// --- minimal DER encode (TimeStampReq) -------------------------------------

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

function encOid(oid) {
  const parts = oid.split('.').map(Number);
  const body = [40 * parts[0] + parts[1]];
  for (const part of parts.slice(2)) {
    const stack = [part & 0x7f];
    let v = part >>> 7;
    while (v > 0) {
      stack.unshift((v & 0x7f) | 0x80);
      v >>>= 7;
    }
    body.push(...stack);
  }
  return tlv(0x06, body);
}

function buildRequest(hashBytes, nonceBytes) {
  const imprint = tlv(0x30, [
    ...tlv(0x30, [...encOid(OID_SHA256), 0x05, 0x00]),
    ...tlv(0x04, Array.from(hashBytes)),
  ]);
  const nonce = Array.from(nonceBytes);
  if (nonce[0] & 0x80) nonce.unshift(0);
  return Buffer.from(
    tlv(0x30, [0x02, 0x01, 0x01, ...imprint, ...tlv(0x02, nonce), 0x01, 0x01, 0xff]),
  );
}

// --- minimal DER walk (TimeStampResp) --------------------------------------

function readLen(buf, off) {
  const first = buf[off];
  if (first < 0x80) return { len: first, next: off + 1 };
  const count = first & 0x7f;
  let len = 0;
  for (let i = 0; i < count; i += 1) len = len * 256 + buf[off + 1 + i];
  return { len, next: off + 1 + count };
}

function node(buf, off) {
  const tag = buf[off];
  const { len, next } = readLen(buf, off + 1);
  const start = next;
  const end = start + len;
  if (end > buf.length) throw new Error('DER: value exceeds buffer');
  const constructed = (tag & 0x20) !== 0;
  const children = [];
  if (constructed) {
    let cursor = start;
    while (cursor < end) {
      const child = node(buf, cursor);
      children.push(child);
      cursor = child.end;
    }
  }
  return { tag, start, end, value: buf.subarray(start, end), children };
}

function decodeOid(value) {
  const parts = [];
  let acc = 0;
  for (const byte of value) {
    acc = acc * 128 + (byte & 0x7f);
    if ((byte & 0x80) === 0) {
      parts.push(acc);
      acc = 0;
    }
  }
  const first = parts.shift();
  const a = Math.min(2, Math.floor(first / 40));
  return [a, first - a * 40, ...parts].join('.');
}

function parseGenTime(value) {
  const text = value.toString('ascii').trim();
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\.\d+)?Z$/.exec(text);
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${m[7] ?? ''}Z`;
}

function inspectResponse(buf) {
  const root = node(buf, 0);
  const statusCode = root.children[0]?.children[0]
    ? Number(BigInt(`0x${Buffer.from(root.children[0].children[0].value).toString('hex') || '0'}`))
    : null;

  const contentInfo = root.children[1];
  if (!contentInfo) return { statusCode, token: null };
  if (decodeOid(contentInfo.children[0].value) !== '1.2.840.113549.1.7.2') {
    return { statusCode, token: null };
  }
  const signedData = contentInfo.children[1].children[0];
  const encap = signedData.children[2];
  if (decodeOid(encap.children[0].value) !== '1.2.840.113549.1.9.16.1.4') {
    return { statusCode, token: null };
  }
  const tstInfo = node(encap.children[1].children[0].value, 0);
  const imprint = tstInfo.children[2];
  return {
    statusCode,
    token: {
      genTime: parseGenTime(tstInfo.children[4].value),
      policyOid: decodeOid(tstInfo.children[1].value),
      imprintHex: Buffer.from(imprint.children[1].value).toString('hex'),
    },
  };
}

// --- main ------------------------------------------------------------------

const args = parseArgs(process.argv.slice(2));
if (!args.hash && !args.file) usage(1);

let hashHex;
if (args.hash) {
  hashHex = args.hash.toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{64}$/.test(hashHex)) {
    process.stderr.write('--hash must be a 64-character hex SHA-256\n');
    process.exit(1);
  }
} else {
  const bytes = await readFile(args.file);
  hashHex = createHash('sha256').update(bytes).digest('hex');
}

const hashBytes = Buffer.from(hashHex, 'hex');
const nonce = randomBytes(8);
const request = buildRequest(hashBytes, nonce);
const outPath = args.out ?? `${hashHex.slice(0, 8)}.tsr`;

const endpoints = args.tsa ? [{ name: 'custom', url: args.tsa }, ...TSA_ENDPOINTS] : TSA_ENDPOINTS;

let lastError = null;
for (const endpoint of endpoints) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    const res = await fetch(endpoint.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/timestamp-query' },
      body: request,
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      lastError = `${endpoint.name}: HTTP ${res.status}`;
      continue;
    }
    const reply = Buffer.from(await res.arrayBuffer());
    const parsed = inspectResponse(reply);
    if (parsed.statusCode !== 0 || !parsed.token) {
      lastError = `${endpoint.name}: status ${parsed.statusCode}, no token`;
      continue;
    }
    if (parsed.token.imprintHex !== hashHex) {
      lastError = `${endpoint.name}: imprint mismatch (does not stamp this hash)`;
      continue;
    }

    await writeFile(outPath, reply);

    if (args.json) {
      process.stdout.write(
        `${JSON.stringify(
          {
            ok: true,
            tsa: endpoint.url,
            tsaName: endpoint.name,
            hash: hashHex,
            genTime: parsed.token.genTime,
            policyOid: parsed.token.policyOid,
            tokenFile: outPath,
            note: 'Attach this .tsr in /verify to reach Lv3. CMS chain verification: openssl ts -verify.',
          },
          null,
          2,
        )}\n`,
      );
    } else {
      process.stdout.write(
        [
          `TSA        : ${endpoint.name} (${endpoint.url})`,
          `Artwork sha: ${hashHex}`,
          `TSA time   : ${parsed.token.genTime}`,
          `Policy OID : ${parsed.token.policyOid}`,
          `Token file : ${outPath} (${reply.length} bytes)`,
          '',
          'Next: open /verify, load the signed artwork, then attach this .tsr to reach Lv3.',
          'Verify the CMS chain: openssl ts -verify -in ' + basename(outPath) + ' -data <file> -CAfile <tsa-chain.pem>',
        ].join('\n') + '\n',
      );
    }
    process.exit(0);
  } catch (error) {
    lastError = `${endpoint.name}: ${error.message}`;
  }
}

process.stderr.write(`All TSA endpoints failed.\n  ${lastError}\n`);
process.exit(1);
