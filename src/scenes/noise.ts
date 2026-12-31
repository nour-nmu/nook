/** Seeded randomness and gradient noise. DOM-free. */

export type Rng = () => number;

export function mulberry(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PERM = new Uint8Array(512);
const GX = new Float32Array(256);
const GY = new Float32Array(256);
{
  const r = mulberry(90210);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j]!, p[i]!];
  }
  for (let i = 0; i < 256; i++) {
    PERM[i] = PERM[i + 256] = p[i]!;
    const a = r() * Math.PI * 2;
    GX[i] = Math.cos(a) * 1.5;
    GY[i] = Math.sin(a) * 1.5;
  }
}

/** Perlin noise, roughly -1..1. Repeats every 256 units. */
export function noise(x: number, y: number): number {
  const fx = Math.floor(x), fy = Math.floor(y);
  const xi = fx & 255, yi = fy & 255;
  const dx = x - fx, dy = y - fy;
  const u = dx * dx * dx * (dx * (dx * 6 - 15) + 10);
  const v = dy * dy * dy * (dy * (dy * 6 - 15) + 10);
  const p0 = PERM[xi]!, p1 = PERM[xi + 1]!;
  const a = PERM[p0 + yi]!, b = PERM[p1 + yi]!, c = PERM[p0 + yi + 1]!, d = PERM[p1 + yi + 1]!;
  const na = GX[a]! * dx + GY[a]! * dy;
  const nb = GX[b]! * (dx - 1) + GY[b]! * dy;
  const nc = GX[c]! * dx + GY[c]! * (dy - 1);
  const nd = GX[d]! * (dx - 1) + GY[d]! * (dy - 1);
  const top = na + u * (nb - na);
  return top + v * (nc + u * (nd - nc) - top);
}

/** Fractal noise, roughly -1..1. Octaves are rotated so the lattice never shows. */
export function fbm(x: number, y: number, octaves: number): number {
  let sum = 0, amp = 0.5;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x, y);
    const nx = 1.6 * x - 1.2 * y + 17.3;
    y = 1.2 * x + 1.6 * y + 9.1;
    x = nx;
    amp *= 0.5;
  }
  return sum;
}

export const clamp = (x: number, lo = 0, hi = 1): number => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export function smooth(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
