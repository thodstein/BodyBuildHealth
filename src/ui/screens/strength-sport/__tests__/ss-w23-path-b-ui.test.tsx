/**
 * ss-w23-path-b-ui.test.tsx — W7B (TP-B-01-UI, TP-B-02-UI, TP-B-05-UI, TP-B-08-UI,
 * TP-B-09, TP-B-10, TP-B-11-UI): путь B в конструкторе ТА/стронга.
 *
 * Покрытие:
 *  - parseSSExerciseIdList + excluded/favorite ввод (draft → inputSnapshot → исключённые не в плане);
 *  - quality: allowExotic/avoidAxialLoad/bodyweightCapability/tireFixedMass → draft + inputSnapshot;
 *  - athlete: лимит длительности сессии (input + чипы) и валидация 20..300;
 *  - params-validation: некорректный лимит → баннер, сборка не запускается; после исправления — собирается;
 *  - сводка «Что учтено / Чего не хватает / Что будет с предупреждением» (normal + compact quick),
 *    совпадает с состоянием; чек-ин ≤2 → «делод»; stop → «Красный флаг/стоп»;
 *  - readiness-чек-лист: safety/ped/lab (совместимость с прежними 4 проверками);
 *  - PM-подсказка из журнала: появляется, НЕ применяется сама; apply → workMax + userWorkMaxKeys; dismiss скрывает;
 *  - мост в каталог: pick-program-instead → catalog, catalog-back → мастер с сохранёнными полями;
 *    catalog-adapt не сбрасывает excluded/favorite/лимит;
 *  - kit-контракт: type=button/aria-label/≥44px, без select/checkbox/hostile-API;
 *  - draft persist: новые поля переживают reload.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import {
  SS_WIZARD_DRAFT_KEY,
  SS_DEMO_WORKMAX_SEEDS,
  parseSsWizardDraft,
  serializeSsWizardDraft,
  parseSSExerciseIdList,
  buildSSReadinessChecks,
} from '../strength-sport-wizard-nav';
import { buildStrengthSportInputSummary } from '../strength-sport-input-summary';
import { validateStrengthSportParams } from '../strength-sport-params-schema';
import {
  loadStrengthSportPlan,
  saveStrengthSportPlan,
} from '../../../../engines/strength-sport/strength-sport-storage';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';
import { SESSION_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import { SS_PAIN_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-safety-advisory.engine';
import { pushCheckin, saveCheckins } from '../../../../engines/strength-sport/strength-sport-planner-pro.engine';

const WIZARD_STATE_KEY = 'he_ss_wizard_state_v1';
const TEST_TIMEOUT = 30000;

const FULL_WM = {
  snatch: 80,
  cleanJerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 70,
  yokeWalk: 200,
  farmersWalk: 140,
  atlasStone: 100,
};

const LOG_ENTRY = {
  id: 'log-hint-1',
  planId: 'p-hint-journal',
  date: '2026-12-20',
  week: 1,
  day: 1,
  sessionTag: 'snatch_day',
  exerciseId: 'snatch',
  exerciseName: 'Рывок',
  setIndex: 0,
  occurrence: 0,
  targetWeightKg: 70,
  targetReps: 1,
  actualWeightKg: 84,
  actualReps: 1,
  missedReps: 0,
  made: true,
  skipped: false,
  ts: 1700000000000,
};

const PAIN_STOP_LOG = {
  location: 'patellar',
  during010: 8,
  nextMorning010: null,
  nightPain: false,
  sharp: false,
  weeksRising: false,
  flags: { acutePain: false, swelling: false, numbness: false, jointClickPain: false },
  morningStiffness: null,
  plyoTolerated: null,
};

function q<T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T | null {
  return root.querySelector(sel) as T | null;
}

function setDraft(data: Record<string, any>): void {
  localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft(data));
}

function draftNow(): Record<string, any> {
  return parseSsWizardDraft(localStorage.getItem(SS_WIZARD_DRAFT_KEY))?.data || {};
}

function wizardStateNow(): Record<string, any> {
  try {
    return JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
  } catch {
    return {};
  }
}

function stepPill(container: HTMLElement, id: string): HTMLButtonElement | null {
  return container.querySelector(`[data-ss="steps"] button[data-step="${id}"]`) as HTMLButtonElement | null;
}

function clickStep(container: HTMLElement, id: string): void {
  const b = stepPill(container, id);
  expect(b, `шаг ${id}`).toBeTruthy();
  fireEvent.click(b!);
}

function makePlan(
  mode: 'weightlifting' | 'strongman' = 'weightlifting',
  over: Record<string, any> = {},
): StrengthSportPlan {
  return buildStrengthSportPlan({
    mode,
    goal: 'strength',
    level: mode === 'strongman' ? 'advanced' : 'intermediate',
    weeks: 2,
    daysPerWeek: 2,
    bodyweight: 82,
    sex: 'male',
    workMax: { ...FULL_WM },
    ...over,
  } as any) as StrengthSportPlan;
}

function findAdaptableSsCard(container: HTMLElement): HTMLElement | null {
  const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-ss="catalog-card"][data-runner="ss-cycle"]'));
  return (
    cards.find((card) => {
      const btn = card.querySelector<HTMLButtonElement>('[data-ss="catalog-adapt"]');
      return !!btn && !btn.disabled;
    }) ?? null
  );
}

/** Дождаться завершения async build() (сообщение «План собран» ставится в конце, после года). */
async function waitBuildSettled(container: HTMLElement): Promise<void> {
  await waitFor(() => expect(q(container, '[data-ss="msg"]')?.textContent || '').toMatch(/План собран/), {
    timeout: 15000,
  });
}

beforeEach(() => {
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {}
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {}
});

describe('W7B pure helpers: parse id / summary / readiness extension', () => {
  it('parseSSExerciseIdList: запятая/пробелы/; → lowercase, trim, без пустых и дублей', () => {
    expect(parseSSExerciseIdList(' Back_Squat, DEADLIFT  snatch;;back_squat\n ')).toEqual([
      'back_squat',
      'deadlift',
      'snatch',
    ]);
    expect(parseSSExerciseIdList(' , , ')).toEqual([]);
    expect(parseSSExerciseIdList([])).toEqual([]);
    expect(parseSSExerciseIdList(null)).toEqual([]);
  });

  it('buildStrengthSportInputSummary: демо-ПМ/нет даты/боль не проверена → missing+warnings (делод при чек-ине ≤2)', () => {
    const s = buildStrengthSportInputSummary(
      {
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 8,
        daysPerWeek: 3,
        workMax: { ...SS_DEMO_WORKMAX_SEEDS },
      },
      {
        hasUserWorkMax: false,
        readinessSafety: { checked: false },
        profileSubstancesCount: 0,
        hasSessionLog: false,
        checkinScore: 2,
        workMode: 'normal',
      },
    );
    const acc = s.accounted.join(' | ');
    expect(acc).toContain('Режим: Тяжёлая атлетика');
    expect(acc).toContain('8 нед × 3 дн/нед');
    const miss = s.missing.join(' | ');
    expect(miss).toMatch(/ПМ не заданы.*демо/);
    expect(miss).toContain('Дата старта не выбрана');
    expect(miss).toContain('Проверка боли/флагов не проводилась');
    expect(miss).toContain('Профиль ПЭД не заполнен');
    expect(miss).toContain('Журнал сессий пуст');
    const warn = s.warningNotes.join(' | ');
    expect(warn).toContain('План будет на демо-весах');
    expect(warn).toContain('Чек-ин ≤2');
    expect(warn).toContain('делод');
    expect(warn).toContain('После сборки предупреждения');
  });

  it('buildStrengthSportInputSummary: полный вход → accounted перечисляет ПМ/инвентарь/исключения/лимит/ПЭД/сезон; stop → красный флаг', () => {
    const input: any = {
      mode: 'strongman',
      goal: 'peaking',
      level: 'advanced',
      weeks: 12,
      daysPerWeek: 4,
      workMax: { ...FULL_WM },
      userWorkMaxKeys: Object.keys(FULL_WM),
      equipment: ['barbell', 'other'],
      injuries: [{ location: 'knee' }],
      mobilityRestrictions: ['ankle'],
      excludedExercises: ['back_squat'],
      favoriteExercises: ['atlas_stone_load'],
      allowExotic: true,
      avoidAxialLoad: true,
      tireFixedMass: true,
      bodyweightCapability: { pullUpsStrict: 8, dipsStrict: 5 },
      sessionDurationCapMin: 60,
      cycleId: 'ss-ta-general-8',
      cycleMode: 'adapt',
      patternId: 'p1',
      methodology: 'pre_exhaust',
      dupMode: 'wave',
      intensityTech: 'cluster',
      volumeWavePct: 10,
      weakPoints: ['jerk_drive'],
      competitionDate: '2027-03-01',
      taperWeeks: 2,
      weightCutKg: 3,
      contest: { name: 'Local', events: [{ id: 'yoke_walk' }, { id: 'atlas_stone_load' }] },
      age: 40,
      sex: 'male',
      mastersVolumePct: 10,
      bodyweight: 95,
      startDate: '2027-01-04',
      acwr: { ratio: 1.1, zone: 'optimal' },
      hrvHistory: [60, 61, 62, 63, 64, 65, 66],
    };
    const s = buildStrengthSportInputSummary(input, {
      hasUserWorkMax: true,
      readinessSafety: { checked: true, stop: true, redFlags: true, note: 'красный флаг' },
      profileSubstancesCount: 2,
      hasSessionLog: true,
      checkinScore: 4,
      seasonBlocks: 3,
      seasonWeeks: 26,
    });
    const acc = s.accounted.join(' | ');
    expect(acc).toContain('ПМ пользователя');
    expect(acc).toContain('Исключённые упражнения: back_squat');
    expect(acc).toContain('Предпочтительные упражнения: atlas_stone_load');
    expect(acc).toContain('Экзотические упражнения');
    expect(acc).toContain('Осевая нагрузка');
    expect(acc).toContain('Покрышка');
    expect(acc).toContain('Собственный вес');
    expect(acc).toContain('Цикл: ss-ta-general-8');
    expect(acc).toContain('Лимит сессии: 60 мин');
    expect(acc).toContain('Мастерс');
    expect(acc).toContain('Весогонка');
    expect(acc).toContain('Контест: 2');
    expect(acc).toContain('ПЭД-контекст: вещества профиля (2)');
    expect(acc).toContain('ACWR');
    expect(acc).toContain('HRV-история: 7');
    expect(acc).toContain('Сезон: 3');
    expect(s.missing.join(' | ')).not.toContain('ПМ не заданы');
    expect(s.warningNotes.join(' | ')).toContain('Красный флаг/стоп');
  });

  it('buildSSReadinessChecks: без новых полей — прежние 4 проверки; с полями — safety/ped/lab (info)', () => {
    const base = buildSSReadinessChecks({ mode: 'strongman', workMax: {} });
    expect(base.map((c) => c.id)).toEqual(['workmax', 'cycle', 'dates', 'contest']);
    const withExt = buildSSReadinessChecks({
      mode: 'weightlifting',
      workMax: { ...FULL_WM },
      userWorkMaxKeys: Object.keys(FULL_WM),
      safety: { checked: false },
      pedSubstancesCount: 2,
      hasLabMultiplier: false,
    });
    expect(withExt.map((c) => c.id)).toEqual(['workmax', 'cycle', 'dates', 'safety', 'ped', 'lab']);
    const safety = withExt.find((c) => c.id === 'safety')!;
    expect(safety.status).toBe('warn');
    expect(safety.text).toContain('не проводилась');
    expect(safety.text).toContain('не значит');
    const ped = withExt.find((c) => c.id === 'ped')!;
    expect(ped.status).toBe('info');
    expect(ped.text).toContain('mrvMult = 1.00');
    expect(ped.text).toContain('дозы не назначаются');
    const lab = withExt.find((c) => c.id === 'lab')!;
    expect(lab.status).toBe('info');
    expect(lab.text).toContain('1.00');
    const stop = buildSSReadinessChecks({
      mode: 'weightlifting',
      safety: { checked: true, stop: true },
    }).find((c) => c.id === 'safety')!;
    expect(stop.status).toBe('warn');
    expect(stop.text).toMatch(/Красный флаг\/стоп/);
    const ok = buildSSReadinessChecks({
      mode: 'weightlifting',
      safety: { checked: true },
    }).find((c) => c.id === 'safety')!;
    expect(ok.status).toBe('ok');
    const caution = buildSSReadinessChecks({
      mode: 'weightlifting',
      safety: { checked: true, caution: true },
    }).find((c) => c.id === 'safety')!;
    expect(caution.status).toBe('warn');
  });

  it('validateStrengthSportParams: weeks=99/cap=5 → errors; валидный вход ok', () => {
    const bad = validateStrengthSportParams({ mode: 'weightlifting', weeks: 99, sessionDurationCapMin: 5 } as any, {
      mode: 'normal',
    });
    expect(bad.ok).toBe(false);
    expect(bad.errors.map((e) => e.key)).toEqual(expect.arrayContaining(['weeks', 'sessionDurationCapMin']));
    expect(bad.errors.find((e) => e.key === 'sessionDurationCapMin')!.message).toContain('20');
    const ok = validateStrengthSportParams(
      { mode: 'weightlifting', weeks: 8, daysPerWeek: 3, sessionDurationCapMin: 60 } as any,
      { mode: 'normal' },
    );
    expect(ok.ok).toBe(true);
  });
});

describe('W7B UI: поля входа TP-B-02/08', () => {
  it(
    'athlete: excluded/favorite вводятся, парсятся в draft и inputSnapshot; исключённые отсутствуют в плане',
    async () => {
      setDraft({
        step: 'athlete',
        mode: 'weightlifting',
        level: 'intermediate',
        weeks: 2,
        days: 2,
        workMode: 'normal',
        workModeChosen: true,
      });
      const { container } = render(<StrengthSportConstructor />);
      const ex = q<HTMLInputElement>(container, '[data-ss="excluded-exercises"]')!;
      const fav = q<HTMLInputElement>(container, '[data-ss="favorite-exercises"]')!;
      expect(ex).toBeTruthy();
      expect(fav).toBeTruthy();
      expect(ex.getAttribute('aria-label')).toBeTruthy();
      expect(fav.getAttribute('aria-label')).toBeTruthy();
      expect(ex.getAttribute('placeholder') || '').toContain('back_squat');
      expect(q(container, '[data-ss="excluded-exercises-hint"]')?.textContent || '').toContain('159 id');
      fireEvent.change(ex, { target: { value: ' Back_Squat, SNATCH_PULL  back_squat ' } });
      fireEvent.change(fav, { target: { value: 'hang_snatch,power_snatch' } });
      await waitFor(() => {
        expect(draftNow().excludedExercises).toEqual(['back_squat', 'snatch_pull']);
        expect(draftNow().favoriteExercises).toEqual(['hang_snatch', 'power_snatch']);
      });
      clickStep(container, 'split');
      fireEvent.click(q(container, '[data-ss="build"]')!);
      await waitFor(
        () => expect(loadStrengthSportPlan()?.inputSnapshot?.excludedExercises).toEqual(['back_squat', 'snatch_pull']),
        {
          timeout: 15000,
        },
      );
      const plan: any = loadStrengthSportPlan();
      expect(plan.inputSnapshot.favoriteExercises).toEqual(['hang_snatch', 'power_snatch']);
      const ids = new Set<string>();
      for (const wk of plan.weeksData) {
        for (const s of wk.sessions) for (const e of s.exercises) ids.add(String(e.id).toLowerCase());
      }
      expect(ids.has('back_squat')).toBe(false);
      expect(ids.has('snatch_pull')).toBe(false);
      expect(ids.size).toBeGreaterThan(0);
      await waitBuildSettled(container);
    },
    TEST_TIMEOUT,
  );

  it(
    'quality: allow-exotic/avoid-axial/bodyweightCapability переключаются, пишутся в draft и inputSnapshot',
    async () => {
      expect(saveStrengthSportPlan(makePlan('weightlifting'))).toBe(true);
      setDraft({
        step: 'quality',
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 2,
        days: 2,
        workMode: 'normal',
        workModeChosen: true,
      });
      const { container } = render(<StrengthSportConstructor />);
      await waitFor(() => expect(q(container, '[data-ss="allow-exotic"]')).toBeTruthy(), { timeout: 8000 });
      const allow = q<HTMLButtonElement>(container, '[data-ss="allow-exotic"]')!;
      const axial = q<HTMLButtonElement>(container, '[data-ss="avoid-axial"]')!;
      for (const b of [allow, axial]) {
        expect(b.getAttribute('type')).toBe('button');
        expect(b.getAttribute('aria-pressed')).toBe('false');
        expect(parseFloat(b.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
        expect(b.getAttribute('aria-label')).toBeTruthy();
      }
      fireEvent.click(allow);
      fireEvent.click(axial);
      expect(allow.getAttribute('aria-pressed')).toBe('true');
      expect(axial.getAttribute('aria-pressed')).toBe('true');
      const pu = q<HTMLInputElement>(container, '[data-ss="bw-pullups"]')!;
      const dips = q<HTMLInputElement>(container, '[data-ss="bw-dips"]')!;
      expect(pu.getAttribute('aria-label')).toBeTruthy();
      expect(dips.getAttribute('aria-label')).toBeTruthy();
      fireEvent.change(pu, { target: { value: '8' } });
      fireEvent.change(dips, { target: { value: '5' } });
      await waitFor(() => {
        expect(draftNow().allowExotic).toBe(true);
        expect(draftNow().avoidAxialLoad).toBe(true);
        expect(draftNow().bodyweightCapability).toEqual({ pullUpsStrict: 8, dipsStrict: 5 });
      });
      clickStep(container, 'split');
      fireEvent.click(q(container, '[data-ss="build"]')!);
      await waitFor(() => expect(loadStrengthSportPlan()?.inputSnapshot?.allowExotic).toBe(true), { timeout: 15000 });
      const snap: any = loadStrengthSportPlan()!.inputSnapshot;
      expect(snap.avoidAxialLoad).toBe(true);
      expect(snap.bodyweightCapability).toEqual({ pullUpsStrict: 8, dipsStrict: 5 });
      await waitBuildSettled(container);
    },
    TEST_TIMEOUT,
  );

  it(
    'strongman: tire-fixed-mass и sessionDurationCapMin из плана/черновика уходят в inputSnapshot',
    async () => {
      expect(saveStrengthSportPlan(makePlan('strongman', { tireFixedMass: true, sessionDurationCapMin: 60 }))).toBe(
        true,
      );
      setDraft({
        step: 'quality',
        mode: 'strongman',
        goal: 'strength',
        level: 'advanced',
        weeks: 2,
        days: 2,
        workMode: 'normal',
        workModeChosen: true,
      });
      const { container } = render(<StrengthSportConstructor />);
      await waitFor(() => expect(q(container, '[data-ss="tire-fixed-mass"]')).toBeTruthy(), { timeout: 8000 });
      const tire = q<HTMLButtonElement>(container, '[data-ss="tire-fixed-mass"]')!;
      expect(tire.getAttribute('type')).toBe('button');
      expect(tire.getAttribute('aria-pressed')).toBe('true');
      expect(parseFloat(tire.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
      fireEvent.click(tire);
      expect(tire.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(tire);
      expect(tire.getAttribute('aria-pressed')).toBe('true');
      clickStep(container, 'split');
      fireEvent.click(q(container, '[data-ss="build"]')!);
      await waitFor(() => expect(loadStrengthSportPlan()?.inputSnapshot?.tireFixedMass).toBe(true), { timeout: 15000 });
      expect(loadStrengthSportPlan()?.inputSnapshot?.sessionDurationCapMin).toBe(60);
      await waitBuildSettled(container);
    },
    TEST_TIMEOUT,
  );

  it(
    'athlete: лимит сессии (input + быстрые чипы) попадает в inputSnapshot',
    async () => {
      setDraft({
        step: 'athlete',
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 2,
        days: 2,
        workMode: 'normal',
        workModeChosen: true,
      });
      const { container } = render(<StrengthSportConstructor />);
      const cap = q<HTMLInputElement>(container, '[data-ss="session-duration-cap"]')!;
      expect(cap).toBeTruthy();
      expect(cap.getAttribute('aria-label')).toBeTruthy();
      const chip45 = q<HTMLButtonElement>(container, '[data-ss="session-cap-45"]')!;
      expect(chip45.getAttribute('type')).toBe('button');
      expect(chip45.getAttribute('aria-label')).toBeTruthy();
      expect(parseFloat(chip45.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
      fireEvent.click(chip45);
      expect(cap.value).toBe('45');
      expect(draftNow().sessionDurationCapMin).toBe(45);
      fireEvent.change(cap, { target: { value: '60' } });
      await waitFor(() => expect(draftNow().sessionDurationCapMin).toBe(60));
      clickStep(container, 'split');
      fireEvent.click(q(container, '[data-ss="build"]')!);
      await waitFor(() => expect(loadStrengthSportPlan()?.inputSnapshot?.sessionDurationCapMin).toBe(60), {
        timeout: 15000,
      });
      await waitBuildSettled(container);
    },
    TEST_TIMEOUT,
  );

  it(
    'params-validation: некорректный лимит (5) → баннер, сборка не запускается; после исправления — собирается',
    async () => {
      setDraft({
        step: 'athlete',
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 2,
        days: 2,
        sessionDurationCapMin: 5,
        workMode: 'normal',
        workModeChosen: true,
      });
      const { container } = render(<StrengthSportConstructor />);
      const cap = q<HTMLInputElement>(container, '[data-ss="session-duration-cap"]')!;
      expect(cap.value).toBe('5');
      clickStep(container, 'split');
      const banner = q(container, '[data-ss="params-validation"]')!;
      expect(banner).toBeTruthy();
      expect(banner.textContent || '').toMatch(/меньше минимума 20/);
      fireEvent.click(q(container, '[data-ss="build"]')!);
      await waitFor(() => expect(q(container, '[data-ss="msg"]')?.textContent || '').toContain('не прошли проверку'), {
        timeout: 5000,
      });
      expect(loadStrengthSportPlan()).toBeFalsy();
      clickStep(container, 'athlete');
      fireEvent.change(q<HTMLInputElement>(container, '[data-ss="session-duration-cap"]')!, {
        target: { value: '60' },
      });
      clickStep(container, 'split');
      await waitFor(() => expect(q(container, '[data-ss="params-validation"]')).toBeNull());
      fireEvent.click(q(container, '[data-ss="build"]')!);
      await waitFor(() => expect(loadStrengthSportPlan()).toBeTruthy(), { timeout: 15000 });
      expect(loadStrengthSportPlan()?.inputSnapshot?.sessionDurationCapMin).toBe(60);
      await waitBuildSettled(container);
    },
    TEST_TIMEOUT,
  );
});

describe('W7B UI: сводка входа и готовность (TP-B-09)', () => {
  it('split: input-summary показывает «Что учтено / Чего не хватает / Что будет с предупреждением» по состоянию', () => {
    saveCheckins(pushCheckin([], { eventFatigue: 1, grip: 1, back: 1, sleep: 2, appetite: 2 }));
    setDraft({
      step: 'split',
      mode: 'weightlifting',
      level: 'intermediate',
      weeks: 4,
      days: 3,
      workMode: 'normal',
      workModeChosen: true,
    });
    const { container } = render(<StrengthSportConstructor />);
    const root = q(container, '[data-ss="input-summary"]')!;
    expect(root).toBeTruthy();
    const acc = q(root, '[data-ss="summary-accounted"]')!.textContent || '';
    expect(acc).toContain('Что учтено');
    expect(acc).toContain('Тяжёлая атлетика');
    expect(acc).toContain('4 нед × 3 дн/нед');
    const miss = q(root, '[data-ss="summary-missing"]')!.textContent || '';
    expect(miss).toContain('Чего не хватает');
    expect(miss).toMatch(/ПМ не заданы/);
    expect(miss).toMatch(/демо/);
    expect(miss).toContain('Проверка боли/флагов не проводилась');
    expect(miss).toContain('Профиль ПЭД не заполнен');
    expect(miss).toContain('Журнал сессий пуст');
    const warn = q(root, '[data-ss="summary-warnings"]')!.textContent || '';
    expect(warn).toContain('Что будет с предупреждением');
    expect(warn).toContain('План будет на демо-весах');
    expect(warn).toContain('Чек-ин ≤2');
    expect(warn).toContain('делод');
    expect(warn).toContain('После сборки предупреждения появятся в плане');
  });

  it('split: сводка отражает пользовательские ПМ/инвентарь/травмы/исключения/лимит из состояния', () => {
    localStorage.setItem(
      WIZARD_STATE_KEY,
      JSON.stringify({
        workMax: { ...FULL_WM },
        userWorkMaxKeys: Object.keys(FULL_WM),
        equipment: ['barbell'],
        injuries: [{ location: 'knee' }],
        mobility: ['ankle'],
        excludedExercises: ['back_squat'],
        favoriteExercises: ['hang_snatch'],
        sessionDurationCapMin: 60,
        allowExotic: true,
        avoidAxialLoad: true,
      }),
    );
    setDraft({
      step: 'split',
      mode: 'weightlifting',
      level: 'intermediate',
      weeks: 2,
      days: 2,
      workMode: 'normal',
      workModeChosen: true,
    });
    const { container } = render(<StrengthSportConstructor />);
    const acc = q(container, '[data-ss="summary-accounted"]')!.textContent || '';
    expect(acc).toContain('ПМ пользователя');
    expect(acc).toContain('Инвентарь: barbell');
    expect(acc).toContain('Травмы: 1');
    expect(acc).toContain('Исключённые упражнения: back_squat');
    expect(acc).toContain('Предпочтительные упражнения: hang_snatch');
    expect(acc).toContain('Экзотические упражнения');
    expect(acc).toContain('Осевая нагрузка');
    expect(acc).toContain('Лимит сессии: 60 мин');
    expect(acc).toContain('Мобильность: ankle');
    const warn = q(container, '[data-ss="summary-warnings"]')!.textContent || '';
    expect(warn).not.toContain('План будет на демо-весах');
    const miss = q(container, '[data-ss="summary-missing"]')!.textContent || '';
    expect(miss).not.toContain('ПМ не заданы');
  });

  it('quick «Сборка»: input-summary компактный (счётчик accounted + missing/warnings) и pick-program-instead виден', () => {
    setDraft({
      step: 'split',
      mode: 'weightlifting',
      level: 'intermediate',
      weeks: 2,
      days: 2,
      workMode: 'quick',
      workModeChosen: true,
    });
    const { container } = render(<StrengthSportConstructor />);
    const root = q(container, '[data-ss="input-summary"]')!;
    expect(root).toBeTruthy();
    expect(q(root, '[data-ss="summary-accounted"]')?.textContent || '').toMatch(/Что учтено: \d+/);
    expect(q(root, '[data-ss="summary-accounted"] ul')).toBeNull();
    expect(q(root, '[data-ss="summary-missing"]')?.textContent || '').toContain('Чего не хватает');
    expect(q(root, '[data-ss="summary-warnings"]')?.textContent || '').toContain('План будет на демо-весах');
    expect(q(container, '[data-ss="pick-program-instead"]')).toBeTruthy();
    expect(q(container, '[data-ss="quick-safety-banner"]')).toBeTruthy();
  });

  it('readiness-card: safety (не проверена → warn; stop → красный флаг), ped info, lab info', async () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ pharma: { currentSubstances: [{ name: 'Тестостерон' }] } }));
    setDraft({
      step: 'split',
      mode: 'weightlifting',
      level: 'intermediate',
      weeks: 2,
      days: 2,
      workMode: 'normal',
      workModeChosen: true,
    });
    const first = render(<StrengthSportConstructor />);
    const card = q(first.container, '[data-ss="readiness-card"]')!;
    const safety = q(card, '[data-ss="readiness-safety"]')!;
    expect(safety.getAttribute('data-status')).toBe('warn');
    expect(safety.textContent || '').toContain('не проводилась');
    const ped = q(card, '[data-ss="readiness-ped"]')!;
    expect(ped.getAttribute('data-status')).toBe('info');
    expect(ped.textContent || '').toContain('mrvMult = 1.00');
    expect(ped.textContent || '').toContain('дозы не назначаются');
    const lab = q(card, '[data-ss="readiness-lab"]')!;
    expect(lab.getAttribute('data-status')).toBe('info');
    expect(lab.textContent || '').toContain('1.00');
    first.unmount();
    cleanup();
    localStorage.setItem(SS_PAIN_LOG_KEY, JSON.stringify(PAIN_STOP_LOG));
    const second = render(<StrengthSportConstructor />);
    const safety2 = q(second.container, '[data-ss="readiness-safety"]')!;
    expect(safety2.getAttribute('data-status')).toBe('warn');
    expect(safety2.textContent || '').toMatch(/Красный флаг\/стоп/);
  });
});

describe('W7B UI: PM-подсказка из журнала (TP-B-05-UI)', () => {
  it(
    'подсказка появляется из журнала и НЕ применяется сама; apply меняет workMax + userWorkMaxKeys; dismiss скрывает',
    async () => {
      localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([LOG_ENTRY]));
      setDraft({
        step: 'split',
        mode: 'weightlifting',
        level: 'intermediate',
        weeks: 2,
        days: 2,
        workMode: 'normal',
        workModeChosen: true,
      });
      const first = render(<StrengthSportConstructor />);
      const card = q(first.container, '[data-ss="pm-hint-from-log"]');
      expect(card).toBeTruthy();
      expect(card!.textContent || '').toMatch(/Рывок|snatch/);
      expect(card!.textContent || '').toContain('80.5');
      const apply = q<HTMLButtonElement>(card!, '[data-ss="pm-hint-apply"]')!;
      const dismiss = q<HTMLButtonElement>(card!, '[data-ss="pm-hint-dismiss"]')!;
      for (const b of [apply, dismiss]) {
        expect(b.getAttribute('type')).toBe('button');
        expect(parseFloat(b.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
        expect(b.getAttribute('aria-label')).toBeTruthy();
      }
      // Без клика значения не изменились.
      await waitFor(() => expect(wizardStateNow().workMax?.snatch).toBe(70));
      expect(wizardStateNow().userWorkMaxKeys || []).not.toContain('snatch');
      fireEvent.click(dismiss);
      await waitFor(() => expect(q(first.container, '[data-ss="pm-hint-from-log"]')).toBeNull());
      first.unmount();
      cleanup();

      const second = render(<StrengthSportConstructor />);
      const card2 = q(second.container, '[data-ss="pm-hint-from-log"]')!;
      expect(card2).toBeTruthy();
      fireEvent.click(q(card2, '[data-ss="pm-hint-apply"]')!);
      await waitFor(() => {
        const st = wizardStateNow();
        expect(st.workMax?.snatch).toBe(80.5);
        expect(st.userWorkMaxKeys || []).toContain('snatch');
      });
      expect(q(second.container, '[data-ss="msg"]')?.textContent || '').toContain('ПМ обновлены по журналу');
    },
    TEST_TIMEOUT,
  );
});

describe('W7B UI: мост в каталог (TP-B-10)', () => {
  it(
    'pick-program-instead → каталог; catalog-back → мастер (split) с сохранёнными полями; catalog-adapt их не теряет',
    async () => {
      setDraft({
        step: 'split',
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 10,
        days: 4,
        workMode: 'normal',
        workModeChosen: true,
        excludedExercises: ['back_squat'],
        favoriteExercises: ['hang_snatch'],
        sessionDurationCapMin: 60,
      });
      const { container } = render(<StrengthSportConstructor />);
      const pick = q<HTMLButtonElement>(container, '[data-ss="pick-program-instead"]')!;
      expect(pick).toBeTruthy();
      expect(pick.getAttribute('type')).toBe('button');
      expect(pick.getAttribute('aria-label')).toBeTruthy();
      expect(parseFloat(pick.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
      const d0 = draftNow();
      fireEvent.click(pick);
      expect(q(container, '[data-ss="catalog"]')).toBeTruthy();
      expect(q(container, '[data-ss="steps"]')).toBeNull();
      fireEvent.click(q(container, '[data-ss="catalog-back"]')!);
      expect(q(container, '[data-ss="catalog"]')).toBeNull();
      expect(q(container, '[data-ss="steps"]')).toBeTruthy();
      expect(stepPill(container, 'split')?.getAttribute('aria-current')).toBe('step');
      const d1 = draftNow();
      expect(d1.weeks).toBe(d0.weeks);
      expect(d1.days).toBe(d0.days);
      expect(d1.excludedExercises).toEqual(['back_squat']);
      expect(d1.favoriteExercises).toEqual(['hang_snatch']);
      expect(d1.sessionDurationCapMin).toBe(60);

      fireEvent.click(q(container, '[data-ss="pick-program-instead"]')!);
      const card = findAdaptableSsCard(container);
      expect(card).toBeTruthy();
      fireEvent.click(card!.querySelector('[data-ss="catalog-adapt"]')!);
      await waitFor(() => expect(q(container, '[data-ss="cycle-current"]')).toBeTruthy());
      const d2 = draftNow();
      expect(d2.excludedExercises).toEqual(['back_squat']);
      expect(d2.favoriteExercises).toEqual(['hang_snatch']);
      expect(d2.sessionDurationCapMin).toBe(60);
    },
    TEST_TIMEOUT,
  );
});

describe('W7B UI: kit-контракт и persist', () => {
  it('маркеры/кнопки/поля: type=button, aria-label, ≥44px, без select/checkbox/hostile-API', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/ui/screens/strength-sport/StrengthSportConstructor.tsx'),
      'utf8',
    );
    // Карточка «Оборудование и здоровье» вынесена в StrengthSportEquipmentHealthCard.tsx.
    const equipSrc = readFileSync(
      resolve(process.cwd(), 'src/ui/screens/strength-sport/StrengthSportEquipmentHealthCard.tsx'),
      'utf8',
    );
    for (const marker of [
      'input-summary',
      'summary-accounted',
      'summary-missing',
      'summary-warnings',
      'pick-program-instead',
      'excluded-exercises',
      'favorite-exercises',
      'session-duration-cap',
      'pm-hint-from-log',
      'pm-hint-apply',
      'pm-hint-dismiss',
      'params-validation',
    ]) {
      expect(src, marker).toContain(`data-ss="${marker}"`);
    }
    for (const marker of ['allow-exotic', 'avoid-axial', 'tire-fixed-mass', 'bw-capability', 'bw-pullups', 'bw-dips']) {
      expect(equipSrc, marker).toContain(`data-ss="${marker}"`);
    }
    const combined = [src, equipSrc].join('\n');
    expect(combined).not.toMatch(/window\s*\.\s*(confirm|alert|prompt)\s*\(/);
    expect(combined).not.toMatch(/<select[\s>]/);
    expect(combined).not.toMatch(/type="checkbox"/);
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify([LOG_ENTRY]));
    setDraft({
      step: 'split',
      mode: 'weightlifting',
      level: 'intermediate',
      weeks: 2,
      days: 2,
      workMode: 'normal',
      workModeChosen: true,
    });
    const { container } = render(<StrengthSportConstructor />);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    for (const sel of [
      '[data-ss="pick-program-instead"]',
      '[data-ss="pm-hint-apply"]',
      '[data-ss="pm-hint-dismiss"]',
    ]) {
      const b = q<HTMLButtonElement>(container, sel)!;
      expect(b, sel).toBeTruthy();
      expect(b.getAttribute('type')).toBe('button');
      expect(parseFloat(b.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
      expect(b.getAttribute('aria-label')).toBeTruthy();
    }
  });

  it('draft persist: excluded/favorite/лимит переживают reload', async () => {
    setDraft({
      step: 'athlete',
      mode: 'weightlifting',
      level: 'intermediate',
      weeks: 4,
      days: 3,
      workMode: 'normal',
      workModeChosen: true,
    });
    const first = render(<StrengthSportConstructor />);
    fireEvent.change(q(first.container, '[data-ss="excluded-exercises"]')!, {
      target: { value: 'Back_Squat, deadlift' },
    });
    fireEvent.change(q(first.container, '[data-ss="favorite-exercises"]')!, {
      target: { value: 'hang_snatch' },
    });
    fireEvent.click(q(first.container, '[data-ss="session-cap-90"]')!);
    await waitFor(() => expect(draftNow().sessionDurationCapMin).toBe(90));
    first.unmount();
    cleanup();
    const second = render(<StrengthSportConstructor />);
    expect(q<HTMLInputElement>(second.container, '[data-ss="excluded-exercises"]')!.value).toBe('back_squat, deadlift');
    expect(q<HTMLInputElement>(second.container, '[data-ss="favorite-exercises"]')!.value).toBe('hang_snatch');
    expect(q<HTMLInputElement>(second.container, '[data-ss="session-duration-cap"]')!.value).toBe('90');
  });
});
