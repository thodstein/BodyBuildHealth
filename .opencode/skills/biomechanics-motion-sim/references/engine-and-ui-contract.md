# Контракт движка и UI биомеханики (для навыка motion-sim, полное тело)

Факты сверены с репозиторием 26.12.2026 (HQ Open Anatomy 3D, вкладка «Позы», видео-студия, 10 секций
лаборатории). Перед правками перечитай актуальные файлы — модуль молодой и мог измениться.

**Полное тело:** каталог — все регионы (`head_neck`, `trunk`, `pelvis`, `shoulder_girdle`,
`upper_limb`, `hand`, `lower_limb`, `foot`), 35 суставов/DOF-групп и 107 пучков (34 existing + 73
proposed) в `references/full-body-joints.json` / `full-body-muscles.json` и копиях
`src/data/biomechanics/full-body-{joints,muscles}.json`. Физическое ядро (обратная динамика)
по-прежнему считает 7 legacy-суставов/34 пучка; слой полного тела `full-body.ts` даёт кинематику 35
суставов и нормированную модельную оценку 107 пучков (0..1, PULL — не Ньютоны и не полная физика ОД).
В `sim` два взаимоисключающих режима: `fullbody` (Motion Studio) и `exercise` (3D-вьюер упражнения) —
один WebGL-контекст. Motion Studio по умолчанию показывает **HQ Open Anatomy 3D**
(`BiomechanicsOpenAnatomy3D`: 147 структур/41 группа мышц, ~1.03 млн треуг., Meshopt, статическая
анатомическая поза, CC BY 4.0), опционально — «Кинематика» (`BiomechanicsFullBody3D`: синтетический
риг 35/107 с анимацией по фазам), без WebGL — SVG-фолбэк. 3D-риг и ассеты — зона `body-map`
(`body-map/references/3d-anatomy-rig.md`).

## 1. Где что лежит

| Слой      | Файлы                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ядро      | `src/engines/biomechanics/*.ts` (**39 production TS**: `types.ts`, `anthropometry.ts`, `kinematics.ts`, `inverse-dynamics.ts`, `muscles.ts`, `exercises.ts`, `simulator.ts`, `full-body.ts`, `hmr-retarget.ts`, `cv-rep-analysis.ts`, `poses.ts`, `scoring.ts`, `disciplines.ts`, `whatif.ts`, `video-whatif.ts`, `clip-edit.ts`, `safe-zone.ts`, `archetype.ts`, `matchmaker.ts`, `closed-loop.ts`, `rom-reference.ts`, `muscle-source-registry.ts`, `store.ts`, `sync.ts`, `export.ts`, `glb.ts`, `cv-*.ts`, `live.ts`, `video-capture.ts`, `synthetic-tracks.ts`, `filters.ts`, `dtw.ts`, `vbt.ts`, `index.ts` + 4 файла `talktofit-player/`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Каталог   | `src/data/biomechanics/exercises.json` + копия `public/biomechanics/exercises.json` (генерируются `scripts/build-biomechanics-exercises.mjs`; 32 упражнения); `src/data/biomechanics/full-body-{joints,muscles}.json` (35 суставов/8 регионов/107 пучков); `open-anatomy-catalog.json` (147 структур/41 группа) + `open-anatomy-map.ts`; `src/data/biomechanics/motion-sim/straight-punch.spec.json` (пример спеки для UI/тестов); `public/biomechanics/poses/demo_double_biceps.jpg` (демо-кадр, 124 264 Б)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Риг       | `public/biomechanics/anatomy_rig_manifest.json` (и копия в `src/data/biomechanics/anatomy-rig-manifest.json`; 35 костей/107 пучков/33 MediaPipe), `public/models/anatomy_athlete.glb` (2.44 МБ, 109 sub-mesh, 35 костей, 107 `muscle_*`, 35 суставов скина, 109 PBR-материалов с normalTexture, 3 текстуры, 0 primitive), `public/models/equipment_atlas.glb` (0.04 МБ, 5 мешей); HQ: `public/models/open-anatomy-male.glb` (7 614 076 Б), `open-anatomy-female.glb` (8 134 732 Б), `OPEN_ANATOMY_ATTRIBUTION.md` (BodyParts3D/HuBMAP/MakeHuman, CC BY 4.0; 128 (male) / 133 (female) мешей, ~1.03 млн треуг., Meshopt+quantization, статическая поза; GLB/каталог/атрибуция проверяются guard и 2 файловыми тестами `biomechanics-open-anatomy.test.tsx`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| UI        | `BiomechanicsLabHub.tsx` (10 секций `sim/video/poses/anatomy/diary/optimize/match`; в `sim` режимы `fullbody`/`exercise`), `BiomechanicsMotionSim.tsx/.css` (Motion Studio: 5 табов, HQ Open Anatomy по умолчанию/«Кинематика»/SVG-фолбэк, инспектор, график, таймлайн), `BiomechanicsOpenAnatomy3D.tsx/.css`, `BiomechanicsFullBody3D.tsx`, `BiomechanicsAnatomyPanel.tsx/.css` (вкладка `anatomy`), `BiomechanicsPosesPanel.tsx/.css` (вкладка `poses`), `Biomechanics3DView.tsx` (режим `exercise`; HUD/`selectedBundleId`), `BiomechanicsVideoPanel.tsx` + `BiomechanicsVideoStage.tsx` + `BiomechanicsVideoStudio.css` + `BiomechanicsVideoOverlay.ts` (видео-студия)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Документы | `docs/Модуль биомеханики, пучков мышц и видеоанализа (BodyBuildHealth).md` (ТЗ), `docs/biomechanics_integration_plan.md`, `docs/biomechanics-execution-report.md`, `docs/BIOMECHANICS-REFERENCES-QUALITY-AUDIT-2026-12-25.md` (аудит референсов)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Проверки  | `npm run type-check` (tsgo; fallback `type-check:tsc`), `npm run test:biomechanics`, `npm run verify:biomechanics` (Rust CLI `tools/he-verify`), `npm run build:biomechanics-assets`, `npm run verify:apk-design`, `npm run build` (exit 0, проверено verifier 26.12; см. §5)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Guard     | `scripts/he-verify.mjs biomechanics` / Rust `tools/he-verify/src/biomechanics.rs` (`scripts/verify-biomechanics-guards.mjs` — тонкий алиас): 0 `.py`/`.pyc` в репо; нет `Math.random`/`TODO`/`FIXME`/`NotImplementedError` в production-модуле биомеханики (порог ≥21 файл, сейчас **67 prod-файлов**: 39 TS движка (вкл. 4 файла `talktofit-player/`, `clip-edit.ts`, `video-whatif.ts`, `rom-reference.ts`, `muscle-source-registry.ts`, `hmr-retarget.ts`, `cv-rep-analysis.ts`) включая `poses.ts`/`index.ts` + 4 data `.ts` (`arm-anatomy-map.ts`, `arm-muscle-meshes.ts`, `human-muscle-rig-map.ts`, `open-anatomy-map.ts`) + 20 UI (18 `Biomechanics*.tsx` включая MotionSim/OpenAnatomy3D/LiveAnatomy3D/AnatomyPanel/PosesPanel/VideoPanel/VideoStage/TalkToFit3D + `BiomechanicsVideoOverlay.ts` + `BiomechanicsI18n.ts`; lowercase `biomechanics-*.ts` вкл. `biomechanics-cv-en.ts`/`biomechanics-motion-en.ts` guard-регексом `Biomechanics[A-Za-z0-9]*` не считаются; `video-analysis-profiles.json` не считается) + `thermal-native.ts` + 3 build-скрипта; HQ-валидация GLB/каталога/атрибуции + `human-muscle-rig`); 32 упражнения; `.glb` без primitive-мешей, с skin ≥35 суставов, ≥107 `muscle_*`, 109 PBR-материалов с normalTexture, 3 текстуры; манифест ≥107 пучков/≥35 костей, все имена манифеста есть в GLB; **HQ-валидация:** `open-anatomy-male/female.glb` ≤35 МБ, glTF 2.0, `buf.len() ≥ 20` + JSON-чанк `0x4E4F534A`, `meshes ≥120` (128/133), `extensionsUsed` содержит `EXT_meshopt_compression` и `KHR_mesh_quantization`, `open-anatomy-catalog.json` ≥147/`muscles` ≥41/непустые уникальные `key`, `OPEN_ANATOMY_ATTRIBUTION.md` (`CC BY 4.0`, `BodyParts3D`, `MakeHuman`); та же проверка `≥20`/JSON-чанка — у legacy-рига (полировка P3) |

## 2. Модель упражнения (legacy 7 суставов)

`src/engines/biomechanics/types.ts`:

- `LEGACY_JOINT_KEYS = ['ANKLE', 'KNEE', 'HIP', 'LUMBAR_L4_L5', 'SHOULDER', 'ELBOW', 'WRIST']` (7
  исходных), `LegacyJointKey` — их union; `FullBodyJointKey` — 35 ID полного тела (включает 7 legacy);
  `JointKey = FullBodyJointKey` — совместимый алиас (7 legacy — подмножество). Каталог упражнений
  (`validateExerciseConfig`, `VALID_JOINTS`) по-прежнему использует 7 legacy-суставов.
- `Plane = 'SAGITTAL' | 'FRONTAL' | 'DIAGONAL' | 'BOTH'`; `DisciplineProfile = 'BODYBUILDING' |
'POWERLIFTING' | 'WEIGHTLIFTING'`.
- `ExerciseKinematicModel`: `pattern`, `primaryPlane`, `jointCurves[]` (`joint`, `startDeg`,
  `bottomDeg`, `endDeg`, optional `keys[]`, `note`), optional `barPath`, `barAttach`,
  `barStartHeightCm`, `barBottomHeightCm`, `barEndHeightCm`, `bilateral`.
- `ExerciseBiomechanicsConfig`: `id/slug/version/name_ru/name_en/category/planes/plane_support/
bar_attachment/default_load_ratio/load_source/supported_disciplines/active_joints/
muscle_bundles/error_rules/geometry_modifiers/scoring_weights/what_if_knobs/bb_profile/pl_profile/
wl_profile/rehab_safe_limits/kinematic_model`.
- `MuscleBundleConfig`: `bundle_id`, `group_id`, `layer`, `joints`, `pcsa_weight`,
  `moment_arm_curve[]`, `length_tension_curve[]`, `biarticular_flag`.

Важно: legacy-модель упражнения — преимущественно **2D-сагиттальная** (точки `ankle/knee/hip/shoulder/
elbow/wrist/head/bar` в `PoseGeometry`) с полной обратной динамикой для 7 суставов. Для удара/броска/
поворотов корпуса и лопатки добавлен отдельный слой полного тела `full-body.ts` (3D-кинематическое
дерево от антропометрии по 35 суставам и нормированная модельная оценка 107 пучков, `FullBodyFrame`);
это не полная физика Ньютона–Эйлера для новых суставов — физические моменты/GRF остаются для 7 legacy.

## 3. Симулятор и мышечная активация

- `simulateExercise(params: SimulationParams): SimulationFrame` — `phasePct` 0…100 (0 старт, 50
  нижняя точка/середина, 100 конец), `cycleDurationSec` 0.5…20, антропометрия, `EquipmentConfig`,
  `loadKg`, `discipline`, `mobility`, `pulleyOriginCm`, `targetBundleIds`. Возвращает
  `SimulationFrame`: `pose` (точки/углы/`jointAngles`), `segments`, `dynamics` (Top-Down
  Newton–Euler: моменты/силы, L4–L5 compression/shear), `activations` (`bundles` с `activation`,
  `joint`, `primaryAngleDeg`, `normLength`, `mode`), `heatmap`, `com`, `cop`, `bar`.
- `simulateExerciseCurve(params): SimulationCurve` — `frames[]` (шаг 0.5…10%, по умолчанию 2%),
  `muscleSummaries` (пик активации/фаза/угол, mean, TUT, stretch time), пики моментов/сил,
  `romCm`, `peakBarVelocityMps` и т.д.
- `full-body.ts`: `FULL_BODY_REGIONS`, `FULL_BODY_JOINTS`, `FULL_BODY_MUSCLES`, `FULL_BODY_JOINT_IDS`,
  `FULL_BODY_MUSCLE_IDS`, `getFullBodyCatalogStats()`, `evaluateFullBodyCurve(curve, phasePct)`
  (start/bottom/end + `keys[]`, clamp 0..100), `validateFullBodyMotionSpec(spec)` (не бросает;
  `errors[]`; схема, `pullOnly`, фазы 0..100 строго возрастают, `FULL_BODY` = 8/8 регионов и сустав в
  каждом, timeline-флаги, assumptions, каталог 35/107, `engineExtensions`, PULL/NONNEGATIVE, диапазоны/
  конечность кривых), `simulateFullBodyMotion(spec, phasePct, opts)` (бросает понятную ошибку на
  невалидной спеке), `simulateFullBodyCurve(spec, {stepPct?, durationSec?, anthropometry?})` (default
  step 5 → 21 кадр; UI step 1 → 101 кадр). `FullBodyFrame`: `phasePct`, `tSec`, `durationSec`,
  `phaseLabel`, `modelScope`, `bodyCoverage`, `joints[]` (35 уникальных: `specified:true` + нулевые
  `specified:false`; парные LEFT/RIGHT, срединные MIDLINE), `muscles[]` (все 107; незаявленные
  `role:'idle'`, tension/activation 0), `centerOfMass`, `contacts[]`, `catalog {35,107,8}`,
  `engineSupport {supportedJoints, extensionJoints}`, `modelNote`. Для `straight-punch`: 20 кривых
  (7 supported / 13 extension), 31 пучок, `engineSupport 7/13`, покрытие 8/8. Детерминизм: без
  `Math.random`/`Date.now`, дерево по `parent`, ЦМ по сегментам, контакты ground → y=0. Existing-пучки —
  коэффициенты `MUSCLE_CATALOG`; proposed — «нормированная модельная оценка» 0..1 (не Ньютоны).
- `poses.ts`: `BodybuildingPoseId` / `POSE_IDS` — **9 поз**: `double_biceps_front` и `double_biceps_back`
  (`kind: 'reference'`; ориентиры `DOUBLE_BICEPS_FRONT_REFERENCE`: локоть 60–110°, плечо ≥140°,
  `POSE_VISIBILITY_MIN=0.5`, симметрия L/R ≤15° — скрининговая эвристика приложения: при превышении warn и
  «Хорошо · проверьте симметрию», не `fix` если углы/видимость в норме; у `double_biceps_back` те же пороги
  **явно помечены как перенесённые с переднего ракурса**, не судейская оценка); 6 `kind: 'measure'` —
  `side_chest` («Боковая грудь»), `triceps_side` («Трицепс сбоку»), `lat_spread_front` («Широчайшие спереди»),
  `lat_spread_back` («Широчайшие сзади»), `abs_thigh` («Пресс и бедро»), `most_muscular` («Самая мускулистая»):
  `verdict: 'neutral'`, `criteria: []`, только углы/симметрия L/R (Δ>15° — эвристическое предупреждение, не
  вердикт), подпись «Ориентиры не калиброваны; только измерения, без оценки», headline «Измерения позы (без
  вердикта)», без выдуманных порогов; `free` — измерения без вердикта (`neutral`); нет человека — `no_person`;
  `BODYBUILDING_POSES_SOURCE_NOTE` — ориентиры референсного прототипа `guilhermegobbo/BODYBUILDING-POSES-DETECTION`,
  не судейская оценка. Углы считаются в пиксельном/аспект-пространстве: `PoseFrameSize` (`{width,height}` или
  `{aspect}`) — 3-й опциональный аргумент `evaluateBodybuildingPose`/`angleDeg` (дефолт 1:1); панель передаёт
  реальные размеры кадра (`videoWidth/Height`, `naturalWidth/Height`); при `valueDeg === null` — подсказка
  «Угол не рассчитан — проверьте кадр и видимость точек…» (без ложных «согните/раскройте»).
  `PoseDefinition.viewHintRu` + `poseViewHintRu(poseId)` — честный ракурс выбранной позы: `double_biceps_front`/
  `lat_spread_front`/`abs_thigh`/`most_muscular` — спереди (abs/most — допустим произвольный),
  `double_biceps_back`/`lat_spread_back` — сзади, `side_chest`/`triceps_side` — сбоку, `free` — произвольный;
  `emptyResult`/no_person tips/пустая сцена/«Как снять кадр» в панели используют его, а не всегда «спереди».
- `muscles.ts`: `MUSCLE_CATALOG` — 34 пучка (quadriceps, hamstrings, glutes, adductors, calves,
  spinal_erectors, lats, traps, chest, deltoids, biceps, triceps); `computeMuscleActivations`
  считает `activation` 0…1 по моментам, PCSA, плечу (`momentArmAt`), force-length
  (`forceLengthFactor`), геометрии (`geometryMultiplier`); `HEATMAP_STOPS`/`heatmapColor`.
- `kinematics.ts`: кватернионы (`quatFromAxisAngle`, `slerp`, `quatFromVectors`), Two-Bone IK
  (`solveTwoBoneIK`), ROM clamp (`clampJointAngle`, `isAnatomicalAngle`), суставные углы
  (`computeJointAngles`, sagittal/world), ретаргетинг (`retargetPoseToQuaternions`),
  `solveSquatGeometryForDepth`, `muscleModeFromAngularVelocity`.
- `inverse-dynamics.ts` — `computeInverseDynamics` (моменты, L4–L5 compression/shear, PFJ, bar whip,
  cable/lever) — используй для нагрузок, не изобретай свои формулы без причины.

## 4. UI-контракт (`BiomechanicsLabHub.tsx` / `BiomechanicsMotionSim.tsx` / `Biomechanics3DView.tsx` / `BiomechanicsAnatomyPanel.tsx` / `BiomechanicsPosesPanel.tsx` / `BiomechanicsVideoPanel.tsx`)

- `BiomechanicsLabHub`: **10 секций** (`sim`, `video`, `poses`, `anatomy`, `diary`, `optimize`, `match`;
  `data-biomech-section`, `aria-pressed`; id `whatif` не существует — вкладка называется `optimize`).
  В `sim` два взаимоисключающих режима (один WebGL-контекст): `fullbody` (Motion Studio,
  `data-biomech-motion-sim-block`, переключатель `biomech-sim-mode-fullbody|exercise`) и `exercise`
  (`Biomechanics3DView`). Выбор упражнения (`exerciseSlug`), `phase`, `playing`, `speed`, `loadKg`,
  `equipment`, `renderMode`, `layerDepth`, `showForces`, `showTrajectory`, `showGhost`, `cameraPreset`;
  в `Biomechanics3DView` передаётся `selectedBundleId={selectedBundle}`. Таймер фазы тикает только при
  `section === 'sim'`; `changeSimMode` при `exercise → fullbody` сбрасывает `immersive` и вызывает
  `exitNativeFullscreen()`; 2-фото скан — `loadImageWithTimeout` (10 с), `AbortSignal`,
  `mountedRef`/`photoScanSeqRef`, очистка objectURL, сброс `input.value`; `runWhatIf` чистит таймер.
- `BiomechanicsMotionSim.tsx` + `BiomechanicsMotionSim.css` (Motion Studio, scoped `.bm-*`, тёмный
  blueprint в любой теме, полное тело по `straight-punch.spec.json`): шапка (хлебные крошки, чипы
  `FULL_BODY`, `PULL-only`, `35 суставов · 65 DOF`, `107 пучков`, `8/8 регионов`); 5 табов
  (`role=tablist/tab/tabpanel`, `aria-selected`, Arrow/Home/End; панели в DOM, неактивные `hidden`;
  `motion-tab-<id>`/`motion-panel-<id>`): `Сводка`, `Пучки (31)`, `Суставы (20)`, `Кривые`, `Методика`.
  Сцена `motion-stage`:
  - **HQ Open Anatomy 3D по умолчанию** (`motion-stage-hq`, `data-scene="webgl-hq"`):
    `BiomechanicsOpenAnatomy3D` (`motion-anatomy-3d`, `open-anatomy-canvas`, `open-anatomy-fallback`):
    `public/models/open-anatomy-{male,female}.glb` (Meshopt+quantization, ~1.03 млн треуг., 128 (male) / 133 (female) мешей,
    147 структур/41 группа мышц, CC BY 4.0), статическая анатомическая поза; Heatmap по 41 группе из
    `FullBodyFrame` (`activationByAnatomyKey`), выбранная группа amber `#fbbf24`, flesh `#9b4a3f`; слои
    кожа/скелет/мышцы (органы/сосуды/нервы скрыты по умолчанию), пол M/F; 3 ракурса
    `motion-view-oblique|side|front`, тумблеры `motion-toggle-labels|pull|com|grid`, зум 1..2.2
    `motion-zoom-in|out|fit`; raycast по мышцам → выбор; `pauses rAF` (hidden/IntersectionObserver/
    `active`), DPR ≤1.75, полный `dispose()`.
  - **«Кинематика» (опция)** (`motion-stage-kinematic`): `BiomechanicsFullBody3D` — синтетический риг
    `anatomy_athlete.glb` (35 костей/107 пучков) с анимацией по фазам; SVG `motion-svg` (600×460) с
    3 ракурсами/силуэтом/линиями тяги (порог `motion-pull-threshold` 0..0.5 + `motion-pull-counter`)/
    «брюшком»/compact ≤719px/бюджетом узлов ≤380 используется здесь и как fallback без WebGL
    (`data-scene="svg-fallback"`).
  - Инспектор: `motion-selected-muscle` (активация/tension 0..1, mode, role, source, joints, PULL, note;
    значение и бар `tensionNorm` окрашены по `tensionNorm`, не по `activationNorm`), `motion-phase-card`,
    `motion-mini-stats`, 31 кнопка пучка `motion-muscle-<bundleId>`, таблица 20 строк
    `motion-angle-<joint>-<dof>` + `motion-joint-btn-*`, график `motion-curve-select`/`motion-curve-chart`/
    `motion-curve-path`/`motion-curve-current`, «Методика» (`modelNote`, assumptions/limitations,
    `engineSupport 7/13`, 8 регионов, PULL, дисклеймер). Таймлайн `motion-timeline` (слайдер 0–100% шаг 1,
    6 фаз-чипов, Play/Pause, ±1%, скорости 0.25/0.5/1, `prefers-reduced-motion`: автоплей не стартует,
    шаг 2%) и футер `motion-catalog` 35/107 и 8/8, `motion-engine-support`, `motion-model-note`. Всё в
    `useMemo`, без `Math.random`/`Date.now`/внешних URL. **Честно:** HQ-модель статична (не анимируется
    по фазам; меняются Heatmap/выбор), маппинг Heatmap групповой 41 vs 107; SVG-фолбэк схематичен.
    **Итерация 17 (EN Motion Studio):** `biomechanics-motion-en.ts` (`MOTION_EN_DICT` 38 ключей, `motionEn`/`motionText`/`motionListEn`; RU passthrough, EN без кириллицы, fallback RU); EN-поля `full-body.ts` (`FullBodyMotionPhase.labelEn?`, `FullBodyMotionSpec.{sourceTextEn?,assumptionsEn?,limitationsEn?}`, `FullBodyFrame.{phaseLabelEn?,modelNoteEn?}`, `resolvePhaseLabelEn`) и 5 JSON-спек (31 `labelEn`, 5 `sourceTextEn`, 19 `assumptionsEn`, 14 `limitationsEn`; RU байт-в-байт); EN «Методика» (5 абзацев «Границы модели», 4 секции, карточка движка, бейджи регионов), `modelNote` (панель+футер `motion-model-note`), фазы (`motion-phase` HUD, таймлайн, кнопки, `aria-valuetext`, карточка фазы), `assumptions`/`limitations`/`sourceText`/`contacts`/`kineticChain`, «Заявленные пучки», график кривой (aria/title/оси/статистика/пустое состояние/hint), сцена (кикер, `sceneNote`, легенды, SVG `<title>`/CoM/empty, tooltip ракурсов), футер. Осталось RU в EN: `selectedMuscle.note`, `simulation.error`, fallback-пути (`titleRu` без `titleEn`, `frame.phaseLabel`/`modelNote` без EN-полей); `BiomechanicsI18n.ts` не менялся.
- `Biomechanics3DView` (режим `exercise`): props `simulation: SimulationFrame`, `equipment`, `renderMode`
  (`MUSCLES_3D_PBR|COMBINED_3D_FORCES|SKELETON_3D|CAD_SCHEMATIC`), `layerDepth` (0…3), `skinAlpha`,
  `showForces`, `showTrajectory`, `showGhost`, `ghostSimulation`, `cameraPreset`
  (`SAGITTAL_LEFT|SAGITTAL_RIGHT|FRONTAL|THREE_QUARTER|POSTERIOR`), `trajectory`, `retarget`,
  `selectedBundleId?: string | null` (HUD выбранного пучка), `fullBodyFrame?` (`{ muscles: [{ bundleId,
activationNorm?, tensionNorm?, role? }] }`; из Hub не передаётся), `onSelectBundle`, `height`, `active`.
  HUD-оверлеи поверх canvas: `biomech-3d-hud` (3D-АНАТОМИЯ · PBR, WebGL2, 35 костей · 107 пучков ·
  109 sub-mesh, режим/слой), `biomech-fps`, `biomech-3d-selected` или `biomech-3d-hint`; fallback
  `biomech-3d-fallback` в blueprint-стиле; фон/туман `#050b16`. Поза/силы — legacy `SimulationFrame`
  (`applyPose`); 3D полного тела — в Motion Studio, не здесь.
- `BiomechanicsAnatomyPanel.tsx/.css` (вкладка `anatomy`, `biomech-anatomy-panel`): пол M/F
  (`anatomy-sex-male|female`), слои `anatomy-layer-skin|skeleton|muscles|organs|vessels|nerves` (по
  умолчанию кожа/скелет/мышцы), сцена `anatomy-scene` (`BiomechanicsOpenAnatomy3D`), русский список 41
  мышцы (`anatomy-muscle-<key>`), карточка `anatomy-selected-card`, `anatomy-attribution` и дисклеймер
  «анатомическая справка; не диагноз». `chooseSex` без setState в updater, сбрасывает
  `readyInfo`/`unavailableReason`, сцена пересоздаётся `key={sex}`; чип «статичная поза»; fallback-текст
  «3D-сцена отключена; … список мышц и карточка»; русские категории/системы
  (`ANATOMY_CATEGORY_LABELS_RU`/`anatomyCategoryRu`, 12 категорий). В `BiomechanicsOpenAnatomy3D` OrbitControls `target` сбрасывается
  только при смене ракурса/Fit (`resetDir`), пользовательский pan сохраняется; `comToOpenAnatomyPosition`
  (`{x:-z,y,z:x}`, без зеркалирования; `z>0` справа → `x<0`); `shoulder: []` (не дельты, дельты
  `deltoids` → `deltoid_l/r`). Итерация 15–16: режимы `anatomy-mode-hq`/`anatomy-mode-live` (`BiomechanicsLiveAnatomy3D`,
  `human-muscle-rig` v1.2.0: 118 суставов, 8 клипов, 28/28 групп, 102/107 пучков), `live-anatomy-pose-controls`
  (`live-anatomy-pose-toggle`, `live-anatomy-spec-select`/`live-anatomy-spec-option-<slug>` — 5 FULL_BODY-спек,
  `live-anatomy-pose-phase` 0–100, `live-anatomy-pose-reset`, `live-anatomy-pose-note` RU/EN), пропы
  `externalPose`/`data-pose-source` (`poseSource` удалён; атрибут из фактического состояния: motion/clip/rest) (motion > clip > rest); ретаргет приближённый (итерация 17: **48 aim-костей, 24 из 35 суставов задают цели, 11 не поддержаны** — `TEMPOROMANDIBULAR`, `COSTOVERTEBRAL`, `PUBIC_SYMPHYSIS`, `PROXIMAL_RADIOULNAR`, `DISTAL_RADIOULNAR`, `PATELLOFEMORAL`, `PROXIMAL_TIBIOFIBULAR`, `DISTAL_TIBIOFIBULAR`, `SUBTALAR`, `MIDTARSAL`, `TARSOMETATARSAL`; пальцы/пояс — `girdle/acromion/scapula l/r`, `index/middle/ring/little/thumb _01/_02 l/r`, `*_03` identity; приближения — 4 пальца по одной линии, пояс по 1 aim-кости; мышцы/Heatmap не ретаргетятся).
- `BiomechanicsPosesPanel.tsx/.css` (вкладка `poses`, `biomech-poses-panel`): 9 кнопок `bp-pose-<id>`;
  фото/камера/демо-кадр (`demo_double_biceps.jpg` 124 264 Б), MediaPipe Pose 33 точки через
  `detectForVideo(canvas, nextPoseTimestampMs())` (fallback `detect()`), `poses.ts`; для reference —
  «Двойной бицепс спереди/сзади» (локоть 60–110°, плечо ≥140°, симметрия L/R ≤15° — warn-эвристика «Хорошо ·
  проверьте симметрию»; у заднего ракурса пометка о переносе порогов), карточка критериев `bp-criteria`; для
  6 measure-поз — `bp-measure-note` вместо критериев, таблица углов с коленями/ТБС, `neutral` без порогов и
  выдуманного вердикта; «Свободная поза» (neutral, без вердикта), `no_person`; дисклеймер «не судейская
  оценка и не медицинская диагностика». Подсказки ракурса в панели — `poseViewHintRu(poseId)` (статусы
  `no_person`/ошибки детекции, пустая сцена, «Как снять кадр» — под выбранную позу). Экспорт результата:
  карточка `bp-export`, кнопки `bp-export-json` / `bp-export-csv` (disabled без результата), фиксированные
  имена `biomech-pose-result.json` / `.csv` (без `Date.now`); в APK (`isNativeApp()`) —
  `saveTextFileApk(filename, text, mime)` (Документы + системный Share, статусы «Файл … передан/сохранён
  (APK)» / честная ошибка), на web — локально `Blob` + `URL.createObjectURL` + `<a download>` (ссылка
  удаляется, `revokeObjectURL` отложен через `setTimeout(..., 0)`, не синхронно) + честный статус
  «Скачивание … начато локально» / ошибка Blob/object URL без падения; JSON: `poseId`,
  `poseLabelRu`, `personFound`, `visibilityOk`, `verdict`, `headlineRu`, `summaryRu`, `angles`, `symmetry`,
  `criteria`, `warningsRu`, `tipsRu`, `sourceNoteRu`, `disclaimerRu`, `disclaimerSubRu`; CSV — BOM `\uFEFF`,
  RFC-4180-экранирование, кириллица, CRLF; сеть не используется.
  Панель передаёт реальные размеры кадра (`videoWidth/Height`, `naturalWidth/Height`) в `PoseFrameSize`;
  при `valueDeg === null` — «Угол не рассчитан — проверьте кадр и видимость точек…»; гонка камеры закрыта
  `cameraStartingRef`/`cameraSessionRef`/`activeRef` (guard до `await getUserMedia`, устаревший поток
  останавливается, фото/демо/повторный клик/`active=false`/unmount инвалидируют pending).
- `BiomechanicsVideoPanel.tsx` + `BiomechanicsVideoStage.tsx` + `BiomechanicsVideoStudio.css` +
  `BiomechanicsVideoOverlay.ts` (видео-студия): 6 табов инспектора (`Оценка`/`Дефекты`/`Метрики`/
  `3D Split-Screen`/`Данные`), таймлайн кадров/дефектов/повторов, Play/Pause, демо, ручные правки,
  экспорт CSV/JSON/SVG/PDF/PNG/burn-in, Side+Front, Live VBT; `drawPoseOverlay` — 14 пар, 2 слоя
  (тёмная подложка + cyan `#38bdf8`, amber-суставы `#f5b942`, тёмные капсулы углов, ось/гриф/траектория/
  пол/статус, заглушка «Поза не распознана…», `uiScale`, `computeOverlayAngles`, `containFitRect`).
  Live: canvas 960×540, `getUserMedia(environment)`, тот же оверлей, ранний отказ (landmarker/canvas/video)
  закрывает `AudioContext` и чистит `video.srcObject`; burn-in: скрытый canvas 960×540 30 FPS, rAF+interval,
  MIME mp4→webm с проверкой blob, отмена на скрытии/unmount, UI обновляет только актуальный `ctrl`.
  При `active=false` `abortRef`/`frontAbortRef`/`burnAbortRef` отменяют анализ файла/второй проекции и
  burn-in, `busy/progress/status` сбрасываются, поздние промисы игнорируются, objectURL сохраняются;
  `Biomechanics3DView` (Split-Screen) монтируется только при `activeTab === 'scene3d'`; `jumpToDefect`:
  `currentTime = ((frames[0]?.tMs ?? 0) + d.timestampMs)/1000`, подпись «+{ms} мс от начала разбора»;
  file-input сбрасывает `value` (повторный выбор того же файла).
  **Итерация 17:** карточка `RepAnalysisCard` (`biomech-rep-analysis`, `data-profile`/`data-reps`) в табе «Оценка» после VBT-брифа — рядом с существующими (ничего не скрывает/не заменяет): `biomech-rep-identify`, `biomech-rep-empty`, `biomech-rep-select`/`biomech-rep-select-<i>` (чипы, `aria-pressed`, без `<select>`), `biomech-rep-average`, `biomech-rep-score`, `biomech-rep-status`, `biomech-rep-phases`, `biomech-rep-timings`, `biomech-rep-timing-{pull,lowering,peak,avg-up,squeeze,vs-rep1}`, `biomech-rep-cue`, `biomech-rep-no-profile`, `biomech-rep-checklist`, `biomech-rep-check-<ruleId>`, `biomech-rep-main-error`, `biomech-rep-note`; профили `src/data/biomechanics/video-analysis-profiles.json` (`t_bar_row` 8 правил — пороги иллюстративны, 3 из референс-спеки: локоть ≥145°/≤85°, lowering 1500–2000 мс; `barbell_row_bent_over`, `barbell_back_squat_high_bar`, `barbell_deadlift_conventional` — без чек-листа), движок `cv-rep-analysis.ts` (4 фазы `lower → stretch → pull → squeeze`, тайминги, чек-лист 0–100, `na` не штрафует, green/yellow/red, `mainError`, cue RU/EN, `locateRepAtTime`; без профиля `checks: []`/`score: null`/`status: 'na'`); `cv-pipeline.ts` аддитивно `identification`/`repAnalysis`/`hipXCm`/`hipYCm` (пересчёт после `applyManualCorrectionWithFrames`); `BiomechanicsVideoStage.tsx` — опциональные `repPhase/repScore/repIndex/repCount/speedMps` → `biomech-video-hud-rep-phase/-score/-speed` (без props HUD прежний); `BiomechanicsVideoOverlay.ts` — `showNumbers?: boolean` (дефолт false — прежний вывод байт-в-байт), `numbersDrawn?`, узлы MediaPipe `0, 11–16, 23–32` с тёмной плашкой; в burn-in `showNumbers: true`; EN видео-студии `biomechanics-cv-en.ts` (11 шаблонов warnings, `CV_FULL_BODY_NOTE_EN`, `cvOcclusionMessageEn`, `translateLiveCue`, `liveCueSpeakLang`; `live.ts` аддитивно `speakCueQueue(…, { lang })`); `BiomechanicsVideoWhatIfPanel`/`video-whatif.ts`/`MuscleDeltaList`/ручная правка/`BiomechanicsI18n.ts` не менялись — правка локтей пересчитывает нагрузку/мышцы существующим механизмом, новый слой read-only производный от `result`.
- Для новой интерактивной панели следуй стилю TrainingScreen_parts: CSS-токены `var(--...)`, без
  голых hex; min-height 44px у кнопок/полей; `aria-label`/`role="img"`; `prefers-reduced-motion`;
  safe-area; `data-testid`/`data-biomech-*` для e2e/скриншотов. Motion Studio — отдельный scoped CSS
  `.bm-*` (тёмные `--bm-*`-переменные, остаётся тёмным canvas в light/dark/amoled).
- Визуальный QA: `390×844` и `1440×900`, light/dark/amoled для UI; в APK — `verify:apk-design`
  (маркеры) и проверка на эмуляторе/устройстве, как в отчёте модуля.

## 5. Известные ограничения модуля (честно)

1. HD-анатомия теперь есть — HQ Open Anatomy 3D (`open-anatomy-male.glb` 7 614 076 Б,
   `open-anatomy-female.glb` 8 134 732 Б; Meshopt+quantization, ~1.03 млн треуг., 128 (male) / 133 (female) мешей, 147
   структур/41 группа мышц; лицензия CC BY 4.0 — атрибуция BodyParts3D/HuBMAP/MakeHuman в
   `public/models/OPEN_ANATOMY_ATTRIBUTION.md`). Она **статична** (анатомическая поза не анимируется;
   Heatmap/выбор меняются) и не является ригом; синтетический риг `anatomy_athlete.glb` (35 костей,
   107 `muscle_*`, 109 sub-mesh, 2.44 МБ) остаётся для анимации по фазам («Кинематика») и режима
   `exercise`. 34 existing-пучка сохраняют прежние лофты, 73 proposed — параметрические loft-приближения.
2. Live-камера/ThermalGuard/голос и реальная Android-камера/30 FPS на устройстве не проверялись
   (fake-camera Chrome QA: 960×540, cyan/amber-пиксели, заглушка без позы; burn-in синтетика — webm
   ~540 КБ / 4.2 с).
3. Производительность 3D на программном SwiftShader эмулятора ~9 FPS при полной сцене; на GPU/в
   split-режиме 59–61 FPS. ~1.03M треуг. HQ-анатомии — FPS/RAM на физическом GPU/Android не измерялись.
4. Покрытие (итерация 17): `test:biomechanics:coverage` — движок (15 файлов/331 тест, до WS-D) 89.04% statements/lines (branches 78.56%, functions 91.92%); полный набор (32 файла/606 тестов) 87.78% (branches 77.7%, functions 77.34%); branches/functions ниже 85% (честно). Тестовый набор — 34 файла / 698 тестов (движок 17/383: clip-edit 15, core 21, cv-rep-analysis 12, cv 23, engine 35, extras 9, full-body 54, full-body-rig 4, hmr-retarget 18, human-muscle-rig 11, motion-specs 6, muscle-source-registry 13, poses 49, review-fixes 20, rom-reference 23, video-whatif 39;
   UI 17/315: 3dview-en 4, clip-editor 14, i18n 18, lab-hub 28, labhub-en 20, live-anatomy 15, media-library 8, motion-sim 46, muscle-source 8, open-anatomy 18, poses-panel 58, talktofit 9, talktofit-player 7, video-studio 43, video-whatif 9, video-whatif-en 6, video-lab-hub 4; последний прогон
   фиксирует lead в отчёте; история 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417 → 23/450 → 23/460 → 28/547 → 32/606 → 33/640 → 34/698).
5. Релизная подпись APK/AAB и iOS-сборка — только через CI (`.github/workflows/android-apk.yml`,
   `ios-build.yml`), не локально.
6. Guard (Rust CLI `tools/he-verify`, 67 prod-файлов: 39 TS движка (вкл. 4 файла `talktofit-player/`, `clip-edit.ts`, `video-whatif.ts`, `rom-reference.ts`, `muscle-source-registry.ts`, `hmr-retarget.ts`, `cv-rep-analysis.ts`) включая `poses.ts`/`index.ts` + 4 data `.ts` (`arm-anatomy-map.ts`, `arm-muscle-meshes.ts`, `human-muscle-rig-map.ts`, `open-anatomy-map.ts`) + 20 UI (18
   `Biomechanics*.tsx` + `BiomechanicsVideoOverlay.ts` + `BiomechanicsI18n.ts`; lowercase `biomechanics-*.ts` вкл. `biomechanics-cv-en.ts`/`biomechanics-motion-en.ts` guard-регексом `Biomechanics[A-Za-z0-9]*` не считаются; `video-analysis-profiles.json` не считается) +
   `thermal-native.ts` + 3 build-скрипта; HQ-валидация: GLB 128/133/Meshopt/≤35 МБ, `buf.len() ≥ 20` + JSON-чанк `0x4E4F534A`, каталог ≥147/`muscles` ≥41/
   уникальные ключи, атрибуция CC BY 4.0/BodyParts3D/MakeHuman + `human-muscle-rig` 4/4 примитива / 118/118 суставов; те же `≥20`/JSON-чанк — у legacy-рига)
   не пропустит Python, `Math.random`, `TODO`/`FIXME` в production-модуле биомеханики — соблюдай это при расширении.
7. Слой полного тела `full-body.ts` — **кинематико-нормированный**: 35 суставов считаются как
   кинематическое дерево, 107 пучков — нормированная модельная оценка 0..1 (PULL), а не полная обратная
   динамика Ньютона–Эйлера для 28 новых суставов/73 proposed; полная физика моментов/GRF — только для
   7 legacy-суставов/32 упражнений. 3D полного тела в Motion Studio: HQ Open Anatomy статична (Heatmap по
   41 группе vs 107 пучков — групповой маппинг, часть proposed-групп без меша), анимация фаз — только в
   опциональной «Кинематике» на синтетическом риге; `Biomechanics3DView` (режим `exercise`) по-прежнему
   ставит позу/силы из legacy `SimulationFrame`. `verify:biomechanics` и `test:biomechanics` — обязательные
   замки при каждом расширении. Итерация 16 (история): приближённый aim-ретаргет 35-суставных фаз на HMR (`hmr-retarget.ts`,
   22 aim-кости, 16/35 суставов, 19 не поддержаны; `live-anatomy-pose-controls` в AnatomyPanel, `data-pose-source`
   motion > clip > rest), справочный блок `motion-muscle-source` в MotionSim (58/73, 289 значений, 14 источников;
   `NOT_IN_REGISTRY` для existing), ROM-справочник 35/65 DOF (22 сустава, 66 направлений, 20 источников;
   30 DOF без данных; не норматив). **Итерация 17:** HMR-ретаргет — 48 aim-костей, 24 из 35 суставов, 11 не поддержаны
   (пальцы `index/middle/ring/little/thumb _01/_02 l/r`, пояс `girdle/acromion/scapula l/r`, `*_03` identity;
   приближения — 4 пальца по одной линии, пояс по 1 aim-кости); ROM-справочник 44/65 DOF (26 суставов, 85 направлений,
   27 источников, 21 DOF без данных; не норматив); EN Motion Studio (`biomechanics-motion-en.ts`, EN-поля `full-body.ts`/5 спек);
   адаптация docs/2 — дополнение (`video-analysis-profiles.json`, `cv-rep-analysis.ts`, карточка `biomech-rep-analysis`,
   HUD, `showNumbers`), пороги иллюстративны, What-If/`MuscleDeltaList`/ручная правка/Heatmap сохранены; coverage
   89.04% (замер до WS-D: 15/331 и 32/606) statements/lines (движок) / 87.78% (полный набор), branches/functions <85%.
8. Проверки: `npm run test:biomechanics` → `Test Files 34 passed (34)`, `Tests 698 passed (698)`;
   `npm run type-check` = `tsgo --noEmit` (exit 0); `npm run type-check:tests` — 3 чужие ошибки в
   arm-тестах (`arm-variants.test.ts` 1, `arm-top-tier-residuals-2026-12-26.test.tsx` 2), наши файлы 0;
   `npm run verify:biomechanics` / `verify:apk-design` — OK (67 prod + HQ-валидация + HMR); валидатор `straight-punch` — OK;
   `npm run build` → exit 0 итерация 9 (`✓ built in 8m 34s`, sync-скрипты OK, PWA v1.0.3 precache 364 entries, 95235.63 KiB), прямой
   `node --max-old-space-size=8192 ./node_modules/vite/bin/vite.js build` тоже OK. Ранее временно падал на
   чужом `sync:exercise-media` (manifest v2 vs v1), блокер снят внешней сессией.

## 6. Источники фактов

- `docs/biomechanics-execution-report.md` (отчёт: стек, guard, APK, риски; тесты: итерация 2 — 89,
  после UI-волны — 9/129, финально — 34 файла / 698 тестов; история 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417 → 23/450 → 23/460 → 28/547 → 32/606 → 33/640 → 34/698).
- `docs/BIOMECHANICS-REFERENCES-QUALITY-AUDIT-2026-12-25.md` (аудит референсов: `DeekFit/DeekWeb` —
  Dart HTTP-клиент, не фитнес; `BODYBUILDING-POSES-DETECTION` — Python/CV-прототип; `workout-free`
  отклонён).
- `docs/biomechanics_integration_plan.md` (стек, изоляция, этапы, guard).
- `src/engines/biomechanics/types.ts`, `simulator.ts`, `full-body.ts`, `poses.ts`, `muscles.ts`,
  `kinematics.ts`.
- `src/data/biomechanics/full-body-joints.json`, `full-body-muscles.json`,
  `open-anatomy-catalog.json`, `open-anatomy-map.ts`, `motion-sim/straight-punch.spec.json`.
- `public/models/open-anatomy-{male,female}.glb`, `public/models/OPEN_ANATOMY_ATTRIBUTION.md`.
- `src/ui/screens/TrainingScreen_parts/BiomechanicsLabHub.tsx`, `BiomechanicsMotionSim.tsx/.css`,
  `BiomechanicsOpenAnatomy3D.tsx/.css`, `BiomechanicsFullBody3D.tsx`, `BiomechanicsAnatomyPanel.tsx/.css`,
  `BiomechanicsPosesPanel.tsx/.css`, `Biomechanics3DView.tsx`, `BiomechanicsVideoPanel.tsx`,
  `BiomechanicsVideoStage.tsx`, `BiomechanicsVideoOverlay.ts`, `BiomechanicsVideoStudio.css`.
- `tools/he-verify/src/biomechanics.rs` (`scripts/he-verify.mjs`), `package.json` scripts.
- `body-map/references/3d-anatomy-rig.md` — 3D-риг/GLB/слои/полное тело (совместный навык).
