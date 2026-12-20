import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { WorkoutLog } from '../../core/types';
import {
  ROUTINE_DEFAULT_NAME,
  ROUTINE_TEMPLATES_KEY,
  ROUTINE_TEMPLATES_LIMIT,
  createEmptyRoutineTemplate,
  deleteRoutineTemplate,
  loadRoutineTemplates,
  normalizeRoutineName,
  normalizeWeekdays,
  routineForWeekday,
  routineTemplateFromWorkout,
  routineTemplateToDiaryPayload,
  saveRoutineTemplates,
  updateRoutineTemplateExercises,
  updateRoutineTemplateMeta,
  upsertRoutineTemplate,
  type RoutineTemplate,
} from '../routine-templates.engine';

function makeWorkout(): WorkoutLog {
  return {
    id: 'w1',
    date: '2026-12-15',
    duration: 60,
    split: 'Верх',
    overallRPE: 8,
    recoveryBefore: 8,
    exercises: [
      {
        id: 'e1',
        date: '2026-12-15',
        exerciseId: 'bench_bar',
        exerciseName: 'Жим штанги лёжа',
        sets: [
          { weight: 82.46, reps: 5, rir: 2 },
          { weight: 80, reps: 8, rir: 0, rirMissing: true },
          { weight: 80, reps: 8, rir: 0, rpe: 10 },
          { weight: 80, reps: 8, rir: 0 },
          { weight: 60, reps: 10, rir: 0, rpe: 8 },
        ],
        totalVolume: 1000,
        estimated1RM: 100,
        isCompound: true,
        note: 'локти ближе',
        supersetGroup: 1,
      },
      {
        id: 'e2',
        date: '2026-12-15',
        exerciseId: 'row_bar',
        exerciseName: 'Тяга штанги в наклоне',
        sets: [{ weight: 70, reps: 10, rir: 3 }],
        totalVolume: 700,
        estimated1RM: 93,
        isCompound: true,
      },
    ],
  } as WorkoutLog;
}

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('routine-templates.engine — создание из тренировки', () => {
  it('сохраняет упражнения, подходы и честный RIR (null при rirMissing/неизвестном)', () => {
    const tpl = routineTemplateFromWorkout(makeWorkout(), {
      id: 'rt_test',
      now: '2026-12-20T10:00:00.000Z',
    });
    expect(tpl.id).toBe('rt_test');
    expect(tpl.name).toBe('Верх');
    expect(tpl.createdAt).toBe('2026-12-20T10:00:00.000Z');
    expect(tpl.updatedAt).toBe('2026-12-20T10:00:00.000Z');
    expect(tpl.sourceWorkoutId).toBe('w1');
    expect(tpl.weekdays).toEqual([]);
    expect(tpl.exercises).toHaveLength(2);

    const ex1 = tpl.exercises[0];
    expect(ex1.name).toBe('Жим штанги лёжа');
    expect(ex1.exerciseId).toBe('bench_bar');
    expect(ex1.note).toBe('локти ближе');
    expect(ex1.supersetGroup).toBe(1);
    expect(ex1.sets).toHaveLength(5);
    expect(ex1.sets[0]).toEqual({ weight: 82.5, reps: 5, rir: 2 });
    expect(ex1.sets[1]).toEqual({ weight: 80, reps: 8, rir: null });
    expect(ex1.sets[2]).toEqual({ weight: 80, reps: 8, rir: 0 });
    expect(ex1.sets[3]).toEqual({ weight: 80, reps: 8, rir: null });
    expect(ex1.sets[4]).toEqual({ weight: 60, reps: 10, rir: 2 });

    expect(tpl.exercises[1].sets).toEqual([{ weight: 70, reps: 10, rir: 3 }]);
  });

  it('opts.name переопределяет имя, пустое имя → «Моя рутина», пробелы схлопываются', () => {
    expect(routineTemplateFromWorkout(makeWorkout(), { name: '  Верх   A  ' }).name).toBe('Верх A');
    const emptySplit = { ...makeWorkout(), split: '' } as WorkoutLog;
    expect(routineTemplateFromWorkout(emptySplit).name).toBe(ROUTINE_DEFAULT_NAME);
    expect(routineTemplateFromWorkout(emptySplit, { name: '   ' }).name).toBe(ROUTINE_DEFAULT_NAME);
  });

  it('битые/legacy тренировки не роняют и не превращаются в выдуманные подходы', () => {
    const broken = {
      id: 'legacy',
      date: '2020-01-01',
      split: '',
      exercises: [
        null,
        { exerciseName: '   ', sets: [{ weight: 50, reps: 8 }] },
        {
          exerciseName: 'Жим',
          sets: [
            null,
            { weight: 'abc', reps: 8 },
            { weight: 50, reps: 0 },
            { weight: 50, reps: -3 },
            { weight: 50, reps: Number.NaN },
            { weight: 50, reps: 8, rir: 99 },
          ],
        },
        { exerciseName: 'Тяга', sets: 'broken' },
      ],
    } as unknown as WorkoutLog;

    const tpl = routineTemplateFromWorkout(broken, { id: 'rt_broken', now: '2026-12-20T10:00:00.000Z' });
    expect(tpl.name).toBe(ROUTINE_DEFAULT_NAME);
    expect(tpl.exercises.map((e) => e.name)).toEqual(['Жим', 'Тяга']);
    expect(tpl.exercises[0].sets).toEqual([{ weight: 50, reps: 8, rir: null }]);
    expect(tpl.exercises[1].sets).toEqual([]);

    const noEx = routineTemplateFromWorkout(undefined as unknown as WorkoutLog, { id: 'rt_none' });
    expect(noEx.exercises).toEqual([]);
    expect(noEx.name).toBe(ROUTINE_DEFAULT_NAME);
    expect(noEx.sourceWorkoutId).toBeUndefined();
  });

  it('нормализует имя рутины: trim, схлопывание пробелов, лимит 60, пусто → «Моя рутина»', () => {
    expect(normalizeRoutineName('  Верх   тела  ')).toBe('Верх тела');
    expect(normalizeRoutineName('')).toBe(ROUTINE_DEFAULT_NAME);
    expect(normalizeRoutineName('   ')).toBe(ROUTINE_DEFAULT_NAME);
    expect(normalizeRoutineName(undefined)).toBe(ROUTINE_DEFAULT_NAME);
    expect(Array.from(normalizeRoutineName('а'.repeat(80)))).toHaveLength(60);
  });
});

describe('routine-templates.engine — localStorage', () => {
  it('load: пусто/битый JSON/не массив → [], записи нормализуются, лимит 50', () => {
    expect(loadRoutineTemplates()).toEqual([]);

    localStorage.setItem(ROUTINE_TEMPLATES_KEY, '{oops');
    expect(loadRoutineTemplates()).toEqual([]);

    localStorage.setItem(ROUTINE_TEMPLATES_KEY, JSON.stringify({ not: 'array' }));
    expect(loadRoutineTemplates()).toEqual([]);

    localStorage.setItem(
      ROUTINE_TEMPLATES_KEY,
      JSON.stringify([
        null,
        { id: '', name: 'x' },
        {
          id: 'a',
          name: '  Верх  ',
          weekdays: [7, -1, 0, 0, 6, 1.5, '2'],
          exercises: [
            {
              name: 'Жим',
              sets: [{ weight: '80,5', reps: '5', rir: 2 }, { reps: 0 }, { weight: 100, reps: 1, rir: 0 }],
            },
          ],
          createdAt: '2026-01-01T00:00:00.000Z',
        },
        { id: 'a', name: 'дубль id' },
      ]),
    );
    const loaded = loadRoutineTemplates();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toMatchObject({ id: 'a', name: 'Верх', weekdays: [0, 6] });
    expect(loaded[0].updatedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(loaded[0].exercises[0].sets).toEqual([
      { weight: 80.5, reps: 5, rir: 2 },
      { weight: 100, reps: 1, rir: 0 },
    ]);

    const many: RoutineTemplate[] = Array.from({ length: ROUTINE_TEMPLATES_LIMIT + 5 }, (_, i) =>
      createEmptyRoutineTemplate({ id: `t${i}`, name: `Рутина ${i}`, now: '2026-12-20T10:00:00.000Z' }),
    );
    localStorage.setItem(ROUTINE_TEMPLATES_KEY, JSON.stringify(many));
    const capped = loadRoutineTemplates();
    expect(capped).toHaveLength(ROUTINE_TEMPLATES_LIMIT);
    expect(capped[0].id).toBe('t0');
    expect(capped[ROUTINE_TEMPLATES_LIMIT - 1].id).toBe(`t${ROUTINE_TEMPLATES_LIMIT - 1}`);
  });

  it('load/save не падают без localStorage (SSR/Node)', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(loadRoutineTemplates()).toEqual([]);
    const res = saveRoutineTemplates([createEmptyRoutineTemplate({ id: 'x' })]);
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
  });

  it('save → load roundtrip, upsert (новый в начало, существующий на месте), delete', () => {
    const rt1 = routineTemplateFromWorkout(makeWorkout(), { id: 'rt_1', now: '2026-12-20T10:00:00.000Z' });
    const saved = saveRoutineTemplates([rt1]);
    expect(saved.ok).toBe(true);
    expect(saved.templates).toHaveLength(1);
    expect(loadRoutineTemplates()).toEqual(saved.templates);

    const empty = createEmptyRoutineTemplate({
      id: 'rt_empty',
      name: 'Пустая',
      now: '2026-12-20T11:00:00.000Z',
    });
    let res = upsertRoutineTemplate(empty);
    expect(res.ok).toBe(true);
    expect(res.templates.map((t) => t.id)).toEqual(['rt_empty', 'rt_1']);

    const renamed = updateRoutineTemplateMeta(
      res.templates[1],
      { name: 'Верх тела', weekdays: [0, 2] },
      '2026-12-20T12:00:00.000Z',
    );
    res = upsertRoutineTemplate(renamed);
    expect(res.ok).toBe(true);
    expect(res.templates.map((t) => t.id)).toEqual(['rt_empty', 'rt_1']);
    expect(res.templates[1].name).toBe('Верх тела');
    expect(res.templates[1].weekdays).toEqual([0, 2]);

    res = deleteRoutineTemplate('rt_empty');
    expect(res.ok).toBe(true);
    expect(res.templates.map((t) => t.id)).toEqual(['rt_1']);

    res = deleteRoutineTemplate('nope');
    expect(res.ok).toBe(true);
    expect(res.templates.map((t) => t.id)).toEqual(['rt_1']);

    res = deleteRoutineTemplate('   ');
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
  });

  it('quota-ошибка setItem: ok:false с сообщением, существующие рутины не теряются', () => {
    const keep = createEmptyRoutineTemplate({ id: 'keep', name: 'Оставить', now: '2026-12-20T10:00:00.000Z' });
    expect(saveRoutineTemplates([keep]).ok).toBe(true);

    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      const err = new Error('quota');
      err.name = 'QuotaExceededError';
      throw err;
    });

    const res = upsertRoutineTemplate(
      createEmptyRoutineTemplate({ id: 'new', name: 'Новая', now: '2026-12-20T11:00:00.000Z' }),
    );
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/Не удалось сохранить рутины/);
    expect(res.error).toMatch(/недостаточно места/);
    expect(res.templates.map((t) => t.id)).toEqual(['keep']);
    expect(loadRoutineTemplates().map((t) => t.id)).toEqual(['keep']);

    const del = deleteRoutineTemplate('keep');
    expect(del.ok).toBe(false);
    expect(del.error).toBeTruthy();
    expect(loadRoutineTemplates().map((t) => t.id)).toEqual(['keep']);

    spy.mockRestore();
  });

  it('лимит 50: новый сверх лимита не сохраняется и не вытесняет старые', () => {
    const many: RoutineTemplate[] = Array.from({ length: ROUTINE_TEMPLATES_LIMIT }, (_, i) =>
      createEmptyRoutineTemplate({ id: `t${i}`, name: `Рутина ${i}`, now: '2026-12-20T10:00:00.000Z' }),
    );
    expect(saveRoutineTemplates(many).ok).toBe(true);
    const res = upsertRoutineTemplate(createEmptyRoutineTemplate({ id: 'extra', name: 'Лишняя' }));
    expect(res.ok).toBe(false);
    expect(res.error).toContain(String(ROUTINE_TEMPLATES_LIMIT));
    expect(res.templates).toHaveLength(ROUTINE_TEMPLATES_LIMIT);
    expect(res.templates.some((t) => t.id === 'extra')).toBe(false);
  });
});

describe('routine-templates.engine — расписание и состав', () => {
  it('normalizeWeekdays: только целые 0..6, без дублей, по возрастанию', () => {
    expect(normalizeWeekdays([6, 0, 0, 7, -1, 1.5, '2', Number.NaN, 3])).toEqual([0, 3, 6]);
    expect(normalizeWeekdays('nope')).toEqual([]);
    expect(normalizeWeekdays(undefined)).toEqual([]);
  });

  it('createEmptyRoutineTemplate + updateRoutineTemplateMeta/Exercises', () => {
    const base = createEmptyRoutineTemplate({
      id: 'rt_m',
      name: '   ',
      weekdays: [1],
      now: '2026-12-20T10:00:00.000Z',
    });
    expect(base).toEqual({
      id: 'rt_m',
      name: ROUTINE_DEFAULT_NAME,
      exercises: [],
      createdAt: '2026-12-20T10:00:00.000Z',
      updatedAt: '2026-12-20T10:00:00.000Z',
      weekdays: [1],
    });

    const renamed = updateRoutineTemplateMeta(
      base,
      { name: ' Новое  имя ', weekdays: [4, 0, 4] },
      '2026-12-20T12:00:00.000Z',
    );
    expect(renamed.name).toBe('Новое имя');
    expect(renamed.weekdays).toEqual([0, 4]);
    expect(renamed.updatedAt).toBe('2026-12-20T12:00:00.000Z');
    expect(renamed.createdAt).toBe('2026-12-20T10:00:00.000Z');
    expect(renamed.id).toBe('rt_m');

    const withEx = updateRoutineTemplateExercises(
      base,
      [
        { name: 'Жим', sets: [{ weight: 80, reps: 8, rir: null }, { reps: 0 }] },
        { name: '   ', sets: [] },
      ],
      '2026-12-20T13:00:00.000Z',
    );
    expect(withEx.exercises).toEqual([{ name: 'Жим', sets: [{ weight: 80, reps: 8, rir: null }] }]);
    expect(withEx.updatedAt).toBe('2026-12-20T13:00:00.000Z');
    expect(withEx.createdAt).toBe('2026-12-20T10:00:00.000Z');
  });

  it('routineForWeekday: Пн/Вс, локальная дата, несколько рутин → свежая по updatedAt', () => {
    const mon = createEmptyRoutineTemplate({
      id: 'mon',
      name: 'Верх',
      weekdays: [0],
      now: '2026-12-20T10:00:00.000Z',
    });
    const sun = createEmptyRoutineTemplate({
      id: 'sun',
      name: 'Низ',
      weekdays: [6],
      now: '2026-12-20T11:00:00.000Z',
    });
    const unassigned = createEmptyRoutineTemplate({ id: 'none', name: 'Без дней', now: '2026-12-20T12:00:00.000Z' });

    expect(routineForWeekday([mon, sun, unassigned], '2026-12-21')?.id).toBe('mon'); // понедельник
    expect(routineForWeekday([mon, sun, unassigned], '2026-12-27')?.id).toBe('sun'); // воскресенье
    expect(routineForWeekday([mon, sun, unassigned], '2026-12-20')?.id).toBe('sun'); // 20.12.2026 — Вс
    expect(routineForWeekday([mon, sun, unassigned], '2026-12-22')).toBeNull(); // вторник
    expect(routineForWeekday([mon, sun, unassigned], '2026-02-31')).toBeNull(); // несуществующая дата
    expect(routineForWeekday([], '2026-12-21')).toBeNull();
    // Локальный канон: полночь понедельника по местному времени — это Пн, а не Вс по UTC.
    expect(routineForWeekday([mon, sun], new Date(2026, 11, 21, 0, 30))?.id).toBe('mon');
    // Битые weekdays внутри шаблона нормализуются при выборе.
    expect(routineForWeekday([{ ...mon, weekdays: [7, 0, -1, 0] }], '2026-12-21')?.id).toBe('mon');

    const older = createEmptyRoutineTemplate({
      id: 'b',
      name: 'Старее',
      weekdays: [0],
      now: '2026-12-01T00:00:00.000Z',
    });
    const newer = createEmptyRoutineTemplate({
      id: 'a',
      name: 'Свежее',
      weekdays: [0],
      now: '2026-12-10T00:00:00.000Z',
    });
    expect(routineForWeekday([older, newer], '2026-12-21')?.id).toBe('a');

    const tieZ = createEmptyRoutineTemplate({
      id: 'z',
      name: 'Z',
      weekdays: [0],
      now: '2026-12-10T00:00:00.000Z',
    });
    const tieM = createEmptyRoutineTemplate({
      id: 'm',
      name: 'M',
      weekdays: [0],
      now: '2026-12-10T00:00:00.000Z',
    });
    expect(routineForWeekday([tieZ, tieM], '2026-12-21')?.id).toBe('m');
  });
});

describe('routine-templates.engine — payload для формы дневника', () => {
  it('совместим с he_diary_template: exercises/sets/split/notes, честный RIR', () => {
    const tpl = routineTemplateFromWorkout(makeWorkout(), {
      id: 'rt_p',
      now: '2026-12-20T10:00:00.000Z',
    });
    const payload = routineTemplateToDiaryPayload(tpl);
    expect(payload.templateId).toBe('rt_p');
    expect(payload.templateName).toBe('Верх');
    expect(payload.split).toBe('Верх');
    expect(payload.notes).toBe('');
    expect(payload.exercises).toHaveLength(2);

    const ex1 = payload.exercises[0];
    expect(ex1.exerciseId).toBe('bench_bar');
    expect(ex1.exerciseName).toBe('Жим штанги лёжа');
    expect(ex1.notes).toBe('локти ближе');
    expect(ex1.isSuperset).toBe(true);
    expect(ex1.supersetGroup).toBe(1);
    expect(ex1.sets).toHaveLength(5);
    expect(ex1.sets[0]).toEqual({ weight: 82.5, reps: 5, rir: 2, rpe: 8, completed: false });
    expect(ex1.sets[1]).toEqual({ weight: 80, reps: 8, rir: null, rpe: 7, completed: false });
    expect(ex1.sets[2]).toEqual({ weight: 80, reps: 8, rir: 0, rpe: 10, completed: false });
    expect(ex1.sets[3].rir).toBeNull();
    expect(ex1.sets[4]).toEqual({ weight: 60, reps: 10, rir: 2, rpe: 8, completed: false });

    const raw = JSON.stringify(payload);
    expect(raw).not.toMatch(/NaN|undefined/);
    const parsed = JSON.parse(raw);
    expect(parsed).toEqual(payload);
    for (const ex of parsed.exercises) {
      expect(typeof ex.exerciseId).toBe('string');
      expect(typeof ex.exerciseName).toBe('string');
      expect(Array.isArray(ex.sets)).toBe(true);
      for (const s of ex.sets) {
        expect(typeof s.weight).toBe('number');
        expect(typeof s.reps).toBe('number');
        expect(typeof s.rpe).toBe('number');
        expect(s.rir === null || typeof s.rir === 'number').toBe(true);
        expect(s.completed).toBe(false);
      }
    }
  });

  it('упражнение без exerciseId получает имя как exerciseId; подход без веса → weight 0', () => {
    const manual = updateRoutineTemplateExercises(
      createEmptyRoutineTemplate({ id: 'rt_manual', name: 'Своя', now: '2026-12-20T10:00:00.000Z' }),
      [{ name: 'Подтягивания', sets: [{ reps: 10, rir: null }] }],
      '2026-12-20T11:00:00.000Z',
    );
    const payload = routineTemplateToDiaryPayload(manual);
    expect(payload.exercises).toHaveLength(1);
    expect(payload.exercises[0].exerciseId).toBe('Подтягивания');
    expect(payload.exercises[0].exerciseName).toBe('Подтягивания');
    expect(payload.exercises[0].sets).toEqual([{ weight: 0, reps: 10, rir: null, rpe: 7, completed: false }]);

    const empty = routineTemplateToDiaryPayload(
      createEmptyRoutineTemplate({ id: 'rt_empty', name: 'Пусто', now: '2026-12-20T10:00:00.000Z' }),
    );
    expect(empty.exercises).toEqual([]);
    expect(empty.split).toBe('Пусто');
    expect(JSON.stringify(empty)).not.toMatch(/NaN|undefined/);
  });
});
