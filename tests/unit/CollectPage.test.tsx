// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as store from '../../src/core/collect/store';
import CollectPage from '../../src/pages/CollectPage';

let locale = 'en';
vi.mock('../../src/i18n/context', () => ({ useI18n: () => ({ locale }) }));
vi.mock('../../src/core/collect/store', () => ({
  listItems: vi.fn(), addUrl: vi.fn(), setRooms: vi.fn(), removeItem: vi.fn(),
  exportCollection: vi.fn(), previewImport: vi.fn(),
}));

const proof = { title: 'Sunrise', author: 'Aya', workKey: 'wk', proofDigest: 'pd', token: 'Ab_-cd' };
const url = 'https://example.org/art';
let items: store.Item[];

beforeEach(() => {
  locale = 'en';
  items = [{ id: '1', addedAt: 1, rooms: ['Sea'], proof }];
  vi.mocked(store.listItems).mockImplementation(async () => items);
  vi.mocked(store.addUrl).mockImplementation(async value => {
    items = [...items, { id: '2', addedAt: 2, rooms: [], url: value }];
  });
  vi.mocked(store.setRooms).mockImplementation(async ({ id }, rooms) => {
    items = items.map(item => item.id === id ? { ...item, rooms } : item);
  });
  vi.mocked(store.removeItem).mockImplementation(async ({ id }) => {
    items = items.filter(item => item.id !== id);
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

function show() {
  render(<MemoryRouter><CollectPage /></MemoryRouter>);
}

it('keeps proof tokens in the local Verify fragment and never fetches artwork', async () => {
  vi.stubGlobal('fetch', vi.fn());
  show();
  const link = await screen.findByRole('link', { name: 'Reverify' });
  expect(link.getAttribute('href')).toBe('/verify#proof=Ab_-cd');
  expect(document.body.textContent).not.toContain(proof.token);
  fireEvent.change(screen.getByLabelText('Artwork URL'), { target: { value: url } });
  fireEvent.click(screen.getByRole('button', { name: 'Add URL' }));
  const row = (await screen.findByText(url)).closest('article')!;
  expect(within(row).getByText('Unverified')).toBeTruthy();
  expect(within(row).queryByRole('link')).toBeNull();
  expect(document.querySelector('img')).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it('saves multiple rooms, searches by room and author, and confirms removal', async () => {
  locale = 'ja';
  show();
  fireEvent.click(await screen.findByRole('button', { name: '展示室を編集' }));
  fireEvent.change(screen.getByLabelText('展示室名'), { target: { value: 'Sea\n 夏 \nSea' } });
  fireEvent.click(screen.getByRole('button', { name: '展示室を保存' }));
  expect(await within(screen.getByRole('article')).findByText('夏')).toBeTruthy();
  expect(items[0].rooms).toEqual(['Sea', '夏']);
  const search = screen.getByRole('searchbox', { name: '検索' });
  for (const value of ['winter', '夏', 'AYA']) {
    fireEvent.change(search, { target: { value } });
    expect(Boolean(screen.queryByText('Sunrise'))).toBe(value !== 'winter');
  }
  fireEvent.click(screen.getByRole('button', { name: '削除' }));
  expect(items).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: '削除を確定' }));
  await waitFor(() => expect(screen.queryByText('Sunrise')).toBeNull());
  expect(items).toHaveLength(0);
});

it('filters exact room memberships and separates proof validity from image checks', async () => {
  items.push({ id: '2', addedAt: 2, rooms: ['Seaside'], url });
  show();
  await screen.findByText('Sunrise');
  expect(screen.getByText(/Signature valid · Image not checked/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Filter by room'), { target: { value: 'Sea' } });
  expect(screen.queryByText(url)).toBeNull();
  expect(screen.getByText('Sunrise')).toBeTruthy();
});

it('keeps existing items and does not echo errors when a URL is rejected', async () => {
  vi.mocked(store.addUrl).mockRejectedValueOnce(new Error('secret'));
  show();
  await screen.findByText('Sunrise');
  fireEvent.change(screen.getByLabelText('Artwork URL'), { target: { value: `${url}#secret` } });
  fireEvent.click(screen.getByRole('button', { name: 'Add URL' }));
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toMatch(/HTTPS/);
  expect(alert.textContent).not.toContain('secret');
  expect(screen.getByText('Sunrise')).toBeTruthy();
});

it('downloads plaintext only after explicit consent and requires fresh consent next time', async () => {
  vi.mocked(store.exportCollection).mockResolvedValue('{"v":1}');
  const downloads: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL() { return 'blob:local'; }
    static revokeObjectURL() {}
  });
  show();
  const button = await screen.findByRole('button', { name: 'Export plaintext' });
  expect(button.hasAttribute('disabled')).toBe(true);
  expect(screen.getByText(/anyone with the file/i)).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: /I agree/ }));
  fireEvent.click(button);
  await waitFor(() => expect(downloads).toEqual(['collection.chmcollect.json']));
  expect(button.hasAttribute('disabled')).toBe(true);
});

function selectFile() {
  const file = new File(['{}'], 'local.chmcollect.json');
  fireEvent.change(screen.getByLabelText('Import file'), { target: { files: [file] } });
}

it('previews the diff and only merges when confirmed', async () => {
  vi.mocked(store.previewImport).mockResolvedValue({
    added: 1, duplicates: 2, conflicts: 0, commit: async () => {
      items = [...items, { id: '3', addedAt: 1, rooms: [], url }];
    },
  });
  show();
  await screen.findByText('Sunrise');
  selectFile();
  expect(await screen.findByText(/New: 1.*Duplicates: 2/)).toBeTruthy();
  expect(items).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Confirm import' }));
  expect(await screen.findByText(url)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Confirm import' })).toBeNull();
});

it('discards a previous preview when the next import is invalid', async () => {
  vi.mocked(store.previewImport)
    .mockResolvedValueOnce({ added: 1, duplicates: 0, conflicts: 0, commit: vi.fn() })
    .mockRejectedValueOnce(new Error('private'));
  show();
  await screen.findByText('Sunrise');
  selectFile();
  await screen.findByRole('button', { name: 'Confirm import' });
  selectFile();
  expect((await screen.findByRole('alert')).textContent).not.toContain('private');
  expect(screen.queryByRole('button', { name: 'Confirm import' })).toBeNull();
  expect(screen.getByText('Sunrise')).toBeTruthy();
});

it('does not show a misleading empty collection when storage is unavailable', async () => {
  vi.mocked(store.listItems).mockRejectedValueOnce(new Error('private'));
  show();
  expect((await screen.findByRole('alert')).textContent).toMatch(/storage/);
  expect(screen.queryByRole('searchbox')).toBeNull();
});

it('rejects oversized room lists and lets the user clear all rooms', async () => {
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Edit rooms' }));
  const input = screen.getByLabelText('Room names');
  const save = screen.getByRole('button', { name: 'Save rooms' });
  for (const value of ['a'.repeat(33), '1\n2\n3\n4\n5\n6\n7\n8\n9']) {
    fireEvent.change(input, { target: { value } });
    expect(save.hasAttribute('disabled')).toBe(true);
  }
  fireEvent.change(input, { target: { value: '' } });
  fireEvent.click(save);
  await waitFor(() => expect(screen.queryByText('Sea')).toBeNull());
  expect(items[0].rooms).toEqual([]);
});

it('loads a text-only note preview only after the user clicks Embed preview', async () => {
  items = [{ id: 'note-1', addedAt: 2, rooms: [], url: 'https://misskey.io/notes/aus84r3wx1pv4vw8' }];
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({
    id: 'aus84r3wx1pv4vw8', text: 'hello from note', cw: null,
    createdAt: '2026-12-15T12:10:22.652Z',
    user: { name: 'Yomi', username: 'plushiesdealer', host: null },
    files: [{ type: 'image/webp' }],
  }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  show();
  const button = await screen.findByTestId('note-preview-button');
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.getByText(/direct connection to misskey\.io/i)).toBeTruthy();
  fireEvent.click(button);
  const preview = await screen.findByTestId('note-preview');
  expect(within(preview).getByText('Yomi')).toBeTruthy();
  expect(within(preview).getByText('hello from note')).toBeTruthy();
  expect(within(preview).getByText(/1 attachment/)).toBeTruthy();
  expect(document.querySelector('img')).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [endpoint, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(endpoint).toBe('https://misskey.io/api/notes/show');
  expect(init.credentials).toBe('omit');
});

it('hides content-warning text until revealed and handles preview errors', async () => {
  items = [{ id: 'note-2', addedAt: 2, rooms: [], url: 'https://misskey.io/notes/aus84r3wx1pv4vw8' }];
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({
    id: 'aus84r3wx1pv4vw8', text: 'hidden words', cw: 'spoiler',
    createdAt: '2026-12-15T12:10:22.652Z',
    user: { username: 'someone', host: 'remote.example' }, files: [],
  }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  show();
  fireEvent.click(await screen.findByTestId('note-preview-button'));
  const preview = await screen.findByTestId('note-preview');
  expect(within(preview).queryByText('hidden words')).toBeNull();
  expect(within(preview).getByText('spoiler')).toBeTruthy();
  fireEvent.click(within(preview).getByRole('button', { name: 'Show content' }));
  expect(within(preview).getByText('hidden words')).toBeTruthy();

  fetchMock.mockResolvedValueOnce(new Response('{}', { status: 500 }) as never);
  fireEvent.click(screen.getByTestId('note-preview-button'));
  expect((await screen.findByRole('alert')).textContent).toMatch(/Could not load the preview/);
});
