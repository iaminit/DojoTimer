import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const resDir = resolve(__dirname, '..', 'android', 'app', 'src', 'main', 'res');

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgbaBuffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    rgbaBuffer.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

// Variant B — Hinomaru (Judo Feltre: #FFFFFF bg, #141414 main arc, #E10511 red arc & center dot, #6B7280 18% pie slice)
const TWO_PI = Math.PI * 2;
const R = 176;
const R_WEDGE = 174;
const STROKE_W = 28;
const HW = STROKE_W / 2;
const WEDGE_HW = 13;
const DOT_R = 46;
const MAIN_START = -Math.PI / 2;
const MAIN_SWEEP = (830 / (TWO_PI * R)) * TWO_PI;
const MAIN_END = MAIN_START + MAIN_SWEEP;
const DELTA_RAD = 2 * Math.asin(STROKE_W / (2 * R));
const SHORT_START = MAIN_END + DELTA_RAD;
const SHORT_END = MAIN_START + TWO_PI - DELTA_RAD;
const SHORT_SWEEP = SHORT_END - SHORT_START;

const mainX0 = 256 + R * Math.cos(MAIN_START);
const mainY0 = 256 + R * Math.sin(MAIN_START);
const mainX1 = 256 + R * Math.cos(MAIN_END);
const mainY1 = 256 + R * Math.sin(MAIN_END);

const shortX0 = 256 + R * Math.cos(SHORT_START);
const shortY0 = 256 + R * Math.sin(SHORT_START);
const shortX1 = 256 + R * Math.cos(SHORT_END);
const shortY1 = 256 + R * Math.sin(SHORT_END);

const wedgeX0 = 256 + R_WEDGE * Math.cos(SHORT_START);
const wedgeY0 = 256 + R_WEDGE * Math.sin(SHORT_START);
const wedgeX1 = 256 + R_WEDGE * Math.cos(SHORT_END);
const wedgeY1 = 256 + R_WEDGE * Math.sin(SHORT_END);

function normAngle(a) {
  let r = a % TWO_PI;
  if (r < 0) r += TWO_PI;
  return r;
}

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  const t = lenSq > 0 ? Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq)) : 0;
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function distToArc(px, py, radius, startRad, sweep, x0, y0, x1, y1) {
  const dx = px - 256;
  const dy = py - 256;
  const rel = normAngle(Math.atan2(dy, dx) - startRad);
  if (rel <= sweep) {
    return Math.abs(Math.hypot(dx, dy) - radius);
  }
  return Math.min(Math.hypot(px - x0, py - y0), Math.hypot(px - x1, py - y1));
}

function insideRoundedWedge(px, py) {
  const dx = px - 256;
  const dy = py - 256;
  const dist = Math.hypot(dx, dy);
  const rel = normAngle(Math.atan2(dy, dx) - SHORT_START);
  if (rel <= SHORT_SWEEP && dist <= R_WEDGE) {
    return true;
  }
  const dArc = distToArc(px, py, R_WEDGE, SHORT_START, SHORT_SWEEP, wedgeX0, wedgeY0, wedgeX1, wedgeY1);
  if (dArc <= WEDGE_HW) return true;
  if (distToSegment(px, py, 256, 256, wedgeX0, wedgeY0) <= WEDGE_HW) return true;
  if (distToSegment(px, py, 256, 256, wedgeX1, wedgeY1) <= WEDGE_HW) return true;
  return false;
}

function renderDojoLauncherPixels(
  size,
  { transparentBg = false, scale = 1.0, roundClip = false } = {},
) {
  const buf = Buffer.alloc(size * size * 4);
  const samples = 4;
  const invSamples = 1 / (samples * samples);
  const halfSize = size / 2;
  const invScale = 512 / (size * scale);
  const clipR = size * 0.48;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (let sy = 0; sy < samples; sy++) {
        const fy = y + (sy + 0.5) / samples;
        const py = 256 + (fy - halfSize) * invScale;
        for (let sx = 0; sx < samples; sx++) {
          const fx = x + (sx + 0.5) / samples;
          const px = 256 + (fx - halfSize) * invScale;

          if (roundClip && !transparentBg && Math.hypot(fx - halfSize, fy - halfSize) > clipR) {
            continue;
          }

          let r = transparentBg ? 0 : 255;
          let g = transparentBg ? 0 : 255;
          let b = transparentBg ? 0 : 255;
          let a = transparentBg ? 0 : 1;

          // 1. Rounded semi-transparent pie slice (#6B7280 @ 18% alpha)
          if (insideRoundedWedge(px, py)) {
            const wa = 0.18;
            if (transparentBg) {
              r = 107;
              g = 114;
              b = 128;
              a = wa;
            } else {
              r = r * (1 - wa) + 107 * wa;
              g = g * (1 - wa) + 114 * wa;
              b = b * (1 - wa) + 128 * wa;
              a = 1;
            }
          }

          // 2. Short tangent rounded red arc (#E10511)
          if (
            distToArc(px, py, R, SHORT_START, SHORT_SWEEP, shortX0, shortY0, shortX1, shortY1) <= HW
          ) {
            r = 225;
            g = 5;
            b = 17;
            a = 1;
          }

          // 3. Main 3/4 rounded sumi-black arc (#141414)
          if (distToArc(px, py, R, MAIN_START, MAIN_SWEEP, mainX0, mainY0, mainX1, mainY1) <= HW) {
            r = 20;
            g = 20;
            b = 20;
            a = 1;
          }

          // 4. Hinomaru red center dot (#E10511)
          if (Math.hypot(px - 256, py - 256) <= DOT_R) {
            r = 225;
            g = 5;
            b = 17;
            a = 1;
          }

          // Premultiplied accumulation for clean alpha anti-aliasing
          accR += r * a;
          accG += g * a;
          accB += b * a;
          accA += a;
        }
      }

      const idx = (y * size + x) * 4;
      const outA = accA * invSamples;
      if (outA > 0.0001) {
        buf[idx] = Math.min(255, Math.round(accR / accA));
        buf[idx + 1] = Math.min(255, Math.round(accG / accA));
        buf[idx + 2] = Math.min(255, Math.round(accB / accA));
        buf[idx + 3] = Math.min(255, Math.round(outA * 255));
      } else {
        buf[idx] = 0;
        buf[idx + 1] = 0;
        buf[idx + 2] = 0;
        buf[idx + 3] = 0;
      }
    }
  }
  return buf;
}

const densities = [
  { folder: 'mipmap-mdpi', iconSize: 48, fgSize: 108 },
  { folder: 'mipmap-hdpi', iconSize: 72, fgSize: 162 },
  { folder: 'mipmap-xhdpi', iconSize: 96, fgSize: 216 },
  { folder: 'mipmap-xxhdpi', iconSize: 144, fgSize: 324 },
  { folder: 'mipmap-xxxhdpi', iconSize: 192, fgSize: 432 },
];

for (const d of densities) {
  const dir = resolve(resDir, d.folder);
  mkdirSync(dir, { recursive: true });

  writeFileSync(
    resolve(dir, 'ic_launcher.png'),
    encodePng(d.iconSize, d.iconSize, renderDojoLauncherPixels(d.iconSize)),
  );
  writeFileSync(
    resolve(dir, 'ic_launcher_round.png'),
    encodePng(d.iconSize, d.iconSize, renderDojoLauncherPixels(d.iconSize, { roundClip: true })),
  );
  writeFileSync(
    resolve(dir, 'ic_launcher_foreground.png'),
    encodePng(
      d.fgSize,
      d.fgSize,
      renderDojoLauncherPixels(d.fgSize, { transparentBg: true, scale: 0.66 }),
    ),
  );
}

const valuesDir = resolve(resDir, 'values');
mkdirSync(valuesDir, { recursive: true });
writeFileSync(
  resolve(valuesDir, 'ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#FFFFFF</color>
</resources>
`,
  'utf8',
);

console.log('Generated Hinomaru (Variant B) Android launcher icons in android/app/src/main/res/');
