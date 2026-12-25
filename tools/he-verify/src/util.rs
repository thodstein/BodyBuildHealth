use regex::{Regex, RegexBuilder};
use std::fs;
use std::path::{Path, PathBuf};

/// Shared context for a guard run: repository root + collected failures.
pub struct Ctx {
    pub root: PathBuf,
    pub fails: Vec<String>,
}

impl Ctx {
    pub fn new(root: PathBuf) -> Self {
        Self {
            root,
            fails: Vec::new(),
        }
    }

    pub fn join(&self, rel: &str) -> PathBuf {
        self.root.join(rel)
    }

    pub fn exists(&self, rel: &str) -> bool {
        self.join(rel).exists()
    }

    /// Read a file as UTF-8 with replacement chars (matches Node's readFileSync('utf-8')).
    pub fn read(&self, rel: &str) -> Option<String> {
        fs::read(self.join(rel))
            .ok()
            .map(|b| String::from_utf8_lossy(&b).into_owned())
    }

    pub fn fail(&mut self, msg: impl Into<String>) {
        self.fails.push(msg.into());
    }

    /// Port of mustContain(file, needle, label) from check-apk-markers.mjs:
    /// Prettier may normalize double quotes in JSX/CSS selectors to single quotes.
    pub fn must_contain(&mut self, file: &str, needle: &str, label: &str) {
        let Some(text) = self.read(file) else {
            self.fail(format!("MISS file {file} ({label})"));
            return;
        };
        if text.contains(needle) {
            return;
        }
        let alt = if needle.contains('"') {
            needle.replace('"', "'")
        } else {
            needle.replace('\'', "\"")
        };
        if text.contains(&alt) {
            return;
        }
        self.fail(format!("MISS {label} in {file}"));
    }

    pub fn must_exist(&mut self, file: &str, label: &str) {
        if !self.exists(file) {
            self.fail(format!("MISS file {file} ({label})"));
        }
    }

    pub fn must_not_contain(&mut self, file: &str, needle: &str, label: &str) {
        let Some(text) = self.read(file) else {
            self.fail(format!("MISS file {file} ({label})"));
            return;
        };
        if text.contains(needle) {
            self.fail(format!("UNEXPECTED {label} in {file}"));
        }
    }
}

/// Compile a regular expression used by the JS guards (patterns are anchored
/// to ASCII identifiers in practice; Unicode mode keeps char-wise quantifiers).
pub fn js_re(pattern: &str) -> Regex {
    RegexBuilder::new(pattern)
        .build()
        .unwrap_or_else(|e| panic!("invalid regex {pattern:?}: {e}"))
}

/// Byte index -> char index map for a string.
pub fn byte_to_char_map(s: &str) -> Vec<usize> {
    let mut map = vec![0usize; s.len() + 1];
    let mut char_idx = 0usize;
    for (bi, ch) in s.char_indices() {
        map[bi] = char_idx;
        let len = ch.len_utf8();
        for k in 1..len {
            map[bi + k] = char_idx;
        }
        char_idx += 1;
    }
    map[s.len()] = char_idx;
    map
}

/// JS String.prototype.slice(0, n) semantics for BMP text (chars).
pub fn take_chars(s: &str, n: usize) -> String {
    s.chars().take(n).collect()
}

pub fn relative_display(root: &Path, path: &Path) -> String {
    match path.strip_prefix(root) {
        Ok(rel) => rel.to_string_lossy().into_owned(),
        Err(_) => path.to_string_lossy().into_owned(),
    }
}

/// Recursively collect files under `dir`, skipping directories in `skip`.
pub fn walk_files(dir: &Path, skip: &[&str], out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_dir() {
            let name = entry.file_name();
            let name = name.to_string_lossy();
            if skip.iter().any(|s| *s == name) {
                continue;
            }
            walk_files(&p, skip, out);
        } else if ft.is_file() {
            out.push(p);
        }
    }
}

pub fn split_lines_js(s: &str) -> Vec<&str> {
    // Matches JS `s.split(/\r?\n/)`.
    let mut out = Vec::new();
    let bytes = s.as_bytes();
    let mut start = 0usize;
    let mut i = 0usize;
    while i < bytes.len() {
        if bytes[i] == b'\r' && i + 1 < bytes.len() && bytes[i + 1] == b'\n' {
            out.push(&s[start..i]);
            i += 2;
            start = i;
        } else if bytes[i] == b'\n' {
            out.push(&s[start..i]);
            i += 1;
            start = i;
        } else {
            i += 1;
        }
    }
    out.push(&s[start..]);
    out
}
