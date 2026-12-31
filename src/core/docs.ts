import { signal, type Signal } from '@preact/signals';
import { backend } from './backend';
import type { DocName } from './types';

const SAVE_DELAY = 400;
interface Doc { value: Signal<unknown>; save: (next: unknown) => void; pending: () => boolean }
const open = new Map<DocName, Doc>();
let listening = false;

/** A JSON document kept by the host. Loads once per window, saves shortly after the last change. */
export function doc<T>(name: DocName, empty: T): { value: Signal<T>; save: (next: T) => void } {
  if (!listening) {
    listening = true;
    // Another window changed it. Unsaved edits here win, and are about to be broadcast in turn.
    backend().on('doc', (e) => { const d = open.get(e.name); if (d && !d.pending()) d.value.value = e.value; });
  }
  let d = open.get(name);
  if (!d) {
    const value = signal<unknown>(empty);
    let timer = 0, touched = false;
    const write = () => { timer = 0; backend().docPut(name, value.peek()).catch((e) => console.error(`Could not save ${name}`, e)); };
    d = { value, pending: () => timer !== 0, save: (next) => { touched = true; value.value = next; clearTimeout(timer); timer = window.setTimeout(write, SAVE_DELAY); } };
    addEventListener('pagehide', () => { if (timer) { clearTimeout(timer); write(); } });
    backend().docGet<T>(name).then((saved) => { if (saved && !touched) value.value = saved; }, (e) => console.error(`Could not open ${name}`, e));
    open.set(name, d);
  }
  return d as { value: Signal<T>; save: (next: T) => void };
}
