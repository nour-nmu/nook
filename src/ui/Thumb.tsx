import { useEffect, useRef } from 'preact/hooks';
import type { SceneKey } from '../core/types';
import { thumb } from './painter';
import { ownScene, painted } from './theme';

export function Thumb({ scene }: { scene: SceneKey }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const own = ownScene(scene);
  useEffect(() => {
    let gone = false;
    void thumb(painted(scene)).then((p) => { if (!gone) ref.current?.getContext('2d')?.drawImage(p, 0, 0); });
    return () => { gone = true; };
  }, [scene]);
  return own ? <img class="thumb" src={own.thumb} alt="" draggable={false} /> : <canvas ref={ref} class="thumb" width={320} height={180} />;
}
