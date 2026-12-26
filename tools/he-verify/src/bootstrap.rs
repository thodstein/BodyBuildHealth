//! Native bootstrap for the copied shim in `node_modules/.bin/he-verify(.exe)`:
//! rebuilds the release binary when the crate sources changed and re-execs the
//! fresh `target/release/he-verify(.exe)`. The hot path (direct target binary)
//! skips this module — only the small copied launcher pays for the mtime check.

use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{self, Command};
use std::time::SystemTime;

fn exe_name(base: &str) -> String {
    format!("{base}{}", env::consts::EXE_SUFFIX)
}

fn find_crate_dir(exe: &Path) -> Option<PathBuf> {
    for anc in exe.ancestors() {
        let candidate = anc.join("tools").join("he-verify");
        if candidate.join("Cargo.toml").is_file() {
            return Some(candidate);
        }
        if anc.file_name().and_then(|n| n.to_str()) == Some("he-verify")
            && anc.join("Cargo.toml").is_file()
        {
            return Some(anc.to_path_buf());
        }
    }
    if let Ok(cwd) = env::current_dir() {
        for anc in cwd.ancestors() {
            let candidate = anc.join("tools").join("he-verify");
            if candidate.join("Cargo.toml").is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

fn newest_source_mtime(crate_dir: &Path) -> Option<SystemTime> {
    fn bump(p: &Path, newest: &mut Option<SystemTime>) {
        if let Ok(m) = fs::metadata(p).and_then(|md| md.modified()) {
            if newest.map(|n| m > n).unwrap_or(true) {
                *newest = Some(m);
            }
        }
    }
    fn walk(dir: &Path, newest: &mut Option<SystemTime>) {
        let Ok(rd) = fs::read_dir(dir) else {
            return;
        };
        for entry in rd.flatten() {
            let p = entry.path();
            if p.is_dir() {
                walk(&p, newest);
            } else if p.extension().map(|e| e == "rs").unwrap_or(false) {
                bump(&p, newest);
            }
        }
    }
    let mut newest = None;
    bump(&crate_dir.join("Cargo.toml"), &mut newest);
    bump(&crate_dir.join("Cargo.lock"), &mut newest);
    walk(&crate_dir.join("src"), &mut newest);
    newest
}

fn find_cargo() -> Option<PathBuf> {
    let cargo = exe_name("cargo");
    if let Some(c) = env::var_os("CARGO") {
        let p = PathBuf::from(c);
        if p.is_file() {
            return Some(p);
        }
    }
    if let Some(h) = env::var_os("CARGO_HOME") {
        let p = PathBuf::from(h).join("bin").join(&cargo);
        if p.is_file() {
            return Some(p);
        }
    }
    if let Some(home) = env::var_os("USERPROFILE").or_else(|| env::var_os("HOME")) {
        let p = PathBuf::from(home).join(".cargo").join("bin").join(&cargo);
        if p.is_file() {
            return Some(p);
        }
    }
    if let Some(path) = env::var_os("PATH") {
        for dir in env::split_paths(&path) {
            let p = dir.join(&cargo);
            if p.is_file() {
                return Some(p);
            }
        }
    }
    None
}

/// If this executable is the copied launcher (not `target/release/he-verify`),
/// ensure the release binary is fresh and exec it with the same arguments.
pub fn maybe_reexec() {
    let Ok(exe) = env::current_exe() else {
        return;
    };
    let exe = fs::canonicalize(&exe).unwrap_or(exe);
    let Some(crate_dir) = find_crate_dir(&exe) else {
        return;
    };
    let target_bin = crate_dir
        .join("target")
        .join("release")
        .join(exe_name("he-verify"));
    let target_canon = fs::canonicalize(&target_bin).unwrap_or_else(|_| target_bin.clone());
    if exe == target_canon {
        return; // hot path: run the guard directly
    }

    let fresh = match (
        fs::metadata(&target_bin).and_then(|m| m.modified()).ok(),
        newest_source_mtime(&crate_dir),
    ) {
        (Some(tm), Some(sm)) => tm >= sm,
        _ => false,
    };
    if !fresh {
        let Some(cargo) = find_cargo() else {
            eprintln!(
                "[he-verify] Rust/cargo не найден — пересоберите tools/he-verify вручную (cargo build --release --manifest-path tools/he-verify/Cargo.toml)."
            );
            process::exit(1);
        };
        let manifest = crate_dir.join("Cargo.toml");
        let status = Command::new(&cargo)
            .args(["build", "--release", "--quiet", "--manifest-path"])
            .arg(&manifest)
            .status();
        match status {
            Ok(s) if s.success() => {}
            Ok(s) => process::exit(s.code().unwrap_or(1)),
            Err(e) => {
                eprintln!("[he-verify] не удалось запустить cargo: {e}");
                process::exit(1);
            }
        }
    }

    match Command::new(&target_bin)
        .args(env::args_os().skip(1))
        .status()
    {
        Ok(s) => process::exit(s.code().unwrap_or(1)),
        Err(e) => {
            eprintln!(
                "[he-verify] не удалось запустить {}: {e}",
                target_bin.display()
            );
            process::exit(1);
        }
    }
}
