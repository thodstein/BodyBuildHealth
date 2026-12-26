---
name: biomechanics-engine
description: 'Ядро модуля биомеханики BodyBuildHealth (src/engines/biomechanics): карта 29 production-файлов (включая full-body.ts — кинематико-нормированный слой полного тела 35 суставов/107 пучков и poses.ts — оценка поз бодибилдинга по 33 точкам), поток данных types → exercises → simulator → inverse-dynamics/muscles → scoring/whatif/safe-zone → store/sync/export/glb/cv, инварианты R1–R5 и guard (Rust CLI tools/he-verify), детерминизм, единицы/кватернионы/ROM clamp, формат SimulationFrame/SimulationCurve/FullBodyFrame, порядок расширения JointKey/MUSCLE_CATALOG/каталога упражнений. Используй, когда меняешь расчёты, симулятор, мышцы, каталог упражнений, скоринг, CV-пайплайн, оценку поз, расширяешь суставы/DOF/пучки или проверяешь guard биомеханики.'
---

# Biomechanics Engine: ядро, инварианты и порядок расширения

Навык про **чистое TS-ядро** модуля биомеханики (`src/engines/biomechanics/`, 29 production-файлов):
что где лежит, как данные идут от каталога упражнений до кадра симуляции, какие правила нельзя
нарушать и в каком порядке расширять суставы/пучки/упражнения. Текст → спецификация движения и
полное тело — в `biomechanics-motion-sim`; 3D-риг/GLB/слои — в `body-map`.

## Когда применять

- Правки в `src/engines/biomechanics/**`, `scripts/build-biomechanics-exercises.mjs`,
  `scripts/build-biomechanics-assets.mjs`; guard — Rust CLI `tools/he-verify/src/biomechanics.rs`
  (лаунчер `scripts/he-verify.mjs`, `scripts/verify-biomechanics-guards.mjs` — тонкий алиас).
- Новый сустав/DOF/пучок/упражнение/паттерн/поза, изменение формул обратной динамики, активации,
  скоринга, What-If, Safe Zone, VBT, CV-пайплайна.
- Вопросы «где считается момент/активация/Heatmap/каталог», «почему guard красный»,
  «как добавить упражнение/мышцу/позу и не сломать контракт».

## Карта 29 production-файлов

| Слой                   | Файлы                                                                                       | Ответственность                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Контракты и математика | `types.ts`, `anthropometry.ts`, `filters.ts`, `dtw.ts`                                      | Типы ядра (единицы СИ), Winter/de Leva (массы/ЦМ/инерция, `GRAVITY=9.80665`), One Euro / Savitzky–Golay, DTW и ресемплинг фаз                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Каталог и мышцы        | `exercises.ts`, `muscles.ts`                                                                | Каталог 32 упражнений из JSON, валидация, Custom Builder, OTA/сохранённые версии; `MUSCLE_CATALOG` (34 пучка), PCSA/MA/FL, geometry modifiers, Heatmap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Кинематика             | `kinematics.ts`                                                                             | 33 точки MediaPipe, углы, проекция на сагиттальную плоскость, Two-Bone IK, ROM clamp, кватернионы/SLERP, ретаргетинг, IK мобильности приседа                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Динамика               | `inverse-dynamics.ts`                                                                       | Top-Down Newton–Euler: моменты, L4–L5 compression/shear, PFJ, bar whip, cable/lever                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Симулятор              | `simulator.ts`                                                                              | `buildPoseGeometry`, `simulateExercise`, `simulateExerciseCurve`, `barTrajectoryCm`: кривые → 2D-цепочка → производные → динамика → активация → Heatmap/CoM/CoP/bar                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Полное тело            | `full-body.ts`                                                                              | Каталоги 35 суставов/DOF в 8 регионах и 107 пучков (34 existing + 73 proposed) из `src/data/biomechanics/full-body-*.json`; 3D-кинематическое дерево от антропометрии, `evaluateFullBodyCurve`, `validateFullBodyMotionSpec`, `simulateFullBodyMotion`/`simulateFullBodyCurve`, `FullBodyFrame` (35 суставов/107 пучков в кадре, PULL, нормированная модельная оценка 0..1 — не Ньютоны)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Оценка и дисциплины    | `scoring.ts`, `vbt.ts`, `disciplines.ts`                                                    | 0–100, дефекты, вердикт; VBT (MCV/PCV, VL, RIR, 1ПМ, LVP); BB/PL/WL профили, SMH, судья ПЛ, фазы ТА                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Оптимизация и rehab    | `whatif.ts`, `safe-zone.ts`                                                                 | Детерминированная сетка What-If; Safe Zone по фреймам/телеметрии, лимиты rehab                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Антропометрия/подбор   | `archetype.ts`, `matchmaker.ts`, `closed-loop.ts`                                           | 2-фото скан и архетип; ранжирование упражнений под пучок/антропометрию/rehab; тоннаж по пучкам → planner payload `pri`/`volume`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| CV и видео             | `cv-bar-tracker.ts`, `cv-pipeline.ts`, `live.ts`, `video-capture.ts`, `synthetic-tracks.ts` | Hough/LK/ZNCC/Kalman, PTS/VFR, окклюзия, Smart Set Detector, VBT, дефекты, CoP, L/R; Live VBT + Thermal Guard 30→20 FPS; MediaPipe `world_landmarks`; генераторы синтетических треков                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Позы бодибилдинга      | `poses.ts`                                                                                  | Чистая оценка позы по 33 точкам MediaPipe: **9 поз** (`POSE_IDS`): 2 reference — `double_biceps_front` (локоть 60–110°, плечо ≥140°, visibility ≥0.5; симметрия L/R ≤15° — скрининговая эвристика приложения, не судейский норматив) и `double_biceps_back` (те же пороги прототипа **явно помечены как перенесённые с переднего ракурса**, не судейская оценка); 6 `measure` (`side_chest`, `triceps_side`, `lat_spread_front`, `lat_spread_back`, `abs_thigh`, `most_muscular`) — `verdict: 'neutral'`, `criteria: []`, углы/симметрия L/R (Δ>15° — предупреждение, не вердикт), без выдуманных порогов; `free` (измерения без вердикта); `no_person`; углы в пиксельном/аспект-пространстве (`PoseFrameSize` `{width,height}`/`{aspect}` — 3-й опциональный аргумент `evaluateBodybuildingPose`/`angleDeg`, дефолт 1:1); `valueDeg === null` → подсказка «Угол не рассчитан — проверьте кадр и видимость точек…»; `PoseDefinition.viewHintRu` + `poseViewHintRu(poseId)` — ракурс выбранной позы (`double_biceps_front`/`lat_spread_front`/`abs_thigh`/`most_muscular` — спереди/произвольный, `double_biceps_back`/`lat_spread_back` — сзади, `side_chest`/`triceps_side` — сбоку, `free` — произвольный), его используют `emptyResult`/no_person tips/подсказка «Как снять кадр»; вердикты `good/fix/neutral/no_person`, русские критерии/подсказки; реэкспорт в `index.ts` |
| Хранение/сеть/экспорт  | `store.ts`, `sync.ts`, `export.ts`, `glb.ts`                                                | localStorage-схемы, Golden Reference, дневник, backup/restore; OTA SHA-256 и метаданные; CSV/JSON/SVG/PDF/PNG/burn-in; валидатор GLB и манифеста                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Публичный API          | `index.ts`                                                                                  | Barrel-реэкспорт всех модулей ядра (включая `full-body.ts`, `poses.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

Поток данных: `types` → `exercises` (`src/data/biomechanics/exercises.json`, генерируется
`scripts/build-biomechanics-exercises.mjs`) → `simulator` (`buildPoseGeometry` + кривые углов) →
`inverse-dynamics` + `muscles` (моменты → активация/Heatmap) → `scoring` / `whatif` / `safe-zone` /
`disciplines` / `vbt` → `store` / `sync` / `export` / `glb` / `closed-loop`; `cv-pipeline` использует те же
`kinematics`, `inverse-dynamics`, `muscles`, `scoring`, `safe-zone`, `vbt`.

Слой полного тела `full-body.ts` читает копии каталогов `src/data/biomechanics/full-body-joints.json` /
`full-body-muscles.json` (идентичны `biomechanics-motion-sim/references/full-body-*.json`) и строит
`FullBodyFrame`/`FullBodyCurve` независимо от legacy-симулятора: кинематика 35 суставов, ЦМ/контакты,
нормированная оценка 107 пучков. Это **кинематико-нормированный слой**, а не полная обратная динамика
Ньютона–Эйлера для 28 новых суставов/73 proposed; полная физика моментов/GRF по-прежнему считается для
7 legacy-суставов и 32 упражнений.

`poses.ts` — отдельный чистый движок оценки поз бодибилдинга (`evaluateBodybuildingPose`, `POSE_IDS` = 9 поз,
критерии, симметрия, `POSE_VISIBILITY_MIN=0.5`, `DOUBLE_BICEPS_FRONT_REFERENCE`: локоть 60–110°, плечо ≥140°,
симметрия ≤15°; `double_biceps_back` — те же пороги с явной пометкой переноса с переднего ракурса; 6
`measure`-поз — `neutral`, `criteria: []`, Δ>15° только предупреждение, без порогов; `BODYBUILDING_POSES_SOURCE_NOTE`
— ориентиры референсного прототипа `guilhermegobbo/BODYBUILDING-POSES-DETECTION`, не судейские/не медицинские).
Углы считаются в пиксельном/аспект-пространстве: `PoseFrameSize` (`{width,height}` или `{aspect}`) — 3-й опциональный
аргумент `evaluateBodybuildingPose`/`angleDeg`, дефолт 1:1; панель передаёт реальные размеры кадра
(`videoWidth/Height`, `naturalWidth/Height`), поэтому пороги 60–110°/≥140° корректны на неквадратных
фото/видео; при `valueDeg === null` — подсказка «Угол не рассчитан — проверьте кадр и видимость точек…»
(без ложных «согните/раскройте»). Подсказки ракурса: `PoseDefinition.viewHintRu` + `poseViewHintRu(poseId)` —
`double_biceps_front`/`lat_spread_front`/`abs_thigh`/`most_muscular` — спереди/произвольный, `double_biceps_back`/
`lat_spread_back` — сзади, `side_chest`/`triceps_side` — сбоку, `free` — произвольный; `emptyResult`/no_person tips
и статусы панели используют ракурс выбранной позы, а не всегда «спереди». Экспорт результата позы JSON/CSV —
локально в `BiomechanicsPosesPanel` (`bp-export-json`/`bp-export-csv`, фиксированные имена
`biomech-pose-result.json/.csv`): в APK (`isNativeApp()`) — `saveTextFileApk` (Документы + системный Share),
на web — `Blob` + `URL.createObjectURL` + `<a download>` + отложенный `revokeObjectURL` через `setTimeout(..., 0)`
(не синхронно), честные статусы ошибок; см. `biomechanics-data-export`.
UI-поток (фото/камера/демо, MediaPipe `detectForVideo` с монотонным
`nextPoseTimestampMs()`, `detect()` fallback; гонка камеры закрыта `cameraStartingRef`/`cameraSessionRef`/
`activeRef`: guard до `await getUserMedia`, устаревший поток останавливается, фото/демо/повторный клик/
`active=false`/unmount инвалидируют pending) — в `BiomechanicsPosesPanel.tsx`; сопоставление
`open-anatomy-catalog.json` (147 структур/41 группа) ↔ `full-body-muscles.json` — в
`src/data/biomechanics/open-anatomy-map.ts` (`comToOpenAnatomyPosition` `{x:-z,y,z:x}` без зеркалирования,
`z>0` справа → `x<0`; `shoulder: []` — не дельты, дельты `deltoids` → `deltoid_l/r`;
`ANATOMY_CATEGORY_LABELS_RU`/`anatomyCategoryRu` — 12 русских категорий).

## R1–R5 и guard

- **R1:** 0 файлов `.py`/`.pyc`/`.pyo` в репозитории; генераторы и проверки — только Node.js/TS.
- **R2:** Offline-First: ядро и симуляция не требуют сети; сеть — только опциональный `sync.ts`.
- **R3:** без заглушек, `Math.random()`, фиктивных коэффициентов и псевдо-физики; без
  primitive-мешей вместо тела.
- **R4:** изоляция модуля: ядро без DOM/React; интеграция не ломает существующие маршруты/схемы.
- **R5:** production-grade 3D (Three.js 0.160.1/WebGL2/PBR) и реальные `.glb`: риггированный
  `public/models/anatomy_athlete.glb` (35 костей, 107 `muscle_*`, 109 sub-mesh, 2.44 МБ, 0 primitive) и
  HQ-анатомия Open Anatomy 3D (`public/models/open-anatomy-male.glb` 7 614 076 Б, `open-anatomy-female.glb`
  8 134 732 Б, 133 меша; glTF 2.0 + `EXT_meshopt_compression` + `KHR_mesh_quantization`, ~1.03 млн треугольников,
  128 (male) / 133 (female) мешей, 147 структур, статическая анатомическая поза без рига, CC BY 4.0 — атрибуция в
  `public/models/OPEN_ANATOMY_ATTRIBUTION.md`); генераторы ассетов — Node, без Python.
- Guard `scripts/he-verify.mjs biomechanics` (`npm run verify:biomechanics`; Rust CLI
  `tools/he-verify/src/biomechanics.rs`, `scripts/verify-biomechanics-guards.mjs` — тонкий алиас)
  проверяет: 0 Python файлов; в production-модуле (`src/engines/biomechanics/**` кроме `__tests__`,
  все `Biomechanics*.tsx` включая MotionSim/OpenAnatomy3D/AnatomyPanel/PosesPanel/VideoPanel/VideoStage,
  `BiomechanicsVideoOverlay.ts`, `src/data/biomechanics/open-anatomy-map.ts`, `src/core/thermal-native.ts`,
  `scripts/*biomech*` кроме самого guard) нет `Math.random()`, `TODO`,
  `FIXME`, `NotImplementedError`; ≥15 файлов модуля (сейчас **49 prod-файла**: 33 TS движка (вкл. 4 файла `talktofit-player/`) включая
  `poses.ts`/`index.ts` + 10 `Biomechanics*.tsx` + `BiomechanicsVideoOverlay.ts` + `open-anatomy-map.ts` +
  `thermal-native.ts` + 3 build-скрипта); каталог ≥24 упражнений (сейчас
  32); манифест ≥107 пучков и ≥35 костей, все имена манифеста есть в GLB; риг-GLB — валидный glTF 2.0
  (заголовок `buf.len() ≥ 20` и JSON-чанк с типом `0x4E4F534A` — усилено в полировке P3, иначе паника на
  усечённом файле) ≤35 МБ, skin с ≥35 суставами, ≥107 `muscle_*`, встроенные изображения (3), 109
  PBR-материалов с `normalTexture` у всех, accessors помещаются в `bufferView`, 0 primitive-имён; у
  инвентаря есть `equip_barbell`; **HQ-валидация:** `open-anatomy-male.glb` / `open-anatomy-female.glb`
  (существуют, ≤35 МБ, glTF 2.0, `buf.len() ≥ 20` + JSON-чанк `0x4E4F534A`, `meshes ≥120` — фактически 128/133,
  `extensionsUsed` содержит `EXT_meshopt_compression` и `KHR_mesh_quantization`), `open-anatomy-catalog.json` (≥147, `system=="muscles"`
  ≥41, непустые уникальные `key`), `OPEN_ANATOMY_ATTRIBUTION.md` (`CC BY 4.0`, `BodyParts3D`, `MakeHuman`).
  Состав/вывод guard не менялись (49 prod + HQ).

## Детерминизм

- Кадр — чистая функция входа: одинаковые `exercise`, `anthropometry`, `phasePct`, `loadKg`,
  `equipment`, `mobility`, `cycleDurationSec` дают одинаковый `SimulationFrame`.
- `FullBodyFrame` — тоже чистая функция: одинаковые `FullBodyMotionSpec`, `phasePct`, `durationSec`,
  `anthropometry` дают идентичный кадр (кинематическое дерево по `parent`, позиции от антропометрии,
  ЦМ по сегментам, контакты ground → y=0).
- В пути построения кадра (`simulator`, `kinematics`, `inverse-dynamics`, `muscles`, `scoring`,
  `whatif`, `safe-zone`, `full-body`) нет `Math.random()` и `Date.now()`.
- `Date.now()` допустим только для метаданных/ID/времени создания (`store.ts`, `exercises.ts`
  Custom Builder, `export.ts` `generatedAt`, `sync.ts` last-sync, `closed-loop.ts`, `archetype.ts`) —
  не для физики.
- What-If перебирает фиксированную сетку в фиксированном порядке; синтетические треки
  (`synthetic-tracks.ts`) детерминированы; VBT/фильтры не используют случайных величин.

## Единицы, кватернионы, ROM clamp

- Внутри расчётов СИ: метры, кг, секунды, Н, Н·м; наружу плечи сил отдаются в см; углы в градусах;
  фаза `0..100` (0 — старт, 50 — нижняя точка/макс. флексия, 100 — финиш); `cycleDurationSec`
  клампится в `0.5..20`; `stepPct` в `simulateExerciseCurve` — `0.5..10` (по умолчанию 2).
- `full-body.ts`: `evaluateFullBodyCurve(curve, phasePct)` — `startDeg/bottomDeg/endDeg` или `keys[]`
  (линейная интерполяция, clamp 0..100); `simulateFullBodyCurve` — шаг `stepPct` `0.5..50` (по умолчанию
  5 → 21 кадр; UI использует шаг 1 → 101 кадр); `tensionNorm`/`activationNorm` — безразмерная
  нормированная модельная оценка `0..1`, не Ньютоны; тяга только PULL (вектор в UI — insertion → origin).
  Сводки: `summarizeFullBodyFrame(frame)` — 8 регионов (`activeCount`/`meanActivationNorm`/`maxActivationNorm`/
  `topBundleId`, top-5 пучков, 0..1, `'other'` для неизвестных); `summarizeFullBodyGravity(frames, anthropometry)` —
  ЦМ (`comPathM`, `comVerticalRangeM`, `potentialEnergyRangeJ = m·g·Δh`, `comPeakPhasePct`) и 12 суставов
  (`SHOULDER/ELBOW/WRIST/HIP/KNEE/ANKLE × LEFT/RIGHT`: `maxAbsMomentNm`, `peakPhasePct`, `peakComOffsetXM`,
  `distalMassKg`): статический момент силы тяжести дистальных сегментов `M = Σ m·g·(x_com − x_joint)` (Н·м),
  массы/ЦМ сегментов de Leva 1996, `g = 9.80665 м/с²`, только сегменты тела — без инерции/внешнего веса/
  активных мышц; это не «момент в суставе» и не диагноз; битые кадры/NaN пропускаются, детерминизм.
  `summarizeFullBodyKinematics(frames)` — описательные метрики кривой: min/max/размах/фаза пика по `specified:true`
  парам joint+dof+side и L/R-симметрия (`pairedFrames`/`meanAbsDiffDeg`/`maxAbsDiffDeg`), `noteRu` «не нормы/не оценка
  техники/не диагноз» (итерация 10).
- `kinematics.ts`: 33 точки MediaPipe (`MP`, `MP_LANDMARK_COUNT=33`); `projectToSagittalPlane`
  строит базис от глобальной вертикали (не от оси туловища) и выбирает рабочую сторону;
  `solveTwoBoneIK` — аналитический (закон косинусов + pole vector + `reachable`); `clampJointAngle`
  и `isAnatomicalAngle` (KNEE 20–180, ELBOW 0–180, HIP 20–180, ANKLE 45–180, SHOULDER 0–200).
- Кватернионы (`Quat`, `IDENTITY_QUAT`, `quatFromAxisAngle`, `normalizeQuat`, `slerp` по кратчайшей
  дуге, `quatFromVectors`, `rotateVecByQuat`). `retargetPoseToQuaternions` учитывает
  `coords: 'MEDIAPIPE_WORLD'|'MODEL'`, клампит колено `[20,180]` и локоть `[0,180]`
  (`romLimits`), сглаживает предыдущие кватернионы SLERP (`smooth` по умолчанию 0.35).
- `inverse-dynamics.ts`: сегменты строго «выше сустава» (`isSegmentAbove`/`segmentChainLevel`).
  Инвариант: момент L4–L5 не зависит от масс голеней/стоп, момент колена — от стопы. Внешняя
  сила: свободный вес `m·(g+a_y)` вертикально; трос/рычаг — натяжение вдоль unit-вектора тяги,
  плечо `|r × u|`. Пояс даёт `beltReliefPct=12.5`; bar whip только при весе ≥160 кг и не
  `STIFF_POWER_BAR` (3–8 см); наколенники — упругая помощь в глубокой флексии.

## Формат `SimulationFrame` и `SimulationCurve`

`SimulationFrame` (`simulator.ts`): `phasePct`, `tSec`, `pose` (`points`, `angles`,
`jointAngles: Partial<Record<JointKey, number>>`, `barHeightCm`, `barDriftCm`, `footSupport`,
`heelElevationCm`), `pointsCm`, `segments: SegmentDynamicState[]`, `dynamics:
InverseDynamicsResult`, `activations`, `heatmap: Record<bundleId, {activation, color, mode}>`, `com`,
`cop` (`xCm`, `alongFootPct`, `heelLoadPct`, `toeLoadPct`), `bar` (`massKg`, `x/y`, `vx/vy`, `ax/ay`,
`heightCm`, `driftCm`, `forceDirection`), `loadSourceType`, опциональный `meanConcentricVelocityMps`.

`SimulationCurve` (`simulateExerciseCurve`): `frames[]`, `muscleSummaries` (`peakActivation`,
`peakPhasePct`, `peakAngleDeg`, `modeAtPeak`, `meanActivation`, `effectiveTutSec`, `stretchTimeSec`),
`peakKneeMomentNm`, `peakHipMomentNm`, `peakL4l5MomentNm`, `peakL4l5ShearN`, `peakCompressionN`,
`peakPfjN`, `meanBarDriftCm`, `barDriftMaxCm`, `romCm`, `peakBarVelocityMps`,
`eccentricDurationSec`, `concentricDurationSec`, `peakActivation`.

`FullBodyFrame` (`full-body.ts`): `phasePct`, `tSec`, `durationSec`, `phaseLabel`, `modelScope`,
`bodyCoverage`, `joints[]` (35 уникальных суставов: заявленные `specified:true` + нулевые
`specified:false`; парные — LEFT/RIGHT, срединные — MIDLINE), `muscles[]` (все 107: незаявленные
`role:'idle'`, tension/activation 0), `centerOfMass`, `contacts[]`, `catalog {joints:35, muscles:107,
regions:8}`, `engineSupport {supportedJoints, extensionJoints}`, `modelNote`. Для `straight-punch`:
20 заявленных кривых (7 supported / 13 extension), 31 пучок, `engineSupport 7/13`, покрытие 8/8.
`FullBodyCurve` (`simulateFullBodyCurve`): `frames[]` (по умолчанию 21), `peakJointAngleDeg`,
`peakMuscleTensionNorm`, `jointCount`, `muscleCount`.
`types.ts`: `LEGACY_JOINT_KEYS` (7 исходных) / `LegacyJointKey`, `FullBodyJointKey` (35 ID, включает 7
legacy), `JointKey = FullBodyJointKey` (совместимый алиас; 7 legacy — подмножество). Каталог упражнений
(`validateExerciseConfig`, `VALID_JOINTS`) по-прежнему валидирует 7 legacy-суставов.
`validateFullBodyMotionSpec(spec)` не бросает — возвращает `{valid, errors[]}` (схема, `pullOnly`,
фазы 0..100 строго возрастают, `FULL_BODY` = 8/8 регионов и наличие объявленного сустава в каждом
регионе, timeline-флаги, assumptions, каталог 35/107, `engineExtensions`, PULL/NONNEGATIVE,
диапазоны/конечность кривых); `simulateFullBodyMotion` бросает понятную ошибку на невалидной спеке.

## Порядок расширения (JointKey / MUSCLE_CATALOG / каталог упражнений)

1. **Типы и источники.** Сначала `types.ts` (`JointKey`/`LegacyJointKey`/`FullBodyJointKey`,
   `JointAngle`, `MuscleBundleConfig`, `ErrorRules`, `GeometryModifiers`) и каталоги
   `biomechanics-motion-sim/references/full-body-*.json` + их копии
   `src/data/biomechanics/full-body-{joints,muscles}.json` (держать синхронными); анатомические числа
   (ROM, моментное плечо, PCSA, FL) — только с проверяемым источником или с явной пометкой
   «модельная/иллюстративная оценка», без выдуманных значений.
2. **Движок.** Полное тело уже есть: `full-body.ts` (кинематика 35 суставов/8 регионов, нормированная
   оценка 107 пучков, `FullBodyFrame`/`FullBodyCurve`, `validateFullBodyMotionSpec`) — новый
   сустав/DOF/пучок полного тела добавляй в каталоги `src/data/biomechanics/full-body-*.json` и при
   необходимости в `types.ts`/`full-body.ts`; физическое ядро — `kinematics.ts`/`inverse-dynamics.ts`
   (новая физика сустава), `muscles.ts` — новый пучок в `MUSCLE_CATALOG` (синхронно с
   `engine: "existing"` в `full-body-muscles.json`, генератором ассетов и манифестом); новое упражнение — в
   `scripts/build-biomechanics-exercises.mjs` (не редактировать `exercises.json` руками), затем
   `npm run build:biomechanics-assets`.
3. **Тесты.** `src/engines/biomechanics/__tests__/`: детерминизм, конечность чисел, `T ≥ 0`,
   границы 0/100%, полнота объявленных суставов/DOF, `validateExerciseConfig` для каталога и
   `validateAnatomyGlb`/`validateGlbBufferLayout` для ассетов; для полного тела — `full-body.test.ts`
   (35/107 в кадре, LEFT/RIGHT, PULL, валидатор, `straight-punch`) и `full-body-rig.test.ts`
   (манифест 35/107, GLB); для поз — `poses.test.ts` (49: 9 поз — `double_biceps_back` с пометкой переноса
   порогов, 6 `measure` — `neutral`/`criteria: []`/Δ>15° предупреждение, `free`; углы, аспект кадра
   `PoseFrameSize` 1280×778, критерии, симметрия-эвристика, подсказка при `valueDeg === null`, `no_person`,
   подсказки ракурса `viewHintRu`/`poseViewHintRu` для front/back/side/free/measure, детерминизм).
   Затем `npm run test:biomechanics` и `npm run verify:biomechanics`.
4. **Ретаргетинг и 3D-риг** (совместно с `body-map`): `HUMANOID_BONES`, `modelLandmarksFromWorld`,
   манифест, имена костей/мешей (`muscle_<bundleId>`), bind-поза, стороны парных мышц; риг уже
   35 костей/107 `muscle_*`/109 sub-mesh (18 новых костей, 73 proposed — параметрические loft-приближения);
   HQ Open Anatomy 3D — статическая анатомия (`open-anatomy-*`), не риг; при расширении рига — только
   `.glb` без primitive-мешей.
5. **UI** (`BiomechanicsLabHub`/`BiomechanicsMotionSim`/`BiomechanicsOpenAnatomy3D`/
   `BiomechanicsAnatomyPanel`/`BiomechanicsPosesPanel`/`Biomechanics3DView`/`BiomechanicsVideoPanel`) —
   последним минимальным диффом, с `verify:apk-design` и визуальным QA; один WebGL-контекст (секции
   взаимоисключающе монтируются).

Если DOF/сустав/пучок ещё не реализованы в физическом ядре — помечай `requiresEngineExtension: true` в
спецификации `biomechanics-motion-sim` и не выдавай каталог за готовую физику. Честная формула: физическое
ядро (обратная динамика) — 7 legacy-суставов/34 пучка; слой полного тела `full-body.ts` даёт кинематику
35 суставов и нормированную модельную оценку 107 пучков (не Ньютоны).

## Запреты

- Никаких процедурных `Sphere`/`Cylinder`/`Capsule`/`Box`/`Cone`/`Plane`-мешей для тела, «палка-палка-
  огуречик» и 2D-заглушек вместо риггированного `.glb` (guard ловит имена; `glb.ts` — `PRIMITIVE_RE`).
- Никакой фейковой физики: активации/моменты — из `computeMuscleActivations` и
  `computeInverseDynamics`; мышца только тянет (`T ≥ 0`), направление и знак — из геометрии. Для
  proposed-пучков полного тела — только явно помеченная нормированная модельная оценка 0..1 (не Ньютоны
  и не физиологическая сила).
- Не дублировать формулы в UI/CV — переиспользовать ядро; не добавлять второй WebGL-рендер.
- Не править сгенерированные `src/data/biomechanics/exercises.json`,
  `public/biomechanics/exercises.json`, манифест и `.glb` руками.
- Не оставлять `TODO`/`FIXME`/`NotImplementedError`/пустые `catch` в production-коде модуля.

## Связанные навыки и документы

- `biomechanics-motion-sim` — `MovementSimSpec`, валидатор `validate-motion-spec.mjs`, полное тело
  35 суставов/107 пучков, «мышца только тянет», таймлайн (`BiomechanicsMotionSim.tsx` — Motion Studio:
  по умолчанию HQ Open Anatomy 3D, опционально «Кинематика», SVG-фолбэк, табы/инспектор/график).
- `biomechanics-cv-video` — `detectForVideo` для кадров, видео-студия/`BiomechanicsVideoOverlay` (чёткие
  линии live/burn-in 960×540); `biomechanics-3d-ui` — 7 секций, Motion Studio, «Позы», «Анатомия», HUD;
  `biomechanics-testing-qa` — 15 файлов/309 тестов, tsgo, guard-блокеры.
- `body-map` и `body-map/references/3d-anatomy-rig.md` — риг, манифест, HQ Open Anatomy 3D (147/41,
  CC BY 4.0), слои, лицензии, GLB.
- `docs/biomechanics-execution-report.md`, `docs/biomechanics_integration_plan.md`,
  `.opencode/skills/biomechanics-motion-sim/references/engine-and-ui-contract.md`.

## Команды проверок

```bash
npm run type-check                 # tsgo --noEmit (fallback: type-check:tsc)
npm run test:biomechanics          # 15 файлов / 309 тестов (движок 8/174 + UI 7/135)
npm run verify:biomechanics        # Rust CLI tools/he-verify: guard R1/R3 + ассеты/каталог/GLB + HQ-валидация (49 prod-файла)
npm run build:biomechanics-assets  # пересобрать GLB, манифест, exercises.json
npm run verify:apk-design          # при UI/APK-правках (Rust CLI)
npx prettier --check <изменённые файлы>
git diff --check
node .opencode/skills/biomechanics-motion-sim/scripts/validate-motion-spec.mjs <spec.json>
```

## Быстрые факты

- Каталог: 32 упражнения; `MUSCLE_CATALOG`: 34 пучка (физическое ядро); каталоги полного тела:
  35 суставов/8 регионов, 107 пучков (34 existing + 73 proposed) — `full-body.ts`, кинематико-нормированный
  слой (не полная физика ОД); `poses.ts` — 9 поз бодибилдинга (2 reference: `double_biceps_front`,
  `double_biceps_back` с пометкой переноса порогов; 6 measure без вердикта/без порогов; `free`; не судейская
  оценка).
- Риг: 35 костей (17 прежних + 18 новых), 107 `muscle_*`, 109 sub-mesh, 109 PBR-материалов, 3 текстуры,
  0 primitive; `anatomy_athlete.glb` 2.44 МБ (2 560 240 байт), `equipment_atlas.glb` 0.04 МБ (5 мешей).
  HQ-анатомия: `open-anatomy-male.glb` 7.61 МБ (128 мешей) / `open-anatomy-female.glb` 8.13 МБ (133 меша)
  (Meshopt/quantization, ~1.03 млн треуг., 128 (male) / 133 (female) мешей, 147 структур, 41 группа мышц,
  статическая поза, CC BY 4.0; GLB/каталог/атрибуция проверяются guard и 2 файловыми тестами).
- Тесты: движок — `core.test.ts` (17), `engine.test.ts` (24), `cv.test.ts` (15), `extras.test.ts` (8),
  `review-fixes.test.ts` (20), `full-body.test.ts` (37), `full-body-rig.test.ts` (4), `poses.test.ts` (49)
  = 174; UI — `biomechanics-lab-hub` (12), `biomechanics-motion-sim` (24), `biomechanics-video-studio` (24),
  `biomechanics-poses-panel` (46), `biomechanics-open-anatomy` (15), `biomechanics-talktofit` (7),
  `biomechanics-talktofit-player` (7) = 135; итого 15 файлов / 309 тестов
  (история: 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309).
- Ограничения: HQ-анатомия статична (поза не анимируется; анимация фаз — только в опциональном режиме
  «Кинематика» на синтетическом риге); маппинг Heatmap групповой 41 vs 107 (часть proposed-групп без
  меша); ~1.03M треугольников — FPS/RAM на GPU/Android не измерялись; full-body слой — кинематика/норм.
  оценка, не полная физика; `Biomechanics3DView` упражнения по-прежнему на legacy `SimulationFrame`. Живой 3D-анимация упражнений — `talktofit-player/` (MIT, 4 файла, динамический import; итерация 10), guard — 49 prod-файлов.
  Общий `type-check:tests` красный из-за 3 чужих ошибок в arm-тестах, не из-за биомеханики; `npm run build` → exit 0
  (итерация 9: `✓ built in 8m 34s`, sync-скрипты OK, PWA 364 entries, 95235.63 KiB; итерация 7, на тот момент: `3m 11s`,
  PWA 353 entries, 94618.85 KiB); прямой `vite build` тоже OK. Ранее временно
  падал на чужом `sync:exercise-media` (manifest v2 vs v1), блокер снят внешней сессией — см. `biomechanics-testing-qa`.
