import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import type { Board } from '../core/board';
import { doc } from '../core/docs';
import { state } from '../core/store';
import { dayKey, weekOf } from '../core/time';
import { SCENES, type SceneId, type SceneKey } from '../core/types';
import { ask } from '../ui/Ask';
import { AddField, Chip } from '../ui/bits';
import { Dots } from '../ui/Dots';
import { Icon } from '../ui/Icon';
import { Thumb } from '../ui/Thumb';
import { BoardView } from './BoardView';

interface Page { id: string; title: string; text: string; cover: SceneKey; stage: string; edited: number }
interface Plan { id: string; day: string; text: string; cover: SceneKey }
const STAGES = ['Idea', 'Making', 'Ready', 'Done'];
const view = signal<'write' | 'draw' | 'week'>('write');
const anyScene = (): SceneId => SCENES[Math.floor(Math.random() * SCENES.length)];

function Write() {
  const { value, save } = doc<Page[]>('notes', []);
  const pages = value.value;
  const [open, setOpen] = useState<string | null>(null);
  const [covers, setCovers] = useState(false);
  const page = pages.find((p) => p.id === open) ?? pages[0];
  const set = (p: Partial<Page>) => save(pages.map((o) => (o.id === page.id ? { ...o, ...p, edited: Date.now() } : o)));
  const add = () => { const p: Page = { id: crypto.randomUUID(), title: '', text: '', cover: state.value.scene, stage: STAGES[0], edited: Date.now() }; save([p, ...pages]); setOpen(p.id); };
  return (
    <>
      <aside class="card"><Switcher />
        <div class="list">{pages.map((p) => <button key={p.id} class={p.id === page?.id ? 'on' : ''} onClick={() => { setOpen(p.id); setCovers(false); }}><Thumb scene={p.cover} /><span><b>{p.title || 'Untitled'}</b><small>{p.text.slice(0, 40) || p.stage}</small></span></button>)}</div>
        <button class="chip wide" onClick={add}>New page</button></aside>
      {page ? (
        <article class="card page" key={page.id}>
          <button class="cover" aria-label="Change the page picture" onClick={() => setCovers(!covers)}><Thumb scene={page.cover} /></button>
          {covers && <div class="covers">{SCENES.map((s) => <button key={s} aria-label={s} onClick={() => { set({ cover: s }); setCovers(false); }}><Thumb scene={s} /></button>)}</div>}
          <input class="title" value={page.title} placeholder="Untitled" maxLength={80} aria-label="Page title" onInput={(e) => set({ title: e.currentTarget.value })} />
          <div class="row">{STAGES.map((s) => <Chip key={s} on={page.stage === s} onClick={() => set({ stage: s })}>{s}</Chip>)}
            <button class="ghost push" aria-label="Delete page" onClick={() => { void ask(`Delete “${page.title || 'Untitled'}”?`, 'Delete').then((ok) => { if (ok) save(value.value.filter((p) => p.id !== page.id)); }); }}><Icon name="trash" size={16} /></button></div>
          <textarea value={page.text} placeholder="Write something" aria-label="Page text" onInput={(e) => set({ text: e.currentTarget.value })} />
        </article>
      ) : <article class="card blank"><b>This is your space</b><p>Notes, plans and half-finished ideas live here, only on this PC.</p><button class="primary" onClick={add}>New page</button></article>}
    </>
  );
}

const newBoard = (name: string): Board => ({ id: crypto.randomUUID(), name, paper: 'glass', items: [] });
function Draw() {
  const { value, save } = doc<Board[]>('board', []);
  const [open, setOpen] = useState<string | null>(null);
  const [fallback] = useState(() => newBoard('First idea'));
  const boards = value.value.length ? value.value : [fallback];
  const board = boards.find((b) => b.id === open) ?? boards[0];
  return (
    <>
      <aside class="card"><Switcher />
        <div class="list">{boards.map((b) => <button key={b.id} class={b.id === board.id ? 'on' : ''} onClick={() => setOpen(b.id)}><i class="paper" data-paper={b.paper} /><span><b>{b.name}</b><small>{b.items.length ? `${b.items.length} thing${b.items.length > 1 ? 's' : ''}` : 'Empty'}</small></span></button>)}</div>
        <button class="chip wide" onClick={() => { const b = newBoard(`Board ${boards.length + 1}`); save([b, ...boards]); setOpen(b.id); }}>New board</button></aside>
      <BoardView key={board.id} board={board} onChange={(b) => save(boards.map((o) => (o.id === b.id ? b : o)))}
        onDelete={boards.length > 1 ? () => { void ask(`Delete “${board.name}”?`, 'Delete').then((ok) => { if (ok) save(value.value.filter((b) => b.id !== board.id)); }); } : undefined} />
    </>
  );
}

function Week() {
  const { value, save } = doc<Plan[]>('plans', []);
  const [shift, setShift] = useState(0);
  const base = new Date();
  const days = weekOf(new Date(base.getFullYear(), base.getMonth(), base.getDate() + shift * 7));
  return (
    <>
      <aside class="card"><Switcher /><p>Every plan gets a picture. Click the picture to change it.</p></aside>
      <article class="card week">
        <header><h2>{shift === 0 ? 'This week' : days[0].toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}</h2>
          <button class="ghost" aria-label="Week before" onClick={() => setShift(shift - 1)}><Icon name="left" size={16} /></button><button class="ghost" aria-label="Week after" onClick={() => setShift(shift + 1)}><Icon name="right" size={16} /></button></header>
        <div class="days">{days.map((d) => {
          const key = dayKey(d);
          return (
            <div key={key} class={key === dayKey() ? 'today' : ''}>
              <header><Dots text={String(d.getDate()).padStart(2, '0')} height={20} /><small>{d.toLocaleDateString(undefined, { weekday: 'short' })}</small></header>
              {value.value.filter((p) => p.day === key).map((p) => (
                <figure key={p.id}><button aria-label="New picture" onClick={() => save(value.value.map((o) => (o === p ? { ...o, cover: anyScene() } : o)))}><Thumb scene={p.cover} /></button>
                  <figcaption>{p.text}<button class="ghost tiny" aria-label={`Delete ${p.text}`} onClick={() => save(value.value.filter((o) => o !== p))}><Icon name="close" size={11} /></button></figcaption></figure>))}
              <AddField placeholder="Plan" onAdd={(text) => save([...value.value, { id: crypto.randomUUID(), day: key, text, cover: anyScene() }])} />
            </div>);
        })}</div>
      </article>
    </>
  );
}

const VIEWS = { write: Write, draw: Draw, week: Week };
function Switcher() {
  return <div class="row">{(['write', 'draw', 'week'] as const).map((v) => <Chip key={v} on={view.value === v} onClick={() => { view.value = v; }}>{v[0].toUpperCase() + v.slice(1)}</Chip>)}</div>;
}
export function Space() {
  const View = VIEWS[view.value];
  return <section class="space"><View /></section>;
}
