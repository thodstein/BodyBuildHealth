/**
 * strength-sport-params-schema.ts — схема всех top-level параметров `StrengthSportInput`
 * (W4C, TP-B-01-движок; см. docs/TA-PLANNER-TWO-PATHS-2026-12-21.md §4.1,
 * docs/TA-PLANNER-TOP-PLAN-2026-12-21.md 4C, docs/TA-PLANNER-MODES-EXPLANATIONS-2026-12-21.md §2.3).
 *
 * Чистый модуль без DOM/storage/Date/random: только метаданные, валидация диапазонов
 * и нормализация типов для UI/движка. Нормы/пороги не выдумываются: диапазоны взяты
 * из движка/хука (clamp 2–16 / 2–6, taper 0–2, волна 0–20, возраст 10–100, вес 20–300,
 * RPE-cap 8.5–10, ПМ 0–1000). Если диапазона в движке нет — min/max не задаются.
 *
 * Ratchet: `STRENGTH_SPORT_PARAM_SPECS` = 87 полей `StrengthSportInput` из
 * `strength-sport.types.ts` + `volumeWaveByLift` (88-я спека: движок читает поле через
 * `(input as any)`, в интерфейсе оно не объявлено — помечено как UI/алиас).
 *
 * Режимы Б/О/П: `quick` ⊆ `normal` ⊆ `pro`, `pro` содержит все спеки. В `quick` всегда
 * доступны safety-поля (травмы/исключения/мобильность/оборудование/даты), ядро старта
 * (вид спорта/цель/уровень/недели/дни), ПМ и выбор готовой программы (cycleId/cycleMode).
 * Legacy/мёртвые поля остаются в `pro` (или только как метаданные), чтобы не терять
 * совместимость снимков.
 */
import type { StrengthSportInput } from '../../../engines/strength-sport/strength-sport.types';

export type StrengthSportWorkMode = 'quick' | 'normal' | 'pro';

export type StrengthSportParamGroup =
  | 'sport'
  | 'dates'
  | 'frequency'
  | 'athlete'
  | 'workmax'
  | 'equipment'
  | 'safety'
  | 'readiness'
  | 'outside'
  | 'methodology'
  | 'ped'
  | 'contest'
  | 'weightcut'
  | 'season'
  | 'other';

export interface StrengthSportParamSpec {
  key: string;
  group: StrengthSportParamGroup;
  labelRu: string;
  type: 'string' | 'number' | 'boolean' | 'enum' | 'array' | 'object';
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
  defaultValue?: unknown;
  source: 'user' | 'derived' | 'default';
  effect: 'plan' | 'advisory' | 'snapshot' | 'none';
  modes: StrengthSportWorkMode[];
  impacts: string;
}

const QUICK: StrengthSportWorkMode[] = ['quick', 'normal', 'pro'];
const NORMAL: StrengthSportWorkMode[] = ['normal', 'pro'];
const PRO: StrengthSportWorkMode[] = ['pro'];

/**
 * Полная схема параметров: 87 top-level полей `StrengthSportInput` + `volumeWaveByLift`.
 * Порядок — по группам §4.1 TWO-PATHS; ключи уникальны (ratchet-тест).
 */
export const STRENGTH_SPORT_PARAM_SPECS: StrengthSportParamSpec[] = [
  // ——— Спорт, цель, уровень, структура (§4.1.1) ———
  {
    key: 'mode',
    group: 'sport',
    labelRu: 'Вид спорта',
    type: 'enum',
    options: ['weightlifting', 'strongman', 'hybrid'],
    defaultValue: 'weightlifting',
    source: 'user',
    effect: 'plan',
    modes: QUICK,
    impacts: 'Пул упражнений, паттерны, фазы, бюджет и сборка плана',
  },
  {
    key: 'goal',
    group: 'sport',
    labelRu: 'Цель',
    type: 'enum',
    options: ['strength', 'hypertrophy', 'peaking', 'technique', 'maintenance'],
    defaultValue: 'strength',
    source: 'user',
    effect: 'plan',
    modes: QUICK,
    impacts: 'RIR, фазы, тейпер, ранжирование программ',
  },
  {
    key: 'level',
    group: 'sport',
    labelRu: 'Уровень подготовки',
    type: 'enum',
    options: ['beginner', 'intermediate', 'advanced', 'enhanced'],
    defaultValue: 'intermediate',
    source: 'user',
    effect: 'plan',
    modes: QUICK,
    impacts: 'Бюджет, лимиты сессии, паттерн, гейт болгарского',
  },
  {
    key: 'weeks',
    group: 'sport',
    labelRu: 'Недель',
    type: 'number',
    min: 2,
    max: 16,
    step: 1,
    defaultValue: 8,
    source: 'user',
    effect: 'plan',
    modes: QUICK,
    impacts: 'Фазы, делоды, тейпер, длительность плана (clamp 2–16)',
  },
  // ——— Частота и сплит ———
  {
    key: 'daysPerWeek',
    group: 'frequency',
    labelRu: 'Дней в неделю',
    type: 'number',
    min: 2,
    max: 6,
    step: 1,
    defaultValue: 3,
    source: 'user',
    effect: 'plan',
    modes: QUICK,
    impacts: 'Паттерн, частота, объём (clamp 2–6)',
  },
  {
    key: 'sessionsPerWeekActual',
    group: 'frequency',
    labelRu: 'Фактических сессий в неделю',
    type: 'number',
    source: 'default',
    effect: 'snapshot',
    modes: PRO,
    impacts: 'Вывод движка в inputSnapshot (rolling 5–6); не вход сборки',
  },
  {
    key: 'patternId',
    group: 'frequency',
    labelRu: 'Сплит (id паттерна)',
    type: 'string',
    defaultValue: '',
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Применяется, если совпал sessionsPerRotation и mode; иначе пересчёт',
  },
  // ——— ПМ и происхождение ПМ (§4.1.2) ———
  {
    key: 'workMax',
    group: 'workmax',
    labelRu: 'Рабочие максимумы (ПМ), кг',
    type: 'object',
    source: 'user',
    effect: 'plan',
    modes: QUICK,
    impacts: 'Веса = ПМ × % / placeholder 60/80/100/120 с предупреждением; обязательный ввод',
  },
  {
    key: 'userWorkMaxKeys',
    group: 'workmax',
    labelRu: 'Ключи введённых ПМ',
    type: 'array',
    defaultValue: [],
    source: 'default',
    effect: 'snapshot',
    modes: QUICK,
    impacts: 'Отличает демо-сиды от введённых ПМ; readiness/демо-баннер; на веса не влияет',
  },
  // ——— Даты, соревнование, весогонка, категории (§4.1.3) ———
  {
    key: 'startDate',
    group: 'dates',
    labelRu: 'Дата старта (ISO)',
    type: 'string',
    source: 'user',
    effect: 'plan',
    modes: QUICK,
    impacts: 'Нормализуется к понедельнику; даты сессий, внешний тейпер, ICS',
  },
  {
    key: 'competitionDate',
    group: 'dates',
    labelRu: 'Дата соревнования (ISO)',
    type: 'string',
    source: 'user',
    effect: 'plan',
    modes: QUICK,
    impacts: 'phaseForDate, mock/тейпер-якорь, попытки; пусто = без даты',
  },
  {
    key: 'sessionTime',
    group: 'dates',
    labelRu: 'Время сессии',
    type: 'enum',
    options: ['morning', 'evening'],
    defaultValue: 'morning',
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'session.time, календарь/напоминания',
  },
  {
    key: 'sessionDurationCapMin',
    group: 'dates',
    labelRu: 'Лимит длительности сессии, мин',
    type: 'number',
    min: 20,
    max: 300,
    step: 5,
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts:
      'TP-B-08: builder — оценка 12×n+10 выше лимита → детерминированно сокращает аксессуары/сеты (primary сохраняются; предупреждение, если минимум > лимита); пусто — без ограничения',
  },
  {
    key: 'taperWeeks',
    group: 'dates',
    labelRu: 'Недель тейпера (0–2)',
    type: 'number',
    min: 0,
    max: 2,
    step: 1,
    defaultValue: 1,
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Внешний тейпер (передаётся при goal=peaking или дате старта); clamp 0–2',
  },
  {
    key: 'entryTotalKg',
    group: 'contest',
    labelRu: 'Заявленный entry total, кг',
    type: 'number',
    min: 0,
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: '20-кг правило IWF, попытки, mock; пусто = сумма ПМ',
  },
  {
    key: 'attemptsFromForecast',
    group: 'contest',
    labelRu: 'Заявки от прогноза пика',
    type: 'boolean',
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'attemptBasis=projected, mock/попытки; отсутствие = авто при наличии даты',
  },
  {
    key: 'contest',
    group: 'contest',
    labelRu: 'Контест силового экстрима',
    type: 'object',
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Ивенты контеста (стронгмен): прогрессия/переноски/медли',
  },
  {
    key: 'contestStrategy',
    group: 'contest',
    labelRu: 'Стратегия попыток',
    type: 'enum',
    options: ['conservative', 'balanced', 'aggressive'],
    defaultValue: 'balanced',
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Стратегия попыток/mock (ТА и стронгмен)',
  },
  {
    key: 'useContestTaper',
    group: 'contest',
    labelRu: 'Тейпер контеста (deprecated)',
    type: 'boolean',
    source: 'default',
    effect: 'none',
    modes: PRO,
    impacts: 'Не используется (deprecated, legacy): движок поле не читает; true/false → одинаковый план',
  },
  {
    key: 'weightCutKg',
    group: 'weightcut',
    labelRu: 'Весогонка, кг',
    type: 'number',
    min: 0,
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Строит weightCutProtocolSS и предупреждения; объём режется в adapt',
  },
  {
    key: 'weightCutProtocolSS',
    group: 'weightcut',
    labelRu: 'Протокол весогонки (SS)',
    type: 'object',
    source: 'derived',
    effect: 'plan',
    modes: PRO,
    impacts: 'Приоритетнее авто-протокола (builder/cycle-to-plan); строится из weightCutKg',
  },
  {
    key: 'weightCutProtocol',
    group: 'weightcut',
    labelRu: 'Протокол весогонки (legacy)',
    type: 'object',
    source: 'default',
    effect: 'plan',
    modes: PRO,
    impacts: 'Legacy-импорт: fallback-протокол, приоритет у weightCutProtocolSS; UI не передаёт',
  },
  {
    key: 'weightClass',
    group: 'weightcut',
    labelRu: 'Весовая категория',
    type: 'string',
    defaultValue: '',
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'Попытки/класс/рационал (builder:712, attempts engine); пусто = авто',
  },
  {
    key: 'wlCategoryKg',
    group: 'weightcut',
    labelRu: 'Категория IWF, кг',
    type: 'number',
    min: 0,
    source: 'user',
    effect: 'snapshot',
    modes: PRO,
    impacts: 'Снимок/отчёты попыток (TaAuditCards categoryKg), сериализация; на структуру плана не влияет',
  },
  // ——— Атлет, скрининги, женский модуль (§4.1.4) ———
  {
    key: 'bodyweight',
    group: 'athlete',
    labelRu: 'Масса тела, кг',
    type: 'number',
    min: 20,
    max: 300,
    defaultValue: 80,
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Весогонка, female-коэфф., контест cap 3×BW, категории',
  },
  {
    key: 'sex',
    group: 'athlete',
    labelRu: 'Пол',
    type: 'enum',
    options: ['male', 'female'],
    defaultValue: 'male',
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Female-коэфф., категории/возраст, masters, скрининг',
  },
  {
    key: 'age',
    group: 'athlete',
    labelRu: 'Возраст',
    type: 'number',
    min: 10,
    max: 100,
    step: 1,
    defaultValue: 30,
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Masters, гейт болгарского 50+, категории 13–17',
  },
  {
    key: 'trainingYears',
    group: 'athlete',
    labelRu: 'Стаж тренировок, лет',
    type: 'number',
    min: 0,
    step: 1,
    defaultValue: 0,
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'sessionLimitsFor cap, лимиты волны',
  },
  {
    key: 'bodyFat',
    group: 'athlete',
    labelRu: 'Процент жира, %',
    type: 'number',
    source: 'derived',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Recovery-множитель (из профиля)',
  },
  {
    key: 'leanMass',
    group: 'athlete',
    labelRu: 'Тощая масса, кг',
    type: 'number',
    source: 'derived',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Recovery-множитель (вес × (1 − жир/100), из профиля)',
  },
  {
    key: 'beginnerReadiness',
    group: 'readiness',
    labelRu: 'Готовность новичка (IWF L1)',
    type: 'object',
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'assessBeginnerReadiness: пул классики и подсказка readiness',
  },
  {
    key: 'femaleScreen',
    group: 'readiness',
    labelRu: 'Женский скрининг',
    type: 'object',
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Флаги/подсказки (не диагноз), гейты женского модуля',
  },
  {
    key: 'femalePhaseMode',
    group: 'readiness',
    labelRu: 'Фазовый режим цикла',
    type: 'enum',
    options: ['off', 'calendar', 'symptoms'],
    defaultValue: 'off',
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Календарь/симптомы → снижение объёма лютеиновых недель',
  },
  {
    key: 'femaleCycleStartDate',
    group: 'readiness',
    labelRu: 'Старт цикла (ISO)',
    type: 'string',
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'Якорь лютеиновых недель (режим calendar)',
  },
  {
    key: 'femaleCycleLengthDays',
    group: 'readiness',
    labelRu: 'Длина цикла, дней',
    type: 'number',
    min: 21,
    max: 35,
    step: 1,
    defaultValue: 28,
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'Длина цикла для лютеиновых недель (21–35)',
  },
  {
    key: 'femaleLutealVolumePct',
    group: 'readiness',
    labelRu: 'Снижение объёма в лютеиновой фазе, %',
    type: 'number',
    min: 0,
    max: 20,
    step: 1,
    defaultValue: 0,
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'Параметр пользователя (0–20): снижение объёма лютеиновых недель',
  },
  {
    key: 'femaleSymptomVolumePct',
    group: 'readiness',
    labelRu: 'Снижение объёма по самочувствию, %',
    type: 'number',
    min: 0,
    max: 20,
    step: 1,
    defaultValue: 0,
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'При checkinScore ≤2.5 в режиме symptoms (0–20)',
  },
  {
    key: 'checkinScore',
    group: 'readiness',
    labelRu: 'Балл чек-ина (1–5)',
    type: 'number',
    min: 1,
    max: 5,
    step: 1,
    source: 'derived',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Режим symptoms и UI-обход autoDeload; должен влиять через движок (TP-B-03)',
  },
  {
    key: 'readinessSafety',
    group: 'readiness',
    labelRu: 'Готовность/боль/красные флаги (снимок)',
    type: 'object',
    source: 'derived',
    effect: 'advisory',
    modes: QUICK,
    impacts: 'Честные предупреждения build path (stop/redFlags/caution/checked:false); веса и объём не меняет',
  },
  {
    key: 'mastersVolumePct',
    group: 'athlete',
    labelRu: 'Снижение объёма для masters (35+), %',
    type: 'number',
    min: 0,
    max: 20,
    step: 1,
    defaultValue: 0,
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Параметр пользователя (0–20, не норма): объём для masters',
  },
  // ——— Оборудование, травмы, ограничения, предпочтения (§4.1.5) ———
  {
    key: 'equipment',
    group: 'equipment',
    labelRu: 'Оборудование',
    type: 'array',
    defaultValue: [],
    source: 'user',
    effect: 'plan',
    modes: QUICK,
    impacts: 'filterPool, fallback, инъекции; обязательное подтверждение в Быстром',
  },
  {
    key: 'injuries',
    group: 'safety',
    labelRu: 'Травмы',
    type: 'array',
    defaultValue: [],
    source: 'user',
    effect: 'plan',
    modes: QUICK,
    impacts: 'gentleFactor (вес/RIR), isHardInjurySS/replace; safety-скрин',
  },
  {
    key: 'mobilityRestrictions',
    group: 'safety',
    labelRu: 'Ограничения подвижности',
    type: 'array',
    defaultValue: [],
    source: 'user',
    effect: 'plan',
    modes: QUICK,
    impacts: 'filterPool (builder); cycle-to-plan не читает; safety-скрин',
  },
  {
    key: 'favoriteExercises',
    group: 'equipment',
    labelRu: 'Предпочитаемые упражнения',
    type: 'array',
    defaultValue: [],
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts:
      'TP-B-02: builder — приоритет в selection, если упражнение в пуле и допустимо (safety/исключения выше); путь A (шаблон) — фиксированный состав',
  },
  {
    key: 'excludedExercises',
    group: 'safety',
    labelRu: 'Исключённые упражнения',
    type: 'array',
    defaultValue: [],
    source: 'user',
    effect: 'plan',
    modes: QUICK,
    impacts:
      'TP-B-02: filterPool + selection + пост-инъекции builder; путь A — гейты/адаптация шаблона; исключённое никогда не попадает в план; safety-скрин',
  },
  {
    key: 'allowExotic',
    group: 'safety',
    labelRu: 'Разрешить экзотические упражнения',
    type: 'boolean',
    defaultValue: false,
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts:
      'TP-B-02: builder filterByTier через filterPool (beginner/intermediate снимает экзотику; стронг-спец — при спецснаряде); путь A — шаблон фиксирован',
  },
  {
    key: 'avoidAxialLoad',
    group: 'safety',
    labelRu: 'Избегать осевой нагрузки',
    type: 'boolean',
    defaultValue: false,
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts:
      'TP-B-02: builder filterPool preferNonAxial (неосевые при наличии альтернатив); путь A — гейты/замены адаптации',
  },
  {
    key: 'bodyweightCapability',
    group: 'equipment',
    labelRu: 'Умения в упражнениях с собственным весом',
    type: 'object',
    source: 'user',
    effect: 'none',
    modes: PRO,
    impacts: 'Только опции замены упражнений (suggestExerciseAlternatives); сборка не читает (TP-B-02)',
  },
  {
    key: 'tireFixedMass',
    group: 'equipment',
    labelRu: 'Покрышка фиксированной массы',
    type: 'boolean',
    defaultValue: false,
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'TP-B-02: builder — tire_flip weight = масса покрышки при workMax.tire > 0; путь A — шаблон фиксирован',
  },
  {
    key: 'weakPoints',
    group: 'athlete',
    labelRu: 'Слабые точки',
    type: 'array',
    defaultValue: [],
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Бонус rankSSCycle, weakMultFor, инъекции (оговорка faithful — TP-C-04)',
  },
  {
    key: 'diagnosticLevel',
    group: 'readiness',
    labelRu: 'Уровень диагностики',
    type: 'enum',
    options: ['ok', 'warn', 'critical'],
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'critical → объём ×0.85, RIR+1 на сборке (builder/UI-гейт)',
  },
  // ——— Готовность, внешняя нагрузка, восстановление, питание, ПЭД, лаборатория (§4.1.6) ———
  {
    key: 'outsideLoad',
    group: 'outside',
    labelRu: 'Внешняя нагрузка вне зала',
    type: 'object',
    source: 'derived',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Множитель объёма, частота, outsideMetrics; null = выкл',
  },
  {
    key: 'acwr',
    group: 'readiness',
    labelRu: 'ACWR (острая:хроническая нагрузка)',
    type: 'object',
    source: 'derived',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Per-exercise объём/RIR и адаптация (builder/adapt-гарды); из дневника',
  },
  {
    key: 'hrvZone',
    group: 'readiness',
    labelRu: 'Зона HRV',
    type: 'string',
    source: 'derived',
    effect: 'advisory',
    modes: NORMAL,
    impacts: 'Advisory в авторегуляции (buildAutoregulation); веса не меняет',
  },
  {
    key: 'hrvMs',
    group: 'readiness',
    labelRu: 'HRV (мс)',
    type: 'number',
    source: 'derived',
    effect: 'snapshot',
    modes: NORMAL,
    impacts:
      'Снимок входа (в recovery не применяется: одиночный hrvMs читал бы localStorage he_hrv_log; HRV-множитель — только из hrvHistory при ≥7 значениях)',
  },
  {
    key: 'hrvHistory',
    group: 'readiness',
    labelRu: 'История HRV (мс)',
    type: 'array',
    source: 'derived',
    effect: 'plan',
    modes: QUICK,
    impacts:
      'TP-B-12: recovery-множитель (hrvReport при ≥7 значениях) + строка в rationale; снимок входа вместо localStorage he_hrv_log',
  },
  {
    key: 'sleepHours',
    group: 'readiness',
    labelRu: 'Сон, часов',
    type: 'number',
    source: 'derived',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Recovery-множитель (профиль)',
  },
  {
    key: 'stressLevel',
    group: 'readiness',
    labelRu: 'Уровень стресса',
    type: 'number',
    source: 'derived',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Recovery-множитель (профиль)',
  },
  {
    key: 'diaryTrend',
    group: 'readiness',
    labelRu: 'Тренд e1RM из дневника (28 дн)',
    type: 'array',
    source: 'derived',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Adapt-гарды/авторегуляция (просадка/плато); null = нет данных',
  },
  {
    key: 'calorieSurplus',
    group: 'athlete',
    labelRu: 'Профицит калорий',
    type: 'number',
    source: 'derived',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Nutrition-множитель бюджета (профиль)',
  },
  {
    key: 'proteinPerKg',
    group: 'athlete',
    labelRu: 'Белок, г/кг',
    type: 'number',
    source: 'derived',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Nutrition-множитель бюджета (профиль)',
  },
  {
    key: 'peds',
    group: 'ped',
    labelRu: 'ПЭД-контекст (вещества профиля)',
    type: 'array',
    defaultValue: [],
    source: 'derived',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Контекст/предупреждения без доз; mrvMult=1.00 (W1A); лимиты сессии',
  },
  {
    key: 'pedContext',
    group: 'ped',
    labelRu: 'ПЭД-контекст UI (фаза/антидопинг)',
    type: 'object',
    source: 'derived',
    effect: 'advisory',
    modes: QUICK,
    impacts:
      'W6B: фаза/contested для предупреждений PED-R*/RF*/антидопинга в карточке и плане; объём не меняется (mrvMult=1.00), дозы не назначаются; UI-контекст вне hash/id',
  },
  {
    key: 'pedDoses',
    group: 'ped',
    labelRu: 'Дозы ПЭД (не используется)',
    type: 'object',
    source: 'default',
    effect: 'none',
    modes: PRO,
    impacts: 'Не используется (W1A честность): дозы не запрашиваются и не выводятся',
  },
  {
    key: 'courseIntensity',
    group: 'ped',
    labelRu: 'Интенсивность курса ПЭД (не используется)',
    type: 'enum',
    options: ['mild', 'moderate', 'heavy'],
    source: 'default',
    effect: 'none',
    modes: PRO,
    impacts: 'Не используется (W1A честность): ПЭД-контекст не меняет объём',
  },
  {
    key: 'labMrvMultiplier',
    group: 'ped',
    labelRu: 'Лабораторный множитель MRV',
    type: 'number',
    source: 'derived',
    effect: 'plan',
    modes: PRO,
    impacts: 'Множитель бюджета (builder/cycle-to-plan); UI не передаёт — TP-B-06; нет источника → 1',
  },
  {
    key: 'velocityLossPct',
    group: 'methodology',
    labelRu: 'Потеря скорости VBT, % (legacy)',
    type: 'number',
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'Legacy VBT: vbtMult в builder (>20) и adapt-гарды; UI не передаёт с 2026-09-27',
  },
  {
    key: 'velocityHistory',
    group: 'methodology',
    labelRu: 'История VBT по лифтам (legacy)',
    type: 'object',
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'Legacy VBT: per-lift adapt-гарды/старые планы; UI не передаёт',
  },
  {
    key: 'cardioSuggested',
    group: 'outside',
    labelRu: 'Кардио zone2 подсказано (deprecated)',
    type: 'boolean',
    defaultValue: false,
    source: 'derived',
    effect: 'advisory',
    modes: PRO,
    impacts:
      'Deprecated/no-op для плана: подавляет advisory-предупреждение (finalize), структуру/контент не меняет; UI не передаёт',
  },
  // ——— Методика, объём, тейпер, медли (§4.1.7) ———
  {
    key: 'focus',
    group: 'methodology',
    labelRu: 'Фокус',
    type: 'enum',
    options: ['snatch', 'clean', 'squat', 'overhead', 'carry', 'stone'],
    defaultValue: null,
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'volumeMultForExercise/объём фокуса; null = без фокуса',
  },
  {
    key: 'methodology',
    group: 'methodology',
    labelRu: 'Порядок упражнений (методика)',
    type: 'enum',
    options: ['compound_first', 'pre_exhaust', 'post_exhaust'],
    defaultValue: 'compound_first',
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'orderByMethod только в adapt; faithful предупреждает',
  },
  {
    key: 'dupMode',
    group: 'methodology',
    labelRu: 'DUP-режим',
    type: 'enum',
    options: ['off', 'heavy_light', 'wave'],
    defaultValue: 'off',
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'applyDUP только в adapt; faithful предупреждает; beginner не применяется',
  },
  {
    key: 'intensityTech',
    group: 'methodology',
    labelRu: 'Техника интенсивности',
    type: 'enum',
    options: ['none', 'cluster'],
    defaultValue: 'none',
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'applyIntensity только в adapt; faithful предупреждает',
  },
  {
    key: 'volumeWavePct',
    group: 'methodology',
    labelRu: 'Амплитуда волны объёма, %',
    type: 'number',
    min: 0,
    max: 20,
    step: 1,
    defaultValue: 0,
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Волна объёма рабочих недель (+A/0/−A); параметр пользователя, не норма',
  },
  {
    key: 'volumeWaveScope',
    group: 'methodology',
    labelRu: 'Область волны объёма',
    type: 'enum',
    options: ['all', 'classics', 'accessories'],
    defaultValue: 'all',
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Область применения волны (builder/cycle-to-plan)',
  },
  {
    key: 'volumeWaveByLift',
    group: 'methodology',
    labelRu: 'Волна объёма по лифтам, %',
    type: 'object',
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts:
      'UI/алиас: в StrengthSportInput не объявлено; движок читает через (input as any) — snatch/cleanJerk/squat/pull',
  },
  {
    key: 'autoDeload',
    group: 'methodology',
    labelRu: 'Авто-делоды (4/7/11)',
    type: 'boolean',
    defaultValue: true,
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Делоды 4/7/11 (builder/taper/planner-pro); учитывает checkinScore в UI',
  },
  {
    key: 'conditioningDay',
    group: 'methodology',
    labelRu: 'Отдельный день кондиции (стронгмен)',
    type: 'boolean',
    defaultValue: true,
    source: 'user',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Отдельный cond_day стронга (builder)',
  },
  {
    key: 'rpeCap',
    group: 'methodology',
    labelRu: 'Потолок RPE топ-сингла',
    type: 'number',
    min: 8.5,
    max: 10,
    step: 0.5,
    defaultValue: 9.5,
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'Топ-сингл ≥ cap → вес −2.5% (builder); undefined = выкл',
  },
  {
    key: 'deadliftGrip',
    group: 'methodology',
    labelRu: 'Хват становой',
    type: 'enum',
    options: ['overhand', 'straps', 'mixed'],
    defaultValue: 'overhand',
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'Предупреждение техники/рационал (builder/export)',
  },
  {
    key: 'blockModel',
    group: 'methodology',
    labelRu: 'Модель периодизации (блоки)',
    type: 'enum',
    options: ['strong5', 'toro4', 'wave'],
    defaultValue: 'strong5',
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'Модель тейпера/периодизации (taper/cycle-to-plan/builder)',
  },
  {
    key: 'openerSingles',
    group: 'methodology',
    labelRu: 'Opener-сингл 90% в последнюю неделю',
    type: 'boolean',
    defaultValue: true,
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'UI всегда передаёт true; движок включает только при явном true (стронгмен + дата старта)',
  },
  {
    key: 'medleyPreview',
    group: 'contest',
    labelRu: 'Предпросмотр медли (legacy)',
    type: 'object',
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'Legacy: слайдеры медли; UI намеренно не передаёт (приоритет medleyEvents)',
  },
  {
    key: 'medleyEvents',
    group: 'contest',
    labelRu: 'Медли-ивенты (per-event)',
    type: 'array',
    source: 'user',
    effect: 'plan',
    modes: PRO,
    impacts: 'Per-event distanceM/timeCapS (только реально тронутые поля)',
  },
  // ——— Цикл / готовые программы (§4.1.8) ———
  {
    key: 'cycleId',
    group: 'season',
    labelRu: 'Готовая программа (id цикла)',
    type: 'string',
    defaultValue: '',
    source: 'user',
    effect: 'plan',
    modes: QUICK,
    impacts: 'Путь A: сборка buildSSCyclePlan по шаблону; builder игнорирует',
  },
  {
    key: 'cycleMode',
    group: 'season',
    labelRu: 'Режим сборки цикла',
    type: 'enum',
    options: ['faithful', 'adapt'],
    defaultValue: 'faithful',
    source: 'user',
    effect: 'plan',
    modes: QUICK,
    impacts: 'faithful = дословно (дефолт), adapt = с гардами билдера',
  },
  {
    key: 'cycleConsent',
    group: 'safety',
    labelRu: 'Согласие на daily-max (болгарский цикл)',
    type: 'boolean',
    defaultValue: false,
    source: 'default',
    effect: 'plan',
    modes: NORMAL,
    impacts: 'Fail-closed гейт болгарского цикла; без согласия сборка заблокирована',
  },
  {
    key: 'workMode',
    group: 'other',
    labelRu: 'Режим мастера (Быстрый/Обычный/Про)',
    type: 'enum',
    options: ['quick', 'normal', 'pro'],
    defaultValue: 'normal',
    source: 'user',
    effect: 'none',
    modes: QUICK,
    impacts: 'UI-only ось глубины: не влияет на контент, inputSnapshotHash и plan.id; legacy = normal',
  },
];

/** Список ключей схемы (88: 87 полей StrengthSportInput + volumeWaveByLift). */
export const STRENGTH_SPORT_PARAM_KEYS: string[] = STRENGTH_SPORT_PARAM_SPECS.map((s) => s.key);

const SPEC_BY_KEY: Record<string, StrengthSportParamSpec> = (() => {
  const map: Record<string, StrengthSportParamSpec> = {};
  for (const spec of STRENGTH_SPORT_PARAM_SPECS) map[spec.key] = spec;
  return map;
})();

const WORK_MODES: StrengthSportWorkMode[] = ['quick', 'normal', 'pro'];

/** Поля, для которых null — легальное «пусто/выкл» по типу StrengthSportInput. */
const NULLABLE_KEYS = new Set<string>([
  'focus',
  'outsideLoad',
  'acwr',
  'diaryTrend',
  'weightCutProtocolSS',
  'weightCutProtocol',
  'contest',
  'medleyPreview',
  'medleyEvents',
]);

const ISO_DATE_KEYS = new Set<string>(['startDate', 'competitionDate', 'femaleCycleStartDate']);

const STRING_ARRAY_KEYS = new Set<string>([
  'equipment',
  'mobilityRestrictions',
  'favoriteExercises',
  'excludedExercises',
  'weakPoints',
  'peds',
  'userWorkMaxKeys',
]);

const NUMERIC_ARRAY_KEYS = new Set<string>(['hrvHistory']);

const ACWR_ZONES = ['undertrained', 'optimal', 'caution', 'dangerous'];

/** Локальная проверка ISO-даты YYYY-MM-DD без Date (календарная корректность). */
function isIsoDateStrict(raw: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1) return false;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  return d <= daysInMonth;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Спеки, доступные в режиме мастера (Быстрый/Обычный/Про); неизвестный режим → normal. */
export function paramsForWorkMode(mode: StrengthSportWorkMode): StrengthSportParamSpec[] {
  const m: StrengthSportWorkMode = WORK_MODES.includes(mode) ? mode : 'normal';
  return STRENGTH_SPORT_PARAM_SPECS.filter((s) => s.modes.includes(m));
}

/**
 * Валидация параметров (чистая, без побочных эффектов).
 * - неизвестные ключи → warning (не error);
 * - NaN/Infinity/неверный тип/вне диапазона/enum не из options → error;
 * - `opts.mode` не фильтрует ошибки (скрытые поля в состоянии продолжают действовать —
 *   честность режимов), а добавляет warning о том, что параметр скрыт в этом режиме.
 */
export function validateStrengthSportParams(
  input: Partial<StrengthSportInput>,
  opts?: { mode?: StrengthSportWorkMode },
): { ok: boolean; errors: Array<{ key: string; message: string }>; warnings: string[] } {
  const errors: Array<{ key: string; message: string }> = [];
  const warnings: string[] = [];
  if (!isPlainObject(input)) {
    return { ok: false, errors: [{ key: '', message: 'Ожидается объект параметров' }], warnings };
  }
  const mode = opts?.mode && WORK_MODES.includes(opts.mode) ? opts.mode : null;
  const visible = mode ? new Set(paramsForWorkMode(mode).map((s) => s.key)) : null;

  for (const [key, raw] of Object.entries(input as Record<string, unknown>)) {
    const spec = SPEC_BY_KEY[key];
    if (!spec) {
      warnings.push(`Неизвестный параметр «${key}» — игнорируется`);
      continue;
    }
    if (raw === undefined) continue;
    if (visible && !visible.has(key)) {
      warnings.push(`Параметр «${key}» скрыт в режиме «${mode}», но сохраняется и действует`);
    }
    if (raw === null) {
      if (NULLABLE_KEYS.has(key)) continue;
      errors.push({ key, message: `${spec.labelRu} (${key}): null недопустим` });
      continue;
    }

    switch (spec.type) {
      case 'number': {
        if (typeof raw !== 'number' || !Number.isFinite(raw)) {
          errors.push({ key, message: `${spec.labelRu} (${key}): ожидается конечное число` });
          break;
        }
        if (typeof spec.min === 'number' && raw < spec.min) {
          errors.push({ key, message: `${spec.labelRu} (${key}): ${raw} меньше минимума ${spec.min}` });
        }
        if (typeof spec.max === 'number' && raw > spec.max) {
          errors.push({ key, message: `${spec.labelRu} (${key}): ${raw} больше максимума ${spec.max}` });
        }
        break;
      }
      case 'boolean': {
        if (typeof raw !== 'boolean') {
          errors.push({ key, message: `${spec.labelRu} (${key}): ожидается true/false` });
        }
        break;
      }
      case 'string': {
        if (typeof raw !== 'string') {
          errors.push({ key, message: `${spec.labelRu} (${key}): ожидается строка` });
          break;
        }
        if (ISO_DATE_KEYS.has(key) && raw !== '' && !isIsoDateStrict(raw)) {
          errors.push({ key, message: `${spec.labelRu} (${key}): ожидается дата ISO YYYY-MM-DD` });
        }
        break;
      }
      case 'enum': {
        if (typeof raw !== 'string' || !spec.options || !spec.options.includes(raw)) {
          errors.push({
            key,
            message: `${spec.labelRu} (${key}): ожидается одно из: ${(spec.options || []).join(', ')}`,
          });
        }
        break;
      }
      case 'array': {
        if (!Array.isArray(raw)) {
          errors.push({ key, message: `${spec.labelRu} (${key}): ожидается массив` });
          break;
        }
        if (STRING_ARRAY_KEYS.has(key) && raw.some((x) => typeof x !== 'string')) {
          errors.push({ key, message: `${spec.labelRu} (${key}): элементы должны быть строками` });
        }
        if (NUMERIC_ARRAY_KEYS.has(key) && raw.some((x) => typeof x !== 'number' || !Number.isFinite(x) || x <= 0)) {
          errors.push({ key, message: `${spec.labelRu} (${key}): элементы должны быть конечными числами > 0` });
        }
        if (key === 'injuries' && raw.some((x) => typeof x !== 'string' && !isPlainObject(x))) {
          errors.push({ key, message: `${spec.labelRu} (${key}): элементы — строка или объект травмы` });
        }
        break;
      }
      case 'object': {
        if (!isPlainObject(raw)) {
          errors.push({ key, message: `${spec.labelRu} (${key}): ожидается объект` });
          break;
        }
        if (key === 'workMax') {
          for (const [lift, v] of Object.entries(raw)) {
            if (v === undefined || v === null) continue;
            if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1000) {
              errors.push({ key, message: `ПМ «${lift}»: ожидается число 0–1000 кг` });
            }
          }
        }
        if (key === 'acwr') {
          if (typeof raw.ratio !== 'number' || !Number.isFinite(raw.ratio) || raw.ratio < 0) {
            errors.push({ key, message: 'ACWR.ratio: ожидается неотрицательное число' });
          }
          if (typeof raw.zone !== 'string' || !ACWR_ZONES.includes(raw.zone)) {
            errors.push({ key, message: `ACWR.zone: ожидается одно из: ${ACWR_ZONES.join(', ')}` });
          }
        }
        break;
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

/**
 * Нормализация входа: обрезает неизвестные ключи, приводит типы по схеме
 * (числовые строки → number, 'true'/'false' → boolean), отбрасывает мусор
 * (NaN/неверный тип/enum вне options), не мутирует вход. Диапазоны НЕ клампятся —
 * это задача валидации (`validateStrengthSportParams`), чтобы ошибка не терялась.
 */
export function normalizeStrengthSportParams(input: Record<string, unknown>): Partial<StrengthSportInput> {
  const out: Record<string, unknown> = {};
  if (!isPlainObject(input)) return out as unknown as Partial<StrengthSportInput>;

  for (const [key, raw] of Object.entries(input)) {
    const spec = SPEC_BY_KEY[key];
    if (!spec || raw === undefined) continue;
    if (raw === null) {
      if (NULLABLE_KEYS.has(key)) out[key] = null;
      continue;
    }
    switch (spec.type) {
      case 'number': {
        let n: number | null = null;
        if (typeof raw === 'number') n = raw;
        else if (typeof raw === 'string' && raw.trim() !== '') n = Number(raw);
        if (n !== null && Number.isFinite(n)) out[key] = n;
        break;
      }
      case 'boolean': {
        if (typeof raw === 'boolean') out[key] = raw;
        else if (raw === 'true' || raw === '1') out[key] = true;
        else if (raw === 'false' || raw === '0') out[key] = false;
        break;
      }
      case 'string': {
        if (typeof raw === 'string') out[key] = raw;
        break;
      }
      case 'enum': {
        if (typeof raw === 'string' && (!spec.options || spec.options.includes(raw))) out[key] = raw;
        break;
      }
      case 'array': {
        if (!Array.isArray(raw)) break;
        if (STRING_ARRAY_KEYS.has(key)) out[key] = raw.filter((x) => typeof x === 'string');
        else if (key === 'injuries') out[key] = raw.filter((x) => typeof x === 'string' || isPlainObject(x));
        else if (NUMERIC_ARRAY_KEYS.has(key))
          out[key] = raw.filter((x) => typeof x === 'number' && Number.isFinite(x) && x > 0);
        else out[key] = raw.slice();
        break;
      }
      case 'object': {
        if (isPlainObject(raw)) out[key] = { ...raw };
        break;
      }
    }
  }

  return out as unknown as Partial<StrengthSportInput>;
}
