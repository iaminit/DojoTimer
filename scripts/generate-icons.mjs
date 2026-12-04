import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(__dirname, '..', 'public');
mkdirSync(publicDir, { recursive: true });

// Precompute CRC32 table for valid PNG chunks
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
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter type 0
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

// Default Icon — Giallo / Rosso su sfondo nero (#000000, #FFD600, #FF3B30, fetta #B0B8C4 @ 24%)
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

function renderHinomaruPixels(size) {
  const buf = Buffer.alloc(size * size * 4);
  const samples = 4;
  const invSamples = 1 / (samples * samples);
  const scaleTo512 = 512 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let accR = 0;
      let accG = 0;
      let accB = 0;

      for (let sy = 0; sy < samples; sy++) {
        const py = (y + (sy + 0.5) / samples) * scaleTo512;
        for (let sx = 0; sx < samples; sx++) {
          const px = (x + (sx + 0.5) / samples) * scaleTo512;

          // Base pure OLED black background #000000
          let r = 0;
          let g = 0;
          let b = 0;

          // 1. Rounded semi-transparent pie slice (#B0B8C4 @ 24% alpha)
          if (insideRoundedWedge(px, py)) {
            const a = 0.24;
            r = r * (1 - a) + 176 * a;
            g = g * (1 - a) + 184 * a;
            b = b * (1 - a) + 196 * a;
          }

          // 2. Short tangent rounded red arc (#FF3B30)
          if (
            distToArc(px, py, R, SHORT_START, SHORT_SWEEP, shortX0, shortY0, shortX1, shortY1) <= HW
          ) {
            r = 255;
            g = 59;
            b = 48;
          }

          // 3. Main 3/4 rounded Dojo yellow arc (#FFD600)
          if (distToArc(px, py, R, MAIN_START, MAIN_SWEEP, mainX0, mainY0, mainX1, mainY1) <= HW) {
            r = 255;
            g = 214;
            b = 0;
          }

          // 4. Dojo yellow center dot (#FFD600)
          if (Math.hypot(px - 256, py - 256) <= DOT_R) {
            r = 255;
            g = 214;
            b = 0;
          }

          accR += r;
          accG += g;
          accB += b;
        }
      }

      const idx = (y * size + x) * 4;
      buf[idx] = Math.round(accR * invSamples);
      buf[idx + 1] = Math.round(accG * invSamples);
      buf[idx + 2] = Math.round(accB * invSamples);
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

const sizes = [
  { name: 'pwa-192x192.png', size: 192 },
  { name: 'pwa-512x512.png', size: 512 },
  { name: 'apple-touch-icon.png', size: 180 },
];

for (const item of sizes) {
  const pixels = renderHinomaruPixels(item.size);
  const png = encodePng(item.size, item.size, pixels);
  writeFileSync(resolve(publicDir, item.name), png);
}

const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" fill="#000000"/>
  <g opacity="0.24">
    <path d="M 256 256 L ${wedgeX0.toFixed(2)} ${wedgeY0.toFixed(2)} A ${R_WEDGE} ${R_WEDGE} 0 0 1 ${wedgeX1.toFixed(2)} ${wedgeY1.toFixed(2)} Z" fill="#B0B8C4" stroke="#B0B8C4" stroke-width="26" stroke-linejoin="round" stroke-linecap="round"/>
  </g>
  <path d="M ${shortX0.toFixed(2)} ${shortY0.toFixed(2)} A ${R} ${R} 0 0 1 ${shortX1.toFixed(2)} ${shortY1.toFixed(2)}" fill="none" stroke="#FF3B30" stroke-width="${STROKE_W}" stroke-linecap="round"/>
  <path d="M ${mainX0.toFixed(2)} ${mainY0.toFixed(2)} A ${R} ${R} 0 1 1 ${mainX1.toFixed(2)} ${mainY1.toFixed(2)}" fill="none" stroke="#FFD600" stroke-width="${STROKE_W}" stroke-linecap="round"/>
  <circle cx="256" cy="256" r="${DOT_R}" fill="#FFD600"/>
</svg>
`;
writeFileSync(resolve(publicDir, 'pwa-icon.svg'), svgContent, 'utf8');
console.log('Generated Giallo/Rosso default PWA icons in public/');
