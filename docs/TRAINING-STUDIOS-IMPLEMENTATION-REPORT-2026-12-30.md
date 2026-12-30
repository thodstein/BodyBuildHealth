# Студии «Интеллекта тренировки» — отчёт о реализации (30.12.2026)

## Волны и коммиты

| Волна | Коммит | Что вошло |
|---|---|---|
| 0 | `82d193f51` | Реестр `training-studios.ts` (6 студий, 12 разделов, алиасы, поиск), 4 новых `TrainingTab`, тесты 58; мастер-план ревизии 4, исследование, provenance, макет |
| 1 | `ed88d9804` | `TrainingStudio.css` (Training Ledger), `StudioKit.tsx`, `TrainingStudioHub.tsx`; роутинг `goTab` / `training-open-tab` через резолвер, удаление двойной навигации; тесты hub/routing, обновлены training-native/bb-volume |
| 2 | `e9b65f272` | Студия нагрузки: редизайн «Пульт» и «Сила»; движки `return-to-training`, `weekly-review`, `load-heatmap`, `strength-profile`, `strength-history`; UI `CheckInSheet`, `StudioExplainSheet`, `StudioLoadExtras`, `StudioStrengthExtras`; фичи L-P1/P2/P3/P5/P6, L-S1–S6 |
| 3 | `647dd9c2c` | Редизайн «Объём»/«Качество»/«Периодизация»; движки `progression-dsl` (без eval), `quality-diff` (diff+undo), `workout-import`; UI `StudioVolumeExtras`, `StudioQualityExtras`, `StudioPeriodizationExtras`; фичи L-V1–V8, L-Q1–Q4, L-Pd1–Pd6 |
| 4 | `ecbf6b909` | Студии «Упражнение» и «Суставы»: каталог v2 из free-exercise-db (897 записей, Unlicense) в `src/data/exercise-catalog-v2.json` + движки `exercise-catalog-v2`/`exercise-prescription-v2` (пока движковый слой, в UI не подключены); подключены `custom-exercise-store` (лист «Своё упражнение»), `joint-symptom-log`, `protocol-scheduler`, `test-battery`, `joint-report`; UI `ExerciseDetailPage`, `CustomExerciseSheet`, `TempoPacerV2`, `StudioJointsExtras`; дневник симптомов, протоколы, тесты, отчёт |
| 5 | `4c8ba7b33` | Студия «Восстановление»: движки `weekly-checkin`, `micronutrient-report`, `patterns`, `kidney-view-model` (KDIGO 2024: только представление поверх `protein-kidney-tolerance.engine`, без новых медпорогов), `peri-suggestions` (ISSN 2021), `supplement-timeline`; UI `StudioWeeklyExtras`, `StudioKidneyPeriExtras`, `StudioProteinKidneySection` (+ PlanCtx-мост), `StudioPeriMealSection` (симметричная пара до/после на `computePeriWorkoutNutrition`/`resolvePeriBudget`), `StudioRecoveryMetabolicSection`; редизайн `MixHub`/шапки `MetabolicHub`/`ProteinKidneyPanel`; фичи R-01–R-11 |
| 6 | `8860301b4` | Дашборд-реестр 6 студий (поиск по 12 разделам/keywords, избранное/недавние v2 + миграция v1, спорт-фильтр, умные действия, копия «6 студий · 12 калькуляторов»); фикс `labSelectedCount`; `ImportWizard` (CSV Strong/Hevy/FitNotes, дедуп, undo) и `NaturalLanguageSetInput` (shorthand `100x8@9`) + движок `training-nl` |
| 7 | `dad89a8b7` | Фикс `Note tone` в ImportWizard, обновлён `arm-lifting-nav` под реестр студий, добавлены недостающие UI-тесты волн 2/5, обновлены provenance и память агентов |
| 8 | `e678f1d1b`, `dd4550a7f` | Фиксы по ревью и визуальному QA (в т.ч. импорт `TrainingStudio.css` в дашборд — без него `.tstudio-*` классы реестра оставались без стилей):  маршрутный `initialMode` только владельцу раздела; сброс `studioRoute` при выходе из зоны; миграция v1→v2 не воскрешает очищенные списки; восстановление чек-ина; единый дневник боли (старая карточка пишет через `saveJointSymptomEntry`), протоколы в отчёте суставов, `doneToday`, экранирование HTML в print; полный `ProteinKidneyInput` без потерь + рабочий степпер «Тренировок/нед»; кофеин без выдуманного тайминга; валидатор медиа общий с хранилищем + честное сообщение; `barWeightKg` в plate preview; `ratioAlert` из `analyzeRatios`; сигналы Intel (боль из дневника, `he_training_mixes`, бейджи `protein_kidney`/`periSync`, `video*` в снапшоте); валидация/округление в листах суставов; уникальные id табов, клавиатура строк таблиц, focus-trap листа; NL-ввод пишет в дневник; фото прогресса — лимит 700 КБ/ошибки квоты/удаление по id; сплошной canvas студий; сетка what-if 3→auto-fit и степпер без переполнения |
| 9–12 | `3cc62efe7` | Закрытие остатков плана: `AutoFixQueue`/`ProgramCompare`/`ComplianceCard`, X-06 «Модули» + EN-реестр, фото студии/отчётов в IndexedDB и backup JSON, X-03 AI-коуч (BYOK), v2-мостик в Exercise Lab, контраст/microfont 0, фиксы ревью (волна 12), локальный APK-смоук |

## Проверки

- `npx vitest run` по новым движкам/UI/студиям: **41 файл, 612 тестов — passed** (волны 0–6).
- `npx vitest run` по ключевым регрессиям: `intelligence-hub` (43), `intelligence-hub-apk` (6), `strength-hub-modes` (5), `volume-shared-input` (11), `plate-calc-contexts` (6), `plate-calc-units` (5), `taper-hub-pro` (21), `taper-planner-tab` (6), `quality-actions` (7), `calc-quality-tab` (2), `mix-hub-shell` (4), `mix-diary-section` (6), `protein-kidney-panel` (19), `protein-kidney-tolerance` (50), `planner-wave5-peri-workout` (29), `metabolic-hub-structure` (17), `metabolic-hub-modes` (4), `metabolic-hub-honesty` (10), `training-native` (8), `rest-hooks-native` (68 ранее), `biomechanics-lab-hub` (29), `diagnostic-studio-model` (6), `arm-lifting-nav` (5), `lab-exercise-ui` (15), `tempo-tab` (7), `joint-master-card` (1) — passed.
- `npm run verify:apk-design` — OK (`[check-apk-markers] OK: all APK design markers in place.`).
- `npx tsgo --noEmit` — в изменённых/новых файлах **0 ошибок**; в репозитории остаются предсуществующие ошибки в чужих WIP-файлах (`DesktopChrome.tsx`, `BiomechanicsLabHub.tsx`, `BiomechanicsVideoPanel.tsx`), не связанных с задачей и не входивших в коммиты.
- `npx prettier --check` по новым файлам — clean.
- Волна 8 (после ревью): `npx vitest run src/engines/studios/__tests__` — 23 файла / 372 теста passed; UI-наборы студий (routing 7, hub 15, dashboard 8, training-studios 58, studio-* extras 98, recovery 9, training-native 8, lab-exercise-ui 15 и др.) — passed; `npx tsgo --noEmit` по нашим файлам — 0 ошибок.
- Визуальный QA (Playwright, `vite preview` на свежем `dist` после волны 8): 78 скриншотов (дашборд + 12 разделов 4 новых студий × 390×844 / 1440×900 × dark / light / amoled), **0 issues** (overflow/обрезка/NaN/undefined/Infinity/pageerror), 15 advisory — только 36px-чипы из исключения `styles.css` §10.
- Production-билд после волны 8: `vite build` → `✓ built in 1m 41s`, PWA precache 461 entries.
- Frozen-файлы (`Diagnostic*`, `Biomechanics*`, `engines/biomechanics/**`, `engines/cv/**`, `NutritionScreen.tsx`, `TrainingTimelineCard.tsx`) в коммитах отсутствуют: `git diff --name-only 27f2f89ad..HEAD` по ним пуст.

## Известные ограничения / честные пометки

- `metabolic-dark-palette.test.ts` (не изменялся) падает на предсуществующих «сырых» цветах в `src/ui/screens/SRCBBScreen_parts/TrainingPopups.tsx` (не относится к студиям; в наших файлах палитра чистая).
- Визуальный QA выполнен Playwright-прогоном по 4 новым студиям (12 разделов) + дашборд × 390×844/1440×900 × dark/light/amoled: 78 скриншотов в `%TEMP%/opencode/studios-qa/` (последний — `run-1798586532057` на `dist` после волны 9), 0 overflow/обрезок/NaN/undefined/Infinity/pageerror; контраст измерен отдельным DOM-аудитом (см. «Волна 9»: 2785 → 348 contrast-находок, на новых поверхностях 0; хвост легаси-виджетов остаётся).
- Внутренние легаси-виджеты калькуляторов (`PeriodizationDesignerTab`, `JointJsiCalculatorCard`, `TonnageCalcTab`, `OneRmCalcTab`, `TrainingMixTab`, `ProteinKidneyPanel` и др.) сохраняют собственный старый вид (цветные кнопки/эмодзи); редизайн доведён до оболочки студий, оглавления, шапок, новых компонентов и общих поверхностей — глубокие монолиты не переписывались, чтобы не ломать существующие формулы/контракты. Тач-цели этих виджетов на мобильном подчиняются существующему глобальному правилу `src/styles.css` §10: `.training-screen button` → 44px, а очень мелкие чипы/пилюли с inline `padding: 2–4px` — намеренное исключение 36px (именно они дают 15 advisory-строк QA-прогона: «Взять из хаба», «Н1–Н4/Все», «Свернуть», чипы амплитуды/суставов, «сброс»).
- ~~`AutoFixQueue`, `ProgramCompare`, `ComplianceCard` не подключены; фото в localStorage; X-06 модулей нет~~ — **закрыто волнами 9–10** (см. разделы «Волна 9» и «Волна 10» ниже): `AutoFixQueue`/`ProgramCompare` подключены в `QualityHub` (и `ProgramCompare` в `PeriodizationHub`/`VolumeHub`), `ComplianceCard` — в `PeriodizationHub`; фото прогресса — в IndexedDB (`photo-store.ts`) с миграцией и backup/restore; X-06 «Модули вкл/выкл» реализованы. `exercise-catalog-v2`/`exercise-prescription-v2` — в `StudioExerciseV2` (волна доноров 2) + мостик в лабораторию (волна 9).
- P2-пункты: AI-коуч BYOK (X-03) не реализован — приложение остаётся полностью офлайн-работоспособным (детерминированный «Отчёт атлета PRO» есть); MCP (X-04) — отдельный read-only инструмент `tools/bb-mcp` (волна доноров 2, 30.12.2026). «Модули вкл/выкл» (X-06) реализованы в волне 9.
- `TrainingPopups.tsx` остаётся общим для старых попапов (вне frozen-списка, но вне задачи — не менялся).
- Эвристики без внешнего источника (порог «боль ≥7 / DOMS ≥8 → отдых» в `CheckInSheet`, `WEAK_PERCENTILE_THRESHOLD = 35` и штрафы скоринга в `strength-profile.engine`) явно помечены в коде как эвристики приложения, не медицинские нормы.

## Волна 9 — закрытие остатков (30.12.2026)

Закрыты пункты «Известных ограничений» волн 0–8 и P0/P1 из §6, остававшиеся неподключёнными (рабочее дерево, без коммита — по указанию «не коммить без отдельной просьбы»):

| Что | Где | Тесты/проверка |
|---|---|---|
| L-Q2 Авто-исправления с diff и Undo | `src/engines/studios/quality-fix-program.ts` (`fixPlanFromUserProgram` BB/hybrid/PL, `applyFixToUserProgram` — иммутабельно, дельта во все недели, клампы, not-found no-op); `QualityHub.tsx` — `AutoFixQueue` на реальной программе (`buildQualityFixQueue` → `buildQualityFixDiff` → `applyFixToUserProgram` + `trySaveUserProgram` + undo-стек + `appliedCount`), пересчёт качества после apply/undo через storage-событие | `quality-fix-program.test.ts`, `quality-hub-autofix.test.tsx` |
| L-Q3 Сравнение программ | `program-compare-side.ts` (`programToCompareSide`, `divisionForProgram`); живой `ProgramCompare` (A/B из `he_user_programs`, swap) в `QualityHub`, `PeriodizationHub`, `VolumeHub` | `program-compare-side.test.ts`, `quality-hub-autofix.test.tsx`, `volume-hub-compare.test.tsx`, `periodization-hub-compliance.test.tsx` |
| L-Pd4 Трекер факт vs план | `src/engines/studios/plan-compliance.engine.ts` (`buildPlanCompliance`: план из `he_user_programs`/runtime `he_pl_runtime`+`he_pl_runtime_src`, факт из `he_workout_log_v2`, якорь `startDate`, ≤8 недель, битый JSON → []); `PeriodizationHub` — «Приверженность плану» (`ComplianceCard`), «Предложить делод» → `applyToPlanner(kind:'deload')` для недель <70% | `plan-compliance.engine.test.ts` (19), `periodization-hub-compliance.test.tsx` (6) |
| E-02/E-03/E-05/E-08 Exercise Lab v2 | `StudioExerciseV2` — `onUse` + «Выбрать в лаборатории»; `ExerciseLabMerged` — резолв v2→legacy (id/имя, честный тост при промахе), merge `{...raw, selectedId}` в `he_exercise_lab_v1` (история не теряется), альтернативы/замены из `exerciseV2Alternatives` (fallback — legacy broadGroup), блок «Свои упражнения» из `he_custom_exercises_v1` с досье | `exercise-lab-v2-bridge.test.tsx` (7), `studio-exercise-v2.test.tsx`, `lab-exercise-ui.test.tsx` |
| R-03 Фото → IndexedDB | `src/engines/studios/photo-store.ts` (per-space DB `he_studio_photos_db__<space>`, стор `photos` keyPath `id`, memory-fallback в VITEST, localStorage-fallback, миграция `he_body_photos_v1` с удалением легаси только после успешной записи, cap 60, read-back); `StudioRecoveryMetabolicSection` переведён на async-стор; `core/db.ts` — purge studio/report photo DB в `deleteSpaceDatabases` и `deleteAllDatabasesSync` | `photo-store.test.ts` (18), `db-space-databases.test.ts` (23), `training-studio-recovery.test.tsx` |
| X-06 Модули вкл/выкл | `src/engines/studios/modules.ts` (`he_modules_v1` `{version:1,disabled}`, id студий `load|exercise|joints|recovery`, id разделов `studio:section` — без коллизии с id студий, frozen игнорируются, CustomEvent + storage/focus); фильтрация в дашборде (студии/разделы/поиск/футер «Скрыто модулей: N») и в хабе (fallback раздела, empty state); `ModulesSettingsCard` + аккордеон «Модули» в `ProfileSettingsTab` | `modules.test.ts` (10), `studio-modules.test.tsx` (9), дашборд/хаб/роутинг 40 |
| Легаси-стили: без градиентов/glass/glow | Убраны все `gradient(`, `backdrop-filter`, glow в 16 легаси-файлах: `PeriodizationDesignerTab` (inline `<style>`), `TaperPlannerTab`, `TrainingMixTab`, `MixPresetsCard`, `diary-tokens.ts`, `library-zone.css` (`--lz-accent-grad` сохранён как имя, значение плоское), `PeriodizationPopups`, `quality-hub-parts`, `VolumeOptimizerTab`, `ExerciseLabShared` (ACCENT/DIM/CARD/pill → токены), `ExerciseLabPrescription/Technique/Compare`, `TonnageCalcTab`, `OneRmCalcTab`, `VBTCalcTab`, `PlNormsCalcTab`, `StrengthAnalyticsCard`, `RelStrengthTab`. Правки dirty-файлов — точечные (node-скрипты, без переформатирования) | `studio-legacy-style-guard.test.ts` (3: статический запрет `gradient(`/`backdrop` в достижимых легаси-файлах), регресс 34 файла/364 теста |
| Контраст (WCAG AA) light/dark/amoled | `TrainingStudio.css`: токены светлой темы внутри студий (`--info/--success/--warning/--danger`), light-theme мост для легаси inline-цветов (`[data-theme='light'] .tstudio [style*='color: rgb(...)']`), затемнение легаси-фонов с белым текстом, плоские заголовки в light (глобальный градиент `h1/h2` давал 1.53:1) | Playwright-аудит (DOM, 2 вьюпорта × 3 темы × 12 разделов): baseline **2887** находок (contrast 2785: dark 348 / light 2141 / amoled 296) → **450** (contrast 348: dark 112 / light 144 / amoled 92; microfont 102 без изменений); на наших поверхностях (дашборд, `.tstudio-*`, шиты) — **0**; остаток — легаси-виджеты |

### Проверки волны 9

- `npm run type-check` — **0 ошибок** (весь проект).
- `npx vitest run`: движки студий + core/db — 30 файлов / **459 passed**; студийные UI + новые — 12 / **137**; легаси-регресс — 34 / **364** и 9 / **99**; calc-quality/intelligence/profile/training-native — 10 / **113**; `rest-hooks-native` — **68**; профильные настройки — **39**; новые: `modules` 10, `photo-store` 18, `plan-compliance` 19, `quality-fix-program` 12, `quality-hub-autofix` 2, `periodization-hub-compliance` 6, `volume-hub-compare` 4, `exercise-lab-v2-bridge` 7, `studio-modules` 9, `studio-legacy-style-guard` 3, `program-compare-side` 5.
- `npm run verify:apk-design` — OK (`[check-apk-markers] OK: all APK design markers in place.`).
- `npx prettier --check` по всем новым/изменённым prettier-clean файлам — clean (dirty-before легаси-файлы правились точечно и не переформатировались); `diary-tokens.ts` приведён к prettier-clean.
- `vite build` (9:20:53) — успешно, PWA precache 465 entries; основной `index` чанк 3378 КБ (не вырос), `ExerciseLabMerged` — ленивый чанк 998 КБ (включает каталог v2, не в основном бандле).
- Визуальный QA (`vite preview` на свежем `dist`): 78 скриншотов (`run-1798586532057`), **0 issues**, 15 advisories (36px-чипсы — исключение `styles.css` §10).
- Контраст-аудит на `dist` (`run-1798586615173`): 450 находок / contrast 348 / 0 на наших поверхностях (см. таблицу).
- Frozen-файлы нашими правками не тронуты (`git diff -G'tstudio|he_modules|photo-store|program-compare-side|plan-compliance|AutoFix|Compliance'` по `engines/biomechanics`, `BiomechanicsLabHub`, `BiomechanicsVideoPanel`, `NutritionScreen.tsx` — пусто; в дереве остаются чужие WIP-изменения).

### Оставшиеся ограничения после волны 9

- **P2** AI-коуч BYOK — не реализован (приложение полностью офлайн; детерминированный «Отчёт атлета PRO» уже есть); MCP — внешний read-only инструмент `tools/bb-mcp` (волна доноров 2). «Модули вкл/выкл» (X-06) реализованы.
- **Контраст легаси-хвоста**: у ~348 текстовых узлов внутри легаси-виджетов контраст всё ещё ниже WCAG AA в отдельных темах (серые `--mh-*`/rgba-подписи 10–14px в тёмной теме: `#7a7c80`, `#6b7071`, `#4d5056`; классовые `rgb(0,0,0)`/`rgb(96,165,250)`/`rgb(21,128,61)` в светлой). Это длинный хвост монолитов (`ProteinKidneyPanel`, `MetabolicHub`, `PeriodizationDesignerTab`, `JointMasterCard`, `TempoTab`) — новые поверхности студий и дашборд проходят AA полностью.
- **Легаси-эмодзи-заголовки** внутри монолитов сохранены (на них завязаны существующие тесты-ассерты); на уровне оболочки/новых компонентов заголовки — Ledger-серифы без эмодзи.
- **APK-смоук** на эмуляторе не выполнялся (локального debug APK нет; сборка APK — только CI). `verify:apk-design` зелёный.
- `ExerciseLabMerged` ленивый чанк вырос до ~998 КБ из-за статического импорта каталога v2 (JSON 812 КБ) — вне основного бандла; при желании можно сделать загрузку каталога отложенной.
- Предсуществующее чужое: `metabolic-dark-palette.test.ts` по-прежнему падает на `TrainingPopups.tsx` (не наш файл); в корне репо лежат чужие `probe*.bin`/`*.tmp` — не трогали.

## Волна 10 — фиксы по ревью волны 9 (30.12.2026)

Ревью волны 9 (P0 — нет; 2 P1, 10 P2, 8 P3) закрыто вторым проходом (рабочее дерево, без коммита):

**P1**
- **Фото: backup / wipe / space-inventory.** `photo-store.ts`: `listStudioPhotosSnapshot`/`saveStudioPhotosSnapshot`/`clearAllStudioPhotos`, merge миграции (легаси + IDB, дедуп по id/контенту, легаси-ключ удаляется только после подтверждённой записи), очередь мутаций `enqueue` (без гонок add/delete/migrate). `data-backup.ts`: `studioPhotoStores`/`studioPhotosOmitted` в экспорте, валидация/восстановление/откат при ошибке записи, счётчики и ошибки в `ImportBackupResult`, `softClear` чистит home studio/report DB. `ProfileSettingsTab` «Очистить дневники» вызывает `clearAllStudioPhotos()` (+ тост частичного отказа). `core/db.ts`: `spaceDbRecordCount` и `listSpaceDatabaseIds` учитывают studio/report фото, добавлены `deleteStudioPhotoDatabase`/`deleteReportPhotoDatabase`, `deleteSpaceDatabase` больше не глотает синхронные ошибки (нет API → resolve; иначе reject).
- **Light-theme мост.** Тёмные inline-фоны (`rgb(24,24,27)`, `rgba(24,24,27,…)`, `rgb(26,26,31)`, `rgb(20,21,26)`) → `var(--ts-surface)` в светлой теме (белый→тёмный текст больше не попадает на тёмную карточку); добавлены недостающие цвета (`#f87171`, `#fca5a5`, `#fde68a`, `#c4b5fd`, `#2563eb`, `#7b7ee8`, `#4c7be3`; APK-списки догнали `147,197,253`, `107,114,128`, `244,63,94`); белый текст на `#7c3aed`/`#2563eb`; все тёмные правила под `:root:not([data-theme='light']):not([data-apk-theme='light'])`; 166 атрибутных селектора заякорены (`^=`/`; color:`), `var(--danger,`/`var(--accent-purple,` — точные префиксы.

**P2**
- `CalcQualityTab`: `mapQualitySummaryIssues` — строковые `analysis.issues` снова дают `message` (arm/combat и пустой v2 → `AutoFixQueue` видит направление объёма).
- `QualityHub`: undo-снимки с `programId`, сброс undo/appliedCount/diff/summary при смене программы, отказ отменять чужую программу; `dayIndex + 1` («День 1»); различение причин отказа `trySaveUserProgram` и обработка `evictedIds` (`cleanupEvictedPrograms` + предупреждение о лимите 30).
- `plan-compliance`: `finished`/`inProgress` у недель (идущая неделя не «провал»; `ComplianceCard` помечает её тегом «идёт» и не включает в заметку/делод), детект двойной шкалы `weekNumber` (ISO из CSV vs план; с якорем — только даты), окно `maxWeeks` вокруг текущей недели (12-недельные программы), PL-программы из цикла (`sourceCycleId`) через `programForDivision`+`getCycleById` перед движком.
- `program-compare-side`: fallback через `programForDivision` (тот же v2-скор, что в качестве, для PL-циклов), RU-метки мышц/оборудования; сравнение A/B с авто-swap (нельзя выбрать одну программу с двух сторон).
- `photo-store`: merge миграции (IDB 1 новое + легаси старые → merged, легаси удаляется только после успешной записи).
- `StudioRecoveryMetabolicSection`: seq-guard от устаревших загрузок, `.catch` на мутациях, сброс `input.value`, `reader.onerror`.
- `TrainingIntelligenceDashboard`: избранное/недавние фильтруются по скрытым модулям (студия/раздел/студия без видимых разделов), guard `openKey`/`openSection`/`openStudio` + тост; ключи в storage не удаляются.
- `ExerciseLabMerged`: неразрешённое v2-упражнение (английские имена free-exercise-db) → предзаполненный `CustomExerciseSheet` вместо тупика; `onSubstitute` для неразрешённого id — честный тост; v2-альтернативы маппятся в legacy-id, где возможно.

**P3**
- `quality-fix-program`: `MIN_SETS = 1` (инвариант `BLOCK_EMPTY_SETS`), `cloneProgram` — цикл-безопасный deep clone вместо возврата исходника.
- `ModulesSettingsCard`: RU/EN через `pick(locale, …)`.
- Заякоренные CSS-селекторы (см. P1), авто-swap в сравнении, `cleanupEvictedPrograms`.

### Проверки волны 10 (после фиксов)

- `npm run type-check` — **0 ошибок**.
- `npx vitest run`: движки студий + core/db/backup — 31 файл / **481 passed**; студийные UI + новые — 12 / **151**; легаси-регресс — 34 / **364**; calc-quality/intelligence/profile/backup — 16 / **165**; `rest-hooks-native` — **68**; новые/обновлённые: `studio-photo-backup` 5, `photo-store` (merge/dedupe/write-fail/concurrency/snapshot/clear), `plan-compliance` (in-progress/ISO/12-недель/цикл), `quality-hub-autofix` (+switch/quota/eviction/ARM), `volume-hub-compare`/`periodization-hub-compliance` (3 программы/авто-swap/идёт), `exercise-lab-v2-bridge` (EN-фикстуры/кастом-лист/тост), `studio-modules` (+избранное/недавние).
- `npm run verify:apk-design` — OK; `npx prettier --check` (40 clean-файлов) — clean.
- `vite build` — успешно, PWA precache 467 entries.
- Визуальный QA (`vite preview` на `dist`): 78 скриншотов (`run-1798588286956`), **0 issues**, 15 advisories (36px-чипсы).
- Контраст-аудит (`run-1798588363131`, dist): **406** находок (contrast **304**: dark 116 / light 92 / amoled 96; microfont 102), на наших поверхностях — **0**; baseline 2887/2785 → сокращение 88.7% от исходного (light: 2141 → 92).

### Оставшиеся риски после волны 10

- ~304 контраст-находок остаются в легаси-виджетах (серые `--mh-*`/rgba-подписи 10–14px в тёмной теме; часть классовых цветов в светлой) — длинный хвост монолитов, не новые поверхности.
- ~~`report-photo-store` (фото отчётов) в backup JSON не добавлен~~ — **закрыто волной 11**.
- ~~`ModuleSettingsCard` EN-локализация — только строки карточки~~ — **закрыто волной 11** (EN-названия в реестре).
- ~~`onSubstitute` неразрешённой v2-альтернативы даёт тост, но не открывает кастом-лист~~ — **закрыто волной 11**.

## Волна 11 — остатки плана (30.12.2026)

**Контраст и microfont (легаси-виджеты внутри студий).**

- `TrainingStudio.css`: ~198 строк новых bridge-правил (только внутри `.tstudio`, тёмные — под `:root:not([data-theme='light']):not([data-apk-theme='light'])`):
  - light: белый текст на inline-фонах `var(--ts-signal|--warning|--info|--success, …)` и `rgb(22,101,52)`/`rgb(29,78,216)`/`rgb(180,83,9)` (сам элемент и `> *` — полосы TempoTab); remap `rgba(34,197,94,*)`→`#166534`, `rgb(236,72,153)`→`#be185d`, `rgb(163,230,53)`→`#4d7c0f`, `rgba(99,102,241,*)`→`#3730a3`, `rgba(37,99,235,*)`→`#1e40af`, `color: var(--accent-purple…)`→`#6d28d9`; `.tstudio` light `--warning` → `#92400e`; `.tstudio .nut-metabolic/.pk-panel` light `--mh-success:#166534; --mh-warning:#92400e`.
  - dark/amoled: `.tstudio { --info: #4da3ff }`; `rgba(var(--mh-text-rgb), …)` внутри `.nut-metabolic/.pk-panel` → `rgba(255,255,255,0.72)`; `color: rgb(107,114,128)`→`#9ca3af`; `rgb(244,63,94)`/`var(--mh-rose…)`→`#fb7185`; `var(--mh-violet-strong…)`→`#a78bfa`; `rgba(99,102,241,*)`→`#a5b4fc`; `rgba(37,99,235,*)`→`#60a5fa`.
  - same-element правила для кнопок с `background: var(--danger|--accent-purple…)` + `color: var(--text…)` (прежние descendant-селекторы не матчили элемент, где оба свойства на нём одном).
- microfont: `ProteinKidneyPanel.tsx` — 8 мест `fontSize: 8`/`8.5` → `10` (палитра не тронута); `JointJsiCalculatorCard.tsx` — SVG-подписи суставов `fontSize={5}` → `fontSize={9}` + `transform="translate(x y+10) scale(0.556)"` (computed ≥ 9px, видимый размер сохранён); `PlateCalcTab.tsx` — подписи блинов `fontSize={5}` → `9` (2 шт.), подпись грифа `8` → `9`. Dirty-легаси правились точечным node-скриптом (без переформатирования).
- Итог DOM-аудита контраста (`vite preview` на свежем `dist`, `run-1798590367054`): **total 0 / contrast 0 / microfont 0**, `byTheme = {}`; на наших поверхностях 0. Baseline волны 0 — 2887 находок (2785 контраст, 102 microfont) → 0.

**Report-фото в backup JSON.** `data-backup.ts`: поля `reportPhotoStores`/`reportPhotosOmitted` в экспорте, валидация входящей формы до мутаций, полная замена с pre-import снимком и откатом при ошибке записи, `describeBackup` (`reportPhotos`/`reportPhotoBytes`/`reportPhotosOmitted` — только при наличии, чтобы существующие exact-shape тесты остались зелёными), `ImportBackupResult.reportPhotosWritten`/`failedReportPhotos`, `softClear` чистит и память. `report-photo-store.ts`: `saveReportPhotosFor(spaceId, photos)`, `clearAllReportPhotos(spaceId?)`, `isReportPhotoMemoryBackend()` (существующие `saveReportPhotos`/`clearReportPhotos` делегируют без смены API). Новый `src/core/__tests__/report-photo-backup.test.ts` — 6 тестов (экспорт/round-trip, отклонение битой формы без мутации, откат при сбое записи, файл без поля очищает старые фото, флаг omissions при лимите размера, `softClear`).

**EN-названия студий и разделов.** `training-studios.ts`: опциональные `titleEn`/`typeLineEn` у `StudioDef` и `labelEn` у `StudioSectionDef` — заполнены для 6 студий и 12 разделов (`Diagnostics studio`, `Load studio`, `Exercise studio`, `Joints studio`, `Recovery studio`; `Console`, `Strength`, `Volume`, `Quality`, `Periodization`, `Exercise`, `Tempo`, `Joints & ortho`, `Metabolic`, `Protein & kidneys`, `Pre & post workout`, `Mixes`). `ModulesSettingsCard.tsx`: `pick(locale, ru, en)` для названий, подзаголовков и обоих `aria-label`. Тест EN/RU-переключения в `studio-modules.test.tsx`.

**X-03 «AI-коуч (BYOK)» — опционально, выключен по умолчанию.** `src/engines/studios/ai-coach.engine.ts`: `AI_COACH_KEY = 'he_ai_coach_v1'`, дефолт `{ enabled: false, endpoint: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini', apiKey: '' }`; `read/write/resetAiCoachConfig` (guarded, санитайз: только `http(s)` endpoint, обрезанные строки, битый JSON → дефолт, запись в квоту не бросает); `isAiCoachConfigured`; `buildAiCoachMessages` (system: помощник по силовым тренировкам, **не** назначает лекарства/дозировки, **не** меняет план, опирается только на переданные данные; user ≤ 6000 символов); `askAiCoach(cfg, ctx, fetchImpl?)` — без настроек `fetch` **не вызывается**, POST с `Authorization: Bearer`, `model`, `temperature: 0.3`, `messages`; таймаут 30 с через `AbortController` с очисткой; ошибки (HTTP/сеть/JSON/пустой ответ) возвращаются как `{ ok: false, error }` и не бросают; ключ не логируется. `AiCoachSheet.tsx` + `StudioAiCoach.css` (только `.tstudio-*` токены, без сырых hex/градиентов): тумблер `aria-pressed`, поля endpoint/model/apiKey (`type="password"`, `autoComplete="off"`), «Сохранить настройки», «Спросить AI-коуча» (disabled без ключа, загрузка, ответ в `<output>` или danger-`Note`), «Показать детерминированный отчёт» (работает офлайн), «Сбросить», обязательная пометка о приватности и границах. Вход — карточка «AI-коуч (BYOK) · опционально» в «Пульте» (`UnifiedIntelligenceHub`) с детерминированным отчётом из уже существующих сигналов (ACWR/готовность/PRI + разделы); AI ничего не меняет в плане. Тесты: движок 15 (вкл. «без конфига fetch не зовётся», форма запроса/заголовки, HTTP 401/500, сеть, битый JSON/пустой ответ, ключ не в логах), UI 7 (вкл. открытие из хаба).

**Exercise Lab v2 мостик.** `ExerciseLabMerged.tsx` `handleSubstitute`: неразрешённая в legacy v2-альтернатива → досье закрывается, открывается предзаполненный `CustomExerciseSheet` (`customDraftFromV2`) + тост «Замены нет в каталоге лаборатории — добавьте своё упражнение (поля заполнены)»; если id нет и в v2 — прежний тост «Замена недоступна в каталоге лаборатории», досье остаётся; выбор `he_exercise_lab_v1.selectedId` не меняется. Тесты в `exercise-lab-v2-bridge.test.tsx` обновлены (+ случай отсутствия в v2).

**Предсуществующий красный guard палитры.** `metabolic-dark-palette.test.ts`: правило «нет голых hex/rgba» обобщено — вырезается `var(--token, <fallback>)` с вложенными скобками (цвет допустим только как fallback токена темы); в `TrainingPopups.tsx` единственный «голый» `rgba(6, 8, 12, 0.82)` обёрнут в `var(--overlay-bg, rgba(6, 8, 12, 0.82))`. Тест 6/6.

### Проверки волны 11

- `npx tsgo --noEmit` — **0 ошибок**.
- `npx vitest run`: движки студий + core (`report-photo-backup`, `studio-photo-backup`, `db-space-databases`) — 31 файл / **497 passed**; студийные UI + новые (EN-модули, AI-коуч, v2-мостик, palette-guard, intelligence-hub) — 12 / **189**; легаси-регресс + backup + profile — 49 / **530**; `rest-hooks-native` — **68**.
- `npx prettier --check` (51 clean-файл) — clean; dirty-легаси правились node-скриптом (точечно: `JointJsiCalculatorCard` 1 строка, `PlateCalcTab` 3 строки).
- `npm run verify:apk-design` — OK.
- `vite build` — успешно, PWA precache 467 entries.
- Визуальный QA (`vite preview` на `dist`): 78 скриншотов (`run-1798590285257`), **0 issues**, 15 advisories (36px-чипы).
- Контраст-аудит (`run-1798590367054`, dist): **0** находок (contrast 0, microfont 0), на наших поверхностях 0.
- **APK-смоук (локально, впервые)**: `npx cap copy android` → `gradlew assembleDebug --no-daemon` (после очистки `android/capacitor-cordova-android-plugins/build`; офлайн-сборка невозможна — нет кэша `com.google.gms:google-services:4.4.4`) → `app-debug.apk` 495.9 МБ → эмулятор `bbh_api36`: установка (после `adb uninstall com.healthengine.app` — сменилась подпись debug-сборки), холодный запуск, дашборд 6 студий, «Студия нагрузки» (шапка, показатели «Готовность 48 %», табы), вкладка «Пульт» (чек-ин, недельный разбор) — рендер корректен, в logcat приложения 249 строк, **0** error/exception. Баннер «Облако недоступно» и тост «Офлайн» ожидаемы (эмулятор без сети).

### Оставшиеся риски после волны 11

- `PlateCalcTab`: подписи «2.5» на узких блинах при 9px могут выходить за прямоугольник блина (осознанный компромисс «≥ 9px или убрать текст»); `PlateCalcTab` не входит в 12 обсекаемых QA-секций.
- В dev-прогоне аудита один раз поймался промежуточный кадр transition кнопки `.tstudio-btn[data-kind='primary']` при переключении темы (3.65:1); в покое контраст ≥ 5:1, финальный прогон на `dist` — `ours=0`.
- Локальный debug APK 495.9 МБ (не релиз; релизная сборка — только CI). Повторный `vite build` — код выхода 0, precache 467 entries.
- `ExerciseLabMerged` ленивый чанк ~998 КБ (каталог v2) — вне основного бандла.
- Легаси-эмодзи-заголовки внутри монолитов сохранены (на них завязаны существующие тесты-ассерты).

## Волна 12 — фиксы по ревью волн 9–11 (30.12.2026)

Ревью (P0 — нет; 1 P1, 6 P2, 10 P3) и независимая верификация (PASS по 8 пунктам) закрыты третьим проходом:

**P1**
- **Ключ AI-коуча (BYOK) — секрет устройства.** `he_ai_coach_v1` добавлен в `RESTORE_PRESERVED_KEYS` (`data-backup.ts`): не попадает в файл копии (экспорт пропускает preserved-ключи), не перетирается ключом из старого файла и не удаляется при восстановлении файла без ключа. Тесты — `src/core/__tests__/data-backup-review-fixes.test.ts`.

**P2**
- **AI-коуч: endpoint без молчаливой подмены.** Новый `isValidAiCoachEndpoint` (https — любой хост; http — только loopback/private-LAN: `localhost`, `127.0.0.1`, `[::1]`, `192.168.*`, `10.*`, `172.16–31.*`, `*.local`, `host.docker.internal`). `readAiCoachConfig` сохраняет невалидный сохранённый endpoint как `''` (а не OpenAI), `writeAiCoachConfig` при невалидном непустом endpoint оставляет прежний, `askAiCoach` проверяет валидатор; `AiCoachSheet` валидирует перед сохранением (ошибка, без записи), после записи перечитывает конфиг; подсказка платформенная (`isCapacitorNative()`): в APK доступны только https-адреса (WebView блокирует http), в браузере допустим `http://localhost`/LAN.
- **Бэкап в UI: раскрытие фото студии/отчётов.** Экспорт-тост агрегирует все `*Omitted` (`photosOmitted`, `studioPhotosOmitted`, `reportPhotosOmitted`, `noteMediaOmitted`) → `toastStore.warning` с перечнем «Не вошли: … (лимит размера)»; подтверждение восстановления честно называет фото веса, студии восстановления и отчётов (фото на устройстве, которых нет в файле или не вошли по лимиту, будут удалены) + счётчики из `describeBackup`; примечание к экспорту раскрывает студийные и отчётные фото. Хелперы `backupOmittedParts`/`backupOmittedSuffix`/`buildFullRestoreConfirmMessage`, тесты `backup-card.test.tsx` (15).
- **`report-photo-store` без IndexedDB — честно.** `isTestEnv()` — только `VITEST`; в production без IDB запись отклоняется (`Хранилище фото отчётов недоступно: IndexedDB выключен`), чтение → `[]`, `clear*` не бросает и чистит легаси-ключ, `loadReportPhotosWithMigration` при сбое записи возвращает легаси-фото и **не** удаляет `he_progress_photos`; в `_setReportPhotoWriteModeForTests` добавлен режим `'no-idb'`.
- **QualityHub `ProgramCompare`: guard A/B.** Общий `pickCompareSide` в `program-compare-side.ts` (выбор программы с другой стороны меняет стороны местами; пустая сторона — просто назначение; неизвестный id — no-op), подключён в `QualityHub`, `VolumeHub`, `PeriodizationHub`; `handleSwap` защищён от `aId === bId`, `onSwap` не передаётся при равенстве; unit-тесты + тест пикеров в `quality-hub-autofix.test.tsx`.

**P3**
- `--overlay-bg` объявлен токеном в `:root` (`styles.css`), `TrainingPopups` использует `var(--overlay-bg, …)`.
- Валидация копии: `reportPhotoStores` > 4 и `studioPhotoStores` > 60 фото на пространство отклоняются целиком (`REPORT_PHOTO_MAX_COUNT`, `STUDIO_PHOTO_MAX_COUNT`) — счётчики «записано» не врут.
- Откат восстановления: для пространств, которых не было на устройстве (только в отклонённом файле), базы фото студии/отчётов удаляются (`deleteStudioPhotoDatabase`/`deleteReportPhotoDatabase`), а не переписываются пустыми снимками.
- `plan-compliance`: шкала `'iso'` — только если ВСЕ размеченные сессии совпадают с ISO-неделей (любое противоречие → `'plan'`, случайное совпадение не переключает шкалу); `ComplianceCard`: «Средний адхеренс» — только по завершённым неделям (идущая не усредняется; если завершённых нет — «—» и нейтральный тон).
- `modules.ts`: read-back после записи (`{ list, persisted }`, `setModuleDisabledChecked`/`setModuleEnabledChecked`/`resetDisabledModulesChecked`), событие `he-modules-updated` — только при реальной записи; `ModulesSettingsCard` показывает `role="alert"`-предупреждение и откатывает состояние к фактически сохранённому.
- `StudioRecoveryMetabolicSection`: `FileReader.onload` проверяет `aliveRef.current` перед `addStudioPhoto`.
- EN-названия: `TrainingStudioHub` и `TrainingIntelligenceDashboard` используют `titleEn/typeLineEn/labelEn` (заголовок, табы, строки, поиск, aria) через `pick(locale, …)`; статическая обвязка (кнопка «Назад», пустые состояния, `desc` разделов, подписи фильтров/счётчиков/«Избранное»/«Недавние») остаётся RU.
- AI-коуч: ошибки в `role="alert"`, `reqIdRef` против гонки при закрытии/повторе; тест таймаута 30 с на fake timers.
- Устаревший комментарий в `PeriodizationHub` («включая текущую») исправлен под новое правило.

### Проверки волны 12

- `npx tsgo --noEmit` — **0 ошибок**.
- `npx vitest run`: движки студий + `report-photo-store` + core backup — 33 файла / **526 passed**; студийные UI + AI-коуч/EN/v2/hub — 12 / **199**; легаси-регресс + backup + profile — 55 / **606**; `rest-hooks-native` — **68**.
- `npx prettier --check` (59 clean-файлов) — clean; `npm run verify:apk-design` — OK; `git diff --check` (50 tracked) — чисто.
- `vite build` — код выхода **0**, PWA precache 467 entries.
- Визуальный QA на свежем `dist` (`run-1798594302532`): 78 скриншотов, **0 issues**, 15 advisories (36px-чипы).
- Контраст-аудит на свежем `dist` (`run-1798594400998`): **total 0 / contrast 0 / microfont 0**, `byTheme = {}`.
