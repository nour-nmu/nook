import { useState } from 'preact/hooks';
import { backend } from '../core/backend';
import { now, patch, state, update } from '../core/store';
import type { Update } from '../core/types';
import { Chip } from './bits';

const DAY = 86_400_000;
const install = () => { void backend().updateInstall(); };
const busy = (u: Update): boolean => u.stage === 'downloading' || u.stage === 'installing';
const doing = (u: Update): string => (u.stage === 'installing' ? 'Installing. Nook comes back by itself.' : `Downloading, ${Math.round(u.progress * 100)}%`);

/** The points of the release notes, without their formatting. */
export const points = (notes: string): string[] =>
  notes.split('\n').filter((l) => /^\s*[-*]\s/.test(l)).map((l) => l.replace(/^\s*[-*]\s+/, '').replace(/[*_`]/g, '').trim()).slice(0, 8);

function Progress({ u }: { u: Update }) {
  return <div class="meter"><span role="status">{doing(u)}</span><i><i style={{ width: `${u.stage === 'installing' ? 100 : u.progress * 100}%` }} /></i></div>;
}

/** In the corner of the screen, until it is answered. */
export function UpdatePopup() {
  const u = update.value, { later } = state.value;
  if (!u?.version || u.stage === 'checking') return null;
  if (!busy(u) && !u.error && later?.version === u.version && later.until > now.value) return null;
  const putOff = () => { patch({ later: { version: u.version!, until: Date.now() + DAY } }); if (u.error) update.value = { ...u, error: null }; };
  return (
    <div data-hit class="update glass" role="dialog" aria-label="New version">
      <b>{busy(u) ? `Updating to Nook ${u.version}` : `Nook ${u.version} is here`}</b>
      {busy(u) ? <Progress u={u} /> : (
        <>
          {u.error ? <p class="error">{u.error}</p> : <ul class="news">{points(u.notes).map((p) => <li key={p}>{p}</li>)}</ul>}
          <div class="row"><Chip onClick={putOff}>Later</Chip><button class="primary" onClick={install}>{u.error ? 'Try again' : 'Update'}</button></div>
        </>
      )}
    </div>
  );
}

/** In the app, for as long as there is something newer. */
export function UpdateBanner() {
  const u = update.value;
  if (!u?.version || u.stage === 'checking') return null;
  return <div class="banner">{busy(u) ? <Progress u={u} /> : <><span><b>Nook {u.version} is here</b><small>You have {u.current}. It takes a moment and keeps everything as it is.</small></span><button class="primary" onClick={install}>Update</button></>}</div>;
}

/** In Settings. */
export function UpdateRow() {
  const u = update.value;
  const [asked, setAsked] = useState(false);
  if (!u) return null;
  const text = u.error ?? (u.stage === 'checking' ? 'Looking…' : u.version ? `Version ${u.version} is ready` : asked ? 'This is the newest version' : null);
  return <div class="toggle"><span>You have Nook {u.current}{text && <small role="status">{text}</small>}</span>
    {u.version ? <Chip onClick={install}>Update</Chip> : <Chip onClick={() => { void backend().updateCheck().then(() => setAsked(true)); }}>Check now</Chip>}</div>;
}
