import { useEffect } from 'preact/hooks';
import { backend, isTauri } from '../core/backend';

/** Tell the host which parts of a click-through window should take the mouse: every element marked data-hit. */
export function useHitRects(): void {
  useEffect(() => {
    if (!isTauri) return;
    let last = '';
    const report = () => {
      const rects = [...document.querySelectorAll('[data-hit]')].map((el) => {
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
      });
      const key = JSON.stringify(rects);
      if (key === last) return;
      last = key;
      backend().setHitRects(rects).catch(console.warn);
    };
    const timer = setInterval(report, 80);
    return () => clearInterval(timer);
  }, []);
}
