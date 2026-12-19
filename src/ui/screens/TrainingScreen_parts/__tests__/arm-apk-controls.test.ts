/**
 * ARM APK-controls guard (паритет с bb-auto-apk-controls.test.ts).
 *
 * Держит контракт ARM-UI под APK: никаких голых `<select>` и нативных
 * checkbox (только kit-контролы AdSheetSelect/AdSwitch/AdChip/AdBtn),
 * никаких `window.confirm`, тач-цели kit-контролов ≥44px. Экспортные
 * действия идут только через `core/apk-share` (`printHtmlApk`, `saveTextFileApk`,
 * `saveBlobApk`, `copyOrShareText`) — `a.download`/`window.open`/`navigator.clipboard`
 * в ARM UI запрещены: в Capacitor WebView они молча теряют файл/попап.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const DIR = resolve(__dirname, '..');

const BASE_FILES = [
  'ArmAutoConstructor.tsx',
  'ArmDiagnosticsHub.tsx',
  'ArmliftingDiagnosticsHub.tsx',
  'ArmHeatmap.tsx',
  'ArmGripCard.tsx',
  'ArmTechniqueCard.tsx',
  'ArmProgramLibraryPicker.tsx',
  'ArmProgramLibraryScreen.tsx',
  'arm-design-system.tsx',
  'arm-annotations-panel.tsx',
  'arm-rulebook-panel.tsx',
  'arm-video-tracker.tsx',
];
const HUB_FILES = readdirSync(DIR)
  .filter((f) => /^arm-hub-.*\.tsx$/.test(f))
  .sort();
const ARM_UI_FILES = [...BASE_FILES, ...HUB_FILES];

const stripComments = (text: string): string =>
  text
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\/\/.*$/, ''))
    .join('\n');

const SOURCES = ARM_UI_FILES.map((file) => ({
  file,
  code: stripComments(readFileSync(resolve(DIR, file), 'utf8')),
}));
const ALL = SOURCES.map((s) => s.code).join('\n');
const KIT = SOURCES.find((s) => s.file === 'arm-design-system.tsx')!.code;
const DESIGN_CSS = readFileSync(resolve(DIR, 'arm-design.css'), 'utf8');
const NATIVE_CSS = readFileSync(resolve(DIR, '../../../styles-native-arm.css'), 'utf8');

/** Цветовые hex-литералы TSX: 3/4/6/8 hex-цифр (5-значный патент #43082 — не цвет). */
const HEX_COLOR_RE = /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;
/** Allowlist: единственные легальные hex-литералы в ARM TSX — заливка canvas
 *  (canvas fillStyle не принимает var()), ровно 2 места в arm-video-tracker.tsx. */
const CANVAS_BLACK_ALLOW = /^\s*ctx\.fillStyle = '#000';\s*$/;

function rawHexColors(file: string, code: string): string[] {
  const hits: string[] = [];
  code.split('\n').forEach((line, i) => {
    for (const c of line.match(HEX_COLOR_RE) || []) {
      if (file === 'arm-video-tracker.tsx' && CANVAS_BLACK_ALLOW.test(line)) continue;
      hits.push(`${file}:${i + 1}: ${c} — ${line.trim().slice(0, 120)}`);
    }
  });
  return hits;
}

type OpeningTag = { file: string; kind: 'button' | 'input'; tag: string };

/** Разбор открывающих тегов <button>/<input> с учётом фигурных скобок и кавычек. */
function jsxTags(file: string, text: string): OpeningTag[] {
  const out: OpeningTag[] = [];
  for (const m of text.matchAll(/<(button|input)\b/g)) {
    let curly = 0;
    let quote: string | null = null;
    let end = -1;
    for (let i = m.index + m[0].length; i < text.length; i++) {
      const ch = text[i];
      if (quote) {
        if (ch === quote && text[i - 1] !== '\\') quote = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') quote = ch;
      else if (ch === '{') curly++;
      else if (ch === '}') curly--;
      else if (ch === '>' && curly === 0) {
        end = i;
        break;
      }
    }
    if (end < 0) continue;
    out.push({ file, kind: m[1] as 'button' | 'input', tag: text.slice(m.index, end + 1) });
  }
  return out;
}

const ALL_TAGS = SOURCES.flatMap((s) => jsxTags(s.file, s.code));

const NATIVE_CHECKBOX_ATTR = /\btype\s*=\s*(?:"checkbox"|'checkbox'|\{\s*(?:"checkbox"|'checkbox')\s*\})/;
const isNativeCheckbox = (t: OpeningTag): boolean => t.kind === 'input' && NATIVE_CHECKBOX_ATTR.test(t.tag);

const nativeCheckboxCount = (file: string): number =>
  ALL_TAGS.filter((t) => t.file === file && isNativeCheckbox(t)).length;

const pxInTag = (tag: string, prop: 'minHeight' | 'height' | 'width'): number | null => {
  const m = new RegExp(`(?:^|[,\\s{])${prop}\\s*:\\s*['"]?(\\d+)`).exec(tag);
  return m ? Number(m[1]) : null;
};

/** min-height первого блока после needle в CSS. */
function cssMinHeight(css: string, needle: string): number | null {
  const at = css.indexOf(needle);
  if (at < 0) return null;
  const open = css.indexOf('{', at);
  const close = css.indexOf('}', open);
  if (open < 0 || close < 0) return null;
  const m = /min-height:\s*(\d+)px/.exec(css.slice(open + 1, close));
  return m ? Number(m[1]) : null;
}

describe('APK-контролы ARM (source-guard)', () => {
  it('нет голых <select> и нативных checkbox', () => {
    for (const { file, code } of SOURCES) {
      expect(code, `${file}: голый <select>`).not.toMatch(/<select\b/);
    }
    for (const file of ARM_UI_FILES) {
      const found = nativeCheckboxCount(file);
      expect(found, `${file}: нативный checkbox (${found})`).toBe(0);
    }
  });

  it('нет window.confirm в ARM UI', () => {
    for (const { file, code } of SOURCES) {
      expect(code, `${file}: window.confirm`).not.toMatch(/window\.confirm\s*\(/);
    }
  });

  it('экспорт/буфер обмена идут через core/apk-share: нет a.download, window.open, navigator.clipboard', () => {
    const files = ARM_UI_FILES;
    for (const file of files) {
      const code = stripComments(readFileSync(resolve(DIR, file), 'utf8'));
      expect(code, `${file}: a.download`).not.toMatch(
        /\ba\.download\b|\.download\s*=|\bdocument\.createElement\(['"]a['"]\)/,
      );
      expect(code, `${file}: window.open`).not.toMatch(/window\.open\s*\(/);
      expect(code, `${file}: navigator.clipboard`).not.toMatch(/navigator\.clipboard/);
    }
    for (const file of ['ArmAutoConstructor.tsx', 'ArmDiagnosticsHub.tsx', 'ArmliftingDiagnosticsHub.tsx']) {
      const src = readFileSync(resolve(DIR, file), 'utf8');
      expect(src, `${file}: core/apk-share`).toContain('core/apk-share');
    }
    expect(SOURCES.find((x) => x.file === 'ArmliftingDiagnosticsHub.tsx')!.code).not.toMatch(
      /nativeCheckbox|type="checkbox"/,
    );
  });

  it('kit: AdCheck удалён, AdSwitch/AdSheetSelect несут a11y-атрибуты', () => {
    expect(KIT).not.toContain('AdCheck');
    expect(KIT).toContain('export function AdSwitch');
    expect(KIT).toContain('role="switch"');
    expect(KIT).toContain('aria-checked={checked}');
    expect(KIT).toContain('export function AdSheetSelect');
    expect(KIT).toContain('aria-haspopup="dialog"');
    expect(KIT).toContain('role="dialog"');
    expect(KIT).toContain('aria-modal="true"');
    expect(KIT).toContain('aria-label={label}');
    expect(KIT).toContain('export function AdChip');
    expect(KIT).toContain('export function AdBtn');
  });

  it('карточки хвата/техники читают и пишут персист только через arm-consent', () => {
    for (const file of ['ArmGripCard.tsx', 'ArmTechniqueCard.tsx']) {
      const code = SOURCES.find((s) => s.file === file)!.code;
      expect(code, `${file}: импорт armConsentGranted из arm-consent`).toMatch(
        /import\s*\{[^}]*\barmConsentGranted\b[^}]*\}\s*from\s*['"][^'"]*engines\/arm\/arm-consent['"]/,
      );
      const calls = code.match(/armConsentGranted\s*\(/g) || [];
      expect(calls.length, `${file}: чтение и запись гейтятся armConsentGranted()`).toBeGreaterThanOrEqual(2);
    }
  });

  it('kit-контролы реально используются в ARM UI', () => {
    const byFile = (file: string) => SOURCES.find((s) => s.file === file)?.code ?? '';
    expect(byFile('ArmAutoConstructor.tsx')).toContain('<AdSwitch');
    expect(byFile('ArmAutoConstructor.tsx')).toContain('<AdSheetSelect');
    expect(byFile('ArmDiagnosticsHub.tsx')).toContain('<AdChip');
    expect(byFile('ArmDiagnosticsHub.tsx')).toContain('<AdBtn');
    expect(byFile('ArmliftingDiagnosticsHub.tsx')).toContain('<AdCard');
    expect(byFile('ArmliftingDiagnosticsHub.tsx')).toContain('<AdBtn');
    expect(byFile('ArmTechniqueCard.tsx')).toContain('<AdSheetSelect');
    expect(byFile('ArmGripCard.tsx')).toContain('<AdField');
    expect(byFile('ArmGripCard.tsx')).toContain('<AdBtn');
    expect(byFile('ArmHeatmap.tsx')).toContain('<AdCard');
    expect(byFile('arm-hub-tabs2.tsx')).toContain('<AdSwitch');
    expect(byFile('arm-hub-tabs2.tsx')).toContain('<AdSheetSelect');
    expect(ALL).toContain('<AdSteps');
  });

  it('тач-цели kit-контролов в базовом CSS ≥44px', () => {
    for (const [needle, label] of [
      ['.ad-chip {', 'AdChip'],
      ['.ad-btn {', 'AdBtn'],
      ['.ad-switch {', 'AdSwitch'],
      ['.ad-sheet-trigger {', 'AdSheetSelect trigger'],
      ['.ad-sheet-opt {', 'AdSheetSelect option'],
      ['.ad-sec-head {', 'AdSec header'],
    ] as const) {
      const h = cssMinHeight(DESIGN_CSS, needle);
      expect(h, `${label}: min-height в arm-design.css`).not.toBeNull();
      expect(h!, `${label}: min-height`).toBeGreaterThanOrEqual(44);
    }
    const inputH = cssMinHeight(DESIGN_CSS, "input:not([type='checkbox']):not([type='radio']):not([type='file'])");
    expect(inputH, 'поля ввода: min-height').not.toBeNull();
    expect(inputH!).toBeGreaterThanOrEqual(44);
  });

  it('native-слой держит 44px+ для kit-кнопок и чипов', () => {
    expect(NATIVE_CSS).toMatch(/\.ad-chip\s*\{[^}]*min-height:\s*(?:4[4-9]|[5-9]\d)px\s*!important/);
    expect(NATIVE_CSS).toMatch(/\.ad-btn\s*\{[^}]*min-height:\s*(?:4[4-9]|[5-9]\d)px\s*!important/);
    // .ad-sec-head перебивает инлайновый minHeight: 28 в конструкторе.
    expect(NATIVE_CSS).toMatch(/\.ad-sec-head\s*\{[^}]*min-height:\s*(?:4[4-9]|[5-9]\d)px\s*!important/);
  });

  it('явные инлайновые тач-цели button/input не меньше 44px (кроме .ad-sec-head с CSS-перебивкой)', () => {
    const violations: string[] = [];
    for (const t of ALL_TAGS) {
      if (isNativeCheckbox(t)) continue;
      if (/type\s*=\s*(?:"radio"|'radio')/.test(t.tag)) continue;
      const minH = pxInTag(t.tag, 'minHeight');
      const h = pxInTag(t.tag, 'height');
      const w = pxInTag(t.tag, 'width');
      const isSecHead = /className\s*=\s*(?:"[^"]*ad-sec-head[^"]*"|'[^']*ad-sec-head[^']*')/.test(t.tag);
      if (minH != null && minH < 44 && !isSecHead) violations.push(`${t.file}: button minHeight ${minH}`);
      else if (minH == null && h != null && h < 44) violations.push(`${t.file}: button height ${h}`);
      else if (minH == null && h == null && w != null && w < 44) violations.push(`${t.file}: button width ${w}`);
    }
    expect(violations).toEqual([]);
    // Аквивалент allowlist: инлайновые 28px перебиты CSS-правилом 52px !important.
    expect(cssMinHeight(DESIGN_CSS, '.ad-sec-head {')).toBeGreaterThanOrEqual(44);
  });

  it('нет raw hex-цветов в ARM TSX: только CSS-токены (canvas #000 — allowlist)', () => {
    const hits = SOURCES.flatMap((s) => rawHexColors(s.file, s.code));
    expect(hits).toEqual([]);
    // Allowlist не разрастается: ровно 2 canvas-заливки в arm-video-tracker.
    const allowed = SOURCES.flatMap((s) =>
      s.file === 'arm-video-tracker.tsx' ? s.code.split('\n').filter((line) => CANVAS_BLACK_ALLOW.test(line)) : [],
    );
    expect(allowed).toHaveLength(2);
  });

  it('arm-design.css: raw hex только в определениях CSS-токенов и комментариях, правила — через var()', () => {
    // Волна 21 (P3 #21): гард расширен с TSX на CSS — вне строк-определений
    // `--ad-*: #…` (и комментариев) raw-hex цветов быть не должно, иначе темы
    // не переопределяют цвета и значения расходятся с токенами.
    const cssLines = DESIGN_CSS.split(/\r?\n/);
    const hits: string[] = [];
    let inComment = false;
    cssLines.forEach((line, i) => {
      const t = line.trim();
      if (inComment) {
        if (t.includes('*/')) inComment = false;
        return;
      }
      if (t.startsWith('/*')) {
        if (!t.includes('*/')) inComment = true;
        return;
      }
      if (t.startsWith('*') || /^\s*--[a-z0-9-]+\s*:/.test(line)) return;
      for (const c of line.match(HEX_COLOR_RE) || []) hits.push(`arm-design.css:${i + 1}: ${c} — ${t.slice(0, 120)}`);
    });
    expect(hits).toEqual([]);
    // Токены, которыми заменены прежние hex-литералы, реально определены.
    for (const decl of [
      '--ad-orange: #f97316;',
      '--ad-ink-dark: #1a0e02;',
      '--ad-bg-deep: #0a1424;',
      '--ad-white: #ffffff;',
      '--ad-black: #000;',
      '--ad-green-soft: #4ade80;',
      '--ad-red-soft: #fca5a5;',
      '--ad-amber-soft: #fcd34d;',
      '--ad-acc-deep-2: #009e7e;',
      '--ad-acc-deep-3: #00b894;',
      '--ad-acc-deep-4: #00a37e;',
      '--ad-bg-solid: #0a1629;',
      '--ad-edge-solid: #1f3a5f;',
      '--ad-blue: #3b82f6;',
    ]) {
      expect(DESIGN_CSS, decl).toContain(decl);
    }
  });

  it('никакого color-mix() в ARM TSX (старые WebView): альфа только через rgba(var(--ad-…-rgb))', () => {
    for (const { file, code } of SOURCES) {
      expect(code, `${file}: color-mix`).not.toContain('color-mix');
    }
    for (const decl of ['--ad-acc-rgb:', '--ad-c-purple-rgb:', '--ad-c-blue-rgb:', '--ad-amber-rgb:']) {
      expect(DESIGN_CSS, decl).toContain(decl);
    }
  });

  it('семантические токены ARM-палитры определены в arm-design.css (значения прежние)', () => {
    for (const decl of [
      '--ad-c-purple: #a855f7;',
      '--ad-c-pink: #ec4899;',
      '--ad-c-cyan: #22d3ee;',
      '--ad-c-blue: #60a5fa;',
      '--ad-c-blue-strong: #3b82f6;',
      '--ad-c-blue-light: #93c5fd;',
      '--ad-c-rose: #f472b6;',
      '--ad-c-violet: #a78bfa;',
      '--ad-c-sky: #38bdf8;',
      '--ad-c-slate: #94a3b8;',
      '--ad-c-muted: #99aabb;',
      '--ad-acc-deep: #00c8a0;',
      '--ad-sheet-bg: #18181b;',
      '--ad-video-bg: #000;',
    ]) {
      expect(DESIGN_CSS, decl).toContain(decl);
    }
  });

  it('контракты волны 17: AdSec-обёртка, чипы 44px, sheet во всю строку, без двойного «(ориентир)»', () => {
    // kit AdSec: hint+children в одном child — иначе grid-template-rows: 0fr
    // схлопывает только первого, а остальные implicit-строки занимают пустую высоту.
    expect(KIT).toMatch(/<div className="ad-sec-body" data-collapsed=\{!open\}>\s*<div>/);
    const cssNoComments = DESIGN_CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    const chipRule = /\.ad-chip\s*\{([\s\S]*?)\}/.exec(cssNoComments);
    expect(chipRule && /min-width:\s*44px/.test(chipRule[1])).toBe(true);
    expect(DESIGN_CSS).toMatch(
      /@media\s*\(max-width:\s*560px\)\s*\{[\s\S]*?\.ad-grid\s*>\s*\.ad-sheet[\s\S]*?grid-column:\s*1\s*\/\s*-1/,
    );
    expect(DESIGN_CSS).toMatch(/\.ad-sheet-trigger\s+\.ad-fl\s*\{[\s\S]*?min-width:\s*0/);
    const ctor = SOURCES.find((s) => s.file === 'ArmAutoConstructor.tsx')!.code;
    expect(ctor).toContain("!nm.includes('ориентир')");
  });

  it('нет inline overflow:hidden/whiteSpace:nowrap в ARM TSX (mobile-рулы styles.css делают visible/normal) — классами', () => {
    for (const { file, code } of SOURCES) {
      expect(code, `${file}: inline overflow hidden`).not.toMatch(
        /(?:overflow|overflowX|overflowY)\s*:\s*['"]hidden['"]/,
      );
      expect(code, `${file}: inline whiteSpace nowrap`).not.toMatch(/whiteSpace\s*:\s*['"]nowrap['"]/);
    }
    expect(DESIGN_CSS).toMatch(/\.ad-sheet-card\s*\{[\s\S]*?overflow:\s*hidden/);
  });
});
