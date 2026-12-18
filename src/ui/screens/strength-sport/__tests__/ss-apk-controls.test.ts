/**
 * ss-apk-controls.test.ts — паритет с BB-Auto по APK-контролам (source-guard).
 *
 * BB-Auto (bb-auto-apk-controls.test.ts) запрещает голые `<select>` и
 * `type="checkbox"` в конструкторе: только kit-контролы (PopupSelect/ChipToggle),
 * цели ≥44px, a11y-атрибуты. Этот guard держит тот же контракт для ТА/стронга.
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

describe('APK-контролы ТА/стронга = kit, без голых select/checkbox', () => {
  it('ни в одном UI-файле strength-sport нет голых <select> и type="checkbox"', () => {
    for (const { f, src } of SOURCES) {
      expect(src, `${f}: голый <select>`).not.toMatch(/<select[\s>]/);
      expect(src, `${f}: голый checkbox`).not.toMatch(/type="checkbox"/);
    }
  });

  it('в UI-файлах strength-sport нет <button> без type= и navigator.clipboard', () => {
    for (const { f, src } of SOURCES) {
      for (const tag of buttonTags(src)) {
        expect(tag, `${f}: <button> без type= → ${tag.replace(/\s+/g, ' ').slice(0, 90)}`).toMatch(/\btype=/);
      }
    }
    for (const f of readdirSync(DIR).filter((x) => /\.tsx?$/.test(x) && !/\.test\./.test(x))) {
      const src = readFileSync(resolve(DIR, f), 'utf8');
      expect(src, `${f}: navigator.clipboard`).not.toMatch(/navigator\s*\.\s*clipboard/);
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
});
