/**
 * exec-warmup-reset.test.tsx — отметки разминки дня принадлежат ДНЮ, а не хабу.
 *
 * Ключи отметок — индексы пунктов (`ew_0_1`), они одинаковые во всех днях
 * микроцикла. До фикса галочки, поставленные в разминке дня 1, оставались
 * отмеченными после переключения на день 2: «N/N · 100%» врало, а
 * `startSession` записывал чужое качество разминки в журнал.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { ExecutionZone } from '../ExecutionZone';

const micro = {
  mesocycleType: 'accumulation',
  days: [
    {
      day: 'Пн',
      isTraining: true,
      exercises: [{ name: 'Жим штанги лёжа', sets: 4, reps: 8, weight: 80, restSec: 90 }],
    },
    {
      day: 'Ср',
      isTraining: true,
      exercises: [{ name: 'Приседания со штангой', sets: 5, reps: 5, weight: 120, restSec: 150 }],
    },
  ],
} as any;

const noop = () => {};

let setDayExternal: (day: number) => void = noop;
let setWeekExternal: (week: number) => void = noop;

const Harness: React.FC = () => {
  const [day, setDay] = React.useState(0);
  const [week, setWeek] = React.useState(1);
  setDayExternal = setDay;
  setWeekExternal = setWeek;
  return (
    <ExecutionZone
      tab="runtime"
      goal=""
      level=""
      recovery={3}
      trainingOutput={null}
      macrocycle={{ name: 'Микроцикл' } as any}
      currentMicrocycle={micro}
      selectedWeek={week}
      runtimeDay={day}
      setRuntimeDay={setDay}
      runtimeExIdx={0}
      setRuntimeExIdx={noop as any}
      runtimeStarted={false}
      setRuntimeStarted={noop as any}
      plRuntime={null}
      plRunOpen={false}
      setPlRunOpen={noop as any}
      diary={{} as any}
      onRefresh={noop}
    />
  );
};

const warmupHeader = (container: HTMLElement) =>
  container.querySelector('[aria-label="Разминка дня"]') as HTMLElement | null;
const warmupBadgeText = (container: HTMLElement) => (warmupHeader(container)?.textContent || '').replace(/\s+/g, ' ');

describe('ExecutionZone: отметки разминки сбрасываются при смене дня', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('галочки дня 1 не переезжают в день 2', () => {
    const { container } = render(<Harness />);
    const header = warmupHeader(container) as HTMLElement;
    expect(header).not.toBeNull();
    fireEvent.click(header);
    const body = container.querySelector('[data-warmup-body]') as HTMLElement;
    expect(body).not.toBeNull();

    const items = Array.from(body.querySelectorAll('li button')) as HTMLButtonElement[];
    expect(items.length).toBeGreaterThan(0);
    fireEvent.click(items[0]);
    expect(items[0].getAttribute('aria-pressed')).toBe('true');
    expect(warmupBadgeText(container)).toContain(`1/${items.length}`);

    act(() => setDayExternal(1));

    const body2 = container.querySelector('[data-warmup-body]') as HTMLElement;
    expect(body2).not.toBeNull();
    const items2 = Array.from(body2.querySelectorAll('li button')) as HTMLButtonElement[];
    expect(items2.length).toBeGreaterThan(0);
    expect(items2.every((button) => button.getAttribute('aria-pressed') === 'false')).toBe(true);
    expect(warmupBadgeText(container)).toContain(`0/${items2.length} · 0%`);
  });

  it('смена недели с тем же днём и тем же первым упражнением тоже сбрасывает отметки', () => {
    const { container } = render(<Harness />);
    fireEvent.click(warmupHeader(container) as HTMLElement);
    const body = container.querySelector('[data-warmup-body]') as HTMLElement;
    const items = Array.from(body.querySelectorAll('li button')) as HTMLButtonElement[];
    fireEvent.click(items[0]);
    expect(warmupBadgeText(container)).toContain(`1/${items.length}`);

    act(() => setWeekExternal(2));

    const itemsAfter = Array.from(
      (container.querySelector('[data-warmup-body]') as HTMLElement).querySelectorAll('li button'),
    ) as HTMLButtonElement[];
    expect(itemsAfter.every((button) => button.getAttribute('aria-pressed') === 'false')).toBe(true);
    expect(warmupBadgeText(container)).toContain(`0/${itemsAfter.length} · 0%`);
  });
});
