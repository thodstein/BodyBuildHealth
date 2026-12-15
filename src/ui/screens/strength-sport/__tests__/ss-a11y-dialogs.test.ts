/**
 * a11y попапов ТА/стронга (паритет с BB-Auto: bb-a11y-dialogs.test.ts).
 * Полный jsdom-рендер god-компонента дорогой, поэтому guard по исходнику:
 * role=dialog + aria-modal + Escape + возврат фокуса; сообщения — role=status.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DIR = resolve(__dirname, '..');
const KIT = readFileSync(resolve(DIR, 'StrengthUI.tsx'), 'utf8');
const CTOR = readFileSync(resolve(DIR, 'StrengthSportConstructor.tsx'), 'utf8');
const AUDIT = readFileSync(resolve(DIR, 'TaAuditCards.tsx'), 'utf8');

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
});
