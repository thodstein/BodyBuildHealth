---
name: biomechanics-engine
description: 'Ядро модуля биомеханики BodyBuildHealth (src/engines/biomechanics): карта 39 production-файлов (включая full-body.ts — кинематико-нормированный слой полного тела 35 суставов/107 пучков, poses.ts — оценка поз бодибилдинга по 33 точкам, hmr-retarget.ts — приближённый aim-ретаргет на живой риг HMR 48 aim-костей/24 из 35, cv-rep-analysis.ts — профили и чек-лист повторов видео), поток данных types → exercises → simulator → inverse-dynamics/muscles → scoring/whatif/safe-zone → store/sync/export/glb/cv, инварианты R1–R5 и guard (Rust CLI tools/he-verify), детерминизм, единицы/кватернионы/ROM clamp, формат SimulationFrame/SimulationCurve/FullBodyFrame, порядок расширения JointKey/MUSCLE_CATALOG/каталога упражнений. Используй, когда меняешь расчёты, симулятор, мышцы, каталог упражнений, скоринг, CV-пайплайн, оценку поз, расширяешь суставы/DOF/пучки или проверяешь guard биомеханики.'
---

# Biomechanics Engine: ядро, инварианты и порядок расширения

Навык про **чистое TS-ядро** модуля биомеханики (`src/engines/biomechanics/`, 39 production-файлов):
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

## Карта 39 production-файлов

| Слой                   | Файлы                                                                                       | Ответственность                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Контракты и математика | `types.ts`, `anthropometry.ts`, `filters.ts`, `dtw.ts`                                      | Типы ядра (единицы СИ), Winter/de Leva (массы/ЦМ/инерция, `GRAVITY=9.80665`), One Euro / Savitzky–Golay, DTW и ресемплинг фаз                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Каталог и мышцы        | `exercises.ts`, `muscles.ts`                                                                | Каталог 32 упражнений из JSON, валидация, Custom Builder, OTA/сохранённые версии; `MUSCLE_CATALOG` (34 пучка), PCSA/MA/FL, geometry modifiers, Heatmap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Кинематика             | `kinematics.ts`                                                                             | 33 точки MediaPipe, углы, проекция на сагиттальную плоскость, Two-Bone IK, ROM clamp, кватернионы/SLERP, ретаргетинг, IK мобильности приседа                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Динамика               | `inverse-dynamics.ts`                                                                       | Top-Down Newton–Euler: моменты, L4–L5 compression/shear, PFJ, bar whip, cable/lever                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Симулятор              | `simulator.ts`                                                                              | `buildPoseGeometry`, `simulateExercise`, `simulateExerciseCurve`, `barTrajectoryCm`: кривые → 2D-цепочка → производные → динамика → активация → Heatmap/CoM/CoP/bar                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Полное тело            | `full-body.ts`                                                                              | Каталоги 35 суставов/DOF в 8 регионах и 107 пучков (34 existing + 73 proposed) из `src/data/biomechanics/full-body-*.json`; 3D-кинематическое дерево от антропометрии, `evaluateFullBodyCurve`, `validateFullBodyMotionSpec`, `simulateFullBodyMotion`/`simulateFullBodyCurve`, `FullBodyFrame` (35 суставов/107 пучков в кадре, PULL, нормированная модельная оценка 0..1 — не Ньютоны); итерация 17 — аддитивные EN-поля `FullBodyMotionPhase.labelEn?`, `FullBodyMotionSpec.{sourceTextEn?,assumptionsEn?,limitationsEn?}`, `FullBodyFrame.{phaseLabelEn?,modelNoteEn?}`, `resolvePhaseLabelEn` (RU `phaseLabel`/`modelNote` не изменены)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| HMR-ретаргет           | `hmr-retarget.ts`                                                                           | Итерации 16–17: приближённый aim-ретаргет кадра полного тела (35 суставов) на живой LBS-риг `human-muscle-rig` v1.2.0 (HMR, 118 костей): rest-позиции HMR (CC BY 4.0, robin38n/human-muscle-rig; константы вшиты — JSON в репо не входит; итерация 17 — v1.2.0 `girdle_r`/`acromion_r`/`scapula_r`, фаланги `index/middle/ring/little/thumb _01.._03_r`, `_l` — зеркало X), координаты `(x,y,z) → HMR (−z,y,x)`, **48 aim-костей** (`HMR_RETARGET_BONES`: spine_01..05, neck_01/02, head; girdle/acromion/scapula l/r; upper_arm/forearm/hand l/r; index/middle/ring/little `_01/_02` l/r; thumb `_01/_02` l/r; thigh/shin/foot/toes l/r; `*_03` identity), **24 из 35** ID каталога задают цели (`HMR_SUPPORTED_JOINTS`), **11 не поддержаны** (`HMR_UNSUPPORTED_JOINTS`: TEMPOROMANDIBULAR, COSTOVERTEBRAL, PUBIC_SYMPHYSIS, PROXIMAL_RADIOULNAR, DISTAL_RADIOULNAR, PATELLOFEMORAL, PROXIMAL_TIBIOFIBULAR, DISTAL_TIBIOFIBULAR, SUBTALAR, MIDTARSAL, TARSOMETATARSAL; ротация предплечья/radius twist намеренно не сделана); маппинг: пояс `girdle ← STERNOCLAVICULAR→ACROMIOCLAVICULAR`, `acromion ← ACROMIOCLAVICULAR→SCAPULOTHORACIC`, `scapula ← SCAPULOTHORACIC→SHOULDER` (после позвоночника/шеи и ДО цикла конечностей; локальный `upper_arm` = inv(Δ_scapula)·Δ_upper_arm), пальцы после `hand` (`_01 ← FINGER_MCP→FINGER_PIP`, `_02 ← FINGER_PIP→FINGER_DIP`, 4 пальца по одной линии — приближение; `thumb_01 ← THUMB_CMC→THUMB_MCP`, `thumb_02 ← THUMB_MCP→THUMB_IP`); `HMR_RETARGET_PARENT` дополнен `hand→{index,middle,ring,little,thumb}_01→_02→_03`, `clavicle→shoulder`; `retargetFullBodyFrameToHmr`/`retargetHmrForMotionSpec`, `HMR_RETARGET_NOTE_RU/_EN` («24 из 35 … 48 aim-костей … 11 из 35 не поддержаны/упрощены»), `quatAngleDeg`, `HmrExternalPose`; мышцы/Heatmap не ретаргетятся; детерминизм, вход не мутируется |
| Справочники            | `rom-reference.ts`, `muscle-source-registry.ts`                                             | Итерации 15–17: `rom-reference.ts` — ROM 44/65 DOF (26 суставов, 85 направлений, 27 источников; 21 DOF без проверенных данных; итерация 17 — +9 DOF/7 источников: `theisen2010`, `jiang2026`, `bloemhof2025`, `ruiziban2020`, `eldridge2024`, `zandiyeh2024`, `jankowicz2022`; история итерации 16 — 35/65, 22 сустава, 66 направлений, 20 источников, 30 DOF без данных; не норматив, реестр заморожен, `rom-reference.ts` в итерациях 16–17 не менялся); `muscle-source-registry.ts` — PCSA/Fmax/Lopt 58/73 proposed-пучков (289 значений, 14 источников, 15 `NOT_FOUND`; справочно, не в активации/скоринге)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Оценка и дисциплины    | `scoring.ts`, `vbt.ts`, `disciplines.ts`                                                    | 0–100, дефекты, вердикт; VBT (MCV/PCV, VL, RIR, 1ПМ, LVP); BB/PL/WL профили, SMH, судья ПЛ, фазы ТА                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Оптимизация и rehab    | `whatif.ts`, `safe-zone.ts`                                                                 | Детерминированная сетка What-If; Safe Zone по фреймам/телеметрии, лимиты rehab                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Антропометрия/подбор   | `archetype.ts`, `matchmaker.ts`, `closed-loop.ts`                                           | 2-фото скан и архетип; ранжирование упражнений под пучок/антропометрию/rehab; тоннаж по пучкам → planner payload `pri`/`volume`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| CV и видео             | `cv-bar-tracker.ts`, `cv-pipeline.ts`, `live.ts`, `video-capture.ts`, `synthetic-tracks.ts` | Hough/LK/ZNCC/Kalman, PTS/VFR, окклюзия, Smart Set Detector, VBT, дефекты, CoP, L/R; Live VBT + Thermal Guard 30→20 FPS; MediaPipe `world_landmarks`; генераторы синтетических треков; итерация 17 — `cv-pipeline.ts` аддитивно `CvAnalysisResult.identification?`/`repAnalysis?` (в конце `analyzeVideoSamples` из итоговых `vbt`/`telemetry`, профиль по `opts.exercise.slug`, пересчёт после `applyManualCorrectionWithFrames`), `CvTelemetryFrame.hipXCm?/hipYCm?` (mid-hip в см при видимых ТБС); `live.ts` — `speakCueQueue(texts, opts?: { lang?: string })` (дефолт `'ru-RU'`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Повторы видео          | `cv-rep-analysis.ts`                                                                        | Итерация 17 (новый чистый модуль): `VIDEO_ANALYSIS_PROFILES`, `VIDEO_ANALYSIS_PROFILES_NOTE`, `REP_PHASE_ORDER`, `getVideoAnalysisProfile`, `cameraAngleFromPlaneView` (`SAGITTAL→side_view`, `FRONTAL→front_view`, `DIAGONAL`/`SIDE_FRONT`/неизвестно → `unknown`), `identifyVideoContext` (`exerciseId`, `cameraAngle`, `anchorPoint`), `analyzeReps` (фазы хронологически `lower → stretch → pull → squeeze`: stretch — под-окно паузы внизу внутри `lower`, squeeze — `[endMs, next.startMs]`, у последнего 0 мс; тайминги `pullMs/squeezeMs/loweringMs/avgSpeedUpMps/peakSpeedMps/peakSpeedVsRep1Pct/handleTravelCm/elbowBottomDeg/elbowTopDeg/torsoDeviationDeg/hipsDisplacementCm`; чек-лист 0–100 = взвешенная доля пройденных правил профиля, `na` не штрафует; шкала 100/green, ≥50/yellow, <50/red — относительная, не норматив; средний балл подхода; `mainError` — самый частый fail (tie: вес → порядок); cue EN «<Action>: <fact>, aim for <target>» / RU «…, цель — …»; без профиля/`generic` — `checks: []`, `score: null`, `status: 'na'`), `locateRepAtTime`; вход не мутируется, детерминизм, без `Math.random`/`Date.now`/TODO; профили — `src/data/biomechanics/video-analysis-profiles.json` (`t_bar_row` 8 правил, пороги иллюстративны; `barbell_row_bent_over`, `barbell_back_squat_high_bar`, `barbell_deadlift_conventional` — `rules: []`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Позы бодибилдинга      | `poses.ts`                                                                                  | Чистая оценка позы по 33 точкам MediaPipe: **9 поз** (`POSE_IDS`): 2 reference — `double_biceps_front` (локоть 60–110°, плечо ≥140°, visibility ≥0.5; симметрия L/R ≤15° — скрининговая эвристика приложения, не судейский норматив) и `double_biceps_back` (те же пороги прототипа **явно помечены как перенесённые с переднего ракурса**, не судейская оценка); 6 `measure` (`side_chest`, `triceps_side`, `lat_spread_front`, `lat_spread_back`, `abs_thigh`, `most_muscular`) — `verdict: 'neutral'`, `criteria: []`, углы/симметрия L/R (Δ>15° — предупреждение, не вердикт), без выдуманных порогов; `free` (измерения без вердикта); `no_person`; углы в пиксельном/аспект-пространстве (`PoseFrameSize` `{width,height}`/`{aspect}` — 3-й опциональный аргумент `evaluateBodybuildingPose`/`angleDeg`, дефолт 1:1); `valueDeg === null` → подсказка «Угол не рассчитан — проверьте кадр и видимость точек…»; `PoseDefinition.viewHintRu` + `poseViewHintRu(poseId)` — ракурс выбранной позы (`double_biceps_front`/`lat_spread_front`/`abs_thigh`/`most_muscular` — спереди/произвольный, `double_biceps_back`/`lat_spread_back` — сзади, `side_chest`/`triceps_side` — сбоку, `free` — произвольный), его используют `emptyResult`/no_person tips/подсказка «Как снять кадр»; вердикты `good/fix/neutral/no_person`, русские критерии/подсказки; реэкспорт в `index.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Хранение/сеть/экспорт  | `store.ts`, `sync.ts`, `export.ts`, `glb.ts`                                                | localStorage-схемы, Golden Reference, дневник, backup/restore; OTA SHA-256 и метаданные; CSV/JSON/SVG/PDF/PNG/burn-in; валидатор GLB и манифеста                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Публичный API          | `index.ts`                                                                                  | Barrel-реэкспорт всех модулей ядра (включая `full-body.ts`, `poses.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

Поток данных: `types` → `exercises` (`src/data/biomechanics/exercises.json`, генерируется
`scripts/build-biomechanics-exercises.mjs`) → `simulator` (`buildPoseGeometry` + кривые углов) →
`inverse-dynamics` + `muscles` (моменты → активация/Heatmap) → `scoring` / `whatif` / `safe-zone` /
`disciplines` / `vbt` → `store` / `sync` / `export` / `glb` / `closed-loop`; `cv-pipeline` использует те же
`kinematics`, `inverse-dynamics`, `muscles`, `scoring`, `safe-zone`, `vbt`.

Слой полного тела `full-body.ts` читает копии каталогов `src/data/biomechanics/full-body-joints.json` /
`full-body-muscles.json` (идентичны `biomechanics-motion-sim/references/full-body-*.json`) и строит
`FullBodyFrame`/`FullBodyCurve` независимо от legacy-симулятора: кинематика 35 суставов, ЦМ/контакты,
нормированная оценка 107 пучков. Это **кинематико-нормированный слой**; **итерация 12:** добавлена `summarizeFullBodyDynamics(frames, anthropometry)` —
3D Newton–Euler по конечным разностям (14 сегментов de Leva 1996: массы/ЦМ/радиусы инерции, сагиттальная ось),
`grfN = Σ m(a−g)`, CoP `x_p = τ_z/grfN.y`, моменты 13 строк (12 суставов конечностей + голова `CRANIO_CERVICAL` MIDLINE, итерация 15; гравитация + инерция),
`inertiaContributionPct`, `noteRu` (без силомера/внешнего отягощения/активных мышц и 3D-тензора инерции;
23 сустава каталога — без инерционных моментов). Полная физика 35 суставов/73 proposed — остаётся; legacy-ОД —
7 суставов/32 упражнения.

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
  `BiomechanicsVideoOverlay.ts`, `BiomechanicsI18n.ts`, `src/data/biomechanics/open-anatomy-map.ts`, `src/core/thermal-native.ts`,
  `scripts/*biomech*` кроме самого guard) нет `Math.random()`, `TODO`,
  `FIXME`, `NotImplementedError`; ≥21 файл модуля (сейчас **67 prod-файлов**: 39 TS движка (вкл. 4 файла `talktofit-player/`, `clip-edit.ts`, `video-whatif.ts`, `rom-reference.ts`, `muscle-source-registry.ts`, `hmr-retarget.ts`, `cv-rep-analysis.ts`) включая
  `poses.ts`/`index.ts` + 4 data `.ts` (`arm-anatomy-map.ts`, `arm-muscle-meshes.ts`, `human-muscle-rig-map.ts`, `open-anatomy-map.ts`) + 20 UI (18 `Biomechanics*.tsx` + `BiomechanicsVideoOverlay.ts` + `BiomechanicsI18n.ts`; lowercase `biomechanics-*.ts` вкл. `biomechanics-cv-en.ts`/`biomechanics-motion-en.ts` guard-регексом `Biomechanics[A-Za-z0-9]*` не считаются; `video-analysis-profiles.json` не считается) +
  `thermal-native.ts` + 3 build-скрипта); каталог ≥24 упражнений (сейчас
  32); манифест ≥107 пучков и ≥35 костей, все имена манифеста есть в GLB; риг-GLB — валидный glTF 2.0
  (заголовок `buf.len() ≥ 20` и JSON-чанк с типом `0x4E4F534A` — усилено в полировке P3, иначе паника на
  усечённом файле) ≤35 МБ, skin с ≥35 суставами, ≥107 `muscle_*`, встроенные изображения (3), 109
  PBR-материалов с `normalTexture` у всех, accessors помещаются в `bufferView`, 0 primitive-имён; у
  инвентаря есть `equip_barbell`; **HQ-валидация:** `open-anatomy-male.glb` / `open-anatomy-female.glb`
  (существуют, ≤35 МБ, glTF 2.0, `buf.len() ≥ 20` + JSON-чанк `0x4E4F534A`, `meshes ≥120` — фактически 128/133,
  `extensionsUsed` содержит `EXT_meshopt_compression` и `KHR_mesh_quantization`), `open-anatomy-catalog.json` (≥147, `system=="muscles"`
  ≥41, непустые уникальные `key`), `OPEN_ANATOMY_ATTRIBUTION.md` (`CC BY 4.0`, `BodyParts3D`, `MakeHuman`).
  Состав — **67 prod** в итерации 17 (+`cv-rep-analysis.ts`; история итерации 16 — 66 prod (+`hmr-retarget.ts`), итерации 15 — 64 в чистом worktree / 65 в main из-за `arm-muscle-meshes.ts` из `518ed1f27`, теперь файл в HEAD); HQ-валидация + `check_human_muscle_rig`.

## Итерация 13 — P1-слой полного тела (честные границы)

- `safe-zone.ts`: `evaluateFullBodySafeZone(frames, restrictions?, baseLimits?)` (`FullBodySafeZoneFrame`,
  `FullBodySafeZoneResult`): оценивает только суставы с заданными лимитами — `KNEE` (сгибание = `max(0, 180 − KNEE)`/вальгус),
  `ANKLE` (отрыв пятки), `LUMBAR_L4_L5` (сдвиг/компрессия), `PATELLOFEMORAL` (PFJ); `assessedJoints`/`unassessedJoints` —
  раздел 35 id каталога (`FULL_BODY_JOINT_IDS`), остальные порогов не имеют (не PASS), `noteRu` «Скрининг, не диагноз»;
  `applyRehabRestrictionsToLimits` выделен из `resolveSafeZoneLimits` (поведение прежнее).
- `scoring.ts`: `TechniqueSample.jointAngles?: Partial<Record<FullBodyJointKey, number>>`; `targetJointForJoint` (экспорт) —
  конечное `jointAngles[joint]` (работает `WRIST` и любой из 35 id), иначе legacy-поле; агрегация `Math.min`; ROM перебирает
  `exercise.active_joints` через него; без новых порогов/весов/дефектов.
- `cv-pipeline.ts`: `computeCvFullBodyMetrics`/`summarizeCvFullBodyMetrics`/`CV_FULL_BODY_NOTE_RU`, `CvFullBodyMetrics`/
  `CvFullBodyAbsMetrics`/`CvFullBodySummary`, `CvTelemetryFrame.fullBodyMetrics?`, `CvAnalysisResult.fullBodyMetrics`;
  `export.ts` `buildAnalysisTelemetryJson` включает `fullBodyMetrics` (CSV-строки без изменений).
- `src/data/biomechanics/motion-sim/`: библиотека 5 FULL_BODY-спек (`straight-punch`, `step-up`, `barbell-back-squat`,
  `barbell-bench-press`, `barbell-deadlift`) + `motion-specs.test.ts` (6: валидация/симуляция/детерминизм).
- UI-словарь `BiomechanicsI18n.ts` (263 ключа; итерация 14 — 399: +136 ключей CV-студии; RU по умолчанию не изменился) — см. `biomechanics-i18n`.
- Итерация 14: `CvTelemetryRow` +6 колонок `fullbody_*_deg` (CSV-хвост 15→21, JSON `frames`; null → пустая ячейка), Motion Studio — селектор 5 FULL_BODY-спек (`motion-spec-select`), RU/EN для `BiomechanicsVideoPanel` (словарь 399 ключей).
- Итерация 15 (история): `anthropometry.ts` — `DE_LEVA_BODY` = de Leva 1996 Table 4 (M/F; `gyrationRatio` = Transverse r/ML, `sagittalAxisGyrationRatio`/`longitudinalGyrationRatio`; `segmentInertia3DKgM2`; `DE_LEVA_TRUNK_PARTS` — источник, не для строк динамики; `segmentCom(..., sex?)`); `full-body.ts` — 13 строк gravity/dynamics (+ `CRANIO_CERVICAL` MIDLINE, `FullBodyJointSide`, `GRAVITY_JOINT_SIDES`, `GravitySegmentKey` + `head`, заметки); новые prod-модули `rom-reference.ts` (33/65 DOF, 18 источников, `getDofRomReference`/`formatDofRomReference`, не норматив; реестр заморожен вместе с `directions`/`coverage`) и `muscle-source-registry.ts` (58/73 proposed-пучков, 289 значений, 14 источников, 15 `NOT_FOUND`; активация не использует); справочники `de-leva-1996-table4.md`, `rom-and-muscle-source-registries.md`. _(В итерации 16 — ROM 35/65, 20 источников, 66 prod, 32/606.)_
- Итерация 17: `hmr-retarget.ts` расширен на пояс и пальцы — **48 aim-костей**, **24 из 35** суставов, **11 не поддержаны** (`TEMPOROMANDIBULAR`, `COSTOVERTEBRAL`, `PUBIC_SYMPHYSIS`, `PROXIMAL_RADIOULNAR`, `DISTAL_RADIOULNAR`, `PATELLOFEMORAL`, `PROXIMAL_TIBIOFIBULAR`, `DISTAL_TIBIOFIBULAR`, `SUBTALAR`, `MIDTARSAL`, `TARSOMETATARSAL`; rest-позиции HMR v1.2.0 `girdle_r`/`acromion_r`/`scapula_r` и фаланг `index/middle/ring/little/thumb _01.._03_r`, `_l` — зеркало X; `*_03` identity; маппинг пояса после позвоночника/шеи и до цикла конечностей, пальцы после `hand`; 4 пальца по одной линии — приближение); `full-body-rom-reference.json` — **44/65 DOF** (26 суставов, 85 направлений, 27 источников, 21 непокрытый DOF; +9 DOF и 7 источников по полному тексту OA: `theisen2010`, `jiang2026`, `bloemhof2025`, `ruiziban2020`, `eldridge2024`, `zandiyeh2024`, `jankowicz2022`; `rom-reference.ts` не менялся); новый `cv-rep-analysis.ts` (профили, `identifyVideoContext`, `analyzeReps`, `locateRepAtTime`; 4 фазы, тайминги, чек-лист 0–100, `mainError`, cue EN/RU; без профиля — `na`; пороги `t_bar_row` иллюстративны, T-Bar Row — профиль, не 33-е упражнение); `cv-pipeline.ts` аддитивно `identification`/`repAnalysis`/`hipXCm`/`hipYCm`; `full-body.ts` аддитивные EN-поля (`labelEn`, `sourceTextEn`, `assumptionsEn`, `limitationsEn`, `phaseLabelEn`, `modelNoteEn`, `resolvePhaseLabelEn`); `live.ts` — опциональный `lang` в `speakCueQueue`; тип `FullBodyMotionPhase` экспортирован (`full-body.ts`), `validateFullBodyMotionSpec` проверяет типы `sourceTextEn`/`phases[].labelEn` и длину `assumptionsEn`/`limitationsEn` = RU (пустая строка = RU-fallback); в `cv-rep-analysis.ts` — только собственные ключи профиля (`constructor`/`__proto__` → `null`), `elbowOfFrame` (0, 180]° (`0` → `null`/`na`), `roundTo` → `null` при переполнении; coverage-инструмент `@vitest/coverage-v8` (`test:biomechanics:coverage`): движок 89.04% statements/lines (branches 78.56%, functions 91.92%), полный набор 87.78% (branches 77.7%, functions 77.34%; замер до WS-D; итоговый прогон 33/640 — 88.09% / 78.3% / 78.18%); тесты 34 файла / 698 (движок 17/383 + UI 17/315); guard 67 prod-файлов.
- Итерация 16 (история итерации 16): `hmr-retarget.ts` — приближённый aim-ретаргет кадра полного тела (35 суставов) на живой LBS-риг `human-muscle-rig` v1.2.0 (HMR, 118 костей): rest-позиции HMR (CC BY 4.0, robin38n/human-muscle-rig; константы вшиты, JSON в репо не входит), координаты `(x вперёд, y вверх, z вправо) → HMR (−z, y, x)`; 22 aim-кости `HMR_RETARGET_BONES` (spine_01..05, neck_01/02, head, upper_arm_l/r, forearm_l/r, hand_l/r, thigh_l/r, shin_l/r, foot_l/r, toes_l/r); 16 ID каталога задают цели (`HMR_SUPPORTED_JOINTS`), 19 не поддержаны (`HMR_UNSUPPORTED_JOINTS`); позвоночник — 5 сегментов передискретизацией ломаной SACROILIAC→LUMBAR_L4_L5→LUMBAR_SPINE→THORACIC_SPINE→CERVICAL_SPINE, шея `neck_01`/`neck_02`/`head`, рука SHOULDER→ELBOW→WRIST→FINGER_MCP, нога HIP→KNEE→ANKLE→MTP→TOE_IP; `pelvisPosition` = rest pelvis (0, 0.855019, 0.037071) + масштаб (1.71/H) × дельта середины HIP L/R, clamp ±0.4 м; root/groundOffset не трогаются, таз не вращается; мышцы/Heatmap не ретаргетятся; `retargetFullBodyFrameToHmr(frame, anthropometry?)`, `retargetHmrForMotionSpec(spec, phasePct, anthropometry?)` (эквивалент `simulateFullBodyCurve(stepPct:1)`), `HMR_RETARGET_NOTE_RU/_EN`, `quatAngleDeg`, `HMR_REST_POSITIONS`, `HMR_REST_PELVIS`, `HMR_HEIGHT_M=1.71`, `HMR_PELVIS_CLAMP_M=0.4`, `HmrExternalPose`; детерминизм, вход не мутируется. `full-body-rom-reference.json` — 35/65 DOF (22 сустава, 66 направлений, 20 источников; `yamada2025` L4–L5 2 направления, `tani2023` КПС; 30 DOF без проверенных данных; `rom-reference.ts` не менялся, реестр заморожен). `anthropometry.ts` — только provenance-комментарий у `MUSCLE_SPECIFIC_TENSION_N_PER_CM2 = 30` (значение не менялось: Erskine 2009 30±5 Н/см²; разброс 15–61 Н/см²; реестр PCSA к активации не подключён). UI-слой (справочный блок `motion-muscle-source`, EN-модули) — в `biomechanics-3d-ui` / `biomechanics-i18n`.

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
  ЦМ (`comPathM`, `comVerticalRangeM`, `potentialEnergyRangeJ = m·g·Δh`, `comPeakPhasePct`) и 13 строк (12 суставов + срединная голова `CRANIO_CERVICAL` MIDLINE)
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
  линии live/burn-in 960×540); `biomechanics-3d-ui` — 10 секций, Motion Studio, «Позы», «Анатомия», HUD;
  `biomechanics-testing-qa` — 34 файла/698 тестов, tsgo, guard-блокеры (67 prod), coverage (89.04% (замер до WS-D: 15/331 и 32/606)/87.78% statements/lines; branches/functions <85%).
- `body-map` и `body-map/references/3d-anatomy-rig.md` — риг, манифест, HQ Open Anatomy 3D (147/41,
  CC BY 4.0), слои, лицензии, GLB.
- `docs/biomechanics-execution-report.md`, `docs/biomechanics_integration_plan.md`,
  `.opencode/skills/biomechanics-motion-sim/references/engine-and-ui-contract.md`.

## Команды проверок

```bash
npm run type-check                 # tsgo --noEmit (fallback: type-check:tsc)
npm run test:biomechanics          # 34 файла / 698 тестов (движок 17/383 + UI 17/315)
npm run test:biomechanics:coverage # итерация 17: движок 89.04% (замер до WS-D: 15/331 и 32/606) statements/lines (branches 78.56%, functions 91.92%); полный набор 87.78% (branches 77.7%, functions 77.34%)
npm run verify:biomechanics        # Rust CLI tools/he-verify: guard R1/R3 + ассеты/каталог/GLB + HQ-валидация + HMR (67 prod-файлов)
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
- Тесты: движок — `clip-edit.test.ts` (15), `core.test.ts` (21), `cv-rep-analysis.test.ts` (12), `cv.test.ts` (23), `engine.test.ts` (35),
  `extras.test.ts` (9), `full-body.test.ts` (54), `full-body-rig.test.ts` (4), `hmr-retarget.test.ts` (18), `human-muscle-rig.test.ts` (11), `motion-specs.test.ts` (6),
  `muscle-source-registry.test.ts` (13), `poses.test.ts` (49), `review-fixes.test.ts` (20), `rom-reference.test.ts` (23), `video-whatif.test.ts` (39) = 383;
  UI — `biomechanics-3dview-en` (4), `biomechanics-clip-editor` (14), `biomechanics-i18n` (18), `biomechanics-lab-hub` (21),
  `biomechanics-labhub-en` (20), `biomechanics-live-anatomy` (15), `biomechanics-media-library` (8), `biomechanics-motion-sim` (40),
  `biomechanics-muscle-source` (8), `biomechanics-open-anatomy` (16), `biomechanics-poses-panel` (50), `biomechanics-talktofit` (9),
  `biomechanics-talktofit-player` (7), `biomechanics-video-studio` (40), `biomechanics-video-whatif` (9), `biomechanics-video-whatif-en` (6),
  `video-lab-hub` (4) = 315; итого 34 файла / 698 тестов
  (история: 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417 → 23/450 → 23/460 → 28/547 → 32/606 → 33/640 → 34/698).
- Ограничения: HQ-анатомия статична (поза не анимируется; анимация фаз — только в опциональном режиме
  «Кинематика» на синтетическом риге); маппинг Heatmap групповой 41 vs 107 (часть proposed-групп без
  меша); ~1.03M треугольников — FPS/RAM на GPU/Android не измерялись; full-body слой — кинематика/норм.
  оценка, не полная физика; `Biomechanics3DView` упражнения по-прежнему на legacy `SimulationFrame`. Живой 3D-анимация упражнений — `talktofit-player/` (MIT, 4 файла, динамический import; итерация 10), guard — 67 prod-файлов; HMR-ретаргет (итерация 17) приближённый (48 aim-костей, 24/35 суставов, 11 не поддержаны; пальцы/пояс — приближённо; мышцы/Heatmap не ретаргетятся); ROM 44/65 DOF (26 суставов, 85 направлений, 27 источников; 21 DOF без данных); реестр PCSA (58/73, 289 значений) — справочно, к активации не подключён; docs/2-слой повторов видео (`cv-rep-analysis.ts`) — дополнение (пороги иллюстративны, не норматив; T-Bar Row — профиль, не 33-е упражнение; `DIAGONAL`/`SIDE_FRONT` → `unknown`; `hipsDisplacementCm` при видимых ТБС; последний повтор `squeezeMs` — `na`).
  Общий `type-check:tests` красный из-за 3 чужих ошибок в arm-тестах, не из-за биомеханики; `npm run build` → exit 0
  (итерация 9: `✓ built in 8m 34s`, sync-скрипты OK, PWA 364 entries, 95235.63 KiB; итерация 7, на тот момент: `3m 11s`,
  PWA 353 entries, 94618.85 KiB); прямой `vite build` тоже OK. Ранее временно
  падал на чужом `sync:exercise-media` (manifest v2 vs v1), блокер снят внешней сессией — см. `biomechanics-testing-qa`.

## Аддендум из docs/1 (27.12.2026): физическое ядро

Источник — `docs/1/` (3 файла: ТЗ на 1130 строк, промт на 71 строку, «Навыки (SKILL.md) и стек
инструментов» на 441 строку). В docs/1 стек нативный Android: Kotlin `:core:biomechanics-engine`,
Gradle, NDK/C++20, Filament, MediaPipe Tasks Android; в этом репозитории ядро — **TS-модули
`src/engines/biomechanics/*`** (React/WebGL2/Canvas, Capacitor WebView, офлайн, 0 Python), а Rust
`he-verify` — только guard. Этот аддендум **только дополняет** существующий текст навыка; маппинг
5 навыков docs/1:

| docs/1 навык                    | В репозитории                                          |
| ------------------------------- | ------------------------------------------------------ |
| `biomechanics-physics-engine`   | этот навык `biomechanics-engine` (аддендум ниже)       |
| `interactive-video-pose-editor` | `.opencode/skills/biomechanics-whatif-editor/SKILL.md` |
| `filament-3d-anatomy-pipeline`  | `.opencode/skills/biomechanics-3d-pipeline/SKILL.md`   |
| `android-ondevice-cv-vbt`       | `biomechanics-cv-video` (аддендум от 27.12.2026)       |
| `android-quality-stopgate`      | `.opencode/skills/biomechanics-stopgate/SKILL.md`      |

### R1–R5 из docs/1 (адаптировано)

- **R1 — 0 Python:** ни `.py`/`.pyc`/`.ipynb` в репозитории; расчёты, тесты, генераторы и guard — TS/Node
  и Rust (`tools/he-verify`); проверяется `npm run verify:biomechanics` (`0 Python files`).
- **R2 — Offline-First:** ядро, симулятор, ассеты (`public/models`, `public/biomechanics`,
  `public/mediapipe`) и тесты работают без сети; сеть — только опциональный `sync.ts`.
- **R3 — без заглушек/псевдо-физики/примитивов:** запрещены `Math.random()`, фиктивные коэффициенты,
  захардкоженные углы и primitive-меши вместо анатомии; расчёты — детерминированные уравнения;
  guard ловит `TODO`/`FIXME`/`NotImplementedError`/`Math.random(` (67 prod-файлов на 28.12.2026, итерация 17).
- **R4 — безопасная интеграция:** ядро изолировано (без DOM/React), существующие маршруты/схемы не
  ломаются; UI подключается последним минимальным диффом.
- **R5 — production-grade 3D:** Three.js 0.160.1 WebGL2 PBR + реальные `.glb`: риг
  `anatomy_athlete.glb` (35 костей/107 `muscle_*`/109 sub-mesh) и HQ `open-anatomy-{male,female}.glb`
  (147 структур/41 группа, CC BY 4.0); генераторы — Node, без Python.

### Антропометрия de Leva (M/F)

- `src/engines/biomechanics/anthropometry.ts`: `DE_LEVA_BODY: Record<Sex, …>` — раздельные таблицы масс
  сегментов для `MALE` и `FEMALE` (de Leva 1996, Tables 1–2, нормировано на 100% массы тела; женские
  доли нормированы делителем 99.59 → 1.00412), `normalizedBodyFractions(sex)`, `segmentMassKg`,
  `segmentInertiaKgM2`, `segmentCom` (`comRatio` одинаков по полу, различаются массовые доли),
  `defaultAnthropometry({ sex, heightCm, bodyWeightKg, … })`, `normalizeAnthropometry`,
  `computeCenterOfMass`, `weightedCom`, `comBalanceOffsetCm`.
- Константы: `GRAVITY = 9.80665` м/с²; `MUSCLE_SPECIFIC_TENSION_N_PER_CM2 = 30` (PCSA → максимальная
  изометрическая сила; значение не менялось — в итерации 16 добавлен только provenance-комментарий: Erskine 2009
  DOI 10.1007/s00421-009-1085-7, PMID 19468746, in vivo m. quadriceps femoris, n=27, 30 ± 5 Н/см²; единого σ нет —
  Arnold 2010/Wickiewicz 1983 через Montefiori 2020 (DOI 10.1371/journal.pone.0242973) — 61 Н/см²; Maganaris 2001
  PMID 11181594 — soleus/TA 15.0–15.5 Н/см²; O'Brien 2010 PMID 19748968 — quadriceps ~55–60 Н/см²; реестр PCSA/Fmax
  справочный, к активации не подключён); длины сегментов калибруются по росту и габаритам снаряда (диск 450 мм).
- `sex: Sex = 'MALE' | 'FEMALE'` приходит из профиля/антропометрии и передаётся в `simulator`,
  `inverse-dynamics`, `video-whatif.ts` (`sex?: Sex`, по умолчанию `MALE`).

### Top-Down рекурсивная обратная динамика Ньютона–Эйлера

Формулы docs/1 (баланс сил/моментов на сегменте `i`):

```
F_i = m_i · a_i − F_ext,i + F_{i+1}
M_i = I_i · α_i + (r_com,i × m_i · a_i) + (r_joint,i+1 × F_{i+1}) + M_{i+1} − (r_ext,i × F_ext,i)
```

и внешний момент сустава `j` (ТЗ §6.2):

```
M_j = m_bar·(g + a_bar_y)·d_perp_bar + Σ_{k ∈ Above(j)} [ m_seg_k·(g + a_seg_y_k)·d_perp_k + I_k·α_k ]
```

где `Above(j)` — строго сегменты проксимальнее/выше сустава `j` по цепи
`снаряд → кисть/запястье → локоть → плечо (GH) → лопаточно-грудной → шея C1–C7 → грудь T1–T12 →
поясница L4–L5/L5–S1 → таз/ТБС → колено → голеностоп/стопа`.

- **Реализация в репо:** `src/engines/biomechanics/inverse-dynamics.ts` — Top-Down
  (`segmentChainLevel`, `isSegmentAbove`), порядок суставов
  `ANKLE < KNEE < HIP < LUMBAR_L4_L5 < SHOULDER < ELBOW < WRIST`; `computeInverseDynamics`,
  `analyticJointMoment`, `computeKneeJointForces`, `barWhipCorrectionCm`.
- **Инвариант L4–L5 (DoD-9):** момент `LUMBAR_L4_L5` считается только по сегментам выше L4–L5
  (грудная часть туловища, руки, голова, снаряд); массы бёдер, голеней и стоп **исключены**; момент
  колена не зависит от стопы. Зафиксировано `isSegmentAbove`/`segmentChainLevel` и тестами
  (`engine.test.ts`, `review-fixes.test.ts`). Тот же инвариант продублирован в `video-whatif.ts`
  (`ALL_UPPER_SEGMENTS` без ног для `HIP`/`LUMBAR`).
- **Внешняя сила:** свободный вес — `m·(g + a_y)` вертикально; трос/рычаг — натяжение вдоль
  unit-вектора тяги, плечо `|r × u|`; bar whip — только при весе ≥ 160 кг и типе грифа не
  `STIFF_POWER_BAR` (3–8 см, `barWhipCorrectionCm`: 0.10/0.12 см на кг сверх 160 для
  `DEADLIFT_WHIP_BAR`/`WL_OLYMPIC_BAR`); наколенники — упругая помощь в глубокой флексии.
- **Спинальные нагрузки (§6.2):**
  `F_compression = (m_upper_body + m_bar)·(g + a_bar_y)·sin(θ_trunk) + F_erector_muscle`,
  `F_erector_muscle = M_L4L5 / d_erector_internal` (`ERECTOR_INTERNAL_ARM_M = 0.05` м),
  `F_shear = (m_upper_body + m_bar)·(g + a_bar_y)·cos(θ_trunk)`; пояс (`equipment.belt`) даёт
  `beltReliefPct = 12.5` (docs/1: 10–15%); `l4l5CompressionN`/`l4l5ShearN` — в `InverseDynamicsResult`.
- **Колено (§6.2 п.4):** `computeKneeJointForces` — `PFJ = 2·F_quad·sin(угол_сухожилия/2)` и
  тибиофеморальный сдвиг (ACL/PCL-нагрузка через угол квадрицепса/хамстрингов); наколенники/бинты
  снижают сдвиг в глубокой флексии.
- **Честные границы:** полная обратная динамика с инерцией/угловыми ускорениями реализована для
  **7 legacy-суставов** (ANKLE, KNEE, HIP, LUMBAR_L4_L5, SHOULDER, ELBOW, WRIST) и 34 пучков;
  `full-body.ts` — кинематико-нормированный слой (35 суставов/107 пучков, `activationNorm` 0..1, не
  Ньютоны) + `summarizeFullBodyGravity` (статические моменты силы тяжести `M = Σ m·g·(x_com − x_joint)`
  для 12 суставов; итерация 15 — 13 строк + голова) + **итерация 12/15:** `summarizeFullBodyDynamics` (GRF/CoP всего тела и моменты 13 строк
  конечностей с гравитацией и инерцией по конечным разностям, de Leva 1996; 23 сустава каталога и 3D-тензор
  инерции — нет); `video-whatif.ts` — статические моменты силы тяжести
  на кадре (de Leva M/F + снаряд), **не** полная ОД. Не выдавать одно за другое.

### 10 суставных комплексов Full-Body: требование docs/1 → состояние в репо

| #   | Комплекс (docs/1)                     | Требование (кратко)                                                                                 | В репозитории                                                                                                                                                                                                                                                                                                                     | Статус                                    |
| --- | ------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| 1   | Запястье (`WRIST`)                    | `wrist_extension_deg`, лучевая/локтевая девиация, залом кисти                                       | legacy-момент `WRIST` в `inverse-dynamics.ts`; `video-whatif.ts`: `wristDeviationLeft/Right`, ошибка `wrist_extension` > 25°; ROM-клампа кисти в `WHATIF_JOINT_ROM_DEG` нет                                                                                                                                                       | частично (What-If + legacy-момент)        |
| 2   | Локоть (`ELBOW`)                      | сгибание/разгибание, ROM                                                                            | legacy-момент `ELBOW`; `WHATIF_JOINT_ROM_DEG.ELBOW 5–180`; `video-whatif` `elbowFlexDeg`; `kinematics` `ELBOW 0–180`                                                                                                                                                                                                              | есть в legacy-модели / What-If            |
| 3   | Плечевой (`SHOULDER`/GH)              | `shoulder_abduction_deg`, `forearm_stack_error_deg`, импинджмент > 75–80°                           | legacy-момент `SHOULDER`; `video-whatif`: `elbowFlareDeg`, `forearmStackDeg`, ошибки `elbow_flare_impingement` (> 75°) и `forearm_stack` (> 12°); 3D-ОД плеча с внутренней/наружной ротацией — нет                                                                                                                                | частично (What-If-модель + legacy)        |
| 4   | Лопаточно-грудной (`SCAPULOTHORACIC`) | ретракция/протракция, элевация/депрессия, шраг, ритм 2:1                                            | сустав есть в каталоге `full-body.ts` и маппинге (`SCAPULOTHORACIC`); расчёта ритма 2:1/шрага и `scapular_elevation_max_cm` (3.0 см) нет                                                                                                                                                                                          | остаётся (`requiresEngineExtension`)      |
| 5   | Шейный отдел (`C1–C7`)                | наклон головы, гиперэкстензия, Forward Head Posture                                                 | сустав в каталоге тел; `video-whatif`: `cervicalDeltaDeg`, ошибка `cervical_hyperextension` > 20°; полной ОД/момента нет                                                                                                                                                                                                          | кинематика/What-If; ОД остаётся           |
| 6   | Грудной отдел (`T1–T12`)              | кифоз/разгибание, компенсации в тягах/жиме стоя                                                     | сустав в каталоге; `video-whatif`: `thoracicDeltaDeg`, ошибка `thoracic_kyphosis` > 10°; полной ОД нет                                                                                                                                                                                                                            | кинематика/What-If; ОД остаётся           |
| 7   | Поясничный (`L4–L5`/`L5–S1`)          | компрессия/сдвиг, IAP/пояс, erector                                                                 | legacy `LUMBAR_L4_L5`: моменты, `l4l5CompressionN`/`l4l5ShearN`, пояс 12.5%, erector 0.05 м, `EXCESSIVE_SHEAR`/`EXCESSIVE_COMPRESSION` в `scoring.ts`; `L5–S1` — каталог/кинематика, отдельной физики нет                                                                                                                         | есть для L4–L5 (legacy); L5–S1 — остаётся |
| 8   | Таз и ТБС (3D)                        | APT/PPT (Butt Wink), hip shift, Trendelenburg, FAI, ротация бедра                                   | legacy-момент `HIP`; `WHATIF` `pelvicTiltDeg`/`hipShiftCm`, ошибки `butt_wink` (7.5° при колене > 100°) и `pelvic_tilt` (10°); 3D-ротация бедра/Trendelenburg/FAI не реализованы                                                                                                                                                  | частично; Trendelenburg/FAI — остаётся    |
| 9   | Колено (`KNEE`)                       | PFJ, тибиофеморальный сдвиг (ACL/PCL), вальгус/варус, бинты                                         | legacy-момент `KNEE` + `computeKneeJointForces` (PFJ, tibiofemoral shear, sleeves); `video-whatif`: `kneeFlexDeg`, `kneeValgusDeg`, ошибка `knee_valgus` > 5°; `scoring` `KNEE_VALGUS` (> 5°, cm→deg ×1.1), `HEEL_LIFT`                                                                                                           | есть (legacy) + What-If                   |
| 10  | Голеностоп и стопа 3D                 | дорсифлексия/подошвенное, ахилл (gastro/soleus), пронация/супинация, отрыв пятки/носка, CoP 6 точек | legacy-момент `ANKLE`; CoP в `simulator.ts` (`cop`: `heelLoadPct`/`toeLoadPct`, проекция) и `cv-pipeline` (`toeDiveWarning`); `video-whatif`: `ankleFlexDeg`, `heelLiftCm`, ошибка `heel_lift` > 1.5 см; раздельного момента ахилла gastro/soleus и 6-точечного CoP нет; `ankle_pronation_max_deg` (8°) в `ErrorRules` не заведён | частично; ахилл/6-точечный CoP — остаётся |

- **Kinetic Chain Leak Detection** (восходящий/нисходящий/стержневой каскады, ТЗ §6.2 п.10) — как
  отдельный причинно-следственный детектор **не реализован**; `scoring.ts` фиксирует симптомы
  (`LATERAL_ASYMMETRY`, `BUTT_WINK`, `KNEE_VALGUS`…), What-If показывает `resolved`/`introduced`.
  Не называть эвристики каскадным анализом; расширение — с тестами и пометкой в спеке.
- **CoP Foot Balance:** в репо — `cop` по линии пятка–носок (`xCm`, `alongFootPct`, `heelLoadPct`,
  `toeLoadPct`), а не 6-точечная модель docs/1 (пятка/1-я/5-я плюсневая на каждой ноге).

### Активация пучков, `RelativeSharePct`, `geometry_modifiers`

Формулы docs/1:

```
Activation_k = [ M_j · ( PCSA_k · MA_k(θ) · FL_k(θ) · G_k(geometry) )
               / Σ_m ( PCSA_m · MA_m(θ) · FL_m(θ) · G_m(geometry) ) ] / MaxIsometricForce_k
RelativeShare_k(t) = ( Activation_k(t) · PCSA_k ) / Σ_m ( Activation_m(t) · PCSA_m ) · 100%
```

- `Activation_k` клиппируется в `[0.0, 1.0]`; `Σ_m RelativeSharePct = 100.0% ± 0.1` в каждый момент;
  список автосортируется «Больше → Меньше»; для двусуставных (прямая бедра, хамстринги) — парадокс
  Ломбарда (учёт смежного сустава через `biarticular_flag` в `exercises.json`; отдельного терма
  парадокса в legacy-формуле нет — не заявлять).
- **В репо (`muscles.ts`):** `MUSCLE_CATALOG` (34 пучка, `engine: existing`), `momentArmAt`,
  `normalizedFiberLength`, `forceLengthFactor`, `geometryMultiplier`/`geometryStateFromEquipment`,
  `computeMuscleActivations` → `activation` (0..1) + `normLength`; `buildBundleCard`,
  `bundleVisibleInLayer`, `HEATMAP_STOPS`/`heatmapColor`.
- **`geometry_modifiers`** (`types.ts`/`exercises.json`): `stance_width`, `foot_flare_deg`,
  `grip_width`, `bench_incline_deg`, `forearm_rotation` (+ `elbow_abduction_deg` в docs/1 §8.3);
  в `video-whatif.ts` — `geometryModifiers(edits, pattern, flare)`: ширина стойки (`adductor_magnus`
  ×1.25/×0.85), разворот носков 0..45° (`gluteus_maximus_inferior` 0.9→1.15), наклон скамьи/хват/
  ротация/флэр локтей — множители спроса пучков (модельные, не физиологические).
- **`RelativeSharePct`:** в legacy `computeMuscleActivations` доли не отдаются; реализовано в
  `video-whatif.ts` для **32 пучков `WHATIF_MUSCLES`** (`shares` с подгонкой остатка к 100.0%,
  `beforePct`/`afterPct`/`deltaPct`, `topMuscles` топ-4); в `full-body.ts` — `activationNorm` 0..1
  (нормированная модельная оценка 107 пучков, не PCSA-взвешенная доля).
- **`BottomToTopProfile`** (Нижняя 0–33% / Середина 34–66% / Верхняя 67–100%, `rom_curve_points` с
  шагом 2–5%, `peak_pct`, `peak_angle_deg`, `deltaFromBaselinePct`): в legacy `simulateExerciseCurve`
  есть `muscleSummaries` (`peakActivation`, `peakPhasePct`, `peakAngleDeg`, `modeAtPeak`,
  `meanActivation`, `effectiveTutSec`, `stretchTimeSec`) — зонной разбивки и `rom_curve_points` в
  ядре нет; в `video-whatif.ts` — дельты «факт → правка» на кадре. Зонный профиль/кривые Bottom→Top
  для What-If UI — остаётся (если UI считает по кадрам `computeVideoWhatIf`, не выдумывать числа вне
  ядра).

### Единый источник порогов (`error_rules` ТЗ §8.3)

Полный список §8.3 (14 порогов): `butt_wink_delta_deg 7.5`, `bar_drift_max_cm 4.5`,
`heel_lift_max_cm 1.5`, `good_morning_hip_rise_ratio 1.75`, `knee_valgus_max_deg 5.0`,
`elbow_flare_max_deg 75.0`, `forearm_stack_max_deg 12.0`, `max_shear_force_newtons 1800.0`,
`thoracic_kyphosis_max_delta_deg 10.0`, `cervical_hyperextension_max_deg 20.0`,
`scapular_elevation_max_cm 3.0`, `wrist_extension_max_deg 25.0`, `pelvic_tilt_max_delta_deg 10.0`,
`ankle_pronation_max_deg 8.0`; плюс `rehab_safe_limits.max_shear_force_rehab_newtons 1200.0`,
`max_knee_flexion_rehab_deg 95.0`, WL `max_bar_loop_cm 6.0`.

- **Сейчас в репо:** `ErrorRules` (`types.ts`) и `exercises.json` (`error_rules`) содержат 6–7 полей
  (`butt_wink_delta_deg 7.5`, `bar_drift_max_cm 4.5`, `heel_lift_max_cm 1.5`,
  `good_morning_hip_rise_ratio 1.75`, `knee_valgus_max_deg 5.0`, `max_shear_force_newtons 1800`,
  опц. `max_shear_force_rehab_newtons`); `video-whatif.ts` `WHATIF_ERROR_RULES` — 9 полей ErrorDiff
  (`butt_wink 7.5`, `heel_lift 1.5`, `elbow_flare 75`, `forearm_stack 12`, `wrist_extension 25`,
  `knee_valgus 5`, `thoracic_kyphosis 10`, `pelvic_tilt 10`, `cervical_hyperextension 20`).
- **Правило:** единый источник — `error_rules` из ТЗ §8.3 (JSON `exercises.json` → `ErrorRules`) и
  `WHATIF_ERROR_RULES` для ErrorDiff; не плодить третьи копии порогов в UI/скоринге/тестах. При
  расширении `ErrorRules` (добавить `elbow_flare_max_deg`, `forearm_stack_max_deg`,
  `wrist_extension_max_deg`, `thoracic_kyphosis_max_delta_deg`, `pelvic_tilt_max_delta_deg`,
  `cervical_hyperextension_max_deg`, `scapular_elevation_max_cm`, `ankle_pronation_max_deg`) —
  синхронно обновить `types.ts`, `scripts/build-biomechanics-exercises.mjs` → `exercises.json`,
  `video-whatif.ts` (`WHATIF_ERROR_RULES`), `scoring.ts` и тесты. Не менять пороги «на глаз».
- **Расхождения docs/1 и принятые решения** (детали — в `docs/BIOMECHANICS-TZ-ADDENDUM-2026-12-27.md`):
  Butt Wink 7° (§7.2) / 7.5° (§8.3) / 8° (§6.4) → **7.5°** при колене > 100°; вальгус 4.5 см (§7.2)
  vs 5° (§8.3/§6.4) → **5°** (`knee_valgus_max_deg`, в `scoring.ts` перевод `см × 1.1`); Good Morning
  1.8 vs 1.75 → **1.75**; залом кисти «> 40°» в тесте навыка vs порог **25°**; elbow flare
  «> 75–80°» → **75°**, диапазон управления 30–90°; дрейф грифа: RMS-допуск 2.5 см (§6.4, штраф
  скоринга) и порог дефекта 4.5 см (§8.3; WL `bar_loop` 6.0 см) — разные величины, не путать.

### Профили дисциплин ББ / ПЛ / ТА (ТЗ §10)

| Профиль                 | Требование docs/1                                                                                                                                                                                                   | В репозитории                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ББ** (§10.2)          | SMH (Stretch-Mediated Hypertrophy), пауза vs отбив (SSC/bounce), Momentum Ratio, Effective TUT (коридор 2–4 с, порог Activation ≥ 0.45), `Lengthened Partials`, SFR, Stimulating Reps, векторы троса/блока          | `bb_profile` в `exercises.json` (`target_eccentric_sec`, `min_pause_stretch_ms`, `bounce_accel_threshold_mps2`, `smh_fiber_length_threshold`, `max_momentum_ratio_pct`, `supports_lengthened_partials`); `disciplines.ts`/`vbt.ts`/`scoring.ts` (`BOUNCE`, `UNCONTROLLED_ECCENTRIC`, `effectiveTutSec`/`stretchTimeSec`), SMH (`computeSmhIndex`), кабельные векторы в `inverse-dynamics`                                                                         |
| **ПЛ** (§10.3)          | виртуальный судья IPF/WRPF/ФПР (глубина, пауза ≥ 0.5 с при ≤ 0.02 м/с, фиксация, hitching/ramping, двойное движение), диагностика мёртвой точки, Leverage Maximizer, LVP/1ПМ дня, офлайн аудио-команды              | `pl_profile` (`federation_ruleset`, `require_parallel_depth`, `min_bench_pause_ms`, `max_pause_velocity_mps`, `detect_hitching_or_ramping`, `enable_audio_commands`); `disciplines.ts` (виртуальный судья/фазы), `vbt.ts` (MCV/PCV/VL/RIR, LVP `estimateOneRmFromVelocity`, `planCompetitionAttempts`), `scoring.ts` (`NO_PARALLEL_DEPTH`, `PAUSE_TOO_SHORT`, `HITCHING`); офлайн аудио-симулятор судейских команд — **не реализован** (проверить при расширении) |
| **ТА** (§10.4)          | 5 фаз рывка/взятия (тяга → обвод колен → подрыв → уход → фиксация), Bar Loop, Scoop/двойное сгибание, early arm bend > 15°, stripper pull, Turnover/Catch Drop, мощность Вт/кг, Split Jerk Dip/Drive, Press-Out IWF | `wl_profile` (`bar_path_mode: S_CURVE`, `max_bar_loop_cm 6.0`, `early_arm_bend_max_deg 15.0`, `max_catch_drop_cm 12.0`, `detect_press_out_iwf`); `disciplines.ts` (фазы ТА), `scoring.ts` (`BAR_LOOP`, `CATCH_DROP`, `PRESS_OUT`, `EARLY_ARM_BEND`), мощность в `vbt.ts`/`simulator` (Вт, Вт/кг)                                                                                                                                                                  |
| **Общее** (§10.1/§10.5) | переключатель ББ/ПЛ/ТА мгновенно меняет веса/правила/метрики/What-If; `bb_profile`/`pl_profile`/`wl_profile`/`rehab_safe_limits` в JSON; каталог 24+                                                                | `getExerciseCatalog()` 32 упражнения; `disciplines.ts` (`DISCIPLINE_PROFILES`), `scoringWeightsFor(profile)`; JSON уже содержит `bb_profile`/`pl_profile`/`wl_profile`/`rehab_safe_limits`/`what_if_knobs`; переключение без сети                                                                                                                                                                                                                                 |

### Что уже реализовано vs остаётся

**Реализовано (подтверждено кодом/тестами/guard на 27.12.2026):**

- de Leva 1996 M/F (`anthropometry.ts`), Winter/de Leva массы/ЦМ/инерция, `GRAVITY`, PCSA-напряжение.
- Top-Down Newton–Euler для 7 legacy-суставов/34 пучков (`inverse-dynamics.ts`, `muscles.ts`,
  `simulator.ts`): моменты, L4–L5 compression/shear, erector 0.05 м, пояс 12.5%, bar whip ≥160 кг,
  наколенники, PFJ и тибиофеморальный сдвиг, трос/рычаг, CoP (пятка/носок).
- Инвариант L4–L5 (DoD-9) и независимость колена от стопы — тесты.
- Синтетические 33-точечные треки без Python (`synthetic-tracks.ts`), VBT (MCV/PCV/VL/RIR/LVP/1ПМ),
  профили ББ/ПЛ/ТА и скоринг 0–100 + «Вердикт тренера» из 3 пунктов (`scoring.ts`), 9 поз
  бодибилдинга (`poses.ts`), What-If оптимизатор симулятора (`whatif.ts`), Safe Zone/Rehab
  (`safe-zone.ts`), Matchmaker (`matchmaker.ts`), Closed-Loop (`closed-loop.ts`; итерация 12 — все 28 групп полного тела и точная карта 107 пучков `FULL_BODY_MUSCLES`), 2-фото/архетип
  (`archetype.ts`), 32 упражнения (`exercises.json`).
- Слой полного тела `full-body.ts`: 35 суставов/8 регионов/107 пучков (кинематика, PULL-only,
  `FullBodyFrame`/`FullBodyCurve`, нормированная оценка 0..1, `summarizeFullBodyGravity` —
  статические моменты 13 строк (12 суставов конечностей + `CRANIO_CERVICAL` MIDLINE, итерация 15), `summarizeFullBodyDynamics` — GRF/CoP + моменты 13 строк с инерцией
  (итерации 12, 15; de Leva Table 4; 28 суставов каталога/полный 3D-тензор — остаётся).
- `video-whatif.ts` (итерация 11): 2-слойная модель, ROM clamp, Gaussian blending, статические
  моменты de Leva M/F, 32 пучка с `Σ RelativeSharePct = 100.0%`, 9 кодов ErrorDiff, пресеты,
  JSON `biomechanics.whatif.v1`.
- Итерация 17: `hmr-retarget.ts` — 48 aim-костей, 24/35 суставов, 11 не поддержаны (пальцы/пояс приближённо); `full-body-rom-reference.json` —
  ROM 44/65 DOF (26 суставов, 85 направлений, 27 источников; 21 DOF без данных; `rom-reference.ts` не менялся);
  `cv-rep-analysis.ts` (профили `video-analysis-profiles.json`, 4 фазы, тайминги, чек-лист 0–100, cue; пороги иллюстративны);
  `cv-pipeline.ts` — аддитивные `identification`/`repAnalysis`/`hipXCm`/`hipYCm`; `full-body.ts` — аддитивные EN-поля;
  `live.ts` — опциональный `lang` в `speakCueQueue`; coverage `test:biomechanics:coverage` — 89.04% (замер до WS-D: 15/331 и 32/606)/87.78% statements/lines
  (branches 78.56%/77.7%, functions 91.92%/77.34% — ниже 85%, честно); 34 файла / 698 тестов; guard 67 prod-файлов.
- Итерация 16 (история итерации 16): `hmr-retarget.ts` — приближённый aim-ретаргет 35-суставного кадра на HMR (`human-muscle-rig` v1.2.0,
  22 aim-кости, 16/35 суставов, 19 не поддержаны; мышцы/Heatmap не ретаргетятся); `full-body-rom-reference.json` —
  ROM 35/65 DOF (22 сустава, 66 направлений, 20 источников; 30 DOF без данных; `rom-reference.ts` не менялся);
  `anthropometry.ts` — provenance-комментарий σ (значение 30 Н/см² не менялось); PCSA/Fmax/Lopt — показан в UI
  Motion Studio справочно (`biomechanics-muscle-source.ts`).

**Остаётся / не заявлять как готовое:**

- Полная обратная динамика с инерцией/угловыми ускорениями для 28 новых суставов/73 proposed
  (сейчас — кинематико-нормированный слой `full-body.ts`, не Ньютоны).
- 11 неподдержанных суставов aim-ретаргета на HMR (`TEMPOROMANDIBULAR`, `COSTOVERTEBRAL`, `PUBIC_SYMPHYSIS`,
  `PROXIMAL_RADIOULNAR`, `DISTAL_RADIOULNAR`, `PATELLOFEMORAL`, `PROXIMAL_TIBIOFIBULAR`, `DISTAL_TIBIOFIBULAR`,
  `SUBTALAR`, `MIDTARSAL`, `TARSOMETATARSAL`) и 5 HMR unmapped пучков; moment arms из `.osim` (OpenSim runtime)
  и 15 `NOT_FOUND`; подключение реестра PCSA/Fmax/Lopt к активации (выбор σ/валидация); ROM-справочник 44/65 DOF —
  21 DOF без проверенных данных; coverage branches/functions <85%.
- Полные 10 суставных комплексов: лопаточно-грудной ритм 2:1 и шраг; полная ОД шейного/грудного;
  L5–S1 отдельно; Trendelenburg/FAI/ротация бедра 3D; ахилл gastro/soleus раздельно; 6-точечный CoP;
  `scapular_elevation_max_cm`/`ankle_pronation_max_deg` в `ErrorRules`.
- Kinetic Chain Leak Detection (восходящий/нисходящий/стержневой каскады).
- `BottomToTopProfile` / `rom_curve_points` / `deltaFromBaselinePct` в ядре и What-If UI;
  `RelativeSharePct` в legacy-симуляции (сейчас — What-If 32 пучка и `activationNorm` full-body).
- Полный набор 14 порогов §8.3 в одном `ErrorRules`; офлайн аудио-симулятор судейских команд ПЛ.
- Покрытие строк ≥ 85% (JaCoCo-отчёт не настроен; не заявлять PASS по DoD-6); FPS/RAM на Android;
  UI/тесты/бенчмарк `onDrag` ≤ 16 мс для этапа 4 (`biomechanics-whatif-editor`, `biomechanics-stopgate`).

При расширении ядра: если сустав/DOF/пучок не имеет физики — `requiresEngineExtension: true` в
спецификации движения (`biomechanics-motion-sim`), не выдавать каталог за готовую физику; новые
пороги — только из `error_rules`/docs/1 или с явной пометкой «модельная оценка»; см.
`docs/BIOMECHANICS-TZ-ADDENDUM-2026-12-27.md`.

## Итерация 18 (29.12.2026)

- `export.ts`: `locale` в `buildSummaryFromAnalysis`/`buildReportSvg` (RU-дефолт байт-в-байт) + PDF-транслитерация `°`/кавычек/символов; `engine.test.ts` 34 → 35 (RU default = explicit ru, EN summary/SVG без кириллицы, PDF `12 deg`/`"trajectory"`).
- Движковые расчёты/каталог в итерации 18 не менялись; EN-слой — в UI-модулях (`biomechanics-motion-en.ts`, `biomechanics-cv-en.ts`, `biomechanics-poses-en.ts`, `biomechanics-export-en.ts`, `biomechanics-labhub-en.ts`).
- **Счётчики/проверки итерации 18:** `test:biomechanics` — **34 файла / 698 тестов** (движок 17/383 + UI 17/315), `npm run type-check` — exit 0, `verify:biomechanics` — **67 prod-файлов** (без изменений), `verify:apk-design` — OK, `test:biomechanics:coverage` — Statements/Lines **90.29%** (51533/57073), Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0 (функции ≥85%; branches <85% честно, без `v8 ignore`); build clean worktree — `✓ built in 1m 46s` промежуточная и финальная `✓ built in 11m 42s` при загруженной машине (PWA 393 entries / 98316.35 KiB); Chrome-QA RU/EN 390×844/1440×900 — `QA_ISSUES=0` (см. `docs/biomechanics-execution-report.md` §2).
