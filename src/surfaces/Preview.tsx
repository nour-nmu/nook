import { signal } from '@preact/signals';
import { state } from '../core/store';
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
  return (
    <>
      {parts.wallpaper ? <Wallpaper /> : <div class="layer plain" />}
      {parts.widgets && <Desktop />}
      {mode.value !== 'hidden' && <div class={`preview-window ${mode.value}`}><Main /></div>}
      <Overlay />
      {searching.value && <div class="preview-search"><Search onHide={() => { searching.value = false; }} /></div>}
    </>
  );
}
