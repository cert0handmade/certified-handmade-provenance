# CHM Collect bookmarklet

A single-line bookmarklet that opens the Collect confirmation screen for the
current page. It reads only `location.href` — no DOM, cookies, storage, or
external requests — and leaves saving to the web app's confirmation step.

## Install

1. Copy the entire line in `collect.js` (it starts with `javascript:`).
2. Create a bookmark and paste it as the URL.
3. Open any `https://` artwork page and choose the bookmark.
4. Review the URL on the Collect confirmation screen, then save or cancel.

## Self-hosting

Replace `https://www.certified-handmade.com` in the bookmarklet with your own
Collect base URL (must be HTTPS). The app builds `/collect` under that path.

## Browser limitations

- Some sites block `javascript:` URLs through CSP; in that case use manual add
  or the userscript / mobile shortcuts.
- Popup blockers may block the new tab; allow popups for the current site.
- Do not enable this on untrusted shared profiles: the bookmarklet exposes the
  current URL to the Collect tab via the URL fragment.
