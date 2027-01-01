import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  NEXT_SET_ADAPTATION_KEY,
  NEXT_SET_ADAPTATION_MAX,
  adaptNextSetFromAnswer,
  buildAdaptationQuestion,
  clearAllNextSetAdaptations,
  clearNextSetAdaptation,
  loadNextSetAdaptation,
  nextSetAdaptationKey,
  saveNextSetAdaptation,
  suggestNextSet,
  type NextSetAnswer,
} from '../next-set-coach.engine';

describe('next-set-coach.engine: единая рекомендация следующего подхода', () => {
  it('без прошлого подхода возвращает план и не выдумывает RIR', () => {
    const s = suggestNextSet({ target: { weight: 80, reps: 8, rir: null } });
    expect(s.weight).toBe(80);
    expect(s.reps).toBe(8);
    expect(s.rir).toBeNull();
    expect(s.label).toContain('RIR —');
    expect(s.actionable).toBe(false);
    expect(s.source).toBe('plan');
  });

  it('RPE выше цели на 2+ → снижает вес на шаг профиля', () => {
    const s = suggestNextSet({
      target: { weight: 82.5, reps: 8, rir: 2 },
      lastSet: { weight: 82.5, reps: 8, rpe: 10 },
      stepKg: 2.5,
    });
    expect(s.weight).toBe(80);
    expect(s.reps).toBe(8);
    expect(s.source).toBe('rpe');
    expect(s.actionable).toBe(true);
    expect(s.reason).toContain('−2.5');
  });

  it('RPE ниже цели на 2+ → повышает вес; шаг берётся из профиля (1 кг)', () => {
    const s = suggestNextSet({
      target: { weight: 81, reps: 8, rir: 2 },
      lastSet: { weight: 81, reps: 8, rpe: 6 },
      stepKg: 1,
    });
    expect(s.weight).toBe(82);
    expect(s.source).toBe('rpe');
  });

  it('RIR ниже цели → снижает; RIR выше цели на 2+ → повышает', () => {
    const low = suggestNextSet({
      target: { weight: 80, reps: 8, rir: 2 },
      lastSet: { weight: 80, reps: 8, rir: 0 },
      stepKg: 2.5,
    });
    expect(low.weight).toBe(77.5);
    expect(low.source).toBe('rir');
    const high = suggestNextSet({
      target: { weight: 80, reps: 8, rir: 2 },
      lastSet: { weight: 80, reps: 8, rir: 4 },
      stepKg: 2.5,
    });
    expect(high.weight).toBe(82.5);
    expect(high.source).toBe('rir');
  });

  it('без оценки нагрузки повторяет факт и добирает плановые повторы', () => {
    const s = suggestNextSet({
      target: { weight: 80, reps: 8, rir: 2 },
      lastSet: { weight: 80, reps: 6, rpe: 0, rir: 0, rirMissing: true },
      stepKg: 2.5,
    });
    expect(s.weight).toBe(80);
    expect(s.reps).toBe(8);
    expect(s.source).toBe('repeat');
    expect(s.reason).toContain('Без оценки');
  });

  it('разминочный прошлый подход не меняет рабочий вес', () => {
    const s = suggestNextSet({
      target: { weight: 100, reps: 5, rir: 2 },
      lastSet: { weight: 60, reps: 5, rpe: 10, setType: 'warmup' },
      stepKg: 2.5,
    });
    expect(s.weight).toBe(100);
    expect(s.reps).toBe(5);
    expect(s.source).toBe('plan');
  });

  it('VBT-совет применяется и объясняется', () => {
    const s = suggestNextSet({
      target: { weight: 100, reps: 5, rir: 2 },
      lastSet: { weight: 100, reps: 5, rpe: 8 },
      vbt: { nextWeight: 95, reason: 'Потеря скорости 18% — снизить вес', actionable: true },
    });
    expect(s.weight).toBe(95);
    expect(s.source).toBe('vbt');
    expect(s.reason).toContain('Потеря скорости');
  });

  it('красная готовность запрещает повышение веса', () => {
    const s = suggestNextSet({
      target: { weight: 80, reps: 8, rir: 2 },
      lastSet: { weight: 80, reps: 8, rpe: 6 },
      stepKg: 2.5,
      readinessLevel: 'red',
    });
    expect(s.weight).toBe(80);
    expect(s.source).toBe('readiness');
    expect(s.reason).toContain('красная');
  });

  it('вес не уходит в минус и RIR сохраняется назначенный', () => {
    const s = suggestNextSet({
      target: { weight: 2.5, reps: 10, rir: 2 },
      lastSet: { weight: 2.5, reps: 10, rpe: 10 },
      stepKg: 2.5,
    });
    expect(s.weight).toBe(0);
    expect(s.rir).toBe(2);
  });
});

describe('next-set-coach.engine: one-question адаптация (D-19)', () => {
  it('buildAdaptationQuestion: точный вопрос и три опции; имя упражнения добавляется в текст', () => {
    const q = buildAdaptationQuestion();
    expect(q.text).toBe('Как прошёл подход?');
    expect(q.options).toEqual([
      { id: 'easy', label: 'Легко' },
      { id: 'ok', label: 'Нормально' },
      { id: 'hard', label: 'Тяжело' },
    ]);
    const named = buildAdaptationQuestion('  Жим штанги лёжа  ');
    expect(named.text).toBe('Как прошёл подход? · Жим штанги лёжа');
    expect(named.options).toHaveLength(3);
    // Опции — копии: мутация результата не портит следующие вызовы.
    named.options[0].label = 'X';
    expect(buildAdaptationQuestion().options[0].label).toBe('Легко');
  });

  it('easy: +2.5% веса с округлением до 0.5 кг; нулевой вес → +1 повтор', () => {
    const up = adaptNextSetFromAnswer({ weight: 80, reps: 8, rir: 2 }, 'easy');
    expect(up.weight).toBe(82);
    expect(up.reps).toBe(8);
    expect(up.rir).toBe(2);
    expect(up.changed).toBe(true);
    expect(up.deltaWeight).toBe(2);
    expect(up.deltaReps).toBe(0);
    expect(up.answer).toBe('easy');
    expect(up.reason).toContain('+2.5%');

    // 82.5 × 1.025 = 84.5625 → округление до 0.5 кг → 84.5
    const half = adaptNextSetFromAnswer({ weight: 82.5, reps: 8, rir: null }, 'easy');
    expect(half.weight).toBe(84.5);
    expect(half.rir).toBeNull();

    const bodyweight = adaptNextSetFromAnswer({ weight: 0, reps: 10, rir: 1 }, 'easy');
    expect(bodyweight.weight).toBe(0);
    expect(bodyweight.reps).toBe(11);
    expect(bodyweight.deltaReps).toBe(1);
    expect(bodyweight.changed).toBe(true);
  });

  it('ok: предложение без изменений', () => {
    const same = adaptNextSetFromAnswer({ weight: 82.5, reps: 8, rir: 2 }, 'ok');
    expect(same.weight).toBe(82.5);
    expect(same.reps).toBe(8);
    expect(same.rir).toBe(2);
    expect(same.deltaWeight).toBe(0);
    expect(same.deltaReps).toBe(0);
    expect(same.changed).toBe(false);
    expect(same.answer).toBe('ok');
  });

  it('hard: −1 повтор; при одном повторе — −2.5% веса', () => {
    const down = adaptNextSetFromAnswer({ weight: 80, reps: 8, rir: 2 }, 'hard');
    expect(down.weight).toBe(80);
    expect(down.reps).toBe(7);
    expect(down.deltaReps).toBe(-1);
    expect(down.deltaWeight).toBe(0);
    expect(down.reason).toContain('−1 повтор');

    const single = adaptNextSetFromAnswer({ weight: 80, reps: 1, rir: 2 }, 'hard');
    expect(single.reps).toBe(1);
    expect(single.weight).toBe(78);
    expect(single.deltaWeight).toBe(-2);
    expect(single.reason).toContain('−2.5%');
  });

  it('клэмпы: вес не уходит в минус и не превышает 500 кг, повторы 1..100', () => {
    const floor = adaptNextSetFromAnswer({ weight: 0.5, reps: 1, rir: 0 }, 'hard');
    expect(floor.weight).toBe(0);
    expect(floor.reps).toBe(1);
    expect(floor.changed).toBe(true);

    const zero = adaptNextSetFromAnswer({ weight: 0, reps: 1 }, 'hard');
    expect(zero.weight).toBe(0);
    expect(zero.reps).toBe(1);
    expect(zero.changed).toBe(false);

    const ceil = adaptNextSetFromAnswer({ weight: 500, reps: 5 }, 'easy');
    expect(ceil.weight).toBe(500);
    expect(ceil.changed).toBe(false);

    const maxReps = adaptNextSetFromAnswer({ weight: 0, reps: 100 }, 'easy');
    expect(maxReps.reps).toBe(100);
    expect(maxReps.changed).toBe(false);

    // Мусорные входные значения зажимаются, а не дают NaN/отрицательное.
    const dirty = adaptNextSetFromAnswer({ weight: Number.NaN, reps: 0 }, 'ok');
    expect(dirty.weight).toBe(0);
    expect(dirty.reps).toBe(1);
    // Неизвестный ответ трактуется как «ok».
    const unknown = adaptNextSetFromAnswer({ weight: 80, reps: 8 }, 'weird' as unknown as NextSetAnswer);
    expect(unknown.weight).toBe(80);
    expect(unknown.reps).toBe(8);
    expect(unknown.changed).toBe(false);
    expect(unknown.answer).toBe('ok');
  });
});

describe('next-set-coach.engine: хранение адаптации he_next_set_adaptation_v1', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('save/load/clear round-trip и ключ по упражнению + номеру подхода', () => {
    expect(nextSetAdaptationKey('  Жим   Штанги  ', 2)).toBe('жим штанги::2');
    expect(nextSetAdaptationKey('', -1)).toBe('exercise::0');
    expect(loadNextSetAdaptation('жим штанги::2')).toBeNull();
    saveNextSetAdaptation('жим штанги::2', { answer: 'easy', weight: 82, reps: 8 });
    expect(loadNextSetAdaptation('жим штанги::2')).toEqual({ answer: 'easy', weight: 82, reps: 8 });
    clearNextSetAdaptation('жим штанги::2');
    expect(loadNextSetAdaptation('жим штанги::2')).toBeNull();
  });

  it('мусор в storage и неверные значения не ломают чтение', () => {
    localStorage.setItem(NEXT_SET_ADAPTATION_KEY, '{broken');
    expect(loadNextSetAdaptation('x::0')).toBeNull();
    localStorage.setItem(NEXT_SET_ADAPTATION_KEY, JSON.stringify(['array']));
    expect(loadNextSetAdaptation('x::0')).toBeNull();
    localStorage.setItem(
      NEXT_SET_ADAPTATION_KEY,
      JSON.stringify({
        'good::1': { answer: 'hard', weight: 600, reps: 0 },
        'bad::1': { answer: 'nope', weight: 80, reps: 8 },
        'nan::1': { answer: 'ok', weight: 'abc', reps: 8 },
        'str::1': 'x',
      }),
    );
    expect(loadNextSetAdaptation('good::1')).toEqual({ answer: 'hard', weight: 500, reps: 1 });
    expect(loadNextSetAdaptation('bad::1')).toBeNull();
    expect(loadNextSetAdaptation('nan::1')).toBeNull();
    expect(loadNextSetAdaptation('str::1')).toBeNull();
    // Запись невалидного значения отклоняется и не попадает в storage.
    expect(
      saveNextSetAdaptation('k::1', { answer: 'nope' as unknown as NextSetAnswer, weight: 80, reps: 8 }),
    ).toBeNull();
    expect(loadNextSetAdaptation('k::1')).toBeNull();
  });

  it('обрезка до 40 записей: выживают самые свежие', () => {
    for (let i = 0; i < NEXT_SET_ADAPTATION_MAX + 5; i += 1) {
      saveNextSetAdaptation(`ex::${i}`, { answer: 'ok', weight: 50, reps: 5 });
    }
    expect(loadNextSetAdaptation('ex::0')).toBeNull();
    expect(loadNextSetAdaptation('ex::4')).toBeNull();
    expect(loadNextSetAdaptation(`ex::${NEXT_SET_ADAPTATION_MAX + 4}`)).toEqual({
      answer: 'ok',
      weight: 50,
      reps: 5,
    });
    const raw = JSON.parse(localStorage.getItem(NEXT_SET_ADAPTATION_KEY) || '{}') as Record<string, unknown>;
    expect(Object.keys(raw)).toHaveLength(NEXT_SET_ADAPTATION_MAX);
  });

  it('clearAllNextSetAdaptations очищает карту', () => {
    saveNextSetAdaptation('a::1', { answer: 'easy', weight: 82, reps: 8 });
    clearAllNextSetAdaptations();
    expect(loadNextSetAdaptation('a::1')).toBeNull();
  });
});
