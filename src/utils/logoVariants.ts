import type { LogoVariant, TimerPhase } from '../types/timer';

export interface LogoVariantSpec {
  id: LogoVariant;
  title: string;
  subtitle: string;
  bg: string;
  borderRing: string;
  mainArc: string;
  shortArc: string;
  wedgeColor: string;
  wedgeOpacity: number;
  dot: string;
}

export const LOGO_CX = 256;
export const LOGO_CY = 256;
export const LOGO_RADIUS = 176;
export const LOGO_WEDGE_RADIUS = 174;
export const LOGO_STROKE_WIDTH = 28;
export const LOGO_WEDGE_STROKE_WIDTH = 26;
export const LOGO_DOT_RADIUS = 46;
export const LOGO_DEFAULT_FRACTION = 830 / (2 * Math.PI * LOGO_RADIUS); // ~0.75056 (12 -> 9)
export const LOGO_TANGENT_DELTA_RAD = 2 * Math.asin(LOGO_STROKE_WIDTH / (2 * LOGO_RADIUS));

/** Dimensioni anello SVG ingrandito per Modalità 3 (cerchio intorno alle cifre in portrait) */
export const LOGO_TIMER_RING_RADIUS = 212;
export const LOGO_TIMER_RING_WEDGE_RADIUS = 210;
export const LOGO_TIMER_RING_STROKE_WIDTH = 26;
export const LOGO_TIMER_RING_WEDGE_STROKE_WIDTH = 24;

export interface LogoTimerPalette {
  variant: LogoVariant;
  isLightDial: boolean;
  dialBg: string;
  dialBorder: string;
  digitColor: string;
  mainArc: string;
  shortArc: string;
  wedgeColor: string;
  wedgeOpacity: number;
  dot: string;
  accentHex: string;
  accentRgb: string;
  isUrgent: boolean;
}

const VARIANT_WORK_ACCENTS: Record<LogoVariant, { hex: string; rgb: string }> = {
  GIALLO_ROSSO: { hex: '#FFD600', rgb: '255, 214, 0' },
  HINOMARU: { hex: '#E10511', rgb: '225, 5, 17' },
  DOJO_DARK: { hex: '#E10511', rgb: '225, 5, 17' },
  ROSSO_DOMINANTE: { hex: '#E10511', rgb: '225, 5, 17' },
};

/**
 * Risolve la palette live della Modalità 3 (Logo SVG) coerente con la variante scelta
 * (GIALLO_ROSSO, HINOMARU, DOJO_DARK, ROSSO_DOMINANTE) e lo stato di fase del timer.
 */
export function resolveLogoTimerPalette(
  variant: LogoVariant,
  phase: TimerPhase,
  remainingDisplaySeconds: number,
  isPaused: boolean,
): LogoTimerPalette {
  const spec = LOGO_VARIANT_SPECS[variant] ?? LOGO_VARIANT_SPECS.GIALLO_ROSSO;
  const isLightDial = spec.id === 'HINOMARU';
  const isUrgent =
    phase === 'WORK' && !isPaused && remainingDisplaySeconds > 0 && remainingDisplaySeconds <= 9;

  if (isPaused) {
    return {
      variant: spec.id,
      isLightDial,
      dialBg: spec.bg,
      dialBorder: spec.borderRing,
      digitColor: isLightDial ? '#334155' : '#E2E8F0',
      mainArc: '#94A3B8',
      shortArc: isLightDial ? '#CBD5E1' : '#475569',
      wedgeColor: '#94A3B8',
      wedgeOpacity: isLightDial ? 0.14 : 0.16,
      dot: '#94A3B8',
      accentHex: '#94A3B8',
      accentRgb: '148, 163, 184',
      isUrgent: false,
    };
  }

  if (phase === 'REST') {
    return {
      variant: spec.id,
      isLightDial,
      dialBg: spec.bg,
      dialBorder: spec.borderRing,
      digitColor: isLightDial ? '#0F172A' : '#FFFFFF',
      mainArc: isLightDial ? '#0284C7' : '#00E5FF',
      shortArc: isLightDial ? '#2563EB' : '#2979FF',
      wedgeColor: isLightDial ? '#0284C7' : '#38BDF8',
      wedgeOpacity: isLightDial ? 0.16 : 0.22,
      dot: isLightDial ? '#0284C7' : '#00E5FF',
      accentHex: '#00E5FF',
      accentRgb: '0, 229, 255',
      isUrgent: false,
    };
  }

  if (phase === 'PREP') {
    return {
      variant: spec.id,
      isLightDial,
      dialBg: spec.bg,
      dialBorder: spec.borderRing,
      digitColor: isLightDial ? '#141414' : '#FFFFFF',
      mainArc: isLightDial ? '#D97706' : '#FFAB00',
      shortArc: isLightDial ? '#E10511' : '#FFD600',
      wedgeColor: isLightDial ? '#D97706' : '#FBBF24',
      wedgeOpacity: isLightDial ? 0.16 : 0.2,
      dot: isLightDial ? '#D97706' : '#FFAB00',
      accentHex: '#FFAB00',
      accentRgb: '255, 171, 0',
      isUrgent: false,
    };
  }

  const workAccent = VARIANT_WORK_ACCENTS[spec.id] ?? VARIANT_WORK_ACCENTS.GIALLO_ROSSO;
  return {
    variant: spec.id,
    isLightDial,
    dialBg: spec.bg,
    dialBorder: spec.borderRing,
    digitColor: isUrgent
      ? isLightDial
        ? '#E10511'
        : '#FF4D4D'
      : isLightDial
        ? '#141414'
        : '#FFFFFF',
    mainArc: spec.mainArc,
    shortArc: spec.shortArc,
    wedgeColor: spec.wedgeColor,
    wedgeOpacity: spec.wedgeOpacity,
    dot: spec.dot,
    accentHex: isUrgent ? '#FF4D4D' : workAccent.hex,
    accentRgb: isUrgent ? '255, 77, 77' : workAccent.rgb,
    isUrgent,
  };
}

export const LOGO_VARIANT_SPECS: Record<LogoVariant, LogoVariantSpec> = {
  HINOMARU: {
    id: 'HINOMARU',
    title: 'HINOMARU',
    subtitle: 'JUDO FELTRE',
    bg: '#FFFFFF',
    borderRing: 'rgba(0, 0, 0, 0.14)',
    mainArc: '#141414',
    shortArc: '#E10511',
    wedgeColor: '#6B7280',
    wedgeOpacity: 0.18,
    dot: '#E10511',
  },
  DOJO_DARK: {
    id: 'DOJO_DARK',
    title: 'DOJO DARK',
    subtitle: 'NERO & ROSSO',
    bg: '#000000',
    borderRing: 'rgba(255, 255, 255, 0.16)',
    mainArc: '#FFFFFF',
    shortArc: '#E10511',
    wedgeColor: '#9CA3AF',
    wedgeOpacity: 0.22,
    dot: '#E10511',
  },
  ROSSO_DOMINANTE: {
    id: 'ROSSO_DOMINANTE',
    title: 'ROSSO',
    subtitle: 'ARCO ROSSO',
    bg: '#000000',
    borderRing: 'rgba(255, 255, 255, 0.16)',
    mainArc: '#E10511',
    shortArc: '#FFFFFF',
    wedgeColor: '#FFFFFF',
    wedgeOpacity: 0.16,
    dot: '#FFFFFF',
  },
  GIALLO_ROSSO: {
    id: 'GIALLO_ROSSO',
    title: 'GIALLO / ROSSO',
    subtitle: 'CLASSICO DOJO',
    bg: '#000000',
    borderRing: 'rgba(255, 255, 255, 0.16)',
    mainArc: '#FFD600',
    shortArc: '#FF3B30',
    wedgeColor: '#B0B8C4',
    wedgeOpacity: 0.24,
    dot: '#FFD600',
  },
};

export const ORDERED_LOGO_VARIANTS: readonly LogoVariantSpec[] = [
  LOGO_VARIANT_SPECS.GIALLO_ROSSO,
  LOGO_VARIANT_SPECS.HINOMARU,
  LOGO_VARIANT_SPECS.DOJO_DARK,
  LOGO_VARIANT_SPECS.ROSSO_DOMINANTE,
];

export interface LogoArcGeometry {
  clampedFraction: number;
  mainStartRad: number;
  mainEndRad: number;
  hasShortArc: boolean;
  shortStartRad: number;
  shortEndRad: number;
  mainArcPath: string;
  shortArcPath: string;
  wedgePath: string;
}

function pointOnCircle(radius: number, rad: number): [string, string] {
  return [
    (LOGO_CX + radius * Math.cos(rad)).toFixed(2),
    (LOGO_CY + radius * Math.sin(rad)).toFixed(2),
  ];
}

function buildSvgArc(radius: number, startRad: number, endRad: number): string {
  let sweep = endRad - startRad;
  while (sweep < 0) sweep += Math.PI * 2;
  const largeArc = sweep > Math.PI ? 1 : 0;
  const [x1, y1] = pointOnCircle(radius, startRad);
  const [x2, y2] = pointOnCircle(radius, endRad);
  return `M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}`;
}

function buildSvgWedge(radius: number, startRad: number, endRad: number): string {
  let sweep = endRad - startRad;
  while (sweep < 0) sweep += Math.PI * 2;
  const largeArc = sweep > Math.PI ? 1 : 0;
  const [x1, y1] = pointOnCircle(radius, startRad);
  const [x2, y2] = pointOnCircle(radius, endRad);
  return `M ${LOGO_CX} ${LOGO_CY} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`;
}

export interface LiveLogoTimerGeometry {
  progress: number;
  isFullMainCircle: boolean;
  mainArcPath: string;
  hasShortArc: boolean;
  shortOpacity: number;
  shortArcPath: string;
  wedgePath: string;
}

export interface LiveLogoGeometryOptions {
  radius?: number;
  wedgeRadius?: number;
  strokeWidth?: number;
}

/**
 * Calcola in senso ORARIO (12 -> 3 -> 6 -> 9 -> 12) gli archi tangenti e la fetta
 * di torta arrotondata sull'intero intervallo continuo [0..1] per il timer live a 60fps.
 */
export function computeLiveLogoTimerGeometry(
  progress: number,
  options: LiveLogoGeometryOptions = {},
): LiveLogoTimerGeometry {
  const radius = options.radius ?? LOGO_TIMER_RING_RADIUS;
  const wedgeRadius = options.wedgeRadius ?? LOGO_TIMER_RING_WEDGE_RADIUS;
  const strokeWidth = options.strokeWidth ?? LOGO_TIMER_RING_STROKE_WIDTH;
  const p = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;

  if (p >= 0.998) {
    return {
      progress: 1,
      isFullMainCircle: true,
      mainArcPath: '',
      hasShortArc: false,
      shortOpacity: 0,
      shortArcPath: '',
      wedgePath: '',
    };
  }

  const deltaRad = 2 * Math.asin(Math.min(0.99, strokeWidth / (2 * radius)));
  const mainStartRad = -Math.PI / 2;
  const mainSweep = Math.max(0.002, p * Math.PI * 2);
  const mainEndRad = mainStartRad + mainSweep;
  const shortStartRad = mainEndRad + deltaRad;
  const shortEndRad = mainStartRad + Math.PI * 2 - deltaRad;
  const shortSweep = shortEndRad - shortStartRad;
  const hasShortArc = shortSweep > 0.005;
  const shortOpacity = hasShortArc ? Math.min(1, shortSweep / 0.14) : 0;

  return {
    progress: p,
    isFullMainCircle: false,
    mainArcPath: buildSvgArc(radius, mainStartRad, mainEndRad),
    hasShortArc,
    shortOpacity,
    shortArcPath: hasShortArc ? buildSvgArc(radius, shortStartRad, shortEndRad) : '',
    wedgePath: hasShortArc ? buildSvgWedge(wedgeRadius, shortStartRad, shortEndRad) : '',
  };
}

/**
 * Calcola in senso ORARIO (12 -> 3 -> 6 -> 9 -> 12) gli archi tangenti e la fetta
 * di torta sottesa dall'arco corto del logo Dojo Timer.
 * - `fraction` = frazione trascorsa [0.06..0.92] (default ~0.75 = posa statica 12 -> 9).
 */
export function computeLogoArcGeometry(fraction: number = LOGO_DEFAULT_FRACTION): LogoArcGeometry {
  const safe = Number.isFinite(fraction) ? fraction : LOGO_DEFAULT_FRACTION;
  const clampedFraction = Math.min(0.92, Math.max(0.06, safe));

  const mainStartRad = -Math.PI / 2;
  const mainEndRad = mainStartRad + clampedFraction * Math.PI * 2;
  const shortStartRad = mainEndRad + LOGO_TANGENT_DELTA_RAD;
  const shortEndRad = mainStartRad + Math.PI * 2 - LOGO_TANGENT_DELTA_RAD;
  const hasShortArc = shortEndRad - shortStartRad > 0.04;

  return {
    clampedFraction,
    mainStartRad,
    mainEndRad,
    hasShortArc,
    shortStartRad,
    shortEndRad,
    mainArcPath: buildSvgArc(LOGO_RADIUS, mainStartRad, mainEndRad),
    shortArcPath: hasShortArc ? buildSvgArc(LOGO_RADIUS, shortStartRad, shortEndRad) : '',
    wedgePath: hasShortArc ? buildSvgWedge(LOGO_WEDGE_RADIUS, shortStartRad, shortEndRad) : '',
  };
}
