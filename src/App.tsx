import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { DisciplineLandingScreen } from './components/DisciplineLandingScreen';
import { DisplaySettingsModal } from './components/DisplaySettingsModal';
import { MinimalTimerScreen } from './components/MinimalTimerScreen';
import { SetupScreen } from './components/SetupScreen';
import { DISCIPLINES } from './config/disciplines';
import {
  deriveVisualState,
  getEffectiveCurrentCycle,
  INFINITE_REPEAT_COUNT,
  normalizeRepeatCount,
  type TimerEngineState,
} from './engine/timerMachine';
import { useNativeBackHandler } from './hooks/useNativeBackHandler';
import { useTimerEngine } from './hooks/useTimerEngine';
import { updateLiveFavicon } from './services/faviconAnimator';
import {
  cancelSoundEventHaptics,
  setSoundEventHapticsEnabled,
  triggerButtonFeedback,
  triggerSoundEventHaptic,
} from './services/haptics';
import { localMusicPlayer } from './services/musicPlayer';
import {
  exitNativeApp,
  registerNativeTogglePauseHandler,
  setNativeAutoHighBrightness,
  setNativeVolumeKeyTogglePause,
  setNativeVuMeterMode,
  syncNativeTimerState,
  useAndroidPipMode,
} from './services/nativeAndroid';
import { savePersistedSession, type RestoredTimerSession } from './services/sessionPersistence';
import { claimTimerSession, ownsTimerSession, releaseTimerSession } from './services/timerSessionOwner';
import { soundEngine } from './services/soundEngine';
import { setTimerSessionActive } from './services/swUpdateGuard';
import {
  createDefaultPrograms,
  loadActiveProgramId,
  loadActiveProgramIdForDiscipline,
  loadAudioModeForDiscipline,
  loadAutoHighBrightness,
  loadDisplaySettingsForDiscipline,
  loadEventHapticsEnabled,
  loadLogoVariant,
  loadPrograms,
  loadSetupConfig,
  loadVoiceProfile,
  loadVolumeKeyTogglePause,
  loadVuMeterMode,
  parseImportProgramsJson,
  programToSetupConfig,
  resolveEffectiveAudioMode,
  resolveLandingProgramsForDiscipline,
  saveActiveProgramId,
  saveActiveProgramIdForDiscipline,
  saveAudioModeForDiscipline,
  saveAutoHighBrightness,
  saveDisplaySettingsForDiscipline,
  saveEventHapticsEnabled,
  saveLogoVariant,
  savePrograms,
  saveSetupConfig,
  saveVoiceProfile,
  saveVolumeKeyTogglePause,
  saveVuMeterMode,
} from './services/storage';
import type {
  AudioMode,
  DisciplineMode,
  DisplaySettings,
  LogoVariant,
  QuickSetupConfig,
  TimerLayoutMode,
  VoiceProfile,
  VuMeterMode,
  WorkoutProgram,
} from './types/timer';
import { getClockDisplay } from './utils/formatTime';
import { shouldTriggerTimerSpaceShortcut } from './utils/keyboardShortcuts';
import { resolveLogoTimerPalette } from './utils/logoVariants';
import {
  resolveDiscretePhaseColorHex,
  resolveTimerPhaseBannerLabel,
  resolveVisualTheme,
} from './utils/themePalette';

type AppScreen = 'LANDING' | 'SETUP' | 'TIMER';

function resolveDisplaySettingsForSelection(discipline: DisciplineMode): DisplaySettings {
  return loadDisplaySettingsForDiscipline(discipline);
}

export function App({ restoredSession }: { restoredSession: RestoredTimerSession | null }) {
  const openingTimerRef = useRef(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const sessionNoticeTimerRef = useRef<number | null>(null);

  const dismissSessionNotice = useCallback(() => {
    if (sessionNoticeTimerRef.current !== null) {
      window.clearTimeout(sessionNoticeTimerRef.current);
      sessionNoticeTimerRef.current = null;
    }
    setSessionNotice(null);
  }, []);

  const showSessionNotice = useCallback((message: string) => {
    if (sessionNoticeTimerRef.current !== null) {
      window.clearTimeout(sessionNoticeTimerRef.current);
    }
    setSessionNotice(message);
    sessionNoticeTimerRef.current = window.setTimeout(() => {
      sessionNoticeTimerRef.current = null;
      setSessionNotice(null);
    }, 5500);
  }, []);

  useEffect(() => {
    return () => {
      if (sessionNoticeTimerRef.current !== null) {
        window.clearTimeout(sessionNoticeTimerRef.current);
      }
    };
  }, []);

  const withOwnedSession = useCallback(async (open: () => void) => {
    if (openingTimerRef.current) return;
    openingTimerRef.current = true;
    try {
      if (await claimTimerSession()) {
        dismissSessionNotice();
        open();
      } else {
        showSessionNotice(
          'Il timer è già in uso in un’altra scheda. Torna a quella scheda per controllarlo.',
        );
      }
    } finally {
      openingTimerRef.current = false;
    }
  }, [dismissSessionNotice, showSessionNotice]);

  const [screen, setScreen] = useState<AppScreen>(() => (restoredSession ? 'TIMER' : 'LANDING'));
  const [selectedDiscipline, setSelectedDiscipline] = useState<DisciplineMode>(() =>
    restoredSession ? restoredSession.discipline : 'JUDO',
  );
  const [programs, setPrograms] = useState<WorkoutProgram[]>(() => loadPrograms());
  const programsRef = useRef<WorkoutProgram[]>(programs);
  programsRef.current = programs;
  const [activeProgramId, setActiveProgramId] = useState<string>(() => {
    const loadedPrograms = loadPrograms();
    if (
      restoredSession &&
      loadedPrograms.some((p) => p.id === restoredSession.engineState.program.id)
    ) {
      return restoredSession.engineState.program.id;
    }
    const savedId = loadActiveProgramId();
    if (savedId && loadedPrograms.some((p) => p.id === savedId)) {
      return savedId;
    }
    return loadedPrograms[0]?.id ?? createDefaultPrograms()[0].id;
  });

  const [judoAudioMode, setJudoAudioMode] = useState<AudioMode>(() =>
    loadAudioModeForDiscipline('JUDO'),
  );
  const effectiveAudioMode = resolveEffectiveAudioMode(selectedDiscipline, judoAudioMode);
  const [voiceProfile, setVoiceProfile] = useState<VoiceProfile>(() => loadVoiceProfile());
  const [setupConfig, setSetupConfig] = useState<QuickSetupConfig>(() =>
    loadSetupConfig(restoredSession ? restoredSession.discipline : 'JUDO'),
  );
  const [displaySettings, setDisplaySettings] = useState<DisplaySettings>(() =>
    loadDisplaySettingsForDiscipline(restoredSession ? restoredSession.discipline : 'JUDO'),
  );
  const [eventHapticsEnabled, setEventHapticsEnabled] = useState<boolean>(() =>
    loadEventHapticsEnabled(),
  );
  const [autoHighBrightnessEnabled, setAutoHighBrightnessEnabled] = useState<boolean>(() =>
    loadAutoHighBrightness(),
  );
  const [volumeKeyTogglePauseEnabled, setVolumeKeyTogglePauseEnabled] = useState<boolean>(() =>
    loadVolumeKeyTogglePause(),
  );
  const [isAudioMuted, setIsAudioMuted] = useState<boolean>(() => soundEngine.isMuted());
  // Blocco tatami attivo nel timer: ignora le scorciatoie da tastiera (Spazio).
  const isScreenLockedRef = useRef(false);
  const handleScreenLockChange = useCallback((locked: boolean) => {
    isScreenLockedRef.current = locked;
  }, []);
  const [vuMeterMode, setVuMeterMode] = useState<VuMeterMode>(() => loadVuMeterMode());
  const [logoVariant, setLogoVariant] = useState<LogoVariant>(() => loadLogoVariant());
  const [isColorSettingsOpen, setIsColorSettingsOpen] = useState(false);
  const [initialEditProgram, setInitialEditProgram] = useState<WorkoutProgram | null>(null);

  const landingJudoPrograms = useMemo(
    () => resolveLandingProgramsForDiscipline(programs, 'JUDO'),
    [programs],
  );
  const landingBjjPrograms = useMemo(
    () => resolveLandingProgramsForDiscipline(programs, 'BJJ'),
    [programs],
  );
  const [activeJudoProgramId, setActiveJudoProgramId] = useState<string | null>(() =>
    loadActiveProgramIdForDiscipline('JUDO'),
  );
  const [activeBjjProgramId, setActiveBjjProgramId] = useState<string | null>(() =>
    loadActiveProgramIdForDiscipline('BJJ'),
  );

  const persistActiveForDiscipline = useCallback((discipline: DisciplineMode, id: string) => {
    saveActiveProgramIdForDiscipline(discipline, id);
    if (discipline === 'BJJ') {
      setActiveBjjProgramId(id);
    } else {
      setActiveJudoProgramId(id);
    }
  }, []);

  const initialProgram = useMemo(() => {
    return (
      programs.find((p) => p.id === activeProgramId) ??
      programs[0] ??
      createDefaultPrograms()[0]
    );
  }, [activeProgramId, programs]);

  const handlePersistTimerState = useCallback((snapshot: TimerEngineState, warningKey: string) => {
    if (ownsTimerSession()) {
      savePersistedSession(snapshot.program.discipline, snapshot, Date.now(), warningKey);
    }
  }, []);

  const {
    state,
    visualState,
    fillProgress,
    nativeSyncRevision,
    subscribeFillProgress,
    start,
    pause,
    resume,
    toggleStartPause,
    reset,
    skipForward,
    skipBackward,
    restartCurrentRound,
    restartSession,
    beginRestScrub,
    scrubRestProgress,
    endRestScrub,
    selectProgram,
    triggerQuickPreset,
  } = useTimerEngine(initialProgram, {
    initialState: restoredSession?.engineState ?? null,
    initialWarningKey: restoredSession?.warningKey,
    onPersistState: handlePersistTimerState,
  });

  useNativeBackHandler(
    screen === 'SETUP',
    () => {
      setInitialEditProgram(null);
      setScreen('LANDING');
      return true;
    },
    20,
  );

  const theme = useMemo(
    () => resolveVisualTheme(visualState, displaySettings, selectedDiscipline),
    [displaySettings, selectedDiscipline, visualState],
  );

  // Preserve the active phase color underneath the 50% pause dimming overlay
  const activePhaseVisualState = useMemo(
    () => (state.isPaused ? deriveVisualState({ ...state, isPaused: false }) : visualState),
    [state, visualState],
  );
  const timerTheme = useMemo(
    () =>
      resolveVisualTheme(
        activePhaseVisualState,
        displaySettings,
        selectedDiscipline,
        fillProgress,
      ),
    [activePhaseVisualState, displaySettings, fillProgress, selectedDiscipline],
  );

  const isPipMode = useAndroidPipMode();

  // Protect active timer rounds from PWA Service Worker auto-reloads
  useEffect(() => {
    setTimerSessionActive(screen === 'TIMER');
    return () => setTimerSessionActive(false);
  }, [screen]);

  // Il muto vale solo per la sessione di allenamento: uscendo dal timer l'audio torna attivo,
  // così anteprime e suoni in Impostazioni/Home non restano silenziati senza indicatori.
  useEffect(() => {
    if (screen !== 'TIMER' && soundEngine.isMuted()) {
      soundEngine.setMuted(false);
      setIsAudioMuted(false);
    }
    if (screen !== 'TIMER') {
      isScreenLockedRef.current = false;
    }
  }, [screen]);

  // Allow native Android PiP / Tray Bar notification action to toggle Pause/Resume
  useEffect(() => {
    return registerNativeTogglePauseHandler((command) => {
      if (screen !== 'TIMER' || Boolean(document.querySelector('[role="dialog"]'))) {
        return;
      }
      if (command === 'pause') {
        pause();
      } else if (state.phase === 'FINISHED') {
        start();
      } else if (command === 'play') {
        resume();
      } else {
        toggleStartPause();
      }
    });
  }, [pause, resume, screen, start, state.phase, toggleStartPause]);

  // Sync live browser tab favicon (clockwise timer animation + chosen logo variant)
  useEffect(() => {
    const isTimerScreen = screen === 'TIMER' && state.phase !== 'IDLE';
    const clock = getClockDisplay(state.remainingMs);
    updateLiveFavicon({
      variant: logoVariant,
      timerActive: isTimerScreen,
      fillProgress,
      timeText: isTimerScreen ? `${clock.minutes}:${clock.seconds}` : undefined,
      phaseLabel: isTimerScreen
        ? resolveTimerPhaseBannerLabel(state.phase, state.program.discipline, state.program.name)
        : undefined,
      isPaused: state.isPaused,
    });
  }, [
    fillProgress,
    logoVariant,
    screen,
    state.isPaused,
    state.phase,
    state.program.discipline,
    state.program.name,
    state.remainingMs,
  ]);

  const nativeClockTotalSeconds = getClockDisplay(state.remainingMs).totalDisplaySeconds;
  const nativeColorHex = useMemo(() => {
    if (displaySettings.timerLayout === 'LOGO') {
      return resolveLogoTimerPalette(
        logoVariant,
        state.phase,
        nativeClockTotalSeconds,
        state.isPaused,
      ).accentHex;
    }
    if (
      displaySettings.timerLayout === 'PRO' &&
      displaySettings.colorMode !== 'SOLID' &&
      state.phase === 'WORK' &&
      nativeClockTotalSeconds > 0 &&
      nativeClockTotalSeconds <= 9
    ) {
      return '#FF4D4D';
    }
    return resolveDiscretePhaseColorHex(
      activePhaseVisualState,
      displaySettings,
      selectedDiscipline,
      fillProgress,
    );
  }, [
    activePhaseVisualState,
    displaySettings,
    fillProgress,
    logoVariant,
    nativeClockTotalSeconds,
    selectedDiscipline,
    state.isPaused,
    state.phase,
  ]);

  // Sync active timer state to Android Picture-in-Picture & status/tray bar notification
  useEffect(() => {
    const isTimerActive = screen === 'TIMER';
    const isRunning =
      isTimerActive &&
      !state.isPaused &&
      state.phase !== 'IDLE' &&
      state.phase !== 'FINISHED';
    const clock = getClockDisplay(state.remainingMs);
    const repeatCount = normalizeRepeatCount(state.program.repeatCount);
    const currentCycle = getEffectiveCurrentCycle({ currentCycle: state.currentCycle });
    const roundLabel = !isTimerActive
      ? ''
      : repeatCount !== 1
        ? `R ${state.currentRound}/${state.program.rounds} • Ciclo ${currentCycle}/${
            repeatCount === INFINITE_REPEAT_COUNT ? '∞' : repeatCount
          }`
        : `Round ${state.currentRound} / ${state.program.rounds}`;
    syncNativeTimerState({
      revision: nativeSyncRevision,
      active: isTimerActive,
      running: isRunning,
      paused: isTimerActive && state.isPaused,
      phaseLabel: isTimerActive
        ? resolveTimerPhaseBannerLabel(state.phase, state.program.discipline, state.program.name)
        : '',
      roundLabel,
      timeText: `${clock.minutes}:${clock.seconds}`,
      remainingMs: state.remainingMs,
      colorHex: nativeColorHex,
    });
  }, [
    nativeColorHex,
    nativeSyncRevision,
    screen,
    state.currentCycle,
    state.currentRound,
    state.isPaused,
    state.phase,
    state.program.discipline,
    state.program.name,
    state.program.repeatCount,
    state.program.rounds,
    state.remainingMs,
  ]);

  useEffect(() => {
    return () => {
      syncNativeTimerState({
        active: false,
        running: false,
        paused: false,
        phaseLabel: '',
        roundLabel: '',
        timeText: '00:00',
        remainingMs: 0,
        colorHex: '#FFD600',
      });
    };
  }, []);

  // Sync effective audio mode & voice profile with soundEngine & localStorage
  useEffect(() => {
    soundEngine.setMode(effectiveAudioMode);
  }, [effectiveAudioMode]);

  useEffect(() => {
    soundEngine.setVoiceProfile(voiceProfile);
    saveVoiceProfile(voiceProfile);
  }, [voiceProfile]);

  useEffect(() => {
    setSoundEventHapticsEnabled(eventHapticsEnabled);
  }, [eventHapticsEnabled]);

  useEffect(() => {
    setNativeVuMeterMode(vuMeterMode);
  }, [vuMeterMode]);

  useEffect(() => {
    setNativeAutoHighBrightness(autoHighBrightnessEnabled);
  }, [autoHighBrightnessEnabled]);

  useEffect(() => {
    setNativeVolumeKeyTogglePause(volumeKeyTogglePauseEnabled);
  }, [volumeKeyTogglePauseEnabled]);

  useEffect(() => {
    const unsubImpact = soundEngine.subscribeSoundImpact((event) => {
      triggerSoundEventHaptic(event);
    });
    const unsubCancel = soundEngine.subscribeSoundCancel(() => {
      cancelSoundEventHaptics();
    });
    return () => {
      unsubImpact();
      unsubCancel();
      cancelSoundEventHaptics();
    };
  }, []);

  const handleChangeAudioMode = useCallback(
    (mode: AudioMode) => {
      if (selectedDiscipline === 'BJJ') {
        soundEngine.setMode('GONG_ONLY');
        saveAudioModeForDiscipline('BJJ', 'GONG_ONLY');
        return;
      }
      setJudoAudioMode(mode);
      soundEngine.setMode(mode);
      saveAudioModeForDiscipline('JUDO', mode);
    },
    [selectedDiscipline],
  );

  const handleChangeVoiceProfile = useCallback(
    (profile: VoiceProfile) => {
      setVoiceProfile(profile);
      saveVoiceProfile(profile);
      if (selectedDiscipline === 'JUDO' && judoAudioMode === 'GONG_ONLY') {
        setJudoAudioMode('VOICE_GONG');
        soundEngine.setMode('VOICE_GONG');
        saveAudioModeForDiscipline('JUDO', 'VOICE_GONG');
      }
    },
    [judoAudioMode, selectedDiscipline],
  );

  // Unlock Web Audio API on first user gesture anywhere in the viewport
  useEffect(() => {
    const unlockOnce = () => {
      soundEngine.unlock();
    };
    window.addEventListener('pointerdown', unlockOnce, { once: true, passive: true });
    window.addEventListener('touchstart', unlockOnce, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('touchstart', unlockOnce);
    };
  }, []);

  // Global tactile haptic & crisp sound feedback on all enabled <button> controls
  useEffect(() => {
    const resolveEnabledButton = (target: EventTarget | null): HTMLButtonElement | null => {
      const el =
        target instanceof Element
          ? target
          : target instanceof Node
            ? target.parentElement
            : null;
      const btn = el?.closest('button') ?? null;
      if (!btn || btn.disabled || btn.getAttribute('aria-disabled') === 'true') {
        return null;
      }
      if (btn.closest('[data-custom-haptic="true"]')) {
        return null;
      }
      return btn;
    };

    const onGlobalPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!resolveEnabledButton(e.target)) return;
      soundEngine.unlock();
      triggerButtonFeedback('firm');
    };

    const onGlobalClick = (e: MouseEvent) => {
      if (e.detail !== 0) return;
      if (!resolveEnabledButton(e.target)) return;
      soundEngine.unlock();
      triggerButtonFeedback('firm');
    };

    window.addEventListener('pointerdown', onGlobalPointerDown, {
      capture: true,
      passive: true,
    });
    window.addEventListener('click', onGlobalClick, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', onGlobalPointerDown, { capture: true });
      window.removeEventListener('click', onGlobalClick, { capture: true });
    };
  }, []);

  const handleChangeSetupConfig = useCallback(
    (next: QuickSetupConfig) => {
      setSetupConfig(next);
      saveSetupConfig(selectedDiscipline, next);
    },
    [selectedDiscipline],
  );

  // Page 1 -> Page 2: Choose Discipline via Logo (choosing BJJ forces Scoreboard Pro)
  const handleSelectDiscipline = useCallback(
    (mode: DisciplineMode) => {
      soundEngine.unlock();
      const cfg = DISCIPLINES[mode];
      const nextEffectiveAudio = mode === 'BJJ' ? 'GONG_ONLY' : loadAudioModeForDiscipline('JUDO');
      setSelectedDiscipline(mode);
      if (mode === 'JUDO') {
        setJudoAudioMode(nextEffectiveAudio);
      }
      soundEngine.setMode(nextEffectiveAudio);
      setSetupConfig(loadSetupConfig(mode));
      setDisplaySettings(resolveDisplaySettingsForSelection(mode));

      const modePrograms = programs.filter((p) => p.discipline === mode);
      const savedForModeId = loadActiveProgramIdForDiscipline(mode);
      const matchingProgram =
        modePrograms.find((p) => p.id === savedForModeId) ??
        modePrograms.find((p) =>
          p.name.toLowerCase().includes(cfg.preferredProgramKeyword.toLowerCase()),
        ) ??
        modePrograms[0] ??
        programs[0];

      if (matchingProgram) {
        setActiveProgramId(matchingProgram.id);
        saveActiveProgramId(matchingProgram.id);
        persistActiveForDiscipline(mode, matchingProgram.id);
        selectProgram(matchingProgram, false);
      }

      setIsColorSettingsOpen(false);
      setInitialEditProgram(null);
      setScreen('SETUP');
    },
    [persistActiveForDiscipline, programs, selectProgram],
  );

  // Page 2 -> Page 2: Load Saved Program into matching discipline setup atomically
  const handleLoadProgram = useCallback(
    (program: WorkoutProgram) => {
      const targetAudioMode = resolveEffectiveAudioMode(program.discipline, judoAudioMode);
      soundEngine.setMode(targetAudioMode);
      setSelectedDiscipline(program.discipline);
      setDisplaySettings(loadDisplaySettingsForDiscipline(program.discipline));
      const synced = programToSetupConfig(program);
      setSetupConfig(synced);
      saveSetupConfig(program.discipline, synced);
      setActiveProgramId(program.id);
      saveActiveProgramId(program.id);
      persistActiveForDiscipline(program.discipline, program.id);
      selectProgram(program, false);
    },
    [judoAudioMode, persistActiveForDiscipline, selectProgram],
  );

  // Page 2 -> Page 3: Quick Preset Minutes (inherits current prepSeconds & warningSeconds)
  const handleStartQuickPreset = useCallback(
    (minutes: number) => {
      soundEngine.unlock();
      void withOwnedSession(() => {
        soundEngine.setMode(effectiveAudioMode);
        setIsColorSettingsOpen(false);
        triggerQuickPreset(minutes, selectedDiscipline, {
          prepSeconds: setupConfig.prepSeconds,
          warningSeconds: setupConfig.warningSeconds,
        });
        setScreen('TIMER');
      });
    },
    [
      withOwnedSession,
      effectiveAudioMode,
      selectedDiscipline,
      setupConfig.prepSeconds,
      setupConfig.warningSeconds,
      triggerQuickPreset,
    ],
  );

  // Page 2 -> Page 3: Start Saved or Configured Program
  const handleStartProgram = useCallback(
    (program: WorkoutProgram) => {
      soundEngine.unlock();
      void withOwnedSession(() => {
        const targetAudioMode = resolveEffectiveAudioMode(program.discipline, judoAudioMode);
        soundEngine.setMode(targetAudioMode);
        if (
          program.discipline !== selectedDiscipline ||
          screen === 'LANDING'
        ) {
          setSelectedDiscipline(program.discipline);
          setDisplaySettings(resolveDisplaySettingsForSelection(program.discipline));
        }
        if (programsRef.current.some((p) => p.id === program.id)) {
          setActiveProgramId(program.id);
          saveActiveProgramId(program.id);
          persistActiveForDiscipline(program.discipline, program.id);
          const syncedConfig = programToSetupConfig(program);
          setSetupConfig(syncedConfig);
          saveSetupConfig(program.discipline, syncedConfig);
        }
        setIsColorSettingsOpen(false);
        setInitialEditProgram(null);
        selectProgram(program, true);
        setScreen('TIMER');
      });
    },
    [judoAudioMode, persistActiveForDiscipline, screen, selectProgram, selectedDiscipline, withOwnedSession],
  );

  // Page 1: Remember program chosen in the Home discipline slider
  const handleSelectLandingProgram = useCallback(
    (program: WorkoutProgram) => {
      persistActiveForDiscipline(program.discipline, program.id);
    },
    [persistActiveForDiscipline],
  );

  // Page 1 -> Page 2 (Program Editor): Open base/selected program directly for editing
  const handleEditLandingProgram = useCallback(
    (program: WorkoutProgram) => {
      soundEngine.unlock();
      handleLoadProgram(program);
      setIsColorSettingsOpen(false);
      setInitialEditProgram(program);
      setScreen('SETUP');
    },
    [handleLoadProgram],
  );

  // Page 3 -> Page 2: STOP
  const handleStopTimer = useCallback(() => {
    reset();
    releaseTimerSession();
    setScreen('SETUP');
  }, [reset]);

  const handleUpdateDisplaySettings = useCallback(
    (next: DisplaySettings) => {
      setDisplaySettings(next);
      saveDisplaySettingsForDiscipline(selectedDiscipline, next);
    },
    [selectedDiscipline],
  );

  const handleChangeTimerLayout = useCallback(
    (timerLayout: TimerLayoutMode) => {
      setDisplaySettings((prev) => {
        const next = { ...prev, timerLayout };
        saveDisplaySettingsForDiscipline(selectedDiscipline, next);
        return next;
      });
    },
    [selectedDiscipline],
  );

  const handleCycleTimerLayout = useCallback(() => {
    const order: readonly TimerLayoutMode[] = ['CLASSIC', 'PRO', 'LOGO'];
    setDisplaySettings((prev) => {
      const idx = order.indexOf(prev.timerLayout);
      const nextLayout = order[(idx + 1) % order.length];
      const next = { ...prev, timerLayout: nextLayout };
      saveDisplaySettingsForDiscipline(selectedDiscipline, next);
      return next;
    });
  }, [selectedDiscipline]);

  const handleToggleAudioMute = useCallback(() => {
    setIsAudioMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const handleChangeAutoHighBrightnessEnabled = useCallback((enabled: boolean) => {
    setAutoHighBrightnessEnabled(enabled);
    saveAutoHighBrightness(enabled);
    setNativeAutoHighBrightness(enabled);
  }, []);

  const handleChangeVolumeKeyTogglePauseEnabled = useCallback((enabled: boolean) => {
    setVolumeKeyTogglePauseEnabled(enabled);
    saveVolumeKeyTogglePause(enabled);
    setNativeVolumeKeyTogglePause(enabled);
  }, []);

  const handleChangeEventHapticsEnabled = useCallback((enabled: boolean) => {
    setEventHapticsEnabled(enabled);
    saveEventHapticsEnabled(enabled);
    setSoundEventHapticsEnabled(enabled);
    if (enabled) {
      triggerSoundEventHaptic('WARNING_BELL');
    }
  }, []);

  const handleChangeVuMeterMode = useCallback((mode: VuMeterMode) => {
    if (mode !== 'LOCAL_PLAYER') {
      localMusicPlayer.pause();
    }
    setVuMeterMode(mode);
    saveVuMeterMode(mode);
    setNativeVuMeterMode(mode);
  }, []);

  const handleChangeLogoVariant = useCallback((variant: LogoVariant) => {
    setLogoVariant(variant);
    saveLogoVariant(variant);
  }, []);

  const handleSavePrograms = useCallback(
    (nextPrograms: WorkoutProgram[], selectProgramId?: string) => {
      programsRef.current = nextPrograms;
      setPrograms(nextPrograms);
      savePrograms(nextPrograms);

      const explicitlySelected = selectProgramId
        ? nextPrograms.find((p) => p.id === selectProgramId)
        : undefined;
      if (explicitlySelected) {
        setActiveProgramId(explicitlySelected.id);
        saveActiveProgramId(explicitlySelected.id);
        persistActiveForDiscipline(explicitlySelected.discipline, explicitlySelected.id);
        if (explicitlySelected.discipline === selectedDiscipline) {
          const synced = programToSetupConfig(explicitlySelected);
          setSetupConfig(synced);
          saveSetupConfig(explicitlySelected.discipline, synced);
        }
        return;
      }

      if (nextPrograms.length > 0 && !nextPrograms.some((p) => p.id === activeProgramId)) {
        const fallback =
          nextPrograms.find((p) => p.discipline === selectedDiscipline) ?? nextPrograms[0];
        setActiveProgramId(fallback.id);
        saveActiveProgramId(fallback.id);
        persistActiveForDiscipline(fallback.discipline, fallback.id);
        selectProgram(fallback, false);
      }
    },
    [activeProgramId, persistActiveForDiscipline, selectProgram, selectedDiscipline],
  );

  const handleImportPrograms = useCallback((jsonText: string) => {
    const result = parseImportProgramsJson(jsonText, programsRef.current);
    if (result.ok) handleSavePrograms(result.programs);
    return result;
  }, [handleSavePrograms]);

  const handleRestoreDefaults = useCallback(() => {
    const defaults = createDefaultPrograms();
    const prev = programsRef.current;
    const existingIds = new Set(prev.map((p) => p.id));
    const existingNames = new Set(prev.map((p) => p.name.toLowerCase()));
    const missingDefaults = defaults.filter(
      (d) => !existingIds.has(d.id) && !existingNames.has(d.name.toLowerCase()),
    );
    const merged = missingDefaults.length > 0 ? [...prev, ...missingDefaults] : prev;
    programsRef.current = merged;
    setPrograms(merged);
    savePrograms(merged);
    if (!merged.some((p) => p.id === activeProgramId)) {
      const first = merged.find((p) => p.discipline === selectedDiscipline) ?? merged[0];
      if (first) {
        setActiveProgramId(first.id);
        saveActiveProgramId(first.id);
        persistActiveForDiscipline(first.discipline, first.id);
        selectProgram(first, false);
      }
    }
    return missingDefaults.length;
  }, [activeProgramId, persistActiveForDiscipline, selectProgram, selectedDiscipline]);

  // Keyboard shortcuts scoped to active page
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isFormField =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if (screen !== 'TIMER' || isFormField) {
        return;
      }

      if (e.code === 'Space' && isScreenLockedRef.current) {
        e.preventDefault();
        return;
      }

      if (e.code === 'Space') {
        const hasOpenDialog = Boolean(document.querySelector('[role="dialog"]'));
        const isInteractiveControl = Boolean(
          target?.closest('button, [role="button"], [role="slider"], a[href]'),
        );
        if (isInteractiveControl) {
          return;
        }
        if (e.repeat) {
          if (!hasOpenDialog) {
            e.preventDefault();
          }
          return;
        }
        if (
          shouldTriggerTimerSpaceShortcut({
            screen,
            code: e.code,
            repeat: e.repeat,
            isFormField: Boolean(isFormField),
            hasOpenDialog,
            isInteractiveControl,
          })
        ) {
          e.preventDefault();
          if (state.phase === 'FINISHED') {
            start();
          } else {
            toggleStartPause();
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, start, state.phase, toggleStartPause]);

  const handleExitApp = useCallback((): boolean => {
    soundEngine.stopAllVoice();
    soundEngine.cancelGongVisual();
    localMusicPlayer.pause();
    const closedNatively = exitNativeApp();
    if (closedNatively) {
      reset();
      releaseTimerSession();
    }
    return closedNatively;
  }, [reset]);

  const sessionNoticeBanner = sessionNotice ? (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-[max(0.75rem,calc(env(safe-area-inset-top,0px)+0.5rem))] left-1/2 z-[70] flex w-[min(calc(100vw-1.5rem),28rem)] -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-amber-400/65 bg-neutral-950/95 px-4 py-3 text-xs font-semibold leading-snug text-amber-100 shadow-2xl backdrop-blur-xs"
    >
      <span>{sessionNotice}</span>
      <button
        type="button"
        onClick={dismissSessionNotice}
        aria-label="Chiudi avviso"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-black text-amber-200 transition-colors hover:border-white/40 hover:text-white active:scale-95 cursor-pointer"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  ) : null;

  return (
    <>
      {sessionNoticeBanner}
      <div key={screen} className="animate-screen-enter h-[100dvh] w-screen overflow-hidden">
        {screen === 'LANDING' ? (
          <DisciplineLandingScreen
            judoPrograms={landingJudoPrograms}
            bjjPrograms={landingBjjPrograms}
            activeJudoProgramId={activeJudoProgramId}
            activeBjjProgramId={activeBjjProgramId}
            logoVariant={logoVariant}
            onSelectDiscipline={handleSelectDiscipline}
            onSelectLandingProgram={handleSelectLandingProgram}
            onStartProgram={handleStartProgram}
            onEditProgram={handleEditLandingProgram}
            onExitApp={handleExitApp}
          />
        ) : screen === 'TIMER' ? (
          <MinimalTimerScreen
            state={state}
            theme={timerTheme}
            timerLayout={displaySettings.timerLayout}
            logoVariant={logoVariant}
            backgroundOpacity={displaySettings.backgroundOpacity}
            digitScale={displaySettings.digitScale}
            vuMeterMode={vuMeterMode}
            colorMode={displaySettings.colorMode}
            solidColor={displaySettings.solidColor}
            fillProgress={fillProgress}
            subscribeFillProgress={subscribeFillProgress}
            onPause={pause}
            onResume={resume}
            onTogglePause={toggleStartPause}
            onRestartCurrentRound={restartCurrentRound}
            onSkipForward={skipForward}
            onSkipBackward={skipBackward}
            onRestartSession={restartSession}
            onBeginRestScrub={beginRestScrub}
            onScrubRestProgress={scrubRestProgress}
            onEndRestScrub={endRestScrub}
            isPipMode={isPipMode}
            isAudioMuted={isAudioMuted}
            onToggleAudioMute={handleToggleAudioMute}
            onCycleTimerLayout={handleCycleTimerLayout}
            onScreenLockChange={handleScreenLockChange}
            volumeKeyTogglePauseEnabled={volumeKeyTogglePauseEnabled}
            onConfirmExit={handleStopTimer}
            onExitApp={handleExitApp}
          />
        ) : (
          <>
            <SetupScreen
              discipline={selectedDiscipline}
              setupConfig={setupConfig}
              onChangeSetupConfig={handleChangeSetupConfig}
              audioMode={effectiveAudioMode}
              onChangeAudioMode={handleChangeAudioMode}
              voiceProfile={voiceProfile}
              onChangeVoiceProfile={handleChangeVoiceProfile}
              timerLayout={displaySettings.timerLayout}
              onChangeTimerLayout={handleChangeTimerLayout}
              logoVariant={logoVariant}
              onChangeLogoVariant={handleChangeLogoVariant}
              eventHapticsEnabled={eventHapticsEnabled}
              onChangeEventHapticsEnabled={handleChangeEventHapticsEnabled}
              autoHighBrightnessEnabled={autoHighBrightnessEnabled}
              onChangeAutoHighBrightnessEnabled={handleChangeAutoHighBrightnessEnabled}
              volumeKeyTogglePauseEnabled={volumeKeyTogglePauseEnabled}
              onChangeVolumeKeyTogglePauseEnabled={handleChangeVolumeKeyTogglePauseEnabled}
              vuMeterMode={vuMeterMode}
              onChangeVuMeterMode={handleChangeVuMeterMode}
              programs={programs}
              activeProgramId={activeProgramId}
              initialEditProgram={initialEditProgram}
              onClearInitialEditProgram={() => setInitialEditProgram(null)}
              theme={theme}
              onBackToLanding={() => {
                setInitialEditProgram(null);
                setScreen('LANDING');
              }}
              onOpenColorSettings={() => setIsColorSettingsOpen(true)}
              onStartQuickPreset={handleStartQuickPreset}
              onStartProgram={handleStartProgram}
              onLoadProgram={handleLoadProgram}
              onSavePrograms={handleSavePrograms}
              onImportPrograms={handleImportPrograms}
              onRestoreDefaults={handleRestoreDefaults}
            />
            <DisplaySettingsModal
              isOpen={isColorSettingsOpen}
              onClose={() => setIsColorSettingsOpen(false)}
              discipline={selectedDiscipline}
              settings={displaySettings}
              logoVariant={logoVariant}
              onChangeLogoVariant={handleChangeLogoVariant}
              onUpdateSettings={handleUpdateDisplaySettings}
            />
          </>
        )}
      </div>
    </>
  );
}

export default App;
