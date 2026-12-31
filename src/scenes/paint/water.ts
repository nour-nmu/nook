import { clamp, fbm, lerp, noise, smooth } from '../noise';
import { bloom, facets, fade, fillBelow, fillGradient, finish, glints, glow, mist, reflect, ridge, shade, stars, type Ctx, type Stage } from '../kit';
import { grass, pineRow } from '../trees';
import { wisps } from '../clouds';
import { drifts } from '../drifts';

export function lanternLake(s: Stage): void {
  const { g, w, h, u, a } = s;
  const shore = 0.6;
  fillGradient(s, [[0, '#050a1f'], [0.4, '#10264a'], [0.75, '#2b5470'], [1, '#6f8f93']], 0, shore * h);
  // Milky band running down to the peaks.
  shade(s, (x, y, out) => {
    const d = (x - a * 0.66 + (y - 0.2) * 0.75) / 0.2, n = fbm(x * 4, y * 4, 5), dust = smooth(0, 0.35, fbm(x * 6 + 9, y * 6, 4) + 0.08);
    const k = Math.exp(-d * d) * (0.6 + n) * (1 - dust * 0.65 * Math.exp(-d * d * 4));
    out[0] = 150 + n * 60; out[1] = 168; out[2] = 215 - n * 30; out[3] = clamp(k * 0.42) * smooth(0.55, 0.25, y);
  }, { y1: shore, mode: 'screen' });
  stars(s, 2600, 0.55, (x, y) => (0.45 + 0.7 * Math.exp(-(((x - a * 0.66 + (y - 0.2) * 0.75) / 0.2) ** 2))) * smooth(0.56, 0.3, y));
  wisps(s, { y0: 0.3, y1: 0.56, lit: '#7f9fae', dark: '#1d3a56', alpha: 0.4, seed: 14, stretch: 5, scale: 4, cut: 0.05 });
  const peaks = [
    { y: 0.4, amp: 0.2, f: 1.5, seed: 4, top: '#3a5c74', bot: '#648890' },
    { y: 0.47, amp: 0.16, f: 1.9, seed: 9, top: '#234259', bot: '#4a6f7c' },
    { y: 0.535, amp: 0.1, f: 2.6, seed: 13, top: '#163249', bot: '#335767' },
  ];
  peaks.forEach((m, i) => {
    const line = ridge(s, m.y, m.amp, m.f, m.seed, 7, true);
    const clip = fillBelow(s, line, m.top, m.bot, m.y - m.amp * 0.7, shore);
    facets(s, line, clip, { y0: m.y - m.amp * 1.2, y1: shore, lit: ['#b9d3dc', '#7fa3b4', '#4a7488'][i]!, dark: ['#1c3a55', '#12293f', '#0b1c2e'][i]!, alpha: [0.72, 0.6, 0.45][i]!, seed: i + 2, scale: 1 + i * 0.25 });
    mist(s, '#8fb0b2', shore - 0.02 - (2 - i) * 0.03, 0.045, 0.45 - i * 0.08, i * 3 + 5);
  });
  const near = ridge(s, 0.585, 0.02, 3, 21, 4);
  pineRow(s, near, 12 * u, 46 * u, 7 * u, '#0c2233', (x) => clamp(0.55 + noise(x / h * 3, 4)));
  fillBelow(s, near, '#0c2233', '#0a1c2b', 0.57, shore);
  mist(s, '#9fc0be', shore, 0.02, 0.5, 40);
  reflect(s, shore * h, { tint: '#04101f', tintAlpha: 0.4, ripple: 0.9, seed: 2, stretch: 1.15 });
  glints(s, shore, '#a9c9d4', 0.22, a * 0.6, 0.6, 5);

  // The boat, its lantern, and the long warm streak it lays on the water.
  const bx = w * 0.385, by = h * 0.735, k = h * 0.062;
  const lx = bx + k * 1.28, ly = by - k * 1.12;
  glow(s, lx, by + k * 1.6, h * 0.34, '#ff9a3c', 0.34, 'screen', 0.55);
  shade(s, (x, y, out) => {
    const d = (y - by / h) / 0.26, n = noise(x * 5, 44 * Math.log(d + 0.12)) + 0.5 * noise(x * 14, 90 * Math.log(d + 0.12));
    const off = (x - lx / h - noise(3, 30 * Math.log(d + 0.12)) * 0.014 * (0.4 + d * 2)) / (0.007 + d * 0.022);
    out[0] = 255; out[1] = 190 - d * 60; out[2] = 95 - d * 40;
    out[3] = clamp(Math.exp(-off * off) * (0.7 + n * 1.1) * smooth(1, 0, d) * smooth(-0.02, 0.03, d));
  }, { y0: by / h - 0.005, y1: by / h + 0.26, rows: 720, mode: 'screen' });
  g.save(); g.globalAlpha = 0.6; boat(g, bx, by + k * 0.1, k, -0.72); g.restore();
  boat(g, bx, by, k, 1);
  glow(s, lx, ly, h * 0.2, '#ff9d42', 0.75);
  glow(s, lx, ly, h * 0.045, '#ffe0a0', 1, 'lighter');
  g.fillStyle = '#fff3cf';
  g.beginPath(); g.ellipse(lx, ly, k * 0.085, k * 0.12, 0, 0, 7); g.fill();
  mist(s, '#7fa3a8', 0.68, 0.04, 0.22, 51);

  // Reeds and a leaning shore frame the lower corners.
  const bank = (x: number): number => h * (1.03 - 0.17 * smooth(0.66, 1.05, x / w) - 0.09 * smooth(0.2, -0.05, x / w) - fbm(x / h * 5, 4, 4) * 0.02);
  pineRow(s, (x) => bank(x) + 10 * u, 230 * u, 520 * u, 75 * u, '#030a14', (x) => (x > w * 0.84 ? 0.95 : 0));
  fillBelow(s, bank, '#040c16', '#01040a', 0.85, 1);
  grass(s, bank, 20 * u, 120 * u, 6 * u, '#030a13', 0.12);
  bloom(s, 0.55, 0.02);
  finish(s, { shadows: '#0c1a44', lights: '#ffcf96', grade: 0.25, vignette: 0.6 });
}

function boat(g: Ctx, x: number, y: number, k: number, flip: number): void {
  g.save();
  g.translate(x, y);
  g.scale(k, k * flip);
  g.fillStyle = '#060a12';
  g.beginPath();
  g.moveTo(-1.75, -0.42);
  g.quadraticCurveTo(-1.3, 0.04, -0.7, 0.1); g.lineTo(0.8, 0.1); g.quadraticCurveTo(1.4, 0.04, 1.85, -0.5);
  g.quadraticCurveTo(1.2, -0.2, 0, -0.18); g.quadraticCurveTo(-1.1, -0.19, -1.75, -0.42);
  g.fill();
  // Rower in a wide hat, oar trailing.
  g.beginPath();
  g.moveTo(-0.62, -0.14); g.bezierCurveTo(-0.66, -0.6, -0.5, -0.86, -0.3, -0.9);
  g.bezierCurveTo(-0.1, -0.86, -0.02, -0.5, 0.06, -0.14);
  g.fill();
  g.beginPath(); g.ellipse(-0.29, -0.98, 0.12, 0.14, 0, 0, 7); g.fill();
  g.beginPath(); g.moveTo(-0.66, -0.98); g.quadraticCurveTo(-0.3, -1.12, -0.28, -1.3); g.quadraticCurveTo(-0.24, -1.12, 0.1, -0.98); g.quadraticCurveTo(-0.28, -0.9, -0.66, -0.98); g.fill();
  g.strokeStyle = '#060a12';
  g.lineCap = 'round';
  g.lineWidth = 0.05;
  g.beginPath(); g.moveTo(0.02, -0.62); g.lineTo(-1.05, 0.2);
  g.moveTo(1.02, -0.15); g.quadraticCurveTo(0.98, -1.1, 1.08, -1.5); g.quadraticCurveTo(1.2, -1.58, 1.28, -1.42); g.lineTo(1.28, -1.26);
  g.stroke();
  // Lamp-side rim.
  g.strokeStyle = 'rgba(255,170,90,.75)';
  g.lineWidth = 0.03;
  g.beginPath(); g.moveTo(-0.13, -0.82); g.bezierCurveTo(-0.04, -0.7, 0, -0.45, 0.06, -0.18); g.moveTo(0.15, -0.18); g.quadraticCurveTo(1.2, -0.2, 1.8, -0.47); g.stroke();
  g.restore();
}

export function aurora(s: Stage): void {
  const { g, w, h, u, a } = s;
  fillGradient(s, [[0, '#04081c'], [0.45, '#08203a'], [0.7, '#12454f'], [1, '#0a2030']]);
  stars(s, 2100, 0.68, (_, y) => smooth(0.7, 0.35, y));
  // Curtains are stacked slivers of light following a folding path, so folds brighten where they overlap.
  const strip = (stops: readonly (readonly [number, string, number])[]): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = 1; c.height = 256;
    const cg = c.getContext('2d')!, lg = cg.createLinearGradient(0, 0, 0, 256);
    for (const [t, col, al] of stops) lg.addColorStop(t, fade(col, al));
    cg.fillStyle = lg;
    cg.fillRect(0, 0, 1, 256);
    return c;
  };
  const green = strip([[0, '#7a3cff', 0], [0.25, '#7b4dff', 0.12], [0.5, '#2fc7c0', 0.32], [0.8, '#4bffa0', 0.8], [0.93, '#c8ffd0', 1], [0.965, '#ff7ab8', 0.35], [1, '#ff5aa8', 0]]);
  const violet = strip([[0, '#5a2cff', 0], [0.35, '#8a3cff', 0.25], [0.65, '#c04cff', 0.45], [0.88, '#4be0c8', 0.8], [0.96, '#a8ffe0', 0.9], [1, '#4bffb0', 0]]);
  const bands = [
    { img: violet, y: 0.3, hgt: 0.36, amp: 0.1, seed: 3, al: 0.1, fold: 0.16 },
    { img: green, y: 0.44, hgt: 0.5, amp: 0.13, seed: 7, al: 0.17, fold: 0.22 },
    { img: green, y: 0.57, hgt: 0.36, amp: 0.05, seed: 12, al: 0.06, fold: 0.12 },
  ];
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const b of bands) {
    const N = Math.round(1500 * a / 1.78);
    for (let i = 0; i < N; i++) {
      const t = (i / N) * a * 1.3 - a * 0.15;
      const x = t + b.fold * fbm(t * 2.2, b.seed, 3), y = b.y + b.amp * fbm(t * 1.5 + 4, b.seed + 3, 3) * 1.8 + t * 0.03;
      const streak = 0.45 + 0.8 * Math.abs(noise(t * 26, b.seed)) + 0.35 * noise(t * 90, b.seed + 2);
      const swell = smooth(-0.35, 0.45, fbm(t * 1.3, b.seed + 8, 2));
      const H = b.hgt * lerp(0.6, 1.25, 0.5 + noise(t * 9, b.seed + 5) * 0.6) * h;
      g.globalAlpha = clamp(b.al * streak * swell * 1.5);
      g.drawImage(b.img, x * h, y * h - H, 7 * u, H * 1.06);
    }
  }
  g.restore();
  glow(s, w * 0.45, h * 0.58, h * 0.8, '#1fae88', 0.3, 'screen', 0.5);

  const back = ridge(s, 0.63, 0.15, 1.7, 6, 7, true), mid = ridge(s, 0.7, 0.08, 2.1, 17, 6, true);
  facets(s, back, fillBelow(s, back, '#1a4a58', '#2a6a6c', 0.5, 0.78), { y0: 0.42, y1: 0.8, lit: '#a9f0d8', dark: '#0b2a3c', alpha: 0.62, seed: 3 });
  mist(s, '#4fb79a', 0.72, 0.05, 0.4, 5);
  facets(s, mid, fillBelow(s, mid, '#0d2c3c', '#1c4c56', 0.62, 0.8), { y0: 0.58, y1: 0.8, lit: '#5fc0aa', dark: '#06182a', alpha: 0.5, seed: 8, scale: 1.4 });
  mist(s, '#58c4a4', 0.76, 0.035, 0.35, 9);
  // Drifts lit green from above, with the cabin tucked behind one.
  drifts(s, { y0: 0.775, y1: 0.95, count: 5, crest: ['#4fae9c', '#1d5258'], foot: ['#1f5f64', '#051824'], seed: 5, light: '#8ff0cc', lightX: a * 0.46, glowWidth: 0.7 }, (i) => {
    if (i === 0) pineRow(s, (x) => h * 0.79 - fbm(x / h * 2, 5, 2) * 8 * u, 22 * u, 84 * u, 9 * u, '#0a2a35', (x) => clamp(0.42 + noise(x / h * 2.6, 9) * 1.5));
    if (i === 2) cabin(s, w * 0.655, h * 0.85, 38 * u);
  });
  const slope = (x: number): number => h * (1.0 - 0.13 * smooth(0.36, -0.02, x / w) - 0.12 * smooth(0.76, 1.05, x / w) - 0.012 * fbm(x / h * 3, 8, 3));
  pineRow(s, (x) => slope(x) + 14 * u, 150 * u, 500 * u, 44 * u, '#030d16', (x) => Math.max(smooth(0.3, 0.05, x / w), smooth(0.8, 0.95, x / w)));
  fillBelow(s, slope, '#17474e', '#04101a', 0.86, 1);
  bloom(s, 0.5, 0.04);
  finish(s, { shadows: '#0a1f4a', lights: '#9dffd0', grade: 0.22, vignette: 0.55 });
}

function cabin(s: Stage, x: number, y: number, k: number): void {
  const g = s.g;
  glow(s, x, y - k * 0.4, k * 4.5, '#ffb050', 0.5);
  g.fillStyle = '#0b1a22';
  g.fillRect(x - k * 0.75, y - k * 0.8, k * 1.5, k * 0.85);
  g.fillStyle = '#a5e0cf';
  g.beginPath(); g.moveTo(x - k, y - k * 0.72); g.lineTo(x, y - k * 1.5); g.lineTo(x + k, y - k * 0.72); g.lineTo(x + k * 0.92, y - k * 0.66); g.lineTo(x, y - k * 1.32); g.lineTo(x - k * 0.92, y - k * 0.66); g.fill();
  g.fillStyle = '#10242c';
  g.beginPath(); g.moveTo(x - k * 0.8, y - k * 0.7); g.lineTo(x, y - k * 1.34); g.lineTo(x + k * 0.8, y - k * 0.7); g.fill();
  g.fillRect(x + k * 0.38, y - k * 1.55, k * 0.18, k * 0.5);
  g.fillStyle = '#ffd487';
  g.fillRect(x - k * 0.5, y - k * 0.58, k * 0.34, k * 0.32);
  g.fillRect(x + k * 0.12, y - k * 0.58, k * 0.34, k * 0.32);
  glow(s, x - k * 0.1, y + k * 0.35, k * 1.8, '#ffb860', 0.6, 'screen', 0.3);
  // Chimney smoke.
  for (let i = 0; i < 26; i++) {
    const t = i / 26, px = x + k * (0.47 + t * t * 2.2 + noise(t * 4, 2) * 0.5 * t), py = y - k * (1.6 + t * 3);
    g.fillStyle = fade('#cdeee4', 0.09 * (1 - t));
    g.beginPath(); g.arc(px, py, k * (0.1 + t * 0.55), 0, 7); g.fill();
  }
}
