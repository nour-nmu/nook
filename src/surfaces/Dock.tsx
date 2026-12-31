import { backend } from '../core/backend';
import { apps, patch, state } from '../core/store';
import type { App } from '../core/types';
import { Icon } from '../ui/Icon';
import { useClock } from '../widgets';

const togglePin = ({ path }: App) => {
  const { pinned } = state.value;
  patch({ pinned: pinned.includes(path) ? pinned.filter((p) => p !== path) : [...pinned, path] });
};

export function Dock({ onClock }: { onClock: () => void }) {
  const { time } = useClock();
  const { pinned, dockSize } = state.value;
  return (
    <div data-hit class={`dock glass ${dockSize}`} role="toolbar" aria-label="Dock">
      <button aria-label="Start menu" data-tip="Start" onClick={() => { void backend().openStart(); }}><Icon name="start" size={20} /></button>
      <button aria-label="Open Nook" data-tip="Nook" class="self" onClick={() => { void backend().showMain('home'); }}><Icon name="heart" size={20} /></button>
      <hr />
      {apps.value.map((a) => (
        <button key={a.path} aria-label={a.name} data-tip={a.name} class={`${a.running ? 'running' : ''} ${a.active ? 'active' : ''}`}
          onClick={() => { void backend().appActivate(a.path); }} onContextMenu={(e) => { e.preventDefault(); togglePin(a); }}
          title={pinned.includes(a.path) ? 'Right-click to unpin' : 'Right-click to pin'}>
          {a.icon ? <img src={a.icon} alt="" draggable={false} /> : <span class="letter">{a.name[0]}</span>}
        </button>
      ))}
      <hr />
      <button class="time" aria-label={`${time}, quick settings`} onClick={onClock}>{time}</button>
    </div>
  );
}
