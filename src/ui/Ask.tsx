import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';

const question = signal<{ text: string; yes: string; answer: (ok: boolean) => void } | null>(null);

/** Ask before something that cannot be undone. */
export const ask = (text: string, yes: string): Promise<boolean> =>
  new Promise((resolve) => {
    question.value?.answer(false);
    question.value = { text, yes, answer: (ok) => { question.value = null; resolve(ok); } };
  });

export function AskDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  const q = question.value;
  useEffect(() => { if (q) ref.current?.showModal(); }, [q]);
  if (!q) return null;
  return (
    <dialog ref={ref} class="ask" onCancel={() => q.answer(false)}>
      <p>{q.text}</p>
      <div class="row"><button class="primary" onClick={() => q.answer(true)}>{q.yes}</button><button class="chip" onClick={() => q.answer(false)}>Cancel</button></div>
    </dialog>
  );
}
