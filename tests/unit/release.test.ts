import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { points } from '../../src/ui/Update';

const read = (path: string): string => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const { version } = JSON.parse(read('package.json')) as { version: string };

it('has one version everywhere, or the app would offer itself as an update', () => {
  expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  expect((JSON.parse(read('src-tauri/tauri.conf.json')) as { version: string }).version).toBe(version);
  expect((JSON.parse(read('package-lock.json')) as { version: string }).version).toBe(version);
  for (const file of ['src-tauri/Cargo.toml', 'src-tauri/core/Cargo.toml']) expect(read(file).match(/^version = "(.*)"/m)?.[1], file).toBe(version);
});

it('tells people what is new in this version', () => {
  const notes = execFileSync('node', ['scripts/release-notes.mjs', version], { encoding: 'utf8' });
  expect(points(notes).length).toBeGreaterThan(0);
});

it('shows only the points of the notes, as plain text', () => {
  expect(points('Intro\n- **Fast** and `small`\r\n* second\n\n---\n## More')).toEqual(['Fast and small', 'second']);
});
