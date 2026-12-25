//! Faithful port of the JS/TSX lexer helpers from scripts/check-apk-markers.mjs:
//! `stripCommentsAndMarkStrings`, `tapTargetViolations`, `profileHostileViolations`.

use crate::util::{byte_to_char_map, js_re, take_chars};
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
static RE_PX_MIN_W: OnceLock<Regex> = OnceLock::new();
static RE_SHOW_TOAST: OnceLock<Regex> = OnceLock::new();
static RE_CONFIRM: OnceLock<Regex> = OnceLock::new();
static RE_ALERT: OnceLock<Regex> = OnceLock::new();
static RE_SELECT: OnceLock<Regex> = OnceLock::new();
static RE_CHECKBOX: OnceLock<Regex> = OnceLock::new();
static RE_DATALIST: OnceLock<Regex> = OnceLock::new();
static RE_APP_CONFIRM: OnceLock<Regex> = OnceLock::new();
static RE_CONFIRM_ARG_OBJ: OnceLock<Regex> = OnceLock::new();
static RE_CSS_COMMENT: OnceLock<Regex> = OnceLock::new();
static RE_CSS_RULE: OnceLock<Regex> = OnceLock::new();
static RE_CSS_PROFILE_SEL: OnceLock<Regex> = OnceLock::new();
static RE_CSS_DECL: OnceLock<Regex> = OnceLock::new();
static RE_CSS_PX: OnceLock<Regex> = OnceLock::new();
static RE_CSS_WS: OnceLock<Regex> = OnceLock::new();

pub struct Lexed {
    pub code: String,
    pub in_string: Vec<u8>,
}

struct Scanner {
    chars: Vec<char>,
    in_string: Vec<u8>,
}

impl Scanner {
    fn blank(&mut self, from: usize, to: usize) {
        let n = self.chars.len();
        let end = to.min(n);
        for k in from..end {
            let c = self.chars[k];
            if c != '\n' && c != '\r' {
                self.chars[k] = ' ';
            }
        }
    }

    fn mark(&mut self, from: usize, to: usize) {
        let n = self.chars.len();
        let end = to.min(n);
        for k in from..end {
            self.in_string[k] = 1;
        }
    }

    fn scan_template(&mut self, mut i: usize) -> usize {
        let n = self.chars.len();
        let mut seg_start = i;
        i += 1; // `
        while i < n {
            let c = self.chars[i];
            if c == '\\' {
                i += 2;
                continue;
            }
            if c == '`' {
                i += 1;
                self.mark(seg_start, i);
                return i;
            }
            if c == '$' && i + 1 < n && self.chars[i + 1] == '{' {
                self.mark(seg_start, i + 2);
                i = self.scan_code(i + 2, true);
                seg_start = i;
                continue;
            }
            i += 1;
        }
        self.mark(seg_start, n);
        n
    }

    /// Can a regex literal start at `pos` (rather than being a division)?
    fn regex_allowed(&self, pos: usize) -> bool {
        if pos == 0 {
            return true;
        }
        let mut j = pos as isize - 1;
        while j >= 0 && self.chars[j as usize].is_whitespace() {
            j -= 1;
        }
        if j < 0 {
            return true;
        }
        let prev = self.chars[j as usize];
        if "(=:,![&|?{};+-*%^~".contains(prev) {
            return true;
        }
        let is_word_start = |c: char| c.is_ascii_alphabetic() || c == '_' || c == '$';
        if is_word_start(prev) {
            let mut k = j;
            while k >= 0 {
                let c = self.chars[k as usize];
                if c.is_ascii_alphanumeric() || c == '_' || c == '$' {
                    k -= 1;
                } else {
                    break;
                }
            }
            let word: String = self.chars[(k + 1) as usize..=j as usize].iter().collect();
            return matches!(
                word.as_str(),
                "return"
                    | "typeof"
                    | "case"
                    | "in"
                    | "of"
                    | "new"
                    | "delete"
                    | "void"
                    | "instanceof"
                    | "yield"
                    | "await"
                    | "else"
                    | "do"
                    | "throw"
            );
        }
        false
    }

    fn scan_code(&mut self, mut i: usize, template_expr: bool) -> usize {
        let n = self.chars.len();
        let mut depth = 0usize;
        while i < n {
            let ch = self.chars[i];
            let next = if i + 1 < n {
                Some(self.chars[i + 1])
            } else {
                None
            };
            if ch == '/' && next == Some('/') {
                let start = i;
                i += 2;
                while i < n && self.chars[i] != '\n' {
                    i += 1;
                }
                self.blank(start, i);
                continue;
            }
            if ch == '/' && next == Some('*') {
                let start = i;
                i += 2;
                while i < n && !(self.chars[i] == '*' && i + 1 < n && self.chars[i + 1] == '/') {
                    i += 1;
                }
                i = n.min(i + 2);
                self.blank(start, i);
                continue;
            }
            if ch == '/' && self.regex_allowed(i) {
                let mut j = i + 1;
                let mut closed = false;
                let mut in_class = false;
                while j < n {
                    let c = self.chars[j];
                    if c == '\\' {
                        j += 2;
                        continue;
                    }
                    if c == '\n' || c == '\r' {
                        break;
                    }
                    if in_class {
                        if c == ']' {
                            in_class = false;
                        }
                        j += 1;
                        continue;
                    }
                    if c == '[' {
                        in_class = true;
                        j += 1;
                        continue;
                    }
                    if c == '/' {
                        closed = true;
                        j += 1;
                        break;
                    }
                    j += 1;
                }
                if closed {
                    while j < n && self.chars[j].is_ascii_alphabetic() {
                        j += 1;
                    }
                    self.mark(i, j);
                    i = j;
                    continue;
                }
            }
            if ch == '"' || ch == '\'' {
                let start = i;
                i += 1;
                while i < n {
                    let c = self.chars[i];
                    if c == '\\' {
                        i += 2;
                        continue;
                    }
                    if c == ch {
                        i += 1;
                        break;
                    }
                    if c == '\n' {
                        break;
                    }
                    i += 1;
                }
                self.mark(start, i);
                continue;
            }
            if ch == '`' {
                i = self.scan_template(i);
                continue;
            }
            if template_expr {
                if ch == '{' {
                    depth += 1;
                } else if ch == '}' {
                    if depth == 0 {
                        return i + 1;
                    }
                    depth -= 1;
                }
            }
            i += 1;
        }
        i
    }
}

pub fn strip_comments_and_mark_strings(text: &str) -> Lexed {
    let mut sc = Scanner {
        chars: text.chars().collect(),
        in_string: vec![0u8; text.chars().count()],
    };
    let start = 0usize;
    sc.scan_code(start, false);
    Lexed {
        code: sc.chars.iter().collect(),
        in_string: sc.in_string,
    }
}

fn px(tag: &str, re: &Regex) -> i64 {
    re.captures(tag)
        .and_then(|c| c.get(1))
        .and_then(|m| m.as_str().parse::<i64>().ok())
        .unwrap_or(0)
}

/// Port of tapTargetViolations(text): scans opening <button>/<input> tags for
/// tap targets smaller than 44px.
pub fn tap_target_violations(text: &str) -> Vec<String> {
    let mut violations = Vec::new();
    let lex = strip_comments_and_mark_strings(text);
    let code = &lex.code;
    let code_chars: Vec<char> = code.chars().collect();
    let b2c = byte_to_char_map(code);
    let re_tag = sre(&RE_TAG, r"<(button|input)\b");
    let re_skip = sre(
        &RE_SKIP,
        r#"type\s*=\s*(?:["']\s*(checkbox|radio)\s*["']|\{\s*["'](checkbox|radio)["']\s*\})"#,
    );
    let re_min_h = sre(&RE_PX_MIN_H, r#"minHeight:\s*['"]?(\d+)(?:px)?['"]?"#);
    let re_h = sre(&RE_PX_H, r#"height:\s*['"]?(\d+)(?:px)?['"]?"#);
    let re_w = sre(&RE_PX_W, r#"width:\s*['"]?(\d+)(?:px)?['"]?"#);
    let re_min_w = sre(&RE_PX_MIN_W, r#"minWidth:\s*['"]?(\d+)(?:px)?['"]?"#);
    for m in re_tag.find_iter(code) {
        let start = b2c[m.start()];
        if lex.in_string.get(start).copied().unwrap_or(0) != 0 {
            continue;
        }
        let mut curly = 0i32;
        let mut quote: Option<char> = None;
        let mut end: Option<usize> = None;
        let mut i = start + m.as_str().chars().count();
        while i < code_chars.len() {
            let ch = code_chars[i];
            if let Some(q) = quote {
                if ch == q && (i == 0 || code_chars[i - 1] != '\\') {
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
        let at = code_chars[..start].iter().filter(|c| **c == '\n').count() + 1;
        let Some(end) = end else {
            violations.push(format!("{at}: тег не разобран"));
            continue;
        };
        let tag: String = code_chars[start..end].iter().collect();
        if re_skip.is_match(&tag) {
            continue;
        }
        let min_h = px(&tag, re_min_h);
        let h = px(&tag, re_h);
        let w = px(&tag, re_w);
        let min_w = px(&tag, re_min_w);
        if min_h != 0 && min_h < 44 {
            violations.push(format!("{at}: minHeight {min_h}px"));
        } else if h != 0 && h < 44 {
            violations.push(format!("{at}: height {h}px"));
        } else if min_w != 0 && min_w < 44 {
            violations.push(format!("{at}: minWidth {min_w}px"));
        } else if h == 0 && w != 0 && w < 44 {
            violations.push(format!("{at}: width {w}px"));
        }
    }
    violations
}

pub struct Violation {
    pub label: String,
    pub line: usize,
    pub snippet: String,
}

const LABEL_SHOW_TOAST: &str = "window.showToast/globalThis.showToast (используйте toastStore)";
const LABEL_CONFIRM: &str = "нативный confirm(...) (используйте useConfirmDialog/app-диалог)";
const LABEL_ALERT: &str = "нативный alert(...)";
const LABEL_SELECT: &str = "нативный <select>";
const LABEL_CHECKBOX: &str = "нативный checkbox";
const LABEL_DATALIST: &str = "нативный <datalist>";

/// Port of profileHostileViolations(text) from check-apk-markers.mjs §7g.
pub fn profile_hostile_violations(text: &str) -> Vec<Violation> {
    let lex = strip_comments_and_mark_strings(text);
    let code = &lex.code;
    let code_chars: Vec<char> = code.chars().collect();
    let b2c = byte_to_char_map(code);
    let lines = crate::util::split_lines_js(text);
    let mut out = Vec::new();

    let re_show_toast = sre(
        &RE_SHOW_TOAST,
        r"(?:window|globalThis)\s*(?:\?\.|\.)\s*showToast\b",
    );
    let re_confirm = sre(&RE_CONFIRM, r"\bconfirm\s*\(");
    let re_alert = sre(&RE_ALERT, r"\balert\s*\(");
    let re_select = sre(&RE_SELECT, r"<select\b");
    let re_checkbox = sre(&RE_CHECKBOX, r#"type\s*=\s*\{?\s*["'`]?\s*checkbox\b"#);
    let re_datalist = sre(&RE_DATALIST, r"<datalist\b");
    let re_app_confirm = sre(&RE_APP_CONFIRM, r"\b(?:const|let|var|type)\s+$");
    let re_confirm_arg_obj = sre(&RE_CONFIRM_ARG_OBJ, r"^\s*\{");

    let push_hit = |label: &str, start_char: usize, out: &mut Vec<Violation>| {
        let line = code_chars[..start_char]
            .iter()
            .filter(|c| **c == '\n')
            .count()
            + 1;
        let snippet = lines
            .get(line.saturating_sub(1))
            .map(|l| take_chars(l.trim(), 70))
            .unwrap_or_default();
        out.push(Violation {
            label: label.to_string(),
            line,
            snippet,
        });
    };

    // 1. showToast
    for m in re_show_toast.find_iter(code) {
        let start = b2c[m.start()];
        if lex.in_string[start] != 0 {
            continue;
        }
        push_hit(LABEL_SHOW_TOAST, start, &mut out);
        break;
    }
    // 2. confirm(...) — but allow app-style confirm({ ... })
    for m in re_confirm.find_iter(code) {
        let start = b2c[m.start()];
        if lex.in_string[start] != 0 {
            continue;
        }
        let tail: String = code_chars[start + m.as_str().chars().count()..]
            .iter()
            .collect();
        if re_confirm_arg_obj.is_match(&tail) {
            continue;
        }
        push_hit(LABEL_CONFIRM, start, &mut out);
        break;
    }
    // 3. alert(
    for m in re_alert.find_iter(code) {
        let start = b2c[m.start()];
        if lex.in_string[start] != 0 {
            continue;
        }
        push_hit(LABEL_ALERT, start, &mut out);
        break;
    }
    // 4. <select
    for m in re_select.find_iter(code) {
        let start = b2c[m.start()];
        if lex.in_string[start] != 0 {
            continue;
        }
        push_hit(LABEL_SELECT, start, &mut out);
        break;
    }
    // 5. checkbox (negative lookbehind for [\w$.-])
    for m in re_checkbox.find_iter(code) {
        let start = b2c[m.start()];
        if lex.in_string[start] != 0 {
            continue;
        }
        if start > 0 {
            let prev = code_chars[start - 1];
            if prev.is_alphanumeric() || prev == '_' || prev == '$' || prev == '.' || prev == '-' {
                continue;
            }
        }
        let before: String = code_chars[start.saturating_sub(20)..start].iter().collect();
        if re_app_confirm.is_match(&before) {
            continue;
        }
        push_hit(LABEL_CHECKBOX, start, &mut out);
        break;
    }
    // 6. <datalist
    for m in re_datalist.find_iter(code) {
        let start = b2c[m.start()];
        if lex.in_string[start] != 0 {
            continue;
        }
        push_hit(LABEL_DATALIST, start, &mut out);
        break;
    }

    out
}

/// CSS tap-target gate for profile selectors: .profile-*/.pf-* min-height/min-width < 44px.
pub fn profile_css_min_size_violations(css_text: &str) -> Vec<String> {
    let mut out = Vec::new();
    // Replace block comments with spaces, preserving newlines.
    let re_comment = sre(&RE_CSS_COMMENT, r"/\*[\s\S]*?\*/");
    let mut clean = String::with_capacity(css_text.len());
    let mut last = 0usize;
    for m in re_comment.find_iter(css_text) {
        clean.push_str(&css_text[last..m.start()]);
        for ch in m.as_str().chars() {
            if ch == '\n' {
                clean.push('\n');
            } else {
                clean.push(' ');
            }
        }
        last = m.end();
    }
    clean.push_str(&css_text[last..]);

    let re_rule = sre(&RE_CSS_RULE, r"([^{}]+)\{([^{}]*)\}");
    let re_profile_sel = sre(&RE_CSS_PROFILE_SEL, r"\.(profile|pf)-[\w-]+");
    let re_decl = sre(
        &RE_CSS_DECL,
        r"(?:^|[;\s])(min-height|min-width)\s*:\s*([^;!]+)",
    );
    let re_px = sre(&RE_CSS_PX, r"^\d+(\.\d+)?px$");
    let re_ws = sre(&RE_CSS_WS, r"\s+");

    for m in re_rule.captures_iter(&clean) {
        let whole = m.get(0).unwrap();
        let sel_raw = m.get(1).unwrap().as_str();
        let sel = re_ws.replace_all(sel_raw.trim(), " ").into_owned();
        if !re_profile_sel.is_match(&sel) {
            continue;
        }
        let at = clean[..whole.start()].matches('\n').count() + 1;
        let body = m.get(2).unwrap().as_str();
        for d in re_decl.captures_iter(body) {
            let prop = d.get(1).unwrap().as_str();
            let val = d.get(2).unwrap().as_str().trim();
            if !re_px.is_match(val) {
                continue;
            }
            let num: f64 = val.trim_end_matches("px").parse().unwrap_or(0.0);
            if num < 44.0 {
                out.push(format!("L{at} [{sel}] {prop}: {val}"));
            }
        }
    }
    out
}
