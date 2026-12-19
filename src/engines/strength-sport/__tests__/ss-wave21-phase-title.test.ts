/**
 * ss-wave21-phase-title.test.ts — волна 21 (F-8): пользовательское название блока
 * недели (`phaseTitle`): setWeekPhaseTitleInPlan (trim/очистка/no-op/error/>60),
 * неизменность входа, обновление validation/buildWarningsStale и сохранение поля
 * при duplicateWeekInPlan/moveWeekInPlan (F-1 W21-A) + отображение в печати/ICS.
 */
import { describe, expect, it } from 'vitest';
import { buildStrengthSportPlan, validateStrengthSportPlan } from '../strength-sport-builder.engine';
import { duplicateWeekInPlan, moveWeekInPlan, setWeekPhaseTitleInPlan } from '../strength-sport-plan-edit.engine';
import { buildStrengthIcs, buildStrengthPrintHtml } from '../strength-sport-export';
import { exportPlanJson, importPlanJson } from '../strength-sport-plan-io.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

const TA_WM = {
  snatch: 85,
  cleanJerk: 105,
  backSquat: 150,
  frontSquat: 125,
  deadlift: 180,
  overheadPress: 60,
};

function makePlan(id = 'p-w21-phase-title'): StrengthSportPlan {
  const built = buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 3,
    daysPerWeek: 2,
    bodyweight: 82,
    sex: 'male',
    workMax: { ...TA_WM },
  } as any) as StrengthSportPlan;
  return { ...built, id };
}

describe('Волна 21 (F-8): setWeekPhaseTitleInPlan', () => {
  it('устанавливает title с trim, меняет только целевую неделю, вход не мутирован, buildWarningsStale/validation обновлены', () => {
    const plan = makePlan();
    const before = JSON.stringify(plan);
    const res = setWeekPhaseTitleInPlan(plan, { week: 2, title: '  Блок силы  ' });
    expect(res.ok, res.error).toBe(true);
    expect(res.changedWeeks).toEqual([2]);
    expect(res.warnings).toEqual([]);
    expect(JSON.stringify(plan)).toBe(before);
    expect('phaseTitle' in plan.weeksData[1]).toBe(false);

    const next = res.plan!;
    expect(next.weeksData[1].phaseTitle).toBe('Блок силы');
    expect(next.weeksData[0].phaseTitle).toBeUndefined();
    expect(next.weeksData[2].phaseTitle).toBeUndefined();
    expect(next.weeksData[1].sessions).toEqual(plan.weeksData[1].sessions);
    expect(next.buildWarningsStale).toBe(true);
    expect(next.validation).toBeTruthy();
    expect(validateStrengthSportPlan(next).errors).toEqual([]);
    expect((next.validation?.warnings || []).some((w) => w.includes('phaseTitle'))).toBe(false);
    expect(res.plan).not.toBe(plan);
    expect(res.plan!.weeksData[1]).not.toBe(plan.weeksData[1]);
  });

  it('очистка: null / пустая / только пробелы удаляют поле phaseTitle', () => {
    const base = makePlan();
    const withTitle = setWeekPhaseTitleInPlan(base, { week: 2, title: 'Пик' }).plan!;
    expect(withTitle.weeksData[1].phaseTitle).toBe('Пик');

    for (const title of [null, '', '   \t  ']) {
      const before = JSON.stringify(withTitle);
      const res = setWeekPhaseTitleInPlan(withTitle, { week: 2, title });
      expect(res.ok, res.error).toBe(true);
      expect(res.changedWeeks).toEqual([2]);
      expect(JSON.stringify(withTitle)).toBe(before);
      const cleared = res.plan!.weeksData[1] as any;
      expect(Object.prototype.hasOwnProperty.call(cleared, 'phaseTitle')).toBe(false);
      expect(cleared.phaseTitle).toBeUndefined();
    }
  });

  it('пустая/пробельная строка в старых данных нормализуется к отсутствию поля (changedWeeks [week])', () => {
    const plan = makePlan();
    (plan.weeksData[0] as any).phaseTitle = '   ';
    const res = setWeekPhaseTitleInPlan(plan, { week: 1, title: null });
    expect(res.ok).toBe(true);
    expect(res.changedWeeks).toEqual([1]);
    expect(Object.prototype.hasOwnProperty.call(res.plan!.weeksData[0], 'phaseTitle')).toBe(false);
  });

  it('неизменное значение (после trim) — no-op ok:true, changedWeeks [], warning, снимок не помечается', () => {
    const plan = setWeekPhaseTitleInPlan(makePlan(), { week: 2, title: 'Блок силы' }).plan!;
    const before = JSON.stringify(plan);
    const res = setWeekPhaseTitleInPlan(plan, { week: 2, title: '  Блок силы  ' });
    expect(res.ok).toBe(true);
    expect(res.changedWeeks).toEqual([]);
    expect(res.warnings.join(' ')).toContain('Название блока не изменилось');
    expect(JSON.stringify(plan)).toBe(before);
    expect(res.plan!.buildWarningsStale).toBe(plan.buildWarningsStale);

    // Очистка уже пустой недели — тоже no-op.
    const resEmpty = setWeekPhaseTitleInPlan(plan, { week: 1, title: null });
    expect(resEmpty.ok).toBe(true);
    expect(resEmpty.changedWeeks).toEqual([]);
    expect(resEmpty.warnings.join(' ')).toContain('Название блока не изменилось');
  });

  it('неделя не найдена/некорректный номер → error без плана', () => {
    const plan = makePlan();
    const before = JSON.stringify(plan);
    for (const loc of [
      { week: 99, title: 'X' },
      { week: NaN, title: 'X' },
      { week: 'abc' as any, title: 'X' },
    ]) {
      const res = setWeekPhaseTitleInPlan(plan, loc as any);
      expect(res.ok).toBe(false);
      expect(res.plan).toBeUndefined();
      expect(res.changedWeeks).toEqual([]);
      expect(res.error).toBeTruthy();
    }
    expect(setWeekPhaseTitleInPlan(null as any, { week: 1, title: 'X' }).ok).toBe(false);
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('строка >60 сохраняется как есть (не обрезается молча), validation даёт warning phaseTitle', () => {
    const longTitle = 'x'.repeat(61);
    const res = setWeekPhaseTitleInPlan(makePlan(), { week: 2, title: longTitle });
    expect(res.ok).toBe(true);
    expect(res.changedWeeks).toEqual([2]);
    expect(res.plan!.weeksData[1].phaseTitle).toBe(longTitle);
    const warnings = res.plan!.validation?.warnings || [];
    expect(warnings.some((w) => w.includes('phaseTitle длиннее 60 символов'))).toBe(true);
    expect(validateStrengthSportPlan(res.plan!).warnings.some((w) => w.includes('phaseTitle длиннее 60'))).toBe(true);
  });

  it('phaseTitle переживает duplicateWeekInPlan и moveWeekInPlan (контент едет с неделей)', () => {
    const titled = setWeekPhaseTitleInPlan(makePlan(), { week: 1, title: 'База' }).plan!;
    const dup = duplicateWeekInPlan(titled, { week: 1 });
    expect(dup.ok, dup.error).toBe(true);
    expect(dup.plan!.weeksData[0].phaseTitle).toBe('База');
    expect(dup.plan!.weeksData[1].phaseTitle).toBe('База');
    expect(dup.plan!.weeksData[2].phaseTitle).toBeUndefined();

    const planWithWeek2Title = setWeekPhaseTitleInPlan(makePlan(), { week: 2, title: 'Пик' }).plan!;
    const moved = moveWeekInPlan(planWithWeek2Title, { week: 2, dir: -1 });
    expect(moved.ok, moved.error).toBe(true);
    // Контент недели 2 (с title «Пик») переехал на позицию 0 и получил номер 1.
    expect(moved.plan!.weeksData[0].week).toBe(1);
    expect(moved.plan!.weeksData[0].phaseTitle).toBe('Пик');
    expect(moved.plan!.weeksData[1].phaseTitle).toBeUndefined();
  });

  it('phaseTitle переживает JSON export/import плана', () => {
    const titled = setWeekPhaseTitleInPlan(makePlan('p-w21-phase-io'), { week: 2, title: 'Блок силы' }).plan!;
    const raw = exportPlanJson(titled);
    const imported = importPlanJson(raw);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.plan.weeksData[1].phaseTitle).toBe('Блок силы');
      expect(imported.plan.weeksData[0].phaseTitle).toBeUndefined();
    }
  });

  it('печать и ICS включают phaseTitle, если он задан (и не меняют формат без поля)', () => {
    const plan = makePlan('p-w21-phase-print');
    const baseHtml = buildStrengthPrintHtml(plan);
    const baseIcs = buildStrengthIcs(plan, undefined, new Date('2026-12-18T01:02:03.000Z'));
    const titled = setWeekPhaseTitleInPlan(plan, { week: 2, title: 'Блок силы' }).plan!;
    const html = buildStrengthPrintHtml(titled);
    const ics = buildStrengthIcs(titled, undefined, new Date('2026-12-18T01:02:03.000Z'));

    expect(html).toContain('Н2 «Блок силы»');
    expect(ics).toContain('SUMMARY:weightlifting Н2 «Блок силы»');
    // Без phaseTitle разметка недели прежняя.
    expect(baseHtml).toContain('Н2:accumulation');
    expect(baseHtml).not.toContain('Н2 «');
    expect(baseIcs).toContain('SUMMARY:weightlifting Н2 ');
    expect(baseIcs).not.toContain('«Блок силы»');
  });
});
