import type { State } from './types';

type Focus = State['focus'];
export const isRunning = (f: Focus): boolean => f.endsAt !== null;
export const remaining = (f: Focus, now: number): number =>
  f.endsAt !== null ? Math.max(0, f.endsAt - now) : f.leftMs ?? f.minutes * 60_000;
export const setLength = (minutes: number): Focus => ({ minutes, endsAt: null, leftMs: null });
export const start = (f: Focus, now: number): Focus => ({ ...f, endsAt: now + remaining(f, now), leftMs: null });
export const pause = (f: Focus, now: number): Focus => ({ ...f, endsAt: null, leftMs: remaining(f, now) });
export const reset = (f: Focus): Focus => setLength(f.minutes);
export const isFinished = (f: Focus, now: number): boolean => f.endsAt !== null && f.endsAt <= now;
export const toggle = (f: Focus, now: number): Focus => (isRunning(f) ? pause(f, now) : start(f, now));
