/**
 * ta-plan-coach-2026-12.test.ts — движок Plan-aware Coach (Волна 8):
 * подсказки по уже собранному плану ТА/стронга и журналу сессий.
 * Только существующие поля/тексты/пороги движков; без PMID/http и новых порогов.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildPlanCoach,
  PLAN_COACH_DISCLAIMER,
  PLAN_COACH_EMPTY_SUMMARY,
  PLAN_COACH_NO_PLAN_SUMMARY,
  type PlanCoachTip,
} from '../strength-sport-plan-coach.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import { makeSetLog, sessionLogAnalytics, type SSessionSetLog } from '../strength-sport-session-runner.engine';
import { weeklyLoadVolatility } from '../strength-sport-trends.engine';
import type {
  StrengthSportInput,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportWeek,
} from '../strength-sport.types';

const NOW = new Date(2026, 11, 16, 12, 0, 0).getTime();
const DAY = 86_400_000;
const SOURCE = readFileSync(resolve(__dirname, '..', 'strength-sport-plan-coach.engine.ts'), 'utf8');

function baseInput(over: Partial<StrengthSportInput> = {}): StrengthSportInput {
  return {
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 1,
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
    startDate: '2026-01-01',
    competitionDate: '2026-03-01',
    ...over,
  };
}

function session(day: number, week = 1): StrengthSportSession {
  return {
    day,
    week,
    sessionTag: 'snatch_day',
    character: 'тяж',
    exercises: [],
  };
}

function week(weekNo: number, sessions: StrengthSportSession[] = [session(1, weekNo)]): StrengthSportWeek {
  return { week: weekNo, phase: 'accumulation', sessions };
}

function basePlan(over: Partial<StrengthSportPlan> = {}): StrengthSportPlan {
  const base: StrengthSportPlan = {
    id: 'plan-coach',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    patternId: 'test-pattern',
    weeksData: [week(1)],
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
    rationale: [],
    validation: { ok: true, warnings: [], errors: [] },
    inputSnapshot: baseInput(),
  };
  return { ...base, ...over };
}

function tipOf(tips: PlanCoachTip[], id: string): PlanCoachTip | undefined {
  return tips.find((t) => t.id === id);
}

function goodLog(planId = 'plan-coach', over: Partial<Parameters<typeof makeSetLog>[0]> = {}): SSessionSetLog {
  return makeSetLog({
    planId,
    week: 1,
    day: 1,
    sessionTag: 'snatch_day',
    exerciseId: 'snatch',
    exerciseName: 'Рывок',
    setIndex: 0,
    targetWeightKg: 80,
    targetReps: 3,
    actualWeightKg: 80,
    actualReps: 3,
    date: '2026-12-15',
    now: NOW - DAY,
    ...over,
  });
}

describe('Plan-aware Coach: базовый контракт', () => {
  it('null/undefined → пустой отчёт, summary/disclaimer/hasLogs=false', () => {
    for (const plan of [null, undefined]) {
      const rep = buildPlanCoach(plan);
      expect(rep.tips).toEqual([]);
      expect(rep.counts).toEqual({ warn: 0, info: 0 });
      expect(rep.summary).toBe(PLAN_COACH_NO_PLAN_SUMMARY);
      expect(rep.summary).toBe('Плана нет — подсказки появятся после сборки');
      expect(rep.disclaimer).toBe(PLAN_COACH_DISCLAIMER);
      expect(rep.disclaimer).toContain('не автоправка весов, не медицинская рекомендация');
      expect(rep.hasLogs).toBe(false);
    }
  });

  it('чистый план + валидный сет в журнале → пустой tips, summary «план без замечаний»', () => {
    const plan = basePlan();
    const logs = [goodLog()];
    const rep = buildPlanCoach(plan, { logs, checkins: [], nowMs: NOW });
    expect(rep.tips).toEqual([]);
    expect(rep.counts).toEqual({ warn: 0, info: 0 });
    expect(rep.summary).toBe(PLAN_COACH_EMPTY_SUMMARY);
    expect(rep.summary).toBe('План без замечаний — критичных подсказок нет');
    expect(rep.hasLogs).toBe(true);
    expect(rep.disclaimer).toBe(PLAN_COACH_DISCLAIMER);
  });

  it('журнал другого плана не считается данными этого плана (coach_log_empty, hasLogs=false)', () => {
    const plan = basePlan();
    const rep = buildPlanCoach(plan, { logs: [goodLog('other-plan')], nowMs: NOW });
    expect(rep.hasLogs).toBe(false);
    expect(tipOf(rep.tips, 'coach_log_empty')?.severity).toBe('info');
    expect(rep.tips.map((t) => t.id)).toEqual(['coach_log_empty']);
  });
});

describe('Plan-aware Coach: данные и план', () => {
  it('buildStrengthSportPlan/finalize с пустыми ПМ → coach_placeholder с ключами/60-80-100-120 и шагом params', () => {
    const built = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      workMax: {},
    });
    const plan = finalizeStrengthSportPlan(built);
    expect(Array.isArray(plan.usedPlaceholderWorkMax)).toBe(true);
    expect(plan.usedPlaceholderWorkMax!.length).toBeGreaterThan(0);

    const rep = buildPlanCoach(plan, { logs: [], checkins: [], nowMs: NOW });
    const tip = tipOf(rep.tips, 'coach_placeholder');
    expect(tip).toBeTruthy();
    expect(tip!.severity).toBe('warn');
    expect(tip!.section).toBe('data');
    expect(tip!.action).toEqual({ kind: 'step', step: 'params', label: 'К ПМ' });
    expect(tip!.text).toContain(plan.usedPlaceholderWorkMax!.join(', '));
    expect(tip!.text).toContain('60/80/100/120');
    expect(tip!.text).toContain('план не персональный');
    expect(tip!.source).toContain('strength-sport-builder.engine.ts');
  });

  it('ratioWarnings → coach_ratio_<id> с дословным text/source и шагом params', () => {
    const ratio = {
      id: 'snatch_cj',
      label: 'Рывок / толчок',
      value: 0.55,
      band: [0.75, 0.9] as [number, number],
      text: 'Рывок / толчок: 55.0% — ниже коридора. Мягкая проверка, ПМ не автокорректируется (Everett 2013).',
      source: 'Everett 2013; Zecchin 2023.',
    };
    const plan = basePlan({ ratioWarnings: [ratio] });
    const rep = buildPlanCoach(plan, { logs: [goodLog()], nowMs: NOW });
    const tip = tipOf(rep.tips, 'coach_ratio_snatch_cj');
    expect(tip).toBeTruthy();
    expect(tip!.severity).toBe('warn');
    expect(tip!.section).toBe('data');
    expect(tip!.text).toBe(ratio.text);
    expect(tip!.source).toContain('strength-sport-ta-ratios.engine.ts');
    expect(tip!.source).toContain(ratio.source);
    expect(tip!.action).toEqual({ kind: 'step', step: 'params', label: 'К параметрам' });
  });

  it('volumeAudit high/low → coach_volume_high warn и coach_volume_low info с note', () => {
    const plan = basePlan({
      volumeAudit: {
        weeks: [],
        highWeeks: [2, 5],
        lowWeeks: [4],
        note: 'относительные high/low, не абсолютные пороги Haff 2011.',
      },
    });
    const rep = buildPlanCoach(plan, { logs: [goodLog()], nowMs: NOW });
    const high = tipOf(rep.tips, 'coach_volume_high');
    const low = tipOf(rep.tips, 'coach_volume_low');
    expect(high?.severity).toBe('warn');
    expect(high?.section).toBe('volume');
    expect(high?.text).toContain('2, 5');
    expect(high?.text).toContain('не абсолютные пороги Haff 2011');
    expect(high?.source).toContain('strength-sport-ta-volume-audit.engine.ts');
    expect(low?.severity).toBe('info');
    expect(low?.text).toContain('4');
    expect(low?.text).toContain('не абсолютные пороги Haff 2011');
  });

  it('inolAudit: недели high/low и предупреждения сессий дословно', () => {
    const sessionWarning = 'Comp INOL 1.20 > 1.0 — тяжёлая сессия; для peaking/taper проверь объём (OlyLiftPlan).';
    const plan = basePlan({
      inolAudit: {
        note: 'Comp = рывок + толчок, диапазоны — ориентир по фазе, не медицинская норма.',
        source: 'INOL source',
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
                strengthInol: 0,
                compReps: 10,
                warnings: [sessionWarning],
              },
            ],
          },
          {
            week: 3,
            phase: 'peaking',
            compInol: 0.5,
            target: [0.8, 1.5],
            status: 'low',
            sessions: [],
          },
          {
            week: 4,
            phase: 'deload',
            compInol: 0.6,
            target: [0.4, 0.8],
            status: 'ok',
            sessions: [],
          },
        ],
      },
    });
    const rep = buildPlanCoach(plan, { logs: [goodLog()], nowMs: NOW });
    const high = tipOf(rep.tips, 'coach_inol_week_2');
    expect(high?.severity).toBe('warn');
    expect(high?.section).toBe('volume');
    expect(high?.text).toContain('accumulation');
    expect(high?.text).toContain('3.4');
    expect(high?.text).toContain('2–3');
    expect(high?.text).toContain('high');
    expect(high?.text).toContain('ориентир по фазе');
    expect(high?.source).toContain('strength-sport-ta-inol.engine.ts');

    const low = tipOf(rep.tips, 'coach_inol_week_3');
    expect(low?.severity).toBe('info');
    expect(low?.text).toContain('peaking');
    expect(low?.text).toContain('0.5');
    expect(tipOf(rep.tips, 'coach_inol_week_4')).toBeUndefined();

    const ses = tipOf(rep.tips, 'coach_inol_session_2_1');
    expect(ses?.severity).toBe('warn');
    expect(ses?.text).toBe(sessionWarning);
    expect(ses?.source).toContain('strength-sport-ta-inol.engine.ts');
  });

  it('forecast и attemptBasis=projected → info-подсказки; без forecast их нет', () => {
    const forecast = {
      projectedMax: { snatch: 85, cleanJerk: 105, backSquat: 145 },
      totalRange: [180, 195] as [number, number],
      noisePct: 2.5,
      note: 'прогноз — эвристика на основе pmForWeek, не гарантия; шумовая полоса 2.5%.',
      source: 'forecast source',
    };
    const plan = basePlan({ forecast, attemptBasis: 'projected' });
    const rep = buildPlanCoach(plan, { logs: [goodLog()], nowMs: NOW });
    const f = tipOf(rep.tips, 'coach_forecast');
    expect(f?.severity).toBe('info');
    expect(f?.section).toBe('data');
    expect(f?.text).toContain('85');
    expect(f?.text).toContain('105');
    expect(f?.text).toContain('180–195');
    expect(f?.text).toContain('±2.5%');
    expect(f?.text).toContain(forecast.note);
    const basis = tipOf(rep.tips, 'coach_attempt_basis');
    expect(basis?.severity).toBe('info');
    expect(basis?.section).toBe('meet');
    expect(basis?.text).toContain('не от текущего ПМ');

    const plain = buildPlanCoach(basePlan({ attemptBasis: 'projected' }), { logs: [goodLog()], nowMs: NOW });
    expect(tipOf(plain.tips, 'coach_forecast')).toBeUndefined();
    expect(tipOf(plain.tips, 'coach_attempt_basis')).toBeUndefined();
  });

  it('пик без даты старта → coach_peaking_no_date info; с датой — нет', () => {
    const noDate = basePlan({
      goal: 'peaking',
      inputSnapshot: baseInput({ goal: 'peaking', competitionDate: undefined }),
    });
    const rep = buildPlanCoach(noDate, { logs: [goodLog()], nowMs: NOW });
    const tip = tipOf(rep.tips, 'coach_peaking_no_date');
    expect(tip?.severity).toBe('info');
    expect(tip?.section).toBe('taper');
    expect(tip?.text).toBe('Цель/фаза пика без даты старта: тейпер не привязан к дате старта');
    expect(tip?.action).toEqual({ kind: 'step', step: 'athlete', label: 'К атлету' });

    const phasePeaking = basePlan({
      weeksData: [{ ...week(1), phase: 'peaking' }],
      inputSnapshot: baseInput({ competitionDate: undefined }),
    });
    expect(
      tipOf(buildPlanCoach(phasePeaking, { logs: [goodLog()], nowMs: NOW }).tips, 'coach_peaking_no_date'),
    ).toBeTruthy();

    const withDate = buildPlanCoach(
      basePlan({ goal: 'peaking', inputSnapshot: baseInput({ goal: 'peaking', competitionDate: '2026-03-01' }) }),
      { logs: [goodLog()], nowMs: NOW },
    );
    expect(tipOf(withDate.tips, 'coach_peaking_no_date')).toBeUndefined();
  });

  it('startDate > competitionDate → coach_dates_order warn (дословно wizard-nav) с шагом athlete', () => {
    const plan = basePlan({
      inputSnapshot: baseInput({ startDate: '2026-03-10', competitionDate: '2026-03-01' }),
    });
    const rep = buildPlanCoach(plan, { logs: [goodLog()], nowMs: NOW });
    const tip = tipOf(rep.tips, 'coach_dates_order');
    expect(tip?.severity).toBe('warn');
    expect(tip?.section).toBe('taper');
    expect(tip?.text).toBe('Дата старта позже даты соревнования — тейпер не построится');
    expect(tip?.source).toContain('strength-sport-wizard-nav.ts');
    expect(tip?.action).toEqual({ kind: 'step', step: 'athlete', label: 'К атлету' });

    const ok = basePlan({
      inputSnapshot: baseInput({ startDate: '2026-01-01', competitionDate: '2026-03-01' }),
    });
    expect(tipOf(buildPlanCoach(ok, { logs: [goodLog()], nowMs: NOW }).tips, 'coach_dates_order')).toBeUndefined();
  });

  it('стронг без контеста → coach_strongman_no_contest warn с шагом params; с ивентами — нет', () => {
    const noContest = basePlan({
      mode: 'strongman',
      inputSnapshot: baseInput({ mode: 'strongman', contest: null }),
    });
    const tip = tipOf(buildPlanCoach(noContest, { logs: [goodLog()], nowMs: NOW }).tips, 'coach_strongman_no_contest');
    expect(tip?.severity).toBe('warn');
    expect(tip?.section).toBe('plan');
    expect(tip?.text).toBe('Контест не задан — будет базовый силовой блок');
    expect(tip?.action).toEqual({ kind: 'step', step: 'params', label: 'К параметрам' });
    expect(tip?.source).toContain('strength-sport-wizard-nav.ts');

    const withContest = basePlan({
      mode: 'strongman',
      inputSnapshot: baseInput({ mode: 'strongman', contest: { events: [{ id: 'yoke_walk' }] } as any }),
    });
    expect(
      tipOf(buildPlanCoach(withContest, { logs: [goodLog()], nowMs: NOW }).tips, 'coach_strongman_no_contest'),
    ).toBeUndefined();
  });

  it('живые ошибки валидации → coach_validation_errors warn, самый высокий приоритет (снимок игнорируется)', () => {
    const plan = basePlan({
      weeksData: [week(1), week(1)], // дубль недели — живая ошибка checkStrengthSportPlanLive
      validation: { ok: true, warnings: [], errors: [] }, // устаревший снимок не должен скрывать ошибку
      usedPlaceholderWorkMax: ['snatch'],
    });
    const rep = buildPlanCoach(plan, { logs: [goodLog()], nowMs: NOW });
    expect(rep.tips[0].id).toBe('coach_validation_errors');
    expect(rep.tips[0].severity).toBe('warn');
    expect(rep.tips[0].text).toContain('дубль номера недели 1');
    expect(rep.tips[0].source).toContain('strength-sport-plan-validate.engine.ts');
  });
});

describe('Plan-aware Coach: здоровье, скрининг, mock/заявки, авторегуляция', () => {
  it('readiness: assessed=false → info; stage=power_only → warn с missing', () => {
    const unassessed = basePlan({
      readiness: {
        assessed: false,
        unlocked: true,
        stage: 'full',
        missing: [],
        note: 'Готовность не оценена — классика остаётся в плане с лёгким весом (IWF L1).',
      },
    });
    const t1 = tipOf(buildPlanCoach(unassessed, { logs: [goodLog()], nowMs: NOW }).tips, 'coach_readiness');
    expect(t1?.severity).toBe('info');
    expect(t1?.text).toContain('Готовность не оценена');

    const powerOnly = basePlan({
      readiness: {
        assessed: true,
        unlocked: false,
        stage: 'power_only',
        missing: ['Силовое взятие (power clean)'],
        note: 'Не готово к полным рывку/толчку: Силовое взятие (power clean). Пока силовые варианты (power).',
      },
    });
    const t2 = tipOf(buildPlanCoach(powerOnly, { logs: [goodLog()], nowMs: NOW }).tips, 'coach_readiness');
    expect(t2?.severity).toBe('warn');
    expect(t2?.section).toBe('health');
    expect(t2?.text).toContain('Не готово к полным рывку/толчку');
    expect(t2?.text).toContain('Не отмечено: Силовое взятие (power clean).');
    expect(t2?.source).toContain('strength-sport-ta-readiness.engine.ts');
  });

  it('masters: в пределах frequencyCap → info с note/periodizationNote; выше капа → warn builder', () => {
    const masters = {
      ageGroup: '50-54',
      frequencyCap: 3,
      note: 'IWF Masters — 5-летние группы; 3-4 сессии/нед.',
      source: 'IMWA',
      periodizationNote: 'Практика masters: 3 сессий/нед по 1-2 ч.',
    };
    const within = basePlan({
      masters,
      weeksData: [week(1, [session(1), session(2), session(3)])],
    });
    const info = tipOf(buildPlanCoach(within, { logs: [goodLog()], nowMs: NOW }).tips, 'coach_masters');
    expect(info?.severity).toBe('info');
    expect(info?.text).toContain('Masters 50-54');
    expect(info?.text).toContain('≤3/нед');
    expect(info?.text).toContain(masters.note);
    expect(info?.text).toContain(masters.periodizationNote);

    const over = basePlan({
      masters,
      weeksData: [week(1, [session(1), session(2), session(3), session(4)])],
    });
    const warn = tipOf(buildPlanCoach(over, { logs: [goodLog()], nowMs: NOW }).tips, 'coach_masters');
    expect(warn?.severity).toBe('warn');
    expect(warn?.section).toBe('health');
    expect(warn?.text).toContain('4 сессий/нед > ориентира 3/нед (IMWA/Huebner)');
    expect(warn?.text).toContain('план превышает частотный ориентир');
    expect(warn?.source).toContain('strength-sport-builder.engine.ts');
  });

  it('female flags → info «скрининг, не диагноз», prompts slice 0..6 + policy/iron/contraception', () => {
    const prompts = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7-hidden'];
    const plan = basePlan({
      female: {
        flags: ['pelvic_floor', 'knee_pain'],
        prompts,
        note: 'Это подсказки-скрининг, не диагноз: лечебные решения — только врач.',
        source: 'PMID source',
        phasePolicy: 'Фазовых коррекций объёма по умолчанию нет.',
        ironPrompt: 'Железо: проверьте ферритин; дозу назначает врач.',
        contraceptionNote: 'Оральные контрацептивы не снижают силу.',
      },
    });
    const tip = tipOf(buildPlanCoach(plan, { logs: [goodLog()], nowMs: NOW }).tips, 'coach_female');
    expect(tip?.severity).toBe('info');
    expect(tip?.section).toBe('health');
    expect(tip?.title).toContain('не диагноз');
    expect(tip?.text).toContain('pelvic_floor, knee_pain');
    expect(tip?.text).toContain('P1');
    expect(tip?.text).toContain('P6');
    expect(tip?.text).not.toContain('P7-hidden');
    expect(tip?.text).toContain('Фазовых коррекций объёма по умолчанию нет.');
    expect(tip?.text).toContain('дозу назначает врач');
    expect(tip?.text).toContain('не снижают силу');
    expect(tip?.text).toContain('не диагноз');
    expect(tip?.source).toContain('strength-sport-ta-female.engine.ts');

    const noFlags = basePlan({
      female: { flags: [], prompts, note: 'n', source: 's' },
    });
    expect(tipOf(buildPlanCoach(noFlags, { logs: [goodLog()], nowMs: NOW }).tips, 'coach_female')).toBeUndefined();
  });

  it('mockMeetWarnings/mockMeet.warnings/wlMeetPlan rulesWarnings/entryRuleWarning → warn дословно без дублей', () => {
    const mock1 = 'Mock: сумма первых попыток ниже заявленного тотала −20 кг.';
    const mock2 = 'Mock: вторая попытка ниже предыдущей.';
    const mock3 = 'Mock: прыжок >6 кг — coaching heuristic.';
    const rule1 = 'IWF 20-кг правило: сумма первых попыток ниже заявленного тотала.';
    const rule2 = 'Рывок: попытки должны быть кратны 1 кг (IWF TCRR 2025 §6.6.2).';
    const plan = basePlan({
      mockMeetWarnings: [mock1, mock2],
      mockMeet: {
        strategy: 'balanced',
        snatch: [70, 75, 80],
        cleanJerk: [90, 95, 100],
        total: 180,
        warnings: [mock1, mock3],
        note: 'mock note',
      },
      wlMeetPlan: {
        strategy: 'balanced',
        snatch: { opener: 70, second: 75, third: 80, target: 80, warmup: [] },
        cleanJerk: { opener: 90, second: 95, third: 100, target: 100, warmup: [] },
        total: 180,
        entryRuleWarning: rule1,
        rulesWarnings: [rule1, rule2],
      } as any,
    });
    const rep = buildPlanCoach(plan, { logs: [goodLog()], nowMs: NOW });
    const meetTips = rep.tips.filter((t) => t.section === 'meet');
    expect(meetTips.every((t) => t.severity === 'warn')).toBe(true);
    const texts = meetTips.map((t) => t.text);
    expect(texts).toContain(mock1);
    expect(texts).toContain(mock2);
    expect(texts).not.toContain(mock3);
    expect(texts).toContain(rule1);
    expect(texts).toContain(rule2);
    expect(new Set(meetTips.map((t) => t.id)).size).toBe(meetTips.length);
    expect(texts.filter((t) => t === mock1)).toHaveLength(1);
    expect(texts.filter((t) => t === rule1)).toHaveLength(1);
    expect(meetTips.every((t) => t.source.includes('strength-sport-'))).toBe(true);

    const fallbackPlan = basePlan({
      mockMeet: {
        strategy: 'balanced',
        snatch: [70, 75, 80],
        cleanJerk: [90, 95, 100],
        total: 180,
        warnings: [mock1, mock3],
        note: 'mock note',
      },
    });
    const fallback = buildPlanCoach(fallbackPlan, { logs: [goodLog()], nowMs: NOW });
    const fallbackTexts = fallback.tips.filter((t) => t.section === 'meet').map((t) => t.text);
    expect(fallbackTexts).toContain(mock3);
    expect(fallbackTexts).toContain(mock1);
    expect(fallbackTexts.filter((t) => t === mock1)).toHaveLength(1);
  });

  it('autoregulation: high/dangerous → warn; caution → info; оба содержат flags/advice/note', () => {
    const high = basePlan({
      autoregulation: {
        level: 'high',
        flags: ['ACWR dangerous (1.8)', 'VBT потеря 35%'],
        advice: ['ACWR dangerous: объём ×0.60, RIR+2 — правило билдера.'],
        note: 'Слой только советует: если эти данные переданы в сборку, билдер уже применил срезы.',
        source: 'autoreg source',
      },
    });
    const tHigh = tipOf(buildPlanCoach(high, { logs: [goodLog()], nowMs: NOW }).tips, 'coach_autoregulation');
    expect(tHigh?.severity).toBe('warn');
    expect(tHigh?.section).toBe('health');
    expect(tHigh?.text).toContain('ACWR dangerous (1.8)');
    expect(tHigh?.text).toContain('объём ×0.60, RIR+2');
    expect(tHigh?.text).toContain('билдер уже применил срезы');
    expect(tHigh?.source).toContain('strength-sport-ta-autoregulation.engine.ts');

    const caution = basePlan({
      autoregulation: {
        level: 'caution',
        flags: ['VBT потеря 25%'],
        advice: ['VBT потеря >20%: объём ×0.90; >30% — усилить разгрузку (Pareja-Blanco 2017).'],
        note: 'Слой только советует.',
        source: 'autoreg source',
      },
    });
    const tCaution = tipOf(buildPlanCoach(caution, { logs: [goodLog()], nowMs: NOW }).tips, 'coach_autoregulation');
    expect(tCaution?.severity).toBe('info');
    expect(tCaution?.text).toContain('VBT потеря 25%');

    const ok = basePlan({
      autoregulation: { level: 'ok', flags: [], advice: [], note: 'ok', source: 's' },
    });
    expect(tipOf(buildPlanCoach(ok, { logs: [goodLog()], nowMs: NOW }).tips, 'coach_autoregulation')).toBeUndefined();
  });

  it('checkin: низкий балл плана или последнего чек-ина → coach_checkin warn с текстом trends', () => {
    const lowPlan = basePlan({ inputSnapshot: baseInput({ checkinScore: 1.5 }) });
    const t1 = tipOf(buildPlanCoach(lowPlan, { logs: [goodLog()], checkins: [], nowMs: NOW }).tips, 'coach_checkin');
    expect(t1?.severity).toBe('warn');
    expect(t1?.section).toBe('health');
    expect(t1?.title).toContain('делод');
    expect(t1?.text).toBe(
      'Последний чек-ин в зоне «предложить делод» (5 шкал, эвристика приложения) — обсудите с тренером.',
    );

    const lowCheckin = { date: '2026-12-14', eventFatigue: 1, grip: 1, back: 2, sleep: 2, appetite: 1 };
    const t2 = tipOf(
      buildPlanCoach(basePlan(), { logs: [goodLog()], checkins: [lowCheckin], nowMs: NOW }).tips,
      'coach_checkin',
    );
    expect(t2?.text).toBe(t1?.text);

    const goodCheckin = { date: '2026-12-14', eventFatigue: 5, grip: 5, back: 5, sleep: 5, appetite: 5 };
    expect(
      tipOf(
        buildPlanCoach(basePlan({ inputSnapshot: baseInput({ checkinScore: 5 }) }), {
          logs: [goodLog()],
          checkins: [goodCheckin],
          nowMs: NOW,
        }).tips,
        'coach_checkin',
      ),
    ).toBeUndefined();
  });

  it('weeklyLoadVolatility.warning → coach_weekly_volatility warn дословно', () => {
    const weeks: StrengthSportWeek[] = [
      { week: 1, phase: 'accumulation', sessions: [], totalTonnage: 1000 },
      { week: 2, phase: 'accumulation', sessions: [], totalTonnage: 500 },
      { week: 3, phase: 'intensification', sessions: [], totalTonnage: 1000 },
      { week: 4, phase: 'peaking', sessions: [], taper: true, totalTonnage: 900 },
    ];
    const expected = weeklyLoadVolatility(weeks);
    expect(expected.warning).toBeTruthy();
    const plan = basePlan({ weeksData: weeks });
    const tip = tipOf(buildPlanCoach(plan, { logs: [goodLog()], nowMs: NOW }).tips, 'coach_weekly_volatility');
    expect(tip?.severity).toBe('warn');
    expect(tip?.section).toBe('volume');
    expect(tip?.text).toBe(expected.warning);
    expect(tip?.source).toContain('strength-sport-trends.engine.ts');
  });
});

describe('Plan-aware Coach: журнал сессий', () => {
  it('пустой журнал → coach_log_empty info; непустые промахи → backoff топ-зона advisories дословно', () => {
    const emptyRep = buildPlanCoach(basePlan(), { logs: [], nowMs: NOW });
    const empty = tipOf(emptyRep.tips, 'coach_log_empty');
    expect(empty?.severity).toBe('info');
    expect(empty?.section).toBe('log');
    expect(empty?.text).toContain('Журнал сессий пуст');
    expect(empty?.text).toContain('Тренировке');
    expect(emptyRep.hasLogs).toBe(false);

    const ex = {
      id: 'snatch',
      name: 'Рывок',
      group: 'olympic',
      pattern: 'snatch',
      role: 'primary' as const,
      character: 'тяж' as const,
      sets: 4,
      reps: '3',
      rir: 2,
      weight: 80,
      workSets: [{ reps: 3, rir: 2, weight: 80, pct: 95 }],
    };
    const plan = basePlan({
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            { day: 1, week: 1, sessionTag: 'snatch_day', character: 'тяж', exercises: [ex] },
            {
              day: 2,
              week: 1,
              sessionTag: 'clean_day',
              character: 'тяж',
              exercises: [{ ...ex, id: 'clean', name: 'Толчок' }],
            },
          ],
        },
      ],
    });
    const logs: SSessionSetLog[] = [];
    for (let i = 0; i < 6; i++) {
      logs.push(
        makeSetLog({
          planId: plan.id,
          week: 1,
          day: 1,
          sessionTag: 'snatch_day',
          exerciseId: 'snatch',
          exerciseName: 'Рывок',
          setIndex: 0,
          targetWeightKg: 80,
          targetReps: 3,
          actualWeightKg: 80,
          actualReps: 1,
          occurrence: i,
          date: '2026-12-15',
          now: NOW - DAY + i,
        }),
      );
    }
    for (let i = 0; i < 4; i++) {
      logs.push(
        makeSetLog({
          planId: plan.id,
          week: 1,
          day: 2,
          sessionTag: 'clean_day',
          exerciseId: 'clean',
          exerciseName: 'Толчок',
          setIndex: 0,
          targetWeightKg: 80,
          targetReps: 3,
          actualWeightKg: 80,
          actualReps: 1,
          occurrence: i,
          date: '2026-12-15',
          now: NOW - DAY + 10 + i,
        }),
      );
    }
    const analytics = sessionLogAnalytics(plan, logs, { nowMs: NOW });
    expect(analytics.advisories.map((a) => a.id)).toEqual(expect.arrayContaining(['backoff_snatch', 'top_band']));
    const rep = buildPlanCoach(plan, { logs, nowMs: NOW });
    expect(rep.hasLogs).toBe(true);
    for (const adv of analytics.advisories) {
      const tip = tipOf(rep.tips, `coach_log_${adv.id}`);
      expect(tip, adv.id).toBeTruthy();
      expect(tip!.severity).toBe('warn');
      expect(tip!.section).toBe('log');
      expect(tip!.text).toBe(adv.text);
      expect(tip!.source).toContain('strength-sport-session-runner.engine.ts');
    }
    expect(tipOf(rep.tips, 'coach_log_empty')).toBeUndefined();
  });

  it('падение объёма за 7 д → coach_log_volume_drop warn дословно', () => {
    const plan = basePlan();
    const prev = makeSetLog({
      planId: plan.id,
      week: 1,
      day: 1,
      sessionTag: 'snatch_day',
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      setIndex: 0,
      targetWeightKg: 100,
      targetReps: 3,
      actualWeightKg: 100,
      actualReps: 3,
      date: '2026-12-05',
      now: NOW - 10 * DAY,
    });
    const recent = makeSetLog({
      planId: plan.id,
      week: 1,
      day: 1,
      sessionTag: 'snatch_day',
      exerciseId: 'snatch',
      exerciseName: 'Рывок',
      setIndex: 0,
      targetWeightKg: 100,
      targetReps: 3,
      actualWeightKg: 50,
      actualReps: 3,
      occurrence: 1,
      date: '2026-12-15',
      now: NOW - DAY,
    });
    const analytics = sessionLogAnalytics(plan, [prev, recent], { nowMs: NOW });
    const adv = analytics.advisories.find((a) => a.id === 'volume_drop');
    expect(adv).toBeTruthy();
    const tip = tipOf(buildPlanCoach(plan, { logs: [prev, recent], nowMs: NOW }).tips, 'coach_log_volume_drop');
    expect(tip?.severity).toBe('warn');
    expect(tip?.text).toBe(adv!.text);
  });
});

describe('Plan-aware Coach: сортировка, детерминизм, иммутабельность, честность исходника', () => {
  it('tips отсортированы по priority и id; counts/summary согласованы; повторный вызов детерминирован', () => {
    const plan = basePlan({
      weeksData: [week(1), week(1)], // живая ошибка валидации (дубль недели)
      usedPlaceholderWorkMax: ['snatch'],
      ratioWarnings: [
        {
          id: 'snatch_cj',
          label: 'Рывок / толчок',
          value: 0.55,
          band: [0.75, 0.9],
          text: 'ratio text',
          source: 'ratio source',
        },
      ],
      volumeAudit: { weeks: [], highWeeks: [2], lowWeeks: [3], note: 'volume note' },
      forecast: {
        projectedMax: { snatch: 85, cleanJerk: 105 },
        totalRange: [180, 195],
        noisePct: 2.5,
        note: 'forecast note',
        source: 'forecast source',
      },
      attemptBasis: 'projected',
      autoregulation: {
        level: 'high',
        flags: ['HRV dangerous'],
        advice: ['HRV dangerous: рассмотрите разгрузку.'],
        note: 'autoreg note',
        source: 'autoreg source',
      },
      inputSnapshot: baseInput({ checkinScore: 1 }),
    });
    const logs = [goodLog()];
    const planBefore = JSON.stringify(plan);
    const logsBefore = JSON.stringify(logs);
    const rep1 = buildPlanCoach(plan, { logs, checkins: [], nowMs: NOW });
    const rep2 = buildPlanCoach(plan, { logs, checkins: [], nowMs: NOW });
    expect(rep2).toEqual(rep1);
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);

    expect(rep1.tips.length).toBeGreaterThanOrEqual(8);
    for (let i = 1; i < rep1.tips.length; i++) {
      const prev = rep1.tips[i - 1];
      const cur = rep1.tips[i];
      expect(
        prev.priority < cur.priority || (prev.priority === cur.priority && prev.id <= cur.id),
        `${prev.id} -> ${cur.id}`,
      ).toBe(true);
    }
    expect(rep1.counts.warn).toBe(rep1.tips.filter((t) => t.severity === 'warn').length);
    expect(rep1.counts.info).toBe(rep1.tips.filter((t) => t.severity === 'info').length);
    expect(rep1.summary).toBe(
      `${rep1.tips.length} подсказок: ${rep1.counts.warn} важных · ${rep1.counts.info} к сведению`,
    );
    for (const tip of rep1.tips) {
      expect(tip.source).toMatch(/strength-sport[\w.-]+\.ts:\d+/);
      expect(tip.text.trim().length).toBeGreaterThan(0);
      expect(tip.title.trim().length).toBeGreaterThan(0);
    }
  });

  it('исходник движка без PMID/http/www/doi и без новых дробных порогов', () => {
    expect(SOURCE).not.toMatch(/PMID/i);
    expect(SOURCE).not.toMatch(/https?:\/\//i);
    expect(SOURCE).not.toMatch(/www\./i);
    expect(SOURCE).not.toMatch(/doi\.org/i);
    expect(SOURCE).not.toMatch(/\b(?:1\.15|0\.85|0\.9|0\.8|0\.6)\b/);
  });
});
