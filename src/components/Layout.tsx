import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Archive,
  BookOpen,
  Cloud,
  ExternalLink,
  FileSignature,
  Gamepad2,
  Code2,
  Globe,
  HardDriveDownload,
  Heart,
  HelpCircle,
  KeyRound,
  Mail,
  Menu,
  ScanSearch,
  Share2,
  ShieldCheck,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { listAuthorKeys } from '../core/storage/keyStore';
import type { AuthorKeyRecord } from '../core/storage/keyStore';
import { isLowBandwidthMode, setLowBandwidthPreference } from '../core/network/lowBandwidth';
import { useAccessibleModal } from '../hooks/useAccessibleModal';
import { LOCALE_OPTIONS, useI18n } from '../i18n/context';
import type { Locale } from '../i18n/context';
import { useAppPreferences } from './useAppPreferences';
import { OfficialSocialLinks } from './OfficialLinks';
import { ModeToggle } from './ui/ModeToggle';
import { ThemeToggle } from './ui/ThemeToggle';

// The contact form (and its Formspree helpers) is only needed once the user
// opens it, so it is split out of the layout's initial bundle.
const ContactDialog = lazy(() =>
  import('./contact/ContactDialog').then((m) => ({ default: m.ContactDialog })),
);

interface LayoutProps {
  offlineReady: boolean;
  onOpenCookieSettings: () => void;
  onOpenTutorial?: () => void;
  bannerOpen?: boolean;
}

const GITHUB_PROFILE_URL = 'https://github.com/cert0handmade';
const GITHUB_REPO_URL = 'https://github.com/cert0handmade/certified-handmade-provenance';
const SPONSOR_URL = 'https://www.yomiplush.dev/sponsor';

export function Layout({
  offlineReady,
  onOpenCookieSettings,
  onOpenTutorial,
  bannerOpen = false,
}: LayoutProps) {
  const { t, locale, setLocale } = useI18n();
  const { isAdvanced } = useAppPreferences();
  const location = useLocation();
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [authorKeys, setAuthorKeys] = useState<AuthorKeyRecord[]>([]);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [contactMounted, setContactMounted] = useState(false);
  const [routeAnnouncement, setRouteAnnouncement] = useState('');
  const mainRef = useRef<HTMLElement | null>(null);
  const prevPathnameRef = useRef<string>(location.pathname);
  const changelogDialogRef = useAccessibleModal(changelogOpen, () => setChangelogOpen(false));

  useEffect(() => {
    if (prevPathnameRef.current === location.pathname) return;
    prevPathnameRef.current = location.pathname;
    const timer = window.setTimeout(() => {
      const mainEl = mainRef.current;
      if (mainEl) {
        const heading = mainEl.querySelector<HTMLElement>('h1');
        if (heading) {
          if (!heading.hasAttribute('tabindex')) {
            heading.setAttribute('tabindex', '-1');
          }
          heading.focus({ preventScroll: false });
        } else {
          mainEl.focus({ preventScroll: false });
        }
      }
      setRouteAnnouncement(`${t.a11y.routeAnnouncePrefix} ${document.title}`);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [location.pathname, t.a11y.routeAnnouncePrefix]);

  const refreshKeysStatus = useCallback(() => {
    void listAuthorKeys()
      .then((keys) => setAuthorKeys(keys))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!isAdvanced) return;
    refreshKeysStatus();
    const onKeysUpdated = () => refreshKeysStatus();
    window.addEventListener('chm-keys-updated', onKeysUpdated);
    return () => {
      window.removeEventListener('chm-keys-updated', onKeysUpdated);
    };
  }, [isAdvanced, location.pathname, refreshKeysStatus]);

  const cockpitLinkClass = ({ isActive }: { isActive: boolean }) =>
    `chm-link-dynamic inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 sm:px-3 py-1.5 text-xs font-medium min-h-[36px] shrink-0 ${
      isActive
        ? 'bg-[var(--ga-accent-soft)] text-[var(--ga-accent-hover)] border ga-border-strong'
        : 'ga-text-secondary hover:bg-[var(--ga-accent-soft)] hover:text-[var(--ga-text)] border border-transparent'
    }`;

  const cockpitNavItems = [
    { to: '/gallerydeck', label: t.galleryDeck.navItem, icon: Gamepad2, testId: 'cockpit-gallerydeck-link' },
    { to: '/keys', label: t.minimal.nav.myKeysItem, icon: KeyRound, testId: 'cockpit-keys-link' },
    { to: '/create', label: t.minimal.nav.createShort, icon: FileSignature, testId: 'cockpit-create-link' },
    { to: '/verify', label: t.minimal.nav.verifyShort, icon: ShieldCheck, testId: 'cockpit-verify-link' },
    { to: '/scanner', label: t.a11y.navScanner, icon: ScanSearch, testId: 'cockpit-scanner-link' },
    { to: '/exchange', label: t.minimal.nav.keyExchangeItem, icon: Share2, testId: 'cockpit-exchange-link' },
    { to: '/storage', label: t.nextGen.navStorage, icon: Cloud, testId: 'cockpit-storage-link' },
    { to: '/vault', label: t.vault.navItem, icon: Archive, testId: 'cockpit-vault-link' },
    { to: '/devices', label: t.devices.navItem, icon: Smartphone, testId: 'cockpit-devices-link' },
    { to: '/spec', label: t.simple.header.specNavLabel, icon: BookOpen, testId: 'cockpit-spec-link' },
    { to: '/offline', label: t.simple.header.offlineNavLabel, icon: HardDriveDownload, testId: 'cockpit-offline-link' },
  ];

  const primaryKey = authorKeys[0] ?? null;
  const [liteMode, setLiteMode] = useState<boolean>(() => isLowBandwidthMode());
  const [navExpanded, setNavExpanded] = useState(false);

  const handleToggleLiteMode = useCallback(() => {
    const next = !liteMode;
    setLiteMode(setLowBandwidthPreference(next ? 'on' : 'off'));
  }, [liteMode]);

  return (
    <div
      className={`relative z-10 min-h-screen flex flex-col bg-transparent ga-text ${bannerOpen ? 'pb-52 sm:pb-40' : ''}`}
    >
      <a
        href="#main-content"
        data-testid="skip-to-main-link"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus:z-[100] focus:rounded-xl focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold ga-btn-primary shadow-lg"
      >
        {t.a11y.skipToMain}
      </a>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {routeAnnouncement}
      </div>
      <header className="relative z-40 ga-header pt-[env(safe-area-inset-top)] xl:sticky xl:top-0">
        <div className="mx-auto max-w-5xl px-3 sm:px-6">
          {/* Primary Header Bar: max 3 visual groups in Simple Mode (Brand, Mode Pill, Language) */}
          <div className="flex min-h-14 sm:min-h-16 items-center justify-between gap-2 min-w-0 py-1.5">
            <Link
              to="/"
              aria-label={t.appName}
              data-testid="header-brand-link"
              className="flex items-center gap-2 sm:gap-2.5 ga-text font-semibold tracking-tight min-w-0 min-h-[40px] py-1 shrink-0"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 64 64"
                fill="none"
                aria-hidden="true"
                className="h-7 w-7 rounded-md shrink-0"
              >
                <rect x="4" y="4" width="56" height="56" rx="10" fill="var(--ga-accent)" />
                <rect
                  x="10"
                  y="10"
                  width="44"
                  height="44"
                  rx="6"
                  stroke="#FAF9F6"
                  strokeWidth="2.5"
                  strokeOpacity="0.85"
                />
                <path
                  d="M21 41L25.5 27.5L39 18L44.5 23.5L35 37L21 41Z"
                  stroke="#FAF9F6"
                  strokeWidth="2.8"
                  strokeLinejoin="round"
                  fill="#FAF9F6"
                  fillOpacity="0.18"
                />
                <circle cx="34.5" cy="27.5" r="2.2" fill="#FAF9F6" />
              </svg>
              <span className="hidden sm:inline text-base ga-text tracking-tight truncate">
                {t.appName}
              </span>
            </Link>

            <div className="flex flex-wrap justify-end items-center gap-1.5 sm:gap-2.5 md:shrink-0 min-w-0">
              {!isOnline && (
                <span
                  role="status"
                  title={t.pwa.offlineBadge}
                  className="inline-flex items-center gap-1.5 rounded-full border ga-status-warning px-2 sm:px-2.5 py-1 text-xs font-medium min-h-[34px]"
                >
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden md:inline">{t.pwa.offlineBadge}</span>
                </span>
              )}

              <ModeToggle compact testId="header-mode-toggle" />

              {onOpenTutorial && (
                <button
                  type="button"
                  onClick={onOpenTutorial}
                  data-testid="header-tutorial-btn"
                  aria-label={t.interactiveTutorial.headerButtonTooltip}
                  title={t.interactiveTutorial.headerButtonTooltip}
                  className="ga-btn-secondary inline-flex items-center justify-center rounded-full h-[38px] w-[38px] sm:h-[40px] sm:w-[40px] shrink-0 transition-colors cursor-pointer"
                >
                  <HelpCircle className="h-4 w-4 text-[var(--ga-accent)]" aria-hidden="true" />
                </button>
              )}

              <div className="relative inline-flex items-center shrink-0">
                <Globe
                  className="h-3.5 w-3.5 ga-text-muted pointer-events-none absolute start-2.5"
                  aria-hidden="true"
                />
                <select
                  aria-label={t.simple.header.languageAria}
                  value={locale}
                  onChange={(e) => setLocale(e.target.value as Locale)}
                  data-testid="lang-select"
                  className="appearance-none rounded-full ga-btn-secondary w-auto max-w-[112px] sm:max-w-[144px] whitespace-nowrap ps-7 pe-6 py-1.5 text-xs sm:text-sm font-medium transition-colors min-h-[38px] sm:min-h-[40px] cursor-pointer"
                >
                  {LOCALE_OPTIONS.map((opt) => (
                    <option
                      key={opt.code}
                      value={opt.code}
                      className="bg-[var(--ga-surface-solid)] text-[var(--ga-text)]"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute end-2 text-[10px] ga-text-muted"
                >
                  ▾
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Simple Mode Navigation: same second-row pattern as Advanced, no duplicate top links */}
        {!isAdvanced && (
          <div data-testid="simple-nav-bar" className="border-t ga-border bg-[var(--ga-surface-subtle)]">
            <nav
              aria-label={t.a11y.primaryNavAria}
              data-testid="primary-4-pillar-nav"
              className="mx-auto max-w-5xl px-3 sm:px-6 py-1.5 flex flex-nowrap md:flex-wrap items-center gap-1 overflow-x-auto chm-no-scrollbar min-w-0"
            >
              <NavLink
                to="/gallerydeck"
                className={({ isActive }) =>
                  cockpitLinkClass({ isActive: isActive || location.pathname === '/' })
                }
                aria-current={
                  location.pathname === '/gallerydeck' || location.pathname === '/'
                    ? 'page'
                    : undefined
                }
                data-testid="nav-pillar-gallerydeck"
              >
                <Gamepad2 className="h-3.5 w-3.5 text-[var(--ga-accent)] shrink-0" aria-hidden="true" />
                <span>{t.galleryDeck.navItem}</span>
              </NavLink>
              <NavLink to="/verify" className={cockpitLinkClass} data-testid="nav-pillar-verify">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--ga-accent)] shrink-0" aria-hidden="true" />
                <span>{t.a11y.navVerify}</span>
              </NavLink>
              <NavLink to="/keys" className={cockpitLinkClass} data-testid="nav-pillar-keys-exchange">
                <KeyRound className="h-3.5 w-3.5 text-[var(--ga-accent)] shrink-0" aria-hidden="true" />
                <span>{t.a11y.navKeysExchange}</span>
              </NavLink>
            </nav>
          </div>
        )}

        {/* Advanced Mode Unfolded Cockpit Bar & Live Status Ribbon */}
        {isAdvanced && (
          <div
            data-testid="advanced-cockpit-bar"
            className="border-t ga-border bg-[var(--ga-surface-subtle)]"
          >
            <div className="mx-auto max-w-5xl px-3 sm:px-6 py-1.5 sm:py-2 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0 py-0.5">
                <nav
                  aria-label={t.a11y.advancedNavAria}
                  data-testid="cockpit-nav"
                  className="flex flex-wrap items-center gap-1 min-w-0"
                >
                  {/* Wide screens: every destination inline. */}
                  <span className="hidden lg:contents">
                    {cockpitNavItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          data-testid={item.testId}
                          className={cockpitLinkClass}
                        >
                          <Icon className="h-3.5 w-3.5 text-[var(--ga-accent)] shrink-0" aria-hidden="true" />
                          <span>{item.label}</span>
                        </NavLink>
                      );
                    })}
                  </span>

                  {/* Narrow screens: the four primary destinations plus an
                      explicit expander, so nothing is hidden without a cue. */}
                  <span className="lg:hidden contents">
                    {cockpitNavItems.slice(0, 4).map((item) => {
                      const Icon = item.icon;
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          data-testid={item.testId}
                          className={cockpitLinkClass}
                        >
                          <Icon className="h-3.5 w-3.5 text-[var(--ga-accent)] shrink-0" aria-hidden="true" />
                          <span>{item.label}</span>
                        </NavLink>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setNavExpanded((open) => !open)}
                      aria-expanded={navExpanded}
                      aria-controls="cockpit-nav-more"
                      data-testid="cockpit-nav-more-btn"
                      className={cockpitLinkClass({ isActive: false })}
                    >
                      <Menu className="h-3.5 w-3.5 text-[var(--ga-accent)] shrink-0" aria-hidden="true" />
                      <span>
                        {navExpanded
                          ? locale === 'ja'
                            ? '閉じる'
                            : 'Less'
                          : `${locale === 'ja' ? 'もっと見る' : 'More'} (+${cockpitNavItems.length - 4})`}
                      </span>
                    </button>
                    {navExpanded && (
                      <span
                        id="cockpit-nav-more"
                        data-testid="cockpit-nav-more-panel"
                        className="flex w-full flex-wrap items-center gap-1 pt-1"
                      >
                        {cockpitNavItems.slice(4).map((item) => {
                          const Icon = item.icon;
                          return (
                            <NavLink
                              key={item.to}
                              to={item.to}
                              data-testid={item.testId}
                              className={cockpitLinkClass}
                              onClick={() => setNavExpanded(false)}
                            >
                              <Icon className="h-3.5 w-3.5 text-[var(--ga-accent)] shrink-0" aria-hidden="true" />
                              <span>{item.label}</span>
                            </NavLink>
                          );
                        })}
                      </span>
                    )}
                  </span>
                </nav>

                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <a
                    href={GITHUB_PROFILE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="header-github-link"
                    className="inline-flex items-center justify-center rounded-lg ga-btn-secondary px-2.5 py-1.5 text-xs font-medium min-h-[34px] shrink-0 whitespace-nowrap"
                  >
                    GitHub
                  </a>
                  <a
                    href={SPONSOR_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="header-sponsor-link"
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-400/35 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-200 hover:bg-rose-500/20 min-h-[34px] shrink-0 whitespace-nowrap"
                  >
                    <Heart className="h-3 w-3 fill-rose-400/30" aria-hidden="true" />
                    <span>Sponsor</span>
                  </a>
                </div>
              </div>

              <div
                data-testid="advanced-status-ribbon"
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-1.5 border-t ga-border text-[11px] font-mono ga-text-muted min-w-0"
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 min-w-0">
                  <span data-testid="ribbon-active-key" className="truncate max-w-full">
                    {t.simple.header.activeKeyLabel}:{' '}
                    <strong className="ga-text font-semibold">
                      {primaryKey
                        ? `${primaryKey.label} (${primaryKey.fingerprintShort})`
                        : t.simple.header.noKeyYet}
                    </strong>
                  </span>
                  <span data-testid="ribbon-key-count" className="whitespace-nowrap">
                    {authorKeys.length} {t.simple.header.storedKeysCount}
                  </span>
                </div>
                <span
                  className="inline-flex items-center gap-1.5 whitespace-nowrap"
                  title={
                    locale === 'ja'
                      ? '署名と検証はオフラインでできます。新しい QR の発行・開封だけネットが必要です。'
                      : 'Signing and verification work offline. Only issuing or opening a new QR needs the network.'
                  }
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isOnline ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                    aria-hidden="true"
                  />
                  <span>
                    {offlineReady || !isOnline
                      ? t.simple.header.offlineReadyLabel
                      : t.pwa.onlineReadyBadge}
                    <span className="sr-only">
                      {locale === 'ja'
                        ? '（署名と検証のみ。QR の発行にはネットが必要）'
                        : ' (signing and verification only; QR issuance needs the network)'}
                    </span>
                  </span>
                </span>
              </div>
            </div>
          </div>
        )}

      </header>

      <main
        id="main-content"
        ref={mainRef}
        tabIndex={-1}
        className="flex-1 mx-auto w-full max-w-5xl px-4 sm:px-6 py-6 sm:py-10 min-w-0 focus:outline-none"
      >
        <div
          // Keying on mode remounted the route subtree and discarded unsaved
          // form state (e.g. a /create draft) whenever the user switched
          // Simple <-> Advanced. Keep the enter animation scoped to pathname
          // changes so in-page state survives the toggle.
          key={location.pathname}
          className="chm-page-enter motion-reduce:animate-none min-w-0 w-full"
        >
          <Outlet />
        </div>
      </main>

      <footer className="border-t ga-border ga-header pt-6 pb-4 text-[11px] sm:text-xs ga-text-muted">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div
            data-testid="footer-grid"
            className="grid min-w-0 gap-7 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)_minmax(0,1.1fr)]"
          >
            <nav aria-label={t.footer.productAria} className="min-w-0 space-y-2.5">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] ga-text">
                {t.footer.productTitle}
              </h2>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-1">
                <li>
                  <Link
                    to="/tutorial"
                    className="inline-flex min-h-[38px] items-center py-0.5 transition-colors hover:text-[var(--ga-text)]"
                  >
                    {t.tutorial.navLabel}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/storage"
                    className="inline-flex min-h-[38px] items-center py-0.5 transition-colors hover:text-[var(--ga-text)]"
                  >
                    {t.nextGen.navStorage}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/docs"
                    data-testid="footer-techdocs-link"
                    className="inline-flex min-h-[38px] items-center py-0.5 transition-colors hover:text-[var(--ga-text)]"
                  >
                    {t.footer.technicalDocs}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/docs#self-hosting"
                    data-testid="footer-selfhost-link"
                    className="inline-flex min-h-[38px] items-center py-0.5 transition-colors hover:text-[var(--ga-text)]"
                  >
                    {t.minimal.nav.selfHostingItem}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/about"
                    data-testid="footer-about-link"
                    className="inline-flex min-h-[38px] items-center py-0.5 transition-colors hover:text-[var(--ga-text)]"
                  >
                    {locale === 'ja' ? '運営者 / About' : 'About'}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/terms"
                    data-testid="footer-terms-link"
                    className="inline-flex min-h-[38px] items-center py-0.5 transition-colors hover:text-[var(--ga-text)]"
                  >
                    {locale === 'ja' ? '利用規約' : 'Terms'}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/privacypolicy"
                    data-testid="footer-privacy-link"
                    className="inline-flex min-h-[38px] items-center py-0.5 transition-colors hover:text-[var(--ga-text)]"
                  >
                    {t.nav.privacy}
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setChangelogOpen(true)}
                    data-testid="footer-changelog-btn"
                    className="inline-flex min-h-[38px] cursor-pointer items-center py-0.5 transition-colors hover:text-[var(--ga-text)]"
                  >
                    {t.a11y.changelogLabel}
                  </button>
                </li>
                <li>
                  <Link
                    to="/devices"
                    data-testid="footer-devices-link"
                    className="inline-flex min-h-[38px] items-center py-0.5 transition-colors hover:text-[var(--ga-text)]"
                  >
                    {locale === 'ja' ? 'デバイス同期' : 'Devices'}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/accessibility"
                    data-testid="footer-accessibility-link"
                    className="inline-flex min-h-[38px] items-center py-0.5 transition-colors hover:text-[var(--ga-text)]"
                  >
                    {locale === 'ja' ? 'アクセシビリティ' : 'Accessibility'}
                  </Link>
                </li>
                <li className="col-span-2 sm:col-span-1">
                  <a
                    href={GITHUB_PROFILE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="footer-github-link"
                    className="inline-flex min-h-[38px] items-center gap-1.5 py-0.5 transition-colors hover:text-[var(--ga-text)]"
                  >
                    <Code2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>GitHub</span>
                    <ExternalLink className="h-3 w-3 shrink-0 opacity-60" aria-hidden="true" />
                  </a>
                </li>
              </ul>
            </nav>

            <div className="min-w-0 space-y-2.5">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] ga-text">
                {t.footer.communityTitle}
              </h2>
              <OfficialSocialLinks />
              <p className="text-[10px] ga-text-muted">{t.footer.socialHint}</p>
            </div>

            <div
              data-testid="footer-brand-block"
              className="min-w-0 space-y-3 sm:col-span-2 sm:flex sm:flex-col sm:items-end sm:text-right lg:col-span-1 lg:self-start"
            >
              <Link
                to="/"
                aria-label={t.appName}
                className="inline-flex min-h-[36px] items-center gap-2 ga-text font-semibold tracking-tight"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 64 64"
                  fill="none"
                  aria-hidden="true"
                  className="h-6 w-6 shrink-0 rounded-md"
                >
                  <rect x="4" y="4" width="56" height="56" rx="10" fill="var(--ga-accent)" />
                  <rect
                    x="10"
                    y="10"
                    width="44"
                    height="44"
                    rx="6"
                    stroke="#FAF9F6"
                    strokeWidth="2.5"
                    strokeOpacity="0.85"
                  />
                  <path
                    d="M21 41L25.5 27.5L39 18L44.5 23.5L35 37L21 41Z"
                    stroke="#FAF9F6"
                    strokeWidth="2.8"
                    strokeLinejoin="round"
                    fill="#FAF9F6"
                    fillOpacity="0.18"
                  />
                  <circle cx="34.5" cy="27.5" r="2.2" fill="#FAF9F6" />
                </svg>
                <span className="min-w-0 truncate text-sm">{t.appName}</span>
              </Link>

              <p className="max-w-xs leading-relaxed ga-text-secondary">{t.footer.tagline}</p>

              <span
                className="inline-flex items-center gap-1.5 rounded-full border ga-border-strong ga-surface-subtle px-2.5 py-1 text-[10px] font-medium ga-text-secondary"
                title={
                  locale === 'ja'
                    ? '署名と検証はオフラインで完結します。新しい QR の発行・開封のみネットが必要です。'
                    : 'Signing and verification run offline. Only issuing or opening a new QR needs the network.'
                }
              >
                <ShieldCheck className="h-3 w-3 shrink-0 ga-text-accent" aria-hidden="true" />
                <span>{t.pwa.localOnlyPill}</span>
                <span className="sr-only">
                  {locale === 'ja'
                    ? '（QR の発行・開封のみネットが必要）'
                    : ' (QR issuance and opening need the network)'}
                </span>
              </span>

              <div className="flex flex-wrap items-center gap-2 pt-0.5 sm:justify-end">
                <a
                  href={SPONSOR_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="footer-sponsor-link"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-500/20 dark:text-rose-200"
                >
                  <Heart className="h-3.5 w-3.5 fill-rose-400/30" aria-hidden="true" />
                  <span>Sponsor</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setContactMounted(true);
                    setContactOpen(true);
                  }}
                  data-testid="footer-contact-btn"
                  aria-label={t.contact.navLabel}
                  aria-haspopup="dialog"
                  aria-expanded={contactOpen}
                  className="ga-btn-secondary inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors"
                >
                  <Mail className="h-3.5 w-3.5 text-[var(--ga-accent)]" strokeWidth={2.2} aria-hidden="true" />
                  <span>{t.contact.navLabel}</span>
                </button>
              </div>
            </div>
          </div>

          <div
            data-testid="footer-legal-row"
            className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t ga-border pt-3"
          >
            <p className="font-medium ga-text-secondary" data-testid="footer-version-text">
              {t.footer.copyright} · v1.19.0
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[10px]">{t.footer.localFirst}</span>
              <ThemeToggle compact />
              <button
                type="button"
                onClick={handleToggleLiteMode}
                aria-pressed={liteMode}
                data-testid="footer-lite-mode-toggle"
                className="min-h-[36px] cursor-pointer py-1 transition-colors hover:text-[var(--ga-text)]"
                title={t.a11y.liteModeTooltip}
              >
                {liteMode ? t.a11y.liteModeOn : t.a11y.liteModeOff}
              </button>
              <a
                href="/lite"
                data-testid="footer-lite-page-link"
                className="inline-flex min-h-[36px] items-center py-1 transition-colors hover:text-[var(--ga-text)]"
              >
                {t.a11y.liteHtmlLabel}
              </a>
              <button
                type="button"
                onClick={onOpenCookieSettings}
                data-testid="footer-cookie-settings"
                className="min-h-[36px] cursor-pointer py-1 transition-colors hover:text-[var(--ga-text)]"
              >
                {t.nav.cookieSettings}
              </button>
            </div>
          </div>
        </div>
      </footer>

      {contactMounted && (
        <Suspense fallback={null}>
          <ContactDialog open={contactOpen} onClose={() => setContactOpen(false)} />
        </Suspense>
      )}

      {changelogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="changelog-modal-title"
          data-testid="changelog-modal"
          className="fixed inset-0 z-[75] flex items-center justify-center bg-[#041226]/82 backdrop-blur-md p-4"
        >
          <button
            type="button"
            tabIndex={-1}
            aria-label={t.a11y.closeLabel}
            onClick={() => setChangelogOpen(false)}
            className="fixed inset-0 cursor-default"
          />
          <div
            ref={changelogDialogRef}
            tabIndex={-1}
            className="relative z-10 w-full max-w-lg max-h-[82vh] overflow-y-auto rounded-2xl border border-sky-400/35 bg-gradient-to-b from-[#071c38]/95 to-[#041328]/98 text-sky-50 shadow-[0_24px_80px_rgba(3,18,42,0.75)] p-5 sm:p-6 space-y-4 focus:outline-none"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h2 id="changelog-modal-title" className="text-base font-bold text-white">
                  {t.a11y.changelogLabel}
                </h2>
                <Link
                  to="/changelog"
                  onClick={() => setChangelogOpen(false)}
                  className="text-xs text-sky-300 underline underline-offset-4 hover:text-white"
                >
                  {locale === 'ja' ? '専用ページで開く' : 'Open /changelog'}
                </Link>
              </div>
              <button
                type="button"
                onClick={() => setChangelogOpen(false)}
                aria-label={t.a11y.closeLabel}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-sky-900/60 hover:bg-sky-800/80 text-sky-100 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4 text-xs leading-relaxed">
              <div className="rounded-xl border border-sky-400/35 bg-sky-950/40 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-sky-200">v1.6.0</span>
                  <span className="text-[11px] text-sky-200/70">2026-12-03</span>
                </div>
                <ul className="list-disc pl-4 space-y-1 text-sky-100/95">
                  {locale === 'ja' ? (
                    <>
                      <li>公式配布を Web/PWA とソースコードのみに変更し、デスクトップ用バイナリ・Standalone 版を廃止</li>
                      <li>ソース専用リリースに移行（タグではリリースノートのみ公開、GitHub の自動ソースアーカイブを配布）</li>
                      <li>セルフホスト用インストーラを強化（ステージング検証・原子的切替・失敗時ロールバック）し、/docs#self-hosting を追加</li>
                      <li>セルフホスト先の Google Drive 同期は独自 OAuth クライアント ID が必要。ローカル署名・検証は従来どおり</li>
                    </>
                  ) : (
                    <>
                      <li>Official distribution is now Web/PWA + source only; desktop binaries and the Standalone Edition are discontinued</li>
                      <li>Source-only releases publish notes only; GitHub's automatic source archives are the only downloads</li>
                      <li>Hardened source installer (staged validation, atomic activation, rollback on failure) and new /docs#self-hosting guidance</li>
                      <li>Google Drive sync on self-hosted origins needs your own OAuth Client ID; local signing and verification are unchanged</li>
                    </>
                  )}
                </ul>
              </div>

              <div className="rounded-xl border border-sky-400/25 bg-sky-950/30 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-sky-300">v1.5.0</span>
                  <span className="text-[11px] text-sky-200/70">2026-12-02</span>
                </div>
                <ul className="list-disc pl-4 space-y-1 text-sky-100/95">
                  {locale === 'ja' ? (
                    <>
                      <li>セルフホスト用ワンコマンドインストーラ（scripts/selfhost.sh）と依存ゼロの静的サーバーを追加</li>
                      <li>フッターにお問い合わせフォーム（Formspree）を追加（多言語バリデーション・アクセシビリティ対応）</li>
                      <li>公式リンクと JSON-LD を cert0handmade の GitHub アカウントと新しい SNS チャンネルに更新</li>
                      <li>GalleryDeck の復元時に署名証明が欠落し、検証で「未署名」に戻ってしまう問題を修正</li>
                    </>
                  ) : (
                    <>
                      <li>Added a one-command self-hosted installer (scripts/selfhost.sh) with a zero-dependency static server</li>
                      <li>Added a footer contact form (Formspree) with localized validation and accessibility coverage</li>
                      <li>Official links and JSON-LD now point to the cert0handmade GitHub account and the new social channels</li>
                      <li>Fixed GalleryDeck restores dropping the signed proof, so restored artwork verifies again</li>
                    </>
                  )}
                </ul>
              </div>

              <div className="rounded-xl border border-sky-400/25 bg-sky-950/30 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-sky-300">v1.3.2</span>
                  <span className="text-[11px] text-sky-200/70">2026-11-28</span>
                </div>
                <ul className="list-disc pl-4 space-y-1 text-sky-100/95">
                  {locale === 'ja' ? (
                    <>
                      <li>公開鍵交換（/exchange）の仕様・セキュリティ注意点（指紋の別経路確認）をドキュメントに追記</li>
                      <li>SNS（X・Instagram・Bluesky 等）での再圧縮によりピクセル一致が外れる点を「制限事項」に明記</li>
                      <li>CodeQL セキュリティ解析・Dependabot 自動更新を導入し、CI を最小権限化</li>
                      <li>コントリビューションガイド（13言語の翻訳手順）・Issue テンプレート・CHANGELOG を追加</li>
                    </>
                  ) : (
                    <>
                      <li>Documented the /exchange protocol and security notes (out-of-band fingerprint checks)</li>
                      <li>Clarified that social media re-compression (X, Instagram, Bluesky, etc.) breaks exact pixel-hash matches</li>
                      <li>Added CodeQL security analysis, Dependabot updates, and least-privilege CI permissions</li>
                      <li>Added a contributing guide (13-language translation steps), issue templates, and CHANGELOG</li>
                    </>
                  )}
                </ul>
              </div>

              <div className="rounded-xl border border-sky-400/25 bg-sky-950/30 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-sky-300">v1.3.1</span>
                  <span className="text-[11px] text-sky-200/70">2026-11-28</span>
                </div>
                <ul className="list-disc pl-4 space-y-1 text-sky-100/95">
                  {locale === 'ja' ? (
                    <>
                      <li>ローカル完結の公開鍵交換ページ（/exchange・@yomiplush/chm-exchange 統合）を追加</li>
                      <li>鍵バックアップ（.chkey.json）の非破壊・復元乾式チェック（Verify Backup Only）を整備</li>
                      <li>独立実装者向けの固定テストベクタ（Protocol v1/v2/v3・.chmevidence）と CLI 自動検証を追加</li>
                      <li>絵師さん向け SNS 運用ガイド（docs/SNS-WORKFLOW.md）と CI / Release 自動化を強化</li>
                    </>
                  ) : (
                    <>
                      <li>Integrated local-first public key exchange (/exchange via @yomiplush/chm-exchange)</li>
                      <li>Verified non-mutating .chkey.json backup dry-run check (Verify Backup Only)</li>
                      <li>Added independent fixed test vectors (Protocol v1/v2/v3 & .chmevidence) with Vitest & CLI verification</li>
                      <li>Added artist SNS workflow guide (docs/SNS-WORKFLOW.md) and expanded CI & Release automation</li>
                    </>
                  )}
                </ul>
              </div>

              <div className="rounded-xl border border-sky-400/25 bg-sky-950/30 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-sky-300">v1.2.0</span>
                  <span className="text-[11px] text-sky-200/60">2026-11-26</span>
                </div>
                <ul className="list-disc pl-4 space-y-1 text-sky-100/90">
                  {locale === 'ja' ? (
                    <>
                      <li>シンプル版マイ鍵管理（初回起動時のマイ鍵ファースト導線）を追加</li>
                      <li>GalleryDeck に作品情報入力＋QR位置プレビュー調整の別レイヤーポップアップ（#create）を追加</li>
                      <li>スマホカメラで確実に読めるよう QR 焼き込み品質（不透明度100%・4モジュール余白・高視認サイズ）を改善</li>
                      <li>GalleryDeck サムネイルクリックでフェード全画面表示＆タイトル下に作品説明を表示</li>
                      <li>Google Drive へ全イラスト＋証明を一括 AES-256-GCM 暗号化保存・復号復元機能を追加</li>
                      <li>ナビゲーションに「オフライン版 (/offline)」ページを追加</li>
                    </>
                  ) : (
                    <>
                      <li>Added ultra-minimal Simple Mode key creation & first-run onboarding</li>
                      <li>Added separate-layer #create modal with artwork metadata & interactive QR placement preview</li>
                      <li>Improved burned QR readability for smartphone cameras (100% opacity, 4-module quiet zone, larger size)</li>
                      <li>Added fade-in/out fullscreen lightbox & artwork description display in GalleryDeck</li>
                      <li>Added end-to-end AES-256-GCM encrypted full backup & restore with Google Drive</li>
                      <li>Added dedicated Offline Edition (/offline) download page</li>
                    </>
                  )}
                </ul>
              </div>

              <div className="rounded-xl border border-sky-400/15 bg-sky-950/20 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-sky-300/80">v1.1.0</span>
                  <span className="text-[11px] text-sky-200/50">2026-11</span>
                </div>
                <ul className="list-disc pl-4 space-y-1 text-sky-100/80">
                  {locale === 'ja' ? (
                    <>
                      <li>GalleryDeck 導入・アジュールウェーブテーマ実装</li>
                      <li>Protocol v3 コンパクト QR 証明＆オフラインスタンドアロン版リリース</li>
                    </>
                  ) : (
                    <>
                      <li>Introduced GalleryDeck & Azure Wave theme</li>
                      <li>Released Protocol v3 compact QR proofs & Standalone Offline Edition</li>
                    </>
                  )}
                </ul>
              </div>
            </div>

            <div className="pt-2 border-t border-sky-400/20 flex justify-end">
              <a
                href={`${GITHUB_REPO_URL}/releases`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-sky-300 hover:text-sky-200 hover:underline"
              >
                {t.a11y.viewAllReleases}
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
