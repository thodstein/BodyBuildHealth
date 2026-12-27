# Блок «Риски»: новая 3D-модель и аудит расчётов (2026-12-26)

> **27.12.2026:** продолжение — закрытие остатков по рискам, лабораториям и
> поддержке: `docs/LABS-RISK-AUDIT-2026-12-27.md`.

Продолжение `docs/RISK-BLOCK-3D-AUDIT-2026-12-25.md`. Задача: заменить 3D-модель
на качественную анатомическую (экорше + все органы), затем провести аудит всех
расчётов риска и дублей, исправить подтверждённые баги без ухудшения корректных
значений, добавить регрессионные тесты, довести проверки до зелёного.

## 1. Новая 3D-модель (заменяет `bodybuilder.glb` + `risk-organs-*.glb`)

- Источник: `public/models/open-anatomy-{male,female}.glb` (open-anatomy-3d,
  CC BY 4.0; BodyParts3D / HRA). Слои v2: кожа, скелет (28 костей), 41 группа мышц,
  органы (34 муж / 39 жен, включая мозг).
- Сборка: `scripts/build-risk-organs.mjs` → `public/organs/risk-anatomy-male.glb`
  (7 079 912 Б) и `risk-anatomy-female.glb` (7 644 932 Б), meshopt-сжатие,
  skin + skeleton + muscles + organs в одном GLB на пол (v2, 26.12 21:45).
- Удалены устаревшие `public/bodybuilder.glb`, `public/organs/risk-organs-*.glb`.
- Сцена `TZRisk3DModel.tsx` (v2): градиентный фон-сцена, PBR/студийные материалы
  (экорше-мышцы тёплыми оттенками, индивидуальные цвета органов, кость ivory),
  PMREM `RoomEnvironment`, студийный свет (hemi + тёплый key + cyan fill + amber
  rim + back), кольца-подиум; слои «Органы (рентген) · Мышцы (экорше) · Скелет»,
  ракурсы 3/4/спереди/сбоку/сзади, зум/сброс, выноски-кнопки с названием органа,
  % риска и лидер-линией к конкретному органу-якорю, бейдж «N орг. · 41 мышца»,
  кнопка «Все органы», панель выбранного органа, темы light/dark/amoled,
  `dispose()` (включая фоновую CanvasTexture)/`forceContextLoss()`/teardown,
  рендер по требованию без rAF-цикла.
- `src/engines/risk-3d-anatomy.ts`: URL паков, `skeletonCount: 28`,
  `muscleCount: 41`, `SYSTEM_ANCHOR_KEYS` (якорь выноски — конкретный орган,
  а не центр коробки системы), `systemHotspotLabel`, атрибуция
  open-anatomy/BodyParts3D/HRA/MakeHuman, 6 систем/органов + сводка рисков.
- `e2e/risk-3d-visual.mjs`: 390×844 (dark/light/amoled) и 1440×900 (dark/light),
  проверка canvas/hotspot/панелей/overflow + слои «Мышцы»/«Скелет», 4 ракурса,
  зум/сброс, именные подписи выносок, бейдж модели; скриншоты слоёв/ракурсов.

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

- **Клинические пороги без источника не менялись**: намеренный долг `LAB_TIERS` vs
  `lab-norms` (35 пар, `lab-tier-catalog-debt.test.ts`) и расхождения вроде ALP,
  HbA1c, границы оксандролона остаются. В медицинском проходе 26.12 сведены
  женский E2 (`FEMALE_E2_STEPS` 400/800/800 из `FEMALE_HORMONE_ULN.E2`, вместо
  150/220/400), женский PRL в `lab-pharma` (37.7 вместо 25) и якоря верификации
  LDL ≥ 3.4 / PRL > 25 - см. §6.
- **`DRUG_THRESHOLDS_V7`**: `sustanon` и `test_susp` добавлены с профилем
  тестостерона (DRUG_DB: «профиль механизмов = тестостерон»). Остальные 13 id
  `PHARMA_DB` без порогов (trest_acet, trest_enan, dhb, dhb_acetate,
  dhb_propionate, dhb_cyp, methenolone_acetate, semaglutide, tirzepatide, hgh,
  clenbuterol, t3, t4) порогов «по памяти» не получили, но больше не дают тихий
  ноль: они попадают в `MatrixResult.unmodeledDrugs` / `V7RiskResult.unmodeledDrugs`,
  `V7RiskDisplay` показывает баннер «Не учтено в модели V7».
- **V7 Монте-Карло** считает organ time-series метрику (доли процента), а
  headline Raw/Net — механизм-матрицу (проценты); шкалы разные, переключатель МК
  влияет на organ-карточки. Нужно продуктовое решение о единой метрике.
- **Несколько TZ-движков**: `risk-engine-tz.ts` (7×7, headline `pharmaRisk` при
  отсутствии моста поддержки), `risk-engine-tz-spec.ts` (6×28), пик моста
  поддержки. Полное сведение к одной модели — архитектурная задача.
- **UI-дубли**: TZ-карточка `LabsScreen.tsx` исправлена в §7 (все препараты курса
  через `courseToTzDrugs` + `buildTzInputCore`); legacy
  `risk-calculator.engine.ts` / `risk-assessor.engine.ts` против `MASTER_DB`
  остаются историческими ветками (RiskDetails/RiskMatrix/MDSS-подстановка
  консервативных анализов исправлены 26.12).
- **`analyzeWithCompliance`**: пустые/неузнанные маркеры и некорректные даты теперь
  возвращают `insufficientData: true`, `probabilityPercent: 0` и статус
  «Недостаточно данных…» (без сигмоиды и NaN); `ComplianceDisplay` показывает
  «Нет данных» / «—» вместо 0.8% и NaN - см. §6.
- **`labs-penalty.engine.ts`** / **`ped-risk-matrix`** / **`risk-bridge.ts`**:
  `resolvePhaseKey('fertility')='fertility'` и безопасное сопоставление фаз,
  `ped-risk-matrix` отдаёт `unmodeled` + `riskStatus`, комментарий TTL моста
  исправлен на 24 ч. В `labs-penalty.engine.ts` `missingDiagnostics` по-прежнему
  `[]` (движок не подключён в production); `support-plan/engine.ts` при ошибке
  таймлайна оставляет пустой `catch`.
- **`female-aas-risk`**: `maxRatio`/`oralMaxRatio` остаются конечными (0) при
  противопоказании (Infinity не вводилось — ломает `.toFixed` и эскалации).
- Полный `npm test`/`test:bb` (340+ файлов, >590 с) не гонялся — прогнаны
  целевые риск-наборы (57 движковых + 54 UI файла); остальные чужие WIP-изменения
  (mdss-api deletions, mediapipe, arm/combat/biomechanics) не трогались.
- `e2e/risk-3d-visual.mjs`: в dev-режиме при перезагрузке страницы (HMR/чужая
  правка) одиночный клик вкладки мог упасть по таймауту — добавлен ретрай
  навигации к «3D модель»; в preview (`dist/index.html`) стабильно.

## 6. Медицинская доработка (26.12.2026, после аудита)

- **Направление механизмов `interpretLabs`** (`lab-analysis.engine.ts`): высокий и
  низкий маркер больше не дают один механизм. Низкий TT — дефицит андрогенов,
  высокий — избыток; низкий E2 — дефицит эстрогенов, высокий — ароматизация;
  низкий GLU — гипогликемия (не инсулинорезистентность); высокий LH/FSH у мужчины —
  первичный гипогонадизм, у женщины высокий не трактуется; низкий HDL —
  дислипидемия, высокий — нет; ALT/AST/креатинин/мочевина/ЛПНП/ТГ/АпоB/СРБ/
  гомоцистеин трактуются только при превышении; HGB/HCT/RBC низкие — анемия,
  высокие — гипервязкость; ферритин низкий — дефицит железа, высокий — перегрузка;
  TSH/Т3/Т4 — гипо- и гипер- ветви; низкий PRL не трактуется. Пороги/статусы не
  менялись. Тесты: новый `lab-analysis-direction.test.ts` (23), обновлены
  `lab-analysis-sex.test.ts` (мужской высокий LH → `PRIMARY_HYPOGONADISM`) и
  `lab-unit-at-read.test.ts` (низкие креатинин/PRL не трактуются).
- **Женский E2/PRL из одного канона**: `FEMALE_E2_STEPS = [400, 800, 800]` выведен
  из `FEMALE_HORMONE_ULN.E2` и используется в `risk-engine-tz-spec` (rep4) и
  `risk-verification` вместо 150/220/400; `thresholdText` схлопывает совпавший
  порог. `lab-pharma-correlation` больше не держит локальные литералы
  (`FEMALE_LAB_ULN`: PRL 25, TT 173, HCT 48, HGB 150, RBC 5.2): значения из
  `FEMALE_HORMONE_ULN*`/`FEMALE_LAB_BOUNDS`, низ E2 — 30, HDL LLN — 1.2
  (`getLabNorm('HDL','female')`); женские TT/FT/HGB: верх TT 72.1 нг/дл и низ 8.7,
  FT 5.45/0, HGB LLN 120 — норма женщины TT 50/HGB 125 больше не «низко», текст
  вирилизации — при TT > 173. Тесты:
  `female-hormone-single-source.test.ts` (16), обновлены `female-phase2-risk.test.ts`
  (PRL 30 — норма для женщины, 45 — высокий) и `risk-verification.test.ts`
  (LDL 4.9 пересекает оба якоря 4.9 и 3.4).
- **Якоря верификации**: добавлены LDL ≥ 3.4 (25) и PRL > 25 (25) — как в
  `clinicalFloorsForLabs`; намеренные отличия «пересечённые пороги vs категории»
  (UACR A2/A3, ALT/AST по-аналитно, LH/FSH) оставлены с комментариями.
  Женские PRL-якоря — из канона `FEMALE_HORMONE_ULN_READ.PRL` (37.7 / 70.8 нг/мл)
  в верификации и `clinicalFloorsForLabs`: PRL 30 у женщины — норма без floor,
  у мужчины — floor 25. `RiskVerificationList` печатает `floorLabel(f, sex)`, а
  не мужскую подпись.
- **V7 unmodeled**: `sustanon`, `test_susp` получили профиль тестостерона;
  остальные 13 id `PHARMA_DB` без порогов попадают в `MatrixResult.unmodeledDrugs`
  и `V7RiskResult.unmodeledDrugs` (канонические id, уникально), а баннер
  `V7UnmodeledBanner` «Не учтено в модели V7» выводят `V7RiskDisplay`, лендинг
  Монте-Карло и сводка «Другие методы расчёта» в `RiskScreen`. Тесты:
  `v7-unmodeled-drugs.test.ts` (6), `V7UnmodeledBanner.test.tsx` (3).
- **Комплаенс / PED / штрафы**: `analyzeWithCompliance` при пустых/неузнанных
  маркерах, нечисловых/пустых (`''`, `null`, bool) value/ec50 и некорректных датах →
  `insufficientData: true`, `probabilityPercent: 0`, без NaN; имя маркера
  триммится; `CLINICAL_DB_REF` дополнен `ghigf`/`skin` и маркерами MDSS
  (IGF-1/Zinc/BDNF/P1NP/`T3_Free`/`T4_Free`), чтобы они не считались
  «неизвестными». `ComplianceDisplay` валидирует даты тем же строгим
  `parseComplianceDate` (перекат `2026-02-30` — невалидно), выбирает свежую
  валидную дату среди битых; без анализов — «Нет данных: добавьте анализы» (не
  синтетический «Критический»), при битой дате — «Нет данных» / «—» / статус
  `unknown`. `ped-risk-matrix` отдаёт `unmodeled` и `riskStatus`
  (ok/partial/no_data). `labs-penalty` — `resolvePhaseKey('fertility')='fertility'`,
  синонимы фаз и защита от отсутствующей `phase`; в `REQUIRED_LABS_PER_PHASE`
  добавлен `fertility` (гормональная часть `FERTILITY_MARKERS`: INHB, AMH, LH,
  FSH, TT, FT, E2, PRL, SHBG, PROG) — недели 0/12 расписания и штраф не пустые;
  `labs-overdue` резолвит `fertility`, `LabsSchedule` подписан; для фазы сохранено
  baseline-окно свежести. Неизвестная фаза без списка падает в baseline.
  `risk-bridge` комментарий TTL приведён к 24 ч. Тесты: `compliance-nodata.test.ts`
  (7), `ped-unmodeled.test.ts` (6), `labs-penalty-phase.test.ts` (8),
  `ComplianceRecalc.test.tsx` (5).
- **Единицы**: `labs-mapping` пересчёты B12/фолат/ДГЭА-С переведены на константы
  `B12_PG_TO_PMOL`, `FOLATE_NG_TO_NMOL`, `DHEAS_UMOL_TO_UG_DL` (36.84 → 36.9);
  тест B12 400 pmol/L → 542.2 pg/mL (по точной молярной массе).

Проверки медицинского прохода (26.12.2026):
- движковые риск-наборы (single-fork): после правок ревью 45 файлов / 1078
  тестов — passed (ранее в этом проходе также 37 / 692 и 66 / 1387);
- UI-наборы RiskScreen / V7 / Compliance / лабораторий: после правок ревью
  33 файла / 175 тестов — passed (ранее 40 файлов / 208);
- `npm run verify:apk-design` — `OK: all APK design markers in place.`;
  `npm run verify:apk-ci` — `OK: гейты по env, пути keystore совпадают с gradle.`;
- `npm run type-check` (`tsgo --noEmit`) — exit 0 (0 ошибок), в т.ч. после
  правок ревью;
- `npx prettier --check` новых тестов — `All matched files use Prettier code style!`;
  `git diff --check` по нашим файлам — чисто.

## 7. 3D-модель v2 и закрытие остатков (26.12.2026, 21:45)

- **GLB-паки v2**: `scripts/build-risk-organs.mjs` сохраняет ещё и `skeleton`
  (28 костей), паки пересобраны: `risk-anatomy-male.glb` 7 079 912 Б,
  `risk-anatomy-female.glb` 7 644 932 Б (skin=1, skeleton=28, muscles=41,
  organs=34/39). Прирост слоя скелета +0,96 МБ на пол (~1,9 МБ в precache, паки
  остаются < 8 МиБ — держит тест `risk-3d-anatomy.test.ts`).
  `ORGAN_PACKS` получил `skeletonCount: 28`; тесты
  `risk-3d-anatomy.test.ts` держат слои/размеры/якоря/подписи.
- **Сцена `TZRisk3DModel.tsx` (v2)**: градиентный фон-сцена вместо плоского,
  HQ-палитра (экорше-мышцы #9b4a3f-оттенки, индивидуальные цвета органов из
  `ORGAN_COLORS`, кость ivory), студийный свет как у HQ-анатомии, камера 3/4 по
  умолчанию; слои «Органы · Мышцы · Скелет»; ракурсы 3/4/спереди/сбоку/сзади;
  зум/сброс; выноски с названием органа + % риска + лидер-линией к органу-якорю
  (`SYSTEM_ANCHOR_KEYS`), бейдж «34/39 орг. · 41 мышца», выбранный callout,
  панель механизмов, темы light/dark/amoled. `render()` больше не вызывает
  `controls.update()` (был бы рекурсивный `change` → render → update), поэтому
  клики ракурсов/зума и OrbitControls работают без переполнения стека.
- **Аудит риска — остатки**: `LabsScreen` TZ-карточка больше не берёт только
  `course[0]` с суммой доз всех препаратов: новый общий резолвер
  `src/engines/risk-course-drug.ts` (`classifyCourseDrug`, `courseToTzDrugs`,
  `readSupportIds`, `courseProfileModifiers`) + `buildTzInputCore` передают в
  `calculateTzSpecRisk` полный список `drugs` с дозами/неделями; `RiskSpecMethod`
  использует тот же резолвер (реэкспорт `classifyCourseDrug` для теста
  `ClassifyCourseDrug`). По итогам ревью дозакрыто:
  - `courseToTzDrugs` склеивает разбитый курс и дубли строк одного вещества
    (окно `[min start; max end]`, доза — максимальная), иначе движок суммировал
    вклад дважды и поднимал `combinations`; `RiskSpecMethod` переведён на тот же
    хелпер;
  - `LabsScreen` читает поддержку через `readSupportIds()` (вещества + процедуры,
    обновление по `storage`/`focus`, как в «Рисках») и передаёт
    `courseProfileModifiers(prof)` (training/nutrition/genetics) — цифры карточки
    анализов и вкладки «Риски» совпадают; длительность курса считается по
    валидным дозам;
  - при `riskStatus === 'no_data'` карточка больше не печатает «0% → 0%» и
    зелёные полосы органов — только красный баннер (как в «Рисках»/3D).
  В `risk-engine-v7-organs.ts` комментарий «placeholder age» заменён честной
  границей: возраст не входит в V7RiskInput и его z-шкалы нет в источнике,
  поэтому вклад M4 не выдумывается (0).
- **3D-сцена — ревью-правки**: выноска выбранного органа размещается через
  `placeCallout` (зажим по краям сцены, переворот под якорь у верхней грани —
  мозг/CNS больше не обрезается `overflow:hidden`, скрытие при якоре вне сцены);
  `RoomEnvironment`/`PMREMGenerator` освобождаются в `finally`, а исходные
  материалы GLB, заменённые нашими, копятся и `dispose()`-ятся в teardown.
- **Тесты**: `risk-course-drug.test.ts` (7: классификация, пропуск нулевых доз,
  слияние разбитого курса/дублей, мульти-курс даёт больший риск, поддержка-
  процедуры, модификаторы профиля, guard исходника LabsScreen),
  `risk-3d-model-config.test.ts` (3: ракурсы и полярные углы в пределах
  OrbitControls, слои/прозрачность, `placeCallout` у краёв/вне сцены),
  `risk-3d-anatomy.test.ts` (7: + skeleton 28, якоря, подписи, meshopt ext),
  `e2e/risk-3d-visual.mjs` расширен проверками слоёв/ракурсов/зума/именных
  выносок и границ выноски при выборе сердца/печени/мозга; прогнан dev и
  preview.
- **Проверки**: `npm run type-check` — exit 0 (0 ошибок); движковые риск-наборы
  35 файлов / 530 тестов — passed; UI RiskScreen/лаборатории 35 файлов /
  179 тестов — passed; независимый verifier: 8 файлов / 75 тестов — passed,
  GLB-счётчики (skin=1, skeleton=28, muscles=41, organs=34/39) подтверждены;
  после правок ревью: 5 файлов / 31 тест (3D-тесты и `ClassifyCourseDrug`) и
  12 файлов / 109 тестов (риск/лаборатории) — passed;
  `npm run verify:apk-design` — OK; `verify:apk-ci` — OK;
  прямой `vite build` — exit 0 (`precache 363 entries (95251 KiB)`);
  `node e2e/risk-3d-visual.mjs` (preview dist) — `OK: risk 3D visual QA passed`
  (390×844 dark/light/amoled + 1440×900 dark/light, слои muscles/skeleton/organs,
  ракурсы, зум, выноски сердца/печени/мозга в границах сцены; скриншоты
  `%TEMP%/risk3d-preview-final3`).
  `LabsScreen.tsx`/`RiskSpecMethod.tsx` уже не были Prettier-clean в HEAD, поэтому
  в них точечные правки без переформатирования; новые файлы и `TZRisk3DModel.tsx`
  — `prettier --check` clean; `git diff --check` по нашим файлам — чисто.
