import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';

vi.mock('../../../../core/native-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/native-bridge')>();
  return {
    ...actual,
    scheduleLocalNotificationAt: vi.fn(),
    cancelLocalNotification: vi.fn(),
  };
});

import { cancelLocalNotification, scheduleLocalNotificationAt } from '../../../../core/native-bridge';
import {
  JointDiarySheet,
  JointReportActions,
  ProtocolCard,
  ProtocolLibrarySection,
  TestBatteryTable,
  type JointProtocol,
  type JointSymptomDraft,
  type TestBatteryTableProps,
} from '../StudioJointsExtras';
import { PainResponseCard } from '../StudioPainResponseCard';
import { getPlannerApply } from '../planner-bridge';
import { applyBridgePayloadDispatch, type BridgeCtx } from '../planner-bridge-handlers';
import { createBlank } from '../../../../engines/user-program/program-store';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';
import { PAIN_RESPONSE_KEY } from '../../../../engines/studios/pain-response.engine';
import {
  JOINT_SYMPTOM_DISCLAIMER_RU,
  JOINT_SYMPTOM_LOG_KEY,
} from '../../../../engines/studios/joint-symptom-log.engine';
import {
  PROTOCOL_JOURNAL_KEY,
  PROTOCOL_LIBRARY,
  buildWeeklyProtocolPlan,
} from '../../../../engines/studios/protocol-scheduler.engine';
import {
  PROTOCOL_REMINDER_IDS_KEY,
  PROTOCOL_REMINDER_PREFS_KEY,
} from '../../../../engines/studios/protocol-reminders.engine';
import type { GymProfile } from '../../../../engines/gym-profile.engine';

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

/* ── PainResponseCard (J-04) ───────────────────────────────────────────── */

describe('PainResponseCard — pain-contingent авторегуляция и замены', () => {
  const FIXED_TODAY = '2026-12-30';

  /** Реальная локальная «сегодня» + записи за 2 дня до неё: appliedAt=сейчас = «применено сегодня». */
  function liveRising(joint = 'knee') {
    const today = localIsoDate();
    return {
      today,
      entries: [
        { date: shiftIsoDate(today, -2), joint, pain: 3 },
        { date: today, joint, pain: 5 },
      ],
    };
  }

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('красные флаги показаны и не подавляются: баннер danger + danger-пункт без кнопки «Применить»', () => {
    const entries = [{ date: FIXED_TODAY, joint: 'knee', pain: 9 }];
    render(<PainResponseCard entries={entries} today={FIXED_TODAY} gymProfile={null} />);

    const alert = screen.getByRole('alert', { name: 'Красные флаги' });
    expect(alert.textContent).toContain('прекратите нагрузку и обратитесь к врачу');
    expect(screen.getByText('Колено: красный флаг — остановиться и обратиться к врачу')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Применить' })).toBeNull();
    expect(screen.getByText(/Нагрузка не корректируется планом/)).toBeInTheDocument();

    const items = screen.getByRole('list', { name: 'Очередь ответов на боль' });
    const li = within(items)
      .getAllByRole('listitem')
      .find((el) => el.getAttribute('data-kind') === 'phase_change');
    expect(li?.getAttribute('data-severity')).toBe('danger');
    expect(li?.textContent).toContain('Колено: красный флаг — остановиться и обратиться к врачу');

    // Дисклеймер «не диагноз» на месте
    expect(screen.getAllByText(JOINT_SYMPTOM_DISCLAIMER_RU).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/снизить нагрузку на сустав/)).toBeNull();
  });

  it('пустые состояния: нет записей → «Нет записей дневника симптомов»; стабильная боль → «очередь пуста»', () => {
    const { unmount } = render(<PainResponseCard entries={[]} today={FIXED_TODAY} gymProfile={null} />);
    expect(screen.getByText('Нет записей дневника симптомов')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    unmount();

    render(
      <PainResponseCard
        entries={[
          { date: '2026-12-28', joint: 'knee', pain: 2 },
          { date: FIXED_TODAY, joint: 'knee', pain: 2 },
        ]}
        today={FIXED_TODAY}
        gymProfile={null}
      />,
    );
    expect(screen.getByText('Роста боли за последние дни нет — очередь пуста')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Очередь ответов на боль' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Применить' })).toBeNull();
  });

  it('рост боли: «Применить» шлёт pri; «Отменить» восстанавливает he_planner_apply и не затирает поздние правки программы', () => {
    const { today, entries } = liveRising();
    const PROGRAM_BEFORE = JSON.stringify([{ meta: { id: 'p1', title: 'V1' } }]);
    const PROGRAM_LATER = JSON.stringify([{ meta: { id: 'p1', title: 'V2-поздняя-правка' } }]);
    localStorage.setItem('he_user_programs', PROGRAM_BEFORE);
    render(<PainResponseCard entries={entries} today={today} gymProfile={null} />);

    const list = screen.getByRole('list', { name: 'Очередь ответов на боль' });
    expect(within(list).getByText('Колено: снизить нагрузку на сустав')).toBeInTheDocument();
    expect(within(list).getAllByText('За 3 дн.: 3→5 (+2)').length).toBeGreaterThanOrEqual(1);
    expect(within(list).getAllByText(`${today}: боль 5/10`).length).toBeGreaterThanOrEqual(1);
    expect(
      within(list).getByText('Колено: перейти в фазу 1 «Разгрузка» (4 фазы возврата к нагрузке)'),
    ).toBeInTheDocument();

    // P1-1: «Применить» есть только у регрессии; замена — справочный ориентир без кнопки
    expect(screen.getAllByRole('button', { name: 'Применить' })).toHaveLength(1);
    const subItem = within(list)
      .getAllByRole('listitem')
      .find((el) => el.getAttribute('data-kind') === 'substitute');
    expect(subItem).toBeTruthy();
    expect(within(subItem!).queryByRole('button', { name: 'Применить' })).toBeNull();
    expect(within(subItem!).getByText(/Ориентир для ручной замены/)).toBeInTheDocument();
    expect(within(subItem!).getAllByText(/план автоматически не отправляется/i).length).toBeGreaterThanOrEqual(1);
    expect(within(list).getByText(/Справочный шаг/)).toBeInTheDocument();
    expect(localStorage.getItem('he_planner_apply')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    const payload = getPlannerApply();
    expect(payload?.kind).toBe('pri');
    expect(payload?.label).toBe('Боль Колено: объём ×0.6, RIR +2');
    expect(payload?.data).toEqual({ volumeMult: 0.6, rirShift: 2 });

    const store = JSON.parse(localStorage.getItem(PAIN_RESPONSE_KEY) || 'null');
    expect(store.version).toBe(1);
    expect(store.applied).toHaveLength(1);
    expect(store.applied[0].itemId).toBe('regress:knee');
    // Снимок — ТОЛЬКО he_planner_apply (а не he_user_programs)
    expect(Object.keys(store.applied[0].undo.keys)).toEqual(['he_planner_apply']);

    expect(screen.getByRole('button', { name: 'Отменить' })).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: 'Применить' })).toHaveLength(0);
    expect(screen.getByRole('status').textContent).toContain('Применено в план');
    expect(screen.getByText(/Применено:/)).toBeInTheDocument();

    // Позже пользователь/редактор правит программу — откат НЕ должен это затирать (no-clobber)
    localStorage.setItem('he_user_programs', PROGRAM_LATER);
    fireEvent.click(screen.getByRole('button', { name: 'Отменить' }));

    expect(localStorage.getItem('he_planner_apply')).toBeNull();
    expect(localStorage.getItem('he_user_programs')).toBe(PROGRAM_LATER);
    expect(JSON.parse(localStorage.getItem(PAIN_RESPONSE_KEY) || 'null').applied).toEqual([]);
    expect(screen.getByRole('status').textContent).toContain('прежние данные плана восстановлены');
    expect(screen.getAllByRole('button', { name: 'Применить' })).toHaveLength(1);
  });

  it('замена: оборудование зала фильтрует варианты, кнопки «Применить» нет — в план ничего не уходит', () => {
    const profile: GymProfile = {
      id: 'home_db',
      name: 'Дом-гантели',
      barWeightKg: 20,
      platesKg: [20, 10, 5, 2.5],
      dumbbellStepKg: 2.5,
      machineStepKg: 5,
      equipment: ['dumbbells'],
    };
    const { today, entries } = liveRising('shoulder');
    render(<PainResponseCard entries={entries} today={today} gymProfile={profile} />);

    const list = screen.getByRole('list', { name: 'Очередь ответов на боль' });
    expect(within(list).getByText('Тяга гантели в наклоне одной рукой — гантели, шаг веса 2,5 кг')).toBeInTheDocument();
    expect(within(list).getByText('Лопаточные отжимания (scapular push-up) — своё тело')).toBeInTheDocument();
    expect(within(list).queryByText(/face pull/)).toBeNull();
    expect(within(list).getByText(/Замена по типу движения; не медицинская рекомендация/)).toBeInTheDocument();

    const subItem = within(list)
      .getAllByRole('listitem')
      .find((el) => el.getAttribute('data-kind') === 'substitute');
    expect(subItem).toBeTruthy();
    expect(within(subItem!).queryByRole('button', { name: 'Применить' })).toBeNull();
    expect(within(subItem!).getByText(/Ориентир для ручной замены/)).toBeInTheDocument();

    // Единственная кнопка применения — регрессия; замены (limiter) в план не отправляются
    const applyButtons = screen.getAllByRole('button', { name: 'Применить' });
    expect(applyButtons).toHaveLength(1);
    fireEvent.click(applyButtons[0]);
    expect(getPlannerApply()?.kind).toBe('pri');
    expect(localStorage.getItem(PAIN_RESPONSE_KEY) || '').not.toContain('limiter');
  });

  it('читает дневник из localStorage по умолчанию и помнит применённое в тот же день между монтированиями', () => {
    const { today, entries } = liveRising();
    localStorage.setItem(JOINT_SYMPTOM_LOG_KEY, JSON.stringify(entries));
    render(<PainResponseCard today={today} gymProfile={null} />);
    expect(screen.getByText('Колено: снизить нагрузку на сустав')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Применить' })[0]);
    cleanup();

    render(<PainResponseCard today={today} gymProfile={null} />);
    expect(screen.getAllByRole('button', { name: 'Отменить' })).toHaveLength(1);
    expect(screen.getByText(/Применено:/)).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: 'Применить' })).toHaveLength(0);
  });

  it('старая запись применения (не сегодня) — история: не блокирует повторное «Применить» (P2-3)', () => {
    const { today, entries } = liveRising();
    const oldIso = new Date(Date.now() - 3 * 86_400_000).toISOString();
    localStorage.setItem(
      PAIN_RESPONSE_KEY,
      JSON.stringify({
        version: 1,
        applied: [
          {
            id: 'old-1',
            itemId: 'regress:knee',
            joint: 'knee',
            kind: 'regress',
            appliedAt: oldIso,
            undo: { keys: {} },
          },
        ],
      }),
    );
    render(<PainResponseCard entries={entries} today={today} gymProfile={null} />);
    expect(screen.queryByRole('button', { name: 'Отменить' })).toBeNull();
    expect(screen.queryByText(/Применено:/)).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Применить' })).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    expect(screen.getByRole('button', { name: 'Отменить' })).toBeInTheDocument();
    const store = JSON.parse(localStorage.getItem(PAIN_RESPONSE_KEY) || 'null');
    expect(store.applied).toHaveLength(2);
    expect(store.applied[0].id).toBe('old-1');
    expect(store.applied[1].itemId).toBe('regress:knee');
  });

  it('сбой записи в localStorage: честная ошибка, пункт не помечен применённым, в план ничего не ушло (P2-4)', () => {
    const { today, entries } = liveRising();
    const original = localStorage.setItem;
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === PAIN_RESPONSE_KEY) throw new Error('QuotaExceededError');
      original.call(localStorage, key, value);
    });
    render(<PainResponseCard entries={entries} today={today} gymProfile={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    vi.restoreAllMocks();

    expect(screen.getByRole('status').textContent).toContain('Не удалось сохранить применение');
    expect(screen.queryByRole('button', { name: 'Отменить' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Применить' })).toHaveLength(1);
    expect(screen.queryByText(/Применено:/)).toBeNull();
    expect(localStorage.getItem('he_planner_apply')).toBeNull();
    expect(localStorage.getItem(PAIN_RESPONSE_KEY)).toBeNull();
  });

  it('откат при сбое восстановления: запись остаётся, повторная «Отменить» срабатывает (P3-7)', () => {
    const { today, entries } = liveRising();
    const PREV = JSON.stringify({ kind: 'pri', label: 'prev', data: { volumeMult: 0.9, rirShift: 0 } });
    localStorage.setItem('he_planner_apply', PREV);
    render(<PainResponseCard entries={entries} today={today} gymProfile={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    expect(getPlannerApply()?.label).toBe('Боль Колено: объём ×0.6, RIR +2');

    // Сбой записи he_planner_apply при откате → снимок не восстановлен, запись сохранена
    const original = localStorage.setItem;
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_planner_apply') throw new Error('QuotaExceededError');
      original.call(localStorage, key, value);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Отменить' }));
    vi.restoreAllMocks();

    expect(screen.getByRole('status').textContent).toContain('Отмена не удалась');
    expect(screen.getByRole('status').textContent).toContain('запись сохранена');
    expect(screen.getByRole('button', { name: 'Отменить' })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(PAIN_RESPONSE_KEY) || 'null').applied).toHaveLength(1);
    expect(getPlannerApply()?.label).toBe('Боль Колено: объём ×0.6, RIR +2');

    // Повтор после восстановления хранилища — снимок восстановлен, запись снята
    fireEvent.click(screen.getByRole('button', { name: 'Отменить' }));
    expect(screen.getByRole('status').textContent).toContain('прежние данные плана восстановлены');
    expect(localStorage.getItem('he_planner_apply')).toBe(PREV);
    expect(JSON.parse(localStorage.getItem(PAIN_RESPONSE_KEY) || 'null').applied).toEqual([]);
    expect(screen.getAllByRole('button', { name: 'Применить' })).toHaveLength(1);
  });
});

/* ── ProtocolCard: медиа упражнений (J-02) ───────────────────────────── */

describe('ProtocolCard — медиа упражнений (J-02)', () => {
  it('catalogId рендерит ExerciseMedia, без catalogId — «—»; таблица остаётся доступной', () => {
    const withMedia: JointProtocol = {
      ...PROTOCOL,
      exercises: [
        { name: 'Ягодичный мост', sets: 2, reps: '12', catalogId: 'glute_bridge' },
        { name: 'Изометрия квадрицепса', sets: 3, reps: '10–12' },
      ],
    };
    const { container } = render(<ProtocolCard protocol={withMedia} />);
    expect(screen.getByRole('table', { name: 'Упражнения протокола: Базовый протокол колена' })).toBeInTheDocument();
    expect(container.querySelector('[data-bb="exercise-media"][data-ex-id="glute_bridge"]')).toBeTruthy();
    expect(container.querySelectorAll('[data-bb="exercise-media"]')).toHaveLength(1);
    expect(screen.getByText('Медиа')).toBeInTheDocument();
  });
});

/* ── ProtocolCard: напоминания (J-02) ─────────────────────────────────── */

describe('ProtocolCard — напоминания (J-02)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(scheduleLocalNotificationAt).mockReset().mockResolvedValue(true);
    vi.mocked(cancelLocalNotification).mockReset().mockResolvedValue(true);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('«Напоминать»: aria-pressed переключается, префы и id сохраняются, статус содержит число', async () => {
    render(<ProtocolCard protocol={PROTOCOL} />);
    const btn = screen.getByRole('button', { name: 'Напоминать' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(btn);
    await waitFor(() => expect(btn).toHaveAttribute('aria-pressed', 'true'));

    const saved = JSON.parse(localStorage.getItem(PROTOCOL_REMINDER_PREFS_KEY) || 'null');
    expect(saved).toMatchObject({
      version: 1,
      enabled: true,
      time: '09:00',
      protocolIds: ['knee-basic'],
      quietAware: true,
    });
    const status = await screen.findByRole('status');
    await waitFor(() => expect(status.textContent).toMatch(/Напоминания: \d+ запланировано/));
    const scheduled = vi.mocked(scheduleLocalNotificationAt).mock.calls.length;
    expect(scheduled).toBeGreaterThan(0);
    expect(status.textContent).toContain(`Напоминания: ${scheduled} запланировано`);
    const ids = JSON.parse(localStorage.getItem(PROTOCOL_REMINDER_IDS_KEY) || '[]');
    expect(ids).toHaveLength(scheduled);

    // Выключение: снимает прежние id и честно пишет «выключены»
    await waitFor(() => expect(btn).not.toBeDisabled());
    fireEvent.click(btn);
    await waitFor(() => expect(btn).toHaveAttribute('aria-pressed', 'false'));
    const offPrefs = JSON.parse(localStorage.getItem(PROTOCOL_REMINDER_PREFS_KEY) || 'null');
    expect(offPrefs).toMatchObject({ enabled: false, protocolIds: [] });
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Напоминания выключены'));
    expect(vi.mocked(cancelLocalNotification).mock.calls.length).toBe(scheduled);
  });

  it('отказ хранилища: статус-ошибка, переключатель не меняется, уведомления не ставятся', async () => {
    const original = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === PROTOCOL_REMINDER_PREFS_KEY) throw new Error('QuotaExceededError');
      original(key, value);
    });
    render(<ProtocolCard protocol={PROTOCOL} />);
    const btn = screen.getByRole('button', { name: 'Напоминать' });
    fireEvent.click(btn);
    vi.restoreAllMocks();
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('status').textContent).toContain('Не удалось сохранить настройки напоминаний');
    expect(scheduleLocalNotificationAt).not.toHaveBeenCalled();
  });

  it('платформа не поддерживает уведомления: статус честно «не запланированы», а не успех', async () => {
    vi.mocked(scheduleLocalNotificationAt).mockResolvedValue(false);
    render(<ProtocolCard protocol={PROTOCOL} />);
    fireEvent.click(screen.getByRole('button', { name: 'Напоминать' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Напоминания не запланированы'));
    expect(JSON.parse(localStorage.getItem(PROTOCOL_REMINDER_IDS_KEY) || 'null')).toEqual([]);
  });
});

/* ── ProtocolLibrarySection: фильтры, журнал, план недели (J-02) ──────── */

function protocolCardEl(title: string): HTMLElement {
  const article = screen.getByRole('heading', { level: 3, name: title }).closest('article');
  expect(article).toBeTruthy();
  return article as HTMLElement;
}

function cardsCount(container: HTMLElement): number {
  return container.querySelectorAll('.tstudio-joints-protocol').length;
}

describe('ProtocolLibrarySection — библиотека протоколов (J-02)', () => {
  beforeEach(() => {
    localStorage.clear();
    delete (window as unknown as { __planner_source?: unknown }).__planner_source;
    vi.mocked(scheduleLocalNotificationAt).mockReset().mockResolvedValue(true);
    vi.mocked(cancelLocalNotification).mockReset().mockResolvedValue(true);
  });

  afterEach(() => {
    localStorage.clear();
    delete (window as unknown as { __planner_source?: unknown }).__planner_source;
  });

  it('Worksheet «Протоколы»; по умолчанию — только текущий сустав; «Все суставы» — 10 карточек', () => {
    const { container } = render(<ProtocolLibrarySection joint="knee" />);
    expect(screen.getByText('Протоколы')).toBeInTheDocument();
    expect(
      screen.getByText('Прехаб и мобильность: медиа, sets/reps/tempo/частота, план недели, журнал и напоминания'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Колено' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Все суставы' })).toHaveAttribute('aria-pressed', 'false');
    expect(cardsCount(container)).toBe(2);
    expect(screen.getByRole('heading', { level: 3, name: 'Колено: контроль трекинга и прехаб' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3, name: 'Плечо: прехаб ротаторов и лопаток' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Все суставы' }));
    expect(screen.getByRole('button', { name: 'Все суставы' })).toHaveAttribute('aria-pressed', 'true');
    expect(cardsCount(container)).toBe(PROTOCOL_LIBRARY.length);
    expect(cardsCount(container)).toBe(10);
    expect(screen.getByRole('heading', { level: 3, name: 'Плечо: прехаб ротаторов и лопаток' })).toBeInTheDocument();
  });

  it('фильтры цели и уровня; пустой результат — «Нет протоколов под фильтр»', () => {
    const { container } = render(<ProtocolLibrarySection joint="knee" />);
    fireEvent.click(screen.getByRole('button', { name: 'Все суставы' }));
    const goalGroup = screen.getByRole('group', { name: 'Цель' });
    const levelGroup = screen.getByRole('group', { name: 'Уровень' });

    fireEvent.click(within(goalGroup).getByRole('button', { name: 'Прехаб' }));
    expect(within(goalGroup).getByRole('button', { name: 'Прехаб' })).toHaveAttribute('aria-pressed', 'true');
    expect(cardsCount(container)).toBe(3);

    fireEvent.click(within(goalGroup).getByRole('button', { name: 'Реабилитация' }));
    expect(cardsCount(container)).toBe(1);
    expect(
      screen.getByRole('heading', { level: 3, name: 'Колено: щадящие изометрии (реабилитационный режим)' }),
    ).toBeInTheDocument();

    fireEvent.click(within(goalGroup).getByRole('button', { name: 'Мобильность' }));
    expect(cardsCount(container)).toBe(6);
    fireEvent.click(within(levelGroup).getByRole('button', { name: 'Средний' }));
    expect(cardsCount(container)).toBe(0);
    expect(screen.getByText('Нет протоколов под фильтр')).toBeInTheDocument();

    fireEvent.click(within(goalGroup).getByRole('button', { name: 'Все' }));
    expect(cardsCount(container)).toBe(1);
    expect(screen.getByRole('heading', { level: 3, name: 'Колено: контроль трекинга и прехаб' })).toBeInTheDocument();
  });

  it('«Отметить выполнено» пишет в журнал и блокирует повтор на сегодня', () => {
    render(<ProtocolLibrarySection joint="knee" />);
    const card = protocolCardEl('Колено: контроль трекинга и прехаб');
    fireEvent.click(within(card).getByRole('button', { name: 'Отметить выполнено' }));

    const journal = JSON.parse(localStorage.getItem(PROTOCOL_JOURNAL_KEY) || '[]');
    expect(journal).toEqual([{ date: localIsoDate(), protocolId: 'knee_control_prehab', done: true }]);
    const doneBtn = within(card).getByRole('button', { name: 'Выполнено сегодня' });
    expect(doneBtn).toBeDisabled();
    expect(within(card).getByText(/Выполнение: 1 из 12/)).toBeInTheDocument();
  });

  it('«В план недели» (ПЛ-трек): корректный limiter-payload с упражнениями на даты и честный статус', () => {
    localStorage.setItem('he_training_planning_track', 'pl');
    render(<ProtocolLibrarySection joint="knee" />);
    const card = protocolCardEl('Колено: контроль трекинга и прехаб');
    fireEvent.click(within(card).getByRole('button', { name: 'В план недели' }));

    const payload = getPlannerApply();
    expect(payload?.kind).toBe('limiter');
    expect(payload?.label).toBe('Протокол «Колено: контроль трекинга и прехаб»: 4 упр. на 3 дн.');
    const data = payload?.data as {
      limiterExerciseMap: Record<string, string[]>;
      limiterProtocolMap: Record<
        string,
        { protocol: { sets: number; reps: number; pct: number; rir: number; holdSec?: number }; category: string }
      >;
      limiterDayMap: Record<string, number[]>;
    };
    const protocol = PROTOCOL_LIBRARY.find((p) => p.id === 'knee_control_prehab')!;
    const expectedDates = buildWeeklyProtocolPlan([protocol.id])
      .filter((d) => d.protocolIds.includes(protocol.id))
      .map((d) => d.date);
    expect(expectedDates).toHaveLength(3);

    const keys = Object.keys(data.limiterExerciseMap);
    expect(keys).toHaveLength(4 * 3);
    const names = protocol.exercises.map((e) => e.name);
    for (const key of keys) {
      expect(key.startsWith('knee|protocol|knee_control_prehab|')).toBe(true);
      const date = key.split('|').pop()!;
      expect(expectedDates).toContain(date);
      expect(data.limiterExerciseMap[key]).toHaveLength(1);
      expect(names).toContain(data.limiterExerciseMap[key][0]);
      expect(data.limiterProtocolMap[key]).toBeTruthy();
      expect(data.limiterProtocolMap[key].category).toBe('protocol');
      expect(data.limiterProtocolMap[key].protocol.pct).toBe(0);
      expect(data.limiterProtocolMap[key].protocol.sets).toBeGreaterThanOrEqual(2);
      expect(data.limiterProtocolMap[key].protocol.reps).toBeGreaterThanOrEqual(1);
      expect(data.limiterDayMap[key]).toHaveLength(1);
      expect(data.limiterDayMap[key][0]).toBeGreaterThanOrEqual(1);
      expect(data.limiterDayMap[key][0]).toBeLessThanOrEqual(7);
    }
    const wallKeys = keys.filter((k) => data.limiterExerciseMap[k][0] === 'Изометрия у стены (wall sit)');
    expect(wallKeys).toHaveLength(3);
    expect(data.limiterProtocolMap[wallKeys[0]].protocol).toMatchObject({ sets: 3, reps: 1, holdSec: 20, pct: 0 });

    const status = screen.getByRole('status');
    expect(status.getAttribute('data-tone')).toBe('ok');
    expect(status.textContent).toContain('Запрос в план отправлен: 3 дн. × 4 упр. на 1 нед.');
    expect(status.textContent).toContain('подтвердите применение в баннере ПЛ-планировщика');
    expect(status.textContent).toContain('в ББ-плане мост упражнения не добавляет');
  });

  it('payload «В план недели» реально распределяет упражнения протокола по всем 3 дням custom-ПЛ', () => {
    localStorage.setItem('he_training_planning_track', 'pl');
    render(<ProtocolLibrarySection joint="knee" />);
    fireEvent.click(
      within(protocolCardEl('Колено: контроль трекинга и прехаб')).getByRole('button', { name: 'В план недели' }),
    );
    const payload = getPlannerApply()!;
    expect(payload).toBeTruthy();

    const onChange = vi.fn();
    const showToast = vi.fn();
    const ctx: BridgeCtx = {
      program: createBlank('pl'),
      dir: 'pl',
      update: vi.fn(),
      onChange,
      showToast,
      tprofile: {} as BridgeCtx['tprofile'],
    };
    expect(applyBridgePayloadDispatch(payload, ctx)).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
    const patched = onChange.mock.calls[0][0];
    const days = patched.pl.customWeeks[0].days as Array<{ exercises: { name: string; sets: any[] }[] }>;
    expect(days).toHaveLength(3);
    const protocol = PROTOCOL_LIBRARY.find((p) => p.id === 'knee_control_prehab')!;
    const expectedNames = protocol.exercises.map((ex) => ex.name);
    // Все 3 дня недели получили весь протокол (раньше 3-й день терялся клампом dayMap).
    for (const day of days) {
      const names = day.exercises.map((e) => e.name).filter(Boolean);
      for (const exName of expectedNames) {
        expect(names.filter((n) => n === exName)).toHaveLength(1);
      }
    }
    // Изометрия у стены: holdSec → reps=1, 3 подхода, вес тела (pct=0)
    const wall = days.flatMap((d) => d.exercises).find((e) => e.name === 'Изометрия у стены (wall sit)');
    expect(wall).toBeTruthy();
    expect(wall!.sets[0]).toMatchObject({ sets: 3, reps: 1, pct: 0, rir: 2 });
    // 3 даты × 4 упражнения = 12 реально добавленных
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('добавлено упражнений — 12'));
  });

  it('«В план недели» в ББ-треке: честный отказ «Не применено», payload не пишется', () => {
    localStorage.setItem('he_training_planning_track', 'bb');
    render(<ProtocolLibrarySection joint="knee" />);
    fireEvent.click(
      within(protocolCardEl('Колено: контроль трекинга и прехаб')).getByRole('button', { name: 'В план недели' }),
    );

    expect(localStorage.getItem('he_planner_apply')).toBeNull();
    const status = screen.getByRole('status');
    expect(status.getAttribute('data-tone')).toBe('error');
    expect(status.textContent).toContain('Не применено');
    expect(status.textContent).toContain('ББ-плане');
    expect(status.textContent).not.toMatch(/^Запрос в план отправлен/);
  });

  it('иной планировщик (arm): честный отказ без записи payload', () => {
    localStorage.setItem('he_training_planning_track', 'arm');
    render(<ProtocolLibrarySection joint="knee" />);
    fireEvent.click(
      within(protocolCardEl('Колено: контроль трекинга и прехаб')).getByRole('button', { name: 'В план недели' }),
    );
    expect(localStorage.getItem('he_planner_apply')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('Не применено');
  });

  it('сбой записи he_planner_apply: честная ошибка «не применено», без ложного успеха', () => {
    localStorage.setItem('he_training_planning_track', 'pl');
    const original = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_planner_apply') throw new Error('QuotaExceededError');
      original(key, value);
    });
    render(<ProtocolLibrarySection joint="knee" />);
    fireEvent.click(
      within(protocolCardEl('Колено: контроль трекинга и прехаб')).getByRole('button', { name: 'В план недели' }),
    );
    vi.restoreAllMocks();

    expect(localStorage.getItem('he_planner_apply')).toBeNull();
    const status = screen.getByRole('status');
    expect(status.getAttribute('data-tone')).toBe('error');
    expect(status.textContent).toContain('Не удалось сохранить запрос в план');
    expect(status.textContent).toContain('не применено');
  });

  it('«Отметить выполнено»: отказ хранилища → статус-ошибка, журнал не записан, кнопка активна', () => {
    const original = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === PROTOCOL_JOURNAL_KEY) throw new Error('QuotaExceededError');
      original(key, value);
    });
    try {
      render(<ProtocolLibrarySection joint="knee" />);
      const card = protocolCardEl('Колено: контроль трекинга и прехаб');
      fireEvent.click(within(card).getByRole('button', { name: 'Отметить выполнено' }));
    } finally {
      spy.mockRestore();
    }

    expect(localStorage.getItem(PROTOCOL_JOURNAL_KEY)).toBeNull();
    const status = screen.getByRole('status');
    expect(status.getAttribute('data-tone')).toBe('error');
    expect(status.textContent).toContain('Не удалось сохранить отметку выполнения');
    const card = protocolCardEl('Колено: контроль трекинга и прехаб');
    expect(within(card).getByRole('button', { name: 'Отметить выполнено' })).not.toBeDisabled();
  });
});
