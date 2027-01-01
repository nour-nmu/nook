// Prints the points of one version from CHANGELOG.md: node scripts/release-notes.mjs 1.2.3
import { readFileSync } from 'node:fs';

const version = process.argv[2];
const section = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8').split(/^## /m).find((s) => s.split(/\r?\n/)[0].trim() === version);
const notes = section?.split(/\r?\n/).slice(1).join('\n').trim();
if (!notes) throw new Error(`CHANGELOG.md says nothing about ${version}`);
console.log(notes);
