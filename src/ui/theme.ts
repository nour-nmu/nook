import { effect } from '@preact/signals';
import { state } from '../core/store';
import type { FontId, Own, SceneId, SceneKey } from '../core/types';
import { SCENE_INFO } from '../scenes';
import { thumb } from './painter';

const FONT: Record<FontId, string> = {
  system: "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif",
  rounded: "'Arial Rounded MT Bold', 'Nunito', 'Segoe UI', sans-serif",
  serif: "'Sitka Text', Georgia, serif",
  mono: "'Cascadia Code', Consolas, monospace",
  hand: "'Segoe Print', 'Comic Sans MS', cursive",
};
export const ownScene = (key: SceneKey): Own | undefined => state.value.own.find((o) => o.id === key);
/** The scene to paint for a key that is not an own picture, also when that picture has been deleted. */
export const painted = (key: SceneKey): SceneId => (key in SCENE_INFO ? (key as SceneId) : 'lantern-lake');
export const sceneInfo = (key: SceneKey): { name: string; accent: string; tint: string; dark: string } =>
  ownScene(key) ?? SCENE_INFO[painted(key)];

async function small(key: SceneKey): Promise<CanvasImageSource> {
  const own = ownScene(key);
  if (!own) return thumb(painted(key));
  const img = new Image();
  img.src = own.thumb;
  await img.decode();
  return img;
}

/** Webviews cannot blur what lies behind their own window, so glass is a blurred copy of the wallpaper pinned to the screen. */
async function blurred(key: SceneKey): Promise<string> {
  const c = document.createElement('canvas');
  c.width = 320; c.height = 180;
  const ctx = c.getContext('2d');
  if (!ctx) return 'none';
  ctx.filter = 'blur(9px) saturate(1.25)';
  ctx.drawImage(await small(key), -12, -7, 344, 194);
  return `url(${c.toDataURL('image/jpeg', 0.85)})`;
}

export function startTheme(): void {
  const root = document.documentElement;
  const set = (name: string, value: string) => { if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value); };
  let scene = '';
  effect(() => {
    const s = state.value, info = sceneInfo(s.scene);
    root.dataset.material = s.material;
    set('--accent', s.style.accent ?? info.accent);
    set('--tint', info.tint);
    set('--dark', info.dark);
    set('--font', FONT[s.style.font]);
    set('--radius', `${s.style.radius}px`);
    set('--opacity', String(s.style.opacity));
    if (s.scene === scene) return;
    const mine = scene = s.scene;
    blurred(mine).then((url) => { if (scene === mine) set('--blurred', url); }, console.warn);
  });
}
