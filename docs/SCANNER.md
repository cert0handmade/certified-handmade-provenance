# Hydra Scanner — local batch verification

`/scanner` (web) and `npm run scan` (CLI) reuse the same verification modules as
`/verify`. Nothing is uploaded, indexed, or fetched remotely.

## Statuses

| Status | Meaning |
| --- | --- |
| `verified-signature` | An attached proof passed Ed25519 verification. Pixel integrity is shown separately. |
| `exact-match` | SHA-256 matches a locally imported manifest/reference hash. |
| `probable-visual-match` | dHash + pHash are within the configured Hamming threshold. Never theft. |
| `watermark-detected` | A Hydra Shield lookup hint was recovered; no proof was available offline. |
| `manifest-unavailable` | A marker was found, but its proof could not be resolved from local files. |
| `signature-invalid` | The attached proof failed cryptographic verification. |
| `inconclusive` | No marker, no match. |
| `error` | The file could not be decoded under the safety limits. |

## Imports

- Manifest bundles: `{ "format": "...", "entries": [ ... ] }` with `proof`,
  `sha256Hex`, `dHashHex`, `pHashHex`, and/or `artworkIdHex`.
- Portable `.chproof.json` proof bundles.
- Reference images are represented by their SHA-256/dHash/pHash; the scanner
  never stores the image itself.

## Limits

All limits live in `src/core/scanner/resourceBudget.ts` and are enforced before
allocation on every path (page, worker, CLI):

- Manifests: 2 MiB per file, 20 files, 8 MiB total, 1,000 entries.
- Batch: 500 queued images, 128 MiB compressed in total.
- Images: 50 MiB per file, 32 MP raster cap (128 MiB RGBA8).
- ZIP: 64 MiB archive, 1,000 entries (files and directories), 32 MiB/entry,
  96 MiB decompressed total, max 1032:1 deflate ratio, nested archives,
  duplicate names, ZIP64 inconsistencies and traversal rejected.
- PNG: bounded chunk table (4,096) and 1 MiB of ancillary text; the IDAT stream
  is preflight-inflated against the exact IHDR-derived size so a small file can
  never inflate into an arbitrarily large frame.
- One image is decoded at a time with a 90 s inactivity watchdog; cancelling or
  disposing the scanner always settles the pending promise.
- Watermark search costs roughly 0.3–1.5 s per image in the benchmark corpus
  (device dependent); disable it for a fast hash/QR pass.
- No network access: `/p/` links are only resolved when a matching proof file
  was imported locally.
