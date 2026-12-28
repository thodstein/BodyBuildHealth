# 3D-анатомия и полный риг (BodyBuildHealth, совместно с `biomechanics-motion-sim`)

Сверено с репозиторием 26.12.2026 (HQ Open Anatomy 3D, вкладка «Анатомия», видео-студия, 10 секций).
Перед правками перечитай актуальные файлы; не затирай чужие изменения.

## 1. Что уже есть в «Интеллектуальных тренировках»

| Слой               | Факты                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Вход               | Вкладка/секция `biomechanics_lab` в `TrainingScreen.tsx` (lazy), `PlannerToolsPanel.tsx` (ПЛ/ББ), deep-link `biomechanics`/`biomechanics_lab`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| UI                 | `BiomechanicsLabHub.tsx` (**10 секций**: `sim`, `video`, `poses`, `anatomy`, `diary`, `optimize`, `match`; в `sim` режимы `fullbody`/`exercise`), `BiomechanicsMotionSim.tsx/.css` (Motion Studio: 5 табов, HQ Open Anatomy по умолчанию / «Кинематика» / SVG-фолбэк, инспектор, график), `BiomechanicsOpenAnatomy3D.tsx/.css`, `BiomechanicsFullBody3D.tsx`, `BiomechanicsAnatomyPanel.tsx/.css`, `BiomechanicsPosesPanel.tsx/.css`, `BiomechanicsVideoPanel.tsx` + `BiomechanicsVideoStage.tsx` + `BiomechanicsVideoOverlay.ts` + `BiomechanicsVideoStudio.css`, `Biomechanics3DView.tsx` (режим `exercise`; HUD, `selectedBundleId`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 3D-стек            | `three@0.160.1` (WebGL2, PBR, `GLTFLoader` + `MeshoptDecoder`, `OrbitControls`, `RoomEnvironment`/PMREM)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| HQ Open Anatomy    | `public/models/open-anatomy-male.glb` — **7 614 076 Б**, `open-anatomy-female.glb` — **8 134 732 Б** (133 меша; у female +5 женских органов); glTF 2.0 + `EXT_meshopt_compression` + `KHR_mesh_quantization`, **~1.03 млн треуг., 128 (male) / 133 (female) мешей, 147 структур** (skin 1, skeleton 28, muscles 41, organs 41, vessels 22, nerves 2, joints 12 hotspots), материалов/текстур в GLB нет (цвета задаёт вьюер), **статическая анатомическая поза без рига/анимации**; лицензия **CC BY 4.0** (BodyParts3D/DBCLS, HuBMAP, MakeHuman) — `public/models/OPEN_ANATOMY_ATTRIBUTION.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Каталог HQ         | `src/data/biomechanics/open-anatomy-catalog.json` (147 структур) и `open-anatomy-map.ts`: русские подписи 41 группы мышц/систем и 12 категорий (`ANATOMY_CATEGORY_LABELS_RU`/`anatomyCategoryRu`), маппинг anatomy-key ↔ `groupId` наших 107 пучков (`activationByAnatomyKey`, `anatomyKeysForGroupId`, `representativeBundleIdForAnatomyKey`; `shoulder: []` — teres_major/coracobrachialis без меша, дельты `deltoids` → `deltoid_l/r`), `comToOpenAnatomyPosition` (`{x:-z,y,z:x}` — ЦМ не зеркалится, `z>0` справа → `x<0`); маппинг **групповой** (41 vs 107), группы без меша не подсвечиваются                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Риг                | `public/models/anatomy_athlete.glb` — **2.44 МБ (2 560 240 байт)**, 109 skinned sub-mesh (кожа, скелет, 107 `muscle_*`), 1 skin / **35 костей** (17 прежних Humanoid + 18 новых: `Pelvis, Jaw, Left/RightClavicle, Left/RightScapula, Left/RightFootArch, Left/RightToe, Left/RightThumb1, Left/RightThumb2, Left/RightFingers1, Left/RightFingers2`), 35 суставов скина, 107 пучков, 109 PBR-материалов с `normalTexture` (у всех), 3 встроенные PNG-текстуры, **0 primitive-мешей**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Инвентарь          | `public/models/equipment_atlas.glb` — 0.04 МБ, 5 мешей, включая `equip_barbell`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Манифест           | `public/biomechanics/anatomy_rig_manifest.json` (+ копия `src/data/biomechanics/anatomy-rig-manifest.json`): `rig.bones` (35, с `pos`), `muscleBundles` (107: `bundleId`, `mesh`, `layer`, `groupId`, `joints`, `region`), `mediapipeMapping` (33 точки), `asset`, `budget`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Каталог упражнений | `src/data/biomechanics/exercises.json` + `public/biomechanics/exercises.json` — 32 конфигурации (`schemaVersion 1`, `generatedBy scripts/build-biomechanics-exercises.mjs`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Генераторы         | `scripts/build-biomechanics-assets.mjs` (Node, без Python; читает 107 записей из `biomechanics-motion-sim/references/full-body-muscles.json`, строит риг/инвентарь/манифест; 34 existing сохраняют прежние лофты, 73 proposed — параметрические loft-приближения по регионам, не анатомически точные формы), `scripts/build-biomechanics-exercises.mjs` (каталог 32 упражнений). **HQ Open Anatomy — не генерируемые файлы**: модели скопированы из open-anatomy-3d (npx/npm pack в temp), каталог/маппинг — наши                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Валидация          | `src/engines/biomechanics/glb.ts` (`validateAnatomyGlb`, `validateGlbBufferLayout`; пороги общие — joints ≥14, muscle ≥20 и т.д., фактические 35/107 проходят; HQ-модели не проходят этот контракт — у них нет skin), Rust CLI `tools/he-verify/src/biomechanics.rs` (`npm run verify:biomechanics`, **67 prod-файлов**: 39 TS движка + 4 data `.ts` + 20 UI + 3 скрипта + `thermal-native.ts`; ≥107 пучков, ≥35 костей, ≥107 `muscle_*`, ≥35 суставов скина, все имена манифеста есть в GLB; HQ-валидация: `open-anatomy-male/female.glb` ≤35 МБ, glTF 2.0, `buf.len() ≥ 20` + JSON-чанк `0x4E4F534A`, `meshes ≥120` — 128/133, `EXT_meshopt_compression`/`KHR_mesh_quantization`, `open-anatomy-catalog.json` ≥147/`muscles` ≥41/непустые уникальные `key`, `OPEN_ANATOMY_ATTRIBUTION.md` CC BY 4.0/BodyParts3D/MakeHuman; HMR: `human-muscle-rig*.glb` ≤35 МБ, 4/4 примитива-слоя, skin ≥1/joints ≥100, `extensionsUsed`+`extensionsRequired` Meshopt+quantization; 2 файловых теста `biomechanics-open-anatomy.test.tsx`; `buf.len() ≥ 20` + JSON-чанк `0x4E4F534A` также у legacy-рига — усилено в полировке P3) |
| Модуль             | `src/engines/biomechanics/*.ts` — **39 production-файлов** (+ `poses.ts`: позы бодибилдинга; `full-body.ts` — кинематико-нормированный слой 35 суставов/107 пучков + аддитивные EN-поля итерации 17; `hmr-retarget.ts` — приближённый aim-ретаргет на живой риг HMR (48 aim-костей, 24/35, 11 не поддержаны); `cv-rep-analysis.ts` — профили/чек-лист повторов видео; `rom-reference.ts`/`muscle-source-registry.ts` — справочные реестры); `muscles.ts` — `MUSCLE_CATALOG` 34 пучка (физическое ядро)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

**Motion Studio** (`BiomechanicsMotionSim`): по умолчанию сцена — `BiomechanicsOpenAnatomy3D`
(`motion-stage-hq`, `data-scene="webgl-hq"`, `motion-anatomy-3d`/`open-anatomy-canvas`): Three.js + `GLTFLoader` +
`MeshoptDecoder`, flesh `#9b4a3f` + Heatmap `heatmapColor` по активации 41 группы из `FullBodyFrame`, выбранная
группа amber `#fbbf24`, скелет ivory, кожа полупрозрачная, органы/сосуды/нервы скрыты по умолчанию; слои-пропсы
(кожа/скелет/мышцы/органы/сосуды/нервы), пол male/female, raycast по мышцам → выбор, HTML-подписи,
`data-testid="open-anatomy-*"`, fallback `open-anatomy-fallback`; пауза rAF (`hidden`/`IntersectionObserver`/
`active`), DPR ≤1.75, полный `dispose()`. OrbitControls `target` сбрасывается только при смене ракурса/Fit
(`resetDir`), пользовательский pan сохраняется; ЦМ переводится `comToOpenAnatomyPosition` (`{x:-z,y,z:x}`), в
инспекторе значение и бар `tensionNorm` окрашены по `tensionNorm` (не `activationNorm`). Fallback-текст:
«3D-сцена отключена; … список мышц и карточка» (модель не подменяется примитивами). Опционально —
**«Кинематика»** (`motion-stage-kinematic`, `BiomechanicsFullBody3D`): синтетический риг 35 костей/107 пучков
с анимацией по фазам. Без WebGL — прежний SVG-фолбэк (`data-scene="svg-fallback"`). Тумблеры
Метки/Тяга/ЦМ/Сетка, зум 1..2.2/Fit, 3 ракурса работают в HQ.

**Вкладка «Анатомия»** (`BiomechanicsAnatomyPanel`, `biomech-anatomy-panel`): пол M/F, слои Кожа/Скелет/Мышцы/
Органы/Сосуды/Нервы (по умолчанию кожа/скелет/мышцы), сцена `anatomy-scene` (`BiomechanicsOpenAnatomy3D`),
русский список 41 мышцы (`anatomy-muscle-<key>`), карточка выбранной мышцы (русские система/категория —
`anatomySystemRu`/`anatomyCategoryRu`, 12 категорий), выбор кликом в сцене; `chooseSex` без setState в
updater, сбрасывает `readyInfo`/`unavailableReason`, сцена пересоздаётся `key={sex}`, чип «статичная поза»;
атрибуция BodyParts3D/HuBMAP/MakeHuman + open-anatomy-3d CC BY 4.0; дисклеймер «анатомическая справка, не
диагноз».

Слои и возможности `Biomechanics3DView` (режим `exercise`): PBR-риг (фон/туман `#050b16`), Heatmap пучков (`frame.heatmap` + опциональное переопределение 107 через `fullBodyFrame`),
слои кожа/поверхностные/глубокие/скелет, Raycast-выбор пучка, векторы сил/GRF/плечи, траектория,
Ghost Overlay, пресеты камеры, `active`-пауза rAF для скрытых секций, освобождение GPU-ресурсов при
размонтировании. HUD-оверлеи поверх canvas (`pointerEvents:'none'`): `biomech-3d-hud` (3D-АНАТОМИЯ · PBR,
WebGL2, 35 костей · 107 пучков · 109 sub-mesh, режим/слой), `biomech-fps`, `biomech-3d-selected` (bundleId,
слой, активация % / «нет данных», режим) или `biomech-3d-hint`, виньетка + 4 cyan-скобки; fallback
`biomech-3d-fallback` в blueprint-стиле. `Biomechanics3DViewProps`: `simulation: SimulationFrame`, `equipment`,
`renderMode` (`MUSCLES_3D_PBR`/`COMBINED_3D_FORCES`/`SKELETON_3D`/`CAD_SCHEMATIC`), `layerDepth` 0–3,
`showForces`, `showTrajectory`, `showGhost`, `cameraPreset`
(`SAGITTAL_LEFT`/`SAGITTAL_RIGHT`/`FRONTAL`/`THREE_QUARTER`/`POSTERIOR`), `retarget`, `onSelectBundle`,
`height`, `active`, `selectedBundleId?` (Hub передаёт `selectedBundle`), `fullBodyFrame?` (`{ muscles: [{ bundleId,
activationNorm?, tensionNorm?, role? }] }`; переопределяет Heatmap по `bundleId`, из Hub пока не передаётся).
`RIG_PARENTS` расширен до 35 костей, `DEEP_BUNDLES` — 60 глубоких пучков из 107.

## 2. Полное тело: что уже есть / чего ещё нет

**Уже есть:**

- Каталоги движения: `biomechanics-motion-sim/references/full-body-joints.json` — **35 суставов/DOF-
  групп в 8 регионах** (`head_neck, trunk, pelvis, shoulder_girdle, upper_limb, hand, lower_limb, foot`),
  `full-body-muscles.json` — **107 пучков** (34 existing + 73 proposed); их копии —
  `src/data/biomechanics/full-body-{joints,muscles}.json`.
- Движок полного тела `src/engines/biomechanics/full-body.ts`: 35 суставов/8 регионов как
  кинематическое дерево, 107 пучков в кадре (незаявленные — `idle`), PULL и нормированная модельная
  оценка 0..1 (не Ньютоны); это **кинематико-нормированный слой**, полная обратная динамика
  Ньютона–Эйлера остаётся для 7 legacy-суставов/34 пучков. Плюс `poses.ts` — оценка поз бодибилдинга.
- **HQ Open Anatomy 3D** подключена: `open-anatomy-male.glb` (7 614 076 Б) / `open-anatomy-female.glb`
  (8 134 732 Б), 128 (male) / 133 (female) мешей, 147 структур, 41 группа мышц, ~1.03 млн треуг., Meshopt+quantization,
  статическая поза; `BiomechanicsOpenAnatomy3D` (слои, пол M/F, Heatmap по 41 группе из `FullBodyFrame`,
  raycast, HTML-подписи, пауза rAF, dispose) в Motion Studio по умолчанию и вкладке «Анатомия»
  (`BiomechanicsAnatomyPanel`, 41 мышца, карточка, атрибуция, дисклеймер).
- 3D-риг полного тела: `anatomy_athlete.glb` — 35 костей (17 прежних + 18 новых: `Pelvis`, `Jaw`,
  `Left/RightClavicle`, `Left/RightScapula`, `Left/RightFootArch`, `Left/RightToe`, `Left/RightThumb1`,
  `Left/RightThumb2`, `Left/RightFingers1`, `Left/RightFingers2`), 107 `muscle_*` (109 sub-mesh),
  35 суставов скина, 107 пучков в манифесте, 109 PBR-материалов с `normalTexture`, 3 текстуры,
  0 primitive, **2.44 МБ** (бюджет ≤35 МБ соблюдён). 34 existing-пучка сохраняют прежние лофты,
  73 proposed — параметрические loft-приближения по регионам (не анатомически точные формы; без
  выдуманных PCSA/плеч/ROM). Используется в опциональной «Кинематике» (анимация по фазам) и режиме
  `exercise`.
- Живой риг HMR (итерация 15): `human-muscle-rig` v1.2.0 — GLB M/F 2.17/2.19 МБ в `public/models/`, LBS 118 суставов,
  4 слоя (muscles/bones/connective/shell), 8 клипов, палитра 512 ячеек; `human-muscle-rig-map.ts` — 328 структур,
  44 группы, 28/28 групп движка, 102/107 пучков (5 без структур: `longus_colli`, `diaphragm`, `subclavius`,
  `fibularis_tertius`, `plantaris`); `BiomechanicsLiveAnatomy3D.tsx/.css` + `anatomy-mode-live` в `BiomechanicsAnatomyPanel`.
  Итерации 16–17: приближённый aim-ретаргет фаз полного тела (`src/engines/biomechanics/hmr-retarget.ts`): rest-позиции HMR
  (CC BY 4.0, robin38n/human-muscle-rig; JSON в репо не входит — константы вшиты; итерация 17 — rest-позиции v1.2.0 `girdle_r`/`acromion_r`/`scapula_r`, фаланги `index/middle/ring/little/thumb _01.._03_r`, `_l` — зеркало X), координаты кадра
  `(x вперёд, y вверх, z вправо) → HMR (−z, y, x)`, **48 aim-костей** `HMR_RETARGET_BONES` (spine_01..05, neck_01/02, head;
  girdle/acromion/scapula l/r; upper_arm/forearm/hand l/r; index/middle/ring/little `_01/_02` l/r; thumb `_01/_02` l/r;
  thigh/shin/foot/toes l/r; `*_03` identity), **24 из 35** ID каталога задают цели
  (`HMR_SUPPORTED_JOINTS`), **11 не поддержаны** (`HMR_UNSUPPORTED_JOINTS`: TEMPOROMANDIBULAR, COSTOVERTEBRAL, PUBIC_SYMPHYSIS,
  PROXIMAL_RADIOULNAR, DISTAL_RADIOULNAR, PATELLOFEMORAL, PROXIMAL_TIBIOFIBULAR, DISTAL_TIBIOFIBULAR, SUBTALAR, MIDTARSAL,
  TARSOMETATARSAL); позвоночник — 5 сегментов передискретизацией
  ломаной SACROILIAC→LUMBAR_L4_L5→LUMBAR_SPINE→THORACIC_SPINE→CERVICAL_SPINE, шея `neck_01`/`neck_02`/`head`, рука
  SHOULDER→ELBOW→WRIST→FINGER_MCP, нога HIP→KNEE→ANKLE→MTP→TOE_IP; `pelvisPosition` = rest pelvis (0, 0.855019, 0.037071)
  - масштаб (1.71/H) × дельта середины HIP L/R, clamp ±0.4 м; root/groundOffset не трогаются; таз не вращается;
    маппинг итерации 17: `girdle ← STERNOCLAVICULAR→ACROMIOCLAVICULAR`, `acromion ← ACROMIOCLAVICULAR→SCAPULOTHORACIC`,
    `scapula ← SCAPULOTHORACIC→SHOULDER` (после позвоночника/шеи и до цикла конечностей; мировая дельта `upper_arm/forearm/hand`
    не меняется, локальный `upper_arm` = inv(Δ_scapula)·Δ_upper_arm); пальцы после `hand` (`_01 ← FINGER_MCP→FINGER_PIP`,
    `_02 ← FINGER_PIP→FINGER_DIP`, 4 пальца по одной линии — приближение; `thumb_01 ← THUMB_CMC→THUMB_MCP`,
    `thumb_02 ← THUMB_MCP→THUMB_IP`); `HMR_RETARGET_PARENT` дополнен `hand→{index,middle,ring,little,thumb}_01→_02→_03`, `clavicle→shoulder`;
    мышцы/Heatmap не ретаргетятся (LBS-скиннинг HMR); `retargetFullBodyFrameToHmr`/`retargetHmrForMotionSpec`,
    `HMR_RETARGET_NOTE_RU/_EN` («24 из 35 … 48 aim-костей … 11 из 35 не поддержаны/упрощены»), `HmrExternalPose`; `BiomechanicsLiveAnatomy3D` — проп `externalPose` → вычисляемый
    `data-pose-source` (motion > clip > rest; `poseSource` удалён — клип без GLB-имени или при reduced-motion даёт rest),
    `BiomechanicsAnatomyPanel` — `live-anatomy-pose-controls` (тумблер,
    5 FULL_BODY-спек, фаза 0–100, reset, note RU/EN). Приближения: 4 пальца по одной линии, пояс по 1 aim-кости на кость, стопа/носки.
- UI полного тела: `BiomechanicsMotionSim.tsx` (+ `BiomechanicsMotionSim.css`, Motion Studio) в секции `sim`
  (`data-biomech-motion-sim-block`) — 5 табов (`Сводка`, `Пучки (31)`, `Суставы (20)`, `Кривые`, `Методика`),
  сцена HQ Open Anatomy по умолчанию (`motion-stage-hq`) / «Кинематика» (`motion-stage-kinematic`) /
  SVG-фолбэк (`data-scene="svg-fallback"`), 3 ракурса, тумблеры, зум; инспектор (`motion-selected-muscle`,
  `motion-phase-card`, `motion-mini-stats`, 31 кнопка-пучок, таблица 20 строк, график кривой, «Методика»),
  таймлайн 6 фаз, футер 35/107 и 8/8/`engineSupport 7/13`, `modelNote` и дисклеймер. SVG-сцена
  (`motion-svg` 600×460) остаётся для «Кинематики»/fallback: силуэт, линии тяги (порог 0..0.5), «брюшко»/
  выноска, бюджет узлов ≤380 (факт ~280).

**Чего ещё нет (честно):**

- **HQ-модель статична**: анатомическая поза не анимируется по фазам (меняются Heatmap/выбор); анимация
  фаз есть в опциональной «Кинематике» на синтетическом риге, в 3D-ролике, TalkToFit и в live-риге HMR
  (итерация 15; итерация 16 — приближённый aim-ретаргет; итерация 17 — 48 aim-костей, 24/35 суставов, 11 не
  поддержаны, пальцы/пояс приближённо; мышцы/Heatmap не ретаргетятся; не суставная точность). 3D-риг при этом — 35 костей/107
  `muscle_*`; 73 proposed — параметрические loft-приближения.
- Heatmap HQ — **групповой маппинг 41 группа vs 107 пучков** (`activationByAnatomyKey`): часть proposed-
  групп без меша и не подсвечивается; это не по-пучковая активация.
- ~1.03 млн треугольников HQ — FPS/RAM на физическом GPU/Android не измерялись; live-камера/ThermalGuard/
  30 FPS на устройстве не проверялись.
- `Biomechanics3DView` (режим `exercise`) по-прежнему ставит позу/силы упражнения из legacy
  `SimulationFrame` (`applyPose`), `fullBodyFrame` — опциональный хук Heatmap, из Hub не передаётся
  (`selectedBundleId` для HUD передаётся). Полное тело в 3D — в Motion Studio, не в этом вьюере.
- Полная физика моментов/GRF для 28 новых суставов/73 proposed не реализована (только кинематика и
  нормированная оценка `full-body.ts`); `requiresEngineExtension` в спеке остаётся честной пометкой.

## 3. Как расширять риг и HQ-анатомию (совместно с motion-sim)

Риг уже покрывает каталог 35 костей/107 `muscle_*`; HQ Open Anatomy 3D (open-anatomy-3d) даёт 147
структур/41 группу мышц. Шаги ниже — для новых суставов/пучков, правок маппинга или обновления HQ.

1. Сначала обнови спецификацию/каталог в `biomechanics-motion-sim` (сустав/DOF/пучок) и копии
   `src/data/biomechanics/full-body-{joints,muscles}.json`, затем `types.ts`/`full-body.ts`, или
   используй существующие ID из `full-body-*.json`.
2. Добавляй кости/меши в `scripts/build-biomechanics-assets.mjs` и манифест; имена костей — в
   Humanoid-совместимом стиле, имена мышц — `muscle_<bundleId>`, синхронно с `MUSCLE_CATALOG` и
   `full-body-muscles.json` (34 existing — прежние лофты, proposed — параметрические приближения по
   регионам; не выдавай их за точную анатомию). Guard-пороги уже ≥107 пучков/≥35 костей/≥107
   `muscle_*`/≥35 суставов скина — расти каталог осознанно, обновляя манифест и тесты.
3. Требования к ригу GLB: glTF 2.0 binary, skin + валидные inverse bind matrices, bind-поза согласована,
   у парных мышц сторона (`Left*`/`Right*`) привязана к своей кости, PBR + `normalTexture`,
   **никаких** процедурных primitive-мешей (Sphere/Cylinder/Capsule/Box) в теле; бюджет ≤35 МБ
   (сейчас 2.44 МБ), разумный LOD; текстуры/нормали встраиваются без битых `bufferView`.
4. HQ Open Anatomy 3D (уже подключена, CC BY 4.0): модели `open-anatomy-{male,female}.glb` — адаптированные
   ассеты open-anatomy-3d (npx/npm pack в temp), glTF + `EXT_meshopt_compression` + `KHR_mesh_quantization`,
   без материалов/текстур (цвета — во вьюере); при обновлении сохраняй имена/ключи и сверяй
   `open-anatomy-catalog.json` (147), `open-anatomy-map.ts` (русские подписи 41 группы, маппинг
   `groupId` ↔ anatomy-key) и атрибуцию `public/models/OPEN_ANATOMY_ATTRIBUTION.md` (BodyParts3D/
   HuBMAP/MakeHuman). Не подменяй HQ-модель процедурными примитивами; группы без меша не подсвечивай.
5. Обнови `Biomechanics3DView`/`BiomechanicsLabHub`/`BiomechanicsMotionSim`/`BiomechanicsOpenAnatomy3D`/
   `BiomechanicsAnatomyPanel` только по необходимости (слои, выбор пучка, HUD, таймлайн, 3D-поза),
   не дублируй рендер; соблюдай токены `var(--...)`/scoped CSS, 44px, safe-area, reduced-motion,
   dark/light/amoled, `verify:apk-design`; секции взаимоисключающе монтируются (один WebGL).
6. Для движения (таймлайн, фазы, углы, тяга) используй `biomechanics-motion-sim`: его валидатор
   проверит спеку, а этот навык — 3D-риг/HQ-ассеты/визуал.

## 4. Лицензии и приватность

- Собственный сгенерированный риг — внутренний артефакт; HQ Open Anatomy 3D — **open-anatomy-3d, CC BY 4.0**
  (адаптированные ассеты: BodyParts3D © DBCLS, HuBMAP, MakeHuman). Атрибуция обязательна:
  `public/models/OPEN_ANATOMY_ATTRIBUTION.md` и строка в UI вкладки «Анатомия» (`anatomy-attribution`);
  для личного приложения это не блокер, но кредиты не удалять.
- Внешние HD-паки (если появятся) требуют сохранения лицензии/атрибуции (Z-Anatomy/BodyParts3D —
  CC BY-SA 4.0, open-anatomy-3d — CC BY 4.0).
- Не копировать чужие ассеты без лицензии; не удалять `LICENSE`/атрибуцию библиотек; для 2D
  `js-rich-body-highlighter` — MIT.
- Офлайн-first: никаких CDN; ассеты через `BASE_URL`/`public/`; проверять в APK WebView.

## 5. Команды проверки

```bash
npm run build:biomechanics-assets   # пересобрать риг/манифест/каталог (manifest 35 bones, 107 bundles; anatomy 2.44 MB; equipment 0.04 MB; exercises 32); HQ open-anatomy-* НЕ пересобираются
npm run test:biomechanics          # 34 файла / 698 тестов (движок 17/383 + UI 17/315: clip-editor 14, biomechanics-i18n 18, lab-hub 28, labhub-en 20, live-anatomy 15, media-library 8, motion-sim 46, muscle-source 8, video-studio 43, poses-panel 58, open-anatomy 18, talktofit 9, talktofit-player 7, video-whatif 9, video-whatif-en 6, video-lab-hub 4, 3dview-en 4; cv-rep-analysis 12, poses 49, hmr-retarget 18, rom-reference 23; история 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417 → 23/450 → 23/460 → 28/547 → 32/606 → 33/640 → 34/698)
npm run test:biomechanics:coverage # итерация 17: движок 89.04% (замер до WS-D: 15/331 и 32/606) statements/lines (branches 78.56%, functions 91.92%); полный набор 87.78% (branches 77.7%, functions 77.34%; branches/functions <85%)
npm run verify:biomechanics        # Rust CLI tools/he-verify/src/biomechanics.rs: 67 prod-файлов + HQ-валидация + human-muscle-rig HMR; >=107 пучков, >=35 костей, >=107 muscle_*, >=35 суставов скина, 109 PBR с normalTexture, 3 текстуры, <=35 МБ, 0 primitive; HQ GLB 128/133 (buf >=20 + JSON-чанк 0x4E4F534A), каталог 147/41, атрибуция
npm run type-check                 # tsgo --noEmit (OK)
npm run verify:apk-design          # при UI/APK-правках (Rust CLI, OK)
npm run build                      # exit 0 итерация 9: ✓ built in 8m 34s, sync-скрипты OK, PWA v1.0.3 precache 364 entries (95235.63 KiB); прямой vite build тоже OK
npx prettier --check <изменённые файлы>
git diff --check
```

Визуальный QA: `BiomechanicsLabHub`/`BiomechanicsMotionSim`/`BiomechanicsAnatomyPanel`/`Biomechanics3DView`
на 390×844 и 1440×900; проверить загрузку рига/HQ, слои, Heatmap, выбор пучка, таймлайн, отсутствие
overflow/console-ошибок; на эмуляторе/устройстве учитывать производительность SwiftShader (~9 FPS на полной
сцене) против GPU/реального устройства (59–61 FPS в отчёте). При изменении 3D-сцены — пауза rAF для скрытых
секций и `dispose()` ресурсов.

QA-волна HQ-анатомии/студии (Chrome, 1440×900 и 390×844, dark/light/amoled; скриншоты
`%TEMP%\biomech-oan-qa\*`): HQ-модель, фазы/Heatmap/выбор, «Кинематика», вкладка «Анатомия» (male+female,
слои), overflow 0. Честные ограничения: HQ статична (не анимируется по фазам; Heatmap/выбор), Heatmap
групповой 41 vs 107, ~1.03M треуг. — FPS/RAM на физическом GPU/Android не измерялись. QA-волна видео-студии
(`%TEMP%\biomech-camera-qa\*`): fake-camera 960×540, cyan/amber-пиксели, заглушка без позы; burn-in синтетика
`video/webm` ~540 КБ / 4.2 с, 960×540; реальный mp4 `public/exercise-media/namnq/barbell-back-squat.mp4`
(ассеты другой сессии, НЕ наши) проанализирован и записан; реальная Android-камера не проверялась.
Проверки: `type-check` (tsgo) exit 0; `test:biomechanics` → `Test Files 34 passed (34)`, `Tests 698 passed
(698)` (итерация 17; движок 17/383 + UI 17/315); `verify:biomechanics` OK (67 prod + HQ-валидация + HMR); `verify:apk-design` OK; валидатор `straight-punch` OK;
`type-check:tests` — 3 чужие ошибки в arm-тестах (`arm-variants.test.ts` 1,
`arm-top-tier-residuals-2026-12-26.test.tsx` 2), наши файлы 0; `npm run build` → exit 0 после полировки P3
(`✓ built in 8m 34s`, sync-скрипты OK, `PWA v1.0.3 generateSW precache 364 entries (95235.63 KiB)`); прямой vite build тоже OK. Ранее временно падал на чужом
`sync:exercise-media` (manifest v2 vs v1), блокер снят внешней сессией.
Статус остального (APK/устройство) фиксирует lead в `docs/biomechanics-execution-report.md`.

## 6. Известные ограничения (честно)

- HQ Open Anatomy 3D статична (поза не анимируется; меняются Heatmap/выбор; анимация фаз — только в
  опциональной «Кинематике» на синтетическом риге), материалов/текстур в GLB нет (цвета во вьюере),
  Heatmap — групповой 41 группа vs 107 пучков (часть proposed-групп без меша), ~1.03 млн треуг. — FPS/RAM
  на физическом GPU/Android не измерялись.
- Синтетический риг 35 костей/107 `muscle_*`/109 sub-mesh (2.44 МБ, PBR + normalTexture): 34 existing
  сохраняют прежние лофты, 73 proposed — параметрические loft-приближения по регионам (не анатомически
  точные формы).
- `Biomechanics3DView` (режим `exercise`) ставит позу/силы упражнения из legacy `SimulationFrame`
  (HUD/`selectedBundleId` из Hub передаётся, `fullBodyFrame` — опциональный хук Heatmap, из Hub не
  передаётся); полное тело в 3D — в Motion Studio (HQ статична, «Кинематика» анимирует риг по фазам).
- Слой полного тела `full-body.ts` — кинематико-нормированный (35 суставов, 107 пучков 0..1, PULL) +
  статическая гравитационная сводка `summarizeFullBodyGravity` (итерация 9: Н·м/Дж, de Leva 1996, только
  сегменты тела — без инерции/GRF/внешней нагрузки и не «момент в суставе»);
  полная обратная динамика Ньютона–Эйлера — только для 7 legacy-суставов/34 пучков.
- Live-камера/ThermalGuard/голос и FPS/RAM на физическом устройстве не проверялись; см.
  `docs/biomechanics-execution-report.md`.
- Guard (Rust CLI `tools/he-verify`, 67 prod-файлов: 39 TS движка (вкл. 4 файла `talktofit-player/`, `clip-edit.ts`, `video-whatif.ts`, `rom-reference.ts`, `muscle-source-registry.ts`, `hmr-retarget.ts`, `cv-rep-analysis.ts`) включая `poses.ts`/`index.ts` + 4 data `.ts` (`arm-anatomy-map.ts`, `arm-muscle-meshes.ts`, `human-muscle-rig-map.ts`, `open-anatomy-map.ts`) + 20 UI (18 `Biomechanics*.tsx` + `BiomechanicsVideoOverlay.ts` + `BiomechanicsI18n.ts`; lowercase `biomechanics-*.ts` вкл. `biomechanics-cv-en.ts`/`biomechanics-motion-en.ts` guard-регексом `Biomechanics[A-Za-z0-9]*` не считаются; `video-analysis-profiles.json` не считается) +
  `thermal-native.ts` + 3 build-скрипта; HQ-валидация GLB/каталога/атрибуции + `human-muscle-rig`, `buf.len() ≥ 20` + JSON-чанк
  `0x4E4F534A` в обеих GLB-секциях; негативные тесты guard — 39 unit-тестов `cargo test` (итерация 9))
  блокирует Python/`Math.random`/`TODO`/`FIXME` в проверяемом production-модуле
  и primitive-меши в GLB; `validateAnatomyGlb` не применяется к HQ-моделям (у них нет skin/`muscle_*`), но HQ GLB,
  каталог и атрибуция проверяются guard и 2 файловыми тестами `biomechanics-open-anatomy.test.tsx`.
