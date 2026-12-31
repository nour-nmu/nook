import { clamp, fbm, lerp, smooth } from '../noise';
import { bloom, css, fade, fillBelow, fillGradient, finish, glow, glints, layerOf, mist, mix, reflect, ridge, rgb, shade, type Stage } from '../kit';
import { grass, leafSprites, Pen, tree, trunk } from '../trees';

export function crimsonWood(s: Stage): void {
  const { g, w, h, u, a, rand } = s;
  const sx = w * 0.6, sy = h * 0.5;
  fillGradient(s, [[0, '#22050d'], [0.28, '#6d1118'], [0.5, '#cf3b22'], [0.64, '#f0793c'], [0.75, '#a02a1e'], [1, '#1c0508']]);
  glow(s, sx, sy, h * 0.85, '#ff7a3c', 0.8);
  mist(s, '#ffb072', 0.52, 0.16, 0.5, 2, 'screen');
  g.fillStyle = '#ffe2ae';
  g.beginPath(); g.arc(sx, sy, h * 0.085, 0, 7); g.fill();
  glow(s, sx, sy, h * 0.3, '#ffcb85', 0.9);

  const leaves = leafSprites(['#3a0610', '#7a0f18', '#b81f1f', '#e2452a', '#ff8240'], Math.max(16, Math.round(90 * u)), 4.6 * u, 46, rand);
  const LAYERS = 6;
  for (let i = 0; i < LAYERS; i++) {
    const t = i / (LAYERS - 1), near = t * t;
    const col = mix('#c23a24', '#0d0205', t ** 0.6), base = 0.645 + near * 0.27;
    const line = ridge(s, base, 0.02 + near * 0.03, 1.4, i + 3, 4);
    const tips: number[] = [];
    const count = Math.round(lerp(15, 1.7, t ** 0.6) * a);
    g.fillStyle = col;
    const pen = new Pen(g);
    for (let k = 0; k < count; k++) {
      let x = ((k + rand()) / count) * w;
      const clear = (0.05 + near * 0.27) * h, d = x - sx + 0.03 * h;
      if (Math.abs(d) < clear) x += Math.sign(d || 1) * clear;
      const H = lerp(0.36, 1.05, t) * h * lerp(0.75, 1.15, rand());
      tree(pen, x, line(x) + 6 * u, { height: H, width: H * lerp(0.03, 0.055, rand()), depth: i < 4 ? 4 : 5, spread: 0.85, gnarl: lerp(0.3, 0.62, t), rise: 0.35, lean: (rand() - 0.5) * lerp(0.2, 0.3, t) + Math.sign(sx - x) * -0.06 * t }, rand, tips);
    }
    pen.flush();
    fillBelow(s, line, mix('#a82e1c', '#1d0508', t ** 0.5), mix('#5a1210', '#080102', t), base, base + 0.16);
    if (i > 0) {
      // Foliage hangs on the branch ends, catching light on the side facing the sun.
      const keep = [0, 0.16, 0.2, 0.24, 0.1, 0.13][i]!, size = lerp(26, 104, t) * u;
      for (let k = 0; k < tips.length; k += 2) {
        const x = tips[k]!, y = tips[k + 1]!;
        if (rand() > keep || y > (base - lerp(0.08, 0.3, t)) * h) continue;
        const near01 = Math.exp(-Math.hypot(x - sx, y - sy) / (h * 0.42));
        const tone = clamp(near01 * 3.1 + rand() * 1.8 + (1 - t) * 1.2 - 0.6, 0, 4) | 0, z = size * lerp(0.6, 1.25, rand());
        g.globalAlpha = lerp(0.65, 0.95, rand());
        g.drawImage(leaves[tone]!, x - z / 2, y - z / 2, z, z);
      }
      g.globalAlpha = 1;
    }
    if (i < LAYERS - 1) {
      mist(s, mix('#ff9a5a', '#8a1c1a', t), base - 0.02, 0.08 + t * 0.03, 0.62 - t * 0.4, i * 5 + 1);
      glow(s, sx, sy, h * (0.55 - t * 0.12), '#ff8a48', 0.42 - t * 0.2);
    }
  }
  // Sunlit track through the leaf litter.
  shade(s, (x, y, out) => {
    const d = (y - 0.63) / 0.37, c = sx / h - 0.02 + Math.sin(d * 3.4) * 0.1 * d - d * 0.16;
    const off = Math.abs(x - c + fbm(x * 8, y * 22, 3) * 0.05 * (0.3 + d)) / (0.018 + d * 0.2);
    out[0] = 255; out[1] = 118 - d * 40; out[2] = 58;
    out[3] = d < 0 ? 0 : (1 - smooth(0.4, 1.1, off)) * lerp(0.75, 0.1, d ** 0.6) * (0.75 + fbm(x * 22, y * 60, 3) * 1.1);
  }, { y0: 0.63, rows: 400, mode: 'screen' });
  for (let i = 0; i < 1500 * a; i++) {
    const t = rand() ** 0.7, y = h * lerp(0.7, 1.02, t), x = rand() * w, z = lerp(2, 9, t) * u * lerp(0.6, 1.4, rand());
    const lit = Math.exp(-Math.abs(x - sx + t * 0.12 * h) / (h * (0.12 + t * 0.2)));
    g.fillStyle = mix(rand() < 0.5 ? '#3a070c' : '#5e0d10', '#ff7038', clamp(lit * 0.75 * rand() + 0.12 * rand()));
    g.beginPath(); g.ellipse(x, y, z, z * 0.36, rand() * 3, 0, 7); g.fill();
  }
  for (let i = 0; i < 70 * a; i++) {
    const x = rand() * w, y = rand() * h * 0.9, z = lerp(2.5, 8, rand() ** 3) * u;
    g.fillStyle = fade(rand() < 0.5 ? '#ff6a3a' : '#c02a22', lerp(0.5, 0.95, rand()));
    g.beginPath(); g.ellipse(x, y, z, z * lerp(0.25, 0.6, rand()), rand() * 3, 0, 7); g.fill();
  }
  bloom(s, 0.5, 0.03);
  finish(s, { shadows: '#3a0716', lights: '#ffb060', grade: 0.3, vignette: 0.6 });
}

export function tealWood(s: Stage): void {
  const { g, w, h, u, a, rand } = s;
  const lx = 0.4 * a, ly = 0.3;
  shade(s, (x, y, out) => {
    const d = Math.hypot((x - lx) * 0.85, y - ly - 0.08), n = fbm(x * 2.2, y * 2.2 + 4, 4);
    const k = Math.exp(-((d / 0.42) ** 1.5)) + n * 0.14 * Math.exp(-d);
    out[0] = lerp(5, 205, k ** 1.5); out[1] = lerp(32, 246, k); out[2] = lerp(40, 226, k);
  }, { rows: 200 });
  const pool = 0.83, LAYERS = 7;
  for (let i = 0; i < LAYERS - 1; i++) {
    const t = i / (LAYERS - 1), col = mix('#6fbab0', '#020b10', t ** 0.52), base = lerp(0.665, 0.85, t ** 1.5);
    const lay = layerOf(s), pen = new Pen(lay.g), n = Math.round(lerp(26, 2.4, t ** 0.55) * a);
    lay.g.fillStyle = col;
    for (let k = 0; k < n; k++) {
      let x = ((k + rand()) / n) * w;
      const gap = 0.24 * h * t;
      if (Math.abs(x - lx * h - 0.06 * h) < gap) x += gap * 1.4 * (rand() < 0.5 ? -1 : 1);
      trunk(pen, x, (base + 0.012) * h, -0.03 * h, lerp(8, 70, t ** 1.7) * u * lerp(0.6, 1.3, rand()), rand);
    }
    const line = ridge(s, base, 0.018, 3, i + 2, 5);
    pen.flush();
    // Light wraps the trunks nearest its source.
    lay.g.globalCompositeOperation = 'source-atop';
    glow(lay, lx * h, ly * h, h * 0.65, '#c9fff0', 0.55 * (1 - t), 'source-atop');
    g.drawImage(lay.c, 0, 0);
    fillBelow(s, line, mix('#4d9c94', '#04161a', t ** 0.6), mix('#1d5a5a', '#01080b', t), base - 0.01, base + 0.1);
    grass(s, line, lerp(6, 18, t) * u, lerp(16, 72, t) * u, lerp(3, 5, t) * u, mix('#4b9890', '#03141a', t ** 0.55), 0.05);
    mist(s, mix('#d2fff0', '#2f8a86', t), base - 0.05, 0.09, 0.58 - t * 0.36, i * 7 + 2);
  }
  // Shafts of light fan out from above the canopy.
  shade(s, (x, y, out) => {
    const dx = x - lx + 0.16, dy = y + 0.35, ang = Math.atan2(dx, dy), d = Math.hypot(dx, dy);
    const ray = smooth(0.02, 0.5, fbm(ang * 13 + 3, 0.5, 3) + 0.12) * (0.8 + 0.4 * fbm(x * 3, y * 3, 2));
    out[0] = 190; out[1] = 255; out[2] = 232;
    out[3] = clamp(ray * 0.5 * Math.exp(-((ang / 0.42) ** 2)) * smooth(1.35, 0.5, d));
  }, { rows: 270, mode: 'screen' });
  reflect(s, pool * h, { tint: '#021416', tintAlpha: 0.42, ripple: 0.7, seed: 4 });
  glints(s, pool, '#bffff0', 0.35, lx, 0.35, 3);
  mist(s, '#a8f0e2', pool, 0.035, 0.42, 31);

  // Near bank and the two framing trunks stay almost black.
  g.fillStyle = '#010709';
  const front = new Pen(g), nearBank = (x: number): number => h * (0.985 - 0.16 * Math.abs(x / w - 0.42) ** 1.6 * 2.2 - fbm(x / h * 4, 7, 4) * 0.03);
  for (const [fx, wd] of [[0.045, 105], [0.93, 135], [0.8, 48]] as const) trunk(front, fx * w, h * 0.97, -0.05 * h, wd * u, rand);
  front.flush();
  fillBelow(s, nearBank, '#03110f', '#000304', 0.88, 1);
  grass(s, nearBank, 14 * u, 95 * u, 4 * u, '#010a0b', 0.08);
  for (let i = 0; i < 90 * a; i++) {
    const x = rand() * w, y = lerp(0.35, 0.95, rand()) * h, d = Math.exp(-Math.hypot(x / h - lx, y / h - ly) * 1.6);
    g.fillStyle = css(rgb('#e2fff4'), d * rand());
    g.beginPath(); g.arc(x, y, lerp(0.8, 2.4, rand()) * u, 0, 7); g.fill();
  }
  bloom(s, 0.4, 0.035);
  finish(s, { shadows: '#04283a', lights: '#c4ffe0', grade: 0.32, vignette: 0.65 });
}
