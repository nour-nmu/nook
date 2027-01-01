import type { SceneId } from '../core/types';
import { paintScene } from '../scenes';

type Picture = ImageBitmap | HTMLCanvasElement;
const waiting = new Map<string, { promise: Promise<Picture>; done: (p: Picture) => void; here: () => void }>();
let worker: Worker | null | undefined;

function paintHere(id: SceneId, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) paintScene(ctx, id, w, h);
  return c;
}

function start(): Worker | null {
  try {
    const w = new Worker(new URL('./painter.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }: MessageEvent<{ key: string; bitmap: ImageBitmap }>) => waiting.get(data.key)?.done(data.bitmap);
    // A page that may not run workers still gets its pictures, painted here.
    w.onerror = () => { worker = null; w.terminate(); waiting.forEach((job) => job.here()); };
    return w;
  } catch { return null; }
}

/** A painted scene. Callers that ask for the same one at the same time share the work. */
export function paint(id: SceneId, w: number, h: number): Promise<Picture> {
  const key = `${id}/${w}x${h}`;
  const known = waiting.get(key);
  if (known) return known.promise;
  if (worker === undefined) worker = start();
  let resolve: (p: Picture) => void = () => {};
  const promise = new Promise<Picture>((r) => { resolve = r; });
  const done = (p: Picture) => { waiting.delete(key); resolve(p); };
  const here = () => { setTimeout(() => done(paintHere(id, w, h))); };
  waiting.set(key, { promise, done, here });
  if (worker) worker.postMessage({ key, id, w, h }); else here();
  return promise;
}

const thumbs = new Map<SceneId, Promise<Picture>>();
/** 320x180, kept for the life of the window. */
export function thumb(id: SceneId): Promise<Picture> {
  let t = thumbs.get(id);
  if (!t) thumbs.set(id, t = paint(id, 320, 180));
  return t;
}
