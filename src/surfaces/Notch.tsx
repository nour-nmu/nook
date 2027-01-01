import { useEffect, useRef, useState } from 'preact/hooks';
import { backend } from '../core/backend';
import * as focus from '../core/focus';
import { nextLook, applyLook } from '../core/looks';
import { artColor, lyric, position } from '../core/music';
import { doc } from '../core/docs';
import { call, covered, cursor, media, messages, notchPresses, now, patch, ring, state, windows } from '../core/store';
import { clockText, trackTime } from '../core/time';
import type { AudioSession, Device, Devices, Hit } from '../core/types';
import { ClipList } from '../tools/Tools';
import { addTask, AddField, Chip, Controls, feedCat, Progress, TaskList } from '../ui/bits';
import { Dots } from '../ui/Dots';
import { Icon, type IconName } from '../ui/Icon';
import { CallTab, RingView } from './CallViews';
import { KIND_ICON } from './Search';

type NotchTab = 'phone' | 'music' | 'volume' | 'timer' | 'tasks' | 'clip' | 'folder' | 'grid';
const TABS: { id: NotchTab; label: string; glow: string }[] = [
  { id: 'music', label: 'Music', glow: '#3a3a40' }, { id: 'volume', label: 'Volume', glow: '#2b3a7a' }, { id: 'timer', label: 'Focus timer', glow: '#7a2f2b' },
  { id: 'tasks', label: 'Tasks', glow: '#1f6a44' }, { id: 'clip', label: 'Clipboard', glow: '#6a5a1f' }, { id: 'folder', label: 'File shelf', glow: '#1f4a6a' }, { id: 'grid', label: 'Shortcuts', glow: '#5a2b7a' },
];
const CALL_TAB: (typeof TABS)[number] = { id: 'phone', label: 'Call', glow: '#2f8f5a' };
/** Slack around the notch before a leaving pointer closes it. */
const MARGIN = 14;
/** Where the live pill sits, and how long the mouse must rest on the top edge to open the notch over a window. */
const PILL = { w: 320, h: 34 };
const EDGE = { w: 160, h: 3 }, DWELL_MS = 450;

function MusicTab() {
  const m = media.value;
  if (!m) return <p class="empty">Play something and it shows up here.</p>;
  return (
    <div class="n-music">
      <header>{m.art && <img src={m.art} alt="" />}<div><b>{m.title}</b><small>{m.artist}</small></div><Controls /></header>
      <div class="n-time"><small>{trackTime(position.value)}</small><Progress /><small>{trackTime(m.durationMs)}</small></div>
      {lyric.value && <div class="n-lyric"><p>{lyric.value.now}</p><small>{lyric.value.next}</small></div>}
    </div>
  );
}

/** One choice, opened in place: a list that hung over the edge would close the notch. */
function DevicePick({ label, icon, list, onPick }: { label: string; icon: IconName; list: Device[]; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const used = list.find((d) => d.used);
  return (
    <div class="n-device">
      <button aria-expanded={open} aria-label={`${label}: ${used?.name ?? 'none'}`} onClick={() => setOpen(!open)}><Icon name={icon} size={16} /><span>{used?.name ?? `No ${label.toLowerCase()}`}</span><i class={open ? 'up' : ''}>⌄</i></button>
      {open && <ul>{list.map((d) => <li key={d.id}><button class={d.used ? 'on' : ''} aria-pressed={d.used} onClick={() => { onPick(d.id); setOpen(false); }}>{d.name}</button></li>)}</ul>}
    </div>
  );
}

function DevicePicks() {
  const [devices, setDevices] = useState<Devices | null>(null);
  const [error, setError] = useState('');
  const load = () => { backend().devicesGet().then(setDevices, console.warn); };
  useEffect(() => { load(); const timer = setInterval(load, 3000); return () => clearInterval(timer); }, []);
  const pick = (id: string) => { setError(''); backend().deviceUse(id).catch((e) => setError(String(e))).finally(load); };
  if (!devices) return null;
  return (
    <div class="n-devices">
      <DevicePick label="Speaker" icon="volume" list={devices.outputs} onPick={pick} />
      <DevicePick label="Microphone" icon="mic" list={devices.inputs} onPick={pick} />
      {error && <p class="error" role="alert">{error}</p>}
    </div>
  );
}

function VolumeTab() {
  const [list, setList] = useState<AudioSession[]>([]);
  const busy = useRef(false);
  useEffect(() => {
    const load = () => { if (!busy.current) backend().audioGet().then((l) => { if (!busy.current) setList(l); }, console.warn); };
    load();
    const timer = setInterval(load, 1000);
    return () => clearInterval(timer);
  }, []);
  const set = (s: AudioSession, volume: number, muted: boolean) => {
    setList((l) => l.map((o) => (o.id === s.id ? { ...o, volume, muted } : o)));
    void backend().audioSet(s.id, volume, muted);
  };
  return (
    <>
    <DevicePicks />
    <div class="n-volume" onPointerDown={() => { busy.current = true; }} onPointerUp={() => { busy.current = false; }}>
      {list.map((s) => (
        <div key={s.id} class={s.muted ? 'muted' : ''}>
          <button class="ghost tiny" aria-label={`${s.muted ? 'Unmute' : 'Mute'} ${s.name}`} onClick={() => set(s, s.volume, !s.muted)}>
            {s.icon && !s.muted ? <img src={s.icon} alt="" /> : <Icon name={s.muted ? 'mute' : 'volume'} />}
          </button>
          <span>{s.name}</span>
          <input type="range" min="0" max="100" value={Math.round(s.volume * 100)} aria-label={`${s.name} volume`} style={{ '--v': `${s.volume * 100}%` }}
            onInput={(e) => set(s, Number(e.currentTarget.value) / 100, false)} />
          <small>{Math.round(s.volume * 100)}</small>
        </div>
      ))}
    </div>
    </>
  );
}

function TimerTab() {
  const f = state.value.focus;
  return (
    <div class="n-timer">
      <Dots text={clockText(focus.remaining(f, now.value))} height={34} />
      <div>{[15, 25, 45, 60].map((m) => <Chip key={m} on={f.minutes === m} onClick={() => patch({ focus: focus.setLength(m) })}>{m}</Chip>)}</div>
      <button class="round" aria-label={focus.isRunning(f) ? 'Pause' : 'Start'} onClick={() => patch({ focus: focus.toggle(f, Date.now()) })}><Icon name={focus.isRunning(f) ? 'pause' : 'play'} /></button>
    </div>
  );
}

const shelf = () => doc<string[]>('shelf', []);
export const addToShelf = (paths: string[]): void => { const s = shelf(); s.save([...new Set([...paths, ...s.value.value])].slice(0, 12)); };
function ShelfTab() {
  const { value, save } = shelf();
  const [files, setFiles] = useState<Hit[]>([]);
  useEffect(() => { backend().fileInfo(value.value).then(setFiles, console.warn); }, [value.value]);
  if (!value.value.length) return <p class="empty">Drop files here to keep them close.</p>;
  return <div class="n-shelf">{files.map((h) => <div key={h.path}><button title={h.path} onClick={() => { void backend().openPath(h.path); }}>{h.icon ? <img src={h.icon} alt="" /> : <Icon name={KIND_ICON[h.kind]} size={24} />}<small>{h.name}</small></button>
    <button class="ghost tiny" aria-label={`Take ${h.name} off the shelf`} onClick={() => save(value.value.filter((p) => p !== h.path))}><Icon name="close" size={11} /></button></div>)}</div>;
}

function GridTab() {
  const items: [string, IconName, () => void][] = [
    ['Feed cat', 'heart', feedCat],
    ['New look', 'palette', () => patch(applyLook(nextLook(state.value.look), state.value))],
    ['Record', 'record', () => { void backend().recordToggle(); }],
    ['Turbo', 'play', () => patch({ turbo: !state.value.turbo })],
    ['Open Nook', 'home', () => { void backend().showMain('home'); }],
  ];
  return <div class="n-grid">{items.map(([label, icon, run]) => <button key={label} onClick={run}><Icon name={icon} size={20} />{label}</button>)}</div>;
}

const BODY = { music: MusicTab, volume: VolumeTab, timer: TimerTab, tasks: () => <div class="n-tasks"><TaskList /><AddField placeholder="Add something, like gym at 6" onAdd={addTask} /></div>, clip: () => <ClipList limit={8} />, folder: ShelfTab, phone: CallTab, grid: GridTab };

export function Notch({ notice, onQuick }: { notice: string | null; onQuick: () => void }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<NotchTab>('music');
  const ref = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);

  // The host stops sending pointer events once the mouse is off the notch, so leaving is judged from its cursor feed.
  // Opened by its shortcut it also stays while the mouse is somewhere else, until the mouse has been on it.
  const held = useRef(false);
  const presses = useRef(notchPresses.value);
  useEffect(() => {
    if (presses.current === notchPresses.value) return;
    presses.current = notchPresses.value;
    held.current = !open;
    setOpen(!open);
  }, [notchPresses.value]);
  useEffect(() => {
    if (!open) return;
    let outside = 0;
    const timer = setInterval(() => {
      const c = cursor.current, box = ref.current?.getBoundingClientRect();
      if (!c || !box) return;
      const inside = c.x >= box.left - MARGIN && c.x <= box.right + MARGIN && c.y <= box.bottom + MARGIN;
      if (inside) held.current = false;
      outside = inside || held.current ? 0 : outside + 1;
      if (outside >= 3) { (document.activeElement as HTMLElement | null)?.blur(); setOpen(false); }
    }, 100);
    return () => clearInterval(timer);
  }, [open]);

  const { notchOver, notchOpens } = state.value.style;
  const left = (innerWidth - PILL.w) / 2;
  const over = covered.value || notchOver !== 'full' && windows.value.some((w) => w.x < left + PILL.w && w.x + w.w > left && w.y < PILL.h && w.y + w.h > 0);
  // Over a window the closed notch never takes the mouse, so what is under it stays clickable. Resting on the edge opens it.
  const rings = ring.value !== null;
  const quiet = over && !open && !rings;
  useEffect(() => {
    if (!quiet || notchOver === 'hide') return;
    let since = 0;
    const timer = setInterval(() => {
      const c = cursor.current;
      const resting = c && c.y <= EDGE.h && Math.abs(c.x - innerWidth / 2) <= EDGE.w / 2;
      since = resting ? since || Date.now() : 0;
      if (since && Date.now() - since >= DWELL_MS) setOpen(true);
    }, 50);
    return () => clearInterval(timer);
  }, [quiet, notchOver]);

  useEffect(() => {
    if (!open || !body.current) return;
    const el = body.current;
    const watch = new ResizeObserver(() => setHeight(el.offsetHeight));
    watch.observe(el);
    return () => watch.disconnect();
  }, [open, tab]);

  const f = state.value.focus, m = media.value;
  const glow = tab === 'music' ? artColor.value ?? TABS[0].glow : [CALL_TAB, ...TABS].find((t) => t.id === tab)?.glow;
  const Body = BODY[tab];
  const latest = messages.value[0];
  const message = latest && now.value - latest.at < 6000 ? latest : null;
  const news = message || notice;
  const pill = quiet && !news ? null : message ? <span><b>{message.title}</b> {message.text}</span>
    : notice ? <span>{notice}</span>
    : focus.isRunning(f) ? <><Icon name="timer" size={13} /><span>{clockText(focus.remaining(f, now.value))}</span></>
      : call.value ? <><i class="live-dot" /><span>{clockText(now.value - call.value.since)}</span></>
      : m?.playing ? <>{m.art && <img src={m.art} alt="" />}<span>{lyric.value?.now ?? m.title}</span><i class="bars"><i /><i /><i /></i></>
        : null;

  if (rings) return <div ref={ref} data-hit class="notch ring"><RingView /></div>;
  return (
    <div ref={ref} data-hit={quiet ? undefined : true} class={`notch ${open ? 'open' : pill ? 'live' : quiet ? (notchOver === 'hide' ? 'gone' : 'slim') : ''}`} style={{ '--glow': glow, height: open && height ? `${height}px` : undefined }}
      onPointerEnter={() => { if (!quiet && notchOpens === 'hover') setOpen(true); }} onClick={() => { if (!quiet) setOpen(true); }}>
      {open ? (
        <div ref={body} class="n-body">
          <nav>{(call.value ? [CALL_TAB, ...TABS] : TABS).map((t) => <button key={t.id} class={`ghost ${tab === t.id ? 'on' : ''}`} aria-label={t.label} title={t.label} onClick={() => setTab(t.id)}><Icon name={t.id} size={16} /></button>)}
            <button class="ghost end" aria-label="Open Nook" title="Open Nook" onClick={() => { void backend().showMain('home'); }}><Icon name="heart" size={16} /></button>
            <button class="ghost" aria-label="Quick settings" title="Quick settings" onClick={onQuick}><Icon name="power" size={16} /></button></nav>
          <Body />
        </div>
      ) : <div class="n-pill">{pill}</div>}
    </div>
  );
}
