/**
 * desktop-data-search.test.ts — сквозной поиск по данным для палитры Windows:
 * нормализация (регистр/ё), ленивые провайдеры (упражнения, продукты, анализы,
 * заметки, задачи, статьи), маршруты/подписи, лимиты, порядок групп,
 * повреждённое хранилище и изоляция ошибок провайдеров.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const dataMocks = vi.hoisted(() => ({
  loadExerciseCatalogV2: vi.fn(),
  getExerciseV2Enrichment: vi.fn(),
  muscleLabelRu: vi.fn(),
  equipmentLabelRu: vi.fn(),
  getExerciseByIdFull: vi.fn(),
  loadSessions: vi.fn(),
  collectAgenda: vi.fn(),
  readAgendaSources: vi.fn(),
  agendaSourceMeta: vi.fn(),
  getBiomechCatalog: vi.fn(),
  foods: [
    { id: 'oats', name: 'Овсяные хлопья', category: 'grain', kcal: 352.4 },
    { id: 'no_name', name: '', category: 'other', kcal: 100 },
    ...Array.from({ length: 7 }, (_, i) => ({
      id: `chicken_${i + 1}`,
      name: `Куриная грудка ${i + 1}`,
      category: 'protein',
      kcal: 165,
    })),
    ...Array.from({ length: 7 }, (_, i) => ({
      id: `test_food_${i + 1}`,
      name: `Тестовый продукт ${i + 1}`,
      category: 'other',
      kcal: 100,
    })),
  ],
}));

vi.mock('../../engines/studios/exercise-catalog-v2.engine', () => ({
  loadExerciseCatalogV2: dataMocks.loadExerciseCatalogV2,
  getExerciseV2Enrichment: dataMocks.getExerciseV2Enrichment,
  muscleLabelRu: dataMocks.muscleLabelRu,
  equipmentLabelRu: dataMocks.equipmentLabelRu,
}));

vi.mock('../exercise-catalog', () => ({
  getExerciseByIdFull: dataMocks.getExerciseByIdFull,
}));

vi.mock('../nutrition-database', () => ({
  FOOD_DB: dataMocks.foods,
}));

vi.mock('../../engines/workout-logger.engine', () => ({
  loadSessions: dataMocks.loadSessions,
}));

vi.mock('../../engines/coach/coach-agenda.engine', () => ({
  collectAgenda: dataMocks.collectAgenda,
  readAgendaSources: dataMocks.readAgendaSources,
  agendaSourceMeta: dataMocks.agendaSourceMeta,
}));

vi.mock('../../engines/biomechanics/exercises', () => ({
  getExerciseCatalog: dataMocks.getBiomechCatalog,
}));

import { DESKTOP_DATA_KIND_LABELS, normalizeDesktopDataQuery, searchDesktopData } from '../desktop-data-search';
import { localIsoDate, shiftIsoDate } from '../local-date';

const MUSCLE_LABELS: Record<string, string> = {
  chest: 'Грудь',
  triceps: 'Трицепс',
  quadriceps: 'Квадрицепс',
  glutes: 'Ягодицы',
  shoulders: 'Плечи',
};

const EQUIPMENT_LABELS: Record<string, string> = {
  barbell: 'Штанга',
  dumbbell: 'Гантели',
};

const EXERCISE_FIXTURES = [
  {
    id: 'bench_press',
    name: 'Barbell Bench Press',
    primary: ['chest'],
    secondary: ['triceps'],
    equipment: 'barbell',
    category: 'strength',
  },
  {
    id: 'incline_press',
    name: 'Incline Barbell Bench Press',
    primary: ['chest'],
    secondary: ['shoulders'],
    equipment: 'barbell',
    category: 'strength',
  },
  {
    id: 'french_press',
    name: 'French Press',
    primary: ['triceps'],
    secondary: [],
    equipment: 'dumbbell',
    category: 'strength',
  },
  {
    id: 'barbell_squat',
    name: 'Barbell Squat',
    primary: ['quadriceps'],
    secondary: ['glutes'],
    equipment: 'barbell',
    category: 'strength',
  },
  ...Array.from({ length: 6 }, (_, i) => ({
    id: `test_ex_${i + 1}`,
    name: `Test Exercise ${i + 1}`,
    primary: ['chest'],
    secondary: [],
    equipment: 'barbell',
    category: 'test',
  })),
];

const LEGACY_BY_EXERCISE: Record<string, string> = {
  bench_press: 'bench_bar',
  incline_press: 'incline_bar',
  french_press: 'french_press_legacy',
  ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`test_ex_${i + 1}`, `test_ex_legacy_${i + 1}`])),
};

const LEGACY_EXERCISES: Record<string, { id: string; name: string }> = {
  bench_bar: { id: 'bench_bar', name: 'Жим штанги лёжа' },
  incline_bar: { id: 'incline_bar', name: 'Жим штанги на наклонной скамье' },
  french_press_legacy: { id: 'french_press_legacy', name: 'Французский жим' },
  ...Object.fromEntries(
    Array.from({ length: 6 }, (_, i) => [
      `test_ex_legacy_${i + 1}`,
      { id: `test_ex_legacy_${i + 1}`, name: `Тест упражнение ${i + 1}` },
    ]),
  ),
};

const BIOMECH_FIXTURES = [
  {
    id: 'ex_barbell_back_squat_high_bar_001',
    slug: 'barbell_back_squat_high_bar',
    name_ru: 'Приседания со штангой на спине (High-Bar)',
    name_en: 'Barbell Back Squat (High-Bar)',
    category: 'barbell',
    planes: ['SAGITTAL', 'FRONTAL'],
    supported_disciplines: ['BODYBUILDING', 'POWERLIFTING'],
  },
  {
    id: 'ex_conventional_deadlift_001',
    slug: 'conventional_deadlift',
    name_ru: 'Становая тяга (классика)',
    name_en: 'Conventional Deadlift',
    category: 'barbell',
    planes: ['SAGITTAL'],
    supported_disciplines: ['POWERLIFTING'],
  },
  ...Array.from({ length: 5 }, (_, i) => ({
    id: `ex_squat_var_${i + 1}`,
    slug: `squat_var_${i + 1}`,
    name_ru: `Приседания (вариант ${i + 1})`,
    name_en: `Squat Variant ${i + 1}`,
    category: 'barbell',
    planes: ['SAGITTAL'],
    supported_disciplines: ['BODYBUILDING'],
  })),
];

const AGENDA_SOURCES_MOCK = [
  'training',
  'cardio',
  'injections',
  'supplements',
  'lifestyle',
  'meals',
  'food_shop',
  'supp_shop',
  'pharma_shop',
  'labs',
  'weigh',
  'habits',
];

const AGENDA_SOURCE_LABELS: Record<string, string> = {
  training: 'Тренировки',
  cardio: 'Кардио',
  injections: 'Инъекции',
  supplements: 'Приём БАДов',
  lifestyle: 'Образ жизни',
  meals: 'Приёмы пищи',
  food_shop: 'Закупка продуктов',
  supp_shop: 'Закупка БАДов',
  pharma_shop: 'Фарма / закупка',
  labs: 'Анализы',
  weigh: 'Взвешивание',
  habits: 'Привычки',
};

function seedBaseStorage(): void {
  localStorage.setItem(
    'he_lab_diary',
    JSON.stringify([
      {
        date: '2026-12-01',
        markers: [
          { code: 'ferritin', name: 'Ферритин', value: 120, unit: 'нг/мл' },
          { code: 'alt', name: 'АЛТ', value: 20, unit: 'Ед/л' },
          { code: 'cbc', name: 'Анализ крови', value: 5, unit: '10^9/л' },
          ...Array.from({ length: 6 }, (_, i) => ({
            code: `test_marker_${i + 1}`,
            name: `Тест показатель ${i + 1}`,
            value: 1,
            unit: 'ед',
          })),
        ],
        totalMarkers: 9,
        abnormalCount: 0,
      },
      {
        date: '2026-12-15',
        markers: [{ code: 'ferritin', name: 'Ферритин', value: 95, unit: 'нг/мл' }],
        totalMarkers: 1,
        abnormalCount: 0,
      },
    ]),
  );

  localStorage.setItem(
    'he_coach_notes',
    JSON.stringify({
      version: 1,
      items: [
        {
          id: 'n1/a b',
          title: 'Суточный отчёт',
          body: 'Пульс и давление',
          tags: ['отчёт'],
          priority: 'normal',
          createdAt: '2026-12-20T10:00:00.000Z',
          updatedAt: '2026-12-20T10:00:00.000Z',
        },
        {
          id: 'secret',
          title: 'Секретный отчёт',
          body: 'отчёт',
          locked: true,
          createdAt: '2026-12-20T10:00:00.000Z',
          updatedAt: '2026-12-20T10:00:00.000Z',
        },
        {
          id: 'deleted',
          title: 'Удалённый отчёт',
          body: 'отчёт',
          deletedAt: '2026-12-21T10:00:00.000Z',
          createdAt: '2026-12-20T10:00:00.000Z',
          updatedAt: '2026-12-20T10:00:00.000Z',
        },
        {
          id: 'yo',
          title: 'Ёмкость для воды',
          body: 'питьё',
          createdAt: '2026-12-19T10:00:00.000Z',
          updatedAt: '2026-12-19T10:00:00.000Z',
        },
        {
          id: 'about-labs',
          title: 'Анализы и пульс',
          body: 'заметка про анализы',
          createdAt: '2026-12-18T10:00:00.000Z',
          updatedAt: '2026-12-18T10:00:00.000Z',
        },
        ...Array.from({ length: 6 }, (_, i) => ({
          id: `test_note_${i + 1}`,
          title: `Тест заметка ${i + 1}`,
          body: 'текст',
          createdAt: '2026-12-17T10:00:00.000Z',
          updatedAt: '2026-12-17T10:00:00.000Z',
        })),
      ],
    }),
  );

  localStorage.setItem(
    'he_coach_planner',
    JSON.stringify({
      version: 1,
      items: [
        {
          id: 't/1',
          title: 'Сдать анализы',
          date: '2026-12-31',
          time: '09:30',
          done: false,
          note: 'натощак',
          tags: ['здоровье'],
          createdAt: '2026-12-20T10:00:00.000Z',
          updatedAt: '2026-12-20T10:00:00.000Z',
        },
        {
          id: 't2',
          title: 'Сдать анализы повторно',
          date: '2026-12-28',
          time: null,
          done: true,
          note: '',
          createdAt: '2026-12-20T10:00:00.000Z',
          updatedAt: '2026-12-20T10:00:00.000Z',
        },
        {
          id: 't3',
          title: 'Купить протеин',
          date: '2026-12-30',
          time: null,
          done: false,
          note: 'анализы не нужны',
          tags: [],
          createdAt: '2026-12-20T10:00:00.000Z',
          updatedAt: '2026-12-20T10:00:00.000Z',
        },
        ...Array.from({ length: 6 }, (_, i) => ({
          id: `test_task_${i + 1}`,
          title: `Тест задача ${i + 1}`,
          date: '2026-12-29',
          time: null,
          done: false,
          note: '',
          createdAt: '2026-12-20T10:00:00.000Z',
          updatedAt: '2026-12-20T10:00:00.000Z',
        })),
      ],
    }),
  );
}

beforeEach(() => {
  localStorage.clear();
  dataMocks.loadExerciseCatalogV2.mockReset().mockReturnValue(EXERCISE_FIXTURES);
  dataMocks.getExerciseV2Enrichment.mockReset().mockImplementation((ex: { id: string }) => ({
    legacyId: LEGACY_BY_EXERCISE[ex.id] ?? null,
  }));
  dataMocks.getExerciseByIdFull.mockReset().mockImplementation((id: string) => LEGACY_EXERCISES[id]);
  dataMocks.muscleLabelRu.mockReset().mockImplementation((m: string) => MUSCLE_LABELS[m] ?? m);
  dataMocks.equipmentLabelRu.mockReset().mockImplementation((e: string) => EQUIPMENT_LABELS[e] ?? e);
  dataMocks.loadSessions.mockReset().mockReturnValue([]);
  dataMocks.collectAgenda.mockReset().mockReturnValue([]);
  dataMocks.readAgendaSources.mockReset().mockReturnValue(AGENDA_SOURCES_MOCK);
  dataMocks.agendaSourceMeta.mockReset().mockImplementation((id: string) => ({
    id,
    label: AGENDA_SOURCE_LABELS[id] ?? id,
  }));
  dataMocks.getBiomechCatalog.mockReset().mockReturnValue(BIOMECH_FIXTURES);
  seedBaseStorage();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('desktop-data-search', () => {
  it('1. normalizeDesktopDataQuery: регистр, ё→е, пробелы', () => {
    expect(normalizeDesktopDataQuery('  ЖИМ   ШТАНГИ ЛЁЖА  ')).toBe('жим штанги лежа');
    expect(normalizeDesktopDataQuery('Ёлка')).toBe('елка');
    expect(normalizeDesktopDataQuery('')).toBe('');
  });

  it('2. пустой и короткий запрос: [] без загрузчиков и чтения localStorage', async () => {
    const getItemSpy = vi.spyOn(localStorage, 'getItem');
    const catalogCallsBefore = dataMocks.loadExerciseCatalogV2.mock.calls.length;

    await expect(searchDesktopData('')).resolves.toEqual([]);
    await expect(searchDesktopData('a')).resolves.toEqual([]);
    await expect(searchDesktopData('  я  ')).resolves.toEqual([]);
    await expect(searchDesktopData('я')).resolves.toEqual([]);

    expect(dataMocks.loadExerciseCatalogV2.mock.calls.length).toBe(catalogCallsBefore);
    expect(dataMocks.getExerciseByIdFull).not.toHaveBeenCalled();
    expect(dataMocks.loadSessions).not.toHaveBeenCalled();
    expect(dataMocks.collectAgenda).not.toHaveBeenCalled();
    expect(dataMocks.getBiomechCatalog).not.toHaveBeenCalled();
    expect(getItemSpy).not.toHaveBeenCalled();
  });

  it('3. упражнения: RU-название из legacyId, мышцы, маршрут, порядок prefix→substring, ё/регистр', async () => {
    const hits = await searchDesktopData('жим');
    const exercises = hits.filter((hit) => hit.kind === 'exercise');
    expect(exercises.map((hit) => hit.title)).toEqual([
      'Жим штанги лёжа',
      'Жим штанги на наклонной скамье',
      'Французский жим',
    ]);
    expect(exercises[0]).toMatchObject({
      id: 'exercise:bench_press',
      kind: 'exercise',
      subtitle: 'Упражнение · Грудь',
      route: { tab: 'training', subTab: 'library' },
    });
    expect(exercises[0].keywords).toContain('жим штанги лежа');

    const yo = await searchDesktopData('ЛЁЖА');
    expect(yo.some((hit) => hit.id === 'exercise:bench_press' && hit.title === 'Жим штанги лёжа')).toBe(true);

    const chest = await searchDesktopData('chest');
    const chestIds = chest.filter((hit) => hit.kind === 'exercise').map((hit) => hit.id);
    expect(chestIds).toContain('exercise:bench_press');
    expect(chestIds).toContain('exercise:incline_press');
  });

  it('4. продукты: FOOD_DB, ккал/100 г, маршрут, пропуск без имени, лимит вида', async () => {
    const hits = await searchDesktopData('овсян');
    expect(hits.find((hit) => hit.id === 'food:oats')).toEqual({
      id: 'food:oats',
      kind: 'food',
      title: 'Овсяные хлопья',
      subtitle: 'Продукт · 352 ккал/100 г',
      route: { tab: 'nutrition', subTab: 'diary' },
      keywords: ['овсяные хлопья', 'grain'],
    });

    const chicken = await searchDesktopData('курин');
    const foodHits = chicken.filter((hit) => hit.kind === 'food');
    expect(foodHits.length).toBe(5);
    expect(chicken.some((hit) => hit.title === '')).toBe(false);

    const chicken2 = await searchDesktopData('курин', { limitPerKind: 2 });
    expect(chicken2.filter((hit) => hit.kind === 'food').length).toBe(2);
  });

  it('5. анализы: уникальные маркеры дневника, число записей, поиск по коду', async () => {
    const hits = await searchDesktopData('ферр');
    const lab = hits.find((hit) => hit.kind === 'lab');
    expect(lab).toMatchObject({
      id: 'lab:ferritin',
      kind: 'lab',
      title: 'Ферритин',
      subtitle: 'Анализ · 2 записей',
      route: { tab: 'labs', subTab: 'diary' },
    });

    const byCode = await searchDesktopData('cbc');
    expect(byCode.some((hit) => hit.id === 'lab:cbc' && hit.title === 'Анализ крови')).toBe(true);
  });

  it('6. заметки: localStorage, скрытие замка и корзины, ё→е, deep-link', async () => {
    const hits = await searchDesktopData('ОТЧЁТ');
    const notes = hits.filter((hit) => hit.kind === 'note');
    expect(notes.length).toBe(1);
    expect(notes[0]).toMatchObject({
      id: 'note:n1/a b',
      kind: 'note',
      title: 'Суточный отчёт',
      subtitle: 'Заметка · 2026-12-20',
      route: { tab: 'notes', subTab: 'note:n1%2Fa%20b' },
    });
    expect(hits.some((hit) => hit.id === 'note:secret')).toBe(false);
    expect(hits.some((hit) => hit.id === 'note:deleted')).toBe(false);

    const yo = await searchDesktopData('емкость');
    expect(yo.some((hit) => hit.id === 'note:yo' && hit.title === 'Ёмкость для воды')).toBe(true);
  });

  it('7. задачи: заголовок/теги/заметка, невыполненные выше, deep-link и подпись', async () => {
    const hits = await searchDesktopData('анализы');
    const tasks = hits.filter((hit) => hit.kind === 'task');
    expect(tasks.map((hit) => hit.id)).toEqual(['task:t/1', 'task:t2', 'task:t3']);
    expect(tasks[0]).toMatchObject({
      kind: 'task',
      title: 'Сдать анализы',
      subtitle: 'Задача · 2026-12-31 09:30',
      route: { tab: 'calendar', subTab: 'task:2026-12-31:t%2F1' },
    });
    expect(tasks[1].subtitle).toBe('Задача · 2026-12-28');

    const byTag = await searchDesktopData('здоровье');
    expect(byTag.some((hit) => hit.id === 'task:t/1')).toBe(true);
  });

  it('8. статьи: статический манифест, категория и маршрут', async () => {
    const hits = await searchDesktopData('тренболон');
    const article = hits.find((hit) => hit.kind === 'article');
    expect(article).toMatchObject({
      id: 'article:trenbolone-kidneys',
      kind: 'article',
      title: 'Как Тренболон влияет на почки: механизм нефротоксичности',
      subtitle: 'Статья · Фарма',
      route: { tab: 'articles', subTab: null },
    });
    expect(DESKTOP_DATA_KIND_LABELS).toEqual({
      exercise: 'Упражнение',
      food: 'Продукт',
      lab: 'Анализ',
      note: 'Заметка',
      task: 'Задача',
      article: 'Статья',
      workout: 'Тренировка',
      supplement: 'Добавка',
      calendar: 'Событие',
      biomech: 'Биомеханика',
    });
  });

  it('9. порядок групп, limitPerKind и limit, уникальность id', async () => {
    const hits = await searchDesktopData('анализ', { limitPerKind: 1 });
    expect(hits.map((hit) => hit.kind)).toEqual(['lab', 'note', 'task', 'article']);
    const ids = hits.map((hit) => hit.id);
    expect(new Set(ids).size).toBe(ids.length);

    const limited = await searchDesktopData('анализ', { limitPerKind: 1, limit: 2 });
    expect(limited.map((hit) => hit.kind)).toEqual(['lab', 'note']);
    expect(limited.length).toBe(2);
  });

  it('10. дефолтные лимиты: ≤5 на вид и ≤20 всего', async () => {
    const hits = await searchDesktopData('тест');
    expect(hits.length).toBe(20);
    const counts = hits.reduce<Record<string, number>>((acc, hit) => {
      acc[hit.kind] = (acc[hit.kind] ?? 0) + 1;
      return acc;
    }, {});
    expect(counts).toEqual({ exercise: 5, food: 5, lab: 5, note: 5 });

    const capped = await searchDesktopData('тест', { limitPerKind: 99, limit: 99 });
    expect(capped.length).toBe(20);
    const cappedCounts = capped.reduce<Record<string, number>>((acc, hit) => {
      acc[hit.kind] = (acc[hit.kind] ?? 0) + 1;
      return acc;
    }, {});
    expect(Math.max(...Object.values(cappedCounts))).toBeLessThanOrEqual(5);
  });

  it('11. повреждённое хранилище не бросает исключение', async () => {
    localStorage.setItem('he_lab_diary', '{"broken":');
    localStorage.setItem('he_coach_notes', '{"version":1,"items":"not-array"}');
    localStorage.setItem('he_coach_planner', 'not json');
    await expect(searchDesktopData('щщщ')).resolves.toEqual([]);

    localStorage.setItem('he_lab_diary', '{"not":"array"}');
    localStorage.setItem('he_coach_notes', '{bad');
    localStorage.setItem('he_coach_planner', '[]');
    await expect(searchDesktopData('щщщ')).resolves.toEqual([]);

    const food = await searchDesktopData('овсян');
    expect(food.some((hit) => hit.id === 'food:oats')).toBe(true);
  });

  it('12. ошибка одного провайдера не ломает остальные виды', async () => {
    dataMocks.loadExerciseCatalogV2.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    const hits = await searchDesktopData('овсян');
    expect(hits.some((hit) => hit.id === 'food:oats')).toBe(true);
  });

  it('13. тренировки: сессии журнала, фокус/упражнения/дата/подходы, лимит вида', async () => {
    dataMocks.loadSessions.mockReturnValue([
      {
        sessionId: 's1',
        date: '2026-12-30',
        startTime: '18:00',
        focus: 'Ноги',
        exercises: [{ exerciseName: 'Приседания со штангой' }, { exerciseName: 'Жим ногами' }],
        totalSets: 12,
        notes: 'тяжёлая сессия',
      },
      {
        sessionId: 's2',
        date: '2026-12-27',
        startTime: '10:00',
        focus: 'Верх тела',
        exercises: [{ exerciseName: 'Жим лёжа' }],
        totalSets: 9,
        notes: '',
      },
      {
        sessionId: 's3',
        date: '2026-12-26',
        startTime: '09:00',
        focus: '',
        exercises: [{ exerciseName: 'Планка' }],
        totalSets: 4,
        notes: '',
      },
      ...Array.from({ length: 7 }, (_, i) => ({
        sessionId: `sw${i + 1}`,
        date: '2026-12-20',
        startTime: '12:00',
        focus: `Силовая ${i + 1}`,
        exercises: [{ exerciseName: 'Тяга' }],
        totalSets: 5,
        notes: '',
      })),
    ]);

    const byExercise = await searchDesktopData('присед');
    const squat = byExercise.find((hit) => hit.id === 'workout:s1');
    expect(squat).toMatchObject({
      id: 'workout:s1',
      kind: 'workout',
      title: 'Ноги',
      subtitle: 'Тренировка · 2026-12-30 · Приседания со штангой, Жим ногами · подходов: 12',
      route: { tab: 'training', subTab: 'diary' },
    });
    expect(squat?.keywords).toContain('приседания со штангой');
    expect(squat?.keywords).toContain('тяжелая сессия');

    const byFocus = await searchDesktopData('верх');
    expect(byFocus.some((hit) => hit.id === 'workout:s2' && hit.title === 'Верх тела')).toBe(true);

    const byNote = await searchDesktopData('тяжел');
    expect(byNote.some((hit) => hit.id === 'workout:s1')).toBe(true);

    const fallbackTitle = await searchDesktopData('планка');
    const plank = fallbackTitle.find((hit) => hit.id === 'workout:s3');
    expect(plank).toMatchObject({ title: 'Планка', subtitle: 'Тренировка · 2026-12-26 · Планка · подходов: 4' });

    const limited = await searchDesktopData('силовая');
    const workoutHits = limited.filter((hit) => hit.kind === 'workout');
    expect(workoutHits.length).toBe(5);
    expect(workoutHits.map((hit) => hit.id)).toEqual([
      'workout:sw1',
      'workout:sw2',
      'workout:sw3',
      'workout:sw4',
      'workout:sw5',
    ]);
  });

  it('14. добавки: план поддержки и дневник приёма, имена каталога, маршруты и повреждённый JSON', async () => {
    localStorage.setItem('he_support_plan_result', JSON.stringify(['creatine', 'magnesium']));
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([
        { date: '2026-12-30', substances: { magnesium: { taken: true }, omega3: { taken: true } } },
        { date: '2026-12-29', substances: { creatine: { taken: true } } },
      ]),
    );

    const creatine = await searchDesktopData('креат');
    const creatineHit = creatine.find((hit) => hit.id === 'supplement:creatine');
    expect(creatineHit).toMatchObject({
      id: 'supplement:creatine',
      kind: 'supplement',
      title: 'Креатин',
      subtitle: 'Добавка · в плане поддержки',
      route: { tab: 'support', subTab: 'calculator' },
    });
    expect(creatineHit?.keywords).toContain('creatine');

    const magnesium = await searchDesktopData('магн');
    expect(
      magnesium.some(
        (hit) => hit.id === 'supplement:magnesium' && hit.title === 'Магний' && hit.route.subTab === 'calculator',
      ),
    ).toBe(true);

    const omega = await searchDesktopData('омег');
    const omegaHit = omega.find((hit) => hit.id === 'supplement:omega3');
    expect(omegaHit).toMatchObject({
      id: 'supplement:omega3',
      kind: 'supplement',
      subtitle: 'Добавка · в дневнике приёма',
      route: { tab: 'support', subTab: 'diary' },
    });
    expect(omegaHit?.title.startsWith('Омега-3')).toBe(true);

    // Фолбэк he_general_plan, когда he_support_plan_result отсутствует.
    localStorage.removeItem('he_support_plan_result');
    localStorage.removeItem('he_support_diary');
    localStorage.setItem('he_general_plan', JSON.stringify(['creatine']));
    const fallback = await searchDesktopData('креат');
    expect(fallback.some((hit) => hit.id === 'supplement:creatine' && hit.route.subTab === 'calculator')).toBe(true);

    // Битый JSON не бросает и не даёт выдуманных добавок.
    localStorage.setItem('he_support_plan_result', '{broken');
    localStorage.removeItem('he_support_diary');
    localStorage.removeItem('he_general_plan');
    const broken = await searchDesktopData('креат');
    expect(broken.some((hit) => hit.kind === 'supplement')).toBe(false);
  });

  it('15. календарь: авто-события планёра, окно дат, источник, дедупликация и done-порядок', async () => {
    dataMocks.collectAgenda.mockReturnValue([
      {
        id: 'agenda:labs:2026-12-31',
        source: 'labs',
        date: '2026-12-31',
        time: '09:00',
        title: 'Анализы · контроль',
        detail: 'Ферритин, АЛТ',
        done: false,
      },
      {
        id: 'agenda:labs:2026-12-31',
        source: 'labs',
        date: '2026-12-31',
        time: '09:00',
        title: 'Анализы · контроль',
        detail: 'Ферритин, АЛТ',
        done: false,
      },
      {
        id: 'agenda:labs:2027-01-01',
        source: 'labs',
        date: '2027-01-01',
        time: '',
        title: 'Анализы · контроль',
        detail: 'Повтор',
        done: true,
      },
      {
        id: 'agenda:supplements:2026-12-31:morning',
        source: 'supplements',
        date: '2026-12-31',
        time: '08:30',
        title: 'БАДы · утро',
        detail: 'Креатин, Магний',
        done: true,
      },
      ...Array.from({ length: 7 }, (_, i) => ({
        id: `agenda:weigh:${i}`,
        source: 'weigh',
        date: '2027-01-02',
        time: '07:00',
        title: `Взвешивание ${i + 1}`,
        detail: '',
        done: false,
      })),
    ]);

    const control = await searchDesktopData('контроль');
    const calendarHits = control.filter((hit) => hit.kind === 'calendar');
    expect(calendarHits.map((hit) => hit.id)).toEqual([
      'calendar:agenda:labs:2026-12-31',
      'calendar:agenda:labs:2027-01-01',
    ]);
    expect(calendarHits[0]).toMatchObject({
      id: 'calendar:agenda:labs:2026-12-31',
      kind: 'calendar',
      title: 'Анализы · контроль',
      subtitle: 'Событие · 2026-12-31 09:00 · Ферритин, АЛТ',
      route: { tab: 'calendar', subTab: null },
    });
    expect(calendarHits[0].keywords).toContain('анализы');
    expect(calendarHits[0].keywords).toContain('ферритин, алт');

    const byDetail = await searchDesktopData('ферритин');
    expect(byDetail.some((hit) => hit.id === 'calendar:agenda:labs:2026-12-31')).toBe(true);

    const today = localIsoDate();
    expect(dataMocks.collectAgenda).toHaveBeenCalledWith(expect.anything(), {
      from: shiftIsoDate(today, -7),
      to: shiftIsoDate(today, 21),
      today,
      sources: AGENDA_SOURCES_MOCK,
      locale: 'ru',
    });

    const weighed = await searchDesktopData('взвешивание');
    expect(weighed.filter((hit) => hit.kind === 'calendar').length).toBe(5);
  });

  it('16. биомеханика: каталог упражнений, RU/EN имена, категория, маршрут и пустой каталог', async () => {
    const squat = await searchDesktopData('присед');
    const biomechHits = squat.filter((hit) => hit.kind === 'biomech');
    expect(biomechHits.length).toBe(5);
    expect(biomechHits[0]).toMatchObject({
      id: 'biomech:ex_barbell_back_squat_high_bar_001',
      kind: 'biomech',
      title: 'Приседания со штангой на спине (High-Bar)',
      subtitle: 'Биомеханика · barbell',
      route: { tab: 'training', subTab: 'intelligence' },
    });
    expect(biomechHits[0].keywords).toContain('barbell_back_squat_high_bar');
    expect(biomechHits[0].keywords).toContain('barbell back squat (high-bar)');
    expect(biomechHits[0].keywords).toContain('powerlifting');

    const deadlift = await searchDesktopData('deadlift');
    expect(deadlift.find((hit) => hit.kind === 'biomech')).toMatchObject({
      id: 'biomech:ex_conventional_deadlift_001',
      title: 'Становая тяга (классика)',
    });

    dataMocks.getBiomechCatalog.mockReturnValueOnce([]);
    const empty = await searchDesktopData('присед');
    expect(empty.some((hit) => hit.kind === 'biomech')).toBe(false);
  });

  it('17. ошибки провайдеров календаря и биомеханики изолированы', async () => {
    dataMocks.collectAgenda.mockImplementationOnce(() => {
      throw new Error('agenda boom');
    });
    dataMocks.getBiomechCatalog.mockImplementationOnce(() => {
      throw new Error('biomech boom');
    });
    const hits = await searchDesktopData('овсян');
    expect(hits.some((hit) => hit.id === 'food:oats')).toBe(true);

    dataMocks.loadSessions.mockImplementationOnce(() => {
      throw new Error('workout boom');
    });
    localStorage.setItem('he_support_plan_result', JSON.stringify(['creatine']));
    const withSupplement = await searchDesktopData('креат');
    expect(withSupplement.some((hit) => hit.id === 'supplement:creatine')).toBe(true);
  });
});
