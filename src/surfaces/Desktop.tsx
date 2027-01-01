import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { patch, state } from '../core/store';
import type { Placement } from '../core/types';
import { useHitRects } from '../ui/hits';
import { Icon } from '../ui/Icon';
import { WIDGET_INFO } from '../widgets';

const HOLD_MS = 700;
const SCALES = [0.8, 1, 1.25, 1.5];
const clamp = (n: number) => Math.min(1, Math.max(0, n));

function Widget({ place }: { place: Placement }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0, sw: innerWidth, sh: innerHeight });
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const hold = useRef(0);
  const { Body, name } = WIDGET_INFO[place.id];
  const { locked } = state.value.style, scale = place.scale ?? 1;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => { const box = el.getBoundingClientRect(); setSize({ w: box.width, h: box.height, sw: innerWidth, sh: innerHeight }); };
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    addEventListener('resize', measure);
    return () => { watch.disconnect(); removeEventListener('resize', measure); };
  }, [scale]);

  const freeW = Math.max(1, size.sw - size.w), freeH = Math.max(1, size.sh - size.h);
  const at = drag ?? place;

  const onPointerDown = (e: PointerEvent) => {
    if (locked || e.button !== 0 || (e.target as Element).closest('button, input, textarea, label, .progress')) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const from = { x: e.clientX - at.x * freeW, y: e.clientY - at.y * freeH };
    let to = { x: at.x, y: at.y };
    const move = (m: PointerEvent) => { to = { x: clamp((m.clientX - from.x) / freeW), y: clamp((m.clientY - from.y) / freeH) }; setDrag(to); };
    const end = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      setDrag(null);
      if (to.x !== place.x || to.y !== place.y) change(to);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  };

  const change = (c: Partial<Placement>) => patch({ widgets: state.value.widgets.map((w) => (w.id === place.id ? { ...w, ...c } : w)) });
  const remove = () => patch({ widgets: state.value.widgets.filter((w) => w.id !== place.id) });
  const release = () => clearTimeout(hold.current);

  return (
    <div ref={ref} data-hit data-widget={place.id} class={`widget glass w-${place.id} ${drag ? 'dragging' : ''} ${locked ? 'locked' : ''}`}
      style={{ '--zoom': scale, left: `${(at.x * freeW) / scale}px`, top: `${(at.y * freeH) / scale}px`, visibility: size.w ? 'visible' : 'hidden' }} onPointerDown={onPointerDown}>
      <Body />
      {!locked && <><button class="resize" aria-label={`Change the size of ${name}`} title="Change the size" onClick={() => change({ scale: SCALES[(SCALES.indexOf(scale) + 1) % SCALES.length] })}><Icon name="max" size={10} /></button>
      <button class="remove" aria-label={`Hold to remove ${name}`} title="Hold to remove"
        onPointerDown={() => { hold.current = window.setTimeout(remove, HOLD_MS); }} onPointerUp={release} onPointerLeave={release}>
        <Icon name="close" size={12} />
      </button></>}
    </div>
  );
}

export function Desktop() {
  useHitRects();
  return <div class="layer desktop">{state.value.widgets.filter((w) => w.id in WIDGET_INFO).map((w) => <Widget key={w.id} place={w} />)}</div>;
}
