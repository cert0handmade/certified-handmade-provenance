import { useRef } from 'react';
import type { ReactNode } from 'react';
import { ExternalLink, Globe, NotebookPen, UserRound, X as CloseIcon } from 'lucide-react';

interface OfficialLink {
  label: string;
  href: string;
  icon: ReactNode;
}

const ICON_CLASS = 'h-3.5 w-3.5';

function XBrandIcon() {
  return (
    <svg viewBox="0 0 24 24" className={ICON_CLASS} fill="currentColor" aria-hidden="true">
      <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
    </svg>
  );
}

function BlueskyIcon() {
  return (
    <svg viewBox="0 0 24 24" className={ICON_CLASS} fill="currentColor" aria-hidden="true">
      <path d="M12 10.8c-1.087-2.114-4.046-6.053-6.798-7.995C2.566.944 1.561 1.266.902 1.565.139 1.908 0 3.08 0 3.768c0 .69.378 5.65.624 6.479.815 2.736 3.713 3.66 6.383 3.364.138-.021.275-.04.412-.056-.137.017-.274.035-.412.056-3.912.58-7.387 2.005-2.83 7.078 5.013 5.19 6.87-1.113 7.823-4.308.953 3.195 2.05 9.271 7.733 4.308 4.267-4.308 1.172-6.498-2.74-7.078a8.741 8.741 0 0 1-.415-.056c.14.017.279.036.415.056 2.67.297 5.568-.628 6.383-3.364.246-.828.624-5.79.624-6.478 0-.69-.139-1.861-.902-2.206-.659-.298-1.664-.62-4.3 1.24C16.046 4.748 13.087 8.687 12 10.8Z" />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className={ICON_CLASS}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.2" cy="6.8" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function YouTubeIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className={ICON_CLASS}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      <rect x="2.5" y="5.5" width="19" height="13" rx="4" />
      <path d="M10 9.2 15.2 12 10 14.8Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

function PinterestIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className={ICON_CLASS}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.2" />
      <path d="M10 17.2V6.9h2.5c1.9 0 3.1 1.1 3.1 2.8 0 1.8-1.3 2.9-3.3 2.9h-1.2" />
    </svg>
  );
}

function TikTokIcon() {
  return (
    <svg viewBox="0 0 24 24" className={ICON_CLASS} fill="currentColor" aria-hidden="true">
      <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
    </svg>
  );
}

function TumblrIcon() {
  return (
    <svg viewBox="0 0 24 24" className={ICON_CLASS} fill="currentColor" aria-hidden="true">
      <path d="M13.5 3v4h4v3h-4v5.4c0 1.5.7 2.1 1.9 2.1h2.1v3h-2.6c-3.1 0-4.4-1.6-4.4-4.4V10H8V7h2.5V3z" />
    </svg>
  );
}

const OFFICIAL_LINKS: OfficialLink[] = [
  {
    label: 'Gravatar · Official hub',
    href: 'https://gravatar.com/cert0handmade',
    icon: <UserRound className={ICON_CLASS} aria-hidden="true" />,
  },
  { label: 'X · @cert_handmade', href: 'https://x.com/cert_handmade', icon: <XBrandIcon /> },
  {
    label: 'Bluesky · @certified-handmade.com',
    href: 'https://bsky.app/profile/certified-handmade.com',
    icon: <BlueskyIcon />,
  },
  {
    label: 'Instagram · @cert_handmade',
    href: 'https://www.instagram.com/cert_handmade/',
    icon: <InstagramIcon />,
  },
  {
    label: 'note · cert_handmade',
    href: 'https://note.com/cert_handmade',
    icon: <NotebookPen className={ICON_CLASS} aria-hidden="true" />,
  },
  {
    label: 'YouTube · @cert_handmade',
    href: 'https://www.youtube.com/@cert_handmade',
    icon: <YouTubeIcon />,
  },
  {
    label: 'Pinterest · cert_handmade',
    href: 'https://www.pinterest.com/cert_handmade/',
    icon: <PinterestIcon />,
  },
  {
    label: 'TikTok · @cert_handmade',
    href: 'https://www.tiktok.com/@cert_handmade',
    icon: <TikTokIcon />,
  },
  {
    label: 'Tumblr · cert0handmade',
    href: 'https://www.tumblr.com/cert0handmade',
    icon: <TumblrIcon />,
  },
];

export function OfficialLinks() {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const openDialog = () => {
    if (!dialogRef.current?.open) {
      dialogRef.current?.showModal();
    }
  };

  const closeDialog = () => {
    dialogRef.current?.close();
  };

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        data-testid="footer-official-btn"
        aria-label="Official links"
        title="Official links"
        aria-haspopup="dialog"
        className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-[var(--ga-accent-soft)] hover:text-[var(--ga-text)]"
      >
        <Globe className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="official-links-title"
        data-testid="official-links-dialog"
        className="m-auto w-[min(20rem,calc(100vw-2rem))] max-h-[calc(100vh-2rem)] overflow-y-auto whitespace-normal rounded-2xl ga-card-solid p-4 text-xs ga-text backdrop:bg-[#041226]/70"
      >
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 id="official-links-title" className="text-sm font-semibold ga-text">
            Official channels · 公式リンク
          </h2>
          <button
            type="button"
            onClick={closeDialog}
            aria-label="Close"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-[var(--ga-accent-soft)]"
          >
            <CloseIcon className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <p className="mb-2 text-[11px] leading-relaxed ga-text-secondary">
          Certified Handmade | 手描き証明 — official hub and social accounts.
        </p>
        <ul className="space-y-0.5">
          {OFFICIAL_LINKS.map(({ label, href, icon }) => (
            <li key={href}>
              <a
                href={href}
                target="_blank"
                rel="me noopener noreferrer"
                className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-[var(--ga-accent-soft)] hover:text-[var(--ga-text)]"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0">{icon}</span>
                  <span className="truncate">{label}</span>
                </span>
                <ExternalLink className="h-3 w-3 shrink-0 opacity-60" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}
