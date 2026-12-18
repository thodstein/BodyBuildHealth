/**
 * ta-plan-io-2026-12.test.ts — P1-9: импорт/экспорт плана JSON/CSV,
 * конвертация kg ↔ lb, «пакет тренеру» (попытки + методика).
 */
import { describe, it, expect } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { strengthExportRows, buildStrengthCsv } from '../strength-sport-export';
import type { StrengthSportPlan } from '../strength-sport.types';
import {
  PLAN_IO_FORMAT,
  PLAN_IO_VERSION,
  KG_PER_LB,
  kgToLb,
  lbToKg,
  convertPlanWeights,
  exportPlanJson,
  importPlanJson,
  exportPlanCsv,
  importPlanCsv,
  buildCoachPackageHtml,
} from '../strength-sport-plan-io.engine';

function makePlan(): StrengthSportPlan {
  const p: any = buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    bodyweight: 80,
    workMax: { snatch: 100, cleanJerk: 120, backSquat: 160 },
  } as any);
  p.wlMeetPlan = {
    strategy: 'balanced',
    snatch: {
      opener: 80,
      second: 85,
      third: 90,
      target: 90,
      warmup: [
        { pct: 0.5, weight: 40, reps: 3 },
        { pct: 0.75, weight: 60, reps: 2 },
      ],
    },
    cleanJerk: {
      opener: 100,
      second: 105,
      third: 110,
      target: 110,
      warmup: [
        { pct: 0.5, weight: 50, reps: 3 },
        { pct: 0.75, weight: 75, reps: 2 },
      ],
    },
    total: 200,
  };
  return p as StrengthSportPlan;
}

function expectPlanWeightsCloseTo(orig: StrengthSportPlan, restored: StrengthSportPlan, digits = 4) {
  for (const key of Object.keys(orig.workMax || {})) {
    const v = (orig.workMax as any)[key];
    if (typeof v === 'number') expect((restored.workMax as any)[key]).toBeCloseTo(v, digits);
  }
  if (typeof orig.inputSnapshot?.bodyweight === 'number') {
    expect(restored.inputSnapshot?.bodyweight).toBeCloseTo(orig.inputSnapshot.bodyweight, digits);
  }
  for (const key of Object.keys(orig.inputSnapshot?.workMax || {})) {
    const v = (orig.inputSnapshot!.workMax as any)[key];
    if (typeof v === 'number') {
      expect((restored.inputSnapshot!.workMax as any)[key]).toBeCloseTo(v, digits);
    }
  }
  if (orig.wlMeetPlan && restored.wlMeetPlan) {
    for (const lift of ['snatch', 'cleanJerk'] as const) {
      const a = orig.wlMeetPlan[lift];
      const b = restored.wlMeetPlan[lift];
      expect(b.opener).toBeCloseTo(a.opener, digits);
      expect(b.second).toBeCloseTo(a.second, digits);
      expect(b.third).toBeCloseTo(a.third, digits);
      expect(b.target).toBeCloseTo(a.target, digits);
      expect(b.warmup.length).toBe(a.warmup.length);
      a.warmup.forEach((w, i) => {
        expect(b.warmup[i].weight).toBeCloseTo(w.weight, digits);
        expect(b.warmup[i].pct).toBe(w.pct);
        expect(b.warmup[i].reps).toBe(w.reps);
      });
    }
    expect(restored.wlMeetPlan.total).toBeCloseTo(orig.wlMeetPlan.total, digits);
  }
  orig.weeksData.forEach((wk, wi) => {
    const rw = restored.weeksData[wi];
    expect(rw.week).toBe(wk.week);
    wk.sessions.forEach((sess, si) => {
      const rs = rw.sessions[si];
      expect(rs.day).toBe(sess.day);
      sess.exercises.forEach((ex, ei) => {
        const rex = rs.exercises[ei];
        expect(rex.id).toBe(ex.id);
        expect(rex.name).toBe(ex.name);
        expect(rex.sets).toBe(ex.sets);
        expect(rex.reps).toBe(ex.reps);
        expect(rex.rir).toBe(ex.rir);
        expect(rex.weight).toBeCloseTo(ex.weight, digits);
        ex.workSets.forEach((ws, wsi) => {
          expect(rex.workSets[wsi].reps).toBe(ws.reps);
          expect(rex.workSets[wsi].rir).toBe(ws.rir);
          expect(rex.workSets[wsi].pct).toBe(ws.pct);
          expect(rex.workSets[wsi].weight).toBeCloseTo(ws.weight, digits);
        });
        if (Array.isArray(ex.warmupSets)) {
          expect(rex.warmupSets?.length).toBe(ex.warmupSets.length);
          ex.warmupSets.forEach((ws, wsi) => {
            expect(rex.warmupSets![wsi].weight).toBeCloseTo(ws.weight, digits);
          });
        }
      });
    });
  });
}

describe('kg/lb helpers', () => {
  it('100 кг → 220.4623 lb → 100 кг', () => {
    expect(KG_PER_LB).toBe(0.45359237);
    expect(kgToLb(100)).toBeCloseTo(220.4623, 4);
    expect(lbToKg(kgToLb(100))).toBeCloseTo(100, 6);
    expect(kgToLb(lbToKg(220.4623))).toBeCloseTo(220.4623, 6);
  });

  it('0 и невалидные значения безопасны (без NaN/throw)', () => {
    expect(kgToLb(0)).toBe(0);
    expect(lbToKg(0)).toBe(0);
    expect(kgToLb(NaN)).toBe(0);
    expect(lbToKg(NaN)).toBe(0);
    expect(kgToLb(Infinity)).toBe(0);
    expect(lbToKg(undefined as any)).toBe(0);
  });
});

describe('convertPlanWeights', () => {
  it('не мутирует вход и конвертирует только веса', () => {
    const p = makePlan();
    const before = JSON.stringify(p);
    const lb = convertPlanWeights(p, 'lb');
    expect(JSON.stringify(p)).toBe(before);
    expect(lb).not.toBe(p);
    expect(lb.workMax.snatch).toBeCloseTo(kgToLb(100), 6);
    expect(lb.workMax.cleanJerk).toBeCloseTo(kgToLb(120), 6);
    expect(lb.workMax.backSquat).toBeCloseTo(kgToLb(160), 6);
    expect(lb.inputSnapshot!.bodyweight).toBeCloseTo(kgToLb(80), 6);
    expect(lb.inputSnapshot!.workMax.snatch).toBeCloseTo(kgToLb(100), 6);
    expect(lb.wlMeetPlan!.snatch.opener).toBeCloseTo(kgToLb(80), 6);
    expect(lb.wlMeetPlan!.snatch.warmup[0].weight).toBeCloseTo(kgToLb(40), 6);
    expect(lb.wlMeetPlan!.cleanJerk.third).toBeCloseTo(kgToLb(110), 6);
    expect(lb.wlMeetPlan!.total).toBeCloseTo(kgToLb(200), 6);
    // pct/rir/reps/sets/строки не тронуты
    const ex0 = p.weeksData[0].sessions[0].exercises[0];
    const lex0 = lb.weeksData[0].sessions[0].exercises[0];
    expect(lex0.workSets[0].pct).toBe(ex0.workSets[0].pct);
    expect(lex0.workSets[0].rir).toBe(ex0.workSets[0].rir);
    expect(lex0.workSets[0].reps).toBe(ex0.workSets[0].reps);
    expect(lex0.sets).toBe(ex0.sets);
    expect(lex0.name).toBe(ex0.name);
    expect(lex0.id).toBe(ex0.id);
    expect(lb.weeksData[0]).not.toBe(p.weeksData[0]);
    expect(lb.weeksData[0].sessions[0]).not.toBe(p.weeksData[0].sessions[0]);
    expect(lex0).not.toBe(ex0);
    expect(lex0.workSets[0]).not.toBe(ex0.workSets[0]);
  });

  it('двойная конвертация kg→lb→kg восстанавливает веса', () => {
    const p = makePlan();
    const before = JSON.stringify(p);
    const lb = convertPlanWeights(p, 'lb');
    const back = convertPlanWeights(lb, 'kg');
    expect(JSON.stringify(p)).toBe(before);
    expectPlanWeightsCloseTo(p, back, 4);
  });

  it('undefined/нечисловые веса игнорируются, не становятся NaN', () => {
    const p = makePlan();
    const weird: any = {
      ...p,
      workMax: { snatch: 100, cleanJerk: undefined, backSquat: 'нет' as any },
      inputSnapshot: { ...p.inputSnapshot, bodyweight: undefined, workMax: { snatch: 100, bad: 'x' } },
      wlMeetPlan: null,
    };
    const out: any = convertPlanWeights(weird, 'lb');
    expect(out.workMax.snatch).toBeCloseTo(kgToLb(100), 6);
    expect(out.workMax.cleanJerk).toBeUndefined();
    expect(out.workMax.backSquat).toBe('нет');
    expect(out.inputSnapshot.bodyweight).toBeUndefined();
    expect(out.inputSnapshot.workMax.snatch).toBeCloseTo(kgToLb(100), 6);
    expect(out.inputSnapshot.workMax.bad).toBe('x');
    expect(out.wlMeetPlan).toBeNull();
  });
});

describe('JSON export/import', () => {
  it('round-trip kg: deep equal плана, конверт корректен', () => {
    const p = makePlan();
    const before = JSON.stringify(p);
    const raw = exportPlanJson(p, {
      exportedAt: '2026-12-16T00:00:00.000Z',
      athleteName: 'Атлет',
    });
    expect(JSON.stringify(p)).toBe(before);
    const payload = JSON.parse(raw);
    expect(payload.format).toBe(PLAN_IO_FORMAT);
    expect(payload.version).toBe(PLAN_IO_VERSION);
    expect(payload.unit).toBe('kg');
    expect(payload.exportedAt).toBe('2026-12-16T00:00:00.000Z');
    expect(payload.athleteName).toBe('Атлет');

    const res = importPlanJson(raw);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.plan).toEqual(p);
      expect(res.warnings).toEqual([]);
    }
  });

  it('round-trip lb: веса в фунтах, обратно сходятся, невесовые поля равны', () => {
    const p = makePlan();
    const raw = exportPlanJson(p, { unit: 'lb', exportedAt: '2026-12-16T00:00:00.000Z' });
    const payload = JSON.parse(raw);
    expect(payload.unit).toBe('lb');
    expect(payload.plan.workMax.snatch).toBeCloseTo(100 / KG_PER_LB, 4);
    expect(payload.plan.workMax.snatch).toBeCloseTo(220.4623, 4);
    const firstEx = payload.plan.weeksData[0].sessions[0].exercises[0];
    const origEx = p.weeksData[0].sessions[0].exercises[0];
    expect(firstEx.weight).toBeCloseTo(origEx.weight / KG_PER_LB, 4);
    expect(firstEx.workSets[0].weight).toBeCloseTo(origEx.workSets[0].weight / KG_PER_LB, 4);
    expect(payload.plan.wlMeetPlan.total).toBeCloseTo(200 / KG_PER_LB, 4);

    const res = importPlanJson(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const back = res.plan;
    expect(back.id).toBe(p.id);
    expect(back.mode).toBe(p.mode);
    expect(back.goal).toBe(p.goal);
    expect(back.level).toBe(p.level);
    expect(back.weeks).toBe(p.weeks);
    expect(back.patternId).toBe(p.patternId);
    expect(back.weeksData.map((w) => w.week)).toEqual(p.weeksData.map((w) => w.week));
    expect(
      back.weeksData.map((w) => w.sessions.map((s) => s.exercises.map((e) => `${e.id}|${e.name}|${e.sets}|${e.reps}`))),
    ).toEqual(
      p.weeksData.map((w) => w.sessions.map((s) => s.exercises.map((e) => `${e.id}|${e.name}|${e.sets}|${e.reps}`))),
    );
    expect(back.workMax.snatch).toBeCloseTo(100, 4);
    expect(back.workMax.cleanJerk).toBeCloseTo(120, 4);
    expect(back.workMax.backSquat).toBeCloseTo(160, 4);
    expect(back.inputSnapshot!.bodyweight).toBeCloseTo(80, 4);
    expect(back.wlMeetPlan!.snatch.opener).toBeCloseTo(80, 4);
    expect(back.wlMeetPlan!.snatch.warmup[0].weight).toBeCloseTo(40, 4);
    expect(back.wlMeetPlan!.cleanJerk.warmup[1].weight).toBeCloseTo(75, 4);
    expect(back.wlMeetPlan!.total).toBeCloseTo(200, 4);
    expectPlanWeightsCloseTo(p, back, 4);
  });

  it('ошибки импорта JSON: битый JSON, format/version/unit, нет weeksData, неверный mode', () => {
    const p = makePlan();
    const raw = exportPlanJson(p, { exportedAt: '2026-12-16T00:00:00.000Z' });
    const base = JSON.parse(raw);

    const badJson = importPlanJson('{не json');
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) expect(badJson.error).toContain('JSON');

    const wrongFormat = importPlanJson(JSON.stringify({ ...base, format: 'other-format' }));
    expect(wrongFormat.ok).toBe(false);

    const wrongVersion = importPlanJson(JSON.stringify({ ...base, version: 99 }));
    expect(wrongVersion.ok).toBe(false);

    const wrongUnit = importPlanJson(JSON.stringify({ ...base, unit: 'stone' }));
    expect(wrongUnit.ok).toBe(false);
    if (!wrongUnit.ok) expect(wrongUnit.error).toContain('kg');

    const noWeeks = JSON.parse(JSON.stringify(base));
    delete noWeeks.plan.weeksData;
    const noWeeksRes = importPlanJson(JSON.stringify(noWeeks));
    expect(noWeeksRes.ok).toBe(false);

    const badMode = JSON.parse(JSON.stringify(base));
    badMode.plan.mode = 'crossfit';
    const badModeRes = importPlanJson(JSON.stringify(badMode));
    expect(badModeRes.ok).toBe(false);

    const noPlan = importPlanJson(JSON.stringify({ ...base, plan: null }));
    expect(noPlan.ok).toBe(false);
  });

  it('импорт отклоняет дублирующиеся номера недель weeksData[].week', () => {
    const p = makePlan();
    const base = JSON.parse(exportPlanJson(p, { exportedAt: '2026-12-16T00:00:00.000Z' }));
    const dup = JSON.parse(JSON.stringify(base));
    dup.plan.weeksData[1].week = dup.plan.weeksData[0].week;
    const res = importPlanJson(JSON.stringify(dup));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain('повторяется');
  });

  it('миграция старого плана: rationale/validation/inputSnapshot/taper/phase/workSets/тотал/weeks', () => {
    const oldPlan: any = {
      id: 'old_plan',
      mode: 'weightlifting',
      goal: 'strength',
      level: 'beginner',
      patternId: 'legacy',
      workMax: { snatch: 50 },
      weeksData: [
        {
          week: 1,
          sessions: [
            {
              day: 1,
              week: 1,
              sessionTag: 'snatch_day',
              character: 'тяж',
              exercises: [
                {
                  id: 'snatch',
                  name: 'Рывок',
                  group: 'olympic',
                  pattern: 'snatch',
                  role: 'primary',
                  character: 'тяж',
                  sets: 3,
                  reps: '3x3',
                  rir: 2,
                  weight: 40,
                },
              ],
            },
          ],
        },
      ],
    };
    const raw = JSON.stringify({
      format: PLAN_IO_FORMAT,
      version: PLAN_IO_VERSION,
      unit: 'kg',
      exportedAt: '2026-12-16T00:00:00.000Z',
      plan: oldPlan,
    });
    const res = importPlanJson(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const p: any = res.plan;
    expect(res.warnings.some((w) => w.includes('Добавлены отсутствующие поля'))).toBe(true);
    expect(p.rationale).toEqual([]);
    expect(p.validation).toEqual({ ok: true, warnings: [], errors: [] });
    expect(p.inputSnapshot).toEqual({});
    expect(p.weeks).toBe(1);
    expect(p.weeksData[0].taper).toBe(false);
    expect(p.weeksData[0].phase).toBe('accumulation');
    expect(p.weeksData[0].totalSets).toBe(3);
    expect(p.weeksData[0].totalTonnage).toBe(360);
    const ex = p.weeksData[0].sessions[0].exercises[0];
    expect(ex.workSets).toHaveLength(3);
    expect(ex.sets).toBe(3);
    expect(ex.workSets[0]).toMatchObject({ reps: 3, rir: 2, weight: 40, pct: 0 });
  });
});

describe('importPlanJson: структурная валидация/нормализация', () => {
  const baseEnvelope = () => JSON.parse(exportPlanJson(makePlan(), { exportedAt: '2026-12-16T00:00:00.000Z' }));

  it('malformed структуры → ok:false с ошибкой «Некорректная структура плана»', () => {
    const cases: Array<[string, (b: any) => void]> = [
      [
        'weeksData:[null]',
        (b) => {
          b.plan.weeksData = [null];
        },
      ],
      [
        'sessions:[null]',
        (b) => {
          b.plan.weeksData[0].sessions = [null];
        },
      ],
      [
        'exercises:[null]',
        (b) => {
          b.plan.weeksData[0].sessions[0].exercises = [null];
        },
      ],
      [
        'workMax:null',
        (b) => {
          b.plan.workMax = null;
        },
      ],
      [
        'weeksData не массив',
        (b) => {
          b.plan.weeksData = { week: 1 };
        },
      ],
    ];
    for (const [label, mutate] of cases) {
      const b = baseEnvelope();
      mutate(b);
      const res = importPlanJson(JSON.stringify(b));
      expect(res.ok, label).toBe(false);
      if (!res.ok) {
        expect(res.error, label).toContain('Некорректная структура плана');
        expect(res.error.length, label).toBeGreaterThan('Некорректная структура плана: '.length);
      }
    }
  });

  it('отсутствие workMax → ok:true + warning + {}', () => {
    const b = baseEnvelope();
    delete b.plan.workMax;
    const res = importPlanJson(JSON.stringify(b));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.workMax).toEqual({});
    expect(res.warnings.some((w) => w.includes('workMax'))).toBe(true);
  });

  it('отсутствие name и workSets → name из id, workSets синтезированы, sets === workSets.length', () => {
    const b = baseEnvelope();
    const ex = b.plan.weeksData[0].sessions[0].exercises[0];
    delete ex.workSets;
    delete ex.name;
    ex.sets = 3;
    ex.reps = '5';
    ex.weight = 60;
    ex.rir = 2;
    const res = importPlanJson(JSON.stringify(b));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const next = res.plan.weeksData[0].sessions[0].exercises[0];
    expect(next.name).toBe(next.id);
    expect(next.workSets).toHaveLength(3);
    expect(next.sets).toBe(next.workSets.length);
    expect(next.workSets[0]).toMatchObject({ reps: 5, rir: 2, weight: 60 });
    expect(res.warnings.some((w) => w.includes('workSets'))).toBe(true);
  });

  it('импорт плана с частичным workMax → usedPlaceholderWorkMax непустой', () => {
    const partial = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { snatch: 100, backSquat: 160 },
    } as any);
    const res = importPlanJson(exportPlanJson(partial, { exportedAt: '2026-12-16T00:00:00.000Z' }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(Array.isArray(res.plan.usedPlaceholderWorkMax)).toBe(true);
    expect(res.plan.usedPlaceholderWorkMax!.length).toBeGreaterThan(0);
    expect(res.plan.usedPlaceholderWorkMax).toContain('cleanJerk');
  });

  it('импорт полного плана (exportPlanJson с полным workMax) → usedPlaceholderWorkMax undefined', () => {
    const full = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { snatch: 100, cleanJerk: 120, backSquat: 160, frontSquat: 140, deadlift: 180, overheadPress: 60 },
    } as any);
    expect(full.usedPlaceholderWorkMax).toBeUndefined();
    const res = importPlanJson(exportPlanJson(full, { exportedAt: '2026-12-16T00:00:00.000Z' }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.usedPlaceholderWorkMax).toBeUndefined();
  });

  it('дозаполняет id/goal/level/patternId, day/week, приводит числовые строки и weeks = weeksData.length', () => {
    const b = baseEnvelope();
    const pl = b.plan;
    delete pl.id;
    pl.goal = 'power';
    delete pl.level;
    delete pl.patternId;
    const sess0 = pl.weeksData[0].sessions[0];
    const sess1 = pl.weeksData[0].sessions[1];
    delete sess0.day;
    delete sess0.week;
    delete sess1.day;
    delete sess1.week;
    const ex = sess0.exercises[0];
    ex.weight = String(ex.weight);
    ex.reps = '5';
    ex.rir = String(ex.rir);
    ex.sets = String(ex.sets);
    const ws0 = ex.workSets[0];
    ws0.reps = String(ws0.reps);
    ws0.weight = String(ws0.weight);
    ws0.rir = String(ws0.rir);
    ws0.pct = String(ws0.pct ?? 0);
    ws0.restSeconds = String(ws0.restSeconds ?? 120);
    ws0.rpe = '8.5';
    pl.weeks = 99;

    const res = importPlanJson(JSON.stringify(b));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const p: any = res.plan;
    expect(typeof p.id).toBe('string');
    expect(p.id).toMatch(/^ss_imp_/);
    expect(p.goal).toBe('strength');
    expect(p.level).toBe('intermediate');
    expect(typeof p.patternId).toBe('string');
    expect(p.patternId.length).toBeGreaterThan(0);
    expect(p.weeks).toBe(pl.weeksData.length);
    expect(p.weeksData[0].sessions[0].day).toBe(1);
    expect(p.weeksData[0].sessions[0].week).toBe(p.weeksData[0].week);
    expect(p.weeksData[0].sessions[1].day).toBe(2);
    const nex = p.weeksData[0].sessions[0].exercises[0];
    expect(typeof nex.weight).toBe('number');
    expect(typeof nex.reps).toBe('number');
    expect(typeof nex.rir).toBe('number');
    expect(typeof nex.sets).toBe('number');
    const nws = nex.workSets[0];
    expect(typeof nws.reps).toBe('number');
    expect(typeof nws.weight).toBe('number');
    expect(typeof nws.rir).toBe('number');
    expect(typeof nws.pct).toBe('number');
    expect(typeof nws.restSeconds).toBe('number');
    expect(nws.rpe).toBe(8.5);
    expect(res.warnings.some((w) => w.includes('id'))).toBe(true);

    // Второй импорт без id получает другой уникальный id.
    const b2 = baseEnvelope();
    delete b2.plan.id;
    const res2 = importPlanJson(JSON.stringify(b2));
    expect(res2.ok).toBe(true);
    if (res2.ok) expect(res2.plan.id).not.toBe(p.id);
  });
});

const CSV_HDR =
  'Неделя;Фаза;День;Тренировка;Характер;Упражнение;Сеты;Повторы;Вес;%ПМ;RIR;Темп;Отдыхс;Дист;ВремяCap;Комментарий';

function makeCsvRow(overrides: Record<string, string> = {}): string {
  const base: Record<string, string> = {
    Неделя: '1',
    Фаза: 'accumulation',
    День: '1',
    Тренировка: 'strength_day',
    Характер: 'тяж',
    Упражнение: 'Присед',
    Сеты: '3',
    Повторы: '3x3',
    Вес: '100',
    '%ПМ': '80',
    RIR: '2',
    Темп: '2-0-1-0',
    Отдыхс: '180',
    Дист: '',
    ВремяCap: '',
    Комментарий: 'Коммент',
    ...overrides,
  };
  return CSV_HDR.split(';')
    .map((h) => base[h] ?? '')
    .join(';');
}

describe('CSV export/import', () => {
  it('exportPlanCsv === buildStrengthCsv (единый источник, 16 колонок)', () => {
    const p = makePlan();
    const csv = exportPlanCsv(p);
    expect(csv).toBe(buildStrengthCsv(p));
    expect(csv.split('\n')[0]).toBe(CSV_HDR);
  });

  it('round-trip CSV: недели/сессии/упражнения/сеты/повторы/вес/pct/rir/комментарий совпадают', () => {
    const p = makePlan();
    const csv = exportPlanCsv(p);
    const res = importPlanCsv(csv);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const imported = res.plan;
    expect(imported.mode).toBe('weightlifting');
    expect(imported.goal).toBe('strength');
    expect(imported.level).toBe('intermediate');
    expect(imported.patternId).toBe('imported-csv');
    expect(imported.rationale).toContain('Импорт CSV');
    expect(imported.workMax).toEqual({});
    expect(imported.weeksData.map((w) => w.week)).toEqual(
      Array.from(new Set(p.weeksData.map((w) => w.week))).sort((a, b) => a - b),
    );
    const rows = strengthExportRows(p);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      const wk = imported.weeksData.find((w) => w.week === r.week);
      expect(wk, `неделя ${r.week}`).toBeTruthy();
      if (!wk) continue;
      expect(wk.phase).toBe(r.phase);
      const sess = wk.sessions.find((s) => s.day === r.day);
      expect(sess, `день ${r.week}/${r.day}`).toBeTruthy();
      if (!sess) continue;
      expect(sess.sessionTag).toBe(r.tag);
      expect(sess.character).toBe(r.character);
      const ex = sess.exercises.find((e) => e.name === r.exercise);
      expect(ex, `упражнение ${r.exercise}`).toBeTruthy();
      if (!ex) continue;
      expect(ex.id).toBeTruthy();
      expect(ex.group).toBe('custom');
      expect(ex.pattern).toBe('custom');
      expect(ex.role).toBe('accessory');
      expect(ex.character).toBe(r.character);
      expect(ex.sets).toBe(r.sets);
      expect(ex.reps).toBe(r.reps);
      expect(ex.weight).toBe(r.weight);
      expect(ex.rir).toBe(r.rir);
      expect(ex.tempo).toBe(r.tempo);
      expect(ex.restSeconds).toBe(r.rest);
      expect(ex.comment).toBe(r.comment);
      expect(ex.workSets).toHaveLength(r.sets);
      const firstReps = Number((r.reps.match(/\d+/) || ['5'])[0]);
      expect(ex.workSets[0]).toMatchObject({
        reps: firstReps > 0 ? firstReps : 5,
        rir: r.rir,
        weight: r.weight,
        pct: r.pct,
        tempo: r.tempo,
        restSeconds: r.rest,
      });
    }
  });

  it('CSV round-trip сохраняет Дист/ВремяCap strongman carry (20м / 60с)', () => {
    const p: any = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { yokeWalk: 200, farmersWalk: 140 },
      equipment: ['barbell', 'other'],
    } as any);
    const allExercises = p.weeksData.flatMap((w: any) => w.sessions.flatMap((s: any) => s.exercises));
    const carry = allExercises.find(
      (e: any) => e.workSets?.[0]?.distanceM != null || e.workSets?.[0]?.timeCapS != null,
    );
    expect(carry, 'в strongman-плане есть переноска с distanceM/timeCapS').toBeTruthy();
    for (const ws of carry.workSets) {
      ws.distanceM = 20;
      ws.timeCapS = 60;
    }
    const csv = exportPlanCsv(p);
    // В CSV-строках переноски есть значения в колонках 14/15.
    expect(csv).toContain(';20;60;');
    const res = importPlanCsv(csv, { mode: 'strongman' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const importedCarry = res.plan.weeksData
      .flatMap((w) => w.sessions.flatMap((s) => s.exercises))
      .find((e) => e.name === carry.name);
    expect(importedCarry).toBeTruthy();
    expect(importedCarry!.workSets[0]).toMatchObject({ distanceM: 20, timeCapS: 60 });
    for (const ws of importedCarry!.workSets) {
      expect(ws.distanceM).toBe(20);
      expect(ws.timeCapS).toBe(60);
    }
  });

  it('CSV: кавычки (; и "" внутри), BOM, CRLF, пустые строки и opts.mode', () => {
    const csv =
      '\uFEFF' +
      CSV_HDR +
      '\r\n' +
      ';;;\r\n' +
      '1;accumulation;1;strength_day;тяж;"Присед; ""тяжёлый""";3;3x3;100;80;2;2-0-1-0;180;;;"Коммент; с ; точкой"\r\n' +
      '\r\n';
    const res = importPlanCsv(csv);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const ex = res.plan.weeksData[0].sessions[0].exercises[0];
    expect(ex.name).toBe('Присед; "тяжёлый"');
    expect(ex.comment).toBe('Коммент; с ; точкой');
    expect(ex.sets).toBe(3);
    expect(ex.reps).toBe('3x3');
    expect(ex.weight).toBe(100);
    expect(ex.rir).toBe(2);
    expect(ex.tempo).toBe('2-0-1-0');
    expect(ex.restSeconds).toBe(180);
    expect(ex.workSets).toHaveLength(3);
    expect(ex.workSets[0]).toMatchObject({
      reps: 3,
      rir: 2,
      weight: 100,
      pct: 80,
      tempo: '2-0-1-0',
      restSeconds: 180,
    });
    expect(res.plan.weeksData[0].phase).toBe('accumulation');

    const sm = importPlanCsv(csv, { mode: 'strongman' });
    expect(sm.ok).toBe(true);
    if (sm.ok) expect(sm.plan.mode).toBe('strongman');
  });

  it('CSV-ошибки: пусто, нет заголовка/колонок, нечисловые неделя/день/сеты', () => {
    expect(importPlanCsv('').ok).toBe(false);
    expect(importPlanCsv('   \n\t').ok).toBe(false);
    expect(importPlanCsv('1;accumulation;1;tag;тяж;Ex;3;5;50;70;2;2-0-1-0;120;;;c').ok).toBe(false);
    expect(importPlanCsv(CSV_HDR + '\n').ok).toBe(false);

    const noWeekHeader = CSV_HDR.split(';')
      .filter((h) => h !== 'Неделя')
      .join(';');
    const noWeek = importPlanCsv(`${noWeekHeader}\n${makeCsvRow()}`);
    expect(noWeek.ok).toBe(false);
    if (!noWeek.ok) expect(noWeek.error).toContain('Неделя');

    const noExHeader = CSV_HDR.split(';')
      .filter((h) => h !== 'Упражнение')
      .join(';');
    const noEx = importPlanCsv(`${noExHeader}\n${makeCsvRow()}`);
    expect(noEx.ok).toBe(false);
    if (!noEx.ok) expect(noEx.error).toContain('Упражнение');

    for (const [col, val] of [
      ['Неделя', 'abc'],
      ['Неделя', '0'],
      ['День', 'x'],
      ['Сеты', 'три'],
    ] as const) {
      const res = importPlanCsv(`${CSV_HDR}\n${makeCsvRow({ [col]: val })}`);
      expect(res.ok, `${col}=${val}`).toBe(false);
    }
  });
});

describe('buildCoachPackageHtml', () => {
  it('содержит попытки wlMeetPlan, тотал и методику/why из печати', () => {
    const p = makePlan();
    const before = JSON.stringify(p);
    const html = buildCoachPackageHtml(p);
    expect(JSON.stringify(p)).toBe(before);
    expect(html).toContain('data-coach-attempts');
    expect(html).toContain('80 kg');
    expect(html).toContain('85 kg');
    expect(html).toContain('90 kg');
    expect(html).toContain('100 kg');
    expect(html).toContain('105 kg');
    expect(html).toContain('110 kg');
    expect(html).toContain('200 kg');
    expect(html).toContain('тотал');
    expect(html).toContain('Методика тренинга');
    expect(html).toContain('Что / зачем / почему');
    expect(html.indexOf('data-coach-attempts')).toBeLessThan(html.lastIndexOf('</body>'));
  });

  it('без wlMeetPlan не падает и пишет «нет данных»', () => {
    const p = makePlan();
    const withNull = buildCoachPackageHtml({ ...p, wlMeetPlan: null });
    expect(withNull).toContain('data-coach-attempts');
    expect(withNull).toContain('нет данных');
    const { wlMeetPlan: _omit, ...noProp } = p as any;
    const withUndefined = buildCoachPackageHtml(noProp as StrengthSportPlan);
    expect(withUndefined).toContain('data-coach-attempts');
    expect(withUndefined).toContain('нет данных');
  });

  it('unit lb: базовая печать остаётся в кг (подписи «кг» верны), секция попыток — в lb', () => {
    const p = makePlan();
    const before = JSON.stringify(p);
    const html = buildCoachPackageHtml(p);
    expect(html).not.toContain('176.37');
    const htmlLb = buildCoachPackageHtml(p, { unit: 'lb' });
    expect(JSON.stringify(p)).toBe(before);
    expect(htmlLb).toContain('data-coach-attempts');
    // База — кг: вес первой строки таблицы совпадает с kg-значением и подписан «кг».
    const firstRow = strengthExportRows(p)[0];
    expect(firstRow).toBeTruthy();
    expect(htmlLb).toContain(`${firstRow.weight}кг`);
    expect(htmlLb).not.toMatch(/176\.37\s*кг/);
    expect(htmlLb).not.toContain('176.37 кг');
    // Секция попыток — в lb (2 знака), без кг-подписей.
    const attempts = htmlLb.slice(htmlLb.indexOf('data-coach-attempts'));
    expect(attempts).toContain('176.37 lb');
    expect(attempts).toContain('187.39 lb');
    expect(attempts).toContain('198.42 lb');
    expect(attempts).toContain('220.46 lb');
    expect(attempts).toContain('231.49 lb');
    expect(attempts).toContain('242.51 lb');
    expect(attempts).toContain('440.92 lb');
    expect(attempts).not.toContain('кг');
    expect(attempts).toContain('тотал');
    expect(htmlLb).toContain('Методика тренинга');
  });

  it('HTML-esc имени атлета (XSS)', () => {
    const p = makePlan();
    const html = buildCoachPackageHtml(p, { athleteName: '<script>alert(1)</script>' });
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});
