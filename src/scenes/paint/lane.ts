import { clamp, fbm, lerp, mulberry, noise, smooth } from '../noise';
import { bloom, fade, fillBelow, fillGradient, finish, glow, mist, mix, ridge, shade, type Stage } from '../kit';
import { wisps } from '../clouds';
import { leafSprites, Pen, pineRow, tree } from '../trees';

export function cherryLane(s: Stage): void {
  const { g, w, h, u, a, rand } = s;
  const vx = w * 0.4, vy = h * 0.58, f = h * 0.95, EYE = 1.6, sx = vx - h * 0.1, sy = h * 0.43;
  fillGradient(s, [[0, '#7f93bd'], [0.3, '#b9b4cc'], [0.46, '#f0cdbe'], [0.58, '#ffe3b8'], [1, '#7c7a5c']]);
  wisps(s, { y0: 0, y1: 0.5, lit: '#fff0e0', dark: '#a8a0c0', alpha: 0.7, seed: 4, stretch: 3, scale: 3, cut: 0 });
  glow(s, sx, sy, h * 0.75, '#ffdf9e', 0.85);
  g.fillStyle = '#fffbe6';
  g.beginPath(); g.arc(sx, sy, h * 0.034, 0, 7); g.fill();
  fillBelow(s, ridge(s, 0.53, 0.06, 1.5, 9, 5), '#b9a4b8', '#f2cdb8', 0.48, 0.6);
  fillBelow(s, ridge(s, 0.565, 0.03, 2.2, 14, 5), '#98899c', '#e0b8a4', 0.54, 0.6);
  mist(s, '#ffe2c0', 0.57, 0.05, 0.7, 3);

  // Verge, lane and the petals that gather along its edges.
  shade(s, (x, y, out) => {
    const z = (EYE * f) / Math.max(1.5 * u, y * h - vy), X = ((x * h - vx) / f) * z + 0.5 * Math.sin(z * 0.16) - 0.06;
    const near = clamp(7 / z), n = fbm(X * 1.5, z * 0.8, 4), fine = fbm(X * 9, z * 5, 3) * near;
    const dapple = smooth(-0.06, 0.2, fbm(X * 0.8 + 3, z * 0.42, 4)), far = 1 - Math.exp(-z / 26);
    const lane = smooth(1.75, 1.5, Math.abs(X) + n * 0.25), drift = smooth(0.05, 0.42, fbm(X * 2.4 + 9, z * 1.5, 4) + fine * 0.6 + 0.3 * Math.exp(-((Math.abs(X) - 1.75) ** 2) * 2.2));
    const sun = lerp(0.42, 1.04, dapple) * (0.94 + n * 0.3 + fine * 0.5);
    const r = lerp(lerp(74, 222, lane), 250, drift * 0.72), gr = lerp(lerp(100, 184, lane), 186, drift * 0.72), b = lerp(lerp(56, 164, lane), 204, drift * 0.72);
    out[0] = lerp(r * sun, 255, far * 0.72); out[1] = lerp(gr * lerp(sun, 1, 0.06), 222, far * 0.72); out[2] = lerp(b * lerp(sun, 1, 0.18), 186, far * 0.72);
  }, { y0: 0.58, rows: 540 });

  const X = (x: number, z: number): number => vx + (x / z) * f, Y = (y: number, z: number): number => vy + ((EYE - y) / z) * f;
  const blossom = leafSprites(['#8a4f74', '#bb6f92', '#e596ad', '#f8bcc8', '#ffe2e0'], Math.max(16, Math.round(88 * u)), 4.4 * u, 84, rand);
  const order = [[40, 1], [37, -1], [30, 1], [27, -1], [22, 1], [19.5, -1], [16, 1], [14, -1], [11.6, 1], [10, -1], [7.6, 1], [6.6, -1], [4.5, -1]] as const;
  for (const [i, [z, side]] of order.entries()) {
    const k = f / z, air = 1 - Math.exp(-z / 24), x = X(side * lerp(3, 3.8, rand()), z), base = Y(-0.05, z), tips: number[] = [];
    // Low stone wall behind the trunks.
    const z2 = order.slice(i + 1).find((o) => o[1] === side)?.[0] ?? 1.6, air2 = 1 - Math.exp(-z2 / 24), wallA = X(side * 4.7, z), wallB = X(side * 4.7, z2), stone = g.createLinearGradient(wallA, 0, wallB, 0), rock = side < 0 ? '#54465a' : '#876d72';
    stone.addColorStop(0, mix(rock, '#f2cfb4', air)); stone.addColorStop(1, mix(rock, '#f2cfb4', air2));
    g.fillStyle = stone;
    g.beginPath(); g.moveTo(wallA, Y(0, z)); g.lineTo(wallB, Y(0, z2)); g.lineTo(wallB, Y(0.75, z2)); g.lineTo(wallA, Y(0.75, z)); g.fill();
    g.strokeStyle = mix('#ffdcae', '#ffe6c4', air);
    g.lineWidth = Math.max(0.6, 0.06 * k);
    g.beginPath(); g.moveTo(wallB, Y(0.76, z2)); g.lineTo(wallA, Y(0.76, z)); g.stroke();
    g.fillStyle = 'rgba(66,48,84,.3)';
    g.beginPath(); g.ellipse(x, base + 0.02 * k, 1.1 * k, 0.1 * k, 0, 0, 7); g.fill();

    g.fillStyle = mix('#2e2030', '#dbb0a6', air * 0.95);
    const pen = new Pen(g), own = mulberry(Math.round(z * 10));
    tree(pen, x, base, { height: 5.4 * k, width: 0.42 * k, depth: z > 15 ? 3 : 4, spread: 1.0, gnarl: 0.5, rise: 0.24, lean: -side * 0.16 }, own, tips);
    pen.flush();
    const size = Math.max(9 * u, 0.98 * k), reps = z > 15 ? 4 : 2;
    let lo = Infinity, hi = -Infinity;
    for (let i = 1; i < tips.length; i += 2) { lo = Math.min(lo, tips[i]!); hi = Math.max(hi, tips[i]!); }
    for (let i = 0; i < tips.length; i += 2) for (let r = 0; r < reps; r++) {
      const px = tips[i]! + (rand() - 0.5) * size * 0.9, py = tips[i + 1]! + (rand() - 0.5) * size * 0.8;
      if (py > Y(0.75, z)) continue;
      const up = 1 - (py - lo) / (hi - lo + 1), lit = Math.exp(-Math.hypot(px - sx, py - sy) / (h * 0.5));
      const tone = clamp(up * 1.5 + lit * 2 + air * 1.4 + rand() * 1.5 - 0.45, 0, 4) | 0, q = size * lerp(0.55, 1.15, rand());
      g.globalAlpha = lerp(0.95, 0.7, air);
      g.drawImage(blossom[tone]!, px - q / 2, py - q / 2, q, q);
    }
    g.globalAlpha = 1;
    if (z > 8 && side < 0) { mist(s, '#ffe0c2', (base / h) - 0.02, 0.05, 0.13, z | 0); glow(s, sx, sy, h * 0.55, '#ffd9a0', 0.09); }
  }
  // Petals on the ground and in the air.
  for (let i = 0; i < 1100 * a; i++) {
    const z = 2.5 + rand() ** 2 * 12, px = X((rand() - 0.5) * 9, z), py = Y(0, z), q = (0.026 * f) / z;
    g.fillStyle = mix('#e58fac', '#fff0f0', rand());
    g.beginPath(); g.ellipse(px, py, q, q * 0.4, rand() * 3, 0, 7); g.fill();
  }
  for (let i = 0; i < 46 * a; i++) {
    const q = lerp(2, 7, rand() ** 3) * u;
    g.fillStyle = fade('#ffe4e8', lerp(0.5, 0.95, rand()));
    g.beginPath(); g.ellipse(rand() * w, h * lerp(0.2, 0.95, rand()), q, q * 0.5, rand() * 3, 0, 7); g.fill();
  }
  shade(s, (x, y, out) => {
    const ang = Math.atan2(x - sx / h, y - sy / h + 0.3), d = Math.hypot(x - sx / h, y - sy / h);
    out[0] = 255; out[1] = 226; out[2] = 176;
    out[3] = smooth(0.05, 0.5, fbm(ang * 9, 2, 3) + 0.14) * 0.3 * smooth(1.1, 0.1, d) * smooth(0.2, 0.5, y);
  }, { rows: 180, mode: 'screen' });
  bloom(s, 0.28, 0.03);
  finish(s, { shadows: '#4a2a5e', lights: '#ffe0b8', grade: 0.34, vignette: 0.5 });
}

export function lavenderField(s: Stage): void {
  const { g, w, h, u, rand } = s;
  const hz = 0.52, vx = w * 0.34, vy = h * hz, f = h * 0.9, EYE = 2.1, sx = w * 0.2, sy = h * 0.4;
  fillGradient(s, [[0, '#4d5f9a'], [0.22, '#8f86b4'], [0.38, '#e0a5a6'], [0.48, '#ffcf98'], [0.54, '#ffe2a8'], [1, '#4b376c']]);
  wisps(s, { y0: 0, y1: 0.42, lit: '#ffd8bc', dark: '#7d78ae', alpha: 0.75, seed: 12, stretch: 4, scale: 3.4, cut: 0.02 });
  glow(s, sx, sy, h * 0.75, '#ffc27c', 0.75);
  wisps(s, { y0: 0.24, y1: 0.5, lit: '#ffdcb4', dark: '#b48aa6', alpha: 0.8, seed: 47, stretch: 7, scale: 6, cut: 0.04 });
  mist(s, '#ffd2a4', 0.49, 0.04, 0.7, 8);
  g.fillStyle = '#fff6da';
  g.beginPath(); g.arc(sx, sy, h * 0.036, 0, 7); g.fill();
  glow(s, sx, sy, h * 0.2, '#fff0c0', 0.8);
  fillBelow(s, ridge(s, 0.475, 0.06, 1.3, 5, 5), '#9a86ae', '#e8b8a6', 0.43, 0.53);
  const wood = ridge(s, 0.507, 0.02, 1.9, 11, 5);
  pineRow(s, wood, 4 * u, 13 * u, 3.4 * u, '#6c5d84', (x) => clamp(0.5 + noise(x / h * 5, 3)));
  fillBelow(s, wood, '#6c5d84', '#b88c98', 0.49, 0.53);
  mist(s, '#ffc99c', 0.52, 0.018, 0.55, 17);

  // Rows are rounded hedges in perspective: lit on the sunward shoulder, dark in the furrow between.
  const ROW = 1.5;
  shade(s, (x, y, out) => {
    const z = (EYE * f) / Math.max(1.5 * u, y * h - vy), X = ((x * h - vx) / f) * z, near = clamp(11 / z), far = 1 - Math.exp(-z / 48);
    const wob = fbm(X * 0.7, z * 0.5, 2) * 0.12, q = (X + wob) / ROW, t = q - Math.floor(q), id = Math.floor(q);
    const crown = Math.sin(t * Math.PI) ** 0.65, tuft = fbm(X * 7 + id * 3, z * 3.4, 4) * near, spike = noise(X * 26, z * 7 + crown * 3) * clamp(5 / z);
    const face = clamp(0.42 + (0.5 - t) * 0.9 * Math.tanh((X - ((sx - vx) / f) * z) * 0.35) + tuft * 0.8 + spike * 0.34), body = smooth(0.36, 0.62, crown + tuft * 0.35);
    const hue = 0.5 + 0.5 * noise(id * 7.3, z * 0.06), warm = Math.exp(-(((x - sx / h) / 0.9) ** 2));
    const r = lerp(lerp(46, 186 + warm * 44, face) + hue * 12, 0, 0), gr = lerp(28, 124 + warm * 26, face), b = lerp(92, 222 - warm * 26, face);
    out[0] = lerp(lerp(42 + warm * 30, r, body), 250, far * 0.7); out[1] = lerp(lerp(34 + warm * 8, gr, body), 186, far * 0.7); out[2] = lerp(lerp(52, b, body), 176, far * 0.7);
  }, { y0: hz, rows: 1000 });
  // Flower spikes stand up along the nearest crowns.
  const Xp = (x: number, z: number): number => vx + (x / z) * f, Yp = (y: number, z: number): number => vy + ((EYE - y) / z) * f;
  for (let z = 15; z > 2.1; z *= 0.955) for (let i = -14; i <= 22; i++) {
    const c = (i + 0.5) * ROW, px = Xp(c, z);
    if (px < -60 * u || px > w + 60 * u) continue;
    const k = f / z, n = z < 6 ? 22 : 7;
    for (let j = 0; j < n; j++) {
      const ox = (rand() - 0.5) * 1.15, x = Xp(c + ox, z), y0 = Yp(0.02, z), top = y0 - k * (0.3 + 0.16 * Math.cos(ox * 2.6)) * lerp(0.6, 1.15, rand()), lit = clamp(0.5 - ox * 0.55 * Math.tanh((c - ((sx - vx) / f) * z) * 0.35) + (rand() - 0.5) * 0.5);
      g.strokeStyle = mix('#3b2a5e', '#c79be6', lit);
      g.lineWidth = Math.max(0.6 * u, 0.009 * k);
      const lean = (rand() - 0.4) * 0.1 * k;
      g.beginPath(); g.moveTo(x, y0); g.lineTo(x + lean, top); g.stroke();
      if (z > 8) continue;
      g.fillStyle = mix('#5b3f94', '#efc3f0', lit);
      // Whorls of florets, thinning to the tip.
      g.beginPath();
      for (let v = 0; v < 5; v++) { const q = (0.0155 - v * 0.0019) * k, cy = top + (0.05 - v * 0.026) * k; g.moveTo(x + lean + q, cy); g.ellipse(x + lean * (1 + v * 0.12), cy, q, 0.0125 * k, 0, 0, 7); }
      g.fill();
    }
  }
  farmhouse(s, w * 0.475, h * 0.524, h * 0.03);
  mist(s, '#ffc9a0', 0.545, 0.022, 0.4, 21);
  glow(s, sx, sy + h * 0.08, h * 0.8, '#ffb877', 0.25);
  bloom(s, 0.26, 0.03);
  finish(s, { shadows: '#2c1c66', lights: '#ffd6a8', grade: 0.34, vignette: 0.5 });
}

/** Stone farmhouse with cypresses and a round oak. */
function farmhouse(s: Stage, x: number, y: number, k: number): void {
  const { g, rand } = s;
  const cypress = (cx: number, H: number): void => {
    const lg = g.createLinearGradient(cx - H * 0.1, 0, cx + H * 0.1, 0);
    lg.addColorStop(0, '#8a6a62'); lg.addColorStop(0.4, '#413c58'); lg.addColorStop(1, '#2c2848');
    g.fillStyle = lg;
    g.beginPath(); g.moveTo(cx, y - H); g.bezierCurveTo(cx + H * 0.12, y - H * 0.5, cx + H * 0.1, y - H * 0.1, cx + H * 0.03, y + k * 0.1); g.lineTo(cx - H * 0.03, y + k * 0.1); g.bezierCurveTo(cx - H * 0.1, y - H * 0.1, cx - H * 0.12, y - H * 0.5, cx, y - H); g.fill();
  };
  cypress(x + k * 2.5, k * 3.1); cypress(x + k * 3.1, k * 2.5); cypress(x - k * 2.4, k * 2.7);
  const block = (bx: number, bw: number, bh: number): void => {
    const lg = g.createLinearGradient(bx, 0, bx + bw, 0);
    lg.addColorStop(0, '#ffd9a4'); lg.addColorStop(0.35, '#c99a8c'); lg.addColorStop(1, '#86698a');
    g.fillStyle = lg;
    g.fillRect(bx, y - bh, bw, bh + k * 0.15);
    g.fillStyle = '#8c4f4c';
    g.beginPath(); g.moveTo(bx - k * 0.12, y - bh + k * 0.05); g.lineTo(bx + k * 0.35, y - bh - k * 0.6); g.lineTo(bx + bw - k * 0.35, y - bh - k * 0.6); g.lineTo(bx + bw + k * 0.12, y - bh + k * 0.05); g.fill();
    g.fillStyle = 'rgba(255,196,130,.55)';
    g.beginPath(); g.moveTo(bx - k * 0.12, y - bh + k * 0.05); g.lineTo(bx + k * 0.35, y - bh - k * 0.6); g.lineTo(bx + k * 0.55, y - bh - k * 0.6); g.lineTo(bx + k * 0.15, y - bh + k * 0.05); g.fill();
  };
  block(x - k * 0.2, k * 2.1, k * 0.95);
  block(x - k * 1.5, k * 1.7, k * 1.35);
  g.fillStyle = '#4b3556';
  for (const [dx, dy, ww, hh] of [[-1.15, 1.05, 0.2, 0.3], [-0.55, 1.05, 0.2, 0.3], [-0.85, 0.5, 0.26, 0.55], [0.55, 0.62, 0.2, 0.28], [1.25, 0.62, 0.2, 0.28]] as const) g.fillRect(x + dx * k, y - dy * k, ww * k, hh * k);
  g.fillStyle = '#7d4848';
  g.fillRect(x - k * 0.45, y - k * 2.25, k * 0.25, k * 0.5);
  for (let i = 0; i < 90; i++) {
    const ang = rand() * 7, r = Math.sqrt(rand()), px = x - k * 3.6 + Math.cos(ang) * r * k * 0.95, py = y - k * 1.15 + Math.sin(ang) * r * k * 0.72;
    g.fillStyle = mix('#3a3452', '#d8a080', clamp(0.5 - Math.cos(ang) * r * 0.5 - Math.sin(ang) * r * 0.25 + (rand() - 0.5) * 0.3) * 0.85);
    g.beginPath(); g.arc(px, py, k * 0.17, 0, 7); g.fill();
  }
  g.fillStyle = '#3a3050';
  g.fillRect(x - k * 3.67, y - k * 0.6, k * 0.14, k * 0.7);
}
