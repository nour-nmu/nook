import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** The browser preview as one self-contained HTML file. */
export default defineConfig({ plugins: [preact(), viteSingleFile()], build: { target: 'chrome120', outDir: 'dist-preview' } });
