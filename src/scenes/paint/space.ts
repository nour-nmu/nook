import { clamp, fbm, lerp, noise, smooth } from '../noise';
import { bloom, canvas, css, finish, glow, rgb, shade, stars, type Stage } from '../kit';

export function deepSpace(s: Stage): void {
  const { g, w, h, u, a, rand } = s;
  const cx = a * 0.36, cy = 0.44;
  // Domain-warped gas lit from a hot cluster, cut by lanes of dust.
  shade(s, (x, y, out) => {
    const wx = fbm(x * 1.5 + 3, y * 1.5, 4), wy = fbm(x * 1.5 + 20, y * 1.5 + 9, 4);
    const n = fbm(x * 1.7 + wx * 1.7, y * 1.7 + wy * 1.7, 6), fine = fbm(x * 5 + wx * 3, y * 5 + wy * 3, 5);
    const ax = (x - cx) * 0.8 + (y - cy) * 0.6, ay = (y - cy) * 0.8 - (x - cx) * 0.6;
    const band = Math.exp(-((ay / 0.3) ** 2) - ((ax / 0.95) ** 2)), core = Math.exp(-(Math.hypot(ax * 0.7, ay * 1.3) / 0.2));
    const gas = clamp((0.42 + n * 1.5 + fine * 0.35) * band * 1.25), dust = smooth(0.0, 0.32, fbm(x * 2.4 - wx * 2.2 + 7, y * 2.4 + wy * 2, 5) + 0.02) * band;
    const hue = clamp(0.5 + wx * 1.6 + (x - cx) * 0.35), lit = gas * (1 - dust * 0.8);
    out[0] = 5 + lit * lerp(214, 52, hue) + core * lit * 190 + dust * 26;
    out[1] = 6 + lit * lerp(62, 122, hue) + core * lit * 165 + dust * 8;
    out[2] = 17 + lit * lerp(142, 218, hue) + core * lit * 105 + dust * 14;
  }, { rows: 480 });
  stars(s, 5200, 1, (x, y) => {
    const ay = (y - cy) * 0.8 - (x - cx) * 0.6;
    return 0.3 + 0.75 * Math.exp(-((ay / 0.22) ** 2));
  });
  for (let i = 0; i < 9 * a; i++) spike(s, rand() * w, rand() * h, lerp(16, 58, rand() ** 3) * u, rand() < 0.6 ? '#bcd6ff' : '#ffd2b0');

  // Ringed giant: back half of the ring, sphere, then the front half.
  const px = w * 0.735, py = h * 0.58, R = h * 0.225, tilt = -0.36, flat = 0.24;
  const [ring, rg] = canvas(R * 5, R * 5 * flat);
  rg.setTransform(1, 0, 0, flat, ring.width / 2, ring.height / 2);
  for (let r = R * 1.32; r < R * 2.42; r += Math.max(1, 1.1 * u)) {
    const q = r / R, d = 0.55 + 0.75 * noise(q * 14, 3) + 0.4 * noise(q * 46, 8), gap = 1 - smooth(0.05, 0.015, Math.abs(q - 1.95));
    rg.strokeStyle = css([lerp(236, 170, (q - 1.3) / 1.1), lerp(196, 150, (q - 1.3) / 1.1), 168], clamp(d * 0.62 * gap * smooth(2.42, 2.2, q) * smooth(1.32, 1.45, q)));
    rg.lineWidth = 1.7 * u;
    rg.beginPath(); rg.arc(0, 0, r, 0, 7); rg.stroke();
  }
  // The planet's shadow falls across the far right of the ring.
  rg.globalCompositeOperation = 'source-atop';
  const sh = rg.createLinearGradient(R * 0.35, 0, R * 1.35, 0);
  sh.addColorStop(0, 'rgba(4,4,14,0)'); sh.addColorStop(0.3, 'rgba(4,4,14,.93)'); sh.addColorStop(0.75, 'rgba(4,4,14,.9)'); sh.addColorStop(1, 'rgba(4,4,14,.15)');
  rg.fillStyle = sh;
  rg.fillRect(-R * 3, -R * 6, R * 6, R * 6);
  const half = (front: boolean): void => {
    g.save();
    g.translate(px, py); g.rotate(tilt);
    g.drawImage(ring, 0, front ? ring.height / 2 : 0, ring.width, ring.height / 2, -ring.width / 2, front ? 0 : -ring.height / 2, ring.width, ring.height / 2);
    g.restore();
  };
  glow(s, px - R * 0.35, py - R * 0.35, R * 1.9, '#ff9f86', 0.28);
  half(false);
  const n = Math.round(R * 2 + 4), [ball, bg] = canvas(n, n), img = bg.createImageData(n, n), d = img.data;
  const L = [-0.68, -0.5, 0.42] as const, ln = Math.hypot(...L), ct = Math.cos(-tilt), st = Math.sin(-tilt);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const nx = (x + 0.5 - n / 2) / R, ny = (y + 0.5 - n / 2) / R, q = nx * nx + ny * ny, edge = clamp((1 - Math.sqrt(q)) * R + 0.5);
    if (edge <= 0) continue;
    const nz = Math.sqrt(Math.max(0, 1 - q)), rx = nx * ct - ny * st, ry = nx * st + ny * ct, lat = ry + nz * 0.24;
    const lon = Math.atan2(rx, nz), warp = fbm(lon * 1.6, lat * 7, 4);
    const band = clamp(0.5 + 0.75 * noise(lat * 6.5 + warp * 0.55, 2.5) + 0.3 * fbm(lon * 2.4 + warp, lat * 22, 3));
    const lam = (nx * L[0] + ny * L[1] + nz * L[2]) / ln, day = smooth(-0.12, 0.85, lam), rim = (1 - nz) ** 3 * smooth(-0.25, 0.5, lam);
    const shade2 = 1 - 0.55 * smooth(0.07, 0.02, Math.abs(ry - 0.16 - rx * 0.03 + nz * 0.1)) * smooth(-0.1, 0.4, lam), i = (y * n + x) * 4;
    d[i] = (lerp(118, 250, band) * day * shade2 + rim * 210 + 7);
    d[i + 1] = (lerp(62, 196, band) * day * shade2 + rim * 140 + 7);
    d[i + 2] = (lerp(98, 158, band) * day * shade2 + rim * 150 + 18);
    d[i + 3] = edge * 255;
  }
  bg.putImageData(img, 0, 0);
  g.drawImage(ball, px - n / 2, py - n / 2);
  half(true);
  // Small moon.
  const mx = w * 0.52, my = h * 0.79, mr = 17 * u, mg = g.createRadialGradient(mx - mr * 0.5, my - mr * 0.45, mr * 0.1, mx - mr * 0.25, my - mr * 0.2, mr * 1.25);
  mg.addColorStop(0, '#f2dccb'); mg.addColorStop(0.5, '#8d7480'); mg.addColorStop(1, '#0b0a1a');
  g.fillStyle = mg;
  g.beginPath(); g.arc(mx, my, mr, 0, 7); g.fill();
  bloom(s, 0.45, 0.025);
  finish(s, { shadows: '#14104a', lights: '#ffc0d0', grade: 0.2, vignette: 0.5, grain: 0.6 });
}

/** Bright star with a soft four-point diffraction cross. */
function spike(s: Stage, x: number, y: number, r: number, color: string): void {
  const g = s.g, c = rgb(color);
  glow(s, x, y, r * 0.55, color, 0.7, 'lighter');
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.translate(x, y);
  for (let i = 0; i < 2; i++) {
    const lg = g.createLinearGradient(-r, 0, r, 0);
    lg.addColorStop(0, css(c, 0)); lg.addColorStop(0.5, css(c, 0.85)); lg.addColorStop(1, css(c, 0));
    g.fillStyle = lg;
    g.beginPath(); g.moveTo(-r, 0); g.quadraticCurveTo(0, -r * 0.022, r, 0); g.quadraticCurveTo(0, r * 0.022, -r, 0); g.fill();
    g.rotate(Math.PI / 2);
  }
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(0, 0, r * 0.045, 0, 7); g.fill();
  g.restore();
}
