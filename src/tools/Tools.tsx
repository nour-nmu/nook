import { useSignal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { backend } from '../core/backend';
import { doc } from '../core/docs';
import { clips, downloads, state } from '../core/store';
import { AddField, Chip } from '../ui/bits';
import { Icon } from '../ui/Icon';

export interface Reminder { id: string; text: string; at: number }
interface Read { id: string; url: string; done: boolean }
export const isLink = (s: string): boolean => { try { return ['http:', 'https:'].includes(new URL(s).protocol); } catch { return false; } };

function Downloader() {
  const [url, setUrl] = useState('');
  const [kind, setKind] = useState<'video' | 'sound' | 'premiere'>('video');
  const ready = useSignal<boolean | null>(null);
  const error = useSignal('');
  useEffect(() => { backend().downloadReady().then((r) => { ready.value = r; }, () => { ready.value = false; }); }, []);
  const go = async (e: Event) => {
    e.preventDefault();
    if (!isLink(url.trim())) { error.value = 'Paste a full link, starting with https://'; return; }
    try { await backend().downloadStart(url.trim(), kind === 'sound', kind === 'premiere'); setUrl(''); error.value = ''; } catch (err) { error.value = String(err); }
  };
  return (
    <article class="card"><h2>Save a video</h2>
      {ready.value === false
        ? <p>This uses yt-dlp, a free tool that is not on your PC yet. Open Terminal, run <code>winget install yt-dlp</code>, then restart Nook.</p>
        : <form class="add row" onSubmit={(e) => { void go(e); }}><input value={url} placeholder="Paste a link" aria-label="Video link" onInput={(e) => setUrl(e.currentTarget.value)} /><button class="primary">Save</button></form>}
      <div class="row"><Chip on={kind === 'video'} onClick={() => setKind('video')}>Video</Chip><Chip on={kind === 'sound'} onClick={() => setKind('sound')}>Sound only</Chip><Chip on={kind === 'premiere'} onClick={() => setKind('premiere')}>For Premiere</Chip></div>
      {error.value && <p role="alert">{error.value}</p>}
      <ul class="plain-list">{downloads.value.map((d) => (
        <li key={d.id}><span>{d.title}<small>{d.status === 'working' ? `${Math.round(d.percent)}%` : d.status === 'done' ? 'Saved to Downloads' : d.error ?? 'It did not work'}</small></span>
          {d.path && <button class="chip" onClick={() => { void backend().revealPath(d.path as string); }}>Show</button>}</li>))}</ul>
      <small>Only save things you are allowed to keep.</small></article>
  );
}

export function ClipList({ limit = 24 }: { limit?: number }) {
  const [used, setUsed] = useState<number | null>(null);
  if (!state.value.parts.clipboard) return <p class="empty">Clipboard history is off in Settings.</p>;
  if (!clips.value.length) return <p class="empty">Copy something and it shows up here.</p>;
  return <ul class="clips">{clips.value.slice(0, limit).map((c) => (
    <li key={c.id}><button title="Copy it again" onClick={() => { void backend().clipUse(c.id).then(() => setUsed(c.id)); }}>{c.thumb ? <img src={c.thumb} alt="Copied picture" /> : <span>{c.text}</span>}{used === c.id && <small>Copied</small>}</button></li>))}</ul>;
}

function Reminders() {
  const { value, save } = doc<Reminder[]>('reminders', []);
  const [minutes, setMinutes] = useState(30);
  return (
    <article class="card"><h2>Reminders</h2>
      <div class="row"><small>In</small>{[5, 15, 30, 60, 180].map((m) => <Chip key={m} on={minutes === m} onClick={() => setMinutes(m)}>{m < 60 ? `${m} min` : `${m / 60} h`}</Chip>)}</div>
      <AddField placeholder="Remind me to" onAdd={(text) => save([...value.value, { id: crypto.randomUUID(), text, at: Date.now() + minutes * 60_000 }].sort((a, b) => a.at - b.at))} />
      <ul class="plain-list">{value.value.map((r) => <li key={r.id}><span>{r.text}<small>{new Date(r.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</small></span><button class="ghost tiny" aria-label={`Delete ${r.text}`} onClick={() => save(value.value.filter((o) => o !== r))}><Icon name="close" size={12} /></button></li>)}</ul></article>
  );
}

function ReadingList() {
  const { value, save } = doc<Read[]>('reading', []);
  const [error, setError] = useState('');
  return (
    <article class="card"><h2>Reading list</h2>
      <AddField placeholder="Paste a link to read later" onAdd={(url) => { if (isLink(url)) { setError(''); save([{ id: crypto.randomUUID(), url, done: false }, ...value.value]); } else setError('That is not a link'); }} />
      {error && <p role="alert">{error}</p>}
      <ul class="plain-list">{value.value.map((r) => <li key={r.id} class={r.done ? 'done' : ''}><button class="link" onClick={() => { void backend().openPath(r.url); save(value.value.map((o) => (o === r ? { ...o, done: true } : o))); }}>{new URL(r.url).hostname}<small>{r.url}</small></button><button class="ghost tiny" aria-label="Delete link" onClick={() => save(value.value.filter((o) => o !== r))}><Icon name="close" size={12} /></button></li>)}</ul></article>
  );
}

export function Tools() {
  return (
    <section><h1>Tools</h1><p>The daily things, made easy. Press Alt + Space anywhere to find a file or an app.</p>
      <div class="cards pair"><Downloader /><article class="card"><header class="row"><h2>The last 24 things you copied</h2>{clips.value.length > 0 && <button class="chip push" onClick={() => { void backend().clipsClear(); }}>Clear</button>}</header><ClipList /></article><Reminders /><ReadingList />
        <article class="card"><h2>Record your screen</h2><p>Uses the recorder built into Windows. Press again to stop. Videos land in Videos, Captures.</p><button class="primary fit" onClick={() => { void backend().recordToggle(); }}>Start or stop</button></article></div></section>
  );
}
