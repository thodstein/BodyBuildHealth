/**
 * joint-ortho-tests.ts — JT W13 (SX-07): библиотека ортопедических тестов + история.
 *
 * Справочная батарея общеизвестных клинических приёмов: описание, как выполнять,
 * что означает (осторожно, «справочно, не диагноз»), сторона L/R, история результатов
 * в `he_joint_ortho_tests_v1`. Тесты выполняет специалист; приложение лишь ведёт записи.
 * Никаких порогов и «норм» без источника; положительный результат — повод для осмотра.
 */
export const ORTHO_TESTS_KEY = 'he_joint_ortho_tests_v1';
export const ORTHO_DISCLAIMER_RU =
  'Справочно, не диагноз: ортопедические тесты выполняет врач или специалист по реабилитации; результат в приложении — только ваша запись для обсуждения на приёме.';

export interface OrthoTestDef {
  id: string;
  name: string;
  nameEn: string;
  region: 'spine' | 'shoulder' | 'hip' | 'knee' | 'ankle' | 'neck' | 'wrist';
  purpose: string;
  howTo: string[];
  positive: string;
  caution: string;
}

export const ORTHO_TESTS: OrthoTestDef[] = [
  {
    id: 'slr',
    name: 'Поднимание прямой ноги (SLR)',
    nameEn: 'Straight leg raise',
    region: 'spine',
    purpose: 'Оценка реакции корешков пояснично-крестцовых нервов при отведении ноги.',
    howTo: [
      'Пациент лежит на спине, нога прямая.',
      'Специалист медленно поднимает ногу до появления привычной боли или ограничения.',
      'Отмечают угол и зону, куда отдаёт боль (нога, стопа).',
    ],
    positive: 'Знакомая боль отдаёт в ногу ниже колена (корешковая реакция) — повод для неврологического осмотра.',
    caution: 'Не выполнять при острой травме, подозрении на перелом или выраженном болевом синдроме без специалиста.',
  },
  {
    id: 'faber',
    name: 'FABER (Patrick)',
    nameEn: 'FABER / Patrick test',
    region: 'hip',
    purpose: 'Оценка боли в области тазобедренного сустава и крестцово-подвздошного сочленения.',
    howTo: [
      'Пациент лежит на спине; пятка одной ноги уложена на колено другой (поза «четвёрки»).',
      'Специалист мягко опускает согнутое колено к кушетке и слегка надавливает на него.',
      'Сравнивают стороны: боль спереди в паху или сзади в ягодице/крестце.',
    ],
    positive:
      'Боль в передней части тазобедренного сустава или в области крестцово-подвздошного сочленения — обсудить с врачом.',
    caution: 'Не давить резко; при боли или ограничении движения прекратить.',
  },
  {
    id: 'thomas',
    name: 'Тест Томаса',
    nameEn: 'Thomas test',
    region: 'hip',
    purpose: 'Косвенная оценка укорочения сгибателей бедра (подвздошно-поясничной и прямой мышцы бедра).',
    howTo: [
      'Пациент лежит на спине, специалист приводит оба колена к груди и фиксирует.',
      'Одну ногу опускают на кушетку, сохраняя вторую у груди.',
      'Смотрят, остаётся ли бедро на кушетке или поднимается, и разогнуто ли колено.',
    ],
    positive:
      'Бедро поднимается над кушеткой или колено не разгибается — признак ограничения; интерпретирует специалист.',
    caution: 'Справочно; при боли в бедре или после операции — только по согласованию с врачом.',
  },
  {
    id: 'trendelenburg',
    name: 'Тест Тренделенбурга',
    nameEn: 'Trendelenburg test',
    region: 'hip',
    purpose: 'Оценка функции мышц-отводящих тазобедренный сустав (средней ягодичной).',
    howTo: [
      'Пациент стоит на одной ноге, стопы без обуви, опора на твёрдой поверхности.',
      'Специалист наблюдает таз в течение нескольких секунд.',
      'Сравнивают подъём/опускание таза на правой и левой ноге.',
    ],
    positive: 'Противоположная сторона таза опускается или пациент балансирует туловищем — обсудить с врачом.',
    caution: 'Держаться рядом; при головокружении или боли прекратить.',
  },
  {
    id: 'empty_can',
    name: 'Empty can (Jobe)',
    nameEn: 'Empty can / Jobe test',
    region: 'shoulder',
    purpose: 'Оценка боли и слабости при отведении руки в лопаточной плоскости.',
    howTo: [
      'Пациент сидит или стоит; рука выпрямлена и отведена примерно на 90° в лопаточной плоскости.',
      'Большой палец направлен вниз, как при опорожнении банки.',
      'Специалист оказывает мягкое сопротивление поднятию руки; сравнивают стороны.',
    ],
    positive: 'Боль или слабость при сопротивлении — обсудить с врачом (не диагноз).',
    caution: 'Не нагружать резко; при острой боли в плече не выполнять.',
  },
  {
    id: 'hawkins',
    name: 'Hawkins–Kennedy',
    nameEn: 'Hawkins–Kennedy test',
    region: 'shoulder',
    purpose: 'Провокационный приём для оценки субакромиальной области плеча.',
    howTo: [
      'Пациент сидит; рука согнута в локте на 90°, плечо согнуто вперёд примерно до 90°.',
      'Специалист мягко выполняет внутреннюю ротацию плеча.',
      'Отмечают появление боли в переднем/наружном плече.',
    ],
    positive: 'Боль в области плеча при внутренней ротации — обсудить с врачом.',
    caution: 'Выполняет специалист; резкие движения недопустимы.',
  },
  {
    id: 'phalen',
    name: 'Тест Фалена',
    nameEn: "Phalen's test",
    region: 'wrist',
    purpose: 'Провокация симптомов в зоне запястного канала (кисть, пальцы).',
    howTo: [
      'Пациент сгибает запястья максимально и соединяет тыльные стороны кистей.',
      'Удерживает положение до 60 секунд (по ощущениям).',
      'Отмечают онемение/покалывание в пальцах.',
    ],
    positive: 'Онемение, покалывание в пальцах (обычно I–III) — повод обратиться к врачу.',
    caution: 'При выраженном онемении или слабости в кисти — к врачу, не «тренировать» тест.',
  },
  {
    id: 'thompson',
    name: 'Тест Томпсона (сжатие голени)',
    nameEn: 'Thompson test',
    region: 'ankle',
    purpose: 'Оценка целостности ахиллова сухожилия.',
    howTo: [
      'Пациент лежит на животе, стопы свешиваются с кушетки.',
      'Специалист сжимает икроножную мышцу рукой.',
      'Наблюдает, появляется ли подошвенное сгибание стопы.',
    ],
    positive: 'Отсутствие подошвенного сгибания стопы при сжатии голени — срочно к врачу.',
    caution: 'Острое повреждение ахилла — без нагрузки; обратиться за медицинской помощью.',
  },
  {
    id: 'neck_rotation',
    name: 'Активное вращение шеи',
    nameEn: 'Active cervical rotation',
    region: 'neck',
    purpose: 'Базовая оценка объёма движений шеи и привычного симптома.',
    howTo: [
      'Пациент сидит, туловище стабильно, голова по центру.',
      'Медленно поворачивает голову вправо и влево до комфортного предела.',
      'Отмечают асимметрию и воспроизведение привычной боли.',
    ],
    positive: 'Ограничение или привычная боль — ориентир для обсуждения с врачом/тренером.',
    caution: 'Не через силу; при головокружении, онемении или слабости — прекратить и обратиться к врачу.',
  },
  {
    id: 'single_leg_squat_test',
    name: 'Присед на одной ноге (наблюдение)',
    nameEn: 'Single-leg squat observation',
    region: 'knee',
    purpose: 'Функциональное наблюдение контроля колена и таза на одной ноге.',
    howTo: [
      'Пациент встаёт на одну ногу, руки на поясе или перед собой.',
      'Медленно приседает до комфортной глубины и возвращается.',
      'Специалист наблюдает направление колена относительно стопы и наклон таза.',
    ],
    positive: 'Выраженное заваливание колена внутрь или перекос таза — повод для разбора техники и осмотра.',
    caution: 'При боли в колене не выполнять; это наблюдение, а не диагноз.',
  },
];

export const ORTHO_TEST_IDS = ORTHO_TESTS.map((t) => t.id);

export function orthoTestById(id: string): OrthoTestDef | undefined {
  return ORTHO_TESTS.find((t) => t.id === id);
}

export type OrthoResultValue = 'positive' | 'negative' | 'unclear';

export const ORTHO_RESULT_LABELS: Record<OrthoResultValue, { ru: string; en: string }> = {
  positive: { ru: 'Положительный', en: 'Positive' },
  negative: { ru: 'Отрицательный', en: 'Negative' },
  unclear: { ru: 'Неясно', en: 'Unclear' },
};

export interface OrthoTestResult {
  id: string;
  testId: string;
  date: string;
  side: 'left' | 'right' | 'both';
  result: OrthoResultValue;
  note?: string;
  createdAt: string;
}

function storageGet(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(ORTHO_TESTS_KEY);
  } catch {
    return null;
  }
}

function storageSet(v: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(ORTHO_TESTS_KEY, v);
  } catch {
    /* ignore */
  }
}

export function validateOrthoResult(raw: Partial<OrthoTestResult>): {
  ok: boolean;
  errors: string[];
  entry?: OrthoTestResult;
} {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['Запись должна быть объектом'] };
  const testId = typeof raw.testId === 'string' ? raw.testId.trim() : '';
  if (!orthoTestById(testId)) errors.push('Неизвестный тест');
  const date = typeof raw.date === 'string' ? raw.date.trim() : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push('Дата должна быть в формате YYYY-MM-DD');
  const side = raw.side;
  if (side !== 'left' && side !== 'right' && side !== 'both') errors.push('Сторона: left/right/both');
  const result = raw.result;
  if (result !== 'positive' && result !== 'negative' && result !== 'unclear')
    errors.push('Результат: positive/negative/unclear');
  let note: string | undefined;
  if (raw.note !== undefined && raw.note !== null) {
    if (typeof raw.note !== 'string') errors.push('Заметка должна быть строкой');
    else if (raw.note.trim()) note = raw.note.trim().slice(0, 400);
  }
  if (errors.length > 0) return { ok: false, errors };
  const createdAt = typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : new Date().toISOString();
  const id = typeof raw.id === 'string' && raw.id ? raw.id : `${testId}|${date}|${side}|${createdAt}`;
  const entry: OrthoTestResult = {
    id,
    testId,
    date,
    side: side as OrthoTestResult['side'],
    result: result as OrthoResultValue,
    createdAt,
  };
  if (note) entry.note = note;
  return { ok: true, errors: [], entry };
}

export function loadOrthoResults(): OrthoTestResult[] {
  const raw = storageGet();
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: OrthoTestResult[] = [];
    for (const item of parsed) {
      const res = validateOrthoResult(item as Partial<OrthoTestResult>);
      if (res.ok && res.entry) out.push(res.entry);
    }
    return out.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export function saveOrthoResult(input: Partial<OrthoTestResult>): {
  ok: boolean;
  errors: string[];
  list: OrthoTestResult[];
} {
  const res = validateOrthoResult(input);
  if (!res.ok || !res.entry) return { ok: false, errors: res.errors, list: loadOrthoResults() };
  const list = [res.entry, ...loadOrthoResults()];
  storageSet(JSON.stringify(list));
  return { ok: true, errors: [], list };
}

export function deleteOrthoResult(id: string): OrthoTestResult[] {
  const list = loadOrthoResults().filter((r) => r.id !== id);
  storageSet(JSON.stringify(list));
  return list;
}

/** Последний результат по каждому тесту (для списка «батареи»). */
export function latestOrthoResults(): Record<string, OrthoTestResult | undefined> {
  const out: Record<string, OrthoTestResult | undefined> = {};
  for (const r of loadOrthoResults()) {
    if (!out[r.testId]) out[r.testId] = r;
  }
  return out;
}
