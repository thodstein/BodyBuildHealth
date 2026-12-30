//! Native port of scripts/check-exercise-catalog-v2.mjs (verify guard каталога упражнений v2, E-01/E-09).
//!
//! Источник правды: src/data/exercise-catalog-v2.json (free-exercise-db, Unlicense).
//! Правила валидации, текст вывода и коды выхода дословно повторяют Node-скрипт:
//!  - JSON разбирается; корень — массив упражнений или { exercises: [...] };
//!  - упражнений не меньше MIN_EXERCISES (800);
//!  - id/name — непустые строки без пробелов по краям; id уникальны;
//!  - force/level/mechanic/equipment/category — строка или null (пустая строка — нарушение);
//!  - primary/secondary/instructions — массивы строк (secondary/instructions могут быть пустыми;
//!    пустые элементы instructions допустимы, в мышцах — нет);
//!  - размер файла не больше 1.2 МБ (1 258 291 байт).

use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::{Component, Path, PathBuf};

pub const CATALOG_REL: &str = "src/data/exercise-catalog-v2.json";
pub const MIN_EXERCISES: usize = 800;
/// Math.round(1.2 * 1024 * 1024) = 1 258 291 байт.
pub const MAX_CATALOG_BYTES: u64 = 1_258_291;

/// Обязательные непустые строковые поля записи.
const REQUIRED_STRING_FIELDS: [&str; 2] = ["id", "name"];
/// Необязательные поля: null или непустая строка (пустая строка — нарушение).
const OPTIONAL_STRING_FIELDS: [&str; 5] = ["force", "level", "mechanic", "equipment", "category"];
/// Массивы строк: primary обязателен и непуст; secondary/instructions могут быть пустыми.
const ARRAY_FIELDS: [&str; 3] = ["primary", "secondary", "instructions"];

/// Порядок полей в summary (`missing: field=n ...`) и в счётчиках missing.
pub const SUMMARY_FIELDS: [&str; 10] = [
    "id",
    "name",
    "force",
    "level",
    "mechanic",
    "equipment",
    "category",
    "primary",
    "secondary",
    "instructions",
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Stats {
    pub shape: Option<&'static str>,
    pub count: usize,
    pub size_bytes: Option<u64>,
    pub missing: [usize; 10],
    pub duplicate_ids: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidationResult {
    pub ok: bool,
    pub errors: Vec<String>,
    pub stats: Stats,
}

fn field_index(field: &str) -> usize {
    SUMMARY_FIELDS
        .iter()
        .position(|f| *f == field)
        .expect("field is part of SUMMARY_FIELDS")
}

/// JS String.prototype.trim(): WhiteSpace + LineTerminator (включая U+FEFF).
fn is_js_whitespace(c: char) -> bool {
    matches!(
        c,
        '\u{0009}'..='\u{000D}'
            | '\u{0020}'
            | '\u{00A0}'
            | '\u{1680}'
            | '\u{2000}'..='\u{200A}'
            | '\u{2028}'
            | '\u{2029}'
            | '\u{202F}'
            | '\u{205F}'
            | '\u{3000}'
            | '\u{FEFF}'
    )
}

fn js_trim(s: &str) -> &str {
    s.trim_matches(is_js_whitespace)
}

fn extract_list(data: &Value) -> Option<(&[Value], &'static str)> {
    if let Some(list) = data.as_array() {
        return Some((list.as_slice(), "array"));
    }
    if let Some(obj) = data.as_object() {
        if let Some(list) = obj.get("exercises").and_then(|v| v.as_array()) {
            return Some((list.as_slice(), "object"));
        }
    }
    None
}

/// Проверить данные каталога v2 (порт validateCatalog из check-exercise-catalog-v2.mjs).
pub fn validate(
    data: &Value,
    size_bytes: Option<u64>,
    min_count: usize,
    max_bytes: u64,
) -> ValidationResult {
    let mut errors: Vec<String> = Vec::new();
    let mut missing = [0usize; 10];
    let mut duplicate_ids: Vec<String> = Vec::new();
    let mut seen_ids: HashMap<String, usize> = HashMap::new();
    let mut stats = Stats {
        shape: None,
        count: 0,
        size_bytes,
        missing,
        duplicate_ids: Vec::new(),
    };

    if let Some(size) = size_bytes {
        if size > max_bytes {
            errors.push(format!(
                "Размер файла {size} байт ({:.1} КБ) больше лимита 1.2 МБ ({max_bytes} байт)",
                size as f64 / 1024.0
            ));
        }
    }

    let Some((list, shape)) = extract_list(data) else {
        errors.push("Ожидался массив упражнений или объект { exercises: [...] }".to_string());
        stats.missing = missing;
        return ValidationResult {
            ok: false,
            errors,
            stats,
        };
    };
    stats.shape = Some(shape);
    stats.count = list.len();
    if list.len() < min_count {
        errors.push(format!(
            "Упражнений меньше минимума: {} < {min_count}",
            list.len()
        ));
    }

    for (idx, item) in list.iter().enumerate() {
        let n = idx + 1;
        let where_ = format!("Запись {n}");
        let Some(obj) = item.as_object() else {
            errors.push(format!("{where_}: ожидался объект упражнения"));
            for slot in missing.iter_mut() {
                *slot += 1;
            }
            continue;
        };

        for field in REQUIRED_STRING_FIELDS {
            let fi = field_index(field);
            match obj.get(field) {
                Some(Value::String(s)) if !js_trim(s).is_empty() => {
                    if s.as_str() != js_trim(s) {
                        errors.push(format!("{where_}: поле {field} содержит пробелы по краям"));
                    }
                }
                _ => {
                    errors.push(format!("{where_}: пустое или отсутствующее поле {field}"));
                    missing[fi] += 1;
                }
            }
        }

        let dup_id = obj
            .get("id")
            .and_then(|v| v.as_str())
            .map(js_trim)
            .filter(|s| !s.is_empty());
        if let Some(id) = dup_id {
            match seen_ids.get(id).copied() {
                Some(first) => {
                    if !duplicate_ids.iter().any(|d| d == id) {
                        duplicate_ids.push(id.to_string());
                    }
                    errors.push(format!("Дубликат id «{id}»: записи {first} и {n}"));
                }
                None => {
                    seen_ids.insert(id.to_string(), n);
                }
            }
        }

        for field in OPTIONAL_STRING_FIELDS {
            let fi = field_index(field);
            let value = obj.get(field);
            if value.is_none() || matches!(value, Some(Value::Null)) {
                missing[fi] += 1;
                continue;
            }
            match value.unwrap() {
                Value::String(s) if js_trim(s).is_empty() => {
                    errors.push(format!("{where_}: пустая строка в поле {field}"));
                    missing[fi] += 1;
                }
                Value::String(s) => {
                    if s.as_str() != js_trim(s) {
                        errors.push(format!("{where_}: поле {field} содержит пробелы по краям"));
                    }
                }
                _ => {
                    errors.push(format!(
                        "{where_}: поле {field} должно быть строкой или null"
                    ));
                    missing[fi] += 1;
                }
            }
        }

        for field in ARRAY_FIELDS {
            let fi = field_index(field);
            let Some(Value::Array(items)) = obj.get(field) else {
                errors.push(format!("{where_}: поле {field} должно быть массивом строк"));
                missing[fi] += 1;
                continue;
            };
            if field == "primary" && items.is_empty() {
                errors.push(format!("{where_}: пустой список primary"));
                missing[fi] += 1;
                continue;
            }
            let mut bad = 0usize;
            for entry in items {
                match entry {
                    Value::String(s) => {
                        // В instructions исходника free-exercise-db встречаются пустые строки
                        // (2 упражнения); движок их отфильтровывает (toStringArray), поэтому
                        // для instructions пустые элементы допустимы, для мышц — нет.
                        if field != "instructions" && js_trim(s).is_empty() {
                            bad += 1;
                        }
                    }
                    _ => bad += 1,
                }
            }
            if bad > 0 {
                errors.push(format!(
                    "{where_}: в поле {field} {bad} нестроковых/пустых элемент(ов)"
                ));
            }
        }
    }

    stats.missing = missing;
    stats.duplicate_ids = duplicate_ids;
    let ok = errors.is_empty();
    ValidationResult { ok, errors, stats }
}

pub fn missing_string(stats: &Stats) -> String {
    SUMMARY_FIELDS
        .iter()
        .enumerate()
        .map(|(i, field)| format!("{field}={}", stats.missing[i]))
        .collect::<Vec<_>>()
        .join(" ")
}

/// Лексическая нормализация `.`/`..` (как path.resolve: `..` выше корня игнорируется).
fn normalize_lexically(path: &Path) -> PathBuf {
    let mut parts: Vec<Component> = Vec::new();
    for comp in path.components() {
        match comp {
            Component::CurDir => {}
            Component::ParentDir => match parts.last() {
                Some(Component::Normal(_)) => {
                    parts.pop();
                }
                Some(Component::RootDir) | Some(Component::Prefix(_)) => {}
                _ => parts.push(comp),
            },
            other => parts.push(other),
        }
    }
    let mut out = PathBuf::new();
    for comp in parts {
        out.push(comp.as_os_str());
    }
    out
}

/// path.resolve(process.cwd(), arg) из Node-скрипта.
fn resolve_from_cwd(arg: &str) -> PathBuf {
    let arg_path = Path::new(arg);
    let joined = if arg_path.is_absolute() {
        arg_path.to_path_buf()
    } else {
        std::env::current_dir()
            .unwrap_or_else(|_| PathBuf::from("."))
            .join(arg_path)
    };
    normalize_lexically(&joined)
}

/// Убрать Windows verbatim-префикс `\\?\` у абсолютного пути диска (как печатает Node).
fn display_path(p: &Path) -> String {
    let s = p.display().to_string();
    if let Some(rest) = s.strip_prefix(r"\\?\") {
        let b = rest.as_bytes();
        if b.len() >= 2 && b[0].is_ascii_alphabetic() && b[1] == b':' {
            return rest.to_string();
        }
    }
    s
}

pub fn run(root: &Path, catalog_override: Option<&str>) -> i32 {
    let target = match catalog_override {
        Some(arg) => resolve_from_cwd(arg),
        None => root.join(CATALOG_REL),
    };
    let target_display = display_path(&target);
    if !target.exists() {
        eprintln!("[exercise-catalog-v2] FAIL: файл не найден: {target_display}");
        return 1;
    }
    let size_bytes = match fs::metadata(&target) {
        Ok(meta) => meta.len(),
        Err(e) => {
            eprintln!("[exercise-catalog-v2] FAIL: не удалось прочитать {target_display}: {e}");
            return 1;
        }
    };
    let bytes = match fs::read(&target) {
        Ok(bytes) => bytes,
        Err(e) => {
            eprintln!("[exercise-catalog-v2] FAIL: не удалось прочитать {target_display}: {e}");
            return 1;
        }
    };
    let raw = String::from_utf8_lossy(&bytes);
    let size_kb = format!("{:.1}", size_bytes as f64 / 1024.0);
    let data: Value = match serde_json::from_str(&raw) {
        Ok(value) => value,
        Err(e) => {
            eprintln!("[exercise-catalog-v2] FAIL: JSON не разбирается ({size_kb} КБ): {e}");
            return 1;
        }
    };
    let result = validate(&data, Some(size_bytes), MIN_EXERCISES, MAX_CATALOG_BYTES);
    let missing_str = missing_string(&result.stats);
    if !result.ok {
        eprintln!(
            "[exercise-catalog-v2] FAIL: {} нарушений (упражнений: {}, размер: {size_kb} КБ, дублей id: {}, missing: {missing_str})",
            result.errors.len(),
            result.stats.count,
            result.stats.duplicate_ids.len()
        );
        let shown = result.errors.len().min(40);
        for err in &result.errors[..shown] {
            eprintln!("  - {err}");
        }
        if result.errors.len() > shown {
            eprintln!("  …и ещё {} нарушений", result.errors.len() - shown);
        }
        return 1;
    }
    println!(
        "[exercise-catalog-v2] OK: {} упражнений, {size_kb} КБ ({size_bytes} байт, лимит 1.2 МБ), дублей id: 0, missing: {missing_str}",
        result.stats.count
    );
    0
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn make_exercise(i: usize) -> Value {
        json!({
            "id": format!("ex_{i}"),
            "name": format!("Exercise {i}"),
            "force": "push",
            "level": "beginner",
            "mechanic": "compound",
            "equipment": "barbell",
            "primary": ["chest"],
            "secondary": ["triceps"],
            "category": "strength",
            "instructions": ["Step 1", "Step 2"],
        })
    }

    fn make_catalog(len: usize) -> Vec<Value> {
        (0..len).map(make_exercise).collect()
    }

    fn validate_default(data: &Value, size_bytes: Option<u64>) -> ValidationResult {
        validate(data, size_bytes, MIN_EXERCISES, MAX_CATALOG_BYTES)
    }

    #[test]
    fn valid_catalog_of_800_exercises_passes() {
        let catalog = Value::Array(make_catalog(MIN_EXERCISES));
        let res = validate_default(&catalog, Some(1000));
        assert!(res.ok, "unexpected errors: {:?}", res.errors);
        assert_eq!(res.stats.shape, Some("array"));
        assert_eq!(res.stats.count, MIN_EXERCISES);
        assert_eq!(res.stats.size_bytes, Some(1000));
        assert_eq!(res.stats.missing, [0; 10]);
        assert!(res.stats.duplicate_ids.is_empty());
        assert_eq!(
            missing_string(&res.stats),
            "id=0 name=0 force=0 level=0 mechanic=0 equipment=0 category=0 primary=0 secondary=0 instructions=0"
        );
        // Граница лимита: ровно MAX_CATALOG_BYTES допустимо.
        let at_limit = validate_default(&catalog, Some(MAX_CATALOG_BYTES));
        assert!(at_limit.ok, "unexpected errors: {:?}", at_limit.errors);
    }

    #[test]
    fn too_small_catalog_reports_minimum() {
        let res = validate_default(&Value::Array(make_catalog(2)), Some(100));
        assert!(!res.ok);
        assert_eq!(res.errors, vec!["Упражнений меньше минимума: 2 < 800"]);
        assert_eq!(res.stats.count, 2);
    }

    #[test]
    fn missing_empty_untrimmed_and_non_object_items_are_reported() {
        let items = vec![
            json!({"id": "", "name": "   ", "force": "push", "level": "beginner",
                   "mechanic": "compound", "equipment": "barbell", "primary": ["chest"],
                   "secondary": [], "category": "strength", "instructions": []}),
            json!({"id": "ex_2", "name": "Exercise 2", "force": "push", "level": "beginner",
                   "mechanic": "compound", "equipment": "", "primary": [], "secondary": [],
                   "category": "strength", "instructions": []}),
            json!({"id": "ex_3", "name": "Exercise 3", "force": "push", "level": "beginner",
                   "mechanic": "compound", "equipment": "barbell", "primary": ["chest"],
                   "secondary": [], "category": "strength", "instructions": "not-array"}),
            json!(42),
            json!({"id": " ex_5 ", "name": " Exercise 5 ", "force": "push", "level": "beginner",
                   "mechanic": "compound", "equipment": "barbell", "primary": ["chest"],
                   "secondary": [], "category": "strength", "instructions": []}),
            json!({"name": 5, "force": "push", "level": "beginner", "mechanic": "compound",
                   "equipment": "barbell", "primary": ["chest"], "secondary": [],
                   "category": "strength", "instructions": []}),
        ];
        let res = validate(&Value::Array(items), None, 1, MAX_CATALOG_BYTES);
        assert!(!res.ok);
        assert_eq!(
            res.errors,
            vec![
                "Запись 1: пустое или отсутствующее поле id",
                "Запись 1: пустое или отсутствующее поле name",
                "Запись 2: пустая строка в поле equipment",
                "Запись 2: пустой список primary",
                "Запись 3: поле instructions должно быть массивом строк",
                "Запись 4: ожидался объект упражнения",
                "Запись 5: поле id содержит пробелы по краям",
                "Запись 5: поле name содержит пробелы по краям",
                "Запись 6: пустое или отсутствующее поле id",
                "Запись 6: пустое или отсутствующее поле name",
            ]
        );
        // missing: id=0 name=1 force=2 level=3 mechanic=4 equipment=5 category=6
        // primary=7 secondary=8 instructions=9
        let missing = res.stats.missing;
        assert_eq!(missing[0], 3); // id: записи 1, 4 (не объект), 6 (нет поля)
        assert_eq!(missing[1], 3); // name: 1 (пробелы), 4, 6 (число)
        assert_eq!(missing[2], 1); // force: только запись 4
        assert_eq!(missing[5], 2); // equipment: запись 2 (пустая строка) + запись 4
        assert_eq!(missing[7], 2); // primary: запись 2 (пустой список) + запись 4
        assert_eq!(missing[9], 2); // instructions: запись 3 (не массив) + запись 4
        assert_eq!(res.stats.count, 6);
    }

    #[test]
    fn optional_non_string_null_and_array_bad_elements() {
        let items = vec![json!({
            "id": "ex_1", "name": "Exercise 1", "force": 123, "level": null,
            "mechanic": "compound", "equipment": "barbell", "category": "strength",
            "primary": ["chest", 42, "  "], "secondary": ["", 5],
            "instructions": ["", "Step"]
        })];
        let res = validate(&Value::Array(items), None, 1, MAX_CATALOG_BYTES);
        assert!(!res.ok);
        assert_eq!(
            res.errors,
            vec![
                "Запись 1: поле force должно быть строкой или null",
                "Запись 1: в поле primary 2 нестроковых/пустых элемент(ов)",
                "Запись 1: в поле secondary 2 нестроковых/пустых элемент(ов)",
            ]
        );
        let missing = res.stats.missing;
        assert_eq!(missing[2], 1); // force: не строка
        assert_eq!(missing[3], 1); // level: null → missing без ошибки
        assert_eq!(missing[7], 0); // primary: битые элементы не увеличивают missing (как в JS)
        assert_eq!(missing[8], 0); // secondary
        assert_eq!(missing[9], 0); // instructions: пустые строки допустимы
    }

    #[test]
    fn duplicate_ids_and_size_limit_are_reported() {
        let mut list = make_catalog(MIN_EXERCISES);
        let dup_id = list[5]["id"].as_str().unwrap().to_string();
        list[10]["id"] = Value::String(dup_id.clone());
        list[20]["id"] = Value::String(dup_id.clone());
        let res = validate_default(&Value::Array(list), Some(MAX_CATALOG_BYTES + 1));
        assert!(!res.ok);
        assert_eq!(res.stats.duplicate_ids, vec![dup_id]);
        assert_eq!(
            res.errors,
            vec![
                format!(
                    "Размер файла {} байт (1228.8 КБ) больше лимита 1.2 МБ (1258291 байт)",
                    MAX_CATALOG_BYTES + 1
                ),
                "Дубликат id «ex_5»: записи 6 и 11".to_string(),
                "Дубликат id «ex_5»: записи 6 и 21".to_string(),
            ]
        );
    }

    #[test]
    fn wrapper_object_and_non_array_rejection() {
        let wrap = json!({ "exercises": [make_exercise(1)] });
        let ok = validate(&wrap, None, 1, MAX_CATALOG_BYTES);
        assert!(ok.ok, "unexpected errors: {:?}", ok.errors);
        assert_eq!(ok.stats.shape, Some("object"));
        assert_eq!(ok.stats.count, 1);

        for bad in [
            json!({"nope": true}),
            json!({"exercises": {"0": make_exercise(1)}}),
            json!("text"),
            json!(null),
            json!(5),
        ] {
            let res = validate(&bad, None, 1, MAX_CATALOG_BYTES);
            assert!(!res.ok);
            assert_eq!(
                res.errors,
                vec!["Ожидался массив упражнений или объект { exercises: [...] }"]
            );
            assert_eq!(res.stats.shape, None);
            assert_eq!(res.stats.count, 0);
        }
    }

    #[test]
    fn js_trim_matches_js_whitespace_set() {
        assert_eq!(js_trim("\u{FEFF} x \u{00A0}"), "x");
        assert_eq!(js_trim("\t\n\r x \u{2028}"), "x");
    }

    struct TempRoot(PathBuf);

    impl Drop for TempRoot {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn temp_root(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("he-verify-catalog-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("src/data")).unwrap();
        dir
    }

    #[test]
    fn run_reads_default_catalog_path_and_returns_exit_codes() {
        let dir = temp_root("run");
        let _guard = TempRoot(dir.clone());

        let valid = Value::Array(make_catalog(MIN_EXERCISES));
        let valid_path = dir.join(CATALOG_REL);
        fs::write(&valid_path, serde_json::to_string(&valid).unwrap()).unwrap();
        assert_eq!(run(&dir, None), 0);

        // Явный путь (как аргумент CLI) разрешается относительно cwd.
        let override_str = valid_path.to_str().unwrap();
        assert_eq!(run(Path::new("unused-root"), Some(override_str)), 0);

        // Маленький каталог — нарушение (меньше 800) → exit 1.
        fs::write(&valid_path, "[{\"id\":\"a\",\"name\":\"A\"}]").unwrap();
        assert_eq!(run(&dir, None), 1);

        // Нет файла → exit 1.
        fs::remove_file(&valid_path).unwrap();
        assert_eq!(run(&dir, None), 1);
    }

    #[test]
    fn real_catalog_passes() {
        let path =
            Path::new(env!("CARGO_MANIFEST_DIR")).join("../../src/data/exercise-catalog-v2.json");
        let bytes = fs::read(&path).unwrap_or_else(|e| panic!("read {}: {e}", path.display()));
        let data: Value = serde_json::from_slice(&bytes).expect("catalog JSON");
        let res = validate_default(&data, Some(bytes.len() as u64));
        assert!(res.ok, "unexpected errors: {:?}", res.errors);
        assert!(res.stats.count >= MIN_EXERCISES);
        assert!(res.stats.duplicate_ids.is_empty());
        assert_eq!(res.stats.missing, [0; 10]);
        assert!(bytes.len() as u64 <= MAX_CATALOG_BYTES);
    }
}
