import { clamp, fbm, lerp, mulberry, noise, smooth } from '../noise';
import { bloom, fade, fillBelow, fillGradient, finish, glow, layerOf, mist, mix, ridge, shade, stars, type Stage } from '../kit';
import { wisps } from '../clouds';
import { palm } from '../trees';

/** A synthetic sunset: scanned sun, glass towers, and a lit grid on a wet black floor. */
export function neonArcade(s: Stage): void {
  const { g, w, h, u, a } = s;
  const hz = 0.6, vy = hz * h, sx = w * 0.37, sy = h * 0.43, R = h * 0.235;
  fillGradient(s, [[0, '#0a0626'], [0.25, '#2a1058'], [0.45, '#6e1f7e'], [0.57, '#d1458c'], [0.6, '#ff8a86'], [1, '#07041a']]);
  stars(s, 1500, 0.5, (_, y) => smooth(0.52, 0.1, y));
  wisps(s, { y0: 0.08, y1: 0.56, lit: '#ff7ab0', dark: '#3a1a6e', alpha: 0.6, seed: 19, stretch: 6, scale: 4, cut: 0.05 });
  glow(s, sx, sy, h * 0.75, '#ff5a9c', 0.7);
  // Sun sliced by bands that widen towards the horizon.
  const sun = layerOf(s), c = sun.g, lg = c.createLinearGradient(0, sy - R, 0, sy + R);
  lg.addColorStop(0, '#fff0a0'); lg.addColorStop(0.35, '#ffb25c'); lg.addColorStop(0.65, '#ff5f8c'); lg.addColorStop(1, '#c02ea8');
  c.fillStyle = lg;
  c.beginPath(); c.arc(sx, sy, R, 0, 7); c.fill();
  c.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9; i++) { const t = i / 8; c.fillRect(sx - R, sy + R * lerp(-0.02, 0.96, t), R * 2, R * lerp(0.012, 0.066, t)); }
  g.drawImage(sun.c, 0, 0);
  wisps(s, { y0: 0.36, y1: 0.6, lit: '#ffa0a8', dark: '#7a2a86', alpha: 0.5, seed: 41, stretch: 9, scale: 8, cut: 0.1 });

  // Hills in two tones of haze.
  fillBelow(s, (x) => Math.min(vy, ridge(s, 0.53, 0.14, 1.9, 13, 6, true)(x) + 0.05 * h * Math.exp(-(((x - sx) / (h * 0.4)) ** 2))), '#5a2480', '#b0438e', 0.46, hz);
  mist(s, '#ff7fa8', 0.59, 0.035, 0.6, 5, 'screen');
  for (let k = 0; k < 3; k++) skyline(s, vy, k);
  mist(s, '#ff6fae', hz - 0.005, 0.018, 0.6, 9, 'screen');

  // Floor: polished, so the sky comes back darkened and streaked; then the grid.
  const f = h * 0.8, EYE = 1;
  const mirror = layerOf(s), step = Math.max(1, Math.round(1.5 * u));
  for (let y = Math.round(vy); y < h; y += step) {
    const d = y - vy, t = d / (h - vy), src = clamp(vy - 1 - d * 1.15 - noise(Math.log(t + 0.03) * 60, 3) * 16 * t * u, 0, vy - 1);
    mirror.g.drawImage(s.c, 0, src, w, 1, noise(Math.log(t + 0.03) * 40, 8) * 9 * t * u, y, w, step);
  }
  g.drawImage(mirror.c, 0, 0);
  shade(s, (x, y, out) => {
    const t = (y - hz) / (1 - hz), n = fbm(x * 3 / (0.2 + t), Math.log(t + 0.04) * 6, 4);
    out[0] = 10; out[1] = 4; out[2] = 34; out[3] = clamp(lerp(0.3, 0.86, t ** 0.5) + n * 0.24);
  }, { y0: hz, rows: 360 });
  shade(s, (x, y, out) => {
    const d = Math.max(0.5 * u, y * h - vy), z = (EYE * f) / d, X = ((x * h - sx) / f) * z;
    // Line width follows the pixel footprint, so far lines melt into a glow instead of shimmering.
    const px = z / f, pz = (z * z) / (EYE * f), dx = Math.abs(X - Math.round(X)), dz = Math.abs(z / 0.8 - Math.round(z / 0.8)) * 0.8;
    const line = (q: number, p: number): number => Math.exp(-((q / (0.008 + p * 1.1)) ** 2)) * clamp(0.5 / (p * 9 + 0.5)) + 0.16 * Math.exp(-q * 9) * clamp(0.3 / (p * 6 + 0.3));
    const v = clamp(line(dx, px) + line(dz, pz)), far = Math.exp(-z / 9), side = clamp(Math.abs(x * h - sx) / (h * 0.95));
    out[0] = lerp(255, 72, side); out[1] = lerp(96, 168, side) ; out[2] = lerp(206, 255, side);
    out[3] = v * lerp(0.35, 0.95, far) * lerp(1, 0.5, smooth(0.62, 0.95, x / a)) * smooth(0, 0.03, y - hz);
  }, { y0: hz, rows: 1080, mode: 'screen' });
  glow(s, sx, vy, h * 0.6, '#ff6aa8', 0.5, 'screen', 0.12);

  palm(g, w * 0.085, h * 1.02, h * 0.74, 0.16, 5, '#0a0420', 'rgba(255,96,170,.6)'); palm(g, w * 0.02, h * 1.04, h * 0.56, 0.3, 11, '#0a0420', 'rgba(255,96,170,.6)'); palm(g, w * 0.155, h * 0.99, h * 0.4, -0.16, 23, '#0a0420', 'rgba(255,96,170,.6)');
  bloom(s, 0.75, 0.02);
  finish(s, { shadows: '#1a0a5c', lights: '#ff9ad0', grade: 0.25, vignette: 0.6 });
}

function skyline(s: Stage, base: number, k: number): void {
  const { g, w, h, u } = s, r = mulberry(300 + k * 17), t = k / 2, body = mix('#7c2f8c', '#12082e', t ** 0.7);
  for (let x = -20 * u; x < w;) {
    const fx = x / w, bw = lerp(20, 54, r()) * u * (0.7 + t * 0.5), mass = 0.35 + 0.9 * Math.exp(-(((fx - 0.17) / 0.11) ** 2)) + 0.85 * Math.exp(-(((fx - 0.56) / 0.09) ** 2)) - 0.14 * smooth(0.66, 0.8, fx);
    const bh = lerp(0.03, 0.15, r() ** 1.3) * h * mass * lerp(1.25, 0.85, t), y = base - bh, neon = r() < 0.6 ? '#35e6ff' : '#ff5ad0', lit = bh > 0.075 * h && r() < 0.6;
    const lg = g.createLinearGradient(x, 0, x + bw, 0), sunward = fx < 0.37;
    lg.addColorStop(sunward ? 1 : 0, mix(body, '#ff7aa8', 0.35)); lg.addColorStop(sunward ? 0.75 : 0.25, body); lg.addColorStop(sunward ? 0 : 1, body);
    g.fillStyle = lg;
    const cut = r();
    g.beginPath(); g.moveTo(x, base); g.lineTo(x, y + (cut < 0.2 ? bw * 0.5 : 0)); g.lineTo(x + bw * (cut > 0.8 ? 0.5 : cut < 0.2 ? 0.5 : 0), y); g.lineTo(x + bw, y + (cut > 0.8 ? bw * 0.4 : 0)); g.lineTo(x + bw, base); g.fill();
    if (k > 0) {
      const cols = Math.max(2, Math.floor(bw / (6.5 * u)));
      for (let n = Math.floor((bw * bh) / (150 * u * u)); n > 0; n--) {
        g.fillStyle = fade(r() < 0.6 ? '#ffb4dc' : '#8ef0ff', lerp(0.25, 0.9, r()));
        g.fillRect(x + 2.5 * u + Math.floor(r() * cols) * 6 * u, y + bw * 0.5 + Math.floor((r() * (bh - bw * 0.5)) / (7 * u)) * 7 * u, 2.6 * u, 3 * u);
      }
      if (lit) {
        g.strokeStyle = neon; g.lineWidth = 1.8 * u;
        g.beginPath(); g.moveTo(x + bw * 0.5, y - lerp(8, 34, r()) * u); g.lineTo(x + bw * 0.5, y); g.moveTo(x + 1, y + bw * 0.5); g.lineTo(x + 1, base); g.stroke();
        glow(s, x + bw * 0.5, y, 40 * u, neon, 0.4, 'lighter');
      }
    }
    x += bw * lerp(0.9, 1.5, r());
  }
}
