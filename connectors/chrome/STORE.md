# Chrome Web Store submission notes

This file is for the Chrome Web Store listing and review. It is not loaded by the extension.

## Single purpose

CHM Collector saves links to artwork pages (and optional preview media URLs) from the page the user is viewing into the user's local Certified Handmade `/collect` gallery. It reads only the current page after the user opens the popup, stores the links locally, and does not upload or track data.

## Permissions

| Permission | Why it is needed |
| --- | --- |
| `activeTab` | Grants temporary access to the current tab only after the user clicks the extension action. Used to inject the temporary overlay, read page-preview metadata, and inject the gallery relay on the configured `/collect` tab. No host permissions are declared. |
| `scripting` | Injects the overlay, page-preview reader, and gallery relay into the active tab under `activeTab`. No background or site-wide script injection. |
| `storage` | Stores the local pending queue and the chosen gallery origin in `chrome.storage.local`. No analytics or remote storage. |

No `host_permissions`, `optional_host_permissions`, or static `content_scripts` are declared. The extension does not request site-wide access.

## Data usage and privacy practices

- Stores only page URLs, optional image/video URLs, a local queue, and the gallery origin in `chrome.storage.local`; no analytics, telemetry, remote code, or external requests.
- Reads page metadata only after explicit user action on the current tab.
- The green switch toggles the overlay on the current page only through `activeTab`; it does not request site-wide access or register a content script.
- DeviantArt public CDN image URLs with their signed `token` query parameter are accepted only for known Wixmp CDN hosts, image paths, and tokens bound to that path.
- Private AI chat URLs are excluded from preview capture and queueing.
- Gallery sync happens only when the user opens the popup on the configured `/collect` tab; the relay is injected via `activeTab` and validates the configured origin and `/collect` path.
- Privacy policy: https://www.certified-handmade.com/privacypolicy
- No remote code; all scripts are bundled in the extension package.

## Localization

- `_locales` provides 14 Chrome locales: `en`, `ja`, `zh_CN`, `zh_TW`, `ko`, `ru`, `uk`, `es`, `fr`, `de`, `pt_BR`, `pt_PT`, `it`, `ar`.
- Manifest name/description/action title and all popup and overlay strings use `chrome.i18n.getMessage`.
- Store listing short descriptions are the `extensionDescription` values in `_locales/<locale>/messages.json`.

## Localized short descriptions

| Locale | Short description |
| --- | --- |
| `en` | Collect artwork links in your local Certified Handmade gallery. |
| `ja` | ローカルの Certified Handmade ギャラリーに作品リンクを収集します。 |
| `zh_CN` | 将作品链接收集到本地的 Certified Handmade 画廊。 |
| `zh_TW` | 將作品連結收集到本機的 Certified Handmade 畫廊。 |
| `ko` | 로컬 Certified Handmade 갤러리에 작품 링크를 수집합니다. |
| `ru` | Собирайте ссылки на работы в локальную галерею Certified Handmade. |
| `uk` | Збирайте посилання на роботи до локальної галереї Certified Handmade. |
| `es` | Recopila enlaces de obras en tu galería local de Certified Handmade. |
| `fr` | Collectez des liens d'œuvres dans votre galerie locale Certified Handmade. |
| `de` | Sammle Kunstwerk-Links in deiner lokalen Certified-Handmade-Galerie. |
| `pt_BR` | Colete links de obras na sua galeria local do Certified Handmade. |
| `pt_PT` | Colete links de obras na sua galeria local do Certified Handmade. |
| `it` | Raccogli i link delle opere nella tua galleria locale di Certified Handmade. |
| `ar` | اجمع روابط الأعمال في معرض Certified Handmade المحلي. |

## Store listing copy (English)

**Short description:** Collect artwork links in your local Certified Handmade gallery.

**Long description:**

CHM Collector is an optional companion extension for Certified Handmade's local `/collect` gallery. It saves links to artwork pages you are viewing so you can review and keep them in your own browser.

What it does
• Adds a green switch to the popup that shows bookmark buttons on images on the current page. The switch works only on the current page and does not request site-wide access.
• Saves a page's preview image or playable video URL when the page exposes safe public metadata.
• Keeps pending links in a local queue and imports them into your configured gallery when you open the extension on the gallery's `/collect` tab.
• Lets you choose the official Certified Handmade gallery or a self-hosted gallery origin.

Privacy and permissions
• No host permissions, optional host permissions, content scripts, or context menus: the extension only accesses the current tab after you explicitly click its action.
• No analytics, telemetry, remote code, or image uploads.
• Links and queue state stay in your browser until you import them into the gallery.
• Private AI chat URLs are excluded from preview capture and queueing.

The extension is designed for the optional Collect feature at https://www.certified-handmade.com/collect. An account is not required. It does not fetch images or call a backend.

## Store listing copy (Japanese)

**Short description:** ローカルの Certified Handmade ギャラリーに作品リンクを収集します。

**Long description:**

CHM Collector は、Certified Handmade のローカル `/collect` ギャラリー向けの任意のコンパニオン拡張機能です。閲覧中の作品ページのリンクを保存し、自分のブラウザーで確認・管理できます。

主な機能
• ポップアップの緑のスイッチで、現在のページの画像にブックマークボタンを表示します。スイッチは現在のページだけで動作し、サイト全体へのアクセス許可は要求しません。
• ページが安全な公開メタデータを公開している場合、プレビュー画像や再生可能な動画 URL を保存できます。
• 未反映のリンクはローカルキューに保持し、設定したギャラリーの `/collect` タブで拡張機能を開いたときに取り込みます。
• 公式の Certified Handmade ギャラリーとセルフホストのギャラリーを切り替えられます。

プライバシーと権限
• ホスト権限、任意のホスト権限、コンテンツスクリプト、コンテキストメニューはありません。拡張機能は、ユーザーが明示的に拡張機能のアクションをクリックしたときだけ現在のタブにアクセスします。
• 解析、テレメトリ、リモートコード、画像アップロードはありません。
• リンクとキューの状態は、ギャラリーへ取り込むまでブラウザー内に保持されます。
• 非公開 AI チャット URL はプレビュー取得とキュー登録の対象外です。

この拡張機能は https://www.certified-handmade.com/collect の任意の Collect 機能向けです。アカウントは不要です。画像の取得やバックエンドの呼び出しは行いません。

## Reviewer test steps

1. Load the unpacked extension from `connectors/chrome`.
2. Open any public HTTPS artwork page and click the extension icon. The popup shows the current site domain and a green switch.
3. Turn the switch on. Bookmark buttons appear on images on the current page without a host-permission prompt. Turn the switch off to stop the overlay.
4. Click the overlay badge; the badge shows `+1` or `URL`.
5. Click **Open gallery**, then click the extension icon on the gallery tab. The popup injects the relay and imports queued links into the gallery.
6. Reload the gallery and click the extension icon again to confirm the queue is empty.
