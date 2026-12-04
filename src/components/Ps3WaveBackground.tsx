import { useEffect, useRef } from 'react';
import { useAppPreferences } from './useAppPreferences';

interface RibbonConfig {
  yRatio: number;
  amplitude: number;
  frequency: number;
  speed: number;
  phase: number;
  crestAlpha: number;
  fillTopAlpha: number;
}

const RIBBONS: RibbonConfig[] = [
  {
    yRatio: 0.42,
    amplitude: 54,
    frequency: 0.0017,
    speed: 0.18,
    phase: 0.0,
    crestAlpha: 0.28,
    fillTopAlpha: 0.14,
  },
  {
    yRatio: 0.50,
    amplitude: 64,
    frequency: 0.00135,
    speed: -0.14,
    phase: 1.5,
    crestAlpha: 0.36,
    fillTopAlpha: 0.17,
  },
  {
    yRatio: 0.58,
    amplitude: 48,
    frequency: 0.0021,
    speed: 0.12,
    phase: 3.1,
    crestAlpha: 0.26,
    fillTopAlpha: 0.13,
  },
  {
    yRatio: 0.67,
    amplitude: 38,
    frequency: 0.0016,
    speed: -0.09,
    phase: 4.8,
    crestAlpha: 0.20,
    fillTopAlpha: 0.10,
  },
];

export function Ps3WaveBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { resolvedTheme } = useAppPreferences();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reducedMotion = motionQuery?.matches ?? false;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let rafId = 0;
    let startTime = performance.now();
    let hidden = typeof document !== 'undefined' && document.hidden;
    const isDark = resolvedTheme === 'dark';

    // Frame-invariant geometry, rebuilt only when the viewport size changes.
    let step = 16;
    let sampleXs = new Float64Array(0);
    const ribbonYs: Float64Array[] = RIBBONS.map(() => new Float64Array(0));
    let geometryWidth = -1;
    let geometryHeight = -1;

    // Gradients depend only on viewport dimensions and theme, so they are
    // created once per size/theme instead of on every animation frame.
    let backgroundGrad: CanvasGradient | null = null;
    let glowGrad: CanvasGradient | null = null;
    const ribbonGrads: Array<CanvasGradient | null> = RIBBONS.map(() => null);
    let gradientWidth = -1;
    let gradientHeight = -1;

    const rebuildGeometry = () => {
      if (geometryWidth === width && geometryHeight === height) return;
      geometryWidth = width;
      geometryHeight = height;
      step = Math.max(16, Math.floor(width / 64));
      let count = 0;
      for (let x = -step; x <= width + step; x += step) count += 1;
      sampleXs = new Float64Array(count);
      let index = 0;
      for (let x = -step; x <= width + step; x += step) {
        sampleXs[index] = x;
        index += 1;
      }
      for (let r = 0; r < RIBBONS.length; r += 1) {
        ribbonYs[r] = new Float64Array(count);
      }
    };

    const rebuildGradients = () => {
      if (gradientWidth === width && gradientHeight === height) return;
      gradientWidth = width;
      gradientHeight = height;

      const bg = ctx.createLinearGradient(0, 0, 0, height);
      if (isDark) {
        // Deep Abyssal Azure (PS3 XMB Sapphire Night)
        bg.addColorStop(0, '#040B1A');
        bg.addColorStop(0.45, '#071734');
        bg.addColorStop(0.82, '#0B2350');
        bg.addColorStop(1, '#040B1A');
      } else {
        // Crystal Azure Sky (Luminous Cerulean Mist)
        bg.addColorStop(0, '#F3F8FF');
        bg.addColorStop(0.42, '#E5F0FF');
        bg.addColorStop(0.82, '#D3E5FF');
        bg.addColorStop(1, '#C5DCFF');
      }
      backgroundGrad = bg;

      const glow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.34,
        24,
        width * 0.5,
        height * 0.44,
        Math.max(width, height) * 0.72,
      );
      if (isDark) {
        glow.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
        glow.addColorStop(0.48, 'rgba(37, 117, 252, 0.12)');
        glow.addColorStop(1, 'rgba(4, 11, 26, 0)');
      } else {
        glow.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
        glow.addColorStop(0.5, 'rgba(37, 117, 252, 0.10)');
        glow.addColorStop(1, 'rgba(243, 248, 255, 0)');
      }
      glowGrad = glow;

      for (let r = 0; r < RIBBONS.length; r += 1) {
        const ribbon = RIBBONS[r];
        const baseY = height * ribbon.yRatio;
        const ribbonGrad = ctx.createLinearGradient(0, baseY - ribbon.amplitude, 0, height);
        if (isDark) {
          ribbonGrad.addColorStop(0, `rgba(96, 195, 255, ${ribbon.fillTopAlpha})`);
          ribbonGrad.addColorStop(0.38, `rgba(37, 117, 252, ${ribbon.fillTopAlpha * 0.55})`);
          ribbonGrad.addColorStop(1, 'rgba(4, 11, 26, 0)');
        } else {
          ribbonGrad.addColorStop(0, `rgba(29, 92, 230, ${ribbon.fillTopAlpha * 0.85})`);
          ribbonGrad.addColorStop(0.42, `rgba(56, 189, 248, ${ribbon.fillTopAlpha * 0.5})`);
          ribbonGrad.addColorStop(1, 'rgba(243, 248, 255, 0)');
        }
        ribbonGrads[r] = ribbonGrad;
      }
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      rebuildGeometry();
    };

    const drawFrame = (elapsedSec: number) => {
      rebuildGradients();

      if (backgroundGrad) {
        ctx.fillStyle = backgroundGrad;
        ctx.fillRect(0, 0, width, height);
      }
      if (glowGrad) {
        ctx.fillStyle = glowGrad;
        ctx.fillRect(0, 0, width, height);
      }

      const pointCount = sampleXs.length;
      ctx.lineWidth = 1.4;

      for (let r = 0; r < RIBBONS.length; r += 1) {
        const ribbon = RIBBONS[r];
        const ys = ribbonYs[r];
        const baseY = height * ribbon.yRatio;
        const t = elapsedSec * ribbon.speed + ribbon.phase;

        for (let i = 0; i < pointCount; i += 1) {
          const x = sampleXs[i];
          const wave1 = Math.sin(x * ribbon.frequency + t) * ribbon.amplitude;
          const wave2 =
            Math.sin(x * ribbon.frequency * 1.65 - t * 0.65 + 1.1) * (ribbon.amplitude * 0.36);
          ys[i] = baseY + wave1 + wave2;
        }

        // Fill path: crest plus the area below it.
        ctx.beginPath();
        ctx.moveTo(sampleXs[0], ys[0]);
        for (let i = 1; i < pointCount - 1; i += 1) {
          const xc = (sampleXs[i] + sampleXs[i + 1]) * 0.5;
          const yc = (ys[i] + ys[i + 1]) * 0.5;
          ctx.quadraticCurveTo(sampleXs[i], ys[i], xc, yc);
        }
        const lastX = sampleXs[pointCount - 1];
        const lastY = ys[pointCount - 1];
        ctx.lineTo(lastX, lastY);
        ctx.lineTo(width + step, height);
        ctx.lineTo(-step, height);
        ctx.closePath();

        const ribbonGrad = ribbonGrads[r];
        if (ribbonGrad) ctx.fillStyle = ribbonGrad;
        ctx.fill();

        // Stroke path: the crest line only.
        ctx.beginPath();
        ctx.moveTo(sampleXs[0], ys[0]);
        for (let i = 1; i < pointCount - 1; i += 1) {
          const xc = (sampleXs[i] + sampleXs[i + 1]) * 0.5;
          const yc = (ys[i] + ys[i + 1]) * 0.5;
          ctx.quadraticCurveTo(sampleXs[i], ys[i], xc, yc);
        }
        ctx.lineTo(lastX, lastY);
        ctx.strokeStyle = isDark
          ? `rgba(147, 215, 255, ${ribbon.crestAlpha})`
          : `rgba(29, 92, 230, ${ribbon.crestAlpha * 0.65})`;
        ctx.stroke();
      }
    };

    const tick = (now: number) => {
      if (hidden || reducedMotion) return;
      const elapsedSec = (now - startTime) * 0.001;
      drawFrame(elapsedSec);
      rafId = window.requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      hidden = document.hidden;
      if (!hidden && !reducedMotion) {
        if (rafId) return;
        startTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      } else if (hidden && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      if (reducedMotion) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        drawFrame(0);
      } else if (!hidden && !rafId) {
        startTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    resize();
    drawFrame(0);
    if (!reducedMotion && !hidden) {
      rafId = window.requestAnimationFrame(tick);
    }

    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    motionQuery?.addEventListener?.('change', onMotionChange);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      motionQuery?.removeEventListener?.('change', onMotionChange);
    };
  }, [resolvedTheme]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="ps3-wave-bg"
      className="fixed inset-0 z-0 pointer-events-none select-none"
    />
  );
}
