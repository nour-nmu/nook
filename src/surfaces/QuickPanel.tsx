import { useEffect, useState } from 'preact/hooks';
import { backend } from '../core/backend';
import { messages } from '../core/store';
import type { AudioSession, Panel, PowerAction } from '../core/types';
import { Dots } from '../ui/Dots';
import { Icon, type IconName } from '../ui/Icon';
import { useClock } from '../core/clock';

const POWER: [PowerAction, string][] = [['lock', 'Lock'], ['sleep', 'Sleep'], ['restart', 'Restart'], ['shutdown', 'Shut down']];

function Slider({ icon, label, value, onInput }: { icon: IconName; label: string; value: number; onInput: (v: number) => void }) {
  return <label class={`slider ${value > 0.42 ? 'full' : ''}`} style={{ '--v': `${value * 100}%` }}><Icon name={icon} size={16} /><span>{label}</span><input type="range" min="0" max="100" value={Math.round(value * 100)} aria-label={label} onInput={(e) => onInput(Number(e.currentTarget.value) / 100)} /></label>;
}

export function QuickPanel({ onClose }: { onClose: () => void }) {
  const { time, date } = useClock();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [master, setMaster] = useState<AudioSession | null>(null);
  const [power, setPower] = useState(false);
  const [sure, setSure] = useState<PowerAction | null>(null);
  useEffect(() => {
    backend().panelGet().then(setPanel, console.warn);
    backend().audioGet().then((l) => setMaster(l.find((s) => s.id === 'master') ?? null), console.warn);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  const set = (c: { brightness?: number; warmth?: number }) => { setPanel((p) => p && { ...p, ...c }); void backend().panelSet(c); };
  const run = (a: PowerAction) => { if ((a === 'restart' || a === 'shutdown') && sure !== a) setSure(a); else { onClose(); void backend().power(a); } };
  return (
    <aside data-hit class="quick glass" aria-label="Quick settings">
      <header><div><Dots text={time} height={30} /><p>{date}</p></div>
        <button class="ghost" aria-label="Power" aria-expanded={power} onClick={() => { setPower(!power); setSure(null); }}><Icon name="power" /></button><button class="ghost" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
      {power && <div class="row">{POWER.map(([a, l]) => <button key={a} class={`chip ${sure === a ? 'on' : ''}`} onClick={() => run(a)}>{sure === a ? `${l} now?` : l}</button>)}</div>}
      {master && <Slider icon="volume" label="Sound" value={master.volume} onInput={(volume) => { setMaster({ ...master, volume }); void backend().audioSet('master', volume, false); }} />}
      {panel?.brightness != null && <Slider icon="sun" label="Brightness" value={panel.brightness} onInput={(brightness) => set({ brightness })} />}
      {panel && <Slider icon="night" label="Night light" value={panel.warmth} onInput={(warmth) => set({ warmth })} />}
      <div class="row"><button class="chip" onClick={() => { void backend().openSettings('network'); }}>Wi-Fi</button><button class="chip" onClick={() => { void backend().openSettings('bluetooth'); }}>Bluetooth</button><button class="chip" onClick={() => { void backend().openSettings('sound'); }}>Sound</button><button class="chip" onClick={() => { void backend().showMain('settings'); onClose(); }}>Nook settings</button></div>
      {panel?.battery != null && <small>Battery {Math.round(panel.battery * 100)}%{panel.charging ? ', charging' : ''}</small>}
      <h2>Messages</h2>
      {messages.value.length ? <ul class="plain-list">{messages.value.map((m) => <li key={m.at}><span><b>{m.title}</b>{m.text}<small>{m.app}</small></span></li>)}</ul> : <p>Nothing new.</p>}
    </aside>
  );
}
