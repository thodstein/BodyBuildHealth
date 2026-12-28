---
name: biomechanics-whatif-editor
description: 'Видео-редактор техники «Факт → Правка» (Video What-If Studio) в биомеханике BodyBuildHealth: 2-слойная модель OriginalTrack + EditedTrackDelta по PTS/кадру, 2D-манипуляторы (локти/плечи/запястья, колени/бёдра, таз/позвоночник, стопы/каблук, сплайн грифа 3–5 узлов), повороты звеньев с ROM Clamping и сохранением длин, Gaussian Temporal Blending (σ = 0.25·T_phase; кадр/фаза/подход), панель MuscleDeltaList (топ-4 + полная таблица, было % → стало %, ±Δ%, ±Δ Н·м) и ErrorDiff, ≤16 мс на пересчёт, JSON-ориентир biomechanics.whatif.v1; замкнутая цепь Two-Bone IK (closedChainIk — кисти на грифе, стопы на полу, residualCm/reachClamped). Используй при правках src/engines/biomechanics/video-whatif.ts, UI «Править технику (What-If)» в BiomechanicsVideoPanel/Stage, тестов и бенчмарков onDrag.'
---

# Biomechanics What-If Editor — «Факт → Правка» поверх видео (Video What-If Studio)

Навык описывает интерактивный слой правки техники поверх видео: движок
`src/engines/biomechanics/video-whatif.ts` (итерация 11, экспортируется из
`src/engines/biomechanics/index.ts`), его контракт, пределы, честные границы и обязательные тесты.
Это адаптация эталонного навыка `interactive-video-pose-editor` из `docs/1` (ТЗ §5.7, DoD-11) под
этот репозиторий: **TypeScript / React / WebGL2 / Canvas, офлайн, 0 Python** (в `docs/1` — Kotlin/C++/NDK).

> **Что это и что это НЕ:** модельная 2D-оценка по 33 точкам MediaPipe и антропометрии de Leva
> (Winter). Моменты — **статические моменты силы тяжести** (снаряд + сегменты тела, de Leva 1996 M/F)
> на кадре: без инерции и ускорений, это **не полная обратная динамика**, **не измерение на человеке**,
> **не диагноз**, **не эталон техники**. Для proposed-групп — приближение. Не обещать медицинских эффектов
> и не назначать лечение (`biomechanics-safety-medical`).

## Когда применять

- Правки `src/engines/biomechanics/video-whatif.ts` и его тестов (`video-whatif.test.ts`).
- UI «Править технику (What-If)» поверх видео/Split-Screen в `BiomechanicsVideoPanel.tsx` /
  `BiomechanicsVideoStage.tsx` / `BiomechanicsVideoOverlay.ts` (Overlay/3D Ghost/Slider/панель
  «Факт → Правка»/ErrorDiff/кнопка «Сохранить как целевой ориентир»).
- Вопросы «жим: свести локти 80° → 50°», «присед: Butt Wink/вальгус/пятка», «тяга: локти/грудной
  отдел», «почему Δ% пучков такие», «как работает Gaussian blending», «что за `biomechanics.whatif.v1`»,
  «почему правка не применяется на кадре», «почему 0 изменений на drag».

## Связка с другими навыками

- `biomechanics-cv-video` — источник `OriginalTrack` (`CvAnalysisResult.frames`, `tMs` PTS/VFR,
  `landmarks`, `barPx`, `occlusion`, видео-студия, `drawPoseOverlay`, burn-in); правка **не** перезапускает
  MediaPipe/CV.
- `biomechanics-motion-sim` — полное тело (35 суставов/107 пучков), `FullBodyMotionSpec`, фазы; для
  3D-показа правленой позы не выдумывать второй движок.
- `body-map` — 3D-риг/GLB/Heatmap/слои/Ghost; риг `anatomy_athlete.glb`, HQ Open Anatomy 3D.
- `biomechanics-engine` — ядро (`kinematics.ts`, `anthropometry.ts`, `muscles.ts`, `scoring.ts`),
  переиспользовать формулы, не дублировать их в `video-whatif.ts` без нужды.
- `biomechanics-safety-medical` — границы «не диагноз / не лечение», Safe Zone/Rehab, ROM-лимиты.
- `biomechanics-testing-qa` — Vitest+jsdom, детерминизм, бенчмарк, браузерный QA 390×844/1440×900.
- `biomechanics-scoring-rehab` — `error_rules`, веса оценки, дефекты; единый источник порогов.
- `biomechanics-data-export` — сохранение правок (`edited_track_delta_json`, `is_target_cue`) и
  экспорт телеметрии; `biomechanics-3d-ui` — раскладка/токены/44px/aria/reduced-motion.

## Жёсткие правила

- **R1:** 0 файлов Python; движок/тесты/скрипты — только TS/Node.
- **R2:** offline-first; видео и правки не покидают устройство; сеть для What-If не нужна.
- **R3:** без `Math.random()`, `Date.now()`, заглушек, `TODO`/`FIXME`/`NotImplementedError` в
  production-коде. `computeVideoWhatIf` — чистая детерминированная функция: одинаковый вход → одинаковый
  выход; входные массивы (`frame.landmarks`, `edits`, `barPathNodes`) **не мутировать**.
- **OriginalTrack неизменяем:** фактические точки/координаты грифа/углы не переписываются; все правки —
  отдельный слой `VideoWhatIfEdits` по кадру/PTS. Возвращать новые массивы (`factPose`/`editedPose`),
  не меняя `WhatIfFrameContext.landmarks`.
- **ROM Clamping обязателен:** анатомические пределы `WHATIF_JOINT_ROM_DEG`; при клампе — запись в
  `VideoWhatIfResult.romClamped`; 0 анатомических нарушений (DoD-11).
- **Единый источник порогов** — `WHATIF_ERROR_RULES` в `video-whatif.ts` (docs/1 §8.3 `error_rules`).
  Не хардкодить вторые пороги в UI/тестах: UI читает `threshold`/`thresholdRu` из результата
  `errors.resolved` / `errors.introduced` и `WHATIF_ERROR_RULES`. `error_rules` упражнений
  (`exercises.json` → `ErrorRules` в `types.ts`) — общий источник для скоринга симулятора; при
  расширении синхронизировать оба места осознанно и фиксировать в тестах.
- **≤16 мс на пересчёт** (`onDrag` → `computeVideoWhatIf` на кадре): инкрементальный пересчёт без
  перезапуска нейросетей; не добавлять в hot path тяжёлые аллокации/сортировки лишних массивов.
  Бенчмарк — обязательный тест (см. ниже); фактические мс фиксировать в отчёте, не выдумывать.
- **Не выдавать модельное за физиологию:** `relativeSharePct` — относительная доля вклада
  (Σ = 100.0%), `beforeNm/afterNm/deltaNm` — модельный вклад момента (Н·м) от статических моментов;
  `noteRu`/`summaryRu` обязательны в UI рядом с числами.
- Не создавать второй WebGL-контекст/второй CV-пайплайн: Ghost/Split-Screen — через существующие
  `Biomechanics3DView`/`BiomechanicsOpenAnatomy3D`/`BiomechanicsVideoOverlay`.
- Не трогать чужие WIP-файлы и не коммитить без команды.

## Двухслойная модель

| Слой                                    | Что хранит                                                                                                                                                            | Инвариант                                                                                                                           |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `OriginalTrack` (факт)                  | 33 точки MediaPipe (нормализованные `x,y` + опц. `visibility`), `barPx`, `tMs`/PTS, `frameIndex`, размеры кадра, `cmPerPx`                                            | Не мутируется; в `VideoWhatIfResult` отдаётся копия `factPose`; хэш/JSON факта до и после правки совпадает                          |
| `EditedTrackDelta` (`VideoWhatIfEdits`) | Дельты углов/смещений, абсолютные параметры (`gripWidthRatio`, `benchAngleDeg`, `romPct`, `barPathNodes`), привязка к якорю (`anchorFrameIndex`/`anchorTMs`), `scope` | Клампится `clampVideoWhatIfEdits`; `emptyVideoWhatIfEdits()` — нулевая правка (`isWhatIfEdited === false`, `whatIfEditCount === 0`) |

Дополнительно в UI (не в ядре): стек Undo/Redo (Command-паттерн поверх `VideoWhatIfEdits`), кнопка
сброса к оригиналу (`emptyVideoWhatIfEdits()`), Ghost Compare (полупрозрачный факт + правленая поза),
`is_target_cue` (сохранение как целевой ориентир → `buildWhatIfTargetCueJson`).

Поток данных:

```
CvAnalysisResult.frames (PTS/VFR, landmarks, barPx, cmPerPx)
        │  (OriginalTrack, read-only)
        ▼
VideoWhatIfEdits ──clampVideoWhatIfEdits──► effectiveEditsAt(scope frame|phase|set, Gaussian)
        │                                          │
        │                                          ├─ sampleBarPathNodes(nodes, phasePct) → dx/dy см
        │                                          ▼
        └─► computeVideoWhatIf({ frame, edits, scope, anchor…, exerciseSlug, sex, bodyMassKg, loadKg, plane })
                 │  applyPoseEdits: жёсткие 2D-повороты звеньев (длины сохраняются) + ROM clamp
                 │  measureAngles → computeMoments (de Leva M/F, статические моменты)
                 │  computeMuscleLoads (32 пучка WHATIF_MUSCLES, shares Σ=100.0%, geometry_modifiers)
                 │  ErrorDiff: activeFact/activeEdited → resolved/introduced (WHATIF_ERROR_RULES)
                 ▼
VideoWhatIfResult { factPose, editedPose, angles, joints, muscles, topMuscles, errors,
                    parameters, weight, scope, summaryRu, noteRu, romClamped, feasible, schema }
                 │
                 ├─► панель MuscleDeltaList: topMuscles (топ-4) + muscles (полная таблица)
                 ├─► ErrorDiff: errors.resolved / errors.introduced (+ activeFact/activeEdited)
                 ├─► оверлей/3D Ghost: editedPose/barEditedPx/angles + Heatmap
                 └─► buildWhatIfTargetCueJson(...) → JSON biomechanics.whatif.v1 (is_target_cue)
```

## API `src/engines/biomechanics/video-whatif.ts`

Экспорты — фактические (сверять с файлом; при изменении API обновлять этот навык, а не создавать второй).

### Константы

| Константа                           | Значение                                                         | Назначение                                              |
| ----------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------- |
| `WHATIF_SCHEMA`                     | `'biomechanics.whatif.v1'`                                       | Версия схемы результата и целевого ориентира            |
| `WHATIF_NOTE_RU`                    | текст-дисклеймер                                                 | Обязательная приписка «модельная 2D-оценка, не диагноз» |
| `WHATIF_ERROR_RULES`                | 9 порогов (см. таблицу)                                          | Единый источник ErrorDiff                               |
| `WHATIF_LIMITS`                     | диапазоны правок                                                 | Кламп `clampVideoWhatIfEdits`                           |
| `WHATIF_JOINT_ROM_DEG`              | ELBOW 5–180, SHOULDER 0–180, HIP 5–180, KNEE 5–180, ANKLE 40–180 | ROM Clamping включённых углов                           |
| `WHATIF_DEFAULT_PHASE_DURATION_SEC` | `2.4`                                                            | `T_phase` по умолчанию для σ = 0.25·T_phase             |

`WHATIF_ERROR_RULES` (docs/1 §8.3): `butt_wink_delta_deg: 7.5`, `heel_lift_max_cm: 1.5`,
`elbow_flare_max_deg: 75`, `forearm_stack_max_deg: 12`, `wrist_extension_max_deg: 25`,
`knee_valgus_max_deg: 5`, `thoracic_kyphosis_max_delta_deg: 10`, `pelvic_tilt_max_delta_deg: 10`,
`cervical_hyperextension_max_deg: 20`.

`WHATIF_LIMITS` (дельты/абсолюты): `elbowFlexDeg [-90,110]`, `shoulderFlexDeg [-90,110]`,
`elbowFlareDeg [-60,60]`, `forearmStackDeg [-45,45]`, `wristExtDeg [-45,45]`, `hipFlexDeg [-60,100]`,
`kneeFlexDeg [-90,110]`, `ankleFlexDeg [-40,40]`, `kneeValgusDeg [-30,30]`, `heelLiftCm [-3.5,3.5]`,
`stanceWidthCm [-20,20]`, `toeOutDeg [-45,45]`, `torsoLeanDeg [-45,45]`, `pelvicTiltDeg [-20,20]`,
`hipShiftCm [-20,20]`, `lumbarDeltaDeg [-30,30]`, `thoracicDeltaDeg [-30,30]`, `cervicalDeltaDeg [-30,30]`,
`barOffsetXCm [-30,30]`, `barOffsetYCm [-30,30]`, `barWeightKg [-200,300]`, `gripWidthRatio [0.6,1.4]`,
`benchAngleDeg [0,75]`, `tempoSec [0,12]`, `pauseSec [0,5]`, `romPct [50,110]`, `barNodeCm [-30,30]`
(3–5 узлов; при клампе узлы сортируются по `phasePct`).

### Типы

- `WhatIfScope = 'frame' | 'phase' | 'set'`.
- `WhatIfBarNode { phasePct: 0..100; dxCm; dyCm }` — смещение грифа от факта (см), +dx вправо, +dy вверх.
- `VideoWhatIfEdits` — 26 полей: дельты `elbowFlexDeg`, `shoulderFlexDeg`, `elbowFlareDeg`
  (+ развести локти), `forearmStackDeg`, `wristExtDeg`, `hipFlexDeg`, `kneeFlexDeg`, `ankleFlexDeg`,
  `kneeValgusDeg`, `heelLiftCm` (+ поднять пятки), `stanceWidthCm`, `toeOutDeg`, `torsoLeanDeg`,
  `pelvicTiltDeg` (+ APT, − PPT), `hipShiftCm`, `lumbarDeltaDeg`, `thoracicDeltaDeg`, `cervicalDeltaDeg`,
  `barOffsetXCm`, `barOffsetYCm`, `barWeightKg` (дельта к `loadKg`); абсолютные — `gripWidthRatio` (1 =
  как в видео), `benchAngleDeg` (0..75), `tempoSec` (0 = не задано), `pauseSec`, `romPct` (100 = факт),
  `barPathNodes: WhatIfBarNode[] | null`.
- `WhatIfFrameContext { frameIndex, totalFrames, tMs, phasePct?, width, height, cmPerPx?, barPx?, landmarks? }`.
- `WhatIfContextInput { frame, edits, scope?, anchorFrameIndex?, anchorTMs?, anchorPhasePct?,
phaseDurationSec?, exerciseSlug?, sex?, bodyMassKg?, loadKg?, plane? }` (`plane`: `SAGITTAL` |
  `FRONTAL` | `DIAGONAL` | `SIDE_FRONT`, по умолчанию `SAGITTAL`).
- `WhatIfJointAngles` — `elbowLeft/Right`, `shoulderLeft/Right`, `hipLeft/Right`, `kneeLeft/Right`,
  `ankleLeft/Right`, `trunkFromVertical`, `elbowFlareLeft/Right`, `forearmStackLeft/Right`,
  `wristDeviationLeft/Right` (`null`, если точки не восстановлены).
- `WhatIfJointKey = 'ELBOW' | 'SHOULDER' | 'HIP' | 'KNEE' | 'ANKLE' | 'WRIST' | 'LUMBAR' | 'CERVICAL'`.
- `WhatIfJointMoment { joint, side, momentFactNm, momentEditedNm, deltaNm, leverFactCm, leverEditedCm }`.
- `WhatIfMuscleRow { bundleId, nameRu, groupId, groupRu, beforePct, afterPct, deltaPct, beforeNm,
afterNm, deltaNm }`.
- `WhatIfErrorCode` (9): `elbow_flare_impingement`, `forearm_stack`, `wrist_extension`, `heel_lift`,
  `butt_wink`, `knee_valgus`, `thoracic_kyphosis`, `pelvic_tilt`, `cervical_hyperextension`;
  `WhatIfErrorItem { code, labelRu, factValue, editedValue, threshold, thresholdRu }`.
- `WhatIfParameters { barWeightKg, gripWidthRatio, benchAngleDeg, tempoSec, pauseSec,
timeUnderTensionSec, romPct, barOffsetCm{x,y}, noteRu }`.
- `VideoWhatIfResult { schema, feasible, scope, weight, editCount, edited, factPose, editedPose,
barFactPx, barEditedPx, angles{fact,edited}, joints, muscles, topMuscles, errors{activeFact,
activeEdited,resolved,introduced}, parameters, summaryRu, noteRu, romClamped }`.
- `WhatIfScopeOptions`, `WhatIfPattern = 'SQUAT' | 'HINGE' | 'PRESS' | 'PULL' | 'CURL' | 'OLYMPIC' |
'GENERAL'`, `WhatIfPreset { id, labelRu, descriptionRu, patch }`,
  `WhatIfTargetCue { schema, exerciseSlug, scope, anchorFrameIndex, anchorTMs, edits, derived{editCount,
topMuscles, resolved, introduced, summaryRu}, noteRu }`.

### Функции

| Функция                                                                                              | Контракт                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `emptyVideoWhatIfEdits()`                                                                            | Новый нулевой `VideoWhatIfEdits` (`gripWidthRatio: 1`, `romPct: 100`, остальное 0, `barPathNodes: null`)                                                                                                                                                                                                                            |
| `clampVideoWhatIfEdits(raw)`                                                                         | Новый объект: кламп по `WHATIF_LIMITS`, `NaN/Infinity` → дефолт, округление до 0.1, `-0` → `0`; узлы сплайна 1..5, сортировка по `phasePct`; вход не мутирует                                                                                                                                                                       |
| `isWhatIfEdited(edits)`                                                                              | `true`, если `whatIfEditCount(edits) > 0` (порог 0.05 для дельт, 0.005 для хвата, 0.5 для угла/ROM; узлы — если любой \|dx\|/\|dy\| > 0.05)                                                                                                                                                                                         |
| `whatIfEditCount(edits)`                                                                             | Число ненулевых правок (бейдж «правок: N», сброс)                                                                                                                                                                                                                                                                                   |
| `temporalWeight(deltaSec, sigmaSec)`                                                                 | `w = exp(-(Δt²)/(2σ²))`; нечисловые/σ ≤ 0 → `0`; `w < 1e-4` → `0`; `w(0)=1`, симметрично, монотонно убывает                                                                                                                                                                                                                         |
| `effectiveEditsAt(edits, opts)`                                                                      | `{ weight, edits }` на кадре: `frame` — w=1 только на якоре (`anchorFrameIndex ?? frameIndex`), иначе пустые правки; `phase` — σ = `0.25·T_phase` (`phaseDurationSec ?? 2.4`), Δt по `tMs − anchorTMs` (мс → с), иначе шаг `frameIndex/30`; весом масштабируются все дельты, а абсолюты — `1 + (v−1)·w`; `set` — w=1 на всех кадрах |
| `sampleBarPathNodes(nodes, phasePct)`                                                                | Catmull–Rom по 1–5 узлам (точно проходит через узлы; до первого/после последнего — константа; пусто → `{dxCm:0, dyCm:0}`); возвращает `{dxCm, dyCm}`                                                                                                                                                                                |
| `defaultBarPathNodes()`                                                                              | 3 узла (20%, 50%, 85%) с нулевыми смещениями                                                                                                                                                                                                                                                                                        |
| `classifyWhatIfExercise(slug?)`                                                                      | Детерминированный паттерн по slug: `OLYMPIC`/`SQUAT`/`HINGE`/`PRESS`/`PULL`/`CURL`/`GENERAL` (используется для акцентов групп)                                                                                                                                                                                                      |
| `computeVideoWhatIf(input)`                                                                          | Главный расчёт кадра (см. ниже); **никогда не бросает** на битых данных; вход не мутирует                                                                                                                                                                                                                                           |
| `whatIfPresets()`                                                                                    | `WHATIF_PRESETS` — 11 детерминированных пресетов (`elbows_tucked`, `neutral_wrist`, `heels_down`, `neutral_spine`, `bar_vertical`, `deeper_squat`, `tempo_3_1`, `bench_incline_30`, `grip_narrow`, `grip_wide`, `load_plus_20`)                                                                                                     |
| `applyWhatIfPreset(edits, presetId)`                                                                 | Мержит `patch` пресета поверх текущих правок и клампит; неизвестный `presetId` → кламп исходных; не мутирует                                                                                                                                                                                                                        |
| `buildWhatIfTargetCueJson({ edits, scope?, anchorFrameIndex?, anchorTMs?, exerciseSlug?, result? })` | JSON-строка `WhatIfTargetCue` (`schema: 'biomechanics.whatif.v1'`), `edits` клампятся, `derived` из `result` (top-4 → ≤16, коды ошибок, `summaryRu`), `noteRu = WHATIF_NOTE_RU`                                                                                                                                                     |
| `parseWhatIfTargetCueJson(text)`                                                                     | `{ ok: true, value }` \| `{ ok: false, error }` (не бросает): проверка `schema === WHATIF_SCHEMA`, наличие `edits`, кламп правок, терпимость к лишним полям; строки/числа ограничены; `scope` неизвестный → `'frame'`                                                                                                               |

### `computeVideoWhatIf` — что считается

1. **Подготовка кадра.** 33 точки нормализуются; невалидные (`NaN`, `visibility < 0.15`) → `null`.
   `cmPerPx` по умолчанию `0.25`; `bodyMassKg` по умолчанию `80`; `loadKg` по умолчанию `0`;
   `sex` по умолчанию `MALE`; `feasible = validCount >= 20` (иначе пустые `joints`/`muscles` и
   честный `summaryRu`).
2. **Эффективные правки.** `effectiveEditsAt(clampVideoWhatIfEdits(edits), { scope, frameIndex,
anchorFrameIndex, tMs, anchorTMs, phaseDurationSec })`; `weight` округляется до 0.1.
3. **Смещение грифа.** `barOffset = (barOffsetXCm + nodeShift.dxCm, barOffsetYCm + nodeShift.dyCm)` см →
   px (y инвертируется: +dy вверх = −y на экране); `editedLoadKg = max(0, loadKg + eff.barWeightKg)`.
4. **Поза (жёсткие 2D-повороты, длины звеньев сохраняются).** `applyPoseEdits` работает по копии:
   корпус (наклон/поясница/таз/грудной — поворот верхней части вокруг середины таза), шея (C1–C7
   вокруг середины плеч), сдвиг таза, руки (плечо — `rotateJointForFlex` с ROM; луч локтей
   `elbowFlareDeg` — `rotateTowardAngle` + возврат предплечья = сохранение stack; локоть — сгибание
   с ROM; предплечье/кисть — stack/wrist), ноги (ТБС/колено — сгибание с ROM; вальгус — разведение
   коленей; голеностоп/пятка — подъём/опускание). Каждый кламп пишется в `romClamped`.
   Это 2D-кинематика на поворотах с сохранением длин; аналитический `solveTwoBoneIK` из
   `kinematics.ts` (закон косинусов + pole vector) используется в ретаргетинге/приседе; **итерация 12:**
   замкнутая цепь `closedChainIk` + `solveTwoBoneIk2D` (Two-Bone IK — эквивалент FABRIK 2 звеньев, 2D)
   в `video-whatif.ts` — см. раздел «Замкнутая цепь»; полный 3D-каскадный FABRIK/многосегментную
   замкнутую цепь **не заявлять** — оформлять как `requiresEngineExtension`.
5. **Углы.** `measureAngles` по факту и по правке: `elbowLeft/Right`, `shoulder…`, `hip…`, `knee…`,
   `ankle…`, `trunkFromVertical`, `elbowFlare…`, `forearmStack…`, `wristDeviation…`.
6. **Моменты.** `computeMoments` — статические моменты силы тяжести `Σ m·g·|x_сегмента − x_сустава|`
   по de Leva (M/F) + снаряд, `g = 9.80665`; `LEVER` в см. Инвариант DoD-9: `LUMBAR` (L4–L5) считается
   только по корпусу/голове/рукам/снаряду — без бёдер, голеней и стоп; `HIP` — тоже без нижних
   сегментов; `CERVICAL` — только голова (без снаряда). `joints[]` содержит `momentFactNm`,
   `momentEditedNm`, `deltaNm`, `leverFactCm`, `leverEditedCm`.
7. **Пучки.** `WHATIF_MUSCLES` — **32 пучка** (квадрицепс, ягодичные, аддуктор, хамстринги,
   разгибатели спины, широчайшие, трапеция, грудные, дельты, бицепс/брахиорадиалис, трицепс, голени,
   тибиалис, кор, сгибатель/разгибатель кисти). Спрос = Σ (вес сустава × момент) × акцент паттерна ×
   `geometry_modifiers` (ширина стойки, разворот носков, наклон скамьи, ширина хвата, flare локтей; темп/пауза/ROM
   на доли пучков не влияют — только параметры повтора). `beforePct`/`afterPct` — доли с округлением до 0.1 и подгонкой суммы **ровно к
   100.0%** (остаток добавляется к крупнейшему пучку); `beforeNm`/`afterNm` — модельный вклад (Н·м);
   `muscles` отсортирован по \|Δ%\|, затем \|ΔН·м\|, затем `bundleId`; `topMuscles` = первые 4.
8. **ErrorDiff.** `activeFact` и `activeEdited` по 9 кодам и `WHATIF_ERROR_RULES`:
   `elbow_flare_impingement > 75°`, `forearm_stack > 12°`, `wrist_extension > 25°`,
   `heel_lift > 1.5 см`, `butt_wink`: эффективный lumbar > 7.5° **только при** сгибании колена > 100°
   (`lumbarEffective = lumbarDeltaDeg + 0.5·pelvicTiltDeg`), `knee_valgus > 5°`,
   `|thoracic_kyphosis| > 10°`, `|pelvic_tilt| > 10°`, `|cervical_hyperextension| > 20°`.
   `resolved = activeFact \ activeEdited`, `introduced = activeEdited \ activeFact` (с `factValue`,
   `editedValue`, `threshold`, `thresholdRu`). `bar_drift`, `good_morning`, `max_shear` в
   `WHATIF_ERROR_RULES` не входят — они в `error_rules` упражнений/`scoring.ts`; не выдумывать для них
   коды ErrorDiff без явного расширения контракта и тестов.
9. **Параметры и сводка.** `parameters` (итоговый вес, хват, скамья, темп/пауза/TUT, ROM, смещение
   грифа, `noteRu` о том, что темп/пауза/ROM — параметры плана, а моменты пересчитаны на кадре с
   итоговым весом грифа; вальгус/стойка/носки — визуально во фронтальной проекции), `summaryRu`
   (человекочитаемо «Факт → Правка: …»), `noteRu = WHATIF_NOTE_RU` (или + «Недостаточно видимых
   точек…»), `edited = editCount > 0`, `weight` (округлённый вес на кадре).

## Матрица параметров и порогов

| Параметр/порог           | Диапазон/лимит                                                                    | Где                                    | Примечание                                                                     |
| ------------------------ | --------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------ |
| Каблук / подъём пятки    | `heelLiftCm ∈ [-3.5, 3.5]` см                                                     | `WHATIF_LIMITS`                        | ТЗ §5.7: виртуальный каблук 0–3.5 см (движок позволяет и опускать до −3.5)     |
| Разворот носков          | `toeOutDeg ∈ [-45, 45]°`                                                          | `WHATIF_LIMITS`                        | Модельный контроль 0–45° наружу                                                |
| Отведение локтей (flare) | дельта `elbowFlareDeg ∈ [-60, 60]°`; контроль 30–90°; ошибка импинджмента `> 75°` | `WHATIF_LIMITS` / `WHATIF_ERROR_RULES` | docs/1: управление 30–90°, импинджмент при > 75–80° → единый порог 75°         |
| Наклон скамьи            | `benchAngleDeg ∈ [0, 75]°`                                                        | `WHATIF_LIMITS`                        | Абсолютный угол                                                                |
| Хват                     | `gripWidthRatio ∈ [0.6, 1.4]`                                                     | `WHATIF_LIMITS`                        | 1 = как в видео                                                                |
| Вес грифа                | дельта `barWeightKg ∈ [-200, 300]` кг; итог `max(0, loadKg + Δ)`                  | `WHATIF_LIMITS`                        | Моменты пересчитываются с итоговым весом                                       |
| ROM                      | `romPct ∈ [50, 110]%`                                                             | `WHATIF_LIMITS`                        | 100 = факт                                                                     |
| Сплайн грифа             | 1–5 узлов, `barNodeCm ∈ [-30, 30]` см, `phasePct 0..100`                          | `clampBarNodes`                        | Узлы сортируются, Catmull–Rom проходит точно через них                         |
| ROM суставов             | ELBOW 5–180°, SHOULDER 0–180°, HIP 5–180°, KNEE 5–180°, ANKLE 40–180°             | `WHATIF_JOINT_ROM_DEG`                 | Кламп → `romClamped[]`                                                         |
| Импинджмент плеча        | `elbow_flare_impingement > 75°`                                                   | `WHATIF_ERROR_RULES`                   | `elbow_flare_max_deg`                                                          |
| Стек предплечья          | `forearm_stack > 12°`                                                             | `WHATIF_ERROR_RULES`                   | `forearm_stack_max_deg`                                                        |
| Залом кисти              | `wrist_extension > 25°`                                                           | `WHATIF_ERROR_RULES`                   | `wrist_extension_max_deg`; тест «было > 40° → нейтраль»                        |
| Отрыв пятки              | `heel_lift > 1.5 см`                                                              | `WHATIF_ERROR_RULES`                   | `heel_lift_max_cm`                                                             |
| Butt Wink                | `> 7.5°` при сгибании колена `> 100°`                                             | `WHATIF_ERROR_RULES`                   | `butt_wink_delta_deg`; в ТЗ встречались 7/7.5/8° — принято 7.5° (см. аддендум) |
| Вальгус колена           | `> 5°`                                                                            | `WHATIF_ERROR_RULES`                   | `knee_valgus_max_deg`; в ТЗ также 4.5 см — единый источник в градусах          |
| Грудной кифоз            | `\|Δ\| > 10°`                                                                     | `WHATIF_ERROR_RULES`                   | `thoracic_kyphosis_max_delta_deg`                                              |
| Наклон таза              | `\|Δ\| > 10°`                                                                     | `WHATIF_ERROR_RULES`                   | `pelvic_tilt_max_delta_deg`                                                    |
| Шея (C1–C7)              | `\|Δ\| > 20°`                                                                     | `WHATIF_ERROR_RULES`                   | `cervical_hyperextension_max_deg`                                              |

## Gaussian Temporal Blending

```
w(t) = exp( -(t - t0)^2 / (2 · σ^2) ),   σ = 0.25 · T_phase (по умолчанию T_phase = 2.4 с)
```

| Режим `WhatIfScope`                                                 | Вес на кадре                                               | Поведение                                                                                                     |
| ------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `frame` («Только этот кадр»)                                        | 1 на `anchorFrameIndex`, иначе 0                           | Точечная правка одного кадра                                                                                  |
| `phase` («Эта фаза», σ = 0.25·T_phase; по умолчанию в UI — `frame`) | `temporalWeight(\|tMs − anchorTMs\| / 1000, 0.25·T_phase)` | Плавное гауссово затухание к соседним кадрам; `w < 1e-4` → 0; дельты масштабируются, абсолюты — `1 + (v−1)·w` |
| `set` («Весь подход»)                                               | 1 на всех кадрах                                           | Правка действует на весь подход целиком                                                                       |

- Плавность: между соседними кадрами координаты не прыгают > 1 мм (тест); `w(t0) = 1`,
  `w(t0 ± σ) = e^(−0.5) ≈ 0.6065`, симметрия `w(Δt) = w(−Δt)`.
- Воспроизведение: отредактированная поза/3D Ghost на 60 FPS синхронно с видеорядом; Play не
  перезапускает CV.
- При смене scope/якоря UI пересчитывает `effectiveEditsAt`/`computeVideoWhatIf` на текущем кадре.

## Панель «Факт → Правка» (Live What-If HUD, ≤16 мс)

### MuscleDeltaList

- **Топ-4** (`result.topMuscles`): пучки с наибольшей дельтой (сортировка по \|Δ%\|, затем \|ΔН·м\|,
  затем `bundleId`) — бейджи «было % → стало %», `±Δ%` (п.п.), `±Δ Н·м`.
- **Полная таблица** (`result.muscles`, автосортировка «Больше → Меньше» по текущему вкладу/Δ):
  `nameRu`/`groupRu`, `beforePct → afterPct`, `deltaPct`, `beforeNm → afterNm`, `deltaNm`; при
  наличии зон ROM (bottom 0–33 / mid 34–66 / top 67–100) — показывать проценты в нижней, средней и
  верхней точках и кривую Bottom → Top (если UI считает по кадрам — не выдумывать числа вне
  `computeVideoWhatIf`).
- Σ `relativeSharePct` = 100.0% (±0.1) — гарантируется подгонкой остатка в `computeMuscleLoads`;
  проверять тестом.
- Синхронизация с 3D Heatmap: выбор/подсветка пучка в таблице ↔ `selectedBundleId`/raycast; смена
  правки → пересчёт `computeVideoWhatIf` → обновление Heatmap и таблицы за один кадр.
- Подписи честности: `noteRu`/`summaryRu` рядом с числами; «модельная оценка, Н·м — статический
  момент силы тяжести».

### ErrorDiff

- `errors.resolved` — зелёные бейджи «Устранённые ошибки» (снят импинджмент плеча, выровнена кисть,
  устранён кифоз T1–T12, Butt Wink, вальгус, отрыв пятки и т.д. — по фактическим кодам).
- `errors.introduced` — красные бейджи «Новые ошибки/риски» (например, пользователь разогнул спину
  сверх ROM, вывел кисть/предплечье, поднял пятки).
- `errors.activeFact` / `activeEdited` — для подсветки маркеров факта и правки.
- Клик по бейджу → `threshold`/`thresholdRu` + переход на кадр/подсветка сегмента (UI).

## UI-интеграция (студия видео)

- Точка входа: действие «Править технику (What-If)» в режимах Overlay/Split-Screen
  `BiomechanicsVideoPanel`/`BiomechanicsVideoStage` (итерация 11; сверять фактическое состояние UI).
- Манипуляторы: 2D-пины/слайдеры поверх кадра — локти/плечи/запястья, колени/бёдра, таз/позвоночник
  (APT/PPT, hip shift, наклон корпуса, L4–L5, T1–T12, C1–C7), стопы/каблук (ширина, носки наружу,
  подъём пятки), сплайн грифа 3–5 узлов; числовые поля/шаг — из `WHATIF_LIMITS`.
- Ghost: полупрозрачная фактическая поза + правленая поза (2D-оверлей в `BiomechanicsVideoOverlay`
  и/или 3D Ghost в `Biomechanics3DView` — только при активном табе `scene3d`, один WebGL-контекст).
- Undo/Redo и сброс — в UI-слое (история `VideoWhatIfEdits`), ядро остаётся чистым.
- Кнопка «Сохранить как целевой ориентир»: `buildWhatIfTargetCueJson({ edits, scope, anchorFrameIndex,
anchorTMs, exerciseSlug, result })` → сохранить в сессии (`edited_track_delta_json` /
  `is_target_cue = 1` в `store.ts`; см. `biomechanics-data-export`); загрузка —
  `parseWhatIfTargetCueJson` с проверкой `ok` и честным сообщением об ошибке.
- Доступность/UX: тап-таргеты ≥ 44px, `aria-*`, токены темы, `prefers-reduced-motion`, safe-area,
  RU-подписи; на маленьком экране 390×844 панель не перекрывает атлета (сворачиваемая), на 1440×900 —
  таблица + график; скриншоты — в `%TEMP%`.
- Хэндлы суставов на сцене (`BiomechanicsVideoStage`): `<g role="button" tabIndex={0} aria-label>`,
  клавиатура `←/↓` −2°, `→/↑/Enter/Space` +2°, drag с `pointerId`/mouse `buttons`/сброс по
  `pointerup`/`pointercancel`/выходу с вкладки; радиус зоны попадания `whatIfHitR` считается от ширины
  сцены (28–46 единиц viewBox 640×360 → ≥44 CSS px на телефоне); в активном What-If SVG получает
  `role="group"` (иначе `role="img"` скрыл бы кнопки от скринридера).
- Точность измерений: голеностоп без видимого носка → `null` (не выдуманный 0°); плечо/локоть/корпус
  считаются от ипсилатерального таза (как в `applyPoseEdits`), иначе во фронтальной проекции
  кламп и отчёт расходятся на 5–15°; `geometry_modifiers` по паттерну: скамья — только `PRESS`,
  хват — `PRESS/PULL/OLYMPIC`, постановка/носки — `SQUAT/HINGE/OLYMPIC`.

## Обязательные тесты

Файл `src/engines/biomechanics/__tests__/video-whatif.test.ts` (добавлять при изменении движка;
сейчас входит в `test:biomechanics` после добавления lead).

1. **Жим лёжа:** сведение локтей `elbowFlareDeg` (например, `-30°` при факте ~80°) → `elbowFlare`
   правки < 75° → `elbow_flare_impingement` в `resolved`; `wristExtDeg` для залома > 40° → нейтраль
   (`wrist_extension` снят); `elbowFlareDeg` за пределы `WHATIF_LIMITS` клампится.
2. **Присед:** `pelvicTiltDeg`/`lumbarDeltaDeg` (PPT) при сгибании колена > 100° → `butt_wink`
   снят/снижен; `kneeValgusDeg` (коррекция внутрь/наружу) → `knee_valgus` ≤ 5°; `heelLiftCm` 0 → 2.5 см
   → `heel_lift` показывается/снимается по порогу 1.5 см; `stanceWidthCm`/`toeOutDeg` меняют
   `geometry_modifiers` (аддуктор/ягодичные) и доли пучков переранжируются.
3. **Тяга:** `elbowFlareDeg`/`forearmStackDeg` и `thoracicDeltaDeg` (кифоз T1–T12) → `thoracic_kyphosis`
   снят при ≤ 10°, `forearm_stack` ≤ 12°; широчайшие/разгибатели перераспределяются.
4. **Неизменность OriginalTrack:** `frame.landmarks`, `barPx` и `edits` deep-equal до/после
   `computeVideoWhatIf`; `factPose` совпадает с исходными точками (с округлением); хэш/JSON факта не
   меняется; `emptyVideoWhatIfEdits()` → `isWhatIfEdited === false`, `editCount === 0`.
5. **Плавность Gaussian blending:** `temporalWeight(0, σ) = 1`, `temporalWeight(σ, σ) ≈ 0.6065`,
   `w(Δt) = w(−Δt)`, `w` убывает; `effectiveEditsAt` режимы `frame` (1/0), `phase` (вес масштабирует
   дельты; на `Δt = 2σ` ≈ 0.135), `set` (w=1 везде); между соседними кадрами `editedPose` Δ ≤ 1 мм.
6. **Детерминизм:** два вызова с одинаковым входом → идентичный `VideoWhatIfResult`
   (`JSON.stringify`), без `Date.now`/`Math.random`; `clampVideoWhatIfEdits` идемпотентен; `NaN`/`Infinity`
   в правках не дают `NaN` в результате.
7. **Бенчмарк onDrag:** 100 последовательных правок/кадров (симуляция drag) — среднее/пиковое время
   `computeVideoWhatIf` ≤ 16 мс/кадр (порог DoD-11); замерять `performance.now()` в тесте и печатать
   фактические числа в отчёт (не зашивать «красивые»).
8. **ROM Clamping:** правки с заведомо чрезмерным сгибанием/разгибанием не нарушают
   `WHATIF_JOINT_ROM_DEG`; `romClamped` непуст и перечисляет суставы; 0 анатомических нарушений.
9. **JSON `biomechanics.whatif.v1`:** `buildWhatIfTargetCueJson` → `parseWhatIfTargetCueJson` →
   `ok: true` и `value.edits` равен клампленым исходным; битый JSON/неверная схема/нет `edits` →
   `ok: false` с ошибкой; лишние поля игнорируются; `derived.topMuscles` ≤ 16.
10. **Пресеты:** `whatIfPresets()` непуст, id уникальны; `applyWhatIfPreset` мержит и клампит
    (например, `elbows_tucked` → `elbowFlareDeg: -25`), неизвестный id не падает.
11. **Σ `relativeSharePct` = 100.0 ± 0.1** на `feasible`-кадре; `muscles`/`topMuscles` отсортированы
    корректно; `errors.resolved`/`introduced` — непересекающиеся подмножества активных кодов.
12. **UI:** `biomechanics-video-whatif.test.tsx` (9) + `biomechanics-video-whatif-en.test.tsx` (6; итерация 16) + `biomechanics-video-studio.test.tsx` (6 табов) — переключатель What-If, drag-слайдер
    меняет числа панели, Ghost/подсветка, сохранение/загрузка target cue, сброс, disabled-состояния,
    честное пустое состояние без позы (`feasible: false`).

## Замкнутая цепь (Two-Bone IK, итерация 12)

- Флаг `closedChainIk: boolean` в `VideoWhatIfEdits` (default `false`, clamp `=== true`, входит в счётчик правок,
  JSON/пресеты/Gaussian): включает 2D-замкнутую кинематическую цепь.
- `solveTwoBoneIk2D` (экспорт) — аналитический 2-bone IK (эквивалент FABRIK для двух звеньев): пересечение
  окружностей L1/L2, выбор локтя/колена ближе к текущему, reach-clamp `[|L1−L2|+ε, L1+L2−ε]`; длины звеньев
  сохраняются (проверка <1e-6).
- Цели: кисти — каждая со своим смещением от точки грифа: `barDeltaPx` = `barOffsetX/Y` + сплайн на `phasePct`
  (фактовое запястье + `barDeltaPx`; хват сохраняется, в т.ч. во фронтальной проекции и без трека грифа
  `barPx=null`, где `barDeltaPx` — только смещение/сплайн); стопы — позиция голеностопа после stance-width и до
  hip/knee-поворотов («стопы на полу»).
- Результат: `VideoWhatIfResult.closedChain = { enabled, armsSolved, legsSolved, residualCm, reachClamped }`;
  углы/моменты/ErrorDiff считаются уже по IK-позе; `WHATIF_CLOSED_CHAIN_NOTE_RU` честно фиксирует: 2D, без
  3D-кинематики и реакций в суставах замкнутой цепи; `residualCm > 0` = цель недостижима (кламп по вылету: снаружи `[|L1−L2|+ε, L1+L2−ε]`, включая мёртвую зону).
- UI: кнопка `whatif-closed-chain` (`aria-pressed`) и строка `whatif-ik-info` в `BiomechanicsVideoWhatIfPanel`;
  reset/undo/redo и сохранение ориентира работают как с обычной правкой.
- Тесты: `video-whatif.test.ts` (39, +11: +7 база, +4 регрессии ревью; default off; торс → кисти на грифе; колено → стопы на опоре;
  недостижимый гриф +30 см → кламп/невязка; clamp/JSON/phase; детерминизм/immutability/`feasible=false`;
  бенчмарк с флагом); `biomechanics-video-whatif.test.tsx` (9, +2: тумблер/счётчик/info/summary/note/reset;
  undo/redo/сохранение/экспорт).

## EN-локализация UI (итерация 16)

- `src/ui/screens/TrainingScreen_parts/biomechanics-video-whatif-en.ts` — EN-словарь/трансляторы панели:
  `WHATIF_UI_EN` (72 ключа: охваты, 26 параметров, группы, быстрые суставы, подсказки, единицы,
  11 пресетов label+description, `parameters.noteRu`), `WHATIF_MUSCLE_NAME_EN` (32 пучка), `WHATIF_GROUP_EN`
  (15 групп), `WHATIF_ERROR_LABEL_EN` (9), `WHATIF_ERROR_THRESHOLD_EN` (8), `whatifSummaryEn`, `whatifNoteEn`,
  `whatifParamsNoteEn`, `whatifMuscleNameEn`, `whatifGroupEn`, `whatifErrorLabelEn`, `whatifErrorThresholdEn`,
  `whatifUiEn`; RU passthrough/fallback.
- `BiomechanicsVideoWhatIfPanel.tsx` переводит все статические строки/подсказки через `whatifUiEn`/`whatif-en`,
  пресеты/muscle rows/summary/note/error labels — через EN-трансляторы; `data-testid` прежние.
- **Движок `video-whatif.ts` в итерации 16 не менялся**: RU-поля (`noteRu`, `summaryRu`, `labelRu`, `thresholdRu`,
  `nameRu`) и JSON-экспорт `biomechanics.whatif.v1` остаются RU by design; неизвестные строки → RU-fallback.
- Тесты: `biomechanics-video-whatif.test.tsx` (9) + `biomechanics-video-whatif-en.test.tsx` (6).

## Итерация 17: What-If не менялся, слой повторов — рядом (дополнение)

- В итерации 17 редактор What-If (`BiomechanicsVideoWhatIfPanel.tsx`, движок `video-whatif.ts`,
  `MuscleDeltaList`, `ErrorDiff`, замкнутая цепь `closedChainIk`/Two-Bone IK, ручная правка
  `applyManualCorrectionWithFrames`) **НЕ менялся**; `export.ts`, `store.ts`, `vbt.ts`, `scoring.ts`,
  `cv-bar-tracker.ts`, `BiomechanicsI18n.ts`, `docs/2/*` — тоже. Существующие блоки (вердикт, дефекты,
  Safe Zone, полное тело, VBT-метрики, `.bv-act-list`, `whatif-*` ghost/хэндлы/`MuscleDeltaList`/`ErrorDiff`,
  ручная правка, Heatmap/пучки Motion Studio, 10 секций LabHub, оверлей/burn-in по умолчанию) — без
  изменений логики/строк/testid.
- **Правка локтей/суставов в видео по-прежнему пересчитывает нагрузку/мышцы существующим механизмом**
  (как до итерации 17): пользователь меняет положение локтя в видео → моменты/распределение по мышцам
  пересчитываются через What-If/closed-chain IK или ручную правку; существующая таблица дельт мышц/нагрузки
  остаётся источником истины для «где грузятся мышцы».
- Новый слой `identification`/`repAnalysis` (`cv-rep-analysis.ts`, `video-analysis-profiles.json`,
  адаптация `docs/2/biomechanics-video-analysis-spec.md`) — **read-only производный от текущего `result`**:
  пересчитывается после `applyManualCorrectionWithFrames` из обновлённых `frames`/`vbt` (углы локтя
  внизу/вверху, корпус, тайминги), не заменяя и не дублируя расчёт нагрузки мышц. What-If-превью **не
  мутирует `result`**. Карточка `biomech-rep-analysis` (`RepAnalysisCard`) добавляется **рядом** с
  существующими (в табе «Оценка» после VBT-брифа, ничего не скрывает/не заменяет); пороги чек-листа
  иллюстративны (не норматив/не диагноз), T-Bar Row — профиль видеоанализа, не 33-е упражнение каталога.
- Честные границы docs/2-дополнения прежние: стек TS/React/Capacitor/WASM (без Kotlin/Flutter/Rust/ONNX/SQLite),
  `DIAGONAL`/`SIDE_FRONT` → `cameraAngle: 'unknown'`, `hipsDisplacementCm` только при видимых ТБС (иначе `na`),
  последний повтор `squeezeMs` — `na`, реальное видео/устройство/60 FPS не проверялись; `showNumbers` в
  `BiomechanicsVideoOverlay.ts` по умолчанию false (прежний вывод байт-в-байт).

## Честные границы и частые ошибки

- **2D-модель, не 3D-моушен-кэпчур:** `elbowFlareDeg`/`kneeValgusDeg`/`heelLiftCm` — модельные
  правки проекции; в сагиттальной плоскости вальгус/стойка/носки не видны и влияют через
  `geometry_modifiers`; для фронтальных метрик передавать `plane: 'FRONTAL'` и честные точки.
- **Статические моменты:** нет ускорений/инерции/GRF — не называть «полной обратной динамикой» и не
  сравнивать Н·м с измерением силомера.
- **Proposed-пучки/группы:** `WHATIF_MUSCLES` (32) — модельная карта групп; для 107 пучков полного тела
  и 41 группы HQ-анатомии — приближение, не физиологическая сила.
- **Порог Butt Wink** действует только при сгибании колена > 100° (иначе 0/не активен); не убирать это
  условие.
- **Не подменять `factPose` результатом правки** и не передавать `editedPose` в CV-кэш/анализ как
  «факт»; `OriginalTrack` — единственный источник факта.
- **Нет UI-интеграции — не заявлять готовый DoD-11:** движок может быть зелёным по тестам, но приёмка
  итерации 11 требует UI-панели, тестов и бенчмарка onDrag (см. `biomechanics-stopgate`).

## Проверки

```bash
npm run type-check                 # tsgo --noEmit (fallback: type-check:tsc)
npm run test:biomechanics          # 34 файла / 698 тестов (движок 17/383 + UI 17/315); includes video-whatif.test.ts (39) + biomechanics-video-whatif.test.tsx (9) + biomechanics-video-whatif-en.test.tsx (6)
npm run test:biomechanics:coverage # итерация 17: движок 89.04% (замер до WS-D: 15/331 и 32/606) statements/lines; полный набор 87.78% (branches/functions <85%)
npm run verify:biomechanics        # he-verify biomechanics: 67 prod-файлов, 0 Python, без TODO/FIXME/NotImplementedError/Math.random (video-whatif.ts не менялся)
npm run verify:apk-design          # при UI/APK-правках (Rust CLI)
npx prettier --check <изменённые файлы>
git diff --check
```

Ссылки: `docs/1/ТЗ … §5.7, §8.3, DoD-11`, `.opencode/skills/biomechanics-cv-video/SKILL.md`,
`.opencode/skills/biomechanics-engine/SKILL.md`, `.opencode/skills/body-map/SKILL.md`,
`docs/BIOMECHANICS-TZ-ADDENDUM-2026-12-27.md`.

## Итерация 18 (29.12.2026)

- Движок `video-whatif.ts` и `BiomechanicsVideoWhatIfPanel.tsx` в итерации 18 не менялись; EN-заголовок панели получает `exerciseDisplayName(locale, exercise)` (QA EN: `Edits: 0`, 32 строки таблицы пучков; RU: `Правок: 0`, 32 строки).
- **Счётчики/проверки итерации 18:** `test:biomechanics` — **34 файла / 698 тестов** (движок 17/383 + UI 17/315), `npm run type-check` — exit 0, `verify:biomechanics` — **67 prod-файлов** (без изменений), `verify:apk-design` — OK, `test:biomechanics:coverage` — Statements/Lines **90.29%** (51533/57073), Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0 (функции ≥85%; branches <85% честно, без `v8 ignore`); build clean worktree — `✓ built in 1m 46s` промежуточная и финальная `✓ built in 11m 42s` при загруженной машине (PWA 393 entries / 98316.35 KiB); Chrome-QA RU/EN 390×844/1440×900 — `QA_ISSUES=0` (см. `docs/biomechanics-execution-report.md` §2).
