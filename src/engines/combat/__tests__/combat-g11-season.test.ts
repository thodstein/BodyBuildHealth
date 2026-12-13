/**
 * combat-g11-season.test.ts — G11: режим «в сезоне» (между боями) и переходная
 * неделя после боя.
 *
 * Контракт:
 *  1) in_season: 1–2 зальные сессии/нед, объём ≤40% недельного бюджета, БЕЗ
 *     делода/тапера, вес рабочих недель (никакого выдуманного снижения), RIR
 *     тяжёлых ≤2. Раньше ATR-делод 3/1 и realization-тапер ставили флаги, а
 *     объём считался от полного паттерна — режим «в сезоне» был недоступен.
 *  2) После боя (fight week + 1) — переходный делод с объёмом ≤40% тапер-пика,
 *     вес без снижения. Если бой заканчивает план, неделю не выдумываем.
 *  3) Старые планы: без seasonMode снимок/id/недели байт-в-байт прежние.
 *
 * Источники чисел: combat-volume (MAV → бюджет), combat-taper (пик тапера),
 * combat-periodization (доли объёма движка — параметры, не физиология).
 */
import { describe, it, expect } from 'vitest';
import {
  buildCombatPlan,
  cbTechniqueFor,
  combatPlanId,
  combatWeeklySetBudget,
  weightForCombatExercise,
} from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { postFightWeekIndex } from '../combat-periodization.engine';
import { fightWeekIndex } from '../combat-taper.engine';
import { COMBAT_TEST_SESSION_TAG } from '../combat-test-week';
import { localIsoDate } from '../../../core/local-date';
import type { CombatInput, CombatPlan, CombatWeek } from '../combat.types';

const START = '2026-01-05';

/** Детерминированная ISO-дата: база + offsetDays. */
function iso(offsetDays: number): string {
  const d = new Date(`${START}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

const base: CombatInput = {
  discipline: 'mma',
  goal: 'power',
  level: 'intermediate',
  weeks: 6,
  daysPerWeek: 3,
  bodyweight: 80,
  startDate: START,
} as CombatInput;

const build = (over: Partial<CombatInput> = {}): CombatPlan => buildCombatPlan({ ...base, ...over } as CombatInput);

/** Бюджет сборки — билдер печатает его в rationale («· Budget N»), отдельного экспорта нет. */
function budgetOf(plan: CombatPlan): number {
  const line = (plan.rationale || []).find((r) => /Budget \d+/.test(r));
  expect(line, 'строка Budget в rationale').toBeTruthy();
  return Number(/Budget (\d+)/.exec(line!)![1]);
}

const setsOf = (wk: CombatWeek): number =>
  wk.sessions.reduce((s, sess) => s + sess.exercises.reduce((a, e) => a + e.sets, 0), 0);

/** Пик тапера — тот же критерий, что у движка: недели до предтапера, без делода/тапера. */
function taperPeakOf(plan: CombatPlan, fw: number): number {
  return Math.max(
    0,
    ...plan.weeksData.filter((w) => w.week < fw - 1 && !w.deload && !w.taper).map((w) => w.totalSets || 0),
  );
}

describe('G11: postFightWeekIndex — чистая функция', () => {
  const FIGHT = iso(5 * 7 + 3); // день 38 → неделя 6

  it('бой в 6-й неделе 8-недельного плана → переходная неделя 7', () => {
    expect(fightWeekIndex(FIGHT, START, 8)).toBe(6);
    expect(postFightWeekIndex(FIGHT, START, 8)).toBe(7);
  });

  it('бой заканчивает план → null (неделю после боя не выдумываем)', () => {
    const last = iso(8 * 7 - 1);
    expect(fightWeekIndex(last, START, 8)).toBe(8);
    expect(postFightWeekIndex(last, START, 8)).toBeNull();
  });

  it('нет боя/невалидная дата/нет старта → null', () => {
    expect(postFightWeekIndex(null, START, 8)).toBeNull();
    expect(postFightWeekIndex('2025-02-30', START, 8)).toBeNull();
    // бой раньше старта — невалидная конфигурация тапера
    expect(postFightWeekIndex('2025-12-01', START, 8)).toBeNull();
    // без старта бой считается в конце плана (fightWeekIndex = totalWeeks)
    expect(postFightWeekIndex(FIGHT, null, 8)).toBeNull();
  });
});

describe('G11: in_season — 1–2 сессии, ≤40% бюджета, без делода/тапера', () => {
  it.each([1, 2] as const)('inSeasonSessions=%i: недели несут ровно N сессий и флаг inSeason', (n) => {
    const plan = build({ seasonMode: 'in_season', inSeasonSessions: n });
    expect(plan.weeksData).toHaveLength(6);
    for (const wk of plan.weeksData) {
      expect(wk.inSeason, `нед ${wk.week}: флаг inSeason`).toBe(true);
      expect(wk.sessions.length, `нед ${wk.week}: сессий`).toBe(n);
      // в сезоне нет запланированного делода/тапера — неделя рабочая
      expect(wk.deload, `нед ${wk.week}: deload`).toBe(false);
      expect(wk.taper, `нед ${wk.week}: taper`).toBe(false);
      expect(['deload', 'taper', 'realization']).not.toContain(wk.phase);
    }
  });

  it.each([1, 2] as const)('inSeasonSessions=%i: totalSets ≤ 40%% недельного бюджета', (n) => {
    const plan = build({ seasonMode: 'in_season', inSeasonSessions: n });
    const budget = budgetOf(plan);
    const target = Math.round(budget * 0.4);
    expect(target).toBeGreaterThan(0);
    for (const wk of plan.weeksData) {
      expect(wk.totalSets, `нед ${wk.week}`).toBe(setsOf(wk));
      expect(wk.totalSets, `нед ${wk.week}: ${wk.totalSets} > 40% бюджета ${target}`).toBeLessThanOrEqual(target);
    }
  });

  it('вес = рабочий вес движка для тех же входов (снижения не выдумываем)', () => {
    const input = { ...base, seasonMode: 'in_season', inSeasonSessions: 2 } as CombatInput;
    const plan = buildCombatPlan(input);
    let checked = 0;
    for (const ex of plan.weeksData[0].sessions.flatMap((s) => s.exercises)) {
      expect(ex.weight, `${ex.id}: вес в сезоне ≠ weightForCombatExercise`).toBe(
        weightForCombatExercise(ex.id, input, 'power'),
      );
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('RIR тяжёлых сессий 1–2 (рабочий профиль, не делод/тапер)', () => {
    const plan = build({ seasonMode: 'in_season', inSeasonSessions: 2 });
    const heavy = plan.weeksData
      .flatMap((w) => w.sessions)
      .flatMap((s) => s.exercises)
      .filter((e) => e.character === 'тяж');
    expect(heavy.length).toBeGreaterThan(0);
    for (const ex of heavy) expect(ex.rir, `${ex.id}: RIR тяжёлого`).toBeLessThanOrEqual(2);
  });

  it('rationale называет режим и факт объёма — без ложного %1RM', () => {
    const plan = build({ seasonMode: 'in_season', inSeasonSessions: 2 });
    const line = (plan.rationale || []).find((r) => r.startsWith('Режим в сезоне:'));
    expect(line, 'строка режима в сезоне').toBeTruthy();
    expect(line!).toContain('2 сессии');
    expect(line!).toContain('≤40% бюджета');
    expect(line!).toContain('вес рабочих недель');
    expect(line!).toContain('RIR 1-2');
    expect(line!).toContain('%1RM не заявляем');
  });

  it('финализатор не ругает MEV в сезоне (низкий объём намеренный)', () => {
    const plan = finalizeCombatPlan(build({ seasonMode: 'in_season', inSeasonSessions: 2 }));
    const warnings = plan.validation?.warnings || [];
    for (const wk of plan.weeksData.filter((w) => w.inSeason)) {
      expect(
        warnings.filter((w) => new RegExp(`^Нед ${wk.week}: `).test(w) && /< MEV/.test(w)),
        `нед ${wk.week}: MEV-недобор`,
      ).toEqual([]);
      expect(warnings, `нед ${wk.week}: строка «намеренно»`).toContain(
        `Нед ${wk.week}: режим в сезоне — объём ниже MEV намеренно (1–2 сессии), не добирайте.`,
      );
    }
  });
});

describe('G11: неделя после боя — переходный делод ≤40% тапер-пика', () => {
  // Бой в 6-й неделе 8-недельного плана → переходная неделя 7.
  const fightDate = iso(5 * 7 + 3);
  const withFight = (over: Partial<CombatInput> = {}): CombatInput =>
    ({ ...base, weeks: 8, daysPerWeek: 3, fightDate, startDate: START, taperWeeks: 2, ...over }) as CombatInput;

  it('неделя fight+1 помечена postFight + deload, фаза deload', () => {
    const plan = build(withFight());
    const fw = fightWeekIndex(fightDate, START, 8);
    expect(fw).toBe(6);
    const pf = plan.weeksData.find((w) => w.week === fw + 1)!;
    expect(pf.postFight).toBe(true);
    expect(pf.deload).toBe(true);
    expect(pf.taper).toBe(false);
    expect(pf.phase).toBe('deload');
    // у остальных недель флага нет
    for (const wk of plan.weeksData.filter((w) => w.week !== fw + 1)) expect(wk.postFight).toBeUndefined();
  });

  it('объём переходной недели ≤40% тапер-пика, totalSets честный', () => {
    const plan = build(withFight());
    const fw = fightWeekIndex(fightDate, START, 8);
    const peak = taperPeakOf(plan, fw);
    expect(peak).toBeGreaterThan(0);
    const pf = plan.weeksData.find((w) => w.week === fw + 1)!;
    expect(pf.totalSets).toBe(setsOf(pf));
    expect(pf.totalSets!, `${pf.totalSets} > 40% пика ${peak}`).toBeLessThanOrEqual(Math.round(peak * 0.4));
  });

  it('вес не снижен: равен weightForCombatExercise тех же входов', () => {
    const input = withFight();
    const plan = build(input);
    const fw = fightWeekIndex(fightDate, START, 8);
    const pf = plan.weeksData.find((w) => w.week === fw + 1)!;
    let checked = 0;
    for (const ex of pf.sessions.flatMap((s) => s.exercises)) {
      expect(ex.weight, `${ex.id}: вес после боя`).toBe(weightForCombatExercise(ex.id, input, 'power'));
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('финализатор: нет ошибки «Fight week», строка о переходе есть', () => {
    const plan = finalizeCombatPlan(build(withFight()));
    const errors = plan.validation?.errors || [];
    expect(errors.filter((e) => e.includes('Fight week'))).toEqual([]);
    const line = (plan.rationale || []).find((r) => r.startsWith('После боя (нед'));
    expect(line, 'строка факта переходной недели').toBeTruthy();
    expect(line!).toContain('тапер-пика');
    expect(line!).toContain('вес без снижения');
    // неделя есть — совет про отдельный блок не печатается
    expect((plan.rationale || []).some((r) => r.includes('нужен отдельный переходный блок'))).toBe(false);
  });

  it('бой заканчивает план: неделю не выдумываем, rationale просит отдельный блок', () => {
    const input = { ...base, weeks: 6, fightDate: iso(6 * 7 - 1), startDate: START, taperWeeks: 1 } as CombatInput;
    const plan = build(input);
    expect(plan.weeksData.some((w) => w.postFight)).toBe(false);
    expect(plan.weeksData).toHaveLength(6);
    expect((plan.rationale || []).some((r) => r.includes('нужен отдельный переходный блок'))).toBe(true);
    // тапер к бою в последней неделе по-прежнему есть — режим не сломал тапер
    expect(plan.weeksData.find((w) => w.week === 6)?.taper).toBe(true);
  });
});

describe('G11: старые планы байт-в-байт, id меняется только при включённом режиме', () => {
  const fightInput = { ...base, weeks: 8, fightDate: iso(8 * 7 - 1), startDate: START, taperWeeks: 1 } as CombatInput;

  it('seasonMode:off/undefined и inSeasonSessions без режима не меняют план', () => {
    for (const input of [base, fightInput]) {
      const ref = JSON.stringify(buildCombatPlan(input));
      expect(JSON.stringify(buildCombatPlan({ ...input, seasonMode: 'off' }))).toBe(ref);
      expect(JSON.stringify(buildCombatPlan({ ...input, inSeasonSessions: 2 }))).toBe(ref);
    }
  });

  it('снимок: новых ключей у старых планов нет, у in_season — только заданные', () => {
    const oldSnap: any = build({ seasonMode: 'off' }).inputSnapshot;
    expect('seasonMode' in oldSnap).toBe(false);
    expect('inSeasonSessions' in oldSnap).toBe(false);

    const seasonSnap: any = build({ seasonMode: 'in_season' }).inputSnapshot;
    expect(seasonSnap.seasonMode).toBe('in_season');
    expect('inSeasonSessions' in seasonSnap).toBe(false);

    const season2Snap: any = build({ seasonMode: 'in_season', inSeasonSessions: 2 }).inputSnapshot;
    expect(season2Snap.inSeasonSessions).toBe(2);
    // без режима inSeasonSessions игнорируется и в снимок не попадает
    expect('inSeasonSessions' in (build({ inSeasonSessions: 1 }).inputSnapshot as any)).toBe(false);
  });

  it('id: без seasonMode прежний; in_season и число сессий различимы', () => {
    expect(combatPlanId({ ...base, seasonMode: 'off' })).toBe(combatPlanId(base));
    expect(combatPlanId({ ...base, inSeasonSessions: 1 })).toBe(combatPlanId(base));

    const season = combatPlanId({ ...base, seasonMode: 'in_season' });
    expect(season).not.toBe(combatPlanId(base));
    expect(combatPlanId({ ...base, seasonMode: 'in_season', inSeasonSessions: 1 })).not.toBe(season);
    expect(combatPlanId({ ...base, seasonMode: 'in_season', inSeasonSessions: 2 })).not.toBe(
      combatPlanId({ ...base, seasonMode: 'in_season', inSeasonSessions: 1 }),
    );
    // стабильность: одинаковый вход → одинаковый id
    expect(combatPlanId({ ...base, seasonMode: 'in_season', inSeasonSessions: 1 })).toBe(
      combatPlanId({ ...base, seasonMode: 'in_season', inSeasonSessions: 1 }),
    );
  });
});

// ── G11-review P1/P2 ─────────────────────────────────────────────────────────
const hasTestSession = (wk: CombatWeek): boolean =>
  (wk.sessions || []).some((s) => s.sessionTag === COMBAT_TEST_SESSION_TAG);

describe('G11-review: тест-неделя не попадает в inSeason/postFight', () => {
  it('in_season + testWeekEvery: 2 сессии остаются, тест-сессии нет, отказ назван', () => {
    const plan = finalizeCombatPlan(
      build({ weeks: 6, seasonMode: 'in_season', inSeasonSessions: 2, testWeekEvery: 2 }),
    );
    const seasonWeeks = plan.weeksData.filter((w) => w.inSeason);
    expect(seasonWeeks.length).toBe(6);
    for (const wk of seasonWeeks) {
      expect(wk.sessions.length, `нед ${wk.week}: число сессий`).toBe(2);
      expect(hasTestSession(wk), `нед ${wk.week}: тест-сессия`).toBe(false);
      expect(wk.testWeek, `нед ${wk.week}: флаг testWeek`).toBeUndefined();
    }
    expect(plan.weeksData.some(hasTestSession)).toBe(false);
    expect((plan.rationale || []).some((r) => r.includes('Тестовая неделя не добавлена'))).toBe(true);
  });

  it('только postFight — единственный делод: тест туда не ставится, внедрения нет', () => {
    // 3 недели, бой в 1-й → postFight = 2 (делод), 3-я — тапер/последняя.
    const advice = postFightWeekIndex(iso(3), START, 3);
    expect(advice).toBe(2);
    const plan = finalizeCombatPlan(
      build({
        weeks: 3,
        daysPerWeek: 3,
        fightDate: iso(3),
        startDate: START,
        taperWeeks: 1,
        testWeekEvery: 2,
      }),
    );
    const pf = plan.weeksData.find((w) => w.postFight);
    expect(pf, 'переходная неделя после боя').toBeTruthy();
    expect(pf!.deload).toBe(true);
    expect(hasTestSession(pf!), 'тест в postFight').toBe(false);
    expect(pf!.testWeek).toBeUndefined();
    expect(plan.weeksData.some(hasTestSession), 'тест вообще не внедрён').toBe(false);
    expect((plan.rationale || []).some((r) => r.includes('Тестовая неделя не добавлена'))).toBe(true);
  });
});

describe('G11-review: safety-гейт hard spar + шея < MEV в сезоне', () => {
  it('нет блокирующей ошибки, но warning называет сеты шеи и hard spar', () => {
    const plan = build({
      weeks: 4,
      daysPerWeek: 3,
      conditioningMode: 'off',
      seasonMode: 'in_season',
      inSeasonSessions: 1,
      sparringLoad: { hardSparSessions: 1, techSparSessions: 1, wrestlingSessions: 0 } as any,
    });
    const errors = plan.validation?.errors || [];
    expect(errors.some((e) => e.includes('шее ниже MEV'))).toBe(false);
    const warn = (plan.validation?.warnings || []).find((w) => w.includes('шея') && w.includes('< MEV'));
    expect(warn, 'warning о дефиците шеи').toBeTruthy();
    expect(warn!).toContain('режим в сезоне');
    expect(warn!).toContain('hard spar 1');
    expect(warn!).toMatch(/шея \d+ < MEV 6/);
  });
});

describe('G11-review: finalize не раздувает неделю в сезоне', () => {
  it.each([1, 2] as const)('inSeasonSessions=%i: после finalize totalSets ≤ 40%% бюджета', (n) => {
    const input = { ...base, seasonMode: 'in_season', inSeasonSessions: n } as CombatInput;
    const plan = finalizeCombatPlan(buildCombatPlan(input));
    const target = Math.round(combatWeeklySetBudget(input) * 0.4);
    expect(target).toBeGreaterThan(0);
    for (const wk of plan.weeksData.filter((w) => w.inSeason)) {
      expect(wk.totalSets, `нед ${wk.week}`).toBe(setsOf(wk));
      expect(wk.totalSets, `нед ${wk.week}: ${wk.totalSets} > ${target}`).toBeLessThanOrEqual(target);
    }
  });

  it('red readiness: объём держит ≤40%, RIR-строка называет факт (не «1-2»)', () => {
    const today = localIsoDate();
    const input = {
      ...base,
      weeks: 6,
      startDate: today,
      seasonMode: 'in_season',
      inSeasonSessions: 2,
      readiness: {
        date: today,
        sleepHours: 5.5,
        soreness010: 8,
        energy010: 3,
        stress010: 8,
      },
    } as CombatInput;
    const plan = finalizeCombatPlan(buildCombatPlan(input));
    expect(plan.readinessApplied, 'чек-ин применён').toBe(true);
    const target = Math.round(combatWeeklySetBudget(input) * 0.4);
    for (const wk of plan.weeksData.filter((w) => w.inSeason)) {
      expect(wk.totalSets, `нед ${wk.week}: ${wk.totalSets} > ${target}`).toBeLessThanOrEqual(target);
    }
    const line = (plan.rationale || []).find((r) => r.startsWith('Режим в сезоне:'));
    expect(line, 'строка режима в сезоне').toBeTruthy();
    expect(line!).not.toContain('RIR 1-2');
    expect(line!).toContain('RIR 1-4');
  });
});

describe('G11-review: cue strip без слепых зон (идемпотентно)', () => {
  const firstCued = (plan: CombatPlan) =>
    plan.weeksData[0].sessions.flatMap((s) => s.exercises).find((e) => !!cbTechniqueFor(e.id))!;

  it('technique уже стоит, comment начинается с cue — comment чистится, повтор не меняет', () => {
    const plan = build({ weeks: 2 });
    const target = firstCued(plan);
    const cue = cbTechniqueFor(target.id)!;
    target.technique = cue;
    target.comment = `${cue} | Делод`;

    const once = finalizeCombatPlan(plan);
    const after = once.weeksData[0].sessions.flatMap((s) => s.exercises).find((e) => e.id === target.id)!;
    expect(after.comment).toBe('Делод');
    expect(after.technique).toBe(cue);

    const beforeSecond = JSON.stringify(after);
    const twice = finalizeCombatPlan(JSON.parse(JSON.stringify(once)));
    const again = twice.weeksData[0].sessions.flatMap((s) => s.exercises).find((e) => e.id === target.id)!;
    expect(JSON.stringify(again)).toBe(beforeSecond);
  });

  it('каталог не знает id: чистим только точный cue из самого плана, чужой comment не трогаем', () => {
    const plan = build({ weeks: 2 });
    const target = firstCued(plan);
    target.id = 'custom_unknown_lift';
    target.technique = 'Моя техника';
    target.comment = 'Моя техника | Статус';

    const once = finalizeCombatPlan(plan);
    const after = once.weeksData[0].sessions.flatMap((s) => s.exercises).find((e) => e.id === 'custom_unknown_lift')!;
    expect(after.comment).toBe('Статус');
    expect(after.technique).toBe('Моя техника');

    // без техники/канона comment не трогаем — никакого «угадывания» префикса
    const plan2 = build({ weeks: 2 });
    const target2 = firstCued(plan2);
    target2.id = 'custom_unknown_lift_2';
    delete target2.technique;
    target2.comment = 'Моя техника | Статус';
    const fin2 = finalizeCombatPlan(plan2);
    const after2 = fin2.weeksData[0].sessions
      .flatMap((s) => s.exercises)
      .find((e) => e.id === 'custom_unknown_lift_2')!;
    expect(after2.comment).toBe('Моя техника | Статус');
  });
});
