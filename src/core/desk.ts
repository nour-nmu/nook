import { signal } from '@preact/signals';
import { backend } from './backend';
import { digest, type Digest } from './own';
import { state } from './store';

/** The user's own Windows wallpaper, once it has been read. Kept in memory only. */
export const desk = signal<Digest | null>(null);

let turn = 0;
async function load(): Promise<void> {
  const mine = ++turn;
  const seen = await digest(await createImageBitmap(new Blob([await backend().deskGet()])));
  if (mine === turn) desk.value = seen;
}
const reload = () => { load().catch((e) => console.warn('Could not read the Windows wallpaper', e)); };

/** Reads it now, and again whenever Windows shows another one while Nook's wallpaper is off. */
export function startDesk(): void {
  reload();
  backend().on('desk', () => { if (!state.value.parts.wallpaper) reload(); });
}
