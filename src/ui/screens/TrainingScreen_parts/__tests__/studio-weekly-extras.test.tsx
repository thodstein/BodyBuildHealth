import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import {
  MeasurementsDiary,
  MicronutrientReport,
  PhotoTimeline,
  TargetChangeCard,
  WeeklyCheckInSheet,
  type MeasurementEntry,
  type MicronutrientReportData,
  type WeeklyCheckInResult,
} from '../StudioWeeklyExtras';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

/* ── WeeklyCheckInSheet ────────────────────────────────────────────────── */

const CHECKIN: WeeklyCheckInResult = {
  hasData: true,
  weightTrendKgPerWeek: -0.35,
  avgKcal: 2280,
  avgProteinG: 148,
  energyBalanceKcalPerDay: 180,
  suggestedTargetKcal: 2100,
  action: 'decrease',
  etaWeeks: 6,
  confidence: 'high',
  trainingDayKcal: 2400,
  restDayKcal: 1900,
  flags: [
    { id: 'f1', text: 'Сила падает на дефиците', tone: 'warn' },
    { id: 'f2', text: 'Белок в норме', tone: 'ok' },
    { id: 'f3', text: 'Вес стабилен', tone: 'info' },
    { id: 'f4', text: 'Темп снижения высокий', tone: 'danger' },
  ],
  suggestions: [{ id: 's1', text: 'Добавьте день отдыха' }],
  reason: 'Средние ккал выше расчётного расхода — цель снижена.',
};

const CHECKIN_NO_DATA: WeeklyCheckInResult = {
  hasData: false,
  weightTrendKgPerWeek: null,
  avgKcal: null,
  avgProteinG: null,
  energyBalanceKcalPerDay: null,
  suggestedTargetKcal: null,
  action: 'insufficient_data',
  etaWeeks: null,
  confidence: 'low',
  trainingDayKcal: null,
  restDayKcal: null,
  flags: [],
  suggestions: [],
  reason: 'Нужно минимум 7 дней дневника и взвешиваний.',
};

describe('WeeklyCheckInSheet — недельный чек-ин', () => {
  it('при open=false ничего не рендерит', () => {
    const { container } = render(<WeeklyCheckInSheet open={false} onClose={vi.fn()} result={CHECKIN} />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('рендерит метрики, уверенность, цель, флаги, подсказки и причину', () => {
    const onClose = vi.fn();
    const onApplyTarget = vi.fn();
    const onDismiss = vi.fn();
    const { container } = render(
      <WeeklyCheckInSheet
        open
        onClose={onClose}
        result={CHECKIN}
        onApplyTarget={onApplyTarget}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'Недельный чек-ин' })).toBeInTheDocument();

    const metrics = screen.getByRole('group', { name: 'Показатели недельного чек-ина' });
    expect(within(metrics).getByText('Тренд веса')).toBeInTheDocument();
    expect(within(metrics).getByText('−0,35')).toBeInTheDocument();
    expect(within(metrics).getByText('кг/нед')).toBeInTheDocument();
    expect(within(metrics).getByText('Средние ккал')).toBeInTheDocument();
    expect(within(metrics).getByText('2280')).toBeInTheDocument();
    expect(within(metrics).getByText('Белок')).toBeInTheDocument();
    expect(within(metrics).getByText('148')).toBeInTheDocument();
    expect(within(metrics).getByText('Энергобаланс')).toBeInTheDocument();
    expect(within(metrics).getByText('+180')).toBeInTheDocument();
    expect(within(metrics).getByText('ккал/день')).toBeInTheDocument();
    expect(within(metrics).getByText('ETA')).toBeInTheDocument();
    expect(within(metrics).getByText('6')).toBeInTheDocument();
    expect(within(metrics).getByText('нед')).toBeInTheDocument();

    expect(screen.getByText('Уверенность')).toBeInTheDocument();
    expect(screen.getByText('высокая')).toBeInTheDocument();

    const card = screen.getByRole('region', { name: 'Изменение цели по калориям' });
    expect(within(card).getByText('2280')).toBeInTheDocument();
    expect(within(card).getByText('2100')).toBeInTheDocument();
    expect(within(card).getByText('снизить цель')).toBeInTheDocument();
    expect(card.querySelector('.tstudio-weekly-target-suggested')?.tagName).toBe('STRONG');
    expect(within(card).getByText(CHECKIN.reason)).toBeInTheDocument();

    expect(screen.getByText('2400 ккал')).toBeInTheDocument();
    expect(screen.getByText('1900 ккал')).toBeInTheDocument();

    for (const flag of CHECKIN.flags) {
      expect(screen.getByText(flag.text)).toBeInTheDocument();
    }
    expect(screen.getByText('Внимание')).toBeInTheDocument();
    expect(screen.getByText('ОК')).toBeInTheDocument();
    expect(screen.getByText('Инфо')).toBeInTheDocument();
    expect(screen.getByText('Риск')).toBeInTheDocument();
    const infoFlag = container.querySelector('.tstudio-weekly-flag[data-tone="info"]');
    expect(infoFlag?.querySelector('.tstudio-status-tag')?.getAttribute('data-tone')).toBe('signal');

    expect(screen.getByText('Добавьте день отдыха')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Применить цель' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Оставить как есть' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Закрыть' })).toBeInTheDocument();
  });

  it('«Применить цель», «Оставить как есть» и «Закрыть» вызывают свои колбэки', () => {
    const onClose = vi.fn();
    const onApplyTarget = vi.fn();
    const onDismiss = vi.fn();
    render(
      <WeeklyCheckInSheet
        open
        onClose={onClose}
        result={CHECKIN}
        onApplyTarget={onApplyTarget}
        onDismiss={onDismiss}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Применить цель' }));
    expect(onApplyTarget).toHaveBeenCalledTimes(1);
    expect(onApplyTarget).toHaveBeenCalledWith(2100);

    const card = screen.getByRole('region', { name: 'Изменение цели по калориям' });
    fireEvent.click(within(card).getByRole('button', { name: 'Применить' }));
    expect(onApplyTarget).toHaveBeenCalledTimes(2);
    expect(onApplyTarget).toHaveBeenLastCalledWith(2100);

    fireEvent.click(within(card).getByRole('button', { name: 'Оставить' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Оставить как есть' }));
    expect(onDismiss).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('без onApplyTarget не показывает «Применить цель» и блокирует применение в карточке', () => {
    render(<WeeklyCheckInSheet open onClose={vi.fn()} result={CHECKIN} />);
    expect(screen.queryByRole('button', { name: 'Применить цель' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Оставить как есть' })).toBeNull();
    const card = screen.getByRole('region', { name: 'Изменение цели по калориям' });
    expect(within(card).getByRole('button', { name: 'Применить' })).toBeDisabled();
  });

  it('без данных показывает честный EmptyState, прочерки, «мало данных» и причину', () => {
    const onClose = vi.fn();
    const onDismiss = vi.fn();
    render(<WeeklyCheckInSheet open onClose={onClose} result={CHECKIN_NO_DATA} onDismiss={onDismiss} />);

    expect(screen.getByText('Недостаточно данных для чек-ина')).toBeInTheDocument();
    expect(screen.getByText(CHECKIN_NO_DATA.reason)).toBeInTheDocument();
    expect(screen.getByText('мало данных')).toBeInTheDocument();
    expect(screen.getByText('низкая')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Изменение цели по калориям' })).toBeNull();

    const metrics = screen.getByRole('group', { name: 'Показатели недельного чек-ина' });
    expect(within(metrics).getAllByText('—').length).toBe(5);

    expect(screen.queryByRole('button', { name: 'Применить цель' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Оставить как есть' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

/* ── TargetChangeCard ──────────────────────────────────────────────────── */

describe('TargetChangeCard — смена цели по калориям', () => {
  it('показывает текущую и жирную предлагаемую цель, действие, причину и вызывает колбэки', () => {
    const onApply = vi.fn();
    const onKeep = vi.fn();
    render(
      <TargetChangeCard
        currentKcal={2400}
        suggestedKcal={2100}
        action="decrease"
        reason="Расход ниже среднего потребления."
        onApply={onApply}
        onKeep={onKeep}
        canApply
      />,
    );

    expect(screen.getByText('2400')).toBeInTheDocument();
    expect(screen.getByText('2100')).toBeInTheDocument();
    expect(screen.getByText('снизить цель')).toBeInTheDocument();
    expect(screen.getByText('Расход ниже среднего потребления.')).toBeInTheDocument();
    expect(document.querySelector('.tstudio-weekly-target-suggested')?.tagName).toBe('STRONG');

    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Оставить' }));
    expect(onKeep).toHaveBeenCalledTimes(1);
  });

  it('переводит action в русские подписи и пропускает уже русский текст', () => {
    const { rerender } = render(
      <TargetChangeCard
        currentKcal={null}
        suggestedKcal={null}
        action="increase"
        reason=""
        onApply={vi.fn()}
        onKeep={vi.fn()}
        canApply={false}
      />,
    );
    expect(screen.getByText('повысить цель')).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(3);

    rerender(
      <TargetChangeCard
        currentKcal={2300}
        suggestedKcal={2300}
        action="hold"
        reason="Держим цель."
        onApply={vi.fn()}
        onKeep={vi.fn()}
        canApply={false}
      />,
    );
    expect(screen.getByText('оставить')).toBeInTheDocument();

    rerender(
      <TargetChangeCard
        currentKcal={2300}
        suggestedKcal={2300}
        action="снизить цель"
        reason="Держим цель."
        onApply={vi.fn()}
        onKeep={vi.fn()}
        canApply
      />,
    );
    expect(screen.getByText('снизить цель')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Применить' })).toBeEnabled();
  });

  it('кнопка «Применить» заблокирована, если canApply не передан или false', () => {
    const { rerender } = render(
      <TargetChangeCard
        currentKcal={2400}
        suggestedKcal={2100}
        action="decrease"
        reason="Причина."
        onApply={vi.fn()}
        onKeep={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Применить' })).toBeDisabled();

    rerender(
      <TargetChangeCard
        currentKcal={2400}
        suggestedKcal={2100}
        action="decrease"
        reason="Причина."
        onApply={vi.fn()}
        onKeep={vi.fn()}
        canApply={false}
      />,
    );
    expect(screen.getByRole('button', { name: 'Применить' })).toBeDisabled();
  });
});

/* ── MicronutrientReport ───────────────────────────────────────────────── */

const MICRO: MicronutrientReportData = {
  hasData: true,
  days: 7,
  items: [
    {
      id: 'iron',
      label: 'Железо',
      unit: 'мг',
      avg: 8,
      norm: 18,
      pct: 44.4,
      status: 'low',
      gap: 10,
      source: 'WHO/FAO',
      foods: ['печень', 'гречка'],
    },
    {
      id: 'magnesium',
      label: 'Магний',
      unit: 'мг',
      avg: 420,
      norm: 400,
      pct: 105,
      status: 'ok',
      gap: -20,
      source: 'NIH',
      foods: [],
    },
    {
      id: 'vitA',
      label: 'Витамин A',
      unit: 'мкг',
      avg: 1500,
      norm: 900,
      pct: 166.7,
      status: 'high',
      gap: -600,
      source: 'EFSA',
      foods: ['морковь'],
    },
    {
      id: 'vitD',
      label: 'Витамин D',
      unit: 'мкг',
      avg: 0,
      norm: 15,
      pct: 0,
      status: 'no_data',
      gap: 15,
      source: '',
      foods: [],
    },
  ],
  missingData: ['Витамин D', 'B12'],
  notes: ['Нормы — ориентир, не назначение.'],
};

describe('MicronutrientReport — микронутриенты', () => {
  it('рендерит статусы текстом, среднее/норму/%/разницу, источник, еду и примечания', () => {
    const onExplain = vi.fn();
    render(<MicronutrientReport report={MICRO} onExplain={onExplain} />);

    expect(screen.getByRole('heading', { name: 'Микронутриенты' })).toBeInTheDocument();
    expect(screen.getByText('Дней в отчёте: 7')).toBeInTheDocument();

    const list = screen.getByRole('list', { name: 'Микронутриенты по показателям' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows.length).toBe(4);

    const low = rows[0];
    expect(within(low).getByText('Железо')).toBeInTheDocument();
    expect(within(low).getByText('ниже нормы')).toBeInTheDocument();
    expect(within(low).getByText('8 мг')).toBeInTheDocument();
    expect(within(low).getByText('18 мг')).toBeInTheDocument();
    expect(within(low).getByText('44,4%')).toBeInTheDocument();
    expect(within(low).getByText('10 мг')).toBeInTheDocument();
    expect(within(low).getByText('Источник: WHO/FAO')).toBeInTheDocument();
    expect(within(low).getByText('Чем закрыть: печень, гречка')).toBeInTheDocument();

    const ok = rows[1];
    expect(within(ok).getByText('норма')).toBeInTheDocument();
    expect(within(ok).getByText('420 мг')).toBeInTheDocument();
    expect(within(ok).getByText('400 мг')).toBeInTheDocument();
    expect(within(ok).getByText('105%')).toBeInTheDocument();
    expect(within(ok).getByText('Чем закрыть: нет подсказок')).toBeInTheDocument();

    const high = rows[2];
    expect(within(high).getByText('выше верхней границы')).toBeInTheDocument();
    expect(within(high).getByText('1500 мкг')).toBeInTheDocument();
    expect(within(high).getByText('900 мкг')).toBeInTheDocument();
    expect(within(high).getByText('166,7%')).toBeInTheDocument();
    expect(within(high).getByText('Чем закрыть: морковь')).toBeInTheDocument();

    const noData = rows[3];
    expect(within(noData).getByText('нет данных')).toBeInTheDocument();
    expect(within(noData).getByText('15 мкг')).toBeInTheDocument();
    expect(within(noData).getAllByText('—').length).toBeGreaterThanOrEqual(3);
    expect(within(noData).getByText('Источник: —')).toBeInTheDocument();
    expect(within(noData).getByText('Чем закрыть: нет подсказок')).toBeInTheDocument();

    expect(low.querySelector('.tstudio-status-tag')?.getAttribute('data-tone')).toBe('warn');
    expect(ok.querySelector('.tstudio-status-tag')?.getAttribute('data-tone')).toBe('ok');
    expect(high.querySelector('.tstudio-status-tag')?.getAttribute('data-tone')).toBe('warn');
    expect(noData.querySelector('.tstudio-status-tag')?.getAttribute('data-tone')).toBe('neutral');

    expect(screen.getByText('Нет данных: Витамин D, B12')).toBeInTheDocument();
    expect(screen.getByText('Нормы — ориентир, не назначение.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Как считаются нормы' }));
    expect(onExplain).toHaveBeenCalledTimes(1);
  });

  it('null-отчёт показывает EmptyState и кнопку пояснения без списка показателей', () => {
    const onExplain = vi.fn();
    render(<MicronutrientReport report={null} onExplain={onExplain} />);

    expect(screen.getByRole('heading', { name: 'Микронутриенты' })).toBeInTheDocument();
    expect(screen.getByText('Недостаточно данных по микронутриентам')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Микронутриенты по показателям' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Как считаются нормы' }));
    expect(onExplain).toHaveBeenCalledTimes(1);
  });

  it('hasData=false показывает missingData в EmptyState, а без onExplain кнопки нет', () => {
    render(<MicronutrientReport report={{ ...MICRO, hasData: false, missingData: ['Железо', 'Цинк'] }} />);

    expect(screen.getByText('Недостаточно данных по микронутриентам')).toBeInTheDocument();
    expect(screen.getByText('Нет данных: Железо, Цинк')).toBeInTheDocument();
    expect(screen.queryByText('Магний')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Как считаются нормы' })).toBeNull();
  });

  it('hasData=true с пустым списком показывает честное EmptyState', () => {
    render(<MicronutrientReport report={{ ...MICRO, items: [] }} />);
    expect(screen.getByText('Показателей пока нет')).toBeInTheDocument();
  });
});

/* ── MeasurementsDiary ─────────────────────────────────────────────────── */

const ENTRIES: MeasurementEntry[] = [
  {
    date: '2026-12-01',
    weightKg: 82.5,
    waistCm: 82,
    hipsCm: 95,
    chestCm: 100,
    neckCm: 38,
    armCm: 36,
    thighCm: 58,
    bfPercent: 18.4,
    photoCount: 2,
  },
  {
    date: '2026-12-15',
    weightKg: 80.2,
    waistCm: 81,
    hipsCm: 94,
    chestCm: 99,
    neckCm: 38,
    armCm: 36,
    thighCm: 57,
  },
];

describe('MeasurementsDiary — замеры и прогресс', () => {
  it('рендерит записи с полями, талию/рост, Navy % и динамику веса', () => {
    render(<MeasurementsDiary entries={ENTRIES} heightCm={180} />);

    expect(screen.getByRole('heading', { name: 'Замеры и прогресс' })).toBeInTheDocument();
    expect(screen.getByText('Динамика веса')).toBeInTheDocument();
    expect(screen.getByText('−2,3 кг')).toBeInTheDocument();

    const list = screen.getByRole('list', { name: 'Записи замеров' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows.length).toBe(2);

    expect(within(rows[0]).getByText('01.12.2026')).toBeInTheDocument();
    expect(within(rows[0]).getByText('82,5')).toBeInTheDocument();
    expect(within(rows[0]).getByText('82')).toBeInTheDocument();
    expect(within(rows[0]).getByText('95')).toBeInTheDocument();
    expect(within(rows[0]).getByText('100')).toBeInTheDocument();
    expect(within(rows[0]).getByText('0,46')).toBeInTheDocument();
    expect(within(rows[0]).getByText('18,4%')).toBeInTheDocument();
    expect(within(rows[0]).getByText('Фото: 2')).toBeInTheDocument();

    expect(within(rows[1]).getByText('15.12.2026')).toBeInTheDocument();
    expect(within(rows[1]).getByText('80,2')).toBeInTheDocument();
    expect(within(rows[1]).getByText('0,45')).toBeInTheDocument();
    expect(within(rows[1]).getAllByText('—').length).toBeGreaterThanOrEqual(1);
  });

  it('удаление записи вызывает onDelete с датой', () => {
    const onDelete = vi.fn();
    render(<MeasurementsDiary entries={ENTRIES} heightCm={180} onDelete={onDelete} />);

    const list = screen.getByRole('list', { name: 'Записи замеров' });
    const rows = within(list).getAllByRole('listitem');
    fireEvent.click(within(rows[0]).getByRole('button', { name: 'Удалить' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledWith('2026-12-01');
  });

  it('форма добавления передаёт только заполненные числовые поля и очищается', () => {
    const onAdd = vi.fn();
    render(<MeasurementsDiary entries={[]} heightCm={180} onAdd={onAdd} />);

    expect(screen.getByLabelText('Дата')).toBeInTheDocument();
    for (const label of ['Вес', 'Талия', 'Бёдра', 'Грудь', 'Шея', 'Рука', 'Бедро']) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }

    fireEvent.change(screen.getByLabelText('Дата'), { target: { value: '2026-12-20' } });
    fireEvent.change(screen.getByLabelText('Вес'), { target: { value: '78.5' } });
    fireEvent.change(screen.getByLabelText('Талия'), { target: { value: '80' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить замер' }));

    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledWith({ date: '2026-12-20', weightKg: 78.5, waistCm: 80 });
    expect((screen.getByLabelText('Вес') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Талия') as HTMLInputElement).value).toBe('');
  });

  it('валидирует дату, пустой набор и некорректное число', () => {
    const onAdd = vi.fn();
    render(<MeasurementsDiary entries={[]} onAdd={onAdd} />);

    fireEvent.change(screen.getByLabelText('Дата'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить замер' }));
    expect(onAdd).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Укажите корректную дату');

    fireEvent.change(screen.getByLabelText('Дата'), { target: { value: '2026-12-20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить замер' }));
    expect(onAdd).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Добавьте хотя бы один замер');

    fireEvent.change(screen.getByLabelText('Вес'), { target: { value: '-5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить замер' }));
    expect(onAdd).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe('Введите корректное число');
  });

  it('пустой список показывает EmptyState; без onAdd формы нет, а onExplain работает', () => {
    const onExplain = vi.fn();
    const { rerender } = render(<MeasurementsDiary entries={[]} onAdd={vi.fn()} />);

    expect(screen.getByText('Замеров пока нет')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Добавить замер' })).toBeInTheDocument();

    rerender(<MeasurementsDiary entries={[]} onExplain={onExplain} />);
    expect(screen.queryByRole('button', { name: 'Добавить замер' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Как считается?' }));
    expect(onExplain).toHaveBeenCalledTimes(1);
  });

  it('одна запись — без динамики веса; без роста талия/рост показывает «—»', () => {
    const { container } = render(<MeasurementsDiary entries={[ENTRIES[0]]} />);
    expect(screen.queryByText('Динамика веса')).toBeNull();
    const row = container.querySelector('.tstudio-weekly-measure-row');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText('Талия/рост')).toBeInTheDocument();
    expect(within(row as HTMLElement).getByText('—')).toBeInTheDocument();
    expect(within(row as HTMLElement).getByText('18,4%')).toBeInTheDocument();
  });

  it('FFMI: значение, ярлык и оговорка; без роста или % жира — честный «—»', () => {
    const entries: MeasurementEntry[] = [{ date: '2026-12-01', weightKg: 90, waistCm: 82, neckCm: 38, bfPercent: 15 }];
    const { container, rerender } = render(<MeasurementsDiary entries={entries} heightCm={180} />);

    const ffmiRow = container.querySelector('[data-metric="ffmi"]') as HTMLElement;
    expect(ffmiRow).not.toBeNull();
    // calcFFMI(90, 180, 15) = 23.6 → ffmiLabel = «Отличное».
    expect(within(ffmiRow).getByText('23,6')).toBeInTheDocument();
    expect(within(ffmiRow).getByText('Отличное')).toBeInTheDocument();
    expect(screen.getByText('FFMI — ориентир состава тела, не диагноз')).toBeInTheDocument();

    rerender(<MeasurementsDiary entries={entries} />);
    const noHeight = container.querySelector('[data-metric="ffmi"]') as HTMLElement;
    expect(within(noHeight).getByText('—')).toBeInTheDocument();
    expect(screen.getByText('FFMI — нет данных о росте/жире')).toBeInTheDocument();

    rerender(<MeasurementsDiary entries={[{ date: '2026-12-01', weightKg: 90 }]} heightCm={180} />);
    const noBf = container.querySelector('[data-metric="ffmi"]') as HTMLElement;
    expect(within(noBf).getByText('—')).toBeInTheDocument();
    expect(screen.getByText('FFMI — нет данных о росте/жире')).toBeInTheDocument();
  });

  it('ETA цели: показывает недели по движку при падающем тренде и честно молчит без цели/тренда', () => {
    const tenDays: MeasurementEntry[] = Array.from({ length: 10 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      weightKg: Math.round((85 - i * 0.1) * 10) / 10,
    }));
    const { container, rerender } = render(<MeasurementsDiary entries={tenDays} heightCm={180} goalWeight={80} />);

    // 9 дней (2026-11-01…11-10), Δ = 84.1 − 85 = −0.9 кг → weeklyRate = (−0.9 / 9) × 7 = −0.7 кг/нед.
    // projectWeight от 84.1 к 80: w=5 → 80.6 > 80, w=6 → 79.9 ≤ 80 → 6 нед.
    const etaRow = container.querySelector('[data-metric="goal-eta"]') as HTMLElement;
    expect(within(etaRow).getByText('цель 80 кг — ориентировочно через 6 нед (при текущем темпе)')).toBeInTheDocument();
    expect(
      screen.getByText('прогноз — линейная экстраполяция текущего тренда веса из замеров, не гарантия'),
    ).toBeInTheDocument();

    rerender(<MeasurementsDiary entries={tenDays} heightCm={180} />);
    expect(container.querySelector('[data-metric="goal-eta"]')?.textContent).toContain('—');
    expect(screen.getByText('нет данных для прогноза — цель по весу не задана')).toBeInTheDocument();

    rerender(<MeasurementsDiary entries={[tenDays[0]]} heightCm={180} goalWeight={80} />);
    expect(container.querySelector('[data-metric="goal-eta"]')?.textContent).toContain('—');
    expect(screen.getByText('нет данных для прогноза — нужно минимум два замера веса')).toBeInTheDocument();

    rerender(
      <MeasurementsDiary
        entries={[
          { date: '2026-11-01', weightKg: 85 },
          { date: '2026-11-15', weightKg: 85 },
        ]}
        heightCm={180}
        goalWeight={80}
      />,
    );
    expect(container.querySelector('[data-metric="goal-eta"]')?.textContent).toContain('—');
    expect(screen.getByText('нет данных для прогноза — тренд веса нулевой')).toBeInTheDocument();

    rerender(
      <MeasurementsDiary
        entries={[
          { date: '2026-11-01', weightKg: 80 },
          { date: '2026-11-10', weightKg: 81 },
          { date: '2026-11-20', weightKg: 82 },
        ]}
        heightCm={180}
        goalWeight={75}
      />,
    );
    expect(container.querySelector('[data-metric="goal-eta"]')?.textContent).toContain('—');
    expect(screen.getByText('нет данных для прогноза — тренд веса не в сторону цели')).toBeInTheDocument();
  });

  it('ETA цели: слишком медленный темп за 12 нед — честный «прогноз не построен»', () => {
    // 14 дней, Δ = 84.9 − 85 = −0.1 кг → weeklyRate = (−0.1 / 14) × 7 = −0.05 кг/нед.
    // За горизонт 12 нед: 84.9 − 0.05 × 12 = 84.3 > 80 — цель не достигается.
    const { container } = render(
      <MeasurementsDiary
        entries={[
          { date: '2026-11-01', weightKg: 85 },
          { date: '2026-11-15', weightKg: 84.9 },
        ]}
        heightCm={180}
        goalWeight={80}
      />,
    );
    expect(container.querySelector('[data-metric="goal-eta"]')?.textContent).toContain('—');
    expect(
      screen.getByText('прогноз не построен: за 12 нед при текущем темпе цель не достигается'),
    ).toBeInTheDocument();
  });

  it('ETA цели: разреженные замеры считают темп по дням, а не по числу записей', () => {
    // 85 @ 2026-11-01 → 84 @ 2026-12-13: 42 дня, Δ = −1 кг → weeklyRate = (−1 / 42) × 7 ≈ −0.167 кг/нед.
    // За 12 нед: 84 − 2 = 82 > 80 — прогноз не построен (а не «через 2 нед» как при делении на число записей).
    const { container } = render(
      <MeasurementsDiary
        entries={[
          { date: '2026-12-13', weightKg: 84 },
          { date: '2026-11-01', weightKg: 85 },
        ]}
        heightCm={180}
        goalWeight={80}
      />,
    );
    expect(container.querySelector('[data-metric="goal-eta"]')?.textContent).toContain('—');
    expect(
      screen.getByText('прогноз не построен: за 12 нед при текущем темпе цель не достигается'),
    ).toBeInTheDocument();
  });

  it('ETA цели: интервал меньше недели — честное «мало данных для прогноза»', () => {
    const { container } = render(
      <MeasurementsDiary
        entries={[
          { date: '2026-11-05', weightKg: 84.5 },
          { date: '2026-11-01', weightKg: 85 },
        ]}
        heightCm={180}
        goalWeight={80}
      />,
    );
    expect(container.querySelector('[data-metric="goal-eta"]')?.textContent).toContain('—');
    expect(screen.getByText('мало данных для прогноза — нужен интервал не меньше недели')).toBeInTheDocument();
  });

  it('ETA цели: цель уже пройдена или совпадает — «уже достигнута», а не «тренд не в сторону цели»', () => {
    const entries: MeasurementEntry[] = [
      { date: '2026-11-01', weightKg: 85 },
      { date: '2026-11-15', weightKg: 79.5 },
    ];
    const { container, rerender } = render(<MeasurementsDiary entries={entries} heightCm={180} goalWeight={80} />);
    const etaRow = container.querySelector('[data-metric="goal-eta"]') as HTMLElement;
    expect(within(etaRow).getByText('цель 80 кг — уже достигнута (текущий вес 79,5 кг)')).toBeInTheDocument();

    rerender(
      <MeasurementsDiary
        entries={[
          { date: '2026-11-01', weightKg: 85 },
          { date: '2026-11-15', weightKg: 80 },
        ]}
        heightCm={180}
        goalWeight={80}
      />,
    );
    expect(container.querySelector('[data-metric="goal-eta"]')?.textContent).toContain(
      'цель 80 кг — уже достигнута (текущий вес 80 кг)',
    );
  });
});

/* ── PhotoTimeline ─────────────────────────────────────────────────────── */

describe('PhotoTimeline — фото прогресса', () => {
  it('пустой список показывает EmptyState, кнопку «Добавить фото» и приватную заметку', () => {
    const onAdd = vi.fn();
    const { container } = render(<PhotoTimeline photos={[]} onAdd={onAdd} />);

    expect(screen.getByRole('heading', { name: 'Фото прогресса' })).toBeInTheDocument();
    expect(screen.getByText('Фото прогресса пока нет')).toBeInTheDocument();
    expect(screen.getByText('Фото остаются на устройстве и не отправляются в сеть')).toBeInTheDocument();
    expect(container.querySelectorAll('img').length).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: /^Добавить фото/ }));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('рендерит фото с src, заглушку «Фото на устройстве», даты, подписи и удаление', () => {
    const onDelete = vi.fn();
    const { container } = render(
      <PhotoTimeline
        photos={[{ date: '2026-12-01', label: 'Старт', src: 'data:image/png;base64,AAAA' }, { date: '2026-12-15' }]}
        onDelete={onDelete}
      />,
    );

    const imgs = container.querySelectorAll('img');
    expect(imgs.length).toBe(1);
    expect(imgs[0].getAttribute('src')).toBe('data:image/png;base64,AAAA');
    expect(imgs[0].getAttribute('alt')).toContain('Старт');
    expect(screen.getByText('Фото на устройстве')).toBeInTheDocument();
    expect(screen.getByText('01.12.2026')).toBeInTheDocument();
    expect(screen.getByText('15.12.2026')).toBeInTheDocument();
    expect(screen.getByText('Старт')).toBeInTheDocument();
    expect(screen.getByText('Фото остаются на устройстве и не отправляются в сеть')).toBeInTheDocument();

    const list = screen.getByRole('list', { name: 'Лента фото прогресса' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows.length).toBe(2);
    fireEvent.click(within(rows[0]).getByRole('button', { name: 'Удалить' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    // Удаляется конкретная запись (объект + индекс), а не все фото за дату.
    expect(onDelete).toHaveBeenCalledWith({ date: '2026-12-01', label: 'Старт', src: 'data:image/png;base64,AAAA' }, 0);
  });

  it('не выполняет сетевых запросов и не подставляет удалённые URL', () => {
    const originalFetch = globalThis.fetch;
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    try {
      const { container } = render(
        <PhotoTimeline photos={[{ date: '2026-12-01', src: 'data:image/png;base64,BBBB' }, { date: '2026-12-02' }]} />,
      );
      expect(fetchSpy).not.toHaveBeenCalled();
      const imgs = Array.from(container.querySelectorAll('img'));
      expect(imgs.length).toBe(1);
      for (const img of imgs) {
        expect(img.getAttribute('src') || '').not.toMatch(/^https?:/i);
      }
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('без onAdd и onDelete не показывает соответствующих кнопок', () => {
    render(<PhotoTimeline photos={[{ date: '2026-12-01' }]} />);
    expect(screen.queryByRole('button', { name: /^Добавить фото/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Удалить' })).toBeNull();
  });
});

/* ── Гигиена разметки и стилей ─────────────────────────────────────────── */

describe('StudioWeeklyExtras — отсутствие нативных контролов и запрещённых стилей', () => {
  it('в TSX нет select/checkbox, в CSS нет raw hex, градиентов и backdrop-filter', () => {
    const tsx = fs.readFileSync(
      path.join(process.cwd(), 'src/ui/screens/TrainingScreen_parts/StudioWeeklyExtras.tsx'),
      'utf8',
    );
    const css = fs.readFileSync(
      path.join(process.cwd(), 'src/ui/screens/TrainingScreen_parts/StudioWeeklyExtras.css'),
      'utf8',
    );
    expect(tsx).not.toMatch(/<select\b|type=["']checkbox["']/i);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/gradient\s*\(|backdrop-filter/i);
    expect(css).toContain('min-height: 44px');
  });
});
