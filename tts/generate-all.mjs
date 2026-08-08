/*
 * Generate every clip for every voice pack, in parallel.
 *
 *   export ELEVENLABS_API_KEY=sk_...
 *   node tts/generate-all.mjs [--dry-run] [--vocab-only]
 *
 * Writes to spanish/audio/<lang>/<pack>/. Existing files are skipped, so an
 * interrupted run is safe to repeat.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const KEY  = process.env.ELEVENLABS_API_KEY;
const DRY  = process.argv.includes('--dry-run');
const VOCAB_ONLY = process.argv.includes('--vocab-only');
const VOCAB = ['pronoun','question-word','infinitive','helper','complement','fixed-phrase'];

// Hebrew exists in no other model; es/de stay on the mature multilingual one.
const PACKS = [
  { lang:'es', pack:'alejandro', voice:'EUhQA4uAlOPfaFPx1ac3', model:'eleven_multilingual_v2' },
  { lang:'es', pack:'diana',     voice:'irla3teuChAApguKnzms', model:'eleven_multilingual_v2' },
  { lang:'de', pack:'george',    voice:'JBFqnCBsd6RMkjVDRZzb', model:'eleven_multilingual_v2' },
  { lang:'de', pack:'tomas',     voice:'H3SlaMKe61Xu9asSseVc', model:'eleven_multilingual_v2' },
  { lang:'de', pack:'birgit',    voice:'petid4zVzpITlltH2r3L', model:'eleven_multilingual_v2' },
  { lang:'he', pack:'george',    voice:'JBFqnCBsd6RMkjVDRZzb', model:'eleven_v3' },
  { lang:'he', pack:'sarah',     voice:'EXAVITQu4vr4xnSDxMaL', model:'eleven_v3' }
];

if (!KEY) { console.error('ELEVENLABS_API_KEY not set'); process.exit(1); }

const jobs = [];
for (const p of PACKS) {
  const rows = JSON.parse(fs.readFileSync(path.join(HERE, p.lang, 'manifest.json'), 'utf8'));
  const wanted = VOCAB_ONLY ? rows.filter(r => VOCAB.includes(r.cat)) : rows;
  const dir = path.join(HERE, '..', 'audio', p.lang, p.pack);
  fs.mkdirSync(dir, { recursive: true });
  for (const r of wanted) {
    const file = path.join(dir, r.file);
    if (!fs.existsSync(file)) jobs.push({ ...p, text: r.es, file });
  }
}
const chars = jobs.reduce((n, j) => n + j.text.length, 0);
console.log(`${PACKS.length} packs · ${jobs.length} clips to generate · ${chars} characters`);
for (const p of PACKS) {
  const n = jobs.filter(j => j.lang === p.lang && j.pack === p.pack).length;
  console.log(`   ${p.lang}/${p.pack}`.padEnd(18) + `${n} clips  (${p.model})`);
}
if (DRY || !jobs.length) process.exit(0);

let done = 0, failed = [];
const CONCURRENCY = 4;                       // Creator tier allows several in flight

async function one(j) {
  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${j.voice}?output_format=mp3_44100_64`, {
        method:'POST',
        headers:{ 'xi-api-key':KEY, 'Content-Type':'application/json' },
        body: JSON.stringify({ text:j.text, model_id:j.model, language_code:j.lang })
      });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + (await res.text()).slice(0, 100));
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 512) throw new Error('suspiciously small (' + buf.length + ' bytes)');
    fs.writeFileSync(j.file, buf);
  } catch (e) {
    failed.push(`${j.lang}/${j.pack} "${j.text}" :: ${e.message}`);
  }
  if (++done % 100 === 0) console.log(`  ${done}/${jobs.length}`);
}

const queue = jobs.slice();
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (queue.length) await one(queue.shift());
}));

console.log(`\n${done - failed.length} written, ${failed.length} failed`);
if (failed.length) console.log(failed.slice(0, 15).join('\n'));
