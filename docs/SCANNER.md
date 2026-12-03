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

- 2 MB manifest files, 500 entries per bundle, 500 queued images.
- 50 MB per image, 512 MB total queue, 32 MP raster cap.
- ZIP: 200 MB archive, 1,000 entries, 50 MB/entry, 250 MB total, traversal
  rejected.
- Watermark search costs roughly 0.3–1.5 s per image in the benchmark corpus
  (device dependent); disable it for a fast hash/QR pass.
- No network access: `/p/` links are only resolved when a matching proof file
  was imported locally.
