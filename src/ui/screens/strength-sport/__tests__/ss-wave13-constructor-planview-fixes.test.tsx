/**
 * ss-wave13-constructor-planview-fixes.test.tsx — волна 13: исправления аудита
 * конструктора/PlanView/коуча/прогресса по журналу + APK-контракт этих файлов:
 *  - чек-ин честно сообщает об отказе хранилища (saveCheckins boolean);
 *  - коуч по плану обновляется после записи сета в раннере (refreshTick/onLogChange);
 *  - импорт плана синхронизирует мастер (mode/снапшот) и сбрасывает stale-поля;
 *  - сезон/мультистарт: даты и порядок save → sync; отказ сохранения не синкает мост;
 *  - updateSet: понятные сообщения при отбрасывании/клампе;
 *  - тон msg (⚠/⛔ → warn), без противоречивого «Тапер зелёный»;
 *  - APK-контракт: type=button у всех кнопок, цели ≥44px, aria-label у инпутов.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { StrengthSportPlanView } from '../StrengthSportPlanView';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import { exportPlanJson } from '../../../../engines/strength-sport/strength-sport-plan-io.engine';
import {
  loadStrengthSportPlan,
  saveStrengthSportPlan,
} from '../../../../engines/strength-sport/strength-sport-storage';
import {
  SS_CHECKIN_KEY,
  loadCheckins,
  saveCheckins,
} from '../../../../engines/strength-sport/strength-sport-planner-pro.engine';
import { SESSION_LOG_KEY } from '../../../../engines/strength-sport/strength-sport-session-runner.engine';
import { SS_DEMO_WORKMAX_SEEDS, SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft } from '../strength-sport-wizard-nav';

const PLAN_KEY = 'he_strength_sport_plan_v1';
const ANNUAL_KEY = 'he_strength_annual_v1';
const BRIDGE_KEY = 'he_annual_training_plan_v1';
const WIZARD_STATE_KEY = 'he_ss_wizard_state_v1';
const TEST_TIMEOUT = 40000;
const DIR = resolve(__dirname, '..');
const CTOR_SRC = readFileSync(resolve(DIR, 'StrengthSportConstructor.tsx'), 'utf8');
const QUALITY_SRC = readFileSync(resolve(DIR, 'StrengthSportQualityStep.tsx'), 'utf8');
const EXPORT_SRC = readFileSync(resolve(DIR, 'StrengthSportExportStep.tsx'), 'utf8');
const SEASON_SRC = readFileSync(resolve(DIR, 'StrengthSportSeasonCard.tsx'), 'utf8');
const CHECKIN_SRC = readFileSync(resolve(DIR, 'StrengthSportCheckinCard.tsx'), 'utf8');
const EQUIP_SRC = readFileSync(resolve(DIR, 'StrengthSportEquipmentHealthCard.tsx'), 'utf8');
const OUTSIDE_SRC = readFileSync(resolve(DIR, 'StrengthSportOutsideStep.tsx'), 'utf8');
const TOOLS_SRC = readFileSync(resolve(DIR, 'StrengthSportToolsStep.tsx'), 'utf8');
const GYMPROF_SRC = readFileSync(resolve(DIR, 'StrengthSportGymProfilesBlock.tsx'), 'utf8');
const VIEW_SRC = readFileSync(resolve(DIR, 'StrengthSportPlanView.tsx'), 'utf8');

const WM = {
  backSquat: 150,
  frontSquat: 125,
  deadlift: 190,
  snatch: 85,
  cleanJerk: 105,
  overheadPress: 70,
  yokeWalk: 230,
  farmersWalk: 155,
  atlasStone: 115,
};

function makePlan(mode: 'weightlifting' | 'strongman' | 'hybrid' = 'weightlifting', patch: Record<string, any> = {}) {
  const plan = buildStrengthSportPlan({
    mode,
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    bodyweight: 82,
    sex: 'male',
    workMax: { ...WM },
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
    { timeout: 5000 },
  );
  fireEvent.click(stepBtn(container, id)!);
}

function msgText(container: HTMLElement): string {
  return container.querySelector('[data-ss="msg"]')?.textContent || '';
}

function testFile(name: string, text: string, type = 'application/json') {
  const f = new File([text], name, { type });
  try {
    Object.defineProperty(f, 'text', { value: async () => text, configurable: true });
  } catch {}
  return f as File;
}

function quotaError() {
  const e: any = new Error('QuotaExceededError');
  e.name = 'QuotaExceededError';
  return e;
}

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

describe('Волна 13: чек-ин честно сообщает об отказе хранилища', () => {
  it('saveCheckins возвращает false при квоте и true при записи', () => {
    const orig = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (k === SS_CHECKIN_KEY) throw quotaError();
      orig(k, v);
    });
    const entry = { eventFatigue: 3, grip: 3, back: 3, sleep: 3, appetite: 3, date: '2026-12-01' };
    expect(saveCheckins([entry])).toBe(false);
    spy.mockRestore();
    expect(saveCheckins([entry])).toBe(true);
    expect(loadCheckins().length).toBe(1);
    expect(localStorage.getItem(SS_CHECKIN_KEY)).toBeTruthy();
  });

  it(
    'UI: setItem throw → «Чек-ин не сохранён», не success; ok → success и запись',
    async () => {
      localStorage.setItem(PLAN_KEY, JSON.stringify(makePlan()));
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'quality', mode: 'weightlifting' }));
      const { container } = render(<StrengthSportConstructor />);
      await screen.findByText('Чек-ин недели', {}, { timeout: 10000 });
      const head = screen.getByRole('button', { name: /Чек-ин недели/ });
      if (head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);

      const orig = localStorage.setItem.bind(localStorage);
      const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
        if (k === SS_CHECKIN_KEY) throw quotaError();
        orig(k, v);
      });
      fireEvent.click(screen.getByRole('button', { name: /Сохранить чек-ин/ }));
      await waitFor(() => expect(msgText(container)).toContain('Чек-ин не сохранён'));
      expect(msgText(container)).not.toContain('Чек-ин сохранён');
      expect(localStorage.getItem(SS_CHECKIN_KEY)).toBeNull();
      spy.mockRestore();

      fireEvent.click(screen.getByRole('button', { name: /Сохранить чек-ин/ }));
      await waitFor(() => expect(msgText(container)).toContain('Чек-ин сохранён'));
      expect(localStorage.getItem(SS_CHECKIN_KEY)).toBeTruthy();
      expect(loadCheckins().length).toBe(1);
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 13: коуч по плану обновляется после раннера', () => {
  it(
    'запись сета в раннере убирает coach_log_empty из карточки коуча (refreshTick)',
    async () => {
      localStorage.setItem(PLAN_KEY, JSON.stringify(makePlan()));
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'plan', mode: 'weightlifting' }));
      const { container } = render(<StrengthSportConstructor />);
      await screen.findByText('Сводка плана', {}, { timeout: 15000 });

      const coachHost = container.querySelector('[data-ss="plan-coach-host"]') as HTMLElement | null;
      expect(coachHost).toBeTruthy();
      const coachHead = coachHost!.querySelector('.ss-sec-head') as HTMLButtonElement | null;
      expect(coachHead).toBeTruthy();
      if (coachHead!.getAttribute('aria-expanded') === 'false') fireEvent.click(coachHead!);
      expect(container.querySelector('[data-coach-tip="coach_log_empty"]')).toBeTruthy();

      const exportHead = screen.getByRole('button', { name: /Экспорт и шаринг/ });
      const exportSection = exportHead.closest('section') as HTMLElement | null;
      if (exportSection && exportHead.getAttribute('aria-expanded') === 'false') fireEvent.click(exportHead);
      fireEvent.click(screen.getByRole('button', { name: /🏋 Тренировка/ }));
      await waitFor(() => expect(container.querySelector('[data-ss="session-runner"]')).toBeTruthy());

      fireEvent.click(screen.getAllByRole('button', { name: /^Сделано:/ })[0]);
      await waitFor(() => expect(container.querySelector('[data-coach-tip="coach_log_empty"]')).toBeNull(), {
        timeout: 5000,
      });
      expect(JSON.parse(localStorage.getItem(SESSION_LOG_KEY) || '[]').length).toBeGreaterThan(0);
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 13: импорт плана синхронизирует мастер и сбрасывает stale-поля', () => {
  it(
    'импорт стронг-плана в ТА-мастере: mode/шаг/msg+warnings, workMax и equipment сброшены',
    async () => {
      localStorage.setItem(
        WIZARD_STATE_KEY,
        JSON.stringify({
          workMax: { ...WM, frameCarry: 123 },
          equipment: ['barbell', 'machine'],
          mobility: ['ankle'],
        }),
      );
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'export', mode: 'weightlifting' }));

      const smBase = makePlan('strongman', { id: 'imported-sm-13' });
      // Частичный снапшот: только mode/goal/level/weeks/days/bodyweight/sex/workMax.
      // Плюс намеренно отсутствует rationale → importPlanJson вернёт warnings.
      delete smBase.rationale;
      const imported = {
        ...smBase,
        inputSnapshot: {
          mode: 'strongman',
          goal: 'peaking',
          level: 'intermediate',
          weeks: 2,
          daysPerWeek: 3,
          bodyweight: 92,
          sex: 'male',
          workMax: { snatch: 81, yokeWalk: 210 },
        },
      };
      const oldPlan = makePlan('weightlifting', { id: 'old-wl' });
      oldPlan.inputSnapshot = {
        ...(oldPlan.inputSnapshot || {}),
        workMax: { ...WM, frameCarry: 123 },
        equipment: ['barbell', 'machine'],
        mobilityRestrictions: ['ankle'],
      };
      localStorage.setItem(PLAN_KEY, JSON.stringify(oldPlan));

      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'export');
      await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });
      const fileInput = container.querySelector('[data-import-plan]') as HTMLInputElement;
      expect(fileInput).toBeTruthy();
      fireEvent.change(fileInput, {
        target: { files: [testFile('strong-plan.json', exportPlanJson(imported as any))] },
      });

      await waitFor(
        () => {
          expect(JSON.parse(localStorage.getItem(PLAN_KEY) || '{}').id).toBe('imported-sm-13');
          expect(stepBtn(container, 'plan')?.getAttribute('aria-current')).toBe('step');
          expect(container.textContent || '').toContain('🪨 Силовой экстрим — PRO');
        },
        { timeout: 8000 },
      );
      await waitFor(() => expect(msgText(container)).toContain('План импортирован'));
      expect(msgText(container)).toContain('Добавлены отсутствующие поля');

      // applyPlanSnapshot заменил workMax целиком и сбросил отсутствующие опциональные поля.
      await waitFor(() => {
        const st = JSON.parse(localStorage.getItem(WIZARD_STATE_KEY) || '{}');
        expect(st.workMax).toEqual({ snatch: 81, yokeWalk: 210 });
        expect(st.equipment).toEqual([]);
        expect(st.mobility).toEqual([]);
      });
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 13: сезон/мультистарт — даты и save → sync', () => {
  it(
    '«Сезон 2 пика»: слишком близкие даты → ошибка без сборки/записи года',
    async () => {
      const plan = makePlan('strongman');
      plan.inputSnapshot = { ...(plan.inputSnapshot || {}), competitionDate: '2027-01-15' };
      localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'export', mode: 'strongman' }));
      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'export');
      await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });
      const block = container.querySelector('[data-ss="multi-meet"]') as HTMLElement;
      const input2 = block.querySelector('input[aria-label="Дата 2-го старта"]') as HTMLInputElement;
      fireEvent.change(input2, { target: { value: '2027-02-15' } });
      fireEvent.click(screen.getByRole('button', { name: /Сезон 2 пика/ }));
      await waitFor(() => expect(msgText(container)).toContain('Даты стартов пересекаются'));
      expect(msgText(container)).toContain('минимум 56 дн');
      expect(localStorage.getItem(ANNUAL_KEY)).toBeNull();
    },
    TEST_TIMEOUT,
  );

  it(
    '«Сезон 2 пика»: 2-й старт раньше даты пика → ошибка без сборки/записи года',
    async () => {
      const plan = makePlan('strongman');
      plan.inputSnapshot = { ...(plan.inputSnapshot || {}), competitionDate: '2027-04-01' };
      localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'export', mode: 'strongman' }));
      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'export');
      await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });
      const block = container.querySelector('[data-ss="multi-meet"]') as HTMLElement;
      const input2 = block.querySelector('input[aria-label="Дата 2-го старта"]') as HTMLInputElement;
      fireEvent.change(input2, { target: { value: '2027-01-15' } });
      fireEvent.click(screen.getByRole('button', { name: /Сезон 2 пика/ }));
      await waitFor(() => expect(msgText(container)).toContain('Даты стартов пересекаются'));
      expect(msgText(container)).toContain('позже даты пика');
      expect(localStorage.getItem(ANNUAL_KEY)).toBeNull();
    },
    TEST_TIMEOUT,
  );

  it(
    '«Сезон 2 пика»: отказ сохранения года → sync-мост не вызывается (ключ моста пуст)',
    async () => {
      const plan = makePlan('strongman');
      plan.inputSnapshot = { ...(plan.inputSnapshot || {}), competitionDate: '2027-01-15' };
      localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'export', mode: 'strongman' }));
      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'export');
      await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });
      const block = container.querySelector('[data-ss="multi-meet"]') as HTMLElement;
      const input2 = block.querySelector('input[aria-label="Дата 2-го старта"]') as HTMLInputElement;
      fireEvent.change(input2, { target: { value: '2027-04-01' } });
      const orig = localStorage.setItem.bind(localStorage);
      vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
        if (k === ANNUAL_KEY) throw quotaError();
        orig(k, v);
      });
      fireEvent.click(screen.getByRole('button', { name: /Сезон 2 пика/ }));
      await waitFor(() => expect(msgText(container)).toContain('Год не сохранён'));
      expect(msgText(container)).toContain('нет места в хранилище');
      expect(localStorage.getItem(ANNUAL_KEY)).toBeNull();
      expect(localStorage.getItem(BRIDGE_KEY)).toBeNull();
    },
    TEST_TIMEOUT,
  );

  it(
    'мультистарт: отказ сохранения года → sync-мост не вызывается',
    async () => {
      const plan = makePlan('weightlifting');
      plan.inputSnapshot = { ...(plan.inputSnapshot || {}), competitionDate: '2027-01-15', startDate: '2026-12-07' };
      localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'export', mode: 'weightlifting' }));
      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'export');
      await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });
      const block = container.querySelector('[data-ss="multi-meet"]') as HTMLElement;
      const input2 = block.querySelector('input[aria-label="Дата 2-го старта"]') as HTMLInputElement;
      fireEvent.change(input2, { target: { value: '2027-03-20' } });
      const orig = localStorage.setItem.bind(localStorage);
      vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
        if (k === ANNUAL_KEY) throw quotaError();
        orig(k, v);
      });
      fireEvent.click(screen.getByRole('button', { name: /Собрать сезон из 2–3 стартов/ }));
      await waitFor(() => expect(msgText(container)).toContain('Год не сохранён'), { timeout: 15000 });
      expect(localStorage.getItem(ANNUAL_KEY)).toBeNull();
      expect(localStorage.getItem(BRIDGE_KEY)).toBeNull();
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 13: updateSet — понятные сообщения при отбрасывании', () => {
  it(
    'вес >600 / RIR >5 / повторы 0 → msg, план не меняется',
    async () => {
      localStorage.setItem(PLAN_KEY, JSON.stringify(makePlan()));
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'plan', mode: 'weightlifting' }));
      const { container } = render(<StrengthSportConstructor />);
      await screen.findByText('Сводка плана', {}, { timeout: 15000 });
      const before = localStorage.getItem(PLAN_KEY) || '';
      const weightInput = container.querySelector(
        '[data-ss="set-row"] input[aria-label^="Подход 1 вес"]',
      ) as HTMLInputElement;
      expect(weightInput).toBeTruthy();
      fireEvent.change(weightInput, { target: { value: '701' } });
      await waitFor(() => expect(msgText(container)).toContain('Вес 0–600'));

      const rirInput = container.querySelector(
        '[data-ss="set-row"] input[aria-label^="Подход 1 RIR"]',
      ) as HTMLInputElement;
      fireEvent.change(rirInput, { target: { value: '9' } });
      await waitFor(() => expect(msgText(container)).toContain('RIR 0–5'));

      const repsInput = container.querySelector(
        '[data-ss="set-row"] input[aria-label^="Подход 1 повторы"]',
      ) as HTMLInputElement;
      fireEvent.change(repsInput, { target: { value: '0' } });
      await waitFor(() => expect(msgText(container)).toContain('Повторы 1–20'));

      expect(localStorage.getItem(PLAN_KEY)).toBe(before);
    },
    TEST_TIMEOUT,
  );
});

function renderView(plan: any, msg = '', patch: { setMsg?: (s: string) => void; onLogChange?: () => void } = {}) {
  return render(
    <StrengthSportPlanView
      plan={plan}
      mode={plan.mode}
      modeColor="#00e68a"
      days={3}
      bodyweight={82}
      sex="male"
      outside={null}
      outsideMetrics={null}
      expandedWeek={0}
      onToggleWeek={vi.fn()}
      onUpdateEx={vi.fn()}
      onUpdateSet={vi.fn()}
      onMoveEx={vi.fn()}
      onMedleyChange={vi.fn()}
      annual={null}
      onAnnualChange={vi.fn()}
      annualCycleSel={null}
      onAnnualCycleSel={vi.fn()}
      rankedCycles={[]}
      msg={msg}
      setMsg={patch.setMsg || vi.fn()}
      seasonGppWeeks={4}
      setSeasonGppWeeks={vi.fn()}
      seasonTransWeeks={2}
      setSeasonTransWeeks={vi.fn()}
      onExportProgram={vi.fn()}
      onBuildSeason={vi.fn()}
      onBuildAnnualFromCycles={vi.fn()}
      onLogChange={patch.onLogChange}
    />,
  );
}

describe('Волна 13: тон msg и текст про тапер', () => {
  it('msg с ⚠/⛔ → InfoBanner warn; обычный msg → ok', () => {
    const statusFor = (text: string): HTMLElement => {
      const els = screen.getAllByText(text);
      for (const el of els) {
        const st = el.closest('[role="status"]') as HTMLElement | null;
        if (st) return st;
      }
      throw new Error(`не найден role=status для «${text}»`);
    };
    const warn = renderView(makePlan(), '⚠ Правка не сохранена');
    expect(statusFor('⚠ Правка не сохранена').style.color).toBe('rgb(255, 159, 10)');
    warn.unmount();

    const ok = renderView(makePlan(), 'Даты сдвинуты');
    expect(statusFor('Даты сдвинуты').style.color).toBe('rgb(48, 209, 88)');
    ok.unmount();

    // Волна 13 (fix): валидационные/ошибочные фразы без ⚠ тоже warn, не зелёные.
    for (const phrase of [
      'Вес 0–600',
      'RIR 0–5',
      'Повторы 1–20',
      'Дистанция 5–100 м',
      'Лимит 10–300 с',
      'Ошибка вставки спец-блока — план не тронут',
      'Не удалось открыть пакет тренеру',
      '✦ План собран · ⚠ год не сохранён (нет места в хранилище)',
      'Замена не удалась',
      'Упражнение не изменилось: выбран тот же id',
      'Упражнение/сессия не найдены в плане',
      'Не указан id нового упражнения',
    ]) {
      const r = renderView(makePlan(), phrase);
      expect(statusFor(phrase).style.color, `warn для «${phrase}»`).toBe('rgb(255, 159, 10)');
      r.unmount();
    }

    // Легитимные success-сообщения остаются ok (не попадают под warn-фразы).
    for (const phrase of [
      'Сет записан в дневник сессии',
      '↩ Сет отменён',
      'ПМ заданы полностью (6/6)',
      'План обновлён: замена упражнения',
      'Чек-ин сохранён',
      '✦ План собран',
    ]) {
      const r = renderView(makePlan(), phrase);
      expect(statusFor(phrase).style.color, `ok для «${phrase}»`).toBe('rgb(48, 209, 88)');
      r.unmount();
    }
  });

  it('отказ updateSet (вес 701): msg «⚠ Вес 0–600» рендерится в PlanView warn-баннером', async () => {
    localStorage.setItem(PLAN_KEY, JSON.stringify(makePlan()));
    localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'plan', mode: 'weightlifting' }));
    const { container } = render(<StrengthSportConstructor />);
    await screen.findByText('Сводка плана', {}, { timeout: 15000 });
    const weightInput = container.querySelector(
      '[data-ss="set-row"] input[aria-label^="Подход 1 вес"]',
    ) as HTMLInputElement;
    expect(weightInput).toBeTruthy();
    fireEvent.change(weightInput, { target: { value: '701' } });
    await waitFor(() => expect(msgText(container)).toContain('⚠ Вес 0–600'));
    let banner: HTMLElement | null = null;
    await waitFor(() => {
      const statuses = Array.from(container.querySelectorAll('[role="status"]')) as HTMLElement[];
      banner = statuses.find((el) => (el.textContent || '').includes('Вес 0–600')) || null;
      expect(banner).toBeTruthy();
    });
    expect(banner!.style.color).toBe('rgb(255, 159, 10)');
  });

  it('тост раннера: запись → «Сет записан…», отмена → «Сет отменён» (не «записан»)', () => {
    const plan = makePlan();
    const setMsg = vi.fn();
    const onLogChange = vi.fn();
    const { container } = renderView(plan, '', { setMsg, onLogChange });
    const exportHead = screen.getByRole('button', { name: /Экспорт и шаринг/ });
    const exportSection = exportHead.closest('section') as HTMLElement | null;
    if (exportSection && exportHead.getAttribute('aria-expanded') === 'false') fireEvent.click(exportHead);
    fireEvent.click(screen.getByRole('button', { name: /🏋 Тренировка/ }));
    expect(container.querySelector('[data-ss="session-runner"]')).toBeTruthy();

    fireEvent.click(container.querySelector('[data-ss="made-btn"]') as HTMLButtonElement);
    expect(setMsg).toHaveBeenCalledWith('Сет записан в дневник сессии');
    expect(onLogChange).toHaveBeenCalledTimes(1);
    expect(onLogChange).toHaveBeenCalledWith();

    setMsg.mockClear();
    fireEvent.click(container.querySelector('[data-runner-undo]') as HTMLButtonElement);
    expect(setMsg).toHaveBeenCalledWith('↩ Сет отменён');
    expect(setMsg).not.toHaveBeenCalledWith('Сет записан в дневник сессии');
    expect(onLogChange).toHaveBeenCalledTimes(2);
  });

  it('«Тапер зелёный» удалён (PHASE_COLOR.taper оранжевый — цвет не обещаем)', () => {
    expect(VIEW_SRC).not.toContain('зелёный');
    expect(VIEW_SRC).toContain('Тапер (разгрузка объёма)');
  });
});

describe('Волна 13: APK-контракт Constructor/PlanView', () => {
  it('source-guard: у всех <button> есть type="button", все minHeight ≥44 (конструктор + вынесенные компоненты)', () => {
    for (const [name, src] of [
      ['Constructor', CTOR_SRC],
      ['QualityStep', QUALITY_SRC],
      ['ExportStep', EXPORT_SRC],
      ['SeasonCard', SEASON_SRC],
      ['CheckinCard', CHECKIN_SRC],
      ['EquipmentHealthCard', EQUIP_SRC],
      ['OutsideStep', OUTSIDE_SRC],
      ['ToolsStep', TOOLS_SRC],
      ['GymProfilesBlock', GYMPROF_SRC],
      ['PlanView', VIEW_SRC],
    ] as const) {
      const buttons = (src.match(/<button\b/g) || []).length;
      const typed = (src.match(/type="button"/g) || []).length;
      expect(typed, `${name}: type=button у всех кнопок`).toBe(buttons);
      for (const m of src.matchAll(/minHeight:\s*(\d+)/g)) {
        expect(Number(m[1]), `${name}: minHeight ${m[0]}`).toBeGreaterThanOrEqual(44);
      }
    }
    expect(VIEW_SRC).toContain('aria-label="GPP, недель"');
    expect(VIEW_SRC).toContain('aria-label="Переход, недель"');
    expect(VIEW_SRC).toContain('Подход ${si + 1} дистанция, м');
    expect(VIEW_SRC).toContain('Подход ${si + 1} лимит, с');
    expect(CTOR_SRC).toContain('aria-label="Дата пика"');
    expect(CTOR_SRC).toContain('aria-label="Entry total (кг)"');
    // Чек-ин и травмы переехали в свои карточки шага «Качество» — якоря проверяем у владельцев.
    expect(CHECKIN_SRC).toContain('CHECKIN_LABEL_RU[k]');
    expect(EQUIP_SRC).toMatch(
      /aria-label=(?:"Травмы: локации через запятую"|\{L\('Травмы: локации через запятую'\)\})/,
    );
  });

  it('runtime: PlanView set-row инпуты ≥44px и с aria-label; msg-баннер один live-region внизу', () => {
    const plan = makePlan('strongman');
    const { container } = renderView(plan, '⚠ Проверка');
    const inputs = Array.from(container.querySelectorAll('input')) as HTMLInputElement[];
    expect(inputs.length).toBeGreaterThan(0);
    for (const inp of inputs) {
      expect(inp.getAttribute('aria-label') || '', 'aria-label у input').toBeTruthy();
    }
    const setInputs = Array.from(container.querySelectorAll('[data-ss="set-row"] input')) as HTMLInputElement[];
    expect(setInputs.length).toBeGreaterThan(0);
    for (const inp of setInputs) {
      expect(parseFloat(inp.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
  });

  it(
    'runtime: Constructor — input’ы шагов params/athlete/outside/quality имеют aria-label',
    async () => {
      const checkAllInputs = (container: HTMLElement, step: string) => {
        const inputs = Array.from(container.querySelectorAll('input')) as HTMLInputElement[];
        expect(inputs.length, `${step}: есть input`).toBeGreaterThan(0);
        for (const inp of inputs) {
          expect(inp.getAttribute('aria-label') || '', `${step}: input без aria-label`).toBeTruthy();
        }
      };

      // params
      const first = render(<StrengthSportConstructor />);
      checkAllInputs(first.container, 'params');
      fireEvent.click(stepBtn(first.container, 'athlete')!);
      checkAllInputs(first.container, 'athlete');
      fireEvent.click(stepBtn(first.container, 'outside')!);
      const outsideSwitch = screen.getByRole('switch', { name: /внезальную нагрузку/i });
      fireEvent.click(outsideSwitch);
      await waitFor(() =>
        expect(first.container.querySelectorAll('input[type="range"]').length).toBeGreaterThanOrEqual(3),
      );
      checkAllInputs(first.container, 'outside');
      first.unmount();

      // quality (нужен план)
      localStorage.setItem(PLAN_KEY, JSON.stringify(makePlan()));
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'quality', mode: 'weightlifting' }));
      const second = render(<StrengthSportConstructor />);
      await screen.findByText('Чек-ин недели', {}, { timeout: 10000 });
      const head = screen.getByRole('button', { name: /Чек-ин недели/ });
      if (head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
      checkAllInputs(second.container, 'quality');
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 13: демо-ПМ не становятся «ok» после ремаунта', () => {
  it('нетронутые засеянные ПМ после reload остаются warn про демо-значения', () => {
    localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'split', mode: 'weightlifting' }));
    const first = render(<StrengthSportConstructor />);
    expect(first.container.querySelector('[data-ss="readiness-workmax"]')?.getAttribute('data-status')).toBe('warn');
    first.unmount();
    // Персист мастера записал засеянные ПМ в he_ss_wizard_state_v1 — это не пользовательский ввод.
    const second = render(<StrengthSportConstructor />);
    const row = second.container.querySelector('[data-ss="readiness-workmax"]') as HTMLElement | null;
    expect(row).toBeTruthy();
    expect(row!.getAttribute('data-status')).toBe('warn');
    expect(row!.textContent || '').toContain('демо-значения по умолчанию');
  });
});

describe('Волна 13 (fix): готовность ПМ по происхождению ключей', () => {
  function openWorkMaxCard() {
    const head = screen.getByRole('button', { name: /Рабочие максимумы/ });
    if (head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
  }

  it(
    'свежий профиль + ввод только snatch=80 → warn, перечислены оставшиеся демо-ключи (не «полностью 6/6»)',
    async () => {
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'athlete', mode: 'weightlifting' }));
      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'athlete');
      openWorkMaxCard();
      fireEvent.change(screen.getByLabelText('Рывок, кг'), { target: { value: '80' } });
      await openStep(container, 'split');
      const row = container.querySelector('[data-ss="readiness-workmax"]') as HTMLElement | null;
      expect(row).toBeTruthy();
      expect(row!.getAttribute('data-status')).toBe('warn');
      const txt = row!.textContent || '';
      expect(txt).toContain('демо-значения по умолчанию');
      for (const k of ['backSquat', 'deadlift', 'cleanJerk', 'overheadPress']) {
        expect(txt, `демо-ключ ${k}`).toContain(k);
      }
      expect(txt).toContain('введите свои на шаге «1 Параметры»');
      expect(txt).not.toContain('полностью (6/6)');
      expect(txt).not.toContain('полностью');
      expect(row!.querySelector('[data-ss="readiness-go-params"]')).toBeTruthy();
    },
    TEST_TIMEOUT,
  );

  it(
    'полностью введённые ПМ (5 ключей, frontSquat производный) → ok 6/6',
    async () => {
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'athlete', mode: 'weightlifting' }));
      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'athlete');
      openWorkMaxCard();
      const values: [string, string][] = [
        ['Рывок, кг', '85'],
        ['Толчок, кг', '105'],
        ['Присед, кг', '150'],
        ['Тяга, кг', '190'],
        ['Жим стоя, кг', '70'],
      ];
      for (const [label, v] of values) {
        fireEvent.change(screen.getByLabelText(label), { target: { value: v } });
      }
      await openStep(container, 'split');
      const row = container.querySelector('[data-ss="readiness-workmax"]') as HTMLElement | null;
      expect(row).toBeTruthy();
      expect(row!.getAttribute('data-status')).toBe('ok');
      expect(row!.textContent || '').toContain('ПМ заданы полностью (6/6)');
      expect(row!.textContent || '').not.toContain('демо-значения');
      expect(row!.querySelector('[data-ss="readiness-go-params"]')).toBeNull();
    },
    TEST_TIMEOUT,
  );

  it(
    'pullFromProfile с частичным набором → warn для оставшихся демо-ключей',
    async () => {
      localStorage.setItem(
        'he_profile_v2',
        JSON.stringify({
          personal: { sex: 'male', weight: 86, age: 31 },
          training: { workMax: { snatch: 80 } },
        }),
      );
      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'athlete');
      fireEvent.click(screen.getByRole('button', { name: /Из профиля/ }));
      await waitFor(() => expect(msgText(container)).toContain('ПМ подтянуты из профиля'));
      await openStep(container, 'split');
      const row = container.querySelector('[data-ss="readiness-workmax"]') as HTMLElement | null;
      expect(row).toBeTruthy();
      expect(row!.getAttribute('data-status')).toBe('warn');
      const txt = row!.textContent || '';
      expect(txt).toContain('демо-значения по умолчанию');
      for (const k of ['backSquat', 'deadlift', 'cleanJerk', 'overheadPress']) {
        expect(txt, `остаток демо ${k}`).toContain(k);
      }
      expect(txt).not.toContain('полностью (6/6)');
    },
    TEST_TIMEOUT,
  );

  it(
    'импорт плана с заполненными ПМ → readiness ok (демо-ключей нет)',
    async () => {
      localStorage.setItem(PLAN_KEY, JSON.stringify(makePlan('weightlifting', { id: 'old-wl-13' })));
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'export', mode: 'weightlifting' }));
      const imported = makePlan('weightlifting', { id: 'imported-full-wm-13' });
      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'export');
      await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });
      const fileInput = container.querySelector('[data-import-plan]') as HTMLInputElement;
      expect(fileInput).toBeTruthy();
      fireEvent.change(fileInput, {
        target: { files: [testFile('full-wm.json', exportPlanJson(imported))] },
      });
      await waitFor(
        () => {
          expect(JSON.parse(localStorage.getItem(PLAN_KEY) || '{}').id).toBe('imported-full-wm-13');
        },
        { timeout: 8000 },
      );
      await openStep(container, 'split');
      const row = container.querySelector('[data-ss="readiness-workmax"]') as HTMLElement | null;
      expect(row).toBeTruthy();
      expect(row!.getAttribute('data-status')).toBe('ok');
      expect(row!.textContent || '').toContain('ПМ заданы полностью (6/6)');
      expect(row!.textContent || '').not.toContain('демо-значения');
    },
    TEST_TIMEOUT,
  );

  it(
    'загрузка плана из библиотеки с ПМ → readiness ok без демо-ключей',
    async () => {
      const libPlan = makePlan('weightlifting', { id: 'lib-full-wm-13' });
      expect(saveStrengthSportPlan(libPlan)).toBe(true);
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'export', mode: 'weightlifting' }));
      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'export');
      await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });
      const lib = container.querySelector('[data-ss="plans-library"]') as HTMLElement;
      expect(lib).toBeTruthy();
      const head = within(lib).getByRole('button', { name: /Сохранённые планы/ });
      if (head.getAttribute('aria-expanded') !== 'true') fireEvent.click(head);
      const item = lib.querySelector('[data-ss="library-item"][data-plan-id="lib-full-wm-13"]') as HTMLElement;
      expect(item).toBeTruthy();
      fireEvent.click(within(item).getByRole('button', { name: 'Загрузить' }));
      await waitFor(
        () => {
          expect(JSON.parse(localStorage.getItem(PLAN_KEY) || '{}').id).toBe('lib-full-wm-13');
        },
        { timeout: 8000 },
      );
      await openStep(container, 'split');
      const row = container.querySelector('[data-ss="readiness-workmax"]') as HTMLElement | null;
      expect(row).toBeTruthy();
      expect(row!.getAttribute('data-status')).toBe('ok');
      expect(row!.textContent || '').toContain('ПМ заданы полностью (6/6)');
      expect(row!.textContent || '').not.toContain('демо-значения');
    },
    TEST_TIMEOUT,
  );

  it(
    'свежий демо-профиль: сборка → reload сохраняет warn о демо-ПМ (не «6/6»)',
    async () => {
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'split', mode: 'weightlifting' }));
      const first = render(<StrengthSportConstructor />);
      await openStep(first.container, 'split');
      fireEvent.click(first.container.querySelector('[data-ss="build"]') as HTMLButtonElement);
      await screen.findByText('Сводка плана', {}, { timeout: 15000 });
      const saved = JSON.parse(localStorage.getItem(PLAN_KEY) || '{}');
      expect(saved.id).toBeTruthy();
      expect(saved.inputSnapshot?.userWorkMaxKeys).toEqual([]);
      first.unmount();

      const second = render(<StrengthSportConstructor />);
      await openStep(second.container, 'split');
      const row = second.container.querySelector('[data-ss="readiness-workmax"]') as HTMLElement | null;
      expect(row).toBeTruthy();
      expect(row!.getAttribute('data-status')).toBe('warn');
      expect(row!.textContent || '').toContain('демо-значения по умолчанию');
      expect(row!.textContent || '').not.toContain('полностью');
    },
    TEST_TIMEOUT,
  );

  it(
    'введён только snatch → сборка → reload: warn перечисляет оставшиеся демо-ключи',
    async () => {
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'athlete', mode: 'weightlifting' }));
      const first = render(<StrengthSportConstructor />);
      await openStep(first.container, 'athlete');
      const head = screen.getByRole('button', { name: /Рабочие максимумы/ });
      if (head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
      fireEvent.change(screen.getByLabelText('Рывок, кг'), { target: { value: '80' } });
      await openStep(first.container, 'split');
      fireEvent.click(first.container.querySelector('[data-ss="build"]') as HTMLButtonElement);
      await screen.findByText('Сводка плана', {}, { timeout: 15000 });
      const saved = JSON.parse(localStorage.getItem(PLAN_KEY) || '{}');
      expect(saved.inputSnapshot?.userWorkMaxKeys).toEqual(['snatch']);
      first.unmount();

      const second = render(<StrengthSportConstructor />);
      await openStep(second.container, 'split');
      const row = second.container.querySelector('[data-ss="readiness-workmax"]') as HTMLElement | null;
      expect(row).toBeTruthy();
      expect(row!.getAttribute('data-status')).toBe('warn');
      const txt = row!.textContent || '';
      expect(txt).toContain('демо-значения по умолчанию');
      for (const k of ['backSquat', 'deadlift', 'cleanJerk', 'overheadPress']) {
        expect(txt, `остаток демо ${k}`).toContain(k);
      }
      expect(txt).not.toContain('snatch');
      expect(txt).not.toContain('полностью');
    },
    TEST_TIMEOUT,
  );

  it(
    'загрузка старого плана без userWorkMaxKeys с seed-ПМ → fallback warn (не ok)',
    async () => {
      const oldSeedPlan = buildStrengthSportPlan({
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 2,
        daysPerWeek: 3,
        bodyweight: 82,
        sex: 'male',
        workMax: { ...SS_DEMO_WORKMAX_SEEDS },
      } as any) as any;
      expect(oldSeedPlan.inputSnapshot?.userWorkMaxKeys).toBeUndefined();
      localStorage.setItem(PLAN_KEY, JSON.stringify(oldSeedPlan));
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'split', mode: 'weightlifting' }));
      const { container } = render(<StrengthSportConstructor />);
      const row = await waitFor(() => {
        const el = container.querySelector('[data-ss="readiness-workmax"]') as HTMLElement | null;
        expect(el).toBeTruthy();
        return el!;
      });
      expect(row.getAttribute('data-status')).toBe('warn');
      expect(row.textContent || '').toContain('демо-значения по умолчанию');
      expect(row.textContent || '').not.toContain('полностью');
    },
    TEST_TIMEOUT,
  );

  it(
    'импорт плана без userWorkMaxKeys с seed-ПМ → warn; с не-seed ПМ → ok',
    async () => {
      localStorage.setItem(PLAN_KEY, JSON.stringify(makePlan('weightlifting', { id: 'old-wl-seed-13' })));
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'export', mode: 'weightlifting' }));
      const seedImported = buildStrengthSportPlan({
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 2,
        daysPerWeek: 3,
        bodyweight: 82,
        sex: 'male',
        workMax: { ...SS_DEMO_WORKMAX_SEEDS },
      } as any) as any;
      seedImported.id = 'imported-seed-13';
      if (seedImported.inputSnapshot) delete seedImported.inputSnapshot.userWorkMaxKeys;
      expect(seedImported.inputSnapshot?.userWorkMaxKeys).toBeUndefined();

      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'export');
      await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });
      const fileInput = container.querySelector('[data-import-plan]') as HTMLInputElement;
      expect(fileInput).toBeTruthy();
      fireEvent.change(fileInput, {
        target: { files: [testFile('seed-wm.json', exportPlanJson(seedImported))] },
      });
      await waitFor(
        () => {
          expect(JSON.parse(localStorage.getItem(PLAN_KEY) || '{}').id).toBe('imported-seed-13');
        },
        { timeout: 8000 },
      );
      await openStep(container, 'split');
      const row = container.querySelector('[data-ss="readiness-workmax"]') as HTMLElement | null;
      expect(row).toBeTruthy();
      expect(row!.getAttribute('data-status')).toBe('warn');
      expect(row!.textContent || '').toContain('демо-значения по умолчанию');
      expect(row!.textContent || '').not.toContain('полностью');

      // Импорт не-seed ПМ без поля userWorkMaxKeys — fallback считает ключи пользовательскими.
      const nonSeed = makePlan('weightlifting', { id: 'imported-nonseed-13' });
      expect((nonSeed as any).inputSnapshot?.userWorkMaxKeys).toBeUndefined();
      await openStep(container, 'export');
      await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });
      const fileInput2 = container.querySelector('[data-import-plan]') as HTMLInputElement;
      fireEvent.change(fileInput2, {
        target: { files: [testFile('nonseed-wm.json', exportPlanJson(nonSeed as any))] },
      });
      await waitFor(
        () => {
          expect(JSON.parse(localStorage.getItem(PLAN_KEY) || '{}').id).toBe('imported-nonseed-13');
        },
        { timeout: 8000 },
      );
      await openStep(container, 'split');
      const row2 = container.querySelector('[data-ss="readiness-workmax"]') as HTMLElement | null;
      expect(row2).toBeTruthy();
      expect(row2!.getAttribute('data-status')).toBe('ok');
      expect(row2!.textContent || '').toContain('ПМ заданы полностью (6/6)');
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 13 (fix): taperWeeks из черновика/снапшота клампится к 0..2', () => {
  it(
    'draft taperWeeks:3 → селект «2 недели», в план уходит 2',
    async () => {
      localStorage.setItem(
        SS_WIZARD_DRAFT_KEY,
        serializeSsWizardDraft({ step: 'athlete', mode: 'weightlifting', goal: 'peaking', taperWeeks: 3 }),
      );
      const { container } = render(<StrengthSportConstructor />);
      const taperBtn = screen.getByRole('button', { name: 'Тапер' });
      expect(taperBtn.textContent || '').toContain('2 недели');
      expect(taperBtn.textContent || '').not.toContain('Выбрать');
      await openStep(container, 'split');
      fireEvent.click(container.querySelector('[data-ss="build"]') as HTMLButtonElement);
      await screen.findByText('Сводка плана', {}, { timeout: 15000 });
      const saved = JSON.parse(localStorage.getItem(PLAN_KEY) || '{}');
      expect(saved.inputSnapshot?.taperWeeks).toBe(2);
    },
    TEST_TIMEOUT,
  );

  it(
    'снапшот плана taperWeeks:3 → селект «2 недели» после загрузки',
    async () => {
      const plan = makePlan('weightlifting', { id: 'taper-3-13' });
      plan.inputSnapshot = { ...(plan.inputSnapshot || {}), goal: 'peaking', taperWeeks: 3 };
      localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
      localStorage.setItem(SS_WIZARD_DRAFT_KEY, serializeSsWizardDraft({ step: 'athlete', mode: 'weightlifting' }));
      const { container } = render(<StrengthSportConstructor />);
      await openStep(container, 'athlete');
      const taperBtn = screen.getByRole('button', { name: 'Тапер' });
      expect(taperBtn.textContent || '').toContain('2 недели');
      expect(taperBtn.textContent || '').not.toContain('Выбрать');
    },
    TEST_TIMEOUT,
  );
});

describe('Волна 13: таймеры сообщений', () => {
  it('source-guard: один ref таймера в Constructor и хуке, без сырых setTimeout(() => setMsg', () => {
    expect(CTOR_SRC).toContain('msgTimerRef');
    expect(CTOR_SRC).not.toContain('msgTimersRef');
    expect(CTOR_SRC).not.toContain("setTimeout(() => setMsg('')");
    expect(CTOR_SRC).toContain('clearTimeout(msgTimerRef.current)');
    const hookSrc = readFileSync(resolve(DIR, 'useStrengthSportWizard.ts'), 'utf8');
    expect(hookSrc).not.toContain("setTimeout(() => setMsg('')");
    expect(hookSrc).toContain('msgTimerRef');
    expect(hookSrc).toContain('clearTimeout(msgTimerRef.current)');
  });
});
