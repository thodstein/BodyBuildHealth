---
name: biomechanics-3d-pipeline
description: '3D-пайплайн анатомии, рига и ретаргетинга биомеханики BodyBuildHealth (адаптация filament-3d-anatomy-pipeline из docs/1 под репо): Three.js 0.160.1 WebGL2 PBR (Biomechanics3DView, BiomechanicsOpenAnatomy3D, BiomechanicsFullBody3D, BiomechanicsTalkToFit3D), контракт anatomy_rig_manifest.json (35 костей / 107 пучков / 33 MediaPipe), anatomy_athlete.glb + open-anatomy-{male,female}.glb (147 структур / 41 группа, CC BY 4.0), запрет primitive-мешей, слои/Heatmap 5 порогов (HEATMAP_STOPS), Ghost Compare, retarget (Two-Bone IK/pole vectors/SLERP/ROM clamp), Asset Blocker через Rust he-verify biomechanics (0 Python, muscle_*, PBR, accessor-bounds, ≤35 МБ), бюджеты (≤35 МБ, RAM ≤350–400 МБ, dispose GL/текстур/PMREM/rAF). Используй при правках GLB/манифеста/3D-компонентов/ретаргетинга или проверке ассетов.'
---

# Biomechanics 3D Pipeline — риг, ассеты, Heatmap и ретаргетинг (Three.js WebGL2 PBR)

Навык описывает **производственный 3D-пайплайн** анатомии модуля биомеханики BodyBuildHealth:
какие `.glb` и манифест лежат в репозитории, как Three.js WebGL2 PBR заменяет Google Filament/SceneView
из `docs/1`, как устроены слои/Heatmap/Ghost/ретаргетинг, чем закрыты Filament Tools и как Rust-guard
блокирует отсутствие/порчу ассетов (Asset Blocker).

> **Не дублирует:**
>
> - `body-map` — карта мышц, 2D `js-rich-body-highlighter`, лицензии/атрибуция, 3D-риг `anatomy_athlete.glb`,
>   HQ Open Anatomy 3D, маппинг `MuscleKey`/пучков — читать вместе с этим навыком.
> - `biomechanics-3d-ui` — секции `BiomechanicsLabHub`, токены/вёрстка/44px/aria/light-dark-amoled,
>   визуальный QA 390×844/1440×900, Motion Studio UX.
> - `biomechanics-motion-sim` — `MovementSimSpec`, 35 суставов/107 пучков, валидатор движения.
>
> По `AGENTS.md` для любых правок `src/engines/biomechanics/**`, `BiomechanicsLabHub/3DView/VideoPanel`,
> `public/models/anatomy_athlete.glb`, `public/biomechanics/*` обязательно загружать
> `biomechanics-motion-sim` + `body-map`; этот навык — третий профильный для 3D-пайплайна.

## Когда применять

- Правки 3D-компонентов: `Biomechanics3DView.tsx`, `BiomechanicsOpenAnatomy3D.tsx`,
  `BiomechanicsFullBody3D.tsx`, `BiomechanicsTalkToFit3D.tsx` (совместно с `biomechanics-3d-ui`).
- Изменение `anatomy_rig_manifest.json`, `anatomy_athlete.glb`, `equipment_atlas.glb`,
  `open-anatomy-{male,female}.glb`, `open-anatomy-catalog.json`, `open-anatomy-map.ts`,
  генераторов `scripts/build-biomechanics-assets.mjs` / `scripts/build-biomechanics-talktofit.mjs`.
- Вопросы «почему guard красный по GLB/манифесту», «как добавить кость/пучок в риг», «где Heatmap
  5 порогов», «как работает Ghost», «как ретаргетится MediaPipe → 3D», «почему нельзя примитивы»,
  «сколько весит пак / как освобождается память».

## Стек: docs/1 (Filament/Kotlin) → фактический репозиторий (Three.js/React/WebView)

| docs/1 (эталон)                                                    | В репозитории                                                                                                                                                                                                             | Файлы / факты                                                                                                                                     |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google Filament 1.50+/1.77, SceneView (Jetpack Compose, Kotlin)    | **Three.js `^0.160.0`** (MIT), `WebGLRenderer` (`antialias: true`, `powerPreference: 'high-performance'`), `GLTFLoader`, `MeshoptDecoder`, `RoomEnvironment` + `PMREMGenerator`, `OrbitControls`, `ACESFilmicToneMapping` | `package.json`, `Biomechanics3DView.tsx`, `BiomechanicsOpenAnatomy3D.tsx`, `BiomechanicsFullBody3D.tsx`; Capacitor WebView на Android, web — Vite |
| Kotlin/Jetpack Compose UI                                          | React 18 + TSX + scoped CSS (`.bm-*` у Motion Studio, студийные классы Hub)                                                                                                                                               | `src/ui/screens/TrainingScreen_parts/Biomechanics*.tsx`                                                                                           |
| `.glb` Draco + KTX2/Basis, `gltf-validator`, `@gltf-transform/cli` | Реальные `.glb` (glTF 2.0); HQ — `EXT_meshopt_compression` + `KHR_mesh_quantization`; текстуры рига — встроенные изображения (3); валидатор — `glb.ts` + Rust `he-verify biomechanics`                                    | `public/models/*.glb`, `public/biomechanics/anatomy_rig_manifest.json`, `tools/he-verify/src/biomechanics.rs`                                     |
| Filament `.mat` → `matc`/`.filamat`, PBR + emissive Heatmap        | `MeshStandardMaterial` (albedo/roughness/metalness/normal) + emissive/color для Heatmap в JS (`heatmapColor`/`heatmapRgb`), ACESFilmic                                                                                    | `src/engines/biomechanics/muscles.ts`, 3D-компоненты                                                                                              |
| `cmgen` IBL                                                        | `RoomEnvironment` → `PMREMGenerator.fromScene(new RoomEnvironment(), 0.04)`; `envRT.dispose()` + `pmrem.dispose()`                                                                                                        | 3D-компоненты                                                                                                                                     |
| `toktx` / KTX2                                                     | Встроенные PNG/JPEG в GLB (риг: 3 текстуры, 109 `normalTexture`); сжатие геометрии — Meshopt/quantization у HQ                                                                                                            | guard + GLB                                                                                                                                       |
| Android SDK/NDK/CMake/Gradle (`arm64-v8a`)                         | Node.js/Vite-сборка; APK — только CI `.github/workflows/android-apk.yml` (Capacitor)                                                                                                                                      | `package.json`, workflow                                                                                                                          |
| `detekt`/`ktlint`/JaCoCo                                           | `tsgo --noEmit`, Prettier, Vitest (`test:biomechanics`), Rust-guard                                                                                                                                                       | `AGENTS.md`, `biomechanics-stopgate`                                                                                                              |
| MediaPipe Tasks Android (Kotlin, GPU/NNAPI)                        | `@mediapipe/tasks-vision@1.0.1` WASM, `public/mediapipe`, GPU→CPU fallback                                                                                                                                                | `src/engines/cv/pose-engine.ts`, `biomechanics-cv-video`                                                                                          |

## Компоненты 3D-сцены (один WebGL на экран)

| Компонент                                                                    | Роль                                                                                                                                                                                                                                        | Факты (не ломать)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Biomechanics3DView.tsx`                                                     | 3D-вьюер упражнения (режим `exercise`): legacy `SimulationFrame` (7 суставов/32 упражнения), риг `anatomy_athlete.glb`, слои 0–3, Heatmap, raycast, силы/GRF/плечи/ЦМ, траектория, Ghost, камеры, ретаргетинг, FPS, HUD, `selectedBundleId` | `PMREMGenerator` + `RoomEnvironment`; `setPixelRatio(min(dpr, 2))`; `cancelAnimationFrame`, `controls.dispose()`, `geometry/material/texture.dispose()`, `envRT.dispose()`, `pmrem.dispose()`, `renderer.dispose()`; поздний колбэк загрузки GLB игнорируется после unmount                                                                                                                                                                                                                                                                                                                                 |
| `BiomechanicsOpenAnatomy3D.tsx`                                              | HQ Open Anatomy 3D (по умолчанию в Motion Studio и вкладке «Анатомия»)                                                                                                                                                                      | `open-anatomy-{male,female}.glb` (147 структур/41 группа, Meshopt), каталог `open-anatomy-catalog.json`, маппинг `open-anatomy-map.ts` (41 ↔ 107); raycast по видимым мышцам (клик без перетаскивания) → `onPickAnatomyKey`, hover-подсказка RU; материалов в GLB нет → свой PBR; DPR ≤ 1.75; пауза при `document.hidden`/вне вьюпорта/`active=false`; `dispose()` + `forceContextLoss()` + удаление canvas                                                                                                                                                                                                 |
| `BiomechanicsFullBody3D.tsx`                                                 | Кинематический 3D-риг полного тела для Motion Studio (режим «Кинематика») и 3D-ролика                                                                                                                                                       | Грузит `anatomy_athlete.glb` (35 костей, 107 `muscle_*`, 109 sub-mesh); поза из `FullBodyFrame`: `model = (x = frame.z, y = frame.y, z = frame.x)`, `Hips` — корень, `Q_world` = rest-направление → целевое направление дочернего сустава, `local = inv(parentWorldQ)·Q_world`, для `Chest` — скрутка по линии плеч; мышцы: flesh-тон/Heatmap по `activationNorm` (`heatmapColor`), выбранный пучок — amber; скин — стекло alpha 0.13; PULL-линии insertion → origin; ЦМ; подписи через `project(camera)`; raycast; один rAF, пауза hidden/IntersectionObserver/`active=false`; `dispose()` освобождает всё |
| `BiomechanicsTalkToFit3D.tsx` + `src/engines/biomechanics/talktofit-player/` | Живая 3D-анимация упражнений TalkToFit 3D Exercises (MIT)                                                                                                                                                                                   | 29 клипов / 2 рига / 33 оборудования, офлайн `public/biomechanics/talktofit/`, собрано `scripts/build-biomechanics-talktofit.mjs` из `assets-src/biomechanics/talktofit/`; динамический `import()` → отдельный чанк; один WebGL                                                                                                                                                                                                                                                                                                                                                                             |

**Правило:** секции/табы взаимоисключающе монтируют 3D-сцену (в видео-студии Split-Screen 3D
монтируется только при `activeTab === 'scene3d'`). Второй `WebGLRenderer` одновременно не создавать;
`active=false` ставит сцену на паузу и не держит rAF.

## Контракт `anatomy_rig_manifest.json`

Расположение: `public/biomechanics/anatomy_rig_manifest.json` (рантайм) и копия
`src/data/biomechanics/anatomy-rig-manifest.json` (TS-импорт; `RIG_MANIFEST` в `glb.ts`) — держать
синхронными. Собирается/проверяется Node-скриптами (`scripts/build-biomechanics-assets.mjs`), не руками.

| Поле               | Содержимое (факт на 27.12.2026)                                                                                                                                                                                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `schemaVersion`    | `1.0`                                                                                                                                                                                                                                                                                      |
| `asset`            | `models/anatomy_athlete.glb` (относительно `public/`)                                                                                                                                                                                                                                      |
| `equipmentModel`   | `models/equipment_atlas.glb`                                                                                                                                                                                                                                                               |
| `mediapipeMapping` | Маппинг 33 ключевых точек MediaPipe Pose (нос, глаза, уши, плечи, локти, запястья, таз, колени, лодыжки, пятки, носки)                                                                                                                                                                     |
| `rig`              | `root: "Hips"`, `bones` — **35 костей**: 17 Humanoid/Mixamo (`Hips`, `Spine`, `Chest`, `Neck`, `Head`, `Left/RightUpperArm`, `Forearm`, `Hand`, `UpperLeg`, `LowerLeg`, `Foot`) + 18 новых (`Pelvis`, `Jaw`, `Left/RightClavicle`, `Scapula`, `FootArch`, `Toe`, `Thumb1/2`, `Fingers1/2`) |
| `muscleBundles`    | **107 пучков**: `bundleId`, `mesh: "muscle_<bundleId>"`, `layer: "SUPERFICIAL"`/`"DEEP"`, `groupId`, `joints`, `region`; 34 existing + 73 proposed (источник — `full-body-muscles.json`)                                                                                                   |
| `equipment`        | `Barbell`, `Dumbbell`, `Bench`, `CableStack`; в `equipment_atlas.glb` (5 мешей, 36 912 Б) есть `equip_barbell`                                                                                                                                                                             |
| `budget`           | `maxModelBytes: 36700160` (35 МБ), `maxRuntimeMemMB: 400`                                                                                                                                                                                                                                  |

- **Имена `muscle_*`** — контракт между GLB, манифестом, Heatmap и raycast: `muscle_<bundleId>` (109
  sub-mesh всего: 107 `muscle_*` + 2 прочих; guard проверяет ≥107 `muscle_*`). Стороны парных
  мышц — суффикс `_l`/`_r` в `bundleId` (следовать каталогу `full-body-muscles.json`).
- **Ретаргет-кости:** `HUMANOID_BONES` (14) в `kinematics.ts` — подмножество 35 костей рига; новые кости
  без ретаргет-данных получают identity относительно родителя (без NaN).
- **Валидаторы (`src/engines/biomechanics/glb.ts`):** `readGlbSummary`, `validateGlbBufferLayout`
  (accessors помещаются в `bufferView`), `validateAnatomyGlb` (заголовок `buf.len() ≥ 20`, JSON-чанк
  `0x4E4F534A`, skin ≥35, ≥107 `muscle_*`, 3 изображения, 109 PBR-материалов с `normalTexture` у всех,
  0 primitive-имён), `validateRigManifest` (`{valid, issues[]}`), `importUserGlb` /
  `readGlbJson` / `isGlbBytes` — импортёр пользовательских `.glb` с runtime-валидацией без пересборки
  APK.

## Ассеты, лицензии, бюджеты

| Ассет                                           | Размер                | Содержимое                                                                                                                                                                          | Лицензия/атрибуция                                                                                                     |
| ----------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `public/models/anatomy_athlete.glb`             | 2 560 240 Б (2.44 МБ) | 35 костей, 107 `muscle_*`, 109 sub-mesh, 109 PBR-материалов (`normalTexture` у всех), 3 встроенные текстуры, 0 primitive                                                            | Собственный/производный риг репо; генерируется `build-biomechanics-assets.mjs`                                         |
| `public/models/equipment_atlas.glb`             | 36 912 Б (0.04 МБ)    | 5 мешей, `equip_barbell`                                                                                                                                                            | Инвентарь (гриф/гантели/скамья/блок)                                                                                   |
| `public/models/open-anatomy-male.glb`           | 7 614 076 Б (7.61 МБ) | 128 мешей, ~1.03 млн треугольников (M+F), 147 структур, 41 группа мышц; glTF 2.0 + `EXT_meshopt_compression` + `KHR_mesh_quantization`; статическая анатомическая поза **без рига** | **CC BY 4.0** (BodyParts3D / MakeHuman); `public/models/OPEN_ANATOMY_ATTRIBUTION.md` — не удалять, атрибуция в UI/доке |
| `public/models/open-anatomy-female.glb`         | 8 134 732 Б (8.13 МБ) | 133 меша, та же схема                                                                                                                                                               | CC BY 4.0                                                                                                              |
| `public/biomechanics/open-anatomy-catalog.json` | —                     | ≥147 структур, `system=="muscles"` ≥41, уникальные `key`                                                                                                                            | —                                                                                                                      |
| TalkToFit 3D                                    | —                     | 29 клипов / 2 рига / 33 оборудования, офлайн                                                                                                                                        | MIT, `public/biomechanics/talktofit/` (не править руками; `assets-src` → `scripts/build-biomechanics-talktofit.mjs`)   |

- **Лимит пака ≤35 МБ** (36 700 160 Б; guard проверяет каждый GLB отдельно); сейчас с большим запасом.
- **RAM ≤350–400 МБ** (цель ТЗ; `budget.maxRuntimeMemMB: 400`) и **FPS ≥55–60** — цель; на реальном
  Android/WebView замеры FPS/RAM по состоянию на 27.12.2026 **не подтверждены** (браузерный QA и
  логика dispose есть, замер на устройстве — открытый пункт DoD-4).
- **`dispose()` — обязателен** при unmount/скрытии: `cancelAnimationFrame`, `controls.dispose`,
  `geometry.dispose()`, `material.dispose()` (включая массив материалов), `texture.dispose()`,
  `envRT.dispose()`, `pmrem.dispose()`, `renderer.dispose()`, `renderer.forceContextLoss()` (HQ/FullBody),
  удаление canvas; поздние колбэки `GLTFLoader` после unmount игнорировать.
- HQ-анатомия — **статическая** (поза не анимируется); анимация — `BiomechanicsFullBody3D` (риг 35/107),
  TalkToFit или live-риг `human-muscle-rig` v1.2.0 (`BiomechanicsLiveAnatomy3D`, итерация 15; итерация 16 — приближённый
  HMR-ретаргет; итерация 17 — 48 aim-костей, 24/35 суставов, 11 не поддержаны, пальцы/пояс приближённо). Не выдавать статический HQ за анимированный риг;
  маппинг Heatmap HQ — групповой 41 группа против 107 пучков (`open-anatomy-map.ts`), live-риг — 28/28 групп движка,
  102/107 пучков (5 без структур HMR).

## Запрет процедурных примитивов (R3)

- Категорически запрещено собирать тело/кости/мышцы из `Sphere`/`Cylinder`/`Capsule`/`Box`/`Cone`/
  `Plane`-мешей, «палка-палка-огуречик», 2D-овалов и линий вместо анатомии.
- Служебные объекты (пол/сетка `GridHelper`, оси, маркеры, тумба `equipmentBox` в 3D-ролике,
  предметы инвентаря) — допустимы и не являются телом.
- Проверки: `glb.ts` (`PRIMITIVE_RE`) и Rust `he-verify biomechanics` (0 primitive-имён в риг-GLB,
  `validateAnatomyGlb`); тесты `full-body-rig.test.ts`; при отсутствии валидного `.glb` — **Asset
  Blocker**: остановиться и выдать ошибку/спецификацию, не откатываться к примитивам.

## Слои и Heatmap 5 порогов (`HEATMAP_STOPS`)

- **Слои анатомии:** `Кожа (полупрозрачный контур)` → `Поверхностные мышцы` → `Глубокие мышцы` →
  `Скелет и суставы` (в `Biomechanics3DView` — уровни 0–3; `bundleVisibleInLayer` в `muscles.ts`;
  `MuscleLayer: 'SUPERFICIAL' | 'DEEP'`).
- **Палитра (`HEATMAP_STOPS`, `src/engines/biomechanics/muscles.ts`), 5 порогов:**

| Диапазон `Activation` | Цвет      | Подпись         |
| --------------------- | --------- | --------------- |
| `0.00–0.20`           | `#334155` | Покой / низкая  |
| `0.21–0.45`           | `#0EA5E9` | Умеренная       |
| `0.46–0.70`           | `#F59E0B` | Высокая         |
| `0.71–0.85`           | `#F97316` | Субмаксимальная |
| `0.86–1.00`           | `#EF4444` | Предельная      |

- `heatmapColor(a)` — непрерывная интерполяция между стопами, clamp `0..1`, `a ≤ 0.2 → #334155`;
  `heatmapRgb(a)` — RGB-триплет. **Не менять пороги/цвета произвольно** — это контракт ТЗ §4.4 и
  тестов (`muscles.ts`), синхронно с легендой UI.
- 3D-материал: `MeshStandardMaterial` (albedo / roughness / metalness / normal map) + emissive/color
  блендинг Heatmap; ACESFilmic tone mapping; тёмная сцена Dark Blueprint (`#050b16`/`#0B0F17`), сетка
  10/50 см, студийный свет + PMREM `RoomEnvironment`.
- **Raycasting:** `THREE.Raycaster` по видимым мешам мышц; клик (без drag) → `selectedBundleId` /
  `onPickAnatomyKey`; карточка пучка: латинское/русское имя, % активации, пик и угол, режим
  (эксцентрика/изометрия/концентрика), модельный вклад Н·м (`buildBundleCard`), текстовая справка.
- **Двусторонняя синхронизация:** выбор пучка в 3D ↔ строка рейтинга ↔ кривая ROM; скраббинг
  таймлайна ↔ поза ↔ Heatmap ↔ индикаторы; цель — 60 FPS.

## Ghost Compare

- **3D Ghost:** полупрозрачный серый фантом исходной позы + текстурированная/правленая PBR-модель с
  обновлённой Heatmap. В `Biomechanics3DView` — режим Ghost; в Video What-If Studio — Ghost-ориентир
  (`biomechanics-whatif-editor`, `is_target_cue`), наложение факта на правку (`factPose`/`editedPose`).
- **«Сравнить позы» (Ghost Overlay)** в симуляторе — фиксация позы А и наложение позы Б с дельтой
  плеч/моментов.
- Ghost не создаёт второй WebGL: переиспользовать сцену/материалы (клон с прозрачностью), освобождать
  клонированные геометрии/материалы при выключении.

## Ретаргетинг (MediaPipe → 3D-риг)

- **Вход:** `world_landmarks` (3D-метры) или `FullBodyFrame`/`EditableLayer`.
- **Пайплайн CV:** `world_landmarks` → `modelLandmarksFromWorld` (базис тела из самих точек, без
  90°-поворота на фронтальном видео) → `retargetPoseToQuaternions` (`HUMANOID_BONES`, `coords:
'MEDIAPIPE_WORLD'|'MODEL'`, `romLimits`, `smooth: 0.35` SLERP) → `estimateRootOffsetModel` → `frame.retarget`.
- **Пайплайн полного тела:** `FullBodyFrame` → `BiomechanicsFullBody3D` (см. выше) — 35 костей, PULL,
  детерминизм без `Math.random`/`Date.now` в пути кадра.
- **HMR aim-ретаргет полного тела (итерации 16–17, `src/engines/biomechanics/hmr-retarget.ts`):** `FullBodyFrame` →
  живой LBS-риг `human-muscle-rig` v1.2.0 (HMR, 118 костей): **48 aim-костей** (`HMR_RETARGET_BONES`: spine_01..05,
  neck_01/02, head; girdle/acromion/scapula l/r; upper_arm/forearm/hand l/r; index/middle/ring/little `_01/_02` l/r;
  thumb `_01/_02` l/r; thigh/shin/foot/toes l/r; `*_03` — identity), **24 из 35** ID каталога
  задают цели (`HMR_SUPPORTED_JOINTS`), **11 не поддержаны** (`HMR_UNSUPPORTED_JOINTS`: TEMPOROMANDIBULAR, COSTOVERTEBRAL,
  PUBIC_SYMPHYSIS, PROXIMAL_RADIOULNAR, DISTAL_RADIOULNAR, PATELLOFEMORAL, PROXIMAL_TIBIOFIBULAR, DISTAL_TIBIOFIBULAR,
  SUBTALAR, MIDTARSAL, TARSOMETATARSAL); rest-позиции HMR (CC BY 4.0,
  robin38n/human-muscle-rig; JSON в репо не входит — константы вшиты; итерация 17 — v1.2.0 `girdle_r`/`acromion_r`/`scapula_r`,
  фаланги `index/middle/ring/little/thumb _01.._03_r`, `_l` — зеркало X), координаты кадра `(x вперёд, y вверх, z вправо) → HMR (−z, y, x)`;
  позвоночник — 5 сегментов передискретизацией ломаной SACROILIAC→LUMBAR_L4_L5→LUMBAR_SPINE→THORACIC_SPINE→CERVICAL_SPINE,
  шея `neck_01`/`neck_02`/`head`, рука SHOULDER→ELBOW→WRIST→FINGER_MCP, нога HIP→KNEE→ANKLE→MTP→TOE_IP; `pelvisPosition` =
  rest pelvis (0, 0.855019, 0.037071) + масштаб (1.71/H) × дельта середины HIP L/R, clamp ±0.4 м; root/groundOffset не трогаются,
  таз не вращается; маппинг итерации 17: `girdle ← STERNOCLAVICULAR→ACROMIOCLAVICULAR`, `acromion ← ACROMIOCLAVICULAR→SCAPULOTHORACIC`,
  `scapula ← SCAPULOTHORACIC→SHOULDER` (после позвоночника/шеи и ДО цикла конечностей; мировая дельта `upper_arm/forearm/hand`
  не меняется, локальный `upper_arm` = inv(Δ_scapula)·Δ_upper_arm), пальцы после `hand` (`_01 ← FINGER_MCP→FINGER_PIP`,
  `_02 ← FINGER_PIP→FINGER_DIP`, 4 пальца по одной линии — приближение; `thumb_01 ← THUMB_CMC→THUMB_MCP`,
  `thumb_02 ← THUMB_MCP→THUMB_IP`); `HMR_RETARGET_PARENT` дополнен `hand→{index,middle,ring,little,thumb}_01→_02→_03`, `clavicle→shoulder`;
  мышцы/Heatmap не ретаргетятся
  (LBS-скиннинг HMR); `retargetFullBodyFrameToHmr`/`retargetHmrForMotionSpec` (эквивалент `simulateFullBodyCurve(stepPct:1)`),
  `HMR_RETARGET_NOTE_RU/_EN` («24 из 35 … 48 aim-костей … 11 из 35 не поддержаны/упрощены»); `HmrExternalPose { quaternions, pelvisPosition? }`; `BiomechanicsLiveAnatomy3D` принимает
  `externalPose`/`data-pose-source` (`poseSource` удалён; атрибут из фактического состояния: motion/clip/rest) (motion > clip > rest), `BiomechanicsAnatomyPanel` —
  `live-anatomy-pose-controls` (5 FULL_BODY-спек, фаза 0–100, reset). Это не суставная точность; 11 суставов не поддержаны.
  **ROM-справочник (итерация 17):** 44/65 DOF (26 суставов, 85 направлений, 27 источников; 21 DOF без данных) — в `motion-rom-hint` Motion Studio (`44 из 65 DOF` / `44 of 65 catalog DOFs`), не норматив.
- **Аналитический Two-Bone IK:** `solveTwoBoneIK` в `kinematics.ts` (закон косинусов + pole vector +
  `reachable`); применяется для IK мобильности/приседа (`solveSquatGeometryForDepth`,
  `computeMinHeelElevationCm`, `reachableSquatFlexionDeg`) и как эталон для поворотов.
- **ROM Clamping:** `clampJointAngle`, `isAnatomicalAngle` (`KNEE 20–180`, `ELBOW 0–180`, `HIP 20–180`,
  `ANKLE 45–180`, `SHOULDER 0–200`, градусы); `retargetPoseToQuaternions` клампит колено `[20,180]`,
  локоть `[0,180]`. 0 анатомически невозможных углов — тест DoD-10.
- **SLERP:** `slerp` по кратчайшей дуге, `smoothJointQuaternions` — сглаживание между кадрами (0.35),
  без шарнирного дрожания; `quatFromVectors`, `rotateVecByQuat`.
- **FABRIK/полная замкнутая цепь** в репо не реализованы как отдельный солвер — при необходимости
  расширять ядро и помечать `requiresEngineExtension` в спеке движения; не выдавать 2D-повороты
  `video-whatif.ts` за FABRIK.
- **Калибровка длин сегментов** по антропометрии пользователя (L_shank, L_thigh, L_torso и др.) —
  масштаб костей/скелета; без реальных данных — не выдумывать пропорции.

## Asset Blocker через Rust `he-verify biomechanics` (0 Python)

Команда: `npm run verify:biomechanics` → `node_modules/.bin/he-verify(.exe) biomechanics`
(Rust CLI `tools/he-verify/src/biomechanics.rs`; лаунчер `scripts/he-verify.mjs`;
`scripts/verify-biomechanics-guards.mjs` — тонкий алиас). Unit-тесты самого guard:
`cargo test --manifest-path tools/he-verify/Cargo.toml`.

Что проверяется (факт вывода на 27.12.2026):

- **0 Python-файлов** в репозитории (R1/DoD-2; исключаются `.git`, `node_modules`, `dist` и пр.);
- **67 prod-файлов** production-модуля (39 TS движка, включая `hmr-retarget.ts`, `cv-rep-analysis.ts`, `video-whatif.ts`, `clip-edit.ts`, `rom-reference.ts`, `muscle-source-registry.ts`, `poses.ts`, `index.ts` и 4 файла `talktofit-player/`; 4 data `.ts` — `arm-anatomy-map`, `arm-muscle-meshes`, `human-muscle-rig-map`, `open-anatomy-map`; 20 UI — 18 `Biomechanics*.tsx` + `BiomechanicsVideoOverlay.ts` + `BiomechanicsI18n.ts`; `thermal-native.ts`; 3 build-скрипта; lowercase `biomechanics-*.ts` вкл. `biomechanics-cv-en.ts`/`biomechanics-motion-en.ts` guard-регексом `Biomechanics[A-Za-z0-9]*` не считаются; `video-analysis-profiles.json` не считается) — без `TODO`, `FIXME`, `NotImplementedError` и `Math.random(`
  (ловится и буквальный `Math.random(` в комментариях); число растёт с новыми файлами — сверять вывод;
- **каталог 32 упражнения** (порог ≥24);
- **манифест:** ≥35 костей, ≥107 пучков; все имена манифеста есть в GLB;
- **`anatomy_athlete.glb`:** валидный glTF 2.0 (заголовок `buf.len() ≥ 20` + JSON-чанк `0x4E4F534A`),
  ≤35 МБ, skin ≥35 суставов, ≥107 `muscle_*`, встроенные изображения (3), 109 PBR-материалов
  (`normalTexture` у всех), accessors в `bufferView`, 0 primitive-имён;
- **инвентарь:** `equip_barbell`;
- **HQ-валидация:** `open-anatomy-male.glb` / `open-anatomy-female.glb` существуют, ≤35 МБ, glTF 2.0,
  `buf.len() ≥ 20` + JSON-чанк `0x4E4F534A`, `meshes ≥ 120` (факт 128/133), `extensionsUsed` содержит
  `EXT_meshopt_compression` и `KHR_mesh_quantization`; `open-anatomy-catalog.json` ≥147 / muscles ≥41;
  `OPEN_ANATOMY_ATTRIBUTION.md` (`CC BY 4.0`, `BodyParts3D`, `MakeHuman`).

Поиск Python вручную (эквивалент `find` из docs/1 на Windows):

```powershell
Get-ChildItem -Recurse -Force -File -Include *.py,*.pyc,*.pyd,*.ipynb |
  Where-Object { $_.FullName -notmatch '\\(node_modules|\.git|dist|android\\app\\build)\\' }
```

## Честная замена Filament Tools и MCP (что отсутствует в окружении)

| Инструмент docs/1                               | Статус в окружении                                                                                                                  | Чем закрыто                                                                                                                                                                            |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google Filament / SceneView / **SceneView MCP** | отсутствуют (нет Kotlin/Compose-рантайма, MCP не подключён)                                                                         | Three.js WebGL2 PBR + визуальный QA в браузере (`chrome-devtools`/Playwright, 390×844/1440×900) + `verify:biomechanics` + Vitest UI-тесты                                              |
| `matc`/`cmgen`/`toktx`                          | отсутствуют                                                                                                                         | `MeshStandardMaterial` + emissive Heatmap в JS; `RoomEnvironment` + `PMREMGenerator`; текстуры — встроенные PNG/JPEG в GLB (3 шт.)                                                     |
| `@gltf-transform/cli` + `gltf-validator`        | не установлены (`node_modules/.bin` пусто)                                                                                          | `glb.ts` (`readGlbSummary`, `validateGlbBufferLayout`, `validateAnatomyGlb`, `validateRigManifest`) + Rust `he-verify biomechanics` (заголовок/JSON-чанк/bounds/PBR/`muscle_*`/≤35 МБ) |
| Draco / KTX2 / Basis                            | не используются                                                                                                                     | Meshopt + `KHR_mesh_quantization` (HQ), встроенные текстуры; Draco не заявлен                                                                                                          |
| Kotlin/detekt/ktlint/JaCoCo                     | отсутствуют                                                                                                                         | `tsgo --noEmit`, Prettier, Vitest, Rust guard; покрытие 85% в формате JaCoCo не настроено (не заявлять PASS)                                                                           |
| Android SDK/NDK/CMake/Gradle, ADB/Perfetto      | SDK/NDK/CMake есть на диске (`C:\Users\thods\AppData\Local\Android\Sdk`), Gradle CLI/ADB не в PATH; локальная APK-сборка не ведётся | CI `.github/workflows/android-apk.yml`; браузерный/эмуляторный QA — `biomechanics-testing-qa`                                                                                          |
| Деформация мышечного брюшка (blendshapes/morph) | не реализована                                                                                                                      | Не выдумывать; при необходимости — расширение с тестами и пометкой в спеке                                                                                                             |

## Как расширять (порядок)

1. **Каталоги** `src/data/biomechanics/full-body-{joints,muscles}.json` (+ копии
   `biomechanics-motion-sim/references/full-body-*.json`) и `src/data/biomechanics/anatomy-rig-manifest.json`
   — синхронно; имена `muscle_<bundleId>`.
2. **Генератор** `scripts/build-biomechanics-assets.mjs` (Node, без Python) собирает
   `public/biomechanics/anatomy_rig_manifest.json`, `anatomy_athlete.glb`, `equipment_atlas.glb`.
   `.glb`/манифест руками не править (кроме осознанного восстановления с пересборкой).
3. **Валидация:** `glb.ts`/`validateAnatomyGlb`/`validateRigManifest`; `full-body-rig.test.ts`
   (манифест 35/107, GLB, 0 primitive); `biomechanics-open-anatomy.test.tsx` (128/133, каталог 147/41,
   атрибуция, покрытие); guard `verify:biomechanics`.
4. **Ретаргет/3D-компонент:** переиспользовать `kinematics.ts` (`HUMANOID_BONES`, SLERP, ROM clamp);
   один WebGL, `dispose()`, без примитивов; Heatmap — только `heatmapColor`/`HEATMAP_STOPS`.
5. **UI/QA:** `verify:apk-design`, визуальный QA 390×844/1440×900, скриншоты в `%TEMP%`.

## Запреты

- Никаких primitive-мешей вместо анатомии, никаких CDN-загрузок моделей (только `public/models` через
  `assetUrl`/`BASE_URL`), никаких выдуманных GLB/костей/пучков «чтобы прошло».
- Не удалять/не переписывать `OPEN_ANATOMY_ATTRIBUTION.md` и CC BY 4.0 атрибуцию (BodyParts3D,
  MakeHuman); TalkToFit — MIT.
- Не менять `HEATMAP_STOPS`/пороги/имена `muscle_*` без синхронного обновления каталогов, манифеста,
  guard и тестов.
- Не создавать второй WebGL-рендер/второй цикл rAF; не оставлять утечек GPU (dispose обязателен).
- Не заявлять измеренные FPS/RAM на Android без фактического замера; не заявлять JaCoCo/85%.

## Проверки

```bash
npm run test:biomechanics        # 34 файла / 698 тестов (движок 17/383 + UI 17/315): full-body-rig, open-anatomy, motion-sim, talktofit, lab-hub…
npm run test:biomechanics:coverage # итерация 17: движок 89.04% (замер до WS-D: 15/331 и 32/606) statements/lines; полный набор 87.78% (branches/functions <85%)
npm run verify:biomechanics      # Asset Blocker: 0 Python, 67 prod-файлов, 35/107, GLB/HQ + human-muscle-rig, CC BY 4.0
npm run build:biomechanics-assets # пересобрать GLB/манифест/упражнения (при правках каталогов/генератора)
npm run type-check               # tsgo --noEmit
npm run verify:apk-design        # при UI/APK-правках
cargo test --manifest-path tools/he-verify/Cargo.toml  # тесты Rust-guard (если менялся guard)
npx prettier --check <изменённые файлы>
git diff --check
```

Ссылки: `.opencode/skills/body-map/SKILL.md`, `.opencode/skills/biomechanics-3d-ui/SKILL.md`,
`.opencode/skills/biomechanics-motion-sim/SKILL.md`, `.opencode/skills/biomechanics-anatomy-content/SKILL.md`,
`.opencode/skills/biomechanics-stopgate/SKILL.md`, `docs/BIOMECHANICS-3D-VIDEO-TOOLKIT-2026-12-27.md`,
`docs/BIOMECHANICS-TZ-ADDENDUM-2026-12-27.md`.

## Итерация 18 (29.12.2026)

- 3D-ассеты/манифест/риг в итерации 18 не менялись (35 костей / 107 пучков, open-anatomy 128/133, `human-muscle-rig` 118/118).
- EN HQ-сцена Motion Studio: `BiomechanicsMotionSim` передаёт `locale={locale}` в `BiomechanicsOpenAnatomy3D` (раньше в EN текли RU badge/hint/ready-pill/fallback); EN-подписи — единый источник `open-anatomy-map` (`anatomyLabelEn`, `OPEN_ANATOMY_CHROME_TEXT.en`), `known[raw]` own-key.
- **Счётчики/проверки итерации 18:** `test:biomechanics` — **34 файла / 698 тестов** (движок 17/383 + UI 17/315), `npm run type-check` — exit 0, `verify:biomechanics` — **67 prod-файлов** (без изменений), `verify:apk-design` — OK, `test:biomechanics:coverage` — Statements/Lines **90.29%** (51533/57073), Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0 (функции ≥85%; branches <85% честно, без `v8 ignore`); build clean worktree — `✓ built in 1m 46s` промежуточная и финальная `✓ built in 11m 42s` при загруженной машине (PWA 393 entries / 98316.35 KiB); Chrome-QA RU/EN 390×844/1440×900 — `QA_ISSUES=0` (см. `docs/biomechanics-execution-report.md` §2).
