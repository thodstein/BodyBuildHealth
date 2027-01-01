/**
 * local-rag.engine.test.ts — D-29 «GL-APP: локальный RAG по своим данным».
 *
 * Замки: сбор только реальных локальных ключей (битый JSON/мусор игнорируются,
 * пустые данные → пусто), лимиты документов/текста, токенизация (регистр, ё → е,
 * стоп-слова), BM25-поиск (релевантный выше, фильтр kinds, лимит, детерминизм,
 * сниппет вокруг совпадения ≤ 160), buildRagContext (нумерация, maxChars, пусто),
 * answerWithLocalRag (ссылки [1], честный отказ, дисклеймер), ragStats.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  LOCAL_RAG_BM25_B,
  LOCAL_RAG_BM25_K1,
  LOCAL_RAG_DEFAULT_MAX_CHARS,
  LOCAL_RAG_DISCLAIMER,
  LOCAL_RAG_HEADER,
  LOCAL_RAG_MAX_DOCS,
  LOCAL_RAG_MAX_TEXT_CHARS,
  LOCAL_RAG_NO_MATCH_PREFIX,
  LOCAL_RAG_SNIPPET_MAX_CHARS,
  RAG_DOC_KINDS,
  answerWithLocalRag,
  buildLocalRagIndex,
  buildRagContext,
  collectLocalRagDocs,
  normalizeRagText,
  ragStats,
  searchLocalRag,
  tokenizeRagText,
  type RagDoc,
} from '../local-rag.engine';
import { isIsoDate, shiftIsoDate } from '../../../core/local-date';

const NOTE_BASE = {
  athleteId: null,
  week: null,
  pinned: false,
  dueAt: null,
  priority: 'normal',
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
};

function seedAllKinds(): void {
  localStorage.setItem(
    'he_workout_log_v2',
    JSON.stringify([
      {
        sessionId: 's1',
        date: '2026-01-10',
        focus: 'Верх тела',
        exercises: [
          {
            exerciseName: 'Жим лёжа',
            sets: [
              { weightKg: 80, reps: 5 },
              { weightKg: 85, reps: 3 },
              { weightKg: 40, reps: 10, isWarmup: true },
            ],
          },
          { exerciseName: 'Тяга штанги', sets: [{ weightKg: 70, reps: 8 }] },
        ],
        totalVolume: 1850,
        notes: 'Жим лёжа прошёл легко',
      },
    ]),
  );
  localStorage.setItem('he_srpe_sessions', JSON.stringify([{ date: '2026-01-10', sRPE: 7, durationMin: 60 }]));
  localStorage.setItem(
    'he_food_log',
    JSON.stringify([
      {
        id: 'f1',
        date: '2026-01-10',
        time: '08:00',
        meal: 'breakfast',
        name: 'Овсянка',
        amount: 100,
        kcal: 370,
        protein: 12,
        fat: 7,
        carbs: 60,
      },
      {
        id: 'f2',
        date: '2026-01-10',
        time: '13:00',
        meal: 'lunch',
        name: 'Куриная грудка',
        amount: 200,
        kcal: 330,
        protein: 62,
        fat: 7,
        carbs: 0,
      },
    ]),
  );
  localStorage.setItem(
    'he_body_comp',
    JSON.stringify([
      {
        date: '2026-01-09',
        weightKg: 82.5,
        bodyFatPercent: 15.2,
        measurements: { waistCm: 82, chestCm: 105 },
        notes: 'утром',
      },
    ]),
  );
  localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-01-11', weight: 82.1 }]));
  localStorage.setItem(
    'he_lab_diary',
    JSON.stringify([
      {
        date: '2026-01-08',
        markers: [{ code: 'FERR', name: 'Ферритин', value: 45, unit: 'нг/мл', lln: 30, uln: 300, inRange: true }],
        totalMarkers: 1,
        abnormalCount: 0,
        note: 'утром натощак',
      },
    ]),
  );
  localStorage.setItem(
    'he_lab_archive_v1',
    JSON.stringify([
      {
        id: 'a_1',
        date: '2026-01-07',
        lab: 'Инвитро',
        title: 'Биохимия',
        ocrText: 'Глюкоза 5.1 ммоль/л',
        createdAt: '2026-01-07T10:00:00.000Z',
        updatedAt: '2026-01-07T10:00:00.000Z',
      },
    ]),
  );
  localStorage.setItem(
    'he_daily_metrics',
    JSON.stringify([
      {
        date: '2026-01-10',
        sleepHours: 7,
        sleepQuality: 4,
        restingHR: 55,
        hrvMs: 62,
        weightKg: 82.1,
        waterLiters: 2.5,
        steps: 9000,
        subjectiveEnergy: 4,
        subjectiveSoreness: 2,
        subjectiveStress: 3,
        notes: 'самочувствие хорошее',
      },
    ]),
  );
  localStorage.setItem(
    'he_checkin_latest',
    JSON.stringify({ date: '2026-01-11', sleepHours: 6.5, notes: 'проснулся рано' }),
  );
  localStorage.setItem(
    'he_health_diary',
    JSON.stringify([
      {
        id: 'h1',
        date: '2026-01-10',
        pain: { zones: { knee_r: 3 }, totalScore: 3, linkedExercise: 'Приседания' },
        symptoms: [{ id: 'sym1', name: 'Головная боль', severity: 2 }],
        neuro: null,
        acne: null,
        hemato: null,
        notes: 'после приседаний',
        createdAt: '2026-01-10T10:00:00.000Z',
        updatedAt: '2026-01-10T10:00:00.000Z',
      },
    ]),
  );
  localStorage.setItem(
    'he_coach_notes',
    JSON.stringify({
      version: 1,
      items: [
        {
          ...NOTE_BASE,
          id: 'n1',
          title: 'Колено',
          body: 'Не грузить правое колено больше 100 кг. Ферритин пересдать после курса',
          dueAt: '2026-01-12',
        },
        {
          ...NOTE_BASE,
          id: 'n2',
          title: 'Удалённая',
          body: 'Это не должно попасть в индекс',
          deletedAt: '2026-01-02T00:00:00.000Z',
        },
        {
          ...NOTE_BASE,
          id: 'n3',
          title: 'Секрет',
          body: 'Текст под PIN не индексируется',
          locked: true,
        },
      ],
    }),
  );
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('local-rag: collectLocalRagDocs', () => {
  it('пустое хранилище → пустой массив', () => {
    expect(collectLocalRagDocs()).toEqual([]);
    expect(ragStats()).toEqual({
      docs: 0,
      byKind: { training: 0, nutrition: 0, body: 0, labs: 0, checkin: 0, note: 0 },
    });
  });

  it('собирает все 6 видов из реальных ключей с датами YYYY-MM-DD и текстом ≤ 400', () => {
    seedAllKinds();
    const docs = collectLocalRagDocs();
    expect(docs.length).toBe(11);
    expect(new Set(docs.map((doc) => doc.kind))).toEqual(new Set(RAG_DOC_KINDS));
    for (const doc of docs) {
      expect(doc.id).toBeTruthy();
      expect(doc.title).toBeTruthy();
      expect(doc.text.length).toBeGreaterThan(0);
      expect(doc.text.length).toBeLessThanOrEqual(LOCAL_RAG_MAX_TEXT_CHARS);
      expect(doc.sourceKey.startsWith('he_')).toBe(true);
      if (doc.date !== undefined) expect(isIsoDate(doc.date), `${doc.id}: ${doc.date}`).toBe(true);
    }
    // Детерминированность и порядок: дата по убыванию, затем id.
    expect(collectLocalRagDocs()).toEqual(docs);
    const dated = docs.filter((doc) => doc.date !== undefined);
    const dates = dated.map((doc) => doc.date as string);
    expect(dates).toEqual([...dates].sort((a, b) => b.localeCompare(a)));
    expect(docs.every((doc) => doc.date !== undefined)).toBe(true);

    // Тренировка: упражнения/подходы/вес, разминка не попадает, заметка и объём есть.
    const workout = docs.find((doc) => doc.id.startsWith('training:he_workout_log_v2:'));
    expect(workout?.date).toBe('2026-01-10');
    expect(workout?.title).toBe('Тренировка: Верх тела');
    expect(workout?.sourceKey).toBe('he_workout_log_v2');
    expect(workout?.text).toContain('Жим лёжа (80×5, 85×3)');
    expect(workout?.text).not.toContain('40×10');
    expect(workout?.text).toContain('Тяга штанги (70×8)');
    expect(workout?.text).toContain('Объём: 1850 кг');
    expect(workout?.text).toContain('Заметка: Жим лёжа прошёл легко');

    // sRPE.
    const srpe = docs.find((doc) => doc.sourceKey === 'he_srpe_sessions');
    expect(srpe?.text).toContain('sRPE 7');
    expect(srpe?.text).toContain('60 мин');

    // Питание: сводка за день (ккал/БЖУ и записи).
    const food = docs.find((doc) => doc.sourceKey === 'he_food_log');
    expect(food?.date).toBe('2026-01-10');
    expect(food?.kind).toBe('nutrition');
    expect(food?.text).toContain('700 ккал');
    expect(food?.text).toContain('белки 74 г');
    expect(food?.text).toContain('жиры 14 г');
    expect(food?.text).toContain('углеводы 60 г');
    expect(food?.text).toContain('Овсянка');
    expect(food?.text).toContain('Куриная грудка');

    // Замеры тела и взвешивание.
    const bodyComp = docs.find((doc) => doc.sourceKey === 'he_body_comp');
    expect(bodyComp?.kind).toBe('body');
    expect(bodyComp?.date).toBe('2026-01-09');
    expect(bodyComp?.text).toContain('Вес 82.5 кг');
    expect(bodyComp?.text).toContain('жир 15.2%');
    expect(bodyComp?.text).toContain('грудь 105 см');
    expect(bodyComp?.text).toContain('талия 82 см');
    expect(bodyComp?.text).toContain('заметка: утром');
    const weightLog = docs.find((doc) => doc.sourceKey === 'he_weight_log');
    expect(weightLog?.text).toBe('Вес тела: 82.1 кг.');

    // Анализы: маркер/значение/референс из дневника и бланк из архива.
    const labMarker = docs.find((doc) => doc.sourceKey === 'he_lab_diary');
    expect(labMarker?.kind).toBe('labs');
    expect(labMarker?.date).toBe('2026-01-08');
    expect(labMarker?.title).toBe('Анализ: Ферритин');
    expect(labMarker?.text).toContain('Ферритин: 45 нг/мл');
    expect(labMarker?.text).toContain('референс 30–300 нг/мл');
    expect(labMarker?.text).toContain('в референсе');
    expect(labMarker?.text).toContain('заметка: утром натощак');
    const labArchive = docs.find((doc) => doc.sourceKey === 'he_lab_archive_v1');
    expect(labArchive?.kind).toBe('labs');
    expect(labArchive?.date).toBe('2026-01-07');
    expect(labArchive?.title).toBe('Бланк анализов: Биохимия');
    expect(labArchive?.text).toContain('Лаборатория: Инвитро');
    expect(labArchive?.text).toContain('Глюкоза 5.1 ммоль/л');

    // Чек-ины: he_daily_metrics, he_checkin_latest и дневник здоровья.
    const checkin = docs.find((doc) => doc.sourceKey === 'he_daily_metrics');
    expect(checkin?.kind).toBe('checkin');
    expect(checkin?.text).toContain('сон 7 ч');
    expect(checkin?.text).toContain('HRV 62 мс');
    expect(checkin?.text).toContain('энергия 4/5');
    expect(checkin?.text).toContain('заметка: самочувствие хорошее');
    const latest = docs.find((doc) => doc.sourceKey === 'he_checkin_latest');
    expect(latest?.date).toBe('2026-01-11');
    expect(latest?.text).toContain('сон 6.5 ч');
    expect(latest?.text).toContain('проснулся рано');
    const health = docs.find((doc) => doc.sourceKey === 'he_health_diary');
    expect(health?.text).toContain('боль 3/10');
    expect(health?.text).toContain('knee_r 3/10');
    expect(health?.text).toContain('связано с упражнением: Приседания');
    expect(health?.text).toContain('Головная боль 2/5');
    expect(health?.text).toContain('заметка: после приседаний');

    // Заметки: только живые и не под PIN.
    const notes = docs.filter((doc) => doc.kind === 'note');
    expect(notes.length).toBe(1);
    expect(notes[0].sourceKey).toBe('he_coach_notes');
    expect(notes[0].date).toBe('2026-01-12');
    expect(notes[0].title).toBe('Заметка: Колено');
    expect(notes[0].text).toContain('Не грузить правое колено больше 100 кг');
    expect(notes[0].text).toContain('Ферритин пересдать после курса');
    expect(docs.some((doc) => doc.text.includes('не должно попасть'))).toBe(false);
    expect(docs.some((doc) => doc.text.includes('под PIN'))).toBe(false);
  });

  it('битый JSON, не-массивы и мусорные записи игнорируются поштучно', () => {
    localStorage.setItem('he_body_comp', '{broken');
    localStorage.setItem('he_lab_diary', '{"not":"array"}');
    localStorage.setItem('he_food_log', '[{"date":"2026-13-99","kcal":100}]');
    localStorage.setItem('he_coach_notes', '{"version":1,"items":"not-array"}');
    localStorage.setItem('he_daily_metrics', 'null');
    localStorage.setItem('he_health_diary', 'oops');
    localStorage.setItem('he_checkin_latest', '[1,2]');
    localStorage.setItem('he_lab_archive_v1', '[{"id":"x","date":"2026-01-01","title":"","ocrText":"a"}]');
    localStorage.setItem('he_srpe_sessions', '[{"date":"bad","sRPE":7}]');
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([null, 'строка', { date: 'не-дата', exercises: [] }, { date: '2026-02-01', exercises: 'nope' }]),
    );
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: '2026-02-01', weight: -5 },
        { date: '2026-02-02', weight: 'мусор' },
      ]),
    );
    expect(() => collectLocalRagDocs()).not.toThrow();
    const docs = collectLocalRagDocs();
    expect(docs.length).toBe(1);
    expect(docs[0].sourceKey).toBe('he_workout_log_v2');
    expect(docs[0].date).toBe('2026-02-01');
    expect(docs[0].text).toBe('Упражнения не указаны.');
  });

  it('лимиты: > 1500 документов обрезаются до 1500 (свежие остаются), длинный текст ≤ 400 с …', () => {
    const total = LOCAL_RAG_MAX_DOCS + 100;
    const base = '2024-01-01';
    const rows: Array<{ date: string; weight: number }> = [];
    for (let i = 0; i < total; i += 1) rows.push({ date: shiftIsoDate(base, i), weight: 80 + (i % 10) });
    localStorage.setItem('he_weight_log', JSON.stringify(rows));
    const docs = collectLocalRagDocs();
    expect(docs.length).toBe(LOCAL_RAG_MAX_DOCS);
    expect(docs[0].date).toBe(shiftIsoDate(base, total - 1));
    const oldestKept = shiftIsoDate(base, total - LOCAL_RAG_MAX_DOCS);
    expect(docs.some((doc) => doc.date === base)).toBe(false);
    expect(docs.some((doc) => doc.date === oldestKept)).toBe(true);

    localStorage.clear();
    localStorage.setItem(
      'he_workout_log_v2',
      JSON.stringify([
        {
          date: '2026-01-10',
          focus: 'Длинная',
          exercises: [],
          notes: 'очень '.repeat(400),
        },
      ]),
    );
    const [longDoc] = collectLocalRagDocs();
    expect(longDoc.text.length).toBeLessThanOrEqual(LOCAL_RAG_MAX_TEXT_CHARS);
    expect(longDoc.text.length).toBeGreaterThan(LOCAL_RAG_MAX_TEXT_CHARS - 5);
    expect(longDoc.text.endsWith('…')).toBe(true);
  });
});

describe('local-rag: токенизация', () => {
  it('нижний регистр, ё → е, разбиение по не-буквам/цифрам, короткие и стоп-слова отбрасываются', () => {
    expect(normalizeRagText('Жим Лёжа Ёлка')).toBe('жим лежа елка');
    expect(tokenizeRagText('Ёжик и КОТ, жим-лёжа 80×5 — the best!')).toEqual([
      'ежик',
      'кот',
      'жим',
      'лежа',
      '80',
      'best',
    ]);
    expect(tokenizeRagText('Мёд Ёлка')).toEqual(['мед', 'елка']);
    // Стоп-слова RU/EN, односимвольные токены и пунктуация.
    expect(tokenizeRagText('Что у меня в плане на сегодня? the and of a')).toEqual(['плане', 'сегодня']);
    expect(tokenizeRagText('!!! --- ... 5')).toEqual([]);
    expect(tokenizeRagText('')).toEqual([]);
  });
});

describe('local-rag: BM25-индекс и поиск', () => {
  const DOCS: RagDoc[] = [
    {
      id: 't1',
      kind: 'training',
      date: '2026-01-10',
      title: 'Тренировка: Жим лёжа',
      text: 'Жим лёжа штанги 80×5, тяжело',
      sourceKey: 'he_workout_log_v2',
    },
    {
      id: 't2',
      kind: 'training',
      date: '2026-01-09',
      title: 'Тренировка: Приседания',
      text: 'Приседания со штангой 100×5',
      sourceKey: 'he_workout_log_v2',
    },
    {
      id: 't3',
      kind: 'training',
      date: '2026-01-08',
      title: 'Тренировка: Жим стоя',
      text: 'Жим стоя 50×8',
      sourceKey: 'he_workout_log_v2',
    },
    {
      id: 'l1',
      kind: 'labs',
      date: '2026-01-08',
      title: 'Анализ: Ферритин',
      text: 'Ферритин 45 нг/мл референс 30–300',
      sourceKey: 'he_lab_diary',
    },
    {
      id: 'n1',
      kind: 'note',
      date: '2026-01-07',
      title: 'Заметка: Врач',
      text: 'Ферритин проверить после курса',
      sourceKey: 'he_coach_notes',
    },
  ];

  it('индекс сериализуем, содержит постинги с частотами, длины документов и avgdl', () => {
    const index = buildLocalRagIndex(DOCS);
    expect(JSON.parse(JSON.stringify(index))).toEqual(index);
    expect(index.docs).toHaveLength(DOCS.length);
    expect(index.docLengths).toHaveLength(DOCS.length);
    expect(index.avgdl).toBeGreaterThan(0);
    const ferritin = index.postings['ферритин'];
    expect(Array.isArray(ferritin)).toBe(true);
    expect(ferritin.map((p) => p.docIndex).sort()).toEqual([3, 4]);
    expect(ferritin.find((p) => p.docIndex === 3)?.tf).toBe(2);
    expect(LOCAL_RAG_BM25_K1).toBe(1.5);
    expect(LOCAL_RAG_BM25_B).toBe(0.75);
  });

  it('релевантный документ выше нерелевантного; совпадение по нескольким терминам сильнее', () => {
    const index = buildLocalRagIndex(DOCS);
    const res = searchLocalRag(index, 'жим лёжа');
    expect(res.length).toBe(2);
    expect(res[0].doc.id).toBe('t1');
    expect(res[1].doc.id).toBe('t3');
    expect(res[0].score).toBeGreaterThan(res[1].score);
    expect(res[0].score).toBeGreaterThan(0);
    expect(res.map((r) => r.doc.id)).not.toContain('t2');

    const lab = searchLocalRag(index, 'Ферритин');
    expect(lab.map((r) => r.doc.id)).toEqual(['l1', 'n1']);
    expect(lab[0].score).toBeGreaterThan(lab[1].score);
  });

  it('фильтр kinds и лимит', () => {
    const index = buildLocalRagIndex(DOCS);
    expect(searchLocalRag(index, 'ферритин', { kinds: ['labs'] }).map((r) => r.doc.id)).toEqual(['l1']);
    expect(searchLocalRag(index, 'ферритин', { kinds: ['note'] }).map((r) => r.doc.id)).toEqual(['n1']);
    expect(searchLocalRag(index, 'ферритин', { kinds: ['body'] })).toEqual([]);
    expect(searchLocalRag(index, 'ферритин', { limit: 1 }).map((r) => r.doc.id)).toEqual(['l1']);
    expect(searchLocalRag(index, 'ферритин', { limit: 0 })).toEqual([]);
  });

  it('детерминированный порядок при равном score: date desc → id asc → без даты в конце', () => {
    const same = { kind: 'note' as const, title: 'Заметка', text: 'колено правое', sourceKey: 'he_coach_notes' };
    const docs: RagDoc[] = [
      { ...same, id: 'b', date: '2026-01-05' },
      { ...same, id: 'a', date: '2026-01-05' },
      { ...same, id: 'c', date: '2026-01-06' },
      { ...same, id: 'd' },
    ];
    const index = buildLocalRagIndex(docs);
    const first = searchLocalRag(index, 'колено');
    expect(first.map((r) => r.doc.id)).toEqual(['c', 'a', 'b', 'd']);
    expect(searchLocalRag(index, 'колено')).toEqual(first);
  });

  it('пустой запрос, только стоп-слова и мусор → пусто', () => {
    const index = buildLocalRagIndex(DOCS);
    for (const query of ['', '   ', 'и в на the', '!!! ---', 'что это']) {
      expect(searchLocalRag(index, query), query).toEqual([]);
    }
    expect(searchLocalRag(buildLocalRagIndex([]), 'жим')).toEqual([]);
  });

  it('сниппет вокруг первого совпадения ≤ 160 символов; короткий текст целиком', () => {
    const prefix = 'Начало истории про тренировки и питание. ';
    const filler = 'текст '.repeat(40);
    const longText = `${prefix}${filler}ферритин повышен после курса ${'конец '.repeat(20)}`.trim();
    const docs: RagDoc[] = [
      { id: 'short', kind: 'note', title: 'Коротко', text: 'Ферритин 45', sourceKey: 'he_coach_notes' },
      { id: 'long', kind: 'labs', title: 'Длинный', text: longText, sourceKey: 'he_lab_archive_v1' },
    ];
    const index = buildLocalRagIndex(docs);
    const shortHit = searchLocalRag(index, 'ферритин').find((r) => r.doc.id === 'short');
    expect(shortHit?.snippet).toBe('Ферритин 45');
    const longHit = searchLocalRag(index, 'ферритин').find((r) => r.doc.id === 'long');
    expect(longHit).toBeTruthy();
    expect(longHit?.snippet.length).toBeLessThanOrEqual(LOCAL_RAG_SNIPPET_MAX_CHARS);
    expect(longHit?.snippet).toContain('ферритин');
    expect(longHit?.snippet.startsWith('…')).toBe(true);
    expect(longHit?.snippet.endsWith('…')).toBe(true);
    // Короткий текст без совпадения в тексте (совпадение только в заголовке) — начало текста.
    const titleOnlyDocs: RagDoc[] = [
      { id: 'x', kind: 'note', title: 'Ферритин', text: 'длинный текст '.repeat(30), sourceKey: 'he_coach_notes' },
    ];
    const titleHit = searchLocalRag(buildLocalRagIndex(titleOnlyDocs), 'ферритин')[0];
    expect(titleHit.snippet.length).toBeLessThanOrEqual(LOCAL_RAG_SNIPPET_MAX_CHARS);
    expect(titleHit.snippet.startsWith('длинный')).toBe(true);
    expect(titleHit.snippet.endsWith('…')).toBe(true);
  });
});

describe('local-rag: buildRagContext', () => {
  it('пустое хранилище / нет совпадений / пустой вопрос → пустой контекст', () => {
    expect(buildRagContext('жим')).toEqual({ context: '', citations: [], matches: 0 });
    seedAllKinds();
    expect(buildRagContext('несуществующееслово')).toEqual({ context: '', citations: [], matches: 0 });
    expect(buildRagContext('   ')).toEqual({ context: '', citations: [], matches: 0 });
    expect(buildRagContext('жим', { maxChars: 0 })).toEqual({ context: '', citations: [], matches: 0 });
  });

  it('нумерация [1]…, цитаты с kind/sourceKey/date, matches = числу фрагментов', () => {
    seedAllKinds();
    const ctx = buildRagContext('жим лёжа');
    expect(ctx.matches).toBe(ctx.citations.length);
    expect(ctx.citations.length).toBeGreaterThan(0);
    expect(ctx.citations[0]).toEqual({
      n: 1,
      title: 'Тренировка: Верх тела',
      date: '2026-01-10',
      kind: 'training',
      sourceKey: 'he_workout_log_v2',
    });
    expect(ctx.context).toContain('[1] Тренировка: Верх тела (2026-01-10):');
    expect(ctx.context).toContain('Жим лёжа');

    const multi = buildRagContext('ферритин');
    expect(multi.citations.length).toBe(2);
    expect(multi.citations.map((c) => c.n)).toEqual([1, 2]);
    expect(multi.context).toContain('[1] Анализ: Ферритин (2026-01-08):');
    expect(multi.context).toContain('[2] Заметка: Колено (2026-01-12):');
    expect(multi.citations.map((c) => c.kind)).toEqual(['labs', 'note']);
    expect(multi.context.split('\n')).toHaveLength(2);
  });

  it('maxChars соблюдается; по умолчанию лимит 2000', () => {
    seedAllKinds();
    let big = '';
    for (let i = 0; i < 5; i += 1) big += `Заметка ${i}: ` + 'ферритин контроль '.repeat(20) + '\n';
    localStorage.setItem(
      'he_coach_notes',
      JSON.stringify({
        version: 1,
        items: Array.from({ length: 5 }, (_, i) => ({
          ...NOTE_BASE,
          id: `m${i}`,
          title: `Ферритин ${i}`,
          body: `Ферритин контроль номер ${i} ` + 'повтор '.repeat(80),
          dueAt: `2026-01-1${i}`,
        })),
      }),
    );
    const full = buildRagContext('ферритин', { limit: 5 });
    expect(full.context.length).toBeLessThanOrEqual(LOCAL_RAG_DEFAULT_MAX_CHARS);
    expect(full.citations.length).toBe(5);
    const small = buildRagContext('ферритин', { maxChars: 80, limit: 5 });
    expect(small.context.length).toBeLessThanOrEqual(80);
    expect(small.context.length).toBeGreaterThan(0);
    expect(small.citations.length).toBe(1);
    expect(small.matches).toBe(1);
    const tiny = buildRagContext('ферритин', { maxChars: 10, limit: 5 });
    expect(tiny.context.length).toBeLessThanOrEqual(10);
    expect(tiny.citations.length).toBe(0);
    expect(tiny.matches).toBe(0);
    expect(tiny.context).toBe('');
  });
});

describe('local-rag: answerWithLocalRag', () => {
  it('есть совпадения: шапка, фрагменты со ссылками [1], источники и дисклеймер; ответ детерминирован', () => {
    seedAllKinds();
    const res = answerWithLocalRag('жим лёжа');
    expect(res.ok).toBe(true);
    expect(res.citations.length).toBeGreaterThan(0);
    expect(res.text.startsWith(LOCAL_RAG_HEADER)).toBe(true);
    expect(res.text).toContain('[1] Тренировка: Верх тела (2026-01-10):');
    expect(res.text).toContain('Жим лёжа');
    expect(res.text).toContain('Источники: [1] Тренировка: Верх тела (2026-01-10)');
    expect(res.text).toContain(LOCAL_RAG_DISCLAIMER);
    expect(answerWithLocalRag('жим лёжа')).toEqual(res);
  });

  it('нет совпадений и пустой вопрос → честный отказ без цитат, с дисклеймером', () => {
    seedAllKinds();
    const miss = answerWithLocalRag('несуществующееслово');
    expect(miss.ok).toBe(false);
    expect(miss.citations).toEqual([]);
    expect(miss.text.startsWith(LOCAL_RAG_HEADER)).toBe(true);
    expect(miss.text).toContain(LOCAL_RAG_NO_MATCH_PREFIX);
    expect(miss.text).toContain('«несуществующееслово»');
    expect(miss.text).toContain(LOCAL_RAG_DISCLAIMER);

    const empty = answerWithLocalRag('   ');
    expect(empty.ok).toBe(false);
    expect(empty.citations).toEqual([]);
    expect(empty.text).toContain(LOCAL_RAG_NO_MATCH_PREFIX);
    expect(empty.text).toContain(LOCAL_RAG_DISCLAIMER);

    localStorage.clear();
    const noData = answerWithLocalRag('жим лёжа');
    expect(noData.ok).toBe(false);
    expect(noData.citations).toEqual([]);
    expect(noData.text).toContain(LOCAL_RAG_NO_MATCH_PREFIX);
  });

  it('топ-фрагменты ограничены (по умолчанию 3), opts.limit учитывается', () => {
    seedAllKinds();
    localStorage.setItem(
      'he_coach_notes',
      JSON.stringify({
        version: 1,
        items: Array.from({ length: 6 }, (_, i) => ({
          ...NOTE_BASE,
          id: `f${i}`,
          title: `Ферритин ${i}`,
          body: `Ферритин контроль ${i}`,
          dueAt: `2026-01-1${i}`,
        })),
      }),
    );
    const res = answerWithLocalRag('ферритин');
    expect(res.ok).toBe(true);
    expect(res.citations.length).toBe(3);
    expect(res.citations.map((c) => c.n)).toEqual([1, 2, 3]);
    const one = answerWithLocalRag('ферритин', { limit: 1 });
    expect(one.citations.length).toBe(1);
  });
});

describe('local-rag: ragStats', () => {
  it('считает документы по видам на реальных данных и пустом хранилище', () => {
    seedAllKinds();
    const stats = ragStats();
    const docs = collectLocalRagDocs();
    expect(stats.docs).toBe(docs.length);
    expect(stats.byKind).toEqual({ training: 2, nutrition: 1, body: 2, labs: 2, checkin: 3, note: 1 });
    const sum = Object.values(stats.byKind).reduce((acc, value) => acc + value, 0);
    expect(sum).toBe(stats.docs);
    localStorage.clear();
    expect(ragStats()).toEqual({
      docs: 0,
      byKind: { training: 0, nutrition: 0, body: 0, labs: 0, checkin: 0, note: 0 },
    });
  });
});
