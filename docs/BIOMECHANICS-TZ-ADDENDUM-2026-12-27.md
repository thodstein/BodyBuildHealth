# Аддендум к ТЗ по документам docs/1 (итерация 11)

**Дата:** 27.12.2026 · **Статус:** дополнение к действующему ТЗ и плану, не замена.
**Действующее ТЗ:** `docs/Модуль биомеханики, пучков мышц и видеоанализа (BodyBuildHealth).md`
(160 653 Б, 1096 строк: 1040 строк исходного ТЗ + §12 аддендума). **Новые источники:** `docs/1/` (3 файла, см. §2).

---

## 1. Статус документа и декларация

> **Этот аддендум ТОЛЬКО ДОПОЛНЯЕТ действующее ТЗ/план и НЕ УРЕЗАЕТ существующий
> функционал, контент и ассеты.** Он фиксирует, что из `docs/1` уже есть в репозитории, что
> добавляется в итерации 11 (навыки, аддендум, Video What-If Studio, мат-ядро и CV-сверка), а что
> заменено под фактический стек (TS / React / Three.js WebGL2 / `@mediapipe/tasks-vision` WASM /
> Capacitor WebView / Rust `he-verify`) или остаётся открытым.

**Сохраняется без изменений и не урезается:**

- **3D:** HQ Open Anatomy 3D (`open-anatomy-{male,female}.glb` — 147 структур / 41 группа мышц, CC BY
  4.0, атрибуция `OPEN_ANATOMY_ATTRIBUTION.md`), TalkToFit 3D (MIT, 29 клипов / 2 рига / 33
  оборудования), риг `anatomy_athlete.glb` (35 костей / 107 `muscle_*` / 109 sub-mesh / 109 PBR),
  `equipment_atlas.glb`, «3D-ролик» (`clip-edit.ts`, `BiomechanicsClipEditor`, side-кривые, тумба,
  экспорт видео/PNG/JSON), Motion Studio (5 табов, HQ/«Кинематика»/SVG-фолбэк), 3D-вьюер упражнения
  (`Biomechanics3DView`, слои, Heatmap, Ghost, raycast, силы/GRF/плечи/ЦМ).
- **Видео-студия:** CV-анализ MP4/MOV (MediaPipe Pose 33 точки + `world_landmarks`, локальный WASM),
  VBT, дефекты, Split-Screen 3D, Live VBT + ThermalGuard, burn-in 960×540, ручная микрокоррекция,
  Side+Front (360°), CSV/JSON/SVG/PDF/PNG, fake-camera QA.
- **Позы:** `poses.ts` — 9 поз бодибилдинга (2 reference + 6 measure без вердикта + free; не судейская
  и не медицинская оценка), экспорт JSON/CSV.
- **Анатомия:** 35 суставов/DOF, 107 пучков (34 existing + 73 proposed), 8 регионов полного тела,
  Heatmap 5 порогов (`HEATMAP_STOPS`), карточка пучка, сцепка 41↔107 (`open-anatomy-map.ts`).
- **Дневник / Closed-Loop / What-If / Safe Zone / Rehab:** `store.ts` (localStorage-схемы, Golden
  Reference, `is_golden_reference`), `closed-loop.ts`, `whatif.ts` (симулятор), `safe-zone.ts`
  (лимиты rehab 1200 Н / 95°), `sync.ts` (OTA SHA-256, ≤30 КБ, откат, видео не выгружается).
- **Матчмейкер, 2-фото скан/«Архетип атлета», Ape Index:** `matchmaker.ts`, `archetype.ts`, 2-фото
  скан в `BiomechanicsLabHub`.
- **Синк/экспорт:** CSV/JSON-телеметрия, SVG/PDF/PNG, burn-in, `shareBiomechFile` (APK —
  Documents+Share; web — Blob), `BiomechanicsSyncManager`-совместимый `sync.ts`.
- **Каталог и контент:** 32 упражнения (`exercises.json`), 107 пучков, 9 поз, RU-локализация
  (термины/ID — англ.), все существующие навыки `.opencode/skills/biomechanics-*` + `body-map`.
- **Код и тесты:** 57 prod-файлов в guard `verify:biomechanics` (включая новый `video-whatif.ts`), 17 тестовых файлов / 343 теста `test:biomechanics` на момент начала итерации 11; после итерации 11 — 21 файл / 393 теста; после итерации 12 — 21 файл / 417 тестов; после итерации 13 — 23 файла / 450 тестов; после итерации 14 — 23 файла / 460 тестов и 58 prod-файлов (+`BiomechanicsI18n.ts`; словарь EN 399 ключей) (новые тесты итераций 11–13 — брать фактический вывод).
- **Не трогаются worker-ом:** `docs/biomechanics_integration_plan.md`,
  `docs/biomechanics-execution-report.md`, `docs/BIOMECHANICS-AGENT-SKILLS-MAP-2026-12-25.md`
  (обновляет lead), чужие WIP-файлы.

---

## 2. Источники `docs/1` и что из них берём

| Файл `docs/1/` | Объём | Что берём |
| --- | --- | --- |
| `ТЗ для AI-агента — Модуль биомеханики, пучков мышц и видеоанализа (BodyBuildHealth) (1).md` | 194 414 Б / 1130 строк | §1.3 R1–R5; §2.0 навыки + стек инструментов + реестр доноров; §3–4 3D-симулятор/аниматомия (Heatmap 5 порогов, слои, Ghost, запрет примитивов, бюджеты); §5 CV/видео (5.1–5.7, включая Video What-If Studio); §6 мат-ядро (ЦМ, Top-Down RNEA, 10 комплексов, активация пучков, оценки 0–100); §7 продвинутые функции (7.1–7.10); §8 офлайн-схема/JSON/`error_rules`; §9 план и DoD-1..DoD-11; §10 дисциплины ББ/ПЛ/ТА |
| `Навыки (SKILL.md) и стек инструментов для AI-агента — Биомеханика (BodyBuildHealth).md` | 61 777 Б / 441 строка | 5 эталонных `SKILL.md`: `biomechanics-physics-engine`, `interactive-video-pose-editor`, `filament-3d-anatomy-pipeline`, `android-ondevice-cv-vbt`, `android-quality-stopgate`; таблица стека «0% Python»; доноры (RBDL/biorbd/OpenSim/ozz-animation/kalidokit/Kinovea/MusFit/RepDetect/KineticAI/OneEuroFilter/LFTVBT/anatomy-atlas/muscleview/SceneView) |
| `Промт для AI-агента — Модуль биомеханики (BodyBuildHealth) (1).md` | 36 047 Б / 71 строка | R1–R5; строгий порядок Этапов 0–4; протокол Stop-Gate после каждого этапа; обязательная приёмка DoD-1..DoD-11; краткий стартовый промт |

**Что берём:** принципы и ограничения (R1–R5, offline-first, 0 Python, без заглушек и primitive-мешей),
алгоритмы/формулы, пороги `error_rules`, контракт `anatomy_rig_manifest.json`, структуру DoD-1..11,
навыковую декомпозицию, требования §4–§7 и §10.

**Что НЕ берём как стек (заменено под репозиторий):** Kotlin/JVM `:core:biomechanics-engine`, Gradle
`./gradlew`, Android NDK/C++20, Google Filament 1.50+/1.77/SceneView MCP, `matc`/`cmgen`/`toktx`,
`@gltf-transform/cli` + `gltf-validator`, `detekt`/`ktlint`/JaCoCo, Android MediaExtractor/MediaCodec/
Media3 Transformer/Scoped Storage, MediaPipe Tasks Android native. Замены — в §3 и §4.

> **Примечание о версиях:** действующее ТЗ в `docs/` (1040 строк до §12; 1096 после) — более ранняя редакция, чем
> `docs/1` ТЗ (1130 строк): в `docs/1` добавлен §2.0 с 5 навыками/стеком и DoD-11, исправлена
> нумерация DoD-9/10. Аддендум фиксирует дельту, не переписывая действующее ТЗ (в него добавлен
> только раздел `## 12. Аддендум 27.12.2026 (docs/1, итерация 11)` со ссылкой сюда).

---

## 3. Стек инструментов и доступность в окружении

Проверено 27.12.2026 на локальной машине:

| Категория docs/1 | Инструмент docs/1 | В окружении / репозитории | Замена / статус |
| --- | --- | --- | --- |
| Runtime/CLI | Node.js/npm, git, Rust/cargo, `gh` CLI | **есть:** Node `v24.16.0`, npm `11.13.0`, git `2.56.1`, cargo/rustc `1.100.1`, `gh 2.92.0` | используется как есть |
| Rust guard | `he-verify` | **есть:** `node_modules/.bin/he-verify.exe`; `npm run verify:biomechanics`, `verify:apk-design`, `verify:apk-ci`; `cargo test --manifest-path tools/he-verify/Cargo.toml` | используется как есть |
| MCP: репозиторий/документация | GitHub MCP + `gh`, Context7 MCP | **есть:** `opencode.json` → `context7`, `pubmed`, `openalex`, `chrome-devtools`, `supabase`, `github`, `browse`; `gh` в PATH | используется; GitHub — `gh`/git + MCP |
| MCP: 3D Android | **SceneView MCP** | **отсутствует** | заменено: Three.js WebGL2 PBR + браузерный QA (`chrome-devtools`/Playwright) + Vitest UI + guard |
| 3D | Google Filament 1.50+/1.77, SceneView | **отсутствуют** (нет Kotlin/Compose-рантайма) | заменено: `three@0.160.x` (WebGL2, GLTFLoader, MeshoptDecoder, RoomEnvironment/PMREM, OrbitControls), Capacitor WebView |
| GLB-конвейер | `@gltf-transform/cli` + `gltf-validator` | **не установлены** (`node_modules/.bin` пусто) | заменено: `glb.ts` (`readGlbSummary`, `validateGlbBufferLayout`, `validateAnatomyGlb`, `validateRigManifest`) + Rust `he-verify biomechanics` |
| Шейдеры/IBL/текстуры | `matc`, `cmgen`, `toktx` (KTX2/Basis) | **отсутствуют** | заменено: `MeshStandardMaterial` + emissive Heatmap в JS (`heatmapColor`), `RoomEnvironment` + `PMREMGenerator`, встроенные текстуры в GLB (3 шт.); Draco/KTX2 не используются |
| Android native build | Android SDK + NDK r26+ + CMake + Ninja + Gradle (Java 17) | **частично:** Java `21.0.13.1` и `android/gradlew.bat` есть; `gradle` CLI и `adb` не в PATH; `ANDROID_HOME`/`ANDROID_SDK_ROOT` не заданы; SDK на диске `C:\Users\thods\AppData\Local\Android\Sdk` (`build-tools`, `cmake`, `cmdline-tools`, `emulator`, `ndk`, `platform-tools`, `platforms`, `system-images`) | **локальная APK-сборка не ведётся** (AGENTS): APK только через CI `.github/workflows/android-apk.yml`; SDK/NDK на диске — не повод нарушать правило |
| Статический анализ/покрытие | `detekt` + `ktlint` + JaCoCo (≥85%) | **отсутствуют**; есть `tsgo` (`@typescript/native-preview`), Prettier `3.10.1`, Vitest `1.6.1` | заменено частично: `npm run type-check`, `npx prettier --check`, `npm run test:biomechanics`; JaCoCo-покрытие 85% **не настроено** (не заявлять PASS по DoD-6) |
| CV/ML | MediaPipe Tasks Vision 0.10+ (Android Kotlin) | **есть WASM:** `@mediapipe/tasks-vision@1.0.1`, `public/mediapipe` (локальные WASM/model, `pose_landmarker_lite.task` ~5.5 МБ), `public/mediapipe/wasm` (WIP-обновление в рабочей копии — не трогать) | заменено: on-device WASM в браузере/WebView, GPU→CPU fallback; Full/Heavy не подключены |
| Видео-кодек/экспорт | Android MediaExtractor/MediaCodec, Media3 Transformer | **отсутствуют** (web/WebView) | заменено: `<video>`/canvas-сэмплер, `canvas.captureStream` + `MediaRecorder` (mp4→webm), `shareBiomechFile`; Side-by-Side видео-рендер не реализован |
| Устройство/профилирование | ADB + Perfetto / GPU Profiler | `adb` не в PATH, Perfetto нет | браузерный QA 390×844/1440×900; эмулятор — по навыку `android-emulator` (если запущен); замеры FPS/RAM на Android — **не выполнялись** |
| Тесты/QA | Unit-тесты Kotlin/JUnit | Vitest `threads`, jsdom, `@napi-rs/canvas`, GLTFLoader texture-stub | `npm run test:biomechanics` (28 файлов / 547 тестов после итерации 15), `test:ui`, `test:core` и др. |
| Навыки агента | `.agents/skills/` / `.claude/skills/` | **репозиторий использует `.opencode/skills/<name>/SKILL.md`** (все биомеханика-навыки уже там) | 5 навыков docs/1 замаплены в `.opencode/skills/` (см. §4.1) |
| Доноры (без Python) | rbdl, biorbd, opensim-models, ozz-animation, kalidokit, Kinovea, MusFit, RepDetect, KineticAI, OneEuroFilter, LFTVBT, anatomy-atlas, muscleview, Z-Anatomy, exercise-database | Берём идеи/формулы/подходы; в репо уже есть: de Leva 1996, One Euro/SG/DTW, Two-Bone IK/SLERP/ROM clamp, Open Anatomy 3D (BodyParts3D/MakeHuman, CC BY 4.0), TalkToFit (MIT), 32 упражнения | Python-код доноров не переносится (R1); лицензии/атрибуция сохраняются |

---

## 4. Матрица «Требование docs/1 → что уже есть в репо → что добавляем в итерации 11 → что остаётся / заменено»

### 4.1 Навыки (5 из docs/1 §2.0)

| docs/1 навык | Что уже было | Итерация 11 | Остаётся / заменено |
| --- | --- | --- | --- |
| `biomechanics-physics-engine` | `biomechanics-engine` (29→33+ файлов, R1–R5, guard) | **обновлён** `.opencode/skills/biomechanics-engine/SKILL.md` — аддендум «Аддендум из docs/1 (27.12.2026): физическое ядро» (R1–R5, de Leva M/F, Top-Down RNEA `F_i`/`M_i`, 10 комплексов, инвариант L4–L5/DoD-9, `Activation_k`/`RelativeSharePct` Σ=100%±0.1/geometry_modifiers, единый `error_rules` §8.3, ББ/ПЛ/ТА, реализовано vs остаётся); существующий текст не удалялся | ядро — TS `src/engines/biomechanics/*`, не Kotlin `:core:biomechanics-engine` |
| `interactive-video-pose-editor` | не было; был `whatif.ts` (симулятор) и видео-студия | **создан** `.opencode/skills/biomechanics-whatif-editor/SKILL.md` (OriginalTrack + `VideoWhatIfEdits`, 2D-манипуляторы, ROM clamp/длины звеньев, Gaussian σ=0.25·T_phase, MuscleDeltaList/ErrorDiff, ≤16 мс, API `video-whatif.ts`, `biomechanics.whatif.v1`, тесты) | UI «Править технику (What-If)» и `video-whatif.test.ts` — добить в итерации 11 |
| `filament-3d-anatomy-pipeline` | `body-map`, `biomechanics-3d-ui`, Three.js-сцена | **создан** `.opencode/skills/biomechanics-3d-pipeline/SKILL.md` (Three.js WebGL2 PBR, манифест 35/107/33, `anatomy_athlete.glb` + `open-anatomy-*` 147/41 CC BY 4.0, запрет примитивов, `HEATMAP_STOPS`, Ghost, ретаргетинг, Asset Blocker через Rust guard, бюджеты/dispose, честная замена Filament Tools) | Filament/SceneView MCP/`gltf-validator`/`matc`/`cmgen`/`toktx` отсутствуют — замены в навыке |
| `android-ondevice-cv-vbt` | `biomechanics-cv-video` (видео-студия, CV, live) | **обновлён** `.opencode/skills/biomechanics-cv-video/SKILL.md` — аддендум «Аддендум из docs/1 (27.12.2026): on-device CV/VBT» (MediaPipe WASM, гибридный трекер, PTS/VFR, OneEuro/SG, калибровка, Subject Lock/ROI, окклюзия, валидность/две проекции, Smart Set, Live VBT/ThermalGuard, память/Scoped Storage, DoD-5/8/9); существующий текст не удалялся | Android-native части (MediaExtractor/Scoped Storage) заменены/не проверены на устройстве |
| `android-quality-stopgate` | `biomechanics-testing-qa` | **создан** `.opencode/skills/biomechanics-stopgate/SKILL.md` (5 этапов, реальные команды, матрица DoD-1..11 со статусами, формат вердикта `### STOP-GATE VERIFICATION: PASSED/BLOCKED (Stage X)`, адаптация Kotlin/Gradle/NDK/Filament/MediaPipe-native → TS/Three.js/WASM/Capacitor, таблица «требование docs/1 → чем закрыто / статус») | `docs/BIOMECHANICS-AGENT-SKILLS-MAP-2026-12-25.md` обновляет lead |

### 4.2 §5.7 Video What-If Studio (A1–A16)

| ID | Требование docs/1 §5.7 | Что уже есть в репо | Что добавляем в итерации 11 | Остаётся / заменено |
| --- | --- | --- | --- | --- |
| **A1** | Действие «Править технику (What-If)» в Overlay/Split-Screen | Split-Screen 3D и Overlay-студия (`BiomechanicsVideoPanel`/`Stage`/`Overlay`), движок `video-whatif.ts` | UI-переключатель режима What-If поверх видео (слайдеры/пины/панель), честное пустое состояние без позы | PASS (итерация 11): вкладка «Правка (What-If)», панель, 6 drag-хэндлов, ghost; QA 390×844/1440×900 |
| **A2** | Двухслойная модель: неизменяемый `OriginalTrack` + `EditedTrackDelta` по PTS | `CvAnalysisResult.frames` (PTS/VFR, `landmarks`, `world_landmarks`, `barPx`); `VideoWhatIfEdits` (26 полей), `clampVideoWhatIfEdits`, `emptyVideoWhatIfEdits`, `isWhatIfEdited`/`whatIfEditCount`; `computeVideoWhatIf` не мутирует вход | Тест неизменности `OriginalTrack` (deep-equal/хэш до/после) | PASS по контракту движка; тест — добавить |
| **A3** | Undo/Redo (Command) + мгновенный сброс к оригиналу | Чистые функции правок (`emptyVideoWhatIfEdits`, `clampVideoWhatIfEdits`) | История правок и кнопка сброса в UI-слое | UI — остаётся |
| **A4** | 3D Ghost Compare (прозрачный факт + правленая PBR Heatmap) | Ghost в `Biomechanics3DView`, Hotmap/слои, `factPose`/`editedPose` в `VideoWhatIfResult` | Ghost-оверлей факта и правки для What-If (2D + 3D при активном табе) | 3D-интеграция в UI — остаётся |
| **A5** | Стопы/голеностоп: ширина стойки, носки 0–45°, каблук 0–3.5 см, дорсифлексия, пронация/супинация | `video-whatif.ts`: `stanceWidthCm`, `toeOutDeg`, `heelLiftCm`, `ankleFlexDeg`; `WHATIF_LIMITS`; пронация/супинация — через `geometry_modifiers`/визуально | Тесты приседа (пятка, стойка/носки); UI-манипуляторы | 6-точечная пронация в 2D-модели не считается (честно) |
| **A6** | Колени/бёдра: сдвиг вперёд/назад, вальгус/варус, глубина, ротация бедра | `kneeFlexDeg`, `kneeValgusDeg`, `hipFlexDeg`; `rotateJointForFlex` с ROM; вальгус визуально во фронтальной плоскости | Тест вальгуса/глубины; UI | Ротация бедра 3D — нет (2D) |
| **A7** | Таз и позвоночник: APT/PPT (Butt Wink), hip shift, наклон корпуса, L4–L5, T1–T12, C1–C7 | `pelvicTiltDeg`, `hipShiftCm`, `torsoLeanDeg`, `lumbarDeltaDeg`, `thoracicDeltaDeg`, `cervicalDeltaDeg`; ошибки `butt_wink`, `pelvic_tilt`, `thoracic_kyphosis`, `cervical_hyperextension` | Тесты приседа (Butt Wink) и тяги (грудной отдел); UI | 2D-модель; полной ОД нет (честно) |
| **A8** | Лопатки/плечи/локти/запястья: ретракция/депрессия, elbow flare 30–90°, forearm stack, wrist stack | `elbowFlareDeg`, `forearmStackDeg`, `wristExtDeg`, `shoulderFlexDeg`, `elbowFlexDeg`; ошибки `elbow_flare_impingement` (>75°), `forearm_stack` (>12°), `wrist_extension` (>25°) | Тест жима (локти 80°→50°, кисть 40°→нейтраль); UI | Отдельной ретракции/депрессии лопаток в модели нет (честно) |
| **A9** | Сплайн грифа 3–5 узлов (старт/спуск/нижняя/мёртвая/локаут) | `WhatIfBarNode {phasePct, dxCm, dyCm}`, `sampleBarPathNodes` (Catmull–Rom, точно через узлы), `defaultBarPathNodes` (3 узла), `barOffsetXCm/YCm`, лимит 5 узлов/±30 см | Тест сплайна/узлов; UI-перетаскивание узлов | PASS по движку; UI — остаётся |
| **A10** | Full-Body IK (Two-Bone IK/FABRIK, фиксация опор, ROM Clamping, сохранение длин) | `applyPoseEdits`: 2D-повороты звеньев (длины сохраняются), `WHATIF_JOINT_ROM_DEG` (ELBOW 5–180, SHOULDER 0–180, HIP 5–180, KNEE 5–180, ANKLE 40–180), `romClamped[]`; **итерация 12:** `closedChainIk` + `solveTwoBoneIk2D` — Two-Bone IK (эквивалент FABRIK для 2 звеньев) замкнутой цепи: кисти на грифе `barEditedPx`/факт. запястье, стопы на опоре после stance-width; сохранение длин, локоть/колено ближе к текущему, reach-clamp, `residualCm`/`reachClamped`, `closedChain`; UI `whatif-closed-chain`/`whatif-ik-info`; `kinematics.ts` `solveTwoBoneIK` (ретаргетинг/присед) | Тесты ROM clamp/замкнутой цепи (`video-whatif.test.ts` 39), 0 нарушений длин | **Закрыто (2D-замкнутая цепь, итерация 12):** Two-Bone IK замкнутой цепи в What-If; 3D-каскадный FABRIK/многосегментная замкнутая цепь и 3D-реакции — `requiresEngineExtension` |
| **A11** | Gaussian Temporal Blending `w(t)=exp(-((t-t0)^2)/(2σ²))`, σ=0.25·T_phase, режимы кадр/фаза/подход, Play 60 FPS | `temporalWeight`, `effectiveEditsAt` (`frame`/`phase`/`set`), `WHATIF_DEFAULT_PHASE_DURATION_SEC=2.4`, `WhatIfScopeOptions` | Тест плавности (≤1 мм между кадрами), σ=0.25·T_phase, режимы; Play поверх видео | PASS по движку; UI Play — остаётся |
| **A12** | `MuscleDeltaList`: топ-4 + полная таблица (было % → стало %, ±Δ%, ±Δ Н·м), Bottom/Mid/Top ROM, кривые Bottom→Top, автосортировка, Heatmap sync | `WHATIF_MUSCLES` (32 пучка), `muscles` (`beforePct`/`afterPct`/`deltaPct`/`beforeNm`/`afterNm`/`deltaNm`), `topMuscles` (4), сумма долей ровно 100.0% (подгонка остатка), сортировка по \|Δ%\|→\|ΔН·м\|→`bundleId`; `summaryRu` | UI-панель «Факт → Правка» (топ-4 + раскрываемая таблица), Heatmap/выбор пучка; тест Σ=100.0±0.1 | Зонные проценты Bottom/Mid/Top и кривые по амплитуде в ядре не отдаются (только кадр) — честно; UI может считать по кадрам |
| **A13** | `ErrorDiff`: `resolvedErrors` + `introducedErrors` | `errors.activeFact/activeEdited/resolved/introduced`; 9 кодов (`elbow_flare_impingement`, `forearm_stack`, `wrist_extension`, `heel_lift`, `butt_wink`, `knee_valgus`, `thoracic_kyphosis`, `pelvic_tilt`, `cervical_hyperextension`); `WHATIF_ERROR_RULES` | UI зелёных/красных бейджей с `thresholdRu`; тесты жим/присед/тяга | PASS по движку; `bar_drift`/`good_morning`/`max_shear` — вне ErrorDiff (в `scoring.ts`) |
| **A14** | «Сохранить как целевой ориентир» (`is_target_cue=1`), Ghost-ориентир | `buildWhatIfTargetCueJson`/`parseWhatIfTargetCueJson` (`WHATIF_SCHEMA = 'biomechanics.whatif.v1'`, `WhatIfTargetCue`, `derived` ≤16 topMuscles), `is_golden_reference` в `store.ts` | Кнопка сохранения/загрузки в UI; поле сессии `edited_track_delta_json`/`is_target_cue` (localStorage-схема); round-trip тест | PASS: движок + кнопка/экспорт/localStorage `he_biomech_whatif_cues_v1`; поле сессии `edited_track_delta_json` — в экспорте JSON |
| **A15** | Производительность: `onDrag` ≤ 16 мс (60 FPS), инкрементальный пересчёт без перезапуска CV; пресеты | Чистый `computeVideoWhatIf`; `whatIfPresets()` (11 пресетов), `applyWhatIfPreset`; нет `Date.now`/`Math.random` | Бенчмарк 100 drag ≤16 мс/кадр; debounce/rAF в UI; тест пресетов | Бенчмарк — обязательный пункт приёмки |
| **A16** | Честные границы + обязательные тесты | `WHATIF_NOTE_RU`, `noteRu`/`summaryRu` в результате; `feasible` ≥20 видимых точек; `visibility < 0.15` → невалидна | `video-whatif.test.ts`: жим 80°→50°, присед (Butt Wink/вальгус/пятка), тяга (локти/грудной), неизменность `OriginalTrack`, плавность, детерминизм, бенчмарк, ROM, JSON, Σ=100%; UI-тест | **Не позиционировать** как полную ОД/диагноз; для proposed — приближение |

### 4.3 §6 Математическое ядро

| ID / раздел docs/1 | Требование | Что уже есть в репо | Итерация 11 | Остаётся / заменено |
| --- | --- | --- | --- | --- |
| §6.1 ЦМ | Winter/de Leva, M/F, ЦМ тела + снаряда | `anthropometry.ts`: `DE_LEVA_BODY` MALE/FEMALE, `normalizedBodyFractions`, `computeCenterOfMass`, `comBalanceOffsetCm`, `GRAVITY=9.80665`; `simulator.ts` CoM | Переиспользование в `video-whatif.ts` (de Leva M/F + снаряд) | PASS |
| §6.2 RNEA | Top-Down `F_i`, `M_i`, `M_j` по всей цепи | `inverse-dynamics.ts`: `computeInverseDynamics`, `isSegmentAbove`/`segmentChainLevel`, `analyticJointMoment` — **7 legacy-суставов** (ANKLE, KNEE, HIP, LUMBAR_L4_L5, SHOULDER, ELBOW, WRIST), 34 пучка | `video-whatif.ts` — статические моменты силы тяжести (de Leva M/F); **итерация 12:** `full-body.ts` `summarizeFullBodyDynamics` — GRF/CoP всего тела + моменты 12 суставов конечностей с гравитацией и инерцией (14 сегментов de Leva 1996, конечные разности, сагиттальная ось) | **Частично (итерация 12):** инерционная ОД для 12 суставов конечностей + GRF/CoP; 23 сустава каталога (позвоночник, кисть/стопа, ВНЧС), 3D-тензор инерции и 73 proposed — остаётся |
| §6.2 L4–L5/L5–S1 | Компрессия/сдвиг, erector 0.05 м, пояс 10–15% (IAP) | `l4l5CompressionN`/`l4l5ShearN`, `ERECTOR_INTERNAL_ARM_M=0.05`, `beltReliefPct=12.5`, `EXCESSIVE_SHEAR`/`EXCESSIVE_COMPRESSION`; инвариант DoD-9 (нижние сегменты исключены) | Инвариант продублирован в `video-whatif.ts` (`LUMBAR`/`HIP` без ног) | L5–S1 отдельно не считается; PASS для L4–L5 |
| §6.2 T1–T12 / C1–C7 | Кифоз/разгибание, гиперэкстензия/Forward Head | Суставы в каталоге `full-body.ts`; `video-whatif.ts`: `thoracicDeltaDeg`/`cervicalDeltaDeg`, ошибки >10°/>20° | Тесты ErrorDiff | Полной ОД/моментов нет — остаётся |
| §6.2 PFJ/ACL-PCL | `PFJ=2·F_quad·sin(θ/2)`, тибиофеморальный сдвиг, бинты | `computeKneeJointForces` (pfjN, tibiofemoralShearN), `kneeSleeves` assist | — | PASS (legacy-модель) |
| §6.2 экипировка/bar whip | Пояс 10–15%, бинты, лямки; bar whip ≥160 кг, 3–8 см, типы грифа | `equipment.belt/kneeSleeves/barType`, `barWhipCorrectionCm` (0.10/0.12 см/кг сверх 160; STIFF без поправки) | — | PASS (лямки — параметр, отдельного лимита хвата нет) |
| §6.2 CoP | Центр давления по 6 точкам (пятка/1-я/5-я плюсневая ×2 ноги) | `simulator.ts` `cop` (`heelLoadPct`/`toeLoadPct`, проекция), `cv-pipeline.ts` (`toeDiveWarning`); **итерация 12:** `summarizeFullBodyDynamics` — CoP x по балансу момента импульса (`copXM`) | — | **Упрощено/частично:** пятка/носок + сагиттальный CoP x (оценка), не 6-точечная модель |
| §6.2 плечо/локоть | `shoulder_abduction_deg`, `forearm_stack_error_deg`, импинджмент >75–80° | legacy-момент `SHOULDER`/`ELBOW`; `video-whatif.ts`: `elbowFlareDeg`, `forearmStackDeg`, ошибки >75°/>12° | Тест жима 80°→50° | 3D-ротации плеча нет — частично |
| §6.2 таз/ТБС | APT/PPT (Butt Wink), hip shift, Trendelenburg, FAI, ротация бедра | legacy `HIP`; `video-whatif.ts`: `pelvicTiltDeg`, `hipShiftCm`, `butt_wink` (7.5° при колене >100°), `pelvic_tilt` (10°) | Тест приседа | Trendelenburg/FAI/3D-ротация — остаётся |
| §6.2 лопатка/запястье/голеностоп | Scapulothoracic 2:1/шраг; wrist extension; ахилл gastro/soleus; пронация/супинация | `SCAPULOTHORACIC` в каталоге; `WRIST`/`ANKLE` моменты; `video-whatif.ts`: `wrist_extension` >25°, `heel_lift` >1.5 см | — | Ритм 2:1/шраг, ахилл-раздельно, 6-точечный CoP, `ankle_pronation_max_deg` — остаётся |
| §6.2 п.10 Kinetic Chain Leak | Восходящий/нисходящий/стержневой каскады | `scoring.ts` фиксирует симптомы; What-If `resolved`/`introduced` | — | **Не реализовано** как отдельный детектор |
| §6.3 активация пучков | `Activation_k` (PCSA·MA·FL·G / Σ) / MaxIso, клип 0..1; 107 пучков | `muscles.ts`: `MUSCLE_CATALOG` 34, `momentArmAt`, `normalizedFiberLength`, `forceLengthFactor`, `geometryMultiplier`, `computeMuscleActivations`; `full-body.ts` — 107 `activationNorm` 0..1; `MUSCLE_SPECIFIC_TENSION_N_PER_CM2=30` | `video-whatif.ts` `WHATIF_MUSCLES` 32 пучка | Полная PCSA-модель для 107 — нет; 73 proposed — нормированная модельная оценка |
| §6.3 `RelativeSharePct` | `Activation·PCSA / Σ·100%`, Σ=100%±0.1, автосортировка | В legacy-симуляции не отдаётся | `video-whatif.ts`: `shares` с подгонкой остатка к 100.0%, `beforePct/afterPct`, сортировка; тест Σ=100.0±0.1 | Legacy/full-body доли — остаётся |
| §6.3 `BottomToTopProfile` | Зоны 0–33/34–66/67–100, `rom_curve_points` шаг 2–5%, `peak_pct`, `peak_angle_deg`, `deltaFromBaselinePct` | `simulateExerciseCurve` → `muscleSummaries` (`peakActivation`, `peakPhasePct`, `peakAngleDeg`, `modeAtPeak`, `meanActivation`, `effectiveTutSec`, `stretchTimeSec`) | UI What-If может считать покадрово | Зонная разбивка/`rom_curve_points`/`deltaFromBaselinePct` в ядре — остаётся |
| §6.3 `geometry_modifiers` | Стойка, разворот носков, хват, скамья, локти, ротация предплечья | `types.ts`/`exercises.json`: `stance_width`, `foot_flare_deg`, `grip_width`, `bench_incline_deg`, `forearm_rotation`; `muscles.ts` `geometryMultiplier`; `video-whatif.ts` `geometryModifiers` (+ flare/темп) | Тесты перераспределения пучков | PASS (модельные множители) |
| §6.4 оценка 0–100 | Веса 0.25/0.25/0.20/0.15/0.15, радар, вердикт из 3 тезисов | `scoring.ts`: `computeTechniqueScore`, `scoringWeightsFor`, пентагон/компоненты, `buildCoachVerdict` (3 тезиса), `detectTechniqueDefects` (17 кодов) | — | PASS; радар в UI — проверить отображение |
| §8.3 `error_rules` | 14 порогов — единый источник | `ErrorRules` + `exercises.json`: 6–7 полей; `video-whatif.ts` `WHATIF_ERROR_RULES` — 9 полей | Синхронизировать/задокументировать (см. §5) | Полный набор 14 в одном `ErrorRules` — остаётся (`scapular_elevation`, `ankle_pronation` ещё не заведены) |
| §10 профили | ББ/ПЛ/ТА, переключатель, JSON-профили | `disciplines.ts`, `vbt.ts`, `scoring.ts`, `exercises.json` (`bb_profile`/`pl_profile`/`wl_profile`/`rehab_safe_limits`) | — | PASS (по unit-тестам); офлайн аудио-команды ПЛ — нет |

### 4.4 §4 3D-движок и анатомический слой

| Требование docs/1 §4 | Что уже есть в репо | Итерация 11 | Остаётся / заменено |
| --- | --- | --- | --- |
| 3D-движок production-grade, ≥55–60 FPS, Dark Blueprint (`#0B0F17`/`#050b16`), сетка 10/50 см, пресеты камер, Orbit/Pan/Zoom | Three.js `0.160.x` WebGL2 PBR: `Biomechanics3DView`, `BiomechanicsOpenAnatomy3D`, `BiomechanicsFullBody3D`, `BiomechanicsTalkToFit3D`; OrbitControls, RoomEnvironment/PMREM, ACESFilmic; камеры/пресеты, HUD | Навык `biomechanics-3d-pipeline`; Ghost-интеграция What-If | Filament/SceneView MCP заменены; FPS ≥55–60 на Android **не измерялся** |
| Режимы: «Мышцы и пучки (PBR)», «Комбинированный (3D + силы)», «3D-скелет», CAD-схема | Мышцы+Heatmap, силы/GRF/плечи/ЦМ (комбинированный), слои 0–3 (кожа/поверхностные/глубокие/скелет) | — | Отдельный «CAD-режим» не выделен; слои/скелет есть |
| Слои: кожа → поверхностные → глубокие → скелет | `bundleVisibleInLayer`, `MuscleLayer` (`'SUPERFICIAL'` / `'DEEP'`), слои 0–3 в `Biomechanics3DView`; HQ — 41 группа | — | PASS |
| Запрет примитивов («палка-палка-огуречик») | `glb.ts` `PRIMITIVE_RE`; guard: 0 primitive-имён; тесты `full-body-rig.test.ts`; служебные grid/оси/тумба — не тело | — | PASS |
| `.glb` Draco/KTX2, PBR + normal maps волокон, 3D raycast, карточка пучка | `anatomy_athlete.glb` 2.44 МБ (35 костей/107 `muscle_*`/109 sub-mesh/109 PBR с `normalTexture`/3 текстуры); HQ `open-anatomy-*` 7.61/8.13 МБ (Meshopt+quantization, 128/133 меша, 147/41, CC BY 4.0, статическая без рига); `THREE.Raycaster`, `buildBundleCard` | — | Draco/KTX2/Basis не используются (Meshopt/встроенные текстуры); blendshapes/деформация брюшка — нет |
| `anatomy_rig_manifest.json`: 33 MediaPipe, кости Humanoid/Mixamo, словарь `sub-mesh`, импортёр пользовательских `.glb`, Asset Blocker | `public/biomechanics/anatomy_rig_manifest.json` + `src/data/.../anatomy-rig-manifest.json`: 35 костей (17+18), 107 пучков, 33 MediaPipe, `budget {maxModelBytes: 36 700 160, maxRuntimeMemMB: 400}`; `glb.ts`: `validateRigManifest`, `validateAnatomyGlb`, `validateGlbBufferLayout`, `importUserGlb`; guard `he-verify biomechanics` | Навык `biomechanics-3d-pipeline` | Asset Blocker закрыт Rust-guard (0 Python); IPO/донорские `.glb` (anatomy-atlas/muscleview) не подключены — используется собственный риг + Open Anatomy 3D |
| Heatmap 5 порогов (0.20/0.45/0.70/0.85/1.00) | `HEATMAP_STOPS`: `#334155` / `#0EA5E9` / `#F59E0B` / `#F97316` / `#EF4444`; `heatmapColor` (непрерывная интерполяция), `heatmapRgb` | — | PASS (контракт с ТЗ §4.4) |
| Ghost Compare (прозрачный факт + правленая PBR-модель) | Ghost в `Biomechanics3DView`; `factPose`/`editedPose` в What-If | Ghost-оверлей What-If в UI | 2D ghost-оверлей факта в What-If (Stage); 3D-ghost — остаётся |
| Бюджеты: `.glb ≤ 35 МБ` (25–35), RAM ≤350–400 МБ, dispose (`release()`) | Факт: anatomy 2.44 МБ + equipment 0.04 МБ + open-anatomy 7.61/8.13 МБ (каждый ≤35 МБ, guard); `dispose()` GL/текстур/PMREM/rAF/`forceContextLoss`; DPR ≤2 / ≤1.75; пауза hidden/IntersectionObserver/`active=false`; один WebGL | — | RAM ≤350–400 МБ на Android не измерялась; `dispose` покрыт тестами/логикой |

### 4.5 §5 CV/VBT (B1–B23)

| ID | Требование docs/1 | Что уже есть в репо | Статус / итерация 11 |
| --- | --- | --- | --- |
| **B1** | Импорт MP4/MOV + триммер, лимит сета ≤60 с | `BiomechanicsVideoPanel`: file input `video/mp4,video/quicktime,video/*` (основной + фронтальный), обрезка `maxDurationMs` 60 000, objectURL cleanup | есть (ручной триммер — базовый таймлайн) |
| **B2** | Smart Camera Guide (рамка, инклинометр ±5°, подсказка) | Live-камера `getUserMedia` 1280×720 + HUD; вектора/инклинометра ±5° нет | **нет** — остаётся |
| **B3** | Smart Set Detector (1–2 FPS предпроход) | `smartSetDetector` (порог 0.08 норм.ед./с, паузы ≤4 сэмплов, уверенность, без движения — весь ролик 0.2), тест | функция есть, **в панели не подключена** — честно |
| **B4** | MediaPipe Pose Landmarker Full/Heavy, GPU/NNAPI → CPU XNNPACK | `@mediapipe/tasks-vision@1.0.1` WASM, `PoseLandmarker` VIDEO, `delegate GPU→CPU`, `pose_landmarker_lite.task` ~5.5 МБ, локальный `public/mediapipe`; `detectForVideo` с монотонным PTS | есть (lite; Full/Heavy — нет) |
| **B5** | Гибридный трекер: Hough/1-Tap + Lucas–Kanade + Template Matching + Kalman (0 МБ весов) | `cv-bar-tracker.ts`: `detectHoughCircles`/1-Tap, `lucasKanadeTrackPoint`, ZNCC `matchTemplateGray` каждые 3 кадра, `KalmanFilter2D` (q=0.02, r=0.08), источники `HOUGH`, `TAP`, `LK`, `TEMPLATE`, `KALMAN`, `WRIST` | есть (2D-Калман вместо 6-state) |
| **B6** | Fallback — центр запястий (15/16) | `lostFrames > 3` → взвешенный центр `LEFT_WRIST`/`RIGHT_WRIST`, `>12` → Калман | есть |
| **B7** | Калибровка `45.0 / Diameter_px` (350/400/450 мм), рост, отрезок | `scaleFromDisc`, `scaleFromHeight` (силуэт нос→лодыжка ×1.06), `scaleFromSegment`, предупреждение «приближённая» | есть |
| **B8** | One Euro Filter (адаптивный, без фазового лага) | `filters.ts` / `cv-pipeline.ts` `smoothLandmarks` (minCutoff 1.5, beta 0.02, visibility ≥0.5); live minCutoff 1.2 | есть |
| **B9** | Savitzky–Golay (окно 5–7, полином 2–3), запрет сырых разностей | `vbt.ts` / `cv-pipeline.ts`: SG окно 7, полином 2, производные по PTS | есть |
| **B10** | VBT-аналитика: MCV, PCV, темп фаз, Sticking Point, Velocity Loss, RIR, 1ПМ | `vbt.ts`: `analyzeVbt`, `estimateOneRmFromVelocity` (`LVP` при ≥2 точках / `VELOCITY_SINGLE` / `NONE`), VL, RIR; результат `oneRmEstimateKg/Method` | есть |
| **B11** | DTW-синхронизация с эталоном | `dtw.ts` + Golden Reference (`store.ts`) | есть |
| **B12** | Кэш кадров, скраббинг 60 FPS без повторного CV | Кадры (`landmarks`/`worldLandmarks`, `tMs`) в `CvAnalysisResult`; UI-скраббинг без перезапуска нейросетей | есть |
| **B13** | Коррекция ракурса 15–45° через `world_landmarks` | `projectToSagittalPlane` (базис от глобальной вертикали), азимут ≤25° SAGITTAL / <65° DIAGONAL / иначе FRONTAL, `LOW_PRECISION` на диагонали | частично: пороги 25°/65°, не 15–45° |
| **B14** | Subject Lock / ROI (IoU-трекинг, игнор посторонних) | `selectSubjectRoi` (IoU ≥0.2; первый кадр — центральный/крупный; потеря → warning) | есть |
| **B15** | Occlusion Handling `visibility < 0.5` (без ложных штрафов) | `occluded`, кубический сплайн (Catmull–Rom), окклюзионные узлы исключены из ОД, `>40%` → `massLoss` без штрафа | есть |
| **B16** | PTS/VFR, 60/120/240 FPS, `rotationDegrees`, запрет `1/30` | `tMs` сэмплера, `dt = PTS_i − PTS_{i−1}`, `frameTimestampsMode: 'PTS_VFR'`, `dt`-предупреждения VFR (`max/min > 1.5`), без константы 1/30 | частично: web-таймстемпы, не `MediaExtractor`; `rotationDegrees` контейнера отдельно не читается |
| **B17** | Матрица валидности ракурсов (`VALID`/`LOW_PRECISION`/`N/A`) | `planeValidityMatrix`: 15 сагиттальных + 7 фронтальных + `combined360`; N/A для недоступных метрик | есть |
| **B18** | Двухпроекционная сессия Side+Front (360°) | `analyzeDualProjection(side, front)` (`combinedScore`, 360° summary), импорт второй проекции в студии | есть |
| **B19** | Overlay (2D-скелет, траектория, силы, плечи, эталон) | `drawPoseOverlay`: 14 пар, 2 слоя (подложка + cyan), amber-суставы, капсулы углов (Колено/ТБС/Голеностоп/Локоть/Плечо), ось/гриф/траектория/пол/статус, `uiScale`; заглушка без позы | есть; контур эталона поверх видео — частично (DTW/Ghost-ориентир) |
| **B20** | Split-Screen: синхронная 3D-модель с ретаргетингом, вращение 360° на паузе | `Biomechanics3DView` с `retarget` (`world_landmarks` → кватернионы, 35-кость/107), монтируется только при `activeTab === 'scene3d'` | есть |
| **B21** | Ручные инструменты тренера (микрокоррекция, линия пола, угломер, линейка, заметки, лупа) | `applyManualCorrectionWithFrames` (±5 px X/Y, `jointPx`, `barPx`, `barDeltaPx`, `floorLineYPx`), таймлайн; CSV/JSON | частично: угломер/линейка/лупа/заметки — нет |
| **B22** | Live VBT & Audio Biofeedback (30 FPS, голос скорости, Velocity Loss, сигнал глубины, метроном) | `live.ts`: `LiveVbtTracker`, `buildLiveVbtCues`, `planMetronomeCues`, `depthFeedbackCue`; `speakCueQueue` (`HeSpeech` + web fallback); `AudioContext` в жесте; canvas 960×540 | есть логика/тесты; реальное устройство не проверялось |
| **B23** | Thermal & Live Power Guard (пауза 3D, 30→20 FPS на `MODERATE`), RAM ≤250 МБ, Scoped Storage | `liveGuardState` (30→20 MODERATE, 15 SEVERE/CRITICAL/SHUTDOWN, батарея <15% → ≤20; `render3dActive:false`, `lightweightHud:true`), `thermal-native.ts` (`PowerManager`, API 29+, 400 мс), `thermalStatusFromLatency`, `mergeThermalStatus`; сэмплер 640/15/180 | частично: RAM/Scoped Storage на устройстве не измерялись, persistable URI нет (Capacitor); 3D-пауза через Light HUD (Three.js) |

### 4.6 §7 Дополнительные функции (F1–F19)

| ID | Требование docs/1 §7 | Что уже есть в репо | Итерация 11 / статус |
| --- | --- | --- | --- |
| **F1** | VBT-автосегментация повторов (`v_y(t)=0`: старт/разворот/финиш) | `vbt.ts` (`analyzeVbt`), `cv-pipeline.ts` | есть |
| **F2** | Утомление сета: `Velocity Loss %`, RIR, 1ПМ | `vbt.ts`, `store.ts` (`autoregulation`), `planCompetitionAttempts` | есть |
| **F3** | Таймлайн-маркеры дефектов (жёлтый/красный), тап → кадр + кью | `BiomechanicsVideoPanel` (`biomech-video-timeline`, `jumpToDefect`), `detectTechniqueDefects` (`warning`/`danger`) | есть |
| **F4** | Butt Wink: >7.5° при сгибании колена >100° | `scoring.ts` (`BUTT_WINK`, `rules.butt_wink_delta_deg=7.5`), `video-whatif.ts` (`butt_wink` при колене >100°) | есть (7.5° — единый порог) |
| **F5** | Good Morning Squat: ratio 1.75–1.8, падение наклона корпуса >8° | `scoring.ts` `GOOD_MORNING` (ratio по `rules.good_morning_hip_rise_ratio=1.75`, фаза 50–80%) | частично: отдельный критерий «наклон корпуса >8°» не выделен (в комментарии) |
| **F6** | Knee Valgus: >4.5 см / >5° | `scoring.ts` `KNEE_VALGUS`: `kneeValgusDeg > 5` (см × 1.1), только FRONTAL/DIAGONAL/SIDE_FRONT; `video-whatif.ts` `knee_valgus > 5°` | есть (единый порог 5°) |
| **F7** | Heel Lift >1.5 см | `scoring.ts` `HEEL_LIFT` (>1.5 см, danger >3 см); `video-whatif.ts` `heel_lift > 1.5` | есть |
| **F8** | Bilateral Asymmetry L/R (углы, колени, глубина, вальгус, нагрузка; перекос грифа >3°) | `cv-pipeline.ts` `bilateral` (углы коленей, сдвиг таза, наклон плеч, `loadSplit` во фронтальной плоскости), `scoring.ts` `LATERAL_ASYMMETRY` | есть (фронтальная/две проекции) |
| **F9** | What-If оптимизатор под цель (квадрицепс/ягодичные/L4–L5/надколенник) + Ghost | `whatif.ts` (симулятор, 7 legacy), Ghost в 3D; `video-whatif.ts` (итерация 11) + `whatIfPresets` | есть симулятор; Video What-If UI реализован (итерация 11) |
| **F10** | Multi-Rep Fatigue Drift (первый vs последний повтор, совмещение траекторий) | Есть VL по повторам и `rep_metrics`; отдельного детектора «первый vs последний повтор» нет | **нет** — остаётся |
| **F11** | Дневник биомеханики, «До/После», DTW-скраббинг, Golden Reference | `store.ts` (`is_golden_reference`, `setGoldenReference`/`getGoldenReference`), `dtw.ts`, дневник/сессии, `sync.ts` | есть |
| **F12** | Burn-in видео (скелет/силы/траектория) локально | `recordBurnInCanvas` (960×540, 30 FPS, mp4→webm, отмена), `recordBurnInVideo` (`export.ts`, canvas captureStream + MediaRecorder); `drawTelemetryOverlay` | есть (web-запись; Android MediaCodec/Media3 нет) |
| **F13** | PNG/PDF-отчёт (стоп-кадры, Heatmap, радар, VBT, риски) | `export.ts`: `buildReportSvg`, `buildBiomechanicsPdf` (векторный PDF, кириллица→WinAnsi), PNG через canvas, `shareBiomechFile` | есть |
| **F14** | Сырая покадровая телеметрия CSV/JSON (PTS, координаты, углы, моменты, L4–L5, PFJ, VBT, мощность, активации) | `telemetryCsvHeader`/`telemetryRowsToCsv`, `buildAnalysisTelemetryJson` | есть |
| **F15** | Склеенное видео «До/После» бок о бок (Side-by-Side, Media3 Transformer) | `buildSideBySideCompare` (сводка + DTW-note), `SYNC_EXPORT_NOTE` | частично: сводка есть, видео-рендер бок о бок — **нет** |
| **F16** | Safe Zone/Rehab (снижение порогов, shear 1800→1200 Н, колено 95°) | `safe-zone.ts`, `rehab_safe_limits` (`max_shear_force_rehab_newtons: 1200`, `max_knee_flexion_rehab_deg: 95`), зоны `L4_L5`/`L5_S1`/`PATELLOFEMORAL`/`KNEE`/`SHOULDER_IMPINGEMENT`/`ELBOW_LIGAMENTS` | есть |
| **F17** | Closed-Loop: тоннаж по фактическим пучкам + VBT-авторегуляция (вес/RIR) | `closed-loop.ts` (payload `pri`/`volume`), `store.ts` `autoregulation` (VL → дельта веса/RIR); **итерация 12:** все 28 групп полного тела (`BUNDLE_GROUP_TO_PLANNER_MUSCLE`) + точная карта 107 пучков `FULL_BODY_MUSCLES` | есть (итерация 12: новые группы) |
| **F18** | 2-фото скан, архетип, Ape Index, рекомендации | `archetype.ts` (2-фото скан, `ape_index`, пропорции), 2-фото скан в Hub | есть |
| **F19** | Biomechanical Matchmaker (подбор упражнений под пучок/анатомию/rehab, SFR/SMH) | `matchmaker.ts` (SFR, SMH, профиль, rehab-зоны) | есть |

### 4.7 §10 Дисциплины (G1–G4)

| ID | Требование docs/1 §10 | Что уже есть в репо | Статус / остаётся |
| --- | --- | --- | --- |
| **G1** | ББ (§10.2): SMH, пауза vs отбив, Momentum Ratio, Effective TUT (2–4 с), Lengthened Partials, SFR, Stimulating Reps, трос/блок | `bb_profile` (`target_eccentric_sec [2,4]`, `min_pause_stretch_ms 500`, `bounce_accel_threshold_mps2 4.5`, `smh_fiber_length_threshold 0.70`, `max_momentum_ratio_pct 20`, `supports_lengthened_partials`), `disciplines.ts`, `vbt.ts`, `scoring.ts` (`BOUNCE`, `UNCONTROLLED_ECCENTRIC`, `effectiveTutSec`/`stretchTimeSec`), `computeSmhIndex`, кабельные векторы | есть (модель legacy 32 упражнений) |
| **G2** | ПЛ (§10.3): виртуальный судья IPF/WRPF/ФПР, диагностика мёртвой точки, Leverage Maximizer, LVP/1ПМ дня, офлайн аудио-команды | `pl_profile` (`IPF_STANDARD`, `require_parallel_depth`, `min_bench_pause_ms 500`, `max_pause_velocity_mps 0.02`, `detect_hitching_or_ramping`, `enable_audio_commands`), `disciplines.ts`, `vbt.ts` (LVP, `planCompetitionAttempts`), `scoring.ts` (`NO_PARALLEL_DEPTH`, `PAUSE_TOO_SHORT`, `HITCHING`) | есть, кроме аудио-симулятора команд (`Start/Press/Rack/Down`) — **нет** |
| **G3** | ТА (§10.4): 5 фаз, Bar Loop, Scoop/early arm bend >15°, Turnover/Catch Drop, мощность Вт/кг, Split Jerk Dip/Drive, Press-Out IWF | `wl_profile` (`S_CURVE`, `max_bar_loop_cm 6.0`, `early_arm_bend_max_deg 15.0`, `max_catch_drop_cm 12.0`, `detect_press_out_iwf`), `disciplines.ts` (5 фаз), `scoring.ts` (`BAR_LOOP`, `CATCH_DROP`, `PRESS_OUT`, `EARLY_ARM_BEND`), мощность в `vbt.ts`/`simulator` | есть |
| **G4** | Общее (§10.1/§10.5/§10.6): глобальный переключатель ББ/ПЛ/ТА, JSON-профили, каталог 24+, связь с DoD | `disciplines.ts` (`DISCIPLINE_PROFILES`), `scoringWeightsFor`, `BiomechanicsLabHub` переключатель; `exercises.json`: `bb_profile`/`pl_profile`/`wl_profile`/`rehab_safe_limits`/`what_if_knobs`/`geometry_modifiers`/`error_rules`; 32 упражнения | есть (Room→localStorage, см. §5) |

### 4.8 DoD-1..DoD-11: статусы

| ID | Критерий docs/1 | Проверки в репо | Статус 27.12.2026 |
| --- | --- | --- | --- |
| **DoD-1** | Offline-First 100% («В самолёте») | Локальные ассеты/модели; сеть — опциональный `sync.ts`; браузерный QA; полётный прогон на устройстве не выполнялся | **PASS (архитектурно/локально)**; устройство — не проверялось |
| **DoD-2** | 0 файлов Python | `npm run verify:biomechanics` → `0 Python files` | **PASS** |
| **DoD-3** | Сборка APK (`./gradlew assembleRelease` + `test`) | Заменено: `npm run type-check` + `npm run test:biomechanics` + `npm run build`; APK — CI `.github/workflows/android-apk.yml` | **Не применимо локально** (Gradle/NDK-стек); эквивалент TS — PASS при зелёных; APK — **в CI** |
| **DoD-4** | 3D ≥55–60 FPS, `.glb ≤35 МБ`, RAM ≤350–400 МБ, 0 примитивов, raycast | Guard: 109 PBR/107 `muscle_*`/≤35 МБ/0 primitive; тесты raycast/слоёв/dispose; визуальный QA; FPS/RAM Android не измерялись | **Частично** (ассеты/primitive/raycast — PASS; FPS/RAM Android — не измерено) |
| **DoD-5** | CV: 450 кадров 1080p@30 ≤15–25 с | На устройстве не измерялось; сэмплер 640/15 FPS/180 кадров | **Не измерено / не применимо локально** |
| **DoD-6** | Ядро: покрытие ≥85%, погрешность моментов ≤1.5%, Σ `RelativeSharePct`=100%±0.1%, Bottom/Mid/Top, ≤16 мс | 266 тестов движка (11 файлов; на старте итерации 11 было 194); L4–L5 инвариант; Σ=100% в `video-whatif.ts` (тест есть); JaCoCo 85% не настроено; ОД полного тела — 12 суставов конечностей + GRF/CoP (итерация 12), 23 сустава каталога без инерционных моментов; ≤16 мс — бенчмарк итераций 11–12 (медиана, тест проходит) | **Частично** |
| **DoD-7** | ББ/ПЛ/ТА, тросы/блоки, IK — 100% unit-тестов без сети | `engine.test.ts`, `extras.test.ts`, `review-fixes.test.ts`; `disciplines.ts`/`vbt.ts`/`scoring.ts` | **PASS (по unit-тестам)** |
| **DoD-8** | CV в зале (30°, окклюзия, Subject Lock, трекер), Scoped Storage, RAM ≤250 МБ / ≤350–400 МБ | `cv.test.ts` (30°, окклюзия, Subject Lock, трекер, VFR), `extras.test.ts`, `review-fixes.test.ts`; RAM/Scoped Storage на устройстве не проверялись | **Частично** |
| **DoD-9** | Top-Down (L4–L5 инвариант), VFR ≤1.5%, ручная правка, CSV/JSON, 0 TODO/FIXME/NotImplementedError/Math.random | `engine.test.ts`/`review-fixes.test.ts`; guard (58 prod-файлов, 0 маркеров); VFR-тест допускает 15%/20% (цель 1.5% не закрыта) | **Частично** |
| **DoD-10** | Retarget (Two-Bone IK + ROM clamp + SLERP, 0 вывернутых), импортёр `.glb`/манифест, geometry_modifiers, Bilateral L/R, CoP, Matchmaker, Smart Set, Thermal Guard | `full-body-rig.test.ts`, `extras.test.ts`, `review-fixes.test.ts`, `engine.test.ts`; Android ThermalGuard на устройстве не проверялся | **PASS (по тестам)**; Android ThermalGuard — не проверен |
| **DoD-11** | Video What-If Studio: правка всех отделов, onDrag ≤16 мс, неизменность `OriginalTrack`, Gaussian blending, 0 нарушений ROM, MuscleDeltaList/ErrorDiff, Σ=100% | `video-whatif.ts` + `BiomechanicsVideoWhatIfPanel` + Stage-хэндлы + `video-whatif.test.ts` (39, бенчмарк ≤16 мс) + `biomechanics-video-whatif.test.tsx` (9); итерация 12 — замкнутая цепь Two-Bone IK (`closedChainIk`, `solveTwoBoneIk2D`, `residualCm`/`reachClamped`, хват per-arm, UI `whatif-closed-chain`/`whatif-ik-info`) | **PASS** (итерации 11–12): тесты 21/417 passed, QA `biomech-wave12-qa` exit 0; 3D-каскадный FABRIK/многосегментная замкнутая цепь — `requiresEngineExtension`. Итерация 13: 23/450 passed, QA `biomech-wave13-qa` exit 0 (`QA_ISSUES=[]`); итерация 14: 23/460 passed, QA `biomech-wave14-qa` exit 0 (`QA_ISSUES=[]`) |

---

## 5. Расхождения и неясности ТЗ; принятые решения

| # | Расхождение/неясность в docs/1 | Принятое решение |
| --- | --- | --- |
| 1 | **σ Gaussian Blending:** навык `interactive-video-pose-editor` — `σ = 0.25·T_phase`; §5.7 — «±15–30% повторения» | **σ = 0.25·T_phase** по умолчанию (`WHATIF_DEFAULT_PHASE_DURATION_SEC = 2.4`; `phaseDurationSec` можно передать); вес `w(t)=exp(-((t−t0)²)/(2σ²))`; режимы `frame` (w=1 на якоре), `phase` (Gaussian), `set` (w=1 на всём подходе). Зафиксировано в `video-whatif.ts` и тестах |
| 2 | **Butt Wink:** §7.2 — `>7°`; §8.3 `error_rules` — `7.5°`; §6.4 — `>8°` | **7.5°** (`butt_wink_delta_deg`) и только при сгибании колена **>100°**; единый источник — `error_rules`/`WHATIF_ERROR_RULES` |
| 3 | **Вальгус:** §7.2 — `>4.5 см`; §8.3/§6.4 — `>5°` | **5.0°** (`knee_valgus_max_deg`); в `scoring.ts` для см-метрики перевод `см × 1.1`; не смешивать единицы |
| 4 | **Good Morning:** §7.2 — ratio 1.8 и падение наклона корпуса >8°; §8.3 — `good_morning_hip_rise_ratio: 1.75` | **1.75** (`error_rules`); отдельный порог наклона 8° в коде не выделен (зафиксировано честно; при добавлении — только из `error_rules`) |
| 5 | **Дрейф грифа:** §6.4 — допуск RMS 2.5 см (штраф −5/см); §8.3 — `bar_drift_max_cm: 4.5`; WL — `max_bar_loop_cm: 6.0` | Разные величины: **4.5 см** — порог дефекта `BAR_DRIFT` (WL — `BAR_LOOP` 6.0 см), **2.5 см RMS** — допуск скоринга §6.4; в `scoring.ts` используются обе |
| 6 | **Залом кисти:** тест навыка «>40° → нейтраль»; §8.3 — `wrist_extension_max_deg: 25.0` | Порог **25°**; тест стартует с факта >40° и проверяет снятие ошибки |
| 7 | **Elbow Flare:** управление 30–90° (§5.7), импинджмент >75–80° (§6.2/навык), `error_rules` 75° | Диапазон управления **30–90°**, порог ошибки **75°** (`elbow_flare_max_deg`); в `video-whatif.ts` `elbowFlareDeg` — дельта ±60° к факту |
| 8 | **Пронация стопы / Scapular elevation:** §8.3 — `ankle_pronation_max_deg: 8.0`, `scapular_elevation_max_cm: 3.0` | В `ErrorRules`/`WHATIF_ERROR_RULES` пока не заведены (нет расчёта пронации/шрага); при реализации — добавить в единый `error_rules` и тесты; не выдумывать коды ErrorDiff |
| 9 | **`error_rules`:** §8.3 — 14 полей; в репо `ErrorRules`/`exercises.json` — 6–7, `WHATIF_ERROR_RULES` — 9 | Единый источник — `error_rules` §8.3 + `WHATIF_ERROR_RULES` для What-If; третьи копии не плодить; расширение `ErrorRules` синхронно с `build-biomechanics-exercises.mjs`, `video-whatif.ts`, `scoring.ts`, тестами |
| 10 | **Модель MediaPipe:** docs/1 — Pose Landmarker Full/Heavy; в репо — `pose_landmarker_lite.task` (~5.5 МБ) | Оставить lite по умолчанию (бюджет/скорость); Full/Heavy — опция с замером времени/памяти, без молчаливой подмены |
| 11 | **Калман:** docs/1 — 6-state (x,y,z,vx,vy,vz); в репо — `KalmanFilter2D` (x,y,vx,vy) | 2D достаточно для плоскости видео; z не синтезировать; документировано в `biomechanics-cv-video` |
| 12 | **Ракурс 15–45°:** docs/1 — коррекция/диагональ 15–45°; в репо — пороги азимута ≤25° (SAGITTAL) / <65° (DIAGONAL) / иначе FRONTAL | Оставить пороги 25°/65°, диагональ помечать `LOW_PRECISION`, не выдавать за высокоточную |
| 13 | **3D-движок:** docs/1 — Google Filament/SceneView; репо — Three.js WebGL2 PBR | Зафиксировано в `biomechanics-3d-pipeline`: Filament Tools/MCP заменены (PMREM/`RoomEnvironment`, JS-Heatmap, встроенные текстуры, `glb.ts` + Rust-guard) |
| 14 | **Сборка APK:** docs/1 — `./gradlew assembleRelease`/`test`; репо — Vite/TS/Capacitor, APK только CI | DoD-3 адаптирован: `type-check` + `test:biomechanics` + `build` локально; APK — CI `.github/workflows/android-apk.yml`; локально APK не собираем (AGENTS) |
| 15 | **Схема БД:** docs/1 — Room/SQLite (`athlete_anthropometry`, `exercise_biomechanics_config`, `video_analysis_sessions`, `rep_metrics`) | В репо — localStorage-схемы `store.ts` (Golden Reference, сессии, дневник, backup); поля `edited_track_delta_json`/`is_target_cue` добавить в localStorage-сессию при UI-интеграции; Room не вводить |
| 16 | **«24+ упражнения» vs 32; 34 пучка vs 107; 7 legacy-суставов vs 35; 41 группа HQ vs 107** | Не смешивать: 32 упражнения (каталог), физическое ядро — 7 legacy-суставов/34 пучка, слой полного тела — 35/107 (кинематико-нормированный), HQ — 147 структур/41 группа (статическая анатомия). Везде указывать, о каком слое речь |
| 17 | **VBT на VFR:** DoD-9 — ≤1.5%; тест в репо допускает vy <15% / ay <20% | Цель ≤1.5% остаётся открытой (DoD-9 — «частично»); не заявлять PASS |
| 18 | **Smart Set Detector:** docs/1 — обязательная автообрезка; в репо функция есть, но в панели не вызывается | Не выдавать за активную; подключение в `BiomechanicsVideoPanel` — отдельная задача с сохранением PTS |
| 19 | **Video What-If «Two-Bone IK/FABRIK»:** docs/1 — каскадный Full-Body IK; в `video-whatif.ts` — жёсткие 2D-повороты с сохранением длин + ROM clamp | **Итерация 12:** замкнутая цепь `closedChainIk` + `solveTwoBoneIk2D` (Two-Bone IK — эквивалент FABRIK 2 звеньев: кисти на грифе со своим хватом, стопы на опоре, reach-clamp/`residualCm`); `solveTwoBoneIK` в `kinematics.ts` — ретаргетинг/присед; 3D-каскадный FABRIK/многосегментная замкнутая цепь — `requiresEngineExtension` |
| 20 | **DoD-3/4/5/6/8/9/11 локально:** Gradle/NDK/Filament/Android Profiler/MediaPipe-native недоступны или не измерялись | Статусы в §4.8: PASS / частично / не применимо локально / в CI / не измерено; не подгонять под PASS |
| 21 | **Аудио-симулятор ПЛ** (`Start/Press/Rack/Down`), **Side-by-Side видео** (Media3), **Multi-Rep Fatigue Drift**, **кинематическая цепь (Kinetic Chain Leak Detection)**, **ахилл gastro/soleus**, **6-точечный CoP**, **Trendelenburg/FAI**, **лопаточно-грудной ритм 2:1**, **blendshapes** | Не реализованы — перечислены как остающееся; не заявлять готовыми |
| 22 | **Язык/локализация:** docs/1 — RU-термины; в репо RU-база + частичный EN | Сохранять RU как основной язык навыков/доков/UI; ID/термины — англ. (см. `biomechanics-i18n`) |

---

## 6. Чек-лист приёмки итерации 11

**Навыки и документы**

- [x] `.opencode/skills/biomechanics-whatif-editor/SKILL.md` — создан (адаптация `interactive-video-pose-editor`; 2-слойная модель, API `video-whatif.ts`, лимиты, тесты, честные границы).
- [x] `.opencode/skills/biomechanics-3d-pipeline/SKILL.md` — создан (адаптация `filament-3d-anatomy-pipeline`; Three.js WebGL2 PBR, манифест, ассеты, Heatmap, Ghost, ретаргетинг, Rust-guard, бюджеты, замены Filament Tools; без дублирования `body-map`/`biomechanics-3d-ui`).
- [x] `.opencode/skills/biomechanics-stopgate/SKILL.md` — создан (5 этапов, DoD-1..11, команды, формат вердикта, адаптация стека, таблица «docs/1 → репо / статус»).
- [x] `.opencode/skills/biomechanics-engine/SKILL.md` — аддендум «физическое ядро» дописан в конец, существующий текст не удалён.
- [x] `.opencode/skills/biomechanics-cv-video/SKILL.md` — аддендум «on-device CV/VBT» дописан в конец, существующий текст не удалён.
- [x] `docs/BIOMECHANICS-TZ-ADDENDUM-2026-12-27.md` — этот документ.
- [x] `docs/Модуль биомеханики, пучков мышц и видеоанализа (BodyBuildHealth).md` — в конец добавлен `## 12. Аддендум 27.12.2026 (docs/1, итерация 11)` со ссылкой; существующий текст не изменён.
- [x] `docs/BIOMECHANICS-AGENT-SKILLS-MAP-2026-12-25.md`, `docs/biomechanics_integration_plan.md`, `docs/biomechanics-execution-report.md` — обновляет lead (worker не трогает).
- [x] `npx prettier --write` / `--check` по `.opencode/skills/**/SKILL.md`; markdown-структура корректна; нет незавершённых заглушек; язык — русский (ID/термины — англ.).

**Код и проверки (итерация 11 / lead)**

- [x] `video-whatif.ts`: API (экспорт из `index.ts`; см. `biomechanics-whatif-editor`), экспорт в `index.ts`, 0 `Math.random`/`TODO`/`FIXME`/`NotImplementedError`.
- [x] `video-whatif.test.ts` (или эквивалент): жим (локти 80°→50°, кисть 40°→нейтраль), присед (Butt Wink/вальгус/пятка), тяга (локти/грудной отдел), неизменность `OriginalTrack`, плавность Gaussian (≤1 мм между кадрами), детерминизм, 0 нарушений ROM (`romClamped`), Σ `relativeSharePct` = 100.0±0.1, пресеты, round-trip `biomechanics.whatif.v1`, бенчмарк 100 drag ≤16 мс/кадр.
- [x] UI «Править технику (What-If)» в `BiomechanicsVideoPanel`/`Stage`/`Overlay` (+ тест в `biomechanics-video-studio.test.tsx`): манипуляторы, Ghost, панель «Факт → Правка» (топ-4 + полная таблица), ErrorDiff, Undo/Redo/сброс, «Сохранить как целевой ориентир», сохранение `edited_track_delta_json`/`is_target_cue`, пустое состояние `feasible: false`.
- [x] `npm run type-check` — зелёный; `npm run type-check:tests` — все файлы биомеханики 0 ошибок (вкл. исправленные `biomechanics-clip-editor.test.tsx` и `biomechanics-talktofit-player.test.tsx`), общий exit 1 только из-за чужих тестов вне биомеханики (7 файлов / 12 диагностик на 28.12.2026: `cloud-kv-pull-timeout`, `clinical-risk-scores`, `risk-course-drug`, `manual-audit-export-volume-2026-12-27`, `wake-lock-native`, `exercise-lab-arm-catalog-2026-12-27`, `video-capture-card-desktop`; состав чужих тестов может меняться).
- [x] `npm run test:biomechanics` — зелёный (итерация 11 — 21 файл / 393 теста; итерация 12 — 21 файл / 417 тестов; итерация 13 — 23 файла / 450 тестов; итерация 14 — 23 файла / 460 тестов, passed; итерация 15 — 28 файлов / 547 тестов, passed; pretest собирает TalkToFit-ассеты).
- [x] `npm run verify:biomechanics` — зелёный: 0 Python; 64 prod-файла (итерация 15) без маркеров/`Math.random(`; каталог 32; манифест 35/107; GLB/HQ валидны; CC BY 4.0; human-muscle-rig 4/4 примитива / 118 суставов.
- [x] `npm run verify:apk-design` — зелёный (UI-правки).
- [x] `cargo test --manifest-path tools/he-verify/Cargo.toml` — зелёный (если менялся Rust-guard).
- [x] `npm run build` — exit 0 (если менялся бандл; долгий, фиксировать время/итог).
- [x] Браузерный QA 390×844 и 1440×900: видео-студия + What-If, Ghost/Split-Screen, панель не перекрывает атлета, светлая/тёмная/AMOLED, reduced-motion, реальные данные/пустые состояния/ошибки; скриншоты в `%TEMP%`.
- [x] Android APK — только CI `.github/workflows/android-apk.yml` (workflow_dispatch/тег); локально APK не собирался.
- [x] `git status` — изменены только разрешённые файлы; чужие WIP не тронуты; ничего не закоммичено.

**Критерии DoD-11 (приёмка этапа 4)**

- [x] Правки по всем отделам тела (стопы/каблук, колени, таз/позвоночник, лопатки/плечи/локти/запястья, сплайн грифа).
- [x] `onDrag` ≤ 16 мс (60 FPS) — подтверждено бенчмарком, числа в отчёте.
- [x] `OriginalTrack` неизменяем; `factPose`/входные массивы не мутируются.
- [x] Gaussian Temporal Blending плавный (σ = 0.25·T_phase; 0 скачков > 1 мм между кадрами).
- [x] 0 нарушений ROM Clamping (`romClamped` фиксирует клампы).
- [x] `MuscleDeltaList` детерминирован: автосортировка «Больше → Меньше», топ-4 + полная таблица, «было % → стало %», ±Δ%, ±Δ Н·м, Σ = 100.0% (±0.1).
- [x] `ErrorDiff` детерминирован: `resolved`/`introduced` по 9 кодам `WHATIF_ERROR_RULES`.
- [x] JSON `biomechanics.whatif.v1` (build/parse round-trip) и сохранение как целевой ориентир работают.

**Итерация 11 — финальный прогон после ревью-фиксов (27.12.2026):** `npm run test:biomechanics` → `Test Files 21 passed (21)`,
`Tests 393 passed (393)` (движок 10/222: `video-whatif` 28 + UI 11/171: `biomechanics-video-whatif` 7);
`npm run type-check` (tsgo) exit 0; `npm run verify:biomechanics` OK (57 prod-файлов); `npm run verify:apk-design` OK;
`cargo test --manifest-path tools/he-verify/Cargo.toml` → 26 passed (17 `biomechanics` + 9 `desktop_ci`);
прямой `vite build` exit 0 (`PWA v1.0.3 generateSW precache 385 entries (97394.06 KiB)`); QA `biomech-wave11-qa`
(390×844 / 1440×900) exit 0, `QA_ISSUES=[]`; изолированный worktree застейдженного дерева — `type-check` 0,
21/393 passed, `verify:biomechanics`/`verify:apk-design` OK. **Финальный чистый worktree HEAD `e63246b41`
(до коммита с тип-фиксами):** полный `npm run build` — exit 0 (`✓ built in 1m 22s`; sync OK:
exercise-media 183 файла / 32.12 MiB, exercise-catalog-media 773 файла / 204.96 MiB,
biomechanics-talktofit 104 файла / 15.03 MiB; PWA 384 entries / 97418.35 KiB). `npm run type-check:tests`
в рабочем дереве с двумя тип-фиксами — все файлы биомеханики 0 ошибок, общий exit 1 только из-за чужих
тестов вне биомеханики (`cloud-kv-pull-timeout`, `risk-course-drug`, `manual-audit-export-volume-2026-12-27`,
`exercise-lab-arm-catalog-2026-12-27`). Ревью: #1 fix-first (все P1/P2 исправлены), #2 — P2 (радиус зоны
хэндла < 44 CSS px) исправлен, #3 — P2 закрыт, новых P0/P1/P2 нет. Независимый verifier (чистый checkout
застейдженного индекса) — **PASS**: `type-check` 0, `test:biomechanics` 21/393 passed, `verify:biomechanics` OK
(57 prod), `verify:apk-design` OK, `git diff --cached --check` чист вне `docs/1/*.md` (исходники verbatim),
остатков TODO/FIXME/console/пустых catch нет. Финальный QA на этой полной сборке (390×844 / 1440×900) —
exit 0, `QA_ISSUES=[]` (10 секций, заголовок `Open Anatomy 3D` из HEAD, 3 подрежима video, медиатека 681,
What-If 32 range/11 пресетов/6 хэндлов, `Факт → Правка: локоть 19° → 14° (−5.0°)`).

**Итерация 12 — P1-закрытие (28.12.2026):** замкнутая цепь Two-Bone IK в What-If (`closedChainIk`, `solveTwoBoneIk2D`,
цели per-arm, хвост Gaussian, честная нейтрализация hip/knee/ankle/heel в 2D), обратная динамика/GRF/CoP полного тела
(`summarizeFullBodyDynamics`: 14 сегментов de Leva 1996, `segmentInertiaKgM2`, конечные разности, 12 суставов с инерцией)
+ карточка `motion-dynamics-summary`, Closed-Loop на 28 группах. `npm run test:biomechanics` → `Test Files 21 passed (21)`,
`Tests 417 passed (417)` (движок 10/242: `video-whatif` 39, `full-body` 50, `extras` 9; UI 11/175:
`biomechanics-motion-sim` 26, `biomechanics-video-whatif` 9); `npm run type-check` exit 0; `npm run verify:biomechanics`
OK (57 prod); `npm run verify:apk-design` OK; `cargo test` 26 passed (17 + 9 `desktop_ci`).
**Итерация 12 — финальный чистый worktree (коммит-кандидат `a78be4452`, 33 файла):** `npm run type-check` exit 0;
`npm run test:biomechanics` → `Test Files 21 passed (21)`, `Tests 417 passed (417)`; полный `npm run build` — exit 0
(`✓ built in 1m 14s`; sync OK: exercise-media 183 файла / 31.37 MiB, exercise-catalog-media 773 файла / 211.84 MiB,
biomechanics-talktofit 104 файла / 15.03 MiB; `PWA v1.0.3 generateSW precache 385 entries (97451.51 KiB)`); QA
`biomech-wave12-qa` (390×844 / 1440×900) exit 0, `QA_ISSUES=[]` (`whatif-closed-chain` `aria-pressed=true`, строка
`Two-Bone IK: руки 2 · ноги 2 · невязка 0.0 см`, summary «Замкнутая цепь (Two-Bone IK): руки 2, ноги 2, невязка 0.0 см.»;
после reset — `Правок: 0`, `ikPressed=false`; карточка `motion-dynamics-summary`: 12 суставов, пик вертикальной GRF 695 Н,
размах CoP x 0.815 м, пик ускорения ЦМ 8.18 м/с², кадров 101, note «Модельная оценка…»; overflow страницы 0; 10 секций;
медиатека 681 из 681). Ревью: #1 fix-first → все P0–P2 закрыты и перепроверены (повторный просмотр — P0–P2 нет, ship;
P3 закрыты: инерция через `segmentInertiaKgM2`, finite-guard, история итерации 11 = 21/393). Независимый verifier (чистый worktree `a78be4452`): **все гейты PASS** — `type-check` exit 0, `test:biomechanics`
21/417 passed, `verify:biomechanics` OK (57 prod), `verify:apk-design` OK, `cargo test` 26 (17 + 9), build exit 0,
QA exit 0 / `QA_ISSUES=[]`, `dist` 2010 файлов / 548.81 MiB, commit — ровно 33 файла без чужих; замечания по двум
устаревшим счётчикам (`MAP` — `video-whatif` 35 → 39; exec — исторический `motion-sim` 26 → 24) исправлены;
`type-check:tests` — 0 ошибок в биомеханике, exit 1 из-за 7 чужих тестовых файлов (12 диагностик на 28.12.2026;
`clinical-risk-scores.test.ts` пришёл из `6d223c419`, `wake-lock-native.test.tsx` и `video-capture-card-desktop.test.tsx` — из `de1b5b601`; состав чужих тестов может меняться).

**Итерация 13 — P1-слой полного тела (28.12.2026):** `evaluateFullBodySafeZone` (только суставы с заданными лимитами;
остальные `unassessedJoints`, не PASS; при `active=false` `assessedJoints` пуст) + `TechniqueSample.jointAngles`/`targetJointForJoint`; `computeCvFullBodyMetrics`/
`summarizeCvFullBodyMetrics` (`CvAnalysisResult.fullBodyMetrics`, карточка `biomech-cv-full-body`, в JSON-экспорт добавлено
`fullBodyMetrics`); RU/EN-слой `BiomechanicsI18n.ts` (263 ключа; LabHub/MotionSim/WhatIfPanel/MediaLibrary, RU-fallback);
библиотека MovementSimSpec (+`barbell-back-squat`, `barbell-bench-press`, `barbell-deadlift`; всего 5, CLI OK).
`npm run type-check` exit 0; `npm run test:biomechanics` → `Test Files 23 passed (23)`, `Tests 450 passed (450)` (движок 11/265:
`cv` 22, `engine` 34, `motion-specs` 6; UI 12/185: `biomechanics-i18n` 9, `biomechanics-video-studio` 25); `verify:biomechanics` OK
(58 prod); `verify:apk-design` OK; `cargo test` 26 (17 + 9). Ревью #1 (fix-first, P0/P1 нет): P2 закрыты —
`evaluateFullBodySafeZone` при `active=false` → `assessedJoints=[]`; лимит компрессии не ослабляет базу (`Math.min`);
CV-асимметрия — только по сырым 2D-углам и при visibility ≥0.5; в списке пучков Motion Studio `roleLabel/regionLabel/modeLabel`
получают `locale`; EN-тест вкладки «Пучки»; уточнены формулировки навыка i18n и заголовок плана. **Финальный чистый worktree (HEAD `de1b5b601` + 42 наших файла; внешние коммиты `d282ab43c`/`ada0b21d6`/`de1b5b601` наших файлов не пересекают):** `npm run type-check` exit 0; `npm run test:biomechanics` →
`Test Files 23 passed (23)`, `Tests 450 passed (450)`; полный `npm run build` — exit 0 (`✓ built in 1m 2s`; sync OK:
exercise-media 183 файла / 31.37 MiB, exercise-catalog-media 773 файла / 211.84 MiB, biomechanics-talktofit 104 файла / 15.03 MiB;
`PWA v1.0.3 generateSW precache 386 entries (97567.30 KiB)`; `IT13_BUILD_EXIT=0`); QA `biomech-wave13-qa` (390×844 / 1440×900) exit 0
(`IT13_QA_EXIT=0`),
`QA_ISSUES=[]`: новая карточка `biomech-cv-full-body` (`card:true`, 6 строк `biomech-cv-fb-*`, note «Без порогов и вердикта,
не диагноз…»), EN-локаль (`<html lang="en">`, header «🧬 Biomechanics · muscle bundles · video analysis…», `sim` → «3D simulator»,
`video` → «My video», `motion-region-summary` «Region summary · 8 regions…»), регрессий нет (`whatif-closed-chain` pressed,
«Two-Bone IK: руки 2 · ноги 2 · невязка 0.0 см», reset `ikPressed=false`; `motion-dynamics-summary` 12 суставов, GRF 695 Н,
CoP 0.815 м, 101 кадр; overflow 0; медиатека 681/681). Независимый verifier (повторная проверка после фиксов ревью): **PASS** — 42 наших файла без чужих правок; worktree `de1b5b601` + 42 файла:
`type-check` 0, `test:biomechanics` 23/450, `verify:biomechanics` OK (58 prod), `verify:apk-design` OK; build2 `✓ built in 1m 2s` /
PWA 386 entries (97567.30 KiB) / `IT13_BUILD_EXIT=0`; QA `biomech-wave13-qa` `QA_ISSUES=[]` / `IT13_QA_EXIT=0` (390×844 и 1440×900);
`type-check:tests` — 0 ошибок в биомеханике (12 диагностик в 7 чужих тестовых файлах); `cargo test` — 26 passed (17 + 9 `desktop_ci`, прогон в main-дереве);
статически подтверждены null при visibility<0.5, сырые 2D-углы асимметрии, `active=false` → `assessedJoints=[]`, 263 ключа словаря без кириллицы; P0–P2 нет.

**Итерация 14 — библиотека MovementSimSpec в Motion Studio, CV-метрики в CSV/JSON, RU/EN CV-студии (28.12.2026):**
селектор 5 FULL_BODY-спек в Motion Studio (`motion-spec-select`/`motion-spec-listbox`/`motion-spec-option-<slug>`/`motion-spec-title`;
дефолт `straight_punch_right` без изменений; переключение пересчитывает кадры/фазы/пучки/сводки; клавиатура, клик-вне и focusout;
EN — `titleEn`), `CvTelemetryRow` +6 колонок `fullbody_*_deg` (CSV-хвост + JSON `frames`, null → пустая ячейка), RU/EN для
`BiomechanicsVideoPanel` (словарь 263 → 399 ключей; движковые `verdict`/`noteRu`/`message`/`nameRu` остаются RU).
`npm run type-check` exit 0; `npm run test:biomechanics` → `Test Files 23 passed (23)`, `Tests 460 passed (460)` (движок 11/266:
`cv` 23; UI 12/194: `biomechanics-motion-sim` 33, `biomechanics-video-studio` 27); `verify:biomechanics` OK (58 prod);
`verify:apk-design` OK; `cargo test` 26 (17 + 9). Ревью #1 — **ship** (P0–P2 нет; P3 закрыты: `'фазы'` → `'phase'`,
focusout-закрытие списка спек, тест клика-вне/ухода фокуса/сохранения фазы; `degText` возвращает «—» — не RU-утечка).
**Финальный чистый worktree (HEAD `c53dff78d` + 9 наших файлов):** `npm run type-check` exit 0; `npm run test:biomechanics` → 23/460 passed;
полный `npm run build` — exit 0 (`✓ built in 1m 34s`; sync OK: exercise-media 183 файла / 31.37 MiB, exercise-catalog-media 773 файла / 211.84 MiB,
biomechanics-talktofit 104 файла / 15.03 MiB; `PWA v1.0.3 generateSW precache 386 entries (97645.07 KiB)`; `IT14_BUILD_EXIT=0`);
QA `biomech-wave14-qa` (390×844 / 1440×900) exit 0 (`IT14_QA_EXIT=0`), `QA_ISSUES=[]`: селектор спек (`specSelector.trigger=true`,
5 опций `motion-spec-option-*`, дефолт «Прямой удар правой рукой…», 31 пучок; после выбора `barbell_back_squat_high_bar` — «Приседание со
штангой на спине (High-Bar)…», 40 пучков, `data-value=barbell_back_squat_high_bar`, сводки на месте), карточка `biomech-cv-full-body`
(`card:true`, 6 строк), EN-локаль (`<html lang="en">`, «3D simulator», «My video», «Region summary · 8 regions…»), регрессий нет
(`whatif-closed-chain` pressed/0.0 см, `motion-dynamics-summary` 12 суставов, overflow 0). Независимый verifier: **PASS по коду/тестам/guard'ам/QA/scope** (повторно: `type-check` 0, `test:biomechanics` 23/460, `verify:biomechanics` OK
(58 prod), `verify:apk-design` OK, worktree SHA-256 9 файлов == main, `type-check:tests` 0 ошибок в биомеханике (12 в 7 чужих файлах),
`git diff --check` чисто, остатков нет; `cargo test` 26 passed (17 + 9 `desktop_ci`) — прогон lead в main-дереве); 4 док-неточности
(разбивка UI 26/25 вместо 33/27 в exec/MAP, исторический блок MAP (450/265/185), «после итерации 13» → 14 в addendum) исправлены.

**Итерация 15 — de Leva Table 4 + срединная голова, ROM-справочник, реестр PCSA/Fmax, живой риг HMR, RU/EN панелей (28.12.2026):**
`DE_LEVA_BODY` = de Leva 1996 Table 4 (M/F, 3 радиуса; `gyrationRatio` = Transverse r/ML; `segmentInertia3DKgM2`; `DE_LEVA_TRUNK_PARTS` сохранены как источник), gravity/dynamics — 13 строк
(12 суставов конечностей + `CRANIO_CERVICAL` MIDLINE; `sideLabel` срединная/midline), ROM-справочник 33/65 DOF (18 источников; `rom-reference.ts`, колонка «ROM-ориентир» в Motion Studio,
не норматив), реестр PCSA/Fmax/Lopt 58/73 proposed-пучков (289 значений; `muscle-source-registry.ts`; 15 `NOT_FOUND`), live-риг `human-muscle-rig` v1.2.0 (GLB M/F 2.17/2.19 МБ, LBS, 118 суставов,
8 клипов; карта 28/28 групп движка / 102/107 пучков; `BiomechanicsLiveAnatomy3D` + `anatomy-mode-live` в AnatomyPanel; HQ по умолчанию не изменён), Rust-guard `check_human_muscle_rig` (`extensionsRequired` + слои-материалы muscles/bones/connective/shell + >35 МБ; +11 Rust-тестов), `noteEn` заметок gravity/dynamics (RU/EN),
RU/EN остатка панелей (VideoStage/Overlay/VideoPanel-canvas, Poses + `biomechanics-poses-en.ts` 63, ClipEditor + `biomechanics-clip-en.ts` 47/`clipEnWarning` + Armlifting/`biomechanics-armlifting-en.ts` 276 + ArmPanelShared, 3DView/FullBody3D/TalkToFit, AnatomyPanel HQ EN + live).
`npm run type-check` exit 0; `npm run test:biomechanics` → `Test Files 28 passed (28)`, `Tests 547 passed (547)` (движок 14/315: `core` 21, `full-body` 51,
`human-muscle-rig` 11, `rom-reference` 20, `muscle-source-registry` 13; UI 14/232: `biomechanics-motion-sim` 35, `biomechanics-live-anatomy` 10, `biomechanics-3dview-en` 4, `biomechanics-video-studio` 32,
`biomechanics-poses-panel` 50, `biomechanics-clip-editor` 14, `biomechanics-talktofit` 9, `biomechanics-open-anatomy` 16); `verify:biomechanics` OK (64 prod-файла, `human-muscle-rig.glb 4/4 примитивов / 118/118 суставов скина OK`);
`verify:apk-design` OK; `cargo test` 37 passed (28 `biomechanics` + 9 `desktop_ci`). Ревью/верификация: Независимый verifier: по коду/тестам/guard'ам/QA/scope — **PASS** (`type-check` 0; `test:biomechanics` 28/547; `verify:biomechanics` OK — 64 prod в чистом worktree, 65 в main из-за чужого `arm-muscle-meshes.ts`; `verify:apk-design` OK; Prettier/`git diff --check` чисто; 0 остатков в новых prod-файлах; DE_LEVA Table 4, 13 строк/`noteEn`, ROM 33/65/62/18 и freeze, реестр 58/73/289/15, HMR 28/28 и 102/107, QA `report.json` `issues: []`, EN-блоки — сверены; `cargo test` — статически 28+9=37 и по логу lead `37 passed`, shell у verifier отклонял cargo). 6 док-расхождений (невычищенный плейсхолдер; исторические блоки итерации 13 в addendum/exec/plan, где `biomechanics-i18n` 9 было заменено на 13; `= 314` в engine; «29 суставов» в de Leva-справочнике; размер `ARMLIFT_EN_DICT` 256→276) исправлены lead'ом после отчёта..

---

## 7. Связанные документы

- `docs/Модуль биомеханики, пучков мышц и видеоанализа (BodyBuildHealth).md` — действующее ТЗ (раздел 12 — ссылка на этот аддендум).
- `docs/1/` — 3 исходных документа (ТЗ, промт, навыки) — не изменялись.
- `docs/biomechanics_integration_plan.md`, `docs/biomechanics-execution-report.md`,
  `docs/BIOMECHANICS-AGENT-SKILLS-MAP-2026-12-25.md` — обновляет lead (вне зоны worker-а).
- `docs/BIOMECHANICS-3D-VIDEO-TOOLKIT-2026-12-27.md` — 3D-ролик/клип-редактор и 3D/видео-инвентарь.
- Навыки: `.opencode/skills/biomechanics-whatif-editor/SKILL.md`, `biomechanics-3d-pipeline`,
  `biomechanics-stopgate`, `biomechanics-engine` (аддендум), `biomechanics-cv-video` (аддендум),
  `biomechanics-motion-sim`, `body-map`, `biomechanics-3d-ui`, `biomechanics-testing-qa`,
  `biomechanics-safety-medical`.

---

## Итерация 16 (28.12.2026) — что изменилось после этого документа

- **Prod-файлы/guard:** `verify:biomechanics` — **66 prod-файлов** (в итерации 15 — 64 в чистом worktree / 65 в main из-за чужого `arm-muscle-meshes.ts`; теперь файл в HEAD, а `hmr-retarget.ts` — наш): движок 38 TS (вкл. `hmr-retarget.ts`, `clip-edit.ts`, `video-whatif.ts`, `rom-reference.ts`, `muscle-source-registry.ts`, 4 файла `talktofit-player/`), data 4 `.ts` (`arm-anatomy-map`, `arm-muscle-meshes`, `human-muscle-rig-map`, `open-anatomy-map`), UI 20 (18 `Biomechanics*.tsx` + `BiomechanicsVideoOverlay.ts` + `BiomechanicsI18n.ts`; новые lowercase-модули `biomechanics-*.ts` guard-регексом `Biomechanics[A-Za-z0-9]*` не считаются), scripts 3, core 1 (`thermal-native.ts`).
- **HMR-ретаргет (`src/engines/biomechanics/hmr-retarget.ts`):** приближённый aim-ретаргет кадров полного тела (35 суставов) на живой LBS-риг `human-muscle-rig` v1.2.0 (HMR, 118 костей): 22 aim-кости (`HMR_RETARGET_BONES`: spine_01..05, neck_01/02, head, upper_arm_l/r, forearm_l/r, hand_l/r, thigh_l/r, shin_l/r, foot_l/r, toes_l/r), 16 из 35 ID каталога задают цели (`HMR_SUPPORTED_JOINTS`), 19 не поддержаны (`HMR_UNSUPPORTED_JOINTS`); rest-позиции HMR (CC BY 4.0, robin38n/human-muscle-rig; метаданные `joints[].position`, в репо JSON не входит — константы вшиты), координаты кадра `(x вперёд, y вверх, z вправо) → HMR (−z, y, x)`; позвоночник — 5 сегментов передискретизацией ломаной SACROILIAC→LUMBAR_L4_L5→LUMBAR_SPINE→THORACIC_SPINE→CERVICAL_SPINE, шея `neck_01`/`neck_02`/`head`, рука SHOULDER→ELBOW→WRIST→FINGER_MCP, нога HIP→KNEE→ANKLE→MTP→TOE_IP; `pelvisPosition` = rest pelvis (0, 0.855019, 0.037071) + масштаб (1.71/H) × дельта середины HIP L/R от нейтрального hipY модели, clamp ±0.4 м; root/groundOffset не трогаются, таз не вращается, промежуточные girdle/shoulder/acromion/clavicle/scapula/radius — identity; мышцы/Heatmap не ретаргетятся (LBS-скиннинг HMR); `retargetFullBodyFrameToHmr(frame, anthropometry?)`, `retargetHmrForMotionSpec(spec, phasePct, anthropometry?)` (`Math.round(clamp(phase))` → `simulateFullBodyMotion` 1 кадр, эквивалент `simulateFullBodyCurve(stepPct:1)`), `HMR_RETARGET_NOTE_RU/_EN` («16 из 35 / 19 не поддержаны, не суставная точность, не диагноз»), `quatAngleDeg`, `HMR_REST_POSITIONS`, `HMR_REST_PELVIS`, `HMR_HEIGHT_M=1.71`, `HMR_PELVIS_CLAMP_M=0.4`, `HmrExternalPose { quaternions: Record<string, [x,y,z,w]>, pelvisPosition? }`; детерминизм, без `Math.random`/`Date.now`, вход не мутируется. UI: `BiomechanicsLiveAnatomy3D` — `externalPose?: HmrExternalPose | null` → `data-pose-source` (фактический источник: externalPose → motion; клип в GLB и не `prefers-reduced-motion` → clip; иначе rest; проп `poseSource` удалён; `reducedMotion` статическую позу не блокирует); `BiomechanicsAnatomyPanel` — `live-anatomy-pose-controls` (`live-anatomy-pose-toggle` `aria-pressed`, `live-anatomy-spec-select` + `live-anatomy-spec-option-<slug>` для 5 FULL_BODY-спек, `live-anatomy-pose-phase` 0–100, `live-anatomy-pose-reset`, `live-anatomy-pose-note` RU/EN; выбор клипа/«Покой» и reset выключают позу; опциональный `anthropometry`).
- **PCSA/Fmax в Motion Studio:** `biomechanics-muscle-source.ts` — `formatMuscleSourceBlock(bundleId, 'ru'|'en')` → `{ kind: 'SOURCED'|'NOT_FOUND'|'NOT_IN_REGISTRY', title, coverageLine, disclaimer, rows[], notFoundText? }`; порядок PCSA_CM2 → FMAX_N → OPTIMAL_FIBER_LENGTH_M → MOMENT_ARM_MM → VOLUME_CM3 → FASCICLE_LENGTH_M → PENNATION_RAD; значения `String(value)` без переокругления, `± sd`, единицы cm²/cm³; sourceText = компактный citation.label + `DOI`/`PMID` + короткая оговорка выборки `sample` (голова до « — »/«;», ≤90 символов; напр. `n=1 (single 104-year-old cadaver)` у Ruggiero 2016) + muscleName (без URL); покрытие `MUSCLE_SOURCE_COVERAGE` (58/73, 289, 14); existing-пучки вне 73 proposed → `NOT_IN_REGISTRY` (не «нет данных»); «справочно — не используется в активации и скоринге». UI: блок `motion-muscle-source` в `motion-selected-muscle` только на «Сводке» (`data-source-status`, `motion-muscle-source-row` с `data-metric`, `motion-muscle-source-empty`/`-coverage`/`-disclaimer`).
- **ROM 35/65:** `full-body-rom-reference.json` — 35 DOF из 65 (22 сустава), 66 направлений, 20 источников, 30 DOF без проверенных данных. Новые источники: `yamada2025` (Yamada T. et al., Spine Surg Relat Res 9(1):87–92, 2025, DOI 10.22603/ssrr.2024-0087, PMID 39935984, PMC11808234; 639 бессимптомных добровольцев 20–79 лет; flexion-extension рентгенография в положении лёжа; Table 2 L4/5 по Pfirrmann: M grade 1 12.9±4.1° … grade 5 8.6±3.7°, F 14.7±5.1° … 8.9±4.1°; полный текст проверен) → `LUMBAR_L4_L5.flexion_extension` (2 направления: male/female grade 1, note с остальными grade); `tani2023` (Tani T. et al., Int J Comput Assist Radiol Surg 18(1):79–84, 2023, DOI 10.1007/s11548-022-02806-w, PMID 36565369, PMC9883344; upright MRI лёжа→стоя, n=19 (10M/9F, средний возраст 23.9); сагиттальная ротация КПС: M −0.9±0.7°, F −1.7±0.8°, половой диморфизм p=0.04; abstract проверен через Europe PMC) → `SACROILIAC.nutation_counternutation` (значения по модулю 0.9±0.7 и 1.7±0.8, знак «минус = задняя ротация» в note; нагрузочный ответ/суррогат, не произвольная ROM; mode UNSPECIFIED). `rom-reference.ts` не менялся (coverage вычисляется из данных); реестр заморожен.
- **EN движка/What-If/Video:** `biomechanics-labhub-en.ts` (EN-ветка секций sim/optimize/match/diary LabHub: `translateDefect`/`translateDefectMessage`/`translateDefectCue`/`translateDefects`, `translateCoachVerdict` (=`translateScoringVerdict`), `translateRecommendations`/`translateRecommendationLine`, `translateSafeZone` (+message/flags/advice/noteRu полного тела), `translateWhatIfRecommendation`/`translateWhatIfMessage`, `translateArchetype`/`translateArchetypeMessage`, `translateMatchmaker`/`translateMatchmakerItem`/`translateMatchmakerString`, `translatePlannerLabel`, `translateLoopMessage`/`translateLabhubMessage`, `LABHUB_EN_DICT`, `BUNDLE_NAME_EN`/`BUNDLE_INFO_EN` (34 пучка), `bundleDisplayName`/`bundleDisplayInfo`, `exerciseDisplayName`, `labhubUnit`, `labhubT`; RU → исходная строка байт-в-байт, неизвестное → RU-fallback; `translateCoachVerdict` учитывает нижний регистр cue в `loss` через `SCRIPTED_CUE_LOWER_EN`; `data-testid="biomech-sim-verdict"`; движковые RU-поля/JSON-экспорт/PDF/SVG не менялись); `biomechanics-video-whatif-en.ts` (`WHATIF_UI_EN` 72 ключа — охваты, 26 параметров, группы, быстрые суставы, подсказки, единицы, 11 пресетов label+description, `parameters.noteRu`; `WHATIF_MUSCLE_NAME_EN` 32, `WHATIF_GROUP_EN` 15, `WHATIF_ERROR_LABEL_EN` 9, `WHATIF_ERROR_THRESHOLD_EN` 8, `whatifSummaryEn`/`whatifNoteEn`/`whatifParamsNoteEn`/`whatifMuscleNameEn`/`whatifGroupEn`/`whatifErrorLabelEn`/`whatifErrorThresholdEn`/`whatifUiEn`); движок `video-whatif.ts` не менялся (RU-поля и JSON `biomechanics.whatif.v1` — RU by design); `BiomechanicsVideoPanel.tsx` — `videoCalibrationNoteEn` (диск/рост/отрезок), `videoOcclusionMessageEn` (3 варианта), `videoGuardReasonEn` (4 варианта, суффикс низкого заряда), `videoDualSummaryEn` (`analyzeDualProjection().summary`), EN-имена пучков через `nameLatin`, вердикт/дефекты/Safe Zone через `translateCoachVerdict`/`translateDefectMessage`/`translateDefectCue`/`translateSafeZone` (вкл. статус `jumpToDefect`). Честный RU-остаток: `noteRu`/`summaryRu` полного тела, warnings cv-pipeline и voice/live cue, `name_ru` упражнений, экспорт CSV/JSON/PDF/SVG, скрытые панели, неизвестные шаблоны → RU-fallback, экспорт «Поз» JSON/CSV, HQ-подписи `open-anatomy-map`.
- **σ provenance:** `anthropometry.ts` — только комментарий-provenance у `MUSCLE_SPECIFIC_TENSION_N_PER_CM2 = 30` (значение НЕ менялось): Erskine 2009 (Eur J Appl Physiol, DOI 10.1007/s00421-009-1085-7, PMID 19468746; in vivo m. quadriceps femoris, n=27, 30 ± 5 Н/см²); единого σ нет: Arnold 2010 / Wickiewicz 1983 через Montefiori 2020 (DOI 10.1371/journal.pone.0242973) — 61 Н/см²; Maganaris 2001 (PMID 11181594) soleus/TA in vivo 15.0–15.5 Н/см²; O'Brien 2010 (PMID 19748968) quadriceps ~55–60 Н/см²; реестр PCSA/Fmax справочный, к активации не подключён.
- **Тесты/прогоны:** `package.json` `test:biomechanics` дополнен `biomechanics-labhub-en.test.tsx` (20), `biomechanics-muscle-source.test.ts` (8), `biomechanics-video-whatif-en.test.tsx` (6); новый `hmr-retarget.test.ts` (14); `rom-reference.test.ts` 20 → 22, `biomechanics-live-anatomy.test.tsx` 10 → 15, `biomechanics-motion-sim.test.tsx` 35 → 37, `biomechanics-video-studio.test.tsx` 32 → 34. Итого **32 файла / 606 тестов** (движок 15/331 + UI 17/275), `type-check` exit 0, `verify:apk-design` OK, Prettier/`git diff --check` чисто, `cargo test` 37 passed (28 + 9 `desktop_ci`).
