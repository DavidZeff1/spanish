/* Copy the web app into www/ so index.html stays the single source of truth.
   Run via `npm run sync`, which then hands off to `cap sync android`. */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC  = path.resolve(HERE, '..');
const WWW  = path.join(HERE, 'www');

// sw.js is deliberately excluded: Capacitor already serves these files locally,
// so a service worker would only add a second, staler cache layer.
const FILES = ['index.html', 'manifest.webmanifest'];
const DIRS  = ['icons', 'audio'];

fs.rmSync(WWW, { recursive: true, force: true });
fs.mkdirSync(WWW, { recursive: true });

let count = 0;
for (const f of FILES) {
  const from = path.join(SRC, f);
  if (!fs.existsSync(from)) { console.warn('  missing, skipped: ' + f); continue; }
  fs.copyFileSync(from, path.join(WWW, f));
  count++;
}
for (const d of DIRS) {
  const from = path.join(SRC, d);
  if (!fs.existsSync(from)) { console.warn('  missing, skipped: ' + d + '/'); continue; }
  fs.cpSync(from, path.join(WWW, d), { recursive: true });
  count += fs.readdirSync(path.join(WWW, d), { recursive: true })
             .filter(x => !fs.statSync(path.join(WWW, d, x)).isDirectory()).length;
}
const bytes = fs.readdirSync(WWW, { recursive: true })
  .map(f => path.join(WWW, f))
  .filter(f => fs.statSync(f).isFile())
  .reduce((n, f) => n + fs.statSync(f).size, 0);
console.log(`synced ${count} files into www/ (${(bytes / 1048576).toFixed(1)} MB)`);
