/** Dot-matrix digits, 5x7 per glyph. */
const FONT: Record<string, string[]> = {
  '0': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ':': ['0', '0', '1', '0', '1', '0', '0'],
  '-': ['000', '000', '000', '111', '000', '000', '000'],
};

export function Dots({ text, height, ghost = false }: { text: string; height: number; ghost?: boolean }) {
  let x = 0;
  const on: string[] = [];
  const off: string[] = [];
  for (const ch of text) {
    const rows = FONT[ch];
    if (!rows) continue;
    rows.forEach((row, y) => [...row].forEach((bit, i) => {
      (bit === '1' ? on : off).push(`M${x + i + 0.08} ${y + 0.5}a.42 .42 0 1 0 .84 0a.42 .42 0 1 0 -.84 0`);
    }));
    x += rows[0].length + 1;
  }
  const width = Math.max(1, x - 1);
  return (
    <svg class="dots" viewBox={`0 0 ${width} 7`} height={height} width={(height * width) / 7} role="img" aria-label={text}>
      {ghost && <path d={off.join('')} fill="currentColor" opacity="0.12" />}
      <path d={on.join('')} fill="currentColor" />
    </svg>
  );
}
