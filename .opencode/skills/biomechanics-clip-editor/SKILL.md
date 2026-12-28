---
name: Biomechanics 3D Clip Editor (редактор 3D-роликов и видео)
description: Редактор 3D-роликов биомеханики BodyBuildHealth: параметры клипа (высота тумбы, углы локтя/туловища/суставов, динамика/пауза, траектория таза), side-кривые LEFT/RIGHT в FullBodyMotionSpec, 3D-сцена с тумбой и rootOffset, экспорт видео 1280×720 (MediaRecorder), PNG и JSON проекта. Используй при любых задачах про 3D-клипы/ролики, зашагивание на тумбу, изменение позы/траектории в видео, а также при правках clip-edit.ts, BiomechanicsClipEditor.tsx, BiomechanicsFullBody3D.tsx (equipmentBox/rootOffset/capture/onSceneReady) и секции clip в BiomechanicsLabHub.
---

# Biomechanics Clip Editor — редактор 3D-роликов биомеханики (3D-клип → видео)

Навык описывает **новый инструмент «3D-ролик»** BodyBuildHealth: параметрическое редактирование 3D-клипа
биомеханики (суставы/локоть/туловище, динамика, траектория таза, высота тумбы при зашагивании) и локальный экспорт
видео/PNG/JSON. Работает поверх существующих слоёв: полное тело (`full-body.ts`), риг `anatomy_athlete.glb`
(`BiomechanicsFullBody3D`), полный отчёт — `docs/BIOMECHANICS-3D-VIDEO-TOOLKIT-2026-12-27.md`.

## Когда применять

- «Сделать/отредактировать 3D-ролик», «поменять положение локтя/туловища в клипе», «изменить динамику/траекторию»,
  «увеличить тумбу при зашагивании», «экспорт 3D-клипа в видео/PNG/JSON».
- Правки `src/engines/biomechanics/clip-edit.ts`, `src/data/biomechanics/motion-sim/step-up.spec.json`,
  `BiomechanicsClipEditor.tsx/.css`, `BiomechanicsFullBody3D.tsx` (пропы `equipmentBox`, `rootOffset`,
  `capture`, `onSceneReady`, `badgeText`, `hintText`), секция `clip` в `BiomechanicsLabHub.tsx`,
  `side`-кривые в `full-body.ts` и `validate-motion-spec.mjs`.
- Вопросы «как добавить шаблон/пресет/сустав/оборудование», «почему видео не записалось», «как устроен экспорт».

## Обязательная связка

Загружай вместе: `biomechanics-motion-sim` + `body-map` (движение/риг/3D), `biomechanics-3d-ui` (UX/токены/APK),
`biomechanics-cv-video` (видео/MediaRecorder/оверлей), `biomechanics-data-export` (share/Blob/APK),
`biomechanics-testing-qa` (jsdom без WebGL — норма). Медицинские границы — `biomechanics-safety-medical`.

## Архитектура и поток данных

```
ClipEditState (templateId, equipment, joints[], dynamics, trajectory)
   → clampClipEdit()                     // диапазоны/конечные числа/дубликаты/whitelist суставов, hold ≤ clipMaxHoldSec
   → resolveClip(edit, anthropometry?)   // clone base spec → side/box scaling (профиль!) → joint edits → hold → duration
       spec: FullBodyMotionSpec          // валидируется validateFullBodyMotionSpec (ошибки → warnings)
       rootPath: ClipRootPoint[]         // траектория таза (x вперёд, y вверх, см), пауза учтена
       box: { heightCm, depthCm, widthCm, forwardCm } | null  // forwardCm эффективный (≥ minStepUpForwardCm)
   → simulateClipCurve() / simulateClipFrame()  // кадры FullBodyFrame + rootOffsetCm
   → clipHudValues() / summarizeClip() / clipJointAngle()
   → BiomechanicsClipEditor (3D-сцена + HUD + экспорт)
```

### `clip-edit.ts` — ключевой API

| Функция / тип                                                                                             | Назначение                                                                                                                                       |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `CLIP_TEMPLATES` (`step_up`, `straight_punch`), `getClipTemplate(id)`                                     | Шаблоны: `editableJoints`, `hud`, `hasBox`, `peakPhasePct`, `holdPhasePct` (75)                                                                  |
| `CLIP_LIMITS`                                                                                             | box 20..90/30..80/40..100 см, duration 1.5..8 с, hold 0..2 с, peakDelta −60..60°, amp 0.4..1.5, forward 0..90 см, rise 0..1.2                    |
| `defaultClipEdit(id)` / `clampClipEdit(raw)`                                                              | Дефолты (step_up: 40 см / 3.2 с / **forward 50** / rise 1.0; punch: 1.6 с / forward 14) и санитация; hold ≤ `clipMaxHoldSec`                     |
| `resolveClip(edit, anthropometry?)` → `ResolvedClip`                                                      | `spec`, `rootPath`, `box` (эффективный forward), `holdPct`, `warnings`, `edit`, `template`; антропометрия профиля влияет на масштаб кривых тумбы |
| `clipMaxHoldSec(durationSec, templateId)`                                                                 | Максимум паузы: `floor(duration·(96−75)/100 / 0.05)·0.05` (≤ 2 с); общий для clamp/UI/JSON                                                       |
| `minStepUpForwardCm(depthCm, anthropometry?)`                                                             | Модельный минимум переноса вперёд: `0.86·стопа + глубина/2 + 3 см` (стопа не входит в тумбу); меньше — поднимается с warning                     |
| `simulateClipCurve(edit, {stepPct?, anthropometry?})`                                                     | `samples[]` (`phasePct`, `frame`, `rootOffsetCm`), `resolved`                                                                                    |
| `simulateClipFrame(resolved, phasePct, anthropometry?)`                                                   | Точный кадр фазы (используется экспортом)                                                                                                        |
| `sampleClipRootOffsetCm(resolved, phasePct)`                                                              | `{xCm, yCm}` таза на фазе                                                                                                                        |
| `clipEquipmentBoxModel(resolved)`                                                                         | `{heightM,widthM,depthM,center:[0,h/2,forward/100],topY}` или `null`                                                                             |
| `clipJointAngle(frame, joint, dof?)` / `clipHudValues(resolved, frame)`                                   | `mean/left/right/midline/spread`; строки HUD (`key`, `labelRu`, `valueRu`)                                                                       |
| `summarizeClip(curveResult)`                                                                              | duration, box, forward/rise/path таза, `jointRanges[]` (ROM, peakPhase, sideSpread), `modelNoteRu`                                               |
| `applyClipPreset(templateId, presetId, base?)`                                                            | standard / high_box / deep / slow_hold / punch_standard / punch_amplitude / punch_slow                                                           |
| `stepUpGeometryForHeight(cm, anthropometry?)`                                                             | Модельный 2-звенный рычаг: `hipFlexionDeg`, `kneeFlexionDeg`, `reachable`, `noteRu`                                                              |
| `buildClipProjectJson(edit, anthropometry?)` / `parseClipProjectJson(text)` / `clipProjectFileName(edit)` | JSON `schema: "biomechanics.clip.v1"` (+`derived.effectiveHoldSec`), round-trip, `biomech-clip-<slug>.json`                                      |
| `clipCurveToKeys(curve)`                                                                                  | `start/bottom/end` → keys `[0,50,100]` (и сортировка keys)                                                                                       |

### Формулы/правила (не менять без тестов)

- **Тумба** → `stepUpGeometryForHeight(cm, anthropometry)`: `h = Lt·(1−cos α) + Ls·(1−cos(α−β))` (бедро/голень из
  `normalizeAnthropometry`); подбор α от `35+0.35·h_cm` шагом 2° до β ≤ 145°; иначе **предельный монотонный ориентир**
  `hip=130°, knee=145°`, `reachable:false` + warning из `resolveClip` (сгибание не падает с ростом высоты).
  Кривые KNEE/HIP/ANKLE масштабируются как `start + (deg−start)·factor` (factor = flex(h)/flex(40),
  **антропометрия профиля** передаётся в `resolveClip(edit, anthropometry)`), с clamp по `minDeg/maxDeg`.
  Анкл-фактор = `1 + 0.5·(kneeFactor−1)`. Это **модельная геометрия**, не норматив техники.
- **Правка сустава**: для каждого key `weight = |deg−start| / maxDev`; `newDeg = start + (deg−start)·amplitudeScale +
peakDeltaDeg·weight`, bound-safe округление (`boundDeg`: clamp до `minDeg/maxDeg` после round1) → warning
  `… ограничена границами модели`.
- **Пауза**: `clipMaxHoldSec` = 21% таймлайна (шаг 0.05, ≤ 2 с); `holdPct = (holdPeakSec/durationSec)·100`, плато на 75%
  в кривых, rootPath **и маркерах фаз** (`warpPhaseMarkersForHold`: «Сход с тумбы» сдвигается после плато; на 90% при
  паузе ещё «Верхняя точка»). `timeline.durationSec === durationSec`; JSON `derived.effectiveHoldSec`.
- **Root path**: step_up shape `0:(0,0), 14:(.04,.03), 28:(.15,.10), 55:(.62,.60), 75:(1,1), 88:(.45,.40), 100:(0,0)`
  × (forwardCm, heightCm·riseFactor); punch — только forward. `forwardCm` для зашагивания = `max(edit.forwardCm,
minStepUpForwardCm(depth, anthropometry))` (иначе предупреждение; значение использует и тумба, и rootPath).
  Пауза применяется и к rootPath.
- **PULL-only**: мышцы не меняются (PULL, tensionNorm ≥ 0); модель не добавляет физиологических чисел. При
  side-кривых `evaluateMuscleMetrics` суммирует обе стороны (приблизительная оценка режима/теншена) — на углы и UI не
  влияет, но для асимметричных клипов это модельное ограничение.

### `side`-кривые (`full-body.ts`)

- `FullBodyJointCurve.side?: 'LEFT' | 'RIGHT'` — только для парных суставов. Side-кривая перекрывает general того же
  DOF только для своей стороны; general без side действует на обе. Если для стороны нет кривой — запись в кадре
  `specified:false`, угол 0, **с DOF объявленной пары** (не только primary); кадр всё равно содержит все 35 суставов.
- Валидатор TS + CLI: `side` ∈ {LEFT, RIGHT}, только `meta.side === 'bilateral'`, дубликат ключа
  `JOINT.DOF.SIDE` запрещён; general + side того же DOF разрешены (side перекрывает). `engineExtensions.dofs`
  адресует DOF без стороны (`JOINT.dof`) — не добавляй `.LEFT/.RIGHT` в engineExtensions.
- Зашагивание в `step-up.spec.json`: 6 side-кривых (KNEE/HIP/ANKLE × L/R), 15 суставов/DOF, 26 пучков, 7 фаз.

## UI (`BiomechanicsClipEditor.tsx/.css`)

- Корень `data-testid="biomech-clip-editor"`, сцена `biomech-clip-3d` (`BiomechanicsFullBody3D` с `equipmentBox`,
  `rootOffset=[0, yCm/100, xCm/100]`, `capture`, `onSceneReady`), в jsdom — `biomech-clip-3d-fallback`.
- Тест-иды: `clip-template-<id>`, `clip-kpi-duration`, `clip-kpi-box`, `clip-box-height`, `clip-box-depth`,
  `clip-box-height-value`, `clip-geometry-note`, `clip-joint-btn-<i>`, `clip-joint-peak`, `clip-joint-amplitude`,
  `clip-joint-peak-value`, `clip-joint-amplitude-value`, `clip-joint-reset`, `clip-reset-all`, `clip-duration`,
  `clip-hold`, `clip-trajectory-forward`, `clip-trajectory-rise`, `clip-preset-<id>`, `clip-play`,
  `clip-step-back|forward`, `clip-speed`, `clip-phase`, `clip-phase-status`, `clip-phase-btn-<i>`,
  `clip-view-oblique|side|front`, `clip-zoom-in|out|fit`, `clip-hud-<key>`, `clip-export-video|png|json`,
  `clip-export-msg`, `clip-summary-*`, `clip-warnings`, `clip-model-note`.
- Плеер: `setInterval(50 мс)`, шаг `0.9·speed` (0.5/1), сброс на 100→0; при `prefers-reduced-motion` `clip-play`
  disabled (ручной шаг ±2% и слайдер работают); при `exporting` сцена `active=false`, rAF пауза.
- Экспорт (все контролы на время экспорта `disabled`, `exportRunRef` отсекает устаревшие запуски):
  - **Видео**: скрытый 2D-canvas 1280×720 + `recordBurnInVideo(canvas, drawFrame, {durationMs, fps: 30})`; на кадр:
    `simulateClipFrame` → `api.renderFrame(frame, [0,y/100,x/100], {width:1280,height:720})` (рендер 16:9, без обрезки
    на мобильном портрете) → `drawClipExportFrame(ctx, webglCanvas, …)` (**contain**-вписывание + HUD: заголовок,
    фаза/время, строки углов, прогресс-бар, «модельная оценка, не диагноз») → `shareBiomechFile('biomech-clip-
<slug>.<mp4|webm>', blob, mime)`. После записи — `api.resetViewport()` + рендер кадра фазы 0. Нет WebGL/
    MediaRecorder → честное сообщение. `recordBurnInVideo` перебирает **видео-only** MIME-кандидаты (`mp4 avc1`,
    `mp4`, `webm vp9/vp8`, `webm`) и отбраковывает пустой blob: MIME с аудио-кодеком (`…,mp4a.40.2`) на video-only
    потоке даёт 0 байт — этот баг найден браузерным QA и исправлен в `export.ts`.
  - **PNG**: тот же экспортный рендер 1280×720 (с `resetViewport` в finally) → композит → `toBlob` →
    `biomech-clip-<slug>-frame.png`.
  - **JSON**: `buildClipProjectJson(edit, anthropometry)` → `biomech-clip-<slug>.json` (`application/json;charset=utf-8`).
- Доступность/APK: кнопки/слайдеры ≥44px (CSS `min-height: 44px`, без inline <44), без `<select>/checkbox/datalist`,
  `aria-pressed`, `role="status" aria-live` на фазе/экспорте, `focus-visible`, scoped `.bce-*`, `overflow-x: hidden`,
  сетка 1 колонка → 2 при ≥980px.

## `BiomechanicsFullBody3D` — добавленные пропы

`equipmentBox?: { heightCm; widthCm?; depthCm?; forwardCm? }` (тумба: `BoxGeometry(1,1,1)` + `EdgesGeometry` +
верхняя пластина; это оборудование, не анатомия), `rootOffset?: [x,y,z]` (метры, модель: x в стороны, y вверх,
z вперёд; сдвигает модель **и** оверлеи ЦМ/тяги/ленты/маркера/подписей, камера едет за сдвигом), `capture?: boolean`
(`preserveDrawingBuffer`), `onSceneReady?: (api: FullBody3DSceneApi | null) => void` (`isReady()`,
`renderFrame(frame, rootOffset?, exportSize?)` — синхронно применяет позу/корень и рисует; `exportSize` временно
ставит рендер 1280×720/16:9; `resetViewport()` возвращает размер/аспект контейнера; `getCanvas()`; `null` при
dispose), `badgeText?`, `hintText?`. `applyVisuals(overrideFrame?, overrideRoot?)` поддерживает разовый override.
Никаких примитивов вместо анатомии: тело — только `anatomy_athlete.glb`.

## Как расширять

1. **Новый шаблон**: добавь валидную `FullBodyMotionSpec` в `src/data/biomechanics/motion-sim/<slug>.spec.json`
   (проверь CLI-валидатором), импортируй в `clip-edit.ts`, добавь `ClipTemplateDef` в `CLIP_TEMPLATES`,
   дефолт в `defaultClipEdit`, при необходимости пресеты/пресет-ветки в `applyClipPreset`, root shape и
   `hud`/`editableJoints`. Для парных/asymmetric-движений используй `side`-кривые + `engineExtensions`.
2. **Новое оборудование**: сейчас только тумба (`hasBox`); расширяй `ClipEquipmentSpec`/`clipEquipmentBoxModel` и
   проп `equipmentBox` (или добавляй реальный GLB-ассет в `equipment_atlas.glb` — тогда обнови
   `build-biomechanics-assets.mjs`/guard).
3. **Новый редактируемый сустав**: добавь в `editableJoints` шаблона (должен быть в `spec.joints`), HUD-строку при
   желании; `clampClipEdit` сам отфильтрует по whitelist.
4. **Новый пресет**: `CLIP_PRESETS` + ветка `applyClipPreset` (детерминированно, без времени/рандома).

## Жёсткие правила

- R1: 0 Python. R2: offline-first (никаких CDN/внешних URL в UI/сцене). R3: без `Math.random`/`Date.now` в пути кадра;
  guard `tools/he-verify` ищет буквальный `Math.random(` даже в комментариях! Не пиши его с круглыми скобками.
- Медицинская честность: геометрия тумбы, углы, траектория — «модельная оценка / иллюстративно», не норма и не
  диагноз; дисклеймер в `modelNoteRu` и HUD. Не выдумывать ROM/силы/активации.
- Порог/лимиты меняешь — обнови `CLIP_LIMITS`, `clip-edit.test.ts`, UI-слайдеры `min/max` и доки.
- Честные отказы: без WebGL/MediaRecorder/Blob файл не подменяется; сообщение объясняет, что доступно (JSON/PNG).
- Не трогай `.glb`/`exercises.json` руками; не ослабляй guard.

## Проверки

```bash
npx tsgo --noEmit                                   # type-check (EXIT=0)
npm run test:biomechanics                           # 34 файла / 698 тестов (движок 17/383 + UI 17/315; итерация 17 — ROM 44/65, HMR 48/24/11, EN Motion Studio/видео-студии, coverage)
npx vitest run src/engines/biomechanics/__tests__/clip-edit.test.ts
npx vitest run src/ui/screens/TrainingScreen_parts/__tests__/biomechanics-clip-editor.test.tsx
npm run verify:biomechanics                         # Rust guard (67 prod-файлов + GLB/HQ + HMR)
npm run verify:apk-design                           # APK-маркеры (TAP-44, без select/checkbox)
node .opencode/skills/biomechanics-motion-sim/scripts/validate-motion-spec.mjs src/data/biomechanics/motion-sim/step-up.spec.json
npx prettier --check <изменённые файлы>
git diff --check
```

## GitHub-решения (кратко; полный обзор — в доке)

- **Не тянем** Remotion (лицензия NOASSERTION, headless Chrome), Motion Canvas/Revideo/Theatre (тяжёлые/серверные),
  ffmpeg.wasm (+20–30 МБ, лицензии кодеков), Babylon.js (второй рендер), OpenSim/MuJoCo (desktop/физика).
- **Берём идеи**: keyframe-инспектор (Theatre/Motion Canvas) → свой лёгкий редактор; WebCodecs-муксеры
  `mp4-muxer`/`webm-muxer` (MIT) или `mediabunny` (MPL-2.0) — кандидаты на будущий кадр-в-кадр MP4.
- **Уже используем**: three.js (MIT), MediaPipe tasks-vision (Apache-2.0), open-anatomy-3d (MIT+CC-BY-4.0),
  TalkToFit 3D (MIT), gym3d (MIT), MediaRecorder/captureStream (Web API).

## Ограничения (честно)

- Реальная запись видео в jsdom не проверяется (нет WebGL/MediaRecorder) — только честные отказы и HUD-композит.
  Браузерный QA (Playwright/headless Chromium, SwiftShader, 27.12.2026) снял WebM 1280×720 (`video/webm;codecs=vp9`,
  13.7 КБ при 3.2 с — софтверный рендер даёт мало кадров) и PNG 1280×720 (362 КБ, 390×844 overflow 0); на физическом
  Android/GPU FPS/битрейт ещё не измерялись. `recordBurnInVideo` пишет в реальном времени (rAF/performance.now).
- 3D-экспорт = WebGL-canvas в 2D-композит (cover) — 1280×720; если пропорции сцены не 16:9, края обрезаются.
- Тумба — `BoxGeometry`-оборудование, не GLB; контакт «стопа–тумба» не решается; `riseFactor` — модельный.
- `stepUpGeometryForHeight`: предел зависит от антропометрии (≈60–75 см); выше — `reachable:false`, предельный
  монотонный ориентир (hip 130°, knee 145°) и warning `resolveClip`; у профилей ≥ ~190 см дефолтный перенос 50 см
  меньше `minStepUpForwardCm` → автоподъём с предупреждением (это честно, не баг).
- FPS/RAM/Thermal на физическом Android не измерялись.

## Связанные файлы

`src/engines/biomechanics/clip-edit.ts`, `src/data/biomechanics/motion-sim/step-up.spec.json`,
`src/ui/screens/TrainingScreen_parts/BiomechanicsClipEditor.tsx/.css`, `BiomechanicsFullBody3D.tsx`,
`BiomechanicsLabHub.tsx` (секция `clip`), `src/engines/biomechanics/full-body.ts` (`side`), тесты
`clip-edit.test.ts`, `full-body.test.ts`, `biomechanics-clip-editor.test.tsx`, `biomechanics-lab-hub.test.tsx`,
`biomechanics-open-anatomy.test.tsx`, документ `docs/BIOMECHANICS-3D-VIDEO-TOOLKIT-2026-12-27.md`.

## Итерация 18 (29.12.2026)

- Редактор 3D-роликов (`clip-edit.ts`, `BiomechanicsClipEditor.tsx`) в итерации 18 не менялся; EN-скан секции `clip` — 0 кириллических слов.
- **Счётчики/проверки итерации 18:** `test:biomechanics` — **34 файла / 698 тестов** (движок 17/383 + UI 17/315), `npm run type-check` — exit 0, `verify:biomechanics` — **67 prod-файлов** (без изменений), `verify:apk-design` — OK, `test:biomechanics:coverage` — Statements/Lines **90.29%** (51533/57073), Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0 (функции ≥85%; branches <85% честно, без `v8 ignore`); build clean worktree — `✓ built in 1m 46s` промежуточная и финальная `✓ built in 11m 42s` при загруженной машине (PWA 393 entries / 98316.35 KiB); Chrome-QA RU/EN 390×844/1440×900 — `QA_ISSUES=0` (см. `docs/biomechanics-execution-report.md` §2).
