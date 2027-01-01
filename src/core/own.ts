import { backend } from './backend';
import { patch, state } from './store';
import type { Own, OwnId, SceneKey, State } from './types';

const KINDS: Record<string, [ext: string, kind: Own['kind']]> = {
  'image/png': ['png', 'image'], 'image/jpeg': ['jpg', 'image'], 'image/webp': ['webp', 'image'], 'image/gif': ['gif', 'image'],
  'video/mp4': ['mp4', 'video'], 'video/webm': ['webm', 'video'],
};
export const WALLPAPER_TYPES = Object.keys(KINDS).join();
export const MAX_OWN = 12;

const hex = (rgb: number[]): string => '#' + rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');

/** Theme colours of a picture: the liveliest for controls, the average for glass, a near-black for the back. */
export function palette(px: Uint8ClampedArray): { accent: string; tint: string; dark: string } {
  const sum = [0, 0, 0], live = [0, 0, 0];
  let total = 0;
  for (let i = 0; i < px.length; i += 4) {
    const c = [px[i], px[i + 1], px[i + 2]];
    const weight = ((Math.max(...c) - Math.min(...c)) / 255) ** 2 * (Math.max(...c) / 255) + 1e-4;
    c.forEach((v, k) => { sum[k] += v; live[k] += v * weight; });
    total += weight;
  }
  const mean = sum.map((v) => v / (px.length / 4)), vivid = live.map((v) => v / total);
  const lift = 235 / Math.max(1, ...vivid), luma = 0.3 * mean[0] + 0.59 * mean[1] + 0.11 * mean[2];
  return { accent: hex(vivid.map((v) => v * lift)), tint: hex(mean.map((v) => v * Math.min(1, 110 / Math.max(1, luma)))), dark: hex(mean.map((v) => (v * 18) / Math.max(18, luma))) };
}

export interface Digest { thumb: string; accent: string; tint: string; dark: string }

/** A small copy of a picture that fills 16:9, and its colours. */
export async function digest(source: ImageBitmap | HTMLVideoElement): Promise<Digest> {
  const c = document.createElement('canvas');
  c.width = 320; c.height = 180;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('This picture cannot be read');
  const [w, h] = source instanceof HTMLVideoElement ? [source.videoWidth, source.videoHeight] : [source.width, source.height];
  const k = Math.max(320 / w, 180 / h);
  ctx.drawImage(source, (320 - w * k) / 2, (180 - h * k) / 2, w * k, h * k);
  if (source instanceof ImageBitmap) source.close();
  return { thumb: c.toDataURL('image/jpeg', 0.7), ...palette(ctx.getImageData(0, 0, 320, 180).data) };
}

/** Shows one of Nook's wallpapers instead of the user's Windows wallpaper. */
export const useScene = (scene: SceneKey, more: Partial<State> = {}): void => patch({ ...more, scene, look: null, parts: { ...state.value.parts, wallpaper: true } });

async function firstFrame(url: string): Promise<HTMLVideoElement> {
  const v = document.createElement('video');
  v.muted = true; v.preload = 'auto'; v.src = url;
  await new Promise((ok, fail) => { v.onloadeddata = ok; v.onerror = () => fail(new Error('This video cannot be played')); });
  return v;
}

/** Saves a picture or video of the user's and makes it the wallpaper. Throws a readable message. */
export async function addWallpaper(file: File): Promise<void> {
  const [ext, kind] = KINDS[file.type] ?? [];
  if (!ext || !kind) throw new Error('Use a JPG, PNG, WebP, GIF, MP4 or WebM file');
  if (state.value.own.length >= MAX_OWN) throw new Error(`You can keep ${MAX_OWN}. Delete one first`);
  const url = URL.createObjectURL(file);
  try {
    const source = kind === 'video' ? await firstFrame(url) : await createImageBitmap(file).catch(() => { throw new Error('This picture cannot be read'); });
    const seen = await digest(source);
    const saved = await backend().mediaSave(await file.arrayBuffer(), ext);
    const own: Own = { id: `own:${saved}`, file: saved, kind, name: file.name.replace(/\.\w+$/, '').slice(0, 40), ...seen };
    useScene(own.id, { own: [...state.value.own, own] });
  } finally { URL.revokeObjectURL(url); }
}

export function removeWallpaper(id: OwnId): void {
  const gone = state.value.own.find((o) => o.id === id);
  if (!gone) return;
  patch({ own: state.value.own.filter((o) => o.id !== id), ...(state.value.scene === id ? { scene: 'lantern-lake' as const } : {}) });
  // The wallpaper window needs a moment to let go of the file.
  setTimeout(() => { backend().mediaDelete(gone.file).catch(console.warn); }, 2500);
}
