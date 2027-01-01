import { clamp, fbm, lerp, noise, smooth } from '../noise';
import { bloom, facets, fade, fillBelow, fillGradient, finish, glints, glow, mist, mix, reflect, ridge, shade, stars, type Ctx, type Stage } from '../kit';
import { wisps } from '../clouds';
import { pineRow } from '../trees';

export function harborDawn(s: Stage): void {
  const { g, w, h, u, a, rand } = s;
  const sea = 0.62, sx = w * 0.47;
  fillGradient(s, [[0, '#25375c'], [0.28, '#55698c'], [0.56, '#a58d9c'], [0.8, '#eea98c'], [0.95, '#ffd09a'], [1, '#ffdca8']], 0, sea * h);
  stars(s, 260, 0.3, (_, y) => smooth(0.3, 0, y) * 0.8);
  wisps(s, { y0: 0, y1: 0.4, lit: '#c9a3a6', dark: '#3c5074', alpha: 0.8, seed: 31, stretch: 4, scale: 3.2, cut: 0 });
  wisps(s, { y0: 0.22, y1: 0.6, lit: '#ffb98e', dark: '#8c6c88', alpha: 0.85, seed: 12, stretch: 7, scale: 6, cut: 0.04 });
  glow(s, sx, sea * h, h * 0.75, '#ffb878', 0.75, 'screen', 0.6);
  g.fillStyle = '#fff0c8';
  g.beginPath(); g.arc(sx, sea * h - h * 0.012, h * 0.035, 0, 7); g.fill();
  glow(s, sx, sea * h, h * 0.18, '#ffe2a4', 0.8);
  // Far coast, dissolving to the right.
  fillBelow(s, (x) => Math.min(sea * h, ridge(s, 0.585, 0.06, 1.5, 7, 6)(x) + smooth(0.72, 1, x / w) * 0.02 * h), '#a98c9c', '#f0b898', 0.53, sea);
  mist(s, '#ffcfa6', 0.6, 0.03, 0.6, 4);

  // Headland with the lighthouse.
  const rough = ridge(s, 0.5, 0.045, 3.2, 21, 6), head = (x: number): number => lerp(rough(x) - 0.035 * h * smooth(0.2, 0.1, x / w), sea * h + 8 * u, smooth(0.13, 0.33, x / w) ** 1.15);
  pineRow(s, head, 10 * u, 42 * u, 9 * u, '#3a3f58', (x) => smooth(0.12, 0.02, x / w) * 0.9);
  facets(s, head, fillBelow(s, head, '#454a63', '#7d6674', 0.45, sea), { y0: 0.42, y1: sea, lit: '#dd9f8a', dark: '#262c48', alpha: 0.55, seed: 6, scale: 2.2 });
  const tx = w * 0.158, ty = head(tx) + 8 * u, T = h * 0.2, lampY = ty - T * 0.93;
  for (const [dir, al] of [[1, 0.5], [-1, 0.32]] as const) beam(s, tx, lampY, dir, al);
  lighthouse(g, tx, ty, T);
  glow(s, tx, lampY, h * 0.13, '#ffe6a8', 0.9);
  glow(s, tx, lampY, h * 0.025, '#ffffff', 1, 'lighter');
  cottage(s, w * 0.118, head(w * 0.118) + 6 * u, h * 0.024);
  // Breakwater.
  g.fillStyle = '#3c3f56';
  g.beginPath(); g.moveTo(w * 0.25, sea * h + 2);
  for (let x = w * 0.25; x < w * 0.405; x += 6 * u) g.lineTo(x, sea * h - (9 + Math.abs(noise(x / (9 * u), 2)) * 9) * u * smooth(0.25, 0.27, x / w));
  g.lineTo(w * 0.408, sea * h + 2); g.fill();
  g.fillRect(w * 0.398, sea * h - 34 * u, 3.5 * u, 30 * u);
  glow(s, w * 0.399, sea * h - 36 * u, 26 * u, '#ff5a4a', 0.95, 'lighter');
  mist(s, '#ffc9a4', 0.61, 0.016, 0.45, 9);
  reflect(s, sea * h, { tint: '#1c2c4c', tintAlpha: 0.3, ripple: 0.85, seed: 6, stretch: 1.12 });
  glints(s, sea, '#ffd2a0', 0.5, sx / h, 0.3, 7);
  glints(s, sea, '#c8c4d8', 0.2, a * 0.5, 1, 12);

  // Moored boats, back to front, each with its own broken reflection.
  const fleet: readonly (readonly [number, number, number, string, string, 1 | -1])[] = [
    [0.335, 0.655, 0.05, '#54607c', '#c8a4a0', 1], [0.565, 0.665, 0.056, '#6a5a70', '#d8aca0', -1],
    [0.245, 0.715, 0.088, '#2f5068', '#e6c4ae', -1], [0.425, 0.765, 0.118, '#7c3638', '#f0d0b4', 1],
  ];
  for (const [fx, fy, k, hull, trim, face] of fleet) {
    const x = fx * w, y = fy * h, K = k * h, air = clamp((0.72 - fy) * 5);
    const col = mix(hull, '#b08a94', air), lite = mix(trim, '#ffd8b8', air);
    g.save();
    for (let d = 0; d < K * 2.6; d += 2 * u) {
      // Slices of the mirrored boat slide apart with distance from the hull.
      g.save();
      const sway = (noise(d / (7 * u), fx * 90) + 0.5 * noise(d / (3 * u), fx * 50)) * (1.5 + d * 0.05);
      g.beginPath(); g.rect(x - K * 2.4, y + d, K * 4.8, 2 * u + 0.5); g.clip();
      g.globalAlpha = 0.62 * (1 - d / (K * 2.6)) ** 0.7;
      boat(g, x + sway, y + 1, K, col, lite, face, -1);
      g.restore();
    }
    g.restore();
    boat(g, x, y, K, col, lite, face, 1);
    g.fillStyle = fade('#ffe2c0', 0.5);
    g.fillRect(x - K * 1.25, y - 0.5 * u, K * 2.5, 1.6 * u);
  }
  glow(s, w * 0.425 + h * 0.118 * 0.34, h * 0.765 - h * 0.118 * 0.66, h * 0.07, '#ffc46e', 0.75);
  shade(s, (x, y, out) => {
    const k = Math.exp(-(((y - 0.68) / 0.05) ** 2)), n = fbm(x * 2, y * 26, 4);
    out[0] = 255; out[1] = 214; out[2] = 188; out[3] = clamp(k * (0.16 + n * 0.5));
  }, { y0: 0.58, y1: 0.82, rows: 220 });

  // Jetty in the corner and gulls.
  jetty(s);
  for (let i = 0; i < 9; i++) {
    const x = w * lerp(0.2, 0.44, rand()), y = h * lerp(0.2, 0.42, rand()), k = h * lerp(0.005, 0.011, rand()), flap = lerp(-0.1, 0.6, rand());
    g.strokeStyle = fade('#3b3f5a', 0.85);
    g.lineWidth = k * 0.2;
    g.beginPath(); g.moveTo(x - k, y - k * flap); g.quadraticCurveTo(x - k * 0.4, y - k * 0.5, x, y); g.quadraticCurveTo(x + k * 0.4, y - k * 0.5, x + k, y - k * flap); g.stroke();
  }
  bloom(s, 0.34, 0.025);
  finish(s, { shadows: '#16264e', lights: '#ffcca8', grade: 0.28, vignette: 0.5 });
}

function beam(s: Stage, x: number, y: number, dir: 1 | -1, alpha: number): void {
  const g = s.g, L = s.h * 1.1, lg = g.createLinearGradient(x, 0, x + dir * L, 0);
  lg.addColorStop(0, fade('#fff0c4', alpha)); lg.addColorStop(0.35, fade('#ffe2b4', alpha * 0.34)); lg.addColorStop(1, fade('#ffe2b4', 0));
  g.save();
  g.globalCompositeOperation = 'screen';
  g.fillStyle = lg;
  g.filter = `blur(${5 * s.u}px)`;
  g.beginPath(); g.moveTo(x, y - 2 * s.u); g.lineTo(x + dir * L, y - L * 0.1); g.lineTo(x + dir * L, y + L * 0.015); g.lineTo(x, y + 2 * s.u); g.fill();
  g.restore();
}

function lighthouse(g: Ctx, x: number, y: number, k: number): void {
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  const wall = g.createLinearGradient(-0.1, 0, 0.1, 0);
  wall.addColorStop(0, '#4c5470'); wall.addColorStop(0.55, '#a894a2'); wall.addColorStop(1, '#ffd8b4');
  const red = g.createLinearGradient(-0.1, 0, 0.1, 0);
  red.addColorStop(0, '#42283c'); red.addColorStop(0.55, '#8c444c'); red.addColorStop(1, '#e88464');
  const half = (t: number): number => lerp(0.098, 0.058, t ** 0.8);
  for (let i = 0; i < 5; i++) {
    const t0 = i / 5, t1 = (i + 1) / 5;
    g.fillStyle = i % 2 ? red : wall;
    g.beginPath(); g.moveTo(-half(t0), -t0 * 0.82); g.lineTo(half(t0), -t0 * 0.82); g.lineTo(half(t1), -t1 * 0.82 - 0.003); g.lineTo(-half(t1), -t1 * 0.82 - 0.003); g.fill();
  }
  g.fillStyle = '#2e3048';
  g.fillRect(-0.088, -0.842, 0.176, 0.022);
  for (let i = 0; i < 7; i++) g.fillRect(-0.085 + i * 0.028, -0.878, 0.004, 0.04);
  g.fillRect(-0.086, -0.88, 0.172, 0.006);
  g.fillStyle = '#fff2c4';
  g.fillRect(-0.038, -0.965, 0.076, 0.122);
  g.fillStyle = '#2e3048';
  for (const q of [-0.04, -0.014, 0.01, 0.034]) g.fillRect(q, -0.965, 0.006, 0.122);
  g.beginPath(); g.moveTo(-0.052, -0.962); g.quadraticCurveTo(-0.03, -1.02, 0, -1.03); g.quadraticCurveTo(0.03, -1.02, 0.052, -0.962); g.fill();
  g.fillRect(-0.003, -1.08, 0.006, 0.06);
  for (const q of [0.2, 0.44, 0.64]) { g.fillStyle = '#39344c'; g.fillRect(-0.012, -q - 0.04, 0.022, 0.04); }
  g.restore();
}

function cottage(s: Stage, x: number, y: number, k: number): void {
  const g = s.g;
  g.fillStyle = '#5c5468'; g.fillRect(x - k, y - k * 0.85, k * 2, k);
  g.fillStyle = '#ecb096'; g.fillRect(x + k * 0.86, y - k * 0.85, k * 0.14, k);
  g.fillStyle = '#353650'; g.beginPath(); g.moveTo(x - k * 1.15, y - k * 0.8); g.lineTo(x - k * 0.7, y - k * 1.5); g.lineTo(x + k * 0.7, y - k * 1.5); g.lineTo(x + k * 1.15, y - k * 0.8); g.fill();
  g.fillStyle = '#ffd58c'; g.fillRect(x - k * 0.55, y - k * 0.6, k * 0.32, k * 0.32); g.fillRect(x + k * 0.2, y - k * 0.6, k * 0.32, k * 0.32);
  glow(s, x, y - k * 0.45, k * 2.2, '#ffb864', 0.5);
}

/** Small trawler, `k` half its length, floating at x,y. `m` = -1 draws it upside down. */
function boat(g: Ctx, x: number, y: number, k: number, hull: string, trim: string, face: 1 | -1, m: 1 | -1): void {
  g.save();
  g.translate(x, y);
  g.scale(k * face, k * m);
  const rope = '#3a3448', paint = g.createLinearGradient(0, -0.45, 0, 0.02);
  paint.addColorStop(0, mix(hull, '#ffc8a0', 0.3)); paint.addColorStop(0.45, hull); paint.addColorStop(1, mix(hull, '#0e1628', 0.55));
  g.strokeStyle = rope;
  g.lineWidth = 0.022;
  g.beginPath();
  g.moveTo(-0.42, -0.3); g.lineTo(-0.42, -1.75); g.moveTo(0.1, -0.8); g.lineTo(0.1, -1.5); g.moveTo(-0.42, -0.62); g.lineTo(-1.15, -1.32);
  g.stroke();
  g.lineWidth = 0.009;
  g.beginPath(); g.moveTo(-0.42, -1.72); g.lineTo(1.12, -0.5); g.moveTo(-0.42, -1.72); g.lineTo(-1.1, -0.34); g.moveTo(-0.42, -1.5); g.lineTo(0.1, -1.48); g.moveTo(-0.42, -1.7); g.lineTo(-1.15, -1.32); g.moveTo(-1.15, -1.32); g.lineTo(-1.02, -0.36); g.stroke();
  // Nets and floats on the after deck.
  g.fillStyle = mix('#4a5a58', hull, 0.3);
  g.beginPath(); g.moveTo(-0.98, -0.3); g.quadraticCurveTo(-0.82, -0.56, -0.62, -0.46); g.quadraticCurveTo(-0.5, -0.42, -0.48, -0.3); g.fill();
  g.fillStyle = '#e8843e';
  for (const q of [-0.9, -0.76, -0.6]) { g.beginPath(); g.arc(q, -0.38, 0.042, 0, 7); g.fill(); }
  const cabin = g.createLinearGradient(-0.25, 0, 0.5, 0);
  cabin.addColorStop(0, mix(trim, '#3a3c58', 0.5)); cabin.addColorStop(1, trim);
  g.fillStyle = cabin;
  g.beginPath(); g.moveTo(-0.25, -0.28); g.lineTo(-0.25, -0.82); g.lineTo(0.42, -0.82); g.lineTo(0.54, -0.3); g.fill();
  g.fillStyle = mix(hull, '#201c30', 0.3);
  g.fillRect(-0.31, -0.89, 0.82, 0.075);
  g.fillStyle = '#ffcf82';
  g.beginPath(); g.moveTo(0.22, -0.74); g.lineTo(0.38, -0.74); g.lineTo(0.43, -0.54); g.lineTo(0.22, -0.54); g.fill();
  g.fillStyle = '#433c56';
  g.fillRect(-0.16, -0.74, 0.14, 0.2); g.fillRect(0.03, -0.74, 0.14, 0.2);
  g.fillStyle = paint;
  g.beginPath(); g.moveTo(-1.12, -0.33); g.quadraticCurveTo(0.2, -0.24, 0.72, -0.37); g.quadraticCurveTo(1.02, -0.44, 1.24, -0.55); g.quadraticCurveTo(1.14, -0.2, 0.92, 0.03); g.lineTo(-0.98, 0.03); g.quadraticCurveTo(-1.11, -0.12, -1.12, -0.33); g.fill();
  g.strokeStyle = trim;
  g.lineWidth = 0.032;
  g.beginPath(); g.moveTo(-1.11, -0.31); g.quadraticCurveTo(0.2, -0.22, 0.72, -0.35); g.quadraticCurveTo(1.02, -0.42, 1.22, -0.53); g.stroke();
  g.fillStyle = '#241f34';
  for (const q of [-0.7, -0.1, 0.5]) { g.beginPath(); g.ellipse(q, -0.13, 0.05, 0.075, 0, 0, 7); g.fill(); }
  g.restore();
}

/** Weathered planks running in from the lower left. */
function jetty(s: Stage): void {
  const { g, w, h, u } = s, tip = [w * 0.235, h * 0.885] as const;
  g.fillStyle = '#141a2c';
  for (const t of [0.12, 0.42, 0.68, 0.94]) { const x = tip[0] * t, y = lerp(0.965, 0.885, t) * h; g.fillRect(x, y - h * 0.045, h * lerp(0.016, 0.011, t), h * 0.14); }
  const deck = g.createLinearGradient(0, 0, tip[0], 0);
  deck.addColorStop(0, '#2a2c40'); deck.addColorStop(1, '#a87c74');
  g.fillStyle = deck;
  g.beginPath(); g.moveTo(0, h * 0.94); g.lineTo(tip[0] - h * 0.04, h * 0.868); g.lineTo(tip[0], tip[1]); g.lineTo(0, h * 1.02); g.fill();
  g.fillStyle = '#141a2c';
  g.beginPath(); g.moveTo(0, h * 1.02); g.lineTo(tip[0], tip[1]); g.lineTo(tip[0], tip[1] + 11 * u); g.lineTo(0, h * 1.05); g.fill();
  g.strokeStyle = 'rgba(16,20,36,.6)';
  for (let i = 0; i < 24; i++) { const t = (i / 24) ** 0.85; g.lineWidth = lerp(3, 1, t) * u; g.beginPath(); g.moveTo((tip[0] - h * 0.04) * t, h * lerp(0.94, 0.868, t)); g.lineTo(tip[0] * t, h * lerp(1.02, 0.885, t)); g.stroke(); }
  g.fillStyle = '#ffce9a';
  g.fillRect(tip[0] * 0.94 - 1 * u, h * 0.845, h * 0.012, 2 * u);
}
