/** Organic silhouettes, filled in small batches: one huge self-overlapping path is far slower to rasterise. */
import { lerp, mulberry, type Rng } from './noise';
import { css, canvas, blend, rgb, type Ctx, type Stage, type Surface } from './kit';

/** Collects outlines and fills them every few dozen shapes with the current fill style. */
export class Pen {
  private p = new Path2D();
  private n = 0;
  constructor(private readonly g: Ctx) {}
  next(): Path2D {
    if (++this.n > 32) this.flush();
    return this.p;
  }
  flush(): void {
    this.g.fill(this.p);
    this.p = new Path2D();
    this.n = 0;
  }
}

export interface TreeShape {
  height: number;
  width: number;
  /** Levels of branching; each multiplies the work by about four. */
  depth: number;
  spread: number;
  gnarl: number;
  /** Pull towards vertical, 0..1. Negative droops. */
  rise: number;
  lean?: number;
}

const UP = -Math.PI / 2;

/** Bare branching tree rooted at x,y. Branch ends are pushed to `tips` as x,y pairs for foliage. */
export function tree(pen: Pen, x: number, y: number, o: TreeShape, rand: Rng, tips?: number[]): void {
  limb(pen, x, y, UP + (o.lean ?? 0), o.height * 0.36, o.width, o.depth, o, rand, tips, true);
}

function limb(
  pen: Pen, x: number, y: number, ang: number, len: number, wid: number, depth: number,
  o: TreeShape, rand: Rng, tips: number[] | undefined, trunk = false,
): void {
  const p = pen.next();
  const steps = trunk ? 9 : depth > 1 ? 8 : 4;
  const end = depth > 0 ? 0.62 : 0.15;
  const right: number[] = [];
  const bend = (rand() - 0.5) * o.gnarl * 0.35;
  const flare = trunk ? 1.7 : 1;
  p.moveTo(x + Math.sin(ang) * wid * 0.5 * flare, y - Math.cos(ang) * wid * 0.5 * flare);
  right.push(x - Math.sin(ang) * wid * 0.5 * flare, y + Math.cos(ang) * wid * 0.5 * flare);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    ang += bend + (rand() - 0.5) * o.gnarl * 0.6 + (UP - ang) * o.rise * 0.12;
    x += (Math.cos(ang) * len) / steps;
    y += (Math.sin(ang) * len) / steps;
    const w = wid * lerp(1, end, t) * (trunk && i < 3 ? 1.12 : 1) * 0.5;
    p.lineTo(x + Math.sin(ang) * w, y - Math.cos(ang) * w);
    right.push(x - Math.sin(ang) * w, y + Math.cos(ang) * w);
    if (depth > 0 && t > (trunk ? 0.6 : 0.3) && t < 1 && rand() < 0.5) {
      const side = rand() < 0.5 ? -1 : 1;
      // Children are separate sub-paths, so remember where this one resumes.
      pending.push(x, y, ang + side * o.spread * lerp(0.6, 1.25, rand()), len * lerp(0.5, 0.85, rand()), w * 1.15, depth - 1);
    }
  }
  for (let i = right.length - 2; i >= 0; i -= 2) p.lineTo(right[i]!, right[i + 1]!);
  p.closePath();
  if (depth > 0) {
    const w = wid * end;
    const tilt = lerp(0.25, 0.6, rand()) * o.spread;
    const flip = rand() < 0.5 ? -1 : 1;
    pending.push(x, y, ang + tilt * flip, len * lerp(0.72, 0.95, rand()), w * 0.86, depth - 1);
    pending.push(x, y, ang - tilt * flip * 0.8, len * lerp(0.55, 0.85, rand()), w * 0.7, depth - 1);
  } else tips?.push(x, y);
  if (!trunk) return;
  while (pending.length) {
    const [cx, cy, ca, cl, cw, cd] = pending.splice(-6) as [number, number, number, number, number, number];
    limb(pen, cx, cy, ca, cl, cw, cd, o, rand, tips);
  }
}
const pending: number[] = [];

/** Tall forest trunk running out of the top of the frame, with a few dead side branches. */
export function trunk(pen: Pen, x: number, base: number, top: number, wid: number, rand: Rng): void {
  const p = pen.next(), lean = (rand() - 0.5) * wid * 2.5, steps = 16, right: number[] = [];
  const forks: [number, number][] = [];
  let wob = 0;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, y = lerp(base, top, t);
    wob += (rand() - 0.5) * wid * 0.16;
    const cx = x + lean * t + wob;
    const w = wid * 0.5 * (lerp(1, 0.62, t) + Math.exp(-t * 26) * 0.9) * lerp(0.94, 1.06, rand());
    if (i === 0) p.moveTo(cx - w, y); else p.lineTo(cx - w, y);
    right.push(cx + w, y);
    if (i > 5 && rand() < 0.55) forks.push([cx, y]);
  }
  for (let i = right.length - 2; i >= 0; i -= 2) p.lineTo(right[i]!, right[i + 1]!);
  p.closePath();
  const o: TreeShape = { height: 0, width: 0, depth: 2, spread: 0.75, gnarl: 0.4, rise: 0.25 };
  for (const [fx, fy] of forks) {
    const side = rand() < 0.5 ? -1 : 1;
    const len = wid * lerp(1.6, 5, rand());
    limb(pen, fx, fy, UP + side * lerp(0.9, 1.5, rand()), len, wid * lerp(0.1, 0.2, rand()), 2, o, rand, undefined);
    while (pending.length) {
      const [cx, cy, ca, cl, cw, cd] = pending.splice(-6) as [number, number, number, number, number, number];
      limb(pen, cx, cy, ca, cl, cw, cd, o, rand, undefined);
    }
  }
}

/** Conifer built from drooping boughs. Boughs all wind the same way so overlaps never cancel out. */
export function pine(p: Path2D, x: number, base: number, height: number, unit: number, rand: Rng): void {
  const tiers = Math.round(Math.min(34, Math.max(7, height / unit / 8.5)));
  const half = height * lerp(0.13, 0.2, rand()), lean = (rand() - 0.5) * height * 0.035, bare = lerp(0.03, 0.12, rand());
  const w = height * 0.011;
  p.moveTo(x + lean, base - height);
  p.lineTo(x + w * 1.6, base + height * 0.05);
  p.lineTo(x - w * 1.6, base + height * 0.05);
  p.closePath();
  for (let i = 0; i < tiers; i++) {
    const t = (i + 0.4 * rand()) / tiers, y = base - height * (1 - t * (1 - bare)), cx = x + lean * (1 - t);
    const reach = half * (0.03 + t ** 0.85) * (t > 0.88 ? 0.8 : 1), thick = (height / tiers) * lerp(0.7, 1.35, t) * (tiers < 12 ? 1.5 : 1);
    for (const dir of [-1, 1] as const) {
      const len = reach * (tiers < 12 ? lerp(0.75, 1.15, rand()) : lerp(0.5, 1.2, rand())), drop = len * lerp(0.28, 0.6, rand()), tx = cx + dir * len, ty = y + drop;
      const a = [cx - dir * w * 2 * t, y - thick * 0.35 * t], b = [cx - dir * w * 2 * t, y + thick * 0.95];
      const [p0, p1] = dir > 0 ? [a, b] : [b, a];
      const mid = dir > 0 ? [drop * 0.25, thick * 0.55 + drop * 0.5] : [thick * 0.55 + drop * 0.5, drop * 0.25];
      p.moveTo(p0[0]!, p0[1]!);
      p.quadraticCurveTo(cx + dir * len * 0.55, y + mid[0]!, tx, ty);
      p.quadraticCurveTo(cx + dir * len * 0.4, y + mid[1]!, p1[0]!, p1[1]!);
      p.closePath();
    }
  }
}

/** Conifers planted along a ridge line, clumped by `clump` (0..1 of x px). Heights in px. */
export function pineRow(s: Stage, line: (x: number) => number, hMin: number, hMax: number, gap: number, color: string, clump: (x: number) => number = () => 1): void {
  s.g.fillStyle = color;
  for (let x = -hMax * 0.2; x < s.w + hMax * 0.2; x += gap * lerp(0.35, 1.5, s.rand())) {
    const c = clump(x), r = s.rand(), k = s.rand();
    if (k > c) continue;
    const p = new Path2D();
    pine(p, x, line(x) + hMin * 0.1, lerp(hMin, hMax, r * r) * lerp(0.6, 1, c), s.u, s.rand);
    s.g.fill(p);
  }
}

/** Sprites of loose leaves, dark to light, for stamping foliage. */
export function leafSprites(colors: readonly string[], size: number, leaf: number, count: number, rand: Rng): Surface[] {
  return colors.map((color) => {
    const [c, g] = canvas(size, size), base = rgb(color);
    for (let i = 0; i < count; i++) {
      const a = rand() * 7, r = Math.sqrt(rand()) * size * 0.42;
      g.fillStyle = css(blend(base, rand() < 0.5 ? [0, 0, 0] : [255, 220, 170], rand() * 0.22), lerp(0.65, 1, rand()));
      g.beginPath();
      g.ellipse(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r * 0.8, leaf * lerp(0.6, 1.2, rand()), leaf * lerp(0.25, 0.5, rand()), rand() * 3.2, 0, 7);
      g.fill();
    }
    return c;
  });
}

/** Tapered grass blades across the frame, rooted along `line`. */
export function grass(s: Stage, line: (x: number) => number, hMin: number, hMax: number, gap: number, color: string, wind = 0.25): void {
  s.g.fillStyle = color;
  const pen = new Pen(s.g);
  for (let x = -hMax; x < s.w + hMax; x += gap * lerp(0.3, 1.7, s.rand())) {
    const r = s.rand(), hgt = lerp(hMin, hMax, r * r), y = line(x) + hMin * 0.4, w = hgt * lerp(0.018, 0.04, s.rand());
    const tip = x + hgt * (wind + (s.rand() - 0.5) * 0.7);
    const p = pen.next();
    p.moveTo(x - w, y);
    p.quadraticCurveTo(x - w + (tip - x) * 0.2, y - hgt * 0.6, tip, y - hgt);
    p.quadraticCurveTo(x + w + (tip - x) * 0.25, y - hgt * 0.55, x + w, y);
    p.closePath();
  }
  pen.flush();
}

/** Leaning palm in silhouette, with a thin rim of light on its right side. */
export function palm(g: Ctx, x: number, y: number, H: number, lean: number, seed: number, color: string, rim: string): void {
  const rand = mulberry(seed), tx = x + H * lean, ty = y - H, mx = x + H * lean * 0.18, my = y - H * 0.55, wd = H * 0.022;
  g.fillStyle = color;
  g.beginPath(); g.moveTo(x - wd, y); g.quadraticCurveTo(mx - wd * 0.7, my, tx - wd * 0.45, ty); g.lineTo(tx + wd * 0.45, ty); g.quadraticCurveTo(mx + wd * 0.8, my, x + wd * 1.1, y); g.fill();
  g.strokeStyle = rim;
  g.lineWidth = wd * 0.16;
  g.beginPath(); g.moveTo(tx + wd * 0.4, ty); g.quadraticCurveTo(mx + wd * 0.75, my, x + wd * 1.05, y); g.stroke();
  for (let i = 0; i < 13; i++) {
    const ang = lerp(-2.95, 0.5, i / 12) + (rand() - 0.5) * 0.22, L = H * lerp(0.3, 0.42, rand());
    const ex = tx + Math.cos(ang) * L, ey = ty + Math.sin(ang) * L * 0.62 + L * 0.34, cx = tx + Math.cos(ang) * L * 0.55, cy = ty + Math.sin(ang) * L * 0.8 - L * 0.1;
    g.strokeStyle = color;
    g.lineWidth = H * 0.005;
    g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(cx, cy, ex, ey); g.stroke();
    g.lineWidth = H * 0.0042;
    g.beginPath();
    for (let j = 2; j < 34; j++) {
      const t = j / 34, q = 1 - t, px = q * q * tx + 2 * q * t * cx + t * t * ex, py = q * q * ty + 2 * q * t * cy + t * t * ey, len = L * 0.24 * Math.sin(Math.PI * (0.18 + t * 0.76)) * lerp(0.8, 1.15, rand());
      const vx = 2 * q * (cx - tx) + 2 * t * (ex - cx), vy2 = 2 * q * (cy - ty) + 2 * t * (ey - cy), m = Math.hypot(vx, vy2), ux = vx / m, uy = vy2 / m;
      for (const sd of [-1, 1]) { const nx = ux * 0.8 - uy * sd * 0.6, ny = uy * 0.8 + ux * sd * 0.6; g.moveTo(px, py); g.quadraticCurveTo(px + nx * len * 0.6, py + ny * len * 0.6, px + nx * len * 1.05, py + ny * len + len * 0.2); }
    }
    g.stroke();
  }
}
