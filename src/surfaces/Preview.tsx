import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { desk } from '../core/desk';
import { state, windows } from '../core/store';
import { Desktop } from './Desktop';
import { Main } from './Main';
import { Overlay } from './Overlay';
import { Search } from './Search';
import { Wallpaper } from './Wallpaper';

const searching = signal(false);
addEventListener('keydown', (e) => { if (e.altKey && e.code === 'Space') { e.preventDefault(); searching.value = !searching.value; } });
const mode = signal<'normal' | 'hidden' | 'maximized'>('normal');

export function onPreviewWindow(a: 'show' | 'minimize' | 'maximize' | 'close'): void {
  if (a === 'maximize') mode.value = mode.value === 'maximized' ? 'normal' : 'maximized';
  else mode.value = a === 'show' ? (mode.value === 'hidden' ? 'normal' : mode.value) : 'hidden';
}

/** All four windows stacked in one page, so the whole desktop runs in a browser. */
export function Preview() {
  const { parts } = state.value;
  const app = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = app.current?.getBoundingClientRect();
    windows.value = box ? [{ x: box.x, y: box.y, w: box.width, h: box.height }] : [];
  }, [mode.value]);
  return (
    <>
      {parts.wallpaper ? <Wallpaper /> : <div class="layer plain" style={{ backgroundImage: desk.value?.thumb && `url(${desk.value.thumb})` }} />}
      {parts.widgets && <Desktop />}
      {mode.value !== 'hidden' && <div ref={app} class={`preview-window ${mode.value}`}><Main /></div>}
      <Overlay />
      {searching.value && <div class="preview-search"><Search onHide={() => { searching.value = false; }} /></div>}
    </>
  );
}
