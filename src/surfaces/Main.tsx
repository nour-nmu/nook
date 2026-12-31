import { useEffect, useRef } from 'preact/hooks';
import { BREED_NAMES } from '../cat/sprites';
import { backend } from '../core/backend';
import * as focus from '../core/focus';
import { applyLook, CURSOR_COLORS, LOOKS, nextLook, type Look } from '../core/looks';
import { now, patch, state, tab } from '../core/store';
import { clockText } from '../core/time';
import { BREEDS, EFFECTS, MATERIALS, SCENES, WIDGETS, type CatMode, type MainTab, type State, type WidgetId } from '../core/types';
import { SCENE_INFO } from '../scenes';
import { addTask, AddField, CAT_MODES, CatSprite, Chip, feedCat, TaskList, Toggle } from '../ui/bits';
import { AskDialog } from '../ui/Ask';
import { Dots } from '../ui/Dots';
import { Icon } from '../ui/Icon';
import { Thumb } from '../ui/Thumb';
import { Space } from '../space/Space';
import { Boost } from '../tools/Boost';
import { Tools } from '../tools/Tools';
import { useClock, WIDGET_INFO } from '../widgets';

const TABS: Record<MainTab, string> = { home: 'Home', space: 'Space', focus: 'Focus', cat: 'Cat', widgets: 'Widgets', looks: 'Looks', tools: 'Tools', boost: 'Boost', settings: 'Settings' };
const title = (id: string) => id[0].toUpperCase() + id.slice(1);

function LookCard({ look, onPick }: { look: Look; onPick?: () => void }) {
  const on = state.value.look === look.id;
  return (
    <button class={`look ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => { patch(applyLook(look, state.value)); onPick?.(); }}>
      <Thumb scene={look.scene} /><span>{look.name}</span><CatSprite breed={look.breed} scale={2} />
    </button>
  );
}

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
          <h2>What it does</h2>
          <div class="row">{(Object.keys(CAT_MODES) as CatMode[]).map((m) => <Chip key={m} on={cat.mode === m} onClick={() => set({ mode: m })}>{CAT_MODES[m]}</Chip>)}</div>
          <div class="row"><small>Size</small>{(['Tiny', 'Small', 'Chunky'] as const).map((l, i) => <Chip key={l} on={cat.size === i + 1} onClick={() => set({ size: (i + 1) as 1 | 2 | 3 })}>{l}</Chip>)}
            <Chip onClick={feedCat}>Feed</Chip></div>
        </article>
      </div>
    </section>
  );
}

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
  const addPhotos = async (files: FileList | null) => {
    try {
      const added = await Promise.all([...(files ?? [])].slice(0, 2).map(shrink));
      if (added.length) patch({ photos: [...added, ...state.value.photos].slice(0, 2) });
    } catch (e) { console.warn('Could not read that picture', e); }
  };
  return (
    <section>
      <h1>Your widgets</h1><p>Click one to put it on your desktop, click again to take it off. Drag them anywhere.</p>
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
          <input value={s.city} maxLength={60} placeholder="Your city, for the clock" aria-label="City" onChange={(e) => patch({ city: e.currentTarget.value.trim() })} />
          <label class="file">Choose up to 2 photos<input type="file" accept="image/*" multiple onChange={(e) => { void addPhotos(e.currentTarget.files); e.currentTarget.value = ''; }} /></label>
          <div class="row"><small>Water goal</small>{[6, 8, 10].map((n) => <Chip key={n} on={s.water.goal === n} onClick={() => patch({ water: { ...s.water, goal: n } })}>{n}</Chip>)}</div></article>
      </div>
    </section>
  );
}

function Looks() {
  const s = state.value;
  const custom = (p: Partial<State>) => patch({ ...p, look: null });
  return (
    <section>
      <h1>One click, new desktop</h1>
      <div class="look-grid">{LOOKS.map((l) => <LookCard key={l.id} look={l} />)}</div>
      <h2>Mix your own</h2>
      <div class="mix">
        <b>Material</b><div class="row">{MATERIALS.map((m) => <Chip key={m} on={s.material === m} onClick={() => custom({ material: m })}><i class="swatch" data-material={m} />{title(m)}</Chip>)}</div>
        <b>Weather</b><div class="row">{EFFECTS.map((e) => <Chip key={e} on={s.effect === e} onClick={() => custom({ effect: e })}>{title(e)}</Chip>)}</div>
        <b>Cursor</b><div class="row"><Chip on={!s.cursor} onClick={() => custom({ cursor: null })}>Yours</Chip>{CURSOR_COLORS.map((c) => (
          <button key={c} class={`cursor ${s.cursor === c ? 'on' : ''}`} aria-pressed={s.cursor === c} aria-label={`Heart cursor ${c}`} style={{ color: c }} onClick={() => custom({ cursor: c })}><Icon name="heart" size={22} /></button>))}</div>
        <b>Wallpaper</b><div class="row scenes">{SCENES.map((id) => <button key={id} class={s.scene === id ? 'on' : ''} aria-pressed={s.scene === id} title={SCENE_INFO[id].name} aria-label={SCENE_INFO[id].name} onClick={() => custom({ scene: id })}><Thumb scene={id} /></button>)}</div>
      </div>
    </section>
  );
}

const PARTS: [keyof State['parts'], string, string?][] = [
  ['wallpaper', 'Moving wallpaper', 'Switch this off first if your PC feels slow'], ['widgets', 'Widgets'], ['dock', 'Nook’s dock', 'An extra bar with your apps. Your own taskbar stays'],
  ['replaceTaskbar', 'Hide the Windows taskbar', 'It comes back when you switch this off or quit Nook'], ['notch', 'Notch at the top of the screen'], ['cat', 'Cat on my desktop'],
  ['search', 'Search with Alt + Space'], ['clipboard', 'Clipboard history', 'Kept in memory only, and gone when Nook closes'],
  ['messages', 'Messages in the notch', 'Shows Windows notifications. Windows may ask you to allow it'],
  ['lyrics', 'Live lyrics', 'Sends the song name and artist to lrclib.net'], ['autostart', 'Start Nook with Windows'],
];

function Settings() {
  const { parts, dockSize } = state.value;
  return (
    <section class="narrow">
      <h1>Settings</h1><p>Use all of it, or only the cat.</p>
      <article class="card">{PARTS.filter(([k]) => k !== 'replaceTaskbar' || parts.dock).map(([k, label, hint]) => <Toggle key={k} label={label} hint={hint} on={parts[k]} onChange={(on) => patch({ parts: { ...parts, [k]: on } })} />)}
        <div class="toggle"><span>Dock size</span><div class="row">{(['small', 'medium', 'large'] as const).map((d) => <Chip key={d} on={dockSize === d} onClick={() => patch({ dockSize: d })}>{title(d)}</Chip>)}</div></div></article>
      <button class="chip quit" onClick={() => { void backend().quit(); }}><Icon name="power" size={15} /> Quit Nook and restore my desktop</button>
    </section>
  );
}

const VIEWS = { home: Home, space: Space, focus: Focus, cat: CatTab, widgets: Widgets, looks: Looks, tools: Tools, boost: Boost, settings: Settings };

function Welcome() {
  const done = () => { patch({ onboarded: true }); };
  return <section><h1>Welcome. Pick a look.</h1><p>Your wallpaper, widgets, cursor and cat change together. You can switch any time, and nothing about your PC is changed for good.</p>
    <div class="look-grid">{LOOKS.map((l) => <LookCard key={l.id} look={l} onPick={done} />)}</div><button class="primary fit" onClick={done}>Keep this one</button></section>;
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
      <main ref={scroller}>{!state.value.onboarded ? <Welcome /> : <View />}</main>
      {state.value.onboarded && <nav class="tabs">{(Object.keys(TABS) as MainTab[]).map((t) => <button key={t} class={tab.value === t ? 'on' : ''} aria-current={tab.value === t ? 'page' : undefined} onClick={() => { tab.value = t; }}>{TABS[t]}</button>)}</nav>}
    </div>
  );
}
