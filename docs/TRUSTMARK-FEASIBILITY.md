# Adobe TrustMark — feasibility assessment (Layer B)

Status: **not integrated**. This is a documented blocker, not a simulated feature.

Assessed on 2026-12-03 against `github.com/adobe/trustmark` (`main`).

## What upstream provides

- **Code license:** MIT (repository `LICENSE`, "Copyright 2023 Adobe").
- **Browser support:** `js/` is a **decoder-only** example. The README states:
  "The TrustMark JavaScript implementation only decodes watermarked images."
- **Encoders:** Python (PyTorch), Rust (ONNX Runtime), C++ (ONNX runner). There is
  no maintained browser encoder.
- **Payload:** 100 bits with BCH error correction; variants Q/P/B/C.

## Model assets

Models are not in the repository. They are downloaded at first use from
`https://cai-watermark.adobe.net/watermarking/trustmark-models/`.

Measured with HTTP `HEAD` on 2026-12-03:

| File | Bytes | MiB |
| --- | ---: | ---: |
| `encoder_Q.onnx` | 17,312,208 | 16.5 |
| `decoder_Q.onnx` | 47,401,222 | 45.2 |
| `encoder_P.onnx` | 17,312,208 | 16.5 |
| `decoder_P.onnx` | 47,400,467 | 45.2 |

The repository does not ship a separate model-weights licence. Because the
weights are not in the MIT-licensed source tree, we cannot assume MIT covers
redistribution. Bundling them would be a licence risk.

## Zero-cost hosting constraints

- Cloudflare Pages limits a single asset to **25 MiB**
  (<https://developers.cloudflare.com/pages/platform/limits/>). The Q/P decoders
  are 45.2 MiB and cannot be hosted there as a single file.
- ONNX Runtime Web adds a WASM runtime payload (typically tens of MiB unpacked)
  and requires bundling/version pinning.
- Free static hosts commonly cap total deployment size and bandwidth. Shipping
  both encoder and decoder is not viable under the project's zero-cost rule.

## Why encoding was not implemented

Even if the 16.5 MiB encoder were self-hosted:

1. No upstream browser encoder exists to validate against.
2. CPU inference in WASM for a 256×256+ model would take seconds per image on
   mobile, and memory pressure on iPadOS Safari is a real failure mode.
3. The model's ONNX input/output contract, preprocessing, and BCH packing would
   have to be reverse-engineered and maintained without upstream support.
4. Shipping it would add ~65 MiB of model assets to a static site and still
   require users to trust an unpinned third-party binary.

Implementing this would be an incomplete/experimental integration, which the
project explicitly forbids.

## What would make it feasible

- An upstream MIT/Apache-licensed browser encoder with published model hashes.
- A quantized decoder small enough for free static hosting (or a documented
  local-install path), plus SHA-256 pinning and offline asset support.
- A measured quality/robustness win over Hydra Shield's DCT-QIM on the project's
  benchmark corpus, with acceptable mobile latency.

Until then, Hydra Shield's local DCT-QIM remains the only supported invisible
watermark. TrustMark can still be used *outside* this app with Adobe's own CLI;
that is a separate tool, not a Certified Handmade feature.

## Sources

- <https://github.com/adobe/trustmark> (README, `LICENSE`, `js/README.md`, `rust/README.md`)
- <https://cai-watermark.adobe.net/watermarking/trustmark-models/> (model sizes above)
- <https://developers.cloudflare.com/pages/platform/limits/>
