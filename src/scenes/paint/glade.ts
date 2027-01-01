import { clamp, fbm, lerp, mulberry, noise, smooth } from '../noise';
import { bloom, fade, fillBelow, finish, glow, layerOf, mist, mix, ridge, shade, type Stage } from '../kit';
import { grass, Pen, tree, trunk } from '../trees';

const CYAN = '#58f0e0', AMBER = '#ffb45c', VIOLET = '#b48cff';

export function mushroomGlade(s: Stage): void {
  const { g, w, h, u, a, rand } = s, gx = a * 0.36, gy = 0.5;
  shade(s, (x, y, out) => {
    const d = Math.hypot((x - gx) * 0.72, y - gy), n = fbm(x * 2.2, y * 2.2 + 7, 4), k = Math.exp(-((d / 0.36) ** 1.5)) * (1 + n * 0.5);
    out[0] = lerp(4, 70, k); out[1] = lerp(12, 150, k); out[2] = lerp(26, 178, k);
  }, { rows: 200 });
  const LAYERS = 6;
  for (let i = 0; i < LAYERS; i++) {
    const t = i / (LAYERS - 1), base = lerp(0.655, 0.8, t ** 1.4), lay = layerOf(s), pen = new Pen(lay.g), n = Math.round(lerp(21, 3, t ** 0.6) * a);
    lay.g.fillStyle = mix('#2c7086', '#020810', t ** 0.5);
    for (let k = 0; k < n; k++) {
      let x = ((k + rand()) / n) * w;
      const gap = 0.2 * h * t;
      if (Math.abs(x - gx * h) < gap) x += gap * 1.6 * (rand() < 0.5 ? -1 : 1);
      if (i > 1 && rand() < 0.4) tree(pen, x, (base + 0.02) * h, { height: h * lerp(0.7, 1.15, t), width: lerp(13, 62, t) * u, depth: i > 3 ? 4 : 3, spread: 0.95, gnarl: 0.62, rise: 0.18 }, rand);
      else trunk(pen, x, (base + 0.015) * h, -0.03 * h, lerp(9, 74, t ** 1.6) * u * lerp(0.6, 1.25, rand()), rand);
    }
    pen.flush();
    lay.g.globalCompositeOperation = 'source-atop';
    glow(lay, gx * h, gy * h, h * 0.55, '#8ff0ee', 0.4 * (1 - t), 'source-atop');
    glow(lay, gx * h, h * 0.86, h * 0.5, '#2fb7b0', 0.34 * t, 'source-atop');
    g.drawImage(lay.c, 0, 0);
    const line = ridge(s, base, 0.02, 2.6, i + 4, 5);
    fillBelow(s, line, mix('#2f7482', '#06161f', t ** 0.6), mix('#123e50', '#020910', t), base - 0.01, base + 0.12);
    grass(s, line, lerp(5, 14, t) * u, lerp(14, 58, t) * u, lerp(3, 5, t) * u, mix('#2c6c7c', '#04131b', t ** 0.55), 0.04);
    mist(s, mix('#8fe6e6', '#1f6474', t), base - 0.03, 0.07, 0.5 - t * 0.3, i * 7 + 3);
  }
  // Moonlight sifts in from above the clearing.
  shade(s, (x, y, out) => {
    const ang = Math.atan2(x - gx - 0.1, y + 0.4), d = Math.hypot(x - gx - 0.1, y + 0.4);
    out[0] = 150; out[1] = 220; out[2] = 240;
    out[3] = clamp(smooth(0.02, 0.5, fbm(ang * 15, 0.5, 3) + 0.08) * 0.36 * Math.exp(-((ang / 0.34) ** 2)) * smooth(1.3, 0.4, d));
  }, { rows: 220, mode: 'screen' });

  // Distant caps are only points of light.
  for (let i = 0; i < 46; i++) {
    const x = (gx + (rand() - 0.5) * 1.5) * h, y = lerp(0.7, 0.8, rand()) * h, k = lerp(2, 5, rand()) * u, c = [CYAN, CYAN, AMBER, VIOLET][Math.floor(rand() * 4)]!, dim = smooth(0.72, 0.55, x / w);
    if (rand() > 0.15 + dim) continue;
    glow(s, x, y, k * 7, c, 0.55);
    g.fillStyle = mix(c, '#ffffff', 0.5);
    g.beginPath(); g.ellipse(x, y, k, k * 0.7, 0, Math.PI, 0); g.fill();
  }

  mist(s, '#1c5f70', 0.87, 0.07, 0.3, 61);

  // Mossy bank rising to the left, with its colonies.
  const bank = (x: number): number => h * (0.935 - 0.15 * smooth(0.46, 0.06, x / w) - 0.045 * smooth(0.72, 1, x / w) - fbm((x / h) * 3.4, 5, 5) * 0.03);
  const clumps: readonly (readonly [number, number, string])[] = [[0.43, 0.1, CYAN], [0.075, 0.13, VIOLET], [0.285, 0.14, AMBER]];
  for (const [fx, k, c] of clumps) glow(s, fx * w, bank(fx * w) - k * h * 0.5, k * h * 2.6, c, 0.2);
  const moss = fillBelow(s, bank, '#12363a', '#02080d', 0.76, 1);
  shade(s, (x, y, out) => {
    const d = y - bank(x * h) / h, n = fbm(x * 26, y * 34, 4);
    let r = 0, gr = 0, b = 0;
    for (const [fx, k, c] of LIGHTS) { const e = Math.exp(-Math.hypot(x - fx * a, (d - 0.01) * 2) / (k * 1.05)); r += c[0] * e; gr += c[1] * e; b += c[2] * e; }
    out[0] = r; out[1] = gr; out[2] = b; out[3] = clamp((0.42 + n * 1.3) * smooth(0.26, 0, d)) * 0.75;
  }, { y0: 0.7, rows: 540, mode: 'screen', clip: moss });
  grass(s, bank, 6 * u, 30 * u, 3.4 * u, '#0c2c30', 0.05);

  const r = mulberry(77);
  const colony: [x: number, k: number, cap: number, c: string, lean: number][] = [];
  for (const [fx, k, c] of clumps) for (let i = 0; i < 9; i++) {
    const big = i === 0 ? 1 : lerp(0.22, 0.72, r());
    colony.push([fx * w + (i === 0 ? 0 : (r() - 0.5) * k * h * 2.1), k * h * big * 1.25, k * h * big * lerp(0.42, 0.56, r()), c, (r() - 0.5) * 0.3]);
  }
  for (let i = 0; i < 12; i++) { const k = lerp(0.016, 0.034, r()) * h; colony.push([w * lerp(0.02, 0.56, r()), k * 1.3, k * 0.55, r() < 0.6 ? CYAN : VIOLET, (r() - 0.5) * 0.4]); }
  colony.sort((p, q) => p[1] - q[1]);
  for (const [x, H, cap, c, lean] of colony) mushroom(s, x, bank(x) + 5 * u + H * 0.04, H, cap, c, lean);
  grass(s, (x) => bank(x) + 16 * u, 8 * u, 44 * u, 7 * u, '#05161c', 0.06);

  // Spores drift up out of the light.
  for (let i = 0; i < 150; i++) {
    const [fx, k, c] = clumps[Math.floor(rand() * 3)]!, x = fx * w + (rand() - 0.5) * k * h * 4.4, y = bank(fx * w) - rand() ** 1.4 * h * 0.42, q = lerp(0.8, 2.6, rand() ** 2) * u;
    glow(s, x, y, q * 5, c, 0.45 * rand(), 'lighter');
    g.fillStyle = fade('#ffffff', rand() * 0.8);
    g.beginPath(); g.arc(x, y, q * 0.6, 0, 7); g.fill();
  }
  // Black trunk and bracken close the left edge.
  g.fillStyle = '#01050a';
  const edge = new Pen(g);
  trunk(edge, -0.005 * w, h * 1.02, -0.05 * h, 120 * u, rand); trunk(edge, 0.975 * w, h * 1.02, -0.05 * h, 110 * u, rand);
  edge.flush();
  grass(s, (x) => h * (1.03 - 0.03 * Math.abs(x / w - 0.5)) + noise(x / h * 4, 2) * 10 * u, 20 * u, 90 * u, 7 * u, '#01060a', 0.08);
  bloom(s, 0.6, 0.025);
  finish(s, { shadows: '#06184a', lights: '#a8fff0', grade: 0.25, vignette: 0.65 });
}

const LIGHTS = [[0.43, 0.1, [60, 210, 200]], [0.075, 0.13, [140, 100, 240]], [0.285, 0.14, [240, 150, 70]]] as const;

/** One mushroom, `H` tall with a cap of half width `cap`, lit from within under the cap. */
function mushroom(s: Stage, x: number, y: number, H: number, cap: number, color: string, lean: number): void {
  const g = s.g, tx = x + H * lean, ty = y - H, sw = cap * 0.17;
  glow(s, tx, ty + cap * 0.25, cap * 3.1, color, 0.42);
  const stem = g.createLinearGradient(0, ty, 0, y);
  stem.addColorStop(0, mix(color, '#ffffff', 0.55)); stem.addColorStop(0.35, mix(color, '#10303c', 0.35)); stem.addColorStop(1, '#0a2029');
  g.fillStyle = stem;
  g.beginPath(); g.moveTo(x - sw * 1.5, y); g.quadraticCurveTo(x - sw * 0.9 + H * lean * 0.1, y - H * 0.55, tx - sw * 0.75, ty); g.lineTo(tx + sw * 0.75, ty); g.quadraticCurveTo(x + sw * 0.9 + H * lean * 0.1, y - H * 0.55, x + sw * 1.5, y); g.fill();
  g.save();
  g.translate(tx, ty);
  g.rotate(lean * 0.7);
  g.scale(cap, cap);
  // Gills.
  const under = g.createRadialGradient(0, 0.04, 0.05, 0, 0.04, 1);
  under.addColorStop(0, '#ffffff'); under.addColorStop(0.35, mix(color, '#ffffff', 0.5)); under.addColorStop(1, color);
  g.fillStyle = under;
  g.beginPath(); g.ellipse(0, 0.03, 0.98, 0.2, 0, 0, 7); g.fill();
  g.strokeStyle = fade(mix(color, '#0a2030', 0.6), 0.5);
  g.lineWidth = 0.018;
  g.beginPath();
  for (let i = 0; i <= 20; i++) { const q = lerp(-1, 1, i / 20); g.moveTo(q * 0.16, 0.05); g.lineTo(q * 0.97, 0.03 + 0.19 * Math.sqrt(1 - q * q * 0.95)); }
  g.stroke();
  // Translucent dome: brightest at the rim where the light inside shows through.
  const dome = g.createRadialGradient(0, 0.1, 0.1, 0, 0.02, 1.02);
  dome.addColorStop(0, mix(color, '#ffffff', 0.15)); dome.addColorStop(0.55, mix(color, '#0b2a3c', 0.42)); dome.addColorStop(0.9, mix(color, '#0a1c30', 0.68)); dome.addColorStop(1, mix(color, '#dffaff', 0.35));
  g.fillStyle = dome;
  g.beginPath(); g.moveTo(-1, 0.05); g.bezierCurveTo(-1.02, -0.42, -0.5, -0.82, 0.02, -0.84); g.bezierCurveTo(0.55, -0.82, 1.02, -0.4, 1, 0.05); g.quadraticCurveTo(0, -0.2, -1, 0.05); g.fill();
  g.fillStyle = fade(mix(color, '#ffffff', 0.6), 0.55);
  for (const [px, py, q] of [[-0.45, -0.38, 0.09], [0.1, -0.6, 0.11], [0.5, -0.34, 0.08], [-0.08, -0.3, 0.06], [-0.7, -0.14, 0.05], [0.76, -0.12, 0.045]] as const) { g.beginPath(); g.ellipse(px, py, q, q * 0.72, px * 0.7, 0, 7); g.fill(); }
  g.strokeStyle = fade('#e8ffff', 0.5);
  g.lineWidth = 0.03;
  g.beginPath(); g.moveTo(-0.84, -0.3); g.bezierCurveTo(-0.66, -0.62, -0.3, -0.79, 0.02, -0.8); g.stroke();
  g.restore();
}
