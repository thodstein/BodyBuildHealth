/**
 * ta-wave5-bb-parity-ui-2026-12.test.tsx — Волна 5: UX-паритет с BB-Auto в конструкторе ТА/стронга.
 *  - черновик мастера (step + параметры) переживает reload/remount, мусор не роняет;
 *  - «🔄 Начать заново» с inline-подтверждением (без window.confirm), библиотека/черновик целы;
 *  - подсказки «почему так» (data-ss-hint) у ключевых параметров;
 *  - карточка «Готовность к сборке» на шаге «4 Сплит» + переход «К ПМ»/«К атлету»;
 *  - карточка «Диагностика и инструменты» на шаге «6 Качество» (training-open-tab);
 *  - загрузка плана из библиотеки восстанавливает параметры и открывает «5 План».
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import {
  saveStrengthSportPlan,
  loadStrengthSportPlan,
} from '../../../../engines/strength-sport/strength-sport-storage';
import { saveAnnualSS } from '../../../../engines/strength-sport/strength-sport-annual';
import { SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft, parseSsWizardDraft } from '../strength-sport-wizard-nav';

const PLAN_KEY = 'he_strength_sport_plan_v1';
const LIST_KEY = 'he_strength_sport_plans_v1';
const ANNUAL_KEY = 'he_strength_annual_v1';
const SEASON_KEY = 'he_ss_season_plan_v1';
const WIZARD_STATE_KEY = 'he_ss_wizard_state_v1';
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
    workMax: { ...FULL_WM },
  } as any) as any;
  return { ...plan, ...patch };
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
    { timeout: 6000 },
  );
  fireEvent.click(stepBtn(container, id)!);
}

function headerBadge(container: HTMLElement): string {
  return container.querySelector('[data-ss="root"] > div > span + div')?.textContent || '';
}

function msgText(container: HTMLElement): string {
  return container.querySelector('[data-ss="msg"]')?.textContent || '';
}

// ───────────────────────── 1) Черновик мастера ─────────────────────────

describe('Черновик мастера: step + параметры переживают reload', () => {
  it(
    '(a) черновик без плана применяет mode/goal/weeks/days/weakPoints и шаг split',
    () => {
      localStorage.setItem(
        SS_WIZARD_DRAFT_KEY,
        serializeSsWizardDraft({
          step: 'split',
          mode: 'strongman',
          goal: 'peaking',
          weeks: 8,
          days: 4,
          weakPoints: ['jerk_drive'],
        }),
      );
      const { container } = render(<StrengthSportConstructor />);

      expect(container.textContent).toContain('🪨 Силовой экстрим — PRO');
      expect(stepBtn(container, 'split')?.getAttribute('aria-current')).toBe('step');
      expect(container.querySelector('[data-ss="steps"]')?.textContent || '').toContain('4 Сплит');
      // Восстановленные данные ушли в состояние (и черновик перезаписан ими же).
      const saved = parseSsWizardDraft(localStorage.getItem(SS_WIZARD_DRAFT_KEY));
      expect(saved?.data).toMatchObject({
        mode: 'strongman',
        goal: 'peaking',
        weeks: 8,
        days: 4,
        weakPoints: ['jerk_drive'],
      });
      // Контролы параметров показывают восстановленные значения.
      fireEvent.click(stepBtn(container, 'params')!);
      expect(screen.getByLabelText('Цель блока').textContent || '').toContain('Пик');
      expect((container.querySelector('[data-ss="days-slider"]') as HTMLInputElement).value).toBe('4');
      expect((container.querySelector('[data-ss="weeks-slider"]') as HTMLInputElement).value).toBe('8');
    },
    TEST_TIMEOUT,
  );

  it(
    '(b1) клик по шагу «4 Сплит» в чистом рендере сохраняется в черновике и восстанавливается после remount',
    () => {
      const first = render(<StrengthSportConstructor />);
      fireEvent.click(stepBtn(first.container, 'split')!);
      expect(stepBtn(first.container, 'split')?.getAttribute('aria-current')).toBe('step');
      const raw = localStorage.getItem(SS_WIZARD_DRAFT_KEY);
      expect(parseSsWizardDraft(raw)?.step).toBe('split');
      first.unmount();

      const second = render(<StrengthSportConstructor />);
      expect(stepBtn(second.container, 'split')?.getAttribute('aria-current')).toBe('step');
      expect(second.container.querySelector('[data-ss="steps"]')?.textContent || '').toContain('4 Сплит');
      expect(second.container.querySelector('[data-ss="readiness-card"]')).toBeTruthy();
    },
    TEST_TIMEOUT,
  );

  it(
    '(b2) шаг «6 Качество» при сохранённом плане восстанавливается после remount',
    async () => {
      localStorage.setItem(PLAN_KEY, JSON.stringify(makePlan('weightlifting')));
      const first = render(<StrengthSportConstructor />);
      await openStep(first.container, 'quality');
      expect(stepBtn(first.container, 'quality')?.getAttribute('aria-current')).toBe('step');
      expect(parseSsWizardDraft(localStorage.getItem(SS_WIZARD_DRAFT_KEY))?.step).toBe('quality');
      first.unmount();

      const second = render(<StrengthSportConstructor />);
      await waitFor(
        () => {
          expect(stepBtn(second.container, 'quality')?.getAttribute('aria-current')).toBe('step');
        },
        { timeout: 6000 },
      );
      expect(second.container.textContent || '').toContain('6/7 · 6 Качество');
    },
    TEST_TIMEOUT,
  );

  it(
    '(c) мусор в ключе черновика не роняет конструктор — рендер на params',
    () => {
      for (const raw of ['{bad', JSON.stringify({ v: 99, step: 'quality', mode: 'strongman' })]) {
        localStorage.setItem(SS_WIZARD_DRAFT_KEY, raw);
        const view = render(<StrengthSportConstructor />);
        expect(stepBtn(view.container, 'params')?.getAttribute('aria-current')).toBe('step');
        expect(view.container.textContent || '').toContain('Режим и цель');
        expect(view.container.textContent || '').toContain('1/7 · 1 Параметры');
        view.unmount();
      }
    },
    TEST_TIMEOUT,
  );
});

// ───────────────────────── 2) «Начать заново» ─────────────────────────

describe('«🔄 Начать заново»: inline-подтверждение', () => {
  it(
    'отмена оставляет план; подтверждение сбрасывает план/год/сезон, шаг params, библиотека и черновик целы',
    async () => {
      const plan = makePlan('weightlifting', { id: 'reset-plan-1' });
      expect(saveStrengthSportPlan(plan)).toBe(true);
      expect(
        saveAnnualSS({
          id: 'reset-annual-1',
          totalWeeks: 4,
          blocks: [],
          createdAt: new Date().toISOString(),
        } as any),
      ).toBe(true);
      localStorage.setItem(SEASON_KEY, JSON.stringify({ id: 's1', blocks: [], totalWeeks: 8 }));
      localStorage.setItem('he_ss_prog_hash_v1', 'hash-x');

      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'export');
      await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });

      const resetAll = container.querySelector('[data-ss="reset-all"]') as HTMLButtonElement;
      expect(resetAll).toBeTruthy();
      expect(resetAll.getAttribute('type')).toBe('button');
      expect(parseFloat(resetAll.style.minHeight)).toBeGreaterThanOrEqual(44);

      const draftBefore = localStorage.getItem(SS_WIZARD_DRAFT_KEY);
      expect(draftBefore).toBeTruthy();

      // 1) Открыть подтверждение → «Отмена» → план на месте.
      fireEvent.click(resetAll);
      const confirm = container.querySelector('[data-ss="reset-confirm"]') as HTMLElement;
      expect(confirm).toBeTruthy();
      expect(confirm.textContent || '').toContain('Сбросить текущий план, год и сезон? Параметры мастера сохранятся.');
      const noBtn = container.querySelector('[data-ss="reset-no"]') as HTMLButtonElement;
      const yesBtn = container.querySelector('[data-ss="reset-yes"]') as HTMLButtonElement;
      expect(noBtn).toBeTruthy();
      expect(yesBtn).toBeTruthy();
      for (const b of [noBtn, yesBtn]) {
        expect(b.getAttribute('type')).toBe('button');
        expect(parseFloat(b.style.minHeight)).toBeGreaterThanOrEqual(44);
        expect(b.getAttribute('aria-label')).toBeTruthy();
      }
      fireEvent.click(noBtn);
      expect(container.querySelector('[data-ss="reset-confirm"]')).toBeNull();
      expect(localStorage.getItem(PLAN_KEY)).toBeTruthy();
      expect(loadStrengthSportPlan()?.id).toBe('reset-plan-1');
      expect(container.textContent || '').toContain('Экспорт и шаринг');

      // 2) Снова → «Да, сбросить» → план/год/сезон/хэш очищены.
      fireEvent.click(container.querySelector('[data-ss="reset-all"]') as HTMLElement);
      fireEvent.click(container.querySelector('[data-ss="reset-yes"]') as HTMLElement);

      await waitFor(() => {
        expect(localStorage.getItem(PLAN_KEY)).toBeNull();
        expect(localStorage.getItem(ANNUAL_KEY)).toBeNull();
        expect(localStorage.getItem(SEASON_KEY)).toBeNull();
        expect(localStorage.getItem('he_ss_prog_hash_v1')).toBeNull();
      });
      expect(loadStrengthSportPlan()).toBeNull();
      expect(container.querySelector('[data-ss="reset-confirm"]')).toBeNull();
      expect(stepBtn(container, 'params')?.getAttribute('aria-current')).toBe('step');
      expect(container.textContent || '').toContain('Режим и цель');
      expect(container.textContent || '').toContain('1/7 · 1 Параметры');
      expect(msgText(container)).toContain('План и сезон сброшены — параметры сохранены');

      // Библиотека сохранённых планов и черновик мастера не тронуты.
      const libRaw = localStorage.getItem(LIST_KEY) || '';
      expect(libRaw).toContain('reset-plan-1');
      const draftAfter = localStorage.getItem(SS_WIZARD_DRAFT_KEY);
      expect(draftAfter).toBeTruthy();
      const parsed = parseSsWizardDraft(draftAfter);
      expect(parsed).toBeTruthy();
      expect(parsed!.data.mode).toBe('weightlifting');
      expect(parsed!.step).toBe('params');
    },
    TEST_TIMEOUT,
  );
});

// ───────────────────────── 3) Подсказки «почему так» ─────────────────────────

describe('Подсказки «почему так» у ключевых параметров', () => {
  it(
    'params: ≥8 data-ss-hint, честные формулировки (эвристика/не доказано), попап открывается',
    () => {
      const { container } = render(<StrengthSportConstructor />);
      const hints = Array.from(container.querySelectorAll('[data-ss-hint="1"]'));
      expect(hints.length).toBeGreaterThanOrEqual(8);
      const text = hints.map((h) => h.textContent || '').join(' ');
      expect(text).toMatch(/эвристика/i);
      expect(text).toMatch(/не доказан/i);
      expect(text).toMatch(/DUP/i);

      // попап с подсказкой по-прежнему открывается и закрывается Escape
      const goalBtn = screen.getByLabelText('Цель блока');
      expect(goalBtn.textContent || '').toContain('Сила');
      fireEvent.click(goalBtn);
      expect(screen.getByRole('dialog', { name: 'Цель блока' })).toBeTruthy();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('dialog', { name: 'Цель блока' })).toBeNull();
    },
    TEST_TIMEOUT,
  );

  it(
    'athlete: подсказки веса/тейпера содержат IWF/РКИ; условия не ломают рендер',
    () => {
      localStorage.setItem(
        SS_WIZARD_DRAFT_KEY,
        serializeSsWizardDraft({ step: 'athlete', goal: 'peaking', competitionDate: '2027-06-01' }),
      );
      const { container } = render(<StrengthSportConstructor />);
      expect(container.textContent || '').toContain('Тапер');
      expect(container.textContent || '').toContain('Весогонка');
      const hintsText = Array.from(container.querySelectorAll('[data-ss-hint="1"]'))
        .map((h) => h.textContent || '')
        .join(' ');
      expect(hintsText).toContain('IWF');
      expect(hintsText).toContain('РКИ');
      expect(hintsText).toMatch(/эвристика/i);
    },
    TEST_TIMEOUT,
  );
});

// ───────────────────────── 4) «Готовность к сборке» ─────────────────────────

describe('Карточка «Готовность к сборке» на шаге «4 Сплит»', () => {
  it(
    'пустой workMax → warn про placeholder + кнопка «К ПМ» ведёт на «1 Параметры»; сборка не заблокирована',
    () => {
      localStorage.setItem(
        WIZARD_STATE_KEY,
        JSON.stringify({
          workMax: {
            backSquat: 0,
            frontSquat: 0,
            deadlift: 0,
            snatch: 0,
            cleanJerk: 0,
            overheadPress: 0,
            yokeWalk: 0,
            farmersWalk: 0,
            atlasStone: 0,
          },
        }),
      );
      const { container } = render(<StrengthSportConstructor />);
      fireEvent.click(stepBtn(container, 'split')!);
      const card = container.querySelector('[data-ss="readiness-card"]') as HTMLElement;
      expect(card).toBeTruthy();
      expect(card.textContent || '').toContain('Готовность к сборке');
      expect(card.textContent || '').toContain('placeholder');
      expect(card.textContent || '').toContain('ПМ не заданы');
      expect(card.textContent || '').toContain('🟠');
      const buildBtn = container.querySelector('[data-ss="build"]') as HTMLButtonElement;
      expect(buildBtn).toBeTruthy();
      expect(buildBtn.disabled).toBe(false);

      const goBtn = card.querySelector('[data-ss="readiness-go-params"]') as HTMLButtonElement;
      expect(goBtn).toBeTruthy();
      expect(goBtn.textContent || '').toMatch(/К ПМ|К параметрам/);
      expect(parseFloat(goBtn.style.minHeight)).toBeGreaterThanOrEqual(44);
      fireEvent.click(goBtn);
      expect(stepBtn(container, 'params')?.getAttribute('aria-current')).toBe('step');
      expect(container.textContent || '').toContain('Режим и цель');
    },
    TEST_TIMEOUT,
  );

  it(
    'полный workMax и валидная дата конкурса → ok без warn про placeholder',
    () => {
      localStorage.setItem(WIZARD_STATE_KEY, JSON.stringify({ workMax: { ...FULL_WM } }));
      localStorage.setItem(
        SS_WIZARD_DRAFT_KEY,
        serializeSsWizardDraft({ step: 'split', mode: 'weightlifting', competitionDate: '2099-01-01' }),
      );
      const { container } = render(<StrengthSportConstructor />);
      expect(stepBtn(container, 'split')?.getAttribute('aria-current')).toBe('step');
      const card = container.querySelector('[data-ss="readiness-card"]') as HTMLElement;
      expect(card).toBeTruthy();
      expect(card.textContent || '').not.toContain('placeholder');
      expect(card.textContent || '').toContain('ПМ заданы полностью');
      expect(card.textContent || '').toContain('учтена');
      expect(card.querySelector('[data-ss="readiness-go-params"]')).toBeNull();
      expect(card.querySelector('[data-ss="readiness-go-athlete"]')).toBeNull();
    },
    TEST_TIMEOUT,
  );
});

// ───────────────────────── 5) «Диагностика и инструменты» ─────────────────────────

describe('Карточка «Диагностика и инструменты» на шаге «6 Качество»', () => {
  it(
    'ТА: кнопки шлют training-open-tab (wl_diagnostics_hub / strength_analysis / exercise_lab); стронг-кнопки нет',
    async () => {
      localStorage.setItem(PLAN_KEY, JSON.stringify(makePlan('weightlifting')));
      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'quality');

      const card = container.querySelector('[data-ss="tools-card"]') as HTMLElement;
      expect(card).toBeTruthy();
      expect(card.textContent || '').toContain('Диагностика и инструменты');
      expect(within(card).queryByRole('button', { name: 'Диагностика стронга' })).toBeNull();

      const events: string[] = [];
      const listener = (e: Event) => events.push(String((e as CustomEvent).detail));
      window.addEventListener('training-open-tab', listener);
      try {
        fireEvent.click(within(card).getByRole('button', { name: 'Диагностика ТА' }));
        fireEvent.click(within(card).getByRole('button', { name: 'Анализ силы' }));
        fireEvent.click(within(card).getByRole('button', { name: 'Exercise Lab' }));
      } finally {
        window.removeEventListener('training-open-tab', listener);
      }
      expect(events).toEqual(['wl_diagnostics_hub', 'strength_analysis', 'exercise_lab']);
    },
    TEST_TIMEOUT,
  );

  it(
    'стронг: кнопка стронг-хаба шлёт strongman_diagnostics_hub; ТА-кнопки нет',
    async () => {
      localStorage.setItem(PLAN_KEY, JSON.stringify(makePlan('strongman')));
      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'quality');

      const card = container.querySelector('[data-ss="tools-card"]') as HTMLElement;
      expect(card).toBeTruthy();
      expect(within(card).queryByRole('button', { name: 'Диагностика ТА' })).toBeNull();

      const events: string[] = [];
      const listener = (e: Event) => events.push(String((e as CustomEvent).detail));
      window.addEventListener('training-open-tab', listener);
      try {
        fireEvent.click(within(card).getByRole('button', { name: 'Диагностика стронга' }));
        fireEvent.click(within(card).getByRole('button', { name: 'Анализ силы' }));
      } finally {
        window.removeEventListener('training-open-tab', listener);
      }
      expect(events).toEqual(['strongman_diagnostics_hub', 'strength_analysis']);
    },
    TEST_TIMEOUT,
  );
});

// ───────────────────────── 6) Библиотека: параметры + переход на план ─────────────────────────

describe('Библиотека планов: загрузка восстанавливает параметры и открывает «5 План»', () => {
  it(
    'загрузка стронг-плана из библиотеки → header «Силовой экстрим — PRO», шаг «5 План», параметры из snapshot',
    async () => {
      const smBase = buildStrengthSportPlan({
        mode: 'strongman',
        goal: 'peaking',
        level: 'intermediate',
        weeks: 8,
        daysPerWeek: 4,
        bodyweight: 95,
        sex: 'male',
        workMax: { ...FULL_WM, deadlift: 220, backSquat: 180 } as any,
      } as any) as any;
      const smPlan = { ...smBase, id: 'lib-sm-8w' };
      const wlPlan = makePlan('weightlifting', { id: 'lib-wl-4w' });
      expect(saveStrengthSportPlan(smPlan)).toBe(true);
      expect(saveStrengthSportPlan(wlPlan)).toBe(true);
      expect(loadStrengthSportPlan()?.id).toBe('lib-wl-4w');

      const { container } = render(<StrengthSportConstructor />);
      expect(container.textContent || '').toContain('Тяжёлая атлетика — PRO');
      await openStep(container, 'export');
      await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });

      const lib = container.querySelector('[data-ss="plans-library"]') as HTMLElement;
      expect(lib).toBeTruthy();
      const head = within(lib).getByRole('button', { name: /Сохранённые планы/ });
      if (head.getAttribute('aria-expanded') !== 'true') fireEvent.click(head);
      const item = lib.querySelector('[data-ss="library-item"][data-plan-id="lib-sm-8w"]') as HTMLElement;
      expect(item).toBeTruthy();
      fireEvent.click(within(item).getByRole('button', { name: 'Загрузить' }));

      await waitFor(
        () => {
          expect(container.textContent || '').toContain('🪨 Силовой экстрим — PRO');
          expect(stepBtn(container, 'plan')?.getAttribute('aria-current')).toBe('step');
          expect(JSON.parse(localStorage.getItem(PLAN_KEY) || '{}').id).toBe('lib-sm-8w');
        },
        { timeout: 8000 },
      );
      expect(container.textContent || '').toContain('5/7 · 5 План');
      await screen.findByText('Сводка плана', {}, { timeout: 8000 });

      // Параметры из inputSnapshot применены: цель «Пик», 8 недель, 4 дня.
      await openStep(container, 'params');
      expect(screen.getByLabelText('Цель блока').textContent || '').toContain('Пик');
      expect((container.querySelector('[data-ss="days-slider"]') as HTMLInputElement).value).toBe('4');
      expect((container.querySelector('[data-ss="weeks-slider"]') as HTMLInputElement).value).toBe('8');
    },
    TEST_TIMEOUT,
  );
});

// ─── Ревью-фиксы волны 5: приоритет хаба над черновиком и очистка stale snapshot ───

describe('Волна 5 (fix ревью): черновик vs хаб, stale snapshot библиотеки', () => {
  it(
    'режим из хаба (he_strength_sport_mode) приоритетнее черновика мастера',
    () => {
      localStorage.setItem(
        SS_WIZARD_DRAFT_KEY,
        serializeSsWizardDraft({ step: 'split', mode: 'weightlifting', goal: 'strength', weeks: 6, days: 3 }),
      );
      localStorage.setItem('he_strength_sport_mode', 'strongman');
      const { container } = render(<StrengthSportConstructor />);
      expect(container.textContent || '').toContain('🪨 Силовой экстрим — PRO');
      expect(container.textContent || '').not.toContain('Тяжёлая атлетика — PRO');
      expect(stepBtn(container, 'split')?.getAttribute('aria-current')).toBe('step');
      // Ключ хаба потреблён хуком, черновик не перетёр режим
      expect(localStorage.getItem('he_strength_sport_mode')).toBeNull();
      expect(parseSsWizardDraft(localStorage.getItem(SS_WIZARD_DRAFT_KEY))?.data?.mode).toBe('strongman');
    },
    TEST_TIMEOUT,
  );

  it(
    'загрузка плана из библиотеки без даты очищает ранее введённую дату (нет stale snapshot)',
    async () => {
      const p1 = makePlan('weightlifting', { id: 'lib-no-date-1' });
      const p2 = makePlan('weightlifting', { id: 'lib-no-date-2' });
      expect(saveStrengthSportPlan(p1)).toBe(true);
      expect(saveStrengthSportPlan(p2)).toBe(true);

      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'athlete');
      const dateInput = container.querySelector('input[type="date"]') as HTMLInputElement;
      expect(dateInput).toBeTruthy();
      fireEvent.change(dateInput, { target: { value: '2027-06-15' } });
      expect(dateInput.value).toBe('2027-06-15');

      await openStep(container, 'export');
      await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });
      const lib = container.querySelector('[data-ss="plans-library"]') as HTMLElement;
      expect(lib).toBeTruthy();
      const head = within(lib).getByRole('button', { name: /Сохранённые планы/ });
      if (head.getAttribute('aria-expanded') !== 'true') fireEvent.click(head);
      const item = lib.querySelector('[data-ss="library-item"][data-plan-id="lib-no-date-2"]') as HTMLElement;
      expect(item).toBeTruthy();
      fireEvent.click(within(item).getByRole('button', { name: 'Загрузить' }));

      await waitFor(
        () => {
          expect(JSON.parse(localStorage.getItem(PLAN_KEY) || '{}').id).toBe('lib-no-date-2');
          expect(stepBtn(container, 'plan')?.getAttribute('aria-current')).toBe('step');
        },
        { timeout: 8000 },
      );

      await openStep(container, 'athlete');
      const dateAfter = container.querySelector('input[type="date"]') as HTMLInputElement;
      expect(dateAfter.value).toBe('');
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 13: готовность к сборке — демо-ПМ и «Из профиля»', () => {
  it('нетронутый профиль (засеянные демо-ПМ) → warn про демо, а не «полностью (5/6)»', () => {
    localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'split', mode: 'weightlifting' }));
    const { container } = render(<StrengthSportConstructor />);
    const row = container.querySelector('[data-ss="readiness-workmax"]') as HTMLElement | null;
    expect(row).toBeTruthy();
    expect(row!.getAttribute('data-status')).toBe('warn');
    expect(row!.textContent || '').toContain('демо-значения по умолчанию');
    expect(row!.textContent || '').not.toContain('полностью');
    expect(row!.querySelector('[data-ss="readiness-go-params"]')).toBeTruthy();
  });

  it('«⟡ Из профиля»: пустой localStorage → сообщение об отсутствии/некорректности, не тихий no-op', async () => {
    const { container } = render(<StrengthSportConstructor />);
    await openStep(container, 'athlete');
    const btn = screen.getByRole('button', { name: /Из профиля/ }) as HTMLButtonElement;
    expect(btn.getAttribute('type')).toBe('button');
    fireEvent.click(btn);
    await waitFor(() => expect(msgText(container)).toMatch(/Профиль не найден|некорректен/));
    expect(msgText(container)).toContain('заполните ПМ вручную');
  });

  it('«⟡ Из профиля»: валидный профиль → ПМ подтянуты, msg со списком и поля обновлены', async () => {
    localStorage.setItem(
      'he_profile_v2',
      JSON.stringify({
        personal: { sex: 'male', weight: 86, age: 31 },
        training: {
          level: 'advanced',
          workMax: { backSquat: 155, snatch: 90, cleanJerk: 110, deadlift: 190, overheadPress: 70 },
          equipment: ['barbell'],
        },
      }),
    );
    const { container } = render(<StrengthSportConstructor />);
    await openStep(container, 'athlete');
    fireEvent.click(screen.getByRole('button', { name: /Из профиля/ }));
    await waitFor(() => expect(msgText(container)).toContain('ПМ подтянуты из профиля'));
    expect(msgText(container)).toContain('Присед');
    const wmHead = screen.getByRole('button', { name: /Рабочие максимумы/ });
    if (wmHead.getAttribute('aria-expanded') === 'false') fireEvent.click(wmHead);
    expect((screen.getByLabelText('Присед, кг') as HTMLInputElement).value).toBe('155');
    expect((screen.getByLabelText('Рывок, кг') as HTMLInputElement).value).toBe('90');
    expect((screen.getByLabelText('Тяга, кг') as HTMLInputElement).value).toBe('190');
  });
});
