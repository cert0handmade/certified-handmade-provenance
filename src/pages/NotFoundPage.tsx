import { Link } from 'react-router-dom';
import { Compass, FileQuestion, FileSignature, Home, ScanSearch } from 'lucide-react';
import { useI18n } from '../i18n/context';

/**
 * 404 route. The SPA previously redirected every unknown path to `/`, which
 * silently hid typos and told search engines nothing. This keeps the visitor on
 * a real "not found" page with the four entry points that matter.
 *
 * Note: static hosting cannot return an HTTP 404 body for an SPA route, so the
 * status code stays 200 by design; the page itself carries the signal.
 */
export function NotFoundPage() {
  const { locale } = useI18n();
  const isJa = locale === 'ja';

  const links = [
    {
      to: '/',
      icon: <Home className="h-4 w-4" aria-hidden="true" />,
      label: isJa ? 'ホーム' : 'Home',
      hint: isJa ? 'GalleryDeck と署名の入り口' : 'GalleryDeck and signing',
    },
    {
      to: '/verify',
      icon: <ScanSearch className="h-4 w-4" aria-hidden="true" />,
      label: isJa ? '証明を検証' : 'Verify a proof',
      hint: isJa ? 'QR・リンク・証明ファイル' : 'QR, link, or proof file',
    },
    {
      to: '/create',
      icon: <FileSignature className="h-4 w-4" aria-hidden="true" />,
      label: isJa ? '作品に署名' : 'Sign artwork',
      hint: isJa ? 'Ed25519 署名と QR を発行' : 'Issue an Ed25519 signature + QR',
    },
    {
      to: '/docs',
      icon: <Compass className="h-4 w-4" aria-hidden="true" />,
      label: isJa ? '技術ドキュメント' : 'Technical docs',
      hint: isJa ? '仕組み・限界・用語集' : 'How it works, limits, glossary',
    },
  ];

  return (
    <div className="space-y-8 min-w-0 w-full py-6" data-testid="not-found-page">
      <header className="space-y-2.5">
        <p className="inline-flex items-center gap-2 text-xs font-mono ga-text-accent">
          <FileQuestion className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>404</span>
        </p>
        <h1 className="text-2xl sm:text-3xl font-semibold ga-text break-words">
          {isJa ? 'このページは存在しません' : 'This page does not exist'}
        </h1>
        <p className="text-sm sm:text-base ga-text-secondary leading-relaxed max-w-2xl">
          {isJa
            ? 'URL が変更されたか、入力に誤りがある可能性があります。証明リンク（/p/#… または #proof=…）を開こうとしていた場合は、リンク全体をコピーして貼り付けてください。'
            : 'The URL may have changed, or it may contain a typo. If you were opening a proof link (/p/#… or #proof=…), paste the whole link to verify it.'}
        </p>
      </header>

      <nav aria-label={isJa ? '主な行き先' : 'Main destinations'} className="grid gap-2.5 sm:grid-cols-2">
        {links.map((link) => (
          <Link
            key={link.to}
            to={link.to}
            className="ga-card rounded-2xl p-4 flex items-start gap-3 min-w-0 transition-colors hover:ga-border-strong"
          >
            <span className="ga-text-accent shrink-0 mt-0.5">{link.icon}</span>
            <span className="space-y-0.5 min-w-0">
              <span className="block text-sm font-semibold ga-text">{link.label}</span>
              <span className="block text-xs ga-text-secondary">{link.hint}</span>
            </span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
