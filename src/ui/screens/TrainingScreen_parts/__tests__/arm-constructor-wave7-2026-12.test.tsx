/**
 * arm-constructor-wave7-2026-12.test.tsx — wave 7 (ARM-планировщик):
 *  - корректирующий микро-блок (`buildArmCorrectiveBlock`) в шаге «Веса и качество»;
 *  - недельный отчёт качества (`scoreArmPlan.weekly`) рядом с оценкой плана;
 *  - массовая правка упражнения по имени на другие недели (`edit-propagate`)
 *    с единой отменой через историю правок wave 6;
 *  - калибровка MEV по факту (`calibrateArmMevFromFact`) и адаптивный тейпер
 *    (`buildArmAdaptiveTaper`) в шаге «Веса и качество».
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { ArmAutoConstructor } from '../ArmAutoConstructor';
import { buildArmPlan } from '../../../../engines/arm/arm-builder.engine';
import { finalizeArmPlan } from '../../../../engines/arm/arm-finalize.engine';
import { ARM_MUSCLES } from '../../../../engines/arm/arm-types';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'ArmAutoConstructor.tsx'), 'utf8');

beforeEach(() => {
  localStorage.clear();
});

function makePlan(): any {
  const workMax = Object.fromEntries(ARM_MUSCLES.map((m) => [m, 50]));
  return finalizeArmPlan(
    buildArmPlan({
      discipline: 'armwrestling',
      patternId: 'arm_4_upper_lower',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
      workMax,
    } as any),
    { level: 'intermediate' },
  ) as any;
}

function seedSavedPlan(plan: any): any {
  const workMax = Object.fromEntries(ARM_MUSCLES.map((m) => [m, 50]));
  const saved = {
    ...plan,
    inputSnapshot: {
      ...plan.inputSnapshot,
      discipline: 'armwrestling',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
      workMax,
    },
  };
  localStorage.setItem('he_arm_last_plan', JSON.stringify(saved));
  return saved;
}

/** Сохранённый план с якорем недели 1 — для контура «план ↔ факт» (дневник). */
function seedSavedPlanAt(plan: any, week1Iso: string): any {
  const workMax = Object.fromEntries(ARM_MUSCLES.map((m) => [m, 50]));
  const saved = {
    ...plan,
    inputSnapshot: {
      ...plan.inputSnapshot,
      discipline: 'armwrestling',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 4,
      planStartWeek: week1Iso,
      workMax,
    },
  };
  localStorage.setItem('he_arm_last_plan', JSON.stringify(saved));
  localStorage.setItem('he_arm_plan_built_at', week1Iso);
  return saved;
}

/** План 8 недель со стартом A на 8-й (peakWindows leadWeeks=3; хвост фаз в тесте задаётся явно). */
function makePlanWithPeak(): any {
  const workMax = Object.fromEntries(ARM_MUSCLES.map((m) => [m, 50]));
  return finalizeArmPlan(
    buildArmPlan({
      discipline: 'armwrestling',
      patternId: 'arm_4_upper_lower',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 8,
      peaks: [{ week: 8, priority: 'A', name: 'Чемпионат' }],
      workMax,
    } as any),
    { level: 'intermediate' },
  ) as any;
}

/** Сохранённый план с датой старта (competitionDateIso) в inputSnapshot. */
function seedSavedPlanWithDate(plan: any, competitionDateIso: string): any {
  const workMax = Object.fromEntries(ARM_MUSCLES.map((m) => [m, 50]));
  const saved = {
    ...plan,
    inputSnapshot: {
      ...plan.inputSnapshot,
      discipline: 'armwrestling',
      level: 'intermediate',
      goal: 'strength',
      technique: 'balanced',
      weeks: 8,
      competitionDateIso,
      workMax,
    },
  };
  localStorage.setItem('he_arm_last_plan', JSON.stringify(saved));
  return saved;
}

/** Упражнение с ≥2 плановыми сетами в неделе 1 и хотя бы ещё одной неделе. */
function pickRepeatedExerciseForMissed(plan: any): { name: string; weeks: number[] } {
  const byName = new Map<string, Map<number, number>>();
  for (const wk of plan?.weeks || []) {
    const weekNo = Number(wk?.week);
    for (const sess of wk?.sessions || []) {
      for (const ex of sess?.exercises || []) {
        const name = String(ex?.name || '');
        const planned = Number(ex?.sets) || 0;
        if (!name || planned <= 0) continue;
        if (!byName.has(name)) byName.set(name, new Map());
        const m = byName.get(name)!;
        m.set(weekNo, (m.get(weekNo) || 0) + planned);
      }
    }
  }
  const candidates = Array.from(byName.entries())
    .map(([name, byWeek]) => ({
      name,
      weeks: Array.from(byWeek.entries())
        .filter(([, sets]) => sets >= 2)
        .map(([week]) => week)
        .sort((a, b) => a - b),
    }))
    .filter((c) => c.weeks.includes(1) && c.weeks.length >= 2)
    .sort((a, b) => b.weeks.length - a.weeks.length);
  expect(candidates.length, 'упражнение с ≥2 сетами в неделе 1 и ещё одной неделе').toBeGreaterThan(0);
  return { name: candidates[0].name, weeks: [1, candidates[0].weeks.find((w) => w !== 1)!] };
}

type Occ = { week: number; si: number; ei: number };

function occurrencesOf(plan: any, name: string): Occ[] {
  const out: Occ[] = [];
  for (const wk of plan?.weeks || []) {
    (wk?.sessions || []).forEach((sess: any, si: number) => {
      (sess?.exercises || []).forEach((ex: any, ei: number) => {
        if (ex?.name === name) out.push({ week: Number(wk.week), si, ei });
      });
    });
  }
  return out;
}

/** Упражнение, встречающееся в неделе 1 и хотя бы ещё в одной неделе плана. */
function pickCommonExercise(plan: any): { name: string; occurrences: Occ[] } {
  const byName = new Map<string, Occ[]>();
  for (const wk of plan?.weeks || []) {
    (wk?.sessions || []).forEach((sess: any, si: number) => {
      (sess?.exercises || []).forEach((ex: any, ei: number) => {
        const name = String(ex?.name || '');
        if (!name) return;
        if (!byName.has(name)) byName.set(name, []);
        byName.get(name)!.push({ week: Number(wk.week), si, ei });
      });
    });
  }
  const candidates = Array.from(byName.entries())
    .map(([name, occurrences]) => ({
      name,
      occurrences,
      weeks: new Set(occurrences.map((o) => o.week)).size,
      inWeek1: occurrences.some((o) => o.week === 1),
    }))
    .filter((c) => c.inWeek1 && c.weeks >= 2)
    .sort((a, b) => b.weeks - a.weeks || b.occurrences.length - a.occurrences.length);
  expect(candidates.length, 'упражнение из недели 1 повторяется в других неделях').toBeGreaterThan(0);
  return { name: candidates[0].name, occurrences: candidates[0].occurrences };
}

function selectWeek(weekNo: number) {
  const pill = Array.from(document.querySelectorAll('[data-arm="week-pills"] button')).find((b) =>
    (b.getAttribute('aria-label') || '').startsWith(`Неделя ${weekNo},`),
  ) as HTMLButtonElement | undefined;
  expect(pill, `пилюля недели ${weekNo}`).toBeTruthy();
  fireEvent.click(pill!);
}

function rowsText(name: string): string[] {
  return screen
    .getAllByRole('button', { name: `Править ${name}` })
    .map((b) => (b.closest('.ad-ex') as HTMLElement | null)?.textContent || '');
}

function propagateToggle(): HTMLButtonElement | null {
  return document.querySelector('[data-arm="edit-propagate"]') as HTMLButtonElement | null;
}

describe('ARM wave 7: source-guard', () => {
  it('микроблок, недельный отчёт и массовая правка подключены', () => {
    expect(SRC).toContain("from '../../../engines/arm/arm-corrective-block.engine'");
    expect(SRC).toContain('buildArmCorrectiveBlock(');
    expect(SRC).toContain('isArmWeakPoint(');
    expect(SRC).toContain('ARM_CORRECTIVE_PHASE_LABEL');
    expect(SRC).toContain('hook="corrective-block"');
    expect(SRC).toContain('data-arm="corrective-week"');
    expect(SRC).toContain('data-arm="corrective-note"');
    expect(SRC).toContain('data-arm="corrective-empty"');
    expect(SRC).toContain('не медицинская норма');
    expect(SRC).toContain('hook="weekly-report"');
    expect(SRC).toContain('data-arm="weekly-report-row"');
    expect(SRC).toContain('data-arm="weekly-report-empty"');
    expect(SRC).toContain('data-arm="edit-propagate"');
    expect(SRC).toContain('Применить к другим неделям');
    expect(SRC).toContain('disabled={sameOtherWeekKeys.length === 0}');
    expect(SRC).toContain('setPropagateEdit(false)');
  });

  it('MEV-калибровка и адаптивный тейпер подключены напрямую из движков', () => {
    expect(SRC).toContain("from '../../../engines/arm/arm-mev-calibration.engine'");
    expect(SRC).toContain('calibrateArmMevFromFact(');
    expect(SRC).toContain('ARM_MEV_CALIBRATION_LABEL');
    expect(SRC).toContain('hook="mev-calibration"');
    expect(SRC).toContain('data-arm="mev-row"');
    expect(SRC).toContain('data-arm="mev-note"');
    expect(SRC).toContain('data-arm="mev-empty"');
    expect(SRC).toContain("from '../../../engines/arm/arm-adaptive-taper.engine'");
    expect(SRC).toContain('buildArmAdaptiveTaper(');
    expect(SRC).toContain('pro7Readiness ?? null');
    expect(SRC).toContain('weeksUntilMeet');
    expect(SRC).toContain('baseWeeks');
    expect(SRC).toContain('taperStateFor(');
    expect(SRC).toContain('hook="adaptive-taper"');
    expect(SRC).toContain('data-arm="adaptive-taper-note"');
    // MEV-калибровка — рядом с «План vs факт», до оценки качества.
    const iFact = SRC.indexOf('data-arm="plan-fact-card"');
    const iMev = SRC.indexOf('hook="mev-calibration"');
    const iScore = SRC.indexOf('hook="plan-score"');
    expect(iFact).toBeGreaterThan(-1);
    expect(iMev).toBeGreaterThan(iFact);
    expect(iScore).toBeGreaterThan(iMev);
  });

  it('порядок карточек качества: plan-score → weekly-report → corrective-block → plan-audit', () => {
    const iScore = SRC.indexOf('hook="plan-score"');
    const iWeekly = SRC.indexOf('hook="weekly-report"');
    const iCorrective = SRC.indexOf('hook="corrective-block"');
    const iAudit = SRC.indexOf('data-arm="plan-audit-card"');
    expect(iScore).toBeGreaterThan(-1);
    expect(iWeekly).toBeGreaterThan(iScore);
    expect(iCorrective).toBeGreaterThan(iWeekly);
    expect(iAudit).toBeGreaterThan(iCorrective);
  });

  it('P2a: пустые sRPE/боль не превращаются в 0 (диапазоны 1..10 / 0..10)', () => {
    expect(SRC).toContain('parseRange(proSrpe, 1, 10)');
    expect(SRC).toContain('parseRange(proPain, 0, 10)');
    expect(SRC).not.toContain('const srpe = Number(proSrpe)');
    expect(SRC).not.toContain('const pain = Number(proPain)');
  });
});

describe('ARM wave 7: недельный отчёт качества и корректирующий микроблок', () => {
  it('после сборки в шаге качества есть строки недель, 4-недельный микроблок и оговорка об эвристике', async () => {
    // Слабые точки из диагностики (diagWeakPoints): даже если аудит плана закрыл все 12 точек,
    // микроблок строится по ним — как после применения диагностики из хаба.
    localStorage.setItem(
      'he_planner_apply',
      JSON.stringify({
        kind: 'weakpoints',
        label: 'тест wave 7',
        data: { armWeakPoints: ['cup_start', 'pron_open'] },
        ts: 1,
      }),
    );
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await screen.findByText(/План собран/, {}, { timeout: 60000 });
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));

    const card = document.querySelector('[data-arm="quality-card"]') as HTMLElement | null;
    expect(card, 'карточка качества').not.toBeNull();

    const weekly = card!.querySelector('[data-arm="weekly-report"]') as HTMLElement | null;
    expect(weekly, 'карточка недельного отчёта').not.toBeNull();
    expect(weekly!.textContent || '').toContain('Недельный отчёт качества');
    expect(weekly!.textContent || '').toMatch(/\d+ нед/);
    const rows = Array.from(weekly!.querySelectorAll('[data-arm="weekly-report-row"]'));
    expect(rows.length, 'строки недель').toBe(8);
    for (const row of rows) {
      expect((row.textContent || '').trim()).toMatch(/^Н\d+ · \d+ сетов · .+/);
    }
    expect(rows[0].textContent || '').toContain('Н1 · ');

    const corr = card!.querySelector('[data-arm="corrective-block"]') as HTMLElement | null;
    expect(corr, 'карточка корректирующего микроблока').not.toBeNull();
    expect(corr!.textContent || '').toContain('Корректирующий микро-блок');
    expect(corr!.textContent || '').toMatch(/4 нед · точек: \d+/);
    const weeks = Array.from(corr!.querySelectorAll('[data-arm="corrective-week"]'));
    expect(weeks.length, '4 недели микроблока').toBe(4);
    const phases = ['техника (learn)', 'изометрия (isometric)', 'нагрузка (load)', 'интеграция (integrate)'];
    weeks.forEach((wk, i) => {
      const text = wk.textContent || '';
      expect(text).toContain(`Н${i + 1} · ${phases[i]} · фокус: `);
      expect(text).toMatch(/×\d+-\d+/);
      expect(text).toContain('%');
    });
    expect(corr!.querySelector('[data-arm="corrective-rationale"]')?.textContent || '').toBeTruthy();
    const note = corr!.querySelector('[data-arm="corrective-note"]') as HTMLElement | null;
    expect(note, 'оговорка микроблока').not.toBeNull();
    expect(note!.textContent || '').toContain('практика/эвристика');
    expect(note!.textContent || '').toContain('не медицинская норма');
  }, 90000);

  it('без собранного плана шаг качества не показывает отчёт и микроблок', () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));
    expect(document.querySelector('[data-arm="weekly-report"]')).toBeNull();
    expect(document.querySelector('[data-arm="corrective-block"]')).toBeNull();
  });
});

describe('ARM wave 7: калибровка MEV по факту', () => {
  it('с фактом дневника показывает снижение MEV мышцы, Δ и оговорку об эвристике', () => {
    const plan = makePlan();
    const week1Iso = shiftIsoDate(localIsoDate(), -28);
    const saved = seedSavedPlanAt(plan, week1Iso);
    const target = pickRepeatedExerciseForMissed(saved);

    // По 1 сету (меньше плана ≥2) в двух неделях → две missed-строки одной мышцы → MEV −1.
    const sessions = target.weeks.map((weekNo) => ({
      date: shiftIsoDate(week1Iso, (weekNo - 1) * 7 + 1),
      exercises: [{ exerciseName: target.name, sets: [{ weightKg: 30, reps: 10, rir: 2 }] }],
    }));
    localStorage.setItem('he_workout_log_v2', JSON.stringify(sessions));

    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));

    const card = document.querySelector('[data-arm="mev-calibration"]') as HTMLElement | null;
    expect(card, 'карточка MEV-калибровки').not.toBeNull();
    expect(card!.textContent || '').toContain('MEV-калибровка по факту');
    expect(card!.textContent || '').toContain('↑0 ↓1');

    const rows = Array.from(card!.querySelectorAll('[data-arm="mev-row"]')) as HTMLElement[];
    expect(rows.length).toBeGreaterThan(0);
    const lowered = rows.find((r) => (r.textContent || '').includes('снижен'));
    expect(lowered, 'строка снижения MEV').toBeTruthy();
    expect(lowered!.textContent || '').toMatch(/снижен · Δ -1 сет · MEV \d+→\d+/);
    expect(lowered!.textContent || '').toContain('не медицинская норма');

    const summary = card!.querySelector('[data-arm="mev-summary"]') as HTMLElement | null;
    expect(summary, 'сводка MEV').not.toBeNull();
    expect(summary!.textContent || '').toContain('Калибровка MEV:');
    expect(summary!.textContent || '').toContain('-1 сет');

    const note = card!.querySelector('[data-arm="mev-note"]') as HTMLElement | null;
    expect(note, 'оговорка MEV').not.toBeNull();
    expect(note!.textContent || '').toContain('практика/эвристика');
    expect(note!.textContent || '').toContain('не медицинская норма');
  }, 30000);

  it('после сборки без факта: MEV-пусто и стандартный тейпер по умолчанию', async () => {
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '4 Сплит и цикл' }));
    fireEvent.click(screen.getByText('⚡ Собрать план'));
    await screen.findByText(/План собран/, {}, { timeout: 60000 });
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));

    const mev = document.querySelector('[data-arm="mev-calibration"]') as HTMLElement | null;
    expect(mev, 'карточка MEV-калибровки после сборки').not.toBeNull();
    expect(mev!.textContent || '').toContain('MEV-калибровка по факту');
    expect(mev!.textContent || '').toContain('нет данных');
    expect(mev!.querySelector('[data-arm="mev-row"]')).toBeNull();
    const empty = mev!.querySelector('[data-arm="mev-empty"]') as HTMLElement | null;
    expect(empty, 'пустое состояние MEV').not.toBeNull();
    expect(empty!.textContent || '').toContain('Нет данных факта для калибровки — заполните дневник');
    const mevNote = mev!.querySelector('[data-arm="mev-note"]') as HTMLElement | null;
    expect(mevNote, 'оговорка MEV').not.toBeNull();
    expect(mevNote!.textContent || '').toContain('практика/эвристика');
    expect(mevNote!.textContent || '').toContain('не медицинская норма');

    const taper = document.querySelector('[data-arm="adaptive-taper"]') as HTMLElement | null;
    expect(taper, 'карточка адаптивного тейпера после сборки').not.toBeNull();
    expect(taper!.textContent || '').toContain('Адаптивный тейпер');
    expect(taper!.textContent || '').toContain('стандартный · 1 нед');
    expect(taper!.textContent || '').toContain('Режим: стандартный · 1 нед · объём ×1 · интенсивность ×1');
    expect(taper!.textContent || '').toContain('стандартный тейпер');
    const taperNote = taper!.querySelector('[data-arm="adaptive-taper-note"]') as HTMLElement | null;
    expect(taperNote, 'оговорка тейпера').not.toBeNull();
    expect(taperNote!.textContent || '').toContain('практика/эвристика');
    expect(taperNote!.textContent || '').toContain('не медицинская норма');
  }, 90000);
});

describe('ARM wave 7: адаптивный тейпер по готовности pro7', () => {
  it('P2a: пустые входы → unknown/нейтральный тейпер, строка готовности не заявляет sRPE 0', () => {
    // Профиль с пустыми строками сна/HRV/стресса: пусто ≠ 0, сигналов нет → unknown.
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({ id: 'test-user', settings: { lifestyle: { sleepHours: '', morningHRV: '', stressLevel: '' } } }),
    );
    const plan = makePlan();
    seedSavedPlanAt(plan, shiftIsoDate(localIsoDate(), -7));
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));

    const taper = () => document.querySelector('[data-arm="adaptive-taper"]') as HTMLElement | null;
    expect(taper(), 'карточка адаптивного тейпера').not.toBeNull();
    expect(taper()!.textContent || '').toContain('стандартный · 1 нед');
    expect(taper()!.textContent || '').toContain('нет данных готовности/ACWR — стандартный тейпер');
    expect(taper()!.textContent || '').not.toContain('sRPE 0');

    const pro7 = document.querySelector('[data-arm="pro7-card"]') as HTMLElement | null;
    expect(pro7, 'карточка готовности pro7').not.toBeNull();
    expect(pro7!.textContent || '').not.toContain('sRPE 0');
    expect(pro7!.textContent || '').not.toContain('Готовность:');
    expect(pro7!.querySelector('[data-arm="pro7-srpe"]')?.textContent || '').toContain('—');

    // Вне диапазона (11 / −1) — тоже не сигнал: готовность остаётся неизвестной.
    const pain = document.querySelector("[aria-label='Боль локоть']") as HTMLInputElement | null;
    expect(pain, 'поле боли локтя').not.toBeNull();
    fireEvent.change(pain!, { target: { value: '11' } });
    expect(taper()!.textContent || '').toContain('нет данных готовности/ACWR — стандартный тейпер');
    fireEvent.change(pain!, { target: { value: '-1' } });
    expect(taper()!.textContent || '').toContain('нет данных готовности/ACWR — стандартный тейпер');
    expect(pro7!.querySelector('[data-arm="pro7-srpe"]')?.textContent || '').toContain('—');
  }, 30000);

  it('жёлтая готовность → разгрузочный (deload), красная → удержание (hold), оговорка на месте', () => {
    const plan = makePlan();
    seedSavedPlanAt(plan, shiftIsoDate(localIsoDate(), -7));
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));

    const taper = () => document.querySelector('[data-arm="adaptive-taper"]') as HTMLElement | null;
    expect(taper(), 'карточка адаптивного тейпера').not.toBeNull();
    expect(taper()!.textContent || '').toContain('стандартный · 1 нед');
    const note = taper()!.querySelector('[data-arm="adaptive-taper-note"]') as HTMLElement | null;
    expect(note, 'оговорка тейпера').not.toBeNull();
    expect(note!.textContent || '').toContain('практика/эвристика');
    expect(note!.textContent || '').toContain('не медицинская норма');

    const pain = document.querySelector("[aria-label='Боль локоть']") as HTMLInputElement | null;
    expect(pain, 'поле боли локтя').not.toBeNull();

    // Боль 5 → жёлтая готовность → deload (×0.85 / ×0.95).
    fireEvent.change(pain!, { target: { value: '5' } });
    expect(taper()!.textContent || '').toContain('разгрузочный · 1 нед');
    expect(taper()!.textContent || '').toContain('×0.85');
    expect(taper()!.textContent || '').toContain('×0.95');

    // Боль 8 → красная готовность без elevated ACWR → hold (×0.5 / ×0.6).
    fireEvent.change(pain!, { target: { value: '8' } });
    expect(taper()!.textContent || '').toContain('удержание · 1 нед');
    expect(taper()!.textContent || '').toContain('×0.5');
    expect(taper()!.textContent || '').toContain('×0.6');
    expect(taper()!.textContent || '').toContain('практика/эвристика');
    expect(taper()!.textContent || '').toContain('не медицинская норма');
  }, 30000);
});

describe('ARM wave 7: адаптивный тейпер — дата старта и окно плана (P1b)', () => {
  it('будущая дата старта ужимает окно тейпера из trailing-хвоста плана и показывает заметку', () => {
    const plan = makePlanWithPeak();
    expect(plan.peakWindows?.[0]?.leadWeeks?.length, 'окно старта A = 3 нед').toBe(3);
    // Волна 20 (review): превью берёт окно из taperStateFor (trailing deload/peaking),
    // как билдер, а не из peakWindows.leadWeeks — выставляем хвост из 3 недель.
    plan.weeks[5].phase = 'deload';
    plan.weeks[6].phase = 'peaking';
    plan.weeks[7].phase = 'peaking';
    seedSavedPlanWithDate(plan, shiftIsoDate(localIsoDate(), 10)); // 2 нед до старта
    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '6 Веса и качество' }));

    const taper = () => document.querySelector('[data-arm="adaptive-taper"]') as HTMLElement | null;
    expect(taper(), 'карточка адаптивного тейпера').not.toBeNull();
    // baseWeeks=3 из trailing-фаз плана (taperStateFor), weeksUntilMeet=2 → окно ужато до 2 нед.
    expect(taper()!.textContent || '').toContain('стандартный · 2 нед');
    expect(taper()!.textContent || '').toContain('Режим: стандартный · 2 нед');
    expect(taper()!.textContent || '').toContain('до старта 2 нед — окно ужато с 3 до 2 нед');
    expect(taper()!.textContent || '').toContain('недель до старта 2');
    expect(taper()!.textContent || '').toContain('базовое окно 3 нед');

    // Красная готовность + близкий старт: режим hold и множители сохраняются, недели ужаты.
    const pain = document.querySelector("[aria-label='Боль локоть']") as HTMLInputElement | null;
    expect(pain, 'поле боли локтя').not.toBeNull();
    fireEvent.change(pain!, { target: { value: '8' } });
    expect(taper()!.textContent || '').toContain('удержание · 2 нед');
    expect(taper()!.textContent || '').toContain('Режим: удержание · 2 нед · объём ×0.5 · интенсивность ×0.6');
    expect(taper()!.textContent || '').toContain(
      'окно ужато с 3 до 2 нед (режим «удержание» и множители готовности/ACWR сохранены)',
    );
  }, 30000);
});

describe('ARM wave 7: массовая правка на другие недели', () => {
  it('тумблер есть в редакторе; с включённым — правка всех недель, один undo отменяет всё', () => {
    const plan = makePlan();
    const saved = seedSavedPlan(plan);
    const { name, occurrences } = pickCommonExercise(saved);
    const otherWeeks = Array.from(new Set(occurrences.filter((o) => o.week !== 1).map((o) => o.week)));
    expect(otherWeeks.length).toBeGreaterThan(0);

    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '5 План' }));

    expect(rowsText(name).some((t) => t.includes('17×'))).toBe(false);
    const editBtn = screen.getAllByRole('button', { name: `Править ${name}` })[0];
    fireEvent.click(editBtn);
    const prop = propagateToggle();
    expect(prop, 'тумблер массовой правки').not.toBeNull();
    expect(prop!.disabled).toBe(false);
    expect(prop!.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(prop!);
    expect(propagateToggle()!.getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(screen.getByLabelText(`Сеты ${name}`), { target: { value: '17' } });

    // Правка применена к текущей неделе и ко всем вхождениям того же имени в других неделях.
    const expectedCount = 1 + occurrences.filter((o) => o.week !== 1).length;
    expect(document.querySelector('[data-arm="edit-history"]')?.textContent || '').toContain(
      `Правки: ${expectedCount} упр.`,
    );
    expect(rowsText(name).some((t) => t.includes('17×'))).toBe(true);
    for (const wkNo of otherWeeks) {
      selectWeek(wkNo);
      const rows = rowsText(name);
      expect(rows.length, `строка ${name} в неделе ${wkNo}`).toBeGreaterThan(0);
      expect(
        rows.every((t) => t.includes('17×')),
        `неделя ${wkNo} получила правку`,
      ).toBe(true);
    }

    // Один undo откатывает все распространённые правки.
    fireEvent.click(document.querySelector('[data-arm="edit-undo"]') as HTMLButtonElement);
    expect(document.querySelector('[data-arm="edit-history"]')?.textContent || '').not.toContain('Правки:');
    for (const wkNo of otherWeeks) {
      selectWeek(wkNo);
      expect(
        rowsText(name).every((t) => !t.includes('17×')),
        `неделя ${wkNo} откатилась`,
      ).toBe(true);
    }
    selectWeek(1);
    expect(
      rowsText(name).every((t) => !t.includes('17×')),
      'неделя 1 откатилась',
    ).toBe(true);
  }, 60000);

  it('выключенный тумблер сохраняет легаси-поведение (только текущая неделя) и сбрасывается при закрытии', () => {
    const plan = makePlan();
    const saved = seedSavedPlan(plan);
    const { name, occurrences } = pickCommonExercise(saved);
    const otherWeek = occurrences.find((o) => o.week !== 1)!.week;

    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '5 План' }));
    let editBtn = screen.getAllByRole('button', { name: `Править ${name}` })[0];
    fireEvent.click(editBtn);
    expect(propagateToggle()!.getAttribute('aria-pressed')).toBe('false');

    // Включили → закрыли/открыли редактор: состояние тумблера сброшено.
    fireEvent.click(propagateToggle()!);
    expect(propagateToggle()!.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(editBtn);
    editBtn = screen.getAllByRole('button', { name: `Править ${name}` })[0];
    fireEvent.click(editBtn);
    expect(propagateToggle()!.getAttribute('aria-pressed')).toBe('false');

    fireEvent.change(screen.getByLabelText(`Сеты ${name}`), { target: { value: '17' } });
    expect(document.querySelector('[data-arm="edit-history"]')?.textContent || '').toContain('Правки: 1 упр.');
    expect(rowsText(name).some((t) => t.includes('17×'))).toBe(true);

    selectWeek(otherWeek);
    expect(
      rowsText(name).every((t) => !t.includes('17×')),
      'другая неделя не тронута',
    ).toBe(true);
  }, 60000);

  it('P2b: массовая правка шлёт только изменённое поле — независимая правка целевой недели сохраняется', () => {
    const plan = makePlan();
    const saved = seedSavedPlan(plan);
    const { name, occurrences } = pickCommonExercise(saved);
    const otherWeek = occurrences.find((o) => o.week !== 1)!.week;

    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '5 План' }));

    // Неделя 1: накопленная правка повторов = 5 (без массовой).
    fireEvent.click(screen.getAllByRole('button', { name: `Править ${name}` })[0]);
    fireEvent.change(screen.getByLabelText(`Повторы ${name}`), { target: { value: '5' } });
    expect(document.querySelector('[data-arm="edit-history"]')?.textContent || '').toContain('Правки: 1 упр.');

    // Другая неделя: независимая правка повторов = 9.
    selectWeek(otherWeek);
    fireEvent.click(screen.getAllByRole('button', { name: `Править ${name}` })[0]);
    fireEvent.change(screen.getByLabelText(`Повторы ${name}`), { target: { value: '9' } });
    expect(rowsText(name).some((t) => t.includes('×9-9'))).toBe(true);

    // Неделя 1: включаем массовую и меняем ДРУГОЕ поле — сеты 17.
    selectWeek(1);
    fireEvent.click(screen.getAllByRole('button', { name: `Править ${name}` })[0]);
    fireEvent.click(propagateToggle()!);
    fireEvent.change(screen.getByLabelText(`Сеты ${name}`), { target: { value: '17' } });
    expect(rowsText(name).some((t) => t.includes('17×5-5'))).toBe(true);

    // В целевой неделе сеты 17, но независимые повторы 9 сохранились (не затёрты 5).
    selectWeek(otherWeek);
    const rows = rowsText(name);
    expect(
      rows.some((t) => t.includes('17×9-9')),
      `целевая неделя: ${rows.join(' | ')}`,
    ).toBe(true);
    expect(rows.some((t) => t.includes('17×5-5'))).toBe(false);
  }, 60000);

  it('P2b: ↩ при включённой массовой правке снимает правки упражнения во всех неделях; один undo возвращает всё', () => {
    const plan = makePlan();
    const saved = seedSavedPlan(plan);
    const { name, occurrences } = pickCommonExercise(saved);
    const otherWeeks = Array.from(new Set(occurrences.filter((o) => o.week !== 1).map((o) => o.week)));
    expect(otherWeeks.length).toBeGreaterThan(0);

    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '5 План' }));

    fireEvent.click(screen.getAllByRole('button', { name: `Править ${name}` })[0]);
    fireEvent.click(propagateToggle()!);
    fireEvent.change(screen.getByLabelText(`Сеты ${name}`), { target: { value: '17' } });
    expect(rowsText(name).some((t) => t.includes('17×'))).toBe(true);

    // ↩ при включённом тумблере: текущая неделя + все недели с тем же именем.
    fireEvent.click(screen.getByRole('button', { name: `Сбросить правку ${name}` }));
    expect(document.querySelector('[data-arm="edit-history"]')?.textContent || '').not.toContain('Правки:');
    expect(rowsText(name).some((t) => t.includes('17×'))).toBe(false);
    for (const wkNo of otherWeeks) {
      selectWeek(wkNo);
      expect(
        rowsText(name).some((t) => t.includes('17×')),
        `неделя ${wkNo} очищена`,
      ).toBe(false);
    }

    // Один undo возвращает и неделю 1, и все распространённые правки.
    fireEvent.click(document.querySelector('[data-arm="edit-undo"]') as HTMLButtonElement);
    expect(document.querySelector('[data-arm="edit-history"]')?.textContent || '').toContain('Правки:');
    selectWeek(1);
    expect(rowsText(name).some((t) => t.includes('17×'))).toBe(true);
    for (const wkNo of otherWeeks) {
      selectWeek(wkNo);
      expect(
        rowsText(name).some((t) => t.includes('17×')),
        `неделя ${wkNo} восстановлена`,
      ).toBe(true);
    }
  }, 60000);

  it('P2b: переключение недели сбрасывает тумблер массовой правки', () => {
    const plan = makePlan();
    const saved = seedSavedPlan(plan);
    const { name, occurrences } = pickCommonExercise(saved);
    const otherWeek = occurrences.find((o) => o.week !== 1)!.week;

    render(<ArmAutoConstructor />);
    fireEvent.click(screen.getByRole('button', { name: '5 План' }));

    fireEvent.click(screen.getAllByRole('button', { name: `Править ${name}` })[0]);
    fireEvent.click(propagateToggle()!);
    expect(propagateToggle()!.getAttribute('aria-pressed')).toBe('true');

    selectWeek(otherWeek);
    fireEvent.click(screen.getAllByRole('button', { name: `Править ${name}` })[0]);
    expect(propagateToggle()!.getAttribute('aria-pressed')).toBe('false');

    fireEvent.change(screen.getByLabelText(`Сеты ${name}`), { target: { value: '17' } });
    expect(rowsText(name).some((t) => t.includes('17×'))).toBe(true);
    selectWeek(1);
    expect(rowsText(name).some((t) => t.includes('17×'))).toBe(false);
  }, 60000);
});
