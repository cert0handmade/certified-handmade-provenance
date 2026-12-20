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

it('loads thumbnails automatically without a site consent toggle', async () => {
  items = [urlItem('1', url, { imageUrl: 'https://media.example.org/a.jpg' })];
  show();
  const card = await screen.findByRole('article');
  const img = within(card).getByRole('img');
  expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
  expect(screen.queryByRole('checkbox', { name: 'Allow all thumbnails' })).toBeNull();
  expect(screen.queryByText('Stop all images')).toBeNull();
  fireEvent.error(img);
  fireEvent.click(within(card).getByText('Retry image'));
  expect(within(card).getByRole('img')).toHaveAttribute('loading', 'lazy');
});

it('keeps proof tokens in the local Verify fragment and never fetches artwork', async () => {
  vi.stubGlobal('fetch', vi.fn());
  show();
  const link = await screen.findByRole('link', { name: 'Reverify' });
  expect(link.getAttribute('href')).toBe('/verify#proof=Ab_-cd');
  expect(document.body.textContent).not.toContain(proof.token);
  expect(screen.queryByTestId('collect-add-toggle')).toBeNull();
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(document.querySelector('img')).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it('shows a confirmation step for capture fragments and cancels without saving', async () => {
  window.history.replaceState(null, '', '/collect#v=1&add=https%3A%2F%2Fexample.org%2Fnew');
  show();
  expect(await screen.findByTestId('collect-confirm')).toHaveTextContent('example.org');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByTestId('collect-confirm')).toBeNull();
  expect(store.addUrl).not.toHaveBeenCalled();
  expect(screen.getByText(/Cancelled/)).toBeTruthy();
});

it('does not request a saved page URL as an image and uses Pixiv official preview for old entries', async () => {
  items = [
    urlItem('1', 'https://x.com/artist/status/123', { imageUrl: 'https://x.com/artist/status/123' }),
    urlItem('2', 'https://www.pixiv.net/en/artworks/14876315', { imageUrl: 'https://www.pixiv.net/en/artworks/14876315' }),
    urlItem('3', 'https://www.pixiv.net/en/artworks/99999999', { imageUrl: 'https://i.pximg.net/img-original/99999999_p0.jpg' }),
  ];
  show();
  const cards = await screen.findAllByRole('article');
  const xCard = cards.find(card => card.querySelector('a[href="https://x.com/artist/status/123"]'))!;
  expect(within(xCard).getByText(/not an image file/i)).toBeTruthy();
  expect(within(xCard).queryByRole('img')).toBeNull();
  const pixivCard = cards.find(card => card.querySelector('a[href="https://www.pixiv.net/en/artworks/14876315"]'))!;
  expect(within(pixivCard).getByRole('img')).toHaveAttribute('src', 'https://embed.pixiv.net/decorate.php?illust_id=14876315');
  expect(within(pixivCard).queryByText(/not an image file/i)).toBeNull();
  const extensionCard = cards.find(card => card.querySelector('a[href="https://www.pixiv.net/en/artworks/99999999"]'))!;
  expect(within(extensionCard).getByRole('img')).toHaveAttribute('src', 'https://embed.pixiv.net/decorate.php?illust_id=99999999');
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
  items = [urlItem('existing-1', 'https://example.org/dup')];
  window.history.replaceState(null, '', '/collect#v=1&add=https%3A%2F%2Fexample.org%2Fdup');
  show();
  fireEvent.click(await screen.findByTestId('collect-confirm-save'));
  expect(await screen.findByText(/already in your collection/i)).toBeTruthy();
  expect(items).toHaveLength(1);
});

it('saves multiple rooms and confirms removal', async () => {
  locale = 'ja';
  show();
  fireEvent.click(await screen.findByRole('button', { name: '詳細' }));
  fireEvent.click(screen.getByRole('button', { name: '展示室を編集' }));
  fireEvent.change(screen.getByLabelText('展示室名'), { target: { value: 'Sea\n 夏 \nSea' } });
  fireEvent.click(screen.getByRole('button', { name: '展示室を保存' }));
  expect(await within(screen.getByRole('article')).findByText('夏')).toBeTruthy();
  expect(items[0].rooms).toEqual(['Sea', '夏']);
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
  const unverifiedCard = cards.find(card => card.querySelector(`a[href="${url}"]`))!;
  expect(within(verifiedCard).getByText('Verified (signature)')).toBeTruthy();
  expect(within(unverifiedCard).queryByText('Unverified')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Verified' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Unverified' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'All' })).toBeNull();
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
  window.history.replaceState(null, '', '/collect#v=1&add=https%3A%2F%2Fexample.org%2Fart');
  show();
  fireEvent.click(await screen.findByTestId('collect-confirm-save'));
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toMatch(/Could not save/);
  expect(alert.textContent).not.toContain('private');
  expect(screen.getByText('Sunrise')).toBeTruthy();
});

it('does not render the backup and migrate section', async () => {
  show();
  await screen.findByText('Sunrise');
  expect(screen.queryByRole('heading', { name: 'Backup & migrate' })).toBeNull();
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
  expect(await screen.findByRole('img')).toHaveAttribute('src', 'https://img.example.org/artwork.jpg');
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

it('shows a play affordance for direct video URLs and loads the video only after clicking', async () => {
  items = [urlItem('video-1', 'https://example.org/video', { imageUrl: 'https://media.example.org/clip.mp4' })];
  show();
  const card = await screen.findByRole('article');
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
  const tagBar = screen.getByTestId('collect-tag-bar');
  fireEvent.click(within(tagBar).getByRole('button', { name: '#ケモノ (1)' }));
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.getByText('1 / 2')).toBeTruthy();
  fireEvent.click(within(tagBar).getByRole('button', { name: 'All (2)' }));
  expect(screen.getAllByRole('article')).toHaveLength(2);
});

it('supports quick inline tagging and shuffle display', async () => {
  items = [
    urlItem('a', 'https://example.org/a', { title: 'Alpha' }),
    urlItem('b', 'https://example.org/b', { title: 'Beta' }),
  ];
  show();
  const cards = await screen.findAllByRole('article');
  fireEvent.click(within(cards[0]).getByTestId('quick-tag-toggle'));
  fireEvent.change(within(cards[0]).getByLabelText('Add tag'), { target: { value: '#fav, sketch' } });
  fireEvent.click(within(cards[0]).getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(store.updateItem).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'a' }),
    { tags: ['fav', 'sketch'] },
  ));
  const tagBar = await screen.findByTestId('collect-tag-bar');
  expect(within(tagBar).getByRole('button', { name: '#fav (1)' })).toBeTruthy();

  const shuffleBtn = screen.getByTestId('collect-shuffle-btn');
  fireEvent.click(shuffleBtn);
  expect(screen.getByRole('combobox', { name: 'Sort' })).toHaveValue('shuffle');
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
  fireEvent.click(within(card).getByRole('button', { name: 'Enlarge: https://example.org/art' }));
  await waitFor(() => expect(store.setVerification).toHaveBeenCalledWith(
    'qr-1', expect.objectContaining({ status: 'verified', scope: 'embedded-qr-or-hydra' }),
  ));
  expect(await within(card).findByText('Verified (QR/Hydra)')).toBeTruthy();
});

it('shows static thumbnail with play button for x.com video posts and embeds the X player on click', async () => {
  items = [
    urlItem('x-vid-1', 'https://x.com/artist/status/1234567890123456789', {
      imageUrl: 'https://pbs.twimg.com/ext_tw_video_thumb/1234567890123456789/pu/img/thumb.jpg',
    }),
  ];
  show();
  const card = await screen.findByRole('article');
  const img = within(card).getByRole('img');
  expect(img).toHaveAttribute(
    'src',
    'https://pbs.twimg.com/ext_tw_video_thumb/1234567890123456789/pu/img/thumb.jpg?name=small',
  );
  const play = within(card).getByRole('button', {
    name: 'Play video: https://x.com/artist/status/1234567890123456789',
  });
  fireEvent.click(play);
  const dialog = screen.getByRole('dialog', {
    name: 'https://x.com/artist/status/1234567890123456789',
  });
  expect(dialog.querySelector('iframe')?.getAttribute('src')).toBe(
    'https://platform.twitter.com/embed/Tweet.html?id=1234567890123456789&theme=dark&dnt=true',
  );
});
