/**
 * arm-program-library-picker-en.test.tsx — P0-4: EN-локализация пикера готовых
 * ARM-программ, полноэкранной библиотеки и баннера адаптации в ArmPlannerV2.
 *
 * Контракт:
 *  - RU-дефолт пикера/экрана/баннера остаётся дословно прежним;
 *  - EN реактивно через useLocale(): поиск/фильтры/теги/бейджи/счётчик,
 *    title/description/tags записей из EN-данных, кнопки/пустое состояние
 *    без кириллицы и raw-токенов;
 *  - ArmProgramLibraryScreen: заголовок/aria закрытия/кнопка/описание EN;
 *  - ArmPlannerV2: баннер libraryMeta EN («Program adaptation…»/«changes:»/«Hide»)
 *    и RU-дефолт «Адаптация программы…»/«изменений:»/«Скрыть»;
 *  - RU↔EN переключается реактивно без перемонтирования.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { setLocale } from '../../../../data/interactions-labels';
import {
  ARM_PROGRAM_LIBRARY,
  ARM_PROGRAM_LIBRARY_EN,
  armProgramEntryDescription,
  armProgramEntryTags,
  armProgramEntryTitle,
  filterArmPrograms,
} from '../../../../engines/arm/arm-program-library';
import { ArmProgramLibraryPicker } from '../ArmProgramLibraryPicker';
import { ArmProgramLibraryScreen } from '../ArmProgramLibraryScreen';
import { ArmPlannerV2 } from '../arm-planner-v2';

const CYR = /[А-Яа-яЁё]/;
const RAW_ENUM = /cycle:|split:|project_method|home_minimal|full_gym|pctworkmax|pctWorkMax/;

const norm = (el: Element | null | undefined) =>
  String(el?.textContent || '')
    .replace(/\s+/g, ' ')
    .trim();

function rows(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-arm="program-row"]'));
}

function filterGroup(container: HTMLElement, name: string): HTMLElement {
  return container.querySelector<HTMLElement>(`[data-arm="program-filters-${name}"]`)!;
}

const TOTAL = ARM_PROGRAM_LIBRARY.length;
const CYCLES = ARM_PROGRAM_LIBRARY.filter((e) => e.kind === 'cycle').length;
const SPLITS = TOTAL - CYCLES;

beforeEach(() => {
  cleanup();
  localStorage.clear();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
});

describe('ArmProgramLibraryPicker: RU-дефолт дословно прежний', () => {
  it('поиск/фильтры/счётчик/карточки/кнопки/пустое состояние — прежние RU-строки', () => {
    const onPick = vi.fn();
    const onPickBuild = vi.fn();
    const { container } = render(<ArmProgramLibraryPicker onPick={onPick} onPickBuild={onPickBuild} />);

    const search = screen.getByLabelText('Поиск программ') as HTMLInputElement;
    expect(search.placeholder).toBe('🔍 Поиск: название, тег, описание…');
    expect(rows(container)).toHaveLength(TOTAL);
    expect(norm(container.querySelector('[data-arm="program-count"]'))).toBe(
      `Показано ${TOTAL} из ${TOTAL} программ · циклов ${CYCLES} · сплитов ${SPLITS}`,
    );

    const kind = filterGroup(container, 'kind');
    expect(kind.getAttribute('aria-label')).toBe('Вид программы');
    expect(
      within(kind)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Все', 'Циклы', 'Сплиты']);
    const disc = filterGroup(container, 'discipline');
    expect(disc.getAttribute('aria-label')).toBe('Дисциплина');
    expect(
      within(disc)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Все', 'Армрестлинг', 'Армлифтинг']);
    const level = filterGroup(container, 'level');
    expect(level.getAttribute('aria-label')).toBe('Уровень');
    expect(
      within(level)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Все', 'Новичок', 'Средний', 'Продвинутый']);
    const weeks = filterGroup(container, 'weeks');
    expect(weeks.getAttribute('aria-label')).toBe('Длительность');
    expect(
      within(weeks)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Все', '≤4 нед', '5–8 нед', '9+ нед']);
    const tags = filterGroup(container, 'tags');
    expect(tags.getAttribute('aria-label')).toBe('Теги');
    expect(
      within(tags)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['#стол', '#хват', '#армрестлинг', '#армлифтинг', '#press', '#toproll']);

    const first = ARM_PROGRAM_LIBRARY[0];
    const firstRow = rows(container)[0];
    expect(firstRow.textContent).toContain(first.title);
    expect(firstRow.textContent).toContain(`${first.weeks} нед · `);
    expect(firstRow.textContent).toContain(`#${first.tags[0]}`);
    expect(firstRow.textContent).toContain(armProgramEntryDescription(first, 'ru').slice(0, 40));
    expect(within(firstRow).getByRole('button', { name: 'Выбрать' }).textContent).toBe('Выбрать');
    const build = within(firstRow).getByRole('button', { name: `Выбрать и собрать ${first.title}` });
    expect(build.textContent).toBe('⚡ Выбрать и собрать');
    fireEvent.click(within(firstRow).getByRole('button', { name: 'Выбрать' }));
    expect(onPick).toHaveBeenLastCalledWith(first);
    fireEvent.click(build);
    expect(onPickBuild).toHaveBeenLastCalledWith(first);

    expect(container.textContent).not.toContain('Showing');
    expect(container.textContent).not.toContain('Select and build');

    fireEvent.change(search, { target: { value: 'нет-такой-программы-xyz' } });
    const empty = container.querySelector<HTMLElement>('[data-arm="program-empty"]')!;
    expect(empty.textContent).toContain('Ничего не найдено');
    expect(empty.textContent).toContain(
      'Под текущие фильтры и запрос в библиотеке нет программ. Сбросьте фильтры или измените запрос.',
    );
    fireEvent.click(within(empty).getByRole('button', { name: 'Сбросить фильтры' }));
    expect(rows(container)).toHaveLength(TOTAL);
    expect(search.value).toBe('');
  });
});

describe('ArmProgramLibraryPicker: реактивный EN', () => {
  it('EN-рендер: поиск/фильтры/теги/бейджи/счётчик/карточки без кириллицы и raw-токенов', () => {
    const onPick = vi.fn();
    const onPickBuild = vi.fn();
    const { container } = render(<ArmProgramLibraryPicker onPick={onPick} onPickBuild={onPickBuild} />);
    try {
      act(() => setLocale('en'));

      const text = container.textContent || '';
      expect(text).not.toMatch(CYR);
      expect(text).not.toMatch(RAW_ENUM);

      const search = screen.getByLabelText('Search programs') as HTMLInputElement;
      expect(search.placeholder).toBe('🔍 Search: title, tag, description…');
      expect(norm(container.querySelector('[data-arm="program-count"]'))).toBe(
        `Showing ${TOTAL} of ${TOTAL} programs · cycles ${CYCLES} · splits ${SPLITS}`,
      );

      const kind = filterGroup(container, 'kind');
      expect(kind.getAttribute('aria-label')).toBe('Program kind');
      expect(
        within(kind)
          .getAllByRole('button')
          .map((b) => b.textContent),
      ).toEqual(['All', 'Cycles', 'Splits']);
      const disc = filterGroup(container, 'discipline');
      expect(disc.getAttribute('aria-label')).toBe('Discipline');
      expect(
        within(disc)
          .getAllByRole('button')
          .map((b) => b.textContent),
      ).toEqual(['All', 'Armwrestling', 'Armlifting']);
      const level = filterGroup(container, 'level');
      expect(level.getAttribute('aria-label')).toBe('Level');
      expect(
        within(level)
          .getAllByRole('button')
          .map((b) => b.textContent),
      ).toEqual(['All', 'Beginner', 'Intermediate', 'Advanced']);
      const weeks = filterGroup(container, 'weeks');
      expect(weeks.getAttribute('aria-label')).toBe('Duration');
      expect(
        within(weeks)
          .getAllByRole('button')
          .map((b) => b.textContent),
      ).toEqual(['All', '≤4 wk', '5–8 wk', '9+ wk']);
      const tags = filterGroup(container, 'tags');
      expect(tags.getAttribute('aria-label')).toBe('Tags');
      expect(
        within(tags)
          .getAllByRole('button')
          .map((b) => b.textContent),
      ).toEqual(['#table', '#grip', '#armwrestling', '#armlifting', '#press', '#toproll']);

      const first = ARM_PROGRAM_LIBRARY[0];
      const en0 = ARM_PROGRAM_LIBRARY_EN[first.id];
      const firstRow = rows(container)[0];
      expect(firstRow.textContent).toContain(en0.title);
      expect(firstRow.textContent).not.toContain(first.title);
      expect(firstRow.textContent).toContain(en0.description.slice(0, 40));
      expect(firstRow.textContent).toContain(`#${en0.tags[0]}`);
      expect(firstRow.textContent).toContain(`${first.weeks} wk · `);
      expect(firstRow.textContent).toContain('cycle');
      expect(within(firstRow).getByRole('button', { name: 'Select' }).textContent).toBe('Select');
      const build = within(firstRow).getByRole('button', { name: `Select and build ${en0.title}` });
      expect(build.textContent).toBe('⚡ Select and build');
      fireEvent.click(within(firstRow).getByRole('button', { name: 'Select' }));
      expect(onPick).toHaveBeenLastCalledWith(first);
      fireEvent.click(build);
      expect(onPickBuild).toHaveBeenLastCalledWith(first);

      // Каждая карточка показывает EN-название/описание/теги из EN-данных, без кириллицы.
      const allRows = rows(container);
      expect(allRows).toHaveLength(TOTAL);
      for (let i = 0; i < TOTAL; i++) {
        const entry = ARM_PROGRAM_LIBRARY[i];
        const rowText = allRows[i].textContent || '';
        expect(rowText, entry.id).toContain(armProgramEntryTitle(entry, 'en'));
        expect(rowText, entry.id).toContain(armProgramEntryDescription(entry, 'en').slice(0, 40));
        expect(rowText, entry.id).not.toMatch(CYR);
        expect(rowText, entry.id).not.toMatch(RAW_ENUM);
        const enTags = armProgramEntryTags(entry, 'en');
        for (const tag of enTags) expect(rowText, `${entry.id}: #${tag}`).toContain(`#${tag}`);
      }
    } finally {
      act(() => setLocale('ru'));
    }
  });

  it('EN-поиск/фильтры/теги/пустое состояние работают и сбрасываются', () => {
    const { container } = render(<ArmProgramLibraryPicker />);
    try {
      act(() => setLocale('en'));
      const search = screen.getByLabelText('Search programs') as HTMLInputElement;

      fireEvent.change(search, { target: { value: 'women' } });
      const expectedWomen = filterArmPrograms(ARM_PROGRAM_LIBRARY, { query: 'women' });
      expect(expectedWomen.length).toBeGreaterThan(0);
      expect(expectedWomen.length).toBeLessThan(TOTAL);
      expect(rows(container).map((r) => r.getAttribute('data-program-id'))).toEqual(expectedWomen.map((e) => e.id));
      expect(container.textContent).not.toMatch(CYR);
      fireEvent.change(search, { target: { value: '' } });

      fireEvent.click(within(filterGroup(container, 'kind')).getByRole('button', { name: 'Splits' }));
      expect(rows(container)).toHaveLength(SPLITS);
      expect(rows(container).every((r) => r.getAttribute('data-kind') === 'split')).toBe(true);
      expect(container.textContent).not.toMatch(CYR);

      fireEvent.click(within(filterGroup(container, 'discipline')).getByRole('button', { name: 'Armlifting' }));
      const expectedDisc = filterArmPrograms(ARM_PROGRAM_LIBRARY, { kind: 'split', discipline: 'armlifting' });
      expect(rows(container).map((r) => r.getAttribute('data-program-id'))).toEqual(expectedDisc.map((e) => e.id));

      // Сброс только фильтров вида/дисциплины — через «All» в группах.
      fireEvent.click(within(filterGroup(container, 'kind')).getByRole('button', { name: 'All' }));
      fireEvent.click(within(filterGroup(container, 'discipline')).getByRole('button', { name: 'All' }));
      fireEvent.click(within(filterGroup(container, 'level')).getByRole('button', { name: 'Beginner' }));
      const expectedLevel = filterArmPrograms(ARM_PROGRAM_LIBRARY, { level: 'beginner' });
      expect(rows(container).map((r) => r.getAttribute('data-program-id'))).toEqual(expectedLevel.map((e) => e.id));
      expect(rows(container).every((r) => ['beginner', 'any'].includes(r.getAttribute('data-level') || ''))).toBe(true);
      fireEvent.click(within(filterGroup(container, 'level')).getByRole('button', { name: 'All' }));

      fireEvent.click(within(filterGroup(container, 'weeks')).getByRole('button', { name: '≤4 wk' }));
      const expectedWeeks = filterArmPrograms(ARM_PROGRAM_LIBRARY, { weeksMax: 4 });
      expect(rows(container)).toHaveLength(expectedWeeks.length);
      expect(rows(container).every((r) => Number(r.getAttribute('data-weeks')) <= 4)).toBe(true);
      fireEvent.click(within(filterGroup(container, 'weeks')).getByRole('button', { name: 'All' }));

      const tableChip = within(filterGroup(container, 'tags')).getByRole('button', { name: '#table' });
      fireEvent.click(tableChip);
      const expectedTag = filterArmPrograms(ARM_PROGRAM_LIBRARY, { tag: 'стол' });
      expect(expectedTag.length).toBeGreaterThan(0);
      expect(rows(container).map((r) => r.getAttribute('data-program-id'))).toEqual(expectedTag.map((e) => e.id));
      expect(tableChip.getAttribute('aria-pressed')).toBe('true');
      expect(container.textContent).not.toMatch(CYR);
      fireEvent.click(tableChip);
      expect(rows(container)).toHaveLength(TOTAL);

      // EN-пустое состояние и сброс.
      fireEvent.change(search, { target: { value: 'нет-такой-программы-xyz' } });
      expect(rows(container)).toHaveLength(0);
      const empty = container.querySelector<HTMLElement>('[data-arm="program-empty"]')!;
      expect(empty.textContent).toContain('Nothing found');
      expect(empty.textContent).toContain('No programs in the library match the current filters and query.');
      expect(empty.textContent).not.toMatch(CYR);
      expect(norm(container.querySelector('[data-arm="program-count"]'))).toBe(
        `Showing 0 of ${TOTAL} programs · cycles ${CYCLES} · splits ${SPLITS}`,
      );
      fireEvent.click(within(empty).getByRole('button', { name: 'Reset filters' }));
      expect(rows(container)).toHaveLength(TOTAL);
      expect(search.value).toBe('');
      expect(container.textContent).not.toMatch(CYR);
    } finally {
      act(() => setLocale('ru'));
    }
  });

  it('RU↔EN переключается реактивно без перемонтирования', () => {
    const { container } = render(<ArmProgramLibraryPicker />);
    expect(container.textContent).toContain(`Показано ${TOTAL} из ${TOTAL} программ`);
    expect(screen.getByPlaceholderText('🔍 Поиск: название, тег, описание…')).toBeTruthy();
    expect(container.querySelector('[data-arm="program-filters-kind"]')!.getAttribute('aria-label')).toBe(
      'Вид программы',
    );
    try {
      act(() => setLocale('en'));
      expect(container.textContent).toContain(`Showing ${TOTAL} of ${TOTAL} programs`);
      expect(screen.getByPlaceholderText('🔍 Search: title, tag, description…')).toBeTruthy();
      expect(container.querySelector('[data-arm="program-filters-kind"]')!.getAttribute('aria-label')).toBe(
        'Program kind',
      );
      expect(container.textContent).not.toContain('Показано');
      expect(container.textContent).not.toMatch(CYR);

      act(() => setLocale('ru'));
      expect(container.textContent).toContain(`Показано ${TOTAL} из ${TOTAL} программ`);
      expect(screen.getByPlaceholderText('🔍 Поиск: название, тег, описание…')).toBeTruthy();
      expect(container.textContent).not.toContain('Showing');
      expect(container.textContent).not.toContain('Select and build');
    } finally {
      act(() => setLocale('ru'));
    }
  });
});

describe('ArmProgramLibraryScreen: RU-дефолт и EN', () => {
  it('RU-дефолт: заголовок/aria закрытия/кнопка/описание прежние', () => {
    const onClose = vi.fn();
    render(<ArmProgramLibraryScreen open onClose={onClose} onPickBuild={vi.fn()} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('📚 Библиотека программ ARM');
    expect(dialog.textContent).toContain(
      'Полный экран библиотеки: поиск, фильтры и выбор программы; «Выбрать» заполнит параметры конструктора, «⚡ Выбрать и собрать» сразу построит план.',
    );
    const close = document.querySelector<HTMLButtonElement>('[data-arm="program-library-screen-close"]')!;
    expect(close.getAttribute('aria-label')).toBe('Закрыть библиотеку программ');
    expect(close.textContent).toBe('✕ Закрыть');
    expect(dialog.querySelectorAll('[data-arm="program-row"]')).toHaveLength(TOTAL);
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('EN: заголовок/aria закрытия/кнопка/описание и пикер без кириллицы; возврат к RU', () => {
    const onClose = vi.fn();
    render(<ArmProgramLibraryScreen open onClose={onClose} onPickBuild={vi.fn()} />);
    try {
      act(() => setLocale('en'));
      const dialog = screen.getByRole('dialog');
      expect(dialog.textContent).toContain('📚 ARM program library');
      expect(dialog.textContent).toContain(
        'Full-screen library: search, filters and program selection; "Select" fills the constructor parameters, "⚡ Select and build" builds the plan right away.',
      );
      expect(dialog.textContent).not.toMatch(CYR);
      const close = document.querySelector<HTMLButtonElement>('[data-arm="program-library-screen-close"]')!;
      expect(close.getAttribute('aria-label')).toBe('Close program library');
      expect(close.textContent).toBe('✕ Close');
      expect(screen.getByLabelText('Search programs')).toBeTruthy();
      expect(dialog.querySelectorAll('[data-arm="program-row"]')).toHaveLength(TOTAL);
      expect(dialog.textContent).not.toContain('Библиотека программ ARM');
      expect(dialog.textContent).not.toContain('Выбрать и собрать');

      fireEvent.click(close);
      expect(onClose).toHaveBeenCalledTimes(1);

      act(() => setLocale('ru'));
      expect(dialog.textContent).toContain('📚 Библиотека программ ARM');
      expect(dialog.textContent).not.toContain('ARM program library');
      expect(dialog.textContent).not.toContain('Search programs');
      expect(close.getAttribute('aria-label')).toBe('Закрыть библиотеку программ');
      expect(close.textContent).toBe('✕ Закрыть');
    } finally {
      act(() => setLocale('ru'));
    }
  });
});

describe('ArmPlannerV2: баннер libraryMeta (адаптация программы)', () => {
  it('RU-дефолт: «Адаптация программы…»/«изменений:»/«Скрыть» и скрытие баннера', async () => {
    const { container } = render(<ArmPlannerV2 />);
    fireEvent.click(container.querySelector('[data-arm="v2-path-ready"]')!);
    expect(container.querySelector('[data-arm="v2-library"]')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Подробнее' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Адаптировать' }));
    fireEvent.click(screen.getByRole('button', { name: 'Собрать план' }));
    await waitFor(() => expect(container.querySelector('[data-arm="v2-plan-viewer"]')).toBeTruthy());

    const notices = () => Array.from(container.querySelectorAll<HTMLElement>('.av2-notice'));
    const banner = notices().find((n) => (n.textContent || '').includes('Адаптация программы:'));
    expect(banner).toBeTruthy();
    expect(banner!.textContent).toMatch(/Адаптация программы: .*\(изменений: \d+\)/);
    expect(banner!.textContent).not.toContain('Program adaptation:');
    expect(banner!.textContent).not.toContain('(changes:');
    const hide = within(banner!).getByRole('button', { name: 'Скрыть' });
    expect(hide.textContent).toBe('Скрыть');
    fireEvent.click(hide);
    expect(notices().some((n) => (n.textContent || '').includes('Адаптация программы:'))).toBe(false);
  });

  it('EN: «Program adaptation…»/«changes:»/«Hide» без кириллицы; скрытие баннера', async () => {
    const { container } = render(<ArmPlannerV2 />);
    try {
      act(() => setLocale('en'));
      fireEvent.click(container.querySelector('[data-arm="v2-path-ready"]')!);
      expect(container.querySelector('[data-arm="v2-library"]')).toBeTruthy();
      fireEvent.click(screen.getAllByRole('button', { name: 'Details' })[0]);
      fireEvent.click(screen.getByRole('button', { name: 'Adapt' }));
      fireEvent.click(screen.getByRole('button', { name: 'Build plan' }));
      await waitFor(() => expect(container.querySelector('[data-arm="v2-plan-viewer"]')).toBeTruthy());

      const notices = () => Array.from(container.querySelectorAll<HTMLElement>('.av2-notice'));
      const banner = notices().find((n) => (n.textContent || '').includes('Program adaptation:'));
      expect(banner).toBeTruthy();
      expect(banner!.textContent).toMatch(/Program adaptation: .*\(changes: \d+\)/);
      expect(banner!.textContent).not.toMatch(CYR);
      expect(banner!.textContent).not.toContain('Адаптация программы');
      expect(banner!.textContent).not.toContain('изменений');
      const hide = within(banner!).getByRole('button', { name: 'Hide' });
      expect(hide.textContent).toBe('Hide');
      fireEvent.click(hide);
      expect(notices().some((n) => (n.textContent || '').includes('Program adaptation:'))).toBe(false);
      expect(container.textContent).not.toContain('Program adaptation:');
      expect(container.textContent).not.toContain('Адаптация программы');
    } finally {
      act(() => setLocale('ru'));
    }
  });
});
