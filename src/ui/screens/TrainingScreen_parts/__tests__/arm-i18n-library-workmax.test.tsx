/**
 * arm-i18n-library-workmax.test.tsx — P0-4: RU/EN-локализация библиотеки
 * упражнений ARM и редактора рабочих максимумов (WorkMax) + бенчмарков.
 *
 * RU по умолчанию остаётся дословным (на строки завязаны существующие тесты),
 * переключение he_locale_v1=en реактивно переводит заголовки, подписи,
 * aria-label/placeholder, пустые состояния и шит деталей без raw enum/ID.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { setLocale } from '../../../../data/interactions-labels';
import { ARM_MUSCLES } from '../../../../engines/arm/arm-types';
import { ArmExerciseLibraryV2 } from '../arm-exercise-library-v2';
import { ARM_BENCH_FIELDS, ArmWorkMaxEditor, armBenchSummary, armWorkMaxSummary } from '../arm-workmax-editor';

const norm = (el: Element | null | undefined) =>
  String(el?.textContent || '')
    .replace(/\s+/g, ' ')
    .trim();

beforeEach(() => {
  cleanup();
  localStorage.clear();
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  setLocale('ru');
  localStorage.clear();
});

describe('ArmWorkMaxEditor: RU по умолчанию', () => {
  it('рендерит прежние RU-заголовки, подсказки, aria-label и placeholder', () => {
    const onChangeWorkMax = vi.fn();
    const onChangeBench = vi.fn();
    const { container } = render(
      <ArmWorkMaxEditor onChangeWorkMax={onChangeWorkMax} onChangeBench={onChangeBench} defaultOpen />,
    );
    expect(container.querySelector('[data-arm="v2-workmax-editor"]')).toBeTruthy();
    expect(screen.getByText('Рабочие максимумы по мышцам (кг)')).toBeTruthy();
    expect(container.textContent).toContain('не задано — веса по RIR');
    expect(container.textContent).toContain(
      'Рабочий вес для 5–8 повторов с запасом 1–2 повтора. Если поле пустое — веса будут по RIR без выдуманных чисел.',
    );
    expect(screen.getByText('Бенчмарки силы и хвата')).toBeTruthy();
    expect(container.textContent).toContain(
      'Тесты для калибровки нагрузки и уровня. Необязательно; можно заполнить позже в замерах ARM.',
    );
    expect(ARM_BENCH_FIELDS).toHaveLength(9);

    const grids = container.querySelectorAll('.av2-workmax-grid');
    expect(grids[0].querySelectorAll('input')).toHaveLength(ARM_MUSCLES.length);
    expect(grids[1].querySelectorAll('input')).toHaveLength(ARM_BENCH_FIELDS.length);

    const cup = screen.getByLabelText('WorkMax: Сгибатели кисти (cup), кг') as HTMLInputElement;
    expect(cup.placeholder).toBe('кг');
    expect(screen.getByLabelText('WorkMax: Бицепс / сгибатели локтя, кг')).toBeTruthy();
    expect(screen.getByText('Сгибатели кисти (cup)')).toBeTruthy();
    expect(screen.getByLabelText('Бенчмарк: Боковое давление, кг')).toBeTruthy();
    expect(screen.getByText('Боковое давление (кг)')).toBeTruthy();
    expect(screen.getByText('CoC грипер (уровень)')).toBeTruthy();
    expect(screen.getByText('Удержание пронации (с)')).toBeTruthy();

    fireEvent.change(cup, { target: { value: '42' } });
    expect(onChangeWorkMax).toHaveBeenCalledWith({ wrist_flexors: 42 });
    fireEvent.change(screen.getByLabelText('Бенчмарк: Rolling Thunder, кг'), { target: { value: '60' } });
    expect(onChangeBench).toHaveBeenCalledWith({ rtKg: 60 });
  });

  it('сводки RU сохраняют склонения и «не задано»', () => {
    expect(armWorkMaxSummary(undefined, 'ru')).toBe('не задано — веса по RIR');
    expect(armWorkMaxSummary({}, 'ru')).toBe('не задано — веса по RIR');
    expect(armWorkMaxSummary({ wrist_flexors: 30 }, 'ru')).toBe('1 значение');
    expect(armWorkMaxSummary({ wrist_flexors: 30, pronators: 25 }, 'ru')).toBe('2 значения');
    expect(armWorkMaxSummary({ a: 1, b: 2, c: 3, d: 4, e: 5 }, 'ru')).toBe('5 значений');
    expect(armBenchSummary(undefined, 'ru')).toBe('не задано');
    expect(armBenchSummary({ rtKg: 60 }, 'ru')).toBe('1 тест');
    expect(armBenchSummary({ rtKg: 60, axleKg: 120 }, 'ru')).toBe('2 теста');
  });
});

describe('ArmWorkMaxEditor: реактивное EN-переключение', () => {
  it('переводит заголовки, подписи мышц/бенчмарков, aria-label и placeholder', () => {
    const { container } = render(
      <ArmWorkMaxEditor
        workMax={{ wrist_flexors: 30, pronators: 25 }}
        bench={{ rtKg: 60, axleKg: 120 }}
        onChangeWorkMax={vi.fn()}
        onChangeBench={vi.fn()}
        defaultOpen
      />,
    );
    expect(container.textContent).toContain('2 значения');
    expect(container.textContent).toContain('2 теста');

    act(() => setLocale('en'));
    try {
      expect(container.textContent).toContain('Working maxes by muscle (kg)');
      expect(container.textContent).toContain('2 values');
      expect(container.textContent).not.toContain('значения');
      expect(container.textContent).not.toContain('Рабочие максимумы');
      expect(container.textContent).toContain(
        'Working weight for 5–8 reps with 1–2 reps in reserve. If a field is empty, weights will be prescribed by RIR with no made-up numbers.',
      );
      expect(container.textContent).toContain('Strength & grip benchmarks');
      expect(container.textContent).toContain('2 tests');
      expect(container.textContent).not.toContain('Бенчмарки');
      expect(container.textContent).toContain(
        'Tests to calibrate load and level. Optional; you can fill them in later in ARM measurements.',
      );
      expect(container.textContent).toContain('Wrist flexors (cup)');
      expect(container.textContent).toContain('Biceps / elbow flexors');
      expect(container.textContent).toContain('Side pressure (kg)');
      expect(container.textContent).toContain('Pinch grip (kg)');
      expect(container.textContent).toContain('Wrist curl 1RM (lb)');
      expect(container.textContent).toContain('Pronation hold (s)');
      expect(container.textContent).toContain('Cup hold (s)');
      expect(container.textContent).toContain('CoC gripper (level)');
      expect(container.textContent).toContain('IronMind Hub (kg)');

      const cup = screen.getByLabelText('WorkMax: Wrist flexors (cup), kg') as HTMLInputElement;
      expect(cup.placeholder).toBe('kg');
      expect(cup.value).toBe('30');
      const side = screen.getByLabelText('Benchmark: Side pressure, kg') as HTMLInputElement;
      expect(side.placeholder).toBe('45');
      expect(screen.getByLabelText('Benchmark: Rolling Thunder, kg')).toBeTruthy();
      expect(screen.getByLabelText('Benchmark: Wrist curl 1RM, lb')).toBeTruthy();
      expect(screen.queryByLabelText('WorkMax: Сгибатели кисти (cup), кг')).toBeNull();
      expect(container.textContent).not.toContain('кг');
      expect(container.textContent).not.toContain('Сгибатели кисти');
      expect(container.textContent).not.toMatch(/wrist_flexors|biceps_long|side_pressure|grip_pinch|rtKg|axleKg/);
    } finally {
      act(() => setLocale('ru'));
    }

    expect(container.textContent).toContain('Рабочие максимумы по мышцам (кг)');
    expect(container.textContent).toContain('Сгибатели кисти (cup)');
    expect(container.textContent).toContain('2 значения');
  });

  it('пустые сводки и функции-сводки переключаются на EN', () => {
    const { container } = render(<ArmWorkMaxEditor onChangeWorkMax={vi.fn()} onChangeBench={vi.fn()} defaultOpen />);
    act(() => setLocale('en'));
    try {
      expect(container.textContent).toContain('not set — weights by RIR');
      expect(container.textContent).not.toContain('не задано');
      expect(armWorkMaxSummary(undefined)).toBe('not set — weights by RIR');
      expect(armWorkMaxSummary({ wrist_flexors: 30 })).toBe('1 value');
      expect(armWorkMaxSummary({ wrist_flexors: 30, pronators: 25 })).toBe('2 values');
      expect(armBenchSummary(undefined)).toBe('not set');
      expect(armBenchSummary({ rtKg: 60 })).toBe('1 test');
      expect(armBenchSummary({ rtKg: 60, axleKg: 120 })).toBe('2 tests');
    } finally {
      act(() => setLocale('ru'));
    }
  });
});

describe('ArmExerciseLibraryV2: RU по умолчанию', () => {
  it('сохраняет прежние RU-подписи, фильтры, пустое состояние и шит деталей', () => {
    const onBack = vi.fn();
    const { container } = render(<ArmExerciseLibraryV2 onBack={onBack} />);
    expect(container.querySelector('[data-arm="v2-exercise-library"]')).toBeTruthy();
    expect(norm(container.querySelector('.av2-title'))).toBe('Упражнения ARM · 167');
    expect(norm(container.querySelector('.av2-header .av2-sub'))).toBe(
      'Полный каталог: техника, «что/зачем/ошибка», безопасность, альтернативы и ориентиры отдыха. Работает офлайн.',
    );
    fireEvent.click(screen.getByRole('button', { name: '← На главную' }));
    expect(onBack).toHaveBeenCalledTimes(1);

    const search = screen.getByLabelText('Поиск по упражнениям ARM') as HTMLInputElement;
    expect(search.placeholder).toBe('Поиск: кисть, пронация, rolling thunder, хват…');
    expect(norm(container.querySelector('[data-arm="v2-exercise-count"]'))).toBe('Показано: 167 из 167');
    expect(container.querySelectorAll('[data-arm="v2-exercise-card"]')).toHaveLength(167);

    const zoneGroup = screen.getByRole('group', { name: 'Зона упражнения' });
    expect(Array.from(zoneGroup.querySelectorAll('button')).map((b) => b.textContent)).toEqual([
      'Все зоны',
      'Кисть и предплечье',
      'Пронация / супинация',
      'Стол и давление',
      'Хват и снаряды',
      'Бицепс и плечо',
      'Кор и ноги',
    ]);
    expect(within(zoneGroup).getByRole('button', { name: 'Все зоны' }).getAttribute('aria-pressed')).toBe('true');

    const equipGroup = screen.getByRole('group', { name: 'Оборудование упражнения' });
    expect(within(equipGroup).getByRole('button', { name: 'Любой инвентарь' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(within(equipGroup).getByRole('button', { name: 'Гантели' })).toBeTruthy();
    expect(within(equipGroup).getByRole('button', { name: 'Снаряд хвата' })).toBeTruthy();

    // Фильтр зоны → счётчик и кнопка сброса.
    fireEvent.click(within(zoneGroup).getByRole('button', { name: 'Кисть и предплечье' }));
    expect(within(zoneGroup).getByRole('button', { name: 'Кисть и предплечье' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(norm(container.querySelector('[data-arm="v2-exercise-count"]'))).toMatch(/^Показано: \d+ из 167$/);
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить (1)' }));
    expect(norm(container.querySelector('[data-arm="v2-exercise-count"]'))).toBe('Показано: 167 из 167');
    expect(screen.queryByRole('button', { name: /Сбросить \(/ })).toBeNull();

    // Поиск и пустое состояние.
    fireEvent.change(search, { target: { value: 'rolling thunder' } });
    expect(norm(container.querySelector('[data-arm="v2-exercise-count"]'))).toMatch(
      /^Показано: \d+ из 167 · запрос «rolling thunder»$/,
    );
    expect(container.querySelectorAll('[data-arm="v2-exercise-card"]').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('[data-arm="v2-exercise-card"]').length).toBeLessThan(167);

    fireEvent.change(search, { target: { value: 'zzzz-no-match' } });
    const empty = container.querySelector('[data-arm="v2-empty"]')!;
    expect(norm(empty)).toContain('Упражнения не найдены');
    expect(norm(empty)).toContain(
      'Измените запрос или сбросьте фильтры — в каталоге 167 упражнений по всем зонам ARM.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
    expect(norm(container.querySelector('[data-arm="v2-exercise-count"]'))).toBe('Показано: 167 из 167');

    // Карточка и шит деталей.
    const firstCard = container.querySelector('[data-arm="v2-exercise-card"]') as HTMLElement;
    expect(norm(firstCard.querySelector('.av2-exercise-open'))).toBe('Открыть технику →');
    expect(firstCard.querySelector('.av2-badge')?.getAttribute('title')).toBe('Эвристика стимул/усталость, не норма');
    expect(Array.from(firstCard.querySelectorAll('.av2-row .av2-badge')).map((b) => norm(b))).toEqual([
      'Блок / трос',
      'Кисть и предплечье',
      'средний',
    ]);
    fireEvent.click(firstCard);

    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelector('[data-arm="v2-exercise-detail"]')).toBeTruthy();
    expect(Array.from(dialog.querySelectorAll('h3.av2-card-title')).map((h) => norm(h))).toEqual([
      'Что развивает',
      'Зачем в ARM',
      'Типичная ошибка',
      'Техника выполнения',
      'Подсказки',
      'Ошибки',
      'Безопасность',
      'Альтернативы',
    ]);
    expect(Array.from(dialog.querySelectorAll('strong')).map((s) => norm(s))).toEqual([
      'Профиль качества (эвристика)',
      'Исходное положение:',
      'Выполнение:',
      'Дыхание:',
      'Отдых:',
      'Темп/акценты:',
    ]);
    const detailBadges = Array.from(dialog.querySelectorAll('.av2-row .av2-badge')).map((b) => norm(b));
    expect(detailBadges).toContain('Блок / трос');
    expect(detailBadges).toContain('Кисть и предплечье');
    expect(detailBadges).toContain('изолирующее');
    expect(detailBadges).toContain('средняя нагрузка на суставы');
    expect(detailBadges).not.toContain('med');
    expect(norm(dialog.querySelector('[data-arm="ex-quality"] .av2-sub'))).toContain(
      ' · прямой перенос на стол · суставы: средняя нагрузка на суставы · техника: средняя',
    );
    const caps = Array.from(dialog.querySelectorAll('.av2-cap')).map((p) => norm(p));
    expect(caps[0]).toMatch(/^Источник: каталог ARM/);
    expect(caps[1]).toMatch(/^Источник: .+ · опора: методика проекта$/);
    expect(norm(dialog).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Понятно' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('ArmExerciseLibraryV2: реактивное EN-переключение', () => {
  it('переводит хром, фильтры, aria-label/placeholder, пустое состояние и шит деталей', () => {
    const { container } = render(<ArmExerciseLibraryV2 onBack={vi.fn()} />);
    expect(norm(container.querySelector('.av2-title'))).toBe('Упражнения ARM · 167');

    act(() => setLocale('en'));
    try {
      expect(norm(container.querySelector('.av2-title'))).toBe('ARM exercises · 167');
      expect(norm(container.querySelector('.av2-header .av2-sub'))).toBe(
        'Full catalog: technique, "what/why/mistake", safety, alternatives and rest guidance. Works offline.',
      );
      expect(screen.getByRole('button', { name: '← Home' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: /На главную/ })).toBeNull();

      const search = screen.getByLabelText('Search ARM exercises') as HTMLInputElement;
      expect(search.placeholder).toBe('Search: wrist, pronation, rolling thunder, grip…');
      expect(container.querySelector('[aria-label="Поиск по упражнениям ARM"]')).toBeNull();
      expect(norm(container.querySelector('[data-arm="v2-exercise-count"]'))).toBe('Showing: 167 of 167');

      const zoneGroup = screen.getByRole('group', { name: 'Exercise zone' });
      expect(Array.from(zoneGroup.querySelectorAll('button')).map((b) => b.textContent)).toEqual([
        'All zones',
        'Wrist & forearm',
        'Pronation / supination',
        'Table & pressure',
        'Grip & tools',
        'Biceps & shoulder',
        'Core & legs',
      ]);
      const equipGroup = screen.getByRole('group', { name: 'Exercise equipment' });
      expect(within(equipGroup).getByRole('button', { name: 'Any equipment' })).toBeTruthy();
      expect(within(equipGroup).getByRole('button', { name: 'Dumbbells' })).toBeTruthy();
      expect(within(equipGroup).getByRole('button', { name: 'Grip tool' })).toBeTruthy();
      expect(within(equipGroup).queryByRole('button', { name: 'Гантели' })).toBeNull();

      // Карточка: EN-бейджи/подсказка/призыв.
      const firstCard = container.querySelector('[data-arm="v2-exercise-card"]') as HTMLElement;
      expect(norm(firstCard.querySelector('.av2-exercise-open'))).toBe('Open technique →');
      expect(firstCard.querySelector('.av2-badge')?.getAttribute('title')).toBe(
        'Stimulus/fatigue heuristic, not a norm',
      );
      expect(Array.from(firstCard.querySelectorAll('.av2-row .av2-badge')).map((b) => norm(b))).toEqual([
        'Cable',
        'Wrist & forearm',
        'intermediate',
      ]);

      // Шит деталей: EN-заголовки, подписи, источники и бейджи без raw enum.
      fireEvent.click(firstCard);
      const dialog = screen.getByRole('dialog');
      expect(Array.from(dialog.querySelectorAll('h3.av2-card-title')).map((h) => norm(h))).toEqual([
        'What it develops',
        'Why it matters in ARM',
        'Typical mistake',
        'How to perform',
        'Cues',
        'Mistakes',
        'Safety',
        'Alternatives',
      ]);
      expect(Array.from(dialog.querySelectorAll('strong')).map((s) => norm(s))).toEqual([
        'Quality profile (heuristic)',
        'Starting position:',
        'Execution:',
        'Breathing:',
        'Rest:',
        'Tempo / emphasis:',
      ]);
      const detailBadges = Array.from(dialog.querySelectorAll('.av2-row .av2-badge')).map((b) => norm(b));
      expect(detailBadges).toContain('Cable');
      expect(detailBadges).toContain('Wrist & forearm');
      expect(detailBadges).toContain('isolation');
      expect(detailBadges).toContain('medium joint stress');
      expect(detailBadges).not.toContain('med');
      expect(norm(dialog.querySelector('[data-arm="ex-quality"] .av2-sub'))).toContain(
        ' · direct table transfer · joints: medium joint stress · technique: medium',
      );
      const caps = Array.from(dialog.querySelectorAll('.av2-cap')).map((p) => norm(p));
      expect(caps[0]).toMatch(/^Source: каталог ARM/);
      expect(caps[1]).toMatch(/^Source: .+ · basis: project method$/);
      expect(caps.join(' ')).not.toContain('Источник:');
      expect(caps.join(' ')).not.toContain('опора:');
      expect(caps.join(' ')).not.toContain('project_method');
      fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
      expect(screen.queryByRole('dialog')).toBeNull();

      // Фильтр → сброс; поиск; пустое состояние.
      fireEvent.click(within(zoneGroup).getByRole('button', { name: 'Wrist & forearm' }));
      expect(screen.getByRole('button', { name: 'Reset (1)' })).toBeTruthy();
      expect(norm(container.querySelector('[data-arm="v2-exercise-count"]'))).toMatch(/^Showing: \d+ of 167$/);
      fireEvent.click(screen.getByRole('button', { name: 'Reset (1)' }));
      expect(norm(container.querySelector('[data-arm="v2-exercise-count"]'))).toBe('Showing: 167 of 167');

      fireEvent.change(search, { target: { value: 'rolling thunder' } });
      expect(norm(container.querySelector('[data-arm="v2-exercise-count"]'))).toMatch(
        /^Showing: \d+ of 167 · query "rolling thunder"$/,
      );
      expect(container.querySelectorAll('[data-arm="v2-exercise-card"]').length).toBeGreaterThan(0);

      fireEvent.change(search, { target: { value: 'zzzz-no-match' } });
      const empty = container.querySelector('[data-arm="v2-empty"]')!;
      expect(norm(empty)).toContain('No exercises found');
      expect(norm(empty)).toContain(
        'Change the query or reset filters — the catalog has 167 exercises across all ARM zones.',
      );
      expect(norm(empty)).not.toContain('Упражнения не найдены');
      fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
      expect(norm(container.querySelector('[data-arm="v2-exercise-count"]'))).toBe('Showing: 167 of 167');
    } finally {
      act(() => setLocale('ru'));
    }

    expect(norm(container.querySelector('.av2-title'))).toBe('Упражнения ARM · 167');
    expect(screen.getByLabelText('Поиск по упражнениям ARM')).toBeTruthy();
  });
});
