/** Decides what the cat does. Pure and seedable: no DOM, no clock. */
import type { CatMode, Rect } from '../core/types';
import type { CatPose } from './sprites';

export interface World {
  floorY: number;
  width: number;
  mode: CatMode;
  mouse: { x: number; y: number } | null;
  /** Window tops, dock and so on, front to back. A top edge covered by an earlier rect is not used. */
  ledges: Rect[];
  catW: number;
  catH: number;
}
/** x,y is the top-left corner in px. */
export interface CatState { x: number; y: number; pose: CatPose; facing: 1 | -1 }
export interface Brain { step(dtMs: number, world: World): CatState; feed(): void; pet(): void }

type Act =
  | { kind: 'rest'; pose: 'sit' | 'sleep' | 'eat' | 'happy'; left: number }
  | { kind: 'go'; to: number; run: boolean }
  | { kind: 'leap'; x0: number; y0: number; x1: number; y1: number; t: number; ms: number }
  | { kind: 'fall'; v: number };

const TICK = 1 / 60;
/** After sleep or a stall the cat carries on from where it was instead of replaying the gap. */
const MAX_CATCH_UP_MS = 250;
const EAT_MS = 4200, HAPPY_MS = 2200;
/** How far a top edge may drift between steps and still carry the cat, in cat heights. */
const GRIP = 0.12;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(Math.max(lo, hi), v));

export function createBrain(rng: () => number = Math.random): Brain {
  let x = 0, feet = 0, facing: 1 | -1 = 1, started = false;
  let onLedge = false;
  let act: Act = { kind: 'rest', pose: 'sit', left: 1200 };
  /** A feed or pet asked for in mid-air waits for the landing. */
  let wanted: 'eat' | 'happy' | null = null;
  let mode: CatMode | null = null;
  let carry = 0;

  const between = (a: number, b: number): number => a + (b - a) * rng();
  const rest = (pose: 'sit' | 'sleep' | 'eat' | 'happy', left: number): Act => ({ kind: 'rest', pose, left });

  /** The top edge that carries the cat at this centre and height, if any. */
  function footing(w: World, centre: number, y: number, slack: number): Rect | undefined {
    const i = w.ledges.findIndex((r) => Math.abs(r.y - y) <= slack && centre >= r.x && centre <= r.x + r.w);
    return i >= 0 && !covered(w, i, centre) ? w.ledges[i] : undefined;
  }
  function covered(w: World, index: number, centre: number): boolean {
    const y = w.ledges[index]!.y;
    for (let i = 0; i < index; i++) {
      const r = w.ledges[i]!;
      if (centre > r.x && centre < r.x + r.w && y > r.y && y < r.y + r.h) return true;
    }
    return false;
  }

  /** Horizontal room on a ledge, keeping most of the body over it and on the screen. */
  function span(w: World, r: Rect): [number, number] {
    const lip = w.catW * 0.25;
    return [Math.max(0, r.x - lip), Math.min(w.width - w.catW, r.x + r.w - w.catW + lip)];
  }

  function leapTo(x1: number, y1: number, w: World): Act {
    if (Math.abs(x1 - x) > 1) facing = x1 > x ? 1 : -1;
    const dist = Math.hypot(x1 - x, y1 - feet);
    return { kind: 'leap', x0: x, y0: feet, x1, y1, t: 0, ms: clamp(320 + (dist / w.catH) * 75, 380, 950) };
  }

  /** A reachable ledge to jump up to, or null. */
  function pickLedge(w: World): { x: number; y: number } | null {
    const options: { x: number; y: number }[] = [];
    w.ledges.forEach((r, i) => {
      const [lo, hi] = span(w, r), rise = feet - r.y;
      if (hi < lo || r.w < w.catW * 0.8 || r.y < w.catH || r.y > w.floorY - w.catH * 0.3) return;
      if (rise < w.catH * 0.3 || rise > w.catH * 9) return;
      const at = clamp(x + between(-3, 3) * w.catW, lo, hi);
      if (Math.abs(at - x) > w.catW * 8 || covered(w, i, at + w.catW / 2)) return;
      options.push({ x: at, y: r.y });
    });
    return options.length ? options[Math.floor(rng() * options.length)]! : null;
  }

  function roam(w: World, ledge: Rect | undefined): Act {
    const dice = rng();
    const [lo, hi] = ledge ? span(w, ledge) : [0, w.width - w.catW];
    if (ledge && dice < 0.2) return leapTo(clamp(x + facing * w.catW * between(0.6, 2), 0, w.width - w.catW), w.floorY, w);
    if (dice < (ledge ? 0.32 : 0.24)) {
      const up = pickLedge(w);
      if (up) return leapTo(up.x, up.y, w);
    }
    if (dice < 0.68 && hi - lo > w.catW * 0.5) {
      const far = between(1.5, 9) * w.catW * (rng() < 0.5 ? -1 : 1);
      // Turn round rather than nudge a wall.
      const to = clamp(x + far, lo, hi), other = clamp(x - far, lo, hi);
      return { kind: 'go', to: Math.abs(to - x) >= Math.abs(other - x) || Math.abs(to - x) > w.catW ? to : other, run: rng() < 0.16 };
    }
    return dice < 0.88 ? rest('sit', between(2500, 8000)) : rest('sleep', between(12000, 32000));
  }

  /** Picks the next act. Called when idle, and every tick while the mode wants to interrupt. */
  function decide(w: World, ledge: Rect | undefined): void {
    const idle = act.kind === 'rest' && act.left <= 0;
    const busy = act.kind === 'rest' && !idle && (act.pose === 'eat' || act.pose === 'happy');
    if (busy) return;
    if (w.mode === 'roam') {
      if (idle) act = roam(w, ledge);
      return;
    }
    if (onLedge) { act = leapTo(clamp(x + facing * w.catW * 0.8, 0, w.width - w.catW), w.floorY, w); return; }
    if (w.mode === 'nap') {
      const corner = Math.max(0, w.width - w.catW);
      if (Math.abs(corner - x) > 1) act = { kind: 'go', to: corner, run: false };
      else { x = corner; facing = -1; act = rest('sleep', Infinity); }
      return;
    }
    const going = act.kind === 'go';
    if (!w.mouse || !Number.isFinite(w.mouse.x)) { if (idle || going) act = rest('sit', 500); return; }
    const to = clamp(w.mouse.x - w.catW / 2, 0, w.width - w.catW), gap = Math.abs(to - x);
    // Starts late and stops early, so a still mouse never makes the cat jitter.
    if (gap > w.catW * (going ? 0.7 : 1.4)) {
      const running = act.kind === 'go' && act.run;
      act = { kind: 'go', to, run: gap > w.catW * (running ? 3 : 5) };
    } else if (going || idle || (act.kind === 'rest' && act.pose === 'sleep')) act = rest('sit', 500);
  }

  function tick(w: World): void {
    if (act.kind === 'leap') {
      const target = act;
      const floor = Math.abs(target.y1 - w.floorY) < 1 || target.y1 > w.floorY;
      if (!floor && !footing(w, target.x1 + w.catW / 2, target.y1, w.catH * GRIP)) { act = { kind: 'fall', v: 0 }; onLedge = false; return; }
      act.t = Math.min(1, act.t + (TICK * 1000) / act.ms);
      const t = act.t, up = Math.max(0, act.y0 - act.y1), arc = w.catH * 0.7 + up * 0.12;
      x = act.x0 + (act.x1 - act.x0) * t;
      feet = act.y0 + (act.y1 - act.y0) * t - arc * 4 * t * (1 - t);
      if (t >= 1) { feet = floor ? w.floorY : act.y1; onLedge = !floor; land(); }
      return;
    }
    if (act.kind === 'fall') {
      act.v += w.catH * 34 * TICK;
      feet += act.v * TICK;
      if (feet >= w.floorY) { feet = w.floorY; onLedge = false; land(); }
      return;
    }
    let ledge: Rect | undefined;
    if (onLedge) {
      ledge = footing(w, x + w.catW / 2, feet, w.catH * GRIP);
      if (!ledge) { act = { kind: 'fall', v: 0 }; onLedge = false; return; }
      feet = ledge.y;
    } else feet = w.floorY;

    if (wanted) { act = rest(wanted, wanted === 'eat' ? EAT_MS : HAPPY_MS); wanted = null; }
    if (act.kind === 'rest') act.left -= TICK * 1000;
    decide(w, ledge);
    if (act.kind !== 'go') return;
    const [lo, hi] = ledge ? span(w, ledge) : [0, w.width - w.catW];
    const to = clamp(act.to, lo, hi), move = w.catW * (act.run ? 4.2 : 1.05) * TICK;
    if (Math.abs(to - x) > 0.5) facing = to > x ? 1 : -1;
    if (Math.abs(to - x) <= move) { x = to; act = rest('sit', w.mode === 'roam' ? between(600, 3500) : 0); }
    else x += facing * move;
  }
  const land = (): void => { act = rest('sit', between(500, 1600)); };

  function pose(): CatPose {
    switch (act.kind) {
      case 'rest': return act.pose;
      case 'go': return act.run ? 'run' : 'walk';
      default: return 'jump';
    }
  }

  return {
    step(dtMs, w) {
      const right = Math.max(0, w.width - w.catW);
      if (!started) {
        started = true;
        x = right * (w.mode === 'nap' ? 1 : between(0.25, 0.75));
        feet = w.floorY;
        facing = rng() < 0.5 ? 1 : -1;
      }
      if (mode !== w.mode) {
        // A new mode ends naps and strolls at once, but not a meal or a jump.
        if (mode && (act.kind === 'go' || (act.kind === 'rest' && (act.pose === 'sleep' || act.pose === 'sit')))) act = rest('sit', 0);
        mode = w.mode;
      }
      carry += dtMs > 0 ? Math.min(dtMs, MAX_CATCH_UP_MS) : 0;
      for (const ms = TICK * 1000; carry >= ms; carry -= ms) tick(w);
      // The screen may have shrunk since the last step.
      x = clamp(x, 0, right);
      if (feet > w.floorY || (!onLedge && act.kind !== 'leap' && act.kind !== 'fall')) feet = w.floorY;
      return { x, y: feet - w.catH, pose: pose(), facing };
    },
    feed() { wanted = 'eat'; },
    pet() { if (wanted !== 'eat' && !(act.kind === 'rest' && act.pose === 'eat')) wanted = 'happy'; },
  };
}
