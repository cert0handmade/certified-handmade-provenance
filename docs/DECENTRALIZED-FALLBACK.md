# Decentralized Fallback Transport (IPFS/Helia)

Certified Handmade keeps **Nostr as the primary transport**. This document
describes the optional, strictly best-effort secondary transports that keep
verification and device sync usable when Nostr relays are blocked, rate-limited,
or offline:

| Data | Primary | Secondary |
| --- | --- | --- |
| Device sync (CHM-SYNC-v1) | Nostr relays (NIP-59 gift wrap) | — (Nostr only) |
| Public proof (QR issuance) | Nostr relays (kind `30078` / encrypted `/p/`) | Helia local pin + public IPFS gateways |
| Reactions (NIP-25 likes) | Nostr relays (kind `7`) | Helia local pin + public IPFS gateways |

Everything runs in the browser. There is no Worker, API key, or server-side
component, and Nostr event creation/signing/relay logic is unchanged.

> **Waku was removed.** The former Waku Light Push/Filter mirror for
> CHM-SYNC-v1 envelopes started a Waku light node with default bootstrap, which
> made third-party DNS-over-HTTPS requests (`dns.google`) and extra peer
> connections that the relay-consent UI did not disclose. Device sync now uses
> only the Nostr relays the user enabled. No fallback transport contacts a
> discovery service.

## Module layout

```
src/core/decentralized-fallback/
  config.ts       Timeouts, gateway list, record schemas
  ipfsProof.ts    Helia (+ IndexedDB blockstore) lazy load, CID pin/read
  localIndex.ts   Local CID hints (localStorage), never uploaded
  resolve.ts      Nostr-first read-side fallback helpers
  utils.ts        Timeouts, CID parsing, optional `?cid=` URL helper
```

`helia`, `@helia/json`, and `blockstore-idb` are loaded with dynamic
`import()`. The main entry chunk does not include them.

## Write path (dual-write, fire-and-forget)

1. **Certificate issuance** — after the signed PNG and Nostr proof URL exist,
   `pinIssuedProofForFallback()` pins
   `{ schema, proofBase64Url, proofUrl, artworkIdHex, onlineLookup }` to Helia.
   The default budget is **1500 ms**. On timeout or error the QR/certificate is
   already finished and unaffected; if the CID arrives later it is attached to
   the local result metadata (`ipfsCid`) and the local CID index.
2. **Device sync** — encrypted NIP-44/NIP-59 gift wraps are queued to the
   enabled Nostr relays only. There is no secondary sync transport.
3. **Reactions** — `publishArtworkLike()` exposes an optional
   `onSignedEvent` hook; the verify screen pins the signed kind-7 event to
   Helia in parallel with the relay publish.

## Read path (Nostr first, fallback only on failure)

- **`/N/<event-id>` proofs** — `fetchProofFromNostrRelays()` is tried first. If
  every relay fails, the local CID index (`n:<event-id>`) is consulted.
- **`/p/#...` encrypted proofs** — `fetchOnlineProof()` is tried first. On
  failure the local index keyed by the SHA-256 lookup (`l:<lookup>`) or an
  explicit `?cid=` hint is used.
- **Direct CID input** — a bare CID, `ipfs://<cid>`, or
  `https://<gateway>/ipfs/<cid>` can be pasted/scanned on the verify screen.
- **Device sync** — no fallback transport is consulted. If every enabled relay
  is unreachable the sync operation reports that state instead of contacting a
  third party.
- **Reactions** — if the Nostr count is zero, locally pinned reaction records
  are read from Helia, signature-checked, deduplicated, and counted.

IPFS reads try the local IndexedDB blockstore first, then the public gateways
`dweb.link`, `w3s.link`, and `ipfs.io` (per-gateway timeout 4.5 s). CID content
is self-verifying, and every proof is still passed through the normal Ed25519
verification before it is displayed as valid.

## Backward compatibility

- QR payloads are **not changed**. The CID is local metadata and an optional
  `?cid=` hint; existing QR readers and older app versions continue to parse
  the same `/N/`, `/p/`, and Base45 payloads.
- `?cid=` is only appended by callers that explicitly opt in
  (`appendOptionalCidToUrl`). The `/N/` route ignores unknown query parameters,
  and the encrypted `/p/` parser tolerates the hint in the fallback path.
- The CID index is a cache. Clearing it only removes the local fallback hint;
  primary Nostr verification and issuance are unaffected.

## Privacy and limits

- The IPFS record contains the **public signed proof** (or a public signed
  reaction). It never contains owner keys, passphrases, or plaintext vault data.
- Transports are best-effort. Every function resolves to a result object
  (or `null`) and never rejects into the primary flow. Timeouts, blocked
  WebSockets, and missing gateways degrade silently.
- Helia pins live in IndexedDB (`chm-helia-proofs-v1`). Cross-device reads rely
  on public gateways; a CID must be shared (for example via the optional
  `?cid=` hint) because a CID cannot be derived from a Nostr event ID.
