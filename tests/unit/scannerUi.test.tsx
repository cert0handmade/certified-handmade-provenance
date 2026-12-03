// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PreferencesProvider } from '../../src/components/PreferencesContext';
import { I18nProvider } from '../../src/i18n';
import { ScannerPage } from '../../src/pages/ScannerPage';

describe('Hydra Scanner page', () => {
  beforeEach(() => {
    localStorage.clear();
    cleanup();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function renderPage() {
    return render(
      <I18nProvider>
        <PreferencesProvider>
          <ScannerPage />
        </PreferencesProvider>
      </I18nProvider>,
    );
  }

  it('renders local-only guidance and never performs network requests', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    renderPage();
    expect(screen.getByTestId('scanner-page')).toBeTruthy();
    expect(screen.getByText(/never leave your device/i)).toBeTruthy();
    expect(screen.getByText(/not a legal finding/i)).toBeTruthy();
    expect(screen.getByTestId('scanner-run')).toBeDisabled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('imports a local manifest bundle without network access', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    renderPage();
    const manifest = {
      format: 'certified-handmade-local-manifests',
      version: 1,
      entries: [
        {
          sha256Hex: 'a'.repeat(64),
          dHashHex: 'b'.repeat(16),
          pHashHex: 'c'.repeat(16),
          label: '<img src=x onerror=alert(1)>',
        },
      ],
    };
    const file = new File([JSON.stringify(manifest)], 'manifests.json', {
      type: 'application/json',
    });
    fireEvent.change(screen.getByTestId('scanner-manifest-input'), {
      target: { files: [file] },
    });
    await waitFor(() => {
      expect(screen.getByText(/Imported 1 local manifest/i)).toBeTruthy();
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    // Imported labels are rendered as text, never as HTML.
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });

  it('rejects malformed manifests with a visible error', async () => {
    renderPage();
    const file = new File(['{"entries":[{"sha256Hex":"not-hex"}]}'], 'bad.json', {
      type: 'application/json',
    });
    fireEvent.change(screen.getByTestId('scanner-manifest-input'), {
      target: { files: [file] },
    });
    await waitFor(() => {
      expect(screen.getByTestId('scanner-error')).toBeTruthy();
    });
  });
});
