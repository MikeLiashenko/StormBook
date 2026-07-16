---
description: Review changes against StormBook's project-specific invariants (XSS, auth wrapper, single-build rule, secrets, versioning)
---

Review the current changes against StormBook's invariants.

Scope: `$ARGUMENTS` — if empty, review the working diff (`git diff HEAD`, including staged changes).

Read [ARCHITECTURE.md](ARCHITECTURE.md) first if you have not already; it explains *why*
each rule below exists. Do not repeat generic review advice — the built-in `/code-review`
covers correctness. This checklist is for the failures that are **silent in this codebase**:
they pass review, run fine locally, and break in production or leak.

**This is a source review. Do not build, and do not ask for a build.**

- **Never run a build** — no `gradlew`, no `npm run build`, no `electron-builder`. They are
  slow, they rewrite `dist/` and `build/`, and reviewing does not require them.
- **Never tell the reader to run one.** No "run `./gradlew bundleRelease` to fix this", no
  "rebuild and check". Building is what the reader does *after* the review, on their own
  schedule — it is not a review finding.
- **Do not report on build artifacts or build state.** The contents, freshness or
  timestamps of `dist/`, `build/outputs/`, any `.apk`/`.aab`/`.exe` — all out of scope. A
  stale artifact is not a defect in the change under review; the next build replaces it.

Build **configuration is source** and stays in scope: `build.gradle`, `package.json`,
`sync-assets.mjs`, the Gradle tasks and the git hooks are all reviewable like any other
code. The line is the difference between "this task is written wrong" (a finding) and
"the file it produced is currently out of date" (not a finding).

## Blocking — never merge these

1. **Unescaped database content reaching `innerHTML`.**
   Any DB-sourced value interpolated into a template string must be wrapped in
   `escapeHtml()`. Anyone authenticated can write to the shared database, so an unescaped
   value is stored XSS affecting every user who views it. Static developer-authored
   strings are fine. Flag every interpolation of a value that came from `fetch`.

2. **Bypassing the auth wrapper.** `window.fetch` is monkey-patched (near `FIREBASE_URL`)
   to append `auth=<idToken>`. Calling `_rawFetch` against the database sends no token and
   the server rejects it. Also flag anything that removes the Firebase Auth SDK script
   tags, or reassigns `window.fetch` after the wrapper is installed.

3. **Secrets.** No passwords, keystore paths with credentials, or tokens in tracked files.
   `keystore.properties` and `*.keystore` must stay gitignored; `build.gradle` is public.

4. **Client-side checks presented as security.** Bans/admin/ownership are enforced by the
   deployed Firebase rules. A client check is UI-hiding only — flag any comment or code
   implying otherwise.

## Structural — reject unless justified

5. **A new per-platform build file.** There is one `index.html` for web, Electron and
   Android. A platform difference must be a media query (`@media (pointer: coarse)`) or a
   capability check (`matchMedia('(hover: hover) and (pointer: fine)')`) — never a second
   file, and never user-agent sniffing.

6. **Edits to a generated copy.** `electron-build/index.html` and
   `android-build/app/src/main/assets/` are generated from the root files and gitignored.
   An edit there is silently overwritten on the next build and never reaches the web
   deploy. The root file is the only source.

7. **Hand-edited version fields.** `versionCode`/`versionName` come from `version.json`
   (PATCH = commit count) via the hooks. Flag any literal version, and any history rewrite
   that could *lower* the commit count — `versionCode` must only increase or Play updates
   break.

8. **`applicationId` vs `namespace` "cleanup".** They differ deliberately:
   `com.xcollider.stormbook.app` (Play identity) vs `com.weathergang.stormbook` (Java
   package). Making them match without moving the Java package makes the launcher activity
   unresolvable — it compiles, then crashes on launch.

9. **Build output pointed outside the workspace.** Everything lands in `dist/`.

## Also check

- **Russian** for user-facing strings and comments; new UI strings need `en`/`ru`/`uk`.
- **Android**: does the change need a matching `AndroidManifest.xml` permission or a
  `MainActivity` WebView setting? Does it affect the `syncWebAssets`/`copyToDist` tasks?
- **Docs**: if the change invalidates a claim in `README.md`, `ARCHITECTURE.md` or
  `CLAUDE.md`, say so. Stale docs are this repo's recurring failure — several claims
  ("no auth rules", "voice/video calls", "no Firebase SDK") survived for months because
  nobody checked them against the code.

## How to report

**Start with a short description of the change** — 1–3 sentences, before any findings:
what it does and why, in plain language. Someone who has not seen the diff should
understand the change from this alone. Describe what the code actually does, not what the
commit message or comments claim it does; if those disagree, that is itself a finding.

Then the findings. Verify each against the actual file before reporting it — do not infer
from the diff alone. For each: the file:line, what breaks, and the concrete failure
(input → wrong result). Say plainly when you could not verify something rather than
implying you did. If nothing is wrong, say so in one line — do not manufacture findings.

## Finish with a ready-to-paste commit message

End the review with a commit message for these changes, as **plain text in a fenced code
block** so it can be copied straight into `git commit`. Nothing else inside the block.

This message is not throwaway: `.githooks/post-commit` copies it **verbatim** into
`CHANGELOG.md`, so it is the permanent public record of the change. Write it for someone
reading the changelog months from now, not for the person who already knows the diff.

Format — the hook parses it, so this is mechanical, not stylistic:

- **First line** = subject, imperative mood, ~70 chars. It becomes a `###` heading in the
  changelog, so it must read as a title on its own.
- **Blank line**, then the body, wrapped at ~72 chars. The body is copied verbatim —
  paragraphs and `-` bullets both survive intact.
- **Never start a line with `#`.** The hook strips such lines to remove git's comment
  markers, so a markdown heading in the body is silently deleted from the changelog.
- **Do not add `Co-Authored-By` / `Signed-off-by`** — the hook strips them anyway.
- **English**, matching the existing commit history (user-facing UI strings stay Russian).

Content — say *why*, not *what*. The diff already shows what changed; the message must
carry the reasoning that the diff cannot:

- the problem or requirement that forced the change;
- any non-obvious decision, and what was rejected — especially a constraint that will look
  like a mistake later (a deliberate mismatch, a disabled check, a workaround);
- anything verified, and how — plus anything explicitly *not* verified.

Do not describe the change as an improvement it has not been shown to be. If the review
found something you could not verify, say so in the message rather than implying it is
sound.
