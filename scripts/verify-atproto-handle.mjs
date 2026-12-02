#!/usr/bin/env node
/**
 * Verifies that a deployed origin resolves its AT Protocol handle correctly,
 * i.e. the way Bluesky's handle verification (Change Handle → "No DNS Panel")
 * does it:
 *
 *   1. GET https://<handle>/.well-known/atproto-did
 *   2. follow HTTP redirects (apex → www is allowed by the spec)
 *   3. expect 200, Content-Type text/plain, and a bare `did:...` body
 *
 * Usage:
 *   node scripts/verify-atproto-handle.mjs [handle] [--expect did:plc:...]
 *
 * Defaults to the canonical production handle `www.certified-handmade.com`
 * and to the DID stored in `public/.well-known/atproto-did`.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

const DEFAULT_HANDLE = "www.certified-handmade.com";
const handoffFile = path.resolve(process.cwd(), "public/.well-known/atproto-did");

const args = process.argv.slice(2);
let handle = null;
let explicitExpect = null;
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--expect") {
    explicitExpect = args[i + 1] ?? null;
    i += 1;
    continue;
  }
  if (!args[i].startsWith("--") && handle === null) handle = args[i];
}
handle ??= DEFAULT_HANDLE;

function fail(message) {
  console.error(`FAIL  ${message}`);
  process.exitCode = 1;
}

function expectedDid() {
  if (explicitExpect) return explicitExpect;
  try {
    return readFileSync(handoffFile, "utf8").trim();
  } catch {
    throw new Error(`Cannot read ${handoffFile}; pass --expect did:plc:... instead.`);
  }
}

const want = expectedDid();
const url = `https://${handle}/.well-known/atproto-did`;

console.log(`Checking ${url}`);
console.log(`Expecting ${want}`);

const res = await fetch(url, { redirect: "follow", headers: { accept: "text/plain" } });
const body = await res.text();
const type = res.headers.get("content-type") ?? "(none)";

console.log(`  status       ${res.status}`);
console.log(`  final URL    ${res.url}`);
console.log(`  content-type ${type}`);
console.log(`  body bytes   ${Buffer.byteLength(body)}`);

if (res.status !== 200) fail(`expected HTTP 200, got ${res.status}`);
if (!/^text\/plain\b/i.test(type)) fail(`expected Content-Type text/plain, got "${type}"`);
if (body !== body.trim()) fail("body has leading/trailing whitespace; must be the bare DID");
if (body !== want) fail(`body does not match the expected DID (got "${body}")`);
if (!body.startsWith("did:")) fail(`body "${body}" is not a DID`);

if (process.exitCode) {
  console.error("\nHandle resolution would fail in Bluesky. Nothing was changed.");
} else {
  console.log("\nOK  Bluesky can resolve this handle from the text file.");
}
