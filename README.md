# Certified Handmade

**Collect gallery (development branch)** — Open `/collect` → Add work, paste a public HTTPS post and optionally an image URL, then review and save. No proof or account required. Images stay off until you allow a host; a saved link is not a saved copy. For migration, use **Backup & migrate → Export encrypted** and keep the passphrase separately. This is independent of the local GalleryDeck vault and its Drive settings.

**マイコレクション** — 「作品を追加」で投稿と画像のURLを確認して保存。画像は配信元ごとに許可できます。端末移行には「バックアップ・移行」の暗号化ファイルを使ってください。画像本体は含みません。

[Setup, migration and verification / 操作・移行・検証](docs/collect/gallery.md) · [Optional Chrome Collector](connectors/chrome/README.md) · [Mobile userscripts (iOS / Android)](connectors/userscripts/README.md) · [Encrypted format and recovery](docs/collect/chmsave.md)

[![CI](https://github.com/cert0handmade/certified-handmade-provenance/actions/workflows/ci.yml/badge.svg)](https://github.com/cert0handmade/certified-handmade-provenance/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

**Your Art. Your Rights. Your Freedom.** (v1.21.1)

Certified Handmade is a free, open-source artwork provenance toolkit. It signs artwork locally with Ed25519. **New artwork QR issuance requires an internet connection:** the app encrypts the signed proof, confirms it can be read from two distinct free Nostr relays, and embeds a short `https://www.certified-handmade.com/p/#…` link. No artwork pixels or private signing keys are sent. Anyone holding the link can verify; it is not access control. Older self-contained QR codes and portable proof files still verify offline.

- **Website:** https://www.certified-handmade.com/
- **Repository:** https://github.com/cert0handmade/certified-handmade-provenance
- **License:** MIT (see [`LICENSE`](./LICENSE))

> **Note on the repository name (`DRM-Toolkit`):** Despite `"DRM"` appearing in the repository URL, Certified Handmade is **not** a copy-protection, viewing-restriction, or encryption-based DRM system. It is an **open cryptographic signing, provenance verification, and machine-readable rights-declaration toolkit**—it never locks files, restricts viewing, or enforces technical copy blocks.

---

## Quick Start

### Self-host the web app in one command

This installer downloads the latest release source, builds the static PWA with your local Node toolchain, and serves it on `http://127.0.0.1:8080` using the zero-dependency server in [`scripts/serve-dist.mjs`](./scripts/serve-dist.mjs):

```bash
curl -fsSL https://raw.githubusercontent.com/cert0handmade/certified-handmade-provenance/main/scripts/selfhost.sh -o selfhost.sh
less selfhost.sh
bash selfhost.sh --no-start
```

It needs **Node.js 22 LTS** (with npm; 20.19+ is the hard minimum) and installs everything under `~/certified-handmade`. The bundled server binds to loopback on purpose, so terminate TLS in front of it — Caddy provisions certificates automatically once your domain points at the host:

```bash
caddy reverse-proxy --from chm.example.com --to 127.0.0.1:8080
```

Common options (run `bash selfhost.sh --help` for everything):

| Option | Purpose |
| --- | --- |
| `--port 9000` | Change the local port |
| `--dir /opt/certified-handmade` | Install somewhere else |
| `--google-client-id <id>` | Bake in your own public OAuth Client ID for Google Drive sync |
| `--service` | Install and start a systemd user service |
| `--status` / `--stop` | Inspect or stop the running instance |
| `--no-start` | Build only, then serve `dist/` with your own web server |
| `--ref v1.6.0` | Pin a release tag, branch or commit instead of the latest one |

The installer downloads source into a private staging directory, validates the archive and symlinks, runs `npm ci` and the production build there, verifies `dist/`, and only then activates the new build atomically. If the build or health check fails it rolls back and keeps your previous working install and `chm.env`. See [`DEPLOYMENT.md` §5](./DEPLOYMENT.md#5-self-hosting-without-cloudflare) for reverse-proxy, sub-path and systemd details.

### Official distribution

- **Web / PWA (primary):** <https://www.certified-handmade.com/>
- **Source code:** <https://github.com/cert0handmade/certified-handmade-provenance> — MIT. There are **no official prebuilt desktop binaries or offline packages**. Private deployments build from source with `scripts/selfhost.sh` and run on your own infrastructure.
- **Independent CLI verifiers:** source only in `tools/` (`go build` / `node tools/chm-verify.mjs`); prebuilt release binaries are no longer distributed.
- **Local development:** clone this repository and run `npm ci && npm run dev` (details in [Local Development](#local-development)).

---

## Core Principles

- **¥0 / $0 Mandatory User Cost Forever & Domain-Only Maintainer Cost** (no subscriptions, paywalls, paid APIs, cloud DBs, VPS, telemetry, or paid relays)
- **100% Free & Open Source** (MIT License)
- **No NFTs, No Blockchain, No Cryptocurrency, No Crypto Wallets**
- **No Mandatory Accounts, No Central Authentication Authority, No Mandatory Backend**
- **No Artwork Upload, No Tracking, No Ads, No Telemetry, No Vendor Lock-in**
- **Local storage and legacy offline verification** (IndexedDB, portable backups, PWA, self-hosted static builds, offline CLIs).
- **Strict Responsibility Isolation & Graceful Degradation:**
  - Ed25519 signing runs on the device. New QR issuance and new QR lookups require Nostr; local Proof Vault and legacy offline verification do not.
  - **Google OAuth 2.0 (GIS Token Model, `drive.appdata` (`appDataFolder`) scope)** authorizes storage in the *user's own* Google Drive only—it never acts as a CHM Ed25519 identity and **cannot decrypt** the Vault without the Vault passphrase (or cross-device key share).
  - **Nostr (`CHM-SYNC-v1`)** is strictly limited to **device registration, authorization, revocation, identity transport binding, and signed checkpoints**—never those data through device sync. Online QR publication is a separate transport carrying only encrypted signed proof.

All key generation, Ed25519 signing, canonical RGBA8 pixel hashing, PNG encoding/decoding, QR burning, QR scanning, streaming local evidence hashing, AES-256-GCM Vault encryption, visual similarity checks, notice verification, challenge-response checks, and NIP-44/NIP-59 gift-wrap encryption run **100% locally on your device**.

---

## Editions

| Edition | Target | Internet Required? | Storage & OAuth Origin |
| --- | --- | --- | --- |
| **Web / PWA Edition** | Desktop, iPhone, iPad, Android browsers | PWA supports cached local tools; new artwork QR issuance and lookup require internet | `https://www.certified-handmade.com` |
| **Self-Hosted (source build)** | Linux, macOS, Windows or any static host | Install-time build needs npm access; new artwork QR issuance and lookup require internet | Your own origin (loopback + HTTPS reverse proxy, or a static host); Google Drive sync needs your own OAuth Client ID |
| **Independent CLI Verifiers** | `tools/chm-verify` (Go) & `tools/chm-verify.mjs` (Node.js) | **No** — stateless verification importing zero files from `src/` | CLI / JSON stdout (`v1`, `v2`, and `v3` supported) |

> **Moving keys & vaults between origins and devices:** Browser storage is origin-isolated. Export a passphrase-encrypted `.chkey.json` backup in **Identity / Keys** (`/keys`) and a `.chmvault.json` backup (or sync via Personal Google Drive on the official web app) in **Proof Vault & Storage** (`/vault`, `/storage`), then restore them on the new origin. Never delete your IndexedDB or private keys.

<!--
### Screenshots
Place UI screenshots under `docs/screenshots/` and uncomment the table below when ready:

| Create (`/create`) | Verify (`/verify`) | Exchange (`/exchange`) |
| --- | --- | --- |
| ![Create Certificate](./docs/screenshots/create.png) | ![Verify Certificate](./docs/screenshots/verify.png) | ![Public Key Exchange](./docs/screenshots/exchange.png) |
-->

---

## Features

1. **Decentralized Ed25519 Key Management, Trust & Challenges (`/keys`, `/exchange`)**
   - Generates Ed25519 keypairs inside the browser (non-extractable Web Crypto `CryptoKey` in IndexedDB where supported, with audited `@noble/ed25519` fallback).
   - Passphrase-encrypted private key backups (`.chkey.json` using 600,000-iteration PBKDF2-SHA256 + AES-256-GCM) with live passphrase strength feedback (`8+` required, `12+` recommended), non-mutating backup verification ("Verify Backup Only"), and restore flow.
   - **How `non-extractable` `CryptoKey` and `.chkey.json` backups coexist:** During key generation (or restore), a transient 32-byte Ed25519 seed is simultaneously imported into Web Crypto as a `non-extractable` `CryptoKey` (stored in IndexedDB) and encrypted with the user's passphrase into the `.chkey.json` backup payload; the raw seed is then immediately zeroized in memory (`wipeSeed()`). Once created, the Web Crypto `CryptoKey` is never exported—ordinary signing uses the non-extractable handle while portable recovery relies strictly on the passphrase-encrypted `.chkey.json`.
   - **Local-First Public Key Exchange (`@yomiplush/chm-exchange`, `/exchange`):** Integrated serverless key-exchange UI (`ChmExchangeView` + `createCertifiedHandmadeExchangeAdapter`) for sharing, receiving, inspecting, and managing artist public keys and 64-hex SHA-256 fingerprints (`CHM-XXXX-XXXX-XXXX-XXXX`) via QR codes, `#key=` URL fragments, or portable JSON—running **100% locally with zero central directory or server**. Strictly projects public identity fields only (`stripToPublicHostIdentity`), displays any locally imported key revocation/rotation notices, supports optional signed Discord identity links (`?discordProfile=...`), and keeps received keys `unconfirmed` until explicit out-of-band fingerprint confirmation promotes them to **Trusted**.
   - Supports offline **Key Revocation & Rotation Notices** (`CHM-NOTICE1\0`, `.chnotice.json` / `chm-notice:`) and **Offline Key-Possession Challenge-Response** (`CHM-CHALLENGE1\0`).

2. **Certificate Creation, Mandatory Working-File Verification, Protocol v3 Self-Contained Compact QR & QR Studio (`/create`)**
   - **Mandatory Multi-Layer Working Files (Anti-Spoofing & Zero-Upload Guarantee):** Requires genuine multi-layer working project files (`.psd`, `.psb`, `.clip`, `.procreate`, `.kra`, `.ora`, `.sai2`, `.af`/`.afdesign`/`.afphoto`, etc.) with at least 2 active non-transparent pixel layers, rejecting raw flat PNG/JPEG/WebP photos or one-click AI-generated images (including flat images wrapped in a `.psd` with an empty transparent layer). All parsing, layer verification, and flattening into Canonical Artwork Raster (`CAR-v1` straight `RGBA8`) run **100% locally in your browser**—your `.psd`/working file is **never uploaded to any server**, and only the locally merged lossless PNG with the embedded QR code is exported. The working file's SHA-256 digest is automatically bound into Protocol `v3` `evidenceHashes` (CBOR key `16`).
   - Supports **Protocol v1** (Outer QR Border), **Protocol v2** (In-Image Masked QR Overlay, `qrMask`), and **Protocol v3** (`CHM3\0`, default when self-contained extended fields or extended license flags are used):
     - Encodes full self-contained artwork descriptions (`<=600 B`), creator website, up to `12` SNS links + `8` portfolio links (with a 15-code longest-prefix canonical URL dictionary), creation method & creation environment, up to `8` local evidence SHA-256 hashes, 12-bit extended policy flags (`allowsDerivatives`, `allowsModifications`, `requiresAttribution`), and `policyNote` in the signed CBOR proof using optional raw DEFLATE (`usedDeflate`). Legacy self-contained QR encodings remain readable; new QR links reference the encrypted proof.
     - Displays real-time QR sizing meter (`compact` / `standard` / `large` / `capacity-exceeded`), module dimensions, and compression savings before signing.
   - Supports **multi-profile author switching & SNS presets**, reusable **custom Policy Presets**, and optional standalone `.chmevidence` signed extensions (`CHM-EVIDENCE1\0`) for large metadata or `9..24` evidence files. Raw PSD/KRA/CLIP/WIP files remain strictly local on your device.
   - Protocol v2/v3 masked Studio displays live `qrMask` excluded-area percentage warnings (`>15%` caution, `>30%` high), excluded-mask overlay highlight, and one-click **Optimize QR Size**.
   - Post-render QR readability self-check verifies every generated PNG before export, saves a compact `CHM-VAULT-v1` proof record to `/vault`, and optionally exports a `.chproof.json` portable proof bundle.

   - **Hydra Shield as a third QR-less mode (`docs/HYDRA-SHIELD.md`):** Choose **QR outside**, **QR inside**, or **Hydra Shield (no QR)**. Hydra signs a Protocol `v2`/`v3` certificate with a 24-byte DCT-QIM payload carrying only the existing `/p/` proof key, and burns no visible QR. The watermark is applied **before** canonical hashing, so the signed SHA-256 still describes the published pixels; there is no hash → URL → watermark cycle. Recovery rebuilds the same encrypted `/p/#...#2<...>` lookup and runs the normal Nostr + Ed25519 + pixel-hash verification. It does not change the manifest, proof format, relay flow, or any existing certificate.
   - **Hydra Shield X strength modes & decoder hardening:** Standard embedding keeps the original 24-byte DCT-QIM format (measured ≈42.8–43.2 dB PSNR / 0.966–0.968 SSIM). Optional Enhanced mode repeats each bit across three coefficient pairs at QIM step 40 (≈36.2–36.4 dB / 0.883–0.890 SSIM) and survives JPEG q50 where standard mode does not. The decoder now tries both steps, aggregates redundant votes, and applies CRC-guided repair to at most two of the eight weakest bits. Standard certificates remain readable byte-for-byte; Enhanced certificates require an updated verifier. See [`docs/benchmarks/watermark-benchmark.md`](./docs/benchmarks/watermark-benchmark.md).
   - **Signed Content Usage Policy (optional, Protocol v3 key `19`):** Records independent Allowed/Prohibited/Unspecified decisions for search indexing, human viewing, redistribution, commercial use, AI training, generative AI training, dataset inclusion, and automated bulk collection. Four presets (No policy, Creator Protection, Search Friendly / No AI Training, Custom) bind the policy inside the existing Ed25519-signed manifest; policy-free proofs stay byte-identical. XMP (`plus:DataMining`), IPTC/PLUS term mapping, and CAWG `cawg.training-mining` JSON exports are included. These declarations communicate permissions; they do not enforce them.
   - **Hydra Scanner (`/scanner`, `npm run scan`):** Local batch verification with drag-and-drop, folder selection, strict ZIP import, QR + Hydra watermark detection, Ed25519 verification, exact SHA-256 and dHash/pHash comparison against locally imported manifests, signed-policy display, cancellation, progress, and JSON/CSV export. Results distinguish verified signature, exact match, probable visual match, watermark detected, manifest unavailable, invalid signature, and inconclusive. Nothing is uploaded, and similarity is never labelled as theft.
   - **Optional gallery protection toolkit (`/protection/*`):** Downloadable `robots.txt`, W3C TDMRep ODRL policy, HTTP header, HTML meta-tag, and human-readable rights-reservation examples. They are voluntary signals, not access control, and contain no crawler exploits or dataset poisoning.

3. **Encrypted Proof Vault & Pluggable Storage Providers (`/vault`, `/storage`)**
   - **Three Built-In Pluggable `StorageProvider` Backends (`src/core/storage/providers/`):**
     1. **`IndexedDbStorageProvider` (`certified-handmade-store` v7):** Zero-pixel local browser Vault (`proofVault`, `creatorProfiles`, `policyPresets`, `storageState`, `vaultTombstones`), scaled and indexed for 10,000+ proofs.
     2. **`PortableFileStorageProvider` (`.chmvault.json`):** Plain or passphrase-encrypted (`PBKDF2-SHA256 600,000` + `AES-256-GCM`) portable vault archives for offline OS/origin transfer.
     3. **`GoogleDriveStorageProvider` (Optional Opt-In Personal Google Drive):** Uses **Google Identity Services OAuth 2.0 Token Model** (`https://accounts.google.com/gsi/client`, narrow `https://www.googleapis.com/auth/drive.appdata` scope) to store **strictly client-side AES-256-GCM encrypted** Vault artifacts inside the user's hidden Google Drive `appDataFolder` (`spaces=appDataFolder`, leaving ordinary `My Drive` files untouched and recovering automatically via `appProperties`).
   - **Vault Encryption & Sync Guarantees:**
     - **RAM-only OAuth tokens:** Access tokens never touch `localStorage`, `sessionStorage`, `IndexedDB`, URLs, or logs; GIS script loads only on explicit connect click.
     - **Independent Vault Master Key (`VMK`):** 256-bit random key wrapped via `PBKDF2-SHA256` (`chm-vault-keyring-v1`) and expanded via `HKDF-SHA256` into purpose-isolated subkeys (`manifest`, `proofs`, `profiles`, `policies`, `settings`, `snapshots`) with AAD-bound `AES-256-GCM` envelopes (`chm-vault-aead-v1`). Connecting Google alone **cannot decrypt** the Vault.
     - **Conflict-safe incremental sync:** Content-hash deduplication, immutable proof chunks, offline pending queue with exponential backoff retries, `lastManifestSeq` rollback detection, soft delete tombstones, three-way conflict preservation (`keep-local` / `accept-remote` / `keep-both`, never blind last-write-wins), cross-device `chm-vault-keyshare-v1` rotation, and strict defense-in-depth rejection (`assertNoForbiddenSyncSecrets`) of artwork pixels, RAW/PSD/KRA/CLIP files, Ed25519 private keys, Nostr keys, and OAuth tokens.

4. **Independent Offline Verification (`Mode A / B / C`) & SNS Visual Helper (`/verify`)**
   - Accepts `/verify#proof=...` URL fragments, pasted `v1`/`v2`/`v3` proof tokens, `.chproof.json` proof bundles, clipboard images, PWA Web Share Target handoffs, uploaded signed PNGs, or live local camera QR scanning (`getUserMedia`).
   - Supports **Mode A** (QR / primary proof—now carrying full self-contained details & evidence hashes in Protocol v3), **Mode B** (Primary proof + `.chmevidence`), and **Mode C** (local streaming SHA-256 verification of sketches/WIPs/project files against signed v3 QR hashes or `.chmevidence`).
   - Displays **independent statuses** without conflating them (`Valid`/`Invalid`/`Unsupported`, `Matched`/`Mismatched`/`Not Checked`, `Locally Trusted Key`/`Unknown / Unverified Key`, Local Key Notice Check, and `declared by creator` self-declared fields) plus a strictly non-cryptographic `dHash64` + `DCT pHash64` visual similarity helper.

   - **Automatic Hydra Shield recovery:** if no QR is readable, the verifier automatically tries the invisible watermark and the dHash/pHash mirrors before reporting failure. There is no checkbox to remember; a recovered URL still goes through the ordinary signature and canonical-hash checks and has no special trust.

5. **CHM Secure Device Pairing & Strict Auth-Only Nostr Sync (`/devices`, `CHM-DEVICE-PAIRING-v1`, `CHM-SYNC-v1`)**
   - **Offline 2-Step QR Pairing (`CHM-DEVICE-PAIRING-v1`):** Pairs PC, smartphone, and tablet browsers to an existing CHM Identity 100% offline via a 2-step QR handshake with an 8-character out-of-band MitM confirmation code (`CHM-PAIR-CONFIRM1\0`), independent per-device Ed25519 keys, explicit `['device-identity']` privilege boundary, persistent `requestId`/`nonce` replay defense, monotonic signed revocations, and `.chdevreg.{json,cbor}` snapshots.
   - **Strict Auth-Only Nostr Sync (`CHM-SYNC-v1`):** Disabled at rest (`0` background relay traffic). Strictly restricted to device registration, authorization, revocation (`Priority 0`, bypassing budget deferral), identity transport binding, and signed checkpoints over NIP-44 v2 + NIP-59 Gift Wrap (`kind 1059`) with zero-cost NIP-11 relay filtering. Proof vaults and other application data are not device-sync payloads. The separate online QR transport sends only the encrypted signed proof.
   - Google Drive connection and Nostr device sync operate **100% independently**.

6. **Gentle Azure Light/Dark Theme, Simple/Advanced Mode & 13-Language Touch-First UI:** Opens in calm **Simple Mode** by default with 3-step certification & verification flows while preserving full technical controls inside **Advanced Mode** without losing unsaved edits.

---

## Independent Offline CLI Verifiers (`tools/`)

To verify artworks, proofs (`v1`, `v2`, `v3`), `.chmevidence` extensions, and key notices independently of the web app (`zero src/ imports`):

```bash
# Node.js CLI (Mode A/B/C verification & key notices)
node tools/chm-verify.mjs signed-artwork.png
node tools/chm-verify.mjs --proof art.chproof.json --artwork original.png --evidence-file sketch.kra --json
node tools/chm-verify.mjs --proof art.chproof.json --artwork original.png --evidence art.chmevidence --evidence-file sketch.kra --json
node tools/chm-verify.mjs --notice notice.chnotice.json

# Go CLI (standard library only)
cd tools/chm-verify
go run . --proof /path/to/art.chproof.json --artwork /path/to/original.png --evidence-file /path/to/sketch.kra --json
go run . --notice /path/to/notice.chnotice.json

# Local batch scanner (offline; reuses the web verification modules)
npm run scan -- --manifests my-manifests.json --json results.json --csv results.csv images/ archive.zip
```

---

## Important Limitations & Scope

- **Cryptographic Provenance, Not Copy-Protection DRM:** Certified Handmade creates tamper-evident signatures and machine-readable rights declarations; it does **not** encrypt artwork pixels, block screenshots, or technically enforce `aiTraining: disallow`.
- **Social Media Re-compression:** Platforms such as X (Twitter), Instagram, and Bluesky strip image metadata and re-encode uploads to JPEG/WebP, which alters pixel values and breaks exact `CAR-v1` RGBA8 pixel-hash verification (`Mismatched`). Signed PNGs are intended for **lossless direct distribution or archival verification** (e.g., ZIP/PNG downloads, client delivery, BOOTH/FANBOX); on social platforms, a readable embedded QR code still allows viewers to verify the Ed25519 signature, creator metadata, and policy, alongside the non-cryptographic `dHash64`/`pHash64` visual helper (see [`docs/SNS-WORKFLOW.md`](./docs/SNS-WORKFLOW.md)).
- **Signature ≠ Proof of Hand-Drawing or Legal Copyright:** A valid Ed25519 signature (or evidence hash match / offline key-possession challenge) proves only that the holder of that private key signed the data and (when checked) that pixels or local evidence files match their signed SHA-256 hashes. It cannot prove by math alone that no AI tools were used, verify external social account ownership, or prove legal copyright ownership.
- **Self-Declared Timestamps & Decentralized Notices:** Without a central server or TSA, `issuedAt`, `noticeIssuedAt`, and `.chmevidence` `createdAt` are self-declared (Lv1/Lv2; Lv3 adds an RFC 3161 third-party timestamp), and offline verifiers only see `.chnotice.json` notices imported locally.
- **Google Account ≠ CHM Identity & Zero Remote Wipe:** Connecting Google Drive only authorizes storage on the user's Drive (`drive.appdata` (`appDataFolder`)). It does not authenticate CHM authorship or unlock Vault data without the passphrase. Revoking a device rotates future Vault epochs (`rotationReason: 'device-revoked'`) cleanly, but cannot remotely erase data or keys already copied before revocation.
- **Public Relay Availability & Retention:** Free community Nostr relays have zero uptime SLA or permanent retention guarantee. Encrypted NIP-59 envelopes only carry device authentication/revocation state. For an online QR, keep the portable proof separately: if all relays remove the encrypted record, the QR alone can no longer verify it.
- **Browser Storage Volatility:** IndexedDB stores (`certified-handmade-store` v7) can be cleared by browser eviction. Always export and verify encrypted `.chkey.json` and `.chmvault.json` backups (or sync to Personal Google Drive).

---

## Local Development

### Prerequisites

- **Web / Tests:** Node.js 22+ (pinned via [`.node-version`](./.node-version); `package.json` `engines.node` requires `>=20.19.0`), npm 10+
- **Independent CLI Verifiers:** Go 1.22+ (zero third-party Go modules — standard library only)

### Environment Variables (`.env.example`)

Copy `.env.example` if overriding the public Google OAuth Client ID for self-hosted builds (never place any OAuth Client Secret in frontend environment variables):

```env
VITE_GOOGLE_CLIENT_ID=948913138881-4k5avda66dnimie2lou6erofuo9d9gmm.apps.googleusercontent.com
```

### Commands

```bash
# Install Node dependencies
npm install

# Start development server
npm run dev

# Typecheck & Lint
npm run typecheck
npm run lint

# Run unit & integration tests (Vitest — local MockNostrRelay & mocked Google Drive, zero external network calls)
npm test

# Run Go independent CLI verifier tests
cd tools/chm-verify && go test -v ./...

# Production web build (static files + PWA Service Worker in dist/)
npm run build

# Run web Playwright E2E tests (Desktop + Mobile Chromium, 100% mocked local routes)
npm run test:e2e

# Validate and dry-run the source-only installer
bash -n scripts/selfhost.sh
node --check scripts/serve-dist.mjs
bash scripts/selfhost.sh --dry-run
```

---

## Web Deployment & Source-Only Releases

See [`DEPLOYMENT.md`](./DEPLOYMENT.md) for:
- Free Cloudflare Pages / static-host deployment (`dist/`), `VITE_GOOGLE_CLIENT_ID` build config, Google Cloud Console Origin (`https://www.certified-handmade.com`), and strict CSP/COOP headers
- Source-only releases: version tags publish release notes only. GitHub's automatic source ZIP/TAR archives are the only downloads; there are no executables, standalone archives, verifier bundles or `SHA256SUMS.txt` assets
- Self-hosting from source (Node.js 22), Caddy/nginx HTTPS, and origin-isolated storage migration

---

## Documentation Index

### Core Protocol, Security & Deployment Specifications
- [`SPEC.md`](./SPEC.md) — Canonical manifest schema (Protocol `v1`, `v2`, & `v3` `CHM3\0`), `CHM-EVIDENCE1`, `CHM-NOTICE1`, `CHM-CHALLENGE1`, `CHM-DEVICE-PAIRING-v1`, strict auth-only `CHM-SYNC-v1`, `CHM-VAULT-v1` encrypted Drive envelopes, and normative test vectors.
- [`SECURITY.md`](./SECURITY.md) — Threat model, Google OAuth 2.0 GIS Token Model & RAM-only token boundaries, Encrypted Vault AES-256-GCM/HKDF-SHA256 design, strict Nostr auth-only isolation, Protocol v3 anti-bomb/dictionary sanitization, CSP/COOP hardening, and honest disclosures.
- [`DEPLOYMENT.md`](./DEPLOYMENT.md) — Web/static deployment, source-only release workflow, and self-hosting guide.
- [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md) — Open-source dependencies and licenses.
- [`CONTRIBUTING.md`](./CONTRIBUTING.md) — Local development, PR guidelines, and 13-language localization guide.
- [`CHANGELOG.md`](./CHANGELOG.md) — Release history following Keep a Changelog and Semantic Versioning.

### Architecture, Storage Providers, Protocol v3 & Sync Guides (`docs/`)
- [`docs/BLUESKY-HANDLE.md`](./docs/BLUESKY-HANDLE.md) — AT Protocol custom-domain handle (`@certified-handmade.com`) served from this static site: `/.well-known/atproto-did`, exact "Change Handle" dialog inputs, apex→`www` redirect rules, DNS `TXT` alternative, and `npm run check:handle` verification.
- [`docs/SNS-WORKFLOW.md`](./docs/SNS-WORKFLOW.md) — Practical artist workflow guide for SNS posting (handling JPEG/WebP recompression, original PNG distribution, and `dHash64`/`pHash64` visual similarity helper).
- [`docs/GOOGLE-DRIVE-SETUP.md`](./docs/GOOGLE-DRIVE-SETUP.md) — Google OAuth 2.0 GIS setup, `drive.appdata` (`appDataFolder`) personal folder structure (`appProperties`, recovery), multi-device passphrase/key-share unlock, account switching, and disconnect vs. revoke guide.
- [`docs/STORAGE-PROVIDERS.md`](./docs/STORAGE-PROVIDERS.md) — Pluggable `StorageProvider` architecture (`IndexedDbStorageProvider`, `PortableFileStorageProvider`, `GoogleDriveStorageProvider`), Vault encryption epochs, 3-way conflict resolution, tombstones, and extension points (IPFS/WebDAV/P2P).
- [`docs/CHM-COMPACT-PROOF-V3.md`](./docs/CHM-COMPACT-PROOF-V3.md) — Protocol `v3` (`CHM3\0`) self-contained compact QR specification, CBOR keys `1..19`, 12-bit policy flags, 15-code URL dictionary, raw DEFLATE framing & measured QR size benchmarks.
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — Clean layered architecture across CHM Crypto Core, Device Identity, Pluggable Storage & Auth-Only Sync, and UI.
- [`docs/SCANNER.md`](./docs/SCANNER.md) — Local batch scanner statuses, manifest formats, CLI usage, resource limits, and why similarity is never called theft.
- [`docs/HYDRA-SHIELD.md`](./docs/HYDRA-SHIELD.md) — Optional invisible `/p/` proof-lookup recovery watermark: 24-byte payload, DCT-QIM Standard/Enhanced embedding, CRC-guided decoding, pre-hash trust-boundary ordering, recovery limits, and backward compatibility.
- [`docs/BENCHMARKS.md`](./docs/BENCHMARKS.md) — Deterministic local watermark robustness suite (JPEG, resize, crop, rotate, screenshot-like resample, colour, re-encoding) with measured PSNR/SSIM, recovery, timing, and size results.
- [`docs/GALLERY-PROTECTION.md`](./docs/GALLERY-PROTECTION.md) — Optional robots.txt, W3C TDMRep, HTTP header, HTML meta, and rights-reservation examples for creators' own sites.
- [`docs/TRUSTMARK-FEASIBILITY.md`](./docs/TRUSTMARK-FEASIBILITY.md) — Why Adobe TrustMark (Layer B) is not integrated: decoder-only browser support, 45.2 MiB models, unclear model licence, and free-hosting limits.
- [`docs/THREAT-MODEL.md`](./docs/THREAT-MODEL.md) — Detailed threat analysis across local keys, device pairing, Nostr auth sync, Vault, and browser origins.
- [`docs/CHM-SYNC-PROTOCOL.md`](./docs/CHM-SYNC-PROTOCOL.md) — Normative `CHM-SYNC-v1` wire spec, adopted NIPs (`bec0fc8`), priority queue, and NIP-59 rumor framing.
- [`docs/KEY-MANAGEMENT.md`](./docs/KEY-MANAGEMENT.md) — Strict separation and custody rules for CHM Ed25519 keys vs. Nostr secp256k1 keys (`.chkey.json` & NIP-49 `ncryptsec1`).
- [`docs/PRIVACY.md`](./docs/PRIVACY.md) — Zero-tracking policy, metadata minimization, NIP-59 sender privacy, and pixel non-upload guarantees.
- [`docs/RECOVERY.md`](./docs/RECOVERY.md) — Encrypted backup, device loss revocation, and cross-origin migration recovery procedures.
- [`docs/MIGRATION.md`](./docs/MIGRATION.md) — IndexedDB schema migrations (`certified-handmade-store` up to `v7`) and non-breaking upgrade safety.
- [`docs/ZERO-COST-ARCHITECTURE.md`](./docs/ZERO-COST-ARCHITECTURE.md) — Architectural guarantees eliminating all user fees and paid backend dependencies.
- [`docs/COST-MODEL.md`](./docs/COST-MODEL.md) — Maintainer & user cost breakdown from 100 to 1,000,000+ users (domain-only cost model).
- [`docs/RELAY-POLICY.md`](./docs/RELAY-POLICY.md) — Zero-cost NIP-11 relay filtering, runtime `payment-required` auto-pause, and NIP-65 relay lists.
- [`docs/STORAGE-BUDGET.md`](./docs/STORAGE-BUDGET.md) — Compact `CHM-VAULT-v1` record schema and 1 MiB / 30-day rolling sync budget.
- [`docs/OFFLINE-MODE.md`](./docs/OFFLINE-MODE.md) — Offline-first PWA, offline certificate verification, and graceful fallbacks.
- [`docs/DECENTRALIZED-FALLBACK.md`](./docs/DECENTRALIZED-FALLBACK.md) — Optional Nostr fallback transport: browser Helia/IPFS pins for public proofs and reactions (device sync stays Nostr-only; no third-party discovery service).
- [`docs/SCALABILITY.md`](./docs/SCALABILITY.md) — Client-side scaling to 10,000+ local proofs and relay traffic politeness.
- [`docs/DATA-PORTABILITY.md`](./docs/DATA-PORTABILITY.md) — Open standard export/import formats (`.chkey.json`, `.chproof.json`, `.chmevidence`, `.chdevreg`, `.chmvault.json`).
