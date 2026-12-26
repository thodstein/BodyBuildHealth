# Блок «Риски»: новая 3D-модель и аудит расчётов (2026-12-26)

Продолжение `docs/RISK-BLOCK-3D-AUDIT-2026-12-25.md`. Задача: заменить 3D-модель
на качественную анатомическую (экорше + все органы), затем провести аудит всех
расчётов риска и дублей, исправить подтверждённые баги без ухудшения корректных
значений, добавить регрессионные тесты, довести проверки до зелёного.

## 1. Новая 3D-модель (заменяет `bodybuilder.glb` + `risk-organs-*.glb`)

- Источник: `public/models/open-anatomy-{male,female}.glb` (open-anatomy-3d,
  CC BY 4.0; BodyParts3D / HRA). Слои: кожа, 41 группа мышц, органы (34 муж /
  39 жен).
- Сборка: `scripts/build-risk-organs.mjs` → `public/organs/risk-anatomy-male.glb`
  (6 111 680 Б) и `risk-anatomy-female.glb` (6 685 720 Б), meshopt-сжатие,
  skin + muscles + organs в одном GLB на пол.
- Удалены устаревшие `public/bodybuilder.glb`, `public/organs/risk-organs-*.glb`.
- Сцена `TZRisk3DModel.tsx`: полупрозрачное анатомическое экорше, PBR-материалы
  (clearcoat), PMREM `RoomEnvironment`, студийный свет (hemisphere + тёплый key +
  cyan fill + amber rim + back), кольца-подиум, выноски-кнопки с leader-линиями,
  кнопка «Все органы», панель выбранного органа, темы light/dark/amoled,
  `dispose()`/`forceContextLoss()`/teardown.
- `src/engines/risk-3d-anatomy.ts`: URL паков, `muscleCount: 41`, атрибуция
  open-anatomy/BodyParts3D/HRA/MakeHuman, 6 систем/органов + сводка рисков.
- `e2e/risk-3d-visual.mjs`: 390×844 (dark/light/amoled) и 1440×900 (dark/light),
  проверка canvas/hotspot/панелей/overflow.

## 2. Аудит расчётов риска: подтверждённые баги и исправления

### V7 (орган + матрица)

| # | Баг | Исправление |
|---|-----|-------------|
| V1 | V7 искал `Hct`, `Glucose`, `eGFR`, `Testosterone`…, а склад хранит `HCT`, `GLU`, `EGFR`, `TT`; единицы Hct (%/доля), TT (нг/дл/нмоль/л), а также кириллические единицы бланков/OCR (`нмоль/л`, `мг/дл`, `г/дл`, `мЕд/л`, `пмоль/л`) не приводились | `src/engines/v7-lab-adapter.ts` (канон-коды + единицы + `canonUnit` для кириллицы), используется в `computeV7Matrix` и `buildOrganInput`; `dataQuality` — по уникальным каноническим кодам |
| V2 | Отсутствующий анализ считался значением 0 (`z` от нуля): фантомные гипогликемия, дислипидемия, почечный риск; `|| 0.5`/`|| BPz*0.3` срабатывали на `z=0` | `lastLab()` → `null` при отсутствии, `lastLabZ` нейтрален (0), фолбэки только при реальном отсутствии, `lastLab` берёт последнее по дате |
| V3 | `globalRiskSoft` = сигмоида без центрирования: нулевой риск → 50%, Монте-Карло наследовал пол 50% | `1 − exp(−sum)` (0→0, монотонно, ≤1), веса и калибровка вынесены в `V7_ORGAN_WEIGHTS` / `V7_ORGAN_CALIBRATION` |
| V4 | Вклад препаратов умножался на `androgenicity`; у SERM/AI/ХГЧ/поддержки он 0 → все вклады (включая защитные и побочные) обнулялись | `potency = androgenicity > 0 ? androgenicity : 1`; дубли одного вещества суммируются |
| V5 | Доза в матрице считалась уже мг/нед; в PK — `doseValue * numericFrequency / 7`; строковые `'daily'`/`'2x/wk'` игнорировались | единый `pharma-frequency.weeklyDose` в матрице и PK (`runPKForCourse`) |
| V6 | `getDrugThreshold` не резолвил алиасы; у `halo` ключ системы `cardiovascular` вместо `cardio` | `resolvePedAlias` в `getDrugThreshold`, ключ `cardio`, тест на все системные ключи |
| V7 | `INTER_ORGAN_MATRIX` читалась наоборот (target→source) и использовала `hematologic` вместо organ-ключа `blood` | исправлено направление source→target и маппинг `hematologic→blood` |
| V8 | Монте-Карло считал другой моделью (один день, свои веса/калибровка, `interOrgan`); organ-состояния МК и `dailyOrganStates` были без stazh/калибровки (расхождение с `organSummary` до ~3×); `receptorTS` всегда не-null из-за нулевого combinedConc | МК-сценарий идёт через тот же `runTimeSeriesSimulation` + `globalRiskSoft`, веса/калибровка общие; organ-состояния МК и `dailyOrganStates` (composite/acute/chronic/fibrosis) в той же шкале, что `organSummary`; `receptorTS` только при реальных PK-данных; PK-параметры передаются в МК |
| V9 | Детерминированный режим использовал `Math.random` (шум PK и органов) | PK/органы без random-шума в детерминированном режиме (seed-генератор для PK), шум остался в МК; шум PK починен (`sampleParam(0, cv)` всегда 0) |
| V10 | `legacyResult` смешивал organ-модель и матрицу; `systemBreakdown` перезаписывал 3 системы organ-значениями; penalty не применялся к механизмам; organ/PK в `buildOrganInput`/`runPKForCourse` брали сырой `doseValue` и не резолвили алиасы id | `legacyResult` и `globalRiskRaw/Net` — из одной матрицы (raw без поддержки, net с поддержкой), механизмы масштабируются тем же множителем; `weeklyDose` и `resolvePedAlias` в organ/PK-входе |
| V11 | `computeLabFactorForMech` считал низкий HDL/eGFR «защитой» (отношение value/ULN) | `LOW_IS_BAD_LABS` (HDL, eGFR): ratio = mean/value, тренд инвертирован; последнее значение по дате |
| V12 | `tOverT = 0.5` без курса; `dataQuality` считал дубликаты | `tOverT=0` без недель; уникальные коды |
| V13 | V7 UI: синтетический `Math.sin` вместо реальной динамики; карточка выбранного органа показывала среднее при выбранной неделе; `mcRuns` читался из `settings.system`, а писался в `settings`; механизмы в карточке органа шли с 0-based индексом (сдвиг на 1); мёртвый код (`levelLabel`, `elasticityLevel`, неиспользуемые импорты) | `timeSeriesData` из `dailyOrganStates`/`weeklyOrganData`; карточка/подпись — `effectiveOrganRisk`; запись `settings.system.mcRuns`, optional chaining и `settings ?? {}` в `useV7Risk`; `mechIdx = Number(idx)+1`; мёртвый код удалён |

### TZ / агрегаторы / анализы

| # | Баг | Исправление |
|---|-----|-------------|
| T1 | `risk-engine-tz.ts` (7×7): имена `LAB_MECH_MAP` (`TRIGLYCERIDES`, `TOTAL_TESTOSTERONE`, `HGB`, `GLUCOSE`…) не совпадали с `LAB_REFERENCES`; маркеры без референса давали вечный штраф 1.5×; последнее значение по порядку массива; частота дозы `parseFloat`; `TZ_LOW_IS_BAD` содержал `EGFR` вместо внутреннего `eGFR`; `ensureSupportReductions` мутировал импортированный `SUPPORT_COVERAGE_MAP` и имел пустой `catch` | маппинг на ключи `LAB_REFERENCES`, учитываются только поддержанные маркеры, последнее значение по дате, `weeklyDose`, low-is-bad HDL/`eGFR`, нормализация канон-кодов; своя копия карты поддержки без мутации singleton, ошибка логируется |
| T2 | `calculateAggregatedRisks`: `geom()` уже умножал на 100, а получал проценты 0–100 → overall всегда 100%; отсутствующие источники съедали вес (pharma-only 20% → 7%); нормальные анализы с нулевым значением считались отсутствующими; raw брался из `.net` | передаются доли 0–1, нулевые системы не участвуют в geom, присутствие источников определяется по структуре (нулевые присутствующие учитываются в весе), raw/net разделены |
| T3 | `calculateRiskFromAnalyses(result, labs)`: 10 несмаппенных систем с 0 → геометрическое среднее 0.0004%; без анализов база терялась; `totalRisk` делился на 18 систем (потолок 44.4%); слабый вклад в новую систему снижал overall ниже базы | база сохраняется при отсутствии вкладов; geom только по системам базы/вклада и overall не ниже базы; `totalRisk` по 8 мапящимся системам |
| T4 | Женские гормональные границы не применялись в risk-calculator-v2 (`getLabNorm` возвращал мужской UCUM) | `getLabNorm` для female: PRL `FEMALE_HORMONE_ULN_READ.PRL.high` (37.7), TT high 72.1 нг/дл, E2 30–400 пг/мл, HDL LLN 1.2 |
| T5 | MDSS: `LAB_MAP` в RiskScreen мапил `TT→DHT`, `TSH→Cortisol_night`, `HDL→oxLDL`, не знал канон-коды; сводка передавала `ec50:1.0` и `weeksSinceLab:12`; compliance передавал сырые коды | новый `src/engines/mdss-markers.ts` (канон-коды, единицы, EC50/inverted) для MDSS-вкладки, сводки и compliance; реальный `weeksSinceLab`; missing-маркеры по канон-кодам |
| T6 | `interpretLabs` брал первый попавшийся анализ, а не последний по дате | `findLabPoint` выбирает последнюю дату (независимо от порядка массива) |
| T7 | `risk-verification`: текстовый экспорт печатал «→ норма» для отсутствующих маркеров; `HbA1c` не находился под кодом `HBA1C`; операторы полов `<=`/`>=` расходились с подписями `<`/`>`; `<` не поддерживался | «нет данных» при отсутствии; алиас `HbA1c→HBA1C`; операторы приведены к подписям, добавлен `<` в тип/обработку |
| T8 | `ped-risk-matrix`: подстрока `'stan'` классифицировала `sustanon` и `drostanolone/masteron` как станазолол (hepatic high, winny-компенсация) | `'stan'` матчится только exact-id (алиасы уже сведены к `stan`); masteron/sustanon идут по своим правилам |
| T9 | `female-aas-risk`: `profile.yellow` не использовался (граница 0.66×red), доза == red считалась yellow; `risk.engine`/риск-калькулятор и `ped-risk-matrix` использовали старые доли `maxRatio > 1 / > 0.66` вместо уровней находок; RiskScreen female-слой не передавал форму oral и брал дозу без `weeklyDose`; дефолты динамики 0.8/0.7 и генетика из `settings.genetics` вместо `health.genetics` | классификация `dose >= red` / `dose >= yellow`; `assessPedRisk` эскалирует по `hasRed/hasYellow` и oral-находкам; female-слой передаёт `form` и `weeklyDose`; дефолты 1.0, генетика `health.genetics ?? genetics`; тесты обновлены/добавлены |
| T10 | `weekly-risk-dynamics`: `course.find` терял второй интервал разбитого курса; смыв жёстко 6 недель; дефолты N/T 0.8/0.7; несчитаемые системы в averageRisk = 0 | все интервалы вещества, смыв = 3 T½ (мин. 6 недель), дефолты 1.0, fallback 7/5 для не-ядерных систем |
| T11 | `support-plan/engine.ts`: `comparisonBeforeAfter` для endocrine/musculoskeletal отдавал 0% («полная защита»); пик курса менял проценты органов, но не категорию/K_protect/механизмы | fallback по той же формуле, что `toSystemRisksFromTz`; категория, `k_protect`, `overallCategory`, `k_protect_overall` и механизмы пересчитываются на пике |
| T12 | `risk-engine-tz-spec`: SARMs (мг/сут) шли по шкале AAS (мг/нед, порог 200) → любой SARM получал 1.0 | отдельная шкала SARM (10/20/35 мг/сут → 1.0/1.25/1.5/2.0) |
| T13 | `lab-pharma-correlation`: `HbA1c` сравнивался без учёта регистра | сравнение `toUpperCase()` с обеих сторон |
| T14 | `RiskDetails`: всем механизмам рисовались одинаковые `bd.net × 0.3`, приоритеты 70/50 вместо 75/50; не читались плоские ключи `cardio_1`/`mech.id` | реальный `net` из `mechanismDetail` (вложенный, `sys_mN`, `sys_N`, `mech.id`), без данных — «—», приоритеты 75/50 |
| T18 | `RiskMatrix`: плоский разбор ключей ломал вложенный `toCompatibleResult` и системы с `_` (`neuro_toxicity_m1`); легенда/чипы 20/40/60/80 | нормализация обеих форм `mechanismDetail`, парсинг систем с `_`, легенда/цвета 25/50/75 |
| T15 | MDSS: без анализов подставлялись 7 «консервативных» значений и считался риск по выдумке; compliance при пустых маркерах давал 0.8%; сводный MDSS считался на пустых маркерах | MDSS-вкладка без распознанных маркеров показывает «Нет данных» и не запускает движок; сводный `mdssResult=null`; compliance-эффект не считает без маркеров; текст ожидания различает пустые данные |

Ранее внесённые в рабочем дереве исправления (25–26.12) также в силе:
`m_i`/`E_i` в TZ-spec, женские пороги (включая снапшот), `courseDurationWeeks`
(инклюзивные недели/охват курса), PK-непрерывность и `effDuration`,
floors до старта, `classifyCourseDrug` (8 классов), noData «—»,
`getRiskColor` 25/50/75, weekly start/tail, канон-алиасы `risk-calculator-v2`.

## 3. Новые/обновлённые тесты

- `src/engines/__tests__/v7-audit-fixes.test.ts` — 19 тестов (адаптер, канон,
  низкий HDL/eGFR, androgenicity, weeklyDose, алиасы, ключи систем, нулевой
  globalRiskSoft, пустой профиль, детерминизм, dataQuality, МК, legacyResult,
  межорганная матрица).
- `src/engines/__tests__/risk-audit-fixes-2026-12-26.test.ts` — 26 тестов
  (агрегатор, overload/totalRisk/женские нормы, `stan` vs masteron/sustanon,
  «нет данных»/HbA1c, последнее по дате, TZ канон/доза, границы female AAS).
- `src/engines/__tests__/mdss-markers.test.ts` — 7 тестов (TT/TSH/HDL/канон,
  единицы, MDSS органы).
- `src/engines/__tests__/weekly-risk-dynamics.test.ts` — 4 теста (старт/смыв).
- `src/engines/__tests__/risk-calculator-canon-aliases.test.ts` — 9 тестов.
- `src/core/__tests__/risk-colors.test.ts` — 3 теста (25/50/75).
- Обновлены `female-aas-risk.test.ts`, `female-phase2-risk.test.ts`,
  `risk-verification.test.ts` (границы/операторы, `<`), `RiskDetails.test.tsx`
  (+3 теста: реальный механизм из nested/flat `mechanismDetail` и «—» без данных),
  `MDSSRecalc.test.tsx` (пустые анализы → «Нет данных», затем пересчёт с анализами),
  `V7OrganMechanisms.test.tsx` (механизмы органа без сдвига на 1),
  `RiskMatrix.test.tsx` (nested/flat mechanismDetail без NaN).

## 4. Проверки (26.12.2026)

| Проверка | Результат |
|---|---|
| `npm run type-check` (`tsgo --noEmit`) | exit 0 |
| `npm run type-check:tests` | наши файлы — 0 ошибок; repo-wide exit 1 из-за чужих WIP-тестов `arm-variants.test.ts` / `arm-top-tier-residuals-2026-12-26.test.tsx` (не наши файлы) |
| vitest, движковые риск-тесты (57 файлов, single-fork) | `Test Files 57 passed (57)`, `Tests 937 passed (937)` |
| vitest, UI риск-тесты (54 файла, single-fork) | `Test Files 54 passed (54)`, `Tests 293 passed (293)` |
| `npm run verify:apk-design` | `[check-apk-markers] OK: all APK design markers in place.` |
| `npm run verify:apk-ci` | `[check-apk-workflow] OK: гейты по env, пути keystore совпадают с gradle.` |
| `npm run build` (vite build, exit 0) | `✓ built in 1m 20s`, `PWA ... precache 362 entries (94796.60 KiB)` |
| `node e2e/risk-3d-visual.mjs` | `OK: risk 3D visual QA passed` (390×844 dark/light/amoled, 1440×900 dark/light; organs=6 hotspots=6 rows=6; stageColors 189–213) — preview свежей сборки; dev-режим тоже прогнан |
| `npx prettier --check` (новые файлы) | `All matched files use Prettier code style!` |
| `git diff --check` по нашим файлам | чисто |

Скриншоты визуального QA: `C:\Users\thods\AppData\Local\Temp\risk-3d-visual-yEAXY3` (финальный preview; dev: `risk-3d-visual-eJmnen`).

## 5. Остаточные риски / не исправлено осознанно

- **Клинические пороги без источника не менялись**: расхождения `LAB_TIERS` vs
  `lab-norms` vs TZ/verification (LDL, общий тестостерон, женские E2 150/220/400 vs
  400/800, ALP, HbA1c, PRL 25 vs 37.7 нг/мл, граница oxandrolone и т.п.) — это
  внутренние противоречия между поверхностями, требующие решения владельца/врача.
  Исправлены только операторы/подписи, единицы, маппинг кодов и явные баги.
- **`DRUG_THRESHOLDS_V7`**: 15 id `PHARMA_DB` без записи (hgh, clenbuterol, t3, t4,
  semaglutide, tirzepatide, sustanon, test_susp, trest_*, dhb-варианты,
  methenolone_acetate) — их вклад в матрицу V7 равен 0; пороги «по памяти» не
  добавлялись.
- **V7 Монте-Карло** считает organ time-series метрику (доли процента), а
  headline Raw/Net — механизм-матрицу (проценты); шкалы разные, переключатель МК
  влияет на organ-карточки. Нужно продуктовое решение о единой метрике.
- **Несколько TZ-движков**: `risk-engine-tz.ts` (7×7, headline `pharmaRisk` при
  отсутствии моста поддержки), `risk-engine-tz-spec.ts` (6×28), пик моста
  поддержки. Полное сведение к одной модели — архитектурная задача.
- **Не тронуты UI-дубли**: TZ-карточка `LabsScreen.tsx` (один препарат/свои
  эвристики), legacy `risk-calculator.engine.ts` / `risk-assessor.engine.ts`
  против `MASTER_DB` (RiskDetails/RiskMatrix/MDSS-подстановка консервативных
  анализов исправлены 26.12).
- **`analyzeWithCompliance` напрямую** с пустым списком маркеров всё ещё вернёт
  0.8% (UI такой вызов теперь блокирует); контракт движка без потребителя не
  менялся.
- **`labs-penalty.engine.ts`**: phase mismatch/throw при отсутствии `phase`
  (в production не подключён); `risk-bridge.ts` TTL 24 ч vs комментарий 1 ч;
  `ped-risk-matrix` молча пропускает неизвестные PED (без `riskStatus`);
  `support-plan/engine.ts` при ошибке таймлайна оставляет пустой `catch`.
- **`female-aas-risk`**: `maxRatio`/`oralMaxRatio` остаются конечными (0) при
  противопоказании (Infinity не вводилось — ломает `.toFixed` и эскалации).
- Полный `npm test`/`test:bb` (340+ файлов, >590 с) не гонялся — прогнаны
  целевые риск-наборы (57 движковых + 54 UI файла); остальные чужие WIP-изменения
  (mdss-api deletions, mediapipe, arm/combat/biomechanics) не трогались.
- `e2e/risk-3d-visual.mjs`: в dev-режиме при перезагрузке страницы (HMR/чужая
  правка) одиночный клик вкладки мог упасть по таймауту — добавлен ретрай
  навигации к «3D модель»; в preview (`dist/index.html`) стабильно.
