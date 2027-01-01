import { beforeEach, describe, expect, it } from 'vitest';
import {
  TP_AREA_IDS,
  TP_LOG_DISCLAIMER_RU,
  TP_LOG_KEY,
  TP_LOG_MAX_AREAS,
  TP_LOG_NOTE_MAX,
  buildTriggerPointExportJson,
  buildTriggerPointSummaryText,
  deleteTriggerPointEntry,
  loadTriggerPointLog,
  mostFrequentArea,
  saveTriggerPointEntry,
  triggerPointAreaStats,
  triggerPointEntryId,
  triggerPointTrend,
  triggerPointTrendFromEntries,
  validateTriggerPointEntry,
  type TriggerPointLogEntry,
} from '../trigger-point-log.engine';

beforeEach(() => {
  localStorage.clear();
});

function entry(partial: Partial<TriggerPointLogEntry>): TriggerPointLogEntry {
  return {
    id: partial.id || triggerPointEntryId(partial.date || '2027-01-01', partial.areas || ['neck']),
    date: partial.date || '2027-01-01',
    areas: partial.areas || ['neck'],
    pain: partial.pain ?? 5,
    muscleId: partial.muscleId,
    helped: partial.helped,
    note: partial.note,
    createdAt: '2027-01-01T00:00:00.000Z',
  };
}

describe('trigger-point-log — валидация', () => {
  it('принимает минимальную корректную запись', () => {
    const res = validateTriggerPointEntry({ date: '2027-01-02', areas: ['neck', 'shoulder'], pain: 4 });
    expect(res.ok).toBe(true);
    expect(res.entry?.id).toBe('2027-01-02|neck+shoulder');
    expect(res.entry?.areas).toEqual(['neck', 'shoulder']);
  });

  it('отклоняет неверную дату, пустые/лишние/неизвестные области', () => {
    expect(validateTriggerPointEntry({ date: '02.01.2027', areas: ['neck'], pain: 3 }).ok).toBe(false);
    expect(validateTriggerPointEntry({ date: '2027-01-02', areas: [], pain: 3 }).errors.join()).toContain(
      'хотя бы одну',
    );
    expect(
      validateTriggerPointEntry({ date: '2027-01-02', areas: ['neck', 'head', 'hip', 'knee'], pain: 3 }).errors.join(),
    ).toContain(String(TP_LOG_MAX_AREAS));
    const bad = validateTriggerPointEntry({ date: '2027-01-02', areas: ['neck', 'tail' as never], pain: 3 });
    expect(bad.ok).toBe(false);
    expect(bad.errors.join()).toContain('16 областей');
  });

  it('отклоняет нецелую/вне диапазона боль и длинную заметку', () => {
    expect(validateTriggerPointEntry({ date: '2027-01-02', areas: ['neck'], pain: 5.5 }).ok).toBe(false);
    expect(validateTriggerPointEntry({ date: '2027-01-02', areas: ['neck'], pain: 11 }).ok).toBe(false);
    expect(validateTriggerPointEntry({ date: '2027-01-02', areas: ['neck'], pain: -1 }).ok).toBe(false);
    const long = 'x'.repeat(TP_LOG_NOTE_MAX + 1);
    expect(
      validateTriggerPointEntry({ date: '2027-01-02', areas: ['neck'], pain: 3, note: long }).errors.join(),
    ).toContain(String(TP_LOG_NOTE_MAX));
  });

  it('чистит и дедуплицирует области, сохраняет helped/note/muscleId', () => {
    const res = validateTriggerPointEntry({
      date: '2027-01-02',
      areas: ['neck', 'neck', 'head'],
      pain: 6,
      muscleId: ' trapezius ',
      helped: ' массаж ',
      note: '  заметка ',
    });
    expect(res.ok).toBe(true);
    expect(res.entry).toMatchObject({
      areas: ['neck', 'head'],
      muscleId: 'trapezius',
      helped: 'массаж',
      note: 'заметка',
    });
    // пустые строки не попадают в запись
    const res2 = validateTriggerPointEntry({
      date: '2027-01-02',
      areas: ['neck'],
      pain: 1,
      muscleId: '   ',
      helped: '',
      note: '  ',
    });
    expect(res2.ok).toBe(true);
    expect(res2.entry?.muscleId).toBeUndefined();
    expect(res2.entry?.helped).toBeUndefined();
    expect(res2.entry?.note).toBeUndefined();
  });

  it('ид записи стабилен и не зависит от порядка областей', () => {
    expect(triggerPointEntryId('2027-01-02', ['shoulder', 'neck'])).toBe(
      triggerPointEntryId('2027-01-02', ['neck', 'shoulder']),
    );
    expect(triggerPointEntryId('2027-01-02', ['neck'], 'trapezius')).toContain('|trapezius');
  });
});

describe('trigger-point-log — хранение', () => {
  it('сохранение, сортировка по дате и чтение из localStorage', () => {
    saveTriggerPointEntry({ date: '2027-01-03', areas: ['neck'], pain: 5 });
    saveTriggerPointEntry({ date: '2027-01-01', areas: ['head'], pain: 2 });
    const list = loadTriggerPointLog();
    expect(list.map((e) => e.date)).toEqual(['2027-01-01', '2027-01-03']);
    expect(JSON.parse(localStorage.getItem(TP_LOG_KEY) || '[]')).toHaveLength(2);
  });

  it('upsert по id: повторная запись обновляет, createdAt сохраняется', () => {
    saveTriggerPointEntry({ date: '2027-01-02', areas: ['neck'], pain: 7, createdAt: '2027-01-02T10:00:00.000Z' });
    saveTriggerPointEntry({ date: '2027-01-02', areas: ['neck'], pain: 3 });
    const list = loadTriggerPointLog();
    expect(list).toHaveLength(1);
    expect(list[0].pain).toBe(3);
    expect(list[0].createdAt).toBe('2027-01-02T10:00:00.000Z');
  });

  it('невалидная запись не сохраняется', () => {
    saveTriggerPointEntry({ date: 'bad', areas: ['neck'], pain: 5 });
    expect(loadTriggerPointLog()).toEqual([]);
  });

  it('повреждённый JSON и не-массив в хранилище → пустой лог', () => {
    localStorage.setItem(TP_LOG_KEY, '{oops');
    expect(loadTriggerPointLog()).toEqual([]);
    localStorage.setItem(TP_LOG_KEY, '{"a":1}');
    expect(loadTriggerPointLog()).toEqual([]);
  });

  it('невалидные элементы внутри массива пропускаются', () => {
    localStorage.setItem(
      TP_LOG_KEY,
      JSON.stringify([
        { date: '2027-01-02', areas: ['neck'], pain: 4 },
        { date: 'bad', areas: ['neck'], pain: 1 },
        null,
      ]),
    );
    expect(loadTriggerPointLog()).toHaveLength(1);
  });

  it('удаление записи', () => {
    saveTriggerPointEntry({ date: '2027-01-02', areas: ['neck'], pain: 4 });
    saveTriggerPointEntry({ date: '2027-01-03', areas: ['neck'], pain: 4 });
    const id = triggerPointEntryId('2027-01-02', ['neck']);
    const rest = deleteTriggerPointEntry(id);
    expect(rest.map((e) => e.date)).toEqual(['2027-01-03']);
    expect(loadTriggerPointLog()).toHaveLength(1);
  });
});

describe('trigger-point-log — тренд, статистика, экспорт', () => {
  const entries: TriggerPointLogEntry[] = [
    entry({ date: '2027-01-01', pain: 8 }),
    entry({ date: '2027-01-04', pain: 6, areas: ['head'] }),
    entry({ date: '2027-01-08', pain: 5 }),
    entry({ date: '2027-01-11', pain: 3, areas: ['shoulder'] }),
  ];

  it('тренд: последняя боль, Δ7, средняя 7 дн., улучшение', () => {
    const tr = triggerPointTrendFromEntries(entries, 14, '2027-01-12');
    expect(tr.points.map((p) => p.date)).toEqual(['2027-01-01', '2027-01-04', '2027-01-08', '2027-01-11']);
    expect(tr.latestPain).toBe(3);
    expect(tr.latestDate).toBe('2027-01-11');
    // ближайшая к 2027-01-04 запись — 2027-01-04 (6) → Δ = 3 − 6 = −3
    expect(tr.delta7).toBe(-3);
    expect(tr.avg7).toBe(4); // 6,5,3 → 14/3 = 4.7? нет: окно с 2027-01-06: записи 08 (5) и 11 (3) → 4
    expect(tr.direction).toBe('improving');
  });

  it('нет данных в окне → no_data; одна запись → stable, Δ7 = null', () => {
    expect(triggerPointTrendFromEntries([], 14, '2027-01-12').direction).toBe('no_data');
    const one = triggerPointTrendFromEntries([entry({ date: '2027-01-11', pain: 4 })], 14, '2027-01-12');
    expect(one.direction).toBe('stable');
    expect(one.delta7).toBeNull();
    expect(one.avg7).toBe(4);
  });

  it('ухудшение и стабильность', () => {
    const worse = triggerPointTrendFromEntries(
      [entry({ date: '2027-01-01', pain: 2 }), entry({ date: '2027-01-10', pain: 6 })],
      14,
      '2027-01-12',
    );
    expect(worse.direction).toBe('worsening');
    expect(worse.delta7).toBe(4);
    const stable = triggerPointTrendFromEntries(
      [entry({ date: '2027-01-01', pain: 4 }), entry({ date: '2027-01-10', pain: 4 })],
      14,
      '2027-01-12',
    );
    expect(stable.direction).toBe('stable');
  });

  it('усредняет несколько записей за один день', () => {
    const tr = triggerPointTrendFromEntries(
      [
        entry({ date: '2027-01-10', areas: ['neck'], pain: 2 }),
        entry({ date: '2027-01-10', areas: ['head'], pain: 6 }),
      ],
      14,
      '2027-01-12',
    );
    expect(tr.points).toHaveLength(1);
    expect(tr.points[0].pain).toBe(4);
    expect(tr.points[0].entries).toBe(2);
  });

  it('triggerPointTrend читает storage и уважает окно', () => {
    localStorage.setItem(
      TP_LOG_KEY,
      JSON.stringify([entry({ date: '2027-01-05', pain: 7 }), entry({ date: '2026-11-01', pain: 9 })]),
    );
    const tr = triggerPointTrend(14, '2027-01-12');
    expect(tr.points.map((p) => p.date)).toEqual(['2027-01-05']);
  });

  it('статистика по областям и частая область', () => {
    const stats = triggerPointAreaStats([
      entry({ date: '2027-01-01', areas: ['neck', 'head'], pain: 8 }),
      entry({ date: '2027-01-03', areas: ['neck'], pain: 4 }),
      entry({ date: '2027-01-05', areas: ['neck'], pain: 6 }),
      entry({ date: '2027-01-06', areas: ['head'], pain: 2 }),
    ]);
    expect(stats[0]).toMatchObject({ area: 'neck', count: 3, lastDate: '2027-01-05', avgPain: 6, maxPain: 8 });
    expect(stats[1]).toMatchObject({ area: 'head', count: 2, avgPain: 5, maxPain: 8 });
    expect(mostFrequentArea(loadTriggerPointLog())).toBeNull();
    expect(mostFrequentArea([entry({ date: '2027-01-01', areas: ['knee'], pain: 3 })])?.area).toBe('knee');
  });

  it('экспорт JSON: версия, дисклеймер, отсортированные записи', () => {
    const json = buildTriggerPointExportJson(
      [entry({ date: '2027-01-03', pain: 5 }), entry({ date: '2027-01-01', pain: 2 })],
      '2027-01-12T00:00:00.000Z',
    );
    const parsed = JSON.parse(json);
    expect(parsed.version).toBe(1);
    expect(parsed.exportedAt).toBe('2027-01-12T00:00:00.000Z');
    expect(parsed.disclaimer).toBe(TP_LOG_DISCLAIMER_RU);
    expect(parsed.entries.map((e: TriggerPointLogEntry) => e.date)).toEqual(['2027-01-01', '2027-01-03']);
  });

  it('текстовая сводка: дисклеймер, период, частые области, записи; пусто → «Записей пока нет»', () => {
    const text = buildTriggerPointSummaryText(entries, {
      muscleName: (id) => (id === 'trapezius' ? 'Трапециевидная мышца' : undefined),
      now: '2027-01-12',
    });
    expect(text).toContain(TP_LOG_DISCLAIMER_RU);
    expect(text).toContain('Период: 2027-01-01 — 2027-01-11');
    expect(text).toContain('Частые области:');
    expect(text).toContain('Тренд 14 дн.');
    expect(text).toContain('Последние записи:');
    expect(text).toContain('Обсудите эти записи с врачом');
    const empty = buildTriggerPointSummaryText([], { now: '2027-01-12' });
    expect(empty).toContain('Записей пока нет');
    expect(empty).toContain(TP_LOG_DISCLAIMER_RU);
  });

  it('подпись мышцы в сводке берётся из muscleName (иначе id)', () => {
    const withMuscle = entry({ date: '2027-01-09', muscleId: 'trapezius', helped: 'массаж', note: 'легче' });
    const text = buildTriggerPointSummaryText([withMuscle], { muscleName: () => 'Трапециевидная мышца' });
    expect(text).toContain('мышца: Трапециевидная мышца');
    expect(text).toContain('помогло: массаж');
    expect(text).toContain('заметка: легче');
    const fallback = buildTriggerPointSummaryText([withMuscle]);
    expect(fallback).toContain('мышца: trapezius');
  });

  it('TP_AREA_IDS — 16 областей без дублей', () => {
    expect(TP_AREA_IDS).toHaveLength(16);
    expect(new Set(TP_AREA_IDS).size).toBe(16);
  });
});
