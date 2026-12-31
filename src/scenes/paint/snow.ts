import { fbm, lerp, smooth } from '../noise';
import { pineRow } from '../trees';
import { bloom, fade, fillBelow, fillGradient, finish, glow, mist, ridge, shade, type Ctx, type Stage } from '../kit';
import { wisps } from '../clouds';
import { drifts } from '../drifts';

export function snowfield(s: Stage): void {
  const { g, w, h, u, a, rand } = s;
  const hz = 0.56, sx = w * 0.33, sy = h * 0.4, vy = hz * h;
  fillGradient(s, [[0, '#3c5069'], [0.25, '#64809a'], [0.45, '#a9bcc8'], [0.56, '#dcdcd8'], [1, '#8ba3b8']]);
  wisps(s, { y0: 0, y1: 0.56, lit: '#d3dce2', dark: '#4a617c', alpha: 0.7, seed: 6, stretch: 3, scale: 2.8, cut: -0.05 });
  glow(s, sx, sy, h * 0.55, '#ffe9c8', 0.7);
  g.fillStyle = 'rgba(255,248,230,.9)';
  g.beginPath(); g.arc(sx, sy, h * 0.03, 0, 7); g.fill();
  const far = ridge(s, 0.49, 0.15, 1.3, 7, 7, true), mid = ridge(s, 0.545, 0.07, 1.8, 15, 6, true);
  fillBelow(s, far, '#8ea4b6', '#ccd2d4', 0.38, hz);
  mist(s, '#dfe2e0', 0.53, 0.045, 0.75, 3);
  fillBelow(s, mid, '#8298ac', '#cdd4d6', 0.49, hz + 0.02);
  mist(s, '#e4e6e3', 0.565, 0.03, 0.9, 9);

  drifts(s, { y0: 0.565, y1: 0.93, count: 6, swell: 2.1, crest: ['#ccd5dc', '#9db3cf'], foot: ['#92a7be', '#36547f'], seed: 12, light: '#fff3e0', lightX: sx / h, glowWidth: 0.62 }, (i) => {
    if (i === 1) pineRow(s, (x) => h * 0.583 - fbm(x / h * 2, 3, 2) * 10 * u, 9 * u, 40 * u, 5 * u, '#7389a0', (x) => smooth(0.66, 0.9, x / w) * 0.95 + smooth(0.16, 0.02, x / w) * 0.8);
    if (i > 0 && i < 5) mist(s, '#e0e6ea', lerp(0.565, 0.93, ((i - 1) / 5) ** 1.35) + 0.035, 0.025, 0.4 - i * 0.07, i * 6 + 50);
  });

  const fx = w * 0.585, fy = h * 0.735, k = h * 0.125;
  // Old fence, half buried, leading out to the horizon.
  g.strokeStyle = '#3d4a60';
  g.lineCap = 'round';
  let px = 0, py = 0;
  for (let i = 0; i < 13; i++) {
    const z = 1.32 ** i, x = w * 0.27 - (0.34 * h) / z, y = h * (0.572 + 0.36 / z), tall = (0.15 * h * lerp(0.75, 1.1, rand())) / z, lean = (rand() - 0.5) * tall * 0.35;
    g.globalAlpha = lerp(0.95, 0.3, i / 12);
    g.lineWidth = Math.max(0.8 * u, (13 * u) / z);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + lean, y - tall); g.stroke();
    if (i > 0) {
      g.lineWidth = Math.max(0.5 * u, (3 * u) / z);
      g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo((px + x) / 2, (py + y - tall * 0.8) / 2 + (24 * u) / z, x + lean * 0.8, y - tall * 0.8); g.stroke();
    }
    g.fillStyle = '#eef0f0';
    g.beginPath(); g.ellipse(x + lean, y - tall, (9 * u) / z, (5 * u) / z, 0, 0, 7); g.fill();
    g.fillStyle = '#b3c3d8';
    g.beginPath(); g.ellipse(x, y + (3 * u) / z, (26 * u) / z, (8 * u) / z, 0, 0, 7); g.fill();
    px = x + lean * 0.8; py = y - tall * 0.8;
  }
  g.globalAlpha = 1;
  // Trail of footprints wandering in from the lower right.
  for (let i = 0; i < 64; i++) {
    const t = i / 63, d = lerp(fy, h * 1.03, t ** 1.7), scale = (d - vy) / (fy - vy);
    const x = fx + (d - fy) * 0.75 + Math.sin(t * 5) * 26 * u * scale + (i % 2 ? 1 : -1) * 5.5 * u * scale;
    g.fillStyle = 'rgba(54,78,112,.5)';
    g.beginPath(); g.ellipse(x, d + 2 * u, 4.4 * u * scale, 2.2 * u * scale, 0.15, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,246,228,.4)';
    g.beginPath(); g.ellipse(x + 1.4 * u * scale, d + 3.6 * u * scale, 4.2 * u * scale, 0.9 * u * scale, 0.15, 0, 7); g.fill();
  }
  // Long shadow away from the sun.
  g.save();
  g.translate(fx, fy);
  g.transform(1, 0, -1.5, -0.62, 0, 0);
  g.filter = `blur(${2.5 * u}px)`;
  g.globalAlpha = 0.42;
  traveller(g, k, '#2c4468', '#2c4468');
  g.restore();
  g.save();
  g.translate(fx, fy);
  traveller(g, k, '#7c1f28', '#2a0d18');
  g.restore();

  // Spindrift skims the surface.
  for (const [y, al, seed] of [[0.6, 0.5, 2], [0.7, 0.32, 8], [0.86, 0.3, 5]] as const) {
    shade(s, (x, fy2, out) => {
      const n = fbm(x * 1.6 + seed, (fy2 + x * 0.05) * 26, 5) + fbm(x * 0.9, seed, 2) * 0.5, d = (fy2 - y) / 0.05;
      out[0] = 244; out[1] = 246; out[2] = 246; out[3] = smooth(0.0, 0.5, n) * al * Math.exp(-d * d);
    }, { y0: y - 0.1, y1: Math.min(1, y + 0.12), rows: 270 });
  }
  for (let i = 0; i < 330 * a; i++) {
    const r = rand() ** 3;
    g.fillStyle = fade('#ffffff', lerp(0.25, 0.8, rand()) * (1 - r * 0.5));
    g.beginPath(); g.ellipse(rand() * w, rand() * h, lerp(1, 4.4, r) * u, lerp(0.8, 3, r) * u, 0.3, 0, 7); g.fill();
  }
  bloom(s, 0.12, 0.04);
  finish(s, { shadows: '#1f3a6a', lights: '#ffe6c4', grade: 0.42, vignette: 0.6 });
}

/** Hooded figure from behind, cloak and scarf pulled by the wind. Origin at the feet, `k` tall. */
function traveller(g: Ctx, k: number, cloak: string, dark: string): void {
  g.scale(k, k);
  g.fillStyle = dark;
  g.beginPath(); g.moveTo(-0.09, 0.01); g.lineTo(-0.02, 0.01); g.lineTo(0, -0.25); g.lineTo(0.05, 0.02); g.lineTo(0.12, 0.02); g.lineTo(0.1, -0.3); g.lineTo(-0.08, -0.3); g.fill();
  const body = g.createLinearGradient(-0.25, 0, 0.35, 0);
  body.addColorStop(0, cloak); body.addColorStop(0.35, cloak); body.addColorStop(1, dark);
  g.fillStyle = body;
  g.beginPath();
  g.moveTo(-0.02, -0.99);
  g.bezierCurveTo(-0.13, -0.98, -0.12, -0.82, -0.14, -0.76);
  g.bezierCurveTo(-0.22, -0.6, -0.2, -0.3, -0.24, -0.1);
  g.quadraticCurveTo(-0.12, -0.06, -0.02, -0.1); g.quadraticCurveTo(0.14, -0.05, 0.25, -0.13); g.quadraticCurveTo(0.36, -0.16, 0.46, -0.27);
  g.bezierCurveTo(0.3, -0.36, 0.2, -0.6, 0.14, -0.76);
  g.bezierCurveTo(0.12, -0.9, 0.09, -0.99, -0.02, -0.99);
  g.fill();
  g.strokeStyle = dark;
  g.globalAlpha *= 0.7;
  g.lineWidth = 0.018;
  g.beginPath();
  g.moveTo(-0.02, -0.72); g.quadraticCurveTo(-0.06, -0.4, -0.09, -0.1);
  g.moveTo(0.05, -0.7); g.quadraticCurveTo(0.1, -0.35, 0.2, -0.15);
  g.moveTo(-0.13, -0.78); g.quadraticCurveTo(0, -0.7, 0.13, -0.78);
  g.stroke();
}
