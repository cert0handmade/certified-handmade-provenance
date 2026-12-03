# Hydra Shield X — measured watermark robustness

Generated: 2026-12-03T02:11:55.462Z

Fixtures: 3 deterministic 384×384 images (no third-party assets). Transforms: 15. Node v26.14.0 on linux/x64.

## Aggregate recovery

| Variant | Samples | Watermark only | Watermark + perceptual fallback | Mean extract ms | Max extract ms |
| --- | --- | --- | --- | --- | --- |
| standard | 45 | 53.3% (24/45) | 84.4% (38/45) | 358.4 | 1488.5 |
| enhanced | 45 | 60.0% (27/45) | 84.4% (38/45) | 279.9 | 1025.4 |
| enhanced+mask | 45 | 60.0% (27/45) | 84.4% (38/45) | 278.1 | 966.9 |

## Image quality and size (mean over fixtures)

| Variant | PSNR (dB) | SSIM | Blocks used | Embed ms | PNG KiB | JPEG q90 KiB | Heap MiB |
| --- | --- | --- | --- | --- | --- | --- | --- |
| standard | 42.84 | 0.9662 | 2304 | 29 | 218.3 | 46.1 | 33.0 |
| enhanced | 36.23 | 0.8833 | 2304 | 49 | 236.7 | 48.9 | 39.7 |
| enhanced+mask | 37.08 | 0.9061 | 1904 | 61 | 225.3 | 47.8 | 31.6 |

## Per-transform recovery (watermark only / watermark + fallback)

| Transform | Standard | Enhanced | Enhanced + QR mask |
| --- | --- | --- | --- |
| JPEG q90 | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| JPEG q75 | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| JPEG q50 | 0.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| PNG re-encode | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| Resize 75% | 0.0% / 100.0% | 0.0% / 100.0% | 0.0% / 100.0% |
| Resize 150% | 0.0% / 100.0% | 0.0% / 100.0% | 0.0% / 100.0% |
| Crop 85% (offset 13,11) | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| Crop 60% (offset 29,17) | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| Rotate 1° | 0.0% / 33.3% | 0.0% / 33.3% | 0.0% / 33.3% |
| Rotate 5° | 0.0% / 0.0% | 0.0% / 0.0% | 0.0% / 0.0% |
| Screenshot resample 60% | 0.0% / 100.0% | 0.0% / 100.0% | 0.0% / 100.0% |
| Brightness/contrast/saturation | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| Metadata strip (PNG text removed) | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| Repeated JPEG x3 q75 | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| Resize 90% + JPEG q75 + color + crop 5% | 0.0% / 33.3% | 0.0% / 33.3% | 0.0% / 33.3% |

## False positives

Unmarked control images with a false watermark detection: 0/3.

## Limits of these measurements

- WebP conversion is not measured: no deterministic, pure-JS WebP encoder is available offline. PNG re-encode is measured instead.
- Screenshot rasterization is approximated by a 60% downscale + restore-size bilinear resample, not by a real browser screenshot.
- Perceptual recovery assumes the optional dHash/pHash mirrors were published; it does not contact a relay.
- TrustMark (independent ONNX watermark backend) was not evaluated in-browser; see docs/TRUSTMARK-FEASIBILITY.md.

Watermarks are hints, not proof of authorship or copyright. The Ed25519-signed manifest remains the source of truth.

