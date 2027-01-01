import { useEffect, useState } from 'preact/hooks';
import { backend, isTauri } from '../core/backend';
import { doc } from '../core/docs';
import * as focus from '../core/focus';
import { covered, now, patch, ring, state, update } from '../core/store';
import { UpdatePopup } from '../ui/Update';
import { useHitRects } from '../ui/hits';
import { Cat } from './Cat';
import { Dock } from './Dock';
import { addToShelf, Notch } from './Notch';
import { QuickPanel } from './QuickPanel';
import type { Reminder } from '../tools/Tools';

const NOTICE_MS = 6000;

export function Overlay() {
  useHitRects();
  const { parts, focus: f, cat } = state.value;
  const [notice, setNotice] = useState<string | null>(null);

  // Stay above the Windows taskbar while it is there. Read every second, since it can move or hide itself.
  const tray = isTauri && !parts.replaceTaskbar ? Math.max(0, screen.height - screen.availHeight) : 0;
  const [quick, setQuick] = useState(false);

  const finished = focus.isFinished(f, now.value);
  useEffect(() => {
    if (!finished) return;
    patch({ focus: focus.reset(f) });
    setNotice(`Time’s up. ${cat.name} says well done.`);
  }, [finished]);
  useEffect(() => {
    backend().on('guard', ({ site }) => setNotice(`${state.value.cat.name} closed ${site}. Back to it.`));
    backend().on('shelf-drop', (paths) => { addToShelf(paths); setNotice(paths.length === 1 ? 'Kept on your shelf' : `${paths.length} files on your shelf`); });
  }, []);
  const fresh = update.value?.updated ? update.value.current : null;
  useEffect(() => { if (fresh) setNotice(`Nook is now version ${fresh}`); }, [fresh]);
  const reminders = doc<Reminder[]>('reminders', []);
  const due = reminders.value.value.find((r) => r.at <= now.value);
  useEffect(() => {
    if (!due) return;
    setNotice(due.text);
    reminders.save(reminders.value.value.filter((r) => r.id !== due.id));
  }, [due?.id]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const toggleQuick = () => setQuick(!quick);
  // Over a film or game there is only the notch, or nothing but somebody who calls.
  if (covered.value) return <div class="layer overlay">{parts.notch && (parts.games || ring.value) && <Notch notice={notice} onQuick={toggleQuick} />}{quick && <QuickPanel onClose={() => setQuick(false)} />}</div>;
  return (
    <div class="layer overlay" style={{ '--tray': `${tray}px` }}>
      {parts.notch && <Notch notice={notice} onQuick={toggleQuick} />}
      {parts.dock && <Dock onClock={toggleQuick} />}
      <UpdatePopup />
      {quick && <QuickPanel onClose={() => setQuick(false)} />}
      {parts.cat && <Cat floor={tray} />}
    </div>
  );
}
