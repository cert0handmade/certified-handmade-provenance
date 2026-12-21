# CHM Collect セットアップ（導線別）

基本方針: **Web アプリ（Collect）が保存・管理・確認・検証を担当** し、外部の導線は URL を渡すだけ。
独自コレクションDBを作らず、検証ロジックを複製しない。

## デスクトップ（Chrome / Edge / Firefox / Safari）

### ブックマークレット（推奨・追加費用0）

1. ブックマークを新規作成する。
2. URL 欄に [`connectors/bookmarklet/collect.js`](../../connectors/bookmarklet/collect.js) の1行を貼る。
3. 作品ページを開き、ブックマークをクリックする。
4. 開いた Collect の確認画面で URL とホストを確認し「保存する」を押す。

セルフホスト先を使う場合は脚本内の `https://www.certified-handmade.com` を自分の HTTPS base URL に置き換える。

### 手動追加

`/collect` →「作品を追加」→ URL 入力 →「確認へ」→ 内容確認 →「保存する」。

## iOS / iPadOS

### Shortcuts（標準の推奨導線）

1. ショートカットアプリで「共有シートに表示」を有効にしたショートカットを作る。
2. 共有入力（URL／テキスト）を取得し、HTTPS の作品ページURLであることを確認する。
3. `https://www.certified-handmade.com/collect#v=1&add=` の後ろに URL エンコードした入力を結合する。
4.「URLを開く」で Safari を開く。
5. Safari で確認画面を確認して保存する。

※ Shortcuts の配布リンクは実機で作成・検証していないため提供していない。上記手順の手動作成のみ。
※ Safari とホーム画面 PWA は別のストレージコンテキスト。Safari に保存した内容を PWA に移す場合は
`バックアップ・移行` から平文JSONをエクスポートしてインポートする（暗号化はされない）。
※ Apple Developer Program が必要なネイティブ Safari 拡張の公式配布は対象外。

### Userscripts アプリ（Advanced）

GitHub Release の `chm-collect-ios.user.js` を Userscripts アプリに追加し、Safari の拡張設定で対象サイトのみ「常に許可」する。追加・編集後は拡張のポップアップを一度開かないとスクリプト一覧が更新されない。ボタンが出ない場合は Safari の Web インスペクタで `[CHM Collect] ready ios` を確認する（出ていれば注入済み、出ていなければサイト権限か CSP の問題）。更新は同梱の `chm-collect-ios.meta.js` を参照する。
スクリプトは公開 HTTPS 作品ページに「CHMに追加」と「プレビュー保存」の2つのボタンを表示する。
「プレビュー保存」はページの `og:image` / `twitter:image` / `image_src` / 動画 poster などを読み、画像 URL も確認画面へ渡す（画像バイトは取得しない）。
`@match` は DeviantArt / Pixiv / X / Bluesky / Misskey / Mastodon / ArtStation / Behance / Tumblr / Instagram を含む限定リストになっている。
自分が使うサイトだけに限定したい場合は `@match` を編集する。非公開 AI チャット URL は `@exclude` と実行時チェックで除外される。
セルフホスト先を使う場合はスクリプト冒頭の `BASE` を自分の HTTPS base URL に変更する。
実機での動作確認は未実施。

## Android

- **標準の安全な導線は手動 URL コピー＆ペースト**（Chrome Android は拡張・ユーザースクリプト非対応）。
- **Firefox for Android + Tampermonkey**: GitHub Release の `chm-collect-android.user.js` を登録し、`@match` を限定して使う。iOS 版と同じく「CHMに追加」「プレビュー保存」の2ボタンが表示される。
- **Web Share Target**: 共有URLがサーバーへ流れるリスクを完全に排除できると実測で証明できるまで manifest に登録しない（今回未実装）。

## 保存場所の注意

データは **選択した origin + ブラウザプロファイル + ストレージコンテキスト** ごとに保存される。
`www` の有無、Safari と PWA、通常ウィンドウとプライベートモード、別ブラウザ、別端末は同じ DB にならない。
移行は `/collect` の「エクスポート／インポート」を使う。ブラウザのサイトデータを消去するとコレクションも消える。
