# ARM-планировщик v2 — отчёт о выполнении плана (2026-12-22)

> Дата: 22.12.2026 · Коммит: `5f425bc88` (`feat(arm): ARM planner v2 - input contract, 64 ready programs, 167 exercises, explanations, PED context, modes/UI, runtime, tests`)
> Объём: **71 файл** (9 документов плана в `docs/`, 1 e2e, 61 исходник/тест ARM). Чужие WIP-файлы не включены
> в коммит и не изменялись. Медицинские факты/дозы/пороги не добавлялись; новых доз/протоколов ПЭД нет.

## 1. Что реализовано (соответствие ARM-R01…R23)

### ARM-R01 / R02 / R20 — контракт входа, генерация v2, чистка
- `arm-input-registry.ts`: реестр **156 полей** (`ARM_BUILDER_INPUT_FIELDS`), статусы functional/context/meta,
  этап, режимы Fast/Standard/Pro, эффект и текст объяснения; **0 декоративных**; compile-time и runtime-проверка
  покрытия `ArmBuilderInput`.
- `arm-input-contract.ts`: `resolveArmInput`, валидация/клампы, provenance (`appliedRules/inputRefs/warnings/issues`),
  `gymProfileId → equipment`, авторасчёт WAF-класса из веса/пола, авто-сплит, единые дефолты режимов.
- `arm-volume-allocation.engine.ts`, `arm-schedule-solver.ts`, `arm-exercise-selector.engine.ts`,
  `arm-load-prescription.ts`: `volumeGoal/volumeRamp/volumeWave`, `maxSessionMinutes` (бюджет и подрезка
  сессий), `loadStrategy` (вкл. `mixed_weekly`), `deloadType/autoDeload`, `trainingYears`,
  `recoveryMultOverride`, `hrvBaselineMs/Z`, `soreness010`, `vbt`, `gymProfileId`, `loadIncrementKg`,
  `avoidAxialLoad/fewerCompound`, авто-подбор сплита (`rankArmSplits`), округление нагрузки, селектор-скоринг.
- `arm-builder.engine.ts`: новые входы подключены к реальным расчётам; исправлены `volumeLandmarks.status`
  (реальный `armVolumeStatus` вместо `'optimal'`), `gripAuto` (авто-волна доходит до Grip-RPE и
  `injectGripProtocol`), `daysPerWeek` (авто-сплит), `weightClass` (авторасчёт/объяснение), annual-пресеты
  сохранены, `ArmPlan` получил `generationMeta`, `ArmExercise.rationaleRefs`.
- `arm-finalize.engine.ts`: идемпотентная подрезка под `maxSessionMinutes` после всех проходов.
- Удалён временный долг: `arm-types.ts` расширен типами v2; дубли/устаревшие комментарии не расширялись.

### ARM-R03 / R04 / R08 — готовые программы (Путь A)
- `arm-ready-program.types.ts` + `arm-ready-programs/{armwrestling,armlifting,hybrid,special,index}.ts`:
  **64 полные программы** (28 AW, 22 armlifting, 8 hybrid, 6 special: female×2, masters 40+, return-to-load,
  home, travel), полная структура недель/дней/упражнений/сетов/RIR/нагрузки, provenance
  (`project_method`/`practice`/официальные правила), требования, противопоказания, adaptationRules.
- `arm-ready-program.engine.ts`: `compileArmReadyProgram` (`faithful`/`adapt`, workMax, level, planStartDate,
  targetWeeks, daysPerWeek, equipment/equipmentProfile, injuries, maxSessionMinutes), diff/warnings без тихих
  изменений, `filterReadyPrograms`, `readyProgramToPlanInput`; результат — валидный `ArmPlan` с volume-полями,
  `validation`, `planSnapshotId`.
- `arm-program-library-v2.tsx`: поиск/фильтры (дисциплина/цель/уровень/недели/оборудование/избранное),
  карточки, detail (полная структура по неделям), сравнение 2–4, adapt-форма (недели/дата/оборудование),
  «Собрать план» → PlanViewer; избранное/недавние в localStorage.

### ARM-R14 / R05 / R11 — каталог упражнений, инструкции, объяснения
- Каталог **167 упражнений** (`exercise-catalog-arm.ts` + `arm-exercise-expansion.ts`, +73 реалистичных
  ARM-упражнения: стили/техника, кисть/предплечье, пронация/супинация/cup/rising, плечо/спина/кор,
  имплементы RT/Axle/Hub/Block/Saxon/Pinch/Silver Bullet/CoC/Excalibur/FatGripz/Country Crush/Raptor).
- `arm-exercise-why.ts`: why-записи для всех 167; `arm-exercise-instructions.ts`: 100% покрытие инструкциями
  (setup/execution/breathing/cues/mistakes/safety/alternatives/rest/tempo/source/evidence).
- `arm-explanations.types.ts`, `arm-glossary.ts` (**74 термина**), `arm-rationale.engine.ts`:
  `buildArmExplanations`/`attachArmExplanations` — plan/mesocycle/week/session/exercise/term, `inputRefs`,
  `whyHere`, `how`, `substitution/risks/mistakes/cues`, evidence/sources без вымышленных PMID/DOI;
  `ArmPlan.explanations`, `ArmExercise.rationaleRefs`/`rationale` заполняются в режимах планировщика v2.
- `arm-plan-viewer-v2.tsx`: недельная полоса/фазы, сессии/упражнения, **WhySheet** (5 вкладок),
  объём/графики, **Heatmap v2** (доступная таблица), правка сетов с инвариантом sets===workSets, варианты/diff,
  запуск недели в runtime, экспорт-предпросмотр (MD/CSV/JSON).
- `arm-export.engine.ts`: объяснения/источники добавлены в Markdown-отчёт и печатный HTML.

### ARM-R06 / R12 — безопасный ПЭД/фарма-слой
- `arm-pharma-bridge.ts`: read-only сопоставление с `PHARMA_DB`/поддержкой, алиасы/эфиры, legacy-миграция
  `pedDoses` (test_e/tren_a/bold_u), `linkPharmaCourseSnapshot`, `buildArmPedContextFromPharma`.
- `arm-ped-context.engine.ts`: `ArmPedContext` (status none/declared/declined, ageGatePassed, phase
  off/on_course/cruise/trt/pct/unknown, вещества/классы, supportStack, labContext, femaleSafety, medicalFlags,
  sources), `applyArmPedContext` (никогда не обходит injury/pain/прочие гейты; none/declined/off/pct/unknown →
  буст ×1.00; on_course/cruise/trt + распознанные классы 18+ → только существующие дозы/эвристики),
  `armPedHonestyLine`, `armPedSafetyFlags`, `armPedSummaryRu`; источники WAF Anti-Doping/WADA, PMID 42881983,
  PMID 42823728. **Новых доз/порогов нет**; <18 гейт; женская безопасность через существующий модуль.
- `arm-builder.engine.ts`: контекст подключён к `adaptForPEDs` (только существующие эвристики), правила и
  дисклеймер попадают в rationale; legacy без контекста работает как раньше.
- `arm-ped-ui.tsx`: Standard-карточка (3 варианта, фаза, поиск вещества, без полей доз, дисклеймер) и
  PRO-консоль (предпросмотр влияния, applied rules, источники, очистка); UI-гейт <18.

### ARM-R10 / R09 / R18 — дизайн, режимы, потоки
- `arm-design-v2.css`: единый слой **Table Protocol** (токены через `--ad-*`/`--accent`, без raw hex,
  типографика ≥12px, цели ≥44px, safe-area, адаптив 320–1440, reduced-motion).
- `arm-ui-states.tsx`: ArmErrorBoundary, ArmNotice/Badge, ArmEmptyState, ArmLoading, ArmErrorState,
  ArmOfflinePill, ArmModeSwitch, ArmSheet (Esc/фон/фокус/aria-modal).
- `arm-planner-v2.tsx`: **ArmHome** (два пути, режим, «мой план», годовой план, словарь), **Быстрый**
  (6–10 полей, план сразу), **Обычный** (5 шагов, включая PED-карточку), **Про** (вкладки Данные/Генерация/
  ПЭД/Библиотека/Год/Экспорт/План), декомпозиция на отдельные компоненты, consent/ошибки/загрузка,
  сохранение плана (`he_arm_last_plan`), миграция (`migrateArmStorage`).
- `arm-planner-entry.tsx` + `TrainingScreen.tsx`: новый ARM-планировщик — точка входа; классический
  конструктор остаётся доступен кнопкой «Классический конструктор» (все прежние PRO-инструменты).
- `arm-advanced-cards.tsx`: единый профиль замеров (16 ключей, store + sync в bench), «Реальные веса»
  (recalibrate e1RM, diff/применение), MEV-калибровка v2 (3 сигнала), замена при плато.
- `arm-compat.ts`: ★-совместимость и `buildArmQuickStartInput` (Fast).

### ARM-R13 / R15 / R17 / R16 / R07 / R19 / R21 / R22 / R23
- `arm-annual-model.ts` + `arm-annual-timeline-v2.tsx`: годовой мультипик-таймлайн (фазы/блоки/пики/тейпер,
  даты от startDate, применение пиков).
- `arm-measurements.engine.ts` + `.store.ts`: единый профиль RT/Axle/Pinch/Hub/Block/Saxon/Silver Bullet/
  Excalibur/FatGripz/Country Crush/wrist/pron/cup/CoC/side/back; нормализация/слияние/bench-bridge.
- `arm-weight-recalibration.engine.ts`, `arm-mev-calibration-v2.engine.ts`, `arm-plateau-replace.engine.ts`:
  шаг реальных весов (Epley/hold, оценка), 3-сигнальная MEV-калибровка, подбор замены при плато.
- `arm-plan-runtime-bridge.ts`: payload `track:'arm'` (неделя/дни/упражнения/targetSets), запись в
  `he_pl_runtime` + `notifyPlRuntimeSaved` (календарь/плеер), `armRuntimeLogToFacts` (live-лог → факт).
- `arm-special-safety`/контент special-программ: female/masters/return/home/travel/новичок в каталоге; без
  BB-протоколов воды/натрия/диуретиков; PED-безопасность связана с R06/R12.
- `arm-feature-flags.ts`, `arm-storage-migrations.ts`: флаги (7 шт.) и идемпотентная миграция сохранённых
  планов/вариантов с сохранением данных.
- `e2e/arm-auto-smoke.mjs`: Playwright-сценарий Home→Library→Detail→Fast→Plan→WhySheet→Analysis→Export→PRO→PED
  (viewport 390×844, проверки overflow/error); PASS.

## 2. Проверки (фактические прогоны)

| Проверка | Команда | Результат |
|---|---|---|
| Type-check | `npm run type-check` (`tsc --noEmit`) | **EXIT=0** (после финальных правок; чужие WIP-ошибки ушли после обновления дерева) |
| Движок ARM (полный) | `node --max-old-space-size=4096 node_modules/vitest/vitest.mjs run src/engines/arm --pool=forks --poolOptions.forks.maxForks=1 --poolOptions.forks.minForks=1 --reporter=basic` | **179 files passed, 2547 tests passed, EXIT=0** (244 с) |
| ARM UI (полный набор: 88 ARM + macrocycle + runtime/planner) | тот же vitest по 95 файлам | **95 files passed, 849 tests passed, EXIT=0** (295 с) |
| Новые тесты (каталог/PED/объяснения/ready) | 9 файлов | **9 files / 106 tests passed** |
| V2 core + UI | 2 файла | **23 tests passed** (16 core + 7 UI) |
| APK markers | `npm run verify:apk-design` | **OK: all APK design markers in place** |
| Prettier | `npx prettier --check` (55+ файлов) | **All matched files use Prettier code style!** |
| Diff whitespace | `git diff --check` | **OK** |
| Build | `npm run build` | **EXIT=0**, built in 2m57s; bundle `arm-planner-entry-*.js` 694.80 kB (gzip 190.11 kB) |
| E2E | `node e2e/arm-auto-smoke.mjs` | **PASS** (home/library/detail/fast/plan/why/analysis/export/pro/ped; overflow 390×844 OK) |
| Git | commit `5f425bc88`, staged только ARM-файлы (71), чужие WIP не включены | **OK** |

## 3. Остаток / честные границы

1. **P3 (ARM-R24–R27)** — коуч/командный воркфлоу, расширенное видео/поза, OCR-импорт протоколов
   соревнований, облачный синк/бэкап — **не реализованы** (продуктовые решения/внешние доступы; в плане были
   помечены P3 и вынесены за W22–W33).
2. **Старые интерфейсы**: классический `ArmAutoConstructor` и диагностические хабы сохранены и доступны;
   они не переписаны полностью на новые v2-компоненты. Единый профиль замеров и новые карточки добавлены в
   v2-планировщик; старые хабы продолжают использовать собственные поля (дублирование ввода снижено, но не
   устранено полностью в legacy-хабах).
3. **Runtime**: запись `he_pl_runtime` (`track:'arm'`) + событие + преобразование live-лога в факты
   реализованы и покрыты тестами; отдельный новый live-логгер внутри существующего `SessionPlayer` не
   переписывался (используется существующий runtime-контур/календарь).
4. **Экспорт из нового UI**: экран экспорта показывает Markdown/CSV/JSON-предпросмотр с объяснениями и
   источниками; файловые операции/печать остаются через существующие средства (legacy-экспорт/устройство).
5. **Селектор v2**: модуль скоринга/ранжирования и ограничения (`avoidAxialLoad`, `fewerCompound`,
   `gymProfileId`, `maxSessionMinutes`) работают и протестированы; базовый выбор упражнений в builder остаётся
   существующим rule-based `pickExerciseForMuscle` (не заменён целиком на скоринг).
6. **Авторегуляция/closed-loop**: реализованы движки/карточки перекалибровки весов, MEV v2, замены на плато,
   преобразование лога в факты и replan-хуки; фоновый автономный цикл без действий пользователя не добавлялся
   (все применения — по явному нажатию/вызову).
7. **Внешние ограничения**: тип-чек и сборка зависят от состояния чужих WIP-файлов в общем рабочем дереве
   (на момент финальных прогонов они были зелёными); в коммит включены только ARM-файлы.

## 4. Следующий шаг

- При необходимости — отдельные волны по P3 (коуч-воркфлоу/видео/OCR/облако) и полная миграция legacy-хабов
  на единый профиль замеров/v2-кит; для релиза — `npm run verify:apk-design` + CI/APK workflow по `apk-release`.
