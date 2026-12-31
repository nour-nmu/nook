/** Shared data model. The Rust side stores State as opaque JSON and reads only the fields named in docs/ARCHITECTURE.md. */

export const SCENES = [
  'rain-city', 'crimson-wood', 'teal-wood', 'lantern-lake', 'peach-fog', 'violet-dusk',
  'snowfield', 'deep-space', 'aurora', 'cloud-tower', 'sunset-hills', 'midnight-train',
] as const;
export type SceneId = (typeof SCENES)[number];

export const EFFECTS = ['still', 'calm', 'rain', 'snow', 'fog', 'fireflies'] as const;
export type EffectId = (typeof EFFECTS)[number];

export const MATERIALS = ['glass', 'crystal', 'midnight', 'metal', 'champagne', 'pearl', 'blush', 'aurora', 'neon'] as const;
export type MaterialId = (typeof MATERIALS)[number];

export const BREEDS = [
  'orange', 'brown-tabby', 'grey', 'tuxedo', 'calico', 'tortie', 'siamese', 'ginger-white',
  'blue', 'black', 'white', 'cow', 'cream', 'chocolate', 'silver',
] as const;
export type BreedId = (typeof BREEDS)[number];

export const WIDGETS = ['clock', 'music', 'today', 'water', 'habits', 'moon', 'countdown', 'photos'] as const;
export type WidgetId = (typeof WIDGETS)[number];

export type CatMode = 'roam' | 'follow' | 'nap';
/** Top-left corner as a fraction (0..1) of the free space, so layouts survive a resolution change. */
export interface Placement { id: WidgetId; x: number; y: number }
export interface Task { id: string; text: string; done: boolean }
export interface Habit { id: string; name: string; days: string[] }

export interface State {
  version: 1;
  /** False until the welcome screen has been answered. */
  onboarded: boolean;
  look: string | null;
  scene: SceneId;
  effect: EffectId;
  material: MaterialId;
  /** '#rrggbb' for a heart cursor, null for the user's own. */
  cursor: string | null;
  widgets: Placement[];
  cat: { breed: BreedId; name: string; mode: CatMode; size: 1 | 2 | 3; fedAt: number };
  parts: {
    wallpaper: boolean; widgets: boolean; dock: boolean; notch: boolean; cat: boolean;
    lyrics: boolean; replaceTaskbar: boolean; autostart: boolean;
    clipboard: boolean; messages: boolean; search: boolean;
  };
  dockSize: 'small' | 'medium' | 'large';
  /** Executable or shortcut paths. */
  pinned: string[];
  tasks: Task[];
  water: { day: string; cups: number; goal: number };
  habits: Habit[];
  countdown: { label: string; date: string };
  /** Downscaled data URLs, at most 2. */
  photos: string[];
  city: string;
  focus: { minutes: number; endsAt: number | null; leftMs: number | null };
  /** Sites the cat closes while a focus session runs: words matched against browser window titles. */
  guard: { on: boolean; sites: string[] };
  turbo: boolean;
}

export interface Rect { x: number; y: number; w: number; h: number }
export interface Media {
  title: string; artist: string; playing: boolean;
  positionMs: number; durationMs: number;
  /** Unix ms at which positionMs was true. */
  at: number;
  art: string | null;
}
export interface AudioSession { id: string; name: string; icon: string | null; volume: number; muted: boolean }
/** One per executable. `path` is the identity used by appActivate and appLaunch. */
export interface App { path: string; name: string; icon: string | null; running: boolean; active: boolean }
export interface Weather { place: string; tempC: number; code: number }
export type MediaAction = 'toggle' | 'next' | 'prev' | 'seek';
export type MainTab = 'home' | 'space' | 'focus' | 'cat' | 'widgets' | 'looks' | 'tools' | 'boost' | 'settings';

/* ---- Tools and deep Windows features (docs/TOOLS.md) ---- */
export type FileKind = 'app' | 'file' | 'folder' | 'picture' | 'video' | 'music' | 'document';
export interface Hit { path: string; name: string; folder: string; kind: FileKind; icon: string | null }
export interface Clip { id: number; kind: 'text' | 'image'; text: string; thumb: string | null; at: number }
export interface Download { id: number; title: string; percent: number; status: 'working' | 'done' | 'failed'; path: string | null; error: string | null }
export interface Panel { brightness: number | null; warmth: number; battery: number | null; charging: boolean }
export interface Message { app: string; title: string; text: string; at: number }
export interface Call { app: string; since: number }
export interface Junk { id: string; name: string; bytes: number }
export interface Drive { path: string; name: string; total: number; free: number }
export interface Usage { path: string; name: string; bytes: number; isFolder: boolean }
export interface Installed { id: string; name: string; publisher: string; bytes: number }
export type DocName = 'notes' | 'board' | 'plans' | 'reading' | 'shelf' | 'reminders';
export type PowerAction = 'lock' | 'sleep' | 'restart' | 'shutdown';
export type SettingsPage = 'network' | 'bluetooth' | 'notifications' | 'display' | 'sound';
