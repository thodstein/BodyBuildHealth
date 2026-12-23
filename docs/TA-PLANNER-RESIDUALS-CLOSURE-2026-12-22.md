# Закрытие остаточных пунктов силового планировщика ТА/стронгмена (2026-12-22)

> Третий проход цикла W1–W9: закрытие осознанно отложенных пунктов
> `PED-12`, `T-3`, `F-9`, `F-15`, `PAR-7`, CV/LLM/wearable и повторный визуальный QA.
> Не медицинская рекомендация; ПЭД-слой планировщика не дозирует (`mrvMult = 1.00`), дозы/схемы ПКТ не
> назначаются; новых медицинских чисел/PMID/DOI/URL без источника не добавлялось.

## 1. Итог по пунктам

| Пункт | Решение / результат | Где |
|---|---|---|
| **PED-12** | ✅ Закрыто полностью: ревизия фарм-слоя по §4.7 (уровни ПКТ, «суставы/коллаген», «экстремальный рост», алиас `turinabol`, пороги/интервалы, t½) + финальная чистка `pharma-interactions.engine.ts` (все 22 алерта/классовые инструкции/рекомендации курса без доз-протоколов), `assistant.engine.ts`, `support-category-data.ts` (AAS/ПКТ), `ped-class-matrix.ts`; источники — проверенный список §8 PED-LAYER, новых чисел/PMID нет; 35 тест-гардов | `docs/PHARMA-LAYER-PED12-AUDIT-2026-12-22.md`, `src/core/pharma-db/*`, `src/data/{support-dosing,aas-support-protocols,evidence-dosage-db,ped-class-matrix,drug-interactions,support-category-data}.ts`, `src/engines/{pharma-interactions,assistant}.engine.ts`, `src/data/__tests__/pharma-layer-ped12.test.ts` |
| **F-9** | ✅ Закрыто дизайн-решением: отдельный режим repeating weeks не внедряется (ROI ниже, чем у `duplicateWeekInPlan` + `applyExerciseToWeeks` + 47 циклов); зафиксирован безопасный дизайн и критерии на будущее | `docs/TA-PLANNER-F9-REPEATING-WEEKS-2026-12-22.md` |
| **PAR-7** | ✅ Закрыто расширением: **121 SS-id** (101→121, +20 аксессуаров с полным контентом: meta+technique+WHY+инструкции+каталог+Lab-алиасы, Exercise Lab 112/121), счётчики/guard-тесты обновлены | §2 ниже; `docs/TA-PLANNER-TWO-PATHS-2026-12-21.md` PAR-7, `docs/TA-PLANNER-TOP-PLAN-2026-12-21.md` §6 п.7 |
| **CV/LLM/wearable (E-2, E-3)** | ✅ Осознанно вне объёма (anti-scope): CV-видео, облачный/LLM-коучинг, соцсеть/лидерборды, глубокие wearable-API не добавляются без данных/учётных данных/отдельного продуктового решения; локальный HRV-журнал и ACWR/тренды сохранены; «AI»-ярлыков нет | §3 ниже; `docs/TA-PLANNER-BACKLOG-2026-12.md` §4 (E-2/E-3) |
| **T-3** | ✅ Закрыто (финальный сплит): `plan-edit` (barrel + 5 подмодулей) и `finalize` 1558→**431** (+ `advisories`/`prehab`/`mrv`, byte-identical снимок 38 сценариев); `Constructor` 9061→**6677** (season-controller + `SeasonCard`/`ExportStep`/`QualityStep`/`CheckinCard`/`EquipmentHealthCard`), `PlanView` 6494→**4467** (5 хуков + derived, JSX байт-в-байт); guard-тесты переведены на файлы-владельцы без ослабления; `scripts/check-apk-markers.mjs` — маркеры у владельцев | §4 ниже |
| **F-15** | ✅ Расширено RU/EN: словарь `strength-sport-i18n.ts`, переключатель, ключевые строки Constructor/PlanView + **7 вынесенных компонентов** (`OutsideStep`, `ToolsStep`, `GymProfilesBlock`, `PlanDraftInputs`, `SsWhyNodeView`, `PlanWeeksCompareCard`, `PlanWlMeetCard`); дефолт RU байт-в-байт; тест-гард (6 тестов); глубокая легаси-проза недель/движков — честно RU-only (остаток) | §5 ниже |
| **Визуальный QA** | ✅ Повторный прогон 390×844 / 1440×900 (Playwright): 0 overflow, 0 page/React errors; скриншоты и отчёт — в `%TEMP%` (в репозиторий не коммитятся) | §6 ниже |

## 2. PAR-7 — каталог упражнений: расширение 101 → 121 SS-id

- **Факт после расширения:** `SS_EX_META` = `SS_TECHNIQUE` = `KNOWN_IDS` = **121** (101 базовых + 20 новых);
  Exercise Lab `biomech` **112/121** и `targetMuscle` **112/121** (честные `null` остались только у 8 snatch-id,
  `box_jump`, `plate_pinch`); `SS_CATALOG_SUPPLEMENT` +20 записей; 47 циклов и 29 сплит-паттернов не менялись;
  `STRONG_IDS`/`EVENT_META`/POOL_BY_TAG не тронуты.
- **Новые 20 id (полный контент: `SS_EX_META` + `SS_TECHNIQUE` + `WHY` + инструкции/профиль + каталог + Lab-алиас):**
  `front_squat_pause`, `clean_deadlift`, `snatch_grip_rdl`, `clean_high_pull`, `split_squat`, `step_down`,
  `glute_ham_raise`, `landmine_press_standing`, `renegade_row`, `scapular_pullup`, `reverse_fly`,
  `cable_pullover_standing`, `hip_abduction_band`, `band_pull_apart_overhead`, `external_rotation`, `toes_to_bar`,
  `overhead_carry`, `front_rack_carry`, `farmer_hold`, `fat_grip_hold`. Контент — тренерская методика без
  медицинских чисел/PMID/URL; `source` — `ss-meta`/`methodology`, evidence без PMID.
- **Обновлены счётчики/guard-тесты:** `ss-wave14-catalog-integrity`, `ss-wave16-technique-depth`,
  `ss-w23-lab-alternatives` (121/112/112, null-сеты), `ss-w23-injection-integrity`, `ta-exercise-profile-2026-12`,
  `ta-exercise-instructions-2026-12` (верхняя граница 110→130), `ta-content-methodology-2026-12`,
  UI `ta-technique-search-ui-2026-12` («121»), `ss-w23-path-b-ui` («121 id») + две подсказки в
  `StrengthSportConstructor.tsx` (`101 id`→`121 id`). `bb-bb-auto-evidence-provenance` и `ta-sm-event-playbook`
  зелёные (STRONG_IDS/EVENT_META не тронуты).

## 3. CV / облачный коучинг / LLM / wearable (E-2, E-3) — anti-scope

- **Не реализуем:** CV-видеоанализ техники, облачный коучинг, LLM-коуч, соцсеть/лидерборды, платные подписки и
  маркетинговые ярлыки «AI»/«валидировано», глубокие интеграции Oura/WHOOP/Garmin.
- **Почему:** нет проверяемых данных/API/учётных данных в среде; методология CV/LLM-коучинга не валидирована для
  силовых видов и не может быть добавлена без выдуманных чисел/порогов; офлайн/APK-архитектура и приватность
  требуют отдельного продукт-решения и DoD; существующие честные механизмы (локальный `he_hrv_log`, ACWR/тренды,
  readiness advisory с пометкой «эвристика/не диагноз», `POSE_STATUS_NOTE`) покрывают текущую потребность.
- **Что сохранено:** никаких обещаний «AI»/«валидировано», честные «нет данных», офлайн-работа планировщика,
  отсутствие скрытых сетевых зависимостей в UI-потоке (T-5).
- **Триггер пересмотра:** отдельный продуктовый запрос + источник/API/бюджет + критерии приватности и качества;
  до этого — anti-scope (E-2/E-3 в бэклоге).

## 4. T-3 — рефакторинг крупных файлов (закрыто финальным сплитом)

- **Движки (публичный API без изменений, тесты не менялись):**
  - `strength-sport-plan-edit.engine.ts` 1509 → 142 строки (тонкий barrel) + `strength-sport-plan-edit-shared.ts`
    (197), `-catalog.ts` (511), `-exercise.ts` (159), `-duplicate.ts` (360), `-order.ts` (219).
  - `strength-sport-finalize.engine.ts` 1558 → 1180 (3-й проход) → **431** (финальный): оркестратор оставлен,
    вынесены `strength-sport-finalize-advisories.ts` (200: чистые builders предупреждений),
    `strength-sport-finalize-prehab.ts` (490: grip/core/biceps/QL/conditioning-prehab),
    `strength-sport-finalize-mrv.ts` (292: `syncRepLabels`, `enforceWeekMrvAndWarnings`); ранее вынесенные
    `classification`/`report`/`finalize-measure`/`finalize-week` и реэкспорты сохранены. Контрольный снимок:
    38 сценариев finalize (builder/циклы/синтетика) — JSON плана и rationale байт-в-байт (SHA256 совпал).
- **UI (DOM/поведение без изменений; guard-тесты переведены на файлы-владельцы без ослабления):**
  - `StrengthSportConstructor.tsx` 9061 → 8390 (3-й проход) → **6677** (финальный): вынесены
    `strength-sport-season-controller.ts` (1034: состояние сезона/года/мультистарта, `handleBuildSeason`,
    `handleBuildMultiMeet`, экспорт JSON/импорт/coach-package, год из циклов, recommend/extend/stale/PRO/print/ics),
    `StrengthSportSeasonCard.tsx` (499), `StrengthSportExportStep.tsx` (232), `StrengthSportQualityStep.tsx` (344),
    `StrengthSportCheckinCard.tsx` (117), `StrengthSportEquipmentHealthCard.tsx` (276). В Constructor оставлены
    `build`/`handleApplySpecBlock`, обёртки шагов params/athlete/split/plan, `msgTimerRef`, `copyText`, две строки
    «121 id», вызовы `loadTAAnnualOverlay()`/`loadSMAnnualOverlay()` (для `ss-annual-overlay-consumers`); ранее
    вынесенные хелперы/`OutsideStep`/`ToolsStep`/`GymProfilesBlock` сохранены.
  - `StrengthSportPlanView.tsx` 6494 → 5484 (3-й проход) → **4467** (финальный): логика до `return (` вынесена в
    `useStrengthSportPlanHistory.ts` (266), `useStrengthSportPlanAnnualHistory.ts` (164),
    `useStrengthSportPlanLive.ts` (280), `useStrengthSportPlanUi.ts` (240), `useStrengthSportPlanActions.ts` (615),
    `strength-sport-planview-derived.ts` (115); JSX (от `return (` до конца) байт-в-байт идентичен HEAD.
- **Guard-тесты и APK-маркеры:** source-guard'ы обновлены на файл-владелец/конкатенацию группы без ослабления
  проверок — `ss-wiring`, `ss-wave13-constructor-planview-fixes` (button/type≥44 и APK-маркеры сканируют также
  новые компоненты), `ss-wave-tire-season-2026-12`, `ta-export-actions-unified-2026-12` (Constructor→ExportStep→
  StrengthExportActions), `ta-p0-ui-2026-12`, `strongman-audit-2026-10-ui`, `ta-wave3-ui-2026-12`,
  `ta-tools-deeplinks-2026-12`, `ss-w23-path-b-ui` (6 маркеров оборудования — в EquipmentHealthCard, hostile-API по
  combined), `ss-w23-two-paths-ui` (скан расширен новыми компонентами), `ta-vbt-decision-2026-12` и
  `planner-vbt-removed` (VBT-запреты по всей группе конструктора). `scripts/check-apk-markers.mjs`: mustContain
  `printHtmlApk`/`saveTextFileApk`/`shareOutcomeLabel` перенесены на `strength-sport-season-controller.ts`,
  `copyText` проверяется в контроллере и Constructor.
- **Критерий:** поведение байт-в-байт, публичные API сохранены, импорт-циклы отсутствуют; таргетные прогоны
  T-3: движки 26 файлов/448 тестов; UI guard/render — 29 файлов/312 тестов (Constructor) и 14 файлов/151 тест
  (PlanView), e2e-smoke `e2e/ta-planner-smoke.mjs` — EXIT 0; `verify:apk-design` — OK; Prettier — clean (кроме
  намеренно компактного однострочного `src/core/exercise-catalog-ta-supplement.ts`).
- **Что осталось осознанно:** JSX-шаги «Старт/Параметры/Атлет/Сплит/План» в Constructor и JSX плана в PlanView
  не разбивались (крупные связные блоки без самостоятельного владельца; риск для guard-якорей выше пользы);
  `build`/params-обёртки и safety-гейт оставлены в Constructor.

## 5. F-15 — RU/EN (расширено на 7 вынесенных компонентов)

- `src/ui/screens/strength-sport/strength-sport-i18n.ts` (395 строк): `SS_EN_DICT` (RU-ключ → EN),
  `SS_I18N_KEY_STRINGS` (обязательные ключи меню/кнопок/экранов), `ssT(locale, ru)` (EN из словаря, неизвестное
  → честный RU-fallback), `useSsT()` (хук на общем locale-store `data/interactions-labels`, ключ `he_locale_v1`,
  дефолт RU).
- `StrengthSportLocaleToggle.tsx`: переключатель RU/EN (kit-кнопки `type="button"`, `aria-pressed`, `aria-label`,
  ≥44px, `data-ss="ss-locale-toggle"`), смонтирован в шапке мастера и плана.
- Переведены ключевые строки меню/шагов/кнопок Constructor и PlanView (заголовки режимов, шаги 1–8 и
  Старт/Сборка/План, режимы работы и их описания, «Мои планы», «Начать заново», «Назад/Далее», «Собрать план»,
  «Сводка плана», «Сравнение недель», «Экспорт и шаринг», кнопки истории/раскрытия), а также **7 вынесенных
  компонентов**: `StrengthSportOutsideStep` (заголовок, нагрузка вне зала, подписи/aria-label слайдеров, ACWR-зоны),
  `StrengthSportToolsStep` (тайтл/подзаголовок/сводка/кнопки-переходы), `StrengthSportGymProfilesBlock`
  (название, удаление/подтверждение, `EQUIP_RU`, placeholder/aria), `PlanDraftInputs` (ошибка «Повторы»),
  `SsWhyNodeView` (уровни/провенанс/источники/пробелы, fallback через `ssT`), `PlanWeeksCompareCard`
  (заголовок/метрики/кг/фазы/сообщения), `PlanWlMeetCard` (заголовок/сводка/бейджи/подписи/единицы; строки
  движка не переводились). Дефолт RU возвращает исходный текст байт-в-байт.
- Тест-гард `ss-i18n-2026-12-22.test.tsx` (**6 тестов**, passed): все `SS_I18N_KEY_STRINGS` имеют непустой
  EN-перевод, отличный от RU; `ssT('ru', s) === s`; `useLocale`/`setLocale` реактивны; переключатель меняет
  ключевые строки Constructor (EN: `Olympic Weightlifting — PRO`, `My plans`, `Start over`, `Quick`/`Normal`;
  RU возвращает исходный текст); новый тест — EN/RU для `StrengthSportOutsideStep` (текст + aria-label).
- **Честный остаток:** глубокая легаси-проза внутри шагов недель/плана, строки, приходящие пропсами/из движков,
  и новые компоненты `SeasonCard`/`QualityStep`/`CheckinCard`/`EquipmentHealthCard` (вынесены из RU-блоков
  Constructor в финальном T-3-сплите) — RU-only; EN-fallback не выдаётся за полный перевод. `safeExplainNode`
  fallback переводится в момент построения узла (не реактивен к смене locale при открытом листе).

## 6. Визуальный QA 390×844 / 1440×900

- Повторный Playwright-прогон после правок (22.12.2026): сценарий «мастер → Сплит → Сборка плана → План →
  Пояснения/Экспорт → переключатель EN → RU» на 390×844 и 1440×900; **6 скриншотов** + `report.json` в
  `%TEMP%\opencode\ta-visual-2026-12-22\` (в репозиторий не коммитятся).
- Результат: `ok: true`, overflow **0** во всех 6 проверках состояний (`docScrollWidth == viewport`, `offenders: []`),
  `pageErrors: 0`, `fatalConsole: 0`; переключатель EN меняет заголовок PRO (`hasEnglishTitle: true`).
- Скриншоты: `01-split-390`, `02-plan-390`, `03-plan-explain-390`, `04-plan-exports-390`, `05-plan-1440`,
  `06-split-1440`.

## 7. Финальный добор (23.12.2026)

- **PED-12 (добор):** в `pharma-interactions.engine.ts` убраны оставшиеся проценты в механизмах SARMs/CYP3A4
  («на 40–70%», «на 30–80%») и интервал «HbA1c каждые 4 нед» в `monitoring` класса инсулина → «HbA1c — по
  назначению врача»; `ped-class-matrix.ts` отформатирован Prettier без изменения смысла; тест-гард расширен
  проверкой `PHARMA_DETAILS` (AAS/ПКТ-записи `support-category-data.ts` без collagen/joint/T½/доз-режимов) —
  **35 тестов** (`pharma-layer-ped12.test.ts`), `src/data` — 40 файлов/484 теста passed.
- **PAR-7 (фикс):** у 6 новых записей `SS_CATALOG_SUPPLEMENT` невалидный `movementPattern: 'isolation'` заменён
  на допустимые значения `MovementPattern` (`isolation_legs_ham`, `isolation_shoulders`, `isolation_back`,
  `isolation_glutes`); файл сохранён в компактном однострочном формате (+21 строка к HEAD).
- **T-3/F-15:** финальные сплиты `finalize`/Constructor/PlanView и перевод 7 компонентов (см. §4–§5); guard-тесты
  и `scripts/check-apk-markers.mjs` обновлены по владельцам без ослабления. Публичный API и JSON-вывод движков
  не менялись; JSX PlanView байт-в-байт; finalize-снимок 38 сценариев байт-в-байт.
- **По ревью (P2/P3, исправлено):**
  - `scripts/check-apk-markers.mjs`: `SS_HOSTILE_FILES` теперь сканирует все не-тестовые `.ts`/`.tsx` в
    `src/ui/screens/strength-sport` (а не только `.tsx` + два `.ts`) — новые хуки/контроллеры T-3 покрыты
    hostile-API-гардом (`window.open/print/confirm`, `navigator.clipboard`, `<select>`, `checkbox`, `a download`).
  - Guard-списки расширены: `ss-wave13` (button `type="button"`/minHeight ≥44) — также `OutsideStep`, `ToolsStep`,
    `GymProfilesBlock`; `planner-vbt-removed`, `ta-vbt-decision-2026-12` — те же 3 компонента; `ss-w23-two-paths-ui`
    (hostile-скан) — все новые `.tsx` и `.ts` владельцы (season-controller, planview-derived, 5 planview-хуков).
  - `strength-sport-season-controller.ts`: удалён мёртвый локальный блок `checkinScore` в `handleBuildMultiMeet`
    (значение не передавалось в билдер; остаётся `savedCheckinScore` через `ssProfileSafetyPatch`) и неиспользуемый
    импорт `scoreCheckin`/`loadCheckins`.
  - `ped-class-matrix.ts`/`pharma-layer-ped12.test.ts`: убраны последние протокол-строки (`3р/сут`, «ежедневно»),
    гард ловит «ежедневно» в `conditional`/`assayWarnings`.
- **Итоговые гейты финального прохода:** `npm run type-check` → **EXIT 0**; `npm run test:ta` (333 файла,
  `--maxForks=1`, повтор после правок по ревью) → **333 passed / 4224 tests passed, EXIT 0**; `verify:apk-design`,
  `verify:apk-ci`, `e2e/ta-planner-smoke.mjs`, визуальный QA (6 скриншотов, overflow 0, 0 ошибок) — OK;
  `reviewer` — P0/P1 нет, P2/P3 исправлены; `verifier` — PASS.

## 8. Финальный /max-проход (23.12.2026)

- **F-15 (глубокий RU/EN):** покрытие расширено с 10 до **50 из 65** не-тестовых UI-файлов strength-sport —
  **2564** вызова `L()` против 169 в HEAD; словарь `SS_EN_DICT` — 243 ключа (+126).
  - Вынесенные компоненты `SeasonCard`/`QualityStep`/`ExportStep`/`CheckinCard`/`EquipmentHealthCard` (словарь);
    `SsWhyNodeView`: `safeExplainNode` fallback хранит канонический RU и переводится на рендере через `useSsT()`
    (реактивно к смене locale при открытом листе).
  - `StrengthSportConstructor.tsx` (615 `L()`), `StrengthSportPlanView.tsx` (368), `strength-sport-season-controller.ts`
    (61), planview-хуки (`useStrengthSportPlanActions`/`History`/`AnnualHistory`/`Live`), `useStrengthSportWizard.ts` —
    явные `L('RU', 'EN')`.
  - 22 карточки/экрана (514 `L()`) + `StrengthSessionRunner`/`StrengthLogProgressCard`/`TaAuditCards`/
    `StrengthPedContextCard`/`StrengthPainAdvisoryCard`/`StrengthTechniqueCard`/`StrengthMeetDay`/
    `StrengthProgramCatalogScreen` (636 `L()`).
  - Дефолт RU байт-в-байт; guard-атрибуты, зашитые в source-тесты (`label="Время сессий"`, `label="Режим волны"`,
    `aria-label="Дата пика"`, `Entry total (кг)`, `label="Фаза цикла"`, `Объём masters`, `Категория IWF`,
    `aria-label="GPP, недель"`, `aria-label="Переход, недель"`, `placeholder="кг"/"повт"/"RIR"`, `ariaLabel`
    попыток) осознанно оставлены литералами; `ss-i18n` расширен (10 файлов/129 тестов, включая EN/RU-рендер
    CheckinCard и реактивность SsWhyNodeView); `src/ui/screens/strength-sport/__tests__/ss-wave13…` и
    `ss-wave-tire-season…` приняли `L('...')` без ослабления.
  - **Честная граница:** справочно-данные и helper-слои не переводились, чтобы не менять data/oracle-контракты:
    `strength-sport-params-schema.ts`, `strength-sport-wizard-nav.ts` (пресеты/подсказки), `StrengthUI.tsx`
    (общие карты меток), `StrengthGlossaryCard.tsx`/`StrengthCyclesGuideCard.tsx` (контент-справочники),
    `strength-sport-input-summary.ts`, helper-модули и строки движков/рационале; EN-fallback не выдаётся за
    полный перевод.
  - **По ревью (исправлено):** персист `plan.rationale`/`source.adaptations[].reason`/`nut.note` снова
    канонический RU (EN только на рендере); добавлены `SS_WM_LABEL_EN`/`SS_MODE_EN`/`SS_GOAL_EN`/`SS_LEVEL_EN`/
    `SS_MOBILITY_EN` для EN-тостов/сводки/aria и `L(ruLabel(ZONE_RU, zone))` для ACWR-зон; `useSsT().L` мемоизирован
    `useCallback([locale])`, wizard-эффекты переподписаны по `L`; `shareOutcomeLabel(out, locale)` в export/season-
    controller; `attemptCardLine(input, locale)` в `TaReferencePanel`/`PlanWlMeetCard`; `ss-i18n` расширен до
    **14 тестов** (стабильность `L`, локальные исходы, канонический персист Constructor).
- **PED-12 (пересмотрено 23.12.2026, см. §9):** в `/max`-проходе `RECOMMENDATIONS_DB` был почищен от
  препаратов/доз; по уточнению пользователя дозы/схемы восстановлены дословно и оформлены медицински (§9).
- **Гейты /max-прохода:** `npm run type-check` → **EXIT 0** (121–133 с, в т.ч. после правок ревью);
  `npm run test:ta` (333 файла, `--maxForks=1`, финальный прогон после правок ревью, лог
  `%TEMP%\opencode\ta-pass5b-testta.log`) → **333 passed / 4232 tests passed, EXIT 0** (643 с); таргетно после
  последнего L-фикса ACWR-зон — 5 файлов/85 тестов passed; `node e2e/ta-planner-smoke.mjs` → EXIT 0 (0 page/React
  errors); визуальный QA 390×844/1440×900 → `ok: true`, 6 скриншотов, overflow 0, `pageErrors: 0`,
  `fatalConsole: 0`; `verify:apk-design`/`verify:apk-ci` → OK; Prettier (57 файлов) clean; `git diff --check` → 0;
  `reviewer` — P0/P1 нет, P2/P3 исправлены; `verifier` — **PASS**.

## 9. Мед-форма доз и схем (23.12.2026) — пересмотр PED-12

- **Политика пользователя:** дозы/схемы не удалять — они остаются в справочном/калькуляторном слое, но в корректном
  медицинском виде: показание, статус (Rx — только по назначению врача или «справочно, не назначение»),
  противопоказания, мониторинг, доказательность/источник, дисклеймер. Новые факты/числа/PMID не выдумывались;
  где в реестрах нет данных — честные «нет данных в реестре приложения»/«индивидуально, определяет врач».
- **`RECOMMENDATIONS_DB`:** 46 из 86 ранее очищенных `text` восстановлены дословно (дозы/схемы на месте) +
  `appendMedicalFrame`; 28 Rx / 18 справочных; опциональные поля `Recommendation`; `RiskOverview` — блок
  `data-rec-medical`; `pharma-layer-ped12` — 43 теста, `risk-recommendations-fix` — 4.
- **Протоколы поддержки:** `supportProtocolsShared` — `RxBadge`, `data-medical-note` в `ItemRow`/`ItemRowTriage`/
  `renderRow`/`renderPhase`, `ProtocolMedicalDiscipline`; `SupportProtocols` монтирует её; 30 модулей и их дозы/
  пороги не изменены.
- **Калькулятор поддержки:** `support-medical-meta.ts` (из существующих реестров), `prescriptionOnly`/Rx-флаги,
  `PlanSubstance`/`phaseAssignedDrugs` медицинские поля, `doseDisclaimer` для Rx/medicine, бейдж `data-substance-rx`
  и блок `data-substance-medical` в `CalcSubstanceDetail`, `MedicalDisclaimer` в `SupportScreen`.
- **Гейты:** `type-check` EXIT 0; `src/data` 42/503; `engines` support-набор 56/1162; UI-набор 194/1627;
  `e2e/support-hub-smoke.mjs` OK; `e2e/support-a11y-audit.mjs` ok/0 findings; `verify:apk-design`/`ci` OK;
  `git diff --check` 0; Prettier clean для 20/25 (5 legacy-компактных файлов не были Prettier и на HEAD —
  правки минимальные). Детали — `docs/PHARMA-LAYER-PED12-AUDIT-2026-12-22.md` §2.8–§2.10, §4;
  `docs/TA-PLANNER-EXECUTION-REPORT-2026-12-22.md` §10.

## 10. Мед-форма доз и схем — вторая часть + клиническая вычитка реестров (23.12.2026)

- **Что закрыто:** дозовые/схемные ориентиры возвращены в медицинском виде в `pharma-interactions.engine.ts` (22
  алерта, 8 классов, 4 блока курсовых рекомендаций), `assistant.engine.ts` (15 Q/A + ctx-строки orals/19-nor),
  `ped-class-matrix.ts` (13 `freq`, пороги `conditional`/`assayWarnings`) через `appendMedicalFrame`/`mf`; RIR/TDEE/
  ГСПГ/EC50 и опровергнутые PED-12 утверждения (суставы/коллаген, точные T½, EC50-числа) не возвращались.
- **Тесты:** `pharma-layer-ped12.test.ts` (44) — блок follow-up переписан на контракт «дозы есть + обязательное
  мед-обрамление + нет выдуманных PMID/URL» + тест структуры (типы/`drugs` алертов, `classId`/`className`/`monitoring`,
  19 вопросов/тегов ассистента, HOMA-IR — справочно); `support-medical-meta.test.ts` (11, +5 тестов на канонические
  алиасы, `clomi`↔`clomiphene`, `prescriptionOnly`, негативный тест ошибочных канонов и Rx-id).
- **Клиническая вычитка реестров** — `docs/SUPPORT-DOSES-CLINICAL-REVIEW-2026-12-23.md`: без изменения дозовых чисел;
  исправлены 10 ошибок `CANONICAL_ID_MAP` (`VIT_B12_*`/`VIT_CARNITINE_*`/`VIT_CHROMIUM_*`/`VIT_MENAQ7`), алиасы
  `clomi`/`pharma_clomiphene`/`pharma_enclomiphene` в `support-dosing.ts`, каноническое разрешение id в
  `support-medical-meta.ts`, `prescriptionOnly: true` у 6 Rx-записей `EVIDENCE_DOSAGES`; `RX_SUPPORT_IDS` дополнен
  `ins_short`/`ins_long`/`ins_aspart`/`ins_detemir`/`spironolactone`/`hydrochlorothiazide`/`indapamide`/`tadalafil`;
  denylist известных ошибочных канонов (`BAD_CANONICAL_SOURCES`) — метаданные не подставляют чужой витамин C/NMN/K2.
  Расхождения доз между реестрами (витамин E мг vs МЕ, анастрозол, TUDCA/UDCA, магний, ХГЧ, NAC, инсулины, разброс
  min/max/opt, каталог `dosage.mg<=0`, дубли `entry.id`, `enoxaparin` без противопоказаний, `VIT_CHOLINE_* → vitamin_c`,
  `PHARMA_* → pharma`, ложный Rx `igf1`, `pharma_enclomiphene → clomi` в `shared-constants.ts`) — в §3/§5 отчёта
  как «требует клинической проверки / решения владельца»; ничего не менялось догадкой. По ревью (P2): явный Rx по
  составу (`alertIsRx`), oral_17aa/классы — Rx, HOMA-IR — справочно; согласованы диапазоны PRL 2–4 нед / >20–25 нг/мл,
  каберголин 1–2р/нед, E2 20–40 пг/мл; убраны проценты SHBG 40–70% и ЛПВП до 70%; императивы «снизить/отменить» →
  «обсудите с врачом…».
- **Гейты:** `type-check` EXIT 0; `src/data` 42/509; связанный набор 6 файлов 197; целевой набор
  support/pharma/interactions/support-plan/UI — 141 файл/1011 тестов passed; `e2e/support-hub-smoke.mjs` OK;
  `e2e/support-a11y-audit.mjs` ok/0 findings; `verify:apk-design`/`verify:apk-ci` OK на момент прогона (позже чужой
  незакоммиченный WIP в `TrainingScreen_parts/CardioConstructor.tsx:1456` даёт `TAP<44` — не файлы прохода);
  `git diff --check` 0; Prettier
  clean (кроме `support-meta.ts` — не Prettier-clean уже на HEAD, diff 10 строк). `reviewer` — P0/P1 нет (P2
  исправлены); `verifier` — PASS (до правок по ревью: `src/data` 42/506, 6 файлов 196).
- **Постороннее (не наше, в коммит не входит):** `hub-dose-point.test.tsx` (3 теста) падает из-за незакоммиченного
  WIP в `src/ui/components/PopupXxx.tsx` (`createPortal` в `document.body` — опции попапа вне `container` теста);
  чужие WIP-файлы (`arm-*`, `AGENTS.md`, `.opencode/**`, `DashboardScreen.tsx`, `PharmaCourseScreen.tsx`,
  `shared.ts`, `planner-bridge.ts`, `styles-native.css`) не трогались. Детали — `docs/PHARMA-LAYER-PED12-AUDIT-2026-12-22.md`
  §2.11, §3, §4; `docs/TA-PLANNER-EXECUTION-REPORT-2026-12-22.md` §11.
