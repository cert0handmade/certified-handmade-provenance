# Hydra Shield — Invisible Proof-Lookup Recovery (`HYDRA-SHIELD.md`)

**Status:** Experimental; Hydra is an explicit QR-less issuance mode, and verification auto-detects it when no QR is readable.
**Scope:** A separate QR-less issuance mode (Protocol `v2`/`v3`) with an encrypted online `/p/#...` proof. Legacy combined in-image + Hydra API calls remain readable.
**Protocol impact:** None. No new manifest field, proof format, relay kind, database, or certificate network.

---

## 1. Why Hydra Shield Exists

A signed PNG can lose its visible QR code through cropping, social-media re-encoding, or a
deliberate metadata strip. The Ed25519 proof itself may still be online, but a verifier no
longer knows which `/p/#...` lookup to fetch.

Hydra Shield embeds the **minimum sufficient information to reconstruct the existing online
proof lookup** into the artwork pixels: the same random 16-byte key that already appears in
the `/p/#2<39-digit-decimal-key>` URL fragment. Recovery yields that URL; the normal
verification pipeline then does the real cryptographic work.

Hydra Shield is **not** a new certificate system. It is a recovery pointer for the existing one.

The user-facing issuance flow treats it as a **third choice next to outer-frame QR and in-image QR**:

```text
QR outside  |  QR inside  |  Hydra Shield (no QR)
```

Hydra-only mode burns no QR at all, so there is no QR/watermark interaction to reason about.

---

## 2. Existing Pipeline That Hydra Shield Reuses

| Step | Existing module | Behavior |
| --- | --- | --- |
| Seal proof | `src/core/nostr/onlineProof.ts` | Generates a 16-byte key, encrypts the signed proof with AES-256-GCM, and produces `https://www.certified-handmade.com/p/#2<39 digits>`. |
| Lookup derivation | `onlineProofLookup(key)` | `SHA-256("CHM-ONLINE-LOOKUP-v2:" + base64url(key))` (legacy `v1` for 32-byte keys). |
| Publish | `src/core/nostr/proofRelay.ts` | Publishes the AES-GCM envelope as a NIP-01 `kind 30078` event with the lookup in the `d` tag. |
| Resolve | `fetchOnlineProof(input)` | Parses the fragment key, derives the lookup, fetches the event from relays, verifies the Nostr event signature, and decrypts the proof. |
| Verify | `src/core/verify/verifier.ts` | Decodes the CBOR envelope, verifies the Ed25519 signature, recomputes the canonical RGBA8 SHA-256, and compares it with the signed manifest. |

Hydra Shield adds **no new endpoint, relay, database, or proof envelope**:

```text
watermark key  ==  /p/#2... fragment key  ==  AES-GCM proof key
lookup         ==  SHA-256(domain + base64url(key))  ==  Nostr `d` tag
```

The only new code is the pixel payload codec and the recovery call that rebuilds the
existing `/p/#...` URL.

---

## 3. Payload Format (24 bytes / 192 bits)

| Offset | Bytes | Field | Value |
| --- | --- | --- | --- |
| 0 | 2 | Magic | `0x48 0x59` (`"HY"`) |
| 2 | 1 | Payload version | `1` |
| 3 | 1 | Flags | `0` = 16-byte key (reserved for future versions) |
| 4 | 16 | Recovery key | Random 128-bit key, identical to the `/p/` fragment key |
| 20 | 4 | CRC-32 | Big-endian CRC-32 over bytes `0..19` |

Deliberately absent:

- the canonical artwork SHA-256,
- the Ed25519 signature,
- the proof CBOR bytes,
- the final `/p/` URL or Nostr event ID.

These values depend on the watermarked pixels or on the proof itself; embedding them would
create a circular dependency. The key is generated **before** hashing and is not derived from
any signed value.

The magic + CRC-32 pair (48 bits of validation) keeps random-image false positives
negligible. A recovered candidate is never trusted on the watermark alone: it is only a URL
that must still pass the normal Nostr and Ed25519 verification.

---

## 4. Embedding and Recovery

### 4.1 Embedding (before hashing)

1. Generate a random 16-byte key with `crypto.getRandomValues`.
2. Encode the 24-byte payload.
3. Embed one payload bit per non-transparent 8×8 luma block:
   - Luma `Y = 0.299R + 0.587G + 0.114B`.
   - 8×8 DCT-II.
   - QIM on the difference of a mid-frequency coefficient pair `(3,2)`, `(4,1)`, or `(4,2)`.
   - **Standard** (default, original format): step `32`, one designated pair per slot.
     Measured at **≈42.8–43.2 dB PSNR / 0.966–0.968 SSIM** across benchmark runs (the random key changes pixel rounding slightly).
   - **Enhanced** (opt-in): step `40`, the same bit repeated in all three pairs, up to five
     re-embed passes. Measured at **≈36.2–36.4 dB PSNR / 0.883–0.890 SSIM**. It trades roughly 6 dB of
     PSNR for markedly better recovery after strong JPEG compression (see §7).
   - Hydra-only mode has no `qrMask`: the whole artwork is watermarked and the full raster is
     hashed. Legacy combined in-image + Hydra calls skip every block touching the `qrMask`,
     so the QR overlay is drawn over untouched artwork.
4. Write the modified luma back to RGB (alpha untouched).
5. Only then compute the canonical SHA-256 and build/sign the manifest.

### 4.2 Slot mapping and crop tolerance

Blocks map to payload bits with the translation-tolerant linear map:

```text
slot = (blockX + 16 * blockY) mod 192
```

A crop or translation shifts every slot by the same constant. The decoder aggregates soft
votes by slot, then tries all 192 cyclic rotations. A `16 × 12` block region (128 × 96 px)
contains every payload bit at least once; larger artwork receives many redundant votes per
bit. Non-multiple-of-8 crops are handled by searching the eight pixel alignments on each axis.

The decoder tries both QIM steps (`32`, `40`) and both voting modes (designated pair, and
all-three-pair aggregation). It never needs to know which strength produced an image.

**Measured layer interference:** excluding a 16%-area QR mask region (`enhanced+mask` in the
benchmark) left recovery identical to Enhanced alone (60.0% watermark-only, 84.4% with the
perceptual fallback) while improving PSNR slightly because fewer blocks are modified. This is
one coverage point, not a promise that larger masks are free: the mask removes blocks and
therefore votes, and extreme masks can still starve recovery.

After a magic match, if the payload CRC-32 fails, the decoder retries with at most two
single-bit flips among the eight weakest soft votes. CRC-32 plus the 16-bit magic keep the
false-positive probability negligible while recovering marginal images that a hard bit
decision would lose. Repaired results report slightly lower confidence.

### 4.3 SNS-resilient perceptual mirrors

A pixel watermark is fragile to a screenshot, uniform resize, or strong JPEG
recompression. Hydra-only issuance therefore also publishes **two extra copies
of the same signed proof** under keys derived from the image's 64-bit dHash and
pHash:

```text
key = SHA-256("CHM-HYDRA-PERCEPTUAL-v1:" + 16-hex-char hash)[0..15]
lookup = SHA-256("CHM-ONLINE-LOOKUP-v2:" + base64url(key))
```

The dHash/pHash of this artwork are stable under ordinary SNS downscaling and
JPEG quality ~75–85 in testing. The verifier tries, in order:

1. the exact pixel-watermark key,
2. the dHash-derived mirror,
3. the pHash-derived mirror.

The first candidate whose proof passes the Ed25519 signature check is used. The
derived keys are public by design (anyone with the image can compute them), so
they add no new trust: the proof must still carry a valid signature. A resized
or recompressed image will normally show `Mismatched` for the canonical pixel
hash while still recovering the proof URL; that is the correct, honest result.

### 4.4 Recovery

```text
signed PNG / re-encoded image
        │
        ▼
extractHydraShield(raster)         ← 8×8 DCT QIM decoder, magic + CRC-32
        │ 16-byte key
        ▼
buildOnlineProofUrlFromKey(key)    ← existing /p/#2<39 digits> URL
        │
        ▼
verifyProofAndArtwork(url, raster) ← existing Nostr fetch + Ed25519 + SHA-256 pipeline
```

The verifier does not special-case the proof format. It simply receives the reconstructed
URL through the same `proofInput` path used by a QR code.

---

## 5. Trust Boundaries and Circular-Hashing Prevention

The critical ordering is:

```text
random key ──► watermark pixels ──► canonical SHA-256 ──► signed manifest
     │                                                        │
     └──────────────► /p/ URL / AES-GCM proof ◄────────────────┘
```

- **No circular hash/sign dependency.** The watermark is embedded before
  `hashCanonicalRaster` / `hashMaskedArtworkRegion`. The signed hash therefore describes the
  published pixels. The payload never contains the hash, signature, proof bytes, or URL.
- **No circular URL dependency.** The key is random and available before hashing. The
  `/p/` URL is derived from that key, not from the proof hash. The proof is published with
  the same key via `publishOnlineProofWithKey`.
- **Existing trust boundary preserved.** The watermark has no authority. A forged watermark
  can only point at a different lookup; the fetched proof still has to carry a valid Ed25519
  signature whose canonical hash matches the image.
- **QR-mask boundary preserved.** In-image QR issuance already excludes `qrMask` from the
  canonical hash. Hydra Shield embeds across the artwork before the QR overlay; pixels inside
  the mask are excluded from the hash exactly as before, and pixels outside remain covered.
- **No secrets added to the proof.** The proof payload and manifest schema are unchanged.

---

## 6. API

```ts
import {
  embedHydraShield,
  extractHydraShield,
  recoverHydraShieldProofUrl,
  isHydraShieldEnabled,
  setHydraShieldEnabled,
} from './src/core/hydra-shield';

// Issuance: the QR-less third mode.
await createHydraShieldArtworkPng({
  artworkRaster,
  authorKey,
  license,
  authorName,
  artworkTitle,
});

// Legacy combined API (in-image QR + watermark) is still accepted, but the UI
// now keeps the three modes mutually exclusive.
await createInImageSignedArtworkPng({
  artworkRaster,
  authorKey,
  license,
  onlineCompactQr: true,
  hydraShield: true,
  qrOptions,
});

// Verification fallback:
await verifyImageWithEmbeddedQr({
  fileOrBytes: pngBytes,
  hydraShield: isHydraShieldEnabled(),
});
```

The Hydra-only result also exposes `hydraFallbacksPublished`, the number of
perceptual-hash mirrors that were accepted by relays.

There is no verification toggle or preference to manage: `/verify` first tries a
QR code, and only when none is found does it automatically try the pixel
watermark and then the dHash/pHash mirrors. Create and GalleryDeck expose Hydra
as a third issuance mode.

---

## 7. Honest Limits

| Limit | Detail |
| --- | --- |
| **Separate QR-less mode** | Hydra Shield is its own issuance choice, not a QR variant. It burns no QR, so there is no visible QR fallback if the watermark is lost. Outer-frame Protocol `v1` remains a separate mode. |
| **Online `/p/` only** | Offline Base45, `/N/<event-id>`, and portable `.chproof.json` proofs have no decryption key in the URL to embed. `/N/` event IDs also depend on the proof hash, which would be circular. |
| **Recompression & resizing** | Standard mode survives lossless PNG, mild noise, and JPEG q75 in the benchmark; enhanced mode additionally survives JPEG q50. The dHash/pHash mirrors cover uniform SNS resizing, screenshots, and combined edits. Arbitrary rotation, heavy crops, overlays, or strong colour edits can still defeat all candidates. Measured numbers: `docs/benchmarks/watermark-benchmark.md`. |
| **Enhanced format** | Enhanced embedding is **not readable by pre-2026 verifiers**, because it uses QIM step 40 and three-pair voting. Standard embedding remains byte-compatible with the original decoder. Enhanced is optional and off by default. |
| **Geometry** | Needs at least one opaque 8×8 block per payload bit and enough `16 × 12` block coverage. Very small, extremely narrow, or mostly transparent images are rejected with a capacity error. Legacy combined calls skip the QR mask, which removes redundant votes; very large masks can make recovery unreliable. |
| **Anyone with the image can recover the key** | The watermark is a recovery pointer, not access control. The encrypted `/p/` transport hides proof bytes from casual relay scanners; it does not hide them from someone who possesses the artwork. |
| **Not DRM** | Hydra Shield does not prevent copying, AI training, or redistribution. It helps an honest verifier find the signed proof after the QR is gone. |
| **CPU** | Recovery inverts DCT blocks and may try 64 grid alignments. It runs in the image worker when available and only when the user opts in. |

---

## 8. Tests

- `tests/unit/hydraShield.test.ts`
  - payload layout, key length, every single-bit corruption rejected,
  - PSNR > 40 dB and alpha preservation,
  - deterministic embedding, PNG round-trip, noise, non-grid-aligned crop,
  - capacity rejection and URL reconstruction.
- `bench/watermark.bench.test.ts` (run `npm run bench:watermark`)
  - 3 procedural fixtures × 15 transforms, standard vs enhanced,
  - PSNR/SSIM, recovery rate, timing, size, and false positives on unmarked images.
- `tests/unit/scanner.test.ts`
  - QR-less watermark recovery through a locally imported proof and key hint.
- `tests/integration/hydraShieldFlow.test.ts`
  - issue a QR-less Hydra certificate, confirm no QR is present, and verify the full-raster hash,
  - resize the certificate by 70% and recover the proof through the dHash/pHash mirror,
  - sign in-image with Hydra Shield, verify the canonical hash covers watermarked pixels,
  - recover the exact URL key from the published raster,
  - destroy the visible QR and verify through the watermark,
  - confirm automatic recovery without any verification toggle,
  - reject unsupported signing modes.

---

## 9. Backward Compatibility

- Default is **off** for the API, the preference store, and the UI.
- Existing certificates, manifests, proof bytes, `/p/` URLs, `/N/` URLs, and Base45
  fragments are unchanged.
- A Hydra Shield certificate is an ordinary Protocol `v2`/`v3` certificate; older verifiers
  can still read its QR and ignore the invisible payload.
- Existing verification never attempts watermark decoding unless the caller passes
  `hydraShield: true`.
