import type { LogoVariant } from '../types/timer';
import {
  computeLogoArcGeometry,
  LOGO_CX,
  LOGO_CY,
  LOGO_DEFAULT_FRACTION,
  LOGO_DOT_RADIUS,
  LOGO_RADIUS,
  LOGO_STROKE_WIDTH,
  LOGO_VARIANT_SPECS,
  LOGO_WEDGE_RADIUS,
  LOGO_WEDGE_STROKE_WIDTH,
} from '../utils/logoVariants';
import { isNativeAndroidRuntime } from './nativeAndroid';

const FAVICON_SIZE = 64;
const DEFAULT_DOCUMENT_TITLE = 'Dojo Timer — Judo & BJJ Tatami Timer';

let cachedCanvas: HTMLCanvasElement | null = null;
let cachedWedgeCanvas: HTMLCanvasElement | null = null;
let lastRenderedSignature = '';

function getCanvasPair(): {
  main: HTMLCanvasElement;
  wedge: HTMLCanvasElement;
} | null {
  if (typeof document === 'undefined') {
    return null;
  }
  if (!cachedCanvas) {
    cachedCanvas = document.createElement('canvas');
    cachedCanvas.width = FAVICON_SIZE;
    cachedCanvas.height = FAVICON_SIZE;
  }
  if (!cachedWedgeCanvas) {
    cachedWedgeCanvas = document.createElement('canvas');
    cachedWedgeCanvas.width = FAVICON_SIZE;
    cachedWedgeCanvas.height = FAVICON_SIZE;
  }
  return { main: cachedCanvas, wedge: cachedWedgeCanvas };
}

function getOrCreateFaviconLink(): HTMLLinkElement | null {
  if (typeof document === 'undefined' || !document.head) {
    return null;
  }
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  return link;
}

export interface LiveFaviconUpdate {
  variant: LogoVariant;
  timerActive: boolean;
  /** Frazione trascorsa [0..1] in senso orario quando `timerActive` è true */
  fillProgress?: number;
  /** Testo tempo rimanente opzionale per il titolo della scheda browser (es. "02:15") */
  timeText?: string;
  phaseLabel?: string;
  isPaused?: boolean;
}

/**
 * Aggiorna dinamicamente la favicon della scheda browser (Chrome / Edge / Firefox / PWA desktop)
 * nella variante scelta (Hinomaru, Dojo Dark, Rosso, Giallo/Rosso) e, durante il timer attivo,
 * la anima in senso orario sincronizzata con l'avanzamento del round.
 */
export function updateLiveFavicon(params: LiveFaviconUpdate): void {
  if (typeof document === 'undefined' || isNativeAndroidRuntime()) {
    return;
  }

  // Update browser tab title cleanly
  if (params.timerActive && params.timeText) {
    const prefix = params.isPaused
      ? `⏸ ${params.timeText}`
      : params.phaseLabel
        ? `${params.timeText} • ${params.phaseLabel}`
        : params.timeText;
    const nextTitle = `${prefix} — Dojo Timer`;
    if (document.title !== nextTitle) {
      document.title = nextTitle;
    }
  } else if (document.title !== DEFAULT_DOCUMENT_TITLE) {
    document.title = DEFAULT_DOCUMENT_TITLE;
  }

  // Quantize progress to ~36 angular steps (every 10°) to avoid pointless 60fps DOM churn
  const rawFraction = params.timerActive
    ? Math.min(0.92, Math.max(0.06, params.fillProgress ?? LOGO_DEFAULT_FRACTION))
    : LOGO_DEFAULT_FRACTION;
  const quantized = params.timerActive ? Math.round(rawFraction * 36) / 36 : rawFraction;
  const signature = `${params.variant}|${params.timerActive ? '1' : '0'}|${quantized.toFixed(3)}|${params.isPaused ? 'P' : 'R'}`;
  if (signature === lastRenderedSignature) {
    return;
  }

  const pair = getCanvasPair();
  const link = getOrCreateFaviconLink();
  if (!pair || !link) {
    return;
  }
  const ctx = pair.main.getContext('2d');
  const wCtx = pair.wedge.getContext('2d');
  if (!ctx || !wCtx) {
    return;
  }

  const spec = LOGO_VARIANT_SPECS[params.variant] ?? LOGO_VARIANT_SPECS.GIALLO_ROSSO;
  const geo = computeLogoArcGeometry(quantized);
  const scale = FAVICON_SIZE / 512;

  ctx.save();
  ctx.clearRect(0, 0, FAVICON_SIZE, FAVICON_SIZE);

  // Rounded-square tile background matching modern browser tabs
  const cornerR = 10 * scale * 10; // ~12.5px at 64px
  ctx.fillStyle = spec.bg;
  ctx.beginPath();
  ctx.moveTo(cornerR, 0);
  ctx.lineTo(FAVICON_SIZE - cornerR, 0);
  ctx.quadraticCurveTo(FAVICON_SIZE, 0, FAVICON_SIZE, cornerR);
  ctx.lineTo(FAVICON_SIZE, FAVICON_SIZE - cornerR);
  ctx.quadraticCurveTo(FAVICON_SIZE, FAVICON_SIZE, FAVICON_SIZE - cornerR, FAVICON_SIZE);
  ctx.lineTo(cornerR, FAVICON_SIZE);
  ctx.quadraticCurveTo(0, FAVICON_SIZE, 0, FAVICON_SIZE - cornerR);
  ctx.lineTo(0, cornerR);
  ctx.quadraticCurveTo(0, 0, cornerR, 0);
  ctx.closePath();
  ctx.fill();

  const cx = LOGO_CX * scale;
  const cy = LOGO_CY * scale;
  const r = LOGO_RADIUS * scale;
  const rWedge = LOGO_WEDGE_RADIUS * scale;
  const strokeW = LOGO_STROKE_WIDTH * scale;
  const wedgeStrokeW = LOGO_WEDGE_STROKE_WIDTH * scale;
  const dotR = LOGO_DOT_RADIUS * scale;

  // 1. Rounded semi-transparent pie slice (composited on offscreen canvas so fill+stroke stay flat)
  if (geo.hasShortArc) {
    wCtx.clearRect(0, 0, FAVICON_SIZE, FAVICON_SIZE);
    wCtx.fillStyle = spec.wedgeColor;
    wCtx.strokeStyle = spec.wedgeColor;
    wCtx.lineWidth = wedgeStrokeW;
    wCtx.lineJoin = 'round';
    wCtx.lineCap = 'round';
    wCtx.beginPath();
    wCtx.moveTo(cx, cy);
    wCtx.arc(cx, cy, rWedge, geo.shortStartRad, geo.shortEndRad, false);
    wCtx.closePath();
    wCtx.fill();
    wCtx.stroke();

    ctx.save();
    ctx.globalAlpha = spec.wedgeOpacity;
    ctx.drawImage(pair.wedge, 0, 0);
    ctx.restore();

    // 2. Short tangent rounded arc
    ctx.strokeStyle = spec.shortArc;
    ctx.lineWidth = strokeW;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r, geo.shortStartRad, geo.shortEndRad, false);
    ctx.stroke();
  }

  // 3. Main clockwise arc (12 -> elapsed)
  ctx.strokeStyle = params.isPaused ? '#94A3B8' : spec.mainArc;
  ctx.lineWidth = strokeW;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, r, geo.mainStartRad, geo.mainEndRad, false);
  ctx.stroke();

  // 4. Center dot
  ctx.fillStyle = spec.dot;
  ctx.beginPath();
  ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  try {
    const dataUrl = pair.main.toDataURL('image/png');
    link.type = 'image/png';
    link.href = dataUrl;
    lastRenderedSignature = signature;
  } catch {
    // Ignore canvas export errors in restricted contexts
  }
}

export function resetLiveFaviconCache(): void {
  lastRenderedSignature = '';
}
