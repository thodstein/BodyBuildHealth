/**
 * arm-glossary.ts — русский глоссарий ARM (армрестлинг/армлифтинг) для объяснений (ARM-R05).
 *
 * Назначение: единый источник определений терминов, которые встречаются в плане,
 * объяснениях, печати и UI (`scope: 'term'`). Каждый термин: termId, title,
 * shortDef (1 строка), body (2–4 предложения: что это, зачем в ARM, где смотреть),
 * relatedTerms (только существующие termId), source (модуль/правила/практика).
 *
 * Честность: числа и лимиты описаны как «практика/эвристика», если это число
 * проекта, а не норма из исследования; PMID/DOI здесь не выдумываются — ссылки
 * на исследования живут в `arm-methodology.ts` / `arm-exercise-why.ts`.
 * Чистый детерминированный модуль: без времени, RNG, storage и UI.
 */

export interface ArmGlossaryTerm {
  /** Стабильный id (латиница/дефис). */
  termId: string;
  /** Заголовок (термин и расшифровка). */
  title: string;
  /** Короткое определение (1 строка для подсказки/шита). */
  shortDef: string;
  /** Развёрнутое объяснение: что это, зачем в ARM, где смотреть. */
  body: string;
  /** Связанные termId (только из этого глоссария). */
  relatedTerms: string[];
  /** Источник определения: модуль репозитория, правила или «практика». */
  source?: string;
}

const RULEBOOK_SOURCE = 'arm-rulebook.ts (снимки WAF 2026 / Armlifting USA General Rules)';
const METHOD_SOURCE = 'arm-methodology.ts (практика/эвристика; уровни доказательности — в тексте принципов)';
const TYPES_SOURCE = 'arm-types.ts / arm-builder.engine.ts';
const TRAINING_SOURCE = 'методика ARM: arm-builder.engine.ts / arm-periodization.engine.ts';

export const ARM_GLOSSARY: ArmGlossaryTerm[] = [
  {
    termId: 'mev',
    title: 'MEV — минимальный эффективный объём',
    shortDef: 'Нижняя граница недельных подходов, с которой начинается рост адаптации.',
    body:
      'MEV (minimum effective volume) — минимум рабочих подходов на мышцу в неделю, ниже которого стимул считают недостаточным. ' +
      'В ARM-плане MEV двигает нижний клэмп цели и MEV-floor финализатора; значения — ориентир проекта (практика/эвристика), ' +
      'а не измеренная норма для армрестлинга.',
    relatedTerms: ['mav', 'mrv', 'volume-sets', 'effective-sets'],
    source: 'arm-volume-landmarks.engine.ts / arm-builder.engine.ts — ' + METHOD_SOURCE,
  },
  {
    termId: 'mav',
    title: 'MAV — максимальный адаптивный объём',
    shortDef: 'Зона объёма, где стимул ещё растёт без непомерной усталости.',
    body:
      'MAV (maximum adaptive volume) — середина шкалы объёма между MEV и MRV: ориентир, вокруг которого план собирает ' +
      'недельные подходы. В движке MAV — практический ориентир (эвристика), а не доказанная точка оптимума для каждого атлета.',
    relatedTerms: ['mev', 'mrv', 'volume-sets'],
    source: 'arm-volume-landmarks.engine.ts — ' + METHOD_SOURCE,
  },
  {
    termId: 'mrv',
    title: 'MRV — максимальный восстановимый объём',
    shortDef: 'Верхняя граница недельного объёма, за которой восстановление не успевает.',
    body:
      'MRV (maximum recoverable volume) — потолок недельных подходов на мышцу, который вы восстанавливаете при текущем сне, ' +
      'стрессе и питании. В плане MRV ограничивает финализатор и спецблоки; это ориентир и эвристика проекта, а не медицинский порог.',
    relatedTerms: ['mev', 'mav', 'volume-sets', 'effective-sets', 'readiness'],
    source: 'arm-volume-landmarks.engine.ts / arm-builder.engine.ts — ' + METHOD_SOURCE,
  },
  {
    termId: 'volume-sets',
    title: 'Объём (рабочие сеты)',
    shortDef: 'Сумма рабочих подходов на мышцу за неделю.',
    body:
      'Недельный объём считают по рабочим (не разминочным) подходам: прямой объём мышцы плюс косвенный вклад смежных движений. ' +
      'В плане это основа прогрессии; разминочные подходы и активация в объём не входят.',
    relatedTerms: ['effective-sets', 'mev', 'mav', 'mrv'],
    source: 'arm-volume.engine.ts — ' + METHOD_SOURCE,
  },
  {
    termId: 'effective-sets',
    title: 'Эффективные сеты',
    shortDef: 'Подходы, реально дающие стимул мышце (прямые и косвенные с весом).',
    body:
      'Эффективные подходы — рабочие сеты с достаточной близостью к отказу и релевантной нагрузкой; косвенные сеты учитываются ' +
      'с понижающим коэффициентом. Движок считает direct/effective/tendon/fatigue-weighted сеты отдельно, чтобы не путать объём с «тоннажем».',
    relatedTerms: ['volume-sets', 'rir', 'tendon-limit'],
    source: 'arm-volume.engine.ts — практика/эвристика проекта',
  },
  {
    termId: 'rir',
    title: 'RIR — повторы в запасе',
    shortDef: 'Сколько повторов осталось до отказа: RIR 2 — «два в запасе».',
    body:
      'RIR (reps in reserve) — субъективный запас повторов до мышечного отказа; RIR 0 означает работу до отказа. ' +
      'В ARM-плане RIR — ориентир для подбора веса и авторегуляции: коридор 1–2 близок к практике гипертрофии/силы, ' +
      'а в опасных позициях (стол, боковое давление, hook) подходы с запасом — практика безопасности. Точность RIR не идеальна.',
    relatedTerms: ['rpe', 'progression', 'workmax', 'hook-cap'],
    source: 'arm-methodology.ts (принцип rir-proximity; Zourdos 2016, Robinson 2024, Refalo 2024, Holmes 2026)',
  },
  {
    termId: 'rpe',
    title: 'RPE — воспринимаемое усилие',
    shortDef: 'Шкала тяжести подхода от 1 до 10 (10 — отказ).',
    body:
      'RPE (rate of perceived exertion) — субъективная оценка тяжести: RPE 8 эквивалентен примерно RIR 2, RPE 10 — отказу. ' +
      'В ARM-плане RPE/RIR используются как ориентир нагрузки и самоконтроля; это шкала самочувствия, а не лабораторная метрика.',
    relatedTerms: ['rir', 'srpe', 'readiness'],
    source: 'arm-methodology.ts (принцип rir-proximity)',
  },
  {
    termId: 'e1rm',
    title: 'e1RM — оценка одноповторного максимума',
    shortDef: 'Расчётный 1RM по весу и числу повторов (приблизительно).',
    body:
      'e1RM (estimated one-rep max) оценивают по подходу с весом и повторами (например, формулой Эпли). ' +
      'В ARM это практическая оценка для процентов и прогрессии: точность зависит от упражнения, пола, стажа и числа повторов, ' +
      'поэтому результат не считают точным измерением.',
    relatedTerms: ['one-rm', 'workmax', 'calibration'],
    source: 'arm-methodology.ts (принцип monitoring-progression; García-Ramos 2021)',
  },
  {
    termId: 'one-rm',
    title: '1RM — одноповторный максимум',
    shortDef: 'Максимальный вес, который можно поднять один раз с полной техникой.',
    body:
      '1RM — фактический максимум на один повтор. В ARM-плане 1RM не требуется постоянно: чаще используют workMax и рабочие ' +
      'диапазоны RIR, а тестовые попытки на максимум — только когда это безопасно и уместно (например, тест-неделя или старт).',
    relatedTerms: ['e1rm', 'workmax', 'calibration', 'test-week'],
    source: 'arm-calibration.engine.ts / ' + METHOD_SOURCE,
  },
  {
    termId: 'workmax',
    title: 'workMax — рабочий максимум',
    shortDef: 'Опорный вес для расчёта процентов нагрузки в плане.',
    body:
      'workMax — рабочий максимум (кг) по мышце или упражнению, от которого билдер считает проценты веса в подходах. ' +
      'Он может прийти из введённых значений, бенчмарков, калибровки или прошлого плана; если workMax не задан, ' +
      'вес в плане — ориентир (оценка), и это честно помечается.',
    relatedTerms: ['calibration', 'e1rm', 'one-rm', 'progression'],
    source: TYPES_SOURCE,
  },
  {
    termId: 'calibration',
    title: 'Калибровка',
    shortDef: 'Замер рабочих максимумов по тестовым подходам.',
    body:
      'Калибровка — протокол замеров (например, подходы на 5–8 повторов с RIR 2 или холды), по которым движок оценивает workMax ' +
      'для мышц и упражнений. Неделя 1 может быть калибровочной (`calibrationPending`): тестовый подход → ввод факта → пересбор плана. ' +
      'Числа калибровки — практические ориентиры, не медицинская норма.',
    relatedTerms: ['workmax', 'test-week', 'e1rm', 'one-rm'],
    source: 'arm-calibration.engine.ts',
  },
  {
    termId: 'test-week',
    title: 'Тест-неделя',
    shortDef: 'Плановая неделя тестов/калибровки каждые N недель.',
    body:
      'Тест-неделя (`testWeekEvery`) вставляет в план блок тестовых упражнений для сверки прогресса и калибровки workMax. ' +
      'Она не равна соревновательному пику: цель — собрать факт для следующего пересбора. Интервал и состав — практика проекта.',
    relatedTerms: ['calibration', 'deload', 'peak', 'progression'],
    source: 'arm-test-week.engine.ts',
  },
  {
    termId: 'progression',
    title: 'Прогрессия нагрузки',
    shortDef: 'Правило, как растут вес, повторы или время холда от недели к неделе.',
    body:
      'Прогрессия задаёт, что считать успехом и когда повышать нагрузку: double progression (повторы в блоке, затем вес), ' +
      'линейная ставка %/нед, wave (тяжёлая/средняя/лёгкая недели) или авто-режим. В плане стиль прогрессии виден в `plan.progressionStyle`; ' +
      'в делод и пик веса обычно не растут.',
    relatedTerms: ['workmax', 'rir', 'deload', 'accumulation', 'intensification'],
    source: 'arm-periodization.engine.ts / arm-builder.engine.ts',
  },
  {
    termId: 'acwr',
    title: 'ACWR — острое/хроническое отношение нагрузки',
    shortDef: 'Отношение нагрузки последних дней к средней за недели.',
    body:
      'ACWR (acute:chronic workload ratio) сравнивает быструю нагрузку (обычно 7 дней) с хронической базой (обычно 28 дней). ' +
      'В ARM-плане высокий ACWR — сигнал снизить объём или сделать разгрузку; это правило практики и эвристика, а не диагноз ' +
      'и не точный прогноз травмы.',
    relatedTerms: ['srpe', 'readiness', 'deload', 'doms'],
    source: 'arm-acwr.engine.ts',
  },
  {
    termId: 'srpe',
    title: 'sRPE — субъективная нагрузка сессии',
    shortDef: 'RPE сессии, умноженный на её длительность (условные единицы нагрузки).',
    body:
      'sRPE (session RPE) — способ оценить нагрузку сессии: воспринимаемое усилие умножают на минуты работы. ' +
      'В ARM-дневнике высокий sRPE служит поводом для авторегуляции (снизить объём/добавить отдых) — это практика, ' +
      'а не лабораторная метрика.',
    relatedTerms: ['rpe', 'acwr', 'readiness'],
    source: 'arm-diary-autoreg.engine.ts / arm-types.ts (diary.srpe)',
  },
  {
    termId: 'readiness',
    title: 'Готовность (readiness)',
    shortDef: 'Светофор состояния: зелёный/жёлтый/красный по сну, HRV, стрессу и самочувствию.',
    body:
      'Готовность сводит сон, HRV, стресс и самочувствие в статус green/yellow/red. Красная готовность в плане — повод сделать ' +
      'первую неделю разгрузочной (практика авторегуляции); жёлтая может применяться только по явному opt-in и честно помечается. ' +
      'Это не медицинская оценка.',
    relatedTerms: ['hrv', 'acwr', 'deload', 'return-to-load', 'doms'],
    source: 'arm-readiness.engine.ts / arm-builder.engine.ts',
  },
  {
    termId: 'hrv',
    title: 'HRV — вариабельность сердечного ритма',
    shortDef: 'Показатель восстановления по разбросу интервалов пульса (мс).',
    body:
      'HRV (heart rate variability) вводится в миллисекундах (или z-отклонением от базы) и влияет на множитель восстановления. ' +
      'Это вспомогательный сигнал, а не диагноз: один высокий или низкий замер не меняет план без контекста сна, стресса и самочувствия.',
    relatedTerms: ['readiness', 'srpe', 'deload'],
    source: 'arm-wearable.engine.ts / arm-volume.engine.ts (recovery input)',
  },
  {
    termId: 'doms',
    title: 'DOMS / мышечная боль',
    shortDef: 'Отложенная болезненность и боль, контролируемые боль-монитором.',
    body:
      'DOMS — отложенная мышечная болезненность после непривычной нагрузки; в ARM отдельно следят за болью локтя, плеча и кисти. ' +
      'Боль-монитор 24/48 ч и чек-ины оценивают динамику (вердикты stop/deload/caution/no_data) как правило прогрессии, ' +
      'а не диагноз. При острой или нарастающей боли — остановиться и обратиться к врачу.',
    relatedTerms: ['readiness', 'acwr', 'return-to-load', 'deload'],
    source: 'arm-pain-monitor.engine.ts / arm-weekly-checkin.engine.ts',
  },
  {
    termId: 'return-to-load',
    title: 'Возврат к нагрузке',
    shortDef: 'Фазы и потолки веса/RIR/холда после перерыва или травмы.',
    body:
      'Возврат к нагрузке задаёт фазы (hold → изометрия → лёгкая нагрузка → набор → возврат → нагрузка) и верхние границы ' +
      'веса (% workMax), RIR и времени холда. Это практика/эвристика проекта, а не медицинское назначение: допуск после травмы — ' +
      'решение врача, при острой боли план не тренировочный.',
    relatedTerms: ['doms', 'readiness', 'deload', 'disclaimer'],
    source: 'arm-return-to-load.engine.ts / arm-types.ts (ArmReturnToLoadApply)',
  },
  {
    termId: 'deload',
    title: 'Делод (разгрузочная неделя)',
    shortDef: 'Неделя со сниженным объёмом/усилием для восстановления.',
    body:
      'Делод снижает объём и близость к отказу (в плане — множитель недели около 0.6, без живого стола). Обычно такая неделя ' +
      'появляется каждые 4 недели (у 50+ — чаще) или после красной готовности/болей. Числа делода — консервативная практика ' +
      'проекта; в методологии к ним подан RCT Pancar 2026 с оговорками.',
    relatedTerms: ['microcycle', 'mesocycle', 'readiness', 'acwr', 'progression'],
    source: 'arm-builder.engine.ts / ' + METHOD_SOURCE + ' (принцип deload)',
  },
  {
    termId: 'taper',
    title: 'Тейпер',
    shortDef: 'Плавное снижение нагрузки перед стартом с сохранением интенсивности.',
    body:
      'Тейпер — окно перед соревнованием, когда объём снижают, а интенсивность и специфику стола сохраняют, чтобы подойти свежим. ' +
      'В ARM-плане есть окна под пики A/B/C; WAF-тейпер длиннее типичного пауэрлифтинг-тейпера, поэтому числа — ориентир, а не норматив.',
    relatedTerms: ['peak', 'peaking', 'deload', 'taper-model'],
    source: 'arm-taper.engine.ts / ' + METHOD_SOURCE + ' (принцип taper; Winwood 2026 SR)',
  },
  {
    termId: 'peak',
    title: 'Пик (старт)',
    shortDef: 'Стартовая точка плана (A/B/C) и фаза вывода на соревновательный максимум.',
    body:
      'Пик — и конкретный старт в календаре (приоритет A/B/C с окном тейпера), и фаза `peaking`, где объём снижен ради свежести ' +
      'и специфики. Мульти-пиковость позволяет вести несколько стартов в одном плане; восстановительная неделя после старта планируется отдельно.',
    relatedTerms: ['peaking', 'taper', 'deload', 'taper-model'],
    source: 'arm-periodization.engine.ts / arm-taper.engine.ts',
  },
  {
    termId: 'mesocycle',
    title: 'Мезоцикл',
    shortDef: 'Блок из нескольких недель с общей фазой и целью.',
    body:
      'Мезоцикл объединяет недели в смысловой блок: база (накопление), силовой блок (интенсификация), разгрузка или пик. ' +
      'В плане это `plan.blocks`/`week.block`; длина блока зависит от цели и календаря, а не является универсальной константой.',
    relatedTerms: ['microcycle', 'block', 'accumulation', 'intensification', 'peaking'],
    source: TRAINING_SOURCE,
  },
  {
    termId: 'microcycle',
    title: 'Микроцикл',
    shortDef: 'Обычно одна неделя плана: фаза, сессии, объём и восстановление.',
    body:
      'Микроцикл — самый мелкий цикл плана, в ARM-планировщике это неделя (`ArmWeek`): её фаза, набор сессий, множитель объёма ' +
      'и стол-режим. Изменения между микроциклами (объём, делод, авторегуляция) объясняются на уровне недели.',
    relatedTerms: ['mesocycle', 'deload'],
    source: TRAINING_SOURCE,
  },
  {
    termId: 'block',
    title: 'Блок (мезо-блок)',
    shortDef: 'Именованный отрезок недель: База, Силовой блок, Разгрузка, Пик.',
    body:
      'Блок задаёт объектив отрезка плана (например, «объём, сухожилия, техника» или «интенсивность, дожим слабых точек»). ' +
      'Блоки строятся по фазам или берутся из именного цикла; сессия и неделя наследуют цель блока.',
    relatedTerms: ['mesocycle', 'microcycle', 'accumulation', 'intensification', 'peaking'],
    source: 'arm-periodization.engine.ts (deriveArmBlocks / cycleBlocksFor)',
  },
  {
    termId: 'accumulation',
    title: 'Накопление',
    shortDef: 'Фаза объёма, техники и адаптации сухожилий.',
    body:
      'Фаза накопления строит базу: недельные подходы, техника, сухожильная адаптация, умеренная интенсивность. ' +
      'В плане это недели с фазой `accumulation`; конкретные объёмы — практика/эвристика движка, а не РКИ по армрестлингу.',
    relatedTerms: ['mesocycle', 'volume-sets', 'intensification'],
    source: TRAINING_SOURCE,
  },
  {
    termId: 'intensification',
    title: 'Интенсификация',
    shortDef: 'Фаза роста интенсивности и силовой специфики.',
    body:
      'Фаза интенсификации поднимает долю тяжёлых подходов и специфичных углов/стола при более умеренном объёме. ' +
      'Цель — дожим слабых точек и силовая готовность перед пиком; переход не является обязательным для всех целей.',
    relatedTerms: ['mesocycle', 'accumulation', 'peaking', 'rir'],
    source: TRAINING_SOURCE,
  },
  {
    termId: 'peaking',
    title: 'Пикирование',
    shortDef: 'Фаза вывода на пик: меньше объёма, больше свежести и специфики.',
    body:
      'Пикирование (`peaking`) снижает объём и усталость, оставляя соревновательный вектор и технику. ' +
      'В отличие от тейпера, это фаза плана; она обычно примыкает к старту и не сочетается с PR-работой.',
    relatedTerms: ['peak', 'taper', 'deload', 'intensification'],
    source: TRAINING_SOURCE,
  },
  {
    termId: 'tendon-limit',
    title: 'Сухожильный лимит',
    shortDef: 'Недельный лимит кондиционирующих сетов для сухожилий (эвристика).',
    body:
      'Лимит ограничивает недельный объём кондиционирующей работы на сухожилия/локоть (ориентир по уровню: 12/16/18/22 сета — ' +
      'внутренняя эвристика репозитория, не число из статьи). Спортивная работа (стол, пронация, кисть) этим лимитом не капается; ' +
      'при боли в локте объём снижают.',
    relatedTerms: ['hook-cap', 'doms', 'return-to-load', 'volume-sets'],
    source: 'arm-tendon-budget.engine.ts / ' + METHOD_SOURCE + ' (принцип tendon-heuristic)',
  },
  {
    termId: 'hook-cap',
    title: 'Hook-cap',
    shortDef: 'Практический недельный кап объёма hook/пронации (по умолчанию 12 сетов).',
    body:
      'Hook-cap ограничивает недельный объём упражнений hook-зоны (сгибатели-пронаторы, медиальный локоть), по умолчанию — 12 сетов ' +
      'в неделю. Это практика/эвристика клуба, а не число из статьи: в методологии hook связан с травмой локтя в exploratory-опросе ' +
      '(OR 2.5, малая выборка), поэтому при боли в локте объём снижают.',
    relatedTerms: ['tendon-limit', 'doms', 'rir', 'biomechanics'],
    source: 'arm-finalize.engine.ts / ' + METHOD_SOURCE + ' (принцип hook-elbow)',
  },
  {
    termId: 'sfr',
    title: 'SFR — стимул/усталость (эвристика)',
    shortDef: 'Оценка 1–5: сколько стимула даёт упражнение на единицу усталости.',
    body:
      'SFR (stimulus-to-fatigue ratio) в каталоге ARM — детерминированная эвристика 1–5 из флагов упражнения (пик, растяжение, пауза, ' +
      'усталость, суставы). Вместе с ней показывают tier S/A/B/C, но это не медицинская норма и не доказательное число — ' +
      'просто ориентир для выбора и ротации.',
    relatedTerms: ['volume-sets', 'tut', 'hook-cap'],
    source: 'arm-exercise-quality.ts (ARM_EXERCISE_QUALITY_SOURCE)',
  },
  {
    termId: 'tut',
    title: 'TUT / темп',
    shortDef: 'Время под нагрузкой и темп выполнения (например, 3-1-1-0).',
    body:
      'TUT (time under tension) — время, которое мышца проводит под нагрузкой; в плане темп задают цифрами (эксцентрика-пауза-концентрика-пауза). ' +
      'В ARM темп используют для контроля техники, паузы в пике и статических акцентов; конкретные цифры — практика проекта, а не универсальная норма.',
    relatedTerms: ['sfr', 'rir', 'hook-cap'],
    source: TYPES_SOURCE + ' / arm-exercise-why.ts (темп/пауза)',
  },
  {
    termId: 'table-time',
    title: 'Стол / table time',
    shortDef: 'Время и доля сессий за соревновательным столом.',
    body:
      'Table time — работа непосредственно за столом (спарринг, старты, удержание, специфичные углы). В плане задаётся доля сессий ' +
      'за столом (`tableRatio`) и недельный режим стола 3/2/1 (умеренный/тяжёлый/стрессовый); практика Кузнецова ориентирует на ≥50% ' +
      'тренировок за столом, но это практика, а не доказанная норма.',
    relatedTerms: ['ready-go', 'sparring', 'table-iq', 'biomechanics'],
    source: 'arm-table.engine.ts / ' + TRAINING_SOURCE,
  },
  {
    termId: 'ready-go',
    title: 'Ready…Go',
    shortDef: 'Команды рефери: «Ready…» — постановка, «Go» — старт.',
    body:
      'Ready…Go — процедура старта: после «Ready» движение запрещено, старт — только по «Go». На тренировках пауза между командами ' +
      'варьируется 1–3 с (практика), чтобы отрабатывать реакцию без фальстарта; в плане есть дриллы реакции и замирания.',
    relatedTerms: ['start-position', 'false-start', 'foul', 'match-phase'],
    source: 'arm-start-strap.engine.ts (START_DRILLS / refereeProcedure)',
  },
  {
    termId: 'start-position',
    title: 'Старт / стартовая позиция',
    shortDef: 'Исходное положение до старта: локоть на подушке, кисть и плечо в линии.',
    body:
      'Старт — позиция до команды: локоть на подушке, плечо над кистью, корпус за рукой, захват закрыт. ' +
      'Правильная стартовая позиция и ось кисть–локоть–плечо — часть техники безопасности (наблюдательные данные связывают ' +
      'разбитую ось и защитную зону с переломами плеча).',
    relatedTerms: ['ready-go', 'biomechanics', 'match-phase', 'false-start'],
    source: 'arm-match-phases.engine.ts / ' + METHOD_SOURCE + ' (принцип specificity-technique)',
  },
  {
    termId: 'strap',
    title: 'Ремень (strap)',
    shortDef: 'Судейский ремень, который надевают после срыва хвата.',
    body:
      'Ремень — штатный элемент правил WAF: после срыва хвата рефери назначает судейский хват, при повторном срыве — ремень ' +
      '(см. §8.5 снимка WAF 2026). В плане ремень — отдельная техника: изометрия, containment, вектор как в борьбе; отказ вязаться — фол.',
    relatedTerms: ['foul', 'ready-go', 'start-position'],
    source: RULEBOOK_SOURCE + ' (WAF §2.13/§8.5)',
  },
  {
    termId: 'foul',
    title: 'Фол',
    shortDef: 'Нарушение правил (отрыв локтя, срыв хвата, неспортивное поведение).',
    body:
      'Фол фиксирует рефери: отрыв локтя, движение до команды, провал плеча, срыв хвата, отказ от ремня, неспортивное поведение. ' +
      'По снимку WAF 2026 (раздел 8) два фола — поражение в схватке, а два предупреждения считаются одним фолом; уточняйте у организаторов.',
    relatedTerms: ['false-start', 'strap', 'ready-go', 'match-phase'],
    source: RULEBOOK_SOURCE + ' (WAF §8)',
  },
  {
    termId: 'false-start',
    title: 'Фальстарт',
    shortDef: 'Движение до команды «Go» после «Ready».',
    body:
      'Фальстарт — начало движения до «Go». В WAF-процедуре это нарушение старта (предупреждение/фол по решению рефери); ' +
      'в плане фальстарты и реакция отслеживаются дриллами (реакция на команду, замирание по свистку).',
    relatedTerms: ['ready-go', 'foul', 'start-position'],
    source: 'arm-start-strap.engine.ts / ' + RULEBOOK_SOURCE,
  },
  {
    termId: 'lms',
    title: 'LMS — Last Man Standing',
    shortDef: 'Формат армлифтинга: открывающий вес обязателен, попытки в отведённую минуту.',
    body:
      'LMS (Last Man Standing) — формат Armlifting USA: открывающий вес обязателен, после вызова даётся 1 минута на попытки внутри неё ' +
      'без ограничения числа попыток, неудачная попытка — выбывание. Используется в прогнозе попыток/платформы; точные правила — в arm-rulebook.',
    relatedTerms: ['flights-and-rounds', 'attempt', 'opener', 'ausa'],
    source: RULEBOOK_SOURCE + ' (Armlifting USA General Rules)',
  },
  {
    termId: 'flights-and-rounds',
    title: 'Flights & Rounds',
    shortDef: 'Формат армлифтинга: 3 раунда, потоки (flights) по весу/категории.',
    body:
      'Flights & Rounds — формат Armlifting USA: три раунда, потоки примерно равного размера (до 14 атлетов), открывающие попытки ' +
      'объявляются на взвешивании, заявка подаётся в течение 60 с, пропуск заявки — шаг +2.5 кг (5 lb) к следующей попытке. ' +
      'Порядок — по возрастанию веса в раунде; детали зашиты в arm-rulebook.',
    relatedTerms: ['lms', 'attempt', 'opener', 'ausa', 'weigh-in'],
    source: RULEBOOK_SOURCE + ' (Armlifting USA General Rules; arm-rulebook ARMLIFTING_USA_2026_FLIGHTS_AND_ROUNDS)',
  },
  {
    termId: 'attempt',
    title: 'Попытка',
    shortDef: 'Одно соревновательное поднятие/удержание заявленного веса.',
    body:
      'Попытка — одно выполнение упражнения на платформе с заявленным весом или временем. В армлифтинге попытки организуют раунды/форматы ' +
      '(LMS, Rising Bar, Flights & Rounds); в ARM-плане попытки прогнозируются движком симуляции по нормативам.',
    relatedTerms: ['opener', 'platform', 'flights-and-rounds', 'lms', 'one-rm'],
    source: 'arm-rulebook.ts / arm-rulebook-simulation.engine.ts',
  },
  {
    termId: 'opener',
    title: 'Opener — открывающая попытка',
    shortDef: 'Первый заявленный вес (или время) на соревновании.',
    body:
      'Opener — стартовая попытка, которую обычно берут надёжно, чтобы зафиксировать результат и войти в борьбу. ' +
      'В форматах Armlifting USA открывающий вес для трёх дисциплин объявляют на взвешивании (Flights & Rounds), а в LMS он обязателен.',
    relatedTerms: ['attempt', 'platform', 'flights-and-rounds', 'lms'],
    source: RULEBOOK_SOURCE,
  },
  {
    termId: 'platform',
    title: 'Платформа (помост)',
    shortDef: 'Соревновательная зона и снаряды армлифтинга; также «шкала платформы».',
    body:
      'Платформа — место выполнения соревновательных упражнений и совокупность стандартных снарядов (RT, Axle, Saxon, Hub и др.). ' +
      'В ARM-плане «шкала платформы» (`PLATFORM_WR`) задаёт ориентиры по весам/нормативам для расчёта процентов; уровни — ориентиры, не универсальные WR.',
    relatedTerms: ['rt', 'axle', 'saxon', 'hub', 'implement-ladder'],
    source: 'arm-platform.engine.ts / arm-rulebook.ts',
  },
  {
    termId: 'rt',
    title: 'RT — Rolling Thunder',
    shortDef: 'Вращающаяся рукоять 60 мм для хвата-поддержки (Armlifting).',
    body:
      'Rolling Thunder — классический снаряд армлифтинга: гладкая вращающаяся рукоять диаметром 60 мм, развивает хват-поддержку (support). ' +
      'В лестнице имплементов RT стоит после Fat Gripz; в плане используется для тренировки и как соревновательное событие.',
    relatedTerms: ['implement-ladder', 'axle', 'pinch', 'platform'],
    source: 'arm-types.ts (ARM_IMPLEMENT_LABEL) / arm-implement-ladder.engine.ts',
  },
  {
    termId: 'axle',
    title: 'Axle — Apollon Axle',
    shortDef: 'Толстый гриф 51 мм (2″) для становой/поддержки (Armlifting).',
    body:
      'Apollon Axle — толстогрифовая штанга диаметром 51 мм (2 дюйма), соревновательное упражнение армлифтинга на хват-поддержку. ' +
      'В плане — ступень лестницы имплементов и силовой вектор хвата; не путать с обычным грифом 28–29 мм.',
    relatedTerms: ['rt', 'saxon', 'implement-ladder', 'platform'],
    source: 'arm-implement-ladder.engine.ts / arm-types.ts',
  },
  {
    termId: 'pinch',
    title: 'Pinch — щипок',
    shortDef: 'Хват щипком (большой палец сбоку, блок/пластины).',
    body:
      'Pinch — щипковый хват: снаряд удерживают пальцами и большим пальцем сбоку (pinch block, пластины, Saxon Bar). ' +
      'В ARM-мышцах это `grip_pinch`/`thumb`; в плане есть pinch-семьи и релевантные снаряды (Pinch Block, Hub, Saxon).',
    relatedTerms: ['hub', 'ironmind-block', 'saxon'],
    source: 'arm-types.ts / arm-exercise-why.ts',
  },
  {
    termId: 'hub',
    title: 'Hub — IronMind Hub',
    shortDef: 'Снаряд-«хаб»: щипковое удержание за выступ ладонью/пальцами.',
    body:
      'IronMind Hub — металлический круг с центральным выступом, который поднимают щипком; развивает большой палец и pinch-хват. ' +
      'В лестнице имплементов Hub идёт перед CoC Silver Bullet; в плане — упражнения hub-семьи и шкала платформы.',
    relatedTerms: ['pinch', 'ironmind-block', 'implement-ladder', 'platform'],
    source: 'arm-implement-ladder.engine.ts / arm-types.ts',
  },
  {
    termId: 'ironmind-block',
    title: 'IronMind Block',
    shortDef: 'Щипковый блок IronMind (отдельный снаряд, не ступень лестницы).',
    body:
      'IronMind Block — щипковый блок IronMind (отдельный снаряд с проёмом под пальцы и упором для большого пальца); ' +
      'в каноне репозитория это отдельный имплемент `ironmind_block`, а не ступень лестницы имплементов (в отличие от Pinch Block). Развивает pinch/thumb.',
    relatedTerms: ['pinch', 'hub', 'implement-ladder'],
    source: 'arm-types.ts / arm-implement-ladder.engine.ts (комментарий о каноне)',
  },
  {
    termId: 'saxon',
    title: 'Saxon — Saxon Bar',
    shortDef: 'Толстогрифовый рычаг/гриф для щипкового хвата (Armlifting).',
    body:
      'Saxon Bar — толстый гриф сечения 3″×4″ (76×102 мм), за который берутся щипком; одно из базовых соревновательных упражнений армлифтинга ' +
      'наряду с RT, Axle и Hub. В плане — ступень лестницы имплементов и pinch-семья; нормативы — ориентиры платформы.',
    relatedTerms: ['pinch', 'rt', 'axle', 'implement-ladder', 'platform'],
    source: 'arm-implement-ladder.engine.ts / arm-types.ts',
  },
  {
    termId: 'silver-bullet',
    title: 'Silver Bullet — CoC Silver Bullet',
    shortDef: 'Удержание эспандера CoC через «серебряную пулю» на время.',
    body:
      'Silver Bullet — упражнение армлифтинга: эспандер CoC сжимают и удерживают на специальной пуле/палочке на время. ' +
      'В плане относится к crush-семье и лестнице имплементов (ступень `coc_bullet`); единицы — секунды.',
    relatedTerms: ['coc', 'implement-ladder', 'platform', 'tut'],
    source: 'arm-implement-ladder.engine.ts / arm-rulebook.ts',
  },
  {
    termId: 'coc',
    title: 'CoC — Captains of Crush',
    shortDef: 'Линейка кистевых эспандеров IronMind (от Trainer до No.4).',
    body:
      'Captains of Crush (CoC) — эспандеры IronMind для хвата-дробления (crush): уровни от Trainer/0.5 до No.4. ' +
      'В ARM-плане CoC-работа используется для crush-силы и Silver Bullet; число повторов/уровень подбираются по силе, а не по «норме».',
    relatedTerms: ['silver-bullet', 'implement-ladder', 'platform'],
    source: 'arm-types.ts (ARM_IMPLEMENT_LABEL) / arm-coc-ladder.engine.ts',
  },
  {
    termId: 'excalibur',
    title: 'Excalibur',
    shortDef: 'Специализированный толстый снаряд/рукоять 50 мм (армлифтинг/медли).',
    body:
      'Excalibur — снаряд диаметром 50 мм, встречающийся в медалях/платформенных событиях; в ARM-каталоге — отдельный имплемент `excalibur`. ' +
      'Тренирует хват-поддержку близко к толстому грифу; конкретные правила события — у организаторов.',
    relatedTerms: ['rt', 'axle', 'platform', 'implement-ladder'],
    source: 'arm-types.ts (ARM_IMPLEMENT_LABEL: excalibur)',
  },
  {
    termId: 'fatgripz',
    title: 'FatGripz',
    shortDef: 'Толстые накладки на гриф для утолщения хвата (стартер лестницы).',
    body:
      'FatGripz — силиконовые накладки, утолщающие обычный гриф/рукоять; в лестнице имплементов это стартовая ступень для адаптации хвата ' +
      'к толстому диаметру. В плане — инструмент/аксессуар поддержки, а не самостоятельный соревновательный лифт.',
    relatedTerms: ['implement-ladder', 'rt', 'axle', 'platform'],
    source: 'arm-implement-ladder.engine.ts (LADDER_RU) / arm-types.ts',
  },
  {
    termId: 'country-crush',
    title: 'Country Crush',
    shortDef: 'Толстая штанга/рукоять 2″ для становой и хвата (армлифтинг-снаряд).',
    body:
      'Country Crush — снаряд с толстым грифом/рукоятью 2 дюйма, применяемый в армлифтинг-событиях и медли; в каноне `ARM_IMPLEMENT_LABEL` — ' +
      '`country_crush`. Развивает хват-поддержку; в лестницу имплементов не входит и используется как отдельный вариант.',
    relatedTerms: ['axle', 'rt', 'platform', 'implement-ladder'],
    source: 'arm-types.ts (ARM_IMPLEMENT_LABEL: country_crush)',
  },
  {
    termId: 'implement-ladder',
    title: 'Лестница имплементов',
    shortDef: 'Порядок снарядов от простого к сложному: Fat Gripz → RT → Axle → Saxon/Pinch → Hub → Silver Bullet.',
    body:
      'Лестница имплементов задаёт последовательность освоения снарядов и пороги перехода (доля от WR/ориентира, консервативно). ' +
      'Только RT опирается на WR IronMind, остальные ступени — пороговые ориентиры приложения; переход идёт по технике и проценту, а не по дате.',
    relatedTerms: ['fatgripz', 'rt', 'axle', 'saxon', 'pinch', 'hub', 'silver-bullet'],
    source: 'arm-implement-ladder.engine.ts (IMPLEMENT_LADDER / LADDER_SCALE_NOTE)',
  },
  {
    termId: 'waf',
    title: 'WAF',
    shortDef: 'World Armwrestling Federation — международная федерация армрестлинга и её правила.',
    body:
      'WAF — Международная федерация армрестлинга; её правила задают категории, взвешивание, стол, ремень, фолы и стартовую процедуру. ' +
      'В репозитории хранятся снимки WAF 2025/2026 (`arm-rulebook.ts`); план учитывает их как ориентир, но при старте сверяйтесь с актуальной версией у организаторов.',
    relatedTerms: ['ausa', 'foul', 'strap', 'weigh-in', 'weight-class'],
    source: RULEBOOK_SOURCE,
  },
  {
    termId: 'ausa',
    title: 'AUSA — Armlifting USA',
    shortDef: 'Американская федерация армлифтинга: правила снарядов и форматов.',
    body:
      'Armlifting USA (AUSA) проводит армлифтинг-соревнования (RT, Axle, Saxon, Hub и др.) по общей книге правил и протоколам снарядов. ' +
      'В репозитории — снимок General Rules (edited 12/7/25) и протоколы; форматы: LMS, Rising Bar, Flights & Rounds.',
    relatedTerms: ['flights-and-rounds', 'lms', 'platform', 'attempt', 'implement-ladder'],
    source: RULEBOOK_SOURCE,
  },
  {
    termId: 'weight-class',
    title: 'Весовая категория',
    shortDef: 'Группа по массе тела с верхней границей (или Open).',
    body:
      'Весовая категория задаёт потолок массы на взвешивании; границы зависят от федерации, пола и возрастной/para-категории. ' +
      'Точные списки хранятся в `arm-rulebook.ts`; планировщик может учитывать целевую категорию при сгонке/тейпере.',
    relatedTerms: ['weigh-in', 'age-group', 'para-class', 'waf', 'ausa'],
    source: RULEBOOK_SOURCE + ' (WAF categories / Armlifting USA weight classes)',
  },
  {
    termId: 'weigh-in',
    title: 'Взвешивание',
    shortDef: 'Официальное измерение массы перед соревнованием.',
    body:
      'Взвешивание фиксирует массу атлета для допуска в категорию; по WAF в снимке: одежда без скидки, утверждённые весы, окно до соревнования, ' +
      'переход максимум на одну категорию выше. В Armlifting USA на взвешивании же объявляют открывающие попытки (Flights & Rounds).',
    relatedTerms: ['weight-class', 'waf', 'ausa', 'flights-and-rounds'],
    source: RULEBOOK_SOURCE + ' (WAF weigh-in rules; AUSA General Rules)',
  },
  {
    termId: 'age-group',
    title: 'Возрастная группа',
    shortDef: 'Дивизион по возрасту: юниоры, adults, masters, grand masters и т.д.',
    body:
      'Возрастные группы определяют отдельные зачёты и иногда вес категории: у WAF это Sub-Junior 15 (14–15 лет), Junior 18, Youth 23, ' +
      'Senior, Masters 40–49, Grand Masters 50–59 и старше; у AUSA — Open с 13, Teen 13–19, Master I–IV. Возраст исчисляют по календарным годам.',
    relatedTerms: ['weight-class', 'para-class', 'waf', 'ausa'],
    source: RULEBOOK_SOURCE + ' (WAF age rules; AUSA General Rules)',
  },
  {
    termId: 'para-class',
    title: 'Para-класс',
    shortDef: 'Класс para-армрестлинга (WAF): PID, PIU, PIDH, PIUH, VI, HI, CPD, CPU.',
    body:
      'Para-классы WAF кодируют тип ограничения (например, sit-down PI/PID и др.) и стиль соревнования (sit_down/stand_up). ' +
      'В плане para-класс влияет на доступные категории и осторожность; точные правила — в снимке WAF, а медицинские вопросы — к специалистам.',
    relatedTerms: ['age-group', 'weight-class', 'waf', 'disclaimer'],
    source: RULEBOOK_SOURCE + ' (arm-rulebook §5.4 Para-Armwrestling)',
  },
  {
    termId: 'er-ir',
    title: 'ER:IR — баланс ротаторов плеча',
    shortDef: 'Отношение силы внешних ротаторов к внутренним.',
    body:
      'ER:IR — отношение внешней (external) к внутренней (internal) ротации плеча. В поперечном исследовании армрестлеров (Gonzaga/Pascoa 2026) ' +
      'ER:IR отставало (0.57–0.58 против ориентира 0.64–0.66), поэтому shoulder_stab получает приоритет объёма. ' +
      'При этом SR/MA (Ismaily 2026) не находит убедительных доказательств, что ER-упражнения меняют ER:IR — работа помечается как практика.',
    relatedTerms: ['biomechanics', 'hook-cap', 'start-position'],
    source: 'arm-shoulder-erir.engine.ts / ' + METHOD_SOURCE + ' (принцип shoulder-erir)',
  },
  {
    termId: 'biomechanics',
    title: 'Биомеханика ARM (12 точек / углы)',
    shortDef: 'Разбор рычагов, углов кисти/локтя и слабых звеньев в армрестлинге.',
    body:
      'Биомеханика описывает работу вектора через углы кисти, локтя и плеча (в плане — рабочие углы `workingAngle`: локоть 90/110/120°, ' +
      'положение предплечья и направление). В репозитории — диагностика по 12 точкам/углам; это практическая модель для выбора упражнений, ' +
      'а не строгая физиологическая норма.',
    relatedTerms: ['er-ir', 'start-position', 'table-time', 'table-iq'],
    source: 'arm-biomechanics.engine.ts / arm-types.ts (ArmWorkingAngle)',
  },
  {
    termId: 'table-iq',
    title: 'Table-IQ',
    shortDef: 'Журнал схваток (фолы, срыв, ремень, центр, финиш) и разбор тактики.',
    body:
      'Table-IQ — учёт эпизодов стола: фолы, срывы, ремень, удержание центра, победа и время финиша. Движок строит подсказки и инъекции ' +
      'коррекций (например, containment при частых срывах); логика — практика проекта, а не исследование.',
    relatedTerms: ['table-time', 'foul', 'strap', 'sparring'],
    source: 'arm-table-iq.engine.ts / arm-table-inject.engine.ts',
  },
  {
    termId: 'sparring',
    title: 'Спарринг',
    shortDef: 'Тренировочная схватка с контролем интенсивности.',
    body:
      'Спарринг — практическая схватка в плане, где интенсивность задают (например, 70/90/100%) и учитывают разницу в весе/силе с партнёром. ' +
      '100% спарринг не ставят в каждую неделю и особенно в делод/пик; это практика безопасности, а не формальная норма.',
    relatedTerms: ['table-time', 'readiness', 'deload', 'table-iq'],
    source: 'arm-sparring.engine.ts / arm-types.ts (sparring)',
  },
  {
    termId: 'ped-context',
    title: 'PED-контекст',
    shortDef: 'Учёт фарма-статуса (off/on/cruise/TRT/PCT) без назначений и пропаганды.',
    body:
      'PED-контекст — слой, который честно учитывает заявленный фарма-статус и препараты только как фактор восстановления/объёма, ' +
      'не выдавая протоколов и доз. Приложение не назначает запрещённые вещества и не заменяет врача; при декларировании статуса ' +
      'показывается дисклеймер о рисках и вред-редукции.',
    relatedTerms: ['pct', 'cruise', 'off-label', 'harm-reduction', 'disclaimer'],
    source: 'arm-ped-methodology.ts / arm-types.ts (pharmaPhase/pedStatus)',
  },
  {
    termId: 'pct',
    title: 'PCT — посткурсовая терапия',
    shortDef: 'Период восстановления после курса; в плане — фаза `pct` с осторожной нагрузкой.',
    body:
      'PCT (post-cycle therapy) — медицински контролируемый этап восстановления после курса; в ARM-контексте это фаза `pct`, ' +
      'где план снижает нагрузку и не стимулирует гонку за объёмом. Приложение не назначает препараты PCT и не даёт схем: ' +
      'любые решения — только с врачом; см. дисклеймер.',
    relatedTerms: ['ped-context', 'cruise', 'off-label', 'disclaimer'],
    source: 'arm-types.ts (pharmaPhase: pct) / arm-ped-methodology.ts',
  },
  {
    termId: 'cruise',
    title: 'Cruise (поддержка)',
    shortDef: 'Период между курсами на поддерживающем фарма-статусе (в контексте плана).',
    body:
      'Cruise — разговорное обозначение поддерживающего периода между курсами; в ARM-контексте статус `cruise` учитывается как фактор ' +
      'восстановления/планирования, без выдачи схем и доз. Приложение не пропагандирует употребление; решения — с врачом.',
    relatedTerms: ['ped-context', 'pct', 'cruise-status'],
    source: 'arm-types.ts (pharmaPhase: cruise) / arm-ped-methodology.ts',
  },
  {
    termId: 'off-label',
    title: 'Off-label',
    shortDef: 'Применение препарата вне одобренных показаний/инструкции.',
    body:
      'Off-label — использование лекарства способом или по показанию, не указанному в официальной инструкции. ' +
      'В ARM-контексте это фактор риска и повод для дисклеймера; приложение не рекомендует off-label-применение и не заменяет врача.',
    relatedTerms: ['ped-context', 'pct', 'harm-reduction', 'disclaimer'],
    source: 'arm-ped-methodology.ts / медицинский дисклеймер',
  },
  {
    termId: 'harm-reduction',
    title: 'Вред-редукция',
    shortDef: 'Снижение рисков без романтизации и без выдачи запрещённых схем.',
    body:
      'Вред-редукция (harm reduction) — подход, который информирует о рисках и безопасных границах тренировок, не поощряя опасное поведение. ' +
      'В PED-контексте приложение говорит о рисках и враче, не даёт протоколов препаратов; в тренировках включает гейты боли/сухожилий.',
    relatedTerms: ['ped-context', 'off-label', 'disclaimer', 'doms'],
    source: 'arm-ped-methodology.ts / ' + METHOD_SOURCE,
  },
  {
    termId: 'disclaimer',
    title: 'Дисклеймер',
    shortDef: 'План и объяснения — не медицинское назначение и не диагноз.',
    body:
      'Дисклеймер напоминает: материал носит образовательно-тренировочный характер, не является медицинской рекомендацией, ' +
      'диагнозом или назначением лечения/препаратов. При острой боли, травме, красных флагах или вопросах фармы — остановиться и обратиться к врачу; ' +
      'решения по допуску и лечению — только за специалистом.',
    relatedTerms: ['return-to-load', 'doms', 'ped-context', 'harm-reduction'],
    source: 'методика ARM / медицинский дисклеймер проекта',
  },
  {
    termId: 'match-phase',
    title: 'Фаза схватки',
    shortDef: 'Этапы матча: setup → Ready…Go → старт → середина → пин.',
    body:
      'Фазовая карта схватки делит матч на установку хвата, ожидание Ready…Go, старт (0–1 с), середину и пин. ' +
      'Каждая фаза имеет доминантные мышцы, типовые срывы и WAF-риски; в плане фазы связывают слабые точки с упражнениями и дриллами.',
    relatedTerms: ['ready-go', 'start-position', 'foul', 'biomechanics'],
    source: 'arm-match-phases.engine.ts (ARM_MATCH_PHASES)',
  },
  {
    termId: 'taper-model',
    title: 'Модель тейпера (WAF / short / adaptive)',
    shortDef: 'Выбор длины и формы тейпера: WAF-окно, короткий или адаптивный.',
    body:
      'Модель тейпера определяет, сколько недель до старта снижать объём и как учитывать готовность/ACWR. WAF-окно в планировщике (3 недели) — ' +
      'спортивная практика; короткий/адаптивный тейпер короче и использует множители готовности. Выбор зависит от календаря и самочувствия, ' +
      'а не является доказанной нормой.',
    relatedTerms: ['taper', 'peak', 'deload', 'readiness'],
    source: 'arm-taper.engine.ts / arm-adaptive-taper.engine.ts',
  },
  {
    termId: 'cruise-status',
    title: 'TRT / заместительная терапия',
    shortDef: 'Тестостерон-заместительная терапия под контролем врача (контекст).',
    body:
      'TRT — терапия заместительного уровня тестостерона, назначенная и контролируемая врачом. В ARM-плане статус может учитываться как ' +
      'фактор восстановления; приложение не назначает и не корректирует дозы, не заменяет эндокринолога и не поощряет самолечение.',
    relatedTerms: ['ped-context', 'cruise', 'pct', 'disclaimer'],
    source: 'arm-types.ts (pharmaPhase: trt) / дисклеймер',
  },
];

// ── Проверка/индексация (детерминированно, без времени/RNG) ───────────────────

const TERM_BY_ID: Record<string, ArmGlossaryTerm> = (() => {
  const out: Record<string, ArmGlossaryTerm> = {};
  for (const t of ARM_GLOSSARY) {
    if (!t || !t.termId) continue;
    if (Object.prototype.hasOwnProperty.call(out, t.termId)) continue;
    out[t.termId] = t;
  }
  return out;
})();

/** Алиасы удобных/коротких запросов к каноническим termId. */
const ALIASES: Record<string, string> = {
  table: 'table-time',
  стол: 'table-time',
  start: 'start-position',
  старт: 'start-position',
  '1rm': 'one-rm',
  dom: 'doms',
  domss: 'doms',
  rth: 'rt',
  hubgrip: 'hub',
  lmsformat: 'lms',
  flights: 'flights-and-rounds',
  rounds: 'flights-and-rounds',
  'flights & rounds': 'flights-and-rounds',
  'flights and rounds': 'flights-and-rounds',
  'last man standing': 'lms',
  readygo: 'ready-go',
  'ready go': 'ready-go',
  'er:ir': 'er-ir',
  erir: 'er-ir',
  hookcap: 'hook-cap',
  tendonlimit: 'tendon-limit',
  ironmindblock: 'ironmind-block',
  silverbullet: 'silver-bullet',
  countrycrush: 'country-crush',
  tableiq: 'table-iq',
  pedcontext: 'ped-context',
  'ped-контекст': 'ped-context',
  paraclass: 'para-class',
  weightclass: 'weight-class',
  weighin: 'weigh-in',
  agegroup: 'age-group',
  калибровка: 'calibration',
  'тест-неделя': 'test-week',
  готовность: 'readiness',
  'возврат к нагрузке': 'return-to-load',
  делод: 'deload',
  тейпер: 'taper',
  пик: 'peak',
  мезоцикл: 'mesocycle',
  микроцикл: 'microcycle',
  блок: 'block',
  накопление: 'accumulation',
  интенсификация: 'intensification',
  пикирование: 'peaking',
  'сухожильный лимит': 'tendon-limit',
  ремень: 'strap',
  фол: 'foul',
  фальстарт: 'false-start',
  попытка: 'attempt',
  платформа: 'platform',
  'весовая категория': 'weight-class',
  взвешивание: 'weigh-in',
  'возрастная группа': 'age-group',
  'para-класс': 'para-class',
  биомеханика: 'biomechanics',
  спарринг: 'sparring',
  'вред-редукция': 'harm-reduction',
  дисклеймер: 'disclaimer',
};

/** Все термины глоссария (копия массива, чтобы вызывающий не мутировал канон). */
export function armGlossaryTerms(): ArmGlossaryTerm[] {
  return ARM_GLOSSARY.slice();
}

/** Термин по termId (или алиасу); null — если неизвестен (честно, без шаблона). */
export function armGlossaryTerm(id: string): ArmGlossaryTerm | null {
  const raw = String(id ?? '').trim();
  if (!raw) return null;
  const key = raw.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(TERM_BY_ID, key)) return TERM_BY_ID[key];
  const alias = ALIASES[key];
  if (alias && Object.prototype.hasOwnProperty.call(TERM_BY_ID, alias)) return TERM_BY_ID[alias];
  return null;
}

/** Список termId (для валидации glossaryRefs в объяснениях и тестах). */
export function armGlossaryIds(): string[] {
  return ARM_GLOSSARY.map((t) => t.termId);
}
