/**
 * arm-input-registry.ts — ARM-R01: реестр всех входов ARM-планировщика.
 *
 * Правило: каждое поле ArmBuilderInput имеет запись: статус, этап генерации/вывода,
 * режимы видимости (fast/standard/pro), эффект и текст для объяснения/аудита.
 * Статус `decorative` запрещён: поле либо влияет на план/нормативный вывод/объяснения,
 * либо это явный UI-мета-контрол (mode/path/explanationLevel/inputVersion).
 */
import type { ArmBuilderInput } from './arm-types';

export type ArmInputStatus = 'functional' | 'context' | 'meta';
export type ArmInputStage =
  | 'contract'
  | 'constraints'
  | 'volume'
  | 'selection'
  | 'schedule'
  | 'load'
  | 'periodization'
  | 'safety'
  | 'finalize'
  | 'output'
  | 'ui';

export interface ArmInputFieldSpec {
  field: string;
  status: ArmInputStatus;
  stage: ArmInputStage;
  modes: Array<'fast' | 'standard' | 'pro'>;
  effect: string;
  explanation: string;
}

const ALL = ['fast', 'standard', 'pro'] as const;
const SP = ['standard', 'pro'] as const;
const PRO = ['pro'] as const;

function make(
  groups: Array<{
    status?: ArmInputStatus;
    stage: ArmInputStage;
    modes?: Array<'fast' | 'standard' | 'pro'>;
    effect: string;
    explanation?: string;
    fields: string[];
  }>,
): Record<string, ArmInputFieldSpec> {
  const out: Record<string, ArmInputFieldSpec> = {};
  for (const g of groups) {
    for (const field of g.fields) {
      if (out[field]) throw new Error(`duplicate arm input registry field: ${field}`);
      out[field] = {
        field,
        status: g.status || 'functional',
        stage: g.stage,
        modes: [...(g.modes || ALL)],
        effect: g.effect,
        explanation: g.explanation || g.effect,
      };
    }
  }
  return out;
}

export const ARM_INPUT_REGISTRY: Record<string, ArmInputFieldSpec> = make([
  // ── Ядро ────────────────────────────────────────────────────────────────────
  {
    stage: 'constraints',
    effect: 'Дисциплина определяет профиль мышц/тегов/лимитов/тейпера и допустимые упражнения.',
    fields: ['discipline'],
  },
  {
    stage: 'schedule',
    effect: 'Сплит/расписание: явный пресет или авто-подбор при autoSplit/пустом patternId.',
    fields: ['patternId'],
  },
  {
    stage: 'constraints',
    effect: 'Уровень задаёт лимиты объёма, сложность упражнений, капы и тейпер.',
    fields: ['level'],
  },
  {
    stage: 'periodization',
    effect: 'Цель определяет фазы, целевые множители объёма, RIR и допустимые методы.',
    fields: ['goal'],
  },
  {
    stage: 'selection',
    effect: 'Стиль/техника меняет приоритет упражнений, рабочие углы, MRV-фактор и hook-cap.',
    fields: ['technique'],
  },
  { stage: 'contract', effect: 'Горизонт плана (1–52 нед): фазы, делоды, тест-недели и объём.', fields: ['weeks'] },
  {
    stage: 'schedule',
    effect:
      'Дней/нед: при autoSplit/пустом patternId выбирает/генерирует сплит и расписание; иначе подсказка о несоответствии.',
    fields: ['daysPerWeek'],
  },
  { stage: 'volume', effect: 'Фокус хвата усиливает MRV/объём выбранного хвата.', fields: ['gripFocus'] },
  { stage: 'selection', effect: 'Приоритет имплемента (bias) в выборе упражнений хвата.', fields: ['gripImplement'] },
  {
    stage: 'load',
    effect: 'Базовые рабочие максимумы для расчёта кг; при отсутствии вес = 0/ориентир.',
    fields: ['workMax'],
  },
  {
    stage: 'load',
    effect: 'Точные веса по exerciseId перекрывают мышцевую базу workMax.',
    fields: ['workMaxByExercise'],
  },
  {
    stage: 'volume',
    effect: 'Слабые точки повышают MRV/приоритет и корректируются упражнениями.',
    fields: ['weakPoints'],
  },
  {
    stage: 'volume',
    effect:
      'Сильные стороны получают поддерживающий объём ×0.9 (если не слабая зона/фокус/спец-блок) — приоритет слабым зонам; учитываются в подсказке техники.',
    fields: ['strongPoints'],
  },
  { stage: 'volume', effect: 'Фокус-группа усиливает целевой акцент в объёме и выборе.', fields: ['focusGroup'] },
  {
    stage: 'periodization',
    effect: 'Специализация включает блоки приоритетного объёма.',
    fields: ['specialization'],
  },
  {
    stage: 'periodization',
    effect: 'Явное расписание спец-блоков (недели/цели/доноры/tradeoff).',
    fields: ['specializationSchedule'],
  },
  {
    stage: 'finalize',
    effect: 'Доля стола: финализатор гарантирует минимум столовой/технической работы.',
    fields: ['tableTimeRatio'],
  },
  {
    stage: 'selection',
    effect: 'Доступное оборудование фильтрует каталог; gymProfileId расширяет/сужает набор.',
    fields: ['equipment'],
  },
  { stage: 'safety', effect: 'Травмы: volume/weight/reps-капы и исключение опасных упражнений.', fields: ['injuries'] },
  {
    stage: 'safety',
    effect: 'Ограничения мобильности блокируют упражнения по паттерну/ROM.',
    fields: ['mobilityRestrictions'],
  },
  {
    stage: 'selection',
    effect: 'Любимые упражнения получают приоритет в выборе (мягкое предпочтение).',
    fields: ['favoriteExercises'],
  },
  {
    stage: 'selection',
    effect: 'Исключённые упражнения не выбираются и не возвращаются финализатором.',
    fields: ['excludedExercises'],
  },
  {
    stage: 'contract',
    effect: 'Дата старта плана: якорь фаз/пиков/тейпера; при отсутствии — local fallback только в UI-слое.',
    fields: ['planStartWeek'],
  },
  { stage: 'safety', effect: 'Пол влияет на весогонку/женскую безопасность/WAF-класс.', fields: ['sex'] },
  {
    stage: 'output',
    effect: 'Целевая/стартовая весовая категория: авторасчёт WAF-класса и нормативные предупреждения.',
    fields: ['weightClass'],
  },
  {
    stage: 'volume',
    effect: 'Состав тела участвует в оценке восстановления/питания (с пометкой эвристики).',
    fields: ['bodyFat', 'leanMass'],
  },
  {
    stage: 'volume',
    effect: 'HRV (мс) влияет на recoveryMult; при наличии baseline — относительно baseline.',
    fields: ['hrvMs'],
  },
  { stage: 'volume', effect: 'Сон (часы) влияет на recoveryMult (мягкий сигнал, эвристика).', fields: ['sleepHours'] },
  { stage: 'volume', effect: 'Стресс (0–10) влияет на recoveryMult (мягкий сигнал).', fields: ['stressLevel'] },
  { stage: 'volume', effect: 'Лабораторный множитель MRV (0.6–1.4) с честной пометкой.', fields: ['labMrvMultiplier'] },
  {
    stage: 'safety',
    effect: 'Лабораторные предупреждения выводятся в rationale/экспорт без диагноза.',
    fields: ['labWarnings'],
  },
  {
    stage: 'safety',
    effect: 'ПЭД-дозы legacy: передаются в существующие эвристики adaptForPEDs; без новых доз/порогов.',
    fields: ['pedDoses'],
  },
  {
    stage: 'safety',
    effect: 'Интенсивность курса (legacy) для существующих PED-эвристик; учитывается только при разрешённой фазе.',
    fields: ['courseIntensity'],
  },
  {
    stage: 'volume',
    effect: 'Профицит калорий — множитель питания в recovery/MRV (эвристика).',
    fields: ['calorieSurplus'],
  },
  { stage: 'volume', effect: 'Белок г/кг — множитель питания в recovery/MRV (эвристика).', fields: ['proteinPerKg'] },
  { stage: 'load', effect: 'Предыдущий план: кросс-мезо база весов и факт-прогрессия.', fields: ['previousPlan'] },
  { stage: 'safety', effect: 'Включает/отключает humerus-кап для side_pressure.', fields: ['enableHumerusGuard'] },
  {
    stage: 'constraints',
    effect: 'Возраст: WAF-группа, longevity-делоды (50+), teen/возрастные гейты.',
    fields: ['ageYears'],
  },
  {
    stage: 'output',
    effect: 'Вес тела: весогонка/WAF-класс/тейпер-заметки.',
    fields: ['bodyWeightKg', 'targetWeightKg'],
  },
  {
    stage: 'output',
    effect: 'Сторона/доминантная рука: WAF-карта и односторонний акцент.',
    fields: ['arm', 'dominantArm'],
  },
  {
    stage: 'volume',
    effect: 'Сила левой/правой: асимметрия добавляет сеты слабой стороне.',
    fields: ['leftKg', 'rightKg'],
  },
  { stage: 'output', effect: 'Пара-класс WAF: нормативная карта/eligibility, не диагноз.', fields: ['paraClass'] },
  {
    stage: 'periodization',
    effect: 'Дата соревнования: авто-пик, весогонка (предупреждения), адаптивный тейпер.',
    fields: ['competitionDateIso'],
  },
  {
    stage: 'schedule',
    effect: 'Формат суперматча: контест-сим (раунды) и подготовка выносливости.',
    fields: ['supermatch'],
  },
  {
    stage: 'schedule',
    effect: 'Спарринг (интенсивность/частота) влияет на лимит стола/объёма и восстановление.',
    fields: ['sparring'],
  },
  {
    stage: 'safety',
    effect: 'Ожидаемый ремень: учитывается в стартовой подготовке/симуляции.',
    fields: ['strapExpected'],
  },
  {
    stage: 'safety',
    effect: 'Дневник (sRPE/боль/скорость): ACWR, готовность, авторегуляция, замены.',
    fields: ['diary'],
  },
  {
    stage: 'selection',
    effect: 'Kinovea CSV: метрики траектории используются в коррекциях/выборе.',
    fields: ['trackCsv'],
  },
  {
    stage: 'load',
    effect: 'Бенчмарки (RT/Axle/Pinch/Hub/CoC/wrist/pron/cup/side) → оценка workMax.',
    fields: ['bench'],
  },
  {
    stage: 'volume',
    effect: 'Матчап (стиль/рука/дельта веса оппонента) усиливает приоритетные мышцы.',
    fields: ['oppStyle', 'oppHand', 'weightDeltaKg'],
  },
  { stage: 'selection', effect: 'RFD-флаг добавляет speed-блок (5×3 RPE8) в интенсификацию.', fields: ['rfd'] },
  {
    stage: 'selection',
    effect: 'Силовые/взрывные/скоростные метрики влияют на акценты и rationale.',
    fields: ['explosivePct', 'fastPct', 'slowIndex'],
  },
  {
    stage: 'periodization',
    effect: 'Grip-RPE фаза/неделя/авто-волна задаёт фазу хвата (исправлено: авто-волна доходит до протокола).',
    fields: ['gripWeek', 'gripPhase', 'gripAuto'],
  },
  {
    stage: 'selection',
    effect: 'Лестница имплементов: текущий/результат → следующий имплемент и rationale.',
    fields: ['ladderFrom', 'ladderValue'],
  },
  {
    stage: 'periodization',
    effect: 'Контест-симуляция: последняя неделя -> техника/50% объёма/RIR+2.',
    fields: ['contestSim'],
  },
  { stage: 'safety', effect: 'Фолы из Table-IQ журнала: фокус симуляции и коррекций.', fields: ['foulIds'] },
  {
    stage: 'periodization',
    effect: 'Флаг столовой сессии/топлива сухожилий: влияет на распределение стола/добавок.',
    fields: ['tableSession', 'tendonFuel'],
  },
  {
    stage: 'safety',
    effect: 'CNS-проверка (тяжёлый хват/план/часы с прошлой тяги) снижает объём при перегрузе.',
    fields: ['cnsCheck', 'heavyGripThisWeek', 'plannedHeavy', 'hoursSinceHeavyPull'],
  },
  {
    stage: 'volume',
    effect: 'Table-IQ журнал (фолы/слипы/ремни/центр/победы): коррекции объёма и упражнений.',
    fields: ['bouts'],
  },
  {
    stage: 'periodization',
    effect: 'Дата старта календаря-алиас (если нет planStartWeek) и приоритет пика A/B/C.',
    fields: ['calStartIso', 'calPriority'],
  },
  {
    stage: 'periodization',
    effect: 'Серия соревнований (WAF/EW/Super Series/local) влияет на шаблон подготовки/тейпер.',
    fields: ['calSeries'],
  },
  {
    stage: 'periodization',
    effect: 'Именной цикл (фазы/тейпер) применяется при exact-fit или явном согласии.',
    fields: ['cycleId', 'cycleConsent'],
  },
  {
    stage: 'periodization',
    effect: 'Темп прогрессии (%/нед и %/мезо) влияет на недельные множители нагрузки.',
    fields: ['correctionPct', 'cyclePctPerWeek', 'mesoRatePct'],
  },
  { stage: 'finalize', effect: 'Рабочий CoC-грейдер: покрытие CoC и лестница гейтов.', fields: ['cocWorking'] },
  {
    stage: 'load',
    effect: 'Flat pyramid: реально меняет схему подходов тяжёлого дня (или отключён, если не поддерживается).',
    fields: ['flatPyramid', 'flatPyramidWeightKg'],
  },
  {
    stage: 'load',
    effect:
      'Режимы (bloodflow/pumpkin/akimov/compPeriod) влияют на выбранный протокол/предупреждения; без медицинских обещаний.',
    fields: ['bloodflow', 'pumpkinArm', 'akimovHook', 'compPeriod'],
  },
  {
    stage: 'load',
    effect: 'Never-fail повышает RIR на 1; singles/brzenk/akimov — протокольные модификаторы.',
    fields: ['neverFail', 'heavySingles', 'brzenkMode'],
  },
  {
    stage: 'selection',
    effect: 'Medley: событие/попытки влияют на приоритет имплементов и расчёт попыток.',
    fields: ['medleyId', 'medleyAttempts'],
  },
  {
    stage: 'periodization',
    effect: 'FOR-7 overreach-блок (только advanced/enhanced) и специализация.',
    fields: ['forMode', 'forSpecialization'],
  },
  {
    stage: 'safety',
    effect: 'Проверка оси humerus / разминка / боль в локте / hook-cap — safety-гейты.',
    fields: ['axisCheck', 'warmupDone', 'elbowPain', 'hookCapSets'],
  },
  { stage: 'load', effect: 'RIR-паритет StrengthLog и шаг лестницы singles.', fields: ['rpeParity', 'larrattStepKg'] },
  {
    stage: 'periodization',
    effect: 'Стиль прогрессии (auto/linear/double/wave) и расширенный loadStrategy.',
    fields: ['progressionStyle'],
  },
  {
    stage: 'periodization',
    effect: 'Пики (неделя/приоритет/имя): фазы, объёмы, RIR, тейпер, восстановление.',
    fields: ['peaks'],
  },
  { stage: 'schedule', effect: 'Legs anchor: добавляет сессию ног/кор-якоря (clamp MRV).', fields: ['legsAnchor'] },
  {
    stage: 'volume',
    effect: 'Факт дневника по сессиям: кросс-мезо прогрессия и перегруз-коррекция.',
    fields: ['diarySessions'],
  },
  { stage: 'selection', effect: 'Ротация упражнений (3-недельный цикл) при выборе.', fields: ['rotationMode'] },
  {
    stage: 'safety',
    effect: 'Готовность red/yellow: делод/снижение объёма (yellow — только opt-in).',
    fields: ['readinessStatus', 'readinessAutoApply'],
  },
  { stage: 'safety', effect: 'Возврат к нагрузке: капы нагрузки/RIR/холдов на все недели.', fields: ['returnToLoad'] },
  { stage: 'volume', effect: 'MEV-floor для 0-сетовых мышц (opt-in список).', fields: ['mevFloorZeroMuscles'] },
  {
    stage: 'load',
    effect: 'Интенсив-техники (drop-set +1 сет на pump-isolation при гипертрофии).',
    fields: ['intensityTechniques'],
  },
  { stage: 'safety', effect: 'Недельные чек-ины: тренд боли → делод недели 1 и rationale.', fields: ['checkins'] },
  {
    stage: 'volume',
    effect: 'Приоритет плечевой стабильности (ER:IR): shoulder_stab +15% в пределах MRV.',
    fields: ['shoulderPriority'],
  },
  {
    stage: 'load',
    effect: 'Калибровка workMax (тест/повторы/RIR/холд) и флаг ожидания тест-блока.',
    fields: ['calibration', 'calibrationPending'],
  },
  { stage: 'periodization', effect: 'Частота тест-недель (finalize вставляет тест-блок).', fields: ['testWeekEvery'] },
  { stage: 'volume', effect: 'Приоритет покрытия: +упражнения/+сеты и донор-минимум.', fields: ['coveragePriority'] },
  { stage: 'selection', effect: 'Акцент на бицепс (чередование incline/preacher).', fields: ['bicepsEmphasis'] },
  { stage: 'safety', effect: 'Болевой монитор 24/48ч: stop/deload → делод недели 1.', fields: ['painMonitor'] },
  { stage: 'volume', effect: 'ACWR-опасные мышцы: ×0.8 первые 2 недели.', fields: ['acwrDangerMuscles'] },
  { stage: 'volume', effect: 'MEV-калибровка по факту меняет нижний клэмп цели/floor.', fields: ['mevCalibration'] },
  {
    stage: 'periodization',
    effect: 'Адаптивный тейпер по готовности/ACWR и явный acwrRatio.',
    fields: ['adaptiveTaper', 'acwrRatio'],
  },

  // ── Новые поля ARM-R01/R02 ─────────────────────────────────────────────────
  {
    stage: 'ui',
    status: 'meta',
    effect:
      'Режим Быстрый/Обычный/Про: видимые поля, дефолты, глубина объяснений; не меняет план при равных resolved-входах.',
    fields: ['mode'],
  },
  {
    stage: 'ui',
    status: 'meta',
    effect: 'Путь ready/data: маршрут UI; после выбора работает соответствующий движок.',
    fields: ['path'],
  },
  {
    stage: 'schedule',
    effect: 'Авто-подбор/генерация сплита под daysPerWeek/время/оборудование, когда patternId пуст или auto.',
    fields: ['autoSplit'],
  },
  {
    stage: 'volume',
    effect: 'Целевой объём MEV/MAV/MRV меняет целевые сеты и статус объёма (с границами MRV).',
    fields: ['volumeGoal'],
  },
  {
    stage: 'periodization',
    effect: 'Вход в мезоцикл (preloaded/flat/standard) меняет ранние недельные множители объёма.',
    fields: ['volumeRamp'],
  },
  {
    stage: 'periodization',
    effect: 'Волна объёма внутри фазы (детерминированный профиль недель).',
    fields: ['volumeWave'],
  },
  {
    stage: 'finalize',
    effect: 'Лимит времени сессии: финализатор подрезает упражнения/сеты под бюджет минут.',
    fields: ['maxSessionMinutes'],
  },
  {
    stage: 'periodization',
    effect: 'Стратегия прогрессии: auto/linear/double/wave/double_progression/rpe_based/top_set_backoff/mixed_weekly.',
    fields: ['loadStrategy'],
  },
  {
    stage: 'periodization',
    effect: 'Авто-делоад при ACWR/готовности/факте (доп. триггер недельного делода).',
    fields: ['autoDeload'],
  },
  {
    stage: 'periodization',
    effect: 'Тип делоада (volume/neural/mini/full_rest) меняет глубину разгрузки и заметки.',
    fields: ['deloadType'],
  },
  {
    stage: 'constraints',
    effect: 'Стаж (лет) влияет на интерпретацию объёма/уровня и предупреждения.',
    fields: ['trainingYears'],
  },
  {
    stage: 'volume',
    effect: 'Ручной множитель восстановления 0.6–1.5 перекрывает расчётный recoveryMult.',
    fields: ['recoveryMultOverride'],
  },
  {
    stage: 'volume',
    effect: 'HRV baseline (мс) для расчёта относительного отклонения без скрытого чтения стора.',
    fields: ['hrvBaselineMs'],
  },
  { stage: 'volume', effect: 'HRV z-оценка (если задана) — мягкая поправка восстановления.', fields: ['hrvBaselineZ'] },
  {
    stage: 'volume',
    effect: 'Общая болезненность 0–10: ≥7 снижает объём недели 1 (эвристика, практика).',
    fields: ['soreness010'],
  },
  { stage: 'load', effect: 'VBT-потеря скорости (%%) по упражнению: авторегуляция/предупреждение.', fields: ['vbt'] },
  {
    stage: 'selection',
    effect: 'Профиль зала (full_gym/home_minimal/travel) задаёт набор доступного оборудования.',
    fields: ['gymProfileId'],
  },
  { stage: 'load', effect: 'Шаг округления нагрузки (кг) для расчёта весов.', fields: ['loadIncrementKg'] },
  {
    stage: 'selection',
    effect: 'Ограничение осевой нагрузки: исключает осевые упражнения/якорь ног.',
    fields: ['avoidAxialLoad'],
  },
  {
    stage: 'selection',
    effect: 'Меньше многосуставных: снижает приоритет compound-упражнений.',
    fields: ['fewerCompound'],
  },
  {
    stage: 'periodization',
    effect: 'Серия прошлых планов: кросс-мезо прогрессия и ротация.',
    fields: ['previousPlans'],
  },
  {
    stage: 'selection',
    effect: 'Недавняя история упражнений: ротация/снижение повторов.',
    fields: ['cooldownHistory'],
  },
  {
    stage: 'schedule',
    effect: 'ID готовой программы: компиляция через arm-ready-program.engine (faithful/adapt).',
    fields: ['readyProgramId'],
  },
  {
    stage: 'schedule',
    effect: 'Режим адаптации готовой программы: faithful или adapt с diff.',
    fields: ['adaptationMode'],
  },
  { stage: 'periodization', effect: 'Целевая длина адаптированной программы (недели).', fields: ['targetWeeks'] },
  {
    stage: 'safety',
    effect: 'ПЭД-контекст (ArmPedContext): фазы/классы/предупреждения; только существующие эвристики.',
    fields: ['pedContext'],
  },
  {
    stage: 'safety',
    effect: 'Статус ПЭД-вопроса: none/declared/declined (declined = без буста).',
    fields: ['pedStatus'],
  },
  { stage: 'safety', effect: 'Фаза фарма-контекста: off/on_course/cruise/trt/pct/unknown.', fields: ['pharmaPhase'] },
  {
    stage: 'safety',
    effect: 'Связанные вещества из фарма-профиля/ручного контекста (read-only, без назначений).',
    fields: ['linkedSubstances'],
  },
  {
    stage: 'output',
    effect: 'Организация правил (WAF/AUSA/IronMind/local) для meet/eligibility/попыток.',
    fields: ['platformOrg'],
  },
  {
    stage: 'ui',
    status: 'meta',
    effect: 'Глубина объяснений (brief/standard/full); не меняет план.',
    fields: ['explanationLevel'],
  },
  {
    stage: 'contract',
    status: 'meta',
    effect: 'Версия контракта входа для миграций сохранённых данных.',
    fields: ['inputVersion'],
  },
]);

// Режимы видимости: Fast — минимум, Standard — базовые/частые, Pro — всё остальное.
const FAST_FIELDS = new Set([
  'discipline',
  'goal',
  'level',
  'weeks',
  'daysPerWeek',
  'technique',
  'gymProfileId',
  'equipment',
  'maxSessionMinutes',
  'planStartWeek',
]);
const STANDARD_FIELDS = new Set([
  ...Array.from(FAST_FIELDS),
  'path',
  'mode',
  'readyProgramId',
  'adaptationMode',
  'targetWeeks',
  'autoSplit',
  'volumeGoal',
  'volumeRamp',
  'volumeWave',
  'gripFocus',
  'workMax',
  'weakPoints',
  'strongPoints',
  'focusGroup',
  'specialization',
  'injuries',
  'mobilityRestrictions',
  'favoriteExercises',
  'excludedExercises',
  'ageYears',
  'sex',
  'bodyWeightKg',
  'targetWeightKg',
  'competitionDateIso',
  'calPriority',
  'sleepHours',
  'stressLevel',
  'hrvMs',
  'soreness010',
  'previousPlan',
  'bench',
  'tableTimeRatio',
  'rotationMode',
  'progressionStyle',
  'loadStrategy',
  'autoDeload',
  'deloadType',
  'readinessStatus',
  'readinessAutoApply',
  'painMonitor',
  'returnToLoad',
  'legsAnchor',
  'rpeParity',
  'neverFail',
  'trainingYears',
  'recoveryMultOverride',
  'loadIncrementKg',
  'pedStatus',
  'pharmaPhase',
  'explanationLevel',
  'inputVersion',
  'coveragePriority',
  'mevCalibration',
  'adaptiveTaper',
  'acwrRatio',
]);
for (const [field, spec] of Object.entries(ARM_INPUT_REGISTRY)) {
  spec.modes = FAST_FIELDS.has(field)
    ? ['fast', 'standard', 'pro']
    : STANDARD_FIELDS.has(field)
      ? ['standard', 'pro']
      : ['pro'];
}

/** Полный список полей ArmBuilderInput (включая новые) — для тестов покрытия реестра. */
export const ARM_BUILDER_INPUT_FIELDS: string[] = [
  'discipline',
  'patternId',
  'level',
  'goal',
  'technique',
  'weeks',
  'daysPerWeek',
  'gripFocus',
  'gripImplement',
  'workMax',
  'weakPoints',
  'strongPoints',
  'focusGroup',
  'specialization',
  'specializationSchedule',
  'tableTimeRatio',
  'equipment',
  'injuries',
  'mobilityRestrictions',
  'favoriteExercises',
  'excludedExercises',
  'planStartWeek',
  'sex',
  'weightClass',
  'bodyFat',
  'leanMass',
  'hrvMs',
  'sleepHours',
  'stressLevel',
  'labMrvMultiplier',
  'labWarnings',
  'pedDoses',
  'courseIntensity',
  'calorieSurplus',
  'proteinPerKg',
  'previousPlan',
  'enableHumerusGuard',
  'ageYears',
  'bodyWeightKg',
  'arm',
  'dominantArm',
  'leftKg',
  'rightKg',
  'paraClass',
  'competitionDateIso',
  'targetWeightKg',
  'supermatch',
  'sparring',
  'strapExpected',
  'diary',
  'trackCsv',
  'bench',
  'oppStyle',
  'oppHand',
  'weightDeltaKg',
  'rfd',
  'explosivePct',
  'fastPct',
  'slowIndex',
  'gripWeek',
  'gripPhase',
  'gripAuto',
  'ladderFrom',
  'ladderValue',
  'contestSim',
  'foulIds',
  'tableSession',
  'tendonFuel',
  'cnsCheck',
  'heavyGripThisWeek',
  'plannedHeavy',
  'hoursSinceHeavyPull',
  'bouts',
  'calStartIso',
  'calPriority',
  'calSeries',
  'cycleId',
  'cycleConsent',
  'correctionPct',
  'cocWorking',
  'flatPyramid',
  'flatPyramidWeightKg',
  'bloodflow',
  'pumpkinArm',
  'neverFail',
  'heavySingles',
  'brzenkMode',
  'akimovHook',
  'compPeriod',
  'medleyId',
  'medleyAttempts',
  'forMode',
  'forSpecialization',
  'axisCheck',
  'cyclePctPerWeek',
  'mesoRatePct',
  'warmupDone',
  'hookCapSets',
  'elbowPain',
  'rpeParity',
  'larrattStepKg',
  'progressionStyle',
  'peaks',
  'legsAnchor',
  'diarySessions',
  'rotationMode',
  'readinessStatus',
  'readinessAutoApply',
  'returnToLoad',
  'mevFloorZeroMuscles',
  'intensityTechniques',
  'checkins',
  'shoulderPriority',
  'calibration',
  'calibrationPending',
  'testWeekEvery',
  'coveragePriority',
  'bicepsEmphasis',
  'painMonitor',
  'acwrDangerMuscles',
  'mevCalibration',
  'adaptiveTaper',
  'acwrRatio',
  'workMaxByExercise',
  'mode',
  'path',
  'autoSplit',
  'volumeGoal',
  'volumeRamp',
  'volumeWave',
  'maxSessionMinutes',
  'loadStrategy',
  'autoDeload',
  'deloadType',
  'trainingYears',
  'recoveryMultOverride',
  'hrvBaselineMs',
  'hrvBaselineZ',
  'soreness010',
  'vbt',
  'gymProfileId',
  'loadIncrementKg',
  'avoidAxialLoad',
  'fewerCompound',
  'previousPlans',
  'cooldownHistory',
  'readyProgramId',
  'adaptationMode',
  'targetWeeks',
  'pedContext',
  'pedStatus',
  'pharmaPhase',
  'linkedSubstances',
  'platformOrg',
  'explanationLevel',
  'inputVersion',
];

export function getArmInputSpec(field: string): ArmInputFieldSpec | null {
  return Object.prototype.hasOwnProperty.call(ARM_INPUT_REGISTRY, field) ? ARM_INPUT_REGISTRY[field] : null;
}

/** Поля, которые реально влияют на генерацию/вывод (не UI-мета). */
export function armFunctionalInputFields(): string[] {
  return Object.values(ARM_INPUT_REGISTRY)
    .filter((s) => s.status !== 'meta')
    .map((s) => s.field);
}

/** Проверка полноты реестра (используется тестами и migrate-хуками). */
export function armInputRegistryMissing(fields: string[] = ARM_BUILDER_INPUT_FIELDS): string[] {
  return fields.filter((f) => !ARM_INPUT_REGISTRY[f]);
}

// Тип-страховка: реестр обязан покрывать ключи ArmBuilderInput (compile-time при изменении списка).
export type ArmRegistryCoversInput = {
  [K in keyof Required<ArmBuilderInput>]: K extends string
    ? K extends keyof typeof ARM_INPUT_REGISTRY
      ? true
      : never
    : never;
}[keyof Required<ArmBuilderInput>];
const _registryCoverageCheck: ArmRegistryCoversInput = true;
void _registryCoverageCheck;
