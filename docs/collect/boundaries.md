# Collect Phase 0 — Proof の入出力と信頼境界

対象：`drm-toolkit` v1.21.1（`1bb98d8a553ccf03782cea5477674ab04096f13b`）。統合設計書 v0.2 §24 Phase 0 ②③、§3.2・§11 との差分。以下の行番号はこのコミットのもの。ソースで確認した呼び出しと送信内容を記録した。実サービスへの送信、第三者による保持、別端末での取得、課金、実行時の成功率は確認していない。

**結論：既存検証器の署名・画像照合は再利用できるが、既存の取得関数と保存先をそのまま Collect に接続しない。** 読み取りで再送信する経路、元参照を失う経路、個人用 Drive へ同期される保存先がある。以下は現行の挙動であり、末尾の Resolver 案は未実装。

## 1. 何に署名し、どこで検証するか

- [作成画面](../../src/pages/CreateCertificatePage.tsx#L1011) は制作ファイル由来の証明と安全判定を通し、画像内・外枠 QR では `onlineCompactQr: true`、各モードでオフライン代替を許す（1109–1152）。[署名処理](../../src/core/manifest/signArtwork.ts#L319) は署名済みバイト列から表示用 URL を作る（337–356、595–640、783–815）。オンライン失敗時には Base45 と pending 状態を返せる。[再試行](../../src/pages/CreateCertificatePage.tsx#L1441) は保持した鍵があれば再使用する。発行者の制限を緩めたり、検証結果から制作方法や権利を推定したりしない。
- [入力抽出](../../src/core/manifest/proofUrl.ts#L64) は裸の Base64url、`#proof=`、`?proof=`、旧エスケープ形式、`45:`、`#45:` と接頭辞なし Base45、[携帯用 JSON](../../src/core/manifest/proofBundle.ts#L42) に対応する。`.chproof.json` は元の Proof を取り出し、表示用メタデータではなく署名対象を検証する。フラグメントの抽出自体はホストの信頼判定ではない。クエリはフラグメントと違い、ブラウザで遷移するとサーバーへ渡る。
- [版と上限](../../src/core/manifest/types.ts#L3)、[署名メッセージ](../../src/core/manifest/cborCodec.ts#L429)、[復号](../../src/core/manifest/cborCodec.ts#L516)：Proof は最大 2,048 B。v1/v2 は正規 CBOR `[版, payload, 署名]`、署名接頭辞 `CHM1\0`。v1 に QR マスクはなく、v2 から領域内のマスクを扱う。v3 は `[3, 圧縮フラグ, transport, 署名]`、非圧縮または raw DEFLATE（展開上限 8,192 B）、`CHM3\0` と展開後 payload を検証。交換用の [JSON Proof v2](../../src/core/manifest/proofV2.ts#L190) は [exchange 経由](../../src/core/exchange/proofAdapter.ts#L114) の別形式で、CBOR v2 や短縮 QR の `#2` ではない。
- [verifyProofAndArtwork](../../src/core/verify/verifier.ts#L52) は入力解決後、CBOR、作者鍵の Ed25519、ローカル信頼・鍵通知、マスク警告、画像があれば画素整合性を別々に扱う（84–228）。画像なしは画像一致ではない。署名が有効でも、人間制作、本人性、著作権、適法性は保証しない。

## 2. 公開リレーへ出るもの

| 経路 | 送信・復元と限界 |
|---|---|
| `/p/#1…`、`/p/#2…` | [onlineProof](../../src/core/nostr/onlineProof.ts#L4) は公式 `origin + pathname` のみ、長さ 256 以下、検索文字列・認証情報を拒否。`#1` は正規 Base64url 43 字の 32 B 鍵、`#2` は先頭ゼロ込み 39 桁・2¹²⁸ 未満の 16 B seed。前者は直接、後者は HKDF-SHA256（ゼロ salt 32 B、info `CHM-ONLINE-PROOF-AES-v2`）で AES-256-GCM。AAD は `CHM-ONLINE-PROOF-v{1,2}`。lookup は `SHA256(CHM-ONLINE-LOOKUP-v{1,2}:<鍵またはseedのBase64url>)` の hex。URL 保持者は復号可能で、閲覧者認証ではない。 |
| オンライン発行・取得 | [proofRelay](../../src/core/nostr/proofRelay.ts#L420) は発行ごとに Nostr 鍵を生成。既定 4 リレーへ kind 30078、時刻、公開鍵・ID・署名、`d=lookup`、`t=certified-handmade-online-v1`、Base64url 化した nonce 12 B＋暗号文＋タグ 16 B を送る。画像・URL 鍵そのものはこのイベントに含めない。2 リレーで ACK と読み戻しが必要。作者の Ed25519 鍵を発行鍵から列挙できない。[読取](../../src/core/nostr/proofRelay.ts#L483) は `#d` を照会、各リレー最大 4 候補、同一 ID を除外、AEAD 復号結果が 0 件または異なる平文が複数なら失敗。同じ鍵を知る第三者も暗号化できるため、単独で作者や一意性を証明しない。 |
| 旧 `/N/`・`/n/` | [旧発行分岐](../../src/core/manifest/signArtwork.ts#L347) は `nostrUltraCompactQr` 指定時。[旧リレー処理](../../src/core/nostr/proofRelay.ts#L361) は暗号化せず Proof の Base64url、`d` と `t` を送信し、1 件以上の受理で 64 桁 hex ID の URL を返す。現行作成画面の通常発行とは異なる。[ID 指定取得](../../src/core/nostr/proofRelay.ts#L547) は他のリレーへ同じイベントを自動再送する。しかも再送が本文デコード・サイズ検査と内側署名検証より先。**読み取り専用ではない。** |
| Hydra Shield / X | [24 B](../../src/core/hydra-shield/payload.ts#L10) は `HY`、版、flags、16 B 鍵、CRC32。[画像内 QR 併用](../../src/core/manifest/signArtwork.ts#L554) と [透かし単独](../../src/core/manifest/signArtwork.ts#L748) は埋め込み後の画像を署名し、同じ鍵をオンライン発行に使う。後者は主発行成功後に [dHash・pHash 由来の鍵](../../src/core/hydra-shield/fallback.ts#L30) でも同じ Proof を別々に暗号化・発行（801–804）。画像から再計算可能で秘密ではない。[読取](../../src/core/verify/verifier.ts#L279) は QR が読めないとき透かしから既存 URL を復元、知覚ハッシュ探索は明示許可時のみ。探索先には画像由来の lookup が見える。最初の有効署名を選ぶ処理と画像一致を区別する。 |
| 反応・時刻証明 | [いいね](../../src/pages/VerifyCertificatePage.tsx#L3351) は [kind 7](../../src/core/nostr/proofRelay.ts#L783) の `+`、`chm-like:<作品ID>` 等を公開し、署名イベントを Helia にも渡す。ローカル日次記録は送信成功の証明ではない。別操作の [TSA](../../src/components/TsaTokenPanel.tsx#L80) は [SHA-256 と nonce の RFC 3161 要求](../../src/core/tsa/requestTimestamp.ts#L69) を POST。いずれも Collect 保存に連動させない。 |

**外側イベント検証の差分。** [NIP-01 検証関数](../../src/core/nostr/nip01.ts#L184) は失敗時にも `{valid:false,error}` オブジェクトを返す。[単一取得](../../src/core/nostr/proofRelay.ts#L247)・[lookup 収集](../../src/core/nostr/proofRelay.ts#L335)・[反応取得](../../src/core/nostr/proofRelay.ts#L701) は `.valid` ではなく戻り値自体を条件に使う。したがって外側署名と ID 再計算の成功は保証できない。これは内側の Ed25519 や GCM 検証とは別の問題。既存形式を変えず、検証拒否・再送禁止の回帰試験を別途レビューするまで新 Resolver の信頼根拠にしない。

## 3. フォールバック：書き込みと発見を分ける

1. [作成画面の呼出し](../../src/pages/CreateCertificatePage.tsx#L1168) は署名結果の Proof、URL、作品 ID、作者公開鍵を `pinIssuedProofForFallback` に渡す。[レコード生成](../../src/core/decentralized-fallback/ipfsProof.ts#L499) は schema、版、作成時刻、**平文の Proof を Base64url 化したもの**、作品 ID、公開鍵、該当時はイベント ID・lookup を格納。公式 `ONLINE_PROOF_BASE` で始まる URL は除外し、その他の URL は格納可能。別ホスト追加時に文字列前方一致だけでは鍵を除外できない。
2. [Helia Light](../../src/core/decentralized-fallback/ipfsProof.ts#L96) が IndexedDB `chm-helia-proofs-v1` を開き、[JSON add と任意 pin](../../src/core/decentralized-fallback/ipfsProof.ts#L306) を実行。1,500 ms を過ぎても完了時に [localStorage 索引](../../src/core/decentralized-fallback/localIndex.ts#L144) へ `u:`（公式短縮 URL を除く）、`n:`、`a:`、`l:` → CID を記録し得る。反応は別レコード・別索引。ここで確認できるのはローカル保存処理であり、リモート pin 成功や公開・永続性ではない。
3. CID は [作成結果で表示可能](../../src/pages/CreateCertificatePage.tsx#L3365) だが、`appendOptionalCidToUrl` は `src` 内で定義・再 export のみ。既発行 QR への自動追記、再試行時の新 lookup への再登録、別端末への索引配布は確認できない。新端末では CID 自体と取得可能なブロックの両方が要る。
4. [解決処理](../../src/core/decentralized-fallback/resolve.ts#L48) は `/p/` で `?cid=` を鍵解析より先に採用し、なければ lookup 索引、`/n/` ではイベント ID 索引を使う。[ローカル読取失敗後](../../src/core/decentralized-fallback/ipfsProof.ts#L252) は [既定ゲートウェイ](../../src/core/decentralized-fallback/config.ts#L22) に CID 付き GET（`no-store`、応答上限 64 KiB）。ゲートウェイには CID と接続情報が見える。JSON の形と Proof サイズの検査はあるが、返却ブロックと要求 CID のハッシュ再照合や、元の鍵・イベントに対する暗号学的結合の確認はこの経路にはない。
5. [AT Protocol](../../src/core/decentralized-fallback/atprotoProof.ts#L79) は `at://` または `?at=` から DID・collection・rkey を取り、既定または `pds` 指定の HTTPS PDS へ `getRecord`。応答 JSON の `proofBase64Url` を復元するが、要求 URI への署名付き結合や受信前のサイズ上限は確認できない。`putRecord`（190–226）は Bearer JWT と、平文 Base64url Proof・任意 lookup/作品 ID・時刻等を送る関数だが、`src` 内の呼出しは見つからない。通常発行時に PDS へも送信するとは扱わない。WebRTC の `createP2pSyncSession` も定義だけで、Collect 用の配信経路ではない。

### 同じ参照でも入口で挙動が違う

- [Verify の貼り付け](../../src/pages/VerifyCertificatePage.tsx#L413) と [コア](../../src/core/verify/verifier.ts#L52) は `/p/` 取得の例外全般（競合も含む）で代替処理に進む。平文が返ると元参照と切り離して検証する。貼り付けでは `?cid=` が厳密パーサーに拒否されても代替側が拾い得る。一方、[ルート起動](../../src/pages/VerifyCertificatePage.tsx#L492) は公式ベース＋hash に組み直し query を落とす。[入力診断](../../src/core/verify/proofInputGuidance.ts#L30) は `#` のない HTTP(S) URL を事前に拒否する。ヘルパーの対応形式すべてを UI で使えるわけではない。
- [旧 ID ルート](../../src/pages/VerifyCertificatePage.tsx#L507) は一次成功時に検証するが、失敗時の `catch` は CID ヒントまたは索引から得たバイト列を返すだけで、その後に検証呼出しがない。[Gallery 側](../../src/pages/GalleryDeck/galleryDeckHelpers.ts#L488) は取得失敗時の代替も検証に渡し、結果に Proof バイト列があれば `proofToken` としてカタログに戻す（497–513）。キャッシュの存在は署名成功を意味しない。ルート別の互換試験が必要。

## 4. 個人用データ、認証、キャッシュ

| 境界 | 書き込み・送信の実態 | Collect への含意 |
|---|---|---|
| Proof Vault | [作成時](../../src/pages/CreateCertificatePage.tsx#L1256) に [署名を再検証](../../src/core/vault/vaultStore.ts#L23) し Proof 全体の SHA-256 を ID にして Base64url 本文・作者情報・権利・詳細スナップショット等を IndexedDB に保存（125–150）。ローカルレコード自体は暗号文ではない。バッチ保存は呼出し側が検証を担う（[バックアップ復元](../../src/core/vault/vaultBackup.ts#L298) 等）。 | 画像ハッシュ・作品 ID・Proof ダイジェストは別。未確認の参照を Vault の検証済みレコードとして書かない。 |
| Vault の Drive 同期 | [プロバイダ](../../src/core/google/googleDriveProvider.ts#L160) → [同期エンジン](../../src/core/vault/driveSyncEngine.ts#L662) は全件から既存 ID と削除印を除き、`syncSelected` によらず最大 100 件ずつ暗号化。受信時は復号後に署名と ID を再検証。プロフィール、ポリシー、設定、ID・端末、manifest も別レコード。鍵復旧用暗号化バックアップは別操作。[鍵保護](../../src/core/vault/vaultCrypto.ts#L159) は PBKDF2、用途別 HKDF、[AES-256-GCM](../../src/core/vault/vaultCrypto.ts#L529)。外側の役割・ID・epoch・contentHash 等は秘匿されない。 | ローカルのみという約束を Vault の選択フラグだけで実現できない。 |
| Gallery Deck | [作成時の自動保存](../../src/pages/CreateCertificatePage.tsx#L1282) → [IndexedDB](../../src/services/galleryStorage/autoSyncSignedArtwork.ts#L68) に署名済み PNG、サムネイル、`blobRef`、`proofToken`、`proofUrl` 等。[可搬アーカイブ](../../src/services/galleryStorage/catalogMerge.ts#L195) は `assets` も持てる。[接続・同意下](../../src/pages/GalleryDeck/index.tsx#L199) で [統合カタログ](../../src/services/galleryStorage/index.ts#L44) を各保存先に書く。[通常 Drive JSON](../../src/services/galleryStorage/googleDriveAdapter.ts#L23) はサムネイルと blob 参照を除くが、Proof 本文や復号可能な URL まで除く処理はない。アプリ側で暗号化せず `upsertJsonFile` へ渡す（89–109）。 | 既存個人用機能は維持。サニタイズ済みでも丸ごと転用不可。URL の fragment は JSON に入れれば送信される。 |
| Gallery 暗号化アーカイブ | [別操作](../../src/pages/GalleryDeck/index.tsx#L585) では画像・サムネイル・メタデータ・カスタムリレー設定を [PBKDF2 / AES-GCM のチャンク](../../src/services/galleryCrypto/cryptoEngine.ts#L290) にし、索引付き `.gdvault` を [バイナリ送信](../../src/services/galleryStorage/googleDriveAdapter.ts#L116)。 | 暗号化しても画像保有に変わりはない。Collect に持ち込まない。 |
| `CHM-SYNC-v1` | [送信時](../../src/core/sync/syncProtocol.ts#L550) は認証・失効等の操作と binding に限定し、Vault 等を拒否。[受信時](../../src/core/sync/syncProtocol.ts#L635) も旧 Vault・profile・trustedArtists を無視。[同期](../../src/core/sync/syncEngine.ts#L682) は [NIP-44 / NIP-59](../../src/core/nostr/nip59.ts#L84) で宛先ごとに包み outbox に保存、同意・有効化を確認して送信。外側 `p` タグの宛先公開鍵、時刻・サイズは見える。[旧設定・キュー移行](../../src/core/sync/syncStore.ts#L177) は best effort。[旧 Vault 送信 API](../../src/core/sync/syncEngine.ts#L1337) は送信 0。 | ペアリングは閲覧許可ではない。同期鍵・経路・権限を流用せず、個人同期は既定 OFF。 |
| 公開 Proof Index | [停止定数と builder](../../src/core/vault/publicIndex.ts#L11) は `true` 固定・例外。歴史イベントの検索は残り、タグで照会し作者指紋はローカル絞り込み（139–178）。[Vault 画面](../../src/pages/VaultPage.tsx#L187) は検証済み結果をローカル保存する。 | 停止は新規 Index 発行に限る。オンライン QR や反応の送信まで停止したわけではない。作者目録として復活させない。 |
| 検証履歴・SW | [履歴](../../src/core/verify/verificationLog.ts#L1) は localStorage に最大 50 件の判定・作品名・作者・指紋・入力ラベル（ファイル名の場合あり）。[SW](../../src/sw.ts#L53) は precache と同一 origin の `/assets/` を扱うほか、共有対象の画像を Cache Storage に書く（129–146）。[Verify](../../src/pages/VerifyCertificatePage.tsx#L820) は読取時に削除。消費前の中断時まで即時消去を保証しない。 | 既存アプリ全体を画像非保有とは呼ばない。Collect は共有キャッシュ、履歴、外部画像を自動取り込みしない。 |

## 5. 独立 Resolver の互換契約案（§11、未実装）

1. **通信しない `parse`**：起動ホストと `ProofReference` を分ける。既存 `parseOnlineProofUrl` の厳密条件と生成既定値は保持し、fragment デコードのみ純粋関数化。既知の URL、ローカル QR 画像・文字列、携帯用 JSON から inline／online-v1／online-v2／legacy-nostr／CID／AT URI に分類。未知ホストは候補表示後、利用者の操作で fragment のみ解析。任意 URL へ遷移せず、`cid`・`at`・`pds` で宛先や期待参照を上書きしない。自己ホスト生成は設定済み origin・パス・サブパスだけ。標準カメラは停止したドメインを自動迂回しないため、文字列コピーまたは独立 UI・CLI への画像入力を案内する。
2. **副作用を限定する `resolve`**：入力時点の期待参照と候補の取得元を保持し、端末内の Proof を優先。`allowNetwork` なしでは接続ゼロ。許可時のみ設定済み読取アダプターを使い、中止・受信量・試行回数・費用上限を適用。再送、公開、外部 pin、課金先への切替なし。取得不能なら未解決の参照だけ残し、無限再試行しない。
3. **結合と `verify` を分離**：一次・代替ともイベントの `.valid`、期待 ID／kind／lookup、該当時は元鍵での AEAD、既知の Proof ダイジェストを照合。CID は受信ブロックから再計算し、AT URI は応答の帰属を検証する。CID 一致だけで元 QR との結合にはならない。競合・不一致は拒否。結合を証明できない旧平文は、別の正しい署名があっても「候補」止まり。新規代替は同じ暗号文を優先。検証器には解決済みバイト列を渡し、署名・画像・信頼・鍵状態を別表示する。
4. **保存・移行**：別 DB に許可した参照項目のみを保存。確認済み Proof はバイト列の SHA-256 で重複排除し、Bookmark に本体を埋め込まない。未解決参照を作品 ID だけで統合しない。リンクの鍵・seed を公開ログや同期へ出さず、画像、サムネイル、assets、署名秘密鍵、認証情報は取り込まない。既存データは移動・削除せず、新経路をフラグで切れば元の画面へ戻せる構成とする。

**公開前の確認（計画、未実行）**：Web・CLI 共通の旧版ベクトルで v1/v2/v3、Base45、両短縮形式、Hydra、両大小文字のイベント ID、携帯用 JSON を照合する。管理下のモックで T21/T41（公式 DNS 遮断と独立静的ホスト）、T22（未知ホスト・不正入力・無許可時に通信なし）、T23（別の有効 Proof、外側署名不正、競合、CID 不一致で成功しない）、T24（全経路失敗後の保持・再試行上限）、T40/T42（無効化・発行制限維持）を実施。旧 ID の読取で書込 0、認証 outbox・Drive・画像キャッシュへの流入 0 を計測する。結合・費用・同意が未確認の経路は公開しない。
