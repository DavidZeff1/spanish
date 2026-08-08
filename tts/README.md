# Audio pipeline

The app speaks without any of this: every word and sentence falls back to the
browser's built-in voice. Recorded clips are a **drop-in quality upgrade** for
isolated words — put the files in place and the app picks them up with no code
change. Sentences always use the browser voice, on purpose (see below).

## 1. Extract the word lists

```sh
node tts/extract.mjs
```

Reads `index.html` — the single source of truth — and writes per language:

```
tts/es/  01-vocabulary.txt  02-conjugations.txt  all-words.txt  manifest.json  manifest.tsv
tts/de/  …same…
```

| | vocabulary tier | everything |
|---|---|---|
| Spanish | 231 clips · 1,813 chars | 719 clips · 4,993 chars |
| German | 201 clips · 1,600 chars | 370 clips · 2,673 chars |

The vocabulary tier is the one worth recording: pronouns, question words,
infinitives, helpers, complement phrases and fixed phrases. Both tiers for both
languages come to 7,666 characters — inside ElevenLabs' 10k/month free tier.

The extractor **fails loudly on filename collisions**. This matters: accents and
umlauts are meaning-bearing, and naive slugging collapses `hablo`/`habló` and
`müsst`/`musst` onto one file. Categories prefix the filename and umlauts
transliterate (`ä→ae`) to keep them apart.

## 2. Generate the clips

```sh
export ELEVENLABS_API_KEY=sk_...
node tts/generate.mjs --list-voices              # find a voice id
node tts/generate.mjs --lang es --voice <id>     # Spanish vocabulary
node tts/generate.mjs --lang de --voice <id>     # German vocabulary
node tts/generate.mjs --lang es --voice <id> --all   # + every conjugated form
```

One request per string, written to `audio/es/` and `audio/de/`. Existing files
are skipped, so an interrupted run is safe to repeat. Add `--dry-run` to see the
count and character cost without spending anything.

**Don't generate one long file and split it.** Silence detection fails worst on
exactly the short function words you most need, and you'd be hand-checking
hundreds of cut points.

## 3. That's it

No wiring step. The app derives each filename from the word itself:

```
audio/<lang>/<pack>/<category>-<slug>.mp3
```

`<pack>` is a recorded voice — several can coexist, and the in-app **Voice** menu
lists them alongside the device's own synthesised voices. Picking a recorded pack
plays real recordings for every word; picking a device voice synthesises
everything. Sentences always use a device voice regardless (see below).

A missing file falls back to the device voice. After eight misses with nothing
ever loading, the app stops probing for that language — but one success disables
that giveup, so a partly-filled pack still serves what it has.

**Hebrew names its files from the transliteration**, because Hebrew script
contains no `[a-z0-9]` and would slug every word to the same empty string. The
mapping lives in `HE_SOUND` in `index.html` and is mirrored here; the parity test
checks the two agree.

### Adding another voice

1. Add it to `PACKS` in `tts/generate-all.mjs` with its ElevenLabs voice id.
2. Add it to `CLIPS` in `index.html` so the picker offers it.
3. `node tts/generate-all.mjs` — existing files are skipped, so only the new
   pack is generated.

Hebrew must use `eleven_v3`; it is the only model of theirs that supports the
language. Spanish and German use `eleven_multilingual_v2`.

## Why sentences aren't spliced

Stitching word clips into a sentence sounds wrong in both languages, for
structural reasons no amount of editing fixes:

- **Sinalefa (Spanish)** — vowels merge across word boundaries. *Voy a comer
  algo* is four words with three merge points.
- **Citation intonation (both)** — a word recorded alone carries a falling,
  end-of-utterance pitch. Chain eight and every word sounds like a full stop.
- **Spirantization (Spanish)** — `b/d/g` soften between vowels *across* word
  boundaries: the `d` in *la casa de Juan* is soft, but hard in isolation.
- **The bracket (German)** — the prosody of *Ich habe etwas gegessen* spans the
  whole clause; the two verb halves are intonationally linked across it.

So: clips for isolated words, where citation form is exactly what a learner
wants. Browser speech for sentences, where the contour has to run end to end.
