/**
 * Тесты движка пользовательских пресетов таймера (D-08):
 * CRUD, upsert, валидация длительностей/имени, лимит, JSON round-trip и
 * честные ошибки импорта, buildTimerStages по раундам.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_DURATION_SEC,
  MAX_ROUNDS,
  MAX_TIMER_PRESETS,
  MAX_TIMER_STAGES,
  TIMER_PRESETS_FORMAT,
  TIMER_PRESETS_KEY,
  buildTimerStages,
  deleteTimerPreset,
  exportTimerPresetsJson,
  importTimerPresetsJson,
  listTimerPresets,
  saveTimerPreset,
  timerPresetTotalSec,
  type TimerPreset,
} from '../timer-presets.engine';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('timer-presets: CRUD', () => {
  it('пустое хранилище → пустой список', () => {
    expect(listTimerPresets()).toEqual([]);
  });

  it('saveTimerPreset создаёт пресет с id/updatedAt и сохраняет поля', () => {
    const saved = saveTimerPreset({
      name: '  Табата  ',
      workSec: 20,
      restSec: 10,
      rounds: 8,
      sound: true,
      vibrate: false,
      stages: [
        { label: 'Работа', durationSec: 20, color: 'accent', kind: 'work' },
        { label: 'Отдых', durationSec: 10, color: 'dim', kind: 'rest' },
      ],
    });
    expect(saved.id).toMatch(/^tp_/);
    expect(saved.name).toBe('Табата');
    expect(saved.workSec).toBe(20);
    expect(saved.restSec).toBe(10);
    expect(saved.rounds).toBe(8);
    expect(saved.sound).toBe(true);
    expect(saved.vibrate).toBe(false);
    expect(saved.stages).toHaveLength(2);
    expect(Number.isFinite(Date.parse(saved.updatedAt))).toBe(true);
    const list = listTimerPresets();
    expect(list).toHaveLength(1);
    expect(list[0]).toEqual(saved);
  });

  it('upsert по id обновляет запись, не дублируя', () => {
    const first = saveTimerPreset({ name: 'Первый', workSec: 30, restSec: 15, rounds: 3 });
    const second = saveTimerPreset({ id: first.id, name: 'Первый (правка)', workSec: 45, restSec: 20, rounds: 5 });
    expect(second.id).toBe(first.id);
    const list = listTimerPresets();
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe('Первый (правка)');
    expect(list[0].workSec).toBe(45);
    expect(list[0].rounds).toBe(5);
  });

  it('deleteTimerPreset удаляет по id и возвращает остаток', () => {
    const a = saveTimerPreset({ name: 'А', workSec: 10, restSec: 10 });
    const b = saveTimerPreset({ name: 'Б', workSec: 20, restSec: 5 });
    const rest = deleteTimerPreset(a.id);
    expect(rest.map((p) => p.id)).toEqual([b.id]);
    expect(listTimerPresets().map((p) => p.id)).toEqual([b.id]);
    expect(deleteTimerPreset('нет-такого')).toHaveLength(1);
  });

  it('битый JSON и мусорные записи не роняют список', () => {
    localStorage.setItem(TIMER_PRESETS_KEY, '{"broken":');
    expect(listTimerPresets()).toEqual([]);
    localStorage.setItem(
      TIMER_PRESETS_KEY,
      JSON.stringify([
        { id: 'ok', name: 'Живой', workSec: 30, restSec: 10, stages: [], updatedAt: '2027-01-01T00:00:00.000Z' },
        { id: 'bad', name: '', workSec: 30, restSec: 10 },
        null,
        { id: 'bad2', name: 'Кривой', workSec: 0, restSec: 10 },
      ]),
    );
    const list = listTimerPresets();
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe('ok');
  });

  it('сбой записи в localStorage → честная ошибка, а не ложное «сохранено»', () => {
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => saveTimerPreset({ name: 'Не влезет', workSec: 30, restSec: 10 })).toThrow(
      /Не удалось сохранить пресеты/,
    );
    spy.mockRestore();
  });
});

describe('timer-presets: валидация', () => {
  const base = { name: 'Норм', workSec: 30, restSec: 10 };

  it('имя обязательно и непустое после trim', () => {
    expect(() => saveTimerPreset({ ...base, name: '' })).toThrow(/название/i);
    expect(() => saveTimerPreset({ ...base, name: '   ' })).toThrow(/название/i);
  });

  it('длительности: целые 1..3600, границы включительно', () => {
    expect(() => saveTimerPreset({ ...base, workSec: 0 })).toThrow(/Работа/);
    expect(() => saveTimerPreset({ ...base, workSec: 1.5 })).toThrow(/Работа/);
    expect(() => saveTimerPreset({ ...base, workSec: MAX_DURATION_SEC + 1 })).toThrow(/Работа/);
    expect(() => saveTimerPreset({ ...base, workSec: Number.NaN })).toThrow(/Работа/);
    expect(() => saveTimerPreset({ ...base, restSec: 0 })).toThrow(/Отдых/);
    expect(() => saveTimerPreset({ ...base, restSec: 3601 })).toThrow(/Отдых/);
    const min = saveTimerPreset({ ...base, name: 'Мин', workSec: 1, restSec: 1 });
    const max = saveTimerPreset({ ...base, name: 'Макс', workSec: MAX_DURATION_SEC, restSec: MAX_DURATION_SEC });
    expect(min.workSec).toBe(1);
    expect(max.restSec).toBe(MAX_DURATION_SEC);
  });

  it('раунды: целые 1..100 (или не заданы)', () => {
    expect(() => saveTimerPreset({ ...base, rounds: 0 })).toThrow(/Раунды/);
    expect(() => saveTimerPreset({ ...base, rounds: MAX_ROUNDS + 1 })).toThrow(/Раунды/);
    expect(() => saveTimerPreset({ ...base, rounds: 2.5 })).toThrow(/Раунды/);
    expect(saveTimerPreset({ ...base, rounds: MAX_ROUNDS }).rounds).toBe(MAX_ROUNDS);
  });

  it('этапы: длительность 1..3600, допустимые цвет/тип, лимит этапов', () => {
    expect(() => saveTimerPreset({ ...base, stages: [{ durationSec: 0 }] })).toThrow(/Этап №1/);
    expect(() => saveTimerPreset({ ...base, stages: [{ durationSec: 3601 }] })).toThrow(/Этап №1/);
    expect(() => saveTimerPreset({ ...base, stages: [{ durationSec: 10, color: 'gold' as never }] })).toThrow(/цвет/);
    expect(() => saveTimerPreset({ ...base, stages: [{ durationSec: 10, kind: 'sprint' as never }] })).toThrow(
      /тип этапа/,
    );
    const many = Array.from({ length: MAX_TIMER_STAGES + 1 }, () => ({ durationSec: 10 }));
    expect(() => saveTimerPreset({ ...base, stages: many })).toThrow(/Слишком много этапов/);
    expect(() => saveTimerPreset({ ...base, stages: 'nope' as never })).toThrow(/массивом/);
  });
});

describe('timer-presets: лимит', () => {
  it(`не больше ${MAX_TIMER_PRESETS} пресетов; обновление существующего на лимите разрешено`, () => {
    const ids: string[] = [];
    for (let i = 0; i < MAX_TIMER_PRESETS; i += 1) {
      ids.push(saveTimerPreset({ name: `Пресет ${i + 1}`, workSec: 30, restSec: 10 }).id);
    }
    expect(listTimerPresets()).toHaveLength(MAX_TIMER_PRESETS);
    expect(() => saveTimerPreset({ name: 'Лишний', workSec: 30, restSec: 10 })).toThrow(/лимит/i);
    const updated = saveTimerPreset({ id: ids[0], name: 'Обновлённый', workSec: 40, restSec: 20 });
    expect(updated.id).toBe(ids[0]);
    expect(listTimerPresets()).toHaveLength(MAX_TIMER_PRESETS);
  });
});

describe('timer-presets: buildTimerStages', () => {
  const preset: TimerPreset = {
    id: 'p1',
    name: 'Табата',
    workSec: 20,
    restSec: 10,
    rounds: 3,
    stages: [
      { label: 'Спринт', durationSec: 20, color: 'accent', kind: 'work' },
      { label: 'Пауза', durationSec: 10, color: 'dim', kind: 'rest' },
    ],
    updatedAt: '2027-01-01T00:00:00.000Z',
  };

  it('разворачивает work/rest по кругам без хвостового отдыха', () => {
    const stages = buildTimerStages(preset);
    expect(stages.map((s) => `${s.kind}:${s.durationSec}:${s.round}`)).toEqual([
      'work:20:1',
      'rest:10:1',
      'work:20:2',
      'rest:10:2',
      'work:20:3',
    ]);
    expect(stages[0].label).toBe('Спринт');
    expect(stages[0].color).toBe('accent');
    expect(stages[1].label).toBe('Пауза');
    expect(stages.map((s) => s.index)).toEqual([0, 1, 2, 3, 4]);
    expect(timerPresetTotalSec(preset)).toBe(3 * 20 + 2 * 10);
  });

  it('rounds не задан → один рабочий этап; подписи по умолчанию', () => {
    const stages = buildTimerStages({ workSec: 45, restSec: 15, stages: [] });
    expect(stages).toHaveLength(1);
    expect(stages[0]).toMatchObject({ kind: 'work', label: 'Работа', durationSec: 45, round: 1 });
  });

  it('невалидные work/rest/rounds → ошибка', () => {
    expect(() => buildTimerStages({ workSec: 0, restSec: 10 })).toThrow(/Работа/);
    expect(() => buildTimerStages({ workSec: 10, restSec: 0 })).toThrow(/Отдых/);
    expect(() => buildTimerStages({ workSec: 10, restSec: 10, rounds: 0 })).toThrow(/Раунды/);
  });
});

describe('timer-presets: JSON экспорт/импорт', () => {
  const sample = () =>
    saveTimerPreset({
      name: 'Мой "интервал", тест',
      workSec: 60,
      restSec: 30,
      rounds: 4,
      sound: false,
      vibrate: true,
      stages: [
        { label: 'Работа', durationSec: 60, color: 'accent', kind: 'work' },
        { label: 'Отдых', durationSec: 30, color: 'info', kind: 'rest' },
      ],
    });

  it('round-trip: export → очистка → import восстанавливает пресеты', () => {
    const a = sample();
    const b = saveTimerPreset({ name: 'Второй', workSec: 20, restSec: 10 });
    const json = exportTimerPresetsJson();
    const envelope = JSON.parse(json) as { format: string; version: number; presets: TimerPreset[] };
    expect(envelope.format).toBe(TIMER_PRESETS_FORMAT);
    expect(envelope.version).toBe(1);
    expect(envelope.presets).toHaveLength(2);

    localStorage.removeItem(TIMER_PRESETS_KEY);
    expect(listTimerPresets()).toEqual([]);
    const imported = importTimerPresetsJson(json);
    expect(imported.map((p) => p.id)).toEqual([a.id, b.id]);
    expect(imported[0]).toEqual(a);
    expect(imported[1]).toEqual(b);
  });

  it('повторный импорт тех же id объединяет без дублей', () => {
    const a = sample();
    const json = exportTimerPresetsJson();
    const merged = importTimerPresetsJson(json);
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe(a.id);
  });

  it('ошибки: пустой текст, битый JSON, чужой формат/версия', () => {
    expect(() => importTimerPresetsJson('')).toThrow(/пуст/i);
    expect(() => importTimerPresetsJson('   ')).toThrow(/пуст/i);
    expect(() => importTimerPresetsJson('{oops')).toThrow(/Некорректный JSON/);
    expect(() => importTimerPresetsJson('[]')).toThrow(/Чужой формат/);
    expect(() => importTimerPresetsJson(JSON.stringify({ format: 'other', version: 1, presets: [] }))).toThrow(
      /Чужой формат/,
    );
    expect(() =>
      importTimerPresetsJson(JSON.stringify({ format: 'he_timer_presets', version: 2, presets: [] })),
    ).toThrow(/Чужой формат/);
    expect(() => importTimerPresetsJson(JSON.stringify({ format: 'he_timer_presets', version: 1 }))).toThrow(
      /Чужой формат/,
    );
    expect(() =>
      importTimerPresetsJson(JSON.stringify({ format: 'he_timer_presets', version: 1, presets: [] })),
    ).toThrow(/нет пресетов/);
  });

  it('ошибки: невалидный пресет в файле и превышение лимитов — без частичной записи', () => {
    const bad = JSON.stringify({
      format: 'he_timer_presets',
      version: 1,
      presets: [{ id: 'x', name: 'Без работы', workSec: 0, restSec: 10 }],
    });
    expect(() => importTimerPresetsJson(bad)).toThrow(/Пресет №1/);
    expect(listTimerPresets()).toEqual([]);

    const tooMany = JSON.stringify({
      format: 'he_timer_presets',
      version: 1,
      presets: Array.from({ length: MAX_TIMER_PRESETS + 1 }, (_, i) => ({
        id: `p${i}`,
        name: `П${i}`,
        workSec: 10,
        restSec: 5,
        stages: [],
        updatedAt: '2027-01-01T00:00:00.000Z',
      })),
    });
    expect(() => importTimerPresetsJson(tooMany)).toThrow(/лимит/i);

    // 15 сохранённых + 10 новых = 25 > 20 → ошибка, старые не тронуты.
    for (let i = 0; i < 15; i += 1) saveTimerPreset({ name: `С${i}`, workSec: 10, restSec: 5 });
    const incoming = JSON.stringify({
      format: 'he_timer_presets',
      version: 1,
      presets: Array.from({ length: 10 }, (_, i) => ({
        id: `new${i}`,
        name: `Н${i}`,
        workSec: 10,
        restSec: 5,
        stages: [],
        updatedAt: '2027-01-01T00:00:00.000Z',
      })),
    });
    expect(() => importTimerPresetsJson(incoming)).toThrow(/лимит/i);
    expect(listTimerPresets()).toHaveLength(15);
  });

  it('импорт этапов с неверным цветом отклоняется с номером пресета', () => {
    const payload = JSON.stringify({
      format: 'he_timer_presets',
      version: 1,
      presets: [
        {
          id: 'p1',
          name: 'Цвет',
          workSec: 10,
          restSec: 5,
          stages: [{ durationSec: 10, color: 'magenta' }],
        },
      ],
    });
    expect(() => importTimerPresetsJson(payload)).toThrow(/Пресет №1.*цвет/);
    expect(listTimerPresets()).toEqual([]);
  });
});
