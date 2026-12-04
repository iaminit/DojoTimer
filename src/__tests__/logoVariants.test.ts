import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LOGO_VARIANT,
  loadLogoVariant,
  saveLogoVariant,
  STORAGE_KEYS,
} from '../services/storage';
import {
  computeLogoArcGeometry,
  LOGO_CX,
  LOGO_CY,
  LOGO_DEFAULT_FRACTION,
  LOGO_RADIUS,
  LOGO_STROKE_WIDTH,
  LOGO_VARIANT_SPECS,
  ORDERED_LOGO_VARIANTS,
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
  it('defines Hinomaru (B) as default with Judo Feltre palette plus all 4 selectable variants', () => {
    expect(DEFAULT_LOGO_VARIANT).toBe('HINOMARU');
    expect(ORDERED_LOGO_VARIANTS.map((v) => v.id)).toEqual([
      'HINOMARU',
      'DOJO_DARK',
      'ROSSO_DOMINANTE',
      'GIALLO_ROSSO',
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

  it('defaults to HINOMARU, persists all 4 variants, and ignores corrupted storage', () => {
    expect(loadLogoVariant()).toBe('HINOMARU');
    for (const v of ['DOJO_DARK', 'ROSSO_DOMINANTE', 'GIALLO_ROSSO', 'HINOMARU'] as const) {
      saveLogoVariant(v);
      expect(loadLogoVariant()).toBe(v);
    }
    mem.setItem(STORAGE_KEYS.LOGO_VARIANT, 'INVALID_VALUE');
    expect(loadLogoVariant()).toBe('HINOMARU');
  });
});
