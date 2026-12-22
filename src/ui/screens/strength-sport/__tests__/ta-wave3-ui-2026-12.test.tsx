/**
 * ta-wave3-ui-2026-12.test.tsx — P2 wave UI-интеграция конструктора/PlanView ТА/стронга:
 *  - P2-6: библиотека сохранённых планов на шаге экспорта (загрузка → localStorage + тост);
 *  - P2: карточки календаря, напоминаний и техники в PlanView (раскрытие/контент);
 *  - P2-12/P2-11: честные пометки (симулятор стронга, PED-адаптация, поток сезона);
 *  - P2-3: параметрическая сборка через buildStrengthPlanAsync (jsdom fallback → sync, план сохраняется);
 *  - печать стронг-плана: data-print="sim-note" + текст SM_SIMULATOR_NOTE.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import {
  saveStrengthSportPlan,
  loadStrengthSportPlan,
} from '../../../../engines/strength-sport/strength-sport-storage';
import { buildStrengthPrintHtml } from '../../../../engines/strength-sport/strength-sport-export';
import { SM_SIMULATOR_NOTE } from '../../../../engines/strength-sport/strength-sport-contest-simulator.engine';
import { getExerciseInstructions } from '../../../../engines/strength-sport/strength-sport-exercise-instructions.engine';
import { localIsoDateOffset } from '../../../../core/local-date';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

type PlanViewProps = React.ComponentProps<typeof StrengthSportPlanView>;

const PLAN_KEY = 'he_strength_sport_plan_v1';
const TEST_TIMEOUT = 30000;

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

function makePlan(
  mode: 'weightlifting' | 'strongman' | 'hybrid' = 'weightlifting',
  patch: Record<string, any> = {},
): any {
  const plan = buildStrengthSportPlan({
    mode,
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    daysPerWeek: 3,
    bodyweight: 80,
    sex: 'male',
    workMax: {
      backSquat: 140,
      deadlift: 180,
      snatch: 80,
      cleanJerk: 100,
      frontSquat: 120,
      overheadPress: 70,
      yokeWalk: 220,
      farmersWalk: 150,
      atlasStone: 110,
    },
  } as any) as any;
  return { ...plan, ...patch };
}

function toastText(container: HTMLElement): string {
  return container.querySelector('[data-ss="msg"]')?.textContent || '';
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
    { timeout: 5000 },
  );
  fireEvent.click(stepBtn(container, id)!);
}

async function openExport(container: HTMLElement) {
  await openStep(container, 'export');
  await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });
}

function renderView(plan: StrengthSportPlan, overrides: Partial<PlanViewProps> = {}) {
  const props: PlanViewProps = {
    plan,
    mode: plan.mode,
    modeColor: '#00e68a',
    days: 3,
    bodyweight: 80,
    sex: 'male',
    outside: null,
    outsideMetrics: null,
    expandedWeek: 0,
    onToggleWeek: vi.fn(),
    onUpdateEx: vi.fn(),
    onUpdateSet: vi.fn(),
    onMoveEx: vi.fn(),
    onReplaceExercise: vi.fn(),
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
    ...overrides,
  };
  return { ...render(<StrengthSportPlanView {...props} />), props };
}

describe('Constructor P2-6: библиотека планов на шаге экспорта', () => {
  it(
    'карточка доступна, «Загрузить» пишет выбранный план в localStorage и показывает тост',
    async () => {
      const planA = makePlan('weightlifting', { id: 'lib-plan-a' });
      const baseB = makePlan('weightlifting');
      const planB = {
        ...baseB,
        id: 'lib-plan-b',
        inputSnapshot: { ...(baseB.inputSnapshot as any), marker: 'B' },
      };
      expect(saveStrengthSportPlan(planA)).toBe(true);
      expect(saveStrengthSportPlan(planB)).toBe(true);

      const { container } = render(<StrengthSportConstructor />);
      await openExport(container);

      const lib = container.querySelector('[data-ss="plans-library"]') as HTMLElement | null;
      expect(lib).toBeTruthy();
      expect(lib!.textContent || '').toContain('Сохранённые планы');

      const head = within(lib!).getByRole('button', { name: /Сохранённые планы/ });
      if (head.getAttribute('aria-expanded') !== 'true') fireEvent.click(head);
      expect(head.getAttribute('aria-expanded')).toBe('true');

      const itemA = lib!.querySelector('[data-ss="library-item"][data-plan-id="lib-plan-a"]') as HTMLElement | null;
      expect(itemA).toBeTruthy();
      fireEvent.click(within(itemA!).getByRole('button', { name: 'Загрузить' }));

      await waitFor(() => {
        const raw = localStorage.getItem(PLAN_KEY);
        expect(raw).toBeTruthy();
        expect(JSON.parse(raw!).id).toBe('lib-plan-a');
      });
      expect(loadStrengthSportPlan()?.id).toBe('lib-plan-a');
      await waitFor(() => expect(toastText(container)).toContain('загружен из библиотеки'));
    },
    TEST_TIMEOUT,
  );
});

describe('PlanView P2: календарь, напоминания, техника', () => {
  it('монтирует карточки и раскрывает календарь/напоминания/технику', () => {
    const base = makePlan('weightlifting');
    const plan: StrengthSportPlan = {
      ...base,
      inputSnapshot: {
        ...(base.inputSnapshot as any),
        startDate: localIsoDateOffset(1),
        competitionDate: localIsoDateOffset(12),
      },
    };
    const { container } = renderView(plan);
    expect(container.querySelector('[data-ss="calendar-card"]')).not.toBeNull();
    expect(container.querySelector('[data-ss="reminders-card"]')).not.toBeNull();
    expect(container.querySelector('[data-ss="technique-card"]')).not.toBeNull();

    // Календарь: раскрывается, показывает сессии с датами.
    const calCard = container.querySelector('[data-ss="calendar-card"]') as HTMLElement;
    const calHead = within(calCard).getByRole('button', { name: /Календарь/ });
    expect(calHead.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(calHead);
    expect(calHead.getAttribute('aria-expanded')).toBe('true');
    const totalSessions = plan.weeksData.reduce((a, w) => a + w.sessions.length, 0);
    expect(totalSessions).toBeGreaterThan(0);
    expect(container.querySelectorAll('[data-calendar-session]').length).toBe(totalSessions);
    expect(container.querySelector('[data-calendar-session]')?.textContent || '').toMatch(/\d{4}-\d{2}-\d{2}/);

    // Напоминания: раскрываются, есть ближайшие даты и кнопка включения.
    const remCard = container.querySelector('[data-ss="reminders-card"]') as HTMLElement;
    const remHead = within(remCard).getByRole('button', { name: /Напоминания/ });
    expect(remHead.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(remHead);
    expect(remHead.getAttribute('aria-expanded')).toBe('true');
    const enable = within(remCard).getByRole('button', { name: 'Включить напоминания' }) as HTMLButtonElement;
    expect(enable.disabled).toBe(false);
    expect(remCard.querySelectorAll('[data-reminder-id]').length).toBeGreaterThan(0);
    expect(remCard.textContent || '').toContain('Тренировка');

    // Техника: раскрывается, показывает шаги и cue.
    const techCard = container.querySelector('[data-ss="technique-card"]') as HTMLElement;
    const techHead = within(techCard).getByRole('button', { name: /Техника/ });
    expect(techHead.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(techHead);
    expect(techHead.getAttribute('aria-expanded')).toBe('true');
    expect(techCard.querySelector('[data-ss="technique-steps"]')).not.toBeNull();
    expect(techCard.querySelector('[data-ss="technique-cues"]')).not.toBeNull();
    const firstEx = plan.weeksData[0].sessions[0].exercises[0];
    const instr = getExerciseInstructions(firstEx.id);
    expect(instr).toBeTruthy();
    if (instr) expect(techCard.textContent || '').toContain(instr.steps[0]);
  });
});

describe('Constructor P2: честные пометки', () => {
  it(
    'quality: ped-honesty-note с MRV/дозами; export: season-hint-flow',
    async () => {
      localStorage.setItem(PLAN_KEY, JSON.stringify(makePlan('weightlifting')));
      const { container } = render(<StrengthSportConstructor />);

      await openStep(container, 'quality');
      await screen.findByText('Слабые точки', { selector: 'div' }, { timeout: 5000 });
      const ped = container.querySelector('[data-ss="ped-honesty-note"]');
      expect(ped).toBeTruthy();
      const pedText = ped!.textContent || '';
      expect(pedText).toContain('ПЭД-контекст не меняет объём');
      expect(pedText).toContain('mrvMult = 1.00');
      expect(pedText).toContain('Дозы не назначаются и не запрашиваются');

      await openStep(container, 'export');
      await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });
      const hint = container.querySelector('[data-ss="season-hint-flow"]');
      expect(hint).toBeTruthy();
      const hintText = hint!.textContent || '';
      expect(hintText).toContain('Сезон — один поток');
      expect(hintText).toContain('Год из циклов');
      expect(hintText).toContain('Сезон из 2–3 стартов');
      expect(hintText).toContain('Сезон 2 пика');
    },
    TEST_TIMEOUT,
  );
});

describe('Constructor P2-3/P2-12: source-guard', () => {
  const src = readFileSync(
    resolve(process.cwd(), 'src/ui/screens/strength-sport/StrengthSportConstructor.tsx'),
    'utf8',
  );
  // Шаг «Качество» с блоком симулятора вынесен в StrengthSportQualityStep.tsx.
  const qualitySrc = readFileSync(
    resolve(process.cwd(), 'src/ui/screens/strength-sport/StrengthSportQualityStep.tsx'),
    'utf8',
  );

  it('SM_SIMULATOR_NOTE импортирован и использован в sim-heuristic', () => {
    expect(qualitySrc).toContain("from '../../../engines/strength-sport/strength-sport-contest-simulator.engine'");
    expect(qualitySrc).toMatch(/data-ss="sim-heuristic"[\s\S]{0,200}\{SM_SIMULATOR_NOTE\}/);
  });

  it('параметрическая сборка build идёт через await buildStrengthPlanAsync до finalize/setPlan', () => {
    expect(src).toContain("from '../../../engines/strength-sport/strength-sport-build-async'");
    const start = src.indexOf('const build = async () => {');
    const end = src.indexOf('const handleApplySpecBlock =');
    expect(start).toBeGreaterThan(-1);
    const body = src.slice(start, end > start ? end : undefined);
    expect(body).toContain('await buildStrengthPlanAsync(input)');
    expect(body).not.toContain('p = buildStrengthSportPlan(input);');
    const asyncAt = body.indexOf('await buildStrengthPlanAsync(input)');
    const finAt = body.indexOf('finalizeStrengthSportPlan(');
    const setAt = body.indexOf('setPlan(p)');
    expect(asyncAt).toBeGreaterThan(-1);
    expect(finAt).toBeGreaterThan(asyncAt);
    expect(setAt).toBeGreaterThan(finAt);
  });
});

describe('Constructor P2-3: сборка через buildStrengthPlanAsync (jsdom fallback)', () => {
  it(
    '«Собрать план» сохраняет план в he_strength_sport_plan_v1',
    async () => {
      render(<StrengthSportConstructor />);
      fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
      fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
      fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
      fireEvent.click(screen.getByText(/Собрать план/));
      await screen.findByText('Сводка плана', {}, { timeout: 15000 });
      await waitFor(
        () => {
          const raw = localStorage.getItem(PLAN_KEY);
          expect(raw).toBeTruthy();
          const saved = JSON.parse(raw!);
          expect(saved.id).toBeTruthy();
          expect(Array.isArray(saved.weeksData)).toBe(true);
          expect(saved.weeksData.length).toBeGreaterThan(0);
        },
        { timeout: 10000 },
      );
      const stored = JSON.parse(localStorage.getItem(PLAN_KEY)!);
      expect(loadStrengthSportPlan()?.id).toBe(stored.id);
    },
    TEST_TIMEOUT,
  );
});

describe('Печать P2-12: честная строка симулятора стронга', () => {
  it('strongman → data-print="sim-note" с SM_SIMULATOR_NOTE; ТА — без строки', () => {
    const sm = buildStrengthPrintHtml(makePlan('strongman'));
    expect(sm).toContain('data-print="sim-note"');
    expect(sm).toContain('Симулятор стронга:');
    expect(sm).toContain('эвристика/не прогноз');
    expect(sm).toContain('нет данных');
    expect(sm).toContain(SM_SIMULATOR_NOTE);

    const wl = buildStrengthPrintHtml(makePlan('weightlifting'));
    expect(wl).not.toContain('data-print="sim-note"');
  });
});
