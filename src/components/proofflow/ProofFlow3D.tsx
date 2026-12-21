import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../i18n/context';

type StepId = 'artwork' | 'burn' | 'watermark' | 'sign' | 'compact' | 'relay';

interface StepCopy {
  id: StepId;
  label: string;
  title: string;
  body: string;
}

const STEPS: Record<'en' | 'ja', StepCopy[]> = {
  en: [
    {
      id: 'artwork',
      label: 'Artwork',
      title: '1. The artwork stays on this device',
      body: 'Your PNG is the subject. Nothing is uploaded: the canvas, the signing key and the proof all live in local memory.',
    },
    {
      id: 'burn',
      label: 'QR burn',
      title: '2. A QR is baked into the pixels',
      body: 'The compact proof link is drawn into the image itself. Outer-border, in-image or label-only — the signed region is what the verifier later compares.',
    },
    {
      id: 'watermark',
      label: 'Hydra Shield',
      title: '3. An invisible watermark rides along',
      body: 'Hydra Shield spreads a redundant pattern through the pixels, so a cropped or re-encoded copy can still be traced back to the same signed original.',
    },
    {
      id: 'sign',
      label: 'Sign',
      title: '4. Ed25519 signs the exact bytes',
      body: 'SHA-256 reduces the pixels to one hash, and your local Ed25519 key signs it. Changing a single pixel changes the hash, so the signature stops matching.',
    },
    {
      id: 'compact',
      label: 'Compact',
      title: '5. Only a few kilobytes leave the device',
      body: 'The proof is compressed to a few KB: hash, signature, public key and policy. No artwork pixels, no working files, no private keys.',
    },
    {
      id: 'relay',
      label: 'Relay',
      title: '6. Nostr relays hold the proof; the QR is the fallback',
      body: 'The packet goes to two independent free relays and is read back before the link is shown. If the network is down, the self-contained QR still verifies offline.',
    },
  ],
  ja: [
    {
      id: 'artwork',
      label: '作品',
      title: '1. 作品は端末から出ません',
      body: '対象はあなたのPNGです。キャンバスも署名鍵も証明も端末内のメモリだけで扱われ、アップロードは発生しません。',
    },
    {
      id: 'burn',
      label: 'QR焼込',
      title: '2. QRを画素に焼き込みます',
      body: '短縮した証明リンクを画像自体に描画します。外枠QR・画像内QR・シールのみのいずれでも、検証器が照合するのは署名対象の領域です。',
    },
    {
      id: 'watermark',
      label: 'Hydra Shield',
      title: '3. 見えない透かしを重ねます',
      body: 'Hydra Shield は冗長なパターンを画素全体に分散させます。切り抜きや再圧縮を経ても、同じ署名済み原本へ辿れる手がかりを残します。',
    },
    {
      id: 'sign',
      label: '署名',
      title: '4. Ed25519 がバイト列そのものに署名',
      body: 'SHA-256 が画素を1つのハッシュに縮め、端末内の Ed25519 鍵が署名します。1画素でも変わればハッシュが変わり、署名は一致しなくなります。',
    },
    {
      id: 'compact',
      label: '圧縮',
      title: '5. 端末の外に出るのは数キロバイトだけ',
      body: '証明は数KBに圧縮されます。ハッシュ・署名・公開鍵・ポリシーだけです。画素、作業ファイル、秘密鍵は送られません。',
    },
    {
      id: 'relay',
      label: 'リレー',
      title: '6. 証明はNostrリレーへ、QRはフォールバック',
      body: '細かいパケットを独立した2つの無料リレーへ送り、読み戻しを確認してからリンクを表示します。オフラインでも自己完結QRは検証できます。',
    },
  ],
};

const RELAYS = [
  { id: 'r1', x: 206, y: -132, label: 'relay A' },
  { id: 'r2', x: -206, y: -132, label: 'relay B' },
  { id: 'r3', x: 0, y: 146, label: 'relay C', fallback: true },
];

export function ProofFlow3D() {
  const { locale } = useI18n();
  const steps = STEPS[locale === 'ja' ? 'ja' : 'en'];
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [rotX, setRotX] = useState(-16);
  const [rotY, setRotY] = useState(-22);
  const [reduced, setReduced] = useState(false);
  const dragRef = useRef<{ x: number; y: number; rotX: number; rotY: number } | null>(null);
  const stageRef = useRef<HTMLButtonElement | null>(null);

  const step = steps[stepIndex];

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener?.('change', sync);
    return () => query.removeEventListener?.('change', sync);
  }, []);

  useEffect(() => {
    if (!playing || reduced) return;
    const timer = window.setInterval(() => {
      setStepIndex((index) => (index + 1) % steps.length);
    }, 3800);
    return () => window.clearInterval(timer);
  }, [playing, reduced, steps.length]);

  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

  const onPointerDown = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      dragRef.current = { x: event.clientX, y: event.clientY, rotX, rotY };
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setPlaying(false);
    },
    [rotX, rotY],
  );

  const onPointerMove = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    setRotY(clamp(drag.rotY + dx * 0.35, -70, 70));
    setRotX(clamp(drag.rotX - dy * 0.25, -48, 28));
  }, []);

  const endDrag = useCallback(() => {
    dragRef.current = null;
  }, []);

  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowLeft') setRotY((value) => clamp(value - 8, -70, 70));
    else if (event.key === 'ArrowRight') setRotY((value) => clamp(value + 8, -70, 70));
    else if (event.key === 'ArrowUp') setRotX((value) => clamp(value - 6, -48, 28));
    else if (event.key === 'ArrowDown') setRotX((value) => clamp(value + 6, -48, 28));
    else if (event.key === ' ') {
      event.preventDefault();
      setPlaying((value) => !value);
    } else return;
    event.stopPropagation();
  };

  const worldStyle = useMemo(
    () => ({
      transform: `rotateX(${rotX}deg) rotateY(${rotY}deg)`,
    }),
    [rotX, rotY],
  );

  const active = (ids: StepId[]) => ids.includes(step.id);

  return (
    <section
      data-testid="proof-flow-3d"
      className="relative overflow-hidden rounded-3xl border border-sky-400/25 bg-[radial-gradient(120%_120%_at_50%_0%,#0b1b3a_0%,#050d1e_55%,#030812_100%)] p-4 sm:p-6 text-slate-100"
      aria-labelledby="proof-flow-title"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-mono uppercase tracking-[0.22em] text-sky-400">
            {locale === 'ja' ? 'ローカル処理 × 分散証明' : 'local processing × distributed proof'}
          </p>
          <h2 id="proof-flow-title" className="mt-1 text-lg sm:text-xl font-semibold text-white">
            {locale === 'ja'
              ? 'アートに証明を焼き込むと、何が起きるのか'
              : 'What actually happens when a proof is sealed into artwork'}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPlaying((value) => !value)}
            data-testid="proof-flow-play-toggle"
            aria-pressed={playing}
            className="rounded-full border border-sky-400/40 bg-sky-400/10 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-400/20"
          >
            {playing ? (locale === 'ja' ? '一時停止' : 'Pause') : locale === 'ja' ? '再生' : 'Play'}
          </button>
          <button
            type="button"
            onClick={() => {
              setRotX(-16);
              setRotY(-22);
            }}
            className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
          >
            {locale === 'ja' ? '視点リセット' : 'Reset view'}
          </button>
        </div>
      </div>

      {/* 3D stage: drag / swipe to orbit, arrow keys when focused */}
      {/* A real <button> is the honest element here: the stage is a focusable,
          pressable widget (drag to orbit, arrow keys to rotate). The step chips
          live outside it, so no interactive element is nested inside. */}
      <button
        ref={stageRef}
        type="button"
        data-testid="proof-flow-stage"
        aria-label={
          locale === 'ja'
            ? '3Dの証明フロー。ドラッグまたはスワイプで角度を変更、左右の矢印キーでも回転できます。'
            : '3D proof flow. Drag or swipe to change the angle; arrow keys also rotate the scene.'
        }
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
        className="relative mt-4 block h-[320px] w-full cursor-grab touch-none select-none overflow-hidden rounded-2xl border border-white/10 bg-[linear-gradient(rgba(56,189,248,0.07)_1px,transparent_1px),linear-gradient(90deg,rgba(56,189,248,0.07)_1px,transparent_1px)] bg-[size:36px_36px] p-0 text-left [perspective:1100px] active:cursor-grabbing focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 sm:h-[420px]"
      >
        <div className="absolute inset-0 scale-[0.62] [transform-style:preserve-3d] sm:scale-100">
        <div
          data-testid="proof-flow-world"
          className="absolute left-1/2 top-1/2 h-0 w-0 [transform-style:preserve-3d] transition-transform duration-150 ease-out"
          style={worldStyle}
        >
          {/* Floor glow */}
          <div
            aria-hidden="true"
            className="absolute -left-[300px] -top-[260px] h-[520px] w-[600px] rounded-full opacity-40 blur-3xl"
            style={{ background: 'radial-gradient(circle, rgba(56,189,248,0.35), transparent 70%)' }}
          />

          {/* Artwork plane */}
          <div
            className={`absolute left-[-150px] top-[-110px] h-[220px] w-[300px] rounded-xl border border-sky-300/30 bg-[linear-gradient(145deg,#0e2a52,#071731)] shadow-[0_25px_60px_-20px_rgba(56,189,248,0.55)] transition-all duration-500 ${
              active(['artwork']) ? 'opacity-100' : 'opacity-80'
            }`}
            style={{ transform: 'translateZ(0px)' }}
          >
            <svg viewBox="0 0 300 220" className="h-full w-full" aria-hidden="true">
              <defs>
                <linearGradient id="chm-art-grad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#1d4ed8" stopOpacity="0.5" />
                  <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.25" />
                </linearGradient>
              </defs>
              <rect x="10" y="10" width="280" height="200" rx="10" fill="url(#chm-art-grad)" />
              <path
                d="M60 170 C 90 90, 130 150, 160 80 S 230 130, 250 60"
                fill="none"
                stroke="#7dd3fc"
                strokeWidth="3"
                strokeLinecap="round"
                opacity="0.9"
              />
              <circle cx="120" cy="120" r="26" fill="none" stroke="#bae6fd" strokeWidth="2" opacity="0.7" />
              <circle cx="205" cy="150" r="14" fill="#38bdf8" opacity="0.55" />
            </svg>
            <span className="absolute left-2 top-2 rounded bg-slate-950/60 px-1.5 py-0.5 font-mono text-[10px] text-sky-200">
              PNG · 100% local
            </span>
          </div>

          {/* QR burn layer */}
          <div
            data-active={active(['burn'])}
            className={`chm-qr-layer absolute left-[26px] top-[-96px] h-[84px] w-[84px] rounded-md border border-cyan-300/50 bg-slate-950/80 p-1 transition-all duration-500 ${
              active(['burn']) ? 'opacity-100' : 'opacity-30'
            }`}
            style={{ transform: 'translateZ(26px)' }}
          >
            <div className="grid h-full w-full grid-cols-9 grid-rows-9 gap-[1px]" aria-hidden="true">
              {Array.from({ length: 81 }).map((_, index) => (
                <span
                  key={index}
                  className="chm-qr-cell"
                  style={{ animationDelay: `${(index % 9) * 40 + Math.floor(index / 9) * 18}ms` }}
                  data-on={
                    [0, 1, 2, 6, 7, 8, 9, 11, 15, 17, 18, 20, 24, 26, 27, 29, 33, 35, 36, 38, 42, 44, 45, 47, 51, 53, 54, 56, 60, 62, 63, 65, 69, 71, 72, 74, 78, 80].includes(
                      index,
                    ) || (index * 7) % 11 === 0
                      ? '1'
                      : '0'
                  }
                />
              ))}
            </div>
          </div>

          {/* Hydra Shield watermark layer */}
          <div
            className={`chm-hydra absolute left-[-150px] top-[-110px] h-[220px] w-[300px] overflow-hidden rounded-xl border border-fuchsia-300/40 transition-all duration-500 ${
              active(['watermark']) ? 'opacity-100' : 'opacity-0'
            }`}
            style={{ transform: 'translateZ(40px)' }}
            aria-hidden="true"
          >
            <div className="chm-hydra-wave" />
            <div className="chm-hydra-wave chm-hydra-wave-2" />
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="rounded-full border border-fuchsia-300/50 bg-fuchsia-500/15 px-3 py-1 font-mono text-[10px] tracking-widest text-fuchsia-200">
                HYDRA SHIELD · INVISIBLE
              </span>
            </div>
          </div>

          {/* Device / signing core */}
          <div
            className={`absolute left-[-186px] top-[118px] h-[150px] w-[150px] rounded-full border border-emerald-300/40 transition-all duration-500 ${
              active(['sign', 'compact']) ? 'opacity-100' : 'opacity-40'
            }`}
            style={{ transform: 'translateZ(-40px) rotateX(72deg)' }}
            aria-hidden="true"
          >
            <div className="absolute inset-4 rounded-full border border-emerald-300/30" />
            <div className="absolute inset-10 rounded-full border border-emerald-300/20" />
            <div className="chm-core-pulse absolute inset-0 rounded-full" />
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap font-mono text-[11px] text-emerald-200">
              {active(['sign']) ? 'Ed25519 · SHA-256' : 'LOCAL CORE'}
            </span>
          </div>

          {/* Compact proof packet */}
          <div
            className={`absolute left-[-52px] top-[-24px] transition-all duration-700 ${
              active(['compact']) ? 'opacity-100' : 'opacity-0'
            }`}
            style={{ transform: 'translateZ(70px)' }}
            aria-hidden="true"
          >
            <div className="rounded-lg border border-amber-300/50 bg-amber-400/15 px-2.5 py-1 font-mono text-[11px] text-amber-100 shadow-[0_0_25px_rgba(251,191,36,0.35)]">
              proof · ≈2–4 KB
            </div>
          </div>

          {/* Relay ring */}
          <div className={`transition-opacity duration-500 ${active(['relay']) ? 'opacity-100' : 'opacity-35'}`}>
            {RELAYS.map((relay) => (
              <div key={relay.id} className="absolute" style={{ transform: `translate3d(${relay.x}px, ${relay.y}px, -110px)` }}>
                <div
                  className={`relative flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border ${
                    relay.fallback
                      ? 'border-slate-400/40 bg-slate-500/15'
                      : 'border-sky-300/50 bg-sky-500/15'
                  }`}
                >
                  <span className="chm-relay-ping absolute inset-0 rounded-full border border-sky-300/40" />
                  <span className="font-mono text-[9px] text-sky-100">{relay.label}</span>
                  {!relay.fallback && (
                    <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-400 text-[9px] font-bold text-slate-950">
                      ✓
                    </span>
                  )}
                </div>
                {relay.fallback && (
                  <span className="absolute left-1/2 top-8 -translate-x-1/2 whitespace-nowrap font-mono text-[9px] text-slate-300">
                    {locale === 'ja' ? 'オフライン時' : 'offline fallback'}
                  </span>
                )}
              </div>
            ))}
          </div>

          {/* Travelling packet */}
          {active(['relay']) && (
            <div className="chm-packet absolute left-0 top-0" aria-hidden="true">
              <span className="block h-2 w-2 rounded-full bg-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.9)]" />
            </div>
          )}
        </div>
        </div>
      </button>

      <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
        {reduced
          ? locale === 'ja'
            ? '視差効果を減らす設定のため、アニメーションは停止しています。各ステップを選んでください。'
            : 'Animations are paused because reduced motion is enabled. Pick a step to see its scene.'
          : locale === 'ja'
            ? 'ドラッグ／スワイプで視点を回転。スペースで再生・停止。'
            : 'Drag or swipe to orbit. Press Space to play or pause.'}
      </p>

      {/* Caption + step controls */}
      <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-start">
        <div aria-live="polite" className="min-w-0">
          <h3 className="text-sm font-semibold text-white">{step.title}</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-300 sm:text-sm">{step.body}</p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={locale === 'ja' ? 'ステップ選択' : 'Step selection'}>
          {steps.map((item, index) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setStepIndex(index);
                setPlaying(false);
              }}
              aria-pressed={index === stepIndex}
              data-testid={`proof-flow-step-${item.id}`}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                index === stepIndex
                  ? 'border-sky-300/70 bg-sky-400/20 text-sky-100'
                  : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
        {locale === 'ja'
          ? '実際に送信されるのは証明のメタデータだけです。作品の画素・作業ファイル・秘密鍵は端末外へ出ません。QRだけでは展示物との一致までは確認できないため、検証画面では署名・画素照合・申告を別々に表示します。'
          : 'Only proof metadata is ever transmitted. Artwork pixels, working files and private keys never leave the device. A QR alone cannot prove which physical object it is attached to, so verification reports the signature, the pixel comparison and the claim separately.'}
      </p>
    </section>
  );
}