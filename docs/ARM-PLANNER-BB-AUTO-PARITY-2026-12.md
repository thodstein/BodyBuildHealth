# Паритет ARM-планировщика с BB-Auto: анализ, исследования и план (2026-12-16)

## 1. Метод и цифры

Сравнение `src/engines/arm` + ARM UI (`ArmAutoConstructor.tsx`, `ArmDiagnosticsHub.tsx`,
`arm-hub-*.tsx`, `MacrocyclePanel` ARM-ветка) с BB-Auto
(`src/engines/bb`, `BbAutoConstructor.tsx`, `bb-step-*.tsx`, guard-тесты).

| Метрика | BB-Auto | ARM (до волны → после) | Комментарий |
|---|---|---|---|
| Engine-модулей (.ts, без index) | 154 | 145 → **148** | +3 parity-модуля (why, methodology, xlsx) |
| Engine-тестов (файлов) | 338 | 127 → **132** | +5 файлов (content, xlsx, xlsx-native, consistency, consent-stores) |
| UI-тестов TrainingScreen_parts | 54 (`bb-*`) | 36 → **40** (`arm-*`) | +apk-controls, +a11y-dialogs, +wiring, +ui-parity |
| Доков-аудитов | 27 (`BB-*`) | 13 → **14** (`ARM-*`) | добавлен этот документ |
| Content-layer «что/зачем/почему» | `bb-exercise-instructions` | закрыто этой волной | `arm-exercise-why.ts` (94/94 id) + `arm-methodology.ts` (10 принципов) |
| XLSX-экспорт | есть (TA/combat/BB) | закрыто этой волной | `arm-xlsx-export.ts`, кнопка `data-arm="export-xlsx"` |
| APK-controls / a11y guard | `bb-auto-apk-controls`, `bb-a11y-dialogs` | закрыто этой волной | `arm-apk-controls.test.ts`, `arm-a11y-dialogs.test.tsx`, `arm-wiring.test.ts` |
| Worker/async build | `bb-build-async` + worker | нет (только yield в годовой сборке) | осознанный следующий шаг |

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

| # | Баг | Где | Приоритет | Статус |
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
| 10 | Мульти-блочный `workMaxAuto` наследует стартовый snapshot workMax → прогрессия между блоками стоит | `arm-annual.ts`, `block-builders.engine.ts` | P1 | **осознанно**: `workMaxAuto` нельзя отличить от явного snapshot без правки shared `block-builders`; прогрессия поверх snapshot ломает контракт transfer-тестов (двойной счёт weekLoadMult). Инференс работает только для ключей без snapshot; включение auto-прогрессии — отдельная задача с явным флагом в `block-builders` |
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

- [x] W1 Content: `arm-exercise-why.ts` (94/94 id), `arm-methodology.ts` (10 принципов
  с PMID/DOI/уровнями), `arm-content-methodology.test.ts` (12 тестов). UI plan-view/print —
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

## 6. Осознанные границы

- SFR/персональный SFR, female-layer, contest-prep вода/натрий/углеводы, BFR/DC/методы BB —
  это бодибилдинг-специфика; для ARM не копируем.
- Worker/async build ARM — следующий шаг после стабилизации UI (сейчас годовая сборка
  делает yield, 52-недельный план считается быстро).
- Пластики/диски/тренажёрные профили — специфичны для штанги; ARM использует имплементы
  (RT/Axle/pinch/CoC) и уже имеет `arm-implement-ladder`.
- Медицинские пороги не меняем без источника; новые принципы — методика/практика.
