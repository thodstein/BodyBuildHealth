//! Port of the nutrition-pr scripts/check-apk-markers.mjs (APK design/UX guard).

use crate::jslex::tap_target_violations;
use crate::util::{js_re, split_lines_js, take_chars, Ctx};
use std::fs;
use std::path::Path;

const WIDGET_WORKOUT: &str = "android/app/src/main/res/layout/widget_workout.xml";
const COMBAT_SRC: &str = "src/ui/screens/combat/";
const LIFT_HUB: &str = "src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx";
const NOTES_UI: &str = "src/ui/screens/ProfileScreen_v2/ProfileNotesTab.tsx";
const CARDIO_UI_DIR: &str = "src/ui/screens/TrainingScreen_parts";
const CARDIO_DIARY_UI: &str = "src/ui/screens/ProfileScreen_v2/diaries/CardioDiary/CardioDiary.tsx";
const CARDIO_NUTRITION_UI: &str =
    "src/ui/screens/NutritionScreen_parts/IndividualPlan/CardioKcalNote.tsx";
const TO: &str = "src/engines/pro/trajectory-overlay.engine.ts";
const MDE: &str = "src/engines/pro/movement-diagnostics-export.engine.ts";
const SSV: &str = "src/engines/strength-sport/strength-sport-video.engine.ts";
const VBT: &str = "src/engines/pro/vbt.engine.ts";

struct Hostile {
    re: regex::Regex,
    label: &'static str,
    #[allow(dead_code)]
    is_window_print: bool,
}

fn hostile(re: &str, label: &'static str) -> Hostile {
    Hostile {
        re: js_re(re),
        label,
        is_window_print: false,
    }
}

fn cardio_hostile() -> Vec<Hostile> {
    vec![
        hostile(
            r"a\.download\s*=",
            "<a download> (в WebView файл не сохраняется)",
        ),
        hostile(r"window\.open\s*\(", "window.open (заблокирован в WebView)"),
        Hostile {
            re: js_re(r"window\.print\s*\("),
            label: "window.print (заблокирован в WebView)",
            is_window_print: true,
        },
        hostile(r"<select[\s>]", "нативный <select>"),
        hostile(r#"type=\{?["']checkbox["']"#, "нативный checkbox"),
        hostile(
            r"navigator\.clipboard\.writeText",
            "clipboard без АПК-фолбэка (copyOrShareText)",
        ),
        hostile(
            r"window\.confirm\s*\(",
            "window.confirm вместо useConfirmDialog",
        ),
    ]
}

fn is_comment_line(l: &str) -> bool {
    let t = l.trim_start();
    t.starts_with('*') || t.starts_with("//") || t.starts_with("/*")
}

fn is_comment_or_line_start(l: &str) -> bool {
    let t = l.trim_start();
    t.starts_with('*') || t.starts_with("//")
}

fn must_tap_target(ctx: &mut Ctx, file: &str, id: &str, label: &str) {
    let Some(text) = ctx.read(file) else {
        ctx.fail(format!("MISS file {file} ({label})"));
        return;
    };
    let needle = format!("android:id=\"@+id/{id}\"");
    let miss = |ctx: &mut Ctx| {
        ctx.fail(format!("MISS tap target >= 48dp {id} in {file} ({label})"));
    };
    let Some(id_at) = text.find(&needle) else {
        miss(ctx);
        return;
    };
    let block = match text[id_at..].find("/>") {
        Some(rel) => &text[id_at..id_at + rel],
        None => &text[id_at..],
    };
    let re_min_h = js_re(r#"android:minHeight="(\d+)dp""#);
    let re_layout_h = js_re(r#"android:layout_height="(\d+)dp""#);
    let mut sizes = Vec::new();
    if let Some(c) = re_min_h.captures(block) {
        if let Some(n) = c.get(1).and_then(|m| m.as_str().parse::<i64>().ok()) {
            sizes.push(n);
        }
    }
    if let Some(c) = re_layout_h.captures(block) {
        if let Some(n) = c.get(1).and_then(|m| m.as_str().parse::<i64>().ok()) {
            sizes.push(n);
        }
    }
    if !sizes.iter().any(|n| *n >= 48) {
        miss(ctx);
    }
}

fn sorted_dir_names(root: &Path, dir: &str) -> Vec<String> {
    let Ok(rd) = fs::read_dir(root.join(dir)) else {
        return Vec::new();
    };
    let mut names: Vec<String> = rd
        .flatten()
        .filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .collect();
    names.sort();
    names
}

pub fn run(root: &Path) -> i32 {
    let mut ctx = Ctx::new(root.to_path_buf());

    // 1. HeroImg at 10 sites.
    for f in [
        "src/App.tsx",
        "src/ui/screens/DashboardScreen.tsx",
        "src/ui/screens/DashboardScreen.native.tsx",
        "src/ui/screens/TrainingScreen.tsx",
        "src/ui/screens/RiskScreen.tsx",
        "src/ui/screens/ArticlesScreen.tsx",
        "src/ui/screens/ProfileScreen_v2/ProfileHero.tsx",
        "src/ui/screens/PharmaScreen_parts/index.tsx",
        "src/ui/screens/NutritionScreen.tsx",
        "src/ui/screens/LabsScreen.tsx",
    ] {
        ctx.must_contain(f, "<HeroImg", &format!("HeroImg usage {f}"));
    }

    // 2. WebP derivatives.
    for w in [
        "hero-main.webp",
        "training-hero.webp",
        "pharma-hero.webp",
        "risk-hero.webp",
        "articles-hero.webp",
        "profile-hero.webp",
        "nutrition-hero.webp",
        "lab-hero.webp",
        "bg-profile.webp",
    ] {
        ctx.must_exist(&format!("public/{w}"), &format!("webp {w}"));
    }

    // 3. CSS isolation.
    for name in [
        "src/styles-native.css",
        "src/styles-native-pro.css",
        "src/styles-native-labs.css",
    ] {
        let Some(text) = ctx.read(name) else {
            ctx.fail(format!("MISS file {name}"));
            continue;
        };
        for raw_line in text.split('\n') {
            let line = raw_line.trim();
            if line.is_empty()
                || line.starts_with("/*")
                || line.starts_with('*')
                || line.starts_with("//")
            {
                continue;
            }
            if !line.ends_with('{') {
                continue;
            }
            let sel = line[..line.len() - 1].trim();
            if sel.is_empty()
                || sel.starts_with('@')
                || sel.starts_with("from")
                || sel.starts_with("to")
            {
                continue;
            }
            for part in sel.split(',').map(|s| s.trim()).filter(|s| !s.is_empty()) {
                if !part.starts_with("html.app-native") && !part.starts_with('@') {
                    ctx.fail(format!("UNSCOPED {part} in {name}"));
                }
            }
        }
    }

    // 4. var-ization.
    if let Some(css) = ctx.read("src/styles-native.css") {
        let re_rawhex = js_re(r"(?i)#c9f73a|#00e68a");
        for l in css.split('\n') {
            if re_rawhex.is_match(l) && !l.trim_start().starts_with("--accent") {
                ctx.fail(format!("RAWHEX {}", take_chars(l.trim(), 80)));
            }
        }
    }

    // 5. Native node mounting.
    ctx.must_contain("src/App.tsx", "data-tab={item.id}", "nav data-tab");
    ctx.must_contain(
        "src/App.tsx",
        "data-badge={navBadges[item.id]",
        "nav data-badge",
    );
    ctx.must_contain("src/App.tsx", "<NativeFab", "FAB mount");
    ctx.must_contain("src/App.tsx", "<NativeOfflinePill", "offline pill mount");
    ctx.must_contain("src/main.tsx", "import('./styles-native.css')", "CSS split");
    ctx.must_contain("src/main.tsx", "initApkAppearance()", "appearance boot");

    // 6. Manifest and native resources.
    ctx.must_contain(
        "android/app/src/main/AndroidManifest.xml",
        ".WaterTileService",
        "QS tile",
    );
    ctx.must_contain(
        "android/app/src/main/AndroidManifest.xml",
        "android.app.shortcuts",
        "shortcuts",
    );
    ctx.must_contain(
        "android/app/src/main/AndroidManifest.xml",
        "backup_rules",
        "backup rules",
    );
    ctx.must_contain(
        "android/app/src/main/AndroidManifest.xml",
        "enableOnBackInvokedCallback",
        "predictive back",
    );
    ctx.must_contain(
        "android/app/src/main/AndroidManifest.xml",
        "localeConfig",
        "locales",
    );
    ctx.must_contain(
        "android/app/src/main/java/com/healthengine/app/MainActivity.java",
        "DynamicColorPlugin.class",
        "dynamic-color register",
    );
    ctx.must_contain(
        "android/app/src/main/java/com/healthengine/app/MainActivity.java",
        "ensureNotificationChannels",
        "notif channels",
    );
    for f in [
        "android/app/src/main/res/drawable/ic_stat_icon_default.xml",
        "android/app/src/main/res/drawable/ic_launcher_monochrome.xml",
        "android/app/src/main/res/xml/shortcuts.xml",
        "android/app/src/main/res/xml/backup_rules.xml",
        "android/app/src/main/res/xml/data_extraction_rules.xml",
        "android/app/src/main/res/xml/locales_config.xml",
    ] {
        ctx.must_exist(f, "native res");
    }

    // 6b. Workout widget tap targets 48dp.
    for (id, label) in [
        ("w_wo_add1", "виджет: ＋ подход 1"),
        ("w_wo_add2", "виджет: ＋ подход 2"),
        ("w_wo_add3", "виджет: ＋ подход 3"),
        ("w_wo_add4", "виджет: ＋ подход 4"),
        ("w_wo_add5", "виджет: ＋ подход 5"),
        ("w_wo_action", "виджет: «Начать»"),
        ("w_wo_open", "виджет: «Открыть»"),
    ] {
        must_tap_target(&mut ctx, WIDGET_WORKOUT, id, label);
    }

    // 7. index.html.
    ctx.must_contain("index.html", "he_apk_theme_v1", "boot theme key");
    ctx.must_contain(
        "index.html",
        "html[data-boot-theme='light']",
        "boot override",
    );
    ctx.must_contain("index.html", "hero-main.webp", "webp preload");

    // 7b. Cardio layer in APK.
    for sel in [
        ".train-cardioimport",
        ".train-cardiodiary",
        ".train-cardioparams",
        ".train-cardiopreview",
        ".train-cardiomanage",
        ".train-cardiostats",
        ".train-cardiolink",
        ".train-cardiovol",
        ".train-cardiocomps",
        ".train-cardioday",
        ".train-cardiotimer",
    ] {
        ctx.must_contain(
            "src/styles-native.css",
            &format!("html.app-native {sel}"),
            &format!("cardio apk layer {sel}"),
        );
    }
    for hook in ["hiit-block", "week-intense-block", "manage-program-error"] {
        ctx.must_contain(
            "src/styles-native.css",
            &format!("[data-cardio=\"{hook}\"]"),
            &format!("cardio alert hook {hook}"),
        );
    }
    for hook in [
        "select-trigger",
        "select-backdrop",
        "select-option",
        "select-done",
    ] {
        ctx.must_contain(
            "src/ui/screens/TrainingScreen_parts/CardioUI.tsx",
            &format!("data-cardio=\"{hook}\""),
            &format!("cardio select sheet {hook}"),
        );
        ctx.must_contain(
            "src/styles-native.css",
            &format!("[data-cardio=\"{hook}\"]"),
            &format!("cardio select sheet css {hook}"),
        );
    }
    let re_select = js_re(r"<select[\s>]");
    for f in [
        "CardioUI",
        "CardioWeekEditor",
        "CardioCatalogSection",
        "CardioCompsStep",
        "CardioHiitSection",
        "CardioRecordsSection",
    ] {
        let p = format!("src/ui/screens/TrainingScreen_parts/{f}.tsx");
        let native: Vec<String> = ctx
            .read(&p)
            .unwrap_or_default()
            .lines()
            .filter(|l| re_select.is_match(l) && !is_comment_or_line_start(l))
            .map(|l| l.trim().to_string())
            .collect();
        if let Some(first) = native.first() {
            ctx.must_contain(
                &p,
                "NO_NATIVE_SELECT",
                &format!("native <select> в {f}: {}", take_chars(first, 60)),
            );
        }
    }

    // 7b-2. Cardio UI channels, tap norm, dialogs.
    let mut cardio_ui_files: Vec<String> = sorted_dir_names(root, CARDIO_UI_DIR)
        .into_iter()
        .filter(|f| f.ends_with(".tsx") && f.to_lowercase().starts_with("cardio"))
        .map(|f| format!("{CARDIO_UI_DIR}/{f}"))
        .collect();
    cardio_ui_files.push(CARDIO_DIARY_UI.to_string());
    cardio_ui_files.push(CARDIO_NUTRITION_UI.to_string());
    let cardio_hostiles = cardio_hostile();
    let re_tap_small = js_re(r"minHeight:\s*(1\d|2\d|3\d)\b");
    let re_btn_input = js_re(r"<(button|input)\b");
    for f in &cardio_ui_files {
        let Some(text) = ctx.read(f) else {
            continue;
        };
        let lines = split_lines_js(&text);
        for h in &cardio_hostiles {
            if let Some(i) = lines
                .iter()
                .position(|l| h.re.is_match(l) && !is_comment_line(l))
            {
                ctx.fail(format!(
                    "HOSTILE {} → {f}:{}: {}",
                    h.label,
                    i + 1,
                    take_chars(lines[i].trim(), 70)
                ));
            }
        }
        if let Some(i) = lines.iter().enumerate().find_map(|(i, l)| {
            if !re_tap_small.is_match(l) {
                return None;
            }
            let from = i.saturating_sub(5);
            if lines[from..=i].iter().any(|w| re_btn_input.is_match(w)) {
                Some(i)
            } else {
                None
            }
        }) {
            ctx.fail(format!(
                "TAP<44 → {f}:{}: {}",
                i + 1,
                take_chars(lines[i].trim(), 70)
            ));
        }
    }
    for (file, needle, label) in [
        (
            "src/ui/screens/TrainingScreen_parts/CardioManageStep.tsx",
            "saveTextFileApk",
            "экспорт файлов через Documents+Share",
        ),
        (
            "src/ui/screens/TrainingScreen_parts/CardioManageStep.tsx",
            "publishCardioKcalContract",
            "контракт «кардио → питание»",
        ),
        (
            "src/ui/screens/TrainingScreen_parts/CardioManageStep.tsx",
            "copyOrShareText",
            "выдача текста через Share",
        ),
        (
            "src/ui/screens/TrainingScreen_parts/CardioDiaryPanel.tsx",
            "saveCsvApk",
            "CSV через Share",
        ),
        (
            "src/ui/screens/TrainingScreen_parts/CardioDiaryPanel.tsx",
            "KcalContractCard",
            "карточка «питание видит кардио»",
        ),
        (
            "src/ui/screens/TrainingScreen_parts/CardioSessionTimer.tsx",
            "plannedMin",
            "факт-минуты сессии",
        ),
        (
            "src/ui/screens/TrainingScreen_parts/CardioSessionTimer.tsx",
            "wakeLock",
            "экран не гаснет на сессии",
        ),
        (
            "src/ui/screens/TrainingScreen_parts/CardioSessionTimer.tsx",
            "ffmKg",
            "ккал по тощей массе",
        ),
        (
            "src/ui/screens/TrainingScreen_parts/CardioConstructor.tsx",
            "assembleInput",
            "единая сборка цикла",
        ),
        (
            "src/ui/screens/TrainingScreen_parts/CardioConstructor.tsx",
            "printHtmlApk",
            "печать через файл+Share",
        ),
        (
            "src/ui/screens/TrainingScreen_parts/CardioConstructor.tsx",
            "useConfirmDialog",
            "app-style подтверждение",
        ),
        (CARDIO_DIARY_UI, "importCardioEntries", "импорт с дедупом"),
        (
            CARDIO_DIARY_UI,
            "replaceCardioLog([])",
            "очистка одной транзакцией",
        ),
        (
            CARDIO_DIARY_UI,
            "useConfirmDialog",
            "app-style подтверждение",
        ),
    ] {
        ctx.must_contain(file, needle, &format!("cardio apk {label}"));
    }

    // 7b. Combat hooks.
    for (file, hooks) in [
        (
            "CombatUI.tsx",
            &[
                "cb-chip",
                "cb-pop-trig",
                "cb-pop-sheet",
                "cb-pop-opt",
                "cb-pop-done",
                "cb-pop-ok",
                "cb-switch",
            ][..],
        ),
        (
            "CombatConstructor.tsx",
            &[
                "cb-steps",
                "cb-pane",
                "cb-split-card",
                "cb-build",
                "cb-next",
                "cb-profile",
                "cb-empty",
                "cb-msg",
                "cb-sec-head",
                "cb-cycle-card",
            ][..],
        ),
        (
            "CombatPlanView.tsx",
            &[
                "cb-plan-actions",
                "cb-plan-week",
                "cb-plan-weekhead",
                "cb-plan-sess",
                "cb-plan-ex",
                "cb-plan-export",
            ][..],
        ),
        (
            "combat-annual-card.tsx",
            &["cb-plan-annual", "annual-dday", "annual-phase"][..],
        ),
        ("cb-camp-intel.tsx", &["cb-camp-intel"][..]),
        (
            "cb-camp-strip.tsx",
            &["cb-camp-strip", "camp-week", "cb-plan-weeks"][..],
        ),
        ("cb-camp-charts.tsx", &["cb-camp-charts", "chart"][..]),
        (
            "cb-camp-measurements.tsx",
            &[
                "measure-weigh",
                "weigh-add",
                "measure-sparring",
                "spar-add",
                "measure-lea",
                "measure-sleep",
                "measure-heat",
            ][..],
        ),
        (
            "cb-variants.tsx",
            &[
                "variants",
                "variant-save",
                "variant-compare",
                "variant-restore",
                "variant-remove",
                "variant-diff",
            ][..],
        ),
    ] {
        for hook in hooks {
            ctx.must_contain(
                &format!("{COMBAT_SRC}{file}"),
                hook,
                &format!("combat hook {hook} in {file}"),
            );
        }
    }
    ctx.must_contain(
        &format!("{COMBAT_SRC}CombatConstructor.tsx"),
        "'data-cb': 'step'",
        "combat step hook",
    );
    ctx.must_contain(
        "src/styles-native.css",
        "[data-cb='step']",
        "combat step css hook",
    );
    ctx.must_contain(
        "src/styles-native.css",
        ".cb-chip {\n  min-height: 44px !important",
        "combat cb-chip 44px",
    );
    ctx.must_contain(
        "src/ui/screens/TrainingScreen_parts/training-ui.tsx",
        "aria-current={isActive ? 'step' : undefined}",
        "planner step aria-current",
    );
    ctx.must_contain(
        &format!("{COMBAT_SRC}CombatConstructor.tsx"),
        "role=\"status\" aria-live=\"polite\"",
        "combat toast live region",
    );
    let re_ctrl = js_re(r#"<select[\s>]|type=["']checkbox["']"#);
    for f in [
        "CombatConstructor.tsx",
        "CombatPlanView.tsx",
        "CombatUI.tsx",
        "combat-annual-card.tsx",
        "cb-camp-intel.tsx",
        "cb-camp-strip.tsx",
        "cb-camp-charts.tsx",
        "cb-variants.tsx",
        "cb-camp-measurements.tsx",
    ] {
        let p = format!("{COMBAT_SRC}{f}");
        let native: Vec<String> = ctx
            .read(&p)
            .unwrap_or_default()
            .lines()
            .filter(|l| re_ctrl.is_match(l) && !is_comment_or_line_start(l))
            .map(|l| l.trim().to_string())
            .collect();
        if let Some(first) = native.first() {
            ctx.must_contain(
                &p,
                "NO_NATIVE_SELECT",
                &format!("нативный контрол в {f}: {}", take_chars(first, 60)),
            );
        }
    }

    // 7c. LiftMasterCard hooks.
    for hook in [
        "data-lift=\"safety\"",
        "data-lift=\"red-flag\"",
        "data-lift=\"red-block-banner\"",
        "data-lift=\"apply-all\"",
        "data-lift=\"nav-jump\"",
        "data-lift=\"phase-option\"",
        "data-lift=\"vbt-metric\"",
        "data-lift=\"lvp-add\"",
        "data-lift=\"lvp-clear\"",
        "data-lift=\"import-kinovea\"",
        "data-lift=\"parse-kinovea\"",
        "data-lift=\"kinovea-tilt\"",
        "data-lift=\"export-html\"",
        "data-lift=\"export-csv\"",
        "data-lift=\"share\"",
        "data-lift=\"video-not-measured\"",
        "data-lift=\"rep-overlay\"",
        "data-lift=\"rep-series-add\"",
        "data-lift=\"rep-series-clear\"",
        "data-lift=\"rep-series\"",
        "data-lift=\"capture-quality\"",
        "data-lift=\"capture-height\"",
        "data-lift=\"capture-dist\"",
        "data-lift=\"angle-check\"",
        "data-lift=\"angle-drift\"",
        "data-lift=\"angle-skew\"",
        "data-lift=\"angle-basis\"",
        "data-lift=\"angle-vs-meta\"",
        "data-lift=\"angle-azimuth\"",
        "data-lift=\"ref-block\"",
        "data-lift=\"ref-length\"",
        "data-lift=\"ref-grab\"",
        "data-lift=\"ref-grab-calib\"",
        "data-lift=\"ref-no-video\"",
        "data-lift=\"ref-frame\"",
        "data-lift=\"ref-result\"",
        "data-lift=\"ref-save\"",
        "data-lift=\"ref-saved\"",
        "data-lift=\"ref-clear\"",
        "data-lift=\"ref-msg\"",
        "data-lift=\"ref-xloop-fix\"",
        "data-lift=\"ref-vs-meta\"",
        "data-lift=\"ref-vs-meta-fix-left\"",
        "data-lift=\"ref-vs-meta-fix-right\"",
        "data-lift=\"ref-vs-meta-fix-front\"",
        "data-lift=\"ref-axis-across\"",
        "data-lift=\"ref-axis-along\"",
        "data-lift=\"ref-axis-hint\"",
        "data-lift=\"ref-precision\"",
        "data-lift=\"ref-vs-saved\"",
        "data-lift=\"angle-mismatch\"",
        "data-lift=\"export-svg\"",
        "data-lift=\"export-overlay-png\"",
        "data-lift=\"export-overlay-video\"",
        "data-lift=\"series-save\"",
        "data-lift=\"session-compare\"",
        "data-lift=\"bar-heat\"",
        "data-lift=\"quick-start\"",
        "data-lift=\"quick-start-hide\"",
        "data-lift=\"hub-search\"",
        "data-lift=\"hub-search-hit\"",
        "data-lift=\"heat-summary\"",
        "data-lift=\"rep-set-next\"",
        "data-lift=\"set-compare\"",
        "data-lift=\"kinovea-scale\"",
        "series-copy-",
        "data-lift=\"weight-mismatch\"",
        "data-lift=\"video-overlay-file\"",
        "data-lift=\"video-calib\"",
        "data-lift=\"video-calib-file\"",
        "data-lift=\"video-calib-frame\"",
        "data-lift=\"video-calib-save\"",
        "data-lift=\"video-calib-state\"",
        "data-lift=\"video-calib-clear\"",
        "data-lift=\"video-calib-fit\"",
        "data-lift=\"heat-trend\"",
        "data-lift=\"heat-trend-row\"",
        "data-lift=\"heat-trend-verdict\"",
        "data-lift=\"export-heat-trend\"",
        "data-lift=\"video-persp\"",
        "data-lift=\"video-persp-state\"",
        "data-lift=\"persp-file\"",
        "data-lift=\"persp-mirror\"",
        "data-lift=\"persp-reset\"",
        "persp-grab-",
        "data-lift=\"persp-save\"",
        "data-lift=\"persp-clear\"",
        "data-lift=\"persp-msg\"",
        "data-lift=\"persp-preview-img\"",
        "persp-preview-tab-",
        "data-lift=\"persp-player\"",
        "data-lift=\"persp-player-unavailable\"",
        "persp-grab-player-",
        "data-lift=\"video-calib-preview\"",
        "data-lift=\"video-calib-preview-img\"",
        "data-lift=\"video-offset\"",
        "data-lift=\"vbt-weight\"",
        "data-lift=\"vbt-weight-from-diary\"",
        "data-lift-nav=",
    ] {
        ctx.must_contain(LIFT_HUB, hook, &format!("lift hub hook {hook}"));
    }
    ctx.must_contain(LIFT_HUB, "DEFAULT_COLLAPSED", "lift hub default collapse");
    ctx.must_contain(LIFT_HUB, "HUB_SECTIONS", "lift hub sections map");
    ctx.must_contain(
        LIFT_HUB,
        "export function weeklyHeatTrend",
        "heat weekly trend",
    );
    ctx.must_contain(
        LIFT_HUB,
        "export function heatTrendVerdict",
        "heat trend verdict",
    );
    ctx.must_contain(LIFT_HUB, "'sec-13'", "lift hub nav 13");
    ctx.must_contain(LIFT_HUB, "'13 Старт'", "lift hub nav 13 label");
    {
        let hub = ctx.read(LIFT_HUB).unwrap_or_default();
        if js_re(r"\(\s*v\s*\+\s*0\.15\s*\)").is_match(&hub)
            || js_re(r"vbtBest\s*\(\s*\(?\s*v\s*\+\s*0\.15").is_match(&hub)
        {
            ctx.fail(format!(
                "SYNTH-VBT в {LIFT_HUB}: «лучший» замер фабрикуется прибавкой 0.15"
            ));
        }
        if js_re(r#"data-lift="apply-all"[^>]*minHeight:3\d"#).is_match(&hub) {
            ctx.fail(format!("TAP-44 в {LIFT_HUB}: apply-all меньше 44px"));
        }
        let re_btn = js_re(r"<(button|input)\b");
        let re_small = js_re(r"minHeight:(2\d|3\d)\b");
        let re_num = js_re(r"minHeight:(\d+)");
        let hub_lines = split_lines_js(&hub);
        if let Some((i, l)) = hub_lines
            .iter()
            .enumerate()
            .find(|(_, l)| re_btn.is_match(l) && re_small.is_match(l))
        {
            let px = re_num
                .captures(l)
                .and_then(|c| c.get(1))
                .map(|m| m.as_str().to_string())
                .unwrap_or_default();
            ctx.fail(format!("TAP-44 в {LIFT_HUB}:{} — тап-таргет {px}px", i + 1));
        }
    }

    // Video-overlay markers.
    for (file, needle, label) in [
        (
            TO,
            "export function mapTrackToVideo",
            "video calibration map",
        ),
        (
            TO,
            "export function preferredVideoMime",
            "video mp4 preference",
        ),
        (
            TO,
            "export function calibrationFrameFit",
            "video calibration fit",
        ),
        (
            TO,
            "export function calibrationFrameFitOf",
            "video calibration frame fit",
        ),
        (
            TO,
            "export function perspectiveFromAnchors",
            "video perspective fit",
        ),
        (
            TO,
            "export function mapTrackToVideoPerspective",
            "video perspective map",
        ),
        (
            TO,
            "export function perspectiveFrameFit",
            "video perspective frame fit",
        ),
        (
            TO,
            "export function drawFrameWithMapping",
            "frame preview draw",
        ),
        (
            TO,
            "export async function renderFrameWithMapping",
            "frame preview render",
        ),
        (
            TO,
            "export async function openVideoFramesFrom",
            "video frame session from element",
        ),
        (
            TO,
            "export async function openVideoFrames",
            "video frame session",
        ),
        (
            MDE,
            "export function buildHeatTrendCsv",
            "heat trend csv export",
        ),
        (MDE, "Наложение линии на видео", "overlay mode in report"),
        (MDE, "Проверка ракурса", "angle check in report"),
        (
            MDE,
            "export function angleDriftLabel",
            "angle drift label by view",
        ),
        (
            SSV,
            "export function cameraAngleCheck",
            "angle check by measurement",
        ),
        (
            SSV,
            "export function cameraAngleShortLine",
            "short angle line for shared image",
        ),
        (MDE, "angleText", "angle line in trajectory image"),
        (
            TO,
            "export function trajectoryPngLayout",
            "png text layout like svg",
        ),
        (
            TO,
            "export function trajectoryPngLines",
            "png annotations list",
        ),
        (
            TO,
            "export function referenceAngleCheck",
            "camera angle from reference span",
        ),
        (
            TO,
            "export function perspectiveTrackYForVideoY",
            "local scale at reference height",
        ),
        (MDE, "Угол камеры по эталону", "measured azimuth in report"),
        (
            LIFT_HUB,
            "referenceAngleCheck(",
            "hub measures angle by reference",
        ),
        (
            LIFT_HUB,
            "azimuthDeg: curRefAngle",
            "measured azimuth reaches verdict",
        ),
        (
            TO,
            "export function referenceHorizontalCorrection",
            "horizontal metric fix by measured angle",
        ),
        (
            MDE,
            "xLoop с поправкой на ракурс",
            "corrected horizontal in report",
        ),
        (
            LIFT_HUB,
            "referenceHorizontalCorrection(",
            "hub applies horizontal fix",
        ),
        (
            SSV,
            "export function sideConflictCheck",
            "metadata vs measured view conflict",
        ),
        (MDE, "Ракурс: параметры и замер", "conflict in report"),
        (LIFT_HUB, "sideConflictCheck(", "hub names the conflict"),
        (
            TO,
            "export type ReferenceAxis",
            "reference axis in the formula",
        ),
        (
            TO,
            "Math.sqrt(Math.max(0, 1 - Math.min(1, ratio * ratio)))",
            "sin-mode uses cos phi",
        ),
        (MDE, "Эталон: ось", "axis in report"),
        (LIFT_HUB, "axis: refAxis", "hub passes axis to the check"),
        (
            TO,
            "export function referencePrecisionNote",
            "precision stated in words",
        ),
        (
            TO,
            "export function referenceMeasurementDrift",
            "saved vs fresh measurement",
        ),
        (LIFT_HUB, "referenceMeasurementDrift(", "hub warns on drift"),
        (
            SSV,
            "export function sessionAngleMismatch",
            "session camera mismatch",
        ),
        (
            SSV,
            "export interface BarRepCamera",
            "camera travels with the snapshot",
        ),
        (
            LIFT_HUB,
            "snapshotBarRep(r, 24, cameraRef)",
            "hub snapshots camera",
        ),
        (
            LIFT_HUB,
            "sessionAngleMismatch(",
            "hub names angle mismatch",
        ),
        (MDE, "Δvmax к прошлой сессии, %", "session delta in report"),
        (MDE, "Сравнение сессий", "session caveats in report"),
        (
            LIFT_HUB,
            "sessionNote: sessionCompare",
            "hub fills session comparison",
        ),
        (LIFT_HUB, "sessionCaveat,", "caveats reach the picture"),
        (
            TO,
            "export function wrapCaptionLines",
            "long captions wrapped, not cut",
        ),
        (MDE, "wrapCaptionLines(", "svg captions wrapped too"),
        (
            SSV,
            "export function barDriftDirection",
            "drift direction in words",
        ),
        (MDE, "Направление ухода", "drift direction in report"),
        (LIFT_HUB, "barDriftDirection(", "hub names drift direction"),
        (
            LIFT_HUB,
            "data-lift=\"drift-dir\"",
            "drift direction line in hub",
        ),
        (
            TO,
            "export function referenceAngleCrossCheck",
            "two references cross-check",
        ),
        (MDE, "Эталоны: сверка", "cross-check in report"),
        (
            LIFT_HUB,
            "referenceAngleCrossCheck(",
            "hub cross-checks the axis",
        ),
        (
            LIFT_HUB,
            "data-lift=\"ref-cross-toggle\"",
            "second reference toggle",
        ),
        (
            LIFT_HUB,
            "data-lift=\"ref-alt-length\"",
            "second reference length",
        ),
        (MDE, "Модель поворота", "rotation model in report"),
        (MDE, "modelXScale", "rotation model in svg"),
        (
            LIFT_HUB,
            "data-lift=\"export-model\"",
            "rotation model toggle in hub",
        ),
        (
            TO,
            "export function sourceAudioTrack",
            "source audio into composite",
        ),
        (TO, "audio: audioTrack != null", "composite reports audio"),
        (
            TO,
            "export function referenceSideCheck",
            "camera side measured from frame",
        ),
        (
            SSV,
            "sideSource",
            "drift direction says where the side came from",
        ),
        (MDE, "Сторона камеры по кадру", "measured side in report"),
        (LIFT_HUB, "referenceSideCheck(", "hub measures the side"),
        (
            LIFT_HUB,
            "data-lift=\"ref-head-first\"",
            "which end is the head",
        ),
        (LIFT_HUB, "data-lift=\"ref-mirror\"", "mirrored frame bit"),
        (
            LIFT_HUB,
            "data-lift=\"ref-side\"",
            "measured side line in hub",
        ),
        (
            SSV,
            "export function meanVelocitySummary",
            "mean concentric velocity",
        ),
        (
            MDE,
            "Средняя скорость (концентрическая), м/с",
            "mean velocity in report",
        ),
        (MDE, "Средняя или пиковая", "mean vs peak caveat"),
        (
            LIFT_HUB,
            "data-lift=\"kinovea-vmean\"",
            "mean velocity line in hub",
        ),
        (
            SSV,
            "export function sideFrameConflict",
            "side vs capture params check",
        ),
        (
            VBT,
            "export function metricConversion",
            "peak→mean conversion with basis",
        ),
        (
            MDE,
            "Пересчёт пиковой в среднюю",
            "conversion basis in report",
        ),
        (
            LIFT_HUB,
            "data-lift=\"vbt-metric-note\"",
            "conversion basis line in hub",
        ),
        (
            LIFT_HUB,
            "vbtThreshold: cleanVbtThreshold",
            "VL threshold persisted",
        ),
        (
            LIFT_HUB,
            "data-lift=\"vbt-threshold\"",
            "VL threshold control",
        ),
    ] {
        ctx.must_contain(file, needle, label);
    }

    // 7d. Mojibake ban.
    for rel in [
        "src/ui/screens/TrainingScreen_parts/LiftMasterCard.tsx",
        "src/ui/screens/TrainingScreen_parts/DiagnosticsHub.tsx",
        "src/ui/screens/TrainingScreen_parts/MesoCorrectionCard.tsx",
        "src/ui/screens/TrainingScreen_parts/planner-bridge-handlers.ts",
    ] {
        let Some(text) = ctx.read(rel) else {
            ctx.fail(format!("MISS file {rel}"));
            continue;
        };
        if let Some(idx) = split_lines_js(&text)
            .iter()
            .position(|l| l.contains('\u{FFFD}'))
        {
            ctx.fail(format!("MOJIBAKE {rel}:{}", idx + 1));
        }
    }

    // 7e. Voice notes.
    for (file, needle, label) in [
        (
            "android/app/src/main/AndroidManifest.xml",
            "android.permission.RECORD_AUDIO",
            "voice notes: microphone permission",
        ),
        (
            "src/engines/note-media.engine.ts",
            "export function isVoiceRecordingSupported",
            "voice notes: honest recording probe",
        ),
        (
            "src/engines/note-media.engine.ts",
            "export function isDictationSupported",
            "voice notes: honest dictation probe",
        ),
        (
            "src/engines/coach/coach-notes.engine.ts",
            "export interface CoachNoteAttachment",
            "voice notes: attachment metadata model",
        ),
        (
            "src/engines/note-media-store.ts",
            "export async function cleanupNoteMedia",
            "voice notes: orphan media cleanup",
        ),
        (
            "src/ui/screens/ProfileScreen_v2/ProfileNotesTab.tsx",
            "data-notes=\"add-voice\"",
            "voice notes: record button",
        ),
        (
            "src/ui/screens/ProfileScreen_v2/ProfileNotesTab.tsx",
            "data-notes=\"dictate\"",
            "voice notes: dictation button",
        ),
        (
            "src/ui/screens/ProfileScreen_v2/ProfileNotesTab.tsx",
            "data-notes=\"attach-remove\"",
            "voice notes: remove attachment",
        ),
        (
            "android/app/src/main/java/com/healthengine/app/HeSpeechPlugin.java",
            "name = \"HeSpeech\"",
            "voice notes: native speech plugin",
        ),
        (
            "android/app/src/main/AndroidManifest.xml",
            "android.speech.RecognitionService",
            "voice notes: recognition service visibility",
        ),
        (
            "src/core/speech-native.ts",
            "export function nativeSpeechCaps",
            "voice notes: native capability probe",
        ),
        (
            "src/engines/note-speech.ts",
            "export async function startDictation",
            "voice notes: one speech entry point",
        ),
        (
            "src/core/data-backup.ts",
            "noteMediaOmitted",
            "voice notes: media in backup",
        ),
        (
            "src/ui/screens/ProfileScreen_v2/ProfileNotesTab.tsx",
            "data-notes=\"share\"",
            "voice notes: share attachment",
        ),
    ] {
        ctx.must_contain(file, needle, label);
    }

    // 7f. Profile notes hooks.
    for hook in [
        "data-notes=\"view\"",
        "data-notes=\"sort\"",
        "data-notes=\"note-tag\"",
        "data-notes=\"restore\"",
        "data-notes=\"purge-trash\"",
        "data-notes=\"checklist-toggle\"",
        "data-notes=\"due\"",
        "data-notes=\"priority\"",
        "data-notes=\"select-mode\"",
        "data-notes=\"row-select\"",
        "data-notes=\"batch-bar\"",
        "data-notes=\"note-duplicate\"",
        "data-notes=\"share-note\"",
        "data-notes=\"due-quick\"",
        "data-notes=\"due-menu\"",
        "data-notes=\"due-quick-clear\"",
        "data-notes=\"editor-due-presets\"",
        "data-notes=\"editor-due-clear\"",
    ] {
        ctx.must_contain(NOTES_UI, hook, &format!("notes hook {hook}"));
    }

    // Self-tests (13 regressions from the nutrition-pr guard).
    for (sample, expect_bad, label) in [
        (
            "<button style={{ minHeight: 24 }}>x</button>",
            true,
            "minHeight 24",
        ),
        (
            "<button style={{ minHeight: '32px' }}>x</button>",
            true,
            "minHeight '32px'",
        ),
        (
            "<button style={{ width: 44, height: 24 }}>x</button>",
            true,
            "width 44 + height 24",
        ),
        (
            "<button style={{ width: '36px', height: '36px' }}>x</button>",
            true,
            "width/height '36px'",
        ),
        (
            "<button style={{ height: 34 }}>x</button>",
            true,
            "height 34 без width",
        ),
        (
            "<button style={{ width: 24 }}>x</button>",
            true,
            "width 24 без height",
        ),
        (
            "<button onClick={() => go('x')}>x</button>",
            false,
            "стрелка без размеров",
        ),
        (
            "<button style={{ ...btn('ghost'), minHeight: 44 }}>x</button>",
            false,
            "btn + 44",
        ),
        (
            "<input type=\"checkbox\" style={{ width: 18, height: 18 }} />",
            false,
            "чекбокс в label",
        ),
        (
            "// <button style={{ minHeight: 24 }}>x</button>",
            false,
            "закомментированная кнопка",
        ),
        (
            "{/* <button style={{ minHeight: 24 }}>x</button> */}",
            false,
            "JSX-комментарий",
        ),
        (
            "<button style={{ width: 44, height: 44 }}>x</button>",
            false,
            "44×44",
        ),
        (
            "<input accept=\"audio/*\" /><button style={{ minHeight: 24 }}>x</button>",
            true,
            "кнопка после \"audio/*\"",
        ),
    ] {
        let flagged = !tap_target_violations(sample).is_empty();
        if flagged != expect_bad {
            ctx.fail(format!(
                "SELFTEST сканера заметок: \"{label}\" → {}",
                if flagged {
                    "флаг"
                } else {
                    "пропуск"
                }
            ));
        }
    }

    if !ctx.exists(NOTES_UI) {
        ctx.fail(format!("MISS file {NOTES_UI}"));
    } else {
        let text = ctx.read(NOTES_UI).unwrap_or_default();
        let violations = tap_target_violations(&text);
        if !violations.is_empty() {
            let shown: Vec<&str> = violations.iter().take(3).map(|s| s.as_str()).collect();
            ctx.fail(format!("TAP-44 в {NOTES_UI} — {}", shown.join("; ")));
        }
    }

    // 8. Native CSS sections present.
    for sec in [
        "67. SUPPORT + SECONDARY HEADS",
        "68. TRAIN INTEL NAV",
        "69. STICKY INNER NAV",
        "70. SECONDARY CONTENT PRO",
        "71. CONTENT STATES PRO",
        "72. NUTRITION SECTIONS",
        "73. MOBILE FIT",
        "74. BOTTOM FIT",
        "75. ANCHORED BOTTOMS",
        "92. COMBAT CONSTRUCTOR PRO",
        "93. COMBAT PLAN PRO",
        "98. COMBAT POPUPS PRO",
        "114. COMBAT BB-STYLE",
        "115. COMBAT CARDS/BUTTONS",
    ] {
        ctx.must_contain("src/styles-native.css", sec, &format!("css section {sec}"));
    }

    // 9. Home hero contain.
    ctx.must_contain(
        "src/styles-native.css",
        "object-fit: contain",
        "home hero contain",
    );

    if !ctx.fails.is_empty() {
        eprintln!("[check-apk-markers] FAIL ({}):", ctx.fails.len());
        for f in &ctx.fails {
            eprintln!("  - {f}");
        }
        return 1;
    }
    println!("[check-apk-markers] OK: all APK design markers in place.");
    0
}
