import { backend } from './backend';
import { patch, state } from './store';
import type { Cursor, ShapeId } from './types';

const SIDE = 128;
/** Outlines in a 24 unit box, and where the click lands. */
const SHAPE: Record<ShapeId, { path: string; hot: [number, number] }> = {
  arrow: { path: 'M3 2.500 20 11.500 12.600 13.600 9.200 20.800Z', hot: [0.13, 0.11] },
  heart: { path: 'M12 21S3 15.500 3 9A4.800 4.800 0 0 1 12 6.300 4.800 4.800 0 0 1 21 9C21 15.500 12 21 12 21Z', hot: [0.5, 0.5] },
  star: { path: 'M12 2 14.900 8.600 22 9.300 16.600 14 18.200 21 12 17.300 5.800 21 7.400 14 2 9.300 9.100 8.600Z', hot: [0.5, 0.09] },
  paw: { path: 'M12 11C15.600 11 18.600 14.600 18.600 17.600 18.600 20.600 15 20.800 12 20.800S5.400 20.600 5.400 17.600C5.400 14.600 8.400 11 12 11ZM6.400 12.400A2.300 2.900 0 1 1 1.800 12.400 2.300 2.900 0 1 1 6.400 12.400ZM22.200 12.400A2.300 2.900 0 1 1 17.600 12.400 2.300 2.900 0 1 1 22.200 12.400ZM11.200 6.200A2.400 3.200 0 1 1 6.400 6.200 2.400 3.200 0 1 1 11.200 6.200ZM17.600 6.200A2.400 3.200 0 1 1 12.800 6.200 2.400 3.200 0 1 1 17.600 6.200Z', hot: [0.5, 0.14] },
  moon: { path: 'M4 3A9.500 9.500 0 1 0 20.500 14.500 9 9 0 0 1 4 3Z', hot: [0.17, 0.13] },
  drop: { path: 'M3 3C11 3.600 20.600 7.400 20.600 14A6.800 6.800 0 0 1 13.800 20.800C7.200 20.800 3.600 11 3 3Z', hot: [0.13, 0.13] },
  dot: { path: 'M19 12A7 7 0 1 1 5 12 7 7 0 1 1 19 12Z', hot: [0.5, 0.5] },
  ring: { path: 'M20 12A8 8 0 1 1 4 12 8 8 0 1 1 20 12ZM16 12A4 4 0 1 0 8 12 4 4 0 1 0 16 12Z', hot: [0.5, 0.5] },
};
export const shapePath = (id: ShapeId): string => SHAPE[id].path;

const canvas = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = c.height = SIDE;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('This picture cannot be read');
  return [c, ctx];
};
const png = (c: HTMLCanvasElement): Promise<ArrayBuffer> => new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b.arrayBuffer()) : fail(new Error('This picture cannot be read')))));

async function use(bytes: ArrayBuffer, ext: string, rest: Omit<Cursor, 'file'>): Promise<void> {
  const before = state.value.cursor;
  patch({ cursor: { ...rest, file: await backend().mediaSave(bytes, ext) } });
  if (before) backend().mediaDelete(before.file).catch(console.warn);
}

export async function useShape(shape: ShapeId, color: string): Promise<void> {
  const [c, g] = canvas(), { path, hot } = SHAPE[shape], p = new Path2D(path);
  g.scale(SIDE / 24, SIDE / 24);
  g.lineJoin = 'round';
  g.lineWidth = 2; g.strokeStyle = 'rgb(0 0 0 / .45)'; g.stroke(p);
  g.lineWidth = 1.3; g.strokeStyle = '#fff'; g.stroke(p);
  g.fillStyle = color; g.fill(p, 'evenodd');
  await use(await png(c), 'png', { size: state.value.cursor?.size ?? 32, hotX: hot[0], hotY: hot[1], shape, color });
}

/** A .cur or .ani file as it is, or any picture scaled to fit. Throws a readable message. */
export async function useCursorFile(file: File): Promise<void> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const size = state.value.cursor?.size ?? 32;
  if (ext === 'cur' || ext === 'ani') return use(await file.arrayBuffer(), ext, { size, hotX: 0, hotY: 0 });
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('Use a picture, a .cur or an .ani file'); });
  const [c, g] = canvas(), k = SIDE / Math.max(bmp.width, bmp.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, bmp.width * k, bmp.height * k);
  bmp.close();
  await use(await png(c), 'png', { size, hotX: 0.02, hotY: 0.02 });
}

export const setCursor = (c: Partial<Cursor>): void => { if (state.value.cursor) patch({ cursor: { ...state.value.cursor, ...c } }); };
export function clearCursor(): void {
  const before = state.value.cursor;
  patch({ cursor: null });
  if (before) backend().mediaDelete(before.file).catch(console.warn);
}
