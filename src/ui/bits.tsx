import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { backend } from '../core/backend';
import { position } from '../core/music';
import { media, patch, state } from '../core/store';
import type { BreedId, CatMode, Task } from '../core/types';
import { CAT_H, CAT_W, drawCat, type CatPose } from '../cat/sprites';
import { Icon } from './Icon';

export function Chip({ on = false, onClick, children, title }: { on?: boolean; onClick: () => void; children: ComponentChildren; title?: string }) {
  return <button class={`chip ${on ? 'on' : ''}`} aria-pressed={on} title={title} onClick={onClick}>{children}</button>;
}

export function Toggle({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label class="toggle">
      <span>{label}{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.currentTarget.checked)} />
    </label>
  );
}

export function Slider({ label, value, min = 0, max, unit = '', onInput }: { label: string; value: number; min?: number; max: number; unit?: string; onInput: (v: number) => void }) {
  return <div class="slide"><input type="range" min={min} max={max} value={value} aria-label={label} style={{ '--v': `${((value - min) / (max - min)) * 100}%` }} onInput={(e) => onInput(Number(e.currentTarget.value))} /><small>{value}{unit}</small></div>;
}

export function FilePick({ accept, multiple, onFiles, children, class: name = 'file' }: { accept: string; multiple?: boolean; onFiles: (files: File[]) => void; children: ComponentChildren; class?: string }) {
  return (
    <label class={`filepick ${name}`}>{children}
      <input type="file" accept={accept} multiple={multiple} onChange={(e) => { const files = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; if (files.length) onFiles(files); }} />
    </label>
  );
}

export function Controls() {
  const act = (a: 'prev' | 'toggle' | 'next') => () => { void backend().mediaControl(a); };
  return (
    <div class="controls">
      <button class="ghost" aria-label="Previous" onClick={act('prev')}><Icon name="prev" /></button>
      <button class="ghost" aria-label={media.value?.playing ? 'Pause' : 'Play'} onClick={act('toggle')}><Icon name={media.value?.playing ? 'pause' : 'play'} size={20} /></button>
      <button class="ghost" aria-label="Next" onClick={act('next')}><Icon name="next" /></button>
    </div>
  );
}

export function Progress() {
  const total = media.value?.durationMs ?? 0;
  const seek = (e: MouseEvent & { currentTarget: HTMLElement }) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (total) void backend().mediaControl('seek', Math.round(((e.clientX - box.left) / box.width) * total));
  };
  return <div class="progress" onClick={seek}><i style={{ width: `${total ? Math.min(100, (position.value / total) * 100) : 0}%` }} /></div>;
}

const setTasks = (tasks: Task[]) => patch({ tasks });
export function TaskList({ limit = 50 }: { limit?: number }) {
  const { tasks } = state.value;
  return (
    <ul class="tasks">
      {tasks.slice(0, limit).map((t) => (
        <li key={t.id} class={t.done ? 'done' : ''}>
          <label>
            <input type="checkbox" checked={t.done} onChange={() => setTasks(tasks.map((o) => (o.id === t.id ? { ...o, done: !o.done } : o)))} />
            <span>{t.text}</span>
          </label>
          <button class="ghost tiny" aria-label={`Delete ${t.text}`} onClick={() => setTasks(tasks.filter((o) => o.id !== t.id))}><Icon name="close" size={12} /></button>
        </li>
      ))}
    </ul>
  );
}

export function AddField({ placeholder, onAdd }: { placeholder: string; onAdd: (text: string) => void }) {
  const [text, setText] = useState('');
  return (
    <form class="add" onSubmit={(e) => { e.preventDefault(); if (text.trim()) onAdd(text.trim()); setText(''); }}>
      <input value={text} maxLength={120} placeholder={placeholder} aria-label={placeholder} onInput={(e) => setText(e.currentTarget.value)} />
    </form>
  );
}
export const addTask = (text: string) => setTasks([...state.value.tasks, { id: crypto.randomUUID(), text, done: false }]);

export function CatSprite({ breed, scale, pose = 'sit' }: { breed: BreedId; scale: number; pose?: CatPose }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const draw = () => {
      ctx.clearRect(0, 0, CAT_W * scale, CAT_H * scale);
      drawCat(ctx, breed, pose, performance.now(), 1, scale);
    };
    draw();
    const timer = setInterval(draw, 120);
    return () => clearInterval(timer);
  }, [breed, scale, pose]);
  return <canvas ref={ref} class="cat-sprite" width={CAT_W * scale} height={CAT_H * scale} />;
}

export const CAT_MODES: Record<CatMode, string> = { roam: 'Lives on my desktop', follow: 'Follows my mouse', nap: 'Naps in the corner' };
export const feedCat = () => patch({ cat: { ...state.value.cat, fedAt: Date.now() } });
