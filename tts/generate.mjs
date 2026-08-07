#!/usr/bin/env node
/*
 * Generate one mp3 per Spanish string via the ElevenLabs API.
 *
 *   export ELEVENLABS_API_KEY=sk_...
 *   node tts/generate.mjs --list-voices                    # find a voice id
 *   node tts/generate.mjs --lang es --voice <id>           # Spanish vocabulary clips
 *   node tts/generate.mjs --lang de --voice <id>           # German vocabulary clips
 *   node tts/generate.mjs --lang es --voice <id> --all     # + every conjugated form
 *
 * Writes to spanish/audio/<lang>/. Already-present files are skipped, so a
 * failed or interrupted run is safe to repeat — it picks up where it stopped.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const HERE     = path.dirname(fileURLToPath(import.meta.url));
const argv0    = process.argv.slice(2);
const LANG     = (argv0.indexOf('--lang') > -1 ? argv0[argv0.indexOf('--lang') + 1] : 'es');
if (!['es', 'de'].includes(LANG)) { console.error('--lang must be es or de'); process.exit(1); }
const MANIFEST = path.join(HERE, LANG, 'manifest.json');
const OUTDIR   = path.join(HERE, '..', 'audio', LANG);
const MODEL    = process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2';
const KEY      = process.env.ELEVENLABS_API_KEY;

const argv     = process.argv.slice(2);
const arg      = n => { const i = argv.indexOf(n); return i > -1 ? argv[i + 1] : null; };
const VOICE    = arg('--voice');
const ALL      = argv.includes('--all');
const DRY      = argv.includes('--dry-run');

// isolated clips are right for these; sentences use the browser voice instead
const VOCAB = ['pronoun', 'question-word', 'infinitive', 'helper', 'complement', 'fixed-phrase'];

if (!KEY) {
  console.error('Set ELEVENLABS_API_KEY first:  export ELEVENLABS_API_KEY=sk_...');
  process.exit(1);
}

if (argv.includes('--list-voices')) {
  const res = await fetch('https://api.elevenlabs.io/v2/voices?page_size=100',
    { headers: { 'xi-api-key': KEY } });
  if (!res.ok) { console.error('voices: HTTP ' + res.status, await res.text()); process.exit(1); }
  const { voices = [] } = await res.json();
  console.log('Voices on your account (any multilingual voice speaks Spanish):\n');
  for (const v of voices) {
    const langs = (v.verified_languages || []).map(l => l.language).join(',');
    console.log(v.voice_id.padEnd(24) + (v.name || '').padEnd(22) + (langs || v.labels?.accent || ''));
  }
  process.exit(0);
}

if (!VOICE) {
  console.error('Pass --voice <id>.  Run with --list-voices to see your options.');
  process.exit(1);
}

const rows  = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const queue = ALL ? rows : rows.filter(r => VOCAB.includes(r.cat));
fs.mkdirSync(OUTDIR, { recursive: true });

const todo = queue.filter(r => !fs.existsSync(path.join(OUTDIR, r.file)));
const chars = todo.reduce((n, r) => n + r.es.length, 0);
console.log(`[${LANG}] ${queue.length} clips requested · ${queue.length - todo.length} already on disk · ` +
            `${todo.length} to generate · ${chars} characters`);
if (DRY || !todo.length) process.exit(0);

let ok = 0, failed = [];
for (const [i, r] of todo.entries()) {
  const label = `[${String(i + 1).padStart(3)}/${todo.length}] ${r.es}`;
  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_64`, {
        method: 'POST',
        headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: r.es,
          model_id: MODEL,
          language_code: LANG,
          voice_settings: { stability: 0.5, similarity_boost: 0.75 }
        })
      });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text()).slice(0, 160));
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 512) throw new Error('suspiciously small response (' + buf.length + ' bytes)');
    fs.writeFileSync(path.join(OUTDIR, r.file), buf);
    ok++;
    console.log(label + ' -> ' + r.file);
  } catch (e) {
    failed.push({ es: r.es, why: e.message });
    console.log(label + ' -- FAILED: ' + e.message);
  }
  await new Promise(r => setTimeout(r, 220)); // stay well under the rate limit
}

console.log(`\n${ok} written to ${path.resolve(OUTDIR)}`);
if (failed.length) {
  console.log(`${failed.length} failed — rerun the same command to retry just those:`);
  failed.slice(0, 20).forEach(f => console.log('  ' + f.es + ' :: ' + f.why));
}
