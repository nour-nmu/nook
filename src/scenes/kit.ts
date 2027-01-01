/** Painting toolkit shared by every scene: colour, per-pixel fields, mist, glow, reflections, finishing. */
import { clamp, fbm, lerp, mulberry, noise, smooth, type Rng } from './noise';

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** Whatever can hold pixels here: a DOM canvas on the page, an OffscreenCanvas inside a worker. */
export type Surface = HTMLCanvasElement | OffscreenCanvas;
export type RGB = readonly [number, number, number];
export type Stops = readonly (readonly [number, string])[];
type Mode = GlobalCompositeOperation;

/** The picture being painted. `u` is one 1080p pixel, so sizes scale with height. `a` is the aspect ratio. */
export interface Stage { c: Surface; g: Ctx; w: number; h: number; u: number; a: number; rand: Rng }

export function canvas(w: number, h: number): [Surface, Ctx] {
  const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
  let c: Surface, g: Ctx | null;
  if (typeof document === 'undefined') {
    c = new OffscreenCanvas(W, H);
    g = c.getContext('2d');
  } else {
    c = document.createElement('canvas');
    c.width = W; c.height = H;
    g = c.getContext('2d');
  }
  if (!g) throw new Error(`No 2D canvas of ${W}x${H}`);
  g.imageSmoothingQuality = 'high';
  return [c, g];
}

export function stage(w: number, h: number, seed: number): Stage {
  const [c, g] = canvas(w, h);
  return { c, g, w: c.width, h: c.height, u: c.height / 1080, a: c.width / c.height, rand: mulberry(seed) };
}

/** A transparent layer the size of the stage that shares its random stream. */
export function layerOf(s: Stage): Stage {
  const [c, g] = canvas(s.w, s.h);
  return { ...s, c, g };
}

export const rgb = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
export const css = (c: RGB, a = 1): string => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
export const blend = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** Hex in, hex out, so results can be mixed again. */
export function mix(a: string, b: string, t: number): string {
  const [r, g, bl] = blend(rgb(a), rgb(b), clamp(t));
  return '#' + ((1 << 24) | (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl)).toString(16).slice(1);
}
export const fade = (hex: string, a: number): string => css(rgb(hex), a);

/** Colour ramp baked to 256 entries for use inside `shade`. */
export function ramp(stops: Stops): (t: number, out: Float32Array) => void {
  const lut = new Float32Array(768);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0;
    while (k < stops.length - 2 && t > stops[k + 1]![0]) k++;
    const a = stops[k]!, b = stops[k + 1]!;
    const c = blend(rgb(a[1]), rgb(b[1]), clamp((t - a[0]) / (b[0] - a[0])));
    lut.set(c, i * 3);
  }
  return (t, out) => {
    const i = (clamp(t) * 255 | 0) * 3;
    out[0] = lut[i]!; out[1] = lut[i + 1]!; out[2] = lut[i + 2]!;
  };
}

export function fillGradient(s: Stage, stops: Stops, y0 = 0, y1 = s.h): void {
  const grad = s.g.createLinearGradient(0, y0, 0, y1);
  for (const [t, c] of stops) grad.addColorStop(t, c);
  s.g.fillStyle = grad;
  s.g.fillRect(0, y0, s.w, y1 - y0);
}

interface ShadeOpts { rows?: number; y0?: number; y1?: number; mode?: Mode; alpha?: number; clip?: Path2D }

/**
 * Runs `fn` per pixel on a small grid and stretches it over the band y0..y1 (fractions of the height).
 * x runs 0..aspect and y 0..1 so features stay round. `out` is r,g,b 0..255 and alpha 0..1.
 */
export function shade(s: Stage, fn: (x: number, y: number, out: Float32Array) => void, o: ShadeOpts = {}): void {
  const { y0 = 0, y1 = 1, mode = 'source-over', alpha = 1 } = o, rows = Math.min(o.rows ?? 270, s.h);
  const H = Math.max(2, Math.round(rows * (y1 - y0))), W = Math.max(2, Math.round(rows * s.a));
  const [c, g] = canvas(W, H);
  const img = g.createImageData(W, H), d = img.data;
  const out = new Float32Array(4);
  let seed = 1, i = 0;
  for (let y = 0; y < H; y++) {
    const fy = y0 + ((y + 0.5) / H) * (y1 - y0);
    for (let x = 0; x < W; x++) {
      out[3] = 1;
      fn(((x + 0.5) / W) * s.a, fy, out);
      seed = (Math.imul(seed, 1103515245) + 12345) | 0;
      const dither = ((seed >>> 16) & 255) / 255 - 0.5;
      d[i++] = out[0]! + dither; d[i++] = out[1]! + dither; d[i++] = out[2]! + dither;
      d[i++] = out[3]! * 255 + dither;
    }
  }
  g.putImageData(img, 0, 0);
  s.g.save();
  if (o.clip) s.g.clip(o.clip);
  s.g.globalCompositeOperation = mode;
  s.g.globalAlpha = alpha;
  s.g.drawImage(c, 0, y0 * s.h, s.w, (y1 - y0) * s.h);
  s.g.restore();
}

/** Drifting bank of mist, thickest at `y`, fading over `spread` (fractions of the height). */
export function mist(s: Stage, color: string, y: number, spread: number, alpha: number, seed: number, mode: Mode = 'source-over'): void {
  const [r, g, b] = rgb(color);
  shade(s, (x, fy, out) => {
    const warp = fbm(x * 1.3 + seed, fy * 3, 2);
    const n = fbm(x * 1.6 + seed * 3.1 + warp, fy * 6 + warp, 4);
    const d = (fy - y - n * spread * 0.5) / spread;
    out[0] = r; out[1] = g; out[2] = b;
    out[3] = clamp(Math.exp(-d * d * 2.2) * (0.72 + n * 0.9)) * alpha;
  }, { rows: 150, y0: Math.max(0, y - spread * 2), y1: Math.min(1, y + spread * 2), mode });
}

/** Soft gaussian light at pixel position x,y. */
export function glow(s: Stage, x: number, y: number, r: number, color: string, alpha = 1, mode: Mode = 'screen', squash = 1): void {
  const g = s.g, c = rgb(color);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, r);
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    grad.addColorStop(t, css(c, alpha * Math.exp(-t * t * 4.5) * (1 - t * t)));
  }
  g.save();
  g.globalCompositeOperation = mode;
  g.translate(x, y);
  g.scale(1, squash);
  g.fillStyle = grad;
  g.fillRect(-r, -r, r * 2, r * 2);
  g.restore();
}

/** Ridge line as a function from x px to y px. `y` and `amp` are fractions of the height. */
export function ridge(s: Stage, y: number, amp: number, freq: number, seed: number, octaves = 5, sharp = false): (x: number) => number {
  return (px) => {
    const x = (px / s.h) * freq + seed * 13.7;
    let n = fbm(x, seed * 7.3, octaves);
    if (sharp) n = 0.55 - Math.abs(n) * 1.9 + fbm(x * 0.5 + 40, seed, 2) * 0.8;
    return (y - n * amp) * s.h;
  };
}

/** Fills everything under a ridge line and returns its outline for clipping. */
export function fillBelow(s: Stage, line: (x: number) => number, top: string, bottom: string, y0: number, y1: number): Path2D {
  const g = s.g, step = Math.max(1.5, 2 * s.u);
  const grad = g.createLinearGradient(0, y0 * s.h, 0, y1 * s.h);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  const p = new Path2D();
  p.moveTo(-2, s.h + 2);
  for (let x = -2; x <= s.w + step; x += step) p.lineTo(x, line(x));
  p.lineTo(s.w + 2, s.h + 2);
  p.closePath();
  g.fillStyle = grad;
  g.fill(p);
  return p;
}

/** Sculpts the flanks under a ridge: spurs run down from the crest, lit from the left. */
export function facets(s: Stage, line: (x: number) => number, clip: Path2D, o: { y0: number; y1: number; lit: string; dark: string; alpha: number; seed: number; scale?: number }): void {
  const { scale = 1, seed } = o, lit = rgb(o.lit), dark = rgb(o.dark), e = 0.004 / scale;
  shade(s, (x, y, out) => {
    const d = y - line(x * s.h) / s.h;
    const at = (px: number): number => {
      const w = fbm(px * 5 * scale + seed, d * 7 * scale, 3) * 0.09 / scale;
      const q = (px + w * 1.5) * 4.2 * scale + seed * 3;
      return Math.abs(noise(q + d * 6 * scale, d * 5 * scale)) + 0.42 * Math.abs(noise(q * 2.6 - d * 14 * scale, d * 13 * scale + 9)) + 0.3 * fbm(q * 5, d * 34 * scale, 3);
    };
    const slope = ((at(x + e) - at(x - e)) / (2 * e)) / (7 * scale) + (line((x + 0.012) * s.h) - line((x - 0.012) * s.h)) / (s.h * 0.024) * -0.7;
    const k = clamp(0.5 + slope * 0.55), c = k > 0.5 ? lit : dark;
    out[0] = c[0]; out[1] = c[1]; out[2] = c[2];
    out[3] = smooth(0, 0.55, Math.abs(k - 0.5)) * o.alpha * Math.exp((-d / (o.y1 - o.y0)) * 1.7);
  }, { y0: Math.max(0, o.y0), y1: Math.min(1, o.y1), rows: 380, clip });
}

/** Thin moon: a disc of radius r with an offset disc taken out along `ang`. */
export function crescent(s: Stage, x: number, y: number, r: number, ang: number, offset: number, color: string): void {
  const a = Math.acos(offset / 2 / r), g = s.g;
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, ang + a, ang - a + Math.PI * 2);
  g.arc(x + Math.cos(ang) * offset, y + Math.sin(ang) * offset, r, ang + Math.PI + a, ang + Math.PI - a, true);
  g.fill();
}

/** Star field. `density` is stars per square of the height; `mask` 0..1 thins them out. */
export function stars(s: Stage, density: number, yMax: number, mask: (x: number, y: number) => number, tint = '#dfe8ff'): void {
  const g = s.g, cool = rgb(tint), warm = rgb('#ffe2c0');
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (let i = density * s.a; i > 0; i--) {
    const x = s.rand() * s.a, y = s.rand() * yMax, m = s.rand(), t = s.rand(), keep = s.rand();
    if (keep > mask(x, y)) continue;
    const bright = m ** 14;
    const r = (0.42 + m * m * 0.3 + bright * 0.85) * s.u;
    const c = blend(cool, warm, t * t);
    g.fillStyle = css(c, 0.14 + m * m * 0.4 + bright * 0.46);
    g.beginPath();
    g.arc(x * s.h, y * s.h, r, 0, 7);
    g.fill();
    if (bright > 0.86) glow(s, x * s.h, y * s.h, r * lerp(5, 11, t), tint, 0.45, 'lighter');
  }
  g.restore();
}

/** Mirrors everything above y0 (px) onto the water below it, broken up by ripples that grow towards the viewer. */
export function reflect(s: Stage, y0: number, o: { tint: string; tintAlpha: number; ripple: number; seed: number; stretch?: number }): void {
  const { stretch = 1, seed } = o;
  const top = Math.round(y0), depth = s.h - top;
  const [c, cg] = canvas(s.w, top);
  cg.drawImage(s.c, 0, 0);
  const g = s.g, step = Math.max(1, Math.round(1.5 * s.u));
  for (let d = 0; d < depth; d += step) {
    const t = d / depth;
    const freq = 90 / (0.12 + t);
    const wave = noise(t * freq, seed) + 0.5 * noise(t * freq * 2.7, seed + 5);
    const src = clamp(top - 1 - (d + wave * o.ripple * s.u * (2 + t * 26)) / stretch, 0, top - 1);
    const dx = noise(t * freq * 1.3, seed + 9) * o.ripple * s.u * (1 + t * 10);
    g.drawImage(c, 0, src, s.w, 1, dx - 12 * s.u, top + d, s.w + 24 * s.u, step);
  }
  g.fillStyle = fade(o.tint, o.tintAlpha);
  g.fillRect(0, top, s.w, depth);
}

/** Fine horizontal glints on water below y0 (fraction), brightest around column `cx` (x in aspect units). */
export function glints(s: Stage, y0: number, color: string, alpha: number, cx: number, width: number, seed: number): void {
  const [r, g, b] = rgb(color);
  shade(s, (x, y, out) => {
    const d = (y - y0) / (1 - y0) + 0.02;
    const n = noise(x * 7 / (0.25 + d) + seed, 26 * Math.log(d) + seed) + 0.6 * noise(x * 19 / (0.25 + d), 61 * Math.log(d));
    const spread = (x - cx) / (width * (0.4 + d));
    out[0] = r; out[1] = g; out[2] = b;
    out[3] = smooth(0.35, 0.95, n) * alpha * Math.exp(-spread * spread);
  }, { rows: 720, y0, mode: 'screen' });
}

/** Lets bright areas bleed into their surroundings. */
export function bloom(s: Stage, strength: number, radius = 0.02): void {
  const q = 6;
  const [a, ag] = canvas(s.w / q, s.h / q), [b, bg] = canvas(s.w / q, s.h / q);
  ag.drawImage(s.c, 0, 0, a.width, a.height);
  bg.drawImage(a, 0, 0);
  bg.globalCompositeOperation = 'multiply';
  bg.drawImage(a, 0, 0);
  ag.clearRect(0, 0, a.width, a.height);
  ag.filter = `blur(${radius * a.height}px)`;
  ag.drawImage(b, 0, 0);
  ag.filter = `blur(${radius * 3.5 * a.height}px)`;
  ag.globalAlpha = 0.6;
  ag.globalCompositeOperation = 'lighter';
  ag.drawImage(b, 0, 0);
  s.g.save();
  s.g.globalCompositeOperation = 'screen';
  s.g.globalAlpha = strength;
  s.g.drawImage(a, 0, 0, s.w, s.h);
  s.g.restore();
}

let grainTile: Surface | undefined;
function grain(): Surface {
  if (grainTile) return grainTile;
  const [c, g] = canvas(512, 512);
  const img = g.createImageData(512, 512), r = mulberry(7);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = r() + r() - 1;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = n > 0 ? 255 : 0;
    img.data[i + 3] = Math.abs(n) * 26;
  }
  g.putImageData(img, 0, 0);
  return (grainTile = c);
}

/** Split-toned grade, vignette and film grain. Always the last call of a scene. */
export function finish(s: Stage, o: { shadows: string; lights: string; grade?: number; vignette?: number; grain?: number }): void {
  const g = s.g, { grade = 0.25, vignette = 0.5 } = o;
  g.save();
  g.globalCompositeOperation = 'soft-light';
  g.globalAlpha = grade;
  const lg = g.createLinearGradient(0, 0, s.w * 0.25, s.h);
  lg.addColorStop(0, o.lights);
  lg.addColorStop(1, o.shadows);
  g.fillStyle = lg;
  g.fillRect(0, 0, s.w, s.h);
  g.globalCompositeOperation = 'multiply';
  g.globalAlpha = 1;
  g.translate(s.w / 2, s.h * 0.48);
  g.scale(s.a, 1);
  const vg = g.createRadialGradient(0, 0, s.h * 0.25, 0, 0, s.h * 0.78);
  for (let i = 0; i <= 5; i++) vg.addColorStop(i / 5, css(blend([255, 255, 255], rgb(o.shadows), vignette * (i / 5) ** 1.8)));
  g.fillStyle = vg;
  g.fillRect(-s.w, -s.h, s.w * 2, s.h * 2);
  g.restore();
  g.save();
  g.globalAlpha = o.grain ?? 0.5;
  g.fillStyle = g.createPattern(grain(), 'repeat')!;
  g.fillRect(0, 0, s.w, s.h);
  g.restore();
}
