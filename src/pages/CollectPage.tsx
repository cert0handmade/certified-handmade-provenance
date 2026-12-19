import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookMarked, CheckCircle2, CircleHelp, CircleX, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  addUrl, exportCollection, listItems, previewImport, removeItem, removeItems, restoreItems, setRooms, setVerification, updateItem,
  type Item, type ItemPatch,
} from '../core/collect/store';
import { fetchNotePreview, parseNoteUrl, type NotePreview } from '../core/collect/preview';
import { fetchEmbedImage } from '../core/collect/embed';
import { mediaKind } from '../core/collect/media';
import { verifyCollectImage } from '../core/collect/verifyImage';
import { clearCaptureFragment, parseCaptureHash } from '../core/collect/capture';
import { capturePageUrl, imageUrl, isDeviantArtPage, isPrivateChatUrl, pixivEmbedImage } from '../core/collect/url';
import ArtworkPreview from './ArtworkPreview';
import { connectCollector } from '../core/collect/bridge';
import EncryptedBackup from './EncryptedBackup';
import { useI18n } from '../i18n/context';

const field = 'ga-input min-w-0 w-full rounded-xl px-3 py-2 min-h-11';
const button = 'ga-btn-secondary rounded-xl px-3 py-2 min-h-11 cursor-pointer disabled:opacity-50';
const primary = 'ga-btn-primary rounded-xl px-4 py-2 min-h-11 font-semibold cursor-pointer disabled:opacity-50';
const chip = 'inline-flex items-center gap-1.5 rounded-full border ga-border px-2.5 py-1 text-xs';
const PAGE_SIZE = 50;

type Change = (action: () => Promise<void>, failure: string) => Promise<boolean>;
type StatusFilter = 'all' | 'verified' | 'unverified';
type SortOrder = 'newest' | 'oldest' | 'title' | 'creator';

async function downloadCollection() {
  const json = await exportCollection();
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  try {
    link.href = url;
    link.download = 'collection.chmcollect.json';
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

function hostOf(url: string): string {
  try { return new URL(url).host; } catch { return ''; }
}

function displayTitle(item: Item): string {
  if (item.title) return item.title;
  if (item.proof) return item.proof.title || item.proof.workKey;
  return item.url ?? '';
}

/**
 * Resolve a displayable image without rewriting stored data. Pixiv artwork
 * page URLs use Pixiv's official preview; a page URL saved as an image URL on
 * other sites is not requested as if it were an image.
 */
function previewImageFor(item: Item): string | undefined {
  if (item.imageUrl) {
    const derived = pixivEmbedImage(item.imageUrl);
    if (derived) return derived;
  }
  if (item.url) {
    const official = pixivEmbedImage(item.url);
    if (official && (!item.imageUrl || item.imageUrl === item.url || hostOf(item.imageUrl) === 'i.pximg.net')) {
      return official;
    }
    if (item.imageUrl && item.imageUrl !== item.url) return item.imageUrl;
    return official ?? undefined;
  }
  return item.imageUrl;
}

function SaveNotice({ notice }: { notice: { kind: 'saved' | 'existing' | 'error' | 'cancelled'; text: string } }) {
  const cls = notice.kind === 'error' ? 'ga-status-error' : notice.kind === 'saved' ? 'ga-status-success' : 'ga-status-warning';
  return <p role={notice.kind === 'error' ? 'alert' : 'status'} className={`${cls} border rounded-xl p-3`}>{notice.text}</p>;
}

interface EntryProps {
  item: Item;
  change: Change;
  allowed: boolean;
  allow: () => void;
  remove: () => void;
  selected?: boolean;
  toggle: () => void;
}

function CollectionEntry({ item, change, allowed, allow, remove, selected, toggle }: EntryProps) {
  const { locale } = useI18n();
  const ja = locale === 'ja';
  const [mode, setMode] = useState<'details' | 'rooms' | 'edit' | 'remove' | null>(null);
  const [draft, setDraft] = useState('');
  const [titleDraft, setTitleDraft] = useState('');
  const [imageDraft, setImageDraft] = useState('');
  const [editError, setEditError] = useState('');
  const [creatorDraft, setCreatorDraft] = useState('');
  const [tagsDraft, setTagsDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [note, setNote] = useState<NotePreview | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const verifyAttempted = useRef<string | null>(null);
  const changeRef = useRef(change);
  const [reveal, setReveal] = useState(false);
  const { proof, rooms, verification } = item;
  const noteTarget = item.url ? parseNoteUrl(item.url) : null;
  const names = [...new Set(draft.split('\n').map(name => name.trim()).filter(Boolean))];
  const valid = names.length <= 8 && names.every(name => name.length <= 32);
  const verified = verification.status === 'verified';
  const verificationFailed = verification.status === 'failed';
  const embeddedVerified = verified && verification.scope === 'embedded-qr-or-hydra';
  const imageSrc = previewImageFor(item);
  const privateChat = Boolean(item.url && isPrivateChatUrl(item.url));
  const deviantArtPage = Boolean(item.url && isDeviantArtPage(item.url));
  const pageSavedAsImage = Boolean(item.url && item.imageUrl === item.url && !imageSrc && !privateChat);

  const openDetails = () => {
    setTitleDraft(item.title ?? '');
    setCreatorDraft(item.creatorLabel ?? '');
    setTagsDraft(item.tags.join(', '));
    setNoteDraft(item.note ?? '');
    setMode(current => current === 'details' ? null : 'details');
  };

  const fetchImagePreview = async () => {
    if (!item.url || imageBusy) return;
    setImageBusy(true);
    setImageError(false);
    try {
      const result = await fetchEmbedImage(item.url);
      const saved = await change(
        () => updateItem(item, { imageUrl: result.imageUrl }),
        ja ? '画像プレビューを保存できませんでした。再読み込みしてください。' : 'Could not save the image preview. Reload and try again.',
      );
      if (!saved) setImageError(true);
    } catch {
      setImageError(true);
    } finally {
      setImageBusy(false);
    }
  };

  useEffect(() => {
    changeRef.current = change;
  }, [change]);

  useEffect(() => {
    if (!allowed || !imageSrc || loadedSrc !== imageSrc || imageSrc !== item.imageUrl || mediaKind(imageSrc) !== 'image' ||
        verification.status !== 'unavailable' || verifyAttempted.current === imageSrc) return;
    verifyAttempted.current = imageSrc;
    let active = true;
    void verifyCollectImage(imageSrc).then(async result => {
      if (!active || (result.status !== 'verified' && result.status !== 'failed')) return;
      await changeRef.current(
        () => setVerification(item.id, result),
        ja ? '検証結果を保存できませんでした。再読み込みしてください。' : 'Could not save the verification result. Reload and try again.',
      );
    }).catch(() => {});
    return () => { active = false; };
  }, [allowed, imageSrc, loadedSrc, item.id, item.imageUrl, verification.status, ja]);

  return (
    <article className="ga-card rounded-2xl p-3 mb-4 break-inside-avoid space-y-3 [overflow-wrap:anywhere] animate-card-fade-in" data-testid="collect-item">
      {selected !== undefined && <label className="flex items-center min-h-11 gap-2 cursor-pointer">
        <input type="checkbox" className="size-5" checked={selected} onChange={toggle} aria-label={`${ja ? '選択' : 'Select'} ${displayTitle(item)}`} />
        {ja ? '選択' : 'Select'}
      </label>}
      {imageSrc && item.url && <ArtworkPreview key={imageSrc} ja={ja} src={imageSrc} page={item.url}
        title={displayTitle(item)} allowed={allowed} allow={allow} onLoad={() => setLoadedSrc(imageSrc)} />}
      {pageSavedAsImage && (
        <p className="rounded-xl border ga-border p-3 text-xs ga-text-secondary">
          {ja
            ? '画像URLに作品ページのURLが保存されています。画像としては読み込みません。詳細の編集で画像URLを実際の画像URLに直すか、空にしてください。'
            : 'The image URL is a saved artwork page URL, not an image file, so it is not loaded. Edit the details to enter a direct image URL or clear it.'}
        </p>
      )}
      {privateChat && !imageSrc && (
        <p className="rounded-xl border ga-border p-3 text-xs ga-text-secondary" data-testid="private-chat-note">
          {ja
            ? '非公開チャットのURLは、プライバシー保護のため画像プレビューの取得対象外です。画像を追加する場合は、元のチャットから保存した画像URLを手動で登録してください。'
            : 'Private chat URLs are excluded from image preview fetching for privacy. To add an image, paste an image URL you saved from the chat manually.'}
        </p>
      )}
      {item.url && !imageSrc && !privateChat && (
        <div className="space-y-2">
          <button type="button" className={button} disabled={imageBusy} onClick={fetchImagePreview}>
            {imageBusy ? (ja ? '画像を取得中…' : 'Fetching image…') : (ja ? '画像プレビューを取得' : 'Fetch image preview')}
          </button>
          <p className="ga-text-secondary text-xs">{ja
            ? '押すと作品ページや公開APIへ直接接続して画像プレビューを探します。取得できたURLはこの端末に保存されます。'
            : 'Connects directly to the artwork page or a public API to find an image preview, then stores that URL on this device.'}</p>
          {imageError && <p role="alert" className="ga-status-warning border rounded-xl p-3 text-xs">{ja
            ? (deviantArtPage
              ? 'DeviantArtはブラウザーからの直接取得を許可していません。DeviantArtの作品ページでChrome Collectorの「このページのプレビューを保存」を使うか、画像URLを手動で入力してください。'
              : 'このサイトから画像プレビューを取得できませんでした。Chrome Collector の「このページのプレビューを保存」を使うか、画像URLを手動で入力してください。')
            : (deviantArtPage
              ? 'DeviantArt does not allow direct browser fetching. Open the artwork page and use Chrome Collector’s “Save page preview”, or enter the image URL manually.'
              : 'Could not fetch an image preview from this site. Try Collector’s “Save page preview” or enter the image URL manually.')}</p>}
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h2 className="font-semibold text-base"><bdi>{displayTitle(item)}</bdi></h2>
          {(item.creatorLabel || proof?.author) && (
            <p className="ga-text-secondary text-xs"><bdi>{item.creatorLabel || proof?.author}</bdi></p>
          )}
          <p className="ga-text-secondary text-xs">
            {item.url ? <bdi>{hostOf(item.url)}</bdi> : (ja ? '署名付き証明' : 'Signed proof')}
            {' · '}
            <time dateTime={item.createdAt}>{item.createdAt.slice(0, 10)}</time>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={chip} data-testid="collect-status">
            {verified
              ? <><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />{embeddedVerified
                ? (ja ? '検証済み（QR/Hydra）' : 'Verified (QR/Hydra)')
                : (ja ? '検証済み（署名）' : 'Verified (signature)')}</>
              : verificationFailed
                ? <><CircleX className="h-3.5 w-3.5" aria-hidden="true" />{ja ? '検証失敗' : 'Verification failed'}</>
                : <><CircleHelp className="h-3.5 w-3.5" aria-hidden="true" />{ja ? '未確認' : 'Unverified'}</>}
          </span>
          {item.url && (
            <a className="ga-text-accent underline py-2" href={item.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
              {ja ? '作品を開く' : 'Open artwork'}
            </a>
          )}
          {proof && (
            <Link className="ga-text-accent underline py-2" to={`/verify#proof=${encodeURIComponent(proof.token)}`}>
              {ja ? '再検証' : 'Reverify'}
            </Link>
          )}
        </div>
      </div>
      {proof && <p className="ga-text-secondary text-xs">
        {ja ? '署名有効 · 画像の一致は未確認' : 'Signature valid · Image not checked'}
      </p>}
      {item.tags.length > 0 && (
        <ul aria-label={ja ? 'タグ' : 'Tags'} className="flex flex-wrap gap-1.5">
          {item.tags.map(tag => <li key={tag} className="border ga-border rounded-lg px-2 py-0.5 text-xs"><bdi>#{tag}</bdi></li>)}
        </ul>
      )}
      {rooms.length > 0 && (
        <ul aria-label={ja ? '展示室' : 'Rooms'} className="flex flex-wrap gap-2">
          {rooms.map(room => <li className="border ga-border rounded-lg px-2 py-1" key={room}><bdi>{room}</bdi></li>)}
        </ul>
      )}
      {item.note && (
        <p className="whitespace-pre-wrap text-xs ga-text-secondary" data-testid="collect-note"><bdi>{item.note}</bdi></p>
      )}

      {mode === 'details' && (
        <section className="border ga-border rounded-xl p-3 space-y-2 text-xs" data-testid="collect-details">
          {item.url && <p><span className="ga-text-secondary">{ja ? 'URL: ' : 'URL: '}</span><bdi>{item.url}</bdi></p>}
          {item.imageUrl && <p>{ja ? '画像: ' : 'Image: '}<bdi>{item.imageUrl}</bdi></p>}
          {imageSrc && imageSrc !== item.imageUrl && <p>{ja ? '表示するプレビュー: ' : 'Preview used: '}<bdi>{imageSrc}</bdi></p>}
          <p>
            <span className="ga-text-secondary">{ja ? '検証状態: ' : 'Verification: '}</span>
            {verified
              ? (embeddedVerified
                ? (ja ? '埋め込みQR/Hydra Shieldを端末内で検証済み' : 'Embedded QR/Hydra Shield verified locally')
                : (ja ? '署名を端末内で検証済み' : 'Signature verified locally'))
              : verificationFailed
                ? (ja ? '検証に失敗（CHMデータが一致しません）' : 'Verification failed (CHM data did not match)')
                : (ja ? '未確認（証明は未検証）' : 'Unverified (no proof checked)')}
          </p>
          {embeddedVerified && verification.method && (
            <p><span className="ga-text-secondary">{ja ? '検証方法: ' : 'Method: '}</span>
              {verification.method.includes('hydra') ? 'Hydra Shield' : (ja ? '埋め込みQR' : 'Embedded QR')}</p>
          )}
          {verification.checkedAt && (
            <p><span className="ga-text-secondary">{ja ? '最終検証: ' : 'Last verified: '}</span><time dateTime={verification.checkedAt}>{verification.checkedAt}</time></p>
          )}
          {verification.scope && (
            <p><span className="ga-text-secondary">{ja ? '検証範囲: ' : 'Scope: '}</span>{embeddedVerified
              ? (ja ? '埋め込みCHMデータの署名と作品画像の一致を確認。本人性・制作方法は未確認。' : 'Embedded CHM signature and artwork match checked. Identity and creation method are not checked.')
              : (ja ? '署名のみ。作品画像・本人性・制作方法は未確認。' : 'Signature only. Artwork pixels, identity and creation method are not checked.')}</p>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <button className={button} onClick={() => { setDraft(rooms.join('\n')); setMode('rooms'); }}>
              {ja ? '展示室を編集' : 'Edit rooms'}
            </button>
            <button className={button} onClick={() => {
              setTitleDraft(item.title ?? ''); setCreatorDraft(item.creatorLabel ?? '');
              setTagsDraft(item.tags.join(', ')); setNoteDraft(item.note ?? '');
              setImageDraft(item.imageUrl === item.url ? (pixivEmbedImage(item.url ?? '') ?? '') : (item.imageUrl ?? ''));
              setEditError('');
              setMode('edit');
            }}>{ja ? '情報を編集' : 'Edit info'}</button>
            <button className={button} onClick={() => setMode('remove')}>{ja ? '削除' : 'Remove'}</button>
            <button className={button} onClick={() => setMode(null)}>{ja ? '閉じる' : 'Close'}</button>
          </div>
        </section>
      )}

      {mode === 'edit' && (
        <form className="border ga-border rounded-xl p-3 space-y-3" onSubmit={async (e) => {
          e.preventDefault();
          let nextImage: string | null | undefined;
          const rawImage = imageDraft.trim();
          if (item.url && rawImage !== (item.imageUrl ?? '')) {
            if (!rawImage) {
              nextImage = null;
            } else {
              try {
                const normalized = imageUrl(rawImage);
                if (normalized === item.url) {
                  setEditError(ja
                    ? '作品ページのURLは画像URLに指定できません。空欄にするか、実際の画像ファイルのURLを入力してください。'
                    : 'The artwork page URL cannot be used as the image URL. Clear it or enter a direct image file URL.');
                  return;
                }
                nextImage = normalized;
              } catch {
                setEditError(ja ? '公開HTTPSの画像URLを確認してください。' : 'Check the public HTTPS image URL.');
                return;
              }
            }
          }
          setEditError('');
          const patch: ItemPatch = {
            ...(nextImage !== undefined ? { imageUrl: nextImage } : {}),
            title: titleDraft.trim() || null,
            creatorLabel: creatorDraft.trim() || null,
            tags: [...new Set(tagsDraft.split(/[,\n]/).map(t => t.trim().replace(/^#+/, '')).filter(Boolean))],
            note: noteDraft.trim() || null,
          };
          if (await change(() => updateItem(item, patch), ja ? '情報を保存できません。再読み込みしてください。' : 'Could not save details. Reload and try again.')) {
            setMode('details');
          }
        }}>
          <label className="block space-y-1">
            <span>{ja ? 'タイトル（任意）' : 'Title (optional)'}</span>
            <input className={field} value={titleDraft} maxLength={200} onChange={e => setTitleDraft(e.target.value)} />
          </label>
          {item.url && <label className="block space-y-1">
            <span>{ja ? '公開画像・GIF・動画URL（任意）' : 'Public image, GIF or video URL (optional)'}</span>
            <input type="url" className={field} value={imageDraft} onChange={e => setImageDraft(e.target.value)} />
          </label>}
          <p className="ga-text-secondary text-xs">{ja
            ? 'GIFはそのままアニメーション表示され、動画ファイル（.mp4 / .webm など）はサムネイルの▶から再生できます。'
            : 'GIFs animate in place; video files (such as .mp4 / .webm) play from the thumbnail’s play button.'}</p>
          {editError && <p role="alert" className="ga-status-error border rounded-xl p-3 text-xs">{editError}</p>}
          <label className="block space-y-1">
            <span>{ja ? '作者ラベル（任意・ユーザー入力）' : 'Creator label (optional, user-entered)'}</span>
            <input className={field} value={creatorDraft} maxLength={120} onChange={e => setCreatorDraft(e.target.value)} />
          </label>
          <label className="block space-y-1">
            <span>{ja ? 'タグ（カンマ区切り）' : 'Tags (comma separated)'}</span>
            <input className={field} value={tagsDraft} onChange={e => setTagsDraft(e.target.value)} />
          </label>
          <label className="block space-y-1">
            <span>{ja ? 'メモ（この端末にのみ保存）' : 'Note (stored on this device only)'}</span>
            <textarea className={field} rows={3} value={noteDraft} maxLength={1000} onChange={e => setNoteDraft(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button className={primary} type="submit">{ja ? '情報を保存' : 'Save info'}</button>
            <button className={button} type="button" onClick={() => setMode('details')}>{ja ? 'キャンセル' : 'Cancel'}</button>
          </div>
        </form>
      )}

      {mode === 'rooms' && (
        <div className="space-y-2">
          <label className="block space-y-2">
            <span>{ja ? '展示室名' : 'Room names'}</span>
            <textarea className={field} rows={3} value={draft} onChange={e => setDraft(e.target.value)}
              aria-invalid={!valid} aria-describedby={`rooms-${item.id}`} />
          </label>
          <p id={`rooms-${item.id}`} className="ga-text-secondary">
            {ja ? '1行に1件、各32文字まで。最大8件です。' : 'One per line. Up to 8 rooms, 32 characters each.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button className={primary} disabled={!valid} onClick={async () => {
              if (await change(() => setRooms(item, names), ja ? '展示室を保存できません。再読み込みしてください。' : 'Could not save rooms. Reload and try again.')) setMode('details');
            }}>{ja ? '展示室を保存' : 'Save rooms'}</button>
            <button className={button} onClick={() => setMode('details')}>{ja ? 'キャンセル' : 'Cancel'}</button>
          </div>
        </div>
      )}

      {mode === 'remove' && (
        <div className="space-y-2">
          <p>{ja ? 'この作品をコレクションから削除しますか？' : 'Remove this work from your collection?'}</p>
          <div className="flex flex-wrap gap-2">
            <button className={button} onClick={remove}>{ja ? '削除を確定' : 'Confirm removal'}</button>
            <button className={button} onClick={() => setMode(null)}>{ja ? 'キャンセル' : 'Cancel'}</button>
          </div>
        </div>
      )}

      {note && (
        <div className="border ga-border rounded-xl p-3 space-y-2" data-testid="note-preview">
          <p className="ga-text-secondary text-xs">
            <bdi>{note.author}</bdi> · <bdi>{note.handle}</bdi>
            {note.createdAt && ` · ${note.createdAt.slice(0, 10)}`}
          </p>
          {note.contentWarning && !reveal ? (
            <div className="space-y-2">
              <p>{ja ? '内容警告' : 'Content warning'}: <bdi>{note.contentWarning}</bdi></p>
              <button className={button} onClick={() => setReveal(true)}>
                {ja ? '内容を表示' : 'Show content'}
              </button>
            </div>
          ) : (
            <p className="whitespace-pre-wrap"><bdi>{note.text || (ja ? '本文なし' : 'No text')}</bdi></p>
          )}
          {note.fileCount > 0 && (
            <p className="ga-text-secondary text-xs">
              {ja ? `添付 ${note.fileCount}件（画像は読み込みません）` : `${note.fileCount} attachment(s) (images not loaded)`}
            </p>
          )}
        </div>
      )}
      {previewError && (
        <p role="alert" className="ga-status-error border rounded-xl p-3">
          {ja ? 'プレビューを取得できませんでした。' : 'Could not load the preview.'}
        </p>
      )}

      {mode === null && (
        <div className="flex flex-wrap gap-2">
          <button className={button} onClick={openDetails} aria-expanded={mode === 'details'}>
            {ja ? '詳細' : 'Details'}
          </button>
          {item.url && noteTarget && (
            <button className={button} data-testid="note-preview-button" disabled={previewBusy}
              onClick={async () => {
                setPreviewBusy(true);
                setPreviewError(false);
                try {
                  setNote(await fetchNotePreview(item.url!));
                  setReveal(false);
                } catch {
                  setPreviewError(true);
                } finally {
                  setPreviewBusy(false);
                }
              }}>
              {previewBusy
                ? (ja ? '取得中…' : 'Loading…')
                : note ? (ja ? 'テキストを再取得' : 'Refresh text') : (ja ? '投稿テキストを表示' : 'Show post text')}
            </button>
          )}
        </div>
      )}
      {mode === null && item.url && noteTarget && !note && (
        <p className="ga-text-secondary text-xs">
          {ja
            ? `押すと ${noteTarget.host} に直接接続して、テキストのみ表示します。画像は読み込みません。`
            : `Opens a direct connection to ${noteTarget.host} to load text only. Images are not loaded.`}
        </p>
      )}
    </article>
  );
}

export default function CollectPage() {
  const { locale } = useI18n();
  const ja = locale === 'ja';
  const [items, setItems] = useState<Item[] | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ kind: 'saved' | 'existing' | 'error' | 'cancelled'; text: string } | null>(null);
  const [query, setQuery] = useState('');
  const [room, setRoom] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [initialCapture] = useState(() => {
    if (typeof window === 'undefined') return parseCaptureHash('');
    return parseCaptureHash(window.location.hash);
  });
  const [addOpen, setAddOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [image, setImage] = useState('');
  const [hosts, setHosts] = useState<string[]>([]);
  const [autoAllow, setAutoAllow] = useState(false);
  const [selection, setSelection] = useState<Item[] | null>(null);
  const [confirmBatch, setConfirmBatch] = useState(false);
  const [removed, setRemoved] = useState<Item[]>([]);
  const [addError, setAddError] = useState(() => {
    if (initialCapture.status !== 'invalid') return '';
    return ja
      ? '共有されたURLを追加できません。HTTPSの安全なURLか確認してください。'
      : 'The captured URL cannot be added. Check that it is a safe HTTPS URL.';
  });
  const [pending, setPending] = useState<{ url: string; imageUrl?: string; title: string; source: 'manual' | 'capture' } | null>(
    () => initialCapture.status === 'valid'
      ? {
          url: initialCapture.url,
          ...(initialCapture.imageUrl ? { imageUrl: initialCapture.imageUrl } : {}),
          title: '',
          source: 'capture',
        }
      : null,
  );
  const [consent, setConsent] = useState(false);
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewImport>> | null>(null);
  const [imported, setImported] = useState(false);
  const readError = ja
    ? 'コレクションを読み込めません。ブラウザーの保存設定を確認し、再読み込みしてください。'
    : 'Could not load your collection. Check browser storage settings and reload.';

  const refresh = useCallback(async () => {
    const result = await listItems();
    setItems(result);
  }, []);

  useEffect(() => {
    let active = true;
    listItems().then(result => { if (active) setItems(result); })
      .catch(() => { if (active) setError(readError); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [readError]);
  useEffect(() => connectCollector(
    () => { void refresh().catch(() => setError(readError)); },
    () => setError(ja ? 'Collectorの受信に失敗しました。空き容量を確認してください。' : 'Collector import failed. Check available space.'),
  ), [refresh, ja, readError]);

  const consumeCapture = useCallback((hash: string) => {
    const parsed = parseCaptureHash(hash);
    if (parsed.status === 'none') return;
    // Remove the capture fragment immediately so a reload cannot re-add the URL.
    try { window.history.replaceState(null, '', clearCaptureFragment(window.location.href)); } catch { /* keep going */ }
    if (parsed.status === 'valid') {
      setPending({
        url: parsed.url,
        ...(parsed.imageUrl ? { imageUrl: parsed.imageUrl } : {}),
        title: '',
        source: 'capture',
      });
      setAddOpen(false);
      setAddError('');
      setNotice(null);
    } else {
      setAddError(ja
        ? '共有されたURLを追加できません。HTTPSの安全なURLか確認してください。'
        : 'The captured URL cannot be added. Check that it is a safe HTTPS URL.');
    }
  }, [ja]);

  useEffect(() => {
    if (initialCapture.status === 'none') return;
    try { window.history.replaceState(null, '', clearCaptureFragment(window.location.href)); } catch { /* keep going */ }
  }, [initialCapture.status]);

  useEffect(() => {
    const onHash = () => consumeCapture(window.location.hash);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [consumeCapture]);

  async function run(action: () => Promise<void>, failure: string, refreshList = false) {
    setBusy(true);
    setError('');
    setImported(false);
    try {
      await action();
      if (refreshList) {
        setPreview(null);
        setConsent(false);
        try {
          await refresh();
        } catch {
          setItems(null);
          setError(readError);
        }
      }
      return true;
    } catch {
      setError(failure);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const change: Change = (action, failure) => run(action, failure, true);

  async function remove(works: Item[]) {
    const ok = await change(() => works.length === 1 ? removeItem(works[0]) : removeItems(works),
      ja ? '削除できません。再読み込みしてください。' : 'Could not remove works. Reload and try again.');
    if (ok) {
      setRemoved(works);
      setNotice(null);
      setSelection(null);
      setConfirmBatch(false);
    }
  }

  const startConfirm = () => {
    setAddError('');
    setNotice(null);
    try {
      const page = capturePageUrl(url.trim());
      let preview: string | undefined;
      if (image.trim()) {
        preview = imageUrl(image.trim());
        if (preview === page) {
          setAddError(ja
            ? '作品ページのURLは画像URLに指定できません。画像URLは空欄（Pixivは公式プレビューを使用）にするか、実際の画像ファイルのURLを入力してください。'
            : 'Use the artwork page URL only for the page. Leave the image URL blank (Pixiv uses its official preview) or enter a direct image file URL.');
          return;
        }
      } else {
        preview = pixivEmbedImage(page) ?? undefined;
      }
      setPending({ url: page, ...(preview ? { imageUrl: preview } : {}), title: '', source: 'manual' });
      setAddOpen(false);
    } catch {
      setAddError(ja
        ? '公開HTTPS URLを確認してください。画像URLには実際の画像ファイルのURLを入力し、ページURLは作品ページ欄だけに使ってください。画像URLがない場合は空欄にしてください。'
        : 'Check the public HTTPS URLs. Put the artwork page URL only in the page field and a direct image URL in the image field. Leave the image field blank if you do not have a direct image URL.');
    }
  };

  const confirmSave = async () => {
    if (!pending) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await addUrl(pending.url, { title: pending.title, source: pending.source, ...(pending.imageUrl ? { imageUrl: pending.imageUrl } : {}) });
      setImage('');
      setPending(null);
      setUrl('');
      setQuery('');
      setRoom('');
      setSelectedTag(null);
      setStatusFilter('all');
      setVisibleCount(PAGE_SIZE);
      try { await refresh(); } catch { setItems(null); setError(readError); }
      setNotice(result.status === 'saved'
        ? { kind: 'saved', text: ja ? 'コレクションに保存しました。' : 'Saved to your collection.' }
        : { kind: 'existing', text: ja ? 'このURLはすでにコレクションにあります。' : 'This URL is already in your collection.' });
    } catch {
      setPending(null);
      setNotice({ kind: 'error', text: ja ? '保存できませんでした。再読み込みして確認してください。' : 'Could not save. Reload and check your collection.' });
    } finally {
      setBusy(false);
    }
  };

  const search = query.trim().toLowerCase();
  const allRooms = useMemo(() => [...new Set(items?.flatMap(item => item.rooms) ?? [])].sort(), [items]);
  const allTags = useMemo(() => [...new Set(items?.flatMap(item => item.tags) ?? [])].sort(), [items]);
  const selectedRoom = allRooms.includes(room) ? room : '';
  const activeTag = selectedTag && allTags.includes(selectedTag) ? selectedTag : '';
  const matches = useMemo(() => {
    const filtered = (items ?? []).filter((item) =>
      (!selectedRoom || item.rooms.includes(selectedRoom)) &&
      (!activeTag || item.tags.includes(activeTag)) &&
      (statusFilter === 'all' || (statusFilter === 'verified') === (item.verification.status === 'verified')) &&
      (!search || Boolean(item.title?.toLowerCase().includes(search) || item.creatorLabel?.toLowerCase().includes(search) ||
        item.proof?.title.toLowerCase().includes(search) || item.proof?.author.toLowerCase().includes(search) ||
        item.url?.toLowerCase().includes(search) || item.imageUrl?.toLowerCase().includes(search) || item.tags.some(tag => tag.toLowerCase().includes(search)) ||
        item.rooms.some(name => name.toLowerCase().includes(search)))),
    );
    return filtered.sort((a, b) => {
      if (sortOrder === 'oldest') return Date.parse(a.createdAt) - Date.parse(b.createdAt);
      if (sortOrder === 'title') return displayTitle(a).localeCompare(displayTitle(b));
      if (sortOrder === 'creator') return (a.creatorLabel || a.proof?.author || '').localeCompare(b.creatorLabel || b.proof?.author || '');
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  }, [items, selectedRoom, activeTag, statusFilter, search, sortOrder]);
  const allImageHosts = useMemo(
    () => [...new Set((items ?? []).map(item => hostOf(previewImageFor(item) ?? '')).filter(Boolean))].sort(),
    [items],
  );
  const allowedHosts = autoAllow ? [...new Set([...hosts, ...allImageHosts])] : hosts;

  const urlHint = ja
    ? '公開HTTPS URLを入力してください。既知の追跡パラメーターは除去されます。ログイン情報や秘密の値を含めないでください。'
    : 'Use public HTTPS URLs without credentials or secrets. Known tracking parameters are removed.';

  return (
    <div className="space-y-6 max-w-7xl mx-auto w-full min-w-0 ga-text text-sm [overflow-wrap:anywhere]" data-testid="collect-page">
      <header className="space-y-2 border-b ga-border pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-lg sm:text-2xl lg:text-3xl font-semibold flex items-center gap-2.5">
              <BookMarked className="ga-text-accent" aria-hidden="true" />{ja ? 'マイコレクション' : 'My Collection'}
            </h1>
            <p className="ga-text-secondary text-xs sm:text-sm">CHM Collect · {ja
               ? `このブラウザに保存（${window.location.host}）。画像は許可した配信元のみ表示します。`
               : `Stored in this browser (${window.location.host}). Images load only from sites you allow.`}</p>
          </div>
          <button className={primary} onClick={() => { setAddOpen(v => !v); setPending(null); setAddError(''); }} aria-expanded={addOpen} data-testid="collect-add-toggle">
            <Plus className="inline h-4 w-4" aria-hidden="true" /> {ja ? '作品を追加' : 'Add work'}
          </button>
        </div>
      </header>

      {error && <p role="alert" className="ga-status-error border rounded-xl p-3">{error}</p>}
      {notice && <SaveNotice notice={notice} />}

      {addOpen && (
        <form className="ga-card rounded-2xl p-4 space-y-2" onSubmit={(e) => { e.preventDefault(); startConfirm(); }}>
          <label className="block space-y-2">
            <span>{ja ? '作品ページのURL' : 'Artwork page URL'}</span>
            <input className={field} type="url" id="collect-url" required autoComplete="off" spellCheck={false}
              aria-describedby="collect-hint" placeholder="https://" value={url} onChange={e => setUrl(e.target.value)} />
          </label>
          <p id="collect-hint" className="ga-text-secondary">{urlHint}</p>
          <label className="block space-y-2">
            <span>{ja ? '公開画像・GIF・動画URL（任意）' : 'Public image, GIF or video URL (optional)'}</span>
            <input className={field} type="url" autoComplete="off" spellCheck={false} placeholder="https://" value={image} onChange={e => setImage(e.target.value)} />
          </label>
          <p className="ga-text-secondary text-xs">{ja
            ? '画像・GIF・動画URLには作品ページではなく、メディアファイル自体のURLを入力してください。Pixivの作品ページは空欄にすると公式の埋め込みプレビューを使います。'
            : 'Enter the media file URL, not the artwork page URL. For a Pixiv artwork page, leaving this blank uses Pixiv’s official embed preview.'}</p>
          <button className={primary} type="submit">{ja ? '確認へ' : 'Review'}</button>
        </form>
      )}

      {pending && (
        <section className="ga-card rounded-2xl p-4 space-y-3 border ga-border-strong" data-testid="collect-confirm" aria-live="polite">
          <h2 className="font-semibold text-base">{ja ? 'この作品を保存しますか？' : 'Save this work?'}</h2>
          <p className="ga-text-secondary text-xs">{ja ? '保存先のホスト' : 'Destination host'}: <bdi>{hostOf(pending.url)}</bdi></p>
          <p className="text-xs"><bdi>{pending.url}</bdi></p>
          {pending.imageUrl && <p>{ja ? '画像: ' : 'Image: '}<bdi>{pending.imageUrl}</bdi></p>}
          {pending.source === 'capture' && <p className="ga-text-secondary text-xs">{ja
            ? '共有されたURLです。確認してから保存してください。自動では保存しません。'
            : 'This URL was shared with Collect. Review it before saving; nothing is saved automatically.'}</p>}
          <label className="block space-y-1">
            <span>{ja ? 'タイトル（任意）' : 'Title (optional)'}</span>
            <input className={field} value={pending.title} maxLength={200}
              onChange={e => setPending({ ...pending, title: e.target.value })} />
          </label>
          <p className="ga-status-warning border rounded-xl p-3 text-xs">{ja
            ? 'URLやメモはこのブラウザに平文で保存されます。秘密情報を含めないでください。'
            : 'URLs and notes are stored unencrypted in this browser. Do not include secrets.'}</p>
          <div className="flex flex-wrap gap-2">
            <button className={primary} disabled={busy} onClick={confirmSave} data-testid="collect-confirm-save">
              {ja ? '保存する' : 'Save'}
            </button>
            <button className={button} disabled={busy} onClick={() => {
              setPending(null);
              setNotice({ kind: 'cancelled', text: ja ? 'キャンセルしました。保存していません。' : 'Cancelled. Nothing was saved.' });
            }}>{ja ? 'キャンセル' : 'Cancel'}</button>
          </div>
        </section>
      )}

      {addError && <p role="alert" className="ga-status-error border rounded-xl p-3">{addError}</p>}
      {!items && busy && <p role="status">{ja ? '読み込み中…' : 'Loading…'}</p>}

      {items && <fieldset disabled={busy} className="space-y-4 min-w-0">
        <div className="space-y-3 min-w-0">
          <input className={field} type="search" aria-label={ja ? '検索' : 'Search'} value={query}
            placeholder={ja ? 'タイトル・作者・タグ・展示室・URLで検索' : 'Search title, creator, tag, room or URL'}
            onChange={e => { setQuery(e.target.value); setVisibleCount(PAGE_SIZE); }} />
          <div className="flex flex-wrap items-center gap-2">
            {([
              ['all', ja ? 'すべて' : 'All'],
              ['verified', ja ? '検証済み' : 'Verified'],
              ['unverified', ja ? '未確認' : 'Unverified'],
            ] as const).map(([value, label]) => (
              <button key={value} className={statusFilter === value ? primary : button}
                aria-pressed={statusFilter === value} onClick={() => { setStatusFilter(value); setVisibleCount(PAGE_SIZE); }}>{label}</button>
            ))}
            <select className="ga-input w-auto min-w-0 rounded-xl px-3 py-2 min-h-11 sm:ms-auto" aria-label={ja ? '並び替え' : 'Sort'} value={sortOrder}
              onChange={e => { setSortOrder(e.target.value as SortOrder); setVisibleCount(PAGE_SIZE); }}>
              <option value="newest">{ja ? '新しい順' : 'Newest first'}</option>
              <option value="oldest">{ja ? '古い順' : 'Oldest first'}</option>
              <option value="title">{ja ? 'タイトル順' : 'Title A–Z'}</option>
              <option value="creator">{ja ? '作者順' : 'Creator A–Z'}</option>
            </select>
            {items.length > 0 && <button className={button} aria-pressed={!!selection} onClick={() => { setSelection(selection ? null : []); setConfirmBatch(false); }}>
              {selection ? (ja ? '選択を終了' : 'End selection') : (ja ? '複数選択' : 'Select works')}
            </button>}
          </div>
          {allRooms.length > 0 && <select className={field} aria-label={ja ? '展示室で絞り込む' : 'Filter by room'}
            value={selectedRoom} onChange={e => { setRoom(e.target.value); setVisibleCount(PAGE_SIZE); }}>
            <option value="">{ja ? 'すべての展示室' : 'All rooms'}</option>
            {allRooms.map(name => <option key={name} value={name}>{name}</option>)}
          </select>}
          {allTags.length > 0 && <select className={field} aria-label={ja ? 'タグで絞り込む' : 'Filter by tag'}
            value={activeTag} onChange={e => { setSelectedTag(e.target.value || null); setVisibleCount(PAGE_SIZE); }}>
            <option value="">{ja ? 'すべてのタグ' : 'All tags'}</option>
            {allTags.map(tag => <option key={tag} value={tag}>#{tag}</option>)}
          </select>}
          <p role="status" className="pb-1 ga-text-secondary">
            {!items.length
              ? (ja ? '作品ページを保存して、自分だけのライブラリを作れます。CHM未対応の作品もURLとして保存できます。' : 'Save artwork pages to build your own library. Works without a CHM proof can be saved as URLs too.')
              : !matches.length ? (ja ? '該当する作品はありません。' : 'No matches.') : `${matches.length} / ${items.length}`}
          </p>
          {!items.length && <p className="ga-card p-5 rounded-xl">{ja ? '「作品を追加」で作品ページと画像のURLを入力するか、Chrome版Collectorの画像ボタンで収集できます。保存済みのファイルは下のバックアップ欄から復元できます。' : 'Use Add work to enter a page and image URL, collect images with the Chrome Collector button, or restore a backup below.'}</p>}
          {(allImageHosts.length > 0 || allowedHosts.length > 0) && <div className="space-y-1">
            <div className="flex flex-wrap gap-2 items-center">
              {allImageHosts.length > 0 && <label className="inline-flex items-center gap-2 min-h-11 cursor-pointer">
                <input type="checkbox" className="size-5" checked={autoAllow} onChange={e => {
                  const checked = e.target.checked;
                  setAutoAllow(checked);
                  if (!checked) setHosts([]);
                }} />
                {ja ? 'すべてのサムネイルを許可' : 'Allow all thumbnails'}
              </label>}
              {allowedHosts.length > 0 && <>
                <span>{ja ? 'この画面で許可中' : 'Allowed until you leave'}</span>
                {allowedHosts.map(host => <button className={button} key={host} onClick={() => {
                  const next = allowedHosts.filter(h => h !== host);
                  setAutoAllow(false);
                  setHosts(next);
                }}>{host} ×</button>)}
                <button className={button} onClick={() => { setAutoAllow(false); setHosts([]); }}>{ja ? 'すべての画像を停止' : 'Stop all images'}</button>
              </>}
            </div>
            {autoAllow && <p className="ga-text-secondary text-xs">{ja
              ? 'この画面に表示するすべての画像配信元に接続します。IPアドレス等が相手に伝わります。この画面を離れると解除されます。'
              : 'Connects to every image host shown here and shares your IP address with it. Cleared when you leave this page.'}</p>}
          </div>}
          {selection && selection.length > 0 && <div className="flex gap-2 items-center flex-wrap">
            {confirmBatch ? <>
              <p>{ja ? `非表示の作品も含め、選択した${selection.length}件を削除しますか？` : `Remove ${selection.length} selected works, including hidden selections?`}</p>
              <button className={button} onClick={() => remove(selection)}>{ja ? '削除を確定' : 'Confirm removal'}</button>
              <button className={button} onClick={() => setConfirmBatch(false)}>{ja ? 'キャンセル' : 'Cancel'}</button>
            </> : <button className={button} onClick={() => setConfirmBatch(true)}>{ja ? `選択した${selection.length}件を削除` : `Remove selected (${selection.length})`}</button>}
          </div>}
          {removed.length > 0 && <div className="flex gap-3 items-center flex-wrap">
            <span role="status">{ja ? `${removed.length}件を削除しました。` : `Removed: ${removed.length}`}</span>
            <button className={button} onClick={async () => {
              if (await change(() => restoreItems(removed), ja ? '復元できません。重複や空き容量を確認してください。' : 'Cannot restore. Check duplicates and available space.')) setRemoved([]);
            }}>{ja ? '削除を取り消す' : 'Undo removal'}</button>
          </div>}
          <div className="columns-[18rem] gap-4">
            {matches.slice(0, visibleCount).map(item => {
              const host = hostOf(previewImageFor(item) ?? '');
              const selected = selection?.some(work => work.id === item.id);
              return <CollectionEntry key={item.id} item={item} change={change} allowed={!!host && allowedHosts.includes(host)}
                allow={() => { if (host) setHosts(prev => prev.includes(host) ? prev : [...prev, host]); }}
                remove={() => remove([item])} selected={selected} toggle={() => {
                  setConfirmBatch(false);
                  if (selection) setSelection(selected ? selection.filter(work => work.id !== item.id) : [...selection, item]);
                }} />;
            })}
          </div>
          {matches.length > visibleCount && (
            <button className={button} onClick={() => setVisibleCount(n => n + PAGE_SIZE)}>
              {ja ? 'さらに表示' : 'Show more'}
            </button>
          )}
        </div>

        <section id="collect-backup" className="ga-card rounded-2xl p-4 space-y-3" aria-labelledby="collect-backup-title">
          <h2 id="collect-backup-title" className="font-semibold text-base">{ja ? 'バックアップ・移行' : 'Backup & migrate'}</h2>
          <EncryptedBackup ja={ja} onRestored={() => { setRemoved([]); void refresh().catch(() => setError(readError)); }} />
          <h3 className="font-semibold">{ja ? '従来の形式でインポート（平文）' : 'Import legacy JSON (plaintext)'}</h3>
          <label className="block space-y-2">
            <span>{ja ? 'インポートするファイル' : 'Import file'}</span>
            <input className={`${field} block`} type="file" accept=".chmcollect.json,application/json"
              onChange={e => {
                const file = e.target.files?.[0];
                e.target.value = '';
                setPreview(null);
                if (file) void run(async () => setPreview(await previewImport(file)),
                  ja ? 'ファイルを確認できません。内容とサイズを確認してください。' : 'Cannot verify this file. Check its contents and size.');
              }} />
          </label>
          {preview && <>
            <p role="status">{ja
              ? `追加: ${preview.added}件 / 重複: ${preview.duplicates}件 / 競合: ${preview.conflicts}件`
              : `New: ${preview.added} / Duplicates: ${preview.duplicates} / Conflicts: ${preview.conflicts}`}</p>
            {preview.conflicts > 0 && <p className="ga-text-secondary text-xs">{ja
              ? '競合は既存データを上書きしません。必要な場合はエクスポートで退避してから個別に編集してください。'
              : 'Conflicts leave existing data untouched. Export a backup and edit them individually if needed.'}</p>}
            <p className="ga-text-secondary text-xs">{ja
              ? '取り込んだ証明は端末内で再検証します。過去の検証表示は信用しません。'
              : 'Imported proofs are re-verified locally. Previous verification claims are not trusted.'}</p>
            <div className="flex flex-wrap gap-2">
              <button className={primary} disabled={!preview.added} onClick={async () => {
                const commit = preview.commit;
                setPreview(null);
                if (await change(() => commit(), ja ? 'インポートできません。ファイルを選び直してください。' : 'Import failed. Select the file again.')) {
                  setQuery('');
                  setRoom('');
                  setImported(true);
                }
              }}>{ja ? 'インポートを確定' : 'Confirm import'}</button>
              <button className={button} onClick={() => setPreview(null)}>{ja ? 'キャンセル' : 'Cancel'}</button>
            </div>
          </>}
          {imported && <p role="status">{ja ? 'インポートしました。' : 'Import complete.'}</p>}
          <h3 className="border-t ga-border pt-3 font-semibold">{ja ? 'エクスポート' : 'Export'}</h3>
          <p id="collect-warning" className="ga-status-warning rounded-xl p-3 border text-xs">
            {ja ? 'ファイルは暗号化されません。ファイルを持つ人は誰でも作品URL・Proof・メモ・展示室名を読めます。公開せず、安全に保管してください。' : 'This file is not encrypted. Anyone with the file can read artwork URLs, proofs, notes and room names. Keep it private.'}
          </p>
          <label className="flex items-center gap-2 min-h-11">
            <input type="checkbox" className="size-4 shrink-0" aria-describedby="collect-warning" checked={consent} onChange={e => setConsent(e.target.checked)} />
            {ja ? '平文での保存に同意する' : 'I agree to save an unencrypted file'}
          </label>
          <button className={button} disabled={!consent} onClick={() => {
            setConsent(false);
            void run(downloadCollection, ja ? 'エクスポートできませんでした。' : 'Could not export your collection.');
          }}>{ja ? '平文でエクスポート' : 'Export plaintext'}</button>
        </section>
      </fieldset>}
    </div>
  );
}
