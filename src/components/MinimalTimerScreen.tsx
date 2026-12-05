import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  ArrowLeftRight,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  Layers,
  Lock,
  Pause,
  Play,
  Power,
  RefreshCw,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  computeSessionSummary,
  getEffectiveCurrentCycle,
  INFINITE_REPEAT_COUNT,
  normalizeRepeatCount,
  REST_SCRUB_MIN_REMAINING_MS,
  type TimerEngineState,
} from '../engine/timerMachine';
import { useCurrentClock } from '../hooks/useCurrentClock';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { useNativeBackHandler } from '../hooks/useNativeBackHandler';
import type { FillProgressSubscriber } from '../hooks/useTimerEngine';
import {
  triggerButtonFeedback,
  triggerRestScrubEngage,
  triggerRestScrubRelease,
  triggerRestScrubStep,
} from '../services/haptics';
import { getNativeMediaVolumePercent } from '../services/nativeAndroid';
import { soundEngine, type SoundImpactEvent } from '../services/soundEngine';
import type {
  LogoVariant,
  SolidColorKey,
  TimerColorMode,
  TimerLayoutMode,
  VuMeterMode,
} from '../types/timer';
import { formatDurationHuman, formatMMSS, getClockDisplay } from '../utils/formatTime';
import { resolveLogoTimerPalette } from '../utils/logoVariants';
import { resolveProTimerPalette } from '../utils/proTimerTheme';
import {
  resolveTimerPhaseBannerLabel,
  type VisualThemeTokens,
} from '../utils/themePalette';
import { CircularTimerDisplay } from './CircularTimerDisplay';
import { ClassicWaveBackground } from './ClassicWaveBackground';
import { DojoLogoMark } from './DojoLogoMark';
import { GongRippleOverlay } from './GongRippleOverlay';
import { GongVideoBackdrop } from './GongVideoBackdrop';
import { LedSpectrumMeter } from './LedSpectrumMeter';
import { LogoTimerDisplay } from './LogoTimerDisplay';
import { RoundSegmentsBar } from './RoundSegmentsBar';
import { UltraModernTimerDisplay } from './UltraModernTimerDisplay';

const IMPACT_SHAKE_CLASSES = [
  'animate-gong-shake',
  'animate-warning-shake',
  'animate-end-bell-shake',
] as const;

const IMPACT_SHAKE_CONFIG: Record<
  SoundImpactEvent,
  { className: (typeof IMPACT_SHAKE_CLASSES)[number]; durationMs: number }
> = {
  START_GONG: { className: 'animate-gong-shake', durationMs: 720 },
  WARNING_BELL: { className: 'animate-warning-shake', durationMs: 500 },
  END_BELL: { className: 'animate-end-bell-shake', durationMs: 1000 },
};

interface MinimalTimerScreenProps {
  state: TimerEngineState;
  theme: VisualThemeTokens;
  timerLayout?: TimerLayoutMode;
  logoVariant?: LogoVariant;
  backgroundOpacity?: number;
  digitScale?: number;
  vuMeterMode?: VuMeterMode;
  colorMode?: TimerColorMode;
  solidColor?: SolidColorKey;
  fillProgress: number;
  subscribeFillProgress?: FillProgressSubscriber;
  onPause: () => void;
  onResume: () => void;
  onTogglePause: () => void;
  onRestartCurrentRound?: (resumeAfter?: boolean) => void;
  onSkipForward?: (resumeAfter?: boolean) => void;
  onSkipBackward?: (resumeAfter?: boolean, forcePreviousPhase?: boolean) => void;
  onRestartSession: (resumeAfter?: boolean) => void;
  onBeginRestScrub?: () => void;
  onScrubRestProgress?: (progress: number) => void;
  onEndRestScrub?: () => void;
  isPipMode?: boolean;
  isAudioMuted?: boolean;
  onToggleAudioMute?: () => void;
  onCycleTimerLayout?: () => void;
  onScreenLockChange?: (locked: boolean) => void;
  volumeKeyTogglePauseEnabled?: boolean;
  onConfirmExit: () => void;
  onExitApp?: () => boolean;
}

const REST_SCRUB_DEADZONE_PX = 4;
const DOUBLE_TAP_MAX_DELAY_MS = 320;
const DOUBLE_TAP_MAX_DRIFT_PX = 44;
const UNLOCK_HOLD_DURATION_MS = 1000;

const LAYOUT_SHORT_LABELS: Record<TimerLayoutMode, string> = {
  CLASSIC: 'M1 • Classico',
  PRO: 'M2 • Pro',
  LOGO: 'M3 • Logo SVG',
};

interface RestScrubGesture {
  pointerId: number;
  startX: number;
  startY: number;
  startProgress: number;
  trackSpan: number;
  phaseDurationMs: number;
  isLandscape: boolean;
  engaged: boolean;
  initialDisplaySec: number;
  lastEmittedSec: number;
}

export function MinimalTimerScreen({
  state,
  theme,
  timerLayout = 'CLASSIC',
  logoVariant = 'GIALLO_ROSSO',
  backgroundOpacity = 50,
  digitScale = 100,
  vuMeterMode = 'OFF',
  colorMode = 'AUTO',
  solidColor = 'GREEN',
  fillProgress,
  subscribeFillProgress,
  onPause,
  onResume,
  onTogglePause,
  onRestartCurrentRound,
  onSkipForward,
  onSkipBackward,
  onRestartSession,
  onBeginRestScrub,
  onScrubRestProgress,
  onEndRestScrub,
  isPipMode = false,
  isAudioMuted = false,
  onToggleAudioMute,
  onCycleTimerLayout,
  onScreenLockChange,
  volumeKeyTogglePauseEnabled = false,
  onConfirmExit,
  onExitApp,
}: MinimalTimerScreenProps) {
  const isFinished = state.phase === 'FINISHED';
  const isProLayout = timerLayout === 'PRO';
  const isLogoLayout = timerLayout === 'LOGO';
  const repeatCount = normalizeRepeatCount(state.program.repeatCount);
  const currentCycle = getEffectiveCurrentCycle(state);
  const hasRepeats = repeatCount !== 1;
  const cycleCounterText =
    repeatCount === INFINITE_REPEAT_COUNT ? `${currentCycle}/∞` : `${currentCycle}/${repeatCount}`;
  const bgOpacityAlpha = (Math.min(100, Math.max(0, backgroundOpacity)) / 100).toFixed(2);
  const phaseBannerLabel = resolveTimerPhaseBannerLabel(
    state.phase,
    state.program.discipline,
    state.program.name,
  );
  const proClock = getClockDisplay(state.remainingMs);
  const proPalette = resolveProTimerPalette(
    state.phase,
    proClock.totalDisplaySeconds,
    fillProgress,
    { colorMode, solidColor },
  );
  const logoPalette = resolveLogoTimerPalette(
    logoVariant,
    state.phase,
    proClock.totalDisplaySeconds,
    state.isPaused,
  );
  const activeAccentHex = isProLayout
    ? proPalette.hex
    : isLogoLayout
      ? logoPalette.accentHex
      : theme.hex;
  const activeAccentRgb = isProLayout
    ? proPalette.rgb
    : isLogoLayout
      ? logoPalette.accentRgb
      : theme.rgb;
  const currentTime = useCurrentClock();
  const [gongRippleKey, setGongRippleKey] = useState(0);
  const [isGongVideoActive, setIsGongVideoActive] = useState(false);
  const mainRef = useRef<HTMLElement | null>(null);
  const impactShakeTimeoutRef = useRef<number | null>(null);
  const [isExitModalOpen, setIsExitModalOpen] = useState(false);
  const [browserCloseHint, setBrowserCloseHint] = useState(false);
  const browserCloseHintTimerRef = useRef<number | null>(null);
  const [isRoundMenuOpen, setIsRoundMenuOpen] = useState(false);
  const [isMediaMuted, setIsMediaMuted] = useState(false);
  const [muteWarningDismissed, setMuteWarningDismissed] = useState(false);
  const [isScreenLocked, setIsScreenLocked] = useState(false);
  const [isUnlockHolding, setIsUnlockHolding] = useState(false);
  const [lockFeedbackPulse, setLockFeedbackPulse] = useState(false);
  const [showRestScrubHint, setShowRestScrubHint] = useState(false);
  const [restScrubOverlay, setRestScrubOverlay] = useState<{
    deltaSec: number;
    remainingSec: number;
  } | null>(null);
  const unlockHoldTimerRef = useRef<number | null>(null);
  const lockPulseTimerRef = useRef<number | null>(null);
  const lastStageTapRef = useRef<{ timeMs: number; x: number; y: number } | null>(null);
  const stageTapStartRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const wasRunningBeforeExitRef = useRef(false);
  const wasRunningBeforeRoundMenuRef = useRef(false);
  const exitDialogRef = useRef<HTMLDivElement | null>(null);
  const roundMenuDialogRef = useRef<HTMLDivElement | null>(null);
  const backBtnRef = useRef<HTMLButtonElement | null>(null);
  const restartBtnRef = useRef<HTMLButtonElement | null>(null);
  const confirmYesBtnRef = useRef<HTMLButtonElement | null>(null);
  const cancelNoBtnRef = useRef<HTMLButtonElement | null>(null);
  const restartRoundBtnRef = useRef<HTMLButtonElement | null>(null);
  const sessionSummary = useMemo(
    () => computeSessionSummary(state.program),
    [state.program],
  );

  const proTrackRef = useRef<HTMLDivElement | null>(null);
  const fillBarRef = useRef<HTMLDivElement | null>(null);
  const fillEdgeRef = useRef<HTMLDivElement | null>(null);
  const pipProgressBarRef = useRef<HTMLDivElement | null>(null);
  const latestFillRef = useRef<number>(fillProgress);
  const restScrubRef = useRef<RestScrubGesture | null>(null);
  const themeRgbRef = useRef<string>(theme.rgb);
  themeRgbRef.current = theme.rgb;
  const isRestScrubActive =
    !isPipMode &&
    !isScreenLocked &&
    state.phase === 'REST' &&
    state.phaseDurationMs > 0 &&
    !isExitModalOpen &&
    !isRoundMenuOpen;

  useEffect(() => {
    return () => {
      if (browserCloseHintTimerRef.current !== null) {
        window.clearTimeout(browserCloseHintTimerRef.current);
      }
      if (unlockHoldTimerRef.current !== null) {
        window.clearTimeout(unlockHoldTimerRef.current);
      }
      if (lockPulseTimerRef.current !== null) {
        window.clearTimeout(lockPulseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    onScreenLockChange?.(isScreenLocked);
  }, [isScreenLocked, onScreenLockChange]);

  useEffect(() => {
    return () => onScreenLockChange?.(false);
  }, [onScreenLockChange]);

  useEffect(() => {
    if (isFinished && isScreenLocked) {
      setIsScreenLocked(false);
      setIsUnlockHolding(false);
    }
  }, [isFinished, isScreenLocked]);

  useEffect(() => {
    if (
      state.phase !== 'REST' ||
      state.isPaused ||
      isScreenLocked ||
      isPipMode ||
      state.phaseDurationMs <= 0
    ) {
      setShowRestScrubHint(false);
      return;
    }
    setShowRestScrubHint(true);
    const id = window.setTimeout(() => {
      setShowRestScrubHint(false);
    }, 3000);
    return () => window.clearTimeout(id);
  }, [isPipMode, isScreenLocked, state.currentRound, state.isPaused, state.phase, state.phaseDurationMs]);

  const pulseLockedBanner = useCallback(() => {
    setLockFeedbackPulse(true);
    if (lockPulseTimerRef.current !== null) {
      window.clearTimeout(lockPulseTimerRef.current);
    }
    lockPulseTimerRef.current = window.setTimeout(() => {
      lockPulseTimerRef.current = null;
      setLockFeedbackPulse(false);
    }, 700);
  }, []);

  const cancelUnlockHold = useCallback(() => {
    if (unlockHoldTimerRef.current !== null) {
      window.clearTimeout(unlockHoldTimerRef.current);
      unlockHoldTimerRef.current = null;
    }
    setIsUnlockHolding(false);
  }, []);

  const startUnlockHold = useCallback(() => {
    if (!isScreenLocked) return;
    cancelUnlockHold();
    setIsUnlockHolding(true);
    unlockHoldTimerRef.current = window.setTimeout(() => {
      unlockHoldTimerRef.current = null;
      setIsUnlockHolding(false);
      setIsScreenLocked(false);
      triggerButtonFeedback('firm');
    }, UNLOCK_HOLD_DURATION_MS);
  }, [cancelUnlockHold, isScreenLocked]);

  const handleOpenExitModal = useCallback(() => {
    const wasRunning = !state.isPaused && state.phase !== 'IDLE' && state.phase !== 'FINISHED';
    wasRunningBeforeExitRef.current = wasRunning;
    if (wasRunning) {
      onPause();
    }
    setBrowserCloseHint(false);
    setIsExitModalOpen(true);
  }, [onPause, state.isPaused, state.phase]);

  const handleCancelExit = useCallback(() => {
    setIsExitModalOpen(false);
    setBrowserCloseHint(false);
    if (wasRunningBeforeExitRef.current) {
      wasRunningBeforeExitRef.current = false;
      onResume();
    }
  }, [onResume]);

  const handleConfirmExit = useCallback(() => {
    wasRunningBeforeExitRef.current = false;
    setIsExitModalOpen(false);
    setBrowserCloseHint(false);
    onConfirmExit();
  }, [onConfirmExit]);

  const handleCloseApp = useCallback(() => {
    wasRunningBeforeExitRef.current = false;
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
      if (browserCloseHintTimerRef.current !== null) {
        window.clearTimeout(browserCloseHintTimerRef.current);
      }
      browserCloseHintTimerRef.current = window.setTimeout(() => {
        browserCloseHintTimerRef.current = null;
        setBrowserCloseHint(false);
      }, 3200);
    }
  }, [onExitApp]);

  const handleOpenRoundMenu = useCallback(() => {
    if (isFinished) {
      onRestartSession(true);
      return;
    }
    const wasRunning = !state.isPaused && state.phase !== 'IDLE' && state.phase !== 'FINISHED';
    wasRunningBeforeRoundMenuRef.current = wasRunning;
    if (wasRunning) {
      onPause();
    }
    setIsRoundMenuOpen(true);
  }, [isFinished, onPause, onRestartSession, state.isPaused, state.phase]);

  const handleCancelRoundMenu = useCallback(() => {
    setIsRoundMenuOpen(false);
    if (wasRunningBeforeRoundMenuRef.current) {
      wasRunningBeforeRoundMenuRef.current = false;
      onResume();
    }
  }, [onResume]);

  const handleRestartCurrentRoundAction = useCallback(() => {
    const shouldResume = wasRunningBeforeRoundMenuRef.current;
    wasRunningBeforeRoundMenuRef.current = false;
    setIsRoundMenuOpen(false);
    onRestartCurrentRound?.(shouldResume);
  }, [onRestartCurrentRound]);

  const handleSkipBackwardAction = useCallback(() => {
    const shouldResume = wasRunningBeforeRoundMenuRef.current;
    wasRunningBeforeRoundMenuRef.current = false;
    setIsRoundMenuOpen(false);
    onSkipBackward?.(shouldResume, true);
  }, [onSkipBackward]);

  const handleSkipForwardAction = useCallback(() => {
    const shouldResume = wasRunningBeforeRoundMenuRef.current;
    wasRunningBeforeRoundMenuRef.current = false;
    setIsRoundMenuOpen(false);
    onSkipForward?.(shouldResume);
  }, [onSkipForward]);

  const handleRestartSessionAction = useCallback(() => {
    const shouldResume = wasRunningBeforeRoundMenuRef.current;
    wasRunningBeforeRoundMenuRef.current = false;
    setIsRoundMenuOpen(false);
    onRestartSession(shouldResume);
  }, [onRestartSession]);

  // Monitor native Android media volume so coaches get a subtle warning if volume is at 0%
  useEffect(() => {
    const checkVolume = () => {
      const pct = getNativeMediaVolumePercent();
      if (pct === null) {
        setIsMediaMuted(false);
        return;
      }
      if (pct === 0) {
        setIsMediaMuted(true);
      } else {
        setIsMediaMuted(false);
        setMuteWarningDismissed(false);
      }
    };

    checkVolume();
    window.addEventListener('focus', checkVolume);
    document.addEventListener('visibilitychange', checkVolume);
    const pollId = getNativeMediaVolumePercent() === null
      ? null
      : window.setInterval(() => {
          if (document.visibilityState === 'visible') checkVolume();
        }, 1500);

    return () => {
      window.removeEventListener('focus', checkVolume);
      document.removeEventListener('visibilitychange', checkVolume);
      if (pollId !== null) {
        window.clearInterval(pollId);
      }
    };
  }, []);

  useNativeBackHandler(
    true,
    () => {
      if (isScreenLocked) {
        pulseLockedBanner();
        return true;
      }
      if (isRoundMenuOpen) {
        handleCancelRoundMenu();
      } else if (isExitModalOpen) {
        handleCancelExit();
      } else if (isFinished) {
        onConfirmExit();
      } else {
        handleOpenExitModal();
      }
      return true;
    },
    30,
  );

  const applyFillProgress = useCallback((p: number) => {
    const clamped = Math.min(1, Math.max(0, p));
    latestFillRef.current = clamped;
    const showEdge = clamped > 0 && clamped < 1;
    const rgb = themeRgbRef.current;

    const bar = fillBarRef.current;
    if (bar) {
      bar.style.setProperty('--fill-pct', `${(clamped * 100).toFixed(3)}%`);
      bar.style.setProperty(
        '--fill-shadow-portrait',
        showEdge ? `0 -4px 24px rgba(${rgb}, 0.65)` : 'none',
      );
      bar.style.setProperty(
        '--fill-shadow-landscape',
        showEdge ? `4px 0 24px rgba(${rgb}, 0.65)` : 'none',
      );
    }
    if (fillEdgeRef.current) {
      fillEdgeRef.current.style.opacity = showEdge ? '1' : '0';
    }
    if (pipProgressBarRef.current) {
      pipProgressBarRef.current.style.transform = `scaleX(${clamped.toFixed(4)})`;
    }
  }, []);

  useLayoutEffect(() => {
    if (!subscribeFillProgress) {
      return;
    }
    return subscribeFillProgress(applyFillProgress);
  }, [applyFillProgress, subscribeFillProgress]);

  useLayoutEffect(() => {
    if (subscribeFillProgress) {
      return;
    }
    applyFillProgress(fillProgress);
  }, [applyFillProgress, fillProgress, subscribeFillProgress]);

  useLayoutEffect(() => {
    applyFillProgress(latestFillRef.current);
  }, [applyFillProgress, isPipMode, isProLayout, proPalette.rgb, theme.rgb]);

  useDialogFocusTrap({
    isOpen: isExitModalOpen,
    containerRef: exitDialogRef,
    initialFocusRef: cancelNoBtnRef,
    fallbackFocusRef: backBtnRef,
    onEscape: handleCancelExit,
  });

  useDialogFocusTrap({
    isOpen: isRoundMenuOpen,
    containerRef: roundMenuDialogRef,
    initialFocusRef: restartRoundBtnRef,
    fallbackFocusRef: restartBtnRef,
    onEscape: handleCancelRoundMenu,
  });

  const clearImpactShake = useCallback(() => {
    if (impactShakeTimeoutRef.current !== null) {
      window.clearTimeout(impactShakeTimeoutRef.current);
      impactShakeTimeoutRef.current = null;
    }
    mainRef.current?.classList.remove(...IMPACT_SHAKE_CLASSES);
  }, []);

  const triggerImpactShake = useCallback(
    (event: SoundImpactEvent) => {
      clearImpactShake();

      const el = mainRef.current;
      if (!el) return;

      const { className, durationMs } = IMPACT_SHAKE_CONFIG[event];
      // Force style/layout flush so consecutive sound impacts replay the CSS shake from frame 0.
      void el.offsetWidth;
      el.classList.add(className);

      impactShakeTimeoutRef.current = window.setTimeout(() => {
        clearImpactShake();
      }, durationMs);
    },
    [clearImpactShake],
  );

  useEffect(() => {
    const unsubscribe = soundEngine.subscribeSoundImpact(
      (event) => {
        if (event === 'START_GONG') {
          setGongRippleKey((prev) => prev + 1);
        }
        triggerImpactShake(event);
      },
      { replayRecentStartGongMs: 400 },
    );

    return () => {
      unsubscribe();
      clearImpactShake();
    };
  }, [clearImpactShake, triggerImpactShake]);

  useEffect(() => {
    if (state.phase === 'IDLE') {
      setGongRippleKey(0);
      clearImpactShake();
    }
  }, [state.phase, clearImpactShake]);

  const onBeginRestScrubRef = useRef(onBeginRestScrub);
  onBeginRestScrubRef.current = onBeginRestScrub;
  const onScrubRestProgressRef = useRef(onScrubRestProgress);
  onScrubRestProgressRef.current = onScrubRestProgress;
  const onEndRestScrubRef = useRef(onEndRestScrub);
  onEndRestScrubRef.current = onEndRestScrub;

  const finishRestScrubGesture = useCallback((pointerId?: number) => {
    const gesture = restScrubRef.current;
    if (!gesture) {
      return;
    }
    if (pointerId !== undefined && gesture.pointerId !== pointerId) {
      return;
    }
    const wasEngaged = gesture.engaged;
    restScrubRef.current = null;
    setRestScrubOverlay(null);
    if (wasEngaged) {
      triggerRestScrubRelease();
      onEndRestScrubRef.current?.();
    }
  }, []);

  useEffect(() => {
    if (!isRestScrubActive && restScrubRef.current) {
      const wasEngaged = restScrubRef.current.engaged;
      restScrubRef.current = null;
      setRestScrubOverlay(null);
      if (wasEngaged) {
        onEndRestScrubRef.current?.();
      }
    }
  }, [isRestScrubActive]);

  // Global window pointer tracking + non-passive touchmove guard so mobile touch drags
  // never break on implicit child pointer capture (lostpointercapture) or browser overscroll.
  useEffect(() => {
    if (!isRestScrubActive) {
      return;
    }

    const onWindowPointerMove = (e: PointerEvent) => {
      const gesture = restScrubRef.current;
      const scrubFn = onScrubRestProgressRef.current;
      if (!gesture || gesture.pointerId !== e.pointerId || !scrubFn) {
        return;
      }

      const rawAxisDelta = gesture.isLandscape
        ? e.clientX - gesture.startX
        : gesture.startY - e.clientY;

      if (!gesture.engaged) {
        if (Math.abs(rawAxisDelta) < REST_SCRUB_DEADZONE_PX) {
          return;
        }
        gesture.engaged = true;
        stageTapStartRef.current = null;
        setShowRestScrubHint(false);
        onBeginRestScrubRef.current?.();
        triggerRestScrubEngage();
      }

      if (e.cancelable) {
        e.preventDefault();
      }

      const effectiveDelta =
        rawAxisDelta > 0
          ? rawAxisDelta - REST_SCRUB_DEADZONE_PX
          : rawAxisDelta + REST_SCRUB_DEADZONE_PX;
      const nextProgress = Math.min(
        1,
        Math.max(0, gesture.startProgress + effectiveDelta / gesture.trackSpan),
      );

      scrubFn(nextProgress);

      const durationMs = gesture.phaseDurationMs;
      const minRemainingMs = Math.min(durationMs, REST_SCRUB_MIN_REMAINING_MS);
      const nextRemainingMs = Math.min(
        durationMs,
        Math.max(minRemainingMs, Math.round((1 - nextProgress) * durationMs)),
      );
      const nextDisplaySec = Math.ceil(nextRemainingMs / 1000);

      if (nextDisplaySec !== gesture.lastEmittedSec) {
        gesture.lastEmittedSec = nextDisplaySec;
        setRestScrubOverlay({
          deltaSec: nextDisplaySec - gesture.initialDisplaySec,
          remainingSec: nextDisplaySec,
        });
        const isBoundary =
          nextRemainingMs <= minRemainingMs || nextRemainingMs >= durationMs;
        triggerRestScrubStep(nextDisplaySec, isBoundary);
      }
    };

    const onWindowPointerEnd = (e: PointerEvent) => {
      finishRestScrubGesture(e.pointerId);
    };

    const mainEl = mainRef.current;
    const onNativeTouchMove = (e: TouchEvent) => {
      if (restScrubRef.current && e.cancelable) {
        e.preventDefault();
      }
    };

    window.addEventListener('pointermove', onWindowPointerMove, { passive: false });
    window.addEventListener('pointerup', onWindowPointerEnd);
    window.addEventListener('pointercancel', onWindowPointerEnd);
    mainEl?.addEventListener('touchmove', onNativeTouchMove, { passive: false });

    return () => {
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerEnd);
      window.removeEventListener('pointercancel', onWindowPointerEnd);
      mainEl?.removeEventListener('touchmove', onNativeTouchMove);
    };
  }, [finishRestScrubGesture, isRestScrubActive]);

  const handleMainPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          'button, [role="button"], [role="dialog"], a[href], header, footer',
        )
      ) {
        return;
      }

      if (isScreenLocked) {
        pulseLockedBanner();
        return;
      }

      if (!isPipMode && !isFinished && !isExitModalOpen && !isRoundMenuOpen) {
        stageTapStartRef.current = {
          pointerId: e.pointerId,
          x: e.clientX,
          y: e.clientY,
        };
      }

      if (!isRestScrubActive || !onScrubRestProgressRef.current) {
        return;
      }
      if (restScrubRef.current && restScrubRef.current.pointerId !== e.pointerId) {
        return;
      }

      const trackEl = isProLayout ? proTrackRef.current : mainRef.current;
      const rect = trackEl?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) {
        return;
      }

      const isLandscape =
        typeof window !== 'undefined' && typeof window.matchMedia === 'function'
          ? window.matchMedia('(orientation: landscape)').matches
          : rect.width > rect.height;
      const trackSpan = Math.max(120, isLandscape ? rect.width : rect.height);
      const startProgress = latestFillRef.current;
      const initialRemainingMs = Math.round((1 - startProgress) * state.phaseDurationMs);
      const initialDisplaySec = Math.ceil(
        Math.max(REST_SCRUB_MIN_REMAINING_MS, initialRemainingMs) / 1000,
      );

      restScrubRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startProgress,
        trackSpan,
        phaseDurationMs: state.phaseDurationMs,
        isLandscape,
        engaged: false,
        initialDisplaySec,
        lastEmittedSec: initialDisplaySec,
      };
    },
    [
      isExitModalOpen,
      isFinished,
      isPipMode,
      isProLayout,
      isRestScrubActive,
      isRoundMenuOpen,
      isScreenLocked,
      pulseLockedBanner,
      state.phaseDurationMs,
    ],
  );

  const handleMainPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const start = stageTapStartRef.current;
      if (!start || start.pointerId !== e.pointerId) {
        return;
      }
      stageTapStartRef.current = null;
      if (isScreenLocked || isFinished || isPipMode || isExitModalOpen || isRoundMenuOpen) {
        return;
      }
      const drift = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      if (drift > 16) {
        lastStageTapRef.current = null;
        return;
      }
      const now = Date.now();
      const prev = lastStageTapRef.current;
      if (
        prev &&
        now - prev.timeMs <= DOUBLE_TAP_MAX_DELAY_MS &&
        Math.hypot(e.clientX - prev.x, e.clientY - prev.y) <= DOUBLE_TAP_MAX_DRIFT_PX
      ) {
        lastStageTapRef.current = null;
        soundEngine.unlock();
        triggerButtonFeedback('firm');
        onTogglePause();
      } else {
        lastStageTapRef.current = { timeMs: now, x: e.clientX, y: e.clientY };
      }
    },
    [isExitModalOpen, isFinished, isPipMode, isRoundMenuOpen, isScreenLocked, onTogglePause],
  );

  useEffect(() => {
    if (isExitModalOpen || isRoundMenuOpen) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (e.repeat) return;
        e.preventDefault();
        if (isScreenLocked) {
          pulseLockedBanner();
          return;
        }
        if (isFinished) {
          onConfirmExit();
        } else {
          handleOpenExitModal();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleOpenExitModal,
    isExitModalOpen,
    isFinished,
    isRoundMenuOpen,
    isScreenLocked,
    onConfirmExit,
    pulseLockedBanner,
  ]);

  if (isPipMode) {
    const pipAccentHex = activeAccentHex;
    const pipAccentRgb = activeAccentRgb;
    const pipLabel = state.isPaused ? 'IN PAUSA' : phaseBannerLabel;

    return (
      <main
        ref={mainRef}
        className="relative flex h-[100dvh] w-screen flex-col items-center justify-between overflow-hidden bg-black px-3 py-2 text-white select-none"
        style={{
          background: `radial-gradient(circle at 50% 58%, rgba(${pipAccentRgb}, 0.28) 0%, rgba(${pipAccentRgb}, 0.08) 54%, #000000 100%)`,
          border: `1.5px solid rgba(${pipAccentRgb}, 0.55)`,
        }}
        data-testid="pip-timer-display"
      >
        <div className="flex w-full items-center justify-between gap-1.5 text-[11px] font-extrabold tracking-[0.12em] uppercase">
          <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-white/95">
            {isLogoLayout ? (
              <DojoLogoMark
                variant={logoVariant}
                fraction={latestFillRef.current}
                className="h-4 w-4 shrink-0 rounded"
              />
            ) : (
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{
                  backgroundColor: pipAccentHex,
                  boxShadow: `0 0 8px ${pipAccentHex}`,
                }}
                aria-hidden="true"
              />
            )}
            <span className="truncate">{pipLabel}</span>
          </span>
          <span
            className="tabular-digits shrink-0 font-bold"
            style={{ color: pipAccentHex }}
          >
            R {state.currentRound}/{state.program.rounds}
            {hasRepeats ? ` • ${cycleCounterText}` : ''}
          </span>
        </div>

        <div
          className={`font-timer tabular-digits timer-digits-luminescent flex flex-1 items-center justify-center font-extrabold leading-none tracking-[-0.02em] text-white ${
            state.isPaused ? 'animate-paused-blink' : ''
          }`}
          style={{
            fontSize:
              proClock.minutes.length >= 3
                ? 'clamp(1.6rem, min(22vw, 46dvh), 4.5rem)'
                : 'clamp(1.9rem, min(28vw, 52dvh), 5.4rem)',
            ['--digit-stroke' as string]: '2px',
          }}
          role="timer"
          aria-label={`Tempo rimanente ${proClock.minutes} minuti e ${proClock.seconds} secondi`}
        >
          <span>{proClock.minutes}</span>
          <span className="mx-0.5 -translate-y-[0.04em] opacity-95">:</span>
          <span>{proClock.seconds}</span>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15" aria-hidden="true">
          <div
            ref={pipProgressBarRef}
            className="h-full w-full origin-left will-change-transform"
            style={{
              backgroundColor: pipAccentHex,
              boxShadow: `0 0 10px rgba(${pipAccentRgb}, 0.65)`,
              transform: `scaleX(${Math.min(1, Math.max(0, latestFillRef.current)).toFixed(4)})`,
            }}
          />
        </div>
      </main>
    );
  }

  return (
    <main
      ref={mainRef}
      onPointerDown={handleMainPointerDown}
      onPointerUp={handleMainPointerUp}
      onPointerCancel={() => {
        stageTapStartRef.current = null;
      }}
      style={isRestScrubActive ? { touchAction: 'none' } : undefined}
      className={
        isProLayout
          ? 'font-timer-pro relative flex h-[100dvh] w-screen flex-col items-center justify-between overflow-hidden bg-black text-white'
          : 'relative flex h-[100dvh] w-screen flex-col items-center justify-between overflow-hidden bg-black pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] landscape:pl-[max(1.25rem,env(safe-area-inset-left,0px))] landscape:pr-[max(1.25rem,env(safe-area-inset-right,0px))] pt-[max(0.375rem,calc(env(safe-area-inset-top,0px)+0.25rem))] pb-[calc(env(safe-area-inset-bottom,0px)+1rem+1dvh)] text-white sm:pt-[max(0.625rem,calc(env(safe-area-inset-top,0px)+0.375rem))] sm:pb-[calc(1.5rem+1dvh)] [@media(orientation:landscape)_and_(max-height:520px)]:pt-[max(0.25rem,calc(env(safe-area-inset-top,0px)+0.25rem))] [@media(orientation:landscape)_and_(max-height:520px)]:pb-[calc(env(safe-area-inset-bottom,0px)+0.5rem)]'
      }
    >
      {/* 1. Full-Screen Background Progress Bar / Altimeter with user backgroundOpacity (default 20%) */}
      {isProLayout ? (
        <>
          <div
            ref={proTrackRef}
            className="pointer-events-none absolute inset-x-0 top-0 bottom-[calc(88px+env(safe-area-inset-bottom,0px))] sm:bottom-[calc(104px+env(safe-area-inset-bottom,0px))] landscape:bottom-[calc(68px+env(safe-area-inset-bottom,0px))] [@media(orientation:landscape)_and_(max-height:520px)]:bottom-[calc(58px+env(safe-area-inset-bottom,0px))] z-0 overflow-hidden bg-black"
            aria-hidden="true"
          >
            <div
              ref={fillBarRef}
              className="timer-altimeter-bar"
              style={{
                backgroundColor: `rgba(${proPalette.rgb}, ${bgOpacityAlpha})`,
              }}
            >
              <div ref={fillEdgeRef} className="pointer-events-none absolute inset-0">
                {/* Portrait top horizon line + left/right 22x4px index tabs */}
                <div className="landscape:hidden">
                  <div
                    className="absolute top-0 right-0 left-0 h-[1.5px]"
                    style={{
                      backgroundColor: `rgba(${proPalette.rgb}, 0.85)`,
                      boxShadow: `0 0 14px rgba(${proPalette.rgb}, 0.55)`,
                    }}
                  />
                  <div
                    className="absolute top-[-2px] left-0 h-[4px] w-[22px] rounded-r-full"
                    style={{
                      backgroundColor: proPalette.hex,
                      boxShadow: `0 0 12px ${proPalette.hex}`,
                    }}
                  />
                  <div
                    className="absolute top-[-2px] right-0 h-[4px] w-[22px] rounded-l-full"
                    style={{
                      backgroundColor: proPalette.hex,
                      boxShadow: `0 0 12px ${proPalette.hex}`,
                    }}
                  />
                </div>
                {/* Landscape vertical edge line + top/bottom 4x22px index tabs */}
                <div className="hidden landscape:block">
                  <div
                    className="absolute top-0 right-0 bottom-0 w-[1.5px]"
                    style={{
                      backgroundColor: `rgba(${proPalette.rgb}, 0.85)`,
                      boxShadow: `0 0 14px rgba(${proPalette.rgb}, 0.55)`,
                    }}
                  />
                  <div
                    className="absolute top-0 right-[-2px] h-[22px] w-[4px] rounded-b-full"
                    style={{
                      backgroundColor: proPalette.hex,
                      boxShadow: `0 0 12px ${proPalette.hex}`,
                    }}
                  />
                  <div
                    className="absolute right-[-2px] bottom-0 h-[22px] w-[4px] rounded-t-full"
                    style={{
                      backgroundColor: proPalette.hex,
                      boxShadow: `0 0 12px ${proPalette.hex}`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
          <div className="timer-pro-ticks-left landscape:hidden" aria-hidden="true" />
          <div className="timer-pro-ticks-right landscape:hidden" aria-hidden="true" />
          <div className="timer-pro-ticks-top hidden landscape:block" aria-hidden="true" />
          <div className="timer-pro-ticks-bottom hidden landscape:block" aria-hidden="true" />
        </>
      ) : isLogoLayout ? (
        <div
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-black"
          style={{
            background: `radial-gradient(circle at 50% 50%, rgba(${logoPalette.accentRgb}, ${(Number(bgOpacityAlpha) * 0.34).toFixed(3)}) 0%, rgba(${logoPalette.accentRgb}, ${(Number(bgOpacityAlpha) * 0.1).toFixed(3)}) 44%, #000000 78%)`,
          }}
          aria-hidden="true"
        />
      ) : (
        <div
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-black"
          aria-hidden="true"
        >
          <ClassicWaveBackground
            rgb={theme.rgb}
            opacity={Number(bgOpacityAlpha)}
            fillProgress={fillProgress}
            isPaused={state.isPaused}
            subscribeFillProgress={subscribeFillProgress}
          />
        </div>
      )}

      {/* 1a. Cinematic Gong Strike Video Backdrop (random Karateka / Judoka / Sumotori) */}
      <GongVideoBackdrop
        isPaused={state.isPaused}
        isFinished={isFinished}
        onActiveChange={setIsGongVideoActive}
      />

      {/* 1b. Hajime Gong Concentric Wave Ripple (Proposta A) */}
      <GongRippleOverlay
        triggerKey={gongRippleKey}
        hex={activeAccentHex}
        rgb={activeAccentRgb}
      />

      {/* 2. Top Bar */}
      {isProLayout ? (
        <header className="relative z-30 flex w-full shrink-0 flex-col pt-[max(0.375rem,calc(env(safe-area-inset-top,0px)+0.25rem))] pl-[max(14px,env(safe-area-inset-left,0px))] pr-[max(14px,env(safe-area-inset-right,0px))] sm:pt-[max(0.625rem,calc(env(safe-area-inset-top,0px)+0.375rem))] sm:pl-[max(20px,env(safe-area-inset-left,0px))] sm:pr-[max(20px,env(safe-area-inset-right,0px))] landscape:pt-[max(0.375rem,calc(env(safe-area-inset-top,0px)+0.25rem))]">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:gap-2">
            <div className="flex items-center gap-1.5 justify-self-start">
              <button
                ref={backBtnRef}
                type="button"
                disabled={isScreenLocked}
                onClick={handleOpenExitModal}
                aria-label="Torna alle impostazioni"
                title="Torna alle impostazioni (Esc)"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-[rgba(5,5,5,0.72)] text-white transition-colors hover:border-white/50 hover:bg-neutral-900 active:scale-95 disabled:pointer-events-none disabled:opacity-30 sm:h-[44px] sm:w-[44px] landscape:h-10 landscape:w-10 [@media(orientation:landscape)_and_(max-height:520px)]:h-9 [@media(orientation:landscape)_and_(max-height:520px)]:w-9 cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              {!isFinished && (
                <button
                  type="button"
                  onClick={() => {
                    if (isScreenLocked) {
                      pulseLockedBanner();
                    } else {
                      triggerButtonFeedback('firm');
                      setIsScreenLocked(true);
                    }
                  }}
                  aria-pressed={isScreenLocked}
                  aria-label={isScreenLocked ? 'Schermo bloccato' : 'Blocca schermo tatami'}
                  title={isScreenLocked ? 'Tieni premuto in basso per sbloccare' : 'Blocco Tatami anti-tocco'}
                  className={`flex h-10 w-10 items-center justify-center rounded-full border transition-all active:scale-95 sm:h-[44px] sm:w-[44px] landscape:h-10 landscape:w-10 [@media(orientation:landscape)_and_(max-height:520px)]:h-9 [@media(orientation:landscape)_and_(max-height:520px)]:w-9 cursor-pointer ${
                    isScreenLocked
                      ? 'border-amber-400/75 bg-amber-500/20 text-amber-300'
                      : 'border-white/20 bg-[rgba(5,5,5,0.72)] text-slate-300 hover:border-white/50 hover:text-white'
                  }`}
                >
                  {isScreenLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
                </button>
              )}
            </div>

            <div className="justify-self-center">
              {/* Portrait ROUND Pill */}
              <div className="flex h-10 items-center whitespace-nowrap rounded-full border border-white/20 bg-black/38 px-3.5 text-[15px] font-bold leading-none tracking-[0.03em] sm:h-[44px] sm:px-5 sm:text-[19px] landscape:hidden">
                <span>ROUND&nbsp;</span>
                <span
                  className="tabular-digits transition-colors duration-200"
                  style={{ color: proPalette.hex }}
                >
                  {state.currentRound} / {state.program.rounds}
                </span>
                {hasRepeats && (
                  <>
                    <span className="mx-2 h-3.5 w-px bg-white/20" aria-hidden="true" />
                    <span
                      className="tabular-digits inline-flex items-center gap-1 text-[13px] font-bold text-white/90 sm:text-[15px]"
                      aria-label={
                        repeatCount === INFINITE_REPEAT_COUNT
                          ? `Ciclo ${currentCycle} infinito`
                          : `Ciclo ${currentCycle} di ${repeatCount}`
                      }
                    >
                      <Repeat className="h-3.5 w-3.5 shrink-0 opacity-85" style={{ color: proPalette.hex }} />
                      <span>{cycleCounterText}</span>
                    </span>
                  </>
                )}
              </div>

              {/* Landscape Unified Capsule: Dot + Phase | ROUND X / Y */}
              <div className="hidden h-10 items-center justify-center gap-3 whitespace-nowrap rounded-full border border-white/20 bg-black/45 px-4 text-sm font-bold leading-none sm:text-base landscape:inline-flex [@media(orientation:landscape)_and_(max-height:520px)]:h-9 [@media(orientation:landscape)_and_(max-height:520px)]:px-3.5 [@media(orientation:landscape)_and_(max-height:520px)]:text-xs">
                <span className="inline-flex items-center gap-2.5" aria-live="polite">
                  <span
                    className="h-[10px] w-[10px] shrink-0 rounded-full transition-colors duration-200"
                    style={{
                      backgroundColor: proPalette.hex,
                      boxShadow: `0 0 12px ${proPalette.hex}`,
                    }}
                    aria-hidden="true"
                  />
                  <span className="max-w-[34vw] truncate tracking-[0.18em] text-white uppercase">
                    {phaseBannerLabel}
                  </span>
                </span>
                <span className="h-4 w-px bg-white/20" aria-hidden="true" />
                <span className="inline-flex items-center">
                  <span>ROUND&nbsp;</span>
                  <span
                    className="tabular-digits transition-colors duration-200"
                    style={{ color: proPalette.hex }}
                  >
                    {state.currentRound} / {state.program.rounds}
                  </span>
                </span>
                {hasRepeats && (
                  <>
                    <span className="h-4 w-px bg-white/20" aria-hidden="true" />
                    <span
                      className="tabular-digits inline-flex items-center gap-1 text-white/90"
                      aria-label={
                        repeatCount === INFINITE_REPEAT_COUNT
                          ? `Ciclo ${currentCycle} infinito`
                          : `Ciclo ${currentCycle} di ${repeatCount}`
                      }
                    >
                      <Repeat className="h-3.5 w-3.5 shrink-0 opacity-85" style={{ color: proPalette.hex }} />
                      <span>{cycleCounterText}</span>
                    </span>
                  </>
                )}
              </div>
            </div>

            <div
              className="tabular-digits pointer-events-none flex h-10 items-center justify-center justify-self-end whitespace-nowrap rounded-full border border-white/20 bg-black/38 px-3 text-[15px] font-bold leading-none sm:h-[44px] sm:px-4 sm:text-[19px] landscape:h-10 landscape:bg-black/45 landscape:px-3.5 landscape:text-sm sm:landscape:text-base [@media(orientation:landscape)_and_(max-height:520px)]:h-9 [@media(orientation:landscape)_and_(max-height:520px)]:px-3 [@media(orientation:landscape)_and_(max-height:520px)]:text-xs"
              aria-label={`Ora attuale ${currentTime}`}
            >
              {currentTime}
            </div>
          </div>

          {/* Portrait Phase Pill Centered Below Top Row */}
          <div className="mt-2.5 flex h-[32px] max-w-[88vw] items-center gap-2.5 self-center whitespace-nowrap rounded-full border border-white/16 bg-black/38 pr-4 pl-3.5 text-[13px] font-bold leading-none tracking-[0.18em] text-white uppercase sm:mt-3 sm:h-[34px] sm:gap-3 sm:pr-5 sm:pl-4 sm:text-[15px] sm:tracking-[0.22em] landscape:hidden">
            <span
              className="h-[11px] w-[11px] shrink-0 rounded-full transition-colors duration-200"
              style={{
                backgroundColor: proPalette.hex,
                boxShadow: `0 0 12px ${proPalette.hex}`,
              }}
              aria-hidden="true"
            />
            <span className="truncate" aria-live="polite">
              {phaseBannerLabel}
            </span>
          </div>
        </header>
      ) : (
        <header className="relative z-30 grid w-full max-w-4xl landscape:max-w-none shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="flex items-center gap-1.5 justify-self-start">
            <button
              ref={backBtnRef}
              type="button"
              disabled={isScreenLocked}
              onClick={handleOpenExitModal}
              aria-label="Torna alle impostazioni"
              title="Torna alle impostazioni (Esc)"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/90 text-white shadow-lg transition-all hover:border-white/50 hover:bg-neutral-900 active:scale-95 disabled:pointer-events-none disabled:opacity-30 sm:h-11 sm:w-11 [@media(orientation:landscape)_and_(max-height:520px)]:h-9 [@media(orientation:landscape)_and_(max-height:520px)]:w-9 cursor-pointer"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            {!isFinished && (
              <button
                type="button"
                onClick={() => {
                  if (isScreenLocked) {
                    pulseLockedBanner();
                  } else {
                    triggerButtonFeedback('firm');
                    setIsScreenLocked(true);
                  }
                }}
                aria-pressed={isScreenLocked}
                aria-label={isScreenLocked ? 'Schermo bloccato' : 'Blocca schermo tatami'}
                title={isScreenLocked ? 'Tieni premuto in basso per sbloccare' : 'Blocco Tatami anti-tocco'}
                className={`flex h-10 w-10 items-center justify-center rounded-full border shadow-lg transition-all active:scale-95 sm:h-11 sm:w-11 [@media(orientation:landscape)_and_(max-height:520px)]:h-9 [@media(orientation:landscape)_and_(max-height:520px)]:w-9 cursor-pointer ${
                  isScreenLocked
                    ? 'border-amber-400/75 bg-amber-500/20 text-amber-300'
                    : 'border-white/25 bg-black/90 text-slate-300 hover:border-white/50 hover:text-white'
                }`}
              >
                {isScreenLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
              </button>
            )}
          </div>

          <div className="flex items-center justify-center gap-2 justify-self-center sm:gap-3">
            <div className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-white/25 bg-black/90 px-3.5 text-sm font-extrabold leading-none shadow-lg sm:h-11 sm:px-4 sm:text-base [@media(orientation:landscape)_and_(max-height:520px)]:h-9 [@media(orientation:landscape)_and_(max-height:520px)]:px-3 [@media(orientation:landscape)_and_(max-height:520px)]:text-xs">
              <span className="tracking-[0.08em] text-white uppercase">ROUND</span>
              <span
                className="tabular-digits tracking-[0.04em] transition-colors duration-300"
                style={{
                  color: activeAccentHex,
                  textShadow: `0 0 10px rgba(${activeAccentRgb}, 0.4)`,
                }}
              >
                {state.currentRound} / {state.program.rounds}
              </span>
              {hasRepeats && (
                <>
                  <span className="mx-1 h-3.5 w-px bg-white/25" aria-hidden="true" />
                  <span
                    className="tabular-digits inline-flex items-center gap-1 text-xs font-extrabold text-white/90 sm:text-sm"
                    aria-label={
                      repeatCount === INFINITE_REPEAT_COUNT
                        ? `Ciclo ${currentCycle} infinito`
                        : `Ciclo ${currentCycle} di ${repeatCount}`
                    }
                  >
                    <Repeat className="h-3.5 w-3.5 shrink-0" style={{ color: activeAccentHex }} />
                    <span>{cycleCounterText}</span>
                  </span>
                </>
              )}
            </div>

            <div
              className="hidden h-10 items-center justify-center whitespace-nowrap rounded-full border-2 bg-black/90 px-4 text-sm font-extrabold leading-none shadow-lg landscape:inline-flex sm:h-11 sm:px-5 sm:text-base [@media(orientation:landscape)_and_(max-height:520px)]:h-9 [@media(orientation:landscape)_and_(max-height:520px)]:px-3.5 [@media(orientation:landscape)_and_(max-height:520px)]:text-xs"
              style={{
                borderColor: `rgba(${activeAccentRgb}, 0.65)`,
                boxShadow: `0 0 18px rgba(${activeAccentRgb}, 0.25), 0 6px 20px rgba(0, 0, 0, 0.85)`,
              }}
              aria-live="polite"
            >
              <span
                className="max-w-[34vw] truncate tracking-[0.16em] text-white uppercase"
                style={{
                  textShadow: `0 0 12px rgba(${activeAccentRgb}, 0.45)`,
                }}
              >
                {phaseBannerLabel}
              </span>
            </div>
          </div>

          <div
            className="font-timer tabular-digits pointer-events-none inline-flex h-10 items-center justify-center justify-self-end whitespace-nowrap rounded-full border border-white/25 bg-black/90 px-3 text-sm font-extrabold leading-none tracking-[0.05em] text-white shadow-lg sm:h-11 sm:px-3.5 sm:text-base [@media(orientation:landscape)_and_(max-height:520px)]:h-9 [@media(orientation:landscape)_and_(max-height:520px)]:px-2.5 [@media(orientation:landscape)_and_(max-height:520px)]:text-xs"
            aria-label={`Ora attuale ${currentTime}`}
          >
            {currentTime}
          </div>
        </header>
      )}

      {/* 2b. Subtle Zero-Volume Android Warning OR In-Session Audio Muted Pill */}
      {isAudioMuted && !isFinished ? (
        <button
          type="button"
          disabled={isScreenLocked}
          onClick={() => onToggleAudioMute?.()}
          aria-label="Audio disattivato — tocca per riattivare"
          className="relative z-30 mt-2 inline-flex max-w-[92vw] items-center gap-2 rounded-full border border-red-400/55 bg-black/88 px-3.5 py-1.5 text-[11px] font-extrabold tracking-[0.08em] text-red-300 shadow-lg uppercase transition-colors hover:border-red-300 disabled:pointer-events-none disabled:opacity-50 sm:text-xs cursor-pointer"
        >
          <VolumeX className="h-3.5 w-3.5 shrink-0 text-red-400" />
          <span className="truncate">AUDIO MUTO • TOCCA PER RIATTIVARE</span>
        </button>
      ) : (
        isMediaMuted &&
        !muteWarningDismissed &&
        !isFinished && (
          <div
            role="status"
            aria-live="polite"
            className="relative z-30 mt-2 inline-flex max-w-[92vw] items-center gap-2 rounded-full border border-amber-400/55 bg-black/88 px-3.5 py-1.5 text-[11px] font-extrabold tracking-[0.06em] text-amber-300 shadow-lg uppercase sm:text-xs"
          >
            <VolumeX className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="truncate">
              {volumeKeyTogglePauseEnabled
                ? 'Volume media a 0 — alzalo dal menu rapido (tasti volume = pausa)'
                : 'Volume media a 0 — alza per sentire il gong'}
            </span>
            <button
              type="button"
              onClick={() => setMuteWarningDismissed(true)}
              aria-label="Chiudi avviso volume"
              className="ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-amber-200/80 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )
      )}

      {/* 3. Modalità 1 (Classic) vs Modalità 2 (Scoreboard Pro) vs Modalità 3 (Logo SVG) */}
      <div
        className="relative z-10 flex min-h-0 w-full flex-1 flex-col items-center transition-opacity ease-out"
        style={{
          opacity: isGongVideoActive ? 0.1 : 1,
          transitionDuration: isGongVideoActive ? '200ms' : '380ms',
        }}
      >
        {isProLayout ? (
          <UltraModernTimerDisplay state={state} palette={proPalette} digitScale={digitScale} />
        ) : isLogoLayout ? (
          <LogoTimerDisplay
            state={state}
            palette={logoPalette}
            digitScale={digitScale}
            fillProgress={fillProgress}
            subscribeFillProgress={subscribeFillProgress}
          />
        ) : (
          <CircularTimerDisplay
            state={state}
            theme={theme}
            digitScale={digitScale}
            fillProgress={fillProgress}
            subscribeFillProgress={subscribeFillProgress}
          />
        )}
      </div>

      {/* 3b. REST Scrub Hint & Live Scrub Delta Feedback Badge */}
      {restScrubOverlay !== null ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-[calc(104px+env(safe-area-inset-bottom,0px))] left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-cyan-400/75 bg-black/92 px-4 py-1.5 text-xs font-extrabold tracking-[0.1em] text-white uppercase shadow-[0_0_24px_rgba(0,229,255,0.35)] landscape:bottom-[calc(78px+env(safe-area-inset-bottom,0px))]"
        >
          <span className="tabular-digits text-cyan-300">
            {restScrubOverlay.deltaSec > 0
              ? `+${restScrubOverlay.deltaSec}s`
              : `${restScrubOverlay.deltaSec}s`}
          </span>
          <span className="mx-2 text-white/35">•</span>
          <span className="tabular-digits">{formatMMSS(restScrubOverlay.remainingSec)}</span>
        </div>
      ) : (
        showRestScrubHint &&
        state.phase === 'REST' &&
        !state.isPaused &&
        !isScreenLocked && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none fixed bottom-[calc(104px+env(safe-area-inset-bottom,0px))] left-1/2 z-30 inline-flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-cyan-400/45 bg-black/82 px-3.5 py-1.5 text-[11px] font-bold tracking-[0.06em] text-cyan-200 shadow-lg backdrop-blur-[2px] landscape:bottom-[calc(76px+env(safe-area-inset-bottom,0px))]"
          >
            <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-cyan-300 landscape:hidden" />
            <ArrowLeftRight className="hidden h-3.5 w-3.5 shrink-0 text-cyan-300 landscape:block" />
            <span>Scorri per regolare il recupero</span>
          </div>
        )
      )}

      {/* 4. Pause 50% Dimming Veil (preserves active phase color underneath) */}
      {state.isPaused && (
        <div
          className="pointer-events-none absolute inset-0 z-20 bg-black/50 transition-opacity duration-200"
          aria-hidden="true"
        />
      )}

      {/* 5. Prominent Central Play Button + Quick Style / Mute Tools while Paused */}
      {state.isPaused && !isScreenLocked && !isExitModalOpen && !isRoundMenuOpen && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[35] flex flex-col items-center justify-end gap-3 pb-[calc(env(safe-area-inset-bottom,0px)+6.5rem)] sm:pb-[calc(env(safe-area-inset-bottom,0px)+8rem)] landscape:flex-row landscape:gap-3 landscape:pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] landscape:left-24 landscape:right-24">
          <button
            type="button"
            onClick={onTogglePause}
            aria-label="Riprendi timer"
            className="pointer-events-auto flex h-20 w-20 shrink-0 items-center justify-center rounded-full border-2 border-white/85 bg-black/80 text-white shadow-[0_0_44px_rgba(0,0,0,0.9)] backdrop-blur-[2px] transition-transform hover:scale-105 active:scale-95 sm:h-24 sm:w-24 landscape:order-2 [@media(orientation:landscape)_and_(max-height:520px)]:h-16 [@media(orientation:landscape)_and_(max-height:520px)]:w-16 cursor-pointer"
          >
            <Play className="h-10 w-10 translate-x-1 stroke-[2.2] text-white sm:h-12 sm:w-12 [@media(orientation:landscape)_and_(max-height:520px)]:h-8 [@media(orientation:landscape)_and_(max-height:520px)]:w-8" />
          </button>

          {(onCycleTimerLayout || onToggleAudioMute) && (
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 px-4 landscape:contents">
              {onCycleTimerLayout && (
                <button
                  type="button"
                  onClick={onCycleTimerLayout}
                  aria-label={`Cambia stile timer (attuale ${LAYOUT_SHORT_LABELS[timerLayout]})`}
                  className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-full border border-white/30 bg-black/82 px-4 text-xs font-extrabold tracking-[0.08em] text-white uppercase shadow-xl backdrop-blur-xs transition-colors hover:border-white/60 active:scale-95 cursor-pointer"
                >
                  <Layers className="h-4 w-4 shrink-0" style={{ color: activeAccentHex }} />
                  <span>{LAYOUT_SHORT_LABELS[timerLayout]}</span>
                </button>
              )}
              {onToggleAudioMute && (
                <button
                  type="button"
                  onClick={onToggleAudioMute}
                  aria-pressed={isAudioMuted}
                  aria-label={isAudioMuted ? 'Riattiva audio timer' : 'Silenzia audio timer'}
                  className={`inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-full border px-4 text-xs landscape:order-3 font-extrabold tracking-[0.08em] uppercase shadow-xl backdrop-blur-xs transition-colors active:scale-95 cursor-pointer ${
                    isAudioMuted
                      ? 'border-red-400/70 bg-red-950/85 text-red-200'
                      : 'border-white/30 bg-black/82 text-white hover:border-white/60'
                  }`}
                >
                  {isAudioMuted ? (
                    <>
                      <VolumeX className="h-4 w-4 shrink-0 text-red-400" />
                      <span>MUTO</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-4 w-4 shrink-0" style={{ color: activeAccentHex }} />
                      <span>AUDIO ON</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* 5b. Finished Session Completion Summary Overlay (SOREMADE / FINE SESSIONE) */}
      {isFinished && !isExitModalOpen && (
        <div
          className="fixed inset-0 z-40 flex h-[100dvh] w-screen flex-col overflow-hidden bg-black/72 pt-[max(0.75rem,calc(env(safe-area-inset-top,0px)+0.5rem))] pb-[max(0.75rem,calc(env(safe-area-inset-bottom,0px)+0.5rem))] pl-[max(1.25rem,env(safe-area-inset-left,0px))] pr-[max(1.25rem,env(safe-area-inset-right,0px))] backdrop-blur-[2px] sm:px-8 sm:py-6 [@media(orientation:landscape)_and_(max-height:520px)]:pt-[max(0.375rem,calc(env(safe-area-inset-top,0px)+0.25rem))] [@media(orientation:landscape)_and_(max-height:520px)]:pb-[max(0.375rem,calc(env(safe-area-inset-bottom,0px)+0.25rem))]"
          data-testid="session-finished-summary"
        >
          {/* Optical centering counterweight matching bottom footer height */}
          <div
            className="h-[56px] shrink-0 [@media(orientation:landscape)_and_(max-height:520px)]:hidden"
            aria-hidden="true"
          />

          <div className="dojo-scroll flex min-h-0 flex-1 overflow-y-auto py-2">
            <div
              className="my-auto mx-auto flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl border-2 bg-neutral-950/95 p-6 text-center text-white shadow-2xl sm:p-7 [@media(orientation:landscape)_and_(max-height:520px)]:gap-3 [@media(orientation:landscape)_and_(max-height:520px)]:p-4"
              style={{
                borderColor: `rgba(${activeAccentRgb}, 0.65)`,
                boxShadow: `0 0 42px rgba(${activeAccentRgb}, 0.25), 0 18px 40px rgba(0, 0, 0, 0.9)`,
              }}
            >
              <div className="flex flex-col items-center gap-1.5">
                <CheckCircle2
                  className="h-10 w-10 [@media(orientation:landscape)_and_(max-height:520px)]:h-8 [@media(orientation:landscape)_and_(max-height:520px)]:w-8"
                  style={{ color: activeAccentHex }}
                />
                <h2
                  className="text-2xl font-extrabold tracking-[0.14em] uppercase sm:text-3xl [@media(orientation:landscape)_and_(max-height:520px)]:text-xl"
                  style={{ color: activeAccentHex }}
                >
                  {phaseBannerLabel}
                </h2>
                <p className="max-w-full truncate text-xs font-bold tracking-[0.1em] text-slate-300 uppercase sm:text-sm">
                  {state.program.name}
                </p>
              </div>

              <div className="grid w-full grid-cols-2 gap-2.5">
                <div className="flex flex-col items-center rounded-2xl border border-white/12 bg-black/80 px-3 py-2.5">
                  <span className="text-[10px] font-bold tracking-[0.12em] text-slate-400 uppercase">
                    ROUND PROGRAMMATI
                  </span>
                  <span className="tabular-digits mt-0.5 text-lg font-extrabold text-white sm:text-xl">
                    {sessionSummary.rounds}
                    {sessionSummary.cycles > 1 && (
                      <span className="ml-1 text-xs font-bold text-slate-400">
                        ({sessionSummary.cycles}×{sessionSummary.roundsPerCycle})
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex flex-col items-center rounded-2xl border border-white/12 bg-black/80 px-3 py-2.5">
                  <span className="text-[10px] font-bold tracking-[0.12em] text-slate-400 uppercase">
                    DURATA PROGRAMMATA
                  </span>
                  <span className="tabular-digits mt-0.5 text-lg font-extrabold text-white sm:text-xl">
                    {formatDurationHuman(sessionSummary.totalSessionSeconds)}
                  </span>
                </div>
              </div>

              <div className="mt-1 flex w-full flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => onRestartSession(true)}
                  className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full text-sm font-extrabold tracking-[0.14em] text-black uppercase transition-transform hover:brightness-110 active:scale-[0.98] cursor-pointer"
                  style={{ backgroundColor: activeAccentHex }}
                >
                  <RefreshCw className="h-4 w-4 stroke-[2.6]" />
                  <span>RIPARTI</span>
                </button>

                <button
                  type="button"
                  onClick={onConfirmExit}
                  className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full border-2 border-white/25 bg-black px-4 text-xs font-extrabold tracking-[0.12em] text-white uppercase transition-colors hover:border-white/55 hover:bg-white/5 active:scale-[0.98] sm:text-sm cursor-pointer"
                >
                  <SlidersHorizontal className="h-4 w-4 shrink-0" />
                  <span>TORNA ALLE IMPOSTAZIONI</span>
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Secondary Utility Footer: Same compact pill as Home page */}
          <footer className="relative z-10 flex shrink-0 flex-col items-center justify-center gap-1.5 pt-3 sm:pt-4 [@media(orientation:landscape)_and_(max-height:520px)]:pt-1.5">
            <button
              type="button"
              onClick={handleCloseApp}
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
        </div>
      )}

      {/* 6. Bottom Controls: Vivid Gradient Footer in Modalità 2 vs Minimal Circular Buttons in Modalità 1 */}
      {isProLayout ? (
        <footer
          className="relative z-30 flex h-[calc(88px+env(safe-area-inset-bottom,0px))] w-full shrink-0 items-center justify-between gap-2.5 pt-0 pr-[max(14px,env(safe-area-inset-right,0px))] pb-[env(safe-area-inset-bottom,0px)] pl-[max(14px,env(safe-area-inset-left,0px))] sm:h-[calc(104px+env(safe-area-inset-bottom,0px))] sm:gap-3 sm:pr-[max(19px,env(safe-area-inset-right,0px))] sm:pl-[max(19px,env(safe-area-inset-left,0px))] landscape:h-[calc(68px+env(safe-area-inset-bottom,0px))] [@media(orientation:landscape)_and_(max-height:520px)]:h-[calc(58px+env(safe-area-inset-bottom,0px))]"
          style={{
            background: `linear-gradient(to bottom, ${proPalette.footerTopHex}, ${proPalette.hex} 45%)`,
            borderTop: '2px solid rgba(255, 255, 255, 0.55)',
            boxShadow: `0 -18px 44px rgba(${proPalette.rgb}, 0.3)`,
          }}
        >
          <button
            ref={restartBtnRef}
            type="button"
            disabled={isScreenLocked}
            onClick={handleOpenRoundMenu}
            aria-label="Controlli round e riavvio"
            title="Riavvia round, salta o riavvia sessione"
            className="flex h-[56px] w-[56px] shrink-0 items-center justify-center rounded-full border-0 text-white shadow-[0_6px_18px_rgba(0,0,0,0.25)] transition-all hover:brightness-125 active:scale-95 disabled:pointer-events-none disabled:opacity-25 sm:h-[66px] sm:w-[66px] landscape:h-[48px] landscape:w-[48px] [@media(orientation:landscape)_and_(max-height:520px)]:h-[44px] [@media(orientation:landscape)_and_(max-height:520px)]:w-[44px] cursor-pointer"
            style={{ backgroundColor: proPalette.footerControlBg }}
          >
            <RefreshCw className="h-[26px] w-[26px] sm:h-[30px] sm:w-[30px] landscape:h-6 landscape:w-6" />
          </button>

          <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1.5">
            <LedSpectrumMeter
              mode={vuMeterMode}
              compact
              disabled={isScreenLocked}
              accentHex={proPalette.hex}
              accentRgb={proPalette.rgb}
            />
            <RoundSegmentsBar
              currentRound={state.currentRound}
              totalRounds={state.program.rounds}
              phase={state.phase}
              controlBg={proPalette.footerControlBg}
            />
          </div>

          <button
            type="button"
            disabled={isScreenLocked}
            onClick={() => (isFinished ? onRestartSession(true) : onTogglePause())}
            aria-label={
              isFinished
                ? 'Riavvia sessione'
                : state.isPaused
                  ? 'Riprendi timer'
                  : 'Metti in pausa'
            }
            title={
              isFinished
                ? 'Riavvia sessione (Spazio)'
                : state.isPaused
                  ? 'Riprendi (Spazio)'
                  : 'Pausa (Spazio)'
            }
            className="flex h-[56px] w-[56px] shrink-0 items-center justify-center rounded-full border-0 text-white shadow-[0_6px_18px_rgba(0,0,0,0.25)] transition-all hover:brightness-125 active:scale-95 disabled:pointer-events-none disabled:opacity-25 sm:h-[66px] sm:w-[66px] landscape:h-[48px] landscape:w-[48px] [@media(orientation:landscape)_and_(max-height:520px)]:h-[44px] [@media(orientation:landscape)_and_(max-height:520px)]:w-[44px] cursor-pointer"
            style={{ backgroundColor: proPalette.footerControlBg }}
          >
            {!state.isPaused && !isFinished ? (
              <Pause className="h-[25px] w-[25px] sm:h-[28px] sm:w-[28px] landscape:h-6 landscape:w-6" />
            ) : (
              <Play className="h-[25px] w-[25px] translate-x-0.5 sm:h-[28px] sm:w-[28px] landscape:h-6 landscape:w-6" />
            )}
          </button>
        </footer>
      ) : (
        <div className="relative z-30 flex w-full max-w-xl landscape:max-w-none landscape:px-0 shrink-0 items-center justify-between gap-4 px-3 sm:px-6">
          <button
            ref={restartBtnRef}
            type="button"
            disabled={isScreenLocked}
            onClick={handleOpenRoundMenu}
            aria-label="Controlli round e riavvio"
            title="Riavvia round, salta o riavvia sessione"
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-white/20 bg-neutral-900/90 text-white shadow-xl transition-all hover:border-white/50 hover:bg-neutral-800 active:scale-95 disabled:pointer-events-none disabled:opacity-25 sm:h-20 sm:w-20 [@media(orientation:landscape)_and_(max-height:520px)]:h-14 [@media(orientation:landscape)_and_(max-height:520px)]:w-14 cursor-pointer"
          >
            <RefreshCw className="h-7 w-7 sm:h-8 sm:w-8 [@media(orientation:landscape)_and_(max-height:520px)]:h-6 [@media(orientation:landscape)_and_(max-height:520px)]:w-6" />
          </button>

          <div className="flex min-w-0 flex-1 items-center justify-center">
            <LedSpectrumMeter
              mode={vuMeterMode}
              disabled={isScreenLocked}
              accentHex={activeAccentHex}
              accentRgb={activeAccentRgb}
            />
          </div>

          <button
            type="button"
            disabled={isScreenLocked}
            onClick={() => (isFinished ? onRestartSession(true) : onTogglePause())}
            aria-label={
              isFinished
                ? 'Riavvia sessione'
                : state.isPaused
                  ? 'Riprendi timer'
                  : 'Metti in pausa'
            }
            title={
              isFinished
                ? 'Riavvia sessione (Spazio)'
                : state.isPaused
                  ? 'Riprendi (Spazio)'
                  : 'Pausa (Spazio)'
            }
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-white/20 bg-neutral-900/90 text-white shadow-xl transition-all hover:border-white/50 hover:bg-neutral-800 active:scale-95 disabled:pointer-events-none disabled:opacity-25 sm:h-20 sm:w-20 [@media(orientation:landscape)_and_(max-height:520px)]:h-14 [@media(orientation:landscape)_and_(max-height:520px)]:w-14 cursor-pointer"
          >
            {!state.isPaused && !isFinished ? (
              <Pause className="h-7 w-7 sm:h-8 sm:w-8 [@media(orientation:landscape)_and_(max-height:520px)]:h-6 [@media(orientation:landscape)_and_(max-height:520px)]:w-6" />
            ) : (
              <Play className="h-7 w-7 translate-x-0.5 sm:h-8 sm:w-8 [@media(orientation:landscape)_and_(max-height:520px)]:h-6 [@media(orientation:landscape)_and_(max-height:520px)]:w-6" />
            )}
          </button>
        </div>
      )}

      {/* 6b. Tatami Lock Hold-to-Unlock Floating Pill (1s hold) */}
      {isScreenLocked && !isFinished && (
        <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] z-40 flex justify-center px-4">
          <button
            type="button"
            data-custom-haptic="true"
            onPointerDown={(e) => {
              if (e.pointerType === 'mouse' && e.button !== 0) return;
              // Cattura il puntatore: un piccolo spostamento del dito non annulla lo sblocco.
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignorato: alcuni WebView non supportano la cattura
              }
              startUnlockHold();
            }}
            onContextMenu={(e) => e.preventDefault()}
            style={{ touchAction: 'none', WebkitTouchCallout: 'none' }}
            onPointerUp={cancelUnlockHold}
            onPointerCancel={cancelUnlockHold}
            onPointerLeave={cancelUnlockHold}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setIsScreenLocked(false);
                triggerButtonFeedback('firm');
              }
            }}
            aria-label="Schermo bloccato. Tieni premuto 1 secondo per sbloccare"
            className={`relative flex min-h-[52px] items-center gap-2.5 overflow-hidden rounded-full border-2 bg-black/92 px-5 text-xs font-extrabold tracking-[0.1em] text-amber-200 uppercase shadow-[0_8px_32px_rgba(0,0,0,0.9)] select-none transition-transform cursor-pointer ${
              lockFeedbackPulse ? 'scale-105 border-amber-300' : 'border-amber-400/70'
            }`}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 bg-amber-400/35"
              style={{
                width: isUnlockHolding ? '100%' : '0%',
                transition: isUnlockHolding
                  ? `width ${UNLOCK_HOLD_DURATION_MS}ms linear`
                  : 'width 140ms ease-out',
              }}
            />
            <Lock className="relative z-10 h-4 w-4 shrink-0 text-amber-400" />
            <span className="relative z-10 whitespace-nowrap">
              {isUnlockHolding ? 'SBLOCCO...' : 'BLOCCATO • TIENI PREMUTO 1s'}
            </span>
          </button>
        </div>
      )}

      {/* 7b. Round Control & Restart Sheet (Single Round vs Skip vs Full Session) */}
      {isRoundMenuOpen && (
        <div
          ref={roundMenuDialogRef}
          className="dojo-scroll fixed inset-0 z-50 flex overflow-y-auto bg-black/80 px-5 py-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="round-menu-title"
        >
          <div className="my-auto mx-auto w-full max-w-sm rounded-3xl border border-white/20 bg-neutral-950 p-6 text-white shadow-2xl sm:p-7 [@media(orientation:landscape)_and_(max-height:520px)]:p-5">
            <div className="flex flex-col items-center gap-1 text-center">
              <span className="text-[11px] font-bold tracking-[0.14em] text-slate-400 uppercase">
                ROUND {state.currentRound} / {state.program.rounds}
              </span>
              <h2
                id="round-menu-title"
                className="whitespace-nowrap text-lg font-extrabold tracking-wide text-white sm:text-xl"
              >
                Controllo Round
              </h2>
            </div>

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                ref={restartRoundBtnRef}
                type="button"
                onClick={handleRestartCurrentRoundAction}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full border-2 bg-black px-4 text-sm font-extrabold tracking-[0.12em] uppercase transition-all hover:bg-white/5 active:scale-[0.98] cursor-pointer"
                style={{
                  borderColor: theme.hex,
                  color: theme.hex,
                  boxShadow: `0 0 18px rgba(${theme.rgb}, 0.2)`,
                }}
              >
                <RotateCcw className="h-4 w-4 shrink-0" />
                <span>RIAVVIA ROUND CORRENTE</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleSkipBackwardAction}
                  className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-full border border-white/25 bg-black px-3 text-xs font-extrabold tracking-[0.1em] text-white uppercase transition-colors hover:border-white/55 hover:bg-white/5 active:scale-[0.98] cursor-pointer"
                >
                  <SkipBack className="h-4 w-4 shrink-0" />
                  <span>PRECEDENTE</span>
                </button>
                <button
                  type="button"
                  onClick={handleSkipForwardAction}
                  className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-full border border-white/25 bg-black px-3 text-xs font-extrabold tracking-[0.1em] text-white uppercase transition-colors hover:border-white/55 hover:bg-white/5 active:scale-[0.98] cursor-pointer"
                >
                  <span>SUCCESSIVO</span>
                  <SkipForward className="h-4 w-4 shrink-0" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleRestartSessionAction}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full border border-white/20 bg-neutral-900 px-4 text-xs font-extrabold tracking-[0.12em] text-slate-200 uppercase transition-colors hover:border-white/45 hover:text-white active:scale-[0.98] cursor-pointer"
              >
                <RefreshCw className="h-4 w-4 shrink-0" />
                <span>RIAVVIA INTERA SESSIONE</span>
              </button>

              {(onCycleTimerLayout || onToggleAudioMute) && (
                <div className="grid grid-cols-2 gap-2.5">
                  {onCycleTimerLayout && (
                    <button
                      type="button"
                      onClick={onCycleTimerLayout}
                      className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-full border border-white/20 bg-neutral-900 px-3 text-[11px] font-extrabold tracking-[0.08em] text-white uppercase transition-colors hover:border-white/45 active:scale-[0.98] cursor-pointer"
                    >
                      <Layers className="h-3.5 w-3.5 shrink-0" style={{ color: activeAccentHex }} />
                      <span className="truncate">{LAYOUT_SHORT_LABELS[timerLayout]}</span>
                    </button>
                  )}
                  {onToggleAudioMute && (
                    <button
                      type="button"
                      onClick={onToggleAudioMute}
                      aria-pressed={isAudioMuted}
                      className={`flex min-h-[46px] items-center justify-center gap-1.5 rounded-full border px-3 text-[11px] font-extrabold tracking-[0.08em] uppercase transition-colors active:scale-[0.98] cursor-pointer ${
                        isAudioMuted
                          ? 'border-red-400/60 bg-red-500/15 text-red-200'
                          : 'border-white/20 bg-neutral-900 text-white hover:border-white/45'
                      }`}
                    >
                      {isAudioMuted ? (
                        <>
                          <VolumeX className="h-3.5 w-3.5 shrink-0 text-red-400" />
                          <span>MUTO</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="h-3.5 w-3.5 shrink-0" style={{ color: activeAccentHex }} />
                          <span>AUDIO ON</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleCancelRoundMenu}
                className="mt-1 min-h-[46px] w-full rounded-full border border-white/15 bg-black text-xs font-extrabold tracking-[0.16em] text-slate-400 uppercase transition-colors hover:border-white/40 hover:text-white active:scale-[0.98] cursor-pointer"
              >
                ANNULLA
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. Exit Confirmation Modal */}
      {isExitModalOpen && (
        <div
          ref={exitDialogRef}
          className="fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col overflow-hidden bg-black/80 pt-[max(0.75rem,calc(env(safe-area-inset-top,0px)+0.5rem))] pb-[max(0.75rem,calc(env(safe-area-inset-bottom,0px)+0.5rem))] pl-[max(1.25rem,env(safe-area-inset-left,0px))] pr-[max(1.25rem,env(safe-area-inset-right,0px))] backdrop-blur-xs sm:px-8 sm:py-6 [@media(orientation:landscape)_and_(max-height:520px)]:pt-[max(0.375rem,calc(env(safe-area-inset-top,0px)+0.25rem))] [@media(orientation:landscape)_and_(max-height:520px)]:pb-[max(0.375rem,calc(env(safe-area-inset-bottom,0px)+0.25rem))]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exit-modal-title"
        >
          {/* Optical centering counterweight matching bottom footer height */}
          <div
            className="h-[56px] shrink-0 [@media(orientation:landscape)_and_(max-height:520px)]:hidden"
            aria-hidden="true"
          />

          <div className="dojo-scroll flex min-h-0 flex-1 overflow-y-auto py-2">
            <div className="my-auto mx-auto w-full max-w-sm rounded-3xl border border-white/20 bg-neutral-950 p-6 text-white shadow-2xl sm:p-7 [@media(orientation:landscape)_and_(max-height:520px)]:p-5">
              <h2
                id="exit-modal-title"
                className="whitespace-nowrap text-center text-lg font-extrabold tracking-wide text-white sm:text-xl"
              >
                Uscire dalla sessione?
              </h2>

              <div className="mt-5 flex flex-col gap-3">
                <button
                  ref={confirmYesBtnRef}
                  type="button"
                  onClick={handleConfirmExit}
                  aria-label="Torna alle impostazioni e ferma il timer"
                  className="flex min-h-[60px] w-full items-center justify-center gap-2.5 rounded-full border-2 bg-black px-4 py-2 text-center uppercase transition-all hover:bg-white/5 active:scale-[0.98] cursor-pointer"
                  style={{
                    borderColor: theme.hex,
                    color: theme.hex,
                    boxShadow: `0 0 18px rgba(${theme.rgb}, 0.2)`,
                  }}
                >
                  <SlidersHorizontal className="h-4 w-4 shrink-0" />
                  <span className="flex flex-col items-center leading-tight">
                    <span className="whitespace-nowrap text-xs font-extrabold tracking-[0.1em] sm:text-sm">
                      TORNA ALLE IMPOSTAZIONI
                    </span>
                    <span className="mt-0.5 whitespace-nowrap text-[10px] font-bold tracking-[0.14em] opacity-80">
                      FERMA IL TIMER
                    </span>
                  </span>
                </button>

                <button
                  ref={cancelNoBtnRef}
                  type="button"
                  onClick={handleCancelExit}
                  className="min-h-[50px] w-full whitespace-nowrap rounded-full border border-white/25 bg-black px-4 text-xs font-extrabold tracking-[0.16em] text-white uppercase transition-colors hover:border-white/55 hover:bg-white/5 active:scale-[0.98] sm:text-sm cursor-pointer"
                >
                  CONTINUA
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Secondary Utility Footer: Exact same size & styling as Home page */}
          <footer className="relative z-10 flex shrink-0 flex-col items-center justify-center gap-1.5 pt-3 sm:pt-4 [@media(orientation:landscape)_and_(max-height:520px)]:pt-1.5">
            <button
              type="button"
              onClick={handleCloseApp}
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
        </div>
      )}
    </main>
  );
}
