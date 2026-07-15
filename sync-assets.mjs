#!/usr/bin/env node
// Копирует веб-приложение и его ассеты из корня репозитория в каталоги сборок.
// Раньше это был ручной шаг, описанный только в CLAUDE.md — забыли скопировать,
// и сборка уезжала со старым index.html. Теперь шаг механический.
//
//   node sync-assets.mjs          — скопировать
//   node sync-assets.mjs --check  — только проверить (ничего не пишет),
//                                   ненулевой код возврата, если копии устарели.
//
// electron-build запускает это автоматически (npm-скрипт prebuild).

import { readFileSync, copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = dirname(fileURLToPath(import.meta.url));
const ELECTRON = join(root, 'electron-build');
const ASSETS = join(root, 'android-build', 'app', 'src', 'main', 'assets');

// source -> [targets]. Источник всегда корневой файл.
const COPIES = [
    ['index.html',             [join(ELECTRON, 'index.html'), join(ASSETS, 'index.html')]],
    ['logo2.png',              [join(ELECTRON, 'logo2.png'),  join(ASSETS, 'logo2.png')]],
    ['XColliderVideoIcon.mp4', [join(ELECTRON, 'XColliderVideoIcon.mp4'), join(ASSETS, 'XColliderVideoIcon.mp4')]],
];

const checkOnly = process.argv.includes('--check');
const md5 = (p) => createHash('md5').update(readFileSync(p)).digest('hex');

let stale = 0;
let copied = 0;

for (const [src, targets] of COPIES) {
    const srcPath = join(root, src);
    if (!existsSync(srcPath)) {
        console.error(`ОШИБКА: нет исходного файла ${src}`);
        process.exit(2);
    }
    const srcHash = md5(srcPath);

    for (const target of targets) {
        const same = existsSync(target) && md5(target) === srcHash;
        if (same) continue;

        if (checkOnly) {
            console.error(`УСТАРЕЛО: ${target.replace(root, '.')}`);
            stale++;
        } else {
            mkdirSync(dirname(target), { recursive: true });
            copyFileSync(srcPath, target);
            console.log(`copied  ${src} -> ${target.replace(root, '.')}`);
            copied++;
        }
    }
}

if (checkOnly) {
    if (stale) {
        console.error(`\n${stale} копий устарели. Запустите: node sync-assets.mjs`);
        process.exit(1);
    }
    console.log('Все копии в сборках совпадают с корневыми файлами.');
} else {
    console.log(copied ? `\nГотово: скопировано ${copied}.` : 'Всё уже синхронизировано.');
}
