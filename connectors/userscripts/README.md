# CHM Collect userscript (opt-in sample)

This is a minimal sample that adds one visible button on pages matching the
userscript's `@match` list. A click opens the Collect confirmation screen;
nothing is saved until the web app confirms it.

- Uses `@grant none` — no `GM_setValue`, `GM_xmlhttpRequest`, cookies, or remote code.
- Reads only `location.href` at click time; no DOM scraping and no background polling.
- Edit `@match` to the sites you explicitly want. Do not install it as a
  wildcard `@match *://*/*` script.
- For self-hosting, change `BASE` to your HTTPS Collect base URL.
- The default `@match https://misskey.io/notes/*` is only an example target.

## Install

### iOS / iPadOS (Userscripts app)

1. Install the free **Userscripts** app from the App Store and enable its
   Safari extension in Settings → Safari → Extensions.
2. Open the app, create a new script, paste `chm-collect.user.js`, and save.
3. Set the app's script directory / allowed sites as it prompts, then allow the
   extension for `misskey.io` (or your chosen site) in Safari.
4. Open a matching note in Safari; tap the fixed "CHM Collectに追加" button.
   Review and save on the confirmation screen.
5. Note: Safari and the Home Screen PWA use different storage contexts. Export
   from Safari (`Backup & migrate` → Export plaintext) and import in the PWA if
   you want the collection there.

Actual behavior depends on the Userscripts app version; real-device testing is
still required (not verified in this repository).

### Android Firefox + Tampermonkey

1. Install Firefox for Android and the Tampermonkey extension.
2. Create a new script and paste `chm-collect.user.js`; save it.
3. Visit a matching page and tap "CHM Collectに追加"; confirm in the opened tab.

Chrome for Android does not support extensions/userscripts; use the manual URL
paste flow in `/collect` (or Firefox) instead.
