# Силовой планировщик ТА/стронгмена — итоговый план доработок (2026-12-21)

> Верхнеуровневый план цикла глубокого анализа. Основан на: `TA-PLANNER-DEEP-ANALYSIS-2026-12-21.md` (аудит, ID `P0-…`/`P1-…`/`P2-…`/`P3-…`),
> `TA-PLANNER-BB-AUTO-PARITY-AUDIT-2026-12-21.md` (`PAR-1…PAR-8`), `TA-PLANNER-TWO-PATHS-2026-12-21.md` (`TP-A-*`, `TP-B-*`, `TP-C-*`),
> `TA-PLANNER-MODES-EXPLANATIONS-2026-12-21.md` (`TP-M-*`, `C-*`), `TA-PLANNER-PED-LAYER-2026-12-21.md` (`PED-*`, `PED-R*`, `PED-RF*`),
> `TA-PLANNER-RESEARCH-2026-12-21.md` (доказательная база), `TA-PLANNER-VISUAL-DESIGN-2026-12-21.md` (визуал/APK/прототип).
> Принципы: **сначала безопасность и честность чисел, потом новые функции**; один вход — два равноправных пути (готовые программы / генерация
> по данным); режимы «Быстрый/Обычный/Про» — ось глубины, а не подмена `mode`/`level`; пояснения — трассируемые (уровень + источник/«эвристика»/
> «нет данных»); ПЭД не дозируется; паритет с BB-Auto — измеримый (не выдумывать авторов/PMID/URL/числа); каждый новый экран — на kit-контролах,
> 44px, `type="button"`, `role=status`/`aria-live`, `lazyBody`, focus-trap; никаких правок чужих WIP-файлов; коммит/пуш — только по отдельной просьбе.
>
> **Статус на 2026-12-22:** W1–W9 выполнены (включая W9A `TP-C-04`/P1-6 — общий `strength-sport-shared-guards.engine.ts`); итоговый отчёт,
> актуальные числа и выводы проверок — `docs/TA-PLANNER-EXECUTION-REPORT-2026-12-22.md` и §10 ниже. Разделы §4/§9 сохранены как
> историческая постановка цикла.
>
> **Статус (2026-12-22):** W1–W9 выполнены (код, тесты, CI, доки); итоговый отчёт —
> `docs/TA-PLANNER-EXECUTION-REPORT-2026-12-22.md`, см. §10. Коммит и пуш выполнены по явной просьбе пользователя.

## 1. Как устроен план

- **Волны W1…W9** — каноническая очередь исполнения. Внутри волны потоки (`1A`, `1B`, …) работают параллельно **только на непересекающихся файлах**;
  таблицы волн в профильных доках (`TWO-PATHS` §7 A–E, `MODES` §3.9 M/E, `VISUAL` §9.1 0–5) — исходные предложения по потокам; при расхождении
  приоритет у W1–W9 этого плана (в `MODES`/`TWO-PATHS`/`VISUAL` добавлены синхронизирующие пометки); общие файлы
  (`StrengthSportConstructor.tsx`, `StrengthSportPlanView.tsx`, `StrengthSessionRunner.tsx`, `StrengthLogProgressCard.tsx`,
  `StrengthUI.tsx`, `strength-sport.types.ts`, `strength-sport-builder.engine.ts`, `strength-sport-ss-cycle-to-plan.engine.ts`,
  `strength-sport-finalize.engine.ts`, `strength-sport-wizard-nav.ts`, `strength-sport-export.ts`, `e2e/ta-planner-smoke.mjs`,
  `.github/workflows/ci.yml`, `scripts/check-apk-markers.mjs`) имеют **одного владельца на волну**; если два потока претендуют на общий файл —
  они выполняются последовательно (помечено «после …»). Буквы A–E в `TWO-PATHS` и M/E в `MODES-EXPLANATIONS` — смысловые потоки, не очередь;
  ниже они сведены в W1…W9.
- **ID задач** сохраняют исходные префиксы профильных доков (`PED-*`, `TP-A-*`, `TP-B-*`, `TP-C-*`, `TP-M-*`, `C-*`, `PAR-*`); в разделах волн
  задачи сгруппированы, детальные критерии приёмки — в профильных доках (ссылки). `DEEP P0-1/P0-2/...` — риски, закрываемые этими задачами.
- **Приоритеты:** `P0` — блокеры безопасности/честности или фундамент, без которого новые фичи вредны; `P1` — основные продуктовые фичи цикла
  (два пути, режимы, пояснения, ПЭД-карточка); `P2` — паритет/качество/визуал/тесты; `P3` — полировка/доки/отложенные решения.
- **Гейт волны (обязателен):** `npm run type-check` (exit 0); `npm run test:ta` (зелёный; новые тест-файлы добавлены в CI-список); при UI/APK-правках —
  `npm run verify:apk-design`, `npm run test:ui` (если правки вне `test:ta`), `node e2e/ta-planner-smoke.mjs`; Prettier по изменённым файлам;
  `git diff --check` = 0; визуальный прогон 390×844/1440×900 при UI (скриншоты в `%TEMP%`, не в репозитории); `reviewer` + независимый `verifier`;
  тяжёлые команды не запускать параллельно (машина периодически перегружена), логи — в `C:\Users\thods\AppData\Local\Temp\opencode\`.
  Для docs-only волн — Prettier/`git diff --check` + сверка ссылок и чисел.

## 2. Что чиним и зачем (связь с аудитом)

| ID (DEEP) | Суть | Закрывается |
|---|---|---|
| P0-1a…e | ПЭД-числа без источника, скрытые дефолты доз 500 мг/4 IU/10 IU, `details` не выводятся, `pedDoses`/`courseIntensity`/`labMrvMultiplier` не передаются, `enhanced` 135 vs advanced | W1A (`PED-1`, `PED-2`-каркас, `TP-B-07`-движок, `TP-C-11`), W6 (`PED-3…10`) |
| P0-2 | Путь A не применяет injury/exclusion/mobility-гейты; травмы только ослабляют вес; `faithful` не отменяет UI-инъекции | W1B (`TP-A-02`, `TP-A-03`), W2/W3 (`TP-A-05`, `TP-C-01`) |
| P1-1 | `plate_pinch`/`dead_hang` без `SS_EX_META`/`WHY`; предупреждение про `wrist_curl`; подпись `sandbag_carry` «Чемоданная переноска» 32 кг | W1C (`C-1`, `C-2`), W2C/3B пояснения |
| P1-2 | `Date.now()+Math.random()` в id, чтение `he_hrv_log` в build path, 37 движков трогают storage, комментарий ×0.9 vs код 0.92 | W2A (`TP-C-01` + HRV-снимок входа), W9 (мелочи/комментарии) |
| P1-3 | Два пути не разведены в UX; «библиотека» = сохранённые планы; 32 цикла спрятаны; нет PL/BB-готовых | W2B, W3A (`TP-A-*`, `TP-C-03/06`) |
| P1-4 | Нет пояснений сета/веса/дня/«почему не альтернатива»; источник на семейство; hint 10.5px; ключевые карточки свёрнуты | W2D (`C-4/C-5`), W3B (движок E1), W5A (`E2-ui`), W8 (читаемость) |
| P1-5 | Мёртвые/неподключённые параметры (`useContestTaper`, `bodyweightCapability`, `cardioSuggested`, `wlCategoryKg`, `pedDoses`, `courseIntensity`, `labMrvMultiplier`, `checkinScore` обход, excluded/favorites/mobility не в cycle) | W4B (`TP-B-04`), W6A, W7A/7B (`TP-B-01/02/05/06/08/09`) |
| P1-6 | Дублирование логики builder↔cycle-to-plan (порядок/VBT/бюджет/weakMult/дат-тейпер) | W9 (`TP-C-04` — вынос общих чистых гардов с parity-тестами) |
| P1-7 | ПЭД/безопасность в UI почти отсутствуют; `PainCard` свёрнута при блокировке повышений; женский скрининг/тазовое дно свёрнуты | W4A (`TP-M-3`), W6B (`PED-3/4/5/6/7`), W8 (визуал) |
| P2-1…P2-10 | Монолиты; визуальная несистемность и APK-покрытие 58/528; provenance 6/13; ширина библиотек; Exercise Lab 31/22; `any` ~859; тесты 204/104 vs 340/400 и CI-список; снимок vs live; faithful «частичная дословность»; крайние случаи пула | W2C/W2D/W3A/W5C/W7/W8/W9; T-3 и часть `any` — следующий горизонт |
| P3-1…3 | Устаревшие числа в доках; мелочи (`specialization` комментарий, `useContestTaper`, ICS-штамп); скриншоты только в `%TEMP%` | W9 (`TP-C-14`) |

## 3. Каноническая очередь волн (сводка)

| Волна | Приоритет | Цель | Потоки (disjoint-файлы) | Ключевые задачи | Проверки |
|---|---|---|---|---|---|
| **W1** | P0 | Честность ПЭД, безопасность пути A/B, целостность данных | `1A` (ПЭД-честность) → `1B` (safety/preflight, после 1A); `1C` (данные инъекций) параллельно 1A | `PED-1`, `PED-2`-каркас, `TP-B-07`-движок, `TP-C-11`; `TP-A-02`, `TP-A-03`, `TP-B-03`; `C-1`, `C-2` | `type-check`, `test:ta` (юнит/engine), guard «нет доз/мг/IU в ПЭД-выводе» |
| **W2** | P0/P1 | Контракт плана (`plan.source`, hash, детерминизм) + движок каталога + наполнение/Exercise Lab + визуал-фундамент (токены) | `2A` (контракт/экспорт/производные) ∥ `2B` (каталог-движок) ∥ `2C` (программы/сплиты) ∥ `2D` (Lab/альтернативы) ∥ `2E` (визуал-волны 0–1: каркас токенов `--ss-*`, `SsIcon`/`SsWhySheet`, типографика kit, снятие `#0ea5e9`; конструктор — шапка/бейджи/кнопки) | `TP-C-01`, `TP-C-02`, `TP-C-03`-движок; `TP-A-01`; `PAR-1` (+15–20 программ/ +10–14 сплитов — только проверяемые/честные); `C-4`, `C-5` (`PAR-2`); визуал-волны 0–1 `TA-PLANNER-VISUAL-DESIGN-2026-12-21.md` §9.1 | `type-check`, `test:ta`, worker/sync parity, ratchet-тесты (32 цикла, 82 поля), immutability; для 2E — `verify:apk-design`, e2e, 390/1440 (`npm run test:ta`) |
| **W3** | P1 | UI пути A (каталог, два входа, «Мои планы») + движок пояснений L0–L5 | `3A` (UI каталога/Constructor/e2e) ∥ `3B` (движок пояснений/decisionTrace) | `TP-A-04…A-07`, `TP-A-10`, `TP-C-03`-UI, `TP-C-06`, `TP-C-07` (путь A); `E1`/§3.3 modes (`strength-sport-plan-explanations.engine.ts`, `decisionTrace`, formatter) | `type-check`, `test:ta`, `verify:apk-design`, e2e (путь A + adapt), 390/1440, `ss-apk-controls`/`ss-a11y-dialogs` |
| **W4** | P0/P1 | Режимы «Быстрый/Обычный/Про» (UI) + персонализация выбора упражнений + схема параметров | `4A` (Modes UI: Constructor/hook/wizard-nav/PainCard/e2e) ∥ `4B` (selection engine + builder) ∥ `4C` (params-schema — новый файл) | `TP-M-1`, `TP-M-2`, `TP-M-3`, `TP-M-5`, `TP-M-7`; `TP-B-04`; `TP-B-01`-движок (ratchet 82) | `type-check`, `test:ta`, `verify:apk-design`, e2e quick/normal/overflow, `ss-apk-controls`, 390/1440 |
| **W5** | P1 | UI пояснений (L0–L5) + «Обычный/Про»/инструменты | `5A` (PlanView/Runner/LogProgress/TechniqueCard/StrengthUI/диалоги) ∥ `5B` (Constructor tools/заготовки + e2e) ∥ `5C` (export: «Пояснения», метаданные `workMode`) | `E2-ui`, `TP-M-4`, `TP-M-6`, `TP-C-05`-UI, §3.5/3.6 modes; print/XLSX «Пояснения» | `type-check`, `test:ta`, `verify:apk-design`, e2e (диалог «Почему?», Pro tools), 390/1440, a11y focus-trap/Escape |
| **W6** | P1 | ПЭД-слой (контекст, предупреждения, красные флаги, антидопинг, БАД-образование, дисклеймеры) | `6A` (движок `ped-context` + тесты) → `6B` (UI-карточка + монтаж; e2e) ∥ `6C` (export/print ПЭД-блок) | `PED-2`-движок, `PED-3…PED-10`, `TP-B-06` (lab — «нет источника → 1») | `type-check`, `test:ta`, `verify:apk-design`, e2e ПЭД, guard «нет доз», 390/1440 |
| **W7** | P1/P2 | Путь B UX: сводка/готовность, сводка «что учтено», мост в каталог, e1RM/история, зал/время, соревнование/сезон | `7A` (движок: builder/cycle/planner/pm-calibration/gym-profiles/selection) ∥ `7B` (Constructor/wizard-nav/hook + e2e) | `TP-B-01`-UI, `TP-B-02`, `TP-B-05`, `TP-B-08`, `TP-B-09`, `TP-B-10`, `TP-B-11`, `TP-B-12` | `type-check`, `test:ta`, `verify:apk-design`, e2e (путь B + мост), 390/1440 |
| **W8** | P2 | Визуальная системность новых экранов, APK-паритет, визуальные карточки (PAR-5), финальный визуальный прогон | `8A` (доводка экранов к `TA-PLANNER-VISUAL-DESIGN-2026-12-21.md` §5: иерархия плана «сводка → следующая сессия → недели → экспорт», `StrengthUI`/карточки/Constructor/PlanView/Runner/LogProgress, CSS/APK-секция, покрытие `data-ss`-хуков) → `8B` (check-apk-markers SS-гварды 44px/kit/`data-ss`, `ss-apk-controls`, карточки taper/готовность/compare на данных движков) → `8C` (финальный прогон) | Визуал-волны 2–5 `VISUAL-DESIGN` §9.1 в части, не покрытой W3–W7; `PAR-5`/`TP-C-08`; принципы/токены/экраны §2–§7 визуал-дока | `type-check`, `test:ta`, `verify:apk-design` (+ новые SS-проверки), e2e, скриншоты 390×844/1440×900 в `%TEMP%`, консоль/overflow 0 |
| **W9** | P1/P2/P3 | Долг, тесты/CI, синхронизация доков; опционально T-3 | `9A` (shared-гарды `TP-C-04`/P1-6 [P1], storage/live-мелочи, тесты `PAR-4`), `9B` (CI-список, ratchet, доки `TP-C-14`/`PAR-8`, `TP-A-09`, `PED-11`, `C-3`, решение `PAR-7`/`TP-C-13`) | `TP-C-04`, `TP-C-09`, `TP-C-13`, `TP-C-14`, `PAR-4`, `PAR-7`, `TP-A-09`, `PED-11`, `C-3` | `type-check`, `test:ta`, CI-шаг обновлён, доки сверены verifier |

**Зависимости:** W1 → всё (P0-фундамент). W2A → W3A/W5C/W7 (source/hash). W2B → W3A (каталог-движок). W2C независим (данные), виден в W3A.
W3B → W5A/W5C (движок пояснений). W4A → W5B (Constructor: режимы → tools/заготовки). W4B/4C → W7. W1A → W6 (ПЭД-честность до ПЭД-UI).
W5A → W6B/W7B/W8A (PlanView/Runner). W6 → W8 (ПЭД-карточка в финальном визуале). W8 — после всех UI-волн (единый визуальный проход).

## 4. Детализация волн

### W1 — P0: честность ПЭД, безопасность, целостность данных

**1A · P0 · ПЭД-честность (движок + текст `ped-honesty-note`; владелец Constructor).** Задачи: `PED-1`, `PED-2` (каркас типов/движка
контекста без UI), `TP-B-07` (движковая часть), `TP-B-06` (`labMrvMultiplier`: нет явного проверенного врачебного входа → 1,
«нет данных»), `TP-C-11` (теги коэффициентов).
- Файлы: `strength-sport-ped-adaptation.ts`, `strength-sport-builder.engine.ts`, `strength-sport-ss-cycle-to-plan.engine.ts`,
  `strength-sport-progression.ts`, `strength-sport-export.ts` (строка PED), `StrengthSportConstructor.tsx` (только текст
  `ped-honesty-note`; маркер `data-ss="ped-honesty-note"` сохраняется — существующие тесты/e2e не ломаем), новый
  `strength-sport-ped-context.engine.ts` (+ types), новые тесты. Владелец общих файлов — 1A.
- Что: убрать подстановку дефолтных доз `500/4/10` (`ped-adaptation:69,74,79`); `mrvMult = 1` по умолчанию, кривые по мг/`PED_T_EQ`
  удалить или сделать недостижимыми (без вызова из builder/cycle/finalize/progression); убрать дрейф ПМ по `courseIntensity`
  (`progression:65-76`); выровнять `enhanced` (бюджет 135 vs прогрессия advanced — единое решение: `enhanced` не даёт автоматического
  «бонуса за фармакологию»; рекомендуется advanced-эквивалент + отдельное пояснение); `ped-honesty-note` — честный текст без обещаний
  («ПЭД не меняет объём: нет ААС-специфичных исследований; `mrvMult = 1.00`; профиль — только предупреждения/дисклеймер; дозы не
  назначаются», см. `PED-LAYER` §4.3); `labMrvMultiplier` из UI не передаётся → 1 (явный врачебный вход — только с проверяемым
  источником и пометкой, иначе 1); печать/экспорт: строку `PED:` (`export.ts:507-508`; сейчас — названия веществ + эвристические
  «капы 1.35/1.70» без пометки) заменить нейтральным контекстом/дисклеймером или убрать; капы/`mrvMult`/дефолтные дозы не печатать;
  `details` в экспорт не попадают; `details` не выдаёт выдуманные числа.
- Критерии: тесты «нет подстановки 500/4/10», «`mrvMult === 1` без явного opt-in», «бюджет/прогрессия без ПЭД-бонусов», «в ПЭД-выводе
  планировщика нет литералов мг/mg/IU/МЕ», «в печати нет `капы 1.35`/`1.70`/`mrvMult`», «legacy-совместимость входа»; guard-текст
  «в UI/печати нет „множитель применён“ / cap 1.70»; `npm run type-check`, `npm run test:ta`, при правке Constructor —
  `npm run verify:apk-design` + `node e2e/ta-planner-smoke.mjs`.

**1C · P0 · Целостность данных инъекций (параллельно 1A).** Задачи: `C-1`, `C-2` (плюс решение по `suitcase_carry` — отложено, PAR-7).
- Файлы: `strength-sport-pool.engine.ts`, `strength-sport-exercise-why.ts`, `strength-sport-exercise-instructions.engine.ts`,
  `strength-sport-finalize.engine.ts` (текст предупреждения/подпись), новые тесты полноты. Владелец `finalize` в этой волне — 1C.
- Что: `plate_pinch`, `dead_hang` → записи в `SS_EX_META`/`SS_TECHNIQUE`/`WHY`/инструкциях (из существующих проверенных источников
  репозитория; без новых медчисел; `KNOWN_IDS` 99→101 — счётчики в новых доках пометить «после C-1»); исправить предупреждение
  `wrist_curl` → фактические id; подпись инъекции `sandbag_carry` («Чемоданная переноска» 32 кг) — либо корректное имя/пояснение,
  либо не выдавать за упражнение пользователя (согласовать с `plan.source.engineGenerated`, W2A); тесты полноты каталога/why/инструкций.
- Критерии: тест «каждый инъектируемый id есть в `SS_EX_META`/`WHY`/инструкции либо явно помечен generic»; `test:ta`.

**1B · P0 · Safety/preflight для обоих путей (после 1A; владелец Constructor после 1A).** Задачи: `TP-A-02`, `TP-A-03`, `TP-B-03`.
- Файлы: новый `strength-sport-program-gates.engine.ts` (+тесты), `strength-sport-ss-cycle-to-plan.engine.ts`,
  `strength-sport-builder.engine.ts`, `strength-sport-planner-pro.engine.ts`, `strength-sport-exercise-replace.engine.ts` (при необходимости),
  потребители `buildSSCyclePlan` — `strength-sport-ss-annual.engine.ts`, `strength-sport-season-planner.engine.ts`,
  `StrengthSportConstructor.tsx` (faithful-инъекции `weakPoints`/`diagnosticLevel` и вызов preflight), тесты. Владелец
  `builder`/`cycle-to-plan`/Constructor — 1B (после 1A).
- Что: гейты профиля для каталога (`blocked` / `requires_adaptation`: травмы/исключения/мобильность/оборудование/болгарский/возраст/
  весогонка); preflight fail-closed в `buildSSCyclePlan`: сырой противопоказанный шаблон не собирается — только через
  `adaptSSCycleTemplateForProfile` (замены по `STRONG_FALLBACK`/`suggestExerciseAlternatives`, щадящий режим, запись адаптаций);
  все потребители (`Constructor`, `buildAnnualFromSSCycles`, `buildSeasonPlan`) переводятся на адаптированный шаблон/перехват, чтобы
  травма/исключение не давали throw в UI («год не собран») — год/сезон/план собираются с `adaptations`; `faithful` не обходит
  hard-травмы/исключения/болгарский/возрастные/женские гейты; readiness/боль/чек-ин входят в build path (checkin score ≤2 → делод в
  движке, не UI-обход; красный флаг/стоп → блок или явное предупреждение; пустой ввод — честно «нет данных»), `closed-loop`/
  `scaleUpGateSS` остаются plan-view safety; UI-инъекции `weakPoints`/`diagnosticLevel` в `faithful` **по умолчанию не применять молча**
  (в W1B — выключить в faithful; полная запись `plan.source.adaptations` и `origin:'adapted'` — в W2A/3A при явном действии).
- Критерии: `TP-A-02/03`, `TP-B-03` из профильных доков; тесты «excluded никогда не попадает в план», «hard injury без замены → blocked/
  throw для сырого вызова; Constructor/annual/season собирают адаптированный план и не падают», «faithful не обходит гейты и не
  применяет UI-инъекции молча», «score ≤2 → делод в движке», worker/sync parity сохранён; `test:ta`, `type-check`, `verify:apk-design`,
  `node e2e/ta-planner-smoke.mjs`.

**Выход W1:** `type-check` 0, `test:ta` зелёный, guard-тесты «нет доз», «нет выдуманных чисел/капов в печати», «инъекции имеют мету»,
«гейты не обходятся faithful», «Constructor/annual/season не падают на травме/исключении»; UI менялся (`ped-honesty-note` в 1A,
faithful-инъекции/preflight в 1B) → `verify:apk-design` + `node e2e/ta-planner-smoke.mjs` зелёные, 390/1440 overflow 0.

### W2 — P0/P1: контракт плана, каталог-движок, наполнение, Exercise Lab (движки)

**2A · P0 · `plan.source`, `inputSnapshotHash`, детерминированный `plan.id`, HRV-снимок, provenance (после W1).** Задачи: `TP-C-01`, `TP-C-02`,
`TP-C-10` (provenance в печати/дайджесте/Telegram + legacy-подпись), `TP-C-03`-движок, `TP-B-12`-движок (HRV-снимок), часть `P1-2`.
- Файлы: `strength-sport.types.ts` (optional `source`, `inputSnapshotHash`? по контракту `TWO-PATHS` §5.1), новый
  `strength-sport-plan-source.engine.ts`, `strength-sport-builder.engine.ts`, `strength-sport-ss-cycle-to-plan.engine.ts`,
  `strength-sport-build-worker-handler.ts`/`strength-sport-build-async.ts`, `strength-sport-plan-io.engine.ts`, `strength-sport-export.ts`,
  `strength-sport-finalize.engine.ts` (report), `strength-sport-plan-edit.engine.ts`, `strength-sport-replan.engine.ts`,
  `strength-sport-mesocycle.ts`, `strength-sport-storage.ts`, `strength-sport-plan-library.engine.ts` (compare source), тесты.
- Что: `plan.source` (`path: catalog|builder`, `origin`, `programId/Title/Version`, `mode` для A, `provenance`, `adaptations[]`,
  `engineGenerated[]`, `inputSnapshotHash`, `generatedBy`); канонический хэш входа (сортировка ключей, без `plan.id`, времени и UI-only
  `workMode`) — FNV-1a/base36; `workMode` не входит в hash/id и не влияет на контент;
  `plan.id` детерминированный (`ss_<path>_<hash>` + производный суффикс; `opts.planId` для внешних вызовов) — убрать `Date.now()/Math.random()`
  из build path; HRV-история передаётся снимком входа (`hrvHistory`/`hrvMs`), builder не читает `localStorage['he_hrv_log']` напрямую
  (worker-шим сохранить как fallback для legacy); provenance в JSON/печать/XLSX/ICS/Telegram-дайджест, **CSV остаётся 16-колоночным
  байт-в-байт (provenance в CSV не переносится; legacy/CSV-импорт → `source = undefined` + подпись «происхождение не записано»)**;
  legacy без `source` → `undefined` + подпись «происхождение не записано (старый план)»; производные (дубль/копия/replan/мезо/библиотека)
  сохраняют `source` и добавляют деривацию; `compareSSPlans` — строки source без изменения существующих полей; миграции
  `migratePlan`/`importPlanJson` сохраняют `source`, `importPlanCsv` — 16 колонок без source, синитайз `buildWarningsStale` (P2-8, попутно).
- Критерии: `TWO-PATHS` §5 (с поправкой CSV из этого плана), `TP-C-01/02/03/10`; тесты roundtrip JSON/ICS/печать, CSV golden 16 колонок
  байт-в-байт (импорт CSV → `source=undefined`), legacy → undefined, worker = sync байт-в-байт (без id/времени), «одинаковый вход →
  одинаковый контент», «нет localStorage/Math.random/Date.now в build path» (source-guard); `type-check`, `test:ta`.

**2B · P0 · Движок каталога готовых программ (параллельно 2A).** Задачи: `TP-A-01` (+ `TP-A-10`-движок сравнения 2/3 программ),
`TP-A-07`-движок (read-only витрина `external-lms` для PL/BB: существующие шаблоны `LMS_CYCLES` — направление bodybuilding 56,
powerlifting 59, bench 20, deadlift_bench 5, armwrestling 1; читаются как есть, ничего не выдумываем).
- Файлы: новый `strength-sport-program-catalog.engine.ts` (+ types/helpers при необходимости в новом файле), новые тесты. **Не трогает**
  `SS_CYCLES`, `CYCLES_GUIDE`, `strength-sport.types.ts`, `builder`/`cycle-to-plan` (только читает `SS_CYCLES`/`CYCLES_GUIDE_SOURCE_MAP`).
- Что: нормализованные `StrengthSportProgramCatalogItem` (sport/mode, goal, levels, weeks, days, period, phases, deload/taper/mock,
  equipment, needsSpecialty, bulgarian, ageGates, injury/contra, provenance `{sourceLine, sourceStatus, sourceKind?, sourceRef?, verifiedAt?}`,
  origin, preview, tags, searchText); детерминированные фильтры/поиск/ранжирование (`fit`, reasons), сравнение 2–3 (facts only, подпись
  «Сравнение параметров, не рекомендация»); **PL/BB — read-only витрина `external-lms`** (решение лида: показываем существующие
  LMS-шаблоны только для чтения, с явной пометкой «внешний шаблон репозитория LMS, не адаптирован под SS-движок; запуск — в
  соответствующем планировщике»; без CTA «Собрать», без адаптации, без выдуманных карточек/источников; если источник шаблона не
  указан — честная пометка); ratchet-тесты 32 SS-циклов / 26 explicit / 6 not_stated / 13 inferred / 19 original + счётчики external-lms.
- Критерии: `TP-A-01` в `TWO-PATHS` §3.7; immutability входов; `type-check`, `test:ta`.

**2C · P1 · Наполнение библиотеки (PAR-1) (параллельно 2A/2B).** Задачи: `PAR-1`-контент, `TP-C-09`-часть.
- Файлы: новые `src/data/ss-cycles/ss-*.ts`, `ss-cycle-index.ts`, `src/data/ss-cycles/ss-types.ts` (при необходимости),
  `strength-sport-split-patterns.ts`, `strength-sport-cycles-guide.engine.ts` (source map для новых циклов), `strength-sport-ss-selector.engine.ts`
  (только если новый цикл требует нового гейта/скоринга), тесты/ratchet. Владелец `cycles-guide`/`selector` — 2C.
- Что: +15–20 программ (ТА-вариации/женские/мастерс, стронг-блоки, PL-шаблоны — **только** с проверяемым происхождением из
  репозитория/официального источника; иначе честный `not_stated` и пометка «открытый шаблон/методика приложения»; авторов/URL/PMID
  не выдумывать); +10–14 сплит-паттернов с алгоритмическим описанием (id, структура, ограничения); для 6 `not_stated`/13 `inferred` —
  либо источник, либо явная пометка (по возможности — не блокирует волну).
- Критерии: ratchet-тест числа программ/сплитов и provenance-статусов; `type-check`, `test:ta`.

**2D · P1 · Exercise Lab и альтернативы (PAR-2) (параллельно).** Задачи: `C-4`, `C-5`.
- Файлы: `strength-sport-exercise-instructions.engine.ts`, `strength-sport-exercise-replace.engine.ts` (если нужно),
  `src/data/exercise-biomechanics-db.ts`/`target-muscle-db.ts` (только чтение существующих записей; переносы — в SS-слой, без дублей
  и без выдуманных значений), новые data-файлы при необходимости, тесты.
- Что: добрать `biomech`/`targetMuscle` для SS-id максимально через существующие маппинги (`EXERCISE_ID_MAPPING`/ключи); остаток — честно
  `null`; `alternatives` с причинами (`suggestExerciseAlternatives`/`reason`/`priority`), а не только по паттерну; тесты покрытия.
- Критерии: покрытие ≥ 99/99 или документированный остаток; «нет записи → `null`»; `test:ta`.

**2E · P2 · Визуальный фундамент (визуал-волны 0–1; параллельно 2A–2D).** Основание — `TA-PLANNER-VISUAL-DESIGN-2026-12-21.md` §3, §9.1
(волны 0–1). Владелец `StrengthUI.tsx`, `StrengthSportConstructor.tsx` (только шапка/бейджи/кнопки/цвет гибрида), CSS-файлов.
- Файлы: `src/ui/screens/strength-sport/StrengthUI.tsx` (новые токен-алиасы `--ss-*` в коде, `SsIcon`, `SsWhySheet` как kit-компонент без
  подключения к экранам, типографические минимумы: hint ≥12px/opacity ≥0.86, `HINT_SM` 12, subtitle/summary 12.5), `StrengthSportConstructor.tsx`
  (убрать все вхождения `#0ea5e9` — `:3379`, `:3385` (`modeGrad`), `:3668-3669` — → единый токен гибрида; заменить эмодзи в шапке/бейджах/кнопках
  на `SsIcon`; сохранить `quick-base`/`quick-pro`/`presets`),
  `src/styles.css` (объявить `--ss-*` для web dark/light со значениями текущих цветов — визуально без изменений), `src/styles-native.css`
  (новая нумерованная секция с `html.app-native ...`), `src/styles-native-strongman.css` (алиасы §1), обновление затронутых тестов/снапшотов.
- Критерии: визуально ничего не сломалось (значения совпадают с текущими); raw accent-hex не появляется; `verify:apk-design`, `test:ta`,
  `node e2e/ta-planner-smoke.mjs` зелёные; 390/1440 overflow 0. Все новые экраны W3–W7 сразу используют токены/`SsIcon`/`SsWhySheet`.

**Выход W2:** `type-check`, `test:ta`, worker/sync parity, ratchet-тесты; новые движки без DOM/Storage (кроме существующего
worker-контракта), без новых медчисел/PMID/URL; токен-каркас и kit-примитивы готовы для UI-волн.

### W3 — P1: UI пути A + движок пояснений L0–L5

**3A · P1 · UI каталога/двух путей (Constructor owner; после W2A/W2B).** Задачи: `TP-A-04`, `TP-A-05`, `TP-A-06`, `TP-A-07`, `TP-A-10`,
`TP-C-03`-UI, `TP-C-06`, `TP-C-07` (путь A); P2 — `TP-A-08` (год/сезон из каталога с `plan.source` блоков; допустимо перенести в W7B).
- Файлы: новые `StrengthProgramCatalogScreen.tsx`, `StrengthProgramCard.tsx`, `StrengthProgramCompare.tsx`, `StrengthTwoPathsHome.tsx`
  (или эквивалент; имена — по `TWO-PATHS` §3.4), `StrengthSportConstructor.tsx` (вход «Что делаем?», замена селекта «Интернет-цикл» и
  свёрнутого гида на каталог, «Адаптировать под себя», переключатель faithful/adapt с оговоркой, вкладка «Мои планы» рядом с экспортом,
  provenance-бейджи), `StrengthCyclesGuideCard.tsx` (роль/ссылка из каталога), `StrengthPlansLibraryCard.tsx` (вкладка/бейджи),
  `e2e/ta-planner-smoke.mjs` (путь A + adapt + overflow), тесты. Владелец общих UI-файлов — 3A.
- Что: «Что делаем?» → A «Готовая программа» (каталог: поиск/фильтры/уровень/период/недели/дни/оборудование/травмы/исключения;
  карточка: происхождение/статус источника/уровни/фазы/превью/требования; сравнение 2–3; «Адаптировать под себя» → мастер с
  предзаполненным `cycleId` и `cycleMode`; faithful/adapt с честной оговоркой «что генерирует движок» и записью `adaptations`);
  B «Собрать по данным» (ведёт в мастер; в W3 без новых режимов — режимы в W4); «Мои планы» — отдельная вкладка, не каталог; PL/BB —
  read-only витрина `external-lms` из 2B (существующие LMS-шаблоны PL/BB только для чтения, с пометкой «внешний шаблон, не адаптирован
  под SS-движок», без CTA «Собрать»; если витрина не готова — честный empty-state, без выдуманных карточек); provenance-бейджи
  (`explicit`/`not_stated` без обещания «проверено»); прогрессивное
  раскрытие/сворачивание; kit-контролы, 44px, `type="button"`, `role=status`/`aria-live`, `lazyBody`, focus-trap/Escape для листов;
  390×844/1440 overflow 0; применить данные 2B-движка; `plan.source` из 2A.
- Критерии: `TWO-PATHS` §3.4–3.6, `TP-A-04…A-07/A-10`, `TP-C-06/07`; UI-тесты (каталог, фильтр, адаптация, provenance, пустой PL/BB,
  «Мои планы»), e2e путь A; `verify:apk-design`, `ss-apk-controls`/`ss-a11y-dialogs` обновлены; скриншоты 390/1440 в `%TEMP%`.
- Риски: объём Constructor; новые экраны — только новыми файлами, правки конструктора минимальны; faithful-UI-инъекции отключаются/
  помечаются (W1B).

**3B · P1 · Движок пояснений L0–L5 + `decisionTrace` (параллельно 3A).** Задачи: `E1` (modes §3.3/§3.8), `C-6`-часть, `C-7`, `C-8`.
- Файлы: новый `strength-sport-plan-explanations.engine.ts` (+ formatter `formatPlanExplanationsText`), `strength-sport.types.ts`
  (optional `decisionTrace` в плане/снапшоте — единственная правка types в 3B), `strength-sport-builder.engine.ts`,
  `strength-sport-ss-cycle-to-plan.engine.ts`, `strength-sport-pool.engine.ts` (breakdown-функции без изменения поведения), новые тесты.
  **Не трогает** UI/export/finalize.
- Что: `buildStrengthPlanExplanations(plan, snapshot, logs?)` (или набор функций по уровням) → узлы L0 (план), L1 (неделя/мезоцикл),
  L2 (день), L3 (упражнение/слот), L4 (сет/вес: фактическая цепочка `workMax → вариант → % недели → волна/DUP → focus/weakPoints/
  outside/ACWR/бюджет/травма → округление`, без выдуманных коэффициентов; для делода показывать фактическую цепочку `pct 0.60 × вес ×0.6`
  как в `builder:1096-1099,1566` — это осознанная логика, не «баг»), L5 (источник/доказательность/«эвристика»/«нет данных»); поля
  `{id, level, ref, title, summary, details[], source[], evidence?, uncertainty?, actions?, handEdited?, provenance: 'derived'|'trace', dataGaps?}`;
  `decisionTrace` в builder/cycle (почему выбран пул/слот/альтернативы/коэффициенты; ограниченный размер, детерминизм, не влияет на контент;
  legacy без trace → `dataGaps`); «ручная правка» (вес/сеты/замена/повтор) → `handEdited` + расчётное значение; `workMode` не влияет на план;
  source-guard: каждый узел имеет `source`, нет литералов PMID/DOI/URL в новом движке (ссылки — только из реестра `strength-sport-evidence.ts`
  и существующих источников); детерминизм/immutability/производительность (L0–L2 ≤100 мс, ≤64 КБ; maxNodes).
- Критерии: §3.3/§3.8 modes (golden-фикстуры ТА/стронг/faithful/adapt; ручные правки; legacy; отсутствие `workMode`-влияния; guard-тесты);
  `type-check`, `test:ta`.

**Выход W3:** UI-путь A работает с provenance, движок пояснений покрыт golden/guard-тестами, ни один UI-экран не показывает ПЭД-доз.

### W4 — P0/P1: режимы «Быстрый/Обычный/Про» (UI) + персонализация выбора + схема параметров

**4A · P0/P1 · Modes UI (Constructor owner).** Задачи: `TP-M-1`, `TP-M-2`, `TP-M-3`, `TP-M-5`, `TP-M-7` (part e2e quick).
- Файлы: `strength-sport.types.ts` (optional `StrengthSportWorkMode`/`workMode` в `StrengthSportInput`), `strength-sport-wizard-nav.ts`
  (`normalizeSsWorkMode`, `visibleStepsForWorkMode`), `useStrengthSportWizard.ts` (state/персист), `StrengthSportConstructor.tsx`
  (онбординг из 3 карточек, переключатель 3 кнопки `aria-pressed`, quick: 3 шага + мини-скрин с `quickSafetyAck`, сводка
  «учтено/по умолчанию», «Показать все настройки» → Про; заготовки `base/pro` — видимый `quickStartNote` + подтверждение перезаписи;
  safety-видимость: `PainCard` раскрыта при сохранённых stop/caution), `StrengthPainAdvisoryCard.tsx` (только prop/раскрытие; тексты/
  пороги не меняются), `e2e/ta-planner-smoke.mjs` (quick/pro/normal + overflow 390/1440), новые/обновлённые тесты.
  **Не трогает** `builder`/`cycle-to-plan`/`PlanView` (кроме тестов гейтов) — владелец PlanView в W5.
- Что: `workMode: 'quick'|'normal'|'pro'` — ось глубины поверх `mode`/`level`/`goal`/`cycleMode`; legacy без поля = `normal`; мусор → `normal`;
  онбординг неблокирующий (без выбора работают шаги как normal — обратная совместимость e2e); переключение не мутирует план/state;
  upgrade показывает больше полей, downgrade скрывает, но значения сохраняет (баннер «скрыто, но действует» перечисляет не-дефолтные);
  «Быстрый»: 3 шага (Старт/Сборка/План), обязательные подтверждения (травмы/исключения/оборудование/даты; демо-баннер и демо-ключи в сводке;
  заблокированные циклы не выбираются; ПЭД-доз нет; readiness-чек-лист виден); «Обычный»: текущие 7 шагов/подписи; «Про»: 8-й шаг
  «Инструменты» (`SS_STEPS` + `'tools'`, `resolveSsOpenStep`), развёрнутые пояснения/источники (глубина UI — в W5A).
- Критерии: `TP-M-1/2/3/5/7` modes §2.8; UI-тесты режимов (онбординг/переключатель/Quick acks/демо/safety/Pro tools/заготовки);
  `verify:apk-design`, `ss-apk-controls` (новые маркеры), `ss-a11y-dialogs`; e2e quick+normal; 390/1440 overflow 0.

**4B · P0 · Персонализация выбора упражнений (`TP-B-04`).** (параллельно 4A; не трогает `strength-sport.types.ts`/Constructor/wizard-nav)
- Файлы: новый `strength-sport-exercise-selection.engine.ts`, `strength-sport-builder.engine.ts`, тесты.
- Что: детерминированный `selectExercisesForSlot` (история/предпочтения/инвентарь/исключения/травмы/контест/фокус/слабые; контест-приоритет;
  исключённое никогда не выбрано; сохранить 4–5 упражнений/день и инварианты) + запись решений в `decisionTrace` (из 3B);
  тесты детерминизма/parity/«excluded never»/контест.
- Критерии: `TP-B-04`; `type-check`, `test:ta`.

**4C · P1 · Схема 82 параметров (`TP-B-01`-движок).** (параллельно; новый файл)
- Файлы: новый `strength-sport-params-schema.ts` (+тесты); без правок существующих файлов.
- Что: метаданные для всех 82 top-level полей `StrengthSportInput` (+ `volumeWaveByLift`): группа, тип, диапазон/валидация, дефолт, источник
  (ввод/вывод/дефолт), влияние, доступность в Б/О/П; ratchet-тест 82; `validateStrengthSportParams` (чистая) для UI/движка.
- Критерии: `TP-B-01` (ratchet 82); `test:ta`.

**Выход W4:** режимы работают без изменения плана (одинаковый вход → одинаковый контент), персонализация прозрачна (trace), ratchet 82.

### W5 — P1: UI пояснений + «Обычный/Про»/инструменты + экспорт

**5A · P1 · UI пояснений (владелец PlanView/StrengthUI/Runner/LogProgress/TechniqueCard).** Задачи: `E2-ui` (modes §3.5/3.6), `TP-C-05`-UI,
часть `TP-M-4` (опциональный `workMode`-проп глубины PlanView — без изменения расчётов; safety-блоки всегда видны); P3 — `C-9`
(deep-link терминов/методики из пояснений в глоссарий/гайд, если не вынесено в W9B).
- Файлы: `StrengthUI.tsx` (экспорт/вынос `useSsDialogA11y`, новые примитивы листа/диалога при необходимости), `StrengthSportPlanView.tsx`
  (`ex-why-open`/`ex-weight-why`/`day-why`/`week-why`, L0-карточка «Почему», диалог/лист `role=dialog aria-modal` с focus-trap/Escape,
  provenance-блок из `plan.source`, «изменено вручную»), `StrengthSessionRunner.tsx` (inline «Почему?» с `aria-expanded`, «почему этот вес/
  отдых/упражнение»), `StrengthLogProgressCard.tsx` (источники/advisory), `StrengthTechniqueCard.tsx` (читаемость/поля Lab), новые UI-компоненты
  диалогов/листов, тесты. **Не трогает** `StrengthSportConstructor.tsx`, `wizard-nav`, `export`.
- Что: точки L0–L5 из §3.5 modes (чип → кратко → полный лист с источниками/уровнем/«нет данных»/«эвристика»; safety-пояснения не прятать;
  инструменты копирования текста через `clipboard.ts`/`apk-share`; `data-ss`-маркеры; 44px; `type="button"`; `role=status`/`aria-live`;
  `lazyBody`; читаемость: не 10.5px для ключевого, ≥12–13px — базовые правки без полного визуального прохода, который в W8); глубина раскрытия
  по `workMode` (`normal` — свёрнуто с summary, `pro` — развёрнуто/источники, `quick` — краткие чипы + «Почему?»); `handEdited`/legacy/`dataGaps`
  из 3B.
- Критерии: `E2-ui`/§3.5/§3.6 modes; UI-тесты (открытие/закрытие, focus-trap/Escape, возврат фокуса, 44px, `aria-expanded`, 390 overflow 0,
  отсутствие строк `mg`/`IU` в ПЭД-текстах); `verify:apk-design`, `ss-apk-controls`/`ss-a11y-dialogs`; 390/1440.

**5B · P1 · «Обычный/Про» и заготовки (Constructor owner) + e2e (владелец `e2e/ta-planner-smoke.mjs`).** Задачи: `TP-M-4`, `TP-M-5` (остаток,
если не в 4A), `TP-M-7` (полный e2e-матрикс: normal/quick/pro + «Почему?»).
- Файлы: `StrengthSportConstructor.tsx` (Normal: продвинутые секции свёрнуты; Pro: 8 шагов + tools-пейн, развёрнутые источники/пояснения,
  баннер `hidden-settings-notice`, «Показать все настройки»), `strength-sport-wizard-nav.ts` (`visibleStepsForWorkMode`,
  `resolveSsOpenStep('tools')`, helper подтверждения заготовок), `e2e/ta-planner-smoke.mjs` (нормальный сценарий без регресса; quick:
  онбординг → acks → сборка → демо-баннер → «Почему?» → Escape; pro: шаг «Инструменты»), тесты.
- Критерии: `TP-M-4/5/7`; upgrade/downgrade не теряет state/не пересобирает план; normal-сценарий e2e не меняется; 390/1440 overflow 0.

**5C · P1 · Экспорт: «Пояснения» + метаданные `workMode` (владелец export).** Задачи: `TP-M-6`, §3.5 modes (печать/XLSX), `TP-C-05`-print.
- Файлы: `strength-sport-export.ts`, тесты (`print.test.ts`/export). Не трогает UI.
- Что: секция «Пояснения» в HTML-печати (L0–L3 по плану + источники; без раздувания — не дублировать все 99), лист/строка XLSX
  «Пояснения» (additive к 3 листам); строка «режим мастера» при `inputSnapshot.workMode` (legacy golden байт-в-байт); CSV (16 колонок)
  не менять; ПЭД-дисклеймер short — по W6 (или заглушка, если W6 позже); legacy-подпись «происхождение не записано».
- Критерии: golden-тесты печати/XLSX; `type-check`, `test:ta`.

**Выход W5:** пояснения доступны в плане/раннере/логе/печати/XLSX; режимы UI полные; a11y-гейты зелёные; e2e покрывает все три режима.

### W6 — P1: ПЭД-слой (контекст, предупреждения, красные флаги, антидопинг, БАД-образование)

**6A · P1 · Движок `ped-context` (после W1A).** Задачи: `PED-2` (полный), `PED-10`-движок.
- Файлы: `strength-sport-ped-context.engine.ts` (+ types), новый data-файл БАД-образования (или в движке), тесты. Не трогает UI/export.
- Что: `buildPedContext({substances, phase, contested}) → {classes, phase, notices (PED-R1…R17 c source/level/where/kind), redFlagIds,
  loadPolicy {mrvMult:1, label:'none'|'heuristic_app' (opt-in), reason}, disclaimer{short,full}, wadaVersion:'2026'}`; классификация веществ
  (названия/алиасы/регистр; неизвестное → `unknown` + «нет данных»); фазовые ветки (on_cycle/pct/trt/unknown); contested → PED-R12;
  красные флаги PED-RF1…RF10 (тексты §3.7 `PED-LAYER`); БАД-таблица (§3.5) с дозами из источников/уровнями/ограничениями; блок
  «Не рекомендуется» (SARMs/прогормоны/пептиды/GH/EPO); все тексты без доз ААС/ПКТ; дисклеймеры §5 `PED-LAYER`; `WADA_LIST_VERSION='2026'`
  + дата проверки `2026-12-21`.
- Критерии: тесты классификации/фаз/contested/«нет доз» в ПЭД-выводе (кроме БАД-справочника — отдельный тест с пометкой)/каждый notice
  имеет source+level/детерминизм/immutability; `type-check`, `test:ta`.

**6B · P1 · UI-карточка ПЭД + монтаж (владелец Constructor/PlanView/Runner; e2e).** Задачи: `PED-3`, `PED-5`-UI, `PED-7`, `PED-8`, `PED-9`.
- Файлы: новый `StrengthPedContextCard.tsx`, `StrengthSportConstructor.tsx` (карточка на шаге «Атлет»/«Качество», селект фазы,
  чекбокс `contested`, текст `ped-honesty-note` заменён на честный, маркер `data-ss="ped-honesty-note"` сохраняется — существующие
  тесты/e2e обновляются только по тексту; ПЭД-вопрос не блокирует), `StrengthSportPlanView.tsx` (компактный баннер-сводка сверху,
  ссылка в «Почему»), `StrengthSessionRunner.tsx` (ссылка «Симптомы-предупреждения» + дисклеймер-строка), `e2e/ta-planner-smoke.mjs`
  (ПЭД-сценарий: фаза → баннер/предупреждения/флаги/БАД/contested → антидопинг; 390 overflow 0), тесты.
- Что: карточка (фаза-чипы, вещества из профиля только названия, «изменить — в профиле», `contested`; предупреждения по релевантности;
  раскрывающийся чек-лист красных флагов с действиями; антидопинг-баннер/классы; свёрнутый БАД-блок; полный дисклеймер); контролы kit
  (`StrengthPopupSelect`/`ChipToggle`), 44px, `type="button"`, `role=status`/`aria-live`, `lazyBody`, лист с focus-trap/Escape;
  `data-ss="ped-context|ped-phase|ped-contested|ped-notice-<id>|ped-redflags|ped-antidoping|ped-disclaimer"`; deep-link в фарма-раздел/
  анализы через существующий whitelist (без передачи доз); связь с `workMode` (в quick — свёрнутый блок, предупреждения не скрываются);
  L0-пояснение «ПЭД не влияет на объём: нет ААС-специфичных РКИ».
- Критерии: `PED-3/5/7/8/9`; UI-тесты (все состояния, a11y, 390/1440, нет доз), e2e ПЭД; `verify:apk-design`, `ss-apk-controls`/`ss-a11y-dialogs`.

**6C · P1 · Экспорт/печать ПЭД-блока (владелец export; параллельно 6B, после 6A).** Задачи: `PED-4`, `PED-6`-формат, `PED-10`-формат.
- Файлы: `strength-sport-export.ts` (+ форматтер в `ped-context` или отдельном файле), тесты.
- Что: `formatPedContextText` (short/full, релевантные PED-R без доз, WADA-версия/дата), блок «ПЭД-контекст и предупреждения» в печати/
  XLSX/копировании (если ПЭД-контекст есть; иначе — только short-дисклеймер или ничего по решению), БАД-справочник в печать не дублировать
  (или свёрнуто — решение: не дублировать, доступен в UI).
- Критерии: golden-тесты, «нет мг/IU в ПЭД-строке»; `type-check`, `test:ta`.

**Выход W6:** ПЭД-слой безопасен и информативен: нет доз, есть источник/уровень у каждого сообщения, красные флаги ведут к врачу, антидопинг
WADA 2026 для соревнующихся; все экраны показывают дисклеймеры.

### W7 — P1/P2: Путь B UX (сводка, готовность, мост, e1RM, зал/время, сезон)

**7A · P1 · Движок пути B (без UI-файлов).** Задачи: `TP-B-02`-движок, `TP-B-05`-движок, `TP-B-08`, `TP-B-11`-движок, `TP-B-12`-движок.
- Файлы: `strength-sport-builder.engine.ts`, `strength-sport-ss-cycle-to-plan.engine.ts` (если нужно), `strength-sport-pool.engine.ts`,
  `strength-sport-planner-pro.engine.ts`, `strength-sport-gym-profiles.engine.ts`, `strength-sport-pm-calibration.engine.ts`,
  `strength-sport-runner-history.engine.ts`, `strength-sport-season-planner.engine.ts`, `strength-sport-build-worker-handler.ts`, новые
  движки (по необходимости), тесты. Владелец общих движков — 7A.
- Что: подключить/удалить мёртвые поля (`favoriteExercises`, `excludedExercises`, `allowExotic`, `avoidAxialLoad`, `bodyweightCapability`,
  `tireFixedMass`, `useContestTaper` — удалить/deprecated; `cardioSuggested` — решение: deprecated/убрать из UI-смысла или явно
  документировать; `wlCategoryKg` — влияние на попытки/категорию или статус «снимок»); `excluded` никогда не попадает в план, `favorites`
  учитываются; e1RM/история — только advisory-подсказка ПМ «из журнала» с подтверждением (не менять `workMax` автоматически); время сессии
  / gym profile / travel — детерминированный cap объёма и пул по залу (без нового медчисла); сезон/год — сводка через существующие движки
  (без неподдержанных обещаний); множители питания/восстановления/HRV в фактах для «Почему» (worker=sync parity).
- Критерии: `TP-B-02/05/08/11/12` (движковые части); каждый пункт списка — явный статус в тесте «влияет / удалён / deprecated»;
  `excluded never`; worker=sync; `type-check`, `test:ta`.

**7B · P1 · UI пути B (Constructor owner; e2e; после 7A).** Задачи: `TP-B-01`-UI, `TP-B-02`-UI, `TP-B-05`-UI, `TP-B-08`-UI, `TP-B-09`,
`TP-B-10`, `TP-B-11`-UI, `TP-B-12`-UI.
- Файлы: `StrengthSportConstructor.tsx`, `strength-sport-wizard-nav.ts`, `useStrengthSportWizard.ts`, новые UI-компоненты сводки (если нужно),
  `e2e/ta-planner-smoke.mjs` (путь B + мост + сводка), тесты. Доступ к `plan.source` — из 2A. Владелец Constructor — 7B.
- Что: схема- driven поля/валидация (из 4C), прогрессивное раскрытие, видимость по `workMode` (подключить к матрице 4A/5B, не ломая
  поведение normal); сводка «Что учтено / Чего не хватает / Что будет с предупреждением» (совпадает с фактическими warnings; autofix только
  честный `clear_cycle`/`clear_competition_date`); расширение readiness-чек-листа (гейты профиля, lab, ПЭД-контекст, боль); e1RM-подсказка
  с подтверждением; кнопка «Подобрать готовую программу вместо генерации» (мост в каталог с текущими фильтрами, состояние мастера
  сохраняется, возврат без потери); соревнование/сезон/год — только поддержанные движками факты; свёрнутые пояснения множителей —
  ссылки на L0–L3 (5A).
- Критерии: `TP-B-01/02/05/08/09/10/11/12` UI-части; сводка = фактические предупреждения; e2e путь B + мост; 390/1440 overflow 0;
  `verify:apk-design`; `ss-apk-controls`.

**Выход W7:** путь B не уступает пути A по прозрачности и UX: всё, что влияет, видно; что не влияет — честно удалено/помечено; мост в каталог.

### W8 — P2: визуальная система, APK-паритет, визуальные карточки (PAR-5), финальный визуальный прогон

Основание: `TA-PLANNER-VISUAL-DESIGN-2026-12-21.md` (направление, токены, экранные спецификации §5, APK-раздел §7, макеты §8, волны §9.1)
и `docs/prototypes/ta-strong-planner-2026-12-21.html` (макет-прототип, не код приложения; проверен Playwright — 108 проверок, overflow 0,
0 внешних запросов). Визуал-волны 0–1 (каркас токенов/типографика kit) выполнены в W2 (`2E`); новые экраны W3–W7 строятся на этих токенах
и `SsWhySheet`/`SsIcon`; W8 — доводка, APK-паритет и финальный прогон.

- **8A · P2 · Доводка экранов и системности (владелец `StrengthSportPlanView.tsx`, `StrengthSessionRunner.tsx`, `StrengthLogProgressCard.tsx`,
  карточек, `StrengthSportConstructor.tsx`, `StrengthUI.tsx`; CSS).** Файлы: `StrengthUI.tsx` (если нужны доборы токенов/иконок/sheet),
  `StrengthSportPlanView.tsx` (иерархия §5(d): сводка → следующая сессия → недели → пояснения → экспорт; боковой/встроенный блок
  «Пояснения»), `StrengthSessionRunner.tsx`, `StrengthLogProgressCard.tsx`, `StrengthSportConstructor.tsx` (остаточные эмодзи/иерархия §5(c)),
  карточки/новые компоненты, `src/styles-native.css` (**та же новая нумерованная секция**, только `html.app-native …`),
  `src/styles-native-strongman.css` (расширение покрытия `data-ss`-хуков новыми экранами), тесты. Не менять raw accent-hex вне `--accent*`;
  kit-контролы; читаемость: тело ≥13px, hint ≥12px, ключевые пояснения не `opacity <0.8`; семантические заголовки h1–h3; `role=status`/
  `aria-live` у баннеров; `prefers-reduced-motion`; контраст пар §2.2 визуал-дока не хуже.
- **8B · P2 · Карточки PAR-5/`TP-C-08` + SS-гварды APK (после 8A).**
  Файлы: новые карточки/движок визуальных данных (из существующих `taper`/`volumeAudit`/`forecast`/`compareSSPlans`/`intensity` — без новых
  чисел): полоса фаз/объёма по неделям, «усталость/готовность» как advisory (со ссылкой на источники/«эвристика»), сравнение 2–3 программ/
  планов (facts only, подпись «не рекомендация»), `svg role="img"` + текстовая альтернатива; `scripts/check-apk-markers.mjs` (расширить SS-блок:
  44px/kit-маркеры/`data-ss`-гигиена по образцу кардио/боя — аккуратно, не ломая существующие 119+ проверок), `ss-apk-controls.test.ts`
  (матрица маркеров растёт), новые тесты.
- **8C · P2 · Финальный визуальный прогон.** Playwright (или chrome-devtools): 390×844 и 1440×900 — старт/выбор пути, каталог
  (полный/пустой/сравнение/превью), мастер (quick/normal/pro, busy/error), план (сводка/неделя/why-short/why-sheet/ПЭД), раннер, лог, «Мои планы»,
  печать; overflow 0, page errors 0, фатальных console 0, контраст/читаемость ключевых текстов; скриншоты + `report.json` — в
  `C:\Users\thods\AppData\Local\Temp\opencode\` (не в репозитории); временный скрипт вне репозитория удалить. Открытые вопросы визуал-дока §9.3
  закрываются дефолтами §6 этого плана (вкладка «Мои планы» внутри планировщика; совместимость в каталоге — «нет данных» до ввода ограничений;
  лист «Пояснения» в XLSX — additive, по `MODES` §3.5).
- Критерии: `verify:apk-design` (включая новые SS-проверки), `test:ta`, e2e, 390/1440 overflow 0, нет raw accent-hex, визуальные дефекты
  P0/P1 отсутствуют (или оформлены списком); `reviewer`/`verifier`.

### W9 — P1/P2/P3: долг, тесты/CI, синхронизация доков, опциональные решения

> Сюда осознанно попадает P1-задача `TP-C-04`/`P1-6` (вынос общих гардов builder↔cycle-to-plan): она не блокирует W1–W8 и требует полного
> `test:ta` до/после; DoD цикла считает её закрытой в W9B/9A, а не «перенесённой» (см. §7).

- **9A · P1/P2 · Общие гарды и мелочи.** Задачи: `TP-C-04`/`P1-6` [P1] (вынести дубли builder↔cycle-to-plan: порядок методик, VBT-пороги, бюджет,
  `weakMultFor`, обёртки дат-тейпера — в общий чистый модуль `strength-sport-shared-guards.engine.ts` с parity-тестами «до/после»;
  `faithful`-инъекции только явные с записью; `specialization.ts:3` комментарий ×0.9 vs 0.92 — исправить комментарий/константу осознанно),
  P2-8 (`validation` live-чек в новых потребителях, `migratePlan` санитайз — часть в 2A), P2-10 (крайние случаи пула/оборудования —
  тесты/явное поведение), решение по `suitcase_carry`/`PAR-7` (99 — ядро; +20–40 только с полным контентом).
  Файлы: `builder`, `cycle-to-plan`, `finalize`, `pool`, новый `shared-guards`, `storage`, тесты.
- **9B · P2/P3 · Тесты/CI/доки.** Задачи: `TP-C-09`, `PAR-4`, `TP-C-14`, `PAR-8`; `TP-A-09` (6 `not_stated`/13 `inferred` — источник
  или явная пометка), `PED-11` (актуализация ПЭД-доков), `C-3` (source на уровне упражнений — только из проверяемых данных, иначе
  без изменений), `TP-C-13` (решение 99 — ядро; +20–40 только с полным контентом), `TP-C-14`.
  Файлы: тесты, `.github/workflows/ci.yml` (обновить список файлов SS-регрессии; при согласовании — рассмотреть `test:ta` полный вместо
  явного списка), `docs/TA-PLANNER-BB-AUTO-PARITY-2026-12.md` (устаревшие числа: BB UI 400/55, каталог 593/675, доки 33+6, LMS 56/59/20/5/1),
  `docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md`, `docs/TA-PLANNER-BACKLOG-2026-12.md` (B-27/58 маркеров), новые доки — актуализация
  счётчиков (99→101 после C-1, 32→новые циклы, 17→новые сплиты, тесты/CI), `docs/AGENTS-AUDIT-ARCHIVE.md`/`AGENTS-MEMORY` — при необходимости.
  Критерии: CI-шаг зелёный и включает новые файлы; расхождений чисел нет (verifier); исторические таблицы помечены «историческое на дату».
- **9C · P2/P3 (опционально/следующий горизонт):** T-3 — разбиение `StrengthSportConstructor`/`StrengthSportPlanView` (после стабилизации
  всех UI-волн; полный `test:ta` до/после); F-9 repeating weeks — дизайн-док + ROI; F-15 i18n; `PAR-7` расширение каталога упражнений;
  запуск/адаптация PL/BB-шаблонов из LMS (сейчас — только read-only витрина в W2B/W3A) — отдельный продуктовый проект; `PED-12` — ревизия фарма-слоя (`repo_pharma`: уровни A у ПКТ,
  «суставы/коллаген», «экстремальный рост», алиасы `turinabol`↔`trena`, пороги/интервалы) — **вне зоны планировщика, отдельная волна
  фарма-зоны с evidence-проверкой**; CV/облако/LLM/wearable/подписки (E-2…E-5) — вне.

## 5. Матрица трассировки «профильный док → волна»

| Источник | ID | Волна |
|---|---|---|
| `DEEP-ANALYSIS` | P0-1a…e, P1-1…P1-7, P2-1…P2-10 | P0-1/P0-2 → W1; P1-1 → W1C/W2C/W3B; P1-2 → W2A/W9; P1-3 → W2B/W3A/W7B; P1-4 → W2D/W3B/W5A/W8; P1-5 → W1A/W4B/W6/W7; P1-6 → W9A; P1-7 → W4A/W6B/W8; P2/P3 → W2–W9 (см. §2) |
| `BB-AUTO-PARITY-AUDIT` | PAR-1…PAR-8 | PAR-1 → W2C/W3A; PAR-2 → W2D/W3B; PAR-3 → W1A/W6; PAR-4 → W9; PAR-5 → W8; PAR-6 → W3B/W8; PAR-7 → W9; PAR-8 → W9 |
| `TWO-PATHS` | TP-A-01…10 | TP-A-01 → W2B; TP-A-02/03 → W1B; TP-A-04…06/10 → W3A; TP-A-07 → W2B (движок `external-lms`) + W3A (UI); TP-A-08/09 → W3A/W9B (P2/P3) |
| `TWO-PATHS` | TP-B-01…12 | TP-B-01 → W4C+W7B; TP-B-02 → W7A/7B; TP-B-03 → W1B; TP-B-04 → W4B; TP-B-05/08/11/12 → W7A/7B; TP-B-06 → W1A/W6; TP-B-07 → W1A+W6; TP-B-09/10 → W7B |
| `TWO-PATHS` | TP-C-01…14 | TP-C-01/02 → W2A; TP-C-03 → W2A+W3A; TP-C-04 → W9A; TP-C-05 → W3B+W5A/5C; TP-C-06/07 → W3A/W4A/W5B; TP-C-08 → W8; TP-C-09 → W2/W9B; TP-C-10 → W2A/W3A; TP-C-11 → W1A; TP-C-12 → W2D; TP-C-13/14 → W9B |
| `MODES-EXPLANATIONS` | TP-M-1…7, C-1…9 | TP-M-1/2/3/5 → W4A; TP-M-4 → W5B; TP-M-6 → W5C; TP-M-7 → W4A/W5B; C-1/C-2 → W1C; C-3 → W3B/W9; C-4/C-5 → W2D; C-6/C-7/C-8 → W3B; C-9 → W5A/W9B |
| `PED-LAYER` | PED-1…12, PED-R*, PED-RF* | PED-1/2-каркас → W1A; PED-2/3…10 → W6; PED-11 → W9B; PED-12 → вне планировщика (фарм-зона) |
| `VISUAL-DESIGN` | волны 0–1 (токены/типографика kit), экранные спеки §5, волны 2–5 §9.1, чек-лист §9.2 | волны 0–1 → W2 (`2E`); спеки §5 → W3–W7 по экранам; доводка/APK-гварды/карточки/финальный прогон → W8 (`8A–8C`) |
| `RESEARCH` | 146 источников, выводы | опора для текстов/уровней в W2D/W3B/W5C/W6; новые числа не вносятся без источника |

## 6. Принятые решения и дефолты (если не решено иначе — делаем так)

1. **ПЭД:** не дозируем; доз в UI планировщика нет; MRV-множитель по умолчанию `1.00` (нет ААС-специфичных РКИ); любые эвристики объёма —
   только явный opt-in с пометкой «эвристика приложения, не доказано»; `enhanced` — не «бонус за фармакологию» (выровнять с advanced, пояснить).
   Красные флаги — чек-лист + маршрут к врачу; антидопинг — WADA List 2026 (проверено 21.12.2026), версия/дата в UI. Вещества профиля —
   только названия (read-only, без полей ввода и без доз); дозировки не запрашиваются и не показываются.
2. **PL/BB-готовые программы:** в первой итерации — **read-only витрина `external-lms`** из существующих шаблонов `LMS_CYCLES`
   (bodybuilding 56, powerlifting 59, bench 20, deadlift_bench 5, armwrestling 1; запуск — в соответствующем планировщике) с явной пометкой
   «внешний шаблон LMS, не адаптирован под SS-движок», provenance «как в источнике», без CTA «Собрать» и без выдачи LMS-шаблонов за SS;
   если витрина не готова — честный empty-state «нет данных до авторских шаблонов с проверяемым источником»; новые PL/BB-программы не
   выдумываются.
3. **`faithful`:** не обходит safety (травмы/исключения/мобильность/болгарский/возраст/женский скрининг/весогонка); UI-коррекции
   (`weakPoints`/`diagnosticLevel`) в `faithful` молча не применяются — только явным действием с записью в `plan.source.adaptations`
   и `origin:'adapted'`. В UI и печати — блок «что сгенерировано движком / что адаптировано».
4. **Делод:** двойной множитель (`pct 0.60` фазы × вес ×0.6, `builder:1096-1099`, rationale `:1566`) — **осознанная логика** (≈45–50% рабочей
   недели; см. `methodology-guide:262-264`), не баг; в пояснениях показывать фактическую цепочку, формулы не менять.
5. **Режимы:** `workMode: 'quick'|'normal'|'pro'`, дефолт `normal` (алиас визуал-дока `uiMode`/`standard` → `workMode`/`normal`);
   онбординг неблокирующий (без выбора — normal-совместимость); `workMode` не входит в контент/sig/сравнение, **исключён из
   `inputSnapshotHash` и `plan.id`**; safety-гейты живы во всех режимах; «Про» не требует `level=advanced`; ПЭД-доз нет нигде.
6. **Пояснения:** 5 уровней L0–L5; каждый узел — `source` + `evidence` или «эвристика приложения»/«источник не указан»/«нет данных»;
   новые PMID/DOI/URL — только проверенные (никаких литералов в новом движке; ссылки из реестра); `handEdited` при ручных правках;
   legacy без trace — `dataGaps`; бюджеты L0–L2 ≤100 мс/≤64 КБ.
7. **Каталог упражнений:** 99 — ядро; `C-1` добавляет 2 инъекционных id (99→101); в финальном проходе 22.12.2026
   каталог расширен до **121** (+20 аксессуаров с полным контентом: `SS_EX_META` + `SS_TECHNIQUE` + `WHY` + инструкции +
   каталог + Lab-алиасы, Lab 112/121); дальнейшее расширение — только с полным контентом и обновлением guard-счётчиков.
8. **Наполнение программ/сплитов (PAR-1):** добавлять только с проверяемым происхождением или честным `not_stated`; авторов/URL/PMID/числа
   не выдумывать; цель +15–20 программ / +10–14 сплитов — если источник отсутствует, зафиксировать меньшее число и обоснование.
9. **ПЭД-карточка и красные флаги:** не диагноз, не лечение, не отмена/замена препаратов; при выборе симптомов — заметный баннер и
   блокировка «агрессивных» повышений (advisory через существующий safety-контур, без автопонижения плана задним числом).
10. **Чужие WIP-файлы** (виджеты/ручной планировщик/профиль/питание/`package.json` и др.) и существующие падения чужих BB source-guard
    тестов — не трогать; в отчётах указывать «вне зоны».
11. **Коммиты:** только по явной просьбе пользователя; пуши не выполняются; крупные волны — отдельными коммитами с отчётами в `docs/`.
12. **Имена из визуал-дока:** `uiMode` в `TA-PLANNER-VISUAL-DESIGN-2026-12-21.md` — это alias канонического `workMode` (этот план, `MODES`);
    при реализации использовать `workMode`. «Мои планы» — вкладка внутри планировщика (не отдельный URL/маршрут); совместимость программ
    в каталоге до ввода травм/исключений/оборудования — «нет данных» (после ввода — пересчёт гейтов); «Пояснения» в XLSX — additive-лист
    (первые 3 листа не менять, CSV 16 колонок не трогать).

## 7. Критерии готовности цикла (Definition of Done для волн)

- Все P0/P1 задачи W1–W9 закрыты с тестами (движок + UI + a11y/APK-контролы + e2e-сценарии обоих путей и трёх режимов; включая
  `TP-C-04`/P1-6 в W9A); P2/P3 (W8–W9) выполнены или явно перенесены с причиной; ни одно новое медицинское число/доза/PMID/URL не
  добавлено без источника или честной пометки.
- «Наполнение не хуже BB-Auto» подтверждено пересчитанной таблицей (`PARITY-AUDIT` §3) и закрытыми/осознанно принятыми PAR-1…PAR-8.
- Каждый экран и печатный блок: `type="button"`, kit-контролы, 44px, `role=status`/`aria-live`, `lazyBody`, focus-trap/Escape, 390×844/1440×900
  без overflow, ошибок консоли 0; `verify:apk-design` зелёный (включая расширенные SS-проверки); `npm run type-check` exit 0;
  `npm run test:ta` зелёный; CI-шаг обновлён; `node e2e/ta-planner-smoke.mjs` OK; Prettier/`git diff --check` 0; `reviewer` Ship / `verifier` PASS.
- Документы в `docs/` актуальны: числа/ID/счётчики сходятся; решения и ограничения зафиксированы; `INDEX-2026-12-21` — точка входа.

## 8. Что осознанно вне этого цикла

- Дозирование/назначение ААС, ПКТ, ТЗТ, ИА/SERM/ХГЧ, каберголина; любые «схемы курса/ПКТ/мостов» — запрещено в планировщике (ПЭД-слой —
  только образование/предупреждения/антидопинг/дисклеймеры; фарма-каталог — отдельная зона со своими дисклеймерами и ревизией PED-12).
- Новые PL/BB/arm-программы без источника; новые сплиты без алгоритмического описания; выдуманные записи Exercise Lab/каталога.
- T-3 (крупный рефакторинг Constructor/PlanView) — следующий горизонт после стабилизации; F-9 repeating weeks; F-15 i18n RU/EN.
- CV-видео/облако-коучинг/LLM/соцсеть/wearable-API/подписки/«AI»-ярлыки (E-2…E-5); внешние рекорды Robi/BVDG (E-1 — «нет данных» до источника);
  симулятор стронга как прогноз (E-5 — эвристика с подписями сохранена).
- Изменение существующих формул/порогов движка без источника (включая делод-цепочку — только пояснение фактической логики).
- Чужие WIP-файлы и чужие падающие BB source-guard тесты.

## 9. Первый шаг (историческое — на 21.12.2026)

Запустить **W1**: параллельно `1A` (ПЭД-честность: `PED-1`, `PED-2`-каркас, `TP-B-06`, `TP-B-07`-движок, `TP-C-11`; текст
`ped-honesty-note` с сохранением маркера) и `1C` (данные инъекций: `C-1`, `C-2`), затем `1B` (safety/preflight: `TP-A-02`, `TP-A-03`,
`TP-B-03`; Constructor/annual/season + faithful-инъекции). После зелёного `type-check`/`test:ta`/`verify:apk-design`/e2e и ревью — `W2`
(контракт плана + каталог-движок + наполнение + Exercise Lab + визуал-фундамент). Все проверки — по гейту волны; логи — в `%TEMP%`;
коммит — только по просьбе.

## 10. Статус выполнения (2026-12-22)

Все волны W1–W9 закрыты; детальный отчёт с файлами, командами и остаточными ограничениями —
`docs/TA-PLANNER-EXECUTION-REPORT-2026-12-22.md`. Кратко:

| Волна | Статус | Ключевой результат |
|---|---|---|
| W1 | ✅ | ПЭД-честность (`mrvMult = 1.00`, без доз/капов, `enhanced` = advanced), `ped-honesty-note`; preflight/readiness safety/чек-ин ≤2 → делод, `faithful` не обходит safety; `plate_pinch`/`dead_hang`, 101 id, подписи инъекций |
| W2 | ✅ | `plan.source`/`inputSnapshotHash`/детерминированный `plan.id`, provenance в печать/XLSX/ICS/Telegram/отчёт, CSV 16 колонок; каталог-движок SS + `external-lms`; +15 циклов (47) и +12 сплитов (29); Lab 92/101 и альтернативы с причинами; `--ss-*` токены/типографика/`SsIcon`/`SsWhySheet` |
| W3 | ✅ | Два пути/каталог/сравнение/«Мои планы», адаптация цикла с provenance и `cycle-current`; движок пояснений L0–L5 + `decisionTrace` |
| W4 | ✅ | `workMode` quick/normal/pro (3/7/8 шагов, мини-скрин 3 ack, «Инструменты», скрытые настройки), `strength-sport-exercise-selection.engine.ts`, схема 88 спек (87 top-level + `volumeWaveByLift`, добавлен `pedContext`) |
| W5 | ✅ | UI пояснений (PlanView/Runner/LogProgress, `SsWhySheet` focus-trap/Escape), честные заготовки с подтверждением, «Пояснения» в печати и 5-м листе XLSX, provenance в дайджесте |
| W6 | ✅ | ПЭД-контекст: `PED-R1…R17`, `PED-RF1…RF10`, антидопинг WADA 2026, БАД-образование, дисклеймеры; карточка в Constructor (quality/quick), PlanView, раннере |
| W7 | ✅ | Поля пути B (`excluded/favorite/allowExotic/avoidAxial/tireFixedMass/bodyweightCapability/sessionDurationCapMin`), PM-подсказка advisory, сводка «учтено/не хватает», мост в каталог, UI-валидация схемы |
| W8 | ✅ | `StrengthPlanVisualsCard` (фазы/объём + готовность advisory), APK-секция 24, `#0ea5e9` снят, матрица `ss-apk-controls` расширена, e2e 390×844 + визуальный прогон 390×844/1440×900 (скриншоты в `%TEMP%`) |
| W9 | ✅ | `strength-sport-shared-guards.engine.ts` (`TP-C-04`) + parity-тесты, `specialization` комментарий ×0.92, CI-список пополнен 24 тест-файлами (15 engine `ss-w23-*` + 8 UI `ss-w23-*` + `ta-work-modes-ui`), доки синхронизированы |

Осознанно вне/ограничения: `PED-12` (ревизия `repo_pharma`) — отдельная фарм-зона; `scripts/check-apk-markers.mjs` — чужой WIP, SS-гварды
живут в unit-тестах (`ss-apk-controls`, `ss-a11y-dialogs`, `ss-w23-*`); T-3, F-9, F-15, PAR-7 (+20–40 id) — следующий горизонт;
8 snatch-id + `box_jump`/`plate_pinch` — честно `null` в Lab; L0–L2 JSON ~336 КБ (ориентир 64 КБ не достигнут — ограничение объёма
пояснений, печать ограничена 160 узлами). Ревью-правки (2026-12-22): ПЭД-профиль из `PHARMA_DB` + санитизация имён ПЭД
(`sanitizeStrengthPedNames`), единый safety-гейт builder/cycle/finalize/инъекций (`evaluateExerciseSafetyForProfile`),
пост-финализация удаляет `excludedExercises` (+`removedExcluded`), чек-ин ≤2 → делод 1-й недели, `pedContext` в схеме и печати,
`enhanced` = advanced в лимитах, `.ss-apk-done` ≥44px, `useId` в `StrengthPedContextCard`, provenance в
`formatPlanSourceText` выводит `engineGenerated`/`derivedFrom`. Второй проход (2026-12-22) закрыл остаточные P2:
HRV-паритет `cycle↔builder` (`ssRecoveryMultWithHrv`), `mockMeet` цикла при исключённых рывке/толчке (гейт + тест),
уникальные детерминированные `plan.id` повторных блоков года, `avoidAxialLoad` в path A (неосевые замены, warning если
замены нет) + warning для неизвестного упражнения при заданном инвентаре (fail-open сохранён), ПЭД-блок с предупреждениями
в печати/XLSX/дайджесте/Telegram. Осознанно вне: `PED-12` (фарм-зона), `scripts/check-apk-markers.mjs` (чужой WIP),
T-3/F-9/F-15/PAR-7, CV/LLM/wearable.

**Третий проход (2026-12-22, закрытие остаточных пунктов):**
- **PED-12** — ревизия фарм-слоя по §4.7: уровни `A` у ПКТ-препаратов → `C`, убраны «суставы/коллаген» у нандролона и
  «экстремальный рост» у тренболона, алиас `turinabol` виден через имя `trena` (`Turinabol`), недоказанные интервалы/пороги
  заменены на «по назначению врача», добавлены верифицированные PMID из §8 PED-LAYER; 29 тест-гардов
  (`pharma-layer-ped12.test.ts`) — `docs/PHARMA-LAYER-PED12-AUDIT-2026-12-22.md`.
- **T-3** — безопасный рефакторинг: `plan-edit` (1509→142) и `finalize` (1558→1180) разбиты на подмодули с реэкспортами;
  из `Constructor` (9061→8390) и `PlanView` (6494→5484) вынесены неохраняемые guard-тестами блоки; поведение/API/тесты не
  менялись; блоки под source-guard'ами оставлены (остаток, отдельная волна с обновлением guard'ов).
- **F-9** — дизайн-решение (не внедряем отдельный repeating weeks; `docs/TA-PLANNER-F9-REPEATING-WEEKS-2026-12-22.md`).
- **F-15** — каркас RU/EN (`strength-sport-i18n.ts`, `StrengthSportLocaleToggle`, общий `he_locale_v1`, дефолт RU) +
  перевод ключевых строк меню/шагов/кнопок Constructor/PlanView, тест-гард `ss-i18n-2026-12-22.test.tsx` (5 тестов).
- **PAR-7** — расширено: **121 SS-id** (101→121, +20 аксессуаров с полным контентом; Lab 112/121), guard-тесты
  счётчиков и UI-подсказки обновлены — `docs/TA-PLANNER-RESIDUALS-CLOSURE-2026-12-22.md` §2.
- **CV/LLM/wearable (E-2/E-3)** — подтверждён anti-scope (`docs/TA-PLANNER-RESIDUALS-CLOSURE-2026-12-22.md` §3).
- **Визуальный QA** — 390×844/1440×900: 6 скриншотов, overflow 0, 0 page/React errors, EN-переключатель меняет заголовок
  (отчёт в `%TEMP%\opencode\ta-visual-2026-12-22\report.json`).
- **CI:** в TA/Strong-список добавлены `src/data/__tests__/pharma-layer-ped12.test.ts` и
  `src/ui/screens/strength-sport/__tests__/ss-i18n-2026-12-22.test.tsx` (146 файлов).

**Финальный добор (23.12.2026):**
- **T-3** — доведён: `finalize` 1558→431 (+ `finalize-advisories/prehab/mrv`, 38 сценариев байт-в-байт);
  `Constructor` 9061→6677 (`strength-sport-season-controller.ts` + `SeasonCard`/`ExportStep`/`QualityStep`/
  `CheckinCard`/`EquipmentHealthCard`); `PlanView` 6494→4467 (5 хуков + `planview-derived`, JSX байт-в-байт);
  source-guard'ы и `scripts/check-apk-markers.mjs` переведены на файлы-владельцы без ослабления.
- **F-15** — RU/EN расширен на 7 вынесенных компонентов (`OutsideStep`, `ToolsStep`, `GymProfilesBlock`,
  `PlanDraftInputs`, `SsWhyNodeView`, `PlanWeeksCompareCard`, `PlanWlMeetCard`), `ss-i18n` — 6 тестов; глубокая
  легаси-проза и новые RU-блоки шагов остаются RU-only (честный остаток).
- **PED-12** — добор: убраны проценты в механизмах SARMs/CYP3A4 и интервал HbA1c в `monitoring` инсулина;
  тест-гард расширен на `PHARMA_DETAILS` (AAS/ПКТ) — 35 тестов.
- **PAR-7** — исправлен `movementPattern` у 6 новых id (валидные значения `MovementPattern`), каталог снова в
  компактном однострочном формате (+21 строка).

**`/max`-проход (23.12.2026, 09:00):**
- **F-15** — RU/EN расширен на 50 из 65 не-тестовых UI-файлов (2564 вызова `L()`, словарь 243 ключа): 5 вынесенных
  компонентов, реактивный `SsWhyNodeView`, `Constructor`/`PlanView`/`season-controller`/planview-хуки/wizard,
  22 карточки, `SessionRunner`/`LogProgressCard`/`TaAuditCards`/`PedContextCard`/`PainAdvisoryCard`/
  `TechniqueCard`/`MeetDay`/`ProgramCatalogScreen`. Справочно-данные слои (`params-schema`, `wizard-nav`,
  `StrengthUI` label-maps, `StrengthGlossaryCard`/`CyclesGuideCard`, helpers/engine-строки) — RU (честная граница,
  data/oracle-контракты не менялись).
- **PED-12 (пересмотрено 23.12.2026)** — дозы/схемы остаются: 46 текстов `RECOMMENDATIONS_DB` восстановлены
  дословно + мед-обрамление (показание/Rx/противопоказания/мониторинг/доказательность/источник/дисклеймер, 28 Rx /
  18 справочных); протоколы поддержки и калькулятор получили общий мед-слой (`medical-protocol-meta`,
  `support-medical-meta`, `RxBadge`, `data-medical-note`, `ProtocolMedicalDiscipline`, `data-substance-medical`,
  `MedicalDisclaimer`) без изменения доз/расчётов; 43 теста `pharma-layer-ped12`; `src/data` 42/503.
- **Гейты** — type-check EXIT 0; `test:ta` 333 файла/4232 теста EXIT 0 (после правок ревью); e2e smoke EXIT 0;
  визуальный QA ok (6 скриншотов, overflow 0); verify:apk-design/ci OK; reviewer/verifier PASS; commit+push (см.
  отчёт §9).

**`/max`-проход (23.12.2026, 14:30) — вторая часть мед-формы + клиническая вычитка реестров:**
- **PED-12 (дозы в мед-форме везде)** — `pharma-interactions.engine.ts` (22 алерта, 8 классов, 4 блока курсовых
  рекомендаций), `assistant.engine.ts` (15 Q/A + ctx orals/19-nor), `ped-class-matrix.ts` (13 `freq`, пороги
  `conditional`/`assayWarnings`) вернули дозовые/схемные ориентиры из pre-PED-12 через `appendMedicalFrame`/`mf`
  (показание, Rx/справочно, противопоказания, мониторинг, доказательность, источник, дисклеймер); RIR/TDEE/ГСПГ/EC50
  и опровергнутые PED-12 утверждения (суставы/коллаген, точные T½, EC50-числа) не возвращались; структура/типы/
  триггеры/вопросы/tags сохранены. Тест-контракт `pharma-layer-ped12` (43) — «дозы есть + обязательное мед-обрамление
  + нет выдуманных PMID/URL».
- **Клиническая вычитка реестров** — `docs/SUPPORT-DOSES-CLINICAL-REVIEW-2026-12-23.md`: дозовые числа не менялись;
  исправлены 10 ошибок `CANONICAL_ID_MAP` (`VIT_B12_*`/`VIT_CARNITINE_*`/`VIT_CHROMIUM_*`/`VIT_MENAQ7`), алиасы
  `clomi`/`pharma_clomiphene`/`pharma_enclomiphene` в `support-dosing.ts`, каноническое разрешение id в
  `support-medical-meta.ts`, `prescriptionOnly: true` у 6 Rx-записей `EVIDENCE_DOSAGES` (+3 теста,
  `support-medical-meta.test.ts` — 9); расхождения доз перечислены как «требует клинической проверки».
- **Гейты** — type-check EXIT 0; `src/data` 42/509; связанный набор 6 файлов 197; целевой набор
  support/pharma/interactions/support-plan/UI — 141 файл/1011 тестов passed (посторонний `hub-dose-point.test.tsx`
  падает из-за незакоммиченного WIP в `src/ui/components/PopupXxx.tsx`, в коммит не входит); e2e support-hub OK;
  support-a11y ok/0 findings; verify:apk-design/ci OK; `git diff --check` 0; Prettier clean (кроме `support-meta.ts` —
  не Prettier-clean уже на HEAD, diff 10 строк). По ревью (P2): denylist ошибочных канонов в метаданных, явный Rx по
  составу (`alertIsRx`) и для классов, HOMA-IR — справочно, мягкое согласование диапазонов PRL/каберголина/E2 без
  новых чисел, убраны проценты SHBG/ЛПВП и императивы «снизить/отменить»; `pharma-layer-ped12` — 44 теста,
  `support-medical-meta` — 11. Сводка — отчёт §11, `RESIDUALS-CLOSURE` §10, аудит §2.11/§3/§4.
