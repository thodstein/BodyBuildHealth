---
name: Biomechanics Scoring & Rehab (оценка техники, дефекты, What-If, Safe Zone)
description: 'Оценка техники 0–100 и её компоненты/веса, дисциплины ББ/ПЛ/ТА, биомеханические дефекты (Butt Wink, Good Morning, вальгус, отрыв пятки, bar drift/loop, hitching и др.), What-If-оптимизатор, Safe Zone/Rehab-лимиты и матчмейкер/архетип в BodyBuildHealth. Используй, когда просят «оценка техники», «скоринг», «дефекты/ошибки», «веса оценки», «судья ПЛ», «фазы ТА», «SMH/LVP», «What-If», «Safe Zone», «реабилитационные ограничения», «порог» или правят `scoring.ts`, `disciplines.ts`, `whatif.ts`, `safe-zone.ts`, `matchmaker.ts`, `archetype.ts`.'
---

# Biomechanics Scoring & Rehab: оценка техники, дефекты, What-If и Safe Zone

Навык задаёт, как в `src/engines/biomechanics/` считается оценка техники, какие дефекты реально детектируются,
как работают дисциплины ББ/ПЛ/ТА, What-If и Safe Zone/Rehab, и правила изменения весов/порогов. Сначала загрузи
`biomechanics-motion-sim` + `body-map`; для ядра — `biomechanics-engine`; для источников и границ — `research`, `aas-medicine` / `biomechanics-safety-medical`.

## Когда применять / не применять

- «Почему такой балл / из чего состоит оценка 0–100», «как штрафуется дефект», «добавь/поправь дефект».
- «Судья ПЛ», «фазы ТА / Bar Loop / Press-Out / Catch Drop», «SMH / LVP / Effective TUT / Lengthened Partials».
- «What-If не находит вариант», «Safe Zone пропускает/режет упражнение», «порог сдвига/сгибания».
- Не применять для диагноза, лечения, реабилитационных дозировок и «разрешения тренироваться»: это скрининг и
  биомеханическая модель, а не медицинское заключение (см. раздел «Границы»).

## Карта файлов

| Файл                                               | Что отвечает                                                                                                                                                                                                                                                       |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `scoring.ts`                                       | `scoringWeightsFor`, `detectTechniqueDefects`, `computeTechniqueScore`, `buildCoachVerdict`, `buildRecommendations`; `DefectCode`, `TechniqueSample`, `ScoreOptions`                                                                                               |
| `disciplines.ts`                                   | ББ: `computeSmhIndex`, `classifyTurnaround`, `computeEffectiveTut`, `evaluateLengthenedPartials`, `momentumWarningFromVbt`; ПЛ: `judgePowerliftingLift`, `generateRefereeCommands`, `PlViolation`; ТА: `analyzeWeightliftingLift`, `WlAnalysis`; `disciplineLabel` |
| `whatif.ts`                                        | `optimizeWhatIf` — детерминированный перебор сетки кандидатов и Ghost-дельты                                                                                                                                                                                       |
| `safe-zone.ts`                                     | `DEFAULT_SAFE_ZONE_LIMITS`, `resolveSafeZoneLimits`, `evaluateSafeZoneSamples/Frames/Telemetry/Curve`, `clampMobilityForRehab`, `rehabShearLimitOrDefault`                                                                                                         |
| `matchmaker.ts`, `archetype.ts`                    | `rankExercisesForTarget` (Safe Zone + SMH + SFR), `measureFromPose`, `buildArchetypeCard`, `scanTwoPhotos`                                                                                                                                                         |
| `types.ts`, `src/data/biomechanics/exercises.json` | `RehabRestrictions`, `RehabSafeLimits`, `ErrorRules`, профили и 32 конфигурации с `error_rules`, `scoring_weights`, `what_if_knobs`, `rehab_safe_limits` (генерируется скриптом)                                                                                   |

## Оценка техники 0–100 (`scoring.ts`)

- Пять компонентов: `trajectory`, `safety`, `rom`, `loadDistribution`, `tempo`; итог — взвешенная сумма,
  округление до 0.1, клип 0–100. Грейды: `A` ≥ 90, `B` ≥ 80, `C` ≥ 65, иначе `D`.
- Веса `scoringWeightsFor(discipline, exercise)`:

| Дисциплина      | trajectory                                                          | safety | rom  | loadDistribution | tempo |
| --------------- | ------------------------------------------------------------------- | ------ | ---- | ---------------- | ----- |
| `BODYBUILDING`  | 0.15                                                                | 0.20   | 0.20 | 0.25             | 0.20  |
| `POWERLIFTING`  | 0.25                                                                | 0.20   | 0.25 | 0.15             | 0.15  |
| `WEIGHTLIFTING` | 0.25                                                                | 0.20   | 0.15 | 0.20             | 0.20  |
| fallback        | из `exercise.scoring_weights` либо 0.25 / 0.25 / 0.20 / 0.15 / 0.15 |

- `ScoreOptions.planeView`: `SAGITTAL` (дефолт), `FRONTAL`, `DIAGONAL`, `SIDE_FRONT`. `sagittalValid` —
  траектория, Butt Wink, Good Morning, пятка, дрейф грифа, ROM; `frontalValid` — вальгус и L/R-асимметрия.
  При фронтальной съёмке `rom` не штрафуется и исключается из итога с перенормировкой остальных весов
  (`scoreWeightedTotal`), а не обнуляется.
- Компоненты (детали в `computeTechniqueScore`):
  - **trajectory**: RMS `|barDriftCm|`; допуск 2.5 см (для ТА 3.5 см), штраф −5 за каждый 1 см свыше;
    во фронтальной плоскости — по максимальной `asymmetryPct` (штраф ×4 за % свыше 5).
  - **safety**: старт 100 минус штрафы за дефекты (`danger`/`warning`): `EXCESSIVE_SHEAR` 22/14,
    `BUTT_WINK` 20/10, `KNEE_VALGUS` 18/10, `HEEL_LIFT` 15/8, `GOOD_MORNING` 16/8,
    `BAR_LOOP`/`BAR_DRIFT` 8/4, `LATERAL_ASYMMETRY` 12/6, `NO_PARALLEL_DEPTH`/`BOUNCE`/`EARLY_ARM_BEND`/
    `PRESS_OUT` 8; при `rehabActive` дополнительно −4 за каждый `danger`-дефект.
  - **rom**: по `active_joints` в нижней точке (`target_bottom_deg ?? min_deg`), шкала
    `max(15, |max_deg − target|·0.35)`, вес сустава `LUMBAR_L4_L5` = 0.15, остальные 1;
    `lengthenedPartials` даёт пол `max(rom, 70 + deepest·30)` по фазе 35–65%.
  - **loadDistribution**: окно отношения пиковых моментов ТБС/колено (`squat` 0.4–1.25, `hinge` 1.2–4.0,
    `lunge` 0.5–1.5), штраф до 60% за выход из окна; для приседа ratio > 1.5 — доп. −15;
    для ББ с `targetBundleId` — `60 + 40·peakActivation`.
  - **tempo**: эксцентрика ББ вне `bb_profile.target_eccentric_sec` (штрафы 25/с вниз и 10/с вверх),
    `bounceAccelMps2` выше `bounce_accel_threshold_mps2`, вариация вертикальной скорости в эксцентрике
    (CV > 0.35), свободное падение `barAyMps2 > 9.5` (−10), вибрации в точке разворота 45–55% (`range > 12`).
- `buildCoachVerdict` детерминирован: `plus` — лучший компонент, `loss` — первый `danger`-дефект или худший компонент, `cue` — одно действие; `buildRecommendations` — до 8 уникальных подсказок.

## Дефекты: что реально есть в коде

- `detectTechniqueDefects` формирует:
  - `BUTT_WINK` — при сгибании колена > 100° и `lumbarDeltaDeg > error_rules.butt_wink_delta_deg`;
    `danger` при > 8°.
  - `GOOD_MORNING` — фаза 50–80%, отношение `|Δknee| / |Δhip| > good_morning_hip_rise_ratio`; `danger` > 2.2.
  - `KNEE_VALGUS` — `kneeValgusDeg` (или `kneeValgusCm·1.1`) > `knee_valgus_max_deg`; `danger` при +3°.
  - `HEEL_LIFT` — `heelLiftCm > heel_lift_max_cm`; `danger` при > 2× порога.
  - `BAR_DRIFT` (или `BAR_LOOP` для `WEIGHTLIFTING`) — `maxDrift > bar_drift_max_cm` или RMS > 2.5;
    для ТА порог `wl_profile.max_bar_loop_cm`, `danger` при > 1.6× порога.
  - `EXCESSIVE_SHEAR` — пик `shearN` > лимита (`rehabActive ? rehabMaxShearN ?? 1200 : error_rules.max_shear_force_newtons`), `danger` > 1.2× лимита.
  - ББ: `BOUNCE` (`tempo.bounceAccelMps2`), `UNCONTROLLED_ECCENTRIC` (вне `target_eccentric_sec`).
  - ПЛ: `NO_PARALLEL_DEPTH` — slug `/squat/`, `minHip > minKnee + 8`, `pl_profile.require_parallel_depth`.
  - ТА: `EARLY_ARM_BEND` — фаза ≤ 60%, локоть < `180 − early_arm_bend_max_deg − 10`, slug `/snatch|clean/`.
  - Фронтальная плоскость: `LATERAL_ASYMMETRY` > 8%, `danger` > 15%.
- В `DefectCode` есть также `EXCESSIVE_COMPRESSION`, `PRESS_OUT`, `CATCH_DROP`, `PAUSE_TOO_SHORT`, `HITCHING`,
  но их разбор идёт в дисциплинарных анализах, а не в `detectTechniqueDefects`:
  - `judgePowerliftingLift`: `NO_DEPTH`, `DOUBLE_MOVEMENT`, `NO_PAUSE` (пауза на груди ≥ 500 мс, `|v_y| ≤ 0.02 м/с`),
    `GLUTE_LIFT`/`HEEL_LIFT` (> 2 см), `DOWNWARD_MOTION`, `NO_LOCKOUT`, `HITCHING`, `INSUFFICIENT_SIGNAL`;
    три огня = глубина/пауза, техника, завершение; команды: присед `Squat → Rack`, жим `Start → Press → Rack`,
    становая `Start → Down`.
  - `analyzeWeightliftingLift`: `EARLY_ARM_BEND` (> 15°), `BAR_LOOP` (> 6 см), `CATCH_DROP` (> 12 см),
    `PRESS_OUT` (> 10° после приёма), `ASYMMETRIC_CATCH` (> 70 см между стопами); 5 фаз
    `FIRST_PULL → KNEE_PASS → SECOND_PULL → TURNOVER → FIXATION`; мощность `P = m·(g + a)·v`.
  - ББ: `computeSmhIndex` (`thresholdNorm = 0.7` → норм. длина ≥ 1.18), `classifyTurnaround` (пауза ≥ 500 мс,
    `|v| ≤ 0.03 м/с`, отбив > 4.5 м/с²), `computeEffectiveTut` (активация ≥ 0.45, локаут ≥ 165°),
    `evaluateLengthenedPartials` (растяжение ≥ 1.15, активация ≥ 0.45, без отбива > 4.5 м/с²).
- Пороги упражнения — `error_rules` / `bb_profile` / `pl_profile` / `wl_profile` / `rehab_safe_limits` (`exercises.json`):
  например, `barbell_back_squat_high_bar`: `butt_wink_delta_deg 7.5`, `bar_drift_max_cm 4.5`, `heel_lift_max_cm 1.5`,
  `good_morning_hip_rise_ratio 1.75`, `knee_valgus_max_deg 5`, `max_shear_force_newtons 1800`, `target_eccentric_sec [2, 4]`,
  `bounce_accel_threshold_mps2 4.5`. Не считай эти числа универсальными для всех упражнений.

## What-If (`whatif.ts`)

- `optimizeWhatIf` перебирает детерминированно (без случайных проб): каблук `0…3.5 см` шагом `0.5` (8 значений),
  постановка `NARROW | SHOULDER_WIDTH | WIDE`, положение грифа — **только** из `what_if_knobs.bar_position`
  для slug `/squat/` (иначе одно значение `baseEquipment.barPosition ?? 'DEFAULT'`); `front_squat` → только `FRONT`.
- Для каждого кандидата зовётся `simulateExerciseCurve` (`stepPct: 10`), считаются `WhatIfMetrics`: пиковые
  момент/сдвиг L4–L5, плечи L4–L5 и колена, момент колена, PFJ, активация квадрицепса/ягодичных/целевого
  пучка, дрейф грифа, ROM, пиковая скорость. Цели `WhatIfGoal` (`quadriceps`, `glutes`, `minimize_shear`,
  `offload_knee`, `power`) — линейные эвристики `scoreMetrics`; при равенстве — меньший каблук.
- `rehabActive`: кандидат `safe`, если `peakL4l5ShearN ≤ rehabMaxShearN ?? 1200` и
  `maxKneeFlexionFromExercise(ex) ≤ rehabMaxKneeFlexDeg ?? 95`; если безопасные есть — выбираются только они.
  Учти: лимит сгибания берётся из конфига упражнения, а не из кадра кривой; `torsoLeanDeltaDeg` в сетке 0.
- Явный `equipment.barPosition` задаёт baseline; `mobility` ограничивает глубину; `pulleyOriginCm` — для
  cable/lever. Возвращаются `deltas`, `ghost` (baseline/best, дельты плеча/момента) и `recommendation`.

## Safe Zone / Rehab (`safe-zone.ts`)

- Зоны `RehabRestrictions.zones`: `L4_L5`, `L5_S1`, `PATELLOFEMORAL`, `KNEE`, `SHOULDER_IMPINGEMENT`,
  `ELBOW_LIGAMENTS`; режим активен по `restrictions.active ?? (zones.length > 0)`: явный `active: false`
  выключает его даже при непустых `zones`, при `active === undefined` активность дают непустые `zones`.
- `DEFAULT_SAFE_ZONE_LIMITS`: сдвиг 1200 Н, компрессия 6000 Н, сгибание колена 95°, вальгус 5°, пятка 1.5 см,
  PFJ 3500 Н. База перекрывается `exercise.rehab_safe_limits` (сдвиг, сгибание колена).
- Пользовательские лимиты зажимаются: сдвиг 400–1800 Н, компрессия 1500–8000 Н, сгибание колена 40–120°.
  Зоны ужесточают: `L4_L5`/`L5_S1` → сдвиг ≤ 1200 Н, компрессия ≤ 5500 Н; `PATELLOFEMORAL` → сгибание ≤ 95°,
  PFJ ≤ 3000 Н; `KNEE` → сгибание ≤ 100°, PFJ ≤ 3500 Н.
- `evaluateSafeZoneSamples` ставит коды `L4_L5_SHEAR`, `L4_L5_COMPRESSION`, `KNEE_FLEXION`, `KNEE_VALGUS`,
  `HEEL_LIFT`, `PFJ_LOAD`; `worstPhase` — по severity (сдвиг 4, компрессия/PFJ 3, вальгус/сгибание 2, пятка 1).
  `evaluateSafeZoneFrames` — по кадрам симулятора, `evaluateSafeZoneTelemetry` добавляет вальгус/пятку из CV;
  `passed = flags.length === 0`. `clampMobilityForRehab`: при `PATELLOFEMORAL`/`KNEE` — `hipFlexionMaxDeg ≤ 100°`.

## Полное тело (итерация 13): честный адаптер без выдуманных порогов

- `safe-zone.ts`: `evaluateFullBodySafeZone(frames, restrictions?, baseLimits?)` → `SafeZoneEvaluation & { assessedJoints, unassessedJoints, noteRu }`.
  `FullBodySafeZoneFrame { phasePct, jointAngles?, shearN?, compressionN?, pfjN?, kneeValgusDeg?, heelLiftCm? }`; `jointAngles` —
  включённый угол каталога/спеков (`KNEE` 180° = разогнуто), сгибание = `max(0, 180 − KNEE)` (как `evaluateSafeZoneTelemetry`).
  Лимиты: `DEFAULT_SAFE_ZONE_LIMITS` + `baseLimits`, затем `applyRehabRestrictionsToLimits` (та же логика зон, что `resolveSafeZoneLimits`).
  Оцениваются ТОЛЬКО суставы с заданными лимитами при наличии данных в кадрах: `KNEE` (сгибание/вальгус), `ANKLE` (отрыв пятки),
  `LUMBAR_L4_L5` (сдвиг/компрессия), `PATELLOFEMORAL` (PFJ); остальные id каталога → `unassessedJoints` (порогов нет, это не PASS),
  `noteRu` «Скрининг, не диагноз». При `active=false` (Safe Zone выключен) лимиты не применялись: `assessedJoints` пуст,
  все 35 id — в `unassessedJoints`. Пользовательский лимит компрессии, как и остальные, не ослабляет базу (`Math.min`).
  Пустые/битые входы не бросают.
- `scoring.ts`: `TechniqueSample.jointAngles?: Partial<Record<FullBodyJointKey, number>>` (включённый угол);
  `targetJointForJoint(joint, samples)` (экспорт) — сначала конечное `jointAngles[joint]` (работает `WRIST` и любой из 35 id), иначе
  прежний legacy-переключатель; агрегация `Math.min` по сэмплам; ROM-компонент перебирает `exercise.active_joints` через него.
  Без `jointAngles` поведение идентично прежнему; новых весов/дефектов/порогов нет.
- Границы: пороговые/скоринговые модели 0–100 и Safe Zone-лимиты для 28 суставов без источников не выдумывать; CV-метрики полного
  тела (`computeCvFullBodyMetrics`/`summarizeCvFullBodyMetrics`) — описательные, без порогов и вердикта.

## Правила изменения весов и порогов

1. Найди, где число: конфиг упражнения (`exercises.json` ← `scripts/build-biomechanics-exercises.mjs`) или
   константа в коде (`scoring.ts`, `disciplines.ts`, `whatif.ts`, `safe-zone.ts`). Сгенерированный
   `exercises.json` руками не правят — меняют генератор и запускают `npm run build:biomechanics-assets`.
2. Любой физиологический/клинический порог или вес меняется **только с источником** через `research` (PubMed/Europe PMC/DOI,
   `evidence_citation` перед DOI/PMID) и уровнем доказательности; источник — рядом с константой/в план-документе.
   Нет источника — число остаётся модельной эвристикой, а не медицинской нормой.
3. На каждое изменение — тест в `src/engines/biomechanics/__tests__/` (граничные значения, `warning`/`danger`,
   перенормировка, rehab-фильтр, детерминизм); не ослабляй дефолты Safe Zone и держи тексты согласованными с UI.

## Границы «скрининг ≠ диагноз»

- CV-эвристики (вальгус, отрыв пятки, поясница по 2D/3D pose) и Safe Zone — скрининговые биомеханические
  ориентиры, не медицинская диагностика (`docs/biomechanics-execution-report.md`, §3 п. 8).
- Вкладка «Позы»: 2 reference-позы используют ориентиры прототипа (локоть 60–110°, плечо ≥140°, симметрия
  ≤15° — warn-эвристика; у `double_biceps_back` пороги явно помечены как перенесённые с переднего ракурса);
  6 measure-поз (`side_chest`, `triceps_side`, `lat_spread_front`, `lat_spread_back`, `abs_thigh`, `most_muscular`)
  — только измерения без вердикта (`neutral`, `criteria: []`, Δ>15° — предупреждение), без выдуманных порогов
  и без судейской оценки. Экспорт JSON/CSV содержит `sourceNoteRu`/`disclaimerRu`/`disclaimerSubRu`; подсказки
  ракурса кадра — `viewHintRu`/`poseViewHintRu(poseId)` (спереди/сзади/сбоку/произвольный, без ложных
  требований «только спереди»).
- RU/EN (итерация 16): дефекты/вердикт/Safe Zone переводятся в UI через `biomechanics-labhub-en.ts`
  (`translateCoachVerdict`/`translateDefectMessage`/`translateDefectCue`/`translateSafeZone`); движковые RU-поля
  `scoring.ts`/`safe-zone.ts` не менялись. ROM-справочник 44/65 DOF (26 суставов, 85 направлений, 27 источников; итерация 17) — только ориентир, в скоринг не
  подключён; `MUSCLE_SPECIFIC_TENSION_N_PER_CM2 = 30` — provenance-комментарий (Erskine 2009 30±5; разброс 15–61).
  **Итерация 17:** `scoring.ts`/`safe-zone.ts`/`vbt.ts` не менялись; чек-лист повторов видео (`cv-rep-analysis.ts`,
  `video-analysis-profiles.json`) — иллюстративные пороги профиля, шкала green/yellow/red относительная, не норматив и
  не входит в скоринг/Safe Zone; карточка `biomech-rep-analysis` добавляется рядом с существующими; What-If/`MuscleDeltaList`
  и правка локтей/суставов не менялись (пересчёт нагрузки/мышц существующим механизмом; `repAnalysis` — read-only производный).
- Не выдавай `passed: true` за допуск к тренировкам/реабилитации, не назначай лечение, дозировки и сроки; при
  боли, травме, красных флагах — остановись и направь к врачу/специалисту (`aas-medicine`, `biomechanics-safety-medical`).
  Модельные силы/моменты/активации — оценки модели, не измерение пациента. При правках — не коммить/не пушить без просьбы.

## Проверки

```bash
npm run type-check
npm run test:biomechanics        # 34 файла, 698 тестов (движок 17/383 + UI 17/315; история 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417 → 23/450 → 23/460 → 28/547 → 32/606 → 33/640 → 34/698)
npm run test:biomechanics:coverage # итерация 17: движок 89.04% (замер до WS-D: 15/331 и 32/606) statements/lines; полный набор 87.78% (branches/functions <85%)
npm run verify:biomechanics      # guard R1/R3/R5, каталог/GLB, 67 prod-файлов + HQ + HMR
npm run build:biomechanics-assets # при изменении exercises.json/генератора
npm run verify:apk-design && npm run build # при правках UI
npx prettier --check <изменённые файлы> && git diff --check
```

- Точечно: `src/engines/biomechanics/__tests__/{engine,extras,review-fixes}.test.ts` (scoring/disciplines/
  whatif/safe-zone/matchmaker/archetype, 20 регрессий в `review-fixes`). После правок движка/UI — независимый
  reviewer/verifier; не коммить и не пушь без явной просьбы. Связанные: `biomechanics-motion-sim`, `body-map`,
  `biomechanics-engine`, `biomechanics-testing-qa`, `biomechanics-data-export`.

## Итерация 18 (29.12.2026)

- `scoring.ts`/`safe-zone.ts`/`whatif.ts`/`matchmaker.ts`/`archetype.ts` в итерации 18 не менялись; EN-экспорт вердикта/дефектов/рекомендаций — `localizeCvResultForExport` (EN JSON/SVG без кириллицы), LabHub EN-профиль; QA EN JSON `score.verdict.plus: Full target range at the bottom (99/100)`.
- **Счётчики/проверки итерации 18:** `test:biomechanics` — **34 файла / 698 тестов** (движок 17/383 + UI 17/315), `npm run type-check` — exit 0, `verify:biomechanics` — **67 prod-файлов** (без изменений), `verify:apk-design` — OK, `test:biomechanics:coverage` — Statements/Lines **90.29%** (51533/57073), Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0 (функции ≥85%; branches <85% честно, без `v8 ignore`); build clean worktree — `✓ built in 1m 46s` промежуточная и финальная `✓ built in 11m 42s` при загруженной машине (PWA 393 entries / 98316.35 KiB); Chrome-QA RU/EN 390×844/1440×900 — `QA_ISSUES=0` (см. `docs/biomechanics-execution-report.md` §2).
