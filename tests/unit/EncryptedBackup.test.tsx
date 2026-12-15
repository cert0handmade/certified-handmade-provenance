import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import EncryptedBackup from '../../src/pages/EncryptedBackup';
import { decryptSave } from '../../src/core/collect/save';
import { previewImport } from '../../src/core/collect/store';

// Keep Web Crypto and the store under separate coverage; jsdom does not
// implement browser file encryption or IndexedDB transactions.
vi.mock('../../src/core/collect/store', () => ({ exportCollection: vi.fn(), previewImport: vi.fn() }));
vi.mock('../../src/core/collect/save', () => ({ decryptSave: vi.fn(), encryptSave: vi.fn() }));

afterEach(() => vi.unstubAllGlobals());

it('refuses mismatched passphrases and clears both inputs', () => {
  vi.stubGlobal('crypto', { subtle: {} });
  render(<EncryptedBackup ja={false} onRestored={() => {}} />);
  const password = screen.getByLabelText('New passphrase');
  const confirm = screen.getByLabelText('Confirm passphrase');
  fireEvent.change(password, { target: { value: 'long enough but different ' } });
  fireEvent.change(confirm, { target: { value: 'long enough but different' } });
  fireEvent.click(screen.getByRole('button', { name: 'Export encrypted' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Passphrases do not match.');
  expect(password).toHaveValue('');
  expect(confirm).toHaveValue('');
});

it('explains unsupported encryption in Japanese instead of offering plaintext', () => {
  vi.stubGlobal('crypto', {});
  render(<EncryptedBackup ja onRestored={() => {}} />);
  expect(screen.getByRole('status')).toHaveTextContent('暗号化');
  expect(screen.queryByRole('button')).toBeNull();
});

it('locks export during a preview and requests an explicit merge before notifying the parent', async () => {
  vi.stubGlobal('crypto', { subtle: {} });
  const restored = vi.fn();
  const commit = vi.fn().mockResolvedValue(undefined);
  vi.mocked(decryptSave).mockResolvedValue(new File(['{}'], 'data.json'));
  vi.mocked(previewImport).mockResolvedValue({ added: 1, duplicates: 0, conflicts: 2, commit });
  render(<EncryptedBackup ja={false} onRestored={restored} />);
  fireEvent.change(screen.getByLabelText('Encrypted backup file'), { target: { files: [new File([], 'data.chmsave')] } });
  fireEvent.change(screen.getByLabelText('Restore passphrase'), { target: { value: 'test' } });
  // Synthetic file lists do not satisfy jsdom's native constraint validation.
  fireEvent.submit(screen.getByRole('button', { name: 'Preview encrypted backup' }).closest('form')!);
  await screen.findByText('New: 1 / Duplicates: 0 / Conflicts: 2');
  expect(screen.getByLabelText('New passphrase')).toBeDisabled();
  expect(commit).not.toHaveBeenCalled();
  expect(restored).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Confirm merge' }));
  await screen.findByText('Merge complete.');
  expect(commit).toHaveBeenCalledTimes(1);
  expect(restored).toHaveBeenCalledTimes(1);
});
