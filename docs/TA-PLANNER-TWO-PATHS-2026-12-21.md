# Планировщик ТА/стронга — два равноправных пути: «Готовые программы» и «Генерация по данным» (2026-12-21)

> Дизайн-документ продукта и движка для силового планировщика (`src/engines/strength-sport/`, `src/ui/screens/strength-sport/`).
> Цель: развести в UX два уже существующих в движке пути — каталог готовых программ (путь A) и параметрическую генерацию
> (путь B) — на общем входе, общем «движке фактов» и общем выходе `StrengthSportPlan`, не ломая существующие контракты.
> Факты и числа зоны — по рабочему дереву и `docs/TA-PLANNER-WAVE22-2026-12.md` (2026-12-20): движок 183 модуля / 56 077 строк,
> UI 34 файла / 28 622 строки, тесты 204 engine + 104 UI, `npm run test:ta` — 308 файлов / 3792 теста, CI-шаг — 119 файлов.
> Внешние медицинские числа, PMID и URL в документ не добавлялись: только существующие источники репозитория, «эвристика приложения»
> или «нет данных». Смежные документы цикла: `docs/TA-PLANNER-DEEP-ANALYSIS-2026-12-21.md` (пишется параллельно),
> `docs/TA-PLANNER-BB-AUTO-PARITY-AUDIT-2026-12-21.md` (PAR-1…PAR-8), `docs/TA-PLANNER-PED-LAYER-2026-12-21.md`,
> `docs/TA-PLANNER-MODES-EXPLANATIONS-2026-12-21.md`, `docs/TA-PLANNER-TOP-PLAN-2026-12-21.md` (ведутся лидом/параллельно),
> `docs/TA-PLANNER-BACKLOG-2026-12.md` §6, `docs/TA-PLANNER-WAVE22-2026-12.md`.

**Сокращения ссылок.** Полные пути: движок — `src/engines/strength-sport/` (файлы `strength-sport-*.ts`), UI —
`src/ui/screens/strength-sport/` (`*.tsx`/`*.ts`), данные — `src/data/ss-cycles/`. Далее кратко: `strength-sport.types.ts` = types;
`strength-sport-builder.engine.ts` = builder; `strength-sport-ss-cycle-to-plan.engine.ts` = cycle-to-plan;
`strength-sport-ss-selector.engine.ts` = selector; `strength-sport-pool.engine.ts` = pool;
`strength-sport-finalize.engine.ts` = finalize; `strength-sport-exercise-replace.engine.ts` = replace;
`strength-sport-cycles-guide.engine.ts` = cycles-guide; `strength-sport-progression.ts` = progression;
`strength-sport-taper.engine.ts` = taper; `strength-sport-season-planner.engine.ts` = season-planner;
`strength-sport-ss-annual.engine.ts` = ss-annual; `strength-sport-plan-io.engine.ts` = plan-io;
`strength-sport-planner-pro.engine.ts` = planner-pro; `strength-sport-ta-female.engine.ts` = ta-female;
`strength-sport-export.ts` = export; `strength-sport-storage.ts` = storage;
`StrengthSportConstructor.tsx` = Constructor; `useStrengthSportWizard.ts` = useWizard; `strength-sport-wizard-nav.ts` = wizard-nav.
Новые файлы, помеченные в §7 как «новый», на дату документа не существуют.

## 1. Резюме, цели и принципы

### 1.1. Резюме

В движке `src/engines/strength-sport/` уже есть **два** полноценных пути сборки плана, но в UI они не разведены:

- **Путь A — «Готовые программы»**: выбор шаблона из `SS_CYCLES` (32 цикла) через скоринг `rankSSCycle` →
  `buildSSCyclePlan` (режимы `faithful` — дефолт, «дословно», и `adapt` — с гардами билдера) → `finalizeStrengthSportPlan`.
- **Путь B — «Генерация по данным»**: `buildStrengthPlan` / `buildStrengthPlanAsync` по `StrengthSportInput`
  (82 top-level поля) → `finalizeStrengthSportPlan`.

Сейчас оба пути живут в одном 7-шаговом мастере `StrengthSportConstructor.tsx`: цикл спрятан в селект «Интернет-цикл» на шаге 4
«Сплит», гид по 32 циклам — в свёрнутой карточке на шаге «Качество», сохранённые планы — на шаге «Экспорт». Каталога готовых
программ с фильтрами, гейтами и происхождением нет. Путь A не учитывает исключения/подвижность/травмы как замену упражнений,
в SS-каталоге нет пауэрлифтинга и бодибилдинга; путь B не использует часть объявленных полей, не персонализирует выбор упражнений
по истории и получает `checkinScore` только через UI-обход.

Документ предлагает: единый вход с двумя равноправными путями; модель каталога `StrengthSportProgramCatalogItem` и каталог-движок
поверх существующих `SS_CYCLES`/`CYCLES_GUIDE` без дублирования данных; обязательные гейты безопасности/оборудования/исключений
для пути A (включая `faithful`) с fail-closed и заменой по существующим движкам; полную схему всех 82 параметров пути B с честным
статусом «влияет / не передаётся / пробел»; общую модель происхождения `plan.source` + `inputSnapshotHash`; дорожную карту
`TP-A-*` / `TP-B-*` / `TP-C-*` и измеримые проверки.

### 1.2. Цели и принципы

1. **Два равноправных пути на одном входе.** На старте силового планировщика пользователь выбирает «Готовые программы» или
   «Сгенерировать по данным» (один и тот же профиль, ПМ, даты, оборудование, травмы, готовность — `StrengthSportInput`). Оба пути
   используют общий чек-лист «Готовность к сборке» (`strength-sport-wizard-nav.ts:368-515`), общий `finalizeStrengthSportPlan`
   и общий выход `StrengthSportPlan` (`strength-sport.types.ts:400-475`).
2. **Общий «движок фактов».** ПМ и их происхождение, демо-сиды, ACWR/дневник, травмы/подвижность, оборудование, чек-ины,
   ограничения трактуются один раз. Путь A и путь B не расходятся в трактовке травмы, болгарского гейта, placeholder-ПМ,
   возрастных/женских/весовых гейтов.
3. **Происхождение у каждой программы и каждого плана.** У записи каталога — `provenance` (строка источника из шапки файла,
   статус `explicit|not_stated`, вид, ссылка если есть); у собранного плана — `plan.source` (`programId`, версия, режим, `origin`,
   применённые гарды/замены, `inputSnapshotHash`). Поле опционально: старые планы без него читаются как «происхождение не записано».
4. **Честность источников.** `explicit` означает «в шапке файла цикла есть строка „Источник:“», а не «проверенная ссылка/PMID»:
   у 26 таких циклов источник обезличен («открытый интернет-цикл/методика», без URL/PMID). Для 6 `not_stated` — честная пометка
   `CYCLES_GUIDE_NOT_STATED_SOURCE` (`strength-sport-cycles-guide.engine.ts:84-85`). Никаких выдуманных авторов, URL, PMID, доз
   и медицинских чисел; в сомнении — «нет данных» или «эвристика приложения».
5. **Детерминизм.** В build path нет `Math.random()`/`Date.now()` для контента; ID плана не считается контентом, но переводится
   на детерминированный контракт (TP-C-01). Даты — локальный ISO-канон (`src/core/local-date`, `mondayOfIso`). Одинаковый вход и
   одинаковый снимок storage (`SS_WORKER_STORAGE_KEYS = ['he_hrv_log']`, `strength-sport-build-worker-handler.ts:36-40`) дают
   байт-в-байт одинаковый план в worker и sync-fallback (`strength-sport-build-async.ts:10-23`).
6. **Безопасность важнее «простоты» и дословности.** `faithful` не отменяет травмы, жёсткие противопоказания и fail-closed гейты
   (болгарский уже fail-closed в `strength-sport-ss-cycle-to-plan.engine.ts:538-559`). Противопоказанное упражнение нельзя молча
   оставить в плане: только замена с записью в происхождение или блок с причиной. Делод/травма/тейпер не клонируются как обычная неделя.
7. **Наполнение не хуже BB-Auto.** Цели PAR-1…PAR-8 (`docs/TA-PLANNER-BB-AUTO-PARITY-AUDIT-2026-12-21.md`): ширина библиотеки и
   Exercise Lab закрываются честно (существующие шаблоны с происхождением или «нет данных до авторских шаблонов с источником»),
   без фиктивных программ и раздувания каталога; 99 SS-id — ядро, расширение только с полным контентом.
8. **Обратная совместимость и UI-инварианты.** Новые поля опциональны; существующие `SS_CYCLES`, `CYCLES_GUIDE`, `rankSSCycle`,
   контракты `StrengthSportConstructor` и тесты не ломаются. UI — kit-контролы (`StrengthPopupSelect`, `ChipToggle`, `SectionCard`),
   `type="button"`, тапы ≥44px, `role=status`/`aria-live`, `lazyBody`, без hostile-API, 390×844 / 1440×900.

## 2. Текущее состояние

### 2.1. Факты зоны (2026-12-21)

- Движок: `src/engines/strength-sport/` — **183** модуля, **56 077** строк; UI: `src/ui/screens/strength-sport/` — **34** файла,
  **28 622** строки; тесты зоны: **204** engine + **104** UI файла; полный `npm run test:ta` — **308** файлов / **3792** теста;
  CI-шаг «Run TA/Strong planner regression tests» — **119** файлов (`.github/workflows/ci.yml:37-38`); волна 22 закоммичена
  2026-12-20 (`173ecff29`).
- Команды: `type-check` (`package.json:20`), `test:ui` (`:26`), `test:ta` (`:28`), `verify:apk-design` (`:33`),
  `e2e:ta-planner` (`:37`).
- Вход пути B: `StrengthSportInput` — **82** top-level поля (`src/engines/strength-sport/strength-sport.types.ts:152-283`).
  Выход обоих путей: `StrengthSportPlan` (`strength-sport.types.ts:400-475`).

### 2.2. Путь A — что уже есть

- **Каталог циклов**: `SS_CYCLES` — **32** шаблона (`src/data/ss-cycles/ss-cycle-index.ts:42-78`): ТА 14, стронг 14, гибрид 4;
  недели 2–12 (среднее 7.8), дни 3–6; уровни beginner 14 / intermediate 29 / advanced 28 / enhanced 11; периоды base 11 / build 5 /
  peak 8 / mixed 8; `needsSpecialty` 14, `bulgarian` 1, `tmFactor` 1 (`ss-sm-531-4` = 0.9); deloadWeeks 20, taperWeeks 10,
  mockWeeks 7; оборудование: barbell 32, stone 8, log 8, farmers 7, yoke 6, dumbbell 3, keg/sandbag/tire по 1;
  `sourcePhaseSource`: original 19 / inferred 13. Шаблон — `SSCycleMeta` + явная раскладка всех недель (`src/data/ss-cycles/ss-types.ts:60-95`).
- **Скоринг**: `rankSSCycle` (`src/engines/strength-sport/strength-sport-ss-selector.engine.ts:52-211`): база 100; fit `exact` ≥120 /
  `close` ≥85 / `stretch` (`:206`); гейт болгарского `bulgarianGate` (`:42-50`: только advanced/enhanced, возраст <50, явное
  согласие, ACWR не caution/dangerous); гейт уровня для новичка без `beginner` (`:70-79`); штрафы/бонусы за уровень/дни/недели/
  снаряды/masters 40+ (6д/нед −15, `:104-108`)/пик (`:137-139`)/weakPoints (`:141-164`)/contestEvents (`:166-179`)/цель (`:180-205`);
  `getSSCyclesByMode` отдаёт только циклы своего режима (`ss-cycle-index.ts:84-88`).
- **Сборка**: `buildSSCyclePlan` (`strength-sport-ss-cycle-to-plan.engine.ts:478-485`), режимы `faithful` (дефолт) и `adapt`
  (`:92-98`, `:485`). `faithful`: веса = ПМ × % (× `tmFactor`, `:748-757`), без дрейфа `pmForWeek` и авто-срезок ACWR/outside/VBT/
  бюджета. `adapt`: гарды билдера (`:931-999`), `pmForWeek` (`:750-756`), frequencyPenalty/conditioning (`:1096-1137`),
  бюджет (`:1193-1213`), DUP/интенсив-техника (`:1355-1407`), волна объёма (`:1217-1261`). Оба режима: fallback спецснарядов
  (`STRONG_FALLBACK_COEFF`, `:759-763`), female-коэффициенты (`:764-770`), травмы `gentleFactor` (вес ×0.6–0.7, RIR+1,
  `:725,772,801-802`), deload-скейл переносок ×0.5 / камней ×0.7 (`:849-868`), дата-тейпер и внешний тейпер (`:880-929`),
  mock-недели (`:1070-1094`). Болгарский — fail-closed (`:538-559`).
- **Гид**: `CYCLES_GUIDE` — 32 записи (`src/engines/strength-sport/strength-sport-cycles-guide.engine.ts:287`); карта происхождения
  `CYCLES_GUIDE_SOURCE_MAP` — 26 `explicit` / 6 `not_stated` (`:102-234`); `not_stated`: `ss-ta-peak-4`, `ss-ta-base-6`,
  `ss-sm-press-6`, `ss-sm-peak-4`, `ss-hb-mix-8`, `ss-hb-transit-2`; фильтр `filterCyclesGuide` (`:314-376`), сравнение 2 циклов
  `compareCyclesGuide` (`:403-446`), сводка (`:455-463`), дисклеймер и честные константы (`:84-88`); UI-карточка
  `StrengthCyclesGuideCard.tsx`.
- **Сезон/год из циклов**: 6 пресетов сезона (`src/engines/strength-sport/strength-sport-season-planner.engine.ts:68-150`),
  `rankCyclesForSeasonPhase` / `recommendSeasonPlan` (`:264,488`); год из циклов `buildAnnualFromSSCycles`
  (`strength-sport-ss-annual.engine.ts:42-108`), `AnnualSS` (`strength-sport-annual.ts:1-28`), `validateSSAnnual` (`:183-190`).
- **Пробелы пути A (факты)**: `buildSSCyclePlan` не читает `excludedExercises`, `favoriteExercises`, `mobilityRestrictions`,
  `allowExotic` (0 упоминаний в файле); травмы — только `gentleFactor`, замены упражнения нет (кроме стронг-фолбэка
  `STRONG_FALLBACK`, `src/engines/strength-sport/strength-sport-pool.engine.ts:243`, 32 записи). `faithful` не режет ACWR/outside/
  VBT/бюджет, но делод-скейл, warmup/rest/tempo (`:835-843,1035-1043`), дата-/внешний тейпер и делод работают; UI-коррекции
  `weakPoints` (`StrengthSportConstructor.tsx:1816-1870`) и `diagnosticLevel === 'critical'` (`:1871-1887`) инжектируются и после
  faithful-сборки. `finalize` для faithful отключает капы/MRV/инъекции (`src/engines/strength-sport/strength-sport-finalize.engine.ts:99-104`
  и ветки `!faithfulCycle`: `:130,157,189,217,256,455,628,794,881,1011,1095,1180,1352-1359`). `useContestTaper` не читается нигде
  (0 вхождений); `pedDoses`/`courseIntensity`/`labMrvMultiplier` движок читает (`cycle-to-plan:206,210`), но UI не передаёт;
  `medleyPreview` UI намеренно не передаёт (`Constructor:1727`); `velocityLossPct`/`velocityHistory` убраны из UI 2026-09-27
  (`:1701-1703`).

### 2.3. Путь B — что уже есть

- **Билдер**: `buildStrengthSportPlan` (`src/engines/strength-sport/strength-sport-builder.engine.ts:517`), async worker
  `buildStrengthPlanAsync` (`strength-sport-build-async.ts:183`) с обязательным sync-fallback и снимком storage (`:1-23`);
  `handleStrengthSportWorkerRequest` и шим localStorage (`strength-sport-build-worker-handler.ts:36-40,68-100,107-118`).
- **Сплиты/фазы/делоды/бюджет**: 17 сплит-паттернов (`strength-sport-split-patterns.ts:26-339`; `recommendStrengthSportPattern`
  `:359`, `validateStrengthSportPatterns` `:394`); фазы `buildPhaseDistribution` (`strength-sport-progression.ts:159-235`);
  авто-делод `[4,7,11]` (`strength-sport-taper.engine.ts:129-133`; `strength-sport-planner-pro.engine.ts:183-187`); бюджет
  `computeBudget` (`builder:494-513,597-609`): beginner 60 / intermediate 85 / advanced 110 / enhanced 135 × PED `mrvMult` ×
  `labMrvMultiplier` × питание × восстановление; кросс-мезо прогрессия `applyMesocycleProgression` (`strength-sport-mesocycle.ts:33-76`,
  гейт `:43-59`); сезон/год (`strength-sport-season-planner.engine.ts:68-150,488`; `strength-sport-annual.ts`).
- **Выбор упражнений**: детерминированный пул по тегу дня `POOL_BY_TAG` → `filterPool` (`strength-sport-pool.engine.ts:315-370`) →
  `selectDiverse(pool, tag, total, favSet)` (`builder:802-819`); 4–5 упражнений/день (`primaryCount` 2 / 3 для event/technique,
  `accessoryCount` 2 / 1, `:809-811`), без истории упражнений и без персонализации по прошлым результатам.
- **Пробелы пути B**: `acwr`/`outside`/VBT режут per-exercise объём/RIR в builder (`builder:307-370`), но `checkinScore` в build path
  напрямую не участвует — только UI-обход: `checkinDeload = !autoDeload && sc.suggestDeload` → `autoDeload`
  (`StrengthSportConstructor.tsx:1635-1650,1717`), плюс режим `symptoms` женского модуля (`strength-sport-ta-female.engine.ts:111-128`);
  дневная боль/readiness в генерацию не входят (safety — в plan-view гейтах: `scaleUpGateSS`
  `strength-sport-safety-advisory.engine.ts:368`, `buildClosedLoopAdvice` `strength-sport-closed-loop.engine.ts:92`, `canScaleUp` `:175`);
  `builder` читает `he_hrv_log` из localStorage (`builder:554-569`), worker подменяет шимом; `plan.id` — `Date.now()+Math.random`
  (`builder:1860`, `cycle-to-plan:1339`). Часть объявленных полей не передаётся UI или не читается (полная таблица — §4.1).
- **Готовые программы PL/BB**: в SS нет. Общий реестр `LMS_CYCLES` — **141** шаблон
  (`src/data/lms-cycles/lms-cycle-index.ts:161-308`): файлов `cycle-bb*.ts` 52, `cycle-pl*.ts` 1; по `meta.direction` —
  bodybuilding 56, powerlifting 59, bench 20, deadlift_bench 5, armwrestling 1 (замер 2026-12-21; «52 BB-цикла» в PAR-1 — счёт по
  префиксу файлов). Шаблоны живут в BB/LMS-пайплайне и не собираются `buildSSCyclePlan` без конвертера; новые PL/BB-программы
  не выдумываются.

### 2.4. Где пути перепутаны/спрятаны

- 7 шагов одного мастера: `params → athlete → outside → split → plan → quality → export` (`strength-sport-wizard-nav.ts:13-16`);
  draft `he_ss_wizard_draft_v1` (`:11`), state `he_ss_wizard_state_v1` (`useStrengthSportWizard.ts:49`); выбор цикла/режима/согласия
  персистится (`he_ss_cycle_v1`, `he_ss_cycle_mode_v1`, `he_ss_cycle_consent_v1`, `useStrengthSportWizard.ts:195-217`).
- Выбор цикла — селект «Интернет-цикл» на шаге 4 «Сплит» (`StrengthSportConstructor.tsx:5109-5264`) с подписью «перекрывает сплит
  ниже»; выбор `faithful/adapt` — там же (`:5157-5192`); гид по 32 циклам — свёрнутая карточка на шаге «Качество»
  (`:6335-6337`); сохранённые планы — на шаге «Экспорт» (`:6345-6376`).
- 2 quick-start пресета `base`/`pro` (`wizard-nav.ts:551-595`); в 34 UI-файлах 54 вхождения `defaultOpen={false}` — форма
  перегружена, а выбор программы спрятан.
- Пайплайн сборки UI: `cycleId` (и совпадение режима) → `buildSSCyclePlan`, иначе `buildStrengthPlanAsync`; затем
  `finalizeStrengthSportPlan`; затем инъекции `weakPoints` (`StrengthSportConstructor.tsx:1791-1870`), `diagnosticLevel==='critical'`
  (`:1871-1887`), кросс-мезо прогрессия по хэшу (`:1732-1790`).
- «Готовность к сборке»: `buildSSReadinessChecks` (`wizard-nav.ts:368-515`), autofix `applySSReadinessFix`
  (`clear_cycle`/`clear_competition_date`, `:179-193`), демо-ПМ `SS_DEMO_WORKMAX_SEEDS` (`:220-229`) и `userWorkMaxKeys` (`:248-332`).
- `StrengthPlansLibraryCard.tsx` — менеджер сохранённых планов (до 20, `strength-sport-storage.ts:136,213`; переименование/удаление/
  сравнение `compareSSPlans`, `strength-sport-plan-library.engine.ts:96,137,186,363`), а не каталог шаблонов.

### 2.5. Таблица «Есть / Чего нет / Где»

| Область | Есть | Чего нет | Где (file:line) |
|---|---|---|---|
| Два пути в движке | `rankSSCycle` + `buildSSCyclePlan`; `buildStrengthPlan`/async | Не разведены в UX; нет единого входа «Готовые программы / Генерация» | `strength-sport-ss-selector.engine.ts:52-211`; `strength-sport-ss-cycle-to-plan.engine.ts:478-485`; `strength-sport-builder.engine.ts:517`; `StrengthSportConstructor.tsx:1791-1812` |
| Каталог готовых программ | 32 `SS_CYCLES`, гид, фильтр, сравнение 2 | Нет единой модели `StrengthSportProgramCatalogItem`, фильтров по травмам/возрасту/диапазону недель/fit-секциям, provenance-полей, превью | `ss-cycle-index.ts:42-78`; `strength-sport-cycles-guide.engine.ts:102-234,287,314-446` |
| PL/BB программы | `LMS_CYCLES` 141 (BB/PL и др.) | В SS-каталоге нет; запуск SS-движком невозможен без конвертера; политика не зафиксирована | `lms-cycle-index.ts:161-308` |
| Происхождение плана | `inputSnapshot`, `rationale`, `usedPlaceholderWorkMax`, `buildWarnings` | Нет `plan.source` (`programId`/версия/режим/`origin`/гарды), `inputSnapshotHash`; не выводится в JSON/CSV/печать/XLSX/ICS/сравнение | `strength-sport.types.ts:400-475`; `strength-sport-plan-io.engine.ts:284,558,619,729`; `strength-sport-plan-library.engine.ts:363` |
| Injury/exclusion в пути A | `gentleFactor` (вес/RIR), `STRONG_FALLBACK`, female-коэффициенты | `excludedExercises`/`favoriteExercises`/`mobilityRestrictions`/`allowExotic` не читаются; замены упражнений нет; hard injury не блокирует упражнение; у faithful нет preflight | `strength-sport-ss-cycle-to-plan.engine.ts:725,772,801-802`; `strength-sport-pool.engine.ts:243,315-370,436` |
| Замена упражнений | Движок замены/альтернатив, `STRONG_FALLBACK`, `SS_REPLACE_EQUIPMENT_HINT` | Не подключена как авто-замена в каталоге/цикле; нет выбора «заменить или блок» | `strength-sport-exercise-replace.engine.ts:78-113,211-213,220+` |
| Гейт болгарского | `bulgarianGate` + fail-closed в сборке + согласие | В каталоге нет явной карточки-гейта (только селект и баннер `rankedCycles.some(blocked)`) | `strength-sport-ss-selector.engine.ts:42-50`; `strength-sport-ss-cycle-to-plan.engine.ts:538-559`; `StrengthSportConstructor.tsx:5249-5263` |
| Параметры пути B | 82 поля; UI передаёт большинство | 12+ полей не передаются/не читаются: `useContestTaper` (0 вхождений), `pedDoses`, `courseIntensity`, `labMrvMultiplier`, `favoriteExercises`, `excludedExercises`, `allowExotic`, `avoidAxialLoad`, `bodyweightCapability`, `tireFixedMass`, `cardioSuggested`; `wlCategoryKg` — только снимок | `strength-sport.types.ts:152-283`; `StrengthSportConstructor.tsx:1658-1731` |
| Готовность/чек-ин в генерации | UI-обход `checkinDeload`; `femalePhasePlan` symptoms; `scaleUpGateSS`/closed-loop в PlanView | `checkinScore`/дневная боль не входят в build path как safety-гейт/автоделод; боль — только plan-view | `StrengthSportConstructor.tsx:1635-1650,1717`; `strength-sport-ta-female.engine.ts:111-128`; `strength-sport-closed-loop.engine.ts:92,175`; `strength-sport-safety-advisory.engine.ts:368` |
| Персонализация упражнений B | Пул по тегу, `selectDiverse`, `favoriteExercises` | Нет истории упражнений/e1RM/инвентаря по упражнению; выбор 4–5 упражнений фиксирован; нет `decisionTrace` | `strength-sport-builder.engine.ts:802-819`; `strength-sport-pool.engine.ts:315-370` |
| Восстановление/питание/ПЭД | Множители recovery/nutrition в бюджете; `he_hrv_log` в builder | `labMrvMultiplier` не подключён из UI; дозы ПЭД не вводятся (осознанно); `he_hrv_log` читается в build path (worker shim) | `strength-sport-builder.engine.ts:494-609`; `strength-sport-build-worker-handler.ts:36-40` |
| Детерминизм ID | Контент детерминирован (тесты) | `plan.id` = `Date.now()+Math.random` в обоих билдерах | `strength-sport-builder.engine.ts:1860`; `strength-sport-ss-cycle-to-plan.engine.ts:1339` |
| Финал/коррекции | `finalizeStrengthSportPlan`, faithful-ветки, инъекции | У `plate_pinch`/`dead_hang` нет записей в `SS_EX_META`/`WHY` (generic-инструкция), `sandbag_carry` — подпись «Чемоданная переноска» 32 кг; faithful обходит cap, но UI-коррекции инжектируются | `strength-sport-finalize.engine.ts:99-104,801,855-875,1144-1163`; `StrengthSportConstructor.tsx:1816-1887` |
| Библиотека/сравнение | «Мои планы» до 20, `compareSSPlans`, сравнение циклов 2 | Нет сравнения планов из разных путей с происхождением; библиотека не отдельная вкладка | `strength-sport-plan-library.engine.ts:96,137,186,363`; `strength-sport-storage.ts:136,213`; `StrengthPlansLibraryCard.tsx:179` |
| Экспорт | HTML-печать, XLSX, CSV plan-vs-fact, JSON/CSV журнала, ICS, дайджест (`StrengthExportActions.tsx:12-20`) | Происхождение программы/режима не выводится; `plan.source` не сохраняется/не мигрируется | `strength-sport-plan-io.engine.ts:284,558,619,729`; `strength-sport-export.ts`; `StrengthExportActions.tsx:12-20` |

## 3. Путь A — «Готовые программы» (каталог)

### 3.1. Единая модель каталога `StrengthSportProgramCatalogItem`

Новый чистый движок `src/engines/strength-sport/strength-sport-program-catalog.engine.ts` (без DOM/storage/RNG, не мутирует
`SS_CYCLES`/`CYCLES_GUIDE`). Запись каталога — производная от существующего шаблона, данные не дублируются: `sourceId` + `runner`.

| Поле | Тип / смысл | Источник для SS-циклов (маппинг) |
|---|---|---|
| `id` | строковый id каталога | `ss:<meta.id>`; для внешних шаблонов `lms:<meta.id>` |
| `sourceId` | исходный id шаблона | `meta.id` (`SSCycleTemplate.meta.id`) |
| `runner` | `'ss-cycle' \| 'external-lms'` | `'ss-cycle'` для 32 SS; `'external-lms'` — только если включена витрина LMS (см. ниже) |
| `title` | название | `meta.title` |
| `sport` / `mode` | `ta \| pl \| strongman \| bb \| hybrid` | `weightlifting→ta`, `strongman→strongman`, `hybrid→hybrid`; для `external-lms`: `direction` → `bb`/`pl` (bench/deadlift_bench → pl), `armwrestling` — вне SS-каталога |
| `goal` / `subtype` | цель/подтип (подсказка) | для SS — из `tags`/`period` как `derived`-подсказка (не источник); `period` — канонический фильтр |
| `levels[]` | уровни | `meta.level` |
| `weeks` | длительность | `meta.weeks` |
| `sessionsPerWeek` / `sessionsPerWeekMax` | частота/вилка | `meta.sessionsPerWeek`, `meta.sessionsPerWeekMax` |
| `period` | `base \| build \| peak \| mixed` | `meta.period` |
| `phases[]` | `{weekStart, weekEnd, phase, title?}` | `meta.phases`; пусто → `[]` (не выдумывать) |
| `phasesSource` | `'original' \| 'inferred' \| 'none'` | `meta.sourcePhaseSource` (`ss-types.ts:87`); `none` если фаз нет |
| `deloadWeeks` / `taperWeeks` / `mockWeeks` | номера недель | `meta.deloadWeeks` / `meta.taperWeeks` / `meta.mockWeeks` |
| `equipment[]` | требуемое оборудование | `meta.equipment` |
| `needsSpecialty` | нужны спец-снаряды | `meta.needsSpecialty === true` |
| `bulgarian` | daily-max протокол | `meta.bulgarian === true` |
| `tmFactor` | доля training max | `meta.tmFactor` |
| `ageGates` | факты гейтов, без новых порогов | `bulgarian`: minLevel `advanced` (из `bulgarianGate`), `ageMaxExclusive: 50` (`selector:42-50`); `masters40SixDayPenalty: true` (`:104-108`); возрастные категории 13–17 — движок/финал (`finalize:80-85`) |
| `contraFlags[]` | предупреждающие флаги противопоказаний | вычисляются существующими правилами (`gentleFactor`, `isHardInjurySS`, `filterPool`) по id упражнений шаблона; категории, которых нет в существующих правилах, не выдумываются — помечаются «проверить с тренером/врачом» |
| `provenance` | `{sourceLine, sourceStatus, sourceKind, sourceRef?, verifiedAt?}` | `CYCLES_GUIDE_SOURCE_MAP[meta.id]`: `sourceLine`, `sourceStatus`; `sourceKind`: `'open_template'` (обезличенный открытый шаблон/методика) / `'not_stated'`; `sourceRef`/`verifiedAt` — только если реально есть (сейчас отсутствуют → не заполняются) |
| `origin` | `'template' \| 'adapted'` | запись каталога всегда `'template'`; `'adapted'` — у runtime-производной (см. §3.5) |
| `preview` | `{weeks, phases, daysPerWeek, week1SetsExample}` | детерминированно из шаблона: число недель/фаз, дни первой недели, суммарные сеты недели 1 (без запуска билдера) |
| `tags[]` | теги | `meta.tags` (+ служебные `bulgarian`, `not_stated` не смешивать с автором) |
| `searchText` | нормализованный текст (`ё→е`, lower) | `title`, `description`, `howItWorks`, `conditions`, `tags`, `sourceLine`, `id` — как в `filterCyclesGuide` (`cycles-guide:360-369`) |

Дополнительно: `description`, `howItWorks`, `conditions[]` (переносятся из `meta`/гида). Инварианты движка: `listProgramCatalog()`
возвращает ровно 32 записи для 32 id `SS_CYCLES` (ratchet-тест), каждая запись — новые массивы (мутация записи не меняет `meta`);
повторный вызов даёт глубоко равный результат; `CYCLES_GUIDE`, `filterCyclesGuide`, `compareCyclesGuide`, `rankSSCycle` не меняются.

**PL/BB — честная политика.** Новые программы не выдумываются. В SS-каталоге:
- P1 (решение лида 21.12): раздел/вкладка «Пауэрлифтинг / Бодибилдинг» показывает **read-only витрину существующих шаблонов `LMS_CYCLES`**
  (`external-lms`: только просмотр/фильтры/превью, пометка «внешний шаблон LMS, не адаптирован под SS-движок», provenance как в источнике,
  без CTA «Собрать план»); если витрина недоступна — честный empty-state: «Нет данных до авторских шаблонов с источником»
  + ссылка на существующие разделы (BB-Auto / Manual / общий реестр LMS), без фиктивных карточек.
- P3 (следующий горизонт, если продукт решит): запуск/адаптация PL/BB-шаблонов из LMS силами SS-движка — отдельный проект; в первой
  итерации витрина только для чтения. Ранее рассматривавшаяся опция read-only витрины `LMS_CYCLES` (`external-lms`), где показывается только то,
  что реально есть в `meta` (id/название/направление/уровень/недели/дни/описание), с бейджем «Общий реестр LMS · не адаптирован под
  SS-движок»; CTA «Открыть в BB-Auto/Manual» вместо «Собрать план» (SS-билдер такие шаблоны не собирает). Происхождение — из полей
  `meta` шаблона; если поля источника нет — «источник не указан». Никаких новых авторов/URL/PMID.

**6 `not_stated` и `inferred`-фазы (19/13).**
- 6 циклов без строки источника (`ss-ta-peak-4`, `ss-ta-base-6`, `ss-sm-press-6`, `ss-sm-peak-4`, `ss-hb-mix-8`, `ss-hb-transit-2`):
  в карточке — бейдж «источник не указан» и текст `CYCLES_GUIDE_NOT_STATED_SOURCE`; фильтр «происхождение: указан / не указан».
  План закрытия (TP-A-09, P2/P3): найти проверяемый первичный источник (книга/статья тренера/официальный документ федерации) либо
  честно зафиксировать «авторский шаблон приложения (источник не указан)» с датой; до этого статус не меняется.
- 13 циклов с `sourcePhaseSource: 'inferred'` (`ss-types.ts:87`): в карточке — бейдж «разметка фаз восстановлена/выведена
  приложением»; в превью фаз — пометка `inferred`. Сеты/повторы/% при этом берутся из явной раскладки `weeks` (она не выдумывается),
  но разметку фаз нельзя выдавать за авторскую. Закрытие — сверка с источником или явная пометка (TP-A-09).
- `explicit` дополнительно помечается сноской: «строка источника есть в шапке файла; URL/PMID не заявлены (нет данных)» — чтобы
  «источник указан» не читалось как «проверенная публикация».

### 3.2. Фильтры, поиск, ранжирование

- **Фильтры** (чистая функция `filterProgramCatalog(items, filters)`): `sport/mode` (ta / pl / strongman / bb / hybrid);
  `goal/period` (period — жёсткий фильтр; goal — мягкий, влияет на ранжирование как в `rankSSCycle`); `level`; `weeks`
  (диапазон min–max, а не только ≤max); `daysPerWeek` (попадание в вилку `sessionsPerWeek..sessionsPerWeekMax`); `equipment`
  (доступное ⊇ требуемого; пустой набор = «доступно всё»; `needsSpecialty` без спец-снарядов → не скрывать, а помечать
  «требует адаптации» и показывать `fallbackNote` как в `rankSSCycle` `:128-135`); `provenance` (`explicit|not_stated`); `query`.
- **Поиск**: нормализация `ё→е`, lower; токены через пробел — AND по `searchText` (семантика `filterCyclesGuide`, `cycles-guide:334-375`).
- **Ранжирование**: единственный источник скоринга SS-циклов — существующий `rankSSCycle` (`selector:52-211`); каталог его не
  переписывает, а вызывает для выбранного режима и раскладывает по секциям:
  - «Рекомендовано» — `fit === 'exact'` (score ≥120), без `blocked`;
  - «Подходит» — `fit === 'close'` (85–119), без `blocked`;
  - «Требует адаптации» — `fit === 'stretch'` (<85) или `requiresAdaptation` (замены/фолбэк снарядов/ACWR-гейт);
  - «Недоступно» — `blocked` с причиной (болгарский, гейт уровня новичка, жёсткая травма/исключение без замены).
  Для режима «Все» секции строятся по группам режимов без кросс-режимного сравнения score (score определён в рамках пула режима);
  для внешних LMS-шаблонов `fit` не вычисляется (честно «—», «вне скоринга SS»). Причины/штрафы показываются из `reasons`
  (`rankSSCycle`) + причин гейтов (`evaluateProgramForProfile`, §3.3). Existing-контракты `rankSSCycle` и `recommendSSCycle` не меняются.
- **Masters 40+**: штраф 6-дневным циклам уже в `rankSSCycle` (`:104-108`); в карточке — подсказка «6 д/нед — штраф masters 40+».
- **Болгарский**: карточка показывает `blocked` с точной причиной из `bulgarianGate`; согласие (`ChipToggle`) и выбор другого цикла —
  на месте; повторная проверка без перезагрузки. `buildSSCyclePlan` остаётся fail-closed (`cycle-to-plan:538-559`).

### 3.3. Injury / exclusion / equipment-фильтры и гейты применения

Новый чистый движок `src/engines/strength-sport/strength-sport-program-gates.engine.ts` — общий для каталога, карточки и preflight.
Вход: запись каталога + профиль (`injuries`, `excludedExercises`, `mobilityRestrictions`, `equipment`, `allowExotic`, `avoidAxialLoad`,
`bodyweightCapability`, `favoriteExercises`, `weakPoints`, `level`, `age`, `sex`, `bodyweight`, `acwrZone`, `cycleConsent`,
`goal`, `daysPerWeek`, `weeks`) + `cycleMode`.

- **Классификация конфликтов** (только существующие правила, без новых медицинских порогов):
  - травма жёсткая (`isHardInjurySS`, `strength-sport-selection.ts:240,272`) или пользовательский `excludedExercises` → конфликт
    `excluded`; упражнение шаблона не остаётся в плане молча;
  - травма «щадящая» (`gentleFactor < 1`, `pool:436`) → не блок, а существующий `gentle` (вес ×0.6–0.7, RIR+1) + пометка;
  - `mobilityRestrictions` → сопоставление как в `filterPool` (`pool:326`); конфликт → `mobility`;
  - оборудование: упражнение недоступно по инвентарю (`replacementEquipment`/`SS_REPLACE_EQUIPMENT_HINT`, `replace:220+`);
    `needsSpecialty` без спец-снарядов → существующий `STRONG_FALLBACK`/`STRONG_FALLBACK_COEFF` с бейджем (`equipment_fallback`);
    если фолбэка нет — `blocked` для обязательного ивента;
  - `allowExotic`/уровень → `filterByTier` (`pool:370`, `selection:189-191`);
  - `avoidAxialLoad` → `pool:327`;
  - `bodyweightCapability` → только при подборе замены на bodyweight-упражнение (`exercise-replace:86,520`), иначе не выбирать.
- **Исход для упражнения**: `ok` | `swap` (найдена замена) | `blocked` (замены нет). Кандидаты замены — существующий движок:
  `listExerciseAlternatives`/`replaceExerciseInPlan` (`strength-sport-exercise-replace.engine.ts:78-113,211-213`) и цепочка
  `STRONG_FALLBACK` (`pool:243,392-397`), с тем же оборудованием/травмой/исключениями; `subject`-приоритет — то же семейство/паттерн/
  роль, `favoriteExercises` — только tie-break, не выше безопасности.
- **Исход для программы**: `status: 'ok' | 'requires_adaptation' | 'blocked'` + `reasons[]` + `swaps[]` + `warnings[]`.
  `blocked` — болгарский гейт, гейт уровня новичка, жёсткий конфликт без замены. `requires_adaptation` — есть замены/фолбэк/щадящий
  режим/конфликт `mobility`. «Нельзя молча оставлять противопоказанное упражнение»: UI обязан показать `swaps[]` до сборки.
- **`faithful` не отменяет safety.** В `buildSSCyclePlan` добавляется preflight (fail-closed): если в сыром шаблоне есть жёстко
  противопоказанное/исключённое/несовместимое по подвижности упражнение без разрешённой адаптации — `throw` с честным текстом
  (как болгарский, `cycle-to-plan:538-559`). Если пользователь выбрал «адаптировать» — движок `adaptSSCycleTemplateForProfile`
  клонирует шаблон (только ветка `weeks`), заменяет `SSExerciseSpec` (id/name/group; `base`/`baseMult` пересчитываются по правилам
  `basePmFor`/`resolveStrengthSportWeight`, `pct`/sets/distance/timeCap сохраняются), помечает результат `origin: 'adapted'` и
  передаёт `swaps[]` в `BuildSSCycleOpts` → `plan.source.adaptations`. `faithful` на адаптированном шаблоне означает «дословно
  относительно адаптированного шаблона», а не «поверх травмы». После сборки `finalize` уже отключает капы/MRV для faithful
  (`finalize:99-104`).
- **Bulgarian**: `bulgarianGate` (`selector:42-50`) в каталоге + fail-closed в сборке (`cycle-to-plan:538-559`); согласие —
  явный переключатель; advanced/enhanced, возраст <50, ACWR не caution/dangerous.
- **Весогонка/несовершеннолетние/женский скрининг**: существующие гейты/предупреждения — `validateWeightCutProtocolSS` +
  `WEIGHT_CUT_DISCLAIMER` (`cycle-to-plan:560-569`), возрастные категории 13–17 (`finalize:80-85`), `femaleScreen`/`femalePhasePlan`
  (`cycle-to-plan:494-503`, `ta-female:99-145`), `assessBeginnerReadiness` (`cycle-to-plan:489-492`). Карточка/шаг адаптации
  показывает дисклеймеры, если профиль их включает; новых порогов не вводится.

### 3.4. Карточка, превью, сравнение, provenance, дисклеймеры

- **Карточка**: название, бейдж режима (ТА/Стронг/Гибрид/PL/BB), недели × дни (`3→4×` при вилке), бейджи уровней, период,
  полоса фаз (с пометкой `inferred`), маркеры `делод/тейпер/mock`, оборудование/`needsSpecialty`, предупреждение `bulgarian`,
  provenance-бейдж («источник указан в шапке» / «источник не указан»), `fit` + 1–2 причины, статус гейтов
  (`ok`/`требует адаптации`/`заблокировано: причина`), краткое описание/`howItWorks`/`conditions`.
- **Превью** (без запуска билдера): недели и фазы, дни по неделям, пример объёма недели 1 (сумма сетов из `weeks[0]`), маркеры
  deload/taper/mock, требования по оборудованию. Числа — только из шаблона.
- **Сравнение 2–3 программ**: факты параметров (недели, дни, уровни, период, фазы, deload/taper/mock, оборудование,
  `needsSpecialty`, `bulgarian`, `tmFactor`, provenance, `fit`/гейты), подпись «Сравнение параметров, не рекомендация».
  Реализация: расширение `compareCyclesGuide` на 3 стороны (или композиция 2-way) без изменения существующего контракта 2-way.
- **Provenance-блок**: `sourceLine`; статус «указан в шапке файла цикла» / «не указан — открытый шаблон/методика приложения»;
  сноска «указан ≠ проверенный URL/PMID (нет данных)»; `CYCLES_GUIDE_DISCLAIMER`: «не индивидуальная программа и не гарантия
  результата» (`cycles-guide:84-88`). Для `external-lms` — «общий реестр LMS, не адаптирован под SS-движок».
- **Дисклеймеры**: общий дисклеймер каталога, болгарский (daily-max, боль ≥4/недовосстановление — пропустить максимум дня,
  `cycle-to-plan:1300-1301`), «источник не указан», «замены/фолбэк применены», «план не является медицинским назначением».

### 3.5. Поток применения (выбрать → адаптировать → собрать → результат)

1. **Выбрать** программу в каталоге (фильтры/поиск/секции/сравнение). Card CTA: «Адаптировать под себя» (если `blocked` —
   disabled с причиной и подсказкой, что изменить: профиль/согласие/другой цикл).
2. **«Адаптировать под себя»** открывает шаг/экран проверки под профиль (внутри мастера, с предзаполненными `cycleId`,
   `cycleMode`, `weeks`, `daysPerWeek` из шаблона; `Constructor:1794-1800` уже синхронизирует слайдеры):
   - «Что возьмём из программы»: сеты/повторы/%/недели/фазы/mock/taper/`tmFactor`;
   - «Что движок сделает сам (частичная дословность faithful)»: deload-скейл (переноски ×0.5, камни/мешок ×0.7), warmup/rest/tempo,
     дата-тейпер/внешний тейпер/делод, генерация mock-недели, `gentle` по травмам, fallback снарядов, female-коэффициенты,
     контест-прогрессия/медли-оверрайды (`cycle-to-plan:725,759-770,835-843,849-929,1035-1043,1070-1094`);
     для faithful — предупреждения, что ACWR/outside/VBT/бюджет не режут объём (`:1122-1123,1193-1213,1307-1309`);
   - выбор режима: `faithful` (дефолт) или `adapt` (гарды билдера: ACWR/outside/VBT, `pmForWeek`-дрейф, frequencyPenalty,
     бюджет, волна, DUP/интенсив-техника) с пояснением разницы;
   - «Что требует адаптации»: список `swaps[]`/фолбэков/щадящих ограничений; если `blocked` — сборка недоступна;
   - **UI-коррекции**: `weakPoints`-инъекции и `diagnosticLevel='critical'` в пути A по умолчанию выключены для `faithful`
     (включаются явно в режиме adapt/«разрешить коррекции»); если включены — фиксируются в `plan.source.adaptations`
     (`ui_weakpoint`/`diagnostic_gate`) и `origin: adapted` (TP-A-05, TP-C-04).
3. **«Собрать план»** → `buildSSCyclePlan` (worker-канал для цикла — опционально в TP-C-01; сейчас синхронно в UI,
   `Constructor:1801`) с `cycleMode` и (если были замены) адаптированным шаблоном → `finalizeStrengthSportPlan` → при необходимости
   явные UI-коррекции с записью в происхождение.
4. **Результат**: `plan.source = { path: 'catalog', origin: 'template'|'adapted', programId, programTitle, programVersion, mode,
   provenance, adaptations[], engineGenerated[], inputSnapshotHash }`; в PlanView/печати/экспорте — README-подобный блок:
   «Что взято из программы / Что адаптировано (замены, фолбэк, `gentle`, UI-коррекции) / Что сгенерировал движок / Источник /
   Режим / Не индивидуальная программа». `plan.weeksData`, `rationale`, `validation` не ломаются; `inputSnapshot` уже содержит
   `cycleId`/`cycleMode` (`cycle-to-plan:1327-1336`).

### 3.6. UX-поток и куда переезжает существующий UI

```
Силовой планировщик
├─ [ Конструктор ]  — путь B (7 шагов), шаг 4 «Сплит» без селекта цикла:
│                     сводка выбранной программы/«Изменить» → переход в каталог
├─ [ Готовые программы ]  — путь A (новая вкладка/экран)
│    ├─ Фильтры: спорт, период/цель, уровень, недели (диапазон), дни, оборудование, происхождение, поиск
│    ├─ Секции: Рекомендовано → Подходит → Требует адаптации → Недоступно (причина)
│    ├─ Карточка → Превью · Сравнить 2–3 · Источник (provenance) · Гейты профиля
│    ├─ «Гид по 32 циклам» — вкладка внутри каталога (тот же CYCLES_GUIDE/compare, без дубля данных)
│    └─ «Адаптировать под себя» → Проверка профиля → faithful/adapt → «Собрать план» → PlanView + plan.source
└─ [ Мои планы ]  — StrengthPlansLibraryCard (до 20, переименование/удаление/сравнение), отдельная вкладка;
                    ссылка «Мои планы» остаётся на шаге «Экспорт»
```

- Селект «Интернет-цикл» на шаге «Сплит» (`StrengthSportConstructor.tsx:5109-5264`) **убирается**; вместо него — сводка
  «Выбрано: … · режим · Изменить» (открывает каталог) или «Программа не выбрана — генерация по данным».
- Свёрнутая карточка «Гид по 32 циклам» на шаге «Качество» (`:6335-6337`) переезжает во вкладку каталога (гид остаётся доступен
  и как справка).
- `StrengthPlansLibraryCard` (`:6345-6376`) не меняет API/поведение, становится отдельной вкладкой «Мои планы»; загрузка плана
  из библиотеки по-прежнему открывает PlanView.
- Quick-start `base`/`pro` (`wizard-nav.ts:551-595`) остаются в пути B; в каталоге не дублируются.
- Существующие маркеры `data-ss` не удаляются без обновления матрицы `ss-apk-controls.test.ts` (59 маркеров, волна 22); новые
  контролы — kit, `type="button"`, тапы ≥44px, `aria-live` для статусов, `lazyBody` для тяжёлых списков.

### 3.7. Задачи пути A (`TP-A-*`), критерии приёмки, проверки

| ID | P | Задача | Файлы (новые / правки) | Критерий приёмки / проверка |
|---|---|---|---|---|
| TP-A-01 | P0 | Движок каталога `StrengthSportProgramCatalogItem`: маппинг из `SSCycleTemplate.meta` + `CYCLES_GUIDE_SOURCE_MAP`, без дубля данных; `filterProgramCatalog`, секции, `preview`, `searchText`; ratchet 32/26/6/13/19 | новый `strength-sport-program-catalog.engine.ts`; тест `__tests__/ta-two-paths-catalog.test.ts` | 32 записи = 32 id; `CYCLES_GUIDE`/`SS_CYCLES` не мутированы (deepFreeze/сравнение); фильтры/поиск/секции/immutability; `npm run test:ta` |
| TP-A-02 | P0 | Гейты `evaluateProgramForProfile`: травмы (`isHardInjurySS`/`gentleFactor`), `excludedExercises`, `mobilityRestrictions`, оборудование/`needsSpecialty`/фолбэк, `allowExotic`, `avoidAxialLoad`, `bodyweightCapability`, болгарский, возраст/уровень; `swaps[]` через replace/`STRONG_FALLBACK` | новый `strength-sport-program-gates.engine.ts`; тест | hard injury/exclusion без замены → `blocked`; с заменой → `requires_adaptation` + swap; нет молчаливого противопоказанного; тесты на каждый тип конфликта; `test:ta` |
| TP-A-03 | P0 | Preflight fail-closed в `buildSSCyclePlan` + `adaptSSCycleTemplateForProfile` (клон шаблона, замены, `origin:'adapted'`, `swaps` в `opts`) | `strength-sport-ss-cycle-to-plan.engine.ts`; `strength-sport-program-gates.engine.ts`; тест | сырой шаблон с противопоказанным без адаптации → `throw`; адаптированный собирается, `plan.source.origin='adapted'`, замены записаны; faithful-капы по-прежнему отключены (`finalize:99-104`) |
| TP-A-04 | P0 | UI каталога: `StrengthProgramCatalogScreen.tsx` (фильтры/поиск/секции), `StrengthProgramCard.tsx`, `StrengthProgramCompare.tsx` (2–3), provenance-блок, дисклеймеры; перенос UI: селект цикла → сводка+«Изменить», гид → вкладка каталога, библиотека → вкладка «Мои планы» | новые 3 `.tsx`; правки `StrengthSportConstructor.tsx` (минимальная точка входа — один владелец волны), `StrengthCyclesGuideCard.tsx`/`StrengthPlansLibraryCard.tsx` (без смены API) | kit-контролы, `type="button"`, ≥44px, `role=status`/`aria-live`, `lazyBody`; overflow 390×844/1440×900 = 0; `ss-apk-controls.test.ts` обновлён; UI-тесты; `test:ta`, `verify:apk-design` |
| TP-A-05 | P1 | Режим `faithful`/`adapt` в каталоге и шаге адаптации: пояснение разницы, faithful-оговорка; UI-коррекции (`weakPoints`/`diagnosticLevel`) по умолчанию выкл. для faithful или помечены `adapted` | `StrengthProgramCatalogScreen.tsx`/`StrengthProgramCard.tsx`; `StrengthSportConstructor.tsx` (ветка инъекций); тест | текст faithful перечисляет движковые исключения; в faithful-плане нет незаписанных UI-инъекций; в adapt — перечислены гарды; UI-тесты |
| TP-A-06 | P1 | Provenance/честность в UI: бейджи `explicit` (сноска «URL/PMID нет данных»), `not_stated` (6), `inferred`-фазы (13); фильтр «происхождение» | `StrengthProgramCard.tsx`/`StrengthProgramCatalogScreen.tsx`; движок каталога; тест | 6 циклов показывают честный текст; `explicit` не подписан как «проверено»; `inferred` виден в превью; фильтр работает |
| TP-A-07 | P1 | Политика PL/BB: read-only витрина `external-lms` из существующих шаблонов `LMS_CYCLES` (`runner:'external-lms'`, без запуска SS-билдера; bodybuilding 56, powerlifting 59, bench 20, deadlift_bench 5, armwrestling 1; без CTA «Собрать план»); fallback — честный empty-state «нет данных до авторских шаблонов с источником» | `strength-sport-program-catalog.engine.ts`; `StrengthProgramCatalogScreen.tsx`; тест | в каталоге нет выдуманных PL/BB; для `external-lms` нет CTA «Собрать план», пометка «внешний шаблон LMS, не адаптирован под SS-движок»; provenance из `meta` или «не указан» |
| TP-A-08 | P2 | Годовой/сезонный контур: `buildAnnualFromSSCycles` сохраняет `plan.source` блоков; каталог-фильтр «совместим с сезоном» на базе `rankCyclesForSeasonPhase`/`recommendSeasonPlan` | `strength-sport-ss-annual.engine.ts`; `strength-sport-program-catalog.engine.ts`; тест | год из каталога несёт `source` в каждом блоке; фильтр сезона детерминирован; `test:ta` |
| TP-A-09 | P2/P3 | Закрытие 6 `not_stated` и 13 `inferred`: проверяемый источник или явная пометка «авторский шаблон приложения (источник не указан)»; без выдумывания | `strength-sport-cycles-guide.engine.ts` (`CYCLES_GUIDE_SOURCE_MAP`), шапки `ss-*.ts` (только при найденном источнике), доки | статусы сходятся с ratchet-тестом; новых авторов/URL/PMID без источника нет |
| TP-A-10 | P2 | Сравнение 2–3 программ в движке (facts only; provenance/гейты в сравнении) | `strength-sport-cycles-guide.engine.ts` (или адаптер в каталоге); `StrengthProgramCompare.tsx`; тест | 2-way контракт не сломан; 3-way корректен; подпись «не рекомендация»; NaN/неизвестный id → null |

Проверки пути A: `npm run type-check`; `npm run test:ta`; `npm run verify:apk-design`; UI-тесты в `test:ta` (или `npm run test:ui`
при UI вне зоны); e2e-сценарий пути A (TP-C-07); ручной визуал 390×844/1440×900.

## 4. Путь B — «Генерация по данным»

### 4.1. Полная схема параметров (`StrengthSportInput`, 82 top-level поля)

Обозначения статуса: ✅ влияет в build path; ⚠️ частично / через обход / только в `adapt`; ⛔ не влияет или не передаётся из UI
(пробел или осознанно — указано); 🧊 метаданные/legacy/вывод, не вход генерации. Режимы Б/О/П (Быстрый/Обычный/Про) — предлагаемая
раскладка; синхронизировать с `docs/TA-PLANNER-MODES-EXPLANATIONS-2026-12-21.md`. Дефолты UI — из `useStrengthSportWizard.ts:126-244`,
движка — из `strength-sport-builder.engine.ts:144-149,517-522`.

#### 4.1.1. Спорт, цель, уровень, структура (7)

| Поле | Тип · диапазон · дефолт | Источник | Как влияет сейчас · статус | Режим |
|---|---|---|---|---|
| `mode` | weightlifting / strongman / hybrid · дефолт `weightlifting` | ввод | Пул, паттерны, фазы, бюджет, сборка (`builder:518-544`); ✅ | Б |
| `goal` | strength / hypertrophy / peaking / technique / maintenance · дефолт `strength` | ввод | RIR (`builder:472-478`), фазы (`progression:159-235`), тейпер, ранжирование; ✅ | Б |
| `level` | beginner / intermediate / advanced / enhanced · дефолт `intermediate` | ввод | Бюджет (`builder:505`), лимиты, паттерн, гейт болгарского; ✅ | Б |
| `weeks` | 2–16 (clamp, дефолт 8) (`builder:144-146`) | ввод | Фазы, делоды, тейпер, длительность; ✅ | Б |
| `daysPerWeek` | 2–6 (clamp, дефолт 3) (`builder:147-149`) | ввод | Паттерн, частота, объём; ✅ | Б |
| `patternId` | string id сплита · дефолт `''` → авто | ввод / вывод (`recommendStrengthSportPattern`) | Применяется, только если совпал `sessionsPerRotation` и `mode`, иначе пересчёт (`builder:539-544`); ✅ | О/П |
| `sessionsPerWeekActual` | number · вывод | вывод движка в `inputSnapshot` (`builder:1854-1858`) | Не вход: фактический максимум сессий недели (rolling) читают export/storage (`strength-sport-export.ts:82`, `strength-sport-storage.ts:44-50`); 🧊 | — (авто) |

#### 4.1.2. ПМ и происхождение ПМ (2)

| Поле | Тип · диапазон · дефолт | Источник | Как влияет сейчас · статус | Режим |
|---|---|---|---|---|
| `workMax` | `StrengthSportWorkMax` (кг; персист 0–1000) | ввод / профиль / снимок | Веса = ПМ × % / `pmForWeek` / placeholder 60/80/100/120; `usedPlaceholderWorkMax`; ✅ | Б (обязательный) |
| `userWorkMaxKeys` | string[] · дефолт `[]` | ввод (авто) | Отличает демо-сиды `SS_DEMO_WORKMAX_SEEDS` от введённых; readiness/demo-баннер/pm-calibration; на веса не влияет; ⚠️ | Б (авто) |

#### 4.1.3. Даты, соревнование, весогонка, категории (14)

| Поле | Тип · диапазон · дефолт | Источник | Как влияет сейчас · статус | Режим |
|---|---|---|---|---|
| `startDate` | ISO локальная дата · дефолт понедельник текущей недели (`useWizard:122,185-192`) | ввод | Нормализуется к понедельнику (`Constructor:1656`); даты сессий, дата-тейпер, ICS; ✅ | Б |
| `competitionDate` | ISO · дефолт `''` | ввод | `phaseForDate`, mock/taper-якорь, попытки; ✅ | О |
| `sessionTime` | morning / evening | ввод | `session.time`, календарь/напоминания; ✅ | О |
| `taperWeeks` | 0–2 (normalize, fallback 1) (`wizard-nav:235-240`) | ввод (передаётся при `goal==='peaking'` или `competitionDate`, `Constructor:1710`) | Внешний тейпер (`cycle-to-plan:692-699,903-929`; builder); ✅ | О |
| `entryTotalKg` | number >0 | ввод | IWF 20-кг правило, попытки, mock; ✅ | О/П |
| `attemptsFromForecast` | boolean · дефолт auto (null) | ввод | `attemptBasis='projected'`, mock/попытки; ✅ | П |
| `contest` | `StrongmanContest \| null` | ввод (только mode strongman, `Constructor:1720`) | Ивенты контеста: прогрессия/переноски/медли (`cycle-to-plan:600,730+`; `builder:822+`); ✅ | О/П |
| `contestStrategy` | conservative / balanced / aggressive · дефолт `balanced` | ввод | Стратегия попыток/mock (TA и SM); ✅ | О/П |
| `useContestTaper` | boolean · объявлен | ввода нет | 0 вхождений в движке; ⛔ мёртвое — удалить/пометить deprecated (TP-B-02) | н/д |
| `weightCutKg` | number >0 | ввод | Строит `weightCutProtocolSS`, предупреждения; объём режется в adapt; ✅ | О/П |
| `weightCutProtocolSS` | объект протокола | ввод/снимок/движок | Приоритетнее авто-протокола (`builder:573-582`; `cycle-to-plan:515-525`); ✅ | П |
| `weightCutProtocol` | any (legacy) | legacy/импорт | Совместимость старых планов (`wcProtoInput`); 🧊 | — |
| `weightClass` | строка / авто · дефолт `weightClassFor(bodyweight, sex)` | ввод/авто | Попытки/класс/рационал (`builder:712`; `strength-sport-attempts.engine.ts:157`); ✅ | П |
| `wlCategoryKg` | number (UI передаёт `Constructor:1692`) | ввод | Только сериализация (`plan-io:61,240`); IWF-категория считается по bodyweight/age (`finalize:80-87`); ⚠️ снимок | П |

#### 4.1.4. Атлет, скрининги, женский модуль (14)

| Поле | Тип · диапазон · дефолт | Источник | Как влияет сейчас · статус | Режим |
|---|---|---|---|---|
| `bodyweight` | 20–300 кг · дефолт 80 (`useWizard:177`) | ввод | Весогонка, female-коэфф., контест 3×BW cap, категории; ✅ | Б |
| `sex` | male / female · дефолт male | ввод | Female-коэфф., категории/возраст, masters, скрининг; ✅ | Б |
| `age` | 10–100 · дефолт 30 (`useWizard:178`) | ввод | Masters (`mastersInfo`), гейт болгарского 50+, категории 13–17 (`finalize:80-85`); ✅ | Б |
| `trainingYears` | number ≥0 · дефолт 0 | профиль (`Constructor:1579-1588`) | `sessionLimitsFor` cap'ы, лимиты волны; ✅ | О |
| `bodyFat` | % | профиль (`he_profile_v2.personal.bodyFat`, `Constructor:1596`) | Recovery-множитель; ✅ | О |
| `leanMass` | кг | профиль (`weight × (1 − bodyFat/100)`, `:1597-1600`) | Recovery-множитель; ✅ | О |
| `beginnerReadiness` | объект IWF L1 | ввод (TA beginner) | `assessBeginnerReadiness`: пул классики/карточка readiness (`builder:526-529,806-808`; `cycle-to-plan:489-492`); ✅ | О |
| `femaleScreen` | объект скрининга | ввод (female) | `femaleScreen`: флаги/подсказки, не диагноз (`builder:533`; `cycle-to-plan:494-495`); ✅ | О |
| `femalePhaseMode` | off / calendar / symptoms · дефолт off | ввод | `femalePhasePlan` → объём рабочих недель (`ta-female:99-145`); ✅ | О |
| `femaleCycleStartDate` | ISO | ввод (calendar) | Якорь лютеиновых недель; ✅ | П |
| `femaleCycleLengthDays` | 21–35 · дефолт 28 (`types:174`) | ввод | Длина цикла для лютеиновых недель; ✅ | П |
| `femaleLutealVolumePct` | 0–20 · дефолт 0 | ввод | Снижение объёма лютеиновых недель (параметр пользователя); ✅ | П |
| `femaleSymptomVolumePct` | 0–20 · дефолт 0 | ввод | Снижение объёма при `checkinScore ≤2.5` в режиме symptoms (`ta-female:111-128`); ✅ | П |
| `mastersVolumePct` | 0–20 · дефолт 0 | ввод | Параметр пользователя (не норма из литературы): объём masters (`builder:596,1458,1529`, волна); ✅ | О |

#### 4.1.5. Оборудование, травмы, ограничения, предпочтения (11)

| Поле | Тип · диапазон · дефолт | Источник | Как влияет сейчас · статус | Режим |
|---|---|---|---|---|
| `equipment` | string[] (barbell/dumbbell/machine/cable/specialty/other…) | ввод | `filterPool`, fallback, `finalize`-инъекции, `hasSpecialtyEquipment`; ✅ | Б |
| `injuries` | массив строк/объектов | ввод | `gentleFactor` (вес/RIR) в builder и cycle-to-plan; жёсткие травмы — `isHardInjurySS`/replace; замены упражнения в сборке нет; ⚠️ | О |
| `mobilityRestrictions` | string[] | ввод | `filterPool` builder (`pool:326`); cycle-to-plan не читает; ⚠️ (A — пробел) | О |
| `favoriteExercises` | string[] | **UI не передаёт** | `selectDiverse` в builder (`builder:812-813`); cycle-to-plan не читает; ⛔ | О (после TP-B-02) |
| `excludedExercises` | string[] | **UI не передаёт** | `filterPool` (`pool:315-316`), replace/plan-edit; сборка/цикл не исключают; ⛔ | О (после TP-B-02) |
| `allowExotic` | boolean | **UI не передаёт** | `filterByTier` (`pool:370`; `selection:189-191`); ⛔ | П (после TP-B-02) |
| `avoidAxialLoad` | boolean | **UI не передаёт** | `pool:327`; cycle-to-plan не читает; ⛔ | О (после TP-B-02) |
| `bodyweightCapability` | `{pullUpsStrict?, dipsStrict?}` | **UI не передаёт** | Только опции `exercise-replace:86,520`; сборка не читает; ⛔/🧊 | П (после TP-B-02) |
| `tireFixedMass` | boolean | **UI не передаёт** | `builder:1260-1261` (вес покрышки = ПМ); ⛔ | П (после TP-B-02) |
| `weakPoints` | string[] | ввод | Бонус `rankSSCycle` (`selector:141-164`), `weakMultFor` (`cycle-to-plan:336,814`), builder, UI-инъекции (`Constructor:1816-1870`); ✅ с оговоркой faithful-инъекций (TP-C-04) | О |
| `diagnosticLevel` | ok / warn / critical | ввод (`Constructor:1723`) | `builder:1702`; UI critical gate ×0.85/RIR+1 (`Constructor:1871-1887`) — в т.ч. после faithful; ✅ с оговоркой | П |

#### 4.1.6. Готовность, внешняя нагрузка, восстановление, питание, ПЭД, лаборатория (17)

| Поле | Тип · диапазон · дефолт | Источник | Как влияет сейчас · статус | Режим |
|---|---|---|---|---|
| `outsideLoad` | `OutsideLoad \| null` | ввод (внешка вкл.) | Множитель объёма, частота, `outsideMetrics`; ✅ | О |
| `acwr` | `{ratio, zone} \| null` | вывод из дневника (хук) | Per-exercise объём/RIR (`builder:307-370`), база бюджета без ACWR (`:584`), adapt-гарды (`cycle-to-plan:939-945`), авторегуляция; faithful только предупреждает (`:1307-1309`); ✅ | О (авто) |
| `hrvZone` | string | авто из дневника/хаба | Advisory в `buildAutoregulation` (`builder:1768-1776`; `cycle-to-plan:1415-1421`); ✅ (advisory) | О |
| `hrvMs` | number | профиль (`Constructor:1601-1606`) + `he_hrv_log` в builder (`:554-569`, worker shim) | Recovery-множитель; ✅ | О |
| `sleepHours` | number | профиль (`:1607`) | Recovery-множитель; ✅ | О |
| `stressLevel` | number | профиль (`:1608`) | Recovery-множитель; ✅ | О |
| `checkinScore` | 1–5 | чек-ины (UI передаёт `:1691`) | В builder напрямую не участвует; UI-обход `autoDeload` при `suggestDeload` (`Constructor:1635-1650,1717`); режим symptoms (`ta-female:116-127`); ⚠️ должно влиять через движок (TP-B-03) | О |
| `velocityLossPct` | number | **UI не передаёт** с 2026-09-27 (`Constructor:1701-1703`) | Читают engines/старые планы; 🧊 legacy | П (legacy) |
| `velocityHistory` | `Record<string, number[]>` | **UI не передаёт** | Per-lift VBT в adapt-гардах/старых планах (`cycle-to-plan:950-955,981-998`); 🧊 legacy | П (legacy) |
| `diaryTrend` | `{lift, changePct}[] \| null` | дневник `buildDiaryTrendSS` (`Constructor:1616-1633`) | Adapt-гарды (`cycle-to-plan:956-964`), авторегуляция; ✅ (adapt) | О (авто) |
| `calorieSurplus` | number | профиль (`:1609-1610`) | Nutrition-множитель бюджета; ✅ | О |
| `proteinPerKg` | number | профиль (`:1611`) | Nutrition-множитель бюджета; ✅ | О |
| `peds` | string[] | профиль `he_profile_v2.pharma.currentSubstances` (`:1612-1613`) | PED `mrvMult` бюджета/объяснения; без доз (см. `TA-PLANNER-PED-LAYER-2026-12-21.md`); ✅ | О |
| `pedDoses` | `Record<string, number>` | **UI не передаёт** | Движок читает в бюджете (`builder:497,601`; `cycle-to-plan:206`), но UI доз не вводит и не передаёт; ⛔ осознанно (PED-слой; TP-B-07) | н/д |
| `courseIntensity` | mild / moderate / heavy | **UI не передаёт** | Движок читает (`builder:507,602`; `cycle-to-plan:206,662`); UI не передаёт; ⛔ осознанно/пробел (TP-B-07) | н/д |
| `labMrvMultiplier` | number | **UI не передаёт** | Движок читает (`builder:501,509,605`; `cycle-to-plan:210`); ⛔ пробел — подключить из проверенного лабораторного источника (TP-B-06) | П (после TP-B-06) |
| `cardioSuggested` | boolean | **UI не передаёт** | Только подавляет advisory-предупреждение (`finalize:1319`); ⛔/🧊 | — |

#### 4.1.7. Методика, объём, тейпер, медли (14)

| Поле | Тип · диапазон · дефолт | Источник | Как влияет сейчас · статус | Режим |
|---|---|---|---|---|
| `focus` | snatch / clean / squat / overhead / carry / stone / null · дефолт null | ввод | `volumeMultForExercise`/объём фокуса (`cycle-to-plan:806-827`, builder); ✅ | О |
| `methodology` | compound_first / pre_exhaust / post_exhaust · дефолт compound_first | ввод | `orderByMethod` — только adapt (`cycle-to-plan:235-242,1180-1188`); faithful предупреждает; ⚠️ | О |
| `dupMode` | off / heavy_light / wave · дефолт off | ввод | `applyDUP` — только adapt (`cycle-to-plan:1358-1407`, builder); faithful предупреждает; ⚠️ | П |
| `intensityTech` | none / cluster · дефолт none | ввод | `applyIntensity` — только adapt; ⚠️ | П |
| `volumeWavePct` | 0–20 · дефолт 0 (параметр пользователя, `useWizard:147-150`) | ввод | Волна объёма: builder всегда / adapt цикла; faithful предупреждает (`cycle-to-plan:1587-1589`); ✅ | О |
| `volumeWaveScope` | all / classics / accessories · дефолт all | ввод | Область волны (`builder:756-762`; `cycle-to-plan:627-632`); ✅ | О |
| `autoDeload` | boolean · UI дефолт on | ввод (+ UI-обход checkin) | Делоды 4/7/11 (`builder:704`; `taper:129-133`; `planner-pro:183-187`); ✅ | О |
| `conditioningDay` | boolean · дефолт on | ввод | Отдельный `cond_day` стронга (`builder:1352-1354`); ✅ | О |
| `rpeCap` | number · UI дефолт 9.5 (`types:259`) | ввод | Топ-сингл ≥ cap → вес −2.5% (`builder:714-715,1135`); ✅ | П |
| `deadliftGrip` | overhand / straps / mixed | ввод | Предупреждение техники/рационал (`builder:716-717,1173-1174`; export); ✅ | П |
| `blockModel` | strong5 / toro4 / wave · дефолт strong5 | ввод | Модель тейпера (`taper:138-145`; `cycle-to-plan:740,912`; builder); ✅ | П |
| `openerSingles` | boolean · UI всегда передаёт `true` (`Constructor:1719`) | ввод | Сингл 90% в последнюю неделю — только strongman + дата старта (`builder:734`); ✅ | П |
| `medleyPreview` | объект · UI намеренно не передаёт (`Constructor:1727`) | legacy / прямой вызов | Builder/pool/cycle (`applyStrongmanMedleyOverrides`); 🧊 | П (legacy) |
| `medleyEvents` | массив `{id, distanceM?, timeCapS?}` (только тронутые) | ввод (`Constructor:1569-1578,1729`) | Per-event медли (`builder:1332`; `cycle-to-plan:1051-1056`); ✅ | П |

#### 4.1.8. Цикл / готовые программы (3)

| Поле | Тип · диапазон · дефолт | Источник | Как влияет сейчас · статус | Режим |
|---|---|---|---|---|
| `cycleId` | id `SS_CYCLES` · дефолт из `he_ss_cycle_v1` (`useWizard:195-201`) | ввод (каталог/селект) | Ветка UI `buildSSCyclePlan` (`Constructor:1794-1805`); builder игнорирует; ✅ путь A | Б (в каталоге) |
| `cycleMode` | faithful / adapt · дефолт faithful (персист) | ввод | Режим сборки цикла (`cycle-to-plan:485`); `finalize` проверяет `faithfulCycle` (`finalize:102`); ✅ | Б (в каталоге) |
| `cycleConsent` | boolean · дефолт false | ввод (согласие daily-max) | Fail-closed гейт болгарского (`cycle-to-plan:538-559`; `selector:42-50`); ✅ | О (при bulgarian) |

Сверх 82: движок также читает `volumeWaveByLift` через `(input as any)` (`builder:763-764`; `cycle-to-plan:635-636`), UI передаёт
его при `waveMode === 'byLift'` (`Constructor:1689`) — в интерфейсе `StrengthSportInput` не объявлено; TP-B-01 добавить явно или
задокументировать. Итог по 82 полям: **58** влияют в build path (✅), **8** — частично/через обход/только `adapt` (⚠️), **11** — не
влияют/не передаются (⛔; у `bodyweightCapability` и `cardioSuggested` в таблице стоит двойная метка ⛔/🧊), **5** — метаданные/legacy/
вывод (🧊). UI не передаёт или движок не читает **14** полей: `favoriteExercises`, `excludedExercises`, `allowExotic`, `avoidAxialLoad`,
`bodyweightCapability`, `tireFixedMass`, `useContestTaper`, `pedDoses`, `courseIntensity`, `labMrvMultiplier`, `cardioSuggested`,
`velocityLossPct`, `velocityHistory`, `medleyPreview`; из них **7** — реальные пробелы подключения (TP-B-02/06/07), `useContestTaper` —
мёртвое (удалить/deprecated), остальные — осознанные legacy/решения (PED-слой, legacy VBT/`medleyPreview`, `cardioSuggested` — решить/убрать).

### 4.2. Новые/недостающие данные для генерации (приоритет и механика)

| P | Данные | Сейчас | Предлагаем | Источник / инвариант | Тест |
|---|---|---|---|---|---|
| P0 | Профиль-факты для обоих путей: `excludedExercises`, `favoriteExercises`, `mobilityRestrictions`, `allowExotic`, `avoidAxialLoad`, `bodyweightCapability`, `tireFixedMass` | часть не передаётся UI / не читается сборкой | единый `SSProfileFacts` в UI → оба пути; `filterPool`/гейты читают его; `favorite` — tie-break, не выше safety | без новых медправил; существующие `pool`/`selection`/`replace`; `excluded` никогда не выбирается | unit на каждый флаг; cycle-to-plan и builder используют один предикат |
| P0/P1 | Дневная боль/готовность/красные флаги и `checkinScore` в build path | боль — только PlanView (`scaleUpGateSS`, `StrengthPainAdvisoryCard.tsx:184`); `checkinScore` — UI-обход `autoDeload` | `buildStrengthSportPlan`/`buildSSCyclePlan` принимают `readiness`-снимок (боль/флаги/чек-ин) → safety-гейт (`blocked`/предупреждение/`autoDeloadEffective`, `planner-pro:190-199`) до сборки; `closed-loop`/`canScaleUp` учитываются; не автопонижать веса без явного правила | существующие `scaleUpGateSS`, `scoreCheckin`, `autoDeloadEffective`; faithful тоже подчиняется safety; «нет данных» ≠ «ok» (честная пометка) | тест: score ≤2 → делод в движке без UI-обхода; красный флаг → блок; пустой ввод → предупреждение, не блок |
| P1 | История упражнений/предпочтения | `selectDiverse` без истории; `favoriteExercises` не из UI | детерминированный `selectExercisesForSlot` (§4.5): пул по тегу + история из журнала/`strength-sport-runner-history.engine.ts`/`session-runner`; `decisionTrace` в плане | только валидные work sets; контест-ивенты/medley приоритет сохраняются; одинаковый вход+история → одинаковый выбор | тест детерминизма, влияния истории, исключений, fallback при нехватке пула |
| P1 | e1RM/прошлые результаты из журнала | e1RM в `diaryTrend`/трендах/авторегуляции, не в стартовых весах/выборе | e1RM по валидным work sets → (a) подсказка ПМ «из журнала» в UI с подтверждением (не автозамена введённого ПМ), (b) advisory `pm-calibration`, (c) прогрессия следующего мезо; выбор упражнений — приоритет по истории | e1RM/тоннаж только по валидным work sets (warm-up/activator не смешивать); нет данных → не считать; RIR/RPE не выдумывать | тест: e1RM только из валидных сетов; без подтверждения `workMax` не меняется; пустой журнал → нейтрально |
| P1 | `labMrvMultiplier` | поле есть, движок читает, UI не передаёт | подключить из проверенного лабораторного источника (лабораторные данные/нормы с provenance); если источника нет — множитель 1 и «нет данных»; показывать в «Почему» | источник — только из lab-домена/`research` (см. `repo_lab`/`research`); без источника коэффициент не выдумывать | тест: нет источника → 1; есть валидный вход → применение и объяснение |
| P1 | ПЭД-контекст без доз | `peds` из профиля; `pedDoses`/`courseIntensity` не передаются | оставить только факты профиля (`currentSubstances`); дозы не запрашивать/не выводить; `mrvMult` объяснять с тегом «эвристика приложения/источник»; согласовать `TA-PLANNER-PED-LAYER-2026-12-21.md` | не копировать числа BB; `ped-honesty-note`; дозы вне UI | honesty-тест: нет входа доз/вывода доз; коэффициент имеет тег |
| P1 | Время сессии / инвентарь по упражнению / gym profiles / travel | `durationMin = exercises.length*12+10` эвристика (`cycle-to-plan:1066`); `strength-sport-gym-profiles.engine.ts` есть, в генерацию как лимит не входит | опциональный `sessionDurationCapMin` → детерминированное ограничение упражнений/сетов; gym-profile/travel → `equipment` + per-exercise доступность (`SS_EX_META`/`replacementEquipment`), `needsSpecialty` фолбэк | эвристика времени не медицинская норма; пустой профиль = «без ограничений» как сейчас | тест: cap уменьшает объём детерминированно и не ломает минимумы; профиль зала меняет пул |
| P1/P2 | Соревновательные даты/ивенты/стратегии/сезон | `competitionDate`, `entryTotalKg`, `contest`, `contestStrategy`, `taperWeeks`; сезон 6 пресетов и год есть отдельно | единая сводка «Контест / Сезон / Год» в мастере (даты, ивенты, стратегия, пик, `attemptsFromForecast`), передача в план/источник; multi-peak — только через существующие `season-planner`/`ss-annual`, не новый формат | существующие движки `attempts`, `taper`, `season-planner:68-150,488`, `ss-annual:42-108`; без новых медицинских чисел | тест: даты/ивенты доходят до `plan.source`/rationale; сезонный пресет детерминирован |
| P1 | Питание/сон/восстановление/HRV | профиль → множители; `he_hrv_log` читается в builder (`:554-569`), worker shim | показывать множители и источник в «Почему»; зафиксировать снимок HRV в `inputSnapshot`/`plan.source`; worker=sync | `SS_WORKER_STORAGE_KEYS` ratchet — новый ключ только с тестом worker/sync | тест worker/sync байт-в-байт; «Почему» содержит множители |

### 4.3. Валидация и гейты пути B

- **Чек-лист «Готовность к сборке»** (`wizard-nav.ts:368-515`): ПМ (демо по ключам / полный / частичный / пустой; placeholder
  60/80/100/120), цикл (заблокирован/ок), даты (`start > competitionDate` → warn), стронг-контест (инфо). Autofix —
  `applySSReadinessFix` (`clear_cycle`, `clear_competition_date`, `:179-193`), только честные сбросы, без выдуманных ПМ/контеста.
  Расширение (TP-B-09): строки гейтов профиля (жёсткие травмы/исключения/подвижность/оборудование/болгарский), «ПЭД-факты профиля»,
  «лабораторный множитель — нет данных», «дневная боль/чек-ин не заполнены».
- **Демо-ПМ и placeholder**: `SS_DEMO_WORKMAX_SEEDS` (`:220-229`), `userWorkMaxKeys` (`:248-332`), `isSeededDemoWorkMax` (`:322-332`),
  `usedPlaceholderWorkMax` (`types:425-429`); демо-значения не выдаются за пользовательские; placeholder-веса всегда с warning
  (`cycle-to-plan:1280-1286`; `builder:1888`).
- **Лимиты**: `weeks` 2–16 (`builder:144-146`), `daysPerWeek` 2–6 (`:147-149`), `taperWeeks` 0–2 (`wizard-nav:235-240`),
  `volumeWavePct` 0–20 (`useWizard:147-150`), `mastersVolumePct` 0–20 (`builder:596`), женские проценты 0–20 (`ta-female:114,130`),
  `bodyweight` 20–300 / `age` 10–100 (`useWizard:177-178`), ПМ 0–1000 (`useWizard:91`), `cycle meta.weeks` 2–12.
- **Болгарский**: `bulgarianGate` (`selector:42-50`) + fail-closed (`cycle-to-plan:538-559`) + согласие; в пути B не применим
  (только если выбран цикл — тогда это путь A).
- **Safety**: боль/красные флаги → `scaleUpGateSS` (`safety-advisory:368`), closed-loop `buildClosedLoopAdvice`/`canScaleUp`
  (`closed-loop:92,175`); травмы — `gentleFactor`/`isHardInjurySS`; весогонка — `validateWeightCutProtocolSS` + `WEIGHT_CUT_DISCLAIMER`;
  женский/возраст/готовность новичка — `femaleScreen`/`femalePhasePlan`/`mastersInfo`/`assessBeginnerReadiness`; контест — `attempts`.
  Новые пороги не вводятся. `closed-loop` `canScaleUp=false` и предупреждения `buildWarnings` — гейт для следующего мезо
  (`mesocycle:43-59`).
- **Сводка перед сборкой (TP-B-09)**: «Что учтено» (ПМ и происхождение, профиль, даты/контест, ACWR-зона, оборудование,
  методика/делод/волна); «Чего не хватает» (незаполненные ПМ, нет даты старта/контеста, нет ПЭД-фактов, нет lab-данных, нет профиля
  травм — не блок, честная строка); «Что будет с предупреждением» (placeholder-ПМ, демо-ПМ, ACWR caution/dangerous, внезальная
  высокая, tariff/конфликты, faithful-предупреждения для цикла). Сводка строится чистым движком из `input` + гейтов и не обещает
  того, чего движок не делает.

### 4.4. UX-поток пути B

```
Старт → «Генерация по данным»
  ├─ Режим: Быстрый / Обычный / Про (пояснения — docs/TA-PLANNER-MODES-EXPLANATIONS-2026-12-21.md)
  │   + quick-start заготовки base/pro (wizard-nav.ts:551-595) — как «заполнить пример», не рекомендация
  ├─ Шаг 1 Параметры: спорт, цель, уровень, недели, дни, ПМ (с происхождением demo/user), даты, оборудование, травмы/ограничения
  │    (Б: только необходимое; О: + атлет/внешка/контест; П: + все поля §4.1 по группам, прогрессивное раскрытие)
  ├─ Шаги 2–4 (Атлет / Внешка / Сплит): параметры по режиму; сводка «Выбрана программа N / генерация по данным»
  ├─ Сводка «Что учтено / Чего не хватает / Что будет с предупреждением» → «Собрать план»
  ├─ Сборка: buildStrengthPlanAsync (worker + sync fallback, progress-статус) → finalizeStrengthSportPlan
  └─ План: блок «Почему» (rationale/бюджет/множители/авторегуляция/гарды/fallback)
       + plan.source = { path:'builder', origin:'builder', inputSnapshotHash, … }
       + кнопка «Подобрать готовую программу вместо генерации» → каталог с текущими фильтрами
         (mode, level, weeks, days, equipment, goal/period); возврат сохраняет введённые параметры
```

- Прогрессивное раскрытие: в «Быстром» скрыты/свёрнуты поля Про; в «Обычном» — базовая методика/волна/делод/контест; в «Про» —
  ACWR/дневник (авто), VBT (legacy, только чтение старых планов), ПЭД-факты профиля, лабораторный множитель (после TP-B-06),
  женский модуль, `rpeCap`/хват/`blockModel`/`openerSingles`, медли, сезон/год. Скрытие не отменяет гейты безопасности.
- При сборке движок пишет `plan.source` (TP-C-01) и `inputSnapshotHash`; worker/sync дают одинаковый план.
- «Подобрать готовую программу вместо генерации» — мост в путь A через `filterProgramCatalog` с предзаполненными фильтрами
  (TP-B-10), без потери введённого профиля.

### 4.5. Параметры, определяющие качество и персонализацию

1. **Детерминированный выбор упражнений из пула** (TP-B-04). Кандидаты: `POOL_BY_TAG[tag]` → `filterPool` (оборудование,
   `excludedExercises`, `mobilityRestrictions`, `avoidAxialLoad`, `allowExotic`/уровень, `bodyweightCapability`) + контест-ивенты
   стронга. Ранжирование `selectExercisesForSlot(slot, pool, context)` — прозрачная сумма детерминированных компонентов:
   (a) совпадение с контест-ивентом (приоритет event_day/medley 2+1 сохраняется, `builder:820-879`);
   (b) покрытие `weakPoints`/`focus` (как `weakMultFor`/`volumeMultForExercise`);
   (c) история из журнала: частота/давность по валидным work sets (нет истории — нейтрально);
   (d) `favoriteExercises` — tie-break;
   (e) разнообразие ролей/семейств (семантика `selectDiverse`);
   (f) травма `gentle` снижает приоритет при равенстве, но не выбирает противопоказанное.
   Tie-break — стабильный порядок id в `POOL_BY_TAG`/каталоге (не RNG). На каждый слот — запись `decisionTrace`
   (`{slot, tag, chosenId, score, reasons[], rejected[]}`) в опциональном поле плана или в `rationale`-сводке; выбор объясним и
   воспроизводим. Тесты: одинаковый вход+история → одинаковый выбор; история меняет выбор детерминированно; исключённое/недоступное
   никогда не выбрано; пул меньше `total` → добор без падения; контест-переноски/камни не вытесняются.
2. **Частота/объём от уровня/бюджета** (TP-C-04): единый источник бюджета и лимитов (`computeBudget` vs дубль `ssWeeklyBudget`
   в `cycle-to-plan:199-233`, дубли `orderByMethod`/VBT/`weakMultFor` — свести в один shared-модуль с parity-тестами builder ↔ cycle).
   Множители (PED/питание/восстановление/lab) показываются в «Почему» с источником/тегом.
3. **Прогрессия от факта**: кросс-мезо прогрессия (`mesocycle:33-76`) — только при отсутствии перегруза (`buildWarnings > 4`,
   ACWR dangerous, taper-fail), иначе «без прогрессии»; e1RM/история — advisory (TP-B-05), не автозамена ПМ; RIR/RPE не выдумываются.

### 4.6. Задачи пути B (`TP-B-*`), критерии приёмки, проверки

| ID | P | Задача | Файлы (новые / правки) | Критерий приёмки / проверка |
|---|---|---|---|---|
| TP-B-01 | P0 | Схема параметров/UI: `StrengthSportInput`-метаданные (группа, тип, диапазон, дефолт, источник, влияние, режим Б/О/П), прогрессивное раскрытие, валидация; явно объявить `volumeWaveByLift` | новый `strength-sport-params-schema.ts`; `StrengthSportConstructor.tsx` (группы шагов); `strength-sport.types.ts`; тест | все 82 поля + `volumeWaveByLift` присутствуют в схеме (ratchet-тест 82); Б/О/П фильтруют поля; валидация диапазонов; UI-тест |
| TP-B-02 | P0 | Подключить/убрать мёртвые поля UI: `favoriteExercises`, `excludedExercises`, `allowExotic`, `avoidAxialLoad`, `bodyweightCapability`, `tireFixedMass`; `useContestTaper` — удалить/deprecated; `cardioSuggested` — решить (подавляет подсказку) или убрать; `wlCategoryKg` — влияет на попытки/категорию или помечен снимком | `StrengthSportConstructor.tsx` (input), `strength-sport-pool.engine.ts`/`builder`/`cycle-to-plan` (где нужно), `strength-sport.types.ts`; тест | каждый из списка имеет явный статус в тесте: «влияет» или «удалён/deprecated»; `excluded` никогда не попадает в план; `favorite` учитывается; `test:ta` |
| TP-B-03 | P0 | Safety/готовность в build path: `readiness`-снимок (боль/флаги/чек-ин) → гейт и `autoDeloadEffective` в движке; `closed-loop`/`canScaleUp`; убрать зависимость от UI-обхода `checkinDeload` | `strength-sport-builder.engine.ts` / `strength-sport-ss-cycle-to-plan.engine.ts` (единый preflight), `strength-sport-planner-pro.engine.ts`, `StrengthSportConstructor.tsx`; тест | score ≤2 → делод в движке; красный флаг → блок/warn; faithful тоже; пустой ввод → честное предупреждение; UI-тест |
| TP-B-04 | P0 | Персонализация выбора упражнений: `selectExercisesForSlot` + `decisionTrace`, история/предпочтения/инвентарь/исключения/контест | новый `strength-sport-exercise-selection.engine.ts`; `strength-sport-builder.engine.ts`; тест | детерминизм; контест-приоритет; исключённое не выбрано; `decisionTrace` заполнен; parity по числу упражнений/день (4–5) |
| TP-B-05 | P1 | e1RM/история из журнала: advisory-подсказка ПМ «из журнала» (с подтверждением), `pm-calibration`, прогрессия; выбор упражнений по истории | новый/расширение `strength-sport-pm-calibration`/`runner-history`; UI-подсказка в `StrengthSportConstructor.tsx`; тест | e1RM только по валидным work sets; `workMax` без подтверждения не меняется; пустой журнал → нейтрально |
| TP-B-06 | P1 | `labMrvMultiplier` из проверенного источника: вход lab-факта → множитель, иначе 1 и «нет данных»; показ в «Почему» | `strength-sport-builder.engine.ts`/`cycle-to-plan` (уже читают), новый адаптер/`StrengthSportConstructor.tsx`; тест | нет источника → 1; валидный вход → множитель и объяснение; honesty-тест |
| TP-B-07 | P1 | ПЭД-контекст без доз: `peds` из профиля; `pedDoses`/`courseIntensity` — не UI или явно deprecated; объяснение `mrvMult` с тегом; согласование с `TA-PLANNER-PED-LAYER-2026-12-21.md` | `strength-sport-ped-adaptation.ts` (комментарии/теги), `StrengthSportConstructor.tsx`, тест | дозы не запрашиваются/не выводятся; коэффициент имеет тег «эвристика/источник»; тест отсутствия доз |
| TP-B-08 | P1 | Время сессии / gym profile / travel: `sessionDurationCapMin`, доступность по упражнению, `needsSpecialty` фолбэк | `strength-sport-builder.engine.ts`, `strength-sport-gym-profiles.engine.ts`, `StrengthSportConstructor.tsx`; тест | cap уменьшает объём детерминированно, минимумы сохранены; профиль зала меняет пул; без нового медчисла |
| TP-B-09 | P1 | Сводка «Что учтено / Чего не хватает / Что будет с предупреждением» + расширение readiness-чек-листа (гейты профиля, lab, ПЭД, боль) | `strength-sport-wizard-nav.ts`, новый pure-движок сводки, `StrengthSportConstructor.tsx`; тест | сводка совпадает с фактическими предупреждениями плана; autofix только честный (`clear_cycle`/`clear_competition_date`); UI-тест |
| TP-B-10 | P1 | Кнопка «Подобрать готовую программу вместо генерации»: мост в каталог с текущими фильтрами, возврат без потери параметров | `StrengthSportConstructor.tsx`, `strength-sport-program-catalog.engine.ts`; тест | фильтры каталога = параметры мастера; состояние мастера сохранено; UI-тест |
| TP-B-11 | P2 | Соревнование/сезон/год в сводке мастера: даты, ивенты, стратегия, сезонный пресет/год — через существующие `season-planner`/`ss-annual` | `StrengthSportConstructor.tsx`/`strength-sport-season-planner.engine.ts` (адаптер); тест | сводка и rationale не обещают неподдержанного; сезон/год детерминированы |
| TP-B-12 | P2 | Показ множителей питания/восстановления/HRV в «Почему» + фиксация HRV-снимка в источнике; worker/sync parity | `strength-sport-builder.engine.ts`, `strength-sport-build-worker-handler.ts`, UI; тест | worker = sync байт-в-байт; «Почему» содержит множители и источник |

Проверки пути B: `npm run type-check`; `npm run test:ta`; `npm run test:ui` (при UI вне `test:ta`); `npm run verify:apk-design`;
e2e (TP-C-07); визуал 390×844/1440×900; ratchet-тест 82 полей; worker/sync parity.

## 5. Общая модель и совместимость путей

### 5.1. `plan.source` и `inputSnapshot`

Новое опциональное поле `source?: StrengthSportPlanSource` в `StrengthSportPlan` (`strength-sport.types.ts:400-475`), только
JSON-сериализуемые примитивы/массивы; существующий `inputSnapshot` остаётся как есть. Контракт (новый
`strength-sport-plan-source.engine.ts`):

```
StrengthSportPlanSource = {
  path: 'catalog' | 'builder';
  origin: 'template' | 'adapted' | 'builder';
  programId?: string;            // id каталога, напр. 'ss:ss-ta-general-8'
  programTitle?: string;
  programVersion?: string;       // версия записи каталога (константа схемы + contentHash шаблона)
  mode?: 'faithful' | 'adapt';   // только путь A
  provenance?: { sourceLine: string; sourceStatus: 'explicit' | 'not_stated'; sourceKind?: string;
                 sourceRef?: string; verifiedAt?: string };
  adaptations?: Array<{ kind: 'safety_swap' | 'exclusion_swap' | 'mobility_swap' | 'equipment_fallback'
                       | 'ui_weakpoint' | 'diagnostic_gate' | 'template_adapt'; fromId?: string; toId?: string;
                       reason?: string }>;
  engineGenerated?: string[];    // ['deload_scale','warmup','rest','tempo','date_taper','outer_taper',
                                 //  'template_deload','mock_week','gentle_injury','equipment_fallback',
                                 //  'female_coeff','contest_progression','tm_factor'] — для faithful-оговорки
  inputSnapshotHash: string;     // детерминированный хэш канонизированного входа (без planId/времени/workMode)
  generatedBy?: 'worker' | 'sync';
}
```

- `inputSnapshotHash`: каноническая JSON-сериализация входа (сортировка ключей, отброс `undefined`, без `plan.id`, времени и UI-only `workMode` — `workMode` не входит в hash/id и не влияет на контент,
  `previousPlanId` — уточняется тестом) → короткий стабильный хэш (напр. FNV-1a base36; не security). Одинаковый вход → одинаковый
  хэш; worker и sync → одинаковый. Используется для provenance/идемпотентности/дедупликации, не для контента.
- `plan.id`: TP-C-01 переводит оба билдера на детерминированный контракт: `opts.planId?` (для внешних вызовов) либо
  `ss_<path>_<inputSnapshotHash>` с суффиксом производной (`duplicate`/`replan`/`mesocycle`) — без `Date.now()`/`Math.random()` в
  build path. ID не считается контентом (тесты сравнивают план без id), но становится воспроизводимым; старые сохранённые планы
  с произвольным id читаются как раньше.
- `source` отсутствует у legacy-планов → `undefined`; UI/экспорт пишут «Происхождение не записано (старый план)». Миграции
  опциональны: `migratePlan`/`importPlanJson` сохраняют `source`, если он есть, и валидируют форму (неизвестные поля
  игнорируются/сохраняются как JSON-совместимые); `importPlanCsv` читает 16 колонок и даёт `source = undefined` (CSV не меняется,
  см. §5.2).

### 5.2. Происхождение в экспорте и производных операциях

- **JSON**: `exportPlanJson` (`plan-io:284`), `importPlanJson` (`:558`) — `source` сериализуется/читается; roundtrip JSON сохраняет `source`.
  **CSV (решение лида 21.12):** `exportPlanCsv` (`plan-io:619`) / `importPlanCsv` (`:729`) и экспортный CSV (`strength-sport-export.ts:161-205`) остаются
  **16-колоночным байт-в-байт** (golden-тесты, обратная совместимость); provenance в CSV-колонки не добавляется, `importPlanCsv` даёт
  `source = undefined` + честная подпись «происхождение не записано»; legacy CSV без новых колонок импортируется как раньше.
- **Печать/HTML/отчёт**: `buildStrengthSportReport` (`finalize:1390-1393`), `buildStrengthPrintHtml`, `buildStrengthTelegramUrl`,
  дайджест (`strength-sport-export.ts`; `StrengthExportActions.tsx:11-20`) — блок «Происхождение»: программа/источник/режим/
  «что адаптировано»/«что сгенерировано движком»/дисклеймер.
- **XLSX** (`buildStrengthXlsxHtml`/`buildStrengthXlsxBuffer`, `strength-sport-export.ts:593,646`) — лист/строка «Происхождение».
- **ICS** (`buildStrengthIcs`, `strength-sport-export.ts:867`; `StrengthExportActions.tsx:17`) — в `DESCRIPTION`/категорию события
  (кратко: программа/режим; без раздувания).
- **Производные операции**: `duplicateWeekInPlan`/`duplicateDayInPlan`/`copyExerciseToSession` (`strength-sport-plan-edit.engine.ts:1042,1145,1215`),
  `replanRemainder` (`strength-sport-replan.engine.ts:333`), `applyMesocycleProgression` (`strength-sport-mesocycle.ts:33-76`),
  библиотека (`strength-sport-storage.ts`) — сохраняют `source`, добавляя запись о производной (`origin/derivations: [{kind, note}]`
  или `source.derivedFrom`); `duplicate`/`replan` не переписывают источник программы на «builder». Инварианты весов/сетов/тоннажа не меняются.
- **Сравнение планов из разных путей**: `compareSSPlans` (`plan-library:363`) расширяется строками `source` (путь, программа,
  режим, происхождение, `origin`, число адаптаций) без изменения существующих полей; подпись «Сравнение параметров, не рекомендация»;
  UI библиотеки (`StrengthPlansLibraryCard.tsx:179`) показывает provenance-бейдж для каждой стороны.

### 5.3. Единые элементы

- **Библиотека «Мои планы»**: `StrengthPlansLibraryCard` остаётся менеджером до 20 сохранённых планов (`storage:136,213`),
  переносится в отдельную вкладку; API `onLoad`/`onDeleted` не меняется; планы из каталога и генерации хранятся одинаково
  (`source` опционален).
- **Единые фильтры/каталог**: `filterProgramCatalog` используется и в пути A, и в мосте из пути B («Подобрать готовую программу
  вместо генерации», TP-B-10); каталог не дублирует `CYCLES_GUIDE`.
- **Единые пояснения**: тексты гейтов/режимов/гардов — из одного места (catalog/gates engine + ссылка на
  `TA-PLANNER-MODES-EXPLANATIONS-2026-12-21.md`); причины `rankSSCycle`/`reasons` показываются как есть; «Почему» в плане —
  из `rationale` + `plan.source` + `protected/guards` без новых медицинских утверждений.
- **Единые safety-гейты**: общий `evaluateProfileForGates`/preflight для обоих билдеров; `faithful` не обходит hard-травмы,
  исключения, болгарский, весогонку-валидацию, возрастные/женские скрининги; `scaleUpGateSS`/closed-loop остаются plan-view safety
  и учитываются в TP-B-03.
- **Единый `finalize`**: `finalizeStrengthSportPlan` один для обоих путей; `faithfulCycle` отключает капы/MRV/инъекции
  (`finalize:99-104`); после финализации допустимы только явные UI-коррекции (`weakPoints`, `diagnosticLevel`), которые
  записываются в `plan.source.adaptations` и меняют `origin` на `adapted` (TP-C-04). Инъекции `plate_pinch`/`dead_hang`
  (`finalize:855-875`) получают мету/инструкции в `SS_EX_META`/`WHY` или честно помечаются generic; `sandbag_carry`-инъекция
  «Чемоданная переноска» 32 кг (`finalize:1144-1163`) — в `plan.source` как `ui_weakpoint`/`engineGenerated` с пояснением веса
  (не выдавать за упражнение пользователя).

## 6. Наполнение «не хуже BB-Auto» в контексте двух путей

| PAR (аудит 2026-12-21) | Разрыв (факт) | Кто закрывает из двух путей | Честное исключение / условие |
|---|---|---|---|
| PAR-1 · P1 · Библиотека | 32 SS-цикла vs 56 BB-циклов направления bodybuilding (52 файла `cycle-bb*`; `LMS_CYCLES` 141: bodybuilding 56, powerlifting 59, bench 20, deadlift_bench 5, armwrestling 1); 17 сплитов vs 31 | Путь A: каталог делает 32 цикла видимыми/фильтруемыми/с provenance, закрывает «спрятанность» и даёт единый вход; путь B: схема параметров и персонализация поднимают качество генерации; PL/BB — read-only витрина `external-lms` (решение лида) с fallback empty-state | PL/BB не выдумываются: read-only витрина существующих LMS-шаблонов без запуска SS-билдером, provenance «как в источнике», иначе — «нет данных до авторских шаблонов с источником»; +15–20 программ/сплитов — только из проверяемых источников (авторские шаблоны с источником) |
| PAR-2 · P1 · Exercise Lab | `biomech` 31/99, `targetMuscle` 22/99 vs BB 64/26/127 | Оба пути используют карточки Lab; каталог показывает технику/биомеханику из существующих полей без дублей | Заполнение остатка — W2D (маппинг через `EXERCISE_ID_MAPPING`/ключи, перенос записей с источником; нет записи → `null` и честно); не выдумывать |
| PAR-3 · P1 · PED | 98 строк vs 4 движка / 1 131 стр. | Путь B: ПЭД-контекст из профиля (`peds`) без доз, объяснение `mrvMult = 1.00`, тег «эвристика/источник»; путь A: предупреждения/гейты без доз | W1A/W6 и `TA-PLANNER-PED-LAYER-2026-12-21.md`; дозы не вводятся/не выводятся; числа BB не копируются |
| PAR-4 · P2 · Тесты | 204/104 vs 340/400 | Оба пути: по тесту на каждый экран/фильтр/правило + e2e двух путей (TP-C-07), ratchet 82 полей/32 циклов | Не гнаться за абсолютом; критерий достаточности — каждая новая фича покрыта (UI+engine+a11y/APK-контролы) |
| PAR-5 · P2 · Визуал | Нет аналогов taper curve/fitness-fatigue/сравнения вариантов в карточках | Путь A: полоса фаз/превью/сравнение 2–3; путь B: «Почему»/множители; общие графики — из существующих `taper`/`volumeAudit`/`forecast`/`compareSSPlans` | Новые графики только на данных движков; `svg role="img"` + текстовая альтернатива; без новых чисел (TP-C-08) |
| PAR-6 · P2 · Методики/пояснения | 9 методик BB vs 9 строк SS + 36 пунктов | Путь B: схема параметров + «Почему»; путь A: faithful/adapt оговорка; TP-C-05 | Каждое пояснение — с источником/тегом; «нет источника — нет числа» |
| PAR-7 · P3 · Каталог упражнений | 99 vs 593 (домен) | Оба пути работают с 99 SS-id без раздувания | Решение (закрыто 2026-12-22): **101 SS-id (99 + `plate_pinch`/`dead_hang`) — ядро**; +20–40 аксессуаров не добавлялись — только с полным контентом (`SS_EX_META` + `SS_TECHNIQUE` + `WHY` + инструкции/каталог/Lab-алиасы) и обновлением guard-счётчиков, иначе не добавлять (`docs/TA-PLANNER-RESIDUALS-CLOSURE-2026-12-22.md` §2) |
| PAR-8 · P3 · Доки | Устаревшие числа в 3 доках | TP-C-14: баннеры/строки «историческое на дату» | Исторические таблицы не переписывать; сверка verifier |

Честные исключения домена: армрестлинг (1 шаблон `armwrestling` в LMS) вне SS-каталога; event-единицы стронга не входят в
силовой тоннаж/e1RM/PR (единая политика волны 22); никаких новых медицинских констант, доз, авторов, URL, PMID без источника.

## 7. Дорожная карта и волны

> **Синхронизация с каноном (21.12.2026).** Каноническая очередь исполнения — волны W1–W9 в `docs/TA-PLANNER-TOP-PLAN-2026-12-21.md`
> (она задаёт владельцев общих файлов и приоритеты); таблицы ниже — исходная раскладка по потокам A–E (D/E — смысловые потоки:
> Lab/PED/методики и тесты/доки; в W1–W9 они распределены: C-1/C-2 → W1C, Lab/альтернативы → W2D, пояснения/методики → W3B/W5,
> ПЭД → W1A/W6, тесты/доки → W9). При расхождении приоритет у TOP-PLAN.

Волны согласованы по смыслу с аудитом PAR (A — каталог/библиотека, B — генерация/параметры, C — общая модель/экспорт/визуал/e2e,
D — Lab/PED/методики, E — тесты/доки/закрытие) и сводятся лидом с `TA-PLANNER-TOP-PLAN-2026-12-21.md`. Внутри волны новые файлы
параллельны; общие файлы (`StrengthSportConstructor.tsx`, `strength-sport.types.ts`, `strength-sport-builder.engine.ts`,
`strength-sport-ss-cycle-to-plan.engine.ts`, `strength-sport-finalize.engine.ts`, `strength-sport-wizard-nav.ts`, `ci.yml`,
`e2e/ta-planner-smoke.mjs`) имеет право править только один владелец волны (последовательные волны для общих файлов).

| Волна | ID | P | Суть | Файлы (disjoint) | Acceptance / проверки |
|---|---|---|---|---|---|
| A | TP-A-01 | P0 | Движок каталога (32 SS, provenance, preview, фильтры) | новый `strength-sport-program-catalog.engine.ts` + тест | ratchet 32/26/6/13/19; immutability; `test:ta` |
| A | TP-A-02 | P0 | Гейты профиля/замены (`blocked`/`requires_adaptation`) | новый `strength-sport-program-gates.engine.ts` + тест | hard injury/exclusion без замены → blocked; swaps; `test:ta` |
| A | TP-A-03 | P0 | Preflight fail-closed + `adaptSSCycleTemplateForProfile` | `strength-sport-ss-cycle-to-plan.engine.ts`; gates-движок; тест | throw на сыром противопоказанном; adapted → `origin:'adapted'` |
| A | TP-A-04 | P0 | UI каталога + перенос селекта/гида/библиотеки | новые 3 `.tsx`; `StrengthSportConstructor.tsx`; `StrengthCyclesGuideCard.tsx`/`StrengthPlansLibraryCard.tsx` | kit/44px/a11y/lazyBody; 390/1440 overflow 0; `ss-apk-controls`; `test:ta` + `verify:apk-design` |
| A | TP-A-05 | P1 | faithful/adapt в каталоге + оговорка + UI-коррекции | `StrengthProgramCatalogScreen.tsx`, `StrengthProgramCard.tsx`, `StrengthSportConstructor.tsx` | нет незаписанных инъекций в faithful; UI-тесты |
| A | TP-A-06 | P1 | Provenance-бейджи/сноски, 6 not_stated, 13 inferred, фильтр | карточка/экран каталога; движок каталога | честные тексты; фильтр; UI-тест |
| A | TP-A-07 | P1 | PL/BB политика: read-only витрина `external-lms` (решение лида) + fallback empty-state | движок каталога; экран каталога; тест | нет выдуманных карточек; нет CTA «Собрать» для LMS; пометка «внешний шаблон LMS, не адаптирован под SS-движок» |
| A | TP-A-10 | P2 | Сравнение 2–3 программ (facts only) | `strength-sport-cycles-guide.engine.ts`/адаптер; `StrengthProgramCompare.tsx` | 2-way контракт цел; 3-way; «не рекомендация» |
| A | TP-A-08 | P2 | Год/сезон из каталога (`plan.source` блоков, фильтр сезона) | `strength-sport-ss-annual.engine.ts`; каталог-движок | source в каждом блоке; детерминизм |
| A | TP-A-09 | P3 | Закрытие 6 not_stated/13 inferred (источник или явная пометка) | `strength-sport-cycles-guide.engine.ts`; шапки `ss-*.ts`; доки | ratchet статусов; без выдумывания |
| B | TP-B-01 | P0 | Схема 82 параметров + режимы Б/О/П + валидация | новый `strength-sport-params-schema.ts`; `StrengthSportConstructor.tsx`; `strength-sport.types.ts` | ratchet 82 (+`volumeWaveByLift`); UI-тест |
| B | TP-B-02 | P0 | Подключить/убрать мёртвые поля UI | `StrengthSportConstructor.tsx`; `pool`/`builder`/`cycle-to-plan`; `types` | статус каждого поля в тесте; `test:ta` |
| B | TP-B-03 | P0 | Safety/чек-ин/боль в build path (не UI-обход) | `builder`, `cycle-to-plan`, `planner-pro`, `Constructor` | score ≤2 → делод в движке; флаг → блок; faithful тоже |
| B | TP-B-04 | P0 | Персонализация выбора упражнений + `decisionTrace` | новый `strength-sport-exercise-selection.engine.ts`; `builder` | детерминизм; контест-приоритет; excluded не выбран |
| B | TP-B-05 | P1 | e1RM/история из журнала (advisory, подтверждение) | `pm-calibration`/`runner-history`; UI | только валидные work sets; ПМ без подтверждения не меняется |
| B | TP-B-06 | P1 | `labMrvMultiplier` из проверенного источника | `builder`/`cycle-to-plan` (чтение уже есть); адаптер/UI | нет источника → 1; honesty |
| B | TP-B-07 | P1 | ПЭД-контекст без доз + теги | `strength-sport-ped-adaptation.ts`; `Constructor`; тест | дозы не запрашиваются/не выводятся; тег |
| B | TP-B-08 | P1 | Время сессии / gym profile / travel | `builder`, `gym-profiles`, `Constructor` | cap детерминирован; пул по залу; без нового медчисла |
| B | TP-B-09 | P1 | Сводка «учтено/не хватает/предупреждение» + readiness | `wizard-nav`, новый движок сводки, `Constructor` | сводка = фактические warnings; UI-тест |
| B | TP-B-10 | P1 | Мост «Подобрать готовую программу вместо генерации» | `Constructor`, каталог-движок | фильтры = параметрам; состояние сохранено |
| B | TP-B-11 | P2 | Соревнование/сезон/год в сводке (существующие движки) | `Constructor`/`season-planner` адаптер | без неподдержанных обещаний |
| B | TP-B-12 | P2 | Множители питания/восстановления/HRV в «Почему» + HRV-снимок | `builder`, `build-worker-handler`, UI | worker = sync; «Почему» с источником |
| C | TP-C-01 | P0 | `plan.source` + `inputSnapshotHash` + детерминированный `plan.id` (оба билдера; опц. worker `kind:'cycle'`) | новый `strength-sport-plan-source.engine.ts`; `types`; `builder`; `cycle-to-plan`; `build-worker-handler`/`build-async` | source в обоих путях; нет RNG/Date.now в build path; worker=sync; тесты |
| C | TP-C-02 | P0 | Provenance в JSON/печать/XLSX/ICS/Telegram + миграция legacy → undefined; **CSV 16 колонок не меняется** (импорт CSV → `source=undefined`); производные (дубль/копия/replan/мезо) сохраняют source | `plan-io`, `export`, `finalize` (report), `plan-edit`, `replan`, `mesocycle`, `storage`; UI экспорта | roundtrip JSON/ICS/печать; CSV golden 16 колонок байт-в-байт; legacy без source; экспорт содержит provenance; тесты |
| C | TP-C-03 | P0 | Сравнение планов из разных путей + provenance в библиотеке | `strength-sport-plan-library.engine.ts`; `StrengthPlansLibraryCard.tsx`; тест | пути/программа/режим в сравнении; старые поля не изменены; UI-тест |
| C | TP-C-04 | P1 | Единые safety/финал: shared-модуль бюджета/гардов (убрать дубли builder↔cycle), faithful-инъекции только явные с записью; мета `plate_pinch`/`dead_hang`/`sandbag_carry` | новый `strength-sport-shared-guards.engine.ts`; `builder`; `cycle-to-plan`; `finalize`; `pool` | parity-тесты бюджет/гарды; `origin:'adapted'` при UI-коррекциях; `test:ta` |
| C | TP-C-05 | P1 | Единые пояснения/«Почему» (ссылка на modes-explanations; блок source в PlanView) | новый компонент/`StrengthUI`; `StrengthSportPlanView.tsx`; движок текстов | тексты из одного источника; «Почему» совпадает с rationale; UI-тест |
| C | TP-C-06 | P1 | «Мои планы» — отдельная вкладка (библиотека без смены API) + provenance-бейджи | `StrengthSportConstructor.tsx` (вход), `StrengthPlansLibraryCard.tsx` | загрузка/удаление/сравнение работают; ссылка из экспорта; UI-тест |
| C | TP-C-07 | P1 | e2e двух путей: каталог→adapt→faithful/adapt→source; генерация→сводка→source; мост; 390×844/1440×900 | `e2e/ta-planner-smoke.mjs`; `.github/workflows/ci.yml` (CI-шаг) | 0 page/React errors, overflow 0; оба пути и мост; CI-шаг дополнен |
| C | TP-C-08 | P2 | Визуальные карточки (полоса фаз/сравнение/кривая объёма из существующих движков) | `StrengthProgramCard.tsx`/`StrengthProgramCompare.tsx`/`StrengthSportPlanView.tsx` | данные только из движков; svg role=img + текст; 390/1440; тест |
| C | TP-C-09 | P2 | Ratchet/CI: счётчики каталога (32/26/6/13/19), 82 поля, новые тест-файлы в CI-шаг | тесты; `ci.yml` | guard падает при дрейфе; отчёт со счётчиками |
| C | TP-C-10 | P1 | Экспорт `source` в печать/дайджест/Telegram (HTML) и подпись «происхождение не записано» для legacy | `strength-sport-export.ts`; `finalize` report; UI | legacy-подпись; source в HTML/дайджесте; тест |
| C | TP-C-11 | P2 | PAR-3/6: honesty-теги коэффициентов/методик и объяснения `mrvMult`/гардов (совместно с PED-LAYER) | `strength-sport-ped-adaptation.ts`, guide/тексты, тесты | каждый коэффициент/порог с тегом/источником или «эвристика приложения»; тест |
| C | TP-C-12 | P2 | PAR-2: Exercise Lab — добить `biomech`/`targetMuscle` для SS-id через существующие маппинги/БД; остаток `null` честно | `strength-sport-exercise-instructions.engine.ts`; data-БД (по согласованию); тест | покрытие ≥99/99 или документированный остаток; UI-карточка; `test:ta` |
| C | TP-C-13 | P3 | PAR-7: решение по каталогу 99 vs 593 — 99 ядро; расширение только с полным контентом | решение в доке; при расширении — `pool`/`WHY`/`SS_TECHNIQUE`/тесты | без «пустых» id; тесты полноты |
| C | TP-C-14 | P3 | PAR-8: синхронизация устаревших чисел в доках (баннеры «историческое на дату») | `docs/TA-PLANNER-BB-AUTO-PARITY-2026-12.md`, `TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md`, `TA-PLANNER-BACKLOG-2026-12.md` | расхождений нет; исторические таблицы не переписаны |

**Риски/зависимости.** (1) `StrengthSportConstructor.tsx` (7 161 строка) — высокий риск конфликтов: новые экраны только в
отдельных файлах, правки конструктора минимальны и одним владельцем волны; большой рефакторинг — вне (T-3/волна 22). (2) Ratchet
хранилища `SS_WORKER_STORAGE_KEYS = ['he_hrv_log']` — любой новый localStorage-ключ в build path ломает worker/sync parity; новый
ключ только с тестом. (3) Guard `ss-apk-controls.test.ts` (59 маркеров) — новые `data-ss`/кнопки добавлять в матрицу. (4) `LMS_CYCLES`
глубоко заморожен (`deepFreezeCycleTemplates`, `lms-cycle-index:313`) — только чтение. (5) Детерминированный `plan.id` (TP-C-01) может
конфликтовать с тестами уникальности/сохранённых планов — миграция и тесты. (6) Faithful-семантика UI-инъекций — согласовать с
существующими UI-тестами конструктора (много сценариев рендера). (7) PAR-2/PAR-3 зависят от `TA-PLANNER-PED-LAYER-2026-12-21.md` и
`research`/`repo_lab` — без источника числа не вносятся. (8) e2e/CI-шаг: новые тесты увеличивают время CI; добавлять точечно.

**Осознанно вне.** Новые PL/BB/arm-программы без источника; новые сплиты сверх 17 без алгоритмического описания/источника; новые
медицинские числа/пороги; дозирование ПЭД; расширение Exercise Lab/каталога упражнений выдуманными записями; облако/LLM/wearable/
подписки (E-2…E-5 волны 22); i18n RU/EN (F-15); большой рефакторинг конструктора (T-3); новые форматы VBT (VBT убран из UI
2026-09-27, остаётся legacy-чтением).

## 8. Чек-лист приёмки и проверок

**Обязательные команды (для волн с кодом/UI):**
- `npm run type-check` → exit 0.
- `npm run test:ta` → все тесты зоны зелёные (308 файлов / 3792 теста на базе; счётчики растут с новыми файлами; обновить в отчёте волны).
- `npm run verify:apk-design` → `[check-apk-markers] OK: all APK design markers in place.` (при UI/APK-правках).
- `npm run test:ui` → при UI-правках вне `src/ui/screens/strength-sport` (или для проверки общего UI).
- `node e2e/ta-planner-smoke.mjs` (vite dev; в CI `E2E_USE_DIST=1 npm run e2e:ta-planner`, `.github/workflows/ci.yml:52`) → exit 0,
  0 page/React errors.
- Prettier по изменённым/новым файлам кода: `npx prettier --check <files>` (доки в `.prettierignore:7`, для них Prettier не требуется).
- `git diff --check` → 0 (без пробельных ошибок).
- Визуальный прогон 390×844 и 1440×900: каталог (фильтры/секции/карточка/сравнение/адаптация), шаг faithful/adapt, PlanView с
  provenance, «Мои планы», мастер пути B (сводка) — 0 overflow, 0 ошибок консоли, тапы ≥44px.
- `npm run verify:apk-ci` / `node scripts/check-apk-workflow.mjs` — если менялся `ci.yml`/маркеры.

**Функциональные гейты приёмки:**
1. На старте планировщика доступны оба пути: «Готовые программы» (каталог) и «Генерация по данным» (7 шагов); селект «Интернет-цикл»
   на шаге «Сплит» заменён сводкой; гид — вкладка каталога; библиотека — вкладка «Мои планы».
2. Каталог: 32 SS-цикла, фильтры/поиск/секции `fit`, превью, сравнение 2–3, provenance-блок; ratchet 32/26/6/13/19; 6 `not_stated`
   и 13 `inferred` честно помечены; PL/BB — только честный empty-state или read-only `external-lms` без запуска SS-билдера.
3. Гейты: hard injury/excluded/mobility без замены → `blocked` с причиной; с заменой → `requires_adaptation` + `swaps[]`;
   `faithful` не обходит safety (preflight fail-closed); `buildSSCyclePlan` болгарский fail-closed сохранён; UI не оставляет
   противопоказанное упражнение молча.
4. `plan.source` пишется в обоих путях (`path`, `origin`, `programId`/режим или `inputSnapshotHash`), переживает JSON/печать/XLSX/ICS/Telegram и производные; CSV 16 колонок не меняется (после импорта CSV `source=undefined` + честная подпись),
   печать/XLSX/ICS/дайджест, дубль/копию/replan/мезо, сравнение планов и библиотеку; legacy-планы → «происхождение не записано».
5. Build path детерминирован: нет `Math.random()`/`Date.now()` для контента/ID; worker = sync байт-в-байт; одинаковый вход →
   одинаковый `inputSnapshotHash`; RIR/RPE не выдумываются; e1RM/тоннаж — только по валидным work sets.
6. Все 82 поля `StrengthSportInput` (+`volumeWaveByLift`) имеют явный статус в схеме/ratchet-тесте: влияет / должно влиять (пробел
   с ID задачи) / не передаётся осознанно (legacy/PED-слой); мёртвые поля (`useContestTaper` и др.) удалены или deprecated с тестом.
7. Safety/готовность: `checkinScore`/дневная боль/красные флаги учитываются в build path (не UI-обходом); сводка «Что учтено /
   Чего не хватает / Что будет с предупреждением» совпадает с фактическими предупреждениями; autofix только `clear_cycle`/
   `clear_competition_date`.
8. UI: kit-контролы, `type="button"`, ≥44px, `role=status`/`aria-live`, `lazyBody`, без hostile-API; `ss-apk-controls.test.ts`
   обновлён; 390×844/1440×900 без overflow.
9. Честность: ни одного нового медицинского числа/PMID/URL/дозы/автора без источника; `explicit` ≠ «проверено»; PAR-2/PAR-3/PAR-7
   без выдуманных записей; `99` SS-id — ядро.
10. e2e расширен сценариями двух путей и моста «Подобрать готовую программу вместо генерации»; CI-шаг дополнен новыми тест-файлами
    (ratchet-счётчик файлов обновляется явно), отчёт волны фиксирует счётчики и логи.
