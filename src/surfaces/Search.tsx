import { useEffect, useRef, useState } from 'preact/hooks';
import { backend } from '../core/backend';
import type { FileKind, Hit } from '../core/types';
import { Chip } from '../ui/bits';
import { Icon, type IconName } from '../ui/Icon';

const KINDS: [FileKind | null, string][] = [[null, 'Everything'], ['app', 'Apps'], ['folder', 'Folders'], ['picture', 'Pictures'], ['video', 'Videos'], ['music', 'Music'], ['document', 'Documents']];
export const KIND_ICON: Record<FileKind, IconName> = { app: 'grid', file: 'note', folder: 'folder', picture: 'picture', video: 'play', music: 'music', document: 'note' };

export function Search({ onHide }: { onHide?: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<FileKind | null>(null);
  const [hits, setHits] = useState<Hit[]>([]);
  const [at, setAt] = useState(0);
  const hide = () => { onHide?.(); void backend().hideSearch(); };

  useEffect(() => {
    const reset = () => { setQuery(''); setAt(0); input.current?.focus(); };
    input.current?.focus();
    backend().on('search-open', reset);
  }, []);
  useEffect(() => {
    if (!query.trim()) { setHits([]); return; }
    let stale = false;
    const timer = setTimeout(() => backend().search(query.trim(), kind).then((h) => { if (!stale) { setHits(h); setAt(0); } }, console.warn), 90);
    return () => { stale = true; clearTimeout(timer); };
  }, [query, kind]);

  const open = (h: Hit | undefined, reveal = false) => { if (!h) return; void (reveal ? backend().revealPath(h.path) : backend().openPath(h.path)); hide(); };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') hide();
    else if (e.key === 'Enter') open(hits[at], e.ctrlKey);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (hits.length) setAt((at + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length); }
  };
  return (
    <div class="search glass" onKeyDown={key}>
      <label><Icon name="search" /><input ref={input} value={query} placeholder="Search anything on this PC" aria-label="Search" onInput={(e) => setQuery(e.currentTarget.value)} /></label>
      {query.trim() && <><div class="row">{KINDS.map(([k, l]) => <Chip key={l} on={kind === k} onClick={() => setKind(k)}>{l}</Chip>)}</div>
        <ul>{hits.map((h, i) => <li key={h.path}><button class={i === at ? 'on' : ''} onPointerMove={() => setAt(i)} onClick={(e) => open(h, e.ctrlKey)}>{h.icon ? <img src={h.icon} alt="" /> : <Icon name={KIND_ICON[h.kind]} size={20} />}<span><b>{h.name}</b><small>{h.folder}</small></span></button></li>)}
          {!hits.length && <li class="empty">Nothing by that name</li>}</ul></>}
    </div>
  );
}
