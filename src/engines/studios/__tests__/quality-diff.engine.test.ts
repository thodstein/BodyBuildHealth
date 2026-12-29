import { describe, expect, it } from 'vitest';
import {
  applyQualityFix,
  applyQualityFixWithUndo,
  buildQualityFixDiff,
  buildQualityFixQueue,
  cloneFixPlan,
  type FixPlan,
  type QualityFix,
  type QualityIssueLike,
} from '../quality-diff.engine';

function makePlan(): FixPlan {
  return {
    days: [
      {
        name: 'День 1 · Жим',
        exercises: [
          { name: 'Жим лёжа', sets: 4, muscle: 'chest', pattern: 'horizontal_push' },
          { name: 'Трицепс в блоке', sets: 3, muscle: 'triceps' },
        ],
      },
      {
        name: 'День 2 · Спина',
        exercises: [
          { name: 'Тяга штанги', sets: 4, muscle: 'back', pattern: 'horizontal_pull' },
          { name: 'Подтягивания', sets: 3, muscle: 'back' },
        ],
      },
      {
        name: 'День 3 · Ноги',
        exercises: [
          { name: 'Присед', sets: 4, muscle: 'quads' },
          { name: 'Разгибания', sets: 3, muscle: 'quads' },
        ],
      },
    ],
  };
}

describe('cloneFixPlan', () => {
  it('глубокая копия: равна оригиналу, но не разделяет ссылки', () => {
    const plan = makePlan();
    const clone = cloneFixPlan(plan);
    expect(clone).toEqual(plan);
    expect(clone).not.toBe(plan);
    expect(clone.days).not.toBe(plan.days);
    expect(clone.days[0]).not.toBe(plan.days[0]);
    expect(clone.days[0].exercises).not.toBe(plan.days[0].exercises);
    expect(clone.days[0].exercises[0]).not.toBe(plan.days[0].exercises[0]);

    clone.days[0].exercises[0].sets = 99;
    clone.days[0].name = 'Изменено';
    expect(plan.days[0].exercises[0].sets).toBe(4);
    expect(plan.days[0].name).toBe('День 1 · Жим');
  });
});

describe('buildQualityFixQueue — объём', () => {
  it('мало объёма (kind) → add_sets +1 на первое упражнение мышцы', () => {
    const plan = makePlan();
    const message = 'chest: 4 сетов/нед < MEV (10)';
    const fixes = buildQualityFixQueue(plan, [{ kind: 'low_volume', muscle: 'chest', message }]);
    expect(fixes).toEqual([
      {
        id: 'add_sets:0:Жим лёжа',
        kind: 'add_sets',
        title: 'Добавить подход',
        reason: message,
        dayIndex: 0,
        exerciseName: 'Жим лёжа',
        muscle: 'chest',
        setsDelta: 1,
      },
    ]);
    const next = applyQualityFix(plan, fixes[0]);
    expect(next.days[0].exercises[0].sets).toBe(5);
  });

  it('мало объёма по id/message (vol_low, < MEV, «ниже нормы») → add_sets', () => {
    const plan = makePlan();
    const fixes = buildQualityFixQueue(plan, [
      { id: 'vol_low_quads', muscle: 'quads', message: 'quads: 4 сетов/нед < MEV (10)' },
      { muscle: 'triceps', message: 'Трицепс: объём ниже нормы' },
      { muscle: 'quads', severity: 'low', message: 'x' },
    ]);
    expect(fixes).toHaveLength(2); // третий — дубль того же упражнения/дня/вида
    expect(fixes[0]).toMatchObject({ kind: 'add_sets', dayIndex: 2, exerciseName: 'Присед', setsDelta: 1 });
    expect(fixes[1]).toMatchObject({ kind: 'add_sets', dayIndex: 0, exerciseName: 'Трицепс в блоке', setsDelta: 1 });
  });

  it('много объёма (kind/id/message/severity) → remove_sets −1', () => {
    const plan = makePlan();
    const fixes = buildQualityFixQueue(plan, [
      { kind: 'high_volume', muscle: 'back', message: 'back: 22 сета > MAV (16)' },
      {
        id: 'vol_over_chest',
        muscle: 'chest',
        severity: 'warning',
        message: 'chest: 26 сетов/нед > MRV (24) — риск перетренированности',
      },
      { muscle: 'quads', message: 'Слишком много подходов: 30 сетов' },
      { muscle: 'triceps', severity: 'over', message: 'x' },
    ]);
    expect(fixes).toHaveLength(4);
    expect(fixes[0]).toMatchObject({
      kind: 'remove_sets',
      title: 'Убрать подход',
      dayIndex: 1,
      exerciseName: 'Тяга штанги',
      setsDelta: -1,
    });
    expect(fixes[1]).toMatchObject({ kind: 'remove_sets', dayIndex: 0, exerciseName: 'Жим лёжа', setsDelta: -1 });
    expect(fixes[2]).toMatchObject({ kind: 'remove_sets', dayIndex: 2, exerciseName: 'Присед', setsDelta: -1 });
    expect(fixes[3]).toMatchObject({ kind: 'remove_sets', dayIndex: 0, exerciseName: 'Трицепс в блоке' });

    const next = applyQualityFix(plan, fixes[0]);
    expect(next.days[1].exercises[0].sets).toBe(3);
  });

  it('день и упражнение из замечания имеют приоритет над первой мышцей плана', () => {
    const plan = makePlan();
    const fixes = buildQualityFixQueue(plan, [
      { kind: 'low_volume', muscle: 'back', dayIndex: 1, exerciseName: 'Подтягивания', message: 'мало' },
    ]);
    expect(fixes).toHaveLength(1);
    expect(fixes[0]).toMatchObject({ kind: 'add_sets', dayIndex: 1, exerciseName: 'Подтягивания' });
    expect(applyQualityFix(plan, fixes[0]).days[1].exercises[1].sets).toBe(4);
  });
});

describe('buildQualityFixQueue — прочее', () => {
  it('неизвестные/нерелевантные замечания и отсутствие цели игнорируются', () => {
    const plan = makePlan();
    const issues: QualityIssueLike[] = [
      { message: 'Низкое разнообразие упражнений (2/5) — рассмотрите вариации' },
      { kind: 'frequency', message: 'частота 1×/нед' },
      { message: 'Нет разгрузочной фазы при мезо 8 нед' },
      { kind: 'low_volume', muscle: 'calves', message: 'икры недогружены' },
      { kind: 'low_volume', dayIndex: 0, muscle: 'back', message: 'спина в дне жима' },
      {},
    ];
    expect(buildQualityFixQueue(plan, issues)).toEqual([]);
    expect(buildQualityFixQueue(plan, [])).toEqual([]);
  });

  it('дедупликация одинаковых исправлений и лимит 6 исправлений', () => {
    const plan = makePlan();
    const dup = buildQualityFixQueue(plan, [
      { kind: 'low_volume', muscle: 'chest', message: 'мало раз' },
      { kind: 'low_volume', muscle: 'chest', message: 'мало два' },
      { id: 'vol_low_chest', muscle: 'chest', message: 'мало три' },
    ]);
    expect(dup).toHaveLength(1);
    expect(dup[0].reason).toBe('мало раз');

    const bigPlan: FixPlan = {
      days: [
        {
          name: 'Большой день',
          exercises: Array.from({ length: 8 }, (_, i) => ({ name: `Упражнение ${i + 1}`, sets: 3, muscle: 'chest' })),
        },
      ],
    };
    const issues: QualityIssueLike[] = Array.from({ length: 8 }, (_, i) => ({
      kind: 'low_volume',
      muscle: 'chest',
      exerciseName: `Упражнение ${i + 1}`,
      message: `мало ${i + 1}`,
    }));
    const queue = buildQualityFixQueue(bigPlan, issues);
    expect(queue).toHaveLength(6);
    expect(queue.map((f) => f.exerciseName)).toEqual([
      'Упражнение 1',
      'Упражнение 2',
      'Упражнение 3',
      'Упражнение 4',
      'Упражнение 5',
      'Упражнение 6',
    ]);
  });

  it('add_sets не предлагается при 6 подходах, remove_sets — при 1', () => {
    const plan: FixPlan = {
      days: [
        {
          exercises: [
            { name: 'Максимум', sets: 6, muscle: 'chest' },
            { name: 'Минимум', sets: 1, muscle: 'back' },
            { name: 'Пять', sets: 5, muscle: 'quads' },
          ],
        },
      ],
    };
    const fixes = buildQualityFixQueue(plan, [
      { kind: 'low_volume', muscle: 'chest', message: 'мало' },
      { kind: 'high_volume', muscle: 'back', message: 'много' },
      { kind: 'low_volume', muscle: 'quads', message: 'мало' },
    ]);
    expect(fixes).toHaveLength(1);
    expect(fixes[0]).toMatchObject({ kind: 'add_sets', exerciseName: 'Пять' });
    expect(applyQualityFix(plan, fixes[0]).days[0].exercises[2].sets).toBe(6);
  });

  it('swap: только при kind=swap и явном to; from/exerciseName находят цель', () => {
    const plan = makePlan();
    const fixes = buildQualityFixQueue(plan, [
      { kind: 'swap', muscle: 'chest', exerciseName: 'Жим лёжа', to: 'Жим гантелей лёжа', message: 'Заменить жим' },
      { kind: 'swap', exerciseName: 'Тяга штанги' }, // нет to
      { kind: 'swap', exerciseName: 'Несуществующее', to: 'Другое' },
      { kind: 'swap', exerciseName: 'Присед', to: 'присед' }, // то же имя
      { kind: 'swap', from: 'Тяга штанги', to: 'Тяга гантели одной рукой', dayIndex: 1 },
      { kind: 'swap', muscle: 'chest', exerciseName: 'Жим лёжа', to: 'Жим гантелей лёжа' }, // дубль
    ]);
    expect(fixes).toEqual([
      {
        id: 'swap:0:Жим лёжа',
        kind: 'swap',
        title: 'Заменить упражнение',
        reason: 'Заменить жим',
        dayIndex: 0,
        exerciseName: 'Жим лёжа',
        muscle: 'chest',
        from: 'Жим лёжа',
        to: 'Жим гантелей лёжа',
      },
      {
        id: 'swap:1:Тяга штанги',
        kind: 'swap',
        title: 'Заменить упражнение',
        reason: 'Заменить «Тяга штанги» на «Тяга гантели одной рукой»',
        dayIndex: 1,
        exerciseName: 'Тяга штанги',
        from: 'Тяга штанги',
        to: 'Тяга гантели одной рукой',
      },
    ]);

    const next = applyQualityFix(plan, fixes[0]);
    expect(next.days[0].exercises[0]).toEqual({
      name: 'Жим гантелей лёжа',
      sets: 4,
      muscle: 'chest',
      pattern: 'horizontal_push',
    });
    expect(next.days[0].exercises[1].name).toBe('Трицепс в блоке');
  });

  it('детерминирован и не мутирует план/замечания', () => {
    const plan = makePlan();
    const issues: QualityIssueLike[] = [
      { kind: 'low_volume', muscle: 'chest', message: 'мало' },
      { kind: 'high_volume', muscle: 'back', message: 'много' },
    ];
    const planSnapshot = JSON.stringify(plan);
    const issuesSnapshot = JSON.stringify(issues);
    const first = buildQualityFixQueue(plan, issues);
    const second = buildQualityFixQueue(plan, issues);
    expect(second).toEqual(first);
    expect(JSON.stringify(plan)).toBe(planSnapshot);
    expect(JSON.stringify(issues)).toBe(issuesSnapshot);
  });
});

describe('buildQualityFixDiff', () => {
  it('add_sets: строка diff sets 4 → 5, summary с упражнением', () => {
    const plan = makePlan();
    const fix = buildQualityFixQueue(plan, [{ kind: 'low_volume', muscle: 'chest', message: 'мало' }])[0];
    const diff = buildQualityFixDiff(plan, fix);
    expect(diff).toEqual({
      fixId: 'add_sets:0:Жим лёжа',
      title: 'Добавить подход',
      lines: [{ field: 'sets', before: '4', after: '5' }],
      summary: 'Жим лёжа: подходы 4 → 5',
      changed: true,
    });
  });

  it('remove_sets и swap дают корректные строки diff', () => {
    const plan = makePlan();
    const removeFix = buildQualityFixQueue(plan, [{ kind: 'high_volume', muscle: 'back', message: 'много' }])[0];
    const removeDiff = buildQualityFixDiff(plan, removeFix);
    expect(removeDiff.changed).toBe(true);
    expect(removeDiff.lines).toEqual([{ field: 'sets', before: '4', after: '3' }]);
    expect(removeDiff.summary).toContain('Тяга штанги');

    const swapFix = buildQualityFixQueue(plan, [
      { kind: 'swap', exerciseName: 'Жим лёжа', to: 'Жим гантелей лёжа', message: 'замена' },
    ])[0];
    const swapDiff = buildQualityFixDiff(plan, swapFix);
    expect(swapDiff.changed).toBe(true);
    expect(swapDiff.lines).toEqual([{ field: 'name', before: 'Жим лёжа', after: 'Жим гантелей лёжа' }]);
    expect(swapDiff.summary).toContain('замена');
  });

  it('отсутствующая цель → changed:false, пустые lines, title/fixId сохранены', () => {
    const plan = makePlan();
    const missing: QualityFix = {
      id: 'add_sets:0:Нет такого',
      kind: 'add_sets',
      title: 'Добавить подход',
      reason: 'цель удалена',
      dayIndex: 0,
      exerciseName: 'Нет такого',
      setsDelta: 1,
    };
    const diff = buildQualityFixDiff(plan, missing);
    expect(diff).toEqual({
      fixId: 'add_sets:0:Нет такого',
      title: 'Добавить подход',
      lines: [],
      summary: 'Изменений нет: Добавить подход',
      changed: false,
    });

    const badDay: QualityFix = { ...missing, id: 'x', dayIndex: 99, exerciseName: 'Жим лёжа' };
    expect(buildQualityFixDiff(plan, badDay).changed).toBe(false);
    expect(buildQualityFixDiff(plan, badDay).lines).toEqual([]);
  });

  it('remove_sets на 1 подходе и add_sets на 6 — без изменений (клампы), changed:false', () => {
    const plan: FixPlan = {
      days: [
        {
          exercises: [
            { name: 'Один', sets: 1, muscle: 'back' },
            { name: 'Шесть', sets: 6, muscle: 'chest' },
          ],
        },
      ],
    };
    const cut: QualityFix = {
      id: 'cut',
      kind: 'remove_sets',
      title: 'Убрать подход',
      reason: '',
      dayIndex: 0,
      exerciseName: 'Один',
      setsDelta: -1,
    };
    const cutNext = applyQualityFix(plan, cut);
    expect(cutNext.days[0].exercises[0].sets).toBe(1);
    expect(buildQualityFixDiff(plan, cut)).toMatchObject({ changed: false, lines: [] });

    const add: QualityFix = {
      id: 'add',
      kind: 'add_sets',
      title: 'Добавить подход',
      reason: '',
      dayIndex: 0,
      exerciseName: 'Шесть',
      setsDelta: 1,
    };
    expect(applyQualityFix(plan, add).days[0].exercises[1].sets).toBe(6);
    expect(buildQualityFixDiff(plan, add)).toMatchObject({ changed: false, lines: [] });

    const strongCut: QualityFix = { ...cut, exerciseName: 'Шесть', setsDelta: -10 };
    expect(applyQualityFix(plan, strongCut).days[0].exercises[1].sets).toBe(1);
    expect(buildQualityFixDiff(plan, strongCut)).toMatchObject({
      changed: true,
      lines: [{ field: 'sets', before: '6', after: '1' }],
    });
  });

  it('move_day: перенос дня меняет порядок, невалидный to — без изменений', () => {
    const plan = makePlan();
    const move: QualityFix = {
      id: 'mv',
      kind: 'move_day',
      title: 'Перенести день',
      reason: '',
      dayIndex: 0,
      to: '2',
    };
    const next = applyQualityFix(plan, move);
    expect(next.days.map((d) => d.name)).toEqual(['День 2 · Спина', 'День 3 · Ноги', 'День 1 · Жим']);
    expect(plan.days.map((d) => d.name)).toEqual(['День 1 · Жим', 'День 2 · Спина', 'День 3 · Ноги']);

    const diff = buildQualityFixDiff(plan, move);
    expect(diff.changed).toBe(true);
    expect(diff.lines).toHaveLength(1);
    expect(diff.lines[0].field).toBe('day_order');
    expect(diff.lines[0].before).toContain('День 1 · Жим');
    expect(diff.lines[0].after.indexOf('День 1 · Жим')).toBeGreaterThan(diff.lines[0].after.indexOf('День 2 · Спина'));

    expect(buildQualityFixDiff(plan, { ...move, to: '9' }).changed).toBe(false);
    expect(buildQualityFixDiff(plan, { ...move, to: '0' }).changed).toBe(false);
    expect(buildQualityFixDiff(plan, { ...move, dayIndex: 5, to: '1' }).changed).toBe(false);
    expect(applyQualityFix(plan, { ...move, to: 'abc' })).toEqual(plan);
  });
});

describe('applyQualityFix / applyQualityFixWithUndo — иммутабельность и откат', () => {
  it('применение возвращает новый план, оригинал не меняется; missing target — копия без изменений', () => {
    const plan = makePlan();
    const snapshot = JSON.stringify(plan);
    const fix = buildQualityFixQueue(plan, [{ kind: 'low_volume', muscle: 'chest', message: 'мало' }])[0];
    const next = applyQualityFix(plan, fix);
    expect(next).not.toBe(plan);
    expect(next.days).not.toBe(plan.days);
    expect(next.days[0].exercises[0]).not.toBe(plan.days[0].exercises[0]);
    expect(next.days[0].exercises[0].sets).toBe(5);
    expect(JSON.stringify(plan)).toBe(snapshot);

    const missing: QualityFix = {
      id: 'm',
      kind: 'remove_sets',
      title: 'Убрать',
      reason: '',
      dayIndex: 1,
      exerciseName: 'Нет такого',
      setsDelta: -1,
    };
    const noop = applyQualityFix(plan, missing);
    expect(noop).toEqual(plan);
    expect(noop).not.toBe(plan);
    expect(JSON.stringify(plan)).toBe(snapshot);
  });

  it('applyQualityFixWithUndo: next изменён, undo возвращает глубокую копию оригинала', () => {
    const plan = makePlan();
    const snapshot = JSON.stringify(plan);
    const fix: QualityFix = {
      id: 'add_sets:1:Тяга штанги',
      kind: 'add_sets',
      title: 'Добавить подход',
      reason: 'мало спины',
      dayIndex: 1,
      exerciseName: 'Тяга штанги',
      muscle: 'back',
      setsDelta: 1,
    };
    const { next, undo, diff } = applyQualityFixWithUndo(plan, fix);
    expect(diff.changed).toBe(true);
    expect(diff.lines).toEqual([{ field: 'sets', before: '4', after: '5' }]);
    expect(next.days[1].exercises[0].sets).toBe(5);
    expect(plan.days[1].exercises[0].sets).toBe(4);
    expect(JSON.stringify(plan)).toBe(snapshot);

    next.days[1].exercises[0].sets = 42;
    next.days[0].name = 'Испорчено';
    expect(plan.days[1].exercises[0].sets).toBe(4);
    expect(plan.days[0].name).toBe('День 1 · Жим');

    const undone = undo();
    expect(undone).toEqual(plan);
    expect(undone).not.toBe(plan);
    expect(undone.days).not.toBe(plan.days);
    const undoneAgain = undo();
    expect(undoneAgain).toEqual(plan);
    expect(undoneAgain).not.toBe(undone);
  });

  it('пустой план безопасен: очередь пуста, apply/diff — без изменений', () => {
    const empty: FixPlan = { days: [] };
    expect(buildQualityFixQueue(empty, [{ kind: 'low_volume', muscle: 'chest', message: 'мало' }])).toEqual([]);
    const fix: QualityFix = {
      id: 'f',
      kind: 'add_sets',
      title: 'Добавить подход',
      reason: '',
      dayIndex: 0,
      exerciseName: 'Жим',
      setsDelta: 1,
    };
    const next = applyQualityFix(empty, fix);
    expect(next).toEqual(empty);
    expect(next).not.toBe(empty);
    const diff = buildQualityFixDiff(empty, fix);
    expect(diff.changed).toBe(false);
    expect(diff.lines).toEqual([]);
    const { undo } = applyQualityFixWithUndo(empty, fix);
    expect(undo()).toEqual(empty);
  });

  it('цепочка исправлений применяется последовательно и откатывается к исходному плану', () => {
    const plan = makePlan();
    const queue = buildQualityFixQueue(plan, [
      { kind: 'low_volume', muscle: 'chest', message: 'мало' },
      { kind: 'high_volume', muscle: 'back', message: 'много' },
      { kind: 'low_volume', muscle: 'quads', message: 'мало' },
    ]);
    expect(queue).toHaveLength(3);

    let current = plan;
    const steps: { undo: () => FixPlan }[] = [];
    for (const fix of queue) {
      const applied = applyQualityFixWithUndo(current, fix);
      expect(applied.diff.changed).toBe(true);
      current = applied.next;
      steps.push({ undo: applied.undo });
    }
    expect(current.days[0].exercises[0].sets).toBe(5);
    expect(current.days[1].exercises[0].sets).toBe(3);
    expect(current.days[2].exercises[0].sets).toBe(5);
    expect(plan.days[0].exercises[0].sets).toBe(4);

    for (let i = steps.length - 1; i >= 0; i--) current = steps[i].undo();
    expect(current).toEqual(plan);
  });
});
