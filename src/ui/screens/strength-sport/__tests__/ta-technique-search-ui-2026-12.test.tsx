/**
 * ta-technique-search-ui-2026-12.test.tsx — поиск по 99 упражнениям ТА/стронга в карточке
 * техники, приоритет выбранного результата над чипами плана, новые секции профиля
 * (stretch/peak/mmc/tempo/order/progression), копирование с новыми полями, тач-норма 44px.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { StrengthTechniqueCard } from '../StrengthTechniqueCard';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import {
  getExerciseInstructions,
  listInstructionIds,
  searchInstructionIds,
} from '../../../../engines/strength-sport/strength-sport-exercise-instructions.engine';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';

function makePlan(): StrengthSportPlan {
  return buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
  } as any);
}

function openCard(): void {
  fireEvent.click(screen.getByRole('button', { name: /Техника/ }));
}

function typeQuery(container: HTMLElement, value: string): HTMLInputElement {
  const input = container.querySelector('[data-ss="technique-search"]') as HTMLInputElement;
  expect(input).toBeTruthy();
  fireEvent.change(input, { target: { value } });
  return input;
}

function resultIds(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('[data-ss="technique-result"]')).map(
    (el) => el.getAttribute('data-ss-ex-id') || '',
  );
}

function profileHooks(): string[] {
  return [
    'technique-stretch',
    'technique-peak',
    'technique-mmc',
    'technique-tempo',
    'technique-order',
    'technique-progression',
  ];
}

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  try {
    delete (navigator as any).clipboard;
  } catch {
    /* no-op */
  }
  vi.restoreAllMocks();
});

describe('карточка техники: поиск среди 99 упражнений', () => {
  it('без плана показывает input[type=search] с aria-label/placeholder и счётчик-статус role=status', () => {
    const { container } = render(<StrengthTechniqueCard />);
    openCard();

    const input = container.querySelector('[data-ss="technique-search"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.getAttribute('type')).toBe('search');
    expect(input.getAttribute('aria-label')).toBe('Поиск упражнения из 99');
    expect(input.getAttribute('placeholder')).toBe('Поиск среди 99 упражнений…');
    expect(parseFloat(input.style.minHeight)).toBeGreaterThanOrEqual(44);

    const status = container.querySelector('[data-ss="technique-search-status"]') as HTMLElement;
    expect(status).toBeTruthy();
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent || '').toContain('99');

    // fallback без плана — рывок
    const snatch = getExerciseInstructions('snatch')!;
    expect(container.querySelector('[data-ss="technique-name"]')?.textContent).toBe(snatch.name);

    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('запросы «рывок» / «присед» / «йок» дают результаты, статус «Найдено N из 99»', () => {
    const { container } = render(<StrengthTechniqueCard />);
    openCard();

    const snatchIds = searchInstructionIds('рывок');
    typeQuery(container, 'рывок');
    const snatchResults = resultIds(container);
    expect(snatchResults.length).toBe(snatchIds.length);
    expect(snatchResults).toContain('snatch');
    expect(snatchResults).toContain('hang_snatch');
    expect(container.querySelector('[data-ss="technique-search-results"]')).toBeTruthy();
    expect(container.querySelector('[data-ss="technique-all-results"]')).toBeTruthy();
    expect(container.querySelector('[data-ss="technique-search-status"]')?.textContent).toBe(
      `Найдено ${snatchResults.length} из 99`,
    );
    for (const btn of Array.from(container.querySelectorAll('[data-ss="technique-result"]')) as HTMLElement[]) {
      expect(btn.tagName).toBe('BUTTON');
      expect(btn.getAttribute('type')).toBe('button');
      expect(parseFloat(btn.style.minHeight)).toBeGreaterThanOrEqual(44);
    }

    typeQuery(container, 'присед');
    const squatResults = resultIds(container);
    expect(squatResults).toEqual(expect.arrayContaining(['back_squat', 'front_squat', 'pause_squat']));
    expect(container.querySelector('[data-ss="technique-search-status"]')?.textContent).toContain('из 99');

    typeQuery(container, 'йок');
    const yokeResults = resultIds(container);
    expect(yokeResults).toContain('yoke_walk');
  });

  it('один символ → результатов нет; неизвестный запрос → «Ничего не найдено…»', () => {
    const { container } = render(<StrengthTechniqueCard />);
    openCard();

    typeQuery(container, 'р');
    expect(container.querySelector('[data-ss="technique-search-results"]')).toBeNull();
    expect(resultIds(container)).toEqual([]);
    expect(container.querySelector('[data-ss="technique-search-status"]')?.textContent).toContain('минимум 2');

    typeQuery(container, 'zzzz_нет_такого');
    expect(resultIds(container)).toEqual([]);
    expect(container.querySelector('[data-ss="technique-search-status"]')?.textContent).toBe(
      'Ничего не найдено — попробуйте другое название',
    );
  });

  it('клик по результату переключает заголовок, шаги и секции профиля (Атлас-камень / Лог-пресс)', () => {
    const { container } = render(<StrengthTechniqueCard />);
    openCard();

    typeQuery(container, 'атлас');
    const atlasBtn = container.querySelector(
      '[data-ss="technique-result"][data-ss-ex-id="atlas_stone_load"]',
    ) as HTMLButtonElement;
    expect(atlasBtn).toBeTruthy();
    fireEvent.click(atlasBtn);
    expect(atlasBtn.getAttribute('aria-pressed')).toBe('true');

    const atlas = getExerciseInstructions('atlas_stone_load')!;
    expect(container.querySelector('[data-ss="technique-name"]')?.textContent).toBe(atlas.name);
    expect(container.querySelector('[data-ss="technique-steps"]')?.textContent).toContain(atlas.steps[0]);
    const fieldByHook: Array<[string, keyof typeof atlas]> = [
      ['technique-stretch', 'stretch'],
      ['technique-peak', 'peak'],
      ['technique-mmc', 'mmc'],
      ['technique-tempo', 'tempo'],
      ['technique-order', 'order'],
      ['technique-progression', 'progression'],
    ];
    for (const [hook, field] of fieldByHook) {
      const el = container.querySelector(`[data-ss="${hook}"]`) as HTMLElement;
      expect(el, hook).toBeTruthy();
      expect(el.textContent || '', hook).toContain(String(atlas[field]));
    }
    const profileText = container.querySelector('[data-ss="technique-profile"]')?.textContent || '';
    expect(profileText).toContain('Растяжка/подготовка');
    expect(profileText).toContain('Пик движения');
    expect(profileText).toContain('Фокус (MMC)');
    expect(profileText).toContain('Темп');
    expect(profileText).toContain('Порядок');
    expect(profileText).toContain('Прогрессия');
    expect(profileText).toContain('ориентир, не диагноз');

    typeQuery(container, 'лог');
    const logBtn = container.querySelector(
      '[data-ss="technique-result"][data-ss-ex-id="log_press"]',
    ) as HTMLButtonElement;
    expect(logBtn).toBeTruthy();
    fireEvent.click(logBtn);
    expect(container.querySelector('[data-ss="technique-name"]')?.textContent).toBe('Лог-пресс');
    expect(container.querySelector('[data-ss="technique-peak"]')?.textContent).toContain('бревна');
  });

  it('выбранный из поиска id вне плана имеет приоритет; чипы плана (≤24) сохранены', () => {
    const plan = makePlan();
    const { container } = render(<StrengthTechniqueCard plan={plan} />);
    openCard();

    const picker = container.querySelector('[data-ss="technique-picker"]') as HTMLElement;
    expect(picker).toBeTruthy();
    const planChips = Array.from(picker.querySelectorAll('[data-ss-ex-id]')) as HTMLButtonElement[];
    expect(planChips.length).toBeGreaterThan(0);
    expect(planChips.length).toBeLessThanOrEqual(24);
    expect(planChips.some((c) => c.getAttribute('data-ss-ex-id') === 'atlas_stone_load')).toBe(false);

    typeQuery(container, 'атлас');
    const atlasBtn = container.querySelector(
      '[data-ss="technique-result"][data-ss-ex-id="atlas_stone_load"]',
    ) as HTMLButtonElement;
    fireEvent.click(atlasBtn);

    const atlas = getExerciseInstructions('atlas_stone_load')!;
    expect(container.querySelector('[data-ss="technique-name"]')?.textContent).toBe(atlas.name);
    expect(container.querySelector('[data-ss="technique-peak"]')?.textContent).toContain(atlas.peak);
    for (const chip of planChips) expect(chip.getAttribute('aria-pressed')).toBe('false');
    expect(atlasBtn.getAttribute('aria-pressed')).toBe('true');
  });

  it('копирование включает новые поля профиля и источник', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });

    const { container } = render(<StrengthTechniqueCard />);
    openCard();
    typeQuery(container, 'йок');
    fireEvent.click(container.querySelector('[data-ss="technique-result"][data-ss-ex-id="yoke_walk"]') as HTMLElement);

    const instr = getExerciseInstructions('yoke_walk')!;
    const copyBtn = screen.getByRole('button', { name: 'Копировать технику' }) as HTMLButtonElement;
    expect(parseFloat(copyBtn.style.minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(copyBtn);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));

    const written = String(writeText.mock.calls[0][0]);
    expect(written).toContain(instr.name);
    expect(written).toContain('Техника');
    expect(written).toContain('Ошибки');
    expect(written).toContain(`Растяжка/подготовка: ${instr.stretch}`);
    expect(written).toContain(`Пик движения: ${instr.peak}`);
    expect(written).toContain(`Фокус (MMC): ${instr.mmc}`);
    expect(written).toContain(`Темп: ${instr.tempo}`);
    expect(written).toContain(`Порядок: ${instr.order}`);
    expect(written).toContain(`Прогрессия: ${instr.progression}`);
    expect(written).toContain('Источник');
    expect(written).not.toMatch(/PMID/i);
    await waitFor(() => expect(container.querySelector('[data-copy-status]')?.textContent).toBe('Скопировано'));
  });

  it('generic без данных каталога: профиль скрыт (без пустых блоков), честная пометка на месте', () => {
    const { container } = render(<StrengthTechniqueCard exerciseId="custom_unknown_ui_xyz" />);
    openCard();
    const text = container.textContent || '';
    expect(text).toContain('custom_unknown_ui_xyz');
    expect(text).toContain('нет данных каталога — общий ориентир');
    expect(container.querySelector('[data-ss="technique-profile"]')).toBeNull();
    for (const hook of profileHooks()) expect(container.querySelector(`[data-ss="${hook}"]`), hook).toBeNull();
  });

  it('каталог поиска — 99 id, выдача поиска не выходит за пределы каталога', () => {
    expect(listInstructionIds().length).toBe(99);
    const { container } = render(<StrengthTechniqueCard />);
    openCard();
    typeQuery(container, 'присед');
    const ids = resultIds(container);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      expect(listInstructionIds()).toContain(id);
    }
  });
});
