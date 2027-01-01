import { state } from './store';

/** Calls `step` with the elapsed milliseconds, at most as often as the user's setting allows. A step can return how long
 *  nothing will change, and the computer rests until then. Returns how to stop. */
export function frames(step: (dt: number, t: number) => number | void): () => void {
  let id = 0, timer = 0, last = performance.now();
  const next = () => { id = requestAnimationFrame(loop); };
  const loop = (t: number) => {
    const dt = t - last;
    // The slack keeps screens whose rate does not divide evenly from dropping every other frame.
    if (dt < 1000 / state.peek().style.fps - 4) return next();
    last = t;
    const rest = step(Math.min(dt, 100), t);
    if (rest) timer = window.setTimeout(next, rest); else next();
  };
  next();
  return () => { cancelAnimationFrame(id); clearTimeout(timer); };
}
