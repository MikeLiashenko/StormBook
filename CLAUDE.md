# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repo is

A distribution repo for **StormBook** — a self-contained web app (chat, rooms, voice/video calls, and an in-app currency) for "Погодная Банда" (the Weather Gang). The UI and code comments are in **Russian**; keep that language when editing user-facing strings.

There is no bundler, package manager, lint, or test setup for the web app — plain static HTML with inline `<style>` and `<script>`.

## Layout

- **`index.html`** — a tiny device router, nothing else. It runs before paint and `location.replace()`s to a build based on user-agent: desktop → `StormBookExe.html`, phone/tablet → `StormBookAPK.html`. It has no UI of its own beyond a loading splash.
- **`StormBookExe.html`** / **`StormBookAPK.html`** (~477 KB each) — the actual application, in two builds. **These two files are ~99% identical** (they differ by roughly 65 lines: cursor-tilt vs tap-tilt, touch fixes). A behavior change almost always has to be **made in both**; changing only one silently ships a desktop/mobile divergence.
- **`SQI_System.html`** (~220 KB) — the older single-file version of the app. **Nothing references it anymore** — the router and both build dirs point at the Exe/APK files. Treat it as legacy; do not assume edits here reach users.
- **`electron-build/`** — Electron desktop wrapper. `main.js` loads `StormBookExe.html` and disables the autoplay gate for the `XColliderVideoIcon.mp4` splash.
- **`android-build/`** — Gradle/Java Android wrapper (`MainActivity.java`, a WebView loading the asset copy).
- **`StormBookCpp/`** — an exploratory, incomplete C++ port (`firebase.cpp/h`, `mainwindow.h`). Not wired into any build.
- **`firebase-rules.json`**, **`firebase-rules-strict.json`** — rule sets to paste into the Firebase console. Nothing deploys them from this repo.

## Build assets are copies, not sources

Both wrappers embed a **verbatim copy** of the web app, and the copies in the build dirs are byte-identical to the root files:

- `electron-build/StormBookExe.html` ← copy of root `StormBookExe.html`
- `android-build/app/src/main/assets/StormBookAPK.html` ← copy of root `StormBookAPK.html`

**Always edit the root file, then re-copy into the build dir before packaging.** Editing a copy directly means the change is lost on the next sync and never reaches the web deploy. Both copies are gitignored; the root files are the tracked source. `logo2.png` and `XColliderVideoIcon.mp4` are likewise duplicated into the build dirs.

## Running / developing

Serve the folder statically and open a build file directly (`python -m http.server`, or the `static` config in `.claude/launch.json`). Note that `index.html` immediately redirects, so to test a specific build, request `StormBookExe.html` / `StormBookAPK.html` by name.

All state lives in Firebase, so **a locally-served copy talks to the same live production database** — there is no staging environment. Be deliberate about writes while testing.

## Architecture: shared Firebase backend

The app talks to **one** Firebase Realtime Database directly over the REST API via `fetch` — no Firebase SDK, no build-time config:

```
https://sqisystem-default-rtdb.europe-west1.firebasedatabase.app/
```

`FIREBASE_URL` is used for `/users`, `/chats`, `/rooms`, `/calls`, etc. The pattern throughout is `fetch(\`${FIREBASE_URL}/path.json\`, { method })` with `GET`/`POST`/`PUT`/`PATCH`/`DELETE` — Firebase's `POST` generates push-ids, and records are sorted client-side by a `timestamp` field.

**Security model:** historically the database had no auth rules, meaning anyone could read/write/delete any path via the REST URL. `firebase-rules.json` exists to address this, but **whether it is actually deployed can only be confirmed in the Firebase console** — nothing in this repo enforces or verifies it. Verify there before relying on server-side enforcement, and treat any client-side check as UI-hiding only, never a security boundary.

## Rendering convention: escape before `innerHTML`

Database content is rendered via template-string `innerHTML`, guarded by an **`escapeHtml()` helper** (defined in both build files, with the XSS rationale in a comment above it). Because anyone can write to the shared database, interpolating a DB-sourced value into `innerHTML` **unescaped is a stored-XSS vector**.

When rendering database-sourced content, wrap every interpolated value in `escapeHtml()`, matching the surrounding code:

```js
item.innerHTML = `<div class="hunter-list-name">${escapeHtml(username.toUpperCase())}</div>`;
```

Static, developer-authored strings do not need it. The risk is DB-sourced values.

## Distribution and signing

Built binaries (`*.exe`, `*.apk`, `*.aab`) are distributed via **Google Drive, not GitHub** — GitHub rejects files over 100 MB and `StormBook.exe` is ~180 MB. They are gitignored; do not commit them, and do not hand-edit them (they are packaged output, not source).

**The Android signing keystore (`android-build/stormbook-release.keystore`) must never be committed.** It is gitignored. If it leaks the signing key is compromised; if it is lost, Play Store updates can no longer be signed with the same key — keep a backup outside this repo.

Signing passwords live in `android-build/keystore.properties` (gitignored; `keystore.properties.example` is the committed template). `app/build.gradle` reads them from there — do not inline passwords back into `build.gradle`, which is public.

See `RELEASE_CHECKLIST.md` for the release procedure and `MOBILE_TODO.md` for outstanding mobile work.
