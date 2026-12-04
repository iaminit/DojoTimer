import type { LogoVariant } from '../types/timer';
import {
  computeLogoArcGeometry,
  LOGO_CX,
  LOGO_CY,
  LOGO_DEFAULT_FRACTION,
  LOGO_DOT_RADIUS,
  LOGO_STROKE_WIDTH,
  LOGO_VARIANT_SPECS,
  LOGO_WEDGE_STROKE_WIDTH,
} from '../utils/logoVariants';

interface DojoLogoMarkProps {
  variant: LogoVariant;
  fraction?: number;
  className?: string;
  decorative?: boolean;
}

/**
 * Icona vettoriale Dojo Timer nella variante selezionata:
 * - HINOMARU (B · Judo Feltre: bianco, nero sumi, rosso #E10511)
 * - DOJO_DARK (A · Nero, bianco, sole rosso #E10511)
 * - ROSSO_DOMINANTE (C · Nero, arco rosso #E10511, bianco)
 * - GIALLO_ROSSO (D · Classico Dojo giallo #FFD600 + arco rosso tangente)
 */
export function DojoLogoMark({
  variant,
  fraction = LOGO_DEFAULT_FRACTION,
  className = 'h-10 w-10 rounded-xl',
  decorative = true,
}: DojoLogoMarkProps) {
  const spec = LOGO_VARIANT_SPECS[variant] ?? LOGO_VARIANT_SPECS.GIALLO_ROSSO;
  const geo = computeLogoArcGeometry(fraction);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      className={className}
      style={{ boxShadow: `inset 0 0 0 1px ${spec.borderRing}` }}
      aria-hidden={decorative ? 'true' : undefined}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : `Logo Dojo Timer ${spec.title}`}
    >
      <rect width="512" height="512" fill={spec.bg} />
      {geo.hasShortArc && (
        <g opacity={spec.wedgeOpacity}>
          <path
            d={geo.wedgePath}
            fill={spec.wedgeColor}
            stroke={spec.wedgeColor}
            strokeWidth={LOGO_WEDGE_STROKE_WIDTH}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </g>
      )}
      {geo.hasShortArc && (
        <path
          d={geo.shortArcPath}
          fill="none"
          stroke={spec.shortArc}
          strokeWidth={LOGO_STROKE_WIDTH}
          strokeLinecap="round"
        />
      )}
      <path
        d={geo.mainArcPath}
        fill="none"
        stroke={spec.mainArc}
        strokeWidth={LOGO_STROKE_WIDTH}
        strokeLinecap="round"
      />
      <circle cx={LOGO_CX} cy={LOGO_CY} r={LOGO_DOT_RADIUS} fill={spec.dot} />
    </svg>
  );
}
