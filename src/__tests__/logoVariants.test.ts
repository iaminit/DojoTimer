import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LOGO_VARIANT,
  loadLogoVariant,
  saveLogoVariant,
  STORAGE_KEYS,
} from '../services/storage';
import {
  computeLiveLogoTimerGeometry,
  computeLogoArcGeometry,
  LOGO_CX,
  LOGO_CY,
  LOGO_DEFAULT_FRACTION,
  LOGO_RADIUS,
  LOGO_STROKE_WIDTH,
  LOGO_VARIANT_SPECS,
  ORDERED_LOGO_VARIANTS,
  resolveLogoTimerPalette,
} from '../utils/logoVariants';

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

describe('Logo variants & clockwise tangent geometry', () => {
  it('defines Giallo/Rosso on black as default plus all 4 selectable variants including Judo Feltre Hinomaru', () => {
    expect(DEFAULT_LOGO_VARIANT).toBe('GIALLO_ROSSO');
    expect(ORDERED_LOGO_VARIANTS.map((v) => v.id)).toEqual([
      'GIALLO_ROSSO',
      'HINOMARU',
      'DOJO_DARK',
      'ROSSO_DOMINANTE',
    ]);
    expect(LOGO_VARIANT_SPECS.HINOMARU).toMatchObject({
      bg: '#FFFFFF',
      mainArc: '#141414',
      shortArc: '#E10511',
      dot: '#E10511',
    });
    expect(LOGO_VARIANT_SPECS.GIALLO_ROSSO).toMatchObject({
      bg: '#000000',
      mainArc: '#FFD600',
      shortArc: '#FF3B30',
      dot: '#FFD600',
    });
  });

  it('advances strictly clockwise (12 -> 3 -> 6 -> 9 -> 12) and keeps exact cap tangency', () => {
    const g25 = computeLogoArcGeometry(0.25);
    const g50 = computeLogoArcGeometry(0.5);
    const g75 = computeLogoArcGeometry(LOGO_DEFAULT_FRACTION);

    expect(g25.mainStartRad).toBeCloseTo(-Math.PI / 2, 6);
    expect(g25.mainEndRad).toBeLessThan(g50.mainEndRad);
    expect(g50.mainEndRad).toBeLessThan(g75.mainEndRad);
    expect(g75.hasShortArc).toBe(true);

    // Euclidean distance between rounded cap centers at BOTH ends must equal STROKE_W (28px = 2 * 14px radius)
    const pt = (rad: number) => [
      LOGO_CX + LOGO_RADIUS * Math.cos(rad),
      LOGO_CY + LOGO_RADIUS * Math.sin(rad),
    ];
    const [mEndX, mEndY] = pt(g75.mainEndRad);
    const [sStartX, sStartY] = pt(g75.shortStartRad);
    const dist1 = Math.hypot(sStartX - mEndX, sStartY - mEndY);
    expect(dist1).toBeCloseTo(LOGO_STROKE_WIDTH, 2);

    const [sEndX, sEndY] = pt(g75.shortEndRad);
    const [mStartX, mStartY] = pt(g75.mainStartRad);
    const dist2 = Math.hypot(mStartX - sEndX, mStartY - sEndY);
    expect(dist2).toBeCloseTo(LOGO_STROKE_WIDTH, 2);
  });
});

describe('Logo variant persistence', () => {
  let mem: Storage;

  beforeEach(() => {
    mem = createMemoryStorage();
    vi.stubGlobal('window', { localStorage: mem });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defaults to GIALLO_ROSSO, persists all 4 variants, and ignores corrupted storage', () => {
    expect(loadLogoVariant()).toBe('GIALLO_ROSSO');
    for (const v of ['HINOMARU', 'DOJO_DARK', 'ROSSO_DOMINANTE', 'GIALLO_ROSSO'] as const) {
      saveLogoVariant(v);
      expect(loadLogoVariant()).toBe(v);
    }
    mem.setItem(STORAGE_KEYS.LOGO_VARIANT, 'INVALID_VALUE');
    expect(loadLogoVariant()).toBe('GIALLO_ROSSO');
  });
});

describe('Modalità 3 (LOGO) live geometry & palette', () => {
  it('computes continuous clockwise [0..1] geometry with full circle closure at 100%', () => {
    const start = computeLiveLogoTimerGeometry(0);
    expect(start.progress).toBe(0);
    expect(start.isFullMainCircle).toBe(false);
    expect(start.hasShortArc).toBe(true);
    expect(start.shortOpacity).toBe(1);
    expect(start.mainArcPath.startsWith('M ')).toBe(true);
    expect(start.shortArcPath.startsWith('M ')).toBe(true);
    expect(start.wedgePath.endsWith(' Z')).toBe(true);

    const mid = computeLiveLogoTimerGeometry(0.75);
    expect(mid.isFullMainCircle).toBe(false);
    expect(mid.hasShortArc).toBe(true);
    expect(mid.shortOpacity).toBe(1);

    const almostDone = computeLiveLogoTimerGeometry(0.95);
    expect(almostDone.isFullMainCircle).toBe(false);
    expect(almostDone.hasShortArc).toBe(true);
    expect(almostDone.shortOpacity).toBeGreaterThan(0);
    expect(almostDone.shortOpacity).toBeLessThanOrEqual(1);

    const done = computeLiveLogoTimerGeometry(1);
    expect(done.progress).toBe(1);
    expect(done.isFullMainCircle).toBe(true);
    expect(done.hasShortArc).toBe(false);
    expect(done.shortOpacity).toBe(0);

    const invalid = computeLiveLogoTimerGeometry(Number.NaN);
    expect(invalid.progress).toBe(0);
    expect(invalid.hasShortArc).toBe(true);
  });

  it('resolves variant-faithful WORK palette, light Hinomaru dial, urgent <=9s, REST, PREP and PAUSED', () => {
    const gialloWork = resolveLogoTimerPalette('GIALLO_ROSSO', 'WORK', 120, false);
    expect(gialloWork).toMatchObject({
      isLightDial: false,
      dialBg: '#000000',
      digitColor: '#FFFFFF',
      mainArc: '#FFD600',
      shortArc: '#FF3B30',
      dot: '#FFD600',
      accentHex: '#FFD600',
      isUrgent: false,
    });

    const hinomaruWork = resolveLogoTimerPalette('HINOMARU', 'WORK', 90, false);
    expect(hinomaruWork).toMatchObject({
      isLightDial: true,
      dialBg: '#FFFFFF',
      digitColor: '#141414',
      mainArc: '#141414',
      shortArc: '#E10511',
      dot: '#E10511',
      accentHex: '#E10511',
      isUrgent: false,
    });

    const hinomaruUrgent = resolveLogoTimerPalette('HINOMARU', 'WORK', 5, false);
    expect(hinomaruUrgent.isUrgent).toBe(true);
    expect(hinomaruUrgent.digitColor).toBe('#E10511');

    const darkUrgent = resolveLogoTimerPalette('DOJO_DARK', 'WORK', 9, false);
    expect(darkUrgent.isUrgent).toBe(true);
    expect(darkUrgent.digitColor).toBe('#FF4D4D');

    const rest = resolveLogoTimerPalette('GIALLO_ROSSO', 'REST', 45, false);
    expect(rest.mainArc).toBe('#00E5FF');
    expect(rest.accentHex).toBe('#00E5FF');
    expect(rest.isUrgent).toBe(false);

    const prep = resolveLogoTimerPalette('ROSSO_DOMINANTE', 'PREP', 5, false);
    expect(prep.mainArc).toBe('#FFAB00');
    expect(prep.isUrgent).toBe(false);

    const paused = resolveLogoTimerPalette('GIALLO_ROSSO', 'WORK', 5, true);
    expect(paused.mainArc).toBe('#94A3B8');
    expect(paused.isUrgent).toBe(false);
  });
});
