/**
 * combat-pro4-taper-truth.test.ts — «тапер реально срезает объём» (PRO-4).
 *
 * ДЕФЕКТ (измерен до фикса): тапер умножал сеты на tmult, но упирался в пол
 * 2 сета/упражнение. При daysPerWeek=4 бой-неделя всегда выходила 40 сетов при
 * пике 56–57 = 71% — и P1-гейт `fwSets > peak*0.65` блокировал план (error →
 * в PlanView все экспортные кнопки disabled). При 2–3 днях гейт проходил, но
 * факт всё равно был 58.8% вместо обещанных 55%/45%, а rationale печатал
 * «объём зала ×0.55» / «×0.65→×0.45».
 *
 * ФИКС: builder перед гейтом зовёт trimWeekToSets (combat-trim.ts) и срезает
 * каждую тапер-неделю до round(peak × sc). Проверяем ФАКТ после трима, а не
 * множители: ни одного error «Fight week», факт ≤65% пика (и ≤55% для 4 дней),
 * структура (сессии/сеты/шея/хват/уникальные id) цела, rationale называет факт.
 */
import { describe, it, expect } from 'vitest';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { fightWeekIndex } from '../combat-taper.engine';
import { trimWeekToSets } from '../combat-trim';
import { weekGroupSets } from '../combat-groups';
import type { CombatInput, CombatWeek, CombatSession } from '../combat.types';

const START = '2026-01-05';
const WEEKS_MATRIX = [4, 6, 8, 10];
const DAYS_MATRIX = [2, 3, 4];
const TW_MATRIX = [1, 2];

/** Детерминированная ISO-дата: база + offsetDays (без Date.now). */
function iso(offsetDays: number): string {
  const d = new Date(`${START}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

/** Бой в конце плана: неделя боя = weeks. */
function makeInput(weeks: number, daysPerWeek: number, taperWeeks: number): CombatInput {
  return {
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks,
    daysPerWeek,
    bodyweight: 80,
    fightDate: iso(weeks * 7 - 1),
    startDate: START,
    taperWeeks,
  } as CombatInput;
}

/** Тот же критерий пика, что у гейта и у трима. */
function peakOf(plan: { weeksData: CombatWeek[] }, fw: number): number {
  return Math.max(
    0,
    ...plan.weeksData.filter((w) => w.week < fw - 1 && !w.deload && !w.taper).map((w) => w.totalSets || 0),
  );
}

function fightWeek(plan: { weeksData: CombatWeek[] }, fw: number): CombatWeek {
  const wk = plan.weeksData.find((w) => w.week === fw);
  if (!wk) throw new Error(`нет недели ${fw}`);
  return wk;
}

const configs = () => {
  const out: Array<{ weeks: number; daysPerWeek: number; taperWeeks: number }> = [];
  for (const weeks of WEEKS_MATRIX)
    for (const daysPerWeek of DAYS_MATRIX)
      for (const taperWeeks of TW_MATRIX) {
        out.push({ weeks, daysPerWeek, taperWeeks });
      }
  return out;
};

describe('PRO-4: тапер реально срезает объём (гейт бой-недели достижим)', () => {
  it('матрица weeks×days×taperWeeks: НИ ОДНОГО error «Fight week»', () => {
    for (const { weeks, daysPerWeek, taperWeeks } of configs()) {
      const plan = finalizeCombatPlan(buildCombatPlan(makeInput(weeks, daysPerWeek, taperWeeks)));
      const fightWeekErrors = (plan.validation?.errors || []).filter((e) => e.includes('Fight week'));
      expect(fightWeekErrors, `weeks=${weeks} days=${daysPerWeek} tw=${taperWeeks}`).toEqual([]);
    }
  });

  it('факт бой-недели ≤ 0.65 × пика во всех конфигурациях (это тот же порог гейта)', () => {
    for (const { weeks, daysPerWeek, taperWeeks } of configs()) {
      const plan = finalizeCombatPlan(buildCombatPlan(makeInput(weeks, daysPerWeek, taperWeeks)));
      const fw = fightWeekIndex(makeInput(weeks, daysPerWeek, taperWeeks).fightDate!, START, weeks);
      const peak = peakOf(plan, fw);
      const fact = fightWeek(plan, fw).totalSets || 0;
      expect(peak, `weeks=${weeks} days=${daysPerWeek} tw=${taperWeeks}: пик должен быть > 0`).toBeGreaterThan(0);
      expect(fact / peak, `weeks=${weeks} days=${daysPerWeek} tw=${taperWeeks}: ${fact}/${peak}`).toBeLessThanOrEqual(
        0.65,
      );
    }
  });

  it('4 дня: факт ≤ 0.55 × пика — план выполнил обещанную кривую, а не только гейт', () => {
    // Цель трима — round(peak × sc): tw=1 sc=0.55, tw=2 fight week sc=0.45.
    // Точное «≤0.55×пика» при peak=56 это ≤30.8 сета — но сет целый, и
    // round(56×0.55)=31 = 55.4% пика. Реальный максимум = ceil(peak×0.55),
    // и он достигнут (31/56 при tw=1, 24/56 при tw=2) — т.е. недостача ≤1 сета
    // это цена целочисленных сетов, а не защищённой структуры.
    for (const weeks of WEEKS_MATRIX) {
      for (const taperWeeks of TW_MATRIX) {
        const plan = finalizeCombatPlan(buildCombatPlan(makeInput(weeks, 4, taperWeeks)));
        const fw = fightWeekIndex(makeInput(weeks, 4, taperWeeks).fightDate!, START, weeks);
        const peak = peakOf(plan, fw);
        const fact = fightWeek(plan, fw).totalSets || 0;
        const target = Math.round(peak * (taperWeeks === 2 ? 0.45 : 0.55));
        expect(fact, `weeks=${weeks} tw=${taperWeeks}: ${fact}/${peak} цель ${target}`).toBeLessThanOrEqual(target);
        expect(fact, `weeks=${weeks} tw=${taperWeeks}: ${fact}/${peak}`).toBeLessThanOrEqual(Math.ceil(peak * 0.55));
      }
    }
  });

  it('инварианты структуры после трима: сессии/сеты/шея/хват/уникальные id', () => {
    for (const { weeks, daysPerWeek, taperWeeks } of configs()) {
      const plan = finalizeCombatPlan(buildCombatPlan(makeInput(weeks, daysPerWeek, taperWeeks)));
      const fw = fightWeekIndex(makeInput(weeks, daysPerWeek, taperWeeks).fightDate!, START, weeks);
      const tag = `weeks=${weeks} days=${daysPerWeek} tw=${taperWeeks}`;
      const fwWk = fightWeek(plan, fw);
      expect(fwWk.sessions.length, tag).toBeGreaterThan(0);
      expect(weekGroupSets(fwWk.sessions, 'neck'), `${tag}: шея`).toBeGreaterThan(0);
      expect(weekGroupSets(fwWk.sessions, 'grip'), `${tag}: хват`).toBeGreaterThan(0);
      for (const sess of fwWk.sessions) {
        expect(sess.exercises.length, `${tag}: пустая сессия ${sess.sessionTag}`).toBeGreaterThan(0);
        const ids = sess.exercises.map((e) => e.id);
        expect(new Set(ids).size, `${tag}: дубликат id в ${sess.sessionTag}`).toBe(ids.length);
        for (const ex of sess.exercises) {
          expect(ex.sets, `${tag}: ${ex.id} sets`).toBeGreaterThanOrEqual(ex.role === 'primary' ? 2 : 1);
          expect(ex.workSets.length, `${tag}: ${ex.id} sets≠workSets`).toBe(ex.sets);
        }
      }
      // агрегаты недели честные (иначе печать/XLSX/год врут)
      const fact = fwWk.sessions.reduce((s, sess) => s + sess.exercises.reduce((a, e) => a + e.sets, 0), 0);
      expect(fwWk.totalSets, tag).toBe(fact);
    }
  });
});

describe('PRO-4: 2–3 дня — явные ожидаемые числа (было→стало)', () => {
  // ВНИМАНИЕ: числа ИЗМЕНИЛИСЬ при фиксе — старые значения были 58.8% пика
  // (20/34 и 30/51), т.е. план обещал ×0.55/×0.45, а давал ×0.59. Трим доводит
  // до обещанной кривой; это НЕ ослабление инварианта, а его исполнение.
  // weeks=6, intermediate, mma, power: пик 34 (2 дня) / 51→48 после MRV-трима (3 дня).
  it('weeks=6, 2 дня: бой-неделя 20→19 (tw=1) и 20→15 (tw=2), пик 34', () => {
    const one = finalizeCombatPlan(buildCombatPlan(makeInput(6, 2, 1)));
    const fw1 = fightWeek(one, 6);
    expect(peakOf(one, 6)).toBe(34);
    expect(fw1.totalSets).toBe(19); // было 20 = 58.8% пика; стало 19 = 56% (цель round(34×0.55)=19)

    const two = finalizeCombatPlan(buildCombatPlan(makeInput(6, 2, 2)));
    expect(fightWeek(two, 6).totalSets).toBe(15); // было 20 = 58.8%; стало 15 = 44% (цель round(34×0.45)=15)
    // предтапер-неделя 5 уже была на полу 2 сета/упр = 20 ≤ round(34×0.65)=22 — не трогалась
    expect(two.weeksData.find((w) => w.week === 5)?.totalSets).toBe(20);
  });

  it('weeks=6, 3 дня: бой-неделя 30→27 (tw=1) и 30→22 (tw=2)', () => {
    const one = finalizeCombatPlan(buildCombatPlan(makeInput(6, 3, 1)));
    // PRO-8: было 48. Шея больше не «позиционная база» (roleForCombatExercise:
    // tier2 → accessory), поэтому в тяж-днях она держит 3 сета акцента, а не 4:
    // пик 51→50 до MRV-трима, 48→47 после. Инвариант тот же — это факт, не послабление.
    expect(peakOf(one, 6)).toBe(47);
    // было 28 = 58% от 48; стало 27 = 57% от 47 (цель трима round(50×0.55)=28,
    // трим снял лишний сет аксессуара на полу структуры).
    expect(fightWeek(one, 6).totalSets).toBe(27);
    const two = finalizeCombatPlan(buildCombatPlan(makeInput(6, 3, 2)));
    // было 23 = 48% от 48; стало 22 = 47% от 47 (цель round(50×0.45)=23).
    expect(fightWeek(two, 6).totalSets).toBe(22);
    // предтапер-неделя 5: 30 ≤ round(50×0.65)=33 — не трогалась (было 30 и осталось)
    expect(two.weeksData.find((w) => w.week === 5)?.totalSets).toBe(30);
  });
});

describe('PRO-4: rationale «Тапер-факт» = фактическим неделям (±1)', () => {
  it('процент, номер недели и сеты совпадают с weeksData после финализации', () => {
    for (const { weeks, daysPerWeek, taperWeeks } of configs()) {
      const plan = finalizeCombatPlan(buildCombatPlan(makeInput(weeks, daysPerWeek, taperWeeks)));
      const fw = fightWeekIndex(makeInput(weeks, daysPerWeek, taperWeeks).fightDate!, START, weeks);
      const peak = peakOf(plan, fw);
      const fact = fightWeek(plan, fw).totalSets || 0;
      const line = (plan.rationale || []).find((r) => r.includes('Тапер-факт'));
      const tag = `weeks=${weeks} days=${daysPerWeek} tw=${taperWeeks}`;
      expect(line, tag).toBeTruthy();
      const m = /Тапер-факт: бой-неделя (\d+) (\d+) сетов = (\d+)% пика/.exec(line!);
      expect(m, tag).toBeTruthy();
      expect(Number(m![1]), tag).toBe(fw);
      expect(Number(m![2]), tag).toBe(fact);
      expect(Math.abs(Number(m![3]) - (fact / peak) * 100), tag).toBeLessThanOrEqual(1);
    }
  });
});

describe('PRO-4: делод/тапер — снижение намеренное, а не «недобор MEV»', () => {
  it('MEV-недоборов нет, есть одна строка «намеренно» на неделю', () => {
    const plan = finalizeCombatPlan(buildCombatPlan(makeInput(8, 3, 2)));
    const lowWeeks = plan.weeksData.filter((w) => w.deload || w.taper).map((w) => w.week);
    expect(lowWeeks.length).toBeGreaterThan(0);
    const warnings = plan.validation?.warnings || [];
    for (const week of lowWeeks) {
      const mev = warnings.filter((w) => new RegExp(`^Нед ${week}: `).test(w) && /< MEV/.test(w));
      expect(mev, `нед ${week}`).toEqual([]);
      const intentional = warnings.filter(
        (w) => w === `Нед ${week}: делод/тапер — объём ниже MEV намеренно, не добирайте.`,
      );
      expect(intentional.length, `нед ${week}`).toBe(1);
    }
    // не-делод/не-тапер: проверки MEV по-прежнему работают (не отключены глобально).
    // Берём 2-дневный сплит: там хват 3 < MEV 6 в обычных неделях — если строка
    // исчезла и там, значит MEV-проверку отключили целиком, а не только в тапере.
    const normalPlan = finalizeCombatPlan(buildCombatPlan(makeInput(8, 2, 1)));
    const normalWarnings = normalPlan.validation?.warnings || [];
    expect(normalWarnings.some((w) => /^Нед 1: хват \d+ < MEV/.test(w))).toBe(true);
  });
});

describe('PRO-4: avoidAxialLoad — совет не противоречит гейту осевой нагрузки', () => {
  it('нет «добавьте присед/тягу», есть «отключены гейтом»', () => {
    const plan = finalizeCombatPlan(buildCombatPlan({ ...makeInput(4, 3, 1), avoidAxialLoad: true } as CombatInput));
    const warnings = plan.validation?.warnings || [];
    expect(warnings.some((w) => w.includes('добавьте присед/тягу'))).toBe(false);
    expect(warnings.some((w) => w.includes('отключены гейтом'))).toBe(true);
  });
});

describe('PRO-4: невалидная дата боя — одна причина, а не две', () => {
  it('бой раньше старта: есть ошибка даты, нет «тапер недостаточен»', () => {
    const plan = finalizeCombatPlan(
      buildCombatPlan({
        discipline: 'boxing',
        goal: 'camp',
        level: 'advanced',
        weeks: 4,
        daysPerWeek: 3,
        bodyweight: 75,
        fightDate: '2020-01-01',
        startDate: START,
        taperWeeks: 2,
      } as CombatInput),
    );
    const errors = plan.validation?.errors || [];
    expect(errors.some((e) => e.includes('раньше старта'))).toBe(true);
    // Раньше здесь добавлялось «Fight week … тапер недостаточен» — гейт накладывался
    // на план, где тапер вообще не строился из-за невалидной даты.
    expect(errors.some((e) => e.includes('Fight week'))).toBe(false);
  });
});

// ── unit: сам trimWeekToSets (новый модуль) ─────────────────────────────────
function ex(id: string, group: string, role: 'primary' | 'accessory', sets: number, pattern = 'isolation'): any {
  return {
    id,
    name: id,
    group,
    pattern,
    role,
    character: 'тяж',
    sets,
    reps: '5',
    rir: 2,
    weight: 100,
    workSets: Array.from({ length: sets }, () => ({ reps: 5, rir: 2, weight: 100 })),
  };
}
function sess(day: number, exercises: any[]): CombatSession {
  return { day, week: 1, sessionTag: 'full_power', character: 'тяж', exercises } as CombatSession;
}
function week(sessions: CombatSession[]): CombatWeek {
  const totalSets = sessions.reduce((s, x) => s + x.exercises.reduce((a, e) => a + e.sets, 0), 0);
  return { week: 1, phase: 'taper', taper: true, sessions, totalSets } as CombatWeek;
}

describe('combat-trim.trimWeekToSets', () => {
  it('срезает до цели и пересчитывает totalSets/totalTonnage', () => {
    const wk = week([
      sess(1, [
        ex('bench_bar', 'chest', 'primary', 4, 'horizontal_push'),
        ex('row_bar', 'back', 'primary', 4, 'horizontal_pull'),
        ex('curl_a', 'arms', 'accessory', 3),
        ex('pushdown_b', 'arms', 'accessory', 3),
      ]),
      sess(2, [ex('squat', 'legs', 'primary', 4, 'squat'), ex('calf', 'legs', 'accessory', 3)]),
    ]);
    const res = trimWeekToSets(wk, 15);
    expect(res.achieved).toBeLessThanOrEqual(15);
    expect(res.shortfall).toBe(0);
    expect(wk.totalSets).toBe(res.achieved);
    const fact = wk.sessions.reduce((s, x) => s + x.exercises.reduce((a, e) => a + e.sets, 0), 0);
    expect(wk.totalSets).toBe(fact);
    expect(wk.totalTonnage).toBe(
      wk.sessions.reduce(
        (s, x) => s + x.exercises.reduce((a, e) => a + e.workSets.reduce((t, ws) => t + ws.weight * ws.reps, 0), 0),
        0,
      ),
    );
  });

  it('не теряет последний стимул группы и не оставляет сессию пустой', () => {
    const wk = week([
      sess(1, [ex('bench_bar', 'chest', 'primary', 2, 'horizontal_push')]),
      sess(2, [ex('squat', 'legs', 'primary', 2, 'squat')]),
    ]);
    const res = trimWeekToSets(wk, 1);
    // оба упражнения — единственные стимулы своих групп, сессии из одного упражнения
    expect(wk.sessions.every((s) => s.exercises.length === 1)).toBe(true);
    expect(res.achieved).toBe(4);
    expect(res.shortfall).toBe(3);
  });

  it('шея/хват/core держат последний стимул: второстепенный аксессуар снимается, они остаются', () => {
    const wk = week([
      sess(1, [
        ex('curl_a', 'arms', 'accessory', 2),
        ex('curl_b', 'arms', 'accessory', 2),
        ex('neck_harness_ext', 'neck', 'accessory', 2),
        ex('gi_grip_pullup', 'back', 'accessory', 2),
        ex('kb_swing', 'core', 'accessory', 2),
      ]),
    ]);
    // цель 0: сеты всех упираются в пол (аксессуар 1), снять можно ровно один
    // аксессуар arms (их два); шея/хват/core — единственные стимулы своих групп.
    const res = trimWeekToSets(wk, 0);
    const ids = wk.sessions[0].exercises.map((e) => e.id);
    expect(ids).toContain('neck_harness_ext');
    expect(ids).toContain('gi_grip_pullup');
    expect(ids).toContain('kb_swing');
    expect(ids.filter((id) => id.startsWith('curl_')).length).toBe(1);
    expect(res.removed).toBe(1);
    expect(res.achieved).toBe(4);
    expect(res.shortfall).toBe(4);
  });

  it('пол сета: primary ≥2, accessory ≥1; sets синхронны workSets', () => {
    const wk = week([sess(1, [ex('bench_bar', 'chest', 'primary', 2), ex('curl_a', 'arms', 'accessory', 3)])]);
    trimWeekToSets(wk, 1);
    const exs = wk.sessions[0].exercises;
    for (const e of exs) {
      expect(e.sets).toBeGreaterThanOrEqual(e.role === 'primary' ? 2 : 1);
      expect(e.workSets.length).toBe(e.sets);
    }
  });
});
