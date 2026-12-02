/**
 * #1 «Витамины A/E/K не учитываются планировщиком» — замок разделения:
 *
 *  • ДВИЖОК (подбор продуктов) читает A/E/K только из `micros` — канон калиброван на этих
 *    данных; расширение на `vitamins_100g` сдвигало состав (замер: руч/c1500/3/тр 2.70 % > 2 %,
 *    «не-еда» 10 → 12, дней с рыбой 12 → 11, Ca < 70 % 0 → 1), поэтому оно запрещено до
 *    перекалибровки пулов и порогов.
 *  • ОТЧЁТ/КАРТОЧКИ читают полный факт (`micros` + `vitamins_100g`) через
 *    `getReportMicroFromFood` / `sumMicrosForReport`: пользователь видит реальные A/E/K,
 *    а не ложный «0 / нет данных».
 */
import { describe, it, expect } from 'vitest';
import { FOOD_DB } from '../../../../../core/nutrition-database';
import { getMicroFromFood, getReportMicroFromFood } from '../planner-micro-reader';
import { sumMicros, sumMicrosForReport, analyzeMicroCoverage } from '../planner-micro-coverage';
import { buildDayPlan, type MealPlanInput } from '../meal-plan-engine';
import { buildDayTargets } from '../planner-day-targets';

const food = (id: string) => FOOD_DB.find((f) => f.id === id) as any;

describe('#1: витамины A/E/K — отчёт видит факт, подбор не сдвигается', () => {
  it('движковый читатель НЕ берёт A/E/K из vitamins_100g (канон подбора)', () => {
    // У этих продуктов значения лежат только в v2-контейнере.
    expect(getMicroFromFood(food('salmon'), 'VitA')).toBe(0);
    expect(getMicroFromFood(food('salmon'), 'VitE')).toBe(0);
    expect(getMicroFromFood(food('egg_whole'), 'VitK')).toBe(0);
  });

  it('отчётный читатель отдаёт фактические значения из vitamins_100g', () => {
    expect(getReportMicroFromFood(food('salmon'), 'VitA')).toBe(12);
    expect(getReportMicroFromFood(food('salmon'), 'VitE')).toBe(1.8);
    expect(getReportMicroFromFood(food('egg_whole'), 'VitK')).toBe(0.3);
  });

  it('отчётный читатель не конвертирует единицы: печень 9000 мкг A остаётся 9000', () => {
    // Раньше здесь стояло IU→мкг деление (>3000) и печень превращалась в 2702 мкг.
    expect(getReportMicroFromFood(food('beef_liver_stewed'), 'VitA')).toBe(9000);
    expect(getMicroFromFood(food('beef_liver_stewed'), 'VitA')).toBe(9000);
  });

  it('прочие нутриенты отчётного читателя совпадают с движковым (VitD IU→мкг не задет)', () => {
    for (const f of ['salmon', 'egg_whole', 'kale']) {
      for (const k of ['Ca', 'Fe', 'Mg', 'Zn', 'K', 'VitD', 'VitB12', 'Omega3']) {
        expect(getReportMicroFromFood(food(f), k), `${f}/${k}`).toBe(getMicroFromFood(food(f), k));
      }
    }
  });

  it('сумматор отчёта видит A/E/K на дне, движковый — только то, что в micros', () => {
    const items = [
      { id: 'salmon', amount: 150 },
      { id: 'kale', amount: 100 },
      { id: 'beef_liver_stewed', amount: 100 },
    ];
    const canon = sumMicros(items as any, FOOD_DB as any);
    const report = sumMicrosForReport(items as any, FOOD_DB as any);
    expect(Number(report.VitA)).toBeGreaterThan(Number(canon.VitA || 0));
    expect(Number(report.VitE)).toBeGreaterThan(Number(canon.VitE || 0));
    expect(Number(report.VitK)).toBeGreaterThan(0);
    // Ca/Fe и прочие ключи сумматоры считают одинаково — расширены только A/E/K.
    expect(Number(report.Ca)).toBe(Number(canon.Ca));
    expect(Number(report.Fe)).toBe(Number(canon.Fe));
  });

  it('сумматор отчёта без данных A/E/K не выдумывает ключ (known=false, не 0)', () => {
    const report = sumMicrosForReport([{ id: 'rice_white', amount: 100 }] as any, FOOD_DB as any);
    expect(Object.prototype.hasOwnProperty.call(report, 'VitA')).toBe(false);
  });
});

describe('#1: ноты и витрина дня не спорят с полным фактом', () => {
  const cases = [
    { w: 80, lbm: 65, bf: 18, sex: 'male' as const, mc: 4, tr: true },
    { w: 90, lbm: 73, bf: 19, sex: 'male' as const, mc: 6, tr: false },
    { w: 50, lbm: 41, bf: 18, sex: 'female' as const, mc: 6, tr: true },
  ];
  const plans = cases.map((c) => {
    const tgt: any = buildDayTargets({
      weightKg: c.w,
      presetGPerKg: 2.0,
      fatFloorGPerKg: 0.8,
      kbjuMode: 'auto',
      goal: 'maintenance',
      dietStyle: 'classic',
    } as any);
    const plan: any = buildDayPlan({
      weightKg: c.w,
      lbmKg: c.lbm,
      bodyFatPct: c.bf,
      sex: c.sex,
      goalKcal: tgt.kcal,
      goalProteinG: tgt.protein,
      goalFatG: tgt.fats,
      goalCarbsG: tgt.carbs,
      mealsCount: c.mc,
      isTrainingDay: c.tr,
      trainStartMin: c.tr ? 18 * 60 : undefined,
      trainDurationMin: 75,
      allowIntraWorkout: true,
      budget: 'medium',
      dayOffset: 0,
      cyclePhase: 'none',
      variety: 'medium',
      goal: 'maintenance',
    } as unknown as MealPlanInput);
    const items = (plan.meals || []).flatMap((m: any) =>
      (m.items || []).map((x: any) => ({ id: x.id, amount: x.amount })),
    );
    const report = analyzeMicroCoverage(sumMicrosForReport(items, FOOD_DB as any), c.sex, c.w, 'none' as any, c.tr)
      .coverage as any[];
    return { c, plan, items, report };
  });

  it('microSummary: A/E/K известны и совпадают с полным фактом', () => {
    for (const { c, plan, report } of plans) {
      const cov = (plan.microSummary?.coverage || []) as any[];
      expect(cov.length, 'качество full').toBeGreaterThan(0);
      for (const k of ['VitA', 'VitE', 'VitK']) {
        const shown = cov.find((x) => x.nutrient === k);
        const fact = report.find((x) => x.nutrient === k);
        expect(shown?.known, `${c.w}/${c.mc}/${k}: known`).toBe(true);
        expect(shown?.pct, `${c.w}/${c.mc}/${k}: pct`).toBe(fact?.pct);
      }
    }
  });

  it('нота «Витамин E: X мг из Y мг» называет полный факт', () => {
    for (const { c, plan, items } of plans) {
      const note = (plan.notes || []).find((n: any) => typeof n === 'string' && n.includes('Витамин E:'));
      if (!note) continue;
      const m = String(note).match(/E ([\d.,]+) мг из/);
      expect(m, `формат ноты: ${String(note).slice(0, 80)}`).toBeTruthy();
      const fact = Number(sumMicrosForReport(items, FOOD_DB as any).VitE || 0);
      expect(Number(String(m![1]).replace(',', '.')), `${c.w}/${c.mc}: нота vs факт`).toBe(Math.round(fact));
    }
  });

  it('нота A/E/K не объявляет дефицит, которого нет в полном факте', () => {
    for (const { c, plan, report } of plans) {
      for (const n of plan.notes || []) {
        if (typeof n !== 'string') continue;
        const m = n.match(/^(?:🟡|⚠)\s*(?:Дефицит\s+)?(VitA|VitE|VitK)\b/);
        if (!m) continue;
        const fact = report.find((x) => x.nutrient === m[1]);
        expect(fact, `${c.w}/${c.mc}: ${m[1]} в покрытии`).toBeTruthy();
        expect(['deficit', 'low'], `${c.w}/${c.mc}: ${n}`).toContain(fact!.status);
      }
    }
  });
});
