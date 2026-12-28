---
name: biomechanics-cv-video
description: 'On-device CV/видео-пайплайн биомеханики BodyBuildHealth: импорт MP4/MOV, MediaPipe Pose 33 точки и world_landmarks (локальные WASM/model в public/mediapipe; detectForVideo для кадров с монотонным PTS), калибровка px→см, гибридный трекер грифа (Hough/Lucas–Kanade/ZNCC/Kalman/wrist fallback), cv-pipeline (PTS/VFR, One Euro, окклюзия, Subject Lock, Smart Set Detector, VBT, обратная динамика, дефекты, CoP, L/R, CSV-телеметрия; additive identification/repAnalysis), cv-rep-analysis.ts + video-analysis-profiles.json (профили, 4 фазы повтора, тайминги, чек-лист 0–100, cue; docs/2 дополнение), live.ts (ThermalGuard 30→20 FPS, live VBT, HeSpeech + web fallback, analyzeDualProjection), EN видео-студии biomechanics-cv-en.ts, видео-студия BiomechanicsVideoPanel + Stage + Overlay (5 табов, таймлайн, чёткие двухслойные линии live/burn-in 960×540, карточка повторов, HUD, showNumbers, fake-camera QA). Используй, когда меняешь cv-bar-tracker.ts, cv-pipeline.ts, cv-rep-analysis.ts, live.ts, video-capture.ts, synthetic-tracks.ts, pose-engine/mediapipe-ассеты, BiomechanicsVideoPanel.tsx, BiomechanicsVideoStage.tsx, BiomechanicsVideoOverlay.ts, BiomechanicsVideoStudio.css, biomechanics-cv-en.ts, video-analysis-profiles.json, или спрашивают про «видеоанализ/трекинг грифа/VBT по видео/калибровку/окклюзию/Split-Screen/live-камеру/чёткие линии оверлея/burn-in/Thermal Guard/двухпроекционный отчёт/повторы видео/чек-лист».'
---

# Biomechanics CV & Video: on-device видеоанализ «Моё видео» и Live VBT

Навык ведёт CV/видео-слой «Биомеханика-лаборатории»: от импорта ролика до оценки техники, VBT-метрик, Split-Screen 3D, live-камеры, видео-студии и экспорта. Всё считается локально в
`src/engines/biomechanics/{cv-pipeline,cv-bar-tracker,cv-rep-analysis,live,video-capture,synthetic-tracks}.ts`, `src/data/biomechanics/video-analysis-profiles.json`, `src/engines/cv/{pose-engine,video-frame-sampler,mediapipe-assets}.ts` и
`src/ui/screens/TrainingScreen_parts/BiomechanicsVideoPanel.tsx` + `BiomechanicsVideoStage.tsx` + `BiomechanicsVideoOverlay.ts` + `BiomechanicsVideoStudio.css` + `biomechanics-cv-en.ts`.

## Когда применять

- «Импорт MP4/MOV», «видеоанализ приседа/жима/тяги», «оценка техники по видео», «вердикт/дефекты», «VBT по видео», «MCV/Velocity Loss/1ПМ по скорости».
- «MediaPipe Pose», «33 точки», «world_landmarks», «локальные WASM в `public/mediapipe`», «калибровка px→см», «трекинг грифа/диска», «`detectForVideo` для кадров».
- «Hough/Lucas–Kanade/Kalman/wrist fallback», «PTS/VFR», «One Euro», «окклюзия суставов», «Subject Lock», «Smart Set Detector», «CoP», «асимметрия L/R», «CSV-телеметрия».
- «Live VBT», «камера в реальном времени», «ThermalGuard», «30→20 FPS», «голос/бипы», «HeSpeech», «вторая проекция / 360° отчёт Side+Front», «Split-Screen 3D», «ручная микрокоррекция», «burn-in видео».
- «Видео-студия», «чёткие линии скелета», «двухслойный оверлей», «fake-camera QA», «960×540 burn-in», «6 табов инспектора».
- Любые правки `cv-*.ts`, `live.ts`, `video-capture.ts`, `synthetic-tracks.ts`, `BiomechanicsVideoPanel.tsx`, `BiomechanicsVideoStage.tsx`, `BiomechanicsVideoOverlay.ts`,
  `BiomechanicsVideoStudio.css`, `src/engines/cv/{pose-engine,video-frame-sampler,mediapipe-assets}.ts`, `public/mediapipe/*`.

## Связка с другими навыками

- 3D-сцена/Split-Screen/UX — `biomechanics-3d-ui`; движение и фазы — `biomechanics-motion-sim`; риг/GLB/анатомия — `body-map`; тесты/QA/эмулятор — `biomechanics-testing-qa`.
- Для любых задач в `src/engines/biomechanics/**`, `BiomechanicsLabHub/3DView/VideoPanel`, `public/models/anatomy_athlete.glb`, `public/biomechanics/*` загружай также `biomechanics-motion-sim` +
  `body-map`.

## Жёсткие правила

- **R1:** 0 Python-файлов в репозитории; генераторы, тесты и проверки — только Node.js/TypeScript.
- **R2 (offline/privacy):** видео и расчёты остаются на устройстве. В APK MediaPipe берётся из локального бандла (`public/mediapipe`); в web `mediapipe-assets.ts` сначала проверяет локальные файлы запросом
  `GET Range: bytes=0-0` (без `HEAD`), и только при их отсутствии откатывается на CDN версии 1.0.1. Для строгого офлайна не удаляй `public/mediapipe` (`npm run sync-mediapipe-assets`). Синхронизация
  опциональна и по умолчанию выключена; видео не выгружается (`videoBackupEnabled: false`), отправляются только JSON-метаданные ≤30 КБ UTF-8 на подход. Сеть для анализа не требуется.
- **R3 (детерминизм/чистота):** `synthetic-tracks.ts` без случайных величин; одинаковые кадры и опции дают одинаковый результат (`resetCvPipelineCaches()` вызывается в начале `analyzeVideoSamples`).
  Guard — Rust CLI `tools/he-verify/src/biomechanics.rs` (`npm run verify:biomechanics`, 67 prod-файлов: 39 TS
  движка (вкл. 4 файла `talktofit-player/`, `clip-edit.ts`, `video-whatif.ts`, `rom-reference.ts`, `muscle-source-registry.ts`, `hmr-retarget.ts`, `cv-rep-analysis.ts`) включая `poses.ts`/`index.ts` + 4 data `.ts` (`arm-anatomy-map`, `arm-muscle-meshes`, `human-muscle-rig-map`, `open-anatomy-map`) + 20 UI (18 `Biomechanics*.tsx` + `BiomechanicsVideoOverlay.ts` + `BiomechanicsI18n.ts`; lowercase `biomechanics-*.ts` вкл. `biomechanics-cv-en.ts`/`biomechanics-motion-en.ts` guard-регексом `Biomechanics[A-Za-z0-9]*` не считаются; `video-analysis-profiles.json` не считается) + `thermal-native.ts` + 3 build-скрипта) —
  запрещает `Math.random()`, маркеры незавершённости и нереализованные исключения в проверяемом
  production-модуле (включая CV-файлы, `BiomechanicsVideoPanel.tsx`, `BiomechanicsVideoStage.tsx`,
  `BiomechanicsVideoOverlay.ts`); также валидирует HQ-анатомию (GLB 128/133, каталог 147/41, атрибуция CC BY 4.0).
- **Оверлей/линии:** для кадров и live используется один и тот же `BiomechanicsVideoOverlay.ts` (`drawPoseOverlay`):
  14 пар, 2 слоя (тёмная подложка + cyan `#38bdf8`), amber-суставы `#f5b942`, тёмные капсулы углов
  (Колено/ТБС/Голеностоп/Локоть/Плечо), ось/гриф/траектория/пол/статус, `uiScale`, честная заглушка
  «Поза не распознана…» без выдуманных линий.
- **Честность:** нет позы/калибровки/повторов — предупреждение и остановка анализа, без подмены синтетикой (синтетика — только явные демо-кнопки). Не выдумывай пороги и числа: новые пороги — только с
  источником (`research`/evidence) или с явной пометкой «модельная/скрининговая эвристика».

## Пайплайн

### 1. Захват и поза

- `BiomechanicsVideoPanel.tsx`: file input `accept="video/mp4,video/quicktime,video/*"` (основной ролик и вторая фронтальная проекция), `URL.createObjectURL` с `revokeObjectURL` при размонтировании; file-input сбрасывает `value`, чтобы повторный выбор того же файла снова вызвал `change`.
  `active=false` (скрытая секция) ставит видео на паузу, останавливает live и отменяет текущий анализ файла/второй проекции и burn-in (`abortRef`/`frontAbortRef`/`burnAbortRef`): `busy`/`progress`/`status` сбрасываются, поздние промисы игнорируются, objectURL сохраняются для возврата; unmount отменяет `AbortController` обеих анализов, останавливает live и освобождает URL.
- `video-capture.ts`: `sampleVideoWithWorldLandmarks(video, opts)` — `waitForVideoMetadata` (таймаут 6 с), singleton `getPoseLandmarker()`, `sampleVideoFrames` с `maxDim=640`, `targetFps=15`,
  `maxFrames=180`; `mapRawLandmarks` добивает массив до 33 точек (нет координат → `visibility: 0`, нет visibility → 0.9); кадр хранит `tMs`, `width`, `height`, `landmarks` и `worldLandmarks` (метры,
  3D) для кватернионного ретаргетинга; `detectForVideo` вызывается с монотонным `nextPoseTimestampMs()`. Без видео/MediaPipe — пустой результат без исключения.
- `pose-engine.ts`: `@mediapipe/tasks-vision@1.0.1`, `PoseLandmarker` в `runningMode: 'VIDEO'`, `numPoses: 1`, пороги детекции/присутствия/трекинга 0.5, `delegate: 'GPU'` → fallback `'CPU'`; один
  экземпляр на приложение (`pose_landmarker_lite.task` ≈5.5 МБ + WASM в `public/mediapipe/wasm`). Для кадров
  используется `detectForVideo(canvas, nextPoseTimestampMs())` (единый монотонный аллокатор PTS), `detect()` —
  только fallback; прежний баг VIDEO-режима исправлен в видео-студии, вкладке «Позы» и 2-фото скане Hub.
- `runFileAnalysis`: приоритет — семплер с `world_landmarks` (≥3 кадров); иначе fallback
  `analyzeVideoWithWorker(video, liftForSlug(slug), onProgress, { athleteHeightCm, maxFrames: 180, targetFps: 15, signal })` (2D landmarks + `barPx`); если кадров нет — сообщение «Поза не распознана…
  Анализ без псевдо-данных остановлен». Прогресс 3–95% → 100%.

### 2. Калибровка px→см (`cv-bar-tracker.ts`)

- Приоритет 1 — диск: `scaleFromDisc(diameterPx, 450|400|350)` → `source: DISC_450|DISC_400|DISC_350`.
- Приоритет 2 — рост: `scaleFromHeight(heightCm, pixelHeight)`; в пайплайне высота силуэта = размах нос→лодыжка ×1.06 по кадрам с позой. Приоритет 3 — отрезок: `scaleFromSegment(pixelLength, knownCm)`.
- Нет данных → `cv-pipeline` берёт `heightCm / (height * 0.85)` с предупреждением «Калибровка приближённая…»; `source === 'UNKNOWN'` при нулевом масштабе. Live-режим калибрует по высоте нос→нижайшая
  видимая лодыжка, если `pixelHeight > 0.25 * dh`.

### 3. Трекер грифа (`cv-bar-tracker.ts`)

- `trackBarHybrid(frames, seed)` — детерминированный гибрид без весов (0 МБ): `mode: 'auto' | 'tap' | 'wrist_fallback'`.
- `auto`: `detectHoughCircles` (Sobel-грани, голосование по центрам, поддержка радиуса; по умолчанию `minRadius≈4%`, `maxRadius≈20%` от меньшей стороны, `edgeThreshold=60`, `voteThreshold=10`, до 3
  пиков) + шаблон 11–41 px. `tap`: инициализация 1-Tap по точке (нормированные <1.5 или px), радиус по умолчанию `0.06 * min(w,h)`.
- Покадрово: `lucasKanadeTrackPoint` (окно 7, 4 итерации, `maxDisplacement ≥ 8 px` или 10% кадра; `confidence` из обусловленности матрицы и минимального собственного значения — на плоских участках
  низкая) + уточнение `matchTemplateGray` ZNCC каждый 3-й кадр (`score ≥ 0.45`, радиус поиска 10 px) + `KalmanFilter2D` (постоянная скорость, `q=0.02`, `r=0.08`).
- Окклюзия: `lostFrames > 3` и видны запястья → центр запястий (взвешенно по visibility, `LEFT_WRIST` 15 / `RIGHT_WRIST` 16, `confidence = 0.35 × wc.confidence`), `> 12` → удержание Калмана (`0.15`),
  иначе кадр помечается `occluded: true` (`confidence 0.2`). Источники: `HOUGH|TAP|LK|TEMPLATE|KALMAN|WRIST`; шаблон обновляется при уверенном совпадении.
- В пайплайне: внешний `barPx` (прорехи — кубическим сплайном) → гибридный трекер при наличии `gray` → fallback на взвешенный центр запястий (предупреждения «Диск не найден…» / «Трек грифа:
  fallback…»). Ручные правки: `barDeltaPx` накапливается как дельта поверх автотрека (`source: "<AUTO>+MANUAL"`), `barPx` — жёсткий оверрайд. `convertBarTrackToCm` переводит px в см от середины стопы
  и пола.

### 4. `analyzeVideoSamples` (`cv-pipeline.ts`)

1. **PTS/VFR и ручные правки.** Сортировка по `tMs`; обрезка сета до `maxDurationMs` (по умолчанию 60 000 мс); предупреждения о немонотонных PTS и VFR (`max dt / min dt > 1.5`); `dt` всегда по PTS.
   `markManualCorrection` (tolerance 17 мс, иначе ближайший кадр): `jointPx`, `barPx`, `barDeltaPx`, `floorLineYPx`; правки применяются до фильтрации и сопровождаются `manualEdited`.
2. **Сглаживание и окклюзия.** `smoothLandmarks` (One Euro-подобный фильтр: `minCutoff 1.5 Гц`, `beta 0.02`, только `visibility ≥ 0.5`); `reconstructOccludedPoses` восстанавливает узлы
   `visibility < 0.5` кубическим сплайном (Catmull-Rom). Кадр окклюзионный, если скрыт любой из `[11,12,23,24,25,26,27,28]`; при `>40%` таких кадров — `massLoss` и предупреждение «данные не
   штрафуются; переснимите ракурс/свет».
3. **Ракурс и валидность.** `world_landmarks` → `projectToSagittalPlane` (глобальная вертикаль, первый валидный кадр задаёт азимут и сторону); `planeView`: явный `opts.plane` либо азимут `≤25°`
   SAGITTAL, `<65°` DIAGONAL, иначе FRONTAL. `planeValidityMatrix`: 15 сагиттальных + 7 фронтальных метрик + `combined360`; значения `VALID` / `LOW_PRECISION` (диагональ) / `N/A`. Для
   SAGITTAL/DIAGONAL углы берутся из `computeAnglesFromSagittalPoints` по проекции world (кроме окклюзионных и ручных кадров — их world-данные не перетирают).
4. **Subject Lock.** `selectSubjectRoi(candidates, prev, frameW)`: IoU с прошлым ROI ≥0.2, на первом кадре — самый центральный и крупный силуэт; потеря → предупреждение,
   `subjectLock.mode: 'auto' | 'roi'`.
5. **Трек и координаты.** Гриф в см относительно `originXPx` (медиана лодыжек) и пола (максимум y пяток/лодыжек + 2 px либо `floorLineYPx`).
6. **VBT.** `analyzeVbt` (`vbt.ts`): One Euro по координатам → Savitzky–Golay производные (окно 7, полином 2) по фактическим PTS; повторы, MCV, Velocity Loss, RIR, 1ПМ (`estimateOneRmFromVelocity`:
   `LVP` при ≥2 точках load–velocity разминки, иначе `VELOCITY_SINGLE`, иначе `NONE`).
7. **Динамика, мышцы, ретаргетинг.** Сегменты из антропометрии → `computeInverseDynamics` (Top-Down Newton–Euler: моменты, L4–L5 compression/shear, PFJ, tibiofemoral shear, bar whip); активации
   `computeMuscleActivations` (34 пучка, `activation` + `normLength`); `world_landmarks` → `modelLandmarksFromWorld` (базис тела из самих точек, без 90°-поворота на фронтальном видео) →
   `retargetPoseToQuaternions` (14 `HUMANOID_BONES`; 3D-риг — 35 костей, недостающие получают identity относительно родителя; SLERP `smooth 0.35`, ROM clamp `KNEE [20,180]`, `ELBOW [0,180]`) + `estimateRootOffsetModel` → `frame.retarget` для Split-Screen.
8. **Дефекты и оценка.** `computeTechniqueScore` + `detectTechniqueDefects` (плоскость, дисциплина, rehab-флаги, темп первого повтора: эксцентрика/концентрика/пауза/отбив). Во фронтальной плоскости
   ROM-компонент исключается из суммы с перенормировкой весов (не обнуляет балл); прокси Butt Wink — превышение фактического наклона корпуса над ожидаемым `torsoLeanDeg` при сгибании колена >100°.
9. **Кроме позы.** Вальгус считается только для FRONTAL/DIAGONAL/SIDE_FRONT (медиальное отклонение колена от линии бедро–лодыжка); отрыв пятки — от базовой линии самой низкой пятки; CoP — проекция
   середины таза на линию пятка–носок (`toeDiveWarning` при `maxAlong > 0.85`, предупреждение «клевок на носки»); асимметрия L/R по углам коленей, сдвиг таза mid-hip↔mid-ankle, наклон плеч;
   `loadSplit` осмыслен только во FRONTAL/SIDE_FRONT (в остальных — 50/50).
10. **Результат `CvAnalysisResult`.** `frames` (углы, `trunkFromVerticalDeg`, `kneeValgusDeg`, `heelLiftCm`, `lumbarDeltaDeg`, `dynamics`, `activations`, `bundleNormLengths`, `occluded`, `source`,
    `retarget`), `vbt`, `score`, `defects`, `verdict`, `calibration`, `planeView`, `validity`, `subjectLock`, `bilateral`, `cop`, `warnings`, `frameTimestampsMode: 'PTS_VFR'`, `durationMs`,
    `medianFrameDtMs`, `meanFps`, `oneRmEstimateKg`/`oneRmEstimateMethod`, `safeZone` (при `rehabActive`). CSV: `telemetryCsvHeader()` / `telemetryRowsToCsv()` — `PTS_ms`, `bar_x_cm`, `bar_y_cm`,
    `knee_deg`, `hip_deg`, `ankle_deg`, `l4l5_moment_nm`, `hip_moment_nm`, `knee_moment_nm`, `l4l5_compression_n`, `l4l5_shear_n`, `pfj_n`, `bar_velocity_mps`, `bar_power_w`,
    `muscle_activation_pct_json`. Ручная правка: `applyManualCorrection` / `applyManualCorrectionWithFrames` пересчитывают всё с нуля.
11. **Smart Set Detector.** `smartSetDetector(samples, { maxDurationMs = 60 000, trimMs = 250 })`: порог скорости 0.08 норм.ед./с, замыкание пауз ≤4 сэмплов (~2 с при 1–2 FPS), длиннейший блок
    движения, уверенность `min(0.98, 0.5 + moveRatio*0.5)`; без движения — весь ролик с уверенностью 0.2. Функция экспортируется и покрыта тестом, но в `BiomechanicsVideoPanel` сейчас не вызывается —
    не выдавай её за активную автообрезку.

### 5. `live.ts` — Live VBT, Thermal Guard, голос, две проекции

- `liveGuardState`: норма — 30 FPS; `MODERATE` и выше — 20 FPS; `SEVERE/CRITICAL/SHUTDOWN` — 15 FPS; батарея `<15%` без зарядки — `min(fps, 20)`; при `cameraActive` `render3dActive: false`,
  `lightweightHud: true`, `audioFeedbackEnabled` (кроме `SHUTDOWN`); `throttled: fps < 30`.
- `thermalStatusFromLatency(baselineMs, emaMs)`: `MODERATE` при `ema > max(45, baseline*1.45)`, `SEVERE` при `ema > max(70, baseline*2.0)`; `mergeThermalStatus` берёт более горячий статус из нативного
  `ThermalGuard` (`PowerManager.getCurrentThermalStatus`, API 29+, `readThermalStatus` с таймаутом 400 мс, вне APK/jsdom → `null`) и латентностной эвристики.
- `LiveVbtTracker`: One Euro (`minCutoff 1.2`, `beta 0.02`), `minVelocityMps` по умолчанию 0.06, `minRepDurationMs 120`, фазы `IDLE → DESCENDING → ASCENDING`; на завершении повтора считает MCV, ROM,
  паузу, Velocity Loss (цель 20% по умолчанию), отдаёт `cue`/`stop`; `buildLiveVbtCues` формирует реплики «0.64…» / «0.49 — стоп!»; `planMetronomeCues`, `depthFeedbackCue` (880 Гц — глубина
  достигнута, 220 Гц — нет).
- `speakCueQueue`: неблокирующий вызов нативного `nativeSpeak` (плагин `HeSpeech` из `src/core/speech-native.ts`, `ru-RU`, rate 1.05); при отказе/вне APK — `window.speechSynthesis` fallback.
- `analyzeDualProjection(side, front)`: `validity = planeValidityMatrix('SIDE_FRONT')`, дефекты обеих проекций, `combinedScore` = среднее оценок (округление до 0.1), `summary` 360°.
- Live-цикл панели: `getUserMedia({ video: { facingMode: 'environment', width: 1280, height: 720 }, audio: false })`; `AudioContext` создаётся синхронно в жесте пользователя и сразу `resume()`, иначе
  beep-сигналы (sine 880/440/330 Гц, gain 0.06, 0.12 с) будут беззвучны; **canvas 960×540**, тот же
  `drawPoseOverlay` (чёткие двухслойные линии cyan/amber, капсулы углов, `uiScale`); нативный thermal
  опрашивается раз в секунду; `targetFps` из guard; токен сессии отменяет устаревшие запуски; `stopLive`
  отменяет rAF, останавливает треки, закрывает `AudioContext` и очищает `srcObject`. Ранний отказ запуска
  live (нет Pose Landmarker / canvas / video) тоже закрывает `AudioContext` попытки и чистит
  `video.srcObject`, оставляя честный статус. На время live 3D-сцена приостановлена (Light HUD).

### 6. Видео-студия: `BiomechanicsVideoPanel.tsx` + `BiomechanicsVideoStage.tsx` + `BiomechanicsVideoOverlay.ts`

- UI переписан в студию (`BiomechanicsVideoStudio.css`): импорт основного и фронтального видео, анализ
  on-device (сначала `world_landmarks`, затем worker), демо-треки (эталонный присед, Butt Wink, фронтальный
  вальгус 9 см, жим с паузой 0.5 с и с отбивом), 6 табов инспектора
  (`Оценка`/`Дефекты`/`Метрики`/`3D Split-Screen`/`Данные`; `role=tablist`, Arrow/Home/End,
  `biomech-video-tab-*`/`biomech-video-tabpanel-*`), сцена `BiomechanicsVideoStage`
  (`biomech-video-stage`/`biomech-scene-svg`: видео/синтетика, скелет/гриф/HUD, подписи углов), таймлайн
  `biomech-video-timeline` (кадры/дефекты/повторы/фазы, Play/Pause `biomech-video-play`, шаг кадров,
  переход к дефекту), ручная микрокоррекция ±5 px X/Y (`applyManualCorrectionWithFrames`), экспорт
  CSV/JSON/SVG/PDF/PNG (`shareBiomechFile`), Split-Screen 3D (`Biomechanics3DView` с `retarget`; без world —
  синхронизация по фазе; монтируется ТОЛЬКО при `activeTab === 'scene3d'`, чтобы не создавать WebGL/GLB на
  других табах), Side+Front (`analyzeDualProjection`), Live VBT-карточка, Safe Zone-блок. `jumpToDefect`:
  `currentTime = ((frames[0]?.tMs ?? 0) + d.timestampMs)/1000` (PTS первого кадра + относительный
  `timestampMs`), подпись «+{ms} мс от начала разбора» (без «PTS»).
- `BiomechanicsVideoOverlay.ts`: `drawPoseOverlay` (14 пар, 2 слоя: тёмная подложка + cyan `#38bdf8`
  lineWidth 4–6 px, amber-суставы `#f5b942`, тёмные капсулы углов Колено/ТБС/Голеностоп/Локоть/Плечо,
  ось/гриф/траектория/пол/статус, заглушка «Поза не распознана — встаньте в кадр полностью…», `uiScale`),
  `computeOverlayAngles`, `containFitRect`. Используется и в кадре, и в live, и в burn-in.
- Burn-in: `recordBurnInCanvas` — скрытый canvas **960×540, 30 FPS**, гибрид rAF + `setInterval` (страховка),
  MIME `video/mp4` → `video/webm;codecs=vp8,opus` → `video/webm` с проверкой blob (отбраковка пустого/без
  кадров), кадр `<video>` по `currentTime` или синтетическая сцена + оверлей, отмена на скрытии (`active=false`)
  и unmount (`AbortController`), без `MediaRecorder`/`captureStream` — честное сообщение, файл не подменяется.
  Гонка двух burn-in запусков: `isCurrent = () => burnAbortRef.current === ctrl` — `exportMsg`/`burning` и refs
  обновляет только актуальный запуск, поздний share старого не перетирает новый.
  «В дневник биомеханики» → `saveAnalysisSession`; `planCompetitionAttempts` — при наличии 1ПМ.

## Ограничения (честно)

- Вальгус, отрыв пятки, lumbar delta/Butt Wink, CoP и loadSplit — **скрининговые эвристики по 2D/3D-позе, не медицинская диагностика**. Показывай как биомеханические ориентиры; не выдумывай
  пороги/числа. Вкладка «Позы» (`biomechanics-3d-ui`) — отдельная скрининговая оценка, не судейская и не медицинская.
- Диагональ/фронтал ограничивают валидные метрики (`LOW_PRECISION`/`N/A`); окклюзия >40% — предупреждение без штрафа; неизвестная калибровка — приближённый масштаб с предупреждением.
- VFR: тест 30/120/60 fps допускает ошибку vy <15% и ay <20% (цель интеграционного плана — ≤1.5%); One Euro/SG требуют прогрева на первых кадрах.
- Реальная Android-камера/ThermalGuard/30 FPS и голос на устройстве не проверялись (эмулятор без камеры;
  логика покрыта тестами/fallback'ами). Fake-camera Chrome QA: 960×540, видны cyan/amber-пиксели, без позы —
  честная заглушка; burn-in синтетика — `video/webm` ~540 КБ / 4.2 с, 960×540, кадры с линиями/подписями.
  Реальный mp4 `public/exercise-media/namnq/barbell-back-squat.mp4` (ассеты от другой сессии, НЕ наши)
  проанализирован и записан; импорт демо в APK работал (оценка 95 A, Split-Screen 3D 61 FPS).
- `live.ts`/`video-capture.ts` требуют MediaPipe/Canvas-возможностей устройства; без них панель деградирует честно (сообщение, без псевдо-результата). HQ-анатомия — вне этого навыка (см. `body-map`).
- **Повторы видео (итерация 17, docs/2-дополнение):** пороги чек-листа (`t_bar_row` и др.) иллюстративны — 3 порога
  из референс-спеки (локоть внизу ≥145°, вверху ≤85°, lowering 1500–2000 мс), остальные — значения профиля; не
  норматив и не диагноз; шкала 100/green, ≥50/yellow, <50/red относительная; T-Bar Row — профиль видеоанализа,
  не 33-е упражнение каталога; `DIAGONAL`/`SIDE_FRONT` → `cameraAngle: 'unknown'`, `back_view` из `planeView` не
  выводится; `hipsDisplacementCm` — только при видимых ТБС (иначе `na`); последний повтор `squeezeMs` — `na`;
  реальное видео/устройство/60 FPS не проверялись; стек остаётся TS/React/Capacitor/WASM (без Kotlin/Flutter/Rust/ONNX/SQLite).
- Аудит референсов (`docs/BIOMECHANICS-REFERENCES-QUALITY-AUDIT-2026-12-25.md`): `DeekFit/DeekWeb` — Dart
  HTTP-клиент без видео/фитнеса (вероятно, неверная ссылка), `BODYBUILDING-POSES-DETECTION` — Python/OpenCV/
  MediaPipe-прототип (только double biceps, пороги 60–110°/≥140°, без UI/русского/тестов), `workout-free`
  фитнес-ролики отклонены пользователем.

## Тесты и команды

- `src/engines/biomechanics/__tests__/cv.test.ts` (23): Hough/калибровка, LK/Kalman/1-Tap, сплайн, Subject Lock, матрица валидности, Smart Set Detector, идеальный присед (PTS/VFR, VBT, оценка,
  динамика, CSV), диагональ 30°, окклюзия, Butt Wink, фронтальный вальгус + L/R, жим пауза vs отбив, VFR 30/120/60, ручная правка/линия пола, wrist fallback.
- `extras.test.ts` (8): `LiveVbtTracker` (MCV/VL/стоп), thermal-классификатор и guard, маппинг `PowerManager` + `readThermalStatus` в jsdom → null, `modelLandmarksFromWorld`/rootOffset, ретаргетинг в
  CV-пайплайне, `mapRawLandmarks` и пустой результат `sampleVideoWithWorldLandmarks`.
- `review-fixes.test.ts` (20): накопление ручных дельт на wrist-fallback, уверенность LK на плоском/диске, Good Morning через world-углы, Safe Zone по CV-телеметрии, координаты/ROM clamp ретаргетинга,
  фронтальная асимметрия и исключение сагиттального ROM, LVP, UTF-8 лимит 30 КБ/OTA-откат, GLB-раскладка.
- `biomechanics-video-studio.test.tsx` (43): студийная оболочка (крошки/чипы/пустая сцена/disabled-таймлайн),
  табы/roving tabindex/Arrow/Home/End, демо Butt Wink, скраббинг/шаг/переход к дефекту (`jumpToDefect`:
  PTS первого кадра + `timestampMs`, подпись «+мс от начала разбора»), ручная правка/дневник/CSV+PDF,
  Split-Screen fallback и монтирование 3D только на `scene3d`, reduced-motion, честная пустая сцена,
  двухслойный скелет/углы, `drawPoseOverlay`/`computeOverlayAngles`/`containFitRect`, live-карточка и
  деградация без камеры, ранний отказ live закрывает `AudioContext`/`srcObject`, burn-in без MediaRecorder,
  `recordBurnInCanvas` и отмена при скрытии, `active=false` отменяет анализ файла/второй проекции и burn-in
  (сброс `busy/progress`, поздние промисы игнорируются, objectURL сохраняются), сброс `input.value`
  (основное видео и вторая проекция), гонка burn-in (UI обновляет только актуальный `ctrl`); итерация 17 —
  EN-демо без кириллицы + RU-возврат ноты, 11 шаблонов warnings/note/live-куи, `showNumbers` overlay,
  демо-присед → карточка `biomech-rep-analysis` (тайминги/фазы/no-profile/HUD фазы+скорости + What-If/активации/
  полное тело на месте), T-Bar Row 2 повтора (8 правил/балл/статус/cue/mainError/переключение/ручная правка +
  What-If/MuscleDelta/активации рядом + EN без кириллицы), Stage HUD props RU/EN.
- `cv-rep-analysis.test.ts` (12, итерация 17): профили `video-analysis-profiles.json`, `identifyVideoContext`/
  `cameraAngleFromPlaneView` (`SAGITTAL→side_view`, `FRONTAL→front_view`, `DIAGONAL`/`SIDE_FRONT` → `unknown`),
  4 фазы `lower → stretch → pull → squeeze` (stretch — под-окно паузы внизу; squeeze последнего повтора 0 мс),
  тайминги, чек-лист 0–100 (взвешенные правила, `na` не штрафует), статусы green/yellow/red, средний балл,
  `mainError`, cue RU/EN, `locateRepAtTime`, без профиля — `checks: []`, `score: null`, `status: 'na'`,
  иммутабельность/детерминизм.
- `biomechanics-lab-hub.test.tsx` (28), `biomechanics-labhub-en.test.tsx` (20), `biomechanics-motion-sim.test.tsx` (46), `biomechanics-muscle-source.test.ts` (8), `biomechanics-poses-panel.test.tsx`
  (50), `biomechanics-open-anatomy.test.tsx` (18: + 2 файловых теста GLB 128/133, каталог 147/41, атрибуция, покрытие 92/15),
  `biomechanics-talktofit.test.tsx` (9), `biomechanics-talktofit-player.test.tsx` (7), `biomechanics-live-anatomy` (15), `biomechanics-video-whatif-en` (6), `biomechanics-3dview-en` (4), `biomechanics-i18n` (18) — остальные UI-тесты. Итого **34 файла / 698 тестов** (движок
  17/383 + UI 17/315); история: 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417 → 23/450 → 23/460 → 28/547 → 32/606 → 33/640 → 34/698. Последний прогон фиксирует lead в
  `docs/biomechanics-execution-report.md`.

### 6a. CV-метрики полного тела (итерации 13–14, описательные — без вердикта)

- `cv-pipeline.ts`: `computeCvFullBodyMetrics(landmarks, angles?, frameSize?)` → `CvFullBodyMetrics`: `headTiltDeg`
  (уши 7–8 к горизонтали), `shoulderTiltDeg` (плечи 11–12), `pelvicTiltDeg` (таз 23–24), `trunkLateralLeanDeg`
  (mid-shoulder → mid-hip к вертикали), `kneeAsymmetryDeg`/`hipAsymmetryDeg` = |L−R| по сырым 2D-углам обеих сторон кадра
  (пайплайн передаёт `left2d`/`right2d`, world-проекция в асимметрию не подмешивается); знак документирован (+ — правый
  ориентир ниже), 2 знака; `null` при невидимых точках (visibility < 0.5: для колена 23/25/27 и 24/26/28, для ТБС 11/23/25
  и 12/24/26) или вырожденной линии; аспект-коррекция при `frameSize`; без порогов и вердикта.
- `CvTelemetryFrame.fullBodyMetrics?: CvFullBodyMetrics` (опционально — старый JSON совместим);
  `CvAnalysisResult.fullBodyMetrics: CvFullBodySummary { frames, meanAbs, maxAbs, noteRu }` (`summarizeCvFullBodyMetrics`,
  mean/max по |значениям|, `null` без данных; `noteRu` «Без порогов и вердикта, не диагноз»);
  `buildAnalysisTelemetryJson` (`export.ts`) включает `fullBodyMetrics`; итерация 14 — `CvTelemetryRow` несёт 6 полей `fullbody_*_deg`; итерация 15 — RU/EN `BiomechanicsVideoStage.tsx`/`BiomechanicsVideoOverlay.ts` (`computeOverlayAngles(..., locale)`, `drawPoseOverlay`, `OVERLAY_WAITING_TEXT_EN/HINT_EN`) и `BiomechanicsVideoPanel.tsx` (locale в Live VBT/burn-in canvas)
  (`fullbody_head_tilt_deg`, `fullbody_shoulder_tilt_deg`, `fullbody_pelvic_tilt_deg`, `fullbody_trunk_lateral_lean_deg`,
  `fullbody_knee_asymmetry_deg`, `fullbody_hip_asymmetry_deg`; number | null), CSV-заголовок/строки — 15 прежних колонок + 6 в хвосте
  (null → пустая ячейка), JSON `frames: telemetryRows` — те же поля.
- UI `BiomechanicsVideoPanel.tsx`: карточка `biomech-cv-full-body` (6 строк mean/max, `н/д` при null,
  `biomech-cv-full-body-note`) в блоке результата; стили `.bv-fullbody`/`.bv-fb-*` на токенах, 390px-safe.
- Тесты: `cv.test.ts` 15 → 22 (+7; итерация 14: 22 → 23 — экспорт `fullbody_*_deg` в CSV/JSON), `biomechanics-video-studio.test.tsx` 24 → 27 (+3: карточка + 2 EN итерации 14) → 32 (+5 EN Stage/Overlay/VideoPanel-canvas, итерация 15) → 34 (+2 EN-трансляторы VideoPanel, итерация 16) → 40 (+6 EN-демо/шаблоны warnings/live-куи, `showNumbers`, карточка повторов, T-Bar Row, Stage HUD; итерация 17), новый `cv-rep-analysis.test.ts` (12, итерация 17).

### 6b. EN VideoPanel (итерация 16)

- `BiomechanicsVideoPanel.tsx` экспортирует UI-трансляторы простых движковых шаблонов: `videoCalibrationNoteEn`
  (cv-bar-tracker: диск/рост/отрезок), `videoOcclusionMessageEn` (cv-pipeline: 3 варианта), `videoGuardReasonEn`
  (live.ts: 4 варианта, суффикс низкого заряда), `videoDualSummaryEn` (`analyzeDualProjection().summary`).
- EN-имена пучков — через `nameLatin`; вердикт/дефекты/Safe Zone (`scoring.ts`/`safe-zone.ts`) в EN переводятся
  общими трансляторами `biomechanics-labhub-en.ts` (`translateCoachVerdict`, `translateDefectMessage`,
  `translateDefectCue`, `translateSafeZone`) — включая статус `jumpToDefect`. RU-рендер байт-в-байт, неизвестные
  шаблоны → честный RU-fallback.
- Панель Video What-If в студии: EN-словарь/трансляторы — `biomechanics-video-whatif-en.ts` (см.
  `biomechanics-whatif-editor`); движок `video-whatif.ts` не менялся (RU-поля и JSON `biomechanics.whatif.v1` — RU by design).
- Честный RU-остаток (итерация 16; в итерации 17 закрыты warnings/note/live-куи): `summary.noteRu` полного тела, экспорт CSV/JSON/SVG/PDF
  (данные-контент/подписи), скрытые панели; движок CV не менялся.

### 6c. EN видео-студии (итерация 17)

- `biomechanics-cv-en.ts` (новый): `CV_FULL_BODY_NOTE_EN`, `cvFullBodyNoteEn`, `cvOcclusionMessageEn`
  (общий хелпер occlusion для warnings/статуса), `translateCvWarning` (11 шаблонов warnings `cv-pipeline`:
  обрезка сета, PTS non-mono, VFR, massLoss-окклюзия, Subject Lock, приближённая калибровка, диск не найден,
  fallback трека запястий, повторы не распознаны, CoP «клевок на носки», Safe Zone (видео) через
  `translateSafeZoneFlagMessage`), `translateLiveCue` (spoken `0.49 — stop!`, summary, depth labels,
  «Отсечка по Velocity Loss N% на повторе M», «Целевой порог Velocity Loss не достигнут — продолжай подход»,
  «Нет повторений для озвучки.», «Глубина норматива достигнута», «Глубже»), `liveCueSpeakLang` (`en-US`/`ru-RU`).
  RU passthrough, неизвестное → RU-fallback.
- `BiomechanicsVideoPanel.tsx`: статус (`res.warnings[0]`), карточка `.bv-warn`, note полного тела
  (`biomech-cv-full-body-note`), live `cueText`/`liveInfo.cue` HUD и TTS → через трансляторы; `data-testid`/RU-строки
  не менялись; `cv-pipeline.ts` не тронут; `live.ts` — аддитивно `speakCueQueue(texts, opts?: { lang?: string })`
  (дефолт `'ru-RU'`).
- Осталось RU (EN): `e.message` движка в catch-статусах, экспортные отчёты CSV/JSON/SVG/PDF/PNG,
  данные-контент `exercise.name_ru`, неизвестные шаблоны → RU-fallback; скрытые панели/Stage вне итерации.

### 6d. Повторы видео: профили, чек-лист и тайминги (итерация 17, адаптация `docs/2/biomechanics-video-analysis-spec.md` — дополнение)

- **Правило:** существующий контент про нагрузку и мышцы при правке локтей/суставов **сохраняется**; новый слой —
  дополнение, не замена. `BiomechanicsVideoWhatIfPanel.tsx`, `video-whatif.ts`, `export.ts`, `store.ts`, `vbt.ts`,
  `scoring.ts`, `cv-bar-tracker.ts`, `BiomechanicsI18n.ts`, `docs/2/*` НЕ менялись; существующие блоки (вердикт,
  дефекты, Safe Zone, полное тело, VBT-метрики, `.bv-act-list`, `whatif-*` ghost/хэндлы/`MuscleDeltaList`/`ErrorDiff`,
  ручная правка, Heatmap/пучки Motion Studio, 10 секций LabHub, оверлей/burn-in по умолчанию) — без изменений
  логики/строк/testid. Правка локтей/суставов по-прежнему пересчитывает нагрузку/мышцы существующим механизмом;
  новый слой — read-only производный от `result`, пересчитывается из обновлённых `frames`/`vbt`; What-If-превью
  не мутирует `result`.
- `src/data/biomechanics/video-analysis-profiles.json` (новый): `t_bar_row` (T-Bar Row; anchor handle↔hip;
  8 правил: `elbowBottomDeg ≥145°`, `elbowTopDeg ≤85°`, `loweringMs 1500–2000` — из референс-спеки;
  `handleTravelCm ≥20 см`, `torsoDeviationDeg ≤8°`, `hipsDisplacementCm ≤5 см`, `pullTimeMs 500–2500 мс`,
  `squeezeMs ≥250 мс` — иллюстративные значения профиля; `illustrativeThresholds: true`; noteRu/En «пороги
  иллюстративные, не норматив»), `barbell_row_bent_over` (та же row-аппроксимация), `barbell_back_squat_high_bar`
  и `barbell_deadlift_conventional` (alias `conventional_deadlift`) — anchor `hip`/`mid_foot`, `rules: []`.
- `src/engines/biomechanics/cv-rep-analysis.ts` (новый чистый модуль; prod-файл → guard 67): `VIDEO_ANALYSIS_PROFILES`,
  `VIDEO_ANALYSIS_PROFILES_NOTE`, `REP_PHASE_ORDER`, `getVideoAnalysisProfile`, `cameraAngleFromPlaneView`,
  `identifyVideoContext` (`exerciseId`, `cameraAngle`: `SAGITTAL→side_view`, `FRONTAL→front_view`,
  `DIAGONAL`/`SIDE_FRONT`/неизвестно → `unknown`; `anchorPoint`), `analyzeReps` (фазы хронологически
  `lower → stretch → pull → squeeze`: stretch — под-окно паузы внизу внутри `lower`, squeeze — `[endMs, next.startMs]`,
  у последнего 0 мс; тайминги `pullMs/squeezeMs/loweringMs/avgSpeedUpMps/peakSpeedMps/peakSpeedVsRep1Pct/handleTravelCm/elbowBottomDeg/elbowTopDeg/torsoDeviationDeg/hipsDisplacementCm`;
  чек-лист 0–100 = взвешенная доля пройденных правил профиля, `na` не штрафует; шкала 100/green, ≥50/yellow, <50/red —
  относительная, не норматив; средний балл подхода; `mainError` — самый частый fail (tie: вес → порядок); cue-шаблон
  EN «<Action>: <fact>, aim for <target>» / RU «…, цель — …»; без профиля/`generic` — `checks: []`, `score: null`,
  `status: 'na'`), `locateRepAtTime` (повтор/фаза по времени кадра); вход не мутируется, детерминизм, без
  `Math.random`/`Date.now`/TODO.
- `cv-pipeline.ts` аддитивно: `CvAnalysisResult.identification?`, `CvAnalysisResult.repAnalysis?` (считаются в конце
  `analyzeVideoSamples` из итоговых `vbt`/`telemetry`; профиль по `opts.exercise.slug`), `CvTelemetryFrame.hipXCm?/hipYCm?`
  (mid-hip в см при видимых ТБС); ручная правка `applyManualCorrectionWithFrames` пересчитывает всё тем же путём.
- `BiomechanicsVideoPanel.tsx`: карточка `RepAnalysisCard` в табе «Оценка» после VBT-брифа (рядом с существующими,
  ничего не скрывает/не заменяет): testid `biomech-rep-analysis` (`data-profile`, `data-reps`), `biomech-rep-identify`,
  `biomech-rep-empty`, `biomech-rep-select`/`biomech-rep-select-<i>`, `biomech-rep-average`, `biomech-rep-score`,
  `biomech-rep-status`, `biomech-rep-phases`, `biomech-rep-timings`, `biomech-rep-timing-{pull,lowering,peak,avg-up,squeeze,vs-rep1}`,
  `biomech-rep-cue`, `biomech-rep-no-profile`, `biomech-rep-checklist`, `biomech-rep-check-<ruleId>`,
  `biomech-rep-main-error`, `biomech-rep-note`; выбор повтора — чипы (`aria-pressed`, без `<select>`); в burn-in
  передан `showNumbers: true`; строки RU/EN через `L(ru,en)`; CSS `.bv-rep-*` в `BiomechanicsVideoStudio.css`
  (тапы ≥44px, flex-wrap, `@media ≤719px`).
- `BiomechanicsVideoStage.tsx` аддитивно: опциональные props `repPhase/repScore/repIndex/repCount/speedMps` →
  HUD-элементы `biomech-video-hud-rep-phase`, `biomech-video-hud-rep-score`, `biomech-video-hud-rep-speed`;
  без props HUD прежний. `BiomechanicsVideoOverlay.ts` аддитивно: `PoseOverlayOptions.showNumbers?: boolean`
  (по умолчанию false — прежний вывод байт-в-байт), `PoseOverlayResult.numbersDrawn?`; нумерованные узлы MediaPipe
  `0, 11–16, 23–32` с тёмной плашкой (углы объезжают номера).
- **Честные границы:** стек остаётся TS/React/Capacitor/WASM (без Python; Kotlin/Flutter/Rust/ONNX/SQLite не
  вводятся; offline-хранилище/JSON-экспорт как раньше); пороги чек-листа иллюстративны (не норматив/не диагноз);
  T-Bar Row — профиль видеоанализа, 33-е упражнение в каталог (32) не добавлялось; `DIAGONAL`/`SIDE_FRONT` →
  `cameraAngle: 'unknown'` (без выдумывания), `back_view` тип есть, но из `planeView` не выводится;
  `hipsDisplacementCm` только при видимых ТБС, иначе правило `na`; последний повтор правило `squeezeMs` — `na`
  (нет границы следующего повтора); реальное видео/устройство/60 FPS не проверялись.
- **Защиты после ревью итерации 17:** `getVideoAnalysisProfile` — только собственные ключи словаря (`constructor`/
  `__proto__`/`toString` → `null`/`generic`); `elbowOfFrame` принимает лишь анатомический диапазон (0, 180]°
  (`ELBOW: 0` вырожденного `angleAt` → `null`/`na`, без ложного pass «≤ 85°»); `roundTo` при переполнении → `null`
  (никаких `Infinity` в JSON на огромных конечных значениях; `roundNonNegative` → 0); `translateCvWarning` — только
  собственные ключи `CV_WARNING_EXACT_EN`; `speakCueQueue(…, { lang })` покрыт тестом web-SpeechSynthesis фолбэка
  (дефолт `ru-RU`, `en-US`, пустая очередь → `false`); `build`/QA/APK итерации 17 — см. `docs/biomechanics-execution-report.md` §2.

```bash
npm run type-check             # tsgo --noEmit (OK)
npm run test:biomechanics      # 34 файла / 698 тестов (движок 17/383 + UI 17/315), пул threads, 8 GB heap
npm run verify:biomechanics    # Rust CLI tools/he-verify: 67 prod-файлов, без Math.random/маркеров, каталог/GLB/манифест + HQ-валидация + HMR
npm run verify:apk-design      # при UI/APK-правках (Rust CLI)
npm run sync-mediapipe-assets  # синхронизировать public/mediapipe (также в postinstall/build)
npm run build                  # при UI/движке; exit 0 итерация 9 (✓ built in 8m 34s; sync-скрипты OK, PWA v1.0.3 precache 364 entries, 95235.63 KiB); прямой vite build тоже OK (ранее падал на sync:exercise-media, блокер снят)
npx prettier --check <изменённые файлы>
git diff --check
```

Ссылки: `docs/biomechanics-execution-report.md`, `docs/biomechanics_integration_plan.md`,
`docs/BIOMECHANICS-REFERENCES-QUALITY-AUDIT-2026-12-25.md`, `references` навыков `biomechanics-motion-sim` /
`body-map/references/3d-anatomy-rig.md`.

## Аддендум из docs/1 (27.12.2026): on-device CV/VBT

Источник — `docs/1/` (ТЗ §5, §7.1–7.2, §9.2 DoD-5/8/9; навык `android-ondevice-cv-vbt`). Раздел
**дополняет** существующий текст навыка, не заменяя его: ниже — сверка требований docs/1 с фактическим
контуром репозитория (TS/WASM, 0 Python, офлайн). Для Android-native частей (MediaExtractor,
Scoped Storage) явно указано, что заменено и что остаётся непроверенным на устройстве.

### MediaPipe Pose WASM

- **docs/1:** `com.google.mediapipe:tasks-vision:0.10+`, модели Full/Heavy, GPU/NNAPI → CPU XNNPACK.
- **Репо:** `@mediapipe/tasks-vision@1.0.1` (WASM) в `src/engines/cv/pose-engine.ts`,
  `PoseLandmarker` в `runningMode: 'VIDEO'`, `numPoses: 1`, пороги детекции/присутствия/трекинга 0.5,
  `delegate: 'GPU'` → fallback `'CPU'`. Модель — `pose_landmarker_lite.task` (~5.5 МБ) + WASM в
  `public/mediapipe` (локально, офлайн; `npm run sync-mediapipe-assets`; в web `mediapipe-assets.ts`
  проверяет локальные файлы `GET Range: bytes=0-0`, CDN 1.0.1 — только fallback при отсутствии
  локальных). Один экземпляр на приложение. Для кадров — `detectForVideo(canvas, nextPoseTimestampMs())`
  с монотонным PTS; `detect()` — только fallback.
- **Расхождение (честно):** Full/Heavy из docs/1 не подключены (бюджет APK/скорость); lite — осознанный
  выбор. Если точность lite недостаточна — Heavy/Full подключать как опцию с замером времени и памяти,
  не подменяя модель молча.

### Гибридный детерминированный трекер снаряда (0 МБ весов)

- `src/engines/biomechanics/cv-bar-tracker.ts`, `trackBarHybrid(frames, seed)`,
  `mode: 'auto' | 'tap' | 'wrist_fallback'`:
  - `auto` — `detectHoughCircles` (Sobel-грани, голосование по центрам, поддержка радиуса; `minRadius≈4%`,
    `maxRadius≈20%` меньшей стороны, `edgeThreshold=60`, `voteThreshold=10`, до 3 пиков) + шаблон 11–41 px;
  - `tap` — 1-Tap инициализация по точке (нормированные <1.5 или px), радиус по умолчанию `0.06·min(w,h)`;
  - покадрово — `lucasKanadeTrackPoint` (окно 7, 4 итерации, `maxDisplacement ≥ 8 px` или 10% кадра,
    `confidence` из обусловленности матрицы и минимального собственного значения) + ZNCC
    `matchTemplateGray` каждый 3-й кадр (`score ≥ 0.45`, радиус поиска 10 px) + `KalmanFilter2D`
    (постоянная скорость, `q=0.02`, `r=0.08`);
  - окклюзия: `lostFrames > 3` и видны запястья → взвешенный по visibility центр `LEFT_WRIST` (15) /
    `RIGHT_WRIST` (16), `confidence = 0.35 × wc.confidence`; `> 12` → удержание Калмана (`0.15`),
    иначе `occluded: true` (`confidence 0.2`); источники `HOUGH|TAP|LK|TEMPLATE|KALMAN|WRIST`;
  - в пайплайне: внешний `barPx` (прорехи кубическим сплайном) → гибридный трекер при наличии `gray`
    → fallback на центр запястий (предупреждения «Диск не найден…» / «Трек грифа: fallback…»);
    `barDeltaPx` — ручная дельта поверх автотрека (`source: "<AUTO>+MANUAL"`), `barPx` — жёсткий оверрайд.
- **Расхождение:** docs/1 — 6-state Калман (`x,y,z,vx,vy,vz`) и Template Matching с автообновлением;
  в репо — 2D-Калман (`x,y` + скорость) и ZNCC каждые 3 кадра с обновлением шаблона при уверенном
  совпадении. 2D достаточно для плоскости видео; 3D-z не выдумывать.

### PTS / VFR (запрет шага 1/30)

- `video-capture.ts` хранит `tMs` кадра; `detectForVideo` получает монотонный `nextPoseTimestampMs()`;
  `analyzeVideoSamples` сортирует кадры по `tMs`, всегда считает `dt_i = PTS_i − PTS_{i−1}` (никаких
  констант `1/30` в VBT/фильтрах), обрезает подход до `maxDurationMs` (60 000 мс по умолчанию),
  предупреждает о немонотонных PTS и VFR (`max dt / min dt > 1.5`), отдаёт
  `frameTimestampsMode: 'PTS_VFR'`, `durationMs`, `medianFrameDtMs`, `meanFps`.
- `world_landmarks` (метры, 3D) сохраняются в кадре (`sampleVideoWithWorldLandmarks` →
  `mapRawLandmarks`, добивает до 33 точек; нет координат → `visibility: 0`; нет visibility → 0.9).
- **Граница web/Capacitor:** в браузере источник — `currentTime`/таймстемпы `<video>` и монотонный
  аллокатор, а не Android `MediaExtractor`; `rotationDegrees` в web обрабатывает декодер, отдельного
  `rotationDegrees`-поля в репо нет. На Android-native это не проверялось; не заявлять чтение
  контейнерных PTS.

### Фильтрация: One Euro + Savitzky–Golay

- `src/engines/biomechanics/filters.ts`: One Euro-подобное сглаживание (в `cv-pipeline`:
  `smoothLandmarks`, `minCutoff 1.5 Гц`, `beta 0.02`, только `visibility ≥ 0.5`; в `live.ts` —
  `minCutoff 1.2`, `beta 0.02`); `vbt.ts` — Savitzky–Golay (окно 7, полином 2) по фактическим PTS
  для первых/вторых производных. Сырые разности `(x2 − x1) / dt` не используются.
- `dtw.ts` — DTW и ресемплинг фаз для синхронизации с персональным эталоном (Golden Reference).

### Калибровка px → см

- `scaleFromDisc(diameterPx, 450|400|350)` → `source: DISC_450|DISC_400|DISC_350`;
  `Scale_factor = 45.0 / Diameter_px` (см/пикс) — приоритет 1 (олимпийский блин 450 мм, предустановки
  350/400/450).
- Приоритет 2 — рост: `scaleFromHeight(heightCm, pixelHeight)`, высота силуэта = размах нос→лодыжка
  ×1.06 по кадрам с позой. Приоритет 3 — отрезок: `scaleFromSegment(pixelLength, knownCm)`.
- Нет данных → `cv-pipeline` берёт `heightCm / (height * 0.85)` с предупреждением «Калибровка
  приближённая…»; `source === 'UNKNOWN'` при нулевом масштабе. Live — по высоте нос→нижайшая видимая
  лодыжка, если `pixelHeight > 0.25 * dh`.

### Subject Lock / ROI и окклюзия

- `selectSubjectRoi(candidates, prev, frameW)`: IoU с прошлым ROI ≥ 0.2; на первом кадре — самый
  центральный и крупный силуэт; потеря — предупреждение; `subjectLock.mode: 'auto' | 'roi'`.
- Окклюзия: `visibility < 0.5` — узел исключается из входа обратной динамики и восстанавливается
  кубическим сплайном (Catmull–Rom, `reconstructOccludedPoses`); кадр `occluded`, если скрыт любой из
  `[11,12,23,24,25,26,27,28]`; при `> 40%` таких кадров — `massLoss` и предупреждение «данные не
  штрафуются; переснимите ракурс/свет» (без ложных штрафов — DoD-8).
- **Расхождение:** docs/1 — `OCCLUDED`-флаг и кинематическая экстраполяция смежными сегментами;
  в репо — флаг `occluded` + сплайн; кинематическая связка по длинам сегментов отдельно не заявлена.

### Матрица валидности ракурсов и двухпроекционная сессия

- `cv-pipeline.ts`: `projectToSagittalPlane` (базис от глобальной вертикали, первый валидный кадр
  задаёт азимут и сторону); `planeView`: явный `opts.plane` либо азимут `≤ 25°` → `SAGITTAL`,
  `< 65°` → `DIAGONAL`, иначе `FRONTAL`. `planeValidityMatrix`: 15 сагиттальных + 7 фронтальных метрик +
  `combined360`; значения `VALID` / `LOW_PRECISION` (диагональ) / `N/A` (физически недоступные метрики).
- Двухпроекционная сессия: `analyzeDualProjection(side, front)` (`live.ts`) — `validity` для
  `SIDE_FRONT`, дефекты обеих проекций, `combinedScore` = среднее оценок (до 0.1), `summary` 360°;
  в `BiomechanicsVideoPanel` — импорт второй (фронтальной) проекции и карточка Side+Front.
- **Расхождение:** docs/1 — коррекция ракурса 15–45° через 3D-проекцию `world_landmarks` и пороги
  «диагональ 15–45°»; в репо — пороги азимута 25°/65° и `LOW_PRECISION` для диагонали. Порог 25°
  шире 15° — не выдавать диагональ за высокоточную.

### Smart Set Detector

- `smartSetDetector(samples, { maxDurationMs = 60_000, trimMs = 250 })` (в `cv-pipeline.ts`): предпроход
  с порогом скорости 0.08 норм.ед./с, замыкание пауз ≤ 4 сэмплов (~2 с при 1–2 FPS), длиннейший блок
  движения, уверенность `min(0.98, 0.5 + moveRatio·0.5)`; без движения — весь ролик с уверенностью 0.2.
- **Честно:** функция экспортируется и покрыта тестом, но в `BiomechanicsVideoPanel` **сейчас не
  вызывается** — не заявлять её за активную автообрезку.

### VBT-аналитика (ТЗ §7.1)

- `vbt.ts` (`analyzeVbt`): One Euro по координатам → Savitzky–Golay производные по фактическим PTS;
  повторы по нулевым переходам вертикальной скорости; `MCV`, `PCV`, длительности фаз (эксцентрика –
  пауза – концентрика), `sticking point`, `Velocity Loss % = (MCV_first − MCV_last)/MCV_first·100`,
  RIR, оценка 1ПМ (`estimateOneRmFromVelocity`: `LVP` при ≥2 точках load–velocity разминки, иначе
  `VELOCITY_SINGLE`, иначе `NONE`; в результате `oneRmEstimateKg`/`oneRmEstimateMethod`).
- Дефекты и таймлайн: `computeTechniqueScore` + `detectTechniqueDefects` (плоскость, дисциплина,
  rehab-флаги, темп первого повтора: эксцентрика/концентрика/пауза/отбив); `jumpToDefect` в студии.

### Live VBT, Thermal Guard 30→20 FPS и аудио

- `live.ts`:
  - `liveGuardState`: норма **30 FPS**; `MODERATE` и выше — **20 FPS**; `SEVERE/CRITICAL/SHUTDOWN` —
    15 FPS; батарея `< 15%` без зарядки — `min(fps, 20)`; при `cameraActive` → `render3dActive: false`,
    `lightweightHud: true`, `audioFeedbackEnabled` (кроме `SHUTDOWN`), `throttled: fps < 30`;
  - нативный thermal: `src/core/thermal-native.ts` (`PowerManager.getCurrentThermalStatus`, API 29+,
    `readThermalStatus` с таймаутом 400 мс; вне APK/jsdom → `null`) + латентностная эвристика
    `thermalStatusFromLatency(baselineMs, emaMs)` (`MODERATE` при `ema > max(45, baseline·1.45)`,
    `SEVERE` при `ema > max(70, baseline·2.0)`) + `mergeThermalStatus` (берёт более горячий статус);
    опрос раз в секунду;
  - `LiveVbtTracker`: One Euro (`minCutoff 1.2`, `beta 0.02`), `minVelocityMps 0.06`,
    `minRepDurationMs 120`, фазы `IDLE → DESCENDING → ASCENDING`; на завершении повтора — MCV, ROM,
    пауза, Velocity Loss (цель 20%), `cue`/`stop`; `buildLiveVbtCues` («0.64…» / «0.49 — стоп!»),
    `planMetronomeCues` (метроном эксцентрики), `depthFeedbackCue` (880 Гц — глубина достигнута,
    220 Гц — нет);
  - голос: `speakCueQueue` — нативный `nativeSpeak` (плагин `HeSpeech`, `ru-RU`, rate 1.05), fallback
    `window.speechSynthesis`; бипы — `AudioContext` создаётся синхронно в жесте пользователя и сразу
    `resume()`;
  - live-цикл панели: `getUserMedia({ video: { facingMode: 'environment', width: 1280, height: 720 },
audio: false })`; canvas **960×540**, тот же `drawPoseOverlay`; 3D-сцена на время live
    приостановлена (Light HUD; секции взаимоисключающие); `stopLive` отменяет rAF, останавливает
    треки, закрывает `AudioContext`, чистит `srcObject`; ранний отказ запуска тоже закрывает
    `AudioContext`/`srcObject`.
- **Расхождение:** docs/1 говорит о паузе рендеринга **Filament** и `THERMAL_STATUS_MODERATE` → 30→20;
  в репо 3D — Three.js (пауза через Light HUD/`render3dActive: false`), пороги liveGuard совпадают
  (30→20 на MODERATE), плюс дополнительные уровни (SEVERE/CRITICAL/SHUTDOWN, батарея).
- **Не проверено на устройстве:** реальный `ThermalGuard`/камера/30 FPS/голос — логика покрыта
  тестами и fallback'ами, jsdom → `null`; fake-camera QA в браузере — без позы честная заглушка.

### Память, Scoped Storage, бюджеты

- **docs/1:** ≤ 250 МБ CV-декодер, ≤ 350–400 МБ с 3D-сценой; Android Scoped Storage
  (`takePersistableUriPermission`); потоковое декодирование, один переиспользуемый Bitmap, даунскейл
  640–720p.
- **Репо:** сэмплер `maxDim 640`, `targetFps 15`, `maxFrames 180`; один экземпляр `PoseLandmarker`;
  кадры с `landmarks`/`worldLandmarks` кэшируются в результате (повторный скраббинг — без повторного
  запуска нейросетей, 60 FPS); video/objectURL освобождаются при unmount (`revokeObjectURL`),
  `active=false` отменяет анализ/вторую проекцию/burn-in; файлы импортируются через `<input type=file>`
  (web) и Capacitor в APK; экспорт — `shareBiomechFile`/`saveTextFileApk` (`biomechanics-data-export`).
- **Честно:** persistable URI/Scoped Storage в Android-native смысле не реализованы (web File API +
  Capacitor); пиковая RAM ≤250 МБ и ≤350–400 МБ на устройстве **не измерялась**; «потоковый декодер
  Bitmap» заменён сэмплированием кадров `<video>`/canvas.

### Маппинг docs/1 → файлы репозитория

| Требование docs/1                           | Файл(ы) в репо                                                                                                                       | Статус                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| MediaPipe Pose Landmarker WASM/GPU→CPU      | `src/engines/cv/pose-engine.ts`, `src/engines/cv/video-frame-sampler.ts`, `src/engines/cv/mediapipe-assets.ts`, `public/mediapipe/*` | есть (lite)                                    |
| Гибридный трекер Hough/LK/ZNCC/Kalman/wrist | `src/engines/biomechanics/cv-bar-tracker.ts`                                                                                         | есть (2D Калман)                               |
| PTS/VFR, запрет 1/30                        | `video-capture.ts`, `cv-pipeline.ts`, `vbt.ts`, `live.ts`                                                                            | есть (web-таймстемпы; не MediaExtractor)       |
| One Euro + Savitzky–Golay + DTW             | `filters.ts`, `vbt.ts`, `cv-pipeline.ts`, `dtw.ts`                                                                                   | есть                                           |
| Калибровка 45.0/Diameter_px (350/400/450)   | `cv-bar-tracker.ts` (`scaleFromDisc/Height/Segment`), `cv-pipeline.ts`                                                               | есть                                           |
| Subject Lock / ROI                          | `cv-pipeline.ts` (`selectSubjectRoi`)                                                                                                | есть                                           |
| Окклюзия visibility < 0.5                   | `cv-pipeline.ts` (`smoothLandmarks`, `reconstructOccludedPoses`, `massLoss`)                                                         | есть                                           |
| Матрица валидности / Side+Front             | `planeValidityMatrix`, `analyzeDualProjection`, `BiomechanicsVideoPanel`                                                             | есть (порог 25°/65°)                           |
| Smart Set Detector (1–2 FPS)                | `cv-pipeline.ts` `smartSetDetector`                                                                                                  | функция есть, в панели не подключена           |
| VBT-аналитика (MCV/PCV/VL/RIR/1ПМ)          | `vbt.ts`                                                                                                                             | есть                                           |
| Live VBT + аудио + Thermal Guard            | `live.ts`, `src/core/thermal-native.ts`, `BiomechanicsVideoPanel`                                                                    | есть (логика/тесты; устройство не проверялось) |
| Память ≤250 МБ / Scoped Storage             | сэмплер 640/15/180, objectURL cleanup; Capacitor                                                                                     | частично; не измерялось                        |

### DoD-5 / DoD-8 / DoD-9 (CV-часть) — статусы

| ID        | Критерий                                                                                               | Факт в репо / статус                                                                                                                                             |
| --------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **DoD-5** | 15 с 1080p@30 (450 кадров) ≤ 15–25 с                                                                   | На устройстве не измерялось; сэмплер по умолчанию 640 px/15 FPS/180 кадров — это не 450 кадров 1080p; честно «не измерено», бенчмарк на Android — открыт         |
| **DoD-8** | Синтетика 30°, окклюзия, Subject Lock, гибридный трекер; Scoped Storage; RAM ≤250 МБ / ≤350–400 МБ     | Синтетические тесты (`cv.test.ts`: диагональ 30°, окклюзия, Subject Lock, трекер, wrist fallback) — PASS; RAM/Scoped Storage на устройстве — не проверено        |
| **DoD-9** | PTS/VFR ≤ 1.5% на 30/60/120 FPS; ручная правка; CSV/JSON; 0 TODO/FIXME/NotImplementedError/Math.random | Ручная правка (`applyManualCorrection(WithFrames)`), CSV/JSON телеметрии, 0 маркеров (guard) — PASS; VFR-тест допускает vy <15% / ay <20% (цель 1.5% не закрыта) |

### Расхождения docs/1 (CV) и принятые решения

1. **Модель Pose:** Full/Heavy (docs/1) → `pose_landmarker_lite.task` (репо, бюджет/скорость); Heavy —
   опция с замером, не подмена по умолчанию.
2. **Калман:** 6-state x,y,z (docs/1) → 2D x,y,vx,vy (репо); z не выдумывается.
3. **Ракурс:** 15–45° (docs/1) → пороги азимута 25°/65° + `LOW_PRECISION` на диагонали.
4. **Smart Set Detector:** требуется автообрезка (docs/1) → функция есть и покрыта тестом, но в
   `BiomechanicsVideoPanel` не вызывается; не выдавать за активную.
5. **Scoped Storage/persistable URI:** Android-native (docs/1) → web File API/objectURL + Capacitor;
   на устройстве не проверялось.
6. **VFR ≤ 1.5%:** цель docs/1 → тест допускает 15%/20%; открытый пункт DoD-9.
7. **Thermal Guard:** Filament/MediaPipe-native (docs/1) → Three.js/`@mediapipe/tasks-vision` WASM;
   `liveGuardState` 30→20 на MODERATE сохранён, нативный `PowerManager` — через Capacitor-плагин
   `thermal-native.ts` (в jsdom `null`).

Связанные документы: `docs/BIOMECHANICS-TZ-ADDENDUM-2026-12-27.md`,
`.opencode/skills/biomechanics-whatif-editor/SKILL.md` (Video What-If Studio поверх `OriginalTrack`),
`.opencode/skills/biomechanics-stopgate/SKILL.md` (DoD-матрица).

## Итерация 18 (29.12.2026)

- EN-остатки видео-студии закрыты: `BiomechanicsVideoPanel.tsx` — `exerciseDisplayName(locale, exercise)` (`.bv-title`/burn-in/What-If/экспорт), `translateVideoEngineError` во всех 7 catch-статусах, EN-дисциплины, `localizeCvResultForExport` перед JSON/PDF/SVG/PNG.
- Экспорт: `export.ts` — `locale` в `buildSummaryFromAnalysis`/`buildReportSvg` (RU-дефолт байт-в-байт), PDF-транслитерация `°`→` deg`, `±`, `−`, `→`, `²`, `³`, кавычки, `…`; новый `biomechanics-export-en.ts` (`localizeCvResultForExport`: verdict/defects/warnings/`occlusion.message`/`fullBodyMetrics.noteRu`/`calibration.note`/вложенный `score.{verdict,defects,recommendations}`, partial-guards); `biomechanics-cv-en.ts` — `translateVideoEngineError`, `cvCalibrationNoteEn` (алиас `videoCalibrationNoteEn`).
- QA EN: JSON телеметрии `cyr:false` (`Height 175 cm / 400 px`, `Full target range at the bottom (99/100)`, recommendations 2, defects 2), SVG `cyr:false`/`Biomechanics analysis`, What-If 32 строки/`Edits: 0`; RU JSON/SVG — кириллица/`Биомеханический разбор`; `biomechanics-video-studio.test.tsx` 40 → 43, `engine.test.ts` 34 → 35.
- **Счётчики/проверки итерации 18:** `test:biomechanics` — **34 файла / 698 тестов** (движок 17/383 + UI 17/315), `npm run type-check` — exit 0, `verify:biomechanics` — **67 prod-файлов** (без изменений), `verify:apk-design` — OK, `test:biomechanics:coverage` — Statements/Lines **90.29%** (51533/57073), Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0 (функции ≥85%; branches <85% честно, без `v8 ignore`); build clean worktree — `✓ built in 1m 46s` промежуточная и финальная `✓ built in 11m 42s` при загруженной машине (PWA 393 entries / 98316.35 KiB); Chrome-QA RU/EN 390×844/1440×900 — `QA_ISSUES=0` (см. `docs/biomechanics-execution-report.md` §2).
