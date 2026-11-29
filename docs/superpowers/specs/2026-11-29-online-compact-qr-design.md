# Online compact QR

New artwork QR exports require online publishing. Existing self-contained and Nostr QR links remain verifiable; do not change the signed proof envelope, author keys, or device pairing. Do not add a server, paid dependency, or account.

## Approaches

- Self-contained QR: offline, but rejected for new exports because dense payloads reduce camera readability.
- Plaintext Nostr reference: short, but leaks proof contents to relays.
- Encrypted Nostr reference (selected): scan a short HTTPS URL; only a holder of its fragment can decrypt. It is public to anyone who has the QR, not access control.

Use `/p/#<versioned-base64url-key>` on the canonical production domain. Derive a domain-separated relay lookup from the random key; never publish the key. Seal only the existing signed proof with AES-GCM and a random 96-bit nonce. Readers authenticate ciphertext then verify signatures normally. Publish to multiple existing free relays and require both acknowledgement and read-back of the same authenticated event from at least two distinct relays before exporting an artwork QR. The fragment is not sent in HTTP requests but can be retained in browser history or shared by the user. On failure, keep the draft; do not silently fall back to offline issuance. A missing proof, corrupt returned data, and an invalid author signature must not be conflated. Relay retention is not guaranteed. Preserve independent downloadable proof files where already supported. Use crisp QR modules, a four-module quiet zone, and honest in-app guidance; actual minimum scan size requires physical-device testing.
