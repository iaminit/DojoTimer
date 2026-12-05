import { useCallback, useLayoutEffect, useRef } from 'react';
import type { TimerEngineState } from '../engine/timerMachine';
import type { FillProgressSubscriber } from '../hooks/useTimerEngine';
import { resolveDigitScaleFactors } from '../services/storage';
import { getClockDisplay } from '../utils/formatTime';
import {
  computeLiveLogoTimerGeometry,
  LOGO_CX,
  LOGO_CY,
  LOGO_DOT_RADIUS,
  LOGO_RADIUS,
  LOGO_STROKE_WIDTH,
  LOGO_TIMER_RING_RADIUS,
  LOGO_TIMER_RING_STROKE_WIDTH,
  LOGO_TIMER_RING_WEDGE_RADIUS,
  LOGO_TIMER_RING_WEDGE_STROKE_WIDTH,
  LOGO_WEDGE_RADIUS,
  LOGO_WEDGE_STROKE_WIDTH,
  type LogoTimerPalette,
} from '../utils/logoVariants';
import { resolveTimerPhaseBannerLabel } from '../utils/themePalette';

interface LogoTimerDisplayProps {
  state: TimerEngineState;
  palette: LogoTimerPalette;
  digitScale?: number;
  fillProgress: number;
  subscribeFillProgress?: FillProgressSubscriber;
}

const PORTRAIT_GEO_OPTIONS = {
  radius: LOGO_TIMER_RING_RADIUS,
  wedgeRadius: LOGO_TIMER_RING_WEDGE_RADIUS,
  strokeWidth: LOGO_TIMER_RING_STROKE_WIDTH,
} as const;

const LANDSCAPE_GEO_OPTIONS = {
  radius: LOGO_RADIUS,
  wedgeRadius: LOGO_WEDGE_RADIUS,
  strokeWidth: LOGO_STROKE_WIDTH,
} as const;

/**
 * Modalità 3 — Timer Workout basato sulle icone SVG del logo Dojo Timer.
 * - Portrait: grande quadrante circolare animato in senso orario (12 -> 3 -> 6 -> 9 -> 12)
 *   con arco principale, arco tangente arrotondato e fetta di torta semitrasparente.
 * - Landscape: icona SVG completa del logo animata live (incluso il punto centrale)
 *   affiancata alle cifre giganti ad alto contrasto.
 * Aggiornamento a 60fps via DOM ref diretti (zero re-render React per frame).
 */
export function LogoTimerDisplay({
  state,
  palette,
  digitScale = 100,
  fillProgress,
  subscribeFillProgress,
}: LogoTimerDisplayProps) {
  const clock = getClockDisplay(state.remainingMs);
  const { portraitFactor, landscapeFactor } = resolveDigitScaleFactors(digitScale);
  const isPausedActive = state.isPaused && state.phase !== 'FINISHED';
  const phaseBannerLabel = isPausedActive
    ? 'IN PAUSA'
    : resolveTimerPhaseBannerLabel(
        state.phase,
        state.program.discipline,
        state.program.name,
      );
  const bannerRgb = isPausedActive ? '255, 171, 0' : palette.accentRgb;
  const bannerDotColor = isPausedActive ? '#FFAB00' : palette.dot;
  const bannerTextColor = isPausedActive ? '#FFAB00' : '#FFFFFF';
  const isRunning =
    !state.isPaused && state.phase !== 'IDLE' && state.phase !== 'FINISHED';

  // Portrait SVG DOM refs
  const pWedgeGroupRef = useRef<SVGGElement | null>(null);
  const pWedgePathRef = useRef<SVGPathElement | null>(null);
  const pShortArcRef = useRef<SVGPathElement | null>(null);
  const pMainArcRef = useRef<SVGPathElement | null>(null);
  const pFullCircleRef = useRef<SVGCircleElement | null>(null);

  // Landscape SVG DOM refs
  const lWedgeGroupRef = useRef<SVGGElement | null>(null);
  const lWedgePathRef = useRef<SVGPathElement | null>(null);
  const lShortArcRef = useRef<SVGPathElement | null>(null);
  const lMainArcRef = useRef<SVGPathElement | null>(null);
  const lFullCircleRef = useRef<SVGCircleElement | null>(null);

  const lastQuantizedRef = useRef<number>(-1);
  const latestProgressRef = useRef<number>(fillProgress);
  const wedgeOpacityRef = useRef<number>(palette.wedgeOpacity);
  wedgeOpacityRef.current = palette.wedgeOpacity;

  const applyLogoProgress = useCallback((rawProgress: number, force = false) => {
    const clamped = Number.isFinite(rawProgress) ? Math.min(1, Math.max(0, rawProgress)) : 0;
    latestProgressRef.current = clamped;
    const quantized = Math.round(clamped * 1800) / 1800; // ~0.2° resolution
    if (!force && quantized === lastQuantizedRef.current) {
      return;
    }
    lastQuantizedRef.current = quantized;

    const baseWedgeOpacity = wedgeOpacityRef.current;

    const updateSet = (
      geoOptions: typeof PORTRAIT_GEO_OPTIONS | typeof LANDSCAPE_GEO_OPTIONS,
      wedgeGroup: SVGGElement | null,
      wedgePath: SVGPathElement | null,
      shortArc: SVGPathElement | null,
      mainArc: SVGPathElement | null,
      fullCircle: SVGCircleElement | null,
    ) => {
      const geo = computeLiveLogoTimerGeometry(quantized, geoOptions);

      if (geo.isFullMainCircle) {
        if (mainArc) {
          mainArc.style.display = 'none';
        }
        if (fullCircle) {
          fullCircle.style.display = '';
        }
      } else {
        if (fullCircle) {
          fullCircle.style.display = 'none';
        }
        if (mainArc) {
          mainArc.style.display = '';
          mainArc.setAttribute('d', geo.mainArcPath);
        }
      }

      if (geo.hasShortArc && geo.shortOpacity > 0.001) {
        const effectiveWedgeOpacity = (baseWedgeOpacity * geo.shortOpacity).toFixed(3);
        const effectiveShortOpacity = geo.shortOpacity.toFixed(3);
        if (wedgeGroup) {
          wedgeGroup.style.display = '';
          wedgeGroup.setAttribute('opacity', effectiveWedgeOpacity);
        }
        if (wedgePath) {
          wedgePath.setAttribute('d', geo.wedgePath);
        }
        if (shortArc) {
          shortArc.style.display = '';
          shortArc.setAttribute('opacity', effectiveShortOpacity);
          shortArc.setAttribute('d', geo.shortArcPath);
        }
      } else {
        if (wedgeGroup) {
          wedgeGroup.style.display = 'none';
        }
        if (shortArc) {
          shortArc.style.display = 'none';
        }
      }
    };

    updateSet(
      PORTRAIT_GEO_OPTIONS,
      pWedgeGroupRef.current,
      pWedgePathRef.current,
      pShortArcRef.current,
      pMainArcRef.current,
      pFullCircleRef.current,
    );
    updateSet(
      LANDSCAPE_GEO_OPTIONS,
      lWedgeGroupRef.current,
      lWedgePathRef.current,
      lShortArcRef.current,
      lMainArcRef.current,
      lFullCircleRef.current,
    );
  }, []);

  useLayoutEffect(() => {
    if (!subscribeFillProgress) {
      return;
    }
    lastQuantizedRef.current = -1;
    return subscribeFillProgress((p) => applyLogoProgress(p, false));
  }, [applyLogoProgress, subscribeFillProgress]);

  useLayoutEffect(() => {
    if (subscribeFillProgress) {
      return;
    }
    applyLogoProgress(fillProgress, true);
  }, [applyLogoProgress, fillProgress, subscribeFillProgress]);

  useLayoutEffect(() => {
    applyLogoProgress(latestProgressRef.current, true);
  }, [applyLogoProgress, palette.variant, palette.wedgeOpacity]);

  const ariaLabel = `Tempo rimanente ${clock.minutes} minuti e ${clock.seconds} secondi`;

  return (
    <>
      {/* Portrait: Giant Circular Animated Dojo Logo Dial */}
      <div
        className="relative flex min-h-0 w-full flex-1 flex-col items-center landscape:hidden"
        data-testid="logo-portrait-timer-display"
      >
        {/* Phase Banner symmetrically centered between ROUND pill and Logo Dial (above pause veil) */}
        <div className="relative z-[25] flex min-h-0 w-full flex-1 items-center justify-center py-2">
          <div
            className="inline-flex max-w-[90vw] shrink-0 items-center justify-center gap-2.5 rounded-full border-2 bg-black/92 px-5 py-1.5 sm:px-7 sm:py-2"
            style={{
              borderColor: `rgba(${bannerRgb}, ${isPausedActive ? 0.85 : 0.65})`,
              boxShadow: `0 0 22px rgba(${bannerRgb}, ${isPausedActive ? 0.35 : 0.24}), 0 6px 24px rgba(0, 0, 0, 0.85)`,
            }}
            aria-live="polite"
          >
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full transition-colors duration-200 ${
                isRunning ? 'animate-pulse' : isPausedActive ? 'animate-paused-blink' : ''
              }`}
              style={{
                backgroundColor: bannerDotColor,
                boxShadow: `0 0 10px ${bannerDotColor}`,
              }}
              aria-hidden="true"
            />
            <span
              className={`truncate whitespace-nowrap text-lg font-extrabold tracking-[0.2em] uppercase sm:text-2xl md:text-3xl ${
                isPausedActive ? 'animate-paused-blink' : ''
              }`}
              style={{
                color: bannerTextColor,
                textShadow: `0 0 14px rgba(${bannerRgb}, 0.4)`,
              }}
            >
              {phaseBannerLabel}
            </span>
          </div>
        </div>

        {/* Giant Circular Logo SVG Gauge */}
        <div
          className="relative z-10 flex aspect-square shrink-0 w-[min(92vw,60dvh)] max-w-[640px] [container-type:inline-size] items-center justify-center overflow-hidden rounded-full"
          style={{
            backgroundColor: palette.dialBg,
            boxShadow: palette.isLightDial
              ? `0 0 0 2px rgba(255, 255, 255, 0.28), 0 0 42px rgba(${palette.accentRgb}, 0.28), 0 14px 44px rgba(0, 0, 0, 0.9)`
              : `0 0 0 1.5px ${palette.dialBorder}, 0 0 42px rgba(${palette.accentRgb}, 0.24), 0 14px 52px rgba(0, 0, 0, 0.95)`,
          }}
        >
          <svg
            viewBox="0 0 512 512"
            className="pointer-events-none absolute inset-0 h-full w-full"
            style={{ contain: 'layout style paint' }}
            aria-hidden="true"
          >
            <circle cx={LOGO_CX} cy={LOGO_CY} r={256} fill={palette.dialBg} />
            <g ref={pWedgeGroupRef} opacity={palette.wedgeOpacity}>
              <path
                ref={pWedgePathRef}
                fill={palette.wedgeColor}
                stroke={palette.wedgeColor}
                strokeWidth={LOGO_TIMER_RING_WEDGE_STROKE_WIDTH}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </g>
            <path
              ref={pShortArcRef}
              fill="none"
              stroke={palette.shortArc}
              strokeWidth={LOGO_TIMER_RING_STROKE_WIDTH}
              strokeLinecap="round"
            />
            <path
              ref={pMainArcRef}
              fill="none"
              stroke={palette.mainArc}
              strokeWidth={LOGO_TIMER_RING_STROKE_WIDTH}
              strokeLinecap="round"
            />
            <circle
              ref={pFullCircleRef}
              cx={LOGO_CX}
              cy={LOGO_CY}
              r={LOGO_TIMER_RING_RADIUS}
              fill="none"
              stroke={palette.mainArc}
              strokeWidth={LOGO_TIMER_RING_STROKE_WIDTH}
              style={{ display: 'none' }}
            />
          </svg>

          {/* Center Countdown Digits + Signature Logo Dot */}
          <div className="relative z-10 flex w-full flex-col items-center justify-center px-[8%] text-center select-none">
            <div
              className={`font-timer tabular-digits flex items-center justify-center font-extrabold leading-[0.94] tracking-[-0.02em] transition-colors duration-200 ${
                palette.isLightDial && state.phase !== 'PREP' ? '' : 'timer-digits-luminescent'
              }`}
              style={{
                color: palette.digitColor,
                fontSize:
                  clock.minutes.length >= 3
                    ? `calc(clamp(2rem, 24.5cqi, 11.4rem) * ${portraitFactor.toFixed(2)})`
                    : `calc(clamp(2.4rem, 30.5cqi, 14.2rem) * ${portraitFactor.toFixed(2)})`,
                ...(palette.isLightDial
                  ? {
                      paintOrder: 'stroke fill',
                      WebkitTextStroke: '3px rgba(255, 255, 255, 0.92)',
                      filter: 'drop-shadow(0 2px 6px rgba(0, 0, 0, 0.14))',
                    }
                  : {}),
              }}
              role="timer"
              aria-label={ariaLabel}
            >
              <span>{clock.minutes}</span>
              <span className="mx-0.5 -translate-y-[0.05em] opacity-95">:</span>
              <span>{clock.seconds}</span>
            </div>

            <span
              className={`mt-[4cqi] h-[4.2cqi] w-[4.2cqi] max-h-5 max-w-5 min-h-3 min-w-3 rounded-full transition-colors duration-200 ${
                palette.isUrgent ? 'animate-ping' : ''
              }`}
              style={{
                backgroundColor: palette.dot,
                boxShadow: `0 0 14px ${palette.dot}`,
              }}
              aria-hidden="true"
            />
          </div>
        </div>

        {/* Bottom flex counterweight so top banner sits symmetrically centered */}
        <div className="min-h-0 w-full flex-1" aria-hidden="true" />
      </div>

      {/* Landscape: Authentic Animated SVG Logo Icon + Giant Scoreboard Digits */}
      <div
        className="relative z-10 hidden min-h-0 w-full flex-1 items-center justify-center gap-[clamp(18px,5vw,64px)] px-4 landscape:flex"
        data-testid="logo-landscape-timer-display"
      >
        {/* Left: Full Living Dojo SVG Logo Icon (with authentic solid center dot) */}
        <div
          className="relative aspect-square w-[min(35vw,60dvh)] max-w-[360px] shrink-0 overflow-hidden rounded-[22%]"
          style={{
            backgroundColor: palette.dialBg,
            boxShadow: palette.isLightDial
              ? `0 0 0 2px rgba(255, 255, 255, 0.28), 0 0 38px rgba(${palette.accentRgb}, 0.25), 0 12px 38px rgba(0, 0, 0, 0.9)`
              : `0 0 0 1.5px ${palette.dialBorder}, 0 0 38px rgba(${palette.accentRgb}, 0.22), 0 12px 42px rgba(0, 0, 0, 0.92)`,
          }}
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 512 512"
            className="h-full w-full"
            style={{ contain: 'layout style paint' }}
          >
            <rect width="512" height="512" fill={palette.dialBg} />
            <g ref={lWedgeGroupRef} opacity={palette.wedgeOpacity}>
              <path
                ref={lWedgePathRef}
                fill={palette.wedgeColor}
                stroke={palette.wedgeColor}
                strokeWidth={LOGO_WEDGE_STROKE_WIDTH}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </g>
            <path
              ref={lShortArcRef}
              fill="none"
              stroke={palette.shortArc}
              strokeWidth={LOGO_STROKE_WIDTH}
              strokeLinecap="round"
            />
            <path
              ref={lMainArcRef}
              fill="none"
              stroke={palette.mainArc}
              strokeWidth={LOGO_STROKE_WIDTH}
              strokeLinecap="round"
            />
            <circle
              ref={lFullCircleRef}
              cx={LOGO_CX}
              cy={LOGO_CY}
              r={LOGO_RADIUS}
              fill="none"
              stroke={palette.mainArc}
              strokeWidth={LOGO_STROKE_WIDTH}
              style={{ display: 'none' }}
            />
            <circle cx={LOGO_CX} cy={LOGO_CY} r={LOGO_DOT_RADIUS} fill={palette.dot} />
          </svg>
        </div>

        {/* Right: Giant High-Contrast Countdown Digits */}
        <div className="flex min-w-0 flex-col items-center justify-center select-none">
          <div
            className="font-timer tabular-digits timer-digits-landscape flex items-center justify-center font-extrabold leading-[0.88] tracking-[-0.02em] transition-colors duration-200"
            style={{
              color: palette.isUrgent ? '#FF4D4D' : '#FFFFFF',
              fontSize:
                clock.minutes.length >= 3
                  ? `calc(clamp(2.8rem, min(14vw, 44dvh), 20rem) * ${landscapeFactor.toFixed(2)})`
                  : `calc(clamp(3.2rem, min(17.5vw, 52dvh), 25rem) * ${landscapeFactor.toFixed(2)})`,
            }}
            role="timer"
            aria-label={ariaLabel}
          >
            <span>{clock.minutes}</span>
            <span className="mx-[0.02em] -translate-y-[0.06em] opacity-95">:</span>
            <span>{clock.seconds}</span>
          </div>
        </div>
      </div>
    </>
  );
}
