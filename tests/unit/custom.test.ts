import { describe, expect, it } from 'vitest';
import { monthGrid, yearProgress, zoneOffset } from '../../src/core/calendar';
import { applyLook, hydrate, LOOKS } from '../../src/core/looks';
import { palette } from '../../src/core/own';
import type { State } from '../../src/core/types';

describe('calendar', () => {
  it('starts on a Monday and holds the whole month', () => {
    const grid = monthGrid(new Date(2027, 1, 14));
    expect(grid).toHaveLength(42);
    expect(grid[0].getDay()).toBe(1);
    expect(grid.filter((d) => d.getMonth() === 1)).toHaveLength(28);
  });
  it('counts days of normal and leap years', () => {
    expect(yearProgress(new Date(2027, 0, 1))).toEqual({ day: 1, days: 365 });
    expect(yearProgress(new Date(2028, 11, 31))).toEqual({ day: 366, days: 366 });
  });
  it('tells the distance between zones', () => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(zoneOffset(here)).toBe('same time');
    const winter = new Date('2027-01-10T12:00:00Z');
    const num = (z: string) => parseFloat(zoneOffset(z, winter)) || 0;
    expect(num('Asia/Kolkata') - num('UTC')).toBe(5.5);
  });
});

describe('saves of version 1', () => {
  const { style: _style, own: _own, ...rest } = hydrate(null);
  const old = { ...rest, version: 1, cursor: '#ff4f8b' } as unknown as State;
  it('lose the heart cursor and gain the new settings', () => {
    const s = hydrate(old);
    expect(s).toMatchObject({ version: 2, cursor: null, own: [], style: { notchOver: 'slim', fps: 60 } });
  });
  it('keep a cursor picked in version 2', () => {
    const cursor = { file: 'a.png', size: 32, hotX: 0, hotY: 0 };
    expect(hydrate({ ...hydrate(null), cursor }).cursor).toEqual(cursor);
  });
  it('looks never touch the cursor', () => {
    for (const l of LOOKS) expect(applyLook(l, hydrate(null))).not.toHaveProperty('cursor');
  });
});

describe('palette', () => {
  const px = (...colors: number[][]) => new Uint8ClampedArray(colors.flatMap((c) => [...c, 255]));
  it('takes the lively colour as accent and keeps glass and back dark enough', () => {
    const p = palette(px([20, 40, 60], [20, 40, 60], [20, 40, 60], [220, 30, 40]));
    expect(parseInt(p.accent.slice(1, 3), 16)).toBeGreaterThan(200);
    expect(parseInt(p.dark.slice(1, 3), 16)).toBeLessThan(60);
  });
  it('survives black and white pictures', () => {
    expect(palette(px([0, 0, 0])).accent).toMatch(/^#[0-9a-f]{6}$/);
    expect(palette(px([255, 255, 255])).tint).toMatch(/^#[0-9a-f]{6}$/);
  });
});
