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

  it('изменены только вес/повторы/RIR при том же числе подходов → diff показывает детали', () => {
    const saved = makeBB('rev-attrs', [makeBlock('b1', 'Жим лёжа', 3), makeBlock('b2', 'Приседания', 2)]);
    saveUserProgram(saved, 'seed');

    const live = clone(saved);
    const sets = live.bb!.weeks[0].sessions[0].blocks[0].sets;
    for (const set of sets) {
      set.weight = 65;
      set.reps = '8-10';
      set.rir = 1;
    }

    const { container } = render(<ProgramRevisionsDiff program={live} />);
    const benchRow = container.querySelector(
      '[data-testid="revision-diff-row"][data-change-key="exercise:Жим лёжа"]',
    ) as HTMLElement | null;
    expect(benchRow, 'нет строки изменённого веса/повторов/RIR').toBeTruthy();

    const details = Array.from(benchRow!.querySelectorAll('[data-testid="revision-diff-detail"]')) as HTMLElement[];
    expect(details.map((d) => d.textContent)).toEqual(['вес: 60 → 65 кг', 'повторы: 8 → 8-10', 'RIR: 2 → 1']);
    expect(details.map((d) => d.getAttribute('data-change-detail'))).toEqual(['weight', 'reps', 'rir']);
    expect(benchRow!.querySelector('[data-change-detail="weight"]')?.getAttribute('data-detail-from')).toBe('60');
    expect(benchRow!.querySelector('[data-change-detail="weight"]')?.getAttribute('data-detail-to')).toBe('65');
    // Число подходов не менялось — «N → N +0» не показываем, только детали.
    expect(benchRow!.querySelector('[data-testid="revision-diff-delta"]')).toBeNull();

    // Упражнение с неизменными подходами в diff не попадает.
    expect(
      container.querySelector('[data-testid="revision-diff-row"][data-change-key="exercise:Приседания"]'),
    ).toBeNull();
  });

  it('изменён только вес → одна деталь веса, без ложных повторов/RIR', () => {
    const saved = makeBB('rev-weight-only', [makeBlock('b1', 'Жим лёжа', 2)]);
    saveUserProgram(saved, 'seed');
    const live = clone(saved);
    live.bb!.weeks[0].sessions[0].blocks[0].sets.forEach((s) => {
      s.weight = 62.5;
    });

    const { container } = render(<ProgramRevisionsDiff program={live} />);
    const row = container.querySelector(
      '[data-testid="revision-diff-row"][data-change-key="exercise:Жим лёжа"]',
    ) as HTMLElement | null;
    expect(row).toBeTruthy();
    const details = Array.from(row!.querySelectorAll('[data-testid="revision-diff-detail"]')) as HTMLElement[];
    expect(details).toHaveLength(1);
    expect(details[0].textContent).toBe('вес: 60 → 62.5 кг');
    expect(row!.textContent).not.toContain('повторы:');
    expect(row!.textContent).not.toContain('RIR:');
  });

  it('отсутствующий вес не выдумывается — показывается «—»', () => {
    const saved = makeBB('rev-missing-weight', [makeBlock('b1', 'Подтягивания', 2)]);
    saved.bb!.weeks[0].sessions[0].blocks[0].sets.forEach((s) => {
      delete s.weight;
    });
    saveUserProgram(saved, 'seed');
    const live = clone(saved);
    live.bb!.weeks[0].sessions[0].blocks[0].sets.forEach((s) => {
      s.weight = 10;
    });

    const { container } = render(<ProgramRevisionsDiff program={live} />);
    const row = container.querySelector(
      '[data-testid="revision-diff-row"][data-change-key="exercise:Подтягивания"]',
    ) as HTMLElement | null;
    expect(row).toBeTruthy();
    expect(row!.textContent).toContain('вес: — → 10 кг');
  });

  it('несколько недель: изменение только во 2-й неделе → weeks [2] и бейдж «нед 2»', () => {
    const saved = makeBB('rev-weeks', [makeBlock('b1', 'Жим лёжа', 3)]);
    saved.meta.weeks = 2;
    saved.bb!.weeks = [1, 2].map((week) => ({
      week,
      phase: 'accumulation' as const,
      deload: false,
      sessions: [{ id: `w${week}-s1`, name: 'День 1', focus: '', blocks: [makeBlock(`w${week}-b1`, 'Жим лёжа', 3)] }],
    }));
    saveUserProgram(saved, 'seed');

    const live = clone(saved);
    live.bb!.weeks[1].sessions[0].blocks[0].sets.forEach((s) => {
      s.weight = 70;
    });

    const changes = diffPrograms(saved, live);
    const bench = changes.find((c) => c.kind === 'exercise' && c.label === 'Жим лёжа');
    expect(bench && 'weeks' in bench ? bench.weeks : undefined).toEqual([2]);

    const { container } = render(<ProgramRevisionsDiff program={live} />);
    const row = container.querySelector(
      '[data-testid="revision-diff-row"][data-change-key="exercise:Жим лёжа"]',
    ) as HTMLElement | null;
    expect(row).toBeTruthy();
    expect(row!.querySelector('[data-testid="revision-diff-weeks"]')?.textContent).toBe('нед 2');
  });

  it('новое упражнение только во 2-й неделе → weeks [2]', () => {
    const saved = makeBB('rev-new-week2', [makeBlock('b1', 'Приседания', 3)]);
    saved.meta.weeks = 2;
    saved.bb!.weeks = [1, 2].map((week) => ({
      week,
      phase: 'accumulation' as const,
      deload: false,
      sessions: [{ id: `w${week}-s1`, name: 'День 1', focus: '', blocks: [makeBlock(`w${week}-b1`, 'Приседания', 3)] }],
    }));
    saveUserProgram(saved, 'seed');

    const live = clone(saved);
    live.bb!.weeks[1].sessions[0].blocks.push(makeBlock('w2-b2', 'Тяга', 4));

    const changes = diffPrograms(saved, live);
    const row = changes.find((c) => c.kind === 'exercise' && c.label === 'Тяга');
    expect(row && 'weeks' in row ? row.weeks : undefined).toEqual([2]);
    expect(row && 'delta' in row ? row.delta : undefined).toBe(4);
  });

  it('изменения в обеих неделях → weeks [1, 2] по возрастанию', () => {
    const saved = makeBB('rev-both-weeks', [makeBlock('b1', 'Жим лёжа', 3)]);
    saved.meta.weeks = 2;
    saved.bb!.weeks = [1, 2].map((week) => ({
      week,
      phase: 'accumulation' as const,
      deload: false,
      sessions: [{ id: `w${week}-s1`, name: 'День 1', focus: '', blocks: [makeBlock(`w${week}-b1`, 'Жим лёжа', 3)] }],
    }));
    const live = clone(saved);
    live.bb!.weeks[1].sessions[0].blocks[0].sets.forEach((s) => {
      s.rir = 1;
    });
    live.bb!.weeks[0].sessions[0].blocks[0].sets.forEach((s) => {
      s.weight = 62.5;
    });

    const changes = diffPrograms(saved, live);
    const bench = changes.find((c) => c.kind === 'exercise' && c.label === 'Жим лёжа');
    expect(bench && 'weeks' in bench ? bench.weeks : undefined).toEqual([1, 2]);
  });

  it('без изменений недельных сигнатур (число подходов то же, вес в одной неделе) — бейдж только у изменённой недели', () => {
    const saved = makeBB('rev-unchanged-weeks', [makeBlock('b1', 'Жим лёжа', 2)]);
    saved.meta.weeks = 2;
    saved.bb!.weeks = [1, 2].map((week) => ({
      week,
      phase: 'accumulation' as const,
      deload: false,
      sessions: [{ id: `w${week}-s1`, name: 'День 1', focus: '', blocks: [makeBlock(`w${week}-b1`, 'Жим лёжа', 2)] }],
    }));
    const live = clone(saved);
    live.bb!.weeks[0].sessions[0].blocks[0].sets[0].weight = 65;

    const changes = diffPrograms(saved, live);
    const bench = changes.find((c) => c.kind === 'exercise' && c.label === 'Жим лёжа');
    expect(bench && 'weeks' in bench ? bench.weeks : undefined).toEqual([1]);
  });

  it('правки заметок/техники/флагов/темпа видны как field-строки, а не «Изменений нет»', () => {
    const saved = makeBB('rev-extras', [makeBlock('b1', 'Жим лёжа', 3)]);
    saved.bb!.weeks[0].note = 'неделя старая';
    saved.bb!.weeks[0].sessions[0].note = 'старая заметка';
    saved.bb!.weeks[0].sessions[0].character = 'тяж';
    saved.bb!.weeks[0].sessions[0].blocks[0].technique = 'пауза 1с';
    saved.bb!.weeks[0].sessions[0].blocks[0].sets[0].tempo = '3-1-1';
    saveUserProgram(saved, 'seed');

    const live = clone(saved);
    live.bb!.weeks[0].note = 'неделя новая';
    live.bb!.weeks[0].sessions[0].note = 'новая заметка';
    live.bb!.weeks[0].sessions[0].character = 'памп';
    live.bb!.weeks[0].sessions[0].blocks[0].technique = 'пауза 2с';
    live.bb!.weeks[0].sessions[0].blocks[0].sets[0].tempo = '4-1-1';

    const changes = diffPrograms(saved, live);
    const byKey = new Map(changes.map((c) => [c.key, c]));
    expect(byKey.get('content:week:1:note')).toMatchObject({
      kind: 'field',
      from: 'неделя старая',
      to: 'неделя новая',
    });
    expect(byKey.get('content:session:1:0:note')).toMatchObject({
      from: 'старая заметка',
      to: 'новая заметка',
    });
    expect(byKey.get('content:session:1:0:character')).toMatchObject({ from: 'тяж', to: 'памп' });
    expect(byKey.get('content:block:1:0:0:technique')).toMatchObject({ from: 'пауза 1с', to: 'пауза 2с' });
    expect(byKey.get('content:block:1:0:0:setTempo')).toMatchObject({ from: '3-1-1', to: '4-1-1' });

    const { container } = render(<ProgramRevisionsDiff program={live} />);
    expect(container.querySelector('[data-testid="revision-diff-none"]')).toBeNull();
    expect(container.textContent).toContain('заметка сессии');
    expect(container.textContent).toContain('техника');
    // Число подходов/вес не менялись — строки exercise нет.
    expect(
      container.querySelector('[data-testid="revision-diff-row"][data-change-key="exercise:Жим лёжа"]'),
    ).toBeNull();
  });

  it('удаление заметки и смена дня недели — field-строки; добавление целой недели не дублирует её поля', () => {
    const saved = makeBB('rev-extra-remove', [makeBlock('b1', 'Жим лёжа', 2)]);
    saved.bb!.weeks[0].sessions[0].dayOfWeek = 0;
    saved.bb!.weeks[0].note = 'удалить';
    saveUserProgram(saved, 'seed');

    const live = clone(saved);
    delete live.bb!.weeks[0].note;
    live.bb!.weeks[0].sessions[0].dayOfWeek = 2;
    const changes = diffPrograms(saved, live);
    const byKey = new Map(changes.map((c) => [c.key, c]));
    expect(byKey.get('content:week:1:note')).toMatchObject({ from: 'удалить', to: '—' });
    expect(byKey.get('content:session:1:0:dow')).toMatchObject({ from: 'Пн', to: 'Ср' });

    // Добавление новой недели не порождает content:week:2:* / content:block:2:* строк.
    const twoWeeks = clone(saved);
    twoWeeks.meta.weeks = 2;
    twoWeeks.bb!.weeks.push({
      week: 2,
      phase: 'accumulation',
      deload: false,
      sessions: [{ id: 'w2-s1', name: 'День 1', focus: '', blocks: [makeBlock('w2-b1', 'Жим лёжа', 2)] }],
    });
    const changes2 = diffPrograms(saved, twoWeeks);
    expect(changes2.some((c) => c.key.startsWith('content:week:2:'))).toBe(false);
    expect(changes2.some((c) => c.key.startsWith('content:block:2:'))).toBe(false);
    expect(changes2.some((c) => c.kind === 'weeks')).toBe(true);
  });

  it('изменение %1RM при том же числе подходов → деталь pct (BB)', () => {
    const saved = makeBB('rev-pct-bb', [makeBlock('b1', 'Жим лёжа', 2)]);
    saved.bb!.weeks[0].sessions[0].blocks[0].sets[0].pctOf1RM = 0.75;
    const live = clone(saved);
    live.bb!.weeks[0].sessions[0].blocks[0].sets[0].pctOf1RM = 0.8;

    const changes = diffPrograms(saved, live);
    const bench = changes.find((c) => c.kind === 'exercise' && c.label === 'Жим лёжа');
    const details = bench && 'details' in bench ? (bench.details ?? []) : [];
    expect(details.find((d) => d.field === 'pct')?.text).toBe('%1RM: 75 → 80%');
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

  it('PL custom: изменение подходов во 2-й неделе → weeks [2]', () => {
    const a = createBlank('pl');
    a.meta.id = 'pl-diff-weeks';
    a.pl!.customWeeks![0].days[0].exercises = [
      { name: 'Присед', lift: 'squat', sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }] },
    ];
    a.pl!.customWeeks = [a.pl!.customWeeks![0], { ...clone(a.pl!.customWeeks![0]), week: 2 }];
    const b = clone(a);
    b.pl!.customWeeks![1].days[0].exercises[0].sets[0].sets = 5;

    const changes = diffPrograms(a, b);
    const squat = changes.find((c) => c.kind === 'exercise' && c.label === 'Присед');
    expect(squat && 'weeks' in squat ? squat.weeks : undefined).toEqual([2]);
  });

  it('PL custom: заметка упражнения и название дня видны в diff (content:pl-*)', () => {
    const a = createBlank('pl');
    a.meta.id = 'pl-extras';
    a.pl!.customWeeks![0].days[0].exercises = [
      {
        name: 'Присед',
        lift: 'squat',
        note: 'старая',
        sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }],
      },
    ];
    const b = clone(a);
    b.pl!.customWeeks![0].days[0].exercises[0].note = 'новая';
    b.pl!.customWeeks![0].days[0].name = 'День Б';

    const changes = diffPrograms(a, b);
    const note = changes.find((c) => c.key === 'content:pl-ex:1:0:0:note');
    expect(note).toMatchObject({ kind: 'field', from: 'старая', to: 'новая' });
    const day = changes.find((c) => c.key === 'content:pl-day:1:0:name');
    expect(day).toMatchObject({ kind: 'field', to: 'День Б' });
  });

  it('PL custom: смена %1RM при том же числе подходов видна в diff и неделях', () => {
    const a = createBlank('pl');
    a.meta.id = 'pl-pct-diff';
    a.pl!.customWeeks![0].days[0].exercises = [
      { name: 'Присед', lift: 'squat', sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }] },
    ];
    const b = clone(a);
    b.pl!.customWeeks![0].days[0].exercises[0].sets[0].pct = 0.8;

    const changes = diffPrograms(a, b);
    const squat = changes.find((c) => c.kind === 'exercise' && c.label === 'Присед');
    expect(squat).toBeTruthy();
    const details = squat && 'details' in squat ? (squat.details ?? []) : [];
    expect(details.find((d) => d.field === 'pct')?.text).toBe('%1RM: 75 → 80%');
    expect(squat && 'weeks' in squat ? squat.weeks : undefined).toEqual([1]);
  });

  it('PL с протухшим sourceCycleId и customWeeks-фолбэком считается custom (diff видит упражнения)', () => {
    const a = createBlank('pl');
    a.meta.id = 'pl-stale-diff';
    a.pl!.sourceCycleId = 'no-such-cycle';
    a.pl!.customWeeks = [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        days: [
          {
            name: 'День A',
            dayOfWeek: 0,
            exercises: [{ name: 'Присед', lift: 'squat', sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }] }],
          },
        ],
      },
    ];
    const b = clone(a);
    b.pl!.customWeeks![0].days[0].exercises[0].sets[0].pct = 0.8;
    const changes = diffPrograms(a, b);
    const squat = changes.find((c) => c.kind === 'exercise' && c.label === 'Присед');
    expect(squat).toBeTruthy();
    const details = squat && 'details' in squat ? (squat.details ?? []) : [];
    expect(details.find((d) => d.field === 'pct')?.text).toBe('%1RM: 75 → 80%');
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
