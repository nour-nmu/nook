import { useEffect, useRef } from 'preact/hooks';
import { covered, state } from '../core/store';
import { createEffect, SCENE_INFO } from '../scenes';
import { sceneCanvas } from '../ui/theme';

const FRAME_MS = 1000 / 30;

export function Wallpaper() {
  const base = useRef<HTMLCanvasElement>(null);
  const weather = useRef<HTMLCanvasElement>(null);
  const { scene, effect } = state.value;

  useEffect(() => {
    const paint = () => {
      const c = base.current;
      if (!c) return;
      const ratio = Math.min(devicePixelRatio, 2560 / innerWidth);
      c.width = Math.round(innerWidth * ratio);
      c.height = Math.round(innerHeight * ratio);
      c.getContext('2d')?.drawImage(sceneCanvas(scene, c.width, c.height), 0, 0);
    };
    paint();
    addEventListener('resize', paint);
    return () => removeEventListener('resize', paint);
  }, [scene]);

  useEffect(() => {
    const c = weather.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    let fx: ReturnType<typeof createEffect>;
    const size = () => {
      c.width = innerWidth;
      c.height = innerHeight;
      fx = createEffect(effect, c.width, c.height, SCENE_INFO[scene].accent);
    };
    size();
    addEventListener('resize', size);
    let frame = 0;
    if (effect !== 'still' && !covered.value && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      let last = performance.now();
      const loop = (t: number) => {
        frame = requestAnimationFrame(loop);
        const dt = t - last;
        if (dt < FRAME_MS - 2) return;
        last = t;
        ctx.clearRect(0, 0, c.width, c.height);
        fx.step(ctx, Math.min(dt, 100), t);
      };
      frame = requestAnimationFrame(loop);
    }
    return () => { cancelAnimationFrame(frame); removeEventListener('resize', size); };
  }, [effect, scene, covered.value]);

  return <div class="layer wallpaper"><canvas ref={base} /><canvas ref={weather} /></div>;
}
