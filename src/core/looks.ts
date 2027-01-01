import type { BreedId, EffectId, MaterialId, Placement, SceneId, State, WidgetId } from './types';

export interface Look {
  id: string; name: string; scene: SceneId; effect: EffectId; material: MaterialId; breed: BreedId;
}

const look = (id: string, name: string, scene: SceneId, effect: EffectId, material: MaterialId, breed: BreedId): Look =>
  ({ id, name, scene, effect, material, breed });

export const LOOKS: Look[] = [
  look('rain-city', 'Last bus home', 'rain-city', 'rain', 'neon', 'tuxedo'),
  look('crimson-wood', 'Crimson wood', 'crimson-wood', 'calm', 'midnight', 'black'),
  look('lantern-lake', 'Lantern lake', 'lantern-lake', 'fireflies', 'glass', 'blue'),
  look('peach-fog', 'Peach fog', 'peach-fog', 'fog', 'pearl', 'cream'),
  look('snowfield', 'Long way north', 'snowfield', 'snow', 'crystal', 'white'),
  look('violet-dusk', 'Violet dusk', 'violet-dusk', 'calm', 'blush', 'siamese'),
  look('midnight-train', 'Midnight train', 'midnight-train', 'calm', 'champagne', 'calico'),
  look('aurora', 'Northern sky', 'aurora', 'snow', 'aurora', 'silver'),
  look('deep-space', 'Deep space', 'deep-space', 'still', 'metal', 'grey'),
  look('teal-wood', 'Teal wood', 'teal-wood', 'fireflies', 'glass', 'brown-tabby'),
  look('cloud-tower', 'Cloud tower', 'cloud-tower', 'calm', 'crystal', 'cow'),
  look('sunset-hills', 'Sunset hills', 'sunset-hills', 'fireflies', 'blush', 'orange'),
  look('cherry-lane', 'Cherry lane', 'cherry-lane', 'petals', 'blush', 'calico'),
  look('desert-stars', 'Desert stars', 'desert-stars', 'meteors', 'champagne', 'cream'),
  look('deep-reef', 'Deep reef', 'deep-reef', 'bubbles', 'aurora', 'blue'),
  look('cozy-room', 'Cozy room', 'cozy-room', 'still', 'champagne', 'orange'),
  look('harbor-dawn', 'Harbour dawn', 'harbor-dawn', 'fog', 'pearl', 'silver'),
  look('neon-arcade', 'Neon arcade', 'neon-arcade', 'calm', 'neon', 'black'),
  look('mushroom-glade', 'Mushroom glade', 'mushroom-glade', 'fireflies', 'midnight', 'brown-tabby'),
  look('lavender-field', 'Lavender field', 'lavender-field', 'calm', 'crystal', 'siamese'),
  look('rice-terraces', 'Rice terraces', 'rice-terraces', 'leaves', 'glass', 'cow'),
  look('minimal-dunes', 'Quiet dunes', 'minimal-dunes', 'still', 'pearl', 'white'),
];

/** Offered for cursors and the accent. */
export const SWATCHES = ['#ff4f8b', '#ff8f6b', '#ffd27a', '#6ff0b8', '#4fd8e0', '#8fc4ff', '#c79bff', '#ffffff'];

export const applyLook = (l: Look, s: State): Partial<State> => ({
  look: l.id, scene: l.scene, effect: l.effect, material: l.material, cat: { ...s.cat, breed: l.breed },
});

/** A look other than the current one, stepping through the list. */
export const nextLook = (current: string | null): Look => LOOKS[(LOOKS.findIndex((l) => l.id === current) + 1) % LOOKS.length];

interface Size { w: number; h: number }

/** Two columns on the right, because Windows puts the desktop icons on the left. Sizes are those the widgets have. */
function firstWidgets(screen: Size): Placement[] {
  const GAP = 18, EDGE = 24;
  const columns: { width: number; items: [WidgetId, number, number][] }[] = [
    { width: 284, items: [['clock', 233, 128], ['music', 257, 199], ['habits', 284, 143]] },
    { width: 149, items: [['moon', 149, 169], ['countdown', 149, 155], ['water', 149, 173]] },
  ];
  let right = screen.w - EDGE;
  return columns.flatMap(({ width, items }) => {
    let top = EDGE;
    const placed = items.map(([id, w, h]): Placement => {
      const at = { id, x: (right - w) / (screen.w - w), y: top / (screen.h - h) };
      top += h + GAP;
      return at;
    });
    right -= width + GAP;
    return placed;
  });
}

export function defaultState(now = new Date(), screen: Size = { w: 1920, h: 1080 }): State {
  const first = LOOKS[2];
  const nextYear = new Date(now.getFullYear() + 1, 0, 1);
  return {
    version: 2,
    onboarded: false,
    look: first.id, scene: first.scene, effect: first.effect, material: first.material, cursor: null, own: [],
    style: { accent: null, font: 'system', radius: 22, opacity: 1, hour12: false, fahrenheit: false, locked: false, dim: 0, blur: 0, fps: 60, notchOver: 'slim', notchOpens: 'hover' },
    widgets: firstWidgets(screen),
    cat: { breed: first.breed, name: 'Biscuit', mode: 'roam', size: 2, fedAt: 0 },
    parts: { wallpaper: true, widgets: true, dock: false, notch: true, cat: true, lyrics: true, replaceTaskbar: false, autostart: false, clipboard: true, messages: false, search: true, calls: true, games: true, updates: true },
    dockSize: 'medium',
    pinned: [], tasks: [],
    water: { day: '', cups: 0, goal: 8 },
    habits: [{ id: 'move', name: 'Move', days: [] }, { id: 'read', name: 'Read', days: [] }, { id: 'sleep', name: 'Sleep early', days: [] }],
    countdown: { label: 'New year', date: dayOf(nextYear) },
    photos: [], city: '', note: '', later: null, zones: ['Europe/London', 'America/New_York', 'Asia/Tokyo'],
    focus: { minutes: 25, endsAt: null, leftMs: null },
    guard: { on: true, sites: ['TikTok', 'Instagram', 'Facebook', 'Reddit', 'Twitch', 'Netflix'] },
    turbo: false,
  };
}

function dayOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Fill anything missing from a stored state, so older files keep working after an update. */
export function hydrate(saved: Partial<State> | null): State {
  const base = defaultState();
  if (!saved) return base;
  // Version 1 let looks pick a heart cursor nobody asked for.
  const cursor = saved.version === 2 ? saved.cursor ?? null : null;
  return { ...base, ...saved, version: 2, cursor, style: { ...base.style, ...saved.style }, cat: { ...base.cat, ...saved.cat }, parts: { ...base.parts, ...saved.parts }, focus: { ...base.focus, ...saved.focus } };
}
