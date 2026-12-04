import { describe, expect, it } from 'vitest';
import { resolveTimerPhaseBannerLabel } from '../utils/themePalette';

describe('resolveTimerPhaseBannerLabel timer phase banner', () => {
  it('shows RANDORI for JUDO work and SPARRING for BJJ work', () => {
    expect(resolveTimerPhaseBannerLabel('WORK', 'JUDO')).toBe('RANDORI');
    expect(resolveTimerPhaseBannerLabel('WORK', 'BJJ')).toBe('SPARRING');
  });

  it('shows RECUPERO for both disciplines during rest', () => {
    expect(resolveTimerPhaseBannerLabel('REST', 'JUDO')).toBe('RECUPERO');
    expect(resolveTimerPhaseBannerLabel('REST', 'BJJ')).toBe('RECUPERO');
  });

  it('maps PREP, IDLE, and FINISHED cleanly per discipline', () => {
    expect(resolveTimerPhaseBannerLabel('PREP', 'JUDO')).toBe('PREPARAZIONE');
    expect(resolveTimerPhaseBannerLabel('PREP', 'BJJ')).toBe('PREPARAZIONE');
    expect(resolveTimerPhaseBannerLabel('IDLE', 'JUDO')).toBe('PRONTO');
    expect(resolveTimerPhaseBannerLabel('IDLE', 'BJJ')).toBe('PRONTO');
    expect(resolveTimerPhaseBannerLabel('FINISHED', 'JUDO')).toBe('SOREMADE');
    expect(resolveTimerPhaseBannerLabel('FINISHED', 'BJJ')).toBe('FINE SESSIONE');
  });

  it('displays Judo slide terms and custom workout names during WORK while normalizing defaults', () => {
    expect(resolveTimerPhaseBannerLabel('WORK', 'JUDO', 'Uchikomi')).toBe('UCHIKOMI');
    expect(resolveTimerPhaseBannerLabel('WORK', 'JUDO', 'Nagekomi')).toBe('NAGEKOMI');
    expect(resolveTimerPhaseBannerLabel('WORK', 'JUDO', 'Randori')).toBe('RANDORI');
    expect(resolveTimerPhaseBannerLabel('WORK', 'JUDO', 'Ne-Waza Sprint')).toBe('NE-WAZA SPRINT');
    expect(resolveTimerPhaseBannerLabel('WORK', 'JUDO', 'Randori Judo')).toBe('RANDORI');
    expect(resolveTimerPhaseBannerLabel('WORK', 'BJJ', 'Sparring BJJ')).toBe('SPARRING');
    expect(resolveTimerPhaseBannerLabel('WORK', 'JUDO', 'Incontro Rapido 3 MIN')).toBe('RANDORI');
    // REST always stays RECUPERO regardless of workout name
    expect(resolveTimerPhaseBannerLabel('REST', 'JUDO', 'Uchikomi')).toBe('RECUPERO');
  });
});
