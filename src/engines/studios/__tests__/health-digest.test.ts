/**
 * health-digest.test.ts — P6 «Дайджест недели» студии «Здоровье» (HS-волна 23):
 * чистая сборка (окно 7 дней, боль/симптомы, анализы, профилактика, лента),
 * пустой вход → empty, снимки индекса (he_health_digest_v1), чтение из localStorage.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  HEALTH_DIGEST_SNAPSHOT_KEY,
  buildWeeklyDigest,
  readHealthDigestSnapshots,
  readWeeklyDigest,
  recordHealthDigestSnapshot,
  type HealthDigestInput,
} from '../health-digest.engine';
import { _resetProfileModuleStateForTests } from '../../../core/profile-manager';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import type { LabPoint } from '../../../core/types';
import type { UnifiedHealthEntry } from '../../health-diary.engine';
import type { PreventionItem } from '../prevention-due.engine';

/** 15 января 2027, 12:00 локального времени (пятница). */
const NOW = new Date(2027, 0, 15, 12, 0, 0);
const TODAY = '2027-01-15';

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

function painEntry(date: string, totalScore: number): UnifiedHealthEntry {
  return entry(date, { pain: { zones: { knee_l: totalScore }, totalScore } });
}

function lab(date: string, code: string, value: number, over: Partial<LabPoint> = {}): LabPoint {
  return { id: `${code}-${date}`, code, name: code, value, unit: '', date, phase: 'baseline', ...over };
}

const PREVENTION: PreventionItem[] = [
  {
    id: 'labs:baseline:hepatic',
    title: 'Досдать: Печень',
    state: 'overdue',
    dueDate: '2027-01-10',
    detail: '2 марк. вне последнего бланка: ALT, AST',
    markers: ['ALT', 'AST'],
    source: 'labs',
  },
  {
    id: 'labs:baseline:renal',
    title: 'Досдать: Почки',
    state: 'now',
    dueDate: '2027-01-16',
    detail: '1 марк. вне последнего бланка: CREATININE',
    markers: ['CREATININE'],
    source: 'labs',
  },
  {
    id: 'labs:baseline:planned',
    title: 'Досдать: Кровь',
    state: 'planned',
    dueDate: '2027-02-01',
    detail: '1 марк.',
    markers: ['HGB'],
    source: 'labs',
  },
];

beforeEach(() => {
  localStorage.clear();
  _resetProfileModuleStateForTests();
});

afterEach(() => {
  localStorage.clear();
});

describe('buildWeeklyDigest — пустой вход', () => {
  it('без данных возвращает empty: true, нули/прочерки и пустые списки; окно 7 дней от now', () => {
    const d = buildWeeklyDigest({}, NOW);
    expect(d.weekFrom).toBe('2027-01-09');
    expect(d.weekTo).toBe(TODAY);
    expect(d.empty).toBe(true);
    expect(d.scoreNow).toBeNull();
    expect(d.scoreDelta).toBeNull();
    expect(d.watchCount).toBe(0);
    expect(d.watchHigh).toBe(0);
    expect(d.painAvg7).toBeNull();
    expect(d.painAvgPrev).toBeNull();
    expect(d.symptoms7).toBe(0);
    expect(d.labsNew).toBe(0);
    expect(d.preventionOverdue).toBe(0);
    expect(d.doneHighlights).toEqual([]);
    expect(d.nextSteps).toEqual([]);
  });

  it('мусорный вход не бросает (null/undefined поля)', () => {
    const raw = { entries: null, labs: null, prevention: null } as unknown as HealthDigestInput;
    const d = buildWeeklyDigest(raw, NOW);
    expect(d.empty).toBe(true);
    expect(d.weekTo).toBe(TODAY);
  });
});

describe('buildWeeklyDigest — окно 7 дней, боль/симптомы/анализы/профилактика', () => {
  const input: HealthDigestInput = {
    scoreNow: 72,
    scorePrev: 65,
    entries: [
      entry('2027-01-15', {
        pain: { zones: { knee_l: 6 }, totalScore: 6 },
        symptoms: [
          { id: 's1', name: 'Головная боль', severity: 2 },
          { id: 's2', name: 'Одышка', severity: 1 },
        ],
      }),
      painEntry('2027-01-14', 4),
      entry('2027-01-10'),
      painEntry('2027-01-08', 2), // прошлая неделя (prevTo = 2027-01-08)
      painEntry('2027-01-02', 4), // прошлая неделя (prevFrom = 2027-01-02)
      painEntry('2027-01-01', 10), // вне обоих окон
      painEntry('2027-01-20', 10), // будущая дата — игнор
    ],
    labs: [
      lab('2027-01-12', 'ALT', 30),
      lab('2027-01-12', 'AST', 28),
      lab('2026-12-20', 'HGB', 150), // старое — не новое
      lab('2027-01-13', 'CREATININE', 90, { archived: true }), // архив — игнор
    ],
    prevention: PREVENTION,
  };

  it('считает среднюю боль 7 дн vs прошлую неделю, симптомы, новые анализы и просрочки', () => {
    const d = buildWeeklyDigest(input, NOW);
    expect(d.empty).toBe(false);
    expect(d.weekFrom).toBe('2027-01-09');
    expect(d.weekTo).toBe(TODAY);
    expect(d.painAvg7).toBe(5); // (6 + 4) / 2
    expect(d.painAvgPrev).toBe(3); // (2 + 4) / 2
    expect(d.symptoms7).toBe(2);
    expect(d.labsNew).toBe(2);
    expect(d.preventionOverdue).toBe(1);
    expect(d.scoreNow).toBe(72);
    expect(d.scoreDelta).toBe(7);
  });

  it('«главное за неделю» и «что дальше» — только из реальных событий/счётчиков', () => {
    const d = buildWeeklyDigest(input, NOW);
    expect(d.doneHighlights).toContain('Дневник заполнен: 3 дня');
    expect(d.doneHighlights).toContain('Боль отмечена: 2 дня');
    expect(d.doneHighlights).toContain('Симптомов отмечено: 2');
    expect(d.doneHighlights).toContain('Сдано анализов за неделю: 2');
    expect(d.doneHighlights).toContain('Индекс здоровья вырос на 7');
    expect(d.nextSteps.some((s) => s.startsWith('Разобрать:'))).toBe(true);
    expect(d.nextSteps).toContain('Просрочено пунктов профилактики: 1 — откройте «Профилактика»');
    expect(d.nextSteps).toContain('Пора пройти сейчас: 1 — календарь «Профилактика»');
    // анализы есть — шага «сдать базовую панель» нет
    expect(d.nextSteps).not.toContain('Сдать базовую панель анализов');
    // лента изменений строится из реальных событий (просрочка + скачок боли ≥ 2)
    expect(d.watchCount).toBeGreaterThan(0);
    expect(d.watchHigh).toBe(0);
  });

  it('без прошлого снимка scoreDelta = null; scoreNow без данных = null', () => {
    const d = buildWeeklyDigest({ ...input, scorePrev: null }, NOW);
    expect(d.scoreNow).toBe(72);
    expect(d.scoreDelta).toBeNull();
  });

  it('только анализы без профилактики: «держите ритм» вместо пустого списка шагов', () => {
    const d = buildWeeklyDigest({ labs: [lab('2027-01-14', 'ALT', 30)], prevention: [] }, NOW);
    expect(d.empty).toBe(false);
    expect(d.labsNew).toBe(1);
    expect(d.nextSteps).toEqual(['Срочных шагов нет — держите ритм дневника и плановой панели']);
  });

  it('без анализов предлагает базовую панель (как в «Что делать»)', () => {
    const d = buildWeeklyDigest({ entries: [painEntry('2027-01-15', 2)], prevention: [] }, NOW);
    expect(d.nextSteps).toContain('Сдать базовую панель анализов');
    expect(d.labsNew).toBe(0);
  });

  it('превенция строится из labs/phase, если prevention не передан (есть запись дневника)', () => {
    const d = buildWeeklyDigest({ entries: [painEntry('2027-01-15', 2)], labs: [], phase: 'baseline' }, NOW);
    expect(d.empty).toBe(false);
    expect(d.preventionOverdue).toBeGreaterThan(0);
    expect(d.nextSteps).toContain('Сдать базовую панель анализов');
    expect(d.nextSteps.some((s) => s.startsWith('Просрочено пунктов профилактики:'))).toBe(true);
  });
});

describe('снимки индекса (he_health_digest_v1)', () => {
  it('record пишет снимок недели (ключ — понедельник), обновляет ту же неделю, читает валидное', () => {
    expect(readHealthDigestSnapshots()).toEqual([]);
    expect(recordHealthDigestSnapshot(NOW, 71.6)).toBe(true);
    expect(readHealthDigestSnapshots()).toEqual([{ week: '2027-01-11', score: 72 }]);
    // та же неделя — заменяется, не дублируется
    expect(recordHealthDigestSnapshot(new Date(2027, 0, 13, 9, 0, 0), 80)).toBe(true);
    expect(readHealthDigestSnapshots()).toEqual([{ week: '2027-01-11', score: 80 }]);
    expect(recordHealthDigestSnapshot(NOW, Number.NaN)).toBe(false);
  });

  it('битый JSON/чужие типы → []; снимки сортируются и ограничены 12 неделями', () => {
    for (const raw of ['{oops', '[]', 'null', '{"snapshots":"x"}']) {
      localStorage.setItem(HEALTH_DIGEST_SNAPSHOT_KEY, raw);
      expect(readHealthDigestSnapshots()).toEqual([]);
    }
    const snapshots = Array.from({ length: 15 }, (_, i) => ({
      week: shiftIsoDate('2027-01-11', -7 * i),
      score: 50 + i,
    }));
    localStorage.setItem(HEALTH_DIGEST_SNAPSHOT_KEY, JSON.stringify({ version: 1, snapshots }));
    const out = readHealthDigestSnapshots();
    expect(out).toHaveLength(12);
    expect(out[0].week < out[out.length - 1].week).toBe(true);
  });
});

describe('readWeeklyDigest — сбор из localStorage', () => {
  const TODAY_REAL = localIsoDate(NOW);
  const YESTERDAY = shiftIsoDate(TODAY_REAL, -1);

  it('пустой localStorage → empty: true', () => {
    const d = readWeeklyDigest(NOW);
    expect(d.empty).toBe(true);
    expect(d.scoreNow).toBeNull();
    expect(d.scoreDelta).toBeNull();
    expect(d.weekTo).toBe(TODAY_REAL);
  });

  it('дневник + анализы из зеркала he_lab_diary → не пусто, дельта к снимку прошлой недели', () => {
    localStorage.setItem('he_health_diary', JSON.stringify([painEntry(TODAY_REAL, 4), painEntry(YESTERDAY, 2)]));
    localStorage.setItem(
      'he_lab_diary',
      JSON.stringify([
        {
          date: TODAY_REAL,
          totalMarkers: 1,
          abnormalCount: 0,
          markers: [{ code: 'ALT', name: 'АЛТ', value: 30, unit: 'U/L' }],
        },
      ]),
    );
    // снимок прошлой недели (понедельник на 1+ неделю раньше текущего)
    const prevWeek = shiftIsoDate('2027-01-11', -7);
    localStorage.setItem(
      HEALTH_DIGEST_SNAPSHOT_KEY,
      JSON.stringify({ version: 1, snapshots: [{ week: prevWeek, score: 60 }] }),
    );

    const d = readWeeklyDigest(NOW);
    expect(d.empty).toBe(false);
    expect(typeof d.scoreNow).toBe('number');
    expect(d.scoreDelta).toBe((d.scoreNow as number) - 60);
    expect(d.labsNew).toBe(1);
    expect(d.painAvg7).toBe(3); // (4 + 2) / 2 — сегодня и вчера
    expect(d.painAvgPrev).toBeNull();
    expect(d.doneHighlights.some((s) => s.startsWith('Дневник заполнен:'))).toBe(true);
    expect(d.doneHighlights).toContain('Сдано анализов за неделю: 1');
    expect(typeof d.preventionOverdue).toBe('number');
    expect(d.nextSteps.length).toBeGreaterThan(0);
  });

  it('живые labs из опций приоритетнее зеркала', () => {
    localStorage.setItem('he_health_diary', JSON.stringify([painEntry(TODAY_REAL, 3)]));
    const d = readWeeklyDigest(NOW, { labs: [lab(TODAY_REAL, 'ALT', 30), lab(TODAY_REAL, 'AST', 25)] });
    expect(d.labsNew).toBe(2);
  });
});
