import { useRef, useState } from 'react';
import { Pencil, X } from 'lucide-react';
import { triggerButtonFeedback, triggerWheelHaptic } from '../../services/haptics';
import { soundEngine } from '../../services/soundEngine';
import type { DisciplineMode } from '../../types/timer';
import { classifyTouchGesture } from '../../utils/wheelMath';
import {
  getWorkoutSlideTerms,
  matchWorkoutSlideIndex,
  resolveSlideIndexFromFraction,
} from '../../utils/workoutPresets';

interface WorkoutNameSelectorProps {
  discipline: DisciplineMode;
  value: string;
  placeholder: string;
  accentHex: string;
  accentRgb: string;
  onChange: (nextName: string) => void;
  /** Nasconde l'input testuale quando usato sotto un campo input esterno (es. ProgramEditorForm) */
  slideOnly?: boolean;
}

/**
 * Selettore nome workout:
 * - Campo editabile dall'utente (nome personalizzato libero)
 * - Selettore a slide interattivo (tap o trascinamento orizzontale) con termini rapidi
 *   per la disciplina (Judo: Uchikomi, Randori, Nagekomi; BJJ: Sparring, Drilling, Rolling).
 */
export function WorkoutNameSelector({
  discipline,
  value,
  placeholder,
  accentHex,
  accentRgb,
  onChange,
  slideOnly = false,
}: WorkoutNameSelectorProps) {
  const terms = getWorkoutSlideTerms(discipline);
  const activeIndex = matchWorkoutSlideIndex(value, terms);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const isSlidingRef = useRef(false);
  const lastIndexRef = useRef<number>(activeIndex);
  const [isSliding, setIsSliding] = useState(false);

  const selectIndex = (idx: number, withWheelHaptic: boolean) => {
    const chosen = terms[idx];
    if (!chosen) return;
    lastIndexRef.current = idx;
    if (value.trim().toLowerCase() !== chosen.toLowerCase()) {
      if (withWheelHaptic) {
        triggerWheelHaptic(true);
      } else {
        triggerButtonFeedback('firm');
      }
      onChange(chosen);
    }
  };

  const resolveIndexFromClientX = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) {
      return 0;
    }
    const fraction = (clientX - rect.left) / rect.width;
    return resolveSlideIndexFromFraction(fraction, terms.length);
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    soundEngine.unlock();
    pointerIdRef.current = e.pointerId;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    isSlidingRef.current = false;
    lastIndexRef.current = activeIndex;
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    if (!isSlidingRef.current) {
      const axis = classifyTouchGesture(
        e.clientX - startXRef.current,
        e.clientY - startYRef.current,
        6,
      );
      if (axis === 'pending') {
        return;
      }
      if (axis === 'vertical') {
        pointerIdRef.current = null;
        return;
      }
      isSlidingRef.current = true;
      setIsSliding(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
    }
    const nextIdx = resolveIndexFromClientX(e.clientX);
    if (nextIdx !== lastIndexRef.current) {
      selectIndex(nextIdx, true);
    }
  };

  const finishSlide = (e: React.PointerEvent<HTMLDivElement>, allowTap: boolean) => {
    if (pointerIdRef.current !== e.pointerId) return;
    const wasSliding = isSlidingRef.current;
    pointerIdRef.current = null;
    isSlidingRef.current = false;
    setIsSliding(false);

    if (allowTap && !wasSliding) {
      const tappedIdx = resolveIndexFromClientX(e.clientX);
      selectIndex(tappedIdx, false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    soundEngine.unlock();
    const delta = e.key === 'ArrowRight' ? 1 : -1;
    const base = activeIndex >= 0 ? activeIndex : delta > 0 ? -1 : terms.length;
    const nextIdx = (base + delta + terms.length) % terms.length;
    selectIndex(nextIdx, true);
  };

  return (
    <div className="flex w-full flex-col gap-2">
      {!slideOnly && (
        <div className="flex items-center gap-2 rounded-2xl border border-white/15 bg-neutral-950/95 px-3.5 py-1 transition-colors focus-within:border-white/45">
          <Pencil className="h-3.5 w-3.5 shrink-0 opacity-75" style={{ color: accentHex }} />
          <input
            type="text"
            enterKeyHint="done"
            value={value}
            maxLength={80}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              }
            }}
            placeholder={placeholder}
            aria-label="Nome workout personalizzato"
            className="min-h-[40px] min-w-0 flex-1 bg-transparent text-base font-extrabold tracking-wide text-white placeholder:font-semibold placeholder:text-slate-400 outline-none"
          />
          {value.length > 0 && (
            <button
              type="button"
              onClick={() => onChange('')}
              aria-label="Cancella nome workout"
              className="-mr-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-white/10 hover:text-white active:scale-90 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* Selettore a slide (tap o trascina orizzontalmente) */}
      <div
        ref={trackRef}
        data-custom-haptic="true"
        role="radiogroup"
        aria-label={`Selettore rapido workout ${discipline}`}
        tabIndex={0}
        onPointerDown={handleTrackPointerDown}
        onPointerMove={handleTrackPointerMove}
        onPointerUp={(e) => finishSlide(e, true)}
        onPointerCancel={(e) => finishSlide(e, false)}
        onKeyDown={handleKeyDown}
        className="relative grid touch-pan-y select-none grid-cols-3 rounded-full border border-white/15 bg-neutral-950 p-1 outline-none focus-visible:border-white/50 cursor-ew-resize"
      >
        {/* Sliding highlighted pill thumb */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-1 bottom-1 left-1 rounded-full transition-all duration-200 ease-out ${
            activeIndex >= 0 ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            width: `calc((100% - 0.5rem) / ${terms.length})`,
            transform: `translateX(${Math.max(0, activeIndex) * 100}%)`,
            backgroundColor: accentHex,
            boxShadow: isSliding
              ? `0 0 22px rgba(${accentRgb}, 0.55)`
              : `0 0 14px rgba(${accentRgb}, 0.3)`,
          }}
        />

        {terms.map((term, idx) => {
          const isSelected = idx === activeIndex;
          return (
            <span
              key={term}
              role="radio"
              aria-checked={isSelected}
              className={`relative z-10 flex min-h-[34px] items-center justify-center whitespace-nowrap rounded-full px-2 text-xs font-extrabold tracking-[0.08em] uppercase transition-colors sm:min-h-[38px] sm:text-xs ${
                isSelected ? 'text-black' : 'text-slate-300 hover:text-white'
              }`}
            >
              {term}
            </span>
          );
        })}
      </div>
    </div>
  );
}
