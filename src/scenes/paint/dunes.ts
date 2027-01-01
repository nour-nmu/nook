import { clamp, fbm, lerp, noise, smooth } from '../noise';
import { bloom, fade, fillGradient, finish, glow, mist, mix, rgb, shade, stars, type Stage } from '../kit';

/** One dune: a summit at x,y (x in units of the height) with a long windward flank and a steep lee. */
interface Dune {
  x: number; y: number;
  /** Reach of each flank and the drop from summit to foot. */
  left: number; right: number; drop: number;
  /** Sideways wander of the spine as it runs down towards the viewer. */
  bend: number;
  lit: string; dark: string; foot: string;
  ripples: number; seed: number;
}

/** The spine splits the dune in two: the face turned to the light and the face in shadow. */
function dune(s: Stage, d: Dune, side: 1 | -1 = 1): void {
  const { g, w, h, u } = s, lit = rgb(d.lit), dark = rgb(d.dark), foot = rgb(d.foot);
  const line = (px: number): number => {
    const x = px / h - d.x, t = clamp(Math.abs(x) / (x < 0 ? d.left : d.right));
    // The windward back is a long swell, the lee drops away sooner; both leave the crest level.
    const bow = Math.hypot(t, 0.05) - 0.05, windward = (x < 0) === side > 0, fall = windward ? smooth(0, 1, bow) * 0.6 + bow * 0.4 : 1 - (1 - bow) ** 2.1;
    return (d.y + d.drop * fall + 0.004 * noise(x * 3, d.seed)) * h;
  };
  const p = new Path2D();
  p.moveTo(-2, h + 2);
  for (let x = -2; x <= w + 4; x += Math.max(1.5, 2 * u)) p.lineTo(x, line(x));
  p.lineTo(w + 4, h + 2);
  p.closePath();
  g.fillStyle = d.dark;
  g.fill(p);
  shade(s, (x, y, out) => {
    const k = Math.max(0, y - d.y), spine = d.x + d.bend * (1.25 * Math.sin(k * 15) * (0.25 + k * 0.5) + k * 2.2);
    const edge = (x - spine) * side, soft = 0.0035 + k * k * 0.5;
    const shadow = smooth(-soft, soft, edge), below = y - line(x * h) / h;
    const wind = d.ripples ? noise(x * 9 + fbm(x * 3, y * 9, 2) * 3, y * 210 / (1 + k * 3) + x * 24) * d.ripples * (1 - shadow) * smooth(0, 0.05, k) : 0;
    const sink = smooth(0, d.drop * 1.5, below), glance = (1 - shadow) * (1 - clamp(Math.abs(edge) * 1.5)) * 0.14;
    for (let i = 0; i < 3; i++) {
      const c = lerp(lit[i]!, dark[i]!, shadow);
      out[i] = lerp(c, foot[i]!, sink * 0.8) * (1 + wind + glance);
    }
  }, { y0: clamp(d.y - 0.01), rows: 540, clip: p });
}

export function desertStars(s: Stage): void {
  const { g, w, h, u, a, rand } = s;
  fillGradient(s, [[0, '#050818'], [0.35, '#0e1838'], [0.6, '#2b3b66'], [0.74, '#6a6a8a'], [1, '#6a6a8a']]);
  // The galaxy climbs from the left horizon, split by dust and warm at the core.
  const band = (x: number, y: number): number => (x - a * 0.2 - (0.72 - y) * 0.62 + 0.1 * Math.sin(y * 4)) * 0.85;
  shade(s, (x, y, out) => {
    const d = band(x, y), n = fbm(x * 3.2, y * 3.2, 5), fine = fbm(x * 9 + 4, y * 9, 4);
    const wide = Math.exp(-((d / 0.26) ** 2)), core = Math.exp(-((d / 0.11) ** 2)) * smooth(0.02, 0.5, y);
    const dust = smooth(0, 0.3, fbm(x * 4.2 + 7 + n, y * 4.2 - n, 5) + 0.1 - Math.abs(d) * 0.9) * Math.exp(-((d / 0.15) ** 2));
    const k = (wide * (0.34 + n * 0.55) + core * (0.5 + fine * 0.7)) * (1 - dust * 0.82);
    out[0] = 150 + core * 105 + n * 40; out[1] = 158 + core * 34; out[2] = 214 - core * 46;
    out[3] = clamp(k * 0.78) * smooth(0.74, 0.42, y);
  }, { y1: 0.76, rows: 480, mode: 'screen' });
  stars(s, 4600, 0.74, (x, y) => (0.3 + 0.9 * Math.exp(-((band(x, y) / 0.2) ** 2))) * smooth(0.74, 0.4, y));
  glow(s, w * 0.2, h * 0.76, h * 0.55, '#c98f8a', 0.35, 'screen', 0.4);

  const far = '#56587c', col = (t: number, hue: string): string => mix(hue, far, t);
  dune(s, { x: a * 0.42, y: 0.665, left: 0.75, right: 0.6, drop: 0.09, bend: 0.1, lit: col(0.55, '#8c86a0'), dark: col(0.6, '#2a3156'), foot: '#5c5d80', ripples: 0, seed: 1 });
  dune(s, { x: a * 0.86, y: 0.69, left: 0.8, right: 0.5, drop: 0.09, bend: -0.12, lit: col(0.4, '#8a84a0'), dark: col(0.45, '#242b50'), foot: '#50547a', ripples: 0, seed: 2 });
  mist(s, '#8386a4', 0.765, 0.03, 0.4, 5);
  dune(s, { x: a * 0.15, y: 0.68, left: 0.6, right: 0.95, drop: 0.16, bend: 0.14, lit: '#76728f', dark: '#1e2547', foot: '#3e4469', ripples: 0.05, seed: 3 });

  const tx = w * 0.345, ty = h * 0.832, k = h * 0.052;
  dune(s, { x: a * 0.66, y: 0.755, left: 1.0, right: 0.9, drop: 0.13, bend: -0.16, lit: '#67648a', dark: '#171d3c', foot: '#2f3660', ripples: 0.06, seed: 4 });
  glow(s, tx, ty, h * 0.3, '#ff9c4a', 0.5, 'screen', 0.35);
  tent(s, tx, ty, k);
  dune(s, { x: a * 0.12, y: 0.845, left: 0.8, right: 1.25, drop: 0.17, bend: 0.2, lit: '#4c4b70', dark: '#10152e', foot: '#161b38', ripples: 0.09, seed: 5 });
  dune(s, { x: a * 1.02, y: 0.875, left: 1.3, right: 0.5, drop: 0.16, bend: -0.2, lit: '#3a3b60', dark: '#0c1026', foot: '#10142c', ripples: 0.08, seed: 6 });
  for (let i = 0; i < 40; i++) {
    g.fillStyle = fade('#ffce8c', rand() * 0.5);
    g.fillRect(tx + (rand() - 0.4) * k * 1.6, ty - k * (0.4 + rand() ** 2 * 3.5), 1.6 * u, 1.6 * u);
  }
  bloom(s, 0.5, 0.022);
  finish(s, { shadows: '#0d1440', lights: '#b8b6ff', grade: 0.22, vignette: 0.55 });
}

/** Ridge tent lit from inside, a traveller sitting by it. */
function tent(s: Stage, x: number, y: number, k: number): void {
  const g = s.g;
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  const cloth = g.createRadialGradient(0.05, -0.25, 0.05, 0.05, -0.3, 1.25);
  cloth.addColorStop(0, '#fff0bc'); cloth.addColorStop(0.3, '#ffbf63'); cloth.addColorStop(0.7, '#d9692c'); cloth.addColorStop(1, '#6a2a28');
  g.fillStyle = cloth;
  g.beginPath(); g.moveTo(-0.9, 0.04); g.quadraticCurveTo(-0.3, -0.42, 0, -1); g.quadraticCurveTo(0.32, -0.42, 0.95, 0.02); g.quadraticCurveTo(0, 0.12, -0.9, 0.04); g.fill();
  g.fillStyle = 'rgba(86,30,30,.72)';
  g.beginPath(); g.moveTo(0, -1); g.quadraticCurveTo(0.32, -0.42, 0.95, 0.02); g.lineTo(0.42, 0.08); g.quadraticCurveTo(0.2, -0.4, 0, -1); g.fill();
  g.fillStyle = '#fff3cc';
  g.beginPath(); g.moveTo(-0.01, -0.82); g.quadraticCurveTo(-0.08, -0.35, -0.24, 0.075); g.lineTo(0.17, 0.085); g.quadraticCurveTo(0.08, -0.35, -0.01, -0.82); g.fill();
  g.strokeStyle = '#1b1830';
  g.lineWidth = 0.025;
  g.beginPath(); g.moveTo(0, -0.98); g.lineTo(-1.35, 0.1); g.moveTo(0, -0.98); g.lineTo(1.4, 0.08); g.moveTo(0, -0.95); g.lineTo(0, -1.12); g.stroke();
  g.fillStyle = '#141228';
  g.beginPath(); g.moveTo(-1.62, 0.12); g.bezierCurveTo(-1.68, -0.2, -1.56, -0.36, -1.44, -0.36); g.bezierCurveTo(-1.28, -0.34, -1.3, -0.16, -1.1, -0.14); g.lineTo(-1.02, 0.12); g.fill();
  g.beginPath(); g.arc(-1.42, -0.46, 0.11, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,176,98,.9)';
  g.beginPath(); g.moveTo(-1.33, -0.52); g.quadraticCurveTo(-1.28, -0.44, -1.35, -0.36); g.quadraticCurveTo(-1.26, -0.16, -1.1, -0.14); g.stroke();
  g.restore();
  glow(s, x, y - k * 0.3, k * 3.2, '#ffb25a', 0.6);
}

export function minimalDunes(s: Stage): void {
  const { g, w, h, a } = s;
  fillGradient(s, [[0, '#8b94ad'], [0.3, '#b9aeb9'], [0.52, '#e3c4b8'], [0.66, '#f3d6bf'], [1, '#f3d6bf']]);
  const sx = w * 0.3, sy = h * 0.36;
  glow(s, sx, sy, h * 0.55, '#fff0da', 0.6);
  g.fillStyle = '#fff3e2';
  g.beginPath(); g.arc(sx, sy, h * 0.062, 0, 7); g.fill();
  dune(s, { x: a * 0.72, y: 0.585, left: 1.15, right: 0.75, drop: 0.1, bend: -0.1, lit: '#ecc9b4', dark: '#cfaaa4', foot: '#f0cfba', ripples: 0, seed: 21 });
  mist(s, '#f5dac6', 0.69, 0.04, 0.7, 4);
  dune(s, { x: a * 0.2, y: 0.61, left: 0.9, right: 1.25, drop: 0.17, bend: 0.17, lit: '#e5b79e', dark: '#a98089', foot: '#d9ada0', ripples: 0, seed: 22 });
  dune(s, { x: a * 0.9, y: 0.74, left: 1.6, right: 0.7, drop: 0.17, bend: -0.2, lit: '#c8968a', dark: '#83637a', foot: '#a87c80', ripples: 0, seed: 23 });
  dune(s, { x: a * 0.3, y: 0.83, left: 1.1, right: 1.9, drop: 0.2, bend: 0.22, lit: '#9a7079', dark: '#584764', foot: '#665068', ripples: 0, seed: 24 });
  bloom(s, 0.1, 0.05);
  finish(s, { shadows: '#4a3a66', lights: '#ffe6cc', grade: 0.3, vignette: 0.35, grain: 0.35 });
}
