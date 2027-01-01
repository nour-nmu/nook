import { signal } from '@preact/signals';
import { backend } from './backend';
import { digest, type Digest } from './own';
import { state } from './store';

/** Without a thumb: another program draws a live wallpaper, whose colours nobody knows. */
const LIVE: Digest = { thumb: '', accent: '#8fc4ff', tint: '#2b3440', dark: '#0a0d14' };
/** What shows while Nook draws no wallpaper, once it has been read. Kept in memory only. */
export const desk = signal<Digest | null>(null);

let turn = 0;
async function load(): Promise<void> {
  const mine = ++turn;
  const bytes = await backend().deskGet();
  const seen = bytes.byteLength ? await digest(await createImageBitmap(new Blob([bytes]))) : LIVE;
  if (mine === turn) desk.value = seen;
}
const reload = () => { load().catch((e) => console.warn('Could not read the Windows wallpaper', e)); };

/** Reads it now, and again whenever Windows shows another one while Nook's wallpaper is off. */
export function startDesk(): void {
  reload();
  backend().on('desk', () => { if (!state.value.parts.wallpaper) reload(); });
}
