/** Weather drawn over the cached painting. Sprites are baked once; a frame only moves and stamps them. */
import type { EffectId } from '../core/types';
import { fbm, lerp, mulberry, smooth } from './noise';
import { blend, canvas, css, rgb, type Ctx, type RGB, type Surface } from './kit';

export interface Effect {
  /** Motion follows `dtMs` and `tMs`, never the number of calls, so any frame rate looks the same. */
  step(ctx: Ctx, dtMs: number, tMs: number): void;
}

const WHITE: RGB = [255, 255, 255];
const MAX_DT = 100;
const wrap = (v: number, lo: number, hi: number): number => (v < lo || v >= hi ? lo + ((((v - lo) % (hi - lo)) + (hi - lo)) % (hi - lo)) : v);

function dot(size: number, color: RGB, core: number): Surface {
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
    case 'petals': return flutter(w, h, u, Math.round(34 * area), PETAL);
    case 'leaves': return flutter(w, h, u, Math.round(20 * area), LEAF);
    case 'meteors': return meteors(w, h, u, area, tint);
    case 'bubbles': return bubbles(w, h, u, area, tint);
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
  // Splash: a flattened ring with two thrown beads, baked at a few ages.
  const AGES = 12;
  const rings = Array.from({ length: AGES }, (_, i) => {
    const t = (i + 0.5) / AGES, [c, g] = canvas(26 * u + 2, 16 * u + 2), cx = c.width / 2, cy = c.height * 0.7;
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
          // Whole pixels skip resampling; at ten or more a frame the rounding cannot be seen.
          g.drawImage(k.img, Math.round(s.x[i]! - 20), Math.round(s.y[i]! - k.len));
        }
      }
      g.globalAlpha = 0.8;
      for (let i = 0; i < drops.n; i++) {
        let age = drops.p[i]! + ms / 330;
        if (age >= 6.2832) { age %= 6.2832; drops.x[i] = (drops.x[i]! + w * 0.618 * (0.5 + drops.e[i]!)) % w; }
        drops.p[i] = age;
        const f = Math.floor(age * AGES);
        if (f >= AGES) continue;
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
  // Stretched to full size once: unscaled copies at whole pixels are several times cheaper per frame.
  const wide = Math.ceil(Math.max(w, 1700 * u));
  const layers = [
    { y: 0.52, hgt: 0.2, v: 9, a: 0.4 },
    { y: 0.74, hgt: 0.26, v: -16, a: 0.6 },
  ].map((l, i) => {
    const [img, g] = canvas(wide, l.hgt * h);
    g.drawImage(banks[i]!, 0, 0, wide, img.height);
    return { ...l, img };
  });
  return {
    step(g, _dt, t) {
      for (let i = 0; i < layers.length; i++) {
        const l = layers[i]!, x = Math.round(wrap(t * 0.001 * l.v * u, 0, wide)), y = Math.round(l.y * h + Math.sin(t * 0.00011 * l.v) * 14 * u);
        g.globalAlpha = l.a * (0.85 + 0.15 * Math.sin(t * 0.0002 + l.v));
        if (x < w) g.drawImage(l.img, x, y);
        if (x > 0) g.drawImage(l.img, x - wide, y);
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

/** A sprite with its half and quarter sizes: small copies drawn from the full one would sparkle as they move. */
function mips(img: Surface): readonly Surface[] {
  const out = [img];
  for (let i = 0; i < 2; i++) {
    const from = out[i]!, [c, g] = canvas(from.width / 2, from.height / 2);
    g.drawImage(from, 0, 0, c.width, c.height);
    out.push(c);
  }
  return out;
}
/** Which of them to draw at `size` px. */
const level = (full: number, size: number): number => size > full * 0.6 ? 0 : size > full * 0.3 ? 1 : 2;

interface Flutter { colors: readonly string[]; size: readonly [number, number]; fall: number; drift: number; sway: number; spin: number; draw(g: Ctx, r: number, color: RGB): void }

const PETAL: Flutter = {
  colors: ['#ffd3de', '#ffb7ca', '#fff0f2', '#f59bb6'], size: [7, 19], fall: 34, drift: 30, sway: 34, spin: 0.9,
  draw(g, r, color) {
    const grad = g.createLinearGradient(0, -r, 0, r);
    grad.addColorStop(0, css(blend(color, WHITE, 0.45))); grad.addColorStop(1, css(blend(color, [205, 70, 120], 0.25)));
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, r * 0.95);
    g.bezierCurveTo(-r * 0.95, r * 0.35, -r * 0.8, -r * 0.8, -r * 0.16, -r * 0.92);
    g.lineTo(0, -r * 0.68); g.lineTo(r * 0.16, -r * 0.92);
    g.bezierCurveTo(r * 0.8, -r * 0.8, r * 0.95, r * 0.35, 0, r * 0.95);
    g.fill();
  },
};
const LEAF: Flutter = {
  colors: ['#d9812e', '#b8472a', '#e6b04a', '#8a5a2c'], size: [14, 34], fall: 52, drift: 40, sway: 62, spin: 0.7,
  draw(g, r, color) {
    const grad = g.createLinearGradient(-r * 0.6, 0, r * 0.6, 0);
    grad.addColorStop(0, css(blend(color, [255, 225, 160], 0.35))); grad.addColorStop(0.49, css(color)); grad.addColorStop(0.51, css(blend(color, [40, 14, 8], 0.22))); grad.addColorStop(1, css(blend(color, [40, 14, 8], 0.35)));
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, -r * 0.95);
    g.bezierCurveTo(r * 0.7, -r * 0.4, r * 0.62, r * 0.35, 0, r * 0.66);
    g.bezierCurveTo(-r * 0.62, r * 0.35, -r * 0.7, -r * 0.4, 0, -r * 0.95);
    g.fill();
    g.strokeStyle = css(blend(color, [40, 14, 8], 0.5), 0.8);
    g.lineWidth = Math.max(0.5, r * 0.07);
    g.beginPath(); g.moveTo(0, -r * 0.8); g.lineTo(0, r * 0.98);
    for (let i = -1; i < 3; i++) { const y = r * (0.1 + i * 0.22); g.moveTo(-r * 0.34, y - r * 0.24); g.lineTo(0, y); g.lineTo(r * 0.34, y - r * 0.24); }
    g.stroke();
  },
};

/** Light things that turn over and slide from side to side as they fall. */
function flutter(w: number, h: number, u: number, n: number, k: Flutter): Effect {
  const s = swarm(n, w, h, 61 + k.fall), R = 24;
  const imgs = k.colors.map((c) => {
    const [img, g] = canvas(R * 2, R * 2);
    g.translate(R, R);
    k.draw(g, R - 1, rgb(c));
    return mips(img);
  });
  return {
    step(g, dt, t) {
      const d = Math.min(dt, MAX_DT) / 1000, gust = 0.75 + 0.45 * Math.sin(t * 0.00023) + 0.2 * Math.sin(t * 0.00071);
      for (let i = 0; i < s.n; i++) {
        const z = s.z[i]! ** 1.6, p = s.p[i]!, e = s.e[i]!, near = lerp(0.55, 1.25, z), swing = t * 0.001 * lerp(0.8, 1.5, e) + p;
        // The slide is fastest while the fall is slowest, as with a real falling petal.
        s.x[i] = wrap(s.x[i]! + (k.drift * gust + Math.cos(swing) * k.sway) * near * u * d, -50, w + 50);
        s.y[i] = wrap(s.y[i]! + k.fall * (1 + 0.45 * Math.cos(swing * 2)) * near * u * d, -50, h + 50);
        const ang = p * 3 + Math.sin(swing) * 0.9 + t * 0.0002 * k.spin * (e - 0.5), flip = Math.cos(t * 0.0013 * k.spin * lerp(0.7, 1.5, e) + p * 2);
        const px = lerp(k.size[0], k.size[1], z) * u, size = px / (R * 2), turn = Math.abs(flip) < 0.14 ? 0.14 : flip;
        const c = Math.cos(ang) * size, q = Math.sin(ang) * size;
        g.save();
        g.globalAlpha = lerp(0.6, 0.95, z);
        g.transform(c * turn, q * turn, -q, c, s.x[i]!, s.y[i]!);
        g.drawImage(imgs[i % imgs.length]![level(R * 2, px)]!, -R, -R, R * 2, R * 2);
        g.restore();
      }
    },
  };
}

function meteors(w: number, h: number, u: number, area: number, tint: RGB): Effect {
  const s = swarm(Math.round(42 * area), w, h * 0.55, 71), img = dot(48, blend(tint, [226, 234, 255], 0.85), 0.1);
  const EVERY = 16000, LIFE = 1150, LEN = 420, THICK = 12;
  const [streak, sg] = canvas(LEN, THICK), tail = sg.createLinearGradient(0, 0, LEN, 0);
  tail.addColorStop(0, 'rgba(200,216,255,0)'); tail.addColorStop(0.7, 'rgba(214,226,255,.35)'); tail.addColorStop(1, '#ffffff');
  sg.fillStyle = tail;
  sg.beginPath(); sg.moveTo(0, THICK / 2); sg.quadraticCurveTo(LEN * 0.8, THICK * 0.36, LEN - 3, THICK * 0.3); sg.arc(LEN - 3, THICK / 2, THICK * 0.2, -1.57, 1.57); sg.quadraticCurveTo(LEN * 0.8, THICK * 0.64, 0, THICK / 2); sg.fill();
  const chance = (n: number, k: number): number => { const v = Math.sin(n * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  return {
    step(g, _dt, t) {
      for (let i = 0; i < s.n; i++) {
        const z = s.z[i]! ** 3, pulse = 0.5 + 0.5 * Math.sin(t * 0.0007 * (0.6 + s.e[i]!) + s.p[i]!), size = lerp(6, 24, z) * u * (0.85 + 0.15 * pulse);
        g.globalAlpha = pulse * pulse * lerp(0.35, 0.95, z);
        g.drawImage(img, s.x[i]! - size / 2, s.y[i]! - size / 2, size, size);
      }
      // One pass per window of time, at a moment and place picked from the window's number.
      const n = Math.floor(t / EVERY), age = (t - n * EVERY - 1500 - chance(n, 1) * (EVERY - LIFE - 3000)) / LIFE;
      if (age > 0 && age < 1) {
        const dir = chance(n, 2) < 0.5 ? 1 : -1, ang = lerp(0.25, 0.6, chance(n, 3)), go = (1 - (1 - age) * (1 - age)) * 620 * u;
        const x = w * (dir > 0 ? lerp(0.05, 0.55, chance(n, 4)) : lerp(0.45, 0.95, chance(n, 4))) + Math.cos(ang) * go * dir, y = h * lerp(0.04, 0.24, chance(n, 5)) + Math.sin(ang) * go;
        const c = Math.cos(ang) * u, q = Math.sin(ang) * u, reach = Math.min(1, age * 4);
        g.save();
        g.globalAlpha = Math.sin(Math.PI * Math.sqrt(age)) * 0.95;
        g.transform(c * dir * reach, q * reach, -q * dir, c, x, y);
        g.drawImage(streak, -LEN, -THICK / 2);
        g.restore();
      }
      g.globalAlpha = 1;
    },
  };
}

function bubbles(w: number, h: number, u: number, area: number, tint: RGB): Effect {
  const s = swarm(Math.round(38 * area), w, h, 81), S = 64, r = S / 2 - 1, color = blend(tint, [214, 244, 255], 0.75);
  const [img, b] = canvas(S, S), skin = b.createRadialGradient(r + 1, r + 1, r * 0.55, r + 1, r + 1, r);
  skin.addColorStop(0, css(color, 0.03)); skin.addColorStop(0.75, css(color, 0.2)); skin.addColorStop(0.95, css(blend(color, WHITE, 0.5), 0.75)); skin.addColorStop(1, css(color, 0));
  b.fillStyle = skin;
  b.beginPath(); b.arc(r + 1, r + 1, r, 0, 7); b.fill();
  b.fillStyle = 'rgba(255,255,255,.9)';
  b.beginPath(); b.ellipse(r * 0.62, r * 0.58, r * 0.2, r * 0.11, -0.75, 0, 7); b.fill();
  b.fillStyle = 'rgba(255,255,255,.4)';
  b.beginPath(); b.ellipse(r * 1.42, r * 1.5, r * 0.16, r * 0.07, -0.75, 0, 7); b.fill();
  const sizes = mips(img);
  return {
    step(g, dt, t) {
      const d = Math.min(dt, MAX_DT) / 1000;
      for (let i = 0; i < s.n; i++) {
        const z = s.z[i]! ** 3, p = s.p[i]!, size = lerp(6, 36, z) * u;
        s.y[i] = wrap(s.y[i]! - lerp(26, 74, Math.sqrt(z)) * lerp(0.8, 1.2, s.e[i]!) * u * d, -40, h + 40);
        const y = s.y[i]!, x = s.x[i]! + Math.sin(t * 0.0011 * lerp(0.7, 1.4, s.e[i]!) + p) * lerp(5, 17, z) * u, squash = 1 + 0.05 * Math.sin(t * 0.003 + p * 4);
        g.globalAlpha = lerp(0.45, 0.85, z) * smooth(-20, h * 0.16, y);
        g.drawImage(sizes[level(S, size)]!, x - (size * squash) / 2, y - size / squash / 2, size * squash, size / squash);
      }
      g.globalAlpha = 1;
    },
  };
}
