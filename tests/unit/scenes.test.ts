import { describe, expect, it } from 'vitest';
import { EFFECTS, SCENES } from '../../src/core/types';
import { createEffect, SCENE_INFO } from '../../src/scenes';
import { mix } from '../../src/scenes/kit';
import { fbm, mulberry } from '../../src/scenes/noise';

const luma = (hex: string): number => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

describe('scenes', () => {
  it('describes every scene with a dark, a mid and a vivid colour', () => {
    expect(Object.keys(SCENE_INFO).sort()).toEqual([...SCENES].sort());
    for (const id of SCENES) {
      const { name, accent, tint, dark } = SCENE_INFO[id];
      expect(name).toBeTruthy();
      for (const c of [accent, tint, dark]) expect(c).toMatch(/^#[0-9a-f]{6}$/);
      expect(luma(dark), id).toBeLessThan(0.16);
      expect(luma(tint), id).toBeGreaterThan(luma(dark));
      expect(luma(accent), id).toBeGreaterThan(luma(tint));
    }
    expect(new Set(SCENES.map((id) => SCENE_INFO[id].name)).size).toBe(SCENES.length);
  });
  it('has a still effect that touches nothing', () => {
    expect(EFFECTS).toContain('still');
    expect(() => createEffect('still', 100, 100, '#ffffff').step(null as never, 16, 0)).not.toThrow();
  });
  it('mixes colours to hex so results can be mixed again', () => {
    expect(mix(mix('#000000', '#ffffff', 0.5), '#ffffff', 1)).toBe('#ffffff');
    expect(mix('#102030', '#ffffff', 0)).toBe('#102030');
  });
  it('is seeded', () => {
    const a = mulberry(3), b = mulberry(3);
    for (let i = 0; i < 20; i++) expect(a()).toBe(b());
    for (let i = 0; i < 500; i++) expect(Math.abs(fbm(i * 0.37, i * 0.11, 5))).toBeLessThan(1.5);
  });
});
