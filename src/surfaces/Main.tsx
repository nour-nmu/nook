import { useEffect, useRef } from 'preact/hooks';
import { BREED_NAMES } from '../cat/sprites';
import { backend } from '../core/backend';
import * as focus from '../core/focus';
import { LOOKS, nextLook } from '../core/looks';
import { useClock } from '../core/clock';
import { apps, now, patch, state, tab, togglePin } from '../core/store';
import { clockText } from '../core/time';
import { BREEDS, WIDGETS, type CatMode, type MainTab, type State, type WidgetId } from '../core/types';
import { addTask, AddField, CAT_MODES, CatSprite, Chip, feedCat, FilePick, TaskList, Toggle } from '../ui/bits';
import { AskDialog } from '../ui/Ask';
import { Dots } from '../ui/Dots';
import { UpdateBanner, UpdateRow } from '../ui/Update';
import { Icon } from '../ui/Icon';
import { Space } from '../space/Space';
import { Boost } from '../tools/Boost';
import { Tools } from '../tools/Tools';
import { WIDGET_INFO } from '../widgets';
import { placeOf } from '../widgets/extra';
import { noWallpaper, LookCard, Looks } from './Looks';

const TABS: Record<MainTab, string> = { home: 'Home', space: 'Space', focus: 'Focus', cat: 'Cat', widgets: 'Widgets', looks: 'Looks', tools: 'Tools', boost: 'Boost', settings: 'Settings' };

function Home() {
  const { time, date } = useClock();
  const s = state.value;
  const suggestion = nextLook(s.look);
  return (
    <section class="home">
      <header><Dots text={time} height={104} /><p>{date}</p></header>
      <div class="cards">
        <article class="card"><h2>Today</h2><TaskList /><AddField placeholder="What matters today?" onAdd={addTask} /></article>
        <article class="card"><h2>Focus</h2><Dots text={clockText(focus.remaining(s.focus, now.value))} height={40} />
          <button class="primary" onClick={() => patch({ focus: focus.toggle(s.focus, Date.now()) })}>{focus.isRunning(s.focus) ? 'Pause' : 'Start'}</button></article>
        <div class="card suggestion"><LookCard look={suggestion} /></div>
      </div>
    </section>
  );
}

const SITES = ['TikTok', 'Instagram', 'YouTube', 'Facebook', 'Reddit', 'Twitch', 'Netflix', 'Snapchat', 'Pinterest'];
function Focus() {
  const { focus: f, guard } = state.value;
  const sites = [...new Set([...SITES, ...guard.sites])];
  const running = focus.isRunning(f);
  return (
    <section class="focus-tab">
      <Dots text={clockText(focus.remaining(f, now.value))} height={150} ghost />
      <div class="row">{[15, 25, 45, 60].map((m) => <Chip key={m} on={f.minutes === m} onClick={() => patch({ focus: focus.setLength(m) })}>{m} min</Chip>)}</div>
      <CatSprite breed={state.value.cat.breed} scale={4} pose={running ? 'sit' : 'sleep'} />
      <div class="row">
        <button class="primary" onClick={() => patch({ focus: focus.toggle(f, Date.now()) })}>{running ? 'Pause' : 'Start'}</button>
        <button class="ghost" aria-label="Reset" onClick={() => patch({ focus: focus.reset(f) })}><Icon name="reset" /></button>
      </div>
      <article class="card guard"><Toggle label={`${state.value.cat.name} closes these while you focus`} hint="Only that browser tab, and only during a session" on={guard.on} onChange={(on) => patch({ guard: { ...guard, on } })} />
        <div class="row">{sites.map((s) => <Chip key={s} on={guard.sites.includes(s)} onClick={() => patch({ guard: { ...guard, sites: guard.sites.includes(s) ? guard.sites.filter((o) => o !== s) : [...guard.sites, s] } })}>{s}</Chip>)}</div>
        <AddField placeholder="Add a site by name" onAdd={(s) => { if (s.length > 2 && !guard.sites.includes(s)) patch({ guard: { ...guard, sites: [...guard.sites, s] } }); }} /></article>
    </section>
  );
}

function CatTab() {
  const { cat } = state.value;
  const set = (c: Partial<State['cat']>) => patch({ cat: { ...cat, ...c } });
  return (
    <section class="cat-tab">
      <div class="portrait">
        <input class="title" value={cat.name} maxLength={16} aria-label="Cat name" onChange={(e) => set({ name: e.currentTarget.value.trim() || 'Biscuit' })} />
        <p>{BREED_NAMES[cat.breed]}</p>
        <CatSprite breed={cat.breed} scale={11} />
      </div>
      <div class="stack">
        <article class="card breeds">{BREEDS.map((b) => (
          <button key={b} class={cat.breed === b ? 'on' : ''} aria-pressed={cat.breed === b} title={BREED_NAMES[b]} aria-label={BREED_NAMES[b]} onClick={() => set({ breed: b })}><CatSprite breed={b} scale={2} /></button>))}
        </article>
        <article class="card">
          <Toggle label="Cat on my desktop" hint="Off removes it until you want it back" on={state.value.parts.cat} onChange={(on) => setPart('cat', on)} />
          <h2>What it does</h2>
          <div class="row">{(Object.keys(CAT_MODES) as CatMode[]).map((m) => <Chip key={m} on={cat.mode === m} onClick={() => set({ mode: m })}>{CAT_MODES[m]}</Chip>)}</div>
          <div class="row"><small>Size</small>{(['Tiny', 'Small', 'Chunky'] as const).map((l, i) => <Chip key={l} on={cat.size === i + 1} onClick={() => set({ size: (i + 1) as 1 | 2 | 3 })}>{l}</Chip>)}
            <Chip onClick={feedCat}>Feed</Chip></div>
        </article>
      </div>
    </section>
  );
}

const ZONES = Intl.supportedValuesOf('timeZone');
async function shrink(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 480 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')?.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c.toDataURL('image/jpeg', 0.85);
}

function Widgets() {
  const s = state.value;
  const placed = (id: WidgetId) => s.widgets.some((w) => w.id === id);
  const flip = (id: WidgetId) => patch({ widgets: placed(id) ? s.widgets.filter((w) => w.id !== id) : [...s.widgets, { id, x: 0.5, y: 0.35 }] });
  const setHabits = (habits: State['habits']) => patch({ habits });
  const addPhotos = async (files: File[]) => {
    try {
      const added = await Promise.all(files.slice(0, 2).map(shrink));
      if (added.length) patch({ photos: [...added, ...state.value.photos].slice(0, 2) });
    } catch (e) { console.warn('Could not read that picture', e); }
  };
  return (
    <section>
      <h1>Your widgets</h1><p>Click one to put it on your desktop, click again to take it off. Drag them anywhere, and point at one to change its size.</p>
      <div class="widget-grid">{WIDGETS.map((id) => {
        const { name, hint, Body } = WIDGET_INFO[id];
        return (
          <div key={id} class={`card pick ${placed(id) ? 'on' : ''}`}>
            <button class="cover-all" aria-pressed={placed(id)} aria-label={name} onClick={() => flip(id)} />
            <div class={`sample w-${id}`} inert><Body /></div>
            <footer><span><b>{name}</b><small>{hint}</small></span><Icon name={placed(id) ? 'check' : 'plus'} /></footer>
          </div>
        );
      })}</div>
      <div class="cards even">
        <article class="card"><h2>Countdown</h2>
          <input value={s.countdown.label} maxLength={40} aria-label="Countdown name" onChange={(e) => patch({ countdown: { ...s.countdown, label: e.currentTarget.value } })} />
          <input type="date" value={s.countdown.date} aria-label="Countdown date" onChange={(e) => { if (e.currentTarget.value) patch({ countdown: { ...s.countdown, date: e.currentTarget.value } }); }} /></article>
        <article class="card"><h2>Habits</h2>
          <ul class="tasks">{s.habits.map((h) => <li key={h.id}><span>{h.name}</span><button class="ghost tiny" aria-label={`Delete ${h.name}`} onClick={() => setHabits(s.habits.filter((o) => o.id !== h.id))}><Icon name="close" size={12} /></button></li>)}</ul>
          {s.habits.length < 5 && <AddField placeholder="Add a habit" onAdd={(name) => setHabits([...s.habits, { id: crypto.randomUUID(), name, days: [] }])} />}</article>
        <article class="card"><h2>Weather and photos</h2>
          <input value={s.city} maxLength={60} placeholder="Your city, for the weather" aria-label="City" onChange={(e) => patch({ city: e.currentTarget.value.trim() })} />
          <FilePick accept="image/*" multiple onFiles={(f) => { void addPhotos(f); }}>Choose up to 2 photos</FilePick>
          <div class="row"><small>Water goal</small>{[6, 8, 10].map((n) => <Chip key={n} on={s.water.goal === n} onClick={() => patch({ water: { ...s.water, goal: n } })}>{n}</Chip>)}</div></article>
        <article class="card"><h2>Quick launch</h2><small>Open an app and it appears here. Pick the ones you want on your desktop.</small>
          <div class="row">{apps.value.map((a) => <Chip key={a.path} on={s.pinned.includes(a.path)} onClick={() => togglePin(a)}>{a.name}</Chip>)}</div></article>
        <article class="card"><h2>World clock</h2>
          <ul class="tasks">{s.zones.map((z) => <li key={z}><span>{placeOf(z)}</span><button class="ghost tiny" aria-label={`Delete ${placeOf(z)}`} onClick={() => patch({ zones: s.zones.filter((o) => o !== z) })}><Icon name="close" size={12} /></button></li>)}</ul>
          {s.zones.length < 4 && <select aria-label="Add a city" value="" onChange={(e) => { const z = e.currentTarget.value; if (z && !s.zones.includes(z)) patch({ zones: [...s.zones, z] }); }}>
            <option value="">Add a city</option>{ZONES.map((z) => <option key={z} value={z}>{z.replaceAll('_', ' ').replace('/', ', ')}</option>)}</select>}</article>
      </div>
    </section>
  );
}

const PARTS: [keyof State['parts'], string, string?][] = [
  ['wallpaper', 'Nook’s wallpaper', 'Off shows your own, or another app’s live wallpaper. Also try that if your PC feels slow'], ['widgets', 'Widgets'], ['dock', 'Nook’s dock', 'An extra bar with your apps. Your own taskbar stays'],
  ['replaceTaskbar', 'Hide the Windows taskbar', 'It comes back when you switch this off or quit Nook'], ['notch', 'Notch at the top of the screen'], ['cat', 'Cat on my desktop'],
  ['search', 'Search with Alt + Space'], ['clipboard', 'Clipboard history', 'Kept in memory only, and gone when Nook closes'],
  ['games', 'Notch over games and full-screen apps', 'Rest the mouse at the top, or press Ctrl + Alt + N. Does not work in games set to exclusive full screen'],
  ['calls', 'Calls in the notch', 'Shows who rings in Discord and WhatsApp, and your Discord channel. Nook looks for their call buttons, never at your chats'],
  ['messages', 'Messages in the notch', 'Shows Windows notifications. Windows may ask you to allow it'],
  ['lyrics', 'Live lyrics', 'Sends the song name and artist to lrclib.net'],
];
const setPart = (k: keyof State['parts'], on: boolean) => patch({ parts: { ...state.value.parts, [k]: on } });
const Startup = () => <Toggle label="Start Nook with Windows" hint="It opens quietly, without this window" on={state.value.parts.autostart} onChange={(on) => setPart('autostart', on)} />;

/** One setting with a few answers. */
function Choice<T extends string | number | boolean>({ label, hint, value, options, onPick }: { label: string; hint?: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return <div class="toggle" role="group" aria-label={label}><span>{label}{hint && <small>{hint}</small>}</span><div class="row">{options.map(([v, name]) => <Chip key={name} on={v === value} onClick={() => onPick(v)}>{name}</Chip>)}</div></div>;
}

function Settings() {
  const { parts, dockSize, style } = state.value;
  const set = (s: Partial<State['style']>) => patch({ style: { ...style, ...s } });
  return (
    <section class="narrow">
      <h1>Settings</h1>
      <article class="card"><Startup />
        <Toggle label="Tell me about new versions" hint="Asks github.com a few times a day. Nothing is installed until you say so" on={parts.updates} onChange={(on) => setPart('updates', on)} />
        <UpdateRow /></article>
      <h2>What you see</h2>
      <article class="card">{PARTS.filter(([k]) => k !== 'replaceTaskbar' || parts.dock).map(([k, label, hint]) => <Toggle key={k} label={label} hint={hint} on={parts[k]} onChange={(on) => setPart(k, on)} />)}
        {parts.dock && <Choice label="Dock size" value={dockSize} options={[['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']]} onPick={(d) => patch({ dockSize: d })} />}</article>
      <h2>Notch</h2>
      <article class="card">
        <Choice label="When a window is under it" hint="A line never covers your tabs. Rest the mouse on it to open the notch" value={style.notchOver} options={[['slim', 'Thin line'], ['hide', 'Hide'], ['full', 'Stay']]} onPick={(notchOver) => set({ notchOver })} />
        <Choice label="Opens when I" value={style.notchOpens} options={[['hover', 'Point at it'], ['click', 'Click it']]} onPick={(notchOpens) => set({ notchOpens })} /></article>
      <h2>Clock, weather and motion</h2>
      <article class="card">
        <Choice label="Clock" value={style.hour12} options={[[false, '24 hours'], [true, '12 hours']]} onPick={(hour12) => set({ hour12 })} />
        <Choice label="Temperature" value={style.fahrenheit} options={[[false, '°C'], [true, '°F']]} onPick={(fahrenheit) => set({ fahrenheit })} />
        <Choice label="Motion" hint="Saving energy helps on older laptops" value={style.fps} options={[[60, 'Smooth'], [30, 'Save energy']]} onPick={(fps) => set({ fps })} /></article>
      <button class="chip quit" onClick={() => { void backend().quit(); }}><Icon name="power" size={15} /> Quit Nook and restore my desktop</button>
    </section>
  );
}

const VIEWS = { home: Home, space: Space, focus: Focus, cat: CatTab, widgets: Widgets, looks: Looks, tools: Tools, boost: Boost, settings: Settings };

function Welcome() {
  const done = () => { patch({ onboarded: true }); };
  return <section><h1>Welcome. Pick a look.</h1><p>Your wallpaper, widgets and cat change together. You can switch any time, and nothing about your PC is changed for good.</p>
    <div class="row"><button class="chip" onClick={() => { noWallpaper(); done(); }}>Keep my own wallpaper</button></div>
    <div class="look-grid">{LOOKS.map((l) => <LookCard key={l.id} look={l} onPick={done} />)}</div><article class="card narrow"><Startup /></article><button class="primary fit" onClick={done}>Keep this one</button></section>;
}

export function Main() {
  const View = VIEWS[tab.value];
  const scroller = useRef<HTMLElement>(null);
  useEffect(() => { scroller.current?.scrollTo(0, 0); }, [tab.value]);
  const act = (a: 'minimize' | 'maximize' | 'close') => () => { void backend().windowAction(a); };
  return (
    <div class="main">
      <AskDialog />
      <div class="titlebar" data-tauri-drag-region>
        <button aria-label="Minimise" onClick={act('minimize')}><Icon name="min" size={14} /></button><button aria-label="Maximise" onClick={act('maximize')}><Icon name="max" size={12} /></button><button aria-label="Close" onClick={act('close')}><Icon name="close" size={14} /></button>
      </div>
      <UpdateBanner />
      <main ref={scroller}>{!state.value.onboarded ? <Welcome /> : <View />}</main>
      {state.value.onboarded && <nav class="tabs">{(Object.keys(TABS) as MainTab[]).map((t) => <button key={t} class={tab.value === t ? 'on' : ''} aria-current={tab.value === t ? 'page' : undefined} onClick={() => { tab.value = t; }}>{TABS[t]}</button>)}</nav>}
    </div>
  );
}
