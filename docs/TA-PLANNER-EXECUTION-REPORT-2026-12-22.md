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
  ревизия `repo_pharma` (`PED-12`). **W9B-решения:** `C-3` (source на уровне упражнений) — не добавляли, проверяемых данных нет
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
