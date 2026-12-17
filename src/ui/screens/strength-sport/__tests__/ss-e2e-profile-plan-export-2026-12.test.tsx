/**
 * ss-e2e-profile-plan-export-2026-12.test.tsx — сквозной fixture-heavy e2e конструктора ТА/стронг:
 * профиль (ПМ) → план → правка → ремаунт из хранилища → экспорт (шаг 7).
 *
 * Покрывает:
 * 1) шаг «Атлет» → собранный план: введённый рабочий максимум доходит до workMax/inputSnapshot
 *    и в localStorage; на плане есть [data-ss="ex-why"] и [data-ss="methodology"];
 * 2) правка веса сета пишется в he_strength_sport_plan_v1 и переживает unmount + render;
 * 3) экспорт: копировать (clipboard), печать (window.open + document.write + print),
 *    дайджест, CSV/XLSX/ICS (Blob + createObjectURL + клик якоря), наличие «В программу»;
 * 4) хранилище настоящее (не заглушка): после ремаунта те же недели/упражнения и отредактированный вес.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor, WM_LABEL_RU } from '../StrengthSportConstructor';
import { loadStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-storage';

const PLAN_KEY = 'he_strength_sport_plan_v1';
const TEST_TIMEOUT = 30000;

// Оригиналы браузерных API: тесты экспорта подменяют их и обязаны вернуть назад.
const origOpen = window.open;
const origCreateObjectURL = URL.createObjectURL;
const origRevokeObjectURL = URL.revokeObjectURL;
const origAnchorClick = HTMLAnchorElement.prototype.click;
const origClipboardDesc = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  // Ручное восстановление: полифилы setup.ts и присвоенные напрямую методы
  // не отслеживаются vi.restoreAllMocks(), поэтому возвращаем оригиналы сами.
  window.open = origOpen;
  URL.createObjectURL = origCreateObjectURL;
  URL.revokeObjectURL = origRevokeObjectURL;
  HTMLAnchorElement.prototype.click = origAnchorClick;
  if (origClipboardDesc) {
    Object.defineProperty(navigator, 'clipboard', origClipboardDesc);
  } else {
    try {
      delete (navigator as any).clipboard;
    } catch {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    }
  }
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
  await waitFor(() => expect(view.container.textContent).toContain('cycle:ss-ta-general-8'), { timeout: 5000 });
  return view;
}

function firstSetInput(container: HTMLElement): HTMLInputElement {
  const row = container.querySelector('[data-ss="set-row"]');
  if (!row) throw new Error('в плане нет строки сета');
  const input = row.querySelector('input') as HTMLInputElement | null;
  if (!input) throw new Error('в строке сета нет input');
  return input;
}

function findFieldInput(section: HTMLElement, label: string): HTMLInputElement {
  const span = Array.from(section.querySelectorAll('span')).find((s) => (s.textContent || '').trim() === label);
  if (!span) throw new Error(`не найдено поле «${label}»`);
  const input = span.parentElement?.querySelector('input[type="number"]') as HTMLInputElement | null;
  if (!input) throw new Error(`у поля «${label}» нет number-input`);
  return input;
}

async function goToExportFromPlan(): Promise<HTMLElement> {
  const toQuality = await screen.findByText(/Далее → 6 Качество/, {}, { timeout: 10000 });
  fireEvent.click(toQuality);
  const toExport = await screen.findByText(/Далее → 📤 Экспорт/, {}, { timeout: 8000 });
  fireEvent.click(toExport);
  const titleEl = await screen.findByText('Экспорт и шаринг', {}, { timeout: 8000 });
  const exportCard = titleEl.closest('section') as HTMLElement | null;
  if (!exportCard) throw new Error('не найден блок «Экспорт и шаринг»');
  // «✦ План собран» авто-снимается таймером сборки (2.2–4.5 с). Дожидаемся, пока
  // он погаснет, иначе таймер сборки может стереть тост экспорта в середине проверки.
  await waitFor(() => expect(document.querySelector('[data-ss="msg"]')).toBeNull(), { timeout: 10000 });
  return exportCard;
}

describe('SS e2e: профиль → план (ПМ из шага «Атлет»)', () => {
  it(
    'изменённый рабочий максимум доходит до собранного и сохранённого плана + UI «что/зачем/почему»',
    async () => {
      const { container } = render(<StrengthSportConstructor />);

      fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
      expect(container.textContent).toContain('Рабочие максимумы');

      const titleEl = screen.getByText('Рабочие максимумы');
      const wmSection = titleEl.closest('section') as HTMLElement | null;
      expect(wmSection).toBeTruthy();
      const head = wmSection!.querySelector('button.ss-sec-head') as HTMLButtonElement | null;
      expect(head).toBeTruthy();
      expect(head!.getAttribute('aria-expanded')).toBe('false');
      fireEvent.click(head!);
      expect((wmSection!.querySelector('button.ss-sec-head') as HTMLElement).getAttribute('aria-expanded')).toBe(
        'true',
      );

      // Поле «Присед» (backSquat) — берём подпись из WM_LABEL_RU, не дублируем строку.
      const squatInput = findFieldInput(wmSection!, WM_LABEL_RU.backSquat);
      const newSquat = Number(squatInput.value) === 150 ? 155 : 150;
      fireEvent.change(squatInput, { target: { value: String(newSquat) } });
      expect(squatInput.value).toBe(String(newSquat));

      fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
      fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
      await selectGeneralCycle(container);
      fireEvent.click(screen.getByText(/Собрать план/));

      await screen.findByText('Сводка плана', {}, { timeout: 15000 });
      await waitFor(() => expect(container.textContent).toContain('cycle:ss-ta-general-8'), { timeout: 5000 });

      const raw = localStorage.getItem(PLAN_KEY);
      expect(raw, 'план должен лежать в localStorage').toBeTruthy();
      const stored = JSON.parse(raw!);
      expect(Array.isArray(stored.weeksData)).toBe(true);
      expect(stored.weeksData.length).toBeGreaterThan(0);
      expect(stored.workMax?.backSquat).toBe(newSquat);
      expect(stored.inputSnapshot?.workMax?.backSquat).toBe(newSquat);

      const loaded = loadStrengthSportPlan();
      expect(loaded).not.toBeNull();
      expect(loaded!.id).toBe(stored.id);
      expect(loaded!.patternId).toBe('cycle:ss-ta-general-8');
      expect(loaded!.weeksData.length).toBe(stored.weeksData.length);

      // UI плана: блок «что/зачем/почему» упражнения и карточка методики.
      expect(container.querySelector('[data-ss="ex-why"]')).toBeTruthy();
      expect(container.querySelector('[data-ss="methodology"]')).toBeTruthy();
    },
    TEST_TIMEOUT,
  );
});

describe('SS e2e: правка сета → сохранение → ремаунт', () => {
  it(
    'изменение веса сета пишется в localStorage и восстанавливается после unmount + render',
    async () => {
      const { container, unmount } = await buildGeneralPlan();
      const before = loadStrengthSportPlan();
      expect(before).not.toBeNull();
      const week1ExerciseNames = before!.weeksData[0].sessions.flatMap((s) => s.exercises.map((e) => e.name));
      expect(week1ExerciseNames.length).toBeGreaterThan(0);

      const input = firstSetInput(container);
      fireEvent.change(input, { target: { value: '123' } });
      expect(input.value).toBe('123');

      await waitFor(
        () => {
          const raw = localStorage.getItem(PLAN_KEY);
          expect(raw).toBeTruthy();
          const saved = JSON.parse(raw!);
          expect(saved.weeksData[0].sessions[0].exercises[0].workSets[0].weight).toBe(123);
        },
        { timeout: 5000 },
      );

      unmount();

      // «Перезагрузка»: новый маунт читает план из хранилища (не из React-состояния).
      const second = render(<StrengthSportConstructor />);
      expect(loadStrengthSportPlan()).not.toBeNull();
      expect(loadStrengthSportPlan()!.weeksData[0].sessions[0].exercises[0].workSets[0].weight).toBe(123);

      // Конструктор стартует с шага параметров, но план уже гидратирован из хранилища.
      await waitFor(
        () =>
          expect(second.container.querySelector('[data-ss="hero"]')?.textContent || '').toContain(
            'cycle:ss-ta-general-8',
          ),
        { timeout: 8000 },
      );

      clickStep(second.container, 'plan');
      await screen.findByText('Сводка плана', {}, { timeout: 8000 });
      expect(firstSetInput(second.container).value).toBe('123');
    },
    TEST_TIMEOUT,
  );
});

describe('SS e2e: шаг 7 «Экспорт» — копирование, печать, дайджест, «В программу»', () => {
  it(
    'clipboard/print-html/дайджест и наличие кнопки «В программу»',
    async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        writable: true,
        value: { writeText },
      });
      const fakeDoc = { write: vi.fn(), close: vi.fn() };
      const fakeWin = { document: fakeDoc, print: vi.fn() };
      const openSpy = vi.fn().mockReturnValue(fakeWin);
      window.open = openSpy as any;

      const { container } = await buildGeneralPlan();
      const exportCard = await goToExportFromPlan();

      // Печать: window.open → document.write(html с методикой и «зачем в плане») → print.
      fireEvent.click(within(exportCard).getByText(/Печать/));
      expect(openSpy).toHaveBeenCalledTimes(1);
      expect(openSpy.mock.calls[0][1]).toBe('_blank');
      expect(fakeDoc.write).toHaveBeenCalledTimes(1);
      const printed = String(fakeDoc.write.mock.calls[0][0]);
      expect(printed).toContain('Методика тренинга');
      expect(printed).toContain('Зачем в плане');
      expect(fakeDoc.close).toHaveBeenCalledTimes(1);
      expect(fakeWin.print).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(toastText(container)).toContain('Печать'));

      // Копировать: отчёт в clipboard + тост.
      fireEvent.click(within(exportCard).getByText(/Копировать/));
      await waitFor(() => expect(toastText(container)).toContain('Скопировано'));
      expect(writeText).toHaveBeenCalledTimes(1);
      const report = String(writeText.mock.calls[0][0]);
      expect(report.length).toBeGreaterThan(40);
      expect(report).toContain('cycle:ss-ta-general-8');
      expect(report).toMatch(/нед/);

      // Дайджест: короткая сводка в clipboard + тост «Скопировано».
      fireEvent.click(within(exportCard).getByText(/Дайджест/));
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(toastText(container)).toContain('Скопировано'));
      const digest = String(writeText.mock.calls[1][0]);
      expect(digest.length).toBeGreaterThan(10);
      expect(digest).toContain('weightlifting');
      expect(digest).not.toBe(report);

      // «В программу» присутствует (не кликаем: пишет в библиотеку программ).
      expect(within(exportCard).getByText(/В программу/)).toBeTruthy();
    },
    TEST_TIMEOUT,
  );
});

describe('SS e2e: шаг 7 «Экспорт» — CSV / XLSX / .ics (Blob + якорь)', () => {
  it(
    'кнопки создают Blob нужного типа, кликают якорь и показывают тост',
    async () => {
      const createObjectURL = vi.fn().mockReturnValue('blob:test');
      const revokeObjectURL = vi.fn();
      const downloads: { href: string; download: string }[] = [];
      const clickSpy = vi.fn(function (this: HTMLAnchorElement) {
        downloads.push({ href: this.href, download: this.download });
      });
      URL.createObjectURL = createObjectURL as any;
      URL.revokeObjectURL = revokeObjectURL as any;
      HTMLAnchorElement.prototype.click = clickSpy as any;

      const { container } = await buildGeneralPlan();
      const exportCard = await goToExportFromPlan();

      // CSV
      fireEvent.click(within(exportCard).getByText(/📊 CSV/));
      await waitFor(() => expect(toastText(container)).toMatch(/CSV/));
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      let blob = createObjectURL.mock.calls[0][0] as Blob;
      expect(blob).toBeInstanceOf(Blob);
      expect(blob.type).toContain('text/csv');
      expect(blob.size).toBeGreaterThan(0);
      expect(downloads[0].download).toMatch(/^strength_weightlifting_\d+w\.csv$/);
      expect(downloads[0].href).toBe('blob:test');

      // XLSX (бинарный OOXML): тип Blob и имя .xlsx (формат книги проверяется движковым тестом).
      fireEvent.click(within(exportCard).getByText(/📗 XLSX/));
      await waitFor(() => expect(toastText(container)).toContain('XLSX'));
      expect(createObjectURL).toHaveBeenCalledTimes(2);
      expect(clickSpy).toHaveBeenCalledTimes(2);
      blob = createObjectURL.mock.calls[1][0] as Blob;
      expect(blob).toBeInstanceOf(Blob);
      expect(blob.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      expect(blob.size).toBeGreaterThan(1000);
      expect(downloads[1].download).toMatch(/^strength_weightlifting_\d+w\.xlsx$/);

      // .ics
      fireEvent.click(within(exportCard).getByText(/📅 План \.ics/));
      await waitFor(() => expect(toastText(container)).toMatch(/ICS/));
      expect(createObjectURL).toHaveBeenCalledTimes(3);
      expect(clickSpy).toHaveBeenCalledTimes(3);
      blob = createObjectURL.mock.calls[2][0] as Blob;
      expect(blob).toBeInstanceOf(Blob);
      expect(blob.type).toContain('text/calendar');
      expect(blob.size).toBeGreaterThan(0);
      expect(downloads[2].download).toMatch(/^strength_weightlifting_\d+w\.ics$/);
    },
    TEST_TIMEOUT,
  );
});

describe('SS e2e: сила хранилища (реальные данные, не заглушка)', () => {
  it(
    'после ремаунта план из localStorage содержит те же недели и упражнения, а clear() его удаляет',
    async () => {
      const { unmount } = await buildGeneralPlan();
      const raw = localStorage.getItem(PLAN_KEY);
      expect(raw).toBeTruthy();
      const snapshot = JSON.parse(raw!);
      const weekStructure = snapshot.weeksData.map((w: any) => ({
        week: w.week,
        sessions: w.sessions.length,
        exercises: w.sessions.map((s: any) => s.exercises.map((e: any) => e.name)),
      }));
      expect(weekStructure.length).toBeGreaterThanOrEqual(1);

      unmount();
      const second = render(<StrengthSportConstructor />);
      await waitFor(() => expect(second.container.textContent).toContain('cycle:ss-ta-general-8'), {
        timeout: 8000,
      });

      const loaded = loadStrengthSportPlan();
      expect(loaded).not.toBeNull();
      const loadedStructure = loaded!.weeksData.map((w) => ({
        week: w.week,
        sessions: w.sessions.length,
        exercises: w.sessions.map((s) => s.exercises.map((e) => e.name)),
      }));
      expect(loadedStructure).toEqual(weekStructure);

      // Проверка, что хранилище не «всегда возвращает true»: clear() реально очищает ключ.
      localStorage.clear();
      expect(localStorage.getItem(PLAN_KEY)).toBeNull();
      expect(loadStrengthSportPlan()).toBeNull();
    },
    TEST_TIMEOUT,
  );
});
