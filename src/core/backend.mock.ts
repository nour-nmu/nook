import type { Backend, Events } from './backend';
import { dayKey } from './time';
import type { App, AudioSession, Call, Clip, Devices, Download, Hit, Installed, Junk, Media, Panel, Ring, State, Update } from './types';

/** In-browser stand-in for the Rust host: used by the preview page and the end-to-end tests. */
const KEY = 'nook-state';
const LINES = ['the kettle hums a quiet tune', 'streetlight on the window pane', 'nowhere else i need to be', 'stay until the morning train', 'little paws across the floor', 'and the rain, the rain, the rain'];
const TRACKS = [
  { title: 'Window Seat', artist: 'The Paper Lamps', durationMs: 48_000, hue: 265 },
  { title: 'Slow Kettle', artist: 'Biscuit & Friends', durationMs: 60_000, hue: 18 },
];

const cover = (hue: number): string => 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="hsl(${hue} 45% 26%)"/><circle cx="42" cy="24" r="12" fill="hsl(${hue + 30} 85% 72%)"/><path d="M0 46 Q16 32 32 44 T64 40 V64 H0Z" fill="hsl(${hue - 20} 50% 14%)"/></svg>`);
const appIcon = (letter: string, hue: number): string => 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="hsl(${hue} 62% 52%)"/><text x="32" y="44" font-family="sans-serif" font-weight="700" font-size="34" fill="#fff" text-anchor="middle">${letter}</text></svg>`);

/** Storage that falls back to memory where the browser forbids it, as in a sandboxed page. */
const memory = new Map<string, string>();
const read = <T,>(key: string): T | null => {
  let raw = memory.get(key) ?? null;
  try { raw = localStorage.getItem(key) ?? raw; } catch { /* use memory */ }
  return raw ? (JSON.parse(raw) as T) : null;
};
const write = (key: string, value: unknown): void => {
  const raw = JSON.stringify(value);
  memory.set(key, raw);
  try { localStorage.setItem(key, raw); } catch { /* use memory */ }
};

/** Plays the wallpaper that somebody has in Windows. */
async function windowsWallpaper(): Promise<ArrayBuffer> {
  const c = new OffscreenCanvas(640, 360), g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 640, 360);
  ['#0b3d5c', '#1f8a8c', '#f2b36b'].forEach((color, i) => sky.addColorStop(i / 2, color));
  g.fillStyle = sky; g.fillRect(0, 0, 640, 360);
  g.fillStyle = '#ffe2a8'; g.beginPath(); g.arc(470, 150, 60, 0, 7); g.fill();
  return (await c.convertToBlob()).arrayBuffer();
}

export function mockBackend(onWindow: (action: 'show' | 'minimize' | 'maximize' | 'close') => void): Backend {
  const listeners: { [K in keyof Events]?: ((p: Events[K]) => void)[] } = {};
  const emit = <K extends keyof Events>(k: K, p: Events[K]) => listeners[k]?.forEach((fn) => fn(p));
  let saved = read<Partial<State>>(KEY);
  let track = 0;
  const load = (i: number, playing: boolean): Media => {
    track = (i + TRACKS.length) % TRACKS.length;
    const { title, artist, durationMs, hue } = TRACKS[track];
    return { title, artist, durationMs, playing, positionMs: 0, at: Date.now(), art: cover(hue) };
  };
  let song = load(0, true);
  const setSong = (m: Media) => { song = m; emit('media', song); };
  const elapsed = () => song.positionMs + (song.playing ? Date.now() - song.at : 0);
  setInterval(() => { if (elapsed() >= song.durationMs) setSong(load(track + 1, true)); }, 500);

  let list: App[] = [['Files', 'F', 42], ['Browser', 'B', 205], ['Music', 'M', 140], ['Chat', 'C', 245], ['Code', 'K', 330]]
    .map(([name, letter, hue], i) => ({ path: String(name), name: String(name), icon: appIcon(String(letter), Number(hue)), running: i % 2 === 0, active: i === 0 }));
  const audio: AudioSession[] = [
    { id: 'master', name: 'Everything', icon: null, volume: 0.8, muted: false },
    ...list.slice(1, 4).map((a, i) => ({ id: a.path, name: a.name, icon: a.icon, volume: 1 - i * 0.25, muted: false })),
  ];
  let clips: Clip[] = ['Friday, 7pm, the usual place', 'https://example.com/a-nice-article', '#c79bff'].map((text, i) => ({ id: i + 1, kind: 'text', text, thumb: null, at: Date.now() - i * 90_000 }));
  const files: Hit[] = [['Holiday plan.docx', 'document'], ['Rainy street.png', 'picture'], ['Window Seat.mp3', 'music'], ['Projects', 'folder'], ['Browser', 'app'], ['Birthday.mp4', 'video']]
    .map(([name, kind]) => ({ path: `C:\\Users\\You\\${name}`, name, folder: 'C:\\Users\\You', kind: kind as Hit['kind'], icon: null }));
  const downloads: Download[] = [];
  const panel: Panel = { brightness: 0.7, warmth: 0, battery: 0.82, charging: false };
  let junk: Junk[] = [{ id: 'temp', name: 'Temporary files', bytes: 3.4e9 }, { id: 'thumbs', name: 'Thumbnail cache', bytes: 4.1e8 }, { id: 'bin', name: 'Recycle bin', bytes: 1.9e9 }];
  let installed: Installed[] = [{ id: 'a', name: 'Old Video Editor', publisher: 'Example Co', bytes: 4.2e9 }, { id: 'b', name: 'Paint Studio', publisher: 'Example Co', bytes: 9e8 }];
  /** Open the preview with ?update, ?live, ?call or ?ring to see what these do. */
  const wants = new URLSearchParams(location.search), hasUpdate = wants.has('update');
  let talk: Call | null = wants.has('call') ? { app: 'Discord', since: Date.now() - 754_000, channel: 'Late night / Cat club', muted: false, deafened: false } : null;
  let bell: Ring | null = wants.has('ring') ? { app: 'WhatsApp', name: 'Biscuit’s vet', video: false } : null;
  const devices: Devices = {
    outputs: [{ id: 'o1', name: 'Speakers (Realtek Audio)', used: true }, { id: 'o2', name: 'Headphones (Cat Ears 3)', used: false }],
    inputs: [{ id: 'i1', name: 'Microphone Array (Realtek Audio)', used: true }, { id: 'i2', name: 'Headset (Cat Ears 3)', used: false }],
  };
  const NEWER = { stage: 'available', version: '9.9.9', notes: '- A surprise for your cat\n- Fewer bugs' } as const;
  let update: Update = { current: '0.0.0', stage: 'idle', version: null, notes: '', progress: 0, error: null, updated: false, ...(hasUpdate ? NEWER : {}) };
  const setUpdate = (u: Partial<Update>) => { update = { ...update, ...u }; emit('update', update); };
  addEventListener('keydown', (e) => { if (e.ctrlKey && e.altKey && e.code === 'KeyN') emit('notch-toggle', null); });
  if (wants.has('game')) setTimeout(() => emit('covered', true), 300);
  const wait = (ms: number) => new Promise((r) => { setTimeout(r, ms); });
  /** Own files last as long as the page. */
  const media = new Map<string, string>();
  addEventListener('pointermove', (e) => emit('cursor', { x: e.clientX, y: e.clientY }));

  return {
    stateGet: async () => saved,
    async statePatch(p) {
      saved = { ...saved, ...p };
      write(KEY, saved);
      emit('state', saved as State);
    },
    mediaGet: async () => song,
    async mediaControl(action, positionMs = 0) {
      if (action === 'next' || action === 'prev') setSong(load(track + (action === 'next' ? 1 : -1), song.playing));
      else if (action === 'seek') setSong({ ...song, positionMs, at: Date.now() });
      else setSong({ ...song, positionMs: elapsed(), at: Date.now(), playing: !song.playing });
    },
    audioGet: async () => audio.map((a) => ({ ...a })),
    async audioSet(id, volume, muted) { Object.assign(audio.find((a) => a.id === id) ?? {}, { volume, muted }); },
    devicesGet: async () => structuredClone(devices),
    async deviceUse(id) { for (const all of [devices.outputs, devices.inputs]) if (all.some((d) => d.id === id)) for (const d of all) d.used = d.id === id; },
    appsGet: async () => list,
    async appActivate(path) {
      list = list.map((a) => ({ ...a, running: a.running || a.path === path, active: a.path === path && !a.active }));
      emit('apps', list);
    },
    setHitRects: async () => {},
    openStart: async () => {},
    async showMain(t) { onWindow('show'); emit('tab', t); },
    lyricsGet: async (_a, _t, durationMs) => LINES.concat(LINES).map((l, i, all) => {
      const s = 2 + Math.floor((i * (durationMs / 1000 - 4)) / all.length);
      return `[${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.00]${l}`;
    }).join('\n'),
    weatherGet: async (city) => (city ? { place: city, tempC: 12, code: 61, days: [61, 3, 0, 80, 71].map((code, i) => ({ date: dayKey(new Date(Date.now() + i * 864e5)), code, minC: 6 - i, maxC: 13 - i })) } : null),
    docGet: async (name) => read(`nook-${name}`),
    async docPut(name, value) { write(`nook-${name}`, value); emit('doc', { name, value }); },
    clipsGet: async () => clips,
    async clipUse(id) { const c = clips.find((o) => o.id === id); if (c) await navigator.clipboard?.writeText(c.text).catch(() => {}); },
    async clipsClear() { clips = []; emit('clips', clips); },
    search: async (query, kind) => files.filter((f) => (!kind || f.kind === kind) && query.toLowerCase().split(/\s+/).every((w) => f.name.toLowerCase().includes(w))),
    fileInfo: async (paths) => files.filter((f) => paths.includes(f.path)),
    openPath: async () => {},
    revealPath: async () => {},
    hideSearch: async () => {},
    downloadReady: async () => true,
    async downloadStart(url) {
      const d: Download = { id: downloads.length + 1, title: new URL(url).hostname, percent: 0, status: 'working', path: null, error: null };
      downloads.unshift(d);
      const timer = setInterval(() => {
        d.percent = Math.min(100, d.percent + 20);
        if (d.percent === 100) { d.status = 'done'; clearInterval(timer); }
        emit('downloads', downloads.map((o) => ({ ...o })));
      }, 250);
      return d.id;
    },
    downloadsGet: async () => downloads,
    panelGet: async () => ({ ...panel }),
    async panelSet(change) { Object.assign(panel, change); },
    openSettings: async () => {},
    power: async () => {},
    recordToggle: async () => {},
    callGet: async () => talk,
    ringGet: async () => bell,
    async callAction(action) {
      if (action === 'accept' || action === 'decline') { bell = null; emit('ring', bell); }
      if (action === 'accept') talk = { app: 'Discord', since: Date.now(), channel: 'Biscuit', muted: false, deafened: false };
      else if (action === 'leave') talk = null;
      else if (talk && action === 'mute') talk = { ...talk, muted: !talk.muted };
      else if (talk && action === 'deafen') talk = { ...talk, deafened: !talk.deafened };
      emit('call', talk);
    },
    junkScan: async () => junk,
    async junkClean(ids) { const freed = junk.filter((j) => ids.includes(j.id)).reduce((n, j) => n + j.bytes, 0); junk = junk.map((j) => (ids.includes(j.id) ? { ...j, bytes: 0 } : j)); return freed; },
    drivesGet: async () => [{ path: 'C:\\', name: 'Windows', total: 5.1e11, free: 1.4e11 }],
    usageScan: async (path) => [['Videos', 1.1e11, true], ['Games', 9.4e10, true], ['Pictures', 3.1e10, true], ['old-backup.zip', 1.2e10, false]].map(([name, bytes, isFolder]) => ({ path: `${path}${name}\\`, name: String(name), bytes: Number(bytes), isFolder: Boolean(isFolder) })),
    installedGet: async () => installed,
    async uninstall(id) { installed = installed.filter((i) => i.id !== id); },
    async mediaSave(bytes, ext) { const name = `${crypto.randomUUID()}.${ext}`; media.set(name, URL.createObjectURL(new Blob([bytes]))); return name; },
    async mediaDelete(name) { URL.revokeObjectURL(media.get(name) ?? ''); media.delete(name); },
    mediaUrl: (name) => media.get(name) ?? '',
    deskGet: async () => (wants.has('live') ? new ArrayBuffer(0) : windowsWallpaper()),
    statsGet: async () => ({ cpu: 0.18 + 0.1 * Math.sin(Date.now() / 4000), memory: 0.54, uptimeMs: performance.now() + 7.4e6 }),
    updateGet: async () => update,
    async updateCheck() {
      setUpdate({ stage: 'checking', error: null });
      await wait(400);
      setUpdate(hasUpdate ? NEWER : { stage: 'idle' });
    },
    async updateInstall() {
      for (let i = 1; i <= 8; i++) { setUpdate({ stage: 'downloading', progress: i / 8 }); await wait(120); }
      setUpdate({ stage: 'installing' });
      await wait(600);
      setUpdate({ ...NEWER, error: 'This is only the preview, so there is nothing to update.' });
    },
    quit: async () => {},
    windowAction: async (a) => onWindow(a),
    on: (event, fn) => { ((listeners[event] ??= []) as (typeof fn)[]).push(fn); },
  };
}
