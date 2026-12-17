/**
 * coach-athlete-log.test.ts — журнал атлета.
 *
 * Главное, что защищаем тестами:
 *  • «вес тела» без веса и подход без упражнения не сохраняются (нет пустых записей);
 *  • тоннаж считается только по записям с весом — никакой подстановки нулей;
 *  • «лучший подход» — максимум среди записанного, а не «расчётный максимум»;
 *  • тренд веса честно молчит, если записей меньше двух;
 *  • лимит 5000 не вытесняет старые записи;
 *  • даты — календарные, «31 февраля» отклоняется.
 */
import { describe, expect, it } from 'vitest';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import {
  COACH_LOG_CSV_HEADER,
  COACH_LOG_DAMAGED_KEY,
  COACH_LOG_KEY,
  COACH_LOG_MAX,
  addCoachLogEntry,
  allExercisePrs,
  bestSetFor,
  bodyweightTrend,
  buildCoachLogCsv,
  csvEscape,
  emptyCoachLog,
  exerciseProgressSeries,
  exercisesForAthlete,
  entriesForAthlete,
  isValidLogDate,
  logSummaryFor,
  parseCoachLog,
  readCoachLog,
  removeCoachLogEntry,
  serializeCoachLog,
  tonnageInRange,
  updateCoachLogEntry,
  writeCoachLog,
  writeCoachLogChecked,
} from '../coach-athlete-log.engine';

const NOW = '2026-11-04T10:00:00.000Z';
const A = 'a1';

const lift = (over: Record<string, unknown> = {}) =>
  addCoachLogEntry(
    emptyCoachLog(),
    { athleteId: A, date: '2026-11-04', exercise: 'Присед', sets: 3, reps: 5, weightKg: 120, ...over },
    { id: 'l1', now: NOW },
  );

describe('добавление записи о подходе', () => {
  it('атлет обязателен', () => {
    const r = addCoachLogEntry(emptyCoachLog(), { exercise: 'Присед', sets: 3, reps: 5, weightKg: 100 });
    expect(r.error).toBe('athlete');
    expect(r.store.items).toHaveLength(0);
  });

  it('упражнение обязательно, подходы/повторы в здравых пределах', () => {
    const r = addCoachLogEntry(
      emptyCoachLog(),
      { athleteId: A, exercise: '   ', sets: 3, reps: 5, weightKg: 100 },
      { id: 'l1' },
    );
    expect(r.error).toBe('exercise');
    expect(
      addCoachLogEntry(emptyCoachLog(), { athleteId: A, exercise: 'X', sets: 0, reps: 5 }, { id: 'l2' }).error,
    ).toBe('sets');
    expect(
      addCoachLogEntry(emptyCoachLog(), { athleteId: A, exercise: 'X', sets: 3, reps: 0 }, { id: 'l3' }).error,
    ).toBe('reps');
  });

  it('запись сохраняется, вес с запятой нормализуется, RPE округляется до 0.5', () => {
    const r = lift({ weightKg: '122,5', rpe: 8.3, note: '  легко  ' });
    expect(r.error).toBeNull();
    expect(r.entry).toMatchObject({
      athleteId: A,
      exercise: 'Присед',
      sets: 3,
      reps: 5,
      weightKg: 122.5,
      rpe: 8.5,
      note: 'легко',
    });
  });

  it('без веса/RPE подход допустим, а непустой мусор — ошибка, а не тихая потеря', () => {
    const blank = lift({ weightKg: '', rpe: '' });
    expect(blank.error).toBeNull();
    expect(blank.entry?.weightKg).toBeNull();
    expect(blank.entry?.rpe).toBeNull();

    expect(lift({ weightKg: 'abc' }).error).toBe('weight');
    expect(lift({ weightKg: 0 }).error).toBe('weight');
    expect(lift({ rpe: '11' }).error).toBe('rpe');
    expect(lift({ rpe: 0 }).error).toBe('rpe');
    expect(lift({ rpe: 'abc' }).error).toBe('rpe');
    expect(lift({ weightKg: 'abc' }).entry).toBeNull();
    expect(lift({ rpe: '11' }).entry).toBeNull();
  });

  it('без даты ставим сегодня по локальному канону', () => {
    const r = addCoachLogEntry(
      emptyCoachLog(),
      { athleteId: A, exercise: 'Жим', sets: 3, reps: 5 },
      { id: 'l1', now: NOW },
    );
    expect(r.entry?.date).toBe(localIsoDate());
  });

  it('несуществующая дата отклоняется', () => {
    const r = addCoachLogEntry(
      emptyCoachLog(),
      { athleteId: A, date: '2026-02-31', exercise: 'Жим', sets: 3, reps: 5 },
      { id: 'l1' },
    );
    expect(r.error).toBe('date');
  });

  it(`лимит ${COACH_LOG_MAX}: отказ, старые записи не вытесняются`, () => {
    const items = Array.from({ length: COACH_LOG_MAX }, (_, i) => ({
      id: `l${i}`,
      athleteId: A,
      date: '2026-11-04',
      kind: 'lift' as const,
      exercise: 'Присед',
      sets: 3,
      reps: 5,
      weightKg: 100,
      rpe: null,
      note: '',
      createdAt: NOW,
      updatedAt: NOW,
    }));
    const full = { version: 1 as const, items };
    const r = addCoachLogEntry(
      full,
      { athleteId: A, exercise: 'Жим', sets: 3, reps: 5, weightKg: 80 },
      { id: 'extra' },
    );
    expect(r.error).toBe('limit');
    expect(r.store).toBe(full);
  });
});

describe('запись веса тела', () => {
  it('вес обязателен — запись без веса не создаётся', () => {
    const r = addCoachLogEntry(emptyCoachLog(), { athleteId: A, kind: 'bodyweight' }, { id: 'b1' });
    expect(r.error).toBe('weight');
    expect(r.store.items).toHaveLength(0);
  });

  it('вес тела сохраняется без подходов и упражнения', () => {
    const r = addCoachLogEntry(
      emptyCoachLog(),
      { athleteId: A, kind: 'bodyweight', weightKg: 82.4, date: '2026-11-04' },
      { id: 'b1', now: NOW },
    );
    expect(r.entry).toMatchObject({ kind: 'bodyweight', weightKg: 82.4, sets: 0, reps: 0, exercise: '' });
  });
});

describe('правка и удаление', () => {
  it('правка пересчитывает поля и отклоняет пустое упражнение', () => {
    const s = lift().store;
    const ok = updateCoachLogEntry(s, 'l1', { weightKg: 125, reps: 4 }, { now: NOW });
    expect(ok.items[0]).toMatchObject({ weightKg: 125, reps: 4 });
    expect(updateCoachLogEntry(ok, 'l1', { exercise: '   ' })).toBe(ok);
    expect(updateCoachLogEntry(ok, 'l1', { date: '2026-13-01' })).toBe(ok);
  });

  it('неизвестный id — no-op; удаление работает', () => {
    const s = lift().store;
    expect(updateCoachLogEntry(s, 'nope', { reps: 1 })).toBe(s);
    expect(removeCoachLogEntry(s, 'nope')).toBe(s);
    expect(removeCoachLogEntry(s, 'l1').items).toEqual([]);
  });
});

describe('арифметика по записям', () => {
  const store = (() => {
    let s = emptyCoachLog();
    const rows = [
      { id: 'l1', date: '2026-10-01', exercise: 'Присед', sets: 3, reps: 5, weightKg: 100 },
      { id: 'l2', date: '2026-11-01', exercise: 'Присед', sets: 5, reps: 3, weightKg: 120 },
      { id: 'l3', date: '2026-11-02', exercise: 'Присед', sets: 1, reps: 1, weightKg: 120 },
      { id: 'l4', date: '2026-11-02', exercise: 'Жим', sets: 4, reps: 6, weightKg: 80 },
      { id: 'l5', date: '2026-11-03', exercise: 'Подтягивания', sets: 3, reps: 8, weightKg: null },
    ];
    for (const r of rows) {
      s = addCoachLogEntry(s, { athleteId: A, ...r }, { id: r.id, now: NOW }).store;
    }
    s = addCoachLogEntry(
      s,
      { athleteId: 'a2', date: '2026-11-02', exercise: 'Присед', sets: 1, reps: 1, weightKg: 300 },
      { id: 'x1', now: NOW },
    ).store;
    s = addCoachLogEntry(
      s,
      { athleteId: A, kind: 'bodyweight', weightKg: 84, date: '2026-10-10' },
      { id: 'b1', now: NOW },
    ).store;
    s = addCoachLogEntry(
      s,
      { athleteId: A, kind: 'bodyweight', weightKg: 82, date: '2026-11-03' },
      { id: 'b2', now: NOW },
    ).store;
    return s;
  })();

  it('записи атлета — свежие сверху и только его', () => {
    const ids = entriesForAthlete(store, A).map((e) => e.id);
    expect(ids).toEqual(['b2', 'l5', 'l3', 'l4', 'l2', 'b1', 'l1']);
    expect(ids).not.toContain('x1');
  });

  it('упражнения — без повторов, по алфавиту, чужие не попадают', () => {
    expect(exercisesForAthlete(store, A)).toEqual(['Жим', 'Подтягивания', 'Присед']);
  });

  it('лучший подход: максимальный вес, при равенстве — больше повторов', () => {
    const best = bestSetFor(store, A, 'присед');
    expect(best?.weightKg).toBe(120);
    expect(best?.entry.id).toBe('l2'); // 5×3 тяжелее «1×1»
    expect(best?.times).toBe(2);
  });

  it('лучший подход игнорирует записи без веса и чужих атлетов', () => {
    expect(bestSetFor(store, A, 'Подтягивания')).toBeNull();
    // 300 кг — у другого атлета
    expect(bestSetFor(store, 'a2', 'Присед')?.weightKg).toBe(300);
  });

  it('тоннаж = Σ подходы × повторы × вес, без записей без веса', () => {
    // 3*5*100 + 5*3*120 + 1*1*120 + 4*6*80 = 1500 + 1800 + 120 + 1920
    expect(tonnageInRange(store, A, '2026-10-01', '2026-11-30')).toBe(5340);
    // ноябрь без октября: 1800 + 120 + 1920
    expect(tonnageInRange(store, A, '2026-11-01', '2026-11-30')).toBe(3840);
  });

  it('тренд веса: меньше двух записей — молчим, две — считаем дельту', () => {
    let one = emptyCoachLog();
    one = addCoachLogEntry(
      one,
      { athleteId: A, kind: 'bodyweight', weightKg: 82, date: '2026-11-01' },
      { id: 'b1', now: NOW },
    ).store;
    expect(bodyweightTrend(one, A, '2026-11-04')).toBeNull();

    const trend = bodyweightTrend(store, A, '2026-11-04', 30);
    expect(trend?.deltaKg).toBe(-2);
    expect(trend?.from.weightKg).toBe(84);
    expect(trend?.to.weightKg).toBe(82);
    // окно 7 дней: октябрьская запись не попадает → данных мало
    expect(bodyweightTrend(store, A, '2026-11-04', 7)).toBeNull();
  });

  it('сводка считает записи и тоннаж за 30 дней', () => {
    const sum = logSummaryFor(store, A, '2026-11-04');
    expect(sum.lifts).toBe(5);
    expect(sum.bodyweights).toBe(2);
    expect(sum.entries).toBe(7);
    expect(sum.lastDate).toBe('2026-11-03');
    // 30 дней от 2026-11-04 → с 2026-10-05: октябрьский присед (10-01) вне окна
    expect(sum.tonnage30).toBe(3840);
  });
});

describe('хранение и терпимость', () => {
  it('roundtrip; недоступное/падающее хранилище не роняет', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };
    const s = lift().store;
    writeCoachLog(storage, s);
    expect(readCoachLog(storage).items[0].exercise).toBe('Присед');
    expect(readCoachLog(null).items).toEqual([]);
    const throwing = {
      getItem: () => {
        throw new Error('boom');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(readCoachLog(throwing).items).toEqual([]);
    expect(() => writeCoachLog(throwing, s)).not.toThrow();
  });

  it('мусор отбрасывается: без атлета, без упражнения, «вес тела» без веса, дубли id', () => {
    expect(parseCoachLog('{oops').items).toEqual([]);
    expect(parseCoachLog(JSON.stringify({ version: 2, items: [] })).items).toEqual([]);
    const raw = JSON.stringify({
      version: 1,
      items: [
        {
          id: 'l1',
          athleteId: 'a1',
          date: '2026-11-04',
          kind: 'lift',
          exercise: 'Присед',
          sets: 3,
          reps: 5,
          weightKg: 100,
        },
        {
          id: 'l1',
          athleteId: 'a1',
          date: '2026-11-04',
          kind: 'lift',
          exercise: 'Дубль',
          sets: 3,
          reps: 5,
          weightKg: 100,
        },
        { id: 'l2', athleteId: '', date: '2026-11-04', kind: 'lift', exercise: 'X', sets: 3, reps: 5 },
        { id: 'l3', athleteId: 'a1', date: '2026-11-04', kind: 'lift', exercise: '  ', sets: 3, reps: 5 },
        { id: 'b1', athleteId: 'a1', date: '2026-11-04', kind: 'bodyweight', weightKg: null },
        { id: 'b2', athleteId: 'a1', date: '2026-02-31', kind: 'bodyweight', weightKg: 80 },
        'мусор',
      ],
    });
    expect(parseCoachLog(raw).items.map((e) => e.id)).toEqual(['l1']);
  });

  it('сериализация сохраняет вид записи, RPE и заметку', () => {
    const s = lift({ rpe: 9, note: 'тяжело' }).store;
    expect(parseCoachLog(serializeCoachLog(s)).items[0]).toMatchObject({ rpe: 9, note: 'тяжело', kind: 'lift' });
  });

  it('проверка даты честная (30 февраля нет)', () => {
    expect(isValidLogDate('2026-02-28')).toBe(true);
    expect(isValidLogDate('2026-02-29')).toBe(false);
    expect(isValidLogDate(shiftIsoDate(localIsoDate(), -1))).toBe(true);
    expect(isValidLogDate('04.11.2026')).toBe(false);
  });

  it('id по умолчанию не сталкивается после удаления и запись переживает разбор', () => {
    const now = '2026-11-04T10:00:00.000Z';
    let s = addCoachLogEntry(
      emptyCoachLog(),
      { athleteId: A, date: '2026-11-04', exercise: 'Присед', sets: 3, reps: 5, weightKg: 100 },
      { now },
    ).store;
    const firstId = s.items[0].id;
    s = addCoachLogEntry(
      s,
      { athleteId: A, date: '2026-11-04', exercise: 'Жим', sets: 3, reps: 5, weightKg: 80 },
      { now },
    ).store;
    expect(new Set(s.items.map((e) => e.id)).size).toBe(2);
    s = removeCoachLogEntry(s, firstId);
    const added = addCoachLogEntry(
      s,
      { athleteId: A, date: '2026-11-04', exercise: 'Тяга', sets: 3, reps: 5, weightKg: 120 },
      { now },
    );
    const allIds = added.store.items.map((e) => e.id);
    expect(allIds).toHaveLength(2);
    expect(new Set(allIds).size).toBe(2);
    const parsed = parseCoachLog(serializeCoachLog(added.store));
    expect(parsed.items.map((e) => e.id)).toEqual(allIds);
  });

  it('writeCoachLogChecked честно возвращает false при отказе квоты и сохраняет повреждённые данные в копию', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };
    const s = lift().store;
    expect(writeCoachLogChecked(storage, s)).toBe(true);
    expect(readCoachLog(storage).items[0].exercise).toBe('Присед');

    const corrupt = '{ это не json';
    map.set(COACH_LOG_KEY, corrupt);
    expect(writeCoachLogChecked(storage, s)).toBe(true);
    expect(map.get(COACH_LOG_DAMAGED_KEY)).toBe(corrupt);
    expect(readCoachLog(storage).items[0].exercise).toBe('Присед');

    const refusing = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string) => {
        if (k === COACH_LOG_KEY) throw new Error('QuotaExceededError');
        map.set(k, '');
      },
    };
    expect(writeCoachLogChecked(refusing, s)).toBe(false);
  });

  it('writeCoachLogChecked не затирает повреждённые данные, если копию не удалось сохранить', () => {
    const corrupt = '{ битые данные';
    const map = new Map<string, string>([[COACH_LOG_KEY, corrupt]]);
    const refusingBackup = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (k === COACH_LOG_DAMAGED_KEY) throw new Error('QuotaExceededError');
        map.set(k, v);
      },
    };
    expect(writeCoachLogChecked(refusingBackup, lift().store)).toBe(false);
    expect(map.get(COACH_LOG_KEY)).toBe(corrupt);
  });
});

describe('прогресс, рекорды и CSV', () => {
  const store = (() => {
    let s = emptyCoachLog();
    const rows = [
      { id: 'l1', date: '2026-11-10', exercise: 'Присед', sets: 3, reps: 5, weightKg: 100 },
      { id: 'l2', date: '2026-11-01', exercise: 'Присед', sets: 3, reps: 5, weightKg: 110 },
      { id: 'l3', date: '2026-11-05', exercise: 'Присед', sets: 1, reps: 1, weightKg: 120 },
      { id: 'l4', date: '2026-11-05', exercise: 'Присед', sets: 5, reps: 5, weightKg: 120 },
      { id: 'l5', date: '2026-11-05', exercise: 'Присед', sets: 3, reps: 5, weightKg: 115 },
      { id: 'l6', date: '2026-11-02', exercise: 'Жим', sets: 3, reps: 5, weightKg: 80, note: 'тяжело, "почти"' },
      { id: 'l7', date: '2026-11-03', exercise: 'Подтягивания', sets: 3, reps: 8, weightKg: null },
    ];
    for (const r of rows) {
      s = addCoachLogEntry(s, { athleteId: A, ...r }, { id: r.id, now: NOW }).store;
    }
    s = addCoachLogEntry(
      s,
      { athleteId: A, kind: 'bodyweight', weightKg: 82.5, date: '2026-11-04', note: 'утром' },
      { id: 'b1', now: NOW },
    ).store;
    s = addCoachLogEntry(
      s,
      { athleteId: 'a2', date: '2026-11-05', exercise: 'Присед', sets: 1, reps: 1, weightKg: 300 },
      { id: 'x1', now: NOW },
    ).store;
    return s;
  })();

  it('exerciseProgressSeries: лучший вес по датам, по возрастанию даты, без чужих и без веса', () => {
    const series = exerciseProgressSeries(store, A, 'присед');
    expect(series.map((p) => [p.date, p.weightKg, p.reps])).toEqual([
      ['2026-11-01', 110, 5],
      ['2026-11-05', 120, 5], // при равном весе — больше повторов (5×5, а не 1×1)
      ['2026-11-10', 100, 5],
    ]);
    expect(series[1].sets).toBe(5);
    expect(series[1].entryId).toBe('l4');
    // Записи без веса и вес тела в график не входят.
    expect(exerciseProgressSeries(store, A, 'Подтягивания')).toEqual([]);
    expect(exerciseProgressSeries(store, A, '')).toEqual([]);
  });

  it('allExercisePrs: по одному лучшему подходу на упражнение, без записей без веса', () => {
    const prs = allExercisePrs(store, A);
    expect(prs.map((p) => p.exercise)).toEqual(['Жим', 'Присед']);
    expect(prs.find((p) => p.exercise === 'Присед')?.best.weightKg).toBe(120);
    expect(prs.find((p) => p.exercise === 'Присед')?.best.entry.id).toBe('l4');
    expect(prs.find((p) => p.exercise === 'Присед')?.best.times).toBe(1);
    expect(prs.find((p) => p.exercise === 'Жим')?.best.weightKg).toBe(80);
  });

  it('csvEscape: запятая, кавычки и перевод строки', () => {
    expect(csvEscape('просто')).toBe('просто');
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('a"b')).toBe('"a""b"');
    expect(csvEscape('a\nb')).toBe('"a\nb"');
    expect(csvEscape(null)).toBe('');
  });

  it('csvEscape: формульная инъекция нейтрализуется, числа не меняются', () => {
    expect(csvEscape('=HYPERLINK("http://evil","x")')).toBe('"\'=HYPERLINK(""http://evil"",""x"")"');
    expect(csvEscape('=1+1')).toBe("'=1+1");
    expect(csvEscape('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
    expect(csvEscape('-2+3')).toBe("'-2+3");
    expect(csvEscape('@cmd')).toBe("'@cmd");
    // Числовые поля (включая отрицательные) остаются числами.
    expect(csvEscape(82.5)).toBe('82.5');
    expect(csvEscape(-5)).toBe('-5');
  });

  it('buildCoachLogCsv: колонки, хронология, вес тела отдельной колонкой, экранирование', () => {
    const csv = buildCoachLogCsv(store, A, 'Иван, М.');
    const lines = csv.split('\r\n');
    expect(COACH_LOG_CSV_HEADER.join(',')).toBe('date,athlete,exercise,weight,reps,rpe,bodyweight,notes');
    expect(lines[0]).toBe('date,athlete,exercise,weight,reps,rpe,bodyweight,notes');
    expect(lines[1]).toBe('2026-11-01,"Иван, М.",Присед,110,5,,,');
    expect(lines[2]).toBe('2026-11-02,"Иван, М.",Жим,80,5,,,"тяжело, ""почти"""');
    expect(lines[3]).toBe('2026-11-03,"Иван, М.",Подтягивания,,8,,,');
    expect(lines[4]).toBe('2026-11-04,"Иван, М.",,,,,82.5,утром');
    // Чужие записи в CSV не попадают.
    expect(csv).not.toContain('300');
    expect(csv.endsWith('\r\n')).toBe(true);
  });

  it('buildCoachLogCsv: формульная инъекция в athlete/exercise/notes нейтрализуется, числа не меняются', () => {
    let s = emptyCoachLog();
    s = addCoachLogEntry(
      s,
      {
        athleteId: A,
        date: '2026-11-01',
        exercise: '=HYPERLINK("http://evil","x")',
        sets: 3,
        reps: 5,
        weightKg: 100,
        note: '+SUM(A1:A2)',
      },
      { id: 'f1', now: NOW },
    ).store;
    const lines = buildCoachLogCsv(s, A, '@Иван').split('\r\n');
    expect(lines[1]).toBe(`2026-11-01,'@Иван,"'=HYPERLINK(""http://evil"",""x"")",100,5,,,'+SUM(A1:A2)`);
  });
});
