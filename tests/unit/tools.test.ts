import { describe, expect, it } from 'vitest';
import { bounds, hit, move, tidy, type Item } from '../../src/core/board';
import { cutOut } from '../../src/core/cutout';
import { bytes } from '../../src/core/format';

const pen: Item = { id: 'p', kind: 'pen', color: '#fff', size: 4, points: [0, 0, 100, 100] };
const box: Item = { id: 'b', kind: 'box', color: '#fff', x: 50, y: 0, w: -20, h: 20 };
const image = (id: string, w: number, h: number): Item => ({ id, kind: 'image', color: '', x: 0, y: 0, w, h, src: '' });

describe('board', () => {
  it('handles shapes drawn backwards', () => expect(bounds(box)).toEqual({ x: 30, y: 0, w: 20, h: 20 }));
  it('hits strokes near the line only, topmost first', () => {
    expect(hit([pen], 50, 52)?.id).toBe('p');
    expect(hit([pen], 90, 10)).toBeNull();
    expect(hit([pen, box], 32, 15)?.id).toBe('b');
  });
  it('moves strokes', () => expect(bounds(move(pen, 5, -5))).toEqual({ x: 5, y: -5, w: 100, h: 100 }));
  it('tidies pictures without overlap and leaves the rest alone', () => {
    const out = tidy([pen, image('1', 200, 100), image('2', 100, 200), image('3', 50, 50)], 800);
    expect(out[0]).toBe(pen);
    const r = out.slice(1).map(bounds);
    for (const a of r) for (const b of r) if (a !== b) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
    expect(r[0].w / r[0].h).toBeCloseTo(2);
  });
});

describe('background removal', () => {
  const picture = (size: number, inside: (x: number, y: number) => boolean) => {
    const px = new Uint8ClampedArray(size * size * 4);
    for (let i = 0; i < size * size; i++) px.set(inside(i % size, Math.floor(i / size)) ? [200, 40, 40, 255] : [240, 240, 240, 255], i * 4);
    return px;
  };
  it('clears the background and keeps the subject, holes included', () => {
    const px = picture(40, (x, y) => x > 9 && x < 30 && y > 9 && y < 30 && !(x === 20 && y === 20));
    expect(cutOut(px, 40, 40)).toBeCloseTo(0.75, 1);
    expect(px[3]).toBe(0);
    expect(px[(15 * 40 + 15) * 4 + 3]).toBe(255);
    expect(px[(20 * 40 + 20) * 4 + 3]).toBe(255);
  });
  it('keeps a subject that touches the edge', () => {
    const px = picture(40, (x, y) => x > 14 && x < 26 && y > 20);
    cutOut(px, 40, 40);
    expect(px[(39 * 40 + 20) * 4 + 3]).toBe(255);
  });
  it('survives a one-pixel picture', () => expect(cutOut(new Uint8ClampedArray([1, 2, 3, 255]), 1, 1)).toBe(1));
});

it('formats sizes', () => expect([0, 900, 1536, 3.4e9].map(bytes)).toEqual(['0 B', '900 B', '1.5 KB', '3.2 GB']));
