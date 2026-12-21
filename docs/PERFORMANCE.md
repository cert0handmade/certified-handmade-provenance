# Web performance: budget, measurements, and the home-route CLS fix

This page records the measured state of the web app so a performance claim can
be checked instead of trusted. Every number below is reproducible with
`scripts/measure-web-vitals.mjs` (see [Reproducing](#reproducing)).

The budget it is compared against comes from the implementation plan (§9,
"全体監査・軽量化 / 性能予算"): initial JS/CSS transfer must not grow, a 10%
reduction is the stretch goal, the main routes' display quality must be measured
under fixed conditions, and PWA prefetching must be inspected rather than
assumed harmless.

## Method

| Item | Value |
| --- | --- |
| Viewport | 390 × 844, DPR 2, mobile UA, touch |
| CPU | 4× slowdown (`Emulation.setCPUThrottlingRate`) |
| Network | 1.6 Mbps down / 750 kbps up / 150 ms latency |
| Cache | fresh browser context per run (no HTTP cache, no previous service worker) |
| Metrics | LCP, FCP, CLS, long tasks, request count and transferred bytes by type |
| Settle | 5 s after `load` (the real service worker precache runs during this window) |

The slow-3G profile (600 kbps / 300 ms / 6× CPU) is used as a second check when a
result could be an artefact of a fast machine.

## Results — home route (`/`)

### Cumulative Layout Shift

| Build | CLS (mobile profile) | CLS (slow-3G profile) |
| --- | --- | --- |
| Before (d3577e0) | 0.02 on a fast run; 0.58 and 1.56 when the route chunk landed late | same mechanism |
| After | **0.0000** (6/6 runs) | **0.0000** (3/3 runs) |

The baseline number depends on *when* the route chunk lands: if it beats the
first paint there is almost nothing to shift (0.02), and if it arrives after the
skeleton painted the whole footer moves (0.58–1.56). A phone on a slow network is
the second case, which is why the structural fix below matters more than the
single number.

First paint itself is unchanged within noise: median LCP 800 ms before and
764 ms after in a back-to-back 3-run comparison on the same machine (the LCP
element is the prerendered hero text, which this change does not touch).

### Footer position while a route is loading (the mechanism)

Measured with the route chunk delayed 6 s so the loading state is stable:

| Build | `main` height | Footer top | Viewport height | Footer inside the first screen? |
| --- | --- | --- | --- | --- |
| Before | 192–208 px | 342–358 px | 844 px | Yes |
| After | 780 px | 930 px | 844 px | No |

The footer is ~865 px tall on a phone. With a short first paint it sat inside the
viewport; when the real page content (2,629 px of `main`) arrived, the footer was
pushed to y≈2,779. That single move is the CLS. Reserving one screen of `main`
(`min-height: calc(100vh - 4rem)`) puts the footer below the fold from the first
frame, so the later growth happens off-screen and is not counted as a shift.

The rule is inert on pages whose content is already taller than the viewport, and
is applied in `src/index.css` with the measurement note next to it.

### Transfer

Critical path (hashed assets referenced by `index.html`):

| Asset | Before | After |
| --- | --- | --- |
| `index-*.js` | 460.11 kB (gzip 153.06) | 460.93 kB (gzip 153.09) |
| `vendor-*.js` | 258.19 kB (gzip 81.95) | unchanged |
| `index-*.css` | 130.66 kB (gzip 21.57) | 130.71 kB (gzip 21.59) |
| Initial JS + CSS, gzip | 258.5 kB | 258.55 kB (+0.02%) |

Brotli sizes measured directly from the built files: 207,542 B → 207,063 B
(−479 B). The change is a wash, which is the requirement ("initial transfer must
not grow"); the win is in what is *not* downloaded on the first visit:

| Item | Before | After |
| --- | --- | --- |
| `GalleryDeck-*.js` fetched on the first visit (108,710 B) | yes | **no** — the branch is chosen after the key list resolves |
| `SimpleKeysCard-*.js` (8,301 B) | after a second IndexedDB read | only once the onboarding branch is known, and the card is hydrated from the keys Home already read |

Whole-page transfer is *not* a good before/after metric here: the service worker
precaches in the background, so a fixed measurement window catches a different
amount of it depending on machine load. The two rows above are the deterministic
part (a request that no longer happens, and a read that no longer happens).

### What changed

1. `src/index.css` — reserve one viewport of `main` height so the footer never
   sits inside the first screen while a route chunk loads (CLS fix).
2. `src/pages/HomePage.tsx` — do not render `GalleryDeckPage` before
   `listAuthorKeys()` resolves. Previously a first-time visitor downloaded the
   ~109 kB GalleryDeck chunk they never saw, then the screen flipped to
   onboarding.
3. `src/components/SimpleKeysCard.tsx` — accept `initialKeys` so the first-run
   form does not re-read the same keys from IndexedDB (the caller already has
   them). Standalone call sites keep the old behaviour.

### Observed but intentionally unchanged

These are recorded so the next pass does not re-derive them:

- **The first-run card still lands ~2–4 s after the branch is known on a
  throttled phone.** The chunk itself is 8 kB; its ~30 shared module requests and
  the React render of the card dominate, while the PWA precache is also using the
  link. Shortening this further means changing when the service worker starts
  its precache, which is an offline-parity decision, not a byte decision.
- **The service worker precaches ~3.4 MB (122 entries).** That is what makes
  "every route works offline after the first visit" true (see
  `docs/OFFLINE-MODE.md`). Trimming it would break the documented parity matrix,
  so it is left as a product decision. The low-bandwidth path already reduces
  precache to the shell.
- **The entry chunk is ~58% translation data.** Per-route i18n splitting would
  be the only large initial-transfer win left, but it means changing the
  `FullTranslations` contract shared by 14 locales. Not attempted here.
- **The service worker re-checks for updates every 60 s** while the tab is
  visible and online. It is a few kB per check and catches deployments quickly;
  left unchanged.

## Reproducing

```sh
npm ci
npm run build
npm run preview -- --port 4173          # in a second shell

node scripts/measure-web-vitals.mjs --route / --runs 5
node scripts/measure-web-vitals.mjs --route / --runs 5 --down-kbps 600 --latency-ms 300 --cpu 6
node scripts/measure-web-vitals.mjs --route /create --runs 3
```

The script prints a median summary plus every run as JSON (`--json out.json`).
To compare two builds, pass `--base`; the built `index`/`vendor`/CSS sizes come
from `npm run build` and do not need a browser.

`tests/e2e/performance.spec.ts` guards the structural invariant: on a deliberately
short page the footer must start at or below the fold, so removing the reserved
height fails CI instead of silently reintroducing the shift. Footer-position and
delayed-chunk probes used during diagnosis were one-off scripts and are not
committed.