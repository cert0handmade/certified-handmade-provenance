# Chrome Web Store submission notes

This file is for the Chrome Web Store listing and review. It is not loaded by the extension.

## Single purpose

CHM Collector saves links to artwork pages (and optional preview media URLs) from the page the user is viewing into the user's local Certified Handmade `/collect` gallery. It does not upload, track, or fetch remote content.

## Permissions

| Permission | Why it is needed |
| --- | --- |
| `activeTab` | Grants temporary access to the current tab only after the user clicks the extension action or a context-menu item. Used to inject the temporary overlay, read page-preview metadata, and inject the gallery relay on the configured `/collect` tab. |
| `scripting` | Injects the overlay, page-preview reader, and gallery relay into the active tab under `activeTab`, and registers the per-site overlay content script after the user turns on the site switch. |
| `storage` | Stores the local pending queue, the chosen gallery origin, and the list of sites the user enabled with the green switch. |
| `contextMenus` | Adds the "Collect in CHM" item for images and videos. |
| `optional_host_permissions` (`https://*/*`) | Declares that the extension may ask for access to an HTTPS site. A specific origin is requested only when the user turns on the green site switch in the popup. Turning the switch off removes that permission and unregisters the content script. No site access is requested by default. |

No `host_permissions` or static `content_scripts` are declared. The extension does not request site-wide access by default; the optional permission is requested only for the current HTTPS origin after an explicit switch action.

## Data usage and privacy practices

- Stores only page URLs, optional image/video URLs, a local queue, the gallery origin, and enabled site origins in `chrome.storage.local`; no analytics, telemetry, remote code, or external requests.
- Reads page metadata only after explicit user action on the current tab.
- The green site switch requests optional host access for the current HTTPS origin only. Turning it off unregisters the overlay content script, stops existing overlays, and removes the permission.
- DeviantArt public CDN image URLs with their signed `token` query parameter are accepted only for known Wixmp CDN hosts, image paths, and tokens bound to that path.
- Private AI chat URLs are excluded from preview capture and queueing.
- Gallery sync happens only when the user opens the popup on the configured `/collect` tab; the relay is injected via `activeTab` and validates the configured origin and `/collect` path.
- Privacy policy: https://www.certified-handmade.com/privacypolicy
- No remote code; all scripts are bundled in the extension package.

## Localization

- `_locales` provides 14 Chrome locales: `en`, `ja`, `zh_CN`, `zh_TW`, `ko`, `ru`, `uk`, `es`, `fr`, `de`, `pt_BR`, `pt_PT`, `it`, `ar`.
- Manifest name/description/action title and all popup, overlay, and context-menu strings use `chrome.i18n.getMessage`.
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

CHM Collector saves links to artwork pages you are viewing into your local Certified Handmade `/collect` gallery. It is a companion for the optional Collect feature and works without an account.

- Turn on the green site switch to show bookmark buttons on images on the current site (asks for access to that site only), or use **Show on this page only** for a temporary overlay without site access.
- Use the right-click menu on images and videos.
- Save a page's preview image or playable video URL when the page exposes safe public metadata.
- Keep pending links in a local queue and import them into the configured gallery when you open the extension on its `/collect` tab.
- Choose the official gallery or a self-hosted gallery origin.
- No site access until you turn on the switch; no analytics, no remote code, and no image uploads.

The extension reads only the current page after you explicitly invoke it, or the site you enabled with the switch. Private AI chat URLs are excluded. Links and queue state stay in your browser until you import them into the gallery.

## Store listing copy (Japanese)

**Short description:** ローカルの Certified Handmade ギャラリーに作品リンクを収集します。

**Long description:**

CHM Collector は、閲覧中の作品ページのリンクをローカルの Certified Handmade `/collect` ギャラリーへ保存するための任意の拡張機能です。アカウントは不要です。

- ポップアップの緑のスイッチをオンにすると、現在のサイトの画像にブックマークボタンを表示します（そのサイトへのアクセス許可を求めます）。サイトへのアクセスを許可せずに一時的な付箋だけを表示する場合は「このページだけに付箋を表示」を使います。
- 画像・動画の右クリックメニューからも収集できます。
- ページが安全な公開メタデータを公開している場合、プレビュー画像や再生可能な動画 URL を保存できます。
- 未反映のリンクはローカルキューに保持し、設定したギャラリーの `/collect` タブで拡張機能を開いたときに取り込みます。
- 公式ギャラリーとセルフホストのギャラリーを切り替えられます。
- スイッチをオンにするまでサイトへのアクセスは要求しません。解析、リモートコード、画像アップロードはありません。

拡張機能は、ユーザーが明示的に操作したとき、またはスイッチで有効にしたサイトでのみページを読み取ります。非公開 AI チャット URL は対象外です。リンクとキューの状態は、ギャラリーへ取り込むまでブラウザー内に保持されます。

## Reviewer test steps

1. Load the unpacked extension from `connectors/chrome`.
2. Open any public HTTPS artwork page and click the extension icon. The popup shows the current site domain and a green switch.
3. Turn the switch on. Chrome asks for access to that site only; after approval, bookmark buttons appear on images. Turn the switch off to stop the overlay and remove the permission.
4. Alternatively, choose **Show on this page only**. The overlay appears without a host-permission prompt.
5. Click the overlay badge or use the image/video context menu; the badge shows `+1` or `URL`.
6. Click **Open gallery**, then click the extension icon on the gallery tab. The popup injects the relay and imports queued links into the gallery.
7. Reload the gallery and click the extension icon again to confirm the queue is empty.
