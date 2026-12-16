/**
 * program-revisions.test.tsx — честный экран «История правок»:
 *  - журнал meta.revisions (новые сверху);
 *  - diff live-программы с последней сохранённой (нагрузки/упражнения/недели/дни);
 *  - без сохранённой версии и без ревизий — понятные сообщения.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ProgramRevisionsDiff, diffPrograms } from '../ProgramRevisions';
import { createBlank, saveUserProgram } from '../../../../engines/user-program/program-store';
import type { UserBlock, UserProgram, UserWeek } from '../../../../engines/user-program/user-program.types';

function makeBlock(id: string, name: string, setCount: number): UserBlock {
  return {
    id,
    type: 'accessory',
    exerciseName: name,
    muscle: 'chest',
    role: 'accessory',
    sets: Array.from({ length: setCount }, () => ({ reps: 8, rir: 2, weight: 60, restSec: 120 })),
  };
}

function makeBB(id: string, blocks: UserBlock[]): UserProgram {
  const p = createBlank('bb');
  p.meta.id = id;
  p.meta.title = 'Программа';
  p.meta.weeks = 1;
  p.meta.daysPerWeek = 1;
  const week: UserWeek = {
    week: 1,
    phase: 'accumulation',
    deload: false,
    sessions: [{ id: `${id}-s1`, name: 'День 1', focus: '', blocks }],
  };
  p.bb!.weeks = [week];
  return p;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

beforeEach(() => localStorage.clear());

describe('ProgramRevisionsDiff — diff с последней сохранённой версией', () => {
  it('сохранённая A + live B (изменены подходы и добавлено упражнение) → показывает изменения', () => {
    const saved = makeBB('rev-diff', [makeBlock('b1', 'Жим лёжа', 3), makeBlock('b2', 'Приседания', 4)]);
    saveUserProgram(saved, 'seed');

    const live = clone(saved);
    live.bb!.weeks[0].sessions[0].blocks = [
      makeBlock('b1', 'Жим лёжа', 5),
      makeBlock('b2', 'Приседания', 4),
      makeBlock('b3', 'Тяга', 4),
    ];

    const { container } = render(<ProgramRevisionsDiff program={live} />);
    const diff = container.querySelector('[data-testid="revision-diff"]');
    expect(diff, 'нет блока diff').toBeTruthy();

    const benchRow = container.querySelector(
      '[data-testid="revision-diff-row"][data-change-key="exercise:Жим лёжа"]',
    ) as HTMLElement | null;
    expect(benchRow, 'нет строки изменения подходов жима').toBeTruthy();
    expect(benchRow!.textContent).toContain('3');
    expect(benchRow!.textContent).toContain('5');
    expect(benchRow!.textContent).toContain('+2');

    const newRow = container.querySelector(
      '[data-testid="revision-diff-row"][data-change-key="exercise:Тяга"]',
    ) as HTMLElement | null;
    expect(newRow, 'нет строки нового упражнения').toBeTruthy();
    expect(newRow!.textContent).toContain('0');
    expect(newRow!.textContent).toContain('4');

    // Неизменённое упражнение в diff не попадает.
    expect(
      container.querySelector('[data-testid="revision-diff-row"][data-change-key="exercise:Приседания"]'),
    ).toBeNull();
  });

  it('сохранённая совпадает с текущей → «Изменений нет»', () => {
    const program = makeBB('rev-same', [makeBlock('b1', 'Жим лёжа', 3)]);
    saveUserProgram(program, 'seed');
    const { container } = render(<ProgramRevisionsDiff program={clone(program)} />);
    expect(container.querySelector('[data-testid="revision-diff-none"]')?.textContent).toContain('Изменений нет');
  });

  it('без сохранённой версии → честное сообщение', () => {
    const live = makeBB('rev-unsaved', [makeBlock('b1', 'Жим лёжа', 3)]);
    const { container } = render(<ProgramRevisionsDiff program={live} />);
    expect(container.querySelector('[data-testid="revision-diff-empty"]')?.textContent).toContain(
      'Сохранённой версии для сравнения пока нет',
    );
    expect(container.querySelector('[data-testid="revision-diff"]')).toBeNull();
  });
});

describe('ProgramRevisionsDiff — журнал meta.revisions', () => {
  it('рендерит ревизии из meta.revisions, новые сверху', () => {
    const p = makeBB('rev-list', [makeBlock('b1', 'Жим лёжа', 3)]);
    p.meta.revisions = [
      { ts: '2026-01-01T10:00:00.000Z', note: 'Первая правка' },
      { ts: '2026-01-02T10:00:00.000Z', note: 'Вторая правка' },
      { ts: '2026-01-03T10:00:00.000Z', note: 'Свежая правка' },
    ];
    const { container } = render(<ProgramRevisionsDiff program={p} />);
    const items = Array.from(container.querySelectorAll('[data-testid="revision-item"]')) as HTMLElement[];
    expect(items).toHaveLength(3);
    expect(items[0].textContent).toContain('Свежая правка');
    expect(items[1].textContent).toContain('Вторая правка');
    expect(items[2].textContent).toContain('Первая правка');
    expect(container.querySelector('[data-testid="revision-list-empty"]')).toBeNull();
  });

  it('пустой журнал → подсказка «Сохранённых ревизий пока нет»', () => {
    const p = makeBB('rev-empty', [makeBlock('b1', 'Жим лёжа', 3)]);
    p.meta.revisions = [];
    const { container } = render(<ProgramRevisionsDiff program={p} />);
    expect(container.querySelector('[data-testid="revision-list-empty"]')?.textContent).toContain(
      'Сохранённых ревизий пока нет',
    );
  });

  it('частичный объект meta (как в лёгких тестах) не роняет компонент', () => {
    const { container } = render(<ProgramRevisionsDiff program={{ meta: { id: 't' } } as never} />);
    expect(container.querySelector('.train-revisions')).toBeTruthy();
    expect(container.querySelector('[data-testid="revision-diff-empty"]')).toBeTruthy();
  });
});

describe('diffPrograms — PL custom и Hybrid', () => {
  it('PL custom: считает подходы по названию упражнения из customWeeks', () => {
    const a = createBlank('pl');
    a.meta.id = 'pl-diff';
    a.pl!.customWeeks![0].days[0].exercises = [
      { name: 'Присед', lift: 'squat', sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }] },
    ];
    const b = clone(a);
    b.pl!.customWeeks![0].days[0].exercises[0].sets[0].sets = 5;

    const changes = diffPrograms(a, b);
    const squat = changes.find((c) => c.kind === 'exercise' && c.label === 'Присед');
    expect(squat).toBeTruthy();
    if (squat && 'delta' in squat) {
      expect(squat.from).toBe(3);
      expect(squat.to).toBe(5);
      expect(squat.delta).toBe(2);
    }
  });

  it('Hybrid: считает подходы из hybrid.bbWeeks и число недель', () => {
    const a = createBlank('hybrid');
    a.meta.id = 'hybrid-diff';
    const week: UserWeek = {
      week: 1,
      phase: 'accumulation',
      deload: false,
      sessions: [{ id: 'hs1', name: 'День 1', focus: '', blocks: [makeBlock('hb1', 'Присед', 2)] }],
    };
    a.hybrid!.bbWeeks = [week];
    a.hybrid!.weeksOverride = 1;
    const b = clone(a);
    b.hybrid!.bbWeeks[0].sessions[0].blocks[0].sets.push({ reps: 8, rir: 2, weight: 60, restSec: 120 });
    b.hybrid!.bbWeeks.push({ ...clone(b.hybrid!.bbWeeks[0]), week: 2 });
    b.hybrid!.weeksOverride = 2;

    const changes = diffPrograms(a, b);
    const squat = changes.find((c) => c.kind === 'exercise' && c.label === 'Присед');
    expect(squat).toBeTruthy();
    if (squat && 'delta' in squat) {
      expect(squat.from).toBe(2);
      expect(squat.to).toBe(6);
    }
    const weeks = changes.find((c) => c.kind === 'weeks');
    expect(weeks).toBeTruthy();
    if (weeks && 'delta' in weeks) {
      expect(weeks.from).toBe(1);
      expect(weeks.to).toBe(2);
    }
  });
});
