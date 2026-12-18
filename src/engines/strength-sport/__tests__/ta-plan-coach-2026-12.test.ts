/**
 * ta-plan-coach-2026-12.test.ts — план-осознанный коуч ТА/стронга (волна 8).
 * Проверяет, что подсказки строятся из существующих полей/движков (без новых
 * порогов/PMID), сортировку, counts/summary, журнал/чек-ин и отсутствие мутаций.
 */
import { describe, it, expect } from 'vitest';
import { PLAN_COACH_DISCLAIMER, buildPlanCoach, type PlanCoachReport } from '../strength-sport-plan-coach.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import type { StrengthSportPlan } from '../strength-sport.types';

function basePlan(over: Record<string, any> = {}): StrengthSportPlan {
  return {
    id: 'p-coach',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    patternId: 'pattern-3',
    weeksData: [{ week: 1, phase: 'accumulation', deload: false, sessions: [] }],
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, deadlift: 180, frontSquat: 120, overheadPress: 70 },
    rationale: [],
    inputSnapshot: { mode: 'weightlifting', goal: 'strength', level: 'intermediate', weeks: 4, daysPerWeek: 3 },
    ...over,
  } as any;
}

function ids(r: PlanCoachReport): string[] {
  return r.tips.map((t) => t.id);
}

function logSet(over: Record<string, any> = {}): any {
  return {
    id: 'log-1',
    planId: 'p-coach',
    date: '2026-12-01',
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 5,
    actualWeightKg: 80,
    actualReps: 5,
    missedReps: 0,
    made: true,
    ts: 1000,
    ...over,
  };
}

describe('plan coach: сборка подсказок из существующих полей', () => {
  it('null-план → пустой отчёт с честным summary/disclaimer', () => {
    const r = buildPlanCoach(null);
    expect(r.tips).toEqual([]);
    expect(r.counts).toEqual({ warn: 0, info: 0 });
    expect(r.summary).toContain('Плана нет');
    expect(r.disclaimer).toBe(PLAN_COACH_DISCLAIMER);
    expect(r.hasLogs).toBe(false);
    expect(buildPlanCoach(undefined).tips).toEqual([]);
  });

  it('placeholder ПМ, ratioWarnings и validation.errors → warn с действиями', () => {
    const plan = basePlan({
      usedPlaceholderWorkMax: ['snatch', 'frontSquat'],
      ratioWarnings: [
        {
          id: 'snatch_cj',
          label: 'рывок/толчок',
          value: 0.95,
          band: [0.75, 0.9],
          text: 'Рывок/толчок 0.95 вне коридора 0.75–0.90',
          source: 'docs/TA-PLANNER-AUDIT-2026-11.md §6.3',
        },
      ],
      // Волна 15: коуч читает ЖИВУЮ проверку плана, а не снимок validation.
      // Дубль недели — реальная ошибка текущего плана; старый снимок игнорируется.
      validation: { ok: false, warnings: [], errors: ['Ошибка тестовая'] },
      weeksData: [
        { week: 1, phase: 'accumulation', deload: false, sessions: [] },
        { week: 1, phase: 'accumulation', deload: false, sessions: [] },
      ],
    });
    const r = buildPlanCoach(plan, { logs: [], checkins: [] });
    expect(ids(r)).toEqual(
      expect.arrayContaining(['coach_validation_errors', 'coach_placeholder', 'coach_ratio_snatch_cj']),
    );
    expect(r.tips[0].text).toContain('дубль номера недели 1');
    expect(r.tips[0].text).not.toContain('Ошибка тестовая');
    const ph = r.tips.find((t) => t.id === 'coach_placeholder')!;
    expect(ph.severity).toBe('warn');
    expect(ph.text).toContain('snatch, frontSquat');
    expect(ph.text).toContain('60/80/100/120');
    expect(ph.action).toEqual({ kind: 'step', step: 'params', label: 'К ПМ' });
    const ratio = r.tips.find((t) => t.id === 'coach_ratio_snatch_cj')!;
    expect(ratio.text).toContain('Рывок/толчок 0.95 вне коридора 0.75–0.90');
    expect(ratio.text).toContain('0.75–0.9');
    expect(ratio.source).toContain('docs/TA-PLANNER-AUDIT-2026-11.md');
    expect(r.tips[0].id).toBe('coach_validation_errors');
    expect(r.counts.warn).toBe(3);
  });

  it('volumeAudit, inolAudit (high week + session warnings), forecast и attemptBasis', () => {
    const plan = basePlan({
      volumeAudit: { weeks: [], highWeeks: [2], lowWeeks: [4], note: 'Заметка объёма' },
      inolAudit: {
        weeks: [
          {
            week: 2,
            phase: 'accumulation',
            compInol: 3.4,
            target: [2.0, 3.0],
            status: 'high',
            sessions: [
              {
                week: 2,
                day: 1,
                sessionTag: 'snatch_day',
                compInol: 1.2,
                strengthInol: 0.4,
                compReps: 20,
                warnings: ['INOL сессии > 2.0'],
              },
            ],
          },
        ],
        note: 'Заметка INOL',
        source: 'INOL_SOURCE',
      },
      forecast: {
        projectedMax: { snatch: 85, cleanJerk: 105 },
        totalRange: [180, 200],
        noisePct: 7,
        note: 'Прогноз-заметка',
        source: 'strength-sport-ta-forecast.engine.ts:15-25',
      },
      attemptBasis: 'projected',
    });
    const r = buildPlanCoach(plan, { logs: [], checkins: [] });
    expect(ids(r)).toEqual(
      expect.arrayContaining([
        'coach_volume_high',
        'coach_volume_low',
        'coach_inol_week_2',
        'coach_forecast',
        'coach_attempt_basis',
      ]),
    );
    expect(r.tips.find((t) => t.id === 'coach_inol_week_2')!.text).toContain('INOL 3.4');
    expect(r.tips.find((t) => t.id === 'coach_inol_week_2')!.text).toContain('2–3');
    expect(r.tips.some((t) => t.id.startsWith('coach_inol_session_2_1') && t.text === 'INOL сессии > 2.0')).toBe(true);
    expect(r.tips.find((t) => t.id === 'coach_forecast')!.text).toContain('180–200');
    expect(r.tips.find((t) => t.id === 'coach_forecast')!.text).toContain('±7%');
    expect(r.tips.find((t) => t.id === 'coach_attempt_basis')!.text).toContain('не от текущего ПМ');
  });

  it('даты, стронг без контеста, пик без даты, готовность, masters, female, mock/meet, авторегуляция', () => {
    const plan = basePlan({
      mode: 'strongman',
      goal: 'peaking',
      inputSnapshot: {
        mode: 'strongman',
        goal: 'peaking',
        level: 'intermediate',
        weeks: 4,
        daysPerWeek: 4,
        startDate: '2027-03-01',
        competitionDate: '2027-02-01',
      },
      readiness: {
        assessed: true,
        unlocked: false,
        stage: 'power_only',
        missing: ['overheadSquat'],
        note: 'Сначала база OHS',
      },
      masters: { ageGroup: 'M50', frequencyCap: 3, note: 'Masters-заметка', source: 'src' },
      female: {
        flags: ['kneePain'],
        prompts: ['Проверьте колено'],
        note: 'Скрининг-заметка',
        source: 'src',
        phasePolicy: 'Политика фаз',
        ironPrompt: 'Ферритин',
      },
      mockMeetWarnings: ['Mock-warning'],
      wlMeetPlan: { entryRuleWarning: '20-кг правило', rulesWarnings: ['Правило попыток'] },
      autoregulation: {
        level: 'high',
        flags: ['ACWR dangerous (1.7)'],
        advice: ['Снизьте объём'],
        note: 'Авторег-заметка',
        source: 'autoreg',
      },
    });
    const r = buildPlanCoach(plan, { logs: [], checkins: [] });
    expect(ids(r)).toEqual(
      expect.arrayContaining([
        'coach_dates_order',
        'coach_strongman_no_contest',
        'coach_readiness_power_only',
        'coach_masters_frequency',
        'coach_female_flags',
        'coach_meet_rules',
        'coach_autoregulation',
      ]),
    );
    expect(r.tips.find((t) => t.id === 'coach_dates_order')!.text).toContain('тейпер не построится');
    expect(r.tips.find((t) => t.id === 'coach_strongman_no_contest')!.action?.step).toBe('params');
    const peakOnly = buildPlanCoach(basePlan({ goal: 'peaking' }), { logs: [logSet()], checkins: [] });
    expect(ids(peakOnly)).toContain('coach_peaking_no_date');
    expect(peakOnly.tips.find((t) => t.id === 'coach_peaking_no_date')!.action?.step).toBe('athlete');
    expect(r.tips.find((t) => t.id === 'coach_masters_frequency')!.text).toContain('4 дн/нед выше капa 3');
    expect(r.tips.find((t) => t.id === 'coach_female_flags')!.severity).toBe('info');
    expect(r.tips.find((t) => t.id === 'coach_meet_rules')!.text).toContain('20-кг правило');
    expect(r.tips.find((t) => t.id === 'coach_meet_rules')!.text).toContain('Правило попыток');
    expect(r.tips.find((t) => t.id === 'coach_autoregulation')!.severity).toBe('warn');
    expect(r.tips.find((t) => t.id === 'coach_autoregulation')!.text).toContain('Снизьте объём');
  });

  it('Волна 13: частота masters по факту weeksData (5 запрошено → 3 в плане → нет coach_masters_frequency)', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 8,
      daysPerWeek: 5,
      age: 55,
      sex: 'male',
      workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, deadlift: 180, overheadPress: 70 },
    } as any);
    const maxSessions = Math.max(...plan.weeksData.map((w) => w.sessions.length));
    expect(maxSessions).toBe(3);
    expect(plan.masters?.frequencyCap).toBe(3);
    const r = buildPlanCoach(plan, { logs: [], checkins: [] });
    expect(ids(r)).not.toContain('coach_masters_frequency');
    expect(ids(r)).toContain('coach_masters');
    expect(r.tips.find((t) => t.id === 'coach_masters')!.severity).toBe('info');

    // Обратный кейс: реальное превышение (4 сессии в неделе при капе 3) — warn есть.
    const overPlan: any = JSON.parse(JSON.stringify(plan));
    const s0 = overPlan.weeksData[0].sessions[0];
    overPlan.weeksData[0].sessions.push({ ...s0, day: 4 });
    const rOver = buildPlanCoach(overPlan, { logs: [], checkins: [] });
    expect(ids(rOver)).toContain('coach_masters_frequency');
    expect(rOver.tips.find((t) => t.id === 'coach_masters_frequency')!.text).toContain('4 дн/нед выше капa 3');
  });

  it('masters без превышения — info; readiness assessed=false — info; autoregulation caution — info', () => {
    const plan = basePlan({
      inputSnapshot: { mode: 'weightlifting', goal: 'strength', level: 'intermediate', weeks: 4, daysPerWeek: 2 },
      masters: { ageGroup: 'M40', frequencyCap: 3, note: 'Masters-ок', source: 'src' },
      readiness: { assessed: false, unlocked: false, stage: 'full', missing: [], note: 'Не оценено' },
      autoregulation: { level: 'caution', flags: ['HRV caution'], advice: ['Совет'], note: 'n', source: 's' },
    });
    const r = buildPlanCoach(plan, { logs: [], checkins: [] });
    expect(r.tips.find((t) => t.id === 'coach_masters')?.severity).toBe('info');
    expect(r.tips.find((t) => t.id === 'coach_readiness_not_assessed')?.severity).toBe('info');
    expect(r.tips.find((t) => t.id === 'coach_autoregulation')?.severity).toBe('info');
  });

  it('weeklyLoadVolatility warning (порог существующего движка) и чек-ин через scoreCheckin', () => {
    const plan = basePlan({
      weeksData: [
        { week: 1, phase: 'accumulation', deload: false, taper: false, totalTonnage: 1000, sessions: [] },
        { week: 2, phase: 'accumulation', deload: false, taper: false, totalTonnage: 2000, sessions: [] },
        { week: 3, phase: 'accumulation', deload: false, taper: false, totalTonnage: 2000, sessions: [] },
      ],
    });
    const r = buildPlanCoach(plan, {
      logs: [],
      checkins: [{ date: '2026-12-01', eventFatigue: 1, grip: 1, back: 1, sleep: 1, appetite: 1 }],
    });
    expect(ids(r)).toContain('coach_weekly_volatility');
    expect(r.tips.find((t) => t.id === 'coach_weekly_volatility')!.text).toContain('35');
    expect(ids(r)).toContain('coach_checkin');
    expect(r.tips.find((t) => t.id === 'coach_checkin')!.text).toContain('1/5');

    const good = buildPlanCoach(plan, {
      logs: [],
      checkins: [{ date: '2026-12-01', eventFatigue: 4, grip: 4, back: 4, sleep: 4, appetite: 4 }],
    });
    expect(ids(good)).not.toContain('coach_checkin');
  });

  it('журнал: пустой → coach_log_empty; промахи ≥6 → advisory coach_log_backoff_*', () => {
    const empty = buildPlanCoach(basePlan(), { logs: [], checkins: [] });
    expect(ids(empty)).toContain('coach_log_empty');
    expect(empty.hasLogs).toBe(false);

    const logs = Array.from({ length: 6 }, (_, i) =>
      logSet({ id: `l${i}`, setIndex: i, made: false, actualReps: 3, missedReps: 2 }),
    );
    const r = buildPlanCoach(basePlan(), { logs, nowMs: 1000 + 7 * 86400000 });
    expect(r.hasLogs).toBe(true);
    expect(ids(r)).not.toContain('coach_log_empty');
    const adv = r.tips.find((t) => t.id === 'coach_log_backoff_snatch');
    expect(adv).toBeTruthy();
    expect(adv!.severity).toBe('warn');
    expect(adv!.text).toContain('0%');
  });

  it('сортировка по priority/id, counts/summary, нет PMID/http, вход не мутируется', () => {
    const plan = basePlan({
      usedPlaceholderWorkMax: ['snatch'],
      mockMeetWarnings: ['W'],
      forecast: {
        projectedMax: { snatch: 85 },
        totalRange: [1, 2],
        noisePct: 5,
        note: 'N',
        source: 'F',
      },
      attemptBasis: 'projected',
      validation: { ok: false, warnings: [], errors: ['E'] },
    });
    const before = JSON.stringify(plan);
    const logs = [logSet()];
    const logsBefore = JSON.stringify(logs);
    const r = buildPlanCoach(plan, { logs, checkins: [] });
    expect(JSON.stringify(plan)).toBe(before);
    expect(JSON.stringify(logs)).toBe(logsBefore);
    for (let i = 1; i < r.tips.length; i++) {
      const prev = r.tips[i - 1];
      const cur = r.tips[i];
      expect(prev.priority < cur.priority || (prev.priority === cur.priority && prev.id <= cur.id)).toBe(true);
    }
    expect(r.counts.warn + r.counts.info).toBe(r.tips.length);
    expect(r.summary).toContain(`${r.tips.length} подсказок`);
    expect(r.summary).toContain(`${r.counts.warn} важных`);
    const allText = JSON.stringify(r);
    expect(allText).not.toMatch(/PMID/i);
    expect(allText).not.toMatch(/https?:\/\//i);
    const empty = buildPlanCoach(
      basePlan({ inputSnapshot: { mode: 'weightlifting', goal: 'strength', level: 'intermediate', weeks: 4 } }),
      { logs: [logSet()], checkins: [{ date: 'd', eventFatigue: 5, grip: 5, back: 5, sleep: 5, appetite: 5 }] },
    );
    expect(empty.tips.filter((t) => t.severity === 'warn')).toEqual([]);
  });
});
