import { useEffect, useState } from 'react';
import { Bookmark } from 'lucide-react';
import { checkProof } from '../core/collect/proof';
import { workStatus, removeItem, saveProof, type Item } from '../core/collect/store';
import { useI18n } from '../i18n/context';

export function CollectAction({ token }: { token: string }) {
  const ja = useI18n().locale === 'ja';
  const [status, setStatus] = useState<Awaited<ReturnType<typeof workStatus>>>('missing');
  const saved = status !== 'missing';
  const [undo, setUndo] = useState<Item | null>(null);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    checkProof(token).then(workStatus)
      .then(found => { if (active) setStatus(found); })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [token]);

  async function toggle() {
    setBusy(true);
    setFailed(false);
    try {
      if (undo) {
        await removeItem(undo);
        setUndo(null);
        setStatus('missing');
      } else {
        const result = await saveProof(token);
        setUndo(result.undo);
        setStatus(result.status);
      }
    } catch { setUndo(null); setFailed(true); }
    finally { setBusy(false); }
  }

  return <div className="ga-card-solid border ga-border rounded-xl p-4 space-y-2 text-sm">
    <div className="flex flex-wrap items-center gap-3">
      <span role="status">{saved && <span data-testid="collect-saved">{status === 'revision'
        ? (ja ? '別の版を保存済みです。上書きしません。' : 'A different version is saved. It will not be replaced.')
        : (ja ? '保存済み' : 'Saved')}</span>}</span>
      {(!saved || undo) && <button disabled={busy} onClick={toggle} data-testid={undo ? 'collect-undo' : 'collect-save'}
        className="ga-btn-secondary inline-flex gap-2 items-center min-h-11 px-4 py-2 rounded-xl disabled:opacity-50">
        <Bookmark aria-hidden="true" size={16} />
        {undo ? (ja ? '元に戻す' : 'Undo') : (ja ? 'コレクションに追加' : 'Add to collection')}
      </button>}
    </div>
    <p className="ga-text-secondary">{ja ? 'このブラウザーに署名付き証明だけを保存します。画像は保存しません。' : 'Only the signed proof is saved in this browser, not the image.'}</p>
    {failed && <p role="alert">{ja ? '保存状態を更新できません。再読み込みして確認してください。' : 'Could not update the collection. Reload to check the saved state.'}</p>}
  </div>;
}
