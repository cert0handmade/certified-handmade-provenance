# Certified Handmade Threat Model (`THREAT-MODEL.md`)

> **Verification & Audit Disclosure:** Internal threat modeling, property checks, fuzz/negative tests, Node/Go cross-implementation vectors, and Playwright E2E security checks have been performed on this codebase. **No independent third-party security or cryptographic audit has been conducted** (consistent with the zero-paid-services constraint).

---

## 1. Trust Boundaries

| Asset / Entity | Trust Level | Security Assumption |
| --- | --- | --- |
| **User Browser / Device Memory** | High (Trusted Computing Base) | Protected by same-origin isolation and strict CSP; endpoint/OS malware or malicious extensions compromise active sessions. |
| **IndexedDB (`chm-drm-keystore`)** | Local Origin Only | Holds non-extractable Web Crypto `CryptoKey`s, AES-GCM wrapped secrets, signed proofs (`CHM-VAULT-v1`), and sync logs; vulnerable to browser storage eviction or XSS if CSP is bypassed. |
| **Nostr Relays (`wss://...`)** | **Untrusted** | Can drop, delay, reorder, replay, censor, forge metadata, inject arbitrary JSON/events, or switch to paid access (`payment-required`). |
| **Verifiers / QR Scanners** | **Untrusted Inputs** | QR codes, pasted tokens, `.chmevidence`, `.chmvault.json`, and Nostr events are untrusted inputs parsed with strict canonical CBOR, size caps, and sanitization. |

---

## 2. Threat Matrix & Implemented Mitigations

| Threat | Layer | Mitigation |
| --- | --- | --- |
| **Cross-protocol key reuse (Ed25519 -> secp256k1)** | Layer 2 / 3 | Hard runtime invariant (`assertDistinctFromEd25519Secrets`) forbids Nostr keys from sharing bytes with Owner or Device Ed25519 keys. Independent CSPRNG key generation (`crypto.getRandomValues` / `@noble/curves`). |
| **Malicious / forged Nostr sync event from relay** | Layer 3 | Every incoming `kind 1059` Gift Wrap is verified for Schnorr signature -> decrypted with NIP-44 -> inner `kind 13` rumor sender pubkey matched against NIP-59 seal -> verified against `CHM-SYNC-v1:BIND\\0` / `CHM-SYNC-v1:OP\\0` Ed25519 signatures bound to a trusted Owner. |
| **Replay of old enrollment or un-revoking a compromised device** | Layer 2 / 3 | `CHM-DEVICE-PAIRING-v1` persists `req:<id>` and 256-bit `nonce:<hex>` in IndexedDB; `CHM-SYNC-v1` enforces contiguous hash-chained sequences (`sequence`, `prevOpHash`), causal gap detection, and monotonic `deviceRevocations` immunity against stale registry snapshots. |
| **Withholding or selective dropping by relays** | Layer 3 | Outgoing operations broadcast across multiple enabled relays; missing sequence numbers trigger explicit `hasCausalGap` UI warnings so a relay cannot silently hide an intervening revocation. |
| **Relay leaking revocation or sync traffic to revoked devices** | Layer 3 | `selectActiveSyncRecipients` and `flushOutbox` filter out any `revoked` or `conflict-revoked` device **both at queue time and right before socket publish**. NIP-59 uses single-use ephemeral keys per recipient wrap. |
| **Unauthorized privilege escalation via paired devices** | Layer 2 | v1 enrollment certificates allow only `["device-identity"]`; elevated capabilities are rejected by validators. |
| **Plaintext private key exfiltration** | All | Zero `localStorage` key storage, zero URL `#`/query key embedding, recursive JSON guard blocks `privateKey`, `seed32`, `nsec1`, `ncryptsec1` in exports, peer cards, and logs. Backups use PBKDF2-SHA256 (600,000 iter) + AES-256-GCM or NIP-49 scrypt (`ncryptsec1`). |
| **Accidental traffic / paywall surprise on public relays** | Layer 3 | Sync defaults OFF until user consent; test suite uses loopback `MockNostrRelay` (`expect(externalRequests).toEqual([])` at rest); NIP-11 pre-flight & runtime `payment-required` checks auto-disable paid relays; `1 MiB / 30 days` cap defers Priority >= 2 Vault bundles while keeping Priority 0 revocations unblocked. |
| **Fake or tampered Proof in Vault backup / Public Index (`kind 30078`)** | Layer 3 | Both `importVaultBackupJson` and `parseAndVerifyPublicProofEvent` re-decode canonical CBOR and verify the underlying `CHM1\\0` Ed25519 signature (`verifyAndBuildVaultProofRecord`) before storing or displaying any record. |
| **XSS / Unicode Bidi Spoofing / OOM Image Bombs** | Layer 1 / 4 | Strict CSP (`script-src 'self'`), no `dangerouslySetInnerHTML`, bidi/control-char rejection, pre-flight PNG `IHDR` bounds (`<= 8192 px` input, `<= 32 MP`), and bounded CBOR/JSON message sizes (`<= 64 KiB` sync op, `<= 16 KiB` public event). |
| **DNS Rebinding / Cross-Origin Drift in Self-Hosted Serving** | Layer 4 | `scripts/serve-dist.mjs` binds to `127.0.0.1` by default, validates the `Host` header shape, allows only `GET`/`HEAD` (`405`), resolves realpaths so symlinks cannot escape `dist/`, and refuses ephemeral port fallback. A public bind is only recommended behind a trusted TLS reverse proxy. |
| **Hydra Shield watermark creates a circular hash/sign dependency** | Layer 1 | The 24-byte payload carries only the pre-generated `/p/` key plus magic/version/CRC-32. Embedding happens before `hashCanonicalRaster` / `hashMaskedArtworkRegion`; the payload never includes the hash, signature, proof bytes, or URL. The proof is published with the same key via `publishOnlineProofWithKey`. |
| **Forged Hydra Shield watermark or false-positive payload** | Layer 1 / 4 | A recovered candidate must pass magic + CRC-32 and is then treated only as a `/p/` URL. The fetched proof still requires a valid Nostr event signature, a valid Ed25519 manifest signature, and a matching canonical pixel hash; a forged watermark cannot mint trust. |
| **Watermark survives or leaks beyond intent** | Layer 1 | Watermarking is opt-in and off by default. It is an explicit recovery pointer, not access control: anyone holding the image can recover the key. It is not a copy-prevention or AI-training block, and aggressive recompression/resizing can remove it. |
| **XSS through imported manifest/QR metadata** | Layer 4 | Manifest bundles are parsed with `JSON.parse` only and rendered through React text nodes; no `dangerouslySetInnerHTML`, no HTML/URL execution. `usagePolicy` values are strictly whitelisted, labels are bounded, and XMP export escapes `& < > " '` and strips C0 controls. |
| **Malformed or oversized manifest / signature bypass** | Layer 1 / 4 | Bundles are capped at 2 MiB per file, 8 MiB total and 1,000 entries; hashes must match fixed-length hex; proofs are re-decoded as canonical CBOR and Ed25519-verified against the raster before any claim is shown. A watermark or perceptual hint alone never yields `verified-signature`. |
| **ZIP decompression bomb / path traversal** | Layer 4 | ZIP import rejects absolute paths, `..`, backslashes, NUL, duplicate names, nested archives and ZIP64/local-header inconsistencies; caps the archive at 64 MiB, entries at 1,000, per-entry declared/actual size at 32 MiB, total uncompressed size at 96 MiB and the deflate ratio at 1032:1, all validated before decompression; only image extensions are extracted. Image decoders enforce `<= 50 MiB`, `<= 32 MP` and a preflight PNG IDAT bound. |
| **CSV formula injection in exported results** | Layer 4 | Cells beginning with `= + - @`, tab, or CR are prefixed with an apostrophe, and fields containing quotes/newlines are RFC-4180 quoted. JSON/CSV remain local downloads. |
| **Identifier collision / ambiguous local match** | Layer 1 / 4 | Exact SHA-256, artwork ID, watermark key, and perceptual hints are ranked separately; multiple matching local entries set `match.collision` and add an ambiguity warning instead of silently choosing one creator. |
| **Perceptual false accusation** | Layer 4 | Visual similarity is labelled `probable-visual-match`, never theft. Missing watermarks, invalid proofs, and similar hashes are reported as separate statuses with explicit “not a legal finding” copy. |
| **TrustMark/ONNX model tampering or licence risk** | Layer 1 / 4 | TrustMark is not shipped. Its models are third-party binaries with no clear redistribution licence and exceed free static-host file limits; see `docs/TRUSTMARK-FEASIBILITY.md`. No model is downloaded at runtime. |

---

## 3. Residual Risks & Honest Boundaries

1. **Compromised Endpoint / Malicious Browser Extension:** If an attacker executes code within the page origin or captures the user's passphrase during active unlock, local signing and session decryption can be abused.
2. **Owner Root Key Compromise:** If the Owner Ed25519 root key leaks, the attacker can issue valid revocations, enrollments, and backdated `CHM1` signatures. Revoking the Owner key requires issuing a `CHM-NOTICE1` revocation/rotation and distributing it out-of-band / across peers.
3. **Relay Metadata Timing & Availability:** Even with NIP-59 randomized wrap timestamps (`+/- 48h`) and ephemeral sender keys, relay operators observe the recipient `p`-tag (`nostrPubkeyHex`) and client IP address unless the user routes traffic over Tor/VPN or uses a trusted community/self-hosted relay. Relays may also purge events at any time (mitigated by local-first IndexedDB storage and offline exports).
4. **Scanner Hints Are Not Findings:** A local scanner can only compare hashes, watermarks, and signatures it was given. It cannot see remote copies, cannot prove who copied what, and does not index images. A missing watermark or a visual match is not evidence of theft.
5. **No Formal Proof of Human Authorship or Legal Ownership:** Cryptographic signatures prove key possession and pixel digest equality—never human hand-drawing without AI, real-world legal identity, or copyright registration.
