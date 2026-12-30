import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import {
  ComplianceCard,
  ProgramLibraryList,
  RuleBuilderStage,
  type BuilderRuleLike,
  type ComplianceWeek,
  type ProgramLibraryItem,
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
        <ProgramLibraryList programs={programs} onApply={vi.fn()} onPreview={vi.fn()} />
        <ComplianceCard weeks={lowWeeks} onSuggestDeload={vi.fn()} />
      </>,
    );
    expect(container.querySelector('select, input[type="checkbox"], input[type="radio"]')).toBeNull();
  });
});
