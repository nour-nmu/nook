import { useEffect, useRef, useState } from 'preact/hooks';
import { backend } from '../core/backend';
import { frames } from '../core/frames';
import { covered, state } from '../core/store';
import type { EffectId, SceneId, SceneKey } from '../core/types';
import { createEffect } from '../scenes';
import { paint } from '../ui/painter';
import { ownScene, painted, sceneInfo } from '../ui/theme';

const FADE_MS = 900;
/** These move less than a pixel per frame, so every other frame looks the same and costs half. */
const SLOW: ReadonlySet<EffectId> = new Set(['calm', 'fog', 'fireflies']);
const SLOW_REST_MS = 20;

function Painted({ scene, onReady }: { scene: SceneId; onReady: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let gone = false;
    const draw = () => {
      const ratio = Math.min(devicePixelRatio, 2560 / innerWidth);
      const w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio);
      if (!w || !h) return;
      void paint(scene, w, h).then((p) => {
        const c = ref.current;
        if (gone || !c) return;
        c.width = w; c.height = h;
        c.getContext('2d')?.drawImage(p, 0, 0);
        if (p instanceof ImageBitmap) p.close();
        onReady();
      });
    };
    draw();
    addEventListener('resize', draw);
    return () => { gone = true; removeEventListener('resize', draw); };
  }, [scene]);
  return <canvas ref={ref} />;
}

function Film({ src, onReady }: { src: string; onReady: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const stop = covered.value;
  useEffect(() => { if (stop) ref.current?.pause(); else ref.current?.play().catch(console.warn); }, [stop]);
  return <video ref={ref} src={src} muted loop playsInline autoplay onLoadedData={onReady} />;
}

/** One wallpaper, invisible until its picture is there. */
function Layer({ scene, onShown }: { scene: SceneKey; onShown: () => void }) {
  const [ready, setReady] = useState(false);
  const show = () => setReady(true);
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(onShown, FADE_MS);
    return () => clearTimeout(timer);
  }, [ready]);
  const own = ownScene(scene);
  const url = own && backend().mediaUrl(own.file);
  return (
    <div class={`scene ${ready ? 'ready' : ''}`}>
      {!own ? <Painted scene={painted(scene)} onReady={show} />
        : own.kind === 'video' ? <Film src={url!} onReady={show} /> : <img src={url} alt="" onLoad={show} />}
    </div>
  );
}

function Weather() {
  const ref = useRef<HTMLCanvasElement>(null);
  const { effect, scene } = state.value;
  const { accent } = sceneInfo(scene);
  const rest = effect === 'still' || covered.value;
  useEffect(() => {
    const c = ref.current, ctx = c?.getContext('2d');
    if (!c || !ctx || rest || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let fx: ReturnType<typeof createEffect>;
    const size = () => {
      c.width = innerWidth; c.height = innerHeight;
      fx = createEffect(effect, c.width, c.height, accent);
    };
    size();
    addEventListener('resize', size);
    const stop = frames((dt, t) => { ctx.clearRect(0, 0, c.width, c.height); fx.step(ctx, dt, t); return SLOW.has(effect) ? SLOW_REST_MS : undefined; });
    return () => { stop(); removeEventListener('resize', size); };
  }, [effect, accent, rest]);
  return <canvas ref={ref} class={effect === 'still' ? 'off' : ''} />;
}

export function Wallpaper() {
  const { scene, style: { dim, blur } } = state.value;
  const [layers, setLayers] = useState<SceneKey[]>([scene]);
  useEffect(() => { setLayers((l) => (l.at(-1) === scene ? l : [...l.filter((s) => s !== scene).slice(-1), scene])); }, [scene]);
  return (
    <div class="layer wallpaper">
      <div class="scenery" style={blur ? { filter: `blur(${blur}px)`, inset: `${-2 * blur}px` } : undefined}>
        {layers.map((s) => <Layer key={s} scene={s} onShown={() => setLayers((l) => (l.at(-1) === s ? [s] : l))} />)}
      </div>
      <Weather />
      {dim > 0 && <div class="dim" style={{ opacity: dim }} />}
    </div>
  );
}
