# 100% Offline-First Operation (`OFFLINE-MODE.md`)

Certified Handmade guarantees full core functionality with **zero internet connection**—including if every Nostr relay on earth goes offline or becomes paid.

---

## 1. Offline Parity Matrix

| Capability | Offline Web/PWA | Portable Standalone (`127.0.0.1:43777`) | Independent CLIs (`tools/`) | Online Relays Needed? |
| --- | --- | --- | --- | --- |
| Generate Author Ed25519 Key (`/keys`) | Yes | Yes | N/A | **No** |
| Export/Verify/Restore `.chkey.json` | Yes | Yes | N/A | **No** |
| Sign Artwork PNG + QR (`v1` & `v2`) (`/create`) | Yes | Yes | N/A | **No** |
| Generate `.chmevidence` + Stream Local WIP Hashes | Yes | Yes | N/A | **No** |
| Verify Proof, PNG Pixels & `.chmevidence` (`Mode A/B/C`) | Yes | Yes | Yes (`chm-verify`, `chm-verify.mjs`) | **No** |
| Local Proof Vault Search, Manage & Export (`/vault`) | Yes | Yes | N/A | **No** |
| Offline Key Exchange & Pairing (`/exchange`, `/devices`) | Yes | Yes | N/A | **No** |
| Issue & Verify `CHM-NOTICE1` Revocation / Rotation | Yes | Yes | Yes | **No** |
| Transfer Vault Backups via USB / AirDrop / File | Yes | Yes | N/A | **No** |
| Incremental Multi-Device Relay Sync (`/devices`) | Deferred cleanly | Deferred cleanly | N/A | Optional (`wss://`) |
| Optional Public Proof Search (`kind 30078`) (`/vault`) | Unavailable when offline | Unavailable when offline | N/A | Optional (`wss://`) |

---

## 2. Offline Fallback Workflow

1. Every artwork signed in `/create` automatically records into local IndexedDB `proofVault` with zero network I/O.
2. Users can inspect, search, filter, delete, and export **all proofs** at any time on `/vault` as `.chmvault.json` or encrypted `.chmvault.enc.json` (AES-256-GCM + PBKDF2-SHA256).
3. Paired devices and revocations export offline via `.chdevreg.json` / `.chdevreg.cbor` and `#pair-req=` / `#pair-cert=` QR codes on `/devices`.
4. Outbox envelopes queued while offline remain safely persisted in IndexedDB `syncOutbox` and flush automatically by priority once connectivity returns.

---

## 3. Verifying a Standalone Release Download

Every `v*` tag publishes four portable executables plus independent verifiers, and every asset is listed in `SHA256SUMS.txt`.

```bash
# Linux / macOS
sha256sum -c SHA256SUMS.txt        # shasum -a 256 -c on macOS

# Windows (PowerShell)
Get-Content SHA256SUMS.txt | ForEach-Object {
  if ($_ -match '^([0-9a-f]{64})\s+\*?(.+)$') {
    $file = $Matches[2].Trim()
    if ((Get-FileHash -Algorithm SHA256 $file).Hash.ToLower() -ne $Matches[1]) { throw "mismatch: $file" }
  }
}
```

The release workflow only publishes after it has executed the embedded app on Ubuntu, Windows and macOS: the loopback server must serve the SPA shell with its security headers, reject path traversal and DNS-rebinding `Host` headers, and the native `chm-verify` binary must accept the pinned v1/v3 protocol vectors while rejecting a tampered proof with exit code `1`.

Verify a proof without the app, a browser, or a network connection:

```bash
./chm-verify-linux-amd64 --proof '<proof-url-or-token>' --artwork signed.png --json
./chm-verify-linux-amd64 --proof '<proof-url-or-token>' --json   # proof only (integrityStatus: not-checked)
node chm-verify.mjs --proof '<proof-url-or-token>' --json
```

| Platform | Portable binary | Archive |
| --- | --- | --- |
| Linux x86_64 | `certified-handmade-linux-amd64` | `certified-handmade-standalone-<version>-linux-amd64.tar.gz` |
| Windows x86_64 | `certified-handmade-windows-amd64.exe` | `certified-handmade-standalone-<version>-windows-amd64.zip` |
| macOS Apple Silicon | `certified-handmade-darwin-arm64` | `certified-handmade-standalone-<version>-darwin-arm64.tar.gz` |
| macOS Intel | `certified-handmade-darwin-amd64` | `certified-handmade-standalone-<version>-darwin-amd64.tar.gz` |
