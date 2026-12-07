// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { PreferencesProvider } from '../../src/components/PreferencesContext';
import { useAppPreferences } from '../../src/components/useAppPreferences';
import { FirstRunIntro } from '../../src/components/onboarding/FirstRunIntro';
import { SnsSafeShareCard } from '../../src/components/SnsSafeShareCard';
import { SnsRecoveryCard } from '../../src/components/SnsRecoveryCard';
import { en } from '../../src/i18n/en';
import { ja } from '../../src/i18n/ja';
import { I18nProvider } from '../../src/i18n';
import { SIMPLE_I18N } from '../../src/i18n/simple';

function renderWithI18n(node: ReactNode) {
  return render(
    <MemoryRouter initialEntries={['/create']}>
      <I18nProvider>{node}</I18nProvider>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('SNS share guidance and recovery cards', () => {
  it('shows the master-file rule, a verification QR, and a copy action', () => {
    const onCopy = vi.fn();
    renderWithI18n(
      <SnsSafeShareCard
        proofUrl="https://www.certified-handmade.com/p/#211111111111111111111111111111111111111"
        verifyRoute="/p/#211111111111111111111111111111111111111"
        onlineProofPending={false}
        copied={false}
        retryBusy={false}
        retryError={null}
        retryDone={false}
        onCopy={onCopy}
        onDownloadPng={vi.fn()}
        onDownloadProof={vi.fn()}
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByTestId('create-sns-share-card')).toHaveAttribute(
      'data-online-proof-pending',
      'false',
    );
    expect(screen.getByText(SIMPLE_I18N.en.create.snsGuideKeepOriginalTitle)).toBeTruthy();
    expect(screen.getByText(SIMPLE_I18N.en.create.snsGuideShareLinkTitle)).toBeTruthy();
    expect(screen.getByTestId('create-sns-qr')).toBeTruthy();
    expect(screen.getByTestId('create-sns-download-proof')).toBeTruthy();

    fireEvent.click(screen.getByTestId('create-sns-copy-link'));
    expect(onCopy).toHaveBeenCalledTimes(1);
  });

  it('offers a retry action when relays failed and the artwork was saved offline', () => {
    const onRetry = vi.fn();
    renderWithI18n(
      <SnsSafeShareCard
        proofUrl="HTTPS://CERTIFIED-HANDMADE.COM/#45:OFFLINEPROOF"
        verifyRoute="/verify#45:OFFLINEPROOF"
        onlineProofPending
        copied={false}
        retryBusy={false}
        retryError={null}
        retryDone={false}
        onCopy={vi.fn()}
        onDownloadPng={vi.fn()}
        onDownloadProof={vi.fn()}
        onRetry={onRetry}
      />,
    );

    expect(screen.getByTestId('create-sns-share-card')).toHaveAttribute(
      'data-online-proof-pending',
      'true',
    );
    expect(screen.getByTestId('create-online-proof-pending')).toBeTruthy();
    expect(screen.queryByTestId('create-sns-qr')).toBeNull();
    fireEvent.click(screen.getByTestId('create-sns-retry-btn'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders actionable original / paste-link / scan actions for stripped images', () => {
    const onPickOriginal = vi.fn();
    const onPasteLink = vi.fn();
    const onScanQr = vi.fn();
    renderWithI18n(
      <SnsRecoveryCard
        onPickOriginal={onPickOriginal}
        onPasteLink={onPasteLink}
        onScanQr={onScanQr}
      />,
    );

    expect(screen.getByTestId('verify-sns-recovery-card')).toBeTruthy();
    fireEvent.click(screen.getByTestId('verify-recovery-original-btn'));
    fireEvent.click(screen.getByTestId('verify-recovery-paste-link-btn'));
    fireEvent.click(screen.getByTestId('verify-recovery-scan-btn'));
    expect(onPickOriginal).toHaveBeenCalledTimes(1);
    expect(onPasteLink).toHaveBeenCalledTimes(1);
    expect(onScanQr).toHaveBeenCalledTimes(1);
  });

  it('ships complete English and Japanese backup-gate / SNS copy', () => {
    for (const locale of ['en', 'ja'] as const) {
      const simple = SIMPLE_I18N[locale];
      expect(simple.onboarding.continueBtn.trim().length).toBeGreaterThan(2);
      expect(simple.onboarding.verifyOnlyBtn.trim().length).toBeGreaterThan(2);
      expect(simple.onboarding.startBlockedHint.trim().length).toBeGreaterThan(10);
      expect(simple.onboarding.exportedTitle.trim().length).toBeGreaterThan(3);
      expect(simple.onboarding.exportedSubtitle.trim().length).toBeGreaterThan(10);
      expect(simple.onboarding.backupOwnershipTitle.trim().length).toBeGreaterThan(5);
      expect(simple.onboarding.backupOwnershipBody.trim().length).toBeGreaterThan(30);
      expect(simple.onboarding.savedConfirmLabel.trim().length).toBeGreaterThan(10);
      expect(simple.firstRun.title.trim().length).toBeGreaterThan(10);
      expect(simple.firstRun.step1Title.trim().length).toBeGreaterThan(3);
      expect(simple.firstRun.step2Title.trim().length).toBeGreaterThan(3);
      expect(simple.firstRun.step3Title.trim().length).toBeGreaterThan(3);
      expect(simple.firstRun.previewVerified.trim().length).toBeGreaterThan(3);
      expect(simple.firstRun.previewTryReal.trim().length).toBeGreaterThan(3);
      expect(simple.firstRun.previewTryRealHint.trim().length).toBeGreaterThan(10);
      expect(simple.firstRun.createKeyCta.trim().length).toBeGreaterThan(3);
      expect(simple.firstRun.snsNoteLabel.trim().length).toBeGreaterThan(5);
      expect(simple.firstRun.snsNoteBody.trim().length).toBeGreaterThan(20);
      expect(simple.firstRun.snsNoteRecommendation.trim().length).toBeGreaterThan(20);
      expect(simple.firstRun.previewSectionTitle.trim().length).toBeGreaterThan(5);
      expect(simple.firstRun.previewSectionBody.trim().length).toBeGreaterThan(20);
      expect(simple.firstRun.previewQrLabel.trim().length).toBeGreaterThan(3);
      expect(simple.create.backupReminderTitle.trim().length).toBeGreaterThan(4);
      expect(simple.create.backupReminderBody.trim().length).toBeGreaterThan(20);
      expect(simple.create.backupReminderBodyNoFile.trim().length).toBeGreaterThan(20);
      expect(simple.create.snsGuideTitle.trim().length).toBeGreaterThan(4);
      expect(simple.create.snsGuideBody.trim().length).toBeGreaterThan(20);
      expect(simple.create.snsPendingTitle.trim().length).toBeGreaterThan(4);
      expect(simple.create.snsRetryBtn.trim().length).toBeGreaterThan(4);
      expect(simple.create.technicalDetailsLabel.trim().length).toBeGreaterThan(3);
      expect(simple.verify.snsRecoveryTitle.trim().length).toBeGreaterThan(4);
      expect(simple.verify.snsRecoveryBody.trim().length).toBeGreaterThan(20);
      expect(simple.verify.snsRecoveryPasteHint.trim().length).toBeGreaterThan(10);
    }
    expect(SIMPLE_I18N.ja.create.snsGuideTitle).not.toBe(SIMPLE_I18N.en.create.snsGuideTitle);
    expect(SIMPLE_I18N.ja.verify.snsRecoveryTitle).not.toBe(
      SIMPLE_I18N.en.verify.snsRecoveryTitle,
    );
    expect(en.footer.productTitle.trim().length).toBeGreaterThan(3);
    expect(en.footer.communityAria.trim().length).toBeGreaterThan(5);
    expect(ja.footer.productTitle).not.toBe(en.footer.productTitle);
    expect(ja.footer.communityTitle).not.toBe(en.footer.communityTitle);
  });

  it('renders FirstRunIntro with honest boundaries, privacy note, and Stage 5 choices', () => {
    const onStartIdentity = vi.fn();
    render(
      <MemoryRouter initialEntries={['/']}>
        <I18nProvider>
          <PreferencesProvider>
            <FirstRunIntro onStartIdentity={onStartIdentity} />
          </PreferencesProvider>
        </I18nProvider>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('first-run-intro')).toBeTruthy();
    expect(screen.getByTestId('first-run-choices')).toBeTruthy();
    expect(screen.getByTestId('first-run-sns-disclosure')).toBeTruthy();
    expect(screen.getByTestId('verify-preview-try-hint')).toBeTruthy();
    expect(screen.getByText(/do not prove hand-drawing/i)).toBeTruthy();

    // Expanding the SNS recompression disclosure reveals guidance on /p/#… links and lossless PNG sharing
    const snsToggle = screen.getByRole('button', { name: SIMPLE_I18N.en.firstRun.snsNoteLabel });
    fireEvent.click(snsToggle);
    expect(screen.getByText(/certified-handmade\.com\/p\/#/i)).toBeTruthy();
  });

  it('preserves form state when switching between Simple Mode and Advanced Mode', () => {
    function ModeSwitchHarness() {
      const { mode, setMode } = useAppPreferences();
      const [title, setTitle] = useState('');
      return (
        <div>
          <span data-testid="current-mode">{mode}</span>
          <input
            aria-label="Artwork Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <button
            type="button"
            data-testid="toggle-mode"
            onClick={() => setMode(mode === 'simple' ? 'advanced' : 'simple')}
          >
            Toggle
          </button>
        </div>
      );
    }

    render(
      <MemoryRouter initialEntries={['/create']}>
        <I18nProvider>
          <PreferencesProvider>
            <ModeSwitchHarness />
          </PreferencesProvider>
        </I18nProvider>
      </MemoryRouter>,
    );

    const input = screen.getByLabelText('Artwork Title') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Sunset Illustration' } });
    expect(input.value).toBe('Sunset Illustration');

    fireEvent.click(screen.getByTestId('toggle-mode'));
    expect(screen.getByTestId('current-mode').textContent).toBe('advanced');
    expect((screen.getByLabelText('Artwork Title') as HTMLInputElement).value).toBe(
      'Sunset Illustration',
    );

    fireEvent.click(screen.getByTestId('toggle-mode'));
    expect(screen.getByTestId('current-mode').textContent).toBe('simple');
    expect((screen.getByLabelText('Artwork Title') as HTMLInputElement).value).toBe(
      'Sunset Illustration',
    );
  });
});
