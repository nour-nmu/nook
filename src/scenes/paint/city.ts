import { clamp, fbm, lerp, mulberry, noise, smooth, type Rng } from '../noise';
import { bloom, canvas, css, fade, fillGradient, finish, glow, layerOf, mist, mix, rgb, shade, stars, type Ctx, type Stage } from '../kit';
import { cumulus, heap, turrets, wisps } from '../clouds';

const HAZE = '#3b2a66';
const NEON = ['#ff3d8b', '#22e6ff', '#ffb347', '#a96bff', '#ff5a4a', '#4dffc3'] as const;
const SHOP = ['#ffb052', '#ffc46e', '#ff8a45', '#4fb4e6', '#f0508f'] as const;
const LIT = ['#ffc27a', '#ffd79c', '#ff9f55', '#7cc4f0', '#f08ab8'] as const;
const pick = <T>(a: readonly T[], r: Rng): T => a[Math.floor(r() * a.length)]!;

export function rainCity(s: Stage): void {
  const { g, w, h, u } = s;
  const vx = w * 0.5 + 40 * u, vy = h * 0.6, f = h * 0.92, EYE = 1.6, HALF = 6.2;
  fillGradient(s, [[0, '#0a0b1e'], [0.3, '#1b1740'], [0.55, '#54306e'], [0.62, '#8a3f78'], [1, '#0a0a18']]);
  mist(s, '#6d3c7c', 0.34, 0.2, 0.5, 3);
  glow(s, vx, vy - 60 * u, 620 * u, '#ff6aa8', 0.5);
  glow(s, vx - 60 * u, vy - 20 * u, 260 * u, '#ffd0a0', 0.6);

  g.fillStyle = '#17122e';
  g.fillRect(0, vy, w, h);

  /** Draws the whole street. `m` = -1 draws its mirror image below the ground plane. */
  const street = (t: Stage, m: 1 | -1): void => {
    const c = t.g, r = mulberry(4242);
    const X = (x: number, z: number): number => vx + (x / z) * f;
    const Y = (y: number, z: number): number => vy + ((EYE - m * y) / z) * f;
    const air = (z: number): number => 1 - Math.exp(-z / 34);
    const quad = (x: number, za: number, zb: number, ya: number, yb: number): void => {
      c.beginPath();
      c.moveTo(X(x, za), Y(ya, za)); c.lineTo(X(x, zb), Y(ya, zb));
      c.lineTo(X(x, zb), Y(yb, zb)); c.lineTo(X(x, za), Y(yb, za));
      c.fill();
    };
    const face = (xa: number, xb: number, ya: number, yb: number, z: number): void => {
      const a = X(xa, z), b = Y(ya, z);
      c.fillRect(a, b, X(xb, z) - a, Y(yb, z) - b);
    };
    // Towers far down the avenue, almost lost in haze.
    for (let i = 0; i < 14; i++) {
      const z = 150 - i * 4, x = lerp(-44, 44, r()), wd = lerp(6, 13, r()), y = lerp(20, 62, r());
      c.fillStyle = mix('#1a1638', HAZE, 0.62 - i * 0.02);
      face(x, x + wd, 0, y, z);
      c.fillStyle = fade('#ffc9a0', 0.4);
      for (let k = 0; k < 22; k++) {
        const wxp = x + 0.6 + Math.floor(r() * 6) * (wd - 1) / 6, wyp = Math.floor(r() * y / 3) * 3;
        face(wxp, wxp + 0.8, wyp, wyp + 1.2, z);
      }
    }
    for (const side of [-1, 1] as const) {
      const lots: { za: number; zb: number; y: number; x: number; wall: string; seed: number }[] = [];
      for (let z = 3.2; z < 110;) {
        const d = lerp(5, 10, r()) * (1 + z / 60);
        lots.push({ za: z, zb: z + d, y: lerp(9, 23, r()) + (z > 40 ? 6 : 0), x: side * (HALF + r() * 0.7), wall: pick(['#1c1a30', '#23192d', '#161c30', '#2a1c2c'], r), seed: Math.floor(r() * 1e6) });
        z += d + (r() < 0.3 ? 1.2 : 0);
      }
      for (const b of lots.reverse()) {
        const q = mulberry(b.seed), a = air(b.za), far = air(b.zb);
        c.fillStyle = mix(b.wall, HAZE, a * 0.9);
        face(b.x, b.x + side * 16, 0, b.y, b.za);
        const wall = c.createLinearGradient(X(b.x, b.za), 0, X(b.x, b.zb), 0);
        wall.addColorStop(0, mix(b.wall, HAZE, a)); wall.addColorStop(1, mix(b.wall, HAZE, far));
        c.fillStyle = wall;
        quad(b.x, b.za, b.zb, 0, b.y);
        c.fillStyle = mix('#0b0a16', HAZE, a);
        quad(b.x - side * 0.25, b.za, b.zb, b.y - 0.5, b.y);
        const cols = Math.max(2, Math.round((b.zb - b.za) / 2)), cw = (b.zb - b.za) / cols;
        for (let fl = 4.4; fl < b.y - 2.4; fl += 3) {
          c.fillStyle = mix('#0b0a16', HAZE, a * 0.9);
          if (q() < 0.5) quad(b.x - side * 0.12, b.za, b.zb, fl - 0.55, fl - 0.35);
          for (let k = 0; k < cols; k++) {
            const za = b.za + (k + 0.22) * cw, zb = za + cw * 0.56, on = q() < 0.36, tone = pick(LIT, q), dim = lerp(0.35, 1, q());
            c.fillStyle = mix('#0d0d1c', HAZE, a * 0.8);
            quad(b.x - side * 0.02, za - 0.08, zb + 0.08, fl - 0.1, fl + 1.75);
            c.fillStyle = on ? mix(mix('#2a1c2c', tone, dim), HAZE, a * 0.55) : mix('#20203c', HAZE, a);
            quad(b.x - side * 0.03, za, zb, fl, fl + 1.65);
            if (!on) continue;
            if (b.za < 30) {
              // A lamp near the ceiling, furniture in silhouette below.
              const y0 = Y(fl + 1.65, za), y1 = Y(fl, za), depth = c.createLinearGradient(0, y0, 0, y1);
              depth.addColorStop(0, fade('#fff0d0', 0.35 * dim)); depth.addColorStop(0.35, 'rgba(60,24,40,0)'); depth.addColorStop(1, 'rgba(24,8,28,.72)');
              c.fillStyle = depth;
              quad(b.x - side * 0.03, za, zb, fl, fl + 1.65);
              c.fillStyle = 'rgba(22,10,26,.62)';
              const at = lerp(za, zb - cw * 0.2, q());
              quad(b.x - side * 0.03, at, at + cw * lerp(0.1, 0.22, q()), fl, fl + lerp(0.35, 1.05, q()));
            }
            c.fillStyle = fade('#1a0d18', 0.5);
            const cur = q();
            if (cur < 0.4) quad(b.x - side * 0.03, za, za + (zb - za) * 0.35, fl, fl + 1.65);
            else if (cur < 0.7) quad(b.x - side * 0.03, za, zb, fl + 1.0, fl + 1.65);
            quad(b.x - side * 0.03, (za + zb) / 2 - 0.03, (za + zb) / 2 + 0.03, fl, fl + 1.65);
          }
        }
        // Shopfront, awning and spill.
        const tone = pick(SHOP, q), neon = pick(NEON, q);
        // Lit from the ceiling down, with shelving, goods and glazing bars.
        const za = b.za + 0.5, zb = b.zb - 0.5, gx = b.x - side * 0.05;
        const room = c.createLinearGradient(0, Y(2.7, za), 0, Y(0.45, za));
        room.addColorStop(0, mix(mix('#ffe2b8', tone, 0.62), HAZE, a * 0.35)); room.addColorStop(0.22, mix(mix('#3a1a24', tone, 0.5), HAZE, a * 0.35)); room.addColorStop(0.6, mix(mix('#1c0e1e', tone, 0.24), HAZE, a * 0.38)); room.addColorStop(1, mix(mix('#120816', tone, 0.1), HAZE, a * 0.4));
        c.fillStyle = room;
        quad(gx, za, zb, 0.45, 2.7);
        for (const shelf of [0.95, 1.45, 1.95]) {
          c.fillStyle = 'rgba(24,12,22,.7)';
          quad(gx, za, zb, shelf - 0.05, shelf);
          for (let z = za + 0.1; z < zb - 0.2; z += lerp(0.07, 0.17, q())) {
            if (q() < 0.2) continue;
            c.fillStyle = mix(mix('#1a0e1a', pick([...NEON, ...LIT], q), lerp(0.1, 0.62, q())), HAZE, a * 0.6);
            quad(gx, z, z + lerp(0.05, 0.13, q()), shelf, shelf + lerp(0.1, 0.36, q()));
          }
        }
        // Pendant lamps, and now and then someone looking in from the other side of the glass.
        for (let k = 0; k < cols * 2; k++) {
          const z = lerp(za, zb, (k + 0.5) / (cols * 2)), px = X(gx, z), py = Y(2.36, z), r0 = (0.1 / z) * f;
          glow(t, px, py, r0 * 8, '#ffdca0', 0.5 * (1 - a * 0.6));
          c.fillStyle = mix('#fff2d0', HAZE, a * 0.5);
          c.beginPath(); c.ellipse(px, py, r0 * 0.6, r0 * 0.7, 0, 0, 7); c.fill();
        }
        if (q() < 0.55) {
          const z = lerp(za + 0.4, zb - 0.9, q());
          c.fillStyle = mix('#0e0814', HAZE, a * 0.7);
          quad(gx, z, z + 0.44, 0.45, 1.42);
          quad(gx, z + 0.12, z + 0.32, 1.42, 1.72);
        }
        c.fillStyle = mix('#0c0814', HAZE, a * 0.8);
        for (let k = 0; k <= cols; k++) { const z = lerp(za, zb, k / cols); quad(gx - side * 0.02, z - 0.04, z + 0.05, 0.4, 2.75); }
        quad(gx - side * 0.02, za, zb, 2.18, 2.26);
        const door = lerp(za, zb - 1, Math.floor(q() * cols) / cols);
        c.fillStyle = mix(mix('#120a16', tone, 0.28), HAZE, a * 0.6);
        quad(gx - side * 0.03, door + 0.1, door + 1, 0.1, 2.15);
        c.fillStyle = mix(mix(neon, '#140c1c', 0.62), HAZE, a);
        c.beginPath();
        const ax = b.x - side * 1.3;
        c.moveTo(X(b.x, b.za + 0.3), Y(3.3, b.za + 0.3)); c.lineTo(X(b.x, b.zb - 0.3), Y(3.3, b.zb - 0.3));
        c.lineTo(X(ax, b.zb - 0.3), Y(2.6, b.zb - 0.3)); c.lineTo(X(ax, b.za + 0.3), Y(2.6, b.za + 0.3));
        c.fill();
        const midZ = (b.za + b.zb) / 2;
        glow(t, X(b.x, midZ), Y(1.5, midZ), (3.6 / midZ) * f, tone, 0.3 * (1 - a * 0.5));
        // Signs hang over the pavement, facing the viewer.
        for (let n = 0; n < 2; n++) {
          if (q() < 0.25) continue;
          const z = lerp(b.za + 0.4, b.zb, q()), tall = q() < 0.7, sw = tall ? lerp(0.65, 1, q()) : lerp(1.3, 2, q()), sh = tall ? lerp(2.4, 4.6, q()) : lerp(0.7, 1.1, q());
          const base = lerp(3.8, 7, q()), x0 = b.x - side * 0.25, col = pick(NEON, q);
          sign(c, X(side > 0 ? x0 - sw : x0, z), Y(base + sh, z), (sw / z) * f, (sh / z) * f * m, col, q, a);
          glow(t, X(x0 - side * sw * 0.5, z), Y(base + sh / 2, z), ((sh * 0.9 + 1) / z) * f, col, 0.6 * (1 - a * 0.5));
        }
      }
    }
    // Overhead cables.
    c.strokeStyle = 'rgba(6,5,14,.8)';
    for (let i = 0; i < 9; i++) {
      const za = lerp(6, 34, r()), zb = za + lerp(-4, 6, r()), ya = lerp(6.5, 11, r()), yb = lerp(6.5, 11, r());
      c.lineWidth = Math.max(0.6, (0.035 / za) * f);
      c.beginPath();
      c.moveTo(X(-HALF, za), Y(ya, za));
      c.quadraticCurveTo(vx, Y((ya + yb) / 2 - 2.2, (za + zb) / 2), X(HALF, zb), Y(yb, zb));
      c.stroke();
    }
    // Two pairs of car lights and the walker with an umbrella.
    for (const [x, z, col] of [[1.6, 34, '#ff3040'], [-2.6, 46, '#fff0d0']] as const) {
      c.fillStyle = 'rgba(10,8,20,.85)';
      face(x - 0.95, x + 0.95, 0.15, 1.45, z);
      for (const d of [-0.72, 0.72]) {
        glow(t, X(x + d, z), Y(0.75, z), (1.5 / z) * f, col, 1, 'lighter');
        glow(t, X(x + d, z), Y(0.75, z), (0.3 / z) * f, '#ffffff', 1, 'lighter');
      }
    }
    walker(c, X(-1.15, 9.4), Y(0, 9.4), (1.72 / 9.4) * f, m);
  };

  street(s, 1);
  // Grime and damp run down the walls.
  shade(s, (x, y, out) => {
    const n = fbm(x * 16, y * 1.6, 4) + 0.5 * fbm(x * 5, y * 5 + 9, 3), v = lerp(232 + n * 150, 255, smooth(vy / h - 0.12, vy / h, y));
    out[0] = v; out[1] = v; out[2] = v + 8;
  }, { y1: vy / h, rows: 400, mode: 'multiply' });
  mist(s, '#a04c86', 0.56, 0.07, 0.35, 8, 'screen');

  // Wet asphalt: a rough dark base, then the mirrored street smeared vertically, crisp only in puddles.
  const refl = layerOf(s);
  street(refl, -1);
  const y0 = vy / h;
  const ground = layerOf(s), kerb = ((h - vy) / EYE) * (HALF + 0.1);
  ground.g.beginPath();
  ground.g.moveTo(vx, vy); ground.g.lineTo(vx + kerb, h); ground.g.lineTo(vx - kerb, h);
  ground.g.clip();
  shade(ground, (x, y, out) => {
    const z = (EYE * f) / Math.max(4 * u, y * h - vy), X = ((x * h - vx) / f) * z;
    const n = fbm(X * 1.4, z * 1.4, 4) * clamp(8 / z) + fbm(X * 9, z * 9, 2) * clamp(4 / z);
    const v = 13 + n * 12 + 30 * Math.exp(-(y - y0) * 16);
    out[0] = v * 1.05; out[1] = v * 0.86; out[2] = v * 1.5;
  }, { rows: 540, y0 });
  const [smear, sg] = canvas(w / 4, h / 4);
  for (let i = 0; i < 26; i++) {
    sg.globalAlpha = 1 / (i + 1);
    const o = ((i * 7) % 26) / 26 - 0.35;
    sg.drawImage(refl.c, (noise(i, 3) * w) / 300, o * h * 0.05, w / 4, h / 4);
  }
  const wet = layerOf(s);
  for (let y = Math.round(vy), st = Math.max(1, Math.round(1.5 * u)); y < h; y += st) {
    const t = (y - vy) / (h - vy), k = Math.log(t + 0.02);
    const dx = (noise(k * 60, 2) + noise(k * 170, 9) * 0.6) * (3 + 14 * t) * u;
    wet.g.drawImage(refl.c, 0, clamp(y + noise(k * 90, 6) * 12 * t * u, 0, h - st), w, st, dx, y, w, st);
  }
  wet.g.globalCompositeOperation = 'destination-in';
  shade(wet, (x, y, out) => {
    const z = (EYE * f) / Math.max(4 * u, y * h - vy), X = ((x * h - vx) / f) * z;
    out[3] = smooth(-0.02, 0.16, fbm(X * 0.42 + 4, z * 0.3 + 2, 4) + 0.03 - Math.abs(X) * 0.012);
  }, { rows: 540, mode: 'destination-in' });
  ground.g.globalAlpha = 0.3;
  ground.g.fillStyle = '#b9b0d8';
  for (let i = -5; i <= 5; i++) {
    const X = (x: number, z: number): number => vx + (x / z) * f, Y = (z: number): number => vy + (EYE / z) * f;
    ground.g.beginPath();
    ground.g.moveTo(X(i * 1.05, 4.6), Y(4.6)); ground.g.lineTo(X(i * 1.05 + 0.5, 4.6), Y(4.6));
    ground.g.lineTo(X(i * 1.05 + 0.5, 6.6), Y(6.6)); ground.g.lineTo(X(i * 1.05, 6.6), Y(6.6));
    ground.g.fill();
  }
  ground.g.globalAlpha = 0.95;
  ground.g.globalCompositeOperation = 'screen';
  ground.g.drawImage(smear, 0, 0, w, h);
  ground.g.globalAlpha = 0.72;
  ground.g.globalCompositeOperation = 'source-over';
  ground.g.drawImage(wet.c, 0, 0);
  g.drawImage(ground.c, 0, 0);
  walkerAgain(g, vx + (-1.15 / 9.4) * f, vy + (EYE / 9.4) * f, (1.72 / 9.4) * f);
  // Fine rain, visible only where there is light behind it.
  const rain = mulberry(77);
  g.save();
  g.globalCompositeOperation = 'soft-light';
  g.strokeStyle = '#ffffff';
  for (let i = 0; i < 520 * s.a; i++) {
    const x = rain() * w, y = rain() * h, z = rain(), len = lerp(18, 70, z * z) * u;
    g.globalAlpha = lerp(0.2, 0.6, rain());
    g.lineWidth = lerp(0.8, 1.8, z) * u;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x - len * 0.09, y + len); g.stroke();
  }
  g.restore();
  bloom(s, 0.7, 0.018);
  finish(s, { shadows: '#1a0f3c', lights: '#ff9ac0', grade: 0.3, vignette: 0.6 });
}

function sign(c: Ctx, x: number, y: number, w: number, h: number, color: string, r: Rng, haze: number): void {
  const top = Math.min(y, y + h), H = Math.abs(h);
  c.fillStyle = mix('#0e0a1a', HAZE, haze * 0.6);
  c.fillRect(x, top, w, H);
  c.fillStyle = fade(color, 0.22);
  c.fillRect(x, top, w, H);
  c.strokeStyle = mix(color, '#ffffff', 0.25);
  c.lineWidth = Math.max(0.7, w * 0.06);
  c.strokeRect(x + w * 0.08, top + w * 0.08, w * 0.84, H - w * 0.16);
  // Invented glyphs: a few strokes per cell, never real lettering.
  const vertical = H > w, cell = vertical ? w : H, n = Math.max(1, Math.floor(((vertical ? H : w) - cell * 0.3) / (cell * 0.82)));
  c.strokeStyle = mix(color, '#ffffff', 0.7);
  c.lineWidth = Math.max(0.6, cell * 0.075);
  c.beginPath();
  for (let i = 0; i < n; i++) {
    const cx = vertical ? x + w / 2 : x + cell * (0.55 + i * 0.82), cy = vertical ? top + cell * (0.58 + i * 0.82) : top + H / 2, k = cell * 0.24;
    for (let q = 0; q < 4; q++) {
      const a = Math.floor(r() * 3) - 1, b = Math.floor(r() * 3) - 1, flat = r() < 0.5;
      c.moveTo(cx + (flat ? -k : a * k), cy + (flat ? b * k : -k));
      c.lineTo(cx + (flat ? k : a * k), cy + (flat ? b * k : k));
    }
  }
  c.stroke();
}

/** Figure under an umbrella, seen from behind. `m` flips it into the reflection. */
function walker(c: Ctx, x: number, y: number, k: number, m: 1 | -1): void {
  c.save();
  c.translate(x, y);
  c.scale(k, k * m);
  c.fillStyle = '#07060f';
  c.beginPath();
  c.moveTo(-0.09, 0); c.lineTo(-0.02, 0); c.lineTo(0, -0.3); c.lineTo(0.05, -0.02); c.lineTo(0.12, -0.02);
  c.lineTo(0.11, -0.42); c.lineTo(-0.1, -0.42);
  c.fill();
  c.beginPath();
  c.moveTo(-0.17, -0.27);
  c.bezierCurveTo(-0.15, -0.5, -0.17, -0.7, -0.1, -0.8); c.quadraticCurveTo(0, -0.85, 0.1, -0.8);
  c.bezierCurveTo(0.17, -0.7, 0.13, -0.5, 0.17, -0.26); c.quadraticCurveTo(0, -0.22, -0.17, -0.27);
  c.fill();
  c.beginPath(); c.ellipse(0, -0.88, 0.065, 0.08, 0, 0, 7); c.fill();
  const dome = c.createLinearGradient(-0.45, 0, 0.45, 0);
  dome.addColorStop(0, '#c23a74'); dome.addColorStop(0.35, '#4a1840'); dome.addColorStop(0.7, '#16203c'); dome.addColorStop(1, '#2aa0b8');
  c.fillStyle = dome;
  c.beginPath();
  c.moveTo(-0.46, -0.86);
  c.bezierCurveTo(-0.4, -1.12, -0.18, -1.2, 0.02, -1.21); c.bezierCurveTo(0.24, -1.2, 0.42, -1.1, 0.48, -0.86);
  for (let i = 0; i < 5; i++) c.quadraticCurveTo(0.48 - (i + 0.5) * 0.188, -0.93, 0.48 - (i + 1) * 0.188, -0.86);
  c.fill();
  c.strokeStyle = 'rgba(5,4,12,.55)';
  c.lineWidth = 0.008;
  c.beginPath();
  for (const d of [-0.26, -0.08, 0.1, 0.29]) { c.moveTo(0.02, -1.21); c.quadraticCurveTo(d * 0.9, -1.1, d, -0.87); }
  c.moveTo(0.02, -1.21); c.lineTo(0.02, -1.26);
  c.stroke();
  c.restore();
}
/** The road is painted over the feet, so the figure goes down once more on top. */
const walkerAgain = (c: Ctx, x: number, y: number, k: number): void => walker(c, x, y, k, 1);

export function cloudTower(s: Stage): void {
  const { g, w, h, u, a, rand } = s;
  fillGradient(s, [[0, '#0f2447'], [0.25, '#234a74'], [0.5, '#5b7f9b'], [0.68, '#d3a48c'], [0.8, '#f2b583'], [0.88, '#c77b66'], [1, '#3a2b48']]);
  stars(s, 500, 0.4, (_, y) => smooth(0.4, 0, y) * 0.7);
  wisps(s, { y0: 0.02, y1: 0.5, lit: '#e9c3b4', dark: '#52708f', alpha: 0.4, seed: 5, stretch: 4, scale: 3, cut: 0.05 });
  glow(s, w * 0.14, h * 0.76, h * 0.7, '#ffcf8f', 0.75);
  const cx = a * 0.56;
  const back = heap(s, -0.1, a + 0.1, 0.8, (x) => 0.1 + 0.09 * noise(x * 2.4, 3) + 0.05, 0.075, 130);
  cumulus(s, back, { colors: [[0, '#7c6a86'], [0.45, '#c08f8e'], [0.75, '#efb594'], [1, '#ffdcb4']], light: [-0.9, -0.3, 0.35], seed: 21, base: 0.82, rows: 400, alpha: 0.75 });
  const puffs = turrets(s, ([[0.04, 0.08, 0.17], [-0.17, 0.22, 0.13], [0.27, 0.27, 0.14], [-0.35, 0.42, 0.12], [0.48, 0.46, 0.13], [0.07, 0.36, 0.15], [-0.56, 0.6, 0.12], [0.7, 0.62, 0.12], [-0.12, 0.52, 0.17], [0.31, 0.56, 0.16]] as const)
    .map(([x, y, r]) => [cx + x, y, r] as const), 0.8);
  cumulus(s, puffs, { colors: [[0, '#2f3b63'], [0.25, '#5d5c86'], [0.45, '#a07f97'], [0.62, '#e8a892'], [0.8, '#ffd3a8'], [1, '#fff4dc']], light: [-0.85, -0.42, 0.3], seed: 8, base: 0.8, sink: 0.42 });
  glow(s, (cx + 0.05) * h, h * 0.62, h * 0.13, '#ffd7ff', 0.28);
  mist(s, '#e9a98a', 0.8, 0.07, 0.75, 4);

  // City on the horizon, three depths.
  for (let k = 0; k < 3; k++) {
    const base = h * (0.875 + k * 0.022), col = mix('#8a6474', '#141a33', [0.15, 0.55, 0.95][k]!);
    for (let x = -20 * u; x < w + 20 * u;) {
      const bw = lerp(12, 34, rand()) * u * (0.8 + k * 0.25), centre = Math.exp(-(((x / h - a * 0.42) / 0.5) ** 2));
      const bh = lerp(14, 40, rand()) * u * (0.8 + k * 0.2) + centre * rand() ** 2 * 105 * u;
      g.fillStyle = col;
      g.fillRect(x, base - bh, bw, bh + h * 0.2);
      const top = rand();
      if (top < 0.25) g.fillRect(x + bw * 0.2, base - bh - 5 * u, bw * 0.4, 6 * u);
      if (top > 0.78 && bh > 45 * u) g.fillRect(x + bw * 0.45, base - bh - lerp(12, 34, rand()) * u, Math.max(1, 1.5 * u), 36 * u);
      for (let n = Math.floor((bw * bh) / (70 * u * u)) * (0.25 + k * 0.45); n > 0; n--) {
        const cols = Math.max(1, Math.floor(bw / (5 * u))), px = x + 1.5 * u + Math.floor(rand() * cols) * 5 * u, py = base - bh + 4 * u + Math.floor(rand() * (bh / (6 * u))) * 6 * u;
        g.fillStyle = fade(rand() < 0.8 ? '#ffd58c' : '#a8dcff', lerp(0.3, 0.95, rand()));
        g.fillRect(px, py, 2.2 * u, 2.8 * u);
      }
      x += bw * lerp(0.85, 1.1, rand());
    }
    g.fillStyle = col;
    g.fillRect(0, base - 9 * u, w, h);
    mist(s, '#e79c80', 0.885 + k * 0.022, 0.03, 0.4 - k * 0.1, k + 11);
  }
  // Dark foreground bank of trees with street lamps.
  const line = (x: number): number => h * 0.955 - (fbm(x / h * 9, 3, 3) * 0.02 + Math.abs(noise(x / h * 42, 8)) * 0.013) * h;
  g.fillStyle = '#0a0f22';
  g.beginPath(); g.moveTo(0, h);
  for (let x = 0; x <= w + 2; x += 2) g.lineTo(x, line(x));
  g.lineTo(w, h); g.fill();
  for (let i = 0; i < 26 * a; i++) {
    const x = rand() * w, y = lerp(line(x) + 6 * u, h, rand() ** 1.5);
    glow(s, x, y, lerp(8, 20, rand()) * u, '#ffbe6b', 0.9, 'lighter');
    g.fillStyle = css(rgb('#fff0cc'), 0.9);
    g.fillRect(x - u, y - u, 2 * u, 2 * u);
  }
  bloom(s, 0.3, 0.03);
  finish(s, { shadows: '#1c2350', lights: '#ffd9b0', grade: 0.28, vignette: 0.45 });
}
