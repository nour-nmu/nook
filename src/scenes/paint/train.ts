import { clamp, fbm, lerp, noise, smooth } from '../noise';
import { bloom, canvas, fade, fillBelow, fillGradient, finish, glow, layerOf, mist, ridge, shade, stars, type Ctx, type Stage, type Surface } from '../kit';
import { wisps } from '../clouds';
import { pineRow } from '../trees';

export function midnightTrain(s: Stage): void {
  const { g, w, h, u } = s;
  const out = layerOf(s);
  landscape(out);
  g.drawImage(out.c, 0, 0);

  // Window opening in frame units.
  const wx = w * 0.5 - Math.min(w * 0.37, h * 0.72), ww = Math.min(w * 0.74, h * 1.44), wy = h * 0.1, wh = h * 0.62, rad = h * 0.055;
  const lampX = wx + ww * 0.835, lampY = h * 0.665;

  // Ghost of the lamp and cabin in the glass.
  g.save();
  g.beginPath(); g.roundRect(wx, wy, ww, wh, rad); g.clip();
  glow(s, lampX - h * 0.17, lampY - h * 0.05, h * 0.3, '#ff9a4a', 0.3);
  g.globalAlpha = 0.2;
  g.globalCompositeOperation = 'screen';
  lamp(g, lampX - h * 0.17, h * 0.735, h * 0.15);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  droplets(s, out.c, wx, wy, ww, wh);
  const sheen = g.createLinearGradient(wx, wy, wx + ww * 0.7, wy + wh);
  sheen.addColorStop(0.2, 'rgba(190,210,255,0)'); sheen.addColorStop(0.27, 'rgba(190,210,255,.055)'); sheen.addColorStop(0.38, 'rgba(190,210,255,.055)'); sheen.addColorStop(0.4, 'rgba(190,210,255,0)');
  g.fillStyle = sheen;
  g.fillRect(wx, wy, ww, wh);
  g.restore();

  const inner = layerOf(s), c = inner.g;
  shade(inner, (x, y, o) => {
    const d = Math.hypot(x - lampX / h, (y - lampY / h) * 1.1), k = Math.exp(-d * 2.3), grainy = fbm(x * 3, y * 90, 3) * 0.12 * smooth(0.72, 0.7, y);
    const plank = smooth(0.006, 0.0, Math.abs(((x * 5.2) % 1) - 0.5) * 0.19) * 0.4;
    const v = (0.1 + k * 0.95) * (1 + grainy - plank);
    o[0] = 14 + 176 * v; o[1] = 9 + 88 * v; o[2] = 14 + 46 * v;
  }, { rows: 400 });
  // Panelling line, rail, and rolled blind above the glass.
  c.fillStyle = 'rgba(10,5,8,.55)';
  c.fillRect(0, h * 0.045, w, 5 * u);
  frame(c, wx, wy, ww, wh, rad, u);
  const blind = c.createLinearGradient(0, wy, 0, wy + h * 0.055);
  blind.addColorStop(0, '#2a1218'); blind.addColorStop(0.35, '#7a3a34'); blind.addColorStop(1, '#241016');
  c.save();
  c.beginPath(); c.roundRect(wx, wy, ww, wh, rad); c.clip();
  c.clearRect(wx, wy, ww, wh);
  c.fillStyle = blind;
  c.fillRect(wx, wy, ww, h * 0.05);
  c.fillStyle = 'rgba(0,0,0,.3)';
  c.fillRect(wx, wy + h * 0.05, ww, 9 * u);
  const inset = c.createLinearGradient(wx, 0, wx + ww, 0);
  inset.addColorStop(0, 'rgba(4,3,10,.6)'); inset.addColorStop(0.035, 'rgba(4,3,10,0)'); inset.addColorStop(0.965, 'rgba(4,3,10,0)'); inset.addColorStop(1, 'rgba(4,3,10,.6)');
  c.fillStyle = inset;
  c.fillRect(wx, wy, ww, wh);
  c.restore();
  curtain(inner, wx - h * 0.15, wx + h * 0.075, 1, lampX, lampY);
  curtain(inner, wx + ww - h * 0.075, wx + ww + h * 0.15, -1, lampX, lampY);

  // Table under the window with a lamp, a steaming cup and an open book.
  const ty = h * 0.79;
  const top = c.createLinearGradient(0, ty, 0, ty + h * 0.12);
  top.addColorStop(0, '#6e3a22'); top.addColorStop(0.55, '#3a1c14'); top.addColorStop(1, '#170a0b');
  c.fillStyle = top;
  c.beginPath(); c.moveTo(w * 0.5 - h * 0.62, ty); c.lineTo(w * 0.5 + h * 0.62, ty); c.lineTo(w * 0.5 + h * 0.76, ty + h * 0.115); c.lineTo(w * 0.5 - h * 0.76, ty + h * 0.115); c.fill();
  c.save(); c.clip();
  shade(inner, (x, y, o) => {
    const n = fbm(x * 2.2, y * 70 + fbm(x * 3, y * 6, 2) * 5, 4);
    o[0] = 10; o[1] = 4; o[2] = 4; o[3] = clamp(0.25 + n * 0.9) * 0.6;
  }, { y0: 0.78, y1: 0.92, rows: 540 });
  glow(inner, lampX, ty + h * 0.035, h * 0.6, '#ffae5c', 0.75, 'screen', 0.3);
  c.restore();
  const lip = c.createLinearGradient(w * 0.5 - h * 0.76, 0, w * 0.5 + h * 0.76, 0);
  lip.addColorStop(0, '#2a130f'); lip.addColorStop(0.74, '#b06a38'); lip.addColorStop(1, '#4a2416');
  c.fillStyle = lip;
  c.fillRect(w * 0.5 - h * 0.76, ty + h * 0.115, h * 1.52, h * 0.018);
  const under = c.createLinearGradient(0, ty + h * 0.133, 0, h);
  under.addColorStop(0, 'rgba(4,2,6,.95)'); under.addColorStop(1, 'rgba(8,4,9,.75)');
  c.fillStyle = under;
  c.fillRect(0, ty + h * 0.133, w, h);
  book(c, w * 0.5 - h * 0.1, ty + h * 0.075, h * 0.16);
  cup(inner, w * 0.5 - h * 0.38, ty + h * 0.07, h * 0.052);
  lamp(c, lampX, ty + h * 0.045, h * 0.16);
  seat(c, -1, w, h); seat(c, 1, w, h);
  g.drawImage(inner.c, 0, 0);
  glow(s, lampX, lampY, h * 0.5, '#ffa04c', 0.42);
  glow(s, lampX, lampY + h * 0.01, h * 0.13, '#ffe2ac', 0.6);
  bloom(s, 0.45, 0.025);
  finish(s, { shadows: '#101a4c', lights: '#ffc890', grade: 0.22, vignette: 0.6 });
}

function landscape(s: Stage): void {
  const { g, w, h, u, a, rand } = s;
  fillGradient(s, [[0, '#0a1330'], [0.35, '#1b3259'], [0.55, '#3f6482'], [0.62, '#5f7f8f'], [1, '#0a1524']]);
  stars(s, 1500, 0.5, (_, y) => smooth(0.52, 0.2, y));
  const mx = w * 0.4, my = h * 0.27, mr = h * 0.042;
  wisps(s, { y0: 0.05, y1: 0.56, lit: '#9db7cc', dark: '#213a5e', alpha: 0.65, seed: 23, stretch: 4, scale: 3.6, cut: 0.02 });
  glow(s, mx, my, h * 0.45, '#cfe2ff', 0.55);
  g.fillStyle = '#f3f4ea';
  g.beginPath(); g.arc(mx, my, mr, 0, 7); g.fill();
  shade(s, (x, y, o) => {
    const dx = (x - mx / h) / (mr / h), dy = (y - my / h) / (mr / h);
    o[0] = 120; o[1] = 138; o[2] = 160; o[3] = dx * dx + dy * dy < 0.9 ? smooth(0.02, 0.3, fbm(dx * 1.1 + 4, dy * 1.1, 4)) * 0.5 : 0;
  }, { y0: 0.2, y1: 0.34, rows: 800 });
  fillBelow(s, ridge(s, 0.5, 0.12, 1.4, 11, 7, true), '#2d4c69', '#4f7285', 0.42, 0.62);
  mist(s, '#7f9fae', 0.58, 0.04, 0.5, 6);
  fillBelow(s, ridge(s, 0.57, 0.05, 1.8, 19, 5), '#1b3550', '#2c4c60', 0.54, 0.64);
  // A town across the water, already streaking with speed.
  const water = 0.625;
  const lights: [number, number, string, number][] = [];
  for (let i = 0; i < 80 * a; i++) {
    const x = rand() * w, dens = noise(x / h * 2.2, 5) + 0.35;
    if (rand() > dens) continue;
    lights.push([x, h * (water - 0.004 - rand() * 0.028), rand() < 0.75 ? '#ffc278' : '#bfe2ff', lerp(3, 11, rand()) * u]);
  }
  fillBelow(s, () => water * h, '#213f55', '#0a1826', water, 0.8);
  for (const [x, y, col, len] of lights) {
    g.fillStyle = fade(col, 0.95);
    g.fillRect(x - len, y, len * 2, 2 * u);
    glow(s, x, y, 17 * u, col, 0.6, 'lighter');
    glow(s, x, water * h + (water * h - y) + 24 * u, 44 * u, col, 0.3, 'lighter', 1);
  }
  shade(s, (x, y, o) => {
    const n = noise(x * 2, y * 190) + 0.6 * noise(x * 5, y * 420);
    o[0] = 150; o[1] = 184; o[2] = 205; o[3] = smooth(0.2, 1, n) * 0.4 * Math.exp(-(((x - mx / h) / 0.3) ** 2));
  }, { y0: water, y1: 0.75, rows: 720, mode: 'screen' });
  // Near woods and poles smeared sideways by motion.
  const near = layerOf(s), line = ridge(near, 0.715, 0.03, 2, 5, 4);
  pineRow(near, line, 40 * u, 120 * u, 22 * u, '#06101c', (x) => clamp(0.3 + noise(x / h * 1.7, 2) * 1.6));
  fillBelow(near, line, '#07131f', '#03070d', 0.68, 0.78);
  g.save();
  for (let i = 0; i < 14; i++) {
    g.globalAlpha = 1 / (i + 1);
    g.drawImage(near.c, (((i * 5) % 14) / 14 - 0.5) * 46 * u, 0);
  }
  g.restore();
  for (const px of [0.23, 0.69]) {
    const pg = g.createLinearGradient(w * px - 26 * u, 0, w * px + 26 * u, 0);
    pg.addColorStop(0, 'rgba(4,9,17,0)'); pg.addColorStop(0.4, 'rgba(4,9,17,.75)'); pg.addColorStop(0.6, 'rgba(4,9,17,.75)'); pg.addColorStop(1, 'rgba(4,9,17,0)');
    g.fillStyle = pg;
    g.fillRect(w * px - 26 * u, 0, 52 * u, h);
  }
}

/** Beads of water that show the view upside down, and the trails some leave. */
export function droplets(s: Stage, view: Surface, x: number, y: number, w: number, h: number): void {
  const { g, u, rand } = s, [tiny, tg] = canvas(96, 54);
  tg.translate(0, 54); tg.scale(1, -1);
  tg.drawImage(view, x, y, w, h, 0, 0, 96, 54);
  for (let i = 0; i < 230; i++) {
    const px = x + rand() * w, py = y + rand() * h, r = lerp(1.2, 7.5, rand() ** 4) * u;
    if (r > 4.4 * u) {
      const len = lerp(40, 190, rand()) * u, trail = g.createLinearGradient(0, py - len, 0, py);
      trail.addColorStop(0, 'rgba(200,220,255,0)'); trail.addColorStop(1, 'rgba(200,220,255,.16)');
      g.strokeStyle = trail;
      g.lineWidth = r * 0.8;
      g.beginPath(); g.moveTo(px + 24 * u * (rand() - 0.5), py - len); g.quadraticCurveTo(px + 6 * u, py - len * 0.4, px, py); g.stroke();
    }
    g.save();
    g.beginPath(); g.ellipse(px, py, r * 0.9, r, 0, 0, 7); g.clip();
    g.globalAlpha = 0.8;
    g.drawImage(tiny, px - r * 2, py - r * 1.4, r * 4, r * 2.8);
    g.restore();
    g.fillStyle = 'rgba(255,255,255,.75)';
    g.beginPath(); g.arc(px - r * 0.3, py - r * 0.4, r * 0.18, 0, 7); g.fill();
    g.strokeStyle = 'rgba(5,10,20,.45)';
    g.lineWidth = Math.max(0.5, r * 0.12);
    g.beginPath(); g.ellipse(px, py, r * 0.9, r, 0, 3.3, 6.1); g.stroke();
  }
}

function frame(c: Ctx, x: number, y: number, w: number, h: number, r: number, u: number): void {
  const ring = (grow: number, fill: string | CanvasGradient): void => {
    c.fillStyle = fill;
    c.beginPath(); c.roundRect(x - grow, y - grow, w + grow * 2, h + grow * 2, r + grow); c.fill();
  };
  ring(40 * u, 'rgba(0,0,0,.28)');
  const brass = c.createLinearGradient(x, y, x + w, y + h);
  brass.addColorStop(0, '#3a2a2c'); brass.addColorStop(0.35, '#7a5238'); brass.addColorStop(0.62, '#4a2f28'); brass.addColorStop(0.88, '#f0b06a'); brass.addColorStop(1, '#8a5a34');
  ring(27 * u, brass);
  ring(21 * u, '#2a1716');
  ring(9 * u, '#08060a');
}

/** Heavy folds gathered beside the window. `dir` faces the glass. */
function curtain(s: Stage, x0: number, x1: number, dir: 1 | -1, lampX: number, lampY: number): void {
  const { h } = s, inner = dir > 0 ? x1 : x0;
  shade(s, (x, y, o) => {
    const px = x * h, waist = Math.exp(-(((y - 0.56) / 0.17) ** 2)) * 0.075 * h, edge = inner - dir * (waist + noise(y * 3, dir) * 0.012 * h);
    const inside = dir > 0 ? px > x0 && px < edge : px < x1 && px > edge;
    if (!inside || y < 0.05 || y > 0.79) { o[3] = 0; return; }
    const t = dir > 0 ? (px - x0) / (edge - x0) : (x1 - px) / (x1 - edge);
    const fold = 0.5 + 0.5 * Math.sin(t * 26 + noise(t * 4, y * 2.5) * 2.4), k = Math.exp(-Math.hypot(x - lampX / h, y - lampY / h) * 1.9);
    const v = (0.16 + fold ** 1.6 * 0.84) * (0.2 + k * 1.15) * (0.9 + 0.12 * noise(px / 2, y * 400));
    o[0] = 16 + 172 * v; o[1] = 6 + 52 * v; o[2] = 14 + 50 * v;
    o[3] = smooth(0, 0.015, 1 - t) * smooth(0, 0.02, t);
  }, { rows: 720, y1: 0.8 });
}

function lamp(c: Ctx, x: number, y: number, k: number): void {
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  c.fillStyle = 'rgba(0,0,0,.4)';
  c.beginPath(); c.ellipse(0.05, 0.01, 0.3, 0.045, 0, 0, 7); c.fill();
  const brass = c.createLinearGradient(-0.2, 0, 0.2, 0);
  brass.addColorStop(0, '#5a3418'); brass.addColorStop(0.4, '#ffd08a'); brass.addColorStop(1, '#4a2812');
  c.fillStyle = brass;
  c.beginPath(); c.moveTo(-0.2, 0); c.quadraticCurveTo(-0.18, -0.07, -0.04, -0.1); c.lineTo(-0.025, -0.6); c.lineTo(0.025, -0.6); c.lineTo(0.04, -0.1); c.quadraticCurveTo(0.18, -0.07, 0.2, 0); c.quadraticCurveTo(0, 0.05, -0.2, 0); c.fill();
  const cloth = c.createLinearGradient(0, -1.12, 0, -0.5);
  cloth.addColorStop(0, '#d9713a'); cloth.addColorStop(0.45, '#ffc36e'); cloth.addColorStop(0.8, '#fff0c0'); cloth.addColorStop(1, '#ffb45a');
  c.fillStyle = cloth;
  c.beginPath(); c.moveTo(-0.17, -1.1); c.quadraticCurveTo(-0.22, -0.72, -0.4, -0.52); c.quadraticCurveTo(0, -0.45, 0.4, -0.52); c.quadraticCurveTo(0.22, -0.72, 0.17, -1.1); c.quadraticCurveTo(0, -1.13, -0.17, -1.1); c.fill();
  c.strokeStyle = 'rgba(150,60,24,.45)';
  c.lineWidth = 0.012;
  c.beginPath();
  for (const t of [-0.6, -0.2, 0.2, 0.6]) { c.moveTo(0.17 * t, -1.11); c.quadraticCurveTo(0.24 * t, -0.72, 0.4 * t, -0.49); }
  c.moveTo(-0.4, -0.52); c.quadraticCurveTo(0, -0.45, 0.4, -0.52);
  c.stroke();
  c.restore();
}

export function cup(s: Stage, x: number, y: number, k: number): void {
  const c = s.g;
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  c.fillStyle = 'rgba(0,0,0,.45)';
  c.beginPath(); c.ellipse(-0.25, 0.06, 1.35, 0.24, 0, 0, 7); c.fill();
  const glaze = c.createLinearGradient(-0.8, 0, 0.8, 0);
  glaze.addColorStop(0, '#1c2436'); glaze.addColorStop(0.55, '#4b6078'); glaze.addColorStop(0.88, '#e9b98a'); glaze.addColorStop(1, '#6a4a48');
  c.fillStyle = glaze;
  c.beginPath(); c.ellipse(0, 0, 1.15, 0.2, 0, 0, 7); c.fill();
  c.strokeStyle = '#33435a'; c.lineWidth = 0.15;
  c.beginPath(); c.ellipse(-0.82, -0.62, 0.26, 0.3, 0, 0, 7); c.stroke();
  c.beginPath(); c.moveTo(-0.78, -1.1); c.bezierCurveTo(-0.78, -0.3, -0.5, -0.02, 0, -0.02); c.bezierCurveTo(0.5, -0.02, 0.78, -0.3, 0.78, -1.1); c.fill();
  c.fillStyle = '#93a3b4'; c.beginPath(); c.ellipse(0, -1.1, 0.78, 0.16, 0, 0, 7); c.fill();
  c.fillStyle = '#2a140e'; c.beginPath(); c.ellipse(0, -1.08, 0.68, 0.12, 0, 0, 7); c.fill();
  c.restore();
  for (let i = 0; i < 60; i++) {
    const t = i / 60, px = x + k * (Math.sin(t * 6) * 0.3 * (0.4 + t) + noise(t * 5, 2) * 0.35), py = y - k * (1.2 + t * 3.4);
    glow(s, px, py, k * (0.3 + t * 0.55), '#ffe0c4', 0.085 * (1 - t) * smooth(0, 0.1, t));
  }
}

export function book(c: Ctx, x: number, y: number, k: number): void {
  c.save();
  c.translate(x, y);
  c.scale(k, k * 0.42);
  c.fillStyle = 'rgba(0,0,0,.45)';
  c.beginPath(); c.moveTo(-1.08, 0.1); c.lineTo(-0.86, -0.42); c.lineTo(0.86, -0.42); c.lineTo(1.05, 0.14); c.fill();
  for (const d of [-1, 1]) {
    const page = c.createLinearGradient(0, 0, d, 0);
    page.addColorStop(0, d < 0 ? '#6b4a3c' : '#a87a58'); page.addColorStop(0.25, d < 0 ? '#b89478' : '#f3d2a4'); page.addColorStop(1, d < 0 ? '#7c5f54' : '#ffdfae');
    c.fillStyle = page;
    c.beginPath(); c.moveTo(0, -0.42); c.quadraticCurveTo(d * 0.4, -0.66, d * 0.84, -0.48); c.lineTo(d * 1.02, 0.04); c.quadraticCurveTo(d * 0.5, -0.16, 0, 0.1); c.fill();
    c.strokeStyle = 'rgba(70,40,34,.5)';
    c.lineWidth = 0.025;
    c.beginPath();
    for (let i = 0; i < 6; i++) { const t = i / 6; c.moveTo(d * 0.12, -0.36 + t * 0.36); c.quadraticCurveTo(d * 0.45, -0.52 + t * 0.4, d * (0.76 + t * 0.12), -0.41 + t * 0.38); }
    c.stroke();
  }
  c.restore();
}

/** Seat backs rise in the lower corners, rimmed by the lamp. */
function seat(c: Ctx, side: 1 | -1, w: number, h: number): void {
  c.save();
  c.translate(side < 0 ? 0 : w, 0);
  c.scale(-side * h, h);
  const cloth = c.createLinearGradient(0, 0.5, 0.36, 1);
  cloth.addColorStop(0, side > 0 ? '#40202a' : '#1c1220'); cloth.addColorStop(1, '#0a0610');
  c.beginPath(); c.moveTo(-0.1, 0.575); c.bezierCurveTo(0.06, 0.55, 0.15, 0.56, 0.17, 0.64); c.bezierCurveTo(0.2, 0.76, 0.21, 0.9, 0.25, 1.02); c.lineTo(-0.1, 1.02);
  c.fillStyle = cloth;
  c.fill();
  c.strokeStyle = side > 0 ? 'rgba(255,160,90,.65)' : 'rgba(255,150,90,.28)';
  c.lineWidth = 0.004;
  c.stroke();
  c.strokeStyle = 'rgba(0,0,0,.4)';
  c.lineWidth = 0.006;
  c.beginPath(); c.moveTo(0.075, 0.575); c.bezierCurveTo(0.11, 0.7, 0.12, 0.88, 0.14, 1.02); c.moveTo(-0.05, 0.71); c.quadraticCurveTo(0.09, 0.69, 0.185, 0.72); c.stroke();
  c.restore();
}
