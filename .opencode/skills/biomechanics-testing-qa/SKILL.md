---
name: biomechanics-testing-qa
description: 'Тестирование модуля биомеханики BodyBuildHealth: Vitest+jsdom (test:biomechanics, 23 файла/460 тестов — 11 движок + 12 UI: Motion Studio, видео-студия, What-If Studio, VideoLab PRO, медиатека упражнений, позы, Open Anatomy 3D, 3D-анимация TalkToFit, 3D-ролик, полное тело), tsgo type-check, Node+@napi-rs/canvas и GLTFLoader (texture-stub), validateAnatomyGlb/validateGlbBufferLayout, синтетические треки, детерминизм, verify:biomechanics (Rust CLI he-verify: 58 prod-файлов + HQ-валидация), build:biomechanics-assets, визуальный QA 390×844/1440×900, fake-camera/burn-in, эмулятор/устройство, FPS/RAM/dispose(), известные ложные падения и CPU-рендер. Используй, когда пишешь/гонишь тесты биомеханики, проверяешь GLB/3D/видео/UI/позы/анатомию или разбираешь падение прогона.'
---

# Biomechanics Testing & QA: как проверять модуль без ложных вердиктов

Навык описывает фактический тестовый контур модуля биомеханики (ядро + CV + store/sync/export +
GLB + UI), синтетические данные вместо реальных видео, визуальный и APK/эмуляторный QA и то, какие
падения здесь ожидаемы. Порогов «на глаз» не выдумываем: измерения и цели берём из кода/отчёта.

> **28.12.2026 — актуальный контур:** `test:biomechanics` = **23 файла / 460 тестов** (11 движок / 266:
> clip-edit 15, core 17, cv 23, engine 34, extras 9, full-body 50, full-body-rig 4, motion-specs 6, poses 49, review-fixes 20,
> video-whatif 39; 12 UI / 194: clip-editor 8, biomechanics-i18n 9, lab-hub 21, media-library 8, motion-sim 33, open-anatomy 15,
> poses-panel 46, talktofit 7, talktofit-player 7, video-studio 27, video-whatif 9, video-lab-hub 4). `package.json`
> `test:biomechanics` включает `biomechanics-clip-editor.test.tsx`, `biomechanics-media-library.test.tsx`,
> `biomechanics-video-whatif.test.tsx`, `video-lab-hub.test.tsx`; в `biomechanics-lab-hub.test.tsx` — **10 секций**
> (`clip` — «3D-ролик», подрежимы `video`: cv/lab/media). `verify:biomechanics` — **58 prod-файлов** (35 TS движка
> вкл. `clip-edit.ts`/`video-whatif.ts` и 4 файла `talktofit-player/` + 16 `Biomechanics*.tsx` + `BiomechanicsVideoOverlay.ts`
>
> - `BiomechanicsI18n.ts` + `open-anatomy-map.ts` + `thermal-native.ts` + 3 build-скрипта; буквальный `Math.random(` в комментариях тоже ловится).
>   `biomechanics-video-studio.test.tsx` под параллельной нагрузкой изредка флакует по `waitFor` (1 с) — перепроверяй
>   точечно. Экспорт видео в jsdom не проверяется (нет WebGL/MediaRecorder) — только честные отказы и HUD-композит
>   на fake ctx; реальная запись проверена браузерным QA (Playwright + headless Chromium/SwiftShader): WebM и PNG
>   скачиваются, но на физическом Android ещё нет. Ловушка: `preferredVideoMime` с аудио-кодеком
>   (`…,mp4a.40.2`) на video-only `captureStream` даёт пустой blob — в `recordBurnInVideo` только видео-кандидаты
>   и перебор при пустом blob.

## Когда применять

- Добавил/меняешь код в `src/engines/biomechanics/**` (включая `poses.ts`, `full-body.ts`),
  `BiomechanicsLabHub.tsx`, `BiomechanicsMotionSim.tsx`, `BiomechanicsOpenAnatomy3D.tsx`,
  `BiomechanicsFullBody3D.tsx`, `BiomechanicsAnatomyPanel.tsx`, `BiomechanicsPosesPanel.tsx`,
  `Biomechanics3DView.tsx`, `BiomechanicsVideoPanel.tsx`, `BiomechanicsVideoStage.tsx`,
  `BiomechanicsVideoOverlay.ts`, `src/data/biomechanics/open-anatomy-map.ts`,
  `src/engines/cv/pose-engine.ts`, `scripts/*biomechanics*`, `tools/he-verify/src/biomechanics.rs`.
- Нужно прогнать `npm run test:biomechanics`, написать тест на симулятор/мышцы/CV/store/GLB/UI/позы/
  анатомию/видео-студию, проверить `.glb` или разобрать красный прогон/таймаут.
- Нужен визуальный QA 390×844/1440×900, fake-camera/burn-in проверка, APK/эмулятор, FPS/RAM/`dispose()`.

## Конфигурация Vitest (факты `vitest.config.ts`)

- `globals: true`, `environment: 'jsdom'`, `setupFiles: ['src/test/setup.ts']`,
  `testTimeout`/`hookTimeout` = 15 с, coverage `v8`, alias `@` → `src`.
- `src/test/setup.ts`: matchers `@testing-library/jest-dom/vitest`, полифилы
  `URL.createObjectURL/revokeObjectURL` (нужны Blob/PDF-коду), `localStorage`, `matchMedia`,
  in-memory IndexedDB mock.
- `tsconfig.json` исключает `*.test.ts(x)` и `__tests__` — `npm run type-check` (tsgo) тесты не проверяет;
  битая типизация/импорт теста всплывает в `npm run type-check:tests` (`tsgo --noEmit -p tsconfig.tests.json`)
  или при загрузке в vitest. На 26.12.2026 `type-check` — OK, а общий `type-check:tests` красный из-за
  чужих arm-WIP тестов (`arm-variants.test.ts` 1 ошибка, `arm-top-tier-residuals-2026-12-26.test.tsx` 2);
  файлы биомеханики при этом чистые.
- Скрипт `npm run test:biomechanics`: `pretest:biomechanics` собирает `public/biomechanics/talktofit/` из
  `assets-src` (`scripts/build-biomechanics-talktofit.mjs`), затем `src/engines/biomechanics` + 12 UI-файлов
  (`biomechanics-i18n`, `biomechanics-lab-hub`, `biomechanics-motion-sim`, `biomechanics-video-studio`,
  `biomechanics-poses-panel`, `biomechanics-open-anatomy`, `biomechanics-talktofit`,
  `biomechanics-talktofit-player`), пул `threads` (`vitest.config.ts`: `threads`, `maxThreads ≤ 4`), heap 8 ГБ.
  Тест `biomechanics-talktofit.test.tsx` сам дособирает ассеты в `beforeAll`, если `manifest.json` отсутствует
  (нужно на чистом клоне для `npm test` без pretest-хука).

## 23 тестовых файла — 460 тестов (11 движок + 12 UI)

Финальное состояние: 11 файлов движка (266: clip-edit 15, core 17, cv 23, engine 34, extras 9,
full-body 50, full-body-rig 4, motion-specs 6, poses 49, review-fixes 20, video-whatif 39) + 12 UI-файлов (194: clip-editor 8, biomechanics-i18n 9,
lab-hub 21, media-library 8, motion-sim 33, open-anatomy 15, poses-panel 46, talktofit 7, talktofit-player 7,
video-studio 27, video-whatif 9, video-lab-hub 4) = **23 файла / 460 тестов**. Последний прогон `test:biomechanics`
фиксирует lead в `docs/biomechanics-execution-report.md`; история: 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417 → 23/450 → 23/460.

| Файл                                              | Тестов | Что закрывает                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/engines/biomechanics/__tests__/core.test.ts` | 17     | Антропометрия Winter/de Leva (сумма долей 100%, ЦМ), One Euro/SG, DTW, углы/IK/ROM clamp/SLERP/IK мобильности, проекция и ретаргетинг, обратная динамика (аналитика ≤1.5% DoD-6, Top-Down инвариант DoD-9, compression/shear/belt/PFJ/whip)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `engine.test.ts`                                  | 34     | Каталог 32 и Custom Builder, активация/geometry modifiers/Heatmap, симулятор (детерминизм, кривая, CoP, cable), скоринг/дефекты/вердикт, BB/PL/WL, VBT, What-If/Safe Zone/архетип/матчмейкер, store/closed-loop/sync/export/GLB, Thermal Guard/live VBT/dual projection                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `cv.test.ts`                                      | 23     | Hough/LK/Kalman/калибровка, CV-утилиты (сплайн, Subject Lock, матрица валидности, Smart Set Detector), синтетические приседы/жим/рывок, 30° ракурс, окклюзия, Butt Wink, фронтальный вальгус, пауза vs отбив, VFR 30/120 (заголовок про ≤1.5% DoD-9, фактические assert'ы: `vyErr < 0.15`, `ayErr < 0.2` — 15%/20%, см. `cv.test.ts:293-315`), ручная правка, wrist fallback                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `extras.test.ts`                                  | 9      | Closed-Loop → planner contract, `LiveVbtTracker`/thermal guard/нативный маппинг, ретаргетинг в CV и `video-capture` ; 28 групп полного тела (`BUNDLE_GROUP_TO_PLANNER_MUSCLE` + `FULL_BODY_MUSCLES`) — итерация 12                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `review-fixes.test.ts`                            | 20     | Регрессии P1/P2: aspect-corrected скан, ручные дельты, ретаргетинг/ROM, Good Morning, судья ПЛ, Safe Zone по телеметрии, LK confidence, store/VBT LVP/PDF JPEG/UTF-8 30 КБ/OTA откат, GLB binary layout, фронтальная плоскость, DOUBLE_MOVEMENT, What-If knobs, версии каталога                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `full-body.test.ts`                               | 50     | Каталог 35 суставов / 8 регионов / 107 пучков, existing 34 / proposed 73, `JointKey` 35 / `LegacyJointKey` 7, интерполяция `keys` и start/bottom/end, валидатор (timeline, assumptions, `FULL_BODY`-регионы суставами), все 35/107 в кадре, LEFT/RIGHT, детерминизм, PULL/≥0, ЦМ/контакты, ошибка на невалидной спеке, `simulateFullBodyCurve`, пример `straight-punch` ; `summarizeFullBodyDynamics` (GRF/CoP, 12 суставов с инерцией, de Leva 1996, конечные разности) — итерация 12                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `motion-specs.test.ts`                            | 6      | Библиотека 5 FULL_BODY-спек (straight-punch, step-up, barbell-back-squat, barbell-bench-press, barbell-deadlift): `validateFullBodyMotionSpec` без ошибок, 8/8 регионов, `simulateFullBodyCurve` 35 суставов/107 пучков, PULL ≥0, детерминизм                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `full-body-rig.test.ts`                           | 4      | Манифест 35 костей/107 пучков, копии равны, `validateRigManifest`, `validateAnatomyGlb` (107 `muscle_*`, 0 primitive, PBR/normal, ≤35 МБ), `validateGlbBufferLayout`, skin 35, bind-поза, все `muscle_<id>` в GLB JSON, equipment                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `poses.test.ts`                                   | 49     | Углы на треугольниках (0..180, округление), устойчивость к NaN/мусору, аспект кадра (`PoseFrameSize`: 3-й аргумент `evaluateBodybuildingPose`/`angleDeg`, дефолт 1:1; 1280×778 → 45°/90° без искажения), русские определения поз, double biceps: корректные углы → good, локоть 120°/плечо 130° → fail/fix, асимметрия 25° при норме углов → warn + good, visibility 0.2 → no_person, `valueDeg === null` → подсказка «Угол не рассчитан — проверьте кадр и видимость точек…» без ложных «согните/раскройте»; `double_biceps_back`: те же пороги прототипа с явной пометкой переноса с переднего ракурса, good/fix/warn/no_person, детерминизм; 6 `measure`-поз (`side_chest`, `triceps_side`, `lat_spread_front`, `lat_spread_back`, `abs_thigh`, `most_muscular`): `verdict: 'neutral'`, `criteria: []`, углы/симметрия L/R, Δ>15° — только предупреждение-эвристика, без выдуманных порогов, аспект кадра, пустой вход/низкая видимость → `no_person`; `free` → neutral без вердикта, детерминизм, пустой вход; подсказки ракурса `viewHintRu`/`poseViewHintRu` для front/back/side/free/measure (no_person summary/tips, пустой кадр)                                                                                                                                                                                                                                                                                              |
| `biomechanics-i18n.test.tsx`                      | 9      | EN-словарь `BIOMECH_EN_DICT` (399 ключей: полнота/непустой EN/≠RU/без кириллицы), `biomechT`/`useBiomechT`, RU-fallback, живое переключение `setLocale('en') → 'ru'` (MotionSim/MediaLibrary/LabHub), RU-тексты по умолчанию прежние                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `biomechanics-lab-hub.test.tsx`                   | 21     | 10 секций (вкл. 3 подрежима video) и deep-link `video_lab_hub`, 3 дисциплины, 32 упражнения, один активный sim-режим (Motion Studio / 3D-вьюер упражнения), jsdom-фолбэк 3D без примитивов, офлайн-демо с Butt Wink + ручная правка + дневник + Closed-Loop, честная деградация live/dual, Custom Builder и таймлайн; таймер фазы тикает только в `section === 'sim'`, сброс `immersive` при `exercise → fullbody`; 2-фото скан: `detectForVideo`, таймаут 10 с, отмена/`AbortSignal`/`mountedRef`/`photoScanSeqRef`, очистка objectURL, сброс `input.value`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `biomechanics-motion-sim.test.tsx`                | 33     | Счётчики 35/107/8; slider/клик фазы; Play/Pause/cleanup; `prefers-reduced-motion`; 5 табов и Arrow/Home/End; выбор пучка/сустава; `tensionNorm` (значение и бар) окрашен по `tensionNorm` (не `activationNorm`); график и combobox без нативного select; тумблеры/зум; порог тяги; 3 ракурса; сегменты/ореолы/брюшко/выноска; compact ≤719px; бюджет узлов сцены ≤380; HQ Open Anatomy по умолчанию + переключатель HQ/«Кинематика» (jsdom → SVG-фолбэк); `BiomechanicsFullBody3D` (кватернионы на 0/25/50/75/100%, поза Hips/конечностей/Chest); встраивание в Hub без изменения 10 секций ; `motion-dynamics-summary` (GRF/CoP, 12 суставов, note «не диагноз») — итерация 12                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `biomechanics-video-studio.test.tsx`              | 27     | Студийная оболочка (крошки/чипы/пустая сцена/disabled-таймлайн), табы + roving tabindex + Arrow/Home/End, демо Butt Wink (сцена/скелет/гриф/HUD/маркеры/результат), скраббинг/шаг/переход к дефекту, ручная правка/дневник/CSV+PDF, Split-Screen fallback и монтирование 3D только на `scene3d`, reduced-motion, честная пустая сцена, двухслойный скелет/углы, `drawPoseOverlay`/`computeOverlayAngles`/`containFitRect`, live-карточка и деградация без камеры, burn-in без MediaRecorder/`recordBurnInCanvas`/отмена при скрытии, `active=false` отменяет анализ файла/второй проекции и burn-in (сброс `busy/progress`, поздние промисы игнорируются, objectURL сохраняются), `jumpToDefect` = PTS первого кадра + `timestampMs` (подпись «+… мс от начала разбора»), ранний отказ live закрывает `AudioContext`/`srcObject`, сброс `input.value`, гонка burn-in (UI обновляет только актуальный `ctrl`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `biomechanics-poses-panel.test.tsx`               | 46     | 9 кнопок `bp-pose-<id>`, measure-поза → `bp-measure-note` без критериев (`bp-criteria` только для reference), `double_biceps_back` с пометкой переноса, колени/ТБС в таблице measure, асимметрия 40° у measure → neutral + предупреждение; экспорт `bp-export` → `bp-export-json`/`bp-export-csv` (disabled без результата; фиксированные имена `biomech-pose-result.json/.csv`; JSON-поля; CSV BOM `\uFEFF`, RFC-4180, кириллица, CRLF; **native APK** — `saveTextFileApk` с тем же именем/MIME/кириллицей/BOM/CRLF, отказ/исключение → честный статус; **web** — `Blob` + `<a download>` + отложенный `revokeObjectURL` через `setTimeout(..., 0)` (не синхронно), ошибка `createObjectURL` → честный статус); подсказки ракурсов `no_person`/«Как снять кадр»/пустая сцена для front/back/side/free/measure; русская шапка/чипы/дисклеймер, локальный JPG-демо-кадр, переключение поз/критериев, файл → распознавание → «Хорошо», асимметрия 25° → «Хорошо · проверьте симметрию» + warn, демо через BASE_URL, «Свободная поза» → neutral, `detectForVideo`-fallback, no_person, MediaPipe/детектор/камера/битое изображение — честные сообщения; аспект реального кадра (`naturalWidth/Height`, `videoWidth/Height`), подсказка при `valueDeg === null`, гонка камеры (`cameraStartingRef`/`cameraSessionRef`/`activeRef`: повторный клик/фото/демо/`active=false`/unmount инвалидируют pending, устаревший поток останавливается) |
| `biomechanics-open-anatomy.test.tsx`              | 15     | Каталог 147 структур/41 группа/русские подписи без URL, `ANATOMY_CATEGORY_LABELS_RU`/`anatomyCategoryRu` (12 категорий), маппинг groupId ↔ anatomy-key (непокрытые группы пусты; `shoulder: []` — не дельты, дельты `deltoids` → `deltoid_l/r`), `comToOpenAnatomyPosition` (`{x:-z,y,z:x}`, без зеркалирования; `z>0` справа → `x<0`), агрегация активации/натяжения и представитель-пучок, fallback + `onUnavailable` без canvas («3D-сцена отключена; … список мышц и карточка»), панель «Анатомия» (пол/слои/41 мышца/карточка/дисклеймер/атрибуция, `chooseSex` без setState в updater, сброс `readyInfo`/`unavailableReason`, `key={sex}`, «статичная поза», без select/checkbox/URL; OrbitControls `target` сбрасывается только при смене ракурса/Fit — pan сохраняется), взаимоисключающее монтирование с Motion Studio (один WebGL-контекст); 2 файловых теста: `open-anatomy-male/female.glb` (glTF 2.0, Meshopt/quantization, 128/133 меша, ≤35 МБ) и каталог 147/41 + уникальные непустые ключи + атрибуция CC BY 4.0 (`BodyParts3D`, `MakeHuman`)                                                                                                                                                                                                                                                                                                                                                                         |
| `biomechanics-talktofit.test.tsx`                 | 7      | Карта 32 slug (24 exact + 8 close, 29 уникальных клипов) и `exercises.json`; ассеты `public/biomechanics/talktofit/` (TTF1-заголовки клипов, риги/скин/оборудование, manifest, пересчёт SHA-256 `SHA256SUMS`, `rigHash` клипов = SHA-256 рига, LICENSE/PROVENANCE/FORMAT, gym3d-LICENSE); копия плеера с MIT-атрибуцией, относительными путями, без внешних URL/`Math.random`; `talkToFitEntryForSlug`/`talkToFitMatchNote`; UI-фолбэк без WebGL (canvas убран, `talktofit-fallback`, атрибуция, кнопки формы/мышц, `talktofit-form-note`, `talktofit-unavailable` для slug без маппинга); `beforeAll` сам собирает gitignored-ассеты                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `biomechanics-talktofit-player.test.tsx`          | 7      | Фейковый плеер (jsdom): загрузка клипа + пауза + seek по фазе (rerender фазы не пересоздаёт плеер), `compare`/`select` по кнопкам формы/мышц, slug с общим клипом (high bar → low bar: старый dispose, новый синхронизирован), dispose при unmount ровно один раз, ошибка `load()` → `error`-фолбэк (не «WebGL недоступен») + canvas + «Повторить» перезагружает, `load() === false` → «клип не загружен», `active=false` не создаёт плеер                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `video-whatif.test.ts`                            | 39     | Video What-If Studio (движок): слой правок/лимиты/пресеты, Gaussian Temporal Blending (frame/phase/set, σ=0.25·T_phase), сплайн грифа Catmull-Rom, сценарий жима (flare 90°→60° снимает импичмент, forearm stack нейтрален, Σ долей 100%), присед (Butt Wink/knee_valgus/heel_lift/thoracic/pelvic/cervical, ErrorDiff resolved/introduced, L4–L5-инвариант к нижним сегментам), ROM Clamping с сохранением длин, инвентарь/параметры (вес, хват, скамья, постановка, сплайн, темп/пауза/ROM), JSON `biomechanics.whatif.v1`, битые данные, бенчмарк ≤16 мс ; замкнутая цепь Two-Bone IK (`closedChainIk`, невязка/кламп, длины сохраняются) — итерация 12                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `biomechanics-video-whatif.test.tsx`              | 9      | UI What-If: вкладка `biomech-video-tab-whatif`, панель `whatif-panel` (26 слайдеров/пресеты/охват/undo-redo-reset/сплайн/ROM-кламп/ErrorDiff), слайдер+nudge, пресет+localStorage `he_biomech_whatif_cues_v1`+экспорт JSON+`parseWhatIfTargetCueJson`, drag хэндла локтя, сохранение правок между вкладками и сброс при смене упражнения ; тумблер `whatif-closed-chain` + `whatif-ik-info`, reset/undo/redo/ориентир с `closedChainIk` — итерация 12                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `biomechanics-media-library.test.tsx`             | 8      | Медиатека упражнений: рендер/счётчик/пагинация/`ExerciseMedia`/без URL/44px, поиск RU+EN, фильтры kind/muscle, избранное `he_biomech_media_favs_v1`+битый JSON, сравнение 2+сброс, `training-open-tab` → `biomechanics_lab`, пустое состояние                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `video-lab-hub.test.tsx`                          | 4      | Видео-лаборатория PRO: 8 режимов, единый stage, `openVideoLabHub` → `video_lab_hub`, `embedded`-режим (шапка скрыта, standalone не изменён)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

- **Итерация 9 — что добавлено в тесты:** `full-body.test.ts` (32 → 36): `summarizeFullBodyFrame` (8 регионов),
  `summarizeFullBodyGravity` (12 суставов Н·м/Дж, de Leva 1996, FEMALE-доли, многосегментная цепь HIP,
  порядок кадров, битые кадры); `biomechanics-motion-sim.test.tsx` (22 → 24): `motion-region-summary` +
  `motion-gravity-summary` (12 строк, ΔE, неизменность по фазе), проп `anthropometry` (200 см / 120 кг →
  кривая и моменты отличаются от дефолта 178/80); `biomechanics-open-anatomy.test.tsx` (15):
  `OPEN_ANATOMY_BUNDLE_COVERAGE` (107/92/15, 4 unmapped-группы), `bundleIdsForGroupId`/`bundleIdsForAnatomyKey`,
  prototype-key защита (`toString`/`constructor`/`__proto__`), `anatomy-selected-bundles` (4 пучка
  квадрицепса) и `anatomy-bundle-coverage` в панели «Анатомия».

- **Итерация 10 — что добавлено в тесты:** новый `biomechanics-talktofit.test.tsx` (7: карта 32 slug = 24 exact + 8 close и уникальные 29 клипов; TTF1-заголовки клипов, риги/скин/оборудование в `public/biomechanics/talktofit`, manifest/SHA256SUMS/LICENSE/PROVENANCE/FORMAT; копия плеера несёт MIT-атрибуцию и относительные пути без внешних URL/Math.random; `talkToFitEntryForSlug`/`talkToFitMatchNote`; UI-фолбэк без WebGL без canvas, кнопки ошибок формы/мышц, атрибуция; `talktofit-unavailable` для slug без маппинга); `biomechanics-lab-hub.test.tsx` (12): переключатель источника 3D `biomech-3d-source-own` ↔ `biomech-3d-source-talktofit` (один WebGL, lazy-чанк, fallback); `full-body.test.ts` (42): `summarizeFullBodyKinematics` + экстремальные углы (|angle| > 3600° — битые данные, без Infinity/ложного 0); `biomechanics-motion-sim.test.tsx` (26): карточка `motion-kinematics-summary`; `biomechanics-talktofit-player.test.tsx` (7): жизненный цикл плеера, синхрон фазы, `compare`/`select`, общий клип high/low bar, dispose при unmount, ошибка `load()` + «Повторить», `load() === false`, `active=false`. Guard — **58 prod-файлов** (+4 плеера `talktofit-player/`, `BiomechanicsTalkToFit3D.tsx`, `scripts/build-biomechanics-talktofit.mjs`).

- **Итерация 14 — что добавлено в тесты:** `biomechanics-motion-sim.test.tsx` 26 → 33 (+7: дефолт/переключение на присед и step-up/клавиатура/возврат/EN/клик-вне+focusout+сохранение фазы); `cv.test.ts` 22 → 23 (+1: `fullbody_*_deg` в `CvTelemetryRow`/CSV/JSON, null → пустая ячейка); `biomechanics-video-studio.test.tsx` 25 → 27 (+2: EN CV-студии + возврат RU, движковые строки RU); `engine.test.ts` 34 (расширен экспорт-тест). Итого 23 файла / 460 тестов (движок 11/266 + UI 12/194).
- **Итерация 13 — что добавлено в тесты:** `engine.test.ts` 24 → 34 (+10: `evaluateFullBodySafeZone` — лимиты/assessed/unassessed/note/determinism, `targetJointForJoint`/ROM с `jointAngles`; + экспорт `fullBodyMetrics` в JSON-теле); `cv.test.ts` 15 → 22 (+7: описательные метрики полного тела, null/visibility, аспект, сводка mean/max, пайплайн); `biomechanics-video-studio.test.tsx` 24 → 25 (+1: карточка `biomech-cv-full-body`, `н/д` без точек); новый `motion-specs.test.ts` (6: 5 спек — валидность/симуляция/PULL/детерминизм); новый `biomechanics-i18n.test.tsx` (9: словарь/переключение EN↔RU). Итого 23 файла / 450 тестов (движок 11/265 + UI 12/185).
- **Итерация 12 — что добавлено в тесты (P1):** `video-whatif.test.ts` (28 → 39, +11: +7 база, +4 регрессии ревью — per-arm хват, хвост Gaussian, нейтрализация ног, невалидные входы IK) — замкнутая цепь Two-Bone IK; `biomechanics-video-whatif.test.tsx` (7 → 9, +2) — тумблер/строка IK и сохранение ориентира; `full-body.test.ts` (42 → 50, +8) — `summarizeFullBodyDynamics` (GRF/CoP, моменты 12 суставов с инерцией, статика/ускорение/вращение, битые кадры, детерминизм); `biomechanics-motion-sim.test.tsx` (24 → 26, +2) — карточка `motion-dynamics-summary`; `extras.test.ts` (8 → 9, +1) — Closed-Loop на 28 группах. Итого (на тот момент) 21 файл / 417 тестов (движок 10/242 + UI 11/175).

## Что и как тестировать

- **Детерминизм:** одинаковые входы → идентичный `SimulationFrame`/`SimulationCurve`/`FullBodyFrame`; в
  пути кадра нет `Math.random()`/`Date.now()` (проверяй сравнением кадров/кривых, а не только guard-ом).
- **Границы и инварианты:** `phasePct` 0/50/100, конечные числа, `T ≥ 0`/активация 0…1, ROM clamp
  (колено/локоть), сумма весов скоринга = 1, Top-Down инвариант L4–L5/колена.
- **Полное тело (`full-body.ts`):** `validateFullBodyMotionSpec` не бросает и возвращает `errors[]`
  (проверять схему, `pullOnly`, фазы, `FULL_BODY` 8/8 регионов + сустав в каждом, timeline/assumptions,
  каталог 35/107, `engineExtensions`, PULL/NONNEGATIVE, диапазоны/конечность); `simulateFullBodyMotion`
  бросает понятную ошибку на невалидной спеке; в каждом кадре 35 уникальных суставов (`specified:true`
  и нулевые `specified:false`, парные LEFT/RIGHT) и все 107 пучков (незаявленные `idle`, tension/
  activation 0); `tensionNorm`/`activationNorm` ∈ [0,1] и ≥0; `engineSupport` и `catalog` согласованы;
  `simulateFullBodyCurve` по умолчанию 21 кадр (UI — 101 при stepPct 1).
- **Позы (`poses.ts`, 9 поз):** `POSE_IDS`: 2 reference (`double_biceps_front` и `double_biceps_back` —
  ориентиры double biceps: локоть 60–110°, плечо ≥140°, visibility ≥0.5, симметрия L/R ≤15° — warn-эвристика
  «Хорошо · проверьте симметрию», не `fix`, если углы в норме; у `double_biceps_back` пороги **явно помечены
  как перенесённые с переднего ракурса**, не судейская оценка), 6 `measure`-поз (`side_chest`, `triceps_side`,
  `lat_spread_front`, `lat_spread_back`, `abs_thigh`, `most_muscular`) — только измерения: `verdict: 'neutral'`,
  `criteria: []`, углы/симметрия L/R (Δ>15° — предупреждение-эвристика, не вердикт), подпись «Ориентиры не
  калиброваны; только измерения, без оценки», headline «Измерения позы (без вердикта)», без выдуманных порогов;
  `free` — измерения без вердикта (`neutral`); `no_person` при отсутствии человека/видимости. Углы
  считаются в пиксельном/аспект-пространстве: `PoseFrameSize` (`{width,height}` или `{aspect}`) — 3-й
  опциональный аргумент `evaluateBodybuildingPose`/`angleDeg`, дефолт 1:1; панель передаёт реальные
  размеры кадра (`videoWidth/Height`, `naturalWidth/Height`), поэтому пороги 60–110°/≥140° корректны на
  неквадратных фото/видео; при `valueDeg === null` подсказка «Угол не рассчитан — проверьте кадр и
  видимость точек…» (без ложных «согните/раскройте»). Подсказки ракурса: `viewHintRu` + `poseViewHintRu(poseId)`
  (`double_biceps_front`/`lat_spread_front`/`abs_thigh`/`most_muscular` — спереди/произвольный, `double_biceps_back`/
  `lat_spread_back` — сзади, `side_chest`/`triceps_side` — сбоку, `free` — произвольный); `emptyResult`/no_person tips,
  статусы панели (no_person/ошибка детекции), пустая сцена и «Как снять кадр» — под выбранную позу. UI-поток
  `detectForVideo(canvas, nextPoseTimestampMs())` с fallback `detect()`; гонка камеры закрыта
  `cameraStartingRef`/`cameraSessionRef`/`activeRef` (guard до `await getUserMedia`, устаревший поток останавливается,
  фото/демо/повторный клик/`active=false`/unmount инвалидируют pending); экспорт результата JSON/CSV
  (`bp-export-json`/`bp-export-csv`, фиксированные имена `biomech-pose-result.json/.csv`): в APK
  (`isNativeApp()`) — `saveTextFileApk` (Документы/Share; статусы «передан/сохранён (APK)»/честная ошибка),
  на web — `Blob` + `URL.createObjectURL` + `<a download>` + удаление ссылки + отложенный `revokeObjectURL`
  через `setTimeout(..., 0)` (не синхронно), статус «Скачивание … начато локально», ошибки Blob/object URL →
  честный статус без падения; тесты: native JSON/CSV (имя/MIME/кириллица/BOM/CRLF, отказ/исключение),
  web — отложенный revoke + прежние BOM/RFC-4180/ошибка `createObjectURL`; никаких судейских/медицинских утверждений.
- **UI полного тела (Motion Studio):** `biomechanics-motion-sim.test.tsx` (33) — счётчики 35/107/8, 6 фаз,
  HUD/таблица углов, 31 карточка PULL, 2D-проекция, slider/клик фазы, Play/Pause/cleanup, reduced-motion,
  табы (`aria-selected`/`hidden`, Arrow/Home/End), выбор пучка/сустава, значение и бар `tensionNorm`
  окрашены по `tensionNorm` (не `activationNorm`), график и combobox без нативного select, тумблеры/зум,
  порог тяги, 3 ракурса, сегменты/ореолы/брюшко/выноска, compact-режим ≤719px, бюджет узлов сцены ≤380,
  **HQ Open Anatomy по умолчанию + переключатель HQ/«Кинематика»** (в jsdom — SVG-фолбэк),
  `BiomechanicsFullBody3D` (кватернионы 0/25/50/75/100%, поза Hips/конечностей/Chest), встраивание в Hub
  без изменения 10 секций. CSS — `BiomechanicsMotionSim.css` (scoped `.bm-*`).
- **HQ-анатомия и вкладка «Анатомия»:** `biomechanics-open-anatomy.test.tsx` (15) — `open-anatomy-catalog.json`
  (147 структур/41 группа), `open-anatomy-map.ts` (маппинг groupId ↔ anatomy-key, пустые группы без меша,
  `shoulder: []` — не дельты, дельты `deltoids` → `deltoid_l/r`; `comToOpenAnatomyPosition` `{x:-z,y,z:x}`
  без зеркалирования, `z>0` справа → `x<0`; `ANATOMY_CATEGORY_LABELS_RU`/`anatomyCategoryRu`, 12 категорий;
  `activationByAnatomyKey`, представитель-пучок), fallback без WebGL («3D-сцена отключена; … список мышц и
  карточка»), панель (`anatomy-sex-*`, `anatomy-layer-*`, `anatomy-muscle-*`, `anatomy-selected-card`,
  `anatomy-attribution`, `chooseSex` без setState в updater, сброс `readyInfo`/`unavailableReason`,
  `key={sex}`, «статичная поза»), OrbitControls `target` сбрасывается только при смене ракурса/Fit
  (`resetDir`), pan сохраняется; один WebGL при переключении `sim`↔`anatomy`. GLB
  `open-anatomy-{male,female}.glb` (Meshopt+quantization) грузятся в браузере через
  `GLTFLoader`+`MeshoptDecoder`; в jsdom сам вьюер не парсит GLB — проверяется fallback. 2 файловых теста
  читают байты ассетов без `GLTFLoader`: glTF 2.0 + JSON-чанк + `EXT_meshopt_compression`/`KHR_mesh_quantization`,
  128 (male) / 133 (female) меша, ≤35 МБ; каталог 147/41, уникальные непустые `key`, атрибуция CC BY 4.0
  (`BodyParts3D`, `MakeHuman`).
- **Видео-студия и оверлей:** `biomechanics-video-studio.test.tsx` (27) — 6 табов инспектора, таймлайн,
  демо Butt Wink, скраббинг, ручная правка/дневник/CSV+PDF, Split-Screen fallback и монтирование
  `Biomechanics3DView` только при `activeTab === 'scene3d'`, reduced-motion, `BiomechanicsVideoStage`,
  `drawPoseOverlay` (14 пар, 2 слоя, cyan `#38bdf8`/amber `#f5b942`, тёмные капсулы углов, `uiScale`,
  заглушка без позы), `computeOverlayAngles`, `containFitRect`, live-деградация, burn-in
  (`recordBurnInCanvas`: mp4→webm с проверкой blob, отмена при `active=false`), `active=false` отменяет
  текущий анализ файла/второй проекции и burn-in (`abortRef`/`frontAbortRef`/`burnAbortRef`), сбрасывает
  `busy/progress/status`, поздние промисы игнорируются, objectURL сохраняются для возврата;
  `jumpToDefect`: `currentTime = ((frames[0]?.tMs ?? 0) + d.timestampMs)/1000`, подпись «+{ms} мс от начала
  разбора» (без «PTS»); ранний отказ live закрывает `AudioContext` и чистит `video.srcObject`; file-input
  сбрасывает `value`; гонка burn-in — UI обновляется только для актуального `ctrl`. Реальные MP4/MOV в
  unit-тесты не кладём (синтетика/демо-треки).
- **Hub (`BiomechanicsLabHub`):** `biomechanics-lab-hub.test.tsx` (12) — таймер фазы тикает только при
  `section === 'sim'`; `changeSimMode` при `exercise → fullbody` сбрасывает `immersive` и вызывает
  `exitNativeFullscreen()`; 2-фото скан — `loadImageWithTimeout` (10 с), `AbortSignal`,
  `mountedRef`/`photoScanSeqRef`, очистка objectURL, `detectForVideo` → fallback `detect()`; `runWhatIf`
  чистит таймер; file-input сбрасывает `value`.
- **Синтетические треки:** `synthetic-tracks.ts` (`generateSquatTrack` варианты ideal/butt_wink/
  good_morning, `generateFrontalSquatTrack`, `generatePowerliftingJudgeSamples`, `makeDiscFrames`,
  `syntheticRetargetWorldLandmarks`).
- **CV/VBT:** проверяй PTS/VFR (не константный `1/30`), точность velocity/acceleration на VFR: в
  `cv.test.ts:293-315` заголовок говорит про ≤1.5% (DoD-9), но фактические assert'ы — `vyErr < 0.15`
  и `ayErr < 0.2` (15%/20%); это расхождение с целью плана, не считай ≤1.5% доказанным. Ручные
  правки — накапливаемые дельты, окклюзия без ложных штрафов, матрица валидности плоскостей.
- **Synthetic vs honest fallback:** в jsdom нет WebGL, MediaPipe, камеры и Capacitor-плагинов —
  ожидаемы `biomech-3d-fallback`, «Камера недоступна», пустой результат без исключения.
- **GLB-контракт:** `validateAnatomyGlb`, `validateRigManifest`, `validateGlbBufferLayout`,
  `readGlbSummary`, `importUserGlb` из `glb.ts`. Пороги валидатора общие (skin=1, joints ≥14,
  muscle ≥20 и т.д.), фактические 35/107 проходят. Позитив: `public/models/anatomy_athlete.glb`
  (skin=1, 35 суставов скина, 107 `muscle_*`, 109 sub-mesh, 109 PBR-материалов с normalTexture,
  3 текстуры, 0 primitive, 2.44 МБ ≤35 МБ) и `equipment_atlas.glb` (`equip_barbell`). Негатив:
  `public/hulk.glb` и битые байты отклоняются. `validateGlbBufferLayout` ловит неверный
  `byteLength`/битую сырую раскладку (регрессия P1).
- **Node + GLTFLoader:** отдельная проверка (как в отчёте 2026-12-25) — парсинг реальным
  three.js `GLTFLoader` в Node с texture-stub: `anatomy_athlete.glb` → 109 skinned-мешей (кожа, скелет,
  107 `muscle_*`), `equipment_atlas.glb` → 5 мешей. HQ Open Anatomy (`open-anatomy-*.glb`) требует
  `EXT_meshopt_compression` + `KHR_mesh_quantization` (`MeshoptDecoder`) и проверяется в браузере/QA, а не
  `validateAnatomyGlb` (у него нет skin/`muscle_*`-контракта); контейнер GLB (128/133 мешей), каталог и
  атрибуция дополнительно покрыты guard и 2 файловыми тестами `biomechanics-open-anatomy.test.tsx` (входят
  в 460 vitest-тестов). Полный рендер GLB в Node не требует WebGL; не подменяй `validateGlb*` в unit-тестах.
- **Node + `@napi-rs/canvas`:** используется в e2e/скриптах для картинок/скриншотов/пиксельного
  сравнения (`e2e/bb-auto-visual.mjs`, `e2e/risk-3d-visual.mjs`, `scripts/sync-hero-webp.mjs`,
  OCR-api), а не в jsdom-тестах ядра.

## Ассеты и каталог

- Пересборка: `npm run build:biomechanics-assets` (запускает `scripts/build-biomechanics-assets.mjs`
  и `scripts/build-biomechanics-exercises.mjs`). Подтверждённый вывод итерации 3:
  `manifest: 35 bones, 107 bundles`; `anatomy_athlete.glb: 2.44 MB`; `equipment_atlas.glb: 0.04 MB`;
  `exercises: 32`.
- Guard: `npm run verify:biomechanics` → `node scripts/he-verify.mjs biomechanics` (Rust CLI
  `tools/he-verify/src/biomechanics.rs`; `scripts/verify-biomechanics-guards.mjs` — тонкий алиас).
  Unit-тесты самого guard: `cargo test --manifest-path tools/he-verify/Cargo.toml` → **17 passed**
  (функции `glb_header_ok`, `check_hq_glb`, `check_hq_catalog`, `check_hq_attribution`; негативные:
  усечённый 8/19-байтный GLB без паники, неверный magic/тип JSON-чанка, битый JSON, 119 мешей,
  отсутствие `EXT_meshopt_compression`/`KHR_mesh_quantization`, нет GLB; каталог: дубли/пустые key,
  <147, muscles <41, не массив, битый JSON, нет файла; атрибуция: нет файла, нет `CC BY 4.0`/`BodyParts3D`/
  `MakeHuman`; happy-path).
  Проверяет: 0 `.py`, production-модуль (**58 prod-файлов**: 35 TS движка (вкл. 4 файла `talktofit-player/`, `clip-edit.ts`, `video-whatif.ts`) включая `poses.ts`/`index.ts` +
  16 `Biomechanics*.tsx` + `BiomechanicsVideoOverlay.ts` + `BiomechanicsI18n.ts` + `src/data/biomechanics/open-anatomy-map.ts` +
  `src/core/thermal-native.ts` + 3 build-скрипта) без `Math.random`/`TODO`/`FIXME`/`NotImplementedError`, каталог ≥24
  (сейчас 32), манифест ≥107 пучков / ≥35 костей (все имена манифеста есть в GLB), риг-GLB: валидный заголовок,
  ≤35 МБ, skin с ≥35 суставами, ≥107 `muscle_*`, встроенные текстуры (3), `normalTexture` у всех материалов
  (109 PBR), accessors в границах `bufferView`, 0 primitive-имён, `equip_barbell`; **HQ-валидация:**
  `open-anatomy-male.glb` / `open-anatomy-female.glb` (существуют, ≤35 МБ, glTF 2.0, `buf.len() ≥ 20` + JSON-чанк `0x4E4F534A`, `meshes ≥120`
  — фактически 128 (male) / 133 (female), `extensionsUsed` содержит `EXT_meshopt_compression` и
  `KHR_mesh_quantization`), `open-anatomy-catalog.json` (массив ≥147, `system=="muscles"` ≥41, непустые
  уникальные `key`), `OPEN_ANATOMY_ATTRIBUTION.md` (`CC BY 4.0`, `BodyParts3D`, `MakeHuman`). Подтверждённая строка:
  `OK: 0 Python files · 58 prod-файлов без заглушек/Math.random · каталог 32 упражнений · манифест 35 костей / 107 пучков · anatomy_athlete.glb 107 muscle_* sub-mesh / 35 суставов скина / 109 PBR-материалов (normalTexture у всех, текстур: 3) · equip_barbell OK · open-anatomy.glb 128/133 мешей / 147 структур / 41 группа мышц (CC BY 4.0) OK`.
  Та же пара проверок `buf.len() ≥ 20` + тип JSON-чанка `0x4E4F534A` действует и для legacy-рига (фикс
  паники на усечённом файле, ранее порог 12); состав/вывод guard не менялись (58 prod + HQ).
  **Негативные тесты guard (закрыто в итерации 9):** `#[cfg(test)] mod tests` в `biomechanics.rs` —
  39 unit-тестов (`cargo test --manifest-path tools/he-verify/Cargo.toml` → `17 passed`): функции
  `glb_header_ok`, `check_hq_glb`, `check_hq_catalog`, `check_hq_attribution`; temp-каталоги
  `TempRoot` с `Drop`-уборкой; битые/усечённые GLB, magic/тип чанка, JSON, пороги мешей/каталога,
  дубли/пустые ключи, отсутствие атрибуции; happy-path 120 мешей / 147 структур / 41 мышца.
  `npm run verify:apk-design` (Rust CLI) — OK.
- HQ Open Anatomy — **не** генерируемые `build-biomechanics-assets` файлы: `open-anatomy-male.glb`
  (7 614 076 Б, 128 мешей) / `open-anatomy-female.glb` (8 134 732 Б, 133 меша; у female +5 женских органов)
  поставлены из npm-пакета open-anatomy-3d (npx/npm pack в temp), атрибуция —
  `public/models/OPEN_ANATOMY_ATTRIBUTION.md` (BodyParts3D/HuBMAP/MakeHuman, CC BY 4.0);
  `open-anatomy-catalog.json` (147) и `open-anatomy-map.ts` — в `src/data/biomechanics`; GLB, каталог и
  атрибуция проверяются guard и 2 файловыми тестами `biomechanics-open-anatomy.test.tsx`.
- После правок ассетов/каталога: `build:biomechanics-assets` → `verify:biomechanics` →
  `test:biomechanics`; руками сгенерированные JSON/GLB не правим.

## Визуальный QA и APK/устройство

- Вьюпорты: **390×844** и **1440×900**; для UI-панели — темы dark/light/amoled. Проверить:
  загрузку модели/слои/Heatmap/выбор пучка/таймлайн, отсутствие горизонтального overflow,
  console-ошибок, fallback без примитивов. Скриншоты — в `%TEMP%`; dev-сервер Vite —
  `http://127.0.0.1:3000` (`BROWSER=none`); инструменты — Chrome DevTools MCP / Playwright /
  `agent-browser` (навык `chrome-devtools`/`playwright-cli`).
- QA-волна HQ-анатомии/студии (Chrome, 1440×900 и 390×844, dark/light/amoled; скриншоты
  `%TEMP%\biomech-oan-qa\*`): HQ-модель, фазы/Heatmap/выбор, режим «Кинематика», вкладка «Анатомия»
  (male+female, слои), overflow 0. Честные ограничения: HQ-модель **статична** (не анимируется по фазам;
  анимация — только в «Кинематике» на синтетическом риге), Heatmap групповой 41 vs 107 (часть
  proposed-групп без меша), ~1.03M треуг. — FPS/RAM на физическом GPU/Android не измерялись.
- QA итерации 7 (Chrome/SwiftShader, 390×844 и 1440×900): `biomech-wave7-qa` перезапущен на сборке после
  полировки P3 — exit 0, `QA_ISSUES=[]` (HQ `webgl-hq`, «Кинематика» `webgl-3d`, упражнение canvas,
  видео-демо → вердикт, 9 поз/good/6 критериев, measure note/0 критериев, `double_biceps_back` 6 критериев +
  пометка переноса, экспорт JSON/CSV ok, «Анатомия» 41 + CC BY 4.0, темы overflow 0, errors `[]`);
  `biomech-realvideo-qa` (реальный MP4 `barbell-back-squat.mp4`: VFR, `result: true`, burn-in `video/webm`
  143 КБ / 7.9 с / 960×540 30 FPS, errors `[]`) выполнялся до полировки P3 — код видео не менялся.
- QA-волна видео-студии/камеры (`%TEMP%\biomech-camera-qa\*`, ранее `biomech-final-qa`/`biomech-video-qa`):
  fake-camera Chrome 960×540 — cyan/amber-пиксели линий/суставов, заглушка без позы; burn-in синтетика
  `video/webm` ~540 КБ / 4.2 с, 960×540, кадры с линиями/подписями; реальный mp4 из
  `public/exercise-media/namnq/barbell-back-squat.mp4` (ассеты от другой сессии, НЕ наши) проанализирован
  и записан. Реальная Android-камера/ThermalGuard/30 FPS на устройстве не проверялись.
- Проверки финального состояния (28.12.2026, итерация 14): `npm run test:biomechanics` → `Test Files 23 passed (23)`,
  `Tests 460 passed (460)`; `npm run type-check` (tsgo) — exit 0; `type-check:tests` — 0 ошибок в биомеханике,
  exit 1 только из-за чужих тестов вне биомеханики (7 файлов / 12 диагностик на 28.12.2026: cloud-kv-pull-timeout,
  clinical-risk-scores, risk-course-drug, manual-audit-export-volume-2026-12-27, wake-lock-native,
  exercise-lab-arm-catalog-2026-12-27, video-capture-card-desktop; состав может меняться);
  `npm run verify:biomechanics` — OK (58 prod-файлов: 35 TS движка (вкл. 4 файла `talktofit-player/`, `clip-edit.ts`, `video-whatif.ts`) включая `poses.ts`/`index.ts` + 16
  `Biomechanics*.tsx` + `BiomechanicsVideoOverlay.ts` + `BiomechanicsI18n.ts` + `open-anatomy-map.ts` + `thermal-native.ts` +
  3 build-скрипта; HQ-валидация GLB/каталога/атрибуции); `verify:apk-design` — OK; валидаторы 5 спек
  (`straight-punch`, `step-up`, `barbell-back-squat`, `barbell-bench-press`, `barbell-deadlift`) — OK;
  `npm run build` → exit 0 итерация 14 (`✓ built in 1m 34s`, sync OK, `PWA v1.0.3 precache 386 entries (97645.07 KiB)`);
  ранее итерация 13 (`✓ built in 1m 2s`, sync OK, `PWA v1.0.3 precache 386 entries (97567.30 KiB)`);
  ранее итерация 9 (`✓ built in 8m 34s`, sync-скрипты OK, PWA v1.0.3 precache 353 entries, 94618.85 KiB); прямой
  `node --max-old-space-size=8192 ./node_modules/vite/bin/vite.js build` тоже OK. Ранее временно падал на
  чужом `sync:exercise-media` (manifest v2 vs v1), блокер снят внешней сессией; APK/устройство — фиксирует
  lead.
- APK-маркеры: `npm run verify:apk-design` (Rust CLI `tools/he-verify`); сборка debug APK — только через
  GitHub Actions/локальный Gradle при наличии SDK (в отчёте: `gradlew assembleDebug --offline` →
  `BUILD SUCCESSFUL`, `app-debug.apk` 148 575 609 байт; `npm run build:native` → `EXIT=0`).
- Факты из отчёта по APK (CDP/скриншот): Hub открывается, `[data-testid=biomech-3d-view]` с canvas
  682×716, fallback отсутствует, FPS-бейдж `59 FPS · мышцы` до показа и `9 FPS` на программном
  SwiftShader при видимой полной сцене; видео-демо «эталон» → оценка `95` (`A`), Split-Screen canvas
  682×596 (`61 FPS · силы`); logcat: `Registering plugin instance: ThermalGuard`.
- На физическом Android-устройстве **ещё не проверялись**: Live-камера/MediaPipe/GPU, ThermalGuard,
  голос (`HeSpeech` → web fallback), импорт реальных MP4/MOV, 2-фото скан, FPS/RAM полной 3D-сцены и
  HQ Open Anatomy. Это честные открытые пункты, а не «сделано».

## FPS / RAM / `dispose()`

- Один `rAF` на сцену; при скрытой секции/неактивности — пауза рендера (`Biomechanics3DView` prop
  `active`; `BiomechanicsOpenAnatomy3D` — `document.hidden`/`IntersectionObserver`/`active`, DPR ≤1.75);
  при размонтировании — освобождение GPU-ресурсов: геометрии, материалы, текстуры, `trajectoryLine`,
  `envRT`, `pmrem`, `OrbitControls`, `renderer.dispose()` (в HQ — `disposeObject` + `dispose()`).
  Секции хаба `sim`/`anatomy`/`poses`/`video` взаимоисключающе монтируются — один WebGL-контекст.
- Цель ТЗ — стабильные ≥55–60 FPS на среднем классе и ОЗУ ≤350–400 МБ (манифест: `maxRuntimeMemMB: 400`);
  фактически измерено в отчёте только на эмуляторе: ~9 FPS на SwiftShader при полной сцене и
  59–61 FPS вне видимой области/split-режиме. Не превращай эти числа в универсальный порог и не
  выдумывай новые: замер на реальном GPU/RAM-профилирование остаётся открытым (включая HQ ~1.03M треуг.).
- Покрытие ≥85% из плана инструментом покрытия не измерялось; набор — 23 файла / 460 тестов
  (движок 11/266 + UI 12/194); последний прогон фиксирует lead в отчёте (история 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417 → 23/450 → 23/460).

## Известные ложные падения и ловушки

- **jsdom без WebGL** — это норма: тест `biomechanics-lab-hub.test.tsx` мокирует `three.WebGLRenderer`
  (бросает `WebGL unavailable in jsdom`) и ждёт `biomech-3d-fallback`; отсутствие canvas/рендера —
  не регрессия. То же с камерой/MediaPipe/Capacitor в jsdom. `biomechanics-motion-sim.test.tsx` (33)
  проверяет HQ-сцену по умолчанию + переключатель HQ/«Кинематика» (в jsdom оба деградируют в SVG-фолбэк),
  `BiomechanicsFullBody3D` и `motion-stage`/`motion-svg` без WebGL; `biomechanics-open-anatomy.test.tsx`
  в jsdom не грузит GLB — проверяет каталог/маппинг/fallback/панель + 2 файловых теста ассетов/каталога/атрибуции. В jsdom ищите `matchMedia` для
  `prefers-reduced-motion`, `(max-width: 719px)` и `IntersectionObserver` (полифилы в `src/test/setup.ts`).
- **`maxForks` без `minForks`** в vitest 1.6.1 на этом Windows-окружении падает до сбора тестов
  (`RangeError: options.minThreads and options.maxThreads must not conflict`, `Test Files no tests`,
  exit 1). Не убирай `minForks=1` из скриптов.
- **`Fatal process out of memory: Re-embedded builtins`** — нехватка памяти от параллельных
  vitest/node-процессов, а не падение теста: гоняй сьют в одиночку, для точечного вердикта —
  `npx vitest run <файлы>`.
- **Таймауты 15 с под параллельной нагрузкой** — не повод сразу поднимать лимит: проверь
  немокнутый промис/aliaс MediaPipe; асинхронные демо в UI-тесте ждут `waitFor` с `timeout: 10000`.
- **Тесты не входят в `type-check`** — сломанный импорт теста не увидит `tsgo`; запускай vitest
  (или `npm run type-check:tests`). Общий `type-check:tests` сейчас красный из-за чужих arm-WIP тестов
  (1 + 2 ошибки в `arm-variants.test.ts` и `arm-top-tier-residuals-2026-12-26.test.tsx`) — это не
  регрессия биомеханики; проверяй свои файлы точечно.
- **CPU-рендер (SwiftShader):** ~9 FPS на видимой полной сцене — свойство окружения эмулятора, не
  дефект сцены; для скриншотов/проверки логики это допустимо, для FPS-выводов — нет.

## Команды

```bash
npm run type-check                   # tsgo --noEmit; на 26.12.2026 OK (fallback: type-check:tsc)
npm run type-check:tests             # tsgo -p tsconfig.tests.json; общий красный из-за чужих arm-WIP тестов
npm run test:biomechanics            # 23 файла, 460 тестов (11 движок 266 + 12 UI 194; история 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417 → 23/450 → 23/460)
npx vitest run src/engines/biomechanics/__tests__/core.test.ts   # точечно
npm run verify:biomechanics          # Rust CLI tools/he-verify: 58 prod-файлов + HQ-валидация (GLB 128/133, каталог 147/41, атрибуция), guard/GLB/манифест
cargo test --manifest-path tools/he-verify/Cargo.toml   # 17 passed — негативные тесты guard (битые GLB/каталог/атрибуция)
npm run build:biomechanics-assets
npm run verify:apk-design            # UI/APK-правки (Rust CLI)
npm run build                        # exit 0 итерация 9 (✓ built in 8m 34s; sync-скрипты OK, PWA v1.0.3 precache 364 entries, 95235.63 KiB); прямой vite build тоже OK
node --max-old-space-size=8192 ./node_modules/vite/bin/vite.js build   # тоже OK (exit 0, precache 353); обход media-WIP снят
npx prettier --check <исходники/тесты/скрипты/навыки>   # 4 JSON в src/data/biomechanics/ (anatomy-rig-manifest.json, exercises.json, open-anatomy-catalog.json, talktofit-map.json) не форматируются/генерируемые
git diff --check
node .opencode/skills/biomechanics-motion-sim/scripts/validate-motion-spec.mjs src/data/biomechanics/motion-sim/straight-punch.spec.json   # OK: 20/DOF, 31 мышц
```

## Что вернуть в отчёте

1. Какие файлы/тесты добавлены или изменены и что именно они фиксируют.
2. Решающие строки вывода (`Test Files ... passed`, `Tests ... passed`, guard `OK: ...`,
   `build:biomechanics-assets` счётчики, скриншоты/консоль).
3. Честные ограничения: что проверено только в jsdom/на синтетике/на эмуляторе и что осталось
   на физическом устройстве; какие пороги не измерялись.
