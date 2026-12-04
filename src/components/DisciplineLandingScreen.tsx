import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Pencil, Play, Power, SlidersHorizontal, X } from 'lucide-react';
import { DISCIPLINES, type DisciplineConfig } from '../config/disciplines';
import { INFINITE_REPEAT_COUNT, normalizeRepeatCount } from '../engine/timerMachine';
import { useNativeBackHandler } from '../hooks/useNativeBackHandler';
import { triggerButtonFeedback } from '../services/haptics';
import type { DisciplineMode, LogoVariant, WorkoutProgram } from '../types/timer';
import { calculateTotalDurationSeconds, formatMMSS } from '../utils/formatTime';
import { classifyTouchGesture } from '../utils/wheelMath';
import { resolveHomeSliderIndex, stepSliderIndex } from '../utils/workoutPresets';
import { DojoLogoMark } from './DojoLogoMark';

interface DisciplineLandingScreenProps {
  judoPrograms: WorkoutProgram[];
  bjjPrograms: WorkoutProgram[];
  activeJudoProgramId?: string | null;
  activeBjjProgramId?: string | null;
  logoVariant?: LogoVariant;
  onSelectDiscipline: (mode: DisciplineMode) => void;
  onSelectLandingProgram?: (program: WorkoutProgram) => void;
  onStartProgram: (program: WorkoutProgram) => void;
  onEditProgram: (program: WorkoutProgram) => void;
  onExitApp?: () => boolean;
}

const ORDERED_DISCIPLINES: readonly DisciplineMode[] = ['JUDO', 'BJJ'];
const SWIPE_COMMIT_PX = 40;

// Geometry for the Home card circular AVVIA ring (3/4 discipline accent + 1/4 red tangent rounded arc)
const RING_SIZE = 220;
const RING_C = RING_SIZE / 2;
const RING_R = 98;
const RING_STROKE = 11;
const RING_GAP_CHORD = RING_STROKE + 2.6;
const RING_DELTA_RAD = 2 * Math.asin(RING_GAP_CHORD / (2 * RING_R));

function ringPoint(rad: number): [string, string] {
  return [
    (RING_C + RING_R * Math.cos(rad)).toFixed(2),
    (RING_C + RING_R * Math.sin(rad)).toFixed(2),
  ];
}

function buildHomeRingPaths(): { mainArc: string; redArc: string } {
  // Main arc: clockwise from 12 o'clock (-π/2) to 9 o'clock (π)
  const mainStart = -Math.PI / 2;
  const mainEnd = Math.PI;
  const [mx1, my1] = ringPoint(mainStart);
  const [mx2, my2] = ringPoint(mainEnd);
  const mainArc = `M ${mx1} ${my1} A ${RING_R} ${RING_R} 0 1 1 ${mx2} ${my2}`;

  // Short red arc: top-left quadrant (9 o'clock -> 12 o'clock) rounded & tangent to main arc
  const redStart = mainEnd + RING_DELTA_RAD;
  const redEnd = (3 * Math.PI) / 2 - RING_DELTA_RAD;
  const [rx1, ry1] = ringPoint(redStart);
  const [rx2, ry2] = ringPoint(redEnd);
  const redArc = `M ${rx1} ${ry1} A ${RING_R} ${RING_R} 0 0 1 ${rx2} ${ry2}`;

  return { mainArc, redArc };
}

const HOME_RING_PATHS = buildHomeRingPaths();

interface DisciplineHomeCardProps {
  discipline: DisciplineMode;
  config: DisciplineConfig;
  programs: WorkoutProgram[];
  activeProgramId?: string | null;
  accentHex: string;
  accentRgb: string;
  onSelectDiscipline: (mode: DisciplineMode) => void;
  onSelectProgram?: (program: WorkoutProgram) => void;
  onStartProgram: (program: WorkoutProgram) => void;
  onEditProgram: (program: WorkoutProgram) => void;
}

function DisciplineHomeCard({
  discipline,
  config,
  programs,
  activeProgramId,
  accentHex,
  accentRgb,
  onSelectDiscipline,
  onSelectProgram,
  onStartProgram,
  onEditProgram,
}: DisciplineHomeCardProps) {
  const [slideIndex, setSlideIndex] = useState<number>(() =>
    resolveHomeSliderIndex(programs, activeProgramId),
  );
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDialogElement>(null);
  const pickerTriggerRef = useRef<HTMLButtonElement>(null);
  const pickerId = `home-program-picker-${discipline.toLowerCase()}`;

  const pointerIdRef = useRef<number | null>(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const isSwipingRef = useRef(false);
  const suppressPickerClickRef = useRef(false);

  useNativeBackHandler(isPickerOpen, () => {
    pickerRef.current?.close();
    return true;
  }, 50);

  const programIdsKey = programs.map((p) => p.id).join('|');
  useEffect(() => {
    setSlideIndex(resolveHomeSliderIndex(programs, activeProgramId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProgramId, programIdsKey]);

  const safeIndex =
    programs.length > 0 ? Math.min(programs.length - 1, Math.max(0, slideIndex)) : 0;
  const currentProgram = programs[safeIndex];
  const hasMultiple = programs.length > 1;

  if (!currentProgram) {
    return null;
  }

  const repeatCount = normalizeRepeatCount(currentProgram.repeatCount);
  const isInfinite = repeatCount === INFINITE_REPEAT_COUNT;
  const totalDurationSec = calculateTotalDurationSeconds(currentProgram);
  const workText = formatMMSS(currentProgram.workSeconds);
  const isLongWorkText = workText.length >= 6;

  const goToIndex = (nextIndex: number) => {
    if (programs.length <= 1) return;
    const clamped = ((nextIndex % programs.length) + programs.length) % programs.length;
    setSlideIndex(clamped);
    const chosen = programs[clamped];
    if (chosen) {
      triggerButtonFeedback('soft');
      onSelectProgram?.(chosen);
    }
  };

  const handleStep = (delta: -1 | 1) => {
    goToIndex(stepSliderIndex(safeIndex, delta, programs.length));
  };

  const openProgramPicker = () => {
    const picker = pickerRef.current;
    if (!picker || picker.open) return;
    picker.showModal();
    setIsPickerOpen(true);
    picker.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
  };

  const handleSwipePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasMultiple || e.button !== 0) return;
    const button = (e.target as Element | null)?.closest('button');
    if (button && !button.hasAttribute('data-program-trigger')) return;
    suppressPickerClickRef.current = false;
    pointerIdRef.current = e.pointerId;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    isSwipingRef.current = false;
  };

  const handleSwipePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasMultiple || pointerIdRef.current !== e.pointerId) return;
    const dx = e.clientX - startXRef.current;
    const dy = e.clientY - startYRef.current;
    if (!isSwipingRef.current) {
      const axis = classifyTouchGesture(dx, dy, 8);
      if (axis === 'pending') return;
      if (axis === 'vertical') {
        pointerIdRef.current = null;
        setDragOffsetPx(0);
        return;
      }
      isSwipingRef.current = true;
      suppressPickerClickRef.current = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
    }
    setDragOffsetPx(Math.max(-44, Math.min(44, dx * 0.45)));
  };

  const handleSwipePointerFinish = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (pointerIdRef.current !== e.pointerId) return;
    const wasSwiping = isSwipingRef.current;
    const dx = e.clientX - startXRef.current;
    pointerIdRef.current = null;
    isSwipingRef.current = false;
    setDragOffsetPx(0);

    if (!cancelled && wasSwiping && Math.abs(dx) >= SWIPE_COMMIT_PX) {
      handleStep(dx < 0 ? 1 : -1);
    }
  };

  return (
    <article
      className="flex flex-col justify-between gap-2.5 rounded-[26px] border-2 bg-neutral-950/95 p-3.5 sm:gap-4 sm:rounded-[28px] sm:p-5 [@media(orientation:landscape)_and_(max-height:520px)]:gap-2 [@media(orientation:landscape)_and_(max-height:520px)]:rounded-2xl [@media(orientation:landscape)_and_(max-height:520px)]:p-3 short:gap-2 short:p-3"
      style={{
        borderColor: `rgba(${accentRgb}, 0.85)`,
        boxShadow: `0 0 32px rgba(${accentRgb}, 0.14)`,
      }}
    >
      {/* 1. TOP ROW: Left Discipline Logo -> Settings | Right Circular Timer Ring -> AVVIA */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 sm:gap-4 [@media(orientation:landscape)_and_(max-height:520px)]:gap-2.5">
        {/* Left: Discipline Logo + Name + Club Subtitle -> Opens Settings */}
        <button
          type="button"
          onClick={() => onSelectDiscipline(config.id)}
          aria-label={`Apri impostazioni ${config.title}`}
          title={`Tocca per aprire i settaggi ${config.title}`}
          className="group flex min-w-0 flex-col items-center justify-center rounded-2xl py-0.5 text-center transition-transform active:scale-[0.97] sm:py-1 cursor-pointer"
        >
          {config.logoShape === 'rounded-card' ? (
            <div className="flex h-[74px] w-[74px] shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white p-1.5 shadow-xl transition-transform group-hover:scale-105 sm:h-[100px] sm:w-[100px] sm:rounded-[20px] sm:p-2 short:h-14 short:w-14 short:rounded-xl short:p-1 [@media(orientation:landscape)_and_(max-height:520px)]:h-14 [@media(orientation:landscape)_and_(max-height:520px)]:w-14 [@media(orientation:landscape)_and_(max-height:520px)]:rounded-xl [@media(orientation:landscape)_and_(max-height:520px)]:p-1">
              <img
                src={config.logoSrc}
                alt={`Logo ${config.title} — ${config.clubSubtitle}`}
                className="h-full w-full object-contain"
              />
            </div>
          ) : (
            <div className="h-[74px] w-[74px] shrink-0 overflow-hidden rounded-full shadow-xl transition-transform group-hover:scale-105 sm:h-[100px] sm:w-[100px] short:h-14 short:w-14 [@media(orientation:landscape)_and_(max-height:520px)]:h-14 [@media(orientation:landscape)_and_(max-height:520px)]:w-14">
              <img
                src={config.logoSrc}
                alt={`Logo ${config.title} — ${config.clubSubtitle}`}
                className="h-full w-full object-cover"
              />
            </div>
          )}

          <span
            className="mt-1.5 whitespace-nowrap text-2xl font-extrabold leading-none tracking-[0.08em] uppercase sm:mt-2.5 sm:text-3xl short:mt-1 short:text-xl [@media(orientation:landscape)_and_(max-height:520px)]:mt-1.5 [@media(orientation:landscape)_and_(max-height:520px)]:text-xl"
            style={{ color: accentHex }}
          >
            {config.title}
          </span>
          <span className="mt-0.5 line-clamp-2 max-w-full text-[11px] font-semibold leading-tight text-slate-200 sm:mt-1 sm:text-xs [@media(orientation:landscape)_and_(max-height:520px)]:text-[10px]">
            {config.clubSubtitle}
          </span>
          <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.04] px-2 py-0.5 text-[9px] font-extrabold tracking-[0.12em] text-slate-300 uppercase transition-colors group-hover:border-white/35 group-hover:text-white sm:mt-1.5 sm:px-2.5 sm:text-[10px] tiny:hidden [@media(orientation:landscape)_and_(max-height:520px)]:hidden">
            <SlidersHorizontal className="h-2.5 w-2.5 shrink-0" style={{ color: accentHex }} />
            <span>Imposta</span>
          </span>
        </button>

        {/* Right: Circular Dual-Arc Timer Ring Launch Button */}
        <button
          type="button"
          onClick={() => onStartProgram(currentProgram)}
          aria-label={`Avvia ${currentProgram.name} — ${workText}, ${currentProgram.rounds} round`}
          className="group relative flex h-[132px] w-[132px] shrink-0 items-center justify-center rounded-full bg-black transition-transform hover:scale-[1.03] active:scale-[0.96] sm:h-[168px] sm:w-[168px] short:h-[120px] short:w-[120px] [@media(orientation:landscape)_and_(max-height:520px)]:h-[112px] [@media(orientation:landscape)_and_(max-height:520px)]:w-[112px] cursor-pointer"
        >
          <svg
            viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            <path
              d={HOME_RING_PATHS.redArc}
              fill="none"
              stroke="#FF3B30"
              strokeWidth={RING_STROKE}
              strokeLinecap="round"
            />
            <path
              d={HOME_RING_PATHS.mainArc}
              fill="none"
              stroke={accentHex}
              strokeWidth={RING_STROKE}
              strokeLinecap="round"
            />
          </svg>

          <span className="relative z-10 flex flex-col items-center justify-center px-2.5 text-center sm:px-3">
            <span
              className={`font-timer tabular-digits font-extrabold leading-none tracking-tight text-white ${isLongWorkText
                  ? 'text-[20px] sm:text-[26px] [@media(orientation:landscape)_and_(max-height:520px)]:text-[18px]'
                  : 'text-[26px] sm:text-[35px] [@media(orientation:landscape)_and_(max-height:520px)]:text-[22px]'
                }`}
            >
              {workText}
            </span>
            <span className="mt-1 whitespace-nowrap text-[10px] font-extrabold tracking-[0.1em] text-white uppercase sm:text-xs [@media(orientation:landscape)_and_(max-height:520px)]:mt-0.5 [@media(orientation:landscape)_and_(max-height:520px)]:text-[9px]">
              {currentProgram.rounds} ROUND
            </span>
            <span
              className="mt-1 inline-flex items-center gap-1 whitespace-nowrap text-xs font-extrabold tracking-[0.12em] uppercase transition-transform group-hover:scale-105 sm:mt-1.5 sm:text-sm [@media(orientation:landscape)_and_(max-height:520px)]:mt-1 [@media(orientation:landscape)_and_(max-height:520px)]:text-[10px]"
              style={{ color: accentHex }}
            >
              <Play className="h-3 w-3 shrink-0 fill-current sm:h-3.5 sm:w-3.5 [@media(orientation:landscape)_and_(max-height:520px)]:h-3 [@media(orientation:landscape)_and_(max-height:520px)]:w-3" />
              <span>AVVIA</span>
            </span>
          </span>
        </button>
      </div>

      <div
        role="group"
        aria-label={`Selezione programma ${discipline}`}
        onPointerDown={handleSwipePointerDown}
        onPointerMove={handleSwipePointerMove}
        onPointerUp={(e) => handleSwipePointerFinish(e, false)}
        onPointerCancel={(e) => handleSwipePointerFinish(e, true)}
        className="flex items-stretch gap-1.5 touch-pan-y sm:gap-2"
      >
        {hasMultiple && (
          <button
            type="button"
            onClick={() => handleStep(-1)}
            aria-label={`Programma ${discipline} precedente`}
            className="flex min-h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/20 text-neutral-300 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:bg-white/15"
          >
            <ChevronLeft className="h-[18px] w-[18px]" />
          </button>
        )}

        {hasMultiple ? (
          <button
            type="button"
            data-program-trigger=""
            ref={pickerTriggerRef}
            onClick={(event) => {
              if (event.detail === 0 || !suppressPickerClickRef.current) openProgramPicker();
            }}
            aria-haspopup="dialog"
            aria-expanded={isPickerOpen}
            aria-controls={pickerId}
            className="group flex min-h-12 min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-xl border bg-[#151515] py-1.5 pl-3 pr-2 text-left hover:bg-[#202020] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:min-h-14 sm:px-3.5"
            style={{ borderColor: `rgba(${accentRgb}, 0.62)` }}
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-baseline gap-1.5 text-[11px] leading-none font-bold text-neutral-300">
                Programma
                <span className="whitespace-nowrap tabular-nums text-neutral-400">{safeIndex + 1}/{programs.length}</span>
              </span>
              <span
                className="truncate text-sm leading-tight font-extrabold tracking-tight text-white sm:text-base motion-safe:transition-transform"
                style={{ transform: dragOffsetPx ? `translateX(${dragOffsetPx / 2}px)` : undefined }}
              >
                {currentProgram.name}
              </span>
            </span>
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
              style={{ color: accentHex, backgroundColor: `rgba(${accentRgb}, 0.13)` }}
            >
              <ChevronDown className="h-[18px] w-[18px]" />
            </span>
          </button>
        ) : (
          <div className="flex min-h-12 min-w-0 flex-1 flex-col justify-center gap-0.5 rounded-xl border border-white/15 bg-[#151515] px-3 py-1.5 sm:min-h-14">
            <span className="text-[11px] leading-none font-bold text-neutral-300">Programma</span>
            <h2 className="truncate text-sm leading-tight font-extrabold tracking-tight text-white sm:text-base">{currentProgram.name}</h2>
          </div>
        )}

        {hasMultiple && (
          <button
            type="button"
            onClick={() => handleStep(1)}
            aria-label={`Programma ${discipline} successivo`}
            className="flex min-h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/20 text-neutral-300 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:bg-white/15"
          >
            <ChevronRight className="h-[18px] w-[18px]" />
          </button>
        )}
      </div>

      {hasMultiple && (
        <dialog
          id={pickerId}
          ref={pickerRef}
          aria-labelledby={`${pickerId}-title`}
          onClose={() => {
            setIsPickerOpen(false);
            pickerTriggerRef.current?.focus();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) event.currentTarget.close();
          }}
          className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-[25rem] overflow-hidden rounded-2xl border border-white/25 bg-[#151515] p-0 text-white shadow-2xl backdrop:bg-black/75"
        >
          <div className="flex max-h-[85dvh] flex-col">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/15 px-4 py-2">
              <h2 id={`${pickerId}-title`} className="text-base font-extrabold tracking-tight">Scegli programma {discipline}</h2>
              <button
                type="button"
                onClick={() => pickerRef.current?.close()}
                aria-label="Chiudi selettore"
                className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-neutral-300 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="dojo-scroll min-h-0 overflow-y-auto overscroll-contain p-2">
              {programs.map((program, index) => {
                const selected = index === safeIndex;
                return (
                  <button
                    key={program.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      if (!selected) goToIndex(index);
                      pickerRef.current?.close();
                    }}
                    className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-white/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
                    style={selected ? { backgroundColor: `rgba(${accentRgb}, 0.14)` } : undefined}
                  >
                    <span className="min-w-0">
                      <span className="block leading-tight font-bold break-words">{program.name}</span>
                      <span className="mt-0.5 block text-xs text-neutral-300 tabular-nums">
                        {program.rounds} round × {formatMMSS(program.workSeconds)}
                      </span>
                    </span>
                    {selected && <Check className="size-5 shrink-0" style={{ color: accentHex }} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>
        </dialog>
      )}

      {/* 3. BOTTOM ROW: Recupero | Serie | Totale + Compact Edit Pencil Button */}
      <div className="flex items-center justify-between gap-2 border-t border-white/15 pt-2 short:pt-1.5 sm:gap-2.5 sm:pt-3 [@media(orientation:landscape)_and_(max-height:520px)]:pt-2">
        <div className="grid min-w-0 flex-1 grid-cols-3 divide-x divide-white/20 text-center">
          <div className="flex min-w-0 flex-col items-center px-1">
            <span className="truncate text-[10px] font-bold text-slate-200 sm:text-xs [@media(orientation:landscape)_and_(max-height:520px)]:text-[10px]">
              Recupero
            </span>
            <span
              className="font-timer tabular-digits mt-0.5 text-base font-extrabold leading-none sm:text-xl [@media(orientation:landscape)_and_(max-height:520px)]:text-sm"
              style={{ color: accentHex }}
            >
              {formatMMSS(currentProgram.restSeconds)}
            </span>
          </div>

          <div className="flex min-w-0 flex-col items-center px-1">
            <span className="truncate text-[10px] font-bold text-slate-200 sm:text-xs [@media(orientation:landscape)_and_(max-height:520px)]:text-[10px]">
              Serie
            </span>
            <span
              className="font-timer tabular-digits mt-0.5 text-base font-extrabold leading-none sm:text-xl [@media(orientation:landscape)_and_(max-height:520px)]:text-sm"
              style={{ color: accentHex }}
            >
              {isInfinite ? '∞' : repeatCount}
            </span>
          </div>

          <div className="flex min-w-0 flex-col items-center px-1">
            <span className="truncate text-[10px] font-bold text-slate-200 sm:text-xs [@media(orientation:landscape)_and_(max-height:520px)]:text-[10px]">
              Totale
            </span>
            <span
              className="font-timer tabular-digits mt-0.5 text-base font-extrabold leading-none sm:text-xl [@media(orientation:landscape)_and_(max-height:520px)]:text-sm"
              style={{ color: accentHex }}
            >
              {isInfinite ? '∞' : formatMMSS(totalDurationSec)}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onEditProgram(currentProgram)}
          aria-label={`Modifica ${currentProgram.name}`}
          title={`Modifica ${currentProgram.name}`}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/35 bg-black/80 text-white transition-colors hover:border-white/65 hover:bg-white/10 active:scale-95 sm:h-12 sm:w-12 sm:rounded-2xl [@media(orientation:landscape)_and_(max-height:520px)]:h-9 [@media(orientation:landscape)_and_(max-height:520px)]:w-9 [@media(orientation:landscape)_and_(max-height:520px)]:rounded-xl cursor-pointer"
        >
          <Pencil className="h-4 w-4 shrink-0 sm:h-5 sm:w-5 [@media(orientation:landscape)_and_(max-height:520px)]:h-4 [@media(orientation:landscape)_and_(max-height:520px)]:w-4" />
        </button>
      </div>
    </article>
  );
}

export function DisciplineLandingScreen({
  judoPrograms,
  bjjPrograms,
  activeJudoProgramId,
  activeBjjProgramId,
  logoVariant = 'GIALLO_ROSSO',
  onSelectDiscipline,
  onSelectLandingProgram,
  onStartProgram,
  onEditProgram,
  onExitApp,
}: DisciplineLandingScreenProps) {
  const [browserCloseHint, setBrowserCloseHint] = useState(false);
  const hintTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (hintTimerRef.current !== null) {
        window.clearTimeout(hintTimerRef.current);
      }
    };
  }, []);

  const handleExitClick = () => {
    const closedNatively = onExitApp ? onExitApp() : false;
    if (closedNatively) {
      return;
    }
    try {
      window.close();
    } catch {
      // Ignore blocked window.close() in browser tabs
    }
    if (typeof window !== 'undefined' && !window.closed) {
      setBrowserCloseHint(true);
      if (hintTimerRef.current !== null) {
        window.clearTimeout(hintTimerRef.current);
      }
      hintTimerRef.current = window.setTimeout(() => {
        hintTimerRef.current = null;
        setBrowserCloseHint(false);
      }, 3200);
    }
  };

  const programsByDiscipline: Record<DisciplineMode, WorkoutProgram[]> = {
    JUDO: judoPrograms,
    BJJ: bjjPrograms,
  };
  const activeIdByDiscipline: Record<DisciplineMode, string | null | undefined> = {
    JUDO: activeJudoProgramId,
    BJJ: activeBjjProgramId,
  };

  return (
    <main className="relative flex h-[100dvh] w-screen flex-col overflow-hidden bg-black pt-[max(0.75rem,calc(env(safe-area-inset-top,0px)+0.5rem))] pb-[max(0.75rem,calc(env(safe-area-inset-bottom,0px)+0.5rem))] pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] text-white sm:px-8 sm:py-6 [@media(orientation:landscape)_and_(max-height:520px)]:pt-[max(0.375rem,calc(env(safe-area-inset-top,0px)+0.25rem))] [@media(orientation:landscape)_and_(max-height:520px)]:pb-[max(0.375rem,calc(env(safe-area-inset-bottom,0px)+0.25rem))]">
      {/* Subtle tactical grid background */}
      <div
        className="tactical-grid pointer-events-none fixed inset-x-0 bottom-0 z-0 h-[48dvh]"
        aria-hidden="true"
      />

      {/* Top Title (hidden on mobile & compact landscape so both Home cards fit without scrolling) */}
      <header className="relative z-10 hidden shrink-0 flex-col items-center pb-6 text-center sm:flex [@media(orientation:landscape)_and_(max-height:520px)]:hidden">
        <span className="whitespace-nowrap text-xs font-bold tracking-[0.22em] text-yellow-400 uppercase">
          TATAMI INTERVAL SYSTEM
        </span>
        <div className="mt-1 flex items-center justify-center gap-3.5">
          <DojoLogoMark
            variant={logoVariant}
            className="h-11 w-11 shrink-0 rounded-xl shadow-lg"
          />
          <h1 className="whitespace-nowrap text-5xl font-extrabold tracking-[0.12em] text-white uppercase">
            DOJO TIMER
          </h1>
        </div>
      </header>

      {/* Center Discipline Cards with Circular Timer Launch Ring, Program Slider & Metrics Footer */}
      <div className="dojo-scroll relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto py-0.5 sm:py-1">
        <section
          className="my-auto mx-auto grid w-full max-w-4xl grid-cols-1 gap-3 short:gap-2 landscape:grid-cols-2 sm:grid-cols-2 sm:gap-6 [@media(orientation:landscape)_and_(max-height:520px)]:gap-3"
          aria-label="Scelta Disciplina"
        >
          {ORDERED_DISCIPLINES.map((key) => {
            const isJudo = key === 'JUDO';
            return (
              <DisciplineHomeCard
                key={key}
                discipline={key}
                config={DISCIPLINES[key]}
                programs={programsByDiscipline[key]}
                activeProgramId={activeIdByDiscipline[key]}
                accentHex={isJudo ? '#FFD600' : '#FF9100'}
                accentRgb={isJudo ? '255, 214, 0' : '255, 145, 0'}
                onSelectDiscipline={onSelectDiscipline}
                onSelectProgram={onSelectLandingProgram}
                onStartProgram={onStartProgram}
                onEditProgram={onEditProgram}
              />
            );
          })}
        </section>
      </div>

      {/* Bottom Secondary Utility Footer: Clean Exit App Action */}
      <footer className="relative z-10 flex shrink-0 flex-col items-center justify-center gap-1.5 pt-2 short:pt-1 sm:pt-4 [@media(orientation:landscape)_and_(max-height:520px)]:pt-1.5">
        <button
          type="button"
          onClick={handleExitClick}
          aria-label="Chiudi ed esci dall'applicazione"
          className="inline-flex min-h-[40px] short:min-h-[36px] items-center justify-center gap-2 rounded-full border border-white/15 bg-neutral-950/90 px-6 text-xs font-extrabold tracking-[0.14em] text-slate-300 uppercase transition-colors hover:border-red-400/50 hover:bg-red-500/10 hover:text-red-200 active:scale-95 sm:min-h-[44px] [@media(orientation:landscape)_and_(max-height:520px)]:min-h-[36px] [@media(orientation:landscape)_and_(max-height:520px)]:px-5 [@media(orientation:landscape)_and_(max-height:520px)]:text-[11px] cursor-pointer"
        >
          <Power className="h-3.5 w-3.5 shrink-0 text-red-400/90" />
          <span>ESCI DALL&apos;APP</span>
        </button>
        {browserCloseHint && (
          <span
            role="status"
            aria-live="polite"
            className="text-[11px] font-semibold text-slate-400"
          >
            Nel browser chiudi la scheda per uscire
          </span>
        )}
      </footer>
    </main>
  );
}
