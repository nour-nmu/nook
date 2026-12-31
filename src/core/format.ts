const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];
export function bytes(n: number): string {
  const u = Math.min(UNITS.length - 1, n > 0 ? Math.floor(Math.log2(n) / 10) : 0);
  const v = n / 1024 ** u;
  return `${u && v < 100 ? v.toFixed(1) : Math.round(v)} ${UNITS[u]}`;
}
