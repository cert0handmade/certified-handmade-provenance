import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookMarked, CheckCircle2, CircleX, ExternalLink, Plus, Puzzle, Shuffle, Smartphone, Tag, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  addUrl, listItems, removeItem, removeItems, restoreItems, setRooms, setVerification, updateItem,
  type Item, type ItemPatch,
} from '../core/collect/store';
import { fetchNotePreview, parseNoteUrl, type NotePreview } from '../core/collect/preview';
import { fetchEmbedImage } from '../core/collect/embed';
import { mediaKind } from '../core/collect/media';
import { verifyCollectImage } from '../core/collect/verifyImage';
import { clearCaptureFragment, parseCaptureHash } from '../core/collect/capture';
import { imageUrl, isDeviantArtPage, isPrivateChatUrl, pixivEmbedImage } from '../core/collect/url';
import ArtworkPreview from './ArtworkPreview';
import { connectCollector } from '../core/collect/bridge';
import { useI18n } from '../i18n/context';

const field = 'ga-input min-w-0 w-full rounded-xl px-3 py-2 min-h-11';
const button = 'ga-btn-secondary rounded-xl px-3 py-2 min-h-11 cursor-pointer disabled:opacity-50';
const primary = 'ga-btn-primary rounded-xl px-4 py-2 min-h-11 font-semibold cursor-pointer disabled:opacity-50';
const chip = 'inline-flex items-center gap-1.5 rounded-full border ga-border px-2.5 py-1 text-xs';
const PAGE_SIZE = 24;

type Change = (action: () => Promise<void>, failure: string) => Promise<boolean>;
type SortOrder = 'newest' | 'oldest' | 'title' | 'creator' | 'shuffle';

function hostOf(url: string): string {
  try { return new URL(url).host; } catch { return ''; }
}

function isMobileOrTablet(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua)) return true;
  if (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1) return true;
  return false;
}

function displayTitle(item: Item): string {
  if (item.title) return item.title;
  if (item.proof) return item.proof.title || item.proof.workKey;
  return item.url ?? '';
}

function visibleTitle(item: Item): string {
  const candidate = item.title?.trim() || item.proof?.title?.trim() || '';
  if (!candidate) return '';
  if (/^(?:https?:\/\/|www\.|[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S*)/i.test(candidate)) return '';
  return candidate;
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
  onSelectTag: (tag: string) => void;
}

function CollectionEntry({ item, change, allowed, allow, remove, selected, toggle, onSelectTag }: EntryProps) {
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
  const [quickTagOpen, setQuickTagOpen] = useState(false);
  const [quickTagInput, setQuickTagInput] = useState('');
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
      const patch: ItemPatch = {
        imageUrl: result.imageUrl,
        ...(!item.title && result.title ? { title: result.title } : {}),
        ...(!item.creatorLabel && result.creatorLabel ? { creatorLabel: result.creatorLabel } : {}),
        ...(!item.note && result.note ? { note: result.note } : {}),
      };
      const saved = await change(
        () => updateItem(item, patch),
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
    <article className="ga-card rounded-2xl p-3 mb-4 break-inside-avoid space-y-3 [overflow-wrap:anywhere] [content-visibility:auto] [contain-intrinsic-size:280px]" data-testid="collect-item">
      {selected !== undefined && <label className="flex items-center min-h-11 gap-2 cursor-pointer">
        <input type="checkbox" className="size-5" checked={selected} onChange={toggle} aria-label={`${ja ? '選択' : 'Select'} ${displayTitle(item)}`} />
        {ja ? '選択' : 'Select'}
      </label>}
      {imageSrc && item.url && <ArtworkPreview key={imageSrc} ja={ja} src={imageSrc} page={item.url}
        title={displayTitle(item)} allowed={allowed} allow={allow} onExpand={() => setLoadedSrc(imageSrc)} />}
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
          {visibleTitle(item) && (
            <h2 className="font-semibold text-base"><bdi>{visibleTitle(item)}</bdi></h2>
          )}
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
          {(verified || verificationFailed) && (
            <span className={chip} data-testid="collect-status">
              {verified
                ? <><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />{embeddedVerified
                  ? (ja ? '検証済み（QR/Hydra）' : 'Verified (QR/Hydra)')
                  : (ja ? '検証済み（署名）' : 'Verified (signature)')}</>
                : <><CircleX className="h-3.5 w-3.5" aria-hidden="true" />{ja ? '検証失敗' : 'Verification failed'}</>}
            </span>
          )}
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
      <div className="flex flex-wrap items-center gap-1.5">
        {item.tags.length > 0 && (
          <ul aria-label={ja ? 'タグ' : 'Tags'} className="flex flex-wrap items-center gap-1.5">
            {item.tags.map(tag => (
              <li key={tag} className="inline-flex items-center gap-1 border ga-border rounded-lg px-2 py-0.5 text-xs">
                <button type="button" className="cursor-pointer hover:underline" onClick={() => onSelectTag(tag)}>
                  <bdi>#{tag}</bdi>
                </button>
                {quickTagOpen && (
                  <button
                    type="button"
                    aria-label={ja ? `タグ ${tag} を削除` : `Remove tag ${tag}`}
                    className="ga-text-secondary hover:ga-text cursor-pointer"
                    onClick={() => void change(
                      () => updateItem(item, { tags: item.tags.filter(t => t !== tag) }),
                      ja ? 'タグを更新できませんでした。' : 'Could not update tags.',
                    )}
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          data-testid="quick-tag-toggle"
          className="inline-flex items-center gap-1 rounded-lg border ga-border px-2 py-0.5 text-xs ga-text-secondary hover:ga-text cursor-pointer"
          onClick={() => { setQuickTagOpen(v => !v); setQuickTagInput(''); }}
        >
          <Plus className="h-3 w-3" aria-hidden="true" />
          <span>{ja ? 'タグ' : 'Tag'}</span>
        </button>
      </div>
      {quickTagOpen && (
        <form
          className="flex items-center gap-1.5"
          onSubmit={async (e) => {
            e.preventDefault();
            const added = quickTagInput
              .split(/[,、\n]/)
              .map(t => t.trim().replace(/^#+/, ''))
              .filter(Boolean);
            if (!added.length) return;
            const merged = [...new Set([...item.tags, ...added])];
            const ok = await change(
              () => updateItem(item, { tags: merged }),
              ja ? 'タグを保存できませんでした。' : 'Could not save tags.',
            );
            if (ok) {
              setQuickTagInput('');
              setQuickTagOpen(false);
            }
          }}
        >
          <input
            className="ga-input min-w-0 flex-1 rounded-lg px-2.5 py-1 text-xs min-h-9"
            aria-label={ja ? 'タグを追加' : 'Add tag'}
            placeholder={ja ? 'タグを入力（カンマ区切り）' : 'Add tag (comma separated)'}
            value={quickTagInput}
            onChange={e => setQuickTagInput(e.target.value)}
          />
          <button type="submit" className="ga-btn-primary rounded-lg px-2.5 py-1 text-xs font-semibold min-h-9 cursor-pointer">
            {ja ? '追加' : 'Add'}
          </button>
        </form>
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
  const [room, setRoom] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [shuffleOrder, setShuffleOrder] = useState<Record<string, number>>({});
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [initialCapture] = useState(() => {
    if (typeof window === 'undefined') return parseCaptureHash('');
    return parseCaptureHash(window.location.hash);
  });
  const [selection, setSelection] = useState<Item[] | null>(null);
  const [confirmBatch, setConfirmBatch] = useState(false);
  const [removed, setRemoved] = useState<Item[]>([]);
  const [collectorDetected, setCollectorDetected] = useState(false);
  const mobileOrTablet = useMemo(() => isMobileOrTablet(), []);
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
    () => setCollectorDetected(true),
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
    try {
      await action();
      if (refreshList) {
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

  const confirmSave = async () => {
    if (!pending) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await addUrl(pending.url, { title: pending.title, source: pending.source, ...(pending.imageUrl ? { imageUrl: pending.imageUrl } : {}) });
      setPending(null);
      setRoom('');
      setSelectedTag(null);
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

  const allRooms = useMemo(() => [...new Set(items?.flatMap(item => item.rooms) ?? [])].sort(), [items]);
  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items ?? []) {
      for (const tag of item.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [items]);
  const allTags = useMemo(() => tagCounts.map(([tag]) => tag), [tagCounts]);
  const selectedRoom = allRooms.includes(room) ? room : '';
  const activeTag = selectedTag && allTags.includes(selectedTag) ? selectedTag : '';
  const triggerShuffle = useCallback(() => {
    const next: Record<string, number> = {};
    for (const item of items ?? []) next[item.id] = Math.random();
    setShuffleOrder(next);
    setSortOrder('shuffle');
    setVisibleCount(PAGE_SIZE);
  }, [items]);
  const matches = useMemo(() => {
    const filtered = (items ?? []).filter((item) =>
      (!selectedRoom || item.rooms.includes(selectedRoom)) &&
      (!activeTag || item.tags.includes(activeTag)),
    );
    return filtered.sort((a, b) => {
      if (sortOrder === 'shuffle') return (shuffleOrder[a.id] ?? 0) - (shuffleOrder[b.id] ?? 0);
      if (sortOrder === 'oldest') return Date.parse(a.createdAt) - Date.parse(b.createdAt);
      if (sortOrder === 'title') return displayTitle(a).localeCompare(displayTitle(b));
      if (sortOrder === 'creator') return (a.creatorLabel || a.proof?.author || '').localeCompare(b.creatorLabel || b.proof?.author || '');
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  }, [items, selectedRoom, activeTag, sortOrder, shuffleOrder]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto w-full min-w-0 ga-text text-sm [overflow-wrap:anywhere]" data-testid="collect-page">
      <header className="space-y-2 border-b ga-border pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-lg sm:text-2xl lg:text-3xl font-semibold flex items-center gap-2.5">
              <BookMarked className="ga-text-accent" aria-hidden="true" />{ja ? 'マイコレクション' : 'My Collection'}
            </h1>
            <p className="ga-text-secondary text-xs sm:text-sm">CHM Collect · {ja
               ? `このブラウザに保存（${window.location.host}）。ブラウザ拡張機能やUserscriptから作品を追加できます。`
               : `Stored in this browser (${window.location.host}). Add works from the browser extension or Userscript.`}</p>
          </div>
        </div>
      </header>

      {error && <p role="alert" className="ga-status-error border rounded-xl p-3">{error}</p>}
      {notice && <SaveNotice notice={notice} />}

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
          <div className="flex flex-wrap items-center gap-2">
            <select className="ga-input w-auto min-w-0 rounded-xl px-3 py-2 min-h-11 sm:ms-auto" aria-label={ja ? '並び替え' : 'Sort'} value={sortOrder}
              onChange={e => {
                const next = e.target.value as SortOrder;
                if (next === 'shuffle') triggerShuffle();
                else { setSortOrder(next); setVisibleCount(PAGE_SIZE); }
              }}>
              <option value="newest">{ja ? '新しい順' : 'Newest first'}</option>
              <option value="oldest">{ja ? '古い順' : 'Oldest first'}</option>
              <option value="title">{ja ? 'タイトル順' : 'Title A–Z'}</option>
              <option value="creator">{ja ? '作者順' : 'Creator A–Z'}</option>
              <option value="shuffle">{ja ? 'シャッフル' : 'Shuffled'}</option>
            </select>
            {items.length > 1 && (
              <button
                type="button"
                data-testid="collect-shuffle-btn"
                className={sortOrder === 'shuffle' ? primary : button}
                onClick={triggerShuffle}
              >
                <Shuffle className="inline h-4 w-4 me-1" aria-hidden="true" />
                {ja ? 'シャッフル' : 'Shuffle'}
              </button>
            )}
            {items.length > 0 && <button className={button} aria-pressed={!!selection} onClick={() => { setSelection(selection ? null : []); setConfirmBatch(false); }}>
              {selection ? (ja ? '選択を終了' : 'End selection') : (ja ? '複数選択' : 'Select works')}
            </button>}
          </div>
          {tagCounts.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5" data-testid="collect-tag-bar" aria-label={ja ? 'タグまとめ' : 'Tags'}>
              <Tag className="h-3.5 w-3.5 ga-text-secondary shrink-0" aria-hidden="true" />
              <button
                type="button"
                className={!activeTag ? primary : button}
                aria-pressed={!activeTag}
                onClick={() => { setSelectedTag(null); setVisibleCount(PAGE_SIZE); }}
              >
                {ja ? 'すべて' : 'All'} ({items.length})
              </button>
              {tagCounts.map(([tag, count]) => (
                <button
                  type="button"
                  key={tag}
                  className={activeTag === tag ? primary : button}
                  aria-pressed={activeTag === tag}
                  onClick={() => { setSelectedTag(activeTag === tag ? null : tag); setVisibleCount(PAGE_SIZE); }}
                >
                  #{tag} ({count})
                </button>
              ))}
            </div>
          )}
          {allRooms.length > 0 && <select className={field} aria-label={ja ? '展示室で絞り込む' : 'Filter by room'}
            value={selectedRoom} onChange={e => { setRoom(e.target.value); setVisibleCount(PAGE_SIZE); }}>
            <option value="">{ja ? 'すべての展示室' : 'All rooms'}</option>
            {allRooms.map(name => <option key={name} value={name}>{name}</option>)}
          </select>}
          <p role="status" className="pb-1 ga-text-secondary">
            {!items.length
              ? (ja ? '作品ページを保存して、自分だけのライブラリを作れます。CHM未対応の作品もURLとして保存できます。' : 'Save artwork pages to build your own library. Works without a CHM proof can be saved as URLs too.')
              : !matches.length ? (ja ? '該当する作品はありません。' : 'No matches.') : `${matches.length} / ${items.length}`}
          </p>
          {!items.length && <p className="ga-card p-5 rounded-xl">{ja ? 'ブラウザ拡張機能（Collector）またはUserscriptから作品を収集できます。別端末との同期は「同期・データ保存」からGoogle Driveで行えます。' : 'Collect works using the browser extension (Collector) or Userscript. Sync across devices with Google Drive from Sync & Save data.'}</p>}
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
              return <CollectionEntry key={item.id} item={item} change={change} allowed={!!host}
                allow={() => {}}
                onSelectTag={(tag) => { setSelectedTag(prev => prev === tag ? null : tag); setVisibleCount(PAGE_SIZE); }}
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
      </fieldset>}

      {!collectorDetected && <footer className="border-t ga-border pt-4">
        {mobileOrTablet ? (
          <a
            href="https://github.com/cert0handmade/certified-handmade-provenance/releases/latest"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="collect-userscript-link"
            className="ga-card rounded-2xl p-4 flex items-center justify-between gap-3 hover:border-[var(--ga-accent)] transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="grid place-items-center size-10 rounded-xl bg-[var(--ga-accent)]/15 text-[var(--ga-accent)] shrink-0">
                <Smartphone className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="font-semibold text-sm ga-text truncate">
                  Certified Handmade Art Collector (Userscript)
                </div>
                <p className="ga-text-secondary text-xs">
                  {ja
                    ? 'スマホ・タブレット向け Userscript を GitHub Releases から入手'
                    : 'Get the mobile & tablet Userscript from GitHub Releases'}
                </p>
              </div>
            </div>
            <ExternalLink className="h-4 w-4 ga-text-secondary shrink-0" aria-hidden="true" />
          </a>
        ) : (
          <a
            href="https://chromewebstore.google.com/detail/certified-handmade-art-co/jjdoahjopkbchackieondjdkblojifgn"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="collect-extension-link"
            className="ga-card rounded-2xl p-4 flex items-center justify-between gap-3 hover:border-[var(--ga-accent)] transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="grid place-items-center size-10 rounded-xl bg-[var(--ga-accent)]/15 text-[var(--ga-accent)] shrink-0">
                <Puzzle className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="font-semibold text-sm ga-text truncate">
                  Certified Handmade Art Collector
                </div>
                <p className="ga-text-secondary text-xs">
                  {ja
                    ? 'Chrome ウェブストアから拡張機能を入手して、ワンクリックで作品を収集'
                    : 'Get the Chrome extension from the Chrome Web Store to collect artworks in one click'}
                </p>
              </div>
            </div>
            <ExternalLink className="h-4 w-4 ga-text-secondary shrink-0" aria-hidden="true" />
          </a>
        )}
      </footer>}
    </div>
  );
}
