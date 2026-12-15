/**
 * combat-pro4-constructor-fixes.test.tsx — review-фиксы PRO-4 в конструкторе.
 *
 * 1) Идемпотентный пересбор ищет СВОЮ конфигурацию (карта hash→planId), а не
 *    веса последнего плана: A/B одной дисциплины больше не смешиваются.
 * 2) Смена веса пересчитывает лестницу разминки (100→60 не оставляет 85 кг).
 * 3) UI отдаёт alactic/lactic, которые движок уже поддерживает.
 * 4) Пустые повторы запрещены гейтом.
 * 5) Год строится только от планов с валидным стартом; бой без старта не добавляется.
 * 6) Баннер весогонки получает planWeeks.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import React from 'react';
import { CombatConstructor } from '../CombatConstructor';
import {
  COMBAT_MESO_MAP_CAP,
  recordMesoPlan,
  rescaleWarmup,
  resolveMesocycleBase,
  validateExPatch,
} from '../combat-edit-guard';
import { buildAnnualATR, loadAnnualCB, saveAnnualCB } from '../../../../engines/combat/combat-annual';
import type { CombatPlan } from '../../../../engines/combat/combat.types';

const ROOT = resolve(__dirname, '../../../../..');
const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');

const ws = (weights: number[]) => weights.map((weight) => ({ weight, reps: 5, rir: 4 }));

const mkPlan = (id: string, discipline: string, bench: number): CombatPlan =>
  ({
    id,
    discipline,
    inputSnapshot: { workMax: { bench }, workMaxByExercise: { bench_bar: bench } },
  }) as any;

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {}
  cleanup();
});

describe('PRO-4: пустые повторы запрещены', () => {
  it('reps: пустая/пробельная строка — ошибка, число/диапазон — ок', () => {
    expect(validateExPatch({ reps: '' })).toBe('Повторы: введите число или диапазон');
    expect(validateExPatch({ reps: '   ' })).toBe('Повторы: введите число или диапазон');
    expect(validateExPatch({ reps: '8' })).toBeNull();
    expect(validateExPatch({ reps: '20с' })).toBeNull();
    expect(validateExPatch({})).toBeNull();
  });
});

describe('PRO-4: разминка следует за рабочим весом', () => {
  it('100→60: каждый сет ≤60 и ≥20, первый < последнего, монотонно', () => {
    const out = rescaleWarmup(100, 60, ws([40, 60, 75, 85]));
    expect(out).not.toBeNull();
    expect(out!.map((s) => s.weight)).toEqual([25, 35, 45, 50]);
    expect(out!.every((s) => s.weight <= 60 && s.weight >= 20)).toBe(true);
    expect(out![0].weight).toBeLessThan(out![out!.length - 1].weight);
    for (let i = 1; i < out!.length; i++) expect(out![i].weight).toBeGreaterThanOrEqual(out![i - 1].weight);
    // прочие поля сета не теряются
    expect(out![0]).toMatchObject({ reps: 5, rir: 4 });
  });

  it('нет базы для пересчёта (oldWeight ≤0, пустая разминка) → null (не трогать)', () => {
    expect(rescaleWarmup(0, 60, ws([40, 60]))).toBeNull();
    expect(rescaleWarmup(100, 60, [])).toBeNull();
    expect(rescaleWarmup(100, 60, null)).toBeNull();
  });
});

describe('PRO-4: пересбор берёт веса своей конфигурации', () => {
  const A = mkPlan('plan_a', 'mma', 100);
  const B = mkPlan('plan_b', 'mma', 70);

  it('A/B одной дисциплины: пересбор A возвращает веса A, не B', () => {
    const map = { hash_a: 'plan_a', hash_b: 'plan_b' };
    const base = resolveMesocycleBase([B, A], 'hash_a', { discipline: 'mma' } as any, 'hash_b', map);
    expect(base).toBe(A);
    expect((base!.inputSnapshot as any).workMax).toEqual({ bench: 100 });
    expect((base!.inputSnapshot as any).workMaxByExercise).toEqual({ bench_bar: 100 });
  });

  it('кросс-дисциплина веса не переносит', () => {
    const box = mkPlan('plan_box', 'boxing', 60);
    const map = { hash_box: 'plan_box' };
    expect(resolveMesocycleBase([box], 'hash_box', { discipline: 'mma' } as any, null, map)).toBeNull();
  });

  it('legacy-фолбэк: старый lastHash === hash и последний план той же дисциплины', () => {
    expect(resolveMesocycleBase([A], 'h', { discipline: 'mma' } as any, 'h', {})).toBe(A);
    expect(resolveMesocycleBase([A], 'h', { discipline: 'boxing' } as any, 'h', {})).toBeNull();
    expect(resolveMesocycleBase([A], 'h', { discipline: 'mma' } as any, 'other', {})).toBeNull();
  });

  it('recordMesoPlan: кап 10 и LRU-перестановка', () => {
    let map: Record<string, string> = {};
    for (let i = 0; i < COMBAT_MESO_MAP_CAP + 3; i++) map = recordMesoPlan(map, `h${i}`, `p${i}`);
    expect(Object.keys(map)).toHaveLength(COMBAT_MESO_MAP_CAP);
    expect(map.h0).toBeUndefined();
    const refreshed = recordMesoPlan(map, 'h5', 'p5_new');
    expect(refreshed.h5).toBe('p5_new');
    expect(Object.keys(refreshed)).toHaveLength(COMBAT_MESO_MAP_CAP);
  });
});

describe('PRO-4: source-guard конструктора и карточки интелиджа', () => {
  const src = read('src/ui/screens/combat/CombatConstructor.tsx');
  const intel = read('src/ui/screens/combat/cb-camp-intel.tsx');

  it('мезо: карта hash→planId вместо «последнего плана»', () => {
    expect(src).toContain('resolveMesocycleBase(plans, mesoHash, input');
    expect(src).toContain('recordMesoPlan(loadMesoMap(), mesoHash, p.id)');
    expect(src).toContain('saveMesoMap(');
  });

  it('разминка пересчитывается и в updateEx, и в swapEx', () => {
    const calls = src.match(/rescaleWarmup\(/g) || [];
    expect(calls.length).toBeGreaterThanOrEqual(2);
  });

  it('кондиция: в UI есть alactic и lactic', () => {
    expect(src).toContain("id: 'alactic'");
    expect(src).toContain("id: 'lactic'");
    expect(src).toContain('Алактатная');
    expect(src).toContain('Лактатная');
  });

  it('год: история фильтруется по startDate, бой без старта отклоняется', () => {
    expect(src).toContain('histSafe');
    expect(src).toContain('autoAnnualWithFightTaper(histSafe.length ? histSafe : hist)');
    expect(src).toContain('Сначала укажите дату старта плана');
  });

  it('баннер весогонки получает planWeeks', () => {
    expect(intel).toContain('weightCutSafetyBanner(wc ?? null, snap?.bodyweightKg, snap?.sex, plan?.weeks)');
  });

  it('review P1: loadCombatPlanIntoEditor возвращает fightSim, инвентарь и тест-персист', () => {
    expect(src).toContain('setFightSim((p as any)?.inputSnapshot?.fightSim === true)');
    expect(src).toContain('normalizeCombatInventory(snap.equipmentInventory)');
    expect(src).toContain('hydrateTestPersistenceFromPlan(p)');
  });

  it('review P1: повторный авто-делод не назначается в пределах 3 недель', () => {
    expect(src).toContain('autoDeloadAppliedWeek');
    expect(src).toContain('nextWeek <= prevAuto + 3');
  });
});

describe('PRO-4: DOM — бой без старта плана не добавляется', () => {
  it('пустой старт → сообщение, соревнование не создано', () => {
    saveAnnualCB(buildAnnualATR('mma', 12, null));
    render(<CombatConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '3 Вне зала' }));
    const dates = Array.from(document.querySelectorAll('input[type="date"]')) as HTMLInputElement[];
    // на шаге «Вне зала» два date: дата боя и старт плана (последний — старт)
    expect(dates.length).toBeGreaterThanOrEqual(2);
    fireEvent.change(dates[dates.length - 1], { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '📤 Экспорт' }));
    fireEvent.change(screen.getByPlaceholderText('Название боя'), { target: { value: 'Кубок' } });
    const compDate = document.querySelector('.cb-plan-annual input[type="date"]') as HTMLInputElement;
    expect(compDate).toBeTruthy();
    fireEvent.change(compDate, { target: { value: '2027-03-01' } });
    fireEvent.click(screen.getByRole('button', { name: '+ Бой' }));
    expect(document.body.textContent).toContain('Сначала укажите дату старта плана');
    expect(loadAnnualCB()!.competitions).toHaveLength(0);
  }, 30000);
});
