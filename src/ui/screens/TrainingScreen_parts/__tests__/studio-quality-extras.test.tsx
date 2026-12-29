import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import {
  AutoFixQueue,
  ProgramCompare,
  QualityMasthead,
  type AutoFixDiff,
  type AutoFixItem,
  type CompareProgramSide,
  type QualityMastheadProps,
} from '../StudioQualityExtras';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const topIssues: QualityMastheadProps['topIssues'] = [
  { id: 'no-deload', severity: 'critical', message: 'Нет разгрузочной недели в мезоцикле' },
  { id: 'back-low', severity: 'warning', message: 'Объём спины ниже MEV' },
  { id: 'freq-chest', severity: 'info', message: 'Частота груди 1×/нед' },
  { id: 'extra', severity: 'warning', message: 'Четвёртое замечание не должно попасть в топ-3' },
];

describe('QualityMasthead — шапка оценки качества', () => {
  it('рендерит оценку /100, класс, дельту текстом и топ-3 замечаний с подписями важности', () => {
    const onExplain = vi.fn();
    render(<QualityMasthead score={82} grade="Хорошо" delta={4} topIssues={topIssues} onExplain={onExplain} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Качество плана' })).not.toBeNull();
    expect(screen.getByText('82')).not.toBeNull();
    expect(screen.getByText('/ 100')).not.toBeNull();
    expect(screen.getByText('Хорошо')).not.toBeNull();
    expect(screen.getByText('+4')).not.toBeNull();
    expect(screen.getByText('выше прошлой оценки')).not.toBeNull();

    expect(screen.getByText('Критично')).not.toBeNull();
    expect(screen.getByText('Внимание')).not.toBeNull();
    expect(screen.getByText('Инфо')).not.toBeNull();
    expect(screen.getByText('Нет разгрузочной недели в мезоцикле')).not.toBeNull();
    expect(screen.getByText('Объём спины ниже MEV')).not.toBeNull();
    expect(screen.getByText('Частота груди 1×/нед')).not.toBeNull();
    expect(screen.queryByText('Четвёртое замечание не должно попасть в топ-3')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Как считается оценка' }));
    expect(onExplain).toHaveBeenCalledTimes(1);
  });

  it('без оценки показывает «—» и честную подсказку, без onExplain кнопки нет', () => {
    const { container } = render(<QualityMasthead score={null} topIssues={[]} />);

    const scoreNode = container.querySelector('.tstudio-quality-score-v');
    expect(scoreNode?.textContent).toBe('—');
    expect(screen.queryByText('/ 100')).toBeNull();
    expect(screen.getByText('Оценка не рассчитана')).not.toBeNull();
    expect(screen.getByText(/Оценка ещё не рассчитана: данных для проверки плана пока нет/)).not.toBeNull();
    expect(screen.getByText('Замечаний нет — план соответствует проверкам.')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Как считается оценка' })).toBeNull();
    expect(screen.getByText('нет данных о прошлой оценке')).not.toBeNull();
  });

  it('отрицательная и нулевая дельта подписаны словами, а не только цветом', () => {
    const { rerender } = render(<QualityMasthead score={70} delta={-2.5} topIssues={[]} />);
    expect(screen.getByText('-2,5')).not.toBeNull();
    expect(screen.getByText('ниже прошлой оценки')).not.toBeNull();

    rerender(<QualityMasthead score={70} delta={0} topIssues={[]} />);
    expect(screen.getByText('0')).not.toBeNull();
    expect(screen.getByText('без изменений')).not.toBeNull();

    rerender(<QualityMasthead score={70} delta={null} topIssues={[]} />);
    expect(screen.getByText('нет данных о прошлой оценке')).not.toBeNull();
  });

  it('неизвестная важность замечания показывается как «Инфо»', () => {
    render(<QualityMasthead score={50} topIssues={[{ message: 'Нестандартное замечание', severity: 'custom' }]} />);
    expect(screen.getByText('Инфо')).not.toBeNull();
    expect(screen.getByText('Нестандартное замечание')).not.toBeNull();
  });
});

const fixes: AutoFixItem[] = [
  {
    id: 'f1',
    kind: 'volume',
    title: 'Добавить объём спины',
    reason: 'Спина ниже MEV',
    setsDelta: 2,
    dayIndex: 2,
    exerciseName: 'Тяга штанги',
  },
  {
    id: 'f2',
    kind: 'deload',
    title: 'Разгрузить неделю 5',
    reason: 'Нет делода в мезоцикле',
  },
];

describe('AutoFixQueue — очередь авто-исправлений', () => {
  it('показывает список правок с причиной и метаданными, вызывает onPreview и onApply', () => {
    const onPreview = vi.fn();
    const onApply = vi.fn();
    render(<AutoFixQueue fixes={fixes} onPreview={onPreview} onApply={onApply} appliedCount={1} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Авто-исправления' })).not.toBeNull();
    expect(screen.getByText('Применено исправлений: 1')).not.toBeNull();
    expect(screen.getByText('Добавить объём спины')).not.toBeNull();
    expect(screen.getByText('Спина ниже MEV')).not.toBeNull();
    expect(screen.getByText('Тяга штанги')).not.toBeNull();
    expect(screen.getByText('День 2')).not.toBeNull();
    expect(screen.getByText('Подходы: +2')).not.toBeNull();
    expect(screen.getByText('Разгрузить неделю 5')).not.toBeNull();
    expect(screen.getByText('Нет делода в мезоцикле')).not.toBeNull();

    const previewButtons = screen.getAllByRole('button', { name: 'Показать diff' });
    const applyButtons = screen.getAllByRole('button', { name: 'Применить' });
    expect(previewButtons).toHaveLength(2);
    expect(applyButtons).toHaveLength(2);

    fireEvent.click(previewButtons[0]);
    expect(onPreview).toHaveBeenCalledWith('f1');
    fireEvent.click(previewButtons[1]);
    expect(onPreview).toHaveBeenCalledWith('f2');

    fireEvent.click(applyButtons[1]);
    expect(onApply).toHaveBeenCalledWith('f2');
    fireEvent.click(applyButtons[0]);
    expect(onApply).toHaveBeenCalledWith('f1');
  });

  it('diff показывает заголовок, сводку и строки «было → стало» таблицей', () => {
    const diff: AutoFixDiff = {
      fixId: 'f1',
      title: 'Diff объёма спины',
      summary: 'Добавляем подходы на спину в день 2',
      changed: true,
      lines: [
        { field: 'Подходы · Тяга штанги', before: '3', after: '5' },
        { field: 'Объём спины, сетов', before: '10', after: '12' },
      ],
    };
    render(<AutoFixQueue fixes={fixes} diff={diff} onPreview={vi.fn()} onApply={vi.fn()} />);

    expect(screen.getByRole('heading', { level: 3, name: 'Diff объёма спины' })).not.toBeNull();
    expect(screen.getByText('Добавляем подходы на спину в день 2')).not.toBeNull();
    const table = screen.getByRole('table', { name: 'Diff исправления' });
    expect(within(table).getByText('Поле')).not.toBeNull();
    expect(within(table).getByText('Было')).not.toBeNull();
    expect(within(table).getByText('Стало')).not.toBeNull();
    expect(within(table).getByText('Подходы · Тяга штанги')).not.toBeNull();
    expect(within(table).getByText('3')).not.toBeNull();
    expect(within(table).getByText('5')).not.toBeNull();
    expect(within(table).getByText('10')).not.toBeNull();
    expect(within(table).getByText('12')).not.toBeNull();
    expect(table.textContent).toContain('→');
  });

  it('changed=false честно пишет «Изменений нет» и не рисует таблицу diff', () => {
    render(
      <AutoFixQueue
        fixes={fixes}
        diff={{
          fixId: 'f1',
          title: 'Уже применено',
          summary: 'План уже соответствует правилу',
          changed: false,
          lines: [{ field: 'Подходы', before: '3', after: '3' }],
        }}
        onPreview={vi.fn()}
        onApply={vi.fn()}
      />,
    );

    expect(screen.getByText('Изменений нет')).not.toBeNull();
    expect(screen.getByText('План уже соответствует этому исправлению — применять нечего.')).not.toBeNull();
    expect(screen.queryByRole('table', { name: 'Diff исправления' })).toBeNull();
  });

  it('undo выключен без canUndo и вызывает onUndo только когда доступен', () => {
    const onUndo = vi.fn();
    const { rerender } = render(
      <AutoFixQueue
        fixes={fixes}
        onPreview={vi.fn()}
        onApply={vi.fn()}
        onUndo={onUndo}
        canUndo={false}
        appliedCount={0}
      />,
    );
    const undoBtn = screen.getByRole('button', { name: 'Отменить последнее' });
    expect(undoBtn).toBeDisabled();
    fireEvent.click(undoBtn);
    expect(onUndo).not.toHaveBeenCalled();

    rerender(
      <AutoFixQueue fixes={fixes} onPreview={vi.fn()} onApply={vi.fn()} onUndo={onUndo} canUndo appliedCount={1} />,
    );
    const enabledUndo = screen.getByRole('button', { name: 'Отменить последнее' });
    expect(enabledUndo).not.toBeDisabled();
    fireEvent.click(enabledUndo);
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('пустой список показывает EmptyState «Авто-исправлений нет»', () => {
    render(<AutoFixQueue fixes={[]} onPreview={vi.fn()} onApply={vi.fn()} />);
    expect(screen.getByText('Авто-исправлений нет')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Показать diff' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Применить' })).toBeNull();
  });
});

const sideA: CompareProgramSide = {
  title: 'План A',
  score: 72,
  days: 4,
  sets: 16,
  tonnageHint: '≈ 12 т',
  muscles: [
    { name: 'Грудь', sets: 12 },
    { name: 'Спина', sets: 10 },
  ],
  patterns: ['Жим', 'Тяга'],
  equipment: ['Штанга', 'Скамья'],
  frequency: 2,
};

const sideB: CompareProgramSide = {
  title: 'План B',
  score: 80,
  days: 5,
  sets: 20,
  tonnageHint: '≈ 15 т',
  muscles: [
    { name: 'Грудь', sets: 16 },
    { name: 'Ноги', sets: 12 },
  ],
  patterns: ['Присед'],
  equipment: ['Гантели'],
  frequency: 3,
};

describe('ProgramCompare — сравнение двух программ', () => {
  it('строит таблицу A/B со всеми строками, объединением мышц и словами «больше/меньше»', () => {
    render(<ProgramCompare a={sideA} b={sideB} />);

    const table = screen.getByRole('table', { name: 'Сравнение программ A и B' });
    expect(within(table).getByText('A · План A')).not.toBeNull();
    expect(within(table).getByText('B · План B')).not.toBeNull();

    const row = (label: string) => {
      const el = within(table).getByText(label);
      const tr = el.closest('tr');
      if (!tr) throw new Error(`Нет строки ${label}`);
      return within(tr);
    };

    expect(row('Оценка').getByText('72 / 100')).not.toBeNull();
    expect(row('Оценка').getByText('80 / 100')).not.toBeNull();

    expect(row('Дни').getByText('4')).not.toBeNull();
    expect(row('Дни').getByText('5')).not.toBeNull();

    expect(row('Сетов').getByText('16')).not.toBeNull();
    expect(row('Сетов').getByText('20')).not.toBeNull();

    expect(row('Частота').getByText('2×/нед')).not.toBeNull();
    expect(row('Частота').getByText('3×/нед')).not.toBeNull();

    expect(row('Тоннаж').getByText('≈ 12 т')).not.toBeNull();
    expect(row('Тоннаж').getByText('≈ 15 т')).not.toBeNull();

    expect(row('Паттерны').getByText('Жим')).not.toBeNull();
    expect(row('Паттерны').getByText('Тяга')).not.toBeNull();
    expect(row('Паттерны').getByText('Присед')).not.toBeNull();

    expect(row('Оборудование').getByText('Штанга')).not.toBeNull();
    expect(row('Оборудование').getByText('Скамья')).not.toBeNull();
    expect(row('Оборудование').getByText('Гантели')).not.toBeNull();

    const chest = row('Мышцы · Грудь');
    expect(chest.getByText('12')).not.toBeNull();
    expect(chest.getByText('16')).not.toBeNull();
    expect(chest.getByText('A меньше на 4')).not.toBeNull();

    const back = row('Мышцы · Спина');
    expect(back.getByText('10')).not.toBeNull();
    expect(back.getByText('0')).not.toBeNull();
    expect(back.getByText('A больше на 10')).not.toBeNull();

    const legs = row('Мышцы · Ноги');
    expect(legs.getByText('0')).not.toBeNull();
    expect(legs.getByText('12')).not.toBeNull();
    expect(legs.getByText('A меньше на 12')).not.toBeNull();

    expect(table.textContent).toContain('больше');
    expect(table.textContent).toContain('меньше');
  });

  it('кнопка «Поменять A/B» появляется только с onSwap и вызывает колбэк', () => {
    const onSwap = vi.fn();
    const { rerender } = render(<ProgramCompare a={sideA} b={sideB} />);
    expect(screen.queryByRole('button', { name: 'Поменять A/B' })).toBeNull();

    rerender(<ProgramCompare a={sideA} b={sideB} onSwap={onSwap} />);
    fireEvent.click(screen.getByRole('button', { name: 'Поменять A/B' }));
    expect(onSwap).toHaveBeenCalledTimes(1);
  });

  it('недостающие поля показывают «—», пустые списки и мышцы — прочерки', () => {
    const { container } = render(<ProgramCompare a={{ title: 'Только A' }} b={{ title: 'Только B' }} />);
    const table = screen.getByRole('table', { name: 'Сравнение программ A и B' });
    expect(within(table).getByText('A · Только A')).not.toBeNull();
    expect(within(table).getByText('B · Только B')).not.toBeNull();
    expect(within(table).getAllByText('—').length).toBeGreaterThanOrEqual(10);
    expect(screen.queryByRole('button', { name: 'Поменять A/B' })).toBeNull();
    expect(container.querySelector('select, input[type="checkbox"]')).toBeNull();
  });
});

describe('StudioQualityExtras — отсутствие нативных контролов и запрещённых стилей', () => {
  it('в разметке нет нативных select/checkbox, а в TSX/CSS нет raw hex и градиентов', () => {
    const tsx = fs.readFileSync(
      path.join(process.cwd(), 'src/ui/screens/TrainingScreen_parts/StudioQualityExtras.tsx'),
      'utf8',
    );
    const css = fs.readFileSync(
      path.join(process.cwd(), 'src/ui/screens/TrainingScreen_parts/StudioQualityExtras.css'),
      'utf8',
    );
    expect(tsx).not.toMatch(/<select\b|type=["']checkbox["']/i);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/gradient\s*\(|backdrop-filter/i);

    const { container } = render(
      <>
        <QualityMasthead score={80} topIssues={topIssues} />
        <AutoFixQueue fixes={fixes} onPreview={vi.fn()} onApply={vi.fn()} />
        <ProgramCompare a={sideA} b={sideB} />
      </>,
    );
    expect(container.querySelector('select, input[type="checkbox"], input[type="radio"]')).toBeNull();
  });
});
