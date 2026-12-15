/**
 * ss-e2e-season-strongman-2026-12.test.tsx — сквозные e2e-сценарии ТА/стронг-планировщика:
 * сезон PRO → год из циклов → UI плана → ремаунт; «Год из циклов»; стронг-план
 * (методика стронга, why упражнений, печать HTML через window.open).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { StrengthSportConstructor } from '../StrengthSportConstructor';
import { loadAnnualSS } from '../../../../engines/strength-sport/strength-sport-annual';
import { loadStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-storage';
import { loadSeasonPlan } from '../../../../engines/strength-sport/strength-sport-season-planner.engine';

let originalOpen: typeof window.open;

beforeEach(() => {
  localStorage.clear();
  originalOpen = window.open;
});

afterEach(() => {
  window.open = originalOpen;
  vi.restoreAllMocks();
});

function clickStepPill(index: number) {
  const steps = document.querySelector("[data-ss='steps']")!;
  const pills = steps.querySelectorAll('button');
  fireEvent.click(pills[index] as HTMLElement);
}

function goToSplit() {
  fireEvent.click(screen.getByText(/Далее → 2 Атлет/));
  fireEvent.click(screen.getByText(/Далее → 3 Вне зала/));
  fireEvent.click(screen.getByText(/Далее → 4 Сплит/));
}

async function buildCyclePlan() {
  const view = render(<StrengthSportConstructor />);
  const { container } = view;
  goToSplit();
  fireEvent.click(screen.getByLabelText('Цикл'));
  const dialog = await screen.findByRole('dialog', { name: 'Цикл' });
  fireEvent.click(within(dialog).getByText(/общая база/));
  await waitFor(() => expect(container.textContent).toContain('Дословно'), { timeout: 5000 });
  fireEvent.click(screen.getByText(/Собрать план/));
  await waitFor(() => expect(loadStrengthSportPlan()?.patternId).toBe('cycle:ss-ta-general-8'), {
    timeout: 15000,
  });
  await screen.findByText('Сводка плана', {}, { timeout: 15000 });
  return view;
}

async function goToExportFromPlan() {
  const toQuality = await screen.findByText(/Далее → 6 Качество/, {}, { timeout: 10000 });
  fireEvent.click(toQuality);
  const toExport = await screen.findByText(/Далее → 📤 Экспорт/, {}, { timeout: 5000 });
  fireEvent.click(toExport);
  await waitFor(() => expect(document.body.textContent).toContain('Профессиональный сезон'), {
    timeout: 5000,
  });
}

async function openSeasonCard(container: HTMLElement) {
  fireEvent.click(screen.getByText(/Профессиональный сезон ТА\/стронг/));
  return screen.findByText('🧭 Рассчитать сезон', {}, { timeout: 5000 });
}

function annualCardFor(title: string): HTMLElement {
  const titleEl = screen.getByText(title);
  const card = titleEl.closest('section') as HTMLElement | null;
  expect(card, `карточка «${title}»`).toBeTruthy();
  return card!;
}

describe('ТА e2e: сезон → год → UI плана → ремаунт', () => {
  it('собрать сезон → год записан и виден в плане → восстановлен после ремаунта', async () => {
    const { container, unmount } = await buildCyclePlan();
    await goToExportFromPlan();
    await openSeasonCard(container);

    fireEvent.click(screen.getByText('🧭 Рассчитать сезон'));
    await waitFor(
      () => {
        expect(container.querySelectorAll('[data-ss="season-block"]').length).toBeGreaterThanOrEqual(3);
        expect(container.querySelectorAll('[data-ss="season-week"]').length).toBeGreaterThan(0);
      },
      { timeout: 5000 },
    );

    fireEvent.click(screen.getByText('✦ Собрать сезон'));
    await waitFor(() => expect(container.textContent).toMatch(/Сезон собран/), { timeout: 10000 });

    const annual = loadAnnualSS();
    expect(annual).toBeTruthy();
    expect(annual!.blocks.length).toBeGreaterThanOrEqual(3);
    let weeksSum = 0;
    for (const b of annual!.blocks) {
      expect(b.plan, b.id).toBeTruthy();
      expect(b.plan!.patternId.startsWith('cycle:')).toBe(true);
      weeksSum += b.weeks;
    }
    expect(annual!.totalWeeks).toBe(weeksSum);

    const rawAnnual = localStorage.getItem('he_strength_annual_v1');
    expect(rawAnnual).toBeTruthy();
    const stored = JSON.parse(rawAnnual!);
    expect(stored.totalWeeks).toBe(annual!.totalWeeks);
    expect(stored.blocks.length).toBe(annual!.blocks.length);

    const season = loadSeasonPlan();
    expect(season).toBeTruthy();
    expect(season!.blocks.length).toBe(annual!.blocks.length);

    // Шаг «5 План»: карточка «Годовой план» согласована с сохранённым годом.
    clickStepPill(4);
    await screen.findByText('Сводка плана', {}, { timeout: 10000 });
    const annualCard = annualCardFor('Годовой план');
    const annualHead = within(annualCard).getByRole('button', { name: /Годовой план/ });
    expect(annualHead.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(annualHead);
    expect(annualHead.getAttribute('aria-expanded')).toBe('true');
    const annualText = annualCard.textContent || '';
    expect(annualText).toContain(`${annual!.totalWeeks} нед`);
    for (const b of annual!.blocks) {
      expect(annualText).toContain(`Нед ${b.startWeek}-${b.startWeek + b.weeks - 1}`);
    }

    // Ремаунт: план/год/сезон восстанавливаются из localStorage.
    unmount();
    const second = render(<StrengthSportConstructor />);
    await waitFor(() => expect(loadAnnualSS()).toBeTruthy());

    clickStepPill(4);
    await waitFor(() => expect(screen.getByText('Сводка плана')).toBeTruthy(), { timeout: 10000 });
    const restored = loadAnnualSS();
    expect(restored).toBeTruthy();
    expect(restored!.totalWeeks).toBe(annual!.totalWeeks);
    expect(restored!.blocks.length).toBe(annual!.blocks.length);
    const annualCard2 = annualCardFor('Годовой план');
    const annualText2 = annualCard2.textContent || '';
    expect(annualText2).toContain(`${annual!.totalWeeks} нед`);
    for (const b of annual!.blocks) {
      expect(annualText2).toContain(`Нед ${b.startWeek}-${b.startWeek + b.weeks - 1}`);
    }

    // Экспорт после ремаунта: рассчитанный сезон тоже восстановлен из персиста.
    clickStepPill(6);
    await waitFor(() => expect(second.container.textContent).toContain('Профессиональный сезон'), {
      timeout: 5000,
    });
    fireEvent.click(screen.getByText(/Профессиональный сезон ТА\/стронг/));
    await screen.findByText('🧭 Рассчитать сезон', {}, { timeout: 5000 });
    const restoredSeason = loadSeasonPlan();
    expect(restoredSeason).toBeTruthy();
    await waitFor(
      () => {
        expect(second.container.querySelectorAll('[data-ss="season-block"]').length).toBe(
          restoredSeason!.blocks.length,
        );
        expect(second.container.querySelectorAll('[data-ss="season-week"]').length).toBe(restoredSeason!.totalWeeks);
      },
      { timeout: 5000 },
    );
  }, 30000);
});

describe('ТА e2e: «Год из циклов»', () => {
  it('собирает год из блоков циклов, totalWeeks = сумма, карточка года показывает блоки', async () => {
    const { container } = await buildCyclePlan();

    const yearBtn = await screen.findByText(/📚 Год из циклов \(/);
    fireEvent.click(yearBtn);
    await waitFor(() => expect(container.textContent).toContain('Год из циклов:'), { timeout: 10000 });

    const annual = loadAnnualSS();
    expect(annual).toBeTruthy();
    expect(annual!.blocks.length).toBeGreaterThanOrEqual(1);
    let weeksSum = 0;
    for (const b of annual!.blocks) {
      expect(b.plan, b.id).toBeTruthy();
      expect(b.plan!.patternId.startsWith('cycle:')).toBe(true);
      expect(String(b.plan!.inputSnapshot?.cycleId || '')).not.toBe('');
      weeksSum += b.weeks;
    }
    expect(annual!.totalWeeks).toBe(weeksSum);

    const rawAnnual = localStorage.getItem('he_strength_annual_v1');
    expect(rawAnnual).toBeTruthy();
    const stored = JSON.parse(rawAnnual!);
    expect(stored.totalWeeks).toBe(weeksSum);
    expect(stored.blocks.length).toBe(annual!.blocks.length);

    const yearCard = annualCardFor('Годовой план');
    const cardText = yearCard.textContent || '';
    expect(cardText).toContain(`${annual!.totalWeeks} нед`);
    for (const b of annual!.blocks) {
      expect(cardText).toContain(`Нед ${b.startWeek}-${b.startWeek + b.weeks - 1}`);
    }
  }, 30000);
});

describe('Стронг e2e: план, методика, why, печать', () => {
  it('собирает стронг-план, показывает методику стронга и why, печатает HTML', async () => {
    const { container } = render(<StrengthSportConstructor />);
    fireEvent.click(screen.getByLabelText('Режим'));
    const modeDialog = await screen.findByRole('dialog', { name: 'Режим' });
    fireEvent.click(within(modeDialog).getByText(/Стронг/));

    goToSplit();
    fireEvent.click(screen.getByText(/Собрать план/));
    await screen.findByText('Сводка плана', {}, { timeout: 15000 });

    const plan = loadStrengthSportPlan();
    expect(plan).toBeTruthy();
    expect(plan!.mode).toBe('strongman');
    const exCount = plan!.weeksData.reduce((acc, w) => acc + w.sessions.reduce((x, s) => x + s.exercises.length, 0), 0);
    expect(exCount).toBeGreaterThan(0);

    const methodology = container.querySelector('[data-ss="methodology"]') as HTMLElement | null;
    expect(methodology).toBeTruthy();
    expect(methodology!.querySelector('[data-ss="methodology-strongman"]')).toBeTruthy();
    expect(container.textContent).toContain('Методика тренинга стронга');

    const whys = container.querySelectorAll('[data-ss="ex-why"], [data-ss="ex-why-short"]');
    expect(whys.length).toBeGreaterThan(0);

    let writtenHtml = '';
    const write = vi.fn((s: string) => {
      writtenHtml += s;
    });
    const close = vi.fn();
    const print = vi.fn();
    window.open = vi.fn(() => ({ document: { write, close }, print }) as any) as any;

    clickStepPill(6);
    await screen.findByText('Экспорт и шаринг', {}, { timeout: 5000 });
    const printBtn = screen.getAllByRole('button', { name: /🖨 Печать/ })[0];
    fireEvent.click(printBtn);

    await waitFor(() => expect(write).toHaveBeenCalled(), { timeout: 5000 });
    expect(window.open).toHaveBeenCalledWith('', '_blank');
    expect(close).toHaveBeenCalled();
    expect(print).toHaveBeenCalled();
    expect(writtenHtml).toContain('Методика тренинга');
    expect(writtenHtml).toContain('Зачем в плане');
    expect(writtenHtml).toContain('Стронг-ивенты');
  }, 30000);
});
