/**
 * combat-pro7-polish.test.ts — PRO-7: вес без «0 кг» на кнопке и
 * детерминированный id боя (Date.now() больше не двигает годовой дифф).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');
const UI = read('src/ui/screens/combat/CombatUI.tsx');
const CTOR = read('src/ui/screens/combat/CombatConstructor.tsx');

describe('PRO-7 числовой контрол: placeholder для неуказанного значения', () => {
  it('CombatPopupNumber поддерживает placeholder и не печатает 0 вместо него', () => {
    expect(UI).toContain('placeholder?: string');
    expect(UI).toContain('value > 0 || !placeholder');
  });

  it('вес тела использует placeholder «кг»', () => {
    const i = CTOR.indexOf('label="Вес тела"');
    expect(i).toBeGreaterThan(-1);
    expect(CTOR.slice(i, i + 260)).toContain('placeholder="кг"');
  });
});

describe('PRO-7 id боя детерминирован', () => {
  it('используется combatCompId, а не comp_${Date.now()}', () => {
    expect(CTOR).toContain('function combatCompId(');
    expect(CTOR).toContain('const compId = combatCompId(');
    expect(CTOR).not.toContain('`comp_${Date.now()}`');
  });
});
