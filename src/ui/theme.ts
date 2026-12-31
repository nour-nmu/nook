import { effect } from '@preact/signals';
import { state } from '../core/store';
import type { SceneId } from '../core/types';
import { paintScene, SCENE_INFO } from '../scenes';

const cache = new Map<string, HTMLCanvasElement>();

/** A painted scene at a given size. The few most recent are kept: large ones cost about 8 MB each. */
export function sceneCanvas(id: SceneId, w: number, h: number): HTMLCanvasElement {
  const key = `${id}/${w}x${h}`;
  let c = cache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    if (ctx) paintScene(ctx, id, w, h);
    if (cache.size >= 4) cache.delete(cache.keys().next().value as string);
    cache.set(key, c);
  }
  return c;
}

const thumbs = new Map<SceneId, HTMLCanvasElement>();
export function thumbCanvas(id: SceneId): HTMLCanvasElement {
  let c = thumbs.get(id);
  if (!c) {
    c = document.createElement('canvas');
    c.width = 320; c.height = 180;
    const ctx = c.getContext('2d');
    if (ctx) paintScene(ctx, id, 320, 180);
    thumbs.set(id, c);
  }
  return c;
}

/** Webviews cannot blur what lies behind their own window, so glass is a blurred copy of the wallpaper pinned to the screen. */
function blurred(id: SceneId): string {
  const c = document.createElement('canvas');
  c.width = 320; c.height = 180;
  const ctx = c.getContext('2d');
  if (!ctx) return 'none';
  ctx.filter = 'blur(9px) saturate(1.25)';
  ctx.drawImage(sceneCanvas(id, 640, 360), -12, -7, 344, 194);
  return `url(${c.toDataURL('image/jpeg', 0.85)})`;
}

export function startTheme(): void {
  const root = document.documentElement;
  let scene = '';
  effect(() => {
    const s = state.value;
    root.dataset.material = s.material;
    if (s.scene === scene) return;
    scene = s.scene;
    const { accent, tint, dark } = SCENE_INFO[s.scene];
    root.style.setProperty('--accent', accent);
    root.style.setProperty('--tint', tint);
    root.style.setProperty('--dark', dark);
    root.style.setProperty('--blurred', blurred(s.scene));
  });
}
