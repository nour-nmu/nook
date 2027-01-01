import { clamp, fbm, lerp, noise, smooth } from '../noise';
import { bloom, fade, finish, glow, layerOf, mist, mix, ramp, ridge, fillBelow, shade, type Ctx, type Stage } from '../kit';
import { Pen, tree } from '../trees';

export function deepReef(s: Stage): void {
  const { g, w, h, u, a, rand } = s;
  const lx = a * 0.34;
  const water = ramp([[0, '#021425'], [0.3, '#05345a'], [0.55, '#0d6a92'], [0.78, '#3cb3c4'], [0.93, '#a9ecdf'], [1, '#f2fff0']]);
  shade(s, (x, y, out) => {
    const d = Math.hypot((x - lx) * 0.62, y + 0.06), n = fbm(x * 1.8, y * 1.8 + 3, 4);
    water(clamp(1.0 * Math.exp(-d * 1.75) + 0.1 * (1 - y) + n * 0.07), out);
  }, { rows: 220 });
  // The underside of the surface, a net of light seen at a grazing angle.
  shade(s, (x, y, out) => {
    const z = 0.12 / (y + 0.03), X = (x - lx) * z, w1 = fbm(X * 1.5, z * 2, 2) * 0.8;
    const net = (1 - Math.abs(noise(X * 2.6 + w1, z * 4.4))) ** 6 + 0.6 * (1 - Math.abs(noise(X * 5 - w1, z * 8 + 4))) ** 7;
    out[0] = 214; out[1] = 255; out[2] = 244;
    out[3] = clamp(net * 0.75) * smooth(0.17, 0, y) * Math.exp(-(((x - lx) / 0.85) ** 2));
  }, { y1: 0.18, rows: 720, mode: 'screen' });
  const rays = (alpha: number, seed: number): void => shade(s, (x, y, out) => {
    const dx = x - lx, dy = y + 0.42, ang = Math.atan2(dx, dy), d = Math.hypot(dx, dy);
    const ray = smooth(0.0, 0.5, fbm(ang * 11 + seed, d * 0.5, 3) + 0.1) * (0.75 + 0.5 * fbm(x * 2, y * 2 + seed, 2));
    out[0] = 150; out[1] = 238; out[2] = 240;
    out[3] = clamp(ray * alpha * Math.exp(-((ang / 0.52) ** 2)) * smooth(1.45, 0.35, d));
  }, { rows: 240, mode: 'screen' });
  rays(0.5, 3);

  // The whale hangs in the haze, softened by distance and lit from above.
  const body = layerOf(s);
  whale(body.g, w * 0.43, h * 0.4, h * 0.56);
  body.g.globalCompositeOperation = 'source-atop';
  const top = body.g.createLinearGradient(0, h * 0.29, 0, h * 0.5);
  top.addColorStop(0, 'rgba(120,220,226,.5)'); top.addColorStop(0.4, 'rgba(40,130,160,.16)'); top.addColorStop(1, 'rgba(4,40,70,.35)');
  body.g.fillStyle = top;
  body.g.fillRect(0, 0, w, h);
  g.save();
  g.globalAlpha = 0.86;
  g.filter = `blur(${1.3 * u}px)`;
  g.drawImage(body.c, 0, 0);
  g.restore();
  rays(0.3, 9);
  school(s, w * 0.2, h * 0.5, h * 0.15, 90, '#0b4a6c', 5);
  school(s, w * 0.62, h * 0.66, h * 0.09, 46, '#0c4668', 4);

  // Reef in three depths; colour comes back only close to the viewer.
  for (let i = 0; i < 3; i++) {
    const t = i / 2, rise = (x: number): number => 0.15 * smooth(0.55, 0.0, x / w) + 0.09 * smooth(0.74, 1.05, x / w);
    const rough = ridge(s, lerp(0.84, 0.97, t), 0.05 + t * 0.03, lerp(3.2, 2.1, t), i * 5 + 3, 5), line = (x: number): number => rough(x) - rise(x) * lerp(0.7, 1.3, t) * h;
    const water2 = ['#0c4c72', '#083450', '#041a2c'][i]!;
    g.fillStyle = water2;
    for (let x = rand() * 40 * u; x < w; x += lerp(26, 62, rand()) * u * (1 + t)) {
      const k = lerp(0.5, 1.15, rand()) * lerp(38, 130, t) * u * lerp(0.5, 1, smooth(0.72, 0.3, x / w)), y = line(x) + 7 * u, lit = Math.exp(-(((x / h - lx) / 0.75) ** 2));
      coral(s, x, y, k, water2, t, lit);
    }
    const rock = fillBelow(s, line, mix(water2, '#3aa0b0', 0.12), mix(water2, '#010a14', 0.55), lerp(0.66, 0.8, t), 1);
    shade(s, (x, y, out) => {
      const d = y - line(x * h) / h, k = lerp(9, 4.5, t), n = fbm(x * k, y * k * 1.5 + i * 7, 5), lift = clamp(n * 2.4 + 0.25) * smooth(0.2, 0, d) * Math.exp(-(((x - lx) / 0.8) ** 2));
      out[0] = 60; out[1] = 178; out[2] = 184; out[3] = lift * lerp(0.35, 0.3, t);
    }, { y0: 0.55, rows: 360, clip: rock });
    // Colonies down the face as well as along the rim.
    for (let row = 1; row < 4; row++) for (let x = rand() * 60 * u; x < w; x += lerp(40, 120, rand()) * u * (1 + t)) {
      const reach = noise((x / h) * 3.4, i * 3 + 1), y = line(x) + row * lerp(20, 46, t) * u + rand() * 14 * u, lit = Math.exp(-(((x / h - lx) / 0.7) ** 2));
      if (y < h * 1.06 && rand() < 0.3 + reach * 1.6) coral(s, x, y, lerp(0.45, 1, rand()) * lerp(30, 96, t) * u, water2, t, lit * (1 - row * 0.24));
    }
    if (i < 2) { mist(s, '#1f86a4', lerp(0.86, 0.95, t), 0.08, 0.42, i + 20); rays(0.16, 15 + i); }
    if (i === 1) school(s, w * 0.33, h * 0.74, h * 0.06, 26, '#ffb26b', 6);
  }
  for (let i = 0; i < 130 * a; i++) {
    const x = rand() * w, y = rand() * h, near = Math.exp(-Math.hypot(x / h - lx, y) * 1.3);
    g.fillStyle = fade('#d8fff6', rand() * (0.15 + near * 0.6));
    g.beginPath(); g.arc(x, y, lerp(0.7, 2.3, rand() ** 3) * u, 0, 7); g.fill();
  }
  bloom(s, 0.35, 0.035);
  finish(s, { shadows: '#04204a', lights: '#c8fff0', grade: 0.26, vignette: 0.6 });
}

/** Humpback, head to the left, `k` px long and centred on x,y. */
function whale(g: Ctx, x: number, y: number, k: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(0.13);
  g.scale(k, k);
  g.fillStyle = '#0a3c5c';
  // Far fin and flukes sit behind the body.
  g.beginPath(); g.moveTo(-0.2, 0.05); g.bezierCurveTo(-0.17, 0.13, -0.11, 0.2, -0.03, 0.235); g.bezierCurveTo(-0.07, 0.15, -0.1, 0.1, -0.1, 0.05); g.fill();
  g.fillStyle = '#073350';
  g.beginPath();
  g.moveTo(0.395, -0.022);
  g.bezierCurveTo(0.44, -0.05, 0.475, -0.1, 0.545, -0.125); g.bezierCurveTo(0.54, -0.085, 0.525, -0.055, 0.5, -0.03);
  g.bezierCurveTo(0.53, -0.012, 0.555, 0.02, 0.56, 0.062); g.bezierCurveTo(0.5, 0.045, 0.44, 0.02, 0.395, 0.004);
  g.fill();
  g.beginPath();
  g.moveTo(-0.5, 0.012);
  g.bezierCurveTo(-0.47, -0.045, -0.36, -0.075, -0.24, -0.088);
  g.bezierCurveTo(-0.08, -0.108, 0.06, -0.098, 0.13, -0.08);
  g.quadraticCurveTo(0.152, -0.098, 0.175, -0.1); g.quadraticCurveTo(0.172, -0.08, 0.2, -0.063);
  g.bezierCurveTo(0.28, -0.045, 0.35, -0.032, 0.42, -0.024);
  g.lineTo(0.42, 0.004);
  g.bezierCurveTo(0.3, 0.02, 0.18, 0.052, 0.04, 0.082);
  g.bezierCurveTo(-0.1, 0.108, -0.26, 0.118, -0.37, 0.088);
  g.bezierCurveTo(-0.44, 0.07, -0.49, 0.045, -0.5, 0.012);
  g.fill();
  g.save();
  g.clip();
  const belly = g.createLinearGradient(0, 0.02, 0, 0.12);
  belly.addColorStop(0, 'rgba(130,196,206,0)'); belly.addColorStop(0.5, 'rgba(130,196,206,.38)'); belly.addColorStop(1, 'rgba(90,160,180,.3)');
  g.fillStyle = belly;
  g.beginPath(); g.moveTo(-0.5, 0.02); g.bezierCurveTo(-0.34, 0.05, -0.1, 0.045, 0.08, 0.07); g.lineTo(0, 0.14); g.lineTo(-0.5, 0.14); g.fill();
  g.strokeStyle = 'rgba(3,36,60,.55)';
  g.lineWidth = 0.0032;
  g.beginPath();
  for (let i = 0; i < 7; i++) { const t = i / 6; g.moveTo(-0.475 + t * 0.04, 0.034 + t * 0.045); g.bezierCurveTo(-0.34, 0.055 + t * 0.05, -0.18, 0.052 + t * 0.055, 0.0 - t * 0.06, 0.066 + t * 0.034); }
  g.moveTo(-0.497, 0.014); g.bezierCurveTo(-0.42, 0.022, -0.36, 0.022, -0.312, 0.04);
  g.stroke();
  g.restore();
  // Near fin, long and knuckled.
  g.fillStyle = '#062c47';
  g.beginPath(); g.moveTo(-0.265, 0.052); g.bezierCurveTo(-0.245, 0.14, -0.19, 0.235, -0.085, 0.3); g.bezierCurveTo(-0.075, 0.305, -0.07, 0.298, -0.075, 0.288); g.bezierCurveTo(-0.11, 0.22, -0.14, 0.14, -0.165, 0.062); g.fill();
  g.strokeStyle = 'rgba(150,220,224,.4)';
  g.lineWidth = 0.005;
  g.beginPath(); g.moveTo(-0.262, 0.07); g.bezierCurveTo(-0.24, 0.15, -0.19, 0.23, -0.092, 0.295); g.stroke();
  g.fillStyle = '#02182a';
  g.beginPath(); g.arc(-0.298, 0.03, 0.0055, 0, 7); g.fill();
  g.restore();
}

/** A loose ball of small fish all heading the same way. */
function school(s: Stage, x: number, y: number, r: number, n: number, color: string, size: number): void {
  const { g, u, rand } = s;
  for (let i = 0; i < n; i++) {
    const ang = rand() * 7, d = Math.sqrt(rand()) * r, px = x + Math.cos(ang) * d * 1.7, py = y + Math.sin(ang) * d * 0.62 + Math.sin(px / r) * r * 0.16, k = size * u * lerp(0.7, 1.3, rand());
    g.save();
    g.translate(px, py); g.rotate(0.12 * Math.sin(px / r * 1.5) + (rand() - 0.5) * 0.24); g.scale(k, k);
    g.globalAlpha = lerp(0.55, 0.95, rand());
    g.fillStyle = color;
    g.beginPath(); g.moveTo(-1.3, 0); g.quadraticCurveTo(-0.2, -0.75, 1, 0); g.lineTo(1.7, -0.5); g.lineTo(1.5, 0); g.lineTo(1.7, 0.5); g.lineTo(1, 0); g.quadraticCurveTo(-0.2, 0.75, -1.3, 0); g.fill();
    g.restore();
  }
}

const CORALS = ['#ff7d72', '#ffb05e', '#e06aa8', '#7fd6c0', '#b487e6', '#ffd58a'] as const;

/** One colony of a random growth form. `t` is nearness, `lit` how much light falls on it. */
function coral(s: Stage, x: number, y: number, k: number, water: string, t: number, lit: number): void {
  const { g, rand } = s, hue = CORALS[Math.floor(rand() * CORALS.length)]!, kind = rand();
  const color = mix(water, hue, (0.16 + t * 0.34) * (0.35 + lit * 0.9)), light = mix(color, '#dffff2', 0.28 * lit), deep = mix(color, '#02101e', 0.45);
  const grad = g.createLinearGradient(0, y - k, 0, y);
  grad.addColorStop(0, light); grad.addColorStop(1, deep);
  g.fillStyle = grad;
  if (kind < 0.36) {
    const pen = new Pen(g);
    tree(pen, x, y, { height: k * 1.15, width: k * 0.13, depth: 3, spread: 0.72, gnarl: 0.3, rise: 0.3 }, rand);
    pen.flush();
  } else if (kind < 0.56) {
    // Sea fan: a lacy disc of ribs.
    g.strokeStyle = grad;
    g.lineWidth = Math.max(0.6, k * 0.014);
    g.beginPath();
    for (let i = 0; i < 26; i++) {
      const ang = lerp(-1.15, 1.15, i / 25), r = k * (0.82 + 0.2 * noise(i * 0.4, k)) * (1 - 0.12 * ang * ang);
      g.moveTo(x, y); g.quadraticCurveTo(x + Math.sin(ang) * r * 0.35, y - Math.cos(ang) * r * 0.65, x + Math.sin(ang) * r * 0.8, y - Math.cos(ang) * r);
    }
    for (let j = 2; j < 9; j++) { const r = (k * j) / 9; g.moveTo(x - Math.sin(1) * r * 0.75, y - Math.cos(1) * r); g.quadraticCurveTo(x, y - r * 1.18, x + Math.sin(1) * r * 0.75, y - Math.cos(1) * r); }
    g.stroke();
  } else if (kind < 0.76) {
    // Tube sponges.
    for (let i = 0; i < 5; i++) {
      const bx = x + (i - 2) * k * 0.15, H = k * lerp(0.35, 0.85, rand()), r = k * lerp(0.05, 0.085, rand()), tx = bx + (i - 2) * k * 0.05;
      g.fillStyle = grad;
      g.beginPath(); g.moveTo(bx - r * 0.7, y); g.quadraticCurveTo(tx - r * 0.9, y - H * 0.5, tx - r, y - H); g.lineTo(tx + r, y - H); g.quadraticCurveTo(tx + r * 0.9, y - H * 0.5, bx + r * 0.7, y); g.fill();
      g.fillStyle = deep;
      g.beginPath(); g.ellipse(tx, y - H, r, r * 0.36, 0, 0, 7); g.fill();
      g.strokeStyle = light; g.lineWidth = r * 0.25; g.stroke();
    }
  } else {
    // Boulder coral with a maze of grooves.
    const r = k * 0.42;
    g.beginPath(); g.ellipse(x, y, r * 1.2, r, 0, Math.PI, 0); g.fill();
    g.strokeStyle = fade(deep, 0.6);
    g.lineWidth = r * 0.05;
    g.beginPath();
    for (let i = 1; i < 6; i++) { const q = i / 6; g.ellipse(x + noise(i, k) * r * 0.1, y, r * 1.2 * q, r * q, 0, Math.PI, 0); }
    g.stroke();
  }
  if (t === 1 && lit > 0.4) glow(s, x, y - k * 0.5, k * 0.8, hue, 0.08 * lit);
}
