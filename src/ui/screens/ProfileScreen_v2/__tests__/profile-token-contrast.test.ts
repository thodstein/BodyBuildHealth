/**
 * profile-token-contrast.test.ts — WCAG 2.2 AA для базовых текстовых токенов
 * ProfileScreen_v2/ui.tsx на тёмных поверхностях (W19-B).
 *
 * Что было (W19-B): textSubtle rgba(255,255,255,0.35) на bgSolid #1c1c20 давал
 * 3.22:1 — ниже 4.5:1 для мелких подписей 10–11px. Токены подняты:
 *   textSubtle 0.35 → 0.52 — 5.47:1 на #1c1c20 и 5.69:1 на #0a0a0d;
 *   textMuted  0.55 → 0.68 — 8.42:1 на #1c1c20 и 9.19:1 на #0a0a0d,
 *   чтобы сохранить видимую иерархию text (#fff, 16.99:1 / 19.77:1)
 *   > textMuted > textSubtle (0.55 рядом с 0.52 почти сливался).
 *   Токены записаны как var(--pf-text-muted/subtle, rgba(...)): глобальное
 *   правило GRAY-TEXT→WHITE (styles.css) красит inline `color: rgba(255,255,255,0.x)`
 *   в #fff !important и без var-обёртки иерархия в тёмной теме пропадала.
 *
 * Роли пар (SC 1.4.3 — текст 4.5:1, SC 1.4.11 — графика 3:1):
 *  - text / textMuted / textSubtle — текст (порог 4.5:1);
 *  - primary (var(--profile-accent, #34d399), фолбэк #34d399) — акцентный
 *    текст и иконки: 8.84:1 на #1c1c20, 10.28:1 на #0a0a0d (порог 4.5:1);
 *  - warning/danger/blue/green/pink/teal/orange — семантические цвета,
 *    используются и как текст, и как графика; все ≥4.5:1 на обеих
 *    поверхностях (минимум danger 4.51:1 на #1c1c20);
 *  - purple (#8b5cf6): на #0a0a0d — 4.67:1 (как текст проходит AA),
 *    на bgSolid #1c1c20 — 4.01:1: для мелкого текста < 4.5:1, поэтому на
 *    bgSolid роль ограничена графикой/иконками/рамками (≥3:1, SC 1.4.11).
 *    Семантический цвет в W19-B не менялся; места, где purple используется
 *    как мелкий текст на bgSolid (метки ProfileHero/ProfileDiariesTab/
 *    InjectionDiary), — известный риск, зафиксирован в отчёте;
 *  - primaryDim и прочие *Dim — фоновые заливки, как текст не проверяются.
 *
 * Кнопки с тёмным ink на акцентных градиентах (все ≥4.5:1):
 *  - ProfileNotesTab primary: ink #2a1a02 на AMBER #f59e0b → #f97316 —
 *    7.84:1 / 6.01:1;
 *  - ProfileCoachTab primary: ink #04222a на primary #34d399 →
 *    withAlpha(primary, 'cc') — 8.62:1 и 5.94:1 / 5.69:1 в композите
 *    второго стопа (alpha 0.8) над bgSolid / #0a0a0d;
 *  - PopupValueEditor «Сохранить» (ui.tsx): ink var(--accent-contrast, #000)
 *    (в jsdom фолбэк #000) на primary #34d399 → withAlpha(primary, 'bb') —
 *    10.92:1 и 6.57:1 / 6.19:1 в композите; в APK ink следует --accent-contrast
 *    (light-тема: белый на #3a7300).
 *
 *  - diaries/WeightDiary/design.ts (W19-B2): btnPrimary / btnGradient /
 *    segBtn(active) переведены с белого #fff (1.92:1 на #34d399) на ACCENT_INK
 *    = var(--accent-contrast, #04222a): 8.62:1 на полном акценте и 5.94:1 /
 *    5.69:1 в композите полупрозрачного стопа; в APK/light-теме ink следует
 *    --accent-contrast. Light-тема APK: --accent #3a7300 + --accent-rgb 58,115,0
 *    (rgb добавлен в styles-native.css, чтобы второй стоп градиента не остался
 *    лаймовым 201,247,58) + ink #ffffff: 5.78:1 на первом стопе и ≥4.5:1 на
 *    композите второго (alpha 0.8) над тёмной подложкой; тест читает CSS.
 *  - styles.css [data-theme='light'] (web/TG): --accent #006b45, --accent-2 #005a3a,
 *    --accent-contrast #ffffff — ink на обоих акцентах 6.59:1 / 8.32:1 (было #06281c ~2.4:1).
 *  - ui.tsx Field hint и пустое значение PopupValueEditor переведены с
 *    литералов 0.45 (4.44:1) и 0.30 (2.71:1) на colors.textSubtle (5.47:1 /
 *    5.69:1); источник проверяется сканом исходника.
 *  - withAlpha(var(--pf-…, rgba(...)), hex) разворачивает фолбэк в валидный
 *    rgba (иначе `${var}10` — невалидный CSS в StatCard SleepDiary / LiveBadge BP).
 *  - range-слайдеры профиля: прозрачный input 44px в обёртке .pf-range-hit;
 *    фокус-кольцо на обёртке (.pf-range-hit:focus-within, 2px accent) — opacity:0
 *    input скрывал бы собственный outline.
 *  - CSS APK: color-ink на accent-градиентах переведён на var(--accent-contrast, #0a1a08)
 *    (light-тема → #ffffff, mint/sky/… → свои ink); .pf-pve-save в ui.tsx — тот же var.
 *  - contrastForHex (ui/native/appearance.ts, системный акцент APK): выбор ink
 *    по WCAG 2.2 (относительная яркость, сравнение контраста): фирменные
 *    #0b1526/#f4f7ff при ≥4.5:1, иначе строгий #000/#fff (напр. #e53935 →
 *    #000, 4.96:1; #ff5722 → #0b1526, 5.7:1).
 *
 * Вне области (известные ограничения, не правились):
 *  - segBtnGlass(active) в design.ts — мёртвый экспорт (нигде не рендерится):
 *    белый на c.gradBlue (#0a84ff → #0071e3) 3.63:1 / 4.70:1;
 *  - purple на bgSolid (см. выше) — роль ограничена графикой.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { colors, withAlpha } from '../ui';
import { ACCENT_INK, btnPrimary, segBtn } from '../diaries/WeightDiary/design';
import { contrastForHex } from '../../../native/appearance';

type RGB = { r: number; g: number; b: number };
type RGBA = RGB & { a: number };
type ColorInput = string | RGB | RGBA;

const BG_SOLID = colors.bgSolid; // '#1c1c20'
const BG_PAGE = '#0a0a0d'; // тёмный фон страницы профиля (diaries/diary-page-styles.ts)
const AA_TEXT = 4.5;
const AA_GRAPHICS = 3;

/** Переменные из CSS-блока, найденного по началу селектора (комментарии вырезаны). */
function cssBlockVars(css: string, selector: RegExp): Record<string, string> {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, ' ');
  const m = selector.exec(clean);
  if (!m) throw new Error('cssBlockVars: блок не найден');
  const open = clean.indexOf('{', m.index);
  const close = clean.indexOf('}', open);
  const out: Record<string, string> = {};
  for (const d of clean.slice(open + 1, close).matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
    out[`--${d[1]}`] = d[2].trim();
  }
  return out;
}

/** Раскрывает var(--name, fallback) в fallback (вложенные var() тоже). */
function resolveVars(input: string): string {
  let out = input.trim();
  while (out.includes('var(')) {
    const start = out.indexOf('var(');
    let depth = 0;
    let end = -1;
    for (let i = start + 4; i < out.length; i++) {
      const ch = out[i];
      if (ch === '(') depth++;
      else if (ch === ')') {
        if (depth === 0) {
          end = i;
          break;
        }
        depth--;
      }
    }
    if (end === -1) throw new Error(`resolveVars: незакрытый var() в "${input}"`);
    const inner = out.slice(start + 4, end);
    let comma = -1;
    depth = 0;
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if (ch === ',' && depth === 0) {
        comma = i;
        break;
      }
    }
    if (comma === -1) throw new Error(`resolveVars: var() без fallback в "${input}"`);
    const fallback = resolveVars(inner.slice(comma + 1));
    out = out.slice(0, start) + fallback + out.slice(end + 1);
  }
  return out;
}

function parseColor(input: string): RGBA {
  const s = resolveVars(input);
  if (s.startsWith('#')) {
    let hex = s.slice(1);
    if (hex.length === 3)
      hex = hex
        .split('')
        .map((ch) => ch + ch)
        .join('');
    if (hex.length === 6 || hex.length === 8) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
      };
    }
    throw new Error(`parseColor: неподдерживаемый hex "${input}"`);
  }
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+)\s*)?\)$/.exec(s);
  if (!m) throw new Error(`parseColor: неподдерживаемый цвет "${input}"`);
  return {
    r: Number(m[1]),
    g: Number(m[2]),
    b: Number(m[3]),
    a: m[4] === undefined ? 1 : Number(m[4]),
  };
}

function asRgba(color: ColorInput): RGBA {
  if (typeof color === 'string') return parseColor(color);
  return 'a' in color ? { ...color } : { ...color, a: 1 };
}

/** Композит fg (с альфой) поверх непрозрачного фона bg в sRGB. */
function compositeOver(fg: RGBA, bg: RGB): RGB {
  const a = fg.a;
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
  };
}

/** Относительная яркость по WCAG 2.2 (sRGB, линейные каналы). */
function relativeLuminance({ r, g, b }: RGB): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG 2.2 contrast ratio: fg (альфа композитится) на непрозрачном фоне bg. */
function contrastOn(fg: ColorInput, bg: ColorInput): number {
  const f = asRgba(fg);
  const b = asRgba(bg);
  if (b.a < 1) throw new Error('contrastOn: фон должен быть непрозрачным');
  const bgRgb: RGB = { r: b.r, g: b.g, b: b.b };
  const fgRgb = compositeOver(f, bgRgb);
  const l1 = relativeLuminance(fgRgb);
  const l2 = relativeLuminance(bgRgb);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe('ProfileScreen_v2 colors: WCAG 2.2 AA на тёмных поверхностях', () => {
  for (const bg of [BG_SOLID, BG_PAGE]) {
    describe(`фон ${bg}`, () => {
      it('text / textMuted / textSubtle: AA и различимая иерархия', () => {
        const text = contrastOn(colors.text, bg);
        const muted = contrastOn(colors.textMuted, bg);
        const subtle = contrastOn(colors.textSubtle, bg);

        // Основной текст — AAA (16.99:1 на #1c1c20, 19.77:1 на #0a0a0d).
        expect(text).toBeGreaterThanOrEqual(7);
        // Мелкие подписи 10–11px (metricLabel, hint, даты и т.п.) — не ниже 4.5:1.
        expect(muted).toBeGreaterThanOrEqual(AA_TEXT);
        expect(subtle).toBeGreaterThanOrEqual(AA_TEXT);
        // Иерархия: text > textMuted > textSubtle, причём muted заметно светлее subtle.
        expect(text).toBeGreaterThan(muted);
        expect(muted).toBeGreaterThan(subtle);
        expect(muted / subtle).toBeGreaterThanOrEqual(1.25);
      });

      it('alpha-каналы сохраняют ступени 1.0 > 0.68 > 0.52 с шагом ≥0.1', () => {
        const alphaText = asRgba(colors.text).a;
        const alphaMuted = asRgba(colors.textMuted).a;
        const alphaSubtle = asRgba(colors.textSubtle).a;
        expect(alphaText).toBe(1);
        expect(alphaText).toBeGreaterThan(alphaMuted);
        expect(alphaMuted).toBeGreaterThan(alphaSubtle);
        expect(alphaMuted - alphaSubtle).toBeGreaterThanOrEqual(0.1);
      });

      it('семантические цвета как текст: warning/danger/blue/green/pink/teal/orange ≥4.5:1', () => {
        const semanticTextColors: Array<[string, string]> = [
          ['warning', colors.warning],
          ['danger', colors.danger],
          ['blue', colors.blue],
          ['green', colors.green],
          ['pink', colors.pink],
          ['teal', colors.teal],
          ['orange', colors.orange],
        ];
        for (const [name, color] of semanticTextColors) {
          expect(contrastOn(color, bg), `${name} на ${bg}`).toBeGreaterThanOrEqual(AA_TEXT);
        }
      });

      it('primary (фолбэк #34d399) как акцентный текст/иконки ≥4.5:1', () => {
        const ratio = contrastOn(colors.primary, bg);
        expect(ratio).toBeGreaterThanOrEqual(AA_TEXT);
        expect(ratio).toBeGreaterThanOrEqual(AA_GRAPHICS);
      });
    });
  }

  it('purple: на #0a0a0d как текст ≥4.5:1; на bgSolid #1c1c20 — только графика ≥3:1', () => {
    // Семантический purple (#8b5cf6) в W19-B не менялся.
    // На #0a0a0d — 4.67:1 (текст AA). На #1c1c20 — 4.01:1: для мелкого текста <4.5:1,
    // поэтому на bgSolid роль ограничена графикой/иконками/рамками (SC 1.4.11, ≥3:1).
    expect(contrastOn(colors.purple, BG_PAGE)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrastOn(colors.purple, BG_SOLID)).toBeGreaterThanOrEqual(AA_GRAPHICS);
  });
});

describe('тёмный ink на акцентных градиентах кнопок: WCAG 2.2 AA ≥4.5:1', () => {
  it('ProfileNotesTab primary: #2a1a02 на AMBER #f59e0b → #f97316', () => {
    // ProfileNotesTab.tsx: const AMBER = '#f59e0b'; btn('primary'): color '#2a1a02',
    // background linear-gradient(135deg, AMBER, #f97316).
    expect(contrastOn('#2a1a02', '#f59e0b')).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrastOn('#2a1a02', '#f97316')).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('ProfileCoachTab primary: #04222a на primary #34d399 → withAlpha(primary, cc)', () => {
    // ProfileCoachTab.tsx: const ACCENT = colors.primary; btn('primary'): color '#04222a',
    // background linear-gradient(135deg, ACCENT, withAlpha(ACCENT, 'cc')).
    const accent = colors.primary;
    expect(contrastOn('#04222a', accent)).toBeGreaterThanOrEqual(AA_TEXT);
    for (const bg of [BG_SOLID, BG_PAGE]) {
      // Второй стоп полупрозрачный (alpha 0.8) — композитится на тёмную подложку.
      const stop = compositeOver(asRgba(withAlpha(accent, 'cc')), asRgba(bg));
      expect(contrastOn('#04222a', stop), `стоп cc над ${bg}`).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });

  it('PopupValueEditor «Сохранить» (ui.tsx): var(--accent-contrast, #000) на primary #34d399 → withAlpha(primary, bb)', () => {
    // ui.tsx: background linear-gradient(135deg, c, withAlpha(c, 'bb')),
    // color var(--accent-contrast, #000) (в jsdom без CSS-переменных → фолбэк #000).
    const ink = 'var(--accent-contrast, #000)';
    const accent = colors.primary;
    expect(contrastOn(ink, accent)).toBeGreaterThanOrEqual(AA_TEXT);
    for (const bg of [BG_SOLID, BG_PAGE]) {
      const stop = compositeOver(asRgba(withAlpha(accent, 'bb')), asRgba(bg));
      expect(contrastOn(ink, stop), `стоп bb над ${bg}`).toBeGreaterThanOrEqual(AA_TEXT);
    }
    const uiSrc = fs.readFileSync(
      path.join(process.cwd(), 'src', 'ui', 'screens', 'ProfileScreen_v2', 'ui.tsx'),
      'utf8',
    );
    // Оба «Сохранить» (число и дата) с классом pf-pve-save используют var-ink.
    expect(
      (uiSrc.match(/className="pf-pve-save"[\s\S]{0,600}?color:\s*'var\(--accent-contrast, #000\)'/g) ?? []).length,
    ).toBe(2);
    expect((uiSrc.match(/color: 'var\(--accent-contrast, #000\)'/g) ?? []).length).toBe(2);
  });

  it('WeightDiary design.ts: ACCENT_INK на btnPrimary/segBtn(active) ≥4.5:1 (полный и полупрозрачный стоп)', () => {
    // var(--accent-contrast, #04222a) в jsdom без CSS-переменных → фолбэк #04222a.
    expect(ACCENT_INK).toBe('var(--accent-contrast, #04222a)');
    expect(btnPrimary.color).toBe(ACCENT_INK);
    expect(segBtn(true).color).toBe(ACCENT_INK);
    expect(segBtn(false).color).toBe('#ffffff');

    const accent = colors.primary;
    // В jsdom colors.primary = var(--profile-accent, #34d399) — резолвится в #34d399.
    expect(contrastOn(ACCENT_INK, accent)).toBeGreaterThanOrEqual(AA_TEXT);
    for (const bg of [BG_SOLID, BG_PAGE]) {
      const stop = compositeOver(asRgba(withAlpha(accent, 'cc')), asRgba(bg));
      expect(contrastOn(ACCENT_INK, stop), `стоп cc над ${bg}`).toBeGreaterThanOrEqual(AA_TEXT);
    }
    // Светлая тема APK: читаем реальные переменные styles-native.css.
    // --accent-rgb обязан следовать за --accent (#3a7300), иначе второй стоп
    // градиента остаётся лаймовым rgba(201,247,58,0.8) и белый текст на нём ~1.94:1.
    const nativeCss = fs.readFileSync(path.join(process.cwd(), 'src', 'styles-native.css'), 'utf8');
    const light = cssBlockVars(nativeCss, /html\.app-native\[data-apk-theme='light'\]\s*\{/);
    expect(light['--accent']).toBe('#3a7300');
    expect(light['--accent-rgb']).toBe('58, 115, 0');
    expect(light['--accent-2']).toBe('#006b45');
    expect(light['--accent-2-rgb']).toBe('0, 107, 69');
    expect(light['--accent-contrast']).toBe('#ffffff');
    expect(contrastOn(light['--accent-contrast'], light['--accent'])).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrastOn(light['--accent-contrast'], light['--accent-2'])).toBeGreaterThanOrEqual(AA_TEXT);
    for (const bg of [BG_SOLID, BG_PAGE]) {
      const stop = compositeOver(asRgba(`rgba(${light['--accent-rgb']}, 0.8)`), asRgba(bg));
      expect(contrastOn(light['--accent-contrast'], stop), `light-стоп cc над ${bg}`).toBeGreaterThanOrEqual(AA_TEXT);
      const stop2 = compositeOver(asRgba(`rgba(${light['--accent-2-rgb']}, 0.8)`), asRgba(bg));
      expect(contrastOn(light['--accent-contrast'], stop2), `light-стоп accent-2 над ${bg}`).toBeGreaterThanOrEqual(
        AA_TEXT,
      );
    }
    // Тёмные акценты APK: читаем --accent/--accent-2/--accent-contrast из CSS, а не
    // хардкодим пары — дрейф таблицы стилей сразу валит тест.
    const base = cssBlockVars(nativeCss, /html\.app-native\s*\{/);
    expect(base['--accent']).toBe('#c9f73a');
    expect(base['--accent-2']).toBe('#00e68a');
    expect(base['--accent-contrast']).toBe('#0a1a08');
    for (const pair of [
      base,
      ...['mint', 'sky', 'violet', 'amber'].map((id) =>
        cssBlockVars(nativeCss, new RegExp(`html\\.app-native\\[data-apk-accent='${id}'\\]\\s*\\{`)),
      ),
    ]) {
      expect(
        contrastOn(pair['--accent-contrast'], pair['--accent']),
        `${pair['--accent-contrast']} на ${pair['--accent']}`,
      ).toBeGreaterThanOrEqual(AA_TEXT);
      expect(
        contrastOn(pair['--accent-contrast'], pair['--accent-2']),
        `${pair['--accent-contrast']} на ${pair['--accent-2']}`,
      ).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });

  it('styles.css light-тема: --accent-contrast #ffffff на --accent/--accent-2 ≥4.5:1 (web/TG)', () => {
    const sharedCss = fs.readFileSync(path.join(process.cwd(), 'src', 'styles.css'), 'utf8');
    const light = cssBlockVars(sharedCss, /\[data-theme='light'\]\s*\{/);
    expect(light['--accent']).toBe('#006b45');
    expect(light['--accent-2']).toBe('#005a3a');
    expect(light['--accent-contrast']).toBe('#ffffff');
    expect(contrastOn(light['--accent-contrast'], light['--accent'])).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrastOn(light['--accent-contrast'], light['--accent-2'])).toBeGreaterThanOrEqual(AA_TEXT);
    // Тёмная база web/TG (:root первого блока) — прежний AA сохранён.
    const dark = cssBlockVars(sharedCss, /:root\s*\{/);
    expect(contrastOn(dark['--accent-contrast'], dark['--accent'])).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('textMuted/textSubtle — var-фолбэки, обходящие GRAY-TEXT→WHITE (иерархия в тёмной теме)', () => {
    expect(colors.textMuted).toBe('var(--pf-text-muted, rgba(255,255,255,0.68))');
    expect(colors.textSubtle).toBe('var(--pf-text-subtle, rgba(255,255,255,0.52))');
    const shared = fs.readFileSync(path.join(process.cwd(), 'src', 'styles.css'), 'utf8');
    expect(shared).toContain("[style*='color: rgba(255, 255, 255, 0.']");
    // React сериализует inline как `color: var(...)`: ни один селектор
    // GRAY-TEXT→WHITE не матчит (не `color: rgba(255,255,255,0.x)`, не `var(--text-*`, не hex).
    for (const token of [colors.textMuted, colors.textSubtle]) {
      const inline = `color: ${token};`;
      expect(inline, inline).not.toMatch(/color:\s*rgba\(255,\s*255,\s*255,\s*0\./);
      expect(token).not.toMatch(/var\(--(?:text|ad)-/);
      expect(token).not.toMatch(/#[0-9a-f]{3,6}/i);
    }
    expect(contrastOn(colors.textMuted, BG_SOLID)).toBeGreaterThan(contrastOn(colors.textSubtle, BG_SOLID));
  });

  it('contrastForHex: WCAG-выбор ink ≥4.5:1 для тёмных, светлых и средних тонов', () => {
    expect(contrastForHex('#c9f73a')).toBe('#0b1526');
    expect(contrastForHex('#0b1526')).toBe('#f4f7ff');
    expect(contrastForHex('#ff5722')).toBe('#0b1526');
    expect(contrastForHex('#e53935')).toBe('#000000');
    for (const accent of [
      '#ff5722',
      '#e53935',
      '#8b5cf6',
      '#3b82f6',
      '#22c55e',
      '#f43f5e',
      '#fbbf24',
      '#38bdf8',
      '#a78bfa',
      '#c9f73a',
      '#00e68a',
      '#006b45',
      '#3a7300',
      '#777777',
      '#808080',
      '#ff0000',
      '#00ff00',
      '#0000ff',
    ]) {
      const ink = contrastForHex(accent);
      expect(contrastOn(ink, accent), `${accent} → ${ink}`).toBeGreaterThanOrEqual(AA_TEXT);
    }
    expect(contrastForHex('мусор')).toBe('#0a1a08');
  });

  it('withAlpha(var-токены) — валидный rgba, не var(...)hex (StatCard SleepDiary, LiveBadge BP, DiaryCard)', () => {
    // var(--pf-text-muted, rgba(255,255,255,0.68)) + '10' → rgba(255, 255, 255, 0.063),
    // иначе `${var}10` невалиден и браузер выбрасывает background/border/shadow.
    expect(withAlpha(colors.textMuted, '10')).toBe('rgba(255, 255, 255, 0.063)');
    expect(withAlpha(colors.textMuted, '14')).toBe('rgba(255, 255, 255, 0.078)');
    expect(withAlpha(colors.textMuted, '88')).toBe('rgba(255, 255, 255, 0.533)');
    expect(withAlpha(colors.textSubtle, '44')).toBe('rgba(255, 255, 255, 0.267)');
    for (const alpha of ['10', '14', '44', '88']) {
      expect(withAlpha(colors.textMuted, alpha)).toMatch(/^rgba\(\d+, \d+, \d+, 0\.\d+\)$/);
    }
    // hex-цвета и accent-var работают как раньше.
    expect(withAlpha('#34d399', '44')).toBe('#34d39944');
    expect(withAlpha(colors.primary, '44')).toContain('rgba(var(--profile-accent-rgb');
  });

  it('range-хитбоксы: 44px, видимый фокус на обёртке, ink на акцентах и нижний safe-area в CSS', () => {
    const srcRoot = path.join(process.cwd(), 'src');
    const read = (rel: string) => fs.readFileSync(path.join(srcRoot, rel), 'utf8');
    const ui = read('ui/screens/ProfileScreen_v2/ui.tsx');
    const health = read('ui/screens/ProfileScreen_v2/diaries/HealthDiary/HealthDiary.tsx');
    const weight = read('ui/screens/ProfileScreen_v2/diaries/WeightDiary/WeightDiary.tsx');
    const shared = read('styles.css');
    const native = read('styles-native.css');
    expect((ui.match(/className="pf-range-hit"/g) ?? []).length).toBe(2);
    expect((health.match(/className="pf-range-hit"/g) ?? []).length).toBe(1);
    expect((weight.match(/className="pf-range-hit"/g) ?? []).length).toBe(1);
    for (const src of [ui, health, weight]) {
      expect(src).toContain('pf-range-hit');
    }
    // Все 4 range-input (2 в ui.tsx + VAS Health + compare Weight) — 44px hitbox.
    expect((ui.match(/height:\s*44,\s+minHeight:\s*44/g) ?? []).length).toBe(2);
    expect((health.match(/height:\s*44,\s+minHeight:\s*44/g) ?? []).length).toBe(1);
    expect((weight.match(/height:\s*44,\s+minHeight:\s*44/g) ?? []).length).toBe(1);
    // Бегунок ходит по инсету: на 0%/100% не выезжает за трек (pct * доля ширины).
    expect(ui).toContain('calc(${pct}% - ${pct * 0.22}px)');
    expect(ui).toContain('calc(${sliderPct}% - ${sliderPct * 0.18}px)');
    expect(health).toContain('calc(${valuePct}% - ${valuePct * 0.18}px)');
    expect(weight).toContain('calc(${comparePos}% - ${comparePos * 0.18}px)');
    expect(shared).toMatch(/\.pf-range-hit:focus-within\s*\{[^}]*outline:\s*2px solid/);
    // Все color-ink на accent-градиентах в APK-слое следуют --accent-contrast
    // (light → #ffffff, mint/sky/... → свои ink), а не жёсткому #0a1a08/#06130d.
    expect((native.match(/color: #0a1a08/g) ?? []).length).toBe(0);
    expect(native).toContain('color: var(--accent-contrast, #0a1a08)');
    expect((native.match(/color: #06130d/g) ?? []).length).toBe(0);
    expect(native).toContain('color: var(--accent-contrast, #06130d)');
    expect(native).toContain('--planner-safe-bottom-min: 28px');
  });

  it('ui.tsx: hint и пустое значение PopupValueEditor — токен textSubtle, без литералов 0.45/0.3', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src', 'ui', 'screens', 'ProfileScreen_v2', 'ui.tsx'), 'utf8');
    expect(src).not.toContain('rgba(255,255,255,0.45)');
    expect(src).not.toContain("'rgba(255,255,255,0.3)'");
    expect(src).toContain('color: colors.textSubtle, marginTop: 5');
    expect(src).toMatch(/color:\s*hasValue\s*\?\s*'#fff'\s*:\s*colors\.textSubtle/);
    expect((src.match(/color: colors\.textSubtle/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(src).toContain("textMuted: 'var(--pf-text-muted, rgba(255,255,255,0.68))'");
    expect(src).toContain("textSubtle: 'var(--pf-text-subtle, rgba(255,255,255,0.52))'");
    // textSubtle (0.52) на bgSolid/#0a0a0d уже проверен выше для обеих поверхностей.
    expect(contrastOn(colors.textSubtle, BG_SOLID)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrastOn(colors.textSubtle, BG_PAGE)).toBeGreaterThanOrEqual(AA_TEXT);
  });
});
