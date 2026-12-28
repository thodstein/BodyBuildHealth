---
name: biomechanics-3d-ui
description: '3D-вьюер и UX «Биомеханика-лаборатории» BodyBuildHealth: BiomechanicsLabHub (10 секций sim/video/clip/poses/anatomy/diary/optimize/match/wrestling/armlift; video — 3 подрежима CV-студия/Видео-лаборатория PRO/Медиатека, дисциплины ББ/ПЛ/ТА, каталог 32 упражнений, Custom Builder, режимы sim fullbody/exercise, immersive/fullscreen, 2-фото скан), BiomechanicsMotionSim (Motion Studio полного тела 35/107: 5 табов, сцена — HQ Open Anatomy 3D по умолчанию / «Кинематика» / SVG-фолбэк, 3 ракурса, инспектор, график, таймлайн, scoped CSS .bm-*), BiomechanicsOpenAnatomy3D (open-anatomy-3d 147/41, Meshopt, CC BY 4.0), BiomechanicsAnatomyPanel (вкладка «Анатомия», 41 мышца, слои, M/F), BiomechanicsPosesPanel (вкладка «Позы · бодибилдинг»: 9 поз, измерения без вердикта, экспорт JSON/CSV), BiomechanicsVideoPanel + Stage/Overlay (видео-студия: 6 вкладок, «Правка (What-If)» с ghost/6 drag-хэндлами, чёткие линии live/burn-in 960×540), BiomechanicsMediaLibrary (медиатека 681 упражнение, поиск/фильтры/избранное/сравнение), Biomechanics3DView (режим exercise: Three.js 0.160.1 WebGL2 PBR, anatomy_athlete.glb 35 костей/107 muscle_*, слои 0–3, Heatmap, raycast, силы/GRF/плечи/ЦМ, траектория, Ghost, камеры, retarget, FPS, HUD и selectedBundleId), связка с biomechanics-motion-sim и body-map; токены var(--...), 44px, safe-area, aria, prefers-reduced-motion, light/dark/amoled, APK-маркеры и verify:apk-design, визуальный QA 390×844/1440×900, производительность WebView/память. Используй, когда меняешь BiomechanicsLabHub.tsx, BiomechanicsMotionSim.tsx, BiomechanicsOpenAnatomy3D.tsx, BiomechanicsFullBody3D.tsx, BiomechanicsAnatomyPanel.tsx, BiomechanicsPosesPanel.tsx, BiomechanicsVideo*.tsx/.ts, BiomechanicsMediaLibrary.tsx, Biomechanics3DView.tsx, 3D-вьюер/секции лаборатории/Motion Studio/HQ-анатомию/позы/видео-студию/медиатеку/слои/Heatmap/raycast/Ghost/камеры/rAF/dispose/токены/доступность/APK-вид или проводишь визуальный QA биомеханики.'
---

# Biomechanics 3D UI & Lab Hub: 3D-вьюер, секции лаборатории и UX

Навык отвечает за 3D-вьюер и UX «Биомеханика-лаборатории»: оболочку `BiomechanicsLabHub.tsx` (10 секций: 3D-симулятор, Моё видео (CV/Видео-лаборатория PRO/Медиатека), 3D-ролик, Позы, Анатомия, Дневник, What-If, Матчмейкер, Армрестлинг, Армлифтинг; режимы `sim`: `fullbody`/`exercise`; управление фазой, каталог, Custom Builder, immersive, 2-фото скан), Motion Studio
`BiomechanicsMotionSim.tsx` + `BiomechanicsMotionSim.css` (полное тело 35/107: 5 табов, сцена HQ Open Anatomy 3D по умолчанию / «Кинематика» / SVG-фолбэк, инспектор, график), HQ-компоненты (`BiomechanicsOpenAnatomy3D`, `BiomechanicsFullBody3D`, `BiomechanicsAnatomyPanel`), вкладки «Позы» (`BiomechanicsPosesPanel`), «Видео» (`BiomechanicsVideoPanel` + `BiomechanicsVideoStage` + `BiomechanicsVideoOverlay` + `BiomechanicsVideoStudio.css`) и WebGL-сцену `Biomechanics3DView.tsx` для упражнения (Three.js 0.160.1, риггированный `.glb`, Heatmap,
слои, силы, Ghost, камеры, HUD-оверлеи, FPS, пауза и освобождение GPU-ресурсов). UI строится на токенах темы/scoped CSS, тап-таргетах ≥44px, `aria-*`, safe-area, без процедурных примитивов вместо анатомии.

> **27.12.2026 — 10 секций и «3D-ролик»:** в `BiomechanicsLabHub` добавлена секция `clip` («🎬 3D-ролик»,
> `data-biomech-section="clip"`, `BiomechanicsClipEditor.tsx/.css`, scoped `.bce-*`) — параметрический редактор
> 3D-клипа: тумба-оборудование (`equipmentBox`), углы локтя/туловища/ТБС/колена/голеностопа, динамика/пауза,
> траектория таза (`rootOffset`), пресеты, экспорт видео 1280×720 (MediaRecorder + 2D-композит с HUD) / PNG / JSON.
> Секции взаимоисключающие (один WebGL). `BiomechanicsFullBody3D` получил пропы `equipmentBox`, `rootOffset`,
> `capture`, `onSceneReady` (императивный `renderFrame/getCanvas`), `badgeText`, `hintText`. Тест-иды и контракт —
> в навыке `biomechanics-clip-editor`; итерация 13: RU/EN-слой `BiomechanicsI18n.ts` (263 ключа; MotionSim/LabHub/WhatIfPanel/MediaLibrary), CV-метрики полного тела в `BiomechanicsVideoPanel` (`biomech-cv-full-body`); итерация 14: селектор 5 спек (`motion-spec-select`) в Motion Studio и RU/EN для `BiomechanicsVideoPanel` (словарь 399 ключей); `test:biomechanics` — 34 файла / 698 тестов (итерация 17: EN Motion Studio `biomechanics-motion-en.ts` + EN-поля `full-body.ts`/5 спек, карточка `biomech-rep-analysis` в VideoPanel, HUD `biomech-video-hud-rep-phase/-score/-speed` в Stage, `showNumbers`/`numbersDrawn` в Overlay, EN видео-студии `biomechanics-cv-en.ts`, ROM hint `44 из 65 DOF`; история итерации 16: HMR-ретаргет в live-anatomy — `externalPose`/`data-pose-source` (`poseSource` удалён; атрибут из фактического состояния: motion/clip/rest), `live-anatomy-pose-controls`, блок `motion-muscle-source` в Motion Studio, EN-модули `biomechanics-labhub-en.ts`/`biomechanics-muscle-source.ts`/`biomechanics-video-whatif-en.ts`, ROM 35/65; ранее итерация 15: live-риг `human-muscle-rig` в `anatomy-mode-live` + `BiomechanicsLiveAnatomy3D`, RU/EN панелей, 13 строк gravity/dynamics, ROM-колонка; обновлены проверки 9→10 секций
> в `biomechanics-lab-hub.test.tsx` и `biomechanics-open-anatomy.test.tsx`).

## Когда применять

- Правки `src/ui/screens/TrainingScreen_parts/`: `BiomechanicsLabHub.tsx`, `BiomechanicsMotionSim.tsx` (+ `.css`), `BiomechanicsOpenAnatomy3D.tsx` (+ `.css`), `BiomechanicsFullBody3D.tsx`, `BiomechanicsAnatomyPanel.tsx` (+ `.css`), `BiomechanicsPosesPanel.tsx` (+ `.css`), `Biomechanics3DView.tsx`, `BiomechanicsVideoPanel.tsx`, `BiomechanicsVideoStage.tsx`, `BiomechanicsVideoOverlay.ts`, `BiomechanicsVideoStudio.css`; их тестов.
- Вопросы «как устроены 10 секций», «режимы sim fullbody/exercise», «фаза/play/speed», «каталог 32 упражнений», «Custom Builder», «immersive/fullscreen», «2-фото скан», «Motion Studio/табы/сцена/ракурсы/HQ Open Anatomy/Кинематика/инспектор/график/порог тяги», «вкладка Анатомия/слои/пол», «вкладка Позы/9 поз/измерения без вердикта/экспорт JSON/CSV/симметрия», «видео-студия/оверлей/burn-in», «3D HUD/selectedBundleId», «Heatmap/слои/raycast/Ghost/камеры/силы/FPS».
- «3D-вьюер тормозит/течёт память», «пауза rAF на скрытой секции», «dispose()», «WebView/APK-вид», «FPS-бейдж».
- «Токены/44px/safe-area/aria/prefers-reduced-motion/light-dark-amoled», «verify:apk-design», «визуальный QA 390×844 и 1440×900».
- Любые изменения связки `BiomechanicsLabHub` ↔ `Biomechanics3DView` ↔ `BiomechanicsVideoPanel` (Split-Screen).

## Обязательная связка и честность

- Для любых задач с 3D/ригом/полным телом/движением загружай **оба**: `biomechanics-motion-sim` (движение, фазы, HUD, таймлайн, мышцы только с тягой) + `body-map` (2D-карта, риг `anatomy_athlete.glb`,
  манифест, лицензии, слои/GLB). Этот навык — про 3D-вьюер, UX лаборатории, доступность, производительность и визуальный QA.
- CV/видео-панель и её экспорт — `biomechanics-cv-video`; тесты/GLB-валидация/эмулятор — `biomechanics-testing-qa`; данные/бэкапы/OTA — `biomechanics-data-export`; скоринг/Safe Zone —
  `biomechanics-scoring-rehab`; медицинские границы — `biomechanics-safety-medical`.
- Никаких процедурных примитивов (Sphere/Cylinder/Capsule/Box) и «палка-палка-огуречик»: анатомия — только реальные `.glb`: HQ Open Anatomy 3D (`open-anatomy-male.glb` 7 614 076 Б, `open-anatomy-female.glb`
  8 134 732 Б; Meshopt+quantization, ~1.03 млн треуг., 128 (male) / 133 (female) мешей, 147 структур/41 группа мышц) и риггированный `anatomy_athlete.glb` (109 sub-mesh: кожа, скелет, 107 `muscle_*`; 35 костей; 2.44 МБ,
  0 примитивов). Инвентарь — `equipment_atlas.glb` (5 мешей, включая `equip_barbell`). Второй WebGL-рендер не создавать: секции взаимоисключающе монтируются.
- Не подменяй данные: экраны показывают реальный вывод `simulateExercise`/`simulateExerciseCurve`/`simulateFullBodyCurve`/CV/`evaluateBodybuildingPose`; числа — из модели, а не «на глаз». Модельные оценки помечаются как модельные;
  полное тело (`full-body.ts`) — кинематико-нормированный слой (0..1, PULL, не Ньютоны), это не медицинская диагностика. Motion Studio по умолчанию показывает **HQ Open Anatomy 3D** (статическая
  анатомическая поза: меняются Heatmap/выбор, не анимация по фазам; Heatmap групповой 41 vs 107), опционально — «Кинематика» (анимация синтетического рига 35/107 по фазам), без WebGL — SVG-фолбэк.
  `Biomechanics3DView` (режим `exercise`) ставит позу/силы упражнения из legacy `SimulationFrame` (`fullBodyFrame` — опциональный хук Heatmap, из Hub не передаётся; `selectedBundleId` передаётся для HUD).
  HQ Open Anatomy — open-anatomy-3d, CC BY 4.0; атрибуция BodyParts3D/HuBMAP/MakeHuman обязательна (`OPEN_ANATOMY_ATTRIBUTION.md`); GLB/каталог/атрибуция проверяются guard (67 prod) и 2 файловыми тестами; **итерация 15:** «Анатомия · 3D» получила второй режим `anatomy-mode-live` — `BiomechanicsLiveAnatomy3D.tsx/.css` на `human-muscle-rig` v1.2.0 (GLB M/F 2.17/2.19 МБ в `public/models/`, LBS 118 суставов, 4 слоя-примитива, палитра 2048×8, 8 клипов, raycast UV→cell, `heatmapByGroup`/amber-подсветка, `prefers-reduced-motion`, dispose, fallback), список 28 групп движка (`live-anatomy-group-<id>`), клип-комбобокс `live-anatomy-clip-select`, `live-anatomy-play`/`live-anatomy-timeline`, карточка `live-anatomy-selected`, покрытие 28/28 и 102/107 (5 unmapped), атрибуция HMR; карта `human-muscle-rig-map.ts` (28/28 групп, 102/107 пучков), HQ-режим по умолчанию не изменён. **Итерация 16:** `BiomechanicsLiveAnatomy3D` получил проп `externalPose?: HmrExternalPose | null` и вычисляемый `data-pose-source` (externalPose → motion; клип в GLB и не `prefers-reduced-motion` → clip; иначе rest; проп `poseSource` удалён) (в `applyAnimation` приоритет `externalPose > clip > rest`: `mixer.stopAllAction()`, `resetRestPose()`, кватернионы по именам костей, `pelvis.position`, `invalidateBounds`, `updateMatrixWorld`, `needsRender`; `reducedMotion` статическую позу не блокирует; при снятии — прежняя логика клипа/rest); в `BiomechanicsAnatomyPanel` в live-блок добавлена секция `live-anatomy-pose-controls`: тумблер `live-anatomy-pose-toggle` (`aria-pressed`), `live-anatomy-spec-select` + `live-anatomy-spec-option-<slug>` (5 FULL_BODY-спек, `titleRu`/`titleEn`), слайдер `live-anatomy-pose-phase` 0–100 (disabled без позы), `live-anatomy-pose-reset`, `live-anatomy-pose-note` (RU/EN из `HMR_RETARGET_NOTE_*`); выбор клипа/«Покой» и reset выключают позу; `externalPose = retargetHmrForMotionSpec(spec, phase, anthropometry)` в `useMemo` (`anthropometry` — опциональный проп, дефолт `normalizeAnthropometry(null)`); CSS — только `.an-pose-*`. Ретаргет приближённый: итерация 17 — 48 aim-костей, 24 из 35 суставов задают цели, 11 не поддержаны (пальцы и пояс добавлены; приближения — 4 пальца по одной линии, пояс по 1 aim-кости, `*_03` identity); мышцы/Heatmap не ретаргетятся (LBS-скиннинг HMR), не суставная точность. Вкладка «Позы» — 9 поз: 2 reference с ориентирами прототипа (у `double_biceps_back` пороги явно перенесены с переднего ракурса; не судейская оценка), 6 measure без вердикта/без порогов, `free`; подсказки ракурса по выбранной позе (`viewHintRu`/`poseViewHintRu`); экспорт результата JSON/CSV локально (в APK — `saveTextFileApk`, на web — `Blob` + отложенный `revokeObjectURL`); «Анатомия» — справка, не диагноз.

## Точки входа и оболочка `BiomechanicsLabHub`

- Вход: lazy-вкладка `biomechanics_lab` в `TrainingScreen.tsx` (deep-link `biomechanics`/`biomechanics_lab`), а также ленивый инструмент в `PlannerToolsPanel.tsx` (ПЛ/ББ). Заголовок: «🧬 Биомеханика ·
  пучки мышц · видеоанализ», строка «Offline-First · 32 упражнения · риггированная 3D-анатомия (.glb PBR) · CV на устройстве».
- Дисциплины: `BODYBUILDING` (ББ), `POWERLIFTING` (ПЛ), `WEIGHTLIFTING` (ТА), переключатель `role="group"` с `aria-pressed`, `data-biomech-discipline`.
- 10 секций (`data-biomech-section`, `aria-pressed`): `sim` «🧊 3D-симулятор», `video` «🎥 Моё видео», `poses` «💪 Позы · бодибилдинг»,
  `anatomy` «🫀 Анатомия», `diary` «📓 Дневник», `optimize` «🎯 What-If · Safe Zone», `match` «🧬 Матчмейкер · Архетип». При
  смене секции нативная fullscreen/immersive закрывается; секции взаимоисключающе монтируются (один WebGL-контекст).
- В `sim` — переключатель режимов `fullbody` (Motion Studio) / `exercise` (3D-вьюер упражнения):
  `data-testid="biomech-sim-mode-fullbody|exercise"`, `aria-pressed`; второй режим размонтирован, чтобы
  не держать два WebGL-контекста. По умолчанию — `fullbody`.
- Состояние симулятора: `exerciseSlug` (по умолчанию `barbell_back_squat_high_bar`), `phase` 0–100, `playing`, `speed` 0.25/0.5/1 (по умолчанию 0.5), `loadKg`, `equipment`, `mobility`, `rehab`,
  `renderMode`, `layerDepth`, `showForces/Trajectory/Ghost`, `cameraPreset`, `selectedBundle`, `immersive`. Автопрокрутка фазы — `setInterval` 50 мс, шаг `0.9 * speed`, на 100% сброс в 0; таймер тикает
  только при `section === 'sim'` (при уходе из секции очищается); кнопки ±1%, «Яма 50%», кнопка Play/Pause
  (`data-testid="biomech-play"`), слайдер (`biomech-phase`, `minHeight: 44`).
- `simFrame` = `simulateExercise({ exercise, anthropometry, phasePct, loadKg, discipline, equipment, mobility, pulleyOriginCm })`; `curve` = `simulateExerciseCurve` (stepPct 5, cycleDurationSec 4);
  `trajectory` = `barTrajectoryCm` (stepPct 4); всё в `useMemo`, без пересчётов в рендере без нужды.
- Сцена `sim`: карточка с `Biomechanics3DView` (`active={section === 'sim'}`, height 360 обычный / `max(340, 62% innerHeight)` в immersive), кнопки: «⛶ На всё окно» (`biomech-fullscreen`), «⚙ Точки
  настройки», «Силы», «Траектория», «Призрак» (disabled без зафиксированной позы), 4 режима рендера (`MUSCLES_3D_PBR`, `COMBINED_3D_FORCES`, `SKELETON_3D`, `CAD_SCHEMATIC`), пресеты камеры
  (сагиттальная/фронтальная/3/4/сзади), слои 0–3 (Кожа/Поверхностные/Глубокие/Скелет), «Зафиксировать Позу А» + Δ плеч/момента Ghost, экспорт PDF/SVG профиля.
- 3D упражнения в `section === 'sim'` / `simMode === 'exercise'`: переключатель источника `biomech-3d-source-own` (наш `Biomechanics3DView`) ↔ `biomech-3d-source-talktofit` (ленивый `BiomechanicsTalkToFit3D.tsx/.css`: canvas `talktofit-canvas`, ошибки формы `talktofit-mistake-*`/`talktofit-form-good`, мышцы `talktofit-muscle-*`, кадр синхронно с `phase`, `talktofit-match-note`, `talktofit-attribution`, fallback `talktofit-fallback`/`talktofit-unavailable`; один WebGL — второй вид размонтируется; итерация 10).
- Блок полного тела в `section === 'sim'` (режим `fullbody`): `<div data-biomech-motion-sim-block="true"><BiomechanicsMotionSim anthropometry={anthropometry} /></div>`
  (каталог 32 упражнений не менялся). `BiomechanicsMotionSim.tsx` + `BiomechanicsMotionSim.css`
  — **Motion Studio** (scoped `.bm-*`, тёмный blueprint в любой теме; responsive: ≥1080px 2 колонки, 720–1079px
  стек, ≤719px одна колонка): шапка с хлебными крошками и чипами `FULL_BODY`, `PULL-only`,
  `35 суставов · 65 DOF`, `107 пучков`, `8/8 регионов`; 5 табов (`role=tablist`/`tab`/`tabpanel`, `aria-selected`,
  ArrowLeft/Right/Home/End; все панели в DOM, неактивные `hidden`; `motion-tab-*`/`motion-panel-*`):
  `Сводка`, `Пучки (31)`, `Суставы (20)`, `Кривые`, `Методика`; в «Сводке» — `motion-region-summary`, `motion-kinematics-summary` (размах/L-R-симметрия, итерация 10), `motion-dynamics-summary` (GRF/CoP + 13 строк (12 суставов + голова MIDLINE) с инерцией, итерации 12/15)
  (8 регионов, 0..1 + топ-5) и `motion-gravity-summary` (ЦМ путь/размах/ΔE Дж + 13 строк Н·м (итерация 15; ранее 12),
  de Leva 1996, проп `anthropometry` профиля); `simulateFullBodyCurve(spec, { stepPct: 1, anthropometry })`
  в `useMemo` (101 кадр) по `straight-punch.spec.json`.
  - Сцена `motion-stage`: переключатель **HQ Open Anatomy 3D** (по умолчанию, `motion-stage-hq`,
    `data-scene="webgl-hq"`) / **«Кинематика»** (`motion-stage-kinematic`, `data-scene="webgl-3d"`) /
    SVG-фолбэк без WebGL (`data-scene="svg-fallback"`). HQ — `BiomechanicsOpenAnatomy3D` (`motion-anatomy-3d`,
    `open-anatomy-canvas`, `open-anatomy-fallback`): `open-anatomy-{male,female}.glb` (Meshopt+quantization,
    ~1.03 млн треуг., 128 (male) / 133 (female) мешей, 147 структур/41 группа мышц, статическая анатомическая поза, CC BY 4.0);
    flesh `#9b4a3f`, Heatmap по 41 группе из `FullBodyFrame` (`activationByAnatomyKey`), выбранная группа
    amber `#fbbf24`; слои кожа/скелет/мышцы (органы/сосуды/нервы скрыты по умолчанию), пол M/F; 3 ракурса
    `motion-view-oblique|side|front`, тумблеры `motion-toggle-labels|pull|com|grid`, зум 1..2.2
    `motion-zoom-in|out|fit` (цели ≥44px), raycast по мышцам → выбор. «Кинематика» — `BiomechanicsFullBody3D`
    (синтетический риг `anatomy_athlete.glb` 35/107 с анимацией по фазам). SVG-сцена `motion-svg` (600×460,
    `role="img"`) с 3 ракурсами, силуэтом, линиями тяги (порог `motion-pull-threshold` 0..0.5 +
    `motion-pull-counter`), «брюшком» (`data-pull-belly`) + выноской (`data-muscle-callout`), плашками углов
    (compact ≤719px: 4 ключевых + выбранный), линиями тяги/ЦМ, ЦМ; бюджет узлов сцены ≤380 (факт ~280) —
    для «Кинематики»/fallback.
  - Инспектор: `motion-selected-muscle` (активация/tension 0..1, бары, mode, role, source, joints, PULL, note;
    значение и бар `tensionNorm` окрашены по `tensionNorm`, не по `activationNorm`; в «Сводке» — справочный блок
    `motion-muscle-source` из `biomechanics-muscle-source.ts`: `data-source-status=SOURCED|NOT_FOUND|NOT_IN_REGISTRY`,
    строки `motion-muscle-source-row` с `data-metric`, `motion-muscle-source-empty`/`-coverage`/`-disclaimer`, покрытие
    58/73/289/14, existing → `NOT_IN_REGISTRY`, «справочно — не используется в активации и скоринге»; итерация 16),
    `motion-phase-card`,
    `motion-mini-stats`/`motion-selected-joint`, порог тяги, 31 кнопка-пучок
    `motion-muscle-<bundleId>`, таблица 20 строк `motion-angle-<joint>-<dof>` + `motion-joint-btn-*`, график
    `motion-curve-select`/`motion-curve-chart`/`motion-curve-path`/`motion-curve-current`, «Методика» (`modelNote`,
    assumptions/limitations, `engineSupport 7/13`, 8 регионов, PULL, дисклеймер).
  - Таймлайн `motion-timeline`: слайдер 0–100% (шаг 1, `motion-slider`), 6 фаз-чипов (`motion-phase-btn-<id>`),
    Play/Pause (`motion-play`), ±1%, скорости 0.25/0.5/1; `prefers-reduced-motion` (автоплей не стартует, шаг 2%,
    CSS-анимации off). Футер: `motion-catalog` 35/107 и 8/8, `motion-engine-support`, `motion-model-note`
    («не диагноз / не медицинская рекомендация»).
  - **Честно:** HQ-модель статична (поза не анимируется; меняются Heatmap/выбор), Heatmap групповой
    41 группа vs 107 пучков (часть proposed-групп без меша), SVG-фолбэк схематичен (на 390px подписи ~9.4px,
    значения дублируются в инспекторе); анимация фаз — только в опциональной «Кинематике» на синтетическом риге.
- Immersive: `position: fixed; inset: 0; zIndex: 9999; background: #0B0F19; overflow: auto`; padding-safe-area `max(10px, env(safe-area-inset-top/right/left))` и
  `paddingBottom: max(96px, calc(env(safe-area-inset-bottom) + 88px))`; обычная оболочка — `padding: '8px 10px 104px'`. Вход/выход — `document.documentElement.requestFullscreen`/
  `webkitRequestFullscreen` с тихим catch для WebView; подписка на `fullscreenchange`/`webkitfullscreenchange` сбрасывает `immersive`; очистка на unmount. `changeSimMode`
  при `exercise → fullbody` сбрасывает `immersive` и вызывает `exitNativeFullscreen()` (чтобы не остаться
  в fixed-оболочке без кнопки выхода).
- Каталог: 32 упражнения (`data-biomech-exercise`, grouped, прокрутка `maxHeight: 150`), подпись «32 конфигураций · 15 базовых + ББ-блоки + ПЛ-вариации + ТА». Custom Builder: имя пресета, угол
  направляющих/рычага 0–90°, ось X/Y, «💾 Сохранить пресет» (`biomech-custom-save`) → локальный JSON (`he_biomech_custom_exercises_v1` + таблица), удаление, «📤 Экспорт JSON каталога» (`biomech-catalog-export`). В тесте после сохранения — 33 кнопки.
- Точки настройки: вес 0–300 кг шаг 2.5; каблук 0–3.5 см шаг 0.5; ротация носков 0–45°; наклон скамьи 0–75°; хват 25–110 см; мобильность (дорсифлексия 5–50°, ТБС 60–180°, грудной отдел 60–180°);
  постановка NARROW/SHOULDER_WIDTH/WIDE; гриф HIGH_BAR/LOW_BAR/FRONT; предплечье SUPINATED/NEUTRAL/PRONATED; источник нагрузки FREE_WEIGHT/CABLE_PULLEY/LEVER_MACHINE (+ точка ролика X −150..150, Y
  0..280 — сила по линии троса); экипировка (пояс/наколенники/лямки); тип грифа STIFF_POWER_BAR/DEADLIFT_WHIP_BAR/WL_OLYMPIC_BAR; IK-солвер мобильности `solveSquatGeometryForDepth`
  (требуемая/доступная дорсифлексия, мин. каблук, наклон таза/бедра, «Применить каблук» с округлением до 0.5 см).
- Метрики и оценка: L4–L5 момент/сдвиг/компрессия, моменты колена/ТБС/голеностопа, PFJ, tibiofemoral shear, ЦМ от середины стопы, CoP пятка/носок, высота/дрейф грифа, пик скорости грифа, Bar Whip
  поправка, Safe Zone; оценка /100 + грейд, вердикт `+ / ! / →`.
- Heatmap: список `curve.muscleSummaries` по пику активации, кнопки `data-biomech-bundle` (`minHeight: 44`), палитра 0–20% `#334155`, 21–45% `#0EA5E9`, 46–70% `#F59E0B`, 71–85% `#F97316`, 86–100%
  `#EF4444`; тап по пучку в 3D или списке открывает `biomech-bundle-card` (сейчас/пик при угле/режим ECCENTRIC|CONCENTRIC|ISOMETRIC/вклад в момент/длина волокна/описание).
- Секция `video`: **видео-студия** `BiomechanicsVideoPanel.tsx` + `BiomechanicsVideoStage.tsx` +
  `BiomechanicsVideoStudio.css` + `BiomechanicsVideoOverlay.ts` (скрытая секция не декодирует видео и не
  держит live; см. `biomechanics-cv-video`): 6 табов инспектора (`Оценка`/`Дефекты`/`Метрики`/
  `3D Split-Screen`/`Данные`, `role=tablist`, `biomech-video-tab-*`/`biomech-video-tabpanel-*`), сцена
  `biomech-video-stage`/`biomech-scene-svg` (скелет/гриф/HUD), таймлайн `biomech-video-timeline` с
  дефектами/повторами/фазами, Play/Pause, демо, ручные правки, экспорт CSV/JSON/SVG/PDF/PNG/burn-in,
  Side+Front, Live VBT; чёткий оверлей `drawPoseOverlay` (14 пар, 2 слоя: тёмная подложка + cyan `#38bdf8`,
  amber-суставы `#f5b942`, тёмные капсулы углов, `uiScale`, заглушка «Поза не распознана…»).
  `active=false`: `abortRef`/`frontAbortRef`/`burnAbortRef` отменяют анализ файла/второй проекции и burn-in,
  `busy/progress/status` сбрасываются, поздние промисы игнорируются, objectURL сохраняются для возврата;
  `Biomechanics3DView` (Split-Screen) монтируется только при `activeTab === 'scene3d'`; `jumpToDefect`:
  `currentTime = ((frames[0]?.tMs ?? 0) + d.timestampMs)/1000`, подпись «+{ms} мс от начала разбора» (без
  «PTS»); ранний отказ live закрывает `AudioContext` и чистит `video.srcObject`; file-input сбрасывает
  `value`; гонка burn-in — UI обновляется только для актуального `ctrl`.
- Секция `poses`: `BiomechanicsPosesPanel.tsx/.css` (`biomech-poses-panel`) — русский UI, 9 кнопок `bp-pose-<id>`
  (`POSE_IDS`), фото/камера/демо-кадр (`public/biomechanics/poses/demo_double_biceps.jpg` 124 264 Б), MediaPipe
  Pose 33 точки (`detectForVideo(canvas, nextPoseTimestampMs())`, fallback `detect()`). 2 reference — «Двойной
  бицепс спереди» и «Двойной бицепс сзади» (локоть 60–110°, плечо ≥140°, симметрия L/R ≤15° — warn-эвристика
  «Хорошо · проверьте симметрию»; у заднего ракурса пороги **явно помечены как перенесённые с переднего**;
  карточка критериев `bp-criteria`). 6 measure-поз (`side_chest` «Боковая грудь», `triceps_side` «Трицепс
  сбоку», `lat_spread_front` «Широчайшие спереди», `lat_spread_back` «Широчайшие сзади», `abs_thigh` «Пресс и
  бедро», `most_muscular` «Самая мускулистая») — карточка `bp-measure-note` вместо критериев, `verdict:
'neutral'`, `criteria: []`, Δ>15° — только эвристическое предупреждение, подпись «Ориентиры не калиброваны;
  только измерения, без оценки», headline «Измерения позы (без вердикта)», без выдуманных порогов; таблица углов
  у measure включает колени/ТБС; «Свободная поза» (neutral, без вердикта), `no_person`; дисклеймер «не судейская
  оценка и не медицинская диагностика». Подсказки ракурса: `poseViewHintRu(poseId)` (`double_biceps_front`/
  `lat_spread_front`/`abs_thigh`/`most_muscular` — спереди/произвольный, `double_biceps_back`/`lat_spread_back` —
  сзади, `side_chest`/`triceps_side` — сбоку, `free` — произвольный) в статусах `no_person`/ошибки детекции,
  пустой сцене и «Как снять кадр» — под выбранную позу, не всегда «спереди». Экспорт: карточка `bp-export`,
  кнопки `bp-export-json` / `bp-export-csv` (disabled без результата), фиксированные имена
  `biomech-pose-result.json/.csv` (без `Date.now`); в APK (`isNativeApp()`) — `saveTextFileApk(filename,
text, mime)` (Документы + системный Share, статусы «Файл … передан/сохранён (APK)» / честная ошибка), на
  web — локально `Blob` + `URL.createObjectURL` + `<a download>` (ссылка удаляется) + отложенный
  `revokeObjectURL` через `setTimeout(..., 0)` (не синхронно), статус «Скачивание … начато локально» /
  ошибка Blob/object URL без падения; JSON: `poseId`, `poseLabelRu`,
  `personFound`, `visibilityOk`, `verdict`, `headlineRu`, `summaryRu`, `angles`, `symmetry`, `criteria`,
  `warningsRu`, `tipsRu`, `sourceNoteRu`, `disclaimerRu`, `disclaimerSubRu`; CSV — BOM `\uFEFF`,
  RFC-4180-экранирование, кириллица, CRLF; сеть не используется. Логика —
  `src/engines/biomechanics/poses.ts` (+ реэкспорт в `index.ts`). Углы считаются в пиксельном/аспект-пространстве:
  панель передаёт реальные размеры кадра (`videoWidth/Height`, `naturalWidth/Height`) в `PoseFrameSize`
  (3-й аргумент `evaluateBodybuildingPose`/`angleDeg`, дефолт 1:1); при `valueDeg === null` — подсказка «Угол
  не рассчитан — проверьте кадр и видимость точек…» (без ложных «согните/раскройте»); гонка камеры закрыта
  `cameraStartingRef`/`cameraSessionRef`/`activeRef` (guard до `await getUserMedia`, устаревший поток
  останавливается, фото/демо/повторный клик/`active=false`/unmount инвалидируют pending).
- Секция `anatomy`: `BiomechanicsAnatomyPanel.tsx/.css` (`biomech-anatomy-panel`) — пол M/F
  (`anatomy-sex-male|female`), слои `anatomy-layer-skin|skeleton|muscles|organs|vessels|nerves` (по
  умолчанию кожа/скелет/мышцы), сцена `anatomy-scene` (`BiomechanicsOpenAnatomy3D`), русский список 41
  мышцы (`anatomy-muscle-<key>`), карточка `anatomy-selected-card` (в т.ч. «Пучки движка (N)» —
  `anatomy-selected-bundles`), `anatomy-attribution` (BodyParts3D/
  HuBMAP/MakeHuman, open-anatomy-3d CC BY 4.0), `anatomy-bundle-coverage` (92 из 107 на 41 группе мышц;
  15 пучков в 4 группах без меша: deep_hip_rotators, hip, mastication, shoulder), дисклеймер «анатомическая справка; не диагноз»; выбор
  кликом в сцене; при открытии `anatomy` Motion Studio размонтирован (один WebGL). `chooseSex` без
  setState в updater, сбрасывает `readyInfo`/`unavailableReason`, сцена пересоздаётся `key={sex}`; чип
  «статичная поза»; русские категории/системы (`ANATOMY_CATEGORY_LABELS_RU`/`anatomyCategoryRu`, 12);
  fallback-текст «3D-сцена отключена; … список мышц и карточка» (без подмены примитивами). В live-режиме (итерация 15):
  `anatomy-mode-live`, `live-anatomy-3d`, `live-anatomy-clip-select`, `live-anatomy-play`/`live-anatomy-timeline`,
  `live-anatomy-group-<id>`, `live-anatomy-selected`, покрытие 28/28 и 102/107 (5 unmapped), атрибуция HMR; итерация 16 —
  `live-anatomy-pose-controls`: `live-anatomy-pose-toggle` (`aria-pressed`), `live-anatomy-spec-select` +
  `live-anatomy-spec-option-<slug>` (5 FULL_BODY-спек), `live-anatomy-pose-phase` 0–100, `live-anatomy-pose-reset`,
  `live-anatomy-pose-note` (RU/EN), `data-pose-source` (motion > clip > rest; выбор клипа/«Покой» и reset выключают позу).
- Секция `diary`: сводка Closed-Loop (сессии, средняя оценка, Golden Reference, VBT-авторегуляция, недельный тоннаж по пучкам), кнопки применения авторегуляции (payload `pri`: `volumeMult`/`rirShift`)
  и объёма (`volume`: sets) через `planner-bridge` (`he_planner_apply`), список сессий с «⭐ Золотой эталон»/удалением, сравнение «До/После» при ≥2 сессиях, опциональный `BiomechanicsSyncManager` (по
  умолчанию выключен, видео-бэкап запрещён, только JSON-метаданные ≤30 КБ, OTA SHA-276), JSON-бэкап.
- Секция `optimize`: What-If (`optimizeWhatIf`) с целями `quadriceps`, `glutes`, `minimize_shear`, `offload_knee`, `power` → Δ плеч/моментов/активации/PFJ, «Применить и показать Ghost»; `runWhatIf` чистит прежний таймер; Safe Zone/Rehab:
  зоны `L4_L5`, `PATELLOFEMORAL`, `KNEE`, `SHOULDER_IMPINGEMENT`, `ELBOW_LIGAMENTS`, лимиты сдвига 400–1800 Н (по умолчанию 1200) и сгибания колена 40–120° (по умолчанию 95),
  `resolveSafeZoneLimits`/`evaluateSafeZoneFrames`, флаги и советы. Медицинские формулировки — по `biomechanics-safety-medical`, без диагнозов/дозировок.
- Секция `match`: Biomechanical Matchmaker — 34 целевых пучка (`MUSCLE_CATALOG`, `data-biomech-target`), `rankExercisesForTarget` (пик активации, SMH, SFR, сдвиг L4–L5, момент колена, пресет,
  safety-флаги, «Открыть в симуляторе»); 2-фото скан (фронт + бок, `image/*`, MediaPipe Pose локально, `scanTwoPhotos`, aspect-corrected + `world_landmarks`): Femur/Torso, Tibia/Femur, Ape Index,
  Humerus/Torso и рекомендации; `loadImageWithTimeout` (10 с), `AbortSignal`, `mountedRef`/`photoScanSeqRef`,
  очистка objectURL, file-input сбрасывает `value` (повторный выбор того же файла). Без распознавания —
  честное сообщение, без выдуманных пропорций.

## `BiomechanicsOpenAnatomy3D` — HQ-анатомия (Motion Studio / «Анатомия»)

- Three.js 0.160.1, `GLTFLoader` + `MeshoptDecoder` (`three/examples/jsm/libs/meshopt_decoder.module.js`),
  `OrbitControls`, PMREM/RoomEnvironment, ACESFilmic, свет/сетка/фон `#050b16`; грузит
  `assetUrl('models/open-anatomy-${sex}.glb')` (male 7 614 076 Б, female 8 134 732 Б; glTF 2.0 +
  `EXT_meshopt_compression` + `KHR_mesh_quantization`, ~1.03 млн треуг., 128 (male) / 133 (female) мешей; материалов/текстур в
  GLB нет — цвета задаёт вьюер; статическая анатомическая поза, **без рига/анимации**).
- Props: `sex`, `frame?`, `selectedBundleId?`, `selectedAnatomyKey?`, `showSkin/showSkeleton/showMuscles/
showOrgans/showVessels/showNerves`, `showHeatmap/showLabels/showCom/showGrid`, `view`, `zoom`, `fitNonce`,
  `active`, `onPickAnatomyKey`, `onUnavailable`, `onReady`. Слои по умолчанию: кожа/скелет/мышцы, органы/
  сосуды/нервы скрыты. Цвета: flesh `#9b4a3f`, Heatmap `heatmapColor` по активации группы из
  `FullBodyFrame` (`activationByAnatomyKey`), выбранная группа amber `#fbbf24`, скелет ivory, кожа
  полупрозрачная (10%). Raycast по мышцам → `onPickAnatomyKey`, HTML-подписи, `data-testid="open-anatomy-*"`
  (`open-anatomy-3d`, `open-anatomy-canvas`, `open-anatomy-fallback`, `open-anatomy-ready`, `open-anatomy-hover`,
  `open-anatomy-label-<key>`). Пауза rAF (`document.hidden`/`IntersectionObserver`/`active`), DPR ≤1.75,
  полный `dispose()`. Маппинг 41 группы ↔ `groupId` каталога — `src/data/biomechanics/open-anatomy-map.ts`
  (группы без меша не подсвечиваются; маппинг групповой, не по 107 пучкам; `shoulder: []` — не дельты,
  дельты `deltoids` → `deltoid_l/r`; `comToOpenAnatomyPosition` `{x:-z,y,z:x}` без зеркалирования, `z>0`
  справа → `x<0`; `ANATOMY_CATEGORY_LABELS_RU`/`anatomyCategoryRu` — 12 русских категорий). OrbitControls
  `target` сбрасывается только при смене ракурса/Fit (`resetDir`), пользовательский pan сохраняется.
  Fallback-текст честный: «3D-сцена отключена; … список мышц и карточка» (модель не подменяется
  примитивами).

## `Biomechanics3DView` — WebGL2 PBR сцена (режим `exercise`)

- Props: `simulation: SimulationFrame`, `equipment?`, `renderMode` (`MUSCLES_3D_PBR|COMBINED_3D_FORCES|SKELETON_3D|CAD_SCHEMATIC`), `layerDepth` 0–3, `skinAlpha` (18% по умолчанию), `showForces`,
  `showTrajectory`, `showGhost`, `ghostSimulation?`, `cameraPreset` (`SAGITTAL_LEFT|SAGITTAL_RIGHT|FRONTAL|THREE_QUARTER|POSTERIOR`), `trajectory?` (см), `retarget?` (кватернионы костей + `rootOffset`), `selectedBundleId?: string | null` (HUD выбранного пучка; Hub передаёт `selectedBundle`), `fullBodyFrame?: { muscles: [{ bundleId, activationNorm?, tensionNorm?, role? }] } | null` (переопределяет Heatmap по совпадению `bundleId`; из Hub пока не передаётся), `onSelectBundle?`, `height` (380 по умолчанию), `active` (true).
- Рендер: `THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })`, `pixelRatio ≤ 2`, `ACESFilmicToneMapping` (exposure 1.05), `SRGBColorSpace`; фон/туман
  `#050b16` (холодные сетки); IBL — `PMREMGenerator` + `RoomEnvironment` (в try/catch); свет Hemi + 3 Directional; сетка пола GridHelper(6, 30) и (6, 60) (100/50 мм), оси 0.55; камера
  `PerspectiveCamera(38, w/h, 0.05, 40)`; `OrbitControls` с damping 0.08, `target (0, 0.98, 0)`, дистанция 0.9–8, `maxPolarAngle 0.96π`. Пресеты камер: позиции `[-3.2,1.05,0]`, `[3.2,1.05,0]`,
  `[0,1.1,3.2]`, `[2.2,1.5,2.4]`, `[0,1.15,-3.2]`, цель `(0,0.98,0)`.
- Ассеты: `GLTFLoader` грузит `assetUrl('models/anatomy_athlete.glb')` и `assetUrl('models/equipment_atlas.glb')` относительно `import.meta.env.BASE_URL` (без CDN; в APK лежат в
  `assets/public/models/`). `muscle_<bundleId>` → `state.muscles`, `body_skin_surface` → кожа, `skeleton_frame` → скелет; `equip_barbell` повёрнут на `Math.PI/2` и следует за `pose.points.bar`;
  инвентарь скрывается в `SKELETON_3D`/`CAD_SCHEMATIC`.
- Нет WebGL/рендерера или ошибка загрузки `.glb` → `data-testid="biomech-3d-fallback"` в blueprint-стиле
  (сетка/скобки, «3D-СЦЕНА НЕДОСТУПНА», честный текст «анатомическая модель не подменяется примитивами»).
  В jsdom тест ожидает именно fallback и отсутствие `cylinder/capsule/огуречик`.
- HUD-оверлеи поверх canvas (`pointerEvents:'none'`): `biomech-3d-hud` (3D-АНАТОМИЯ · PBR, WebGL2,
  35 костей · 107 пучков · 109 sub-mesh, режим/слой), `biomech-fps`, `biomech-3d-selected` (bundleId, слой
  глубокий/поверхностный, активация % или «активация: нет данных», режим, подпись «выбран в 3D-сцене ·
  модельная оценка») при `selectedBundleId`, иначе `biomech-3d-hint` (подсказка камеры); виньетка + 4 cyan-скобки.
  GLB/меши/`applyPose`/ретаргетинг/слои/Heatmap/raycast/силы/`dispose`/rAF не менялись.
- Поза: `applyPose` сбрасывает кватернионы костей, задаёт `Hips` y = `0.98 + (hipY − 0.95)` и наклоны Spine/Chest/конечностей по углам `SimulationFrame.pose`; `retarget` применяется после позы:
  `local = inv(parentWorld) * world` по `RIG_PARENTS` (35 костей: 17 прежних + Pelvis, Jaw, Clavicle/Scapula, FootArch/Toe, Thumb/Fingers;
  кватернионы, которых нет в retarget, дают identity относительно родителя), `Hips` = `0.98 + rootOffset.y`.
  Поза/силы по-прежнему из legacy `SimulationFrame` (это 3D-вьюер **упражнения**; полное тело — в Motion Studio:
  HQ Open Anatomy или «Кинематика»); `fullBodyFrame` влияет только на Heatmap пучков. Ghost: `SkeletonUtils.clone` модели, `MeshBasicMaterial` wireframe `#38bdf8`, opacity 0.22,
  `depthWrite: false`, поза из `ghostSimulation`.
- Слои и режимы: `layerDepth 0` — кожа (opacity 0.55), `1` — поверхностные (скрыт `DEEP_BUNDLES`: 60 глубоких пучков из 107), `2` — поверхностные+глубокие, `3` — скелет; `skinAlpha` по умолчанию 0.18;
  `SKELETON_3D` — кожа 0.1, `CAD_SCHEMATIC` — 0.16 + wireframe; в `SKELETON_3D`/`CAD_SCHEMATIC` мышцы скрыты. Heatmap: цвет/emissive из `frame.heatmap[id]`, `emissiveIntensity = 0.25 + activation*0.9`,
  roughness 0.48, metalness 0.02; при переданном `fullBodyFrame` `activationNorm`/`tensionNorm` пучка с
  совпавшим `bundleId` переопределяют Heatmap (сейчас хук не подключён из Hub).
- Raycast: `pointerdown` на canvas → `THREE.Raycaster` по видимым мышам → `onSelectBundle(bundleId)`. Альтернатива для доступности — список пучков-кнопок в Hub (открывает ту же карточку); не делай
  выбор пучка «только тапом по 3D».
- Силы (`showForces` или `COMBINED_3D_FORCES` при `MUSCLES_3D_PBR`/`COMBINED_3D_FORCES`): пунктирная Line of Gravity от ЦМ, зелёный GRF от лодыжки, красная сила тяжести грифа, плечи KNEE/HIP/L4–L5
  (цвет: <15 см зелёный, ≤30 жёлтый, >30 розовый), кольцо-маркер ЦМ `RingGeometry(0.024, 0.036, 24)` `#00e68a` (маркер сил, не геометрия тела). Траектория — линия `#38bdf8` из `trajectory` (xCm→z,
  yCm→y).
- FPS-бейдж `data-testid="biomech-fps"` обновляется каждые 500 мс: ≥50 зелёный, ≥30 жёлтый, иначе оранжевый; текст вида `59 FPS · мышцы · WebGL2` (до первого замера — `WebGL2 PBR · мышцы`). Контейнер —
  `data-testid="biomech-3d-view"`, `touchAction: 'none'`.

## Производительность, WebView и память

- Один rAF-цикл на сцену; `active=false` → `state.pause()` (`cancelAnimationFrame`), `active=true` → `resume()`; при переключении секции `sim` компонент не рендерит кадры вхолостую. Секции `sim`/`anatomy`/`poses`/`video` взаимоисключающе монтируются — не запускай второй
  WebGL-контекст/дублирующий рендер.
- Motion Studio: HQ Open Anatomy — отдельный WebGL-цикл (`BiomechanicsOpenAnatomy3D`: пауза по
  `document.hidden`/`IntersectionObserver`/`active`, DPR ≤1.75, dispose геометрий/материалов); SVG-фолбэк и
  «Кинематика» (по умолчанию SVG-сцена) — бюджет узлов ≤380 (факт ~280), scoped CSS, расчёты в `useMemo`
  (`simulateFullBodyCurve` 101 кадр), без внешних URL/шрифтов. Вкладка `anatomy` при открытии размонтирует
  Motion Studio (один WebGL).
- `dispose()`/`release()` при размонтировании и ошибке GLB: отмена rAF, снятие `pointerdown`/`resize`, `ResizeObserver.disconnect()`, `controls.dispose()`, `geometry.dispose()`, `disposeMaterial()`
  (включая map/normalMap/roughnessMap/emissiveMap/aoMap/alphaMap), очистка `forceGroup`/траектории, `envRT.dispose()`, `pmrem.dispose()`, `scene.environment = null`, `renderer.dispose()`,
  `forceContextLoss()`, удаление canvas, `refs.current = null`. Флаг `disposed` не даёт позднему колбэку `GLTFLoader` добавить сцену после cleanup (загруженное сразу освобождается). В HQ —
  `disposeObject` + `dispose()` + отключение `IntersectionObserver`.
- Resize — `ResizeObserver` с fallback на `window.resize`; контейнер `clientWidth || 360`, `clientHeight || height`. Бюджеты: базовый анатомический пак ≤35 МБ (факт: `anatomy_athlete.glb` 2.44 МБ
  (2 560 240 байт), 109 sub-mesh, 35 костей, 107 `muscle_*`; `equipment_atlas.glb` 0.04 МБ; HQ Open Anatomy:
  `open-anatomy-male.glb` 7 614 076 Б, `open-anatomy-female.glb` 8 134 732 Б, ~1.03 млн треуг.), ориентир
  ОЗУ ≤350–400 МБ; пиксель-рейтио ≤2. Ассеты только локальные, через `BASE_URL`; HQ-модели — open-anatomy-3d,
  CC BY 4.0 (атрибуция `OPEN_ANATOMY_ATTRIBUTION.md`).
- Факт по отчёту 2026-12-25: на эмуляторе с программным SwiftShader видимая полная сцена ~9 FPS, вне видимой области/split — 59–61 FPS; в APK `biomech-3d-view` canvas 682×716, fallback нет;
  Split-Screen видео-демо canvas 682×596, 61 FPS. На реальном GPU FPS/RAM не измерялись — проверять на физическом устройстве.

## UI-правила и доступность

- **Токены:** цвета обвязки — `var(--accent, #00e68a)`, `var(--surface-1|2|3, ...)`, `var(--text, #f8fafc)`, `var(--text-muted, #94a3b8)`, `var(--border-subtle, ...)`; не вводить «голые» hex для
  chrome/текста. Hex допустим для данных и 3D-сцены (Heatmap-палитра, статусы/оценки, фон сцены `#050b16`).
  Motion Studio (`BiomechanicsMotionSim.css`) — отдельный scoped CSS `.bm-studio`/`.bm-*` с тёмными
  `--bm-*`-переменными: остаётся тёмным «canvas» в light/dark/amoled, не течёт наружу. Проверять
  light/dark/amoled: сцена остаётся «Dark Blueprint» (`#050b16`), карточки/кнопки читаемы, нет белых
  провалов/нечитаемого контраста.
- **Тап-таргеты:** кнопки/инпуты `minHeight: 44`, range-слайдеры `width: '100%', minHeight: 44`, кнопки-строки пучков `minHeight: 44`; не уменьшать ниже 44px (в Motion Studio тулбар/табы/вид-тумблеры/зум тоже ≥44px, `focus-visible`). APK-guard `npm run verify:apk-design` — Rust CLI
  `tools/he-verify` (`scripts/check-apk-markers.mjs` — legacy-алиас) — проверяет TAP-44, запрещает нативные `<select>`/`type=checkbox`/`<datalist>` в UI-WebView и манифестные маркеры — используй кнопки/`range`/`number`/`text` и не трогай
  `styles-native.css` без нужды.
- **ARIA:** `aria-pressed` на переключателях дисциплины/секций/режимов/упражнений; `aria-label` на слайдерах, числовых/текстовых полях и иконочных кнопках; `role="group"` +
  `aria-label="Профиль дисциплины"`; SVG-графики — `role="img"` + `aria-label`; подписи/состояния дублируй текстом (не только цветом). В Motion Studio: `role=tablist/tab/tabpanel`,
  `aria-selected`, ArrowLeft/Right/Home/End, неактивные панели `hidden`, один `aria-live` на подписи фазы. Для canvas 3D обязателен доступный дубль — список пучков и кнопки
  управления камерой/слоями.
- **Движение:** для любых добавляемых анимаций уважай `prefers-reduced-motion: reduce` (снижай/отключай автопрокрутку и декор). В `BiomechanicsMotionSim` проверка уже есть: автоплей не стартует,
  шаг при ручном воспроизведении — 2%, CSS-анимации `.bm-studio` отключены; в `BiomechanicsLabHub` автопрокрутка фазы по-прежнему `setInterval` 50 мс без проверки (но тикает только при `section === 'sim'`), сцена — rAF; при правке анимации добавь проверку и не ломай тесты.
- **Safe-area:** в immersive уже учтены `env(safe-area-inset-*)`; любые новые фиксированные оверлеи/нижние панели — тоже с safe-area. Не допускай горизонтального overflow на 390×844.
- **APK-маркеры:** `npm run verify:apk-design` должен оставаться зелёным; `html.app-native`-селекторы — только в `src/styles-native.css`; никаких CDN/внешних шрифтов/картинок в 3D-сцене.

## Визуальный QA

- Вьюпорты: **390×844** (мобильный/APK) и **1440×900** (десктоп); темы light/dark/amoled для UI-обвязки. Dev-сервер `http://127.0.0.1:3000` (`BROWSER=none`), скриншоты — в `%TEMP%`.
- Сценарий: загрузка `anatomy_athlete.glb` (модель видна, fallback отсутствует), слои 0–3, Heatmap (переключение пучка и карточка), raycast по мышце, камера-пресеты, силы/GRF/плечи, траектория, Ghost,
  фаза/play/speed, смена всех 10 секций без ошибок консоли и без overflow; Live/dual карточки без камеры деградируют текстом; в APK/FPS-бейдж не зависает на 0.
- QA-волна HQ-анатомии/студии (Chrome, 1440×900 и 390×844, dark/light/amoled; скриншоты
  `%TEMP%\biomech-oan-qa\*`): HQ-модель, фазы/Heatmap/выбор, «Кинематика», вкладка «Анатомия»
  (male+female, слои), overflow 0. Честные ограничения: HQ статична (поза не анимируется; Heatmap/выбор),
  Heatmap групповой 41 vs 107, ~1.03M треуг. — FPS/RAM на физическом GPU/Android не измерялись.
- QA итерации 7: `biomech-wave7-qa` перезапущен на сборке после полировки P3 (`✓ built in 3m 11s`,
  PWA v1.0.3 precache 353 entries, 94618.85 KiB) — exit 0, `QA_ISSUES=[]` (390×844/1440×900: HQ `webgl-hq`,
  «Кинематика» `webgl-3d`, упражнение canvas, видео-демо → вердикт, 9 поз/good/6 критериев, measure note/0
  критериев, `double_biceps_back` 6 критериев + пометка переноса, экспорт JSON/CSV ok, «Анатомия» 41 +
  CC BY 4.0, темы overflow 0, errors `[]`); `biomech-realvideo-qa` (реальный MP4: VFR, `result: true`,
  burn-in webm 143 КБ / 7.9 с / 960×540 30 FPS) выполнялся до полировки P3 — код видео не менялся.
- QA-волна видео-студии/камеры (`%TEMP%\biomech-camera-qa\*`, ранее `biomech-final-qa`/`biomech-video-qa`):
  fake-camera Chrome 960×540 (cyan/amber-пиксели, заглушка без позы), burn-in синтетика `video/webm` ~540 КБ /
  4.2 с, 960×540; реальный mp4 из `public/exercise-media/namnq/barbell-back-squat.mp4` (ассеты другой сессии,
  НЕ наши) проанализирован и записан. Реальная Android-камера/ThermalGuard/30 FPS не проверялись.
- Проверки: `npm run type-check` (tsgo) — exit 0; `npm run test:biomechanics` → `Test Files 32 passed (32)`,
  `Tests 698 passed (698)` (итерация 17); `verify:biomechanics` (OK, 67 prod + HQ-валидация + HMR) / `verify:apk-design` — OK; валидатор `straight-punch` —
  OK; `type-check:tests` — 3 чужие ошибки в arm-тестах (`arm-variants.test.ts` 1,
  `arm-top-tier-residuals-2026-12-26.test.tsx` 2), наши файлы 0; `npm run build` → exit 0 после полировки P3
  (`✓ built in 8m 34s`, sync-скрипты OK, PWA v1.0.3 precache 364 entries, 95235.63 KiB); прямой
  `node --max-old-space-size=8192 ./node_modules/vite/bin/vite.js build` тоже OK. Ранее `npm run build`
  временно падал на чужом `sync:exercise-media` (manifest v2 vs v1), блокер снят внешней сессией;
  APK/устройство фиксирует lead в отчёте.
- В отчёте 2026-12-25: в APK Hub открыт, `[data-testid=biomech-3d-view]` canvas 682×716, fallback отсутствует, FPS-бейдж `59 FPS · мышцы` до показа и `9 FPS` на программном SwiftShader при видимой
  сцене; на скриншоте — мышцы/Heatmap-подсветка и скелет; видео-демо Split-Screen — 61 FPS.

## Тесты и команды

- `src/ui/screens/TrainingScreen_parts/__tests__/biomechanics-lab-hub.test.tsx` (28): 10 секций, 3 дисциплины,
  32 упражнения, один активный sim-режим (Motion Studio / 3D-вьюер упражнения), Offline-First, 3D fallback
  в jsdom без примитивов, переключение секций (What-If/Safe Zone/Matchmaker/Archetype/Sync), демо Butt Wink →
  результат/дефект/ретаргетинг/Split-Screen/ручная правка/дневник/Closed-Loop `pri`+`volume`/CSV+PDF,
  live/dual без камеры, Custom Builder (33-й пресет, localStorage) и Play/Pause; таймер фазы только при
  `section === 'sim'`, сброс `immersive` при `exercise → fullbody`, 2-фото скан с `detectForVideo`, таймаутом
  10 с, отменой/`AbortSignal`/`mountedRef`/`photoScanSeqRef`, очисткой objectURL и сбросом `input.value`.
- `biomechanics-motion-sim.test.tsx` (46): счётчики 35/107/8; 6 фаз и HUD/таблица/мышцы PULL; 13 строк gravity/dynamics + MIDLINE RU/EN; ROM-колонка RU/EN (итерация 16 — ROM-счётчик 35; блок `motion-muscle-source` в карточке пучка, селектор кнопок `:not([data-testid^="motion-muscle-source"])`); итерация 17 — EN «Методика»/`modelNote`/фазы, hint `44 из 65 DOF` / `44 of 65 catalog DOFs`, EN без кириллицы; slider/клик
  фазы; Play/Pause/cleanup; reduced-motion; 5 табов и Arrow/Home/End; выбор пучка/сустава; значение и бар
  `tensionNorm` окрашены по `tensionNorm` (не `activationNorm`); график и combobox без нативного select;
  тумблеры/зум; порог тяги; 3 ракурса; сегменты/ореолы/брюшко/выноска; compact ≤719px; бюджет узлов ≤380;
  HQ Open Anatomy по умолчанию + переключатель HQ/«Кинематика» (jsdom → SVG-фолбэк); `BiomechanicsFullBody3D`
  (кватернионы 0/25/50/75/100%, поза Hips/конечностей/Chest); встраивание в Hub без изменения 10 секций;
  сводка 8 регионов `motion-region-summary` и гравитационная сводка `motion-gravity-summary` (13 строк Н·м (итерация 15; ранее 12),
  ΔE Дж, de Leva 1996, стабильность по фазе, проп `anthropometry` 120 кг → ×1.5).
- `biomechanics-video-studio.test.tsx` (43): студийная оболочка, табы/roving tabindex/Arrow/Home/End, EN Stage/Overlay/VideoPanel canvas (итерация 15), EN-трансляторы VideoPanel `videoCalibrationNoteEn`/`videoOcclusionMessageEn`/`videoGuardReasonEn`/`videoDualSummaryEn` + вердикт/дефекты/Safe Zone через `biomechanics-labhub-en.ts` (итерация 16), демо
  Butt Wink, скраббинг/шаг/переход к дефекту, ручная правка/дневник/CSV+PDF, Split-Screen fallback и
  монтирование 3D только на `scene3d`, reduced-motion, честная пустая сцена, двухслойный скелет/углы,
  `drawPoseOverlay`/`computeOverlayAngles`/`containFitRect`, live-деградация, burn-in (`recordBurnInCanvas`,
  отмена при `active=false`), `active=false` отменяет анализ файла/второй проекции и burn-in с сохранением
  objectURL, `jumpToDefect` = PTS первого кадра + `timestampMs`, ранний отказ live чистит `AudioContext`/
  `srcObject`, сброс `input.value`, гонка burn-in (UI только для актуального `ctrl`); итерация 17 — EN-демо/RU-возврат/шаблоны
  warnings/live-куи, `showNumbers` overlay, карточка `biomech-rep-analysis` (демо-присед: тайминги/фазы/no-profile/HUD +
  What-If/активации/полное тело на месте), T-Bar Row 2 повтора (8 правил/балл/статус/cue/mainError/переключение/ручная правка +
  What-If/MuscleDelta/активации рядом + EN без кириллицы), Stage HUD props RU/EN.
- `biomechanics-poses-panel.test.tsx` (58): 9 кнопок `bp-pose-<id>`, RU/EN с `biomechanics-poses-en.ts`, measure-поза → `bp-measure-note` без
  критериев и с коленями/ТБС, `double_biceps_back` с пометкой переноса, экспорт `bp-export-json`/`bp-export-csv`
  (фиксированные имена `biomech-pose-result.json/.csv`; JSON-поля; CSV BOM/RFC-4180/кириллица/CRLF; **native APK** —
  `saveTextFileApk` + статус «передан/сохранён (APK)» / честная ошибка при отказе/исключении; **web** — `Blob` +
  `<a download>` + отложенный `revokeObjectURL` через `setTimeout(..., 0)` (не синхронно) / честный статус при
  ошибке `createObjectURL`), подсказки ракурсов `no_person`/«Как снять кадр»/пустая сцена для front/back/side/free/measure,
  аспект реального кадра (`naturalWidth/Height`, `videoWidth/Height`), подсказка при
  `valueDeg === null`, гонка камеры (`cameraStartingRef`/`cameraSessionRef`/`activeRef`).
- `biomechanics-open-anatomy.test.tsx` (18), `biomechanics-live-anatomy.test.tsx` (15: режимы HQ/live, 28 групп, 4 ранее безмешевых, клипы, RU/EN, fallback; итерация 16 — `live-anatomy-pose-controls`, `data-pose-source`, motion > clip > rest, reduced-motion) и остальные: см. `biomechanics-testing-qa`. Анатомия:
  `comToOpenAnatomyPosition`, `shoulder: []`, русские категории, `chooseSex`/`key={sex}`, «статичная поза»,
  fallback «3D-сцена отключена; … список мышц и карточка», OrbitControls `resetDir`/pan; 2 файловых теста —
  GLB `open-anatomy-male/female.glb` (glTF 2.0, Meshopt/quantization, 128/133 меша, ≤35 МБ) и каталог
  147/41/уникальные ключи + атрибуция CC BY 4.0.
- `biomechanics-lab-hub.test.tsx` мокает `three.WebGLRenderer` (jsdom без WebGL) — сцена обязана деградировать в `biomech-3d-fallback` без исключения; набор — 34 файла / 698 тестов
  (движок 17/383: clip-edit 15, core 21, cv-rep-analysis 12, cv 23, engine 35, extras 9, full-body 54, full-body-rig 4, hmr-retarget 18, human-muscle-rig 11, motion-specs 6, muscle-source-registry 13, poses 49, review-fixes 20, rom-reference 23, video-whatif 39; UI 17/315: 3dview-en 4, clip-editor 14, i18n 18, lab-hub 28, labhub-en 20, live-anatomy 15, media-library 8, motion-sim 46, muscle-source 8, open-anatomy 18, poses-panel 58, talktofit 9, talktofit-player 7, video-studio 43, video-whatif 9, video-whatif-en 6, video-lab-hub 4; `cv-rep-analysis.test.ts` 12; `biomechanics-i18n.test.tsx` 13→18, `biomechanics-motion-sim.test.tsx` 37→40, `biomechanics-video-studio.test.tsx` 34→40 — итерация 17;
  история 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417 → 23/450 → 23/460 → 28/547 → 32/606 → 33/640 → 34/698); `test:biomechanics` включает все 17 UI-файлов (+ `pretest:biomechanics` собирает ассеты TalkToFit).

```bash
npm run type-check             # tsgo --noEmit (OK)
npm run test:biomechanics      # 34 файла / 698 тестов (движок 17/383 + UI 17/315), пул threads, 8 GB heap
npm run test:biomechanics:coverage # итерация 17: движок 89.04% (замер до WS-D: 15/331 и 32/606) statements/lines (branches 78.56%, functions 91.92%); полный набор 87.78% (branches 77.7%, functions 77.34%)
npm run verify:biomechanics    # Rust CLI tools/he-verify: 67 prod-файлов + HQ-валидация + HMR, guard/GLB/манифест
npm run verify:apk-design      # APK-маркеры, TAP-44, запрет select/checkbox (Rust CLI, OK)
npm run build                  # Vite build; exit 0 итерация 9 (✓ built in 8m 34s; sync-скрипты OK, PWA v1.0.3 precache 364 entries, 95235.63 KiB); прямой vite build тоже OK
npm run build:native           # build + cap sync android
npx prettier --check <изменённые файлы>
git diff --check
```

## Ограничения (честно)

- HQ Open Anatomy 3D интегрирована (`open-anatomy-male/female.glb`, 147 структур/41 группа, ~1.03 млн
  треуг., Meshopt; CC BY 4.0 — атрибуция BodyParts3D/HuBMAP/MakeHuman), но **статична** (поза не анимируется;
  меняются Heatmap/выбор) и не является ригом; Heatmap групповой 41 группа vs 107 пучков (часть proposed-групп
  без меша). Синтетический риг `anatomy_athlete.glb` (35 костей, 107 `muscle_*`, 109 sub-mesh, 2.44 МБ)
  остаётся для «Кинематики» и режима `exercise`; 73 proposed-пучка — параметрические loft-приближения.
- `Biomechanics3DView` (режим `exercise`) ставит позу/силы из legacy `SimulationFrame` (`selectedBundleId`
  для HUD из Hub передаётся, `fullBodyFrame` — опциональный хук Heatmap, не передаётся). В Motion Studio:
  HQ статична, анимация фаз — только в опциональной «Кинематике» на синтетическом риге; SVG-фолбэк схематичен
  (на 390px подписи ~9.4px, значения дублируются в инспекторе). Слой `full-body.ts` — кинематико-нормированный
  (не полная физика ОД для 28 новых суставов/73 proposed). Вкладка «Позы» — скрининговая оценка (не судейская
  и не медицинская), «Анатомия» — справка, не диагноз. Подробнее `body-map/references/3d-anatomy-rig.md`.
- Live-камера/ThermalGuard/голос и FPS/RAM (включая HQ ~1.03M треуг.) на физическом Android-устройстве не
  проверялись; fake-camera Chrome QA — 960×540, burn-in синтетика webm ~540 КБ/4.2 с; реальный GPU-замер —
  открыт. Эмулятор/SwiftShader: ~9 FPS полной сцены, 59–61 FPS вне области/split.
- Coverage (итерация 17): `test:biomechanics:coverage` — движок 89.04% statements/lines (branches 78.56%, functions 91.92%), полный набор 87.78% (branches 77.7%, functions 77.34%; замер до WS-D; итоговый прогон 33/640 — 88.09% / 78.3% / 78.18%); branches/functions ниже 85% (честно). 698 тестов (33 файла: 16 движок 351 + 17 UI 289) покрывают
  ядро/CV/store/полное тело/позы/анатомию/видео/UI. EN-остатки: VideoPanel `e.message`/экспорт/`name_ru`/неизвестные шаблоны; MotionSim `selectedMuscle.note`/`simulation.error`/fallback. Release APK/AAB и iOS-сборка — только через GitHub Actions (`.github/workflows/android-apk.yml`,
  `ios-build.yml`).

Ссылки: `docs/biomechanics-execution-report.md`, `docs/biomechanics_integration_plan.md`, `body-map/references/3d-anatomy-rig.md`, `biomechanics-motion-sim/SKILL.md`.

## Итерация 18 (29.12.2026)

- Motion Studio: `BiomechanicsMotionSim.tsx` — **`locale={locale}` в `BiomechanicsOpenAnatomy3D`** (EN HQ-сцена без RU), `selectedMuscle.note` → `motionMuscleNoteEn`, `simulation.error` → `motionSimulationErrorEn`; тесты `biomechanics-motion-sim.test.tsx` 40 → 46.
- Анатомия: `BiomechanicsAnatomyPanel.tsx` — локальные EN-дубли удалены, единый источник `open-anatomy-map` (`anatomyLabelEn/anatomyCategoryEn`), lookup’и own-key; `biomechanics-open-anatomy.test.tsx` 16 → 18.
- LabHub: EN-профиль (`Biomechanics profile`, `Bodybuilding (BB)`, вердикт/дефекты/Heatmap, `buildReportSvg(summary, locale)`), `diaryExerciseName` (EN `name_en`, fallback сохранённое имя), `ownDict` в `biomechanics-labhub-en.ts`; `biomechanics-lab-hub.test.tsx` 21 → 28; `biomechanics-video-studio.test.tsx` 43, `biomechanics-poses-panel.test.tsx` 58.
- **Счётчики/проверки итерации 18:** `test:biomechanics` — **34 файла / 698 тестов** (движок 17/383 + UI 17/315), `npm run type-check` — exit 0, `verify:biomechanics` — **67 prod-файлов** (без изменений), `verify:apk-design` — OK, `test:biomechanics:coverage` — Statements/Lines **90.29%** (51533/57073), Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0 (функции ≥85%; branches <85% честно, без `v8 ignore`); build clean worktree — `✓ built in 1m 46s` промежуточная и финальная `✓ built in 11m 42s` при загруженной машине (PWA 393 entries / 98316.35 KiB); Chrome-QA RU/EN 390×844/1440×900 — `QA_ISSUES=0` (см. `docs/biomechanics-execution-report.md` §2).
