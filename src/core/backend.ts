import type {
  App, AudioSession, Call, CallAction, Clip, Devices, DocName, Download, Drive, FileKind, Hit, Installed, Junk, MainTab, Media, MediaAction, Message, Panel,
  PowerAction, Rect, Ring, SettingsPage, State, Stats, Update, Usage, Weather,
} from './types';

export interface Events {
  state: State; media: Media | null; apps: App[]; cursor: { x: number; y: number }; windows: Rect[]; tab: MainTab;
  clips: Clip[]; downloads: Download[]; message: Message; call: Call | null; ring: Ring | null; guard: { site: string }; 'shelf-drop': string[]; 'search-open': null; covered: boolean; doc: { name: DocName; value: unknown }; update: Update; desk: null; 'notch-toggle': null;
}

/** Everything the UI may ask of the host. See docs/ARCHITECTURE.md. */
export interface Backend {
  stateGet(): Promise<Partial<State> | null>;
  statePatch(patch: Partial<State>): Promise<void>;
  mediaGet(): Promise<Media | null>;
  mediaControl(action: MediaAction, positionMs?: number): Promise<void>;
  audioGet(): Promise<AudioSession[]>;
  audioSet(id: string, volume: number, muted: boolean): Promise<void>;
  devicesGet(): Promise<Devices>;
  deviceUse(id: string): Promise<void>;
  appsGet(): Promise<App[]>;
  appActivate(path: string): Promise<void>;
  setHitRects(rects: Rect[]): Promise<void>;
  openStart(): Promise<void>;
  showMain(tab: MainTab): Promise<void>;
  lyricsGet(artist: string, title: string, durationMs: number): Promise<string | null>;
  weatherGet(city: string): Promise<Weather | null>;
  docGet<T>(name: DocName): Promise<T | null>;
  docPut(name: DocName, value: unknown): Promise<void>;
  clipsGet(): Promise<Clip[]>;
  clipUse(id: number): Promise<void>;
  clipsClear(): Promise<void>;
  search(query: string, kind: FileKind | null): Promise<Hit[]>;
  fileInfo(paths: string[]): Promise<Hit[]>;
  openPath(path: string): Promise<void>;
  revealPath(path: string): Promise<void>;
  hideSearch(): Promise<void>;
  downloadReady(): Promise<boolean>;
  downloadStart(url: string, audioOnly: boolean, premiere: boolean): Promise<number>;
  downloadsGet(): Promise<Download[]>;
  panelGet(): Promise<Panel>;
  panelSet(change: { brightness?: number; warmth?: number }): Promise<void>;
  openSettings(page: SettingsPage): Promise<void>;
  power(action: PowerAction): Promise<void>;
  recordToggle(): Promise<void>;
  callGet(): Promise<Call | null>;
  ringGet(): Promise<Ring | null>;
  /** Rejects with a sentence for the user when the app did not take it. */
  callAction(action: CallAction): Promise<void>;
  junkScan(): Promise<Junk[]>;
  junkClean(ids: string[]): Promise<number>;
  drivesGet(): Promise<Drive[]>;
  usageScan(path: string): Promise<Usage[]>;
  installedGet(): Promise<Installed[]>;
  uninstall(id: string): Promise<void>;
  /** Stores the bytes and returns the file name. */
  mediaSave(bytes: ArrayBuffer, ext: string): Promise<string>;
  mediaDelete(name: string): Promise<void>;
  mediaUrl(name: string): string;
  /** The user's own Windows wallpaper, as an image file. Empty while another program draws a live one. */
  deskGet(): Promise<ArrayBuffer>;
  statsGet(): Promise<Stats>;
  updateGet(): Promise<Update>;
  updateCheck(): Promise<void>;
  /** Downloads and installs. Nook is closed and started again on the way. */
  updateInstall(): Promise<void>;
  quit(): Promise<void>;
  windowAction(action: 'minimize' | 'maximize' | 'close'): Promise<void>;
  on<K extends keyof Events>(event: K, fn: (payload: Events[K]) => void): void;
}

export const isTauri = '__TAURI_INTERNALS__' in globalThis;

let current: Backend | null = null;
export const setBackend = (b: Backend): void => { current = b; };
export function backend(): Backend {
  if (!current) throw new Error('Backend used before start-up');
  return current;
}
