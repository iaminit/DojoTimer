import type { ImportProgramsResult } from '../services/storage';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookmarkPlus, Check, Menu } from 'lucide-react';
import { DISCIPLINES } from '../config/disciplines';
import { INFINITE_REPEAT_COUNT } from '../engine/timerMachine';
import { useCurrentClock } from '../hooks/useCurrentClock';
import { PROGRAM_LIMITS, sanitizeTextInput } from '../services/storage';
import { RoundDurationWheelModal } from './RoundDurationWheelModal';
import { SavedProgramsView } from './setup/SavedProgramsView';
import { SetupOptionsModal } from './setup/SetupOptionsModal';
import { RoundStepperButton, ScrubbableValueControl } from './setup/SetupValueControls';
import { WorkoutNameSelector } from './setup/WorkoutNameSelector';
import type {
  AudioMode,
  DisciplineMode,
  LogoVariant,
  QuickSetupConfig,
  TimerLayoutMode,
  VoiceProfile,
  VuMeterMode,
  WorkoutProgram,
} from '../types/timer';
import { calculateTotalDurationSeconds, formatMMSS } from '../utils/formatTime';
import type { VisualThemeTokens } from '../utils/themePalette';
import { isHotspotDuration, type WheelKind } from '../utils/wheelMath';
import {
  getDefaultWorkoutName,
  upsertSavedProgramFromSetup,
} from '../utils/workoutPresets';

const REST_ACCENT_HEX = '#00E5FF';
const REST_ACCENT_RGB = '0, 229, 255';

interface SetupScreenProps {
  discipline: DisciplineMode;
  setupConfig: QuickSetupConfig;
  onChangeSetupConfig: (next: QuickSetupConfig) => void;
  audioMode: AudioMode;
  onChangeAudioMode: (mode: AudioMode) => void;
  voiceProfile: VoiceProfile;
  onChangeVoiceProfile: (profile: VoiceProfile) => void;
  timerLayout: TimerLayoutMode;
  onChangeTimerLayout: (layout: TimerLayoutMode) => void;
  logoVariant: LogoVariant;
  onChangeLogoVariant: (variant: LogoVariant) => void;
  eventHapticsEnabled: boolean;
  onChangeEventHapticsEnabled: (enabled: boolean) => void;
  autoHighBrightnessEnabled: boolean;
  onChangeAutoHighBrightnessEnabled: (enabled: boolean) => void;
  volumeKeyTogglePauseEnabled: boolean;
  onChangeVolumeKeyTogglePauseEnabled: (enabled: boolean) => void;
  vuMeterMode: VuMeterMode;
  onChangeVuMeterMode: (mode: VuMeterMode) => void;
  programs: WorkoutProgram[];
  activeProgramId: string;
  initialEditProgram?: WorkoutProgram | null;
  onClearInitialEditProgram?: () => void;
  theme: VisualThemeTokens;
  onBackToLanding: () => void;
  onOpenColorSettings: () => void;
  onStartQuickPreset: (minutes: number) => void;
  onStartProgram: (program: WorkoutProgram) => void;
  onLoadProgram: (program: WorkoutProgram) => void;
  onImportPrograms: (jsonText: string) => ImportProgramsResult;
  onSavePrograms: (next: WorkoutProgram[], selectProgramId?: string) => void;
  onRestoreDefaults: () => number | void;
}

type SetupView = 'SETTINGS' | 'PROGRAMS';

export function SetupScreen({
  discipline,
  setupConfig,
  onChangeSetupConfig,
  audioMode,
  onChangeAudioMode,
  voiceProfile,
  onChangeVoiceProfile,
  timerLayout,
  onChangeTimerLayout,
  logoVariant,
  onChangeLogoVariant,
  eventHapticsEnabled,
  onChangeEventHapticsEnabled,
  autoHighBrightnessEnabled,
  onChangeAutoHighBrightnessEnabled,
  volumeKeyTogglePauseEnabled,
  onChangeVolumeKeyTogglePauseEnabled,
  vuMeterMode,
  onChangeVuMeterMode,
  programs,
  activeProgramId,
  initialEditProgram = null,
  onClearInitialEditProgram,
  theme,
  onBackToLanding,
  onOpenColorSettings,
  onStartQuickPreset,
  onStartProgram,
  onLoadProgram,
  onSavePrograms,
  onImportPrograms,
  onRestoreDefaults,
}: SetupScreenProps) {
  const currentTime = useCurrentClock();
  const [view, setView] = useState<SetupView>(() => (initialEditProgram ? 'PROGRAMS' : 'SETTINGS'));
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [wheelMode, setWheelMode] = useState<WheelKind | null>(null);
  const [quickSaveFeedback, setQuickSaveFeedback] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);
  const quickSaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (initialEditProgram) {
      setView('PROGRAMS');
    }
  }, [initialEditProgram]);

  useEffect(() => {
    setQuickSaveFeedback(null);
  }, [discipline, view]);

  useEffect(() => {
    return () => {
      if (quickSaveTimerRef.current !== null) {
        window.clearTimeout(quickSaveTimerRef.current);
      }
    };
  }, []);

  const activeCfg = DISCIPLINES[discipline];
  const judoCount = programs.filter((p) => p.discipline === 'JUDO').length;
  const bjjCount = programs.filter((p) => p.discipline === 'BJJ').length;

  const repeatSuffix =
    setupConfig.repeatCount === 0
      ? ' • ∞'
      : setupConfig.repeatCount > 1
        ? ` (${setupConfig.repeatCount}×)`
        : '';
  const fallbackProgramName = `${discipline} ${setupConfig.rounds}×${formatMMSS(setupConfig.workSeconds)}${repeatSuffix}`;
  const activeWorkoutNameInput = setupConfig.workoutName ?? '';
  const effectiveProgramName =
    sanitizeTextInput(activeWorkoutNameInput, 80) || getDefaultWorkoutName(discipline);

  const handleStartConfiguredTimer = () => {
    const now = Date.now();
    const adhocProgram: WorkoutProgram = {
      id: `custom-${now}`,
      name: effectiveProgramName,
      discipline,
      rounds: setupConfig.rounds,
      workSeconds: setupConfig.workSeconds,
      restSeconds: setupConfig.restSeconds,
      prepSeconds: setupConfig.prepSeconds,
      warningSeconds: setupConfig.warningSeconds,
      repeatCount: setupConfig.repeatCount,
      createdAt: now,
      updatedAt: now,
    };
    onStartProgram(adhocProgram);
  };

  const handleSaveCurrentAsProgram = (customName?: string): string | null => {
    const result = upsertSavedProgramFromSetup(programs, {
      discipline,
      config: setupConfig,
      customName,
      fallbackName: fallbackProgramName,
    });
    if (!result) {
      return null;
    }
    onSavePrograms(result.nextPrograms, result.savedProgram.id);
    if (setupConfig.workoutName !== result.savedProgram.name) {
      onChangeSetupConfig({ ...setupConfig, workoutName: result.savedProgram.name });
    }
    return result.savedProgram.name;
  };

  const handleDirectSaveClick = () => {
    const result = upsertSavedProgramFromSetup(programs, {
      discipline,
      config: setupConfig,
      fallbackName: fallbackProgramName,
    });
    if (quickSaveTimerRef.current !== null) {
      window.clearTimeout(quickSaveTimerRef.current);
    }
    if (!result) {
      setQuickSaveFeedback({
        type: 'error',
        text: 'Limite massimo raggiunto (200 programmi).',
      });
    } else {
      onSavePrograms(result.nextPrograms, result.savedProgram.id);
      if (setupConfig.workoutName !== result.savedProgram.name) {
        onChangeSetupConfig({ ...setupConfig, workoutName: result.savedProgram.name });
      }
      setQuickSaveFeedback({
        type: 'ok',
        text:
          result.action === 'updated'
            ? `Aggiornato "${result.savedProgram.name}"`
            : `Salvato "${result.savedProgram.name}" nella Home`,
      });
    }
    quickSaveTimerRef.current = window.setTimeout(() => {
      quickSaveTimerRef.current = null;
      setQuickSaveFeedback(null);
    }, 2400);
  };

  const handleLoadProgramIntoSetup = (prog: WorkoutProgram) => {
    onLoadProgram(prog);
    setView('SETTINGS');
  };

  const warningSubtitle =
    setupConfig.warningSeconds > 0 && setupConfig.warningSeconds >= setupConfig.workSeconds
      ? 'Preavviso (> round)'
      : 'Preavviso';

  const isInfiniteRepeat = setupConfig.repeatCount === INFINITE_REPEAT_COUNT;
  const totalSessionSeconds = calculateTotalDurationSeconds({
    rounds: setupConfig.rounds,
    workSeconds: setupConfig.workSeconds,
    restSeconds: setupConfig.restSeconds,
    prepSeconds: setupConfig.prepSeconds,
    repeatCount: setupConfig.repeatCount,
  });
  const sessionFormulaText = [
    `${setupConfig.rounds} round × ${formatMMSS(setupConfig.workSeconds)}`,
    setupConfig.restSeconds > 0 ? `rec. ${formatMMSS(setupConfig.restSeconds)}` : null,
    isInfiniteRepeat ? '∞' : setupConfig.repeatCount > 1 ? `${setupConfig.repeatCount} serie` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const workStepDown = setupConfig.workSeconds <= 15 ? 5 : 15;
  const workStepUp = setupConfig.workSeconds < 15 ? 5 : 15;
  const restStepDown = setupConfig.restSeconds <= 60 ? 5 : 15;
  const restStepUp = setupConfig.restSeconds < 60 ? 5 : 15;

  return (
    <main className="relative flex h-[100dvh] w-screen flex-col overflow-hidden bg-black text-white">
      {/* Slim Top Header Bar */}
      <header className="relative z-20 shrink-0 border-b border-white/12 bg-black pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] pb-2.5 pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] sm:px-6 [@media(orientation:landscape)_and_(max-height:520px)]:pt-[calc(env(safe-area-inset-top,0px)+0.35rem)] [@media(orientation:landscape)_and_(max-height:520px)]:pb-1.5">
        <div className="mx-auto grid max-w-2xl grid-cols-[1fr_auto_1fr] items-center gap-2">
          {/* Left: Live Clock + Discipline Pill */}
          <div className="flex items-center gap-2 justify-self-start">
            <span
              className="font-timer tabular-digits hidden whitespace-nowrap text-sm font-bold tracking-wider text-white/90 xs:inline sm:inline"
              aria-label={`Ora attuale ${currentTime}`}
            >
              {currentTime}
            </span>
            <button
              type="button"
              onClick={
                view === 'PROGRAMS'
                  ? () => {
                      onClearInitialEditProgram?.();
                      setView('SETTINGS');
                    }
                  : onBackToLanding
              }
              className="flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-full border border-white/25 bg-neutral-950 px-2.5 py-1 text-xs font-extrabold tracking-wider text-white uppercase transition-colors hover:border-white/50 hover:bg-neutral-900 cursor-pointer"
              title={
                view === 'PROGRAMS'
                  ? 'Torna ai Settaggi'
                  : 'Torna alla scelta logo Judo / BJJ'
              }
            >
              <ArrowLeft className="h-3.5 w-3.5 text-slate-300" />
              {activeCfg.logoShape === 'rounded-card' ? (
                <span className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded bg-white p-0.5">
                  <img
                    src={activeCfg.logoSrc}
                    alt={activeCfg.title}
                    className="h-full w-full object-contain"
                  />
                </span>
              ) : (
                <span className="h-5 w-5 shrink-0 overflow-hidden rounded-full">
                  <img
                    src={activeCfg.logoSrc}
                    alt={activeCfg.title}
                    className="h-full w-full object-cover"
                  />
                </span>
              )}
              <span>{discipline}</span>
            </button>
          </div>

          {/* Center: Condensed Bold Italic Brand Title */}
          <div className="justify-self-center whitespace-nowrap text-center leading-none">
            <span className="whitespace-nowrap text-lg font-extrabold italic tracking-tight uppercase sm:text-2xl">
              <span className="text-white">DOJO</span>
              <span style={{ color: theme.hex }}>TIMER</span>
            </span>
          </div>

          {/* Right: Live Clock (mobile-only fallback) + Hamburger Menu Button */}
          <div className="flex items-center gap-2 justify-self-end">
            <span className="font-timer tabular-digits whitespace-nowrap text-xs font-bold tracking-wider text-white/85 sm:hidden">
              {currentTime}
            </span>
            <button
              type="button"
              onClick={() => setIsMenuOpen(true)}
              aria-label="Apri menu opzioni"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-neutral-950 text-white transition-colors hover:border-white/50 hover:bg-neutral-900 cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* VIEW 1: SINGLE-PAGE 6-ROW SETTINGS SCREEN (scrollable in compact viewports) */}
      {view === 'SETTINGS' ? (
        <section className="flex min-h-0 flex-1 flex-col" aria-label="Settaggi Timer">
          <div className="dojo-scroll min-h-0 flex-1 overflow-y-auto pt-1 pb-2 pl-[max(1.25rem,env(safe-area-inset-left,0px))] pr-[max(1.25rem,env(safe-area-inset-right,0px))] sm:px-6">
            <div className="mx-auto flex min-h-full w-full max-w-xl flex-col justify-evenly divide-y divide-white/12 [@media(orientation:landscape)_and_(max-height:520px)]:grid [@media(orientation:landscape)_and_(max-height:520px)]:min-h-0 [@media(orientation:landscape)_and_(max-height:520px)]:max-w-4xl [@media(orientation:landscape)_and_(max-height:520px)]:grid-cols-2 [@media(orientation:landscape)_and_(max-height:520px)]:gap-x-6 [@media(orientation:landscape)_and_(max-height:520px)]:divide-y-0">
              {/* Row 0: Nome Workout + Selettore a slide (Judo: Uchikomi / Randori / Nagekomi) */}
              <div className="py-2 sm:py-2.5 [@media(orientation:landscape)_and_(max-height:520px)]:col-span-2 [@media(orientation:landscape)_and_(max-height:520px)]:border-b [@media(orientation:landscape)_and_(max-height:520px)]:border-white/12 [@media(orientation:landscape)_and_(max-height:520px)]:py-2">
                <WorkoutNameSelector
                  discipline={discipline}
                  value={activeWorkoutNameInput}
                  placeholder={fallbackProgramName}
                  accentHex={theme.hex}
                  accentRgb={theme.rgb}
                  onChange={(workoutName) =>
                    onChangeSetupConfig({ ...setupConfig, workoutName })
                  }
                />
              </div>

              {/* Row 1: Durata del Round */}
              <div className="flex items-center justify-between gap-4 py-1.5 sm:py-2.5 [@media(orientation:landscape)_and_(max-height:520px)]:border-b [@media(orientation:landscape)_and_(max-height:520px)]:border-white/12 [@media(orientation:landscape)_and_(max-height:520px)]:py-2">
              <ScrubbableValueControl
                value={setupConfig.workSeconds}
                displayValue={formatMMSS(setupConfig.workSeconds)}
                label="Durata del Round"
                min={PROGRAM_LIMITS.workSeconds.min}
                max={PROGRAM_LIMITS.workSeconds.max}
                step={(v, dir) => (dir > 0 ? (v < 15 ? 5 : 15) : v <= 15 ? 5 : 15)}
                pxPerStep={12}
                accentHex={theme.hex}
                accentRgb={theme.rgb}
                wheelIconAccentHex={theme.hex}
                wheelIconAccentRgb={theme.rgb}
                onOpenWheel={() => setWheelMode('WORK')}
                isHotspotValue={(v) => isHotspotDuration(v, 'WORK')}
                onChange={(workSeconds) => onChangeSetupConfig({ ...setupConfig, workSeconds })}
              />
              <div className="flex items-center gap-3 sm:gap-4">
                <RoundStepperButton
                  kind="minus"
                  label="Diminuisci Durata del Round"
                  disabled={setupConfig.workSeconds <= PROGRAM_LIMITS.workSeconds.min}
                  onStep={() =>
                    onChangeSetupConfig({
                      ...setupConfig,
                      workSeconds: Math.max(
                        PROGRAM_LIMITS.workSeconds.min,
                        setupConfig.workSeconds - workStepDown,
                      ),
                    })
                  }
                />
                <RoundStepperButton
                  kind="plus"
                  label="Aumenta Durata del Round"
                  disabled={setupConfig.workSeconds >= PROGRAM_LIMITS.workSeconds.max}
                  onStep={() =>
                    onChangeSetupConfig({
                      ...setupConfig,
                      workSeconds: Math.min(
                        PROGRAM_LIMITS.workSeconds.max,
                        setupConfig.workSeconds + workStepUp,
                      ),
                    })
                  }
                />
              </div>
            </div>

              {/* Row 2: Tempo di Riposo */}
              <div className="flex items-center justify-between gap-4 py-1.5 sm:py-2.5 [@media(orientation:landscape)_and_(max-height:520px)]:border-b [@media(orientation:landscape)_and_(max-height:520px)]:border-white/12 [@media(orientation:landscape)_and_(max-height:520px)]:py-2">
              <ScrubbableValueControl
                value={setupConfig.restSeconds}
                displayValue={formatMMSS(setupConfig.restSeconds)}
                label="Tempo di Riposo"
                min={PROGRAM_LIMITS.restSeconds.min}
                max={PROGRAM_LIMITS.restSeconds.max}
                step={(v, dir) => (dir > 0 ? (v < 60 ? 5 : 15) : v <= 60 ? 5 : 15)}
                pxPerStep={12}
                labelColor="#7DEEFF"
                accentHex={REST_ACCENT_HEX}
                accentRgb={REST_ACCENT_RGB}
                wheelIconAccentHex={REST_ACCENT_HEX}
                wheelIconAccentRgb={REST_ACCENT_RGB}
                onOpenWheel={() => setWheelMode('REST')}
                isHotspotValue={(v) => isHotspotDuration(v, 'REST')}
                onChange={(restSeconds) => onChangeSetupConfig({ ...setupConfig, restSeconds })}
              />
              <div className="flex items-center gap-3 sm:gap-4">
                <RoundStepperButton
                  kind="minus"
                  label="Diminuisci Tempo di Riposo"
                  disabled={setupConfig.restSeconds <= PROGRAM_LIMITS.restSeconds.min}
                  accentBorderColor="rgba(0, 229, 255, 0.34)"
                  onStep={() =>
                    onChangeSetupConfig({
                      ...setupConfig,
                      restSeconds: Math.max(
                        PROGRAM_LIMITS.restSeconds.min,
                        setupConfig.restSeconds - restStepDown,
                      ),
                    })
                  }
                />
                <RoundStepperButton
                  kind="plus"
                  label="Aumenta Tempo di Riposo"
                  disabled={setupConfig.restSeconds >= PROGRAM_LIMITS.restSeconds.max}
                  accentBorderColor="rgba(0, 229, 255, 0.34)"
                  onStep={() =>
                    onChangeSetupConfig({
                      ...setupConfig,
                      restSeconds: Math.min(
                        PROGRAM_LIMITS.restSeconds.max,
                        setupConfig.restSeconds + restStepUp,
                      ),
                    })
                  }
                />
              </div>
            </div>

              {/* Row 3 & 4 Compact 2-Column Row: Round + Ripetizioni (zero-scroll su mobile) */}
              <div className="grid grid-cols-2 gap-2.5 pt-2 pb-1 short:gap-2 short:pt-1.5 sm:gap-3 sm:pt-2.5 sm:pb-1.5 [@media(orientation:landscape)_and_(max-height:520px)]:py-2">
                <CompactStepperCard
                  label="Round"
                  value={String(setupConfig.rounds)}
                  decLabel="Diminuisci Round"
                  incLabel="Aumenta Round"
                  decDisabled={setupConfig.rounds <= 1}
                  incDisabled={setupConfig.rounds >= 99}
                  onDec={() =>
                    onChangeSetupConfig({ ...setupConfig, rounds: Math.max(1, setupConfig.rounds - 1) })
                  }
                  onInc={() =>
                    onChangeSetupConfig({ ...setupConfig, rounds: Math.min(99, setupConfig.rounds + 1) })
                  }
                />
                <CompactStepperCard
                  label={setupConfig.repeatCount === 0 ? 'Ripetizioni (∞)' : 'Ripetizioni'}
                  value={setupConfig.repeatCount === 0 ? '∞' : `${setupConfig.repeatCount}×`}
                  valueColor={setupConfig.repeatCount !== 1 ? theme.hex : '#FFFFFF'}
                  decLabel={
                    setupConfig.repeatCount === 1
                      ? 'Imposta ripetizione infinita'
                      : 'Diminuisci Ripetizioni programma'
                  }
                  incLabel="Aumenta Ripetizioni programma"
                  decDisabled={setupConfig.repeatCount <= PROGRAM_LIMITS.repeatCount.min}
                  incDisabled={setupConfig.repeatCount >= PROGRAM_LIMITS.repeatCount.max}
                  onDec={() =>
                    onChangeSetupConfig({
                      ...setupConfig,
                      repeatCount: Math.max(PROGRAM_LIMITS.repeatCount.min, setupConfig.repeatCount - 1),
                    })
                  }
                  onInc={() =>
                    onChangeSetupConfig({
                      ...setupConfig,
                      repeatCount: Math.min(PROGRAM_LIMITS.repeatCount.max, setupConfig.repeatCount + 1),
                    })
                  }
                />
              </div>

              {/* Row 5 Compact 2-Column Row: Preparazione + Preavviso */}
              <div className="grid grid-cols-2 gap-2.5 pt-1 pb-2 short:gap-2 short:pb-1.5 sm:gap-3 sm:pt-1.5 sm:pb-2.5 [@media(orientation:landscape)_and_(max-height:520px)]:py-2">
                <CompactStepperCard
                  label="Preparazione"
                  value={setupConfig.prepSeconds === 0 ? 'OFF' : formatCompactSeconds(setupConfig.prepSeconds)}
                  valueColor={setupConfig.prepSeconds === 0 ? '#64748B' : '#FFFFFF'}
                  decLabel="Diminuisci Tempo di preparazione"
                  incLabel="Aumenta Tempo di preparazione"
                  decDisabled={setupConfig.prepSeconds <= PROGRAM_LIMITS.prepSeconds.min}
                  incDisabled={setupConfig.prepSeconds >= PROGRAM_LIMITS.prepSeconds.max}
                  onDec={() =>
                    onChangeSetupConfig({
                      ...setupConfig,
                      prepSeconds: Math.max(PROGRAM_LIMITS.prepSeconds.min, setupConfig.prepSeconds - 5),
                    })
                  }
                  onInc={() =>
                    onChangeSetupConfig({
                      ...setupConfig,
                      prepSeconds: Math.min(PROGRAM_LIMITS.prepSeconds.max, setupConfig.prepSeconds + 5),
                    })
                  }
                />
                <CompactStepperCard
                  label={warningSubtitle}
                  value={setupConfig.warningSeconds === 0 ? 'OFF' : formatCompactSeconds(setupConfig.warningSeconds)}
                  valueColor={setupConfig.warningSeconds === 0 ? '#64748B' : '#FFFFFF'}
                  decLabel="Diminuisci Preavviso al termine"
                  incLabel="Aumenta Preavviso al termine"
                  decDisabled={setupConfig.warningSeconds <= PROGRAM_LIMITS.warningSeconds.min}
                  incDisabled={setupConfig.warningSeconds >= PROGRAM_LIMITS.warningSeconds.max}
                  onDec={() =>
                    onChangeSetupConfig({
                      ...setupConfig,
                      warningSeconds: Math.max(
                        PROGRAM_LIMITS.warningSeconds.min,
                        setupConfig.warningSeconds - 5,
                      ),
                    })
                  }
                  onInc={() =>
                    onChangeSetupConfig({
                      ...setupConfig,
                      warningSeconds: Math.min(
                        PROGRAM_LIMITS.warningSeconds.max,
                        setupConfig.warningSeconds + 5,
                      ),
                    })
                  }
                />
              </div>
          </div>
          </div>

          {/* Bottom Action Bar: Live Session Total Summary + Direct SALVA + Full-Pill INIZIA */}
          <div className="shrink-0 border-t border-white/10 bg-black/95 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] pl-[max(1.25rem,env(safe-area-inset-left,0px))] pr-[max(1.25rem,env(safe-area-inset-right,0px))] sm:px-6 [@media(orientation:landscape)_and_(max-height:520px)]:pt-1.5 [@media(orientation:landscape)_and_(max-height:520px)]:pb-[calc(env(safe-area-inset-bottom,0px)+0.5rem)]">
            {quickSaveFeedback ? (
              <div
                role="status"
                aria-live="polite"
                className={`mx-auto mb-2 max-w-xl truncate rounded-xl border px-3 py-1.5 text-center text-xs font-bold [@media(orientation:landscape)_and_(max-height:520px)]:max-w-4xl ${
                  quickSaveFeedback.type === 'ok'
                    ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
                    : 'border-red-400/50 bg-red-500/15 text-red-200'
                }`}
              >
                {quickSaveFeedback.text}
              </div>
            ) : (
              <div
                className="mx-auto mb-2 flex w-full max-w-xl items-center justify-between gap-2 px-1 text-[11px] font-bold sm:text-xs [@media(orientation:landscape)_and_(max-height:520px)]:mb-1.5 [@media(orientation:landscape)_and_(max-height:520px)]:max-w-4xl"
                aria-live="polite"
              >
                <span className="tabular-digits truncate text-slate-400">
                  {sessionFormulaText}
                </span>
                <span className="tabular-digits shrink-0 whitespace-nowrap tracking-[0.06em] uppercase">
                  <span className="mr-1.5 text-slate-400">
                    {isInfiniteRepeat ? 'CICLO' : 'TOTALE'}
                  </span>
                  <strong style={{ color: theme.hex }}>
                    {formatMMSS(totalSessionSeconds)}
                  </strong>
                </span>
              </div>
            )}

            <div className="mx-auto flex w-full max-w-xl items-center gap-2.5 sm:gap-3 [@media(orientation:landscape)_and_(max-height:520px)]:max-w-4xl">
              <button
                type="button"
                onClick={handleDirectSaveClick}
                aria-label={`Salva workout ${effectiveProgramName}`}
                title="Salva workout nei programmi"
                className={`flex min-h-[58px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border-2 px-5 text-xs font-extrabold tracking-[0.14em] uppercase transition-all active:scale-[0.98] sm:min-h-[64px] sm:px-6 sm:text-sm [@media(orientation:landscape)_and_(max-height:520px)]:min-h-[46px] [@media(orientation:landscape)_and_(max-height:520px)]:px-4 cursor-pointer ${
                  quickSaveFeedback?.type === 'ok'
                    ? 'border-emerald-400/75 bg-emerald-500/15 text-emerald-200'
                    : 'border-white/25 bg-neutral-950 text-white hover:border-white/55 hover:bg-neutral-900'
                }`}
              >
                {quickSaveFeedback?.type === 'ok' ? (
                  <>
                    <Check className="h-4 w-4 shrink-0 text-emerald-300" />
                    <span>SALVATO</span>
                  </>
                ) : (
                  <>
                    <BookmarkPlus
                      className="h-4 w-4 shrink-0"
                      style={{ color: theme.hex }}
                    />
                    <span>SALVA</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleStartConfiguredTimer}
                className="flex min-h-[58px] flex-1 items-center justify-center rounded-full border-2 bg-black text-lg font-extrabold tracking-[0.18em] text-white uppercase transition-all hover:bg-white/5 active:scale-[0.98] sm:min-h-[64px] [@media(orientation:landscape)_and_(max-height:520px)]:min-h-[46px] [@media(orientation:landscape)_and_(max-height:520px)]:text-base cursor-pointer"
                style={{
                  borderColor: theme.hex,
                  boxShadow: `0 0 22px rgba(${theme.rgb}, 0.25)`,
                }}
              >
                INIZIA
              </button>
            </div>
          </div>
        </section>
      ) : (
        /* VIEW 2: SAVED PROGRAMS MANAGER (JUDO | BJJ) */
        <SavedProgramsView
          discipline={discipline}
          programs={programs}
          activeProgramId={activeProgramId}
          initialEditingProgram={initialEditProgram}
          onClearInitialEditingProgram={onClearInitialEditProgram}
          theme={theme}
          onBackToSettings={() => {
            onClearInitialEditProgram?.();
            setView('SETTINGS');
          }}
          onStartProgram={onStartProgram}
          onLoadProgram={handleLoadProgramIntoSetup}
          onSavePrograms={onSavePrograms}
          onImportPrograms={onImportPrograms}
          onRestoreDefaults={onRestoreDefaults}
        />
      )}

      {/* FULL-SCREEN OPTIONS & PRESETS VIEW (≡ button) */}
      <SetupOptionsModal
        isOpen={isMenuOpen}
        discipline={discipline}
        audioMode={audioMode}
        voiceProfile={voiceProfile}
        timerLayout={timerLayout}
        logoVariant={logoVariant}
        theme={theme}
        eventHapticsEnabled={eventHapticsEnabled}
        autoHighBrightnessEnabled={autoHighBrightnessEnabled}
        volumeKeyTogglePauseEnabled={volumeKeyTogglePauseEnabled}
        vuMeterMode={vuMeterMode}
        defaultProgramName={effectiveProgramName}
        judoCount={judoCount}
        bjjCount={bjjCount}
        onClose={() => setIsMenuOpen(false)}
        onChangeAudioMode={onChangeAudioMode}
        onChangeVoiceProfile={onChangeVoiceProfile}
        onChangeTimerLayout={onChangeTimerLayout}
        onChangeLogoVariant={onChangeLogoVariant}
        onChangeEventHapticsEnabled={onChangeEventHapticsEnabled}
        onChangeAutoHighBrightnessEnabled={onChangeAutoHighBrightnessEnabled}
        onChangeVolumeKeyTogglePauseEnabled={onChangeVolumeKeyTogglePauseEnabled}
        onChangeVuMeterMode={onChangeVuMeterMode}
        onOpenColorSettings={() => {
          setIsMenuOpen(false);
          onOpenColorSettings();
        }}
        onSaveCurrentAsProgram={handleSaveCurrentAsProgram}
        onOpenSavedPrograms={() => {
          setIsMenuOpen(false);
          setView('PROGRAMS');
        }}
        onStartQuickPreset={(mins) => {
          setIsMenuOpen(false);
          onStartQuickPreset(mins);
        }}
      />

      {/* INTERACTIVE ROTARY WHEEL SLIDER FOR WORK / REST */}
      <RoundDurationWheelModal
        isOpen={wheelMode !== null}
        mode={wheelMode ?? 'WORK'}
        title={wheelMode === 'REST' ? 'Tempo di Riposo' : 'Durata del Round'}
        initialSeconds={
          wheelMode === 'REST' ? setupConfig.restSeconds : setupConfig.workSeconds
        }
        accentHex={wheelMode === 'REST' ? REST_ACCENT_HEX : theme.hex}
        accentRgb={wheelMode === 'REST' ? REST_ACCENT_RGB : theme.rgb}
        onClose={() => setWheelMode(null)}
        onConfirm={(nextSeconds) =>
          onChangeSetupConfig(
            wheelMode === 'REST'
              ? { ...setupConfig, restSeconds: nextSeconds }
              : { ...setupConfig, workSeconds: nextSeconds },
          )
        }
      />
    </main>
  );
}

/** Card compatta (metà larghezza) con − valore +, pressione prolungata per scorrere veloce. */
function CompactStepperCard({
  label,
  value,
  valueColor = '#FFFFFF',
  decLabel,
  incLabel,
  decDisabled,
  incDisabled,
  onDec,
  onInc,
}: {
  label: string;
  value: string;
  valueColor?: string;
  decLabel: string;
  incLabel: string;
  decDisabled: boolean;
  incDisabled: boolean;
  onDec: () => void;
  onInc: () => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-2xl border border-white/12 bg-neutral-950/90 px-2.5 py-2 short:gap-1 short:py-1.5 sm:px-3.5 sm:py-2.5">
      <span className="truncate text-center text-[10px] font-extrabold tracking-[0.08em] text-slate-400 uppercase sm:text-[11px]">
        {label}
      </span>
      <div className="flex items-center justify-between gap-1">
        <RoundStepperButton kind="minus" compact label={decLabel} disabled={decDisabled} onStep={onDec} />
        <span
          className="font-timer tabular-digits whitespace-nowrap text-lg font-extrabold tracking-tight sm:text-2xl"
          style={{ color: valueColor }}
        >
          {value}
        </span>
        <RoundStepperButton kind="plus" compact label={incLabel} disabled={incDisabled} onStep={onInc} />
      </div>
    </div>
  );
}

/** Formato corto per le card compatte: "30s" sotto il minuto, altrimenti "1:30". */
function formatCompactSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  if (safe < 60) {
    return `${safe}s`;
  }
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}
