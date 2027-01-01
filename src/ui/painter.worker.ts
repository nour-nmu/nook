import type { SceneId } from '../core/types';
import { paintScene } from '../scenes';

/** Paints off the main thread, so a new wallpaper never freezes the widgets. */
addEventListener('message', ({ data }: MessageEvent<{ key: string; id: SceneId; w: number; h: number }>) => {
  const c = new OffscreenCanvas(data.w, data.h);
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('No canvas');
  paintScene(ctx, data.id, data.w, data.h);
  const bitmap = c.transferToImageBitmap();
  (self as unknown as Worker).postMessage({ key: data.key, bitmap }, [bitmap]);
});
