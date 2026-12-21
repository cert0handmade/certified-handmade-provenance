# CHM Collector changelog

## 1.4.3

### Changed

- Release packaging only: the extension code is unchanged from 1.4.2. The version bump keeps the unpacked zip name in sync with the `chrome-collector-v1.4.3` release tag.
- This release also publishes the mobile userscripts that 1.4.2 omitted: iOS (`chm-collect-ios.user.js` plus the `chm-collect-ios.meta.js` update file), Android, and desktop. The iOS build now uses `@inject-into content`, `@run-at document-end`, a 72px panel offset, and same-tab capture so it runs under Safari's CSP and toolbar.

## 1.4.2

### Changed

- Renamed the extension to **Certified Handmade Art Collector** across all 14 locales.
- Optimized `overlay.js`: shared `CSSStyleSheet`, single-pass layout reads, cached positioning, and a quieter `MutationObserver`.

## 1.4.1

### Changed

- Narrowed the Chrome Web Store permission scope to the minimum: `activeTab`, `scripting`, and `storage`. Removed `optional_host_permissions` and `contextMenus`.
- The green switch now toggles bookmark buttons on the current page only through `activeTab`. It no longer requests site-wide access, registers a content script, or stores enabled sites.
- Removed the right-click "Collect in CHM" context menu. The overlay button and popup remain available.
- Updated the popup, worker, localization, docs, and tests for the per-page switch.

## 1.4.0

### Added

- Green per-site switch in the popup: reads the current site domain and, when turned on, requests optional host access for that HTTPS origin only, registers the overlay content script, and shows bookmark buttons on the site. Turning it off unregisters the script, stops existing overlays, and removes the permission.
- "Show on this page only" remains available without granting site access.
- DeviantArt public CDN image URLs with their signed `token` query parameter are accepted by the image URL policy when the host, path, and token payload match. This lets the Collector's page preview and image overlay save DeviantArt previews instead of falling back to page-only.
- Added `site.js` and `page-preview.js` helpers with unit tests.

### Fixed

- Gallery sync re-checks the active tab origin and `/collect` path before injecting the relay.
- Page preview falls back to page-only when the extracted image URL is too long, invalid, or identical to the page URL.
- Badge failures no longer turn a successful queue operation into an error.
- Popup shows a DeviantArt-specific hint when direct browser preview fetching is blocked by CORS.

## 1.3.0

### Changed

- Rebuilt the Manifest V3 manifest for Chrome Web Store review: removed `optional_host_permissions` and the static `content_scripts` entry. The extension now declares only `activeTab`, `scripting`, `storage`, and `contextMenus`.
- Added `_locales` for 14 Chrome locales (`en`, `ja`, `zh_CN`, `zh_TW`, `ko`, `ru`, `uk`, `es`, `fr`, `de`, `pt_BR`, `pt_PT`, `it`, `ar`) and localized the manifest, popup, overlay, and context menu with `chrome.i18n`.
- Added 16/32/48/128 px extension icons and a localized manifest description.
- Gallery sync now uses `activeTab` injection on the configured `/collect` tab when the user opens the popup there. The "always show on this site" host-permission flow was removed.
- Private AI chat URLs are rejected by the outbox as well as by the popup.
- Added manifest/localization validation tests and updated the unpacked-extension smoke test.
