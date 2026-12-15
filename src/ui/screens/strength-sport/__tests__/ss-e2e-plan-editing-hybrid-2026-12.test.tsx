/**
 * ss-e2e-plan-editing-hybrid-2026-12.test.tsx — fixture-heavy e2e интерактивного
 * редактирования плана ТА/стронг через UI и гибридного режима.
 *
 * Покрывает:
 * 1) правку упражнения (вес/повторы/RIR) первого упражнения → сохранение в
 *    localStorage → ремаунт из хранилища и восстановление значений в UI;
 * 2) правку сета (`[data-ss="set-row"]`) → workSets[0] и пересчёт агрегатов недели
 *    (totalSets/totalTonnage) без поломки рендера плана;
 * 3) перемещение упражнения кнопкой «Ниже» → порядок в сессии меняется, сохраняется
 *    и переживает ремаунт;
 * 4) сворачивание/разворачивание дня и недели: упражнения скрываются и возвращаются;
 * 5) переключение режима на «Гибрид» → сборка hybrid-плана: mode=hybrid, заголовок
 *    «Методика тренинга ТА и стронга», строка `methodology-strongman`, why упражнений;
 * 6) печать (window.open + document.write/print): HTML методики и «Зачем в плане»,
 *    для гибрида — «Стронг-ивенты», для ТА — без стронг-строки.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { loadStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-storage';

const PLAN_KEY = 'he_strength_sport_plan_v1';
const TEST_TIMEOUT = 30000;

// Оригинал браузерного API: тесты печати подменяют window.open и обязаны вернуть назад.
const origOpen = window.open;

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  window.open = origOpen;
});

function clickStep(container: HTMLElement, id: string) {
  const btn = container.querySelector(`[data-ss="steps"] button[data-step="${id}"]`) as HTMLButtonElement | null;
  if (!btn) throw new Error(`нет пилюли шага ${id}`);
  if (btn.disabled) throw new Error(`пилюля шага ${id} заблокирована`);
  fireEvent.click(btn);
}

function advanceToSplit() {
  fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
  fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
  fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
}

async function selectGeneralCycle(container: HTMLElement) {
  fireEvent.click(screen.getByLabelText('Цикл'));
  const dialog = await screen.findByRole('dialog', { name: 'Цикл' }, { timeout: 5000 });
  fireEvent.click(within(dialog).getByText(/общая база/));
  await waitFor(() => expect(container.textContent).toContain('Дословно'), { timeout: 5000 });
}

async function buildGeneralPlan() {
  const view = render(<StrengthSportConstructor />);
  advanceToSplit();
  await selectGeneralCycle(view.container);
  fireEvent.click(screen.getByText(/Собрать план/));
  await screen.findByText('Сводка плана', {}, { timeout: 15000 });
  await waitFor(() => expect(loadStrengthSportPlan()?.patternId).toBe('cycle:ss-ta-general-8'), { timeout: 5000 });
  return view;
}

async function switchToHybrid(container: HTMLElement) {
  fireEvent.click(screen.getByLabelText('Режим'));
  const dialog = await screen.findByRole('dialog', { name: 'Режим' }, { timeout: 5000 });
  fireEvent.click(within(dialog).getByText(/Гибрид/));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Режим' })).toBeNull(), { timeout: 5000 });
  await waitFor(() => expect(container.textContent).toContain('🔀 Гибрид — PRO'), { timeout: 5000 });
}

async function buildHybridPlan() {
  const view = render(<StrengthSportConstructor />);
  await switchToHybrid(view.container);
  advanceToSplit();
  fireEvent.click(screen.getByText(/Собрать план/));
  await screen.findByText('Сводка плана', {}, { timeout: 15000 });
  await waitFor(() => expect(loadStrengthSportPlan()?.mode).toBe('hybrid'), { timeout: 5000 });
  return view;
}

async function remountAndOpenPlan(unmount: () => void, patternId = 'cycle:ss-ta-general-8') {
  unmount();
  const second = render(<StrengthSportConstructor />);
  await waitFor(
    () => expect(second.container.querySelector('[data-ss="hero"]')?.textContent || '').toContain(patternId),
    { timeout: 8000 },
  );
  await waitFor(
    () => {
      const btn = second.container.querySelector(
        '[data-ss="steps"] button[data-step="plan"]',
      ) as HTMLButtonElement | null;
      expect(btn).toBeTruthy();
      expect(btn!.disabled).toBe(false);
    },
    { timeout: 5000 },
  );
  clickStep(second.container, 'plan');
  await screen.findByText('Сводка плана', {}, { timeout: 8000 });
  return second;
}

function firstExerciseCard(container: HTMLElement): HTMLElement {
  const card = container.querySelector('[data-ss="exercise"]') as HTMLElement | null;
  if (!card) throw new Error('в плане нет карточки упражнения [data-ss="exercise"]');
  return card;
}

function findButtonByText(root: HTMLElement, re: RegExp): HTMLButtonElement {
  const btn = Array.from(root.querySelectorAll('button')).find((b) => re.test(b.textContent || ''));
  if (!btn) throw new Error(`не найдена кнопка по тексту ${re}`);
  return btn as HTMLButtonElement;
}

async function goToExportFromPlan(): Promise<HTMLElement> {
  const toQuality = await screen.findByText(/Далее → 6 Качество/, {}, { timeout: 10000 });
  fireEvent.click(toQuality);
  const toExport = await screen.findByText(/Далее → 📤 Экспорт/, {}, { timeout: 8000 });
  fireEvent.click(toExport);
  const titleEl = await screen.findByText('Экспорт и шаринг', {}, { timeout: 8000 });
  const exportCard = titleEl.closest('section') as HTMLElement | null;
  if (!exportCard) throw new Error('не найден блок «Экспорт и шаринг»');
  // «✦ План собран» авто-снимается таймером сборки (~2.2 с) — дожидаемся,
  // чтобы тост сборки не перетёр тост печати в момент проверки.
  await waitFor(() => expect(document.querySelector('[data-ss="msg"]')).toBeNull(), { timeout: 10000 });
  return exportCard;
}

function mockPrintOpen() {
  const write = vi.fn();
  const close = vi.fn();
  const print = vi.fn();
  const fakeWin = { document: { write, close }, print };
  const openSpy = vi.fn().mockReturnValue(fakeWin);
  window.open = openSpy as any;
  return { openSpy, write, close, print };
}

describe('SS e2e: правка упражнения через UI → сохранение → ремаунт', () => {
  it(
    'вес/повторы/RIR первого упражнения пишутся в план и восстанавливаются после unmount + render',
    async () => {
      const { container, unmount } = await buildGeneralPlan();
      const before = loadStrengthSportPlan();
      expect(before).not.toBeNull();
      const sessionBefore = before!.weeksData[0].sessions[0];
      expect(sessionBefore.exercises.length).toBeGreaterThanOrEqual(2);
      const exBefore = sessionBefore.exercises[0];
      const exName = exBefore.name;
      expect(container.querySelectorAll('[data-ss="exercise"]').length).toBeGreaterThan(0);

      const card = firstExerciseCard(container);
      const weightInput = within(card).getByLabelText(`Вес: ${exName}`) as HTMLInputElement;
      const repsInput = within(card).getByLabelText(`Повторы: ${exName}`) as HTMLInputElement;
      const rirInput = within(card).getByLabelText(`RIR: ${exName}`) as HTMLInputElement;

      fireEvent.change(weightInput, { target: { value: '77.5' } });
      fireEvent.change(repsInput, { target: { value: '5' } });
      fireEvent.change(rirInput, { target: { value: '1' } });

      // UI сразу отражает правку.
      const cardNow = firstExerciseCard(container);
      expect((within(cardNow).getByLabelText(`Вес: ${exName}`) as HTMLInputElement).value).toBe('77.5');
      expect((within(cardNow).getByLabelText(`Повторы: ${exName}`) as HTMLInputElement).value).toBe('5');
      expect((within(cardNow).getByLabelText(`RIR: ${exName}`) as HTMLInputElement).value).toBe('1');

      await waitFor(
        () => {
          const raw = localStorage.getItem(PLAN_KEY);
          expect(raw).toBeTruthy();
          const saved = JSON.parse(raw!);
          const ex = saved.weeksData[0].sessions[0].exercises[0];
          expect(ex.id).toBe(exBefore.id);
          expect(ex.weight).toBe(77.5);
          expect(ex.reps).toBe('5');
          expect(ex.rir).toBe(1);
          expect(Array.isArray(ex.workSets)).toBe(true);
          expect(ex.workSets.length).toBeGreaterThan(0);
          for (const ws of ex.workSets) {
            expect(ws.weight).toBe(77.5);
            expect(ws.reps).toBe(5);
            expect(ws.rir).toBe(1);
          }
        },
        { timeout: 5000 },
      );

      const loaded = loadStrengthSportPlan();
      expect(loaded).not.toBeNull();
      const exLoaded = loaded!.weeksData[0].sessions[0].exercises[0];
      expect(exLoaded.id).toBe(exBefore.id);
      expect(exLoaded.weight).toBe(77.5);
      expect(exLoaded.reps).toBe('5');
      expect(exLoaded.rir).toBe(1);

      // UI-бейджи карточки обновились.
      const cardBadges = firstExerciseCard(container);
      expect(cardBadges.textContent).toContain('77.5 кг');
      expect(cardBadges.textContent).toContain('RIR 1');
      expect(cardBadges.textContent).toContain(`${exLoaded.sets}×5`);

      // Ремаунт: план и правка восстановлены из хранилища (шаг «План» открываем пилюлей).
      const second = await remountAndOpenPlan(unmount);
      const loadedAfter = loadStrengthSportPlan();
      expect(loadedAfter).not.toBeNull();
      const exAfter = loadedAfter!.weeksData[0].sessions[0].exercises[0];
      expect(exAfter.id).toBe(exBefore.id);
      expect(exAfter.weight).toBe(77.5);
      expect(exAfter.reps).toBe('5');
      expect(exAfter.rir).toBe(1);

      const restoredCard = firstExerciseCard(second.container);
      expect((within(restoredCard).getByLabelText(`Вес: ${exName}`) as HTMLInputElement).value).toBe('77.5');
      expect((within(restoredCard).getByLabelText(`Повторы: ${exName}`) as HTMLInputElement).value).toBe('5');
      expect((within(restoredCard).getByLabelText(`RIR: ${exName}`) as HTMLInputElement).value).toBe('1');
      expect(restoredCard.textContent).toContain('77.5 кг');
      expect(restoredCard.textContent).toContain('RIR 1');
    },
    TEST_TIMEOUT,
  );
});

describe('SS e2e: правка сета через UI → workSets и агрегаты недели', () => {
  it(
    'изменение «Подход 1 вес/повторы» пишется в workSets[0] и пересчитывает тоннаж недели',
    async () => {
      const { container } = await buildGeneralPlan();
      const before = loadStrengthSportPlan();
      expect(before).not.toBeNull();
      const exBefore = before!.weeksData[0].sessions[0].exercises[0];
      const tonnageBefore = before!.weeksData[0].totalTonnage ?? 0;

      const card = firstExerciseCard(container);
      const row = card.querySelector('[data-ss="set-row"]') as HTMLElement | null;
      expect(row).toBeTruthy();
      const weightInput = within(row!).getByLabelText('Подход 1 вес') as HTMLInputElement;
      const repsInput = within(row!).getByLabelText('Подход 1 повторы') as HTMLInputElement;

      fireEvent.change(weightInput, { target: { value: '66.5' } });
      fireEvent.change(repsInput, { target: { value: '4' } });

      await waitFor(
        () => {
          const saved = loadStrengthSportPlan();
          expect(saved).not.toBeNull();
          const ex = saved!.weeksData[0].sessions[0].exercises[0];
          expect(ex.id).toBe(exBefore.id);
          expect(ex.workSets[0].weight).toBe(66.5);
          expect(ex.workSets[0].reps).toBe(4);
        },
        { timeout: 5000 },
      );

      const saved = loadStrengthSportPlan();
      expect(saved).not.toBeNull();
      const week = saved!.weeksData[0];
      const ex = week.sessions[0].exercises[0];

      // ex.weight — максимум рабочих подходов; sets синхронизирован с workSets.
      const maxWeight = Math.max(...ex.workSets.map((s) => Number(s.weight)));
      expect(ex.weight).toBe(maxWeight);
      expect(ex.sets).toBe(ex.workSets.length);

      // Недельные агрегаты пересчитаны из фактических workSets.
      const expectedSets = week.sessions.reduce(
        (a, s) => a + s.exercises.reduce((x, e) => x + (Number(e.sets) || 0), 0),
        0,
      );
      const expectedTonnage = week.sessions.reduce(
        (a, s) =>
          a +
          s.exercises.reduce(
            (x, e) =>
              x +
              e.workSets.reduce((q, w) => {
                const wt = Number(w.weight);
                const rp = Number(w.reps);
                return q + (Number.isFinite(wt) && Number.isFinite(rp) && wt > 0 && rp > 0 ? wt * rp : 0);
              }, 0),
            0,
          ),
        0,
      );
      expect(week.totalSets).toBe(expectedSets);
      expect(week.totalTonnage).toBeCloseTo(expectedTonnage, 5);
      expect(week.totalTonnage).not.toBe(tonnageBefore);

      // UI: строка сета обновилась, план и сводка рендерятся, тоннаж в StatTile согласован.
      const rowAfter = firstExerciseCard(container).querySelector('[data-ss="set-row"]') as HTMLElement | null;
      expect(rowAfter).toBeTruthy();
      expect((within(rowAfter!).getByLabelText('Подход 1 вес') as HTMLInputElement).value).toBe('66.5');
      expect((within(rowAfter!).getByLabelText('Подход 1 повторы') as HTMLInputElement).value).toBe('4');
      expect(screen.getByText('Сводка плана')).toBeTruthy();
      expect(container.querySelectorAll('[data-ss="exercise"]').length).toBeGreaterThan(0);
      const totalTonnageT = Math.round(saved!.weeksData.reduce((a, w) => a + (w.totalTonnage || 0), 0) / 1000);
      const tonnageTile = screen.getByText('Тоннаж').closest('.kit-stat');
      expect(tonnageTile?.textContent || '').toContain(`${totalTonnageT}т`);
    },
    TEST_TIMEOUT,
  );
});

describe('SS e2e: перемещение упражнения кнопкой «Ниже» → сохранение → ремаунт', () => {
  it(
    'порядок упражнений в сессии меняется в плане и UI, после ремаунта сохраняется',
    async () => {
      const { container, unmount } = await buildGeneralPlan();
      const before = loadStrengthSportPlan();
      expect(before).not.toBeNull();
      const sessionBefore = before!.weeksData[0].sessions[0];
      expect(sessionBefore.exercises.length).toBeGreaterThanOrEqual(2);
      const orderBefore = sessionBefore.exercises.map((e) => `${e.id}|${e.name}`);
      const firstEx = sessionBefore.exercises[0];
      const secondEx = sessionBefore.exercises[1];
      const expectedOrder = [
        `${secondEx.id}|${secondEx.name}`,
        `${firstEx.id}|${firstEx.name}`,
        ...orderBefore.slice(2),
      ];

      const cardsBefore = container.querySelectorAll('[data-ss="exercise"]');
      expect(cardsBefore.length).toBeGreaterThanOrEqual(2);
      expect(cardsBefore[0].textContent).toContain(firstEx.name);
      expect(cardsBefore[1].textContent).toContain(secondEx.name);

      fireEvent.click(within(cardsBefore[0] as HTMLElement).getByLabelText(`Ниже: ${firstEx.name}`));

      await waitFor(
        () => {
          const saved = loadStrengthSportPlan();
          expect(saved).not.toBeNull();
          const order = saved!.weeksData[0].sessions[0].exercises.map((e) => `${e.id}|${e.name}`);
          expect(order).toEqual(expectedOrder);
          const cards = container.querySelectorAll('[data-ss="exercise"]');
          expect(cards[0]?.textContent || '').toContain(secondEx.name);
          expect(cards[1]?.textContent || '').toContain(firstEx.name);
        },
        { timeout: 5000 },
      );

      const cardsAfter = container.querySelectorAll('[data-ss="exercise"]');
      expect(within(cardsAfter[0] as HTMLElement).getByLabelText(`Вес: ${secondEx.name}`)).toBeTruthy();
      expect(within(cardsAfter[1] as HTMLElement).getByLabelText(`Вес: ${firstEx.name}`)).toBeTruthy();

      const second = await remountAndOpenPlan(unmount);
      const restored = loadStrengthSportPlan();
      expect(restored).not.toBeNull();
      expect(restored!.weeksData[0].sessions[0].exercises.map((e) => `${e.id}|${e.name}`)).toEqual(expectedOrder);
      const cardsRestored = second.container.querySelectorAll('[data-ss="exercise"]');
      expect(cardsRestored.length).toBeGreaterThanOrEqual(2);
      expect(cardsRestored[0].textContent).toContain(secondEx.name);
      expect(cardsRestored[1].textContent).toContain(firstEx.name);

      // Обратное перемещение «Выше» возвращает исходный порядок.
      fireEvent.click(within(cardsRestored[1] as HTMLElement).getByLabelText(`Выше: ${firstEx.name}`));
      await waitFor(
        () => {
          const saved = loadStrengthSportPlan();
          expect(saved).not.toBeNull();
          expect(saved!.weeksData[0].sessions[0].exercises.map((e) => `${e.id}|${e.name}`)).toEqual(orderBefore);
          const cards = second.container.querySelectorAll('[data-ss="exercise"]');
          expect(cards[0]?.textContent || '').toContain(firstEx.name);
        },
        { timeout: 5000 },
      );
    },
    TEST_TIMEOUT,
  );
});

describe('SS e2e: сворачивание/разворачивание дня и недели', () => {
  it(
    'клик по заголовку дня/недели скрывает упражнения и возвращает их обратно',
    async () => {
      const { container } = await buildGeneralPlan();
      const plan = loadStrengthSportPlan();
      expect(plan).not.toBeNull();
      const week1 = plan!.weeksData[0];
      const day1 = week1.sessions[0];
      const day2 = week1.sessions[1];
      const totalWeekExercises = week1.sessions.reduce((a, s) => a + s.exercises.length, 0);
      expect(totalWeekExercises).toBeGreaterThan(day1.exercises.length);

      const weekEl = container.querySelector('[data-ss="week"]') as HTMLElement | null;
      expect(weekEl).toBeTruthy();
      expect(container.querySelectorAll('[data-ss="exercise"]').length).toBe(totalWeekExercises);

      const weekHead = findButtonByText(weekEl!, /Неделя 1\s*·/);
      expect(weekHead.getAttribute('aria-expanded')).toBe('true');
      const dayHead = findButtonByText(weekEl!, /День 1\s*·/);
      expect(dayHead.getAttribute('aria-expanded')).toBe('true');

      // Карточка дня — родитель кнопки-заголовка дня; имена могут повторяться
      // в разных днях недели (например, «Рывок классический» в днях 1 и 5).
      const day1Card = dayHead.parentElement as HTMLElement;
      const day2Head = findButtonByText(weekEl!, /День 2\s*·/);
      const day2Card = day2Head.parentElement as HTMLElement;
      const day1ExName = day1.exercises[0].name;
      const day2ExName = day2.exercises[0].name;
      expect(within(day1Card).queryAllByLabelText(`Вес: ${day1ExName}`).length).toBe(1);
      expect(within(day2Card).queryAllByLabelText(`Вес: ${day2ExName}`).length).toBe(1);

      // Свернуть день 1: упражнения дня 1 скрыты, соседний день на месте.
      fireEvent.click(dayHead);
      expect(dayHead.getAttribute('aria-expanded')).toBe('false');
      expect(container.querySelectorAll('[data-ss="exercise"]').length).toBe(
        totalWeekExercises - day1.exercises.length,
      );
      expect(within(day1Card).queryAllByLabelText(`Вес: ${day1ExName}`).length).toBe(0);
      expect(within(day2Card).queryAllByLabelText(`Вес: ${day2ExName}`).length).toBe(1);

      // Развернуть день 1: всё вернулось.
      fireEvent.click(dayHead);
      expect(dayHead.getAttribute('aria-expanded')).toBe('true');
      expect(container.querySelectorAll('[data-ss="exercise"]').length).toBe(totalWeekExercises);
      expect(within(day1Card).queryAllByLabelText(`Вес: ${day1ExName}`).length).toBe(1);

      // Свернуть неделю 1: все упражнения недели скрыты (другие недели свёрнуты по умолчанию).
      fireEvent.click(weekHead);
      expect(weekHead.getAttribute('aria-expanded')).toBe('false');
      expect(container.querySelectorAll('[data-ss="exercise"]').length).toBe(0);
      expect(within(weekEl!).queryAllByLabelText(`Вес: ${day1ExName}`).length).toBe(0);

      // Развернуть неделю 1: упражнения вернулись.
      fireEvent.click(weekHead);
      expect(weekHead.getAttribute('aria-expanded')).toBe('true');
      expect(container.querySelectorAll('[data-ss="exercise"]').length).toBe(totalWeekExercises);
      const weekElAfter = container.querySelector('[data-ss="week"]') as HTMLElement;
      const day1HeadAfter = findButtonByText(weekElAfter, /День 1\s*·/);
      const day1CardAfter = day1HeadAfter.parentElement as HTMLElement;
      expect(within(day1CardAfter).queryAllByLabelText(`Вес: ${day1ExName}`).length).toBe(1);
    },
    TEST_TIMEOUT,
  );
});

describe('SS e2e: гибридный режим — сборка плана и методика', () => {
  it(
    'переключение на «Гибрид» собирает hybrid-план с методикой ТА+стронга, стронг-строкой и why упражнений',
    async () => {
      const { container } = await buildHybridPlan();
      const plan = loadStrengthSportPlan();
      expect(plan).not.toBeNull();
      expect(plan!.mode).toBe('hybrid');
      expect(plan!.patternId).toBeTruthy();

      const exCount = plan!.weeksData.reduce((a, w) => a + w.sessions.reduce((x, s) => x + s.exercises.length, 0), 0);
      expect(exCount).toBeGreaterThan(0);

      // Заголовок и карточка методики гибрида.
      expect(container.textContent).toContain('Методика тренинга ТА и стронга');
      const methodology = container.querySelector('[data-ss="methodology"]') as HTMLElement | null;
      expect(methodology).toBeTruthy();
      const strongRow = methodology!.querySelector('[data-ss="methodology-strongman"]') as HTMLElement | null;
      expect(strongRow).toBeTruthy();
      expect(strongRow!.textContent).toContain('Стронг-ивенты');

      // why упражнений в гибридном плане отрисован.
      const whys = container.querySelectorAll('[data-ss="ex-why-short"], [data-ss="ex-why"]');
      expect(whys.length).toBeGreaterThan(0);

      // В гибридном режиме UI плана реально отрисован и заголовок конструктора — гибридный.
      expect(container.textContent).toContain('🔀 Гибрид — PRO');
      expect(container.querySelectorAll('[data-ss="exercise"]').length).toBeGreaterThan(0);
    },
    TEST_TIMEOUT,
  );
});

describe('SS e2e: печать плана — гибрид и ТА', () => {
  it(
    'печать hybrid-плана: HTML содержит методику, «Зачем в плане» и «Стронг-ивенты»',
    async () => {
      const { container } = await buildHybridPlan();
      const exportCard = await goToExportFromPlan();
      const { openSpy, write, close, print } = mockPrintOpen();

      fireEvent.click(within(exportCard).getByText(/Печать/));
      expect(openSpy).toHaveBeenCalledTimes(1);
      expect(openSpy.mock.calls[0][0]).toBe('');
      expect(openSpy.mock.calls[0][1]).toBe('_blank');
      expect(write).toHaveBeenCalledTimes(1);
      const printed = String(write.mock.calls[0][0]);
      expect(printed).toContain('Методика тренинга');
      expect(printed).toContain('Зачем в плане');
      expect(printed).toContain('Стронг-ивенты');
      expect(close).toHaveBeenCalledTimes(1);
      expect(print).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain('Печать'));
    },
    TEST_TIMEOUT,
  );

  it(
    'печать ТА-плана: HTML содержит «Методику тренинга» и «Зачем в плане», без стронг-строки',
    async () => {
      const { container } = await buildGeneralPlan();
      const exportCard = await goToExportFromPlan();
      const { openSpy, write, close, print } = mockPrintOpen();

      fireEvent.click(within(exportCard).getByText(/Печать/));
      expect(openSpy).toHaveBeenCalledTimes(1);
      expect(openSpy.mock.calls[0][0]).toBe('');
      expect(openSpy.mock.calls[0][1]).toBe('_blank');
      expect(write).toHaveBeenCalledTimes(1);
      const printed = String(write.mock.calls[0][0]);
      expect(printed).toContain('Методика тренинга');
      expect(printed).toContain('Зачем в плане');
      expect(printed).not.toContain('Стронг-ивенты');
      expect(printed).toContain('cycle:ss-ta-general-8');
      expect(close).toHaveBeenCalledTimes(1);
      expect(print).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(container.querySelector('[data-ss="msg"]')?.textContent || '').toContain('Печать'));
    },
    TEST_TIMEOUT,
  );
});
