import { useEffect, useState } from 'preact/hooks';
import { backend } from '../core/backend';
import { bytes } from '../core/format';
import { patch, state } from '../core/store';
import type { Drive, Installed, Junk, Usage } from '../core/types';
import { ask } from '../ui/Ask';
import { Toggle } from '../ui/bits';
import { Icon } from '../ui/Icon';

function Clean() {
  const [junk, setJunk] = useState<Junk[] | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set(['bin']));
  const [note, setNote] = useState('');
  const scan = () => backend().junkScan().then(setJunk, () => setNote('Could not look through your files'));
  useEffect(() => { void scan(); }, []);
  const picked = (junk ?? []).filter((j) => !off.has(j.id) && j.bytes > 0);
  const clean = async () => {
    if (picked.some((j) => j.id === 'bin') && !(await ask('Empty the recycle bin too? Those files cannot be brought back.', 'Empty it'))) return;
    setNote('Cleaning');
    try { setNote(`${bytes(await backend().junkClean(picked.map((j) => j.id)))} freed`); } catch { setNote('Some files could not be removed'); }
    void scan();
  };
  return (
    <article class="card"><h2>Clean up</h2>
      {!junk ? <p>Looking for things to clear</p> : junk.map((j) => <label key={j.id} class="check"><input type="checkbox" checked={!off.has(j.id)} onChange={() => setOff((s) => { const n = new Set(s); if (!n.delete(j.id)) n.add(j.id); return n; })} /><span>{j.name}</span><small>{bytes(j.bytes)}</small></label>)}
      <button class="primary fit" disabled={!picked.length} onClick={() => { void clean(); }}>Free {bytes(picked.reduce((n, j) => n + j.bytes, 0))}</button>{note && <p role="status">{note}</p>}</article>
  );
}

function Disk() {
  const [drives, setDrives] = useState<Drive[]>([]);
  const [trail, setTrail] = useState<string[]>([]);
  const [list, setList] = useState<Usage[] | null>(null);
  useEffect(() => { backend().drivesGet().then(setDrives, console.warn); }, []);
  const at = trail[trail.length - 1];
  useEffect(() => {
    if (!at) return;
    let stale = false;
    setList(null);
    backend().usageScan(at).then((l) => { if (!stale) setList(l); }, () => { if (!stale) setList([]); });
    return () => { stale = true; };
  }, [at]);
  const top = list?.[0]?.bytes || 1;
  return (
    <article class="card"><header class="row"><h2>What fills your drive</h2>{at && <button class="chip push" onClick={() => setTrail(trail.slice(0, -1))}>Back</button>}</header>
      {!at ? drives.map((d) => <button key={d.path} class="usage" onClick={() => setTrail([d.path])}><i style={{ width: `${(1 - d.free / d.total) * 100}%` }} /><b>{d.name || d.path}</b><small>{bytes(d.free)} free of {bytes(d.total)}</small></button>)
        : !list ? <p>Adding it all up. A big folder can take a minute.</p>
          : <div class="scroll">{list.length ? list.map((u) => <button key={u.path} class="usage" onClick={() => { if (u.isFolder) setTrail([...trail, u.path]); else void backend().revealPath(u.path); }}><i style={{ width: `${(u.bytes / top) * 100}%` }} /><b>{u.name}</b><small>{bytes(u.bytes)}</small></button>) : <p>Nothing Nook can read in here.</p>}</div>}</article>
  );
}

function Apps() {
  const [list, setList] = useState<Installed[]>([]);
  const [find, setFind] = useState('');
  const load = () => { backend().installedGet().then(setList, console.warn); };
  useEffect(load, []);
  const [error, setError] = useState('');
  const remove = async (a: Installed) => {
    if (!(await ask(`Open the uninstaller for ${a.name}?`, 'Open it'))) return;
    try { await backend().uninstall(a.id); setError(''); load(); } catch (e) { setError(`Could not open it: ${String(e)}`); }
  };
  return (
    <article class="card"><h2>Uninstall apps</h2><input value={find} placeholder="Find an app" aria-label="Find an app" onInput={(e) => setFind(e.currentTarget.value)} />
      {error && <p role="alert">{error}</p>}
      <ul class="plain-list scroll">{list.filter((a) => a.name.toLowerCase().includes(find.toLowerCase())).map((a) => <li key={a.id}><span>{a.name}<small>{[a.publisher, a.bytes ? bytes(a.bytes) : ''].filter(Boolean).join(', ')}</small></span><button class="ghost" aria-label={`Uninstall ${a.name}`} onClick={() => { void remove(a); }}><Icon name="trash" size={15} /></button></li>)}</ul></article>
  );
}

export function Boost() {
  return <section><h1>Boost</h1><p>Give your PC a little more room.</p><div class="cards pair"><Clean /><Disk /><Apps />
    <article class="card"><h2>Turbo</h2><Toggle label="Turbo mode for games" hint="Uses the High performance power plan. Your own plan comes back when you switch it off." on={state.value.turbo} onChange={(turbo) => patch({ turbo })} /></article></div></section>;
}
