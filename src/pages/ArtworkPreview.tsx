import { useRef, useState } from 'react';
import { ImageOff, Images, Maximize2 } from 'lucide-react';

interface Props {
  ja: boolean;
  src: string;
  title: string;
  page: string;
  allowed: boolean;
  allow: () => void;
}

export default function ArtworkPreview({ ja, src, title, page, allowed, allow }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const host = new URL(src).host;
  const button = 'ga-btn-secondary min-h-11 rounded-xl px-3 py-2 cursor-pointer';
  if (!allowed || failed) return (
    <div className="grid justify-items-center content-center min-h-52 p-4 gap-3 bg-current/5 rounded-xl text-center">
      {!allowed ? <>
        <Images aria-hidden="true" className="ga-text-accent" />
        <p className="ga-text-secondary text-xs">{ja ? '許可すると、この配信元の画像を表示し、IPアドレス等が相手に伝わります。' : 'Loading images from this site shares your IP address with it.'}</p>
        <button className={button} onClick={allow}>{ja ? `${host} を許可` : `Allow ${host}`}</button>
      </> : <>
        <ImageOff aria-hidden="true" />
        <p role="status">{ja ? '画像を表示できません。元の投稿をご確認ください。' : 'Image unavailable. Check the original post.'}</p>
        <button className={button} onClick={() => setFailed(false)}>{ja ? '画像を再試行' : 'Retry image'}</button>
      </>}
    </div>
  );
  return <>
    <button className="block relative w-full cursor-zoom-in rounded-xl overflow-hidden bg-current/5" aria-label={`${ja ? '拡大' : 'Enlarge'}: ${title}`}
      onClick={() => { setExpanded(true); dialog.current?.showModal(); }}>
      <img className="block w-full min-h-36 max-h-[65vh] object-contain" alt={title} loading="lazy" decoding="async" referrerPolicy="no-referrer" src={src} onError={() => setFailed(true)} />
      <Maximize2 aria-hidden="true" className="absolute bottom-2 end-2 rounded-lg bg-black/70 text-white p-1 size-7" />
    </button>
    <dialog ref={dialog} aria-label={title} onClose={() => setExpanded(false)} className="m-auto bg-black text-white rounded-xl backdrop:bg-black/80 max-w-[95vw]">
      <div className="flex justify-between gap-3 items-center p-3">
        <a href={page} target="_blank" rel="noopener noreferrer" className="underline min-h-11 py-3">{ja ? '元投稿を開く' : 'Open original'}</a>
        <button className="min-h-11 px-4 border rounded-xl cursor-pointer" onClick={() => dialog.current?.close()}>{ja ? '閉じる' : 'Close'}</button>
      </div>
      {expanded && <img className="mx-auto max-h-[75dvh] object-contain" alt={title} decoding="async" referrerPolicy="no-referrer" src={src} />}
    </dialog>
  </>;
}
