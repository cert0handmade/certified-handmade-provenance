import { useState } from 'react';
import { Check, Code2, Copy, ExternalLink, Package, Server, ShieldCheck, Terminal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useI18n } from '../i18n/context';
import { SELF_HOSTING_I18N } from '../i18n/selfhosting';

const REPO_URL = 'https://github.com/cert0handmade/certified-handmade-provenance';
const RAW_BASE =
  'https://raw.githubusercontent.com/cert0handmade/certified-handmade-provenance/main';
/**
 * Deliberately not a `curl … | bash`: download, diff against the repository copy
 * (so the bytes you run are the bytes in the repo), inspect, then execute.
 */
const INSTALL_COMMAND = [
  `curl -fsSL ${RAW_BASE}/scripts/selfhost.sh -o selfhost.sh`,
  `curl -fsSL ${REPO_URL}/archive/refs/heads/main.tar.gz -o chm-main.tar.gz`,
  'mkdir -p chm-src && tar -xzf chm-main.tar.gz -C chm-src --strip-components=1',
  'diff -u chm-src/scripts/selfhost.sh selfhost.sh',
  'less selfhost.sh',
  'bash selfhost.sh --no-start',
].join('\n');

/** No-script path, for anyone who would rather do it by hand. */
const MANUAL_COMMAND = [
  `git clone --depth 1 ${REPO_URL}.git certified-handmade`,
  'cd certified-handmade',
  'npm ci --legacy-peer-deps',
  'npm run build',
  'node scripts/serve-dist.mjs --port 8080',
].join('\n');

interface SelfHostingSectionProps {
  variant?: 'home' | 'docs';
  showDocsLink?: boolean;
}

export function SelfHostingSection({
  variant = 'docs',
  showDocsLink = false,
}: SelfHostingSectionProps) {
  const { locale } = useI18n();
  const s = SELF_HOSTING_I18N[locale];
  const [copied, setCopied] = useState(false);
  const testId = `${variant}-selfhost-section`;

  const copyCommand = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(INSTALL_COMMAND);
        setCopied(true);
        return;
      }
    } catch {
      // Fall through to the selection-based fallback.
    }
    const area = document.createElement('textarea');
    area.value = INSTALL_COMMAND;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      setCopied(document.execCommand('copy'));
    } finally {
      document.body.removeChild(area);
    }
  };

  return (
    <section data-testid={testId} className="ga-card rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--ga-accent)]">
            <Server className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{s.badge}</span>
          </p>
          <h2 className="text-lg sm:text-xl font-semibold ga-text">{s.title}</h2>
          <p className="text-xs sm:text-sm ga-text-secondary leading-relaxed">{s.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-testid={`${variant}-selfhost-source-link`}
            className="ga-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold transition-colors min-h-[44px]"
          >
            <Code2 className="h-4 w-4" aria-hidden="true" />
            <span>{s.sourceCta}</span>
            <ExternalLink className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
          </a>
          {showDocsLink && (
            <Link
              to="/docs#self-hosting"
              className="ga-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-medium transition-colors min-h-[44px]"
            >
              <span>{s.docsCta}</span>
            </Link>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-medium ga-text flex items-center gap-2">
          <Terminal className="h-4 w-4 text-[var(--ga-accent)] shrink-0" aria-hidden="true" />
          <span>{s.installTitle}</span>
        </h3>
        <div className="relative">
          <pre className="overflow-x-auto rounded-xl bg-black/25 p-3.5 pe-14 font-mono text-[11px] leading-relaxed ga-text whitespace-pre">
{INSTALL_COMMAND}
          </pre>
          <button
            type="button"
            onClick={() => void copyCommand()}
            data-testid={`${variant}-selfhost-copy`}
            aria-label={copied ? s.copiedLabel : s.copyLabel}
            title={copied ? s.copiedLabel : s.copyLabel}
            className="absolute top-2 end-2 inline-flex items-center justify-center rounded-lg border ga-border-strong ga-surface-subtle h-8 w-8 text-[var(--ga-accent)] hover:bg-[var(--ga-accent-soft)] transition-colors cursor-pointer"
          >
            {copied ? (
              <Check className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
        <p className="text-[11px] ga-text-muted leading-relaxed" aria-live="polite">
          {copied ? s.copiedLabel : s.installHint}
        </p>
        <p className="text-[11px] ga-text-muted leading-relaxed">
          {locale === 'ja'
            ? '※ この手順は、ダウンロードしたスクリプトをリポジトリの原本と diff で照合してから実行します（curl をそのまま bash へ渡しません）。'
            : 'The command diffs the downloaded script against the repository copy before running it — nothing is piped straight into a shell.'}
        </p>
      </div>

      <details className="rounded-xl border ga-border ga-surface-subtle px-3.5 py-2.5">
        <summary className="cursor-pointer text-xs font-semibold ga-text">
          {locale === 'ja' ? 'スクリプトを使わない手動手順' : 'Manual steps without the script'}
        </summary>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-black/25 p-3 font-mono text-[11px] leading-relaxed ga-text whitespace-pre">
{MANUAL_COMMAND}
        </pre>
      </details>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="ga-surface-subtle rounded-xl p-4 space-y-2">
          <h3 className="text-sm font-medium ga-text flex items-center gap-2">
            <Package className="h-4 w-4 text-[var(--ga-accent)] shrink-0" aria-hidden="true" />
            <span>{s.requirementsTitle}</span>
          </h3>
          <ul className="list-disc ps-4 space-y-1 text-xs ga-text-secondary leading-relaxed">
            {s.requirements.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>

        <div className="ga-surface-subtle rounded-xl p-4 space-y-2">
          <h3 className="text-sm font-medium ga-text flex items-center gap-2">
            <Server className="h-4 w-4 text-[var(--ga-accent)] shrink-0" aria-hidden="true" />
            <span>{s.deployTitle}</span>
          </h3>
          <p className="text-xs ga-text-secondary leading-relaxed">{s.deployBody}</p>
        </div>
      </div>

      <div className="ga-status-info rounded-xl border px-4 py-3 flex items-start gap-2.5 text-xs leading-relaxed">
        <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1 min-w-0">
          <div className="font-medium">{s.securityTitle}</div>
          <p className="opacity-90">{s.securityBody}</p>
        </div>
      </div>
    </section>
  );
}
