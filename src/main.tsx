import { render } from 'preact';
import './styles/app.css';
import { startDesk } from './core/desk';
import { isTauri, setBackend } from './core/backend';
import { startMusic } from './core/music';
import { startStore } from './core/store';
import { startTheme } from './ui/theme';

async function boot(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;
  let label = 'preview';
  let onWindow: Parameters<typeof import('./core/backend.mock').mockBackend>[0] = () => {};
  if (isTauri) {
    const { tauriBackend } = await import('./core/backend.tauri');
    label = (await import('@tauri-apps/api/webviewWindow')).getCurrentWebviewWindow().label;
    setBackend(await tauriBackend());
  } else {
    const { mockBackend } = await import('./core/backend.mock');
    setBackend(mockBackend((a) => onWindow(a)));
  }
  document.documentElement.dataset.surface = label;
  await startStore();
  startTheme();
  if (label !== 'wallpaper') startDesk();
  if (label !== 'wallpaper') startMusic();

  switch (label) {
    case 'wallpaper': { const { Wallpaper } = await import('./surfaces/Wallpaper'); render(<Wallpaper />, root); break; }
    case 'desktop': { const { Desktop } = await import('./surfaces/Desktop'); render(<Desktop />, root); break; }
    case 'overlay': { const { Overlay } = await import('./surfaces/Overlay'); render(<Overlay />, root); break; }
    case 'search': { const { Search } = await import('./surfaces/Search'); render(<Search />, root); break; }
    case 'main': { const { Main } = await import('./surfaces/Main'); render(<Main />, root); break; }
    default: { const p = await import('./surfaces/Preview'); onWindow = p.onPreviewWindow; render(<p.Preview />, root); }
  }
}

boot().catch((e) => { console.error(e); document.getElementById('app')!.textContent = 'Nook could not start. Please restart it.'; });
