# Аудит и закрытие остатков: риски, лаборатории, поддержка (2026-12-27)

Продолжение `docs/RISK-AUDIT-2026-12-26.md` и `docs/LAB-NORMS-SINGLE-SOURCE.md`.
Задача `/max` (27.12.2026, 10:00): пройти по нашим зонам (риски/3D, лаборатории,
поддержка, лабораторные/риск-движки), найти открытые дефекты и остатки, закрыть
их без выдуманных медицинских чисел (только канон репозитория и существующие
константы), с регрессионными тестами и проверками до зелёного.

Метод: три read-only аудита (риск-движки; лаборатории/поддержка; Risk UI/3D) дали
~40 находок с `file:line` и сценариями; затем 7 воркеров на непересекающихся
файлах + ручные фиксы лида. Чужие WIP-файлы других сессий (планировщики,
биомеханика, ARM/Exercise Lab, медиа упражнений) не трогались.

## 1. P1 — исправлено

| # | Дефект | Исправление |
|---|--------|-------------|
| P1-1 | **Снапшот калькулятора принимался при пустом курсе**: при `course = []` `sig` был `undefined`, а `readCalcSnapshot` отвергал только при несовпадении двух непустых подписей → удалённый курс/холодный старт до загрузки IndexedDB показывали риск старого состава до 24 ч. Плюс подпись в «Рисках» считалась по сырому `doseValue` всего курса, а Calc.mapper подписывает `state.pharma.aas` (`doseMgWeek = доза × частота`, только AAS/EXTRA) — при частоте > 1 или GLP-1 снапшот не принимался никогда; `useEffect` подписок замыкался на первый `course = []`. | `tz-snapshot.ts`: `expectedSig === undefined` — API без проверки; строка (включая `''`) — строгая проверка (подписанный обязан совпасть, старый без `sig` при пустом курсе отвергается). `RiskSpecMethod.tsx`: подпись через `deriveCourseLinkPatch(course).aas` (как Calc.mapper), `courseRef` + перезагрузка снапшота при смене `course` (`useEffect` deps `[course]` + немедленный `reload()`). Тесты: `tz-snapshot.test.ts` (+3), `TzSnapshotRefresh.test.tsx` (+2: пустой курс, подпись с частотой), обновлены `risk-spec-honesty.test.tsx`. |
| P1-2 | **TZ-карточка `LabsScreen` читала сырые значения без пересчёта единиц**: TT 600 нг/дл трактовалось как 600 нмоль/л, карточка расходилась с «Рисками» и верификацией. Также чипы обязательных анализов умножали на легаси `info.coeff` (HGB ×10 → нормальный 150 г/л показывался как `↑`), фаза профиля `course` уходила в `analyzeLabDrugCorrelation` без маппинга (`on_cycle`/`pct`), вердикты отчёта/CSV хранились `Map<code>` и нормальная запись перезаписывала отклонение того же кода. | `LabsScreen.tsx`: `tzLabValues = canonicalLabValues(readFlatLabs(currentLabs).values)`; чипы — через `computeMarkerDeviations([latest], sex)` (единицы, границы, `boundProvesSide`, `?` для недоказуемых), без `info.coeff`; `PROFILE_PHASE_TO_LABS_PHASE[profilePhase]` для корреляции; новый `computeLabReportVerdicts()` (вердикт по каждой записи, копия/CSV/архив по индексу); `getNoLabsSystems()` — стабильный кэш по строке склада (2-секундный опрос больше не перерисовывает экран). Тесты: `labs-canonical-units-verdicts.test.tsx` (16). |
| P1-3 | **`hydrateState` терял единицы анализов профиля**: `labs.summary` (`{value, unit}`) превращался в `String(value)` без единицы → TT 600 нг/дл читался движком поддержки/риска как 600 нмоль/л. | `support-plan/engine.ts`: адаптер собирает `{code, value, unit}` и приводит через `readFlatLabs`; канонические единицы пишутся в `fullPanel.units.panelBiochem` (`labSliceToValues` больше не угадывает по величине). Тест в `support-plan-defects-2026-12-27.test.ts`. |
| P1-4 | **`risk-calculator.engine.calculateRiskScore` (HealthDiary → `pharmaRisk`) всегда давал 0/скоринг 100**: читал `MASTER_DB.substances` (10 БАДов с UPPER-id), ни один ААС не находился; лабораторная ветка сравнивала с `value > 100`. | `risk-calculator.engine.ts`: канонический `PHARMA_DB` через `resolvePedAlias` — `linkedRisks` (`up`/`both`, strength×10) → `organLoad`, `targetSystems` → структурная экспозиция `+1` в `systemLoad`, тексты `risks` → `flags`; неизвестный id — явный флаг и консервативные +10 (не «здоровые 100»); анализы — канон-код + единица через `mapToUcumCode`/`normalizeLabMeasurement` и `UCUM_MAP` uln/lln (эвристика `>100` удалена). Формат возврата сохранён. Тесты: `risk-calculator-legacy-score.test.ts` (4). |

## 2. P2 — исправлено

- **Поддержка/риски — паритет источников**: `CalculatorResult.procedures` (id процедур
  `erythrocytapheresis`/`phlebotomy` из `PROCEDURE_DB`) теперь возвращается движком и
  пишется `SupportScreen` в `he_support_risk.procedures` (как Calc.mapper) →
  `readSupportIds()` в «Рисках» и TZ-карточке анализов видит процедуры; контракт
  `support-risk-contract.test.ts` дополнен полем `procedures`, новый
  `support-risk-procedures.test.ts` (3). Error-фолбэки `calculateSupportTZ` /
  `runSupportUnified` / `SupportScreen` больше не подставляют выдуманные 50%/35% —
  `riskStatus: 'no_data'`, нули и причина в `contraindicationAlerts`/`error`.
- **`courseProfileModifiers` читал несуществующие поля профиля** (`lifestyle.workoutsPerWeek`,
  `nutrition.proteinGPerKg`, булев `omega3` → всегда 0.5 г → скрытый +5% всем;
  `settings.genetics` вместо `health.genetics`) → читает канон `UnifiedSettings`
  (`training.daysPerWeek/minutesPerSession`, `nutrition.proteinPerKg/fiberG/omega3G/sodiumG/potassiumG`,
  `lifestyle.dailyWaterLiters`) с фолбэком на легаси-ключи; новый `profileGeneticsToTz`
  (COMT `Met/Met`→`slow`, MTHFR `TT`→`c677t`, AGTR1 `CC`→`high`, NOS3 `TT`→`low`,
  ESR1 `PvuII+`→`high` — верхние ступени канонических таблиц; SRD5A2 не мапится —
  V7 и TZ трактуют его разнонаправленно). Тесты `risk-course-drug.test.ts` обновлены
  на реальную схему.
- **`buildTzInput` терял разбитый курс/дубли** (оставлял первую строку) →
  склейка как в `courseToTzDrugs` (доза max, старт min, конец max; открытый конец
  поглощает явный). Тест в `support-plan-defects-2026-12-27.test.ts`.
- **Женский порог пролактина в гейте каберголина** (`support-plan/engine.ts`) — был
  литерал 30 вместо канона `FEMALE_HORMONE_ULN_READ.PRL.high` (37.7 нг/мл); мужской
  гейт 25 сохранён.
- **Лабораторные движки**: `lab-pharma-correlation` — пересчёт из `lab.unit` в
  `meta.prefUnit` через `readLabInUnit` (несопоставимые единицы пропускаются),
  `boundProvesSide`, канонические фазы (`course`→`on_cycle`, `bridge`/`post_pct`/
  `fertility` с фильтром активных недель), алиасы препаратов; `lab-diary.engine` —
  регистронезависимый/канонический поиск нормы (`HbA1c`→`HBA1C`), пересчёт в
  единицу нормы, честный `inRange: undefined` при несопоставимой единице, валидная
  пара `refLow<refHigh` главнее каталога; `labs-overdue` — чтение панели через
  `labValuesForEngine`/`canonicalLabValues` (HCT/Hemoglobin/Total T/…, `<5`, `5,2`),
  `baseline` больше не падает в `on_cycle`; `lab-analysis.engine` — `PROGESTERONE`/
  `PROG` целевая единица `ng/mL` (`flatLabUnit`), 10 нмоль/л = 3.14 нг/мл → `low`;
  `labs-schedule.engine` — `resolvePedAlias` + `anadrol`/`superdrol` (oral 17α) и
  `sustanon`/`test_susp` (testosterone triggers); `UnifiedLabPanel` — pH спермограммы
  по обеим границам 7.2–8.0 (`parseSpermRange`). Тесты:
  `lab-engines-audit-2026-12-27.test.ts` (16), `unified-lab-panel-sperm-ph.test.tsx` (10).
- **`clinical-analyzer.engine`**: сводка считала только `alertLevel ≥ 2` и писала
  «Все показатели в норме» при жёлтой зоне (20–50%) → считает `alertLevel === 1` и
  нечитаемые маркеры, честный текст; `normalizeCompoundName` — сначала
  `resolvePedAlias` + явная таблица канонических id (`trena`/`turinabol` больше не
  `trenbolone`; `sustanon`/`test_susp` → тестостерон; `winny`/`winstrol`,
  `anadrol`, `superdrol`, `prim_enan` явно). Тесты `clinical-analyzer-regressions.test.ts` (7).
- **V7**: `C_GH`/`GHSR_eff`/`Proteinz`/`Neurotox_chem` больше не заглушки-нули
  (`C_GH` из GH/IGF/MGF-классов тем же `weeklyDose/ec50`-масштабом, `GHSR_eff` из
  GH-оси, `STAT` из `C_GH`, `Proteinz = (proteinPerKg−2.0)/0.4` — половина
  канонического диапазона 1.6–2.4 г/кг, `Neurotox_chem` входит в neurotox M1);
  рецепторы при наличии PK считаются по-препаратно (PD-взвешивание `AR_affinity`,
  `aromatization`, `hct_impact`, `IGF1R`, GHSR только для GH-оси; нулевые аффинности
  ничего не активируют); `normalizeV7Course` склеивает разбитый курс/дубли до
  матрицы/PK/органов; `useV7Risk` — стабильный ключ `noLabSystems` вместо свежего
  массива в deps. Тесты: `v7-organ-wiring.test.ts`, `useV7Risk-stable-deps.test.tsx`
  (+ существующие 10 файлов/70 тестов).
- **Risk UI**: 2-секундный опрос `RiskScreen` сравнивает значения перед `setState`
  (вместе с кэшем `getNoLabsSystems` перерисовка исчезла); генетика профиля —
  единый `readProfileGenetics` (`health.genetics ?? genetics`) в сводке, MDSS,
  Compliance, Clinical; `Section` в `RiskOverview` вынесен на уровень модуля (секции
  не размонтируются каждые 2 с); `TzRiskCard` — заголовки органов `<button
  aria-expanded>` ≥44px, формула `RSS (√Σp²)` вместо `union`, полоса риска цветом
  шкалы 25/50/75; мёртвый блок «препараты» в `RiskDetails` (несуществующее поле
  `PHARMA_DB.systems`) удалён; MDSS-копия без обещания «консервативных значений»;
  сброс `calcPage/basicPage/mcPage` при входе в «Другие методы» и возврате в обзор.
- **Лабораторные экраны результатов**: `LabsResults.tsx`/`LabsOverview.tsx`
  `getLabStatus` пересчитывает значение из `lab.unit` в единицу коридора/нормы
  (`readLabInUnit`/`normalizeLabMeasurement`/`sameLabUnit`), при несопоставимой или
  нечитаемой единице — честный `unknown` (без ложных «высоко/низко»), знак границы
  сохраняется; `LabCompareLabel.tsx` красит по каноническому направлению маркера
  (`getMarkerMap(...).higherIsWorse` из `lab-marker-map`): для низко-плохих
  (HDL, СКФ, тестостерон) ↓ — предупреждение, ↑ — не красный; `LabsScreen` сравнивает
  OCR-значение с ПОСЛЕДНЕЙ записью того же кода (не первой попавшейся) и в одной
  единице (пересчёт в канон перед сравнением). Тесты:
  `labs-unit-normalized-status.test.tsx` (18).

## 3. P3 / прочее — исправлено

- `mdss-markers`: добавлены `ALP`, `BIL`/`BILIRUBIN`→`Bilirubin_Total`, `DBIL`,
  `BILE_ACIDS`, `CK_18`, `GLDH` (ULN/единицы из `UCUM_MAP`, без выдуманных EC50) —
  печёночные маркеры больше не «пропадают» из MDSS/Compliance
  (`mdss-markers-hepatic.test.ts`, 5).
- `risk-engine-tz-spec`: «Все системы в норме» только при общем низком и всех
  органах <25%, иначе называется ведущий умеренный орган; открытый `endWeek`
  использует `input.duration` (и клампится длительностью курса) как в таймлайне
  (`tz-spec-regressions-2026-12-27.test.ts`, 5).
- `V7RiskDisplay`: удалён мёртвый `render3DModel()` (~310 строк фейкового SVG-«3D»)
  и немые 6-пиксельные `<span onClick>`-точки недель (остался доступный range с
  `aria-label`); `WeeklyRiskChart`: точки недель получили hit-area 44×44 при том же
  10-пиксельном визуале.
- `e2e/risk-3d-visual.mjs`: проверки, что в слоях «Мышцы»/«Скелет» выноски скрыты и
  `tabIndex=-1`, а после возврата к «Органам» — видимы и `tabIndex=0`.
- `report-unproven`, `risk-female-thresholds`, `labs-coverage-single-source`,
  `risk-spec-honesty` guard-тесты обновлены под новые контракты (покрытие — внутри
  `buildTzInputCore`, фаза — `labsPhase`, подпись снапшота — `doseMgWeek`).
- Предсуществующие упавшие guard-тесты `lab-providers-blanks.test.ts` и
  `lab-apk-all-providers.test.ts` ждали в warning латинский id провайдера
  (`Распознан бланк: kdl`), а `ocr-engine.ts` с 25.12 пишет человекочитаемое имя
  из `LAB_PROVIDER_LABELS` («КДЛ», «Гемотест»); тесты приведены к канону
  `LAB_PROVIDER_LABELS` (8/8 passed).

## 4. Проверки (27.12.2026)

| Проверка | Результат |
|---|---|
| `npm run type-check` (`tsgo --noEmit`) | exit 0 |
| vitest: риск/клиника/V7/поддержка/Risk UI (57 файлов, single-fork) | `Test Files 57 passed (57)`, `Tests 500 passed (500)` (полный набор `RiskScreen_parts/__tests__`, риск/клиника/V7/support-тесты движков и UI, `tz-risk-card-derived`, `useV7Risk-stable-deps`) |
| независимый verifier (43 файла, single-fork) | `Test Files 43 passed (43)`, `Tests 300 passed (300)`; `npm run type-check` exit 0; guard-проверки OK; `git diff --cached --check` чисто; в добавленных строках нет TODO/FIXME/console.log/@ts-ignore |
| vitest после follow-up по ревью (фильтр `risk tz- v7- support- clinical-analyzer mdss compliance report-unproven lab-engines calc-p2-dedup tz-risk-card labs-unit-normalized labs-canonical`, single-fork) | `Test Files 175 passed (175)`, `Tests 2101 passed (2101)` |
| `npm run type-check` после follow-up | exit 0 |
| vitest: лаборатории/поддержка/MDSS/Compliance (фильтр `lab- labs- mdss compliance report-unproven`, single-fork) | `Test Files 2 failed (8 tests)` — оба файла `lab-providers-blanks` / `lab-apk-all-providers` (устаревшие ожидания латинского id); после приведения к `LAB_PROVIDER_LABELS` — оба `passed (8)`; остальные 158 файлов / 1982 теста — passed |
| `npm run verify:apk-design` | `[check-apk-markers] OK: all APK design markers in place.` |
| `npm run verify:apk-ci` | `[check-apk-workflow] OK: гейты по env, пути keystore совпадают с gradle.` |
| прямой `vite build` | exit 0, `precache 383 entries (97024.27 KiB)` |
| `node e2e/risk-3d-visual.mjs` (preview dist) | `OK: risk 3D visual QA passed` (390×844 dark/light/amoled + 1440×900 dark/light; слои/ракурсы/зум; выноски скрыты и `tabIndex=-1` в «Мышцах»/«Скелете», видимы и `tabIndex=0` в «Органах»; выноски сердца/печени/мозга в границах сцены; скриншоты `%TEMP%/risk3d-2712-final`) |
| `git diff --check` по нашим файлам | чисто |

## 5. Follow-up по ревью (27.12.2026, после первого прохода)

Ревьюер первого пакета нашёл 1 P1, 2 P2 и 4 P3; всё закрыто отдельным follow-up:

- **P1 — дозировка курса и подпись снапшота**: `courseToTzDrugs` брал сырой
  `doseValue`, а калькулятор (`deriveCourseLinkPatch`) — `doseValue × frequency`
  без учёта `doseUnit` (`mg/wk` + `2x/wk` удваивало дозу, `daily` → ×1). Введён
  единый `courseEntryTzDose` в `risk-course-drug.ts` на каноническом
  `weeklyDose` (`pharma-frequency`): AAS/GLP-1 — мг/нед, GH/инсулин/термо/
  тиреоид/SARM/ПКТ — суточная доза (`weekly/7`), легаси-строка без unit и
  frequency остаётся сырой. `deriveCourseLinkPatch` считает `doseMgWeek` и
  `doses.ghIU/insulinIU/igfMcg/clenMcg/t3Mcg` тем же хелпером. Подпись снапшота
  теперь — `tzDrugListSignature` по фактическому списку смоделированных
  препаратов: `RiskSpecMethod` подписывает `courseToTzDrugs(course)`, `Calc.mapper`
  — `buildTzInput(...).drugs`; любой GLP-1/неизвестный препарат, которого нет в
  модели калькулятора, даёт несовпадение и снапшот отвергается (живая ветка).
  Тесты: `risk-course-drug.test.ts` (+3: канон единиц/частоты по классам, GH,
  legacy), `TzSnapshotRefresh.test.tsx` (+2: GLP-1+AAS и GLP-1-only),
  `calc-p2-dedup.test.tsx` (+1), `risk-spec-honesty.test.tsx` (подпись — канон).
- **P2 — модификаторы профиля в калькуляторе/поддержке**: `hydrateState`
  заполняет канонические поля питания из `settings.nutrition`/`lifestyle.dailyWaterLiters`
  (явные не-легаси правки сохранения сохраняются) и мапит генотипы профиля в TZ-ключи
  (`mthfr:'c677t'`, `comt:'slow'`, `agtr1:'high'`, `nos3:'low'`, `esr1:'high'`,
  `srd5a2:'hypersensitive'`); `buildTzInput` читает `proteinPerKg/fiberG/omega3G/
  sodiumG/potassiumG/waterL` с легаси-фолбэком (без штрафа омега-3 при отсутствии
  значения), тренировки — из `daysPerWeek/minutesPerSession`, генетику — полным
  TZ-набором. Тест `support-profile-modifiers-parity.test.ts` (9).
- **P2 — адаптер анализов профиля пропускался при сохранённом `he_autocalc_state.labs`**:
  пустой/placeholder объект сохранения теперь отбрасывается и читается
  `settings.labs.summary` (канонические единицы, включая `TT 600 нг/дл → 20.8 нмоль/л`);
  при реальных сохранённых значениях сводка профиля добирает только отсутствующие
  маркеры, не перетирая правки пользователя.
- **P2 — канонические id в лабораторных/фарма-картах**: `sustanon` (= `test_mix`),
  `test_susp` (= `test_suspension`), `tamoxifen` (= `tamox`), `clomiphene` (= `clomi`),
  `anastrozole` (= `anastro`) в `PHARMA_LAB_MARKERS`; триггеры `labs-schedule`
  дополнены `tamoxifen`/`clomiphene` (pct_serm), `anastrozole` (pct_aromatase),
  `cabergoline` (pct_dopamine). Тесты в `lab-engines-audit-2026-12-27.test.ts`.
- **P3**: `calculateRiskScore` пересчитывает единицы через `readLabInUnit`
  (несопоставимые пропускает) и учитывает `boundProvesSide` (непроведённая граница
  `TT >5` больше не даёт «низко»); `clinical-analyzer` добавляет «N маркеров не
  прочитано» во все ветки сводки; `HGB` в `lab-marker-map` исправлен на
  `higherIsWorse:true` (рост HGB в OCR-сравнении снова предупреждение, не зелёный).
  Тесты: `risk-calculator-legacy-score.test.ts` (+4), `clinical-analyzer-regressions.test.ts`
  (+1), `lab-engines-audit-2026-12-27.test.ts` (+3), `labs-unit-normalized-status.test.tsx` (+2).

## 6. Остаточные риски / осознанно не менялось

- **`compliance-engine.ts`**: `active19NorPenalty` вычисляется, но не применяется;
  `ComplianceInput.genetics` приходит ключами профиля (`COMT`, `MTHFR`, …), а
  `CLINICAL_DB_REF.genetics` ждёт легаси-ключи (`COMT_slow`, `MTHFR_mutation`, …).
  Канонические таблицы (`GENETIC_MULTIPLIERS`, V7 `GENETIC_TABLE`) ключуются
  генотипами, а `ComplianceInput.genetics` — `string[]` без генотипов: применение
  эскалации потребовало бы придумать маппинг/множители — оставлено задокументированным.
- **V7**: `GHSR_eff` рассчитывается и передаётся в рецепторный ряд/PK, но органные
  функции по-прежнему читают `C_GH`/`STAT` (эффект GH входит через них); `mTOR` в
  PK-ветке следует за рецепторным временным рядом. `Proteinz` использует шкалу
  `sd = 0.4` (полуширина канонического диапазона белка 1.6–2.4 г/кг) — это маппинг
  модели, новых внешних порогов не вводилось.
- **Архитектурные ограничения из прошлого аудита** остаются: несколько TZ-движков
  (`risk-engine-tz` 7×7 для headline, `risk-engine-tz-spec` 6×28 для вкладки/3D),
  разные шкалы V7 МК (organ time-series) и headline-матрицы, 13 id `PHARMA_DB` без
  порогов V7 (честно флагуются как `unmodeledDrugs`), долг `LAB_TIERS` vs
  `lab-norms` (35 пар, `lab-tier-catalog-debt.test.ts`), `female-aas-risk.maxRatio=0`
  при противопоказании (намеренно).
- `LabsScreen.tsx`/`RiskSpecMethod.tsx`/`SupportScreen.tsx`/`support-plan/engine.ts`/
  `clinical-analyzer.engine.ts`/`risk-engine-tz-spec.ts`/`risk-engine-v7*.ts` и часть
  UI-файлов не были Prettier-clean в HEAD — правились точечно без переформатирования;
  новые файлы и остальные изменённые — `prettier --check` clean.
- Чужие незакоммиченные WIP-файлы других сессий (ручной планировщик, биомеханика,
  ARM/Exercise Lab, медиа упражнений) не трогались и не стейджились.
