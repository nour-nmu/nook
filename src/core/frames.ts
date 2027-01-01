import { state } from './store';

/** Calls `step` with the elapsed milliseconds, at most as often as the user's setting allows. Returns how to stop. */
export function frames(step: (dt: number, t: number) => void): () => void {
  let id = 0, last = performance.now();
  const loop = (t: number) => {
    id = requestAnimationFrame(loop);
    const dt = t - last;
    // The slack keeps screens whose rate does not divide evenly from dropping every other frame.
    if (dt < 1000 / state.peek().style.fps - 4) return;
    last = t;
    step(Math.min(dt, 100), t);
  };
  id = requestAnimationFrame(loop);
  return () => cancelAnimationFrame(id);
}
