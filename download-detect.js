/*
 * download-detect.js — определяет устройство пользователя и подсказывает,
 * какой файл скачивать: Android → APK, Windows → EXE, остальное → веб-версия.
 *
 * Подключение (в конце <body>):
 *   <script src="download-detect.js"></script>
 *
 * Требуется, чтобы на странице были ссылки с классами:
 *   .btn-windows  — кнопка скачивания для Windows (.exe)
 *   .btn-android  — кнопка скачивания для Android (.apk)
 * Необязательно: .btn-main-site — ссылка на веб-версию (для прочих устройств).
 *
 * Скрипт подсвечивает подходящую кнопку, поднимает её наверх и вешает бейдж
 * «Рекомендуем для вашего устройства». Все стили встроены — файл самодостаточный.
 */
(function () {
    "use strict";

    // ── 1. Определяем платформу ────────────────────────────────────────────
    function detectPlatform() {
        var ua = navigator.userAgent || "";
        var uaData = navigator.userAgentData; // современные Chromium-браузеры

        var isAndroid = /Android/i.test(ua);
        // iPadOS 13+ маскируется под Mac — ловим по тач-точкам.
        var isIOS = /iPhone|iPad|iPod/i.test(ua) ||
                    (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
        var isWindows = /Windows|Win64|Win32|WOW64/i.test(ua);

        // userAgentData точнее там, где доступен.
        if (uaData && typeof uaData.platform === "string") {
            var p = uaData.platform.toLowerCase();
            if (p.indexOf("android") >= 0) isAndroid = true;
            else if (p.indexOf("windows") >= 0) isWindows = true;
        }

        if (isAndroid) return "android";
        if (isWindows) return "windows";
        return "other"; // iOS, macOS, Linux и всё прочее → веб-версия
    }

    // ── 2. Встраиваем свои стили (файл не зависит от CSS страницы) ──────────
    function injectStyles() {
        if (document.getElementById("dd-styles")) return;
        var css =
            ".dd-recommended{position:relative;outline:2px solid #38bdf8;" +
            "box-shadow:0 0 22px rgba(56,189,248,.45);transform:scale(1.02);}" +
            ".dd-badge{display:block;text-align:center;font-size:.8rem;font-weight:700;" +
            "color:#38bdf8;margin:4px 0 6px;letter-spacing:.3px;}" +
            ".dd-note{background:rgba(56,189,248,.1);border:1px solid #38bdf8;" +
            "border-radius:12px;padding:12px 14px;margin:0 0 14px;font-size:.9rem;" +
            "color:#cbd5e1;text-align:center;line-height:1.5;}" +
            ".dd-dim{opacity:.6;}";
        var s = document.createElement("style");
        s.id = "dd-styles";
        s.textContent = css;
        document.head.appendChild(s);
    }

    // ── 3. Применяем рекомендацию ──────────────────────────────────────────
    function recommend(btn, label) {
        if (!btn) return;
        btn.classList.add("dd-recommended");
        var badge = document.createElement("span");
        badge.className = "dd-badge";
        badge.textContent = label || "⭐ Рекомендуем для вашего устройства";
        btn.parentNode.insertBefore(badge, btn);
        // Поднимаем рекомендованную кнопку (вместе с бейджем) на самый верх среди кнопок.
        var firstBtn = btn.parentNode.querySelector("a.btn, button.btn");
        if (firstBtn && firstBtn !== btn && firstBtn !== badge) {
            btn.parentNode.insertBefore(badge, firstBtn);
            btn.parentNode.insertBefore(btn, firstBtn);
        }
    }

    function apply() {
        var winBtn = document.querySelector(".btn-windows");
        var andBtn = document.querySelector(".btn-android");
        if (!winBtn && !andBtn) return; // страница без кнопок — тихо выходим

        injectStyles();
        var platform = detectPlatform();
        document.documentElement.setAttribute("data-detected-os", platform);

        if (platform === "android") {
            recommend(andBtn, "⭐ Ваше устройство: Android — рекомендуем этот файл");
            if (winBtn) winBtn.classList.add("dd-dim");
        } else if (platform === "windows") {
            recommend(winBtn, "⭐ Ваше устройство: Windows — рекомендуем этот файл");
            if (andBtn) andBtn.classList.add("dd-dim");
        } else {
            // iOS / macOS / Linux — отдельной сборки нет, предлагаем веб-версию.
            var site = document.querySelector(".btn-main-site");
            var href = site ? site.getAttribute("href") : "https://sqisystem.netlify.app/";
            var note = document.createElement("div");
            note.className = "dd-note";
            note.innerHTML = "На вашем устройстве отдельная сборка не подойдёт — " +
                "откройте <a href=\"" + href + "\" style=\"color:#38bdf8;font-weight:700;\">веб-версию</a>. " +
                "Кнопки ниже — для Windows и Android.";
            var container = (winBtn || andBtn).parentNode;
            var anchor = container.querySelector(".subtitle") || (winBtn || andBtn);
            container.insertBefore(note, anchor.nextSibling ? anchor.nextSibling : (winBtn || andBtn));
            if (winBtn) winBtn.classList.add("dd-dim");
            if (andBtn) andBtn.classList.add("dd-dim");
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", apply);
    } else {
        apply();
    }
})();
