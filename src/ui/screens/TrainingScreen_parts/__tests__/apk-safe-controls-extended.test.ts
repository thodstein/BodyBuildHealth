/**
 * apk-safe-controls-extended.test.ts — статический гейт для мигрированных
 * APK-экранов вне ручного редактора: нативный <select>/<input type="checkbox">
 * в тёмной теме открывает светлый системный попап. Замены — EditorPopupSelect
 * и кнопки с aria-pressed.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const DIR = 'src/ui/screens/TrainingScreen_parts';

/** Экраны вне планировщика, где нативные контролы уже заменены. */
const FILES = [
  'DiaryRecordingForm.tsx',
  'diary-cards.tsx',
  'MuscleProgressCard.tsx',
  'OrthoScreenCard.tsx',
  'StrengthLevelCard.tsx',
  'MixEffectivenessCard.tsx',
  'LiftHistoryCard.tsx',
  'MesocycleTrackerTab.tsx',
];

const stripComments = (text: string): string =>
  text
    // JSX- и блочные комментарии целиком, затем строчные.
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\/\/.*$/, ''))
    .join('\n');

/** Нативный чекбокс в любом написании: type="checkbox", type='checkbox', type={"checkbox"}. */
const NATIVE_CHECKBOX =
  /<input\b[^>]*type\s*=\s*(?:"|')checkbox(?:"|')|<input\b[^>]*type\s*=\s*\{\s*(?:"|')checkbox(?:"|')\s*\}/;

const codeOf = (file: string): string => stripComments(readFileSync(`${DIR}/${file}`, 'utf8'));

describe('APK-safe контролы вне ручного редактора', () => {
  it('нет нативных select/checkbox', () => {
    // <select\b, а не <select[\s>]: тег может стоять на отдельной строке.
    const offenders = FILES.filter((file) => {
      const code = codeOf(file);
      return /<select\b/.test(code) || NATIVE_CHECKBOX.test(code);
    });
    expect(offenders).toEqual([]);
  });

  it('в каждом файле, где был select, теперь EditorPopupSelect', () => {
    const offenders = FILES.filter((file) => !codeOf(file).includes('<EditorPopupSelect'));
    expect(offenders).toEqual([]);
  });

  it('тач-цели кнопок не меньше 24px (WCAG 2.5.8 AA)', () => {
    const offenders = FILES.flatMap((file) => {
      const buttons = codeOf(file).match(/<button\b[\s\S]*?>/g) ?? [];
      return buttons.flatMap((tag) => {
        const heights = Array.from(tag.matchAll(/minHeight:\s*(\d+)/g)).map((m) => Number(m[1]));
        return heights.filter((v) => v < 24).map((v) => `${file}: button minHeight ${v}`);
      });
    });
    expect(offenders).toEqual([]);
  });

  it('buttonStyle попап-выборов не занижает тач-цель ниже 24px', () => {
    const offenders = FILES.flatMap((file) => {
      const styles = codeOf(file).match(/buttonStyle=\{\{[\s\S]*?\}\}/g) ?? [];
      return styles.flatMap((style) => {
        const heights = Array.from(style.matchAll(/minHeight:\s*(\d+)/g)).map((m) => Number(m[1]));
        return heights.filter((v) => v < 24).map((v) => `${file}: buttonStyle minHeight ${v}`);
      });
    });
    expect(offenders).toEqual([]);
  });

  it('OrthoScreenCard: чекбоксы — кнопки-переключатели с aria-pressed', () => {
    const card = codeOf('OrthoScreenCard.tsx');
    const start = card.indexOf('function Check');
    expect(start).toBeGreaterThan(-1);
    const block = card.slice(start, card.indexOf('export const OrthoScreenCard', start));

    expect(block).toContain('aria-pressed={props.value}');
    expect(block).toContain('minHeight: 44');
    expect(block).not.toMatch(/<input/);
  });
});
