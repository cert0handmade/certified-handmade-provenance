# Collect encrypted backups (`.chmsave` v1)

## Save and recover

1. Open **Backup & migrate → Encrypted backup** in a secure context (HTTPS or localhost) with Web Crypto and gzip streams. Once loaded, backup and restore work locally without Drive, an account or a network connection.
2. Enter and confirm a unique, hard-to-guess passphrase (at least 12 characters, not all whitespace). Choose **Export encrypted** and verify that `collection.chmsave` arrived in Downloads. Keep a second copy and store the passphrase separately. **There is no passphrase reset or recovery key.** A plaintext JSON export is a separate, unencrypted operation.
3. Before deleting any source data, try the file in a fresh browser profile. Choose **Encrypted backup file**, enter the exact original passphrase and select **Preview encrypted backup**. Check the counts. **Cancel merge** makes no changes.
4. **Confirm merge** adds only new entries. Duplicates and conflicts never overwrite existing items. The button is disabled if there are no additions. If the collection changed since preview, preview the file again. If validation fails, check the format and available capacity or try another copy. To restore into an empty collection without losing the current one, use a separate profile. There is no destructive replace or automatic sync.

**日本語:** 「暗号化バックアップ」で推測しにくい12文字以上のパスフレーズを2回入力し、「暗号化してエクスポート」を選択します。ファイルとパスフレーズは別々に保管してください。紛失時は復旧できません。復元時はファイルを選び、元のパスフレーズを入力して「復元内容を確認」→「統合を確定」。新規項目のみ追加され、既存の項目は上書きされません。元データを消す前に別のブラウザープロファイルで復元を確認してください。

### What is protected

The file contains the existing Collect export (bookmarks, metadata and proof tokens, not remote image bytes or signing keys). Its size, filesystem timestamps and public format parameters remain visible. It does **not** encrypt local IndexedDB, protect a compromised browser or prevent offline guesses. The app does not persist passphrases or keys; it clears submitted password fields and derives non-extractable, single-purpose keys per operation. JavaScript cannot guarantee memory erasure or control browser password managers. No secrets are required for format detection.

An unsupported version, malformed header or structurally incomplete file is rejected. A wrong passphrase, modified authenticated bytes or a cut-off ciphertext that still fits the framing all produce the same authentication failure: AES-GCM cannot reliably distinguish them. Check spaces and Unicode input, then try a known-good copy. Do not edit the header. The current Collect payload has no `collectionId`; this is a manual merge, not identity-bound vault recovery. Unknown schema fields are not a way to add a vault ID.

## Wire format

| Offset | Bytes | Contents |
| --- | ---: | --- |
| 0 | 8 | ASCII `CHMSAVE1` |
| 8 | 4 | Unsigned big-endian header length `N`, in bytes |
| 12 | `N` | Strict UTF-8 JSON header (1–4096 bytes) |
| `12 + N` | remaining | AES-256-GCM ciphertext followed by its 16-byte tag, at most 64 MiB combined |

Exactly seven fields; this example shows placeholders for the two random values:

```json
{"v":1,"kdf":"PBKDF2-SHA256","iterations":600000,"salt":"<16 random bytes as base64url>","cipher":"AES-256-GCM","iv":"<12 random bytes as base64url>","compression":"gzip"}
```

- Generate a fresh salt and IV with `crypto.getRandomValues` on each export. Both encodings use canonical unpadded base64url. Reject unsupported algorithms, duplicate or extra fields, malformed lengths and iteration counts outside 600,000–2,000,000 (integer) **before** key derivation. Writers use 600,000.
- Derive a 256-bit key with [PBKDF2-HMAC-SHA256](https://developer.mozilla.org/en-US/docs/Web/API/Pbkdf2Params) on UTF-8 passphrase bytes, **without** trimming or Unicode normalization. Encrypt gzip-compressed UTF-8 `exportCollection()` JSON with [AES-GCM](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams). Additional authenticated data is the **exact first `12 + N` bytes**; never reserialize the header.
- Authenticate first, then stream gzip decompression and cancel above **20 MiB**. This uses the existing Collect JSON limit, stricter than the proposed 128 MiB envelope ceiling, also enforced on export. `previewImport(file)` checks UTF-8, canonical schema, URLs, proofs, duplicates and capacity (10,000 items). Only explicit confirmation invokes its transaction, which rejects stale snapshots.

## Interoperability checks

[Fixed vectors](./chmsave-vectors.json) were generated independently with Python `hashlib.pbkdf2_hmac`, `gzip.compress(mtime=0)` and `cryptography` 41.0.7 `AESGCM.encrypt`. Their **public test passwords are not safe to reuse**. Each `saveBase64` is standard base64 of the complete binary file. Decode it, preserve spaces and the decomposed accent in `passphrase`, and compare decrypted UTF-8 bytes with `plaintext`. Vector 0 is an empty collection at 600,000 iterations; vector 1 contains Japanese and emoji at 2,000,000. Both headers use different spacing and field order from the browser writer. Gzip output can vary between implementations; compare plaintext, not regenerated ciphertext.

Run `npm test -- tests/unit/collectSave.test.ts tests/unit/EncryptedBackup.test.tsx` from the repository root. The boundary fixture is a quoted string of `星` repeated `(20 * 1024 * 1024 - 2) / 3` times (exactly 20 MiB, crypto layer only); a separately authenticated gzip stream one byte over the limit must fail. For manual cross-browser testing, save in one engine and preview in another, then reverse direction. A modified tag must fail before a preview is available.
