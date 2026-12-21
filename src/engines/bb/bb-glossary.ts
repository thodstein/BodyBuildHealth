/**
 * bb-glossary.ts — глоссарий ББ-авто (D-05, 2026-12-21).
 * ≥40 терминов простым языком; используется в UI-карточке «Глоссарий» и печати/экспорте.
 */
export interface BBGlossaryTerm {
  id: string;
  term: string;
  category: 'volume' | 'effort' | 'programming' | 'technique' | 'recovery' | 'nutrition' | 'ped' | 'trust';
  shortRu: string;
}

export const BB_GLOSSARY: BBGlossaryTerm[] = [
  {
    id: '1rm',
    term: '1ПМ (1RM)',
    category: 'volume',
    shortRu: 'Максимальный вес, который можно поднять на одно повторение с полной амплитудой.',
  },
  {
    id: 'e1rm',
    term: 'e1RM',
    category: 'volume',
    shortRu: 'Расчётный (оценочный) 1ПМ по формуле Эпли/Бжицки из веса и числа повторов.',
  },
  {
    id: 'set',
    term: 'Рабочий сет',
    category: 'volume',
    shortRu: 'Подход упражнения, выполненный близко к целевому усилию; разминка в объём не входит.',
  },
  {
    id: 'reps',
    term: 'Повторы',
    category: 'volume',
    shortRu: 'Число повторений в подходе; диапазон задаёт ориентир, а не жёсткий план.',
  },
  {
    id: 'volume',
    term: 'Недельный объём',
    category: 'volume',
    shortRu: 'Число рабочих сетов на мышечную группу за неделю — главный управляемый рычаг гипертрофии.',
  },
  {
    id: 'direct_sets',
    term: 'Прямые сеты',
    category: 'volume',
    shortRu: 'Сеты, где целевая мышца — основная (targetMuscle).',
  },
  {
    id: 'effective_sets',
    term: 'Эффективные сеты',
    category: 'volume',
    shortRu: 'Прямые + консервативная доля вторичной работы от многосуставных движений.',
  },
  {
    id: 'tonnage',
    term: 'Тоннаж',
    category: 'volume',
    shortRu: 'Сумма «вес × повторы × сеты»; удобен для тренда, но не равен стимулу мышцы.',
  },
  {
    id: 'mev',
    term: 'MEV',
    category: 'volume',
    shortRu: 'Минимальный эффективный объём — практический стартовый ориентир, не доказанный порог.',
  },
  {
    id: 'mav',
    term: 'MAV',
    category: 'volume',
    shortRu: 'Адаптивный/оптимальный объём — середина диапазона MEV–MRV (эвристика).',
  },
  {
    id: 'mrv',
    term: 'MRV',
    category: 'volume',
    shortRu: 'Максимальный восстановимый объём — верхний кап эвристики, зависит от восстановления/опыта.',
  },
  {
    id: 'mev_calibration',
    term: 'MEV-калибровка',
    category: 'volume',
    shortRu: 'Персональная оценка MEV по недельному росту объёма и сигналам восстановления.',
  },
  {
    id: 'frequency',
    term: 'Частота',
    category: 'programming',
    shortRu: 'Сколько раз мышца тренируется в неделю; при равном объёме не «ключевой фактор».',
  },
  {
    id: 'rir',
    term: 'RIR',
    category: 'effort',
    shortRu: 'Повторы в запасе до отказа: RIR 2 — осталось ~2 повтора; RIR 0 — отказ.',
  },
  {
    id: 'rpe',
    term: 'RPE',
    category: 'effort',
    shortRu: 'Шкала воспринимаемого усилия; в силовом тренинге часто RPE = 10 − RIR.',
  },
  {
    id: 'failure',
    term: 'Отказ',
    category: 'effort',
    shortRu: 'Невозможность выполнить следующий повтор с полной амплитудой; не обязателен при достаточном объёме.',
  },
  {
    id: 'rir_drift',
    term: 'RIR-дрейф',
    category: 'effort',
    shortRu: 'Плавное снижение RIR (рост усилия) по неделям мезоцикла.',
  },
  {
    id: 'double_progression',
    term: 'Двойная прогрессия',
    category: 'programming',
    shortRu: 'Сначала растут повторы до верхней границы, затем вес — снова с нижней границы повторов.',
  },
  {
    id: 'progression',
    term: 'Прогрессия нагрузки',
    category: 'programming',
    shortRu: 'Правило роста веса/повторов/сетов от недели к неделе или по факту дневника.',
  },
  {
    id: 'deload',
    term: 'Делод',
    category: 'programming',
    shortRu: 'Разгрузочная неделя (меньше объёма/выше RIR); доказательная база слабая — инструмент утомления.',
  },
  {
    id: 'mesocycle',
    term: 'Мезоцикл',
    category: 'programming',
    shortRu: 'Блок из нескольких недель (обычно 4–12) с фазами накопления/интенсификации/делода.',
  },
  {
    id: 'microcycle',
    term: 'Микроцикл',
    category: 'programming',
    shortRu: 'Неделя внутри мезоцикла: дни тренировок, распределение мышц и нагрузки.',
  },
  {
    id: 'macrocycle',
    term: 'Макроцикл',
    category: 'programming',
    shortRu: 'Длинный горизонт (сезон/год) с блоками и целями.',
  },
  {
    id: 'split',
    term: 'Сплит',
    category: 'programming',
    shortRu: 'Схема распределения мышечных групп по тренировочным дням недели.',
  },
  {
    id: 'ppl',
    term: 'PPL (Push/Pull/Legs)',
    category: 'programming',
    shortRu: 'Сплит «жим / тяга / ноги», обычно 3 или 6 дней в неделю.',
  },
  {
    id: 'upper_lower',
    term: 'Верх/низ',
    category: 'programming',
    shortRu: 'Сплит на верх тела и низ тела (2–6 дней).',
  },
  {
    id: 'fullbody',
    term: 'Full Body',
    category: 'programming',
    shortRu: 'Круговая схема: всё тело в каждой тренировке (2–5 дней).',
  },
  {
    id: 'specialization',
    term: 'Специализация',
    category: 'programming',
    shortRu: 'Блок с приоритетом 1–2 мышц: у них объём выше, у остальных — поддерживающий.',
  },
  {
    id: 'weak_point',
    term: 'Отстающая группа',
    category: 'programming',
    shortRu: 'Мышца, которой добавляют объём/приоритет по выбору пользователя или диагностике.',
  },
  {
    id: 'periodization',
    term: 'Периодизация',
    category: 'programming',
    shortRu: 'Плановое изменение объёма/интенсивности по фазам; при равном объёме не меняет гипертрофию.',
  },
  {
    id: 'dup',
    term: 'DUP',
    category: 'programming',
    shortRu: 'Волнообразная периодизация по дням/неделям (тяжёлый/средний/лёгкий характер).',
  },
  {
    id: 'tempo',
    term: 'Темп',
    category: 'technique',
    shortRu: 'Нотация фаз повтора «эксцентрика-пауза-концентрика-пауза», например 3-1-1-0.',
  },
  {
    id: 'tut',
    term: 'TUT',
    category: 'technique',
    shortRu: 'Время под нагрузкой за сет; зависит от темпа и числа повторов.',
  },
  {
    id: 'rest',
    term: 'Отдых между сетами',
    category: 'technique',
    shortRu: 'Пауза в секундах; для базы обычно 90–180 с, короткие паузы — приём плотности.',
  },
  {
    id: 'superset',
    term: 'Суперсет',
    category: 'technique',
    shortRu: 'Два упражнения подряд без паузы (антагонисты, одна мышца или гигант-сет).',
  },
  {
    id: 'dropset',
    term: 'Дроп-сет',
    category: 'technique',
    shortRu: 'Снижение веса после подхода и продолжение без отдыха; при равном объёме без доказанного превосходства.',
  },
  {
    id: 'rest_pause',
    term: 'Rest-pause',
    category: 'technique',
    shortRu: 'Короткая пауза 10–20 с внутри подхода для добора повторов.',
  },
  {
    id: 'myo_reps',
    term: 'Myo-reps',
    category: 'technique',
    shortRu: 'Активационный сет + мини-сеты с короткими паузами; практический тайм-эффективный метод.',
  },
  {
    id: 'bfr',
    term: 'BFR (окклюзия)',
    category: 'technique',
    shortRu: 'Тренировка с ограничением кровотока на лёгких весах; инструмент при ограничениях, не для всех.',
  },
  {
    id: 'fst7',
    term: 'FST-7',
    category: 'technique',
    shortRu: '7-сетовый финишер с короткими паузами; способ добрать объём, не «больше роста» при равном объёме.',
  },
  {
    id: 'gvt',
    term: 'GVT',
    category: 'technique',
    shortRu: 'German Volume Training — 10×10 на упражнение; высокая утомляемость, практическая методика.',
  },
  {
    id: 'rom',
    term: 'Амплитуда (ROM)',
    category: 'technique',
    shortRu: 'Диапазон движения в упражнении; полная амплитуда — дефолт.',
  },
  {
    id: 'lengthened_partial',
    term: 'Lengthened partials',
    category: 'technique',
    shortRu: 'Частичные повторы в растянутом положении; данные смешанные, опция/акцент.',
  },
  {
    id: 'autoregulation',
    term: 'Ауторегуляция',
    category: 'recovery',
    shortRu: 'Подстройка объёма/веса/RIR по факту выполнения, сну/HRV/боли и самочувствию.',
  },
  {
    id: 'readiness',
    term: 'Готовность',
    category: 'recovery',
    shortRu: 'Compliance/самочувствие/HRV/сон/стресс/боль; мягко влияет на объём и делод.',
  },
  {
    id: 'acwr',
    term: 'ACWR',
    category: 'recovery',
    shortRu: 'Отношение острой нагрузки к хронической; эвристика мониторинга, не медицинский порог.',
  },
  {
    id: 'hrv',
    term: 'HRV',
    category: 'recovery',
    shortRu: 'Вариабельность сердечного ритма (RMSSD) относительно личной базы; сырой ориентир восстановления.',
  },
  {
    id: 'replan',
    term: 'Реплан',
    category: 'recovery',
    shortRu: 'Пересборка остатка мезоцикла по факту дневника (e1RM, RIR, посещаемость).',
  },
  {
    id: 'closed_loop',
    term: 'Замкнутый контур',
    category: 'recovery',
    shortRu: 'Цикл «план → выполнение → дневник → коррекция плана» с явным применением.',
  },
  {
    id: 'provenance',
    term: 'Провенанс',
    category: 'trust',
    shortRu: 'Источник и версия плана, хеш входа, ID и трасса решений — откуда взялись числа.',
  },
  {
    id: 'evidence_level',
    term: 'Уровень доказательности',
    category: 'trust',
    shortRu: 'Мета-анализ/РКИ/обзор/практика/эвристика/нет данных — честная метка у каждого утверждения.',
  },
  {
    id: 'heuristic',
    term: 'Эвристика',
    category: 'trust',
    shortRu: 'Практическое правило без прямых РКИ-доказательств; помечается явно, не выдаётся за факт.',
  },
  {
    id: 'no_data',
    term: '«Нет данных»',
    category: 'trust',
    shortRu: 'Честная пометка, когда источников/измерений недостаточно — вместо выдуманного числа.',
  },
  {
    id: 'surplus',
    term: 'Профицит калорий',
    category: 'nutrition',
    shortRu: 'Избыток энергии; конкретный «оптимальный» диапазон не валидирован.',
  },
  {
    id: 'deficit',
    term: 'Дефицит калорий',
    category: 'nutrition',
    shortRu: 'Недостаток энергии для снижения жира; ориентир темпа 0.5–1%/нед.',
  },
  {
    id: 'recomp',
    term: 'Рекомпозиция',
    category: 'nutrition',
    shortRu: 'Одновременный рост мышц и снижение жира; скромнее у тренированных/стройных.',
  },
  {
    id: 'protein',
    term: 'Белок',
    category: 'nutrition',
    shortRu: 'Ориентир 1.6–2.4 г/кг/сут; выше ~1.6 г/кг дополнительного роста FFM не показано.',
  },
  {
    id: 'creatine',
    term: 'Креатин',
    category: 'nutrition',
    shortRu: 'БАД с доказательной базой (ISSN): повышает внутримышечный креатин и адаптации.',
  },
  {
    id: 'ped',
    term: 'ПЭД/ААС',
    category: 'ped',
    shortRu: 'Препараты, влияющие на результативность/гормоны; слой приложения — только контекст и предупреждения.',
  },
  {
    id: 'pct',
    term: 'ПКТ',
    category: 'ped',
    shortRu: 'Посткурсовая терапия/восстановление; в плане — только контекст режима, не назначение.',
  },
  {
    id: 'harm_reduction',
    term: 'Harm reduction',
    category: 'ped',
    shortRu: 'Снижение вреда: честные предупреждения и отказ от оптимизации дозировок.',
  },
  {
    id: 'peak_week',
    term: 'Пик-неделя',
    category: 'ped',
    shortRu: 'Финальная неделя подготовки к шоу; прямых доказательств превосходства нет — «нет данных/индивидуально».',
  },
  {
    id: 'taper',
    term: 'Тапер',
    category: 'programming',
    shortRu: 'Плановое снижение объёма перед стартом/пиком при сохранении интенсивности.',
  },
  {
    id: 'workmax',
    term: 'workMax',
    category: 'volume',
    shortRu: 'Рабочий максимум на мышцу/движение (кг), от которого считаются веса и капы.',
  },
];

export function bbGlossaryById(id: string): BBGlossaryTerm | null {
  return BB_GLOSSARY.find((t) => t.id === id) || null;
}

export function bbGlossarySearch(query: string): BBGlossaryTerm[] {
  const q = String(query || '')
    .trim()
    .toLowerCase();
  if (!q) return BB_GLOSSARY;
  return BB_GLOSSARY.filter(
    (t) => t.term.toLowerCase().includes(q) || t.shortRu.toLowerCase().includes(q) || t.id.includes(q),
  );
}
