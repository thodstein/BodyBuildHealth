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

## 3. Остаток / честные границы (обновлено волной закрытия §5)

1. **P3 (ARM-R24–R27)** — закрыто локально-первым контуром (§5): коуч-воркспейс, заметки/видео в v2-планировщике,
   OCR/PDF-импорт протоколов, локальный бэкап/восстановление + явная синхронизация через общий `cloud-kv`.
   Серверной ролевой модели тренера/команд и отдельной таблицы планов нет — это внешний продуктовый контур.
2. **Старые интерфейсы**: `ArmAutoConstructor` и диагностические хабы сохранены; legacy-хабы теперь
   синхронизируют замеры с единым профилем `he_arm_measurements_v1` (seed пустых полей + запись непустых,
   с учётом `axleImpl`: `apollon→axleKg`, иначе `saxonKg`), но их UI не переписан на v2-кит полностью.
3. **Runtime**: запись `he_pl_runtime` (`track:'arm'`), алиасы под `SessionPlayer` (`restSec/notes/holdSec`,
   синтез `targetSets` при пустых `workSets`), и ARM live-лог в `SessionPlayer` (`track==='arm'`) — подходы
   пишутся в общий дневник через `workout-logger`, боль локтя/запястья — в `he_arm_live_pain_v1` под согласием ARM.
4. **Экспорт из нового UI**: реальные файлы/печать/Share/CSV/JSON/MD/ICS/XLSX через `core/apk-share` +
   safety-гейт `assertArmPlanExportable`; XLSX в v2 — через существующий `downloadArmXlsx` (бинарный `.xlsx`,
   HTML-`.xls` фолбэк).
5. **Селектор v2**: скоринг `scoreArmExerciseCandidate` встроен в `pickExerciseForMuscle` при `mode/path/
   fewerCompound/avoidAxialLoad`; legacy-входы без этих полей сохраняют прежний порядок выбора.
6. **Авторегуляция/closed-loop**: движок замкнутого цикла + карточка в `ArmPlanViewerV2` (применение ≤3
   корректировок следующей недели только по кнопке); фонового автономного цикла без действий пользователя нет.
7. **Внешние ограничения**: тип-чек и сборка зависят от состояния чужих WIP-файлов в общем рабочем дереве
   (на момент прогонов они были зелёными); в коммит включаются только ARM-файлы.

## 4. Следующий шаг

- Для релиза — `npm run verify:apk-design` + CI/APK workflow по `apk-release`; при развитии P3 — серверный
  коуч-контур (роли/команды) и слияние планов при конфликте вместо per-key LWW.

## 5. Волна закрытия остатков P3 + пункты 2–6 (2026-12-22, вечер)

**Новые движки/модули**
- `arm-closed-loop.engine.ts` — `evaluateArmClosedLoop` (факт дневника + чек-ины → ≤3 безопасных действий
  следующей недели, recovery-рекомендация без авто-изменений) и `applyArmClosedLoopDecision` (сохраняет
  инвариант `sets === workSets.length`, пишет rationale/`appliedRules: closedLoop`).
- `arm-coach-workspace.engine.ts` — локальный мульти-атлет коуч-воркспейс (`he_arm_coach_workspace_v1`):
  атлеты, привязка планов, сводка, экспорт/импорт JSON; лимиты и нормализация.
- `arm-backup.engine.ts` — бэкап только ARM-ключей (`he_arm_*` + `he_pl_runtime` для `track=arm`), лимиты
  8 МБ/250 записей, `parseArmBackup`, `restoreArmBackup` (merge/replace/dryRun, consent-флаги не удаляются).
- `arm-protocol-import.engine.ts` — разбор JSON/CSV/свободного текста/таблиц протоколов соревнований
  (попытка/вес/результат, «взял/не взял»), OCR/PDF-обёртка с явной пометкой «черновик — сверьте с оригиналом»;
  использует существующие `arm-result-import`/OCR/PDF пайплайн, ничего не сохраняет само.
- `arm-live-log.engine.ts` — live-лог ARM: подходы (вес/повторы/RIR/холд) → `workout-logger` (общий дневник,
  его читает `loadHubDiarySessions`), боль локтя/запястья → `he_arm_live_pain_v1` под согласием ARM.
- `arm-measurements-bridge.ts` — seed/sync между legacy-хабами и `he_arm_measurements_v1`, очистка ключей.

**Интеграция**
- `arm-builder.engine.ts`: v2-селектор в `pickExerciseForMuscle` (скоринг + `avoidAxialLoad`/`fewerCompound`),
  legacy-поведение без новых флагов не меняется; правило `selectorV2` в `generationMeta.appliedRules`.
- `arm-plan-runtime-bridge.ts`: алиасы `restSec/notes/holdSec` для `SessionPlayer`, синтез `targetSets` при
  пустых `workSets`.
- `ArmDiagnosticsHub.tsx`, `ArmliftingDiagnosticsHub.tsx`, `ArmGripCard.tsx`: seed пустых полей из профиля
  и запись непустых обратно (только при согласии, в существующих persist-путях; `pinch` в карточке хвата —
  секунды, в кг не пишется; `axleKg` в армлифтинге зависит от `axleImpl`).
- `SessionPlayer.tsx` + `ExecutionZone.tsx`: проп `track`, при `track==='arm'` — карточка `ArmLiveLogCard`.
- `arm-plan-viewer-v2.tsx`: вкладка «Заметки и видео» (`ArmAnnotationsPanel` + `ArmVideoTracker`), реальные
  экспорт/печать/Share/ICS с гейтом `assertArmPlanExportable`, карточка замкнутого цикла в «Объём и графики».
- `arm-planner-v2.tsx`: PRO-вкладки «Тренер», «Протокол», «Бэкап».
- `arm-v3-tools.tsx`: коуч-воркспейс, импорт протокола (текст/файл/OCR/PDF), бэкап/восстановление и явная
  кнопка синхронизации ARM-ключей через `cloud-kv` (без авторизации/сети честно сообщает, что синк включается
  после входа; ограничения per-key LWW/без медиа указаны в UI).
- `arm-consent.ts`: `he_arm_live_pain_v1` добавлен в `ARM_HEALTH_STORAGE_KEYS`; `he_arm_measurements_v1`
  классифицирован как силовые метрики (не health-ключ), store не гейтит consent — seed/sync вызываются
  экранами только внутри их consent-гейтов.
- **Правки по ревью**: бэкап не экспортирует/не восстанавливает маркер согласия и не пишет health-ключи без
  согласия (пустой `replace` отменяется, при ошибке записи — откат, в UI двухшаговое подтверждение замены);
  `axleKg` в обоих хабах маппится по `axleImpl` (`apollon→axleKg`, иначе `saxonKg`), seed только для чистого
  хаба, явная очистка поля удаляет ключ из профиля; `buildArmRuntimePayload` сдвигает `startDate` на
  `(week−1)*7`; импорт протоколов понимает запятая-CSV и `lb→кг`, «не удалось» не считается успехом,
  JSON-fallback берёт снаряд/дату из формы; live-лог: детерминированный `sessionId` (повторное сохранение
  мержится в ту же сессию), подходы с весом 0/холдом, строки привязаны к упражнению, боль мержится по полям,
  сводка обновляется сразу; closed-loop идемпотентен (подпись в `generationMeta.closedLoopSig`), инвариант
  `sets === workSets.length` защищён; экспорт MD/JSON учитывает заметки и выбранный формат; импорт
  платформенного журнала требует согласие и отключает повторную запись; импорт коуч-воркспейса — слияние
  без потери текущих данных; синк в облако не отправляет health-ключи без согласия; в v2-селекторе
  `erBoost`/`implementBias` остаются приоритетнее скоринга.

**Проверки волны**
| Проверка | Результат |
|---|---|
| `npm run type-check` | EXIT=0 |
| Движок ARM (полный, 3 чанка по 60 файлов; повтор после правок ревью) | **180 files / 2560 tests passed**, EXIT=0 |
| ARM UI (96 файлов: 95 прежних + `arm-v3-tools.test.tsx`; повтор после правок ревью) | **96 files / 855 tests passed**, EXIT=0 |
| Новые тесты волны | `arm-v3-residuals.test.ts` 13 tests + `arm-v3-tools.test.tsx` 6 tests passed |
| Дополнительно после ревью | SessionPlayer/execution/hub-print/export-MD/варианты/pl-runtime: 8 files / 161 tests passed |
| `npm run verify:apk-design` | OK: all APK design markers in place |
| `npx prettier --check` (ARM-файлы волны) | All matched files use Prettier code style |
| `npm run build` | EXIT=0 (55.12s); `arm-planner-entry-*.js` 744.22 kB (gzip 204.81 kB) |
| `node e2e/arm-auto-smoke.mjs` | PASS (home/library/detail/fast/plan/why/analysis/export/pro/ped) |
| Ревью/верификация | reviewer: findings закрыты (см. выше); verifier: PASS на финальном снимке |

## 6. Волна `/max` (23.12.2026, 03:30 Asia/Vladivostok)

**Доработки после чужих коммитов (TR-H1…H4, TA-волны, nutrition и др.)**
- `arm-plan-viewer-v2.tsx`: в экспорт v2 добавлен `Сохранить XLSX` — динамический `downloadArmXlsx` (APK-safe
  `saveBlobApk`/`saveTextFileApk`, бинарный `.xlsx` + HTML-`.xls` фолбэк, тот же safety-гейт экспорта).
- `arm-live-log.engine.ts`: live-лог теперь дозаписывает подходы в уже существующую ARM-сессию того же дня и
  фокуса (например, завершённую из `SessionPlayer`), а не создаёт дубль дневника; длительность/заметка
  существующей сессии сохраняются. Повторное сохранение своего `sessionId` по-прежнему идемпотентно.
  Обратный порядок: `absorbArmLiveLogIntoSession` в `SessionPlayer` (`track==='arm'`) перед завершением вливает
  ранее сохранённые live-лог подходы в сессию плеера, а `dropAbsorbedArmLiveSessions` удаляет поглощённые записи
  только после успешного сохранения (дубль дня исключён в обоих порядках).
- Тесты закрытия остатков: явная проверка «health-ключи из бэкапа не восстанавливаются без согласия»;
  слияние live-лога с существующей сессией `SessionPlayer` (оба порядка, PR-флаги, разные дни/фаза,
  переход через полночь, сбой очистки Storage); клик XLSX-экспорта и исходы `xls/false/throw` (mock
  `downloadArmXlsx`); blocked-план (кнопки экспорта disabled + причина); source-guard проводки `track==='arm'`
  в `SessionPlayer`/`ExecutionZone`; seed `ArmGripCard` из `he_arm_measurements_v1` при отсутствии своего ключа.
- **Правки по ревью волны**: `absorbArmLiveLogIntoSession` пересчитывает `isPR` последовательно по e1RM
  (правило `logSet`) после слияния наборов; матчинг сессий идёт по неделе+дню плана (`armDayKey`/суффикс
  `armlive_`-id) и дате ±1 день (разные дни с одной фазой не смешиваются, полночь не оставляет дубль);
  `deleteSession` проверяет фактическую запись (`saveSessions`), а `dropAbsorbedArmLiveSessions` возвращает
  `removed/failed` и не скрывает сбой очистки.

**Добивка 23.12.2026 08:30 (Asia/Vladivostok)**
- `arm-live-log.engine.ts`: `finishArmSessionWithLiveLog` — единая точка завершения ARM-сессии из
  `SessionPlayer` (absorb → `finishSessionWithSave` → удаление поглощённых только при `saved`), возвращает
  `absorbedIds/removedIds/cleanupFailed`; `SessionPlayer.finish()` использует её при `track==='arm'`.
- Тесты движка: успешное слияние + удаление поглощённой записи, `empty`-сессия без удаления, сбой очистки
  при успешном сохранении объединённой (`cleanupFailed`).
- `arm-rulebook-panel.tsx`: кнопка «Опенер из замеров» подставляет опенер из единого профиля
  `he_arm_measurements_v1` по выбранному снаряду (`axle_60mm→axleKg`, `saxon_bar_*→saxonKg`,
  `country_crush_2→countryCrushKg`, `blue_fat_gripz→fatGripzKg`, `hub_freestyle→hubKg`) — legacy-панель
  правил подключена к единому профилю замеров.
- UI-тесты: кнопка опенера из замеров; обновлён source-guard `SessionPlayer` (вызов
  `finishArmSessionWithLiveLog`).

**Проверки волны (23.12.2026, 08:30; после чужих коммитов TR/TA/nutrition/combat)**
| Проверка | Результат |
|---|---|
| `npm run type-check` | EXIT=0 |
| Движок ARM (180 файлов, 3 чанка) | **1034 + 852 + 682 = 2568 tests passed**, EXIT=0 |
| ARM UI (98 файлов: прежние 96 + `arm-v3-tools.test.tsx` + date-canon) | **547 + 327 = 874 tests passed**, EXIT=0 |
| Новые тесты волны | `arm-v3-residuals.test.ts` 21 tests + `arm-v3-tools.test.tsx` 12 tests passed |
| SessionPlayer/execution/pl-guards/workout-logger/pl-runtime | **17 files / 269 tests passed** |
| `npm run verify:apk-design` | OK: all APK design markers in place |
| `npx prettier --check` (изменённые ARM-файлы + отчёт) | All matched files use Prettier code style |
| `git diff --check` (изменённые ARM-файлы) | EXIT=0 |
| `npm run build` | EXIT=0 (1m 5s); `arm-planner-entry-DOHPj9iC.js` 745.45 kB (gzip 205.29 kB) |
| `node e2e/arm-auto-smoke.mjs` | PASS (home/library/detail/fast/plan/why/analysis/export/pro/ped) |

**Контрольный прогон 23.12.2026 14:10 (после чужих волн TR-PRO-1…7 / BB-1…4 / library / medical)**
- ARM-код не менялся; повторные прогоны ARM-движка (180 файлов), ARM UI (98 файлов), SessionPlayer/execution/
  workout-logger/pl-runtime и сборка/e2e — зелёные.
- Единственный новый красный гейт после чужих коммитов — `date-canon-census` (долг 1): в
  `TrainingIntelligenceDashboard.tsx:368` (волна TR-PRO-1) появился `new Date().toISOString().slice(0, 10)` для
  имени файла отчёта. Заменено на `localIsoDate()` из `core/local-date`; долг снова **0**, тест
  `date-canon-census` (9 tests) и `arm-date-canon` (4 tests) зелёные; `rest-hooks-native` зелёный.
- Итог проверок: type-check EXIT=0; ARM engine **1034 + 852 + 682 = 2568 tests passed**; ARM UI
  **547 + 327 = 874 tests passed**; SessionPlayer/execution/workout-logger/pl-runtime/rest-hooks **18 files /
  337 tests passed**; `verify:apk-design` OK; Prettier OK; `git diff --check` EXIT=0; build EXIT=0 (1m 5s,
  `arm-planner-entry-D9YE8hal.js` 745.45 kB / gzip 205.29 kB); e2e `arm-auto-smoke` PASS.

## 7. Волна /max 23.12.2026 (вечер): закрытие реальных остатков ARM v2

**Viewer (WhySheet, инструкции, варианты)**
- `arm-plan-viewer-v2.tsx`: сессионные объяснения теперь матчатся по `explanationRefs` сессии и новому
  `refId`-шаблону `w<week>-d<day>-<tag>-s<sessionIdx>` (исправлен баг `e.week ?? e.week`); WhySheet плана
  показывает ВСЕ plan-scope объяснения (main/volume/safety/next-steps/sources), вкладка «Источник»
  агрегирует sources/inputRefs/evidence по всем scoped-объяснениям; вкладка «Как делать» показывает полные
  инструкции `armExerciseInstruction` (setup/execution/breathing/cues/mistakes/safety/alternatives/rest/tempo,
  происхождение practice/heuristic/project_method); «Варианты» сохраняют полный снимок плана и получили
  «Загрузить»/«Удалить» (старые сводочные варианты читаются); добавлен проп `initialTab` для PRO-экспорта.
- `arm-planner-v2.tsx`: Path A (`compileArmReadyProgram`) и библиотека обогащают план `attachArmExplanations`
  (плюс защита в `applyProgramPlan`), после правок/closed-loop `setActivePlanAndPersist` пересчитывает
  `refreshArmPlanSnapshot` и переустанавливает explanations (свежая validation/blocked для экспорта);
  `onUpdatePlan` в экспорте открывается сразу на вкладке «Экспорт»; Home «Скрыть» очищает `he_arm_last_plan`.
- `arm-program-library-v2.tsx`: ★-совместимость через `recommendArmPrograms` (бейдж/причины/сортировка «Сначала
  рекомендованные»), профиль передаётся из формы планировщика, недавние показываются названиями программ.
- Флаги (`arm-feature-flags.ts`) реально подключены: `armPlannerV2` (entry → legacy/v2),
  `armReadyPrograms` (Home/библиотека/PRO-вкладка), `armExplanations`, `armPedContext`,
  `armModes` (переключатель режимов), `armRuntimeBridge` (кнопка «Начать неделю»), `armUnifiedMeasurements`
  (карточка замеров в PRO).

**Coach / протоколы / бэкап / годовой план**
- `arm-v3-tools.tsx`: в коуч-воркспейсе реальное редактирование атлета (имя/возраст/пол/заметка/уровень вместо
  константы), список привязанных планов с «Открыть» (`onOpenPlan` подключён в планировщике) и «Удалить»;
  импорт протокола проверяет фактическую персистентность последней попытки (сбой Storage/квота → «не обновлён»,
  лимит 52 не даёт ложного отказа), повторное сохранение отключается; облачный синк включает `he_pl_runtime`
  для `track='arm'` (с прежним consent-гейтом health-ключей).
- `arm-platform.engine.ts`: `savePlatformLogEntry` при ошибке записи возвращает фактически сохранённый журнал,
  а не in-memory черновик.
- `arm-backup.engine.ts`: `replace`-восстановление удаляет устаревший ARM `he_pl_runtime`, если его нет в
  бэкапе (чужие треки и merge не затрагиваются).
- `arm-annual-model.ts` + `arm-annual-timeline-v2.tsx`: экспорт годового плана — CSV (недели/даты/фазы/пики) и
  ICS (all-day пики и старты блоков; без даты старта — честный пустой календарь с комментарием) через
  `core/apk-share`.

**Доработка по замечаниям reviewer (P1–P3)**
- P1 `arm-backup.engine.ts`: запись `he_pl_runtime` из бэкапа не перезаписывает активный runtime чужого трека
  (`bb`/`pl`/…): пропуск + предупреждение; тест для merge/replace.
- P2 `arm-platform.engine.ts` + `arm-protocol-import.engine.ts`: `savePlatformLogEntryResult` и
  `importArmProtocolToPlatformDetailed` возвращают фактический результат по каждой попытке (`savedCount`,
  `added`, `ok`, `error`); UI различает полную/частичную запись, лимит 52 не даёт ложного `added`, повтор
  блокируется только после фактического сохранения; тесты на сбой записи, дубликаты, лимит 52 и частичный сбой.
- P2 `core/cloud-kv.ts`: health-ключи ARM исключаются из push/pull/локального reconcile без явного согласия
  (`he_arm_consent_v1 === '1'`); в UI облачного синка честный счётчик пропущенных health-ключей; тест consent-гейта.
- P2 `arm-annual-model.ts`: ICS собирается через общий `icsProperty` (`src/engines/ics-format.ts`) —
  RFC 5545 экранирование и складывание ≤75 октетов UTF-8; CSV-ячейки защищены от формул (`= + - @ TAB/CR/LF`);
  валидация дат старта и пиков, клэмп недель/приоритетов с предупреждениями; тесты folding/formula/дат.
- P2 `arm-plan-viewer-v2.tsx`: WhySheet упражнения больше не подставляет чужое объяснение (`exList[0]` без
  fallback на `scoped[0]`); сохранение/удаление вариантов возвращает ok/error, при quota-сбое показывается
  предупреждение (а не «сохранён»); тест сбоя Storage.
- P2 `arm-v3-tools.tsx`: file-input бэкапа сбрасывает значение до `await f.text()` (повторный выбор того же
  файла работает, `currentTarget` не теряется); тест повторного выбора файла.
- P2 `arm-program-library-v2.tsx` + `arm-planner-v2.tsx`: профиль совместимости расширен (`daysPerWeek`,
  `gymProfileId`, `equipment`, `injuries`, `weakPoints`, `sex`, `ageYears`) и передаётся из формы; тесты
  female/40+/home_minimal причин и сортировки, а также передачи профиля из планировщика.
- P3: `planSnapshotId` считается после `attachArmExplanations` (planner + библиотека) и проверяется в тестах;
  `armModes=false` нормализует сохранённый режим `pro` → `standard`, библиотека сама гейтится `armReadyPrograms`;
  «Открыть» план атлета даёт отдельный тост; `editSex` снимается повторным нажатием (явная очистка поля);
  `replace`-бэкап без согласия не удаляет health-ключи, при сбое записи откатывает и заменённые, и созданные
  ключи; тост планировщика виден и на экране плана; `arm-v3-tools.tsx` добавлен в source-guard список
  `arm-planner-v2-ui-2026-12.test.tsx`.

**Проверки волны (после доработки по reviewer)**
- `npm run type-check` → EXIT=0.
- Движок ARM (180 файлов, 3 чанка): **1034 + 856 + 678 = 2568 tests passed**, EXIT=0.
- ARM UI (81 файл `arm-*.test.*` в `src/ui`): **416 + 300 = 716 tests passed**, EXIT=0.
- `cloud-kv` тесты (5 файлов): **102 tests passed**, EXIT=0.
- Целевой прогон 7 файлов (новые 5 + `arm-v3-tools` + `arm-planner-v2-ui`): **64 tests passed**, EXIT=0.
- Новые тесты: `arm-v3-path-a.test.tsx` 15, `arm-v3-viewer-residuals.test.tsx` 8,
  `arm-v3-coach-protocol.test.tsx` 14, `arm-v3-flags-extra.test.tsx` 3, `arm-annual-v2.test.tsx` 5 — passed.
- `npm run verify:apk-design` → OK; Prettier по изменённым файлам → OK; `git diff --check` → EXIT=0.
- `npm run build` → EXIT=0 (1m 10s); `node e2e/arm-auto-smoke.mjs` → PASS.
- Вне ARM: 3 падения чужих PL-guard-тестов (`pl-phase4-persistence-guard`, `pl-phase6-cleanup-guard`) на чистом
  HEAD (файлы PLPlanView/lms-builder не наши, не тронуты) — зафиксировано как внешний шум.

**Остаточные внешние границы (после волны)**
- Серверная ролевая модель тренера/команд и отдельная таблица планов — внешний продуктовый/бэкенд-контур:
  локальный коуч-воркспейс, экспорт/импорт и облачный `cloud-kv` (per-key LWW, без медиа/слияния планов) готовы.
- Legacy-хабы (`ArmAutoConstructor`, диагностические хабы) не переписаны на v2-кит целиком; их замеры
  синхронизированы с единым профилем и покрыты тестами.
- Фоновый автономный цикл без действий пользователя не добавлялся: все применения closed-loop — по кнопке.
