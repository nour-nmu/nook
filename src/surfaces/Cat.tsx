import { useEffect, useRef } from 'preact/hooks';
import { createBrain } from '../cat/brain';
import { CAT_H, CAT_W, drawCat } from '../cat/sprites';
import { cursor, state, windows } from '../core/store';
import type { Rect } from '../core/types';

const FRAME_MS = 1000 / 30;

function dockRect(): Rect | null {
  const box = document.querySelector('.dock')?.getBoundingClientRect();
  return box ? { x: box.x, y: box.y, w: box.width, h: box.height } : null;
}

export function Cat({ floor }: { floor: number }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const brain = useRef(createBrain());
  const { size, fedAt, name } = state.value.cat;
  const scale = size + 1;

  const fed = useRef(fedAt);
  useEffect(() => {
    if (fedAt !== fed.current) brain.current.feed();
    fed.current = fedAt;
  }, [fedAt]);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    let frame = 0, last = performance.now();
    const loop = (t: number) => {
      frame = requestAnimationFrame(loop);
      const dt = t - last;
      if (dt < FRAME_MS - 2 || !wrap.current) return;
      last = t;
      const { cat } = state.peek();
      const dock = dockRect();
      const s = brain.current.step(dt, {
        floorY: innerHeight - floor, width: innerWidth, mode: cat.mode, mouse: cursor.current,
        ledges: dock ? [dock, ...windows.peek()] : windows.peek(), catW: CAT_W * scale, catH: CAT_H * scale,
      });
      wrap.current.style.left = `${Math.round(s.x)}px`;
      wrap.current.style.top = `${Math.round(s.y)}px`;
      ctx.clearRect(0, 0, CAT_W * scale, CAT_H * scale);
      drawCat(ctx, cat.breed, s.pose, t, s.facing, scale);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [scale, floor]);

  return (
    <div ref={wrap} data-hit class="cat" title={name} onClick={() => brain.current.pet()}>
      <canvas ref={canvas} class="cat-sprite" width={CAT_W * scale} height={CAT_H * scale} />
    </div>
  );
}
