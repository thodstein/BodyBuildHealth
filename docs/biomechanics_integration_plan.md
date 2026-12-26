# Biomechanics Integration Plan — актуальный сводный план и статус (27.12.2026, итерация 10)

Документ заменяет ранний «Этап 0 (Pre-Flight Audit)» и фиксирует **фактическое состояние** модуля
биомеханики BodyBuildHealth после волн: полное тело → видео-студия → вкладка «Позы» → HQ-анатомия
Open Anatomy 3D → чёткие линии live-камеры и burn-in → исправления по read-only ревью (итерация 6) →
guard 43 + HQ-валидация, 9 поз и экспорт (итерация 7) → сводка полного тела по 8 регионам (итерация 8) →
статическая гравитационная сводка (Н·м / Дж, de Leva 1996) с антропометрией профиля, покрытие 107 пучков
в HQ-анатомии (92 на 41 группе мышц + 15 честно без меша), 17 негативных unit-тестов Rust-guard
(`cargo test`) → живой 3D-анимация TalkToFit (MIT, офлайн: 29 клипов, 32 slug-маппинга,
плеер three.js, ошибки формы/подсветка мышц, синхрон с фазой) в 3D-симуляторе упражнений и описательные кинематические
метрики кривой (`summarizeFullBodyKinematics`: min/max/размах/фаза пика + L/R-симметрия) в «Сводке» Motion Studio,
15 файлов / 309 тестов, guard 49 prod-файлов (итерация 10).
Источники требований: ТЗ
`docs/Модуль биомеханики, пучков мышц и видеоанализа (BodyBuildHealth).md`, навыки
`.opencode/skills/biomechanics-*` + `body-map`, аудит референсов
`docs/BIOMECHANICS-REFERENCES-QUALITY-AUDIT-2026-12-25.md`.

## 0. Резюме

| Направление | Статус |
| --- | --- |
| Ядро `src/engines/biomechanics/` (29 prod TS-файлов) | Антропометрия/кинематика/ОД/мышцы/скоринг/VBT/What-If/Safe Zone/матчмейкер/Closed-Loop/store/sync/export/GLB; `full-body.ts` (35 суставов/65 DOF, 107 пучков, нормированная оценка PULL); `poses.ts` (9 поз бодибилдинга: 2 reference + 6 measure без вердикта + free; `PoseFrameSize`) |
| Каталог упражнений | 32 конфигурации (`src/data/biomechanics/exercises.json` + `public`), генератор `scripts/build-biomechanics-exercises.mjs` |
| Полное тело (движок) | 35 суставов/8 регионов/107 пучков (34 existing + 73 proposed) в `src/data/biomechanics/full-body-{joints,muscles}.json`; `full-body.ts` — детерминированная кинематика + нормированная оценка 0..1 (не Ньютоны); физическое ядро ОД — 7 legacy-суставов/34 пучка; сводки: `summarizeFullBodyFrame` (8 регионов, итерация 8) и `summarizeFullBodyGravity` (итерация 9: 12 суставов, статический момент силы тяжести дистальных сегментов Н·м + ЦМ путь/размах/ΔE Дж, de Leva 1996, сагиттальная проекция; без инерции/GRF/внешней нагрузки — не «момент в суставе») |
| 3D-риг (кинематика/упражнения) | `public/models/anatomy_athlete.glb` 2.44 МБ: 109 sub-mesh, 35 костей, 107 `muscle_*`, 109 PBR-материалов, 0 primitive; `equipment_atlas.glb` 0.04 МБ; манифест 35/107 |
| **HQ-анатомия (новый основной визуал)** | `public/models/open-anatomy-male.glb` (7 614 076 Б, 128 мешей) / `open-anatomy-female.glb` (8 134 732 Б, 133 меша; у female +5 женских органов): 147 структур, 7 систем, 128 (male) / 133 (female) мешей, 41 группа мышц, ~1.03 млн треугольников, glTF2 + `EXT_meshopt_compression`/`KHR_mesh_quantization`; BodyParts3D (DBCLS)/HuBMAP/MakeHuman, open-anatomy-3d CC BY 4.0 (атрибуция в UI и `public/models/OPEN_ANATOMY_ATTRIBUTION.md`); GLB, каталог и атрибуция проверяются guard и 2 файловыми тестами `biomechanics-open-anatomy.test.tsx` |
| UI «Биомеханика-лаборатория» | **7 секций**: `sim` (Motion Studio: HQ-анатомия по умолчанию / «Кинематика» — риггированный 3D; и режим «Упражнение · 3D-симулятор»), `video` (CV-видео-студия), `poses` (Позы · бодибилдинг), `anatomy` (Анатомия · 3D), `diary`, `optimize`, `match` |
| Motion Studio | 5 табов (`Сводка/Пучки/Суставы/Кривые/Методика`), 3D-HQ сцена (Heatmap групп мышц из `FullBodyFrame`, выбор пучка/мышцы, слои, 3 ракурса/зум/Fit, ЦМ/сетка/метки), инспектор, SVG-график, комбобокс кривых без `<select>`, таймлайн 0–100%, Play/Pause/скорость/6 фаз, reduced-motion, дисклеймер; значение/бар `tensionNorm` окрашены по `tensionNorm` (итерация 6); в «Сводке» — `motion-region-summary` (8 регионов, итерация 8) и `motion-gravity-summary` (12 суставов Н·м / ΔE Дж, итерация 9; проп `anthropometry` из LabHub — профиль 175 см / 70 кг по умолчанию); карточка `motion-kinematics-summary` (min/max/размах/фаза пика + L/R-симметрия по кривой, итерация 10); в jsdom/без WebGL — честный SVG-фолбэк |
| Видео-студия | Сцена (видео/синтетика + скелет/гриф/HUD), таймлайн (кадры/дефекты/повторы/Play-Pause), инспектор 5 табов (`Оценка/Дефекты/Метрики/3D Split-Screen/Данные`), демо-треки, ручные правки, экспорт CSV/JSON/SVG/PDF/PNG/burn-in, Side+Front, Live VBT; **чёткий оверлей** `BiomechanicsVideoOverlay.ts` (14 пар, 2 слоя, cyan/amber, капсулы углов) и burn-in 960×540 30 FPS с оверлеем; при `active=false` анализ файла/второй проекции и burn-in отменяются (`AbortController`, поздние промисы игнорируются, objectURL сохраняются), Split-Screen 3D монтируется только на табе `scene3d`, `jumpToDefect` учитывает `frames[0].tMs` (итерация 6) |
| **3D-анимация TalkToFit (итерация 10)** | Живой риггированный 3D-визуал упражнения (MIT, офлайн): `src/engines/biomechanics/talktofit-player/` (asset/paint/skin/index, three.js) + `BiomechanicsTalkToFit3D.tsx/.css` + переключатель источника 3D `biomech-3d-source-own|talktofit` в `sim → Упражнение` (один WebGL-контекст); 29 клипов (`male`) / 2 рига / скин / 33 оборудования = 104 файла / 15.03 MiB в `assets-src/biomechanics/talktofit/` → `scripts/build-biomechanics-talktofit.mjs` → `public/biomechanics/talktofit/` (gitignored, `manifest.json`, `SHA256SUMS`, `LICENSE`, `PROVENANCE.md`, `FORMAT.md`) + `src/data/biomechanics/talktofit-map.json`; 32 slug-маппинга (24 exact + 8 close); ошибки формы (`compare`), подсветка мышц (`select`), кадр синхронно с фазой, честные подписи «не эталон техники и не диагноз»/«близкий паттерн»; fallback без WebGL (`unsupported`) и при ошибке загрузки (`error`, кнопка «Повторить», без подмены «WebGL недоступен»), честное сообщение для slug без маппинга; `active=false` не грузит ассеты; PWA runtime-cache `biomechanics-talktofit` (выше общего `images`) |
| Вкладка «Позы» | Русский UI: фото/камера/демо; MediaPipe 33 точки (`detectForVideo` для кадров + fallback `detect`); **9 поз** (`POSE_IDS`): 2 reference — «Двойной бицепс спереди» и «Двойной бицепс сзади» (ориентиры прототипа: локоть 60–110°, плечо ≥140°; симметрия ≤15° — явно помеченная эвристика, warn; у заднего ракурса пороги **явно помечены как перенесённые с переднего**, не судейская оценка), 6 поз-измерений без вердикта (`side_chest` «Боковая грудь», `triceps_side` «Трицепс сбоку», `lat_spread_front` «Широчайшие спереди», `lat_spread_back` «Широчайшие сзади», `abs_thigh` «Пресс и бедро», `most_muscular` «Самая мускулистая» — `verdict: 'neutral'`, `criteria: []`, углы/симметрия L/R, Δ>15° — эвристическое предупреждение, без выдуманных порогов, подпись «Ориентиры не калиброваны; только измерения, без оценки»), «Свободная поза»; дисклеймер «не судейская оценка и не медицинская диагностика»; подсказки ракурса `PoseDefinition.viewHintRu`/`poseViewHintRu(poseId)` (спереди/сзади/сбоку/произвольный — в no_person tips, статусах, пустой сцене, «Как снять кадр»); экспорт результата JSON/CSV (`bp-export-json`/`bp-export-csv`, фиксированные имена `biomech-pose-result.json/.csv`, без сети; в APK — `saveTextFileApk`, на web — `Blob` + `<a download>` + отложенный `revokeObjectURL` через `setTimeout(..., 0)`, BOM/RFC-4180/CRLF, честные статусы ошибок); аспект-коррекция углов (`PoseFrameSize`, дефолт 1:1) и защита запуска камеры от гонок (`cameraStartingRef`/`cameraSessionRef`/`activeRef`), честные подсказки при `valueDeg === null` (итерации 6–7 + полировка P3) |
| Вкладка «Анатомия» | Пол M/F, слои Кожа/Скелет/Мышцы/Органы/Сосуды/Нервы (по умолчанию кожа/скелет/мышцы), русский список 41 мышцы, выбор в списке/по 3D, карточка, атрибуция; `BiomechanicsAnatomyPanel`; ЦМ через `comToOpenAnatomyPosition` (`open = (−z, y, x)`, без зеркалирования), `shoulder: []` (не смешивается с дельтовидными), русские категории (`anatomyCategoryRu`), `chooseSex` без setState в updater, сброс `readyInfo`/`unavailableReason`, `key={sex}`, «статичная поза», pan сохраняется (`resetDir` сбрасывает target только при смене ракурса/Fit) — итерация 6; итерация 9 — покрытие 107 пучков: `OPEN_ANATOMY_BUNDLE_COVERAGE` 92/15 (4 группы без меша: deep_hip_rotators, hip, mastication, shoulder), «Пучки движка (N)» в карточке (`anatomy-selected-bundles`) и строка `anatomy-bundle-coverage`; lookup-функции защищены от prototype-ключей |
| Тесты | **15 файлов / 309 тестов** (`npm run test:biomechanics`): движок 8 файлов / 174 (core 17, engine 24, cv 15, extras 8, review-fixes 20, full-body 37, full-body-rig 4, poses 49) + UI 7 файлов / 135 (lab-hub 12, motion-sim 24, video-studio 24, poses-panel 46, open-anatomy 15, talktofit 7, talktofit-player 7); история: 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 (до полировки P3 итерации 7 было 243/147/96: poses 37, poses-panel 33) |
| Guard | `npm run verify:biomechanics` (Rust `tools/he-verify`): 0 Python, **49 prod-файла** без `Math.random`/TODO/FIXME/NotImplementedError (33 TS движка (вкл. 4 файла `talktofit-player/`) включая `index.ts`/`poses.ts` + 10 `Biomechanics*.tsx` + `BiomechanicsVideoOverlay.ts` + `src/data/biomechanics/open-anatomy-map.ts` + `thermal-native.ts` + 3 build-скрипта), 32 упражнения, ≥107 пучков, ≥35 костей, ≥107 `muscle_*`, ≥35 суставов скина, 109 PBR-материалов, 0 primitive, `equip_barbell`; **заголовок GLB (полировка P3):** `buf.len() >= 20` вместо 12 (без паники на усечённом файле) + тип JSON-чанка `0x4E4F534A` (`JSON`) в обеих GLB-секциях (legacy и HQ; состав/вывод guard не менялись — 49 prod + HQ); HQ-валидация: `open-anatomy-male/female.glb` (существуют, ≤35 МБ, glTF 2.0, JSON-чанк, `meshes ≥120` — фактически 128/133, `extensionsUsed` содержит `EXT_meshopt_compression` и `KHR_mesh_quantization`), `open-anatomy-catalog.json` (≥147, `system=="muscles"` ≥41, непустые уникальные `key`), `OPEN_ANATOMY_ATTRIBUTION.md` (CC BY 4.0, BodyParts3D, MakeHuman); **итерация 9:** `cargo test --manifest-path tools/he-verify/Cargo.toml` → 17 unit-тестов (негативные: усечённый GLB без паники, magic/тип чанка, JSON, <120 мешей, нет расширений, нет файла; каталог: дубли/пустые key, <147/<41, не массив, битый JSON; атрибуция; happy-path), temp-каталоги `TempRoot` с Drop-уборкой |
| Типизация | `npm run type-check` = `tsgo --noEmit` — зелёный; `npm run type-check:tests` (`tsgo -p tsconfig.tests.json`) — наши биомеха-файлы чистые, общий прогон exit 1 из-за чужих arm-WIP тестов (`arm-variants.test.ts`, `arm-top-tier-residuals-2026-12-26.test.tsx`) |
| Ревью и прогон после итерации 7 | read-only reviewer (итерация 6): **P0 нет**, 2 P1 + 2 P2 + P3 — все P1/P2 и существенные P3 исправлены; независимый verifier: PASS по коду/тестам/guard/Vite build при первичной волне, расхождения доков исправлены. Итерация 7: независимый verifier — **PASS** по всем 10 пунктам на состоянии 243; read-only reviewer — **Ship** (P0–P2 чисто; P3 исправлены в полировке: подсказки ракурса, APK-share/отложенный revoke, паника legacy-GLB `buf >= 20`/JSON-чанк; P3-пробел — негативные автотесты guard; закрыто в итерации 9: 17 `cargo test`). После полировки P3 (на тот момент; сейчас 15 файлов / 309 тестов): `test:biomechanics` 273 passed, `type-check` exit 0, `verify:biomechanics` OK (49 prod + HQ-валидация), `verify:apk-design` OK, `npx prettier --check` OK, `npm run build` exit 0 (`✓ built in 3m 11s`, PWA v1.0.3 precache 353 entries, 94618.85 KiB); `type-check:tests` — только чужие arm-ошибки |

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
| Полное тело/позы | `full-body.ts` (`FULL_BODY_*`, `evaluateFullBodyCurve`, `validateFullBodyMotionSpec`, `simulateFullBodyMotion/Curve`), `poses.ts` (`BodybuildingPoseId` — 9 поз: `POSE_IDS` = 2 reference (`double_biceps_front`, `double_biceps_back` — пороги прототипа, у заднего ракурса явно помечены как перенесённые с переднего) + 6 measure (`side_chest`, `triceps_side`, `lat_spread_front`, `lat_spread_back`, `abs_thigh`, `most_muscular` — `neutral`, `criteria: []`, Δ>15° только предупреждение) + `free`; `PoseFrameSize` — аспект-коррекция углов по `{width,height}`/`{aspect}`, дефолт 1:1; `PoseDefinition.viewHintRu` + `poseViewHintRu(poseId)` — ракурс выбранной позы в `emptyResult`/no_person tips/панели; `angleDeg`, `evaluateBodybuildingPose`, `POSE_DEFINITIONS`, `BODYBUILDING_POSES_SOURCE_NOTE`) |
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
| `BiomechanicsPosesPanel.tsx` + `.css` | Вкладка «Позы · бодибилдинг»: 9 кнопок `bp-pose-<id>`; фото/камера/демо; сцена canvas+SVG-скелет+подписи углов; инспектор (поза, вердикт, критерии `bp-criteria` для reference / `bp-measure-note` для measure, таблица углов — у measure включая колени/ТБС, подсказки); подсказки ракурса `poseViewHintRu(poseId)` в статусах `no_person`/ошибки детекции, пустой сцене и «Как снять кадр» — под выбранную позу; карточка экспорта `bp-export` с `bp-export-json`/`bp-export-csv` (disabled без результата): фиксированные имена `biomech-pose-result.json/.csv` (без `Date.now`), в APK (`isNativeApp()`) — `saveTextFileApk` (Документы + системный Share, статусы «передан/сохранён (APK)»/ошибка), на web — `Blob` + `URL.createObjectURL` + `<a download>` + удаление ссылки + отложенный `revokeObjectURL` через `setTimeout(..., 0)` (не синхронно), статус «Скачивание … начато локально» / честная ошибка Blob/object URL, JSON с `poseId`/`poseLabelRu`/`personFound`/`visibilityOk`/`verdict`/`headlineRu`/`summaryRu`/`angles`/`symmetry`/`criteria`/`warningsRu`/`tipsRu`/`sourceNoteRu`/`disclaimerRu`/`disclaimerSubRu`, CSV — BOM `\uFEFF` + RFC-4180 + кириллица + CRLF; русский UI; аспект-коррекция по реальным `videoWidth/Height` и `naturalWidth/Height`; защита запуска камеры от гонок (`cameraStartingRef`/`cameraSessionRef`/`activeRef`), честные подсказки при `valueDeg === null` |
| `BiomechanicsVideoPanel.tsx` + `BiomechanicsVideoStage.tsx` + `BiomechanicsVideoStudio.css` | Видео-студия: сцена, таймлайн, инспектор 5 табов, демо, ручные правки, экспорт/burn-in, Side+Front, Live VBT; при `active=false` отмена анализа файла/второй проекции и burn-in (`abortRef`/`frontAbortRef`/`burnAbortRef`, поздние промисы игнорируются, objectURL сохраняются); `jumpToDefect` с `frames[0].tMs` и подписью «+{мс} мс от начала разбора»; очистка `AudioContext`/`srcObject` при отказе live-камеры; сброс `input.value`; защита гонки burn-in |
| `BiomechanicsVideoOverlay.ts` | Чистый рендер оверлея: `drawPoseOverlay` (14 пар, 2 слоя, lineWidth 4–6 px, cyan `#38bdf8`/amber `#f5b942`, тёмные капсулы углов, ось/гриф/траектория/пол/статус, заглушка без позы), `computeOverlayAngles`, `containFitRect`; live-canvas 960×540; burn-in 960×540 30 FPS |
| `Biomechanics3DView.tsx` | 3D-симулятор 32 упражнений (PBR/слои/Heatmap/raycast/силы/GRF/Ghost/камеры), HUD/`selectedBundleId`, blueprint-fallback |
| `BiomechanicsVideoPanel.tsx` | Split-Screen 3D через `Biomechanics3DView` — монтируется только на активном табе `scene3d` секции `video` (итерация 6) |

### 2.3 Данные и ассеты

- `src/data/biomechanics/`: `exercises.json` (32), `full-body-joints.json` (35/65 DOF), `full-body-muscles.json`
  (107), `anatomy-rig-manifest.json`, `motion-sim/straight-punch.spec.json`, `open-anatomy-catalog.json` (147;
  guard/тест проверяют ≥147, `system=="muscles"` ≥41, непустые уникальные `key`), `open-anatomy-map.ts` (русские
  подписи/категории (`ANATOMY_CATEGORY_LABELS_RU`, `anatomyCategoryRu`), маппинг групп с `shoulder: []`, ЦМ
  `comToOpenAnatomyPosition`, хелперы активации и выбора; входит в 49 prod-файла guard).
- `public/models/`: `anatomy_athlete.glb` 2.44 МБ, `equipment_atlas.glb` 0.04 МБ,
  `open-anatomy-male.glb` 7.61 МБ (128 мешей), `open-anatomy-female.glb` 8.13 МБ (133 меша),
  `OPEN_ANATOMY_ATTRIBUTION.md`; HQ GLB/атрибуция проверяются guard и 2 файловыми тестами
  `biomechanics-open-anatomy.test.tsx`.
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
  (`PoseFrameSize`, панель передаёт `videoWidth/Height`/`naturalWidth/Height`); 9 поз (2 reference + 6 measure
  `neutral` без порогов + free), подсказки ракурса выбранной позы (`viewHintRu`/`poseViewHintRu`), экспорт
  JSON/CSV без сети (фиксированные имена; в APK — `saveTextFileApk`, на web — `Blob` + `<a download>` +
  отложенный `revokeObjectURL` через `setTimeout(..., 0)`; честные статусы ошибок); фото не покидает устройство.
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
| §9 План/приёмка | 15 тест-файлов/309 тестов, guard 49 prod-файла + HQ-валидация (GLB/каталог/атрибуция; `buf >= 20` + JSON-чанк `0x4E4F534A`) + 17 unit-тестов `cargo test`, валидатор спек, tsgo main, `npm run build`/Vite build, визуальный QA 390×844/1440×900 (итерации 4–5, 7, 9 + реальный MP4), Android-эмулятор (WebView CDP, итерация 9), read-only ревью + итерации 6–7 (полировка P3) | `type-check:tests` — 3 чужие ошибки в arm-тестах (не наши файлы); `npm run build` exit 0 (итерация 9: `✓ built in 6m 45s` / 7m 44s, PWA v1.0.3 precache 364 entries, 95098.33 KiB; итерация 7: 3m 11s, 353 entries, 94618.85 KiB); QA итерации 9: `biomech-wave9-qa` (exit 0 / `QA_ISSUES=[]`), `biomech-wave7-qa` — exit 0 / `QA_ISSUES=[]`; `biomech-realvideo-qa` — реальный MP4 VFR + burn-in webm 143 КБ (до полировки P3; код видео не менялся); P3-пробел закрыт в итерации 9 (17 тестов `cargo test`); физический Android/камера/60 FPS не проверялись (эмулятор: WebView DOM/CDP + PSS 164 569 КБ); 4 JSON в `src/data/biomechanics/` не форматируются Prettier (генерируемые/каталожные) |
| Реф. «Позы» (25–27.12) | Вкладка «Позы»: MediaPipe Pose; 9 поз — 2 reference («Двойной бицепс спереди» и «Двойной бицепс сзади»: 60–110°/≥140° — ориентиры прототипа, у заднего ракурса явно помечены как перенесённые с переднего; симметрия ≤15° — помеченная эвристика), 6 measure без вердикта (`neutral`, `criteria: []`, Δ>15° только предупреждение, без выдуманных порогов), «Свободная поза», демо-кадр, русский UI, дисклеймер; подсказки ракурса `viewHintRu`/`poseViewHintRu`; экспорт результата JSON/CSV (фиксированные имена, BOM/RFC-4180/CRLF; в APK — `saveTextFileApk`, на web — `Blob` + отложенный `revokeObjectURL`); аспект-коррекция углов (`PoseFrameSize`), защита запуска камеры от гонок (итерация 6) | Ориентиры measure-поз не калиброваны; `double_biceps_back` использует пороги прототипа с переднего ракурса (не судейская оценка); 2D-точки чувствительны к ракурсу; не судейская оценка и не меддиагностика |
| Аудит референсов | `docs/BIOMECHANICS-REFERENCES-QUALITY-AUDIT-2026-12-25.md`: DeekWeb — Dart HTTP-клиент (не видео); BODYBUILDING-POSES-DETECTION — прототип (double biceps); workout-free отклонён | Если пользователь имел в виду другой репозиторий вместо DeekWeb — нужна корректная ссылка |

## 5. Остаточный план (не сделано)

### Закрыто в итерации 6 (26.12.2026)
- **P1 «Позы»:** аспект-коррекция углов (`PoseFrameSize` — 3-й опциональный аргумент `evaluateBodybuildingPose`/`angleDeg`, `{width,height}` | `{aspect}`, дефолт 1:1; панель передаёт реальные `videoWidth/Height`/`naturalWidth/Height`) и гонка запуска камеры (`cameraStartingRef`/`cameraSessionRef`/`activeRef`); честные подсказки при `valueDeg === null`.
- **P2 «Видео-студия»:** отмена анализа файла/второй проекции и burn-in при `active=false` (`abortRef`/`frontAbortRef`/`burnAbortRef`, сброс `busy/progress/status`, поздние промисы игнорируются, objectURL сохраняются); ленивый Split-Screen 3D (только `activeTab === 'scene3d'`); `jumpToDefect` с `frames[0].tMs` и подписью «+{мс} мс от начала разбора»; очистка `AudioContext`/`srcObject` при отказе live-камеры; сброс `input.value`; защита гонки burn-in.
- **P3 Open Anatomy / «Анатомия»:** ЦМ через `comToOpenAnatomyPosition` (`open = (−z, y, x)`, без зеркалирования); `shoulder: []` (не смешивается с `deltoids`); `ANATOMY_CATEGORY_LABELS_RU`/`anatomyCategoryRu()`; `chooseSex` без setState в updater, сброс `readyInfo`/`unavailableReason`, `key={sex}`, чип «статичная поза», честный fallback-текст; pan сохраняется (target сбрасывается только при смене ракурса/Fit, `resetDir`).
- **P3 Motion Studio / Hub:** окраска значения/бара `tensionNorm` по `tensionNorm`; таймер фазы только при `section === 'sim'`; `changeSimMode` сбрасывает `immersive` и вызывает `exitNativeFullscreen()`; 2-фото скан — `loadImageWithTimeout` 10 с + `AbortSignal` + `mountedRef`/`photoScanSeqRef` + очистка objectURL; `runWhatIf` чистит таймер; file-input сбрасывает `value`.
- Синхронизированы устаревшие тезисы (`BIOMECHANICS-AGENT-SKILLS-MAP` §6, аудит референсов, комментарии MotionSim/FullBody3D); guard-состав (41 файл на итерацию 6; с итерации 7 — 43) и внешние блокеры сохранены.

### Закрыто в итерации 7 (26.12.2026)
- **Guard 49 prod-файла + HQ-валидация:** в фильтр добавлены `BiomechanicsVideoOverlay.ts` и `src/data/biomechanics/open-anatomy-map.ts` (запрещённых паттернов нет); состав — 33 TS движка (вкл. `poses.ts`/`index.ts` и 4 файла `talktofit-player/`) + 10 `Biomechanics*.tsx` + `BiomechanicsVideoOverlay.ts` + `open-anatomy-map.ts` + `thermal-native.ts` + 3 build-скрипта. Guard проверяет `open-anatomy-male/female.glb` (≤35 МБ, glTF 2.0, JSON-чанк, `meshes ≥120` — 128/133, `extensionsUsed`: `EXT_meshopt_compression`, `KHR_mesh_quantization`), `open-anatomy-catalog.json` (≥147, `muscles` ≥41, непустые уникальные `key`), `OPEN_ANATOMY_ATTRIBUTION.md` (CC BY 4.0, BodyParts3D, MakeHuman).
- **«Позы»:** 9 поз (`BodybuildingPoseId`): 2 reference (`double_biceps_front`, `double_biceps_back` — пороги перенесены с переднего ракурса с явной пометкой), 6 measure (`side_chest`, `triceps_side`, `lat_spread_front`, `lat_spread_back`, `abs_thigh`, `most_muscular` — `neutral`, `criteria: []`, Δ>15° предупреждение, без порогов), `free`; UI `bp-pose-<id>`, `bp-measure-note`/`bp-criteria`, колени/ТБС в таблице measure; экспорт `bp-export` → `bp-export-json`/`bp-export-csv` (фиксированные имена `biomech-pose-result.json/.csv`, JSON-поля с дисклеймерами, CSV BOM `\uFEFF` + RFC-4180). Детали экспорта/подсказок ракурса — в полировке P3 ниже.
- **Файловые тесты HQ:** `biomechanics-open-anatomy.test.tsx` — 10 тестов (на тот момент; сейчас 15) (+2 файловых: GLB 128/133/Meshopt/≤35 МБ; каталог 147/41/уникальные ключи/атрибуция CC BY 4.0).
- **Счётчики и прогоны (после полировки P3; на тот момент 13 файлов / 273 теста — сейчас 309, см. итерации 8–10):** 13 файлов (движок 8/162: poses 49; UI 5/111: poses-panel 46, open-anatomy 10); `test:biomechanics` 273 passed, `type-check` exit 0, `verify:biomechanics` OK (49 prod + HQ), `verify:apk-design` OK, Prettier OK, `npm run build` exit 0 (`✓ built in 3m 11s`, PWA v1.0.3 precache 353 entries, 94618.85 KiB); `type-check:tests` — только чужие arm-ошибки. До полировки P3 было 243/147/96 (poses 37, poses-panel 33), `build` 2m 19s / 94659.86 KiB.

### Закрыто в полировке P3 итерации 7 (26.12.2026, после reviewer/verifier)
- **Подсказки ракурса «Поз»:** `PoseDefinition.viewHintRu` + `poseViewHintRu(poseId)` — `double_biceps_front`/`lat_spread_front`/`abs_thigh`/`most_muscular` — спереди (abs/most — допустим произвольный), `double_biceps_back`/`lat_spread_back` — сзади, `side_chest`/`triceps_side` — сбоку, `free` — произвольный; `emptyResult`/no_person tips, статусы панели (no_person/ошибка детекции), пустая сцена и «Как снять кадр» используют ракурс выбранной позы (а не всегда «спереди»).
- **Экспорт «Поз» JSON/CSV:** native (`isNativeApp()`) — `saveTextFileApk(filename, text, mime)` (APK-сохранение/шеринг; статусы «Файл … передан/сохранён (APK)» / честная ошибка); web — `Blob` + `URL.createObjectURL` + `<a download>` + удаление ссылки + `URL.revokeObjectURL` отложен через `setTimeout(..., 0)` (не синхронно), статус «Скачивание … начато локально», ошибки Blob/object URL — честный статус без падения; сеть не используется, имена `biomech-pose-result.json/.csv` фиксированные. Тесты: native JSON/CSV (имя/MIME/кириллица/BOM/CRLF, отказ/исключение), web — отложенный revoke + прежние BOM/RFC-4180/ошибка `createObjectURL`, подсказки ракурсов no_person/how-to/пустая сцена для front/back/side/free/measure.
- **Rust-guard (состав/вывод не менялись с итерации 7; сейчас 49 prod + HQ):** legacy-GLB проверяется `buf.len() >= 20` (было 12 — паника на усечённом файле) и тип JSON-чанка `0x4E4F534A` (`JSON`) в обеих GLB-секциях (legacy и HQ); вывод OK прежний (`… open-anatomy.glb 128/133 мешей / 147 структур / 41 группа мышц (CC BY 4.0) OK`).
- **Ревью/верификация:** независимый verifier — PASS по всем 10 пунктам на состоянии 243; после полировки lead перепрогнал `test:biomechanics` 273 passed (на тот момент), `type-check` exit 0, `verify:biomechanics` OK, Prettier OK; `type-check:tests` — только 3 чужие arm-WIP ошибки. Read-only reviewer — **Ship**: P0–P2 чисто; P3 (1)–(3) исправлены, (4) отсутствие автотестов на негативные кейсы guard — закрыто в итерации 9 (17 unit-тестов `cargo test`).
- **Сборка/QA после полировки:** `npm run build` exit 0 (`✓ built in 3m 11s`, `PWA v1.0.3 generateSW precache 353 entries (94618.85 KiB)`); расширенный `biomech-wave7-qa` перезапущен на этой сборке — exit 0, `QA_ISSUES=[]`; `biomech-realvideo-qa` (VFR, burn-in webm 143 КБ) выполнялся до полировки P3 — код видео не менялся.
- **Итерация 8 (26.12.2026) — сводка полного тела по регионам:** `summarizeFullBodyFrame(frame)` в `full-body.ts` (8 регионов, `activeCount`/`meanActivationNorm`/`maxActivationNorm`/`topBundleId`, top-5 пучков, санитизация/округление 0..1, `'other'` для неизвестных, детерминизм) + блок `motion-region-summary` в «Сводке» Motion Studio (таблица регионов, топ-5, пометка «модельная нормированная оценка 0..1, не Ньютоны и не диагноз»). Тесты на тот момент: `full-body.test.ts` 25, `biomechanics-motion-sim.test.tsx` 20; всего было **13 файлов / 273 теста** (движок 8/162, UI 5/111); `npm run test:biomechanics` 273 passed, `type-check` exit 0, `verify:biomechanics` OK (49 prod + HQ), `verify:apk-design` OK, Prettier OK, `npm run build` exit 0 (`2m 22s`, PWA 364 entries, 95084.40 KiB).

### Закрыто в итерации 9 (26.12.2026)
- **Статическая гравитационная сводка полного тела (`full-body.ts`):** `summarizeFullBodyGravity(frames, anthropometry)` → `FullBodyGravitySummary` (`comPathM`, `comVerticalRangeM`, `potentialEnergyRangeJ = m·g·Δh`, `comPeakPhasePct`, `bodyMassKg`, 12 суставов `SHOULDER/ELBOW/WRIST/HIP/KNEE/ANKLE × LEFT/RIGHT` с `maxAbsMomentNm`, `peakPhasePct`, `peakComOffsetXM`, `distalMassKg`, `noteRu`). Физика честная: массы и ЦМ сегментов de Leva 1996 (через `normalizedBodyFractions`/`segmentMassKg`), `g = 9.80665 м/с²`, `M = Σ m·g·(x_com − x_joint)` — только сила тяжести дистальных сегментов тела, без инерции, внешнего отягощения и активных мышц; Ньютоны/Дж, но не «момент в суставе» и не диагноз. Битые кадры/NaN пропускаются, детерминизм, без мутации входа. Тесты `full-body.test.ts` 25 → 32 (+7).
- **Motion Studio «Сводка» + антропометрия профиля:** карточка `motion-gravity-summary` (ЦМ: путь/размах/ΔE/масса; таблица 12 суставов `motion-gravity-table`; пояснение `motion-gravity-note`); `BiomechanicsMotionSim` получил проп `anthropometry?: Partial<Anthropometry>` (нормализуется один раз; `LabHub` передаёт `anthropometry` профиля — 175 см / 70 кг по умолчанию, а не игнорируемые 178/80). Тесты `biomechanics-motion-sim.test.tsx` 20 → 22 (+2).
- **HQ-анатомия: покрытие 107 пучков движка:** `open-anatomy-map.ts` — `bundleIdsForGroupId`, `bundleIdsForAnatomyKey`, `OPEN_ANATOMY_BUNDLE_COVERAGE` (107 пучков: **92 mapped** на 41 группу мышц, **15 unmapped** в 4 группах без отдельного меша — `deep_hip_rotators` 5, `hip` 6, `mastication` 2, `shoulder` 2; считается из данных). Вкладка «Анатомия»: в карточке мышцы — список «Пучки движка (N)» (`anatomy-selected-bundles`), в футере — строка покрытия `anatomy-bundle-coverage` (без внешних URL и интерактива). Тесты `biomechanics-open-anatomy.test.tsx` 10 → 15 (+5).
- **Rust-guard: негативные unit-тесты (закрыт P3-пробел):** `tools/he-verify/src/biomechanics.rs` — выделены `glb_header_ok`, `check_hq_glb`, `check_hq_catalog`, `check_hq_attribution` (вывод `verify:biomechanics` не изменился: 49 prod + HQ 128/133 / 147 / 41); `#[cfg(test)] mod tests` — **17 тестов** (усечённый 8/19-байтный GLB без паники, неверный magic/тип JSON-чанка, битый JSON, 119 мешей, отсутствие `EXT_meshopt_compression`/`KHR_mesh_quantization`, отсутствующий GLB; каталог: дубли/пустые key, <147, muscles <41, не массив, битый JSON; атрибуция: нет файла, нет `CC BY 4.0`/`BodyParts3D`/`MakeHuman`; happy-path). `cargo test --manifest-path tools/he-verify/Cargo.toml` → `17 passed`.
- **Итоги итерации 9:** **13 файлов / 287 тестов** (движок 8/169: full-body 32; UI 5/118: motion-sim 22, open-anatomy 15); `npm run test:biomechanics` 287 passed, `type-check` exit 0, `verify:biomechanics` OK, `verify:apk-design` OK, Prettier OK, `cargo test` 17 passed; `npm run build` и браузерный QA — см. §6. (Итерация 10: до ревью-фикса — 14 файлов / 301 тест, после — 15/309.)

### Закрыто в итерации 10 (27.12.2026)
- **3D-анимация TalkToFit (живой риггированный 3D-визуал упражнения, MIT, офлайн):** проверен репозиторий `cihataykas/talktofit-3d-exercises` (680 упражнений в 3D на мужском/женском теле, движения описаны кодом по ключевым позам, web-плеер на three.js, `data/`+`motions/`, MIT; gym-* меши — gym3d MIT, их текст лицензии лежит рядом с файлами). В биомеханику интегрирован оригинальный плеер: `src/engines/biomechanics/talktofit-player/` (`asset.ts`, `paint.ts`, `skin.ts`, `index.ts`; MIT-заголовок, `OrbitControls` через `three/examples/jsm`, `ExercisePlayer` грузится динамическим `import()` только при выборе 3D-анимации). Отобраны 29 клипов (`male`, 5.30 МБ) под все 32 упражнения каталога биомеханики (24 `exact` + 8 `close`: `dumbbell-push-press`, `barbell-incline-bench-press`, `cable-low-single-arm-lateral-raise`, `barbell-bench-press` для paused/board, `power-clean-no-overhead-press`, `hang-clean`, `barbell-squat` для low-bar), 2 рига (2.35 МБ), скин `male.jpg` (0.72 МБ), 33 единицы оборудования (6.65 МБ; `gym3d-LICENSE.txt` рядом), итого 104 файла / 15.03 MiB: `assets-src/biomechanics/talktofit/` → `scripts/build-biomechanics-talktofit.mjs` → `public/biomechanics/talktofit/` (gitignored; `manifest.json` + `SHA256SUMS` + `LICENSE`/`PROVENANCE.md`/`FORMAT.md`) + `src/data/biomechanics/talktofit-map.json`. Скрипт добавлен в `npm run build`, `vercel-build`, `build:biomechanics-assets`; PWA runtime-caching `biomechanics-talktofit` (CacheFirst, 160 записей).
- **UI 3D-анимации (`BiomechanicsTalkToFit3D.tsx/.css`, lazy-чанк):** в `sim → Упражнение · 3D-симулятор` переключатель источника `biomech-3d-source-own` ↔ `biomech-3d-source-talktofit` (один WebGL-контекст: второй вид размонтируется). Панель: canvas `talktofit-canvas`, кадр синхронно с фазой (`phasePct` 0..100% → `seek`), `talktofit-frame-label`, кнопки «Правильная форма»/«Ошибка: …» (`compare` из клипа), подсветка мышц с долями (`load` + `select`), `talktofit-match-note` (точное/близкий паттерн честно), атрибуция `talktofit-attribution` (TalkToFit + gym3d, MIT, «не эталон техники и не диагноз»), fallback без WebGL и `talktofit-unavailable` для slug без маппинга; CSS scoped `.bm-tf-*` на токенах с fallback, цели ≥44px, `prefers-reduced-motion`.
- **Кинематические метрики кривой (`full-body.ts` + Motion Studio):** `summarizeFullBodyKinematics(frames)` → `FullBodyKinematicsSummary` (`joints[]`: `minDeg`/`maxDeg`/`rangeDeg`/`peakPhasePct`/`frameCount` по объявленным `specified:true` парам joint+dof+side; `symmetry[]`: `pairedFrames`/`meanAbsDiffDeg`/`maxAbsDiffDeg` для LEFT+RIGHT на совпадающих фазах; `jointDofCount`/`frameCount`/`noteRu` «не нормы/не оценка техники/не диагноз»); карточка `motion-kinematics-summary` в «Сводке» Motion Studio (таблица `motion-kinematics-table`, `motion-kin-range-*`, `motion-sym-row-*`, `motion-kinematics-note`/`hint`), всё описательно и неинтерактивно.
- **Тесты:** `full-body.test.ts` 32 → 36 (+4), `biomechanics-motion-sim.test.tsx` 22 → 24 (+2), новый `biomechanics-talktofit.test.tsx` (7: карта/ассеты/хеши/лицензии/копия плеера/UI fallback/близкое соответствие/unavailable), `biomechanics-lab-hub.test.tsx` 11 → 12 (переключатель источника 3D).
- **Итоги итерации 10:** **15 файлов / 309 тестов** (движок 8/174: full-body 37; UI 7/135: lab-hub 12, motion-sim 24, video-studio 24, poses-panel 46, open-anatomy 15, talktofit 7, talktofit-player 7); guard — **49 prod-файлов** (+4 плеера TalkToFit, `BiomechanicsTalkToFit3D.tsx`, `scripts/build-biomechanics-talktofit.mjs`); `type-check` 0, `verify:biomechanics` OK (49 prod + HQ), `verify:apk-design` OK, `cargo test` 17 passed; `npm run build` exit 0 (`✓ built in 7m 25s`, PWA 366 entries, 95853.81 KiB), `biomech-wave10-qa` — exit 0, `QA_ISSUES=[]` (см. §6).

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
  - **Итог после правок:** **15 файлов / 309 тестов** (движок 8/174: full-body 37; UI 7/135: lab-hub 12, motion-sim 24,
    video-studio 24, poses-panel 46, open-anatomy 15, talktofit 7, talktofit-player 7); guard — 49 prod-файлов.

### Остаётся (P1 — качество и полнота)
1. **Живая анимация/риг HQ-анатомии:** риг/LBS/шейдерная деформация или связка HQ-модель ↔ поза (сейчас HQ статична; фазы меняют Heatmap/выбор, движение — в «Кинематике» на процедурном риге 35/107); LOD/бюджет APK.
2. **Полная обратная динамика/GRF для новых суставов** (сделана только статическая гравитационная оценка сегментов тела в Н·м/Дж, итерация 9; инерция/GRF/внешняя нагрузка и момент в суставе — нет), **moment arms/ROM/PCSA для proposed-пучков** (OpenSim/BIOMECH/PubMed).
3. **Физический Android/APK:** пересборка APK с HQ-анатомией, реальная камера/MediaPipe/GPU, ThermalGuard, голос, 30 FPS, burn-in, замеры FPS/RAM ~1.03M треуг. и рига, жесты/шрифты WebView.
4. **Реальные видео на устройстве:** полный двухпроекционный импорт реальных MP4/MOV и 2-фото скан на устройстве (в Chrome QA проверен локальный mp4).
5. **Скоринг/What-If/Safe Zone/Rehab/Closed-Loop для новых суставов/групп**, CV-метрики полного тела.
6. **Heatmap 41 → 107:** покрытие 107 пучков раскрыто в UI (92 на 41 меше, 15 честно без меша, итерация 9); отдельных мешей для 4 групп (`mastication`, `deep_hip_rotators`, `hip`, `shoulder`) в open-anatomy-3d нет — нужна другая модель/доп. меши.
7. **RU/EN-словарь** для новых строк (если нужен; новые инструменты по требованию — RU).
8. **Инфраструктура:** чужие arm-WIP тесты (`type-check:tests` — exit 1 только из-за чужих arm-WIP ошибок, наши файлы чисты); `npm run build` — см. §6.
9. **Закрыто в итерации 9:** негативные автотесты Rust-guard (`17 passed`); актуальные окружения — `cargo`/SDK/AVD доступны локально (см. §6).

### P2 — по запросу
- Внешние интеграции/импорт, MCP, расширенная аналитика; **без** generic-фитнес-видео и без Python-сервисов.

## 6. Проверки (актуальные команды/статусы)

```bash
npm run type-check                 # tsgo --noEmit → exit 0
npm run type-check:tests           # tsgo -p tsconfig.tests.json → exit 1 только из-за чужих arm-WIP ошибок; наши файлы — 0 ошибок
npm run test:biomechanics          # 15 файлов / 309 тестов → passed (309); pretest:biomechanics собирает TalkToFit-ассеты
npm run verify:biomechanics        # Rust he-verify: 49 prod-файла, 0 Python, 32 упр., риг 35/107, GLB OK (buf ≥20 + JSON-чанк 0x4E4F534A) + open-anatomy 128/133, каталог 147/41, атрибуция → exit 0
cargo test --manifest-path tools/he-verify/Cargo.toml   # 17 passed (негативные unit-тесты guard: битые GLB/каталог/атрибуция; TempRoot с Drop)
npm run verify:apk-design          # exit 0
npm run build                      # exit 0: итерация 10 — ✓ built in 7m 25s (PWA v1.0.3 precache 366 entries, 95853.81 KiB; [biomechanics-talktofit] OK, dist/biomechanics/talktofit 106 файлов); итерация 9 — ✓ built in 6m 45s (PWA 364 entries, 95098.33 KiB), после правок 7m 44s (95098.33 KiB) и финально 8m 34s (95235.63 KiB); итерация 7 — 3m 11s / 353 entries / 94618.85 KiB
node --max-old-space-size=8192 ./node_modules/vite/bin/vite.js build   # exit 0 (dist/PWA собраны)
node scripts/build-biomechanics-assets.mjs   # manifest 35/107; GLB 2.44/0.04 МБ; + talktofit (29 клипов / 32 slug / 15.03 MiB)
node scripts/build-biomechanics-talktofit.mjs  # [biomechanics-talktofit] OK: 32 slug (24 exact, 8 close) · 29 клипов · 104 файла · 15.03 MiB
node .opencode/skills/biomechanics-motion-sim/scripts/validate-motion-spec.mjs src/data/biomechanics/motion-sim/straight-punch.spec.json  # OK (FULL_BODY 8/8, 6 фаз, 20 суставов/DOF, 31 мышц)
npx prettier --check <изменённые файлы: движок/UI/тесты/скрипты/навыки/package.json; docs/ исключён .prettierignore>  # All matched files use Prettier code style!
```

Повторный прогон после полировки P3 итерации 7 (26.12.2026; на тот момент 273 теста — сейчас 309, см. итерации 8–10): `test:biomechanics` 273 passed, `type-check` exit 0,
`verify:biomechanics` OK (49 prod + HQ-валидация), `verify:apk-design` OK, Prettier OK, `npm run build` exit 0
(3m 11s; PWA v1.0.3 precache 353 entries, 94618.85 KiB); `type-check:tests` — только чужие arm-ошибки. Браузерный визуальный QA выполнялся в итерациях 4–5
(`biomech-oan-qa`, `biomech-camera-qa`, `biomech-final-qa`), после итерации 6 (`biomech-final-qa` — дефолт уже
`webgl-hq`, устаревшая проверка скрипта на `webgl-3d` отмечена) и после итерации 7 (`biomech-wave7-qa` —
перезапущен на сборке после полировки P3 + реальный MP4 `biomech-realvideo-qa` — до полировки P3, код видео не
менялся), см. ниже.

Визуальный QA (Chrome, WebGL2/SwiftShader; скриншоты в `%TEMP%`):
- **Итерация 10 — `biomech-wave10-qa` (390×844 / 1440×900, exit 0, `QA_ISSUES=[]`):** «Сводка» Motion Studio — `motion-kinematics-summary` (37 строк `motion-kin-range-*`, 17 L/R `motion-sym-row-*`, таблица с aria-label «без норм и порогов», note/hint «не нормы, не оценка техники и не диагноз»); «Упражнение» → переключатель `biomech-3d-source-talktofit`: панель TalkToFit, canvas 306×153 / 1356×336 (fallback=null, loading=false), заголовок «3D-анимация TalkToFit · Barbell Squat», 3 кнопки ошибок формы и 6 мышц (`aria-pressed` после клика), `talktofit-form-note` «не оценка техники и не диагноз», кадр 61/120 при фазе 50%, `push_press` → «Близкий паттерн … Dumbbell Push Press», возврат на «Наш 3D-симулятор» (панель TalkToFit размонтирована, свой 3D на месте), 11 запросов `/biomechanics/talktofit/*` — все 200, overflow 0, ошибок страницы 0; скриншоты `%TEMP%\biomech-wave10-qa\*`.
- **Итерация 9 — `biomech-wave9-qa` (390×844 / 1440×900, exit 0, `QA_ISSUES=[]`):** `motion-gravity-summary` в «Сводке» (ЦМ: путь 0.09 м / размах 0.01 м / ΔE 9.3 Дж / масса 70 кг профиля; 12 строк `motion-gravity-row-*`: HIP 8.40/8.48 Н·м, SHOULDER 3.23/4.56 Н·м, ANKLE 0.73 Н·м; HIP-LEFT `distalMassKg` 13.902 = 19.86% × 70 кг; `<table>` с aria-label «Н·м»; пояснение de Leva 1996 / «не диагноз»); при переходе на фазу 55% сводка регионов обновляется, гравитационная сводка неизменна (она по всей кривой); вкладка «Анатомия» — `anatomy-bundle-coverage` «92 из 107 на 41 группе мышц; 15 пучков в 4 группах (deep_hip_rotators, hip, mastication, shoulder)», клик `quadriceps_l` → «Пучки движка (4)» (`rectus_femoris, vastus_lateralis, vastus_medialis, vastus_intermedius`), `diaphragm` → `intercostales, diaphragm`; темы dark/light/amoled — overflow 0, ошибок страницы 0; скриншоты `%TEMP%\biomech-wave9-qa\*`.
- **Итерация 7 — `biomech-wave7-qa` перезапущен на сборке после полировки P3 (390×844 / 1440×900, exit 0, `QA_ISSUES=[]`):** HQ `webgl-hq` (canvas
  336×358 / 829×430, fallback=false); «Кинематика» → `webgl-3d`; «Упражнение» → canvas `biomech-3d-view`;
  видео-студия (5 табов, синтетическое демо → вердикт, stage); «Позы» — 9 кнопок, демо → `good`/6 критериев,
  «Боковая грудь» → `bp-measure-note`/0 критериев/«БЕЗ ВЕРДИКТА», «Двойной бицепс сзади» → 6 критериев + пометка
  переноса порогов, экспорт JSON/CSV скачан и валиден (JSON-поля; CSV BOM); «Анатомия» — 41 мышца, атрибуция
  `CC BY 4.0`; темы dark/light/amoled — overflow 0, ошибок страницы 0.
- **Реальный MP4 — `biomech-realvideo-qa` (`barbell-back-squat.mp4`, 1440×900; выполнялся до полировки P3, код видео не менялся):** анализ `result: true`, статус
  `VFR: переменный шаг кадров (66–133 мс)`, burn-in `video/webm;codecs=vp8` 143 КБ / 7.9 с / 960×540 / 30 FPS,
  кадр: cyan 10 750 / amber 720 / nonBlack 490 632, errors `[]`.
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
2. HQ-анатомия статична и без рига; динамика — в «Кинематике» на процедурном риге и в 3D-анимации TalkToFit
   (итерация 10: живой риггированный 3D для 32 упражнений каталога, MIT). Единый живой HQ-визуал (риг/LBS/шейдеры
   или морф-анимация open-anatomy) остаётся следующим шагом.
3. 1.03M треугольников: реальный FPS/RAM на физическом GPU/Android не проверялись. **Эмулятор (итерация 9, AVD
   `bbh_api36`, API 36, headless SwiftShader):** APK 288.9 MiB установлен/запущен; в Android WebView через CDP
   `open-anatomy-3d status=ready`, canvas 567×696, сцена `webgl-hq`, `dumpsys meminfo` app TOTAL PSS 164 569 КБ
   (~160.7 MiB), console errors/exceptions 0; визуальный кадр WebView в headless-эмуляторе после навигации не
   перерисовывается (stale surface) — визуальный QA остаётся браузерным (Chrome), физический GPU/девайс — открыто.
4. Полная физика 35 суставов не реализована; `full-body.ts` — кинематика+норм. оценка + статическая
   гравитационная сводка (итерация 9: сила тяжести дистальных сегментов тела, Н·м/Дж, de Leva 1996, сагиттальная
   проекция; без инерции/GRF/внешней нагрузки и не «момент в суставе»).
5. `npm run build` — exit 0 (итерация 9: `✓ built in 6m 45s`, повторно после правок `7m 44s` (95098.33 KiB) и финально `8m 34s`
   (PWA v1.0.3 precache 364 entries, 95235.63 KiB); итерация 7: 3m 11s, 353 entries, 94618.85 KiB); `type-check:tests` — только
   чужие arm-WIP ошибки (наши файлы чисты). Prettier — 81 файл OK (движок/UI/тесты/скрипты/навыки/`package.json`;
   `docs/` исключён `.prettierignore` — стиль доков отдельно не проверялся);
   4 сгенерированных/каталожных JSON в `src/data/biomechanics/` не форматируются.
6. Реальная камера/ThermalGuard/голос/30 FPS на Android-устройстве не проверялись (fake-camera + unit + эмулятор WebView DOM).
7. Тесты jsdom не покрывают WebGL/MediaPipe — обязателен браузерный QA при изменениях 3D/видео/поз.
8. Браузерный QA итерации 9 выполнен: `biomech-wave9-qa` (390×844/1440×900, exit 0 / `QA_ISSUES=[]` —
   `motion-gravity-summary` 12 строк Н·м/ΔE, `anatomy-bundle-coverage` 92/107, `anatomy-selected-bundles`,
   темы dark/light/amoled overflow 0, ошибок 0). Ранее: `biomech-wave7-qa` (exit 0 / `QA_ISSUES=[]`), реальный MP4
   `biomech-realvideo-qa` — VFR + burn-in webm 143 КБ, errors `[]` (до полировки P3, код видео не менялся).
   Android-эмулятор (итерация 9, WebView CDP): 7 секций, Motion Studio `scene=webgl-hq`/`open-anatomy-3d ready`,
   12 строк Н·м (значения совпадают с Chrome), `anatomy-bundle-coverage` 92/107, клик `quadriceps_l` → 4 пучка,
   9 поз, 2 file-input в «Видео», 0 ошибок; headless-кадр не перерисовывается (stale surface). Не покрыто:
   неквадратный кадр и камера в «Позах» на реальном устройстве, скрытие видео-вкладки во время активного анализа
   (jsdom-тест), 2-фото скан Hub (jsdom-тест), физический Android/камера/60 FPS.
9. **P3-пробел закрыт в итерации 9:** негативные unit-тесты Rust-guard (битые GLB / дубли ключей каталога /
   нет атрибуции) добавлены — 17 тестов `cargo test --manifest-path tools/he-verify/Cargo.toml` → `17 passed`.

## 8. Связанные документы

- `docs/biomechanics-execution-report.md` — отчёт о выполнении и фактических прогонах.
- `docs/BIOMECHANICS-AGENT-SKILLS-MAP-2026-12-25.md` — карта навыков агентов и пробелов.
- `docs/BIOMECHANICS-REFERENCES-QUALITY-AUDIT-2026-12-25.md` — аудит DeekWeb и BODYBUILDING-POSES-DETECTION.
- `.opencode/skills/biomechanics-*`, `.opencode/skills/body-map` — 12 профильных навыков `biomechanics-*` + `body-map` (всего 13).
