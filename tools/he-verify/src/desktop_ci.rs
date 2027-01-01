//! Guards for the Windows desktop build (`windows-build.yml`) and iOS signing
//! (`ios-build.yml`): pipeline, signing, verification and documents must stay
//! wired the way docs/WINDOWS-APP.md / docs/IOS-APP.md promise.

use crate::util::{js_re, Ctx};
use std::fs;
use std::path::Path;

fn check_no_secrets_in_if(ctx: &mut Ctx, file: &str, text: &str) {
    let re_secrets_if = js_re(r"^\s*if:.*secrets\.");
    for (i, line) in text.split('\n').enumerate() {
        if re_secrets_if.is_match(line) {
            ctx.fail(format!("{file} L{}: secrets в if:", i + 1));
        }
        if line.contains('\t') {
            ctx.fail(format!("{file} L{}: таб в YAML", i + 1));
        }
    }
}

fn must_have_re(ctx: &mut Ctx, file: &str, text: &str, pattern: &str, label: &str) {
    if !js_re(pattern).is_match(text) {
        ctx.fail(format!("{file}: {label}"));
    }
}

/// Разбивает список селекторов по запятым верхнего уровня (не внутри
/// `(...)` / `[...]`), обрезая пробелы у каждого филиала.
fn split_selector_list(selector: &str) -> Vec<&str> {
    let mut parts = Vec::new();
    let mut paren = 0usize;
    let mut bracket = 0usize;
    let mut start = 0usize;
    for (i, ch) in selector.char_indices() {
        match ch {
            '(' => paren += 1,
            ')' => paren = paren.saturating_sub(1),
            '[' => bracket += 1,
            ']' => bracket = bracket.saturating_sub(1),
            ',' if paren == 0 && bracket == 0 => {
                parts.push(selector[start..i].trim());
                start = i + ch.len_utf8();
            }
            _ => {}
        }
    }
    parts.push(selector[start..].trim());
    parts
}

/// Возвращает список обязательных фрагментов CSS, отсутствующих вне
/// комментариев (`/* ... */` не удовлетворяют проверку).
fn css_missing_needles(css: &str, needles: &[&str]) -> Vec<String> {
    let stripped = js_re(r"(?s)/\*.*?\*/").replace_all(css, " ");
    let mut missing = Vec::new();
    for &needle in needles {
        if !stripped.contains(needle) {
            missing.push(needle.to_string());
        }
    }
    missing
}

/// Селекторы верхнего уровня в styles-desktop.css обязаны быть под
/// `html.app-desktop` (кроме @-правил). Возвращает список нарушителей.
fn desktop_css_unscoped_selectors(css: &str) -> Vec<String> {
    let stripped = js_re(r"(?s)/\*.*?\*/").replace_all(css, " ");
    // Конечные @keyframes (from/to/%) — не селекторы: вырезаем их блоки до
    // проверки скоупа (бесконечные анимации запрещены отдельной проверкой).
    let without_keyframes =
        js_re(r"(?s)@keyframes\s+[A-Za-z0-9_-]+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}")
            .replace_all(&stripped, " ");
    let mut bad = Vec::new();
    let mut last = 0usize;
    for (i, ch) in without_keyframes.char_indices() {
        if ch == '{' {
            let raw = without_keyframes[last..i].trim();
            // Вложенные @-правила (например, @starting-style) идут после
            // объявлений родительского правила — проверяем только хвост
            // после последней точки с запятой.
            let sel = match raw.rfind(';') {
                Some(pos) => raw[pos + 1..].trim(),
                None => raw,
            };
            if !sel.is_empty() && !sel.starts_with('@') {
                for branch in split_selector_list(sel) {
                    if branch.is_empty() || branch.starts_with("html.app-desktop") {
                        continue;
                    }
                    let brief: Vec<&str> = branch.split_whitespace().take(10).collect();
                    bad.push(brief.join(" "));
                }
            }
            last = i + 1;
        } else if ch == '}' {
            last = i + 1;
        }
    }
    bad
}

pub fn windows_fails(root: &Path) -> Vec<String> {
    let mut ctx = Ctx::new(root.to_path_buf());
    let wf_rel = ".github/workflows/windows-build.yml";
    let wf = match fs::read(root.join(wf_rel)) {
        Ok(b) => String::from_utf8_lossy(&b).into_owned(),
        Err(e) => {
            ctx.fail(format!("не читается {wf_rel}: {e}"));
            return ctx.fails;
        }
    };
    check_no_secrets_in_if(&mut ctx, wf_rel, &wf);

    for needle in [
        "runs-on: windows-latest",
        "workflow_dispatch:",
        "tags:",
        "Guard cloud secrets",
        "Guard Windows signing secrets",
        "WINDOWS_CERTIFICATE_BASE64: ${{ secrets.WINDOWS_CERTIFICATE_BASE64 }}",
        "WINDOWS_CERTIFICATE_PASSWORD: ${{ secrets.WINDOWS_CERTIFICATE_PASSWORD }}",
        "WIN_CSC_LINK:",
        "WIN_CSC_KEY_PASSWORD: ${{ secrets.WINDOWS_CERTIFICATE_PASSWORD }}",
        "npm run build:windows",
        "Get-AuthenticodeSignature",
        "WINDOWS_SIGNING",
        "scripts/apk-version.mjs resolve",
        "scripts/apk-version.mjs apply",
        "he-windows-installer",
        "he-windows-portable",
        "he-windows-checksums",
        "he-windows-blockmap",
        ".exe.blockmap",
        "BLOCKMAP",
        "he-windows-codesign-cert",
        "scripts/health-engine-codesign.cer",
        "certutil.exe -addstore",
        "actions/cache",
        "SHA256SUMS-windows.txt",
        "gh release create",
        "--target \"$GITHUB_SHA\"",
        "needs.build.outputs.signed",
        "e2e/windows-desktop-smoke.mjs",
        "Check artifact size budgets",
        "HE_DESKTOP_SMOKE_OUT",
        "he-windows-smoke",
        "npm run verify:windows-ci",
        "npm run type-check",
        "npm run test:desktop",
        "INPUT_EXACT",
        "exact:",
        "inputs.commit || github.sha",
        "Validate commit input",
    ] {
        if !wf.contains(needle) {
            ctx.fail(format!("windows-build.yml: нет «{needle}»"));
        }
    }
    for var in [
        "VITE_SUPABASE_URL",
        "VITE_SUPABASE_ANON_KEY",
        "VITE_CRYPTO_KEY",
    ] {
        let pat = format!(r"{var}:\s*\$\{{\{{\s*secrets\.{var}\s*\}}\}}");
        if !js_re(&pat).is_match(&wf) {
            ctx.fail(format!(
                "windows-build.yml: не прокидывает {var} из secrets"
            ));
        }
    }
    must_have_re(
        &mut ctx,
        wf_rel,
        &wf,
        r"if:\s*(\$\{\{\s*)?steps\.signing\.outputs\.signed == 'true'\s*(\}\})?",
        "build не разделён на signed/unsigned по сертификату",
    );
    must_have_re(
        &mut ctx,
        wf_rel,
        &wf,
        r"if:\s*\$\{\{\s*needs\.prepare\.outputs\.publish == 'true'\s*\}\}",
        "publish не учитывает workflow_dispatch",
    );
    must_have_re(
        &mut ctx,
        wf_rel,
        &wf,
        r"if:\s*\$env:WINDOWS_CERTIFICATE_BASE64|if:\s*steps\.signing\.outputs\.signed",
        "нет гейта подписи",
    );
    must_have_re(
        &mut ctx,
        wf_rel,
        &wf,
        r"if\s*\(\$sig\.Status -ne 'Valid'\)\s*\{\s*throw",
        "verify-шаг не требует Valid Authenticode при включённой подписи",
    );
    must_have_re(
        &mut ctx,
        wf_rel,
        &wf,
        r#"gh release upload "\$TAG" \$FILES --clobber"#,
        "publish не загружает Windows-артефакты в релиз",
    );
    if wf.contains("continue-on-error: true") {
        ctx.fail(
            "windows-build.yml: continue-on-error: true запрещён — desktop smoke обязан валить сборку и релиз",
        );
    }
    match wf.find("\n  publish:\n").map(|pos| &wf[pos..]) {
        Some(publish) => {
            if !publish.contains("sha256sum -c SHA256SUMS-windows.txt") {
                ctx.fail(
                    "windows-build.yml: publish не проверяет контрольные суммы (sha256sum -c SHA256SUMS-windows.txt)",
                );
            }
            if !publish.contains("gh release edit") {
                ctx.fail(
                    "windows-build.yml: publish не обновляет notes существующего релиза (gh release edit)",
                );
            }
            if !publish.contains("<!-- windows-assets -->") {
                ctx.fail(
                    "windows-build.yml: publish не содержит маркер секции Windows <!-- windows-assets -->",
                );
            }
        }
        None => ctx.fail("windows-build.yml: не найден job publish"),
    }

    // Desktop-стили подключаются только для платформы desktop и не должны
    // протекать в APK/iOS/web: все селекторы обязаны начинаться с html.app-desktop.
    if let Some(desktop_css) = ctx.read("src/styles-desktop.css") {
        for raw in ["#00e68a", "#c9f73a"] {
            if desktop_css.to_lowercase().contains(raw) {
                ctx.fail(format!("styles-desktop.css: сырой акцент {raw} вне var()"));
            }
        }
        for needle in [
            ".d-titlebar",
            ".d-sidebar",
            ".d-command-trigger",
            ".d-nav-group-title",
            ".d-palette",
            ".d-dialog",
            ".d-home",
            ".d-kpi",
            ".d-week-bars",
        ] {
            if !desktop_css.contains(needle) {
                ctx.fail(format!(
                    "styles-desktop.css: нет «{needle}» (оболочка Precision Console)"
                ));
            }
        }
        let unscoped = desktop_css_unscoped_selectors(&desktop_css);
        if !unscoped.is_empty() {
            ctx.fail(format!(
                "styles-desktop.css: {} селектор(ов) без html.app-desktop — {}",
                unscoped.len(),
                unscoped.join(" | ")
            ));
        }
    }
    if let Some(ws_css) = ctx.read("src/styles-desktop-workspace.css") {
        for raw in ["#00e68a", "#c9f73a"] {
            if ws_css.to_lowercase().contains(raw) {
                ctx.fail(format!(
                    "styles-desktop-workspace.css: сырой акцент {raw} вне var()"
                ));
            }
        }
        let ws_no_comments = js_re(r"(?s)/\*.*?\*/").replace_all(&ws_css, " ");
        let missing = css_missing_needles(
            &ws_no_comments,
            &[
                ".d-tab-rail",
                ".d-ambient",
                ".d-split",
                ".d-split-divider",
                ".d-palette-overlay",
                ".d-switcher",
                ".d-drawer",
                ".d-sheet",
                ".d-context-menu",
                ".d-hub",
                ".d-hub-card",
                ".d-start",
                ".d-page-header",
                ".d-kpi2",
                ".d-seg",
                ".d-utabs",
                ".d-findbar",
                "--g-chrome-bg",
                "--g-overlay-bg",
                "--g-floating-bg",
                "--g-ambient-1",
                "--elev-4",
                "--glow-accent",
                "--dur-3",
                "--ease-out",
                "--d-top-h: 88px",
                "--d-rail-h: 40px",
                "prefers-reduced-motion",
                "prefers-reduced-transparency",
                "forced-colors: active",
                "prefers-contrast: more",
                "data-glass='off'",
                "data-density='compact'",
                "data-motion='reduced'",
                "backdrop-filter",
            ],
        );
        for needle in missing {
            ctx.fail(format!(
                "styles-desktop-workspace.css: нет «{needle}» (Precision Glass Workspace)"
            ));
        }
        if ws_no_comments.contains("infinite") {
            ctx.fail(
                "styles-desktop-workspace.css: infinite-анимации запрещены (только конечные переходы/входы)",
            );
        }
        let missing = css_missing_needles(
            &ws_no_comments,
            &[
                "@starting-style",
                "--enter-delay",
                ".d-ambient-art",
                ".d-ambient-ecg",
                "--g-aurora-1",
                ".d-hub-card--summary",
                ".d-hub-summary",
                ".d-hub-metric",
                ".d-hub-meter",
                ".d-start-grid",
                ".d-home-status",
                ".d-kpi-meter",
                ".d-empty-icon",
                ".d-card-icon",
            ],
        );
        for needle in missing {
            ctx.fail(format!(
                "styles-desktop-workspace.css: нет «{needle}» (Bioforge Glass)"
            ));
        }
        let missing = css_missing_needles(
            &ws_no_comments,
            &[
                "@property --g-domain",
                "--font-display",
                "--font-mono",
                "--g-grain-opacity",
                ".d-ambient-grain",
                ".d-ambient-vectors",
                ".d-ambient-lattice",
                ".d-ambient-capsules",
                ".d-card--hero",
                ".d-toolbar",
                // Bioforge Atlas 3.0 (волны 2–5): оболочки экранов, Quick Capture,
                // превью вкладок, онбординг, «Что нового», keybindings и состояния.
                ".d-screen-shell",
                ".d-qc-panel",
                ".d-tab-preview",
                ".d-palette-preview",
                ".d-onboarding-card",
                ".d-whatsnew-card",
                ".d-keybinding-key",
                ".d-home-dial",
                ".d-widget-tools",
                ".d-nav-group-toggle",
                ".d-titlebar-crumb-btn",
                ".d-status-cluster",
                ".d-split-drop",
                ".d-dialog-input",
                ".d-weekly-row",
                ".d-insight",
                ".d-table-wrap",
                ".d-inspector",
                ".d-banner",
                ".d-error-state",
                ".d-sparkline-path",
                ".d-skip-link",
                ".d-sr-only",
            ],
        );
        for needle in missing {
            ctx.fail(format!(
                "styles-desktop-workspace.css: нет «{needle}» (Bioforge Atlas)"
            ));
        }
        let unscoped = desktop_css_unscoped_selectors(&ws_css);
        if !unscoped.is_empty() {
            ctx.fail(format!(
                "styles-desktop-workspace.css: {} селектор(ов) без html.app-desktop — {}",
                unscoped.len(),
                unscoped.join(" | ")
            ));
        }
        // Blur-бюджет: backdrop-filter с blur() только у оверлеев (палитра,
        // switcher, drawer, sheet, dialog, context menu, findbar), не у карточек/хрома.
        for chunk in ws_no_comments.split('}') {
            if let Some(open) = chunk.rfind('{') {
                let selector = chunk[..open].trim();
                let body = &chunk[open + 1..];
                if body.contains("backdrop-filter") && body.contains("blur(") {
                    let allowed = [
                        "d-palette",
                        "d-dialog",
                        "d-switcher",
                        "d-drawer",
                        "d-sheet",
                        "d-context-menu",
                        "d-findbar",
                        "d-overlay",
                    ];
                    let offenders: Vec<&str> = split_selector_list(selector)
                        .into_iter()
                        .filter(|branch| {
                            !branch.is_empty()
                                && !allowed.iter().any(|token| branch.contains(token))
                        })
                        .collect();
                    if !offenders.is_empty() {
                        let brief = offenders
                            .iter()
                            .map(|branch| {
                                branch
                                    .split_whitespace()
                                    .take(8)
                                    .collect::<Vec<_>>()
                                    .join(" ")
                            })
                            .collect::<Vec<_>>()
                            .join(" | ");
                        ctx.fail(format!(
                            "styles-desktop-workspace.css: backdrop-filter вне оверлеев — {brief}"
                        ));
                    }
                }
            }
        }
    }
    if let Some(tab_rail) = ctx.read("src/ui/desktop/DesktopTabRail.tsx") {
        for needle in [
            "role=\"tablist\"",
            "role=\"tab\"",
            "aria-selected",
            "aria-keyshortcuts",
            "onDragStart",
            "onContextMenu",
            "d-tab-rail",
        ] {
            if !tab_rail.contains(needle) {
                ctx.fail(format!("DesktopTabRail.tsx: нет «{needle}»"));
            }
        }
    }
    if let Some(switcher) = ctx.read("src/ui/desktop/DesktopTabSwitcher.tsx") {
        for needle in [
            "role=\"dialog\"",
            "aria-modal=\"true\"",
            "role=\"listbox\"",
            "aria-selected",
            "aria-activedescendant",
        ] {
            if !switcher.contains(needle) {
                ctx.fail(format!("DesktopTabSwitcher.tsx: нет «{needle}»"));
            }
        }
    }
    if let Some(split_pane) = ctx.read("src/ui/desktop/DesktopSplitPane.tsx") {
        for needle in [
            "role=\"separator\"",
            "aria-orientation=\"vertical\"",
            "aria-valuenow",
            "aria-valuemin",
            "aria-valuemax",
            "d-split-divider",
        ] {
            if !split_pane.contains(needle) {
                ctx.fail(format!("DesktopSplitPane.tsx: нет «{needle}»"));
            }
        }
    }
    if let Some(workspace_root) = ctx.read("src/ui/desktop/DesktopWorkspaceRoot.tsx") {
        for needle in [
            "useDesktopWorkspace",
            "DesktopSplitPane",
            "DesktopStart",
            "d-workspace",
        ] {
            if !workspace_root.contains(needle) {
                ctx.fail(format!("DesktopWorkspaceRoot.tsx: нет «{needle}»"));
            }
        }
    }
    if let Some(app_tsx) = ctx.read("src/App.tsx") {
        for needle in [
            "DesktopChrome",
            "DesktopWorkspaceRoot",
            "DesktopHubLanding",
            "desktop-workspace-store",
            "workspaceActions",
            "data-desktop-tab",
        ] {
            if !app_tsx.contains(needle) {
                ctx.fail(format!("src/App.tsx: нет «{needle}» (Windows-оболочка)"));
            }
        }
    }
    if let Some(main_tsx) = ctx.read("src/main.tsx") {
        if !main_tsx.contains("import('./styles-desktop.css')") {
            ctx.fail("src/main.tsx: нет динамического import('./styles-desktop.css')");
        }
        if main_tsx.contains("import './styles-desktop.css'") {
            ctx.fail(
                "src/main.tsx: styles-desktop.css импортирован статически (попадёт в APK/iOS/web)",
            );
        }
        if !main_tsx.contains("if (platform === 'desktop')") {
            ctx.fail("src/main.tsx: styles-desktop.css не под гейтом platform === 'desktop'");
        }
        if !main_tsx.contains("import('./core/desktop-shell')") {
            ctx.fail("src/main.tsx: нет динамического import('./core/desktop-shell')");
        }
        if main_tsx.contains("from './core/desktop-shell'")
            || main_tsx.contains("import './core/desktop-shell'")
        {
            ctx.fail("src/main.tsx: desktop-shell импортирован статически (попадёт в APK/iOS/web)");
        }
        if !main_tsx.contains("import('./styles-desktop-workspace.css')") {
            ctx.fail("src/main.tsx: нет динамического import('./styles-desktop-workspace.css')");
        }
        if main_tsx.contains("import './styles-desktop-workspace.css'") {
            ctx.fail(
                "src/main.tsx: styles-desktop-workspace.css импортирован статически (попадёт в APK/iOS/web)",
            );
        }
        if !main_tsx.contains("import('./core/desktop-prefs')") {
            ctx.fail("src/main.tsx: нет динамического import('./core/desktop-prefs')");
        }
        if main_tsx.contains("from './core/desktop-prefs'")
            || main_tsx.contains("import './core/desktop-prefs'")
        {
            ctx.fail("src/main.tsx: desktop-prefs импортирован статически (попадёт в APK/iOS/web)");
        }
    }

    for (rel, label) in [
        (
            "src/core/desktop-shell.ts",
            "Windows-оболочка сворачиваемой навигации",
        ),
        (
            "src/core/desktop-lock.ts",
            "Windows-блокировка входа (PIN/Hello)",
        ),
        (
            "src/ui/desktop/DesktopWindowsCard.tsx",
            "карточка настроек трея/автозапуска",
        ),
        (
            "src/ui/desktop/DesktopSecurityCard.tsx",
            "карточка безопасности Windows",
        ),
        (
            "src/ui/desktop/DesktopAppLock.tsx",
            "экран блокировки Windows",
        ),
        (
            "desktop/reminder-store.cjs",
            "хранилище напоминаний Windows",
        ),
        (
            "desktop/reminder-tasks.cjs",
            "фоновые задачи напоминаний Windows",
        ),
        (
            "desktop/reminder-sync-log.cjs",
            "журнал синхронизации фоновых задач напоминаний",
        ),
        ("desktop/updater.cjs", "движок автообновлений Windows"),
        (
            "desktop/blockmap.cjs",
            "дифференциальные обновления Windows",
        ),
        (
            "desktop/notification-actions.cjs",
            "действия уведомлений Windows",
        ),
        (
            "desktop/update-history.cjs",
            "история автообновлений Windows",
        ),
        (
            "desktop/nsis-uninstall.nsh",
            "NSIS-хук деинсталляции Windows (протокол/задачи/автозапуск)",
        ),
        (
            "desktop/ipc-validators.cjs",
            "чистые валидаторы IPC Windows (D-04/D-15)",
        ),
        ("scripts/diagnose-windows.mjs", "диагностика Windows-версии"),
        (
            "scripts/sign-windows-local.ps1",
            "локальная самоподписанная подпись Windows",
        ),
        (
            "desktop/speech-caps.cjs",
            "диктовка Windows (System.Speech)",
        ),
        (
            "desktop/deep-links.cjs",
            "deep links healthengine:// Windows",
        ),
        (
            "src/core/pl-set-video-store.ts",
            "хранилище видео подхода Windows (IndexedDB)",
        ),
        (
            "src/core/desktop-reminder-driver.ts",
            "драйвер напоминаний Windows (main-планировщик)",
        ),
        (
            "src/engines/desktop-dictation.ts",
            "диктовка Windows в renderer",
        ),
        (
            "src/engines/tinyasr-dictation.ts",
            "офлайн-диктовка Windows (tinyasr WASM)",
        ),
        (
            "public/tinyasr/tinyasr-worker.js",
            "Web Worker tinyasr для диктовки Windows",
        ),
        ("public/tinyasr/NOTICE.md", "атрибуция и лицензия tinyasr"),
        (
            "src/core/desktop-deep-link-target.ts",
            "нормализация deep links Windows в renderer",
        ),
        (
            "src/ui/desktop/DesktopUpdateCard.tsx",
            "карточка обновлений Windows",
        ),
        (
            "src/ui/desktop/update-text.ts",
            "тексты автообновлений Windows",
        ),
        ("desktop/desktop-settings.cjs", "настройки Windows-оболочки"),
        ("desktop/diagnostics-log.cjs", "журнал диагностики Windows"),
        ("desktop/hello-consent.cjs", "согласие Windows Hello"),
        (
            "desktop/windows-shell.cjs",
            "интеграция с оболочкой Windows (title bar overlay, Jump List, прогресс)",
        ),
        (
            "scripts/health-engine-codesign.cer",
            "публичный сертификат подписи Windows",
        ),
        (
            "docs/WINDOWS-APP-MASTER-PLAN.md",
            "мастер-план Windows-версии",
        ),
        (
            "src/core/desktop-command-palette.ts",
            "каталог и поиск команд Windows-палитры",
        ),
        (
            "src/core/desktop-shortcuts.ts",
            "горячие клавиши Windows-оболочки",
        ),
        ("src/core/desktop-home-data.ts", "данные «Пульта» Windows"),
        (
            "src/ui/desktop/screens/desktop-hub-props.ts",
            "общий тип DesktopHubProps (R-10/L34)",
        ),
        (
            "src/ui/desktop/DesktopChrome.tsx",
            "оболочка Windows (chrome)",
        ),
        (
            "src/ui/desktop/DesktopTitleBar.tsx",
            "строка заголовка Windows",
        ),
        ("src/ui/desktop/DesktopSidebar.tsx", "сайдбар Windows"),
        (
            "src/ui/desktop/DesktopCommandPalette.tsx",
            "командная палитра Windows",
        ),
        (
            "src/ui/desktop/DesktopShortcutsDialog.tsx",
            "диалог горячих клавиш Windows",
        ),
        ("src/ui/desktop/DesktopHome.tsx", "«Пульт» Windows"),
        ("src/ui/desktop/DesktopIcons.tsx", "иконки Windows-оболочки"),
        (
            "src/ui/desktop/DesktopAmbientArt.tsx",
            "анатомический фон Windows (Bioforge Glass)",
        ),
        (
            "src/core/desktop-workspace.ts",
            "модель рабочего пространства Windows (вкладки/сплит)",
        ),
        (
            "src/core/desktop-workspace-store.ts",
            "store рабочего пространства Windows",
        ),
        (
            "src/core/desktop-prefs.ts",
            "настройки внешности Windows (тема/плотность/стекло/движение)",
        ),
        (
            "src/core/desktop-data-search.ts",
            "поиск по данным в Windows-палитре",
        ),
        (
            "src/styles-desktop-workspace.css",
            "desktop-стили Precision Glass Workspace",
        ),
        ("src/ui/desktop/DesktopTabRail.tsx", "лента вкладок Windows"),
        (
            "src/ui/desktop/DesktopTabSwitcher.tsx",
            "switcher вкладок Ctrl+Tab",
        ),
        (
            "src/ui/desktop/DesktopSplitPane.tsx",
            "сплит панелей Windows",
        ),
        (
            "src/ui/desktop/DesktopWorkspaceRoot.tsx",
            "корень рабочего пространства Windows",
        ),
        (
            "src/ui/desktop/DesktopHubLanding.tsx",
            "лендинги хабов Windows",
        ),
        ("src/ui/desktop/DesktopPageHeader.tsx", "PageHeader Windows"),
        (
            "src/ui/desktop/DesktopSegmentedTabs.tsx",
            "SegmentedTabs Windows",
        ),
        (
            "src/ui/desktop/DesktopUnderlineTabs.tsx",
            "UnderlineTabs Windows",
        ),
        ("src/ui/desktop/DesktopKpiCard.tsx", "KpiCard Windows"),
        ("src/ui/desktop/DesktopDrawer.tsx", "Drawer Windows"),
        ("src/ui/desktop/DesktopSkeleton.tsx", "Skeleton Windows"),
        ("src/ui/desktop/DesktopEmptyState.tsx", "EmptyState Windows"),
        ("src/ui/desktop/DesktopStart.tsx", "вкладка «Старт» Windows"),
        (
            "src/ui/desktop/DesktopSettingsSheet.tsx",
            "лист настроек Windows",
        ),
        (
            "src/ui/desktop/DesktopFindBar.tsx",
            "поиск по странице Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopHubTraining.tsx",
            "хаб Тренинг Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopHubNutrition.tsx",
            "хаб Питание Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopHubLabs.tsx",
            "хаб Анализы Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopHubRisks.tsx",
            "хаб Риски Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopHubPharma.tsx",
            "хаб Фарма Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopHubSupport.tsx",
            "хаб БАДы Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopTrainingWorkspace.tsx",
            "рабочее пространство Тренинг Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopNutritionWorkspace.tsx",
            "рабочее пространство Питание Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopLabsWorkspace.tsx",
            "рабочее пространство Анализы Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopRisksWorkspace.tsx",
            "рабочее пространство Риски Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopPharmaWorkspace.tsx",
            "рабочее пространство Фарма Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopSupportWorkspace.tsx",
            "рабочее пространство БАДы Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopNotesWorkspace.tsx",
            "рабочее пространство Заметки Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopCalendarWorkspace.tsx",
            "рабочее пространство Календарь Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopJournalWorkspace.tsx",
            "рабочее пространство Журнал Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopCoachWorkspace.tsx",
            "рабочее пространство Коуч Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopArticlesWorkspace.tsx",
            "рабочее пространство Статьи Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopMarketplaceWorkspace.tsx",
            "рабочее пространство Маркетплейс Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopProfileWorkspace.tsx",
            "рабочее пространство Профиль Windows",
        ),
        (
            "src/ui/desktop/screens/DesktopHealthHub.tsx",
            "хаб Здоровье Windows",
        ),
        (
            "src/core/desktop-quick-capture.ts",
            "парсер Quick Capture Windows",
        ),
        (
            "src/core/desktop-workspaces.ts",
            "рабочие пространства (пресеты раскладки) Windows",
        ),
        (
            "src/core/desktop-search-modes.ts",
            "режимы поиска Windows-палитры",
        ),
        (
            "src/core/desktop-keybindings.ts",
            "переназначаемые горячие клавиши Windows",
        ),
        (
            "src/core/desktop-onboarding.ts",
            "онбординг Windows-оболочки",
        ),
        (
            "src/core/desktop-whats-new.ts",
            "«Что нового» Windows-оболочки",
        ),
        (
            "src/core/desktop-quick-capture-apply.ts",
            "применение Quick Capture Windows",
        ),
        (
            "src/core/desktop-home-layout.ts",
            "раскладка «Пульта» Windows",
        ),
        ("src/core/desktop-storage.ts", "хранилище Windows-данных"),
        ("src/ui/desktop/DesktopToolbar.tsx", "Toolbar Windows"),
        ("src/ui/desktop/DesktopCard.tsx", "Card tiers Windows"),
        ("src/ui/desktop/DesktopDataTable.tsx", "DataTable Windows"),
        ("src/ui/desktop/DesktopInspector.tsx", "Inspector Windows"),
        ("src/ui/desktop/DesktopBanner.tsx", "Banner Windows"),
        ("src/ui/desktop/DesktopErrorState.tsx", "ErrorState Windows"),
        ("src/ui/desktop/DesktopSparkline.tsx", "Sparkline Windows"),
        ("src/ui/desktop/useCountUp.ts", "count-up чисел Windows"),
        (
            "src/ui/desktop/DesktopQuickCapture.tsx",
            "Quick Capture Windows",
        ),
        (
            "src/ui/desktop/DesktopTabPreview.tsx",
            "превью вкладки Windows",
        ),
        ("src/ui/desktop/DesktopOnboarding.tsx", "онбординг Windows"),
        ("src/ui/desktop/DesktopWhatsNew.tsx", "«Что нового» Windows"),
        (
            "src/ui/desktop/DesktopTodayDial.tsx",
            "циферблат «Сегодня» Windows",
        ),
        (
            "src/ui/desktop/DesktopScreenShell.tsx",
            "оболочка экрана Windows",
        ),
        (
            "src/ui/desktop/DesktopStoragePanel.tsx",
            "панель хранилища Windows",
        ),
        (
            "src/ui/desktop/DesktopDiagnosticsPanel.tsx",
            "панель диагностики Windows",
        ),
        ("src/ui/desktop/desktop-export.ts", "экспорт Windows-данных"),
        ("src/styles-desktop.css", "desktop-стили экранов"),
        ("desktop/main.cjs", "main-процесс Electron"),
        ("desktop/preload.cjs", "preload с мостом window.heDesktop"),
        ("desktop/schedule.cjs", "планировщик уведомлений"),
        ("desktop/build/icon.ico", "иконка Windows ICO"),
        ("desktop/build/icon.png", "иконка Windows PNG"),
        ("electron-builder.cjs", "конфиг electron-builder"),
        ("scripts/build-windows.mjs", "скрипт сборки Windows"),
        ("scripts/build-windows-icon.mjs", "скрипт иконки Windows"),
        ("e2e/windows-desktop-smoke.mjs", "e2e-смоук Windows"),
        ("docs/WINDOWS-APP.md", "документация Windows-версии"),
    ] {
        ctx.must_exist(rel, label);
    }

    // Wave 1 «Bioforge Atlas»: визуальный слой, утилиты и мост масштаба UI.
    for (rel, needles) in [
        (
            "src/ui/desktop/DesktopChrome.tsx",
            &["data-desktop-section"][..],
        ),
        // Skip-link — первый фокусируемый элемент: рендерится в App до <main>,
        // т.к. DesktopChrome (title bar/лента/сайдбар) идёт после контента.
        ("src/App.tsx", &["d-skip-link", "DesktopSkipLink"][..]),
        (
            "src/ui/desktop/DesktopAmbientArt.tsx",
            &["d-ambient-grain", "useAmbientParallax"][..],
        ),
        // R-10/L34 (волна W7): пауза rAF в неактивной панели сплита реально
        // подключена — контекст активной панели + потребитель useCountUp.
        (
            "src/ui/desktop/DesktopWorkspaceRoot.tsx",
            &["DesktopPaneActiveContext", "useDesktopPaneActive"][..],
        ),
        (
            "src/ui/desktop/useCountUp.ts",
            &["useDesktopPaneActive"][..],
        ),
        (
            "src/ui/desktop/DesktopHome.tsx",
            &["DesktopSparkline", "useCountUp", "DesktopErrorState"][..],
        ),
        (
            "src/ui/desktop/screens/DesktopHubLabs.tsx",
            &["DesktopPageHeader", "DesktopErrorState"][..],
        ),
        (
            "src/ui/desktop/screens/DesktopHubTraining.tsx",
            &["DesktopPageHeader", "DesktopErrorState"][..],
        ),
        (
            "src/core/desktop-prefs.ts",
            &["he_desktop_ui_scale_v1", "themeMode"][..],
        ),
        (
            "src/ui/desktop/DesktopSettingsSheet.tsx",
            &["setDesktopUiScale", "setDesktopThemeMode"][..],
        ),
        ("desktop/main.cjs", &["he:set-ui-zoom"][..]),
        ("desktop/preload.cjs", &["setUiZoom"][..]),
    ] {
        if let Some(text) = ctx.read(rel) {
            for needle in needles {
                if !text.contains(needle) {
                    ctx.fail(format!("{rel}: нет «{needle}» (Bioforge Atlas)"));
                }
            }
        }
    }

    // Waves 2–5 «Bioforge Atlas 3.0»: диагностика, Hello, мультиокно, команды,
    // Quick Capture, онбординг, «Что нового», keybindings, хранилище и экспорт.
    for (rel, needles) in [
        (
            "desktop/main.cjs",
            &[
                "he:diag-bundle",
                "he:diag-open-folder",
                "he:hello-availability",
                "he:hello-verify",
                "he:open-new-window",
                "he:window-route",
                "he:desktop-command",
                "he:set-ui-zoom",
                "applyThumbarButtons",
                "applyOverlayIcon",
                "includePrerelease",
            ][..],
        ),
        (
            "desktop/preload.cjs",
            &[
                "getDiagnosticsBundle",
                "openDiagnosticsFolder",
                "helloAvailability",
                "helloVerify",
                "openNewWindow",
                "onWindowRoute",
                "onDesktopCommand",
                "setUiZoom",
                "betaChannel",
            ][..],
        ),
        (
            "electron-builder.cjs",
            &["desktop/diagnostics-log.cjs", "desktop/hello-consent.cjs"][..],
        ),
        (
            "src/ui/desktop/DesktopChrome.tsx",
            &[
                "DesktopQuickCapture",
                "DesktopOnboarding",
                "DesktopWhatsNew",
                "he:desktop-quick-capture",
                "he:desktop-open-workspace",
                "applyPreset",
                "data-desktop-section",
                "desktopOnDesktopCommand",
            ][..],
        ),
        (
            "src/ui/desktop/DesktopTabRail.tsx",
            &["DesktopTabPreview", "application/x-he-tab"][..],
        ),
        (
            "src/ui/desktop/DesktopHome.tsx",
            &[
                "DesktopTodayDial",
                "loadHomeLayout",
                "saveHomeLayout",
                "d-home-edit-toggle",
            ][..],
        ),
        (
            "src/ui/desktop/DesktopSidebar.tsx",
            &[
                "he_desktop_sidebar_groups_v1",
                "data-side-section=\"workspaces\"",
            ][..],
        ),
        (
            "src/ui/desktop/DesktopSettingsSheet.tsx",
            &[
                "DesktopStoragePanel",
                "DesktopDiagnosticsPanel",
                "keys",
                "betaChannel",
                "he:desktop-whats-new",
                "resetOnboarding",
            ][..],
        ),
        (
            "src/core/desktop-shortcuts.ts",
            &["loadKeybindings", "SHORTCUT_TO_BINDING"][..],
        ),
        (
            "src/App.tsx",
            &[
                "DesktopScreenShell",
                "DesktopTrainingWorkspace",
                "desktopOnWindowRoute",
                "he:desktop-open-workspace",
            ][..],
        ),
        (
            "desktop/windows-shell.cjs",
            &["applyThumbarButtons", "applyOverlayIcon"][..],
        ),
        (
            "desktop/deep-links.cjs",
            &["'quick'", "'workspace'", "'note'"][..],
        ),
        ("desktop/updater.cjs", &["includePrerelease"][..]),
    ] {
        if let Some(text) = ctx.read(rel) {
            for needle in needles {
                if !text.contains(needle) {
                    ctx.fail(format!("{rel}: нет «{needle}» (Bioforge Atlas 3.0)"));
                }
            }
        }
    }

    if let Some(main_js) = ctx.read("desktop/main.cjs") {
        for needle in [
            "protocol.registerSchemesAsPrivileged",
            "protocol.handle",
            "contextIsolation: true",
            "nodeIntegration: false",
            "sandbox: true",
            "setWindowOpenHandler",
            "he:save-file",
            "he:schedule-notification",
            "he:schedule-recurring-notification",
            "he:print-html",
            "he:get-update-state",
            "he:get-update-history",
            "he:check-update",
            "he:install-update",
            "he:get-update-rollback",
            "he:install-rollback",
            "he:update-status",
            "he:get-reminder-task-status",
            "he:sync-reminder-tasks",
            "he:speech-caps",
            "he:speech-recognize",
            "he:consume-deep-link",
            "he:deep-link",
            "setAsDefaultProtocolClient",
            "he:get-idle-seconds",
            "he:system-lock",
            "he:lock-now",
            "he:toggle-nav",
            "he:find-in-page",
            "he:stop-find-in-page",
            "found-in-page",
            "findInPage",
            "stopFindInPage",
            "CmdOrCtrl+B",
            "he:get-desktop-settings",
            "he:set-desktop-settings",
            "he:set-wake-lock",
            "he:set-titlebar-theme",
            "he:window-visibility",
            "windows-shell.cjs",
            "titleBarStyle: 'hidden'",
            "titleBarOverlay",
            "setTitleBarOverlay",
            "applyJumpList",
            "applyTaskbarProgress",
            "reminder-store.cjs",
            "reminder-tasks.cjs",
            "reminder-sync-log.cjs",
            "updater.cjs",
            "notification-actions.cjs",
            "update-history.cjs",
            "speech-caps.cjs",
            "deep-links.cjs",
            "desktop-settings.cjs",
            "scheduled-notifications.json",
            "update-history.json",
            "update-rollback-hold.json",
            "estimateRequiredDiskBytes",
            "checkDiskSpace",
            "powerSaveBlocker",
            "setLoginItemSettings",
            "new Tray",
            "setPermissionRequestHandler",
            "verifyAuthenticode",
            "fetchChecksum",
            // W8 (D-10/11/13/15/16/18/20): издатель, откат, IPC-gate, CSP, дампы, тема ОС.
            "handleTrusted",
            "createIpcGate",
            "evaluatePublisherPolicy",
            "verifyRollbackInstaller",
            "writeInstallerMeta",
            "isInstallerMetaFresh",
            "extractInlineScriptHashes",
            "STATIC_ASSET_CSP",
            "broadcastToWindows",
            "crashReporter.start(",
            "nativeTheme.on('updated'",
        ] {
            if !main_js.contains(needle) {
                ctx.fail(format!("desktop/main.cjs: нет «{needle}»"));
            }
        }
        if main_js.contains("nodeIntegration: true") || main_js.contains("contextIsolation: false")
        {
            ctx.fail("desktop/main.cjs: ослаблена изоляция renderer'а");
        }
        if !main_js.contains("CONTENT_SECURITY_POLICY") {
            ctx.fail("desktop/main.cjs: нет CSP для app://");
        }
    }
    if let Some(preload) = ctx.read("desktop/preload.cjs") {
        for needle in [
            "contextBridge.exposeInMainWorld('heDesktop'",
            "isDesktop: true",
            "saveTextFile",
            "scheduleNotification",
            "scheduleRecurringNotification",
            "getUpdateState",
            "getUpdateHistory",
            "checkUpdate",
            "installUpdate",
            "getUpdateRollback",
            "installRollback",
            "onUpdateStatus",
            "getReminderTaskStatus",
            "syncReminderTasks",
            "getSpeechCapabilities",
            "recognizeSpeech",
            "consumeDeepLink",
            "onDeepLink",
            "onToggleNav",
            "findInPage",
            "stopFindInPage",
            "he:found-in-page",
            "getDesktopSettings",
            "setDesktopSettings",
            "setWakeLock",
            "setTitleBarTheme",
            "onWindowVisibility",
            "getIdleSeconds",
            "onSystemLock",
            "onLockNow",
        ] {
            if !preload.contains(needle) {
                ctx.fail(format!("desktop/preload.cjs: нет «{needle}»"));
            }
        }
        if preload.contains("nodeIntegration") || preload.contains("require('node:fs')") {
            ctx.fail("desktop/preload.cjs: Node API не должны течь в renderer");
        }
    }
    if let Some(builder) = ctx.read("electron-builder.cjs") {
        for needle in [
            "appId: 'com.healthengine.app'",
            "nsis",
            "HealthEngine-Setup-",
            "HealthEngine-${version}-windows-${arch}.${ext}",
            "signtoolOptions",
            "signingHashAlgorithms: ['sha256']",
            "rfc3161TimeStampServer",
            "desktop/main.cjs",
            "desktop/preload.cjs",
            "desktop/schedule.cjs",
            "desktop/reminder-store.cjs",
            "desktop/reminder-tasks.cjs",
            "desktop/reminder-sync-log.cjs",
            "desktop/updater.cjs",
            "desktop/blockmap.cjs",
            "desktop/update-history.cjs",
            "desktop/speech-caps.cjs",
            "desktop/deep-links.cjs",
            "desktop/windows-shell.cjs",
            "desktop/notification-actions.cjs",
            "desktop/desktop-settings.cjs",
            "electronLanguages",
            "!node_modules/**/*",
            "desktop/ipc-validators.cjs",
            "desktop/nsis-uninstall.nsh",
        ] {
            if !builder.contains(needle) {
                ctx.fail(format!("electron-builder.cjs: нет «{needle}»"));
            }
        }
        if builder.contains("certificatePassword:") || builder.contains("certificatePassword =") {
            ctx.fail("electron-builder.cjs: пароль сертификата не должен храниться в конфиге");
        }
    }
    if let Some(updater) = ctx.read("desktop/updater.cjs") {
        for needle in [
            "sha256File",
            "verifyChecksum",
            "verifyAuthenticode",
            "installerArgs",
            "isAllowedInstallerUrl",
            "isAllowedDownloadFinalUrl",
            "fetchChecksum",
            "downloadInstaller",
            "fetchReleaseFeed",
            "blockmap.cjs",
            "isAllowedBlockmapUrl",
            "estimateRequiredDiskBytes",
            "checkDiskSpace",
            "disk-space",
            "--updated",
            "/S",
            "evaluatePublisherPolicy",
            "verifyRollbackInstaller",
            "writeInstallerMeta",
            "isInstallerMetaFresh",
        ] {
            if !updater.contains(needle) {
                ctx.fail(format!("desktop/updater.cjs: нет «{needle}»"));
            }
        }
        if updater.contains("rejectUnauthorized: false") {
            ctx.fail("desktop/updater.cjs: отключена проверка TLS-сертификата");
        }
    }
    if let Some(pkg) = ctx.read("package.json") {
        for needle in [
            "\"build:windows\"",
            "\"build:windows:icon\"",
            "\"e2e:windows\"",
            "\"diagnose:windows\"",
            "\"sign:windows:local\"",
            "\"verify:windows-ci\"",
            "\"verify:ios-ci\"",
            "\"main\": \"desktop/main.cjs\"",
        ] {
            if !pkg.contains(needle) {
                ctx.fail(format!("package.json: нет «{needle}»"));
            }
        }
    }
    if let Some(gi) = ctx.read(".gitignore") {
        for pat in ["dist-windows/", "*.pfx"] {
            if !gi.contains(pat) {
                ctx.fail(format!(".gitignore без {pat}"));
            }
        }
    }
    if let Some(icon) = fs::metadata(root.join("desktop/build/icon.ico")).ok() {
        if icon.len() < 1000 {
            ctx.fail("desktop/build/icon.ico подозрительно мал");
        }
    }

    // R-09/D-01/D-02 (волна W7): автозапуск Windows-сборки после релиза
    // android-apk (workflow_dispatch с exact-версией), единый test:desktop и
    // обязательные гейты в windows-build.yml.
    let apk_rel = ".github/workflows/android-apk.yml";
    match fs::read(root.join(apk_rel)) {
        Ok(b) => {
            let wf = String::from_utf8_lossy(&b).into_owned();
            for needle in [
                "gh workflow run windows-build.yml",
                "-f exact=true",
                "actions: write",
                "commit=\"$GITHUB_SHA\"",
            ] {
                if !wf.contains(needle) {
                    ctx.fail(format!(
                        "android-apk.yml: нет «{needle}» (автозапуск Windows-сборки после релиза)"
                    ));
                }
            }
        }
        Err(e) => ctx.fail(format!("не читается {apk_rel}: {e}")),
    }
    match ctx.read(".github/workflows/ci.yml") {
        Some(ci) => {
            if !ci.contains("npm run test:desktop") {
                ctx.fail(
                    ".github/workflows/ci.yml: desktop-тесты не через npm run test:desktop (D-01)",
                );
            }
            if !ci.contains("node-version: [22]") {
                ctx.fail(".github/workflows/ci.yml: Node не выровнен на 22 (D-07)");
            }
        }
        None => ctx.fail("не читается .github/workflows/ci.yml"),
    }
    match ctx.read("scripts/build-windows.mjs") {
        Some(bw) => {
            if !bw.contains("'--publish', 'never'") {
                ctx.fail(
                    "scripts/build-windows.mjs: нет «'--publish', 'never'» (локальная сборка не публикует, D-06)",
                );
            }
            if bw.contains("hasFlag('--publish')") || bw.contains("'always'") {
                ctx.fail("scripts/build-windows.mjs: мёртвый --publish always (D-06)");
            }
        }
        None => ctx.fail("не читается scripts/build-windows.mjs"),
    }
    if let Some(pkg) = ctx.read("package.json") {
        if !pkg.contains("\"test:desktop\"") {
            ctx.fail("package.json: нет скрипта test:desktop (D-01)");
        }
    }
    match ctx.read("scripts/apk-version.mjs") {
        Some(ver) => {
            for needle in ["input-exact", "INPUT_EXACT"] {
                if !ver.contains(needle) {
                    ctx.fail(format!(
                        "scripts/apk-version.mjs: нет «{needle}» (exact-версия для дозапуска Windows-сборки)"
                    ));
                }
            }
        }
        None => ctx.fail("не читается scripts/apk-version.mjs"),
    }
    ctx.fails
}

pub fn ios_signing_fails(root: &Path) -> Vec<String> {
    let mut ctx = Ctx::new(root.to_path_buf());
    let wf_rel = ".github/workflows/ios-build.yml";
    let wf = match fs::read(root.join(wf_rel)) {
        Ok(b) => String::from_utf8_lossy(&b).into_owned(),
        Err(e) => {
            ctx.fail(format!("не читается {wf_rel}: {e}"));
            return ctx.fails;
        }
    };
    check_no_secrets_in_if(&mut ctx, wf_rel, &wf);

    for needle in [
        "Detect signing mode",
        "IOS_CERTIFICATE_PASSWORD",
        "PROFILE_TEAM",
        "Entitlements:com.apple.developer.healthkit",
        "SIGNING_IDENTITY",
        "security find-identity -v -p codesigning",
        "Archive (signed)",
        "CODE_SIGN_IDENTITY=\"$SIGNING_IDENTITY\"",
        "CODE_SIGN_ENTITLEMENTS=App/App.entitlements",
        "Verify signed IPA",
        "codesign --verify --deep --strict",
        "manageAppVersionAndBuildNumber</key><false/>",
        "embedded.mobileprovision",
        "Validate TestFlight inputs",
        "chmod 600",
        "xcrun altool --upload-app",
        "Verify IPA payload",
        "CFBundleIdentifier",
        "Upload IPA",
        "gh release upload",
    ] {
        if !wf.contains(needle) {
            ctx.fail(format!("ios-build.yml: нет «{needle}»"));
        }
    }
    if wf.contains("Ensure HealthKit usage description in Info.plist") {
        ctx.fail(
            "ios-build.yml: HealthKit-описания должны быть в Info.plist, а не дописываться на лету",
        );
    }
    must_have_re(
        &mut ctx,
        wf_rel,
        &wf,
        r#"present"\s+-eq\s+4"#,
        "Detect signing mode не требует все 4 секрета подписи",
    );
    must_have_re(
        &mut ctx,
        wf_rel,
        &wf,
        r"Секреты подписи iOS заданы частично",
        "нет явной ошибки при частично заданных секретах",
    );
    must_have_re(
        &mut ctx,
        wf_rel,
        &wf,
        r"application-identifier",
        "нет проверки application-identifier в профиле/подписи",
    );

    for (rel, label) in [
        (
            "ios/App/App/App.entitlements",
            "entitlements iOS (HealthKit)",
        ),
        ("ios/App/App/Info.plist", "Info.plist iOS"),
        ("docs/IOS-APP.md", "документация iOS"),
    ] {
        ctx.must_exist(rel, label);
    }
    if let Some(ent) = ctx.read("ios/App/App/App.entitlements") {
        if !ent.contains("com.apple.developer.healthkit") || !ent.contains("<true/>") {
            ctx.fail("App.entitlements: нет com.apple.developer.healthkit=true");
        }
    }
    if let Some(plist) = ctx.read("ios/App/App/Info.plist") {
        for key in [
            "NSHealthShareUsageDescription",
            "NSHealthUpdateUsageDescription",
            "NSCameraUsageDescription",
            "NSMicrophoneUsageDescription",
        ] {
            if !plist.contains(key) {
                ctx.fail(format!("Info.plist: нет {key}"));
            }
        }
        if !plist.contains("$(PRODUCT_BUNDLE_IDENTIFIER)")
            || !plist.contains("$(MARKETING_VERSION)")
        {
            ctx.fail("Info.plist: версия/bundle id должны браться из build settings");
        }
    }
    if let Some(pbx) = ctx.read("ios/App/App.xcodeproj/project.pbxproj") {
        let count = pbx
            .matches("CODE_SIGN_ENTITLEMENTS = App/App.entitlements;")
            .count();
        if count < 2 {
            ctx.fail(format!(
                "project.pbxproj: CODE_SIGN_ENTITLEMENTS указан {count} раз (ждали 2: Debug+Release)"
            ));
        }
        if !pbx.contains("IPHONEOS_DEPLOYMENT_TARGET = 16.0;") {
            ctx.fail("project.pbxproj: минимальная iOS должна остаться 16.0");
        }
    }
    ctx.fails
}

pub fn run_windows(root: &Path) -> i32 {
    let fails = windows_fails(root);
    if fails.is_empty() {
        println!("[windows-ci] OK: Windows workflow, подпись, оболочка и доки на месте.");
        0
    } else {
        eprintln!("[windows-ci] FAIL:");
        for f in fails {
            eprintln!("  - {f}");
        }
        1
    }
}

pub fn run_ios(root: &Path) -> i32 {
    let fails = ios_signing_fails(root);
    if fails.is_empty() {
        println!("[ios-ci] OK: iOS-подпись, HealthKit entitlements и проверка IPA на месте.");
        0
    } else {
        eprintln!("[ios-ci] FAIL:");
        for f in fails {
            eprintln!("  - {f}");
        }
        1
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn repo_root() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("..")
            .join("..")
            .canonicalize()
            .expect("repo root")
    }

    fn temp_fixture(rel_files: &[&str]) -> PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir =
            std::env::temp_dir().join(format!("he-verify-desktop-{}-{nonce}", std::process::id()));
        let root = repo_root();
        for rel in rel_files {
            let src = root.join(rel);
            let dst = dir.join(rel);
            if let Some(parent) = dst.parent() {
                fs::create_dir_all(parent).expect("mkdir");
            }
            fs::copy(&src, &dst).unwrap_or_else(|e| panic!("copy {}: {e}", src.display()));
        }
        dir
    }

    fn windows_fixture() -> PathBuf {
        temp_fixture(&[
            ".github/workflows/windows-build.yml",
            ".github/workflows/android-apk.yml",
            ".github/workflows/ci.yml",
            "scripts/apk-version.mjs",
            "src/styles-desktop.css",
            "src/styles-desktop-workspace.css",
            "src/main.tsx",
            "src/App.tsx",
            "src/core/desktop-shell.ts",
            "src/core/desktop-lock.ts",
            "src/core/desktop-command-palette.ts",
            "src/core/desktop-shortcuts.ts",
            "src/core/desktop-home-data.ts",
            "src/ui/desktop/screens/desktop-hub-props.ts",
            "src/core/desktop-workspace.ts",
            "src/core/desktop-workspace-store.ts",
            "src/core/desktop-prefs.ts",
            "src/core/desktop-data-search.ts",
            "src/core/desktop-quick-capture.ts",
            "src/core/desktop-workspaces.ts",
            "src/core/desktop-search-modes.ts",
            "src/core/desktop-keybindings.ts",
            "src/core/desktop-onboarding.ts",
            "src/core/desktop-whats-new.ts",
            "src/core/desktop-quick-capture-apply.ts",
            "src/core/desktop-home-layout.ts",
            "src/core/desktop-storage.ts",
            "src/ui/desktop/DesktopToolbar.tsx",
            "src/ui/desktop/DesktopCard.tsx",
            "src/ui/desktop/DesktopDataTable.tsx",
            "src/ui/desktop/DesktopInspector.tsx",
            "src/ui/desktop/DesktopBanner.tsx",
            "src/ui/desktop/DesktopErrorState.tsx",
            "src/ui/desktop/DesktopSparkline.tsx",
            "src/ui/desktop/useCountUp.ts",
            "src/ui/desktop/DesktopQuickCapture.tsx",
            "src/ui/desktop/DesktopTabPreview.tsx",
            "src/ui/desktop/DesktopOnboarding.tsx",
            "src/ui/desktop/DesktopWhatsNew.tsx",
            "src/ui/desktop/DesktopTodayDial.tsx",
            "src/ui/desktop/DesktopScreenShell.tsx",
            "src/ui/desktop/DesktopStoragePanel.tsx",
            "src/ui/desktop/DesktopDiagnosticsPanel.tsx",
            "src/ui/desktop/desktop-export.ts",
            "src/ui/desktop/DesktopWindowsCard.tsx",
            "src/ui/desktop/DesktopSecurityCard.tsx",
            "src/ui/desktop/DesktopUpdateCard.tsx",
            "src/ui/desktop/DesktopAppLock.tsx",
            "src/ui/desktop/DesktopChrome.tsx",
            "src/ui/desktop/DesktopTitleBar.tsx",
            "src/ui/desktop/DesktopSidebar.tsx",
            "src/ui/desktop/DesktopCommandPalette.tsx",
            "src/ui/desktop/DesktopShortcutsDialog.tsx",
            "src/ui/desktop/DesktopHome.tsx",
            "src/ui/desktop/DesktopIcons.tsx",
            "src/ui/desktop/DesktopAmbientArt.tsx",
            "src/ui/desktop/DesktopTabRail.tsx",
            "src/ui/desktop/DesktopTabSwitcher.tsx",
            "src/ui/desktop/DesktopSplitPane.tsx",
            "src/ui/desktop/DesktopWorkspaceRoot.tsx",
            "src/ui/desktop/DesktopHubLanding.tsx",
            "src/ui/desktop/DesktopPageHeader.tsx",
            "src/ui/desktop/DesktopSegmentedTabs.tsx",
            "src/ui/desktop/DesktopUnderlineTabs.tsx",
            "src/ui/desktop/DesktopKpiCard.tsx",
            "src/ui/desktop/DesktopDrawer.tsx",
            "src/ui/desktop/DesktopSkeleton.tsx",
            "src/ui/desktop/DesktopEmptyState.tsx",
            "src/ui/desktop/DesktopStart.tsx",
            "src/ui/desktop/DesktopSettingsSheet.tsx",
            "src/ui/desktop/DesktopFindBar.tsx",
            "src/ui/desktop/screens/DesktopHubTraining.tsx",
            "src/ui/desktop/screens/DesktopHubNutrition.tsx",
            "src/ui/desktop/screens/DesktopHubLabs.tsx",
            "src/ui/desktop/screens/DesktopHubRisks.tsx",
            "src/ui/desktop/screens/DesktopHubPharma.tsx",
            "src/ui/desktop/screens/DesktopHubSupport.tsx",
            "src/ui/desktop/screens/DesktopTrainingWorkspace.tsx",
            "src/ui/desktop/screens/DesktopNutritionWorkspace.tsx",
            "src/ui/desktop/screens/DesktopLabsWorkspace.tsx",
            "src/ui/desktop/screens/DesktopRisksWorkspace.tsx",
            "src/ui/desktop/screens/DesktopPharmaWorkspace.tsx",
            "src/ui/desktop/screens/DesktopSupportWorkspace.tsx",
            "src/ui/desktop/screens/DesktopNotesWorkspace.tsx",
            "src/ui/desktop/screens/DesktopCalendarWorkspace.tsx",
            "src/ui/desktop/screens/DesktopJournalWorkspace.tsx",
            "src/ui/desktop/screens/DesktopCoachWorkspace.tsx",
            "src/ui/desktop/screens/DesktopArticlesWorkspace.tsx",
            "src/ui/desktop/screens/DesktopMarketplaceWorkspace.tsx",
            "src/ui/desktop/screens/DesktopProfileWorkspace.tsx",
            "src/ui/desktop/screens/DesktopHealthHub.tsx",
            "desktop/main.cjs",
            "desktop/preload.cjs",
            "desktop/windows-shell.cjs",
            "scripts/health-engine-codesign.cer",
            "docs/WINDOWS-APP-MASTER-PLAN.md",
            "desktop/schedule.cjs",
            "desktop/reminder-store.cjs",
            "desktop/reminder-tasks.cjs",
            "desktop/reminder-sync-log.cjs",
            "desktop/updater.cjs",
            "desktop/blockmap.cjs",
            "desktop/notification-actions.cjs",
            "desktop/update-history.cjs",
            "desktop/speech-caps.cjs",
            "desktop/deep-links.cjs",
            "desktop/desktop-settings.cjs",
            "desktop/diagnostics-log.cjs",
            "desktop/hello-consent.cjs",
            "desktop/nsis-uninstall.nsh",
            "desktop/ipc-validators.cjs",
            "scripts/diagnose-windows.mjs",
            "scripts/sign-windows-local.ps1",
            "src/core/pl-set-video-store.ts",
            "src/core/desktop-reminder-driver.ts",
            "src/engines/desktop-dictation.ts",
            "src/engines/tinyasr-dictation.ts",
            "public/tinyasr/tinyasr-worker.js",
            "public/tinyasr/NOTICE.md",
            "src/core/desktop-deep-link-target.ts",
            "src/ui/desktop/update-text.ts",
            "desktop/build/icon.ico",
            "desktop/build/icon.png",
            "electron-builder.cjs",
            "scripts/build-windows.mjs",
            "scripts/build-windows-icon.mjs",
            "e2e/windows-desktop-smoke.mjs",
            "docs/WINDOWS-APP.md",
            "package.json",
            ".gitignore",
        ])
    }

    fn ios_fixture() -> PathBuf {
        temp_fixture(&[
            ".github/workflows/ios-build.yml",
            "ios/App/App/App.entitlements",
            "ios/App/App/Info.plist",
            "ios/App/App.xcodeproj/project.pbxproj",
            "docs/IOS-APP.md",
        ])
    }

    #[test]
    fn windows_fixture_is_green() {
        let dir = windows_fixture();
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(fails.is_empty(), "unexpected failures: {fails:#?}");
    }

    #[test]
    fn windows_autostart_without_apk_trigger_fails() {
        let dir = windows_fixture();
        let apk = dir.join(".github/workflows/android-apk.yml");
        let text = fs::read_to_string(&apk).expect("read");
        fs::write(
            apk,
            text.replace("gh workflow run windows-build.yml", "echo skipped"),
        )
        .expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails.iter().any(|f| f.contains("android-apk.yml")),
            "expected android-apk trigger failure, got {fails:#?}"
        );
    }

    #[test]
    fn windows_workflow_without_signature_verify_fails() {
        let dir = windows_fixture();
        let wf = dir.join(".github/workflows/windows-build.yml");
        let text = fs::read_to_string(&wf).expect("read");
        fs::write(
            wf,
            text.replace("Get-AuthenticodeSignature", "NoSignatureCheck"),
        )
        .expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails
                .iter()
                .any(|f| f.contains("Get-AuthenticodeSignature")),
            "expected Authenticode failure, got {fails:#?}"
        );
    }

    #[test]
    fn windows_smoke_continue_on_error_fails() {
        let dir = windows_fixture();
        let wf = dir.join(".github/workflows/windows-build.yml");
        let text = fs::read_to_string(&wf).expect("read");
        let patched = text.replace(
            "run: node e2e/windows-desktop-smoke.mjs",
            "continue-on-error: true\n        run: node e2e/windows-desktop-smoke.mjs",
        );
        assert!(patched != text, "fixture must contain smoke step");
        fs::write(&wf, patched).expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails.iter().any(|f| f.contains("continue-on-error")),
            "expected continue-on-error failure, got {fails:#?}"
        );
    }

    #[test]
    fn windows_publish_without_checksum_verify_fails() {
        let dir = windows_fixture();
        let wf = dir.join(".github/workflows/windows-build.yml");
        let text = fs::read_to_string(&wf).expect("read");
        let patched = text.replace(
            "sha256sum -c SHA256SUMS-windows.txt",
            "echo skipped-checksum-verify",
        );
        assert!(
            patched != text,
            "fixture must contain checksum verification"
        );
        fs::write(&wf, patched).expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails
                .iter()
                .any(|f| f.contains("sha256sum -c SHA256SUMS-windows.txt")),
            "expected checksum verification failure, got {fails:#?}"
        );
    }

    #[test]
    fn windows_publish_without_notes_update_fails() {
        let dir = windows_fixture();
        let wf = dir.join(".github/workflows/windows-build.yml");
        let text = fs::read_to_string(&wf).expect("read");
        let patched = text
            .replace("gh release edit", "echo skipped-notes-edit")
            .replace("<!-- windows-assets -->", "<!-- windows-skip -->");
        assert!(patched != text, "fixture must contain notes update");
        fs::write(&wf, patched).expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails.iter().any(|f| f.contains("gh release edit")),
            "expected release notes update failure, got {fails:#?}"
        );
        assert!(
            fails.iter().any(|f| f.contains("windows-assets")),
            "expected notes marker failure, got {fails:#?}"
        );
    }

    #[test]
    fn desktop_css_unscoped_selector_fails() {
        let dir = windows_fixture();
        let css = dir.join("src/styles-desktop.css");
        let text = fs::read_to_string(&css).expect("read");
        fs::write(css, format!("{text}\n.card {{ color: red; }}\n")).expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails.iter().any(|f| f.contains("без html.app-desktop")),
            "expected unscoped selector failure, got {fails:#?}"
        );
    }

    #[test]
    fn desktop_css_static_import_fails() {
        let dir = windows_fixture();
        let main = dir.join("src/main.tsx");
        let text = fs::read_to_string(&main).expect("read");
        fs::write(main, format!("{text}\nimport './styles-desktop.css';\n")).expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails.iter().any(|f| f.contains("статически")),
            "expected static import failure, got {fails:#?}"
        );
    }

    #[test]
    fn desktop_shell_static_import_fails() {
        let dir = windows_fixture();
        let main = dir.join("src/main.tsx");
        let text = fs::read_to_string(&main).expect("read");
        fs::write(
            main,
            format!("{text}\nimport {{ initDesktopShell }} from './core/desktop-shell';\n"),
        )
        .expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails
                .iter()
                .any(|f| f.contains("desktop-shell импортирован статически")),
            "expected static desktop-shell import failure, got {fails:#?}"
        );
    }

    #[test]
    fn desktop_main_with_node_integration_fails() {
        let dir = windows_fixture();
        let main = dir.join("desktop/main.cjs");
        let text = fs::read_to_string(&main).expect("read");
        fs::write(main, format!("{text}\nnodeIntegration: true\n")).expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails
                .iter()
                .any(|f| f.contains("ослаблена изоляция") || f.contains("nodeIntegration")),
            "expected isolation failure, got {fails:#?}"
        );
    }

    #[test]
    fn desktop_workspace_css_unscoped_selector_fails() {
        let dir = windows_fixture();
        let css = dir.join("src/styles-desktop-workspace.css");
        let text = fs::read_to_string(&css).expect("read");
        fs::write(css, format!("{text}\n.d-card {{ color: red; }}\n")).expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails
                .iter()
                .any(|f| f.contains("styles-desktop-workspace.css")
                    && f.contains("без html.app-desktop")),
            "expected workspace unscoped selector failure, got {fails:#?}"
        );
    }

    #[test]
    fn desktop_workspace_css_blur_on_card_fails() {
        let dir = windows_fixture();
        let css = dir.join("src/styles-desktop-workspace.css");
        let text = fs::read_to_string(&css).expect("read");
        fs::write(
            css,
            format!("{text}\nhtml.app-desktop .d-hub-card {{ backdrop-filter: blur(10px); }}\n"),
        )
        .expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails
                .iter()
                .any(|f| f.contains("backdrop-filter вне оверлеев")),
            "expected blur budget failure, got {fails:#?}"
        );
    }

    #[test]
    fn desktop_workspace_css_mixed_blur_selector_list_fails() {
        let dir = windows_fixture();
        let css = dir.join("src/styles-desktop-workspace.css");
        let text = fs::read_to_string(&css).expect("read");
        fs::write(
            css,
            format!(
                "{text}\nhtml.app-desktop .d-palette, html.app-desktop .d-hub-card {{ backdrop-filter: blur(10px); }}\n"
            ),
        )
        .expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails
                .iter()
                .any(|f| f.contains("backdrop-filter вне оверлеев")),
            "expected blur budget failure, got {fails:#?}"
        );
    }

    #[test]
    fn desktop_workspace_css_infinite_animation_fails() {
        let dir = windows_fixture();
        let css = dir.join("src/styles-desktop-workspace.css");
        let text = fs::read_to_string(&css).expect("read");
        fs::write(
            css,
            format!("{text}\nhtml.app-desktop .d-tab {{ animation: d-rise 1s infinite; }}\n"),
        )
        .expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails
                .iter()
                .any(|f| f.contains("infinite-анимации запрещены")),
            "expected infinite animation failure, got {fails:#?}"
        );
    }

    #[test]
    fn desktop_workspace_css_scoped_rule_inside_media_ok() {
        // Конечные @keyframes и правила внутри @media не должны считаться
        // нескоупленными селекторами.
        let css = r#"
@keyframes d-test { from { opacity: 0; } 50% { opacity: .5; } to { opacity: 1; } }
@media (max-width: 900px) {
  html.app-desktop .d-hub { padding: 12px; }
}
"#;
        let bad = desktop_css_unscoped_selectors(css);
        assert!(bad.is_empty(), "unexpected unscoped selectors: {bad:#?}");
        let bad2 = desktop_css_unscoped_selectors(
            "@keyframes d-test { from { opacity: 0; } }\n.hub { color: red; }",
        );
        assert_eq!(bad2, vec![".hub".to_string()]);
    }

    #[test]
    fn desktop_workspace_css_nested_starting_style_scoped_ok() {
        let css = r#"
html.app-desktop .d-card { transition: opacity 180ms; @starting-style { opacity: 0; } }
@media (prefers-reduced-motion: no-preference) {
  html.app-desktop .d-panel { transition: opacity 180ms; @starting-style { opacity: 0; } }
}
"#;
        let bad = desktop_css_unscoped_selectors(css);
        assert!(bad.is_empty(), "unexpected unscoped selectors: {bad:#?}");
    }

    #[test]
    fn desktop_workspace_css_comma_list_unscoped_branch_fails() {
        let bad = desktop_css_unscoped_selectors("html.app-desktop .a, .b { color: red; }");
        assert!(!bad.is_empty(), "expected unscoped comma branch");
        assert!(
            bad.iter().any(|sel| sel.contains(".b")),
            "expected offending branch .b, got {bad:#?}"
        );

        let dir = windows_fixture();
        let css = dir.join("src/styles-desktop-workspace.css");
        let text = fs::read_to_string(&css).expect("read");
        fs::write(
            css,
            format!("{text}\nhtml.app-desktop .a, .b {{ color: red; }}\n"),
        )
        .expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails.iter().any(|f| f.contains("без html.app-desktop")),
            "expected unscoped comma branch failure, got {fails:#?}"
        );
    }

    #[test]
    fn desktop_workspace_css_comment_only_needle_missing() {
        assert_eq!(
            css_missing_needles(
                "/* .d-ambient-art */\nhtml.app-desktop .x {}",
                &[".d-ambient-art"]
            ),
            vec![".d-ambient-art".to_string()]
        );
        assert!(
            css_missing_needles("html.app-desktop .d-ambient-art {}", &[".d-ambient-art"])
                .is_empty()
        );
    }

    #[test]
    fn desktop_workspace_css_static_import_fails() {
        let dir = windows_fixture();
        let main = dir.join("src/main.tsx");
        let text = fs::read_to_string(&main).expect("read");
        fs::write(
            main,
            format!("{text}\nimport './styles-desktop-workspace.css';\n"),
        )
        .expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails
                .iter()
                .any(|f| f.contains("styles-desktop-workspace.css") && f.contains("статически")),
            "expected workspace CSS static import failure, got {fails:#?}"
        );
    }

    #[test]
    fn app_without_workspace_root_fails() {
        let dir = windows_fixture();
        let app = dir.join("src/App.tsx");
        let text = fs::read_to_string(&app).expect("read");
        let patched = text.replace("DesktopWorkspaceRoot", "RemovedWorkspaceRoot");
        assert!(patched != text, "fixture must contain DesktopWorkspaceRoot");
        fs::write(app, patched).expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails.iter().any(|f| f.contains("DesktopWorkspaceRoot")),
            "expected DesktopWorkspaceRoot failure, got {fails:#?}"
        );
    }

    #[test]
    fn wave1_bioforge_needle_missing_fails() {
        let dir = windows_fixture();
        let home = dir.join("src/ui/desktop/DesktopHome.tsx");
        let text = fs::read_to_string(&home).expect("read");
        let patched = text.replace("useCountUp", "removedCountUp");
        assert!(patched != text, "fixture must contain useCountUp");
        fs::write(&home, patched).expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails
                .iter()
                .any(|f| f.contains("Bioforge Atlas") && f.contains("useCountUp")),
            "expected Bioforge Atlas failure, got {fails:#?}"
        );
    }

    #[test]
    fn wave2_bioforge_atlas_30_needle_missing_fails() {
        let dir = windows_fixture();
        let main = dir.join("desktop/main.cjs");
        let text = fs::read_to_string(&main).expect("read");
        let patched = text.replace("he:diag-bundle", "he:diag-disabled");
        assert!(patched != text, "fixture must contain he:diag-bundle");
        fs::write(&main, patched).expect("write");
        let fails = windows_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails
                .iter()
                .any(|f| f.contains("Bioforge Atlas 3.0") && f.contains("he:diag-bundle")),
            "expected Bioforge Atlas 3.0 failure, got {fails:#?}"
        );
    }

    #[test]
    fn ios_fixture_is_green() {
        let dir = ios_fixture();
        let fails = ios_signing_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(fails.is_empty(), "unexpected failures: {fails:#?}");
    }

    #[test]
    fn ios_workflow_without_codesign_verify_fails() {
        let dir = ios_fixture();
        let wf = dir.join(".github/workflows/ios-build.yml");
        let text = fs::read_to_string(&wf).expect("read");
        fs::write(
            wf,
            text.replace("codesign --verify --deep --strict", "echo skipped"),
        )
        .expect("write");
        let fails = ios_signing_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails.iter().any(|f| f.contains("codesign")),
            "expected codesign failure, got {fails:#?}"
        );
    }

    #[test]
    fn ios_missing_entitlements_file_fails() {
        let dir = ios_fixture();
        fs::remove_file(dir.join("ios/App/App/App.entitlements")).expect("remove");
        let fails = ios_signing_fails(&dir);
        let _ = fs::remove_dir_all(&dir);
        assert!(
            fails.iter().any(|f| f.contains("App.entitlements")),
            "expected entitlements failure, got {fails:#?}"
        );
    }
}
