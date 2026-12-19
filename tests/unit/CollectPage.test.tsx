// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as store from '../../src/core/collect/store';
import { verifyCollectImage } from '../../src/core/collect/verifyImage';
import CollectPage from '../../src/pages/CollectPage';

let locale = 'en';
vi.mock('../../src/i18n/context', () => ({ useI18n: () => ({ locale }) }));
vi.mock('../../src/core/collect/store', () => ({
  listItems: vi.fn(), addUrl: vi.fn(), setRooms: vi.fn(), removeItem: vi.fn(), updateItem: vi.fn(),
  exportCollection: vi.fn(), previewImport: vi.fn(), setVerification: vi.fn(),
}));
vi.mock('../../src/core/collect/verifyImage', () => ({ verifyCollectImage: vi.fn() }));

const now = '2026-12-15T00:00:00.000Z';
const proof = { title: 'Sunrise', author: 'Aya', workKey: 'wk', proofDigest: 'pd', token: 'Ab_-cd' };
const url = 'https://example.org/art';
let items: store.Item[];

function makeItem(overrides: Partial<store.Item> = {}): store.Item {
  return {
    id: '1', addedAt: 1, rooms: ['Sea'], schemaVersion: 1, tags: [], source: 'manual',
    createdAt: now, updatedAt: now, dedupKey: proof.token, proof,
    verification: { status: 'verified', checkedAt: now, scope: 'signature-only', verifierVersion: '1.21.1' },
    ...overrides,
  } as store.Item;
}
function urlItem(id: string, value = url, overrides: Partial<store.Item> = {}): store.Item {
  return makeItem({
    id, proof: undefined, url: value, title: undefined, creatorLabel: undefined, dedupKey: value,
    source: 'manual', verification: { status: 'unavailable' }, rooms: [], ...overrides,
  });
}

beforeEach(() => {
  locale = 'en';
  items = [makeItem()];
  vi.mocked(store.listItems).mockImplementation(async () => items);
  vi.mocked(store.addUrl).mockImplementation(async (value, options) => {
    if (items.some(item => item.url === value)) return { status: 'existing', id: items[0].id };
    const item = urlItem('2', value, {
      title: options?.title || undefined, tags: options?.tags ?? [], source: options?.source ?? 'manual',
      ...(options?.imageUrl ? { imageUrl: options.imageUrl } : {}),
    });
    items = [item, ...items];
    return { status: 'saved', id: item.id };
  });
  vi.mocked(store.setRooms).mockImplementation(async ({ id }, rooms) => {
    items = items.map(item => item.id === id ? { ...item, rooms } : item);
  });
  vi.mocked(store.removeItem).mockImplementation(async ({ id }) => {
    items = items.filter(item => item.id !== id);
  });
  vi.mocked(store.updateItem).mockImplementation(async ({ id }, patch) => {
    items = items.map(item => item.id === id ? {
      ...item,
      ...(patch.title === null ? { title: undefined } : patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.note === null ? { note: undefined } : patch.note !== undefined ? { note: patch.note } : {}),
      ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
      ...(patch.imageUrl === null ? { imageUrl: undefined } : patch.imageUrl !== undefined ? { imageUrl: patch.imageUrl } : {}),
    } : item);
  });
  vi.mocked(store.setVerification).mockImplementation(async (id, verification) => {
    items = items.map(item => item.id === id ? { ...item, verification } : item);
  });
  vi.mocked(verifyCollectImage).mockResolvedValue({ status: 'unavailable' });
  window.history.replaceState(null, '', '/collect');
  if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true, writable: true, value: vi.fn(function (this: HTMLDialogElement) { this.open = true; }),
    });
  }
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

it('loads images only after site consent and stops on revocation', async () => {
  items = [urlItem('1', url, { imageUrl: 'https://media.example.org/a.jpg' })];
  show();
  const card = await screen.findByRole('article');
  expect(card.querySelector('img')).toBeNull();
  fireEvent.click(within(card).getByText(/Allow media.example.org/));
  const img = within(card).getByRole('img');
  expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
  fireEvent.error(img);
  fireEvent.click(within(card).getByText('Retry image'));
  expect(within(card).getByRole('img')).toHaveAttribute('loading', 'lazy');
  fireEvent.click(screen.getByText('Stop all images'));
  expect(card.querySelector('img')).toBeNull();
});

async function addManualUrl(value: string, title = '') {
  fireEvent.click(await screen.findByTestId('collect-add-toggle'));
  fireEvent.change(screen.getByLabelText('Artwork page URL'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  await screen.findByTestId('collect-confirm');
  if (title) fireEvent.change(screen.getByLabelText('Title (optional)'), { target: { value: title } });
  fireEvent.click(screen.getByTestId('collect-confirm-save'));
}

it('keeps proof tokens in the local Verify fragment and never fetches artwork', async () => {
  vi.stubGlobal('fetch', vi.fn());
  show();
  const link = await screen.findByRole('link', { name: 'Reverify' });
  expect(link.getAttribute('href')).toBe('/verify#proof=Ab_-cd');
  expect(document.body.textContent).not.toContain(proof.token);
  await addManualUrl(url, 'My title');
  const row = (await screen.findByText('My title')).closest('article')!;
  expect(within(row).getByText('Unverified')).toBeTruthy();
  expect(within(row).getByRole('link', { name: 'Open artwork' }).getAttribute('href')).toBe(url);
  expect(within(row).getByRole('link', { name: 'Open artwork' }).getAttribute('rel')).toContain('noopener');
  expect(document.querySelector('img')).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  expect(store.addUrl).toHaveBeenCalledWith(url, { title: 'My title', source: 'manual' });
});

it('shows a confirmation step and cancels without saving', async () => {
  show();
  fireEvent.click(await screen.findByTestId('collect-add-toggle'));
  fireEvent.change(screen.getByLabelText('Artwork page URL'), { target: { value: 'https://example.org/new' } });
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  expect(await screen.findByTestId('collect-confirm')).toHaveTextContent('example.org');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByTestId('collect-confirm')).toBeNull();
  expect(store.addUrl).not.toHaveBeenCalled();
  expect(screen.getByText(/Cancelled/)).toBeTruthy();
});

it('rejects an artwork page URL in the image field and uses Pixiv official preview when blank', async () => {
  show();
  fireEvent.click(await screen.findByTestId('collect-add-toggle'));
  fireEvent.change(screen.getByLabelText('Artwork page URL'), { target: { value: 'https://www.pixiv.net/en/artworks/14876315' } });
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  const confirm = await screen.findByTestId('collect-confirm');
  expect(confirm).toHaveTextContent('https://embed.pixiv.net/decorate.php?illust_id=14876315');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  fireEvent.click(screen.getByTestId('collect-add-toggle'));
  fireEvent.change(screen.getByLabelText('Artwork page URL'), { target: { value: 'https://x.com/artist/status/123' } });
  fireEvent.change(screen.getByLabelText('Public image, GIF or video URL (optional)'), { target: { value: 'https://x.com/artist/status/123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  expect(await screen.findByText(/Use the artwork page URL only for the page/i)).toBeTruthy();
  expect(screen.queryByTestId('collect-confirm')).toBeNull();
  expect(store.addUrl).not.toHaveBeenCalled();
});

it('does not request a saved page URL as an image and uses Pixiv official preview for old entries', async () => {
  items = [
    urlItem('1', 'https://x.com/artist/status/123', { imageUrl: 'https://x.com/artist/status/123' }),
    urlItem('2', 'https://www.pixiv.net/en/artworks/14876315', { imageUrl: 'https://www.pixiv.net/en/artworks/14876315' }),
    urlItem('3', 'https://www.pixiv.net/en/artworks/99999999', { imageUrl: 'https://i.pximg.net/img-original/99999999_p0.jpg' }),
  ];
  show();
  const cards = await screen.findAllByRole('article');
  const xCard = cards.find(card => card.textContent?.includes('x.com/artist/status/123'))!;
  expect(within(xCard).getByText(/not an image file/i)).toBeTruthy();
  expect(within(xCard).queryByRole('button', { name: /Allow/ })).toBeNull();
  const pixivCard = cards.find(card => card.textContent?.includes('pixiv.net/en/artworks/14876315'))!;
  expect(within(pixivCard).getByText('Allow embed.pixiv.net')).toBeTruthy();
  expect(within(pixivCard).queryByText(/not an image file/i)).toBeNull();
  const extensionCard = cards.find(card => card.textContent?.includes('pixiv.net/en/artworks/99999999'))!;
  expect(within(extensionCard).getByText('Allow embed.pixiv.net')).toBeTruthy();
});

it('handles Capture Protocol v1 fragments: confirm, save, and strip the fragment', async () => {
  window.history.replaceState(null, '', '/collect#v=1&add=https%3A%2F%2Fexample.org%2Fcaptured');
  show();
  const confirm = await screen.findByTestId('collect-confirm');
  expect(confirm).toHaveTextContent('https://example.org/captured');
  expect(window.location.hash).toBe('');
  expect(store.addUrl).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId('collect-confirm-save'));
  await waitFor(() => expect(store.addUrl).toHaveBeenCalledWith('https://example.org/captured', { title: '', source: 'capture' }));
  expect(await screen.findByText(/Saved to your collection/)).toBeTruthy();
});

it('passes an optional image URL from a capture fragment to the confirmation screen', async () => {
  window.history.replaceState(null, '',
    '/collect#v=1&add=https%3A%2F%2Fexample.org%2Fcaptured&image=https%3A%2F%2Fimg.example.org%2Fart.jpg');
  show();
  const confirm = await screen.findByTestId('collect-confirm');
  expect(confirm).toHaveTextContent('https://example.org/captured');
  expect(confirm).toHaveTextContent('https://img.example.org/art.jpg');
  fireEvent.click(screen.getByTestId('collect-confirm-save'));
  await waitFor(() => expect(store.addUrl).toHaveBeenCalledWith('https://example.org/captured', {
    title: '', source: 'capture', imageUrl: 'https://img.example.org/art.jpg',
  }));
});

it('rejects an invalid capture fragment without saving or re-adding on reload', async () => {
  window.history.replaceState(null, '', '/collect#v=1&add=https%3A%2F%2F127.0.0.1%2Fsecret');
  show();
  expect(await screen.findByRole('alert')).toHaveTextContent(/cannot be added/i);
  expect(store.addUrl).not.toHaveBeenCalled();
  expect(window.location.hash).toBe('');
});

it('reports existing URLs without creating duplicate records', async () => {
  items = [];
  show();
  await addManualUrl('https://example.org/dup');
  await addManualUrl('https://example.org/dup');
  expect(await screen.findByText(/already in your collection/i)).toBeTruthy();
  expect(items).toHaveLength(1);
});

it('saves multiple rooms, searches by room, and confirms removal', async () => {
  locale = 'ja';
  show();
  fireEvent.click(await screen.findByRole('button', { name: '詳細' }));
  fireEvent.click(screen.getByRole('button', { name: '展示室を編集' }));
  fireEvent.change(screen.getByLabelText('展示室名'), { target: { value: 'Sea\n 夏 \nSea' } });
  fireEvent.click(screen.getByRole('button', { name: '展示室を保存' }));
  expect(await within(screen.getByRole('article')).findByText('夏')).toBeTruthy();
  expect(items[0].rooms).toEqual(['Sea', '夏']);
  const search = screen.getByRole('searchbox', { name: '検索' });
  for (const value of ['winter', '夏', 'AYA']) {
    fireEvent.change(search, { target: { value } });
    expect(Boolean(screen.queryByText('Sunrise'))).toBe(value !== 'winter');
  }
  fireEvent.change(search, { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: '詳細' }));
  fireEvent.click(screen.getByRole('button', { name: '削除' }));
  expect(items).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: '削除を確定' }));
  await waitFor(() => expect(screen.queryByText('Sunrise')).toBeNull());
  expect(items).toHaveLength(0);
});

it('filters exact room memberships and separates proof validity from image checks', async () => {
  items.push(urlItem('2', url, { rooms: ['Seaside'] }));
  show();
  await screen.findByText('Sunrise');
  expect(screen.getByText(/Signature valid · Image not checked/)).toBeTruthy();
  const cards = screen.getAllByRole('article');
  const verifiedCard = cards.find(card => card.textContent?.includes('Sunrise'))!;
  const unverifiedCard = cards.find(card => card.textContent?.includes(url))!;
  expect(within(verifiedCard).getByText('Verified (signature)')).toBeTruthy();
  expect(within(unverifiedCard).getByText('Unverified')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Verified' }));
  expect(screen.queryByText(url)).toBeNull();
  expect(screen.getByText('Sunrise')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'All' }));
  fireEvent.change(screen.getByLabelText('Filter by room'), { target: { value: 'Sea' } });
  expect(screen.queryByText(url)).toBeNull();
  expect(screen.getByText('Sunrise')).toBeTruthy();
});

it('opens details, edits metadata, and preserves unverified status', async () => {
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Details' }));
  const details = screen.getByTestId('collect-details');
  expect(details).toHaveTextContent('Signature verified locally');
  expect(details).toHaveTextContent('Signature only');
  fireEvent.click(within(details).getByRole('button', { name: 'Edit info' }));
  fireEvent.change(screen.getByLabelText('Title (optional)'), { target: { value: 'New title' } });
  fireEvent.change(screen.getByLabelText('Creator label (optional, user-entered)'), { target: { value: 'Someone' } });
  fireEvent.change(screen.getByLabelText('Tags (comma separated)'), { target: { value: '#ink, paper' } });
  fireEvent.change(screen.getByLabelText('Note (stored on this device only)'), { target: { value: 'my note' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save info' }));
  await waitFor(() => expect(store.updateItem).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }), {
    title: 'New title', creatorLabel: 'Someone', tags: ['ink', 'paper'], note: 'my note',
  }));
  expect(await screen.findByText('New title')).toBeTruthy();
});

it('keeps existing items and does not echo errors when saving fails', async () => {
  vi.mocked(store.addUrl).mockRejectedValueOnce(new Error('private'));
  show();
  await addManualUrl(url);
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toMatch(/Could not save/);
  expect(alert.textContent).not.toContain('private');
  expect(screen.getByText('Sunrise')).toBeTruthy();
});

it('rejects unsafe manual URLs before confirmation', async () => {
  show();
  fireEvent.click(await screen.findByTestId('collect-add-toggle'));
  fireEvent.change(screen.getByLabelText('Artwork page URL'), { target: { value: 'http://example.org/art' } });
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/HTTPS/);
  expect(screen.queryByTestId('collect-confirm')).toBeNull();
  expect(store.addUrl).not.toHaveBeenCalled();
});

it('downloads plaintext only after explicit consent and requires fresh consent next time', async () => {
  vi.mocked(store.exportCollection).mockResolvedValue('{"format":"chm-collect"}');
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
      items = [...items, urlItem('3')];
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
  fireEvent.click(await screen.findByRole('button', { name: 'Details' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit rooms' }));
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
  items = [urlItem('note-1', 'https://misskey.io/notes/aus84r3wx1pv4vw8')];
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
  items = [urlItem('note-2', 'https://misskey.io/notes/aus84r3wx1pv4vw8')];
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

it('resolves and stores an image preview only after an explicit click', async () => {
  items = [urlItem('x-1', 'https://x.com/artist/status/123', { imageUrl: 'https://x.com/artist/status/123' })];
  const fetchMock = vi.fn(async () => new Response(
    '<meta property="og:image" content="https://img.example.org/artwork.jpg">',
    { status: 200, headers: { 'Content-Type': 'text/html' } },
  ));
  vi.stubGlobal('fetch', fetchMock);
  show();
  const button = await screen.findByRole('button', { name: 'Fetch image preview' });
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.click(button);
  await waitFor(() => expect(store.updateItem).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'x-1' }),
    expect.objectContaining({ imageUrl: 'https://img.example.org/artwork.jpg' }),
  ));
  expect(await screen.findByRole('button', { name: 'Allow img.example.org' })).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith(
    'https://x.com/artist/status/123',
    expect.objectContaining({ credentials: 'omit', referrerPolicy: 'no-referrer' }),
  );
});

it('shows a DeviantArt-specific hint when direct preview fetching is blocked', async () => {
  items = [urlItem('da-1', 'https://www.deviantart.com/h0ll0wl/art/Bubble-Tea-1268665583')];
  const fetchMock = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
  vi.stubGlobal('fetch', fetchMock);
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Fetch image preview' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(
    /DeviantArt does not allow direct browser fetching/,
  );
});

it('allows all thumbnail hosts at once and keeps new thumbnail hosts allowed for this visit', async () => {
  items = [
    urlItem('a', 'https://example.org/a', { imageUrl: 'https://a.example.org/a.jpg' }),
    urlItem('b', 'https://example.org/b', { imageUrl: 'https://b.example.org/b.jpg' }),
  ];
  show();
  await screen.findAllByRole('article');
  expect(document.querySelectorAll('img')).toHaveLength(0);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Allow all thumbnails' }));
  await waitFor(() => expect(document.querySelectorAll('img')).toHaveLength(2));
  expect(screen.getByRole('button', { name: 'a.example.org ×' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'b.example.org ×' })).toBeTruthy();

  fireEvent.click(screen.getByTestId('collect-add-toggle'));
  fireEvent.change(screen.getByLabelText('Artwork page URL'), { target: { value: 'https://example.org/c' } });
  fireEvent.change(screen.getByLabelText('Public image, GIF or video URL (optional)'), { target: { value: 'https://c.example.org/c.jpg' } });
  fireEvent.click(screen.getByRole('button', { name: 'Review' }));
  fireEvent.click(await screen.findByTestId('collect-confirm-save'));
  await waitFor(() => expect(screen.getByRole('button', { name: 'c.example.org ×' })).toBeTruthy());
  expect(document.querySelectorAll('img')).toHaveLength(3);

  fireEvent.click(screen.getByRole('button', { name: 'Stop all images' }));
  expect(document.querySelectorAll('img')).toHaveLength(0);
  expect(screen.getByRole('checkbox', { name: 'Allow all thumbnails' })).not.toBeChecked();
});

it('shows a play affordance for direct video URLs and loads the video only after clicking', async () => {
  items = [urlItem('video-1', 'https://example.org/video', { imageUrl: 'https://media.example.org/clip.mp4' })];
  show();
  const card = await screen.findByRole('article');
  fireEvent.click(within(card).getByText(/Allow media.example.org/));
  const play = await within(card).findByRole('button', { name: 'Play video: https://example.org/video' });
  expect(card.querySelector('video')).toBeNull();
  expect(card.querySelector('img')).toBeNull();
  fireEvent.click(play);
  const dialog = screen.getByRole('dialog', { name: 'https://example.org/video' });
  expect(dialog.querySelector('video')?.getAttribute('src')).toBe('https://media.example.org/clip.mp4');
});

it('shows a play affordance for animated GIFs and loads the GIF only after clicking', async () => {
  items = [urlItem('gif-1', 'https://example.org/gif', { imageUrl: 'https://media.example.org/animation.gif' })];
  show();
  const card = await screen.findByRole('article');
  fireEvent.click(within(card).getByText(/Allow media.example.org/));
  const play = await within(card).findByRole('button', { name: 'Play GIF: https://example.org/gif' });
  expect(card.querySelector('img')).toBeNull();
  fireEvent.click(play);
  const dialog = screen.getByRole('dialog', { name: 'https://example.org/gif' });
  expect(dialog.querySelector('img')?.getAttribute('src')).toBe('https://media.example.org/animation.gif');
});

it('filters works by user tags', async () => {
  items = [
    urlItem('tag-1', 'https://example.org/a', { tags: ['ケモノ', 'ファンアート'] }),
    urlItem('tag-2', 'https://example.org/b', { tags: ['ファンタジー'] }),
  ];
  show();
  await screen.findAllByRole('article');
  const tagSelect = screen.getByRole('combobox', { name: 'Filter by tag' });
  fireEvent.change(tagSelect, { target: { value: 'ケモノ' } });
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.getByText('1 / 2')).toBeTruthy();
  fireEvent.change(tagSelect, { target: { value: '' } });
  expect(screen.getAllByRole('article')).toHaveLength(2);
});

it('does not offer preview fetching for private AI chat URLs', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  items = [urlItem('chat-1', 'https://chatgpt.com/c/6b21c4f3-9078-83ee-88ec-2939d8c6f969')];
  show();
  const card = await screen.findByRole('article');
  expect(within(card).getByTestId('private-chat-note')).toBeTruthy();
  expect(within(card).queryByRole('button', { name: 'Fetch image preview' })).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('automatically verifies an embedded CHM QR/Hydra image and marks it verified', async () => {
  items = [urlItem('qr-1', 'https://example.org/art', { imageUrl: 'https://media.example.org/art.png' })];
  vi.mocked(verifyCollectImage).mockResolvedValue({
    status: 'verified', checkedAt: now, verifierVersion: '1.21.1', scope: 'embedded-qr-or-hydra',
    method: 'qr', integrityStatus: 'matched', signatureStatus: 'valid',
  });
  show();
  const card = await screen.findByRole('article');
  fireEvent.click(within(card).getByText(/Allow media.example.org/));
  fireEvent.load(await within(card).findByRole('img'));
  await waitFor(() => expect(store.setVerification).toHaveBeenCalledWith(
    'qr-1', expect.objectContaining({ status: 'verified', scope: 'embedded-qr-or-hydra' }),
  ));
  expect(await within(card).findByText('Verified (QR/Hydra)')).toBeTruthy();
});
