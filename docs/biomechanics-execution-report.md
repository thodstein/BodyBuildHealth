# Biomechanics Lab — отчёт о выполнении ТЗ (BodyBuildHealth, 26.12.2026, итерация 6)

> Актуальный статус и остаточный план: `docs/biomechanics_integration_plan.md`. История итераций 2–3
> сохранена ниже; новые результаты — в разделах «Итерации 4–5» и «Итерация 6 — исправления по ревью»
> и обновлённых таблицах.

## 1. Что сделано

### Стек и архитектура
- Новый инструмент в «Интеллектуальных тренировках»: **🧬 Биомеханика · пучки мышц · видеоанализ** (`BiomechanicsLabHub.tsx`, `Biomechanics3DView.tsx`, `BiomechanicsVideoPanel.tsx`).
- Стек: Vite 6 + React 18 + TypeScript + Capacitor 8 (Android WebView); 3D — **Three.js 0.160.1** (WebGL2, PBR, `GLTFLoader`, `OrbitControls`, `RoomEnvironment`/PMREM); CV — **@mediapipe/tasks-vision 1.0.1** on-device (WASM/GPU), без сети.
- R1: **0 Python-файлов** в репозитории (удалены tracked `mdss-api/*.py` и временный `scripts/_grep.py`); генераторы и проверки — Node.js/TypeScript.
- R2: Offline-First; синхронизация строго опциональная (по умолчанию выключена), при офлайне/выключенном тумблере сеть не инициализируется.
- R3/R5: без заглушек, `Math.random()`, процедурных примитивов тела и фейковой физики; тело/мышцы — только риггированный `.glb` PBR; движок — детерминированные модели (антропометрия Winter/de Leva, One Euro, Savitzky–Golay, Top-Down Newton–Euler, 34 мышечных пучка, 32 упражнения, **слой полного тела: 35 суставов/65 DOF, 107 пучков**).

### Ядро `src/engines/biomechanics/` (29 production TS-файлов, включая barrel `index.ts`)
- `types.ts` (`JointKey` = 35 `FullBodyJointKey`, `LEGACY_JOINT_KEYS` = 7 legacy, `LegacyJointKey`), `anthropometry.ts`, `filters.ts`, `dtw.ts`, `kinematics.ts` (33 точки MediaPipe, проекция на сагиттальную плоскость, Two-Bone IK, ROM clamping, SLERP-ретаргетинг, IK-решатель приседа), `inverse-dynamics.ts` (L4–L5 compression/shear, PFJ, bar whip, cable/lever), `muscles.ts` (34 пучка, PCSA/MA/FL, geometry modifiers, Heatmap), `exercises.ts` (32 упражнения, валидация, Custom Builder, слияние OTA/сохранённых версий), `simulator.ts`, `scoring.ts`, `vbt.ts`, `disciplines.ts` (BB/PL/WL, SMH, LVP, судья ПЛ, фазы ТА), `whatif.ts`, `safe-zone.ts`, `archetype.ts`, `matchmaker.ts`, `closed-loop.ts`.
- **`full-body.ts`** — детерминированный слой полного тела: `FULL_BODY_REGIONS/JOINTS/MUSCLES/JOINT_IDS/MUSCLE_IDS`, `getFullBodyCatalogStats`, `evaluateFullBodyCurve` (start/bottom/end + `keys[]`, clamp 0..100), `validateFullBodyMotionSpec` (схема, `pullOnly`, фазы 0..100, `FULL_BODY` 8/8 регионов + суставы в каждом регионе, `engineExtensions`, PULL/NONNEGATIVE, диапазоны/конечность кривых, `timeline`/`assumptions`), `simulateFullBodyMotion`, `simulateFullBodyCurve`; на кадр — 35 уникальных суставов (заявленные + нулевые `specified:false`), все 107 пучков (незаявленные `idle`/0), ЦМ, контакты, `modelNote`; только `PULL` (tension/activation ∈ [0,1]); existing — через `MUSCLE_CATALOG`, proposed — явно помеченная «нормированная модельная оценка» (не Ньютоны). Каталоги — `src/data/biomechanics/full-body-{joints,muscles}.json` (35/8/107, копии эталонов навыка). Re-export в `index.ts`.
- CV: `cv-bar-tracker.ts` (Hough, Lucas–Kanade, ZNCC-шаблон, Kalman 2D, wrist fallback), `cv-pipeline.ts` (PTS/VFR, One Euro, occlusion reconstruction, Subject Lock, Smart Set Detector, VBT, обратная динамика, активация, дефекты, CoP, L/R, CSV-телеметрия, Safe Zone по видео), `live.ts` (Thermal Guard 30→20 FPS, live VBT, аудио/голос, `analyzeDualProjection`), `video-capture.ts`, `synthetic-tracks.ts`.
- Хранение/экспорт/сеть: `store.ts` (localStorage-таблицы, Golden Reference, дневник, closed-loop, backup/restore с валидацией), `sync.ts` (манифест, SHA-256 OTA с откатом, отправка метаданных ≤30 КБ в UTF-8 байтах), `export.ts` (CSV/JSON/SVG/PDF с реальными размерами JPEG/burn-in/сравнение), `glb.ts` (валидатор GLB + проверка бинарной раскладки).

### 3D-ассеты и манифест
- `public/models/anatomy_athlete.glb` — **2.44 МБ** (2 560 240 байт), **109 sub-mesh** (кожа, скелет, **107 `muscle_*`**), 1 skin / **35 костей** (17 прежних Humanoid + 18 новых: `Pelvis`, `Jaw`, `Left/RightClavicle`, `Left/RightScapula`, `Left/RightFootArch`, `Left/RightToe`, `Left/RightThumb1`, `Left/RightThumb2`, `Left/RightFingers1`, `Left/RightFingers2`), 109 PBR-материалов (у всех `normalTexture`), 3 встроенные PNG-текстуры (волокна/кожа/кость), **0 процедурных примитивов**; локальные трансляции костей и inverse bind matrices согласованы в bind-позе; зеркальные половины парных мышц привязаны к костям своей стороны; сырые байты TypedArray и `bufferView.byteLength` корректны.
- `scripts/build-biomechanics-assets.mjs` читает 107 пучков из `full-body-muscles.json`; 34 existing сохраняют прежние лофты, 73 proposed — параметрические loft-приближения по регионам (не анатомически точные формы; без выдуманных PCSA/плеч/ROM).
- `public/models/equipment_atlas.glb` — 0.04 МБ (5 мешей, включая `equip_barbell`, который позиционируется по грифу в 3D).
- `public/biomechanics/anatomy_rig_manifest.json` + копия в `src/data` (35 костей, 107 пучков, `mediapipeMapping` 33), каталог `exercises.json` (32 упражнения) в `src/data` и `public`, `src/data/biomechanics/motion-sim/straight-punch.spec.json`.
- Валидация: собственный `validateAnatomyGlb`/`validateRigManifest`/`validateGlbBufferLayout`, усиленный guard (`≥107` пучков, `≥35` костей, `≥107` `muscle_*`, `≥35` суставов скина, все имена манифеста есть в GLB) и фактический парсинг three.js `GLTFLoader` (109 skinned-мешей анатомии, 5 мешей инвентаря); тест `full-body-rig.test.ts` (4 теста).

### UI и интеграция
- `BiomechanicsLabHub.tsx`: 5 секций на итерации 3 (3D-симулятор, Моё видео, Дневник/Closed-Loop/Sync, What-If · Safe Zone, Матчмейкер · Архетип; в итерациях 4–5 добавлены «Позы» и «Анатомия» — всего 7 секций), Immersive-режим с safe-area и очисткой fullscreen, 2-фото скан пропорций (aspect-corrected + world_landmarks), каталог 32 упражнений, Custom Builder, экспорт каталога.
- `Biomechanics3DView.tsx`: PBR `.glb`, Heatmap пучков, слои кожа/поверхностные/глубокие/скелет, Raycast-выбор пучка, векторы сил/GRF/плечи, траектория, Ghost Overlay, пресеты камеры, FPS-бейдж, пауза рендера для скрытых секций, освобождение GPU-ресурсов (геометрии/материалы/текстуры/PMREM/контекст). В итерации 3: `RIG_PARENTS` расширен на 35 костей, `DEEP_BUNDLES` — 60 глубоких пучков из 107, опциональный проп `fullBodyFrame` переопределяет Heatmap по `bundleId` (из Hub пока не передаётся); поза/силы по-прежнему из legacy `SimulationFrame`.
- **`BiomechanicsMotionSim.tsx`** (итерация 3, встроен в `BiomechanicsLabHub` в `section === 'sim'`): полное тело по `straight-punch.spec.json` (`simulateFullBodyCurve`, шаг 1% → 101 кадр), таймлайн 0–100%, Play/Pause/±1%/скорость 0.25/0.5/1, кнопки 6 фаз, `prefers-reduced-motion` (без автоплея), HUD фазы/времени, счётчики 35/107/8 и `engineSupport` (7/13), 2D-SVG проекция кинематической цепи + линии тяги insertion→origin + ЦМ, таблица углов каждого заявленного сустава/DOF (LEFT/RIGHT объединены), 31 карточка заявленного пучка (активация%, tensionNorm, режим, source, PULL), `modelNote` и дисклеймер «не диагноз»; токены `var(--...)`, 44px, ARIA, `data-testid`s. 5 секций и каталог 32 не менялись.
- `BiomechanicsVideoPanel.tsx`: импорт MP4/MOV с on-device pose sampler (`world_landmarks`) и fallback pose-engine, демо-треки, Split-Screen 3D по кватернионам ретаргетинга, Live VBT (getUserMedia + Thermal Guard + beeps/голос), ручные правки тренера (накопляемые дельты), вторая фронтальная проекция, Safe Zone-блок, экспорт CSV/JSON/SVG/PDF/PNG/burn-in, сохранение в дневник.
- Интеграция минимальным диффом: `PlannerToolsPanel.tsx` (ПЛ+ББ), `shared.ts`, `nav.ts`, `TrainingScreen.tsx` (lazy, deep-link `biomechanics`/`biomechanics_lab`), `TrainingIntelligenceDashboard.tsx`.
- Native: `ThermalGuardPlugin.java` (`PowerManager.getCurrentThermalStatus`, API 29+) зарегистрирован в `MainActivity.java`; мост `src/core/thermal-native.ts`.

### Итерация 2 — исправления по ревью и проверке APK
- **GLB (критично)**: исправлен `Buffer.from(TypedArray)` (копировал поэлементно, портил сырые данные и длины `bufferView`); `byteLength` в байтах; node-трансляции костей сделаны локальными (bind-поза согласована с IBM); зеркальные половины мышц получают `Left*`/`Right*` по стороне; добавлены `validateGlbBufferLayout`, проверки bind-позы и привязки сторон в тестах.
- **CV/ретаргетинг**: `projectToSagittalPlane` использует глобальную вертикаль (не ось туловища) — восстановлен наклон корпуса (Butt Wink/Good Morning); `modelLandmarksFromWorld` строит базис тела из world_landmarks (фронтальные/диагональные видео без поворота на 90°); определение ракурса по первому валидному кадру; world-углы не перетирают окклюзионные/ручные кадры; ручные правки грифа накапливаются как дельты; ретаргетинг учитывает `coords: 'MODEL'|'MEDIAPIPE_WORLD'`, корректные restDir и ROM-clamp.
- **Скоринг/дисциплины**: во фронтальной плоскости ROM-компонент исключается из итогового балла (перенормировка весов) и не обнуляется; заполняется пофреймовая асимметрия L/R; исправлен детектор `DOUBLE_MOVEMENT` в судье ПЛ; проверка отрыва пяток в приседе ПЛ; команды приседа Squat/Rack без Down.
- **What-If/Safe Zone/симулятор**: кандидаты положения грифа берутся из `what_if_knobs.bar_position` (front_squat → только FRONT); явный `barPosition` перекрывает slug-дефолт; учитывается `pulleyOriginCm`; мобильность (дорсифлексия/каблук) ограничивает достижимую глубину в позе; Safe Zone получил флаги вальгуса/подъёма пятки по CV-телеметрии и отображается в видео-панели; подписанный L/R loadSplit только во фронтальной плоскости; принт «наклон таза/бедра» и округление каблука.
- **Хранилище/сеть/экспорт**: реальные `normLength` пучков в телеметрии → SMH и угловая амплитуда повтора из углов; сжатие/лимит `pose_track_json` (≤720 точек/≤96 КБ); upsert mobility/rehab без предварительной записи; валидация и атомарный откат `importBiomechBackup`/OTA; UTF-8 байтовый лимит 30 КБ; каталог применяет сохранённые/OTA-версии конфигураций; реальные размеры JPEG в PDF; метод оценки 1ПМ (`LVP`/`VELOCITY_SINGLE`) в VBT и результате CV.
- **UI/надёжность**: 3D-вью освобождает ресурсы и ставится на паузу; `equip_barbell` виден и следует за штангой; ассеты через `BASE_URL`; burn-in очищает rAF/дорожки и сохраняется через APK-share; live-камера с токенами сессии и закрытием AudioContext; `AudioContext.resume()` в жесте; голос через нативный `HeSpeech` с web-fallback; видео-панель получает `rehab` и использует единый набор опций CV (анализ/правки/вторая проекция), отменяет асинхронные задачи при размонтировании, сбрасывает stale-состояние; матчмейкер сортирует глобально перед `limit`.

### Итерация 3 — полное тело (25.12.2026)
- **Движок:** `full-body.ts` + каталоги в `src/data/biomechanics/` (35 суставов/65 DOF в 8 регионах, 107 пучков = 34 existing + 73 proposed); `JointKey` расширен до 35 (`LegacyJointKey`/`LEGACY_JOINT_KEYS` сохраняют 7); детерминированная 3D-кинематика по `parent`-дереву, ЦМ, контакты, нормированная мышечная оценка только `PULL` (≥0), валидатор с паритетом к CLI (`timeline`, `assumptions`, `FULL_BODY` 8/8 регионов суставами, `engineExtensions`, диапазоны/конечность кривых), `simulateFullBodyMotion`/`simulateFullBodyCurve`. Честная граница: это кинематико-нормированный слой, а не полная обратная динамика Ньютона–Эйлера для 28 новых суставов; `tensionNorm`/`activationNorm` — безразмерная модельная оценка, не Ньютоны.
- **3D-риг:** `anatomy_athlete.glb` 2.44 МБ, 109 sub-mesh, 35 костей, 107 `muscle_*`, 109 PBR-материалов с `normalTexture`, 3 текстуры, 0 primitive; манифест 35/107; guard поднят до ≥107 пучков/≥35 костей/≥107 `muscle_*`/≥35 skin joints; `full-body-rig.test.ts` (4 теста).
- **UI:** `BiomechanicsMotionSim.tsx` + `BiomechanicsMotionSim.css` в секции `sim` (`data-biomech-motion-sim-block`), studio-формат: шапка с чипами (`FULL_BODY`, `PULL-only`, `35 суставов · 65 DOF`, `107 пучков`, `8/8 регионов`), 5 табов (`Сводка/Пучки (31)/Суставы (20)/Кривые/Методика`, `role=tablist/tab/tabpanel`, клавиатура), сцена-SVG 600×460 (`3/4/Сбоку/Спереди`, blueprint-сетка, схематичный силуэт 20 сегментов/62 узла, selected-пучок с «брюшком»/выноской, линии тяги по `heatmapColor`, порог тяги 0..0.5, зум 1..2.2, тумблеры Метки/Тяга/ЦМ/Сетка, compact ≤719px), инспектор (метрики 0..1, фаза/сустав, 31 карточка, таблица 20 суставов, SVG-график кривой, «Методика»), таймлайн 0–100% (Play/Pause/±1%/скорость/6 фаз/reduced-motion) и футер (`motion-catalog`, `motion-engine-support`, `motion-model-note`); `Biomechanics3DView` — HUD (`biomech-3d-hud`), карточка выбранного пучка (`biomech-3d-selected`, `selectedBundleId` из Hub), подсказка (`biomech-3d-hint`), виньетка/уголки, blueprint-fallback, `RIG_PARENTS` 35, `DEEP_BUNDLES` 60, опциональный `fullBodyFrame` (без вызова из Hub). Тест `biomechanics-motion-sim.test.tsx` — 18 тестов (на итерации 3 было 14).
- **CLI-валидатор:** читает `LEGACY_JOINT_KEYS` (7 legacy primary DOF), NOTE про `engineExtensions` обновлён (слой `full-body.ts`, не полная физика ОД); пример `src/data/biomechanics/motion-sim/straight-punch.spec.json` валиден.

### Итерации 4–5 — качество контента (25–26.12.2026)
- **HQ-анатомия Open Anatomy 3D:** скопированы `public/models/open-anatomy-male.glb` (7 614 076 Б) и
  `open-anatomy-female.glb` (8 134 732 Б) — BodyParts3D (DBCLS)/HuBMAP/MakeHuman, open-anatomy-3d CC BY 4.0
  (атрибуция в `OPEN_ANATOMY_ATTRIBUTION.md` и UI), glTF2 + `EXT_meshopt_compression`/`KHR_mesh_quantization`,
  147 структур, 7 систем, 128 мешей, 41 группа мышц, ~1.03 млн треугольников. Новый
  `BiomechanicsOpenAnatomy3D.tsx` (+`MeshoptDecoder`): слои кожа/скелет/мышцы/органы/сосуды/нервы, flesh +
  Heatmap по 41 группе из `FullBodyFrame`, amber-выбор группы, raycast, ракурсы/зум, пол M/F, пауза rAF и dispose.
  Motion Studio по умолчанию показывает **HQ-анатомию** (`webgl-hq`), процедурный риг `BiomechanicsFullBody3D.tsx`
  (35 костей/107 пучков, поза из `FullBodyFrame`) оставлен опциональным режимом **«Кинематика»**; без WebGL —
  прежний SVG-фолбэк. Добавлена 7-я вкладка **«Анатомия»** (`BiomechanicsAnatomyPanel`): пол M/F, слои, русский
  список 41 мышцы, выбор из списка/сцены, карточка, атрибуция, «анатомическая справка, не диагноз».
  Маппинг: `src/data/biomechanics/open-anatomy-map.ts` + `open-anatomy-catalog.json` (русские подписи, связь
  anatomy-key ↔ `groupId` 107 пучков, `activationByAnatomyKey`, `representativeBundleIdForAnatomyKey`).
- **Вкладка «Позы · бодибилдинг»** (`poses.ts` + реэкспорт, `BiomechanicsPosesPanel.tsx/.css`, демо-кадр
  `public/biomechanics/poses/demo_double_biceps.jpg` 124 КБ): русский UI; фото/камера/демо; MediaPipe 33 точки
  (`detectForVideo` для кадра + fallback `detect`; исправлен и 2-фото скан в Hub); «Двойной бицепс спереди» —
  локоть 60–110°, плечо ≥140° (помечены как ориентиры референсного прототипа, не судейские нормы), симметрия
  L/R ≤15° — помеченная скрининговая эвристика (при успешных углах даёт good «Хорошо · проверьте симметрию» с
  warn-критерием); «Свободная поза» — измерения без вердикта; дисклеймер «не судейская оценка и не медицинская
  диагностика». В Chrome на демо-кадре распознаются 33 точки; вердикт good с предупреждением по симметрии.
- **Видео-студия и чёткая камера:** `BiomechanicsVideoPanel.tsx` переписан в dark-blueprint студию (сцена,
  таймлайн кадров/дефектов/повторов, 5 табов инспектора, демо, ручные правки, экспорт, Side+Front, Live VBT),
  `BiomechanicsVideoStage.tsx`, новый `BiomechanicsVideoOverlay.ts` (`drawPoseOverlay`: 14 пар, тёмная подложка +
  cyan `#38bdf8` линии 4–6 px, amber-суставы, капсулы углов, ось/гриф/траектория/пол, заглушка без позы;
  `computeOverlayAngles`). Live-canvas 960×540; burn-in 960×540 30 FPS с тем же оверлеем, кадр `<video>` или
  синтетика, MIME mp4→webm, отмена на скрытии/unmount. QA fake-camera: live-canvas 960×540 (пиксели cyan/amber,
  без позы — честная заглушка); burn-in — `video/webm 540 КБ / 4.02 с / 960×540`, кадры с линиями и углами;
  burn-in реального mp4 (ассеты чужой media-сессии) — кадр+скелет/углы. Reальная Android-камера/ThermalGuard
  не проверялись.
- **Аудит референсов:** `docs/BIOMECHANICS-REFERENCES-QUALITY-AUDIT-2026-12-25.md` — `DeekFit/DeekWeb` —
  Dart HTTP-клиент (0 видео/фитнеса, вероятно неверная ссылка); `BODYBUILDING-POSES-DETECTION` — прототип
  Python/OpenCV/MediaPipe (double biceps, пороги 60–110°/≥140°, без UI/русского/тестов); `workout-free`
  фитнес-ролики отклонены пользователем. Лицензии для личного приложения не блокер, но атрибуция Open Anatomy
  оставлена.
- **Инфраструктура:** `type-check` переведён на `tsgo`; guard биомеханики — Rust `tools/he-verify`
  (`scripts/he-verify.mjs`), 41 prod-файл; `test:biomechanics` включает все 5 UI-тестов.

### Итерация 6 — исправления по ревью (26.12.2026)

- **P1 «Позы» (аспект кадра и гонка камеры):** `evaluateBodybuildingPose`/`angleDeg` получили третий опциональный аргумент `PoseFrameSize` (`{width,height}` | `{aspect}`, дефолт 1:1, обратная совместимость) — углы считаются в пиксельном пространстве кадра; панель передаёт реальные `videoWidth/videoHeight` (live) и `naturalWidth/naturalHeight` (фото/демо), поэтому пороги 60–110°/≥140° больше не искажаются на неквадратных кадрах (например, 1280×778). Запуск камеры защищён от гонок (`cameraStartingRef`/`cameraSessionRef`/`activeRef`): guard до `await getUserMedia`, остановка устаревших потоков, инвалидация запуска при фото/демо/повторе/скрытии/unmount. При `valueDeg === null` — честная подсказка «Угол не рассчитан — проверьте кадр и видимость точек» вместо ложных «согните/раскройте». Тесты: `poses.test.ts` 21, `biomechanics-poses-panel.test.tsx` 26.
- **P2 «Видео-студия»:** при `active=false` отменяются незавершённый анализ файла, анализ второй проекции и burn-in (`abortRef`/`frontAbortRef`/`burnAbortRef`, сброс `busy/progress/status`, поздние промисы игнорируются, objectURL видео сохраняются для возврата во вкладку); `Biomechanics3DView` (Split-Screen 3D) монтируется только при `activeTab === 'scene3d'`; `jumpToDefect` учитывает `frames[0].tMs` (currentTime = PTS первого кадра + относительный `timestampMs`) и подпись «+{мс} мс от начала разбора»; ранний отказ live-камеры закрывает `AudioContext` и очищает `srcObject`; file-input сбрасывает `value` для повторного выбора того же файла; гонка двух burn-in защищена актуальным `ctrl` (поздний share старого запуска не перетирает новый). Тесты: `biomechanics-video-studio.test.tsx` 24.
- **P3 Open Anatomy 3D / «Анатомия»:** ЦМ переводится в систему модели через `comToOpenAnatomyPosition` (`open = (−z, y, x)`, без зеркалирования по X); `ANATOMY_GROUP_TO_KEYS.shoulder = []` — группа `shoulder` (teres_major/coracobrachialis) не смешивается с дельтовидными (`deltoids`); русские категории/системы (`ANATOMY_CATEGORY_LABELS_RU` 12 категорий, `ANATOMY_SYSTEM_LABELS_RU`, `anatomyCategoryRu()`); панель: `chooseSex` без setState в updater, сброс `readyInfo`/`unavailableReason`, `key={sex}` пересоздаёт сцену, чип «статичная поза», честный fallback-текст; OrbitControls target сбрасывается только при смене ракурса/Fit (`resetDir`), pan сохраняется. Тесты: `biomechanics-open-anatomy.test.tsx` 8.
- **P3 Motion Studio:** значение и бар `tensionNorm` окрашены по `tensionNorm` (а не по `activationNorm`); заголовок теста 7 секций; синхронизированы комментарии `BiomechanicsMotionSim`/`BiomechanicsFullBody3D`.
- **P3 Hub:** таймер фазы тикает только при `section === 'sim'`; `changeSimMode` сбрасывает `immersive` и вызывает `exitNativeFullscreen()`; 2-фото скан — `loadImageWithTimeout` 10 с + `AbortSignal` + `mountedRef`/`photoScanSeqRef` + очистка objectURL; `runWhatIf` очищает прежний таймер; file-input сбрасывает `value`. Тесты: `biomechanics-lab-hub.test.tsx` 11.
- **Синхронизированы устаревшие тезисы:** `BIOMECHANICS-AGENT-SKILLS-MAP` §6 (HD-анатомия уже подключена), аудит референсов, комментарии MotionSim/FullBody3D. Guard-состав (41 prod-файл) и внешние блокеры (`type-check:tests` — 3 чужие ошибки в arm-тестах; `npm run build` exit 0) сохранены.

### Тесты
- 13 файлов / **218 тестов**: движок 8 файлов / **131** (`core` 17, `engine` 24, `cv` 15, `extras` 8, `review-fixes` 20, `full-body` 22, `full-body-rig` 4, **`poses` 21**) + UI 5 файлов / **87** (`biomechanics-lab-hub` 11, `biomechanics-motion-sim` 18, `biomechanics-video-studio` 24, `biomechanics-poses-panel` 26, `biomechanics-open-anatomy` 8) — все зелёные.
- Покрыты: фильтры/DTW/IK/ROM/SLERP, обратная динамика, пучки/Heatmap, каталог/Custom Builder, симулятор, скоринг/дефекты, VBT/LVP, BB/PL/WL, What-If/Safe Zone, архетип, матчмейкер, store/sync/export/GLB-контракт и бинарная раскладка/bind-поза/стороны мышц, CV-пайплайн/ретаргетинг/фронтальная плоскость, UI; **полное тело:** каталог 35/8/107, `JointKey`/legacy, интерполяция кривых (`keys`/start-bottom-end), валидатор (включая паритет с CLI), все 35 суставов/107 пучков в кадре, LEFT/RIGHT-зеркало, детерминизм, PULL/≥0, ЦМ/контакты, 35/107-риг и GLB, UI-панель MotionSim + встраивание в Hub; **итерации 4–5:** HQ-маппинг/русские подписи/41 группа, «Позы» (углы/симметрия/видимость/no_person/free, UI-поток), видео-студия (5 табов, таймлайн, оверлей ≥14 сегментов/2 слоя/углы, burn-in MIME/отмена/live-деградация), вкладка «Анатомия» (M/F, слои, 41 мышца, fallback); **итерация 6:** аспект-коррекция углов (`PoseFrameSize`) и гонка запуска камеры, `detectForVideo` → fallback `detect`, отмена анализа/burn-in при `active=false`, ленивый Split-Screen 3D, `jumpToDefect` с PTS первого кадра, отказ live-камеры (`AudioContext`/`srcObject`), сброс `input.value`, гонка burn-in, Open Anatomy ЦМ/`shoulder: []`/русские категории/pan, `tensionNorm`-окраска, таймер фазы Hub/`immersive`/2-фото скан с таймаутом и отменой.

## 2. Чем подтверждено (актуальные прогоны после итерации 6)

| Проверка | Результат |
| --- | --- |
| `npm run type-check` (`tsgo --noEmit`) | exit 0, 0 ошибок |
| `npm run type-check:tests` (`tsgo -p tsconfig.tests.json`) | exit 1 только из-за чужих arm-WIP тестов (`src/engines/arm/__tests__/arm-variants.test.ts`; `.../arm-top-tier-residuals-2026-12-26.test.tsx`); наши биомеха-файлы — 0 ошибок |
| `npm run test:biomechanics` | `Test Files 13 passed (13)`, `Tests 218 passed (218)` |
| `npm run verify:biomechanics` (Rust `he-verify`) | `OK: 0 Python files · 41 prod-файлов без заглушек/Math.random · каталог 32 упражнений · манифест 35 костей / 107 пучков · anatomy_athlete.glb 107 muscle_* sub-mesh / 35 суставов скина / 109 PBR-материалов (normalTexture у всех, текстур: 3) · equip_barbell OK` |
| `npm run verify:apk-design` | `OK: all APK design markers in place.` |
| `node --max-old-space-size=8192 ./node_modules/vite/bin/vite.js build` (итерации 4–5) | exit 0; dist/PWA собраны (353 precache entries) |
| `npm run build` | **exit 0 после итерации 6** (`✓ built in 1m 12s`; sync-скрипты OK; `PWA v1.0.3 generateSW precache 353 entries (94533.50 KiB)`). Ранее подтверждён независимым verifier (3m10s; `[exercise-media] from-repo OK: 213 файлов, 21.46 MiB`; чужой media-блокер снят внешней сессией) |
| `build:biomechanics-assets` (итерация 3, не менялся) | `manifest: 35 bones, 107 bundles`; `anatomy_athlete.glb: 2.44 MB`; `equipment_atlas.glb: 0.04 MB`; `exercises: 32` |
| `node .opencode/skills/biomechanics-motion-sim/scripts/validate-motion-spec.mjs src/data/biomechanics/motion-sim/straight-punch.spec.json` | exit 0: `OK: straight_punch_right — FULL_BODY, тело 8/8, 6 фаз, 20 суставов/DOF (поддерживаемых 7), 31 мышц, 1.6s, pullOnly=true` |
| Визуальный QA Chrome (WebGL2/SwiftShader; итерации 4–5), скриншоты в `%TEMP%` | `biomech-oan-qa`: HQ-сцена `webgl-hq` (128 мешей/1.03M треуг.), фазы 0→75% меняют Heatmap/выбранный пучок, выбор из списка и raycast, ракурсы/зум, «Кинематика», вкладка «Анатомия» (M/F/слои/41 мышца), overflow 0; `biomech-camera-qa`: live-canvas 960×540, fake-camera, заглушка без позы, burn-in `video/webm` 540 КБ/4.02 с/30 FPS с линиями/углами, кадр реального mp4+оверлей; `biomech-final-qa`: 390×844/1440×900 — видео-студия, «Позы» (демо → 33 точки → вердикт), темы dark/light/amoled, overflow 0 |
| `npx prettier --check` (81 файл: движок/UI/тесты/скрипты/навыки/`package.json`; `docs/` исключён `.prettierignore` — стиль доков отдельно не проверялся) | `All matched files use Prettier code style!` (3 JSON в `src/data/biomechanics/` — генерируемые/каталожные — не входят в проверку) |
| read-only reviewer / независимый verifier | независимый verifier — **PASS** по коду/тестам/guard/Vite build при первичной волне, выявил расхождения доков (исправлены); read-only reviewer — **P0 нет**, 2 P1 + 2 P2 + P3 (все P1/P2 и существенные P3 исправлены в итерации 6, тесты добавлены — 218). Повторный прогон после итерации 6: `test:biomechanics` 218 passed, `type-check` exit 0, `verify:biomechanics` OK (41 prod), `verify:apk-design` OK, Prettier OK, `npm run build` exit 0; `type-check:tests` — только чужие arm-ошибки |
| История (итерация 2): APK/эмулятор | `assembleDebug` 148.6 МБ, install/launch OK, `ThermalGuard` зарегистрирован, демо CV `95 (A)`, Split-Screen 3D 61 FPS (SwiftShader); актуальные APK пересборка/устройство для HQ-анатомии и новых вкладок не выполнялись |

## 3. Что осталось / риски (честно)
1. **HD-анатомия:** подключена **Open Anatomy 3D** (BodyParts3D (DBCLS)/HuBMAP/MakeHuman, CC BY 4.0, open-anatomy-3d): `open-anatomy-male.glb` 7.61 МБ / `open-anatomy-female.glb` 8.13 МБ, 147 структур, 41 группа мышц, ~1.03M треуг., Meshopt. Модель **статична** (анатомическая поза, без рига/анимации); Heatmap в HQ — **групповой 41 vs 107 пучков** (часть proposed-групп без меша). Для анимации/упражнений остаётся процедурный риг `anatomy_athlete.glb` (35 костей/107 `muscle_*`, 2.44 МБ; 73 proposed — параметрические loft-приближения) — режим «Кинематика» и 3D-симулятор упражнений. FPS/RAM HQ-модели (~1.03M треуг.) на реальном GPU/Android не измерялись.
2. **Live-камера/термальный контур/голос на реальном устройстве** не проверены: проверено в Chrome с fake-camera
   (live-canvas 960×540, чёткий оверлей `drawPoseOverlay`, без позы — честная заглушка; burn-in 960×540 30 FPS
   с линиями/углами, video/webm 540 КБ/4.02 с) и unit/чистыми тестами; `ThermalGuard` регистрируется в APK
   (итерация 2, logcat), но реальная камера/30 FPS/голос на физическом Android-устройстве не проверялись.
3. **Производительность 55–60 FPS / RAM**: на программном SwiftShader эмулятора/QA сцена ~1.03M треуг. и риг
   (109 sub-mesh/109 PBR) рендерятся медленно; замеры FPS/RAM и профилирование `dispose()` на реальном GPU и
   физическом Android-устройстве остаются обязательными; возможен LOD/слияние.
4. **Coverage ≥85%** не измерялся инструментом покрытия.
5. **Релизная сборка APK/AAB** и iOS-сборка локально не выполнялись (подпись/CI — `.github/workflows/android-apk.yml` / `ios-build.yml`); локально собран и проверен debug APK (итерация 2).
6. **Удалённые `mdss-api/*.py`**: по R1 удалены; если сервис использовался внешними потребителями — нужна замена на TS/Go endpoint или вывод из эксплуатации.
7. **Реальные MP4/MOV и две проекции:** локальный mp4 (из `public/exercise-media` параллельной media-сессии)
   проанализирован в Chrome/SwiftShader (результат есть, burn-in видео+оверлей записан); полный двухпроекционный
   импорт реальных роликов и 2-фото скан с реальными фото на эмуляторе/устройстве не прогонялись; демо-треки
   синтетические («Синтетическое демо — не реальное видео»).
8. **Эвристики CV** (вальгус/пятка/поясница по 2D/3D pose) — скрининговые оценки, не медицинская диагностика; отображаются как биомеханические ориентиры.
9. **Физика полного тела:** `full-body.ts` — кинематико-нормированный слой (углы из кривых, 3D-дерево, ЦМ, контакты, нормированная оценка тяги 0..1), а не полная обратная динамика Ньютона–Эйлера для 28 новых суставов/73 proposed; моменты/GRF по-прежнему считаются только для 7 legacy-суставов/32 упражнений. `tensionNorm`/`activationNorm` — не Ньютоны и не физиологическая активация.
10. **3D-поза/ретаргетинг полного тела:** основная HQ-анатомия Open Anatomy 3D статична (анатомическая поза; фазы
    меняют Heatmap/выбранный пучок); движение показывается в опциональном режиме «Кинематика» на процедурном
    риге `BiomechanicsFullBody3D` (direction-based pose, без IK-снапа/осевых скручиваний). В `Biomechanics3DView`
    (`fullBodyFrame` — без вызова из Hub) поза/силы по-прежнему из legacy `SimulationFrame`; SVG — только фолбэк
    при отсутствии WebGL.
11. **P1-слой для новых суставов/пучков не реализован:** скоринг/What-If/Safe Zone/Rehab/Closed-Loop/CV-метрики
    по-прежнему завязаны на 7 суставов и 12 legacy-групп (новые группы в `closed-loop.ts` уходят в `'core'`);
    RU/EN для новых строк не добавлен. В «Позах» — одна поза с ориентирами прототипа (аспект-коррекция углов и
    защита запуска камеры исправлены в итерации 6; остальные позы, кадр из видео, история/экспорт — в плане).
12. **Внешний блокер текущей волны (не наши файлы):** `npm run type-check:tests`
    (`tsgo -p tsconfig.tests.json`) красный только из-за чужих arm-WIP тестов (`arm-variants.test.ts`,
    `arm-top-tier-residuals-2026-12-26.test.tsx`). Наши биомеха-файлы типизируются чисто; `npm run build`
    exit 0 после итерации 6 (media-блокер снят внешней сессией). Guard-фильтр покрывает 41 prod-файл (29 TS движка +
    9 `Biomechanics*.tsx` + `thermal-native.ts` + 2 build-скрипта); `open-anatomy-map.ts` и
    `BiomechanicsVideoOverlay.ts` вне фильтра, но без запрещённых паттернов.
13. **Не проверено на физическом устройстве:** HQ-анатомия/новые вкладки в APK (APK-пересборка не выполнялась),
    реальная камера/ThermalGuard/голос, FPS/RAM 1.03M треуг., жесты/шрифты WebView.
14. **После итерации 6:** unit/jsdom-тесты (218), `type-check`, guard, `verify:apk-design`, Prettier и `npm run build`
    зелёные; браузерный визуальный QA (Chrome/SwiftShader) после правок итерации 6 не перезапускался — при следующей
    браузерной проверке повторить сценарии «Позы» (неквадратный кадр/камера), видео-студия (скрытие вкладки,
    `jumpToDefect`, Split-Screen 3D), «Анатомия» (ЦМ/категории/pan), Hub (2-фото скан).

## 4. Следующий шаг
- **Живая HQ-анатомия:** связать Open Anatomy 3D с движением (риг/шейдерная деформация или гибрид HQ-модель + поза), чтобы фазы двигали качественную модель, а не только Heatmap; расширить Heatmap с 41 группы до 107 пучков или явно показывать показываемые группы.
- **Физика полного тела:** полная обратная динамика/GRF для новых суставов (или явно оставить нормированную модель с источниками), moment arms/ROM/PCSA для proposed-пучков (OpenSim/BIOMECH/PubMed).
- **Позы:** добавить классические обязательные позы с калиброванными ориентирами; поддержать кадр из видео, историю/экспорт; RU/EN.
- **Устройство:** проверить на физическом Android: HQ-анатомия (FPS/RAM/LOD), live-камера/ThermalGuard/голос/30 FPS, burn-in, реальные MP4/MOV и 2-фото скан; пересобрать APK (добавились open-anatomy GLB ~15.7 МБ).
- **Инфраструктура:** дождаться/исправить чужие arm-WIP тесты (`type-check:tests`); `npm run build` уже зелёный;
  расширить guard на `open-anatomy-map.ts`/`BiomechanicsVideoOverlay.ts` и проверку open-anatomy GLB (размер/наличие).
- P1: скоринг/What-If/Safe Zone/Rehab для новых суставов, Closed-Loop для новых групп пучков, CV-метрики полного тела, библиотека MovementSimSpec.
- Собрать подписанный release APK через GitHub Actions и (при необходимости) заменить `mdss-api` на TS/Go endpoint.
