# Changelog

All notable changes to **Certified Handmade** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed (one storage surface)
- **GalleryDeck's "Storage & Sync" now opens `/vault` instead of its own modal.** The page had a second storage UI (IndexedDB tier, Drive encrypted full sync, custom relays, `.chdeck` archive) duplicating `/vault`, which made Simple Mode feel like two different products. The gallery controls moved into a shared `GalleryStoragePanel` that `/vault` renders in both Simple and Advanced mode, so there is one place to manage storage.
- **`/storage` renders the full storage surface in both modes** instead of redirecting to the Drive-only Simple vault view. Old `/gallerydeck?sync=1` links forward to `/vault#gallery-storage`.
- `SyncPanelModal` was deleted; its handlers live in `useGalleryStorage` so the GalleryDeck page (about 11 kB smaller gzipped) and the vault cannot drift apart again.

### Added (3D proof-flow explainer)
- **`/tutorial` now includes an interactive 3D motion graphic of what happens when a proof is sealed into artwork**: the artwork stays local, the QR is burned into pixels, Hydra Shield spreads an invisible watermark, Ed25519 signs the pixel hash, only a few KB of proof leave the device, and the packet is written to and read back from two Nostr relays with an offline self-contained QR fallback. Drag or swipe to orbit, arrow keys rotate when focused, step chips select a phase, Space pauses, and `prefers-reduced-motion` freezes the scene while keeping the captions. Copy is Japanese/English; `tests/e2e/proofFlow.spec.ts` covers the interactions and the reduced-motion path.

### Fixed (home-route performance)
- **Layout shift on the first screen: CLS 0.58 (measured range 0.58–1.56) → 0.00.** On a 390×844 phone the footer sat at y≈358 inside the viewport while a route chunk loaded; when the page grew to ~2,600 px the footer was pushed to y≈2,779, and that one move was the whole CLS. `main#main-content` now reserves `calc(100vh - 4rem)`, so the footer starts at or below the fold and the later growth is off-screen (measured footer top 342–358 px → 930 px against an 844 px viewport). Guarded by `tests/e2e/performance.spec.ts`.
- **First-time visitors no longer download the ~109 kB GalleryDeck chunk they never see.** The Simple-Mode home rendered `GalleryDeckPage` while `listAuthorKeys()` was still resolving and swapped to onboarding a moment later. The branch is now chosen after the key list arrives, so the deck chunk is fetched only when a key actually exists.
- **The first-run key card no longer re-reads IndexedDB.** Home has to read the author keys to pick the branch; it now passes them to `SimpleKeysCard` via `initialKeys`, so the card no longer shows a second "Loading…" state before the form.

### Fixed (iOS / iPadOS userscript)
- **The iOS Userscripts build no longer relies on page-world injection.** The Userscripts app writes a `<script>` element into the page's own world by default, and Safari refuses that inline script on sites with a strict CSP; `@inject-into content` runs the same code in the extension's isolated world instead. The iOS build also switches `@run-at` from `document-idle` (waits for `readyState === "complete"`, which heavy SPAs postpone) to `document-end`.
- **The panel is tappable on iPhone.** It sat 12px from the bottom edge, which is underneath Safari's compact toolbar; `env(safe-area-inset-bottom)` is `0` in a normal tab. The iOS build raises it to 72px.
- **Capture no longer depends on `window.open()` on iOS.** Safari can refuse a popup from an injected script while still returning a window object, which made the existing `location.assign` fallback unreachable and the button look dead. iOS now always navigates the current tab (Back returns to the artwork page). The generic build detects iOS at runtime too, so installing `chm-collect.user.js` on an iPhone gets the same behaviour.
- **Updates work in the Userscripts app.** Its `@updateURL` must end in `.meta.js`, so the build now emits `chm-collect-ios.meta.js` alongside the script. Recorded because `chrome-collector-v1.4.2` published only `chm-collect.user.js`: a release must upload the iOS/Android scripts and the meta file too.
- Added `tests/e2e/userscript.spec.ts` (iPhone user agent: injection metadata, 72px panel, same-tab capture; desktop: 12px panel, new-tab capture) and an injectable `[CHM Collect] ready ios` console line for Safari Web Inspector troubleshooting.

### Added (performance evidence)
- `docs/PERFORMANCE.md` with the measurement method, before/after numbers, and the optimisations that were deliberately rejected (PWA precache trimming would break the offline parity matrix; per-route i18n splitting changes the 14-locale contract).
- `scripts/measure-web-vitals.mjs` — reproducible LCP/FCP/CLS/long-task/byte sampling with fixed device, CPU and network profiles (`npm run measure:vitals`).

## [1.21.1] - 2026-12-13

### Fixed (release gate)
- The gate added in v1.20.0 treated “CI still running” as a failure, so tagging immediately after a push blocked the release (`v1.21.0` was refused with *“CI still running for this commit”*). It now **waits up to 30 minutes** for the runs on that commit, then publishes if they are green and fails only on a real red result or a timeout.

## [1.21.0] - 2026-12-13

### Fixed
- **Self-host instructions in the v1.6.5–v1.6.10 notes pointed at the retired repository name** (`hand-drawing-art-DRM-Toolkit`). All six notes now use `certified-handmade-provenance`, and the URL was fetched to confirm it returns 200. Old-name references are treated as migration history only.
- **`actions/setup-node` pinned to v7.2.0** across every workflow (Dependabot PR #44 could not be rebased after the checkout bump, so the same SHA was applied directly and the PR closed as superseded). Together with the checkout bump this clears the Node.js 20 deprecation annotation.

### Verified
- **`/keys` is a management surface, not a duplicate of the home onboarding.** Home (no key) shows the guided key creation card; `/keys` shows My Local Signing Keys, Locally Trusted Public Keys, the backup checklist, and revocation/rotation notices. Recorded here because v10 §4.5 could not confirm it from the live audit.

### Changed (release checklist)
- `CONTRIBUTING.md` release steps now require: green CI, `check:version` (including a single “Current” badge), self-host URLs pointing at the current repository, and a TSA health check no older than a week.

## [1.20.0] - 2026-12-13

### Added
- **Release gate: no publishing on red CI.** `release-source.yml` now queries the check-runs for the tagged commit and aborts when any CI job failed or is still running. This is the v10 finding (v1.19.0 shipped while #180 was red) turned into a hard stop.
- **Hero qualifier line** under the homepage headline: a signature proves *which key* signed the file and that its bytes are unchanged since — not who held the pen and not that no AI was involved.
- **`/verify` Lv2 now names its evidence**: “a signed `.chmevidence` record (artwork hash, provenance, time) or working-file metadata”, so Lv1 and Lv2 are distinguishable at a glance.

### Fixed
- **Duplicate “Current” badge** on `/changelog` (v1.18.0 kept one). `npm run check:version` now also asserts exactly one badge, and CI fails on a mismatch.
- **Go cache warning** (“Dependencies file is not found … go.sum”): `tools/chm-verify` has no external modules, so `setup-go` caching is disabled instead of pointing at a file that does not exist.
- **Dependabot PR #41 merged** (`actions/checkout` 4 → 7), which also clears the Node.js 20 deprecation annotation for that action.

### Recorded
- CI postmortem issue [#45](https://github.com/cert0handmade/certified-handmade-provenance/issues/45) lists, with log evidence, why #180 and #183 were red (duplicated nav `data-testid`s; `window.matchMedia` during render plus removed links that mobile flows click) and why #181/#182 were red (stale base branch, not the action upgrades).

## [1.19.1] - 2026-12-13

### Fixed
- **Narrow-screen nav no longer hides destinations.** Two earlier attempts failed differently: a CSS `hidden` utility lost the cascade (links stayed visible), and a JS breakpoint gate removed links that other flows click directly. The bar now always renders all eleven destinations and wraps them, so nothing is hidden behind a scroll edge and keyboard/pointer users reach everything.
- Added a 780px regression test asserting all eleven links are visible and the page has no horizontal overflow.

## [1.19.0] - 2026-12-13

### Added
- **Version-consistency gate in CI.** `npm run check:version` compares `package.json`, the footer constant, the top `/changelog` entry, and the newest `CHANGELOG.md` section, and the Lint job fails on any mismatch. This is the v8 finding (the site changelog once lagged one release behind) turned into a check instead of a promise.
- **Weekly TSA health workflow** (`.github/workflows/tsa-health.yml`, Mondays 03:17 UTC + manual dispatch) probing Sectigo / Open TSA / ai.moda.
- **Narrow-screen nav expander.** Below `lg`, the cockpit bar shows the four primary destinations plus an explicit “More (+7)” button; expanding reveals all eleven links with `aria-expanded`/`aria-controls`.

### Fixed
- **`/changelog` was missing v1.18.1** (the 308-loop hosting fix). Added, and the guard above prevents a repeat.
- **No more mid-word heading breaks** on `/vault` (“Storag / e”): `overflow-wrap: normal`, `word-break: normal`, `hyphens: none`, plus a short `shortTitle` (“Proof Vault” / “証明保管庫”) below `sm` and the same treatment on the storage section heading.
- **“Offline Ready” vs. QR network requirement.** The local-processing pill now names its exception in the text itself (“…QR 発行のみ通信” / “QR issuance needs network”) with a tooltip and screen-reader suffix, so the claim and the caveat appear together.

### Verified
- TSA endpoints re-checked 2026-12-13: Sectigo 200 (853 ms), Open TSA 200 (1245 ms), ai.moda 200 (915 ms).

### Recorded (CI failures from the previous series)
- The red runs #169 (main) and #170–#173 (Dependabot) all share one cause: after the CI job split, the `Playwright E2E` job had no `dist/`, so `vite preview` never started. Fixed in v1.15.1 by building before the tests; the five-job layout itself is unchanged.

## [1.18.1] - 2026-12-13

### Fixed (production regression)
- **`/create`, `/verify`, `/docs`, `/keys` returned a self-referential `308` loop.** Mapping each route to its generated shell in `_redirects` interacts badly with Cloudflare Pages' path normalisation, so requests bounced back to the same URL. `_redirects` is back to the single `/* /index.html 200` SPA fallback; the static pre-JS skeleton in `index.html` (the actual win) is unaffected.

## [1.18.0] - 2026-12-13

### Added
- **Static first paint (no more blank app shell).** `index.html` now ships a visible pre-JS block inside `#root` — heading, one-paragraph summary, and the four main links — which `createRoot` replaces on mount. A cold load therefore reads as a real page instead of an empty container or a lone spinner.
- **Per-route shells are actually served.** `public/_redirects` previously rewrote *everything* to `index.html`, so the generated `create.html` / `verify.html` / … shells (each with its own title, description and skeleton) were never used. Known routes now map to their own shell; unknown paths still fall through to the SPA, which renders the 404 page.

### Changed
- `scripts/generate-seo-pages.mjs` also personalises the prerender heading/summary per route, not just the `<noscript>` copy.

## [1.17.0] - 2026-12-13

### Added
- **GalleryDeck empty-state help.** First-time visitors now get an inline disclosure explaining what GalleryDeck is, **what a `.af` file is** (Affinity Designer / Photo project used only for local layer checks), and what to add first.
- **Self-hosting without a blind pipe.** The docs command now downloads the script, extracts the repository copy, and `diff`s the two before offering `less` and execution; a separate disclosure shows the manual `git clone → npm ci → npm run build → serve-dist` path.

### Changed (GitHub release notes)
- `v1.3.0`, `v1.4.0`, `v1.5.0` notes now mark every retired binary name and checksum as a **historical record only**, and the “Verify the download” heading is retitled “Historical checksums (these assets are no longer distributed)”, so nobody tries to download something that no longer exists.

### Verified, no change needed
- The language selector is already present on every route (`/about`, `/terms`, `/privacypolicy`, `/docs`, `/tutorial`, `/gallerydeck` all expose `data-testid="lang-select"`), so the v7 §3.11 concern did not reproduce.

## [1.16.0] - 2026-12-13

### Added
- **`npm run tsa:health`** (`scripts/chm-tsa-health.mjs`) probes the free RFC 3161 endpoints and prints status/latency. Run before a release so “TSA works” is a checked claim. Last run 2026-12-12: Sectigo 200 (867 ms), Open TSA 200 (1.2 s), ai.moda 200 (734 ms).
- **TSA is visible on `/verify` before any upload.** The pre-verification panel now explains Lv1/Lv2/Lv3 including “RFC 3161 TSA token (.tsr)”, and the result badge reads “Lv3 — Third-Party Timestamped (TSA / RFC 3161)”.

### Changed
- **`/docs` states the upstream order** — `/api/tsa` tries Sectigo, then Open TSA — so the single-provider concern is documented rather than implied.
- **Route loading uses a skeleton**, not a bare spinner: title/subtitle/card placeholders plus `aria-busy` and a screen-reader status.

### Fixed
- **`/vault` heading no longer splits mid-word** (“Storag/e”): `break-normal` with a responsive type scale.
- **Advanced cockpit nav stays on one row below 1280px** (horizontally scrollable) instead of wrapping to two rows at 780px.

## [1.15.1] - 2026-12-13

### Fixed (CI)
- The split `Playwright E2E` job had no `dist/` to serve, so `vite preview` never started and the job timed out. It now runs `npm run build` before the tests, which the old single-job workflow had done implicitly.
- All five jobs are green on `main`.

## [1.15.0] - 2026-12-12

### Fixed (accuracy: copy now matches behaviour)
- **“TSA なし” contradiction removed.** `/docs` §3, `/verify`’s timestamp note, and the README limitation now say that **Lv1/Lv2 timestamps are self-declared and only Lv3 carries an RFC 3161 third-party TSA timestamp**, instead of claiming there is no TSA at all while the same page documents one.
- **“Offline Ready” now states its scope.** The header badge reads “Offline: sign & verify” with a tooltip and screen-reader suffix saying that issuing/opening a new QR needs the network. `/docs` gains an explicit “Offline scope” line in the can/cannot summary.

### Added
- **404 page.** Unknown paths render a real “This page does not exist” page with links to Home, Verify, Sign, and Docs, replacing the silent `*` → `/` redirect. (Static hosting cannot return an HTTP 404 body for SPA routes; the page carries the signal.)

### Changed (CI)
- **CI split into five independent jobs** — `Typecheck`, `Lint`, `Unit & Integration Tests`, `Production Build`, `Playwright E2E` — so a red run names the failing stage and that stage can be re-run alone. `CONTRIBUTING.md` now documents these gates, the release order, and the copy-grep rule.
- Root cause of the one red run in this series (v1.12.0, E2E “key lifecycle”): the spec still accepted a native `confirm()` that the guarded delete dialog replaced. Fixed in v1.12.1; the flake-hardening commit `18376b8` (relay timing budgets) is unrelated to it.

## [1.14.0] - 2026-12-12

### Added
- **`/accessibility` statement page.** States the WCAG 2.2 AA target, what is actually verified (axe-core per CI run on the primary routes, skip link, modal focus trap/restore, route-change announcements, 44px targets, reduced-motion support), what is **not** verified (no manual screen-reader or switch-device testing, automated audits are not proof of conformance), and how to report a barrier. Linked from the footer and covered by the axe E2E suite.
- **Three-step device pairing guide on `/devices`.** The flows existed in tabs but the order and the confirmation code were never explained up front. The guide states: open “Add” → hand over the QR/code → approve on the key-holding device, and points to `/keys` for key management.

### Fixed
- **Light-theme contrast in CHM Exchange buttons.** `@yomiplush/chm-exchange` ships accent/trust/danger buttons with near-white text meant for a dark surface; on the light “Gentle Azure” theme that measured **1.1:1**. They now use theme tokens (`.chmx-btn.chmx-btn-accent` etc.), so `/devices` passes axe with zero critical/serious violations.

## [1.13.0] - 2026-12-12

### Added
- **Actionable verification guidance instead of one generic error.** `src/core/verify/proofInputGuidance.ts` diagnoses the pasted input before any work starts and classifies fetch failures afterwards:
  - Input: empty, line breaks inside a link, a **remote image/file URL**, a plain web-page URL, a bare **artwork SHA-256**, or an over-long paste. Each case now names the right next step (e.g. “download it and drop it on the Image/Paste tab — fetching it here fails on CORS”).
  - Failures: offline, not found, **conflicting publications**, undecryptable events, and network/CORS; only truly unknown errors fall back to the technical alert.
  - Guidance is shown in its own dismissible `role="alert"` card so the friendly-error mapper cannot rewrite the specific advice back into “Something went wrong”.

### Tests
- 11 unit tests covering accepted formats, every diagnosis kind, and every failure classification.

## [1.12.1] - 2026-12-12

### Tests
- The `/keys` lifecycle E2E now drives the guarded delete dialog (assert the confirm button starts disabled, acknowledge, then delete) instead of accepting a native `confirm()` that no longer exists.

## [1.12.0] - 2026-12-12

### Added
- **Guarded key deletion.** “Delete Key” no longer uses a native `confirm()`. A dialog now shows the key label, fingerprint and **backup status** (last export time, or an explicit “no backup export recorded”), states that past signatures stay valid but nothing can be signed with the key again, and keeps the destructive button disabled until the artist acknowledges it. Escape/Tab focus is trapped and restored by `useAccessibleModal`.
- **Passphrase loss is stated plainly.** The .chkey.json hint now says that losing both the passphrase and the backup means nobody — including the maintainer — can recover the key.
- **Storage-loss warning.** The backup checklist notes that browsers can clear site storage or a device can fail, so backups must live off-device.

### Tests
- 4 new component tests for the delete dialog (acknowledgement gate, missing-backup warning, export-record state, label/fingerprint display).

## [1.11.0] - 2026-12-12

### Added
- **Failure example on `/verify`.** New “See a tampered example” button generates the demo artwork with a few pixels changed *inside the hashed artwork region* (the burned QR margin is left intact, so the proof is still recoverable) and runs the real verifier against it. Visitors can now compare a passing and a failing result instead of only reading about one.
- **`.af` (Affinity) glossary entry** in `/docs`, so the project-file formats accepted before signing are explained where the format list appears.

### Fixed
- A modified image no longer displays as “Lv1 — self-declared”. Integrity mismatch is now its own state, **“Modified After Signing (No Proof Level)”**, because a changed image is not a weaker proof but an invalid one.

## [1.10.0] - 2026-12-12

### Added
- **Nostr publication layer for Lv3 proofs (optional, free, no server).** A verified TSA token can now be published as a NIP-78 (`kind: 30078`) record:
  - `src/core/tsa/attestation.ts` builds a compact attestation (`hash`, `tokenSha256`, `genTime`, `policyOid`, `tsaHost`) with addressable tags so anyone can query `#d = chm-tsa:<hash>` and compare it against the SHA-256 of their own `.tsr`.
  - `src/core/tsa/nostrPublish.ts` signs through a **NIP-07** extension (Alby / nos2x) and publishes to free public relays (`relay.damus.io`, `nos.lol`). Private keys never reach this app; without an extension the UI offers the attestation JSON for external signing.
  - `/verify` gets “Publish to Nostr” plus “Save attestation JSON” once a token verifies.

### Privacy
- Publishing sends only the artwork hash, TSA time, token digest, and issuer host — never the artwork, keys, or token bytes. Disclosed in the privacy policy alongside the TSA path.

## [1.9.0] - 2026-12-12

### Added
- **Same-origin `/api/tsa` Pages Function.** The timestamp proxy now runs on our own Cloudflare Pages origin (`functions/api/tsa.ts`), so the browser needs no CORS and no third-party gateway:
  - POST + `application/timestamp-query` only, 4 KiB body cap, same-origin check (`Sec-Fetch-Site` / `Origin`), best-effort per-isolate rate limit — it cannot be used as an open relay.
  - Forwards to Sectigo with Open TSA as fallback, returns the token unchanged with `cache-control: no-store`, and never logs the request body (it only contains a SHA-256 imprint).
- **Client endpoint priority updated**: `/api/tsa` first, `rfc3161.ai.moda` second (self-hosters without the function), CLI third.

### Tests
- 8 new unit tests for the Pages Function (proxy, preflight, method/type rejection, cross-origin refusal, body cap, upstream fallback, 502 with attempt details) and updated chain-order tests.

## [1.8.0] - 2026-12-12

### Added
- **In-browser third-party timestamps — no relay to operate.** The `/verify` TSA panel can now obtain a token directly with one click:
  - `src/core/tsa/endpoints.ts` declares an ordered endpoint chain with its transport (`browser` / `same-origin` / `cli`).
  - `src/core/tsa/requestTimestamp.ts` POSTs a `TimeStampReq` to each browser-reachable endpoint once (12 s timeout, one retry on transient failure), verifies status/imprint/genTime, and never throws so signing can continue at a lower level.
  - Primary browser endpoint is `https://rfc3161.ai.moda`, a CORS-enabled gateway to the **DigiCert** timestamp authority (verified live from a browser origin: HTTP 200, DigiCert G4 chain). Second is the optional same-origin `/api/tsa` Pages Function → Sectigo.

### Findings that shaped the design
- Sectigo, Open TSA, DFN and DigiCert proper return **no** `Access-Control-Allow-Origin`, so a https page cannot call them. GlobalSign/Entrust/Certum/Apple are http-only. `rfc3161.ai.moda` reflects the request origin and passes preflight, which removes the need for a self-hosted relay or a Nostr-based transport.
- Nostr is therefore **not** used as a TSA transport (async store-and-forward, needs a responder online). It remains a good optional *publication* layer for corroboration and is noted as roadmap.

## [1.7.1] - 2026-12-12

### Fixed
- The TSA panel now reports its result upward, so the Lv3 badge appears **only** when the attached `.tsr` parses, is `granted`, and stamps the same artwork SHA-256 (previously the level never advanced).

## [1.7.0] - 2026-12-12

### Added
- **Free RFC 3161 TSA integration (Lv3).** Third-party timestamps now actually exist instead of being a definition-only level:
  - `src/core/tsa/rfc3161.ts` builds a DER `TimeStampReq` (SHA-256 imprint + 8-byte nonce + `certReq`) and parses `TimeStampResp` with a dependency-free DER reader, extracting status, `genTime`, policy OID, message imprint, and nonce echo. CMS signature verification is explicitly **not** claimed in-browser.
  - `scripts/chm-tsa.mjs` (`npm run tsa`) requests a token from **Sectigo** (`https://timestamp.sectigo.com`) with **Open TSA** (`https://tsr.open-tsa.eu`) as fallback, verifies the returned imprint matches, and writes a `.tsr`.
  - `/verify` gains a TSA panel: attach a `.tsr` and the proof is recomputed at **Lv3** only when the token parses, is `granted`, and stamps the same SHA-256.
  - `/docs` documents the flow, default endpoints, `openssl ts -verify` chain check, and the honest limits.

### Privacy
- Only the 32-byte artwork SHA-256 leaves the device, and only when the user explicitly requests a timestamp. The privacy policy now lists TSA as an optional outbound data path.

### Notes
- Public free TSAs send no CORS headers, so the browser cannot POST to them directly; the CLI performs the request and the browser verifies offline. Free TSAs are **not** eIDAS-qualified timestamps and carry no SLA.

## [1.6.10] - 2026-12-12

### Fixed
- **`/keys` desktop layout.** The v1.6.9 checklist wrapper constrained the whole Simple-mode onboarding to `max-w-2xl`, squeezing the 30-second-tour hero and cramming the preview panel. The hero now keeps its own `max-w-5xl` width and only the checklist is narrowed to the key-form column.
- **Trusted-key form truncation on desktop.** The public key / label / note row used three equal columns, cutting placeholders mid-word at 1280–1920px. The public key input now spans the full row and the label/note pair sits beneath it.
- **Dead space in the keypair cards.** The generate/restore grid now uses `items-start`, so the shorter card no longer stretches to the taller card's height.
- **Duplicate `§8` in the privacy policy.** The optional Google OAuth / Drive `drive.appdata` disclosure was also numbered `8`; it is now `9` across all 13 locales, so section numbers run through without a duplicate.

## [1.6.9] - 2026-12-12

### Added
- **Static proof-strength legend on `/verify`.** Visitors now see the Lv1 / Lv2 / Lv3 scale before uploading anything, mirroring the `/docs#proof-levels` table.

## [1.6.8] - 2026-12-12

### Fixed
- **CI now green end-to-end.** Replaced the last stale Playwright assertion (`verify-no-local-notice-note`, removed in `0ebb3a6`) with current trust-card checks, so all 132 E2E checks (desktop + mobile Chromium) pass on `main`.

### Release hygiene
- **Backfilled missing releases.** `v1.6.4` and `v1.6.5` now have git tags and GitHub Releases pointing at their original commits (`3391f73` and `e9a6fd7`), so the GitHub release list matches the site `/changelog` with no silent gaps.
- **Release checklist documented.** A release is only cut when `main` CI is green; order is tag → GitHub Release → README version → site `/changelog` → footer version check.

## [1.6.7] - 2026-12-12

### Fixed
- **CI E2E green**: updated outdated pre-v1.6.4 text assertions and removed stale assertions in `tests/e2e/app.spec.ts` so all 132 Playwright E2E checks pass.
- **Mobile step readability**: stacked `ThreeStepIndicator` vertically on small screens and removed label truncation so `/create` and `/verify` step labels never clip on mobile.
- **Copy consistency**: replaced remaining `"Works completely offline once loaded"` wording in `/tutorial` and `i18n/en.ts` with `"100% local processing"` and explicit opt-in online exceptions.

### Added
- **Static Proof Strength legend (Lv1 / Lv2 / Lv3)** on `/docs` so visitors can understand the three levels without uploading an image first.

## [1.6.6] - 2026-12-12

### Changed
- **Copy & terminology precision**: replaced remaining "100% offline" and "only you can prove" copy with "100% local processing" and key-holder-scoped tamper-evident wording.
- **Navigation & information architecture**: deduplicated footer Changelog links (keeping modal trigger + in-modal link to `/changelog`), added `/devices` to footer navigation, displayed `v1.6.6` in the footer, and consolidated `/storage` → `/vault` via redirect.
- **Documentation & legal completeness**: added a Table of Contents, Glossary, and Back-to-top anchor to `/docs`, added Governing Law & Age Requirement to `/terms`, added a change log note to `/privacypolicy`, and synced `README.md` / `package.json` / `CHANGELOG.md` / `/changelog` to `v1.6.6`.

## [1.6.5] - 2026-12-12

### Added
- **Proof strength levels (Lv1 / Lv2 / Lv3)** on `/verify`: distinguishes Lv1 (signature only, self-declared), Lv2 (with working-file provenance), and Lv3 (third-party TSA timestamped).
- **Verification report export & embed**: copy plain-text summary, export `.json` verification report, or copy an HTML embed badge snippet directly from `/verify`.
- **Key lifecycle & `.well-known` guide**: added revocation/rotation/leak response checklist and `/.well-known/certified-handmade.json` domain verification guidance in `/keys`.
- **Transparency & dispute procedures**: added QR local-generation code proof (`src/core/qr/qrGenerator.ts`), dispute/report procedure in `/terms`, audit roadmap in `/about`, and a unified "What Is / Is Not Transmitted" inventory in `/privacypolicy`.

### Fixed
- Restored `footer-changelog-btn` alongside the dedicated `/changelog` page link to keep Playwright E2E accessibility checks green.
- Aligned version numbers and release dates across `package.json`, `CHANGELOG.md`, and `/changelog` (noting that `v1.6.1–v1.6.3` were internal staging iterations consolidated into `v1.6.4`).

## [1.6.4] - 2026-12-12

### Added
- Dedicated `/about`, `/terms`, and `/changelog` pages, plus `/privacy` → `/privacypolicy` redirect.
- Honest boundary copy clarifying that Certified Handmade is not an AI detector, anti-repost DRM, or legal copyright registration.
- 3-step key backup checklist, 3-stage verification summary, C2PA comparison guide, and SNS/QR placement guide.

### Earlier Unreleased Highlights (merged into 1.6.4)

### Added
- **First-run value proposition.** Simple Mode now shows a compact "30-second tour" hero above the key form only when no local key exists: create a key locally, sign the PNG, then share an offline QR/link proof. It hides automatically once a key is stored, and the same receiving-side preview is available on `/tutorial`.
- **Interactive verification preview.** A clearly labelled demo proof card shows the artist name, timestamp, tamper-check verdict, key fingerprint, and an offline QR. Visitors can replay the check animation or open the real sample at `/verify?demo=sample`; no demo data leaves the browser.
- **Backup-seal confirmation.** Simple Mode Step 2 explains that the `.chkey.json` file is the artist's seal and asks the artist to confirm it was saved outside this device before Continue unlocks. Verification or restoration still advances directly because it proves the file opens.
- **Backup guardrails.** Simple Mode onboarding now gates Start until `.chkey.json` is exported or re-opened with the non-mutating "Verify backup only" check. Exported/verified timestamps are stored on the local key record, and `/create` shows a persistent, dismissible-per-session reminder when the active key has no export or changed after its last export.
- **Illustrator-first Simple Mode.** Raw protocol/transport internals (protocol version, fingerprint, relay/IPFS status, proof size, QR version) are grouped inside a "Technical Details" disclosure on `/create` and `/verify`; human states such as "Signed on this device" and "Verification link ready" stay visible.
- **SNS-safe sharing and recovery.** `/create` shows a post-signing "How to share safely on social media" card with original-file guidance, a verification QR/link and a `.chproof.json` download. `/verify` replaces generic crypto errors for stripped/recompressed social copies with an actionable recovery card (original file, paste link, or scan QR).
- **Relay resilience.** Proof publication reports live relay confirmation progress (for example `1/2`) in the signing progress bar. When relays are offline or slow, non-Hydra QR modes save the artwork with a self-contained offline proof, and Hydra Shield keeps the in-memory lookup key so the 1-click "Retry online QR publication" action can reuse the same `/p/` lookup. The retry key is wiped after use, on result reset, and on unmount.

### Changed
- **Footer information architecture.** Reorganized the footer into brand, product/technical-docs, and official-community columns. Social channels now use lightweight inline SVG icons with 44px tap targets in a responsive grid instead of a dense single text row and modal-only link list.

### Tests
- Added backup-ready/stale state coverage, SNS recovery classification coverage, offline QR fallback (frame, in-image, Hydra) progress/key-retention coverage, component tests for the SNS cards, and Playwright flows for the backup gate, session-dismissible `/create` reminder, Simple/Advanced draft preservation, stripped-image recovery, offline signing with online retry, first-run hero visibility, interactive verification preview, and the responsive footer grid.

## [1.6.0] - 2026-12-03

### Distribution
- **Official distribution is now Web/PWA + source only.** Removed the standalone Go launcher (`standalone/`), `scripts/build-standalone.sh`, `playwright.standalone.config.ts`, `tests/e2e-standalone/`, `release-standalone.yml`, and the `build:standalone` / `test:standalone` npm scripts. No official prebuilt desktop binaries, offline packages, verifier bundles, or `SHA256SUMS.txt` release assets are published.
- Added `.github/workflows/release-source.yml`: version tags validate source, protocol vectors, the independent Go CLI, the production build, and the installer, then publish release notes only. GitHub's automatic source ZIP/TAR archives are the only downloads.
- `scripts/selfhost.sh` now stages and builds before activation, validates archives/symlinks/refs/inputs, refuses pre-migration releases, activates atomically, verifies health, and rolls back on build or startup failure. `scripts/serve-dist.mjs` gained Host-header validation, realpath containment, gzip size caps, and bounded connection timeouts.
- Replaced the homepage/docs Standalone Edition section with source-based self-hosting guidance (`/docs#self-hosting`, with `/docs#standalone` redirected). Google Drive sync on self-hosted origins now requires the deployer's own OAuth Client ID and fails gracefully without it.
- Browser storage remains origin-isolated; migration uses encrypted `.chkey.json` and `.chmvault.json` backups. Protocol, signatures, `/p/` URLs, PWA and legacy offline verification are unchanged.
- Removed the obsolete historical release assets (121 files across `v1.0.0`–`v1.5.0`) and the 15 standalone build artifacts, and added source-only discontinuation notices to all affected release notes. Tags, Git history, release notes and GitHub source archives are preserved.

### Security
- **Removed the Waku fallback transport.** Starting a default-bootstrap Waku light node made third-party DNS-over-HTTPS requests (`dns.google`, `*.waku.nodes.status.im`) and peer connections that the relay-consent UI did not disclose. Device sync now uses only the Nostr relays the user enabled, and `@waku/sdk` is no longer a dependency. Proof/reaction IPFS/Helia mirroring is unchanged.
- **No IP identifiers in like events.** The heart-like button no longer reads `/cdn-cgi/trace` or publishes any IP-derived hash; the once-per-day limit is local-only and the privacy text was corrected.
- **Consent-gated perceptual discovery.** Public dHash/pHash proof mirrors are only queried after an explicit opt-in, recovered proofs are marked discovery-only, and conflicting proofs under one lookup are rejected instead of first-match.
- **Signature-gated matching and scanner budgets.** Artwork ids from signature-invalid proofs no longer drive local matching, unsigned bundle fields cannot override signed proof fields, and every scanner path shares one enforced resource budget (ZIP/PNG/JPEG bounds, settle-on-dispose workers, serialized imports).
- GitHub Actions are pinned to commit SHAs.

### Added
- **Signed Content Usage Policy (Protocol v3 key `19`).** Optional, versioned `[1, flags]` array inside the Ed25519-signed manifest with eight 2-bit decisions (`searchIndexing`, `humanViewing`, `redistribution`, `commercialUse`, `aiTraining`, `generativeAiTraining`, `datasetInclusion`, `automatedBulkCollection`). Presets: No policy, Creator Protection, Search Friendly / No AI Training, Custom. All-unspecified policies are omitted, so policy-free proofs remain byte-identical. Includes XMP `plus:DataMining` export, documented IPTC/PLUS term mapping, CAWG `cawg.training-mining` JSON export, and UI display on `/create` and `/verify`.
- **Hydra Scanner (`/scanner`)** local batch verification: drag-and-drop, folder picker, strict ZIP import (entry cap, per-entry and total limits, path-traversal rejection), QR + Hydra watermark detection, Ed25519 verification, exact SHA-256 / dHash / pHash matching against locally imported manifests and reference hashes, signed-policy display, cancellation, progress, and JSON/CSV export with CSV formula-injection neutralization.
- **Offline scanner CLI** (`npm run scan -- ...`, `npm run build:cli`), bundled with rolldown from the same verification modules. Supports files, folders, ZIPs, manifest bundles, `--json`, `--csv`, `--no-watermark`, `--threshold`, and `--max-files`. No network access.
- **Hydra Shield X**: opt-in Enhanced embedding (all three coefficient pairs, QIM step 40, 5 attempts), decoder support for both QIM steps and aggregated votes, and CRC-guided repair of up to two weak bits. UI exposes Standard/Enhanced and reports measured PSNR.
- **Deterministic robustness benchmark** (`npm run bench:watermark`, `bench/`): 3 procedural fixtures × 15 transforms × 2 strengths; writes JSON and Markdown results under `docs/benchmarks/`, including detection/recovery, false positives, PSNR, SSIM, timing, and output size.
- **Optional gallery protection toolkit** in `public/protection/`: robots.txt, W3C TDMRep ODRL JSON-LD, HTTP headers, HTML meta tags, and a rights-reservation template, linked from `/docs`.

### Changed
- `docs/HYDRA-SHIELD.md`, `SPEC.md`, and `docs/CHM-COMPACT-PROOF-V3.md` document the new manifest key and strength modes.
- Independent Node and Go CLI verifiers decode and display the signed usage policy and accept protocol-v3 key `19`.
- Added `tests/unit/artworkIntegrity`-backed refactor: the verifier and scanner share the same pure hash-check module.

### Tests
- Added `tests/unit/usagePolicy.test.ts` (binary round-trip, reserved codes, presets, strict import validation, XMP escaping, CAWG mapping, signed manifest round-trip, tamper rejection, backward-compatible omission).
- Added `tests/unit/scanner.test.ts` (local proof verification, exact vs perceptual matching, tampered signatures, QR-less watermark recovery, manifest bounds, ZIP traversal, CSV injection, no private-key leakage).
- Added `tests/unit/scannerUi.test.tsx` (local-only UI, manifest import, malformed input, no network) and `tests/e2e/scanner.spec.ts` (real worker scan, import, export enablement, zero external requests).
- Added `tests/unit/usagePolicyCli.test.ts` (Node and Go CLI parity for signed usage policies).
- Added `tests/unit/hydraShieldX.test.ts` (standard JPEG q75, enhanced JPEG q50, zero false positives on unmarked/noise images).
- Added `bench/watermark.bench.test.ts` and committed measured results.
- Added `docs/TRUSTMARK-FEASIBILITY.md` documenting why TrustMark is not integrated (decoder-only browser support, 45.2 MiB decoder, unclear model licence, free-hosting limits).

- **Hydra Shield as a third, QR-less issuance mode.** Create, Simple/Advanced, and GalleryDeck certification now offer **QR outside**, **QR inside**, or **Hydra Shield (no QR)**. Hydra signs a Protocol `v2`/`v3` certificate with a 24-byte DCT-QIM payload carrying only the existing encrypted `/p/` proof key, and burns no visible QR. The watermark is applied before canonical hashing, so the signed SHA-256 still describes the published pixels and no hash → URL → watermark cycle exists.
- Hydra-only issuance also publishes dHash- and pHash-derived encrypted proof mirrors. `/verify` automatically tries a QR code first, then the pixel watermark, then those perceptual-hash lookups when no QR is found. Ordinary SNS resizing/recompression can therefore still recover the existing `/p/` proof URL; the derived keys are public, and the Ed25519 signature plus pixel-hash result still decide trust (resized images correctly report `Mismatched`).
- Hydra embedding now re-reads each 8×8 block and re-embeds until the requested bit actually survives pixel rounding/clamping, fixing recovery failures on smooth low-texture artwork. Legacy combined in-image + QR calls also skip every block touching `qrMask`, so the visible QR is rendered from untouched artwork.
- `docs/HYDRA-SHIELD.md` documents the payload layout, DCT-QIM embedding, translation-tolerant slot rotation, perceptual-hash mirrors, trust-boundary ordering, recovery limits, and backward compatibility.
- A slide-down site-update layer now appears above the header when a newer deployment/service worker is detected. Its update action clears only Cache Storage and service-worker registrations, then reloads; IndexedDB/localStorage (GalleryDeck catalogs, keys, proofs, preferences) are deliberately untouched.

### Tests
- Added `tests/unit/hydraShield.test.ts` (payload/CRC, PSNR and alpha preservation, deterministic embedding, smooth/grayscale and flat artwork, PNG round-trip, noise/crop recovery, capacity rejection, URL reconstruction).
- Added `tests/integration/hydraShieldFlow.test.ts` (pre-hash watermark boundary, canonical masked hash, exact key/URL recovery, automatic QR-destruction recovery, QR-less issuance, resized-image perceptual fallback, unsupported-mode rejection).
- Added `tests/unit/pwaUpdate.test.ts` (cache-only reset, no IndexedDB/localStorage deletion) and simple-mode/GalleryDeck/banner UI coverage.
- Added Hydra-only integration coverage: a QR-less certificate signs the full watermarked raster, recovers the `/p/` key, and verifies as `full-artwork` with no visible QR.

## [1.5.0] - 2026-12-02

### Added
- Dual-write fallback transports while Nostr stays primary. Encrypted `CHM-SYNC-v1` NIP-59 gift wraps are mirrored to Waku (`/certified-handmade/1/sync/proto`) and read back with Filter only when every enabled Nostr relay is unreachable. `@waku/sdk` is loaded with a dynamic `import()`, so the initial bundle is unchanged.
- Browser-only IPFS/Helia mirror for public data. Signed proofs are pinned at certificate issuance and signed NIP-25 reactions at like time, with an IndexedDB blockstore (`chm-helia-proofs-v1`) and public key-less gateway fallback (`dweb.link`, `w3s.link`, `ipfs.io`). Verification accepts a bare CID, `ipfs://`, gateway URL, or an optional `?cid=` hint.
- Nostr-first read fallbacks: `/N/<event-id>` uses the local CID index, `/p/#...` uses the lookup hash (the URL fragment's decryption key is never persisted or published), and device sync only consults Waku after `reachableRelayCount === 0`.
- `docs/DECENTRALIZED-FALLBACK.md` documents the transport split, timeouts, privacy boundaries and backward compatibility.

### Changed
- Certificate issuance pins with a 1500 ms budget and attaches the resulting CID to local result metadata only; a late CID still updates the local index. QR payloads are unchanged, and `?cid=` remains an optional, backward-compatible hint.
- Waku/Helia are isolated in async chunks; the main entry remains unchanged in size. The standalone edition embeds the same `dist` output, so the offline binaries now also contain the fallback chunks while continuing to run with no server, Worker, API key, or network requirement.
- Version strings and the in-app changelog report `1.5.0`.

### Tests
- Added `tests/unit/decentralizedFallback.test.ts` (CID normalization, optional `?cid=` round-trip, no decryption-key persistence, local CID index).
- Verified in a real Chromium session: Helia pin → CID → IndexedDB read after reload, `/p/` and `/N/` fallback resolution, reaction signature validation/deduplication, and graceful Waku failure.
- Full suite: 53 files / 255 tests passing; typecheck and lint clean; `npm run build` and `bash scripts/build-standalone.sh` succeed.

## [1.4.3] - 2026-12-02

### Added
- One-command self-hosted installer: `scripts/selfhost.sh` downloads the requested release source, runs `npm ci` + `npm run build`, and serves the result on `127.0.0.1:8080`. It supports `--dir`, `--ref`, `--source`, `--port`, `--host`, `--google-client-id`, `--base-path`, `--no-start`, `--service` (systemd user unit), `--status` and `--stop`, keeps user configuration in `chm.env` across upgrades, and rewrites the lockfile's GitHub SSH dependency to anonymous HTTPS so a server needs no GitHub key.
- Zero-dependency production static server (`scripts/serve-dist.mjs`): SPA fallback for client routes, the same CSP / COOP / CORP / `nosniff` / `no-referrer` / `Permissions-Policy` headers as Cloudflare Pages, immutable `/assets/*` caching, gzip, ETag/304, path-traversal rejection and a `/__chm_health` endpoint. No npm dependencies, no network calls, no telemetry.
- README Quick Start with the copy-paste `curl` installer, the Caddy reverse-proxy line, option table and a download-inspect-then-run alternative; `DEPLOYMENT.md` §5.1 documents the same flow for reverse proxies, sub-paths and systemd.
- Footer contact form (Formspree AJAX endpoint) with a honeypot, client-side validation, localized success/error states, an updated privacy policy for the Formspree data flow, and unit / E2E / axe coverage.
- Official brand channels: GitHub links now point to `cert0handmade`, and the site exposes the official Facebook and GitHub accounts alongside the existing channels. JSON-LD `sameAs` / `codeRepository` were unified and the repository link resolves again.
- AT Protocol (Bluesky) custom-domain handle support: `public/.well-known/atproto-did` returns the bare account DID as `text/plain` from the static build, so `@certified-handmade.com` verifies from Bluesky's "Change Handle → No DNS Panel → Verify Text File" flow. `_headers` forces the MIME type and `no-cache` for that path, and `npm run check:handle` (`scripts/verify-atproto-handle.mjs`) reproduces the resolver's 200/`text/plain`/bare-DID checks against the deployed origin, including the apex→`www` redirect. Documented in [`docs/BLUESKY-HANDLE.md`](./docs/BLUESKY-HANDLE.md).

### Changed
- The standalone release notes, changelog links and spec links now use `cert0handmade/hand-drawing-art-DRM-Toolkit` instead of the pre-transfer `yomiplush` URL.
- README, the in-app changelog and the version strings report `1.4.3`.

### Fixed
- GalleryDeck artworks restored from Google Drive / `.gdvault` no longer flip to "unsigned" when you verify or re-certify them. The encrypted vault manifest now stores the signed proof (`proofToken` / `proofUrl`), QR mode, canonical pixel hash and verification summary alongside the artwork, so a restore brings back a genuinely verifiable record instead of a `signed` flag with nothing behind it. Catalogs restored from older bundles (and already sitting in a browser as "signed" without a proof) recover the proof from the QR burned into the restored PNG — including compact `/p/#…` online proofs, which are fetched once and cached locally for offline re-verification.
- Verifying an artwork that has no recoverable proof now updates its `updatedAt`, so the multi-tier merge can no longer resurrect the stale "signed" record and silently flip the artwork back after a reload.
- Restoring an encrypted bundle no longer drops the QR mode, pixel hash, description or verification summary, and an item whose recorded status claims `signed` but has no proof is restored as `unverified` so it can be certified again instead of claiming a proof it cannot produce.

### Tests
- Added a `.gdvault` round-trip assertion that signed proof fields survive encryption and are not present in the encrypted manifest, a QR-text proof-recovery unit test, and an E2E regression that strips an artwork's proof (simulating a legacy Drive restore) and confirms verification recovers the burned QR and persists the proof.
- Added contact-form unit tests (validation, honeypot, endpoint failures), an E2E flow, and axe checks.

## [1.4.2] - 2026-12-01

### Fixed
- The Portable Standalone Edition's copy still called itself a Linux/Windows build: the download card on `/` and `/offline` showed "(Linux & Windows)" in 11 locales even though its own platform list, and every release since `v1.3.0`, includes macOS (Apple Silicon and Intel), the offline help panel said "Linux and Windows", and the README edition table omitted macOS. All of them now name the three supported platforms.

### Changed
- Playwright's `expect` timeout is now 15s instead of the 5s default. On the 2-core CI runner, a modal that mounts after an IndexedDB write (the sync relay list, the pairing dialogs) could exceed 5s while a second browser context competed for the CPU, so `decentralizedSync` and `devicePairing` failed intermittently on `mobile-chromium` despite passing locally. A genuinely broken flow still fails at 15s.

## [1.4.1] - 2026-12-01

### Fixed
- Google Drive could not be connected on portrait phones and tablets (iPhone, iPad, Android): the sync panel and the Drive risk-consent dialog were rendered inside the page column, because a persistent `transform` left by the page-enter animation made that wrapper the containing block for `position: fixed`. On short portrait viewports the consent controls fell outside the viewport and the OAuth flow never started. Both dialogs now render through a portal into `document.body`, scroll inside the viewport (`100dvh`, safe-area insets, `overscroll-contain`), and the consent card keeps its checkbox and confirm button on screen at 320×568 while only the warnings scroll.
- Google sign-in popups no longer get blocked by iOS/iPadOS Safari: GIS was fetched *after* the connect tap, which discarded the user gesture Safari requires for `window.open()`. Google Identity Services is now warmed when the Drive UI opens (and on pointer-down / pointer-enter / focus of the Drive card), `requestAccessToken()` runs inside the original click task, the `GisOAuth2Global` instance is cached for the session, and a popup that is still blocked now says the next tap opens instantly instead of failing silently.
- Google Drive `files.list` now follows `nextPageToken`. Previously everything past the first page was ignored, so vaults with more than one page of Drive files lost remote proof chunks on pull and re-uploaded equivalents on push.
- The Google Drive tier header now stacks on narrow screens instead of squeezing its description into one-word lines, and the sync panel explains that Google sign-in is session-only (reconnect after a reload).
- "Sync All" no longer reports success when a tier failed: it now shows the Google Drive error, and the toast wraps inside the mobile viewport instead of overflowing it.

### Changed
- Header and footer "Sponsor" buttons now point to `https://www.yomiplush.dev/sponsor` instead of GitHub Sponsors, so the support link lives on the project's own domain.

### Tests
- Added `tests/unit/googleOAuthGestureAndPagination.test.ts` (gesture-preserving `requestAccessToken`, cached GIS loading, actionable blocked-popup error, `files.list` pagination) and `tests/e2e/googleDrivePortrait.spec.ts` (320×568 iPhone portrait: dialogs fill the viewport, the consent gate is usable without scrolling, and the OAuth popup keeps the tap gesture on both `/gallerydeck?sync=1` and `/storage`).

## [1.4.0] - 2026-11-30

### Added
- Native Affinity document support: `.af` (Affinity v3 unified), `.afdesign`, `.afphoto` and `.afpub` are now parsed by a real container reader instead of the binary fallback. The reader validates the `00 FF 4B 41` signature, archive version, document persona, the `#Inf` index and the `#FAT`/`#FT2`/`#FT3`/`#FT4` allocation chain, resolves the `doc.dat` member, inflates its zstd payload locally, and reads canvas size (`SprB`) plus per-object visibility (`Visi`) from the document tree. The merged raster is the lossless preview bitmap embedded in the document, so signed proofs bind real document pixels rather than placeholder fills.
- Affinity working files are accepted by `/create` source-project verification (`.af` maps to the `AF` format tag in `chm-src:` commitments) as well as the native project picker and gallery.

### Fixed
- The previous binary fallback claimed a fixed 2-layer 1024×1024 structure for `.afdesign`/`.afphoto` files without reading them; Affinity files are now verified structurally and never report invented layer counts or canvas sizes.


## [1.3.3] - 2026-11-30

### Added
- Standalone (offline) Edition releases now ship the independent offline verifiers as first-class assets: `chm-verify` built for Linux (`amd64`/`arm64`), Windows (`amd64`) and macOS (`arm64`/`amd64`), plus the self-contained (bundled) Node.js verifier `chm-verify.mjs`, which runs with no `node_modules` next to it.
- `release-standalone.yml` now gates publication on real execution on Ubuntu, Windows and macOS: `SHA256SUMS.txt` verification, the embedded SPA served over loopback on `127.0.0.1:43777`, CSP / `X-Frame-Options` / `X-Content-Type-Options` / `Referrer-Policy` headers, path-traversal and DNS-rebinding rejection, and the native verifier accepting pinned valid v1/v3 proofs while rejecting a tampered proof with exit code `1`.
- The release build proves byte-identical rebuilds of every binary and archive, asserts archive layout and executable modes, verifies ELF / Mach-O / PE formats, and publishes release notes generated from the verified checksum manifest.
- Documented Protocol v3 `key 18` (`tags`) in `SPEC.md` and `docs/CHM-COMPACT-PROOF-V3.md`, including the 1..15 entry, 48-byte, leading-`#`, and non-empty constraints.
- Restored the Advanced homepage privacy-policy card (`home-privacy-link`) linking to `/privacypolicy`.

### Fixed
- In-image QR sizing now uses incompressible placeholder bytes for the UUID, public key, digest, and signature, so the recommended box size no longer lands one QR version too small and produces unreadable signed PNGs.
- QR "not found" verification failures now show the QR-specific plain-language message instead of the generic image-decode error.
- WCAG 2.1 AA contrast on sponsor links, active workspace navigation, and pending three-step progress labels; axe-core E2E audits pass again on all primary routes.
- E2E flows now assert the correct Simple vs Advanced result surface, verify the downloaded signed PNG offline, and cover the reduced-motion homepage in Advanced Mode.
- Cleared every open CodeQL code-scanning alert: SNS platform inference and support-link labels now compare parsed hostnames against whole-label domain matches (`src/core/security/hostMatch.ts`) instead of URL substrings, so lookalike and embedded hosts are never misclassified; Google Drive `q` values are built by `src/core/google/driveQuery.ts`, which escapes backslashes before quotes so a value ending in `\` can no longer terminate the query literal early.

## [1.3.2] - 2026-11-28

### Changed
- Canonicalized production origin URLs to `https://www.certified-handmade.com`.
- Hardened CI/CD and security automation (`.github/workflows/ci.yml` least-privilege permissions, CodeQL analysis, Dependabot updates).
- Synchronized `README.md`, `SPEC.md`, `SECURITY.md`, and `THIRD_PARTY_LICENSES.md` with `/exchange` (`@yomiplush/chm-exchange`) and social media re-compression scope notes.
- Added `CONTRIBUTING.md`, structured `.github/ISSUE_TEMPLATE/` forms, and `CHANGELOG.md`.

### Fixed
- Cloudflare Pages production builds failing on `npm ci` peer-dependency resolution (`eslint-plugin-jsx-a11y` vs `eslint` 10) by adding a project `.npmrc` (`legacy-peer-deps=true`).

## [1.3.1] - 2026-11-28

### Added
- WCAG 2.1 AA accessibility improvements, `eslint-plugin-jsx-a11y`, and `@axe-core/playwright` E2E checks.
- Social media re-compression workflow guide (`docs/SNS-WORKFLOW.md`), QR readability checker, and CI workflow.
- Global default Nostr relays with optional Japan relay presets and reset controls.

## [1.3.0] - 2026-11-27

### Added
- macOS (`arm64` / `amd64`) standalone builds and multi-OS CI verification.
- Interactive 3D motion graphics onboarding tutorial.
- Passphrase confirmation input across all key and backup creation forms.

### Fixed
- Compact in-image QR minimum size (`96px`), 2-module quiet zone, and contrast floor for smartphone cameras.
- Cross-browser file picker behavior on iOS, iPadOS, and macOS Safari.

## [1.2.2] - 2026-11-27

### Added
- Ephemeral source project verifier, client-side artwork safety guards (perceptual dHash blocklist, real-name/PII author guard), and SEO/AEO page generation.
- Native multi-layer working file verification (`.psd`, `.psb`, `.clip`, `.procreate`, `.kra`, `.ora`, `.sai2`) and Protocol v2 dual-hash proofs.

## [1.2.1] - 2026-11-27

### Changed
- Prepared v1.2.1 standalone release and resolved lint and unit test checks.

## [1.2.0] - 2026-11-26

### Added
- Dedicated `/offline` page, in-image default QR mode in GalleryDeck, and 2-step Google Drive sync reset.
- Dedicated `tags` field in Protocol v3 manifests.

## [1.1.0] - 2026-11-24

### Added
- Protocol v3 (`CHM3\0`) self-contained compact QR envelopes with DEFLATE compression and canonical URL dictionary.
- Creation evidence extensions (`.chmevidence`, `CHM-EVIDENCE1\0`) and Mode A/B/C verification.
- Zero-cost auth-only decentralized Nostr device sync (`CHM-SYNC-v1` over NIP-44 v2 + NIP-59).
- Pluggable Proof Vault storage providers (`IndexedDB`, `.chmvault.json`, and opt-in Personal Google Drive `drive.appdata`).

## [1.0.0] - 2026-11-23

### Added
- Initial production release of Certified Handmade: Ed25519 key management (`/keys`), serverless public-key exchange (`/exchange` via `@yomiplush/chm-exchange`), certificate creation (`/create` Protocol v1 & v2), offline verification (`/verify`), device pairing (`/devices`), 13-language UI, PWA, Portable Standalone Edition, and independent Node.js & Go CLI verifiers.
