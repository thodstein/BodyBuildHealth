/**
 * ss-apk-controls.test.ts — паритет с BB-Auto по APK-контролам (source-guard).
 *
 * BB-Auto (bb-auto-apk-controls.test.ts) запрещает голые `<select>` и
 * `type="checkbox"` в конструкторе: только kit-контролы (PopupSelect/ChipToggle),
 * цели ≥44px, a11y-атрибуты. Этот guard держит тот же контракт для ТА/стронга
 * (включая новые контролы волн 17–21: add-exercise*, copy-exercise*, duplicate-*,
 * move-week/day-*, phase-title-*, dup-week-logs-*, plan-build-warnings-toggle,
 * plan-validation-toggle, safety-override*, log-progress-csv/print/history/import*,
 * fill-previous-*, repeat-workout, set-prev-value, event-goal-*, pain-*-zero,
 * superset-toggle, superset-add-next).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const DIR = resolve(__dirname, '..');
const KIT = readFileSync(resolve(DIR, 'StrengthUI.tsx'), 'utf8');
const UI_FILES = readdirSync(DIR).filter((f) => /\.tsx$/.test(f) && !/\.test\./.test(f));
const SOURCES = UI_FILES.map((f) => ({ f, src: readFileSync(resolve(DIR, f), 'utf8') }));
const ALL = SOURCES.map((x) => x.src).join('\n');

/** Все открывающие теги <button ...> (включая многострочные). */
function buttonTags(src: string): string[] {
  return [...src.matchAll(/<button\b(?:(?!>)[\s\S])*?>/g)].map((m) => m[0]);
}

/**
 * Открывающий JSX-тег элемента, на котором стоит `data-ss="<marker>"`.
 * Учитывает `{...}`-выражения (там бывают `>` в стрелках `=>`) и кавычки,
 * поэтому возвращает полный тег `<button ...>` / `<input ...>` / `<textarea ...>`,
 * а не обрезанный на первой `>` атрибута.
 */
function openingTagFor(src: string, marker: string): string {
  const needle = `data-ss="${marker}"`;
  const idx = src.indexOf(needle);
  if (idx < 0) return '';
  const lt = src.lastIndexOf('<', idx);
  if (lt < 0) return '';
  let depth = 0;
  let quote: string | null = null;
  for (let i = lt; i < src.length; i += 1) {
    const ch = src[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    else if (ch === '>' && depth === 0) return src.slice(lt, i + 1);
  }
  return '';
}

/** Имена const-объектов стилей в файле с minHeight ≥ 44 (brace-matched). */
function styleTokensMinHeight44(src: string): string[] {
  const out: string[] = [];
  const re = /(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*\{/g;
  for (const m of src.matchAll(re)) {
    const open = (m.index ?? 0) + m[0].length - 1;
    let depth = 0;
    let end = -1;
    for (let i = open; i < src.length; i += 1) {
      if (src[i] === '{') depth += 1;
      else if (src[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end < 0) continue;
    const body = src.slice(open, end + 1);
    const mm = body.match(/\bminHeight:\s*(\d+(?:\.\d+)?)/);
    if (mm && Number(mm[1]) >= 44) out.push(m[1]);
  }
  return out;
}

/** Тег задаёт minHeight ≥ 44 явно или через стилевую константу с minHeight ≥ 44. */
function hasMinHeight44(tag: string, styleTokens: string[]): boolean {
  const inline = tag.match(/\bminHeight:\s*(\d+(?:\.\d+)?)/);
  if (inline && Number(inline[1]) >= 44) return true;
  return styleTokens.some((token) => new RegExp(`\\b${token}\\b`).test(tag));
}

const KIT_STYLE_TOKENS = styleTokensMinHeight44(KIT);

/**
 * Интерактивные маркеры волн 17–21 (по фактическим data-ss в UI-исходниках).
 * buttons — `<button>` с type="button" + aria-label + цель ≥44px;
 * fields — `<input>`/`<textarea>` с aria-label + minHeight ≥44px.
 */
const WAVE_CONTROLS: Array<{ file: string; buttons: string[]; fields: string[] }> = [
  {
    file: 'StrengthSportPlanView.tsx',
    buttons: [
      'add-exercise',
      'add-exercise-close',
      'add-exercise-option',
      'copy-exercise',
      'copy-exercise-close',
      'copy-exercise-target',
      'copy-exercise-source-open',
      'copy-exercise-source-session',
      'copy-exercise-source',
      'duplicate-week',
      'duplicate-day',
      'move-week-up',
      'move-week-down',
      'move-day-up',
      'move-day-down',
      'phase-title-open',
      'phase-title-save',
      'phase-title-clear',
      'phase-title-cancel',
      'dup-week-logs-remap',
      'dup-week-logs-plain',
      'dup-week-logs-cancel',
      'plan-build-warnings-toggle',
      'plan-validation-toggle',
      'safety-override',
      'safety-override-ok',
      'safety-override-cancel',
      'superset-toggle',
      'superset-add-next',
    ],
    fields: ['copy-exercise-filter', 'phase-title-input'],
  },
  {
    file: 'StrengthSessionRunner.tsx',
    buttons: [
      'fill-previous-ex',
      'fill-previous-ex-overwrite',
      'fill-previous-session',
      'repeat-workout',
      'fill-previous-set',
      'mark-missed-set',
      'skip-missed-set',
      'set-prev-value',
    ],
    fields: ['exercise-note', 'session-note', 'dist-input', 'time-input'],
  },
  {
    file: 'StrengthLogProgressCard.tsx',
    buttons: [
      'log-progress-csv',
      'log-progress-print',
      'log-progress-history-csv',
      'log-progress-history-json',
      'log-progress-import-open',
      'log-progress-import-apply',
      'log-progress-import-cancel',
      'event-goal-ex',
      'event-goal-save',
      'event-goal-remove',
    ],
    fields: ['log-progress-import-text', 'event-goal-dist', 'event-goal-time', 'event-goal-weight'],
  },
  {
    file: 'StrengthPainAdvisoryCard.tsx',
    buttons: ['pain-during-zero', 'pain-morning-zero'],
    fields: [],
  },
  {
    // W23: два пути, каталог/сравнение, ПЭД-карточка и why-sheet.
    file: 'StrengthTwoPathsHome.tsx',
    buttons: ['path-catalog', 'path-builder', 'path-saved'],
    fields: [],
  },
  {
    file: 'StrengthProgramCatalogScreen.tsx',
    buttons: [
      'catalog-back',
      'catalog-saved',
      'catalog-search-clear',
      'catalog-reset',
      'catalog-compare-open',
      'catalog-compare-clear',
      'catalog-empty-reset',
    ],
    fields: ['catalog-search'],
  },
  {
    file: 'StrengthProgramCard.tsx',
    buttons: ['catalog-preview', 'catalog-adapt'],
    fields: [],
  },
  {
    file: 'StrengthProgramCompare.tsx',
    buttons: ['catalog-compare-close'],
    fields: [],
  },
  {
    file: 'StrengthPedContextCard.tsx',
    buttons: ['ped-contested', 'ped-open-pharma'],
    fields: [],
  },
  {
    file: 'StrengthUI.tsx',
    buttons: ['why-sheet-close'],
    fields: [],
  },
  {
    // F-15: переключатель RU/EN в шапке мастера/плана.
    file: 'StrengthSportLocaleToggle.tsx',
    buttons: ['ss-locale-ru', 'ss-locale-en'],
    fields: [],
  },
  {
    // W23: режимы, мини-скрин «Быстрого», инструменты, мост в каталог, «Мои планы».
    file: 'StrengthSportConstructor.tsx',
    buttons: [
      'saved-back',
      'open-saved',
      'quick-preset-apply',
      'quick-preset-cancel',
      'work-mode-show-all',
      'back-to-paths',
      'quick-ack-equip',
      'quick-ack-injuries',
      'quick-ack-dates',
      'quick-show-all',
      'pm-hint-apply',
      'pm-hint-dismiss',
      'pick-program-instead',
    ],
    fields: [],
  },
];

describe('APK-контролы ТА/стронга = kit, без голых select/checkbox', () => {
  it('ни в одном UI-файле strength-sport нет голых <select> и type="checkbox"', () => {
    for (const { f, src } of SOURCES) {
      expect(src, `${f}: голый <select>`).not.toMatch(/<select[\s>]/);
      expect(src, `${f}: голый checkbox`).not.toMatch(/type="checkbox"/);
    }
  });

  it('в UI-файлах strength-sport нет <button> без type="button" и navigator.clipboard', () => {
    for (const { f, src } of SOURCES) {
      for (const tag of buttonTags(src)) {
        expect(tag, `${f}: <button> без type="button" → ${tag.replace(/\s+/g, ' ').slice(0, 90)}`).toMatch(
          /\btype="button"/,
        );
      }
    }
    for (const f of readdirSync(DIR).filter((x) => /\.tsx?$/.test(x) && !/\.test\./.test(x))) {
      const src = readFileSync(resolve(DIR, f), 'utf8');
      expect(src, `${f}: navigator.clipboard`).not.toMatch(/navigator\s*\.\s*clipboard/);
    }
  });

  it('нет враждебных диалогов/API (window.confirm/alert/prompt) в UI-файлах strength-sport', () => {
    for (const { f, src } of SOURCES) {
      expect(src, `${f}: window.confirm`).not.toMatch(/window\s*\.\s*confirm\s*\(/);
      expect(src, `${f}: window.alert`).not.toMatch(/window\s*\.\s*alert\s*\(/);
      expect(src, `${f}: window.prompt`).not.toMatch(/window\s*\.\s*prompt\s*\(/);
    }
  });

  it('kit даёт PopupSelect и ChipToggle с a11y-атрибутами', () => {
    expect(KIT).toContain('export const StrengthPopupSelect');
    expect(KIT).toContain('export const ChipToggle');
    expect(KIT).toContain('aria-pressed={active}');
    expect(KIT).toContain('aria-label={ariaLabel}');
    expect(ALL).toContain('StrengthPopupSelect');
    expect(ALL).toContain('ChipToggle');
  });

  it('цели ≥44px у кнопок и чипов (BTN_SMALL / CHIP)', () => {
    expect(KIT).toMatch(/export const BTN_SMALL[\s\S]{0,200}minHeight: 44/);
    expect(KIT).toMatch(/export const CHIP:[\s\S]{0,200}padding: '11px 18px'/);
  });

  it('переключатели попыток в дневнике — ChipToggle, а не input', () => {
    const ta = readFileSync(resolve(DIR, 'TaAuditCards.tsx'), 'utf8');
    expect(ta).toMatch(/<ChipToggle[\s\S]{0,220}ariaLabel=\{`\$\{label\} \$\{i \+ 1\}-я`\}/);
    expect(ta).not.toMatch(/<input[\s\S]{0,80}type="checkbox"/);
  });

  it('импорт дневника попыток — через textarea, без navigator.clipboard.readText', () => {
    const ta = readFileSync(resolve(DIR, 'TaAuditCards.tsx'), 'utf8');
    expect(ta).not.toMatch(/navigator\s*\.\s*clipboard/);
    expect(ta).not.toMatch(/readText\s*\(/);
    expect(ta).toContain('attempts-import-text');
    expect(ta).toContain('Импортировать JSON');
  });

  it('время сессий в конструкторе — PopupSelect, не select', () => {
    const ctor = readFileSync(resolve(DIR, 'StrengthSportConstructor.tsx'), 'utf8');
    expect(ctor).toContain('label="Время сессий"');
    expect(ctor).not.toMatch(/<select[\s>]/);
  });

  it('контролы волн 17–21: кнопки — type="button" + aria-label + ≥44px', () => {
    for (const { file, buttons } of WAVE_CONTROLS) {
      const src = readFileSync(resolve(DIR, file), 'utf8');
      const styleTokens = [...KIT_STYLE_TOKENS, ...styleTokensMinHeight44(src)];
      for (const marker of buttons) {
        const tag = openingTagFor(src, marker);
        expect(tag, `${file}: маркер data-ss="${marker}" не найден на теге кнопки`).not.toBe('');
        expect(tag, `${file}: data-ss="${marker}" не на <button>: ${tag.replace(/\s+/g, ' ').slice(0, 100)}`).toMatch(
          /^<button\b/,
        );
        expect(tag, `${file}: ${marker} — <button> без type="button"`).toMatch(/\btype="button"/);
        expect(tag, `${file}: ${marker} — нет aria-label (доступное имя)`).toMatch(/\baria-label=/);
        expect(hasMinHeight44(tag, styleTokens), `${file}: ${marker} — цель меньше 44px (нет minHeight ≥44)`).toBe(
          true,
        );
      }
    }
  });

  it('контролы волн 17–21: поля ввода — aria-label + minHeight ≥44 + без checkbox', () => {
    for (const { file, fields } of WAVE_CONTROLS) {
      const src = readFileSync(resolve(DIR, file), 'utf8');
      const styleTokens = [...KIT_STYLE_TOKENS, ...styleTokensMinHeight44(src)];
      for (const marker of fields) {
        const tag = openingTagFor(src, marker);
        expect(tag, `${file}: маркер data-ss="${marker}" не найден на поле ввода`).not.toBe('');
        expect(
          tag,
          `${file}: data-ss="${marker}" не на <input>/<textarea>: ${tag.replace(/\s+/g, ' ').slice(0, 100)}`,
        ).toMatch(/^<(?:input|textarea)\b/);
        expect(tag, `${file}: ${marker} — нет aria-label`).toMatch(/\baria-label=/);
        if (/^<input\b/.test(tag)) {
          expect(tag, `${file}: ${marker} — <input> без type=`).toMatch(/\btype="/);
          expect(tag, `${file}: ${marker} — checkbox/radio запрещены`).not.toMatch(/\btype="(?:checkbox|radio)"/);
        }
        expect(hasMinHeight44(tag, styleTokens), `${file}: ${marker} — цель меньше 44px (нет minHeight ≥44)`).toBe(
          true,
        );
      }
    }
  });
});
