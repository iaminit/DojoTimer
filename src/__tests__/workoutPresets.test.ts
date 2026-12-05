import { describe, expect, it } from 'vitest';
import {
  MAX_STORED_PROGRAMS,
  resolveLandingProgramsForDiscipline,
} from '../services/storage';
import type { QuickSetupConfig, WorkoutProgram } from '../types/timer';
import {
  getWorkoutSlideTerms,
  JUDO_WORKOUT_TERMS,
  matchWorkoutSlideIndex,
  resolveHomeSliderIndex,
  resolveSlideIndexFromFraction,
  stepSliderIndex,
  upsertSavedProgramFromSetup,
} from '../utils/workoutPresets';

function makeProgram(overrides: Partial<WorkoutProgram> = {}): WorkoutProgram {
  return {
    id: 'p-1',
    name: 'Randori Judo',
    discipline: 'JUDO',
    rounds: 6,
    workSeconds: 180,
    restSeconds: 60,
    prepSeconds: 10,
    warningSeconds: 30,
    repeatCount: 1,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

describe('WorkoutNameSelector slide terms & Home program slider helpers', () => {
  it('exposes Uchikomi, Randori, Nagekomi for Judo and matches case-insensitively', () => {
    const judoTerms = getWorkoutSlideTerms('JUDO');
    expect(judoTerms).toEqual(['Uchikomi', 'Randori', 'Nagekomi']);
    expect(matchWorkoutSlideIndex('Uchikomi', judoTerms)).toBe(0);
    expect(matchWorkoutSlideIndex('  randori ', judoTerms)).toBe(1);
    expect(matchWorkoutSlideIndex('NAGEKOMI', judoTerms)).toBe(2);
    expect(matchWorkoutSlideIndex('Circuito Personalizzato', judoTerms)).toBe(-1);
    expect(matchWorkoutSlideIndex('', judoTerms)).toBe(-1);
  });

  it('maps normalized horizontal slide fractions cleanly to segment indices', () => {
    expect(resolveSlideIndexFromFraction(-0.2, JUDO_WORKOUT_TERMS.length)).toBe(0);
    expect(resolveSlideIndexFromFraction(0.1, JUDO_WORKOUT_TERMS.length)).toBe(0);
    expect(resolveSlideIndexFromFraction(0.5, JUDO_WORKOUT_TERMS.length)).toBe(1);
    expect(resolveSlideIndexFromFraction(0.9, JUDO_WORKOUT_TERMS.length)).toBe(2);
    expect(resolveSlideIndexFromFraction(1.4, JUDO_WORKOUT_TERMS.length)).toBe(2);
  });

  it('resolves all discipline programs for Home slider with fallback default and cyclic stepping', () => {
    const list: WorkoutProgram[] = [
      makeProgram({ id: 'j-1', name: 'Uchikomi', discipline: 'JUDO' }),
      makeProgram({ id: 'j-2', name: 'Randori Judo', discipline: 'JUDO' }),
      makeProgram({ id: 'j-3', name: 'Nagekomi', discipline: 'JUDO' }),
      makeProgram({ id: 'b-1', name: 'Sparring BJJ', discipline: 'BJJ' }),
    ];

    const judoSlides = resolveLandingProgramsForDiscipline(list, 'JUDO');
    expect(judoSlides.map((p) => p.id)).toEqual(['j-1', 'j-2', 'j-3']);
    expect(resolveHomeSliderIndex(judoSlides, 'j-2')).toBe(1);
    expect(resolveHomeSliderIndex(judoSlides, 'missing')).toBe(0);

    // Cyclic wrap-around
    expect(stepSliderIndex(0, -1, 3)).toBe(2);
    expect(stepSliderIndex(2, 1, 3)).toBe(0);
    expect(stepSliderIndex(1, 1, 3)).toBe(2);
    expect(stepSliderIndex(0, 1, 1)).toBe(0);

    // Empty discipline falls back cleanly to 1 seeded default
    const fallbackBjj = resolveLandingProgramsForDiscipline([], 'BJJ');
    expect(fallbackBjj).toHaveLength(1);
    expect(fallbackBjj[0].discipline).toBe('BJJ');
  });

  it('creates new workouts or updates matching same-name workouts directly from Settings without duplicates', () => {
    const existing: WorkoutProgram[] = [makeProgram({ id: 'j-default', name: 'Randori Judo' })];
    const cfg: QuickSetupConfig = {
      workSeconds: 60,
      restSeconds: 15,
      rounds: 10,
      prepSeconds: 10,
      warningSeconds: 10,
      repeatCount: 2,
      workoutName: 'Uchikomi',
    };

    const created = upsertSavedProgramFromSetup(existing, {
      discipline: 'JUDO',
      config: cfg,
      fallbackName: 'JUDO 10×01:00',
      now: 5000,
      idGenerator: () => 'new-uchikomi-id',
    });
    expect(created).not.toBeNull();
    expect(created!.action).toBe('created');
    expect(created!.savedProgram.id).toBe('new-uchikomi-id');
    expect(created!.savedProgram.name).toBe('Uchikomi');
    expect(created!.savedProgram.repeatCount).toBe(2);
    expect(created!.nextPrograms).toHaveLength(2);

    // Re-saving same name in same discipline updates in place instead of creating a duplicate
    const updated = upsertSavedProgramFromSetup(created!.nextPrograms, {
      discipline: 'JUDO',
      config: { ...cfg, rounds: 12, workoutName: '  uchikomi  ' },
      fallbackName: 'JUDO 12×01:00',
      now: 9000,
      idGenerator: () => 'unused-id',
    });
    expect(updated).not.toBeNull();
    expect(updated!.action).toBe('updated');
    expect(updated!.savedProgram.id).toBe('new-uchikomi-id');
    expect(updated!.savedProgram.rounds).toBe(12);
    expect(updated!.savedProgram.createdAt).toBe(5000);
    expect(updated!.savedProgram.updatedAt).toBe(9000);
    expect(updated!.nextPrograms).toHaveLength(2);

    // Same name in different discipline creates a separate program
    const bjjSameName = upsertSavedProgramFromSetup(updated!.nextPrograms, {
      discipline: 'BJJ',
      config: { ...cfg, workoutName: 'Uchikomi' },
      fallbackName: 'BJJ 10×01:00',
      now: 9500,
      idGenerator: () => 'bjj-id',
    });
    expect(bjjSameName?.action).toBe('created');
    expect(bjjSameName?.nextPrograms).toHaveLength(3);

    // Respects MAX_STORED_PROGRAMS cap when creating new, while still allowing in-place updates
    const fullList = Array.from({ length: MAX_STORED_PROGRAMS }, (_, i) =>
      makeProgram({ id: `p-${i}`, name: `Prog ${i}` }),
    );
    expect(
      upsertSavedProgramFromSetup(fullList, {
        discipline: 'JUDO',
        config: { ...cfg, workoutName: 'Brand New' },
        fallbackName: 'Fallback',
      }),
    ).toBeNull();
    expect(
      upsertSavedProgramFromSetup(fullList, {
        discipline: 'JUDO',
        config: { ...cfg, workoutName: 'Prog 0' },
        fallbackName: 'Fallback',
      })?.action,
    ).toBe('updated');
  });

  it('preserves config.workoutName when customName is empty or whitespace in Options save flow', () => {
    const cfg: QuickSetupConfig = {
      workSeconds: 180,
      restSeconds: 60,
      rounds: 5,
      prepSeconds: 0,
      warningSeconds: 15,
      repeatCount: 1,
      workoutName: 'Nagekomi',
    };

    const withEmptyCustom = upsertSavedProgramFromSetup([], {
      discipline: 'JUDO',
      config: cfg,
      customName: '',
      fallbackName: 'JUDO 5×03:00',
      now: 1200,
      idGenerator: () => 'id-empty-custom',
    });
    expect(withEmptyCustom?.savedProgram.name).toBe('Nagekomi');

    const withSpacesCustom = upsertSavedProgramFromSetup([], {
      discipline: 'JUDO',
      config: cfg,
      customName: '   ',
      fallbackName: 'JUDO 5×03:00',
      now: 1300,
      idGenerator: () => 'id-spaces-custom',
    });
    expect(withSpacesCustom?.savedProgram.name).toBe('Nagekomi');

    const withExplicitCustom = upsertSavedProgramFromSetup([], {
      discipline: 'JUDO',
      config: cfg,
      customName: 'Gara Senior',
      fallbackName: 'JUDO 5×03:00',
      now: 1400,
      idGenerator: () => 'id-explicit-custom',
    });
    expect(withExplicitCustom?.savedProgram.name).toBe('Gara Senior');
  });
});
