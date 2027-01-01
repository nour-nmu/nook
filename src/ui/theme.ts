import { effect } from '@preact/signals';
import { desk } from '../core/desk';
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

/** The colours of what is behind the widgets: Nook's wallpaper, or the user's own in Windows. */
export const backdrop = (): { accent: string; tint: string; dark: string } =>
  (!state.value.parts.wallpaper && desk.value) || sceneInfo(state.value.scene);

async function small(picture: string | null, key: SceneKey): Promise<CanvasImageSource> {
  if (!picture) return thumb(painted(key));
  const img = new Image();
  img.src = picture;
  await img.decode();
  return img;
}

/** Webviews cannot blur what lies behind their own window, so glass is a blurred copy of the wallpaper pinned to the screen. */
async function blurred(picture: string | null, key: SceneKey): Promise<string> {
  const c = document.createElement('canvas');
  c.width = 320; c.height = 180;
  const ctx = c.getContext('2d');
  if (!ctx) return 'none';
  ctx.filter = 'blur(9px) saturate(1.25)';
  ctx.drawImage(await small(picture, key), -12, -7, 344, 194);
  return `url(${c.toDataURL('image/jpeg', 0.85)})`;
}

/** Over a live wallpaper the glass lets it through, dark enough to read on. */
const CLEAR = 'linear-gradient(rgb(12 14 20 / .55), rgb(12 14 20 / .55))';

export function startTheme(): void {
  const root = document.documentElement;
  const set = (name: string, value: string) => { if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value); };
  let shown = '';
  effect(() => {
    const s = state.value, info = backdrop();
    root.dataset.material = s.material;
    set('--accent', s.style.accent ?? info.accent);
    set('--tint', info.tint);
    set('--dark', info.dark);
    set('--font', FONT[s.style.font]);
    set('--radius', `${s.style.radius}px`);
    set('--opacity', String(s.style.opacity));
    const live = !s.parts.wallpaper && desk.value?.thumb === '';
    const picture = (!s.parts.wallpaper && desk.value?.thumb) || ownScene(s.scene)?.thumb || null;
    const mine = live ? CLEAR : picture ?? s.scene;
    if (mine === shown) return;
    shown = mine;
    if (live) return set('--blurred', CLEAR);
    blurred(picture, s.scene).then((url) => { if (shown === mine) set('--blurred', url); }, console.warn);
  });
}
