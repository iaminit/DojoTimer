import type { LogoVariant } from '../types/timer';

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
  LOGO_VARIANT_SPECS.HINOMARU,
  LOGO_VARIANT_SPECS.DOJO_DARK,
  LOGO_VARIANT_SPECS.ROSSO_DOMINANTE,
  LOGO_VARIANT_SPECS.GIALLO_ROSSO,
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
