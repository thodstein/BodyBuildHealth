/**
 * arm-program-library-picker-2026-12.test.tsx — wave 9 UI: пикер готовых ARM-программ.
 *
 * Source guard (без hex/нативных select/checkbox/Date/random, импорт движка и кита,
 * data-arm хуки) + рендер: все записи библиотеки, поиск, чипсы вида/дисциплины/
 * уровня/недель/тегов, пустое состояние, кнопка «Выбрать» → onPick(entry).
 */
import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent, within } from '@testing-library/react';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { ArmProgramLibraryPicker } from '../ArmProgramLibraryPicker';
import { ARM_PROGRAM_LIBRARY, filterArmPrograms } from '../../../../engines/arm/arm-program-library';
import { ARM_SPLIT_PATTERNS } from '../../../../engines/arm/arm-split-patterns';

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'ArmProgramLibraryPicker.tsx'), 'utf8');

function rows(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-arm="program-row"]'));
}

function searchInput(container: HTMLElement): HTMLInputElement {
  return container.querySelector<HTMLInputElement>('[data-arm="program-search"]')!;
}

function filterGroup(container: HTMLElement, name: string): HTMLElement {
  return container.querySelector<HTMLElement>(`[data-arm="program-filters-${name}"]`)!;
}

function rowIds(list: HTMLElement[]): string[] {
  return list.map((r) => r.getAttribute('data-program-id') || '');
}

describe('ArmProgramLibraryPicker — source guard', () => {
  it('без hex-литералов, нативных select/checkbox и Date/random; импортирует движок и кит', () => {
    expect(SRC).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(SRC).not.toMatch(/<select[\s>]/);
    expect(SRC).not.toMatch(/type=["']checkbox["']/);
    expect(SRC).not.toMatch(/Math\.random|Date\.now|new Date\(/);
    expect(SRC).toContain('filterArmPrograms');
    expect(SRC).toContain('ARM_PROGRAM_LIBRARY');
    expect(SRC).toContain("from './arm-design-system'");
    for (const hook of ['program-search', 'program-list', 'program-row', 'program-pick', 'program-count']) {
      expect(SRC, hook).toContain(`data-arm="${hook}"`);
    }
  });
});

describe('ArmProgramLibraryPicker — список и поиск', () => {
  it('рендерит все записи библиотеки, первая строка = первая запись, счётчик корректен', () => {
    const { container } = render(<ArmProgramLibraryPicker />);
    expect(rows(container).length).toBe(ARM_PROGRAM_LIBRARY.length);
    expect(rowIds(rows(container))).toEqual(ARM_PROGRAM_LIBRARY.map((e) => e.id));
    expect(rows(container)[0].getAttribute('data-program-id')).toBe(ARM_PROGRAM_LIBRARY[0].id);
    const count = container.querySelector('[data-arm="program-count"]')!;
    expect(count.textContent).toContain(String(ARM_PROGRAM_LIBRARY.length));
    expect(count.textContent).toContain(String(ARM_SPLIT_PATTERNS.length));
  });

  it('поиск фильтрует строки по названию/описанию/тегам/движку и сбрасывается', () => {
    const { container } = render(<ArmProgramLibraryPicker />);
    const expected = filterArmPrograms(ARM_PROGRAM_LIBRARY, { query: 'женск' });
    expect(expected.length).toBeGreaterThan(0);
    expect(expected.length).toBeLessThan(ARM_PROGRAM_LIBRARY.length);

    fireEvent.change(searchInput(container), { target: { value: 'женск' } });
    const after = rows(container);
    expect(rowIds(after)).toEqual(expected.map((e) => e.id));
    expect(after.some((r) => /женск/i.test(r.textContent || ''))).toBe(true);

    fireEvent.change(searchInput(container), { target: { value: '' } });
    expect(rows(container).length).toBe(ARM_PROGRAM_LIBRARY.length);
  });

  it('пустой результат показывает честное пустое состояние и кнопку сброса', () => {
    const { container } = render(<ArmProgramLibraryPicker />);
    fireEvent.change(searchInput(container), { target: { value: 'нет-такой-программы-xyz' } });
    expect(rows(container).length).toBe(0);
    const empty = container.querySelector<HTMLElement>('[data-arm="program-empty"]')!;
    expect(empty).not.toBeNull();
    expect(empty.textContent).toMatch(/Ничего не найдено/);
    expect(container.querySelector('[data-arm="program-count"]')!.textContent).toContain('0');

    fireEvent.click(within(empty).getByRole('button', { name: 'Сбросить фильтры' }));
    expect(rows(container).length).toBe(ARM_PROGRAM_LIBRARY.length);
    expect(searchInput(container).value).toBe('');
  });
});

describe('ArmProgramLibraryPicker — чипсы-фильтры', () => {
  it('вид: «Сплиты» → только сплиты, «Циклы» → только циклы', () => {
    const { container } = render(<ArmProgramLibraryPicker />);
    const kind = filterGroup(container, 'kind');

    fireEvent.click(within(kind).getByRole('button', { name: 'Сплиты' }));
    let list = rows(container);
    expect(list.length).toBe(ARM_SPLIT_PATTERNS.length);
    expect(list.every((r) => r.getAttribute('data-kind') === 'split')).toBe(true);

    fireEvent.click(within(kind).getByRole('button', { name: 'Циклы' }));
    list = rows(container);
    expect(list.length).toBe(ARM_PROGRAM_LIBRARY.length - ARM_SPLIT_PATTERNS.length);
    expect(list.every((r) => r.getAttribute('data-kind') === 'cycle')).toBe(true);

    fireEvent.click(within(kind).getByRole('button', { name: 'Все' }));
    expect(rows(container).length).toBe(ARM_PROGRAM_LIBRARY.length);
  });

  it('дисциплина → только armlifting/both; уровень → beginner/any; недели → ≤4 и 9+', () => {
    const { container } = render(<ArmProgramLibraryPicker />);
    fireEvent.click(within(filterGroup(container, 'kind')).getByRole('button', { name: 'Сплиты' }));
    fireEvent.click(within(filterGroup(container, 'discipline')).getByRole('button', { name: 'Армлифтинг' }));

    let list = rows(container);
    const expectedDisc = filterArmPrograms(ARM_PROGRAM_LIBRARY, { kind: 'split', discipline: 'armlifting' });
    expect(rowIds(list)).toEqual(expectedDisc.map((e) => e.id));
    expect(list.every((r) => ['armlifting', 'both'].includes(r.getAttribute('data-discipline') || ''))).toBe(true);
    expect(list.some((r) => (r.textContent || '').includes('Хват 3×'))).toBe(true);
    expect(list.some((r) => (r.textContent || '').includes('Стол + Поддержка'))).toBe(false);

    fireEvent.click(within(filterGroup(container, 'discipline')).getByRole('button', { name: 'Все' }));
    fireEvent.click(within(filterGroup(container, 'kind')).getByRole('button', { name: 'Все' }));
    fireEvent.click(within(filterGroup(container, 'level')).getByRole('button', { name: 'Новичок' }));
    list = rows(container);
    const expectedLevel = filterArmPrograms(ARM_PROGRAM_LIBRARY, { level: 'beginner' });
    expect(rowIds(list)).toEqual(expectedLevel.map((e) => e.id));
    expect(list.every((r) => ['beginner', 'any'].includes(r.getAttribute('data-level') || ''))).toBe(true);
    expect(list.some((r) => r.getAttribute('data-level') === 'any')).toBe(true);

    fireEvent.click(within(filterGroup(container, 'level')).getByRole('button', { name: 'Все' }));
    fireEvent.click(within(filterGroup(container, 'weeks')).getByRole('button', { name: '≤4 нед' }));
    list = rows(container);
    expect(list.length).toBeGreaterThan(0);
    expect(list.map((r) => r.getAttribute('data-weeks'))).toEqual(
      filterArmPrograms(ARM_PROGRAM_LIBRARY, { weeksMax: 4 }).map((e) => String(e.weeks)),
    );
    expect(list.every((r) => Number(r.getAttribute('data-weeks')) <= 4)).toBe(true);

    fireEvent.click(within(filterGroup(container, 'weeks')).getByRole('button', { name: '9+ нед' }));
    list = rows(container);
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((r) => Number(r.getAttribute('data-weeks')) >= 9)).toBe(true);
  });

  it('чипсы тегов фильтруют по точному тегу и снимаются повторным кликом', () => {
    const { container } = render(<ArmProgramLibraryPicker />);
    const tagGroup = filterGroup(container, 'tags');
    const chips = within(tagGroup).getAllByRole('button');
    expect(chips.length).toBeGreaterThan(0);
    const first = chips[0];
    const label = (first.textContent || '').replace(/^#/, '');
    expect(label.length).toBeGreaterThan(0);

    const expected = filterArmPrograms(ARM_PROGRAM_LIBRARY, { tag: label });
    expect(expected.length).toBeGreaterThan(0);
    expect(expected.length).toBeLessThanOrEqual(ARM_PROGRAM_LIBRARY.length);
    fireEvent.click(first);
    expect(rowIds(rows(container))).toEqual(expected.map((e) => e.id));
    expect(first.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(first);
    expect(rows(container).length).toBe(ARM_PROGRAM_LIBRARY.length);
    expect(first.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('ArmProgramLibraryPicker — выбор', () => {
  it('кнопка «Выбрать» отдаёт запись через onPick (первая строка и отфильтрованная)', () => {
    const onPick = vi.fn();
    const { container } = render(<ArmProgramLibraryPicker onPick={onPick} />);
    const firstRow = rows(container)[0];
    const pick = firstRow.querySelector<HTMLButtonElement>('[data-arm="program-pick"]')!;
    expect(pick).not.toBeNull();
    expect(pick.textContent).toContain('Выбрать');
    fireEvent.click(pick);
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenLastCalledWith(ARM_PROGRAM_LIBRARY[0]);

    fireEvent.change(searchInput(container), { target: { value: 'женск' } });
    const womenRow = rows(container)[0];
    const womenEntry = ARM_PROGRAM_LIBRARY.find((e) => e.id === womenRow.getAttribute('data-program-id'))!;
    fireEvent.click(womenRow.querySelector('[data-arm="program-pick"]')!);
    expect(onPick).toHaveBeenCalledTimes(2);
    expect(onPick).toHaveBeenLastCalledWith(womenEntry);
  });

  it('без onPick клик по «Выбрать» не падает', () => {
    const { container } = render(<ArmProgramLibraryPicker />);
    const pick = rows(container)[0].querySelector('[data-arm="program-pick"]')!;
    expect(() => fireEvent.click(pick)).not.toThrow();
  });
});
