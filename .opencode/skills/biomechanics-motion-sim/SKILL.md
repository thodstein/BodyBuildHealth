---
name: Biomechanics Motion Simulation (текст → анатомическая симуляция)
description: 'Строит интерактивную анатомическую симуляцию движения по текстовому описанию для модуля биомеханики BodyBuildHealth: полное тело (все регионы, суставы/DOF, мышцы), фазы, кривые углов, мышцы только с тягой, пауза/перемотка, HUD углов, Motion Studio (HQ Open Anatomy 3D + «Кинематика» + SVG-фолбэк), анатомия/позы/видео-студия в лаборатории и проверки; работает совместно с 3D-навыком body-map и Биомеханика-лабораторией в «Интеллектуальных тренировках». Используй, когда просят «симулировать удар/движение/технику по описанию», «мышцы тянут, а не толкают», «углы суставов на таймлайне», «полное тело/все суставы» или расширить `src/engines/biomechanics` новым паттерном/анатомией.'
---

# Biomechanics Motion Simulation: текст → интерактивная анатомическая симуляция (полное тело)

Навык превращает словесное описание движения (удар, бросок, присед, тяга, замах, походка, жим,
разворот) в **детерминированную спецификацию движения** и доводит её до интерактивной симуляции в
нашем модуле биомеханики (`src/engines/biomechanics/`, `BiomechanicsLabHub.tsx`,
`Biomechanics3DView.tsx`) — вкладка «🧬 Биомеханика · пучки мышц · видеоанализ» в
«Интеллектуальных тренировках».

Ключевая идея, которую симуляция обязана показывать честно: **мышца умеет только тянуть** (создавать
натяжение по линии прикрепления). Движение в противоположную сторону получается за счёт вращения
сустава, антагониста, инерции или внешней силы. Нельзя рисовать «толкающую мышцу», подменять физику
скриптовой анимацией или придумывать анатомические числа.

> **27.12.2026 — редактор 3D-роликов и `side`-кривые:** формат `FullBodyMotionSpec` расширен необязательным
> `side: 'LEFT' | 'RIGHT'` у `joints[]` (только парные суставы; side-кривая перекрывает general того же DOF
> только для своей стороны; кадр по-прежнему содержит 35 суставов, отсутствующая сторона —
> `specified: false`; валидаторы TS и CLI проверяют `side` и дубликаты `JOINT.DOF.SIDE`). Добавлены
> `src/data/biomechanics/motion-sim/step-up.spec.json` (зашагивание на тумбу, 8/8 регионов, 6 side-кривых,
> 15 суставов/DOF, 26 пучков) и навык `biomechanics-clip-editor` (`clip-edit.ts`, секция «🎬 3D-ролик» в
> лаборатории): высота тумбы, углы суставов (локоть/туловище/…), динамика/пауза, траектория таза, экспорт
> видео/PNG/JSON. Актуальный прогон: `test:biomechanics` — 34 файла / 698 тестов (итерация 18; движок 17/383 + UI 17/315), guard 67 prod-файлов; EN Motion Studio (`biomechanics-motion-en.ts`, EN-поля `full-body.ts`/5 JSON-спек), ROM-справочник 44/65 DOF, HMR-ретаргет 48 aim-костей / 24 из 35 / 11 не поддержаны; `test:biomechanics:coverage` — движок 89.04% (замер до WS-D: 15/331 и 32/606) statements/lines, полный набор 87.78% (branches/functions <85%); итоговый прогон 33/640 — 88.09% / 78.3% / 78.18%.

## Когда применять

- «По описанию движения построй интерактивную анатомическую симуляцию» (удар, бросок, присед, тяга,
  жим, разворот корпуса, походка, упражнение и т.п.).
- «Покажи фазы, углы каждого сустава, какие мышцы тянут и когда», «полное тело / все суставы», «мышцы
  тянут, а не толкают», «таймлайн/пауза/перемотка».
- «Добавь новый паттерн/упражнение в биомеханику», «расширь анатомию/3D-модель», «сделай
  биомеханический инструмент качественнее».
- Любая работа в `src/engines/biomechanics/**`, `BiomechanicsLabHub.tsx`, `BiomechanicsMotionSim.tsx`,
  `BiomechanicsOpenAnatomy3D.tsx`, `BiomechanicsFullBody3D.tsx`, `BiomechanicsAnatomyPanel.tsx`,
  `BiomechanicsPosesPanel.tsx`, `Biomechanics3DView.tsx`, `BiomechanicsVideoPanel.tsx`,
  `public/models/anatomy_athlete.glb`, `public/models/open-anatomy-*.glb`, `public/biomechanics/*`,
  `scripts/*biomechanics*`.

## Когда не применять

- Медицинская диагностика, назначение лечения, реабилитационные дозы. Симуляция — биомеханическая
  модель/скрининг, не диагноз; при травме — safety gate и направление к специалисту.
- Выдуманные анатомические числа (ROM, момент/плечо, сила, активация) без источника. Нет источника —
  помечай «модельная/иллюстративная гипотеза» и проверяй через `research`/PubMed/DOI.
- Копирование чужих ассетов/кода без лицензии и атрибуции (см. `body-map` для 3D-ассетов).

## Работа в паре с 3D-навыком `body-map`

Для любых задач с 3D-моделью, полным телом, `anatomy_athlete.glb`, слоями/Heatmap, картой мышц или
GLB-ассетами **загружай оба навыка**: `biomechanics-motion-sim` + `body-map`.

- `biomechanics-motion-sim` отвечает за **движение**: фазы, временные кривые, суставы/DOF, мышцы
  (только тяга), валидатор спецификации, симуляцию и таймлайн.
- `body-map` отвечает за **анатомию/3D-представление**: реальный риггированный `.glb`, 2D-карту
  мышц, соответствие `MuscleKey`/пучков/костей, лицензии и правила ассетов, доступность, совместную
  работу с `BiomechanicsLabHub`/`Biomechanics3DView`.
- Полный контракт 3D-рига и пайплайна ассетов: `body-map/references/3d-anatomy-rig.md`.
- Если задача меняет и модель движения, и 3D-ассет/риг — правь оба слоя согласованно, с тестами и
  guard-скриптом; не создавай второй WebGL-рендер и не подменяй `.glb` примитивами.

## Жёсткие правила проекта

- **R1:** никакого Python в репозитории; генераторы/проверки — только Node.js/TypeScript.
- **R2:** offline-first; симуляция не должна требовать сеть. Внешние ассеты — только локальные.
- **R3:** без `Math.random()` и `Date.now()` в пути построения кадров; одинаковый `phasePct` даёт
  одинаковый кадр. Нет `TODO/FIXME/NotImplementedError` и пустых `catch` в production-коде.
- **R5:** только реальные `.glb`: риггированный `public/models/anatomy_athlete.glb` (2.44 МБ, 109
  sub-mesh, 35 костей, 107 `muscle_*`, 0 primitive) и HQ-анатомия `public/models/open-anatomy-{male,female}.glb`
  (7.61/8.13 МБ, Meshopt+quantization, ~1.03 млн треуг., 128 (male) / 133 (female) мешей, 147 структур/41 группа мышц, статическая
  поза, CC BY 4.0 — атрибуция `OPEN_ANATOMY_ATTRIBUTION.md`; GLB/каталог/атрибуция проверяются guard и 2 файловыми тестами); никаких процедурных Sphere/Cylinder/Capsule/
  Box-заглушек вместо анатомии. Если 3D-ассет не поддерживает новую степень свободы — честно пометь
  упрощение или расширь риг/модель с тестами.
- **Существующие API:** переиспользуй `kinematics.ts` (кватернионы, Two-Bone IK, ROM clamp),
  `inverse-dynamics.ts`, `muscles.ts` (`MUSCLE_CATALOG`, `computeMuscleActivations`),
  `simulator.ts` (`simulateExercise`, `simulateExerciseCurve`), `full-body.ts` (`validateFullBodyMotionSpec`,
  `simulateFullBodyMotion`, `simulateFullBodyCurve`, `FullBodyFrame`), `poses.ts` (позы бодибилдинга: 9 —
  2 reference `double_biceps_front`/`double_biceps_back`, 6 measure `side_chest`/`triceps_side`/`lat_spread_front`/
  `lat_spread_back`/`abs_thigh`/`most_muscular` без вердикта, `free`),
  `open-anatomy-map.ts`, `Biomechanics3DView`/`BiomechanicsLabHub`/`BiomechanicsMotionSim`/
  `BiomechanicsOpenAnatomy3D`/`BiomechanicsFullBody3D`/`BiomechanicsAnatomyPanel`/`BiomechanicsPosesPanel`.
  В `poses.ts` углы считаются в пиксельном/аспект-пространстве: `PoseFrameSize` (`{width,height}` или
  `{aspect}`) — 3-й опциональный аргумент `evaluateBodybuildingPose`/`angleDeg` (дефолт 1:1); панель
  передаёт реальные размеры кадра (`videoWidth/Height`, `naturalWidth/Height`), при `valueDeg === null`
  подсказка «Угол не рассчитан — проверьте кадр и видимость точек…»; `PoseDefinition.viewHintRu` +
  `poseViewHintRu(poseId)` дают честный ракурс выбранной позы (спереди/произвольный для
  `double_biceps_front`/`lat_spread_front`/`abs_thigh`/`most_muscular`, сзади для `double_biceps_back`/
  `lat_spread_back`, сбоку для `side_chest`/`triceps_side`, произвольный для `free`) — его используют
  `emptyResult`/no_person tips, статусы панели, пустая сцена и «Как снять кадр»; экспорт результата позы
  JSON/CSV — локально в `BiomechanicsPosesPanel` (в APK — `saveTextFileApk`, на web — `Blob` +
  `URL.createObjectURL` + `<a download>`, отложенный `revokeObjectURL` через `setTimeout(..., 0)`).
  В `open-anatomy-map.ts` —
  `comToOpenAnatomyPosition` (`{x:-z,y,z:x}` без зеркалирования, `z>0` справа → `x<0`), `shoulder: []`
  (не дельты), `ANATOMY_CATEGORY_LABELS_RU`/`anatomyCategoryRu` (12 категорий).
- **Не трогай** чужие WIP-файлы; коммит/push — только по явной просьбе пользователя.
- Проверки после правок: `npm run type-check`, `npm run test:biomechanics`, `npm run verify:biomechanics`,
  при UI — `npm run verify:apk-design` и визуальный QA; при изменении ассетов/каталога —
  `npm run build:biomechanics-assets`; `npx prettier --check` и `git diff --check`.

## Полное тело: модель и каталоги

Навык покрывает **всё тело**, а не только 7 legacy-суставов физического ядра:

- `references/full-body-joints.json` — **35 суставов/DOF-групп в 8 регионах**:
  `head_neck` (4: ВНЧС, кранио-цервикальный, атланто-аксиальный, шейный отдел),
  `trunk` (4: грудной/поясничный отделы, L4–L5, рёберно-позвоночные),
  `pelvis` (2: крестцово-подвздошный, лонное сочленение),
  `shoulder_girdle` (3: грудино-ключичный, акромиально-ключичный, лопаточно-грудной),
  `upper_limb` (4: плечевой, локтевой, проксимальный и дистальный лучелоктевые),
  `hand` (7: лучезапястный, ПКС/ПМС/МФС большого пальца, ПФС/СФС/ДФС пальцев),
  `lower_limb` (6: тазобедренный, коленный, пателлофеморальный, проксимальный/дистальный
  тибиофибулярные, голеностопный),
  `foot` (5: подтаранный, поперечно-предплюсневый, предплюсне-плюсневые, плюснефаланговые, МФС
  пальцев).
- У каждого сустава есть `dof[]` (ось/плоскость/подпись) и `engine`:
  `supported: true` только у 7 legacy `JointKey`/`LEGACY_JOINT_KEYS` (`ANKLE, KNEE, HIP, LUMBAR_L4_L5,
SHOULDER, ELBOW, WRIST`) и только для их **primary DOF**; остальные 28 суставов и все не-основные DOF
  помечены `requiresEngineExtension: true`. В `types.ts` `FullBodyJointKey` уже содержит 35 ID
  (`JointKey = FullBodyJointKey` — совместимый алиас, 7 legacy — подмножество), а каталог упражнений
  валидирует 7 legacy.
- `references/full-body-muscles.json` — **107 пучков**: 34 существующих (`engine: "existing"`,
  синхронно с `MUSCLE_CATALOG`) + 73 предложенных для полного тела (голова/шея, глубокие мышцы
  корпуса и таза, ротаторная манжета, предплечье/кисть, глубокая ротация бедра, стопа). Это
  таксономия ID/групп/суставов без выдуманных moment arms/ROM/активаций. Копии каталогов для движка —
  `src/data/biomechanics/full-body-joints.json` и `full-body-muscles.json` (идентичны references).
- Полнота тела в спеке: `modelScope: "FULL_BODY"` + `bodyCoverage` со всеми 8 регионами (и объявленным
  суставом в каждом регионе); для локальных движений допустим `REGIONAL`/`JOINT`.
- **Правило честности:** физическое ядро (обратная динамика) считает 7 legacy-суставов и 34 пучка.
  Слой полного тела `full-body.ts` (итерация 3) даёт **кинематику 35 суставов и нормированную модельную
  оценку 107 пучков** (0..1, PULL, не Ньютоны и не физиологическая сила), но **не** полную обратную
  динамику Ньютона–Эйлера для 28 новых суставов/73 proposed. `requiresEngineExtension` в спеке остаётся
  честной пометкой «сверх 7 legacy/34»; в кадре `FullBodyFrame.engineSupport` для `straight-punch` —
  `{supportedJoints: 7, extensionJoints: 13}`.

## Пайплайн (0–7)

### 0. Pre-flight (только чтение)

1. Прочитай `docs/biomechanics-execution-report.md`, `docs/biomechanics_integration_plan.md`,
   `references/engine-and-ui-contract.md`, `body-map/references/3d-anatomy-rig.md` этого же репо.
2. Посмотри `src/engines/biomechanics/{types,simulator,kinematics,muscles,exercises,full-body,poses,glb}.ts`,
   `Biomechanics3DView.tsx`, `BiomechanicsMotionSim.tsx` (+ `.css`), `BiomechanicsOpenAnatomy3D.tsx`,
   `BiomechanicsFullBody3D.tsx`, `BiomechanicsAnatomyPanel.tsx`, `BiomechanicsPosesPanel.tsx`,
   `BiomechanicsLabHub.tsx`, `src/data/biomechanics/open-anatomy-map.ts`, `scripts/build-biomechanics-assets.mjs`,
   `scripts/build-biomechanics-exercises.mjs`, `tools/he-verify/src/biomechanics.rs`.
3. Проверь `git status` — не затирай чужие незакоммиченные правки (модуль биомеханики может быть
   в параллельной сессии).

### 1. Текст → `MovementSimSpec` (JSON, полное тело)

Скопируй полную структуру из `examples/straight-punch.spec.json` (или создай по
`references/spec-schema.md`) в `src/data/biomechanics/motion-sim/<slug>.json` — папка уже есть, это библиотека из 5
валидированных FULL_BODY-спек: `straight-punch.spec.json` (её использует UI/тесты Motion Studio), `step-up.spec.json`
(3D-ролик/clip), `barbell-back-squat.spec.json` (`barbell_back_squat_high_bar`), `barbell-bench-press.spec.json`
(`barbell_bench_press_flat`), `barbell-deadlift.spec.json` (`barbell_deadlift_conventional`). `motion-specs.test.ts` (6)
валидирует все 5 и симулирует их (35 суставов/107 пучков, PULL ≥0, детерминизм); углы новых спек — иллюстративная
модель (assumptions/limitations, не измерение/не норма); в Motion Studio — селектор `motion-spec-select` (5 спек; дефолт `straight_punch_right`, `motion-spec-listbox`/`motion-spec-option-<slug>`/`motion-spec-title`, переключение пересчитывает кадры/фазы/пучки/сводки, EN `titleEn`).

Заполни:

- `sourceText` — дословное описание пользователя; не подменяй пересказом.
- `modelScope` (`FULL_BODY`/`REGIONAL`/`JOINT`), `bodyCoverage` (8 регионов для FULL_BODY),
  `plane`/`primaryPlane`, `durationSec`, `phases` (0…100%, подписи: стойка → загрузка → разгон →
  контакт → возврат).
- `kineticChain` (порядок звеньев от опоры/контакта к конечному эффектору), `contacts` (опора/цель,
  сторона).
- `joints[]`: `{ joint, dof, role, minDeg, maxDeg, requiresEngineExtension?, curve }`. Для
  мульти-DOF сустава (`THORACIC_SPINE`, `HIP`, `SHOULDER`, `WRIST`, `FINGER_MCP`, …) **обязательно
  указывай `dof`** из `full-body-joints.json`; кривые `startDeg/bottomDeg/endDeg` или `keys[]`
  (`phasePct` по возрастанию, `deg`).
  - Поддерживаемый текущим движком primary DOF: `ANKLE.dorsiflexion_plantarflexion`,
    `KNEE.flexion_extension`, `HIP.flexion_extension`, `LUMBAR_L4_L5.flexion_extension`,
    `SHOULDER.flexion_extension`, `ELBOW.flexion_extension`, `WRIST.flexion_extension`.
  - Всё остальное: `requiresEngineExtension: true`; новые суставы — в `engineExtensions.joints`,
    не-основные DOF существующих суставов — в `engineExtensions.dofs` (`"SHOULDER.horizontal_adduction"`).
- `muscles[]`: только `bundleId` из `full-body-muscles.json`; роль (`agonist/antagonist/synergist/
stabilizer`), суставы (должны быть объявлены в `joints`), `lineOfAction: "PULL"`,
  `tensionSign: "NONNEGATIVE"`. Предложенные пучки — в `engineExtensions.muscleBundles` с
  `requiresEngineExtension: true`.
- `assumptions[]` и `limitations[]` — что упрощено (2D/плоскость, отсутствующие DOF, условные углы,
  3D-перенос сил). Физиологическое число/ROM/угол — только с проверяемым источником (`research`,
  PubMed/DOI) или пометкой «иллюстративно».
- `timeline`/`viewer` — пауза/перемотка, HUD углов каждого сустава, подписи фаз, Heatmap/векторы
  тяги, камеры/слои.

### 2. Валидация спецификации

```bash
node .opencode/skills/biomechanics-motion-sim/scripts/validate-motion-spec.mjs <path-to-spec.json>
```

Скрипт проверяет схему, фазы, конечность углов, соответствие `full-body-joints.json`/`muscles.json`,
`FULL_BODY`-покрытие 8/8 регионов, `lineOfAction: PULL`, неотрицательное натяжение,
`requiresEngineExtension` + `engineExtensions.{joints,dofs,muscleBundles}`. `knownEngineJoints()`
читает `LEGACY_JOINT_KEYS` из `types.ts` — 7 legacy primary DOF. `NOTE` об `engineExtensions` — не
ошибка, а честная граница: расширение сверх 7 legacy `JointKey`/34 пучков; в движке это
кинематико-нормированный слой `full-body.ts` (35 суставов/107 пучков, не полная физика ОД).

Пример `straight-punch.spec.json` валиден (exit 0):

```
OK: straight_punch_right — FULL_BODY, тело 8/8, 6 фаз, 20 суставов/DOF (поддерживаемых 7), 31 мышц, 1.6s, pullOnly=true
NOTE: расширение движка (engineExtensions, 31): ... — сверх 7 legacy JointKey/34 пучков; в движке это кинематико-нормированный слой full-body.ts (35 суставов/107 пучков, не полная физика ОД).
```

Ошибки исправь до кода; `NOTE` — сигнал, что без расширения физического ядра возможна только явно
упрощённая/нормированная модель.

### 3. Выбери путь интеграции

**A. Движение укладывается в существующую модель упражнения** (legacy 7 суставов, штанга/гантели/блоки,
сагиттальная/фронтальная плоскость):

- Конфигурацию добавляй в генератор `scripts/build-biomechanics-exercises.mjs`, не редактируй
  сгенерированные `src/data/biomechanics/exercises.json` и `public/biomechanics/exercises.json` руками;
  затем `npm run build:biomechanics-assets`.
- Симуляция: `simulateExercise({ exercise, anthropometry, phasePct, ... })` и
  `simulateExerciseCurve(...)`; в `SimulationFrame` есть `pose.angles`, `pose.jointAngles`, `dynamics`,
  `activations`, `heatmap`.
- UI: `BiomechanicsLabHub.tsx` уже умеет выбирать упражнение, `phase`/`playing`/`speed`, передаёт
  `SimulationFrame` в `Biomechanics3DView` (слои, Heatmap, силы, траектория, Ghost, камеры).

**B. Движение/анатомия выходит за legacy-модель упражнения** (удар, бросок, ротация корпуса, полный
body, лопатка/ключица, предплечье, кисть, стопа):

- Слой полного тела уже реализован: `src/engines/biomechanics/full-body.ts` — `FULL_BODY_REGIONS/JOINTS/
MUSCLES`, `evaluateFullBodyCurve(curve, phasePct)` (start/bottom/end + `keys[]`, clamp 0..100),
  `validateFullBodyMotionSpec(spec)` (не бросает, возвращает `errors[]`), `simulateFullBodyMotion(spec,
phasePct, opts)` (бросает понятную ошибку на невалидной спеке), `simulateFullBodyCurve(spec, {stepPct?,
durationSec?, anthropometry?})` (по умолчанию шаг 5 → 21 кадр; UI — шаг 1 → 101 кадр). `FullBodyFrame`:
  `phasePct`, `tSec`, `durationSec`, `phaseLabel`, `modelScope`, `bodyCoverage`, `joints[]` (35 уникальных:
  `specified:true` + нулевые `specified:false`; парные LEFT/RIGHT, срединные MIDLINE), `muscles[]` (все 107;
  незаявленные — `role:'idle'`, tension/activation 0), `centerOfMass`, `contacts[]`, `catalog 35/107/8`,
  `engineSupport`, `modelNote`. Спека кладётся в `src/data/biomechanics/motion-sim/<slug>.json` (пример —
  `straight-punch.spec.json`).
- Это **кинематико-нормированный слой**: мышцы только PULL, `tensionNorm`/`activationNorm` 0..1 (не
  Ньютоны и не физиологическая сила), `pullLine {origin, insertion}` (вектор в UI — insertion → origin).
  Existing-пучки берут коэффициенты из `MUSCLE_CATALOG` (`getBundleDef`/`momentArmAt`/
  `normalizedFiberLength`/`forceLengthFactor`), proposed — явно помеченная нормированная модельная оценка
  (`note` содержит «нормированная модельная оценка… не физиологическая сила»). Полная обратная динамика
  GRF/CoP и моменты 13 строк (12 суставов конечностей + голова `CRANIO_CERVICAL` MIDLINE) — `summarizeFullBodyDynamics` (итерации 12, 15; de Leva Table 4); 28 суставов каталога/полный 3D-тензор/момент-плечи proposed — остаётся; legacy-ОД — 7 суставов/32 упражнения; для физики новых суставов расширяй
  `kinematics.ts`/`inverse-dynamics.ts`/`muscles.ts` (`MUSCLE_CATALOG`) с проверяемыми источниками и
  тестами, обновляя `engine.supported` в `full-body-joints.json`/`full-body-muscles.json` (и копиях в
  `src/data/biomechanics/`).
- UI полного тела: `BiomechanicsMotionSim.tsx` + `BiomechanicsMotionSim.css` (`Motion Studio`, scoped `.bm-*`,
  тёмный blueprint в любой теме) встроен в `BiomechanicsLabHub.tsx` в секции `sim` (`data-biomech-motion-sim-block`);
  в `sim` два взаимоисключающих режима (один WebGL-контекст): `fullbody` (Motion Studio) и `exercise`
  (3D-вьюер упражнения), переключатель `biomech-sim-mode-fullbody|exercise`. Шапка (хлебные крошки, чипы
  `FULL_BODY`, `PULL-only`, `35 суставов · 65 DOF`, `107 пучков`, `8/8 регионов`), 5 табов
  (`role=tablist/tab/tabpanel`, `aria-selected`, Arrow/Home/End; панели в DOM, неактивные `hidden`;
  `motion-tab-*`/`motion-panel-*`): `Сводка`, `Пучки (31)`, `Суставы (20)`, `Кривые`, `Методика`.
  В «Сводке»: `motion-region-summary` (8 регионов, модельная оценка 0..1 + топ-5) и `motion-gravity-summary`
  (ЦМ: путь/размах/ΔE в Дж; 13 строк = 12 суставов `SHOULDER/ELBOW/WRIST/HIP/KNEE/ANKLE × LEFT/RIGHT` + `CRANIO_CERVICAL` MIDLINE (итерация 15), статический момент
  силы тяжести дистальных сегментов `maxAbsMomentNm` Н·м, de Leva 1996, без инерции/внешнего веса/активных мышц —
  не «момент в суставе»; проп `anthropometry` от LabHub → кривая и сводка считаются на антропометрии профиля).
  **Итерация 12:** карточка `motion-dynamics-summary` — `summarizeFullBodyDynamics`: пик GRF (вектор/вертикаль),
  CoP x (размах), пик ускорения ЦМ и таблица 13 строк (пик |M|, фаза, вклад инерции, масса дистальной цепи; подпись MIDLINE — «срединная»/`midline`) +
  `motion-dynamics-note` (модельная оценка по конечным разностям, de Leva 1996, без силомера/внешнего веса, не диагноз).
  Сцена `motion-stage`:
  - **по умолчанию HQ Open Anatomy 3D** (`motion-stage-hq`, `data-scene="webgl-hq"`): `BiomechanicsOpenAnatomy3D`
    (`motion-anatomy-3d`/`open-anatomy-canvas`) — open-anatomy-3d (147 структур, 128 (male) / 133 (female) мешей, 41 группа мышц,
    ~1.03 млн треуг., Meshopt+quantization), статическая анатомическая поза; Heatmap по 41 группе из
    `FullBodyFrame` (`activationByAnatomyKey`), выбранная группа amber `#fbbf24`, flesh `#9b4a3f`, слои
    кожа/скелет/мышцы (органы/сосуды/нервы по умолчанию скрыты), пол M/F; 3 ракурса `3/4 | Сбоку | Спереди`
    (`motion-view-oblique|side|front`), тумблеры Метки/Тяга/ЦМ/Сетка (`motion-toggle-labels|pull|com|grid`),
    зум 1..2.2 `motion-zoom-in|out|fit` (цели ≥44px), raycast по мышцам → выбор; в jsdom/без WebGL — fallback
    `open-anatomy-fallback` и прежний SVG (`data-scene="svg-fallback"`).
  - **опционально «Кинематика»** (`motion-stage-kinematic`): `BiomechanicsFullBody3D` — синтетический риг
    `anatomy_athlete.glb` (35 костей/107 пучков) с анимацией по фазам; живой риг HQ `human-muscle-rig` v1.2.0 в «Анатомии» (`anatomy-mode-live`, LBS, 118 суставов, 8 клипов, 28/28 групп движка, 102/107 пучков — итерация 15); SVG-сцена (`motion-svg` 600×460) с
    3 ракурсами, силуэтом, линиями тяги (порог `motion-pull-threshold` 0..0.5 + `motion-pull-counter`),
    «брюшком»/выноской выбранного пучка, compact-режимом ≤719px и бюджетом узлов ≤380 (факт ~280) остаётся
    для режима «Кинематика» и fallback.
  - Инспектор: `motion-selected-muscle` (активация/tension 0..1, mode, role, source, joints, PULL, note;
    значение и бар `tensionNorm` окрашены по `tensionNorm`, не по `activationNorm`; в «Сводке» — справочный блок
    `motion-muscle-source` из `biomechanics-muscle-source.ts`: `data-source-status=SOURCED|NOT_FOUND|NOT_IN_REGISTRY`,
    строки `motion-muscle-source-row` с `data-metric`, `motion-muscle-source-empty`/`-coverage`/`-disclaimer`, покрытие
    58/73/289/14, existing → `NOT_IN_REGISTRY`, «справочно — не используется в активации и скоринге» — итерация 16), `motion-phase-card`,
    `motion-mini-stats`, 31 кнопка пучка `motion-muscle-<bundleId>`, таблица 20 строк
    `motion-angle-<joint>-<dof>` + `motion-joint-btn-*`, график `motion-curve-select`/`motion-curve-chart`/
    `motion-curve-path`/`motion-curve-current`, «Методика» (`modelNote`, assumptions/limitations,
    `engineSupport 7/13`, 8 регионов, PULL, дисклеймер). Таймлайн `motion-timeline` (слайдер 0–100% шаг 1,
    6 фаз-чипов, Play/Pause, ±1%, скорости 0.25/0.5/1, `prefers-reduced-motion`: автоплей не стартует, шаг 2%),
    футер `motion-catalog` 35/107 и 8/8, `motion-engine-support`, `motion-model-note`. Всё в `useMemo`, без
    `Math.random`/`Date.now`/внешних URL. **Честно:** HQ-модель статична (не анимируется по фазам — меняются
    Heatmap/выбор), маппинг Heatmap групповой 41 vs 107 (часть proposed-групп без меша), SVG-фолбэк схематичен
    (на 390px подписи ~9.4px, значения дублируются в инспекторе).
- 3D-риг (совместно с `body-map`): `anatomy_athlete.glb` — 35 костей/107 `muscle_*`/109 sub-mesh (2.44 МБ);
  `Biomechanics3DView` (режим `exercise`) получает `selectedBundleId={selectedBundle}` (HUD `biomech-3d-hud`,
  `biomech-3d-selected`/`biomech-3d-hint`), `fullBodyFrame` пока не передаётся; поза/силы упражнения по-прежнему
  из legacy `SimulationFrame`. 3D полного тела теперь в Motion Studio: HQ Open Anatomy (статика + Heatmap) или
  «Кинематика» (анимация синтетического рига по фазам). Имена костей/мешей сохраняй для совместимости,
  `validateAnatomyGlb`/bind-поза/стороны мышц — в тестах; 73 proposed-пучка — параметрические loft-приближения,
  не анатомически точные формы; атрибуция Open Anatomy (BodyParts3D/HuBMAP/MakeHuman, CC BY 4.0) обязательна.
- Если новый кадр совместим с `SimulationFrame` — отдай его в `Biomechanics3DView`; 2D/SVG-схему используй как
  честный fallback (так Motion Studio работает без WebGL), а не как замену 3D.
- Интерактивность панели: таймлайн `input[type=range]` 0–100%, Play/Pause, скорость, HUD углов
  **каждого** объявленного сустава, подписи фаз, выбор пучка (Heatmap + сила/момент), векторы тяги.
  Для Motion Studio — CSS-файл scoped `.bm-*`, цели ≥44px, aria (`role="img"`, один `aria-live` на подписи
  фазы), `prefers-reduced-motion`, safe-area; при скрытии/размонтировании — пауза rAF и `dispose()` GPU.
  Смежные состояния Hub: таймер фазы тикает только при `section === 'sim'`; `changeSimMode` при
  `exercise → fullbody` сбрасывает `immersive` и вызывает `exitNativeFullscreen()`; 2-фото скан —
  `loadImageWithTimeout` (10 с), `AbortSignal`, `mountedRef`/`photoScanSeqRef`, очистка objectURL;
  `runWhatIf` чистит таймер; file-input сбрасывает `value`.

### 4. Контракт «мышца только тянет»

- Сила пучка — только натяжение `T ≥ 0` вдоль линии прикрепления; плечо `r` даёт момент `τ = r × T`.
  Противоположный момент создаёт антагонист или внешняя нагрузка; пассивное растяжение — отдельно и
  только если реально моделируется.
- Активация — из `computeMuscleActivations` (0…1, PCSA / moment arm / force-length), не «на глаз»;
  вектор тяги рисуй от точки прикрепления к началу, а не «толчок».
- В спецификации каждый пучок: `lineOfAction: "PULL"`, `tensionSign: "NONNEGATIVE"`; валидатор
  отвергает `push` и отрицательное натяжение.
- Числа силы/момента/активации — выход модели/демо; помечай «модельная оценка», не медицинский факт.
  Для полного тела `tensionNorm`/`activationNorm` — безразмерная нормированная оценка 0..1 (PULL, ≥0),
  не Ньютоны; proposed-пучки в `note` помечены «нормированная модельная оценка… не физиологическая сила»,
  existing используют коэффициенты `MUSCLE_CATALOG`.

### 5. Интерактивность и доступность

Обязательный минимум:

- **Пауза/воспроизведение**, **перемотка** 0–100% (или по времени), скорость;
- **Углы каждого сустава** в текущей фазе (HUD/таблица) + подпись фазы;
- **Мышцы:** Heatmap/выбор пучка, направление тяги, agonist/antagonist;
- **3D/2D:** камеры/пресеты (сагиттальная/фронтальная/3/4/сзади), слои (кожа/мышцы/скелет), при
  наличии — Ghost Overlay/траектория;
- **Доступность:** клавиатурное управление таймлайном, `aria-label`/`role="img"`, контраст AA, тапы
  ≥44px, `prefers-reduced-motion`, safe-area, без горизонтального overflow на 390×844;
- **Производительность/утечки:** один rAF, пауза при скрытой вкладке/секции, `dispose()` текстур,
  материалов, геометрий, PMREM/рендерера; офлайн.

В текущей реализации полного тела `BiomechanicsMotionSim` (Motion Studio) закрывает таймлайн/фазы/углы/пучки/
график и 3D: HQ Open Anatomy 3D по умолчанию (статическая поза + Heatmap по 41 группе) и опциональную
«Кинематику» (анимация синтетического рига 35/107 по фазам); SVG-схема — честный fallback без WebGL.

### 6. Тесты и проверки

- Юнит-тесты (`src/engines/biomechanics/__tests__/`): детерминизм (одинаковый phase → одинаковый
  кадр), конечные углы/моменты, `T ≥ 0`, границы 0/100%, все объявленные суставы/DOF имеют угол,
  `requiresEngineExtension` реально проверяется/помечается, ключевые фазы (контакт/пик), полное
  покрытие 8 регионов. Для полного тела — `full-body.test.ts` (50: каталог 35/8/107, existing 34 /
  proposed 73, `JointKey` 35 / `LegacyJointKey` 7, интерполяция `keys`/start-bottom-end, валидатор
  включая timeline/assumptions/`FULL_BODY`-регионы суставами, все 35/107 в кадре, LEFT/RIGHT,
  детерминизм, PULL/≥0, ЦМ/контакты, ошибка на невалидной спеке, `simulateFullBodyCurve`, пример
  `straight-punch`; сводка 8 регионов `summarizeFullBodyFrame`; гравитационная сводка
  `summarizeFullBodyGravity`: пустые/битые кадры, straight-punch, ручная формула ANKLE LEFT,
  линейность 80→120 кг, частичный кадр, покой), `full-body-rig.test.ts` (4: манифест 35/107, копии равны, `validateRigManifest`,
  `validateAnatomyGlb`/`validateGlbBufferLayout`, skin 35, bind-поза, все `muscle_<id>` в GLB, equipment) и
  `poses.test.ts` (49: 9 поз — `double_biceps_front` и `double_biceps_back` с пометкой переноса порогов с
  переднего ракурса, 6 measure — `neutral`/`criteria: []`/Δ>15° только предупреждение, `free`, аспект
  `PoseFrameSize` 1280×778, подсказка при `valueDeg === null`, подсказки ракурса `viewHintRu`/`poseViewHintRu`
  для front/back/side/free/measure, `no_person`, детерминизм).
- UI-тесты (Vitest + jsdom, 17 файлов / 315; итерация 17: `biomechanics-i18n` 13→18, `biomechanics-motion-sim` 37→40, `biomechanics-video-studio` 34→40; движок 17/383 — новый `cv-rep-analysis` 12, `hmr-retarget` 14→18, `rom-reference` 22→23, `full-body` 51→54; история итерации 16: +`biomechanics-labhub-en` 20, `biomechanics-muscle-source` 8, `biomechanics-video-whatif-en` 6, `biomechanics-live-anatomy` 10→15, `biomechanics-video-studio` 32→34, `biomechanics-motion-sim` 35→37; движок 15/331 — +`hmr-retarget` 14, `rom-reference` 20→22): `biomechanics-i18n.test.tsx` (18: EN-словарь/переключение + EN Motion Studio), `biomechanics-motion-sim.test.tsx` (40: счётчики 35/107/8, MIDLINE-строка gravity/dynamics RU/EN, колонка «ROM-ориентир» RU/EN (итерация 15; итерация 17 — hint `44 из 65 DOF` / `44 of 65 catalog DOFs`), блок `motion-muscle-source` в карточке пучка (итерация 16; селектор кнопок пучков `:not([data-testid^="motion-muscle-source"])`), итерация 17 — EN «Методика»/`modelNote`/фазы/без кириллицы) и
  2D-проекция; slider/клик фазы; Play/Pause/cleanup; reduced-motion; 5 табов и Arrow/Home/End; выбор пучка/
  сустава; значение и бар `tensionNorm` окрашены по `tensionNorm` (не `activationNorm`); график и combobox
  без нативного select; тумблеры/зум; порог тяги; 3 ракурса; сегменты/ореолы/брюшко/выноска; compact ≤719px;
  HQ Open Anatomy по умолчанию + переключатель HQ/«Кинематика» с SVG-фолбэком в jsdom; встраивание в Hub
  без изменения 10 секций; `BiomechanicsFullBody3D` — манифест 35 костей и единичные кватернионы на
  0/25/50/75/100%, поза Hips/конечностей/Chest; сводка 8 регионов `motion-region-summary` и гравитационная
  `motion-kinematics-summary` (min/max/размах/фаза пика + L/R-симметрия, итерация 10) и `motion-gravity-summary` — 13 строк Н·м (итерация 15; ранее 12), ΔE Дж, пояснение de Leva 1996, неизменность по фазе, проп
  `anthropometry` 120 кг → массы/моменты ×1.5), `biomechanics-lab-hub.test.tsx` (12: 10 секций, режимы sim,
  32 упражнения, 3D fallback, демо/дневник/Custom Builder/таймлайн; таймер фазы только в `section === 'sim'`,
  сброс `immersive` при `exercise → fullbody`, 2-фото скан с таймаутом 10 с/`AbortSignal`/очисткой objectURL),
  `biomechanics-video-studio.test.tsx` (32: + отмена при `active=false`, Split-Screen только на `scene3d`, EN Stage/Overlay/VideoPanel (итерация 15),
  `jumpToDefect` = PTS первого кадра + `timestampMs`, очистка live при раннем отказе, гонка burn-in),
  `biomechanics-poses-panel.test.tsx` (50: 9 кнопок `bp-pose-<id>`, measure-поза → `bp-measure-note` без, RU/EN + `biomechanics-poses-en.ts` (итерация 15),
  критериев и с коленями/ТБС, `double_biceps_back` с пометкой переноса, экспорт `bp-export-json`/`bp-export-csv`
  с фиксированными именами `biomech-pose-result.json/.csv`, BOM/RFC-4180/кириллица/CRLF; **native (APK)** —
  `saveTextFileApk` с тем же именем/MIME/кириллицей/BOM/CRLF, отказ/исключение → честный статус; **web** —
  `Blob` + `<a download>` + отложенный `revokeObjectURL` через `setTimeout(..., 0)` (не синхронно), ошибка
  `createObjectURL` → честный статус; подсказки ракурсов `no_person`/«Как снять кадр»/пустая сцена для
  front/back/side/free/measure; аспект реального кадра, подсказка при `valueDeg === null`,
  гонка камеры `cameraStartingRef`/`cameraSessionRef`/`activeRef`), `biomechanics-open-anatomy.test.tsx` (18:
  `comToOpenAnatomyPosition`, `shoulder: []`, русские категории, `chooseSex`/`key={sex}`, OrbitControls
  `resetDir`/pan; покрытие 107 пучков 92 mapped / 15 unmapped в 4 группах, `bundleIdsForGroupId`/
  `bundleIdsForAnatomyKey`, «Пучки движка (N)» `anatomy-selected-bundles`, `anatomy-bundle-coverage`;
  2 файловых теста — GLB 128/133/Meshopt/≤35 МБ, каталог 147/41/атрибуция CC BY 4.0).
  Итого `test:biomechanics` — 34 файла / 698 тестов (движок 17/383 + UI 17/315; итерация 17: `cv-rep-analysis` 12, `hmr-retarget` 18, `rom-reference` 23, `full-body` 54, `biomechanics-motion-sim` 40, `biomechanics-i18n` 18, `biomechanics-video-studio` 40; история итерации 16: новые `hmr-retarget` 14, `biomechanics-labhub-en` 20, `biomechanics-muscle-source` 8, `biomechanics-video-whatif-en` 6; `rom-reference` 22, `biomechanics-live-anatomy` 15, `biomechanics-motion-sim` 37, `biomechanics-video-studio` 34; история 6/89 → 9/129 →
  13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417 → 23/450 → 23/460 → 28/547 → 32/606 → 33/640 → 34/698). Последний прогон фиксирует lead в `docs/biomechanics-execution-report.md`.
- Команды:

```bash
node .opencode/skills/biomechanics-motion-sim/scripts/validate-motion-spec.mjs src/data/biomechanics/motion-sim/<slug>.json
npm run type-check                 # tsgo --noEmit (fallback: type-check:tsc)
npm run test:biomechanics          # 34 файла / 698 тестов (движок 17/383 + UI 17/315), пул threads
npm run test:biomechanics:coverage # итерация 17: движок 89.04% (замер до WS-D: 15/331 и 32/606) statements/lines (branches 78.56%, functions 91.92%); полный набор 87.78% (branches 77.7%, functions 77.34%)
npm run verify:biomechanics        # Rust CLI tools/he-verify (67 prod-файлов: 39 TS движка + 4 data .ts + 20 UI + 3 скрипта + thermal-native.ts; HQ-валидация GLB/каталога/атрибуции + human-muscle-rig HMR)
npm run verify:apk-design          # при UI/APK-правках
npm run build                      # при UI/движке; exit 0 итерация 9 (✓ built in 8m 34s; sync-скрипты OK, PWA v1.0.3 precache 364 entries, 95235.63 KiB); прямой vite build тоже OK
npx prettier --check <изменённые файлы>
git diff --check
```

Дополнительно при 3D/ассетах — `npm run build:biomechanics-assets` и проверка `GLTFLoader`+`MeshoptDecoder`
(HQ Open Anatomy) / `GLTFLoader` (риг). Визуальный QA — 390×844 и 1440×900 (light/dark/amoled).
`npm run build` → exit 0 итерация 9 (`✓ built in 8m 34s`; sync-скрипты OK, PWA v1.0.3 precache 364 entries, 95235.63 KiB);
прямой `node --max-old-space-size=8192 ./node_modules/vite/bin/vite.js build` тоже OK. Ранее временно падал на
чужом `sync:exercise-media` (manifest v2 vs v1), блокер снят внешней сессией. `type-check:tests` — 3
чужие ошибки в arm-тестах (`arm-variants.test.ts` 1, `arm-top-tier-residuals-2026-12-26.test.tsx` 2),
наши файлы 0; `type-check` (tsgo) — exit 0; `test:biomechanics` — `Test Files 34 passed (34)`,
`Tests 698 passed (698)`; `verify:biomechanics` / `verify:apk-design` — OK (67 prod + HQ-валидация + HMR);
валидатор `straight-punch` — OK. Для крупных изменений — независимый reviewer/verifier.

### 7. Отчёт

Верни: (1) что построено — путь к спеке, файлы движка/UI/тестов; (2) как работает — фазы, суставы/DOF,
мышцы, где показано «только тяга»; (3) чем подтверждено — команды и решающие строки вывода, включая
вывод валидатора; (4) честные ограничения — какие DOF/числа условны, какие `engineExtensions` ещё не
реализованы, нужен ли HD-ассет/физическое устройство; (5) следующий шаг. Не коммить и не пушь без
явной просьбы.

- **Итерация 13:** RU/EN-слой `BiomechanicsI18n.ts` (263 ключа; MotionSim — табы/сводки/таймлайн/футер/aria, движковые `noteRu` остаются RU);
  CV-метрики полного тела в `BiomechanicsVideoPanel` (карточка `biomech-cv-full-body`) читают `CvAnalysisResult.fullBodyMetrics`.

- **Итерация 15:** `DE_LEVA_BODY` = de Leva 1996 Table 4 (M/F, 3 радиуса; `gyrationRatio` = Transverse/ML; `segmentInertia3DKgM2`; `DE_LEVA_TRUNK_PARTS`), 13 строк gravity/dynamics (+ `CRANIO_CERVICAL` MIDLINE, `sideLabel` срединная/midline), ROM-справочник 33/65 DOF (`rom-reference.ts`, колонка `motion-rom-<JOINT>-<dof>`, `motion-rom-hint`, 18 источников, не норматив), реестр PCSA/Fmax/Lopt 58/73 proposed (`muscle-source-registry.ts`), живой риг `human-muscle-rig` в AnatomyPanel (`anatomy-mode-live`), RU/EN панелей (Poses/ClipEditor/VideoStage/Overlay/3DView/FullBody3D/TalkToFit/Armlifting). Справочники: `references/de-leva-1996-table4.md`, `references/rom-and-muscle-source-registries.md`. _(История итерации 15; в итерации 16 — ROM 35/65 DOF, 20 источников, 66 prod, 32/606.)_
- **Итерация 17:** HMR-ретаргет расширен на пояс верхней конечности и пальцы (`hmr-retarget.ts`: rest-позиции HMR v1.2.0 `girdle_r`/`acromion_r`/`scapula_r` и фаланг `index/middle/ring/little/thumb _01.._03_r`, `_l` — зеркало X; **48 aim-костей** — spine_01..05, neck_01/02, head; girdle/acromion/scapula l/r; upper_arm/forearm/hand l/r; index/middle/ring/little `_01/_02` l/r; thumb `_01/_02` l/r; thigh/shin/foot/toes l/r; `*_03` identity; **24 из 35** суставов задают цели, **11 не поддержаны**: `TEMPOROMANDIBULAR`, `COSTOVERTEBRAL`, `PUBIC_SYMPHYSIS`, `PROXIMAL_RADIOULNAR`, `DISTAL_RADIOULNAR`, `PATELLOFEMORAL`, `PROXIMAL_TIBIOFIBULAR`, `DISTAL_TIBIOFIBULAR`, `SUBTALAR`, `MIDTARSAL`, `TARSOMETATARSAL`; маппинг `girdle ← STERNOCLAVICULAR→ACROMIOCLAVICULAR`, `acromion ← ACROMIOCLAVICULAR→SCAPULOTHORACIC`, `scapula ← SCAPULOTHORACIC→SHOULDER` — после позвоночника/шеи и до цикла конечностей; пальцы после `hand`: `_01` ← `FINGER_MCP→FINGER_PIP`, `_02` ← `FINGER_PIP→FINGER_DIP` (4 пальца по одной линии — приближение), `thumb_01` ← `THUMB_CMC→THUMB_MCP`, `thumb_02` ← `THUMB_MCP→THUMB_IP`; `HMR_RETARGET_PARENT` дополнен `hand→{index,middle,ring,little,thumb}_01→_02→_03`, `clavicle→shoulder`; note RU/EN «24 из 35 / 11 из 35 …»), ROM-справочник 44/65 DOF (26 суставов, 85 направлений, 27 источников, 21 непокрытый DOF; +7 источников по полному тексту OA: `theisen2010`, `jiang2026`, `bloemhof2025` (гольфисты), `ruiziban2020`, `eldridge2024`, `zandiyeh2024` (контрлатеральные плечи — не норма), `jankowicz2022`), EN Motion Studio (`biomechanics-motion-en.ts` — `MOTION_EN_DICT` 38 ключей, `motionEn`/`motionText`/`motionListEn`; `full-body.ts` аддитивно — `FullBodyMotionPhase.labelEn?`, `sourceTextEn?`, `assumptionsEn?`, `limitationsEn?`, `phaseLabelEn?`, `modelNoteEn?`, `resolvePhaseLabelEn`; 5 JSON-спек — 31 `labelEn`, 5 `sourceTextEn`, 19 `assumptionsEn`, 14 `limitationsEn`, RU-поля байт-в-байт, валидатор `OK`; EN «Методика», `modelNote`, фазы, «Заявленные пучки», график, сцена, футер; осталось RU — `selectedMuscle.note`, `simulation.error`, fallback-пути), EN видео-студии (`biomechanics-cv-en.ts`: 11 шаблонов warnings, note полного тела, live-куи/TTS; `live.ts` аддитивно `speakCueQueue(…, { lang })`), адаптация `docs/2/biomechanics-video-analysis-spec.md` (дополнение: `video-analysis-profiles.json`, `cv-rep-analysis.ts`, `identification`/`repAnalysis` в `cv-pipeline.ts`, карточка `biomech-rep-analysis`, HUD, `showNumbers`; What-If/`MuscleDeltaList`/Heatmap сохранены), coverage (`@vitest/coverage-v8`, `test:biomechanics:coverage`: движок 89.04% (замер до WS-D: 15/331 и 32/606) statements/lines, полный набор 87.78%; branches/functions <85%). Тесты: `hmr-retarget` 18, `rom-reference` 23, `full-body` 54, `biomechanics-motion-sim` 40, `biomechanics-i18n` 18, `biomechanics-video-studio` 40, `cv-rep-analysis` 12. Итого **34 файла / 698 тестов** (17/383 + 17/315), guard **67 prod-файлов** (39 TS движка + 4 data + 20 UI + 3 скрипта + `thermal-native.ts`).
- **Итерация 16 (история итерации 16):** приближённый aim-ретаргет 35-суставных фаз полного тела на живой риг HMR (`src/engines/biomechanics/hmr-retarget.ts`: 22 aim-кости, 16/35 суставов, 19 не поддержаны; rest-позиции HMR CC BY 4.0 вшиты; координаты `(x,y,z) → HMR (−z,y,x)`; позвоночник 5 сегментов, шея/рука/нога цепями; `pelvisPosition` ±0.4 м; мышцы/Heatmap не ретаргетятся; `retargetFullBodyFrameToHmr`/`retargetHmrForMotionSpec`, `HMR_RETARGET_NOTE_RU/_EN`; `BiomechanicsLiveAnatomy3D` `externalPose`/`data-pose-source` (`poseSource` удалён; атрибут из фактического состояния: motion/clip/rest) motion>clip>rest; `BiomechanicsAnatomyPanel` `live-anatomy-pose-controls` — 5 FULL_BODY-спек/фаза 0–100/reset/note RU/EN), реестр PCSA/Fmax/Lopt в Motion Studio справочно (`biomechanics-muscle-source.ts`, `motion-muscle-source` в `motion-selected-muscle` только на «Сводке»: `SOURCED`/`NOT_FOUND`/`NOT_IN_REGISTRY`, 58/73, 289 значений, 14 источников, existing → `NOT_IN_REGISTRY`), ROM-справочник 35/65 DOF (22 сустава, 66 направлений, 20 источников; `yamada2025` L4–L5 2 направления, `tani2023` КПС; 30 DOF без проверенных данных; `rom-reference.ts` не менялся, реестр заморожен), EN движковых сообщений LabHub (`biomechanics-labhub-en.ts`), EN Video What-If (`biomechanics-video-whatif-en.ts`, 72 ключа/32 пучка/15 групп/9 ошибок/8 порогов/11 пресетов; движок `video-whatif.ts` не менялся), EN VideoPanel (`videoCalibrationNoteEn`/`videoOcclusionMessageEn`/`videoGuardReasonEn`/`videoDualSummaryEn`, `nameLatin`, вердикт/дефекты/Safe Zone через `biomechanics-labhub-en.ts`), provenance σ (`anthropometry.ts`, 30 Н/см² не менялось: Erskine 2009 30±5; разброс 15–61; реестр PCSA к активации не подключён). Честные границы: ретаргет приближённый (aim-кости, не суставная точность), 19 суставов не поддержаны, мышцы/Heatmap не ретаргетятся; ROM 30 DOF без данных; PCSA справочно.
- **Итерация 14:** селектор библиотеки 5 FULL_BODY-спек в Motion Studio (`motion-spec-select`/`motion-spec-listbox`/`motion-spec-option-<slug>`/`motion-spec-title`; дефолт `straight_punch_right`; step-up — 7 фаз/26 пучков/12 суставов; переключение пересчитывает кадры/фазы/пучки/сводки; EN `titleEn`).

## Быстрые факты о модуле (для ориентира)

- Каталог: 32 упражнения в `src/data/biomechanics/exercises.json` (генерируется
  `scripts/build-biomechanics-exercises.mjs`), 34 пучка в `muscles.ts` (физическое ядро); каталоги
  полного тела — 35 суставов/8 регионов и 107 пучков (34 existing + 73 proposed) в
  `src/data/biomechanics/full-body-{joints,muscles}.json`; манифест — 35 костей / 107 пучков,
  `anatomy_athlete.glb` 2.44 МБ (109 sub-mesh, 35 костей, 107 `muscle_*`), `equipment_atlas.glb` 0.04 МБ;
  HQ Open Anatomy 3D — `open-anatomy-male.glb` 7 614 076 Б (128 мешей), `open-anatomy-female.glb` 8 134 732 Б (133 меша)
  (Meshopt+quantization, ~1.03 млн треуг., 128 (male) / 133 (female) мешей, 147 структур/41 группа мышц, статическая поза; GLB/каталог/атрибуция проверяются guard и файловыми тестами).
- `simulateExerciseCurve` отдаёт `frames[]`, `muscleSummaries`, пики моментов/активации;
  `simulateFullBodyCurve` — `frames[]` (по умолчанию 21, UI 101), `peakJointAngleDeg`,
  `peakMuscleTensionNorm`, `jointCount`/`muscleCount`; `straight-punch` в кадре: 35 суставов, 107 пучков,
  `engineSupport 7/13`.
- Замки: 34 файла / 698 тестов (движок 17/383: clip-edit 15, core 21, cv-rep-analysis 12, cv 23, engine 35, extras 9, full-body 54, full-body-rig 4, hmr-retarget 18, human-muscle-rig 11, motion-specs 6, muscle-source-registry 13, poses 49, review-fixes 20, rom-reference 23, video-whatif 39; UI 17/315: 3dview-en 4, clip-editor 14, i18n 18, lab-hub 28, labhub-en 20, live-anatomy 15, media-library 8, motion-sim 46, muscle-source 8, open-anatomy 18, poses-panel 58, talktofit 9, talktofit-player 7, video-studio 43, video-whatif 9, video-whatif-en 6, video-lab-hub 4; история 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417 → 23/450 → 23/460 → 28/547 → 32/606 → 33/640 → 34/698); guard — Rust CLI `tools/he-verify`
  (`npm run verify:biomechanics`, 67 prod-файлов: 39 TS движка (вкл. 4 файла `talktofit-player/`, `clip-edit.ts`, `video-whatif.ts`, `rom-reference.ts`, `muscle-source-registry.ts`, `hmr-retarget.ts`, `cv-rep-analysis.ts`) включая `poses.ts`/`index.ts` + 4 data `.ts` (`arm-anatomy-map`, `arm-muscle-meshes`, `human-muscle-rig-map`, `open-anatomy-map`) + 20 UI (18
  `Biomechanics*.tsx` + `BiomechanicsVideoOverlay.ts` + `BiomechanicsI18n.ts`; lowercase `biomechanics-*.ts` вкл. `biomechanics-cv-en.ts`/`biomechanics-motion-en.ts` guard-регексом `Biomechanics[A-Za-z0-9]*` не считаются; `video-analysis-profiles.json` не считается) + `thermal-native.ts` + 3 build-скрипта; HQ-валидация: `open-anatomy-male/female.glb` ≤35 МБ, glTF 2.0,
  `buf.len() ≥ 20` + JSON-чанк `0x4E4F534A`, `meshes ≥120` — 128/133, Meshopt/quantization; каталог ≥147/`muscles` ≥41/уникальные ключи;
  атрибуция CC BY 4.0/BodyParts3D/MakeHuman; ≥107 пучков, ≥35 костей, ≥107 `muscle_*`, ≥35 суставов скина,
  109 PBR с `normalTexture`, 3 текстуры, 0 primitive).
- Ограничения: полное тело — кинематико-нормированный слой (не полная физика ОД для 28 новых суставов/73
  proposed); HQ Open Anatomy статична (Heatmap/выбор, без анимации по фазам; анимация фаз — только в
  опциональной «Кинематике» на синтетическом риге), маппинг Heatmap групповой 41 vs 107; ~1.03M треуг. —
  FPS/RAM на физическом GPU/Android не измерялись; `Biomechanics3DView` упражнения — legacy
  `SimulationFrame`; вкладка «Позы» — 9 поз: 2 reference с ориентирами прототипа (у `double_biceps_back`
  пороги перенесены с переднего ракурса; не судейская оценка), 6 measure без вердикта/без порогов, `free`;
  подсказки ракурса выбранной позы (`viewHintRu`/`poseViewHintRu`); экспорт результата JSON/CSV локально
  (`biomech-pose-result.json/.csv`): в APK — `saveTextFileApk`, на web — `Blob` + `<a download>` + отложенный
  `revokeObjectURL` через `setTimeout(..., 0)`, честные статусы ошибок.
- Подробности: `references/spec-schema.md`, `references/engine-and-ui-contract.md`,
  `references/full-body-joints.json`, `references/full-body-muscles.json`,
  `examples/straight-punch.spec.json`; 3D-контракт — `body-map/references/3d-anatomy-rig.md`.

## Профильные навыки (загружай по вопросу)

- `biomechanics-engine` — правки самого движка/инвариантов; `biomechanics-testing-qa` — тесты/QA/эмулятор;
  `biomechanics-anatomy-content` — наполнение анатомии/каталога с источниками; `biomechanics-cv-video` — видео/CV;
  `biomechanics-scoring-rehab` — оценка/дефекты/What-If/Safe Zone; `biomechanics-data-export` — хранение/бэкап/экспорт;
  `biomechanics-3d-ui` — 3D-вьюер/UX/производительность; `biomechanics-safety-medical` — медицинские границы;
  `biomechanics-integrations` — внешние форматы/устройства; `biomechanics-i18n` — RU/EN; `biomechanics-video-content` — эталонные медиа.
  Все они доступны в `.opencode/skills/`; при 3D-работе всё равно загружай `body-map` вместе с этим навыком.

## Итерация 18 (29.12.2026)

- **EN Motion Studio закрыт:** `biomechanics-motion-en.ts` — `MOTION_MUSCLE_NOTE_EN` (115 уникальных `muscles[].note` 5 JSON-спек), `motionMuscleNoteEn` (proposed-суффикс → ` · normalized model estimate (proposed bundle outside MUSCLE_CATALOG; not a physiological force)`, own-key, RU passthrough), `motionSimulationErrorEn` (EN-шаблон + `invalid movement specification` для русской ошибки валидатора, латиница как есть); `BiomechanicsMotionSim.tsx` — EN `selectedMuscle.note`, `simulation.error`; **`locale={locale}` в `BiomechanicsOpenAnatomy3D`** (EN HQ-сцена без RU badge/hint/ready-pill).
- Тесты: `biomechanics-motion-sim.test.tsx` 40 → **46** (словарь 115 note, ошибка, UI notes, все 5 спек EN без кириллицы, `simulation.error`, locale-wiring с mock-capture); QA: EN `motionEn.stage` без кириллицы, HQ badge `3D anatomy · 147 structures / 41 muscle groups`.
- **Счётчики/проверки итерации 18:** `test:biomechanics` — **34 файла / 698 тестов** (движок 17/383 + UI 17/315), `npm run type-check` — exit 0, `verify:biomechanics` — **67 prod-файлов** (без изменений), `verify:apk-design` — OK, `test:biomechanics:coverage` — Statements/Lines **90.29%** (51533/57073), Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0 (функции ≥85%; branches <85% честно, без `v8 ignore`); build clean worktree — `✓ built in 1m 46s` промежуточная и финальная `✓ built in 11m 42s` при загруженной машине (PWA 393 entries / 98316.35 KiB); Chrome-QA RU/EN 390×844/1440×900 — `QA_ISSUES=0` (см. `docs/biomechanics-execution-report.md` §2).
