/** Shared data model. The Rust side stores State as opaque JSON and reads only the fields named in docs/ARCHITECTURE.md. */

export const SCENES = [
  'rain-city', 'crimson-wood', 'teal-wood', 'lantern-lake', 'peach-fog', 'violet-dusk',
  'snowfield', 'deep-space', 'aurora', 'cloud-tower', 'sunset-hills', 'midnight-train',
  'cherry-lane', 'desert-stars', 'deep-reef', 'cozy-room', 'harbor-dawn', 'neon-arcade',
  'mushroom-glade', 'lavender-field', 'rice-terraces', 'minimal-dunes',
] as const;
export type SceneId = (typeof SCENES)[number];

export const EFFECTS = ['still', 'calm', 'rain', 'snow', 'fog', 'fireflies', 'petals', 'leaves', 'meteors', 'bubbles'] as const;
export type EffectId = (typeof EFFECTS)[number];

export const MATERIALS = ['glass', 'crystal', 'midnight', 'metal', 'champagne', 'pearl', 'blush', 'aurora', 'neon'] as const;
export type MaterialId = (typeof MATERIALS)[number];

export const BREEDS = [
  'orange', 'brown-tabby', 'grey', 'tuxedo', 'calico', 'tortie', 'siamese', 'ginger-white',
  'blue', 'black', 'white', 'cow', 'cream', 'chocolate', 'silver',
] as const;
export type BreedId = (typeof BREEDS)[number];

export const WIDGETS = [
  'clock', 'music', 'today', 'water', 'habits', 'moon', 'countdown', 'photos',
  'analog', 'calendar', 'weather', 'timer', 'note', 'system', 'world', 'year', 'launcher', 'quote', 'breathe', 'buddy',
] as const;
export type WidgetId = (typeof WIDGETS)[number];

export type CatMode = 'roam' | 'follow' | 'nap';
/** Top-left corner as a fraction (0..1) of the free space, so layouts survive a resolution change. */
export interface Placement { id: WidgetId; x: number; y: number; /** 1 is normal. */ scale?: number }
export interface Task { id: string; text: string; done: boolean }
export interface Habit { id: string; name: string; days: string[] }

/** A picture or video of the user's own. The file lives in the media folder, see docs/CUSTOM.md. */
export type OwnId = `own:${string}`;
export type SceneKey = SceneId | OwnId;
export interface Own { id: OwnId; file: string; kind: 'image' | 'video'; name: string; /** Small JPEG data URL for cards and glass. */ thumb: string; accent: string; tint: string; dark: string }

export const SHAPES = ['arrow', 'heart', 'star', 'paw', 'moon', 'drop', 'dot', 'ring'] as const;
export type ShapeId = (typeof SHAPES)[number];
/** `file`, `size` and the hotspot are for Rust; `shape` and `color` only remember what was picked. */
export interface Cursor { file: string; size: number; hotX: number; hotY: number; shape?: ShapeId; color?: string }

export const FONTS = ['system', 'rounded', 'serif', 'mono', 'hand'] as const;
export type FontId = (typeof FONTS)[number];
export interface Style {
  /** Null takes the wallpaper's colour. */
  accent: string | null;
  font: FontId;
  /** Widget corners in px and opacity 0.2..1. */
  radius: number; opacity: number;
  hour12: boolean; fahrenheit: boolean;
  /** Widgets cannot be dragged or removed. */
  locked: boolean;
  /** Over the wallpaper: darkness 0..0.7 and blur in px. */
  dim: number; blur: number;
  fps: 30 | 60;
  /** What the notch does while a window lies under it. */
  notchOver: 'slim' | 'hide' | 'full';
  notchOpens: 'hover' | 'click';
}

export interface State {
  version: 2;
  /** False until the welcome screen has been answered. */
  onboarded: boolean;
  look: string | null;
  scene: SceneKey;
  own: Own[];
  effect: EffectId;
  material: MaterialId;
  /** Null is the cursor the user has in Windows. Looks never change it. */
  cursor: Cursor | null;
  style: Style;
  widgets: Placement[];
  cat: { breed: BreedId; name: string; mode: CatMode; size: 1 | 2 | 3; fedAt: number };
  parts: {
    wallpaper: boolean; widgets: boolean; dock: boolean; notch: boolean; cat: boolean;
    lyrics: boolean; replaceTaskbar: boolean; autostart: boolean;
    clipboard: boolean; messages: boolean; games: boolean; calls: boolean; updates: boolean; search: boolean;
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
  note: string;
  /** The version whose message was put off, and until when. */
  later: { version: string; until: number } | null;
  /** IANA time zones, at most 4. */
  zones: string[];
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
export interface Weather { place: string; tempC: number; code: number; days: { date: string; code: number; minC: number; maxC: number }[] }
/** What the host knows about a newer version. */
export interface Update {
  current: string; stage: 'idle' | 'checking' | 'available' | 'downloading' | 'installing';
  version: string | null; notes: string; progress: number; error: string | null;
  /** This start follows an update. */
  updated: boolean;
}
export interface Stats { cpu: number; memory: number; uptimeMs: number }
export type MediaAction = 'toggle' | 'next' | 'prev' | 'seek';
export type MainTab = 'home' | 'space' | 'focus' | 'cat' | 'widgets' | 'looks' | 'tools' | 'boost' | 'settings';

/* ---- Tools and deep Windows features (docs/TOOLS.md) ---- */
export type FileKind = 'app' | 'file' | 'folder' | 'picture' | 'video' | 'music' | 'document';
export interface Hit { path: string; name: string; folder: string; kind: FileKind; icon: string | null }
export interface Clip { id: number; kind: 'text' | 'image'; text: string; thumb: string | null; at: number }
export interface Download { id: number; title: string; percent: number; status: 'working' | 'done' | 'failed'; path: string | null; error: string | null }
export interface Panel { brightness: number | null; warmth: number; battery: number | null; charging: boolean }
export interface Message { app: string; title: string; text: string; at: number }
/** Null where the app does not show it. */
export interface Call { app: string; since: number; channel: string | null; muted: boolean | null; deafened: boolean | null }
export type CallAction = 'mute' | 'deafen' | 'leave' | 'accept' | 'decline';
/** Somebody calls. */
export interface Ring { app: string; name: string; video: boolean }
/** A speaker or microphone. `used` is the one that apps get by default. */
export interface Device { id: string; name: string; used: boolean }
export interface Devices { outputs: Device[]; inputs: Device[] }
export interface Junk { id: string; name: string; bytes: number }
export interface Drive { path: string; name: string; total: number; free: number }
export interface Usage { path: string; name: string; bytes: number; isFolder: boolean }
export interface Installed { id: string; name: string; publisher: string; bytes: number }
export type DocName = 'notes' | 'board' | 'plans' | 'reading' | 'shelf' | 'reminders';
export type PowerAction = 'lock' | 'sleep' | 'restart' | 'shutdown';
export type SettingsPage = 'network' | 'bluetooth' | 'notifications' | 'display' | 'sound';
