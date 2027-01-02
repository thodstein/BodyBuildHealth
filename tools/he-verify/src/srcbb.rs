//! S-04 stage 1 guard: freeze the legacy PL-auto stack (`SRCBBScreen` + 13 legacy-only files).
//!
//! Rules (docs/S-04-SRCBB-INVENTORY-2027-01-02.md, §4 «Этап 1 — фиксация и гард»):
//!  - `SRCBBScreen` is imported only by `PlannerPlAuto.tsx` (allowlist of 1), and `PlannerPlAuto`
//!    stays lazy in `TrainingScreen.tsx` (dynamic `import()`, no static import);
//!  - external consumers of `SRCBBScreen_parts/**` are frozen: only the 64 baseline v2 files may
//!    import from `SRCBBScreen_parts/`, and only the 16 baseline shared files (direct imports);
//!  - `SRCBBScreen.tsx` and 13 legacy-only files carry the legacy marker and never grow in lines;
//!  - `SRCBBScreen_parts` keeps at most 56 prod files; `PeakingPanel.tsx` stays `@deprecated`;
//!  - `TrainingScreen.tsx` does not value-import `SessionPlayer` (type-only `PlayerDay`).
//!
//! This guard only reports and exits 1 on violations; it never edits files.

use regex::Regex;
use std::collections::BTreeSet;
use std::fs;
use std::path::Path;

pub const MARKER: &str = "LEGACY PL-AUTO — не расширять, новые фичи только в v2";
pub const SRCBB_FILE: &str = "src/ui/screens/SRCBBScreen.tsx";
pub const SRCBB_PARTS_DIR: &str = "src/ui/screens/SRCBBScreen_parts";
pub const TRAINING_SCREEN: &str = "src/ui/screens/TrainingScreen.tsx";
pub const PLANNER_PL_AUTO: &str = "src/ui/screens/TrainingScreen_parts/PlannerPlAuto.tsx";
pub const PEAKING_PANEL: &str = "src/ui/screens/SRCBBScreen_parts/PeakingPanel.tsx";

/// SRCBBScreen.tsx baseline (5 033 original lines + 1 marker line).
pub const SRCBB_MAX_LINES: usize = 5034;
/// Prod `.ts/.tsx` files under `SRCBBScreen_parts` (baseline 56).
pub const PARTS_MAX_PROD_FILES: usize = 56;

/// The only file allowed to import `SRCBBScreen`.
pub const ALLOWED_SRCBB_IMPORTERS: &[&str] =
    &["src/ui/screens/TrainingScreen_parts/PlannerPlAuto.tsx"];

/// 13 legacy-only PL-auto files and their frozen line budgets (baseline line count incl. marker).
pub const LEGACY_ONLY: &[(&str, usize)] = &[
    ("AutoRegModeSwitch.tsx", 67),
    ("BlockView.tsx", 53),
    ("CalendarViewSwitch.tsx", 60),
    ("pl-autoreg-cfg.ts", 73),
    ("pl-export.ts", 741),
    ("PLCompetitionTab.tsx", 2933),
    ("PLPlanView.tsx", 4276),
    ("PLReadinessCard.tsx", 216),
    ("PLSeasonBuilder.tsx", 1249),
    ("PLSynthesisCard.tsx", 716),
    ("PLToolsCard.tsx", 523),
    ("taper-state.tsx", 202),
    ("TaperCoachCard.tsx", 170),
];

/// Baseline external prod files (64) allowed to import from `SRCBBScreen_parts/**`.
pub const EXTERNAL_IMPORTERS: &[&str] = &[
    "src/ui/screens/PerformanceScreen.tsx",
    "src/ui/screens/ProfileScreen_v2/sections/TrainingProfileSection.tsx",
    "src/ui/screens/Shared/MetabolicHub.tsx",
    "src/ui/screens/TrainingScreen.tsx",
    "src/ui/screens/TrainingScreen_parts/BBContestPrepActiveCard.tsx",
    "src/ui/screens/TrainingScreen_parts/BbAutoConstructor.tsx",
    "src/ui/screens/TrainingScreen_parts/BbProgramLibraryPicker.tsx",
    "src/ui/screens/TrainingScreen_parts/CalcQualityTab.tsx",
    "src/ui/screens/TrainingScreen_parts/CooldownDiaryView.tsx",
    "src/ui/screens/TrainingScreen_parts/CycleCatalog.tsx",
    "src/ui/screens/TrainingScreen_parts/DiaryRecordingForm.tsx",
    "src/ui/screens/TrainingScreen_parts/ExecutionZone.tsx",
    "src/ui/screens/TrainingScreen_parts/ExerciseLabCatalog.tsx",
    "src/ui/screens/TrainingScreen_parts/ExerciseLabCompare.tsx",
    "src/ui/screens/TrainingScreen_parts/ExerciseLabPrescription.tsx",
    "src/ui/screens/TrainingScreen_parts/ExerciseLabPro.tsx",
    "src/ui/screens/TrainingScreen_parts/ExerciseLabProSubstitute.tsx",
    "src/ui/screens/TrainingScreen_parts/ExerciseLabTechnique.tsx",
    "src/ui/screens/TrainingScreen_parts/FatigueIndexTab.tsx",
    "src/ui/screens/TrainingScreen_parts/JointMasterCard.tsx",
    "src/ui/screens/TrainingScreen_parts/LoadSafetyCard.tsx",
    "src/ui/screens/TrainingScreen_parts/MRVEstimatorTab.tsx",
    "src/ui/screens/TrainingScreen_parts/MethodologyEncyclopedia.tsx",
    "src/ui/screens/TrainingScreen_parts/MethodsTab.tsx",
    "src/ui/screens/TrainingScreen_parts/MixPresetsCard.tsx",
    "src/ui/screens/TrainingScreen_parts/OneRmCalcTab.tsx",
    "src/ui/screens/TrainingScreen_parts/PeriodizationHub.tsx",
    "src/ui/screens/TrainingScreen_parts/PlDeadpointsBarPathCard.tsx",
    "src/ui/screens/TrainingScreen_parts/PlNormsCalcTab.tsx",
    "src/ui/screens/TrainingScreen_parts/PlateCalcTab.tsx",
    "src/ui/screens/TrainingScreen_parts/PriRepPatternCard.tsx",
    "src/ui/screens/TrainingScreen_parts/ProgramEditorView.tsx",
    "src/ui/screens/TrainingScreen_parts/ProgramManagerPanel.tsx",
    "src/ui/screens/TrainingScreen_parts/QualityHub.tsx",
    "src/ui/screens/TrainingScreen_parts/QuickEntry.tsx",
    "src/ui/screens/TrainingScreen_parts/RIRCalibrationCard.tsx",
    "src/ui/screens/TrainingScreen_parts/ReadinessForecastCard.tsx",
    "src/ui/screens/TrainingScreen_parts/SessionEditorModal.tsx",
    "src/ui/screens/TrainingScreen_parts/StrengthAnalysisHub.tsx",
    "src/ui/screens/TrainingScreen_parts/StrengthAnalyticsCard.tsx",
    "src/ui/screens/TrainingScreen_parts/StudioGymSummaryCard.tsx",
    "src/ui/screens/TrainingScreen_parts/TaperPlannerTab.tsx",
    "src/ui/screens/TrainingScreen_parts/TechniqueCalcTab.tsx",
    "src/ui/screens/TrainingScreen_parts/TonnageCalcTab.tsx",
    "src/ui/screens/TrainingScreen_parts/TrainingLoadCalculator.tsx",
    "src/ui/screens/TrainingScreen_parts/TrainingProfileCard.tsx",
    "src/ui/screens/TrainingScreen_parts/TrainingSafetyHub.tsx",
    "src/ui/screens/TrainingScreen_parts/UnifiedIntelligenceHub.tsx",
    "src/ui/screens/TrainingScreen_parts/VBTCalcTab.tsx",
    "src/ui/screens/TrainingScreen_parts/VolumeHub.tsx",
    "src/ui/screens/TrainingScreen_parts/VolumeOptimizerTab.tsx",
    "src/ui/screens/TrainingScreen_parts/WLDiagnosticsHub.tsx",
    "src/ui/screens/TrainingScreen_parts/WarmupDiaryView.tsx",
    "src/ui/screens/TrainingScreen_parts/WhatIfCard.tsx",
    "src/ui/screens/TrainingScreen_parts/bb-contest-prep-post-sections.tsx",
    "src/ui/screens/TrainingScreen_parts/bb-contest-prep-sections.tsx",
    "src/ui/screens/TrainingScreen_parts/bb-quality-sections.tsx",
    "src/ui/screens/TrainingScreen_parts/bb-step-adjust.tsx",
    "src/ui/screens/TrainingScreen_parts/bb-step-params.tsx",
    "src/ui/screens/TrainingScreen_parts/bb-step-ped.tsx",
    "src/ui/screens/TrainingScreen_parts/bb-step-plan.tsx",
    "src/ui/screens/TrainingScreen_parts/bb-step-prep-cycle.tsx",
    "src/ui/screens/TrainingScreen_parts/quality-hub-parts.tsx",
    "src/ui/screens/combat/combat-start-session.ts",
];

/// Baseline shared files inside `SRCBBScreen_parts/**` that external files may import directly.
pub const SHARED_TARGETS: &[&str] = &[
    "src/ui/screens/SRCBBScreen_parts/AutoregPanel.tsx",
    "src/ui/screens/SRCBBScreen_parts/BBContestPrepCard.tsx",
    "src/ui/screens/SRCBBScreen_parts/CooldownSessionPanel.tsx",
    "src/ui/screens/SRCBBScreen_parts/ExerciseSafetyPanel.tsx",
    "src/ui/screens/SRCBBScreen_parts/MacrocyclePanel.tsx",
    "src/ui/screens/SRCBBScreen_parts/MindsetSessionPanels.tsx",
    "src/ui/screens/SRCBBScreen_parts/MobilitySessionPanel.tsx",
    "src/ui/screens/SRCBBScreen_parts/PLMeetDayModal.tsx",
    "src/ui/screens/SRCBBScreen_parts/ProMetricsPanel.tsx",
    "src/ui/screens/SRCBBScreen_parts/RecoveryPanel.tsx",
    "src/ui/screens/SRCBBScreen_parts/SessionPlayer.tsx",
    "src/ui/screens/SRCBBScreen_parts/TrainingMetricsChart.tsx",
    "src/ui/screens/SRCBBScreen_parts/TrainingPopups.tsx",
    "src/ui/screens/SRCBBScreen_parts/WarmupSessionPanel.tsx",
    "src/ui/screens/SRCBBScreen_parts/session-player/GymProfileSheet.tsx",
    "src/ui/screens/SRCBBScreen_parts/session-player/widget-push.ts",
];

fn is_prod_ts(rel: &str) -> bool {
    let rel = rel.replace('\\', "/");
    (rel.ends_with(".ts") || rel.ends_with(".tsx"))
        && !rel.ends_with(".test.ts")
        && !rel.ends_with(".test.tsx")
        && !rel.split('/').any(|seg| seg == "__tests__")
}

fn count_lines(text: &str) -> usize {
    text.replace("\r\n", "\n").split('\n').count()
}

fn dir_of(rel: &str) -> String {
    match rel.rfind('/') {
        Some(i) => rel[..i].to_string(),
        None => String::new(),
    }
}

/// Normalizes a relative specifier against the importer directory (handles `@/` alias).
fn normalize_spec(importer: &str, spec: &str) -> Option<String> {
    let combined = if let Some(rest) = spec.strip_prefix("@/") {
        format!("src/{rest}")
    } else if spec.starts_with('.') {
        let dir = dir_of(importer);
        if dir.is_empty() {
            spec.to_string()
        } else {
            format!("{dir}/{spec}")
        }
    } else if spec.starts_with("src/") {
        spec.to_string()
    } else {
        return None;
    };
    let normalized = combined.replace('\\', "/");
    let mut parts: Vec<&str> = Vec::new();
    for seg in normalized.split('/') {
        match seg {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            other => parts.push(other),
        }
    }
    Some(parts.join("/"))
}

/// Resolves a normalized specifier to an existing source file relative to repo root.
fn resolve_target(root: &Path, base: &str) -> Option<String> {
    for ext in ["", ".ts", ".tsx", "/index.ts", "/index.tsx"] {
        let candidate = format!("{base}{ext}");
        if root.join(&candidate).is_file() {
            return Some(candidate);
        }
    }
    None
}

fn walk_prod_src(root: &Path) -> Vec<String> {
    let mut out = Vec::new();
    let mut files = Vec::new();
    crate::util::walk_files(
        &root.join("src"),
        &["node_modules", "__tests__"],
        &mut files,
    );
    for f in files {
        let rel = match f.strip_prefix(root) {
            Ok(p) => p.to_string_lossy().replace('\\', "/"),
            Err(_) => f.to_string_lossy().replace('\\', "/"),
        };
        if is_prod_ts(&rel) {
            out.push(rel);
        }
    }
    out.sort();
    out
}

fn read_rel(root: &Path, rel: &str) -> Option<String> {
    fs::read(root.join(rel))
        .ok()
        .map(|b| String::from_utf8_lossy(&b).into_owned())
}

fn split_import_specs(text: &str) -> Vec<String> {
    let re = Regex::new(r#"(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]"#)
        .expect("import regex");
    re.captures_iter(text)
        .filter_map(|c| c.get(1).map(|m| m.as_str().to_string()))
        .collect()
}

pub fn run(root: &Path) -> i32 {
    let mut fails: Vec<String> = Vec::new();
    let prod = walk_prod_src(root);

    // 1. SRCBBScreen importers allowlist.
    let mut srcbb_importers: BTreeSet<String> = BTreeSet::new();
    // 2. External importers of SRCBBScreen_parts and their resolved targets.
    let mut ext_importers: BTreeSet<String> = BTreeSet::new();
    let mut ext_targets: BTreeSet<String> = BTreeSet::new();

    for rel in &prod {
        if rel == SRCBB_FILE {
            continue;
        }
        let Some(text) = read_rel(root, rel) else {
            continue;
        };
        let specs = split_import_specs(&text);
        let in_parts = rel.starts_with(&format!("{SRCBB_PARTS_DIR}/"));
        for spec in specs {
            if spec.ends_with("SRCBBScreen") && !spec.contains("SRCBBScreen_parts") {
                srcbb_importers.insert(rel.clone());
            }
            if in_parts || !spec.contains("SRCBBScreen_parts/") {
                continue;
            }
            let Some(base) = normalize_spec(rel, &spec) else {
                fails.push(format!(
                    "[srcbb] external import of SRCBBScreen_parts is not a relative path: {rel} -> {spec}"
                ));
                continue;
            };
            match resolve_target(root, &base) {
                Some(target) => {
                    ext_importers.insert(rel.clone());
                    ext_targets.insert(target);
                }
                None => fails.push(format!(
                    "[srcbb] unresolved import of SRCBBScreen_parts: {rel} -> {spec}"
                )),
            }
        }
    }

    if !srcbb_importers
        .iter()
        .all(|f| ALLOWED_SRCBB_IMPORTERS.contains(&f.as_str()))
    {
        let extra: Vec<&str> = srcbb_importers
            .iter()
            .filter(|f| !ALLOWED_SRCBB_IMPORTERS.contains(&f.as_str()))
            .map(|s| s.as_str())
            .collect();
        fails.push(format!(
            "[srcbb] SRCBBScreen импортируется вне allowlist: {}",
            extra.join(", ")
        ));
    }
    if !srcbb_importers.contains(PLANNER_PL_AUTO) {
        fails.push("[srcbb] PlannerPlAuto.tsx больше не импортирует SRCBBScreen (ожидался единственный импортёр)".to_string());
    }
    for f in &ext_importers {
        if !EXTERNAL_IMPORTERS.contains(&f.as_str()) {
            fails.push(format!(
                "[srcbb] новый внешний импортёр SRCBBScreen_parts вне baseline (обновите снимок S-04 осознанно): {f}"
            ));
        }
    }
    for t in &ext_targets {
        if !SHARED_TARGETS.contains(&t.as_str()) {
            fails.push(format!(
                "[srcbb] внешний импорт цели из SRCBBScreen_parts вне shared-снимка (16 файлов): {t}"
            ));
        }
    }

    // 3. PlannerPlAuto stays lazy in TrainingScreen.tsx; no static value imports.
    match read_rel(root, TRAINING_SCREEN) {
        None => fails.push(format!("[srcbb] MISS file {TRAINING_SCREEN}")),
        Some(ts) => {
            let lazy_re =
                Regex::new(r#"import\(\s*['"]\./TrainingScreen_parts/PlannerPlAuto['"]\s*\)"#)
                    .expect("lazy regex");
            if !lazy_re.is_match(&ts) {
                fails.push(
                    "[srcbb] TrainingScreen.tsx: потерян lazy import('./TrainingScreen_parts/PlannerPlAuto')"
                        .to_string(),
                );
            }
            let static_re =
                Regex::new(r#"from\s+['"][^'"]*PlannerPlAuto['"]"#).expect("static regex");
            if static_re.is_match(&ts) {
                fails.push(
                    "[srcbb] TrainingScreen.tsx: PlannerPlAuto снова импортируется статически"
                        .to_string(),
                );
            }
            let value_session_re = Regex::new(
                r#"import\s*\{[^}]*\bSessionPlayer\b[^}]*\}\s*from\s*['"][^'"]*SRCBBScreen_parts/SessionPlayer['"]"#,
            )
            .expect("session regex");
            if value_session_re.is_match(&ts) {
                fails.push(
                    "[srcbb] TrainingScreen.tsx: значение SessionPlayer импортируется (нужен только тип PlayerDay — import type)"
                        .to_string(),
                );
            }
            let type_player_re = Regex::new(
                r#"import\s+type\s*\{[^}]*\bPlayerDay\b[^}]*\}\s*from\s*['"][^'"]*SRCBBScreen_parts/SessionPlayer['"]"#,
            )
            .expect("player type regex");
            if !type_player_re.is_match(&ts) {
                fails.push(
                    "[srcbb] TrainingScreen.tsx: ожидался import type { PlayerDay } из SessionPlayer"
                        .to_string(),
                );
            }
        }
    }

    // 4. Legacy markers + line budgets.
    match read_rel(root, SRCBB_FILE) {
        None => fails.push(format!("[srcbb] MISS file {SRCBB_FILE}")),
        Some(src) => {
            if !src.contains(MARKER) {
                fails.push(format!(
                    "[srcbb] {SRCBB_FILE}: нет legacy-маркера «{MARKER}»"
                ));
            }
            let lines = count_lines(&src);
            if lines > SRCBB_MAX_LINES {
                fails.push(format!(
                    "[srcbb] {SRCBB_FILE}: {lines} строк > базлайна {SRCBB_MAX_LINES} (legacy-стек заморожен)"
                ));
            }
        }
    }
    for (name, max_lines) in LEGACY_ONLY {
        let rel = format!("{SRCBB_PARTS_DIR}/{name}");
        match read_rel(root, &rel) {
            None => fails.push(format!("[srcbb] MISS file {rel}")),
            Some(src) => {
                if !src.contains(MARKER) {
                    fails.push(format!("[srcbb] {rel}: нет legacy-маркера «{MARKER}»"));
                }
                let lines = count_lines(&src);
                if lines > *max_lines {
                    fails.push(format!(
                        "[srcbb] {rel}: {lines} строк > базлайна {max_lines} (legacy-only файл заморожен)"
                    ));
                }
            }
        }
    }

    // 5. Parts prod file count + PeakingPanel deprecated.
    let parts_prod = prod
        .iter()
        .filter(|f| f.starts_with(&format!("{SRCBB_PARTS_DIR}/")))
        .count();
    if parts_prod > PARTS_MAX_PROD_FILES {
        fails.push(format!(
            "[srcbb] {SRCBB_PARTS_DIR}: {parts_prod} prod-файлов > базлайна {PARTS_MAX_PROD_FILES} (новые файлы в legacy-папке запрещены)"
        ));
    }
    match read_rel(root, PEAKING_PANEL) {
        None => fails.push(format!("[srcbb] MISS file {PEAKING_PANEL}")),
        Some(src) => {
            if !src.contains("@deprecated") {
                fails.push(format!(
                    "[srcbb] {PEAKING_PANEL}: потерян маркер @deprecated (orphan, не монтируется)"
                ));
            }
        }
    }

    if fails.is_empty() {
        println!(
            "[srcbb] OK: legacy PL-auto заморожен — SRCBBScreen ≤{SRCBB_MAX_LINES} строк, 13 legacy-only файлов ≤ базлайна, {} parts prod-файлов, {} внешних импортёров (baseline {}), {} shared-целей (baseline {}); PlannerPlAuto lazy, PlayerDay только типом",
            parts_prod,
            ext_importers.len(),
            EXTERNAL_IMPORTERS.len(),
            ext_targets.len(),
            SHARED_TARGETS.len()
        );
        0
    } else {
        for f in &fails {
            eprintln!("{f}");
        }
        eprintln!(
            "[srcbb] FAILED: {} нарушений границ legacy PL-auto",
            fails.len()
        );
        1
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    struct TempRoot(PathBuf);

    impl Drop for TempRoot {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn write(root: &Path, rel: &str, content: &str) {
        let p = root.join(rel);
        if let Some(parent) = p.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        fs::write(p, content).unwrap();
    }

    fn fixture(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("he-verify-srcbb-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        write(
            &dir,
            SRCBB_FILE,
            &format!("// {MARKER}\nexport const SRCBBScreen = 1;\n"),
        );
        for (file, _) in LEGACY_ONLY {
            write(
                &dir,
                &format!("{SRCBB_PARTS_DIR}/{file}"),
                &format!("// {MARKER}\nexport const x = 1;\n"),
            );
        }
        write(
            &dir,
            PEAKING_PANEL,
            "/** @deprecated Не смонтирован. */\nexport const PeakingPanel = 1;\n",
        );
        write(
            &dir,
            PLANNER_PL_AUTO,
            "import { SRCBBScreen } from '../SRCBBScreen';\nexport const PlannerPlAuto = SRCBBScreen;\n",
        );
        write(
            &dir,
            "src/ui/screens/SRCBBScreen_parts/SessionPlayer.tsx",
            "export type PlayerDay = unknown;\nexport const SessionPlayer = () => null;\n",
        );
        write(
            &dir,
            TRAINING_SCREEN,
            "const load = () => import('./TrainingScreen_parts/PlannerPlAuto');\nimport type { PlayerDay } from './SRCBBScreen_parts/SessionPlayer';\nexport type D = PlayerDay;\nexport { load };\n",
        );
        dir
    }

    #[test]
    fn minimal_fixture_passes() {
        let dir = fixture("ok");
        let _g = TempRoot(dir.clone());
        assert_eq!(run(&dir), 0);
    }

    #[test]
    fn extra_srcbb_importer_fails() {
        let dir = fixture("extra-import");
        let _g = TempRoot(dir.clone());
        write(
            &dir,
            "src/ui/screens/Extra.tsx",
            "import { SRCBBScreen } from './SRCBBScreen';\nexport const E = SRCBBScreen;\n",
        );
        assert_eq!(run(&dir), 1);
    }

    #[test]
    fn static_planner_import_fails() {
        let dir = fixture("static-planner");
        let _g = TempRoot(dir.clone());
        write(
            &dir,
            TRAINING_SCREEN,
            "import { PlannerPlAuto } from './TrainingScreen_parts/PlannerPlAuto';\nimport type { PlayerDay } from './SRCBBScreen_parts/SessionPlayer';\nexport { PlannerPlAuto };\nexport type D = PlayerDay;\n",
        );
        assert_eq!(run(&dir), 1);
    }

    #[test]
    fn value_session_player_import_fails() {
        let dir = fixture("value-session");
        let _g = TempRoot(dir.clone());
        write(
            &dir,
            TRAINING_SCREEN,
            "import { SessionPlayer, type PlayerDay } from './SRCBBScreen_parts/SessionPlayer';\nconst load = () => import('./TrainingScreen_parts/PlannerPlAuto');\nexport { load, SessionPlayer };\nexport type D = PlayerDay;\n",
        );
        assert_eq!(run(&dir), 1);
    }

    #[test]
    fn legacy_budget_growth_and_missing_marker_fail() {
        let dir = fixture("legacy-growth");
        let _g = TempRoot(dir.clone());
        let over = "x\n".repeat(4277);
        write(
            &dir,
            &format!("{SRCBB_PARTS_DIR}/PLPlanView.tsx"),
            &format!("// {MARKER}\n{over}"),
        );
        assert_eq!(run(&dir), 1);

        let dir2 = fixture("legacy-marker");
        let _g2 = TempRoot(dir2.clone());
        write(
            &dir2,
            &format!("{SRCBB_PARTS_DIR}/BlockView.tsx"),
            "export const x = 1;\n",
        );
        assert_eq!(run(&dir2), 1);
    }

    #[test]
    fn external_importer_allowlist_and_shared_targets_enforced() {
        let dir = fixture("external");
        let _g = TempRoot(dir.clone());
        write(
            &dir,
            "src/ui/screens/Unlisted.tsx",
            "import { TrainingPopups } from '../SRCBBScreen_parts/TrainingPopups';\nexport const U = TrainingPopups;\n",
        );
        assert_eq!(run(&dir), 1);

        // Allowlisted importer, but target is a legacy-only file (not in shared snapshot).
        let dir2 = fixture("target");
        let _g2 = TempRoot(dir2.clone());
        write(
            &dir2,
            "src/ui/screens/TrainingScreen_parts/PlateCalcTab.tsx",
            "import { x } from '../SRCBBScreen_parts/PLPlanView';\nexport const P = x;\n",
        );
        assert_eq!(run(&dir2), 1);

        // Allowlisted importer + shared target passes.
        let dir3 = fixture("target-ok");
        let _g3 = TempRoot(dir3.clone());
        write(
            &dir3,
            "src/ui/screens/SRCBBScreen_parts/TrainingPopups.tsx",
            "export const TrainingPopups = 1;\n",
        );
        write(
            &dir3,
            "src/ui/screens/TrainingScreen_parts/PlateCalcTab.tsx",
            "import { TrainingPopups } from '../SRCBBScreen_parts/TrainingPopups';\nexport const P = TrainingPopups;\n",
        );
        assert_eq!(run(&dir3), 0);
    }

    #[test]
    fn split_import_specs_reads_static_and_dynamic_imports() {
        assert_eq!(
            split_import_specs("import { SRCBBScreen } from '../SRCBBScreen';"),
            vec!["../SRCBBScreen".to_string()]
        );
        assert_eq!(
            split_import_specs(
                "const load = () => import('./TrainingScreen_parts/PlannerPlAuto');"
            ),
            vec!["./TrainingScreen_parts/PlannerPlAuto".to_string()]
        );
    }

    #[test]
    fn real_repo_passes_guard() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
        assert_eq!(run(&root), 0);
    }
}
