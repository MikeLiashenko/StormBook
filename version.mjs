#!/usr/bin/env node
// Единый источник версии — version.json в корне репозитория.
//
// Формат: MAJOR.MINOR.PATCH, где PATCH = порядковый номер коммита
// (`git rev-list --count HEAD`). Поэтому версия растёт на КАЖДОМ коммите,
// и её нельзя забыть поднять. MAJOR/MINOR правятся руками в version.json.
//
//   node version.mjs           — напечатать текущую версию
//   node version.mjs --bump    — поднять PATCH под создаваемый коммит и
//                                разложить версию по файлам (вызывается из
//                                .githooks/pre-commit)
//   node version.mjs --check   — проверить, что version.json совпадает с
//                                числом коммитов и со всеми потребителями;
//                                ненулевой код возврата, если разъехалось.
//
// PATCH используется как Android versionCode, поэтому он обязан только расти:
// перезапись истории (rebase/filter-repo), уменьшающая число коммитов,
// сломает обновления в Play Store.

import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const VERSION_JSON = join(root, 'version.json');
const ELECTRON_PKG = join(root, 'electron-build', 'package.json');
const INDEX_HTML = join(root, 'index.html');

const mode = process.argv[2] ?? '--print';

function commitCount() {
    try {
        return parseInt(execFileSync('git', ['rev-list', '--count', 'HEAD'], {
            cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
        }).trim(), 10);
    } catch {
        return 0; // ещё нет ни одного коммита
    }
}

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

// Раскладываем версию по потребителям. Каждый возвращает true, если файл изменился.
// Android читает version.json напрямую из Gradle (без node), поэтому тут его нет.
const writers = {
    'electron-build/package.json'(version, write) {
        const raw = readFileSync(ELECTRON_PKG, 'utf8');
        // Правим только первое поле "version" (верхнего уровня), не трогая зависимости.
        const next = raw.replace(/("version"\s*:\s*")[^"]*(")/, `$1${version}$2`);
        if (next === raw) return false;
        if (write) writeFileSync(ELECTRON_PKG, next);
        return true;
    },
    'index.html'(version, write) {
        const raw = readFileSync(INDEX_HTML, 'utf8');
        const meta = `<meta name="app-version" content="${version}">`;
        let next;
        if (/<meta name="app-version" content="[^"]*">/.test(raw)) {
            next = raw.replace(/<meta name="app-version" content="[^"]*">/, meta);
        } else {
            // Первая вставка — сразу после <title>.
            next = raw.replace(/(<title>[^<]*<\/title>)/, `$1\n    ${meta}`);
        }
        if (next === raw) return false;
        if (write) writeFileSync(INDEX_HTML, next);
        return true;
    },
};

if (mode === '--bump') {
    // pre-commit: HEAD ещё не содержит создаваемый коммит, поэтому +1.
    const patch = commitCount() + 1;
    const { major, minor } = readJson(VERSION_JSON);
    const version = `${major}.${minor}.${patch}`;

    writeFileSync(VERSION_JSON, JSON.stringify({ major, minor, patch, version }, null, 2) + '\n');
    for (const [name, fn] of Object.entries(writers)) {
        if (fn(version, true)) console.log(`  version -> ${name}`);
    }
    console.log(version);
} else if (mode === '--check') {
    const v = readJson(VERSION_JSON);
    const expectedPatch = commitCount();
    const problems = [];

    if (v.version !== `${v.major}.${v.minor}.${v.patch}`) {
        problems.push(`version.json: "version" (${v.version}) не совпадает с major/minor/patch`);
    }
    if (v.patch !== expectedPatch) {
        problems.push(`version.json: patch=${v.patch}, а коммитов ${expectedPatch}`);
    }
    for (const [name, fn] of Object.entries(writers)) {
        if (fn(v.version, false)) problems.push(`${name}: версия отличается от ${v.version}`);
    }

    if (problems.length) {
        console.error('Версии разъехались:');
        for (const p of problems) console.error('  - ' + p);
        console.error('\nПочинить: node version.mjs --bump');
        process.exit(1);
    }
    console.log(`Версия консистентна: ${v.version}`);
} else {
    process.stdout.write(readJson(VERSION_JSON).version);
}
