import { useRef, useState, type FormEvent } from 'react';
import { decryptSave, encryptSave } from '../core/collect/save';
import { exportCollection, previewImport } from '../core/collect/store';

const field = 'ga-input block min-w-0 w-full rounded-xl px-3 py-2 min-h-11 mt-1';
const primary = 'ga-btn-primary rounded-xl px-4 py-2 min-h-11 font-semibold cursor-pointer disabled:opacity-50';
const secondary = 'ga-btn-secondary rounded-xl px-3 py-2 min-h-11 cursor-pointer disabled:opacity-50';
type Preview = Awaited<ReturnType<typeof previewImport>>;

function download(blob: Blob) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = 'collection.chmsave';
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

export default function EncryptedBackup({ ja, onRestored }: { ja: boolean; onRestored: () => void }) {
  const password = useRef<HTMLInputElement>(null);
  const confirm = useRef<HTMLInputElement>(null);
  const restore = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const heading = <h3 className="font-semibold">{ja ? '暗号化バックアップ' : 'Encrypted backup'} (.chmsave)</h3>;
  if (!globalThis.crypto?.subtle || !globalThis.CompressionStream || !globalThis.DecompressionStream) {
    return <>{heading}<p role="status">{ja ? '暗号化には HTTPS と対応ブラウザーが必要です。' : 'Encryption requires HTTPS and a browser with Web Crypto and gzip support.'}</p></>;
  }

  async function run(action: () => Promise<void>, fallback: string) {
    setError('');
    setMessage('');
    setBusy(true);
    try { await action(); }
    catch (e) {
      switch (e instanceof Error && e.message) {
        case 'authentication': setError(ja ? 'パスフレーズが違うか、ファイルが破損しています。' : 'Wrong passphrase or damaged file.'); break;
        case 'File too large': case 'size': setError(ja ? '容量上限を超えています。展開後の上限は20 MiBです。' : 'Backup too large. The expanded collection must fit in 20 MiB.'); break;
        case 'version': setError(ja ? '未対応のバージョンです。' : 'Unsupported backup version.'); break;
        case 'truncated': setError(ja ? 'ファイルが途中で切れています。' : 'Incomplete backup file.'); break;
        case 'format': case 'header': setError(ja ? '有効な .chmsave ファイルを選んでください。' : 'Choose a valid .chmsave file.'); break;
        default: setError(fallback);
      }
    } finally { setBusy(false); }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (busy || preview) return;
    const passphrase = password.current!.value;
    const matches = passphrase === confirm.current!.value;
    password.current!.value = confirm.current!.value = restore.current!.value = '';
    setMessage('');
    if (!matches) return setError(ja ? 'パスフレーズが一致しません。' : 'Passphrases do not match.');
    if ([...passphrase].length < 12 || !/\S/u.test(passphrase)) {
      return setError(ja ? '空白だけでなく12文字以上入力してください。' : 'Use at least 12 characters, not just spaces.');
    }
    void run(async () => {
      download(await encryptSave(await exportCollection(), passphrase));
      setMessage(ja ? 'ダウンロード先でファイルを確認してください。' : 'Check your downloads for collection.chmsave.');
    }, ja ? '暗号化できませんでした。' : 'Could not create the encrypted backup.');
  }

  function inspect(event: FormEvent) {
    event.preventDefault();
    if (busy || preview) return;
    const file = fileInput.current!.files?.[0];
    const passphrase = restore.current!.value;
    password.current!.value = confirm.current!.value = restore.current!.value = '';
    if (!file) return;
    void run(async () => {
      const json = await decryptSave(file, passphrase);
      setPreview(await previewImport(json));
    }, ja ? '内容を検証できませんでした。コレクションの形式と空き容量を確認してください。' : 'Cannot verify the collection. Check its format and available space.');
  }

  function merge() {
    if (!preview?.added) return;
    setPreview(null);
    void run(async () => {
      await preview.commit();
      fileInput.current!.value = '';
      setMessage(ja ? '統合しました。' : 'Merge complete.');
      onRestored();
    }, ja ? '統合できませんでした。もう一度内容を確認してください。' : 'Merge failed. Preview the backup again.');
  }

  return <fieldset disabled={busy} className="min-w-0 space-y-3 border-b ga-border pb-4">
    {heading}
    <p className="ga-text-secondary text-sm">{ja
      ? '12文字以上の推測しにくいパスフレーズを使ってください。紛失すると復元できません。暗号化するのはファイルのみで、このブラウザーの保存データは平文です。'
      : 'Use a unique, hard-to-guess passphrase of at least 12 characters. If you lose it, the file cannot be recovered. Only the file is encrypted, not the collection in this browser.'}</p>
    <form onSubmit={save} autoComplete="off">
      <fieldset disabled={!!preview} className="space-y-3 min-w-0">
        <div className="grid gap-3 sm:grid-cols-2">
          <label>{ja ? '新しいパスフレーズ' : 'New passphrase'}<input ref={password} type="password" autoComplete="off" required className={field} /></label>
          <label>{ja ? 'パスフレーズを再入力' : 'Confirm passphrase'}<input ref={confirm} type="password" autoComplete="off" required className={field} /></label>
        </div>
        <button className={primary}>{ja ? '暗号化してエクスポート' : 'Export encrypted'}</button>
      </fieldset>
    </form>
    <form onSubmit={inspect} autoComplete="off" className="space-y-3 border-t ga-border pt-3">
      <label className="block">{ja ? '暗号化バックアップファイル' : 'Encrypted backup file'}
        <input ref={fileInput} className={field} type="file" accept=".chmsave" required onChange={() => {
          setPreview(null); setError(''); setMessage('');
        }} />
      </label>
      {!preview && <>
        <label className="block">{ja ? '復元用パスフレーズ' : 'Restore passphrase'}<input ref={restore} type="password" autoComplete="off" required className={field} /></label>
        <button className={secondary}>{ja ? '復元内容を確認' : 'Preview encrypted backup'}</button>
      </>}
    </form>
    {preview && <>
      <p role="status">{ja ? `追加: ${preview.added}件 / 重複: ${preview.duplicates}件 / 競合: ${preview.conflicts}件`
        : `New: ${preview.added} / Duplicates: ${preview.duplicates} / Conflicts: ${preview.conflicts}`}</p>
      <p className="ga-text-secondary text-sm">{ja ? '新規項目のみを追加し、既存の項目は上書きしません。' : 'Only new items will be added. Existing items stay unchanged.'}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={!preview.added} onClick={merge}>{ja ? '統合を確定' : 'Confirm merge'}</button>
        <button type="button" className={secondary} onClick={() => setPreview(null)}>{ja ? 'キャンセル' : 'Cancel merge'}</button>
      </div>
    </>}
    {error && <p role="alert" className="ga-status-warning rounded-xl p-3 border">{error}</p>}
    {(busy || message) && <p role="status">{busy ? (ja ? '処理中…' : 'Processing…') : message}</p>}
  </fieldset>;
}
