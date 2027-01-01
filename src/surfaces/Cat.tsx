import { useEffect, useRef } from 'preact/hooks';
import { createBrain } from '../cat/brain';
import { CAT_H, CAT_W, catFrame, drawCat } from '../cat/sprites';
import { frames } from '../core/frames';
import { cursor, state, windows } from '../core/store';
import type { Rect } from '../core/types';

/** A cat that stays where it is only blinks and breathes. */
const REST_MS = 90;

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
    let before = '', drawn = '';
    return frames((dt, t) => {
      if (!wrap.current) return REST_MS;
      const { cat } = state.peek();
      const dock = dockRect();
      const s = brain.current.step(dt, {
        floorY: innerHeight - floor, width: innerWidth, mode: cat.mode, mouse: cursor.current,
        ledges: dock ? [dock, ...windows.peek()] : windows.peek(), catW: CAT_W * scale, catH: CAT_H * scale,
      });
      // A transform moves on the graphics card, without laying out the page again.
      wrap.current.style.transform = `translate3d(${Math.round(s.x * devicePixelRatio) / devicePixelRatio}px, ${Math.round(s.y)}px, 0)`;
      // The drawing changes a few times a second, its place on every frame.
      const look = `${cat.breed} ${s.pose} ${catFrame(s.pose, t)} ${s.facing}`;
      if (look !== drawn) {
        ctx.clearRect(0, 0, CAT_W * scale, CAT_H * scale);
        drawCat(ctx, cat.breed, s.pose, t, s.facing, scale);
        drawn = look;
      }
      const at = `${s.pose} ${s.x} ${s.y}`, still = at === before;
      before = at;
      return still ? REST_MS : undefined;
    });
  }, [scale, floor]);

  return (
    <div ref={wrap} data-hit class="cat" title={name} onClick={() => brain.current.pet()}>
      <canvas ref={canvas} class="cat-sprite" width={CAT_W * scale} height={CAT_H * scale} />
    </div>
  );
}
