/**
 * combat-pro4-editor-canon.test.tsx — PRO-4: правки конструктора на каноне движка.
 *
 * Три доказанных дефекта:
 *  1) `swapEx` держал ЛОКАЛЬНУЮ копию каталога (hang_clean = back/hinge), которая
 *     разошлась с CB_EX_META (legs/oly) → неверная группа объёма и балансы.
 *  2) `updateEx` писал `pushHistory(prev)` ДО проверок веса/RIR: отклонённая
 *     правка попадала в историю, «Отменить» возвращал состояние, которого не было.
 *  3) после правок не пересчитывался `plan.validation` — экспортные гейты читали
 *     вердикт сборки, а не факт плана.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildCombatPlan,
  cbExerciseName,
  resolveCombatSwapMeta,
  validateCombatPlan,
} from '../../../../engines/combat/combat-builder.engine';
import { finalizeCombatPlan } from '../../../../engines/combat/combat-finalize.engine';
import type { CombatPlan } from '../../../../engines/combat/combat.types';
import { validateExPatch } from '../combat-edit-guard';

const ROOT = resolve(__dirname, '../../../../..');
const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');

describe('validateExPatch — границы патча до мутации плана', () => {
  it('вес: −1 и 501 — ошибка, 0 и 500 — ок', () => {
    expect(validateExPatch({ weight: -1 })).toBe('Вес 0–500');
    expect(validateExPatch({ weight: 501 })).toBe('Вес 0–500');
    expect(validateExPatch({ weight: 0 })).toBeNull();
    expect(validateExPatch({ weight: 500 })).toBeNull();
  });

  it('RIR: −1 и 6 — ошибка, 0 и 5 — ок', () => {
    expect(validateExPatch({ rir: -1 })).toBe('RIR 0–5');
    expect(validateExPatch({ rir: 6 })).toBe('RIR 0–5');
    expect(validateExPatch({ rir: 0 })).toBeNull();
    expect(validateExPatch({ rir: 5 })).toBeNull();
  });

  it('пустой патч — ок; reps: пустая/пробельная строка — ошибка (было: разрешено)', () => {
    expect(validateExPatch({})).toBeNull();
    // было: пустая строка допустима → пустой заголовок повторов при сетах по 5.
    // стало: гейт «введите число или диапазон».
    expect(validateExPatch({ reps: '' })).toBe('Повторы: введите число или диапазон');
    expect(validateExPatch({ reps: '   ' })).toBe('Повторы: введите число или диапазон');
    expect(validateExPatch({ reps: '8-10' })).toBeNull();
  });
});

describe('мета замены — только канон движка', () => {
  it('hang_clean: legs/oly даже при чужом фолбэке из старой копии UI', () => {
    const m = resolveCombatSwapMeta('hang_clean', { name: 'x', group: 'back', pattern: 'hinge' });
    expect(m).toEqual({ name: 'Взятие с виса', group: 'legs', pattern: 'oly' });
  });

  it('cbExerciseName(hang_clean) — каноническое RU-имя', () => {
    expect(cbExerciseName('hang_clean')).toBe('Взятие с виса');
  });
});

describe('CombatConstructor — source-guard канона', () => {
  const src = read('src/ui/screens/combat/CombatConstructor.tsx');

  it('локальной копии каталога больше нет, мета — через resolveCombatSwapMeta', () => {
    expect(src).not.toMatch(/neck_harness_ext:\s*\{\s*name:/);
    expect(src).toContain('resolveCombatSwapMeta(newId');
  });

  it('validateExPatch вызывается в updateEx ДО pushHistory', () => {
    const body = src.slice(src.indexOf('const updateEx'), src.indexOf('const moveEx'));
    expect(body.length).toBeGreaterThan(0);
    expect(body.indexOf('validateExPatch(patch)')).toBeGreaterThan(-1);
    expect(body.indexOf('pushHistory(prev)')).toBeGreaterThan(-1);
    expect(body.indexOf('validateExPatch(patch)')).toBeLessThan(body.indexOf('pushHistory(prev)'));
  });

  it('после правок validation пересчитывается каноном', () => {
    expect(src).toContain('validateCombatPlan(copy)');
    expect(src).toContain('copy.validation =');
  });
});

describe('validateCombatPlan — инвариант после порчи плана', () => {
  const build = () =>
    finalizeCombatPlan(
      buildCombatPlan({
        discipline: 'mma',
        goal: 'power',
        level: 'intermediate',
        weeks: 4,
        daysPerWeek: 3,
      } as any),
    );

  it('чистый план — ok', () => {
    expect(validateCombatPlan(build()).ok).toBe(true);
  });

  it('workSets.slice(1) ловится ошибкой workSets', () => {
    const broken: CombatPlan = JSON.parse(JSON.stringify(build()));
    const ex = broken.weeksData
      .flatMap((w) => w.sessions)
      .flatMap((s) => s.exercises)
      .find((e) => e.workSets.length > 1);
    expect(ex).toBeTruthy();
    ex!.workSets = ex!.workSets.slice(1);
    expect(validateCombatPlan(broken).errors.some((e) => e.includes('workSets'))).toBe(true);
  });
});
