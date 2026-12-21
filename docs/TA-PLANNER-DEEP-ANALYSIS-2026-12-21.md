# Силовой планировщик ТА/стронгмена — глубокий анализ (2026-12-21)

> Цикл глубокого анализа силового планировщика (тяжёлая атлетика / силовой экстрим / гибрид) перед проектированием
> двух путей (готовые программы + генерация по данным), режимов «про/обычный/быстрый», детализированных пояснений,
> ПЭД-слоя и визуального оформления. Документ фиксирует фактическое состояние кода и документов на 2026-12-21.
> Метод: read-only разведка (engine 183 модуля, UI 34 файла, тесты, e2e, CI), сверка с `docs/TA-PLANNER-WAVE22-2026-12.md`,
> `docs/TA-PLANNER-BACKLOG-2026-12.md` §6, `docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md`, `docs/TA-PLANNER-AUDIT-ROUND2-2026-12.md`,
> `docs/TA-PLANNER-BB-AUTO-PARITY-AUDIT-2026-12-21.md`. Код приложения не изменялся; чужие WIP-файлы других сессий не затронуты.
> Связанные новые документы: `TA-PLANNER-TWO-PATHS-2026-12-21.md`, `TA-PLANNER-MODES-EXPLANATIONS-2026-12-21.md`,
> `TA-PLANNER-PED-LAYER-2026-12-21.md`, `TA-PLANNER-RESEARCH-2026-12-21.md`, `TA-PLANNER-VISUAL-DESIGN-2026-12-21.md`,
> `TA-PLANNER-TOP-PLAN-2026-12-21.md`, `TA-PLANNER-INDEX-2026-12-21.md`.

## 1. Сводка

- **Что уже есть.** Зрелый детерминированный движок (183 модуля, 56 077 строк) и 34 UI-файла (28 622 строки): два фактических
  пути сборки (готовый цикл `buildSSCyclePlan` и параметрический `buildStrengthPlan`/worker) при 82 полях входа; 32 готовых
  цикла (14 ТА + 14 стронг + 4 гибрид) с гидом, фильтрами и сравнением; 17 сплит-паттернов; 99 упражнений с техникой, «что/зачем/почему»
  и инструкциями; методика (9 принципов + 10 разделов/36 пунктов + 9 evidence-тегов с PMID), глоссарии (53+10 и 37+8), IWF-правила
  (8 секций/32 пункта), Strongman Event Playbook (38 ивентов), Cue/Drill Pack (18 тегов + 16 фаз + conditioning), Plan Coach (17+ правил),
  Log Progress, профиль интенсивности, сравнение планов/недель, экспорт (печать с пояснениями, XLSX 3 листа, CSV «план vs факт», JSON/CSV
  журнал, ICS, Telegram/дайджест). Тесты зоны: 204 engine + 104 UI файла; полный `npm run test:ta` — 308 файлов / 3792 теста; CI-шаг 119 файлов.
- **Что не так для нового цикла.** (1) Два пути не разведены в UX: вход сразу в 7-шаговую форму, 32 цикла спрятаны в селекте на 4-м шаге
  и в свёрнутом гиде на шаге «Качество», «Библиотека» — это сохранённые планы на шаге «Экспорт», а не каталог готовых программ; нет режима
  «пауэрлифтинг»/готовых PL/BB-программ. (2) Режимов «про/обычный/быстрый» нет — только 2 quick-start пресета параметров и уровень
  `beginner…enhanced`; «PRO» — заголовки, не слой. (3) Пояснения «почему» богаты на уровне упражнения и справочников, но нет объяснений уровня
  сета/веса, дня, «почему это упражнение в слоте/почему не альтернатива», нет источников на уровне назначений; hint 10.5px `opacity .72`,
  ключевые карточки свёрнуты (`defaultOpen={false}` 54 раза). (4) ПЭД-слой = 1 модуль 89 строк с недоказанными кривыми/коэффициентами и
  скрытыми дефолтами доз (500 мг/4 IU/10 IU), `details` не выводится, дозы/интенсивность/lab-множитель из UI не передаются, `enhanced`
  бюджет 135 без ПЭД расходится с прогрессией; предупреждений/ПКТ/TRT/анализов нет. (5) Путь A (готовые циклы) не фильтрует
  `excludedExercises`/`mobilityRestrictions`/предпочтения, травмы только ослабляют вес/повторы, а не заменяют упражнение; `faithful`
  не отменяет инъекции коррекций из UI и дат-тейпер/делод-скейл — «дословность» частичная. (6) Техдолг: `StrengthSportConstructor` 7161 стр.,
  `StrengthSportPlanView` 6037 стр., `any` ~859, дубли логики builder↔cycle-to-plan, 12 файлов ≥1000 строк; визуальные расхождения токенов
  (гибрид `#0ea5e9` vs `#3b82f6`), APK-CSS покрывает 58 из 528 `data-ss`-хуков, 44px держат только юнит-гарды, а не `check-apk-markers`.
- **Вердикт.** База — сильная и честная (детерминизм контента, evidence-теги, разделение логов/ивентов, тесты). Для топ-уровня нужны:
  продуктовый слой выбора (каталог готовых программ), режимы как ось глубины, трассируемые пояснения, безопасный ПЭД-слой (сначала
  закрыть P0-1/P0-2), визуальная системность и наращивание тестов/ширины библиотек (PAR-1…PAR-8). Полный план — `TA-PLANNER-TOP-PLAN-2026-12-21.md`.

## 2. Архитектура и конвейер сборки (как есть)

### 2.1. Точка входа и поток

- `TrainingScreen.tsx:89-90` лениво импортирует `StrengthSportConstructor`; рендер окна конструктора — `TrainingScreen.tsx:1736-1904` при
  `planningTrack === 'strength'` (`:1899`). Карточка хаба «Стронг+ТА» — `TrainingScreen_parts/nav.ts:140-145`.
- Мастер и просмотр плана — один компонент `StrengthSportConstructor.tsx` (7161 стр., 7 шагов `params → athlete → outside → split → plan →
  quality → export`, `strength-sport-wizard-nav.ts:13-16`); `StrengthSportPlanView.tsx` (6037 стр., 127 `data-ss`), `StrengthSessionRunner.tsx`
  (1895 стр.), `StrengthLogProgressCard.tsx` (1329 стр.), `StrengthUI.tsx` (1746 стр., kit-примитивы), `useStrengthSportWizard.ts` (1001 стр.),
  `strength-sport-wizard-nav.ts` (608 стр.).
- Сборка (`StrengthSportConstructor.tsx:1791-1870`): выбран `cycleId` → `buildSSCyclePlan(...)`, иначе `buildStrengthPlanAsync` (worker + sync
  fallback); затем `finalizeStrengthSportPlan`; затем UI-инъекции коррекций по `weakPoints`. Снимок входа — `plan.inputSnapshot`.
- Черновик `he_ss_wizard_draft_v1` (`strength-sport-wizard-nav.ts:11,37-66`), состояние хука `he_ss_wizard_state_v1` (`useStrengthSportWizard.ts:49`).
  При первом входе шаг всегда `params` (`useStrengthSportWizard.ts:123`). Онбординга/экрана выбора пути нет.

### 2.2. Движковые пути

| Аспект | Путь A: готовый цикл | Путь B: параметрическая генерация |
|---|---|---|
| Вход | `cycleId` (+ `cycleMode: faithful|adapt`, `cycleConsent`) | `StrengthSportInput` (82 поля, `strength-sport.types.ts:152-283`) |
| Движок | `strength-sport-ss-cycle-to-plan.engine.ts` (1595 стр.) + `strength-sport-ss-selector.engine.ts` (выбор цикла) | `strength-sport-builder.engine.ts` (1903 стр.) + worker (`build-async`/`build-worker-handler`) |
| Выбор | `rankSSCycle` скоринг (база 100; `fit` exact ≥120 / close ≥85 / stretch; гейты `bulgarian`, новичок; штрафы/бонусы), `ss-selector:52-211` | `recommendStrengthSportPattern(mode, days, level, goal, equipment)` → `patternId` (`strength-sport-split-patterns.ts:26-339`, 17 паттернов) |
| Режимы | `faithful` (дефолт) — сеты/повторы/% 1-в-1, вес = база × `tmFactor` × `%`, без ACWR/outside/VBT/бюджета; `adapt` — + `pmForWeek`, ACWR/outside/VBT/trend/весогонка, срез бюджета, frequencyPenalty, волна/DUP/интенсив-техника/conditioning/методика; болгарский fail-closed (`cycle-to-plan:538-559`) | Один детерминированный builder; вариативность — параметрами (`goal`, `level`, `blockModel`, `dupMode`, `intensityTech`, `volumeWavePct/*Scope/*ByLift`, `autoDeload`, `taperWeeks`, `rpeCap`, `conditioningDay`, `openerSingles` и др.) |
| Фазы/делод | из шаблона; дат-тейпер/внешний тейпер/делод-скейл (distance×0.5/reps×0.7), warmup/rest/tempo генерируются движком (`cycle-to-plan:758-930,1015-1045`) | `buildPhaseDistribution` (`strength-sport-progression.ts:159-235`), авто-делод `[4,7,11]` (`strength-sport-taper.engine.ts:129-133`), `taperWeeks` 0–2 |
| Бюджет/объём | как в шаблоне; в `adapt` — срезы | `weeklyBudget` = уровень (60/85/110/135) × PED `mrvMult` × `labMrvMultiplier` × питание/восстановление (`builder:494-513,597-609`) |
| Финализация | `finalize` для faithful отключает капы/MRV/инъекции (`finalize:99-104`, ветки `!faithfulCycle`) | `finalize` применяет капы, MRV, инъекции prehab/кондиции, placeholder-оценки |
| Сезон/год | `buildAnnualFromSSCycles` (`ss-annual.engine.ts:42-180`), сезон 6 пресетов (`season-planner:68-150`) | год из планов `strength-sport-annual.ts` (201–315), мультипик (458–535), undo/redo (541–630); межмезо-прогрессия (`strength-sport-mesocycle.ts:6-75`) |

**Выбор цикла** (`strength-sport-ss-selector.engine.ts`): только среди циклов того же `mode` (`:53`); база 100; болгарский — только
advanced/enhanced, возраст <50, явное согласие `cycleConsent`, ACWR не caution/dangerous (`:42-50`); новичок блокирует циклы без `beginner`
(`:70-79`); штрафы/бонусы: уровень (+10/−25), дни (+20/−10/−30), masters 40+ и 6-дневные (−15), недели (+15/−5/−20), снаряды (−15/
фолбэк), пик (+10), weakPoints (+8/токен, cap 16), contestEvents (+5/событие, cap 15), цель (масса/техника/поддержание), `fit` (`:80-206`).
Рекомендация не выбирается автоматически — UI показывает её и даёт селект с опцией «Без цикла — параметрический план» (`Constructor.tsx:5115-5148`).

**Замечание о детерминизме:** контент детерминирован (random в выборе упражнений/сетов отсутствует), но `plan.id` использует
`Date.now()+Math.random()` (`builder:1860`, `cycle-to-plan:1339`, `plan-io:327,901`), а builder читает `localStorage['he_hrv_log']` прямо в
build path (`builder:554-569`; `recovery-budget.engine.ts:32-41`; worker подменяет хранилище шимом `build-worker-handler:36-40,68-100`). Это
контент не ломает при одинаковом снимке, но «чистая функция сборки» не абсолютна — это надо зафиксировать контрактом (см. находку P1-2).

### 2.3. Что уже закрыто волнами 13–22 (не переоткрывать)

См. `docs/TA-PLANNER-WAVE22-2026-12.md` и баннер `docs/TA-PLANNER-BB-AUTO-PARITY-2026-12.md:3-108`: 308/3792, 183/204/34/104, CI 119;
лог v3 (`skipped`/`occurrence`), полный экспорт/импорт журнала (CSV/JSON), ивент-единицы и event-политика тоннажа, суперсеты 2–4,
reorder/remap/fakestale (`buildWarningsStale`), `phaseTitle`, силовая валидация + live-check, `safety-advisory`/`pm-calibration`/`closed-loop`,
unified `safety.caution` advisory, `EXERCISE_CATALOG_FULL` 661→(актуально 675 уник. с BB-supplement; SS-каталог 99 id) и т.д.
Осознанные ограничения: F-9 repeating weeks, F-15 i18n RU-only, T-3 рефакторинг крупных файлов, E-1 внешние рекорды «нет данных»,
E-2 CV/облако/LLM, E-3 глубокие wearable, E-4 подписки/«AI»-ярлыки, E-5 симулятор стронга-эвристика, B-13 сброс замера, T-4..T-8.

## 3. Данные, каталоги, контент

### 3.1. Готовые программы

- **32 цикла** `SS_CYCLES` (`src/data/ss-cycles/ss-cycle-index.ts:42-78`; 34 файла данных, 3 058 строк / 164 219 симв.; реэкспорт
  `strength-sport-registry.ts:33`): ТА 14, стронг 14, гибрид 4. Параметры по `meta` (`ss-types.ts:60-88`): недели 2–12 (среднее 7.8);
  дни 3–6 (3× — 4 цикла, 4× — 20, 5× — 6, 6× — 2); уровни beginner 14 / intermediate 29 / advanced 28 / enhanced 11; периоды base 11 /
  build 5 / peak 8 / mixed 8; `needsSpecialty` 14; `bulgarian` 1 (`ss-ta-bulgarian`); `tmFactor` 1 (`ss-sm-531-4`, 0.9);
  `deloadWeeks` 20, `taperWeeks` 10, `mockWeeks` 7; оборудование: barbell 32, stone 8, log 8, farmers 7, yoke 6, dumbbell 3, keg/sandbag/tire по 1;
  `sourcePhaseSource`: original 19 / inferred 13.
- **Происхождение:** в `CYCLES_GUIDE_SOURCE_MAP` (`strength-sport-cycles-guide.engine.ts:102-234`) 26 `explicit` (в основном обезличенные
  «открытый интернет-цикл/методика», без URL/PMID) и 6 `not_stated` (`ss-ta-peak-4`, `ss-ta-base-6`, `ss-sm-press-6`, `ss-sm-peak-4`,
  `ss-hb-mix-8`, `ss-hb-transit-2`). Авторы/ссылки/PMID не выдумываются — это правильная политика, но для каталога «проверенных программ»
  статус источника должен быть виден в карточке всегда.
- **Чего нет:** режима/циклов **пауэрлифтинга** (SBD как основной лифт), готовых **бодибилдинг**-программ в SS-каталоге (в общем реестре
  `src/data/lms-cycles/lms-cycle-index.ts:161-308` есть 141 запись `LMS_CYCLES`: по `meta.direction` — bodybuilding 56, powerlifting 59, bench 20, deadlift_bench 5, armwrestling 1 (по префиксу файлов `cycle-bb*` — 52); но это не SS-путь), каталога программ как
  сущности (см. 3.2), сильных injury/exclusion-гейтов в применении цикла (см. 7 и P0-2).
- **Справочник, не генератор:** `CYCLES_GUIDE` 32 записи, фильтры/поиск/сравнение 2 циклов/сводка/текст (`cycles-guide:287-504`).
  UI-карточка `StrengthCyclesGuideCard.tsx` (623 стр.) — на шаге «Качество», `defaultOpen=false` (`Constructor.tsx:6335-6337`).
- **Сплиты:** 17 паттернов (`strength-sport-split-patterns.ts:26-339`): ТА 6, стронг 6, гибрид 5, включая `wl_rolling_3_1`/`sm_rolling_3_1`.
- **Plan library ≠ каталог:** `strength-sport-plan-library.engine.ts` (350 стр.) — список/переименование/удаление/сводка/сравнение
  **сохранённых пользовательских** планов (до 20 в `strength-sport-storage.ts:136,213`); UI `StrengthPlansLibraryCard.tsx` (505 стр.) — на шаге
  «Экспорт», `defaultOpen=false`, без фильтров/поиска/категорий/превью. Это «Мои планы», а не витрина готовых программ.
- **Quick-start:** 2 пресета `base`/`pro` (`strength-sport-wizard-nav.ts:551-595`), только патч параметров, не трогает ПМ/даты/травмы; дисклеймер
  «заготовка, не рекомендация» — в `title`/`aria-label` (`Constructor.tsx:3690-3691`); применение молча перезаписывает недели/дни/цикл
  (`:3462-3483`). Это не UI-режим.

### 3.2. Каталог упражнений и контент

- `SS_EX_META` **99** (name/group/pattern; группы: legs 51, back 24, shoulders 16, core 4, chest 2, arms 2; паттерны: hinge 40, carry 14,
  squat 14, vertical_push 14, isolation 6, core 4, horizontal_push 2, horizontal_pull 2, vertical_pull 2, lunge 1), `SS_TECHNIQUE` **99**
  (`strength-sport-pool.engine.ts:777-982`); 11 пулов (138 ссылок, 81 уникальный id, 18 записей вне пулов), `OLY_IDS` 30, `STRONG_IDS` 32,
  `EVENT_META` **38** (`event-types.ts:19`), `STRONG_FALLBACK` 32 записи / 28 коэффициентов. Метаданные SS-каталога бедные: только
  name/group/pattern; `equipment`/`technique` — из общего каталога `getExerciseByIdFull` + `SS_TECHNIQUE`; отдельных полей мышц/замен/противопоказаний нет.
- **«Что/зачем/почему»:** `strength-sport-exercise-why.ts` — 99 записей `what/why/mistakes` (`:22-260`), 8 семейств, `EXTRA_TECHNIQUE` 14,
  источник задан на семейство (`:337-346`), `exerciseWhy(id)` (`:371-389`); используется в PlanView (`StrengthSportPlanView.tsx:3988`) и печати
  (`strength-sport-export.ts:425-453`), XLSX (`:738`). Нет персональной привязки к неделе/дню/слоту и нет «почему не альтернатива».
- **Инструкции:** `strength-sport-exercise-instructions.engine.ts` (1151 стр.) — 99 id, 24 поля (`steps/cues/mistakes/equipment/alternatives/
  safety/stretch/peak/mmc/tempo/order/progression/restSeconds/planTempo/biomech/targetMuscle/source/evidence/...`), `PROFILE_OVERRIDES` 23,
  `GENERIC_STEPS` 10 паттернов; `alternatives` вычисляются по паттерну/группе (`:620`), не курированы; `source` = «методика репозитория»/`expert`,
  для generic — `heuristic` (`:108-127`).
- **Справочники:** `ta-methodology` 9 принципов; `methodology-guide` 10 секций / 36 пунктов / 9 evidence-строк; `strength-sport-evidence.ts` —
  9 тегов с PMID (`VBT20, ACWR, HRV, E1RM, TAPER, WEIGHT_CUT, POSE, BAR_PATH, OPENER`; поля `source, design, level, note`); глоссарий PRO 53+10
  и базовый 37+8; cue library 28; IWF Rules Pro 8 секций/32 пункта; SM Event Playbook 38 ивентов; SM Cue Pack 18 тегов + 16 фаз + conditioning;
  `SM_CORRECTIVES` 96; `TA_CORRECTIVES` 86; 12 комплексов и 12 праймеров.
- **Разрывы относительно BB-Auto (детали — `TA-PLANNER-BB-AUTO-PARITY-AUDIT-2026-12-21.md`):** Exercise Lab `biomech` 31/99 и `targetMuscle`
  22/99 против BB 64 записей/26 ключей/127 маппингов (PAR-2); библиотека 32 цикла vs 56 BB-циклов направления bodybuilding (52 по префиксу
  файлов `cycle-bb*`) и 17 vs 31 сплит (PAR-1); каталог 99 vs 593 —
  доменное отличие (PAR-7); `WHY`/инструкции/справочники/evidence — SS ≥ BB.
- **Дефекты данных (см. P1-1):** финализатор инъектит `plate_pinch`/`dead_hang` (`finalize:801,855-875`), которых нет в `SS_EX_META`/`WHY`
  (получат generic-инструкцию); предупреждение при этом про `wrist_curl` (`finalize:801`); инъекция QL `sandbag_carry` подписана
  «Чемоданная переноска» 32 кг (`finalize:1144-1163`).

## 4. Генерация по данным: 82 входных поля и их реальное влияние

Полная таблица параметров и дизайн пути B — в `TA-PLANNER-TWO-PATHS-2026-12-21.md`. Здесь — аудит фактического использования.

**Реально влияет на сборку** (проверено по `builder`/`cycle-to-plan`): `mode`, `goal`, `level`, `weeks` (2–16), `daysPerWeek` (2–6), `workMax`,
`equipment` (в builder — фильтр пула; в `filterPool` при пустом результате — fallback без equipment), `injuries` (`gentleFactor`: вес↓/RIR↑/повторы↑,
`builder:380-390`; в cycle-to-plan — только ослабление, без замены), `mobilityRestrictions`/`favoriteExercises`/`excludedExercises` (в builder),
`outsideLoad` (внешняя нагрузка), `weakPoints` (`weakMultFor`), `focus`, `methodology`, `dupMode`, `intensityTech`, `acwr` (совет/срезы),
`velocityLossPct`/`velocityHistory` (VBT-пороги), `diaryTrend`, `taperWeeks` (0–2), `volumeWavePct`/`volumeWaveScope`/`waveByLift`, `weightCutKg`,
`contest`/`contestStrategy`/`contestEvents`, `weightClass`, `rpeCap`, `deadliftGrip` (предупреждение разнохвата ≥85%), `blockModel`
(`strong5|toro4|wave`), `autoDeload`, `conditioningDay`, `openerSingles`, `sessionTime`, `medleyEvents`/`medleyPreview`, `sex`, `age`,
`bodyweight`, `trainingYears` (в проверках/выборках), `bodyFat`, `leanMass`, `hrvMs`, `sleepHours`, `stressLevel`, `courseIntensity` (в PED-кривой),
`peds`/`pedDoses` (PED-множитель), `labMrvMultiplier` (бюджет), `calorieSurplus`/`proteinPerKg` (бюджет), `diagnosticLevel` (critical → объём ×0.85,
RIR+1), `patternId`, `cycleId`/`cycleMode`/`cycleConsent`, `startDate`/`competitionDate`, `taperWeeks`, `checkinScore` (косвенно: UI → `autoDeload`
при score≤2, `Constructor.tsx:1635-1650,1717`; female symptoms; closed-loop), `hrvZone` (только advisory авторегуляции, `builder:1768-1777`),
`femaleScreen`/`femalePhaseMode`/`femaleCycleStartDate`/`femaleCycleLengthDays`/`femaleLutealVolumePct`/`femaleSymptomVolumePct` (женский модуль),
`mastersVolumePct`, `beginnerReadiness`, `allowExotic`, `avoidAxialLoad`, `entryTotalKg`, `attemptsFromForecast`, `wlCategoryKg` (отчёты/попытки,
не структура), `tireFixedMass`, `sessionsPerWeekActual` (снапшот), `userWorkMaxKeys` (калибровка/снапшот), `outsideLoad`/`acwr` и др.

**Объявлено, но НЕ используется/не подключено (пробелы):**
- `useContestTaper` — только объявлено (`types.ts:256`), поведение не читает;
- `bodyweightCapability` — только в `strength-sport-exercise-replace.engine.ts:86,520` (замены), не в генерации;
- `cardioSuggested` — только подавляет предупреждение в `finalize:1319`;
- `pedDoses`, `courseIntensity`, `labMrvMultiplier` — движок принимает, но UI не передаёт (`Constructor.tsx:1612-1613` передаёт только
  `peds = profile.pharma.currentSubstances`); значит ПЭД-кривые работают на дефолтах «500 мг / 4 IU / 10 IU» при указании имени без дозы
  (`ped-adaptation:69,74,79`), а `details` нигде не выводится; `enhanced` в бюджете = 135 без ПЭД (`builder:505`), а в прогрессии = advanced
  (`progression:74-75`) — рассогласование;
- `checkinScore` — не в builder напрямую (только UI-обход/женский/closed-loop); дневная боль/красные флаги в генерацию не входят;
- `wlCategoryKg` — в отчёты/попытки, не в структуру;
- в cycle-to-plan не участвуют: `excludedExercises`, `favoriteExercises`, `mobilityRestrictions`, `allowExotic`; травмы не заменяют упражнение
  (только вес/повторы), новичок-готовность и masters-частота — только предупреждения (`cycle-to-plan:1517-1538`);
- персонализация выбора упражнений: детерминированный пул по тегу (4–5 упражнений/день, `builder:802-813`; база 5/3/4/2 подходов `:208-216`)
  без истории упражнений/предпочтений/инвентаря на уровне слота (оборудование — на уровне пула);
- VBT/HRV/ACWR — advisory/срезы по политике, не автоправка веса (это осознанный инвариант).

**Дефолты и диапазоны** — `useStrengthSportWizard.ts:138-192,202-208`: `mode='weightlifting'`, `goal='strength'`, `level='intermediate'`,
`weeks=8`, `days=3`, `focus=null`, `methodology='compound_first'`, `dupMode='off'`, `intensityTech='none'`, `volumeWavePct=0`, `cycleMode='faithful'`,
`taperWeeks=1`, `rpeCap=9.5`, `deadliftGrip='overhand'`, `blockModel='strong5'`, `autoDeload=true`, `conditioningDay=true`, `sex='male'`,
`bodyweight=80`, `age=30`, `sessionTime='morning'`, дата старта — понедельник текущей недели. Демо-ПМ: `backSquat 120, deadlift 160, snatch 70,
cleanJerk 90, overheadPress 60, yokeWalk 200, farmersWalk 140, atlasStone 100` (`wizard-nav.ts:220-229`).

**Проверки/готовность:** `strength-sport-wizard-nav.ts:147-514` (чек-лист `workmax|cycle|dates|contest`, autofix `clear_cycle`/`clear_competition_date`),
плейсхолдеры `usedPlaceholderWorkMax`, `userWorkMaxKeys` (`:248+`), лимиты 20..300/10..100/2..16/2..6; `validateStrengthSportPlan` +
`checkStrengthSportPlanLive`; `buildWarnings` vs `plan.validation` (снимок vs live). `plan.id` — `Date.now()+Math.random()` (`builder:1860`,
`cycle-to-plan:1339`); `buildSSCyclePlan`/builder читают `he_hrv_log` через хранилище (`builder:554-569`, `recovery-budget:32-41`).

**Дублирование логики builder↔cycle-to-plan:** `orderByMethod`/`orderByMethodSS`, VBT-пороги, недельный бюджет, `weakMultFor`, обёртки
дат-тейпера реализованы дважды (`builder:136-142,315-350,494-513,221-306` vs `cycle-to-plan:236-242,148-179,200-233,336-410`) — риск дрейфа
(в `specialization.ts:3` комментарий обещает ×0.9, код возвращает 0.92, `:20`).

## 5. Логирование, аналитика, прогрессия, восстановление

- **`session-runner`** (`strength-sport-session-runner.engine.ts`, 1213 стр.): журнал `he_ss_session_log_v1` cap 5000; make/miss, e1RM (Эпли
  `weight*(1+reps/30)` — эвристика, `:382`), `skipped` (не входит в попытки/тоннаж/e1RM), `occurrence` дублей, event-units (`actualDistanceM`/
  `actualTimeSec`), `suggestNextWeight` (`:407`, подсказка, не автоприменение), сводки/PR/аналитика (`sessionSummary:506`, `cycleReport:735`,
  `sessionLogAnalytics:1025`), заметки.
- **`log-progress`**: `buildLogProgress` (`:206`) на аналитике/отчётах/истории; event-тоннаж 0, отдельные event records; plan-vs-fact, e1RM по
  лифтам/неделям, 7д объём, PR, adherence, прогресс-хинты (F-10), sparkline (SVG path, aria, `strength-sport-sparkline.engine.ts:68,109`).
- **`trends`**: сон/чек-ин/HRV/sRPE, ACWR EWMA (α=0.25, 7/28 дн, порог ≥7 точек, зоны 0.8/1.3/1.5), волатильность 35%; только advisory. ACWR
  не использует event-единицы (F-5; при <7 активных днях — `null`).
- **Прогрессия/калибровка/advisory:** `progression-suggest` (только аксессуары, при made==attempts, ≥plannedSets, без skipped), `replan`
  (будущие недели > completedThroughWeek, фактор 0.85–1.15, шаг 2.5 кг, sig-маркер), `pm-calibration` (0.85–1.15, шаг 0.5 кг, дельта ≥0.5;
  advisory; применение отдельным явным действием), `closed-loop` (`canScaleUp`), `safety-advisory` (боль/красные флаги/возврат,
  `scaleUpGateSS`; `caution` при неполных данных — консервативный блокер), `plan-coach` (17+ шаблонных id + INOL/advisories).
- **Остаточные ограничения (задокументированы):** калибровка advisory и не пересчитывает веса; `safety.caution` консервативно блокирует;
  MeetDay reload не вычитает простой; справочники техники 31/99 и 22/99; B-25 sig-маркер по содержимому плана; B-7 кастомная разминка
  проекции TA после `null` не хранится; B-8 `migratePlan` не санитайзит `buildWarningsStale`; `refreshStrengthSportDerived` мутирует `plan`;
  `filterPool` крайний случай «сессия без упражнений»; в weightlifting/hybrid с `['dumbbell']` P1-фолбэк пула возвращает штанговые
  олимпийские движения; пакетные правки копируют deload/taper-недели.
- **Сильные стороны:** единая event-политика (aggregates/plan-history/session-runner/log-progress/plan-io/plan-library/ta-plan-audit),
  детерминизм чистых функций (большинство — без DOM/storage), честные `data-*`-статусы, undo/redo, импорт/экспорт (CSV/JSON, merge/cap 5000),
  XLSX 3 листа с формульной защитой, planned-vs-fact.

## 6. UI/UX/APK/визуал

- **Размер и монолитность:** `StrengthSportConstructor.tsx` 7161 стр. (335 КБ), `StrengthSportPlanView.tsx` 6037 стр. (306 КБ) — 46% кода раздела;
  > 1000 строк — 5 файлов. Большинство секций `defaultOpen={false}` (54) и 33 вхождения `lazyBody`.
- **Путь пользователя:** вход сразу в «1 Параметры»; путь A (32 цикла) спрятан в селекте на шаге 4 и в свёрнутой карточке на шаге 6; «Библиотека»
  на шаге 7 = сохранённые планы; нет «Выбрать готовую программу или собрать по данным»; нет онбординга/туров.
- **Поля/плотность:** шаг 2 совмещает весогонку, тейпер 0–2, тактику попыток, entry total, IWF-готовность, женский скрининг/тазовое дно,
  «Стронг-PRO», ПМ, LVP; шаг 6 — почти целиком свёрнутые справочники; hint-строки 10.5px `opacity .72` (`StrengthUI.tsx:1074-1084,1118-1122`),
  `TEXT_2/TEXT_3` намеренно `#FFFFFF` (`:33-36`) — иерархия размером/opacity, длинные пояснения читать тяжело.
- **Безопасность в UI:** `StrengthPainAdvisoryCard` (579 стр.) свёрнута на шаге «Качество» (`Constructor.tsx:6270-6272`), при этом от неё зависит
  safety-гейт в плане (`PlanView:289-362,1112-1157,2088-2092,2250-2340`); в плане блокировка повышения без ссылки на карточку боли (только текст
  `safety-raise-hint`); женский скрининг и тазовое дно — вложенные `defaultOpen=false` (`Constructor.tsx:4446,4559`); много эмодзи-заголовков;
  локальные дисклеймеры 10–10.5px `opacity .7–.85`; общего medical-disclaimer-баннера на входе нет.
- **ПЭД в UI:** только уровень «💊 На курсе», чтение `he_profile_v2.pharma.currentSubstances` (`Constructor.tsx:1589-1614,1730`), строка
  `ped-honesty-note` 10px на шаге 6 (`:6013-6017`); нет показателя `mrvMult`/объяснения, что изменилось; нет связи/перехода к фарма-разделу
  или `aas-medicine`; дозы/интенсивность не вводятся.
- **Пояснения в UI:** `ex-why-short`/`ex-why` (`PlanView:4194-4204,5153-5186`), методика/источники — свёрнутые `defaultOpen=false` (`PlanView:2536-2576`;
  `Constructor:4113,6025,6109,6326-6333`), коуч-карточка (`StrengthPlanCoachCard.tsx:94-173`), профиль интенсивности (`StrengthPlanIntensityCard.tsx`),
  «Гид по 32 циклам», «Методика и доказательность — PRO», глоссарии, техника/правила/cue/playbook; сильный слой «зачем упражнение», но нет
  объяснений веса/дня/альтернативы и источников на уровне назначений.
- **Раннер:** инлайн-панель (не modal), недели/сессии чипами, «all previous values»/«повторить тренировку», заметки, неотмеченные сеты
  (прошлое/промах/пропуск), таймер отдыха `setInterval` 1с (не системный/не в уведомлении), warm-up ramp, суперсет-бейдж (только отображение),
  «след. вес», дистанция/время для ивентов, ✓/✗, RPE, итоги (объём/e1RM/PR), отчёт цикла. Нет RPE самочувствия/боли в раннере, голосовых/вибро.
- **Визуал/токены:** inline `ACCENT #00e68a`, `ACCENT_STRONG #f59e0b`, `ACCENT_HYBRID #3b82f6` (`StrengthUI.tsx:19-21`), но в конструкторе
  hybrid `#0ea5e9` (`Constructor.tsx:3379,3668`) — расхождение; захардкоженные статус-цвета (`#30D158/#FF9F0A/#FF3B30`), эмодзи-иконки;
  `HeroImg` в разделе не используется; web-токены в `src/styles.css` (`--accent:#00e68a`), APK `--accent:#c9f73a` (`src/styles-native.css`).
- **APK:** `styles-native-strongman.css` (611 строк, 89 селекторов `html.app-native…`, 58 упоминаний `[data-ss=]`), лениво грузится
  `strongman-apk-loader.ts:15-27` (вызов `useStrengthSportWizard.ts:591-593`), корень `.train-strong.ss-apk` (`Constructor.tsx:3663`);
  покрытие APK-CSS — 58 хуков против **528** вхождений `data-ss=` в 34 файлах; `scripts/check-apk-markers.mjs` для SS проверяет hostile-API
  и обязательные APK-вызовы экспорта/шаринга (SS-блок 7e-SS, `:1500-1571`), но НЕ 44px/визуальные маркеры; 44px и a11y держат юнит-гарды
  `ss-apk-controls.test.ts` (59 маркеров: 49 кнопок + 10 полей) и `ss-a11y-dialogs.test.ts` (aria-expanded ×8, aria-label ×51 и т.д.).
  Нет семантических заголовков h1/h2 и live-регионов у части баннеров; на 390×844 e2e проверяет только отсутствие overflow (0 offenders),
  page errors 0 (не читаемость 10px-текстов).
- **E2E/визуальный прогон:** `e2e/ta-planner-smoke.mjs` (978 стр., 430×932 и 390×844; ~24 `data-ss`-маркера, add-exercise, copy-exercise, move-week+undo,
  phaseTitle, импорт JSON журнала, 390 overflow, библиотека, `ped-honesty-note`, 0 page/React-ошибок); B-27 — 12 скриншотов 390×844/1440×900
  (в `%TEMP%\opencode\wave22-visual\`, не в репозитории). Визуальных дефектов в волне 22 не выявлено, но дизайн-док/система для раздела
  отсутствовали — новый: `TA-PLANNER-VISUAL-DESIGN-2026-12-21.md`.

## 7. ПЭД/фарм-слой (аудит)

Детальный дизайн и источники — `TA-PLANNER-PED-LAYER-2026-12-21.md`. Факты:

- Единственный модуль `strength-sport-ped-adaptation.ts` (89/98 строк): `adaptForPEDsSS(peds, pedDoses, courseIntensity, isWeightCut)` →
  `mrvMult 1.0–1.7`. Кривые: AAS `mg`-пороги 300/700/1500/3000 → 1.15/1.30/1.50/1.70 (`:18-25`); GH до 1.10 (`:26-31`); insulin до 1.05 (`:32-36`);
  MGF/IGF ×1.03 (`:83-84`); `getAasTeq`: tren 2.5, nand/deca 1.3, bold/eq 1.1, drol/superdrol 1.2, primo/mast/winstrol/stan 1.0, anavar/oxan 0.9,
  halo 1.1 (`:38-47`); `courseIntensity`: heavy ×1.05, mild ×0.97 (`:87-88`); cap 1.70, при весогонке 1.35 (`:93-95`); если указано имя без дозы —
  подставляются 500 мг / 4 IU / 10 IU (`:69,74,79`); `applyPedDiminishing` из `../shared/ped-diminishing.engine`.
- **Куда влияет:** `weeklyBudget` (`builder:494-513,597-609`; `cycle-to-plan:200-233`); булев лимит сессии `hasPeds` (`builder:750-753`;
  `finalize:104`); недельный дрейф ПМ: `courseIntensity` heavy 0.012 / moderate 0.009 / иначе 0.007 при наличии `peds`/`pedDoses`
  (`progression.ts:65-76`); прогноз пика ТА (`ta-forecast:50-100`).
- **Чего нет:** `details` не выводится; нет ПКТ/TRT/post-cycle/HCG/антиэстрогенов/контроля анализов/побочных эффектов/предупреждений; поиск
  `PCT|ПКТ|post-cycle|TRT|ТРТ|AAS|ААС|HCG|clomid|tamoxifen` по движку (без тестов) даёт совпадения только в комментариях/`details`
  `ped-adaptation`; лаборатория — только `labMrvMultiplier` в бюджете (`builder:509`), реальные биомаркеры движок не читает, из UI множитель
  не передаётся; `enhanced` бюджет 135 без ПЭД (`builder:505`) vs прогрессия advanced (`progression:74-75`).
- **Вывод:** это область медицинских чисел. Любая кривая/коэффициент/дефолтная доза без проверяемого источника — дефект (P0-1). До
  расширения ПЭД-UI надо: убрать скрытые дефолты доз; источники или честная маркировка «эвристика приложения» у каждого коэффициента; не
  показывать дозы; связать контекст с `aas-medicine`/`PHARMA_DB` только для предупреждений/дисклеймеров/направления к врачу; прогнать
  источники через `evidence_*` (см. `TA-PLANNER-PED-LAYER-2026-12-21.md`).

## 8. Тесты и CI

- Engine: 204 файла / 55 210 строк / ~2 621 `it(`; UI: 104 файла / 35 627 строк / ~964–933 `it(`; всего зона: 308 файлов / 3792 теста
  (лог `wave22-ta-final2.log`). Крупные области покрытия: генератор/инварианты/property/matrix/e2e, циклы/сезон/год/rolling/bulgarian-gate,
  контент/методика/коррекции/глоссарии/evidence, раннер/логи/аналитика/экспорт, попытки/meet-day/скоринг.
- Слабости: 26 тест-файлов рендерят PlanView, 42 — Constructor с похожими фикстурами; волновые файлы (`ss-wave13…ss-wave21`) частично
  дублируют сценарии (move/duplicate/phaseTitle/44px); нет тестов пользовательских сценариев «выбор пути/режим/ПЭД-объяснение/читаемость
  пояснений» (их фич пока нет). Разрыв с BB-Auto: 204/104 против 340/400 (PAR-4); при этом по строкам тестов SS сопоставим.
- CI (`.github/workflows/ci.yml:24-53`): type-check + APK-маркеры, BB-регрессия, SS-регрессия — **явный список 119 файлов** (60 engine +
  59 UI), не полный `npm run test:ta`, `npm run build`, e2e (включая `E2E_USE_DIST=1 npm run e2e:ta-planner`). `test:ui` отдельно в CI не
  запускается. Новые тесты нужно добавлять в CI-список (или перевести шаг на `test:ta` по согласованию).
- Проверки: `npm run type-check` (tsc --noEmit, 4 GB heap), `npm run test:ta` (vitest, forks=1), `npm run verify:apk-design`
  (`scripts/check-apk-markers.mjs`), `node scripts/check-apk-workflow.mjs`, `node e2e/ta-planner-smoke.mjs`; Prettier; `git diff --check`.
- Предсуществующие чужие падения (не наша зона, не чинить): `bb-auto-audit-2026-10-p0.test.ts`, `bb-taper-pro3-e6/e8/e9/e12b.test.ts`
  и untracked `tsc-out.txt` в корне — на неизменённых файлах HEAD.

## 9. Техдолг и риски

- **Размер:** 183 модуля, 56 077 строк; 12 файлов ≥1000 строк: `ta-corrective.engine.ts` 2494, `sm-corrective` 1995, `builder` 1903,
  `ss-cycle-to-plan` 1595, `plan-edit` 1489, `finalize` 1489, `pool` 1301, `sm-event-playbook` 1293, `video` 1270, `session-runner` 1213,
  `season-planner` 1209, `exercise-instructions` 1150. UI: `Constructor` 7161, `PlanView` 6037, `Runner` 1895, `StrengthUI` 1746,
  `LogProgress` 1329.
- **`any`:** ~859 вхождений TS-паттернов (`: any`/`as any`/`<any>`/`any[]`) в 183 файлах; лидеры `builder` 176, `cycle-to-plan` 140,
  `finalize` 90, `plan-io` 64. **TODO/FIXME/HACK/XXX:** 0 в движке (без тестов).
- **Скрытые зависимости/DOM:** 37 файлов движка обращаются к `localStorage`/`sessionStorage`; DOM/Blob/Worker/URL — 11 файлов (`pose` инжектит
  `<script>` через `document` (`pose:102-147`), `gamx` — `document.baseURI`/fetch (`gamx:408-429`), `export` — Blob/печать (`export:576,792`),
  `build-async` — Worker (`:132-137`)). В build path — `he_hrv_log` (см. 2.2).
- **Дублирование:** builder↔cycle-to-plan (orderByMethod/VBT/бюджет/weakMult); локальные проверки `other/specialty` в `season-planner`/
  `ss-selector`/`exercise-replace`; расхождение `specialization.ts:3` (комментарий ×0.9) vs `:20` (0.92).
- **Честность/точность:** инъекции `plate_pinch`/`dead_hang` без `SS_EX_META`/`WHY`, предупреждение про `wrist_curl` (`finalize:801`),
  подпись `sandbag_carry` «Чемоданная переноска» 32 кг (`finalize:1144-1163`); `plan.validation` — снимок (нужен live-check); `faithful` —
  «частичная дословность» (делод-скейл/warmup/rest/tempo/дат-тейпер/травмы-фолбэк/UI-инъекции коррекций); `buildWarningsStale` не санитайзится
  в `migratePlan`.
- **Процесс:** крупные файлы (T-3) — отдельная рискованная волна с полным `test:ta` до/после; F-9 repeating weeks и F-15 i18n — открытые
  решения; внешние данные (E-1) — «нет данных» до источника; чужие WIP-файлы в дереве (виджеты/ручной планировщик/профиль/питание и др.) —
  не трогать.

## 10. Реестр находок (P0–P3)

Формат: ID · приоритет · факт (`file:line`) → почему важно → как проверить → куда ведёт (документ/волна).

### P0 — блокеры безопасности/честности перед расширением функциональности

- **P0-1 · PED-числа без источника и скрытые дефолты доз.** `strength-sport-ped-adaptation.ts:18-47,69,74,79,87-95` (пороги 300/700/1500/3000 мг,
  tEq 14 веществ, дефолты 500 мг/4 IU/10 IU, MRV ×1.70/1.35), `details` не выводится; UI не передаёт `pedDoses`/`courseIntensity`/`labMrvMultiplier`
  (`StrengthSportConstructor.tsx:1612-1613`); `enhanced` бюджет 135 без ПЭД (`builder:505`) vs прогрессия advanced (`progression:74-75`).
  → Медицинские числа без источника = дефект; скрытые дозы вводят пользователя в заблуждение. → Проверка: read файла + grep использований
  `adaptForPEDsSS`/`mrvMult`/`pedDoses`/`details`. → `TA-PLANNER-PED-LAYER-2026-12-21.md`, волна D (TOP-PLAN).
- **P0-2 · Путь A (готовые циклы) не применяет injury/exclusion/mobility-гейты.** `strength-sport-ss-cycle-to-plan.engine.ts`: травмы только
  ослабляют вес/повторы, не заменяют упражнение; `excludedExercises`, `favoriteExercises`, `mobilityRestrictions`, `allowExotic` не фильтруются
  (кроме `STRONG_FALLBACK` и female-коэффициентов); новичок-готовность и masters-частота — только предупреждения (`:1517-1538`); `faithful` не
  отменяет UI-инъекции коррекций (`Constructor.tsx:1816-1870`). → В каталоге готовых программ (PATH A) это прямой риск противопоказанного
  упражнения. → Проверка: grep `excludedExercises|mobilityRestrictions|injuries` в `cycle-to-plan` и `builder`; read `:758-930,1517-1538`. →
  `TA-PLANNER-TWO-PATHS-2026-12-21.md` (гейты каталога), волна A (TOP-PLAN).

### P1 — существенные пробелы продукта/честности

- **P1-1 · Инъекции финализатора: неизвестные id и неверная подпись.** `plate_pinch`/`dead_hang` (`finalize:801,855-875`) отсутствуют в
  `SS_EX_META`/`WHY` → generic-инструкция; предупреждение про `wrist_curl` (`:801`); `sandbag_carry` подписан «Чемоданная переноска» 32 кг
  (`:1144-1163`). → Проверка: grep id в `strength-sport-pool.engine.ts`/`exercise-why.ts`; read `finalize` фрагменты. → Добавить записи
  `SS_EX_META`/`WHY`/`TECHNIQUE` (или исключить инъекции) и исправить подписи; тесты полноты каталога.
- **P1-2 · Недетерминированность/скрытое хранилище в build path.** `builder:1860`/`cycle-to-plan:1339` (`Date.now()+Math.random()` для `plan.id`),
  `builder:554-569` + `recovery-budget.engine.ts:32-41` + `hrv-baseline.engine.ts:180-190` читают `localStorage['he_hrv_log']` (в worker
  подменено шимом `build-worker-handler:36-40,68-100`); 37 файлов движка трогают storage; в `specialization.ts:3` комментарий ×0.9 vs код 0.92
  (`:20`). → Проверка: grep `localStorage|Math.random|Date.now` в движке (без тестов). → Вынести HRV в явный снимок входа (как worker),
  ID — вне контента (или передаваемый seed), исправить комментарий/константу; тест «одинаковый вход → одинаковый контент плана».
- **P1-3 · Два пути не разведены в UX; «библиотека» ≠ каталог; 32 цикла спрятаны.** Вход сразу в форму (`useStrengthSportWizard.ts:123`);
  выбор цикла — селект шага 4 (`Constructor.tsx:5109-5264`), гид — шаг 6 (`:6335-6337`), `StrengthPlansLibraryCard` — шаг 7 только сохранённые
  планы (`:6345-6376`; `StrengthPlansLibraryCard.tsx:240-517`); нет PL-режима/PL-циклов; `cycle-to-plan` — частичная дословность faithful.
  → `TA-PLANNER-TWO-PATHS-2026-12-21.md`.
- **P1-4 · Пояснения неполны и спрятаны.** Нет объяснений уровня сета/веса (формула «из чего вес»), дня, «почему это упражнение в слоте/почему
  не альтернатива», нет источников на уровне назначений; `WHY`/`source` на семейство (`exercise-why:337-346`), `alternatives` по паттерну
  (`exercise-instructions:620`), generic для неизвестных id (`:779`); hint 10.5px `opacity .72` (`StrengthUI.tsx:1074-1084,1118-1122`); ключевые
  карточки свёрнуты (`PlanView:2536-2576`; `Constructor:4113,6025,6109,6326-6337`); 54 `defaultOpen={false}`. → `TA-PLANNER-MODES-EXPLANATIONS-2026-12-21.md`.
- **P1-5 · Параметры, которые не работают/не подключены.** `useContestTaper`, `bodyweightCapability` (только замены), `cardioSuggested` (только
  предупреждение), `pedDoses`/`courseIntensity`/`labMrvMultiplier` (не из UI), `checkinScore` (через UI-обход), `wlCategoryKg` (отчёты);
  `excludedExercises`/`favorites`/`mobilityRestrictions` не в cycle-to-plan; `enhanced` 135 vs advanced. → Таблица в `TA-PLANNER-TWO-PATHS-2026-12-21.md`.
- **P1-6 · Дублирование логики builder↔cycle-to-plan.** порядок методик, VBT, бюджет, `weakMultFor`, обёртки дат-тейпера (`builder:136-142,
  315-350,494-513,221-306` vs `cycle-to-plan:236-242,148-179,200-233,336-410`). → Вынести общие чистые хелперы (единый источник) с тестами
  паритета; риск дрейфа между путями A/B.
- **P1-7 · ПЭД/безопасность в UI почти отсутствуют.** `ped-honesty-note` 10px (`Constructor:6013-6017`), множитель/`details` не показываются,
  нет связи с фарма-разделом; `StrengthPainAdvisoryCard` свёрнута (`:6270-6272`), хотя блокирует повышения в плане (`PlanView:289-362`);
  женский скрининг/тазовое дно — вложенные `defaultOpen=false` (`:4446,4559`). → Визуал-док + PED-док + режимы.

### P2 — качество, техдолг, ширина

- **P2-1 · Монолитные файлы.** `StrengthSportConstructor.tsx` 7161 стр., `StrengthSportPlanView.tsx` 6037 стр.; 12 файлов движка ≥1000 строк;
  T-3 — отдельная рискованная волна с полным `test:ta` до/после. → План рефакторинга по фичам (новые экраны — новые файлы, не добавлять
  в монолит; выносить шаги/секции постепенно).
- **P2-2 · Визуальная несистемность и APK-покрытие.** Гибрид `#0ea5e9` (`Constructor:3379,3668`) vs `#3b82f6` (`StrengthUI:20,197`); захардкоженные
  статус-цвета; `TEXT_2/3=#FFFFFF` и 10.5px; эмодзи-заголовки; APK-CSS 58/528 хуков; `check-apk-markers` не проверяет 44px/визуал SS (только
  hostile + required APK calls, `:1500-1571`); нет HeroImg; нет h1/h2/live у части баннеров. → `TA-PLANNER-VISUAL-DESIGN-2026-12-21.md`.
- **P2-3 · Качество происхождения циклов.** 6/32 `not_stated`, 26 explicit — обезличенные («открытый интернет-цикл»), без URL/PMID; 13/32
  `sourcePhaseSource: inferred`; для каталога «проверенных программ» это надо показывать честно и закрывать источником/пометкой. → PATH A.
- **P2-4 · Ширина библиотек.** 32 цикла (14/14/4) vs 56 BB-циклов направления bodybuilding в `LMS_CYCLES` (52 по префиксу файлов `cycle-bb*`; всего 141 запись: bodybuilding 56, powerlifting 59, bench 20, deadlift_bench 5, armwrestling 1); 17 сплитов vs 31; нет PL/BB-готовых в SS. → PAR-1, `TWO-PATHS`.
- **P2-5 · Глубина Exercise Lab.** `biomech` 31/99, `targetMuscle` 22/99 (PAR-2) — маппинг через существующие БД, без выдумывания.
- **P2-6 · Типизация/поддерживаемость.** ~859 `any` (builder 176, cycle-to-plan 140, finalize 90, plan-io 64). → Постепенное сужение типов
  на границах новых модулей; не смешивать с функциональными волнами.
- **P2-7 · Тесты/CI.** 204/104 vs 340/400; дублирование волновых сценариев; CI-шаг SS = 119 файлов (список), не `test:ta`; `test:ui` в CI не
  запускается. → Критерий покрытия новых фич + обновление CI-списка; PAR-4.
- **P2-8 · Снимок vs live.** `plan.validation` — снимок; `refreshStrengthSportDerived` мутирует `plan`; `migratePlan` не санитайзит
  `buildWarningsStale`; внешние потребители могут читать устаревший `validation`. → Использовать `checkStrengthSportPlanLive` в новых
  потребителях; санитайз в `storage.migratePlan`; тест на immutability/derived.
- **P2-9 · `faithful` — «частичная дословность».** Делод-скейл distance×0.5/reps×0.7, warmup/rest/tempo движком, дат-тейпер/внешний
  тейпер/делод, травмы-фолбэк/женские коэффициенты, UI-инъекции коррекций. → Явно показать в UI и доке «что адаптировано» (Path A).
- **P2-10 · Крайние случаи пула/оборудования.** `filterPool` при пустом результате — fallback без equipment; «сессия без упражнений» при
  safety/excluded не покрыта; в weightlifting/hybrid с `['dumbbell']` P1-фолбэк возвращает штанговые олимпийские движения; пакетные
  правки копируют deload/taper-недели. → Покрыть тестами и явным поведением (пустая сессия безопасна; alternative-подсказки).

### P3 — полировка/доки

- **P3-1 · Устаревшие числа в доках** (`TA-PLANNER-BB-AUTO-PARITY-2026-12.md`: BB UI-тесты 311→400/55, каталог 661/576→593/675, доки 33+6;
  `TA-PLANNER-BACKLOG-2026-12.md`: B-27/58 маркеров; `TOP-GAP`: исторические числа) — синхронизировать (PAR-8).
- **P3-2 · Мелкие несоответствия:** `useContestTaper` не реализован — удалить/реализовать; `specialization.ts:3` комментарий; `finalize:801`
  текст предупреждения; `season-planner` ICS-штамп `new Date()` (`:18,1121`) — только штамп, но зафиксировать; `user-program` meta
  `new Date().toISOString()` (`:185`).
- **P3-3 · Визуальные скриншоты/прототипы** — только в `%TEMP%`, в репозитории не хранить (в репозитории — HTML-прототип-макет
  `docs/prototypes/ta-strong-planner-2026-12-21.html`, помечен как макет).

## 11. Выводы для целевой архитектуры (куда двигаться)

1. **Продуктовый вход:** «Что делаем?» → путь A «Готовая программа» (каталог с фильтрами/превью/сравнением/происхождением и
   injury/equipment-гейтами) или путь B «Собрать по данным» (мастер с полной схемой параметров), плюс «Мои планы» отдельно; режим
   «Быстрый/Обычный/Про» — ось глубины поверх `level`/`mode`. Дизайн — `TA-PLANNER-TWO-PATHS-2026-12-21.md`, `TA-PLANNER-MODES-EXPLANATIONS-2026-12-21.md`.
2. **Общий контракт плана:** `plan.source` (programId/version/режим/происхождение) + `inputSnapshot` (+ `workMode`), additive и
   обратно-совместимо; одинаковый вход → одинаковый контент; `finalize` един; safety-гейты едины для A/B и faithful/adapt.
3. **Пояснения как трассируемая система:** `build…Explanations` над существующими движками + optional `decisionTrace`; 5 уровней,
   источники/`EvidenceTag`, «как посчитано», «что изменить», «нет данных» честно; UI/APK/печать/XLSX.
4. **ПЭД-слой:** сначала P0-1 (убрать скрытые дозы/непроверенные числа, маркировать эвристику, подключить контекст профиля без доз,
   предупреждения/красные флаги/дисклеймеры/`aas-medicine`), затем расширение по `TA-PLANNER-PED-LAYER-2026-12-21.md`.
5. **Наполнение «не хуже BB-Auto»:** закрыть PAR-1/PAR-2/PAR-3/PAR-4…PAR-8 (см. `TA-PLANNER-BB-AUTO-PARITY-AUDIT-2026-12-21.md`), не
   выдумывая авторов/PMID/числа; not_stated/эвристика — честно.
6. **Визуал:** тёмная профессиональная система «соревновательный протокол/тренерская доска», единые токены (включая APK), читаемые
   пояснения (≥12–13px, не opacity <0.8 для ключевого), семантические заголовки, kit-контролы/44px/lazyBody/focus-trap; APK-CSS и
   guard-матрица расширяются вместе с новыми контролами (`TA-PLANNER-VISUAL-DESIGN-2026-12-21.md`).
7. **Порядок волн, файлы, acceptance, проверки, риски** — `TA-PLANNER-TOP-PLAN-2026-12-21.md`; сводный индекс — `TA-PLANNER-INDEX-2026-12-21.md`.

## 12. Метод, ограничения и что осознанно не трогаем

- Замеры и цитаты кода — read-only разведка 2026-12-21 по рабочему дереву; соглашение подсчёта строк различается: агрегаты движка/UI —
  split-подсчёт (по `\n`; для 34 UI-файлов 28 622 против 28 588 по `\n`), отдельные файлы `plan-library` (350) и `StrengthPlansLibraryCard`
  (505) — непустые строки (по `\n` — 378 и 521), `ped-adaptation` — 89/98 (непустые/полные; по `\n` — 97); возможна погрешность
  ±1–2 строки из-за завершающего перевода строки; при расхождении верить повторному замеру в коде.
- Внешние медицинские факты в этом документе не добавлялись; исследовательский синтез и ссылки — `TA-PLANNER-RESEARCH-2026-12-21.md`,
  ПЭД — `TA-PLANNER-PED-LAYER-2026-12-21.md` (все PMID/DOI/URL — только проверенные инструментами).
- Чужие WIP-файлы других сессий (виджеты, ручной планировщик, профиль, питание, `package.json` и др.) не читались как объект изменений
  и не трогались; существующий код приложения в этом цикле анализа не изменялся — только новые документы `docs/TA-PLANNER-*-2026-12-21.md`
  (+ HTML-прототип-макет в `docs/prototypes/`).
- Осознанно вне: F-9 repeating weeks, F-15 i18n, E-1 внешние рекорды, E-2 CV/облако/LLM, E-3 wearable, E-4 подписки/«AI», E-5 симулятор;
  переоткрытие закрытых волн 13–22 не требуется.
