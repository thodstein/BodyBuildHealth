/**
 * combat-replan.test.ts — C-P1-6: пересборка остатка цикла единоборств.
 * Прожитые недели (< fromWeek) неприкосновенны (JSON-equal), остаток строится
 * движком заново, перенумеровывается и валидируется.
 */
import { describe, it, expect } from 'vitest';
import { buildCombatPlan, validateCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { replanCombatRemainder } from '../combat-replan';
import { injectCombatTestWeek, planCombatTestWeeks } from '../combat-test-week';
import { localIsoDate } from '../../../core/local-date';
import type { CombatInput, CombatPlan, CombatWeek } from '../combat.types';

function makePlan(extra: Partial<CombatInput> = {}): CombatPlan {
  const input: CombatInput = {
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 6,
    daysPerWeek: 3,
    periodizationModel: 'linear',
    startDate: '2026-01-05',
    ...extra,
  };
  return finalizeCombatPlan(buildCombatPlan(input));
}

const j = (v: unknown) => JSON.stringify(v);

describe('combat-replan · пересборка остатка', () => {
  it('6 нед, fromWeek 3: недели 1–2 идентичны, 3–6 пересобраны и перенумерованы', () => {
    const plan = makePlan({ goal: 'power' });
    plan.source = { kind: 'ready_template', templateId: 'cb-box-base-8', mode: 'faithful', notes: ['шаблон'] };
    const before = j(plan);
    const res = replanCombatRemainder(plan, { fromWeek: 3, patch: { goal: 'maintenance' } });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const out = res.plan;

    expect(out.weeks).toBe(6);
    expect(out.weeksData).toHaveLength(6);
    expect(out.weeksData.map((w) => w.week)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(j(out.weeksData.slice(0, 2))).toBe(j(plan.weeksData.slice(0, 2)));
    expect(j(out.weeksData.slice(2))).not.toBe(j(plan.weeksData.slice(2)));

    for (const wk of out.weeksData.slice(2)) {
      for (const sess of wk.sessions) expect(sess.week).toBe(wk.week);
    }
    expect(out.weeksData[2].sessions.every((s) => s.week === 3)).toBe(true);
    expect(out.weeksData[5].sessions.every((s) => s.week === 6)).toBe(true);

    expect(out.rationale[0]).toBe('Остаток пересобран с недели 3 (недели 1..2 сохранены)');
    expect(out.rationale.length).toBeGreaterThan(1);
    expect(out.inputSnapshot?.goal).toBe('maintenance');
    expect(out.inputSnapshot?.weeks).toBe(6);
    expect(out.inputSnapshot?.startDate).toBe('2026-01-05');
    expect(out.source).toEqual(plan.source);
    expect(out.source).not.toBe(plan.source);
    expect(out.id).not.toBe(plan.id);

    expect(out.validation?.ok).toBe(true);
    expect(validateCombatPlan(out).ok).toBe(true);
    expect(validateCombatPlan(out).errors).toEqual([]);
    expect(j(out)).not.toContain('NaN');
    expect(j(out)).not.toContain('undefined');

    // Исходный план не мутирован.
    expect(j(plan)).toBe(before);
  });

  it('fromWeek по умолчанию 2: неделя 1 заморожена; без startDate дата не выдумывается', () => {
    const plan = makePlan({ startDate: undefined });
    const res = replanCombatRemainder(plan);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const out = res.plan;
    expect(out.weeks).toBe(6);
    expect(j(out.weeksData.slice(0, 1))).toBe(j(plan.weeksData.slice(0, 1)));
    expect(out.weeksData.map((w) => w.week)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(out.rationale[0]).toBe('Остаток пересобран с недели 2 (недели 1..1 сохранены)');
    expect(out.inputSnapshot && 'startDate' in out.inputSnapshot).toBe(false);
    expect(out.validation?.ok).toBe(true);
  });

  it('fromWeek = последняя неделя (остаток 1 нед) и fromWeek = 1 (полная пересборка)', () => {
    const plan = makePlan();
    const last = replanCombatRemainder(plan, { fromWeek: 6 });
    expect(last.ok).toBe(true);
    if (last.ok) {
      expect(last.plan.weeks).toBe(6);
      expect(last.plan.weeksData).toHaveLength(6);
      expect(last.plan.weeksData[5].week).toBe(6);
      expect(last.plan.weeksData[5].sessions.every((s) => s.week === 6)).toBe(true);
      expect(j(last.plan.weeksData.slice(0, 5))).toBe(j(plan.weeksData.slice(0, 5)));
      expect(last.plan.validation?.ok).toBe(true);
    }

    const all = replanCombatRemainder(plan, { fromWeek: 1 });
    expect(all.ok).toBe(true);
    if (all.ok) {
      expect(all.plan.weeks).toBe(6);
      expect(all.plan.weeksData).toHaveLength(6);
      expect(all.plan.weeksData.map((w) => w.week)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(all.plan.rationale[0]).toContain('с недели 1');
      expect(all.plan.validation?.ok).toBe(true);
    }
  });

  it('source: без sourceTemplate в патче сохраняется исходный; с sourceTemplate — источник пересборки', () => {
    const plan = makePlan();
    plan.source = { kind: 'data', mode: 'faithful', notes: ['исходный'] };
    const kept = replanCombatRemainder(plan, { fromWeek: 2, patch: { goal: 'endurance' } });
    expect(kept.ok).toBe(true);
    if (kept.ok) expect(kept.plan.source).toEqual(plan.source);

    const swapped = replanCombatRemainder(plan, {
      fromWeek: 2,
      patch: {
        sourceTemplate: { id: 'cb-box-base-8', mode: 'adapted', notes: ['адаптация'] },
      },
    });
    expect(swapped.ok).toBe(true);
    if (swapped.ok) {
      expect(swapped.plan.source?.templateId).toBe('cb-box-base-8');
      expect(swapped.plan.source?.mode).toBe('adapted');
    }

    // Явный falsy sourceTemplate (ручная правка сняла провенанс) очищает источник.
    const cleared = replanCombatRemainder(plan, { fromWeek: 2, patch: { sourceTemplate: undefined } });
    expect(cleared.ok).toBe(true);
    if (cleared.ok) expect(cleared.plan.source).toBeUndefined();
  });

  it('opts.startDate переопределяет якорь старта в снимке', () => {
    const plan = makePlan();
    const res = replanCombatRemainder(plan, { fromWeek: 2, startDate: '2026-02-02' });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.plan.inputSnapshot?.startDate).toBe('2026-02-02');
      expect(res.plan.validation?.ok).toBe(true);
    }
  });

  it('недельные входы: autoDeloadWeek/travelWeeks < fromWeek отбрасываются, >= fromWeek маппятся', () => {
    // autoDeloadWeek=2 (не 3): при 8-нед linear Н3 соседствует с натуральным делодом Н4 и билдер её не применяет.
    const plan = makePlan({ weeks: 8, autoDeloadWeek: 2, travelWeeks: [4] });
    expect(plan.inputSnapshot?.autoDeloadWeek).toBe(2);
    expect(plan.weeksData[1].deload).toBe(true);

    const res = replanCombatRemainder(plan, { fromWeek: 5 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const out = res.plan;
    // Остаток 5..8: старый авто-делод Н2 и отель Н4 не переезжают в остаток.
    expect(out.weeksData.slice(4).every((w) => !w.deload)).toBe(true);
    expect(out.rationale.some((r) => r.startsWith('Авто-делод'))).toBe(false);
    expect(out.rationale.some((r) => r.includes('Отель-недели'))).toBe(false);
    expect(j(out.weeksData.slice(0, 4))).toBe(j(plan.weeksData.slice(0, 4)));
    expect(out.validation?.ok).toBe(true);

    // autoDeloadWeek 2 при fromWeek=2 → остаток Н1 = полная Н2 (один делод, не два).
    const mapped = replanCombatRemainder(plan, { fromWeek: 2 });
    expect(mapped.ok).toBe(true);
    if (!mapped.ok) return;
    expect(mapped.plan.rationale.filter((r) => r.includes('Авто-делод')).length).toBe(1);
    expect(mapped.plan.rationale.some((r) => r.includes('Авто-делод нед 2'))).toBe(true);
    expect(mapped.plan.inputSnapshot?.autoDeloadWeek).toBe(2);
    expect(mapped.plan.weeksData[1].week).toBe(2);
    expect(mapped.plan.weeksData[1].deload).toBe(true);
  });

  it('travelWeeks >= fromWeek маппится в координаты остатка (полная Н6 → остаток Н2)', () => {
    const plan = makePlan({ weeks: 8, travelWeeks: [6] });
    const res = replanCombatRemainder(plan, { fromWeek: 5 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const out = res.plan;
    expect(out.rationale.some((r) => r.includes('Отель-недели: 6'))).toBe(true);
    expect(out.inputSnapshot?.travelWeeks).toEqual([6]);
    expect(out.validation?.ok).toBe(true);
  });

  it('testWeekEvery=4, fromWeek=3: offset сохраняет исходную каденцию (остаток Н2 = полная Н4)', () => {
    expect(planCombatTestWeeks(16, 8)).toEqual([8, 16]);
    expect(planCombatTestWeeks(6, 4, 0)).toEqual([4]);
    expect(planCombatTestWeeks(6, 4, 2)).toEqual([2, 6]);

    const plan = makePlan({ weeks: 8, testWeekEvery: 4 });
    const res = replanCombatRemainder(plan, { fromWeek: 3 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.inputSnapshot?.testWeekEvery).toBe(4);
    expect('testWeekOffset' in (res.plan.inputSnapshot as any)).toBe(false);
    // Остаток 6 нед, offset=(3-1)%4=2 → целевые недели 2 и 6 (Н2 = полная Н4).
    const remainderOffset = (((3 - 1) % 4) + 4) % 4;
    expect(planCombatTestWeeks(6, 4, remainderOffset)).toEqual([2, 6]);

    // Синтетический остаток: с offset 2 тест попадает в Н2 (полная Н4), без offset — в Н4.
    const mkWeek = (week: number, deload = false): CombatWeek => ({
      week,
      phase: deload ? 'deload' : 'power',
      deload,
      sessions: [
        {
          day: 1,
          week,
          sessionTag: 'full_power',
          character: 'тяж',
          exercises: [
            {
              id: 'bench_bar',
              name: 'Жим лёжа',
              group: 'chest',
              pattern: 'horizontal_push',
              role: 'primary',
              character: 'тяж',
              sets: 2,
              reps: '5',
              rir: 2,
              weight: 60,
              workSets: [
                { reps: 5, rir: 2, weight: 60 },
                { reps: 5, rir: 2, weight: 60 },
              ],
            },
          ],
        },
      ],
    });
    const makeRemainder = (): CombatPlan =>
      ({
        id: 'cb_replan_test_week',
        discipline: 'mma',
        goal: 'power',
        level: 'intermediate',
        weeks: 6,
        patternId: 'test',
        weeksData: [mkWeek(1), mkWeek(2, true), mkWeek(3), mkWeek(4, true), mkWeek(5), mkWeek(6)],
        rationale: [],
        inputSnapshot: {
          discipline: 'mma',
          goal: 'power',
          level: 'intermediate',
          weeks: 6,
          daysPerWeek: 3,
        },
      }) as any;
    const withOffset = makeRemainder();
    const injOffset = injectCombatTestWeek(withOffset, 4, 2);
    expect(injOffset.applied).toBeGreaterThan(0);
    expect(withOffset.weeksData[1].testWeek).toBe(true);
    expect(withOffset.weeksData[1].sessions.some((s) => s.sessionTag === 'test')).toBe(true);

    const withoutOffset = makeRemainder();
    injectCombatTestWeek(withoutOffset, 4, 0);
    expect(withoutOffset.weeksData[1].testWeek).not.toBe(true);
    expect(withoutOffset.weeksData[3].testWeek).toBe(true);
  });

  it('impactLoad.perWeek и conditioning.sessions собираются на полную длину (префикс заморожен)', () => {
    const plan = makePlan({ weeks: 8 });
    expect(plan.conditioning?.sessions?.length).toBe(8);
    expect(plan.impactLoad?.perWeek?.length).toBe(8);
    const res = replanCombatRemainder(plan, { fromWeek: 5 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const out = res.plan;
    expect(out.weeks).toBe(8);
    expect(out.conditioning?.weeks).toBe(8);
    expect(out.conditioning?.sessions?.length).toBe(8);
    expect(j(out.conditioning!.sessions.slice(0, 4))).toBe(j(plan.conditioning!.sessions.slice(0, 4)));
    expect(out.impactLoad?.perWeek?.length).toBe(8);
    expect(out.impactLoad!.perWeek.slice(0, 4)).toEqual(plan.impactLoad!.perWeek.slice(0, 4));
    expect(out.impactLoad!.plyoSets).toBe(out.impactLoad!.perWeek.reduce((s, n) => s + n, 0));
    expect(out.validation?.ok).toBe(true);
  });

  it('координаты rationale/warnings: нед 1 → нед 5, длина плана 8 нед, тест-неделя НN', () => {
    const plan = makePlan({ weeks: 8, testWeekEvery: 4 });
    const res = replanCombatRemainder(plan, {
      fromWeek: 5,
      patch: { autoDeloadWeek: 5, deloadType: 'full_rest', travelWeeks: [6] },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const out = res.plan;
    expect(out.rationale.some((r) => r.startsWith('Авто-делод нед 5:'))).toBe(true);
    expect(out.rationale.some((r) => r.startsWith('Авто-делод нед 1:'))).toBe(false);
    expect(out.rationale.some((r) => r.includes('Отель-недели: 6'))).toBe(true);
    expect(out.rationale.some((r) => r.includes('Отель-недели: 2'))).toBe(false);
    expect(out.rationale.some((r) => r.includes('· 8 нед ·'))).toBe(true);
    expect(out.rationale.some((r) => r.includes('· 4 нед ·'))).toBe(false);
    // Тестовая неделя остатка Н3 = полная Н7 (хозяин теста выбирается движком).
    expect(out.rationale.some((r) => r.includes('Тестовая неделя Н7'))).toBe(true);
    expect(out.rationale.some((r) => r.includes('Тестовая неделя Н3'))).toBe(false);
    // Предупреждения по неделям остатка тоже в полных координатах.
    const warnings = out.validation?.warnings || [];
    expect(warnings.some((w) => w.startsWith('Нед 1'))).toBe(false);
    expect(out.rationale.some((r) => r.includes('Нед 1'))).toBe(false);
    expect(warnings.some((w) => w.startsWith('Нед 5'))).toBe(true);
    expect(out.validation?.ok).toBe(true);
  });

  it('снимок: travelWeeks — union замороженного префикса и обратно смапленного остатка; прошлый патч отбрасывается', () => {
    const plan = makePlan({ weeks: 8, travelWeeks: [2] });
    const res = replanCombatRemainder(plan, { fromWeek: 5, patch: { travelWeeks: [2, 6] } });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.inputSnapshot?.travelWeeks).toEqual([2, 6]);
    expect(res.plan.rationale.some((r) => r.includes('Отель-недели: 6'))).toBe(true);

    const plain = makePlan({ weeks: 8 });
    const res2 = replanCombatRemainder(plain, { fromWeek: 5, patch: { travelWeeks: [2, 6] } });
    expect(res2.ok).toBe(true);
    if (!res2.ok) return;
    // Патч прошлой недели 2 не попадает в снимок без замороженного префикса.
    expect(res2.plan.inputSnapshot?.travelWeeks).toEqual([6]);
  });

  it('снимок: autoDeloadWeek прошлой недели отбрасывается, будущей — маппится обратно', () => {
    const plan = makePlan({ weeks: 8, autoDeloadWeek: 2 });
    expect(plan.inputSnapshot?.autoDeloadWeek).toBe(2);
    const past = replanCombatRemainder(plan, { fromWeek: 5, patch: { autoDeloadWeek: 2 } });
    expect(past.ok).toBe(true);
    if (!past.ok) return;
    expect(past.plan.inputSnapshot?.autoDeloadWeek).toBeUndefined();

    const future = replanCombatRemainder(plan, { fromWeek: 5, patch: { autoDeloadWeek: 5 } });
    expect(future.ok).toBe(true);
    if (!future.ok) return;
    expect(future.plan.inputSnapshot?.autoDeloadWeek).toBe(5);
    expect(future.plan.rationale.some((r) => r.startsWith('Авто-делод нед 5:'))).toBe(true);
  });

  it('readiness: чек-ин не переносится в остаток и не режет его второй раз', () => {
    const today = localIsoDate();
    const red = {
      date: today,
      sleepHours: 4,
      soreness010: 8,
      energy010: 2,
      stress010: 8,
    };
    const planWith = makePlan({ weeks: 8, startDate: today, readiness: red });
    const planWithout = makePlan({ weeks: 8, startDate: today });
    expect(planWith.readinessApplied).toBe(true);
    expect(planWith.inputSnapshot?.readiness).toBeTruthy();

    const withRes = replanCombatRemainder(planWith, { fromWeek: 2 });
    const withoutRes = replanCombatRemainder(planWithout, { fromWeek: 2 });
    expect(withRes.ok).toBe(true);
    expect(withoutRes.ok).toBe(true);
    if (!withRes.ok || !withoutRes.ok) return;
    const out = withRes.plan;
    expect(out.inputSnapshot?.readiness).toBeUndefined();
    expect(out.rationale.some((r) => r.startsWith('Готовность:'))).toBe(false);
    expect(j(out.weeksData.slice(1))).toBe(j(withoutRes.plan.weeksData.slice(1)));
  });

  it('start/finish: будущий старт → fromWeek 1; завершённый → честная ошибка; явный fromWeek — override', () => {
    const future = makePlan({ weeks: 6, startDate: '2099-01-01' });
    const res = replanCombatRemainder(future, { today: '2026-12-23', patch: { goal: 'maintenance' } });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.rationale[0]).toContain('с недели 1');
    expect(res.plan.rationale[0]).toContain('сохранённых недель нет');
    expect(res.plan.weeksData).toHaveLength(6);
    expect(j(res.plan.weeksData[0])).not.toBe(j(future.weeksData[0]));
    expect(res.plan.inputSnapshot?.startDate).toBe('2099-01-01');
    expect(res.plan.inputSnapshot?.goal).toBe('maintenance');

    const finished = makePlan({ weeks: 4, startDate: '2026-01-05' });
    const done = replanCombatRemainder(finished, { today: '2026-02-02' });
    expect(done.ok).toBe(false);
    if (!done.ok) expect(done.error).toBe('План уже завершён — пересобирать остаток нечего');

    // Явный fromWeek остаётся доступен (тесты/ручной вызов) даже для завершённого плана.
    const explicit = replanCombatRemainder(finished, { fromWeek: 2, today: '2026-02-10' });
    expect(explicit.ok).toBe(true);
    if (explicit.ok) expect(explicit.plan.rationale[0]).toContain('с недели 2');

    // Последняя неделя ещё идёт, но остатка нет — no-op/ошибка.
    const lastWeek = replanCombatRemainder(finished, { today: '2026-01-27' });
    expect(lastWeek.ok).toBe(false);
    if (!lastWeek.ok) expect(lastWeek.error.length).toBeGreaterThan(0);

    // В день старта текущая неделя (1) сохраняется → fromWeek 2.
    const atStart = replanCombatRemainder(finished, { today: '2026-01-05' });
    expect(atStart.ok).toBe(true);
    if (atStart.ok) expect(atStart.plan.rationale[0]).toContain('с недели 2');
  });

  it('ошибки: битый план, нет снимка, невалидный fromWeek', () => {
    const plan = makePlan();
    expect(replanCombatRemainder(null as any).ok).toBe(false);
    expect(replanCombatRemainder({ id: 'x' } as any).ok).toBe(false);

    const noSnap = { ...plan, inputSnapshot: undefined } as any;
    const rNoSnap = replanCombatRemainder(noSnap);
    expect(rNoSnap.ok).toBe(false);
    if (!rNoSnap.ok) expect(rNoSnap.error).toContain('снимк');

    const emptySnap = { ...plan, inputSnapshot: {} } as any;
    expect(replanCombatRemainder(emptySnap).ok).toBe(false);

    for (const fromWeek of [0, -1, 2.5, 7, NaN]) {
      const r = replanCombatRemainder(plan, { fromWeek });
      expect(r.ok, String(fromWeek)).toBe(false);
      if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
    }
    const mismatch = { ...plan, weeks: 5 } as any;
    expect(replanCombatRemainder(mismatch).ok).toBe(false);
  });
});
