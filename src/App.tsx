import { Component, Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import { CookieConsentBanner } from './components/CookieConsentBanner';
import { Layout } from './components/Layout';
import { PreferencesProvider } from './components/PreferencesContext';
import { Ps3WaveBackground } from './components/Ps3WaveBackground';
import { SeoHead } from './components/SeoHead';
import { SiteUpdateBanner } from './components/SiteUpdateBanner';
import { collectEnabled } from './core/collect/enabled';
import { markInteractiveTutorialSeen } from './core/preferences/tutorialState';
import { resetPwaAndReload } from './core/pwa';
import {
  getConsentStatus,
  resetConsentStatus,
  setConsentStatus,
} from './core/storage/consent';
import type { ConsentStatus } from './core/storage/consent';
import { I18nProvider } from './i18n';
import { useI18n } from './i18n/context';
import { HomePage } from './pages/HomePage';

const CreateCertificatePage = lazy(() =>
  import('./pages/CreateCertificatePage').then((m) => ({ default: m.CreateCertificatePage })),
);
const CollectPage = lazy(() => import('./pages/CollectPage'));
const VerifyCertificatePage = lazy(() =>
  import('./pages/VerifyCertificatePage').then((m) => ({ default: m.VerifyCertificatePage })),
);
const KeysPage = lazy(() => import('./pages/KeysPage').then((m) => ({ default: m.KeysPage })));
const ScannerPage = lazy(() =>
  import('./pages/ScannerPage').then((m) => ({ default: m.ScannerPage })),
);
const DevicesPage = lazy(() =>
  import('./pages/DevicesPage').then((m) => ({ default: m.DevicesPage })),
);
const VaultPage = lazy(() => import('./pages/VaultPage').then((m) => ({ default: m.VaultPage })));
const ExchangePage = lazy(() =>
  import('./pages/ExchangePage').then((m) => ({ default: m.ExchangePage })),
);
const DocsPage = lazy(() => import('./pages/DocsPage').then((m) => ({ default: m.DocsPage })));
const TutorialPage = lazy(() =>
  import('./pages/TutorialPage').then((m) => ({ default: m.TutorialPage })),
);
const PrivacyPolicyPage = lazy(() =>
  import('./pages/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage })),
);
const AboutPage = lazy(() =>
  import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })),
);
const TermsPage = lazy(() =>
  import('./pages/TermsPage').then((m) => ({ default: m.TermsPage })),
);
const ChangelogPage = lazy(() =>
  import('./pages/ChangelogPage').then((m) => ({ default: m.ChangelogPage })),
);
const AccessibilityPage = lazy(() =>
  import('./pages/AccessibilityPage').then((m) => ({ default: m.AccessibilityPage })),
);
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
);
const GalleryDeckPage = lazy(() =>
  import('./pages/GalleryDeck').then((m) => ({ default: m.GalleryDeckPage })),
);
const OfflinePage = lazy(() =>
  import('./pages/OfflinePage').then((m) => ({ default: m.OfflinePage })),
);
// The interactive tutorial is opt-in; keep its 3D stage and copy out of the
// initial bundle and load it the first time the user opens it.
const InteractiveTutorialModal = lazy(() =>
  import('./components/tutorial/InteractiveTutorialModal').then((m) => ({
    default: m.InteractiveTutorialModal,
  })),
);

/**
 * Skeleton fallback. A bare spinner gave screen-reader users and slow
 * connections nothing to read, so this renders the page shape (title, subtitle,
 * card) with a status line instead.
 */
function RouteLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="route-loading-skeleton"
      className="mx-auto w-full max-w-3xl space-y-4 py-8 sm:py-12"
    >
      <span className="sr-only">Loading…</span>
      <div className="space-y-2.5">
        <div className="h-7 w-2/3 max-w-sm animate-pulse rounded-lg bg-[var(--ga-surface-subtle)]" />
        <div className="h-4 w-full max-w-md animate-pulse rounded bg-[var(--ga-surface-subtle)]" />
      </div>
      <div className="ga-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="h-4 w-1/3 animate-pulse rounded bg-[var(--ga-surface-subtle)]" />
        <div className="h-24 w-full animate-pulse rounded-xl bg-[var(--ga-surface-subtle)]" />
        <div className="flex gap-2">
          <div className="h-10 w-32 animate-pulse rounded-xl bg-[var(--ga-surface-subtle)]" />
          <div className="h-10 w-24 animate-pulse rounded-xl bg-[var(--ga-surface-subtle)]" />
        </div>
      </div>
      <div className="h-3 w-40 animate-pulse rounded bg-[var(--ga-surface-subtle)]" />
    </div>
  );
}

interface RouteErrorBoundaryProps {
  resetKey: string;
  children: ReactNode;
}

interface RouteErrorBoundaryState {
  error: Error | null;
}

const CHUNK_RELOAD_GUARD_KEY = 'chm_chunk_reload_attempted';

function isChunkLoadError(error: Error): boolean {
  const msg = error?.message || '';
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('not a valid JavaScript MIME type') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('ChunkLoadError') ||
    msg.includes('Loading chunk')
  );
}

function reloadForStaleChunk(): void {
  if (typeof window === 'undefined') return;
  const clearStaleAssetCaches =
    typeof caches !== 'undefined'
      ? caches
          .keys()
          .then((keys) =>
            Promise.all(
              keys
                .filter((k) => k.startsWith('chm-runtime-assets'))
                .map((k) => caches.delete(k)),
            ),
          )
          .catch(() => undefined)
      : Promise.resolve();
  void clearStaleAssetCaches.finally(() => {
    window.location.reload();
  });
}

class RouteErrorBoundary extends Component<RouteErrorBoundaryProps, RouteErrorBoundaryState> {
  state: RouteErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): RouteErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error): void {
    if (typeof window !== 'undefined' && isChunkLoadError(error)) {
      const alreadyReloaded = window.sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) === '1';
      if (!alreadyReloaded) {
        window.sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, '1');
        reloadForStaleChunk();
      }
    }
  }

  componentDidUpdate(prevProps: RouteErrorBoundaryProps): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error !== null) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      const chunkErr = isChunkLoadError(this.state.error);
      return (
        <div
          role="alert"
          className="mx-auto max-w-lg my-12 rounded-2xl border ga-border-strong ga-card p-6 text-center space-y-4"
        >
          <p className="text-sm font-semibold ga-text">
            {chunkErr
              ? 'A newer version of Certified Handmade was deployed. Please reload to continue.'
              : this.state.error.message}
          </p>
          <button
            type="button"
            onClick={() => {
              if (chunkErr && typeof window !== 'undefined') {
                window.sessionStorage.removeItem(CHUNK_RELOAD_GUARD_KEY);
                reloadForStaleChunk();
              } else {
                this.setState({ error: null });
              }
            }}
            className="ga-btn-primary inline-flex items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold min-h-[44px] cursor-pointer"
          >
            {chunkErr ? 'Reload App' : 'Retry'}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppRoutes() {
  const location = useLocation();
  const { t, locale } = useI18n();

  const [offlineReady, setOfflineReady] = useState(false);
  const [needRefresh, setNeedRefresh] = useState(false);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(
    () => typeof navigator === 'undefined' || navigator.onLine,
  );
  const updateSwRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  const [consentStatus, setConsentState] = useState<ConsentStatus>(() => getConsentStatus());
  const [bannerOpen, setBannerOpen] = useState<boolean>(() => getConsentStatus() === 'unset');
  // Do not block the first action with a modal. The tutorial stays one tap away in the header
  // and on /tutorial; it opens on demand instead of covering the onboarding card.
  const [tutorialOpen, setTutorialOpen] = useState(false);

  const SW_DISMISSED_KEY = 'chm_sw_update_dismissed';
  const SW_JUST_UPDATED_KEY = 'chm_sw_just_updated_at';
  const updateDismissedRef = useRef<boolean>(
    typeof sessionStorage !== 'undefined' && sessionStorage.getItem(SW_DISMISSED_KEY) === '1',
  );

  const isRecentlyUpdated = () => {
    try {
      const ts = Number(sessionStorage.getItem(SW_JUST_UPDATED_KEY) || '0');
      return ts > 0 && Date.now() - ts < 30_000;
    } catch {
      return false;
    }
  };

  const handleDismissUpdate = () => {
    updateDismissedRef.current = true;
    setUpdateDismissed(true);
    setNeedRefresh(false);
    try {
      sessionStorage.setItem(SW_DISMISSED_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    updateSwRef.current = registerSW({
      immediate: true,
      onOfflineReady() {
        setOfflineReady(true);
      },
      onNeedRefresh() {
        if (updateDismissedRef.current || isRecentlyUpdated()) return;
        setNeedRefresh(true);
      },
      onRegisteredSW(_swUrl, registration) {
        registrationRef.current = registration ?? null;
      },
    });
  }, []);

  // A skipWaiting service worker can take control without the prompt callback.
  // Only treat controller changes as an update when this page already had one.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const hadController = Boolean(navigator.serviceWorker.controller);
    const onChange = () => {
      if (!hadController || updateDismissedRef.current || isRecentlyUpdated()) return;
      setNeedRefresh(true);
    };
    navigator.serviceWorker.addEventListener('controllerchange', onChange);
    return () => navigator.serviceWorker.removeEventListener('controllerchange', onChange);
  }, []);

  // Long-lived tabs: re-check the service worker on focus/reconnect and every
  // minute so a deployment cannot stay unnoticed indefinitely.
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const check = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      void registrationRef.current?.update().catch(() => undefined);
    };
    const timer = window.setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
    };
  }, []);

  useEffect(() => {
    const sync = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);

  useEffect(() => {
    if (location.hash.toLowerCase() === '#privacypolicy') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [location.pathname, location.hash]);

  const handleApplyUpdate = async () => {
    if (!isOnline) {
      setUpdateError(t.pwa.siteUpdatedOffline);
      return;
    }
    setUpdating(true);
    setUpdateError(null);
    setNeedRefresh(false);
    try {
      sessionStorage.setItem(SW_JUST_UPDATED_KEY, String(Date.now()));
      sessionStorage.removeItem(SW_DISMISSED_KEY);
    } catch {
      // ignore storage errors
    }
    try {
      await resetPwaAndReload();
    } catch {
      try {
        if (updateSwRef.current) {
          await updateSwRef.current(true);
          return;
        }
      } catch {
        // fall through to the visible error
      }
      setUpdateError(t.pwa.siteUpdatedError);
      setUpdating(false);
    }
  };

  const handleAcceptConsent = () => {
    setConsentStatus('accepted', locale);
    setConsentState('accepted');
    setBannerOpen(false);
  };

  const handleRejectConsent = () => {
    setConsentStatus('rejected');
    setConsentState('rejected');
    setBannerOpen(false);
  };

  const handleResetConsent = () => {
    resetConsentStatus();
    setConsentState('unset');
    setBannerOpen(true);
  };

  const handleSkipTutorial = () => {
    markInteractiveTutorialSeen('skipped');
    setTutorialOpen(false);
  };

  const handleCompleteTutorial = () => {
    markInteractiveTutorialSeen('completed');
    setTutorialOpen(false);
  };

  const handleOpenTutorial = () => {
    setTutorialOpen(true);
  };

  const privacyElement = (
    <PrivacyPolicyPage
      consentStatus={consentStatus}
      onAcceptConsent={handleAcceptConsent}
      onRejectConsent={handleRejectConsent}
      onResetConsent={handleResetConsent}
      onOpenBanner={() => setBannerOpen(true)}
    />
  );

  const isHashPrivacyRoute = location.hash.toLowerCase() === '#privacypolicy';
  const isHashProofRoute =
    location.hash.includes('proof=') ||
    location.hash.startsWith('#45:') ||
    location.hash.startsWith('#45%3A') ||
    location.hash.startsWith('#45%3a') ||
    (location.hash.length > 40 && !isHashPrivacyRoute && location.hash !== '#create');

  return (
    <>
      <Ps3WaveBackground />
      <SeoHead />

      <RouteErrorBoundary resetKey={location.pathname}>
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
            <Route
              element={
                <Layout
                  offlineReady={offlineReady}
                  onOpenCookieSettings={() => setBannerOpen(true)}
                  onOpenTutorial={handleOpenTutorial}
                  bannerOpen={bannerOpen && !tutorialOpen}
                />
              }
            >
              <Route
                path="/"
                element={
                  isHashPrivacyRoute ? (
                    privacyElement
                  ) : isHashProofRoute ? (
                    <VerifyCertificatePage />
                  ) : (
                    <HomePage />
                  )
                }
              />
              <Route path="/privacypolicy" element={privacyElement} />
              <Route
                path="/tutorial"
                element={<TutorialPage onOpenInteractiveTutorial={handleOpenTutorial} />}
              />
              <Route path="/create" element={<CreateCertificatePage />} />
              <Route path="/qr-studio" element={<Navigate to="/create?mode=studio" replace />} />
              <Route path="/verify" element={<VerifyCertificatePage />} />
              {collectEnabled && <Route path="/collect" element={<CollectPage />} />}
              <Route path="/p" element={<VerifyCertificatePage />} />
              <Route path="/v" element={<VerifyCertificatePage />} />
              <Route path="/V" element={<VerifyCertificatePage />} />
              <Route path="/n/:nostrId" element={<VerifyCertificatePage />} />
              <Route path="/N/:nostrId" element={<VerifyCertificatePage />} />
              <Route path="/scanner" element={<ScannerPage />} />
              <Route path="/keys" element={<KeysPage />} />
              <Route path="/devices" element={<DevicesPage />} />
              <Route path="/vault" element={<VaultPage />} />
              {/* /storage is the explicit "everything about storage" surface:
                  it shows the full panels in both modes instead of redirecting
                  Simple Mode to the Drive-only vault view. */}
              <Route path="/storage" element={<VaultPage focusStorage />} />
              <Route path="/exchange" element={<ExchangePage />} />
              <Route path="/gallerydeck" element={<GalleryDeckPage />} />
              <Route path="/docs" element={<DocsPage />} />
              <Route path="/spec" element={<DocsPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/changelog" element={<ChangelogPage />} />
              <Route path="/accessibility" element={<AccessibilityPage />} />
              <Route path="/privacy" element={<Navigate to="/privacypolicy" replace />} />
              <Route path="/offline" element={<OfflinePage />} />
              {/* Unknown paths keep a real "not found" page instead of silently
                  redirecting home, so typos stay visible. */}
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </Suspense>
      </RouteErrorBoundary>

      <SiteUpdateBanner
        open={needRefresh && !updateDismissed}
        updating={updating}
        online={isOnline}
        error={updateError}
        onUpdate={() => void handleApplyUpdate()}
        onLater={handleDismissUpdate}
      />

      <CookieConsentBanner
        open={bannerOpen && !tutorialOpen}
        status={consentStatus}
        onAccept={handleAcceptConsent}
        onReject={handleRejectConsent}
        onClose={() => setBannerOpen(false)}
      />

      {tutorialOpen && (
        <RouteErrorBoundary resetKey="interactive-tutorial">
          <Suspense fallback={null}>
            <InteractiveTutorialModal
              open={tutorialOpen}
              onSkip={handleSkipTutorial}
              onComplete={handleCompleteTutorial}
            />
          </Suspense>
        </RouteErrorBoundary>
      )}
    </>
  );
}

export function App() {
  return (
    <I18nProvider>
      <PreferencesProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </PreferencesProvider>
    </I18nProvider>
  );
}

export default App;
