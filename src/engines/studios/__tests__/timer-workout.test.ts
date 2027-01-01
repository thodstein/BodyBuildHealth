/**
 * Тесты движка «тренировка из таймеров» (D-16):
 * сборка из пресетов через buildTimerStages, суммарная длительность,
 * позиция blockAt на границах/в середине/за пределами, CRUD/лимит 10
 * и устойчивость к битому хранилищу he_timer_workout_v1.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_TIMER_WORKOUTS,
  TIMER_WORKOUT_KEY,
  buildWorkoutFromPresets,
  deleteTimerWorkout,
  listTimerWorkouts,
  saveTimerWorkout,
  timerWorkoutBlockAt,
  timerWorkoutTotalSec,
  type TimerWorkout,
} from '../timer-workout.engine';
import { saveTimerPreset } from '../timer-presets.engine';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function seedPresets() {
  const tabata = saveTimerPreset({
    name: 'Табата',
    workSec: 20,
    restSec: 10,
    rounds: 2,
    stages: [
      { label: 'Спринт', durationSec: 20, color: 'accent', kind: 'work' },
      { label: 'Пауза', durationSec: 10, color: 'dim', kind: 'rest' },
    ],
  });
  const strong = saveTimerPreset({
    name: 'Силовой',
    workSec: 30,
    restSec: 5,
    rounds: 1,
    stages: [
      { label: 'Работа', durationSec: 30, color: 'accent', kind: 'work' },
      { label: 'Отдых', durationSec: 5, color: 'dim', kind: 'rest' },
    ],
  });
  return { tabata, strong };
}

describe('timer-workout: buildWorkoutFromPresets', () => {
  it('разворачивает этапы пресетов через buildTimerStages в порядке выбора', () => {
    const { tabata, strong } = seedPresets();
    const workout = buildWorkoutFromPresets([tabata.id, strong.id], '  Утро  ');
    expect(workout.id).toMatch(/^tw_/);
    expect(workout.name).toBe('Утро');
    expect(Number.isFinite(Date.parse(workout.createdAt))).toBe(true);
    expect(workout.updatedAt).toBe(workout.createdAt);
    expect(workout.blocks).toHaveLength(2);
    expect(workout.blocks[0]).toMatchObject({
      presetId: tabata.id,
      name: 'Табата',
      rounds: 2,
    });
    expect(workout.blocks[0].stages.map((s) => `${s.kind}:${s.durationSec}:${s.label}`)).toEqual([
      'work:20:Спринт',
      'rest:10:Пауза',
      'work:20:Спринт',
    ]);
    expect(workout.blocks[0].stages[0].color).toBe('accent');
    expect(workout.blocks[1]).toMatchObject({ presetId: strong.id, name: 'Силовой', rounds: 1 });
    expect(workout.blocks[1].stages.map((s) => `${s.kind}:${s.durationSec}`)).toEqual(['work:30']);
    expect(timerWorkoutTotalSec(workout)).toBe(20 + 10 + 20 + 30);
  });

  it('повторный пресет в последовательности даёт отдельный блок', () => {
    const { tabata } = seedPresets();
    const workout = buildWorkoutFromPresets([tabata.id, tabata.id]);
    expect(workout.name).toBe('Тренировка из таймеров');
    expect(workout.blocks).toHaveLength(2);
    expect(workout.blocks[0].stages).toHaveLength(3);
    expect(workout.blocks[1].stages).toHaveLength(3);
    expect(timerWorkoutTotalSec(workout)).toBe(100);
  });

  it('пустой список и неизвестный пресет — честные ошибки', () => {
    seedPresets();
    expect(() => buildWorkoutFromPresets([])).toThrow(/хотя бы один пресет/i);
    expect(() => buildWorkoutFromPresets(['нет-такого'])).toThrow(/не найден/i);
    expect(listTimerWorkouts()).toEqual([]);
  });

  it('пресет без подписей этапов получает дефолтные «Работа»/«Отдых»', () => {
    const preset = saveTimerPreset({ name: 'Базовый', workSec: 15, restSec: 5, rounds: 2 });
    const workout = buildWorkoutFromPresets([preset.id]);
    expect(workout.blocks[0].stages.map((s) => s.label)).toEqual(['Работа', 'Отдых', 'Работа']);
  });
});

describe('timer-workout: timerWorkoutTotalSec', () => {
  it('сумма всех этапов всех блоков; пустое/битое — 0', () => {
    const workout: TimerWorkout = {
      id: 'w',
      name: 'W',
      createdAt: '2027-01-01T00:00:00.000Z',
      updatedAt: '2027-01-01T00:00:00.000Z',
      blocks: [
        {
          name: 'A',
          rounds: 1,
          stages: [
            { label: 'Работа', durationSec: 45, kind: 'work' },
            { label: 'Отдых', durationSec: 15, kind: 'rest' },
            { label: 'Работа', durationSec: 45, kind: 'work' },
          ],
        },
        { name: 'B', rounds: 1, stages: [{ label: 'Работа', durationSec: 30, kind: 'work' }] },
      ],
    };
    expect(timerWorkoutTotalSec(workout)).toBe(135);
    expect(timerWorkoutTotalSec(null)).toBe(0);
    expect(timerWorkoutTotalSec({ blocks: [] })).toBe(0);
  });
});

describe('timer-workout: timerWorkoutBlockAt', () => {
  const workout: TimerWorkout = {
    id: 'w',
    name: 'W',
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    blocks: [
      {
        presetId: 'p1',
        name: 'Блок 1',
        rounds: 2,
        stages: [
          { label: 'Работа 1', durationSec: 20, kind: 'work' },
          { label: 'Отдых 1', durationSec: 10, kind: 'rest' },
          { label: 'Работа 2', durationSec: 20, kind: 'work' },
        ],
      },
      {
        presetId: 'p2',
        name: 'Блок 2',
        rounds: 1,
        stages: [{ label: 'Работа 3', durationSec: 30, kind: 'work' }],
      },
    ],
  };

  it('начало, середина и границы этапов', () => {
    expect(timerWorkoutBlockAt(workout, 0)).toMatchObject({
      blockIndex: 0,
      stageIndex: 0,
      remainingSec: 20,
    });
    expect(timerWorkoutBlockAt(workout, 10)).toMatchObject({
      blockIndex: 0,
      stageIndex: 0,
      remainingSec: 10,
    });
    expect(timerWorkoutBlockAt(workout, 19)).toMatchObject({ blockIndex: 0, stageIndex: 0, remainingSec: 1 });
    // ровно на границе — уже следующий этап
    expect(timerWorkoutBlockAt(workout, 20)).toMatchObject({
      blockIndex: 0,
      stageIndex: 1,
      remainingSec: 10,
    });
    expect(timerWorkoutBlockAt(workout, 30)).toMatchObject({
      blockIndex: 0,
      stageIndex: 2,
      remainingSec: 20,
    });
    expect(timerWorkoutBlockAt(workout, 49.5)).toMatchObject({
      blockIndex: 0,
      stageIndex: 2,
      remainingSec: 0.5,
    });
  });

  it('переход между блоками и конец тренировки', () => {
    expect(timerWorkoutBlockAt(workout, 50)).toMatchObject({
      blockIndex: 1,
      stageIndex: 0,
      remainingSec: 30,
    });
    expect(timerWorkoutBlockAt(workout, 70)).toMatchObject({
      blockIndex: 1,
      stageIndex: 0,
      remainingSec: 10,
    });
    expect(timerWorkoutBlockAt(workout, 80)).toMatchObject({
      blockIndex: 1,
      stageIndex: 0,
      remainingSec: 0,
    });
    expect(timerWorkoutBlockAt(workout, 999)).toMatchObject({
      blockIndex: 1,
      stageIndex: 0,
      remainingSec: 0,
    });
  });

  it('возвращает этап из workout; отрицательное/NaN — как 0', () => {
    const pos = timerWorkoutBlockAt(workout, 5);
    expect(pos.stage).toBe(workout.blocks[0].stages[0]);
    expect(pos.stage.label).toBe('Работа 1');
    expect(timerWorkoutBlockAt(workout, -10)).toMatchObject({ blockIndex: 0, stageIndex: 0, remainingSec: 20 });
    expect(timerWorkoutBlockAt(workout, Number.NaN)).toMatchObject({
      blockIndex: 0,
      stageIndex: 0,
      remainingSec: 20,
    });
  });

  it('чистая функция: не мутирует тренировку; пустая — нулевой этап', () => {
    const snapshot = JSON.stringify(workout);
    timerWorkoutBlockAt(workout, 25);
    timerWorkoutBlockAt(workout, 100);
    expect(JSON.stringify(workout)).toBe(snapshot);
    const empty = timerWorkoutBlockAt({ blocks: [] }, 10);
    expect(empty).toMatchObject({ blockIndex: 0, stageIndex: 0, remainingSec: 0 });
    expect(empty.stage.durationSec).toBe(0);
  });
});

describe('timer-workout: хранение CRUD', () => {
  it('save → list → delete, upsert по id сохраняет createdAt', () => {
    const { tabata } = seedPresets();
    const built = buildWorkoutFromPresets([tabata.id], 'Первый');
    const saved = saveTimerWorkout(built);
    expect(saved.id).toBe(built.id);
    expect(listTimerWorkouts()).toHaveLength(1);
    expect(listTimerWorkouts()[0].name).toBe('Первый');

    const updated = saveTimerWorkout({ ...saved, name: 'Первый (правка)' });
    expect(updated.id).toBe(saved.id);
    expect(updated.createdAt).toBe(saved.createdAt);
    expect(listTimerWorkouts()).toHaveLength(1);
    expect(listTimerWorkouts()[0].name).toBe('Первый (правка)');

    const rest = deleteTimerWorkout(saved.id);
    expect(rest).toEqual([]);
    expect(listTimerWorkouts()).toEqual([]);
    expect(deleteTimerWorkout('нет-такого')).toEqual([]);
  });

  it(`лимит ${MAX_TIMER_WORKOUTS} тренировок; обновление существующей разрешено`, () => {
    const ids: string[] = [];
    for (let i = 0; i < MAX_TIMER_WORKOUTS; i += 1) {
      const saved = saveTimerWorkout({
        name: `Тренировка ${i + 1}`,
        blocks: [{ name: 'Блок', stages: [{ label: 'Работа', durationSec: 10, kind: 'work' }], rounds: 1 }],
      });
      ids.push(saved.id);
    }
    expect(listTimerWorkouts()).toHaveLength(MAX_TIMER_WORKOUTS);
    expect(() =>
      saveTimerWorkout({
        name: 'Лишняя',
        blocks: [{ name: 'Блок', stages: [{ label: 'Работа', durationSec: 10, kind: 'work' }], rounds: 1 }],
      }),
    ).toThrow(/лимит/i);
    const updated = saveTimerWorkout({
      id: ids[0],
      name: 'Обновлённая',
      blocks: [{ name: 'Блок', stages: [{ label: 'Работа', durationSec: 20, kind: 'work' }], rounds: 2 }],
    });
    expect(updated.id).toBe(ids[0]);
    expect(listTimerWorkouts()).toHaveLength(MAX_TIMER_WORKOUTS);
    deleteTimerWorkout(ids[1]);
    expect(listTimerWorkouts()).toHaveLength(MAX_TIMER_WORKOUTS - 1);
  });

  it('битый JSON и мусорные записи не роняют список', () => {
    localStorage.setItem(TIMER_WORKOUT_KEY, '{"broken":');
    expect(listTimerWorkouts()).toEqual([]);

    const valid = {
      id: 'ok',
      name: 'Живая',
      blocks: [{ name: 'Блок', stages: [{ label: 'Работа', durationSec: 30, kind: 'work' }], rounds: 1 }],
      createdAt: '2027-01-01T00:00:00.000Z',
      updatedAt: '2027-01-01T00:00:00.000Z',
    };
    localStorage.setItem(
      TIMER_WORKOUT_KEY,
      JSON.stringify([
        valid,
        { id: 'bad-name', name: '', blocks: valid.blocks },
        { id: 'bad-blocks', name: 'Пусто', blocks: [] },
        { id: 'bad-stage', name: 'Кривой', blocks: [{ name: 'Б', stages: [{ durationSec: 0 }], rounds: 1 }] },
        null,
        { name: 'Без id', blocks: valid.blocks },
      ]),
    );
    const list = listTimerWorkouts();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'ok', name: 'Живая' });
  });

  it('конверт { workouts } и обрезка до лимита при чтении', () => {
    const block = { name: 'Блок', stages: [{ label: 'Работа', durationSec: 10, kind: 'work' }], rounds: 1 };
    const many = Array.from({ length: MAX_TIMER_WORKOUTS + 5 }, (_, i) => ({
      id: `w${i}`,
      name: `Т${i}`,
      blocks: [block],
      createdAt: '2027-01-01T00:00:00.000Z',
      updatedAt: '2027-01-01T00:00:00.000Z',
    }));
    localStorage.setItem(TIMER_WORKOUT_KEY, JSON.stringify({ workouts: many }));
    const list = listTimerWorkouts();
    expect(list).toHaveLength(MAX_TIMER_WORKOUTS);
    expect(list[0].id).toBe('w0');
  });

  it('сбой записи → честная ошибка, данные не подменяются', () => {
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() =>
      saveTimerWorkout({
        name: 'Не влезет',
        blocks: [{ name: 'Блок', stages: [{ label: 'Работа', durationSec: 10, kind: 'work' }], rounds: 1 }],
      }),
    ).toThrow(/Не удалось сохранить тренировку/);
    expect(() => deleteTimerWorkout('x')).toThrow(/Не удалось сохранить тренировку/);
    spy.mockRestore();
    expect(listTimerWorkouts()).toEqual([]);
  });
});

describe('timer-workout: валидация', () => {
  const stage = { label: 'Работа', durationSec: 10, kind: 'work' as const };
  const block = { name: 'Блок', stages: [stage], rounds: 1 };

  it('имя, блоки и этапы обязательны', () => {
    expect(() => saveTimerWorkout({ name: '   ', blocks: [block] })).toThrow(/название/i);
    expect(() => saveTimerWorkout({ name: 'X', blocks: [] })).toThrow(/хотя бы один блок/i);
    expect(() => saveTimerWorkout({ name: 'X', blocks: 'нет' as never })).toThrow(/хотя бы один блок/i);
    expect(() => saveTimerWorkout({ name: 'X', blocks: [{ ...block, name: '' }] })).toThrow(/Блок №1/);
    expect(() => saveTimerWorkout({ name: 'X', blocks: [{ ...block, stages: [] }] })).toThrow(/хотя бы один этап/i);
  });

  it('длительности, раунды, тип и цвет этапа проверяются', () => {
    expect(() => saveTimerWorkout({ name: 'X', blocks: [{ ...block, rounds: 0 }] })).toThrow(/Раунды/);
    expect(() => saveTimerWorkout({ name: 'X', blocks: [{ ...block, rounds: 101 }] })).toThrow(/Раунды/);
    expect(() => saveTimerWorkout({ name: 'X', blocks: [{ ...block, stages: [{ durationSec: 0 }] }] })).toThrow(
      /этап №1/,
    );
    expect(() => saveTimerWorkout({ name: 'X', blocks: [{ ...block, stages: [{ durationSec: 3601 }] }] })).toThrow(
      /этап №1/,
    );
    expect(() =>
      saveTimerWorkout({
        name: 'X',
        blocks: [{ ...block, stages: [{ durationSec: 10, kind: 'sprint' as never }] }],
      }),
    ).toThrow(/тип этапа/);
    expect(() =>
      saveTimerWorkout({
        name: 'X',
        blocks: [{ ...block, stages: [{ durationSec: 10, color: 'gold' as never }] }],
      }),
    ).toThrow(/цвет/);
  });

  it('раунды по умолчанию = 1; валидная запись нормализуется', () => {
    const saved = saveTimerWorkout({
      name: '  Норм  ',
      blocks: [
        {
          name: '  Блок  ',
          stages: [{ label: '  Спринт  ', durationSec: 15, kind: 'work', color: 'accent' }],
        } as never,
      ],
    });
    expect(saved.name).toBe('Норм');
    expect(saved.blocks[0].name).toBe('Блок');
    expect(saved.blocks[0].rounds).toBe(1);
    expect(saved.blocks[0].stages[0]).toEqual({
      label: 'Спринт',
      durationSec: 15,
      kind: 'work',
      color: 'accent',
    });
  });
});
