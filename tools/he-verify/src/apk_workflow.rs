//! Faithful port of scripts/check-apk-workflow.mjs (APK workflow / gradle guard).

use crate::util::{js_re, Ctx};
use regex::Regex;
use std::collections::HashMap;
use std::fs;
use std::path::Path;

fn count_matches(re: &Regex, text: &str) -> usize {
    re.find_iter(text).count()
}

fn indent_of(line: &str) -> usize {
    line.chars().take_while(|c| *c == ' ').count()
}

/// YAML-блок ключа `lines[key_idx]`: сам ключ и последующие строки с большим
/// отступом (пустые строки и комментарии глубже ключа включаются).
fn child_block<'a>(lines: &'a [&'a str], key_idx: usize) -> Vec<&'a str> {
    let base = indent_of(lines[key_idx]);
    let mut out = vec![lines[key_idx]];
    for &l in &lines[key_idx + 1..] {
        let t = l.trim();
        if t.is_empty() {
            out.push(l);
            continue;
        }
        if t.starts_with('#') {
            if indent_of(l) > base {
                out.push(l);
                continue;
            }
            break;
        }
        if indent_of(l) <= base {
            break;
        }
        out.push(l);
    }
    out
}

/// Ключ YAML (`key:`) без inline-значения (допускается комментарий после двоеточия).
fn is_yaml_key(line: &str, key: &str) -> bool {
    let t = line.trim();
    let Some(rest) = t.strip_prefix(key) else {
        return false;
    };
    let Some(after_colon) = rest.strip_prefix(':') else {
        return false;
    };
    let after = after_colon.trim();
    after.is_empty() || after.starts_with('#')
}

/// Push-триггеры: релиз собирается на push в main (патч +1 и публикация) и на тегах v*.
fn push_trigger_fails(lines: &[&str]) -> Vec<String> {
    let mut fails = Vec::new();
    let Some(on_idx) = lines
        .iter()
        .position(|l| indent_of(l) == 0 && is_yaml_key(l, "on"))
    else {
        fails.push("в workflow нет блока on: (триггеры)".to_string());
        return fails;
    };
    let on_block = child_block(lines, on_idx);
    let Some(rel_push) = on_block
        .iter()
        .position(|l| indent_of(l) > 0 && is_yaml_key(l, "push"))
    else {
        fails.push("в on: нет триггера push (main + теги v*)".to_string());
        return fails;
    };
    let push_text = child_block(lines, on_idx + rel_push).join("\n");
    let branches_main =
        js_re(r#"(?m)^[ \t]+branches:[ \t]*\[[^\]\n]*\bmain\b[^\]\n]*\][ \t]*(?:#.*)?$"#)
            .is_match(&push_text)
            || (js_re(r"(?m)^[ \t]+branches:[ \t]*(?:#.*)?$").is_match(&push_text)
                && js_re(r#"(?m)^[ \t]*-[ \t]*['"]?main['"]?[ \t]*(?:#.*)?$"#)
                    .is_match(&push_text));
    if !branches_main {
        fails.push(
            "push не собирает APK на ветке main (нужен branches: main в on.push)".to_string(),
        );
    }
    let tags_v = js_re(r#"(?m)^[ \t]+tags:[ \t]*\[[^\]\n]*v\*[^\]\n]*\][ \t]*(?:#.*)?$"#)
        .is_match(&push_text)
        || (js_re(r"(?m)^[ \t]+tags:[ \t]*(?:#.*)?$").is_match(&push_text)
            && js_re(r#"(?m)^[ \t]*-[ \t]*['"]?v\*['"]?[ \t]*(?:#.*)?$"#).is_match(&push_text));
    if !tags_v {
        fails.push("push не собирает APK на тегах v* (нужен tags: v* в on.push)".to_string());
    }
    fails
}

/// Джоба smoke: debug-APK из build в эмуляторе API 36 через scripts/android-smoke.mjs.
fn smoke_job_fails(lines: &[&str]) -> Vec<String> {
    let mut fails = Vec::new();
    let Some(jobs_idx) = lines
        .iter()
        .position(|l| indent_of(l) == 0 && is_yaml_key(l, "jobs"))
    else {
        fails.push("в workflow нет блока jobs:".to_string());
        return fails;
    };
    let Some(smoke_idx) = lines
        .iter()
        .enumerate()
        .skip(jobs_idx + 1)
        .find(|(_, l)| indent_of(l) == 2 && is_yaml_key(l, "smoke"))
        .map(|(i, _)| i)
    else {
        fails.push("в workflow нет job smoke (debug-смоук APK в эмуляторе)".to_string());
        return fails;
    };
    let smoke_text = child_block(lines, smoke_idx).join("\n");
    let needs_ok =
        js_re(r"(?m)^[ \t]+needs:[ \t]*\[[ \t]*prepare[ \t]*,[ \t]*build[ \t]*\][ \t]*(?:#.*)?$")
            .is_match(&smoke_text)
            || (js_re(r"(?m)^[ \t]+needs:[ \t]*(?:#.*)?$").is_match(&smoke_text)
                && js_re(r"(?m)^[ \t]+-[ \t]*prepare[ \t]*(?:#.*)?$").is_match(&smoke_text)
                && js_re(r"(?m)^[ \t]+-[ \t]*build[ \t]*(?:#.*)?$").is_match(&smoke_text));
    if !needs_ok {
        fails.push(
            "smoke не зависит от prepare и build (нужен needs: [prepare, build])".to_string(),
        );
    }
    for (needle, msg) in [
        (
            "reactivecircus/android-emulator-runner@v2",
            "smoke не запускает эмулятор (reactivecircus/android-emulator-runner@v2)",
        ),
        (
            "scripts/android-smoke.mjs",
            "smoke не вызывает scripts/android-smoke.mjs",
        ),
        (
            "he-android-smoke",
            "smoke не загружает артефакт he-android-smoke (скриншот/logcat/отчёт)",
        ),
    ] {
        if !smoke_text.contains(needle) {
            fails.push(msg.to_string());
        }
    }
    if !smoke_text.contains("he-debug-apk")
        || !js_re(r"uses:\s*actions\/download-artifact@v[0-9]+").is_match(&smoke_text)
    {
        fails.push(
            "smoke не скачивает debug-APK (артефакт he-debug-apk через actions/download-artifact)"
                .to_string(),
        );
    }
    if !js_re(r"uses:\s*actions\/upload-artifact@v[0-9]+").is_match(&smoke_text) {
        fails.push("smoke не выгружает отчёт (actions/upload-artifact)".to_string());
    }
    if !js_re(r"(?m)^[ \t]+api-level:[ \t]*36[ \t]*(?:#.*)?$").is_match(&smoke_text) {
        fails.push("smoke не пинит эмулятор API 36 (api-level: 36)".to_string());
    }
    fails
}

/// Публикация: зависит от smoke (красный смоук блокирует релиз), одна очередь
/// релизов (main/теги не гоняются за версией), docs-only push не триггерит релиз.
fn publish_gate_fails(text: &str) -> Vec<String> {
    let mut fails = Vec::new();
    if !js_re(r"needs:\s*\[prepare,\s*build,\s*smoke,\s*release\]").is_match(text) {
        fails.push(
            "publish не зависит от smoke (нужно needs: [prepare, build, smoke, release])"
                .to_string(),
        );
    }
    if !js_re(r"needs\.smoke\.result\s*==\s*'success'").is_match(text) {
        fails.push("publish не требует успешный smoke — краш-APK уйдёт в релиз".to_string());
    }
    if !js_re(r"(?m)^\s*group:\s*android-apk-release\s*$").is_match(text) {
        fails.push(
            "concurrency не общая для main/тегов (group: android-apk-release) — гонка версий"
                .to_string(),
        );
    }
    if !js_re(r"(?m)^\s*paths-ignore:\s*$").is_match(text) || !text.contains("'docs/**'") {
        fails.push(
            "push в main без paths-ignore docs/** — docs-only push запускает релиз".to_string(),
        );
    }
    fails
}

pub fn run(root: &Path) -> i32 {
    let mut ctx = Ctx::new(root.to_path_buf());
    let p = root
        .join(".github")
        .join("workflows")
        .join("android-apk.yml");
    let wf = match fs::read(&p) {
        Ok(b) => String::from_utf8_lossy(&b).into_owned(),
        Err(e) => {
            eprintln!(
                "[check-apk-workflow] FAIL:\n  - не читается {}: {e}",
                p.display()
            );
            return 1;
        }
    };
    let lines: Vec<&str> = wf.split('\n').collect();
    let re_secrets_if = js_re(r"^\s*if:.*secrets\.");
    for (i, l) in lines.iter().enumerate() {
        if re_secrets_if.is_match(l) {
            ctx.fail(format!("L{}: secrets в if: {}", i + 1, l.trim()));
        }
        if l.contains('\t') {
            ctx.fail(format!("L{}: таб в YAML", i + 1));
        }
    }

    let text = lines.join("\n");
    let re_gate = js_re(r"if:\s*\$\{\{\s*env\.ANDROID_KEYSTORE_BASE64 != ''\s*\}\}");
    let gates = count_matches(&re_gate, &text);
    if gates != 5 {
        ctx.fail(format!(
            "гейтов release по env: {gates}, ждали 5 (restore, assemble, verify, AAB, APK)"
        ));
    }
    if !js_re(r"name:\s*Verify debug APK signature").is_match(&text) {
        ctx.fail("build не проверяет подпись debug APK (apksigner verify)");
    }
    if !js_re(r"name:\s*Verify release APK signature").is_match(&text) {
        ctx.fail("release не проверяет подпись release APK (apksigner verify)");
    }
    if !js_re(r#"apksigner"\s+verify\s+--verbose\s+--print-certs"#).is_match(&text) {
        ctx.fail("verify-шаги не вызывают apksigner verify --print-certs");
    }
    if !js_re(r"needs\.release\.result\s*==\s*'success'").is_match(&text) {
        ctx.fail("publish не требует успешный release — возможен релиз без подписанного APK");
    }
    if !js_re(r"artifacts-signed\/app-release\.apk").is_match(&text) {
        ctx.fail("publish не проверяет наличие подписанного app-release.apk");
    }
    let re_decl =
        js_re(r"ANDROID_KEYSTORE_BASE64:\s*\$\{\{\s*secrets\.ANDROID_KEYSTORE_BASE64\s*\}\}");
    let decl = count_matches(&re_decl, &text);
    if decl != 2 {
        ctx.fail(format!(
            "объявлений секрета в env: {decl}, ждали 2 (build + release)"
        ));
    }

    let restores = count_matches(&js_re(r"name:\s*Restore keystore"), &text);
    if restores != 2 {
        ctx.fail(format!(
            "восстановлений keystore: {restores}, ждали 2 (build + release)"
        ));
    }
    if !text.contains("Guard signing secrets") {
        ctx.fail("в build нет проверки наличия секретов подписи");
    }
    if !text.contains("Guard cloud secrets") {
        ctx.fail("нет проверки наличия Supabase-секретов (Guard cloud secrets)");
    }
    for s in [
        "VITE_SUPABASE_URL",
        "VITE_SUPABASE_ANON_KEY",
        "VITE_CRYPTO_KEY",
    ] {
        let pat = format!(r"{s}:\s*\$\{{\{{\s*secrets\.{s}\s*\}}\}}");
        if !js_re(&pat).is_match(&text) {
            ctx.fail(format!("workflow не прокидывает {s} из secrets"));
        }
    }

    let gradle_path = root.join("android").join("app").join("build.gradle");
    let gradle = fs::read(&gradle_path)
        .map(|b| String::from_utf8_lossy(&b).into_owned())
        .unwrap_or_default();
    if !gradle.contains("rootProject.file('keystore.properties')") {
        ctx.fail("build.gradle больше не читает android/keystore.properties");
    }
    if !gradle.contains("rootProject.file(\"app/${ksProps['") {
        ctx.fail("build.gradle больше не склеивает storeFile как app/<имя>");
    }
    for frag in [
        "android/app/he-release.keystore",
        "android/keystore.properties",
        "storeFile=he-release.keystore",
        "storePassword=%s",
        "keyAlias=%s",
        "keyPassword=%s",
    ] {
        if !text.contains(frag) {
            ctx.fail(format!("workflow не пишет {frag}"));
        }
    }
    if !text.contains("timeout-minutes:") {
        ctx.fail("нет timeout-minutes у job’ов");
    }

    {
        let vars_path = root.join("android").join("variables.gradle");
        let vars = fs::read(&vars_path)
            .map(|b| String::from_utf8_lossy(&b).into_owned())
            .unwrap_or_default();
        let re_sdk = js_re(r"compileSdkVersion\s*=\s*(\d+)");
        match re_sdk.captures(&vars) {
            None => ctx.fail("variables.gradle без compileSdkVersion"),
            Some(c) => {
                let n = c.get(1).map(|m| m.as_str()).unwrap_or("");
                if !text.contains(&format!("platforms;android-{n}")) {
                    ctx.fail(format!(
                        "workflow не ставит platforms;android-{n} (compileSdk {n})"
                    ));
                }
            }
        }
    }

    if !text.contains("actions/setup-java@v4") || !text.contains("java-version: 21") {
        ctx.fail("workflow без JDK 21 (нужен для AGP 8.x)");
    }

    {
        let bad = count_matches(&js_re(r"uses:\s*actions\/setup-android@[^\s]+"), &text);
        if bad > 0 {
            ctx.fail(format!(
                "actions/setup-android (не существует): {bad} шт — нужен android-actions/setup-android"
            ));
        }
        let good = count_matches(
            &js_re(r"uses:\s*android-actions\/setup-android@[^\s]+"),
            &text,
        );
        if good != 2 {
            ctx.fail(format!(
                "android-actions/setup-android: {good}, ждали 2 (build + release)"
            ));
        }
    }

    // Java: premature end of a block comment (stray */ after stripping strings/comments).
    {
        let java_root = root
            .join("android")
            .join("app")
            .join("src")
            .join("main")
            .join("java");
        let mut java_files = Vec::new();
        fn walk(dir: &Path, out: &mut Vec<std::path::PathBuf>) {
            let Ok(entries) = fs::read_dir(dir) else {
                return;
            };
            let mut entries: Vec<_> = entries.flatten().collect();
            entries.sort_by_key(|e| e.file_name());
            for e in entries {
                let p = e.path();
                if e.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                    walk(&p, out);
                } else if p.extension().and_then(|s| s.to_str()) == Some("java") {
                    out.push(p);
                }
            }
        }
        walk(&java_root, &mut java_files);
        let re_str = js_re(r#""(?:[^"\\\n]|\\.)*""#);
        let re_block = js_re(r"/\*[\s\S]*?\*/");
        for f in java_files {
            let src = fs::read(&f)
                .map(|b| String::from_utf8_lossy(&b).into_owned())
                .unwrap_or_default();
            let no_str = re_str.replace_all(&src, "\"\"");
            let no_comments = re_block.replace_all(&no_str, "");
            if no_comments.contains("*/") {
                ctx.fail(format!(
                    "stray */ в {} (комментарий закрыт досрочно)",
                    f.display()
                ));
            }
        }
    }

    // Duplicate resources in res/values.
    {
        let values_dir = root
            .join("android")
            .join("app")
            .join("src")
            .join("main")
            .join("res")
            .join("values");
        let mut seen: HashMap<String, String> = HashMap::new();
        let mut names: Vec<String> = fs::read_dir(&values_dir)
            .map(|rd| {
                rd.flatten()
                    .filter_map(|e| e.file_name().into_string().ok())
                    .filter(|n| n.ends_with(".xml"))
                    .collect()
            })
            .unwrap_or_default();
        names.sort();
        let re_res = js_re(r#"<(color|string|style|dimen|bool|integer|array)\s+name="([^"]+)""#);
        for f in names {
            let body = fs::read(values_dir.join(&f))
                .map(|b| String::from_utf8_lossy(&b).into_owned())
                .unwrap_or_default();
            for m in re_res.captures_iter(&body) {
                let kind = m.get(1).unwrap().as_str();
                let name = m.get(2).unwrap().as_str();
                let key = format!("{kind}/{name}");
                if let Some(first) = seen.get(&key) {
                    ctx.fail(format!("duplicate resource {key}: {first} + {f}"));
                } else {
                    seen.insert(key, f.clone());
                }
            }
        }
    }

    // 10. Local build artifacts must not be committed.
    {
        let gi = fs::read_to_string(root.join(".gitignore")).unwrap_or_default();
        for pat in ["dist-native/", "web-bundle", "android/assets/"] {
            if !gi.contains(pat) {
                ctx.fail(format!(".gitignore без {pat}"));
            }
        }
    }

    // Publish must work for manual workflow_dispatch too.
    {
        for f in publish_gate_fails(&text) {
            ctx.fail(f);
        }
        if !js_re(r"needs\.prepare\.outputs\.publish\s*==\s*'true'").is_match(&text) {
            ctx.fail("publish не учитывает workflow_dispatch (ручная сборка снова не публикуется)");
        }
        if js_re(r"if:.*startsWith\(github\.ref,\s*'refs\/tags\/v'\)").is_match(&text) {
            ctx.fail("publish снова привязан только к тегам — ручная сборка пропустит публикацию");
        }
        if !text.contains("TAG: ${{ needs.prepare.outputs.tag }}") {
            ctx.fail("publish берёт TAG не из prepare (на ручном запуске github.ref_name = main)");
        }
        if !js_re(r#"--target\s+"?\$GITHUB_SHA"?"#).is_match(&text) {
            ctx.fail(
                "gh release create без --target: ручной релиз создаст тег не на собранном коммите",
            );
        }
        if !text.contains("scripts/apk-version.mjs resolve") {
            ctx.fail("prepare не считает версию через scripts/apk-version.mjs");
        }
        let applies = count_matches(&js_re(r"scripts\/apk-version\.mjs apply"), &text);
        if applies != 2 {
            ctx.fail(format!(
                "apk-version.mjs apply: {applies}, ждали 2 (build + release) — versionName должен совпасть с тегом"
            ));
        }
    }

    // Push в main (релиз на каждый push) + debug-смоук APK в эмуляторе API 36.
    for f in push_trigger_fails(&lines) {
        ctx.fail(f);
    }
    for f in smoke_job_fails(&lines) {
        ctx.fail(f);
    }
    if !root.join("scripts").join("android-smoke.mjs").is_file() {
        ctx.fail("нет scripts/android-smoke.mjs — smoke-джоба workflow осталась без скрипта");
    }

    if !ctx.fails.is_empty() {
        eprintln!("[check-apk-workflow] FAIL:");
        for f in &ctx.fails {
            eprintln!("  - {f}");
        }
        return 1;
    }
    println!("[check-apk-workflow] OK: гейты по env, пути keystore совпадают с gradle.");
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    const WORKFLOW_TRIGGERS: &str = r#"name: android-apk
on:
  workflow_dispatch:
  push:
    branches:
      - main
    tags:
      - 'v*'

concurrency:
  group: x
jobs:
  prepare:
    runs-on: ubuntu-latest
  build:
    needs: prepare
  smoke:
    needs: [prepare, build]
    if: ${{ needs.build.result == 'success' }}
    runs-on: ubuntu-latest
    steps:
      - uses: actions/download-artifact@v4
        with:
          name: he-debug-apk
      - uses: reactivecircus/android-emulator-runner@v2
        with:
          api-level: 36
          script: node scripts/android-smoke.mjs --apk android-smoke/app-debug.apk --out android-smoke-report
      - uses: actions/upload-artifact@v4
        with:
          name: he-android-smoke
  publish:
    needs: [prepare, build, release]
"#;

    #[test]
    fn accepts_push_main_and_tag_triggers() {
        let lines: Vec<&str> = WORKFLOW_TRIGGERS.split('\n').collect();
        let fails = push_trigger_fails(&lines);
        assert!(fails.is_empty(), "{fails:?}");
    }

    #[test]
    fn accepts_inline_branches_and_tags() {
        let wf = "on:\n  push:\n    branches: [main]\n    tags: ['v*']\n";
        let lines: Vec<&str> = wf.split('\n').collect();
        let fails = push_trigger_fails(&lines);
        assert!(fails.is_empty(), "{fails:?}");
    }

    #[test]
    fn rejects_push_without_main_branch() {
        let wf = "on:\n  push:\n    tags:\n      - 'v*'\n";
        let lines: Vec<&str> = wf.split('\n').collect();
        let fails = push_trigger_fails(&lines);
        assert!(fails.iter().any(|f| f.contains("main")), "{fails:?}");
    }

    #[test]
    fn rejects_push_without_tags() {
        let wf = "on:\n  push:\n    branches: [main]\n";
        let lines: Vec<&str> = wf.split('\n').collect();
        let fails = push_trigger_fails(&lines);
        assert!(fails.iter().any(|f| f.contains("v*")), "{fails:?}");
    }

    #[test]
    fn accepts_smoke_job() {
        let lines: Vec<&str> = WORKFLOW_TRIGGERS.split('\n').collect();
        let fails = smoke_job_fails(&lines);
        assert!(fails.is_empty(), "{fails:?}");
    }

    #[test]
    fn rejects_smoke_without_needs() {
        let wf = "jobs:\n  smoke:\n    runs-on: ubuntu-latest\n";
        let lines: Vec<&str> = wf.split('\n').collect();
        let fails = smoke_job_fails(&lines);
        assert!(fails.iter().any(|f| f.contains("needs")), "{fails:?}");
        assert!(
            fails.iter().any(|f| f.contains("emulator-runner")),
            "{fails:?}"
        );
    }

    #[test]
    fn accepts_publish_gated_by_smoke() {
        let text = "on:\n  push:\n    paths-ignore:\n      - 'docs/**'\nconcurrency:\n  group: android-apk-release\njobs:\n  publish:\n    needs: [prepare, build, smoke, release]\n    if: ${{ always() && needs.prepare.outputs.publish == 'true' && needs.build.result == 'success' && needs.smoke.result == 'success' && needs.release.result == 'success' }}\n";
        let fails = publish_gate_fails(text);
        assert!(fails.is_empty(), "{fails:?}");
    }

    #[test]
    fn rejects_publish_without_smoke_gate() {
        let text = "concurrency:\n  group: android-apk-release\njobs:\n  publish:\n    needs: [prepare, build, release]\n";
        let fails = publish_gate_fails(text);
        assert!(fails.iter().any(|f| f.contains("smoke")), "{fails:?}");
        assert!(fails.iter().any(|f| f.contains("publish")), "{fails:?}");
    }

    #[test]
    fn rejects_ref_scoped_concurrency_and_docs_paths() {
        let text = "on:\n  push:\n    branches:\n      - main\nconcurrency:\n  group: android-apk-${{ github.ref }}\njobs:\n  publish:\n    needs: [prepare, build, smoke, release]\n    if: needs.smoke.result == 'success'\n";
        let fails = publish_gate_fails(text);
        assert!(fails.iter().any(|f| f.contains("concurrency")), "{fails:?}");
        assert!(
            fails.iter().any(|f| f.contains("paths-ignore")),
            "{fails:?}"
        );
    }

    #[test]
    fn rejects_smoke_without_debug_apk_artifact() {
        let wf = "jobs:\n  smoke:\n    needs: [prepare, build]\n    steps:\n      - uses: reactivecircus/android-emulator-runner@v2\n        with:\n          api-level: 36\n          script: node scripts/android-smoke.mjs\n      - uses: actions/upload-artifact@v4\n        with:\n          name: he-android-smoke\n";
        let lines: Vec<&str> = wf.split('\n').collect();
        let fails = smoke_job_fails(&lines);
        assert!(
            fails.iter().any(|f| f.contains("he-debug-apk")),
            "{fails:?}"
        );
    }
}
