import { useEffect, useState } from 'react';
import { BookMarked } from 'lucide-react';
import { Link } from 'react-router-dom';
import { addUrl, exportCollection, listItems, previewImport, removeItem, setRooms, type Item } from '../core/collect/store';
import { fetchNotePreview, parseNoteUrl, type NotePreview } from '../core/collect/preview';
import { useI18n } from '../i18n/context';

const field = 'ga-input min-w-0 w-full rounded-xl px-3 py-2 min-h-11';
const button = 'ga-btn-secondary rounded-xl px-3 py-2 min-h-11 cursor-pointer disabled:opacity-50';
const primary = 'ga-btn-primary rounded-xl px-4 py-2 min-h-11 font-semibold cursor-pointer disabled:opacity-50';

type Change = (action: () => Promise<void>, failure: string) => Promise<boolean>;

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

function CollectionEntry({ item, change }: { item: Item; change: Change }) {
  const { locale } = useI18n();
  const ja = locale === 'ja';
  const [mode, setMode] = useState<'edit' | 'remove' | null>(null);
  const [draft, setDraft] = useState('');
  const [note, setNote] = useState<NotePreview | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const [reveal, setReveal] = useState(false);
  const { proof, rooms } = item;
  const noteTarget = item.url ? parseNoteUrl(item.url) : null;
  const names = [...new Set(draft.split('\n').map(name => name.trim()).filter(Boolean))];
  const valid = names.length <= 8 && names.every(name => name.length <= 32);

  return (
    <article className="space-y-3 border-t ga-border py-4 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold text-base"><bdi>{proof ? proof.title || proof.workKey : item.url}</bdi></h2>
        {proof ? (
          <Link className="ga-text-accent underline py-2" to={`/verify#proof=${encodeURIComponent(proof.token)}`}>
            {ja ? '再検証' : 'Reverify'}
          </Link>
        ) : <span className="ga-text-secondary">{ja ? '未確認' : 'Unverified'}</span>}
      </div>
      {proof && <p className="ga-text-secondary">
        {proof.author && <bdi className="block">{proof.author}</bdi>}
        {ja ? '署名有効 · 画像の一致は未確認' : 'Signature valid · Image not checked'}
      </p>}
      {rooms.length > 0 && (
        <ul aria-label={ja ? '展示室' : 'Rooms'} className="flex flex-wrap gap-2">
          {rooms.map(room => <li className="border ga-border rounded-lg px-2 py-1" key={room}><bdi>{room}</bdi></li>)}
        </ul>
      )}
      {mode === 'edit' && (
        <label className="block space-y-2">
          <span>{ja ? '展示室名' : 'Room names'}</span>
          <textarea className={field} rows={3} value={draft} onChange={e => setDraft(e.target.value)}
            aria-invalid={!valid} aria-describedby={`rooms-${item.id}`} />
        </label>
      )}
      {mode === 'edit' && <p id={`rooms-${item.id}`} className="ga-text-secondary">
        {ja ? '1行に1件、各32文字まで。最大8件です。' : 'One per line. Up to 8 rooms, 32 characters each.'}
      </p>}
      {mode === 'remove' && <p>{ja ? 'この作品をコレクションから削除しますか？' : 'Remove this work from your collection?'}</p>}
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
      <div className="flex flex-wrap gap-2">
        {!mode && <>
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
                : note ? (ja ? '再取得' : 'Refresh preview') : (ja ? 'Embedプレビュー' : 'Embed preview')}
            </button>
          )}
          <button className={button} onClick={() => { setDraft(rooms.join('\n')); setMode('edit'); }}>
            {ja ? '展示室を編集' : 'Edit rooms'}
          </button>
          <button className={button} onClick={() => setMode('remove')}>{ja ? '削除' : 'Remove'}</button>
        </>}
        {mode === 'edit' && <button className={primary} disabled={!valid} onClick={async () => {
          if (await change(() => setRooms(item, names), ja ? '展示室を保存できません。再読み込みしてください。' : 'Could not save rooms. Reload and try again.')) setMode(null);
        }}>{ja ? '展示室を保存' : 'Save rooms'}</button>}
        {mode === 'remove' && <button className={button} onClick={() =>
          change(() => removeItem(item), ja ? '削除できません。再読み込みしてください。' : 'Could not remove the work. Reload and try again.')
        }>{ja ? '削除を確定' : 'Confirm removal'}</button>}
        {mode && <button className={button} onClick={() => setMode(null)}>{ja ? 'キャンセル' : 'Cancel'}</button>}
      </div>
      {item.url && noteTarget && !note && (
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
  const [query, setQuery] = useState('');
  const [room, setRoom] = useState('');
  const [url, setUrl] = useState('');
  const [consent, setConsent] = useState(false);
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewImport>> | null>(null);
  const [imported, setImported] = useState(false);
  const readError = ja ? 'コレクションを読み込めません。ブラウザーの保存設定を確認し、再読み込みしてください。' : 'Could not load your collection. Check browser storage settings and reload.';

  useEffect(() => {
    let active = true;
    listItems().then(result => { if (active) setItems(result); })
      .catch(() => { if (active) setError(readError); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [readError]);

  async function run(action: () => Promise<void>, failure: string, refresh = false) {
    setBusy(true);
    setError('');
    setImported(false);
    try {
      await action();
      if (refresh) {
        setPreview(null);
        setConsent(false);
        try {
          setItems(await listItems());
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

  const search = query.trim().toLowerCase();
  const allRooms = [...new Set(items?.flatMap(item => item.rooms))].sort();
  const selectedRoom = allRooms.includes(room) ? room : '';
  const matches = items?.filter(({ proof, url, rooms }) =>
    (!selectedRoom || rooms.includes(selectedRoom)) &&
    [proof?.title, proof?.author, proof?.workKey, url, ...rooms].some(text => text?.toLowerCase().includes(search)),
  );
  const urlHint = ja ? '認証情報・クエリ・フラグメントを含まないHTTPSのURLを入力してください。' : 'Use an HTTPS URL without credentials, a query or a fragment.';

  return (
    <div className="space-y-6 max-w-4xl mx-auto w-full min-w-0 ga-text text-sm" data-testid="collect-page">
      <header className="space-y-2 border-b ga-border pb-4">
        <h1 className="text-lg sm:text-2xl lg:text-3xl font-semibold flex items-center gap-2.5">
          <BookMarked className="ga-text-accent" aria-hidden="true" />CHM Collect
        </h1>
        <p className="ga-text-secondary">{ja ? 'このブラウザーに作品の参照を保存します。画像の取得や外部との同期は行いません。' : 'Save artwork references in this browser. No images are fetched and nothing is synced.'}</p>
      </header>
      {error && <p role="alert" className="ga-status-error border rounded-xl p-3">{error}</p>}
      {!items && busy && <p role="status">{ja ? '読み込み中…' : 'Loading…'}</p>}
      {items && <fieldset disabled={busy} className="space-y-4 min-w-0">
        <form className="space-y-2" onSubmit={async e => {
          e.preventDefault();
          if (await change(() => addUrl(url.trim()), `${ja ? '追加できませんでした。' : 'Could not add URL. '}${urlHint}`)) {
            setUrl('');
            setQuery('');
            setRoom('');
          }
        }}>
          <label htmlFor="collect-url">{ja ? '作品URL' : 'Artwork URL'}</label>
          <div className="flex flex-wrap gap-2">
            <input className={`${field} flex-1 basis-56`} type="url" id="collect-url" required autoComplete="off" spellCheck={false}
              aria-describedby="collect-hint" placeholder="https://" value={url} onChange={e => setUrl(e.target.value)} />
            <button className={primary} type="submit">{ja ? 'URLを追加' : 'Add URL'}</button>
          </div>
          <p id="collect-hint" className="ga-text-secondary">{urlHint}</p>
        </form>
        <div className="ga-card rounded-2xl px-4 pt-4 space-y-3 min-w-0">
          {allRooms.length > 0 && <select className={field} aria-label={ja ? '展示室で絞り込む' : 'Filter by room'}
            value={selectedRoom} onChange={e => setRoom(e.target.value)}>
            <option value="">{ja ? 'すべての展示室' : 'All rooms'}</option>
            {allRooms.map(name => <option key={name} value={name}>{name}</option>)}
          </select>}
          <input className={field} type="search" aria-label={ja ? '検索' : 'Search'} value={query}
            placeholder={ja ? '作品名・作者・展示室・URLで検索' : 'Search title, author, room or URL'}
            onChange={e => setQuery(e.target.value)} />
          <p role="status" className="pb-3 ga-text-secondary">
            {!items.length ? (ja ? '検証画面から作品を保存するか、未確認のURLを追加してください。' : 'Save a work from Verify or add an unverified URL.')
              : !matches?.length ? (ja ? '該当する作品はありません。' : 'No matches.') : `${matches.length} / ${items.length}`}
          </p>
          {matches?.map(item => <CollectionEntry key={item.id} item={item} change={change} />)}
        </div>
        <section className="ga-card rounded-2xl p-4 space-y-3">
          <h2 className="font-semibold text-base">{ja ? 'インポート' : 'Import'}</h2>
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
            <p role="status">{ja ? `追加: ${preview.added}件 / 重複: ${preview.duplicates}件` : `New: ${preview.added} / Duplicates: ${preview.duplicates}`}</p>
            {preview.conflicts > 0 && <p>{ja ? `競合: ${preview.conflicts}件。証明または展示室が異なります。先の内容を維持します。` : `Conflicts: ${preview.conflicts}. Proofs or rooms differ. The first entry is kept.`}</p>}
            <div className="flex flex-wrap gap-2">
              <button className={primary} disabled={!preview.added} onClick={async () => {
                setPreview(null);
                if (await change(preview.commit, ja ? 'インポートできません。ファイルを選び直してください。' : 'Import failed. Select the file again.')) {
                  setQuery('');
                  setRoom('');
                  setImported(true);
                }
              }}>{ja ? 'インポートを確定' : 'Confirm import'}</button>
              <button className={button} onClick={() => setPreview(null)}>{ja ? 'キャンセル' : 'Cancel'}</button>
            </div>
          </>}
          {imported && <p role="status">{ja ? 'インポートしました。' : 'Import complete.'}</p>}
          <h2 className="border-t ga-border pt-4 font-semibold text-base">{ja ? 'エクスポート' : 'Export'}</h2>
          <p id="collect-warning" className="ga-status-warning rounded-xl p-3 border">
            {ja ? 'ファイルは暗号化されません。ファイルを持つ人は誰でも作品URL・Proof・展示室名を読めます。公開せず、安全に保管してください。' : 'This file is not encrypted. Anyone with the file can read artwork URLs, proofs and room names. Keep it private.'}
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
