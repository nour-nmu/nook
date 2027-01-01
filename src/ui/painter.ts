import type { SceneId } from '../core/types';
import { paintScene } from '../scenes';

type Picture = ImageBitmap | HTMLCanvasElement;
interface Job { id: SceneId; w: number; h: number; promise: Promise<Picture>; done: (p: Picture) => void }

/** In the order they were asked for. */
const waiting = new Map<string, Job>();
/** What is being painted now. */
let current: string | null = null;
/** Null when this page may not run workers, undefined while none is running. */
let worker: Worker | null | undefined;
let idle = 0;
/** A worker that has nothing to do gives its memory back. */
const IDLE_MS = 10_000;

function paintHere({ id, w, h }: Job): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) paintScene(ctx, id, w, h);
  return c;
}

function start(): Worker | null {
  try {
    const w = new Worker(new URL('./painter.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }: MessageEvent<{ key: string; bitmap: ImageBitmap }>) => finish(data.key, data.bitmap);
    // A page that may not run workers still gets its pictures, painted here.
    w.onerror = () => { w.terminate(); worker = null; current = null; next(); };
    return w;
  } catch { return null; }
}

function finish(key: string, picture: Picture): void {
  waiting.get(key)?.done(picture);
  waiting.delete(key);
  current = null;
  next();
}

/** Paints the largest picture first: a wallpaper somebody waits for must not queue behind a page of thumbnails. */
function next(): void {
  if (current) return;
  clearTimeout(idle);
  const [first, ...rest] = waiting;
  if (!first) {
    idle = window.setTimeout(() => { worker?.terminate(); worker = worker && undefined; }, IDLE_MS);
    return;
  }
  const [key, job] = rest.reduce((a, b) => (b[1].w * b[1].h > a[1].w * a[1].h ? b : a), first);
  current = key;
  if (worker === undefined) worker = start();
  if (worker) worker.postMessage({ key, id: job.id, w: job.w, h: job.h });
  else setTimeout(() => finish(key, paintHere(job)));
}

/** A painted scene. Callers that ask for the same one at the same time share the work. */
export function paint(id: SceneId, w: number, h: number): Promise<Picture> {
  const key = `${id}/${w}x${h}`;
  const known = waiting.get(key);
  if (known) return known.promise;
  let done: (p: Picture) => void = () => {};
  const promise = new Promise<Picture>((r) => { done = r; });
  waiting.set(key, { id, w, h, promise, done });
  next();
  return promise;
}

const thumbs = new Map<SceneId, Promise<Picture>>();
/** 320x180, kept for the life of the window. */
export function thumb(id: SceneId): Promise<Picture> {
  let t = thumbs.get(id);
  if (!t) thumbs.set(id, t = paint(id, 320, 180));
  return t;
}
