import { useEffect, useRef, useState } from 'preact/hooks';
import { BREED_NAMES } from '../cat/sprites';
import { backend } from '../core/backend';
import { monthGrid, yearProgress, zoneOffset } from '../core/calendar';
import { timeText } from '../core/clock';
import * as focus from '../core/focus';
import { frames } from '../core/frames';
import { apps, covered, minute, now, patch, state } from '../core/store';
import { clockText, dayKey } from '../core/time';
import type { Stats } from '../core/types';
import { degrees, useWeather, weatherWord } from '../core/weather';
import { CatSprite, feedCat } from '../ui/bits';
import { Dots } from '../ui/Dots';
import { Icon } from '../ui/Icon';

export function Analog() {
  const d = new Date(now.value);
  const s = d.getSeconds(), m = d.getMinutes() + s / 60, h = d.getHours() + m / 60;
  const hand = (deg: number, y: number, width: number, color: string) => <line x1="50" y1="56" x2="50" y2={y} stroke={color} stroke-width={width} stroke-linecap="round" transform={`rotate(${deg} 50 50)`} />;
  return (
    <svg viewBox="0 0 100 100" width="132" height="132" role="img" aria-label={timeText(d)}>
      <circle cx="50" cy="50" r="48" fill="rgb(255 255 255 / .07)" />
      {Array.from({ length: 12 }, (_, i) => <line key={i} x1="50" y1="6" x2="50" y2={i % 3 ? 9 : 13} stroke="#fff" stroke-opacity={i % 3 ? 0.4 : 0.9} stroke-width="2" stroke-linecap="round" transform={`rotate(${i * 30} 50 50)`} />)}
      {hand(h * 30, 27, 4.5, '#fff')}{hand(m * 6, 15, 3, '#fff')}{hand(s * 6, 12, 1.2, 'var(--accent)')}
      <circle cx="50" cy="50" r="3.2" fill="var(--accent)" />
    </svg>
  );
}

export function Calendar() {
  void minute.value;
  const [shift, setShift] = useState(0);
  const today = new Date(), month = new Date(today.getFullYear(), today.getMonth() + shift, 1);
  const grid = monthGrid(month);
  return (
    <>
      <header><button class="ghost tiny" aria-label="Month before" onClick={() => setShift(shift - 1)}><Icon name="left" size={14} /></button>
        <button class="bare" title="Back to today" onClick={() => setShift(0)}><b>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b></button>
        <button class="ghost tiny" aria-label="Month after" onClick={() => setShift(shift + 1)}><Icon name="right" size={14} /></button></header>
      <div class="month">{grid.slice(0, 7).map((d) => <small key={d.getDay()}>{d.toLocaleDateString(undefined, { weekday: 'narrow' })}</small>)}
        {grid.map((d) => <span key={d.getTime()} class={`${d.getMonth() === month.getMonth() ? '' : 'other'} ${dayKey(d) === dayKey(today) ? 'now' : ''}`}>{d.getDate()}</span>)}</div>
    </>
  );
}

export function Forecast() {
  const w = useWeather();
  if (!w) return <small>{state.value.city ? 'Looking outside…' : 'Type your city in Nook, under Widgets.'}</small>;
  return (
    <>
      <header><Dots text={degrees(w.tempC)} height={38} /><span><b>{weatherWord(w.code)}</b><small>{w.place}</small></span></header>
      <div class="days5">{w.days.map((d) => <span key={d.date}><small>{new Date(`${d.date}T12:00`).toLocaleDateString(undefined, { weekday: 'short' })}</small><b>{degrees(d.maxC)}</b><small>{degrees(d.minC)}</small><small>{weatherWord(d.code)}</small></span>)}</div>
    </>
  );
}

export function FocusTimer() {
  const f = state.value.focus, left = focus.remaining(f, now.value), run = focus.isRunning(f);
  const part = left / (f.minutes * 60_000);
  return (
    <>
      <svg viewBox="0 0 100 100" width="118" height="118"><circle cx="50" cy="50" r="45" fill="none" stroke="rgb(255 255 255 / .13)" stroke-width="5" />
        <circle cx="50" cy="50" r="45" fill="none" stroke="var(--accent)" stroke-width="5" stroke-linecap="round" pathLength={1} stroke-dasharray={`${part} 1`} transform="rotate(-90 50 50)" /></svg>
      <b class="left">{clockText(left)}</b>
      <div class="row"><button class="ghost" aria-label={run ? 'Pause' : 'Start'} onClick={() => patch({ focus: focus.toggle(f, Date.now()) })}><Icon name={run ? 'pause' : 'play'} size={16} /></button>
        <button class="ghost" aria-label="Reset" onClick={() => patch({ focus: focus.reset(f) })}><Icon name="reset" size={16} /></button></div>
    </>
  );
}

export function Note() {
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => {
    if (draft === null) return;
    const timer = setTimeout(() => patch({ note: draft }), 400);
    return () => clearTimeout(timer);
  }, [draft]);
  return <textarea value={draft ?? state.value.note} maxLength={600} placeholder="Write anything" aria-label="Sticky note" onInput={(e) => setDraft(e.currentTarget.value)} onBlur={() => { if (draft !== null) { patch({ note: draft }); setDraft(null); } }} />;
}

interface Battery extends EventTarget { level: number; charging: boolean }
function useBattery(): { level: number; charging: boolean } | null {
  const [b, setB] = useState<{ level: number; charging: boolean } | null>(null);
  useEffect(() => {
    let battery: Battery | undefined;
    const read = () => { if (battery) setB({ level: battery.level, charging: battery.charging }); };
    (navigator as { getBattery?: () => Promise<Battery> }).getBattery?.().then((found) => {
      battery = found;
      read();
      battery.addEventListener('levelchange', read);
      battery.addEventListener('chargingchange', read);
    }, console.warn);
    return () => { battery?.removeEventListener('levelchange', read); battery?.removeEventListener('chargingchange', read); };
  }, []);
  return b;
}

export function System() {
  const [s, setS] = useState<Stats | null>(null);
  const battery = useBattery(), rest = covered.value;
  useEffect(() => {
    if (rest) return;
    const load = () => { backend().statsGet().then(setS, console.warn); };
    load();
    const timer = setInterval(load, 2000);
    return () => clearInterval(timer);
  }, [rest]);
  const rows: [string, number][] = [['Processor', s?.cpu ?? 0], ['Memory', s?.memory ?? 0]];
  if (battery) rows.push([battery.charging ? 'Charging' : 'Battery', battery.level]);
  const hours = Math.floor((s?.uptimeMs ?? 0) / 3.6e6);
  return <>{rows.map(([name, part]) => <div key={name} class="meter"><span>{name}</span><b>{Math.round(part * 100)}%</b><i><i style={{ width: `${part * 100}%` }} /></i></div>)}<small>On for {hours ? `${hours} h` : 'less than an hour'}</small></>;
}

export const placeOf = (zone: string): string => zone.split('/').pop()!.replaceAll('_', ' ');
export function World() {
  void minute.value;
  const d = new Date(), { zones } = state.value;
  if (!zones.length) return <small>Pick cities in Nook, under Widgets.</small>;
  return <>{zones.map((z) => <div key={z}><span><b>{placeOf(z)}</b><small>{zoneOffset(z, d)}</small></span><Dots text={timeText(d, z)} height={22} /></div>)}</>;
}

export function Year() {
  void minute.value;
  const { day, days } = yearProgress(new Date());
  return <><header><b>{new Date().getFullYear()}</b><small>{days - day} days left</small></header>
    <div class="year" aria-hidden="true">{Array.from({ length: days }, (_, i) => <i key={i} class={i < day - 1 ? 'past' : i === day - 1 ? 'now' : ''} />)}</div><small>{Math.floor((day / days) * 100)}% of the year is done</small></>;
}

export function Launcher() {
  const { pinned } = state.value, list = apps.value.filter((a) => pinned.includes(a.path)).slice(0, 8);
  if (!list.length) return <small>Choose apps in Nook, under Widgets.</small>;
  return <>{list.map((a) => <button key={a.path} title={a.name} aria-label={`Open ${a.name}`} onClick={() => { void backend().appActivate(a.path); }}>{a.icon ? <img src={a.icon} alt="" draggable={false} /> : <span class="letter">{a.name[0]}</span>}</button>)}</>;
}

/** Written for Nook, so there is nobody to credit. */
const QUOTES = [
  'Small steps still move you.', 'Do the next kind thing.', 'Slow is allowed.', 'You have started before. You can start again.', 'Rest is part of the work.',
  'One thing, then the next.', 'Nobody sees the first draft.', 'The hard part is opening the file.', 'Drink some water. Then decide.', 'Today only has to be today.',
  'Done is a lovely word.', 'Leave room for a nap.', 'Curious beats perfect.', 'You can change your mind.', 'Quiet progress counts.', 'Make it work, then make it pretty.',
];
export function Quote() {
  void minute.value;
  const [skip, setSkip] = useState(0);
  const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60_000) / 86_400_000);
  return <button class="bare" title="Another one" onClick={() => setSkip(skip + 1)}>{QUOTES[(day + skip) % QUOTES.length]}</button>;
}

const BREATH: [string, number, number][] = [['Breathe in', 4, 1], ['Hold', 4, 1], ['Breathe out', 6, 0.55]];
export function Breathe() {
  const [on, setOn] = useState(false);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setStep((step + 1) % BREATH.length), BREATH[step][1] * 1000);
    return () => clearTimeout(timer);
  }, [on, step]);
  const [word, seconds, size] = BREATH[step];
  return <button class="bare" aria-label={on ? 'Stop' : 'Breathe'} onClick={() => { setStep(0); setOn(!on); }}><i style={{ scale: on ? size : 0.55, transitionDuration: `${on ? seconds : 1}s` }} /><b>{on ? word : 'Breathe'}</b></button>;
}

const HOUR = 3_600_000;
export function Buddy() {
  void minute.value;
  const { cat } = state.value, full = Date.now() - cat.fedAt < 4 * HOUR;
  const heart = useRef<HTMLElement>(null);
  const feed = () => {
    feedCat();
    let life = 0;
    const stop = frames((dt) => {
      life += dt / 900;
      heart.current?.style.setProperty('opacity', String(Math.max(0, 1 - life)));
      heart.current?.style.setProperty('transform', `translateY(${-26 * life}px)`);
      if (life >= 1) stop();
    });
  };
  return <><CatSprite breed={cat.breed} scale={4} pose={full ? 'sleep' : 'sit'} /><i class="love" ref={heart}><Icon name="heart" size={16} /></i><b>{cat.name}</b><small>{full ? 'Full and happy' : `${BREED_NAMES[cat.breed]}, a bit hungry`}</small><button class="chip" onClick={feed}>Feed</button></>;
}
