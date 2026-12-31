import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** The browser preview as one self-contained HTML file. */
const about = '<meta name="claude:search" content="A browser preview of Nook, a Windows desktop customiser: pick a look and the wallpaper, widgets, dock and pixel cat change together. Has a notch with music and lyrics, notes, a drawing board, a week planner and a focus timer. Music and files are samples.">';

export default defineConfig({ plugins: [preact(), viteSingleFile(), { name: 'about', transformIndexHtml: (html) => html.replace('<title>Nook</title>', `<title>Nook preview</title>${about}`) }], build: { target: 'chrome120', outDir: 'dist-preview' } });
