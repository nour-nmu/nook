import { useEffect, useRef } from 'preact/hooks';
import type { SceneId } from '../core/types';
import { thumbCanvas } from './theme';

export function Thumb({ scene }: { scene: SceneId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    // One per task, so a wall of thumbnails never blocks the window.
    const timer = setTimeout(() => ref.current?.getContext('2d')?.drawImage(thumbCanvas(scene), 0, 0));
    return () => clearTimeout(timer);
  }, [scene]);
  return <canvas ref={ref} class="thumb" width={320} height={180} />;
}
