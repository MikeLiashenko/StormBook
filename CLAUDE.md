# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repo is

A distribution repo for **StormBook** — a self-contained web app (chat, rooms, voice/video calls, and an in-app currency) for "Погодная Банда" (the Weather Gang). The UI and code comments are in **Russian**; keep that language when editing user-facing strings.

Two distinct HTML files, no build step:

- **`index.html`** — the public download/landing page (deployed standalone). Has a "Доска Ивентов" (Events Board) modal backed by Firebase, with a client-side admin mode for posting events. The download buttons link to Google Drive; "основной сайт" links to `https://sqisystem.netlify.app/`.
- **`SQI_System.html`** — the actual StormBook application (~2700 lines): user accounts, direct chats, rooms, Jitsi voice/video calls, EXIF handling, and a coin/balance economy. This is the source that `sqisystem.netlify.app` serves and that the packaged binaries wrap.

The binaries are packaged builds of the web app, not separately maintained source — do not hand-edit them:
- `StormBook.exe` (~180 MB) and `StormBook 1.0.0.exe` (~70 MB installer) — desktop wrappers
- `StormBook.apk` (~5 MB) — Android build

## Running / developing

There is no package manager, bundler, lint, or test setup — these are plain static HTML files with inline `<style>` and `<script>`. To work on them, open the file directly in a browser or serve the folder statically (e.g. `python -m http.server`) and load `index.html` or `SQI_System.html`. All app state lives in Firebase, so a locally-served copy talks to the same live database as production.

## Architecture: shared Firebase backend

Both files talk to **one** Firebase Realtime Database directly over the REST API via `fetch` — there is no Firebase SDK and no build-time config:

```
https://sqisystem-default-rtdb.europe-west1.firebasedatabase.app/
```

`index.html` uses the `/events` subtree (`BASE_DB_URL`); `SQI_System.html` uses `/users`, `/chats`, `/rooms`, `/calls` etc. (`FIREBASE_URL`). The pattern throughout is `fetch(\`${URL}/path.json\`, { method })` with `GET`/`POST`/`PUT`/`PATCH`/`DELETE` — Firebase's `POST` generates push-ids, and records are sorted client-side by a `timestamp` field.

**Security model — important context:** the database has no auth rules, so anyone can read/write/delete any path directly via the REST URL. The admin gate in `index.html` (`ADMIN_PASSWORD`, checked client-side and cached in `sessionStorage`) only hides UI; it provides no real protection. Real protection requires Firebase Security Rules + Auth configured in the Firebase console, which cannot be done from this client code. Keep this in mind before treating any client-side check as a security boundary.

## Rendering convention in index.html

Event rows in `loadEvents()` are built with DOM APIs (`createElement` + `textContent`, assembled in a `DocumentFragment`), **not** `innerHTML` string interpolation. This is deliberate: event text/images come from the publicly-writable database, so string-built HTML would be a stored-XSS vector. When adding any rendering of database-sourced content, follow the same DOM-construction approach rather than reintroducing template-string `innerHTML`.
