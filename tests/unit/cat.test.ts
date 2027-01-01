import { describe, expect, it } from 'vitest';
import { createBrain, type CatState, type World } from '../../src/cat/brain';
import { BREED_NAMES, CAT_H, CAT_W, catFrame, catPixels, type CatPose } from '../../src/cat/sprites';
import { BREEDS } from '../../src/core/types';
import { mulberry } from '../../src/scenes/noise';

const POSES: CatPose[] = ['sit', 'walk', 'run', 'sleep', 'eat', 'happy', 'jump'];
const world = (over: Partial<World> = {}): World => ({ floorY: 1000, width: 1600, mode: 'roam', mouse: null, ledges: [], catW: 56, catH: 44, ...over });
const shelf = { x: 100, y: 850, w: 1400, h: 100 };

/** Steps until `stop` says so and returns the states seen. */
function run(brain: ReturnType<typeof createBrain>, w: World, ms: number, stop: (s: CatState) => boolean = () => false, dt = 33): CatState[] {
  const seen: CatState[] = [];
  for (let t = 0; t < ms; t += dt) {
    const s = brain.step(dt, w);
    seen.push(s);
    if (stop(s)) break;
  }
  return seen;
}
const last = (s: CatState[]): CatState => s[s.length - 1]!;
/** A brain that has just settled on the shelf. */
function perched(w: World): ReturnType<typeof createBrain> {
  for (let seed = 1; seed < 20; seed++) {
    const brain = createBrain(mulberry(seed));
    const s = last(run(brain, w, 300_000, (q) => q.pose === 'sit' && Math.abs(q.y + w.catH - shelf.y) < 0.01));
    if (Math.abs(s.y + w.catH - shelf.y) < 0.01) return brain;
  }
  throw new Error('never jumped up');
}

describe('brain', () => {
  it('stays on the screen in every mode and does a bit of everything', () => {
    for (const mode of ['roam', 'follow', 'nap'] as const) for (let seed = 1; seed <= 6; seed++) {
      const brain = createBrain(mulberry(seed)), wander = mulberry(seed + 99), poses = new Set<CatPose>();
      const w = world({ mode, ledges: [shelf, { x: 400, y: 600, w: 500, h: 300 }] });
      for (let i = 0; i < 12_000; i++) {
        if (i % 90 === 0) w.mouse = { x: wander() * 2000 - 200, y: 300 };
        const s = brain.step(33, w);
        poses.add(s.pose);
        // One `expect` for each of 216,000 steps would take longer than the cat.
        if (!(s.x >= 0 && s.x <= w.width - w.catW && s.y + w.catH <= w.floorY && s.y > -w.catH)) expect.fail(`${mode}, seed ${seed}, step ${i}: at ${s.x}, ${s.y}`);
      }
      if (mode === 'roam') for (const p of ['sit', 'walk', 'jump', 'sleep'] as const) expect(poses, `seed ${seed}`).toContain(p);
    }
  });

  it('repeats exactly for the same seed', () => {
    const play = (): CatState[] => run(createBrain(mulberry(5)), world({ ledges: [shelf] }), 120_000);
    expect(play()).toEqual(play());
  });

  it('falls to the floor when its ledge vanishes or moves away', () => {
    for (const ledges of [[], [{ ...shelf, y: 500 }], [{ ...shelf, x: 5000 }]]) {
      const w = world({ ledges: [shelf] }), brain = perched(w);
      w.ledges = ledges;
      const seen = run(brain, w, 2000, (s) => s.y + w.catH === w.floorY);
      expect(seen[1]!.pose).toBe('jump');
      expect(last(seen).y + w.catH).toBe(w.floorY);
    }
  });

  it('rides a ledge that drifts slightly and ignores one hidden by a nearer window', () => {
    const w = world({ ledges: [shelf] }), brain = perched(w);
    w.ledges = [{ ...shelf, y: shelf.y + 2 }];
    expect(brain.step(33, w).y + w.catH).toBe(shelf.y + 2);
    const hidden = world({ ledges: [{ x: 0, y: -10, w: 1600, h: 1010 }, shelf] });
    for (const s of run(createBrain(mulberry(3)), hidden, 200_000)) expect(s.y + hidden.catH).toBe(hidden.floorY);
  });

  it('follows the mouse, sits beside it, and comes down from a ledge to do so', () => {
    const w = world({ ledges: [shelf] }), brain = perched(w);
    w.mode = 'follow';
    w.mouse = { x: 1500, y: 200 };
    expect(run(brain, w, 20_000).some((s) => s.pose === 'run' || s.pose === 'walk')).toBe(true);
    let s = brain.step(33, w);
    expect(s.pose).toBe('sit');
    expect(s.y + w.catH).toBe(w.floorY);
    expect(Math.abs(s.x + w.catW / 2 - 1500)).toBeLessThan(w.catW * 1.5);
    w.mouse = { x: 60, y: 200 };
    s = brain.step(33, w);
    expect([s.pose, s.facing]).toEqual(['run', -1]);
    w.mouse = null;
    expect(last(run(brain, w, 1000)).pose).toBe('sit');
  });

  it('naps in the right corner and follows it when the screen resizes', () => {
    const w = world({ mode: 'nap' }), brain = createBrain(mulberry(2));
    let s = last(run(brain, w, 60_000));
    expect(s).toMatchObject({ x: w.width - w.catW, pose: 'sleep' });
    w.width = 900; w.floorY = 700;
    s = brain.step(33, w);
    expect([s.x, s.y]).toEqual([900 - w.catW, 700 - w.catH]);
    w.width = 1200;
    s = last(run(brain, w, 30_000));
    expect(s).toMatchObject({ x: 1200 - w.catW, pose: 'sleep' });
  });

  it('eats when fed, is happy when petted, then goes back to its nap', () => {
    const w = world({ mode: 'nap' }), brain = createBrain(mulberry(2));
    run(brain, w, 60_000);
    brain.feed();
    expect(brain.step(33, w).pose).toBe('eat');
    brain.pet();
    expect(brain.step(33, w).pose).toBe('eat');
    run(brain, w, 5000);
    brain.pet();
    expect(brain.step(33, w).pose).toBe('happy');
    expect(last(run(brain, w, 4000)).pose).toBe('sleep');
  });

  it('survives huge, zero, negative and broken time steps and a screen narrower than the cat', () => {
    const w = world({ ledges: [shelf] }), brain = createBrain(mulberry(4));
    for (const dt of [1e9, 0, -50, NaN, Infinity, 16]) for (let i = 0; i < 50; i++) {
      const s = brain.step(dt, w);
      expect(Number.isFinite(s.x) && Number.isFinite(s.y)).toBe(true);
      expect(s.x >= 0 && s.x <= w.width - w.catW && s.y + w.catH <= w.floorY).toBe(true);
    }
    w.width = 20;
    for (const s of run(brain, w, 20_000)) expect(s.x).toBe(0);
  });
});

describe('sprites', () => {
  it('names and draws every breed in every pose, standing on the bottom row', () => {
    for (const breed of BREEDS) {
      expect(BREED_NAMES[breed]).toBeTruthy();
      for (const pose of POSES) {
        const px = catPixels(breed, pose, 0);
        expect(px).toHaveLength(CAT_W * CAT_H);
        expect(px.filter(Boolean).length).toBeGreaterThan(150);
        for (const c of px) if (c) expect(c).toMatch(/^#[0-9a-f]{6}$/);
        if (pose !== 'run' && pose !== 'jump') expect(px.slice(-CAT_W).some(Boolean), pose).toBe(true);
      }
    }
  });
  it('gives each breed its own coat', () => {
    expect(new Set(BREEDS.map((b) => catPixels(b, 'walk', 0).join())).size).toBe(BREEDS.length);
  });
  it('animates every pose and opens its eyes at rest', () => {
    for (const pose of POSES) expect(new Set(Array.from({ length: 400 }, (_, i) => catFrame(pose, i * 37))).size).toBeGreaterThan(1);
    expect(catFrame('sit', 0)).toBe(0);
    expect(catFrame('walk', NaN)).toBe(0);
  });
});
