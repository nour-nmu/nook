/** Rolling snow: overlapping smooth crests, bright where they face the light and blue in their hollows. */
import { clamp, fbm, lerp, smooth } from './noise';
import { fillBelow, mix, ridge, rgb, shade, type Stage } from './kit';

export interface DriftOpts {
  y0: number; y1: number; count: number;
  /** Colours at the crest and at the foot of a drift, far then near. */
  crest: readonly [string, string];
  foot: readonly [string, string];
  seed: number;
  light: string;
  /** Column the light stands over, in units of the height, and how far it spreads. */
  lightX: number;
  glowWidth: number;
  /** Height of the swells, 1 by default. */
  swell?: number;
}

/** `between` runs before each drift is laid, so things can stand behind it. */
export function drifts(s: Stage, o: DriftOpts, between?: (index: number) => void): void {
  const light = rgb(o.light);
  for (let i = 0; i < o.count; i++) {
    const t = i / (o.count - 1), y = lerp(o.y0, o.y1, t ** 1.35), amp = lerp(0.012, 0.075, t) * (o.swell ?? 1), tall = lerp(0.05, 0.2, t);
    between?.(i);
    const line = ridge(s, y, amp, lerp(2.2, 0.9, t), o.seed + i * 4, 2);
    const clip = fillBelow(s, line, mix(o.crest[0], o.crest[1], t), mix(o.foot[0], o.foot[1], t), y - amp * 0.3, y + tall);
    const slopeAt = (px: number): number => (line(px + 0.02 * s.h) - line(px - 0.02 * s.h)) / (0.04 * s.h);
    shade(s, (x, fy, out) => {
      const px = x * s.h, d = fy - line(px) / s.h, side = clamp((x - o.lightX) * 3, -1, 1);
      // Wind-packed ripples follow the crest and fade down the slope.
      const w = fbm(x * lerp(7, 2.4, t) + i * 9, d * 14, 3) * 0.03, n = fbm(x * lerp(9, 3, t) + i * 5, (d + w) * lerp(120, 34, t), 4);
      const face = clamp(0.5 + side * -slopeAt(px) * 3), near = Math.exp(-(((x - o.lightX) / o.glowWidth) ** 2));
      out[0] = light[0]; out[1] = light[1]; out[2] = light[2];
      out[3] = clamp((0.25 + near * 0.75) * (face * 0.42 + n * 0.5) * smooth(tall * 1.1, 0, d) + near * 0.6 * smooth(0.006 + 0.008 * t, 0, d));
    }, { y0: clamp(y - amp), y1: clamp(y + tall * 1.2), rows: 400, clip });
  }
}
