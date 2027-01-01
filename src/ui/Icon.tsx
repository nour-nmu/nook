const PATHS = {
  music: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  volume: 'M4 10v4h3l5 4V6L7 10H4ZM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  mute: 'M4 10v4h3l5 4V6L7 10H4ZM16 10l5 5M21 10l-5 5',
  timer: 'M12 21a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15ZM12 10v4M10 3h4',
  tasks: 'M4 6l1.5 1.5L8 5M4 13l1.5 1.5L8 12M4 20l1.5 1.5L8 19M12 6.5h8M12 13.5h8M12 20.5h8',
  grid: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z',
  play: 'M8 5v14l11-7z', pause: 'M8 5v14M16 5v14', next: 'M6 5v14l9-7zM18 5v14', prev: 'M18 5v14l-9-7zM6 5v14',
  heart: 'M12 20S4 15 4 9.5A4.2 4.2 0 0 1 12 7.500a4.2 4.2 0 0 1 8 2C20 15 12 20 12 20Z',
  palette: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2-.8-1.6.2-3 2-3H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10ZM7.5 12v.01M9.5 7.800v.01M14.5 7.800v.01',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  close: 'M6 6l12 12M18 6L6 18', min: 'M6 12h12', max: 'M6 6h12v12H6z', plus: 'M12 5v14M5 12h14', check: 'M5 12.500l4.5 4.500L19 7.5',
  start: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z',
  cursor: 'M6 4l12 7-5.5 1.500L10 18z', pen: 'M4 20l1-4L16 5l3 3L8 19z', text: 'M5 7V5h14v2M12 5v14M9.5 19h5', note: 'M5 5h14v9l-5 5H5zM14 19v-5h5',
  arrow: 'M6 18L18 6M9 6h9v9', box: 'M5 5h14v14H5z', circle: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z', eraser: 'M8 19l-4-4L14 5l6 6-8 8zM9 10l6 6', undo: 'M9 14L4 9l5-5M4 9h9a6 6 0 0 1 0 12h-3',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', left: 'M14 6l-6 6 6 6', right: 'M10 6l6 6-6 6', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM16.5 16.500L21 21',
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM6 11a6 6 0 0 0 12 0M12 17v4',
  folder: 'M4 6h6l2 2h8v11H4z', picture: 'M4 5h16v14H4zM4 16l5-5 5 5 2-2 4 4M15 9v.01', clip: 'M8 5H6v16h12V5h-2M9 3h6v4H9z', phone: 'M6 3h4l1 5-2.5 2a12 12 0 0 0 5.5 5.500L16 13l5 1v4c0 2-2 3-4 3C9 20 4 14 3 7c0-2 1-4 3-4Z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.500M17.5 17.500L19 19M19 5l-1.5 1.500M6.5 17.500L5 19', night: 'M19 14.500A8 8 0 0 1 9.5 5a8 8 0 1 0 9.5 9.500Z',
  record: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  power: 'M12 4v8M7 6.500a7.5 7.5 0 1 0 10 0', reset: 'M4 12a8 8 0 1 0 2.5-5.800M4 4v4h4',
} as const;
export type IconName = keyof typeof PATHS;
const FILLED = new Set<IconName>(['play', 'pause', 'next', 'prev', 'start']);

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={FILLED.has(name) ? 'currentColor' : 'none'} stroke="currentColor"
      stroke-width={name === 'pause' ? 4 : 1.8} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
