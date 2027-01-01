import { clamp, fbm, lerp, mulberry, noise, smooth } from '../noise';
import { bloom, fade, fillBelow, fillGradient, finish, glow, layerOf, mist, mix, ridge, shade, type Ctx, type Stage } from '../kit';
import { wisps } from '../clouds';
import { book, cup, droplets } from './train';

/** Evening rain behind a wide window, one lamp on. The wall to the right is left bare. */
export function cozyRoom(s: Stage): void {
  const { g, w, h, u } = s;
  const wx = w * 0.07, wy = h * 0.08, ww = w * 0.55, wh = h * 0.58, sill = h * 0.69, desk = h * 0.8;
  const lampX = w * 0.535, lampY = h * 0.535;
  const out = layerOf(s);
  rooftops(out, wy, wh);
  g.drawImage(out.c, 0, 0);
  g.save();
  g.beginPath(); g.rect(wx, wy, ww, wh); g.clip();
  glow(s, lampX - h * 0.1, lampY - h * 0.04, h * 0.34, '#ff9c4c', 0.34);
  droplets(s, out.c, wx, wy, ww, wh);
  g.restore();

  // Wall: plaster, warm beside the lamp and falling into blue shade.
  const room = layerOf(s), c = room.g;
  shade(room, (x, y, o) => {
    const d = Math.hypot(x - lampX / h, (y - lampY / h - 0.04) * 1.05), warm = Math.exp(-d * 1.95), cone = smooth(0.05, 0.5, y - lampY / h) * Math.exp(-((x - lampX / h) ** 2) * 6) * 0.3;
    const grit = fbm(x * 26, y * 26, 3) * 0.05 + fbm(x * 3, y * 3, 3) * 0.1, v = (warm * 1.06 + cone) * (1 + grit) + 0.07 + grit * 0.2;
    o[0] = 20 + 214 * v; o[1] = 17 + 134 * v; o[2] = 29 + 78 * v;
  }, { rows: 400 });
  c.clearRect(wx, wy, ww, wh);
  frame(c, wx, wy, ww, wh, u);
  // Sill.
  const ledge = c.createLinearGradient(wx, 0, wx + ww, 0);
  ledge.addColorStop(0, '#3a2a30'); ledge.addColorStop(0.55, '#6b4838'); ledge.addColorStop(0.88, '#e0a468'); ledge.addColorStop(1, '#a06c48');
  c.fillStyle = ledge;
  c.fillRect(wx - 34 * u, sill - 20 * u, ww + 68 * u, 26 * u);
  c.fillStyle = 'rgba(12,6,12,.45)';
  c.fillRect(wx - 34 * u, sill + 6 * u, ww + 68 * u, 14 * u);

  sleeper(c, w * 0.345, sill - 20 * u, h * 0.1);
  succulent(room, w * 0.47, sill - 20 * u, h * 0.05);
  trailing(room, wx + w * 0.015, h * 0.035, h * 0.43, 7);
  trailing(room, wx + w * 0.055, h * 0.03, h * 0.24, 19);

  // Desk.
  const top = c.createLinearGradient(0, desk, 0, desk + h * 0.1);
  top.addColorStop(0, '#7a4a2e'); top.addColorStop(1, '#4b2a1e');
  c.fillStyle = top;
  c.fillRect(0, desk, w, h * 0.1);
  c.save();
  c.beginPath(); c.rect(0, desk, w, h * 0.1); c.clip();
  shade(room, (x, y, o) => {
    const n = fbm(x * 1.6, y * 80 + fbm(x * 2.4, y * 7, 2) * 4, 4);
    o[0] = 20; o[1] = 8; o[2] = 8; o[3] = clamp(0.2 + n * 0.8) * 0.55 + 0.45 * smooth(0.3, 1.3, Math.abs(x - lampX / h));
  }, { y0: 0.79, y1: 0.91, rows: 540 });
  glow(room, lampX - h * 0.02, desk + h * 0.035, h * 0.55, '#ffb562', 0.85, 'screen', 0.24);
  c.restore();
  const lip = c.createLinearGradient(0, 0, w, 0);
  lip.addColorStop(0, '#2c1814'); lip.addColorStop(0.53, '#c4824c'); lip.addColorStop(1, '#2c1814');
  c.fillStyle = lip;
  c.fillRect(0, desk + h * 0.1, w, 9 * u);
  const under = c.createLinearGradient(0, desk + h * 0.1 + 9 * u, 0, h);
  under.addColorStop(0, '#120a0e'); under.addColorStop(1, '#1b1016');
  c.fillStyle = under;
  c.fillRect(0, desk + h * 0.1 + 9 * u, w, h);

  books(room, w * 0.135, desk + h * 0.018, h);
  cup(room, w * 0.405, desk + h * 0.062, h * 0.042);
  book(c, w * 0.5, desk + h * 0.066, h * 0.13);
  deskLamp(c, lampX, lampY, w * 0.605, desk + h * 0.035, h);
  fern(room, w * 0.045, desk + h * 0.05, h * 0.3);
  g.drawImage(room.c, 0, 0);
  glow(s, lampX - h * 0.02, lampY + h * 0.05, h * 0.62, '#ffa652', 0.36);
  glow(s, lampX - h * 0.03, lampY + h * 0.035, h * 0.1, '#ffecb8', 0.85);
  bloom(s, 0.4, 0.028);
  finish(s, { shadows: '#151b4a', lights: '#ffd09a', grade: 0.24, vignette: 0.6 });
}

/** Wet roofs at dusk, defocused: the eye stays inside. */
function rooftops(s: Stage, wy: number, wh: number): void {
  const { g, w, h, u, rand } = s, base = (wy + wh) / h;
  fillGradient(s, [[0, '#22304f'], [0.25, '#3d5272'], [0.48, '#7b8794'], [0.58, '#a99a98'], [0.7, '#4e5a70'], [1, '#10172a']]);
  wisps(s, { y0: 0, y1: 0.55, lit: '#93a3b5', dark: '#2a3a58', alpha: 0.9, seed: 8, stretch: 2.4, scale: 3, cut: -0.15 });
  const soft = layerOf(s), c = soft.g;
  fillBelow(soft, ridge(soft, base - 0.17, 0.05, 1.8, 3, 4), '#5d6c80', '#7c8490', base - 0.24, base);
  for (let k = 0; k < 3; k++) {
    const t = k / 2, roof = mix('#4a5a72', '#141c30', t), wall = mix('#5a6578', '#1b2338', t);
    for (let x = -60 * u; x < w * 0.7;) {
      const bw = lerp(90, 190, rand()) * u * (1 + t * 0.5), y = (base - 0.12 + t * 0.1 - rand() * 0.05) * h, rise = bw * lerp(0.22, 0.38, rand());
      c.fillStyle = wall;
      c.fillRect(x, y, bw, h);
      c.fillStyle = roof;
      c.beginPath(); c.moveTo(x - 8 * u, y + 2 * u); c.lineTo(x + bw * 0.3, y - rise); c.lineTo(x + bw * 0.75, y - rise); c.lineTo(x + bw + 8 * u, y + 2 * u); c.fill();
      c.fillRect(x + bw * 0.62, y - rise - 20 * u, 15 * u, 30 * u);
      for (let n = 0; n < 4; n++) {
        if (rand() < 0.45) continue;
        const px = x + bw * (0.14 + n * 0.22), py = y + lerp(14, 26, rand()) * u, col = rand() < 0.8 ? '#ffc274' : '#ffe2b0';
        c.fillStyle = col;
        c.fillRect(px, py, 15 * u, 21 * u);
        glow(soft, px + 7 * u, py + 10 * u, 46 * u, col, 0.45, 'lighter');
      }
      x += bw * lerp(0.9, 1.1, rand());
    }
    mist(soft, '#8494a6', base - 0.06 + t * 0.05, 0.05, 0.4 - t * 0.2, k + 3);
  }
  g.save();
  g.filter = `blur(${3.2 * u}px)`;
  g.drawImage(soft.c, 0, 0);
  g.restore();
  for (let i = 0; i < 20; i++) {
    const x = w * lerp(0.07, 0.62, rand()), y = h * (base - lerp(0.01, 0.1, rand())), r = lerp(8, 20, rand()) * u;
    g.fillStyle = fade(['#ffbe70', '#ff9a6a', '#a9d4ff'][Math.floor(rand() * 3)]!, lerp(0.15, 0.4, rand()));
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(205,220,240,.2)';
  g.lineWidth = 1.1 * u;
  g.beginPath();
  for (let i = 0; i < 420; i++) { const x = rand() * w * 0.7, y = rand() * h * 0.7, l = lerp(14, 44, rand()) * u; g.moveTo(x, y); g.lineTo(x - l * 0.12, y + l); }
  g.stroke();
}

function frame(c: Ctx, x: number, y: number, w: number, h: number, u: number): void {
  const bar = (bx: number, by: number, bw: number, bh: number): void => {
    const flat = bw > bh, lg = flat ? c.createLinearGradient(0, by, 0, by + bh) : c.createLinearGradient(bx, 0, bx + bw, 0), near = clamp((bx + bw / 2 - x) / w);
    lg.addColorStop(0, mix('#2a2430', '#6a4636', near)); lg.addColorStop(0.72, mix('#4a3c40', '#a87048', near)); lg.addColorStop(1, mix('#564448', '#ffc27c', near));
    c.fillStyle = 'rgba(8,8,18,.35)';
    c.fillRect(bx - 4 * u, by - 4 * u, bw + 8 * u, bh + 8 * u);
    c.fillStyle = lg;
    c.fillRect(bx, by, bw, bh);
  };
  const t = 25 * u;
  for (const k of [1, 2]) bar(x + (w * k) / 3 - 9 * u, y, 18 * u, h);
  bar(x, y + h * 0.27, w, 14 * u);
  bar(x - t, y - t, t, h + t * 2); bar(x + w, y - t, t, h + t * 2);
  bar(x - t, y - t, w + t * 2, t); bar(x - t, y + h, w + t * 2, t);
}

/** Cat asleep on the sill: a low curve of a back, ears, a tail hanging over the edge. */
function sleeper(c: Ctx, x: number, y: number, k: number): void {
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  const fur = c.createLinearGradient(-1, 0, 1.1, 0);
  fur.addColorStop(0, '#1b1a28'); fur.addColorStop(0.6, '#2c222c'); fur.addColorStop(1, '#8a5638');
  c.fillStyle = fur;
  c.strokeStyle = fur;
  c.beginPath();
  c.moveTo(-0.95, 0.02); c.bezierCurveTo(-1.05, -0.42, -0.6, -0.66, -0.1, -0.62); c.bezierCurveTo(0.25, -0.6, 0.42, -0.5, 0.5, -0.43);
  c.lineTo(0.56, -0.63); c.lineTo(0.7, -0.49); c.quadraticCurveTo(0.78, -0.5, 0.86, -0.48); c.lineTo(1.01, -0.6); c.lineTo(1.03, -0.37);
  c.bezierCurveTo(1.15, -0.2, 1.08, -0.02, 0.85, 0.02); c.closePath();
  c.fill();
  c.lineWidth = 0.13;
  c.lineCap = 'round';
  c.beginPath(); c.moveTo(-0.82, -0.05); c.bezierCurveTo(-1.15, 0.0, -1.12, 0.3, -1.02, 0.62); c.stroke();
  c.strokeStyle = 'rgba(255,190,120,.75)';
  c.lineWidth = 0.022;
  c.beginPath(); c.moveTo(-0.1, -0.61); c.bezierCurveTo(0.25, -0.59, 0.42, -0.49, 0.5, -0.42); c.moveTo(0.86, -0.47); c.lineTo(1.01, -0.59); c.lineTo(1.03, -0.37); c.bezierCurveTo(1.15, -0.2, 1.08, -0.04, 0.88, 0.01); c.stroke();
  c.strokeStyle = 'rgba(10,8,14,.8)';
  c.beginPath(); c.arc(0.72, -0.22, 0.05, 0.3, 2.8); c.moveTo(0.97, -0.2); c.arc(0.93, -0.22, 0.045, 0.3, 2.8); c.stroke();
  c.restore();
}

function pot(c: Ctx, x: number, y: number, k: number, a: string, b: string): void {
  const lg = c.createLinearGradient(x - k, 0, x + k, 0);
  lg.addColorStop(0, a); lg.addColorStop(1, b);
  c.fillStyle = lg;
  c.beginPath(); c.moveTo(x - k * 0.85, y - k * 1.15); c.lineTo(x + k * 0.85, y - k * 1.15); c.lineTo(x + k * 0.62, y); c.lineTo(x - k * 0.62, y); c.fill();
  c.fillRect(x - k * 0.95, y - k * 1.35, k * 1.9, k * 0.3);
}

function succulent(s: Stage, x: number, y: number, k: number): void {
  const c = s.g;
  pot(c, x, y, k * 0.62, '#5a3a3a', '#e79a68');
  for (let i = 0; i < 13; i++) {
    const t = i / 12, ang = lerp(-1.25, 1.25, (i * 5 % 13) / 12), len = k * lerp(1.25, 0.8, Math.abs(ang) / 1.25);
    c.save();
    c.translate(x, y - k * 0.8); c.rotate(ang);
    const lg = c.createLinearGradient(-k * 0.1, 0, k * 0.1, 0);
    lg.addColorStop(0, mix('#23403c', '#3c6a50', t)); lg.addColorStop(1, mix('#8a9a5c', '#e8c27c', clamp(0.5 + ang * 0.4)));
    c.fillStyle = lg;
    c.beginPath(); c.moveTo(-k * 0.07, 0); c.quadraticCurveTo(-k * 0.15, -len * 0.6, 0, -len); c.quadraticCurveTo(k * 0.15, -len * 0.6, k * 0.07, 0); c.fill();
    c.restore();
  }
}

/** Heart-shaped leaves on vines hanging from above the window. */
function trailing(s: Stage, x: number, y: number, len: number, seed: number): void {
  const c = s.g, r = mulberry(seed), { h } = s;
  for (let v = 0; v < 4; v++) {
    const L = len * lerp(0.5, 1, r()), x0 = x + (v - 1.5) * h * 0.022, at = (t: number): [number, number] => [x0 + (noise(t * 2.2 + v * 5, seed) * 0.05 + (v - 1.5) * 0.012 * t) * h, y + L * t];
    c.strokeStyle = '#1e2c28';
    c.lineWidth = h * 0.0022;
    c.beginPath(); c.moveTo(x0, y);
    for (let t = 0; t <= 1; t += 0.05) c.lineTo(...at(t));
    c.stroke();
    for (let t = 0.02, side = 1; t < 1; t += 0.05, side = -side) {
      const [px, py] = at(t), k = h * lerp(0.021, 0.012, t) * lerp(0.8, 1.2, r());
      c.save();
      c.translate(px, py); c.rotate(side * lerp(0.5, 1.1, r()));
      c.fillStyle = mix('#152a2a', '#5c7c54', r() * 0.6 + (side > 0 ? 0.25 : 0));
      c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-k, -k * 0.35, -k * 0.85, k * 0.9, 0, k * 1.5); c.bezierCurveTo(k * 0.85, k * 0.9, k, -k * 0.35, 0, 0); c.fill();
      c.strokeStyle = 'rgba(190,210,160,.25)'; c.lineWidth = k * 0.07;
      c.beginPath(); c.moveTo(0, k * 0.1); c.lineTo(0, k * 1.3); c.stroke();
      c.restore();
    }
  }
}

/** Arching fronds in a floor pot, close to the viewer and nearly black. */
function fern(s: Stage, x: number, y: number, k: number): void {
  const c = s.g, r = mulberry(12);
  pot(c, x, y + k * 0.1, k * 0.2, '#1c161f', '#7a5040');
  for (let i = 0; i < 17; i++) {
    const ang = lerp(-1.3, 1.35, ((i * 7) % 17) / 16) + (r() - 0.5) * 0.15, L = k * lerp(0.7, 1.05, r()), lit = clamp(0.25 + ang * 0.32 + r() * 0.15);
    const col = mix('#0f1d22', '#7c8a50', lit), bend = Math.sign(ang) * (0.5 + Math.abs(ang) * 0.5);
    c.strokeStyle = c.fillStyle = col;
    c.lineWidth = k * 0.008;
    let px = x, py = y - k * 0.14, q = ang * 0.45;
    for (let j = 0; j < 22; j++) {
      const t = j / 22, step = L / 22, nx = px + Math.sin(q) * step, ny = py - Math.cos(q) * step, leaf = k * 0.11 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.12)) * (1 - t * 0.3);
      c.beginPath(); c.moveTo(px, py); c.lineTo(nx, ny); c.stroke();
      for (const d of [-1, 1]) {
        const la = q + d * 1.15, ex = nx + Math.sin(la) * leaf, ey = ny - Math.cos(la) * leaf + leaf * 0.2;
        c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo((px + ex) / 2 - Math.cos(la) * leaf * 0.18, (py + ey) / 2 - leaf * 0.18, ex, ey); c.quadraticCurveTo((px + ex) / 2 + leaf * 0.05, (py + ey) / 2 + leaf * 0.12, nx, ny); c.fill();
      }
      px = nx; py = ny; q += bend * 0.105;
    }
  }
}

/** A leaning row and a flat stack. */
function books(s: Stage, x: number, y: number, h: number): void {
  const c = s.g, r = mulberry(31), hues = ['#7a3030', '#2f4a5c', '#8a6a3a', '#3c5040', '#5c3a5a', '#a05a38', '#28344e'];
  const spine = (bx: number, by: number, bw: number, bh: number, col: string, lit: number): void => {
    const flat = bw > bh, lg = flat ? c.createLinearGradient(0, by, 0, by + bh) : c.createLinearGradient(bx, 0, bx + bw, 0);
    lg.addColorStop(0, mix(col, '#0c0810', 0.45)); lg.addColorStop(0.75, mix(col, '#ffbe7a', lit * 0.3)); lg.addColorStop(1, mix(col, '#ffc98a', lit * 0.75));
    c.fillStyle = lg;
    c.fillRect(bx, by, bw, bh);
    c.fillStyle = fade('#f4d49a', 0.35 + lit * 0.3);
    if (flat) { c.fillRect(bx + bw * 0.1, by + bh * 0.15, bw * 0.02, bh * 0.7); c.fillRect(bx + bw * 0.86, by + bh * 0.15, bw * 0.02, bh * 0.7); }
    else { c.fillRect(bx + bw * 0.14, by + bh * 0.1, bw * 0.72, bh * 0.016); c.fillRect(bx + bw * 0.14, by + bh * 0.84, bw * 0.72, bh * 0.016); }
  };
  c.fillStyle = 'rgba(0,0,0,.4)';
  c.beginPath(); c.ellipse(x + h * 0.13, y + h * 0.008, h * 0.27, h * 0.014, 0, 0, 7); c.fill();
  let px = x;
  for (let i = 0; i < 7; i++) {
    const bw = h * lerp(0.017, 0.03, r()), bh = h * lerp(0.12, 0.165, r());
    spine(px, y - bh, bw, bh, hues[i]!, 0.25 + i * 0.05);
    px += bw + h * 0.0012;
  }
  c.save();
  c.translate(px + h * 0.05, y); c.rotate(-0.3);
  spine(-h * 0.026, -h * 0.142, h * 0.026, h * 0.142, '#8c4a34', 0.6);
  c.restore();
  let py = y + h * 0.004;
  for (let i = 0; i < 4; i++) {
    const bh = h * lerp(0.016, 0.026, r()), bw = h * lerp(0.13, 0.17, r());
    py -= bh;
    spine(px + h * 0.075 + r() * h * 0.014, py, bw, bh, hues[(i * 3 + 1) % 7]!, 0.6);
  }
}

/** Jointed lamp: weighted foot, two arms, a cone that throws its light down and left. */
function deskLamp(c: Ctx, x: number, y: number, fx: number, fy: number, h: number): void {
  const jx = fx + h * 0.065, jy = fy - h * 0.18, metal = c.createLinearGradient(x, 0, fx + h * 0.07, 0);
  metal.addColorStop(0, '#d8975a'); metal.addColorStop(1, '#3a2a30');
  c.fillStyle = 'rgba(0,0,0,.45)';
  c.beginPath(); c.ellipse(fx + h * 0.012, fy + h * 0.004, h * 0.068, h * 0.012, 0, 0, 7); c.fill();
  c.fillStyle = metal;
  c.beginPath(); c.ellipse(fx, fy, h * 0.055, h * 0.011, 0, 0, 7); c.fill();
  c.fillRect(fx - h * 0.055, fy - h * 0.01, h * 0.11, h * 0.01);
  c.beginPath(); c.ellipse(fx, fy - h * 0.01, h * 0.055, h * 0.011, 0, 0, 7); c.fill();
  c.strokeStyle = metal;
  c.lineCap = 'round';
  c.lineWidth = h * 0.0085;
  c.beginPath(); c.moveTo(fx, fy - h * 0.012); c.lineTo(jx, jy); c.lineTo(x + h * 0.03, y - h * 0.05); c.stroke();
  c.beginPath(); c.arc(jx, jy, h * 0.0105, 0, 7); c.fill();
  c.save();
  c.translate(x, y); c.rotate(0.36); c.scale(h, h);
  const shell = c.createLinearGradient(-0.08, 0, 0.08, 0);
  shell.addColorStop(0, '#e2733c'); shell.addColorStop(0.35, '#b4502e'); shell.addColorStop(1, '#4c2224');
  c.fillStyle = shell;
  c.beginPath(); c.moveTo(-0.02, -0.075); c.quadraticCurveTo(0, -0.09, 0.02, -0.075); c.bezierCurveTo(0.028, -0.03, 0.07, -0.01, 0.083, 0.03); c.lineTo(-0.083, 0.03); c.bezierCurveTo(-0.07, -0.01, -0.028, -0.03, -0.02, -0.075); c.fill();
  c.fillStyle = '#fff2c6';
  c.beginPath(); c.ellipse(0, 0.03, 0.083, 0.015, 0, 0, 7); c.fill();
  c.restore();
}
