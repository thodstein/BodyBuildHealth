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
        if buf.len() < 20
            || &buf[0..4] != b"glTF"
            || u32::from_le_bytes([buf[4], buf[5], buf[6], buf[7]]) != 2
            || u32::from_le_bytes([buf[16], buf[17], buf[18], buf[19]]) != 0x4E4F534A
        {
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
        let p = root.join(rel);
        let buf = match fs::read(&p) {
            Ok(b) => b,
            Err(_) => {
                ctx.fail(format!("MISS {rel}"));
                continue;
            }
        };
        if buf.len() < 20
            || &buf[0..4] != b"glTF"
            || u32::from_le_bytes([buf[4], buf[5], buf[6], buf[7]]) != 2
            || u32::from_le_bytes([buf[16], buf[17], buf[18], buf[19]]) != 0x4E4F534A
        {
            ctx.fail(format!("{rel}: невалидный glTF 2.0 заголовок/JSON-чанк"));
            continue;
        }
        let size_mb = buf.len() as f64 / 1_048_576.0;
        if size_mb > 35.0 {
            ctx.fail(format!("{rel}: {size_mb:.1} МБ > 35 МБ"));
        }
        let chunk_len = u32::from_le_bytes([buf[12], buf[13], buf[14], buf[15]]) as usize;
        let chunk_end = (20 + chunk_len).min(buf.len());
        let chunk_text = String::from_utf8_lossy(&buf[20..chunk_end]).into_owned();
        let j: Value = match serde_json::from_str(&chunk_text) {
            Ok(v) => v,
            Err(e) => {
                ctx.fail(format!("{rel}: JSON-чанк невалиден: {e}"));
                continue;
            }
        };
        let meshes = json_len(j.get("meshes"));
        oa_meshes[idx] = meshes;
        if meshes < 120 {
            ctx.fail(format!("{rel}: мешей {meshes} < 120"));
        }
        let ext_used: Vec<String> = j
            .get("extensionsUsed")
            .and_then(|v| v.as_array())
            .map(|a| a.iter().map(json_str).collect())
            .unwrap_or_default();
        for need in ["EXT_meshopt_compression", "KHR_mesh_quantization"] {
            if !ext_used.iter().any(|e| e == need) {
                ctx.fail(format!(
                    "{rel}: extensionsUsed не содержит {need} (есть: {})",
                    ext_used.join(", ")
                ));
            }
        }
    }

    let mut oa_catalog_len = 0usize;
    let mut oa_muscle_count = 0usize;
    let catalog_rel = "src/data/biomechanics/open-anatomy-catalog.json";
    if !root.join(catalog_rel).exists() {
        ctx.fail(format!("MISS {catalog_rel}"));
    } else {
        match fs::read_to_string(root.join(catalog_rel))
            .map_err(|e| e.to_string())
            .and_then(|t| serde_json::from_str::<Value>(&t).map_err(|e| e.to_string()))
        {
            Ok(v) => match v.as_array() {
                Some(arr) => {
                    oa_catalog_len = arr.len();
                    if oa_catalog_len < 147 {
                        ctx.fail(format!("{catalog_rel}: структур {oa_catalog_len} < 147"));
                    }
                    oa_muscle_count = arr
                        .iter()
                        .filter(|e| e.get("system").and_then(|s| s.as_str()) == Some("muscles"))
                        .count();
                    if oa_muscle_count < 41 {
                        ctx.fail(format!("{catalog_rel}: групп мышц {oa_muscle_count} < 41"));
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
                        ctx.fail(format!("{catalog_rel}: пустых key — {empty_keys}"));
                    }
                    if !dup_keys.is_empty() {
                        let first5: Vec<&str> =
                            dup_keys.iter().take(5).map(|s| s.as_str()).collect();
                        ctx.fail(format!(
                            "{catalog_rel}: дублирующиеся key: {}",
                            first5.join(", ")
                        ));
                    }
                }
                None => ctx.fail(format!("{catalog_rel}: ожидался JSON-массив")),
            },
            Err(e) => ctx.fail(format!("{catalog_rel} невалиден: {e}")),
        }
    }

    let attr_rel = "public/models/OPEN_ANATOMY_ATTRIBUTION.md";
    if !root.join(attr_rel).exists() {
        ctx.fail(format!("MISS {attr_rel}"));
    } else {
        match fs::read_to_string(root.join(attr_rel)) {
            Ok(text) => {
                for needle in ["CC BY 4.0", "BodyParts3D", "MakeHuman"] {
                    if !text.contains(needle) {
                        ctx.fail(format!("{attr_rel}: нет «{needle}»"));
                    }
                }
            }
            Err(e) => ctx.fail(format!("{attr_rel}: не читается: {e}")),
        }
    }

    if !ctx.fails.is_empty() {
        eprintln!("[verify-biomechanics-guards] FAIL:");
        for f in &ctx.fails {
            eprintln!(" - {f}");
        }
        return 1;
    }
    println!(
        "[verify-biomechanics-guards] OK: 0 Python files · {} prod-файлов без заглушек/Math.random · каталог {} упражнений · манифест {} костей / {} пучков · anatomy_athlete.glb {} muscle_* sub-mesh / {} суставов скина / {} PBR-материалов (normalTexture у всех, текстур: {}) · equip_barbell OK · open-anatomy.glb {}/{} мешей / {} структур / {} группа мышц (CC BY 4.0) OK",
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
        oa_muscle_count
    );
    0
}
