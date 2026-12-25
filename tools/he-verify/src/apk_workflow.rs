//! Faithful port of scripts/check-apk-workflow.mjs (APK workflow / gradle guard).

use crate::util::{js_re, Ctx};
use regex::Regex;
use std::collections::HashMap;
use std::fs;
use std::path::Path;

fn count_matches(re: &Regex, text: &str) -> usize {
    re.find_iter(text).count()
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
        if !js_re(r"needs:\s*\[prepare,\s*build,\s*release\]").is_match(&text) {
            ctx.fail("publish не зависит от prepare (нет единой версии для ручной сборки)");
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
