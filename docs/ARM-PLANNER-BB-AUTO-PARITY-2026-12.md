# Паритет ARM-планировщика с BB-Auto: анализ, исследования и план (2026-12-16)

## 1. Метод и цифры

Сравнение `src/engines/arm` + ARM UI (`ArmAutoConstructor.tsx`, `ArmDiagnosticsHub.tsx`,
`arm-hub-*.tsx`, `MacrocyclePanel` ARM-ветка) с BB-Auto
(`src/engines/bb`, `BbAutoConstructor.tsx`, `bb-step-*.tsx`, guard-тесты).

| Метрика | BB-Auto | ARM (до волны → после) | Комментарий |
|---|---|---|---|
| Engine-модулей (.ts, без index) | 154 | 145 → **148** | +3 parity-модуля (why, methodology, xlsx) |
| Engine-тестов (файлов) | 338 | 126 → **132** | +6 файлов: content, xlsx, xlsx-native, consistency, consent-stores, tradeoff |
| UI-тестов TrainingScreen_parts | 54 (`bb-*`) | 36 → **41** (`arm-*`) | +apk-controls, +a11y-dialogs, +wiring, +ui-parity, +constructor-top |
| Доков-аудитов | 27 (`BB-*`) | 13 → **14** (`ARM-*`) | добавлен этот документ |
| Content-layer «что/зачем/почему» | `bb-exercise-instructions` | закрыто этой волной | `arm-exercise-why.ts` (94/94 id) + `arm-methodology.ts` (13 принципов) |
| XLSX-экспорт | есть (TA/combat/BB) | закрыто этой волной | `arm-xlsx-export.ts`, кнопка `data-arm="export-xlsx"` |
| APK-controls / a11y guard | `bb-auto-apk-controls`, `bb-a11y-dialogs` | закрыто этой волной | `arm-apk-controls.test.ts`, `arm-a11y-dialogs.test.tsx`, `arm-wiring.test.ts` |
| Worker/async build | `bb-build-async` + worker | **есть** (`arm-build-async`, волна 15): год (`buildArmYearAsync`) и один план (`buildArmPlanAsync`) + sync-fallback | паритет закрыт |

## 2. Что уже есть в ARM (сильные стороны)

- 145 движков: builder/finalize/validator, MEV/MAV/MRV, hook-кап, side/humerus guard,
  tendon-budget, ER:IR, тест-неделя, калибровка, техкурикулум, диагностика 12 точек,
  коррекции/инъекции, annual/macrocycle, календарь, экспорт print/CSV/ICS/JSON, варианты.
- Глубокий диагностический хаб: 6 табов, TIQ, matchup, video/pose, force/VBT,
  benchmarks, ER:IR, humerus, consent/wipe.
- Сильная доказательная база: 11 источников в `docs/ARM-PLANNER-RESEARCH-2026-12.md`,
  hook/side/ER:IR/tendon помечены уровнями; медицинские числа не выдумываются.
- Annual: два прохода downstream, `workMaxAuto`, профиль через opts, bulk-дисциплина.

## 3. Найденные баги/расхождения (код)

Статус: **закрыто** = исправлено и покрыто тестом этой волной; **осознанно** = зафиксировано как ограничение с обоснованием.

| # | Баг | Где | Приоритет | Статус (волна 1 / волна 2 2026-12-16) |
|---|---|---|---|---|
| 1 | Restore формы теряет `workMax`, `bench`, калибровку — после reload план пересобирается без введённых максимумов | `ArmAutoConstructor.tsx` restoreUiFromSnapshot | P1 | **закрыто**: restore `workMax`/`bench` (включая `cupHoldSec`/`cocLevel`, поля добавлены) |
| 2 | UI-гейт экспорта блокирует MRV-overflow (движок разрешает) и не проверяет `validation.errors[]`; print/ICS могут бросить `ArmPlanExportBlockedError` без catch | `ArmAutoConstructor.tsx` exportBlocked; `arm-export.engine.ts` | P1 | **закрыто**: `armPlanExportBlockReasons`, `assertArmPlanExportable` + `flashExportError` catch во всех обработчиках |
| 3 | `report` в хабе не передаёт числовые `gripSupportMaxKg`/`gripAxleMaxKg`/`pinchHoldSec` — findings/приоритеты не достраиваются | `ArmDiagnosticsHub.tsx` report memo | P1 | **закрыто**: поля переданы; регресс-тест |
| 4 | `extraRestDays` показывается как «+N дн отдыха», но не применяется движком | `arm-hub-tabs2.tsx` | P2 | **закрыто**: подпись «рекомендация (не применена)» |
| 5 | Consent-дыры: `he_arm_diag_redflags`, `he_arm_diag_scenarios`, `he_arm_checkins_v1`, `he_arm_annotations_v1` не гейтятся/не чистятся | `arm-redflags.store.ts`, `arm-hub-panels.tsx`, `ArmDiagnosticsHub.tsx` | P1 | **закрыто**: гейт записи/чтения + wipe/повторное согласие чистят 4 ключа; тесты |
| 6 | `arm-metrics.tendonLoad` считает sport+conditioning, а хаб/guard — только conditioning | `arm-metrics.engine.ts` | P2 | **закрыто**: `tendonConditioningLoad`/`tendonSportLoad` по `armTendonBudgetFor`, `tendonLoad` = sport+cond (исторический контракт), разбивка в summary |
| 7 | `arm-report` MRV-overflow усредняет по плану как «Пик»; table-порог `<0.4` vs validator `<0.3` | `arm-report.engine.ts` | P2 | **закрыто**: пиковая рабочая неделя (без deload/taper/peaking) с номером недели; порог `<30%` |
| 8 | Изометрия с внешним весом получает 0 кг в builder, но сохраняет кг в MEV-floor/инъекции | `arm-builder.engine.ts` loadMode/hasExternalLoad | P2 | **закрыто**: `isometric` считается external (bodyweight/band — по-прежнему 0) |
| 9 | Годовой `buildArmBlock` теряет `progressionStyle/peaks/calibration/bicepsEmphasis/rotationMode/...` | `arm-annual.ts` | P1 | **закрыто**: pass-through config/opts → `buildArmPlan`; годовой UI передаёт поля |
| 10 | Мульти-блочный `workMaxAuto` наследует стартовый snapshot workMax → прогрессия между блоками стоит | `arm-annual.ts`, `block-builders.engine.ts` | P1 | **закрыто (волна 2)**: `progressedArmWorkMaxFromPlan` — инференс от фактических весов последней рабочей недели с капом +15%/блок (эвристика, без авто-снижения); explicit workMax остаётся точным; `nextArmWorkMax` и `block-builders` (auto-режим) используют прогрессию; тесты `arm-annual-workmax`/`arm-annual-transfer` |
| 11 | `zz-pro5-dbg.test.tsx` — отладочный тест без assertions | ARM UI tests | P2 | **закрыто**: файл удалён |
| 12 | `derivedTable` хардкодит `total=4`; `ensureMevFloor` пропускает мышцы с 0 сетов | `ArmDiagnosticsHub.tsx`, `arm-finalize.engine.ts` | P2 | **частично**: `derivedTable` отдаёт фактические `table/total` (регресс-тест); `ensureMevFloor` для 0 сетов — прежнее поведение (не добавляет мышцу без слота в сплите), не менялось |

## 4. Исследования (проверено Crossref/OpenAlex)

- **Moloney 2021** — Injuries associated with arm wrestling: a narrative review.
  J Clin Orthop Trauma 2021;18:30-37. PMID 33996446, doi:10.1016/j.jcot.2021.04.010 (Level 4, обзор).
  Подтверждает спектр травм локтя/плеча/кисти и ценность техники/разминки.
- **Robinson 2024** — Dose-response between proximity to failure, strength and hypertrophy:
  meta-regressions. Sports Med 2024;54(9):2209-2231. PMID 38970765 (Level 2).
  Подтверждает, что близость к отказу — управляемая переменная; RIR 1–2 — практический коридор.
- **Refalo 2024** — Similar hypertrophy after 8 weeks to failure or with RIR.
  J Sports Sci 2024;42(1):85-101. PMID 38393985 (РКИ, Level 2).
- **Zourdos 2016** — Novel RPE scale measuring repetitions in reserve.
  J Strength Cond Res 2016;30(1):267-275. PMID 26049792 (валидация шкалы RIR/RPE).
- **Suchomel 2021** — Training for muscular strength: monitoring/adjusting intensity.
  Sports Med 2021;51(10):2051-2066. PMID 34101157 (обзор, Level 3).
- **Coletta 2025** — Elbow flexor morphology/physiology in arm wrestlers vs strength athletes.
  J Strength Cond Res 2025;39(5):579-586. PMID 40030076 (Level 4).
- **Boutagy 2026** — frequency vs volume preprint, doi:10.64898/2026.10.07.26365015 (Level 2, препринт).
- **Pancar 2026** — deload RCT, PMID 41730991; **Winwood 2026** — taper SR, PMID 42611173;
  **Melkonyan 2026** — hook/elbow OR 2.5, PMID 42741895;
  **Marotta 2026** — hook EMG, doi:10.3390/app16020713;
  **Gonzaga/Pascoa 2026** — ER:IR, PMID 41696553; **Ismaily 2026** — SR/MA ER, PMID 43091336;
  **Manieu Seguel 2026** — tendon eccentric/HSRT, PMID 43108098;
  **Öğümsöğütlü 2026** — axis/video, PMID 42204597; **Kruczyński 2012** — torsion, PMID 22534710.

Вывод: новых медицинских чисел/дозировок не добавляем; RIR/объём/частота/тейпер
подписаны уровнями, где данных по армрестлингу нет — «практика/эвристика».

## 5. План (воркстримы)

- [x] W1 Content: `arm-exercise-why.ts` (94/94 id), `arm-methodology.ts` (13 принципов
  с PMID/DOI/уровнями), `arm-content-methodology.test.ts` (11 тестов). UI plan-view/print —
  в W3.
- [x] W2 Export: `arm-xlsx-export.ts` (`buildArmXlsxBuffer`, `buildArmXlsxHtml`,
  `downloadArmXlsx`, formula-injection guard, листы «План»/«Упражнения»/«Методика»),
  `arm-xlsx-export.test.ts` (12 тестов).
- [x] W3 UI integration (`ArmAutoConstructor`, `arm-export`): restore workMax/bench
  (включая `cupHoldSec`/`cocLevel`), export gate через `armPlanExportBlockReasons`/`assertArmPlanExportable`
  + catch, why (short/details) в plan-view и print, методика в print, XLSX-кнопка,
  consent для checkins/annotations (движковые гейты), годовой pass-through опций;
  `arm-ui-parity-2026-12.test.tsx`, `arm-export.test.ts`, `arm-consent-stores.test.ts`.
- [x] W4 Hub bugs/consent: report numeric weakTest, extraRestDays подпись, redflags/scenarios
  consent, clear keys, derivedTable; `arm-hub-consent.test.tsx`, `arm-diagnostics-hub.test.tsx`.
- [x] W5 Metrics/report/isometric/annual: tendonLoad breakdown, report peak/table, iso weight,
  annual pass-through; multi-block `workMaxAuto` — осознанно отложено (см. #10);
  `arm-consistency-2026-12.test.ts`, `arm-annual-workmax.test.ts`.
- [x] W6 A11y/guards: focus return/Escape/aria-modal в `AdSheetSelect` (и удалён мёртвый
  `AdCheck`), `arm-apk-controls.test.ts`, `arm-a11y-dialogs.test.tsx`, `arm-wiring.test.ts`.
- [x] W7 Cleanup: удалён `zz-pro5-dbg.test.tsx`; обновлён `docs/ARM-PLANNER-AUDIT-2026-11.md` §13.
- [ ] W8 Проверки: targeted vitest, полный ARM/UI/annual, type-check, `verify:apk-design`,
  APK debug + CDP smoke, reviewer/verifier (результаты — в §13 аудита).

### 5.1. Где что лежит

- Движки: `src/engines/arm/arm-exercise-why.ts`, `arm-methodology.ts`, `arm-xlsx-export.ts`.
- UI/экспорт: `ArmAutoConstructor.tsx`, `arm-export.engine.ts`, `ArmDiagnosticsHub.tsx`,
  `arm-hub-panels.tsx`, `arm-hub-tabs2.tsx`, `arm-design-system.tsx`.
- Consent/stores: `arm-redflags.store.ts`, `arm-weekly-checkin.engine.ts`,
  `arm-annotations.engine.ts`.
- Метрики/отчёт/билдер/год: `arm-metrics.engine.ts`, `arm-report.engine.ts`,
  `arm-builder.engine.ts`, `arm-annual.ts`.
- Тесты: `arm-content-methodology`, `arm-xlsx-export`, `arm-xlsx-export-native`,
  `arm-consistency-2026-12`, `arm-consent-stores` (engines); `arm-ui-parity-2026-12`,
  `arm-a11y-dialogs`, `arm-apk-controls`, `arm-wiring`, `arm-hub-consent` (UI).

### 5.2. Дополнения после risk-review (2026-12-16)

- **XLSX на APK**: `downloadArmXlsx` асинхронный и идёт через `core/apk-share`
  (`saveBlobApk` → `saveTextFileApk`), как combat-XLSX; на APK это Documents+Share,
  а не `<a download>`, который в WebView молча теряет файл. UI показывает итог
  после `await`; ошибки гейта ловятся `flashExportError`.
- **Гейт XLSX в движке**: `assertArmPlanExportable` внутри `buildArmXlsxBuffer` и
  `downloadArmXlsx` — прямой вызов тоже не выгрузит safety-blocked план.
- **Wipe/consent в хабе**: `HubP0Panel` (red-flags) и `HubScenarios` перемонтируются
  по `key` от consent и `healthEpoch` (инкремент в wipe/смене согласия) — стёртые
  данные не остаются в state и не «воскресают» после повторного согласия.
- **Consent-политика**: единая явная — `he_arm_consent_v1 === '1'` для всех четырёх
  health-store (red-flags, сценарии, чек-ины, аннотации), как у
  `arm-force-history`/`arm-platform`/`arm-bilateral`. Без согласия — `[]` и
  «не сохранено» в UI (чек-ин и панель заметок больше не врут «сохранено»).
- **Изометрия в UI-замене**: `applyArmEdits` сохраняет приоритет bodyweight/band и
  даёт кг внешней изометрии (`cable`/снаряд) — паритет с builder/MEV-floor.
- **arm-report**: `maxSport` пикуется независимо от `maxCond` (пик conditioning
  одной недели не подменяет sport другой).
- **arm-annual**: пустой `config.workMax = {}` не глушит `opts.workMax`;
  `competitionDateIso` читается из config.

### 5.3. Волна 2 «до топ-уровня» (2026-12-16)

- **Годовая прогрессия `workMaxAuto`** (`arm-annual.ts`, `block-builders.engine.ts`):
  `progressedArmWorkMaxFromPlan` считает максимум от фактических весов последней
  рабочей недели (те же фильтры: без изометрии/AMRAP/синглов), кап роста
  +15%/блок — Safety-эвристика; без авто-снижения. Явный (не-auto) `workMax`
  остаётся точным; `nextArmWorkMax` для превью года использует прогрессию.
- **APK-экспорт конструктора** (`ArmAutoConstructor.tsx`): печать/ICS/CSV/JSON/копирование
  переведены на `core/apk-share` (`printHtmlApk`, `saveTextFileApk`, `saveCsvApk`,
  `copyOrShareText`); guard `arm-apk-controls.test.ts` удалил легаси-allowlist
  нативного checkbox и запрещает `a.download`/`window.open`/`navigator.clipboard`
  в ARM UI.
- **Конструктор**: restore TOP/matchup/CNS/cross-meso, `strictDays`, medley-попыток,
  формы калибровки, `elbowPain`; очистка поля workMax теперь перебивает профиль;
  пустой ввод заметки в аннотациях больше не даёт ложную ошибку; `arm-rulebook-panel`
  синхронизирует пол из асинхронного профиля; lab/nutrition-множители BB-паритета
  (`labTrainingAdjust`: `labMrvMultiplier`/`labWarnings`, `calorieSurplus`/`proteinPerKg`)
  проведены в сборку, годовой config и `arm-annual.ts`.
- **Хаб армлифтинга** (`ArmliftingDiagnosticsHub.tsx`): явное согласие `'1'` на
  чтение/запись, wipe сбрасывает in-memory state/diag/prefs, импорт сбрасывает
  input, нативный checkbox заменён на kit-`AdChip`, ICS/annual гейтятся согласием.
- **A11y `AdSheetSelect`**: Tab/Shift+Tab focus-trap, Android hardware back,
  `aria-labelledby` на видимый заголовок, начальный фокус на выбранной опции;
  возврат фокуса на триггер сохранён.
- **Движковые фиксы**: каталогная изометрия в builder — `isStatic`, `[1,1]`,
  `holdSeconds`, `technique:'isometric'`, внешняя — с кг, band/bodyweight — 0;
  `arm-tradeoff` — точный съём/перенос сетов, проверка косвенной нагрузки, капы
  и `sets === workSets.length`, идемпотентность; `removeArmCheckin` — no-op при
  отказе/сбое; `buildArmXlsxHtml` и CSV под тем же гейтом экспорта.
- **Исследования**: `arm-methodology.ts` 10 → 13 принципов — переломы плеча/локтя
  и возврат в спорт (Karadeniz 2022 PMID 34981137, Şahbat 2023 PMID 37278079,
  Fares & Abboud 2023 PMID 37407215), подростковый медиаэпикондилярный риск
  (Park 2026 PMID 43114372), dose-response объём/частота (Pelland 2025 PMID 41343037);
  `docs/ARM-PLANNER-RESEARCH-2026-12.md` §6; пороги движка не менялись.
- **Тесты**: `arm-tradeoff.test.ts`, `arm-constructor-top-2026-12.test.tsx`,
  `armlifting-consent-2026-12.test.tsx` + расширения существующих.

### 5.4. Правки по risk-review волны 2 (2026-12-16)

- **`arm-tradeoff` + `finalizeArmPlan`**: донор, снятый из-за косвенной нагрузки
  (`remove_direct_when_indirect_covers_floor`), помечается на неделе
  (`__armTradeoffIndirectDonors`), и `ensureMevFloor` не добивает его обратно до
  MEV; `_tradeoffApplied` ставится только при реальном изменении (идемпотентность),
  строка rationale — один раз (`_tradeoffRationaleAdded`); интеграционный тест
  через `finalizeArmPlan`.
- **`block-builders` ARM**: явный `config.workMax` канонизируется как в
  `nextArmWorkMax` (exact-ключ важнее legacy-алиаса) — `wrist:70` перебивает
  наследованный `wrist_flexors:80`; тест в `arm-annual-transfer.test.ts`.
- **Persisted годовой план**: `setAnnualBlockConfig` получает `planStartWeek` и
  `competitionDate` (как превью) — persisted-блок больше не теряет даты/losing-gate;
  source-guard тест.
- **Хаб армлифтинга**: consent унифицирован на общий `he_arm_consent_v1`
  (`armConsentGranted()`), поэтому `loadPlatformLog`/`loadSRPESessions`/история
  читаются по тому же согласию; отзыв согласия очищает in-memory state/diag/prefs,
  повторное согласие без wipe удаляет старые скрытые ключи и не воскрешает данные;
  `armlift-history.engine.ts` получил собственный consent-гейт на чтение/запись.
- **`removeArmCheckin`**: `null` при отказе/сбое хранилища (сырые записи не
  отдаются, UI показывает «не удалено»); тесты обновлены.
- **`AdSheetSelect`**: Tab/Shift+Tab-трап обрабатывает фокус на контейнере
  диалога (не выпускает в фон).
- **Методика**: формулировка подростковой метки выровнена с кодом (хаб 14–15;
  примечание humerus-чеклиста — 14–17).
- **Общий consent-слой**: `arm-consent.ts` экспортирует `clearArmHealthStorage()`
  (единый список ARM health-ключей обоих хабов и store-модулей) — wipe и повторное
  согласие после отказа чистят весь набор, смена marker `'0'→'1'` в одном хабе не
  открывает скрытые ключи другого; старый `he_armlifting_consent_v1='1'` одноразово
  мигрирует на общий `he_arm_consent_v1` без потери данных.
- **Армлифтинг-хаб, добор**: `loadSRPESessions()` (ACWR) читается только при
  согласии; мемо `trend`/`acwr` зависят от согласия и `histTick`; pref-ключ
  читается/пишется только при согласии.
- **`arm-tradeoff`, край**: донор помечается при `cov.known && targetDirect < MEV`
  и без фактического снятия сетов (direct 4, target 5) — MEV-floor его не добивает.
- **`arm-a11y-dialogs`**: тест Tab/Shift+Tab с фокусом на контейнере диалога.

### 5.5. Волна 3 «топ-уровень» (2026-12-17)

- **Worker/async год**: `arm-build-worker-handler.ts` (`runArmYearTask` — тот же
  последовательный цикл `nextArmWorkMax` → `buildArmBlock`), `arm-build.worker.ts`,
  `arm-build-async.ts` (`buildArmYearAsync`, timeout 30с, sync-fallback в
  jsdom/без Worker/при ошибке/таймауте/DataCloneError) + `arm-build-async.test.ts`;
  конструктор собирает год через async-путь, поведение синхронного пути
  эквивалентно.
- **Конструктор**: `strictDays` влияет на дефолтный выбор/подсветку сплита; restore
  `sparring`/`forSpecialization`/`clearedWorkMax`; годовые конфиги несут
  `sparring`/`forMode`/`forSpecialization`; `returnToLoad` передаётся только при
  явно введённых `proClearDays` (P0 review — иначе дефолтный план получал hold 0%),
  после hub-инъекций капы повторно применяются (`applyArmReturnToLoadCapsToPlan`).
- **Движки**: жёлтая готовность (opt-in `readinessAutoApply`) — агрегатное снижение
  объёма недели 1 к ×0.85 (round-robin по сетам, ≥1 сет, фактический `volumeMult`,
  RIR+1 кап 5, практика `arm-diary-autoreg`), красная — без изменений; return-to-load
  капы весов (floor_to_0.5, bodyweight/band/0 пропуск)/RIR/холдов по фазам +
  метаданные/rationale, экспортированный идемпотентный helper; `labWarnings` в
  rationale; opt-in `mevFloorZeroMuscles` (учитывает `excludedExercises`, iso
  `technique:'isometric'`); год прокидывает новые поля и `sparring`.
- **MacrocyclePanel ARM-хром**: экспорт через `core/apk-share`, честные copy
  (`copied`/«Отправлено») и save (ошибка при quota) тосты, `PopupSelect`/`role=switch`
  44px, control-popup a11y (aria-modal/labelledby/Escape/Tab-трап/return/Android back),
  ARM-кнопки 44px, ARM-секция без raw accent hex.
- **Карты/хаб**: `ArmGripCard`/`ArmTechniqueCard` — consent-гейт чтения/записи,
  сохранение очищенных полей, flush debounce при unmount; ключи карт в
  `clearArmHealthStorage()` (wipe/повторное согласие/кросс-хаб); честные ошибки
  сохранения red-flags/сценариев; `arm-apk-controls` расширен на
  annotations/rulebook/video-tracker + consent-импорт карт.
- **Проверки**: движки 135/1754, annual 8/142, UI 44/375, `verify:apk-design` OK;
  reviewer: 1-й проход fix-first → фиксы → 2-й проход **Ship** (без блокеров).

### 5.6. Волны 4–5 «топ-уровень» (2026-12-17)

**Волна 4** (закоммичена `b2f38c704`):
- **Consent/приватность `ArmDiagnosticsHub`**: все загрузчики (v4/v3/v2, P1, TIQ,
  matchup, `armPrefCorr`, humerus-ось) читают только при явном `'1'`; live
  revoke→re-grant сбрасывает in-memory state и чистит общий набор health-ключей
  (`clearArmHealthStorage`, расширен legacy v2/v3, `he_arm_last_*`, `he_arm_ortho_*`,
  `armlifting_corrections`, старый consent-ключ; plan-ключи не удаляются — это
  тренировочные данные, не замеры); wipe сбрасывает `armPrefCorr/trackCycles/
  poseSummary/hasInjectPrev`; HTML/CSV/ICS/print/apply — через `requireConsent()`;
  `armlift-annual-bridge.engine.ts` получил внутренний consent-гейт.
- **Mixed workMax**: handler отдаёт `workMaxSource: 'profile'|'prev'|'mixed'|'none'`
  и `workMaxExplicit`; `block-builders` в auto-режиме берёт явные ключи из
  `workMaxExplicit`, а унаследованные обновляет из прошлого блока; конструктор
  персистит `workMaxAuto` для prev/mixed и `workMaxExplicit` для mixed + подпись.
- **Конструктор**: restore `returnToLoadDays`/`returnToLoadPain`, `AdSwitch`
  `readinessAutoApply` (+snapshot/restore/честный текст), opt-in чипы
  `mevFloorZeroMuscles` (+snapshot/restore), quota-тосты карт (`onSaveError`),
  ленивый `import('../../../engines/arm/arm-xlsx-export')` по клику XLSX,
  consent-гейт 13 диагностических ключей (in-memory работает, запись — с '1').
- **Контент-паритет**: `arm-exercise-why` → детерминированные `cues` (2–5 из
  `technique/comments` каталога), `tempo/peak/stretch` из флагов, `progression`
  (практика); вывод в план-вью (details), print и XLSX («Техника (cues)»,
  «Темп/пауза»); секция «📚 Методика» в `arm-rulebook-panel` (13 принципов);
  исправлен warmup-kind: `tableSession` (tendon-fuel) и дефолтный `gripFocus`
  больше не сигналы дня — armlifting/hybrid→grip, `tableDay`→table, иначе heavy.
- **Plan↔fact глубина**: `armPlanCompliance` + `tonnageKg`, `avgRir`, `adherencePct`,
  `unmatchedSessions`; новый `arm-set-feedback.engine.ts` (per-exercise
  RIR/RPE-отклонения, статусы ahead/on_track/behind/missed/no_data, подсказки
  практика; RIR-канон через `core/rir-honesty.measuredSetRir`); движки/поля
  закоммичены в волне 4, UI-блоки `plan-fact-depth` и `set-feedback` — в волне 5.
- **Правки reviewer волны 4**: RIR-канон (legacy `rir:0` без RPE → null,
  `{rir:0,rpe:7}`→3, `rirMissing`→null), warmup-маппинг, deps `consent/healthEpoch`
  для L/R-истории и humerus-опасности + сброс тиков, переприменение return-to-load
  капов после инъекций коррекций в хабе, cues не рвут десятичные/версии,
  `ArmDiarySetFact.rirMissing`, per-key clear health-ключей, дедуп tempo в UI,
  xlsx tempo fallback.

**Волна 5** (закоммичена отдельным коммитом после проверок; см. §16 аудита):
- `arm-replan.engine.ts` — `replanArmMesoFromFact` (заморозка недель < fromWeek,
  детерминированная коррекция остатка по фактам через `armSetFeedbackFromFacts`,
  капы workMax/return-to-load, `sets===workSets`, без мутации входа) + `armReplanLines`.
- `arm-diag-next-actions.engine.ts` — приоритетная цепочка действий диагностики
  (red flags → return-to-load/pain → readiness/ACWR через существующие пороги →
  отчёт/аудит/валидация → data gaps), `armDiagNextActionsSummary`,
  `ARM_DIAG_TARGET_TABS`; экспорт из `arm/index.ts`.
- `ArmAutoConstructor.tsx` — UI-блоки `plan-fact-depth` (тоннаж, ср. RIR,
  Adherence, вне плана) и `set-feedback` (per-exercise подсказки behind→missed→ahead,
  до 4 строк + summary) + тест `arm-plan-fact-ui-2026-12.test.tsx`.

**Волна 6 — финальное доведение «топ-планировщика»** (в этом запросе коммит не
запрашивался; изменения лежат в рабочем дереве, см. §17 аудита):
- **Конструктор** (`ArmAutoConstructor.tsx`):
  - «🔄 Пересчитать остаток по факту» (`data-arm="replan-from-fact"`) →
    `replanArmMesoFromFact(viewPlan, diaryFacts, { fromWeek: weekSel > 1 ? weekSel : undefined })`
    (при неделе 1 — календарная заморозка движка); `replanPlan`/`replanResult`
    как overlay над `builtPlan`, `replanNonce` в сигнатуре persist (повторный
    пересчёт пишется в хранилище; сброс overlay возвращает базу/правки),
    сброс при сборке/варианте/сбросе правок/инъекции хаба; блок
    `data-arm="replan-result"` (`armReplanLines`, честное «Изменений нет»);
    «Добить худшую точку» считается от `replanPlan ?? builtPlan` и не теряет
    активный overlay.
  - Undo/redo правок: 20 снимков, `edit-undo`/`edit-redo` (disabled/aria),
    redo очищается при новой правке, сброс стеков при сборке; все мутации
    `armEdits` идут через общий wrapper.
  - Замена упражнений: фолбэк при <2 кандидатах в substitutionGroup (паттерн/
    мышца/`ARM_SWAP_FALLBACK_GROUPS`, предпочтение оборудованию, self исключён),
    метаданные `name · equipment · difficulty`, поиск `swapQuery` (имя/оборудование/
    сложность), строка `swap-meta`; `EditorPopupSelect` для legacy-тестов
    сохраняет простое имя в одной группе.
  - JSON-бэкап плана: `data-arm="export-json"` («🗄 JSON плана»), payload
    `{ version: 1, exportedAt, plan }` (один `inputSnapshot` внутри `plan`,
    цепочка `previousPlan` вырезана), гейт `exportBlocked` +
    `assertArmPlanExportable`, `saveTextFileApk(..., 'application/json')` +
    `shareOutcomeLabel`/`flashExportError`.
  - Оверлей армлифтинга на шаге «Год»: read-only блок
    `data-arm="armlift-annual-overlay"` (spec-недели `focus`/«спец», покрытие
    ВСЕМИ пересекающимися блоками — full/partial/none, подсказка «учесть как
    ориентир / перенести вручную»), перечитывается на рендере при `step === 'year'`
    (отзыв согласия скрывает без смены шага; сам loader consent-гейт).
  - Карточка качества плана `plan-score`: `scoreArmPlan(viewPlan)` →
    «Качество плана: N/100 · band», top-3 summary, пометка «практика/эвристика,
    не медицинская норма».
  - WAF start-card: вывод `eligibilityNote` (`data-arm="waf-eligibility-note"`) и
    `approxNote` (`data-arm="waf-approx-note"`) для Para/70+.
- **Хаб диагностики** (`ArmDiagnosticsHub.tsx`):
  - Карточка `data-arm="hub-next-actions"` — top-5 действий `armDiagNextActions`
    (severity → AdBanner, `armDiagNextActionsSummary`, переход по `targetTab`
    только для валидных вкладок `TAB_DEFS`, red flags читаются только при
    согласии).
  - Журнал плана `data-arm="plan-history"` (`he_arm_plan_saved_history`, cap 5,
    соседний dedupe): `pushArmPlanHistory` перед перезаписью в инъекции и откате;
    `restoreArmPlanHistory(idx)` валидирует JSON (non-null object, не массив),
    пишет `he_arm_plan_saved` + `he_arm_last_plan`, срезает стек до idx, при
    сбое storage откатывает полу-запись и возвращает null; prev-first откат;
    успех-тост только после успешной записи, иначе честный failure-тост;
    `skippedInjury` в счётчике «Не вставлено (… травма/мобильность)».
  - Хранение снимков: журнал сохраняет raw план (может включать health-derived
    `inputSnapshot`), хранится локально как план-данные (cap 5) и НЕ входит в
    health-consent wipe (та же политика, что `he_arm_plan_saved*`).
- **Движки волны 6** (детерминированные, экспорт из `arm/index.ts`):
  - `arm-corrective-block.engine.ts` — `buildArmCorrectiveBlock`: микро-блок
    4–8 нед, фазы learn→isometric→load→integrate, 1–3 слабые точки
    (`ARM_WEAK_POINTS`/`ARM_MUSCLES`, legacy-алиасы), пул `ARM_CORRECTIONS`/
    каталог, дозы `doseForCauseV2`/`waveSetsFor`, капы `perExerciseCap`/
    `sessionLimitsForArm`, фильтры оборудования/травм, cues из `armExerciseWhy`/
    каталога; битый вход/prototype-ключи → `weeks: []` + предупреждения
    (гарды `Array.isArray(injuries)`, `hasOwnProperty`); фазы/дозы — практика.
  - `arm-pain-monitor.engine.ts` — `armPainMonitor`: 24/48ч поля
    `painBefore/painDuring/painNextMorning`, `day`, `painScale` → 0–10,
    опциональные `nightPain/sharp`; пороги BB/Silbernagel (≤5 during, <5 утро,
    night/sharp → stop), verdict `ok|caution|deload|stop|no_data`, `shouldTrain`,
    `nextStep`, `reasons` (предупреждение о битой шкале сохраняется и в no_data),
    дисклеймер «не диагноз / врач».
  - `arm-plan-score.engine.ts` — `scoreArmPlan` 0–100 + `band`
    (`QUALITY_GRADE_THRESHOLDS` 85/65/45), sub-scores safety/volume/tendon/side/
    table/balance/structure/acwr, weekly `{week, sets, flags}`, summary; blocked/
    errors/valid=false/MRV-overflow → 0; тест-неделя засчитывается только в
    окнах `planArmTestWeeks` (±2 нед); веса помечены как эвристика.
- **WAF честность**: `arm-waf.engine.ts` additive `simplified`/`approxNote` в
  `WafStartCard` (Para, 70+→Open — упрощённая сетка, «уточните у организаторов»),
  классы не менялись; `arm-pro-integration.engine.ts` `wafLine` и
  `ArmProSummary.waf` (опциональные поля); `arm-export.engine.ts` печатная
  PRO-сводка добавляет `approxNote`/`eligibilityNote`.
- **Прочее**: `arm-grip.engine.ts` `estimateGripMax` делегирует `holdE1RM`
  (`arm-load-quant`, пол 0.7, шаг 0.5 кг, комментарий «не evidence-based»,
  `implement` оставлен для совместимости API); `arm-video-tracker.tsx` —
  ревок blob-URL при замене/unmount, `disabled={busy}` + поколение загрузки
  (`loadSeqRef`); `MacrocyclePanel.tsx` — read-only `armlift-annual-overlay` в
  ARM-блоке, `#fff` ARM-секции → `var(--text)`, тест-гард запрещает raw hex.
- **Hardening после reviewer (Ship)**: persist-effect с честным flash при сбое
  хранилища и ретраем; повторный replan идемпотентен (считается от
  `applyArmEdits(builtPlan, …)`, не от overlay); без даты старта — `fromWeek:1` +
  честная подсказка `replan-hint`; «Добить худшую точку» аудитит `injectionBase`;
  `+N` фокус-недель; `restoreArmPlanHistory` валидирует форму (`weeks`) и пишет
  `he_arm_plan_saved`+`he_arm_last_plan` атомарно с откатом; инъекция/откат в хабе
  пишут план до журнала/prev с failure-тостом; видео-трекер инвалидирует
  `loadSeqRef` на unmount; `arm-pain-monitor` предупреждает о нечисловой `painScale`.
- **Тесты**: новые `arm-constructor-wave6-2026-12.test.tsx`,
  `arm-constructor-plan-score-2026-12.test.tsx`,
  `arm-hub-next-actions-2026-12.test.tsx`, `arm-corrective-block.test.ts`,
  `arm-pain-monitor.test.ts`, `arm-plan-score.test.ts`; расширены
  `arm-diagnostics-injection.test.ts`, `arm-grip.test.ts`, `arm-waf.test.ts`,
  `arm-video-tracker.test.tsx`, `macrocycle-panel-arm-chrome-2026-12.test.tsx`,
  `arm-pro-integration.test.ts`.

**Волна 7 — финальное наполнение топ-уровня** (закоммичена отдельным коммитом
после проверок; см. §18 аудита):
- **Конструктор** (`ArmAutoConstructor.tsx`): карточки `corrective-block`
  (`buildArmCorrectiveBlock` от `planAudit.missing`/`diagWeakPoints`, 4 нед, фазы
  learn→isometric→load→integrate, пометка эвристики, `corrective-empty`),
  `weekly-report` (строки из `scoreArmPlan(viewPlan).weekly`), `mev-calibration`
  (`calibrateArmMevFromFact(setFeedback, { level })` → Δ сетов/MEV N→N±1,
  `mev-note`/`mev-empty`), `adaptive-taper` (`buildArmAdaptiveTaper` с реальными
  `weeksUntilMeet` по `proDate`/`weeksUntilStart` и `baseWeeks` из
  `peakWindows[].leadWeeks`/тейпер-хвоста, режим/множители/notes/rationale,
  `adaptive-taper-note`); массовая правка `edit-propagate` (AdChip, propagate
  только дельты `patch`, независимые правки целевых недель сохраняются, один
  undo/↩ на все недели, сброс тумблера при смене недели); `proSrpe` 1..10 /
  `proPain` 0..10 с blank→undefined (пустой ввод больше не даёт green), blank-
  поля профиля → undefined.
- **Хаб** (`ArmDiagnosticsHub.tsx`): карточка `pain-monitor` (болевой монитор
  24/48ч: поля 0–10, чипы training/rest, AdSwitch ночная/резкая боль, вердикт-
  баннер, reasons, note, дисклеймер; локально, без записи в хранилище; чистится
  при wipe); `parsePainScore` 0..10 / `parseSleepHours` (0;24) / sRPE 1..10 —
  вне диапазона игнорируются; readiness из реальных полей; ACWR-мемо реактивны
  (`forceHistoryTick`, `planNonce`, `consent`, `healthEpoch`); `returnToLoad` из
  `armPlan.inputSnapshot.returnToLoad`; `hasData` учитывает дневник/ACWR/readiness.
- **Движки** (детерминированные, экспорт из `arm/index.ts`, тесты):
  `arm-mev-calibration.engine.ts` — `calibrateArmMevFromFact(rows, { minRows?,
  level? })` (majority с `on_track`: `ahead >= minRows && ahead > behind+missed+
  onTrack` → +1 сет; `behind+missed >= minRows && > ahead+onTrack` → −1;
  `mevBase/mevSuggested` из `getArmLandmarks`, защитный кламп `[0; MRV]`,
  практика/эвристика); `arm-adaptive-taper.engine.ts` — `buildArmAdaptiveTaper
  ({ readiness?, acwr?, weeksUntilMeet?, baseWeeks? })` (mode `standard|deload|
  hold|extended` из `ArmReadinessResult.status` и зон `armAcwrZoneFor`,
  `baseWeeks` 1..4, при `weeksUntilMeet < weeks` окно ужимается с сохранением
  режима/множителей, инвариант `standard` ⇒ 1/1, unknown+ACWR → заметка «тейпер
  по ACWR», эвристика помечена).
- **Тесты**: новые `arm-mev-calibration.test.ts`, `arm-adaptive-taper.test.ts`,
  `arm-constructor-wave7-2026-12.test.tsx`, `arm-hub-pain-monitor-2026-12.test.tsx`;
  расширены `arm-hub-next-actions-2026-12.test.tsx`.
- **Правки reviewer волны 7**: инвариант mode/множителей и сохранение режима при
  ужатии окна; реальные `weeksUntilMeet`/`baseWeeks`; blank-sRPE→undefined;
  propagate только дельтой + reset/смена недели; MEV majority с `on_track`;
  клампы боли/сна/sRPE; `hasData` без плана; очистка болевого монитора при wipe.

**Волна 8 — контент-паритет с ББ-авто: WAF 2026, автокоуч, сплиты, PED-методология, JSON-импорт**
(не закоммичена — коммит не запрашивался; см. §19 аудита и
`docs/ARM-WAF-2026-RESEARCH-2026-12.md`):
- **WAF 2026 (официальные правила)**: `arm-waf.engine.ts` переведён на официальный
  PDF WAF Rules & Regulations (version 2026) — официальные сетки Senior/Master/
  Grand/Senior Grand/Super Senior Grand (70+ Men — официально Open), Sub-Junior
  14–15 (Boys/Girls 70+), Junior 16–18, Youth 23; Para-классы PID/PIU/PIDH/PIUH/
  VI/HI/CPD/CPU + Junior 23; метки `+110/+90/+100/+70/70+`; `WAF_RULES_2026_SOURCE`,
  `WAF_WEIGH_IN_WINDOW_HOURS` (24–30 ч), `wafMultiEntryNote` (1.4.7) и
  `WafStartCard.multiEntryNote`; `simplified/approxNote` — только для не
  определённых правилами женских 60+/70+, женских PIDH/CPD (Open) и не
  перечисленных Para Junior 23; неизвестный `para` нормализуется в `'none'`.
  `arm-rulebook.ts`: `WAF_2026_SNAPSHOT` (+ `WAF_2026_CATEGORIES`/`WAF_2026_RULES`,
  weigh-in `maxWeightClassJump: 1`, `multiEntryRules`), реестр `[waf-2026,
  waf-2025, armlifting-usa-2026-examples]`; `arm-rulebook-eligibility.engine.ts`
  по умолчанию на 2026 + опциональная проверка `multi_entry` (1.4.7);
  `arm-rulebook-simulation.engine.ts` дефолт 2026; панель правил — заголовок
  «(WAF 2026)», в WAF-карточке конструктора выводится `multiEntryNote`
  (`data-arm="waf-multi-entry"`).
- **Автокоуч** (`arm-autocoach.engine.ts` + карточка `hook="autocoach"` «🎓 Автокоуч
  ARM» в `arm-rulebook-panel.tsx`): 6 секций (technique/deload/table/risk/recovery/
  meet), 31 подсказка с `source` и уровнем (`practice`/`review`/`cohort`/
  `systematic_review`/`cross_sectional`); риск-образование с PMID 33996446
  (обзор), 35528993 (систематический обзор, LOE 4), 29309719 (когорта), 41696553
  (поперечное, n=17); окно взвешивания WAF 2026 24–30 ч; `buildArmAutocoach`
  приоритизирует советы по readiness/ACWR/armlifting/focus/level (прототипные
  ключи `focus` защищены); числа переиспользованы из ARM-движков (-40%/0.6,
  ≥50%, 24–30 ч, deload 4-я/для 50+ 3-я), остальное — «практика».
- **Сплиты**: `ARM_SPLIT_PATTERNS` 8 → 20 (PRO 6×, поддержание 2×, travel 1×,
  home-minimal 3×, женский базовый 4×, 40+ 3×, press-акцент, toproll-акцент,
  hook-акцент, армлифтинг 3×, гибрид 4×, пик/контест 3×); `arm-selector.engine.ts`
  учитывает armlifting/hybrid/peaking и accent-технику (штраф -12 за несовпадение
  акцента); тест-перебор: каждый паттерн собирается в 4-нед план.
- **PED-методология** (`arm-ped-methodology.ts` + карточка `ped-methodology` в
  PED-секции конструктора): `recommendArmPedMethodology` — секции tendon/intensity/
  volume/monitoring/safety/schemes; переиспользует `adaptForPEDs`, `PED_META`,
  `classifyPed` и кап билдера (tendonCap 1.5×, soft 0.4, clamp 1.7×); неизвестный
  PED — предупреждение и явная строка «в билдере MRV-множитель отключается (×1.00),
  значение выше — справочное»; `ARM_PED_HONESTY_DISCLAIMER` (off-label, врач,
  WAF/WADA anti-doping); дозы не выдумываются.
- **JSON-импорт плана** (`data-arm="import-json"` в экспорте и пустом состоянии):
  файл ≤ 2 МБ, `pattern` — объект, `weeks` — непустой массив объектов с массивом
  `sessions`, каждая сессия — объект с массивом `exercises`; применение как
  built-план с persist/reset правок/replan/стека, честные ошибки; тесты на битые
  формы.
- **Тесты**: новые `arm-autocoach.test.ts` (23), `arm-ped-methodology.test.ts` (15),
  `arm-split-library.test.ts` (24), `arm-rulebook-autocoach-2026-12.test.tsx` (5),
  `arm-constructor-wave8-2026-12.test.tsx`; переписаны `arm-waf.test.ts`,
  `arm-rulebook.test.ts`; обновлены `arm-pro-integration.test.ts`,
  `arm-constructor-plan-score-2026-12.test.tsx`.

**Волна 9 — наполнение сверх ББ-авто: качество упражнений, meet-day, рекомендации,
библиотека программ** (закоммичена отдельным коммитом после проверок; см. §20 аудита):
- **Качество упражнений ARM** (`arm-exercise-quality.ts` + строка `data-arm="ex-quality"`
  в деталях упражнения конструктора): детерминированные эвристические SFR/tier-профили
  для всех 94 упражнений каталога (`ARM_EXERCISES`): `tier S/A/B/C` (11/50/29/4),
  `sfr 1..5`, `jointStress`, `technicalDemand`, `tableTransfer` (direct 39 / partial
  40 / general 15), `equipment`, `rationale`, `source` «каталог ARM + практика/
  эвристика (не медицинская норма)»; правила от флагов каталога (`peakContraction`,
  `stretchPhase`, `pauseSeconds`, `fatigueCost`, `jointStress`, `difficulty`,
  `substitutionGroup`, `movementPattern`); `armExerciseQuality(id)`,
  `armExerciseQualityLine(q)`; fallback для упражнений без специфичных флагов.
- **Meet-day (день старта)** (`arm-competition-prep.engine.ts` + карточка
  `hook="meet-day"` «🏆 День старта (meet-day)» в rulebook-панели):
  `ARM_MEET_DAY_CHECKLIST` (18 пунктов: week 4 / day_before 4 / weigh_in 4 /
  warmup 3 / table 3, каждый с `source`), `buildArmMeetDayPlan(input)` — шаги по
  фазам, окно взвешивания WAF 2026 24–30 ч (`WAF_WEIGH_IN_WINDOW_HOURS`) с
  предупреждениями вне окна/после старта/битые даты, ноль веса (1.4), переход на
  1 класс выше (1.4.6), мульти-заявки `wafMultiEntryNote` (1.4.7), вес сверх
  категории, строка разминки из `arm-warmup`, `ARM_MEET_DAY_DISCLAIMER` (практика/
  организация, не медицинская рекомендация; **никаких манипуляций водой/натрием**;
  агрессивная сгонка — врач/диетолог; при обезвоживании/боли — стоп и врач).
- **Рекомендации ARM** (`arm-recommendations.engine.ts` + карточка
  `hook="recommendations"` «📋 Рекомендации ARM» в хабе): `buildArmRecommendations
  (input)` агрегирует `scoreArmPlan`, `armSetFeedbackSummary`/`ArmSetFeedbackRow`,
  `ArmReadinessResult`, `armAcwrZoneFor`, `armPainMonitor`, `buildWafStartCard`
  (eligibility/approx/multiEntry) и честные data-gaps; `ArmRecommendation {id,
  section: safety|recovery|volume|technique|plan|data, priority 1..3, severity
  stop|warn|info, text, source}`, сортировка priority→severity→id, секции
  safety→recovery→volume→technique→plan→data, summary 2–3 строки; в хабе —
  `setFeedbackP0` (план+дневник, якорь недели 1: явный старт → `he_arm_plan_built_at`
  → сегодня, + `todayIso`), `wafProfileP0` из `he_profile_v2` только при явных
  age+weight+sex, consent-гейты сохранены.
- **Библиотека программ** (`arm-program-library.ts` + `ArmProgramLibraryPicker.tsx`
  + монтаж в шаге «Сплит» конструктора через `AdSec hook="program-library"`):
  `ARM_PROGRAM_LIBRARY` — 27 циклов (`ARM_CYCLE_LIBRARY`) + 20 сплитов
  (`ARM_SPLIT_PATTERNS`) = 47 готовых программ с `kind/discipline/weeks/level/tags/
  description/patternId/cycleId/source`; `filterArmPrograms` (query по
  title/description/tags, kind, discipline, level с `any`, weeksMin/Max, tag);
  `armProgramToPlanInput` (для сплитов валиден `buildArmPlan`, для циклов —
  `cycleId` + `fitCycleToWeeks`); пикер — поиск, чипы фильтров, список, «Выбрать»;
  выбор сплита подставляет `patternId`/недели/уровень/дисциплину и очищает цикл,
  выбор цикла — `cycId`/недели/дисциплину; честные flash-сообщения; `AdSec`
  получил opt-in `lazyMount` (пикер монтируется при первом открытии, чтобы не
  дублировать названия сплитов в DOM).
- **Тесты**: новые `arm-exercise-quality.test.ts` (12), `arm-meet-day.test.ts` (14),
  `arm-recommendations.test.ts` (13), `arm-program-library.test.ts` (21),
  `arm-program-library-picker-2026-12.test.tsx` (9),
  `arm-rulebook-meet-day-2026-12.test.tsx` (7),
  `arm-hub-recommendations-2026-12.test.tsx` (9),
  `arm-constructor-wave9-2026-12.test.tsx` (2),
  `arm-constructor-program-library-2026-12.test.tsx` (3).

**Волна 10 — зал/поездки, носимые (wearable), разминка/заминка/мобилити**
(не закоммичена — коммит не запрашивался; см. §21 аудита):
- **Профили оборудования** (`arm-gym-profiles.ts` + карточка `hook="gym-profile"`
  «🏋️ Зал и поездки» в шаге «Сплит и цикл» конструктора): 3 профиля
  `full_gym` / `home_minimal` / `travel`; требование оборудования выводится из
  поля `equipment` каталога ARM (cable/barbell/dumbbell/band/bodyweight/pullup/
  special; неизвестное → только `full_gym`, консервативно);
  `armExerciseAllowedForProfile`, `summarizeArmGymFit` (total/available/
  unavailable/replacements по всем неделям, замены по той же мышце/классу
  динамика↔статика, отсортированы по Tier/SFR), `buildArmTravelWeek` (новый
  объект недели без мутации входа: замены сохраняют sets/workSets, вес → 0 для
  bodyweight/band; без замены — снятие; честные notes). UI: чипы профиля,
  `gym-fit`, список недоступных, кнопка `gym-adapt-week` «Адаптировать неделю
  {N}» → `refreshArmPlanSnapshot` + `setBuiltPlan` + сброс правок/replan +
  persist, честные flash/заметки, повторное нажатие — «изменений нет».
- **SFR-подсказки замен**: `swapCandidatesFor` сортирует кандидатов по
  `armExerciseQuality` (Tier S→A→B→C, SFR↓, имя/id; равные — порядок каталога),
  в редакторе — строка `data-arm="swap-sfr"` «SFR-эвристика замен: name — Tier X ·
  SFR N/5 | …».
- **Носимые (wearable) для ARM** (`arm-wearable.engine.ts` + карточка
  `hook="wearable"` «⌚ Носимые (HRV/сон)» в хабе): `readArmWearableDaily`
  (санитизация: только конечные положительные числа), `mergeWearableIntoArmReadiness`,
  `armWearableFreshness` (fresh/stale/unknown по локальной дате),
  `armWearableSummary` (строки HRV/пульс/сон/дата/источник, фактор 0.80..1.05 из
  BB-эвристики, заметка), `parseArmWearableImport`; без новых storage-ключей и
  записей. Хаб: чтение только при согласии (без согласия значений в DOM нет),
  подписка на `WEARABLE_UPDATED_EVENT`, свежие данные вливаются в
  `armReadinessP0` (sleep/HRV) + маркер `readiness-wearable`; stale исключается,
  пусто — честная подсказка.
- **Разминка/заминка/мобилити** (`arm-warmup.engine.ts` + карточка
  `hook="warmup-flow"` «🔥 Разминка · заминка · мобилити» в rulebook-панели,
  в обеих ветках): `buildArmWarmup` не изменён (заморожен тестами); добавлены
  `buildArmWarmupRamp` (3–4 фазы, сумма минут = минутам `buildArmWarmup`),
  `ARM_COOLDOWN_PROTOCOL`/`buildArmCooldown` (6 шагов практики),
  `ARM_MOBILITY_FLOWS`/`buildArmMobilityFlow` (union по fails + dedupe,
  prototype-гард), `ARM_PRETABLE_ROUTINE` (6 мин pre-table). UI: чипы вида
  сессии (Тяжёлая/Памп/Техника/Стол/Хват) и фокуса мобилити (Общая/Кисть/
  Предплечье/Локоть), блоки `warmup-ramp`, `warmup-pretable`, `warmup-cooldown`,
  `warmup-mobility`, notices.
- **Тесты**: новые `arm-gym-profiles.test.ts`, `arm-wearable.test.ts`,
  `arm-warmup-flow.test.ts`, `arm-constructor-wave10-2026-12.test.tsx`,
  `arm-hub-wearable-2026-12.test.tsx`, `arm-rulebook-warmup-2026-12.test.tsx`.

**Волна 11 — про-уровень: импорт носимых в хабе, «Выбрать и собрать» + персист
профиля зала, Markdown-отчёт тренера** (не закоммичена — коммит не запрашивался;
см. §22 аудита):
- **Импорт носимых** (`ArmDiagnosticsHub.tsx`, карточка `hook="wearable"`): блок
  импорта только при согласии ARM — textarea `wearable-import-text` (CSV
  `date,hrv,rhr,sleep,steps` / JSON Garmin·Apple·Oura·Whoop), кнопка
  `wearable-import-btn` «⌚ Импортировать носимые», результат
  `wearable-import-result`; `importArmWearableText` → `parseArmWearableImport` →
  `saveWearableDaily`: **в историю пишутся все распознанные дни** (`importedDays`,
  baseline HRV по истории), последний — дневной снимок (как `BbWearableSyncBar`);
  проверка фактической записи (syncedAt + дата), при сбое — честное сообщение (в
  т.ч. «часть дней могла остаться в истории»); пустой/невалидный ввод — без
  записи; сброс состояния импорта в `resetHealthInMemory`; заметка честно говорит,
  что ключ носимого общий с ББ, а импорт/показ в ARM — только по согласию ARM.
- **Пикер программ «⚡ Выбрать и собрать»**: `ArmProgramLibraryPicker` получил
  опциональный `onPickBuild` (кнопка `program-pick-build`, aria-label; дефолт без
  пропа не меняется); в конструкторе `applyProgramEntry` (общий маппинг
  сплит/цикл, синхронный `setWeeksInput`), `handleProgramPickBuild` +
  `programBuildNonce`/`pendingProgramBuildRef`/`handleBuildRef` — сборка плана
  запускается эффектом после коммита параметров (срабатывает и при совпадении
  значений); `flash` получил единый `flashTimerRef` (новый message отменяет
  предыдущий таймер — «Выбрано…» больше не стирает «План собран…»).
- **Персист профиля оборудования**: `he_arm_gym_profile_v1` (UI-предпочтение,
  не health-ключ) — ленивое чтение с валидацией `armGymProfile` (битое/`__proto__`
  → `full_gym`), запись при выборе чипа, переживает remount.
- **Markdown-отчёт тренера** (`arm-export.engine.ts`): `buildArmCoachReportMd(plan,
  { todayIso?, athleteName? })` — детерминированный (без системных часов/RNG):
  шапка/мета → «Сводка» → «Качество и безопасность» (`scoreArmPlan`, weekly,
  validation + export-block reasons, оговорка «эвристика, не медицинская норма»)
  → «Аудит покрытия» → «Недели» (маркеры фаз/делода/пика, упражнения
  `sets×reps`, вес, Tier/SFR из `armExerciseQuality`) → «Что делать дальше»
  (`buildArmRecommendations`) → дисклеймер; санитизация переводов строк/длины;
  безопасно на битом плане; `armCoachReportFileName` (slug/транслит/дата/`.md`).
  В конструкторе — кнопка `data-arm="export-md"` «📝 Markdown-отчёт» в блоке
  экспорта: `disabled={exportBlocked}`, `assertArmPlanExportable(viewPlan)`,
  `saveTextFileApk(armCoachReportFileName(viewPlan, localIsoDate()), md,
  'text/markdown;charset=utf-8')`, `flashExportError`.
- **Тесты**: новые `arm-hub-wearable-import-2026-12.test.tsx` (8, вкл. многодневный
  CSV → история 3 дня и частичный сбой), `arm-constructor-wave11-2026-12.test.tsx` (6),
  `arm-coach-report.test.ts` (20), `arm-constructor-export-md-2026-12.test.tsx` (2);
  обновлены guard'ы wave10/program-library (легаси-литералы из комментариев
  конструктора убраны).
- **Правки reviewer волны 11**: P1 многодневный импорт (сохранялись не все дни) →
  цикл по `importedDays` + тест; P2 таймер flash → единый ref + guard; P3 —
  честная заметка об общем ключе носимого, сняты легаси-комментарии-литералы и
  обновлены старые guard'ы; заметка «часть дней могла остаться в истории».

**Волна 12 — финальная полировка про-уровня: носимые в готовности конструктора,
ленивый `xlsx`, hardening coach-report** (не закоммичена — коммит не запрашивался;
см. §23 аудита):
- **Носимые в конструкторе** (`ArmAutoConstructor.tsx`): consent-гейтованный
  `armReadinessWearable` (только при `armConsentGranted()`, свежая дата
  `localIsoDate()`, есть HRV или сон), подписка на `WEARABLE_UPDATED_EVENT`
  (`wearableTick` + cleanup `removeEventListener`); `pro7Readiness` вливает
  свежие wearable sleep/HRV в `profile` через `mergeWearableIntoArmReadiness`
  (перекрывают ручной профиль как в хабе, `stressLevel` сохраняется; без
  носимого/согласия/stale — прежний ручной путь); в карточке pro7 — строка
  `data-arm="pro7-wearable"` «⌚ Носимые (свежие, учтены в готовности): сон X ч ·
  HRV Y мс» (только присутствующие поля) только при активном носимом;
  adaptive-taper видит обновлённую
  готовность. Известное ограничение: смена согласия при открытом на том же шаге
  конструкторе без события носимого (и смена календарной даты за полночь)
  подхватываются на следующем рендере — смена шага/событие носимого/ремаунт.
- **Ленивый `xlsx`** (`arm-xlsx-export.ts`): статический `import * as XLSXNS from
  'xlsx'` убран; `buildArmXlsxBuffer(plan): Promise<Uint8Array>` — async с
  `await import('xlsx')` внутри (гейт `assertArmPlanExportable` до загрузки
  библиотеки); `downloadArmXlsx` await-ит его; HTML-XLS fallback (`buildArmXlsxHtml`)
  остаётся синхронным и xlsx не тянет; сигнатуры `buildArmXlsxHtml`/
  `downloadArmXlsx` не менялись; тесты переведены на await + source-guard
  «ленивый импорт xlsx» (нет `from 'xlsx'`/`require('xlsx')`).
- **Coach-report hardening** (`arm-export.engine.ts`): `safeString`/`ruLabel`/
  `safeNumber` — own-key lookup для discipline/level/phase/band/subscore-меток
  (`__proto__`/`constructor`/`toString` → безопасный фолбэк, не `[object Object]`),
  throw-safe `mdSafe`/`opts`/filename (бросающий `toString`/геттеры не валят
  отчёт); счётчики validation согласованы с дедуплицированными/очищенными
  списками; export-block reasons дедуплицированы; при усечении подшкал —
  явная пометка «Показаны 5 из 8 слабейших подшкал.»; детерминизм сохранён.
- **Тесты**: новые `arm-constructor-wearable-2026-12.test.tsx` (6: маркер+red/hold
  при сне 4 ч, без согласия — без маркера/значений, stale исключён, HRV-only
  yellow/deload, событие `he-wearable-updated`), расширены
  `arm-coach-report.test.ts` (прототипные ключи, бросающий `toString`, дедуп
  счётчиков, 5-из-8), `arm-constructor-export-md-2026-12.test.tsx` (blocked-план →
  disabled/no save; failed-save → «⚠ Не удалось», без «Сохранено»),
  `arm-xlsx-export.test.ts` (await + lazy source-guard),
  `arm-instructions-warmup-2026-12.test.ts` (await).

**Волна 13 — освежение носимых по visibility/focus/полуночи и закрытие
тест-гэпов §23.3** (не закоммичена — коммит не запрашивался; см. §24 аудита):
- **Освежение «свежести» носимых** (`ArmAutoConstructor.tsx`,
  `ArmDiagnosticsHub.tsx`): существующий wearable `useEffect` дополнительно
  слушает `document.visibilitychange` (bump только при `visibilityState ===
  'visible'`), `window.focus` и таймер до следующей локальной полуночи (+1000 мс,
  кап 25 ч + 1 с — покрывает 25-часовые сутки DST, с перевзводом после
  срабатывания); cleanup снимает все три слушателя и очищает таймер; комментарии
  обновлены (свежесть пересчитывается на событии носимого / visibility / focus /
  полуночи / смене шага / ремаунте).
- **Тест-гэпы движков** (`arm-xlsx-lazy-fallback.test.ts` — новый,
  `arm-coach-report.test.ts`, `arm-export.test.ts`):
  - отказ динамического `import('xlsx')` (`vi.doMock('xlsx')` с бросающей
    фабрикой + динамический импорт модуля) → `downloadArmXlsx` возвращает
    `'xls'` через HTML-XLS (HTML содержит `<table`, mime excel, `saveBlobApk`
    не вызван, `saveTextFileApk` один раз с `.xls`); blocked-план —
    `ArmPlanExportBlockedError` до попытки импорта `xlsx` (фабрика не
    вызывалась, сохранений 0);
  - coach-report: hostile `valueOf`/`toString` у числовых полей (`week`, `sets`,
    `workSets[0].weight`) и у `opts` (`todayIso`-объект, бросающий геттер
    `athleteName`) → без throw, фолбэк «### Неделя 1», «0×», без `NaN`, без
    «Дата/Атлет»; `>10` уникальных строк validation → ровно 10 строк каждого
    типа, счётчики 13 (дедуп), хвосты «… ещё 3 ошибок/блокировок/предупреждений»;
  - `armPlanExportBlockReasons`: объект с бросающим `toString`/`valueOf` в
    `blocked`/`errors` не роняет гейт; валидные строки сохраняются с дедупом;
    только враждебный объект → `[]` и `isArmPlanExportBlocked === false`
    (задокументированное поведение safeString-фильтра).
- **Тест-гэпы UI** (`arm-constructor-wearable-2026-12.test.tsx`,
  `arm-hub-wearable-2026-12.test.tsx`): mocks `arm-wearable.engine`
  (`readArmWearableDaily` обёртка вокруг actual) и `core/local-date`
  (`localIsoDate` vi.fn вокруг actual); тесты: без согласия
  `readArmWearableDaily` не вызывается (0 вызовов) и маркера нет, с согласием —
  ≥1 и маркер; unmount снимает слушатели (`he-wearable-updated`,
  `visibilitychange`, `focus`) и события после unmount не бросают; свежие
  носимые (сон 4 ч / HRV 50) перекрывают ручной профиль (8 ч / 70) в
  `pro7Readiness` (red/hold против baseline green), `stressLevel 7` из профиля
  сохраняется в DOM; `hidden → visible` `visibilitychange` пересчитывает
  свежесть (stale → fresh, маркер появляется) в конструкторе и хабе.

**Волна 14 — баг-фикс по глубокому аудиту + доказательный контент WAF 2026 §5.4/6–8
и PubMed 2024–2026** (закоммичена `f69188403`; см. §25 аудита):
- **Конструктор (P1/P2)**: `normalizeImportedArmPlan` (weeks/sessions/exercises,
  `repsRange`, `sets===workSets` через sync, `safetyWarnings`/`rationale`,
  string-coercion) + обязательный `refreshArmPlanSnapshot` при импорте JSON и
  загрузке варианта (отказ с честным flash, сырой план не персистится; скачивание
  варианта тоже нормализует/валидирует); `restoreUiFromSnapshot` сбрасывает все
  snapshot-поля к дефолтам до применения; `planDash` в `useMemo([viewPlan])`;
  defensive `repsRange?.[…] ?? '—'`; `weeksUntilStart` null-safe в конструкторе.
- **Экспорт/ICS/XLSX/валидатор**: `Array.isArray(safetyWarnings)` + guard-циклы
  валидатора; защитные `repsRange/rationale/weeks/sessions` и экранирование ВСЕХ
  полей печати; CSV/XLSX formula-prefix с `\t\r\n`; `safeFilePart` для имени
  xlsx-файла; ICS: локальные all-day даты `DTSTART;VALUE=DATE`, детерминированный
  UTC `DTSTAMP`, экранирование TEXT (`\\ ; , \n`) и folding ≤75 октетов,
  sanitized UID, при отсутствии даты старта — минимальный детерминированный
  VCALENDAR (без выдуманного «сегодня»); `armlift-ics`: `DTSTAMP ...Z`, folding,
  экранирование.
- **Движки**: `planWeightCut`/`weeksUntilStart` больше не дают фейковую 1-неделю
  без даты старта (`no_data`/`null`); `resolveCompetitionCut` в pro-integration
  (сгонка/фаза/«до старта» только по реальной дате, иначе честная заметка);
  `arm-weekly-checkin` (`null/''` ≠ 0, невалидная запись не сохраняется,
  `armCheckinTrend` без ложных нулей/energyWarn); `arm-bilateral` (`withinMrv` =
  общий кап `total ≤ mrv`, пропорциональное урезание при асимметрии,
  `isBilateralBalanced` = слабая ≥ сильной && withinMrv); `arm-mobility`
  (consent-гейт до записи, `applyArmMobilityToProfileSafe` → `{ok, status,
  restrictions}`, строковый `applyArmMobilityToProfile` возвращает
  `'OK'|'FAIL'|'NO_CONSENT'`, конструктор проверяет статус и не рапортует
  «пул отфильтрован» без записи); `arm-waf` (нормализация веса 25–250 кг
  включительно → `weightNote`, `wafAgeFromBirthYear`/`wafAgeGroupForBirthYear`
  по календарному году WAF §1.5); `resolveCompetitionCut` и авто-пик
  конструктора не считают фазу для прошедшей/сегодняшней даты; чек-ин
  отклоняет невозможные календарные даты (`isIsoDate`) и дробные недели;
  спарринг-процент нормализуется (`70|90|100`); `buildArmProSummaryHtml`
  экранирует ВСЕ поля (включая числовые/спарринг).
- **Хаб/чек-лист/трекер/аннотации**: consent-гейт `handleInjectP0` (health-данные →
  «включите согласие ARM»); единый wipe-маркер `'0'` в `ArmliftingDiagnosticsHub`
  + write-time `armConsentGranted()` в хабах и `HubScenarios` (`arm-hub-panels`);
  humerus-чеклист tri-state (`unknown→pass→fail→unknown`, `ok` только при всех 5
  pass, `warmupDone` только по явному проходу разминки, in-memory без согласия,
  persist только с согласием, честные «Проверено X из 5 / не оценено»);
  `arm-video-tracker` (boolean `waitSeeked`, скип stale-кадров по
  `|currentTime−t|≤0.05` со сбросом prev, отмена `seeked`/`loadeddata`-ожиданий
  и таймеров при unmount/новом файле); `humerusTick` пересчитывает `mvDanger`
  при переключении чек-листа; `arm-annotations-panel` (clamp `refIdx` при смене
  плана); `onMobToProfile` в хабе показывает статус (`OK`/`NO_CONSENT`/`FAIL`);
  импорт ограничен `sets/workSets ≤50` и ≤52 неделями (анти-OOM); `weeksInput`
  синхронизируется при restore, недели без снимка берутся из плана; скачивание
  варианта не блокируется `exportBlocked` текущего плана (гейт по варианту);
  `resolveCompetitionCut` сравнивает локальный календарный день старта (включая
  таймстемпы) и отклоняет сегодня/прошлое; `weightNote` (вес вне 25–250) едет в
  `wafLine`/`ArmProSummary.waf`/печать/превью; `mvDanger` без согласия учитывает
  in-memory ось чек-листа; `assessHumerusDanger` пустой угол ≠ 0°; `scoreArmPlan`
  без сессий/упражнений → 0/weak.
- **WAF 2026 §5.4, 6–8** (`arm-rulebook.ts` + панель): `WAF_2026_PARA_RULES`
  (PI sit-down: 4 рефери, контакт с креслом, помощь; HI: жесты/thumb-up старт без
  «ready go», стоп без предупреждения; VI: маска/повязка, стоп без
  предупреждения), `WAF_2026_UNIVERSAL_WORDS` (+ примечание про SHOULDER),
  `WAF_2026_WARNINGS` (раннее движение, locking up, peg, 2 предупреждения = фол),
  `WAF_2026_FOULS` (8.1–8.5: 60 с к столу, центр-лайн, касание тела, опасная
  позиция, referee grip 30 с, elbow fouls, slip-outs, ремень 2.5 см/установка);
  карточка `hook="fouls-rules"` «⚖️ Правила WAF 2026: фолы, ремень, Para» в
  WAF-ветке панели правил.
- **Автокоуч + исследование**: +4 подсказки по PubMed 2025–2026 (35 всего):
  PMID 42741895 (hook и локоть, exploratory OR 2.5, 95% CI 1.1–5.8, self-report
  n=46), 42204597 (видео 74 перелома/148: 62.2% защитная зона, ротация туловища и
  нарушение оси кисть-локоть-плечо 81.1%), 43114372 (adolescents case-control
  19/19: carrying angle/BMI), 40030076 (n=9 vs 9: изометрический PT/RFD/оксигенация)
  — с явными оговорками; research-док дополнен разделом «PubMed 2024–2026».

**Волна 15 — остаточные P3, Worker одного плана, consent-синк, WAF 2026 + Web/PubMed**
(закоммичена `30bcc5094`; см. §26 аудита):
- **Движки/P3**: `arm-norms-table` выводит Senior-сетку из канона `arm-waf`
  (дубль удалён), вес 25–250/80; `arm-builder.toStart` без `planStartWeek` →
  null (UI всегда передаёт явный `planStartWeek` = дата/сегодня, losing-gate
  работает при пустой дате), `cutPlan` от явного якоря; `arm-force-history`
  пропускает недатированные пробы (без «сегодня»), `arm-annotations.createdAt`
  детерминированный `''`; `arm-replan.progressionStep` зеркалит ставку builder
  (auto/linear/cycle-дефолт/double/wave, честные source-строки); спарринг в
  `applyArmPro` с оговоркой контекста + предупреждение builder о 100% в
  делод/пик-неделях; `hasGripHistory` — только датированные пробы.
- **Async build**: worker-handler/worker/client поддерживают `kind:'build'`
  (`buildArmPlanAsync`, `isArmBuildWorkerSupported`, `prewarmArmBuildWorker`),
  год сохранён; `ArmAutoConstructor` — `buildInput`/`applyBuiltPlan`, worker-
  ветка с busy (`disabled`, `inert`, `pointer-events:none`, `aria-busy`),
  stale-seq guard и unmount-отменой; в jsdom/старом WebView — синхронный путь.
- **Consent-хабы**: чипы читают фактический маркер и синхронизируются по
  `storage`/`focus`/`visibilitychange`; внешний отзыв сбрасывает in-memory
  состояние, клик после отзыва даёт согласие заново; внешний грант не затирает
  свежие данные другого хаба дефолтными persist-записями.
- **WAF/PubMed/Web**: WAF 2026 PDF перепроверен (23.10.2026, 457056 байт, 19
  страниц; амендментов нет; майская ссылка 404); добавлены 7 фактов
  `WAF_2026_GENERAL_RULES` (§1.2, 2.13, 4.1.4, 4.1.4.1, 5.3.2, 5.3.4 + safety-
  оговорка, 5.3.6) в rulebook/панель; research-док — новые case-report’ы
  PMID 41211474 (scapholunate dissociation, n=1) и 42037886 (спиральный
  перелом плеча, n=1), Crossref-метаданные проверены.

**Волна 16 — дизайн-токены ARM UI, consent-гидратация, IronMind/PubMed-верификация**
(закоммичена `a74900608`; см. §27 аудита):
- **Токены**: raw-hex в ARM TSX заменены на `var(--ad-*)`; в `arm-design.css`
  добавлены палитра `--ad-c-*`, `--ad-sheet-bg`, `--ad-video-bg` и RGB-тройки
  `--ad-*-rgb`; inline-альфа через `rgba(var(…-rgb), α)` (без `color-mix()` —
  старые WebView <111); canvas `#000` — 2 разрешённых исключения; guard
  `arm-apk-controls.test.ts` ловит raw-hex/`color-mix(` и покрывает
  `ArmProgramLibraryPicker.tsx`.
- **Consent**: внешний грант `0→1` гидратирует v4/P1/TIQ/матчап/pref (hub) и
  `loadState/loadDiag` (lift) — первая правка не затирает чужие данные; клик
  чипа идёт по показанному `consentOn` (по «выключить» — отзыв; по «Дать
  согласие» — выдача).
- **Исследование**: IronMind live 2026-12-19 — RT M130.5/F77.2 (80.0 Mason
  2024 — альт. признание, не страница IronMind), Axle/Hub/Block совпали;
  Armlifting USA сайт недоступен (200/обрыв, records 404) — 2026 правила не
  перепроверены и не выдумываются; research-док §7 + смежные PubMed
  (41210037, 39556818, 42190372, 40327343, 43006059) с оговорками.
- **P3**: `toStart` проверяет `isIsoDate` (без rollover битой даты), сообщение
  авто-пика «уже прошла или сегодня», `loadForceTrials` проверяет массив,
  `WAF_RULES_2026_SOURCE` синхронизирован (2026-12-19).

**Волна 17 — визуальный QA 390×844/1440×900, Armlifting USA 2026 через Wayback,
правки UI и данных** (закоммичена `a5bd6e9f8`; см. §28 аудита):
- **UI-баги из QA**: `TrainingScreen` — `zIndex: 7` для `constructor`/`hero`
  (баннер «Облако недоступно» больше не накрывает шапку конструктора);
  `.ad-chip { min-width: 44px }`; kit-`AdSec` (`arm-design-system.tsx`) обёрнут
  в один child (свёрнутое тело больше не занимает пустую высоту: экспорт
  338→68 px, шаг 6 `scrollHeight` 13874→5235); ARM-`AdSec` — inline
  `overflow: hidden` убран (глобальный mobile-рул делал его visible → пустой
  скролл 8110 px и вылет); `.ad-sheet` в `.ad-grid` на ≤560 px — вся строка +
  ellipsis label + `min-width:0` (шеврон/значение внутри, `scrollWidth` 429→390);
  `.ad-tag` — перенос длинных подсказок вместо вылета; дубль CTA шага 6 убран;
  пустые состояния 5/6/Экспорт ведут на «Сплит и цикл» (кнопка «Собрать план»);
  локализованы фазы недель/делод, фазы возврата к нагрузке, фазы года
  (`arm-annual.ts`), отчёт качества (`arm-report`/`arm-metrics`: «Арм-план:
  Армрестлинг · …», «накопление/делод/…», «Стол — сессии/минуты/объём»,
  «Сухожилия…», «Боковое давление»), уровни бенчмарков/техника/направление
  хаба (`benchLevelRu`, `HUB_TECHNIQUE_RU`, `HUB_DIRECTION_RU`), сводка
  копирования; десктоп — корень `maxWidth: 980` по центру.
- **Armlifting USA 2026** (Wayback 2026-09-05 + официальные Google Docs/Drive
  PDF/Sheets live 2026-12-19; live-сайт обрывается): `arm-rulebook.ts` — 9
  протоколов (Worlds: 60mm Axle max `one_minute_max` без unlimited/miss; SSE
  Anvil unlimited/60с/eliminate; 2"×5" Saxon Medley `medley_60s`/no_elimination;
  Super Series Stage 1/2 — Raptor 1.75", Saxon 3"×4", Rogue GFC, 2" Country
  Crush, Blue Fat Gripz DOH, Freestyle Hub), `globalRulesDefined: true` +
  `ARMLIFTING_USA_2026_GENERAL_RULES`, 4 источника `verifiedAt: 2026-12-19`;
  симулятор/панель — новые режимы/9 чипов; `arm-pro5-platform-rules` — тексты
  правил и `LMS_RULES_2026` по источникам (убраны неподтверждённые «1 с»,
  «до 4 заявок», «шаг 2.5/5 кг», «thumbless запрещён» для Saxon, «2 платформы»
  CC, «2.5 кг»/«Arnold» GFC); `arm-platform`/`arm-implement-ladder` — числа
  `PLATFORM_WR`/`LADDER_WR` и скоринг не менялись, шапка/`wrRef` честно
  разделяют IronMind WR, официальный AUSA RT leaderboard W80+ Hafsa Mason 80.0,
  классовые лидерборды и внутренние ориентиры; `arm-medley`/`armlift-failure-modes`
  — оговорки (упрощённая модель, форматные последствия промаха); research §7.1–7.2
  переписан (Wayback URL/время, факты, таблица снарядов, лидерборды, конфликты
  master/individual); docs PRO-5 обновлены.
- **Тесты**: обновлены/добавлены `arm-rulebook*`, `arm-pro5`, `arm-cycle-r5`,
  `arm-rulebook-panel`, `arm-quality-gates`, `arm-constructor-wave6`,
  `arm-diagnostics-hub`; воркеры + лид: engines **160/2246 EXIT=0**, type-check
  EXIT=0, `verify:apk-design` OK, Prettier/diff-check OK; UI-прогон — 1 тест
  ждал старые англ. подписи (исправлен), финальный прогон — см. §28.

**Волна 18 — интернет-верификация IronMind/AUSA/PubMed, локализация UI и движков,
a11y и честность подписей** (закоммичена `8ac803521`; см. §29 аудита,
research §7.1–7.2, §8):
- **Интернет-верификация 2026-12-19**: IronMind live — контроль **1 с** до
  down-signal и 1 мин/без лимита попыток на **всех четырёх** страницах
  (RT/Axle/Hub/Block); AUSA-hosted PDF для Axle/Hub 1 с не прописывают —
  в `arm-pro5-platform-rules`/`armlift-failure-modes` источники разделены
  (`FAIL_LOCKOUT_RT`, «Стойка 1с» у RT/Axle/Hub; `pinch_block` — обобщённый блок
  хаба 80/45, не IronMind Block 51.40/31.55, поэтому без секунды — ограничение
  модели, research §7.1); `LMS_RULES_2026`: 1 с — правило живых страниц IronMind,
  не общего LMS-формата AUSA. Silver Bullet:
  IronMind live WR Ж №2 — **Людмила Гайдученко 47.17 с (17.11.2026)**
  (`silverRefNote('2')`, тест `armlifting-pro4`; М №3 58.53 / М №4 30.98 без
  изменений). Armlifting USA: live `/rules` снова оборвался (14 925 / 207 212
  байт), Wayback CDX — только снимок 2026-09-05; URL официальных Google
  Docs/PDF/Sheets — research §8.1; `arm-rulebook.ts` — 3 пункта
  `ARMLIFTING_USA_2026_GENERAL_RULES` (процентный общий зачёт, тай-брейк по весу
  — две формулировки, Silver Bullet 1–100, официальное оборудование, случайный
  контакт на лок-ауте); ограничение про `one_minute_max` уже было в волне 17.
  PubMed/Europe PMC:
  новых релевантных работ 2024–2026 нет, отзывов нет; Erratum PMID 34405084 к
  обзору PMID 33996446 (без изменения данных). `PLATFORM_WR`/`LADDER_WR` числа и
  скоринг не менялись.
- **Локализация (RU) движков и UI**: `arm-selector` (rationale/warnings сплита),
  `arm-report`/`arm-plan-score`/`arm-export` (флаги делод/тейпер/пик, мышцы,
  «Боковое давление», «Сессии стола», печать фаз/уровня, `ARM_IMPLEMENT_LABEL` в
  `arm-types`), `arm-annual`/`arm-macrocycle` (`MACRO_PHASE_RU`),
  `arm-builder`, `arm-methodology`, `arm-warmup`/`arm-competition-prep` (убраны
  имена функций/файлов из текста), `arm-implement-ladder`; rulebook-воркер:
  `arm-rulebook-simulation`/`-eligibility` (русские ошибки/detail),
  `arm-rulebook-panel` (RU-уровни доказательности, протоколы, WAF-лейблы,
  мобилити); хаб-воркер: `arm-hub-shared.ts` (дисплей-хелперы `wpLabelShort`,
  `muscleRu`, `causeRu`, `specKindRu`, `vbtZoneRu`, `findingLevelRu`,
  `diaryStatusRu`, `sideRu`, `rehabPhaseRu`, `rehabInjuryRu`, `mobilityFailRu`,
  `subGroupRu`, `fTestRu`, `benchMetricRu`, `armExerciseRu`) и
  `arm-hub-panels/tabs1/tabs2/correction-tab/pick`, `ArmGripCard`,
  `ArmTechniqueCard`, `ArmHeatmap` (weak/cause/muscle/exercise-id/VBT/уровни/
  реабилитация → русские подписи; `Setup`→«Установка», `score`→«балл»,
  `Left/Right`→левая/правая, `Beginner/Inter/…`→«Новичок/Средний/Продвинутый/
  На курсе», пустые `AdField label=" "` → осмысленные; плюрализация `ruCount`);
  диаг-воркер: `armlift-diagnosis.engine.ts` (1 с cue для RT/Axle/Hub, fault-cue
  по названиям фолов), `ArmliftingDiagnosticsHub.tsx` (LMS-оговорка, `Bridge:`
  dev-текст → русский, id через каталог), `arm-pain-monitor`,
  `arm-recommendations`, `arm-adaptive-taper` (убраны `baseWeeks`/`volumeMult`/
  `intensityMult`/`weeksUntilMeet`/`Base-окно`/`arm-acwr`/`arm-readiness`),
  `arm-return-to-load`, `arm-diag-next-actions` (фазы возврата, зоны ACWR,
  мышцы, дубли), `arm-diagnostics-hub`; `ArmAutoConstructor.tsx` (ACWR-зона,
  флеш уровня, циклы/сводка, пикер/импорт/журнал помоста, теги инъекции,
  `PHASE_SHORT_RU`/`SIDE_RU`, `diagWeakLink`, дубли → имена, `hammer_curl_thick`);
  по ревью: `arm-injury-guard`/`arm-pro5-core` (предупреждения без сырых muscle-id
  и группы), `arm-calendar` (focus базового этапа), `ARM_IMPLEMENT_LABEL` на все
  ключи `PLATFORM_WR`/medley, `ARMLIFT_IMPL_RU` + `fat_gripz`, `ARMLIFT_DAY_TAG_RU`
  + `GripHeavy`, `arm-export` без дубля фазы, `arm-builder` rationale без токена
  `PLATFORM_WR`, correction-сессия/профилактика без сырых id, `HUB_TECHNIQUE_RU.unknown`,
  fallback бенчмарков без `WristCurl/Coc`.
- **a11y / честность / вёрстка**: `arm-hub-panels.tsx` — coverage-чипы стали
  `<button className="ad-chip" aria-pressed>` (были `<span role="button">`),
  бридж-тексты по-русски; `arm-hub-tabs1.tsx` — WR-строки разделяют IronMind WR
  и внутренние ориентиры (hero: `IronMind WR: RT M 130.5 / Ж 77.2`; 80.0 — только
  класс-лидерборд AUSA; сноска согласована, хуки `force-wr-note`/`hub-wr-footnote`),
  VBT-зона → норма/внимание/стоп, pose picker —
  скрытый input + кнопка `AdBtn`; `arm-hub-shared.ts` — `TAB_DEFS.desc` без
  устаревших WR; `ArmDiagnosticsHub.tsx` — вердикт болевого монитора по-русски
  (summary/заголовок), тост «проб»; `armlifting-diagnostics.engine.ts` — LMS-строка
  HTML-экспорта без «промах = выбыл, вниз нельзя» (эвристика шага + формат у
  организатора); `armlift-attempt-plan.engine.ts` — note про IronMind «без лимита
  попыток в минуту» и формат события; `arm-design.css` — `.ad-sec-head .ad-sec-t`
  `flex: 1 1 auto; min-width: 0` (320 px: длинные заголовки переносятся,
  `scrollWidth` 366→320), sheet-card overflow классом `.ad-sheet-card` (guard в
  `arm-apk-controls.test.ts`).
- **Тесты**: обновлены 18 engine-тестов и 11 UI-тестов под новые факты/строки;
  добавлены регрессии (согласованность WR hero/сноски, полнота
  `ARM_IMPLEMENT_LABEL` над `PLATFORM_WR`/medley, `foreignPoolWarnings` без
  snake_case, история `fat_gripz`, сессия/профилактика коррекции без сырых id);
  числа/логика `PLATFORM_WR`/`LADDER_WR`, симуляция rulebook, скоринг и пороги не
  менялись. Проверки — см. §29.2 аудита.

**Волна 19 — локализация экспорта/печати, хаб/a11y, алиасы ключей правил**
(закоммичена `f2772f034`; см. §30 аудита):
- **Экспорт/печать**: `arm-export.engine.ts` — чипы шапки печати
  (level/discipline/technique), штамп плана по имени, `direction`, «холд Nс»,
  `sessionTag` (HTML/ICS/CSV/MD, `ARM_SESSION_TAG_LABEL`, `test→Тест`), уровень
  finding, фаза движения, `benchLevel`, уровень доказательности методики
  (`ARM_EVIDENCE_LEVEL_RU`), PRO-сводка (WAF-возраст, слабая рука, fit/taper,
  CoC через `COC_RU`, снаряд помоста), CSV (фаза/мышца/тег), MD (tableKind,
  sessionTag, severity `[СТОП]/[ВНИМАНИЕ]/[ИНФО]`, источник, статус валидации,
  «Класс N · SFR», без сырых дублей в скобках); `arm-xlsx-export.ts` — фаза/
  мышца/тег/уровень методики, «Холд с», имя в футере; `armlifting-diagnostics.
  engine.ts` — уровень/пол в HTML и снаряд в CSV; `armlift-ics.engine.ts` —
  мышцы/снаряд; `arm-macrocycle.engine.ts` — фаза в описании/ rationale;
  `arm-methodology.ts` — общая `ARM_EVIDENCE_LEVEL_RU` (панель правил переведена
  на неё); `arm-waf.engine.ts` — `WAF_AGE_GROUP_RU` (печать, rationale
  `arm-pro-integration`, WAF-карточка конструктора).
- **Хаб/UI/a11y**: `arm-hub-panels.tsx` — подзаголовок «6 вкладок: …» вместо
  «6 табов × …», тег «Стол …% (3/2/1) · Сухожилия …/… · WAF …кг»,
  «Сухожилия: …», фаза движения через `matchPhaseRu`; `arm-hub-shared.ts` —
  `ARM_SUBGROUP_RU` на все группы каталога ARM + `test`/`endurance_iso`,
  `MATCH_PHASE_RU`/`matchPhaseRu`; `arm-hub-correction-tab.tsx` — «Фаза схватки»
  по-русски; убраны inline `whiteSpace: 'nowrap'` (`arm-hub-correction-tab`,
  `arm-hub-pick`, `ArmliftingDiagnosticsHub`), guard `arm-apk-controls`
  расширен на `nowrap`; `ArmAutoConstructor.tsx` — `preventDefault()` на
  Space/Enter выбора сплита/цикла; `OrthoScreenCard.tsx` — без имени
  localStorage-ключа; `arm-diag-next-actions.engine.ts` — `[стоп]/[внимание]/
  [инфо]` в `armDiagNextActionsSummary` (поле severity машинное).
- **Правила**: `arm-pro5-platform-rules.engine.ts` `platformRuleFor` —
  алиасы `raptor_175`/`raptor` → `raptor_1h`, `fat_gripz`/`blue_fat_gripz` →
  `fat_gripz_doh`; числа/скоринг не менялись.
- **Тесты/проверки**: engines **160/2255 EXIT=0**, ARM UI **84/714 EXIT=0**,
  type-check EXIT=0, markers OK, Prettier/diff-check clean (33 файла), браузер
  390×844 — хаб без вылетов/мелких целей, подзаголовок и теги локализованы.
  Субагенты (worker/reviewer/verifier) были недоступны по лимиту провайдера —
  разведка экспорта (explore) + реализация/проверки лида; подробности и остаток —
  §30 аудита.

**Волна 20 — data-wiring ARM-планировщика и годовой проброс** (не закоммичена,
рабочее дерево — 22 файла: 17 `M` + 5 `??`; см. §31 аудита):
- **Ранее display-only данные → расчёт**: `ArmBuilderInput` получил
  `painMonitor`, `acwrDangerMuscles`, `mevCalibration`, `adaptiveTaper`,
  `acwrRatio`, `workMaxByExercise`. Билдер: вердикт боль-монитора
  (`stop`/`deload` → неделя 1 делод; `caution`/`no_data` — строка rationale);
  ACWR-danger мышцы ×0.8 первые 2 недели; MEV-калибровка по факту (цель,
  MEV-floor, диагностика; кламп `[0; эффективный MRV]`); адаптивный тейпер
  (`arm-adaptive-taper`) — объём/интенсивность к хвосту `taperStateFor`,
  отдельным `adaptiveVolMult` цели (классическая нормализация `arm-annual`
  его не гасит), на хвосте non-classic цикла не применяется (нет двойного
  среза), `extended`-rationale с фактическим span и пометкой «окно не
  расширяется»; `workMaxByExercise` — точечный вес по `exerciseId`;
  `effectiveArmWorkMax` (бенч → явный `workMax` → калибровка в пустые ключи)
  для инъекций; `wEstimated` по `effectiveWorkMax`; return-to-load caps
  exercise-aware (билдер/финализатор/`arm-replan`/инъекции).
- **Мост/UI**: `arm-bridge-payload` + `ArmDiagnosticsHub` пробрасывают raw
  `painMonitor` (`parsePainScore`/`day`/`nightPain`/`sharp`) → `armPainMonitor`;
  `ArmAutoConstructor`: `adaptiveTaper: true`, надёжный ACWR-гейт
  (`lowBase`/≥8 записей sRPE — канон `acwrMultFor`; сырой ratio остаётся
  только в карточке), `workMaxByExercise` из профиля и его restore из снапшота,
  носимые сон/HRV перекрывают ручной профиль в recovery, diary хранит
  `velocityLossPct/elbowPain/wristPain`, `armProfile` (`age`/`rtKg`/`pinchKg`)
  только в пустые ручные поля, годовые конфиги несут живые поля и `ageYears`
  из ручного `proAge` (приоритет над профилем), preview тейпера выровнен с
  билдером через `taperStateFor`. `MacrocyclePanel.armBuildOpts` — `bodyWeightKg`,
  `targetWeightKg`, `workMaxByExercise`, diary с VBT/болью.
- **Годовой проброс**: `buildArmBlock` передаёт все поля `config`/`opts`
  (включая поля волны 20, `tableTimeRatio/pedDoses/courseIntensity/
  enableHumerusGuard/arm/trackCsv/gripWeek/gripAuto`) в `buildArmPlan`.
- **Локализация/экспорт**: `keyJoint` в `ARM_BIOMECH` — 12 строк только
  по-русски (эвристики `armAngleValueForWeakPoint` обновлены); печать
  `arm-export` без дубля «(делод)»; `arm-diagnostics-export` —
  русские `level/technique/scoreLevel/cause/matchPoint` (fallback как есть).
- **Тесты/проверки**: engines **164/2337 EXIT=0**, ARM UI **85/729 EXIT=0**,
  macrocycle-panel **6/91 EXIT=0**, type-check EXIT=0, markers OK,
  Prettier/diff-check clean (22 файла + 3 дока), браузер 390×844 — план 8 нед/
  33 сессии/150 упр., шаги 5–6 без вылетов/`NaN`, HTML-интерактив ARM <44 px — 0.
  Review-фиксы (2 раунда): ACWR-гейт `lowBase`/валидные сессии ≥8, adaptive
  volume вне `weekMult` (годовая нормализация не гасит; non-classic цикл — без
  двойного среза, preview 1/1 + «не применены»), exercise-aware return-to-load
  caps + bench-only снимок/ручная добивка, кламп MEV эффективным MRV, `proAge`
  в годовых конфигах, `wEstimated` по `effectiveWorkMax`, restore
  `workMaxByExercise`, extended-rationale/preview `taperStateFor`, diary
  VBT/боль в `MacrocyclePanel`. Подробности и остаток — §31 аудита и бэклог.

**Волна 21 — полное закрытие остатка ARM-планировщика** (коммит
`23129e157 (+ nav-фикс `8af104e85`)` + доки `docs-коммит волны 21`; см. §32 аудита):
- **Платформа/имплементы/шкала WR**: отдельный `ironmind_block` (WR M 51.40 /
  Ж 31.55, Толонен 2018 / Робертс 2017; правила IronMind live: 1 мин после
  вызова, без лимита попыток в минуту, 1 с контроль до down-signal, thumbless
  запрещён, pin 15", ~параллель, только мел; отличие от AUSA Blockbuster Pinch
  Block PDF); `pinch_block` остаётся обобщённым блоком 80/45; cue «Стойка 1с»
  только RT/Axle/Hub/ironmind_block; `PLATFORM_WR.rolling_thunder.femaleKg`
  80.0 → 77.2 (IronMind WR Ж), AUSA W80+ 80.0 — только в `wrRef` как классовый
  лидерборд; internal-ориентиры помечаются «% ориентира»/«ориентир»; секция
  «🏋️ Правила снарядов 2026: IronMind / Armlifting USA» в
  `arm-rulebook-panel.tsx` из `PLATFORM_RULES_2026`/`platformRuleFor` (без
  сырых id); `arm-norms-table` — дубль WAF-сетки уже устранён (канон `arm-waf`).
- **Локализация**: builder rationale/comment/note, pro-integration, matchup,
  `UserWeek.name/focus` (display RU, машинный тег в `armMetadata.sessionTag`),
  export-футер печати, прямые движки (RFD/CoC/pyramid/contest-sim/sim-apply/
  grip-rpe/pro5-safety/grip-protocol/ped-methodology/cycle-library/for/regimen/
  implement-ladder/armlift-diagnosis/correction/pro5-singles), UI-подсказки/
  матчап/сводка движения; `tendon-cap` в `nav.ts`/`TrainingScreen.tsx` →
  «сухожильный лимит»; машинные CSV/XLSX-ключи и доменные аббревиатуры —
  осознанно.
- **Правила/скоринг/contest-prep**: официальный medley-скоринг
  `scoreMedleyGroup`/`simulateMedleyOfficial` (50/70/80, +20 за 10 повторов до
  100, Example 2 70/82.5/87.5/100, лучший группы = 100; границы вне документа
  явно отмечены и покрыты тестами); Flights&Rounds структурирован
  (`ARMLIFTING_USA_2026_FLIGHTS_AND_ROUNDS` + helpers: компенсация 5/4/3→1/2/3
  мин, порядок вес↑/lot, +2.5 кг (5#), 3 раунда, флайты ≤14, 10+/15+, смены
  веса); contest-prep — только предупреждения/PMID-DOI (`ARM_CONTEST_PREP_
  EVIDENCE_NOTES`, 9 источников + pose-arm WAF; протоколов воды/натрия/сауны/
  диуретиков и доз нет; UI-блок источников в meet-day); NATA 2–3% тезис убран
  как не подтверждённый full-text; Armlifting USA live-сайт по-прежнему
  обрывается (14 925 байт), официальные Docs/Sheets живые — мониторинг.
- **Конструктор/библиотека/a11y/CSS**: `calibration`→`effectiveArmWorkMax`,
  `calPriority` default A (UI+движки), preview `cycleOwnsTaper` с fit/consent,
  consent-гейт цикла в finalize/annual (`cycleAppliedToPlan`), `hubKg`→
  `bench.hubKg` (min pinch/hub) + поле «Hub, кг» + restore + armProfile;
  `normalizeImportedArmPlan` без выдуманного `repsRange`, лимит 200+warn;
  `ArmHeatmap` roving tabindex/стрелки/Home-End/русские aria/status/focus;
  нативные `<button>` вместо `div role="button"`; отдельный полноэкранный
  `ArmProgramLibraryScreen` (portal, aria-modal, Esc/Tab-trap, Android back,
  стабильный `closeStable`, `onCloseRef`, safe-area, без raw hex) + кнопка в
  конструкторе; `arm-design.css` — 82 raw-hex строки → `var(--ad-*)` + 14
  новых токенов + CSS-гард в `arm-apk-controls`; `lift-history-cleared`
  («История очищена») + маркер очистки; armlift-ICS `DTSTAMP`/UID от
  `startDate`; `weeksUntilStart` 0/`Date.UTC` DST-safe; replan wave-шаг без
  выдуманного `+1.5%/блок` + тест forwarding `workMaxByExercise`.
- **Ретро волны 19 (F1–F5)**: armlift-ICS мапит exercise-id через
  `getArmExerciseById`; `OrthoScreenCard` честный текст; единая
  `ARM_MATCH_PHASE_RU` (`установка`/`пин`) в `arm-match-phases` для hub/export/
  конструктора; позитивный RU-band ассерт в `arm-coach-report.test.ts`.
- **Проверки**: engines **169/2424 EXIT=0**, ARM UI **88/757 EXIT=0**,
  macrocycle-panel **6/91 EXIT=0**, type-check EXIT=0, markers OK,
  Prettier/diff-check clean; `reviewer` — **ship** (P0–P2 нет; 4 P3-замечания закрыты `9e64b2b24`: opts.cycleConsent, DST date-only, невалидный calPriority, остатки локализации); `verifier` —
  **PASS** (повторный проход: scope/статика/28 файлов-505 тестов; после P3 — полные engines 169/2424, ARM UI 88/757, macrocycle 6/91); APK debug build + эмулятор-smoke — **PASS**: локальный debug-APK (138.4 MB) собран (`npm run build` 1m40s → `cap sync android` → `gradlew assembleDebug` 42s), установлен на `bbh_api36` (Android 16 AOSP, headless); WebView-smoke через CDP: приложение запустилось (Health Engine 3.0.5/build 7), ARM-конструктор собрал план 8 нед / 33 сессии / 150 упр., полноэкранная библиотека открылась/закрылась, шаги 5–6 `sw=cw=412`, HTML-интерактив <44 px — 0, вылетов 0, `NaN/undefined` нет, карточка тейпера на месте, `localStorage` сохранил план и согласие; logcat без FATAL/Uncaught/TypeError; эмулятор остановлен;
  пуш/CI — код в `origin/main` (`7c7a64483..8af104e85`; CI Pipeline run 50512319651 — **success**); финальные коммиты `9e64b2b24` + docs-коммит отправлены отдельным push, CI Pipeline запускается на финальном head (см. GitHub Actions / отчёт сессии). Подробности — §32 аудита и бэклог.

## 6. Осознанные границы

- SFR/персональный SFR, female-layer, contest-prep вода/натрий/углеводы, BFR/DC/методы BB —
  это бодибилдинг-специфика; для ARM не копируем.
- Worker/async build ARM — **закрыто волной 15**: год (`buildArmYearAsync`) и один
  план (`buildArmPlanAsync`) идут в module Worker с синхронным fallback (jsdom/
  старый WebView/ошибка/таймаут); UI-ветка в `ArmAutoConstructor` (busy/disabled,
  stale-seq guard; sync-путь в jsdom сохранён для тестов и старых WebView).
- Пластики/диски/тренажёрные профили — специфичны для штанги; ARM использует имплементы
  (RT/Axle/pinch/CoC) и уже имеет `arm-implement-ladder`.
- Медицинские пороги не меняем без источника; новые принципы — методика/практика.
