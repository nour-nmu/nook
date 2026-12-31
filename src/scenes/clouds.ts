/** Clouds: sculpted cumulus lit from one side, and thin stretched layers. */
import { clamp, fbm, lerp, smooth } from './noise';
import { canvas, ramp, rgb, shade, type Stage, type Stops } from './kit';

/** x, y, radius in units of the picture height; z pushes towards the viewer. */
export interface Puff { x: number; y: number; r: number; z: number }

export interface CumulusOpts {
  /** Shadow to highlight. */
  colors: Stops;
  /** Direction towards the light, y down. */
  light: readonly [number, number, number];
  seed: number;
  /** Bottom edge as a fraction of the height; the cloud dissolves below it. */
  base: number;
  rows?: number;
  detail?: number;
  alpha?: number;
  /** Extra darkening towards the base, 0..1. */
  sink?: number;
}

/** Grows two generations of smaller lobes over each puff, mostly up and towards the viewer. */
function sprout(puffs: readonly Puff[], s: Stage, detail: number): Puff[] {
  const out = [...puffs];
  let parents = puffs;
  for (const [count, k] of [[7, 0.42], [5, 0.4]] as const) {
    const next: Puff[] = [];
    for (const p of parents) for (let i = 0; i < count * detail; i++) {
      const a = s.rand() * Math.PI * 2, d = Math.sqrt(s.rand()) * 0.98, r = p.r * k * lerp(0.6, 1.25, s.rand());
      const y = p.y + Math.sin(a) * p.r * d - p.r * 0.1;
      next.push({ x: p.x + Math.cos(a) * p.r * d, y, r, z: p.z + p.r * Math.sqrt(1 - d * d) - r * 0.55 });
    }
    out.push(...next);
    parents = next;
  }
  return out;
}

/** Rasterises puffs into a height field and lights the billows. */
export function cumulus(s: Stage, seedPuffs: readonly Puff[], o: CumulusOpts): void {
  const { detail = 1, alpha = 1, sink = 0.4, seed } = o, rows = Math.min(o.rows ?? 540, s.h), puffs = sprout(seedPuffs, s, detail);
  const W = Math.round(rows * s.a), H = rows, N = W * H;
  const z = new Float32Array(N), cover = new Float32Array(N), wx = new Float32Array(N), wy = new Float32Array(N);
  const top = clamp(Math.min(...puffs.map((p) => p.y - p.r)) - 0.04), y0 = Math.floor(top * H), y1 = Math.min(H, Math.ceil((o.base + 0.06) * H));
  for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, u = x / rows, v = y / rows;
    wx[i] = u + fbm(u * 9 + seed, v * 9, 4) * 0.022;
    wy[i] = v + fbm(u * 9, v * 9 + seed + 50, 4) * 0.022;
  }
  for (const p of puffs) {
    const m = p.r + 0.02, r2 = p.r * p.r;
    const xa = Math.max(0, Math.floor((p.x - m) * rows)), xb = Math.min(W, Math.ceil((p.x + m) * rows));
    const ya = Math.max(y0, Math.floor((p.y - m) * rows)), yb = Math.min(y1, Math.ceil((p.y + m) * rows));
    for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
      const i = y * W + x, dx = wx[i]! - p.x, dy = wy[i]! - p.y, q = r2 - dx * dx - dy * dy;
      if (q <= 0) continue;
      const k = q / (p.r * 0.05), d = p.z + Math.sqrt(q);
      if (cover[i]! < k) cover[i] = k;
      if (z[i]! < d) z[i] = d;
    }
  }
  const fine = boxBlur(z, W, H, Math.max(1, Math.round(rows * 0.003))), soft = boxBlur(z, W, H, Math.round(rows * 0.02)), mass = boxBlur(z, W, H, Math.round(rows * 0.07));
  const [c, g] = canvas(W, H), img = g.createImageData(W, H), d = img.data, out = new Float32Array(4), col = ramp(o.colors);
  const [lx, ly, lz] = o.light, ln = Math.hypot(lx, ly, lz);
  for (let y = Math.max(1, y0); y < Math.min(H - 1, y1); y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, k = cover[i]!;
    if (k <= 0) continue;
    const l = x > 0 ? i - 1 : i, r = x < W - 1 ? i + 1 : i;
    const gx = ((fine[r]! - fine[l]!) * 0.2 + (soft[r]! - soft[l]!) * 0.3 + (mass[r]! - mass[l]!) * 0.75) * rows;
    const gy = ((fine[i + W]! - fine[i - W]!) * 0.2 + (soft[i + W]! - soft[i - W]!) * 0.3 + (mass[i + W]! - mass[i - W]!) * 0.75) * rows;
    const lam = (-gx * lx - gy * ly + lz) / (Math.hypot(gx, gy, 1) * ln);
    const hollow = clamp((fine[i]! - soft[i]!) * 7, -0.3, 0.2), low = smooth(top, o.base, y / H);
    const grit = fbm(wx[i]! * 22, wy[i]! * 22 + seed, 3) * 0.09;
    col(clamp(0.42 + lam * 0.5 + hollow * 0.6 + grit - low * low * sink), out);
    const ragged = fbm(wx[i]! * 16 + seed, wy[i]! * 16, 3), j = i * 4;
    const edge = smooth(0, 1, k + ragged * 0.6) * (1 - smooth(o.base - 0.05, o.base + 0.05, y / H + fbm((x / rows) * 5, seed, 3) * 0.08));
    d[j] = out[0]!; d[j + 1] = out[1]!; d[j + 2] = out[2]!; d[j + 3] = edge * alpha * 255;
  }
  g.putImageData(img, 0, 0);
  s.g.drawImage(c, 0, 0, s.w, s.h);
}

function boxBlur(src: Float32Array, W: number, H: number, r: number): Float32Array {
  let a = src, b: Float32Array = new Float32Array(src.length);
  for (let pass = 0; pass < 4; pass++) {
    const across = pass % 2 === 0, n = across ? W : H, m = across ? H : W, di = across ? 1 : W, dj = across ? W : 1;
    for (let j = 0; j < m; j++) {
      let sum = 0;
      const at = (i: number): number => a[j * dj + clamp(i, 0, n - 1) * di]!;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < n; i++) {
        b[j * dj + i * di] = sum / (2 * r + 1);
        sum += at(i + r + 1) - at(i - r);
      }
    }
    const t = a === src ? new Float32Array(src.length) : a;
    a = b; b = t;
  }
  return a;
}

/** Heaps puffs along a base line. Taller where `profile` (x in height units to height) is larger. */
export function heap(s: Stage, x0: number, x1: number, base: number, profile: (x: number) => number, r0: number, count: number): Puff[] {
  const out: Puff[] = [];
  for (let i = 0; i < count; i++) {
    const x = lerp(x0, x1, s.rand()), t = s.rand(), hgt = profile(x);
    if (hgt <= 0.01) continue;
    const r = r0 * lerp(1.15, 0.5, t) * lerp(0.6, 1.2, s.rand());
    out.push({ x, y: base - t * hgt, r: Math.min(r, hgt * 0.7 + 0.01), z: (1 - t) * 0.08 + s.rand() * 0.05 });
  }
  return out;
}

/** One rising column: centre x, summit y, half width, all in units of the height. */
export type Turret = readonly [x: number, summit: number, half: number];

/** Builds domed columns standing on `base`. Later turrets stand in front. */
export function turrets(s: Stage, list: readonly Turret[], base: number): Puff[] {
  const out: Puff[] = [];
  list.forEach(([cx, summit, half], k) => {
    const n = Math.max(6, Math.round(((base - summit) / half) * 7));
    for (let i = 0; i < n; i++) {
      const t = i / n, d = (s.rand() + s.rand() - 1) * 1.1, r = half * lerp(0.42, 0.62, s.rand());
      out.push({ x: cx + d * half * (0.5 + 0.7 * t) * smooth(-0.1, 0.25, t), y: summit + r + t * (base - summit), r, z: k * 0.022 + (1 - Math.abs(d)) * 0.09 });
    }
  });
  return out;
}

/** Thin layered cloud between y0 and y1 (fractions). Larger `stretch` gives longer streaks. */
export function wisps(s: Stage, o: { y0: number; y1: number; lit: string; dark: string; alpha: number; seed: number; stretch: number; scale: number; cut?: number }): void {
  const a = rgb(o.dark), b = rgb(o.lit), cut = o.cut ?? 0;
  shade(s, (x, y, out) => {
    const px = (x * o.scale) / o.stretch + o.seed, py = y * o.scale;
    const w = fbm(px * 0.7, py * 0.7 + o.seed, 3);
    const n = fbm(px + w * 0.8, py + w * 0.8, 5), below = fbm(px + w * 0.8, py + w * 0.8 + 0.16, 3);
    const t = clamp(0.5 + (n - below) * 2.2), v = (y - o.y0) / (o.y1 - o.y0);
    out[0] = lerp(a[0], b[0], t); out[1] = lerp(a[1], b[1], t); out[2] = lerp(a[2], b[2], t);
    out[3] = smooth(cut, cut + 0.42, n + 0.12) * o.alpha * smooth(0, 0.25, v) * (1 - smooth(0.7, 1, v));
  }, { y0: o.y0, y1: o.y1, rows: 360 });
}
