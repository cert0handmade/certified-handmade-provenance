# Bluesky Custom-Domain Handle (`BLUESKY-HANDLE.md`)

Setting `@certified-handmade.com` as the Bluesky handle is one of the identity checks the
project relies on, and it is served entirely by this static site — no server, no secrets.

The handle is resolved **bidirectionally**:

1. `https://<handle>/.well-known/atproto-did` → the account DID as bare `text/plain`
   (this repository), **or** a DNS `TXT` record at `_atproto.<handle>`;
2. the account's DID document must point back at the same handle.

Only (1) lives in this repository.

---

## 1. Files that implement it

| Path | Purpose |
| --- | --- |
| [`public/.well-known/atproto-did`](./public/.well-known/atproto-did) | The 33-byte DID, no prefix, no suffix, **no trailing newline** |
| [`public/_headers`](./public/_headers) | Forces `Content-Type: text/plain`, `Access-Control-Allow-Origin: *`, `Cache-Control: no-cache` for that path |
| [`scripts/verify-atproto-handle.mjs`](./scripts/verify-atproto-handle.mjs) | `npm run check:handle` — verifies the deployed origin the way Bluesky does |

Vite copies `public/` verbatim into `dist/`, and Cloudflare Pages serves a matching static
asset before it applies the SPA fallback in `public/_redirects` (`/* /index.html 200`), so
`/.well-known/atproto-did` is *not* swallowed by `index.html`.

---

## 2. Filling in the “Change Handle” dialog correctly

The dialog takes a **hostname only** — not a URL. That is the usual cause of
`Failed to verify handle. Please try again.`

| Field | Correct value | Why |
| --- | --- | --- |
| “Enter the domain you want to use” | `certified-handmade.com` | No `https://`, no `www.` prefix, no trailing `/` |
| Generated file URL | `https://certified-handmade.com/.well-known/atproto-did` | Built by prefixing `https://` and suffixing the well-known path |
| File body | `did:plc:xsjwvna2mgnhjubamiq2o5z2y` | Exact DID, nothing else |

Pasting a full URL into the domain field produces nonsense such as
`https://https://www.certified-handmade.com//.well-known/atproto-did`, which can never verify.

> Using `www.certified-handmade.com` works too (`npm run check:handle` defaults to it), but the
> apex domain matches the canonical handle in the DNS/DID document and reads cleaner on a profile.

---

## 3. Apex → `www` 301 redirect is allowed

`certified-handmade.com` 301-redirects to `www.certified-handmade.com` at the Cloudflare zone
level (see [`DEPLOYMENT.md`](./DEPLOYMENT.md) §3). The AT Protocol explicitly permits HTTP
redirects for handle resolution (“up to a reasonable number of redirect hops”), so a request to
`https://certified-handmade.com/.well-known/atproto-did` may bounce to `www` — as long as the
**final** response is `200` + `text/plain` + the bare DID. No redirect exception is required.

If you ever want zero hops, add a Cloudflare Redirect Rule exception for the path
`/.well-known/*` on the apex host; it is optional.

---

## 4. Verify after deploying

```bash
# Local build already contains the file:
ls -l dist/.well-known/atproto-did

# Check the live handle exactly the way Bluesky's resolver does (follows redirects):
npm run check:handle

# Or by hand — final line must be: 200, text/plain, 33-byte did:...
curl -sSL -D - https://certified-handmade.com/.well-known/atproto-did
```

Expected output of `npm run check:handle`:

```
Checking https://www.certified-handmade.com/.well-known/atproto-did
Expecting did:plc:xsjwvna2mgnhjubamiq2o5z2y
  status       200
  content-type text/plain; charset=utf-8
  body bytes   33
OK  Bluesky can resolve this handle from the text file.
```

Then press **Verify Text File** in the Bluesky dialog. The verification is performed by the
client (`bsky.app`), which is why the path additionally sends
`Access-Control-Allow-Origin: *`; the DID is public information and this is not a weakening of
the site's CSP.

---

## 5. DNS `TXT` alternative (preferred by the spec)

The AT Protocol spec calls the DNS method the preferred one, and it needs no deploy at all:

| Type | Name | Value |
| --- | --- | --- |
| `TXT` | `_atproto.certified-handmade.com` | `did=did:plc:xsjwvna2mgnhjubamiq2o5z2y` |

For a subdomain handle `name.certified-handmade.com`, the name becomes `_atproto.name`.
Cloudflare DNS: **DNS → Records → Add record → Type TXT**, TTL Auto, then let propagation
settle (a few minutes) and press **Verify DNS Record**. DNS wins over the text file if both
exist and disagree, so keep the value identical to the file above.

---

## 6. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `200` but `text/html` and body starts with `<!doctype html>` | SPA fallback answered; the file is not in `dist/` | Confirm `public/.well-known/atproto-did` exists and that the build copied it |
| `404` | Asset missing or the deploy predates this commit | Re-deploy `main` |
| `403`, `503`, or an HTML challenge page | Cloudflare **Bot Fight Mode** / **Under Attack** / Managed Challenge intercepting the request | Keep them off for the zone (see [`DEPLOYMENT.md`](./DEPLOYMENT.md) §2.1) |
| `200`, DID present, “Failed to verify” still shown | Body has whitespace/newline, or the DID belongs to another account | Re-save the file with exactly 33 bytes; compare against the DID in the dialog |
| Works in `curl`, fails in the dialog | CORS header stripped by a proxy | Keep the `Access-Control-Allow-Origin: *` rule for the path |
| `redirect loop` | Apex and `www` both redirect to each other | Keep only one canonical direction (this zone: apex → `www`) |

---

## 7. Fallback if a host ever refuses dot-directories

Cloudflare Pages serves dotfiles, so this is not needed today. If a future host drops them,
move the payload to `public/atproto-did.txt` and add this rule **above** the SPA catch-all in
`public/_redirects` (Cloudflare Pages rewrites with status `200` keep the URL intact):

```
/.well-known/atproto-did  /atproto-did.txt  200
```
