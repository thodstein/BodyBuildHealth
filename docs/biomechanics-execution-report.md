# Biomechanics Lab — отчёт о выполнении ТЗ (BodyBuildHealth, 28.12.2026, итерация 12)

> Актуальный статус и остаточный план: `docs/biomechanics_integration_plan.md`. История итераций 2–3
> сохранена ниже; новые результаты — в разделах «Итерации 4–5», «Итерация 6 — исправления по ревью»,
> «Итерация 7 — остаток и следующий шаг», «Итерация 8», «Итерация 9 — гравитационная сводка, покрытие
> 107 пучков в HQ-анатомии, негативные тесты Rust-guard», «Итерация 10 — 3D-анимация TalkToFit и кинематические
> метрики» и обновлённых таблицах.

## 1. Что сделано

### Стек и архитектура
- Новый инструмент в «Интеллектуальных тренировках»: **🧬 Биомеханика · пучки мышц · видеоанализ** (`BiomechanicsLabHub.tsx`, `Biomechanics3DView.tsx`, `BiomechanicsVideoPanel.tsx`).
- Стек: Vite 6 + React 18 + TypeScript + Capacitor 8 (Android WebView); 3D — **Three.js 0.160.1** (WebGL2, PBR, `GLTFLoader`, `OrbitControls`, `RoomEnvironment`/PMREM); CV — **@mediapipe/tasks-vision 1.0.1** on-device (WASM/GPU), без сети.
- R1: **0 Python-файлов** в репозитории (удалены tracked `mdss-api/*.py` и временный `scripts/_grep.py`); генераторы и проверки — Node.js/TypeScript.
- R2: Offline-First; синхронизация строго опциональная (по умолчанию выключена), при офлайне/выключенном тумблере сеть не инициализируется.
- R3/R5: без заглушек, `Math.random()`, процедурных примитивов тела и фейковой физики; тело/мышцы — только риггированный `.glb` PBR; движок — детерминированные модели (антропометрия Winter/de Leva, One Euro, Savitzky–Golay, Top-Down Newton–Euler, 34 мышечных пучка, 32 упражнения, **слой полного тела: 35 суставов/65 DOF, 107 пучков**).

### Ядро `src/engines/biomechanics/` (35 production TS-файлов, включая barrel `index.ts`, `clip-edit.ts`, `video-whatif.ts` и 4 файла `talktofit-player/`)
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
- `BiomechanicsLabHub.tsx`: 5 секций на итерации 3 (3D-симулятор, Моё видео, Дневник/Closed-Loop/Sync, What-If · Safe Zone, Матчмейкер · Архетип; в итерациях 4–5 добавлены «Позы» и «Анатомия» — всего 10 секций), Immersive-режим с safe-area и очисткой fullscreen, 2-фото скан пропорций (aspect-corrected + world_landmarks), каталог 32 упражнений, Custom Builder, экспорт каталога.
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
  147 структур, 7 систем, 128 (male) / 133 (female) мешей, 41 группа мышц, ~1.03 млн треугольников. Новый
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
  таймлайн кадров/дефектов/повторов, 6 табов инспектора, демо, ручные правки, экспорт, Side+Front, Live VBT),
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
  (`scripts/he-verify.mjs`), 41 файл на тот момент (с итерации 7 — 43); `test:biomechanics` включает все UI-файлы (сейчас 7).

### Итерация 6 — исправления по ревью (26.12.2026)

- **P1 «Позы» (аспект кадра и гонка камеры):** `evaluateBodybuildingPose`/`angleDeg` получили третий опциональный аргумент `PoseFrameSize` (`{width,height}` | `{aspect}`, дефолт 1:1, обратная совместимость) — углы считаются в пиксельном пространстве кадра; панель передаёт реальные `videoWidth/videoHeight` (live) и `naturalWidth/naturalHeight` (фото/демо), поэтому пороги 60–110°/≥140° больше не искажаются на неквадратных кадрах (например, 1280×778). Запуск камеры защищён от гонок (`cameraStartingRef`/`cameraSessionRef`/`activeRef`): guard до `await getUserMedia`, остановка устаревших потоков, инвалидация запуска при фото/демо/повторе/скрытии/unmount. При `valueDeg === null` — честная подсказка «Угол не рассчитан — проверьте кадр и видимость точек» вместо ложных «согните/раскройте». Тесты (на момент итерации 6): `poses.test.ts` 21, `biomechanics-poses-panel.test.tsx` 26 (в итерации 7 — 49 и 46 после полировки P3; было 37 и 33).
- **P2 «Видео-студия»:** при `active=false` отменяются незавершённый анализ файла, анализ второй проекции и burn-in (`abortRef`/`frontAbortRef`/`burnAbortRef`, сброс `busy/progress/status`, поздние промисы игнорируются, objectURL видео сохраняются для возврата во вкладку); `Biomechanics3DView` (Split-Screen 3D) монтируется только при `activeTab === 'scene3d'`; `jumpToDefect` учитывает `frames[0].tMs` (currentTime = PTS первого кадра + относительный `timestampMs`) и подпись «+{мс} мс от начала разбора»; ранний отказ live-камеры закрывает `AudioContext` и очищает `srcObject`; file-input сбрасывает `value` для повторного выбора того же файла; гонка двух burn-in защищена актуальным `ctrl` (поздний share старого запуска не перетирает новый). Тесты: `biomechanics-video-studio.test.tsx` 24.
- **P3 Open Anatomy 3D / «Анатомия»:** ЦМ переводится в систему модели через `comToOpenAnatomyPosition` (`open = (−z, y, x)`, без зеркалирования по X); `ANATOMY_GROUP_TO_KEYS.shoulder = []` — группа `shoulder` (teres_major/coracobrachialis) не смешивается с дельтовидными (`deltoids`); русские категории/системы (`ANATOMY_CATEGORY_LABELS_RU` 12 категорий, `ANATOMY_SYSTEM_LABELS_RU`, `anatomyCategoryRu()`); панель: `chooseSex` без setState в updater, сброс `readyInfo`/`unavailableReason`, `key={sex}` пересоздаёт сцену, чип «статичная поза», честный fallback-текст; OrbitControls target сбрасывается только при смене ракурса/Fit (`resetDir`), pan сохраняется. Тесты (на момент итерации 6): `biomechanics-open-anatomy.test.tsx` 8 (в итерации 7 — 10).
- **P3 Motion Studio:** значение и бар `tensionNorm` окрашены по `tensionNorm` (а не по `activationNorm`); заголовок теста 10 секций; синхронизированы комментарии `BiomechanicsMotionSim`/`BiomechanicsFullBody3D`.
- **P3 Hub:** таймер фазы тикает только при `section === 'sim'`; `changeSimMode` сбрасывает `immersive` и вызывает `exitNativeFullscreen()`; 2-фото скан — `loadImageWithTimeout` 10 с + `AbortSignal` + `mountedRef`/`photoScanSeqRef` + очистка objectURL; `runWhatIf` очищает прежний таймер; file-input сбрасывает `value`. Тесты: `biomechanics-lab-hub.test.tsx` 11.
- **Синхронизированы устаревшие тезисы:** `BIOMECHANICS-AGENT-SKILLS-MAP` §6 (HD-анатомия уже подключена), аудит референсов, комментарии MotionSim/FullBody3D. Guard-состав (41 файл на итерацию 6; с итерации 7 — 43) и внешние блокеры (`type-check:tests` — 3 чужие ошибки в arm-тестах; `npm run build` exit 0) сохранены.

### Итерация 7 — остаток и следующий шаг (26.12.2026)

- **Guard расширен (итерация 7 — 43 prod-файла; сейчас 57) и валидирует HQ-анатомию:** в Rust `tools/he-verify/src/biomechanics.rs`
  (`npm run verify:biomechanics`) в фильтр production-модуля добавлены `src/data/biomechanics/open-anatomy-map.ts`
  и `BiomechanicsVideoOverlay.ts` — запрещённых паттернов (`Math.random`, `TODO`/`FIXME`/`NotImplementedError`)
  в них нет. Состав (сейчас): 35 TS движка (вкл. `poses.ts`/`index.ts` и 4 файла `talktofit-player/`) + 16 `Biomechanics*.tsx` +
  `BiomechanicsVideoOverlay.ts` + `open-anatomy-map.ts` + `src/core/thermal-native.ts` + 3 build-скрипта.
  Новая валидация: `public/models/open-anatomy-male.glb` / `open-anatomy-female.glb` (существуют, ≤35 МБ,
  glTF 2.0, JSON-чанк парсится, `meshes ≥120` — фактически **128 (male) / 133 (female)**; у female +5 женских
  органов; `extensionsUsed` содержит `EXT_meshopt_compression` и `KHR_mesh_quantization`);
  `src/data/biomechanics/open-anatomy-catalog.json` (массив ≥147, `system=="muscles"` ≥41, непустые уникальные
  `key`); `public/models/OPEN_ANATOMY_ATTRIBUTION.md` (`CC BY 4.0`, `BodyParts3D`, `MakeHuman`). Вывод OK:
  `OK: 0 Python files · 57 prod-файлов без заглушек/Math.random · каталог 32 упражнений · манифест 35 костей / 107 пучков · anatomy_athlete.glb 107 muscle_* sub-mesh / 35 суставов скина / 109 PBR-материалов (normalTexture у всех, текстур: 3) · equip_barbell OK · open-anatomy.glb 128/133 мешей / 147 структур / 41 группа мышц (CC BY 4.0) OK`.
- **«Позы · бодибилдинг» — 9 поз + экспорт результата:** `BodybuildingPoseId` (`poses.ts`): 2 reference —
  `double_biceps_front` и **`double_biceps_back`** (ориентиры прототипа 60–110°/≥140°, симметрия ≤15° —
  эвристика; у заднего ракурса пороги **явно помечены как перенесённые с переднего**, не судейская оценка);
  6 поз-измерений без вердикта (`kind: 'measure'`: `side_chest`, `triceps_side`, `lat_spread_front`,
  `lat_spread_back`, `abs_thigh`, `most_muscular`) — `verdict: 'neutral'`, `criteria: []`, углы/симметрия L/R
  (Δ>15° — эвристическое предупреждение, не вердикт), подпись «Ориентиры не калиброваны; только измерения,
  без оценки», headline «Измерения позы (без вердикта)», без выдуманных порогов; `free` — без изменений.
  UI (`BiomechanicsPosesPanel.tsx`): все 9 кнопок `bp-pose-<id>`, для measure — карточка `bp-measure-note`
  (вместо `bp-criteria`), для reference — `bp-criteria`; таблица углов для measure включает колени/ТБС.
  Экспорт: карточка `bp-export`, кнопки `bp-export-json` / `bp-export-csv` (disabled без результата),
  фиксированные имена `biomech-pose-result.json` / `.csv` (без `Date.now`), без сети и без записи в store;
  на web — `Blob` + `URL.createObjectURL` + `<a download>` + удаление ссылки + **отложенный** `revokeObjectURL`
  через `setTimeout(..., 0)` (не синхронно), статус «Скачивание … начато локально»; в APK
  (`isNativeApp()`) — `saveTextFileApk(filename, text, mime)` (Документы + системный Share; статусы
  «Файл … передан/сохранён (APK)» / честная ошибка); ошибки Blob/object URL — честный статус, без падения.
  Подсказки ракурса: `PoseDefinition.viewHintRu` + `poseViewHintRu(poseId)` (`double_biceps_front`/
  `lat_spread_front`/`abs_thigh`/`most_muscular` — спереди/произвольный, `double_biceps_back`/`lat_spread_back` —
  сзади, `side_chest`/`triceps_side` — сбоку, `free` — произвольный) в `emptyResult`/no_person tips, статусах
  панели (no_person/ошибка детекции), пустой сцене и «Как снять кадр». JSON: `poseId`, `poseLabelRu`,
  `personFound`, `visibilityOk`, `verdict`, `headlineRu`, `summaryRu`, `angles`, `symmetry`, `criteria`,
  `warningsRu`, `tipsRu`, `sourceNoteRu`, `disclaimerRu`, `disclaimerSubRu`; CSV — BOM `\uFEFF`,
  RFC-4180-экранирование, кириллица, CRLF. Ограничения прежние: 2D-точки
  чувствительны к ракурсу; не судейская оценка и не меддиагностика.
- **Полировка P3 итерации 7 (26.12.2026, после отчётов reviewer/verifier):** (1) подсказки ракурса
  `viewHintRu`/`poseViewHintRu(poseId)` — вместо всегда «спереди»; (2) экспорт «Поз»: ветка native через
  `saveTextFileApk` (APK-сохранение/шеринг), web — `Blob` + `<a download>` + отложенный `revokeObjectURL`
  (`setTimeout(..., 0)`, не синхронно), честные статусы ошибок; тесты: native JSON/CSV (имя/MIME/кириллица/
  BOM/CRLF, отказ/исключение), web — отложенный revoke + прежние BOM/RFC-4180/ошибка `createObjectURL`,
  подсказки ракурсов front/back/side/free/measure; (3) Rust-guard без изменения состава/вывода (57 prod +
  HQ): legacy-GLB проверяется `buf.len() >= 20` (было 12 — паника на усечённом файле) и тип JSON-чанка
  `0x4E4F534A` (`JSON`) в обеих GLB-секциях (legacy и HQ); (4) на тот момент тесты выросли до **13 файлов / 273 теста**
  (движок 8/162: `poses` 49; UI 5/111: `biomechanics-poses-panel` 46). Автотесты на негативные кейсы guard
  (битые GLB/дубли ключей/нет атрибуции) оставались P3-пробелом — закрыты в итерации 9 (17 тестов `biomechanics` в `cargo test`; на 27.12.2026 всего 26 passed — 17 `biomechanics` + 9 `desktop_ci`).
- **Файловые тесты HQ-анатомии:** `biomechanics-open-anatomy.test.tsx` вырос до 10 (на тот момент; сейчас 15) — добавлены 2 файловых
  теста: GLB `open-anatomy-male/female.glb` (glTF 2.0, Meshopt/quantization, 128/133 мешей, ≤35 МБ) и
  каталог 147 структур / 41 группа мышц + уникальные ключи + атрибуция CC BY 4.0 (`BodyParts3D`, `MakeHuman`).
  `biomechanics-open-anatomy.test.tsx` + guard теперь покрывают GLB, каталог и атрибуцию.
- **Итерация 8 (26.12.2026) — сводка полного тела по регионам:** `summarizeFullBodyFrame(frame)` в `full-body.ts`
  (8 регионов: `activeCount`/`meanActivationNorm`/`maxActivationNorm`/`topBundleId`, top-5 пучков, значения 0..1
  из `activationNorm`/`tensionNorm`, `'other'` для неизвестных, детерминизм, без Ньютонов/мед-норм) + блок
  `motion-region-summary` в табе «Сводка» Motion Studio (таблица 8 регионов, топ-5 пучков, пометка «модельная
  нормированная оценка 0..1, не Ньютоны и не диагноз»). Тесты на тот момент: `full-body.test.ts` 25 (+3),
  `biomechanics-motion-sim.test.tsx` 20 (+2); всего было **13 файлов / 273 теста** (движок 8/162: full-body 25;
  UI 5/111: motion-sim 20); `npm run test:biomechanics` 273 passed, `type-check` exit 0,
  `verify:biomechanics` OK (57 prod + HQ), `verify:apk-design` OK, Prettier OK, `npm run build` exit 0
  (`2m 22s`, PWA 364 entries, 95084.40 KiB).
- **Итерация 9 (26.12.2026) — гравитационная сводка, покрытие 107 пучков в HQ-анатомии, негативные тесты Rust-guard:**
  - **Движок `full-body.ts`:** `summarizeFullBodyGravity(frames, anthropometry)` → `FullBodyGravitySummary`
    (`comPathM`, `comVerticalRangeM`, `potentialEnergyRangeJ = m·g·Δh`, `comPeakPhasePct`, `bodyMassKg`,
    12 суставов `SHOULDER/ELBOW/WRIST/HIP/KNEE/ANKLE × LEFT/RIGHT`: `maxAbsMomentNm`, `peakPhasePct`,
    `peakComOffsetXM`, `distalMassKg`, `noteRu`). Статический момент силы тяжести дистальных сегментов тела:
    `M = Σ m·g·(x_com − x_joint)`, массы/ЦМ сегментов de Leva 1996 (`normalizedBodyFractions`/`segmentMassKg`),
    `g = 9.80665 м/с²`; только сегменты тела, без инерции/внешнего отягощения/активных мышц — Н·м и Дж,
    но не «момент в суставе» и не диагноз. Битые кадры/NaN пропускаются, детерминизм, без мутации входа.
    Тесты `full-body.test.ts` 25 → 32 (+7: пустые/битые данные, straight-punch, ручная формула ANKLE LEFT,
    линейность 80→120 кг, частичный кадр, покой).
  - **UI Motion Studio:** карточка `motion-gravity-summary` в «Сводке» (ЦМ: путь/размах/ΔE/масса; таблица 12
    суставов `motion-gravity-table` с Н·м/фазой/плечом/массой; пояснение `motion-gravity-note`); проп
    `anthropometry?: Partial<Anthropometry>` у `BiomechanicsMotionSim` (нормализация один раз; `LabHub` передаёт
    `anthropometry` профиля — по умолчанию 175 см / 70 кг). Тесты `biomechanics-motion-sim.test.tsx` 20 → 22 (+2).
  - **HQ-анатомия (покрытие 107 пучков):** `open-anatomy-map.ts` — `bundleIdsForGroupId`, `bundleIdsForAnatomyKey`,
    `OPEN_ANATOMY_BUNDLE_COVERAGE` (107 пучков: **92 mapped** на 41 группу мышц, **15 unmapped** в 4 группах без
    отдельного меша: `deep_hip_rotators` 5, `hip` 6, `mastication` 2, `shoulder` 2; вычисляется из данных).
    Вкладка «Анатомия»: в карточке мышцы — «Пучки движка (N)» (`anatomy-selected-bundles`), в футере — строка
    покрытия `anatomy-bundle-coverage` (без URL/интерактива). Тесты `biomechanics-open-anatomy.test.tsx` 10 → 15 (+5).
  - **Rust-guard (негативные тесты, P3-пробел закрыт):** `tools/he-verify/src/biomechanics.rs` — выделены
    `glb_header_ok`, `check_hq_glb`, `check_hq_catalog`, `check_hq_attribution` (вывод `verify:biomechanics`
    не изменился: 57 prod + HQ `128/133 / 147 / 41`); `#[cfg(test)] mod tests` — **17 тестов** (усечённый
    8/19-байтный GLB без паники, неверный magic/тип JSON-чанка, битый JSON, 119 мешей, отсутствие
    `EXT_meshopt_compression`/`KHR_mesh_quantization`, отсутствующий GLB; каталог: дубли/пустые key, <147,
    muscles <41, не массив, битый JSON, нет файла; атрибуция: нет файла, нет `CC BY 4.0`/`BodyParts3D`/`MakeHuman`;
    happy-path). `cargo test --manifest-path tools/he-verify/Cargo.toml` → `17 passed`.
- **Тесты и прогоны (итерация 9; итерация 10: до ревью-фикса — 14/301, после — 15/309):** 13 файлов / **287 тестов**
  (движок 8/169, UI 5/118; `poses.test.ts` 49, `biomechanics-poses-panel.test.tsx` 46,
  `biomechanics-open-anatomy.test.tsx` 15, `full-body.test.ts` 32, `biomechanics-motion-sim.test.tsx` 22;
  история: итерация 7 — 243, итерация 8 — 273, итерация 9 — 287); `npm run type-check`
  exit 0; `npm run build` exit 0 (итерация 9 — см. таблицу ниже); `verify:biomechanics` OK (57 prod + HQ);
  `verify:apk-design` OK; валидатор `straight-punch` OK; Prettier OK; `type-check:tests` — по-прежнему
  trigger-предупреждения `type-check:tests` — только чужие arm-WIP ошибки (наши файлы чисты).

#### Итерация 10 (27.12.2026) — 3D-анимация TalkToFit и кинематические метрики
- **TalkToFit 3D Exercises (MIT) → живой 3D-визуал биомеханики:** проверен `cihataykas/talktofit-3d-exercises` (680 упражнений,
  3D-модели male/female, движения по ключевым позам, web-плеер three.js, MIT; gym-* меши — gym3d MIT). Скопирован плеер
  (`src/engines/biomechanics/talktofit-player/: asset.ts, paint.ts, skin.ts, index.ts`; MIT-заголовок, `OrbitControls` из
  `three/examples/jsm`, динамический `import()`, без внешних URL/Math.random/TODO). Отобраны 29 клипов (`male`, 5.30 МБ)
  под все 32 упражнения каталога (24 exact + 8 close: dumbbell-push-press, barbell-incline-bench-press,
  cable-low-single-arm-lateral-raise, barbell-bench-press для paused/board, power-clean-no-overhead-press, hang-clean,
  barbell-squat для low-bar), 2 рига, скин male.jpg, 33 единицы оборудования + `gym3d-LICENSE.txt` — 104 файла /
  **15.03 MiB** в `assets-src/biomechanics/talktofit/` (LICENSE, PROVENANCE.md, FORMAT.md, mapping.json,
  catalog-selected.json). `scripts/build-biomechanics-talktofit.mjs` собирает `public/biomechanics/talktofit/`
  (gitignored; manifest.json, SHA256SUMS, LICENSE/PROVENANCE/FORMAT) и `src/data/biomechanics/talktofit-map.json`;
  скрипт добавлен в `npm run build` / `vercel-build` / `build:biomechanics-assets`; PWA runtime-cache
  `biomechanics-talktofit` (CacheFirst, 160 записей).
- **UI:** `BiomechanicsTalkToFit3D.tsx/.css` (lazy) — canvas `talktofit-canvas`, кадр синхронно с фазой лаборатории
  (`phasePct` → `seek`, без второго таймера), `talktofit-frame-label`, кнопки формы «Правильная форма»/«Ошибка: …»
  (`compare`), подсветка мышц (`load` с долями + `select`), `talktofit-match-note` (exact/close честно),
  `talktofit-attribution` (TalkToFit + gym3d, MIT, «не эталон техники и не диагноз»), fallback без WebGL и
  `talktofit-unavailable` для slug без маппинга; в `BiomechanicsLabHub` — переключатель источника 3D
  `biomech-3d-source-own` ↔ `biomech-3d-source-talktofit` (один WebGL-контекст).
- **Кинематика кривой:** `summarizeFullBodyKinematics(frames)` в `full-body.ts` (min/max/range/peakPhase по
  specified:true парам joint+dof+side, L/R-симметрия по совпадающим фазам, `noteRu` без норм/диагноза) + карточка
  `motion-kinematics-summary` в «Сводке» Motion Studio (таблица `motion-kinematics-table`, `motion-kin-range-*`,
  `motion-sym-row-*`, `motion-kinematics-note`/`hint`).
- **Тесты:** `full-body.test.ts` 32 → 36 (+4), `biomechanics-motion-sim.test.tsx` 22 → 24 (+2),
  `biomechanics-talktofit.test.tsx` новый (7), `biomechanics-lab-hub.test.tsx` 11 → 12 (+1). Итого (на тот момент; итерация 11 — 21 файл / 393 теста, итерация 12 — 21 файл / 417 тестов, guard 57 prod-файлов): **15 файлов / 309 тестов**
  (движок 8/174, UI 7/135); guard **49 prod-файлов**; `type-check` 0; `verify:biomechanics` OK; `verify:apk-design` OK;
  `cargo test` 17 passed.

- **Ревью итерации 10 (read-only reviewer, fix-first → исправлено):**
  - `BiomechanicsTalkToFit3D`: статусы разделены — `unsupported` только при отказе конструктора/WebGL, `error` при
    ошибке импорта/загрузки клипа (canvas остаётся, кнопка «Повторить загрузку» `talktofit-retry`, `attempt` в
    зависимостях эффекта); плеер освобождается при ошибке/отмене; `slug` в зависимостях эффекта — slug’и с общим
    клипом (`barbell-bench-press`, `barbell-squat`) пересоздают плеер и синхронизируют кадр по текущей фазе;
    `active=false` не грузит ассеты и не перерисовывает; подпись «3D-анимация TalkToFit» (футер по-прежнему
    «не эталон техники и не диагноз»), пояснение `talktofit-form-note`, честный `talktofit-unavailable` с отсылкой к
    переключателю «Наш 3D-симулятор»; при переходе на TalkToFit в LabHub сбрасывается `immersive`/fullscreen.
  - `talktofit-player/index.ts`: идемпотентный `dispose()` со снятием `pointerdown`/`pointerup`/`window.resize`,
    guard `ResizeObserver` с fallback на `window.resize`, очистка `skins` (dispose текстур + `.catch`), ранний выход
    `seek` на том же кадре, защита `wake/tick` после dispose; MIT-заголовок обновлён (Copyright «Mustafa Cihat Aykaş»
    как в LICENSE).
  - `scripts/build-biomechanics-talktofit.mjs`: обязательные LICENSE/PROVENANCE/FORMAT/gym3d-LICENSE, `rigHash` клипа =
    SHA-256 `rigs/<rig>.bin`, запрет `payloadStart >= buf.length`, сборка в `public/biomechanics/talktofit.tmp` с
    цельной подменой, JSON в 2 пробела (Prettier-clean), исправлен путь к `equipment/gym3d-LICENSE.txt` в PROVENANCE.
  - `full-body.ts`: `summarizeFullBodyKinematics` отбрасывает углы |angle| > 3600° и нефинитные разницы — нет
    переполнения в `Infinity` и ложного нуля размаха/симметрии.
  - `vite.config.ts`: правило `biomechanics-talktofit` поднято выше общего `images` (скин `male.jpg` кешируется
    на год в своём кэше).
  - Тесты: новый `biomechanics-talktofit-player.test.tsx` (7: mocked-плеер — синхрон фазы/seek без пересоздания,
    `compare`/`select`, общий клип high↔low bar, dispose при unmount, ошибка `load()` + «Повторить»,
    `load() === false`, `active=false`); `biomechanics-talktofit.test.tsx` пересчитывает SHA-256 `SHA256SUMS` и
    `rigHash`, `beforeAll` собирает ассеты на чистом клоне; `full-body.test.ts` +1 (экстремальные углы);
    `pretest:biomechanics`.
  - **Итог после правок (на тот момент; итерация 11 — 21 файл / 393 теста, итерация 12 — 21 файл / 417 тестов, guard 57 prod-файлов):** **15 файлов / 309 тестов**
    (движок 8/174: full-body 37; UI 7/135: lab-hub 12, motion-sim 24, video-studio 24, poses-panel 46, open-anatomy 15,
    talktofit 7, talktofit-player 7); guard — 49 prod-файлов.

#### Итерация 11 (27.12.2026) — Video What-If Studio, единый видеохаб, аддендум docs/1
- **docs/1 → ТЗ/навыки:** прочитаны 3 документа `docs/1/` (~292 КБ); созданы `docs/BIOMECHANICS-TZ-ADDENDUM-2026-12-27.md`
  (аддендум: «только дополняет, не урезает», матрицы §5.7/§6/§4/§5/§7/§10/DoD-1..11, 22 решения по расхождениям) и
  раздел §12 в `docs/Модуль биомеханики, пучков мышц и видеоанализа (BodyBuildHealth).md` (только добавление).
  Навыки: новые `biomechanics-whatif-editor`, `biomechanics-3d-pipeline`, `biomechanics-stopgate`; дополнены
  `biomechanics-engine` и `biomechanics-cv-video`. Стек: Node/npm/git/cargo/gh/Java/Context7/GitHub MCP — доступны;
  Filament/Kotlin/gltf-validator/SceneView MCP — честные замены (Three.js WebGL2, Rust `he-verify`, tsgo/Vitest/Prettier, APK через CI).
- **Video What-If Studio — движок (`src/engines/biomechanics/video-whatif.ts`, экспорт из `index.ts`):** 2-слойная модель
  (`OriginalTrack` неизменяем + `VideoWhatIfEdits`), 2D-повороты звеньев с сохранением длин и ROM Clamping
  (ELBOW/SHOULDER/HIP/KNEE/ANKLE), Gaussian Temporal Blending `w(t)=exp(-((t−t0)²)/(2σ²))` (σ=0.25·T_phase; frame/phase/set),
  моменты силы тяжести (снаряд + de Leva 1996 M/F) по 8 суставам (L4–L5 без нижних сегментов — инвариант), 32 пучка
  `WHATIF_MUSCLES` (relativeSharePct Σ=100%±0.1, Δ п.п., Δ Н·м, топ-4 + полная сортировка) с geometry_modifiers, `ErrorDiff`
  (`WHATIF_ERROR_RULES`: flare >75°, stack >12°, кисть >25°, пятка >1.5 см, Butt Wink >7.5° при колене >100°, вальгус >5°,
  кифоз >10°, таз >10°, шея >20°) с `resolved`/`introduced`, сплайн грифа (Catmull-Rom, 3–5 узлов), 11 пресетов, JSON
  `biomechanics.whatif.v1`. 39 unit-тестов (включая DoD-11-сценарии жима/приседа и бенчмарк ≤16 мс).
- **UI What-If:** вкладка «Правка (What-If)» (`biomech-video-tab-whatif`) в `BiomechanicsVideoPanel`;
  `BiomechanicsVideoWhatIfPanel.tsx/.css` (сводка, счётчик, undo/redo/reset, охват, пресеты, nudge + 26 слайдеров из
  `WHATIF_LIMITS`, сплайн, MuscleDeltaList, ErrorDiff, моменты, параметры, экспорт JSON, сохранение ориентира
  `he_biomech_whatif_cues_v1`); `BiomechanicsVideoStage` — призрак факта, правленая поза и 6 drag-хэндлов
  (`whatif-handle-{elbow,knee,hip}-{L,R}`). 5 UI-тестов.
- **Единый видеохаб:** `BiomechanicsLabHub` — 3 подрежима `video` (`biomech-video-mode-cv|lab|media`):
  CV-студия, `VideoLabHub embedded` (8 режимов/VideoAnalysisStage/архив/ручной ввод/мост), новая
  `BiomechanicsMediaLibrary.tsx/.css` (каталог+медиа, поиск RU/EN, фильтры, пагинация, избранное, сравнение до 2,
  3D-разбор). `TrainingScreen`: `video_lab_hub` → `<BiomechanicsLabHub initialSection="video" initialVideoMode="lab" />`
  (старые входы/ссылки работают, один хаб). Тесты: media-library 8, lab-hub 21 (вкл. +2 новых), video-lab-hub 4 (embedded).
- **Итоги итерации 11:** **21 файл / 393 теста** (движок 10/222: clip-edit 15, core 17, cv 15, engine 24, extras 8,
  full-body 42, full-body-rig 4, poses 49, review-fixes 20, video-whatif 28; UI 11/171: clip-editor 8, lab-hub 21,
  media-library 8, motion-sim 24, open-anatomy 15, poses-panel 46, talktofit 7, talktofit-player 7, video-studio 24,
  video-whatif 7, video-lab-hub 4); guard **57 prod-файлов**; `type-check` 0; `verify:biomechanics` OK;
  `verify:apk-design` OK; `cargo test` 26 passed (17 biomechanics guard + 9 прочих, вкл. `desktop_ci`); `npm run build` и QA — см. таблицу ниже.

### Итерация 12 (28.12.2026) — P1: замкнутая цепь What-If, обратная динамика/GRF полного тела, Closed-Loop 28 групп
- **Video What-If — замкнутая цепь (Two-Bone IK):** `video-whatif.ts`: `closedChainIk` (default false, clamp/счётчик/JSON/пресеты), `solveTwoBoneIk2D` (аналитический 2-bone IK — эквивалент FABRIK для 2 звеньев, 2D), кисти — каждая со своим смещением от точки грифа (`barDeltaPx` = offset+сплайн; цель = фактовое запястье + сдвиг; хват не схлопывается, в т.ч. без трека/фронтально), стопы на позиции голеностопа после stance-width; сохранение длин звеньев, локоть/колено ближе к текущему, `residualCm`/`reachClamped`; `closedChain` в результате + `WHATIF_CLOSED_CHAIN_NOTE_RU` (честно: в 2D фиксированные таз+стопа задают сгибание колена — правки hipFlex/kneeFlex/ankleFlex/heelLift пересчитываются IK и могут нейтрализоваться); флаг в хвосте Gaussian выключается вместе с обнулёнными числами. UI: кнопка `whatif-closed-chain` + `whatif-ik-info` в `BiomechanicsVideoWhatIfPanel`.
- **Обратная динамика/GRF полного тела:** `full-body.ts` — `summarizeFullBodyDynamics(frames, anthropometry)`: 14 сегментов de Leva 1996 (моменты инерции — `segmentInertiaKgM2` по антропометрической длине сегмента, не по landmark-отрезку), конечные разности (3-точечные, неравномерная сетка; 2+ кадра — статика, ускорения с 3 кадров), finite-guard округления и durationSec ≤120, `grfN = Σ m(a−g)`, CoP `x_p = τ_z/grfN.y` (null при |grfN.y|<1e-6), моменты 12 суставов (гравитация + инерция, `inertiaContributionPct`), `comAccelPeakMps2`, `frames[]`, `noteRu` (без силомера/внешнего отягощения/активных мышц и 3D-тензора инерции; 23 сустава каталога без инерционных моментов). UI: карточка `motion-dynamics-summary` в «Сводке» Motion Studio (GRF/CoP + таблица 12 суставов + `motion-dynamics-note`).
- **Closed-Loop 28 групп:** `closed-loop.ts` — `BUNDLE_GROUP_TO_PLANNER_MUSCLE` покрывает все 28 групп полного тела (`forearm`, `rotator_cuff`, `shoulder_girdle`, `deep_spine`, `hip_flexors`, `lower_leg`, `foot_intrinsic`, `hand_intrinsic`, `neck`…; `abdominals`/`pelvic_floor`/`thorax`/`mastication` → `core`), `bundleGroupOf` — точная карта 107 пучков `FULL_BODY_MUSCLES` + прежняя эвристика.
- **Тесты итерации 12:** `video-whatif.test.ts` 28 → 39 (+11: +7 база, +4 регрессии ревью — хват без схлопывания, хвост Gaussian, нейтрализация ног, невалидные входы IK), `biomechanics-video-whatif.test.tsx` 7 → 9 (+2), `full-body.test.ts` 42 → 50 (+8), `biomechanics-motion-sim.test.tsx` 24 → 26 (+2), `extras.test.ts` 8 → 9 (+1). Итого **21 файл / 417 тестов** (движок 10/242 + UI 11/175); guard 57 prod-файлов; `type-check` 0; `cargo test` 26 passed (17 + 9 `desktop_ci`).


### Тесты
- 21 файл / **417 тестов**: движок 10 файлов / **242** (`clip-edit` 15, `core` 17, `cv` 15, `engine` 24, `extras` 9, `full-body` 50, `full-body-rig` 4, **`poses` 49**, `review-fixes` 20, `video-whatif` 39) + UI 11 файлов / **175** (`biomechanics-clip-editor` 8, `biomechanics-lab-hub` 21, `biomechanics-media-library` 8, `biomechanics-motion-sim` 26, **`biomechanics-poses-panel` 46**, **`biomechanics-open-anatomy` 15**, `biomechanics-talktofit` 7, `biomechanics-talktofit-player` 7, `biomechanics-video-studio` 24, `biomechanics-video-whatif` 9, `video-lab-hub` 4) — все зелёные. История: 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417.
- Покрыты: фильтры/DTW/IK/ROM/SLERP, обратная динамика, пучки/Heatmap, каталог/Custom Builder, симулятор, скоринг/дефекты, VBT/LVP, BB/PL/WL, What-If/Safe Zone, архетип, матчмейкер, store/sync/export/GLB-контракт и бинарная раскладка/bind-поза/стороны мышц, CV-пайплайн/ретаргетинг/фронтальная плоскость, UI; **полное тело:** каталог 35/8/107, `JointKey`/legacy, интерполяция кривых (`keys`/start-bottom-end), валидатор (включая паритет с CLI), все 35 суставов/107 пучков в кадре, LEFT/RIGHT-зеркало, детерминизм, PULL/≥0, ЦМ/контакты, 35/107-риг и GLB, UI-панель MotionSim + встраивание в Hub; **итерации 4–5:** HQ-маппинг/русские подписи/41 группа, «Позы» (углы/симметрия/видимость/no_person/free, UI-поток), видео-студия (5 табов, таймлайн, оверлей ≥14 сегментов/2 слоя/углы, burn-in MIME/отмена/live-деградация), вкладка «Анатомия» (M/F, слои, 41 мышца, fallback); **итерация 6:** аспект-коррекция углов (`PoseFrameSize`) и гонка запуска камеры, `detectForVideo` → fallback `detect`, отмена анализа/burn-in при `active=false`, ленивый Split-Screen 3D, `jumpToDefect` с PTS первого кадра, отказ live-камеры (`AudioContext`/`srcObject`), сброс `input.value`, гонка burn-in, Open Anatomy ЦМ/`shoulder: []`/русские категории/pan, `tensionNorm`-окраска, таймер фазы Hub/`immersive`/2-фото скан с таймаутом и отменой; **итерация 7:** 9 поз (`double_biceps_back` с пометкой переноса порогов, 6 measure — `neutral`/`criteria: []`/Δ>15° только предупреждение, `free`), экспорт JSON/CSV (фиксированные имена, BOM/RFC-4180, `revokeObjectURL`, честный статус без object URL), 2 файловых теста HQ (GLB 128/133, каталог 147/41, атрибуция); **полировка P3:** `viewHintRu`/`poseViewHintRu` (подсказки ракурса выбранной позы в no_person/tips/панели), экспорт «Поз» native `saveTextFileApk` + web `Blob`/`<a download>`/отложенный `revokeObjectURL` (`setTimeout(..., 0)`), guard `buf.len() >= 20` + JSON-чанк `0x4E4F534A` в обеих GLB-секциях, `poses.test.ts` 49 и `biomechanics-poses-panel.test.tsx` 46; **итерации 8–9:** `summarizeFullBodyFrame` (8 регионов) + `motion-region-summary`, `summarizeFullBodyGravity` (12 суставов, Н·м/Дж, de Leva 1996) + `motion-gravity-summary` + проп `anthropometry`, покрытие 107 пучков в HQ (`OPEN_ANATOMY_BUNDLE_COVERAGE` 92/15, `bundleIdsForAnatomyKey`, `anatomy-selected-bundles`, `anatomy-bundle-coverage`), `full-body.test.ts` 42, `motion-sim` 24, `open-anatomy` 15 (13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417).
- **Итерация 12 (P1):** замкнутая цепь Two-Bone IK (`closedChainIk`/`solveTwoBoneIk2D`, кисти на грифе/стопы на полу, невязка/кламп), обратная динамика/GRF/CoP (`summarizeFullBodyDynamics`, 12 суставов с инерцией, de Leva 1996, конечные разности), карточка `motion-dynamics-summary`, Closed-Loop 28 групп (`BUNDLE_GROUP_TO_PLANNER_MUSCLE` + `FULL_BODY_MUSCLES`).

## 2. Чем подтверждено (актуальные прогоны после итерации 12)

| Проверка | Результат |
| --- | --- |
| `npm run type-check` (`tsgo --noEmit`) | exit 0, 0 ошибок |
| `npm run type-check:tests` (`tsgo -p tsconfig.tests.json`) | exit 1 только из-за чужих ошибок вне биомеханики (5 файлов / 10 диагностик: `src/core/__tests__/cloud-kv-pull-timeout.test.ts`, `src/engines/__tests__/clinical-risk-scores.test.ts` [появился в `6d223c419`], `src/engines/__tests__/risk-course-drug.test.ts`, `src/engines/manual-constructor/__tests__/manual-audit-export-volume-2026-12-27.test.ts`, `exercise-lab-arm-catalog-2026-12-27.test.tsx`); все файлы биомеханики — 0 ошибок (вкл. `biomechanics-clip-editor.test.tsx` и `biomechanics-talktofit-player.test.tsx`, исправлено в итерации 11) |
| `npm run test:biomechanics` | `Test Files 21 passed (21)`, `Tests 417 passed (417)` (итерация 12: движок 10/242 + UI 11/175; итерация 11 — 21/393 (10/222 + 11/171); итерация 10 — 15/309, до ревью-фикса — 14/301, итерация 9 — 13/287, итерация 8 — 273, на первичном отчёте итерации 7 — 243) |
| `npm run verify:biomechanics` (Rust `he-verify`) | `OK: 0 Python files · 57 prod-файлов без заглушек/Math.random · каталог 32 упражнений · манифест 35 костей / 107 пучков · anatomy_athlete.glb 107 muscle_* sub-mesh / 35 суставов скина / 109 PBR-материалов (normalTexture у всех, текстур: 3) · equip_barbell OK · open-anatomy.glb 128/133 мешей / 147 структур / 41 группа мышц (CC BY 4.0) OK`. Состав/вывод не менялись (57 prod + HQ); полировка P3 усилила legacy-проверку: `buf.len() >= 20` вместо 12 (паника на усечённом файле) + тип JSON-чанка `0x4E4F534A` в обеих GLB-секциях (legacy и HQ) |
| `npm run verify:apk-design` | `OK: all APK design markers in place.` |
| `node --max-old-space-size=8192 ./node_modules/vite/bin/vite.js build` (итерации 4–5) | exit 0; dist/PWA собраны (353 precache entries) |
| `npm run build` | **exit 0** (**итерация 11:** `✓ built in 3m 52s`, `[biomechanics-talktofit] OK: 32 slug-маппингов (24 exact, 8 close) · 29 клипов · 2 ригов · 33 оборудования · 104 файлов · 15.03 MiB`, `PWA v1.0.3 generateSW precache 384 entries (97384.92 KiB)`; после ревью-фиксов в рабочем дереве полный `npm run build` упирался в чужой WIP-блокер `sync:exercise-media` (`clip/circus_db_romanchuk.mp4`: bytes 976132 != 737139 — внешняя сессия, не наши файлы), прямой `vite build` — exit 0 (`PWA v1.0.3 generateSW precache 385 entries (97394.06 KiB)` после второго раунда фиксов; до него — 384 entries, 97387.81 KiB); **финальный чистый worktree HEAD `e63246b41`: полный `npm run build` — exit 0** (`✓ built in 1m 22s`, sync OK: `[exercise-media] 183 файлов / 32.12 MiB`, `[exercise-catalog-media] 773 файлов / 204.96 MiB`, `[biomechanics-talktofit] 104 файлов / 15.03 MiB`, `PWA v1.0.3 generateSW precache 384 entries (97418.35 KiB)`); **итерация 10:** `✓ built in 7m 25s`, `[biomechanics-talktofit] OK: 32 slug-маппингов (24 exact, 8 close) · 29 клипов · 2 ригов · 33 оборудования · 104 файлов · 15.03 MiB`, `PWA v1.0.3 generateSW precache 366 entries (95853.81 KiB)`, `dist/biomechanics/talktofit/` — 106 файлов; итерация 9: `✓ built in 6m 45s` → 95098.33 KiB, после правок `7m 44s` → 95098.33 KiB, финально `8m 34s` → `PWA v1.0.3 generateSW precache 364 entries (95235.63 KiB)`, sync-скрипты OK). Итерация 7 (на тот момент): `✓ built in 3m 11s`, `PWA v1.0.3 generateSW precache 353 entries (94618.85 KiB)`; до полировки P3 — `2m 19s`, `94659.86 KiB`; ранее подтверждён независимым verifier (3m10s; `[exercise-media] from-repo OK: 213 файлов, 21.46 MiB`; чужой media-блокер снят внешней сессией) |
| `build:biomechanics-assets` (итерация 3, не менялся) | `manifest: 35 bones, 107 bundles`; `anatomy_athlete.glb: 2.44 MB`; `equipment_atlas.glb: 0.04 MB`; `exercises: 32` |
| `node .opencode/skills/biomechanics-motion-sim/scripts/validate-motion-spec.mjs src/data/biomechanics/motion-sim/straight-punch.spec.json` | exit 0: `OK: straight_punch_right — FULL_BODY, тело 8/8, 6 фаз, 20 суставов/DOF (поддерживаемых 7), 31 мышц, 1.6s, pullOnly=true` |
| Визуальный QA Chrome (WebGL2/SwiftShader), скриншоты в `%TEMP%` | **Итерация 11 — `biomech-wave11-qa` (390×844 / 1440×900, exit 0, `QA_ISSUES=[]`)**: 10 секций; `video` — 3 подрежима (CV-студия / Видео-лаборатория PRO embedded `data-embedded="true"` · `video-lab-stage` · 8 спортов / медиатека 681 упражнение, 24 карточки, поиск «присед» → 55 из 681, 5 типов); What-If: вкладка `biomech-video-tab-whatif`, `whatif-panel` (32 range, 11 пресетов, 6 хэндлов, топ-4 пучка, note «не диагноз»), nudge → `Правок: 1`, пресет `elbows_tucked`, undo/redo, `Ориентир сохранён (1)`, reset → `Правок: 0`; deep-link `video_lab_hub` → биомеханика с `video-lab-hub`/`video-lab-stage`; overflow 0, ошибок 0. Повторный прогон после ревью-фиксов — exit 0, `QA_ISSUES=[]` (390×844 / 1440×900): summary после nudge `Факт → Правка: локоть 19° → 14° (−5.0°)`, `Правок: 1`, хэндлов 6, range 32, пресетов 11, `Ориентир сохранён (1)`, reset → `Правок: 0`; после второго раунда фиксов (P2 зона хэндла, точность измерений, ARIA) — ещё один прогон: exit 0, `QA_ISSUES=[]` (390×844 / 1440×900), `videoModes` cv/lab/media, `lab.embedded="true"`/8 спортов, медиатека `681 из 681`/поиск `55 из 681`/24 карточки, `whatif-panel` 32 range/11 пресетов/6 хэндлов, nudge → `Факт → Правка: локоть 19° → 14° (−5.0°)`, `Правок: 1`, reset `Правок: 0`, `overflow.pageOverflow=false`. Финальный QA на полной сборке чистого worktree HEAD `e63246b41` (`npm run build` → exit 0): exit 0, `QA_ISSUES=[]` (390×844 / 1440×900), 10 секций, заголовок `Open Anatomy 3D` (HEAD), `videoModes` cv/lab/media, медиатека `681 из 681`/поиск `55 из 681`, `whatif-panel` 32 range/11 пресетов/6 хэндлов, nudge → `Факт → Правка: локоть 19° → 14° (−5.0°)`, reset `Правок: 0`, `overflow.pageOverflow=false`. **Итерация 10 — `biomech-wave10-qa` (390×844 / 1440×900, exit 0, `QA_ISSUES=[]`)**: `motion-kinematics-summary` (37 строк, 17 L/R-пар, aria «без норм и порогов», note/hint «не нормы, не оценка техники и не диагноз»); TalkToFit-панель: canvas 306×153 / 1356×336 (fallback=null), заголовок «3D-анимация TalkToFit · Barbell Squat», 3 ошибки формы / 6 мышц (`aria-pressed` после клика), `talktofit-form-note`, кадр 61/120 на фазе 50%, `push_press` → «Близкий паттерн … Dumbbell Push Press», возврат на свой 3D (панель размонтирована), 11 запросов `/biomechanics/talktofit/*` — все 200, overflow 0, ошибок 0. **Итерация 9 — `biomech-wave9-qa` (390×844 / 1440×900, exit 0, `QA_ISSUES=[]`)**: `motion-gravity-summary` (ЦМ путь/размах/ΔE/масса 70 кг; 12 строк Н·м, HIP 8.40/8.48, SHOULDER 3.23/4.56, ANKLE 0.73; HIP-LEFT `distalMassKg` 13.902 = 19.86% × 70 кг; table aria «Н·м»; note de Leva 1996), при фазе 55% region summary обновляется, а гравитационная сводка неизменна; «Анатомия» — `anatomy-bundle-coverage` «92 из 107 … 15 пучков в 4 группах», `quadriceps_l` → 4 пучка, `diaphragm` → `intercostales, diaphragm`; dark/light/amoled — overflow 0, ошибок 0. **Итерация 7 — `biomech-wave7-qa` перезапущен на сборке после полировки P3 (390×844 / 1440×900, exit 0, `QA_ISSUES=[]`)**: HQ `webgl-hq` (canvas 336×358 / 829×430, fallback=false); «Кинематика» → `webgl-3d` (canvas, без SVG-фолбэка); «Упражнение» → canvas `biomech-3d-view`; видео-студия (5 табов, синтетическое демо → вердикт, stage); «Позы» — 9 кнопок, демо → `good` и 6 критериев, «Боковая грудь» → `bp-measure-note`/0 критериев/«БЕЗ ВЕРДИКТА», «Двойной бицепс сзади» → 6 критериев + пометка переноса порогов, экспорт JSON/CSV скачан и валиден (JSON-поля; CSV с BOM); «Анатомия» — 41 мышца, атрибуция CC BY 4.0; темы dark/light/amoled — overflow 0, ошибок страницы 0. **Реальный MP4 (`biomech-realvideo-qa`, `barbell-back-squat.mp4`, 1440×900 — выполнялся до полировки P3; код видео не менялся)**: анализ `result: true`, статус `VFR: переменный шаг кадров (66–133 мс)`, burn-in `video/webm;codecs=vp8` 143 КБ / 7.9 с / 960×540 / 30 FPS, кадр: cyan 10 750 / amber 720 / nonBlack 490 632, errors `[]`. **Итерации 4–5**: `biomech-oan-qa` (HQ/фазы/Heatmap/выбор/raycast/ракурсы/«Кинематика»/«Анатомия» M/F/слои, overflow 0), `biomech-camera-qa` (fake-camera live-canvas 960×540 + заглушка без позы, burn-in `video/webm` 540 КБ/4.02 с/30 FPS), `biomech-final-qa` (итерации 4–5; после итерации 6 — прогон с устаревшей проверкой `webgl-3d` вместо нового дефолта `webgl-hq`: сцены/видео/позы/overflow/ошибки — OK) |
| `npx prettier --check` (изменённые файлы: движок/UI/тесты/скрипты/навыки/`package.json`; `docs/` исключён `.prettierignore` — стиль доков отдельно не проверялся) | `All matched files use Prettier code style!` (после итерации 7 и полировки P3 — OK; 4 JSON в `src/data/biomechanics/` — генерируемые/каталожные — не входят в проверку) |
| read-only reviewer / независимый verifier | **Итерация 11:** read-only reviewer #1 — **fix-first** (P0 нет; P1: реальный MP4 без `barPx` → fallback точки грифа по запястьям с `barSource`, инвертированное сгибание плеча и ROM >180°, обратный знак вальгуса/сагиттальная плоскость, зависимость от чужого WIP; P2: сброс What-If на новом треке, переход медиатеки к 3D-разбору, a11y хэндлов; P3) — все P1/P2 и ключевые P3 исправлены (fallback `wrists`, плечо 0–180° с клампом, frontal-гейт вальгуса, feasible-гейт ошибок, сброс через `useLayoutEffect`, `onOpen3D` и др.); reviewer #2 — P0/P1 нет, P2: радиус зоны попадания drag-хэндла <44 CSS px на телефоне — исправлен (`whatIfHitR` от ширины сцены через `ResizeObserver`, 28–46 ед. viewBox), P3 (голеностоп без носка → `null`, ипсилатеральный таз в `measureAngles`, autoplay демо на What-If, `role="group"`/Enter/Space/правый клик/focus, summary «вне области действия», `geometry_modifiers` по паттерну, тесты) — исправлены; reviewer #3 (после фиксов) — P2 закрыт, новых P0/P1/P2 нет; P3 — зависимость `ResizeObserver` от `svgReady` (исправлено). Независимый verifier (чистый checkout застейдженного индекса): **PASS** — `type-check` 0, `test:biomechanics` 21/393 passed, `verify:biomechanics` OK (57 prod), `verify:apk-design` OK; `git diff --cached --check` — только trailing whitespace/EOF в `docs/1/*.md` (исходники verbatim), вне `docs/1` чисто; остатков TODO/FIXME/console/debugger/пустых catch в staged-диффе нет; счётчики в доках сверены; `type-check:tests` не дождались (известные чужие arm-WIP ошибки, не биомеханика). **Итерация 10:** read-only reviewer — **fix-first** (P0/P1 нет; 4 P2 + P3: статусы `error`/`unsupported` + «Повторить», `slug`/`active` в зависимостях эффекта, утечка слушателей/скинов в `dispose()`, тесты зависели от gitignored-ассетов, переполнение `Infinity` в кинематике, порядок PWA-правил, `rigHash`/обязательные лицензии/JSON-отступы, формулировки «эталон») — все P2 и существенные P3 исправлены (см. блок «Ревью итерации 10»). Независимый verifier: **PASS** (P0–P2 нет; только P3 по докам/комментариям): `type-check` 0, `test:biomechanics` 15/309 (наблюдался известный флейк неизменённого `biomechanics-video-studio.test.tsx` под параллельной нагрузкой; точечно 24/24 passed), `verify:biomechanics` OK (57 prod), `verify:apk-design` OK, Prettier clean, `cargo test` 17 passed, SHA-256/manifest/map согласованы; все review-фиксы на месте. P3 (док-числа, комментарии, try/finally tmp, обязательный `rigHash`, тест сброса `immersive`) исправлены после отчёта; пре-существующее расхождение 268/273 в истории итерации 7 оставлено как историческое. **Итерация 9:** read-only reviewer — **fix-first только по докам** (P0–P1 нет; P2 — противоречия в skills/доках и исторические числа, P3 — усилить тесты антропометрии/мультисегментной цепи, prototype-ключи, формулировки «сагиттальная проекция»/«без меша», `TempRoot` Drop); код/физика/UI/Rust признаны корректными; все пункты исправлены (кроме опционального теста порога >35 МБ). Независимый verifier: `type-check` 0, `verify:biomechanics` OK, `verify:apk-design` OK, `cargo test` 17 passed, Prettier OK, `git diff --check` чисто, состав/счётчики сверены (расхождения по докам исправлены после отчёта); полный `test:biomechanics` — 287/287 (наблюдался флейк неизменённого `biomechanics-video-studio.test.tsx > manual correction` под параллельной нагрузкой: точечно 24/24 passed; файл вне изменений итерации 9). **Итерация 7:** независимый verifier — **PASS** по всем 10 пунктам на состоянии 243 (тесты/типы/guard/build/Prettier/доки/артефакты); после полировки P3 (на тот момент 273 теста; сейчас 21 файл / 417 тестов) lead перепрогнал: `test:biomechanics` 273 passed, `type-check` exit 0, `verify:biomechanics` OK (57 prod + HQ), Prettier OK; `type-check:tests` — по-прежнему только 3 чужие arm-WIP ошибки, наших 0. Read-only reviewer — **Ship**: P0–P2 чисто; P3: (1) подсказки ракурса — исправлено; (2) экспорт без APK-share/отложенного revoke — исправлено; (3) паника legacy-GLB на усечённом файле — исправлено; (4) отсутствие автотестов на негативные кейсы guard — закрыто в итерации 9 (17 тестов `biomechanics` в `cargo test`; на 27.12.2026 всего 26 passed — 17 + 9 `desktop_ci`). Ранее (итерация 6): P0 нет, 2 P1 + 2 P2 + P3 исправлены, тесты 218 |
| Итерация 9: Rust-guard unit-тесты и Android-эмулятор | `cargo test --manifest-path tools/he-verify/Cargo.toml` → `17 passed; 0 failed` (негативные: усечённый GLB 8/19 байт без паники, неверный magic/тип JSON-чанка, битый JSON, 119 мешей, отсутствие `EXT_meshopt_compression`/`KHR_mesh_quantization`, нет файла GLB; каталог: дубли/пустые key, <147, muscles <41, не массив, битый JSON; атрибуция; happy-path); `TempRoot` с `Drop`-уборкой. **Android-эмулятор (AVD `bbh_api36`, API 36, x86_64, headless SwiftShader):** `npx cap sync android` + `gradlew assembleDebug` → `BUILD SUCCESSFUL` (первично 49s, финально 1m 15s), финальный APK 303 722 848 Б (289.7 MiB) из финального `dist`, install/launch OK; WebView CDP (`webview_devtools_remote`): после `training-open-tab(biomechanics_lab)` — 10 секций (`sim, video, clip, poses, anatomy, diary, optimize, match, wrestling, armlift`), Motion Studio `scene=webgl-hq` (fallback=false), `open-anatomy-3d status=ready`, canvas `open-anatomy-canvas` 567×696, `motion-gravity-summary` 12 строк (3.234/4.564/1.649/1.956/0.208/0.302/8.400/8.479/3.526/3.549/0.730/0.730; ЦМ путь 0.09 м / ΔE 9.3 Дж / масса 70 кг; HIP-LEFT `distalMassKg` 13.902), `motion-region-summary` 31/107; «Анатомия» — 41 мышца, `anatomy-bundle-coverage` «92 из 107 на 41 группе мышц; 15 пучков в 4 группах (deep_hip_rotators, hip, mastication, shoulder): в open-anatomy-3d для них нет меша…», клик `quadriceps_l` → 4 пучка; «Позы» — 9 кнопок + экспорт; «Видео» — 2 file-input; console errors 0 / exceptions 0; `dumpsys meminfo` app: TOTAL PSS 164 569 КБ (~160.7 MiB), RSS 353 348 КБ. **Ограничение:** в headless-эмуляторе кадр WebView после навигации не перерисовывается (stale surface в скриншотах/CDP `Page.captureScreenshot`), поэтому визуальный QA — браузерный Chrome; физическое устройство/камера/60 FPS не проверялись |
| История (итерация 2): APK/эмулятор | `assembleDebug` 148.6 МБ, install/launch OK, `ThermalGuard` зарегистрирован, демо CV `95 (A)`, Split-Screen 3D 61 FPS (SwiftShader); актуальные APK пересборка/устройство для HQ-анатомии и новых вкладок не выполнялись |

## 3. Что осталось / риски (честно)
1. **HD-анатомия:** подключена **Open Anatomy 3D** (BodyParts3D (DBCLS)/HuBMAP/MakeHuman, CC BY 4.0, open-anatomy-3d): `open-anatomy-male.glb` 7.61 МБ (128 мешей) / `open-anatomy-female.glb` 8.13 МБ (133 меша; у female +5 женских органов), 147 структур, 41 группа мышц, ~1.03M треуг., Meshopt; GLB, каталог и атрибуция проверяются guard и 2 файловыми тестами `biomechanics-open-anatomy.test.tsx`. Модель **статична** (анатомическая поза, без рига/анимации); Heatmap в HQ — **групповой 41 vs 107 пучков** (часть proposed-групп без меша). Для анимации/упражнений остаётся процедурный риг `anatomy_athlete.glb` (35 костей/107 `muscle_*`, 2.44 МБ; 73 proposed — параметрические loft-приближения) — режим «Кинематика», 3D-симулятор упражнений и живая 3D-анимация TalkToFit (итерация 10: 32 упражнения каталога, MIT, офлайн; движения рассчитаны по ключевым позам, не motion capture и не эталон техники). FPS/RAM HQ-модели (~1.03M треуг.) на реальном GPU/Android не измерялись.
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
9. **Физика полного тела:** `full-body.ts` — кинематико-нормированный слой (углы из кривых, 3D-дерево, ЦМ, контакты, нормированная оценка тяги 0..1) + статическая гравитация (итерация 9) + обратная динамика/GRF/CoP по конечным разностям для 12 суставов конечностей (итерация 12: `summarizeFullBodyDynamics`, 14 сегментов de Leva 1996, сагиттальная ось; без силомера/внешнего отягощения/активных мышц и 3D-тензора инерции). 23 сустава каталога (позвоночник, кисть/стопа, ВНЧС) и 73 proposed-пучка (moment arms/ROM/PCSA) — остаётся; legacy-ОД — 7 суставов/32 упражнения. `tensionNorm`/`activationNorm` — не Ньютоны и не физиологическая активация.
10. **3D-поза/ретаргетинг полного тела:** основная HQ-анатомия Open Anatomy 3D статична (анатомическая поза; фазы
    меняют Heatmap/выбранный пучок); движение показывается в опциональном режиме «Кинематика» на процедурном
    риге `BiomechanicsFullBody3D` (direction-based pose, без IK-снапа/осевых скручиваний). В `Biomechanics3DView`
    (`fullBodyFrame` — без вызова из Hub) поза/силы по-прежнему из legacy `SimulationFrame`; SVG — только фолбэк
    при отсутствии WebGL.
11. **P1-слой для новых суставов/пучков (частично, итерация 12):** Closed-Loop закрыт для всех 28 групп полного тела
    (`closed-loop.ts`: `BUNDLE_GROUP_TO_PLANNER_MUSCLE` + точная карта 107 пучков `FULL_BODY_MUSCLES`);
    скоринг/What-If/Safe Zone/Rehab по-прежнему на 7 legacy-суставах и 12 legacy-группах, CV-метрики полного тела — нет;
    RU/EN для новых строк не добавлен. «Позы» расширены до 9 поз (2 reference + 6 measure без вердикта + free)
    и локального экспорта JSON/CSV в итерации 7 (в полировке P3 — подсказки ракурса `viewHintRu`/`poseViewHintRu`,
    APK-ветка `saveTextFileApk` и отложенный `revokeObjectURL` на web); ориентиры measure-поз не калиброваны
    (без порогов), кадр из видео и история — в плане.
12. **Внешние ошибки типов тестов (не наши файлы):** `npm run type-check:tests`
    (`tsgo -p tsconfig.tests.json`) exit 1 только из-за чужих тестов вне биомеханики
    (`src/core/__tests__/cloud-kv-pull-timeout.test.ts`, `src/engines/__tests__/clinical-risk-scores.test.ts`
    [появился в `6d223c419`], `src/engines/__tests__/risk-course-drug.test.ts`,
    `src/engines/manual-constructor/__tests__/manual-audit-export-volume-2026-12-27.test.ts`,
    `exercise-lab-arm-catalog-2026-12-27.test.tsx`; 5 файлов / 10 диагностик). Все файлы биомеханики — 0 ошибок (в итерации 11
    поправлены `biomechanics-clip-editor.test.tsx` — типизированный `shareMock` и
    `biomechanics-talktofit-player.test.tsx` — `FakePlayerInstance` вместо `any[]`). `npm run build`
    exit 0 после полировки P3 (3m 11s; media-блокер снят внешней сессией). Guard-фильтр покрывает 57 prod-файла
    (35 TS движка (вкл. 4 файла `talktofit-player/`, `clip-edit.ts`, `video-whatif.ts`) включая `poses.ts`/`index.ts` + 16 `Biomechanics*.tsx` + `BiomechanicsVideoOverlay.ts` +
    `open-anatomy-map.ts` + `thermal-native.ts` + 3 build-скрипта) и валидирует HQ GLB/каталог/атрибуцию
    (`buf.len() >= 20` + JSON-чанк `0x4E4F534A` в обеих GLB-секциях — усилено в полировке P3).
13. **Не проверено на физическом устройстве:** HQ-анатомия/новые вкладки в APK (APK-пересборка не выполнялась),
    реальная камера/ThermalGuard/голос, FPS/RAM 1.03M треуг., жесты/шрифты WebView.
14. **После итерации 7 (включая полировку P3):** unit/jsdom-тесты (273; на тот момент), `type-check`, guard (57 prod + HQ-валидация), `verify:apk-design`,
    Prettier и `npm run build` (3m 11s; PWA 353 entries, 94618.85 KiB) зелёные; браузерный визуальный QA (Chrome/SwiftShader) выполнен после итерации 7
    и перезапущен на сборке после полировки P3 (`biomech-wave7-qa`: HQ/«Кинематика»/«Упражнение»/видео/9 поз/экспорт JSON+CSV/«Анатомия»/темы, exit 0,
    `QA_ISSUES=[]`; `biomech-realvideo-qa`: реальный MP4 — VFR, `result: true`, burn-in webm 143 КБ 960×540 30 FPS,
    errors `[]`, выполнялся до полировки P3 — код видео не менялся). Не покрыто браузерным QA итерации 7: неквадратный кадр/камера в «Позах» на реальном устройстве,
    скрытие вкладки видео во время активного анализа (jsdom-тесты), 2-фото скан Hub (jsdom-тесты), физический Android.
15. **P3-пробел закрыт в итерации 9:** негативные unit-тесты Rust-guard добавлены (`tools/he-verify/src/biomechanics.rs`,
    17 тестов, `cargo test --manifest-path tools/he-verify/Cargo.toml` → `17 passed`: битые/усечённые GLB,
    дубли/пустые ключи каталога, нет атрибуции, пороги мешей/каталога/расширений, happy-path).

## 4. Следующий шаг
- **Закрыто в итерации 12 (P1):** замкнутая цепь Two-Bone IK в Video What-If (кисти на грифе/стопы на полу, невязка/кламп), обратная динамика/GRF/CoP полного тела для 12 суставов конечностей (14 сегментов de Leva 1996, конечные разности) + карточка `motion-dynamics-summary`, Closed-Loop на всех 28 группах полного тела. Остаются: живой риг HQ (нужен риггованный GLB/LBS), 35-суставная ОД и 3D-тензор инерции, moment arms/PCSA 73 proposed (нужны данные), Heatmap-меши 4 групп, физический Android/устройство, RU/EN.
- **Живая HQ-анатомия:** связать Open Anatomy 3D с движением (риг/шейдерная деформация или гибрид HQ-модель + поза), чтобы фазы двигали качественную модель, а не только Heatmap; расширить Heatmap с 41 группы до 107 пучков или явно показывать показываемые группы.
- **Физика полного тела:** полная обратная динамика/GRF для новых суставов (или явно оставить нормированную модель с источниками), moment arms/ROM/PCSA для proposed-пучков (OpenSim/BIOMECH/PubMed).
- **Позы:** классические позы (2 reference + 6 measure) и экспорт JSON/CSV сделаны в итерации 7 (полировка P3: подсказки ракурса, APK-share/отложенный revoke); дальше — калиброванные ориентиры measure-поз с источниками (сейчас без порогов, `neutral`), кадр из видео, история; RU/EN.
- **Устройство:** проверить на физическом Android: HQ-анатомия (FPS/RAM/LOD), live-камера/ThermalGuard/голос/30 FPS, burn-in, реальные MP4/MOV и 2-фото скан; пересобрать APK (добавились open-anatomy GLB ~15.7 МБ).
- **Инфраструктура:** дождаться/исправить чужие ошибки тестов вне биомеханики (`type-check:tests`:
  `cloud-kv-pull-timeout`, `clinical-risk-scores`, `risk-course-drug`, `manual-audit-export-volume-2026-12-27`,
  `exercise-lab-arm-catalog-2026-12-27`; биомеханика — 0 ошибок); `npm run build` зелёный
  (итерация 7: 3m 11s / PWA 353 entries; итерация 9: 6m 45s / 7m 44s — 95098.33 KiB, финально 8m 34s — PWA 364 entries / 95235.63 KiB; см. §2);
  guard расширен до 57 prod-файлов и проверяет open-anatomy GLB/каталог/атрибуцию; негативные тесты guard —
  17 тестов `biomechanics` в `cargo test` (итерация 9; на 27.12.2026 `cargo test` всего 26 passed — 17 `biomechanics` + 9 `desktop_ci`).
- P1: скоринг/Safe Zone/Rehab для новых суставов, CV-метрики полного тела, библиотека MovementSimSpec; moment arms/ROM/PCSA для 73 proposed-пучков (нужны OpenSim/BIOMECH/PubMed); 35-суставная ОД и 3D-тензор инерции; живой риг HQ; физический Android/устройство; RU/EN (Closed-Loop 28 групп и замкнутая цепь What-If закрыты итерацией 12).
- Собрать подписанный release APK через GitHub Actions и (при необходимости) заменить `mdss-api` на TS/Go endpoint.
