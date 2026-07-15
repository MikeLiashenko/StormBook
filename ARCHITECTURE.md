# Architecture

How StormBook is put together, and **why** — the reasoning behind decisions that look odd
until you know the constraint behind them. If you're about to "simplify" something in this
repo, it's probably described here.

For the imperative version of these rules see [CLAUDE.md](CLAUDE.md); for the release
procedure see [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md).

---

## 1. The shape of the system

```mermaid
flowchart TD
    SRC["index.html — the app (one file, ~477 KB)"]

    SRC -->|"deployed as-is"| WEB["Website"]
    SRC -->|"sync-assets.mjs"| EL["electron-build/ → StormBook.exe"]
    SRC -->|"Gradle syncWebAssets"| AND["android-build/ → .apk / .aab"]

    WEB --> FB
    EL --> FB
    AND --> FB

    FB[("Firebase RTDB
    (one production database)")]
    AUTH["Firebase Auth (CDN SDK)"] -.->|"idToken on every request"| FB
```

Three delivery targets, **one source file**, one backend, no staging environment.

There is deliberately **no bundler, package manager, linter, or test suite** for the app
itself. `index.html` is plain static HTML with inline `<style>` and `<script>`. That is a
reasonable fit here: the app must run offline inside an Electron shell and an Android
WebView with zero toolchain, and a build step would buy little. Don't add one reflexively.

**What this app is not:** it has no voice/video calling. That existed in the retired
`SQI_System.html` (via Jitsi) and no WebRTC code remains. Older docs claimed otherwise;
they were wrong.

---

## 2. One build, runtime capability detection

There used to be two files — `StormBookExe.html` (desktop) and `StormBookAPK.html`
(mobile) — of ~477 KB each, **differing by about 65 lines**. Every behaviour change had to
be made twice, and making it once silently shipped a desktop/mobile divergence.

They are now one `index.html`. Every difference was a **device capability**, not a
build-time fact, so each is decided at runtime:

| Difference | How it's resolved |
|---|---|
| Hover effects sticking after a tap | `@media (pointer: coarse)` kills them — inert on desktop by construction |
| Cursor glow | same media query |
| 3D card tilt | `TILT_HOVER = matchMedia('(hover: hover) and (pointer: fine)')` |

`TILT_HOVER` picks between continuous cursor-follow tilt (mouse, `mousemove` coalesced
into one calculation per frame with `requestAnimationFrame`) and tap-tilt (touch,
`pointerdown` → `pointerup`/`pointercancel`). Both branches are preserved exactly as they
behaved in the builds they came from.

Because there is only one build, the old user-agent router is gone: `index.html` **is** the
app. One URL, no UA sniffing.

> **Rule:** never reintroduce a per-platform file. A new platform difference is a media
> query or a capability check in the one file.

---

## 3. Data layer

The app talks to **one** Firebase Realtime Database over its REST API with plain `fetch`.
No build-time config. The Firebase SDK is loaded from a CDN **only for Auth** —
all data access is hand-rolled:

```
https://sqisystem-default-rtdb.europe-west1.firebasedatabase.app/
```

Paths in use: `usernames`, `uidToName`, `users`, `chats`, `groups`, `channels`, `market`,
`tournaments`, `diaries`, `reports`, `bans`, `event`, `admins`.

The pattern throughout is `fetch(\`${FIREBASE_URL}path.json\`, { method })` with
`GET`/`POST`/`PUT`/`PATCH`/`DELETE`. Firebase's `POST` generates push-ids, and records are
sorted client-side by a `timestamp` field.

### The fetch wrapper — the most load-bearing 15 lines in the app

Near `FIREBASE_URL`, `window.fetch` is **monkey-patched**: any request whose URL starts
with `FIREBASE_URL` gets `auth=<idToken>` appended, taken from the current Firebase Auth
user.

```js
const _rawFetch = window.fetch.bind(window);   // capture the real fetch FIRST
window.fetch = async function (url, opts) { /* …append auth=<idToken>… */ };
```

This is why the deployed security rules pass: every write carries a token, without a single
call site knowing about it. Two consequences:

- The Auth SDK (`firebase-app-compat`, `firebase-auth-compat`) **must stay loaded**.
- **Never bypass the wrapper.** A raw `_rawFetch` to the database sends no token and the
  server rejects it. The wrapper is invisible at call sites, which is exactly why it's easy
  to break by accident.

The order matters too: the real `fetch` is captured *before* `window.fetch` is reassigned,
otherwise the wrapper would call itself forever. A `function fetch` declaration would
overwrite the native one before capture — hence the `const`.

---

## 4. Security model

**The database is not open.** The deployed rules match
[`firebase-rules-strict.json`](firebase-rules-strict.json) — confirmed by unauthenticated
probing (status codes only, no data read):

| Path | Unauthenticated read | Rule |
|---|---|---|
| `/usernames`, `/event` | `200` — public | `.read: true` |
| `/users`, `/chats`, `/bans`, `/uidToName`, `/market`, `/diaries`, … | `401` | `.read: "auth != null"` |
| `/reports` | `401` | admin only |
| `/admins` | `401` | `.read: false` |

`/usernames` is public **by design**: the login screen needs a pre-auth "is this callsign
taken?" check. It leaks the list of callsigns and nothing else.

Re-verify at any time without touching user data — a nonexistent path returns `401` when
rules are live, and `null` when the database is open:

```bash
curl -s "https://sqisystem-default-rtdb.europe-west1.firebasedatabase.app/__probe__.json"
```

`firebase-rules.json` is the **lenient** variant (reads open to everyone). It is kept for
reference; the strict one is what's live. Neither is deployed from this repo — they're
pasted into the Firebase console by hand.

Client-side checks are **UI-hiding only**. Bans, admin rights and ownership are enforced by
the rules, which read `/admins/$uid` and `/bans/$name` server-side.

### Residual risk

Accounts predating the Firebase Auth migration may still hold a plaintext `password` field
under `/users/$name`. `tryLegacyMigrate()` deletes it on that user's next login, and the
rules now forbid *writing* one (`"password": { ".validate": false }`) — but existing values
persist until the user logs in, and `/users` is readable by **any authenticated user**.
Worth auditing and purging.

---

## 5. Rendering: escape before `innerHTML`

Database content is rendered with template-string `innerHTML`, guarded by an
`escapeHtml()` helper. Anyone authenticated can write to the shared database, so
interpolating a database-sourced value **unescaped is a stored-XSS vector**.

```js
item.innerHTML = `<div class="hunter-list-name">${escapeHtml(username.toUpperCase())}</div>`;
```

Static, developer-authored strings don't need it. The risk is database-sourced values —
wrap every one of them, matching the surrounding code.

---

## 6. Build pipeline

Both wrappers embed a **verbatim, generated copy** of the app. The root files are the only
source; every copy is gitignored.

| Target | Sync mechanism | Why |
|---|---|---|
| `electron-build/` | `sync-assets.mjs`, wired to npm `prestart`/`prebuild` | Node is already present in an Electron workflow |
| `android-build/app/src/main/assets/` | Gradle `syncWebAssets` (`Copy` task, `preBuild` depends on it) | **Gradle copies natively** — an Android build needs neither Node nor git on `PATH` |

That second row is a deliberate choice: shelling out to Node from Gradle would break for
anyone whose Android Studio doesn't have `node` on `PATH`. Gradle can copy files itself, so
it does.

`node sync-assets.mjs --check` verifies copies match the root without writing (non-zero
exit if stale).

**Never edit a file inside a build dir** — it is overwritten on the next build, so the
change never reaches the web deploy and vanishes silently.

### Where build output goes

**Everything lands in `dist/` at the repo root**, so one folder holds everything that gets
uploaded to Google Drive:

| Target | Mechanism | Artifacts |
|---|---|---|
| Electron | `directories.output: "../dist"` | `StormBook-Setup-<v>.exe`, `StormBook-<v>-portable.exe` |
| Android | Gradle `copyToDist` task, which `assembleRelease`/`bundleRelease` are `finalizedBy` | `StormBook-<v>-release.apk`, `StormBook-<v>-release.aab` |

`dist/` is gitignored. Android also keeps its native copies under
`app/build/outputs/` — `copyToDist` collects them rather than relocating them, so Android
Studio's expectations are untouched.

This is deliberately **workspace-relative**. Electron's output used to point at
`${env.LOCALAPPDATA}/StormBookBuild/dist` to keep ~180 MB out of OneDrive sync, but that
made the output location depend on the machine and scattered artifacts outside the project.
The repo is being moved out of OneDrive, which removes the reason for the workaround.

> **Interim cost:** while the repo is still inside OneDrive, a full build pushes ~280 MB
> through it (`StormBook.exe` alone is ~173 MB) plus ~70 MB of Gradle `build/`. Git ignores
> all of it; OneDrive does not. This is accepted on the way to moving the repo out — don't
> "fix" it by pointing output back outside the workspace.

---

## 7. Versioning and the changelog

[`version.json`](version.json) is the single source of truth: `MAJOR.MINOR.PATCH` where
**`PATCH` is the commit number** (`git rev-list --count HEAD`). The version *is* the commit
count, so it cannot drift or be forgotten. `MAJOR`/`MINOR` are manual.

```mermaid
sequenceDiagram
    participant D as You
    participant PRE as pre-commit
    participant G as git
    participant POST as post-commit

    D->>G: git commit -m "…"
    G->>PRE: run
    PRE->>PRE: version.mjs --bump  (PATCH = commits + 1)
    PRE->>G: git add version.json, package.json, index.html
    G->>G: write commit
    G->>POST: run
    POST->>POST: changelog.mjs --add (reads the message)
    POST->>G: git add CHANGELOG.md
    POST->>G: commit --amend --no-verify
```

Enable once per machine — `.git/hooks` is **not** cloned, which is why the hooks live in a
tracked `.githooks/`:

```bash
git config core.hooksPath .githooks
```

### Why the hook order looks convoluted

It isn't cosmetic. Both simpler designs were tried and **provably don't work**:

- **`pre-commit` cannot read the commit message.** `COMMIT_EDITMSG` still holds the
  *previous* commit's text at that point.
- **`commit-msg` can read it, but its `git add` never reaches the commit.** Git snapshots
  the index in memory first, so the entry lands in the **next** commit — a changelog
  permanently lagging by one, which looks perfectly healthy in `git status`.

So `post-commit` writes the entry and folds it in with `git commit --amend --no-verify`.
`--no-verify` is essential: without it the amend re-runs `pre-commit` and bumps the version
a second time. Recursion is guarded by `STORMBOOK_CHANGELOG_AMEND`, and the hook stands
down during rebase/merge/cherry-pick rather than amending someone else's commit. Amending
doesn't change the commit count, so the version stays consistent.

### Consumers

| Consumer | Reads | Note |
|---|---|---|
| Android | `version.json` via Gradle's `JsonSlurper` | No Node/git needed. `versionName` = version, `versionCode` = `patch` |
| Electron | `package.json` | Kept in sync by the hook |
| Web | `<meta name="app-version">` in `index.html` | Also written by the hook |

Verification: `node version.mjs --check`, `node changelog.mjs --check`.
Rebuild the changelog from history with `node changelog.mjs --seed`.

---

## 8. Android package identity

These two differ **deliberately**. Do not "tidy" them into matching.

| | Value | What it is |
|---|---|---|
| `applicationId` | `com.xcollider.stormbook.app` | the app's identity in Google Play |
| `namespace` | `com.weathergang.stormbook` | the Java package (`MainActivity`, `R`, `BuildConfig`) |

The Play listing was created as `com.xcollider.stormbook.app`, and **a package name can
never change once published**. The Java code lives in `com.weathergang.stormbook`; renaming
it would buy nothing.

AGP resolves the manifest's relative `.MainActivity` against **`namespace`**, so the merged
manifest correctly ships:

```
package: name='com.xcollider.stormbook.app'
launchable-activity: name='com.weathergang.stormbook.MainActivity'
```

**The trap:** changing `namespace` to match `applicationId` without moving the Java package
would make Android look for `com.xcollider.stormbook.app.MainActivity`, which doesn't
exist — the app would compile and then **crash on launch**.

The Play build is therefore a **different app** from the `com.weathergang.stormbook` APK
distributed via Drive: they install side by side and don't update each other. Accounts live
in Firebase Auth rather than on-device, so a Drive user just uninstalls the old app and
signs in again.

`electron-build/package.json` keeps `appId: com.weathergang.stormbook`. That's the Windows
install identity, unrelated to Play — changing it would orphan existing desktop installs.

---

## 9. Known constraints

Real, currently-true limitations. None are hypothetical.

| Constraint | Detail |
|---|---|
| **The Cyrillic path check is overridden** | The repo lives under `…/Документы/…`; AGP refuses non-ASCII project paths by default, so `android.overridePathCheck=true` is set. See below — it's safe here, but conditionally. |
| **All build output lands in OneDrive** | Every artifact is workspace-relative by design, and the repo currently sits in OneDrive: a full build syncs ~280 MB of `dist/` plus ~70 MB of Gradle `build/`. Git ignores them; **OneDrive does not read `.gitignore`**. Accepted deliberately — the fix is moving the repo out of OneDrive, not moving output out of the workspace. |
| **Windows file attributes need Developer Mode** | electron-builder stamps FileVersion/ProductVersion from `package.json`, but its `rcedit` ships inside a `winCodeSign` cache that won't extract without symlink permission. When it fails, the build aborts and any `StormBook.exe` left behind still reports Electron's defaults (`FileVersion 31.7.7`, `ProductName Electron`). Enable **Windows Developer Mode** or build elevated. |
| **`versionCode` must only increase** | It equals the commit count. Rewriting history downward would lower it and break Play updates. |
| **The hook stages `index.html` wholesale** | Unstaged edits there get swept into whatever you commit. |
| **`git commit --amend`** | Doesn't change the commit count, so the version ends up one ahead; `--check` flags it. |
| **No staging environment** | A locally-served copy talks to live production data. |
| **Camera/mic permissions are vestigial** | `MainActivity` requests `CAMERA` and `RECORD_AUDIO` for calls that no longer exist. Worth reviewing before a Play submission. |

### Why overriding the path check is safe *here*

AGP blocks non-ASCII project paths and warns the build "will most likely fail on Windows".
That warning is **generic**: the check exists for **native toolchains** — NDK, CMake, ninja
— which genuinely mishandle such paths. This module has none of that. It's pure Java plus a
WebView, `minifyEnabled` is `false`, and `StormBookCpp/` is not wired into the Android
build.

It was verified rather than assumed: `assembleRelease` + `bundleRelease` run from the
Cyrillic path produce artifacts **identical** to an ASCII-path build — same package
(`com.xcollider.stormbook.app`), same `versionCode`/`versionName`, same asset sizes
(`index.html` 468 KB, `.mp4` 3789 KB, `logo2.png` 931 KB), same signing certificate
(`426c974b…`), same APK/AAB sizes.

**Re-verify the moment any of this changes:**

- native code appears (NDK/CMake — plausible if `StormBookCpp` is ever wired in),
- `minifyEnabled` is turned on (R8),
- AGP is upgraded.

The escape hatch is unchanged: copy the repo to a path without Cyrillic and build there.
Note the flag also **suppresses a genuine diagnostic** — if a toolchain does choke on the
path on some machine, the failure will be obscure rather than a clear "non-ASCII path"
message.

---

## 10. Things that exist but aren't wired in

- **`StormBookCpp/`** — an exploratory, incomplete C++ port (`firebase.cpp/h`,
  `mainwindow.h`). Not part of any build. It mirrors `index.html`'s Firebase paths and
  record formats.
- **`firebase-rules.json`** — the lenient ruleset. Reference only; the strict one is live.
- **`MarketWaterMark.png`** — the app does **not** load this file. It's embedded as a
  base64 `WATERMARK_DATAURL` constant, because on `file://` an external image taints the
  canvas and the download fails. The PNG is kept as the source to regenerate that constant
  from. (The `wm_missing` strings in the i18n tables are dead — a leftover from when the
  file was fetched at runtime.)
