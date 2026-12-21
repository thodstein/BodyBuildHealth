# Паритет наполнения ТА/стронг-планировщика с BB-Auto — измеримый аудит (2026-12-21)

> Цикл глубокого анализа силового планировщика (ТА/стронгмен). Документ — измеримое сравнение наполнения
> «не хуже BB-Auto»: библиотеки, каталоги, пояснения, методики, доказательность, тесты, визуал, PED.
> Замеры сняты с рабочего дерева 2026-12-21 (read-only разведка, PowerShell `Get-Content -Encoding UTF8` + regex-подсчёт
> записей в массивах/объектах; «строк» — строки файла, «симв.» — UTF-16 code units).
> Чужие WIP-файлы других сессий не изменялись; сам документ — только фиксация фактов и план закрытия разрывов.
> Связанные документы: `docs/TA-PLANNER-BB-AUTO-PARITY-2026-12.md` (исторический, 15.12 + баннер 20.12),
> `docs/TA-PLANNER-DEEP-ANALYSIS-2026-12-21.md`, `docs/TA-PLANNER-TWO-PATHS-2026-12-21.md`,
> `docs/TA-PLANNER-TOP-PLAN-2026-12-21.md`.

## 1. Что такое BB-Auto (определение, чтобы не перепутать)

**BB-Auto** — автоконструктор бодибилдинг-плана: `src/ui/screens/TrainingScreen_parts/PlannerBbAuto.tsx` →
`BbAutoConstructor.tsx` (8 536 строк / 368 693 симв.) + 8 вынесенных шагов `bb-step-*.tsx` (6 510 строк / 386 409 симв.)
+ `bb-auto-constructor-shared.tsx` (811 стр.), `bb-auto-nav.ts` (128 стр.), `bb-auto-plan-utils.ts`, `bb-auto-injections.ts`;
движковая часть — `src/engines/bb/*.ts` (**154** модуля), 33 UI-файла `bb-*` (20 `.tsx` + 13 `.ts`, 14 427 строк),
состояние `he_bb_auto_state_v1`, сборка Worker (`bb-build.worker.ts`/`bb-build-worker-handler.ts`/`bb-build-async.ts`) с sync-fallback.
Два режима: `planMode: 'generic_split' | 'programs'` (`BbAutoConstructor.tsx:616-617`), 10 шагов (`params|ped|split|plan|weights|quality|adjust|contest|annual|tools`) или 9 без `split`.
Выходы: `BBPlan` (45 полей, `bb-builder.engine.ts:741-913`), quality/report-движки, визуал (`bb-visual.engine.ts`: heatmap, taper curve,
fitness-fatigue, mesocycle table, print HTML, ICS, `compareBBVariants`), контест-преп и prep-cycle (с нутрициологией/кардио-полями),
экспорт через `core/apk-share`.

**Не путать:** ручной конструктор (`ManualProgramWizard.tsx`, `ManualLibraryGallery.tsx`, `docs/MANUAL-CONSTRUCTOR.md`) —
отдельный продукт для всех направлений; силовой планировщик ТА/стронга — `src/ui/screens/strength-sport/StrengthSportConstructor.tsx`
(7 шагов) + `src/engines/strength-sport/*` (183 модуля) + `strength-sport-user-program.engine.ts` (мост в `UserProgram`).

## 2. Уточнения к историческому паритет-документу (что устарело к 21.12.2026)

| Утверждение в `TA-PLANNER-BB-AUTO-PARITY-2026-12.md` | Факт на 2026-12-21 | Источник |
|---|---|---|
| BB UI-тесты TrainingScreen_parts: «311 (bb-* 54)» (строки 4, 119) | **400** `.test.*` файлов, из них `bb-*` — **55** | `src/ui/screens/TrainingScreen_parts/__tests__/` |
| `EXERCISE_CATALOG_FULL` 661, основной `EXERCISE_CATALOG` 576 (строки 35–36) | основной **593** записи (591 уник. id; дубли id `cuban_press`×2, `zottman_curl`×2); supplement **85** id; FULL уник. **675** (1 пересечение) | `src/core/exercise-catalog.ts`, `src/core/exercise-catalog-ta-supplement.ts` |
| Доки: «10 TA-* + STRONG_TA_*» (строка 120) | **33 `TA-*.md` + 6 `STRONG*` = 39** (на 2026-12-21, с учётом этого цикла — больше) | `docs/` |
| «36 против 264 UI-файлов» (строка 190) | 104 UI-тест-файла SS против 400 BB (`bb-*` 55); сам пункт «догнать плотность UI-тестов» остаётся открытым | `strength-sport/__tests__`, `TrainingScreen_parts/__tests__` |
| SS-метрики 183/204/34/104, 308/3792, CI 119 | подтверждены на 21.12.2026 без изменений | `docs/TA-PLANNER-WAVE22-2026-12.md` |

## 3. Сводная таблица (BB-Auto ↔ ТА/стронгмен)

Обозначения: ✅ SS сильнее · 🟡 паритет/близко · ❌ SS отстаёт.

| Метрика | BB-Auto | ТА/стронг | Разрыв | Кто сильнее | Источник чисел |
|---|---:|---:|---:|---|---|
| Engine-модули `.ts` | 154 | 183 | +29 у SS | ✅ | `src/engines/bb/*.ts` vs `strength-sport/*.ts` |
| Engine-тесты (файлы) | 340 | 204 | −136 | ❌ | `__tests__` |
| UI-тесты (файлы) | 400 (`bb-*` 55) | 104 | −296 | ❌ | `TrainingScreen_parts/__tests__` vs `strength-sport/__tests__` |
| UI-код (строки) | 22 963 (`BbAutoConstructor` 8 536 + `bb-*` 14 427) | 28 622 (34 файла) | +5 659 у SS | ✅ | файлы |
| Входных параметров (top-level интерфейс) | 88 (`BBBuilderInput`) | 82 (`StrengthSportInput`) | −6 | 🟡 | `bb-builder.engine.ts:271-544`; `strength-sport.types.ts:152-283` |
| Шагов визарда | 10 / 9 | 7 | — | 🟡 | `BbAutoConstructor.tsx:6547-6549`; `useStrengthSportWizard.ts:37` |
| Сплит-паттерны | 31 | 17 | −14 | ❌ | `bb-split-patterns.ts:30-586`; `strength-sport-split-patterns.ts:26-339` |
| Готовые программы (циклы) | 56 BB-циклов направления bodybuilding в `LMS_CYCLES` (141 всего; по префиксу файлов `cycle-bb*` — 52) | 32 `SS_CYCLES` (14 ТА + 14 стронг + 4 гибрид) | −24 | ❌ | `lms-cycle-index.ts:161-308,318-320` (`getCyclesByDirection('bodybuilding')`, `BbAutoConstructor.tsx:3834-3835`); `ss-cycle-index.ts:42-78` |
| Каталог упражнений | 593 записи (591 уник. id) | 99 SS-id (30 OLY + 32 STRONG) | −494 | ❌ (домен уже) | `exercise-catalog.ts`; `strength-sport-pool.engine.ts:777-982` |
| Глубина Exercise Lab | `EXERCISE_BIOMECHANICS_DB` 64 записи, `TARGET_MUSCLE_DB` 26 ключей, `EXERCISE_TO_MUSCLE_KEY` 127 | `biomech` **31/99**, `targetMuscle` **22/99** | ~½ | ❌ | `exercise-biomechanics-db.ts`; `target-muscle-db.ts`; `strength-sport-exercise-instructions.engine.ts` |
| Инструкции упражнений | 310 стр./21 668 симв.; 12 полей; 0 своих per-id (из Lab/каталога) | 1 151 стр./49 597 симв.; 99 id; 23 `PROFILE_OVERRIDES`; 24 поля | SS богаче | ✅ | `bb-exercise-instructions.engine.ts`; `strength-sport-exercise-instructions.engine.ts:59-100,129-346` |
| «Что/зачем/почему» | `bb-summary` 375 стр. + 25 `EXECUTION_NOTES` + order-explain | 99 записей `WHY` (402 стр., 8 семейств) | SS ≥ | ✅ | `bb-summary.engine.ts`; `strength-sport-exercise-why.ts:22-260` |
| Движковые протоколы методики | 9 методик + 12 схем + 9+12 техник + 4 делода + 8 стратегий | 9 строк `ta-methodology` + 36 пунктов гида + 9 evidence-строк | по объёму BB шире, по evidence SS | 🟡 | `bb-methodology-spec.ts`; `bb-rep-schemes.engine.ts`; `strength-sport-ta-methodology.ts`; `strength-sport-methodology-guide.engine.ts` |
| Справочники (циклы/глоссарий/правила/playbook) | нет (0 glossary, 0 evidence-файла) | циклы 32, глоссарий 53+10 и 37+8, IWF 8/32, ивенты 38, cue 18+16 фаз | SS кратно больше | ✅ | `strength-sport-glossary-pro.ts`; `strength-sport-ta-rules.engine.ts`; `strength-sport-sm-event-playbook.engine.ts` |
| Cue library | cues внутри Lab/инструкций | 28 записей + 18 тегов SM + 16 фазовых гайдов + conditioning | SS сильнее | ✅ | `strength-sport-cue-library.engine.ts`; `strength-sport-sm-cue-pack.engine.ts` |
| Evidence/PMID | 12 файлов, 30 упоминаний; реестра нет | 9 тегов, 9 evidence-строк, 24 файла, 101 упоминание | SS сильнее | ✅ | grep PMID; `strength-sport-evidence.ts` |
| PED-адаптация | 4 движка, 1 131 стр. (`bb-ped-adaptation` 500, `-methodology` 361, `-phasing` 127, `-profile` 143) | 1 движок, 98 стр. (14 tEq, MRV ×1.0–1.7, cap 1.70/cut 1.35) | −1 033 стр. | ❌ | `bb-ped-*.ts`; `strength-sport-ped-adaptation.ts` |
| Подсказки «почему так» | 13 `hint=` | 22 `hint=`/`data-ss-hint` в конструкторе (+ в карточках) | +9 | ✅ | `bb-step-params.tsx`; `StrengthSportConstructor.tsx` |
| Визуал (heatmap/графики/сравнение) | heatmap, taper curve, fitness-fatigue, mesocycle table, график прогрессии, `compareBBVariants` | heatmap 4 ряда, Gantt, sparkline svg, intensity profile, trends, log-progress, comparePlans | ≈ равны | 🟡 | `bb-visual.engine.ts`; `StrengthSportPlanView.tsx` |
| Печатные отчёты/экспорт | HTML-печать, ICS, JSON, отчёт (apk-share) | HTML-печать (с пояснениями/источниками), XLSX (3 листа), CSV «план vs факт», JSON/CSV импорт журнала, ICS, дайджест/Telegram | SS ≥ | ✅ | `strength-sport-export.ts`; `strength-sport-log-io.engine.ts` |
| Доки | 13 `BB-AUTO-*` / 27 `BB-*` | 33 `TA-*` + 6 `STRONG*` (до этого цикла) | +12 | ✅ | `docs/` |
| E2E-смоук | `e2e/bb-auto-smoke.mjs` | `e2e/ta-planner-smoke.mjs` (978 стр., 430×932 и 390×844) | равно | 🟡 | `e2e/`, `package.json` |

**Итог замера.** По «образовательному» и справочному наполнению (why, инструкции, глоссарии, правила, playbook, cue, evidence,
подсказки) силовой планировщик уже **не хуже** BB-Auto и по ряду метрик сильнее. Реальные разрывы «наполнения» на 21.12.2026:
1) **ширина библиотеки готовых программ** (32 против 52) и сплит-паттернов (17 против 31) — прямо релевантно новому пути A «готовые программы»;
2) **глубина Exercise Lab для SS-id** (биомеханика 31/99, целевые мышцы 22/99 — против 64/26/127 записей BB);
3) **PED-подсистема** (98 строк против 4 движков / 1 131 стр. — при этом у SS честнее маркировка источников и есть `ped-honesty-note`);
4) **объём тестов** (204/104 против 340/400 — при высоком абсолютном покрытии и 308 файлах/3792 тестах в зоне);
5) **точечные визуальные аналоги** (taper curve, fitness-fatigue, сравнение вариантов) — у SS есть движки `taper`/`forecast`/`compareSSPlans`, но карточек/графиков под них меньше;
6) **каталог упражнений** 99 против 593 — различие домена (ТА/стронг ядро уже), но для аксессуаров/вариативности есть потенциал +20–40 SS-специфичных id.

## 4. Что уже сильнее/равно — трогать не нужно (сохранить как контракт)

- 183 движковых модуля, 204 engine-теста, 34 UI-файла (29 `.tsx` + 5 `.ts`), 104 UI-теста, 308 файлов / 3792 теста зоны, CI-шаг 119 файлов.
- 99/99 id: `WHY`, `SS_TECHNIQUE`, `EXERCISE_CATALOG_FULL` (все 99 SS-id резолвятся), инструкции по 99 id, профиль техники (stretch/peak/mmc/tempo/order/progression).
- Методика и доказательность: 9 принципов `ta-methodology`, 10 разделов/36 пунктов `methodology-guide`, 9 тегов `strength-sport-evidence.ts`, реестр доказательности с PMID в UI/печати.
- Справка: IWF Rules Pro (8 секций/32 пункта), SM Event Playbook (38 ивентов × 14 полей), SM Cue/Drill Pack (18 тегов + 16 фаз + conditioning), Glossary PRO (53 термина + 10 FAQ) и базовый глоссарий (37 + 8), Cycles Guide (32 цикла, 26 explicit / 6 not_stated источников).
- План/аналитика: Plan Coach (17+ правил), профиль интенсивности план vs факт, Log Progress (план vs факт, e1RM Эпли, PR, 7д объём, skipped, event-units, sparkline), сравнение планов/недель, экспорт (печать с пояснениями, XLSX 3 листа, CSV plan-vs-fact, JSON/CSV журнал, ICS, Telegram/дайджест).
- 22 подсказки «почему так» в конструкторе (против 13 у BB) и справочные карточки.

## 5. Разрывы «наполнения» с планом закрытия (PAR-1…PAR-8)

Формат: ID · факт (`file:line`/источник) → что сделать → критерий приёмки → волна (см. `TA-PLANNER-TOP-PLAN-2026-12-21.md`).

- **PAR-1 · P1 · Библиотека готовых программ: 32 цикла против 56 BB-циклов (направление bodybuilding в `LMS_CYCLES`; 52 файла с префиксом `cycle-bb*`); нет пауэрлифтинга/бодибилдинг-готовых в SS-каталоге.**
  Факт: `SS_CYCLES` 32 (14 ТА + 14 стронг + 4 гибрид) в `src/data/ss-cycles/ss-cycle-index.ts:42-78`; 6 из 32 без источника (`CYCLES_GUIDE_SOURCE_MAP`, `strength-sport-cycles-guide.engine.ts:102-234`). Новый путь A требует каталога «ТА, пауэрлифтинг, стронгмен, бодибилдинг» с уровнями/периодом/частотой/оборудованием/травмами/происхождением.
  → Единый каталог готовых программ (новый движок `strength-sport-program-catalog.engine.ts`, либо расширение `ss-cycles` + каталог-фасад) с нормализованными метаданными: `sport` (ta/pl/strongman/bb/hybrid), `levels[]`, `weeks`, `daysPerWeek`, `period`, `equipment[]`, `needsSpecialty`, `injuryFlags`/`contraFlags`, `provenance` (`sourceLine`/`sourceStatus`), `previewRef` (первые недели/фазы/дни), `origin` (`template` — готовый цикл, `adapted` — производная под пользователя). Для PL/BB готовые программы не выдумывать: либо явный перенос существующих проверенных шаблонов репозитория (`src/data/lms-cycles`: направление bodybuilding — 56, powerlifting — 59, bench — 20, deadlift_bench — 5, armwrestling — 1; итого 141 запись; по префиксу файлов `cycle-bb*` — 52), с честным `provenance` и пометкой «внешний шаблон», либо честная пометка «нет данных». Минимум: +15–20 проверенных/описанных программ (ТА-вариации/женские/мастерс, стронг-блоки, PL-шаблоны из существующих источников), +10–14 сплит-паттернов (сейчас 17) с алгоритмическим описанием.
  → Дополнение (решение лида 21.12): существующие LMS-шаблоны PL/BB (`LMS_CYCLES`: bodybuilding 56, powerlifting 59, bench 20, deadlift_bench 5, armwrestling 1) показываются в каталоге как **read-only витрина `external-lms`** (пометка «внешний шаблон LMS, не адаптирован под SS-движок», provenance как в источнике, без CTA «Собрать» и без адаптации; fallback — empty-state); новые PL/BB не выдумываются. См. `TA-PLANNER-TWO-PATHS-2026-12-21.md` TP-A-07, `TOP-PLAN` W2B/W3A.
  → Критерий: каталог фильтруется по всем полям; у каждой записи ≥1 источник/`sourceStatus`; тесты движка (фильтры/ранжирование/неизменность входов) и UI; число программ и сплитов зафиксировано в доке и CI-тесте; `npm run type-check`, `npm run test:ta`.
  → Каноническая очередь — `TA-PLANNER-TOP-PLAN-2026-12-21.md` (W2B/W3A и др.; буквы A–E здесь — смысловые потоки).

- **PAR-2 · P1 · Exercise Lab для SS-id: `biomech` 31/99 и `targetMuscle` 22/99 против 64/26/127 записей BB.**
  Факт: `strength-sport-exercise-instructions.engine.ts` (поля `biomech`/`targetMuscle`, остальные `null`); БД `src/data/exercise-biomechanics-db.ts` (64 записи), `src/data/target-muscle-db.ts` (26 ключей), `EXERCISE_TO_MUSCLE_KEY` 127.
  → Добить маппинг для оставшихся 68 и 77 SS-id (сначала через существующие `EXERCISE_ID_MAPPING`/ключи, потом перенос записей Lab в SS-слой с указанием источника; ничего не выдумывать — нет записи в БД → оставить `null` и честно показать). Не менять `EXERCISE_CATALOG`/FULL без надобности (чтобы не ломать BB-Auto).
  → Критерий: покрытие ≥ 99/99 или документированный остаток; тесты маппинга; UI-карточка техники показывает новые поля; `npm run test:ta`.

- **PAR-3 · P1 · PED-адаптация: 98 строк против 4 движков BB (1 131 стр.).**
  Факт: `strength-sport-ped-adaptation.ts` (14 tEq, кривые AAS/GH/Ins, MRV ×1.0–1.7); в UI только `ped-honesty-note`, дозы/интенсивность не вводятся; у BB есть `bb-ped-adaptation`/`bb-ped-methodology`/`bb-ped-phasing`/`bb-ped-profile` + женская safety.
  → Не копировать числа BB и не дозировать. Расширить слой **методически и безопасностно**: (1) в плане и пояснениях честно зафиксировать, что ПЭД-контекст не меняет объём (`mrvMult = 1.00` — нет ААС-специфичных РКИ; дозы не назначаются), и используется только для предупреждений/дисклеймера; если когда-либо появится эвристика объёма — только явный opt-in с тегом «эвристика приложения, не доказано»; (2) единый вход ПЭД из `he_profile_v2.pharma`/`aas-medicine` (без дублирования доз); (3) предупреждения совместимости по проверенным источникам (см. `TA-PLANNER-PED-LAYER-2026-12-21.md`); (4) женский/возрастной/ПКТ-контекст — только из существующих источников; (5) тесты на отсутствие автогенерации доз и на дисклеймер.
  → Критерий: каждый коэффициент/порог имеет `EvidenceTag`/источник либо помечен «эвристика приложения»; UI не показывает дозы; тесты honesty + safety; `npm run test:ta` + UI.
  → Волна D (см. TOP-PLAN).

- **PAR-4 · P2 · Объём тестов: 204/104 против 340/400 (UI-разрыв −296).**
  Факт: 104 UI-файла / 35 627 строк в `src/ui/screens/strength-sport/__tests__`; 26 файлов рендерят PlanView, 42 — Constructor, повторяющиеся волновые сценарии.
  → Не гнаться за абсолютом ради абсолюта: ввести критерий достаточности по новым фичам (каждый новый экран/режим/фильтр/правило — тест; guard-матрица контролов), плюс один слой fixture-heavy e2e на два пути/режимы/пояснения (пользовательские сценарии, которых сейчас нет). Целевой ориентир на цикл: ≥ +8–12 тест-файлов/волну; для паритета по абсолюту — отдельная волна наращивания UI-тестов (или зафиксированное решение о критерии по плотности на модуль).
  → Критерий: новые фичи покрыты (движок + UI + a11y + APK-контролы); CI-шаг обновлён; отчёт фиксирует счётчики.

- **PAR-5 · P2 · Визуальные аналоги BB: taper curve, fitness-fatigue, сравнение вариантов.**
  Факт: у BB `bb-visual.engine.ts` (450 стр.) — `buildBBTaperCurve`, `buildBBFitnessFatigue`, `buildBBMesocycleTable`, `compareBBVariants`; у SS — heatmap 4 ряда, Gantt, sparkline, intensity profile, trends/log-progress/comparePlans; движки `strength-sport-taper.engine.ts`, `forecast`, `compareSSPlans`.
  → Добавить/усилить графические карточки на базе существующих SS-движков: кривая тейпера/объёма по неделям (фазы, deload, taper), «усталость/готовность» из существующих advisory-метрик (без новых чисел), сравнение 2–3 планов/циклов (уже есть в библиотеке и Cycles Guide — вынести в визуальное сравнение). Дизайн — `TA-PLANNER-VISUAL-DESIGN-2026-12-21.md`.
  → Критерий: данные только из движков; доступность (svg role=img + текстовая альтернатива), 390/1440, тесты.

- **PAR-6 · P2 · Справочники/пояснения: глубина BB-методик (9 методик + 12 схем + техники) vs SS (9 строк + 36 пунктов + evidence).**
  Факт: BB-движковые протоколы шире по количеству (методики/схемы/интенсив-техники), SS сильнее по доказательности/справочникам.
  → Не раздувать числа: добавить в пояснения SS ссылки «какая методика/схема/техника применена и почему» для каждого варианта (DUP/волна/кластер/blockModel) с источником; расширить методический гайд по фактическим режимам (при необходимости +N пунктов с источниками). Держать принцип «нет источника — нет числа».
  → Критерий: каждый параметр генерации имеет человекочитаемое объяснение и источник/уровень.

- **PAR-7 · P3 · Каталог упражнений 99 против 593 (доменное отличие).**
  Факт: `SS_EX_META` 99, `SS_TECHNIQUE` 99, `OLY_IDS` 30, `STRONG_IDS` 32, `EVENT_META` 38.
  → Решить: расширять ли SS-каталог на +20–40 аксессуаров (с полным набором why/техника/cue/профиль, иначе не добавлять) или зафиксировать 99 как ядро. Решение — в `TA-PLANNER-TWO-PATHS-2026-12-21.md`/TOP-PLAN; по умолчанию — не раздувать без полного контента.
  → Критерий: каждый новый id = запись в `SS_EX_META` + `SS_TECHNIQUE` + `WHY` + инструкции; тесты полноты.

- **PAR-8 · P3 · Синхронизировать устаревшие числа в доках.**
  Факт: `TA-PLANNER-BB-AUTO-PARITY-2026-12.md` (400/55, 593/675, 33+6), `TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md` (исторические «BB 154 / 340 / 273», «SS 164/159/69 на 17.12»), `TA-PLANNER-BACKLOG-2026-12.md` (строка B-27/«58 маркеров» — устарело; 59).
  → Обновить баннеры/строки при следующей docs-волне (или в этой же — аккуратно, только свои TA-файлы); не менять исторические таблицы, а помечать «историческое на дату».
  → Критерий: расхождений чисел нет; verifier сверяет.

## 6. Определение «наполнение не хуже BB-Auto» (критерий приёмки цикла)

1. Все контентные категории BB-Auto (инструкции, why, методики, Lab-поля, справочники, графики, экспорт, PED-подсистема)
   представлены у ТА/стронга **на уровне не ниже** по глубине на единицу контента; метрики — таблица §3 (после волн A–D пересчитать).
2. По библиотекам готовых программ/сплитов — либо паритет по числу сопоставимых единиц (с учётом домена), либо письменное
   обоснование в доке, почему меньше (например, 32 цикла покрывают 14 ТА + 14 стронг + 4 гибрид и 26/32 имеют explicit источник).
3. Разрывы PAR-2 (Exercise Lab), PAR-3 (PED-слой), PAR-4 (тесты новых фич), PAR-1 (каталог готовых программ) закрыты или
   явно приняты с датой/волной; PAR-5..PAR-8 — по приоритету.
4. Ни одно новое число/коэффициент/PMID не добавлено без источника или честной пометки «эвристика приложения»;
   `ped-honesty-note` и правило «нет источника — “нет данных”» соблюдены.
5. Проверки цикла: `npm run type-check` (exit 0), `npm run test:ta` (зелёный), `npm run verify:apk-design` (при UI/APK-правках),
   `node e2e/ta-planner-smoke.mjs`, Prettier по изменённым файлам, `git diff --check` 0; ревью `reviewer` и независимый `verifier`.

## 7. Метод и ограничения замера

- Числа сняты read-only 21.12.2026: `Get-ChildItem`/`Get-Content -Encoding UTF8` + regex-подсчёт объектов в диапазонах массивов
  (например, `^\s{2}id:` для сплитов, `^  '[a-z0-9_-]+':` для `WHY`/словарей), размеры файлов — `Measure-Object -Line`/`Length`.
- Возможна погрешность ±1–2 строки на файл из-за различия подсчёта завершающего перевода строки (в таблицах указан источник
  и способ; при расхождении верить повторному замеру).
- Счётчики BB UI-тестов (400, `bb-*` 55) и каталога (593/675) пересчитаны заново; исторические значения из
  `TA-PLANNER-BB-AUTO-PARITY-2026-12.md` (311/54, 661/576) считать устаревшими.
- Внешние факты/PMID в этом документе не добавлялись; исследовательский синтез — в `docs/TA-PLANNER-RESEARCH-2026-12-21.md`
  и `docs/TA-PLANNER-PED-LAYER-2026-12-21.md`.
