import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { bounds, hit, move, smoothPath, tidy, type Board, type Item, type Paper, type Tool } from '../core/board';
import { cutOut, sharpen } from '../core/cutout';
import { Icon, type IconName } from '../ui/Icon';

const PAPERS: Paper[] = ['glass', 'dark', 'white', 'blueprint'];
const TOOLS: [Tool, IconName, string][] = [
  ['select', 'cursor', 'Select'], ['pen', 'pen', 'Pen'], ['text', 'text', 'Text'], ['note', 'note', 'Sticky note'],
  ['arrow', 'arrow', 'Arrow'], ['box', 'box', 'Box'], ['circle', 'circle', 'Circle'], ['eraser', 'eraser', 'Eraser'],
];
const COLORS = ['#ffffff', '#1b1c22', '#f2486a', '#ff9d45', '#ffd84d', '#4fd08b', '#5aa9ff', '#b98cff'];
const MAX_IMAGE = 1600;
const HISTORY = 60;
const pictures = new Map<string, HTMLImageElement>();

function picture(src: string, ready: () => void): HTMLImageElement | null {
  let img = pictures.get(src);
  if (!img) {
    img = new Image();
    img.onload = ready;
    img.src = src;
    if (pictures.size > 80) pictures.clear();
    pictures.set(src, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  return text.split('\n').flatMap((para) => {
    const out: string[] = [];
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > width) { out.push(line); line = word; } else line = next;
    }
    return [...out, line];
  });
}

function draw(ctx: CanvasRenderingContext2D, i: Item, repaint: () => void): void {
  ctx.strokeStyle = ctx.fillStyle = i.color;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = i.kind === 'pen' ? i.size : 3;
  switch (i.kind) {
    case 'pen': ctx.stroke(new Path2D(smoothPath(i.points))); break;
    case 'box': { const b = bounds(i); ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 8); ctx.stroke(); break; }
    case 'circle': { const b = bounds(i); ctx.beginPath(); ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2); ctx.stroke(); break; }
    case 'arrow': {
      const x = i.x + i.w, y = i.y + i.h, a = Math.atan2(i.h, i.w);
      ctx.beginPath(); ctx.moveTo(i.x, i.y); ctx.lineTo(x, y);
      for (const s of [-0.5, 0.5]) { ctx.moveTo(x, y); ctx.lineTo(x - 16 * Math.cos(a + s), y - 16 * Math.sin(a + s)); }
      ctx.stroke(); break;
    }
    case 'image': { const img = picture(i.src, repaint); if (img) ctx.drawImage(img, i.x, i.y, i.w, i.h); break; }
    case 'note':
    case 'text': {
      const note = i.kind === 'note';
      if (note) { ctx.fillStyle = '#ffe28a'; ctx.beginPath(); ctx.roundRect(i.x, i.y, i.w, i.h, 6); ctx.fill(); ctx.fillStyle = '#3a2f10'; }
      const size = note ? 16 : 24, pad = note ? 14 : 0;
      ctx.font = `${note ? 500 : 600} ${size}px 'Segoe UI', system-ui, sans-serif`;
      ctx.textBaseline = 'top';
      wrap(ctx, i.text, i.w - pad * 2).forEach((l, n) => ctx.fillText(l, i.x + pad, i.y + pad + n * size * 1.3));
    }
  }
}

const canvasOf = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });

async function rework(src: string, scale: number, edit: (px: Uint8ClampedArray, w: number, h: number) => void): Promise<string> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const k = Math.min(scale, 4096 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = canvasOf(img.naturalWidth * k, img.naturalHeight * k);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('No canvas');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  edit(data.data, c.width, c.height);
  ctx.putImageData(data, 0, 0);
  return c.toDataURL('image/png');
}

async function readImage(blob: Blob): Promise<{ src: string; w: number; h: number }> {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, MAX_IMAGE / Math.max(bmp.width, bmp.height));
  const c = canvasOf(bmp.width * k, bmp.height * k);
  c.getContext('2d')?.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return { src: c.toDataURL('image/webp', 0.9), w: c.width, h: c.height };
}

export function BoardView({ board, onChange, onDelete }: { board: Board; onChange: (b: Board) => void; onDelete?: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [color, setColor] = useState(COLORS[0]);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<Extract<Item, { kind: 'text' | 'note' }> | null>(null);
  const [status, setStatus] = useState('');
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const live = useRef<Item[] | null>(null);
  const past = useRef<Item[][]>([]);
  const latest = useRef(board);
  latest.current = board;

  const repaint = () => {
    const c = canvas.current, ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const r = devicePixelRatio;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(r * view.k, 0, 0, r * view.k, r * view.x, r * view.y);
    for (const i of live.current ?? board.items) {
      if (i.id === editing?.id) continue;
      draw(ctx, i, repaint);
      if (i.id === selected) {
        const b = bounds(i);
        ctx.strokeStyle = '#7db4ff'; ctx.lineWidth = 2 / view.k;
        ctx.strokeRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
        if (i.kind !== 'pen') { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(i.x + i.w + 4, i.y + i.h + 4, 7 / view.k, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      }
    }
  };
  useLayoutEffect(repaint);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const watch = new ResizeObserver(() => { c.width = c.offsetWidth * devicePixelRatio; c.height = c.offsetHeight * devicePixelRatio; repaintRef.current(); });
    watch.observe(c);
    return () => watch.disconnect();
  }, []);
  const repaintRef = useRef(repaint);
  repaintRef.current = repaint;

  const commit = (items: Item[]) => {
    past.current = [...past.current.slice(-HISTORY), latest.current.items];
    onChange({ ...latest.current, items });
  };
  const undo = () => { const items = past.current.pop(); if (items) { onChange({ ...latest.current, items }); setSelected(null); } };
  const remove = (id: string) => { commit(latest.current.items.filter((i) => i.id !== id)); setSelected(null); };

  const addImages = async (blobs: Blob[], at = { x: 60, y: 70 }) => {
    try {
      const read = await Promise.all(blobs.filter((b) => b.type.startsWith('image/')).map(readImage));
      if (!read.length) return;
      commit([...latest.current.items, ...read.map(({ src, w, h }, n): Item => {
        const k = Math.min(1, 320 / w);
        return { id: crypto.randomUUID(), kind: 'image', color: '', x: at.x + n * 24, y: at.y + n * 24, w: w * k, h: h * k, src };
      })]);
    } catch { setStatus('That picture could not be read'); }
  };

  useEffect(() => {
    const typing = () => document.activeElement?.matches('input, textarea, [contenteditable]');
    const paste = (e: ClipboardEvent) => { if (!typing()) void addImages([...(e.clipboardData?.files ?? [])]); };
    const key = (e: KeyboardEvent) => {
      if (typing()) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected) remove(selected);
      if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); undo(); }
    };
    addEventListener('paste', paste); addEventListener('keydown', key);
    return () => { removeEventListener('paste', paste); removeEventListener('keydown', key); };
  });
  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(''), 3500);
    return () => clearTimeout(timer);
  }, [status]);

  const point = (e: MouseEvent) => {
    const box = canvas.current!.getBoundingClientRect();
    return { x: (e.clientX - box.left - view.x) / view.k, y: (e.clientY - box.top - view.y) / view.k };
  };

  const down = (e: PointerEvent) => {
    if (editing) return;
    const start = point(e), items = board.items, el = e.currentTarget as HTMLElement;
    const id = crypto.randomUUID();
    let step: ((p: { x: number; y: number }, m: PointerEvent) => void) | null = null;
    const show = (next: Item[]) => { live.current = next; repaintRef.current(); };

    if (e.button === 1 || (e.button === 0 && tool === 'select' && e.ctrlKey)) step = null;
    else if (e.button !== 0) return;
    else if (tool === 'select') {
      const current = items.find((i) => i.id === selected);
      const onHandle = current && current.kind !== 'pen' && Math.hypot(start.x - current.x - current.w - 4, start.y - current.y - current.h - 4) < 14 / view.k;
      if (onHandle) {
        step = (p) => show(items.map((i) => {
          if (i.id !== current.id || i.kind === 'pen') return i;
          if (i.kind === 'image') { const w = Math.max(30, p.x - i.x); return { ...i, w, h: (current.h / current.w) * w }; }
          return i.kind === 'arrow' ? { ...i, w: p.x - i.x, h: p.y - i.y } : { ...i, w: Math.max(30, p.x - i.x), h: Math.max(24, p.y - i.y) };
        }));
      } else {
        const target = hit(items, start.x, start.y);
        setSelected(target?.id ?? null);
        if (target) step = (p) => show(items.map((i) => (i.id === target.id ? move(target, p.x - start.x, p.y - start.y) : i)));
      }
    } else if (tool === 'pen') {
      const points = [start.x, start.y];
      show([...items, { id, kind: 'pen', color, size: 4, points }]);
      step = (p) => {
        if (Math.hypot(p.x - points[points.length - 2], p.y - points[points.length - 1]) < 2 / view.k) return;
        points.push(Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10);
        repaintRef.current();
      };
    } else if (tool === 'eraser') {
      let left = items;
      step = (p) => { const t = hit(left, p.x, p.y, 8); if (t) { left = left.filter((i) => i !== t); show(left); } };
      step(start, e);
    } else if (tool === 'text' || tool === 'note') {
      setEditing({ id, kind: tool, color, x: start.x, y: start.y, w: tool === 'note' ? 180 : 320, h: tool === 'note' ? 150 : 34, text: '' });
      setTool('select');
      return;
    } else {
      const kind = tool;
      step = (p) => show([...items, { id, kind, color, x: start.x, y: start.y, w: p.x - start.x, h: p.y - start.y }]);
    }

    el.setPointerCapture(e.pointerId);
    const pan = step ? null : { x: e.clientX - view.x, y: e.clientY - view.y };
    const onMove = (m: PointerEvent) => { if (pan) setView((v) => ({ ...v, x: m.clientX - pan.x, y: m.clientY - pan.y })); else step?.(point(m), m); };
    const end = () => {
      el.removeEventListener('pointermove', onMove); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end);
      const next = live.current;
      live.current = null;
      if (next && next !== items) commit(next);
    };
    el.addEventListener('pointermove', onMove); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  };

  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    if (!e.ctrlKey) { setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY })); return; }
    const box = canvas.current!.getBoundingClientRect(), mx = e.clientX - box.left, my = e.clientY - box.top;
    setView((v) => { const k = Math.min(4, Math.max(0.2, v.k * Math.exp(-e.deltaY / 400))); return { k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k }; });
  };

  const edit = (e: MouseEvent) => {
    const p = point(e), t = hit(board.items, p.x, p.y);
    if (t?.kind === 'text' || t?.kind === 'note') setEditing(t);
    else if (!t) setEditing({ id: crypto.randomUUID(), kind: 'text', color, x: p.x, y: p.y, w: 320, h: 34, text: '' });
  };
  const finishEdit = (text: string) => {
    if (!editing) return;
    const rest = board.items.filter((i) => i.id !== editing.id);
    const ctx = canvas.current?.getContext('2d');
    let h = editing.h;
    if (editing.kind === 'text' && ctx) { ctx.font = "600 24px 'Segoe UI', system-ui, sans-serif"; h = Math.max(34, wrap(ctx, text, editing.w).length * 31.2); }
    if (text.trim() || rest.length !== board.items.length) commit(text.trim() ? [...rest, { ...editing, text, h }] : rest);
    setEditing(null);
  };

  const image = board.items.find((i): i is Extract<Item, { kind: 'image' }> => i.id === selected && i.kind === 'image');
  const changeImage = async (busy: string, done: string, work: (src: string) => Promise<string>) => {
    if (!image) return;
    setStatus(busy);
    try {
      const src = await work(image.src);
      commit(latest.current.items.map((i) => (i.id === image.id && i.kind === 'image' ? { ...i, src } : i)));
      setStatus(done);
    } catch { setStatus('That did not work for this picture'); }
  };
  const save = () => { if (image) Object.assign(document.createElement('a'), { href: image.src, download: `nook-picture.${image.src.startsWith('data:image/png') ? 'png' : 'webp'}` }).click(); };
  const copy = () => {
    if (!image) return;
    // The clipboard only takes PNG.
    const png = rework(image.src, 1, () => {}).then((s) => fetchData(s));
    navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]).then(() => setStatus('Copied'), () => setStatus('Windows did not allow the copy'));
  };
  const pick = (c: string) => { setColor(c); if (selected) commit(board.items.map((i) => (i.id === selected ? { ...i, color: c } : i))); };

  return (
    <div class="board" data-paper={board.paper} onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); void addImages([...(e.dataTransfer?.files ?? [])], point(e)); }}>
      <header>
        <input class="name" value={board.name} maxLength={40} aria-label="Board name" onChange={(e) => onChange({ ...board, name: e.currentTarget.value || 'Untitled' })} />
        {PAPERS.map((p) => <button key={p} class={`paper ${board.paper === p ? 'on' : ''}`} data-paper={p} aria-label={`${p} paper`} aria-pressed={board.paper === p} onClick={() => onChange({ ...board, paper: p })} />)}
        <button class="chip" onClick={() => { commit(tidy(board.items, canvas.current?.offsetWidth ?? 800)); setView({ x: 0, y: 0, k: 1 }); }}>Tidy up</button>
        <label class="chip file">Add pictures<input type="file" accept="image/*" multiple onChange={(e) => { void addImages([...(e.currentTarget.files ?? [])]); e.currentTarget.value = ''; }} /></label>
        {onDelete && <button class="ghost" aria-label="Delete board" onClick={onDelete}><Icon name="trash" size={16} /></button>}
      </header>
      <canvas ref={canvas} class={`t-${tool}`} aria-label="Drawing area" onPointerDown={down} onDblClick={edit} onWheel={wheel} />
      {!board.items.length && !editing && <div class="hint"><b>Draw anything</b><small>Pick a tool, double-click to write, or paste and drop pictures</small></div>}
      {editing && <textarea autofocus class={editing.kind} ref={(el) => el?.focus()} defaultValue={editing.text} aria-label="Text"
        style={{ left: `${editing.x * view.k + view.x}px`, top: `${editing.y * view.k + view.y}px`, width: `${editing.w}px`, height: `${Math.max(60, editing.h)}px`, scale: String(view.k), color: editing.kind === 'text' ? editing.color : undefined }}
        onBlur={(e) => finishEdit(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.blur(); }} />}
      <footer>
        {status && <div class="bar status" role="status">{status}</div>}
        {image && <div class="bar">
          <button onClick={save}>Save</button><button onClick={copy}>Copy</button>
          <button onClick={() => { void changeImage('Finding the edges', 'Background removed', (s) => rework(s, 1, (px, w, h) => { cutOut(px, w, h); })); }}>Remove background</button>
          <button onClick={() => { void changeImage('Making it bigger', 'Twice the size, and sharper', (s) => rework(s, 2, sharpen)); }}>Upscale</button>
          <button onClick={() => remove(image.id)}>Delete</button></div>}
        {(selected ? !image : tool !== 'select' && tool !== 'eraser') && <div class="bar">{COLORS.map((c) => <button key={c} class={`dot ${color === c ? 'on' : ''}`} aria-label={`Colour ${c}`} style={{ background: c }} onClick={() => pick(c)} />)}
          {selected && <button aria-label="Delete" onClick={() => remove(selected)}><Icon name="trash" size={15} /></button>}</div>}
        <div class="bar tools">{TOOLS.map(([t, icon, label]) => <button key={t} class={tool === t ? 'on' : ''} aria-label={label} aria-pressed={tool === t} title={label} onClick={() => { setTool(t); setSelected(null); }}><Icon name={icon} size={17} /></button>)}
          <button aria-label="Undo" title="Undo" onClick={undo}><Icon name="undo" size={17} /></button></div>
      </footer>
    </div>
  );
}

/** A data URL as a Blob, without fetch, which the app's content policy blocks for data URLs. */
function fetchData(url: string): Blob {
  const raw = atob(url.slice(url.indexOf(',') + 1));
  return new Blob([Uint8Array.from(raw, (c) => c.charCodeAt(0))], { type: 'image/png' });
}
