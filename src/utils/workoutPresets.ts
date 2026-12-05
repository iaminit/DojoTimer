import {
  generateUuid,
  MAX_STORED_PROGRAMS,
  PROGRAM_LIMITS,
  sanitizeTextInput,
} from '../services/storage';
import type { DisciplineMode, QuickSetupConfig, WorkoutProgram } from '../types/timer';

export const JUDO_WORKOUT_TERMS = ['Uchikomi', 'Randori', 'Nagekomi'] as const;
export const BJJ_WORKOUT_TERMS = ['Sparring', 'Drilling', 'Rolling'] as const;

export function getWorkoutSlideTerms(discipline: DisciplineMode): readonly string[] {
  return discipline === 'JUDO' ? JUDO_WORKOUT_TERMS : BJJ_WORKOUT_TERMS;
}

export function getDefaultWorkoutName(discipline: DisciplineMode): string {
  return discipline === 'JUDO' ? 'Randori' : 'Sparring';
}

/**
 * Restituisce l'indice (0..terms.length-1) se il nome corrisponde esattamente
 * a uno dei termini del selettore a slide (case-insensitive), altrimenti -1.
 */
export function matchWorkoutSlideIndex(name: string, terms: readonly string[]): number {
  const normalized = sanitizeTextInput(name, 80).toLowerCase();
  if (!normalized) {
    return -1;
  }
  return terms.findIndex((term) => term.toLowerCase() === normalized);
}

/**
 * Mappa una frazione orizzontale normalizzata [0..1] lungo lo slider
 * sull'indice di opzione [0..count-1].
 */
export function resolveSlideIndexFromFraction(fraction: number, count: number): number {
  if (count <= 1 || !Number.isFinite(fraction)) {
    return 0;
  }
  const clamped = Math.min(0.999999, Math.max(0, fraction));
  return Math.min(count - 1, Math.max(0, Math.floor(clamped * count)));
}

/**
 * Restituisce l'indice iniziale dello slider programmi in Home dando priorità
 * al programma attivo salvato per la disciplina.
 */
export function resolveHomeSliderIndex(
  programs: readonly Pick<WorkoutProgram, 'id'>[],
  preferredId?: string | null,
): number {
  if (programs.length <= 1 || !preferredId) {
    return 0;
  }
  const idx = programs.findIndex((p) => p.id === preferredId);
  return idx >= 0 ? idx : 0;
}

/**
 * Avanza o arretra lo slider programmi in Home con wrap ciclico pulito.
 */
export function stepSliderIndex(current: number, delta: -1 | 1, total: number): number {
  if (total <= 1) {
    return 0;
  }
  const safeCurrent = ((Math.trunc(current) % total) + total) % total;
  return (safeCurrent + delta + total) % total;
}

export interface UpsertSetupProgramResult {
  nextPrograms: WorkoutProgram[];
  savedProgram: WorkoutProgram;
  action: 'created' | 'updated';
}

function clampField(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * Salva la configurazione corrente della schermata Setting come programma:
 * - Se esiste già un programma nella stessa disciplina con lo stesso nome (case-insensitive),
 *   aggiorna i parametri in-place evitando duplicati identici nello slider Home.
 * - Altrimenti crea un nuovo programma in cima alla lista rispettando `MAX_STORED_PROGRAMS`.
 */
export function upsertSavedProgramFromSetup(
  existingPrograms: WorkoutProgram[],
  params: {
    discipline: DisciplineMode;
    config: QuickSetupConfig;
    customName?: string;
    fallbackName: string;
    now?: number;
    idGenerator?: () => string;
  },
): UpsertSetupProgramResult | null {
  const now = params.now ?? Date.now();
  const idGenerator = params.idGenerator ?? generateUuid;
  const name =
    sanitizeTextInput(params.customName ?? '', 80) ||
    sanitizeTextInput(params.config.workoutName ?? '', 80) ||
    sanitizeTextInput(params.fallbackName, 80) ||
    getDefaultWorkoutName(params.discipline);

  const normalizedKey = name.toLowerCase();
  const matchingIndex = existingPrograms.findIndex(
    (p) => p.discipline === params.discipline && p.name.trim().toLowerCase() === normalizedKey,
  );

  const sanitizedFields = {
    name,
    discipline: params.discipline,
    rounds: clampField(params.config.rounds, PROGRAM_LIMITS.rounds.min, PROGRAM_LIMITS.rounds.max),
    workSeconds: clampField(
      params.config.workSeconds,
      PROGRAM_LIMITS.workSeconds.min,
      PROGRAM_LIMITS.workSeconds.max,
    ),
    restSeconds: clampField(
      params.config.restSeconds,
      PROGRAM_LIMITS.restSeconds.min,
      PROGRAM_LIMITS.restSeconds.max,
    ),
    prepSeconds: clampField(
      params.config.prepSeconds,
      PROGRAM_LIMITS.prepSeconds.min,
      PROGRAM_LIMITS.prepSeconds.max,
    ),
    warningSeconds: clampField(
      params.config.warningSeconds,
      PROGRAM_LIMITS.warningSeconds.min,
      PROGRAM_LIMITS.warningSeconds.max,
    ),
    repeatCount: clampField(
      params.config.repeatCount,
      PROGRAM_LIMITS.repeatCount.min,
      PROGRAM_LIMITS.repeatCount.max,
    ),
  };

  if (matchingIndex >= 0) {
    const prev = existingPrograms[matchingIndex];
    const updated: WorkoutProgram = {
      ...prev,
      ...sanitizedFields,
      updatedAt: now,
    };
    const nextPrograms = existingPrograms.map((p, idx) => (idx === matchingIndex ? updated : p));
    return {
      nextPrograms,
      savedProgram: updated,
      action: 'updated',
    };
  }

  if (existingPrograms.length >= MAX_STORED_PROGRAMS) {
    return null;
  }

  const created: WorkoutProgram = {
    id: idGenerator(),
    ...sanitizedFields,
    createdAt: now,
    updatedAt: now,
  };

  return {
    nextPrograms: [created, ...existingPrograms],
    savedProgram: created,
    action: 'created',
  };
}
