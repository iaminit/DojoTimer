import type { RefObject } from 'react';
import { ListRestart, Pause, Play } from 'lucide-react';
import type { TimerPhase, VuMeterMode } from '../../types/timer';
import { LedSpectrumMeter } from '../LedSpectrumMeter';
import { RoundSegmentsBar } from '../RoundSegmentsBar';

export interface TimerFooterControlsProps {
  variant: 'pro' | 'classic';
  restartBtnRef?: RefObject<HTMLButtonElement | null>;
  isScreenLocked: boolean;
  isPaused: boolean;
  isFinished: boolean;
  vuMeterMode: VuMeterMode;
  accentHex: string;
  accentRgb: string;
  proFooterTopHex?: string;
  proFooterControlBg?: string;
  currentRound: number;
  totalRounds: number;
  phase: TimerPhase;
  onOpenRoundMenu: () => void;
  onPrimaryAction: () => void;
}

export function TimerFooterControls({
  variant,
  restartBtnRef,
  isScreenLocked,
  isPaused,
  isFinished,
  vuMeterMode,
  accentHex,
  accentRgb,
  proFooterTopHex,
  proFooterControlBg,
  currentRound,
  totalRounds,
  phase,
  onOpenRoundMenu,
  onPrimaryAction,
}: TimerFooterControlsProps) {
  const isPro = variant === 'pro';
  // In pausa il Play centrale grande è l'unica azione "Riprendi timer": nascondiamo il pulsante nel footer
  // mantenendo lo spazio (`invisible`) per non spostare il layout né duplicare aria-label.
  const hideRightControl = isPaused && !isFinished;

  const leftButtonClass = isPro
    ? 'flex h-[56px] w-[56px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-full border-0 text-white shadow-[0_6px_18px_rgba(0,0,0,0.25)] transition-all hover:brightness-125 active:scale-95 disabled:pointer-events-none disabled:opacity-25 sm:h-[66px] sm:w-[66px] landscape:h-[48px] landscape:w-[48px] land-short:h-[44px] land-short:w-[44px] cursor-pointer'
    : 'flex h-16 w-16 shrink-0 flex-col items-center justify-center gap-0.5 rounded-full border border-white/20 bg-neutral-900/90 text-white shadow-xl transition-all hover:border-white/50 hover:bg-neutral-800 active:scale-95 disabled:pointer-events-none disabled:opacity-25 sm:h-20 sm:w-20 land-short:h-14 land-short:w-14 cursor-pointer';

  const rightButtonBaseClass = isPro
    ? 'flex h-[56px] w-[56px] shrink-0 items-center justify-center rounded-full border-0 text-white shadow-[0_6px_18px_rgba(0,0,0,0.25)] transition-all hover:brightness-125 active:scale-95 disabled:pointer-events-none disabled:opacity-25 sm:h-[66px] sm:w-[66px] landscape:h-[48px] landscape:w-[48px] land-short:h-[44px] land-short:w-[44px] cursor-pointer'
    : 'flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-white/20 bg-neutral-900/90 text-white shadow-xl transition-all hover:border-white/50 hover:bg-neutral-800 active:scale-95 disabled:pointer-events-none disabled:opacity-25 sm:h-20 sm:w-20 land-short:h-14 land-short:w-14 cursor-pointer';

  const proButtonStyle = isPro && proFooterControlBg ? { backgroundColor: proFooterControlBg } : undefined;

  const leftIconClass = isPro
    ? 'h-5 w-5 sm:h-6 sm:w-6 landscape:h-5 landscape:w-5'
    : 'h-6 w-6 sm:h-7 sm:w-7 land-short:h-6 land-short:w-6';

  const rightIconClass = isPro
    ? 'h-[25px] w-[25px] sm:h-[28px] sm:w-[28px] landscape:h-6 landscape:w-6'
    : 'h-7 w-7 sm:h-8 sm:w-8 land-short:h-6 land-short:w-6';

  return (
    <footer
      className={
        isPro
          ? 'relative z-30 flex h-[calc(88px+env(safe-area-inset-bottom,0px))] w-full shrink-0 items-center justify-between gap-2.5 pt-0 pr-[max(14px,env(safe-area-inset-right,0px))] pb-[env(safe-area-inset-bottom,0px)] pl-[max(14px,env(safe-area-inset-left,0px))] sm:h-[calc(104px+env(safe-area-inset-bottom,0px))] sm:gap-3 sm:pr-[max(19px,env(safe-area-inset-right,0px))] sm:pl-[max(19px,env(safe-area-inset-left,0px))] landscape:h-[calc(68px+env(safe-area-inset-bottom,0px))] land-short:h-[calc(58px+env(safe-area-inset-bottom,0px))]'
          : 'relative z-30 flex w-full max-w-xl landscape:max-w-none landscape:px-0 shrink-0 items-center justify-between gap-4 px-3 sm:px-6'
      }
      style={
        isPro
          ? {
              background: `linear-gradient(to bottom, ${proFooterTopHex ?? accentHex}, ${accentHex} 45%)`,
              borderTop: '2px solid rgba(255, 255, 255, 0.55)',
              boxShadow: `0 -18px 44px rgba(${accentRgb}, 0.3)`,
            }
          : undefined
      }
    >
      <button
        ref={restartBtnRef}
        type="button"
        disabled={isScreenLocked}
        onClick={onOpenRoundMenu}
        aria-label="Controllo Round e riavvio"
        title="Controllo Round: riavvia, precedente, successivo"
        className={leftButtonClass}
        style={proButtonStyle}
      >
        <ListRestart className={leftIconClass} aria-hidden="true" />
        <span className="text-[11px] font-bold leading-none tracking-[0.02em] text-white/95 land-short:hidden">
          Round
        </span>
      </button>

      <div
        className={
          isPro
            ? 'flex min-w-0 flex-1 flex-col items-center justify-center gap-1.5'
            : 'flex min-w-0 flex-1 items-center justify-center'
        }
      >
        <LedSpectrumMeter
          mode={vuMeterMode}
          compact={isPro}
          disabled={isScreenLocked}
          accentHex={accentHex}
          accentRgb={accentRgb}
        />
        {isPro && (
          <RoundSegmentsBar
            currentRound={currentRound}
            totalRounds={totalRounds}
            phase={phase}
            controlBg={proFooterControlBg ?? '#111111'}
          />
        )}
      </div>

      <button
        type="button"
        disabled={isScreenLocked || hideRightControl}
        aria-hidden={hideRightControl ? true : undefined}
        tabIndex={hideRightControl ? -1 : undefined}
        onClick={onPrimaryAction}
        aria-label={
          hideRightControl
            ? undefined
            : isFinished
              ? 'Riavvia sessione'
              : 'Metti in pausa'
        }
        title={
          hideRightControl
            ? undefined
            : isFinished
              ? 'Riavvia sessione (Spazio)'
              : 'Pausa (Spazio)'
        }
        className={`${rightButtonBaseClass} ${hideRightControl ? 'invisible pointer-events-none' : ''}`}
        style={proButtonStyle}
      >
        {!isPaused && !isFinished ? (
          <Pause className={rightIconClass} />
        ) : (
          <Play className={`${rightIconClass} translate-x-0.5`} />
        )}
      </button>
    </footer>
  );
}
