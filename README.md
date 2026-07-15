# StormBook

A self-contained chat and community app for **«Погодная Банда»** (the Weather Gang), shipped as a website, a Windows desktop app, and an Android app — all from **one HTML file**.

The app's UI is in **Russian**, with English and Ukrainian translations built in. Code comments are Russian; keep that language when editing user-facing strings.

| | |
|---|---|
| **The app** | [`index.html`](index.html) (~477 KB, no build step) |
| **Backend** | Firebase Realtime Database + Firebase Auth |
| **Play package** | `com.xcollider.stormbook.app` |
| **Version** | [`version.json`](version.json) — bumps on every commit; history in [CHANGELOG.md](CHANGELOG.md) |

## What it does

- **Accounts** — register/login by hunter callsign, backed by Firebase Auth.
- **Direct chats** between hunters, with photo upload (EXIF handled client-side).
- **Rooms** — groups and channels, with membership.
- **In-app currency** (⚡) — balance, market trading, shop cases with a roulette, inventory.
- **Tournaments**, **diaries**, and an **events board**.
- **Moderation** — reports, bans, and an admin panel (enforced by server-side rules, not just hidden UI).
- **i18n** — Russian, English, Ukrainian.

> There is **no voice/video calling**. It existed in the retired `SQI_System.html` (via Jitsi) and is not part of the current app.

## Quick start

No package manager, bundler, linter, or test setup — `index.html` is plain static HTML with inline `<style>` and `<script>`.

```bash
# From the repo root — serve the folder and open index.html
python -m http.server 8123
```

> ⚠️ **All state lives in one production Firebase database.** There is no staging environment, so a locally-served copy talks to the **live** data. Be deliberate about writes while testing.

Enable the git hooks **once per machine** (they bump the version and write the changelog on every commit):

```bash
git config core.hooksPath .githooks
```

## Repo map

```
index.html              ← THE APP. The only copy. Web, Electron and Android all load this.
version.json            ← single source of truth for the version
version.mjs             ← bump / check the version
changelog.mjs           ← write / rebuild CHANGELOG.md
sync-assets.mjs         ← copy root assets into the build dirs
.githooks/              ← pre-commit (version) + post-commit (changelog)

electron-build/         ← Windows wrapper (main.js loads index.html)
android-build/          ← Android wrapper (WebView loads file:///android_asset/index.html)
StormBookCpp/           ← exploratory, incomplete C++ port. Not wired into any build.

firebase-rules.json         ← lenient ruleset (reads open)
firebase-rules-strict.json  ← the ruleset that is actually deployed
```

## Building

Both wrappers embed a **generated copy** of `index.html`. Always edit the root file — never a copy inside a build dir; it is overwritten on the next build.

**Windows (Electron)** — syncs assets automatically via `prebuild`:

```bash
cd electron-build
npm install
npm start          # run it
npm run build      # → StormBook-Setup-<version>.exe, StormBook-<version>-portable.exe
```

Artifacts go to **`dist/`** in the repo root (gitignored).

**Android** — Gradle copies the assets itself, so no Node is needed:

```bash
cd android-build
./gradlew assembleRelease   # → StormBook-<version>-release.apk
./gradlew bundleRelease     # → StormBook-<version>-release.aab  (this is what Play wants)
```

> On Windows **PowerShell**, `./gradlew` isn't recognized — use the batch script instead:
> ```powershell
> cd android-build
> .\gradlew.bat bundleRelease
> ```

Requires `android-build/local.properties` (`sdk.dir=…`) and, for signing, `keystore.properties` — copy [`keystore.properties.example`](android-build/keystore.properties.example) and fill it in. Neither is committed.

The repo path contains Cyrillic (`…/Документы/…`), which AGP rejects by default. `android.overridePathCheck=true` in [`gradle.properties`](android-build/gradle.properties) lifts that — safe here because there's no NDK/native code, and verified to produce artifacts identical to an ASCII-path build. Re-check it if you ever add native code or enable `minifyEnabled`. See [ARCHITECTURE.md](ARCHITECTURE.md#9-known-constraints).

### Where the artifacts go

Everything builds into **`dist/`** in the repo root — one folder with everything you upload to Drive:

```
dist/
  StormBook-Setup-<version>.exe        ← installer   (electron-builder)
  StormBook-<version>-portable.exe     ← portable    (electron-builder)
  StormBook-<version>-release.apk      ← sideload    (Gradle copyToDist)
  StormBook-<version>-release.aab      ← Google Play (Gradle copyToDist)
```

Build output is **workspace-relative on purpose** — don't point it back outside the project.

> ⚠️ While the repo still lives in OneDrive, a full build syncs ~280 MB of `dist/` (`StormBook.exe` alone is ~173 MB) plus ~70 MB of Gradle `build/`. Git ignores them; **OneDrive doesn't read `.gitignore`**. Moving the repo out of OneDrive is the fix.

## Versioning

`MAJOR.MINOR.PATCH`, where **`PATCH` is the commit number** — so the version rises on every commit and can't be forgotten. `MAJOR`/`MINOR` are edited by hand in `version.json`.

All of these run from the **repo root** (not `electron-build/` or `android-build/`):

```bash
node version.mjs            # print
node version.mjs --check    # verify version.json, commit count and consumers agree
node changelog.mjs --check  # verify the current version has a changelog entry
node sync-assets.mjs --check # verify build-dir copies match the root files
```

The version reaches artifact **filenames** and file **attributes** (`versionName`/`versionCode` on Android, FileVersion on Windows) automatically.

## Distribution

Binaries are handed out via **Google Drive, not GitHub** (GitHub rejects files over 100 MB; `StormBook.exe` is ~180 MB). They're gitignored — don't commit them.

The Play build (`com.xcollider.stormbook.app`) is a **different app** from the Drive APK (`com.weathergang.stormbook`). They install side by side and don't update each other. Accounts live in Firebase Auth, so a user just uninstalls the old one and signs back in.

## Documentation

| File | What it covers |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | How the whole thing works and why — read this before changing anything structural |
| [CLAUDE.md](CLAUDE.md) | Working rules for Claude Code (and a decent summary for humans) |
| [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) | Step-by-step release procedure |
| [MOBILE_TODO.md](MOBILE_TODO.md) | Outstanding mobile work |
| [CHANGELOG.md](CHANGELOG.md) | One entry per version, written automatically |

## Security in one line

The database is **not** open: the strict rules are deployed, every write carries a Firebase Auth token, and every database-sourced string is escaped before it reaches `innerHTML`. Details and the re-verification command are in [ARCHITECTURE.md](ARCHITECTURE.md#security-model).
