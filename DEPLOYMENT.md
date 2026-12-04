# Deployment & Source-Only Release Guide (`DEPLOYMENT.md`)

Certified Handmade is a **100% static Vite + React + PWA** application requiring **zero backend services**, **zero server databases**, **zero OAuth server secrets**, and **zero paid infrastructure**. Official distribution is:

1. **Web / PWA (`dist/`)** — the official experience at `https://www.certified-handmade.com/` (Cloudflare Pages Free plan or any static host).
2. **Source code only** — MIT-licensed GitHub source. Private deployments download the source, build locally with **Node.js 22**, and deploy `dist/` on their own infrastructure.

There are **no official prebuilt desktop binaries, offline packages, standalone archives, verifier binaries, or `SHA256SUMS.txt` release assets**. Independent CLI verifiers remain source-only in `tools/`.

---

## 1. Google OAuth 2.0 Public Client Configuration (Optional Personal Drive Sync)

Certified Handmade uses the **Google Identity Services (GIS) OAuth 2.0 Token Model** (`https://accounts.google.com/gsi/client`) strictly in the browser with narrow scope `https://www.googleapis.com/auth/drive.appdata` (hidden app-private `appDataFolder`).

- **Public Client ID (`.env.example`):**
  ```env
  VITE_GOOGLE_CLIENT_ID=948913138881-4k5avda66dnimie2lou6erofuo9d9gmm.apps.googleusercontent.com
  ```
- **Google Cloud Console Requirements:**
  - Application type: **Web application**
  - Authorized JavaScript origins: `https://www.certified-handmade.com` (plus `http://localhost:5173` / `http://127.0.0.1:4173` for local dev if desired)
  - Scope: `https://www.googleapis.com/auth/drive.appdata`
- **Strictly Prohibited:**
  - **NEVER** place an OAuth `client_secret` in `.env`, Cloudflare Pages environment variables, or client bundle code.
  - **NEVER** deploy Cloudflare Workers OAuth proxies, Service Accounts, or Firebase Auth.

---

## 2. Cloudflare Pages Setup (Free Plan)

1. Log in to the Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Select repository: `cert0handmade/hand-drawing-art-DRM-Toolkit`.
3. Configure build settings:
   - **Production branch:** `main`
   - **Framework preset:** `Vite`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Root directory:** `/`
   - **Environment variables (Build):** set `VITE_GOOGLE_CLIENT_ID` (public Client ID above; defaults cleanly via [`src/core/google/config.ts`](./src/core/google/config.ts) if omitted).
4. Deploy. Cloudflare Pages serves:
   - `dist/_redirects` (`/* /index.html 200`) for direct SPA route access (`/create`, `/verify#proof=...`, `/vault`, `/storage`, `/keys`, `/devices`, `/exchange`, `/docs`).
   - Pre-generated static SEO shells (`dist/*.html` via [`scripts/generate-seo-pages.mjs`](./scripts/generate-seo-pages.mjs)).
   - `dist/_headers` for strict Content Security Policy & popup headers:
     - `Cross-Origin-Opener-Policy: same-origin-allow-popups` (preserves GIS OAuth popup messaging)
     - `Content-Security-Policy`: `default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; frame-src https://accounts.google.com/gsi/; img-src 'self' blob: data:; font-src 'self'; connect-src 'self' wss: https:; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` (zero `unsafe-eval`, zero inline scripts, GIS script lazy-loaded strictly on user connect click).
     - `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()`.

---

## 2.1 Cloudflare Features That Break the Strict CSP (Disable These)

Certified Handmade ships a deliberately strict Content Security Policy (`script-src 'self'` with **zero** `unsafe-inline` and **zero** third-party origins beyond Google Identity Services). Cloudflare can inject scripts at the edge that violate that policy, producing console errors such as:

```
Executing inline script violates the following Content Security Policy directive 'script-src 'self' ...'.
Loading the script 'https://static.cloudflareinsights.com/beacon.min.js/...' violates ... 'script-src 'self' ...'.
```

Both come from Cloudflare's automatic injection (`window.__CF$cv$params` for Bot Fight Mode/Managed Challenge, and the Web Analytics beacon), **not** from this repository's code. Because the project advertises zero tracking and zero third-party analytics, the correct fix is to **disable the injection**, not to loosen the CSP with `unsafe-inline` or a `static.cloudflareinsights.com` allowance.

In the Cloudflare dashboard for `certified-handmade.com`:

1. **Speed → Optimization → Rocket Loader:** **Off**. Rocket Loader rewrites and defers scripts, injecting inline bootstrap code.
2. **Security → Bots → Bot Fight Mode:** **Off**. Bot Fight Mode injects the inline `__CF$cv$params` script into every HTML response.
3. **Analytics & Logs → Web Analytics:** **do not enable** for this zone (or remove the beacon). It injects `static.cloudflareinsights.com/beacon.min.js`.
4. **Scrape Shield → Email Address Obfuscation:** **Off** if it rewrites inline script content.
5. Keep **Always Use HTTPS**, the apex→`www` **301 redirect**, and `_headers`/`_redirects` handling enabled.

> **Why not just add `unsafe-inline`?** It would silently permit any injected or XSS-planted inline script, and it directly contradicts the project's stated zero-telemetry, strict-CSP posture documented in [`SECURITY.md`](./SECURITY.md). If a future Cloudflare feature must be kept, prefer a nonce/hash-based CSP or move that feature off the zone.

Verify after changing settings:

```bash
curl -sI https://www.certified-handmade.com/ | grep -i content-security-policy
# Reload the site and confirm zero CSP violations in the browser console.
```

---

## 3. Assigning Custom Domain (`www.certified-handmade.com`) & Apex 301 Redirect

1. Open your Cloudflare Pages project → **Custom domains** → **Set up a custom domain**.
2. Enter `www.certified-handmade.com` as the canonical production domain.
3. Configure an apex-to-`www` **301 Permanent Redirect** in Cloudflare:
   - Ensure a Proxied (`proxied: true`) DNS record exists for the apex domain `certified-handmade.com` (e.g. dummy `AAAA` record pointing to `100::`).
   - Add a **Single Redirect** rule (`http_request_dynamic_redirect`):
     - **Expression:** `(http.host eq "certified-handmade.com")`
     - **Target URL (Dynamic):** `concat("https://www.certified-handmade.com", http.request.uri.path)`
     - **Status code:** `301` (`preserve_query_string: true`)
4. Keep **Always Use HTTPS** enabled (required for Web Crypto API, Service Worker PWA registration, and Google OAuth production origin matching).

---

## 4. Source-Only Release Process (Zero Cost)

No paid CI/CD runners, Go modules, code-signing services, or binary uploads are required.

### 4.1 Version tags

`.github/workflows/release-source.yml` runs on every `v*` tag push with least-privilege `contents: write` permissions and commit-SHA-pinned actions. It:

1. Rejects the tree if `standalone/`, `release-standalone.yml`, or `build:standalone` / `test:standalone` commands reappear.
2. Verifies the tag matches `package.json` `version`.
3. Runs `npm ci`, typecheck, lint, the full Vitest protocol-vector/unit/integration suite, the independent Go CLI tests, and the production build.
4. Validates the installer (`bash -n`, `node --check scripts/serve-dist.mjs`, `--help`, and `--dry-run`) without downloading anything.
5. Creates the GitHub Release with **release notes only** via `gh release create`. It uploads **no assets**.

Downloadable files are exactly GitHub's automatically generated **Source code (zip)** and **Source code (tar.gz)** archives for the tag. Tags, history, and historical release notes are preserved.

### 4.2 Historical releases

Releases `v1.0.0` through `v1.5.0` contained obsolete standalone binaries, standalone archives, prebuilt CLI verifiers, `chm-verify.mjs`, and `SHA256SUMS.txt`. On 2026-12-03, after explicit owner authorization, all 121 obsolete assets and the 15 standalone Actions artifacts were removed one by one. The releases, tags, Git history, original notes and GitHub's automatic source archives are preserved, and every affected release note now carries a source-only discontinuation notice.

### 4.3 Auditing, notifying, and deleting obsolete historical assets

Add a discontinuation notice to an affected release (repeat for each affected tag; this only edits the release body):

```bash
cat > /tmp/chm-discontinued.md <<'EOF'
> **Discontinued distribution:** This release predates the source-only policy.
> The prebuilt desktop binaries, standalone archives, verifier bundles and
> SHA256SUMS.txt assets below are obsolete and no longer supported.
> Build from source with Node.js 22 and self-host on your own infrastructure:
> https://github.com/cert0handmade/hand-drawing-art-DRM-Toolkit/blob/main/DEPLOYMENT.md#5-self-hosting-without-cloudflare
EOF
gh api -X PATCH "repos/cert0handmade/hand-drawing-art-DRM-Toolkit/releases/tags/v1.5.0" \
  -f body="$(cat /tmp/chm-discontinued.md)"
```

Inventory every release asset (read-only):

```bash
gh api --paginate \
  "repos/cert0handmade/hand-drawing-art-DRM-Toolkit/releases?per_page=100" \
  --jq '.[] | .tag_name as $t | .assets[] | [$t, .id, .name] | @tsv'
```

Delete one reviewed asset at a time (requires explicit repository-owner authorization; replace the asset id from the inventory):

```bash
gh api -X DELETE "repos/cert0handmade/hand-drawing-art-DRM-Toolkit/releases/assets/<ASSET_ID>"
```

Never use wildcard or bulk deletion, never delete a release or tag, and confirm each deletion with the API. Source archives and historical release notes must remain.

## 5. Self-Hosting Without Cloudflare

The `dist/` directory built by `npm run build` is portable to any static HTTPS host (GitHub Pages, Nginx, Caddy, Apache, IPFS):

- Fall back unknown paths (`/create`, `/verify`, `/tutorial`, `/keys`, `/devices`, `/vault`, `/storage`, `/exchange`, `/docs`) to `/index.html` with HTTP `200` (without stripping URL `#proof=...` fragments).
- Serve over **HTTPS** (or `http://localhost` / `http://127.0.0.1`) so `crypto.subtle`, `navigator.mediaDevices`, and Service Workers work in browsers.
- If self-hosting with Google Drive sync enabled on your own domain, register your own Web OAuth Client ID with Google Cloud Console and pass it at build time:
  ```bash
  VITE_GOOGLE_CLIENT_ID=<your-public-client-id> npm run build
  ```
- If hosting under a subpath, build with:
  ```bash
  VITE_BASE_PATH=/certified-handmade/ npm run build
  ```

### 5.1 Source-Based Self-Hosting (Node.js 22 LTS, tested baseline)

[`scripts/selfhost.sh`](./scripts/selfhost.sh) wraps download → validate → `npm ci` → `npm run build` → optional serve, and [`scripts/serve-dist.mjs`](./scripts/serve-dist.mjs) is a zero-dependency Node server that reproduces the Cloudflare Pages behaviour (SPA fallback, strict CSP/COOP, `nosniff`, `no-referrer`, gzip, immutable `/assets/*`, `/__chm_health`, realpath containment, bound request/keep-alive limits).

Official installation documentation — download, inspect, then run:

```bash
curl -fsSL https://raw.githubusercontent.com/cert0handmade/hand-drawing-art-DRM-Toolkit/main/scripts/selfhost.sh -o selfhost.sh
less selfhost.sh
bash selfhost.sh --no-start
```

It installs into `~/certified-handmade` (`/opt/certified-handmade` when run as root) and, when started, listens on `127.0.0.1:8080`. Supported flags (`bash selfhost.sh --help`):

```bash
# build for your own OAuth client and a custom port
bash selfhost.sh --google-client-id <id>.apps.googleusercontent.com --port 9000

# build from a local checkout without starting the server
bash scripts/selfhost.sh --source . --no-start

# pin a release tag, branch, or commit instead of the latest release
bash selfhost.sh --ref v1.6.0
bash selfhost.sh --ref 0123abc

# keep it running across reboots (systemd user service)
bash selfhost.sh --service
sudo loginctl enable-linger "$USER"

# inspect / stop / rebuild
bash ~/certified-handmade/app/scripts/selfhost.sh --status
bash ~/certified-handmade/app/scripts/selfhost.sh --stop
bash ~/certified-handmade/app/scripts/selfhost.sh --ref main

# preview the resolved ref/source/dir without downloading anything
bash selfhost.sh --dry-run
```

### 5.2 Installer safety and ordering

The installer downloads/extracts into a private temporary directory inside `--dir`, then:

1. Rejects unsafe archive paths (`..`, absolute paths), escaping symlinks, invalid refs/ports/hosts/base paths, and malformed OAuth client IDs.
2. Runs `npm ci` (lockfile integrity checks stay enabled) and `npm run build` **in staging**, with the process-local Git SSH→HTTPS rewrite so no GitHub SSH key is required.
3. Verifies `dist/index.html`, the PWA manifest, the service worker, and JS assets.
4. Stops the old server and atomically swaps `app/` only after the build succeeds.
5. Starts the server, verifies `/__chm_health`, and rolls back to the previous working build if startup fails.
6. Keeps `chm.env`, `run/`, and backups untouched; reads only `VITE_GOOGLE_CLIENT_ID` from `chm.env` instead of executing it.
7. Uses a lock directory to prevent concurrent installer runs and never requires `sudo` by default.

`scripts/selfhost.sh` resolves the default `--ref` through `https://api.github.com/repos/<repo>/releases/latest`. If that release predates source-only self-hosting (no source-only marker), it refuses to install it and falls back to `main`; when you pass `--ref` explicitly it fails with an explanation instead of silently installing an obsolete standalone-era release.

Terminate TLS in front of the loopback listener. With Caddy:

```bash
caddy reverse-proxy --from chm.example.com --to 127.0.0.1:8080
```

`--service` writes `~/.config/systemd/user/certified-handmade.service` with `WorkingDirectory`/`ExecStart` pointing at the installed `app/` directory, so upgrades done with the same `--dir` keep working. If you upgrade a service-backed install without `--service`, run `systemctl --user restart certified-handmade`.

The script requires Node.js >= 20.19 (Node.js 22 LTS is the tested baseline) and npm. It rewrites the lockfile's GitHub SSH dependency to HTTPS for the install process only, so no GitHub SSH key is needed on the server.
