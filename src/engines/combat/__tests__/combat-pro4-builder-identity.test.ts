/**
 * combat-pro4-builder-identity.test.ts — PRO-4: сборка не врёт о себе.
 *
 * Закрывает четыре измеренных дефекта конструктора:
 *  1. `combatPlanId` хэшировал 23 поля и не видел внешнюю/спарринг-нагрузку, ACWR,
 *     HRV, травмы, опции протокола весогонки, PED-дозы, длительность боя — две
 *     материально разные сборки получали ОДИН id, а `saveCombatPlan` заменяет
 *     запись по id → история тихо терялась. Плюс порядок ключей в workMaxByExercise
 *     менял id (ложное различие).
 *  2. Режим кондиции `auto|aerobic` был мёртвым: билдер проверял только `!== 'off'`,
 *     `aerobic` ничего не менял, а alactic/lactic из типа вообще не доезжали.
 *  3. Тепловой блок ленты лагеря читал `heatSessions*`, которых билдер не писал.
 *  4. `inputSnapshot` тащил дневниковые кэши (`diaryTrendCB`, `diaryLastResultIndex`)
 *     в каждую сохранённую запись.
 *  5. Предупреждения аудита весогонки (темп >1%/нед) терялись: `validateWeightCutProtocol`
 *     отдаёт только errors.
 *  6. Снимок плана писался без `version` (версия появлялась только при чтении из storage).
 */
import { describe, it, expect } from 'vitest';
import { buildCombatPlan, combatPlanId } from '../combat-builder.engine';
import { buildWeightCutProtocol } from '../combat-weight-cut.engine';
import {
  conditioningModeNotes,
  conditioningSessionsForWeek,
  type ConditioningSession,
} from '../combat-conditioning.engine';
import { conditioningSetCost } from '../combat-budget-constants';
import type { CombatInput } from '../combat.types';

const base: CombatInput = {
  discipline: 'mma',
  goal: 'power',
  level: 'intermediate',
  weeks: 6,
  daysPerWeek: 3,
  bodyweight: 80,
  startDate: '2026-01-05',
  conditioningMode: 'auto',
} as CombatInput;

const build = (over: Partial<CombatInput> = {}) => buildCombatPlan({ ...base, ...over } as CombatInput);
const allCond = (sessions: ConditioningSession[][]) => sessions.flat();

describe('PRO-4.1 — id различает материально разные сборки (тихая потеря истории)', () => {
  it('только sparringLoad.hardSparSessions 0 vs 3 → разные id', () => {
    const spar0 = build({ sparringLoad: { hardSparSessions: 0, techSparSessions: 0, wrestlingSessions: 0 } as any });
    const spar3 = build({ sparringLoad: { hardSparSessions: 3, techSparSessions: 0, wrestlingSessions: 0 } as any });
    // было: оба cb_19afrcx (outsideLoad/sparringLoad не входили в хэш)
    expect(spar0.id).not.toBe(spar3.id);
  });

  it('только acwr.zone → разные id', () => {
    const ok = build({ acwr: { ratio: 1.1, zone: 'optimal' } as any });
    const danger = build({ acwr: { ratio: 1.1, zone: 'dangerous' } as any });
    // было: один id — zone влияет на RIR/объём, но не на id
    expect(ok.id).not.toBe(danger.id);
  });

  it('только weightCutProtocol.waterMode → разные id', () => {
    const loadCut = buildWeightCutProtocol(5, { startWeightKg: 80 })!;
    const stable = build({
      goal: 'weight_cut',
      weeks: 8,
      weightCutKg: 5,
      weightCutProtocol: { ...loadCut, waterMode: 'stable' } as any,
    });
    const load = build({ goal: 'weight_cut', weeks: 8, weightCutKg: 5, weightCutProtocol: loadCut as any });
    expect(loadCut.waterMode).toBe('load_cut');
    // было: оба cb_1ow3tbb
    expect(stable.id).not.toBe(load.id);
  });

  it('идентичный вход → один id (детерминизм не сломан)', () => {
    expect(build().id).toBe(build().id);
    expect(combatPlanId({ discipline: 'mma', weeks: 6 })).toBe(combatPlanId({ discipline: 'mma', weeks: 6 }));
  });

  it('порядок ключей в workMaxByExercise не меняет id', () => {
    const ab = build({ workMaxByExercise: { bench_bar: 100, squat: 150 } as any });
    const ba = build({ workMaxByExercise: { squat: 150, bench_bar: 100 } as any });
    // было: разные id (JSON.stringify сохранял порядок вставки) — ложное различие
    expect(ab.id).toBe(ba.id);
  });
});

describe('PRO-4.2 — режим кондиции реально фильтрует модальности', () => {
  it('auto vs aerobic: разные наборы, в aerobic нет alactic/lactic', () => {
    const auto = build({ conditioningMode: 'auto' });
    const aerobic = build({ conditioningMode: 'aerobic' });
    const autoMods = new Set(allCond(auto.conditioning!.sessions).map((s) => s.modality));
    const aerMods = new Set(allCond(aerobic.conditioning!.sessions).map((s) => s.modality));
    expect(autoMods.size).toBeGreaterThan(0);
    // было: aerobic давал тот же набор, что auto (alactic + aerobic)
    expect(aerMods.has('alactic')).toBe(false);
    expect(aerMods.has('lactic')).toBe(false);
    expect([...aerMods].every((m) => m === 'aerobic')).toBe(true);
    expect(autoMods.has('alactic')).toBe(true);
  });

  it('alactic: только alactic, aerobic нет', () => {
    const plan = build({ conditioningMode: 'alactic' });
    const mods = new Set(allCond(plan.conditioning!.sessions).map((s) => s.modality));
    expect(mods.size).toBeGreaterThan(0);
    expect([...mods]).toEqual(['alactic']);
  });

  it('off: пусто и в плане, и в самой функции (вызывающий не единственный страж)', () => {
    const plan = build({ conditioningMode: 'off' });
    expect(plan.conditioning).toBeNull();
    expect(conditioningSessionsForWeek(1, 'accumulation', 'power', 0, 'off')).toEqual([]);
  });

  it('стоимость aerobic-режима не больше auto (бюджет не съедается сильнее)', () => {
    for (const phase of ['accumulation', 'transmutation', 'deload'] as const) {
      const auto = conditioningSessionsForWeek(1, phase, 'power', 0, 'auto');
      const aer = conditioningSessionsForWeek(1, phase, 'power', 0, 'aerobic');
      expect(conditioningSetCost(aer), phase).toBeLessThanOrEqual(conditioningSetCost(auto));
      expect(
        aer.every((s) => s.modality === 'aerobic'),
        phase,
      ).toBe(true);
    }
  });

  it('undefined = auto байт-в-байт (старые вызовы не поменяли поведение)', () => {
    for (const phase of ['accumulation', 'power', 'deload', 'taper'] as const) {
      expect(conditioningSessionsForWeek(2, phase, 'power', 2)).toEqual(
        conditioningSessionsForWeek(2, phase, 'power', 2, 'auto'),
      );
    }
  });

  it('aerobic не ломает тапер/делод: в этих фазах автоплан и так аэробный — сессии совпадают', () => {
    // множители TAPER_DELOAD/TAPER_COND применяются после фильтра — проверяем,
    // что режим не «съел» запланированное снижение объёма
    for (const [week, phase] of [
      [4, 'deload'],
      [6, 'taper'],
    ] as const) {
      expect(conditioningSessionsForWeek(week, phase, 'power', 0, 'aerobic')).toEqual(
        conditioningSessionsForWeek(week, phase, 'power', 0, 'auto'),
      );
    }
  });

  it('бюджет и предупреждения не падают: aerobic-план собирается, бюджетных warning не больше', () => {
    const auto = build({ conditioningMode: 'auto' });
    const aerobic = build({ conditioningMode: 'aerobic' });
    expect(Array.isArray(aerobic.validation?.warnings)).toBe(true);
    const budgetWarns = (p: typeof auto) =>
      (p.validation?.warnings || []).filter((w) => w.includes('> бюджета')).length;
    expect(budgetWarns(aerobic)).toBeLessThanOrEqual(budgetWarns(auto));
  });

  it('честная строка, если в фазе нет выбранной модальности (без выдуманных чисел)', () => {
    // camp: база — alactic+lactic, аэроба в фазах нет вовсе
    const notes = conditioningModeNotes('camp', ['accumulation', 'deload'], 0, 'aerobic');
    expect(notes.length).toBe(2);
    for (const n of notes) expect(n).toMatch(/режим aerobic: в фазе \w+ нет подходящей модальности/);
    const plan = build({ goal: 'camp', conditioningMode: 'aerobic' });
    expect(plan.rationale.some((r) => r.includes('режим aerobic') && r.includes('нет подходящей модальности'))).toBe(
      true,
    );
  });
});

describe('PRO-4.3 — тепловой блок ленты лагеря получает данные', () => {
  it('heatSessions/heatSessionsCount пишутся в снимок из протокола', () => {
    const proto = buildWeightCutProtocol(5, { startWeightKg: 80 })!;
    expect(proto.heatSessions).toBe(true);
    const plan = build({ goal: 'weight_cut', weeks: 8, weightCutKg: 5, weightCutProtocol: proto as any });
    const snap = plan.inputSnapshot as any;
    expect(snap.heatSessions).toBe(true);
    // 3 — «15–20′ ×3/нед» из протокола, не число выполненных сессий
    expect(snap.heatSessionsCount).toBe(3);
  });

  it('без тепловых сессий — false/0 (лента не покажет пустой блок)', () => {
    const proto = buildWeightCutProtocol(5, { startWeightKg: 80, heatSessions: false })!;
    const plan = build({ goal: 'weight_cut', weeks: 8, weightCutKg: 5, weightCutProtocol: proto as any });
    const snap = plan.inputSnapshot as any;
    expect(snap.heatSessions).toBe(false);
    expect(snap.heatSessionsCount).toBe(0);
  });
});

describe('PRO-4.4 — дневниковые кэши не попадают в сохранённый план', () => {
  it('в inputSnapshot нет diaryTrendCB/diaryLastResultIndex', () => {
    const plan = build({
      diaryTrendCB: [{ group: 'legs', changePct: 2 }],
      diaryLastResultIndex: { squat: { e1rm: 150 } },
    } as any);
    const snap = plan.inputSnapshot as any;
    expect('diaryTrendCB' in snap).toBe(false);
    expect('diaryLastResultIndex' in snap).toBe(false);
    expect(JSON.stringify(snap)).not.toContain('diaryTrendCB');
  });

  it('на саму сборку кэши не влияют: weeksData совпадает JSON', () => {
    const without = build();
    const withDiary = build({
      diaryTrendCB: [{ group: 'legs', changePct: 2 }],
      diaryLastResultIndex: { squat: { e1rm: 150 } },
    } as any);
    expect(JSON.stringify(withDiary.weeksData)).toBe(JSON.stringify(without.weeksData));
  });
});

describe('PRO-4.5 — warnings аудита весогонки доезжают до плана', () => {
  it('5кг/6нед при 80кг: errors пуст, warnings говорит про темп и короткий план', () => {
    const proto = buildWeightCutProtocol(5, { startWeightKg: 80 })!;
    expect(proto.weeksOut).toBe(8);
    const plan = build({ goal: 'weight_cut', weeks: 6, weightCutKg: 5, weightCutProtocol: proto as any });
    expect(plan.validation?.errors).toEqual([]);
    const warnings = plan.validation?.warnings || [];
    expect(warnings.some((w) => w.includes('короче протокола'))).toBe(true);
    expect(warnings.some((w) => w.includes('% массы/нед'))).toBe(true);
  });
});

describe('PRO-4.6 — версия плана пишется сразу, а не при чтении из storage', () => {
  it('buildCombatPlan(...).version === 3 (цель миграции combat-storage)', () => {
    expect(build().version).toBe(3);
  });
});
