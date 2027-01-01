import { computed, signal } from '@preact/signals';
import { backend } from './backend';
import { defaultState, hydrate } from './looks';
import type { App, Call, Clip, Download, MainTab, Media, Message, Rect, Ring, State, Update } from './types';

export const state = signal<State>(hydrate(null));
export const media = signal<Media | null>(null);
export const apps = signal<App[]>([]);
export const windows = signal<Rect[]>([]);
export const tab = signal<MainTab>('home');
/** Null until this window has reported a pointer position. Not for rendering: it changes 60 times a second. */
export const cursor: { current: { x: number; y: number } | null } = { current: null };
/** Ticks once a second, aligned to the clock. */
export const now = signal(Date.now());
export const minute = computed(() => Math.floor(now.value / 60_000));
/** True while another app fills the screen. */
export const covered = signal(false);
export const clips = signal<Clip[]>([]);
export const downloads = signal<Download[]>([]);
export const call = signal<Call | null>(null);
/** How often the notch's shortcut was pressed. */
export const notchPresses = signal(0);
/** Somebody who calls right now. */
export const ring = signal<Ring | null>(null);
export const update = signal<Update | null>(null);
/** The last few notifications, newest first. Kept in memory only. */
export const messages = signal<Message[]>([]);

export const togglePin = ({ path }: App): void => {
  const { pinned } = state.value;
  patch({ pinned: pinned.includes(path) ? pinned.filter((p) => p !== path) : [...pinned, path] });
};

/** Applied locally at once, then confirmed by the host's `state` event. */
export function patch(change: Partial<State>): void {
  state.value = { ...state.value, ...change };
  backend().statePatch(change).catch((e) => console.error('Could not save', e));
}

export async function startStore(): Promise<void> {
  const b = backend();
  b.on('state', (s) => { state.value = hydrate(s); });
  b.on('media', (m) => { media.value = m; });
  b.on('apps', (a) => { apps.value = a; });
  b.on('windows', (w) => { windows.value = w; });
  b.on('cursor', (c) => { cursor.current = c; });
  b.on('tab', (t) => { tab.value = t; });
  b.on('covered', (c) => { covered.value = c; });
  b.on('clips', (c) => { clips.value = c; });
  b.on('downloads', (d) => { downloads.value = d; });
  b.on('update', (u) => { update.value = u; });
  b.on('call', (c) => { call.value = c; });
  b.on('notch-toggle', () => { notchPresses.value++; });
  b.on('ring', (r) => { ring.value = r; });
  b.on('message', (m) => { messages.value = [m, ...messages.value].slice(0, 12); });

  const saved = await b.stateGet();
  state.value = saved ? hydrate(saved) : defaultState(new Date(), { w: screen.width, h: screen.height });
  if (!saved) patch(state.value);
  const optional = <T,>(p: Promise<T>, set: (v: T) => void) => p.then(set, (e) => console.warn(e));
  void optional(b.mediaGet(), (m) => { media.value = m; });
  void optional(b.appsGet(), (a) => { apps.value = a; });

  void optional(b.clipsGet(), (c) => { clips.value = c; });
  void optional(b.downloadsGet(), (d) => { downloads.value = d; });
  void optional(b.updateGet(), (u) => { update.value = u; });
  void optional(b.ringGet(), (r) => { ring.value = r; });
  void optional(b.callGet(), (c) => { call.value = c; });

  const tick = () => {
    now.value = Date.now();
    setTimeout(tick, 1000 - (Date.now() % 1000));
  };
  tick();
}
