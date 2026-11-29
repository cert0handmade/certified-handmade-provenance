# Online compact QR Implementation Plan

> **For agentic workers:** Use executing-plans in this session; no external agents.

**Goal:** Emit only short online QR links for new artwork and retain old verification.

**Architecture:** Versioned secret in the URL fragment, domain-separated Nostr lookup, AES-GCM envelope around unchanged signed proof. Existing relay transports and verifier remain the compatibility boundary.

**Tech Stack:** TypeScript, Web Crypto, Nostr, React Router, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-29-online-compact-qr-design.md`

## Global Constraints

No new accounts, servers, paid infrastructure, or dependencies. No artwork or private signing keys transmitted. No silent offline fallback. Require two distinct free relays to acknowledge publication and return the same authenticated event through the lookup used by readers. Do not break existing proofs.

## Review Focus

- Tampered or unrelated relay responses cannot produce a verified proof.
- Invalid or missing fragments do not perform network requests.
- Outage or one acknowledgement prevents QR export, while keeping the draft.
- Legacy images and links still verify without the new publication path.
- New QR works through a stock-camera HTTPS URL; report physical test limits.

### 1. Encrypted relay transport

- [ ] Add red tests in `tests/unit/onlineProof.test.ts`: round trip, incorrect key, malformed link, only one acknowledgement, missing proof, and invalid reply on one relay with a valid reply on another.
- [ ] Implement `publishOnlineProof(proof: Uint8Array): Promise<string>` and `fetchOnlineProof(input: string): Promise<Uint8Array>` in `src/core/nostr/proofRelay.ts`; isolate fragment/envelope operations in `src/core/nostr/onlineProof.ts`. Use 32-byte random key, 12-byte random nonce, versioned AAD and SHA-256 lookup with separate context, existing signed relay events and bounded response sizes. Do not republish on read.
- [ ] Run the targeted unit tests.

### 2. Signing and verification

- [ ] Add integration coverage for online export, online outage, short-link resolution and legacy verification. Mock relay traffic; do not use public relays in CI.
- [ ] Add explicit publication option in `src/core/manifest/signArtwork.ts`, and enforce it for user artwork QR issuance in `src/pages/CreateCertificatePage.tsx` and `src/pages/GalleryDeck/galleryDeckHelpers.ts`; keep old library APIs working for legacy vectors. Prevent duplicate publication when frame layout is converging. Use the actual compact URL length when estimating placement.
- [ ] Route `/p/` in `src/App.tsx`, resolve compact links and QR inputs in `src/pages/VerifyCertificatePage.tsx` and `src/core/verify/verifier.ts`, and support the GalleryDeck verification flow. Keep fetch failures distinct from invalid signatures; no key in logs or HTTP requests. Update copy in the issuing UI.
- [ ] Run focused browser and integration tests, then typecheck, lint, build, unit/integration, both Go suites and Playwright. Review diff and proof compatibility.

### 3. Release

- [ ] Commit the verified changes and push the normal fast-forward to GitHub `main`.
- [ ] Confirm Cloudflare Pages deployed the exact revision, production serves `/p/`, and report hosted CI and real-device verification status separately.
