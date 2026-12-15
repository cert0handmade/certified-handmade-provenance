# CHM Collect Next Generation — 検証記録（P0〜P2）

対象: `drm-toolkit` v1.21.1、基準 `main` 2fa46d1。ブランチ `feature/collect-nextgen`（ローカルコミットのみ、**push・デプロイ・ストア公開は未実施**）。
環境: Node v24.23.0 / npm 11.21.3 / Go 1.27.1（`/usr/local/go/bin`）/ Linux 4コア / Chromium（Playwright）。

## 実行結果

| 検証 | コマンド | 結果 |
|---|---|---|
| 型検査 | `npm run typecheck` | 合格 |
| Lint | `npm run lint` | 合格 |
| 版一致 | `npm run check:version` | 合格（v1.21.1） |
| ビルド | `npm run build` | 合格（CollectPage 27.02 kB / gzip 8.89 kB — 初回目標 30 KiB gzip 以内） |
| Collect 単体 | `npm test -- --maxWorkers=1 collect` | **6ファイル 103テスト合格**（format 8 / proof 11 / preview 4 / enabled 2 / capture+URL 61 / page 17） |
| 全単体・統合 | `PATH=/usr/local/go/bin:$PATH npm test -- --maxWorkers=2` | **91ファイル 560テスト合格**（109秒） |
| Collect + A11y E2E | `npm run test:e2e -- collect.spec a11y.spec --workers=1` | **42テスト合格**（desktop/mobile Chromium、axe重大・深刻違反なし） |
| Go 独立CLI | `cd tools/chm-verify && go test -count=1 ./...` | 合格（既存） |

### 変更前ベースライン（2fa46d1）

- `npm run typecheck` 合格。
- Collect 単体: 6ファイル 39テスト合格（変更前のテスト構成）。
- （前段の検証記録 `verification.md` に当時の全スイート・CI結果を記載）

## 受け入れ試験（設計書 §15 C01〜C15）との対応

| ID | 結果 | 根拠 |
|---|---|---|
| C01 手動/fragment追加 | 合格（ローカル） | 単体・E2E で同じ確認画面・検証・保存処理を通ることを確認（`My Collection` の Add work と `#v=1&add=`）。 |
| C02 キャンセル/再読込 | 合格 | E2E: キャンセル後にレコード0、リロード後も0、フラグメントは `history.replaceState` で除去済み。 |
| C03 二重クリック/複数タブ | 一部検証 | 同一URL再追加で既存通知・レコード1件（単体・E2E）。保存トランザクション内で重複確認。多タブ同時の新規追加は未負荷検証。 |
| C04 不正URL/巨大入力/XSS | 合格（静的・E2E） | 61件のURL/fragmentベクタ、不正スキーム・userinfo・private IP・巨大fragment・制御文字を拒否。表示はReactエスケープ・DOM APIのみ。CPU/メモリのfuzzは未実施。 |
| C05 旧DB移行 | 合格（URL行） | E2E: version 1 DBに旧形式2件を投入→v2起動→2件維持、`rooms`保持、metadata補完、version 2を確認。Proof行の移行は同じ変換ロジックだが実DB E2Eは未実施。 |
| C06 JSON往復/不正JSON | 合格 | 新形式ラウンドトリップ、旧 `{version:1, items}` 読込、未知フィールド・重複キー・版違い・偽 `verification` を拒否。インポートされた Proof は `checkProof` で再検証。 |
| C07 容量不足・DBブロック | 合格（一部） | E2E: `proofs` 書き込み失敗でトランザクション全体ロールバック、成功表示なし。`open.onblocked` はエラー表示実装（UI E2Eは未実施）。 |
| C08 ネットワーク監査 | 合格 | E2E: 保存・Undo・追加・編集・export/import の間にHTTP/WSリクエスト0件（`context.route` で外部遮断）。Capture受信は通信なし。Embedプレビューは明示クリック時のみ既存のMisskey APIテスト。 |
| C09 認証回帰 | 合格（ローカル） | Proof単体（v1/v2/v3・改ざん・末尾バイト）、Go CLI、既存 E2E 一部。全E2E回帰は CI または別途実行。 |
| C10 モバイル実機 | **未検証** | Playwright mobile emulation のみ。Safari/iOS/Android 実機未確認（ストレージコンテキスト分離の実測も未実施）。 |
| C11 Share Target障害 | 対象外・無効 | Share Target は manifest に未登録。 |
| C12 拡張権限 | 未実施 | P3 拡張は未作成（ローカルビルドも未実施）。 |
| C13 A11y | 一部合格 | axe（Collect含む主要ルート、desktop/mobile）重大・深刻0、キーボード操作はボタン/リンクはネイティブ要素。読み上げ実機（VoiceOver/TalkBack）は未確認。 |
| C14 低速・大量データ | 未計測 | 50件ページング実装。100/1000/10000件のp95測定は未実施。Collect chunk gzip 8.89 kB は計測済み。 |
| C15 費用 | 合格（設計） | 新規必須費用・有料サービスなし。実請求・契約確認は対象外。 |

## 仕様からの逸脱・注意

- **検証状態の永続化**: 設計書は `verification` をレコードに含める例だが、本実装は Proof 読み出しごとに `checkProof` で再確認し、メモリ上の `Item.verification` として生成する。保存行には持たないため、インポートされた過去の `verified` 表示を信用する経路がない（新形式ファイルの `verification` フィールドは未知フィールドとして拒否）。
- **暗号化バックアップ/個別上書き/全置換**: 今回も平文エクスポート（警告と毎回同意）のみ。競合は既存維持、個別上書き・全置換は未実装。
- **P3〜P5**: デスクトップ拡張ソース・iOS Shortcutsリンク・Share Targetは未実装。ブックマークレットと Userscript サンプルのみ提供。
- **制限値**: URL 4,096 B / fragment 16,384 B / title 512 B / note 4,096 B / tag 16個×64 B / rooms 8×32文字 / Bookmark 8 KiB / file 20 MiB・10,000件（設計書の「初期上限案」に基づく提案値。実データ計測による確定は未実施）。
- **URL検証**: DNS解決をしないため、公開DNS名が内部IPを指すケースは判定外。Embedプレビューは既存のまま明示クリック時のみで、`parseNoteUrl` は別検証（localhost/IP/ローカル名を拒否）を使う。

## ロールバック

- コード: `feature/collect-nextgen` のコミットを revert するか、`VITE_CHM_COLLECT=0` で Collect UI を無効化してビルドする。
- データ: DB は version 2 のまま非破壊で残せるが、旧コードの URL 検証はクエリ・フラグメント付きURLを拒否するため、**旧コードへ戻すとそのような v2 行の読み込みが失敗する可能性がある**。戻す前に全件をバックアップし、必要なら旧コード用の `{version:1, items}` への変換手順を用意する。自動ダウングレードは行わない。Collect 機能は `VITE_CHM_COLLECT=0` で無効化でき、ストレージ領域 `chm-collect-v1` と既存データは残る。
