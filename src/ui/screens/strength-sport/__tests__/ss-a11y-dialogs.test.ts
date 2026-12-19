/**
 * a11y попапов ТА/стронга (паритет с BB-Auto: bb-a11y-dialogs.test.ts).
 * Полный jsdom-рендер god-компонента дорогой, поэтому guard по исходнику:
 * role=dialog + aria-modal + Escape + возврат фокуса; сообщения — role=status.
 *
 * Волны 17–21 (T-2): добавлены source-guard'ы на aria-expanded у переключателей
 * панелей, aria-pressed у toggle-чипов, role="status"/aria-live у статус-маркеров
 * и aria-label у иконочных кнопок/полей ввода (add-exercise*, copy-exercise*,
 * phase-title-*, plan-build-warnings/validation-toggle, log-progress-*,
 * event-goal-*, pain-*-zero, fill-previous-*, mark/skip-missed-set, set-prev-value,
 * dist/time-input, exercise/session-note, superset-toggle).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DIR = resolve(__dirname, '..');
const KIT = readFileSync(resolve(DIR, 'StrengthUI.tsx'), 'utf8');
const CTOR = readFileSync(resolve(DIR, 'StrengthSportConstructor.tsx'), 'utf8');
const AUDIT = readFileSync(resolve(DIR, 'TaAuditCards.tsx'), 'utf8');
const PLAN = readFileSync(resolve(DIR, 'StrengthSportPlanView.tsx'), 'utf8');
const RUNNER = readFileSync(resolve(DIR, 'StrengthSessionRunner.tsx'), 'utf8');
const LOG = readFileSync(resolve(DIR, 'StrengthLogProgressCard.tsx'), 'utf8');
const PAIN = readFileSync(resolve(DIR, 'StrengthPainAdvisoryCard.tsx'), 'utf8');

/**
 * Открывающий JSX-тег элемента с маркером data-ss="<marker>" (учитывает {}-выражения
 * и кавычки — `>` внутри `=>` не обрывает тег).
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

function expectMarkerAttr(src: string, file: string, marker: string, attr: RegExp, what: string): void {
  const tag = openingTagFor(src, marker);
  expect(tag, `${file}: маркер data-ss="${marker}" не найден`).not.toBe('');
  expect(tag, `${file}: ${marker} — нет ${what}`).toMatch(attr);
}

describe('a11y попапов ТА/стронга (source-guard)', () => {
  it('хук useSsDialogA11y обрабатывает Escape и возвращает фокус', () => {
    expect(KIT).toContain('function useSsDialogA11y');
    expect(KIT).toContain("e.key === 'Escape'");
    expect(KIT).toContain('focus(');
    expect(KIT).toContain("addEventListener('keydown'");
    expect(KIT).toContain("removeEventListener('keydown'");
  });

  it('хук применён в обоих попапах (Select и Number), возврат фокуса — на триггер', () => {
    const calls = KIT.match(/useSsDialogA11y\(open, \(\) => setOpen\(false\)/g) || [];
    expect(calls).toHaveLength(2);
    expect((KIT.match(/returnFocusRef: triggerRef/g) || []).length).toBe(2);
    expect((KIT.match(/ref=\{triggerRef\}/g) || []).length).toBe(2);
  });

  it('оба попапа — role=dialog + aria-modal + доступное имя (aria-label)', () => {
    expect((KIT.match(/role="dialog"/g) || []).length).toBeGreaterThanOrEqual(2);
    expect((KIT.match(/aria-modal="true"/g) || []).length).toBeGreaterThanOrEqual(2);
    const namedDialogs = KIT.match(/role="dialog"[\s\S]{0,200}?aria-label=\{label\}/g) || [];
    expect(namedDialogs.length).toBeGreaterThanOrEqual(2);
  });

  it('в StrengthUI нет обращения к document/window на верхнем уровне модуля', () => {
    expect(KIT).not.toMatch(/^(?:document|window)\./m);
  });

  it('сообщения остаются live-region (role=status): kit + конструктор (+ аудит, если есть)', () => {
    const statuses = (KIT + '\n' + CTOR + '\n' + AUDIT).match(/role="status"/g) || [];
    expect(statuses.length).toBeGreaterThanOrEqual(3);
    expect(KIT).toContain('role="status"');
    expect(CTOR).toContain('role="status"');
  });

  it('переключатели панелей объявляют состояние через aria-expanded (волны 17–21)', () => {
    const expanded: Array<[string, string, string]> = [
      ['PlanView', PLAN, 'add-exercise'],
      ['PlanView', PLAN, 'copy-exercise'],
      ['PlanView', PLAN, 'copy-exercise-source-open'],
      ['PlanView', PLAN, 'phase-title-open'],
      ['PlanView', PLAN, 'plan-build-warnings-toggle'],
      ['PlanView', PLAN, 'plan-validation-toggle'],
      ['PlanView', PLAN, 'remove-exercise'],
      ['LogProgress', LOG, 'log-progress-import-open'],
    ];
    for (const [file, src, marker] of expanded) {
      expectMarkerAttr(src, file, marker, /\baria-expanded=/, 'aria-expanded');
    }
  });

  it('toggle-чипы объявляют нажатое состояние через aria-pressed (волны 17–21)', () => {
    const pressed: Array<[string, string, string]> = [
      ['LogProgress', LOG, 'event-goal-ex'],
      ['PainAdvisory', PAIN, 'pain-during-zero'],
      ['PainAdvisory', PAIN, 'pain-morning-zero'],
      ['PlanView', PLAN, 'pm-calibration-item'],
    ];
    for (const [file, src, marker] of pressed) {
      expectMarkerAttr(src, file, marker, /\baria-pressed=/, 'aria-pressed');
    }
    // ChipToggle (kit) — тоже aria-pressed, а не только визуальный active.
    expect(KIT).toContain('aria-pressed={active}');
  });

  it('статус-маркеры волн 17–21 — role="status" (live-region), ключевые с aria-live="polite"', () => {
    const status: Array<[string, string, string]> = [
      ['PlanView', PLAN, 'add-exercise-status'],
      ['PlanView', PLAN, 'copy-exercise-status'],
      ['PlanView', PLAN, 'replan-status'],
      ['PlanView', PLAN, 'pm-calibration-applied'],
      ['PlanView', PLAN, 'history-msg'],
      ['Runner', RUNNER, 'runner-history-status'],
      ['Runner', RUNNER, 'session-note-error'],
      ['Runner', RUNNER, 'missing-count'],
      ['Runner', RUNNER, 'copy-msg'],
      ['Runner', RUNNER, 'runner-undo-error'],
      ['LogProgress', LOG, 'log-progress-empty'],
      ['LogProgress', LOG, 'log-progress-copy-status'],
      ['LogProgress', LOG, 'log-progress-export-status'],
      ['LogProgress', LOG, 'log-progress-history-status'],
      ['LogProgress', LOG, 'event-goal-status'],
      ['PainAdvisory', PAIN, 'pain-save-status'],
    ];
    for (const [file, src, marker] of status) {
      expectMarkerAttr(src, file, marker, /\brole="status"/, 'role="status"');
    }
    const live: Array<[string, string, string]> = [
      ['PlanView', PLAN, 'add-exercise-status'],
      ['PlanView', PLAN, 'copy-exercise-status'],
      ['PlanView', PLAN, 'replan-status'],
      ['PlanView', PLAN, 'pm-calibration-applied'],
      ['LogProgress', LOG, 'log-progress-copy-status'],
      ['LogProgress', LOG, 'log-progress-export-status'],
      ['LogProgress', LOG, 'log-progress-history-status'],
      ['LogProgress', LOG, 'event-goal-status'],
      ['PainAdvisory', PAIN, 'pain-save-status'],
    ];
    for (const [file, src, marker] of live) {
      expectMarkerAttr(src, file, marker, /\baria-live="polite"/, 'aria-live="polite"');
    }
    for (const [label, src] of [
      ['PlanView', PLAN],
      ['Runner', RUNNER],
      ['LogProgress', LOG],
      ['PainAdvisory', PAIN],
    ] as const) {
      expect((src.match(/role="status"/g) || []).length, `${label}: role="status"`).toBeGreaterThanOrEqual(1);
    }
    const allStatuses = (PLAN + '\n' + RUNNER + '\n' + LOG + '\n' + PAIN).match(/role="status"/g) || [];
    expect(allStatuses.length).toBeGreaterThanOrEqual(15);
  });

  it('иконочные кнопки и поля ввода волн 17–21 имеют доступное имя (aria-label)', () => {
    const named: Array<[string, string, string]> = [
      // Кнопки-иконки/компактные действия (↑/↓/✕/⧉ и т.п.) — имя из aria-label с контекстом недели/дня/упражнения.
      ['PlanView', PLAN, 'move-week-up'],
      ['PlanView', PLAN, 'move-week-down'],
      ['PlanView', PLAN, 'move-day-up'],
      ['PlanView', PLAN, 'move-day-down'],
      ['PlanView', PLAN, 'add-exercise'],
      ['PlanView', PLAN, 'add-exercise-close'],
      ['PlanView', PLAN, 'copy-exercise'],
      ['PlanView', PLAN, 'copy-exercise-close'],
      ['PlanView', PLAN, 'copy-exercise-source-open'],
      ['PlanView', PLAN, 'phase-title-open'],
      ['PlanView', PLAN, 'phase-title-save'],
      ['PlanView', PLAN, 'phase-title-clear'],
      ['PlanView', PLAN, 'phase-title-cancel'],
      ['PlanView', PLAN, 'plan-build-warnings-toggle'],
      ['PlanView', PLAN, 'plan-validation-toggle'],
      ['PlanView', PLAN, 'safety-override'],
      ['PlanView', PLAN, 'safety-override-ok'],
      ['PlanView', PLAN, 'safety-override-cancel'],
      ['PlanView', PLAN, 'superset-toggle'],
      // Поля ввода/textarea.
      ['PlanView', PLAN, 'add-exercise-search'],
      ['PlanView', PLAN, 'copy-exercise-filter'],
      ['PlanView', PLAN, 'phase-title-input'],
      ['Runner', RUNNER, 'fill-previous-ex'],
      ['Runner', RUNNER, 'fill-previous-ex-overwrite'],
      ['Runner', RUNNER, 'fill-previous-session'],
      ['Runner', RUNNER, 'repeat-workout'],
      ['Runner', RUNNER, 'fill-previous-set'],
      ['Runner', RUNNER, 'mark-missed-set'],
      ['Runner', RUNNER, 'skip-missed-set'],
      ['Runner', RUNNER, 'set-prev-value'],
      ['Runner', RUNNER, 'exercise-note'],
      ['Runner', RUNNER, 'session-note'],
      ['Runner', RUNNER, 'dist-input'],
      ['Runner', RUNNER, 'time-input'],
      ['LogProgress', LOG, 'log-progress-csv'],
      ['LogProgress', LOG, 'log-progress-print'],
      ['LogProgress', LOG, 'log-progress-history-csv'],
      ['LogProgress', LOG, 'log-progress-history-json'],
      ['LogProgress', LOG, 'log-progress-import-open'],
      ['LogProgress', LOG, 'log-progress-import-apply'],
      ['LogProgress', LOG, 'log-progress-import-cancel'],
      ['LogProgress', LOG, 'log-progress-import-text'],
      ['LogProgress', LOG, 'event-goal-ex'],
      ['LogProgress', LOG, 'event-goal-dist'],
      ['LogProgress', LOG, 'event-goal-time'],
      ['LogProgress', LOG, 'event-goal-weight'],
      ['LogProgress', LOG, 'event-goal-save'],
      ['LogProgress', LOG, 'event-goal-remove'],
      ['PainAdvisory', PAIN, 'pain-during-zero'],
      ['PainAdvisory', PAIN, 'pain-morning-zero'],
      ['PainAdvisory', PAIN, 'pain-save'],
    ];
    for (const [file, src, marker] of named) {
      expectMarkerAttr(src, file, marker, /\baria-label=/, 'aria-label');
    }
  });
});
