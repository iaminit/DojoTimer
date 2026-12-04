import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  advanceWithOvershoot,
  computeSessionSummary,
  createIdleState,
  getNextPhaseState,
  getPrevPhaseState,
  INFINITE_REPEAT_COUNT,
  isInfiniteRepeat,
  normalizeRepeatCount,
  type TimerEngineState,
} from '../engine/timerMachine';
import {
  loadPersistedSession,
  savePersistedSession,
} from '../services/sessionPersistence';
import {
  exportProgramsJson,
  loadSetupConfig,
  parseImportProgramsJson,
  programToSetupConfig,
  sanitizeWorkoutProgram,
  saveSetupConfig,
} from '../services/storage';
import type { WorkoutProgram } from '../types/timer';
import { calculateTotalDurationSeconds } from '../utils/formatTime';
import { shouldCommitTimerFrame } from '../utils/timerFrameCommit';

function makeProgram(overrides: Partial<WorkoutProgram> = {}): WorkoutProgram {
  return {
    id: 'repeat-test-prog',
    name: 'Circuito Ripetuto',
    discipline: 'JUDO',
    rounds: 2,
    workSeconds: 60,
    restSeconds: 30,
    prepSeconds: 10,
    warningSeconds: 15,
    repeatCount: 3,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

describe('Program repetition (finite N cycles & infinite loop ∞)', () => {
  it('normalizes repeatCount cleanly (0 = ∞, 1 = default, 2..99 = finite)', () => {
    expect(normalizeRepeatCount(undefined)).toBe(1);
    expect(normalizeRepeatCount(Number.NaN)).toBe(1);
    expect(normalizeRepeatCount(-5)).toBe(0);
    expect(normalizeRepeatCount(0)).toBe(INFINITE_REPEAT_COUNT);
    expect(normalizeRepeatCount(1)).toBe(1);
    expect(normalizeRepeatCount(5)).toBe(5);
    expect(normalizeRepeatCount(250)).toBe(99);
    expect(isInfiniteRepeat(0)).toBe(true);
    expect(isInfiniteRepeat(1)).toBe(false);
    expect(isInfiniteRepeat(3)).toBe(false);
  });

  it('inserts round REST between repetitions and restarts from Round 1 until the final cycle finishes', () => {
    const program = makeProgram({ rounds: 2, workSeconds: 60, restSeconds: 30, prepSeconds: 10, repeatCount: 2 });
    let state = createIdleState(program);
    expect(state.currentCycle).toBe(1);

    // IDLE -> PREP (C1 R1)
    let step = getNextPhaseState(state);
    state = step.nextState;
    expect(state).toMatchObject({ phase: 'PREP', currentCycle: 1, currentRound: 1 });
    expect(step.audioEvent).toBeNull();

    // PREP -> WORK C1 R1
    step = getNextPhaseState(state);
    state = step.nextState;
    expect(state).toMatchObject({ phase: 'WORK', currentCycle: 1, currentRound: 1 });
    expect(step.audioEvent).toBe('HAJIME');

    // WORK C1 R1 -> REST C1 R1
    step = getNextPhaseState(state);
    state = step.nextState;
    expect(state).toMatchObject({ phase: 'REST', currentCycle: 1, currentRound: 1 });
    expect(step.audioEvent).toBe('MATE');

    // REST C1 R1 -> WORK C1 R2
    step = getNextPhaseState(state);
    state = step.nextState;
    expect(state).toMatchObject({ phase: 'WORK', currentCycle: 1, currentRound: 2 });
    expect(step.audioEvent).toBe('HAJIME');

    // WORK C1 R2 (last round of cycle 1) -> REST C1 R2 (between cycles)
    step = getNextPhaseState(state);
    state = step.nextState;
    expect(state).toMatchObject({ phase: 'REST', currentCycle: 1, currentRound: 2 });
    expect(step.audioEvent).toBe('MATE');

    // REST C1 R2 -> WORK C2 R1 (restarts from Round 1 of Cycle 2!)
    step = getNextPhaseState(state);
    state = step.nextState;
    expect(state).toMatchObject({ phase: 'WORK', currentCycle: 2, currentRound: 1 });
    expect(step.audioEvent).toBe('HAJIME');

    // WORK C2 R1 -> REST C2 R1 -> WORK C2 R2 -> FINISHED (no trailing REST on final cycle)
    state = getNextPhaseState(state).nextState;
    expect(state).toMatchObject({ phase: 'REST', currentCycle: 2, currentRound: 1 });
    state = getNextPhaseState(state).nextState;
    expect(state).toMatchObject({ phase: 'WORK', currentCycle: 2, currentRound: 2 });

    step = getNextPhaseState(state);
    state = step.nextState;
    expect(state).toMatchObject({ phase: 'FINISHED', currentCycle: 2, currentRound: 2, remainingMs: 0 });
    expect(step.audioEvent).toBe('SOREMADE');
  });

  it('transitions directly to Round 1 of next cycle with ROUND_TRANSITION when restSeconds is 0', () => {
    const program = makeProgram({ rounds: 2, workSeconds: 30, restSeconds: 0, prepSeconds: 0, repeatCount: 2 });
    let state = getNextPhaseState(createIdleState(program)).nextState; // C1 R1
    state = getNextPhaseState(state).nextState; // C1 R2

    const cycleTransition = getNextPhaseState(state);
    expect(cycleTransition.audioEvent).toBe('ROUND_TRANSITION');
    expect(cycleTransition.nextState).toMatchObject({
      phase: 'WORK',
      currentCycle: 2,
      currentRound: 1,
    });
  });

  it('navigates cleanly backward across cycle boundaries with and without rest', () => {
    const withRest = makeProgram({ rounds: 3, restSeconds: 20, repeatCount: 3 });
    const c2r1: TimerEngineState = {
      program: withRest,
      phase: 'WORK',
      currentRound: 1,
      currentCycle: 2,
      remainingMs: 60_000,
      phaseDurationMs: 60_000,
      isPaused: false,
      activeQuickPresetMinutes: null,
    };

    const prevRest = getPrevPhaseState(c2r1);
    expect(prevRest).toMatchObject({ phase: 'REST', currentCycle: 1, currentRound: 3, remainingMs: 20_000 });

    const prevWork = getPrevPhaseState(prevRest);
    expect(prevWork).toMatchObject({ phase: 'WORK', currentCycle: 1, currentRound: 3, remainingMs: 60_000 });

    const noRest = makeProgram({ rounds: 3, restSeconds: 0, repeatCount: 3 });
    const prevDirect = getPrevPhaseState({ ...c2r1, program: noRest });
    expect(prevDirect).toMatchObject({ phase: 'WORK', currentCycle: 1, currentRound: 3, remainingMs: 60_000 });
  });

  it('loops forever when repeatCount is 0 (∞) and fast-forwards multi-hour overshoot accurately in O(1)', () => {
    const infiniteProg = makeProgram({
      rounds: 2,
      workSeconds: 10,
      restSeconds: 5,
      prepSeconds: 5,
      repeatCount: 0,
    });
    // Cycle duration = 2 * (10 + 5) = 30s = 30_000ms.
    // From PREP end, overshoot by 3_600_000ms (120 full cycles) + 17_000ms (10s WORK R1 + 5s REST R1 + 2s into WORK R2)
    const prepState = getNextPhaseState(createIdleState(infiniteProg)).nextState;
    const { nextState } = advanceWithOvershoot(prepState, 3_617_000);
    expect(nextState.phase).toBe('WORK');
    expect(nextState.currentCycle).toBe(121);
    expect(nextState.currentRound).toBe(2);
    expect(nextState.remainingMs).toBe(8_000);
  });

  it('computes accurate total durations and session summaries for single, repeated, and infinite programs', () => {
    const single = makeProgram({ rounds: 3, workSeconds: 60, restSeconds: 30, prepSeconds: 10, repeatCount: 1 });
    expect(calculateTotalDurationSeconds(single)).toBe(10 + 3 * 60 + 2 * 30);
    expect(computeSessionSummary(single)).toMatchObject({
      rounds: 3,
      roundsPerCycle: 3,
      cycles: 1,
      totalSessionSeconds: 10 + 3 * 60 + 2 * 30,
    });

    const triple = makeProgram({ rounds: 3, workSeconds: 60, restSeconds: 30, prepSeconds: 10, repeatCount: 3 });
    // 9 work rounds + 8 rests (including 2 rests between cycles)
    expect(calculateTotalDurationSeconds(triple)).toBe(10 + 9 * 60 + 8 * 30);
    expect(computeSessionSummary(triple)).toMatchObject({
      rounds: 9,
      roundsPerCycle: 3,
      cycles: 3,
      totalSessionSeconds: 10 + 9 * 60 + 8 * 30,
    });

    const inf = makeProgram({ rounds: 3, workSeconds: 60, restSeconds: 30, prepSeconds: 10, repeatCount: 0 });
    expect(calculateTotalDurationSeconds(inf)).toBe(10 + 3 * 60 + 2 * 30);
  });

  it('triggers frame commit when currentCycle changes on a 1-round repeated program', () => {
    const prog = makeProgram({ rounds: 1, repeatCount: 4 });
    const c1: TimerEngineState = {
      program: prog,
      phase: 'WORK',
      currentRound: 1,
      currentCycle: 1,
      remainingMs: 59_500,
      phaseDurationMs: 60_000,
      isPaused: false,
      activeQuickPresetMinutes: null,
    };
    const c2: TimerEngineState = { ...c1, currentCycle: 2 };
    expect(shouldCommitTimerFrame(c1, c2)).toBe(true);
  });
});

describe('Repeat persistence across storage, JSON import/export, and active session recovery', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { localStorage: createMemoryStorage() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('persists repeatCount through setup config, program sanitization, and JSON export/import', () => {
    saveSetupConfig('JUDO', {
      workSeconds: 180,
      restSeconds: 60,
      rounds: 4,
      prepSeconds: 10,
      warningSeconds: 30,
      repeatCount: 0,
    });
    expect(loadSetupConfig('JUDO').repeatCount).toBe(0);

    const prog = makeProgram({ repeatCount: 5 });
    expect(programToSetupConfig(prog).repeatCount).toBe(5);

    const exported = exportProgramsJson([prog, makeProgram({ id: 'inf-1', repeatCount: 0 })]);
    const imported = parseImportProgramsJson(exported, []);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.programs[0].repeatCount).toBe(5);
      expect(imported.programs[1].repeatCount).toBe(0);
    }

    // Legacy JSON without repeatCount defaults safely to 1
    const legacy = sanitizeWorkoutProgram({
      name: 'Legacy',
      discipline: 'JUDO',
      rounds: 5,
      workSeconds: 180,
    });
    expect(legacy?.repeatCount).toBe(1);
  });

  it('saves and restores active session currentCycle across cycle transitions', () => {
    const t0 = 1_700_000_000_000;
    const prog = makeProgram({ rounds: 2, workSeconds: 60, restSeconds: 30, prepSeconds: 10, repeatCount: 3 });
    const runningLastRoundC1: TimerEngineState = {
      program: prog,
      phase: 'WORK',
      currentRound: 2,
      currentCycle: 1,
      remainingMs: 10_000,
      phaseDurationMs: 60_000,
      isPaused: false,
      activeQuickPresetMinutes: null,
    };

    savePersistedSession('JUDO', runningLastRoundC1, t0);
    // 10s finish WORK C1 R2 + 30s REST C1 R2 + 15s into WORK C2 R1 = 55s elapsed
    const restored = loadPersistedSession(t0 + 55_000);
    expect(restored).not.toBeNull();
    expect(restored!.engineState.phase).toBe('WORK');
    expect(restored!.engineState.currentCycle).toBe(2);
    expect(restored!.engineState.currentRound).toBe(1);
    expect(restored!.engineState.remainingMs).toBe(45_000);
  });
});
