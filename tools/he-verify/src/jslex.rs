//! Port of the tap-target scanner from the nutrition-pr check-apk-markers.mjs:
//! JSX comment ranges `{/* ... */}` + `//` line check, no string-stripping lexer.

use crate::util::{byte_to_char_map, js_re};
use regex::Regex;
use std::sync::OnceLock;

fn sre(cell: &'static OnceLock<Regex>, pat: &'static str) -> &'static Regex {
    cell.get_or_init(|| js_re(pat))
}

static RE_TAG: OnceLock<Regex> = OnceLock::new();
static RE_SKIP: OnceLock<Regex> = OnceLock::new();
static RE_PX_MIN_H: OnceLock<Regex> = OnceLock::new();
static RE_PX_H: OnceLock<Regex> = OnceLock::new();
static RE_PX_W: OnceLock<Regex> = OnceLock::new();

fn px(tag: &str, re: &Regex) -> i64 {
    re.captures(tag)
        .and_then(|c| c.get(1))
        .and_then(|m| m.as_str().parse::<i64>().ok())
        .unwrap_or(0)
}

fn find_seq(chars: &[char], pat: &[char], from: usize) -> Option<usize> {
    if pat.is_empty() || chars.len() < pat.len() {
        return None;
    }
    let last = chars.len() - pat.len();
    let mut i = from;
    while i <= last {
        if chars[i..i + pat.len()] == *pat {
            return Some(i);
        }
        i += 1;
    }
    None
}

fn jsx_comment_ranges(chars: &[char]) -> Vec<(usize, usize)> {
    let mut ranges = Vec::new();
    let n = chars.len();
    let open = ['{', '/', '*'];
    let close_seq = ['*', '/', '}'];
    let mut from = find_seq(chars, &open, 0);
    while let Some(f) = from {
        let close = find_seq(chars, &close_seq, f + 3);
        let to = match close {
            Some(c) => c + 3,
            None => n,
        };
        ranges.push((f, to));
        from = find_seq(chars, &open, to);
    }
    ranges
}

/// Port of tapTargetViolations(text) from nutrition-pr check-apk-markers.mjs.
pub fn tap_target_violations(text: &str) -> Vec<String> {
    let mut violations = Vec::new();
    let chars: Vec<char> = text.chars().collect();
    let n = chars.len();
    let comments = jsx_comment_ranges(&chars);
    let b2c = byte_to_char_map(text);
    let re_tag = sre(&RE_TAG, r"<(button|input)\b");
    let re_skip = sre(&RE_SKIP, r#"type=["'](checkbox|radio)["']"#);
    let re_min_h = sre(&RE_PX_MIN_H, r#"minHeight:\s*['"]?(\d+)(?:px)?['"]?"#);
    let re_h = sre(&RE_PX_H, r#"height:\s*['"]?(\d+)(?:px)?['"]?"#);
    let re_w = sre(&RE_PX_W, r#"width:\s*['"]?(\d+)(?:px)?['"]?"#);

    for m in re_tag.find_iter(text) {
        let idx = b2c[m.start()];
        let line_start = chars[..idx]
            .iter()
            .rposition(|c| *c == '\n')
            .map(|p| p + 1)
            .unwrap_or(0);
        let mut in_comment = comments.iter().any(|(from, to)| idx >= *from && idx < *to);
        if !in_comment {
            let prefix: String = chars[line_start..idx].iter().collect();
            if prefix.trim_start().starts_with("//") {
                in_comment = true;
            }
        }
        if in_comment {
            continue;
        }
        let mut curly = 0i32;
        let mut quote: Option<char> = None;
        let mut end: Option<usize> = None;
        let mut i = idx + m.as_str().chars().count();
        while i < n {
            let ch = chars[i];
            if let Some(q) = quote {
                if ch == q && (i == 0 || chars[i - 1] != '\\') {
                    quote = None;
                }
                i += 1;
                continue;
            }
            if ch == '"' || ch == '\'' || ch == '`' {
                quote = Some(ch);
            } else if ch == '{' {
                curly += 1;
            } else if ch == '}' {
                curly -= 1;
            } else if ch == '>' && curly == 0 {
                end = Some(i);
                break;
            }
            i += 1;
        }
        let at = chars[..idx].iter().filter(|c| **c == '\n').count() + 1;
        let Some(end) = end else {
            violations.push(format!("{at}: тег не разобран"));
            continue;
        };
        let tag: String = chars[idx..end].iter().collect();
        if re_skip.is_match(&tag) {
            continue;
        }
        let min_h = px(&tag, re_min_h);
        let h = px(&tag, re_h);
        let w = px(&tag, re_w);
        if min_h != 0 && min_h < 44 {
            violations.push(format!("{at}: minHeight {min_h}px"));
        } else if h != 0 && h < 44 {
            violations.push(format!("{at}: height {h}px"));
        } else if h == 0 && w != 0 && w < 44 {
            violations.push(format!("{at}: width {w}px"));
        }
    }
    violations
}
