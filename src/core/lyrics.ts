export interface Line { at: number; text: string }

/** Parse LRC. Handles several timestamps on one line and 2 or 3 digit fractions. */
export function parseLrc(lrc: string): Line[] {
  const lines: Line[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const text = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const [, min, sec, frac = '0'] of stamps) {
      lines.push({ at: Number(min) * 60_000 + Number(sec) * 1000 + Number(frac.padEnd(3, '0')), text });
    }
  }
  return lines.sort((a, b) => a.at - b.at);
}

/** Index of the line being sung, or -1 before the first. */
export function lineAt(lines: Line[], ms: number): number {
  let lo = 0, hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].at <= ms) lo = mid + 1; else hi = mid;
  }
  return lo - 1;
}
