import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { clearCursor, setCursor, shapePath, useCursorFile, useShape } from '../core/cursors';
import { applyLook, LOOKS, SWATCHES, type Look } from '../core/looks';
import { desk } from '../core/desk';
import { addWallpaper, MAX_OWN, removeWallpaper, useScene, WALLPAPER_TYPES } from '../core/own';
import { patch, state } from '../core/store';
import { EFFECTS, FONTS, MATERIALS, SCENES, SHAPES, type FontId, type State, type Style } from '../core/types';
import { SCENE_INFO } from '../scenes';
import { CatSprite, Chip, FilePick, Slider, Toggle } from '../ui/bits';
import { Icon } from '../ui/Icon';
import { backdrop } from '../ui/theme';
import { Thumb } from '../ui/Thumb';

const title = (id: string) => id[0].toUpperCase() + id.slice(1);
const custom = (p: Partial<State>) => patch({ ...p, look: null });
const style = (s: Partial<Style>) => patch({ style: { ...state.value.style, ...s } });
const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function LookCard({ look, onPick }: { look: Look; onPick?: () => void }) {
  const on = state.value.look === look.id;
  return (
    <button class={`look ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => { patch(applyLook(look, state.value)); onPick?.(); }}>
      <Thumb scene={look.scene} /><span>{look.name}</span><CatSprite breed={look.breed} scale={2} />
    </button>
  );
}

function Swatches({ value, onPick, children }: { value: string | null; onPick: (color: string) => void; children?: ComponentChildren }) {
  return (
    <div class="row">{children}
      {SWATCHES.map((c) => <button key={c} class={`dye ${value === c ? 'on' : ''}`} aria-pressed={value === c} aria-label={`Colour ${c}`} style={{ background: c }} onClick={() => onPick(c)} />)}
      <input class="dye" type="color" aria-label="Any colour" title="Any colour" value={value ?? '#ffffff'} onChange={(e) => onPick(e.currentTarget.value)} />
    </div>
  );
}

/** Runs a file action and shows what went wrong, if anything did. */
function useTry(): [error: string, busy: boolean, run: (job: Promise<void>) => void] {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return [error, busy, (job) => {
    setError(''); setBusy(true);
    job.catch((e) => setError(why(e))).finally(() => setBusy(false));
  }];
}

/** Nook draws no wallpaper, so the one from Windows or another program shows. */
export const noWallpaper = () => patch({ parts: { ...state.value.parts, wallpaper: false } });

function WallpaperCard() {
  const s = state.value, nooks = s.parts.wallpaper;
  const is = (scene: string) => nooks && s.scene === scene;
  const [error, busy, run] = useTry();
  return (
    <article class="card"><h2>Wallpaper</h2>
      <div class="scenes">
        <button class={`windows ${nooks ? '' : 'on'}`} aria-pressed={!nooks} onClick={noWallpaper}>{desk.value?.thumb && <img class="thumb" src={desk.value.thumb} alt="" draggable={false} />}<span>None<small>Keep mine or another app’s</small></span></button>
        {s.own.length < MAX_OWN && <FilePick class="tile" accept={WALLPAPER_TYPES} onFiles={([f]) => run(addWallpaper(f))}><Icon name="plus" />{busy ? 'Adding…' : 'Use my own'}<small>Picture or video</small></FilePick>}
        {s.own.map((o) => (
          <div key={o.id} class="own"><button class={is(o.id) ? 'on' : ''} aria-pressed={is(o.id)} title={o.name} aria-label={`My wallpaper ${o.name}`} onClick={() => useScene(o.id)}><Thumb scene={o.id} /></button>
            <button class="remove" aria-label={`Delete ${o.name}`} title="Delete" onClick={() => removeWallpaper(o.id)}><Icon name="close" size={12} /></button></div>))}
        {SCENES.map((id) => <button key={id} class={is(id) ? 'on' : ''} aria-pressed={is(id)} title={SCENE_INFO[id].name} aria-label={SCENE_INFO[id].name} onClick={() => useScene(id)}><Thumb scene={id} /></button>)}
      </div>
      {error && <p class="error" role="alert">{error}</p>}
      {!nooks ? <p>Nook draws no wallpaper. You see the one from your Windows settings, or from another app that makes live wallpapers. A look then only changes the widgets and the cat.</p> : <div class="mix">
        <b>Weather</b><div class="row">{EFFECTS.map((e) => <Chip key={e} on={s.effect === e} onClick={() => custom({ effect: e })}>{title(e)}</Chip>)}</div>
        <b>Darken</b><Slider label="Darken the wallpaper" max={70} value={Math.round(s.style.dim * 100)} unit="%" onInput={(v) => style({ dim: v / 100 })} />
        <b>Blur</b><Slider label="Blur the wallpaper" max={30} value={s.style.blur} unit=" px" onInput={(blur) => style({ blur })} />
      </div>}
    </article>
  );
}

function CursorCard() {
  const { cursor } = state.value;
  const [color, setColor] = useState(cursor?.color ?? SWATCHES[0]);
  const [error, , run] = useTry();
  const dye = (c: string) => { setColor(c); if (cursor?.shape) run(useShape(cursor.shape, c)); };
  return (
    <article class="card"><h2>Cursor</h2><p>Nook leaves your Windows cursor alone unless you pick one here.</p>
      <div class="row">
        <Chip on={!cursor} onClick={clearCursor}>My Windows cursor</Chip>
        {SHAPES.map((id) => (
          <button key={id} class={`shape ${cursor?.shape === id ? 'on' : ''}`} aria-pressed={cursor?.shape === id} aria-label={`${title(id)} cursor`} title={title(id)} onClick={() => run(useShape(id, color))}>
            <svg viewBox="0 0 24 24" width="24" height="24"><path d={shapePath(id)} fill={color} fill-rule="evenodd" stroke="#fff" stroke-width="1" stroke-linejoin="round" /></svg></button>))}
        <FilePick class={`chip ${cursor && !cursor.shape ? 'on' : ''}`} accept=".cur,.ani,image/png,image/jpeg,image/webp" onFiles={([f]) => run(useCursorFile(f))}>Use my own file</FilePick>
      </div>
      {error && <p class="error" role="alert">{error}</p>}
      <div class="mix">
        <b>Colour</b><Swatches value={color} onPick={dye} />
        {cursor && <><b>Size</b><div class="row">{([['Small', 24], ['Normal', 32], ['Large', 48], ['Huge', 72]] as const).map(([l, size]) => <Chip key={l} on={cursor.size === size} onClick={() => setCursor({ size })}>{l}</Chip>)}</div></>}
        {cursor && !cursor.shape && cursor.file.endsWith('.png') && <><b>It clicks with</b><div class="row">
          <Chip on={cursor.hotX < 0.25} onClick={() => setCursor({ hotX: 0.02, hotY: 0.02 })}>The top left corner</Chip><Chip on={cursor.hotX > 0.25} onClick={() => setCursor({ hotX: 0.5, hotY: 0.5 })}>The middle</Chip></div></>}
      </div>
    </article>
  );
}

const FONT_NAMES: Record<FontId, string> = { system: 'Windows', rounded: 'Rounded', serif: 'Book', mono: 'Typewriter', hand: 'Handwriting' };
function StyleCard() {
  const s = state.value, t = s.style;
  return (
    <article class="card"><h2>Style</h2>
      <div class="mix">
        <b>Material</b><div class="row">{MATERIALS.map((m) => <Chip key={m} on={s.material === m} onClick={() => custom({ material: m })}><i class="swatch" data-material={m} />{title(m)}</Chip>)}</div>
        <b>Accent</b><Swatches value={t.accent ?? backdrop().accent} onPick={(accent) => style({ accent })}><Chip on={!t.accent} onClick={() => style({ accent: null })}>From the wallpaper</Chip></Swatches>
        <b>Font</b><div class="row">{FONTS.map((f) => <Chip key={f} on={t.font === f} onClick={() => style({ font: f })}>{FONT_NAMES[f]}</Chip>)}</div>
        <b>Corners</b><Slider label="Widget corners" max={40} value={t.radius} unit=" px" onInput={(radius) => style({ radius })} />
        <b>Solidity</b><Slider label="Widget solidity" min={20} max={100} value={Math.round(t.opacity * 100)} unit="%" onInput={(v) => style({ opacity: v / 100 })} />
      </div>
      <Toggle label="Lock my widgets" hint="So they cannot be moved or removed by accident" on={t.locked} onChange={(locked) => style({ locked })} />
    </article>
  );
}

export function Looks() {
  return (
    <section>
      <h1>One click, new desktop</h1>
      <div class="look-grid">{LOOKS.map((l) => <LookCard key={l.id} look={l} />)}</div>
      <h1>Make it yours</h1>
      <WallpaperCard /><CursorCard /><StyleCard />
    </section>
  );
}
