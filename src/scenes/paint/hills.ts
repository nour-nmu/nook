import { clamp, fbm, lerp, mulberry, noise, smooth } from '../noise';
import { bloom, crescent, fade, fillBelow, fillGradient, finish, glow, mist, mix, ridge, shade, stars, type Ctx, type Stage } from '../kit';
import { grass, leafSprites, Pen, pineRow, tree } from '../trees';
import { cumulus, turrets, wisps } from '../clouds';

export function peachFog(s: Stage): void {
  const { g, w, h, u, rand } = s;
  const sx = w * 0.64, sy = h * 0.27;
  fillGradient(s, [[0, '#c98f94'], [0.25, '#eeb29b'], [0.5, '#ffd6b0'], [0.75, '#f5bfa4'], [1, '#a56a78']]);
  wisps(s, { y0: 0, y1: 0.5, lit: '#ffe8cc', dark: '#d79a98', alpha: 0.6, seed: 3, stretch: 3.5, scale: 2.6, cut: -0.02 });
  glow(s, sx, sy, h * 0.6, '#fff0cc', 0.8);
  g.fillStyle = 'rgba(255,250,228,.92)';
  g.beginPath(); g.arc(sx, sy, h * 0.05, 0, 7); g.fill();
  const N = 7;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1), y = lerp(0.42, 0.93, t ** 1.15), amp = lerp(0.17, 0.12, t);
    const top = mix('#e9ab9c', '#3a2140', t ** 1.15), foot = mix('#ffd9bb', '#7d4a64', t ** 1.4);
    const line = ridge(s, y, amp, lerp(1.5, 1.1, t), i * 3 + 5, 6, i < 4);
    if (i >= 1) pineRow(s, line, lerp(6, 58, t ** 1.6) * u, lerp(17, 215, t ** 1.7) * u, lerp(3, 21, t ** 1.4) * u, top, (x) => clamp(0.62 + noise(x / h * lerp(5, 2, t), i * 9) * 1.4));
    fillBelow(s, line, top, foot, y - amp * 0.6, y + 0.13);
    if (i < N - 1) {
      mist(s, mix('#ffe6cc', '#e9ab9f', t), y + 0.075, 0.055 + 0.02 * t, 0.98 - t * 0.12, i * 11 + 2);
      mist(s, '#fff0da', y + 0.1, 0.035, 0.5, i * 5 + 70);
    }
  }
  // Two stands of tall trees frame the valley.
  pineRow(s, (x) => h * 1.04 - h * 0.05 * Math.abs(x / w - 0.5) * 2, 260 * u, 640 * u, 64 * u, '#2b1735', (x) => Math.max(smooth(0.17, 0.02, x / w), smooth(0.86, 0.97, x / w)));
  glow(s, sx, h * 0.5, h * 0.7, '#ffcf9f', 0.28, 'screen', 0.6);
  flock(g, w * 0.36, h * 0.27, h * 0.012, 13, rand);
  bloom(s, 0.16, 0.04);
  finish(s, { shadows: '#5a2f5c', lights: '#ffe2b0', grade: 0.35, vignette: 0.45 });
}

function flock(g: Ctx, x: number, y: number, k: number, n: number, rand: () => number): void {
  g.strokeStyle = 'rgba(88,48,72,.8)';
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1, r = Math.ceil(i / 2), bx = x - r * k * 2.6 + rand() * k, by = y + side * r * k * 1.1 + r * k * 0.5 + rand() * k;
    const z = k * lerp(0.7, 1.1, rand()), flap = lerp(-0.2, 0.7, rand());
    g.lineWidth = z * 0.2;
    g.beginPath();
    g.moveTo(bx - z, by - z * flap); g.quadraticCurveTo(bx - z * 0.4, by - z * 0.45, bx, by);
    g.quadraticCurveTo(bx + z * 0.4, by - z * 0.45, bx + z, by - z * flap);
    g.stroke();
  }
}

export function violetDusk(s: Stage): void {
  const { g, w, h, u, a } = s;
  const hz = 0.72, vx = w * 0.3, vy = h * hz, f = h * 0.9, EYE = 1.5;
  fillGradient(s, [[0, '#17123f'], [0.3, '#40297a'], [0.52, '#8a4a9c'], [0.66, '#dd7ba0'], [0.725, '#ffb79a'], [1, '#1a1030']]);
  stars(s, 700, 0.5, (_, y) => smooth(0.5, 0.1, y));
  glow(s, vx, vy, h * 0.7, '#ffb08a', 0.6, 'screen', 0.5);
  wisps(s, { y0: 0.05, y1: 0.7, lit: '#ff9dac', dark: '#4a2f84', alpha: 0.75, seed: 9, stretch: 5, scale: 3.4, cut: 0.06 });
  const bank = turrets(s, [[a * 0.84, 0.3, 0.15], [a * 0.98, 0.26, 0.17], [a * 0.72, 0.42, 0.12], [a * 0.61, 0.52, 0.09], [a * 0.9, 0.44, 0.15], [a * 0.79, 0.5, 0.12], [a * 1.0, 0.46, 0.15], [a * 0.53, 0.58, 0.055]], 0.655);
  cumulus(s, bank, { colors: [[0, '#4b2f7c'], [0.3, '#6f3f94'], [0.5, '#a5579f'], [0.7, '#e884a6'], [0.88, '#ffb7a8'], [1, '#ffe0c4']], light: [-0.9, 0.05, 0.28], seed: 31, base: 0.66, sink: 0.12 });
  mist(s, '#f08fac', 0.665, 0.035, 0.7, 77);
  // Crescent and its evening star.
  const mx = w * 0.235, my = h * 0.23, mr = h * 0.032;
  glow(s, mx, my, h * 0.2, '#ffd9e8', 0.4);
  crescent(s, mx, my, mr, -2.5, mr * 0.55, '#fff2e6');
  glow(s, mx + h * 0.075, my + h * 0.05, 16 * u, '#ffffff', 0.9, 'lighter');

  fillBelow(s, ridge(s, 0.7, 0.05, 1.6, 4, 5), '#7a4a8c', '#a5629a', 0.67, 0.74);
  const wood = ridge(s, 0.712, 0.015, 2, 8, 4);
  pineRow(s, wood, 8 * u, 30 * u, 3.4 * u, '#4a2d68', (x) => clamp(0.55 + noise(x / h * 4, 3)));
  fillBelow(s, wood, '#4a2d68', '#3a2255', 0.7, 0.75);
  mist(s, '#f3a0ae', 0.72, 0.022, 0.6, 12);
  // Field in perspective, with a pale lane that holds the last light.
  shade(s, (x, y, out) => {
    const z = (EYE * f) / Math.max(2 * u, y * h - vy), X = ((x * h - vx) / f) * z, d = (y - hz) / (1 - hz);
    const n = fbm(X * 0.5, z * 0.22, 4) * clamp(20 / z) + fbm(X * 3, z * 1.1, 3) * 0.6 * clamp(9 / z);
    const lane = smooth(1.35, 0.95, Math.abs(X + 0.2 * noise(z * 0.2, 1))) * (0.75 + n), rut = smooth(0.35, 0.1, Math.abs(X)) * 0.55;
    const k = clamp(0.42 + n * 0.5 - d * 0.3), warm = Math.exp(-d * 5);
    out[0] = lerp(24 + k * 48 + warm * 130, 236 - d * 130, clamp(lane - rut) * 0.72);
    out[1] = lerp(14 + k * 26 + warm * 58, 146 - d * 86, clamp(lane - rut) * 0.72);
    out[2] = lerp(48 + k * 50 + warm * 62, 176 - d * 60, clamp(lane - rut) * 0.72);
  }, { y0: hz, rows: 540 });
  for (let i = 0; i < 6; i++) {
    const t = i / 5, y = lerp(hz + 0.02, 1.02, t ** 1.6), clear = (y * h - vy) * 0.95;
    grassBeside(s, y * h, vx, clear, lerp(5, 60, t ** 1.4) * u, lerp(12, 190, t ** 1.5) * u, lerp(2.2, 5, t) * u, mix('#6b3f7e', '#0d0820', t ** 0.6));
    if (i < 4) mist(s, '#e58fb0', y, 0.02, 0.22 - t * 0.14, i + 30);
  }
  // Poles march to the vanishing point; the wires sag in real perspective.
  const poles = [5.2, 9, 15, 25, 42, 72, 124], PX = 3.3, TOP = 7.6;
  const at = (x: number, y: number, z: number): [number, number] => [vx + (x / z) * f, vy + ((EYE - y) / z) * f];
  poles.slice().reverse().forEach((z) => {
    const k = f / z;
    g.strokeStyle = g.fillStyle = mix('#0d0820', '#a8628f', 1 - Math.exp(-z / 60));
    const [bx, by] = at(PX, 0, z), [tx, ty] = at(PX, TOP + 0.5, z);
    g.beginPath(); g.moveTo(bx - 0.13 * k, by); g.lineTo(tx - 0.08 * k, ty); g.lineTo(tx + 0.08 * k, ty); g.lineTo(bx + 0.13 * k, by); g.fill();
    for (const [yy, half] of [[TOP, 1.05], [TOP - 0.85, 0.8]] as const) {
      const [ax, ay] = at(PX - half, yy, z);
      g.fillRect(ax, ay, 2 * half * k, Math.max(0.7, 0.12 * k));
      for (const o of [-half, -half * 0.45, half * 0.45, half]) g.fillRect(at(PX + o, yy, z)[0] - 0.045 * k, ay - 0.17 * k, 0.09 * k, 0.18 * k);
    }
    g.fillRect(bx + 0.02 * k, at(PX, TOP - 1.5, z)[1], 0.36 * k, 0.8 * k);
  });
  for (let i = -1; i < poles.length - 1; i++) {
    const za = i < 0 ? 2.4 : poles[i]!, zb = poles[i + 1]!;
    for (const [yy, o] of [[TOP + 0.17, -1.05], [TOP + 0.17, -0.47], [TOP + 0.17, 0.47], [TOP + 0.17, 1.05], [TOP - 0.68, -0.8], [TOP - 0.68, 0.8]] as const) {
      g.strokeStyle = mix('#0d0820', '#a8628f', 1 - Math.exp(-zb / 60));
      g.beginPath();
      for (let k = 0; k <= 16; k++) {
        const t = k / 16, z = lerp(za, zb, t), [px, py] = at(PX + o, yy - 4 * t * (1 - t) * 0.5, z);
        if (k) g.lineTo(px, py); else g.moveTo(px, py);
      }
      g.lineWidth = Math.max(0.6 * u, (0.028 * f) / zb);
      g.stroke();
    }
  }
  for (const [x, y] of [[0.115, 0.708], [0.128, 0.71], [0.47, 0.71]] as const) {
    glow(s, x * w, y * h, 17 * u, '#ffb56a', 0.8, 'lighter');
    g.fillStyle = '#fff0cf'; g.fillRect(x * w - 1.5 * u, y * h - 1.5 * u, 3 * u, 3 * u);
  }
  bloom(s, 0.35, 0.03);
  finish(s, { shadows: '#2a1260', lights: '#ffb0c8', grade: 0.3, vignette: 0.55 });
}

/** Grass on both sides of a gap centred on vx. */
function grassBeside(s: Stage, y: number, vx: number, clear: number, lo: number, hi: number, gap: number, color: string): void {
  const line = (x: number): number => y + (Math.abs(x - vx) < clear ? hi * 2 * smooth(1, 0.8, Math.abs(x - vx) / clear) + s.h * smooth(0.95, 0.75, Math.abs(x - vx) / clear) : 0) + noise(x / s.h * 5, y) * lo;
  grass(s, line, lo, hi, gap, color, 0.18);
}

export function sunsetHills(s: Stage): void {
  const { g, w, h, u, a, rand } = s;
  const sx = w * 0.37, sy = h * 0.5;
  fillGradient(s, [[0, '#2b3a68'], [0.22, '#7a5a80'], [0.38, '#d97b62'], [0.5, '#ffb45c'], [0.58, '#ffd98a'], [1, '#b8642e']]);
  glow(s, sx, sy, h * 0.9, '#ff9a45', 0.7);
  wisps(s, { y0: 0, y1: 0.42, lit: '#ffb070', dark: '#6a4a78', alpha: 0.85, seed: 17, stretch: 3.2, scale: 3.4, cut: 0.02 });
  const bank = turrets(s, [[a * 0.78, 0.2, 0.13], [a * 0.93, 0.15, 0.16], [a * 0.68, 0.32, 0.1], [a * 1.02, 0.3, 0.14], [a * 0.84, 0.32, 0.13], [a * 0.6, 0.41, 0.07], [a * 0.73, 0.4, 0.09]], 0.5);
  cumulus(s, bank, { colors: [[0, '#7d4a78'], [0.3, '#a85a72'], [0.5, '#dc7c62'], [0.7, '#ffab68'], [0.88, '#ffd592'], [1, '#fff3cc']], light: [-0.9, 0.12, 0.28], seed: 44, base: 0.5, sink: 0.12 });
  mist(s, '#ffc078', 0.51, 0.04, 0.8, 88);
  wisps(s, { y0: 0.3, y1: 0.54, lit: '#ffe09a', dark: '#c8705c', alpha: 0.7, seed: 27, stretch: 7, scale: 6, cut: 0.08 });
  g.fillStyle = '#fff6d2';
  g.beginPath(); g.arc(sx, sy, h * 0.052, 0, 7); g.fill();
  glow(s, sx, sy, h * 0.28, '#fff0b0', 0.9);

  const N = 6;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1), y = lerp(0.555, 0.93, t ** 1.25), amp = lerp(0.045, 0.13, t);
    const top = ['#e39a58', '#c2744a', '#8f5546', '#5f3c43', '#3b2737', '#1f1523'][i]!, foot = ['#ffc471', '#eb9c58', '#b86c4c', '#6f4244', '#3d2535', '#150d19'][i]!;
    const line = ridge(s, y, amp, lerp(1.8, 0.75, t), i * 5 + 8, 3);
    if (i > 0 && i < 5) thickets(s, line, lerp(7, 42, t ** 1.3) * u, mix('#a8603f', '#1d1720', t ** 0.6), i);
    const clip = fillBelow(s, line, top, foot, y - amp * 0.5, y + 0.17);
    // Low sun rakes the slopes that face it and catches the crop rows.
    const y0 = clamp(y - amp, 0, 1);
    shade(s, (x, fy, out) => {
      const px = x * h, ly = line(px) / h, d = Math.max(0, fy - ly), slope = (line(px + 8 * u) - line(px - 8 * u)) / (16 * u);
      const face = clamp(0.4 + clamp((px - sx) / (h * 0.25), -1, 1) * slope * 1.8), toSun = Math.exp(-Math.abs(px - sx) / (h * lerp(0.9, 0.55, t)));
      const rows = 0.6 + 0.4 * Math.sin((x * 1.0 + d * (6 - t * 4) * (i % 2 ? 1 : -1) + fbm(x * 2, d * 8, 2) * 0.12) * lerp(190, 62, t));
      const patch = smooth(-0.15, 0.2, fbm(x * lerp(5, 1.6, t) + i * 7, d * lerp(14, 5, t), 3));
      out[0] = 255; out[1] = 176 - t * 26; out[2] = 84 - t * 26;
      out[3] = fy < ly - 0.012 ? 0 : clamp((face * lerp(0.6, 0.34, t) * toSun + 0.05) * lerp(1, rows, patch * 0.75) * smooth(0.24, 0, d) + smooth(0.005, 0, d) * 0.5 * toSun);
    }, { y0, y1: Math.min(1, y + amp + 0.22), rows: 380, mode: 'screen', clip });
    if (i < N - 1) mist(s, mix('#ffd18a', '#b0564a', t), y + 0.05, 0.04, 0.55 * (1 - t) ** 1.4, i * 9 + 4);
    if (i === 3) farm(s, w * 0.53, line(w * 0.53) + 5 * u, 30 * u);
  }
  // One old tree on the near rise.
  const near = ridge(s, 0.93, 0.13, 0.75, 33, 3), tx = w * 0.855, ty = near(tx) + 10 * u;
  const tips: number[] = [], oak = mulberry(5);
  g.fillStyle = '#140d14';
  const pen = new Pen(g);
  tree(pen, tx, ty, { height: h * 0.5, width: 34 * u, depth: 5, spread: 0.95, gnarl: 0.42, rise: 0.3, lean: -0.04 }, oak, tips);
  pen.flush();
  const leaf = leafSprites(['#150e16', '#2a1a1c', '#5c3220', '#b0622c', '#f0a048'], Math.max(16, Math.round(64 * u)), 3.2 * u, 110, rand);
  for (let i = 0; i < tips.length; i += 2) {
    if (rand() < 0.12) continue;
    const x = tips[i]!, y = tips[i + 1]!, rim = clamp((tx - x) / (h * 0.3) + (ty - h * 0.42 - y) / h), z = lerp(40, 78, rand()) * u;
    g.drawImage(leaf[rand() < rim * 0.55 ? 2 + ((rand() + rim) * 1.45 | 0) : (rand() * 1.8) | 0]!, x - z / 2, y - z / 2, z, z);
  }
  grass(s, near, 8 * u, 46 * u, 4 * u, '#1a1216', 0.2);
  fillBelow(s, (x) => near(x) + 6 * u, '#1a1216', '#0c080d', 0.88, 1);
  glow(s, sx, sy + 0.08 * h, h * 0.75, '#ff9a48', 0.12);
  bloom(s, 0.3, 0.035);
  finish(s, { shadows: '#3a1c4c', lights: '#ffcf80', grade: 0.3, vignette: 0.5 });
}

/** Round-crowned hedgerow trees clumped along a ridge. */
function thickets(s: Stage, line: (x: number) => number, size: number, color: string, seed: number): void {
  const p = new Path2D();
  for (let x = 0; x < s.w; x += size * lerp(0.3, 1.1, s.rand())) {
    const c = noise(x / s.h * 4, seed * 3);
    if (c < 0.05) continue;
    const k = size * lerp(0.5, 1.1, s.rand()) * (0.6 + c), y = line(x);
    for (let n = 0; n < 9; n++) {
      const r = k * lerp(0.2, 0.42, s.rand()), px = x + (s.rand() - 0.5) * k * 1.1, py = y - k * lerp(0.15, 0.85, s.rand());
      p.moveTo(px + r, py); p.arc(px, py, r, 0, 7);
    }
  }
  s.g.fillStyle = color;
  s.g.fill(p);
}

function farm(s: Stage, x: number, y: number, k: number): void {
  const g = s.g;
  g.fillStyle = '#2b1a22';
  g.fillRect(x - k, y - k * 0.75, k * 2, k);
  g.fillStyle = '#41232a';
  g.beginPath(); g.moveTo(x - k * 1.15, y - k * 0.72); g.lineTo(x - k * 0.75, y - k * 1.4); g.lineTo(x + k * 0.75, y - k * 1.4); g.lineTo(x + k * 1.15, y - k * 0.72); g.fill();
  g.fillRect(x + k * 0.3, y - k * 1.7, k * 0.22, k * 0.5);
  g.fillStyle = fade('#ffb264', 0.8);
  g.beginPath(); g.moveTo(x - k * 1.15, y - k * 0.72); g.lineTo(x - k * 0.75, y - k * 1.4); g.lineTo(x - k * 0.68, y - k * 1.4); g.lineTo(x - k * 1.02, y - k * 0.72); g.fill();
  g.fillStyle = '#ffdf96';
  for (const o of [-0.62, -0.1, 0.42]) g.fillRect(x + o * k, y - k * 0.52, k * 0.24, k * 0.28);
  glow(s, x, y - k * 0.4, k * 3, '#ffb050', 0.55);
}
