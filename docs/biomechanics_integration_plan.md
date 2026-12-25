# Biomechanics Integration Plan — актуальный сводный план и статус (26.12.2026, итерация 6)

Документ заменяет ранний «Этап 0 (Pre-Flight Audit)» и фиксирует **фактическое состояние** модуля
биомеханики BodyBuildHealth после волн: полное тело → видео-студия → вкладка «Позы» → HQ-анатомия
Open Anatomy 3D → чёткие линии live-камеры и burn-in → исправления по read-only ревью (итерация 6).
Источники требований: ТЗ
`docs/Модуль биомеханики, пучков мышц и видеоанализа (BodyBuildHealth).md`, навыки
`.opencode/skills/biomechanics-*` + `body-map`, аудит референсов
`docs/BIOMECHANICS-REFERENCES-QUALITY-AUDIT-2026-12-25.md`.

## 0. Резюме

| Направление | Статус |
| --- | --- |
| Ядро `src/engines/biomechanics/` (29 prod TS-файлов) | Антропометрия/кинематика/ОД/мышцы/скоринг/VBT/What-If/Safe Zone/матчмейкер/Closed-Loop/store/sync/export/GLB; `full-body.ts` (35 суставов/65 DOF, 107 пучков, нормированная оценка PULL); `poses.ts` (бодибилдинг-позы) |
| Каталог упражнений | 32 конфигурации (`src/data/biomechanics/exercises.json` + `public`), генератор `scripts/build-biomechanics-exercises.mjs` |
| Полное тело (движок) | 35 суставов/8 регионов/107 пучков (34 existing + 73 proposed) в `src/data/biomechanics/full-body-{joints,muscles}.json`; `full-body.ts` — детерминированная кинематика + нормированная оценка 0..1 (не Ньютоны); физическое ядро ОД — 7 legacy-суставов/34 пучка |
| 3D-риг (кинематика/упражнения) | `public/models/anatomy_athlete.glb` 2.44 МБ: 109 sub-mesh, 35 костей, 107 `muscle_*`, 109 PBR-материалов, 0 primitive; `equipment_atlas.glb` 0.04 МБ; манифест 35/107 |
| **HQ-анатомия (новый основной визуал)** | `public/models/open-anatomy-male.glb` (7 614 076 Б) / `open-anatomy-female.glb` (8 134 732 Б): 147 структур, 7 систем, 128 мешей, 41 группа мышц, ~1.03 млн треугольников, glTF2 + `EXT_meshopt_compression`/`KHR_mesh_quantization`; BodyParts3D (DBCLS)/HuBMAP/MakeHuman, open-anatomy-3d CC BY 4.0 (атрибуция в UI и `public/models/OPEN_ANATOMY_ATTRIBUTION.md`) |
| UI «Биомеханика-лаборатория» | **7 секций**: `sim` (Motion Studio: HQ-анатомия по умолчанию / «Кинематика» — риггированный 3D; и режим «Упражнение · 3D-симулятор»), `video` (CV-видео-студия), `poses` (Позы · бодибилдинг), `anatomy` (Анатомия · 3D), `diary`, `optimize`, `match` |
| Motion Studio | 5 табов (`Сводка/Пучки/Суставы/Кривые/Методика`), 3D-HQ сцена (Heatmap групп мышц из `FullBodyFrame`, выбор пучка/мышцы, слои, 3 ракурса/зум/Fit, ЦМ/сетка/метки), инспектор, SVG-график, комбобокс кривых без `<select>`, таймлайн 0–100%, Play/Pause/скорость/6 фаз, reduced-motion, дисклеймер; значение/бар `tensionNorm` окрашены по `tensionNorm` (итерация 6); в jsdom/без WebGL — честный SVG-фолбэк |
| Видео-студия | Сцена (видео/синтетика + скелет/гриф/HUD), таймлайн (кадры/дефекты/повторы/Play-Pause), инспектор 5 табов (`Оценка/Дефекты/Метрики/3D Split-Screen/Данные`), демо-треки, ручные правки, экспорт CSV/JSON/SVG/PDF/PNG/burn-in, Side+Front, Live VBT; **чёткий оверлей** `BiomechanicsVideoOverlay.ts` (14 пар, 2 слоя, cyan/amber, капсулы углов) и burn-in 960×540 30 FPS с оверлеем; при `active=false` анализ файла/второй проекции и burn-in отменяются (`AbortController`, поздние промисы игнорируются, objectURL сохраняются), Split-Screen 3D монтируется только на табе `scene3d`, `jumpToDefect` учитывает `frames[0].tMs` (итерация 6) |
| Вкладка «Позы» | Русский UI: фото/камера/демо; MediaPipe 33 точки (`detectForVideo` для кадров + fallback `detect`); «Двойной бицепс спереди» (ориентиры прототипа: локоть 60–110°, плечо ≥140°), симметрия ≤15° — явно помеченная эвристика (warn, не отменяет good при успешных углах); «Свободная поза» — измерения без вердикта; дисклеймер «не судейская оценка и не медицинская диагностика»; аспект-коррекция углов по реальным размерам кадра (`PoseFrameSize`, дефолт 1:1) и защита запуска камеры от гонок (`cameraStartingRef`/`cameraSessionRef`/`activeRef`), честные подсказки при `valueDeg === null` (итерация 6) |
| Вкладка «Анатомия» | Пол M/F, слои Кожа/Скелет/Мышцы/Органы/Сосуды/Нервы (по умолчанию кожа/скелет/мышцы), русский список 41 мышцы, выбор в списке/по 3D, карточка, атрибуция; `BiomechanicsAnatomyPanel`; ЦМ через `comToOpenAnatomyPosition` (`open = (−z, y, x)`, без зеркалирования), `shoulder: []` (не смешивается с дельтовидными), русские категории (`anatomyCategoryRu`), `chooseSex` без setState в updater, сброс `readyInfo`/`unavailableReason`, `key={sex}`, «статичная поза», pan сохраняется (`resetDir` сбрасывает target только при смене ракурса/Fit) — итерация 6 |
| Тесты | **13 файлов / 218 тестов** (`npm run test:biomechanics`): движок 8 файлов / 131 (core 17, engine 24, cv 15, extras 8, review-fixes 20, full-body 22, full-body-rig 4, poses 21) + UI 5 файлов / 87 (lab-hub 11, motion-sim 18, video-studio 24, poses-panel 26, open-anatomy 8) |
| Guard | `npm run verify:biomechanics` (Rust `tools/he-verify`): 0 Python, **41 prod-файл** без `Math.random`/TODO/FIXME/NotImplementedError (29 TS движка включая `index.ts`/`poses.ts` + 9 `Biomechanics*.tsx` + `thermal-native.ts` + 2 build-скрипта; `open-anatomy-map.ts` и `BiomechanicsVideoOverlay.ts` в фильтр guard не входят, но проверены вручную — запрещённых паттернов нет), 32 упражнения, ≥107 пучков, ≥35 костей, ≥107 `muscle_*`, ≥35 суставов скина, 109 PBR-материалов, 0 primitive, `equip_barbell` |
| Типизация | `npm run type-check` = `tsgo --noEmit` — зелёный; `npm run type-check:tests` (`tsgo -p tsconfig.tests.json`) — наши биомеха-файлы чистые, общий прогон exit 1 из-за чужих arm-WIP тестов (`arm-variants.test.ts`, `arm-top-tier-residuals-2026-12-26.test.tsx`) |
| Ревью и прогон после итерации 6 | read-only reviewer: **P0 нет**, 2 P1 + 2 P2 + P3 — все P1/P2 и существенные P3 исправлены; независимый verifier: PASS по коду/тестам/guard/Vite build при первичной волне, расхождения доков исправлены. После итерации 6: `test:biomechanics` 218 passed, `type-check` exit 0, `verify:biomechanics` OK (41 prod), `verify:apk-design` OK, `npx prettier --check` OK (81 файл), `npm run build` exit 0 (`✓ built in 1m 12s`, PWA 353 entries); `type-check:tests` — только чужие arm-ошибки |

## 1. Стек и платформа

- React 18 + TypeScript 6 + Vite 6 + Capacitor 8 (Android WebView / iOS), PWA; проверки — `tsgo` и Rust
  CLI `tools/he-verify` (Node-обёртки `scripts/he-verify.mjs`), генераторы ассетов — Node.
- 3D: Three.js 0.160.1 (WebGL2, PBR, `GLTFLoader` + `MeshoptDecoder`, `OrbitControls`,
  `RoomEnvironment`/PMREM, ACESFilmic).
- CV/поза: `@mediapipe/tasks-vision` 1.0.1, локальные `public/mediapipe/pose_landmarker_lite.task` + WASM;
  один `PoseLandmarker` в `runningMode: 'VIDEO'`; для кадров/фото — `detectForVideo(canvas, nextPoseTimestampMs())`
  (фикс: раньше вызывался `detect()` в VIDEO-режиме и падал).
- R1: 0 Python-файлов; R2: offline-first (видео/фото не покидают устройство, сеть — только опциональный
  `sync.ts`); R3: детерминизм (без `Math.random`/`Date.now` в пути кадра/движка), без заглушек; R5: тело —
  только риггированный/реальный `.glb`, без primitive-мешей.
- **Один WebGL-контекст на экран:** режимы `sim` (HQ / Кинематика / Упражнение) и вкладки `sim`/`anatomy`
  взаимоисключающие; старый компонент unmount → `dispose()`; Split-Screen 3D живёт только в `video`.

## 2. Архитектура

### 2.1 Ядро `src/engines/biomechanics/` (29 prod TS)

| Слой | Файлы |
| --- | --- |
| Контракты/антропометрия | `types.ts` (`JointKey` = 35 `FullBodyJointKey`, `LEGACY_JOINT_KEYS` 7), `anthropometry.ts`, `filters.ts`, `dtw.ts` |
| Каталог/мышцы | `exercises.ts` (32, валидация, Custom Builder, OTA), `muscles.ts` (`MUSCLE_CATALOG` 34, PCSA/MA/FL, `heatmapColor`) |
| Кинематика/ОД | `kinematics.ts` (33 точки, IK, ROM clamp, кватернионы/SLERP, ретаргетинг), `inverse-dynamics.ts`, `simulator.ts` |
| Полное тело/позы | `full-body.ts` (`FULL_BODY_*`, `evaluateFullBodyCurve`, `validateFullBodyMotionSpec`, `simulateFullBodyMotion/Curve`), `poses.ts` (`PoseFrameSize` — аспект-коррекция углов по `{width,height}`/`{aspect}`, дефолт 1:1; `angleDeg`, `evaluateBodybuildingPose`, `POSE_DEFINITIONS`, `BODYBUILDING_POSES_SOURCE_NOTE`) |
| Оценка/оптимизация | `scoring.ts`, `vbt.ts`, `disciplines.ts`, `whatif.ts`, `safe-zone.ts`, `archetype.ts`, `matchmaker.ts`, `closed-loop.ts` |
| CV/видео | `cv-bar-tracker.ts`, `cv-pipeline.ts`, `live.ts`, `video-capture.ts`, `synthetic-tracks.ts` (+ `src/engines/cv/pose-engine.ts` и др.) |
| Хранение/экспорт | `store.ts`, `sync.ts`, `export.ts`, `glb.ts`, `index.ts` (реэкспорт, включая `poses`) |

### 2.2 UI `src/ui/screens/TrainingScreen_parts/`

| Компонент | Назначение |
| --- | --- |
| `BiomechanicsLabHub.tsx` | 7 секций (`sim, video, poses, anatomy, diary, optimize, match`), дисциплины ББ/ПЛ/ТА, `simMode: fullbody|exercise`, immersive, каталог 32, «Точки настройки», дневник/Closed-Loop, What-If/Safe Zone, матчмейкер/2-фото скан; таймер фазы только при `section === 'sim'`; `changeSimMode` сбрасывает `immersive` и вызывает `exitNativeFullscreen()`; 2-фото скан — `loadImageWithTimeout` 10 с + `AbortSignal` + `mountedRef`/`photoScanSeqRef` + очистка objectURL; `runWhatIf` чистит прежний таймер; file-input сбрасывает `value` (итерация 6) |
| `BiomechanicsMotionSim.tsx` + `.css` | Motion Studio: 5 табов, HQ-сцена по умолчанию (`motion-stage data-scene="webgl-hq"`) ↔ «Кинематика» (`webgl-3d`, синтетический риг) ↔ SVG-фолбэк (`svg-fallback`); тумблеры Метки/Тяга/ЦМ/Сетка, ракурсы 3/4/Сбоку/Спереди, зум/Fit; инспектор (выбранный пучок, фаза/сустав, 31 карточка, таблица 20 строк, SVG-график, методика), значение/бар `tensionNorm` окрашены по `tensionNorm`, комбобокс кривых без `<select>`, таймлайн 0–100% (6 фаз, Play/Pause/±1%, скорости, reduced-motion), футер-дисклеймер |
| `BiomechanicsOpenAnatomy3D.tsx` + `.css` | Three.js-вьюер HQ-анатомии: `open-anatomy-{male,female}.glb`, MeshoptDecoder, flesh+Heatmap по 41 группе, amber-выбор, слои (кожа/скелет/мышцы/органы/сосуды/нервы), raycast-выбор, подписи, OrbitControls/зум/ракурсы, ПЦМ через `comToOpenAnatomyPosition` (без зеркалирования по X), сетка, пауза rAF, полный dispose, fallback `open-anatomy-fallback`; target сбрасывается только при смене ракурса/Fit (`resetDir`), pan сохраняется |
| `BiomechanicsFullBody3D.tsx` | Синтетический риггированный 3D полного тела (35 костей/107 мышц) — только опциональный режим «Кинематика» в Motion Studio (поза из `FullBodyFrame`, heatmap/векторы/ЦМ, raycast) |
| `BiomechanicsAnatomyPanel.tsx` + `.css` | Вкладка «Анатомия»: пол M/F, слои, сцена HQ, русский список 41 мышцы, карточка, выбор, атрибуция, дисклеймер; `chooseSex` без setState в updater, сброс `readyInfo`/`unavailableReason`, `key={sex}` пересоздаёт сцену, чип «статичная поза», честный fallback-текст, русские категории (`anatomyCategoryRu`) |
| `BiomechanicsPosesPanel.tsx` + `.css` | Вкладка «Позы · бодибилдинг»: фото/камера/демо, сцена canvas+SVG-скелет+подписи углов, инспектор (позa, вердикт, критерии, таблица углов, подсказки), русский UI; аспект-коррекция по реальным `videoWidth/Height` и `naturalWidth/Height`; защита запуска камеры от гонок (`cameraStartingRef`/`cameraSessionRef`/`activeRef`), честные подсказки при `valueDeg === null` |
| `BiomechanicsVideoPanel.tsx` + `BiomechanicsVideoStage.tsx` + `BiomechanicsVideoStudio.css` | Видео-студия: сцена, таймлайн, инспектор 5 табов, демо, ручные правки, экспорт/burn-in, Side+Front, Live VBT; при `active=false` отмена анализа файла/второй проекции и burn-in (`abortRef`/`frontAbortRef`/`burnAbortRef`, поздние промисы игнорируются, objectURL сохраняются); `jumpToDefect` с `frames[0].tMs` и подписью «+{мс} мс от начала разбора»; очистка `AudioContext`/`srcObject` при отказе live-камеры; сброс `input.value`; защита гонки burn-in |
| `BiomechanicsVideoOverlay.ts` | Чистый рендер оверлея: `drawPoseOverlay` (14 пар, 2 слоя, lineWidth 4–6 px, cyan `#38bdf8`/amber `#f5b942`, тёмные капсулы углов, ось/гриф/траектория/пол/статус, заглушка без позы), `computeOverlayAngles`, `containFitRect`; live-canvas 960×540; burn-in 960×540 30 FPS |
| `Biomechanics3DView.tsx` | 3D-симулятор 32 упражнений (PBR/слои/Heatmap/raycast/силы/GRF/Ghost/камеры), HUD/`selectedBundleId`, blueprint-fallback |
| `BiomechanicsVideoPanel.tsx` | Split-Screen 3D через `Biomechanics3DView` — монтируется только на активном табе `scene3d` секции `video` (итерация 6) |

### 2.3 Данные и ассеты

- `src/data/biomechanics/`: `exercises.json` (32), `full-body-joints.json` (35/65 DOF), `full-body-muscles.json`
  (107), `anatomy-rig-manifest.json`, `motion-sim/straight-punch.spec.json`, `open-anatomy-catalog.json` (147),
  `open-anatomy-map.ts` (русские подписи/категории (`ANATOMY_CATEGORY_LABELS_RU`, `anatomyCategoryRu`), маппинг групп
  с `shoulder: []`, ЦМ `comToOpenAnatomyPosition`, хелперы активации и выбора).
- `public/models/`: `anatomy_athlete.glb` 2.44 МБ, `equipment_atlas.glb` 0.04 МБ,
  `open-anatomy-male.glb` 7.61 МБ, `open-anatomy-female.glb` 8.13 МБ, `OPEN_ANATOMY_ATTRIBUTION.md`.
- `public/biomechanics/`: `exercises.json`, `anatomy_rig_manifest.json`, `poses/demo_double_biceps.jpg`
  (1280×778, 124 КБ, демо-кадр из референса).
- Генераторы: `scripts/build-biomechanics-assets.mjs`, `scripts/build-biomechanics-exercises.mjs`;
  guard — Rust `tools/he-verify` (`npm run verify:biomechanics`).
- **Общие фитнес-ролики (`workout-free` и т.п.) не подключаются** (решение пользователя); видео в
  биомеханике — CV-разбор собственного/синтетического движения. Появившиеся в `public/exercise-media`
  ассеты — чужая параллельная сессия, к модулю биомеханики не относятся.

## 3. Интеграция в «Интеллектуальные тренировки»

- Вход: `biomechanics_lab` / deep-link `biomechanics`, lazy-вкладка в `TrainingScreen.tsx`, инструмент в
  `PlannerToolsPanel.tsx`.
- `sim`: переключатель режимов «Полное тело · Motion Studio» / «Упражнение · 3D-симулятор»; в Motion Studio —
  «HD Анатомия» (по умолчанию) / «Кинематика»; один активный WebGL-контекст; каталог 32 и настройки доступны
  в обоих режимах; таймер фазы тикает только при `section === 'sim'`; `changeSimMode` сбрасывает `immersive` и
  вызывает `exitNativeFullscreen()` (итерация 6).
- `video`: `BiomechanicsVideoPanel` смонтирован постоянно (`display:none` вне секции), `active=false` ставит видео
  на паузу, останавливает live/RAF и burn-in, отменяет текущий анализ файла/второй проекции (`abortRef`/
  `frontAbortRef`/`burnAbortRef`, сброс `busy/progress/status`, поздние промисы игнорируются); objectURL сохраняются
  для возврата; `Biomechanics3DView` (Split-Screen 3D) монтируется только на активном табе `scene3d`;
  `jumpToDefect` учитывает `frames[0].tMs`; file-input сбрасывает `value`.
- `poses`: монтируется только при активной секции; камера/трек останавливаются на unmount; запуск камеры защищён
  от гонок (`cameraStartingRef`/`cameraSessionRef`/`activeRef` — guard до `await getUserMedia`, остановка устаревших
  потоков, инвалидация при фото/демо/повторе/скрытии/unmount); углы считаются с реальным аспектом кадра
  (`PoseFrameSize`, панель передаёт `videoWidth/Height`/`naturalWidth/Height`); фото не покидает устройство.
- `anatomy`: монтируется только при активной секции; один HQ GLB на выбранный пол; `key={sex}` пересоздаёт сцену
  и сбрасывает статусы; dispose при смене/уходе; target OrbitControls сбрасывается только при смене ракурса/Fit
  (`resetDir`), pan сохраняется; ЦМ — `comToOpenAnatomyPosition`.
- `diary`/`optimize`/`match`: Closed-Loop, What-If (`runWhatIf` очищает прежний таймер), Safe Zone/Rehab, матчмейкер
  34 пучков, 2-фото скан (MediaPipe Pose локально, `detectForVideo`; `loadImageWithTimeout` 10 с + `AbortSignal` +
  `mountedRef`/`photoScanSeqRef` + очистка objectURL; file-input сбрасывает `value`).

## 4. Соответствие ТЗ и что реально работает

| Раздел ТЗ | Реализация | Ограничения (честно) |
| --- | --- | --- |
| §3 Интерактивный 3D-симулятор | 32 упражнения, 3D-PBR, слои, Heatmap, raycast, силы/GRF, траектория, Ghost, камеры, What-If, Custom Builder | Модель упражнений — 2D-сагиттальная; полное тело — отдельный слой |
| §4 3D-риг/мышцы | HQ Open Anatomy 3D (147 структур, 41 группа мышц, слои, heatmap групп, выбор, пол M/F) как основной визуал; `anatomy_athlete.glb` 35/107 — для анимации (Кинематика/Упражнение) | HQ-модель статична (анатомическая поза, без рига/анимации); Heatmap в HQ групповой (41 vs 107 пучков, часть proposed-групп без меша); ~1.03M треуг. — FPS/RAM на GPU/Android не измерялись |
| §5 «Моё видео»/CV | Импорт MP4/MOV, MediaPipe 33 точки/world_landmarks, калибровка, гибридный трекер, PTS/VFR, One Euro/SG, окклюзия, Subject Lock, Smart Set, VBT, дефекты, CoP, L/R, Split-Screen 3D, Side+Front, Live VBT/ThermalGuard/голос, burn-in с чётким оверлеем, экспорт | Реальные MP4/MOV и live-камера проверены в Chrome (fake-camera/локальный mp4), но не на физическом Android-устройстве; демо-треки синтетические («не реальное видео») |
| §6 Математическое ядро | Winter/de Leva, Top-Down Newton–Euler, PCSA/MA/FL-активация, оценка 0–100/грейд/компоненты | Полная ОД для 35 суставов не реализована; `full-body.ts` — кинематика + норм. оценка 0..1 (не Ньютоны) |
| §7 Доп. функции | VBT, дефекты/таймлайн, What-If, Safe Zone/Rehab, дневник, Closed-Loop, Golden Reference, экспорт, 2-фото скан, матчмейкер, Live VBT | Реальные замеры на устройстве открыты; 1ПМ — только при данных |
| §8 Offline/данные | localStorage/IndexedDB, store/sync/export, бэкап с валидацией/откатом, ≤30 КБ метаданных, видео не выгружается | Синхронизация выключена по умолчанию |
| §9 План/приёмка | 13 тест-файлов/218 тестов, guard 41 prod-файл, валидатор спек, tsgo main, `npm run build`/Vite build, визуальный QA 390×844/1440×900 (итерации 4–5), read-only ревью + итерация 6 | `type-check:tests` — 3 чужие ошибки в arm-тестах (не наши файлы); `npm run build` exit 0 после итерации 6 (`✓ built in 1m 12s`, PWA 353 entries); браузерный QA после итерации 6 не перезапускался; 3 JSON в `src/data/biomechanics/` не форматируются Prettier (генерируемые/каталожные) |
| Реф. «Позы» (25–26.12) | Вкладка «Позы»: MediaPipe Pose, «Двойной бицепс спереди» (60–110°/≥140° — ориентиры прототипа; симметрия ≤15° — помеченная эвристика), «Свободная поза» без вердикта, демо-кадр, русский UI, дисклеймер; аспект-коррекция углов (`PoseFrameSize`) и защита запуска камеры от гонок (итерация 6) | Одна поза с порогами из референса; остальные позы — P1; 2D-точки чувствительны к ракурсу; не судейская оценка |
| Аудит референсов | `docs/BIOMECHANICS-REFERENCES-QUALITY-AUDIT-2026-12-25.md`: DeekWeb — Dart HTTP-клиент (не видео); BODYBUILDING-POSES-DETECTION — прототип (double biceps); workout-free отклонён | Если пользователь имел в виду другой репозиторий вместо DeekWeb — нужна корректная ссылка |

## 5. Остаточный план (не сделано)

### Закрыто в итерации 6 (26.12.2026)
- **P1 «Позы»:** аспект-коррекция углов (`PoseFrameSize` — 3-й опциональный аргумент `evaluateBodybuildingPose`/`angleDeg`, `{width,height}` | `{aspect}`, дефолт 1:1; панель передаёт реальные `videoWidth/Height`/`naturalWidth/Height`) и гонка запуска камеры (`cameraStartingRef`/`cameraSessionRef`/`activeRef`); честные подсказки при `valueDeg === null`.
- **P2 «Видео-студия»:** отмена анализа файла/второй проекции и burn-in при `active=false` (`abortRef`/`frontAbortRef`/`burnAbortRef`, сброс `busy/progress/status`, поздние промисы игнорируются, objectURL сохраняются); ленивый Split-Screen 3D (только `activeTab === 'scene3d'`); `jumpToDefect` с `frames[0].tMs` и подписью «+{мс} мс от начала разбора»; очистка `AudioContext`/`srcObject` при отказе live-камеры; сброс `input.value`; защита гонки burn-in.
- **P3 Open Anatomy / «Анатомия»:** ЦМ через `comToOpenAnatomyPosition` (`open = (−z, y, x)`, без зеркалирования); `shoulder: []` (не смешивается с `deltoids`); `ANATOMY_CATEGORY_LABELS_RU`/`anatomyCategoryRu()`; `chooseSex` без setState в updater, сброс `readyInfo`/`unavailableReason`, `key={sex}`, чип «статичная поза», честный fallback-текст; pan сохраняется (target сбрасывается только при смене ракурса/Fit, `resetDir`).
- **P3 Motion Studio / Hub:** окраска значения/бара `tensionNorm` по `tensionNorm`; таймер фазы только при `section === 'sim'`; `changeSimMode` сбрасывает `immersive` и вызывает `exitNativeFullscreen()`; 2-фото скан — `loadImageWithTimeout` 10 с + `AbortSignal` + `mountedRef`/`photoScanSeqRef` + очистка objectURL; `runWhatIf` чистит таймер; file-input сбрасывает `value`.
- Синхронизированы устаревшие тезисы (`BIOMECHANICS-AGENT-SKILLS-MAP` §6, аудит референсов, комментарии MotionSim/FullBody3D); guard-состав (41 prod-файл) и внешние блокеры сохранены.

### Остаётся (P1 — качество и полнота)
1. **Динамика полного тела**: живая анимация HQ-анатомии (риг/LBS/шейдеры) или связка HQ-модель ↔ поза (сейчас HQ статична; фазы
   меняют Heatmap/выбор, а движение показывается в режиме «Кинематика» на процедурном риге 35/107);
   улучшение рига/HD-модели с сохранением бюджета APK.
2. **Полная физика**: обратная динамика/GRF для новых суставов (или явно нормированная модель с
   источниками), moment arms/ROM/PCSA для proposed-пучков (OpenSim/BIOMECH/PubMed); больше групп в
   маппинге Heatmap (41 → 107).
3. **Позы**: добавить классические позы (двойной бицепс сзади, боковая грудь, трицепс сбоку, широчайшие
   спереди/сзади, пресс и бедро, самая мускулистая) с калиброванными ориентирами; видео-кадр; история/экспорт.
4. **Устройство и реальные видео**: APK-пересборка с HQ-анатомией и проверка на физическом Android (камера/ThermalGuard/голос/30 FPS, burn-in, FPS/RAM ~1.03M треуг., жесты/шрифты WebView); полный двухпроекционный импорт реальных MP4/MOV и 2-фото скан на устройстве (в Chrome QA проверен локальный mp4).
5. **Скоринг/Rehab/Closed-Loop полного тела**, RU/EN (i18n полного тела), библиотека MovementSimSpec (удар, бросок, походка…).
6. **Производительность**: замер FPS/RAM HQ-модели (1.03M треуг.) и рига на физическом GPU/Android, LOD.
7. **Инфраструктура**: дождаться/исправить чужие arm-WIP тесты (`type-check:tests`);
   `npm run build` exit 0 после итерации 6; расширить guard на `open-anatomy-map.ts`/`BiomechanicsVideoOverlay.ts` и проверку open-anatomy GLB (размер/наличие).

### P2 — по запросу
- Внешние интеграции/импорт, MCP, расширенная аналитика; **без** generic-фитнес-видео и без Python-сервисов.

## 6. Проверки (актуальные команды/статусы)

```bash
npm run type-check                 # tsgo --noEmit → exit 0
npm run type-check:tests           # tsgo -p tsconfig.tests.json → exit 1: 3 чужие arm-WIP ошибки; наши файлы — 0 ошибок
npm run test:biomechanics          # 13 файлов / 218 тестов → passed (218)
npm run verify:biomechanics        # Rust he-verify: 41 prod-файл, 0 Python, 32 упр., риг 35/107, GLB OK → exit 0
npm run verify:apk-design          # exit 0
npm run build                      # exit 0 после итерации 6 (✓ built in 1m 12s; PWA v1.0.3 precache 353 entries, 94533.50 KiB; sync OK; ранее verifier 3m10s)
node --max-old-space-size=8192 ./node_modules/vite/bin/vite.js build   # exit 0 (dist/PWA собраны)
node scripts/build-biomechanics-assets.mjs   # manifest 35/107; GLB 2.44/0.04 МБ
node .opencode/skills/biomechanics-motion-sim/scripts/validate-motion-spec.mjs src/data/biomechanics/motion-sim/straight-punch.spec.json  # OK (FULL_BODY 8/8, 6 фаз, 20 суставов/DOF, 31 мышц)
npx prettier --check <81 файл: движок/UI/тесты/скрипты/навыки/package.json; docs/ исключён .prettierignore>  # All matched files use Prettier code style!
```

Повторный прогон после итерации 6 (26.12.2026): `test:biomechanics` 218 passed, `type-check` exit 0,
`verify:biomechanics` OK (41 prod), `verify:apk-design` OK, Prettier OK, `npm run build` exit 0;
`type-check:tests` — только чужие arm-ошибки. Браузерный визуальный QA (ниже) выполнялся в итерациях 4–5;
после правок итерации 6 не перезапускался (правки покрыты jsdom-тестами 218).

Визуальный QA (Chrome, WebGL2/SwiftShader; итерации 4–5; скриншоты в `%TEMP%`):
- `biomech-oan-qa` (1440×900 / 390×844): HQ-сцена грузится (не fallback), 128 мешей/1.03M треуг., фазы
  0→75% меняют Heatmap/выбранный пучок, выбор из списка и raycast, ракурсы/зум, переключение на
  «Кинематику», вкладка «Анатомия» (M/F, слои, 41 мышца), overflow 0.
- `biomech-camera-qa` (fake-camera Chrome): live-canvas 960×540, чёткие линии/подписи, честная заглушка
  без позы; burn-in синтетического демо — video/webm 540 КБ / 4.02 с / 960×540 / 30 FPS с оверлеем;
  burn-in реального mp4 — кадр+скелет/углы; overflow 0.
- `biomech-final-qa`: 390×844/1440×900 — 3D-сцена, видео-студия, «Позы» (демо → 33 точки → вердикт),
  темы dark/light/amoled, overflow 0.
- Ранние `biomech-video-qa`/`biomech-3d-qa2` — видео-студия и риггированная сцена (кинематика).

## 7. Открытые вопросы/риски

1. `DeekFit/DeekWeb` — не источник видео упражнений (Dart HTTP-клиент, 0 фитнес-контента); если имелся в виду
   другой репозиторий — нужна ссылка.
2. HQ-анатомия статична и без рига; динамика — в «Кинематике» на процедурном риге. Нужен следующий шаг для
   единого живого HQ-визуала (риг/LBS/шейдеры или морф-анимация).
3. 1.03M треугольников: реальный FPS/RAM на физическом GPU/Android не проверялись.
4. Полная физика 35 суставов не реализована; `full-body.ts` — кинематика+норм. оценка.
5. `npm run build` — exit 0 после итерации 6 (`✓ built in 1m 12s`, PWA 353 entries); `type-check:tests` — только
   чужие arm-WIP ошибки (наши файлы чисты). Prettier — 81 файл OK (движок/UI/тесты/скрипты/навыки/`package.json`;
   `docs/` исключён `.prettierignore` — стиль доков отдельно не проверялся);
   3 сгенерированных/каталожных JSON в `src/data/biomechanics/` не форматируются.
6. Реальная камера/ThermalGuard/голос/30 FPS на Android-устройстве не проверялись (fake-camera + unit).
7. Тесты jsdom не покрывают WebGL/MediaPipe — обязателен браузерный QA при изменениях 3D/видео/поз.
8. После итерации 6 браузерный визуальный QA не перезапускался — при следующей браузерной проверке повторить
   «Позы» (неквадратный кадр/камера), видео-студию (скрытие вкладки, `jumpToDefect`, Split-Screen 3D), «Анатомию»
   (ЦМ/категории/pan), Hub (2-фото скан).

## 8. Связанные документы

- `docs/biomechanics-execution-report.md` — отчёт о выполнении и фактических прогонах.
- `docs/BIOMECHANICS-AGENT-SKILLS-MAP-2026-12-25.md` — карта навыков агентов и пробелов.
- `docs/BIOMECHANICS-REFERENCES-QUALITY-AUDIT-2026-12-25.md` — аудит DeekWeb и BODYBUILDING-POSES-DETECTION.
- `.opencode/skills/biomechanics-*`, `.opencode/skills/body-map` — 12 профильных навыков `biomechanics-*` + `body-map` (всего 13).
