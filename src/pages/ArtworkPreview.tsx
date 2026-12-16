import { useRef, useState } from 'react';
import { ImageOff, Images, Maximize2, Play } from 'lucide-react';
import { mediaKind } from '../core/collect/media';

interface Props {
  ja: boolean;
  src: string;
  title: string;
  page: string;
  allowed: boolean;
  allow: () => void;
  onLoad?: () => void;
}

export default function ArtworkPreview({ ja, src, title, page, allowed, allow, onLoad }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const host = new URL(src).host;
  const media = mediaKind(src);
  const isVideo = media === 'video';
  const isGif = media === 'gif';
  const isPlayable = isVideo || isGif;
  const button = 'ga-btn-secondary min-h-11 rounded-xl px-3 py-2 cursor-pointer';
  if (!allowed || failed) return (
    <div className="grid justify-items-center content-center min-h-52 p-4 gap-3 bg-current/5 rounded-xl text-center">
      {!allowed ? <>
        <Images aria-hidden="true" className="ga-text-accent" />
        <p className="ga-text-secondary text-xs">{isVideo
          ? (ja ? '許可すると、この配信元の動画を再生し、IPアドレス等が相手に伝わります。' : 'Loading video from this site shares your IP address with it.')
          : (ja ? '許可すると、この配信元の画像を表示し、IPアドレス等が相手に伝わります。' : 'Loading images from this site shares your IP address with it.')}</p>
        <button className={button} onClick={allow}>{ja ? `${host} を許可` : `Allow ${host}`}</button>
      </> : <>
        <ImageOff aria-hidden="true" />
        <p role="status">{isVideo
          ? (ja ? '動画を再生できません。元の投稿をご確認ください。' : 'Video unavailable. Check the original post.')
          : (ja ? '画像を表示できません。元の投稿をご確認ください。' : 'Image unavailable. Check the original post.')}</p>
        <button className={button} onClick={() => setFailed(false)}>{ja ? (isVideo ? '動画を再試行' : '画像を再試行') : (isVideo ? 'Retry video' : 'Retry image')}</button>
      </>}
    </div>
  );
  const action = isVideo ? (ja ? '動画を再生' : 'Play video')
    : isGif ? (ja ? 'GIFを再生' : 'Play GIF')
      : (ja ? '拡大' : 'Enlarge');
  return <>
    <button className="block relative w-full cursor-zoom-in rounded-xl overflow-hidden bg-current/5" aria-label={`${action}: ${title}`}
      onClick={() => { setExpanded(true); dialog.current?.showModal(); }}>
      {isPlayable ? (
        <span className="grid place-items-center content-center min-h-40 p-4 gap-2 text-center" aria-hidden="true">
          <Play className="size-10 fill-current ga-text-accent" />
          <span className="ga-text-secondary text-xs">{isVideo ? (ja ? '動画を再生' : 'Play video') : (ja ? 'GIFを再生' : 'Play GIF')}</span>
        </span>
      ) : (
        <img className="block w-full min-h-36 max-h-[65vh] object-contain" alt={title} loading="lazy" decoding="async" referrerPolicy="no-referrer" src={src} onLoad={onLoad} onError={() => setFailed(true)} />
      )}
      {!isPlayable && <span className="absolute bottom-2 end-2 rounded-lg bg-black/70 text-white p-1 pointer-events-none" aria-hidden="true">
        <Maximize2 className="size-5" />
      </span>}
    </button>
    <dialog ref={dialog} aria-label={title} onClose={() => setExpanded(false)} className="m-auto bg-black text-white rounded-xl backdrop:bg-black/80 max-w-[95vw]">
      <div className="flex justify-between gap-3 items-center p-3">
        <a href={page} target="_blank" rel="noopener noreferrer" className="underline min-h-11 py-3">{ja ? '元投稿を開く' : 'Open original'}</a>
        <button className="min-h-11 px-4 border rounded-xl cursor-pointer" onClick={() => dialog.current?.close()}>{ja ? '閉じる' : 'Close'}</button>
      </div>
      {expanded && (isVideo ? (
        // eslint-disable-next-line jsx-a11y/media-has-caption -- User-supplied media has no known caption track; the original post is linked.
        <video className="mx-auto max-h-[75dvh] object-contain" controls autoPlay playsInline src={src} aria-label={title} onError={() => setFailed(true)} />
      ) : (
        <img className="mx-auto max-h-[75dvh] object-contain" alt={title} decoding="async" referrerPolicy="no-referrer" src={src} onError={() => setFailed(true)} />
      ))}
    </dialog>
  </>;
}
