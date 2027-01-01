/** Six Monday-first weeks that hold the month of d. */
export function monthGrid(d: Date): Date[] {
  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => new Date(d.getFullYear(), d.getMonth(), 1 - lead + i));
}

export function yearProgress(d: Date): { day: number; days: number } {
  const utc = (y: number, m: number, date: number) => Date.UTC(y, m, date) / 86_400_000;
  const y = d.getFullYear(), start = utc(y, 0, 1);
  return { day: utc(y, d.getMonth(), d.getDate()) - start + 1, days: utc(y + 1, 0, 1) - start };
}

/** "+9h", "-3.5h" or "same time", from this PC to an IANA zone. */
export function zoneOffset(zone: string, now: Date = new Date()): string {
  const at = (timeZone?: string) => new Date(now.toLocaleString('en-US', { timeZone })).getTime();
  const h = Math.round((at(zone) - at()) / 900_000) / 4;
  return h ? `${h > 0 ? '+' : ''}${h}h` : 'same time';
}
