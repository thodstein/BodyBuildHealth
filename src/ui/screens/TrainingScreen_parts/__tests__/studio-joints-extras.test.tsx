import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import {
  JointDiarySheet,
  JointReportActions,
  ProtocolCard,
  TestBatteryTable,
  type JointProtocol,
  type JointSymptomDraft,
  type TestBatteryTableProps,
} from '../StudioJointsExtras';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const JOINTS = [
  { id: 'shoulder', label: 'Плечо' },
  { id: 'knee', label: 'Колено' },
];

/* ── JointDiarySheet ───────────────────────────────────────────────────── */

describe('JointDiarySheet — дневник симптомов', () => {
  it('при open=false ничего не рендерит', () => {
    const { container } = render(<JointDiarySheet open={false} onClose={vi.fn()} onSave={vi.fn()} />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('рендерит лист, суставы по умолчанию, дату, степперы и заметку без нативных select/checkbox', () => {
    const { container } = render(
      <JointDiarySheet open onClose={vi.fn()} onSave={vi.fn()} initial={{ date: '2026-12-20' }} />,
    );
    expect(screen.getByRole('dialog', { name: 'Дневник симптомов' })).toBeInTheDocument();

    for (const label of ['Плечо', 'Локоть', 'Запястье', 'Спина', 'Таз / бедро', 'Колено', 'Голеностоп', 'Шея']) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }

    const dateInput = screen.getByLabelText('Дата') as HTMLInputElement;
    expect(dateInput.type).toBe('date');
    expect(dateInput.value).toBe('2026-12-20');

    expect(screen.getByLabelText('Боль')).toHaveValue(0);
    expect(screen.getByLabelText('Отёк')).toHaveValue(0);
    expect(screen.getByLabelText('Скованность')).toHaveValue(0);
    expect(screen.getByLabelText('Утренняя боль')).toHaveValue(0);
    expect(screen.getByLabelText('ROM L')).toHaveValue(0);
    expect(screen.getByLabelText('ROM R')).toHaveValue(0);
    expect(screen.getByLabelText('Заметка')).toBeInTheDocument();

    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(screen.getByText('Это не диагноз — при острых симптомах обратитесь к врачу')).toBeInTheDocument();
  });

  it('переключение сустава и сохранение передают числа в onSave, затем закрывают лист', () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(
      <JointDiarySheet
        open
        onClose={onClose}
        onSave={onSave}
        joints={JOINTS}
        initial={{
          date: '2026-12-20',
          joint: 'shoulder',
          pain: 4,
          swelling: 1,
          stiffness: 2,
          morningPain: 3,
          romLeft: 160,
          romRight: 170,
          note: '  утром легче  ',
        }}
      />,
    );

    expect(screen.getByRole('button', { name: 'Плечо' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Колено' }));
    expect(screen.getByRole('button', { name: 'Колено' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Плечо' })).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    const draft = onSave.mock.calls[0][0] as JointSymptomDraft;
    expect(draft).toEqual({
      date: '2026-12-20',
      joint: 'knee',
      pain: 4,
      swelling: 1,
      stiffness: 2,
      morningPain: 3,
      romLeft: 160,
      romRight: 170,
      note: 'утром легче',
    });
    expect(typeof draft.pain).toBe('number');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('степперы меняют значения, а невалидная дата блокирует сохранение', () => {
    const onSave = vi.fn();
    render(<JointDiarySheet open onClose={vi.fn()} onSave={onSave} initial={{ date: '2026-12-20' }} />);

    fireEvent.click(screen.getByRole('button', { name: 'Боль: увеличить' }));
    expect(screen.getByLabelText('Боль')).toHaveValue(1);
    fireEvent.click(screen.getByRole('button', { name: 'ROM L: увеличить' }));
    expect(screen.getByLabelText('ROM L')).toHaveValue(5);

    fireEvent.change(screen.getByLabelText('Дата'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Укажите корректную дату');
  });

  it('красные флаги рендерятся заметками danger/warn, «Отмена» закрывает без сохранения', () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    const { container } = render(
      <JointDiarySheet
        open
        onClose={onClose}
        onSave={onSave}
        initial={{ date: '2026-12-20' }}
        redFlags={[
          { id: 'f1', text: 'Боль в покое ночью', urgent: true },
          { id: 'f2', text: 'Скованность утром', urgent: false },
        ]}
      />,
    );

    expect(screen.getByText('Боль в покое ночью')).toBeInTheDocument();
    expect(screen.getByText('Скованность утром')).toBeInTheDocument();
    const notes = Array.from(container.querySelectorAll('.tstudio-note'));
    const tones = notes.map((n) => n.getAttribute('data-tone'));
    expect(tones).toContain('danger');
    expect(tones).toContain('warn');
    expect(notes.some((n) => n.textContent?.includes('Это не диагноз — при острых симптомах обратитесь к врачу'))).toBe(
      true,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });
});

/* ── ProtocolCard ──────────────────────────────────────────────────────── */

const PROTOCOL: JointProtocol = {
  id: 'knee-basic',
  title: 'Базовый протокол колена',
  joint: 'knee',
  goal: 'Стабильность',
  level: 'Базовый',
  frequencyPerWeek: 3,
  description: 'Укрепление мышц вокруг колена без осевой нагрузки.',
  exercises: [
    { name: 'Изометрия квадрицепса', sets: 3, reps: '10–12', tempo: '2-1-2', note: 'Без боли' },
    { name: 'Ягодичный мост', sets: 2, reps: '12' },
  ],
  regression: 'Уменьшить амплитуду и убрать вес.',
  progression: 'Добавить эспандер и темп 3-1-3.',
};

describe('ProtocolCard — карточка протокола', () => {
  it('рендерит заголовок, теги, описание, упражнения, регрессию/прогрессию и выполнение', () => {
    render(
      <ProtocolCard
        protocol={PROTOCOL}
        adherence={{ planned: 12, done: 8, pct: 66.666, lastDone: '2026-12-01' }}
        doneToday={false}
      />,
    );

    expect(screen.getByRole('heading', { level: 3, name: 'Базовый протокол колена' })).toBeInTheDocument();
    expect(screen.getByText('Сустав: Колено')).toBeInTheDocument();
    expect(screen.getByText('Цель: Стабильность')).toBeInTheDocument();
    expect(screen.getByText('Уровень: Базовый')).toBeInTheDocument();
    expect(screen.getByText('Частота: 3 раза в неделю')).toBeInTheDocument();
    expect(screen.getByText('Укрепление мышц вокруг колена без осевой нагрузки.')).toBeInTheDocument();

    const table = screen.getByRole('table', { name: 'Упражнения протокола: Базовый протокол колена' });
    expect(within(table).getByText('Изометрия квадрицепса')).toBeInTheDocument();
    expect(within(table).getByText('3×10–12')).toBeInTheDocument();
    expect(within(table).getByText('2-1-2')).toBeInTheDocument();
    expect(within(table).getByText('Без боли')).toBeInTheDocument();
    expect(within(table).getByText('Ягодичный мост')).toBeInTheDocument();
    expect(within(table).getByText('2×12')).toBeInTheDocument();

    expect(screen.getByText(/Уменьшить амплитуду и убрать вес\./)).toBeInTheDocument();
    expect(screen.getByText(/Добавить эспандер и темп 3-1-3\./)).toBeInTheDocument();
    expect(screen.getByText('Выполнение: 8 из 12 (66,7%) · последнее: 01.12.2026')).toBeInTheDocument();
    expect(screen.getByText('Ориентир тренировочного плана, не диагноз.')).toBeInTheDocument();
  });

  it('doneToday отключает кнопку и показывает «Выполнено сегодня»', () => {
    const onMarkDone = vi.fn();
    render(<ProtocolCard protocol={PROTOCOL} doneToday onMarkDone={onMarkDone} />);

    const doneBtn = screen.getByRole('button', { name: 'Выполнено сегодня' });
    expect(doneBtn).toBeDisabled();
    fireEvent.click(doneBtn);
    expect(onMarkDone).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Отметить выполнено' })).toBeNull();
  });

  it('кнопки вызывают onMarkDone/onSchedule с id; без adherence — «Выполнение: —», без строк — их нет', () => {
    const onMarkDone = vi.fn();
    const onSchedule = vi.fn();
    const { rerender } = render(
      <ProtocolCard protocol={PROTOCOL} adherence={null} onMarkDone={onMarkDone} onSchedule={onSchedule} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Отметить выполнено' }));
    fireEvent.click(screen.getByRole('button', { name: 'В план недели' }));
    expect(onMarkDone).toHaveBeenCalledWith('knee-basic');
    expect(onSchedule).toHaveBeenCalledWith('knee-basic');
    expect(screen.getByText('Выполнение: —')).toBeInTheDocument();

    rerender(<ProtocolCard protocol={{ ...PROTOCOL, regression: undefined, progression: undefined }} />);
    expect(screen.queryByText(/Регрессия:/)).toBeNull();
    expect(screen.queryByText(/Прогрессия:/)).toBeNull();
  });
});

/* ── TestBatteryTable ──────────────────────────────────────────────────── */

const TESTS: TestBatteryTableProps['tests'] = [
  {
    id: 't-knee',
    name: 'Сгибание колена',
    joint: 'knee',
    unit: '°',
    description: 'Измерение активной амплитуды.',
  },
  { id: 't-shoulder', name: 'Отведение плеча', joint: 'shoulder', unit: '°' },
];

type ResultsArray = NonNullable<TestBatteryTableProps['results']>;

describe('TestBatteryTable — батарея тестов', () => {
  it('пустой список тестов показывает EmptyState и кнопку пояснения', () => {
    const onExplain = vi.fn();
    render(<TestBatteryTable tests={[]} onExplain={onExplain} />);

    expect(screen.getByText('Нет тестов в батарее')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Как читать тесты' }));
    expect(onExplain).toHaveBeenCalledTimes(1);
  });

  it('фильтрует по суставу кнопками «Все» + уникальные суставы', () => {
    render(<TestBatteryTable tests={TESTS} />);

    expect(screen.getByRole('button', { name: 'Все' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Колено' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Плечо' })).toBeInTheDocument();

    let table = screen.getByRole('table', { name: 'Батарея тестов' });
    expect(within(table).getByText('Сгибание колена')).toBeInTheDocument();
    expect(within(table).getByText('Отведение плеча')).toBeInTheDocument();
    expect(within(table).getAllByText('—').length).toBeGreaterThanOrEqual(4);

    fireEvent.click(screen.getByRole('button', { name: 'Плечо' }));
    expect(screen.getByRole('button', { name: 'Плечо' })).toHaveAttribute('aria-pressed', 'true');
    table = screen.getByRole('table', { name: 'Батарея тестов' });
    expect(within(table).queryByText('Сгибание колена')).toBeNull();
    expect(within(table).getByText('Отведение плеча')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Все' }));
    table = screen.getByRole('table', { name: 'Батарея тестов' });
    expect(within(table).getByText('Сгибание колена')).toBeInTheDocument();
    expect(within(table).getByText('Отведение плеча')).toBeInTheDocument();
  });

  it('выбор теста показывает историю и форму; «Записать результат» передаёт date/joint/testId/value/side', () => {
    const onSaveResult = vi.fn();
    render(<TestBatteryTable tests={TESTS} onSaveResult={onSaveResult} />);

    expect(screen.getByRole('heading', { level: 3, name: 'Сгибание колена' })).toBeInTheDocument();
    expect(screen.getByText('Измерение активной амплитуды.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Отведение плеча' }));
    expect(screen.getByRole('heading', { level: 3, name: 'Отведение плеча' })).toBeInTheDocument();
    expect(screen.queryByText('Измерение активной амплитуды.')).toBeNull();
    expect(screen.getByText('Результатов пока нет — добавьте первый замер.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Дата'), { target: { value: '2026-12-15' } });
    fireEvent.change(screen.getByLabelText('Значение'), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: 'L' }));
    expect(screen.getByRole('button', { name: 'L' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Записать результат' }));
    expect(onSaveResult).toHaveBeenCalledTimes(1);
    expect(onSaveResult).toHaveBeenCalledWith({
      date: '2026-12-15',
      joint: 'shoulder',
      testId: 't-shoulder',
      value: 150,
      side: 'L',
    });
  });

  it('показывает последний результат, ретест-дельту, симметрию L/R и историю', () => {
    const results: ResultsArray = [
      { date: '2026-12-01', joint: 'knee', testId: 't-knee', value: 110, side: 'L' },
      { date: '2026-12-01', joint: 'knee', testId: 't-knee', value: 120, side: 'R' },
      { date: '2026-12-15', joint: 'knee', testId: 't-knee', value: 120, side: 'L' },
      { date: '2026-12-15', joint: 'knee', testId: 't-knee', value: 132, side: 'R' },
    ];
    render(<TestBatteryTable tests={TESTS} results={results} />);

    const table = screen.getByRole('table', { name: 'Батарея тестов' });
    expect(within(table).getByText('L 120° · R 132°')).toBeInTheDocument();
    expect(within(table).getByText('Δ L +10 · Δ R +12')).toBeInTheDocument();

    expect(screen.getAllByText('Δ L +10 · Δ R +12').length).toBe(2);
    expect(screen.getByText('L 120 · R 132 · разница 9,1%')).toBeInTheDocument();

    const history = screen.getByRole('list', { name: 'История результатов: Сгибание колена' });
    const items = within(history).getAllByRole('listitem');
    expect(items.length).toBe(4);
    expect(within(items[0]).getByText('15.12.2026')).toBeInTheDocument();
    expect(within(items[0]).getByText('L')).toBeInTheDocument();
    expect(within(items[0]).getByText('120°')).toBeInTheDocument();
    expect(within(items[1]).getByText('132°')).toBeInTheDocument();
    expect(within(items[2]).getByText('01.12.2026')).toBeInTheDocument();
    expect(within(items[2]).getByText('110°')).toBeInTheDocument();
    expect(within(items[3]).getByText('120°')).toBeInTheDocument();
  });

  it('одиночный результат — «нет пары», отрицательная дельта — «Δ −3», симметрии без пары сторон нет', () => {
    const { rerender } = render(
      <TestBatteryTable
        tests={TESTS}
        results={[
          { date: '2026-12-01', joint: 'knee', testId: 't-knee', value: 30 },
          { date: '2026-12-15', joint: 'knee', testId: 't-knee', value: 27 },
        ]}
      />,
    );

    expect(screen.getAllByText('Δ −3').length).toBe(2);
    expect(screen.queryByText(/разница/)).toBeNull();

    rerender(
      <TestBatteryTable
        tests={TESTS}
        results={[{ date: '2026-12-10', joint: 'knee', testId: 't-knee', value: 100 }]}
      />,
    );
    const table = screen.getByRole('table', { name: 'Батарея тестов' });
    expect(within(table).getByText('нет пары')).toBeInTheDocument();
    expect(screen.getAllByText('нет пары').length).toBe(2);
  });

  it('«Как читать тесты» вызывает onExplain, невалидная дата не сохраняет результат', () => {
    const onExplain = vi.fn();
    const onSaveResult = vi.fn();
    render(<TestBatteryTable tests={TESTS} onExplain={onExplain} onSaveResult={onSaveResult} />);

    fireEvent.click(screen.getByRole('button', { name: 'Как читать тесты' }));
    expect(onExplain).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText('Дата'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Записать результат' }));
    expect(onSaveResult).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Укажите корректную дату');
  });
});

/* ── JointReportActions ────────────────────────────────────────────────── */

describe('JointReportActions — действия отчёта', () => {
  it('рендерит все переданные кнопки, вызывает колбэки и показывает «Отчёт не диагноз»', () => {
    const onCopyText = vi.fn();
    const onDownloadJson = vi.fn();
    const onDownloadText = vi.fn();
    const onPrint = vi.fn();
    const { rerender } = render(
      <JointReportActions
        onCopyText={onCopyText}
        onDownloadJson={onDownloadJson}
        onDownloadText={onDownloadText}
        onPrint={onPrint}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Копировать отчёт' }));
    fireEvent.click(screen.getByRole('button', { name: 'Скачать JSON' }));
    fireEvent.click(screen.getByRole('button', { name: 'Скачать текст' }));
    fireEvent.click(screen.getByRole('button', { name: 'Печать' }));
    expect(onCopyText).toHaveBeenCalledTimes(1);
    expect(onDownloadJson).toHaveBeenCalledTimes(1);
    expect(onDownloadText).toHaveBeenCalledTimes(1);
    expect(onPrint).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Отчёт не диагноз/)).toBeInTheDocument();

    rerender(<JointReportActions onCopyText={onCopyText} />);
    expect(screen.getByRole('button', { name: 'Копировать отчёт' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Скачать JSON' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Скачать текст' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Печать' })).toBeNull();
  });

  it('disabled отключает все кнопки и не вызывает колбэки', () => {
    const onCopyText = vi.fn();
    const onDownloadText = vi.fn();
    render(<JointReportActions onCopyText={onCopyText} onDownloadText={onDownloadText} disabled />);

    const copyBtn = screen.getByRole('button', { name: 'Копировать отчёт' });
    const textBtn = screen.getByRole('button', { name: 'Скачать текст' });
    expect(copyBtn).toBeDisabled();
    expect(textBtn).toBeDisabled();
    fireEvent.click(copyBtn);
    fireEvent.click(textBtn);
    expect(onCopyText).not.toHaveBeenCalled();
    expect(onDownloadText).not.toHaveBeenCalled();
  });
});
