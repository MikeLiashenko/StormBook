#!/usr/bin/env node
// Ведёт CHANGELOG.md: на каждый коммит (= на каждый подъём версии) — запись.
//
//   node changelog.mjs --add <файл-с-сообщением>  — добавить/обновить запись для
//                                                   текущей версии (вызывается из
//                                                   .githooks/post-commit)
//   node changelog.mjs --seed                     — перестроить файл из git log
//                                                   (версия коммита = его номер)
//   node changelog.mjs --check                    — проверить, что для версии из
//                                                   version.json есть запись
//
// Версию берём из version.json — её поднимает pre-commit, который отрабатывает раньше.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const CHANGELOG = join(root, 'CHANGELOG.md');
const VERSION_JSON = join(root, 'version.json');

const HEADER = `# Changelog

Все заметные изменения проекта. Версия поднимается автоматически на каждом коммите
(PATCH = номер коммита), запись сюда добавляет hook \`.githooks/post-commit\`.
Правки руками не потеряются — новые записи дописываются сверху.
`;

const mode = process.argv[2] ?? '--check';
const readVersion = () => JSON.parse(readFileSync(VERSION_JSON, 'utf8')).version;

const git = (args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

// Из текста коммита делаем запись. Тело оставляем как есть: в сообщениях уже
// осмысленная разметка (абзацы, списки), переформатирование её только ломает.
function formatEntry(version, date, message) {
    const lines = message
        .split('\n')
        .filter((l) => !l.startsWith('#'))
        .filter((l) => !/^\s*(Co-Authored-By|Signed-off-by):/i.test(l));

    const subject = (lines[0] ?? '').trim();
    const body = lines.slice(1).join('\n').trim();

    let entry = `## [${version}] — ${date}\n\n### ${subject}\n`;
    if (body) entry += `\n${body}\n`;
    return entry;
}

function load() {
    if (!existsSync(CHANGELOG)) return { header: HEADER, entries: '' };
    const raw = readFileSync(CHANGELOG, 'utf8');
    const i = raw.indexOf('\n## [');
    if (i === -1) return { header: raw.trimEnd() + '\n', entries: '' };
    return { header: raw.slice(0, i + 1), entries: raw.slice(i + 1) };
}

if (mode === '--add') {
    const msgFile = process.argv[3];
    if (!msgFile || !existsSync(msgFile)) {
        console.error('changelog: не найден файл с сообщением коммита');
        process.exit(1);
    }
    const version = readVersion();
    const date = new Date().toISOString().slice(0, 10);
    const entry = formatEntry(version, date, readFileSync(msgFile, 'utf8'));

    const { header, entries } = load();
    // Идемпотентно: если запись для этой версии уже есть (--amend, повторный запуск) —
    // заменяем её, а не плодим дубли.
    const re = new RegExp(`## \\[${version.replace(/\./g, '\\.')}\\][\\s\\S]*?(?=\\n## \\[|$)`);
    const next = re.test(entries)
        ? header + entries.replace(re, entry.trimEnd() + '\n')
        : header + '\n' + entry + (entries ? '\n' + entries.trimStart() : '');

    writeFileSync(CHANGELOG, next.replace(/\n{3,}/g, '\n\n').trimEnd() + '\n');
    console.log(`  changelog -> ${version}`);
} else if (mode === '--seed') {
    // Восстанавливаем историю: версия коммита = его порядковый номер.
    const log = git(['log', '--reverse', '--format=%H%x00%ad%x00%B%x1e', '--date=short']);
    const { major, minor } = JSON.parse(readFileSync(VERSION_JSON, 'utf8'));
    const out = [];
    log.split('\x1e').filter((c) => c.trim()).forEach((chunk, i) => {
        const [, date, body] = chunk.replace(/^\n/, '').split('\x00');
        out.push(formatEntry(`${major}.${minor}.${i + 1}`, date, body));
    });
    writeFileSync(CHANGELOG, HEADER + '\n' + out.reverse().join('\n').trimEnd() + '\n');
    console.log(`CHANGELOG.md перестроен из git log: ${out.length} записей.`);
} else {
    const version = readVersion();
    if (!existsSync(CHANGELOG)) {
        console.error('CHANGELOG.md отсутствует. Создать: node changelog.mjs --seed');
        process.exit(1);
    }
    if (!readFileSync(CHANGELOG, 'utf8').includes(`## [${version}]`)) {
        console.error(`CHANGELOG.md: нет записи для версии ${version}.`);
        console.error('Похоже, hook post-commit не отработал (git config core.hooksPath .githooks).');
        process.exit(1);
    }
    console.log(`CHANGELOG.md содержит запись для ${version}.`);
}
