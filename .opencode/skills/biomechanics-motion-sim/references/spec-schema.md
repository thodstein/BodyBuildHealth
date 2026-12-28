# `MovementSimSpec` — схема спецификации движения (полное тело)

Спецификация — входные данные для симуляции, а не «магический» код. Её проверяет
`scripts/validate-motion-spec.mjs`, а движок/UI превращают в кадры и интерактив: `full-body.ts`
(`validateFullBodyMotionSpec`, `simulateFullBodyMotion`, `simulateFullBodyCurve`) и Motion Studio
`BiomechanicsMotionSim.tsx` + `BiomechanicsMotionSim.css` (5 табов, сцена, инспектор, график; секция `sim` в
`BiomechanicsLabHub.tsx`): по умолчанию HQ Open Anatomy 3D (`BiomechanicsOpenAnatomy3D`, статическая поза +
Heatmap по 41 группе из `FullBodyFrame`), опционально «Кинематика» (`BiomechanicsFullBody3D`, синтетический
риг 35/107 с анимацией по фазам) и SVG-фолбэк без WebGL; вкладка «Анатомия» — `BiomechanicsAnatomyPanel`.

Каталоги навыка:

- `full-body-joints.json` — 35 суставов/DOF-групп в 8 регионах (`head_neck`, `trunk`, `pelvis`,
  `shoulder_girdle`, `upper_limb`, `hand`, `lower_limb`, `foot`), с `dof[]` и `engine`-статусом.
- `full-body-muscles.json` — 107 пучков: 34 `existing` (совпадают с `MUSCLE_CATALOG`) + 73 `proposed`.

Копии каталогов для движка — `src/data/biomechanics/full-body-joints.json` и `full-body-muscles.json`
(держать идентичными references); пример спеки — `src/data/biomechanics/motion-sim/straight-punch.spec.json`.

## Поля верхнего уровня

| Поле                    | Тип                                  | Обязательно      | Смысл                                                                                          |
| ----------------------- | ------------------------------------ | ---------------- | ---------------------------------------------------------------------------------------------- |
| `schemaVersion`         | `1`                                  | да               | Версия схемы.                                                                                  |
| `id`, `slug`            | string                               | да               | Уникальные id/slug (`slug` — `[a-z0-9_-]`).                                                    |
| `titleRu`, `titleEn`    | string                               | `titleRu` да     | Название движения.                                                                             |
| `sourceText`            | string                               | да               | Дословное описание пользователя.                                                               |
| `modelScope`            | `FULL_BODY` \| `REGIONAL` \| `JOINT` | рекомендуется    | `FULL_BODY` требует `bodyCoverage` со всеми 8 регионами и объявленный сустав в каждом регионе. |
| `bodyCoverage`          | string[]                             | для FULL_BODY да | Регионы из `regions` каталога; без дублей, все 8 для FULL_BODY.                                |
| `discipline`            | string                               | да               | `GENERAL`/`BODYBUILDING`/`POWERLIFTING`/`WEIGHTLIFTING`.                                       |
| `plane`, `primaryPlane` | string                               | `plane` да       | `SAGITTAL`/`FRONTAL`/`DIAGONAL`/`TRANSVERSE`/`3D_APPROX`/`MULTI`; `primaryPlane` — основная.   |
| `durationSec`           | number (0, 20]                       | да               | Длительность цикла (как `cycleDurationSec` симулятора).                                        |
| `pullOnly`              | `true`                               | да               | Инвариант: мышцы создают только тягу.                                                          |
| `phases[]`              | objects ≥2                           | да               | `{ id?, labelRu, phasePct }`, 0…100, строго возрастает, первая 0, последняя 100.               |
| `timeline`              | object                               | да               | `{ durationSec, playPause: true, scrub: true, jointAngleHud: true, phaseLabels: true }`.       |
| `kineticChain`          | string[]                             | желательно       | Порядок звеньев цепи (опора → таз → корпус → плечо → … → эффектор).                            |
| `contacts`              | objects[]                            | желательно       | `{ segment, type: "ground"\|"target"\|…, side?: LEFT\|RIGHT\|BILATERAL\|MIDLINE }`.            |
| `joints[]`              | objects ≥1                           | да               | Суставы/DOF и кривые; см. ниже.                                                                |
| `engineExtensions`      | object                               | при расширении   | `{ joints[], dofs[], muscleBundles[], notes? }`.                                               |
| `muscles[]`             | objects ≥1                           | да               | Роли мышц, только `PULL`; см. ниже.                                                            |
| `assumptions[]`         | strings ≥1                           | да               | Допущения и условность чисел.                                                                  |
| `limitations[]`         | strings                              | желательно       | Что упрощено/не реализовано.                                                                   |
| `viewer`                | object                               | желательно       | `{ cameraPresets?, layers?, heatmap?, pullVectors?, ghostOverlay?, trajectory? }`.             |

**EN-поля (итерация 17, аддитивно, `full-body.ts`):** `FullBodyMotionPhase.labelEn?` (в `phases[]`),
`FullBodyMotionSpec.sourceTextEn?`, `assumptionsEn?`, `limitationsEn?` — опциональные; длины/порядок массивов
совпадают с RU (`assumptionsEn`/`limitationsEn` — по элементу на RU-строку; 5 спек: 31 `labelEn`, 5 `sourceTextEn`,
19 `assumptionsEn`, 14 `limitationsEn`); RU-поля байт-в-байт; `FullBodyFrame.phaseLabelEn?`/`modelNoteEn?` и
`resolvePhaseLabelEn` — в кадре. Валидатор `validate-motion-spec.mjs` EN-поля не требует; все 5 спек проходят `OK`.
Движковый `validateFullBodyMotionSpec` (итерация 17, после ревью): если EN-поля заданы — `sourceTextEn`/`phases[].labelEn`
должны быть строками, `assumptionsEn`/`limitationsEn` — массивами строк той же длины, что RU-поля (пустая строка
допустима = честный RU-fallback); тип `FullBodyMotionPhase` экспортирован из `full-body.ts`.

## `joints[]`

```json
{
  "joint": "SHOULDER",
  "dof": "horizontal_adduction",
  "role": "shoulder_horizontal_adduction_drive",
  "minDeg": -10,
  "maxDeg": 100,
  "requiresEngineExtension": true,
  "curve": {
    "keys": [
      { "phasePct": 0, "deg": 12 },
      { "phasePct": 55, "deg": 70 },
      { "phasePct": 100, "deg": 12 }
    ]
  }
}
```

- `joint` — ID из `full-body-joints.json` (7 legacy `JointKey` — подмножество); для мульти-DOF сустава
  `dof` обязателен (если не указан и у сустава один DOF — подставится; для engine-сустава без
  каталога используется `primary`).
- `dof` — ID из `meta.dof[].id`: `flexion_extension`, `abduction_adduction`,
  `internal_external_rotation`, `horizontal_adduction`, `axial_rotation`, `protraction_retraction`,
  `dorsiflexion_plantarflexion`, `pronation_supination` и т.д.
- `curve` — `{startDeg, bottomDeg, endDeg}` (как `JointCurve`) либо `{ keys: [{ phasePct, deg }] }`
  (0…100, по возрастанию, ≥2 точек). Значения конечные, |deg| ≤ 360, внутри `minDeg..maxDeg`.
- `side` (необязательно, `"LEFT" | "RIGHT"`) — асимметричная кривая для парного (`bilateral`) сустава
  (зашагивание, выпад, жим одной рукой и т.п.). Без `side` кривая применяется к обеим сторонам; side-кривая
  перекрывает general-кривую того же DOF **только для своей стороны**. Сторона без применимой кривой остаётся
  в кадре с `specified: false` и DOF объявленной пары. Дубликат ключа `JOINT.DOF.SIDE` и `side` у срединного
  сустава — ошибка; `engineExtensions.dofs` по-прежнему адресует DOF без стороны (`"JOINT.dof"`). Пример:
  `step-up.spec.json` (KNEE/HIP/ANKLE × LEFT/RIGHT).
- **Статус движка:**
  - Физическое ядро (обратная динамика) поддерживает 7 legacy primary DOF:
    `ANKLE.dorsiflexion_plantarflexion`, `KNEE.flexion_extension`, `HIP.flexion_extension`,
    `LUMBAR_L4_L5.flexion_extension`, `SHOULDER.flexion_extension`, `ELBOW.flexion_extension`,
    `WRIST.flexion_extension` → `requiresEngineExtension: false`. Это `LEGACY_JOINT_KEYS` (7) в
    `types.ts`; CLI-валидатор читает именно их.
  - Любой другой сустав/DOF → `requiresEngineExtension: true`; сустав (не из 7 legacy) — в
    `engineExtensions.joints`; не-основной DOF существующего сустава — в `engineExtensions.dofs`
    строкой `"JOINT.dof"`. `types.ts` уже содержит `FullBodyJointKey` (35 ID, включает 7 legacy) и
    `JointKey = FullBodyJointKey` (совместимый алиас), а `full-body.ts` рассчитывает все 35 суставов
    как кинематическое дерево и нормированную модельную оценку 107 пучков — но это **не** полная
    физика Ньютона–Эйлера для 28 новых суставов/73 proposed.
- `requiresEngineExtension: true` у primary legacy-сустава — ошибка (не помечай поддержанное
  расширением). `NOTE` валидатора об `engineExtensions` — честная граница сверх 7 legacy/34, а не
  ошибка схемы.

## `muscles[]`

```json
{
  "bundleId": "external_oblique",
  "role": "agonist",
  "joints": ["THORACIC_SPINE"],
  "lineOfAction": "PULL",
  "tensionSign": "NONNEGATIVE",
  "requiresEngineExtension": true,
  "note": "ротация/сгибание корпуса, тяга в сторону поворота"
}
```

- `bundleId` — из `full-body-muscles.json` (34 существующих/73 предложенных); несуществующий ID —
  ошибка. Предложенный пучок (`engine: "proposed"`) должен быть в
  `engineExtensions.muscleBundles` и иметь `requiresEngineExtension: true`; в `full-body.ts` он получает
  явно помеченную нормированную модельную оценку 0..1 (PULL, не Ньютоны и не физиологическая сила),
  `note` содержит «нормированная модельная оценка… не физиологическая сила».
- `role`: `agonist` | `antagonist` | `synergist` | `stabilizer`.
- `joints` — подмножество суставов, объявленных в `joints[]` спеки (можно указать только те, что
  важны для движения; не обязательно все из каталога).
- `lineOfAction` строго `"PULL"`; `tensionSign` строго `"NONNEGATIVE"`.
- Необязательные `expectedActivation` (0…1), `forceN`/`tensionN` (≥0) — только модельные/иллюстративные
  значения; для физиологических утверждений нужен источник.

## `engineExtensions`

```json
{
  "joints": ["THORACIC_SPINE", "SCAPULOTHORACIC", "PROXIMAL_RADIOULNAR"],
  "dofs": ["HIP.internal_external_rotation", "SHOULDER.horizontal_adduction"],
  "muscleBundles": ["external_oblique", "serratus_anterior", "pronator_teres"],
  "notes": "Физическое ядро (обратная динамика) — 7 legacy-суставов/34 пучка; слой полного тела full-body.ts даёт кинематику 35 суставов и нормированную модельную оценку 107 пучков (0..1, не Ньютоны); DOF/пучки сверх этого требуют расширения физического ядра/каталога и тестов."
}
```

Это не лазейка, а честная пометка: спеку можно валидировать и обсуждать до реализации, но
симуляция не должна делать вид, что этих степеней свободы/пучков уже достаточно для полной физики.

## Как спека ложится на существующий код

| Спека                                      | Существующий код                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `slug`, `titleRu/En`, `category`, `planes` | `ExerciseBiomechanicsConfig` (`types.ts`), генератор `scripts/build-biomechanics-exercises.mjs`                                                                                                                                                                                                                               |
| `joints[].curve` (legacy primary DOF)      | `ExerciseKinematicModel.jointCurves` (`JointCurve`), `simulateExercise` (`simulator.ts`)                                                                                                                                                                                                                                      |
| `joints[].curve` (все 35 суставов/DOF)     | `full-body.ts`: `evaluateFullBodyCurve`, `simulateFullBodyMotion`/`simulateFullBodyCurve`; кадр `FullBodyFrame` (35 суставов, 107 пучков)                                                                                                                                                                                     |
| `phases[].phasePct`                        | `SimulationParams.phasePct` 0…100, `phase`/`playing`/`speed` в `BiomechanicsLabHub.tsx` / `BiomechanicsMotionSim.tsx`                                                                                                                                                                                                         |
| `muscles[]` (existing)                     | `ExerciseBiomechanicsConfig.muscle_bundles`, `MUSCLE_CATALOG`, `computeMuscleActivations` (`muscles.ts`)                                                                                                                                                                                                                      |
| `muscles[]` (proposed)                     | `full-body.ts` — нормированная модельная оценка 0..1 (PULL); не входит в `MUSCLE_CATALOG`/физическое ядро                                                                                                                                                                                                                     |
| `durationSec`                              | `SimulationParams.cycleDurationSec` (0.5…20 с) и `FullBodyMotionSpec.durationSec`                                                                                                                                                                                                                                             |
| `timeline`/`viewer`                        | `BiomechanicsLabHub` (Play/Pause/слайдер/скорость), `BiomechanicsMotionSim` (Motion Studio: 5 табов `Сводка`/`Пучки`/`Суставы`/`Кривые`/`Методика`, HQ Open Anatomy 3D по умолчанию / «Кинематика» / SVG-фолбэк, инспектор, график), `Biomechanics3DView` (режим `exercise`: слои, Heatmap, векторы, траектория, камера, HUD) |
| `kineticChain`/`contacts`/`bodyCoverage`   | `full-body.ts`: `FullBodyFrame.contacts`, `centerOfMass`, `bodyCoverage`, `catalog`, `engineSupport`; UI — `BiomechanicsMotionSim` (Heatmap HQ по 41 группе через `activationByAnatomyKey`, таблица 20 суставов/DOF, 31 карточка пучков, график) + «Анатомия» (`BiomechanicsAnatomyPanel`, 147/41)                            |
| `engineExtensions`                         | `validateFullBodyMotionSpec` + `validate-motion-spec.mjs`; честная пометка сверх 7 legacy/34 (физическое ядро)                                                                                                                                                                                                                |

Полное тело в движке — **кинематико-нормированный слой** (`full-body.ts`): 35 суставов/107 пучков
считаются детерминированно, но полная обратная динамика моментов/GRF остаётся для 7 legacy-суставов/34
пучков. В Motion Studio 3D полного тела есть в двух вариантах: **HQ Open Anatomy 3D** по умолчанию
(`BiomechanicsOpenAnatomy3D`: open-anatomy-3d, 147 структур/41 группа мышц, ~1.03 млн треуг., Meshopt,
статическая анатомическая поза — меняются только Heatmap/выбор, не анимация по фазам; CC BY 4.0 —
BodyParts3D/HuBMAP/MakeHuman) и опциональная **«Кинематика»** (`BiomechanicsFullBody3D` — синтетический риг
35 костей/107 пучков с анимацией по фазам); без WebGL — SVG-фолбэк. `Biomechanics3DView` (режим `exercise`)
по-прежнему ставит позу/силы упражнения из legacy `SimulationFrame` (`selectedBundleId` для HUD передаётся,
`fullBodyFrame` не передаётся). Маппинг Heatmap групповой (41 группа vs 107 пучков; часть proposed-групп без
меша), поэтому `activationByAnatomyKey`/`anatomyKeysForGroupId` — групповая модельная оценка, не по пучкам.

Если поле/сустав/DOF не имеет аналога в legacy-модели (поворот корпуса, лопатка, ключица, предплечье,
кисть, стопа, ВНЧС), это повод для **явного** расширения физического ядра или честной пометки
`engineExtensions`/`requiresEngineExtension`, а не для тихой подмены смысла.
