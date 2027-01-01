import { useState } from 'preact/hooks';
import { backend } from '../core/backend';
import { call, now, ring } from '../core/store';
import { clockText } from '../core/time';
import type { CallAction } from '../core/types';
import { Chip } from '../ui/bits';
import { Dots } from '../ui/Dots';
import { Icon } from '../ui/Icon';

/** Presses one of the calling app's own buttons and keeps what went wrong, if anything did. */
function useAction(): [error: string, act: (a: CallAction) => void] {
  const [error, setError] = useState('');
  return [error, (a) => { setError(''); backend().callAction(a).catch((e) => setError(String(e))); }];
}

/** In the notch while one is in a Discord voice channel. */
export function CallTab() {
  const [error, act] = useAction();
  const c = call.value;
  if (!c) return <p class="empty">No call right now.</p>;
  return (
    <div class="n-call">
      <header><div><b>{c.channel ?? c.app}</b><small>{c.channel ? c.app : 'In a call'}</small></div><Dots text={clockText(now.value - c.since)} height={22} /></header>
      <div class="row">
        <Chip on={c.muted === true} onClick={() => act('mute')}>{c.muted ? 'Unmute' : 'Mute'}</Chip>
        <Chip on={c.deafened === true} onClick={() => act('deafen')}>{c.deafened ? 'Undeafen' : 'Deafen'}</Chip>
        <button class="chip no" onClick={() => act('leave')}>Leave</button>
      </div>
      {error && <p class="error" role="alert">{error}</p>}
    </div>
  );
}

/** Takes over the notch while somebody calls. */
export function RingView() {
  const [error, act] = useAction();
  const r = ring.value;
  if (!r) return null;
  return (
    <div class="n-ring" role="alertdialog" aria-label={`${r.name} is calling`}>
      <i class="caller">{[...r.name][0]?.toUpperCase()}</i>
      <div><b>{r.name}</b><small>{error || `${r.app} ${r.video ? 'video call' : 'call'}`}</small></div>
      <button class="round no" aria-label="Decline" title="Decline" onClick={() => act('decline')}><Icon name="phone" size={18} /></button>
      <button class="round yes" aria-label="Accept" title="Accept" onClick={() => act('accept')}><Icon name="phone" size={18} /></button>
    </div>
  );
}
