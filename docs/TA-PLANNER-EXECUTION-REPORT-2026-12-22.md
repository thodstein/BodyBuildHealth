# Силовой планировщик ТА/стронгмена — отчёт о выполнении W1–W9 (2026-12-22)

> Итоговый отчёт цикла реализации по `docs/TA-PLANNER-TOP-PLAN-2026-12-21.md` (W1–W9). Код, тесты, CI и доки обновлены;
> новых медицинских чисел/доз/PMID/URL без источника не добавлялось. ПЭД-слой не дозирует: `mrvMult = 1.00`, дозы не
> назначаются, красные флаги → врач. Все утверждения ниже подтверждаются командами из §5 или тестами/ссылками на файлы.

## 1. Что сделано по волнам

| Волна | Статус | Результат |
|---|---|---|
| **W1** | ✅ | **1A:** `adaptForPEDsSS` → `{ mrvMult: 1, details, label: 'none' }`; кривые/`PED_T_EQ` удалены; `enhanced` = advanced (110); тексты `ped-honesty-note`/`PED:` нейтральны (без доз/капов). **1B:** preflight в `buildSSCyclePlan` (гейты профиля: травмы/исключения/мобильность/оборудование; blocked → понятная ошибка; `faithful` не обходит safety); `checkinScore ≤2` → делод (builder + первая неделя faithful-цикла); `readinessSafety` в `StrengthSportInput`, сборка из `SS_PAIN_LOG_KEY`; `sessionLimitsFor` без ПЭД-бонусов. **1C:** `plate_pinch` («Щипковый хват блинов») и `dead_hang` («Вис на турнике») в `SS_EX_META`/`SS_TECHNIQUE`/`WHY`/инструкциях; `KNOWN_IDS` 99→101; подписи инъекций через `getExerciseMeta`; `sandbag_carry` → «Перенос мешка». |
| **W2** | ✅ | **2A:** `strength-sport-plan-source.engine.ts` (`plan.source`, `inputSnapshotHash`, детерминированный `plan.id` FNV-1a, `derivedFrom`), CSV — 16 колонок без provenance, JSON/storage/plan-edit/replan/library/import/export (печать, XLSX, ICS, Telegram, отчёт) с provenance; HRV только из `hrvHistory` (без `localStorage`/`Date.now`/`Math.random` в build path); `workMode`/`hrvHistory` в типах. **2B:** `strength-sport-program-catalog.engine.ts` (SS + read-only `external-lms`, фильтры/профиль/сравнение 2–3, provenance). **2C:** +15 циклов (итого 47: 19 ТА / 19 стронг / 9 гибрид; 26 explicit / 21 `not_stated`), +12 сплитов (итого 29). **2D:** `strength-sport-lab-map.ts` — `biomech` 92/101 и `targetMuscle` 92/101 (честные `null`: 8 snatch-id, `box_jump`, `plate_pinch`), альтернативы с причинами/приоритетом. **2E:** `--ss-*` токены (web dark/light, APK), типографика hint ≥12px, `SsIcon`, `SsWhySheet`. |
| **W3** | ✅ | **3A:** `StrengthTwoPathsHome`, `StrengthProgramCard`, `StrengthProgramCompare`, `StrengthProgramCatalogScreen`; монтаж в Constructor: «Что делаем?» → каталог/мастер/«Мои планы», `catalog-adapt` (только ss-cycle, с `cycle-current` и provenance), запись `ui_weakpoint`/`diagnostic_gate` в `plan.source.adaptations` (`origin: adapted`) только в `adapt`; ПЭД-карточка в Constructor (quality/quick), PlanView (`plan-ped-card`), Runner (`runner-ped-note`). **3B:** `strength-sport-plan-explanations.engine.ts` — `explainPlan/Week/Day/Exercise/Set`, `buildStrengthPlanExplanations`, `formatPlanExplanationsText`, `StrengthSportDecisionTrace`; `decisionTrace` из builder/cycle; без литералов PMID/DOI/URL. |
| **W4** | ✅ | **4A:** `workMode: quick|normal|pro` (Быстрый 3 шага «Старт/Сборка/План» + обязательный мини-скрин из 3 подтверждений и disabled сборки; Обычный 7; Про 8 + «Инструменты»), онбординг/переключатель/баннер скрытых не-дефолтных настроек, честные заготовки с подтверждением, PainCard `forceOpen` + `quick-safety-banner`; `workMode` в input/PlanView, не в hash/id. **4B:** `strength-sport-exercise-selection.engine.ts` (`selectExercisesForSlot`, `estimateSessionDurationMin`, `applySessionDurationCap`, `boundDecisionTrace`), `favoriteExercises`/`excludedExercises` (excluded never в builder/cycle), `allowExotic`/`avoidAxialLoad`/статусы полей TP-B-02, `sessionDurationCapMin` (20..300). **4C:** `strength-sport-params-schema.ts` — 88 спецификаций (87 top-level `StrengthSportInput` + `volumeWaveByLift`; добавлен `pedContext`), quick ⊆ normal ⊆ pro. |
| **W5** | ✅ | **5A:** `SsWhySheet` (focus-trap/Escape/возврат фокуса), кнопки «Почему?» в PlanView/Runner/LogProgress, `plan-provenance`, `runner-why`, `log-progress-evidence-note`. **5B:** «Инструменты» Pro, мини-скрин/заготовки/скрытые настройки, e2e-сценарии normal/quick/pro. **5C:** секция печати `data-print="explanations"` (L0–L3, без доз), 5-й лист XLSX «Пояснения» (additive), HTML-XLS таблица, provenance/режим в дайджесте/Telegram; CSV не изменён. |
| **W6** | ✅ | `strength-sport-ped-context.engine.ts` (`classifyPedSubstance`, `buildStrengthSportPedContext`, `PED-R1…R17`, `PED-RF1…RF10`, `PED_SUPPLEMENTS`, WADA 2026 / checked 2026-12-21, дисклеймеры; неизвестное → `PED-UNK` + все red flags; пустой контекст → PED-R1+PED-R16); `StrengthPedContextCard` — read-only вещества, фаза/contested, предупреждения/флаги/антидопинг/БАД/дисклеймер, без полей доз. |
| **W7** | ✅ | **7A/движки:** статусы полей TP-B-02 (`FIELD_STATUS` в тесте), PM-подсказка `workMaxHintFromLogs` (advisory, event/skipped не учитываются), HRV-строка в rationale, сезон без ПЭД-бонусов. **7B/UI:** поля `excluded-exercises`/`favorite-exercises`/`session-duration-cap` (20..300 + чипы), `allow-exotic`/`avoid-axial`/`tire-fixed-mass`/`bw-pullups`/`bw-dips`; `input-summary` («Что учтено / Чего не хватает / Что будет с предупреждением»); `pick-program-instead` (мост в каталог с сохранением введённого); `pm-hint-from-log` (применение только по клику); `validateStrengthSportParams` в сборке; расширенный readiness (safety/ped/lab). |
| **W8** | ✅ | `StrengthPlanVisualsCard` (полоса фаз/объёма по неделям, делод/тейпер, сеты/тоннаж, advisory готовности с evidence/«нет данных»), монтаж в PlanView, APK-секция 24 в `styles-native-strongman.css`; `#0ea5e9` в Constructor заменён токенами (`ACCENT_HYBRID`/`ACCENT`/`ACCENT_STRONG`); матрица `ss-apk-controls` расширена новыми контролами W23; визуальный прогон 390×844/1440×900 (скриншоты и `report.json` в `%TEMP%\opencode`, не в репозитории). |
| **W9** | ✅ | **9A:** `strength-sport-shared-guards.engine.ts` (`TP-C-04`/P1-6: `computeSsWeeklyBudget`, `vbtThresholdsFor`, `vbtHistLossPctFor`, `trendForLift`, `orderByMethodSS`, `collectRawWeakPoints`, `weakMultForExercise`, `resolveWeekDateTaper`); builder/cycle используют один модуль; `strength-sport-specialization.ts` комментарий ×0.92. **9B:** CI-список дополнен 24 новыми тест-файлами (15 engine `ss-w23-*` + 8 UI `ss-w23-*` + `ta-work-modes-ui`, всего 144 файла; второй проход добавил `strength-sport-ss-cycles.test.ts`); доки синхронизированы (INDEX/TOP-PLAN статусы, исторические пометки в старых доках, этот отчёт). **9C:** T-3/F-9/F-15/PAR-7/PED-12 — осознанно вне/следующий горизонт. |

## 2. Ключевые файлы

- **Новые движки:** `strength-sport-plan-source.engine.ts`, `strength-sport-plan-explanations.engine.ts`,
  `strength-sport-program-catalog.engine.ts`, `strength-sport-program-gates.engine.ts`, `strength-sport-ped-context.engine.ts`,
  `strength-sport-lab-map.ts`, `strength-sport-exercise-selection.engine.ts`, `strength-sport-shared-guards.engine.ts`.
- **Новые UI-компоненты:** `StrengthTwoPathsHome.tsx`, `StrengthProgramCard.tsx`, `StrengthProgramCompare.tsx`,
  `StrengthProgramCatalogScreen.tsx`, `StrengthPedContextCard.tsx`, `StrengthPlanVisualsCard.tsx`,
  `strength-sport-params-schema.ts`, `strength-sport-input-summary.ts`.
- **Новые данные:** 15 файлов `src/data/ss-cycles/ss-*.ts` (W2C).
- **Обновлённые ключевые файлы:** `strength-sport.types.ts`, `strength-sport-builder.engine.ts`,
  `strength-sport-ss-cycle-to-plan.engine.ts`, `strength-sport-pool.engine.ts`, `strength-sport-export.ts`,
  `strength-sport-plan-io.engine.ts`/`strength-sport-storage.ts`/`strength-sport-plan-edit.engine.ts`/`strength-sport-replan.engine.ts`/`strength-sport-plan-library.engine.ts`, `StrengthSportConstructor.tsx`,
  `StrengthSportPlanView.tsx`, `StrengthSessionRunner.tsx`, `StrengthUI.tsx`, `StrengthPainAdvisoryCard.tsx`,
  `StrengthPlansLibraryCard.tsx`, `StrengthLogProgressCard.tsx`, `StrengthTechniqueCard.tsx`,
  `strength-sport-wizard-nav.ts`, `useStrengthSportWizard.ts`, `src/styles.css`, `src/styles-native-strongman.css`,
  `e2e/ta-planner-smoke.mjs`, `.github/workflows/ci.yml`.
- **Новые тесты (24 файла):**
  - engine (15): `ss-w23-content-expansion`, `ss-w23-export-explanations`, `ss-w23-injection-integrity`,
    `ss-w23-lab-alternatives`, `ss-w23-path-b-engine`, `ss-w23-ped-context`, `ss-w23-ped-honesty`,
    `ss-w23-plan-explanations`, `ss-w23-plan-source-build`, `ss-w23-plan-source-integration`, `ss-w23-plan-source`,
    `ss-w23-program-catalog`, `ss-w23-program-gates`, `ss-w23-safety-preflight`, `ss-w23-shared-guards`;
  - UI (9): `ss-w23-params-schema`, `ss-w23-path-b-ui`, `ss-w23-ped-card`, `ss-w23-plan-explanations-ui`,
    `ss-w23-plan-visuals`, `ss-w23-program-catalog-ui`, `ss-w23-safety-preflight-ui`, `ss-w23-two-paths-ui`,
    `ta-work-modes-ui`.

## 3. Итоговые числа (сверено тестами/кодом)

- `SS_CYCLES`: **47** (19 ТА / 19 стронг / 9 гибрид; 26 explicit / 21 `not_stated`).
- `STRENGTH_SPORT_PATTERNS`: **29** сплит-паттернов.
- SS-id: **101** (`KNOWN_IDS` 99→101 после C-1; `plate_pinch`, `dead_hang`).
- Exercise Lab: `biomech` **92/101**, `targetMuscle` **92/101**; честные `null` — 8 snatch-id, `box_jump`, `plate_pinch` (target).
- Схема параметров: **88** спецификаций (87 top-level `StrengthSportInput` + `volumeWaveByLift`; добавлен `pedContext` — advisory, quick 19; ratchet в `ss-w23-params-schema.test.ts`).
- Тест-файлы зоны `test:ta`: **332** (219 engine + 113 UI); новых W23 — **24**; CI-список TA/Strong — **144** файла
  (второй проход добавил `strength-sport-ss-cycles.test.ts`).
- Новые публичные API/маркеры: `plan.source`/`inputSnapshotHash`/`decisionTrace`; `data-ss` маркеры `two-paths-home`, `path-*`,
  `catalog-*`, `work-mode-*`, `quick-ack-*`, `quick-safety-screen`, `hidden-settings-notice`, `tools`, `input-summary`,
  `pick-program-instead`, `pm-hint-*`, `plan-ped-card`, `runner-ped-note`, `plan-visuals*`, `why-sheet*`.

## 4. Осознанные решения и остаточные ограничения

- **ПЭД:** планировщик не дозирует; `mrvMult = 1.00`, `enhanced` = advanced. `PED-12` (ревизия `repo_pharma`: уровни A у ПКТ,
  «суставы/коллаген», «экстремальный рост», алиасы) — **вне зоны планировщика**, отдельная фарм-волна с evidence-проверкой.
- **PL/BB:** в каталоге только read-only витрина `external-lms` (без CTA «Адаптировать»/запуска LMS-шаблонов силами SS-движка);
  новые PL/BB-программы не выдумывались; fallback — честный empty-state.
- **`check-apk-markers.mjs`:** файл — чужой WIP (не редактировался по решению цикла); SS-гварды живут в unit-тестах
  (`ss-apk-controls` с расширенной матрицей W23, `ss-a11y-dialogs`, `ss-w23-*`).
- **Exercise Lab:** 8 snatch-id, `box_jump`, `plate_pinch` (target) — честно `null` (нет проверяемого маппинга; новые данные не
  выдумывались). `formatProgramProvenance` может дублировать «Источник:» для explicit — UI-форматтер нормализует.
- **Пояснения:** L0–L2 JSON для 16×6 ~336 КБ (ориентир 64 КБ не достигнут; время ~22.5 мс — в норме); печать ограничена
  160 узлами с явной пометкой об усечении; `handEdited` показывается только при наличии trace; legacy-планы → `dataGaps`.
- **Путь A vs B:** `cycle-to-plan` в `faithful` дословно следует шаблону (safety/preflight и делод по чек-ину ≤2 применяются,
  но builder-гарды объёма — нет); `sessionDurationCapMin`/`favoriteExercises`/`allowExotic` — путь B (builder); в схеме поле
  `sessionDurationCapMin` имеет impact «path B / builder».
- **Ревью-проход 2026-12-22 (после W1–W9):** ПЭД-профиль читается из `PHARMA_DB` (`readProfilePedSubstances` в Constructor,
  с поддержкой реальной формы профиля `settings.*`) и санитизируется (`sanitizeStrengthPedNames` в shared-guards →
  builder/cycle/снимок/хэш); safety-гейт единый (`evaluateExerciseSafetyForProfile`): builder critical-гейт не дублируется
  (`isBuilderPlan`), контест/кондиция-инъекции builder и mock-замена/`cond_day`/rationale/ mock-встреча в cycle гейтятся
  профилем, `finalizeGateProfile`/`canInjectFinalize` в finalize, `injGateProfile` в TA/SM-инъекциях; пост-финализация удаляет
  `excludedExercises` (`removedExcluded` + пересчёт итогов); чек-ин ≤2 даёт делод 1-й недели в builder (независимо от
  `autoDeload`) и в faithful-цикле; `enhanced` = advanced в `sessionLimitsFor` (24/10/5, `highVolume` ×1.2) и в прогнозе пика
  (диапазон `[0.5, 2.5]`); `pedContext` сохраняется в input/снимке и печати (`formatPedContextText`, `TRANSIENT_INPUT_KEYS`),
  печатный ПЭД-блок выводится и при одном `pedContext`; provenance в `formatPlanSourceText` выводит `engineGenerated`/`derivedFrom`
  (русские метки, неизвестные ключи — как есть); фолбэк спец-снаряда в `program-gates` проходит equipment-гейт (нет доступного —
  честный blocker); альтернативные пути сборки (сезон 2 пика, мультистарт, год из циклов, сезон PRO) получают `excludedExercises`/
  `favoriteExercises`/`allowExotic`/`avoidAxialLoad`/`tireFixedMass`/`bodyweightCapability`/`sessionDurationCapMin`/`checkinScore`/
  `readinessSafety`/`hrvZone`/`pedContext`/`peds` (`ssProfileSafetyPatch`); critical-гейт в Constructor пересчитывает итоги недель и
  производные; «Адаптировать под себя» включает `cycleMode='adapt'`; исключённые snatch/clean_and_jerk убирают `wlMeetPlan`
  (builder + cycle) и `mockMeet` (builder); `.ss-apk-done` min-height 44px, `ped-honesty-note` 12px/0.86;
  `StrengthPedContextCard` — `React.useId()` для list ID; комментарии схемы и заголовок теста XLSX синхронизированы (88 спек, 5 листов).
- **Остаточные P2 закрыты (второй проход, 2026-12-22):**
  - **HRV-паритет `cycle↔builder`:** общий `ssRecoveryMultWithHrv` в `strength-sport-shared-guards.engine.ts` (EWMA
    `hrvReport` только из `input.hrvHistory`, ≥7 конечных положительных чисел; та же математика/нота); builder использует
    helper вместо inline-кода; `cycle-to-plan` передаёт `recoveryMult` в `computeSsWeeklyBudget` и добавляет ноту
    `HRV-история (...)` в rationale; при отсутствии/короткой истории поведение прежнее; тест на равенство `weeklyBudget`
    builder↔cycle и снижение при неблагоприятной истории. Ревью-P2: одиночный `hrvMs` больше не передаётся в
    `computeRecoveryMultiplier` (он читал `localStorage['he_hrv_log']` через `hrvSignalFromStore` → недетерминизм
    worker/main); HRV-сигнал в build path — только из `hrvHistory`; тест «storage seed + hrvMs → builder/cycle/worker
    байт-в-байт»; в схеме `hrvMs` переведён в `effect: 'snapshot'` (snapshot 4 вместо 3, quick/advisory/none без изменений).
  - **`mockMeet` цикла при исключённых рывке/толчке:** подтверждено, что `mockAllowedByProfile` (гейт по `gateProfile` с
    `excludedExercises`) уже скрывает `mockMeet`/`mockMeetWeek`/`mockMeetWarnings` и mock-сессию; добавлен регрессионный
    тест на `excludedExercises: ['snatch']` и `['clean_and_jerk']` + контроль без исключений.
  - **Коллизия `plan.id` в годовом плане:** `buildAnnualFromSSCycles` отслеживает использованные id; при совпадении
    (повтор цикла при `progressBetweenBlocks:false` без `startDate`) блок получает детерминированный суффикс
    `${id}_b${n}` (n по позиции, с гарантией уникальности); `source`/`inputSnapshotHash` не меняются; одиночный цикл
    сохраняет прежний детерминированный id; тесты на уникальность/детерминизм.
  - **`program-gates`:** `avoidAxialLoad` теперь реальный конфликт (`GateConflictType 'axial'`) — `evaluateProgramForProfile`
    строит замены только на неосевые упражнения (`candidateFullyAllowed` отсекает осевые, `STRONG_FALLBACK`-цель
    проверяется), `adaptSSCycleTemplateForProfile` адаптирует шаблон; при отсутствии неосевой замены (и без блокирующих
    причин) — честный warning, не blocker (согласовано с `preferNonAxial` пула); неизвестное каталогу SS упражнение при
    явном списке оборудования — warning «проверка инвентаря пропущена (не блок)», fail-open сохранён; тесты на 3 сценария.
  - **ПЭД-блок экспорта (W6C):** `buildPedExportContext`/`pedExportFullText` — при `peds` или одном `pedContext` полный
    ПЭД-текст с предупреждениями `PED-R*` (источники/уровень, без доз и имён веществ профиля) выводится: в печати
    (`data-print="ped-context"`, `<b>ПЭД-контекст:</b>`), в XLSX/HTML-XLS на листе «Происхождение» additive-строка
    `ПЭД-контекст` (5 листов и CSV 16 колонок не изменены), в дайджесте/Telegram (`buildProvenanceShareText`: short + ID
    предупреждений, без раздувания URL); `baseStrengthDigest`/`buildStrengthShareHash` не тронуты; без ПЭД-контекста
    блока/строки нет; тесты на печать/XLSX/дайджест/Telegram/контроль.
  - **Проверки второго прохода:** точечно 14 файлов / 294 теста passed; CI-список TA/Strong расширен
    `strength-sport-ss-cycles.test.ts` (144 файла); финальный полный `npm run test:ta` — см. §5.
- **Quick-режим:** мини-скрин показывает текущие значения (инвентарь/травмы/даты) без редактирования на месте; редактирование —
  в «Обычном»/«Про»; ack сбрасываются при изменении соответствующих полей. Онбординг неблокирующий.
- **PM-подсказка:** берёт записи последнего `planId` из журнала; без `planId` не показывается; применение только по клику.
- **Осознанно вне/следующий горизонт:** T-3 (разбиение Constructor/PlanView), F-9, F-15, PAR-7 (+20–40 id), CV/LLM/wearable,
  ревизия `repo_pharma` (`PED-12`). **Статус на 22.12.2026:** закрыто третьим проходом — см. §7
  (`TA-PLANNER-RESIDUALS-CLOSURE-2026-12-22.md`, `PHARMA-LAYER-PED12-AUDIT-2026-12-22.md`). **W9B-решения:** `C-3` (source на уровне упражнений) — не добавляли, проверяемых данных нет
  («нет данных»); `TP-A-09` — новые 15 циклов честно `not_stated` в `provenance` (итог 26 explicit / 21 `not_stated`, авторы/URL
  не выдумывались); `PED-11` — ПЭД-док актуален на 21.12.2026 (WADA List 2026 проверен 21.12.2026, 66 источников); `PAR-4` — 24 новых
  тест-файла W23 + parity-тесты shared guards + расширенная матрица `ss-apk-controls`.

## 5. Проверки и доказательства

Итоговые прогоны после правок ревью (логи — `%TEMP%\opencode\ta-*.log`, в репозиторий не коммитятся):

- `npm run type-check` (`tsc 6.0.3 --noEmit`) → **EXIT 0**, 0 ошибок.
- `npm run test:ta` (332 файла, `--maxForks=1`, финальный прогон) → **332 passed / 4208 tests passed, EXIT 0** (651 с).
  Промежуточный полный прогон после правок ревью дал 330 passed / 4205 passed и 2 проблемных файла (3 теста):
  `ss-wave18-derived-finalize` (hammer curl при `['barbell','other']` — исправлено: `canInjectFinalizeSafeOnly` для hammer
  поверх `hasDumbbellEquip`) и `ss-w23-injection-integrity` (кондиция при enhanced=24 сетах — фикстура разделена на prehab-
  и cond-планы); оба файла перепроверены (14/14 и 4/4) и вошли в финальный зелёный прогон.
- Точечно после правок ревью (все passed): `ss-w23-safety-preflight` (17), `ss-w23-safety-preflight-ui` (5),
  `ss-w23-program-gates` (11), `ss-w23-two-paths-ui` (17), `ss-w23-ped-card` (11), `ss-w23-params-schema` (14),
  `ta-work-modes-ui` (21), `ss-wave16-gym-profiles` (22), `ss-w23-plan-source*` (62), `ss-w23-export-explanations` (10),
  `ss-w23-plan-explanations-ui` (14), `ss-wave18-derived-finalize` (14), `ss-w23-injection-integrity` (4),
  `ta-pro-engines-2026-11`.
- `node e2e/ta-planner-smoke.mjs` → **OK (EXIT 0)**: TA plan flow (build → plan cards → export/library → quality), 0 page/React errors.
- `npm run verify:apk-ci` → **OK**: «[check-apk-workflow] OK: гейты по env, пути keystore совпадают с gradle.»
- `npm run verify:apk-design` → **OK**: «[check-apk-markers] OK: all APK design markers in place.»
- Prettier по 133 изменённым/новым файлам → OK (0 изменений после `--write`), повторно по 15 файлам правок ревью → ok;
  `git diff --check` → EXIT 0.
- Визуальный прогон 390×844/1440×900 (10 скриншотов, `report.json` в `%TEMP%`, 0 ошибок) выполнен в W8 до правок ревью;
  правки ревью — тексты/токены/safety-гейты без новых экранов; `ss-apk-controls` и `ss-a11y-dialogs` зелёные в полном `test:ta`.
- Ревью (`reviewer`, read-only): P0/P1 исправлены (см. §4), остаточные P2 зафиксированы там же.

### Второй проход — закрытие остаточных P2 (2026-12-22)

- `npm run type-check` (`tsc 6.0.3 --noEmit`) → **EXIT 0**, 0 ошибок.
- `npm run test:ta` (332 файла, `--maxForks=1`, финальный прогон после всех правок) → **332 passed / 4218 tests passed,
  EXIT 0** (856 с). Промежуточный полный прогон после W1–W4 (до `hrvMs`-правки ревью) — 332 passed / 4217 passed, EXIT 0.
- Точечно: 14 файлов / 294 теста (W1–W4), затем 8 файлов / 164 теста после ревью-правки `hrvMs` — passed.
- `node e2e/ta-planner-smoke.mjs` → **EXIT 0**: `[e2e:ta-planner] OK (vite dev): TA plan flow (build → plan cards →
  export/library → quality) passed, 0 page/React errors.`
- `npm run verify:apk-ci` → **OK** (`гейты по env, пути keystore совпадают с gradle.`); `npm run verify:apk-design` →
  **OK** (`all APK design markers in place.`); Prettier по изменённым файлам — clean; `git diff --check` → EXIT 0.
- `reviewer` (read-only): найден P2 `hrvMs → хранилище` — исправлен (одиночный `hrvMs` больше не передаётся в
  `computeRecoveryMultiplier`; тесты storage-independence/worker-parity); P3 CI-список — добавлен
  `strength-sport-ss-cycles.test.ts` (144 файла); P3-пробелы тестов закрыты (helper unit, known-id warning).
- `verifier` (read-only): **PASS** — 8 файлов / 151 тест (на момент проверки), `verify:apk-*`, `git diff --check`,
  семантика всех 6 движков и отсутствие посторонних файлов в нашем диффе подтверждены.

## 6. Коммит и пуш

- Закоммичено и запушено в `origin/main` 2026-12-22 (обычный fast-forward push без force); в коммит вошли только файлы
  TA/стронг-планировщика (W1–W9 + правки ревью): `src/engines/strength-sport/**`, `src/data/ss-cycles/**`,
  `src/ui/screens/strength-sport/**`, `src/ui/screens/TrainingScreen_parts/__tests__/{cycle-catalog-arm-ss,manual-library-arm-ss}.test.tsx`,
  `src/engines/__tests__/arm-ss-cycle-matrix.test.ts`, `src/styles.css` (только `--ss-*`), `src/styles-native-strongman.css`,
  `e2e/ta-planner-smoke.mjs`, `.github/workflows/ci.yml`, `docs/TA-PLANNER-*.md`, `docs/prototypes/ta-strong-planner-2026-12-21.html`.
- Чужие WIP-файлы (ARM-доки, `.opencode/*`, nutrition, `styles-native.css`, `tsc-out.txt`, `docs/AGENTS-MEMORY.md` и т.п.)
  в коммит не включались.
- Хэш коммита и вывод push — в `git log -1` / `git show --stat HEAD`.
- Второй проход (закрытие остаточных P2) — отдельный коммит поверх `b1548f439`, также запушен в `origin/main`
  fast-forward: 6 движков `src/engines/strength-sport`, 4 тест-файла (`ss-w23-safety-preflight`, `ss-w23-program-gates`,
  `ss-w23-export-explanations`, `strength-sport-ss-cycles`), `strength-sport-params-schema.ts` + его тест,
  `.github/workflows/ci.yml` (144 файла), 3 TA-дока. Посторонние WIP-файлы в оба коммита не входили.

## 7. Третий проход — закрытие остаточных пунктов (2026-12-22)

> Детали решений и остаточных ограничений — `docs/TA-PLANNER-RESIDUALS-CLOSURE-2026-12-22.md`;
> PED-12 — `docs/PHARMA-LAYER-PED12-AUDIT-2026-12-22.md`; F-9 — `docs/TA-PLANNER-F9-REPEATING-WEEKS-2026-12-22.md`.

- **PED-12 (фарм-слой, вне планировщика):** ревизия по §4.7 PED-LAYER: `support-dosing` — уровень `C` + маркеры
  off-label/низкого качества для 8 ПКТ/гормональных препаратов (дозы не менялись); `aas-support-protocols` —
  `pct-serm`/`pct-hcg-bridge` уровень `C` с верифицированными PMID §8; `pharma-db` — убраны «укрепление
  суставов/синтез коллагена» (нандролон, включая `COLLAGEN_SYNTHESIS`), «экстремальный рост» (тренболон), каберголин
  как routine synergy/conflict, недоказанные интервалы/пороги/длительности; `trena.name` содержит `Turinabol`
  (алиас `turinabol`→`trena`, файлы оставлены в однострочном формате для парсера `repo_pharma`); `evidence-dosage-db`
  — off-label-оговорки у hCG/тамоксифена/анастрозола/каберголина без изменения чисел/ссылок; `ped-class-matrix`,
  `drug-interactions`, `pharma-interactions.engine.ts` — интервалы/пороги/дозы в алертах 19-нор и HCT заменены
  на «по назначению врача»; новый тест-гард `src/data/__tests__/pharma-layer-ped12.test.ts` (29 тестов).
  По ревью дополнительно: классовые инструкции нандролона/тренболона в `pharma-interactions.engine.ts` без
  «суставов/коллагена» и PRL-интервалов/доз; `dht_inject`/`testosterone`/`oral_17aa`/`trenbolone` описания без
  точных T½/порогов/длительностей; `mesterolone`/`sarm`/`hCG timing`/`ped-class-matrix` пороги и
  `drug-interactions` anastrozole+statin без недоказанных интервалов; `support-category-data.ts` (deca) без
  «синтез коллагена»; описания всех записей `PHARMA_DB` проверяются тестом.
- **T-3 (безопасный рефакторинг):** `strength-sport-plan-edit.engine.ts` 1509→142 (barrel + 5 подмодулей),
  `strength-sport-finalize.engine.ts` 1558→1180 (+ `classification`/`report`/`finalize-measure`/`finalize-week`),
  `StrengthSportConstructor.tsx` 9061→8390 и `StrengthSportPlanView.tsx` 6494→5484 (вынесены неохраняемые
  guard-тестами хелперы/компоненты/шаги). Публичные API/поведение/тесты не менялись; блоки под source-guard'ами
  оставлены осознанно (остаток на отдельную волну).
- **F-15 (RU/EN):** `strength-sport-i18n.ts` (словарь RU→EN, `SS_I18N_KEY_STRINGS`, `ssT`, `useSsT`),
  `StrengthSportLocaleToggle.tsx` (RU/EN, `data-ss="ss-locale-*"`, `aria-pressed`, ≥44px), перевод ключевых строк
  шапки/шагов/режимов/кнопок/заголовков плана (дефолт RU байт-в-байт); тест `ss-i18n-2026-12-22.test.tsx` (5 тестов).
- **F-9 / PAR-7 / CV/LLM/wearable:** F-9 — дизайн-решение (repeating weeks не внедряем, дизайн/критерии на будущее);
  PAR-7 — расширение **101→121** SS-id (+20 аксессуаров с полным контентом `SS_EX_META`/`SS_TECHNIQUE`/`WHY`/
  инструкции/каталог/Lab-алиасы, Exercise Lab 112/121, guard-счётчики и UI-подсказки обновлены); E-2/E-3 — подтверждён
  anti-scope (CV/облако/LLM/wearable без данных/продукт-решения не добавлялись).
- **Визуальный QA (Playwright, temp):** 390×844 / 1440×900 — 6 скриншотов (`01-split-390`, `02-plan-390`,
  `03-plan-explain-390`, `04-plan-exports-390`, `05-plan-1440`, `06-split-1440`) + `report.json` в
  `%TEMP%\opencode\ta-visual-2026-12-22\`: `ok: true`, overflow 0, `pageErrors: 0`, `fatalConsole: 0`,
  EN-заголовок меняется (`hasEnglishTitle: true`).
- **Точечные проверки третьего прохода:** `npm run type-check` → **EXIT 0**; PED-12: 29 тестов + 16 связанных
  файлов/514 тестов + 11 файлов/157 тестов + `src/data` 40 файлов/474 теста + `src/core` 107 файлов/1469 тестов
  passed; T-3: движки 23/400 + UI 24/284 + 2/18 + после F-15 18/221 passed; `node e2e/ta-planner-smoke.mjs` →
  **EXIT 0** (`TA plan flow ... passed, 0 page/React errors`); `npm run verify:apk-design` → OK; `npm run verify:apk-ci`
  → OK; Prettier по изменённым файлам (кроме legacy-однострочных `pharma-db/*.ts`, сохранённых для `repo_pharma`) →
  clean; `git diff --check` → 0; CI-список TA/Strong расширен двумя тестами (146 файлов).
- **Финальный полный прогон:** `npm run test:ta` (333 файла, `--maxForks=1`, лог
  `%TEMP%\opencode\ta-pass3b-testta.log`, после правок ревью) → **333 passed / 4223 tests passed, EXIT 0** (1030 с);
  первый прогон третьего прохода до правок ревью — тоже 333/4223, EXIT 0 (876 с). Новый
  `ss-i18n-2026-12-22.test.tsx` вошёл в зону `test:ta` (332→333 файла), `pharma-layer-ped12.test.ts` — в `src/data`
  (29 тестов); после финальной чистки словаря `ss-i18n-2026-12-22.test.tsx` перепроверен точечно — 5/5 passed.
- **Ревью/независимая проверка:** `reviewer` (read-only): P0/P1 нет; P2/P3 (T½/курсы в `pharma-db`, `Благоприятен для
  суставов/коллаген` в `pharma-interactions.engine.ts`, узкое подключение F-15/мёртвые ключи, числа в доках, лишние
  импорты, недоказанные пороги, тесты на алерты, range hitbox 44px) — исправлены. `verifier` (read-only): после правок
  **PASS** (type-check, APK-гейты, 4 файла/59 тестов, Prettier, diff-check; замечания P3 — конвенция подсчёта строк
  исправлена в доках, остаточные легаси-числа перечислены в `PHARMA-LAYER-PED12-AUDIT` §4, лишние импорты при
  выключенном `noUnusedLocals` — гигиена на будущее).
- **Коммит и пуш:** только файлы третьего прохода (PED-12, T-3, F-15, F-9/PAR-7/CV-LLM-wearable docs, CI-список 146,
  тесты); чужие WIP-файлы не включались; хэш и вывод push — в `git log -1` / `git show --stat HEAD`.

## 8. Финальный проход (23.12.2026) — доведение остатков до нуля

> Сводка решений — `docs/TA-PLANNER-RESIDUALS-CLOSURE-2026-12-22.md` §4–§7; PED-12 — `docs/PHARMA-LAYER-PED12-AUDIT-2026-12-22.md`.

- **T-3 (финальный сплит):**
  - `strength-sport-finalize.engine.ts` 1180 → **431** + `strength-sport-finalize-advisories.ts` (200),
    `-prehab.ts` (490), `-mrv.ts` (292); снимок 38 сценариев finalize до/после — байт-в-байт (SHA256 совпал),
    26 файлов/448 тестов passed.
  - `StrengthSportConstructor.tsx` 8390 → **6677**: `strength-sport-season-controller.ts` (1034),
    `StrengthSportSeasonCard.tsx` (499), `StrengthSportExportStep.tsx` (232), `StrengthSportQualityStep.tsx` (344),
    `StrengthSportCheckinCard.tsx` (117), `StrengthSportEquipmentHealthCard.tsx` (276); `loadTAAnnualOverlay()`/
    `loadSMAnnualOverlay()` оставлены в Constructor; `build`/params/athlete/split/plan-обёртки и `msgTimerRef` — там же.
  - `StrengthSportPlanView.tsx` 5484 → **4467**: `useStrengthSportPlanHistory.ts` (266),
    `useStrengthSportPlanAnnualHistory.ts` (164), `useStrengthSportPlanLive.ts` (280), `useStrengthSportPlanUi.ts`
    (240), `useStrengthSportPlanActions.ts` (615), `strength-sport-planview-derived.ts` (115); JSX после `return (`
    байт-в-байт идентичен HEAD; 14 файлов/151 тест passed.
  - Guard-тесты обновлены на файлы-владельцы/конкатенацию без ослабления: `ss-wiring`, `ss-wave13`, `ss-wave-tire-season`,
    `ta-export-actions-unified`, `ta-p0-ui`, `strongman-audit-2026-10-ui`, `ta-wave3-ui`, `ta-tools-deeplinks`,
    `ss-w23-path-b-ui`, `ss-w23-two-paths-ui`, `ta-vbt-decision`, `planner-vbt-removed`; 29 файлов/312 тестов passed.
    `scripts/check-apk-markers.mjs`: маркеры `printHtmlApk`/`saveTextFileApk`/`shareOutcomeLabel` переведены на
    `strength-sport-season-controller.ts`, `copyText` — там же и в Constructor.
- **F-15 (расширение RU/EN):** переведены 7 вынесенных компонентов (`OutsideStep`, `ToolsStep`, `GymProfilesBlock`,
  `PlanDraftInputs`, `SsWhyNodeView`, `PlanWeeksCompareCard`, `PlanWlMeetCard`), словарь `strength-sport-i18n.ts`
  расширен, `ss-i18n-2026-12-22.test.tsx` — 6 тестов (добавлен EN/RU-тест OutsideStep), 7 файлов/88 тестов passed.
- **PED-12 (добор):** убраны проценты в механизмах SARMs/CYP3A4 и «HbA1c каждые 4 нед» в `monitoring` инсулина
  (`pharma-interactions.engine.ts`); `ped-class-matrix.ts` отформатирован Prettier; тест-гард расширен проверкой
  `PHARMA_DETAILS` AAS/ПКТ → **35 тестов**; связанные 6 файлов/288 тестов passed, `src/data` — 40/484.
- **PAR-7 (фикс после расширения):** у 6 новых id `movementPattern: 'isolation'` заменён на валидные значения
  `MovementPattern` (`isolation_legs_ham`/`isolation_shoulders`/`isolation_back`/`isolation_glutes`);
  `exercise-catalog-ta-supplement.ts` возвращён к компактному однострочному формату (+21 строка к HEAD).
- **Проверки финального прохода:**
  - `npm run verify:apk-design` → `[check-apk-markers] OK: all APK design markers in place.`
  - `npm run verify:apk-ci` → `[check-apk-workflow] OK: гейты по env, пути keystore совпадают с gradle.`
  - `node e2e/ta-planner-smoke.mjs` → **EXIT 0**: `TA plan flow (build → plan cards → export/library → quality) passed,
    0 page/React errors.`
  - Prettier по 64 нашим файлам → clean (единственное исключение — намеренно компактный однострочный
    `src/core/exercise-catalog-ta-supplement.ts`); `git diff --check` → EXIT 0.
  - `npm run type-check`: в первом финальном прогоне → EXIT 2 с единственной ошибкой
    `src/ui/screens/TrainingScreen_parts/TempoTab.tsx(886,39)` (`explosive` не входит в `TempoPayload`) —
    посторонний файл из коммита другой сессии `1a2416355` (Wave TR-H2), не входил в наш дифф; в наших файлах
    ошибок 0 (подтверждено scoped-tsc воркеров). Параллельная сессия закоммитила и запушила фикс
    `8afb0633e fix(types): TempoPayload.explosive`; после правок по ревью наш повторный `npm run type-check` →
    **EXIT 0** (494 с).
  - Финальный полный `npm run test:ta` (333 файла, `--maxForks=1`, лог `%TEMP%\opencode\ta-pass4-testta.log`) →
    **333 passed / 4224 tests passed, EXIT 0** (664 с); повтор после правок по ревью
    (`ta-pass4b-testta.log`) → **333 passed / 4224 tests passed, EXIT 0** (607 с).
  - Визуальный QA (Playwright, `%TEMP%\opencode\ta-visual-2026-12-22.mjs`): 390×844 и 1440×900 — **6 скриншотов**,
    `ok: true`, overflow 0 во всех 5 размерных проверках (`offenders: []`), `pageErrors: 0`, `fatalConsole: 0`,
    EN-переключатель меняет заголовок (`hasEnglishTitle: true`).
- **Ревью/независимая проверка финального прохода:**
  - `reviewer` (read-only): P0/P1 нет; P2 — `SS_HOSTILE_FILES` в `scripts/check-apk-markers.mjs` не сканировал новые
    `.ts`-контроллеры/хуки (исправлено: все не-тестовые `.ts`/`.tsx` strength-sport); P3 — неполные owner-списки в
    guard-тестах (`ss-wave13`, `planner-vbt-removed`, `ta-vbt-decision`, `ss-w23-two-paths-ui` — расширены),
    остаточные протокол-строки в `ped-class-matrix.ts` (`3р/сут`, «ежедневно» — заменены, гард ловит «ежедневно»),
    мёртвый локальный `checkinScore` в `strength-sport-season-controller.ts` (удалён). Повторный `reviewer`-прогон
    после правок не запрашивался; изменения покрыты таргетными тестами (8 файлов/129 тестов passed) и полным
    `test:ta`.
  - `verifier` (read-only): **PASS** — 64/64 файлов нашего списка валидны, чужих в списке нет; `git diff --check` 0,
    Prettier clean (кроме намеренно компактного `exercise-catalog-ta-supplement.ts`), 10 таргетных файлов/166 тестов
    passed, `verify:apk-design`/`verify:apk-ci` OK, `type-check` exit 0, семантика finalize/JSX PlanView/+21 строка
    каталога/APK-маркеров подтверждена, новых PMID/URL/доз/TODO/console.log нет.
- **Коммит и пуш финального прохода:** только файлы списка прохода (T-3/F-15/PED-12/PAR-7 + доки); чужие WIP-файлы
  (включая `.opencode/*`, `AGENTS.md`, `docs/AGENTS-MEMORY.md`, `DashboardScreen*`, `PharmaCourseScreen`,
  `SupplementClinicScreen_parts/shared.ts`, `styles-native.css` и др.) не включались. К моменту нашего коммита
  параллельная сессия уже закоммитила и запушила свои изменения (`1a2416355`…`ec40fd69b`, включая `8afb0633e
  fix(types): TempoPayload.explosive`), `origin/main == HEAD`; наш коммит лёг поверх и запушен fast-forward
  (обычный push, без force). Хэш — `git log -1`.

## 9. `/max`-проход (23.12.2026, 09:00) — добивание остатков

> Сводка — `docs/TA-PLANNER-RESIDUALS-CLOSURE-2026-12-22.md` §8; PED-12 — `docs/PHARMA-LAYER-PED12-AUDIT-2026-12-22.md`.

- **F-15:** покрытие RU/EN — 10 → **50 из 65** не-тестовых UI-файлов, **2564** `L()` (было 169), словарь 243 ключа
  (+126). Переведены: 5 вынесенных компонентов; `SsWhyNodeView` (реактивный fallback через `useSsT()` на рендере);
  `StrengthSportConstructor`/`StrengthSportPlanView`/`strength-sport-season-controller`/planview-хуки/
  `useStrengthSportWizard`; 22 карточки/экрана; `StrengthSessionRunner`/`StrengthLogProgressCard`/`TaAuditCards`/
  `StrengthPedContextCard`/`StrengthPainAdvisoryCard`/`StrengthTechniqueCard`/`StrengthMeetDay`/
  `StrengthProgramCatalogScreen`. RU-вывод байт-в-байт; guard-атрибуты (`label="Время сессий"`, `label="Режим волны"`,
  `aria-label="Дата пика"`, `Entry total (кг)`, `Фаза цикла`, `Объём masters`, `Категория IWF`, `aria-label="GPP,
  недель"`, `aria-label="Переход, недель"`, `placeholder="кг"/"повт"/"RIR"`, `ariaLabel` попыток) оставлены
  литералами; `ss-wave13`/`ss-wave-tire-season` расширены на `L('...')` без ослабления; `ss-i18n` — 10 файлов/
  129 тестов (включая EN/RU CheckinCard и реактивность `SsWhyNodeView`).
  Остаточная граница (не data/UI-хром): `strength-sport-params-schema`, `strength-sport-wizard-nav`,
  `StrengthUI` label-maps, `StrengthGlossaryCard`/`StrengthCyclesGuideCard`, `strength-sport-input-summary`, helpers
  и строки движков/рационале — RU (честно, без выдуманных EN-переводов справочных данных).
- **PED-12 (пересмотрено 23.12.2026 — см. §10):** в `/max`-проходе `RECOMMENDATIONS_DB` — 46/86 `text` были
  переписаны без препаратов/доз; по уточнению пользователя это отменено: дозы/схемы восстановлены дословно и
  оформлены медицински (§10). `recId`/`riskId`/`level`/`title`/порядок не менялись.
- **По ревью pass-5 (исправлено):** персист `plan.rationale`/`adaptations`/`nut.note` возвращён к каноническому
  RU (EN на рендере); EN-утечки Constructor закрыты через `SS_WM_LABEL_EN`/`SS_MODE_EN`/`SS_GOAL_EN`/`SS_LEVEL_EN`/
  `SS_MOBILITY_EN` и `L(ruLabel(ZONE_RU, zone))`; `useSsT().L` стабилизирован `useCallback([locale])`, wizard-
  эффекты зависят от `L`; `shareOutcomeLabel(out, locale)` (export + 2 в season-controller); `attemptCardLine(input,
  locale)` (движок + TaReferencePanel/PlanWlMeetCard); PED-гард усилен (`мин|сек|%|табл`, `N раз в`),
  `REC_LIVER_FATTY_LOW` без минут; `ss-i18n` — 14 тестов. `reviewer`: P0/P1 нет, P2/P3 закрыты; `verifier`: **PASS**.
- **Проверки `/max`-прохода:** `npm run type-check` → **EXIT 0** (121–133 с, в т.ч. после правок ревью);
  `npm run verify:apk-design` → OK; `npm run verify:apk-ci` → OK; `npx prettier --check` по 57 файлам → clean;
  `git diff --check` → 0; `npm run test:ta` (333 файла, `--maxForks=1`, финальный прогон после правок ревью, лог
  `%TEMP%\opencode\ta-pass5b-testta.log`) → **333 passed / 4232 tests passed, EXIT 0** (643 с); таргетно после
  последнего L-фикса ACWR-зон — 5 файлов/85 тестов passed; `node e2e/ta-planner-smoke.mjs` → **EXIT 0**,
  `TA plan flow ... passed, 0 page/React errors.`; визуальный QA (`%TEMP%\opencode\ta-visual-2026-12-22.mjs`) →
  `ok: true`, 6 скриншотов, overflow 0, `pageErrors: 0`, `fatalConsole: 0`.
- **Коммит и пуш `/max`-прохода:** только файлы прохода (F-15 UI-файлы, `support-category-data.ts`,
  `pharma-layer-ped12.test.ts`, `PHARMA-LAYER-PED12-AUDIT`, TA-доки); чужие WIP (TrainingScreen-зона, `.opencode/*`,
  `AGENTS.md`, `docs/AGENTS-MEMORY.md`, `planner-bridge.ts`, `tsc-out.txt` и т.п.) не включались; коммит поверх
  актуального `origin/main`, push fast-forward без force; хэш — `git log -1`.

## 10. Мед-форма доз и схем (23.12.2026) — пересмотр PED-12 по уточнению пользователя

> Пользователь: «дозировки и схемы должны остаться, остаться, но быть в правильном медицинском виде» (выбран
> объём «Везде»: `RECOMMENDATIONS_DB` + протоколы поддержки + калькулятор поддержки + реестры). Документы:
> `docs/PHARMA-LAYER-PED12-AUDIT-2026-12-22.md` §2.8–§2.10, §4.

- **Единый медицинский формат:** `src/data/medical-protocol-meta.ts` — `MedicalFrame` (показание, статус
  Rx/справочно, противопоказания, мониторинг, доказательность, источник, дисклеймер), `appendMedicalFrame`,
  `formatMedicalFrame`, `medicalRowNote`, `isRxProtocolText`; fallback-значения честные («нет данных в реестре
  приложения», «индивидуально, определяет врач», «источник/доказательность не указаны») — без выдуманных фактов;
  5 тестов.
- **`RECOMMENDATIONS_DB`:** все 46 ранее вычищенных `text` восстановлены дословно (дозы/схемы на месте) +
  мед-обрамление `appendMedicalFrame`; 28 Rx / 18 справочных; опциональные поля `Recommendation`
  (`rx`/`indication`/`contraindications`/`monitoring`/`evidence`/`source`/`disclaimer`); `RiskOverview` рендерит
  `data-rec-medical` под каждой рекомендацией; `pharma-layer-ped12` — **43 теста**; `risk-recommendations-fix` — 4.
- **Протоколы поддержки:** `supportProtocolsShared.tsx` — `RxBadge` (`data-rx-badge`), `data-medical-note` в
  `ItemRow`/`ItemRowTriage`/`renderRow`/`renderPhase` (Rx/справочно + «дозу/схему, противопоказания и мониторинг
  определяет врач» + доказательность только из явной метки), `ProtocolMedicalDiscipline` (`data-medical-discipline`);
  `SupportProtocols.tsx` монтирует её в детальном виде; 30 модулей и их дозы/схемы/пороги не менялись.
- **Калькулятор поддержки и реестры:** `support-medical-meta.ts` (`getSupportMedicalMeta` из существующих
  `SUPPORT_DOSING`/`EVIDENCE_DOSAGES`/`SUPPORT_CATALOG_DATA`/`DEFAULT_DOSAGES`), `prescriptionOnly`/`isPrescriptionSupportId`
  в `support-dosing.ts`, флаги `prescriptionOnly` в `aas-support-protocols.ts` (pct/insulin) и `evidence-dosage-db.ts`;
  `PlanSubstance`/`phaseAssignedDrugs` получают `prescriptionOnly`/`medicalFields`/`medicalSummary`/`rx`;
  `buildSubstances` добавляет `doseDisclaimer` всем Rx/medicine; `CalcSubstanceDetail` — бейдж `data-substance-rx`
  и блок `data-substance-medical`; `Calc.mapper` прокидывает поля; `SupportScreen` рендерит `MedicalDisclaimer`.
- **Проверки:** `npm run type-check` → **EXIT 0**; `src/data` → **42 файла / 503 теста passed**;
  `src/engines/__tests__` + `support-plan` (support/pharma/ped/interaction/female/calc/risk) → **56 файлов /
  1162 теста passed**; UI-набор (`src/data`, `support-plan`, `support-hub`, `SupportScreen_parts/__tests__`,
  `Calculator`, `RiskScreen_parts`, `risk-recommendations-fix`) → **194 файла / 1627 тестов passed** (после фикса
  `fontSize: 8→10` нового Rx-бейджа); `node e2e/support-hub-smoke.mjs` → **OK** (vite preview, 390×844, docScroll
  390/390); `node e2e/support-a11y-audit.mjs` → **`ok: true`, 0 findings**; `verify:apk-design`/`verify:apk-ci` → OK;
  `git diff --check` → 0. Prettier: 20/25 файлов clean; 5 изменённых legacy-компактных файлов
  (`engine.ts`, `Calc.mapper.tsx`, `RiskOverview.tsx`, `SupportProtocols.tsx`, `supportProtocolsShared.tsx`) были
  не-Prettier и на HEAD — правки внесены минимально (без переформатирования, суммарно +109/−13 строк).
- **Честные границы:** живые PubMed/DailyMed из среды недоступны (DNS) — новые PMID/источники не добавлялись;
  противопоказания/мониторинг/источник берутся только из существующих реестров, при отсутствии — честные fallback;
  модули протоколов с собственным inline-рендером получают общий мед-блок в шелле и существующие гейты, а не
  per-row бейдж; алерты/ответы ассистента (`pharma-interactions.engine.ts`, `assistant.engine.ts`, `ped-class-matrix.ts`)
  остаются врач-направленными без дозовых протоколов (не протоколы поддержки/калькулятор); позже (в §11, вторая часть
  23.12.2026) дозовые ориентиры возвращены туда в медицинском обрамлении.

## 11. Мед-форма доз и схем — вторая часть (23.12.2026, `/max` 14:30) + клиническая вычитка реестров

> Продолжение §10 по той же вводной пользователя: дозы/схемы остаются в медицинском виде. Документы:
> `docs/PHARMA-LAYER-PED12-AUDIT-2026-12-22.md` §2.8/§2.11/§3/§4, `docs/SUPPORT-DOSES-CLINICAL-REVIEW-2026-12-23.md`.

- **Алерты и рекомендации (`src/engines/pharma-interactions.engine.ts`):** все 22 `recommendation` вернули
  дозовые/схемные/пороговые ориентиры из pre-PED-12 (19-nor → PRL каждые 2 нед + каберголин 0.25 мг 2р/нед при
  PRL >20 нг/мл; оралы + высокий тест → TUDCA 1000 мг + NAC 1200 мг/сут, АЛТ/АСТ/ГГТ/ЩФ каждые 2 нед; SARMs + ИА →
  анастрозол 0.25 мг 2р/нед при E2 >40 пг/мл, Э2 через 10 дней; болденон + трен → HCT >54% (♀ >52%), кровопускание
  300–500 мл, L-теанин 200 мг + магний 400 мг/сут; 2+ орала → TUDCA 1000 + NAC 1800 + силимарин 280 мг/сут;
  GH + инсулин → HbA1c каждые 4 нед, пик GH 3–5 ч; высокий тест + GH → натрий <3 г/сут, спиронолактон 25 мг/сут
  осторожно (калий); SERM + ароматизация → E2 >50 пг/мл, анастрозол 0.25 мг 2р/нед, тамоксифен 20 мг/сут; и т.д.);
  `getClassInstructions` (8 классов) и `getCourseRecommendations` (4 блока) вернули дозы/схемы/интервалы; каждый текст
  обёрнут через `appendMedicalFrame` (`mf`): показание, Rx/справочно, противопоказания, мониторинг, доказательность,
  источник, дисклеймер. Типы алертов, `drugs`, триггеры, `classId`/`className`/`monitoring`, число алертов/рекомендаций
  не менялись; «суставы/коллаген», точные T½, «снизить дозу на 50%» и прочие опровергнутые PED-12 утверждения не
  возвращались.
- **Ассистент (`src/engines/assistant.engine.ts`):** 15 дозовых/пороговых Q/A вернули ориентиры в `framedMedical`
  (PRL/макропролактин 3–4 нед + каберголин 0.25 мг 1–2р/нед Rx; HCT ≥54% / флеботомия 350–450 мл, ОАК через 7 дней;
  NAC 600–1200 мг + TUDCA 500–1000 мг или УДХК 10–15 мг/кг/сут 6–8 нед; телмисартан 20–40 → макс. 80 мг/сут; ПКТ
  кломифен 50→25 мг/день + HCG 500 МЕ 2р/нед; ЭхоКГ 12–16 нед, EF<50%, ЛЖМ>140 г; HOMA-IR >2.5/>3.0; ферритин
  ~30–300 мкг/л; бергамот 1000 мг + псиллиум 10–15 г/сут; eGFR 8–12 нед, питьё 40 мл/кг; ПКТ длинных эфиров
  14–18 дней; анастрозол 0.25-0.5 мг 2р/нед и тамоксифен 20 мг/день Rx; CoQ10 100–200 мг, таурин 1–2 г).
  RIR/TDEE/ГСПГ/EC50 без доз (неподтверждённые EC50-числа не возвращались); `buildContextualAdvice` (orals/19-nor) —
  в мед-форме.
- **Фарм-матрица (`src/data/ped-class-matrix.ts`):** все 13 `freq` вернули интервалы (E2/HCT/липиды 4 нед; PRL/E2
  4 нед; ЧСС/АД ежедневно; ОАК 2-4 нед; LFT 2 нед/не дольше 6-8 нед; глюкоза/HbA1c 4 нед; IGF-1 6-8 нед; 3р/сут
  первую неделю; K⁺ 4 нед; электролиты 2 нед; ТТГ/T3/T4 4 нед), `conditional`/`assayWarnings` — пороги (анастрозол
  E2 >60; каберголин PRL >25 lab-gated; флеботомия HCT >54%/♀ >52%; метформин HbA1c >6 врач; небиволол ЧСС >90;
  HDL ↓ до 50%; АЛТ/АСТ >2×ВГН ♂ >80/♀ >62; TSAT <20%; глюкоза при дозе >4 МЕ; ТТГ <0.1) через `mf()`;
  id/labs/mechs/mandatory/doctorOnly и `detectActivePedClasses` не менялись.
- **Тест-контракт (`src/data/__tests__/pharma-layer-ped12.test.ts`, 44 теста):** блок PED-12 follow-up заменён:
  проверяется наличие дозовых/схемных ориентиров и обязательное медицинское обрамление каждой записи с
  числом/интервалом/порогом; выдуманные PMID/URL запрещены; добавлен тест структуры (типы/`drugs` алертов,
  `classId`/`className`/`monitoring` 8 классов, 19 вопросов/тегов ассистента, HOMA-IR — справочно); прежние тесты
  §2.1–2.7 и блок RECOMMENDATIONS_DB сохранены.
- **Клиническая вычитка реестров поддержки (`docs/SUPPORT-DOSES-CLINICAL-REVIEW-2026-12-23.md`):** аудит
  согласованности `SUPPORT_DOSING`/`EVIDENCE_DOSAGES`/`AAS_PROTOCOLS`/`DEFAULT_DOSAGES`/`SUPPORT_CATALOG_DATA`/
  `CANONICAL_ID_MAP` + `getSupportMedicalMeta`; дозовые числа и единицы не менялись; исправлены 10 ошибочных
  маппингов `CANONICAL_ID_MAP` (`VIT_B12_*` → `vitamin_b12`, `VIT_CARNITINE_*` → `l_carnitine`, `VIT_CHROMIUM_*` →
  `chromium`, `VIT_MENAQ7` → `vitamin_k2`), локальные алиасы `clomi`/`pharma_clomiphene`/`pharma_enclomiphene` в
  `support-dosing.ts`, разрешение канонических id в `support-medical-meta.ts`, явный `prescriptionOnly: true` у 6
  Rx-записей `EVIDENCE_DOSAGES` + 5 тестов (`support-medical-meta.test.ts`, всего 11); `RX_SUPPORT_IDS` дополнен
  `ins_short`/`ins_long`/`ins_aspart`/`ins_detemir`/`spironolactone`/`hydrochlorothiazide`/`indapamide`/`tadalafil`;
  denylist известных ошибочных канонов (`BAD_CANONICAL_SOURCES`: `VIT_CHOLINE*`, `VIT_NADH`, `VIT_C_RALA`, `VIT_K1`,
  `VIT_B15_PANGAMATE`, `PEP_MITO_NADH`, `MIN_SILICON_CHOLINE`) — метаданные не подставляют чужой витамин C/NMN/K2.
  Спорные/расходящиеся дозы честно перечислены в §3/§5 отчёта как «требует клинической проверки» (витамин E мг vs
  МЕ, анастрозол, TUDCA/UDCA, магний, ХГЧ, NAC, инсулины и др.).
- **Правки по ревью (P2, внесены до коммита):** явный Rx-статус по составу — `alertIsRx(drugs)` в
  `pharma-interactions.engine.ts` (алерты с ИА/SERM/инсулином/антикоагулянтами/GH/CYP3A4 и с
  кровопусканием/каберголином/тамоксифеном/спиронолактоном — Rx; oral_17aa и все классы — Rx); `assistant.engine.ts`
  HOMA-IR — `rx: false` (справочно); мягко согласованы диапазоны без новых чисел (PRL каждые 2–4 нед, PRL >20–25
  нг/мл, каберголин 0.25 мг 1–2р/нед, цель E2 20–40 пг/мл); убраны неподтверждённые проценты (SHBG 40–70%, ЛПВП до
  70%); в `ped-class-matrix.ts` «снизить/отменить» → «обсудите с врачом…», Rx-препараты в `conditional` обёрнуты в
  `mf(..., { rx: true })`.
- **Проверки:** `npm run type-check` → **EXIT 0**; `src/data` → **42 файла / 509 тестов passed**; связанный набор
  6 файлов → **197 passed**; целевой набор support/pharma/interactions/support-plan/UI → **141 файл / 1011 тестов
  passed** (1 файл `hub-dose-point.test.tsx` падает из-за постороннего незакоммиченного WIP в
  `src/ui/components/PopupXxx.tsx` — `createPortal`; в коммит не включается); `node e2e/support-hub-smoke.mjs` → OK;
  `node e2e/support-a11y-audit.mjs` → `ok: true`, 0 findings; `verify:apk-design`/`verify:apk-ci` → OK на момент
  прогона (позже незакоммиченный WIP других сессий в `TrainingScreen_parts/CardioConstructor.tsx:1456` даёт
  `TAP<44` — не файлы этого прохода); `git diff --check` → 0; Prettier: все изменённые файлы clean, кроме
  `support-meta.ts` (не Prettier-clean уже на
  HEAD; diff — 10 строк). `reviewer` — P0/P1 нет (P2 исправлены: denylist канонов, явный Rx, согласование диапазонов,
  проценты, императивы, тесты структуры); `verifier` — **PASS** (type-check EXIT 0, `src/data` 42/506 до правок по
  ревью, 6 файлов 196, verify:apk-* OK, prettier clean, `git diff --check` 0; посторонний сбой `hub-dose-point`
  подтверждён как чужие правки `PopupXxx.tsx`).
