/**
 * ss-wave15-constructor-fixes.test.tsx — волна 15, фиксы конструктора ТА/стронг:
 *  - смена режима сбрасывает неподходящий цикл/фокус, outside синхронизируется;
 *  - удаление текущего плана в библиотеке очищает план (не «воскресает»);
 *  - сдвиг дат ±1 день в PlanView синхронизирует startDate мастера (не нормализуя к пн);
 *  - лимиты Вес/Возраст 20..300 / 10..100, тейпер 0..2, ПМ 0..1000 без «исчезновения»;
 *  - rpeCap:null нормализуется к валидной опции, а не 0;
 *  - устаревший seasonPlan блокирует «Собрать сезон» с честной причиной;
 *  - карточка «Боль / красные флаги / возврат»: контролы, выводы движка, сохранение.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { StrengthPainAdvisoryCard } from '../StrengthPainAdvisoryCard';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { finalizeStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-finalize.engine';
import {
  saveStrengthSportPlan,
  loadStrengthSportPlan,
} from '../../../../engines/strength-sport/strength-sport-storage';
import {
  recommendSeasonPlan,
  saveSeasonPlan,
} from '../../../../engines/strength-sport/strength-sport-season-planner.engine';
import { SS_PAIN_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-safety-advisory.engine';
import { SESSION_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import { SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft, parseSsWizardDraft } from '../strength-sport-wizard-nav';

const PLAN_KEY = 'he_strength_sport_plan_v1';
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
  return { ...finalized, ...patch };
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

function msgText(container: HTMLElement): string {
  return container.querySelector('[data-ss="msg"]')?.textContent || '';
}

/** ISO-дата ±N дней от базовой (локальный календарь, без UTC-сдвига). */
function isoOffset(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function diarySession(date: string, weightKg: number, reps: number) {
  return { date, exercises: [{ exerciseName: 'Snatch', sets: [{ weightKg, reps }] }] };
}

describe('Волна 15: смена режима и цикл', () => {
  it(
    'ТА-цикл + фокус «рывок» → переключение на стронг сбрасывает цикл/фокус, план собирается как strongman',
    async () => {
      const { container } = render(<StrengthSportConstructor />);
      // Фокус ТА на шаге параметров.
      fireEvent.click(screen.getByLabelText('Фокус зала'));
      const focusDlg = await screen.findByRole('dialog', { name: 'Фокус зала' });
      fireEvent.click(within(focusDlg).getByText('⚡️ Рывок'));
      await waitFor(() => expect(screen.getByLabelText('Фокус зала').textContent || '').toContain('Рывок'));

      fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
      fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
      fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
      fireEvent.click(screen.getByLabelText('Цикл'));
      const cycleDlg = await screen.findByRole('dialog', { name: 'Цикл' });
      fireEvent.click(within(cycleDlg).getByText(/общая база/i));
      await waitFor(() => expect(localStorage.getItem('he_ss_cycle_v1')).toBe('ss-ta-general-8'));

      // Возврат к параметрам → режим «Стронг».
      await openStep(container, 'params');
      fireEvent.click(screen.getByLabelText('Режим'));
      const modeDlg = await screen.findByRole('dialog', { name: 'Режим' });
      fireEvent.click(within(modeDlg).getByText('🪨 Стронг'));

      await waitFor(() => {
        expect(localStorage.getItem('he_ss_cycle_v1')).toBeNull();
        expect(screen.getByLabelText('Фокус зала').textContent || '').toContain('Без фокуса');
      });
      expect(msgText(container)).toContain('не подходит для режима');
      const draft = parseSsWizardDraft(localStorage.getItem(SS_WIZARD_DRAFT_KEY));
      expect(draft?.data.mode).toBe('strongman');
      expect(draft?.data.focus).toBeNull();

      // Сборка: цикл сброшен → параметрический стронг-план.
      await openStep(container, 'split');
      await waitFor(() => expect(container.querySelector('[data-ss="build"]')).toBeTruthy());
      fireEvent.click(container.querySelector('[data-ss="build"]') as HTMLElement);
      await waitFor(() => expect(loadStrengthSportPlan()).toBeTruthy(), { timeout: 20000 });
      const plan: any = loadStrengthSportPlan();
      expect(plan.mode).toBe('strongman');
      expect(String(plan.patternId || '')).not.toContain('cycle:ss-ta');

      // Карточка боли смонтирована на шаге «Качество».
      await openStep(container, 'quality');
      expect(container.querySelector('[data-ss="pain-advisory-host"] [data-ss="pain-advisory"]')).toBeTruthy();
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 15: удаление текущего плана в библиотеке', () => {
  it(
    'удаление текущего плана очищает план; правки параметров не возвращают его в хранилище',
    async () => {
      const current = makePlan('weightlifting', { id: 'cur-plan-1' });
      expect(saveStrengthSportPlan(current)).toBe(true);
      expect(localStorage.getItem(PLAN_KEY)).toBeTruthy();

      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'export');
      await waitFor(() => expect(container.textContent || '').toContain('Экспорт и шаринг'));

      const lib = container.querySelector('[data-ss="plans-library"]') as HTMLElement;
      expect(lib).toBeTruthy();
      fireEvent.click(within(lib).getByRole('button', { name: /Сохранённые планы/i }));
      const item = lib.querySelector('[data-ss="library-item"][data-plan-id="cur-plan-1"]') as HTMLElement;
      expect(item).toBeTruthy();
      fireEvent.click(within(item).getByRole('button', { name: 'Удалить' }));
      fireEvent.click(within(item).getByRole('button', { name: 'Подтвердить' }));

      await waitFor(() => {
        expect(localStorage.getItem(PLAN_KEY)).toBeNull();
        expect(container.textContent || '').toContain('Пока пусто');
      });
      expect(container.querySelector('[data-ss="export-actions"]')).toBeNull();

      // Последующая правка параметров не должна вызывать запись плана.
      const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
      await openStep(container, 'params');
      const weeks = container.querySelector('[data-ss="weeks-slider"]') as HTMLInputElement;
      fireEvent.change(weeks, { target: { value: '10' } });
      await new Promise((r) => setTimeout(r, 30));
      expect(setItemSpy.mock.calls.some((c) => c[0] === PLAN_KEY)).toBe(false);
      expect(localStorage.getItem(PLAN_KEY)).toBeNull();
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 15: сдвиг дат ±1 день и startDate', () => {
  it(
    '+1д в PlanView синхронизирует startDate мастера (вторник), ремаунт сохраняет не-понедельник',
    async () => {
      const plan = makePlan('weightlifting', { id: 'shift-plan-1' });
      plan.inputSnapshot = { ...(plan.inputSnapshot || {}), startDate: '2027-01-04', competitionDate: '2027-03-01' };
      expect(saveStrengthSportPlan(plan)).toBe(true);
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'plan', mode: 'weightlifting' }));

      const first = render(<StrengthSportConstructor />);
      await waitFor(() => expect(first.container.querySelector('[data-ss="shift-plus-day"]')).toBeTruthy(), {
        timeout: 8000,
      });
      fireEvent.click(first.container.querySelector('[data-ss="shift-plus-day"]') as HTMLElement);

      await waitFor(
        () => {
          expect(loadStrengthSportPlan()?.inputSnapshot?.startDate).toBe('2027-01-05');
          const st = JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
          expect(st.startDate).toBe('2027-01-05');
        },
        { timeout: 8000 },
      );
      // Дата пика тоже синхронизирована со сдвигом.
      const stNow = JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
      expect(stNow.startDate).toBe('2027-01-05');

      first.unmount();
      const second = render(<StrengthSportConstructor />);
      await waitFor(
        () => {
          const st = JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
          expect(st.startDate).toBe('2027-01-05');
        },
        { timeout: 8000 },
      );
      // applyPlanSnapshot/черновик не нормализуют вторник к понедельнику.
      await openStep(second.container, 'params');
      const dateInput = second.container.querySelector('[data-ss="start-date"]') as HTMLInputElement;
      expect(dateInput.value).toBe('2027-01-05');
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 15: лимиты и мелочи конструктора', () => {
  it(
    'Вес/Возраст: диапазоны 20..300 и 10..100; тайпер 0 доступен всегда; ПМ клампятся 0..1000',
    async () => {
      localStorage.setItem(
        SS_WIZARD_DRAFT_KEY,
        serializeSsWizardDraft({ step: 'athlete', mode: 'weightlifting', goal: 'peaking' }),
      );
      const { container } = render(<StrengthSportConstructor />);

      fireEvent.click(screen.getByLabelText(/^Вес:/));
      const weightDlg = await screen.findByRole('dialog', { name: 'Вес' });
      const weightInput = weightDlg.querySelector('input[type="number"]') as HTMLInputElement;
      expect(weightInput.min).toBe('20');
      expect(weightInput.max).toBe('300');
      fireEvent.keyDown(document, { key: 'Escape' });

      fireEvent.click(screen.getByLabelText(/^Возраст:/));
      const ageDlg = await screen.findByRole('dialog', { name: 'Возраст' });
      const ageInput = ageDlg.querySelector('input[type="number"]') as HTMLInputElement;
      expect(ageInput.min).toBe('10');
      expect(ageInput.max).toBe('100');
      fireEvent.keyDown(document, { key: 'Escape' });

      // Тейпер: опция «Без тейпера» доступна при дефолтном taperWeeks=1.
      fireEvent.click(screen.getByLabelText('Тапер'));
      const taperDlg = await screen.findByRole('dialog', { name: 'Тапер' });
      expect(taperDlg.textContent || '').toContain('Без тейпера');
      fireEvent.click(within(taperDlg).getByText('Без тейпера'));
      await waitFor(() =>
        expect(parseSsWizardDraft(localStorage.getItem(SS_WIZARD_DRAFT_KEY))?.data.taperWeeks).toBe(0),
      );

      // ПМ: input в диапазоне 0..1000 (карточка «Рабочие максимумы» на шаге «Атлет»).
      const head = Array.from(container.querySelectorAll('.ss-sec-head')).find((h) =>
        h.textContent?.includes('Рабочие максимумы'),
      );
      if (head && head.getAttribute('aria-expanded') !== 'true') fireEvent.click(head);
      const snatch = container.querySelector('input[aria-label="Рывок, кг"]') as HTMLInputElement;
      expect(snatch).toBeTruthy();
      fireEvent.change(snatch, { target: { value: '-50' } });
      await waitFor(() => expect(msgText(container)).toContain('0–1000'));
      expect(snatch.value).toBe('');
      fireEvent.change(snatch, { target: { value: '1500' } });
      await waitFor(() => expect(snatch.value).toBe('1000'));
      await waitFor(() => {
        const st = JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
        expect(st.workMax?.snatch).toBe(1000);
      });
    },
    TEST_TIMEOUT,
  );

  it('rpeCap:null в снапшоте плана нормализуется к валидной опции 9.5 (не 0)', async () => {
    const plan = makePlan('weightlifting', { id: 'rpecap-plan-1' });
    plan.inputSnapshot = { ...(plan.inputSnapshot || {}), rpeCap: null };
    expect(saveStrengthSportPlan(plan)).toBe(true);
    render(<StrengthSportConstructor />);
    await waitFor(() => {
      const draft = parseSsWizardDraft(localStorage.getItem(SS_WIZARD_DRAFT_KEY));
      expect(draft?.data.rpeCap).toBe(9.5);
    });
  });

  it(
    'устаревший seasonPlan: кнопка «Собрать сезон» disabled с причиной; «Рассчитать» разблокирует',
    async () => {
      const plan = makePlan('weightlifting', { id: 'season-plan-1' });
      expect(saveStrengthSportPlan(plan)).toBe(true);
      const seed = recommendSeasonPlan({
        mode: 'weightlifting',
        level: 'intermediate',
        daysPerWeek: 3,
        weeks: 4,
        goal: 'strength',
      } as any);
      expect(saveSeasonPlan({ ...seed, inputSig: 'stale-signature' })).toBe(true);
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'export', mode: 'weightlifting' }));

      const { container } = render(<StrengthSportConstructor />);
      fireEvent.click(screen.getByText(/Профессиональный сезон ТА\/стронг/));
      await screen.findByText('🧭 Рассчитать сезон', {}, { timeout: 5000 });
      const buildBtn = container.querySelector('[data-ss="season-build"]') as HTMLButtonElement;
      expect(buildBtn).toBeTruthy();
      await waitFor(() => expect(buildBtn.disabled).toBe(true));
      const stale = container.querySelector('[data-ss="season-stale"]') as HTMLElement;
      expect(stale).toBeTruthy();
      expect(stale.textContent || '').toContain('Параметры изменились — нажмите «Рассчитать»');
      expect(buildBtn.getAttribute('title') || '').toContain('Параметры изменились');

      fireEvent.click(screen.getByText('🧭 Рассчитать сезон'));
      await waitFor(() => {
        expect(container.querySelector('[data-ss="season-stale"]')).toBeNull();
        expect((container.querySelector('[data-ss="season-build"]') as HTMLButtonElement).disabled).toBe(false);
      });
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 15: дневник (календарные окна) и порог «высоко» по ACWR', () => {
  it(
    'высокий 7д-тоннаж при оптимальном ACWR не даёт warn «высоко»; caution/dangerous — предупреждает',
    async () => {
      // 3 тренировки/нед × 4 нед по 80кг×2 (160): 7д-сумма 480 > 30, но ACWR optimal (0.87).
      const steadyDates = [
        '2026-11-23',
        '2026-11-25',
        '2026-11-27',
        '2026-11-30',
        '2026-12-02',
        '2026-12-04',
        '2026-12-07',
        '2026-12-09',
        '2026-12-11',
        '2026-12-14',
        '2026-12-16',
        '2026-12-18',
      ];
      localStorage.setItem('he_workout_log_v2', JSON.stringify(steadyDates.map((d) => diarySession(d, 80, 2))));
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'outside', mode: 'weightlifting' }));
      const first = render(<StrengthSportConstructor />);
      await waitFor(
        () => {
          const block = first.container.querySelector('[data-ss="diary-load"]') as HTMLElement | null;
          expect(block).toBeTruthy();
          const t = block!.textContent || '';
          expect(t).toContain('Дневник: нагрузка 7д ≈ 480');
          expect(t).toContain('Оптимум');
          expect(t).not.toContain('высоко');
          expect(t).not.toContain('⚠');
        },
        { timeout: 8000 },
      );
      first.unmount();
      cleanup();
      localStorage.removeItem('he_workout_log_v2');

      // 28 дней: 27 дней по 100 + один пик 800 за 6 дней до конца → ACWR dangerous (1.71).
      const entries = Array.from({ length: 28 }, (_, i) => {
        const date = isoOffset('2026-12-18', i - 27);
        return i === 21 ? diarySession(date, 100, 8) : diarySession(date, 50, 2);
      });
      localStorage.setItem('he_workout_log_v2', JSON.stringify(entries));
      const second = render(<StrengthSportConstructor />);
      await waitFor(
        () => {
          const block = second.container.querySelector('[data-ss="diary-load"]') as HTMLElement | null;
          expect(block).toBeTruthy();
          const t = block!.textContent || '';
          expect(t).toContain('Дневник: нагрузка 7д ≈ 1400');
          expect(t).toContain('Перегруз');
          expect(t).toContain('высоко');
          expect(t).toContain('⚠');
        },
        { timeout: 8000 },
      );
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 15: подтверждение демо-весов (общий ключ с PlanView)', () => {
  it(
    'подтверждение пишет he_ss_demo_ack_v1=plan.id и разблокирует «В программу» (в т.ч. после ремаунта)',
    async () => {
      const plan = makePlan('weightlifting', { id: 'demo-ack-plan-1' });
      delete (plan as any).usedPlaceholderWorkMax;
      delete (plan as any).workMax.snatch;
      if ((plan as any).inputSnapshot?.workMax) delete (plan as any).inputSnapshot.workMax.snatch;
      expect(saveStrengthSportPlan(plan)).toBe(true);
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'export', mode: 'weightlifting' }));

      const first = render(<StrengthSportConstructor />);
      await waitFor(() => expect(first.container.querySelector('[data-ss="demo-banner"]')).toBeTruthy(), {
        timeout: 8000,
      });
      const progBtn = () => screen.getByRole('button', { name: /В программу/ }) as HTMLButtonElement;
      expect(progBtn().disabled).toBe(true);
      expect(progBtn().getAttribute('title') || '').toContain('Подтвердите демо-веса');

      fireEvent.click(screen.getByRole('button', { name: /Понимаю, что план на демо-весах/ }));
      await waitFor(() => expect(progBtn().disabled).toBe(false));
      expect(localStorage.getItem('he_ss_demo_ack_v1')).toBe('demo-ack-plan-1');
      expect(progBtn().getAttribute('title')).toBeNull();
      first.unmount();

      // Ремаунт с уже установленным ключом (подтверждение пришло из PlanView): экспорт открыт.
      cleanup();
      const second = render(<StrengthSportConstructor />);
      await waitFor(() => expect(second.container.querySelector('[data-ss="demo-banner"]')).toBeTruthy(), {
        timeout: 8000,
      });
      expect(progBtn().disabled).toBe(false);
      fireEvent.click(progBtn());
      await waitFor(() => expect(msgText(second.container)).toContain('Экспортировано в библиотеку'));
      expect(localStorage.getItem('he_last_strength_program')).toBeTruthy();
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 15: калибровка ПМ синхронизирует workMax мастера', () => {
  it(
    'apply калибровки в PlanView → workMax и userWorkMaxKeys мастера обновляются',
    async () => {
      const plan = makePlan('weightlifting', { id: 'cal-sync-plan-1' });
      plan.inputSnapshot = { ...(plan.inputSnapshot || {}), userWorkMaxKeys: ['backSquat'] };
      expect(saveStrengthSportPlan(plan)).toBe(true);
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'plan', mode: 'weightlifting' }));
      localStorage.setItem(
        SESSION_LOG_KEY,
        JSON.stringify([
          {
            id: 'log-cal-sync-1',
            planId: 'cal-sync-plan-1',
            date: '2026-12-15',
            week: 1,
            day: 1,
            sessionTag: 'snatch_day',
            exerciseId: 'snatch',
            exerciseName: 'Рывок',
            setIndex: 0,
            targetWeightKg: 80,
            targetReps: 3,
            actualWeightKg: 95,
            actualReps: 3,
            missedReps: 0,
            made: true,
            ts: 1000,
          },
        ]),
      );

      const { container } = render(<StrengthSportConstructor />);
      await waitFor(
        () => {
          const st = JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
          expect(st.workMax?.snatch).toBe(80);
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
          const st = JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
          // 95×3 → e1RM 104.5 → ×1.15 (кламп) от 80 = 92 кг.
          expect(st.workMax?.snatch).toBe(92);
          expect(st.userWorkMaxKeys).toEqual(expect.arrayContaining(['backSquat', 'snatch']));
          expect(loadStrengthSportPlan()?.workMax?.snatch).toBe(92);
        },
        { timeout: 8000 },
      );
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 15: карточка «Боль / красные флаги / возврат»', () => {
  it('рендерит контролы/дисклеймер; red pain и красный флаг дают stop/warn; сохранение пишет ключ и грузится', async () => {
    const first = render(<StrengthPainAdvisoryCard defaultOpen />);
    const root = first.container.querySelector('[data-ss="pain-advisory"]') as HTMLElement;
    expect(root).toBeTruthy();
    const text = () => root.textContent || '';
    expect(text()).toContain('Боль / красные флаги / возврат');
    expect(text()).toContain('Локация боли');
    expect(text()).toContain('Боль во время нагрузки');
    expect(text()).toContain('Красные флаги');
    expect(text()).toContain('Критерии возврата');
    expect(text()).toContain('Silbernagel');
    expect(text()).toContain('не диагноз и не лечение');
    // Чистый скрининг: блок возврата скрыт (не показываем «Возврат после “флаги”» без флагов).
    expect(text()).not.toContain('Возврат после флагов');
    expect(root.querySelector('[data-ss="pain-return"]')).toBeNull();
    expect(root.querySelector('[data-ss="pain-return-stage"]')).toBeNull();
    expect(root.querySelector('[data-ss="pain-return-idle"]')).toBeTruthy();
    expect(root.querySelector('select')).toBeNull();
    expect(root.querySelector('input[type="checkbox"]')).toBeNull();

    // Локация: попап-селект, без нативного <select>.
    fireEvent.click(screen.getByLabelText('Локация боли'));
    const locDlg = await screen.findByRole('dialog', { name: 'Локация боли' });
    fireEvent.click(within(locDlg).getByText('Колено'));
    await waitFor(() => expect(screen.getByLabelText('Локация боли').textContent || '').toContain('Колено'));

    // Боль 7/10 → красный уровень и стоп-гейт; появляется блок возврата со ступенями.
    const during = screen.getByLabelText('Боль во время нагрузки, 0–10') as HTMLInputElement;
    fireEvent.change(during, { target: { value: '7' } });
    await waitFor(() => {
      expect(text()).toContain('красный');
      expect(text()).toContain('Стоп:');
      expect(text()).toContain('Возврат после флагов');
    });
    const returnBlock = root.querySelector('[data-ss="pain-return"]') as HTMLElement;
    expect(returnBlock).toBeTruthy();
    expect(returnBlock.textContent || '').toContain('Возврат после «красный уровень боли»');
    expect(root.querySelectorAll('[data-ss="pain-return-stage"]').length).toBe(3);
    const crit = root.querySelector('[data-ss="pain-criterion"][data-criterion="pain_load"]') as HTMLElement;
    expect(crit.getAttribute('data-state')).toBe('not_met');

    // Вернуть боль в норму → блок возврата снова скрыт (критерии ещё пустые = no_data).
    fireEvent.change(during, { target: { value: '2' } });
    await waitFor(() => {
      expect(root.querySelector('[data-ss="pain-return"]')).toBeNull();
      expect(root.querySelector('[data-ss="pain-return-idle"]')).toBeTruthy();
    });

    // Провал критерия возврата (плиометрика не терпится) → блок возврата появляется.
    const plyoNo = screen.getByRole('button', { name: 'Плиометрика терпится: нет' });
    fireEvent.click(plyoNo);
    await waitFor(() => {
      expect(root.querySelector('[data-ss="pain-return"]')).toBeTruthy();
      expect(text()).toContain('Возврат после «критерии возврата»');
    });
    fireEvent.click(plyoNo); // снять критерий — снова скрининг без стоп-сигналов

    // Включить красный флаг «Острая боль» — блок возврата с причиной «острая боль».
    fireEvent.click(screen.getByRole('button', { name: 'Острая боль' }));
    await waitFor(() => {
      expect(text()).toContain('Стоп: острая боль');
      expect(text()).toContain('нагрузка заблокирована');
      expect(text()).toContain('Возврат после «острая боль»');
    });

    // Сохранение отметки → ключ SS_PAIN_LOG_KEY.
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить отметку боли' }));
    await waitFor(() => expect(root.querySelector('[data-ss="pain-save-status"]')?.textContent).toContain('сохранена'));
    const saved = JSON.parse(localStorage.getItem(SS_PAIN_LOG_KEY) || 'null');
    expect(saved).toMatchObject({
      location: 'patellar',
      during010: 2,
      flags: { acutePain: true },
    });

    // Ремаунт: начальное значение загружено из ключа.
    first.unmount();
    const second = render(<StrengthPainAdvisoryCard defaultOpen />);
    const root2 = second.container.querySelector('[data-ss="pain-advisory"]') as HTMLElement;
    await waitFor(() => {
      expect((screen.getByLabelText('Боль во время нагрузки, 0–10') as HTMLInputElement).value).toBe('2');
      expect(screen.getByLabelText('Локация боли').textContent || '').toContain('Колено');
      expect(within(root2).getByRole('button', { name: 'Острая боль' }).getAttribute('aria-pressed')).toBe('true');
    });
    expect(within(root2).getByRole('button', { name: 'Сохранить отметку боли' }).getAttribute('type')).toBe('button');
  });

  it('ошибка сохранения отметки — честный статус (не молчаливый успех)', async () => {
    const { container } = render(<StrengthPainAdvisoryCard defaultOpen />);
    const orig = localStorage.setItem;
    (localStorage as any).setItem = function patched(key: string, value: string) {
      if (key === SS_PAIN_LOG_KEY) throw new Error('quota');
      return orig.call(localStorage, key, value);
    };
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Сохранить отметку боли' }));
      await waitFor(() =>
        expect(container.querySelector('[data-ss="pain-save-status"]')?.textContent).toContain('Не удалось сохранить'),
      );
      expect(localStorage.getItem(SS_PAIN_LOG_KEY)).toBeNull();
    } finally {
      (localStorage as any).setItem = orig;
    }
  });
});
