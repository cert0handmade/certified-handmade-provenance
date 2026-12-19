# Capture Protocol v1

Version 1.0（2026-12-15）。CHM Collect の追加導線（ブックマークレット・ユーザースクリプト・将来の拡張/共有シート）から
Web本体へ作品ページURLを渡すための、サイドエフェクトのない受け渡しプロトコル。

## 形式

```
https://<collect-base>/collect#v=1&add=<encodeURIComponent(page URL)>
https://<collect-base>/collect#v=1&add=<encodeURIComponent(page URL)>&image=<encodeURIComponent(image URL)>
```

- `v`: 必須のプロトコルバージョン。v1 は `1` のみ。
- `add`: 必須の作品ページURL。送信側で `encodeURIComponent` により **一度だけ** エンコードする。
- `image`: 任意の公開画像・GIF・動画URL。送信側で `encodeURIComponent` により **一度だけ** エンコードする。画像バイトは含めない。`imageUrl()` の公開URL検証（HTTPS、認証情報・非デフォルトポート・ローカル/プライベートIPの拒否、DeviantArt公開CDNの `token` 例外）を通る必要がある。ページURLと同一の値、非公開AIチャットURLは拒否する。
- 後方互換として `#add=<encoded URL>`（vなし）も v1 として受理する。
- `#` 以降はブラウザがHTTPリクエストに含めない。保存は行わず、Collect の確認画面を開くだけ。
- サポートするセルフホスト先は利用者の設定（ブックマークレット/userscript の BASE URL）。公式ドメインへ自動送信しない。
- v1 には秘密鍵・認証トークン・画像バイト・任意HTML・巨大Proofを含めない。未知のパラメータは拒否する。

## 受信側の手順

1. `/collect` 初期化時に `location.hash` を **メモリ上** で解析する（`parseCaptureHash`）。
2. 捕捉用フラグメントと判定できたら `history.replaceState` で `#` 以降だけを除去する。
   パス・クエリなど他のルーティング状態は変更しない。再読み込みによる再追加を防ぐ。
3. 解析結果が不正ならエラーを表示して終了（保存しない）。
4. 有効なら確認画面に URL・任意の画像URL・保存先ホスト・任意タイトル入力・保存/キャンセルを表示する。
   自動保存・自動fetch・自動遷移はしない。
5. 保存時に URL を再検証し、IndexedDB のトランザクション内で重複キーを確認してから保存する。
   成功・既存登録・失敗を区別して表示する。

`popstate`/`hashchange` でも同じ処理を行い、別タブや同一タブでの移動にも対応する。

## 入力検証（`src/core/collect/url.ts`）

- HTTPS のみ。`javascript:` / `data:` / `file:` / `blob:` / `ftp:` は拒否。
- 認証情報（userinfo）、非デフォルトのポート、制御文字・空白・バックスラッシュを拒否。
- localhost / `*.localhost` / `.local` / `.internal` / `.lan` / `.home.arpa` 等、単一ラベルのホストを拒否。
- IPv4 はループバック・private・link-local・CGNAT・マルチキャスト・予約・ドキュメント等を拒否（特殊表記は URL parser 正規化後に判定）。
- IPv6 は `::` / `::1` / link-local / ULA / multicast / ドキュメント / IPv4-mapped / NAT64 / Teredo 等を拒否。
- クエリとフラグメントは **保持する**（作品識別に必要な場合があるため削除しない）。秘密値が含まれ得る旨は確認画面に表示する。
- 文字列長は UTF-8 で URL 4,096 B、fragment 16,384 B（`#` を含む解析対象）。
- DNS解決は行わないため、公開DNS名が内部IPを指すケースは文字列検証だけでは判定できない（受け入れ時にネットワークアクセスしない設計のため）。

## テストベクトル

[`capture-v1-vectors.json`](./capture-v1-vectors.json) を単体テスト（`tests/unit/collectCapture.test.ts`）が読み込んで検証する。追加・変更時はベクタと実装を同時に更新する。

## 参照実装

- 解析/生成: `src/core/collect/capture.ts`（`parseCaptureHash` / `buildCaptureUrl` / `clearCaptureFragment`）
- 確認画面: `src/pages/CollectPage.tsx`
- ブックマークレット: `connectors/bookmarklet/collect.js`
- Userscript: `connectors/userscripts/chm-collect.user.js`（iOS/Android向けビルドは `scripts/build-userscripts.mjs`）
