//! Faithful port of scripts/verify-biomechanics-guards.mjs (R1/DoD-2/DoD-9/R3 guard).

use crate::util::{js_re, relative_display, walk_files, Ctx};
use serde_json::Value;
use std::fs;
use std::path::Path;

const SKIP_DIRS: &[&str] = &[
    "node_modules",
    ".git",
    "dist",
    ".tmp",
    "build",
    "android",
    "ios",
    "coverage",
    ".vercel",
];

fn json_len(v: Option<&Value>) -> usize {
    v.and_then(|x| x.as_array()).map(|a| a.len()).unwrap_or(0)
}

fn json_str(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}

fn glb_header_ok(buf: &[u8]) -> bool {
    buf.len() >= 20
        && &buf[0..4] == b"glTF"
        && u32::from_le_bytes([buf[4], buf[5], buf[6], buf[7]]) == 2
        && u32::from_le_bytes([buf[16], buf[17], buf[18], buf[19]]) == 0x4E4F534A
}

fn check_hq_glb(root: &Path, rel: &str, fail: &mut dyn FnMut(String)) -> usize {
    let p = root.join(rel);
    let buf = match fs::read(&p) {
        Ok(b) => b,
        Err(_) => {
            fail(format!("MISS {rel}"));
            return 0;
        }
    };
    if !glb_header_ok(&buf) {
        fail(format!("{rel}: невалидный glTF 2.0 заголовок/JSON-чанк"));
        return 0;
    }
    let size_mb = buf.len() as f64 / 1_048_576.0;
    if size_mb > 35.0 {
        fail(format!("{rel}: {size_mb:.1} МБ > 35 МБ"));
    }
    let chunk_len = u32::from_le_bytes([buf[12], buf[13], buf[14], buf[15]]) as usize;
    let chunk_end = (20 + chunk_len).min(buf.len());
    let chunk_text = String::from_utf8_lossy(&buf[20..chunk_end]).into_owned();
    let j: Value = match serde_json::from_str(&chunk_text) {
        Ok(v) => v,
        Err(e) => {
            fail(format!("{rel}: JSON-чанк невалиден: {e}"));
            return 0;
        }
    };
    let meshes = json_len(j.get("meshes"));
    if meshes < 120 {
        fail(format!("{rel}: мешей {meshes} < 120"));
    }
    let ext_used: Vec<String> = j
        .get("extensionsUsed")
        .and_then(|v| v.as_array())
        .map(|a| a.iter().map(json_str).collect())
        .unwrap_or_default();
    for need in ["EXT_meshopt_compression", "KHR_mesh_quantization"] {
        if !ext_used.iter().any(|e| e == need) {
            fail(format!(
                "{rel}: extensionsUsed не содержит {need} (есть: {})",
                ext_used.join(", ")
            ));
        }
    }
    meshes
}

const HMR_MIN_JOINTS: usize = 100;
const HMR_MIN_PRIMITIVES: usize = 4;

/// human-muscle-rig v1.2.0 (robin38n/human-muscle-rig, CC BY 4.0; адаптировано из BodyParts3D):
/// glTF 2.0 + Meshopt/quantization, ≤35 МБ, ≥4 примитива-слоя (muscles/bones/connective/shell),
/// skin с ≥100 суставами (фактически 118). Возвращает (примитивов, суставов скина).
fn check_human_muscle_rig(root: &Path, rel: &str, fail: &mut dyn FnMut(String)) -> (usize, usize) {
    let p = root.join(rel);
    let buf = match fs::read(&p) {
        Ok(b) => b,
        Err(_) => {
            fail(format!("MISS {rel}"));
            return (0, 0);
        }
    };
    if !glb_header_ok(&buf) {
        fail(format!("{rel}: невалидный glTF 2.0 заголовок/JSON-чанк"));
        return (0, 0);
    }
    let size_mb = buf.len() as f64 / 1_048_576.0;
    if size_mb > 35.0 {
        fail(format!("{rel}: {size_mb:.1} МБ > 35 МБ"));
    }
    let chunk_len = u32::from_le_bytes([buf[12], buf[13], buf[14], buf[15]]) as usize;
    let chunk_end = (20 + chunk_len).min(buf.len());
    let chunk_text = String::from_utf8_lossy(&buf[20..chunk_end]).into_owned();
    let j: Value = match serde_json::from_str(&chunk_text) {
        Ok(v) => v,
        Err(e) => {
            fail(format!("{rel}: JSON-чанк невалиден: {e}"));
            return (0, 0);
        }
    };
    let primitives: usize = j
        .get("meshes")
        .and_then(|v| v.as_array())
        .map(|a| {
            a.iter()
                .map(|m| json_len(m.get("primitives")))
                .sum::<usize>()
        })
        .unwrap_or(0);
    if primitives < HMR_MIN_PRIMITIVES {
        fail(format!(
            "{rel}: примитивов {primitives} < {HMR_MIN_PRIMITIVES} (слои muscles/bones/connective/shell)"
        ));
    }
    let (has_skin, joints) = match j.get("skins").and_then(|v| v.as_array()) {
        Some(skins) if !skins.is_empty() => (
            true,
            skins
                .iter()
                .map(|s| json_len(s.get("joints")))
                .sum::<usize>(),
        ),
        _ => {
            fail(format!("{rel}: нет skin"));
            (false, 0)
        }
    };
    if has_skin && joints < HMR_MIN_JOINTS {
        fail(format!("{rel}: суставов скина {joints} < {HMR_MIN_JOINTS}"));
    }
    let ext_used: Vec<String> = j
        .get("extensionsUsed")
        .and_then(|v| v.as_array())
        .map(|a| a.iter().map(json_str).collect())
        .unwrap_or_default();
    for need in ["EXT_meshopt_compression", "KHR_mesh_quantization"] {
        if !ext_used.iter().any(|e| e == need) {
            fail(format!(
                "{rel}: extensionsUsed не содержит {need} (есть: {})",
                ext_used.join(", ")
            ));
        }
    }
    let ext_required: Vec<String> = j
        .get("extensionsRequired")
        .and_then(|v| v.as_array())
        .map(|a| a.iter().map(json_str).collect())
        .unwrap_or_default();
    for need in ["EXT_meshopt_compression", "KHR_mesh_quantization"] {
        if !ext_required.iter().any(|e| e == need) {
            fail(format!(
                "{rel}: extensionsRequired не содержит {need} (есть: {})",
                ext_required.join(", ")
            ));
        }
    }
    // 4 слоя-примитива обязаны ссылаться на материалы muscles/bones/connective/shell.
    let material_names: Vec<String> = j
        .get("materials")
        .and_then(|v| v.as_array())
        .map(|a| {
            a.iter()
                .map(|m| {
                    m.get("name")
                        .and_then(|n| n.as_str())
                        .unwrap_or("")
                        .to_string()
                })
                .collect()
        })
        .unwrap_or_default();
    let mut used_materials: Vec<usize> = Vec::new();
    if let Some(meshes) = j.get("meshes").and_then(|v| v.as_array()) {
        for m in meshes {
            if let Some(prims) = m.get("primitives").and_then(|v| v.as_array()) {
                for prim in prims {
                    if let Some(mi) = prim.get("material").and_then(|v| v.as_u64()) {
                        let mi = mi as usize;
                        if !used_materials.contains(&mi) {
                            used_materials.push(mi);
                        }
                    }
                }
            }
        }
    }
    let used_names: Vec<&str> = used_materials
        .iter()
        .map(|&i| material_names.get(i).map(|s| s.as_str()).unwrap_or(""))
        .collect();
    for need in ["muscles", "bones", "connective", "shell"] {
        if !used_names.iter().any(|n| *n == need) {
            fail(format!(
                "{rel}: слой-материал {need} не используется примитивами (материалы примитивов: {})",
                used_names.join(", ")
            ));
        }
    }
    (primitives, joints)
}

fn check_hq_catalog(root: &Path, fail: &mut dyn FnMut(String)) -> (usize, usize) {
    let mut oa_catalog_len = 0usize;
    let mut oa_muscle_count = 0usize;
    let catalog_rel = "src/data/biomechanics/open-anatomy-catalog.json";
    if !root.join(catalog_rel).exists() {
        fail(format!("MISS {catalog_rel}"));
        return (0, 0);
    }
    match fs::read_to_string(root.join(catalog_rel))
        .map_err(|e| e.to_string())
        .and_then(|t| serde_json::from_str::<Value>(&t).map_err(|e| e.to_string()))
    {
        Ok(v) => match v.as_array() {
            Some(arr) => {
                oa_catalog_len = arr.len();
                if oa_catalog_len < 147 {
                    fail(format!("{catalog_rel}: структур {oa_catalog_len} < 147"));
                }
                oa_muscle_count = arr
                    .iter()
                    .filter(|e| e.get("system").and_then(|s| s.as_str()) == Some("muscles"))
                    .count();
                if oa_muscle_count < 41 {
                    fail(format!("{catalog_rel}: групп мышц {oa_muscle_count} < 41"));
                }
                let mut seen = std::collections::HashSet::new();
                let mut empty_keys = 0usize;
                let mut dup_keys: Vec<String> = Vec::new();
                for e in arr {
                    let key = e.get("key").and_then(|k| k.as_str()).unwrap_or("").trim();
                    if key.is_empty() {
                        empty_keys += 1;
                    } else if !seen.insert(key.to_string()) {
                        dup_keys.push(key.to_string());
                    }
                }
                if empty_keys > 0 {
                    fail(format!("{catalog_rel}: пустых key — {empty_keys}"));
                }
                if !dup_keys.is_empty() {
                    let first5: Vec<&str> = dup_keys.iter().take(5).map(|s| s.as_str()).collect();
                    fail(format!(
                        "{catalog_rel}: дублирующиеся key: {}",
                        first5.join(", ")
                    ));
                }
            }
            None => fail(format!("{catalog_rel}: ожидался JSON-массив")),
        },
        Err(e) => fail(format!("{catalog_rel} невалиден: {e}")),
    }
    (oa_catalog_len, oa_muscle_count)
}

fn check_hq_attribution(root: &Path, fail: &mut dyn FnMut(String)) {
    let attr_rel = "public/models/OPEN_ANATOMY_ATTRIBUTION.md";
    if !root.join(attr_rel).exists() {
        fail(format!("MISS {attr_rel}"));
        return;
    }
    match fs::read_to_string(root.join(attr_rel)) {
        Ok(text) => {
            for needle in ["CC BY 4.0", "BodyParts3D", "MakeHuman"] {
                if !text.contains(needle) {
                    fail(format!("{attr_rel}: нет «{needle}»"));
                }
            }
        }
        Err(e) => fail(format!("{attr_rel}: не читается: {e}")),
    }
}

pub fn run(root: &Path) -> i32 {
    let mut ctx = Ctx::new(root.to_path_buf());
    let mut files = Vec::new();
    walk_files(root, SKIP_DIRS, &mut files);

    let mut rel_files: Vec<String> = files.iter().map(|f| relative_display(root, f)).collect();

    // 1. R1 / DoD-2: 0 Python files anywhere in the repository (excluding skipped dirs).
    let py_re = js_re(r"(?i)\.(py|pyc|pyo)$");
    let py_files: Vec<&String> = rel_files.iter().filter(|f| py_re.is_match(f)).collect();
    if !py_files.is_empty() {
        let first8: Vec<&str> = py_files.iter().take(8).map(|s| s.as_str()).collect();
        ctx.fail(format!(
            "R1/DoD-2: найдено {} Python-файлов: {}",
            py_files.len(),
            first8.join(", ")
        ));
    }

    // 2. R3 / DoD-9: forbidden stubs in production code of the module.
    let biomech_ui_re = js_re(r"Biomechanics[A-Za-z0-9]*\.(tsx|ts)$");
    let module_files: Vec<String> = rel_files
        .drain(..)
        .filter(|rel| {
            let rel_fwd = rel.replace('\\', "/");
            (rel_fwd.starts_with("src/engines/biomechanics/") && !rel_fwd.contains("__tests__"))
                || biomech_ui_re.is_match(&rel_fwd)
                || (rel_fwd.starts_with("src/data/biomechanics/")
                    && rel_fwd.ends_with(".ts")
                    && !rel_fwd.contains("__tests__"))
                || rel_fwd == "src/core/thermal-native.ts"
                || (rel_fwd.starts_with("scripts/")
                    && rel_fwd.to_lowercase().contains("biomech")
                    && !rel_fwd.ends_with("verify-biomechanics-guards.mjs"))
        })
        .collect();

    let re_math_random = js_re(r"\bMath\.random\s*\(");
    let re_stub = js_re(r"\bTODO\b|\bFIXME\b|NotImplementedError");
    for rel in &module_files {
        let Some(text) = ctx.read(rel) else {
            continue;
        };
        if re_math_random.is_match(&text) {
            ctx.fail(format!("R3: Math.random() в {rel}"));
        }
        if re_stub.is_match(&text) {
            ctx.fail(format!("DoD-9: TODO/FIXME/NotImplementedError в {rel}"));
        }
    }
    if module_files.len() < 15 {
        ctx.fail(format!(
            "Модуль биомеханики подозрительно мал: {} файлов",
            module_files.len()
        ));
    }

    // 3. Exercise catalog 24+ and valid JSON.
    let exercises_path = root
        .join("src")
        .join("data")
        .join("biomechanics")
        .join("exercises.json");
    let mut exercise_count = 0usize;
    if !exercises_path.exists() {
        ctx.fail("MISS src/data/biomechanics/exercises.json");
    } else {
        match fs::read_to_string(&exercises_path)
            .map_err(|e| e.to_string())
            .and_then(|t| serde_json::from_str::<Value>(&t).map_err(|e| e.to_string()))
        {
            Ok(cat) => {
                let arr = cat.get("exercises").and_then(|v| v.as_array());
                exercise_count = arr.map(|a| a.len()).unwrap_or(0);
                if arr.is_none() || exercise_count < 24 {
                    ctx.fail(format!("Каталог упражнений < 24: {exercise_count}"));
                }
            }
            Err(e) => ctx.fail(format!("exercises.json невалиден: {e}")),
        }
    }
    if !root
        .join("public")
        .join("biomechanics")
        .join("exercises.json")
        .exists()
    {
        ctx.fail("MISS public/biomechanics/exercises.json");
    }

    // 4. Rig manifest.
    let manifest_path = root
        .join("public")
        .join("biomechanics")
        .join("anatomy_rig_manifest.json");
    let manifest_src = root
        .join("src")
        .join("data")
        .join("biomechanics")
        .join("anatomy-rig-manifest.json");
    let mut rig_manifest: Option<Value> = None;
    let mut manifest_bone_count = 0usize;
    let mut manifest_bundle_count = 0usize;
    for p in [&manifest_path, &manifest_src] {
        if !p.exists() {
            ctx.fail(format!("MISS {}", relative_display(root, p)));
        }
    }
    if manifest_path.exists() {
        match fs::read_to_string(&manifest_path)
            .map_err(|e| e.to_string())
            .and_then(|t| serde_json::from_str::<Value>(&t).map_err(|e| e.to_string()))
        {
            Ok(m) => {
                manifest_bundle_count = json_len(m.get("muscleBundles"));
                manifest_bone_count = json_len(m.get("rig").and_then(|r| r.get("bones")));
                if manifest_bundle_count < 107 {
                    ctx.fail(format!(
                        "Манифест: пучков {manifest_bundle_count} < 107 (полное тело: full-body-muscles.json)"
                    ));
                }
                if manifest_bone_count < 35 {
                    ctx.fail(format!(
                        "Манифест: костей {manifest_bone_count} < 35 (полное тело: 17 Humanoid + 18 новых)"
                    ));
                }
                rig_manifest = Some(m);
            }
            Err(e) => ctx.fail(format!("Манифест невалиден: {e}")),
        }
    }

    // 5. GLB assets.
    let mut glb_muscle_count = 0usize;
    let mut glb_joint_count = 0usize;
    let mut glb_material_count = 0usize;
    let mut glb_texture_count = 0usize;

    for rel in [
        "public/models/anatomy_athlete.glb",
        "public/models/equipment_atlas.glb",
    ] {
        let p = root.join(rel);
        if !p.exists() {
            ctx.fail(format!("MISS {rel}"));
            continue;
        }
        let buf = match fs::read(&p) {
            Ok(b) => b,
            Err(_) => {
                ctx.fail(format!("MISS {rel}"));
                continue;
            }
        };
        if !glb_header_ok(&buf) {
            ctx.fail(format!("{rel}: невалидный glTF 2.0 заголовок/JSON-чанк"));
            continue;
        }
        let size_mb = buf.len() as f64 / 1_048_576.0;
        if size_mb > 35.0 {
            ctx.fail(format!("{rel}: {size_mb:.1} МБ > 35 МБ"));
        }
        let chunk_len = u32::from_le_bytes([buf[12], buf[13], buf[14], buf[15]]) as usize;
        let chunk_end = (20 + chunk_len).min(buf.len());
        let chunk_text = if buf.len() >= 20 {
            String::from_utf8_lossy(&buf[20..chunk_end]).into_owned()
        } else {
            String::new()
        };
        let j: Value = match serde_json::from_str(&chunk_text) {
            Ok(v) => v,
            Err(e) => {
                ctx.fail(format!("{rel}: JSON-чанк невалиден: {e}"));
                continue;
            }
        };

        if rel.contains("anatomy") {
            let names: Vec<String> = j
                .get("meshes")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter()
                        .map(|m| json_str(m.get("name").unwrap_or(&Value::Null)))
                        .collect()
                })
                .unwrap_or_default();

            let prim_re = js_re(r"(?i)\b(sphere|cylinder|capsule|cone|box|cube|plane|oval)\b");
            let prim: Vec<&String> = names.iter().filter(|n| prim_re.is_match(n)).collect();
            if !prim.is_empty() {
                let first5: Vec<&str> = prim.iter().take(5).map(|s| s.as_str()).collect();
                ctx.fail(format!(
                    "{rel}: процедурные примитивы в мешах: {}",
                    first5.join(", ")
                ));
            }

            match j.get("skins").and_then(|v| v.as_array()) {
                Some(skins) if !skins.is_empty() => {
                    glb_joint_count = skins
                        .iter()
                        .map(|s| json_len(s.get("joints")))
                        .sum::<usize>();
                    if glb_joint_count < 35 {
                        ctx.fail(format!("{rel}: суставов скина {glb_joint_count} < 35"));
                    }
                }
                _ => ctx.fail(format!("{rel}: нет skin")),
            }

            let muscle_count = names.iter().filter(|n| n.starts_with("muscle_")).count();
            glb_muscle_count = muscle_count;
            if muscle_count < 107 {
                ctx.fail(format!("{rel}: мышечных sub-mesh {muscle_count} < 107"));
            }

            if let Some(manifest) = &rig_manifest {
                let node_names: std::collections::HashSet<String> = j
                    .get("nodes")
                    .and_then(|v| v.as_array())
                    .map(|a| {
                        a.iter()
                            .map(|n| json_str(n.get("name").unwrap_or(&Value::Null)))
                            .collect()
                    })
                    .unwrap_or_default();
                let missing_bones: Vec<String> = manifest
                    .get("rig")
                    .and_then(|r| r.get("bones"))
                    .and_then(|v| v.as_array())
                    .map(|a| {
                        a.iter()
                            .filter_map(|b| b.get("name").and_then(|n| n.as_str()))
                            .filter(|n| !node_names.contains(*n))
                            .map(|s| s.to_string())
                            .collect()
                    })
                    .unwrap_or_default();
                if !missing_bones.is_empty() {
                    let first8: Vec<&str> =
                        missing_bones.iter().take(8).map(|s| s.as_str()).collect();
                    ctx.fail(format!(
                        "{rel}: в нодах отсутствуют кости манифеста: {}",
                        first8.join(", ")
                    ));
                }
                let mesh_name_set: std::collections::HashSet<String> =
                    names.iter().cloned().collect();
                let missing_muscles: Vec<String> = manifest
                    .get("muscleBundles")
                    .and_then(|v| v.as_array())
                    .map(|a| {
                        a.iter()
                            .filter_map(|b| b.get("mesh").and_then(|n| n.as_str()))
                            .filter(|n| !mesh_name_set.contains(*n))
                            .map(|s| s.to_string())
                            .collect()
                    })
                    .unwrap_or_default();
                if !missing_muscles.is_empty() {
                    let first8: Vec<&str> =
                        missing_muscles.iter().take(8).map(|s| s.as_str()).collect();
                    ctx.fail(format!(
                        "{rel}: нет sub-mesh пучков манифеста: {}",
                        first8.join(", ")
                    ));
                }
            }

            let images: Vec<Value> = j
                .get("images")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            let textures_len = json_len(j.get("textures"));
            let mats: Vec<Value> = j
                .get("materials")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            glb_material_count = mats.len();
            glb_texture_count = images.len();
            if images.len() < 2 {
                ctx.fail(format!("{rel}: встроенных текстур {} < 2", images.len()));
            }
            for img in &images {
                let mime = img.get("mimeType").and_then(|v| v.as_str()).unwrap_or("");
                let bv = img.get("bufferView");
                let bv_ok = matches!(bv, Some(v) if !v.is_null());
                if !mime.starts_with("image/") || !bv_ok {
                    ctx.fail(format!(
                        "{rel}: изображение без встроенного bufferView/mimeType"
                    ));
                }
            }
            let with_normal = mats
                .iter()
                .filter(|m| {
                    let nt = m.get("normalTexture");
                    let idx = nt.and_then(|n| n.get("index")).and_then(|v| v.as_u64());
                    matches!(idx, Some(i) if (i as usize) < textures_len)
                })
                .count();
            if mats.is_empty() || with_normal < mats.len() {
                ctx.fail(format!(
                    "{rel}: normalTexture только у {with_normal}/{} материалов",
                    mats.len()
                ));
            }

            let comp_size = |ct: Option<i64>| -> f64 {
                match ct {
                    Some(5120) | Some(5121) => 1.0,
                    Some(5122) | Some(5123) => 2.0,
                    Some(5125) | Some(5126) => 4.0,
                    _ => 0.0,
                }
            };
            let type_comps = |t: Option<&str>| -> f64 {
                match t {
                    Some("SCALAR") => 1.0,
                    Some("VEC2") => 2.0,
                    Some("VEC3") => 3.0,
                    Some("VEC4") => 4.0,
                    Some("MAT2") => 4.0,
                    Some("MAT3") => 9.0,
                    Some("MAT4") => 16.0,
                    _ => 0.0,
                }
            };
            let bvs = j.get("bufferViews").and_then(|v| v.as_array());
            let accessors = j.get("accessors").and_then(|v| v.as_array());
            if let Some(accessors) = accessors {
                for (ai, a) in accessors.iter().enumerate() {
                    let bv_idx = match a.get("bufferView") {
                        Some(v) if !v.is_null() => v.as_u64().map(|x| x as usize),
                        _ => continue,
                    };
                    let bv = bv_idx.and_then(|i| bvs.and_then(|arr| arr.get(i)));
                    let elem_size = comp_size(a.get("componentType").and_then(|v| v.as_i64()))
                        * type_comps(a.get("type").and_then(|v| v.as_str()));
                    let byte_offset = a.get("byteOffset").and_then(|v| v.as_f64()).unwrap_or(0.0);
                    let count = a.get("count").and_then(|v| v.as_f64()).unwrap_or(f64::NAN);
                    let bv_len = bv
                        .and_then(|b| b.get("byteLength"))
                        .and_then(|v| v.as_f64())
                        .unwrap_or(f64::NAN);
                    if bv.is_none()
                        || !(elem_size > 0.0)
                        || byte_offset + count * elem_size > bv_len
                    {
                        let ct = a.get("componentType").and_then(|v| v.as_i64()).unwrap_or(0);
                        let ty = a.get("type").and_then(|v| v.as_str()).unwrap_or("");
                        let cnt = a.get("count").and_then(|v| v.as_f64()).unwrap_or(0.0);
                        ctx.fail(format!(
                            "{rel}: accessors[{ai}] не помещается в bufferView ({}×{}/{:?})",
                            cnt as i64, ty, ct
                        ));
                        break;
                    }
                }
            }
        } else {
            let has_barbell = j
                .get("meshes")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter().any(|m| {
                        m.get("name")
                            .and_then(|n| n.as_str())
                            .map(|n| n == "equip_barbell")
                            .unwrap_or(false)
                    })
                })
                .unwrap_or(false);
            if !has_barbell {
                ctx.fail(format!("{rel}: нет меша equip_barbell"));
            }
        }
    }

    // 6. HQ Open Anatomy (open-anatomy-3d, CC BY 4.0): GLB models, catalog, attribution.
    let mut oa_meshes = [0usize; 2];
    for (idx, rel) in [
        "public/models/open-anatomy-male.glb",
        "public/models/open-anatomy-female.glb",
    ]
    .iter()
    .enumerate()
    {
        oa_meshes[idx] = check_hq_glb(root, rel, &mut |msg| ctx.fail(msg));
    }

    let (oa_catalog_len, oa_muscle_count) = check_hq_catalog(root, &mut |msg| ctx.fail(msg));
    check_hq_attribution(root, &mut |msg| ctx.fail(msg));

    // 7. human-muscle-rig v1.2.0 (CC BY 4.0, robin38n/human-muscle-rig): GLB мужской и женской моделей.
    let mut hmr_stats = [(0usize, 0usize); 2];
    for (idx, rel) in [
        "public/models/human-muscle-rig.complete.meshopt.glb",
        "public/models/human-muscle-rig.female.complete.meshopt.glb",
    ]
    .iter()
    .enumerate()
    {
        hmr_stats[idx] = check_human_muscle_rig(root, rel, &mut |msg| ctx.fail(msg));
    }

    if !ctx.fails.is_empty() {
        eprintln!("[verify-biomechanics-guards] FAIL:");
        for f in &ctx.fails {
            eprintln!(" - {f}");
        }
        return 1;
    }
    println!(
        "[verify-biomechanics-guards] OK: 0 Python files · {} prod-файлов без заглушек/Math.random · каталог {} упражнений · манифест {} костей / {} пучков · anatomy_athlete.glb {} muscle_* sub-mesh / {} суставов скина / {} PBR-материалов (normalTexture у всех, текстур: {}) · equip_barbell OK · open-anatomy.glb {}/{} мешей / {} структур / {} группа мышц (CC BY 4.0) OK · human-muscle-rig.glb {}/{} примитивов / {}/{} суставов скина OK",
        module_files.len(),
        exercise_count,
        manifest_bone_count,
        manifest_bundle_count,
        glb_muscle_count,
        glb_joint_count,
        glb_material_count,
        glb_texture_count,
        oa_meshes[0],
        oa_meshes[1],
        oa_catalog_len,
        oa_muscle_count,
        hmr_stats[0].0,
        hmr_stats[1].0,
        hmr_stats[0].1,
        hmr_stats[1].1
    );
    0
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::{Path, PathBuf};

    /// Временный корень теста: удаляет каталог при drop (в т.ч. при panic в assert).
    struct TempRoot(PathBuf);

    impl std::ops::Deref for TempRoot {
        type Target = Path;
        fn deref(&self) -> &Path {
            &self.0
        }
    }

    impl AsRef<Path> for TempRoot {
        fn as_ref(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for TempRoot {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn temp_root(name: &str) -> TempRoot {
        let dir =
            std::env::temp_dir().join(format!("he-verify-biomech-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("public/models")).unwrap();
        fs::create_dir_all(dir.join("src/data/biomechanics")).unwrap();
        TempRoot(dir)
    }

    fn make_glb(json: &str) -> Vec<u8> {
        let mut json_bytes = json.as_bytes().to_vec();
        while json_bytes.len() % 4 != 0 {
            json_bytes.push(b' ');
        }
        let chunk_len = json_bytes.len() as u32;
        let total_len = 12u32 + 8u32 + chunk_len;
        let mut out = Vec::with_capacity(total_len as usize);
        out.extend_from_slice(b"glTF");
        out.extend_from_slice(&2u32.to_le_bytes());
        out.extend_from_slice(&total_len.to_le_bytes());
        out.extend_from_slice(&chunk_len.to_le_bytes());
        out.extend_from_slice(&0x4E4F534Au32.to_le_bytes());
        out.extend_from_slice(&json_bytes);
        out
    }

    fn valid_hq_json(meshes: usize, ext: &[&str]) -> String {
        let mesh_items = vec!["{}"; meshes].join(",");
        let ext_items = ext
            .iter()
            .map(|e| format!("\"{e}\""))
            .collect::<Vec<_>>()
            .join(",");
        format!(
            "{{\"asset\":{{\"version\":\"2.0\"}},\"meshes\":[{mesh_items}],\"extensionsUsed\":[{ext_items}]}}"
        )
    }

    fn make_catalog(len: usize, muscles: usize) -> String {
        let items: Vec<String> = (0..len)
            .map(|i| {
                let system = if i < muscles { "muscles" } else { "skin" };
                format!("{{\"key\":\"k{i}\",\"system\":\"{system}\"}}")
            })
            .collect();
        format!("[{}]", items.join(","))
    }

    fn write_glb(root: &Path, rel: &str, bytes: &[u8]) {
        fs::write(root.join(rel), bytes).unwrap();
    }

    fn write_catalog(root: &Path, json: &str) {
        fs::write(
            root.join("src/data/biomechanics/open-anatomy-catalog.json"),
            json,
        )
        .unwrap();
    }

    fn run_glb(root: &Path, rel: &str) -> (usize, Vec<String>) {
        let mut fails = Vec::new();
        let meshes = check_hq_glb(root, rel, &mut |msg| fails.push(msg));
        (meshes, fails)
    }

    fn run_catalog(root: &Path) -> ((usize, usize), Vec<String>) {
        let mut fails = Vec::new();
        let counts = check_hq_catalog(root, &mut |msg| fails.push(msg));
        (counts, fails)
    }

    fn run_attribution(root: &Path) -> Vec<String> {
        let mut fails = Vec::new();
        check_hq_attribution(root, &mut |msg| fails.push(msg));
        fails
    }

    fn valid_hmr_json(primitives: usize, joints: usize, ext: &[&str]) -> String {
        let prim_items = (0..primitives)
            .map(|i| format!("{{\"material\":{}}}", i % 4))
            .collect::<Vec<_>>()
            .join(",");
        let joint_items = (0..joints)
            .map(|i| i.to_string())
            .collect::<Vec<_>>()
            .join(",");
        let ext_items = ext
            .iter()
            .map(|e| format!("\"{e}\""))
            .collect::<Vec<_>>()
            .join(",");
        format!(
            "{{\"asset\":{{\"version\":\"2.0\"}},\"materials\":[{{\"name\":\"muscles\"}},{{\"name\":\"bones\"}},{{\"name\":\"connective\"}},{{\"name\":\"shell\"}}],\"meshes\":[{{\"primitives\":[{prim_items}]}}],\"skins\":[{{\"joints\":[{joint_items}]}}],\"extensionsUsed\":[{ext_items}],\"extensionsRequired\":[{ext_items}]}}"
        )
    }

    fn valid_hmr_json_no_required(primitives: usize, joints: usize) -> String {
        valid_hmr_json(
            primitives,
            joints,
            &["EXT_meshopt_compression", "KHR_mesh_quantization"],
        )
        .replace(
            ",\"extensionsRequired\":[\"EXT_meshopt_compression\",\"KHR_mesh_quantization\"]",
            "",
        )
    }

    fn run_hmr(root: &Path, rel: &str) -> ((usize, usize), Vec<String>) {
        let mut fails = Vec::new();
        let stats = check_human_muscle_rig(root, rel, &mut |msg| fails.push(msg));
        (stats, fails)
    }

    #[test]
    fn glb_header_ok_accepts_valid_and_rejects_truncated_or_bad_fields() {
        let ok = make_glb("{}");
        assert!(glb_header_ok(&ok));
        assert!(!glb_header_ok(&[]));
        assert!(!glb_header_ok(&[b'g', b'l', b'T', b'F', 2, 0, 0, 0]));
        assert!(!glb_header_ok(&ok[..19]));
    }

    #[test]
    fn hq_glb_happy_path_returns_mesh_count_and_no_fails() {
        let root = temp_root("glb-ok");
        let rel = "public/models/open-anatomy-male.glb";
        let json = valid_hq_json(120, &["EXT_meshopt_compression", "KHR_mesh_quantization"]);
        write_glb(&root, rel, &make_glb(&json));
        let (meshes, fails) = run_glb(&root, rel);
        assert_eq!(meshes, 120);
        assert!(fails.is_empty(), "unexpected fails: {fails:?}");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hq_glb_truncated_8_and_19_bytes_fail_without_panic() {
        let root = temp_root("glb-truncated");
        let rel = "public/models/open-anatomy-male.glb";
        let version2 = [b'g', b'l', b'T', b'F', 2, 0, 0, 0];
        let mut nineteen = version2.to_vec();
        nineteen.resize(19, 0);
        for bytes in [version2.to_vec(), nineteen] {
            assert!(!glb_header_ok(&bytes));
            write_glb(&root, rel, &bytes);
            let (meshes, fails) = run_glb(&root, rel);
            assert_eq!(meshes, 0);
            assert_eq!(
                fails,
                vec![format!("{rel}: невалидный glTF 2.0 заголовок/JSON-чанк")]
            );
        }
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hq_glb_wrong_magic_and_wrong_chunk_type_fail() {
        let root = temp_root("glb-bad-header");
        let rel = "public/models/open-anatomy-male.glb";
        let json = valid_hq_json(120, &["EXT_meshopt_compression", "KHR_mesh_quantization"]);

        let mut wrong_magic = make_glb(&json);
        wrong_magic[0..4].copy_from_slice(b"XXXX");
        assert!(!glb_header_ok(&wrong_magic));
        write_glb(&root, rel, &wrong_magic);
        let (meshes, fails) = run_glb(&root, rel);
        assert_eq!(meshes, 0);
        assert_eq!(
            fails,
            vec![format!("{rel}: невалидный glTF 2.0 заголовок/JSON-чанк")]
        );

        let mut wrong_chunk = make_glb(&json);
        wrong_chunk[16..20].copy_from_slice(&0x004E4942u32.to_le_bytes());
        assert!(!glb_header_ok(&wrong_chunk));
        write_glb(&root, rel, &wrong_chunk);
        let (meshes, fails) = run_glb(&root, rel);
        assert_eq!(meshes, 0);
        assert_eq!(
            fails,
            vec![format!("{rel}: невалидный glTF 2.0 заголовок/JSON-чанк")]
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hq_glb_invalid_json_chunk_fails() {
        let root = temp_root("glb-bad-json");
        let rel = "public/models/open-anatomy-male.glb";
        write_glb(&root, rel, &make_glb("{not json"));
        let (meshes, fails) = run_glb(&root, rel);
        assert_eq!(meshes, 0);
        assert_eq!(fails.len(), 1, "{fails:?}");
        assert!(
            fails[0].starts_with(&format!("{rel}: JSON-чанк невалиден: ")),
            "{fails:?}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hq_glb_mesh_threshold_119_fails_and_121_passes() {
        let root = temp_root("glb-meshes");
        let rel = "public/models/open-anatomy-male.glb";
        let ext = ["EXT_meshopt_compression", "KHR_mesh_quantization"];

        write_glb(&root, rel, &make_glb(&valid_hq_json(119, &ext)));
        let (meshes, fails) = run_glb(&root, rel);
        assert_eq!(meshes, 119);
        assert_eq!(fails, vec![format!("{rel}: мешей 119 < 120")]);

        write_glb(&root, rel, &make_glb(&valid_hq_json(121, &ext)));
        let (meshes, fails) = run_glb(&root, rel);
        assert_eq!(meshes, 121);
        assert!(fails.is_empty(), "unexpected fails: {fails:?}");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hq_glb_missing_extensions_are_named() {
        let root = temp_root("glb-extensions");
        let rel = "public/models/open-anatomy-male.glb";

        write_glb(
            &root,
            rel,
            &make_glb(&valid_hq_json(120, &["KHR_mesh_quantization"])),
        );
        let (meshes, fails) = run_glb(&root, rel);
        assert_eq!(meshes, 120);
        assert_eq!(fails.len(), 1, "{fails:?}");
        assert!(
            fails[0].contains("extensionsUsed не содержит EXT_meshopt_compression"),
            "{fails:?}"
        );

        write_glb(
            &root,
            rel,
            &make_glb(&valid_hq_json(120, &["EXT_meshopt_compression"])),
        );
        let (meshes, fails) = run_glb(&root, rel);
        assert_eq!(meshes, 120);
        assert_eq!(fails.len(), 1, "{fails:?}");
        assert!(
            fails[0].contains("extensionsUsed не содержит KHR_mesh_quantization"),
            "{fails:?}"
        );

        write_glb(&root, rel, &make_glb(&valid_hq_json(120, &[])));
        let (_, fails) = run_glb(&root, rel);
        assert_eq!(fails.len(), 2, "{fails:?}");
        assert!(fails.iter().any(|f| f.contains("EXT_meshopt_compression")));
        assert!(fails.iter().any(|f| f.contains("KHR_mesh_quantization")));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hq_glb_missing_file_reports_miss() {
        let root = temp_root("glb-missing");
        let rel = "public/models/open-anatomy-female.glb";
        let (meshes, fails) = run_glb(&root, rel);
        assert_eq!(meshes, 0);
        assert_eq!(fails, vec![format!("MISS {rel}")]);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hmr_glb_happy_path_returns_primitives_joints_and_no_fails() {
        let root = temp_root("hmr-ok");
        let rel = "public/models/human-muscle-rig.complete.meshopt.glb";
        let json = valid_hmr_json(
            4,
            118,
            &["EXT_meshopt_compression", "KHR_mesh_quantization"],
        );
        write_glb(&root, rel, &make_glb(&json));
        let ((primitives, joints), fails) = run_hmr(&root, rel);
        assert_eq!((primitives, joints), (4, 118));
        assert!(fails.is_empty(), "unexpected fails: {fails:?}");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hmr_glb_missing_file_reports_miss() {
        let root = temp_root("hmr-missing");
        let rel = "public/models/human-muscle-rig.female.complete.meshopt.glb";
        let (stats, fails) = run_hmr(&root, rel);
        assert_eq!(stats, (0, 0));
        assert_eq!(fails, vec![format!("MISS {rel}")]);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hmr_glb_truncated_8_and_19_bytes_fail_without_panic() {
        let root = temp_root("hmr-truncated");
        let rel = "public/models/human-muscle-rig.complete.meshopt.glb";
        let version2 = [b'g', b'l', b'T', b'F', 2, 0, 0, 0];
        let mut nineteen = version2.to_vec();
        nineteen.resize(19, 0);
        for bytes in [version2.to_vec(), nineteen] {
            assert!(!glb_header_ok(&bytes));
            write_glb(&root, rel, &bytes);
            let (stats, fails) = run_hmr(&root, rel);
            assert_eq!(stats, (0, 0));
            assert_eq!(
                fails,
                vec![format!("{rel}: невалидный glTF 2.0 заголовок/JSON-чанк")]
            );
        }
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hmr_glb_invalid_json_chunk_fails() {
        let root = temp_root("hmr-bad-json");
        let rel = "public/models/human-muscle-rig.female.complete.meshopt.glb";
        write_glb(&root, rel, &make_glb("{not json"));
        let (stats, fails) = run_hmr(&root, rel);
        assert_eq!(stats, (0, 0));
        assert_eq!(fails.len(), 1, "{fails:?}");
        assert!(
            fails[0].starts_with(&format!("{rel}: JSON-чанк невалиден: ")),
            "{fails:?}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hmr_glb_without_skin_fails() {
        let root = temp_root("hmr-no-skin");
        let rel = "public/models/human-muscle-rig.complete.meshopt.glb";
        let json = "{\"asset\":{\"version\":\"2.0\"},\"materials\":[{\"name\":\"muscles\"},{\"name\":\"bones\"},{\"name\":\"connective\"},{\"name\":\"shell\"}],\"meshes\":[{\"primitives\":[{\"material\":0},{\"material\":1},{\"material\":2},{\"material\":3}]}],\"extensionsUsed\":[\"EXT_meshopt_compression\",\"KHR_mesh_quantization\"],\"extensionsRequired\":[\"EXT_meshopt_compression\",\"KHR_mesh_quantization\"]}";
        write_glb(&root, rel, &make_glb(json));
        let ((primitives, joints), fails) = run_hmr(&root, rel);
        assert_eq!((primitives, joints), (4, 0));
        assert_eq!(fails, vec![format!("{rel}: нет skin")]);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hmr_glb_joint_threshold_99_fails_and_100_passes() {
        let root = temp_root("hmr-joints");
        let rel = "public/models/human-muscle-rig.complete.meshopt.glb";
        let ext = ["EXT_meshopt_compression", "KHR_mesh_quantization"];

        write_glb(&root, rel, &make_glb(&valid_hmr_json(4, 99, &ext)));
        let ((primitives, joints), fails) = run_hmr(&root, rel);
        assert_eq!((primitives, joints), (4, 99));
        assert_eq!(fails, vec![format!("{rel}: суставов скина 99 < 100")]);

        write_glb(&root, rel, &make_glb(&valid_hmr_json(4, 100, &ext)));
        let ((primitives, joints), fails) = run_hmr(&root, rel);
        assert_eq!((primitives, joints), (4, 100));
        assert!(fails.is_empty(), "unexpected fails: {fails:?}");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hmr_glb_primitive_threshold_3_fails_and_4_passes() {
        let root = temp_root("hmr-primitives");
        let rel = "public/models/human-muscle-rig.female.complete.meshopt.glb";
        let ext = ["EXT_meshopt_compression", "KHR_mesh_quantization"];

        write_glb(&root, rel, &make_glb(&valid_hmr_json(3, 118, &ext)));
        let ((primitives, joints), fails) = run_hmr(&root, rel);
        assert_eq!((primitives, joints), (3, 118));
        assert!(
            fails.iter().any(|f| f.contains("примитивов 3 < 4")),
            "{fails:?}"
        );
        // 3 примитива используют только материалы 0..2 → не хватает слоя shell.
        assert!(
            fails
                .iter()
                .any(|f| f.contains("слой-материал shell не используется")),
            "{fails:?}"
        );

        write_glb(&root, rel, &make_glb(&valid_hmr_json(4, 118, &ext)));
        let ((primitives, joints), fails) = run_hmr(&root, rel);
        assert_eq!((primitives, joints), (4, 118));
        assert!(fails.is_empty(), "unexpected fails: {fails:?}");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hmr_glb_missing_extensions_are_named() {
        let root = temp_root("hmr-extensions");
        let rel = "public/models/human-muscle-rig.complete.meshopt.glb";

        write_glb(
            &root,
            rel,
            &make_glb(&valid_hmr_json(4, 118, &["KHR_mesh_quantization"])),
        );
        let (_, fails) = run_hmr(&root, rel);
        assert!(
            fails
                .iter()
                .any(|f| f.contains("extensionsUsed не содержит EXT_meshopt_compression")),
            "{fails:?}"
        );
        assert!(
            fails
                .iter()
                .any(|f| f.contains("extensionsRequired не содержит EXT_meshopt_compression")),
            "{fails:?}"
        );
        assert_eq!(fails.len(), 2, "{fails:?}");

        write_glb(&root, rel, &make_glb(&valid_hmr_json(4, 118, &[])));
        let (_, fails) = run_hmr(&root, rel);
        assert_eq!(fails.len(), 4, "{fails:?}");
        assert!(fails.iter().any(|f| f.contains("EXT_meshopt_compression")));
        assert!(fails.iter().any(|f| f.contains("KHR_mesh_quantization")));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hmr_glb_missing_required_extensions_fails() {
        let root = temp_root("hmr-required");
        let rel = "public/models/human-muscle-rig.complete.meshopt.glb";
        write_glb(&root, rel, &make_glb(&valid_hmr_json_no_required(4, 118)));
        let (_, fails) = run_hmr(&root, rel);
        assert_eq!(fails.len(), 2, "{fails:?}");
        assert!(
            fails
                .iter()
                .any(|f| f.contains("extensionsRequired не содержит EXT_meshopt_compression")),
            "{fails:?}"
        );
        assert!(
            fails
                .iter()
                .any(|f| f.contains("extensionsRequired не содержит KHR_mesh_quantization")),
            "{fails:?}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hmr_glb_layers_must_use_four_named_materials() {
        let root = temp_root("hmr-layers");
        let rel = "public/models/human-muscle-rig.female.complete.meshopt.glb";
        // 4 примитива, но все ссылаются на материал 0 ('muscles') → нет bones/connective/shell.
        let json = "{\"asset\":{\"version\":\"2.0\"},\"materials\":[{\"name\":\"muscles\"}],\"meshes\":[{\"primitives\":[{\"material\":0},{\"material\":0},{\"material\":0},{\"material\":0}]}],\"skins\":[{\"joints\":[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114,115,116,117,118]}],\"extensionsUsed\":[\"EXT_meshopt_compression\",\"KHR_mesh_quantization\"],\"extensionsRequired\":[\"EXT_meshopt_compression\",\"KHR_mesh_quantization\"]}";
        write_glb(&root, rel, &make_glb(json));
        let (_, fails) = run_hmr(&root, rel);
        assert_eq!(fails.len(), 3, "{fails:?}");
        for need in ["bones", "connective", "shell"] {
            assert!(
                fails
                    .iter()
                    .any(|f| f.contains(&format!("слой-материал {need} не используется"))),
                "{fails:?}"
            );
        }
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hmr_glb_over_35mb_fails() {
        let root = temp_root("hmr-size");
        let rel = "public/models/human-muscle-rig.complete.meshopt.glb";
        let mut bytes = make_glb(&valid_hmr_json(
            4,
            118,
            &["EXT_meshopt_compression", "KHR_mesh_quantization"],
        ));
        bytes.resize(36 * 1024 * 1024, 0);
        write_glb(&root, rel, &bytes);
        let (_, fails) = run_hmr(&root, rel);
        assert!(fails.iter().any(|f| f.contains("> 35 МБ")), "{fails:?}");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hq_catalog_valid_147_structures_41_muscle_groups() {
        let root = temp_root("catalog-ok");
        write_catalog(&root, &make_catalog(147, 41));
        let ((len, muscles), fails) = run_catalog(&root);
        assert_eq!((len, muscles), (147, 41));
        assert!(fails.is_empty(), "unexpected fails: {fails:?}");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hq_catalog_duplicate_key_is_reported() {
        let root = temp_root("catalog-dup");
        let json = make_catalog(147, 41).replace("\"k146\"", "\"k0\"");
        write_catalog(&root, &json);
        let ((len, muscles), fails) = run_catalog(&root);
        assert_eq!((len, muscles), (147, 41));
        assert_eq!(fails.len(), 1, "{fails:?}");
        assert!(fails[0].contains("дублирующиеся key"), "{fails:?}");
        assert!(fails[0].contains("k0"), "{fails:?}");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hq_catalog_empty_key_is_reported() {
        let root = temp_root("catalog-empty-key");
        let json = make_catalog(147, 41).replace("\"k146\"", "\"\"");
        write_catalog(&root, &json);
        let ((len, muscles), fails) = run_catalog(&root);
        assert_eq!((len, muscles), (147, 41));
        assert_eq!(fails.len(), 1, "{fails:?}");
        assert!(fails[0].contains("пустых key"), "{fails:?}");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hq_catalog_too_short_and_too_few_muscles() {
        let root = temp_root("catalog-thresholds");
        let rel = "src/data/biomechanics/open-anatomy-catalog.json";

        write_catalog(&root, &make_catalog(146, 41));
        let ((len, muscles), fails) = run_catalog(&root);
        assert_eq!((len, muscles), (146, 41));
        assert_eq!(fails, vec![format!("{rel}: структур 146 < 147")]);

        write_catalog(&root, &make_catalog(147, 40));
        let ((len, muscles), fails) = run_catalog(&root);
        assert_eq!((len, muscles), (147, 40));
        assert_eq!(fails, vec![format!("{rel}: групп мышц 40 < 41")]);
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hq_catalog_not_array_and_invalid_json() {
        let root = temp_root("catalog-malformed");
        let rel = "src/data/biomechanics/open-anatomy-catalog.json";

        write_catalog(&root, "{}");
        let ((len, muscles), fails) = run_catalog(&root);
        assert_eq!((len, muscles), (0, 0));
        assert_eq!(fails, vec![format!("{rel}: ожидался JSON-массив")]);

        write_catalog(&root, "[not valid");
        let ((len, muscles), fails) = run_catalog(&root);
        assert_eq!((len, muscles), (0, 0));
        assert_eq!(fails.len(), 1, "{fails:?}");
        assert!(
            fails[0].starts_with(&format!("{rel} невалиден: ")),
            "{fails:?}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hq_catalog_missing_file_reports_miss() {
        let root = temp_root("catalog-missing");
        let ((len, muscles), fails) = run_catalog(&root);
        assert_eq!((len, muscles), (0, 0));
        assert_eq!(
            fails,
            vec!["MISS src/data/biomechanics/open-anatomy-catalog.json".to_string()]
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hq_attribution_missing_file_reports_miss() {
        let root = temp_root("attr-missing");
        let fails = run_attribution(&root);
        assert_eq!(
            fails,
            vec!["MISS public/models/OPEN_ANATOMY_ATTRIBUTION.md".to_string()]
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hq_attribution_requires_cc_by_and_sources() {
        let root = temp_root("attr-needles");
        let rel = "public/models/OPEN_ANATOMY_ATTRIBUTION.md";

        fs::write(root.join(rel), "BodyParts3D HuBMAP MakeHuman").unwrap();
        let fails = run_attribution(&root);
        assert_eq!(fails.len(), 1, "{fails:?}");
        assert!(fails[0].contains("нет «CC BY 4.0»"), "{fails:?}");

        fs::write(root.join(rel), "CC BY 4.0 — HuBMAP").unwrap();
        let fails = run_attribution(&root);
        assert_eq!(fails.len(), 2, "{fails:?}");
        assert!(
            fails.iter().any(|f| f.contains("нет «BodyParts3D»")),
            "{fails:?}"
        );
        assert!(
            fails.iter().any(|f| f.contains("нет «MakeHuman»")),
            "{fails:?}"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn hq_attribution_full_text_passes() {
        let root = temp_root("attr-ok");
        let rel = "public/models/OPEN_ANATOMY_ATTRIBUTION.md";
        fs::write(
            root.join(rel),
            "Open Anatomy 3D — CC BY 4.0\nSources: BodyParts3D (DBCLS), HuBMAP, MakeHuman.",
        )
        .unwrap();
        let fails = run_attribution(&root);
        assert!(fails.is_empty(), "unexpected fails: {fails:?}");
        let _ = fs::remove_dir_all(&root);
    }
}
