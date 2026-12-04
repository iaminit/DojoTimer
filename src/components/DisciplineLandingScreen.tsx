import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Play, Power } from 'lucide-react';
import { DISCIPLINES } from '../config/disciplines';
import { INFINITE_REPEAT_COUNT, normalizeRepeatCount } from '../engine/timerMachine';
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
const MAX_VISUAL_DOTS = 7;

interface DisciplineProgramPanelProps {
  discipline: DisciplineMode;
  programs: WorkoutProgram[];
  activeProgramId?: string | null;
  accentHex: string;
  onSelectProgram?: (program: WorkoutProgram) => void;
  onStartProgram: (program: WorkoutProgram) => void;
  onEditProgram: (program: WorkoutProgram) => void;
}

function DisciplineProgramPanel({
  discipline,
  programs,
  activeProgramId,
  accentHex,
  onSelectProgram,
  onStartProgram,
  onEditProgram,
}: DisciplineProgramPanelProps) {
  const [slideIndex, setSlideIndex] = useState<number>(() =>
    resolveHomeSliderIndex(programs, activeProgramId),
  );
  const [dragOffsetPx, setDragOffsetPx] = useState(0);

  const pointerIdRef = useRef<number | null>(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const isSwipingRef = useRef(false);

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
  const totalDurationSec = calculateTotalDurationSeconds(currentProgram);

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

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasMultiple || e.button !== 0) return;
    pointerIdRef.current = e.pointerId;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    isSwipingRef.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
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
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
    }
    setDragOffsetPx(Math.max(-44, Math.min(44, dx * 0.45)));
  };

  const handlePointerFinish = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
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
    <div className="flex flex-col gap-2.5 border-t border-white/12 pt-3">
      {/* Compact Slider Controls (shown only when > 1 program saved for this discipline) */}
      {hasMultiple && (
        <div
          className="flex items-center justify-between gap-2"
          aria-label={`Slider programmi ${discipline}`}
        >
          <button
            type="button"
            onClick={() => handleStep(-1)}
            aria-label={`Programma ${discipline} precedente`}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/80 text-slate-300 transition-colors hover:border-white/45 hover:text-white active:scale-90 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5">
            {programs.length <= MAX_VISUAL_DOTS ? (
              programs.map((prog, idx) => {
                const active = idx === safeIndex;
                return (
                  <button
                    key={prog.id}
                    type="button"
                    onClick={() => goToIndex(idx)}
                    aria-label={`Seleziona programma ${prog.name}`}
                    aria-current={active ? 'true' : undefined}
                    className={`h-2 rounded-full transition-all duration-200 cursor-pointer ${
                      active ? 'w-5' : 'w-2 bg-white/25 hover:bg-white/45'
                    }`}
                    style={active ? { backgroundColor: accentHex } : undefined}
                  />
                );
              })
            ) : (
              <span
                className="tabular-digits rounded-full border border-white/15 bg-black/80 px-2.5 py-0.5 text-[11px] font-extrabold tracking-wider"
                style={{ color: accentHex }}
              >
                {safeIndex + 1} / {programs.length}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleStep(1)}
            aria-label={`Programma ${discipline} successivo`}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/80 text-slate-300 transition-colors hover:border-white/45 hover:text-white active:scale-90 cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Swipeable Program Summary */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => handlePointerFinish(e, false)}
        onPointerCancel={(e) => handlePointerFinish(e, true)}
        className={`flex flex-col gap-1.5 ${
          hasMultiple ? 'touch-pan-y select-none cursor-grab active:cursor-grabbing' : ''
        }`}
        style={{
          transform: dragOffsetPx !== 0 ? `translateX(${dragOffsetPx}px)` : undefined,
          transition: dragOffsetPx === 0 ? 'transform 180ms ease-out' : undefined,
        }}
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-sm font-extrabold tracking-wide text-white sm:text-base">
            {currentProgram.name}
          </span>
          <span
            className="tabular-digits shrink-0 text-xs font-extrabold tracking-wider sm:text-sm"
            style={{ color: accentHex }}
          >
            {repeatCount === INFINITE_REPEAT_COUNT
              ? `∞ • ${formatMMSS(totalDurationSec)}`
              : formatMMSS(totalDurationSec)}
          </span>
        </div>

        <p className="tabular-digits truncate text-xs font-semibold text-slate-300">
          {currentProgram.rounds} Round • {formatMMSS(currentProgram.workSeconds)} • Rec{' '}
          {formatMMSS(currentProgram.restSeconds)}
          {currentProgram.prepSeconds > 0 ? ` • Prep ${currentProgram.prepSeconds}s` : ''}
          {repeatCount === INFINITE_REPEAT_COUNT
            ? ' • ∞'
            : repeatCount > 1
              ? ` • ${repeatCount}×`
              : ''}
        </p>
      </div>

      {/* Action Row: Wide AVVIA + Compact Icon-Only Edit Pencil */}
      <div className="flex items-center gap-2.5 [@media(orientation:landscape)_and_(max-height:520px)]:gap-2">
        <button
          type="button"
          onClick={() => onStartProgram(currentProgram)}
          aria-label={`Avvia ${currentProgram.name}`}
          className="flex min-h-[46px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-xs font-extrabold tracking-[0.12em] text-black uppercase transition-transform active:scale-95 [@media(orientation:landscape)_and_(max-height:520px)]:min-h-[42px] cursor-pointer"
          style={{ backgroundColor: accentHex }}
        >
          <Play className="h-4 w-4 shrink-0 fill-current" />
          <span>AVVIA</span>
        </button>

        <button
          type="button"
          onClick={() => onEditProgram(currentProgram)}
          aria-label={`Modifica ${currentProgram.name}`}
          title={`Modifica ${currentProgram.name}`}
          className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-xl border border-white/25 bg-black text-slate-200 transition-colors hover:border-white/55 hover:text-white active:scale-95 [@media(orientation:landscape)_and_(max-height:520px)]:h-[42px] [@media(orientation:landscape)_and_(max-height:520px)]:w-[42px] cursor-pointer"
        >
          <Pencil className="h-4 w-4 shrink-0" />
        </button>
      </div>
    </div>
  );
}

export function DisciplineLandingScreen({
  judoPrograms,
  bjjPrograms,
  activeJudoProgramId,
  activeBjjProgramId,
  logoVariant = 'HINOMARU',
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

      {/* Top Title */}
      <header className="relative z-10 flex shrink-0 flex-col items-center pb-3 text-center sm:pb-6 [@media(orientation:landscape)_and_(max-height:520px)]:pb-1.5">
        <span className="whitespace-nowrap text-[11px] font-bold tracking-[0.22em] text-yellow-400 uppercase sm:text-xs [@media(orientation:landscape)_and_(max-height:520px)]:text-[10px]">
          TATAMI INTERVAL SYSTEM
        </span>
        <div className="mt-1 flex items-center justify-center gap-2.5 sm:gap-3.5 [@media(orientation:landscape)_and_(max-height:520px)]:mt-0.5 [@media(orientation:landscape)_and_(max-height:520px)]:gap-2">
          <DojoLogoMark
            variant={logoVariant}
            className="h-9 w-9 shrink-0 rounded-xl shadow-lg sm:h-11 sm:w-11 [@media(orientation:landscape)_and_(max-height:520px)]:h-7 [@media(orientation:landscape)_and_(max-height:520px)]:w-7 [@media(orientation:landscape)_and_(max-height:520px)]:rounded-lg"
          />
          <h1 className="whitespace-nowrap text-3xl font-extrabold tracking-[0.12em] text-white uppercase sm:text-5xl [@media(orientation:landscape)_and_(max-height:520px)]:text-2xl">
            DOJO TIMER
          </h1>
        </div>
      </header>

      {/* Center Discipline Cards with Logo -> Settings & Program Slider -> Avvia / Edit Pencil */}
      <div className="dojo-scroll relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto py-1">
        <section
          className="my-auto mx-auto grid w-full max-w-4xl grid-cols-1 gap-4 landscape:grid-cols-2 sm:grid-cols-2 sm:gap-6 [@media(orientation:landscape)_and_(max-height:520px)]:gap-3"
          aria-label="Scelta Disciplina"
        >
          {ORDERED_DISCIPLINES.map((key) => {
            const item = DISCIPLINES[key];
            const isJudo = key === 'JUDO';
            const accentHex = isJudo ? '#FFD600' : '#FF9100';
            const accentRgb = isJudo ? '255, 214, 0' : '255, 145, 0';

            return (
              <article
                key={item.id}
                className="flex flex-col justify-between gap-3.5 rounded-3xl border-2 bg-neutral-950/92 p-4 sm:gap-4 sm:p-6 [@media(orientation:landscape)_and_(max-height:520px)]:gap-2.5 [@media(orientation:landscape)_and_(max-height:520px)]:rounded-2xl [@media(orientation:landscape)_and_(max-height:520px)]:p-3"
                style={{
                  borderColor: `rgba(${accentRgb}, 0.55)`,
                  boxShadow: `0 0 36px rgba(${accentRgb}, 0.14)`,
                }}
              >
                {/* Logo + Title Button -> Opens Settings */}
                <button
                  type="button"
                  onClick={() => onSelectDiscipline(item.id)}
                  aria-label={`Apri impostazioni ${item.title}`}
                  className="group flex w-full flex-row items-center gap-4 rounded-2xl text-left transition-transform active:scale-[0.985] sm:flex-col sm:justify-center sm:gap-4 sm:text-center [@media(orientation:landscape)_and_(max-height:520px)]:flex-row [@media(orientation:landscape)_and_(max-height:520px)]:justify-start [@media(orientation:landscape)_and_(max-height:520px)]:gap-3 [@media(orientation:landscape)_and_(max-height:520px)]:text-left cursor-pointer"
                >
                  {item.logoShape === 'rounded-card' ? (
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white p-1.5 shadow-xl transition-transform group-hover:scale-105 sm:h-32 sm:w-32 sm:rounded-3xl sm:p-2.5 [@media(orientation:landscape)_and_(max-height:520px)]:h-14 [@media(orientation:landscape)_and_(max-height:520px)]:w-14 [@media(orientation:landscape)_and_(max-height:520px)]:rounded-xl [@media(orientation:landscape)_and_(max-height:520px)]:p-1">
                      <img
                        src={item.logoSrc}
                        alt={`Logo ${item.title} — ${item.clubSubtitle}`}
                        className="h-full w-full object-contain"
                      />
                    </div>
                  ) : (
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-full shadow-xl transition-transform group-hover:scale-105 sm:h-32 sm:w-32 [@media(orientation:landscape)_and_(max-height:520px)]:h-14 [@media(orientation:landscape)_and_(max-height:520px)]:w-14">
                      <img
                        src={item.logoSrc}
                        alt={`Logo ${item.title} — ${item.clubSubtitle}`}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  )}

                  <div className="flex min-w-0 flex-1 flex-col sm:flex-none sm:items-center [@media(orientation:landscape)_and_(max-height:520px)]:flex-1 [@media(orientation:landscape)_and_(max-height:520px)]:items-start">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="whitespace-nowrap text-2xl font-extrabold tracking-[0.14em] uppercase sm:text-3xl"
                        style={{ color: accentHex }}
                      >
                        {item.title}
                      </span>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 opacity-75 transition-transform group-hover:translate-x-0.5 sm:hidden"
                        style={{ color: accentHex }}
                      />
                    </div>
                    <span className="truncate mt-0.5 max-w-full text-xs font-semibold tracking-wider text-slate-300 sm:text-sm">
                      {item.clubSubtitle}
                    </span>
                    <span className="mt-1 hidden items-center gap-1 text-[11px] font-bold tracking-[0.1em] text-slate-400 uppercase group-hover:text-white sm:inline-flex">
                      <span>Tocca logo per settaggi</span>
                      <ChevronRight className="h-3.5 w-3.5" style={{ color: accentHex }} />
                    </span>
                  </div>
                </button>

                {/* Embedded Program Slider -> Quick AVVIA or Edit Pencil */}
                <DisciplineProgramPanel
                  discipline={key}
                  programs={programsByDiscipline[key]}
                  activeProgramId={activeIdByDiscipline[key]}
                  accentHex={accentHex}
                  onSelectProgram={onSelectLandingProgram}
                  onStartProgram={onStartProgram}
                  onEditProgram={onEditProgram}
                />
              </article>
            );
          })}
        </section>
      </div>

      {/* Bottom Secondary Utility Footer: Clean Exit App Action */}
      <footer className="relative z-10 flex shrink-0 flex-col items-center justify-center gap-1.5 pt-3 sm:pt-4 [@media(orientation:landscape)_and_(max-height:520px)]:pt-1.5">
        <button
          type="button"
          onClick={handleExitClick}
          aria-label="Chiudi ed esci dall'applicazione"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-white/15 bg-neutral-950/90 px-6 text-xs font-extrabold tracking-[0.14em] text-slate-300 uppercase transition-colors hover:border-red-400/50 hover:bg-red-500/10 hover:text-red-200 active:scale-95 [@media(orientation:landscape)_and_(max-height:520px)]:min-h-[36px] [@media(orientation:landscape)_and_(max-height:520px)]:px-5 [@media(orientation:landscape)_and_(max-height:520px)]:text-[11px] cursor-pointer"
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
