# CHM Collector changelog

## 1.3.0

### Changed

- Rebuilt the Manifest V3 manifest for Chrome Web Store review: removed `optional_host_permissions` and the static `content_scripts` entry. The extension now declares only `activeTab`, `scripting`, `storage`, and `contextMenus`.
- Added `_locales` for 14 Chrome locales (`en`, `ja`, `zh_CN`, `zh_TW`, `ko`, `ru`, `uk`, `es`, `fr`, `de`, `pt_BR`, `pt_PT`, `it`, `ar`) and localized the manifest, popup, overlay, and context menu with `chrome.i18n`.
- Added 16/32/48/128 px extension icons and a localized manifest description.
- Gallery sync now uses `activeTab` injection on the configured `/collect` tab when the user opens the popup there. The "always show on this site" host-permission flow was removed.
- Private AI chat URLs are rejected by the outbox as well as by the popup.
- Added manifest/localization validation tests and updated the unpacked-extension smoke test.
