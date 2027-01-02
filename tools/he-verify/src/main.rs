mod apk_markers;
mod apk_workflow;
mod biomechanics;
mod bootstrap;
mod desktop_ci;
mod exercise_catalog;
mod jslex;
mod srcbb;
mod util;

use std::path::PathBuf;

fn usage() -> ! {
    eprintln!(
        "usage: he-verify <apk-design|biomechanics|apk-ci|windows-ci|ios-ci|exercise-catalog-v2|srcbb> [--root <dir>]"
    );
    eprintln!("       he-verify exercise-catalog-v2 [catalog.json]");
    std::process::exit(2);
}

fn main() {
    bootstrap::maybe_reexec();
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mut cmd: Option<String> = None;
    let mut root: Option<String> = None;
    let mut extra: Option<String> = None;
    let mut i = 0;
    while i < args.len() {
        let a = args[i].as_str();
        if a == "--root" {
            i += 1;
            if i >= args.len() {
                usage();
            }
            root = Some(args[i].clone());
        } else if let Some(rest) = a.strip_prefix("--root=") {
            root = Some(rest.to_string());
        } else if a == "-h" || a == "--help" {
            usage();
        } else if cmd.is_none() {
            cmd = Some(a.to_string());
        } else if extra.is_none() {
            extra = Some(a.to_string());
        } else {
            usage();
        }
        i += 1;
    }
    let base = match root {
        Some(r) => PathBuf::from(r),
        None => std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")),
    };
    let base = base.canonicalize().unwrap_or(base);
    let Some(cmd) = cmd else { usage() };
    if extra.is_some() && cmd != "exercise-catalog-v2" {
        usage();
    }
    let code = match cmd.as_str() {
        "apk-design" => apk_markers::run(&base),
        "biomechanics" => biomechanics::run(&base),
        "apk-ci" => apk_workflow::run(&base),
        "windows-ci" => desktop_ci::run_windows(&base),
        "ios-ci" => desktop_ci::run_ios(&base),
        "exercise-catalog-v2" => exercise_catalog::run(&base, extra.as_deref()),
        "srcbb" => srcbb::run(&base),
        _ => usage(),
    };
    std::process::exit(code);
}
