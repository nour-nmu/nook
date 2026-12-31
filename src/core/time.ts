export const dayKey = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const clockText = (ms: number): string => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

export const trackTime = (ms: number): string => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

/** Monday to Sunday of the week containing d. */
export function weekOf(d: Date = new Date()): Date[] {
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
}

/** Whole calendar days from today until a YYYY-MM-DD date; negative once it has passed. NaN for a bad date. */
export function daysUntil(date: string, now: Date = new Date()): number {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
}

const SYNODIC = 29.530588853;
const KNOWN_NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
const PHASES = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];

/** phase: 0 new, 0.5 full. Mean-lunation estimate, good to about half a day. */
export function moon(now: Date = new Date()): { phase: number; name: string; daysToFull: number } {
  const age = (((now.getTime() - KNOWN_NEW_MOON) / 86_400_000) % SYNODIC + SYNODIC) % SYNODIC;
  const phase = age / SYNODIC;
  return {
    phase,
    name: PHASES[Math.round(phase * 8) % 8],
    daysToFull: Math.round((((0.5 - phase) + 1) % 1) * SYNODIC),
  };
}
