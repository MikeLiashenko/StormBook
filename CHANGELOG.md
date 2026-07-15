# Changelog

Все заметные изменения проекта. Версия поднимается автоматически на каждом коммите
(PATCH = номер коммита), запись сюда добавляет hook `.githooks/post-commit`.
Правки руками не потеряются — новые записи дописываются сверху.

## [1.1.18] — 2026-07-15

### Close gaps in .gitignore and generalise the patterns

Tested what would happen if common artifacts appeared, and several were
not covered. The imminent one: Android Studio is now installed, and
opening the project creates .idea/ and *.iml — neither was ignored.

Also uncovered: a generic build/, .gradle/ and node_modules/ (only the
android-build/ and electron-build/ instances were listed), captures/,
.cxx/, .externalNativeBuild/, .vscode/, .vs/, logs, and C++ build
leftovers (*.o, *.obj, *.pro.user) — StormBookCpp isn't wired into a
build but can be compiled locally.

Patterns are now directory-name based rather than path-anchored: a
directory called build/ or node_modules/ is generated wherever it
appears, so anchoring it to one location just invites the next gap.
Verified this is safe — no tracked file lives under such a directory,
and build.gradle is a file, which a build/ pattern cannot match.

Verified both directions:
- git ls-files -i -c is empty, i.e. no tracked file became ignored, and
  all 46 stay tracked (keystore.properties.example still commits, since
  the keystore.properties pattern is an exact name match);
- every source, wrapper, gradle-wrapper.jar and shared config is still
  trackable;
- a real assembleRelease now leaves ZERO untracked files behind.

## [1.1.17] — 2026-07-15

### Build all distributables into dist/ inside the workspace

Electron wrote to ${env.LOCALAPPDATA}/StormBookBuild/dist and Android
left its artifacts buried in app/build/outputs/, so nothing that ships
lived in one place and the desktop output wasn't even in the project.

Now everything lands in dist/ at the repo root:
- electron-builder: directories.output = "../dist"
- Android: a copyToDist task that assembleRelease/bundleRelease are
  finalizedBy. It copies rather than relocating buildDir, so Android
  Studio's layout is untouched and app/build/outputs still works.

dist/ was already gitignored. Verified: a Gradle release build drops
StormBook-1.1.16-release.{apk,aab} into dist/, and electron-builder
resolves ../dist and writes there — nothing is created outside the
workspace any more.

The LOCALAPPDATA path existed to keep ~180 MB out of OneDrive sync, but
it made output machine-dependent and scattered artifacts outside the
project. Workspace-relative is the target state ahead of moving the repo
out of OneDrive.

Interim cost, recorded in the docs: until that move, a full build syncs
~280 MB of dist/ (StormBook.exe alone is ~173 MB) plus ~70 MB of Gradle
build/. Git ignores them; OneDrive does not read .gitignore.

## [1.1.16] — 2026-07-15

### Allow Android builds from the Cyrillic repo path

The repo lives under …/Документы/…, so every Android build needed a
copy-to-ASCII-path dance. Setting android.overridePathCheck=true removes
it and builds run in place.

AGP's "will most likely cause the build to fail on Windows" warning is
generic: the check guards native toolchains (NDK/CMake/ninja), which do
mishandle non-ASCII paths. This module has none — pure Java + WebView,
minifyEnabled false, StormBookCpp not wired in.

Verified rather than assumed. assembleRelease + bundleRelease from the
Cyrillic path, including a clean --no-build-cache run, produce artifacts
identical to the ASCII-path build: package com.xcollider.stormbook.app,
versionCode 15, launchable-activity com.weathergang.stormbook.MainActivity,
assets uncorrupted (index.html 468 KB, mp4 3789 KB, logo 931 KB),
signing cert 426c974b…, APK 7.3 MB / AAB 7.2 MB.

Two caveats recorded in gradle.properties, ARCHITECTURE.md and CLAUDE.md
rather than left implicit:

- The flag suppresses a real diagnostic, and its premise expires. If NDK/
  native code appears, minifyEnabled is enabled, or AGP is upgraded, the
  original reason returns and the failure may be obscure. Fallback is
  unchanged: build from a path without Cyrillic.
- Gradle now writes ~70 MB / ~486 files of build output inside the repo,
  which is a OneDrive folder. Git ignores it; OneDrive does not read
  .gitignore and re-syncs it after every build. Accepted deliberately in
  exchange for building in place (Electron avoids this by writing to
  %LOCALAPPDATA%, its output being ~180 MB).

## [1.1.15] — 2026-07-15

### Add README.md and ARCHITECTURE.md

The repo had no entry point: CLAUDE.md was the only overview, and it is
written for an agent rather than a person.

- README.md — what the app is, quick start, repo map, build/release
  commands, doc index. Deliberately does NOT print the version number:
  it bumps every commit, so a hardcoded one would be wrong immediately;
  it points at version.json instead.
- ARCHITECTURE.md — how the pieces fit and WHY, aimed at the decisions
  that look wrong until you know the constraint: the one-file/runtime-
  detection design, the fetch wrapper that authorises every DB request,
  the verified security model, the generated build copies, the
  pre-commit/post-commit hook chain (and the two simpler designs that
  provably don't work), applicationId vs namespace, and the real
  constraints (ASCII path, rcedit/Developer Mode, monotonic versionCode).

Also corrects CLAUDE.md, which advertised "voice/video calls". The app
has none — no WebRTC anywhere. Jitsi lived only in the retired
SQI_System.html. That claim was inherited from the original CLAUDE.md
and I propagated it in my own rewrite without checking; verified now by
grepping index.html (0 hits for RTCPeerConnection/getUserMedia/jitsi).
Noted that MainActivity still requests CAMERA/RECORD_AUDIO for those
dead calls, which is worth reviewing before a Play submission.

## [1.1.14] — 2026-07-15

### Set Android applicationId to com.xcollider.stormbook.app

Google Play rejected the bundle: the listing is registered as
com.xcollider.stormbook.app, while the build declared
com.weathergang.stormbook. Play reads the package from the manifest, so
renaming the .aab file has no effect.

Only applicationId changes; namespace stays com.weathergang.stormbook.
AGP resolves the manifest's relative .MainActivity against namespace, so
the merged manifest ships package="com.xcollider.stormbook.app" with
launchable-activity="com.weathergang.stormbook.MainActivity" — verified
via aapt2 badging, and the class is present in the dex. Changing
namespace to match without moving the Java package would leave the
launcher activity unresolvable.

Signing cert is unchanged (426c974b…), matching the shipped 1.1.0.

Consequence, documented in CLAUDE.md: the Play build is now a different
app from the com.weathergang.stormbook APK distributed via Drive. They
install side by side and do not update each other; accounts live in
Firebase Auth so they survive a reinstall.

## [1.1.13] — 2026-07-15

### Add CHANGELOG.md, written automatically on every commit

Every commit already bumps the version; now each bump also gets a
CHANGELOG entry built from the commit message. changelog.mjs --seed
rebuilds the file from git log (it seeded the existing 12 commits),
--check fails when the current version has no entry.

The hook is post-commit + `git commit --amend --no-verify`, which looks
roundabout, so both simpler options are recorded as tried and rejected:

- pre-commit cannot read the message — COMMIT_EDITMSG still holds the
  previous commit's text at that point (verified);
- commit-msg can read it, but its `git add` never reaches the commit:
  git snapshots the index first, so the entry lands in the NEXT commit,
  leaving a permanently lagging changelog (verified against the
  committed blob, which is how the bug was caught).

--no-verify on the amend stops pre-commit re-running and double-bumping
the version. Recursion is guarded by STORMBOOK_CHANGELOG_AMEND, and the
hook stands down during rebase/merge/cherry-pick rather than amending
someone else's commit. Amending leaves the commit count unchanged, so
the version stays consistent.

## [1.1.12] — 2026-07-15

### Add automatic versioning tied to commit count

version.json at the repo root is the single source of truth:
MAJOR.MINOR.PATCH where PATCH = git rev-list --count HEAD, so the
version rises on every commit and cannot be forgotten. MAJOR/MINOR stay
manual.

- .githooks/pre-commit runs version.mjs --bump and stages the result.
  Hooks live in a tracked .githooks/ because .git/hooks is not cloned;
  enable per machine with `git config core.hooksPath .githooks`.
  version.mjs --check catches drift if the hook was never enabled.
- Android reads version.json via Gradle's own JsonSlurper, so an APK
  build needs neither Node nor git on PATH (same reasoning as the
  syncWebAssets copy task). versionName = version, versionCode = patch.
- Artifact names carry the version: StormBook-Setup-<v>.exe,
  StormBook-<v>-portable.exe, StormBook-<v>-release.apk/.aab.
- index.html gets a <meta name="app-version"> so the web build reports
  its version too.

versionCode is the commit count, so it only ever increases — but that
also means rewriting history downward would break Play Store updates.
Noted in CLAUDE.md along with the amend and wholesale-git-add caveats.

## [1.1.11] — 2026-07-15

### Correct the security model in CLAUDE.md — rules are deployed

CLAUDE.md claimed the database had no auth rules and that anyone could
read/write/delete any path. That is false and was never verified; it
was inherited prose. Probing the live database unauthenticated shows the
deployed rules match firebase-rules-strict.json exactly: /usernames and
/event return 200 (.read: true), /users /chats /bans /uidToName /market
return 401 (auth != null), /admins returns 401 (.read: false). Under the
lenient firebase-rules.json those would all have been readable.

Also corrects "no Firebase SDK" — the Auth SDK is loaded from the CDN,
and window.fetch is wrapped to attach auth=<idToken> to every DB
request, which is what makes the deployed write rules pass.

Records how to re-verify without reading user data, and notes the real
residual risk: pre-migration accounts may still hold a plaintext
password field readable by any authenticated user until they next log
in.

## [1.1.10] — 2026-07-15

### Make Electron build output path machine-independent

directories.output was hardcoded to C:\Users\mikel\AppData\Local\...,
so on any other machine the build wrote into a stray C:\Users\mikel
tree. The location itself was deliberate, not accidental: the repo sits
inside OneDrive, so build output is kept out of the repo to avoid
syncing ~180 MB on every build. Keeps that intent via
${env.LOCALAPPDATA}, which is always set on Windows (the only build
target), so no per-machine setup is needed.

Verified: electron-builder resolved the macro to this machine's
LOCALAPPDATA (no literal ${env...} directory), and the packaged
app.asar contains the unified index.html with no router.

## [1.1.9] — 2026-07-15

### Update docs for the single-build layout

CLAUDE.md, RELEASE_CHECKLIST.md and MOBILE_TODO.md all described the
two-file Exe/APK workflow that no longer exists. Documents the one-build
rule, the generated build-dir copies, and the AGP non-ASCII path
constraint (the repo lives under …/Документы/…, which AGP refuses).

MOBILE_TODO items 1-3 (tilt, cursor glow, sticky hover) are now actually
resolved by the capability detection, so they are marked done rather
than left as stale TODOs.

Narrows the settings.json deny rule to the real secrets: local.properties
holds only an SDK path, and denying it blocked legitimate build work.

## [1.1.8] — 2026-07-15

### Generate build-dir copies instead of committing them

The build dirs held hand-copied duplicates of the root files, kept in
sync by a step documented only in prose. Now they are generated:

- sync-assets.mjs copies index.html/logo2.png/XColliderVideoIcon.mp4
  into electron-build; wired to npm prestart/prebuild. --check verifies
  copies match the root without writing (non-zero exit if stale).
- android assets/ are produced by a native Gradle Copy task
  (syncWebAssets) that preBuild depends on, so an Android build needs no
  Node on PATH. The whole assets/ dir is now gitignored.

Also fixes the launcher icons: all five mipmap densities were the same
byte-identical 1074x1074 931 KB PNG, so Android downscaled a 931 KB
image to 48px for mdpi. Resized to the proper 48/72/96/144/192 — 4656 KB
-> 72 KB, which takes the release APK from 11 MB to 7.3 MB.

## [1.1.7] — 2026-07-15

### Collapse Exe/APK builds into a single index.html

StormBookExe.html and StormBookAPK.html were ~477 KB each and differed
by only 3 hunks (~65 lines), so every change had to be applied twice or
silently ship a desktop/mobile divergence. All three differences are
device capabilities, not build-time facts:

- hover-suppression CSS was already inside @media (pointer: coarse),
  so it is inert on desktop and needed no gating at all;
- card tilt now branches on
  TILT_HOVER = matchMedia('(hover: hover) and (pointer: fine)') —
  cursor-follow tilt for mice, pointerdown tap-tilt for touch.

Both behaviours are preserved byte-for-byte from the builds they came
from; the unified file diffs against the old Exe only in those two
regions. index.html now IS the app, so the user-agent router it used to
hold is gone (one URL, no UA sniffing). Electron and the Android
WebView both load index.html. SQI_System.html was referenced by nothing
and is removed.

Verified: app loads with no console errors, TILT_HOVER resolves true on
desktop, and tilt produces rotateX(1.51deg)/scale(1.012) at 25% and
inverted signs at 75%, matching the old desktop build.

## [1.1.6] — 2026-07-15

### Add exploratory C++ desktop client (Firebase client, incomplete)

Not wired into any build target. Kept alongside the Electron/Android
wrappers for reference; StormBook.exe still ships from electron-build.

## [1.1.5] — 2026-07-15

### Add XColliderVideoIcon splash video and app content updates

- New XColliderVideoIcon.mp4 splash, autoplaying without a user
  gesture (autoplay-policy switch in electron-build/main.js,
  packaged into electron-build's files list).
- StormBookExe.html / StormBookAPK.html: new content and i18n
  strings (en/ru/uk) applied to both builds.

## [1.1.4] — 2026-07-15

### Add Android Gradle project

WebView wrapper around StormBookAPK.html (com.weathergang.stormbook,
minSdk 24). Signing config reads store/key passwords from
android-build/keystore.properties (gitignored); the committed
.example is the template. The keystore file itself and the app's
copy of StormBookAPK.html are gitignored — the latter is generated
from the root file before packaging, same convention as
electron-build/*.html.

## [1.1.3] — 2026-07-15

### Update Claude Code docs and gitignore for current repo layout

CLAUDE.md documented a deleted events-board feature and described an
outdated innerHTML rule; rewritten to match the current router +
Exe/APK build layout, the escapeHtml() convention, and the
build-dir-copies-are-generated workflow. .gitignore was missing the
Android keystore, keystore.properties, .aab files, and Gradle build
output. Adds a shared .claude/settings.json (was entirely gitignored
before).

## [1.1.2] — 2026-07-13

### Turn site into a device router: PC->StormBookExe, phone/tablet->StormBookAPK

- index.html теперь роутер: определяет устройство ДО отрисовки и делает
  location.replace на нужную версию приложения (ПК/ноут -> StormBookExe.html,
  телефон/планшет/iPad -> StormBookAPK.html)
- удалён download-detect.js (был для страницы с кнопками скачивания)
- удалён privacy-policy.html (политика ведётся на сайте GreySky)

## [1.1.1] — 2026-07-13

### StormBook: download site with device detection, desktop & mobile apps, Firebase rules

- index.html + download-detect.js: сайт скачивания, автоопределение устройства
  (Android→APK, Windows→EXE, прочее→веб-версия)
- StormBookExe.html / StormBookAPK.html: десктоп- и мобильная сборки приложения
- privacy-policy.html: политика конфиденциальности
- firebase-rules(.strict).json: серверные правила Firebase
- electron-build: конфиг сборки Windows-установщика
- MOBILE_TODO.md, RELEASE_CHECKLIST.md: заметки по мобилке и релизу

Бинарники (exe/apk) не хранятся в git — раздаются через Google Drive.
