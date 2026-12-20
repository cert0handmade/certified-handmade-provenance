import { useRef, useState } from 'react';
import { CircleX, Images, Maximize2, Play } from 'lucide-react';
import { isXVideoThumbnail, mediaKind, xStatusId } from '../core/collect/media';

export function thumbnailUrlFor(src: string): string {
  try {
    const parsed = new URL(src);
    if (
      parsed.hostname === 'pbs.twimg.com' &&
      (parsed.pathname.startsWith('/media/') ||
        parsed.pathname.startsWith('/ext_tw_video_thumb/') ||
        parsed.pathname.startsWith('/amplify_video_thumb/') ||
        parsed.pathname.startsWith('/tweet_video_thumb/'))
    ) {
      parsed.searchParams.set('name', 'small');
      return parsed.toString();
    }
    if (parsed.hostname === 'cdn.bsky.app' && parsed.pathname.includes('/img/feed_fullsize/')) {
      parsed.pathname = parsed.pathname.replace('/img/feed_fullsize/', '/img/feed_thumbnail/');
      return parsed.toString();
    }
    if ((parsed.hostname === 'media.discordapp.net' || parsed.hostname === 'cdn.discordapp.com') &&
        !parsed.searchParams.has('width')) {
      parsed.searchParams.set('width', '480');
      return parsed.toString();
    }
  } catch {
    // fall through to original src
  }
  return src;
}

interface Props {
  ja: boolean;
  src: string;
  title: string;
  page: string;
  allowed: boolean;
  allow: () => void;
  onLoad?: () => void;
  onExpand?: () => void;
}

export default function ArtworkPreview({ ja, src, title, page, allowed, allow, onLoad, onExpand }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const host = new URL(src).host;
  const media = mediaKind(src);
  const isVideo = media === 'video';
  const isGif = media === 'gif';
  const tweetId = xStatusId(page);
  const isXVideo = Boolean(tweetId && isXVideoThumbnail(src));
  const isPlayable = isVideo || isGif;
  const thumbSrc = isPlayable ? src : thumbnailUrlFor(src);
  const button = 'ga-btn-secondary min-h-11 rounded-xl px-3 py-2 cursor-pointer';
  if (!allowed || failed) return (
    <div className="grid justify-items-center content-center min-h-36 p-4 gap-2 bg-current/5 rounded-xl text-center">
      {!allowed ? <>
        <Images aria-hidden="true" className="ga-text-accent" />
        <p className="ga-text-secondary text-xs">{isVideo
          ? (ja ? '許可すると、この配信元の動画を再生し、IPアドレス等が相手に伝わります。' : 'Loading video from this site shares your IP address with it.')
          : (ja ? '許可すると、この配信元の画像を表示し、IPアドレス等が相手に伝わります。' : 'Loading images from this site shares your IP address with it.')}</p>
        <button className={button} onClick={allow}>{ja ? `${host} を許可` : `Allow ${host}`}</button>
      </> : <>
        <CircleX aria-hidden="true" className="size-8 text-red-500" />
        <p role="status" className="text-xs ga-text-secondary">{isVideo
          ? (ja ? '❌ 対応していません（動画を表示できません）' : '❌ Unsupported / video unavailable')
          : (ja ? '❌ 対応していません（画像を表示できません）' : '❌ Unsupported / image unavailable')}</p>
        <button className={button} onClick={() => setFailed(false)}>{ja ? (isVideo ? '動画を再試行' : '画像を再試行') : (isVideo ? 'Retry video' : 'Retry image')}</button>
      </>}
    </div>
  );
  const action = (isVideo || isXVideo) ? (ja ? '動画を再生' : 'Play video')
    : isGif ? (ja ? 'GIFを再生' : 'Play GIF')
      : (ja ? '拡大' : 'Enlarge');
  return <>
    <button className="block relative w-full cursor-zoom-in rounded-xl overflow-hidden bg-current/5" aria-label={`${action}: ${title}`}
      onClick={() => { setExpanded(true); onExpand?.(); dialog.current?.showModal(); }}>
      {isPlayable ? (
        <span className="grid place-items-center content-center min-h-40 p-4 gap-2 text-center bg-black/10" aria-hidden="true">
          <span className="grid place-items-center size-14 rounded-full bg-black/70 text-white shadow">
            <Play className="size-7 fill-current ms-0.5" />
          </span>
          <span className="ga-text-secondary text-xs font-medium">{isVideo ? (ja ? '▶ 動画を再生' : '▶ Play video') : (ja ? '▶ GIFを再生' : '▶ Play GIF')}</span>
        </span>
      ) : isXVideo ? (
        <>
          <img className="block w-full min-h-36 max-h-[65vh] object-contain" alt={title} loading="lazy" decoding="async" fetchPriority="low" referrerPolicy="no-referrer" src={thumbSrc} onLoad={onLoad} onError={() => setFailed(true)} />
          <span className="absolute inset-0 grid place-items-center bg-black/25 pointer-events-none" aria-hidden="true">
            <span className="grid place-items-center size-14 rounded-full bg-black/75 text-white shadow">
              <Play className="size-7 fill-current ms-0.5" />
            </span>
          </span>
        </>
      ) : (
        <img className="block w-full min-h-36 max-h-[65vh] object-contain" alt={title} loading="lazy" decoding="async" fetchPriority="low" referrerPolicy="no-referrer" src={thumbSrc} onLoad={onLoad} onError={() => setFailed(true)} />
      )}
      {!isPlayable && !isXVideo && <span className="absolute bottom-2 end-2 rounded-lg bg-black/70 text-white p-1 pointer-events-none" aria-hidden="true">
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
      ) : isXVideo && tweetId ? (
        <iframe
          title={title}
          src={`https://platform.twitter.com/embed/Tweet.html?id=${tweetId}&theme=dark&dnt=true`}
          className="w-[min(550px,90vw)] h-[min(70dvh,640px)] border-0 bg-black"
          allow="autoplay; fullscreen; picture-in-picture"
          sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
        />
      ) : (
        <img className="mx-auto max-h-[75dvh] object-contain" alt={title} decoding="async" referrerPolicy="no-referrer" src={src} onError={() => setFailed(true)} />
      ))}
    </dialog>
  </>;
}
