import { clamp, fbm, lerp, noise, smooth } from '../noise';
import { bloom, canvas, fillBelow, fillGradient, finish, glow, mist, ridge, type Stage } from '../kit';
import { wisps } from '../clouds';
import { palm, pineRow } from '../trees';

/** Flooded steps down a hillside, each holding a piece of the sunrise. */
export function riceTerraces(s: Stage): void {
  const { g, w, h, u } = s, sx = w * 0.4, sy = h * 0.27, hz = 0.42;
  fillGradient(s, [[0, '#48628a'], [0.3, '#9a98ac'], [0.62, '#f2b48e'], [0.85, '#ffd596'], [1, '#ffe2ac']], 0, hz * h);
  wisps(s, { y0: 0, y1: 0.38, lit: '#ffd0a4', dark: '#7584a4', alpha: 0.85, seed: 25, stretch: 3.6, scale: 3.6, cut: 0 });
  glow(s, sx, sy, h * 0.6, '#ffc888', 0.8);
  g.fillStyle = '#fff8dc';
  g.beginPath(); g.arc(sx, sy, h * 0.036, 0, 7); g.fill();
  glow(s, sx, sy, h * 0.17, '#fff0b8', 0.8);
  for (let i = 0; i < 3; i++) {
    const t = i / 2, line = ridge(s, 0.325 + t * 0.07, 0.13 - t * 0.05, 1.5 + t * 0.5, i * 6 + 2, 6);
    if (i) pineRow(s, line, 5 * u, lerp(12, 24, t) * u, 5 * u, ['', '#8c8a96', '#5c6c70'][i]!, (x) => clamp(0.6 + noise(x / h * 4, i)));
    fillBelow(s, line, ['#b09cac', '#8c8a96', '#5c6c70'][i]!, ['#f2c3a0', '#dcb094', '#a89a84'][i]!, 0.26 + t * 0.07, 0.44 + t * 0.04);
    mist(s, '#ffdcb0', 0.41 + t * 0.02, 0.035, 0.75 - t * 0.2, i * 4 + 6);
  }

  const at = hillside(s, hz - 0.02, sx / h);
  const shed = at(-62, 150), man = at(0.9, 22);
  hut(s, shed[0], shed[1], shed[2] * 3.2);
  farmer(s, man[0], man[1], man[2] * 1.9);
  mist(s, '#ffdcb2', 0.45, 0.03, 0.5, 30);
  mist(s, '#ffd6ac', 0.53, 0.05, 0.12, 33);
  for (const [fx, H, lean] of [[0.045, 0.5, 0.1], [0.1, 0.36, -0.08]] as const) palm(g, fx * w, h, H * h, lean, 3 + H * 40, '#14231f', 'rgba(255,200,130,.45)');
  glow(s, sx, sy + 0.1 * h, h * 0.8, '#ffbe7a', 0.2);
  bloom(s, 0.3, 0.03);
  finish(s, { shadows: '#12344a', lights: '#ffd8a4', grade: 0.3, vignette: 0.5 });
}

const RISE = 2.1;
/** Ground height in metres before it is cut into steps: x across, z away from the eye, which sits at 0. */
const slope = (x: number, z: number): number =>
  -13 - z * 0.06 + 15 * fbm(x / 74 + 11, z / 92 + 8.4, 3) + 20 * smooth(-12, -120, x) + 9 * smooth(50, 190, x);

/**
 * The stepped hillside, marched front to back one column at a time so banks hide what lies behind them.
 * Returns a projector from a spot on the ground to [x px, y px, px per metre], moved to the nearest bund.
 */
function hillside(s: Stage, hz: number, sunX: number): (x: number, z: number) => [number, number, number] {
  const { g, w, h, a } = s, F = 0.95, vx = a * 0.42, W = Math.ceil(w), H = Math.ceil(h * 1.5);
  const [src, sg] = canvas(w / 2, h / 2);
  sg.drawImage(s.c, 0, 0, src.width, src.height);
  const sky = sg.getImageData(0, 0, src.width, src.height).data;
  const [view, vg] = canvas(W, H), img = vg.createImageData(W, H), out = img.data;
  const NEAR = 13, GROW = 1.0026, N = 1360, cut = 0.8;
  // Heights on a coarse grid in view space (angle by log distance) keep the noise affordable.
  const GX = 300, GZ = N / 8 + 2, grid = new Float32Array(GX * GZ), depth = (n: number): number => NEAR * GROW ** n;
  for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) { const z = depth(j * 8); grid[j * GX + i] = slope((((i / (GX - 2)) * a - vx) / F) * z, z); }
  const zs = Float64Array.from({ length: N }, (_, n) => depth(n));
  for (let c = 0; c < W; c++) {
    const sxp = (c / W) * a, ray = (sxp - vx) / F, gi = (c / W) * (GX - 2), i0 = gi | 0, fi = gi - i0, warm = Math.exp(-(((sxp - sunX) / 0.5) ** 2)), glare = Math.exp(-(((sxp - sunX) / 0.13) ** 2));
    let floor = H;
    for (let n = 0; n < N && floor > 0; n++) {
      const z = zs[n]!, j0 = n >> 3, fj = (n & 7) / 8, o = j0 * GX + i0;
      const ground = lerp(lerp(grid[o]!, grid[o + 1]!, fi), lerp(grid[o + GX]!, grid[o + GX + 1]!, fi), fj);
      const q = ground / RISE, id = Math.floor(q), fr = q - id, climb = fr > cut ? (fr - cut) / (1 - cut) : 0, bund = fr < 0.07 ? 1 - Math.abs(fr / 0.035 - 1) : 0;
      const top = (id + smooth(0, 1, climb)) * RISE + bund * 0.35, y = (hz - (F * top) / z) * H;
      if (y >= floor) continue;
      const row = Math.max(0, Math.floor(y)), x = ray * z, fog = 1 - Math.exp(-((z / 290) ** 1.5)), near = clamp(60 / z), kind = ((id % 5) + 5) % 5;
      let r: number, gr: number, b: number;
      if (climb > 0 || fr < 0.07) {
        // Banks face the viewer, away from the sun, so only their crests catch gold.
        const n1 = (noise(x * 0.7, top * 1.1 + z * 0.2) * 0.5 + noise(x * 5.3, top * 2.4 + z * 1.7) * 0.55) * clamp(26 / z), crest = (fr < 0.07 ? 0.75 : climb ** 4) * (0.8 + n1 * 0.6), v = 0.86 + n1 * 0.55;
        r = (26 + crest * (46 + 116 * warm)) * v; gr = (44 + crest * (52 + 66 * warm)) * v; b = (38 + crest * (16 + 22 * warm)) * v;
      } else {
        const yy = y / H, ripple = noise(x * 1.6, z * 0.9) * 0.006 * near, k = ((clamp(hz - (yy - hz) * 0.68 + ripple * 3, 0, hz) * src.height) | 0) * src.width + Math.min(src.width - 1, Math.max(0, ((sxp / a + ripple) * src.width) | 0));
        // A strip of the bank above shows upside down in the far side of each pool.
        const shade = smooth(cut - 0.13, cut - 0.05, fr + ripple * 5) * 0.7, dim = 1.06 - 0.16 * near, flare = glare * (0.5 + ripple * 60) * 0.5;
        r = sky[k * 4]! * dim + flare * 190; gr = sky[k * 4 + 1]! * dim + flare * 140; b = sky[k * 4 + 2]! * dim + flare * 70;
        r = lerp(r, 30, shade); gr = lerp(gr, 48, shade); b = lerp(b, 46, shade);
        if (kind === 1 || kind === 3) {
          const row2 = 0.5 + 0.5 * Math.sin(x * 9 + noise(z, id) * 1.5), tuft = clamp(0.34 + near * 0.5 * (row2 - 0.5) + near * noise(x * 4.1, z * 2.3) * 1.1) * (kind === 1 ? 1 : 0.6);
          r = lerp(r, 56 + 84 * warm, tuft); gr = lerp(gr, 88 + 58 * warm, tuft); b = lerp(b, 48, tuft);
        }
      }
      r = lerp(r, 250, fog * 0.85); gr = lerp(gr, 208, fog * 0.85); b = lerp(b, 166, fog * 0.85);
      for (let p = floor - 1; p >= row; p--) { const k = (p * W + c) * 4; out[k] = r; out[k + 1] = gr; out[k + 2] = b; out[k + 3] = 255; }
      floor = row;
    }
  }
  vg.putImageData(img, 0, 0);
  g.drawImage(view, 0, 0, w, h);
  return (x, z) => {
    for (let n = 0; n < 200; n++, z += 0.1) { const q = slope(x, z) / RISE; if (q - Math.floor(q) < 0.06) break; }
    const top = Math.floor(slope(x, z) / RISE) * RISE;
    return [(vx + (F * x) / z) * h, (hz - (F * top) / z) * h, (F / z) * h];
  };
}

function hut(s: Stage, x: number, y: number, k: number): void {
  const g = s.g;
  g.fillStyle = '#4a4440';
  for (const q of [-0.7, 0.62]) g.fillRect(x + q * k, y - k * 0.9, k * 0.1, k);
  g.fillRect(x - k * 0.6, y - k * 0.85, k * 1.2, k * 0.6);
  g.fillStyle = '#ffcf84';
  g.fillRect(x - k * 0.12, y - k * 0.72, k * 0.3, k * 0.38);
  const th = g.createLinearGradient(x - k, 0, x + k, 0);
  th.addColorStop(0, '#5a4c40'); th.addColorStop(1, '#e0a66c');
  g.fillStyle = th;
  g.beginPath(); g.moveTo(x - k * 1.15, y - k * 0.72); g.quadraticCurveTo(x - k * 0.4, y - k * 1.2, x - k * 0.2, y - k * 1.72); g.lineTo(x + k * 0.2, y - k * 1.72); g.quadraticCurveTo(x + k * 0.4, y - k * 1.2, x + k * 1.15, y - k * 0.72); g.fill();
  glow(s, x, y - k * 0.5, k * 2, '#ffb864', 0.45);
}

/** Someone walking the bank with a pole across the shoulder. */
function farmer(s: Stage, x: number, y: number, k: number): void {
  const g = s.g;
  g.save();
  g.translate(x, y); g.scale(k, k);
  g.fillStyle = g.strokeStyle = '#17221f';
  g.beginPath(); g.moveTo(-0.12, 0.02); g.lineTo(-0.05, -0.4); g.lineTo(0.02, -0.18); g.lineTo(0.12, 0.02); g.lineTo(0.18, 0); g.lineTo(0.11, -0.42); g.quadraticCurveTo(0.13, -0.66, 0.04, -0.76); g.lineTo(-0.06, -0.76); g.quadraticCurveTo(-0.14, -0.6, -0.11, -0.38); g.lineTo(-0.18, 0.0); g.fill();
  g.beginPath(); g.arc(0, -0.83, 0.065, 0, 7); g.fill();
  g.beginPath(); g.moveTo(-0.2, -0.83); g.lineTo(0, -1); g.lineTo(0.2, -0.83); g.quadraticCurveTo(0, -0.79, -0.2, -0.83); g.fill();
  g.lineWidth = 0.022;
  g.beginPath(); g.moveTo(-0.55, -0.66); g.quadraticCurveTo(0, -0.78, 0.55, -0.66); g.stroke();
  g.lineWidth = 0.009;
  g.beginPath(); for (const q of [-0.55, 0.55]) { g.moveTo(q, -0.66); g.lineTo(q - 0.1, -0.34); g.moveTo(q, -0.66); g.lineTo(q + 0.1, -0.34); } g.stroke();
  for (const q of [-0.55, 0.55]) { g.beginPath(); g.moveTo(q - 0.13, -0.34); g.lineTo(q + 0.13, -0.34); g.lineTo(q + 0.08, -0.2); g.lineTo(q - 0.08, -0.2); g.fill(); }
  g.restore();
}
