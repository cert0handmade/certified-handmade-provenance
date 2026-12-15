# CHM Collect Next Generation — P0 監査・P1/P2 実装記録

対象基準: `main` 2fa46d1（v1.21.1、2026-12-15 時点）。設計書「CHM Collect — Next Generation Architecture v1.0」に対する P0〜P2 の記録。外部ストア公開・新規リポジトリ作成・本番デプロイは行っていない（設計書 §0）。

## 1. P0 現状監査（変更前）

| 項目 | 確認結果（実ファイル） |
|---|---|
| ルーティング | `src/App.tsx`: `/collect`（`collectEnabled` フラグ時のみ）、`/verify` ほか既存ルートは不変。ナビは `src/components/Layout.tsx` の Simple/Advanced/フッターに Collect リンクあり。 |
| Collect UI | `src/pages/CollectPage.tsx`（291行）と `src/pages/CollectAction.tsx`（Verify からの保存・Undo）。 |
| コア | `src/core/collect/enabled.ts`（既定有効、`VITE_CHM_COLLECT=0` で無効）、`proof.ts`（`checkProof` 署名検証）、`preview.ts`（Misskey互換ノートの明示クリック時テキストプレビュー）、`format.ts`、`store.ts`。 |
| IndexedDB | `chm-collect-v1` **version 1**、ストアは `bookmarks`（keyPath `id`、index `workKey` unique）と `proofs`。画像・サムネイルはなし。旧 Gallery Deck / Vault / Drive とは分離。 |
| Bookmark 形式 | `{id, addedAt, rooms, url}` または `{id, addedAt, rooms, workKey, proofDigest}`。JSONとCBORで **1 KiB** 上限。URLは **クエリ・フラグメント不可**・768文字。 |
| 交換形式 | `.chmcollect.json` = `{version:1, items}` の厳格canonical JSON。max 4 MiB / 1,000件。インポートはプレビュー→確定トランザクション、重複・競合は既存維持。 |
| 検証 | Proof は `checkProof` でローカル再検証。URL項目は未確認。インポートされた Proof は再検証し、不正なら全体を拒否。 |
| 外部通信 | Collect の保存・一覧・検索・export/import は外部通信なし。唯一の明示操作は Embedプレビュー（Misskey互換の公開APIへ直接POST、テキストのみ）。Service Worker はナビゲーションをネットワーク優先＋オフラインフォールバックに修正済み（ba34044）。 |
| セキュリティ | CSP は `script-src 'self' https://accounts.google.com/gsi/client`、`connect-src 'self' blob: wss: https:`。`_redirects` は SPA fallback。Collect 専用の v3 末尾バイト拒否オプションあり（既定は既存Verify不変）。 |
| 既存テスト | Collect 単体 **39テスト**（6ファイル）合格、`npm run typecheck` 合格（今回の変更前ベースライン）。変更前の全CIは main で成功済み。 |

### 現行との差分（設計書モデル vs 旧実装）

- 旧 Bookmark には `title/creatorLabel/tags/note/source/createdAt/updatedAt/dedupKey/verification` がなく、URLの query/fragment を拒否していた。
- 旧 UI は常時URL入力フォーム＋展示室・Embed・Export/Import のみで、詳細表示・ステータスフィルタ・並び替え・複数件ページングがなかった。
- Capture Protocol（`#v=1&add=`）とブックマークレット/userscript は未実装だった。
- DB は version 1 のみで移行処理がなかった。

## 2. P1: 非破壊DB移行・データモデル・UI（実装済み）

### ストレージ v2（`src/core/collect/store.ts`）

- `chm-collect-v1` を **version 2** へ更新。`onupgradeneeded` で既存 `bookmarks` に index `dedupKey`・`updatedAt` を追加し、旧行（`schemaVersion` なし）を cursor でその場変換：
  - `id/addedAt/rooms/url|workKey+proofDigest` は保持。
  - `schemaVersion:1, tags:[], source: url ? 'manual' : 'verify'`、
    `createdAt/updatedAt = new Date(addedAt*1000).toISOString()`、
    `dedupKey = url ? url : 'chm:'+workKey` を付与。
  - `proofs` ストアと元Proofバイトは変更しない。
- 破壊的ダウングレードは提示しない。旧 version 1 のコードへ戻す場合もデータは残るが、旧コードは新フィールドを無視して動作する（検証は本改訂では未実施）。

### 論理モデル（`src/core/collect/format.ts`）

- `Bookmark = Base & Meta & ({url} | {workKey, proofDigest})`。
  - `Base`: `id`(UUIDv4), `addedAt`(unix秒), `rooms`(最大8・各32文字)
  - `Meta`: `schemaVersion:1`, `title?`(512 UTF-8 B), `creatorLabel?`(256 B・ユーザー入力ラベルであり検証済み本人性ではない), `tags[]`(最大16・各64 B), `note?`(4,096 B), `source: manual|capture|verify|import|share`, `createdAt`/`updatedAt`(ISO UTC), `dedupKey`
  - `url` または `workKey/proofDigest`
  - 保存 Bookmark サイズ上限 **8,192 B**（JSON・CBOR 両方）。URL上限4,096 Bのため旧1 KiBから拡張。
- `verification` は **保存行に持たせず、読み出し時に実際の検証結果から生成**する（`Item.verification`）。Proof 行は `listItems` で毎回 `checkProof` し直し、成功時のみ `verified`（scope: `signature-only`）。URL行は `unavailable`（未確認）。インポートファイルの `verification` フィールドは受け付けない（未知フィールドとして拒否）ため、偽の `verified` を信用しない。

### 交換形式（`.chmcollect.json`）

- 新形式: `{format:'chm-collect', schemaVersion:1, exportedAt:ISO, items:[...]}`。許可フィールドのみ。厳格canonical JSON（重複キー・未知フィールド・非正規順序を拒否）。
- 旧 `{version:1, items}` も引き続き読込可能（URL/Proof参照を保持し、metadataは既定値で補完）。
- 上限: **20 MiB / 10,000件**。インポートはプレビュー（新規・重複・競合）→確定トランザクション。既存データは自動上書きしない。旧データとの競合は既存維持。
- インポートされた Proof は `checkProof` で再検証し、不正なら全体を拒否。`source` は `import` に設定。`dedupKey` の一致を検証。

### UI（`src/pages/CollectPage.tsx`）

- `My Collection / マイコレクション` を主画面にし、`+ 作品を追加` で URL 入力→確認画面→保存。保存先 origin を明示。
- 検索（title/creator/tag/room/URL）、状態フィルタ（すべて/検証済み/未確認）、並び替え（新しい順/古い順/タイトル順）、展示室フィルタ。
- 一覧は 50 件ずつ「さらに表示」（10,000件を一括描画しない）。
- カード: タイトル（未設定ならProofタイトルまたはURL）、作成者ラベル/Proof作者、ホスト、保存日、状態チップ（色だけでなくテキスト+アイコン）、タグ・展示室・メモ、`作品を開く`（noopener noreferrer + no-referrer）、`再検証`。
- 詳細: 検証状態・最終検証日時・検証範囲（署名のみ。画像・本人性・制作方法は未確認）、展示室編集、情報編集（タイトル・作者ラベル・タグ・メモ）、削除確認。
- バックアップ・移行セクション（インポート/エクスポート、平文警告、毎回の同意チェック）。
- 既存の Embedプレビュー（明示クリック時のみ）は維持。

## 3. P2: Capture Protocol v1・ブックマークレット（実装済み）

- 仕様: `docs/collect/capture-v1.md`、テストベクタ: `docs/collect/capture-v1-vectors.json`。
- `src/core/collect/capture.ts`: `parseCaptureHash`（`#v=1&add=` と旧 `#add=`、重複・未知キー・版・サイズ・URL検証）、`buildCaptureUrl`、`clearCaptureFragment`。`#proof=` や `#section` などの既存アンカーは `none` として無視。
- `src/core/collect/url.ts`: HTTPS限定、userinfo/非既定ポート/制御文字/ローカル名/予約IP（IPv4特殊表記・IPv6・mapped・NAT64・Teredo等）を拒否。query/fragment は保持。DNS解決はしない（ネットワークアクセスなし）。
- `CollectPage`: 初期化時と `hashchange` でフラグメントをメモリ解析し、`history.replaceState` で捕捉用フラグメントのみ除去。有効なら確認画面（URL・ホスト・任意タイトル・保存/キャンセル）、不正ならエラー表示。自動保存・自動fetchなし。保存は同一URLの重複をトランザクション内で確認し、既存なら「すでに保存済み」を表示。
- ブックマークレット: `connectors/bookmarklet/collect.js`（`base` 変更可能）。userscript 例: `connectors/userscripts/chm-collect.user.js`（`@grant none`、`@match` 限定、明示クリックのみ、独自storageなし）。OS別手順: `docs/collect/setup.md`。

### 未実装・未検証（意図的）

- **P3 デスクトップ拡張（Chromium/Firefox）**: ソース未作成（今回は P0〜P2 を推奨作業として実施）。
- **P4 iOS Shortcuts 配布リンク・実機検証、Userscripts 実機検証**: 手動手順のみ。Shortcutsリンクは捏造しない。
- **P5 Android Web Share Target**: プライバシー検証が未実施のため manifest に登録していない。SW不在時に共有URLがサーバーへ流れる可能性を排除できないため、フォールバック（手動貼付・Firefox/userscript）を案内。
- **DNS名が内部IPを指すケース**: 文字列検証では判定しない（ネットワークアクセスしない方針のため）。将来の取得機能でも自動プロキシは追加しない。
- **性能測定**（100/1000/10000件の検索p95等）: 未計測（ビルドサイズのみ後述）。
- **実機確認**（Safari/iOS/Android）: 未実施。Playwright Chromium desktop/mobile エミュレーションのみ。

## 4. 費用・プライバシー

- 新規必須費用・有料サービス・アカウント・同期・テレメトリなし。
- Collect の保存・一覧・検索・Capture 受信・export/import は外部通信なし。Embedプレビュー（既存）は明示クリック時のみ配信元へ直接接続し、画像なし・永続化なし。
- 画像・サムネイル・秘密鍵は保存・出力しない。
- 保存先は origin + ブラウザプロファイル + ストレージコンテキストごとに分離。UI に保存先 origin を表示。
