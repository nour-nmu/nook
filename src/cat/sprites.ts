/** Pixel cat: a small rig of parts, coloured per breed, composed into cached frames. */
import type { BreedId } from '../core/types';

export type CatPose = 'sit' | 'walk' | 'run' | 'sleep' | 'eat' | 'happy' | 'jump';

export const CAT_W = 28;
export const CAT_H = 22;

export const BREED_NAMES: Record<BreedId, string> = {
  orange: 'Orange Tabby', 'brown-tabby': 'Brown Tabby', grey: 'Grey', tuxedo: 'Tuxedo', calico: 'Calico',
  tortie: 'Tortoiseshell', siamese: 'Siamese', 'ginger-white': 'Ginger and White', blue: 'Blue', black: 'Black',
  white: 'White', cow: 'Cow Cat', cream: 'Cream', chocolate: 'Chocolate', silver: 'Silver Tabby',
};

type Part = 'head' | 'body' | 'leg' | 'tail' | 'prop';
/** b fur, l light fur, d shaded fur, a ear, i inner ear, p paw, e eye, g eye glint, n nose, c blush, x closed eye. */
type Px = readonly [x: number, y: number, kind: string, u: number, v: number];

interface Coat {
  fur: string; shade: string; light: string; line: string; eye: string;
  glint?: string; inner?: string; nose?: string;
  /** Overrides the colour of a fur pixel. u,v are local to the part, so markings travel with it. */
  mark?: (part: Part, u: number, v: number, kind: string) => string | undefined;
}

const stripes = (dark: string): Coat['mark'] => (part, u, v, kind) => {
  if (kind === 'l' || kind === 'p') return;
  if (part === 'head') return (v < 4 && v > 1 && (u === 4 || u === 6)) || (v === 5 && u === 0) || (v === 6 && u === 1) ? dark : undefined;
  if (part === 'body') return v < 5 && (u + (v >> 1)) % 4 === 1 ? dark : undefined;
  return (part === 'tail' ? u % 4 > 1 : v === 1 || v === 3) ? dark : undefined;
};

type Blob = readonly [part: Part, u: number, v: number, r: number, color: string];
const blobs = (list: readonly Blob[]): Coat['mark'] => (part, u, v) =>
  list.find((b) => b[0] === part && (u - b[1]) ** 2 + (v - b[2]) ** 2 <= b[3] ** 2)?.[4];

const socks = (white: string, high: number, blaze: boolean): Coat['mark'] => (part, u, v, kind) => {
  if (kind === 'l' || kind === 'p') return white;
  if (part === 'leg' && v >= high) return white;
  if (part === 'tail' && u > 9) return white;
  if (part === 'head' && ((v >= 6 && u > 2) || (blaze && u === 5 && v > 2))) return white;
  return undefined;
};

const WHITE = '#f7f3ec';
const COATS: Record<BreedId, Coat> = {
  orange: { fur: '#f09a45', shade: '#d67c30', light: '#fbd9a6', line: '#7a3c1c', eye: '#3a2416', mark: stripes('#c9662a') },
  'brown-tabby': { fur: '#a98562', shade: '#8a6848', light: '#dcc3a0', line: '#3f2a1e', eye: '#2a1d14', mark: stripes('#5e4330') },
  grey: { fur: '#9298a3', shade: '#767c89', light: '#bcc1ca', line: '#3b3f4b', eye: '#23262f' },
  tuxedo: { fur: '#363744', shade: '#272833', light: WHITE, line: '#15151d', eye: '#b8e06a', glint: '#f8ffe0', inner: '#a5727a', mark: socks(WHITE, 4, false) },
  calico: {
    fur: WHITE, shade: '#ddd3c8', light: WHITE, line: '#5a4640', eye: '#33241f',
    mark: blobs([
      ['head', 0, 0, 3.4, '#ee9444'], ['head', 9, 0, 2.7, '#3d3540'], ['body', 2, 1, 3, '#3d3540'], ['body', 8, 1, 2.8, '#ee9444'],
      ['body', 11, 5, 1.6, '#3d3540'], ['tail', 4, 0, 4, '#ee9444'], ['tail', 11, 0, 3, '#3d3540'], ['leg', 0, 0, 1.6, '#ee9444'],
    ]),
  },
  tortie: {
    fur: '#443538', shade: '#34282c', light: '#7a5039', line: '#1d1518', eye: '#e8bd4a', glint: '#fff4c8', inner: '#a56a5c',
    mark: (part, u, v, kind) => {
      if (kind === 'p') return part === 'leg' && u % 2 ? '#d9803c' : undefined;
      const n = (Math.imul((u >> 1) + 3, 73) ^ Math.imul(((v + (u & 1)) >> 1) + part.length, 151)) % 7;
      return n < 2 ? '#d9803c' : n === 2 ? '#a65f36' : undefined;
    },
  },
  siamese: {
    fur: '#f1e4cd', shade: '#d8c4a6', light: '#faf1e0', line: '#4c372e', eye: '#3f8fe0', glint: '#e4f4ff', inner: '#8d6a5e', nose: '#3a2824',
    mark: (part, u, v, kind) => {
      if (kind === 'a' || kind === 'p' || part === 'tail') return '#5b4238';
      if (part === 'leg') return v > 1 ? '#6d5144' : undefined;
      if (part === 'head' && v > 3) { const d = Math.hypot(u - 5.5, (v - 5.6) * 1.2); return d < 2.3 ? '#5b4238' : d < 3.3 ? '#a08468' : undefined; }
      return undefined;
    },
  },
  'ginger-white': { fur: '#ee9a4c', shade: '#d47d34', light: WHITE, line: '#7a4124', eye: '#3a2416', mark: socks(WHITE, 1, true) },
  blue: { fur: '#7d8da6', shade: '#647389', light: '#9dabc0', line: '#2e3748', eye: '#f0b04a', glint: '#fff2cf' },
  black: { fur: '#33323e', shade: '#25242e', light: '#42414f', line: '#111117', eye: '#f4cf4a', glint: '#fffbdc', inner: '#6a5560', nose: '#6d5a66' },
  white: { fur: '#faf7f2', shade: '#dcd8d6', light: '#ffffff', line: '#6b6470', eye: '#4a97d8', glint: '#eaf7ff' },
  cow: {
    fur: WHITE, shade: '#dad5d0', light: WHITE, line: '#33303a', eye: '#24222b',
    mark: blobs([
      ['head', 0, 1, 3.6, '#34323d'], ['head', 9, 0, 2.7, '#34323d'], ['body', 2, 2, 2.9, '#34323d'], ['body', 9, 1, 2.6, '#34323d'],
      ['tail', 9, 0, 8, '#34323d'], ['leg', 0, 1, 1.2, '#34323d'],
    ]),
  },
  cream: { fur: '#f3d9b1', shade: '#dcbb8e', light: '#fdf0d8', line: '#7d5b40', eye: '#4a3222' },
  chocolate: { fur: '#7b5140', shade: '#613d30', light: '#9a6d57', line: '#2f1b16', eye: '#9fd06a', glint: '#f2ffdc', inner: '#c08a80' },
  silver: { fur: '#c9ced6', shade: '#a9afba', light: '#eef0f3', line: '#484d5a', eye: '#4f9e74', glint: '#e6fff0', mark: stripes('#6f7684') },
};

const HEAD = [
  '.a......a.',
  'aia....aia',
  'aibbbbbbia',
  'bbbbbbbbbb',
  'bbbegbbegb',
  'bbbeebbeeb',
  'bbcblnnlcb',
  '.bbllllll.',
];
const TORSO = [
  '..bbbbbbbbbb..',
  'bbbbbbbbbbbbbb',
  'bbbbbbbbbbbbbb',
  'bbbbbbbbbbbbbb',
  'bbbbbbbbbbbbbl',
  'ddbbllllllbbll',
  '.ddllllllllll.',
];
const SEATED = [
  '.....bbbbbbb.',
  '....bbbbbbbb.',
  '...bbbbbbbbl.',
  '..bbbbbbbbbll',
  '..bbbbbbbblll',
  '.bbbbbbbbblll',
  '.bbbbbbbbbbll',
  'bbbbbdbbbbbb.',
  'bbbbbbdbbbbb.',
  'bbbbbbdbbdbb.',
  'bbbbbbdbbdbb.',
  '.ddpppdpppppp',
];
const CURLED = [
  '......bbbbbb.......',
  '...bbbbbbbbbbbb....',
  '..bbbbbbbbbbbbbbb..',
  '.bbbbbbbbbbbbbbbbb.',
  'bbbbbbbbbbbbbbbbbb.',
  'bbbbbbbbbbbbbbbbbb.',
  'bbbbbbbbbbbbbbbbbb.',
  '.ddbbbbbbbbbbbbbb..',
  '..dddddddddddddd...',
];

function grid(rows: readonly string[], x: number, y: number): Px[] {
  const out: Px[] = [];
  rows.forEach((row, v) => {
    for (let u = 0; u < row.length; u++) if (row[u] !== '.') out.push([x + u, y + v, row[u]!, u, v]);
  });
  return out;
}

/** Closed eyes: a flat line asleep, a raised arch when happy. */
function head(x: number, y: number, eyes: 'open' | 'shut' | 'joy', twitch = false): Px[] {
  const px = grid(HEAD, x, y).map((p): Px => {
    const [px0, py0, kind, u, v] = p;
    if (kind !== 'e' && kind !== 'g') return p;
    if (eyes === 'open') return p;
    return [px0, py0, v === 5 ? 'x' : 'b', u, v];
  });
  if (eyes === 'joy') {
    const lift = (u: number, v: number): boolean => (v === 4 && (u === 3 || u === 7)) || (v === 5 && (u === 2 || u === 4 || u === 6 || u === 8));
    return px.map((p): Px => (p[4] === 4 || p[4] === 5 ? [p[0], p[1], lift(p[3], p[4]) ? 'x' : 'b', p[3], p[4]] : p));
  }
  return twitch ? px.filter((p) => !(p[3] === 1 && p[4] === 0)) : px;
}

/** Two-pixel leg from the hip down to a paw shifted by `dx` and raised by `lift`. */
function leg(x: number, y: number, dx: number, lift: number, len = 5): Px[] {
  const out: Px[] = [], n = len - lift;
  for (let v = 0; v <= n; v++) {
    const sx = x + Math.round((dx * v) / Math.max(1, n)), paw = v === n;
    for (let u = 0; u < (paw ? 3 : 2); u++) out.push([sx + u, y + v, paw ? 'p' : 'b', u, v]);
  }
  return out;
}

/** Tail as a two-pixel brush drawn along a heading that turns a little every step. */
function tail(x: number, y: number, heading: number, turn: number, n: number, curl = 0): Px[] {
  const out: Px[] = [], seen = new Set<number>();
  for (let i = 0; i < n; i++) {
    for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      const px = Math.round(x) + ox, py = Math.round(y) + oy, key = py * 64 + px;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push([px, py, 'b', i, 0]);
    }
    x += Math.cos(heading); y += Math.sin(heading);
    heading += turn + curl * (i / n);
  }
  return out;
}

interface Layer { part: Part; px: Px[]; far?: boolean }

function rig(pose: CatPose, f: number): Layer[] {
  const cycle = (f / 6) * Math.PI * 2;
  switch (pose) {
    case 'sit':
    case 'happy': {
      const joy = pose === 'happy', hop = joy && f % 2 ? 1 : 0, flick = joy ? f % 4 : f >> 1;
      const sway = [0, 0.05, 0.12, 0.05][flick]!;
      const cat: Layer[] = [
        { part: 'tail', px: tail(8, 19, Math.PI + 0.12, 0.17 + sway, 11, joy ? 0.12 : 0) },
        { part: 'body', px: grid(SEATED, 8, 9) },
        { part: 'head', px: head(11, 2 + hop, joy ? 'joy' : f & 1 ? 'shut' : 'open', !joy && flick === 2) },
      ];
      if (joy) cat.push({ part: 'prop', px: heart(23, 5 - (f % 4)) });
      return cat;
    }
    case 'walk': {
      const bob = f % 3 === 0 ? 1 : 0, step = (o: number): [number, number] => [Math.round(Math.cos(cycle + o) * 2.2), Math.sin(cycle + o) > 0.4 ? 1 : 0];
      return [
        { part: 'leg', far: true, px: leg(16, 15, ...step(Math.PI)) }, { part: 'leg', far: true, px: leg(9, 15, ...step(Math.PI * 1.5)) },
        { part: 'tail', px: tail(6, 10 + bob, -2.5 - Math.sin(cycle) * 0.12, 0.09 + Math.sin(cycle) * 0.03, 9) },
        { part: 'leg', px: leg(18, 15, ...step(0)) }, { part: 'leg', px: leg(7, 15, ...step(Math.PI / 2)) },
        { part: 'body', px: grid(TORSO, 6, 9 + bob) },
        { part: 'head', px: head(16, 3 + bob, 'open') },
      ];
    }
    case 'run': {
      const reach = Math.cos(cycle), up = Math.round(Math.sin(cycle) * 1.2), y = 9 - Math.max(0, up);
      const front = Math.round(1 + reach * 4), back = Math.round(-1 - reach * 4), tuck = reach < -0.3 ? 2 : reach < 0.4 ? 1 : 0;
      return [
        { part: 'leg', far: true, px: leg(16, y + 6, front - 1, tuck) }, { part: 'leg', far: true, px: leg(9, y + 6, back + 1, tuck) },
        { part: 'tail', px: tail(6, y + 1, Math.PI + 0.1 + reach * 0.15, 0.05, 6) },
        { part: 'leg', px: leg(18, y + 6, front, tuck) }, { part: 'leg', px: leg(7, y + 6, back, tuck) },
        { part: 'body', px: grid(TORSO, 6, y) },
        { part: 'head', px: head(17, y - 5, 'open') },
      ];
    }
    case 'jump': {
      const tilt = grid(TORSO, 6, 11).map((p): Px => [p[0], p[1] - Math.round((p[3] - 4) / 3.4), p[2], p[3], p[4]]);
      return [
        { part: 'leg', far: true, px: leg(18, 13, 3, 2) }, { part: 'leg', far: true, px: leg(8, 16, -3, 1, 4) },
        { part: 'tail', px: tail(6, 13, 2.75 + f * 0.12, 0.06, 6) },
        { part: 'leg', px: leg(20, 12, 4, 2) }, { part: 'leg', px: leg(6, 17, -3, 0, 3) },
        { part: 'body', px: tilt },
        { part: 'head', px: head(17, 2, 'open') },
      ];
    }
    case 'eat': {
      const dip = f % 2;
      return [
        { part: 'leg', far: true, px: leg(14, 15, 0, 0) }, { part: 'leg', far: true, px: leg(7, 15, 0, 0) },
        { part: 'tail', px: tail(3, 10, -2.0 + (f > 1 ? 0.12 : 0), 0.13, 9) },
        { part: 'leg', px: leg(12, 15, 0, 0) }, { part: 'leg', px: leg(4, 15, 0, 0) },
        { part: 'body', px: grid(TORSO, 3, 9) },
        { part: 'head', px: head(13, 8 + dip, dip ? 'shut' : 'open') },
        { part: 'prop', px: bowl(20, 17) },
      ];
    }
    case 'sleep': {
      const inhale = f === 1 || f === 2, rows = inhale ? CURLED : CURLED.slice(1);
      return [
        { part: 'body', px: grid(rows, 4, 21 - rows.length) },
        { part: 'tail', px: tail(5, 18, 0.25, -0.045, 12) },
        { part: 'head', px: head(15, 13, 'shut') },
        { part: 'prop', px: snooze(f) },
      ];
    }
  }
}

const PROPS: Record<string, string> = { h: '#ff6f91', H: '#ffc2d1', o: '#4c86c6', O: '#78b0e6', k: '#a8653a', K: '#c98650', z: '#a9bcff' };

const heart = (x: number, y: number): Px[] => grid(['hh.hh', 'hHhhh', '.hhh.', '..h..'], x - 1, Math.max(1, y));
const bowl = (x: number, y: number): Px[] => grid(['.kKkkK.', 'OOOOOOO', 'ooooooo', '.ooooo.'], x, y);
const snooze = (f: number): Px[] => (f === 0 ? [] : grid(['zzzz', '..z.', '.z..', 'zzzz'], 20 + (f & 1), 8 - f * 2));

function colour(coat: Coat, part: Part, [, , kind, u, v]: Px, far: boolean): string {
  if (part === 'prop') return PROPS[kind]!;
  switch (kind) {
    case 'e': return coat.eye;
    case 'g': return coat.glint ?? '#ffffff';
    case 'x': return coat.line;
    case 'n': return coat.nose ?? '#e58a8a';
    case 'i': return coat.inner ?? '#f0a8a4';
  }
  const mark = coat.mark?.(part, u, v, kind);
  if (far) return mix(mark ?? coat.shade, coat.line, 0.22);
  if (kind === 'c') return mix(mark ?? coat.fur, '#ff8a8a', 0.34);
  if (kind === 'd') return mark ? mix(mark, coat.line, 0.22) : coat.shade;
  return mark ?? (kind === 'l' ? coat.light : coat.fur);
}

function mix(a: string, b: string, t: number): string {
  const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16);
  const ch = (s: number): number => Math.round(((p >> s) & 255) * (1 - t) + ((q >> s) & 255) * t);
  return '#' + ((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1);
}

/** Composes one frame as CAT_W x CAT_H colours, null where transparent. Every part gets an outline as it is laid down. */
export function catPixels(breed: BreedId, pose: CatPose, frame: number): (string | null)[] {
  const coat = COATS[breed], out: (string | null)[] = new Array<string | null>(CAT_W * CAT_H).fill(null);
  const seam = mix(coat.shade, coat.line, 0.55);
  const put = (x: number, y: number, c: string): void => { if (x >= 0 && x < CAT_W && y >= 0 && y < CAT_H) out[y * CAT_W + x] = c; };
  for (const { part, px, far = false } of rig(pose, frame)) {
    const own = new Set(px.map((p) => p[1] * 64 + p[0]));
    if (px[0]?.[2] !== 'z') for (const [x, y] of px) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy;
      if (own.has(ny * 64 + nx) || nx < 0 || nx >= CAT_W || ny < 0 || ny >= CAT_H) continue;
      const empty = out[ny * CAT_W + nx] === null;
      // The torso hides leg tops without a seam, so limbs read as attached.
      if (empty) put(nx, ny, part === 'prop' ? '#4a2a3a' : coat.line);
      else if (part === 'head' || part === 'tail' || part === 'prop') put(nx, ny, seam);
    }
    for (const p of px) put(p[0], p[1], colour(coat, part, p, far));
  }
  return out;
}

const TIMING: Record<Exclude<CatPose, 'sit'>, readonly [ms: number, frames: number]> = {
  walk: [110, 6], run: [62, 6], sleep: [850, 4], eat: [190, 4], happy: [170, 4], jump: [110, 2],
};

/** Which frame shows at a time. Sitting is mostly still: a blink now and then and a lazy tail. */
export function catFrame(pose: CatPose, tMs: number): number {
  const t = Number.isFinite(tMs) ? Math.max(0, tMs) : 0;
  if (pose !== 'sit') return Math.floor(t / TIMING[pose][0]) % TIMING[pose][1];
  const blink = t % 3700 > 3560 || (t % 11100 > 3300 && t % 11100 < 3420), wag = t % 5200;
  return (wag > 3000 ? Math.floor((wag - 3000) / 275) % 4 : 0) * 2 + (blink ? 1 : 0);
}

const cache = new Map<string, HTMLCanvasElement>();
function sprite(breed: BreedId, pose: CatPose, frame: number): HTMLCanvasElement {
  const key = `${breed}/${pose}/${frame}`;
  let c = cache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = CAT_W; c.height = CAT_H;
  const g = c.getContext('2d')!;
  catPixels(breed, pose, frame).forEach((color, i) => {
    if (!color) return;
    g.fillStyle = color;
    g.fillRect(i % CAT_W, Math.floor(i / CAT_W), 1, 1);
  });
  cache.set(key, c);
  return c;
}

/** Draws the cat with its top-left corner at the origin. The feet touch y = CAT_H * scale. */
export function drawCat(ctx: CanvasRenderingContext2D, breed: BreedId, pose: CatPose, tMs: number, facing: 1 | -1, scale: number): void {
  const img = sprite(breed, pose, catFrame(pose, tMs));
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (facing < 0) { ctx.translate(CAT_W * scale, 0); ctx.scale(-1, 1); }
  ctx.drawImage(img, 0, 0, CAT_W * scale, CAT_H * scale);
  ctx.restore();
}
