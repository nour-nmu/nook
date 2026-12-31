import type { Rect } from './types';

export type Paper = 'glass' | 'dark' | 'white' | 'blueprint';
export type Tool = 'select' | 'pen' | 'text' | 'note' | 'arrow' | 'box' | 'circle' | 'eraser';
interface Base { id: string; color: string }
export type Item =
  | Base & { kind: 'pen'; points: number[]; size: number }
  | Base & { kind: 'arrow' | 'box' | 'circle'; x: number; y: number; w: number; h: number }
  | Base & { kind: 'text' | 'note'; x: number; y: number; w: number; h: number; text: string }
  | Base & { kind: 'image'; x: number; y: number; w: number; h: number; src: string };
export interface Board { id: string; name: string; paper: Paper; items: Item[] }

export function bounds(i: Item): Rect {
  if (i.kind !== 'pen') return { x: Math.min(i.x, i.x + i.w), y: Math.min(i.y, i.y + i.h), w: Math.abs(i.w), h: Math.abs(i.h) };
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (let n = 0; n < i.points.length; n += 2) {
    x1 = Math.min(x1, i.points[n]); x2 = Math.max(x2, i.points[n]);
    y1 = Math.min(y1, i.points[n + 1]); y2 = Math.max(y2, i.points[n + 1]);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

const segment = (px: number, py: number, ax: number, ay: number, bx: number, by: number): number => {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};

/** Topmost item under a point. Strokes need the pointer near the line itself, everything else is hit by its box. */
export function hit(items: Item[], x: number, y: number, slack = 6): Item | null {
  for (let n = items.length - 1; n >= 0; n--) {
    const i = items[n], b = bounds(i);
    if (x < b.x - slack || y < b.y - slack || x > b.x + b.w + slack || y > b.y + b.h + slack) continue;
    if (i.kind === 'arrow') { if (segment(x, y, i.x, i.y, i.x + i.w, i.y + i.h) <= slack) return i; continue; }
    if (i.kind !== 'pen') return i;
    const p = i.points;
    for (let k = 0; k < p.length; k += 2) {
      const m = Math.min(k + 2, p.length - 2);
      if (segment(x, y, p[k], p[k + 1], p[m], p[m + 1]) <= slack + i.size / 2) return i;
    }
  }
  return null;
}

export const move = (i: Item, dx: number, dy: number): Item =>
  i.kind === 'pen' ? { ...i, points: i.points.map((v, n) => v + (n % 2 ? dy : dx)) } : { ...i, x: i.x + dx, y: i.y + dy };

export function smoothPath(p: number[]): string {
  if (p.length < 4) return `M${p[0]} ${p[1]}l.01 0`;
  let d = `M${p[0]} ${p[1]}`;
  for (let i = 2; i < p.length - 2; i += 2) d += `Q${p[i]} ${p[i + 1]} ${(p[i] + p[i + 2]) / 2} ${(p[i + 1] + p[i + 3]) / 2}`;
  return `${d}L${p[p.length - 2]} ${p[p.length - 1]}`;
}

/** Pack the pictures into columns of equal width; everything else stays put. */
export function tidy(items: Item[], width: number, gap = 14): Item[] {
  const count = items.filter((i) => i.kind === 'image').length;
  if (!count) return items;
  const cols = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(count))));
  const w = Math.min(300, (width - gap * (cols + 1)) / cols);
  const tops = Array<number>(cols).fill(gap + 50);
  return items.map((i) => {
    if (i.kind !== 'image') return i;
    const c = tops.indexOf(Math.min(...tops)), h = (i.h / i.w) * w, y = tops[c];
    tops[c] += h + gap;
    return { ...i, x: gap + c * (w + gap), y, w, h };
  });
}
