/*
 * Pull every speakable string out of index.html and write per-language word
 * lists + a manifest. Filenames here MUST match slugify() in the app, or the
 * clips won't be found at runtime.
 *
 *   node tts/extract.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML = path.join(HERE, '..', 'index.html');

const src    = fs.readFileSync(HTML, 'utf8');
const start  = src.indexOf('const PERSONS = [');
const end    = src.indexOf('   AUDIO');
const engine = src.slice(start, src.lastIndexOf('/* ====', end));
const M = new Function(engine + `return {
  PERSONS, PREP, VERBS, QWORDS, AUX, CHUNKS, conjugate, gerundOf, participleOf,
  DE_PERSONS, DE_VERBS, DE_QWORDS, DE_AUX, DE_CHUNKS, dePres,
  HE_PERSONS, HE_TPERSON, HE_VERBS, HE_QWORDS, HE_AUX, HE_CHUNKS, HE_FRAMES
};`)();

// identical to slugify() in index.html
const slug = s => s
  .toLowerCase()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const VOCAB = ['pronoun', 'question-word', 'infinitive', 'helper', 'complement', 'fixed-phrase'];

function collect(build) {
  const seen = new Map();
  // `sound` is the string the filename is built from. For Latin scripts it is the
  // word itself; for Hebrew it must be the transliteration, because Hebrew script
  // slugs to an empty string and every clip would collide.
  const add = (text, cat, en = '', sound = null) => {
    text = String(text).trim();
    if (!text || text === '—' || text.includes('/')) return;   // "habe / bin" is two clips, not one
    const key = (sound || text).trim();
    if (!key) return;
    // Dedupe on the filename, not the word. One spelling can be two words with
    // different sounds (עושה is "ose" and "osa"), and one word can be two
    // categories (present "gar" vs past "gar") — both need their own file.
    const file = cat + '-' + slug(key) + '.mp3';
    if (!seen.has(file)) seen.set(file, { text, cat, en, file });
  };
  build(add);
  return [...seen.values()];
}

const LANGS = {
  es: collect(add => {
    const { PERSONS, PREP, VERBS, QWORDS, AUX, CHUNKS, conjugate, gerundOf, participleOf } = M;
    PERSONS.forEach(p => add(p.es, 'pronoun', p.en));
    PREP.forEach((p, i) => add(p, 'pronoun', 'to ' + PERSONS[i].en));
    QWORDS.filter(q => q.id).forEach(q => add(q.es.replace(/[¿…?]/g, ''), 'question-word', q.en));
    VERBS.forEach(v => add(v.inf, 'infinitive', 'to ' + v.en[0]));
    Object.entries(AUX).forEach(([k, f]) => f.forEach((x, i) => add(x, 'helper', k + ' · ' + PERSONS[i].en)));
    VERBS.forEach(v => {
      for (let p = 0; p < 5; p++) {
        add(conjugate(v, 'pres', p), 'present',   v.inf + ' · ' + PERSONS[p].en);
        add(conjugate(v, 'pret', p), 'preterite', v.inf + ' · ' + PERSONS[p].en);
      }
      add(gerundOf(v), 'gerund', v.inf);
      add(participleOf(v), 'participle', v.inf);
    });
    VERBS.forEach(v => v.comps.forEach(c => add(c[0], 'complement', c[1])));
    CHUNKS.forEach(c => add(c[0], 'fixed-phrase', c[1]));
    // frame chips that aren't any verb's complement
    [['ayer', 'yesterday'], ['ahora', 'now']].forEach(([e, n]) => add(e, 'complement', n));
    // glue words that only appear inside an assembled sentence
    [['no', 'not'], ['a', 'to']].forEach(([e, n]) => add(e, 'connector', n));
  }),

  de: collect(add => {
    const { DE_PERSONS, DE_VERBS, DE_QWORDS, DE_AUX, DE_CHUNKS, dePres } = M;
    DE_PERSONS.forEach(p => add(p.es, 'pronoun', p.en));
    DE_QWORDS.filter(q => q.id).forEach(q => add(q.es.replace(/[…?]/g, ''), 'question-word', q.en));
    DE_VERBS.forEach(v => add(v.inf, 'infinitive', 'to ' + v.en[0]));
    Object.entries(DE_AUX).forEach(([k, f]) => f.forEach((x, i) => add(x, 'helper', k + ' · ' + DE_PERSONS[i].en)));
    DE_VERBS.forEach(v => {
      for (let p = 0; p < 6; p++) add(dePres(v, p), 'present', v.inf + ' · ' + DE_PERSONS[p].en);
      add(v.pp, 'participle', v.inf);
    });
    DE_VERBS.forEach(v => v.comps.forEach(c => add(c[0], 'complement', c[1])));
    DE_CHUNKS.forEach(c => add(c[0], 'fixed-phrase', c[1]));
    [['jetzt', 'now'], ['gern', 'gladly']].forEach(([e, n]) => add(e, 'complement', n));
    add('nicht', 'connector', 'not');
    // separable prefixes stand alone at the end of a clause
    [...new Set(DE_VERBS.map(v => v.sep).filter(Boolean))].forEach(x => add(x, 'connector', 'prefix'));
    // negated complements are their own wording (keine Zeit, morgen nicht)
    DE_VERBS.forEach(v => v.comps.forEach(c => { if (c[2]) add(c[2], 'complement', 'not ' + c[1]); }));
  }),

  he: collect(add => {
    const { HE_PERSONS, HE_TPERSON, HE_VERBS, HE_QWORDS, HE_AUX, HE_CHUNKS, HE_FRAMES } = M;
    HE_PERSONS.forEach((p, i) => add(p.es, 'pronoun', p.en, HE_TPERSON[i]));
    HE_QWORDS.filter(q => q.id).forEach(q => add(q.es, 'question-word', q.en, q.t));
    HE_FRAMES.filter(f => !f.aux).forEach(f => add(f.es, 'complement', f.en, f.t));
    Object.values(HE_AUX).forEach(a => a.he.forEach((h, i) => add(h, 'helper', '', a.t[i])));
    HE_VERBS.forEach(v => {
      add(v.inf, 'infinitive', 'to ' + v.en[0], v.tInf);
      v.pres.forEach((h, i) => add(h, 'present', v.tInf, v.tPres[i]));
      v.past.forEach((h, i) => add(h, 'past',    v.tInf, v.tPast[i]));
      v.fut .forEach((h, i) => add(h, 'future',  v.tInf, v.tFut[i]));
      v.comps.forEach(c => add(c[0], 'complement', c[1], c[2]));
    });
    HE_CHUNKS.forEach(c => add(c[0], 'fixed-phrase', c[1], c[2]));
    add('לא', 'connector', 'not', 'lo');
  })
};

console.log('LANG  CATEGORY          COUNT    CHARS');
for (const [id, rows] of Object.entries(LANGS)) {
  const dir = path.join(HERE, id);
  fs.mkdirSync(dir, { recursive: true });

  // a filename collision would silently overwrite one clip with another
  const bySlug = new Map();
  rows.forEach(r => bySlug.set(r.file, (bySlug.get(r.file) || []).concat(r.text)));
  const clash = [...bySlug.entries()].filter(([, v]) => v.length > 1);
  if (clash.length) {
    console.error(`\n!! ${id} filename collisions: ` +
      clash.map(([f, v]) => f + ' <- ' + v.join(' / ')).join('; '));
    process.exitCode = 1;
  }

  const vocab = rows.filter(r => VOCAB.includes(r.cat));
  const rest  = rows.filter(r => !VOCAB.includes(r.cat));
  const w = (n, body) => fs.writeFileSync(path.join(dir, n), body.replace(/\n*$/, '\n'), 'utf8');
  w('01-vocabulary.txt',   vocab.map(r => r.text).join('\n'));
  w('02-conjugations.txt', rest.map(r => r.text).join('\n'));
  w('all-words.txt',       rows.map(r => r.text).join('\n'));
  w('manifest.tsv', ['file\tword\tcategory\tenglish',
    ...rows.map(r => [r.file, r.text, r.cat, r.en].join('\t'))].join('\n'));
  w('manifest.json', JSON.stringify(
    rows.map(r => ({ file: r.file, es: r.text, cat: r.cat, en: r.en })), null, 1));

  const byCat = {};
  rows.forEach(r => { byCat[r.cat] = (byCat[r.cat] || 0) + 1; });
  const chars = a => a.reduce((n, r) => n + r.text.length, 0);
  Object.entries(byCat).sort((a, b) => b[1] - a[1]).forEach(([c, n]) => {
    console.log(id.padEnd(6) + c.padEnd(18) + String(n).padStart(5) +
                String(chars(rows.filter(r => r.cat === c))).padStart(9));
  });
  console.log(id.padEnd(6) + 'VOCABULARY tier'.padEnd(18) + String(vocab.length).padStart(5) + String(chars(vocab)).padStart(9));
  console.log(id.padEnd(6) + 'TOTAL'.padEnd(18) + String(rows.length).padStart(5) + String(chars(rows)).padStart(9));
  console.log('-'.repeat(40));
}
