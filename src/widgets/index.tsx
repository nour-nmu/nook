import type { FunctionComponent } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { backend } from '../core/backend';
import { lyric } from '../core/music';
import { media, minute, patch, state } from '../core/store';
import { dayKey, daysUntil, moon, weekOf } from '../core/time';
import type { Weather, WidgetId } from '../core/types';
import { addTask, AddField, Controls, Progress, TaskList } from '../ui/bits';
import { Dots } from '../ui/Dots';

const WEATHER: [number, string][] = [[0, 'Clear'], [3, 'Cloudy'], [48, 'Foggy'], [67, 'Rainy'], [77, 'Snowy'], [82, 'Showers'], [86, 'Snowy'], [99, 'Stormy']];
export const weatherWord = (code: number): string => WEATHER.find(([max]) => code <= max)?.[1] ?? '';

export function useClock() {
  void minute.value;
  const d = new Date();
  return { time: `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, date: d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) };
}

function Clock() {
  const { time, date } = useClock();
  const [weather, setWeather] = useState<Weather | null>(null);
  const { city } = state.value;
  const halfHour = Math.floor(minute.value / 30);
  useEffect(() => {
    if (!city) { setWeather(null); return; }
    let stale = false;
    backend().weatherGet(city).then((w) => { if (!stale) setWeather(w); }, console.warn);
    return () => { stale = true; };
  }, [city, halfHour]);
  return <><Dots text={time} height={42} /><p>{date}</p>{weather && <small>{Math.round(weather.tempC)}° {weatherWord(weather.code)}, {weather.place}</small>}</>;
}

function Music() {
  const m = media.value;
  if (!m) return <><b>Nothing playing</b><small>Play a song in any app and it shows up here.</small></>;
  return (
    <>
      <header>{m.art && <img src={m.art} alt="" />}<div><b>{m.title}</b><small>{m.artist}</small></div></header>
      {lyric.value && <p class="lyric">{lyric.value.now}</p>}
      <Progress /><Controls />
    </>
  );
}

function Today() {
  return <><b>Today</b><TaskList limit={6} /><AddField placeholder="Add something" onAdd={addTask} /></>;
}

const HEART = 'M50 88S8 62 8 33A22 22 0 0 1 50 22 22 22 0 0 1 92 33C92 62 50 88 50 88Z';
function Water() {
  void minute.value;
  const { water } = state.value;
  const today = dayKey();
  const cups = water.day === today ? water.cups : 0;
  const level = 90 - Math.min(1, cups / water.goal) * 80;
  const set = (n: number) => patch({ water: { ...water, day: today, cups: Math.max(0, n) } });
  return (
    <>
      <button class="bare" aria-label="Drink a cup" title="Click to add a cup, right-click to take one back"
        onClick={() => set(cups >= water.goal ? 0 : cups + 1)} onContextMenu={(e) => { e.preventDefault(); set(cups - 1); }}>
        <svg viewBox="0 0 100 96" width="92" height="88">
          <defs>
            <clipPath id="heart"><path d={HEART} /></clipPath>
            <linearGradient id="juice" x2="0" y2="1"><stop stop-color="#ff8fb0" /><stop offset="1" stop-color="#e8416f" /></linearGradient>
          </defs>
          <path d={HEART} fill="rgb(255 255 255 / .1)" />
          <g clip-path="url(#heart)"><path class="wave" fill="url(#juice)" style={{ transform: `translateY(${level}px)` }} d="M-60 4Q-45-3-30 4T0 4 30 4 60 4 90 4 120 4 150 4V110H-60Z" /></g>
          <path d={HEART} fill="none" stroke="rgb(255 255 255 / .3)" stroke-width="2" /><path d="M20 34a13 13 0 0 1 11-12" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".6" />
        </svg>
      </button>
      <b>{cups} of {water.goal} cups</b><small>Water today</small>
    </>
  );
}

const HABIT_COLORS = ['#ff7da6', '#ffb35c', '#a98bff', '#5fd6c0', '#7fb6ff'];
function Habits() {
  void minute.value;
  const week = weekOf().map((d) => ({ key: dayKey(d), letter: d.toLocaleDateString(undefined, { weekday: 'narrow' }) }));
  const today = dayKey();
  const { habits } = state.value;
  const flip = (id: string, key: string) => patch({
    habits: habits.map((h) => (h.id === id ? { ...h, days: h.days.includes(key) ? h.days.filter((d) => d !== key) : [...h.days, key].slice(-400) } : h)),
  });
  return (
    <div class="habit-grid">
      <b>This week</b>{week.map((d) => <small key={d.key} class={d.key === today ? 'now' : ''}>{d.letter}</small>)}
      {habits.map((h, i) => [
        <span key={h.id}>{h.name}</span>,
        ...week.map((d) => (
          <button key={h.id + d.key} class="bare" disabled={d.key > today} aria-pressed={h.days.includes(d.key)} aria-label={`${h.name}, ${d.key}`} onClick={() => flip(h.id, d.key)}>
            <svg viewBox="0 0 100 96" width="15" height="14"><path d={HEART} fill={h.days.includes(d.key) ? HABIT_COLORS[i % HABIT_COLORS.length] : 'rgb(255 255 255 / .14)'} /></svg>
          </button>
        )),
      ])}
    </div>
  );
}

/** Lit part of the disc: the outer limb plus a terminator ellipse. */
function litPath(phase: number): string {
  const waxing = phase < 0.5;
  const rx = Math.abs(Math.cos(phase * 2 * Math.PI)) * 46;
  const crescent = phase < 0.25 || phase > 0.75;
  return `M50 4A46 46 0 0 ${waxing ? 1 : 0} 50 96A${rx} 46 0 0 ${waxing === crescent ? 0 : 1} 50 4Z`;
}
function Moon() {
  void minute.value;
  const m = moon();
  return (
    <>
      <svg viewBox="0 0 100 100" width="84" height="84">
        <defs>
          <radialGradient id="lune" cx=".4" cy=".35"><stop stop-color="#fdfcf5" /><stop offset="1" stop-color="#b9bcc6" /></radialGradient>
          <clipPath id="lit"><path d={litPath(m.phase)} /></clipPath>
        </defs>
        <circle cx="50" cy="50" r="46" fill="rgb(255 255 255 / .07)" />
        <g clip-path="url(#lit)"><circle cx="50" cy="50" r="46" fill="url(#lune)" />
          <g fill="#8d92a3" opacity=".35"><circle cx="36" cy="34" r="11" /><circle cx="58" cy="28" r="7" /><circle cx="64" cy="54" r="13" /><circle cx="38" cy="64" r="8" /><circle cx="54" cy="78" r="6" /></g></g>
      </svg>
      <b>{m.name}</b><small>{m.daysToFull ? `Full in ${m.daysToFull} days` : 'Look up tonight'}</small>
    </>
  );
}

function Countdown() {
  void minute.value;
  const { label, date } = state.value.countdown;
  const n = daysUntil(date);
  if (Number.isNaN(n)) return <small>Pick a date in Nook, under Widgets.</small>;
  return <><Dots text={String(Math.abs(n))} height={46} /><small>{Math.abs(n) === 1 ? 'day' : 'days'}{n < 0 ? ' ago' : ''}</small><b>{label}</b></>;
}

function Photos() {
  const { photos } = state.value;
  if (!photos.length) return <small class="empty">Add photos in Nook, under Widgets.</small>;
  return <>{photos.map((src, i) => <figure key={i}><img src={src} alt="" draggable={false} /></figure>)}</>;
}

export const WIDGET_INFO: Record<WidgetId, { name: string; hint: string; Body: FunctionComponent }> = {
  clock: { name: 'Clock', hint: 'Time, date and weather', Body: Clock },
  music: { name: 'Music', hint: 'The song, with its words', Body: Music },
  today: { name: 'Today', hint: 'Your list for the day', Body: Today },
  water: { name: 'Water', hint: 'A heart that fills up', Body: Water },
  habits: { name: 'Habits', hint: 'A heart for every day', Body: Habits },
  moon: { name: 'Moon', hint: 'How it looks tonight', Body: Moon },
  countdown: { name: 'Countdown', hint: 'Days until something nice', Body: Countdown },
  photos: { name: 'Photos', hint: 'Two of your pictures', Body: Photos },
};
