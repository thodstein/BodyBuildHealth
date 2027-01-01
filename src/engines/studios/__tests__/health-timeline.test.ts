/**
 * health-timeline.test.ts — HS-2/D1–D3: единый таймлайн, сравнение периодов,
 * отчёт за 30/90 (структура, HTML/CSV/текст), сбор входа из localStorage.
 * Все даты фиксированные — детерминированно.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  HEALTH_LAB_STATUS_LABELS,
  HEALTH_METRIC_DIRECTION_LABELS,
  HEALTH_TIMELINE_KIND_LABELS,
  buildHealthPeriodReport,
  buildHealthPeriodReportCsv,
  buildHealthTimeline,
  collectHealthTimelineInput,
  collectLabOutMarkers,
  compareHealthPeriods,
  escapeHealthReportHtml,
  healthMetricDirectionLabel,
  healthPeriodReportCsvRows,
  healthReportFileBase,
  normalizeWeightPoints,
  renderHealthPeriodReportHtml,
  renderHealthPeriodReportText,
  type HealthTimelineInput,
} from '../health-timeline.engine';
import { shiftIsoDate } from '../../../core/local-date';
import type { LabPoint } from '../../../core/types';
import type { UnifiedHealthEntry } from '../../health-diary.engine';
import type { HealthAnnotation } from '../health-annotations';
import type { PreventionItem } from '../prevention-due.engine';

function lab(over: Partial<LabPoint> & { date: string; code: string; value: number }): LabPoint {
  return {
    id: `${over.code}-${over.date}`,
    name: over.code,
    unit: '',
    phase: 'baseline',
    ...over,
  };
}

function entry(date: string, over: Partial<UnifiedHealthEntry> = {}): UnifiedHealthEntry {
  return {
    id: `e-${date}`,
    date,
    pain: null,
    symptoms: [],
    neuro: null,
    acne: null,
    hemato: null,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
    ...over,
  };
}

const NOW = new Date('2027-01-15T12:00:00');

const PREVENTION: PreventionItem[] = [
  {
    id: 'labs:baseline:hepatic',
    title: 'Досдать: Печень',
    state: 'overdue',
    dueDate: '2027-01-08',
    detail: '2 марк. вне последнего бланка',
    source: 'labs',
  },
  {
    id: 'retest:panel',
    title: 'Пересдача панели анализов',
    state: 'soon',
    dueDate: '2027-02-05',
    detail: 'Последний бланк: 2027-01-10',
    source: 'retest',
  },
  {
    id: 'labs:baseline:renal',
    title: 'Досдать: Почки',
    state: 'planned',
    dueDate: '2027-03-01',
    detail: 'план',
    source: 'labs',
  },
];

const ANNOTATIONS: HealthAnnotation[] = [
  { id: 'a1', date: '2027-01-05', kind: 'course', label: 'Старт курса: test_enan' },
  { id: 'a2', date: '2027-01-12', kind: 'symptom', label: 'Симптомы: 1' },
];

function baseInput(over: Partial<HealthTimelineInput> = {}): HealthTimelineInput {
  return {
    now: NOW,
    labs: [
      lab({ code: 'ALT', name: 'АЛТ', value: 80, date: '2027-01-10' }),
      lab({ code: 'HEMOGLOBIN', name: 'Гемоглобин', value: 150, date: '2027-01-10' }),
    ],
    entries: [
      entry('2027-01-12', {
        pain: { zones: { knees: 6, lower_back: 4 }, totalScore: 10 },
        symptoms: [{ id: 's1', name: 'Головная боль', severity: 3 }],
      }),
      entry('2026-11-01', { symptoms: [{ id: 's2', name: 'Тошнота', severity: 2 }] }),
      entry('2027-01-14'),
    ],
    annotations: ANNOTATIONS,
    weightLog: [
      { date: '2027-01-02', weight: 82.5 },
      { date: '2027-01-13', weight: 83.1 },
      { date: 'bad', weight: 80 },
    ],
    prevention: PREVENTION,
    ...over,
  };
}

describe('health-timeline — D1 единый таймлайн', () => {
  it('объединяет анализы, дневник, вес, аннотации и профилактику; сортировка по дате desc', () => {
    const events = buildHealthTimeline(baseInput());
    const kinds = new Set(events.map((e) => e.kind));
    expect([...kinds].sort()).toEqual(['annotation', 'lab', 'prevention', 'symptom', 'weight']);
    // новые сверху
    for (let i = 1; i < events.length; i += 1) {
      expect(events[i - 1].date >= events[i].date).toBe(true);
    }
    // первый — профилактика «скоро» с датой «сегодня» (2027-01-15)
    expect(events[0].kind).toBe('prevention');
    expect(events[0].date).toBe('2027-01-15');
    expect(events[0].tone).toBe('signal');

    // анализы: ALT вне нормы (high), HGB в норме; событие одно на дату
    const labEv = events.find((e) => e.kind === 'lab')!;
    expect(labEv.date).toBe('2027-01-10');
    expect(labEv.title).toContain('вне нормы');
    expect(labEv.detail).toContain('ALT');
    expect(labEv.detail).toContain('выше нормы');
    expect(labEv.tone).toBe('warn');
    expect(labEv.source).toContain('labs_log');

    // дневник: боль 6/10 (максимум по зонам) + симптом
    const symEv = events.find((e) => e.id === 'symptom:2027-01-12')!;
    expect(symEv.title).toContain('Боль 6/10');
    expect(symEv.title).toContain('симптомов 1');
    expect(symEv.detail).toContain('Колено слева');
    expect(symEv.detail).toContain('Головная боль 3/5');
    expect(symEv.tone).toBe('warn');
    // пустой день дневника события не создаёт
    expect(events.some((e) => e.id === 'symptom:2027-01-14')).toBe(false);
    // старый день симптомов (2026-11-01) — в режиме «всё»
    expect(events.some((e) => e.id === 'symptom:2026-11-01')).toBe(true);

    // вес: дельта к прошлой точке
    const w2 = events.find((e) => e.id === 'weight:2027-01-13')!;
    expect(w2.title).toBe('Вес: 83.1 кг');
    expect(w2.detail).toContain('+0.6 кг');
    expect(w2.tone).toBe('neutral');
    const w1 = events.find((e) => e.id === 'weight:2027-01-02')!;
    expect(w1.detail).toContain('Первая точка веса');

    // аннотация курса есть, symptom-аннотация не дублирует дневник
    const annEv = events.find((e) => e.kind === 'annotation')!;
    expect(annEv.id).toBe('annotation:a1');
    expect(annEv.title).toBe('Старт курса: test_enan');
    expect(events.some((e) => e.id === 'annotation:a2')).toBe(false);

    // профилактика агрегируется по состоянию: overdue — на дату срока, planned не попадает
    const overdue = events.find((e) => e.id === 'prevention:overdue')!;
    expect(overdue.date).toBe('2027-01-08');
    expect(overdue.tone).toBe('danger');
    expect(overdue.title).toContain('просрочено 1 пункт');
    expect(overdue.detail).toContain('Досдать: Печень');
    const soon = events.find((e) => e.id === 'prevention:soon')!;
    expect(soon.date).toBe('2027-01-15');
    expect(soon.tone).toBe('signal');
    expect(soon.detail).toContain('срок 2027-02-05');
    expect(events.filter((e) => e.kind === 'prevention').length).toBe(2); // planned не попадает
  });

  it('фильтры диапазона 7/30/90/всё и вида события', () => {
    const input = baseInput();
    // 7 дней: 2027-01-09..2027-01-15 → lab, symptom(12), weight(13), prevention(15)
    const w7 = buildHealthTimeline(input, { rangeDays: 7 });
    expect(w7.every((e) => e.date >= '2027-01-09' && e.date <= '2027-01-15')).toBe(true);
    expect(w7.map((e) => e.kind).sort()).toEqual(['lab', 'prevention', 'symptom', 'weight']);
    // 30 дней: 2026-12-17..2027-01-15 → добавляет аннотацию (01-05), вес (01-02), overdue (01-08)
    const w30 = buildHealthTimeline(input, { rangeDays: 30 });
    expect(w30.every((e) => e.date >= '2026-12-17')).toBe(true);
    expect(w30.some((e) => e.id === 'annotation:a1')).toBe(true);
    expect(w30.some((e) => e.id === 'symptom:2026-11-01')).toBe(false);
    // 90 дней включает старый симптом
    const w90 = buildHealthTimeline(input, { rangeDays: 90 });
    expect(w90.some((e) => e.id === 'symptom:2026-11-01')).toBe(true);
    // всё — без ограничения окна (включает и 90+ дней)
    const all = buildHealthTimeline(input, { rangeDays: 'all' });
    expect(all.length).toBe(w90.length);
    // фильтр вида
    const onlyLabs = buildHealthTimeline(input, { rangeDays: 'all', kinds: ['lab'] });
    expect(onlyLabs.length).toBe(1);
    expect(onlyLabs[0].kind).toBe('lab');
    const onlyWeight = buildHealthTimeline(input, { kinds: ['weight'] });
    expect(onlyWeight.map((e) => e.id)).toEqual(['weight:2027-01-13', 'weight:2027-01-02']);
    // пустой список видов → ни одного события
    expect(buildHealthTimeline(input, { kinds: [] })).toEqual([]);
  });

  it('пустой вход → пустой таймлайн; справочники подписей заполнены', () => {
    expect(buildHealthTimeline({ now: NOW })).toEqual([]);
    expect(buildHealthTimeline({ now: NOW, labs: [], entries: [], weightLog: [], annotations: [] })).toEqual([]);
    expect(
      buildHealthTimeline({ now: NOW, labs: [], entries: [], weightLog: [], annotations: [], prevention: [] }),
    ).toEqual([]);
    expect(HEALTH_TIMELINE_KIND_LABELS.lab).toBe('Анализы');
    expect(HEALTH_TIMELINE_KIND_LABELS.symptom).toBe('Симптомы');
    expect(HEALTH_TIMELINE_KIND_LABELS.weight).toBe('Вес');
    expect(HEALTH_TIMELINE_KIND_LABELS.annotation).toBe('Аннотации');
    expect(HEALTH_TIMELINE_KIND_LABELS.prevention).toBe('Профилактика');
  });

  it('аннотации строятся через health-annotations (курс/инъекции/БАД/ПКТ), симптом — из дневника', () => {
    const events = buildHealthTimeline({
      now: NOW,
      course: [{ id: 'c1', substanceId: 'test_enan', startDate: '2027-01-04' } as never],
      injections: [{ date: '2027-01-06', substance: 'test_enan', dose: '250' }],
      supportDiary: [{ date: '2027-01-03', substances: { creatine: { taken: true } } }],
      pctStartDate: '2027-01-08',
      entries: [entry('2027-01-07', { symptoms: [{ id: 's', name: 'Тошнота', severity: 2 }] })],
      labs: [],
      prevention: [],
      weightLog: [],
    });
    const ann = events.filter((e) => e.kind === 'annotation');
    expect(ann.length).toBe(4);
    expect(ann.some((e) => e.title.includes('Старт курса'))).toBe(true);
    expect(ann.some((e) => e.title.includes('Инъекции'))).toBe(true);
    expect(ann.some((e) => e.title.includes('БАД: creatine'))).toBe(true);
    expect(ann.some((e) => e.title === 'Старт ПКТ')).toBe(true);
    // симптом из дневника — ровно одно событие
    const sym = events.filter((e) => e.kind === 'symptom');
    expect(sym.length).toBe(1);
    expect(sym[0].id).toBe('symptom:2027-01-07');
  });

  it('профилактика по умолчанию строится prevention-due при наличии данных (без анализов — просрочено)', () => {
    const events = buildHealthTimeline({
      now: NOW,
      labs: [],
      entries: [entry('2027-01-12', { symptoms: [{ id: 's', name: 'Слабость', severity: 2 }] })],
      annotations: [],
      weightLog: [],
    });
    const prev = events.filter((e) => e.kind === 'prevention');
    expect(prev.length).toBe(1);
    expect(prev[0].id).toBe('prevention:overdue');
    expect(prev[0].tone).toBe('danger');
    expect(prev[0].date).toBe('2027-01-15');
    expect(prev[0].title).toContain('просрочено');
    expect(prev[0].title).toContain('пунктов');
  });

  it('collectLabOutMarkers: разбор по датам + фолбэк на референсы бланка/isAbnormal', () => {
    const labs: LabPoint[] = [
      lab({ code: 'ALT', name: 'АЛТ', value: 80, date: '2027-01-10' }),
      lab({ code: 'HEMOGLOBIN', name: 'Гемоглобин', value: 150, date: '2027-01-10' }),
      // вне REFERENCE_RANGES: используется референс бланка
      lab({ code: 'URINE_GLUC', name: 'Глюкоза мочи', value: 2, refLow: 0, refHigh: 1, date: '2027-01-10' }),
      // флаг isAbnormal без референсов
      lab({ code: 'MYSTERY_MARKER', name: 'Маркер', value: 5, isAbnormal: true, date: '2027-01-10' }),
      // второй бланк: всё в норме
      lab({ code: 'ALT', name: 'АЛТ', value: 25, date: '2027-01-01' }),
    ];
    const out = collectLabOutMarkers(labs, 'male');
    const jan10 = out.filter((m) => m.date === '2027-01-10').map((m) => `${m.code}:${m.status}`);
    expect(jan10).toEqual(expect.arrayContaining(['ALT:high', 'URINE_GLUC:high', 'MYSTERY_MARKER:abnormal']));
    expect(out.some((m) => m.date === '2027-01-01')).toBe(false);
    expect(out.find((m) => m.code === 'ALT')!.value).toBe(80);
    expect(out.find((m) => m.code === 'URINE_GLUC')!.status).toBe('high');
    expect(out.find((m) => m.code === 'MYSTERY_MARKER')!.status).toBe('abnormal');
    expect(HEALTH_LAB_STATUS_LABELS.critical_high).toBe('критически высоко');
  });

  it('normalizeWeightPoints: валидные даты/вес, одна точка на дату, сортировка по возрастанию', () => {
    expect(
      normalizeWeightPoints([
        { date: '2027-01-02', weight: 82.5 },
        { date: '2026-12-31', weight: 81 },
        { date: '2027-01-02', weight: 82.8 },
        { date: 'bad', weight: 80 },
        { date: '2027-01-03', weight: 0 },
      ]),
    ).toEqual([
      { date: '2026-12-31', weight: 81 },
      { date: '2027-01-02', weight: 82.8 },
    ]);
    expect(normalizeWeightPoints(null)).toEqual([]);
  });
});

describe('health-timeline — collectHealthTimelineInput (localStorage)', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    localStorage.clear();
  });

  it('читает дневник, вес, сон, носимые и дневник поддержки; строит аннотации', () => {
    localStorage.setItem(
      'he_health_diary',
      JSON.stringify([
        entry('2027-01-12', { pain: { zones: { neck: 5 }, totalScore: 5 } }),
        { ...entry('2027-01-13'), symptoms: [{ id: 's', name: 'Слабость', severity: 2 }] },
      ]),
    );
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2027-01-02', weight: 82 }]));
    localStorage.setItem('he_sleep_diary', JSON.stringify([{ date: '2027-01-02', hours: 7.5 }]));
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([{ date: '2027-01-03', substances: { creatine: { taken: true } } }]),
    );
    localStorage.setItem(
      'he_wearable_history_v1',
      JSON.stringify([{ date: '2027-01-02', morningHRV: 55, steps: 8000, sleepHours: 7 }]),
    );
    localStorage.setItem('he_injection_diary', '{bad json');
    const input = collectHealthTimelineInput({ labs: [], course: [], now: NOW });
    expect(input.entries?.length).toBe(2);
    expect(input.weightLog).toEqual([{ date: '2027-01-02', weight: 82 }]);
    expect(input.sleepLog).toEqual([{ date: '2027-01-02', hours: 7.5 }]);
    expect(input.wearable?.length).toBe(1);
    expect(input.annotations?.some((a) => a.kind === 'supp_start' && a.label.includes('creatine'))).toBe(true);
    expect(input.sex).toBe('male');
    expect(input.now).toBe(NOW);
    expect(input.labs).toEqual([]);
    expect(input.course).toEqual([]);
  });

  it('битый localStorage не ломает сбор (пустые массивы)', () => {
    localStorage.setItem('he_weight_log', '{broken');
    localStorage.setItem('he_sleep_diary', '"not-an-array"');
    localStorage.setItem('he_support_diary', '[bad');
    localStorage.setItem('he_health_diary', '{broken');
    const input = collectHealthTimelineInput({ now: NOW });
    expect(input.weightLog).toEqual([]);
    expect(input.sleepLog).toEqual([]);
    expect(input.supportDiary).toEqual([]);
    expect(Array.isArray(input.entries)).toBe(true);
  });
});

describe('health-timeline — D2 сравнение периодов', () => {
  const input: HealthTimelineInput = {
    now: NOW,
    sex: 'male',
    weightLog: [
      { date: '2027-01-02', weight: 80 },
      { date: '2027-01-10', weight: 82 },
      { date: '2027-01-12', weight: 84 },
      { date: '2027-01-20', weight: 86 },
    ],
    entries: [
      entry('2027-01-02', { pain: { zones: { knees: 6 }, totalScore: 6 } }),
      entry('2027-01-03', { pain: { zones: { neck: 4 }, totalScore: 4 } }),
      entry('2027-01-04', { symptoms: [{ id: 's', name: 'Головная боль', severity: 2 }] }),
      entry('2027-01-12', { pain: { zones: { knees: 2 }, totalScore: 2 } }),
      entry('2027-01-13'),
    ],
    labs: [
      lab({ code: 'ALT', name: 'АЛТ', value: 80, date: '2027-01-05' }),
      lab({ code: 'HEMOGLOBIN', name: 'Гемоглобин', value: 150, date: '2027-01-05' }),
      lab({ code: 'ALT', name: 'АЛТ', value: 30, date: '2027-01-15' }),
      lab({ code: 'HEMOGLOBIN', name: 'Гемоглобин', value: 150, date: '2027-01-15' }),
    ],
    wearable: [
      { date: '2027-01-02', morningHRV: 50, steps: 6000, sleepHours: 7 },
      { date: '2027-01-03', morningHRV: 52, steps: 8000, sleepHours: 7 },
      { date: '2027-01-12', morningHRV: 60, steps: 10000, sleepHours: 8 },
      { date: '2027-01-13', morningHRV: 64, steps: 12000, sleepHours: 8 },
    ],
    sleepLog: [{ date: '2027-01-03', hours: 5 }],
  };
  const opts = { aFrom: '2027-01-01', aTo: '2027-01-10', bFrom: '2027-01-11', bTo: '2027-01-20' };

  it('считает метрики, дельты, проценты и направление по правилам', () => {
    const cmp = compareHealthPeriods(input, opts);
    expect(cmp.a).toEqual({ from: '2027-01-01', to: '2027-01-10', days: 10 });
    expect(cmp.b).toEqual({ from: '2027-01-11', to: '2027-01-20', days: 10 });
    expect(cmp.metrics.map((m) => m.id)).toEqual([
      'weight_avg',
      'weight_last',
      'pain_avg',
      'symptom_days',
      'labs_out',
      'hrv_avg',
      'sleep_avg',
      'steps_avg',
    ]);
    const by = Object.fromEntries(cmp.metrics.map((m) => [m.id, m]));

    // вес: средний 81 → 85; последний 82 → 86; направление нейтрально flat
    expect(by.weight_avg).toMatchObject({
      a: 81,
      b: 85,
      delta: 4,
      deltaPct: 4.9,
      direction: 'flat',
      betterWhen: 'neutral',
    });
    expect(by.weight_last).toMatchObject({ a: 82, b: 86, delta: 4, direction: 'flat' });
    // боль: (6+4)/2=5 → 2; меньше = лучше
    expect(by.pain_avg).toMatchObject({ a: 5, b: 2, delta: -3, deltaPct: -60, direction: 'better' });
    // дни с симптомами: 1 → 0; меньше = лучше
    expect(by.symptom_days).toMatchObject({ a: 1, b: 0, delta: -1, deltaPct: -100, direction: 'better' });
    // маркеры вне нормы (последний бланк): 1 → 0
    expect(by.labs_out).toMatchObject({ a: 1, b: 0, delta: -1, direction: 'better' });
    // HRV: (50+52)/2=51 → (60+64)/2=62; больше = лучше
    expect(by.hrv_avg).toMatchObject({ a: 51, b: 62, delta: 11, direction: 'better' });
    // сон: дневник сна (5ч на 01-03) перекрывает носимые → (7+5)/2=6 → 8
    expect(by.sleep_avg).toMatchObject({ a: 6, b: 8, delta: 2, direction: 'better' });
    // шаги: 7000 → 11000
    expect(by.steps_avg).toMatchObject({ a: 7000, b: 11000, delta: 4000, direction: 'better' });

    // подписи направлений
    expect(healthMetricDirectionLabel(by.weight_avg)).toBe('без оценки');
    expect(healthMetricDirectionLabel(by.pain_avg)).toBe('лучше');
    expect(HEALTH_METRIC_DIRECTION_LABELS.nodata).toBe('нет данных');
  });

  it('нет данных → nodata (не 0); частичные данные → delta null; bad/перевёрнутый диапазон', () => {
    const empty = compareHealthPeriods({ now: NOW, labs: [], entries: [], weightLog: [], wearable: [] }, opts);
    expect(
      empty.metrics.every((m) => m.direction === 'nodata' && m.a === null && m.b === null && m.delta === null),
    ).toBe(true);
    // только вес в A
    const oneSide = compareHealthPeriods({ now: NOW, weightLog: [{ date: '2027-01-02', weight: 80 }] }, opts);
    const w = oneSide.metrics.find((m) => m.id === 'weight_avg')!;
    expect(w).toMatchObject({ a: 80, b: null, delta: null, deltaPct: null, direction: 'nodata' });
    // пустой диапазон дат → nodata и days=0
    const bad = compareHealthPeriods(input, { aFrom: '', aTo: '2027-01-10', bFrom: '2027-01-11', bTo: '2027-01-20' });
    expect(bad.a.days).toBe(0);
    expect(bad.metrics.every((m) => m.direction === 'nodata')).toBe(true);
    // перевёрнутые даты нормализуются
    const swapped = compareHealthPeriods(input, {
      aFrom: '2027-01-10',
      aTo: '2027-01-01',
      bFrom: '2027-01-11',
      bTo: '2027-01-20',
    });
    expect(swapped.a).toEqual({ from: '2027-01-01', to: '2027-01-10', days: 10 });
    expect(swapped.metrics.find((m) => m.id === 'pain_avg')!.a).toBe(5);
  });
});

describe('health-timeline — D3 отчёт за 30/90', () => {
  function reportInput(over: Partial<HealthTimelineInput> = {}): HealthTimelineInput {
    return {
      now: NOW,
      sex: 'male',
      labs: [
        lab({ code: 'ALT', name: 'АЛТ', value: 80, date: '2027-01-10' }),
        lab({ code: 'HEMOGLOBIN', name: 'Гемоглобин', value: 150, date: '2027-01-10' }),
      ],
      entries: [
        entry('2027-01-12', {
          pain: { zones: { knees: 6, lower_back: 4 }, totalScore: 10 },
          symptoms: [{ id: 's1', name: 'Головная боль', severity: 3 }],
        }),
        entry('2027-01-13', { pain: { zones: { neck: 3 }, totalScore: 3 } }),
      ],
      weightLog: [
        { date: '2026-12-01', weight: 80 },
        { date: '2027-01-02', weight: 82 },
        { date: '2027-01-13', weight: 83 },
      ],
      wearable: [{ date: '2027-01-12', morningHRV: 60, steps: 9000, sleepHours: 7.5 }],
      prevention: PREVENTION,
      annotations: [],
      ...over,
    };
  }

  it('структура отчёта за 30 дней: период, счётчики, метрики, топ-3, анализы, зоны, профилактика, выводы', () => {
    const report = buildHealthPeriodReport(reportInput(), 30);
    expect(report.schema).toBe('he.health.period-report.v1');
    expect(report.days).toBe(30);
    expect(report.from).toBe(shiftIsoDate('2027-01-15', -29));
    expect(report.to).toBe('2027-01-15');
    expect(report.previousFrom).toBe(shiftIsoDate(report.from, -30));
    expect(report.previousTo).toBe(shiftIsoDate(report.from, -1));
    expect(report.generatedAt).toBe(NOW.toISOString());

    expect(report.counts.painDays).toBe(2);
    expect(report.counts.symptomDays).toBe(1);
    expect(report.counts.diaryDays).toBe(2);
    expect(report.counts.weightPoints).toBe(2);
    expect(report.counts.labVisits).toBe(1);
    expect(report.counts.labsOut).toBe(1);
    expect(report.counts.episodes).toBe(1);
    expect(report.counts.preventionOverdue).toBe(1);
    expect(report.counts.events).toBeGreaterThan(0);

    expect(report.metrics.length).toBe(8);
    // топ-3 изменения: вес (средний 80 → 82.5, последний 80 → 83) — единственные с данными в обоих периодах
    expect(report.topChanges.length).toBe(2);
    expect(report.topChanges[0].id).toBe('weight_last'); // +3.8% больше, чем +3.1% среднего
    expect(report.topChanges[1].id).toBe('weight_avg');
    expect(report.topChanges[0].direction).toBe('flat');

    expect(report.labsOut.length).toBe(1);
    expect(report.labsOut[0]).toMatchObject({
      date: '2027-01-10',
      code: 'ALT',
      name: 'АЛТ',
      status: 'high',
      statusLabel: 'выше нормы',
    });

    // зоны: knees → knee_l/knee_r (пик 6), lower_back 4, neck 3
    expect(report.topPainZones.length).toBe(4);
    expect(report.topPainZones[0].peak).toBe(6);
    expect(report.topPainZones.some((z) => z.zone === 'lower_back' && z.label === 'Поясница' && z.peak === 4)).toBe(
      true,
    );
    expect(report.topPainZones.some((z) => z.zone === 'neck' && z.label === 'Шея' && z.peak === 3)).toBe(true);

    expect(report.prevention.length).toBe(3);
    expect(report.prevention[0]).toMatchObject({
      id: 'labs:baseline:hepatic',
      state: 'overdue',
      stateLabel: 'Просрочено',
    });

    expect(report.conclusions.length).toBeGreaterThanOrEqual(3);
    expect(report.conclusions.length).toBeLessThanOrEqual(5);
    const joined = report.conclusions.join('\n');
    expect(joined).toContain('Анализы: вне нормы 1 маркер');
    expect(joined).toContain('ALT');
    expect(joined).toContain('Боль: 2 дня с болью');
    expect(joined).toContain('Симптомы: 1 день с симптомами');
    expect(joined).toContain('Вес:');
    expect(joined).toContain('Итого за 30 дн.');
  });

  it('отчёт за 90 дней: границы периода и прошлого окна', () => {
    const report = buildHealthPeriodReport(reportInput(), 90);
    expect(report.days).toBe(90);
    expect(report.from).toBe(shiftIsoDate('2027-01-15', -89));
    expect(report.to).toBe('2027-01-15');
    expect(report.previousFrom).toBe(shiftIsoDate(report.from, -90));
    expect(report.previousTo).toBe(shiftIsoDate(report.from, -1));
    // вес за 90 дней включает точку 2026-12-01 → средний (80+82+83)/3 = 81.7
    const weight = report.metrics.find((m) => m.id === 'weight_avg')!;
    expect(weight.b).toBe(81.7);
    expect(report.counts.weightPoints).toBe(3);
    // неизвестное значение days нормализуется к 30
    expect(buildHealthPeriodReport(reportInput(), 45 as never).days).toBe(30);
  });

  it('пустые данные: нули счётчиков, nodata-метрики, 3–5 честных выводов', () => {
    const report = buildHealthPeriodReport({ now: NOW, prevention: [] }, 30);
    expect(report.counts.events).toBe(0);
    expect(report.counts.painDays).toBe(0);
    expect(report.counts.symptomDays).toBe(0);
    expect(report.counts.labsOut).toBe(0);
    expect(report.counts.weightPoints).toBe(0);
    expect(report.counts.episodes).toBe(0);
    expect(report.counts.preventionOverdue).toBe(0);
    expect(report.metrics.every((m) => m.direction === 'nodata' && m.a === null && m.b === null)).toBe(true);
    expect(report.topChanges).toEqual([]);
    expect(report.labsOut).toEqual([]);
    expect(report.topPainZones).toEqual([]);
    expect(report.prevention).toEqual([]);
    expect(report.conclusions.length).toBeGreaterThanOrEqual(3);
    expect(report.conclusions.length).toBeLessThanOrEqual(5);
    expect(report.conclusions[0]).toContain('Анализов за период нет');
    expect(report.conclusions[1]).toContain('дней с болью за период не отмечено');
    expect(report.conclusions[2]).toContain('Дневник здоровья за период пуст');
  });

  it('без prevention-входа профилактика строится из prevention-due при наличии данных', () => {
    const report = buildHealthPeriodReport(
      {
        now: NOW,
        labs: [],
        entries: [entry('2027-01-12', { symptoms: [{ id: 's', name: 'Слабость', severity: 2 }] })],
      },
      30,
    );
    expect(report.prevention.length).toBeGreaterThan(0);
    expect(report.counts.preventionOverdue).toBeGreaterThan(0);
    // на полностью пустом профиле профилактика не выдумывается
    expect(buildHealthPeriodReport({ now: NOW, labs: [] }, 30).prevention).toEqual([]);
  });

  it('renderHealthPeriodReportHtml: автономный HTML, секции, печать и экранирование', () => {
    const input = reportInput({
      labs: [lab({ code: 'ALT', name: '<img src=x onerror=alert(1)>', value: 80, date: '2027-01-10' })],
    });
    const report = buildHealthPeriodReport(input, 30);
    const html = renderHealthPeriodReportHtml(report);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<html lang="ru">');
    expect(html).toContain('@media print');
    expect(html).toContain('@media (prefers-color-scheme:dark)');
    expect(html).toContain('data-report-section="summary"');
    expect(html).toContain('data-report-section="dynamics"');
    expect(html).toContain('data-report-section="changes"');
    expect(html).toContain('data-report-section="labs"');
    expect(html).toContain('data-report-section="pain"');
    expect(html).toContain('data-report-section="prevention"');
    expect(html).toContain('data-report-section="conclusions"');
    expect(html).toContain('Отчёт «Здоровье» за 30 дн.');
    expect(html).toContain(report.from);
    expect(html).toContain(report.to);
    expect(html).toContain('не является диагнозом');
    // экранирование пользовательской строки
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<script>');
    // пустой отчёт тоже валиден
    const emptyHtml = renderHealthPeriodReportHtml(buildHealthPeriodReport({ now: NOW, prevention: [] }, 30));
    expect(emptyHtml).toContain('Анализов за период нет.');
    expect(emptyHtml).toContain('Зон боли за период нет');
    expect(escapeHealthReportHtml('a & <b> "q" \'s\'')).toBe('a &amp; &lt;b&gt; &quot;q&quot; &#39;s&#39;');
  });

  it('renderHealthPeriodReportText и CSV: строки, разделители и RFC-экранирование', () => {
    const report = buildHealthPeriodReport(reportInput(), 30);
    const text = renderHealthPeriodReportText(report);
    expect(text).toContain('Отчёт «Здоровье» за 30 дн.');
    expect(text).toContain('Выводы:');
    expect(text).toContain('Отчёт информационный, не диагноз.');

    expect(healthReportFileBase(report)).toBe('health-report-30');
    expect(healthReportFileBase({ days: 90 })).toBe('health-report-90');

    const rows = healthPeriodReportCsvRows(report);
    expect(rows[0][0]).toBe('секция');
    expect(rows.some((r) => r[0] === 'динамика' && r[1] === 'pain_avg')).toBe(true);
    expect(rows.some((r) => r[0] === 'анализы' && r[2] === 'АЛТ')).toBe(true);
    expect(rows.some((r) => r[0] === 'вывод')).toBe(true);

    const csv = buildHealthPeriodReportCsv(report);
    expect(csv).toContain('секция,id,показатель,значение,единица,период/дата,направление,комментарий');
    expect(csv).toContain('\r\n');
    expect(csv).toContain('динамика,pain_avg');

    // экранирование запятой и кавычек в подписи зоны
    const tricky = {
      ...report,
      topPainZones: [{ zone: 'knee_l', label: 'Зона, "кавычки"', peak: 5, days: 1, avg: 5 }],
    };
    const trickyCsv = buildHealthPeriodReportCsv(tricky);
    expect(trickyCsv).toContain('"Зона, ""кавычки"""');
  });
});
