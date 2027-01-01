import type { SceneId } from '../core/types';
import { stage, type Ctx, type Stage } from './kit';
import { neonArcade } from './paint/arcade';
import { cloudTower, rainCity } from './paint/city';
import { desertStars, minimalDunes } from './paint/dunes';
import { mushroomGlade } from './paint/glade';
import { harborDawn } from './paint/harbor';
import { peachFog, sunsetHills, violetDusk } from './paint/hills';
import { cherryLane, lavenderField } from './paint/lane';
import { deepReef } from './paint/reef';
import { cozyRoom } from './paint/room';
import { snowfield } from './paint/snow';
import { deepSpace } from './paint/space';
import { riceTerraces } from './paint/terraces';
import { midnightTrain } from './paint/train';
import { aurora, lanternLake } from './paint/water';
import { crimsonWood, tealWood } from './paint/woods';

export { createEffect, type Effect } from './effects';

/** `accent` is for controls, `tint` for glass panels, `dark` is the scene's near-black. */
export const SCENE_INFO: Record<SceneId, { name: string; accent: string; tint: string; dark: string }> = {
  'rain-city': { name: 'Rain City', accent: '#ff5fa2', tint: '#5b3a78', dark: '#0c0a1c' },
  'crimson-wood': { name: 'Crimson Wood', accent: '#ff6b3d', tint: '#8a2a22', dark: '#150406' },
  'teal-wood': { name: 'Teal Wood', accent: '#5fe3c8', tint: '#2a6e6c', dark: '#041215' },
  'lantern-lake': { name: 'Lantern Lake', accent: '#ffb057', tint: '#2f5268', dark: '#060d1a' },
  'peach-fog': { name: 'Peach Fog', accent: '#ff9e7a', tint: '#c98a86', dark: '#2a1830' },
  'violet-dusk': { name: 'Violet Dusk', accent: '#c58bff', tint: '#6b4290', dark: '#120a26' },
  snowfield: { name: 'Snowfield', accent: '#8fc4ee', tint: '#7d95ac', dark: '#16202f' },
  'deep-space': { name: 'Deep Space', accent: '#ff8fb0', tint: '#4a2f6a', dark: '#06060f' },
  aurora: { name: 'Aurora', accent: '#58f0ae', tint: '#1f6468', dark: '#04101c' },
  'cloud-tower': { name: 'Cloud Tower', accent: '#ffc08a', tint: '#6d6f92', dark: '#0d1326' },
  'sunset-hills': { name: 'Sunset Hills', accent: '#ffa648', tint: '#a85f48', dark: '#170f16' },
  'midnight-train': { name: 'Midnight Train', accent: '#ffb668', tint: '#5a3a38', dark: '#0b0810' },
  'cherry-lane': { name: 'Cherry Lane', accent: '#ffa3bd', tint: '#a8788c', dark: '#1f1220' },
  'desert-stars': { name: 'Desert Stars', accent: '#ffb463', tint: '#3d4a72', dark: '#090c1a' },
  'deep-reef': { name: 'Deep Reef', accent: '#4fd8e0', tint: '#1f6486', dark: '#03121f' },
  'cozy-room': { name: 'Cozy Room', accent: '#ffb765', tint: '#6b4a3c', dark: '#140c0e' },
  'harbor-dawn': { name: 'Harbor Dawn', accent: '#ffae8c', tint: '#5f7690', dark: '#101a2a' },
  'neon-arcade': { name: 'Neon Arcade', accent: '#ff6ad5', tint: '#5a2f86', dark: '#0d0620' },
  'mushroom-glade': { name: 'Mushroom Glade', accent: '#62e6d8', tint: '#27506c', dark: '#040d18' },
  'lavender-field': { name: 'Lavender Field', accent: '#c9a2ff', tint: '#77599a', dark: '#170f28' },
  'rice-terraces': { name: 'Rice Terraces', accent: '#ffc07a', tint: '#5f7466', dark: '#0e1a18' },
  'minimal-dunes': { name: 'Minimal Dunes', accent: '#f2bd9c', tint: '#a08288', dark: '#231c28' },
};

const PAINTERS: Record<SceneId, (s: Stage) => void> = {
  'rain-city': rainCity, 'crimson-wood': crimsonWood, 'teal-wood': tealWood, 'lantern-lake': lanternLake,
  'peach-fog': peachFog, 'violet-dusk': violetDusk, snowfield, 'deep-space': deepSpace,
  aurora, 'cloud-tower': cloudTower, 'sunset-hills': sunsetHills, 'midnight-train': midnightTrain,
  'cherry-lane': cherryLane, 'desert-stars': desertStars, 'deep-reef': deepReef, 'cozy-room': cozyRoom,
  'harbor-dawn': harborDawn, 'neon-arcade': neonArcade, 'mushroom-glade': mushroomGlade,
  'lavender-field': lavenderField, 'rice-terraces': riceTerraces, 'minimal-dunes': minimalDunes,
};

/** Smallest and largest working heights: thumbnails are supersampled, giant screens are upscaled. */
const MIN_H = 360, MAX_PIXELS = 3.8e6;

/** Paints the static base of a scene over 0,0,w,h. The same id and shape always give the same picture. */
export function paintScene(ctx: Ctx, id: SceneId, w: number, h: number): void {
  if (!(w >= 1 && h >= 1)) return;
  const k = Math.min(Math.max(1, MIN_H / h), Math.sqrt(MAX_PIXELS / (w * h)));
  const s = stage(w * k, h * k, 1000 + Object.keys(PAINTERS).indexOf(id) * 77);
  PAINTERS[id](s);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(s.c, 0, 0, w, h);
  ctx.restore();
}
