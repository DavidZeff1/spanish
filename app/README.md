# Armar — Android build

Capacitor wrapper around the sentence builder. The web app in `../index.html`
stays the single source of truth; `npm run sync` copies it in.

Everything runs offline: the 188 German audio clips ship inside the APK, and
speech uses Android's own TTS engine rather than the browser's.

---

## Before your first build

**Install Android Studio.** It brings the SDK, the emulator and its own JDK.

> **On the Java version.** The project compiles to Java 21 bytecode (Gradle
> 8.11.1, AGP 8.7.2). Gradle only *officially* supports up to JDK 23, and this
> machine has nothing older than 25 — including Android Studio's bundled JBR.
> That combination was expected to fail and **does not**: the build succeeds on
> JDK 25.0.2. If a future Gradle or AGP bump breaks it, the fix is to install a
> JDK 21 and point at it, not to downgrade anything:
>
> ```sh
> export JAVA_HOME=$(/usr/libexec/java_home -v 21)
> ```

Then, once:

```sh
cd app
npm install
npm run sync          # copies the web app into www/, then into the Android project
npm run open          # opens Android Studio
```

Press ▶ in Android Studio to run on a device or emulator.

**"No target device found"** means exactly that — no phone plugged in and no
emulator created. Building does not need one; running does. See below.

### Getting it onto something

*A real phone is the better test*, because emulator images frequently ship
without text-to-speech voice data, and a mute emulator looks identical to a
broken `<queries>` declaration.

```sh
# phone: enable Developer options -> USB debugging, plug in, then
$ANDROID_HOME/platform-tools/adb devices     # confirm it appears
$ANDROID_HOME/platform-tools/adb install -r ../armar-debug.apk
```

Or copy `armar-debug.apk` to the phone any way you like and tap it (allow
installing from unknown sources).

*Emulator*, if you have no phone: Android Studio → **Device Manager** → **Create
Device** → pick a phone → download a system image (~1.5 GB). Then check
Settings → Accessibility → Text-to-speech before blaming the app for silence.

## The everyday loop

After editing `../index.html`, or regenerating audio clips:

```sh
npm run sync
```

That refreshes `www/` and pushes it into `android/app/src/main/assets/public/`.
No need to touch the Java side.

## Release build

**Already set up.** The keystore exists, Gradle is wired to it, and
`bundleRelease` produces a signed bundle:

```sh
cd android && ./gradlew bundleRelease
# -> android/app/build/outputs/bundle/release/app-release.aab   (~36 MB, signed)
```

Signing values come from Gradle properties in `~/.gradle/gradle.properties`
(`ARMAR_STORE_FILE`, `ARMAR_STORE_PASSWORD`, `ARMAR_KEY_ALIAS`,
`ARMAR_KEY_PASSWORD`) — deliberately outside the repository, so the credentials
cannot be committed. Without them the build still succeeds but prints
`WARNING: no ARMAR_STORE_FILE property` and produces an **unsigned** bundle that
Play rejects.

> **Back up `armar-release.keystore` and its password.** They are recorded in
> `../KEYSTORE-BACKUP-ME.txt` (gitignored). Lose either and you can never update
> the listing — you would have to publish a new app under a new package name and
> lose every install and review.

### Why the JDK is pinned

`android/gradle.properties` sets `org.gradle.java.home` to a JDK 21 in
`~/.jdks/`. This is not optional: Gradle 8.11's bundled Groovy **cannot compile
build scripts under JDK 25** ("unsupported class file major version 69"), and
both your system JDK and Android Studio's bundled one are 25. Earlier builds
only worked because the compiled script was cached — the moment you edit
`build.gradle`, which every `versionCode` bump requires, it fails.

If you ever move the project to another machine, install a JDK 21 there and
update that path.

### Every upload needs a higher versionCode

Edit `android/app/build.gradle`, bump `versionCode` (an integer), optionally
`versionName` (the human-facing string), rebuild.

## Play Store checklist

| | |
|---|---|
| Developer account | $25, one-time, at play.google.com/console |
| App bundle | the `.aab` above — Play no longer accepts APKs for new apps |
| Icon | 512×512 PNG — use `../icons/icon-512.png` |
| Feature graphic | 1024×500 PNG — needs making |
| Screenshots | at least 2 phone shots; take them from the emulator |
| Short description | 80 characters |
| Full description | 4000 characters |
| Privacy policy | a public URL is **required**, even though this app collects nothing |
| Content rating | fill in the questionnaire — this will rate as Everyone |
| Data safety | declare "no data collected"; it is true, nothing leaves the device |
| Target audience | education, general audience |

**Version bumps.** Every upload needs a higher `versionCode` in
`android/app/build.gradle`. `versionName` is the human-facing string.

**Policy note.** Play rejects apps that are only a thin webview of a website.
This one bundles offline content, 188 audio files and real interactivity, so it
should clear the minimum-functionality bar — but that is a reviewer's judgement,
not a guarantee.

---

## Things that are easy to break

**`<queries>` in AndroidManifest.xml.** Android 11+ hides other apps by default,
so without the `TTS_SERVICE` intent query the device's speech engine is
invisible and the app installs fine and then says nothing at all. It is already
in the manifest — don't remove it, and don't let a Capacitor upgrade overwrite it.

**Regenerating the native project.** `npx cap add android` after deleting
`android/` will wipe the manifest edit and the launcher icons. If you ever do
that, re-apply both.

**Audio paths.** Clips are found by deriving the filename from the word itself
(`audio/<lang>/<category>-<slug>.mp3`). The slug rules in `../index.html` and
`../tts/extract.mjs` must stay identical or nothing resolves. There is a test
for exactly this — see the parity check in the project notes.

**The voice picker disappears here, deliberately.** On the web it lists browser
voices; in the packaged app Android's own TTS settings govern the voice, so the
control hides itself rather than lying about what it controls.

## Build status

`./gradlew assembleDebug` **succeeds** (verified 2026-08-08, Gradle 8.11.1 on
Android Studio's bundled JDK 25 — the officially-unsupported combination works).
The resulting APK is 5.2 MB and contains all 188 audio clips, the web app and
the `<queries>` TTS declaration.

Command-line build, if you prefer it to the IDE:

```sh
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
export ANDROID_HOME="$HOME/Library/Android/sdk"
cd android && ./gradlew assembleDebug
```

**Installed and launched** on a Xiaomi 17T (HyperOS), sideloaded from a debug
APK. What remains unconfirmed is narrower than it was: whether speech actually
comes out. Two independent paths, and they fail for different reasons:

| what you tap | uses | if silent, suspect |
|---|---|---|
| German ACTION chips | the 188 bundled mp3s | asset packaging or the audio path |
| ▶ button, tables, Spanish, Hebrew | Android's TTS engine | the `<queries>` declaration, or missing voice data |

### A trap worth remembering

The launcher icons were originally written into directories named
`mipmap-xxhdpi 324`, which fails the build with *"Invalid resource directory
name"*. Cause: `set -- $pair` does not word-split in **zsh** the way it does in
bash, so the density and pixel size stayed glued together. If you script icon
generation, pass values as function arguments rather than relying on word
splitting — and verify icons by comparing file *contents*, not dimensions,
because Capacitor's placeholders are exactly the same sizes as real ones.
