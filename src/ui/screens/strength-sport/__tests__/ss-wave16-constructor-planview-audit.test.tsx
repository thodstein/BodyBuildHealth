/**
 * ss-wave16-constructor-planview-audit.test.tsx — волна 16, аудит P2-1/P2-3 (UI):
 *  - Constructor onUpdatePlan: дельта-синк ПМ мастера относительно предыдущего plan.workMax
 *    (не затирает несохранённые ПМ; калибровка синхронизирует изменённые ключи;
 *    кросс-мезо прогрессия не даёт двойного прогресса при следующей сборке);
 *  - PlanView closed-loop: русские подписи блокеров вместо сырых id; сохранённая отметка боли
 *    (SS_PAIN_LOG_KEY) → safety stop/caution/без изменений; сброс pmAppliedNote при внешней правке.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { finalizeStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-finalize.engine';
import {
  saveStrengthSportPlan,
  loadStrengthSportPlan,
} from '../../../../engines/strength-sport/strength-sport-storage';
import { SESSION_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import { SS_PAIN_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-safety-advisory.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';
import { SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft } from '../strength-sport-wizard-nav';

const WIZARD_STATE_KEY = 'he_ss_wizard_state_v1';
const PROG_HASH_KEY = 'he_ss_prog_hash_v1';
const TEST_TIMEOUT = 30000;

const FULL_WM = {
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  snatch: 80,
  cleanJerk: 100,
  overheadPress: 70,
  yokeWalk: 200,
  farmersWalk: 140,
  atlasStone: 100,
};

beforeEach(() => {
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {}
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  try {
    sessionStorage.clear();
  } catch {}
});

function makePlan(mode: 'weightlifting' | 'strongman' | 'hybrid' = 'weightlifting', patch: Record<string, any> = {}) {
  const built = buildStrengthSportPlan({
    mode,
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 3,
    startDate: '2027-01-04',
    bodyweight: 80,
    sex: 'male',
    workMax: { ...FULL_WM },
  } as any) as any;
  const finalized = finalizeStrengthSportPlan(built) as any;
  return { ...finalized, ...patch } as StrengthSportPlan;
}

function stepBtn(container: HTMLElement, id: string): HTMLButtonElement | null {
  return container.querySelector(`[data-ss="steps"] button[data-step="${id}"]`) as HTMLButtonElement | null;
}

async function openStep(container: HTMLElement, id: string) {
  await waitFor(
    () => {
      const b = stepBtn(container, id);
      expect(b).toBeTruthy();
      expect(b!.disabled).toBe(false);
    },
    { timeout: 8000 },
  );
  fireEvent.click(stepBtn(container, id)!);
}

function wizardState(): any {
  try {
    return JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
  } catch {
    return {};
  }
}

type PlanViewProps = React.ComponentProps<typeof StrengthSportPlanView>;

function makeWlPlan(id = 'p-w16', over: Record<string, any> = {}): StrengthSportPlan {
  const built = buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 2,
    bodyweight: 82,
    sex: 'male',
    workMax: {
      snatch: 100,
      cleanJerk: 120,
      backSquat: 150,
      frontSquat: 125,
      deadlift: 190,
      overheadPress: 70,
    },
    ...over,
  } as any) as StrengthSportPlan;
  return { ...built, id };
}

function baseProps(plan: StrengthSportPlan, over: Partial<PlanViewProps> = {}): PlanViewProps {
  return {
    plan,
    mode: plan.mode,
    modeColor: '#00e68a',
    days: 2,
    bodyweight: 82,
    sex: 'male',
    outside: null,
    outsideMetrics: null,
    expandedWeek: 0,
    onToggleWeek: vi.fn(),
    onUpdateEx: vi.fn(),
    onUpdateSet: vi.fn(),
    onMoveEx: vi.fn(),
    onMedleyChange: vi.fn(),
    annual: null,
    onAnnualChange: vi.fn(),
    annualCycleSel: null,
    onAnnualCycleSel: vi.fn(),
    rankedCycles: [],
    msg: '',
    setMsg: vi.fn(),
    seasonGppWeeks: 4,
    setSeasonGppWeeks: vi.fn(),
    seasonTransWeeks: 2,
    setSeasonTransWeeks: vi.fn(),
    onExportProgram: vi.fn(),
    onBuildSeason: vi.fn(),
    onBuildAnnualFromCycles: vi.fn(),
    ...over,
  };
}

function renderView(plan: StrengthSportPlan, over: Partial<PlanViewProps> = {}) {
  return render(<StrengthSportPlanView {...baseProps(plan, over)} />);
}

function textOf(el: Element | null): string {
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function logEntry(over: Record<string, any> = {}) {
  return {
    id: `log-${over.setIndex ?? 0}`,
    planId: 'p-w16',
    date: '2026-12-15',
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
    missedReps: 0,
    made: true,
    ts: 1000,
    ...over,
  };
}

describe('Волна 16 (P2-1): Constructor onUpdatePlan — дельта-синк ПМ мастера', () => {
  it(
    '(a) несохранённые ПМ мастера (130) не затираются, если plan.workMax (120) не изменился при onUpdatePlan',
    async () => {
      const plan = makePlan('weightlifting', { id: 'p21-a' });
      plan.workMax = { ...plan.workMax, snatch: 120 };
      plan.inputSnapshot = {
        ...(plan.inputSnapshot as any),
        workMax: { ...((plan.inputSnapshot as any)?.workMax || {}), snatch: 120 },
        startDate: '2027-01-04',
      };
      expect(saveStrengthSportPlan(plan)).toBe(true);
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'plan', mode: 'weightlifting' }));

      const { container } = render(<StrengthSportConstructor />);
      await waitFor(() => expect(wizardState().workMax?.snatch).toBe(120), { timeout: 8000 });

      // Пользователь ввёл новый ПМ в мастере, но план ещё не пересобран.
      await openStep(container, 'athlete');
      const head = Array.from(container.querySelectorAll('.ss-sec-head')).find((h) =>
        h.textContent?.includes('Рабочие максимумы'),
      );
      if (head && head.getAttribute('aria-expanded') !== 'true') fireEvent.click(head);
      const snatch = container.querySelector('input[aria-label="Рывок, кг"]') as HTMLInputElement;
      expect(snatch).toBeTruthy();
      fireEvent.change(snatch, { target: { value: '130' } });
      await waitFor(() => expect(wizardState().workMax?.snatch).toBe(130), { timeout: 8000 });

      // Обычное действие PlanView (сдвиг дат): workMax плана прежний 120.
      await openStep(container, 'plan');
      await waitFor(() => expect(container.querySelector('[data-ss="shift-plus-day"]')).toBeTruthy(), {
        timeout: 8000,
      });
      fireEvent.click(container.querySelector('[data-ss="shift-plus-day"]') as HTMLElement);
      await waitFor(() => expect(loadStrengthSportPlan()?.inputSnapshot?.startDate).toBe('2027-01-05'), {
        timeout: 8000,
      });
      expect(loadStrengthSportPlan()?.workMax?.snatch).toBe(120);
      // Старое поведение (сравнение с мастером) затёрло бы 130 → 120.
      expect(wizardState().workMax?.snatch).toBe(130);
    },
    TEST_TIMEOUT,
  );

  it(
    '(b) калибровка ПМ (plan.workMax 120 → изменённый) синхронизирует ключ и userWorkMaxKeys мастера',
    async () => {
      const plan = makePlan('weightlifting', { id: 'p21-b' });
      plan.workMax = { ...plan.workMax, snatch: 120 };
      plan.inputSnapshot = {
        ...(plan.inputSnapshot as any),
        workMax: { ...((plan.inputSnapshot as any)?.workMax || {}), snatch: 120 },
        userWorkMaxKeys: ['backSquat'],
      };
      expect(saveStrengthSportPlan(plan)).toBe(true);
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'plan', mode: 'weightlifting' }));
      localStorage.setItem(
        SESSION_LOG_KEY,
        JSON.stringify([
          logEntry({
            id: 'log-p21-b',
            planId: plan.id,
            exerciseId: 'snatch',
            actualWeightKg: 125,
            actualReps: 3,
          }),
        ]),
      );

      const { container } = render(<StrengthSportConstructor />);
      await waitFor(
        () => {
          const st = wizardState();
          expect(st.workMax?.snatch).toBe(120);
          expect(st.userWorkMaxKeys).toEqual(['backSquat']);
        },
        { timeout: 8000 },
      );

      const applyBtn = await waitFor(
        () => {
          const b = container.querySelector('[data-ss="pm-calibration-apply"]') as HTMLButtonElement | null;
          expect(b).toBeTruthy();
          expect(b!.disabled).toBe(false);
          return b!;
        },
        { timeout: 8000 },
      );
      fireEvent.click(applyBtn);

      await waitFor(
        () => {
          const saved = loadStrengthSportPlan();
          expect(saved?.workMax?.snatch).not.toBe(120);
          const st = wizardState();
          expect(st.workMax?.snatch).toBe(saved?.workMax?.snatch);
          expect(st.userWorkMaxKeys).toEqual(expect.arrayContaining(['backSquat', 'snatch']));
        },
        { timeout: 8000 },
      );
    },
    TEST_TIMEOUT,
  );

  it(
    '(d) калибровка объединяет provenance мастера и снапшота: несохранённые user-ключи (snatch/deadlift) не теряются',
    async () => {
      const plan = makePlan('weightlifting', { id: 'p21-d' });
      // Снапшот плана ещё не знает user-ключей — мастер вводит snatch/deadlift сам.
      plan.inputSnapshot = { ...(plan.inputSnapshot as any), userWorkMaxKeys: [] };
      expect(saveStrengthSportPlan(plan)).toBe(true);
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'plan', mode: 'weightlifting' }));
      localStorage.setItem(
        SESSION_LOG_KEY,
        JSON.stringify([
          logEntry({
            id: 'log-p21-d',
            planId: plan.id,
            exerciseId: 'backSquat',
            exerciseName: 'Присед',
            targetWeightKg: 140,
            targetReps: 3,
            actualWeightKg: 170,
            actualReps: 3,
          }),
        ]),
      );

      const { container } = render(<StrengthSportConstructor />);
      await waitFor(
        () => {
          const st = wizardState();
          expect(st.workMax?.snatch).toBe(80);
          expect(st.userWorkMaxKeys).toEqual([]);
        },
        { timeout: 8000 },
      );

      // Пользователь ввёл snatch и deadlift в мастере, план ещё не пересобран.
      await openStep(container, 'athlete');
      const head = Array.from(container.querySelectorAll('.ss-sec-head')).find((h) =>
        h.textContent?.includes('Рабочие максимумы'),
      );
      if (head && head.getAttribute('aria-expanded') !== 'true') fireEvent.click(head);
      const snatch = container.querySelector('input[aria-label="Рывок, кг"]') as HTMLInputElement;
      const deadlift = container.querySelector('input[aria-label="Тяга, кг"]') as HTMLInputElement;
      expect(snatch).toBeTruthy();
      expect(deadlift).toBeTruthy();
      fireEvent.change(snatch, { target: { value: '85' } });
      fireEvent.change(deadlift, { target: { value: '185' } });
      await waitFor(
        () => {
          const st = wizardState();
          expect(st.workMax?.snatch).toBe(85);
          expect(st.workMax?.deadlift).toBe(185);
          expect(st.userWorkMaxKeys).toEqual(expect.arrayContaining(['snatch', 'deadlift']));
        },
        { timeout: 8000 },
      );

      // Калибровка меняет backSquat → снапшот получает userWorkMaxKeys ['backSquat'].
      await openStep(container, 'plan');
      const applyBtn = await waitFor(
        () => {
          const b = container.querySelector('[data-ss="pm-calibration-apply"]') as HTMLButtonElement | null;
          expect(b).toBeTruthy();
          expect(b!.disabled).toBe(false);
          return b!;
        },
        { timeout: 8000 },
      );
      fireEvent.click(applyBtn);

      await waitFor(
        () => {
          const saved = loadStrengthSportPlan();
          expect(saved?.workMax?.backSquat).not.toBe(140);
          expect(saved?.inputSnapshot?.userWorkMaxKeys).toContain('backSquat');
          const st = wizardState();
          // Старое поведение заменило бы список на ['backSquat'] и потеряло snatch/deadlift.
          expect(st.userWorkMaxKeys).toEqual(expect.arrayContaining(['snatch', 'deadlift', 'backSquat']));
          expect(st.workMax?.snatch).toBe(85);
          expect(st.workMax?.deadlift).toBe(185);
        },
        { timeout: 8000 },
      );
    },
    TEST_TIMEOUT,
  );

  it(
    '(c) после кросс-мезо прогрессии правка в PlanView не меняет мастер workMax/progHash → нет двойной прогрессии',
    async () => {
      const prev = makePlan('weightlifting', { id: 'p21-c-prev' });
      // Чистый предыдущий мезо: без build/finalize warnings, гейт прогрессии пропускает.
      delete (prev as any).buildWarnings;
      prev.validation = { ok: true, warnings: [], errors: [] };
      prev.rationale = prev.rationale.filter((r) => !r.includes('перебор') && !r.includes('> MRV'));
      prev.inputSnapshot = {
        ...(prev.inputSnapshot as any),
        workMax: { ...((prev.inputSnapshot as any)?.workMax || {}), snatch: 80 },
        startDate: '2027-01-04',
      };
      prev.workMax = { ...prev.workMax, snatch: 80 };
      expect(saveStrengthSportPlan(prev)).toBe(true);
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'split', mode: 'weightlifting' }));
      // Хэш не совпадает → первая сборка применяет прогрессию мезоцикла один раз.
      localStorage.setItem(PROG_HASH_KEY, 'stale-hash');

      const { container } = render(<StrengthSportConstructor />);
      await waitFor(() => expect(container.querySelector('[data-ss="build"]')).toBeTruthy(), { timeout: 8000 });
      await waitFor(() => expect(wizardState().workMax?.snatch).toBe(80), { timeout: 8000 });
      fireEvent.click(container.querySelector('[data-ss="build"]') as HTMLElement);

      await waitFor(
        () => {
          const p = loadStrengthSportPlan();
          expect(p?.id).toBeTruthy();
          expect(p!.id).not.toBe('p21-c-prev');
        },
        { timeout: 20000 },
      );
      const p1 = loadStrengthSportPlan()!;
      expect(p1.workMax?.snatch).toBeGreaterThan(80);
      // Мастер в этой же сессии остался на 80 (прогрессия применена к плану, не к мастеру).
      expect(wizardState().workMax?.snatch).toBe(80);
      const hashBeforeShift = localStorage.getItem(PROG_HASH_KEY);

      await openStep(container, 'plan');
      await waitFor(() => expect(container.querySelector('[data-ss="shift-plus-day"]')).toBeTruthy(), {
        timeout: 8000,
      });
      fireEvent.click(container.querySelector('[data-ss="shift-plus-day"]') as HTMLElement);
      await waitFor(() => expect(loadStrengthSportPlan()?.inputSnapshot?.startDate).toBe('2027-01-05'), {
        timeout: 8000,
      });
      // Старое поведение переписало бы мастер прогрессированным ПМ плана (p1) → новый progHash.
      expect(wizardState().workMax?.snatch).toBe(80);
      expect(localStorage.getItem(PROG_HASH_KEY)).toBe(hashBeforeShift);
      expect(loadStrengthSportPlan()?.workMax?.snatch).toBe(p1.workMax.snatch);

      // Повторная сборка с теми же параметрами: progHash согласован → прогрессии нет,
      // двойного бампа (p1 + ещё 2%) не происходит.
      await openStep(container, 'split');
      await waitFor(() => {
        const b = container.querySelector('[data-ss="build"]') as HTMLButtonElement | null;
        expect(b).toBeTruthy();
        expect(b!.disabled).toBe(false);
      });
      fireEvent.click(container.querySelector('[data-ss="build"]') as HTMLElement);
      await waitFor(
        () => {
          const p = loadStrengthSportPlan();
          expect(p?.id).toBeTruthy();
          expect(p!.id).not.toBe(p1.id);
        },
        { timeout: 20000 },
      );
      const p2 = loadStrengthSportPlan()!;
      expect(p2.workMax.snatch).toBeLessThanOrEqual(p1.workMax.snatch!);
      expect(p2.workMax.snatch).toBe(80);
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 16 (P2-3): PlanView closed-loop и отметка боли', () => {
  it('плохой make: в scale русская подпись блокера, без сырого id backoff_snatch', () => {
    const plan = makeWlPlan('p-w16-loop');
    const logs = Array.from({ length: 6 }, (_, i) =>
      logEntry({
        id: `log-loop-${i}`,
        planId: plan.id,
        setIndex: i,
        made: false,
        actualReps: 1,
        missedReps: 2,
        actualWeightKg: 70,
      }),
    );
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));
    const { container } = renderView(plan);
    const block = container.querySelector('[data-ss="closed-loop"]') as HTMLElement;
    expect(block).toBeTruthy();
    const item = block.querySelector('[data-closed-loop-item="backoff_snatch"]') as HTMLElement | null;
    expect(item).toBeTruthy();
    expect(item!.getAttribute('data-kind')).toBe('warn');
    const scale = textOf(block.querySelector('[data-ss="closed-loop-scale"]'));
    expect(scale).toContain('Повышение нагрузки отложить');
    expect(scale).toContain('низкий make: Рывок');
    expect(scale).not.toContain('backoff_snatch');
  });

  it('чек-ин ниже порога: в scale подпись «чек-ин: низкая готовность», без сырого id', () => {
    const plan = makeWlPlan('p-w16-checkin');
    const withCheckin: StrengthSportPlan = {
      ...plan,
      inputSnapshot: { ...(plan.inputSnapshot as any), checkinScore: 1 },
    };
    const { container } = renderView(withCheckin);
    const block = container.querySelector('[data-ss="closed-loop"]') as HTMLElement;
    const item = block.querySelector('[data-closed-loop-item="checkin_deload"]') as HTMLElement | null;
    expect(item).toBeTruthy();
    const scale = textOf(block.querySelector('[data-ss="closed-loop-scale"]'));
    expect(scale).toContain('Повышение нагрузки отложить');
    expect(scale).toContain('чек-ин: низкая готовность');
    expect(scale).not.toContain('checkin_deload');
  });

  it('сохранённая красная боль (во время >5) → safety stop, не зелёный, текст «Стоп»/«безопасност»', () => {
    const plan = makeWlPlan('p-w16-pain-red');
    localStorage.setItem(
      SS_PAIN_LOG_KEY,
      JSON.stringify({
        location: 'patellar',
        during010: 7,
        nextMorning010: 2,
        nightPain: false,
        sharp: false,
        weeksRising: false,
        flags: { acutePain: false, swelling: false, numbness: false, jointClickPain: false },
        morningStiffness: null,
        plyoTolerated: null,
      }),
    );
    const { container } = renderView(plan);
    const block = container.querySelector('[data-ss="closed-loop"]') as HTMLElement;
    const item = block.querySelector('[data-closed-loop-item="safety_stop"]') as HTMLElement | null;
    expect(item).toBeTruthy();
    expect(item!.getAttribute('data-kind')).toBe('stop');
    const itemText = textOf(item);
    expect(itemText).toContain('Стоп по безопасности/боли');
    expect(itemText).toContain('7/10');
    const scale = textOf(block.querySelector('[data-ss="closed-loop-scale"]'));
    expect(scale).toContain('Повышение нагрузки отложить: безопасность: стоп');
    expect(scale).not.toContain('safety_stop');
    expect(textOf(block)).not.toContain('Можно повышать');
  });

  it('сохранённые hard red flags (формат {input, flags}) → safety stop', () => {
    const plan = makeWlPlan('p-w16-flags');
    localStorage.setItem(
      SS_PAIN_LOG_KEY,
      JSON.stringify({ input: { location: 'shoulder', during010: 2 }, flags: { acutePain: true } }),
    );
    const { container } = renderView(plan);
    const block = container.querySelector('[data-ss="closed-loop"]') as HTMLElement;
    const item = block.querySelector('[data-closed-loop-item="safety_stop"]') as HTMLElement | null;
    expect(item).toBeTruthy();
    expect(textOf(item)).toContain('Стоп по безопасности/боли');
    expect(textOf(item)).toContain('острая боль');
    expect(textOf(block.querySelector('[data-ss="closed-loop-scale"]'))).not.toContain('Можно повышать');
  });

  it('сохранённая жёлтая боль (растёт по неделям) → safety caution, повышение отложено', () => {
    const plan = makeWlPlan('p-w16-pain-yellow');
    localStorage.setItem(
      SS_PAIN_LOG_KEY,
      JSON.stringify({
        location: 'achilles',
        during010: 2,
        nextMorning010: 2,
        nightPain: false,
        sharp: false,
        weeksRising: true,
        flags: { acutePain: false, swelling: false, numbness: false, jointClickPain: false },
      }),
    );
    const { container } = renderView(plan);
    const block = container.querySelector('[data-ss="closed-loop"]') as HTMLElement;
    const item = block.querySelector('[data-closed-loop-item="safety_caution"]') as HTMLElement | null;
    expect(item).toBeTruthy();
    expect(item!.getAttribute('data-kind')).toBe('warn');
    expect(textOf(item)).toContain('Осторожно по безопасности/боли');
    expect(textOf(item)).toContain('жёлтый');
    const scale = textOf(block.querySelector('[data-ss="closed-loop-scale"]'));
    expect(scale).toContain('Повышение нагрузки отложить: безопасность: осторожно');
    expect(scale).not.toContain('Можно повышать');
  });

  it('без сохранённой отметки (и без журнала) — как раньше: safety нет, closed-loop-no-data', () => {
    const plan = makeWlPlan('p-w16-no-pain');
    const { container } = renderView(plan);
    const block = container.querySelector('[data-ss="closed-loop"]') as HTMLElement;
    expect(block.querySelector('[data-closed-loop-item="safety_stop"]')).toBeNull();
    expect(block.querySelector('[data-closed-loop-item="safety_caution"]')).toBeNull();
    expect(block.querySelector('[data-ss="closed-loop-scale"]')).toBeNull();
    expect(block.querySelector('[data-ss="closed-loop-no-data"]')).toBeTruthy();
  });

  it('зелёная сохранённая отметка (боль ≤5, утро <5, без флагов) → safety не блокирует', () => {
    const plan = makeWlPlan('p-w16-pain-green');
    localStorage.setItem(
      SS_PAIN_LOG_KEY,
      JSON.stringify({
        location: 'patellar',
        during010: 2,
        nextMorning010: 1,
        nightPain: false,
        sharp: false,
        weeksRising: false,
        flags: { acutePain: false, swelling: false, numbness: false, jointClickPain: false },
      }),
    );
    const { container } = renderView(plan);
    const block = container.querySelector('[data-ss="closed-loop"]') as HTMLElement;
    expect(block.querySelector('[data-closed-loop-item="safety_stop"]')).toBeNull();
    expect(block.querySelector('[data-closed-loop-item="safety_caution"]')).toBeNull();
  });

  it('зелёная боль без замера утра (during010:3, nextMorning010:null) → safety caution, не «Можно повышать»', () => {
    const plan = makeWlPlan('p-w16-pain-no-morning');
    localStorage.setItem(
      SS_PAIN_LOG_KEY,
      JSON.stringify({
        location: 'patellar',
        during010: 3,
        nextMorning010: null,
        nightPain: false,
        sharp: false,
        weeksRising: false,
        flags: { acutePain: false, swelling: false, numbness: false, jointClickPain: false },
      }),
    );
    const { container } = renderView(plan);
    const block = container.querySelector('[data-ss="closed-loop"]') as HTMLElement;
    expect(block.querySelector('[data-closed-loop-item="safety_stop"]')).toBeNull();
    const item = block.querySelector('[data-closed-loop-item="safety_caution"]') as HTMLElement | null;
    expect(item).toBeTruthy();
    expect(item!.getAttribute('data-kind')).toBe('warn');
    expect(textOf(item)).toContain('Осторожно по безопасности/боли');
    expect(textOf(item)).toContain('утро не замерено');
    const scale = textOf(block.querySelector('[data-ss="closed-loop-scale"]'));
    expect(scale).toContain('безопасность: осторожно');
    expect(scale).not.toContain('Можно повышать');
  });

  it('мягкий красный флаг (jointClickPain) при зелёной боли → safety caution, не зелёный', () => {
    const plan = makeWlPlan('p-w16-pain-soft-flag');
    localStorage.setItem(
      SS_PAIN_LOG_KEY,
      JSON.stringify({
        location: 'shoulder',
        during010: 2,
        nextMorning010: 1,
        nightPain: false,
        sharp: false,
        weeksRising: false,
        flags: { acutePain: false, swelling: false, numbness: false, jointClickPain: true },
      }),
    );
    const { container } = renderView(plan);
    const block = container.querySelector('[data-ss="closed-loop"]') as HTMLElement;
    expect(block.querySelector('[data-closed-loop-item="safety_stop"]')).toBeNull();
    const item = block.querySelector('[data-closed-loop-item="safety_caution"]') as HTMLElement | null;
    expect(item).toBeTruthy();
    expect(item!.getAttribute('data-kind')).toBe('warn');
    expect(textOf(item)).toContain('Осторожно по безопасности/боли');
    expect(textOf(item)).toContain('красный флаг');
    expect(textOf(item)).toContain('щелчки с болью');
    const scale = textOf(block.querySelector('[data-ss="closed-loop-scale"]'));
    expect(scale).toContain('безопасность: осторожно');
    expect(scale).not.toContain('Можно повышать');
  });
});

describe('Волна 16 (P2-3d): сброс pmAppliedNote при внешней правке плана', () => {
  it('после применения калибровки строка видна; внешний новый plan prop (тот же id) её сбрасывает', async () => {
    const plan = makeWlPlan('p-w16-pm-note');
    const logs = [logEntry({ planId: plan.id, setIndex: 0, actualWeightKg: 95, actualReps: 3 })];
    localStorage.setItem(SESSION_LOG_KEY, JSON.stringify(logs));

    const control: { current: StrengthSportPlan; setPlan: (p: StrengthSportPlan) => void } = {
      current: plan,
      setPlan: () => {},
    };
    function Harness() {
      const [p, setP] = React.useState<StrengthSportPlan>(plan);
      control.current = p;
      control.setPlan = (next: StrengthSportPlan) => setP(next);
      return (
        <StrengthSportPlanView
          {...baseProps(p, {
            onUpdatePlan: (next) => {
              setP(next);
              return true;
            },
          })}
        />
      );
    }
    const { container } = render(<Harness />);
    const applyBtn = container.querySelector('[data-ss="pm-calibration-apply"]') as HTMLButtonElement | null;
    expect(applyBtn).toBeTruthy();
    fireEvent.click(applyBtn!);
    await waitFor(() => expect(container.querySelector('[data-ss="pm-calibration-applied"]')).toBeTruthy());

    // Внешняя правка того же плана (другой объект, изменились rationale/недели) — строка устарела.
    act(() => {
      control.setPlan({
        ...control.current,
        rationale: [...control.current.rationale, 'внешняя правка'],
      });
    });
    await waitFor(() => expect(container.querySelector('[data-ss="pm-calibration-applied"]')).toBeNull());
  });
});
