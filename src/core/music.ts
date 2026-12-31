import { computed, effect, signal } from '@preact/signals';
import { backend } from './backend';
import { lineAt, parseLrc, type Line } from './lyrics';
import { media, state } from './store';

const lines = signal<Line[]>([]);
/** Playback position, refreshed four times a second while playing. */
export const position = signal(0);
export const lyric = computed(() => {
  const i = lineAt(lines.value, position.value + 150);
  return lines.value.length ? { now: lines.value[i]?.text || '♪', next: lines.value[i + 1]?.text ?? '' } : null;
});
/** Accent colour taken from the cover. */
export const artColor = signal<string | null>(null);

const trackKey = computed(() => (media.value ? `${media.value.artist}\n${media.value.title}\n${media.value.durationMs}` : ''));

function sync(): void {
  const m = media.peek();
  position.value = m ? Math.min(m.durationMs || Infinity, m.positionMs + (m.playing ? Date.now() - m.at : 0)) : 0;
}

export function startMusic(): void {
  effect(() => {
    void media.value;
    sync();
    if (!media.value?.playing) return;
    const timer = setInterval(sync, 250);
    return () => clearInterval(timer);
  });

  effect(() => {
    const key = trackKey.value;
    lines.value = [];
    if (!key || !state.value.parts.lyrics) return;
    let stale = false;
    const [artist, title, duration] = key.split('\n');
    backend().lyricsGet(artist, title, Number(duration)).then(
      (lrc) => { if (!stale && lrc) lines.value = parseLrc(lrc); },
      (e) => console.warn('No lyrics', e),
    );
    return () => { stale = true; };
  });

  const art = computed(() => media.value?.art ?? null);
  effect(() => {
    const src = art.value;
    artColor.value = null;
    if (!src) return;
    let stale = false;
    const img = new Image();
    img.onload = () => { if (!stale) artColor.value = averageColor(img); };
    img.src = src;
    return () => { stale = true; };
  });
}

/** Saturation-weighted average, so a dark cover with one bright object still yields that colour. */
function averageColor(img: HTMLImageElement): string {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '#444444';
  ctx.drawImage(img, 0, 0, 16, 16);
  const px = ctx.getImageData(0, 0, 16, 16).data;
  let r = 0, g = 0, b = 0, total = 0;
  for (let i = 0; i < px.length; i += 4) {
    const w = 1 + Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2]);
    r += px[i] * w; g += px[i + 1] * w; b += px[i + 2] * w; total += w;
  }
  return `rgb(${Math.round(r / total)} ${Math.round(g / total)} ${Math.round(b / total)})`;
}
