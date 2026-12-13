/**
 * exec-hub-heat.test.tsx — тепловая карта тренировок: месяц (сетка Пн…Вс +
 * агрегат по дням недели) и неделя.
 *
 * Проверяем, что карта рисует ФАКТ из журнала, а не план: день отдыха —
 * интенсивность 0, тренировка — больше нуля; агрегат по дням недели считает
 * сессии по фикстуре; пустой журнал даёт честные нули и «нет тренировок»,
 * а не NaN/undefined.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { ExecutionZone } from '../ExecutionZone';
import { saveSessions } from '../../../../engines/workout-logger.engine';
import { localIsoDate, shiftIsoDate } from '../../../../core/local-date';

const noop = () => {};
const TODAY = localIsoDate();
const YESTERDAY = shiftIsoDate(TODAY, -1);

const exercise = (name: string, sets: number) => ({
  name,
  muscleGroup: 'chest',
  restSec: 90,
  targetSets: Array.from({ length: sets }, () => ({ weight: 80, reps: 8, rir: 2 })),
});

/** Минимальный план: сегодня и вчера — чтобы у карты был и план, и факт. */
const PLAN = {
  track: 'pl',
  focus: 'Жим',
  week: 1,
  startDate: TODAY,
  days: [
    { label: 'День 1 · Грудь', date: TODAY, exercises: [exercise('Жим штанги лёжа', 4)] },
    { label: 'День 2 · Спина', date: YESTERDAY, exercises: [exercise('Тяга штанги', 6)] },
  ],
};

/** Сырые сессии журнала: движку факта нужны только дата/подходы/тоннаж. */
const workout = (date: string, sets: number, volume: number) =>
  ({ sessionId: `s-${date}`, date, totalSets: sets, totalVolume: volume, durationMin: 60, exercises: [] }) as any;

const Harness: React.FC<{ plan?: any; micro?: any }> = ({ plan, micro }) => {
  const [open, setOpen] = React.useState(false);
  const [started, setStarted] = React.useState(false);
  const [runtimeDay, setRuntimeDay] = React.useState(0);
  return (
    <ExecutionZone
      tab="runtime"
      goal=""
      level=""
      recovery={3}
      trainingOutput={null}
      macrocycle={micro ? ({ name: 'Микроцикл' } as any) : null}
      currentMicrocycle={micro ?? null}
      selectedWeek={1}
      runtimeDay={runtimeDay}
      setRuntimeDay={setRuntimeDay}
      runtimeExIdx={0}
      setRuntimeExIdx={noop as any}
      runtimeLogs={{}}
      setRuntimeLogs={noop as any}
      runtimeStarted={started}
      setRuntimeStarted={setStarted}
      plRuntime={plan ?? null}
      plRunOpen={open}
      setPlRunOpen={setOpen}
      runtimeSetW={0}
      setRuntimeSetW={noop as any}
      runtimeSetR={0}
      setRuntimeSetR={noop as any}
      runtimeSetRP={0}
      setRuntimeSetRP={noop as any}
      runtimeSetRI={0}
      setRuntimeSetRI={noop as any}
      diary={{} as any}
      onRefresh={noop}
    />
  );
};

const openMonth = (container: HTMLElement) => {
  fireEvent.click(container.querySelector('[data-scale="month"]') as HTMLElement);
  return container.querySelector('[data-scale-panel="month"]') as HTMLElement;
};

describe('ExecutionZone: тепловая карта месяца', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.removeItem('he_exec_scale_v1');
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('сетка месяца: у тренировки интенсивность > 0, у дня отдыха — 0', () => {
    saveSessions([workout(TODAY, 4, 2560), workout(YESTERDAY, 6, 3600)]);
    const { container } = render(<Harness plan={PLAN} />);
    const panel = openMonth(container);

    const month = new Date();
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const cells = panel.querySelectorAll('[data-heat="month"]');
    expect(cells.length).toBe(daysInMonth);

    const todayCell = panel.querySelector(`[data-heat="month"][data-date="${TODAY}"]`) as HTMLElement;
    expect(todayCell).not.toBeNull();
    expect(Number(todayCell.getAttribute('data-intensity'))).toBeGreaterThan(0);

    const restDay = Array.from(cells).find(
      (cell) => cell.getAttribute('data-status') === 'rest' && cell.getAttribute('data-intensity') === '0',
    );
    expect(restDay).toBeTruthy();
  });

  it('агрегат по дням недели: 7 строк Пн…Вс и счётчик сессий по факту', () => {
    saveSessions([workout(TODAY, 4, 2560), workout(YESTERDAY, 6, 3600)]);
    const { container } = render(<Harness plan={PLAN} />);
    const panel = openMonth(container);

    const rows = panel.querySelectorAll('[data-heat="weekday"]');
    expect(rows.length).toBe(7);
    expect(rows[0].textContent).toContain('Пн');
    expect(rows[6].textContent).toContain('Вс');

    // Факт считаем только по дням этого месяца: вчерашняя дата может быть в прошлом.
    const inMonth = [TODAY, YESTERDAY].filter((date) => date.slice(0, 7) === TODAY.slice(0, 7));
    const expected = new Set(inMonth).size;
    const total = Array.from(rows).reduce((sum, row) => sum + Number(row.getAttribute('data-sessions')), 0);
    expect(total).toBe(expected);
  });

  it('недельная панель — ровно 7 ячеек Пн…Вс', () => {
    saveSessions([workout(TODAY, 4, 2560)]);
    const { container } = render(<Harness plan={PLAN} />);
    fireEvent.click(container.querySelector('[data-scale="week"]') as HTMLElement);
    const panel = container.querySelector('[data-scale-panel="week"]') as HTMLElement;
    expect(panel).not.toBeNull();
    expect(panel.querySelectorAll('[data-heat="week"]').length).toBe(7);
    expect(panel.textContent).not.toContain('NaN');
  });

  it('пустой журнал — честные нули и «нет тренировок», без NaN/undefined', () => {
    const { container } = render(<Harness />);
    const panel = openMonth(container);

    expect(panel.textContent).toContain('нет тренировок');
    expect(panel.textContent).toContain('план на месяц не задан');
    expect(panel.textContent).not.toContain('NaN');
    expect(panel.textContent).not.toContain('undefined');

    const rows = panel.querySelectorAll('[data-heat="weekday"]');
    expect(rows.length).toBe(7);
    expect(Array.from(rows).every((row) => row.getAttribute('data-sessions') === '0')).toBe(true);
  });
});
