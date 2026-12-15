# Collect ローカル実装 — 検証記録とリリース判定

対象：`drm-toolkit`（certified-handmade-provenance）v1.21.1、基準コミット `1bb98d8a553ccf03782cea5477674ab04096f13b`（2026-12-15、`origin/main` と一致を確認）。実装ブランチ `feature/local-collect`。設計書 `CHM-ARCH-COLLECT-001` v0.2 §24 の Phase 0（A〜C）と D の設計・互換性検討まで。E（作者目録・Locator・外部同期・Origin Proof）は未実装・無効のまま。

## 1. 実装範囲と設計書との差分

| Phase | 状態 | 内容 |
|---|---|---|
| 0 調査 | 完了 | [boundaries.md](./boundaries.md) に既存 Proof v1/v2/v3・QR・Hydra・Vault・Gallery Deck・CHM-SYNC-v1・publicIndex 停止・フォールバックの送信経路と差分を記録した。 |
| 0 費用 | 計画完了 | [cost.md](./cost.md) に費用台帳、容量予算、合成 framing 計測、Z01〜Z32 試験計画を記録した。実契約・実請求は未確認のまま。 |
| A ローカルDB | 実装済み | `chm-collect-v1` IndexedDB（`bookmarks`・`proofs` の2ストア）。旧 `certified-handmade-gallerydeck` や CHM-SYNC-v1・Drive・Nostr・Resolver には一切接続しない。 |
| B VerifyのCollect | 実装済み | 署名有効かつ画像不一致でない検証結果のみに「コレクションに追加」、保存済み表示、単一Undo、別版警告。 |
| C /collect | 実装済み | 参照一覧、検索、展示室フィルタ・編集（1行1件・各32文字・最大8件）、削除確認、未確認URLの手動追加、平文export（毎回同意必須）と差分preview import（確定前は無変更、トランザクションでまとめて反映）。 |
| D 独立Resolver | 設計のみ | 互換契約案を [boundaries.md](./boundaries.md) §5 に記載。実装・公開なし。 |
| E 目録等 | 未着手 | 設計どおり無効。 |

設計書との差分（意図的な簡略化）：

- 論理型は CBOR の確定形ではなく、厳格なJSON（`.chmcollect.json`、version 1）にした。再エンコード一致で重複キー・未知フィールド・非正規形を拒否する。Bookmark 1 KiB は JSON と CBOR の両方で検査する。
- IndexedDB は MVP に必要な `bookmarks`・`proofs` の2ストアのみ。`refs`・`collections`・`memberships`・`privateNotes`・`locatorCache`・`syncOps`・`tombstones`・`syncState` は未実装。展示室は bookmark 内の `rooms`（最大8件）で表現する。
- 暗号化バックアップ・パスフレーズ管理は未実装。平文exportは警告と毎回の同意を必須にした。
- 外部同期・公開・追跡・作者目録はなし。個人収集は端末内のみ。
- 機能フラグ：本番公開にあたり既定で有効へ変更した。`VITE_CHM_COLLECT=0` を指定したビルドでは `/collect` と Collect ボタンが無効になる。オフでも既存機能は不変、Collectデータは削除しない。
- Collect 専用の再検証で、v3 圧縮 Proof の未使用末尾バイトを拒否するオプションを `inflateRawBounded`／`decodeSignedProofEnvelope` に追加した。既存 Verify の挙動は変更していない（既定オフ）。
- 独立レビューで指摘された2点を修正済み：別タブ編集後の古いUndo／部屋編集による上書き（トランザクション内で既存行と一致を確認し、不一致は拒否）、取り込み時の展示室・Proof改訂の差分を「競合」として表示し、先の内容を維持（黙って上書きしない）。
- Service Worker のページ遷移ハンドリングをネットワーク優先＋オフラインフォールバックの cached shell に変更した。デプロイ直後に古いキャッシュの index.html が返って新ルート `/collect` が Not Found になるのを防ぎ、オフライン時の既存動作はフォールバックで維持する。
- ナビゲーション導線を追加した：Simple/Advancedヘッダー（Simpleは4本目の柱、Advancedはコックピットバー）とフッターに「コレクション / Collect」（`/collect`）へのリンクを配置し、機能フラグ無効時は非表示。i18nは英語・日本語のラベルを追加し、他言語は英語へフォールバックする。
- `/collect` の未確認URLカードに任意の「Embedプレビュー」を追加した（設計書 §13.2・§13.3 に沿った最小実装）。Misskey互換の公開ノートURL（`https://<host>/notes/<id>`）だけを対象に、ユーザーがボタンを押したときだけ配信元の公開API `POST /api/notes/show` へ直接接続し、著者・ハンドル・本文（最大2,000文字）・日時・添付件数をテキスト表示する。**プレビューは初期状態で取得せず、自動OGP取得・全件プリフェッチはしない。画像・添付は読み込まず、取得結果は永続化しない（メモリ内のみ）。** 接続先は押下前に画面に表示し、`credentials: 'omit'`・`referrerPolicy: 'no-referrer'` を使う。内容警告（CW）付きノートは本文を隠し、利用者が「内容を表示」を押すまで表示しない。CSPの `connect-src https:` で外部APIへ到達できるため、CSP・Service Workerの変更は不要で、外部画像やiframeの許可も追加していない。ループバック・プライベートIP・ローカル名・クエリ/フラグメント付きURLはプレビュー対象外。

## 2. 実行環境

- Node v24.23.0、npm 11.21.3、Go 1.27.1（`/usr/local/go/bin/go`）、Linux、4コア。
- CI は既存の [.github/workflows/ci.yml](../../.github/workflows/ci.yml) が型検査・lint・版一致・Vitest・Go・ビルド・Playwright を自動で拾う。ワークフロー自体の変更は不要だった。
- 既知の環境依存：`go` が PATH に無い環境では既存の相互運用テスト3件が `spawnSync go ENOENT` で失敗する。`PATH=/usr/local/go/bin:$PATH` を付けると合格。高負荷時（4コアで複数ワーカー）に一部の画像処理・ブラウザテストがタイムアウトすることがあったため、再実行で確認した。

## 3. 実行結果（2026-12-15 JST、ベースラインから未コミット差分に対して実行）

| 検証 | コマンド | 結果 |
|---|---|---|
| 型検査 | `npm run typecheck` | 合格（exit 0） |
| Lint | `npm run lint` | 合格（exit 0） |
| 版一致 | `npm run check:version` | 合格（全表示 v1.21.1） |
| ビルド | `npm run build` | 合格（exit 0、CollectPage 10.32 kB / gzip 4.23 kB） |
| 全単体・統合 | `PATH=/usr/local/go/bin:$PATH npm test -- --maxWorkers=2` | **88ファイル 488テスト合格**（失敗0） |
| Collect単体 | `npm test -- --maxWorkers=1 collectFormat.test collectProof.test CollectPage.test` | 3ファイル 31テスト合格（format 11 / proof 11 / page 9） |
| Go独立CLI | `cd tools/chm-verify && go test -count=1 ./...` | 合格 |
| Collect A11y E2E | `npm run test:e2e -- collect.spec a11y.spec --workers=2` | **30テスト合格**（desktop/mobile、axe重大・深刻違反0） |
| 中核回帰 E2E | `npm run test:e2e -- app.spec galleryDeck.spec onlineProof.spec decentralizedSync.spec uxGuardrails.spec --workers=2` | **52テスト合格** |
| 残りのE2E | `contact.spec devicePairing.spec evidence.spec exchange.spec googleDrivePortrait.spec googleDriveSync.spec keyOnboarding.spec overhaul.spec portraitHeader.spec scanner.spec tutorial.spec` | 実行結果を §5 に追記 |
| クリーン導入 | 一時ディレクトリで `npm ci --legacy-peer-deps` | 成功（1037パッケージ）。`npm audit --omit=dev` は脆弱性0 |
| 既存ベースライン | 初期の `npm test`（Go未PATH、並列6） | 452合格・1skip・4失敗（Go未検出3、負荷によるtimeout 1）。PATH指定・並列1で4件とも合格を確認 |

## 4. 通信・容量・プライバシー

- Collect 操作（Verifyで保存・Undo・再読み込み・/collectでの追加/編集/削除/export/import）を記録した Playwright テストで、追加のHTTP・WebSocketリクエストは **0件**（サービスワーカーはブロックし、ページの既存アセットのみ許可）。新規 Collect コードは `fetch`・`WebSocket`・外部 import を持たない。
- IndexedDB `chm-collect-v1` のストアは `bookmarks`・`proofs` のみ。保存・exportされるのは元Proofトークン、workKey、proofDigest、展示室名、追加時刻、URL（httpsのみ）で、画像・サムネイル・秘密鍵・認証情報はない。
- Bookmark 1,024 B 上限（JSONとCBORの両方）、Proof 2,048 B 上限、インポート最大4 MiB・1,000件。`https` のみ、認証情報・クエリ・フラグメント・制御文字を拒否。
- 実wire測定はなりすましのない既存Proof framingの合成計測のみ（2,048 B Proof → content 2,768 B → EVENT 3,233 B／先、4先で12,932 B）。Collect 自体の外部送信はないため実送信量は0。

## 5. 追加実行・残余リスク

- 残りの E2E 仕様（`contact`・`devicePairing`・`evidence`・`exchange`・`googleDrivePortrait`・`googleDriveSync`・`keyOnboarding`・`overhaul`・`portraitHeader`・`scanner`・`tutorial`）を desktop/mobile で実行し、**59テスト合格・1失敗（mobile の `devicePairing.spec.ts:70` が並列負荷で90秒タイムアウト、直後の `contextPC.close()` で終了）・6未実行（serial モードのため後続が実行されず）**。
- 上記失敗は単体再実行（`--project=mobile-chromium -g 'multi-device QR pairing' --workers=1`）で **合格**。続けて mobile の `devicePairing.spec.ts` 全7テストを `--workers=1` で実行し **7テスト合格**。desktop は初回実行で全件合格済み。したがって全E2E仕様は実行・合格の実績があるが、CI相当の並列実行ではタイミング依存の不安定さが残る（本変更の機能とは無関係の既存テスト。変更していない）。
- 未実行・不合格を合格として扱わない。CI上の最終結果は GitHub Actions 側で確認すること。
- 費用の実額（ドメイン更新料、Functions起動数、契約条件）は未確認。Z01〜Z32 のうちローカルで実行可能な範囲を、この検証で一部裏付けたに過ぎない。特に Z01・Z04・Z05・Z15・Z21・Z27・Z32 は運営者・公開前の確認が必要。
- 暗号化バックアップは未実装。個人同期・公開・追跡・Resolver は無効。未知形式のインポートは拒否し既存状態を変更しない。
- バージョン管理: `package-lock.json` の dev 依存 `cross-spawn` を 7.0.6 → 7.1.2 に更新（重大脆弱性の解消）。残る moderate 4件は dev 依存の `glob`／`minimatch`（`vite-plugin-pwa` 経由）で、本番軸の `npm audit --omit=dev` は0件。

## 6. 互換性・移行・ロールバック

- 既存の v1/v2/v3 Proof・旧QR・Hydra・Gallery Deck・Vault・CHM-SYNC-v1 は未変更。`decodeSignedProofEnvelope` の新オプションは既定 false で、旧呼び出しの挙動は不変。
- 移行：既存ユーザーに手動操作は不要。新規 IndexedDB は初回利用時に自動作成される。既存データは触らない。
- ロールバック：`VITE_CHM_COLLECT=0` でビルドするか、Collectコミットをrevertすると `/collect` と Collect ボタンが無効になる。Collectデータは端末内に残る。完全撤去する場合は `chm-collect-v1` を IndexedDB から削除する。既存の他ストアには影響しない。
- Collect データの持ち出しは平文 `.chmcollect.json` の export/import のみ（警告と同意付き）。

## 7. 操作手順

1. ローカルで `npm run dev`（または preview）を起動し、`/verify#proof=<元Proof>` を開く。
2. 「コレクションに追加」を押す → 保存済み表示になる。「元に戻す」で直後の保存を取り消せる。
3. 「コレクションを開く」で `/collect` へ。URL追加・展示室編集・検索・展示室フィルタ・削除・平文export・インポートのプレビュー確定ができる。
4. export は「平文での保存に同意する」を毎回チェックしたときだけダウンロードされる。
