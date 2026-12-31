/** Weather drawn over the cached painting. Sprites are baked once; a frame only moves and stamps them. */
import type { EffectId } from '../core/types';
import { fbm, lerp, mulberry, smooth } from './noise';
import { blend, canvas, css, rgb, type Ctx, type RGB } from './kit';

export interface Effect { step(ctx: Ctx, dtMs: number, tMs: number): void }

const WHITE: RGB = [255, 255, 255];
const MAX_DT = 100;
const wrap = (v: number, lo: number, hi: number): number => (v < lo || v >= hi ? lo + ((((v - lo) % (hi - lo)) + (hi - lo)) % (hi - lo)) : v);

function dot(size: number, color: RGB, core: number): HTMLCanvasElement {
  const [c, g] = canvas(size, size), r = size / 2, grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, css(core > 0 ? blend(color, WHITE, 0.7) : color, 1));
  grad.addColorStop(Math.max(0.02, core), css(color, core > 0 ? 0.55 : 0.8));
  grad.addColorStop(0.55, css(color, 0.12));
  grad.addColorStop(1, css(color, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

/** Particle columns: x, y, depth 0..1, phase, and a per-kind extra. */
function swarm(n: number, w: number, h: number, seed: number): { n: number; x: Float32Array; y: Float32Array; z: Float32Array; p: Float32Array; e: Float32Array } {
  const r = mulberry(seed), make = (k: number): Float32Array => Float32Array.from({ length: n }, () => r() * k);
  return { n, x: make(w), y: make(h), z: make(1), p: make(Math.PI * 2), e: make(1) };
}

export function createEffect(id: EffectId, w: number, h: number, accent: string): Effect {
  const u = h / 1080, area = Math.min(2.2, (w * h) / (1080 * 1080) / u / u), tint = rgb(accent);
  switch (id) {
    case 'still': return { step() {} };
    case 'calm': return calm(w, h, u, area, tint);
    case 'rain': return rain(w, h, u, area, tint);
    case 'snow': return snow(w, h, u, area);
    case 'fog': return fog(w, h, u, tint);
    case 'fireflies': return fireflies(w, h, u, area, tint);
  }
}

function calm(w: number, h: number, u: number, area: number, tint: RGB): Effect {
  const s = swarm(Math.round(34 * area), w, h, 11), img = dot(32, blend(tint, WHITE, 0.6), 0.12);
  return {
    step(g, dt, t) {
      const d = Math.min(dt, MAX_DT) / 1000;
      for (let i = 0; i < s.n; i++) {
        const z = s.z[i]!, p = s.p[i]!, size = lerp(5, 17, z * z) * u;
        s.x[i] = wrap(s.x[i]! + (5 + 14 * z + 7 * Math.sin(t * 0.0002 + p)) * u * d, -20, w + 20);
        s.y[i] = wrap(s.y[i]! + (-3 - 7 * z + 6 * Math.sin(t * 0.00031 + p * 2)) * u * d, -20, h + 20);
        g.globalAlpha = (0.16 + 0.5 * z) * (0.6 + 0.4 * Math.sin(t * 0.0008 + p * 3));
        g.drawImage(img, s.x[i]! - size / 2, s.y[i]! - size / 2, size, size);
      }
      g.globalAlpha = 1;
    },
  };
}

function rain(w: number, h: number, u: number, area: number, tint: RGB): Effect {
  const SLANT = 0.09, color = blend(tint, [205, 222, 245], 0.82);
  const kinds = [
    { n: 150, len: 34, wid: 0.9, speed: 900, alpha: 0.26 },
    { n: 85, len: 72, wid: 1.4, speed: 1400, alpha: 0.32 },
    { n: 26, len: 150, wid: 2.4, speed: 2100, alpha: 0.26 },
  ].map((k, i) => {
    const len = k.len * u, wid = Math.max(0.7, k.wid * u), [img, g] = canvas(len * SLANT + wid * 2 + 2, len);
    const grad = g.createLinearGradient(0, 0, 0, len);
    grad.addColorStop(0, css(color, 0)); grad.addColorStop(0.75, css(color, 0.7)); grad.addColorStop(1, css(color, 1));
    g.strokeStyle = grad;
    g.lineWidth = wid;
    g.beginPath(); g.moveTo(img.width - wid, 0); g.lineTo(wid, len); g.stroke();
    return { ...k, len, img, s: swarm(Math.round(k.n * area), w * (1 + SLANT) + 40, h + len, 21 + i) };
  });
  // Splash: a flattened ring with two thrown beads, baked at six ages.
  const rings = Array.from({ length: 6 }, (_, i) => {
    const t = (i + 0.5) / 6, [c, g] = canvas(26 * u + 2, 16 * u + 2), cx = c.width / 2, cy = c.height * 0.7;
    g.strokeStyle = g.fillStyle = css(color, (1 - t) * 0.6);
    g.lineWidth = Math.max(0.6, u);
    g.beginPath(); g.ellipse(cx, cy, 11 * u * t + 0.5, 3.4 * u * t + 0.3, 0, 0, 7); g.stroke();
    for (const d of [-1, 1]) g.fillRect(cx + d * 6 * u * t, cy - Math.sin(t * Math.PI) * 9 * u, Math.max(0.8, 1.4 * u), Math.max(0.8, 1.4 * u));
    return c;
  });
  const drops = swarm(Math.round(44 * area), w, h, 31);
  return {
    step(g, dt) {
      const ms = Math.min(dt, MAX_DT), d = ms / 1000;
      for (const k of kinds) {
        const s = k.s, span = h + k.len, wide = w * (1 + SLANT) + 40;
        g.globalAlpha = k.alpha;
        for (let i = 0; i < s.n; i++) {
          const v = k.speed * lerp(0.85, 1.15, s.z[i]!) * u * d;
          s.y[i] = s.y[i]! + v;
          s.x[i] = wrap(s.x[i]! - v * SLANT, 0, wide);
          if (s.y[i]! >= span) { s.y[i] = s.y[i]! % span; s.x[i] = (s.x[i]! + 0.618 * wide * s.e[i]!) % wide; }
          g.drawImage(k.img, s.x[i]! - 20, s.y[i]! - k.len);
        }
      }
      g.globalAlpha = 0.8;
      for (let i = 0; i < drops.n; i++) {
        let age = drops.p[i]! + ms / 330;
        if (age >= 6.2832) { age %= 6.2832; drops.x[i] = (drops.x[i]! + w * 0.618 * (0.5 + drops.e[i]!)) % w; }
        drops.p[i] = age;
        const f = Math.floor(age * 6);
        if (f > 5) continue;
        const z = drops.z[i]!, img = rings[f]!, k = lerp(0.4, 1.3, z);
        g.drawImage(img, drops.x[i]!, h * lerp(0.8, 0.985, z), img.width * k, img.height * k);
      }
      g.globalAlpha = 1;
    },
  };
}

function snow(w: number, h: number, u: number, area: number): Effect {
  const s = swarm(Math.round(190 * area), w, h, 41), crisp = dot(24, [246, 250, 255], 0.3), blur = dot(64, [240, 246, 255], 0);
  return {
    step(g, dt, t) {
      const d = Math.min(dt, MAX_DT) / 1000, gust = 0.5 + 0.5 * Math.sin(t * 0.00013);
      for (let i = 0; i < s.n; i++) {
        const z = s.z[i]! ** 2, near = z > 0.86, p = s.p[i]!, size = (near ? lerp(18, 34, s.e[i]!) : lerp(3.5, 12, z)) * u;
        s.y[i] = wrap(s.y[i]! + lerp(26, 120, z) * u * d, -40, h + 40);
        s.x[i] = wrap(s.x[i]! + (lerp(8, 46, z) * (0.35 + gust) + Math.sin(t * 0.0009 + p) * 16) * u * d, -40, w + 40);
        g.globalAlpha = near ? 0.3 : lerp(0.35, 0.9, z);
        g.drawImage(near ? blur : crisp, s.x[i]! - size / 2, s.y[i]! - size / 2, size, size);
      }
      g.globalAlpha = 1;
    },
  };
}

function fog(w: number, h: number, u: number, tint: RGB): Effect {
  const color = blend(tint, [226, 230, 238], 0.8), W = 256, H = 64;
  // Horizontally seamless banks: the noise is cross-faded with a copy one period away.
  const banks = [3, 8].map((seed) => {
    const [c, g] = canvas(W, H), img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = y / H, a = x / W, n = lerp(fbm(x / 34 + seed, y / 15, 4), fbm((x + W) / 34 + seed, y / 15, 4), 1 - a), i = (y * W + x) * 4;
      img.data[i] = color[0]; img.data[i + 1] = color[1]; img.data[i + 2] = color[2];
      img.data[i + 3] = 255 * smooth(-0.3, 0.55, n) * smooth(0, 0.4, v) * smooth(1, 0.6, v);
    }
    g.putImageData(img, 0, 0);
    return c;
  });
  const wide = Math.ceil(Math.max(w, 1700 * u));
  const layers = [
    { img: banks[0]!, y: 0.5, hgt: 0.24, v: 9, a: 0.4 },
    { img: banks[1]!, y: 0.72, hgt: 0.3, v: -16, a: 0.6 },
  ];
  return {
    step(g, _dt, t) {
      g.imageSmoothingQuality = 'low';
      for (const l of layers) {
        const x = wrap(t * 0.001 * l.v * u, 0, wide), y = l.y * h + Math.sin(t * 0.00011 * l.v) * 14 * u;
        g.globalAlpha = l.a * (0.85 + 0.15 * Math.sin(t * 0.0002 + l.v));
        g.drawImage(l.img, x, y, wide, l.hgt * h);
        g.drawImage(l.img, x - wide, y, wide, l.hgt * h);
      }
      g.globalAlpha = 1;
    },
  };
}

function fireflies(w: number, h: number, u: number, area: number, tint: RGB): Effect {
  const s = swarm(Math.round(30 * area), w, h, 51), img = dot(96, blend(tint, [255, 216, 96], 0.88), 0.11);
  return {
    step(g, _dt, t) {
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < s.n; i++) {
        const p = s.p[i]!, z = s.z[i]!, k = t * 0.00016 * (0.6 + s.e[i]!);
        const pulse = Math.max(0, Math.sin(t * 0.0011 * (0.6 + s.e[i]!) + p * 5));
        if (pulse < 0.02) continue;
        const x = s.x[i]! + (Math.sin(k * 2.1 + p) * 90 + Math.sin(k * 5.3 + p * 3) * 34) * u;
        const y = h * 0.42 + s.y[i]! * 0.54 + (Math.cos(k * 1.7 + p * 2) * 60 + Math.sin(k * 6.1 + p) * 20) * u, size = lerp(34, 92, z * z) * u;
        g.globalAlpha = pulse * lerp(0.5, 0.95, z);
        g.drawImage(img, x - size / 2, y - size / 2, size, size);
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    },
  };
}
