# Privacy & Data Minimization (`PRIVACY.md`)

---

## 1. Zero-Telemetry, Zero-Upload Guarantee

1. **No Artwork Uploads:** Source illustrations, WIP sketches, `.psd`/`.kra`/`.clip` project files, timelapses, thumbnails, and raw pixels **never** leave the user's device—not to `certified-handmade.com`, not to Cloudflare, and not to any Nostr relay.
2. **Zero Behavioral Tracking:** No cookies for analytics, no Google Analytics, no telemetry endpoints, no error-reporting SaaS, and no third-party font/CDN runtime dependencies. (The consent banner in-app records only local functional storage opt-in.)
3. **Zero Network Connections at Rest:** Before explicit user consent to enable Decentralized Sync in `/devices`, **zero external HTTP, fetch, or WebSocket requests** are opened on any route (`/`, `/create`, `/verify`, `/keys`, `/exchange`, `/devices`, `/vault`, `/docs`). Verified continuously in Playwright E2E tests (`expect(externalRequests).toEqual([])`).

---

### `/collect` local gallery and optional Collector

- IndexedDB holds unencrypted URLs, notes, labels, rooms, proof bytes and local capture receipts. The optional Chrome extension queues pending URLs and delivery information locally until acknowledgement. The canonical gallery receives pending captures in the browser; no collection upload, analytics, GalleryDeck vault sync or Drive integration is performed. Same-origin scripts are part of the trust boundary. Uninstalling the extension loses its pending queue; clearing site data loses the gallery.
- No external image/media requests by default. Granting a host permission applies to **all** its gallery images, GIFs and directly playable video files, including newly added ones, until revoked or the page unmounts. GIF and video media are not fetched until the user clicks/taps the play placeholder in the lightbox; static images load lazily after host consent. Direct HTTPS requests omit the referrer, not your IP, URL or necessarily cookies. Hosts may redirect and DNS may change. Browser caching can outlive permission. Revocation stops further display; it cannot retract prior requests. No proxy, app-managed remote media cache or hotlink bypass. The shared SPA CSP allows HTTPS images (`img-src`) and media (`media-src`) across routes; the consent gate is application code, not a network sandbox.
- The optional **Allow all thumbnails** toggle in `/collect` grants the same temporary, session-only host permissions to every image host currently shown and to additional thumbnail hosts encountered while it remains on. It is off on every page load. Turning it off, removing a host, or choosing **Stop all images** stops further gallery image requests for the affected hosts.
- Optional **Fetch image preview** contacts only the artwork page or public Misskey / Mastodon / Bluesky APIs after an explicit click. Credentials are omitted and no referrer is sent; only a media URL (plus minimal public metadata for provider resolution) is retained, never image or video bytes. Chrome Collector's **Save page preview** reads only a page's playable video source, `og:image` / `twitter:image` / `image_src` metadata or a video `poster` under `activeTab` and queues the resulting URL locally. Sites may deny cross-origin fetching; no proxy or restriction bypass is used.
- After a gallery image host is allowed, the gallery may fetch the image bytes to run the existing local CHM verifier for an embedded QR code or Hydra Shield. Only a valid CHM proof with a matching artwork hash is marked verified; arbitrary QR codes are not. Online proof URLs may use the existing Nostr / IPFS proof lookup; perceptual-hash mirror discovery is disabled. Verification results are stored locally with the bookmark and are not included in exports/backups. CORS-blocked images remain unverified.
- Known private AI chat URLs (for example ChatGPT `/c/...`, Claude `/chat/...`, Gemini `/app/...`, Grok `/chat/...`, DeepSeek `/a/chat/...`, Copilot `/chats/...`, Poe `/chat/...`) are excluded from image preview fetching in both the gallery and the Collector popup. The gallery does not send a request for these URLs, and public share paths are not treated as private chats. No login, access-control or privacy bypass is implemented.
- The Chrome Collector can be pointed at an official or self-hosted gallery origin in its popup. No host permissions are requested. The relay is injected into the configured `/collect` tab only when the user opens the extension popup there under `activeTab`; queue pulls and acknowledgements are accepted only from the configured origin. Gallery records remain per-origin in IndexedDB and are not automatically shared across origins; pending extension queue entries are shared and will be delivered to the configured gallery.
- Exported JSON is plaintext. `.chmsave` encrypts only the exported file, not the live database or any prior plaintext exports. Neither export contains remote pixels, extension delivery information or signing keys. See [recovery](collect/chmsave.md).

## 2. Sync & Vault Metadata Minimization

| Data Location | What Is Stored / Sent | What Is Explicitly Excluded |
| --- | --- | --- |
| **Local `CHM-VAULT-v1` (`proofVault` store)** | Compact primary `CHM1` CBOR proof (`~300–500 B`), `artworkId`, `authorFingerprint`, title/author/license strings, `imageSha256Hex`, opt-in flags (`~1 KiB` total/record). | Artwork pixels, thumbnails, local filesystem paths, WIP binaries, private keys. |
| **Local GalleryDeck & Encrypted Vaults (`certified-handmade-gallerydeck`, `certified-handmade-encrypted-vaults`)** | Local artwork catalog, local image blobs, and zero-knowledge `.gdvault` encrypted archives stored strictly in browser IndexedDB (or user-selected local folder via File System Access API). | Unsolicited cloud uploads, telemetry, plaintext passphrases. |
| **Private Device Sync (`kind 1059` NIP-59)** | NIP-44 ciphertext inside ephemeral single-use Gift Wrap (`p`-tag = recipient `nostrPubkeyHex`, `created_at` randomized up to `+/- 48h`), containing CBOR device ops and user-selected Vault proofs only. | Artwork pixels, unselected Vault items, private keys, plaintext social profile scraping. |
| **Opt-In Public Proof Index (`kind 30078`) & Artwork Likes (`kind 7`)** | Published **only** on explicit per-action user trigger. Public Proof Index contains `CHM-PUBLIC-PROOF-v1` JSON + tags. Daily like rate-limiting computes a client-side daily salted SHA-256 hash using Cloudflare's same-origin `/cdn-cgi/trace` IP (raw IP is never stored or published). | Raw IP addresses, private keys, device lists, device IDs, WIP hashes, artwork images. |
| **Optional Google Drive (`drive.appdata`) & Discord Webhook** | Client-side AES-256-GCM encrypted vault files inside hidden `appDataFolder` with RAM-only OAuth tokens; or user-configured Discord Webhook certificate summary embeds. | Original artworks, unencrypted private keys, visible Drive files, third-party analytics. |

---

## 3. Content Security Policy & Browser Privacy

- **Strict CSP (`public/_headers`, `index.html`, `scripts/serve-dist.mjs`):**
  - Blocks inline scripts (`script-src 'self'`), objects (`object-src 'none'`), and framing (`frame-ancestors 'none'`).
  - `connect-src 'self'` on Web Edition (or `wss://` strictly when user enables Decentralized Sync) guarantees pages cannot silently phone home.
- **Fragment-Only Proofs (`#proof=...`):** Embedded verification URLs store payloads after `#`, preventing HTTP servers or proxies from receiving proof bytes during URL sharing.
- **No Unsolicited Webhooks / Link Previews:** `/verify` and `/vault` display creator profile links as sanitized plain text/`rel="noopener noreferrer"` links (`http:`/`https:` only, rejecting `javascript:`, `data:`, credentials, and Unicode bidi overrides) and never prefetch linked URLs.
- **Test Isolation Hygiene:** Automated unit, integration, and Playwright E2E tests exclusively target an in-process loopback `MockNostrRelay` (`ws://127.0.0.1` / `wss://127.0.0.1`) and **never** touch public relays.
