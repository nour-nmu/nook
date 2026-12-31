import { describe, expect, it } from 'vitest';
import * as focus from '../../src/core/focus';
import { applyLook, defaultState, hydrate, LOOKS, nextLook } from '../../src/core/looks';
import { lineAt, parseLrc } from '../../src/core/lyrics';
import { clockText, dayKey, daysUntil, moon, trackTime, weekOf } from '../../src/core/time';

describe('lyrics', () => {
  it('parses tags, fractions and repeated stamps in order', () => {
    expect(parseLrc('[ar:Someone]\n[00:10.5]b\r\n[00:01.25][01:00]a\nno stamp')).toEqual([{ at: 1250, text: 'a' }, { at: 10_500, text: 'b' }, { at: 60_000, text: 'a' }]);
  });
  it('finds the current line', () => {
    const l = parseLrc('[00:01]a\n[00:05]b');
    expect([0, 1000, 4999, 5000, 99_999].map((t) => lineAt(l, t))).toEqual([-1, 0, 0, 1, 1]);
    expect(lineAt([], 5)).toBe(-1);
  });
});

describe('time', () => {
  it('formats', () => {
    expect(clockText(25 * 60_000)).toBe('25:00');
    expect(clockText(-5)).toBe('00:00');
    expect(trackTime(65_900)).toBe('1:05');
    expect(dayKey(new Date(2027, 0, 3))).toBe('2027-01-03');
  });
  it('starts weeks on Monday, across a year boundary', () => {
    const w = weekOf(new Date(2026, 11, 31)).map(dayKey);
    expect(w[0]).toBe('2026-12-28');
    expect(w[6]).toBe('2027-01-03');
    expect(dayKey(weekOf(new Date(2027, 0, 3))[0])).toBe('2026-12-28');
  });
  it('counts calendar days, not hours', () => {
    expect(daysUntil('2027-01-01', new Date(2026, 11, 31, 23, 59))).toBe(1);
    expect(daysUntil('2026-12-30', new Date(2026, 11, 31))).toBe(-1);
    expect(daysUntil('', new Date())).toBeNaN();
  });
  it('knows real moon phases', () => {
    expect(moon(new Date(Date.UTC(2024, 0, 25, 17, 54))).name).toBe('Full moon');
    expect(moon(new Date(Date.UTC(2024, 3, 8, 18, 21))).name).toBe('New moon');
    expect(moon(new Date(Date.UTC(2024, 0, 18, 3, 53))).name).toBe('First quarter');
  });
});

describe('focus timer', () => {
  it('starts, pauses, resumes and finishes', () => {
    let f = focus.setLength(25);
    f = focus.start(f, 1000);
    expect(focus.remaining(f, 61_000)).toBe(24 * 60_000);
    f = focus.pause(f, 61_000);
    expect(focus.isRunning(f)).toBe(false);
    f = focus.toggle(f, 500_000);
    expect(focus.isFinished(f, 500_000 + 24 * 60_000)).toBe(true);
    expect(focus.remaining(focus.reset(f), 0)).toBe(25 * 60_000);
  });
});

describe('state', () => {
  it('fills gaps in an older file and keeps what was saved', () => {
    const s = hydrate({ city: 'Lagos', parts: { cat: false } as never });
    expect(s.city).toBe('Lagos');
    expect(s.parts).toMatchObject({ cat: false, dock: false, replaceTaskbar: false, autostart: false });
  });
  it('cycles through every look', () => {
    const seen = new Set<string>();
    let id: string | null = null;
    for (let i = 0; i < LOOKS.length; i++) { id = nextLook(id).id; seen.add(id); }
    expect(seen.size).toBe(LOOKS.length);
  });
  it('keeps the cat name when a look changes the breed', () => {
    const s = defaultState();
    s.cat.name = 'Miso';
    expect(applyLook(LOOKS[0], s).cat).toMatchObject({ name: 'Miso', breed: LOOKS[0].breed });
  });
});
