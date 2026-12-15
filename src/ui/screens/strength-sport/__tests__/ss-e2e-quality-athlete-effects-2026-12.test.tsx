/**
 * ss-e2e-quality-athlete-effects-2026-12.test.tsx — сквозной fixture-heavy e2e
 * шага «Качество» и влияния профиля атлета на собираемый план ТА:
 *
 * 1) слабые точки: 2 чипа активны, 3-й не добавляется (кап 2), после пересборки
 *    id попадают в inputSnapshot.weakPoints, а в rationale — строка «Слабые лифты…»;
 * 2) оборудование: выбор чипов («Штанга», «Гантели») сохраняется в состоянии и
 *    inputSnapshot.equipment, план собирается без падения;
 * 3) травма «колено»: тост/баннер «Щадящий», injuries в inputSnapshot и
 *    комментарий «Щадящий режим: снижен вес, +RIR» у затронутых упражнений;
 * 4) чек-ин недели: низкие диапазоны → подсказка делода + «Включить сейчас»,
 *    сохранение в he_ss_checkin_v1 и восстановление после ремаунта;
 * 5) профиль «женщина, 47 лет»: sex/age в inputSnapshot, rationale женского
 *    модуля и Masters 45-49, карточки аудита в плане;
 * 6) дата пика в окне дат-тейпера: rationale тейпера ТА и taper:true у
 *    последней недели (недели 2, дата старта/пика — относительно new Date()).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { EQUIP_RU } from '../StrengthUI';
import { WL_WEAKPOINT_LABELS } from '../../../../engines/strength-sport/strength-sport-weakpoint';
import { SS_CHECKIN_KEY, loadCheckins } from '../../../../engines/strength-sport/strength-sport-planner-pro.engine';
import { loadStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-storage';
import { localIsoDate, localIsoDateOffset, mondayOfIso } from '../../../../core/local-date';

const PLAN_KEY = 'he_strength_sport_plan_v1';
const TEST_TIMEOUT = 30000;

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function toastText(container: HTMLElement): string {
  return container.querySelector('[data-ss="msg"]')?.textContent || '';
}

function clickStep(container: HTMLElement, id: string) {
  const btn = container.querySelector(`[data-ss="steps"] button[data-step="${id}"]`) as HTMLButtonElement | null;
  if (!btn) throw new Error(`нет пилюли шага ${id}`);
  fireEvent.click(btn);
}

function advanceToSplit() {
  fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
  fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
  fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
}

async function buildFromSplit(container: HTMLElement, prevId?: string | null) {
  fireEvent.click(screen.getByText(/Собрать план/));
  await screen.findByText('Сводка плана', {}, { timeout: 15000 });
  await waitFor(
    () => {
      const p = loadStrengthSportPlan();
      expect(p).not.toBeNull();
      if (prevId) expect(p!.id).not.toBe(prevId);
    },
    { timeout: 10000 },
  );
  return loadStrengthSportPlan()!;
}

function sectionByTitle(container: HTMLElement, title: string) {
  const titleEl = within(container).getByText(title, { selector: 'div' });
  const section = titleEl.closest('section') as HTMLElement | null;
  if (!section) throw new Error(`не найдена секция «${title}»`);
  const head = section.querySelector('button.ss-sec-head') as HTMLButtonElement | null;
  return { section, head };
}

function openCard(container: HTMLElement, title: string): HTMLElement {
  const { section, head } = sectionByTitle(container, title);
  if (!head) throw new Error(`секция «${title}» не collapsible`);
  if (head.getAttribute('aria-expanded') !== 'true') fireEvent.click(head);
  expect(head.getAttribute('aria-expanded')).toBe('true');
  return section;
}

describe('SS e2e: шаг «Качество» — слабые точки', () => {
  it(
    '2 чипа активны, 3-й не добавляется (кап 2), после пересборки — snapshot + rationale',
    async () => {
      const { container } = render(<StrengthSportConstructor />);
      advanceToSplit();
      const first = await buildFromSplit(container);

      clickStep(container, 'quality');
      await screen.findByText('Слабые точки', { selector: 'div' });

      const wpKeys = Object.keys(WL_WEAKPOINT_LABELS) as Array<keyof typeof WL_WEAKPOINT_LABELS>;
      // UI рисует первые 8 фаз; берём реальные подписи из WL_WEAKPOINT_LABELS.
      const wpA = wpKeys[1]; // snatch_mid
      const wpB = wpKeys[6]; // clean_mid
      const wpC = wpKeys[0]; // snatch_off_floor — третий, должен быть отвергнут капом
      const labelA = WL_WEAKPOINT_LABELS[wpA];
      const labelB = WL_WEAKPOINT_LABELS[wpB];
      const labelC = WL_WEAKPOINT_LABELS[wpC];

      const weakSection = sectionByTitle(container, 'Слабые точки').section;
      const chipA = within(weakSection).getByRole('button', { name: labelA });
      const chipB = within(weakSection).getByRole('button', { name: labelB });
      const chipC = within(weakSection).getByRole('button', { name: labelC });

      expect(chipA.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(chipA);
      expect(chipA.getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(chipB);
      expect(chipB.getAttribute('aria-pressed')).toBe('true');
      expect(weakSection.querySelectorAll('button[data-active="true"]').length).toBe(2);
      // summary несворачиваемой карточки реально виден в UI (раньше терялся)
      expect(weakSection.textContent).toContain('Выбрано: 2/2');

      // Кап 2: третий чип не добавляется.
      fireEvent.click(chipC);
      expect(chipC.getAttribute('aria-pressed')).toBe('false');
      expect(chipC.getAttribute('data-active')).toBe('false');
      expect(weakSection.querySelectorAll('button[data-active="true"]').length).toBe(2);
      expect(weakSection.textContent).toContain('Объём ×1.15 на выбранные зоны');

      clickStep(container, 'split');
      const stored = await buildFromSplit(container, first.id);
      expect(stored.id).not.toBe(first.id);

      const raw = localStorage.getItem(PLAN_KEY);
      expect(raw, 'план должен лежать в localStorage').toBeTruthy();
      const persisted = JSON.parse(raw!);
      expect(persisted.inputSnapshot?.weakPoints).toEqual([wpA, wpB]);
      expect(persisted.rationale).toContain(`Слабые лифты: ${wpA}, ${wpB} → объём ×1.15 на целевые`);
      expect(persisted.weeksData.length).toBeGreaterThan(0);

      // В UI плана выбор не теряется: карточка «Слабые точки» снова показывает 2 активных чипа.
      clickStep(container, 'quality');
      const weakAgain = sectionByTitle(container, 'Слабые точки').section;
      expect(within(weakAgain).getByRole('button', { name: labelA }).getAttribute('aria-pressed')).toBe('true');
      expect(within(weakAgain).getByRole('button', { name: labelB }).getAttribute('aria-pressed')).toBe('true');
      expect(weakAgain.querySelectorAll('button[data-active="true"]').length).toBe(2);
      expect(weakAgain.textContent).toContain('Выбрано: 2/2');
    },
    TEST_TIMEOUT,
  );
});

describe('SS e2e: шаг «Качество» — оборудование', () => {
  it(
    'выбор «Штанга» + «Гантели» доходит до inputSnapshot.equipment, план собирается',
    async () => {
      const { container } = render(<StrengthSportConstructor />);
      advanceToSplit();
      const first = await buildFromSplit(container);
      clickStep(container, 'quality');

      const eqSection = openCard(container, 'Оборудование и здоровье');
      const chipBarbell = within(eqSection).getByRole('button', { name: EQUIP_RU.barbell });
      const chipDumbbell = within(eqSection).getByRole('button', { name: EQUIP_RU.dumbbell });
      expect(chipBarbell.getAttribute('aria-pressed')).toBe('false');
      expect(chipDumbbell.getAttribute('aria-pressed')).toBe('false');

      fireEvent.click(chipBarbell);
      fireEvent.click(chipDumbbell);
      expect(chipBarbell.getAttribute('aria-pressed')).toBe('true');
      expect(chipDumbbell.getAttribute('aria-pressed')).toBe('true');

      // Свёрнутая карточка показывает счётчик выбранного инвентаря.
      const head = eqSection.querySelector('button.ss-sec-head') as HTMLButtonElement;
      fireEvent.click(head);
      expect(head.getAttribute('aria-expanded')).toBe('false');
      expect(head.textContent).toContain('Инвентарь: 2');

      clickStep(container, 'split');
      const stored = await buildFromSplit(container, first.id);
      expect(stored.inputSnapshot?.equipment).toEqual(['barbell', 'dumbbell']);
      expect(stored.weeksData.length).toBeGreaterThan(0);

      // Состояние удержано при возврате на шаг качества.
      clickStep(container, 'quality');
      const eqAgain = openCard(container, 'Оборудование и здоровье');
      expect(within(eqAgain).getByRole('button', { name: EQUIP_RU.barbell }).getAttribute('aria-pressed')).toBe('true');
      expect(within(eqAgain).getByRole('button', { name: EQUIP_RU.dumbbell }).getAttribute('aria-pressed')).toBe(
        'true',
      );
    },
    TEST_TIMEOUT,
  );
});

describe('SS e2e: шаг «Качество» — травма и щадящий режим', () => {
  it(
    '«колено» → баннер/тост «Щадящий», injuries в snapshot и комментарий в плане',
    async () => {
      const { container } = render(<StrengthSportConstructor />);
      advanceToSplit();
      const first = await buildFromSplit(container);
      clickStep(container, 'quality');

      const healthSection = openCard(container, 'Оборудование и здоровье');
      const injInput = within(healthSection).getByPlaceholderText('напр.: колено, плечо') as HTMLInputElement;
      fireEvent.change(injInput, { target: { value: 'колено' } });
      expect(injInput.value).toBe('колено');
      fireEvent.click(within(healthSection).getByRole('button', { name: 'Применить' }));

      await waitFor(() => expect(toastText(container)).toContain('Травмы применены'));
      const healthText = (healthSection.textContent || '').replace(/\s+/g, ' ');
      expect(healthText).toContain('Щадящий');
      expect(healthText).toContain('колено');
      expect(healthText).toContain('вес ×0.6–0.7, RIR+1');

      const head = healthSection.querySelector('button.ss-sec-head') as HTMLButtonElement;
      fireEvent.click(head);
      expect(head.textContent).toContain('Травмы: 1');

      clickStep(container, 'split');
      const stored = await buildFromSplit(container, first.id);
      expect(stored.inputSnapshot?.injuries).toEqual([{ location: 'колено', type: 'joint' }]);
      const hasGentle = stored.weeksData.some((w) =>
        w.sessions.some((s) => s.exercises.some((e) => (e.comment || '').includes('Щадящий режим: снижен вес, +RIR'))),
      );
      expect(hasGentle, 'в плане должен быть комментарий щадящего режима').toBe(true);
    },
    TEST_TIMEOUT,
  );
});

describe('SS e2e: шаг «Качество» — чек-ин недели', () => {
  it(
    'низкие диапазоны → делод-подсказка, сохранение в he_ss_checkin_v1 и восстановление после ремаунта',
    async () => {
      const view = render(<StrengthSportConstructor />);
      advanceToSplit();
      await buildFromSplit(view.container);
      clickStep(view.container, 'quality');

      const checkinSection = openCard(view.container, 'Чек-ин недели');
      const sliders = within(checkinSection).getAllByRole('slider') as HTMLInputElement[];
      expect(sliders.length).toBe(5);
      const low = [1, 2, 1, 2, 1];
      sliders.forEach((inp, i) => fireEvent.change(inp, { target: { value: String(low[i]) } }));

      const checkinText = (checkinSection.textContent || '').replace(/\s+/g, ' ');
      expect(checkinText).toContain('Скор 1.4/5');
      expect(checkinText).toMatch(/делоды 4\/7\/11 включатся/);
      expect(within(checkinSection).getByRole('button', { name: 'Включить сейчас' })).toBeTruthy();

      fireEvent.click(within(checkinSection).getByRole('button', { name: /Сохранить чек-ин/ }));
      await waitFor(() => expect(toastText(view.container)).toContain('Чек-ин сохранён'));

      const raw = localStorage.getItem(SS_CHECKIN_KEY);
      expect(raw, 'чек-ин должен лежать в localStorage').toBeTruthy();
      const saved = loadCheckins();
      expect(saved.length).toBe(1);
      expect(saved[0]).toMatchObject({
        eventFatigue: 1,
        grip: 2,
        back: 1,
        sleep: 2,
        appetite: 1,
      });
      expect(saved[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      view.unmount();

      // Ремаунт: план гидратируется из хранилища, чек-ин — из he_ss_checkin_v1.
      const second = render(<StrengthSportConstructor />);
      await waitFor(
        () => expect(second.container.querySelector('[data-ss="hero"]')?.textContent || '').toContain('План '),
        { timeout: 8000 },
      );
      clickStep(second.container, 'quality');
      const { section: checkinAgain, head } = sectionByTitle(second.container, 'Чек-ин недели');
      expect(head).toBeTruthy();
      expect(head!.getAttribute('aria-expanded')).toBe('false');
      expect(head!.textContent).toContain('1.4/5 · делод?');
      fireEvent.click(head!);
      const slidersAgain = within(checkinAgain).getAllByRole('slider') as HTMLInputElement[];
      expect(slidersAgain.map((s) => s.value)).toEqual(low.map(String));
    },
    TEST_TIMEOUT,
  );
});

describe('SS e2e: профиль атлета — женщина 47 лет (женский модуль + Masters)', () => {
  it(
    'пол/возраст доходят до inputSnapshot, rationale и карточек аудита плана',
    async () => {
      const { container } = render(<StrengthSportConstructor />);
      fireEvent.click(screen.getByText(/Далее → 2 Атлет/));

      const sexBtn = screen.getByLabelText('Пол');
      fireEvent.click(sexBtn);
      const sexDialog = await screen.findByRole('dialog', { name: 'Пол' }, { timeout: 5000 });
      fireEvent.click(within(sexDialog).getByText('Женский'));
      expect(sexBtn.textContent).toContain('Женский');

      const ageBtn = screen.getByLabelText(/^Возраст:/);
      fireEvent.click(ageBtn);
      const ageDialog = await screen.findByRole('dialog', { name: 'Возраст' }, { timeout: 5000 });
      const ageInput = within(ageDialog).getByRole('spinbutton') as HTMLInputElement;
      fireEvent.change(ageInput, { target: { value: '47' } });
      fireEvent.click(within(ageDialog).getByText('OK'));
      expect(ageBtn.getAttribute('aria-label')).toBe('Возраст: 47');

      const athleteText = (container.textContent || '').replace(/\s+/g, ' ');
      expect(athleteText).toContain('Женский скрининг');
      expect(athleteText).toContain('Masters 45-49 · частота ≤4/нед');

      fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
      fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
      const stored = await buildFromSplit(container);

      expect(stored.inputSnapshot?.sex).toBe('female');
      expect(stored.inputSnapshot?.age).toBe(47);
      expect(stored.masters?.ageGroup).toBe('45-49');
      expect(stored.female).toBeTruthy();
      expect(stored.weeksData.length).toBeGreaterThan(0);
      expect(stored.weeksData.some((w) => w.sessions.some((s) => s.exercises.length > 0))).toBe(true);
      expect(stored.rationale.some((r) => r.includes('Женский модуль'))).toBe(true);
      expect(stored.rationale.some((r) => r.includes('Masters 45-49'))).toBe(true);

      // UI плана: сводка + карточки Masters/женского скрининга отрисованы.
      await screen.findByText('Сводка плана', {}, { timeout: 8000 });
      const planText = (container.textContent || '').replace(/\s+/g, ' ');
      expect(planText).toContain('Женский скрининг');
      expect(planText).toContain('Masters 45-49');
    },
    TEST_TIMEOUT,
  );
});

describe('SS e2e: дата пика → тейпер', () => {
  it(
    'дата старта/пика в окне 14 дней → rationale «Тейпер ТА» и taper:true у последней недели',
    async () => {
      const { container } = render(<StrengthSportConstructor />);
      const startMonday = mondayOfIso(localIsoDate()) || localIsoDate();

      // Короткий блок (2 нед), чтобы дата пика в пределах 14-21 дня от сегодня
      // гарантированно попадала в окно дат-тейпера (последняя сессия ≤14 дн до пика).
      const weeksSlider = container.querySelector('[data-ss="weeks-slider"]') as HTMLInputElement;
      expect(weeksSlider).toBeTruthy();
      fireEvent.change(weeksSlider, { target: { value: '2' } });
      expect(weeksSlider.value).toBe('2');

      const startInput = container.querySelector('[data-ss="start-date"]') as HTMLInputElement;
      expect(startInput).toBeTruthy();
      expect(startInput.value).toBe(startMonday);
      fireEvent.change(startInput, { target: { value: startMonday } });
      expect(startInput.value).toBe(startMonday);

      fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
      const compDate = localIsoDateOffset(14);
      const dateLabel = Array.from(container.querySelectorAll('span')).find(
        (s) => (s.textContent || '').trim() === 'Дата пика',
      );
      expect(dateLabel).toBeTruthy();
      const dateInput = dateLabel!.parentElement?.querySelector('input[type="date"]') as HTMLInputElement | null;
      expect(dateInput, 'поле «Дата пика» (competitionDate) должно быть date-input').toBeTruthy();
      fireEvent.change(dateInput!, { target: { value: compDate } });
      expect(dateInput!.value).toBe(compDate);
      // После даты старта/пика появляется селектор «Тапер».
      expect(screen.getByLabelText('Тапер')).toBeTruthy();

      fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
      fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
      const stored = await buildFromSplit(container);

      expect(stored.weeks).toBe(2);
      expect(stored.inputSnapshot?.startDate).toBe(startMonday);
      expect(stored.inputSnapshot?.competitionDate).toBe(compDate);
      expect(stored.rationale.some((r) => r.includes('Тейпер ТА:'))).toBe(true);
      expect(stored.rationale.some((r) => r.includes('Cessation ТА:'))).toBe(true);
      expect(stored.weeksData.length).toBe(2);
      const lastWeek = stored.weeksData[stored.weeksData.length - 1];
      expect(lastWeek.week).toBe(2);
      expect(lastWeek.taper).toBe(true);
      expect(lastWeek.sessions.length).toBeGreaterThan(0);
    },
    TEST_TIMEOUT,
  );
});
