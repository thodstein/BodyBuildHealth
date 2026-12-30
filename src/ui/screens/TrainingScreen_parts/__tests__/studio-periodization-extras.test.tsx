import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import {
  ComplianceCard,
  ProgramLibraryList,
  RotationScheduleCard,
  RuleBuilderStage,
  type BuilderRuleLike,
  type ComplianceWeek,
  type ProgramLibraryItem,
  type RotationScheduleLike,
} from '../StudioPeriodizationExtras';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const baseRules: BuilderRuleLike[] = [
  {
    id: 'r1',
    name: 'Рост нагрузки',
    when: { allRepsAtTop: true, maxRir: 2 },
    then: { weightPct: 2.5, setsDelta: 1 },
  },
  {
    id: 'r2',
    name: 'Пропуск повторов',
    when: { missedReps: true },
    then: { deload: true, deloadPct: 10 },
  },
];

describe('RuleBuilderStage — конструктор правил', () => {
  it('рисует правила с именем и сводкой «когда … → тогда …», удаление и добавление иммутабельны', () => {
    const onChange = vi.fn();
    render(<RuleBuilderStage rules={baseRules} onChange={onChange} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Конструктор правил' })).not.toBeNull();
    expect(screen.getByText('Рост нагрузки')).not.toBeNull();
    expect(screen.getByText('Пропуск повторов')).not.toBeNull();
    expect(
      screen.getByText('когда все повторы на верхней границе, RIR ≤ 2 → тогда вес +2,5%, подходы +1'),
    ).not.toBeNull();
    expect(screen.getByText('когда пропущены повторы → тогда делод, делод 10%')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Удалить правило: Рост нагрузки' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const removedArg = onChange.mock.calls[0][0] as BuilderRuleLike[];
    expect(removedArg).not.toBe(baseRules);
    expect(removedArg).toHaveLength(1);
    expect(removedArg[0].id).toBe('r2');
    expect(baseRules).toHaveLength(2);
    expect(baseRules[0].id).toBe('r1');

    onChange.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Добавить правило' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const addedArg = onChange.mock.calls[0][0] as BuilderRuleLike[];
    expect(addedArg).not.toBe(baseRules);
    expect(addedArg).toHaveLength(3);
    expect(addedArg[0]).toBe(baseRules[0]);
    expect(addedArg[1]).toBe(baseRules[1]);
    expect(addedArg[2].id).toBe('rule_3');
    expect(addedArg[2].name).toBe('Правило 3');
    expect(addedArg[2].when.allRepsAtTop).toBe(true);
    expect(addedArg[2].then.weightPct).toBe(2.5);
    expect(baseRules).toHaveLength(2);
  });

  it('пустой список показывает EmptyState, добавление из пустого создаёт первое правило', () => {
    const onChange = vi.fn();
    render(<RuleBuilderStage rules={[]} onChange={onChange} />);
    expect(screen.getByText('Правил пока нет')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Добавить правило' }));
    const arg = onChange.mock.calls[0][0] as BuilderRuleLike[];
    expect(arg).toHaveLength(1);
    expect(arg[0].id).toBe('rule_1');
    expect(arg[0].name).toBe('Правило 1');
  });

  it('текстовые тумблеры условий и делаода c aria-pressed меняют вложенные поля иммутабельно', () => {
    const onChange = vi.fn();
    const { container } = render(<RuleBuilderStage rules={baseRules} onChange={onChange} />);
    const items = container.querySelectorAll('.tstudio-period-rule');
    expect(items).toHaveLength(2);
    const first = within(items[0] as HTMLElement);
    const second = within(items[1] as HTMLElement);

    const allReps = first.getByRole('button', { name: 'Все повторы' });
    expect(allReps.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(allReps);
    expect(onChange).toHaveBeenCalledTimes(1);
    const arg1 = onChange.mock.calls[0][0] as BuilderRuleLike[];
    expect(arg1).not.toBe(baseRules);
    expect(arg1[0]).not.toBe(baseRules[0]);
    expect(arg1[0].when).not.toBe(baseRules[0].when);
    expect(arg1[0].when.allRepsAtTop).toBe(false);
    expect(arg1[1]).toBe(baseRules[1]);
    expect(baseRules[0].when.allRepsAtTop).toBe(true);

    onChange.mockClear();
    const missed = first.getByRole('button', { name: 'Пропущены' });
    expect(missed.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(missed);
    const arg2 = onChange.mock.calls[0][0] as BuilderRuleLike[];
    expect(arg2[0].when.missedReps).toBe(true);
    expect(arg2[0].when.allRepsAtTop).toBe(true);
    expect(baseRules[0].when.missedReps).toBeUndefined();

    onChange.mockClear();
    const deload = second.getByRole('button', { name: 'Делоад' });
    expect(deload.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(deload);
    const arg3 = onChange.mock.calls[0][0] as BuilderRuleLike[];
    expect(arg3[1]).not.toBe(baseRules[1]);
    expect(arg3[1].then).not.toBe(baseRules[1].then);
    expect(arg3[1].then.deload).toBe(false);
    expect(arg3[0]).toBe(baseRules[0]);
    expect(baseRules[1].then.deload).toBe(true);
  });

  it('числовые поля через Stepper меняют правило иммутабельно (ввод и кнопка шага)', () => {
    const onChange = vi.fn();
    const { container } = render(<RuleBuilderStage rules={baseRules} onChange={onChange} />);
    const first = within(container.querySelectorAll('.tstudio-period-rule')[0] as HTMLElement);

    const rirInput = first.getByRole('spinbutton', { name: 'Макс. RIR' }) as HTMLInputElement;
    expect(rirInput.value).toBe('2');
    fireEvent.change(rirInput, { target: { value: '4' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    const arg1 = onChange.mock.calls[0][0] as BuilderRuleLike[];
    expect(arg1[0]).not.toBe(baseRules[0]);
    expect(arg1[0].when).not.toBe(baseRules[0].when);
    expect(arg1[0].when.maxRir).toBe(4);
    expect(arg1[0].then.weightPct).toBe(2.5);
    expect(arg1[1]).toBe(baseRules[1]);
    expect(baseRules[0].when.maxRir).toBe(2);

    onChange.mockClear();
    fireEvent.click(first.getByRole('button', { name: 'Вес, %: увеличить' }));
    const arg2 = onChange.mock.calls[0][0] as BuilderRuleLike[];
    expect(arg2[0].then.weightPct).toBe(3);
    expect(arg2[0].when.maxRir).toBe(2);
    expect(arg2[0].then).not.toBe(baseRules[0].then);
    expect(baseRules[0].then.weightPct).toBe(2.5);

    onChange.mockClear();
    fireEvent.click(first.getByRole('button', { name: 'Подходы Δ: уменьшить' }));
    const arg3 = onChange.mock.calls[0][0] as BuilderRuleLike[];
    expect(arg3[0].then.setsDelta).toBe(0);
    expect(baseRules[0].then.setsDelta).toBe(1);
  });

  it('DSL: тумблер показывает textarea с подписью, изменение и «Применить DSL» вызывают onDslChange', () => {
    const onDslChange = vi.fn();
    const onToggleDsl = vi.fn();
    const baseProps = {
      rules: baseRules,
      onChange: vi.fn(),
      dslText: 'WHEN allReps THEN +2.5%',
      onDslChange,
      onToggleDsl,
    };
    const { rerender } = render(<RuleBuilderStage {...baseProps} showDsl={false} />);
    expect(screen.queryByLabelText('DSL правил')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Показать DSL' }));
    expect(onToggleDsl).toHaveBeenCalledTimes(1);

    rerender(<RuleBuilderStage {...baseProps} showDsl />);
    expect(screen.queryByRole('button', { name: 'Показать DSL' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Скрыть DSL' })).not.toBeNull();
    const textarea = screen.getByLabelText('DSL правил') as HTMLTextAreaElement;
    expect(textarea.value).toBe('WHEN allReps THEN +2.5%');

    fireEvent.change(textarea, { target: { value: 'WHEN missed THEN deload' } });
    expect(onDslChange).toHaveBeenCalledWith('WHEN missed THEN deload');

    onDslChange.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Применить DSL' }));
    expect(onDslChange).toHaveBeenCalledWith('WHEN allReps THEN +2.5%');
  });

  it('ошибки показываются списком внутри Note, прогноз недель — таблицей', () => {
    const previewWeeks = [
      { week: 1, weightKg: 100, sets: 4, repTarget: 8, action: 'Старт' },
      { week: 2, weightKg: 102.5, sets: 4, repTarget: 8, action: 'Рост веса' },
    ];
    render(
      <RuleBuilderStage
        rules={baseRules}
        onChange={vi.fn()}
        errors={['Строка 2: неизвестное условие', 'Нет действия в правиле 3']}
        previewWeeks={previewWeeks}
      />,
    );

    const note = screen.getByRole('note');
    expect(within(note).getByText('Строка 2: неизвестное условие')).not.toBeNull();
    expect(within(note).getByText('Нет действия в правиле 3')).not.toBeNull();

    const table = screen.getByRole('table', { name: 'Прогноз по неделям' });
    expect(within(table).getByText('Неделя')).not.toBeNull();
    expect(within(table).getByText('Вес, кг')).not.toBeNull();
    expect(within(table).getByText('Подходы')).not.toBeNull();
    expect(within(table).getByText('Повторы')).not.toBeNull();
    expect(within(table).getByText('Действие')).not.toBeNull();
    const rows = table.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('100');
    expect(rows[0].textContent).toContain('Старт');
    expect(within(table).getByText('102,5')).not.toBeNull();
    expect(within(table).getByText('Рост веса')).not.toBeNull();
  });
});

const programs: ProgramLibraryItem[] = [
  {
    id: 'ss',
    name: 'Starting Strength',
    goal: 'strength',
    level: 'beginner',
    daysPerWeek: 3,
    weeks: 12,
    description: 'Линейная прогрессия базовых движений',
  },
  {
    id: 'hyp',
    name: 'Hypertrophy Block',
    goal: 'hypertrophy',
    level: 'intermediate',
    daysPerWeek: 4,
    weeks: 8,
    description: 'Объёмный блок на массу',
  },
  {
    id: 'pl',
    name: 'Powerlifting Peak',
    goal: 'powerlifting',
    level: 'advanced',
    daysPerWeek: 5,
    weeks: 10,
    description: 'Пиковая подготовка к старту',
  },
];

describe('ProgramLibraryList — библиотека программ', () => {
  it('показывает поля программы и фильтрует по поиску, цели и уровню', () => {
    render(<ProgramLibraryList programs={programs} onApply={vi.fn()} onPreview={vi.fn()} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Библиотека программ' })).not.toBeNull();
    const table = screen.getByRole('table', { name: 'Библиотека программ' });
    expect(within(table).getByText('Starting Strength')).not.toBeNull();
    expect(within(table).getByText('Hypertrophy Block')).not.toBeNull();
    expect(within(table).getByText('Powerlifting Peak')).not.toBeNull();

    const ssRow = within(table).getByText('Starting Strength').closest('tr') as HTMLTableRowElement;
    const ss = within(ssRow);
    expect(ss.getByText('Линейная прогрессия базовых движений')).not.toBeNull();
    expect(ss.getByText('Сила')).not.toBeNull();
    expect(ss.getByText('Новичок')).not.toBeNull();
    expect(ss.getByText('3')).not.toBeNull();
    expect(ss.getByText('12')).not.toBeNull();

    const search = screen.getByLabelText('Поиск программ');
    fireEvent.change(search, { target: { value: 'масс' } });
    expect(screen.getByText('Hypertrophy Block')).not.toBeNull();
    expect(screen.queryByText('Starting Strength')).toBeNull();
    expect(screen.queryByText('Powerlifting Peak')).toBeNull();
    fireEvent.change(search, { target: { value: '' } });
    expect(screen.getByText('Starting Strength')).not.toBeNull();

    const goalGroup = screen.getByRole('group', { name: 'Фильтр по цели' });
    fireEvent.click(within(goalGroup).getByRole('button', { name: 'Сила' }));
    expect(within(goalGroup).getByRole('button', { name: 'Сила' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(goalGroup).getByRole('button', { name: 'Все' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('Starting Strength')).not.toBeNull();
    expect(screen.queryByText('Hypertrophy Block')).toBeNull();
    fireEvent.click(within(goalGroup).getByRole('button', { name: 'Все' }));
    expect(screen.getByText('Hypertrophy Block')).not.toBeNull();

    const levelGroup = screen.getByRole('group', { name: 'Фильтр по уровню' });
    fireEvent.click(within(levelGroup).getByRole('button', { name: 'Средний' }));
    expect(screen.getByText('Hypertrophy Block')).not.toBeNull();
    expect(screen.queryByText('Starting Strength')).toBeNull();
    expect(screen.queryByText('Powerlifting Peak')).toBeNull();
    fireEvent.click(within(levelGroup).getByRole('button', { name: 'Все' }));
    expect(screen.getByText('Powerlifting Peak')).not.toBeNull();
  });

  it('кнопки «Применить» и «Превью» вызывают колбэки, selectedId подсвечивает строку', () => {
    const onApply = vi.fn();
    const onPreview = vi.fn();
    render(<ProgramLibraryList programs={programs} onApply={onApply} onPreview={onPreview} selectedId="hyp" />);

    const table = screen.getByRole('table', { name: 'Библиотека программ' });
    const hypRow = within(table).getByText('Hypertrophy Block').closest('tr') as HTMLTableRowElement;
    expect(hypRow.getAttribute('data-active')).toBe('true');
    fireEvent.click(within(hypRow).getByRole('button', { name: 'Применить' }));
    expect(onApply).toHaveBeenCalledWith('hyp');
    fireEvent.click(within(hypRow).getByRole('button', { name: 'Превью' }));
    expect(onPreview).toHaveBeenCalledWith('hyp');

    cleanup();
    render(<ProgramLibraryList programs={programs} onApply={onApply} />);
    expect(screen.queryByRole('button', { name: 'Превью' })).toBeNull();
  });

  it('пустая библиотека и пустой результат фильтра показывают EmptyState', () => {
    const { rerender } = render(<ProgramLibraryList programs={[]} onApply={vi.fn()} />);
    expect(screen.getByText('Библиотека пуста')).not.toBeNull();
    expect(screen.queryByRole('table', { name: 'Библиотека программ' })).toBeNull();

    rerender(<ProgramLibraryList programs={programs} onApply={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Поиск программ'), { target: { value: 'несуществующее' } });
    expect(screen.getByText('Ничего не найдено')).not.toBeNull();
    expect(screen.queryByRole('table', { name: 'Библиотека программ' })).toBeNull();
  });
});

const programsWithV2: ProgramLibraryItem[] = [
  ...programs,
  {
    id: 'lib2_gzclp',
    name: 'GZCLP — T1/T2/T3 (4 дня)',
    goal: 'strength',
    level: 'beginner',
    daysPerWeek: 4,
    weeks: 8,
    description: 'Линейная прогрессия T1/T2/T3',
    library: 'v2',
    sourceNote: 'Шаблон по мотивам GZCLP — не официальный план; ориентир.',
  },
  {
    id: 'lib2_ppl6_hypertrophy',
    name: 'PPL — Push/Pull/Legs 6 дней',
    goal: 'hypertrophy',
    level: 'advanced',
    daysPerWeek: 6,
    weeks: 8,
    description: 'Push/Pull/Legs дважды в неделю',
    library: 'v2',
    sourceNote: 'Шаблон по мотивам PPL — не официальный план; ориентир.',
  },
];

describe('ProgramLibraryList — v2-шаблоны (L-Pd2)', () => {
  it('фильтр источника «База» / «v2: …» разделяет списки и показывает sourceNote', () => {
    render(<ProgramLibraryList programs={programsWithV2} onApply={vi.fn()} onCloneAndEdit={vi.fn()} />);
    const sourceGroup = screen.getByRole('group', { name: 'Источник программ' });
    expect(within(sourceGroup).getByRole('button', { name: 'Все' }).getAttribute('aria-pressed')).toBe('true');
    const v2Btn = within(sourceGroup).getByRole('button', { name: 'v2: GZCLP · nSuns · PPL · U/L · RP' });
    expect(v2Btn.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('GZCLP — T1/T2/T3 (4 дня)')).not.toBeNull();
    expect(screen.getByText('Starting Strength')).not.toBeNull();
    expect(screen.getByText('Шаблон по мотивам GZCLP — не официальный план; ориентир.')).not.toBeNull();

    fireEvent.click(v2Btn);
    expect(v2Btn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('GZCLP — T1/T2/T3 (4 дня)')).not.toBeNull();
    expect(screen.getByText('PPL — Push/Pull/Legs 6 дней')).not.toBeNull();
    expect(screen.queryByText('Starting Strength')).toBeNull();

    fireEvent.click(within(sourceGroup).getByRole('button', { name: 'База' }));
    expect(screen.getByText('Starting Strength')).not.toBeNull();
    expect(screen.queryByText('GZCLP — T1/T2/T3 (4 дня)')).toBeNull();
  });

  it('«Клонировать и редактировать» есть только у v2-строк и вызывает onCloneAndEdit', () => {
    const onCloneAndEdit = vi.fn();
    render(<ProgramLibraryList programs={programsWithV2} onApply={vi.fn()} onCloneAndEdit={onCloneAndEdit} />);
    const table = screen.getByRole('table', { name: 'Библиотека программ' });
    const baseRow = within(table).getByText('Starting Strength').closest('tr') as HTMLTableRowElement;
    expect(within(baseRow).queryByRole('button', { name: 'Клонировать и редактировать' })).toBeNull();
    const v2Row = within(table).getByText('GZCLP — T1/T2/T3 (4 дня)').closest('tr') as HTMLTableRowElement;
    fireEvent.click(within(v2Row).getByRole('button', { name: 'Клонировать и редактировать' }));
    expect(onCloneAndEdit).toHaveBeenCalledWith('lib2_gzclp');

    cleanup();
    render(<ProgramLibraryList programs={programsWithV2} onApply={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Клонировать и редактировать' })).toBeNull();
  });

  it('у базовой библиотеки без v2-шаблонов фильтра источника нет', () => {
    render(<ProgramLibraryList programs={programs} onApply={vi.fn()} />);
    expect(screen.queryByRole('group', { name: 'Источник программ' })).toBeNull();
  });
});

const rotationWeekdays: RotationScheduleLike = {
  version: 1,
  mode: 'weekdays',
  weekdays: [0, 2, 4],
  activeDayIndex: 0,
  log: [],
  moved: [],
};

const rotationBaseProps = {
  programDays: ['Верх тела', 'Низ тела'],
  schedule: rotationWeekdays,
  today: '2026-01-05',
  nextDate: '2026-01-05',
  nextDayIndex: 0,
  onModeChange: vi.fn(),
  onWeekdayChange: vi.fn(),
  onMove: vi.fn(),
};

describe('RotationScheduleCard — ротации и гибкое расписание (L-Pd3)', () => {
  it('без программы — честное «Выберите программу…», без контролов', () => {
    render(<RotationScheduleCard {...rotationBaseProps} programDays={[]} nextDate={null} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Ротации и гибкое расписание' })).not.toBeNull();
    expect(screen.getByText('Выберите программу…')).not.toBeNull();
    expect(screen.queryByRole('group', { name: 'Режим расписания' })).toBeNull();
    expect(screen.queryByLabelText('Перенести на…')).toBeNull();
  });

  it('переключатель «Дни недели» / «Ротация A/B/C» с aria-pressed, следующая сессия и выбор дня недели', () => {
    const onModeChange = vi.fn();
    const onWeekdayChange = vi.fn();
    render(
      <RotationScheduleCard
        {...rotationBaseProps}
        completedInCycle={1}
        history={[]}
        onModeChange={onModeChange}
        onWeekdayChange={onWeekdayChange}
        onSkip={vi.fn()}
      />,
    );

    const modes = screen.getByRole('group', { name: 'Режим расписания' });
    const wdBtn = within(modes).getByRole('button', { name: 'Дни недели' });
    const rotBtn = within(modes).getByRole('button', { name: 'Ротация A/B/C' });
    expect(wdBtn.getAttribute('aria-pressed')).toBe('true');
    expect(rotBtn.getAttribute('aria-pressed')).toBe('false');

    const nextLine = screen.getByText(/Следующая:/);
    expect(nextLine.textContent).toContain('Верх тела');
    expect(nextLine.textContent).toContain('2026-01-05');
    expect(screen.getByText(/В текущем цикле: 1/)).not.toBeNull();

    const day1 = screen.getByRole('group', { name: 'День 1: Верх тела — день недели' });
    expect(within(day1).getByRole('button', { name: 'Пн' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(day1).getByRole('button', { name: 'Ср' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(within(day1).getByRole('button', { name: 'Сб' }));
    expect(onWeekdayChange).toHaveBeenCalledWith(0, 5);

    const day2 = screen.getByRole('group', { name: 'День 2: Низ тела — день недели' });
    expect(within(day2).getByRole('button', { name: 'Ср' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(day2).getByRole('button', { name: 'Пт' }).getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(rotBtn);
    expect(onModeChange).toHaveBeenCalledWith('rotation');
    fireEvent.click(wdBtn);
    expect(onModeChange).toHaveBeenCalledWith('weekdays');
  });

  it('режим ротации скрывает выбор дней недели и показывает правило круга', () => {
    const schedule: RotationScheduleLike = {
      version: 1,
      mode: 'rotation',
      weekdays: [0, 2, 4],
      activeDayIndex: 1,
      log: [],
      moved: [],
    };
    render(
      <RotationScheduleCard
        {...rotationBaseProps}
        programDays={['A', 'B', 'C']}
        schedule={schedule}
        nextDayIndex={1}
        nextDate="2026-01-05"
      />,
    );
    const modes = screen.getByRole('group', { name: 'Режим расписания' });
    expect(within(modes).getByRole('button', { name: 'Ротация A/B/C' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(modes).getByRole('button', { name: 'Дни недели' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByRole('group', { name: 'Дни недели программы' })).toBeNull();
    expect(screen.getByText(/Ротация идёт по кругу/)).not.toBeNull();
    expect(screen.getByText(/Следующая:/).textContent).toContain('B');
  });

  it('«Перенести на…»: валидация даты, onMove, статус; пропуск и история до 3 записей', () => {
    const onMove = vi.fn();
    const onSkip = vi.fn();
    const history = [
      { kind: 'move' as const, date: '2026-01-07', fromDate: '2026-01-05', dayIndex: 0 },
      { kind: 'skip' as const, date: '2026-01-02', dayIndex: 1 },
      { kind: 'move' as const, date: '2026-01-01', fromDate: '2025-12-31', dayIndex: 0 },
      { kind: 'skip' as const, date: '2025-12-29', dayIndex: 0 },
    ];
    render(<RotationScheduleCard {...rotationBaseProps} history={history} onMove={onMove} onSkip={onSkip} />);

    const moveBtn = screen.getByRole('button', { name: 'Перенести' });
    expect(moveBtn).toBeDisabled();
    const dateInput = screen.getByLabelText('Перенести на…') as HTMLInputElement;
    expect(dateInput.min).toBe('2026-01-05');

    // прошедшая дата → предупреждение, onMove не вызывается
    fireEvent.change(dateInput, { target: { value: '2026-01-04' } });
    fireEvent.click(moveBtn);
    expect(onMove).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toContain('не раньше');

    // совпадает со следующей сессией → предупреждение
    fireEvent.change(dateInput, { target: { value: '2026-01-05' } });
    fireEvent.click(moveBtn);
    expect(onMove).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toContain('уже стоит');

    // будущая дата → перенос + статус, поле очищается
    fireEvent.change(dateInput, { target: { value: '2026-01-09' } });
    fireEvent.click(moveBtn);
    expect(onMove).toHaveBeenCalledWith('2026-01-09');
    expect(screen.getByRole('status').textContent).toBe('Сессия перенесена на 2026-01-09');
    expect((screen.getByLabelText('Перенести на…') as HTMLInputElement).value).toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'Пропустить' }));
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status').textContent).toContain('Сессия пропущена');

    const list = screen.getByRole('list', { name: 'Последние переносы и пропуски' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0].textContent).toContain('Перенос: Верх тела · 2026-01-05 → 2026-01-07');
    expect(items[1].textContent).toContain('Пропуск: Низ тела · 2026-01-02');
    expect(items[2].textContent).toContain('Перенос: Верх тела · 2025-12-31 → 2026-01-01');
    expect(within(list).queryByText(/2025-12-29/)).toBeNull();
    expect(screen.getByText(/Расписание хранится локально/)).not.toBeNull();
  });

  it('отклонённый перенос не объявляет успех: onMove=false и нереальная дата 2026-02-31', () => {
    const onMove = vi.fn(() => false);
    render(<RotationScheduleCard {...rotationBaseProps} onMove={onMove} />);
    const input = screen.getByLabelText('Перенести на…') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '2026-01-09' } });
    fireEvent.click(screen.getByRole('button', { name: 'Перенести' }));
    expect(onMove).toHaveBeenCalledWith('2026-01-09');
    const status = screen.getByRole('status').textContent || '';
    expect(status).toContain('Не удалось перенести');
    expect(status).not.toContain('Сессия перенесена');

    cleanup();
    const onMove2 = vi.fn();
    render(<RotationScheduleCard {...rotationBaseProps} onMove={onMove2} />);
    const input2 = screen.getByLabelText('Перенести на…') as HTMLInputElement;
    // 2026-02-31 проходит regex YYYY-MM-DD, но не существует как календарная дата.
    fireEvent.change(input2, { target: { value: '2026-02-31' } });
    fireEvent.click(screen.getByRole('button', { name: 'Перенести' }));
    expect(onMove2).not.toHaveBeenCalled();
    expect(screen.queryByText(/Сессия перенесена/)).toBeNull();
    // jsdom может нормализовать невалидную дату поля в пустую строку (кнопка disabled) —
    // успеха нет в любом случае; при сохранённом значении показывается предупреждение.
    if (input2.value === '2026-02-31') {
      expect(screen.getByRole('status').textContent).toContain('корректную дату');
    }
  });

  it('ошибка сохранения показывается честным Note', () => {
    render(<RotationScheduleCard {...rotationBaseProps} saveFailed />);
    expect(screen.getByRole('note').textContent).toContain('Не удалось сохранить расписание локально');
  });
});

const goodWeeks: ComplianceWeek[] = [
  { week: 1, planned: 20, done: 18, adherencePct: 90 },
  { week: 2, planned: 20, done: 14, adherencePct: 70 },
];

const lowWeeks: ComplianceWeek[] = [
  { week: 1, planned: 20, done: 16, adherencePct: 80 },
  { week: 2, planned: 20, done: 10, adherencePct: 50 },
  { week: 3, planned: 20, done: 12, adherencePct: 60 },
];

describe('ComplianceCard — соблюдение плана', () => {
  it('считает средний адхеренс и показывает таблицу недель без ложной тревоги при 70%', () => {
    render(<ComplianceCard weeks={goodWeeks} onSuggestDeload={vi.fn()} />);

    const metrics = screen.getByRole('group', { name: 'Сводка выполнения плана' });
    expect(within(metrics).getByText('Средний адхеренс')).not.toBeNull();
    expect(within(metrics).getByText('80%')).not.toBeNull();
    expect(within(metrics).getByText('2')).not.toBeNull();

    const table = screen.getByRole('table', { name: 'Выполнение по неделям' });
    expect(within(table).getByText('Неделя')).not.toBeNull();
    expect(within(table).getByText('План')).not.toBeNull();
    expect(within(table).getByText('Сделано')).not.toBeNull();
    expect(within(table).getByText('Выполнение')).not.toBeNull();
    expect(within(table).getByText('90%')).not.toBeNull();
    expect(within(table).getByText('70%')).not.toBeNull();
    expect(table.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(screen.queryByRole('note')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Предложить делод' })).toBeNull();
  });

  it('при неделях ниже 70% показывает Note про делод и кнопку «Предложить делод»', () => {
    const onSuggestDeload = vi.fn();
    const { rerender } = render(<ComplianceCard weeks={lowWeeks} onSuggestDeload={onSuggestDeload} />);

    const metrics = screen.getByRole('group', { name: 'Сводка выполнения плана' });
    expect(within(metrics).getByText('63,3%')).not.toBeNull();

    const note = screen.getByRole('note');
    const noteText = note.textContent || '';
    expect(noteText).toContain('ниже 70%');
    expect(noteText).toContain('№2 — 50%');
    expect(noteText).toContain('№3 — 60%');
    expect(noteText).toContain('Возможен делод');

    const table = screen.getByRole('table', { name: 'Выполнение по неделям' });
    expect(within(table).getAllByText('ниже 70%')).toHaveLength(2);
    expect(within(table).getByText('50%')).not.toBeNull();
    expect(within(table).getByText('60%')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Предложить делод' }));
    expect(onSuggestDeload).toHaveBeenCalledTimes(1);

    rerender(<ComplianceCard weeks={lowWeeks} />);
    expect(screen.queryByRole('button', { name: 'Предложить делод' })).toBeNull();
  });

  it('идущая неделя не тянет вниз средний адхеренс: 0% в понедельник при завершённой 100% → 100%, тон ok', () => {
    const weeks: ComplianceWeek[] = [
      { week: 1, planned: 2, done: 2, adherencePct: 100, finished: true, inProgress: false },
      { week: 2, planned: 4, done: 0, adherencePct: 0, finished: false, inProgress: true },
    ];
    const { container } = render(<ComplianceCard weeks={weeks} onSuggestDeload={vi.fn()} />);

    const metrics = screen.getByRole('group', { name: 'Сводка выполнения плана' });
    expect(within(metrics).queryByText('0%')).toBeNull();
    const avg = within(metrics).getByText('100%');
    expect(avg.closest('.tstudio-metric-v')?.getAttribute('data-tone')).toBe('ok');
    expect(within(metrics).getByText('Среднее выполнение по завершённым неделям')).not.toBeNull();
    expect(within(metrics).getByText('2')).not.toBeNull();

    // идущая неделя видна в таблице с тегом «идёт», но не в Note и не в делоде
    const table = screen.getByRole('table', { name: 'Выполнение по неделям' });
    expect(within(table).getByText('0%')).not.toBeNull();
    expect(within(table).getAllByText('идёт')).toHaveLength(1);
    expect(screen.queryByRole('note')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Предложить делод' })).toBeNull();
    expect(container.querySelector('.tstudio-metric-v[data-tone="warn"]')).toBeNull();
  });

  it('только идущая неделя: средний адхеренс — «—» с явной подсказкой, тон neutral, делода нет', () => {
    const weeks: ComplianceWeek[] = [
      { week: 1, planned: 4, done: 0, adherencePct: 0, finished: false, inProgress: true },
    ];
    const { container } = render(<ComplianceCard weeks={weeks} onSuggestDeload={vi.fn()} />);

    const metrics = screen.getByRole('group', { name: 'Сводка выполнения плана' });
    expect(within(metrics).getByText('Средний адхеренс')).not.toBeNull();
    expect(within(metrics).getByText('—')).not.toBeNull();
    expect(within(metrics).queryByText('0%')).toBeNull();
    expect(within(metrics).getByText('Нет завершённых недель — идущая неделя не усредняется')).not.toBeNull();
    expect(container.querySelector('.tstudio-metric-v[data-tone="neutral"]')).not.toBeNull();
    expect(container.querySelector('.tstudio-metric-v[data-tone="warn"]')).toBeNull();

    const table = screen.getByRole('table', { name: 'Выполнение по неделям' });
    expect(within(table).getByText('0%')).not.toBeNull();
    expect(within(table).getByText('идёт')).not.toBeNull();
    expect(screen.queryByRole('note')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Предложить делод' })).toBeNull();
  });

  it('среднее только по завершённым: 100% и 60% + идущая 0% → 80% (ok), низкая неделя одна — №2', () => {
    const weeks: ComplianceWeek[] = [
      { week: 1, planned: 2, done: 2, adherencePct: 100, finished: true, inProgress: false },
      { week: 2, planned: 5, done: 3, adherencePct: 60, finished: true, inProgress: false },
      { week: 3, planned: 4, done: 0, adherencePct: 0, finished: false, inProgress: true },
    ];
    render(<ComplianceCard weeks={weeks} onSuggestDeload={vi.fn()} />);

    const metrics = screen.getByRole('group', { name: 'Сводка выполнения плана' });
    const avg = within(metrics).getByText('80%');
    expect(avg.closest('.tstudio-metric-v')?.getAttribute('data-tone')).toBe('ok');
    const note = screen.getByRole('note').textContent || '';
    expect(note).toContain('№2 — 60%');
    expect(note).not.toContain('№3');
    expect(screen.getByRole('button', { name: 'Предложить делод' })).not.toBeNull();
  });

  it('без недель показывает EmptyState и не рисует таблицу', () => {
    render(<ComplianceCard weeks={[]} onSuggestDeload={vi.fn()} />);
    expect(screen.getByText('Нет данных о выполнении')).not.toBeNull();
    expect(screen.queryByRole('table', { name: 'Выполнение по неделям' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Сводка выполнения плана' })).toBeNull();
  });
});

describe('StudioPeriodizationExtras — отсутствие нативных контролов и запрещённых стилей', () => {
  it('в разметке нет нативных select/checkbox, а в TSX/CSS нет raw hex и градиентов', () => {
    const tsx = fs.readFileSync(
      path.join(process.cwd(), 'src/ui/screens/TrainingScreen_parts/StudioPeriodizationExtras.tsx'),
      'utf8',
    );
    const css = fs.readFileSync(
      path.join(process.cwd(), 'src/ui/screens/TrainingScreen_parts/StudioPeriodizationExtras.css'),
      'utf8',
    );
    expect(tsx).not.toMatch(/<select\b|type=["']checkbox["']/i);
    expect(tsx).not.toMatch(/TODO|FIXME/);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/gradient\s*\(|backdrop-filter/i);

    const { container } = render(
      <>
        <RuleBuilderStage rules={baseRules} onChange={vi.fn()} showDsl dslText="rule" />
        <ProgramLibraryList programs={programsWithV2} onApply={vi.fn()} onPreview={vi.fn()} onCloneAndEdit={vi.fn()} />
        <RotationScheduleCard {...rotationBaseProps} history={[{ kind: 'skip', date: '2026-01-02', dayIndex: 0 }]} />
        <ComplianceCard weeks={lowWeeks} onSuggestDeload={vi.fn()} />
      </>,
    );
    expect(container.querySelector('select, input[type="checkbox"], input[type="radio"]')).toBeNull();
  });
});
