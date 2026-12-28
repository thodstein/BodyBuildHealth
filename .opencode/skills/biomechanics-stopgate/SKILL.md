---
name: biomechanics-stopgate
description: 'Stop-Gate протокол и приёмка DoD-1..DoD-11 модуля биомеханики BodyBuildHealth (адаптация android-quality-stopgate из docs/1 под TS/React/Three.js/Capacitor): 5 этапов (0 ассеты/архитектура, 1 физика, 2 CV, 3 3D, 4 интерактивный редактор), реальные команды репо (type-check, test:biomechanics, verify:biomechanics, verify:apk-design, cargo test he-verify, build, prettier, браузерный QA 390×844/1440×900, APK только через CI), запрет Python/TODO/FIXME/Math.random, бюджеты/лимиты, формат вердикта PASSED/BLOCKED (Stage X) и таблица «требование docs/1 → чем закрыто / статус».'
---

# Biomechanics Stop-Gate — контрольные ворота и приёмка DoD-1..DoD-11

Навык — регламент контрольных ворот модуля биомеханики BodyBuildHealth. Это адаптация
`android-quality-stopgate` из `docs/1` под фактический стек репозитория: **TypeScript / React /
Three.js WebGL2 / `@mediapipe/tasks-vision` WASM / Capacitor WebView / Rust `he-verify`** вместо
Kotlin / Gradle / NDK / Filament / MediaPipe-native.

## Роль и правило абсолютной остановки

- Разработка делится на **5 последовательных этапов**: **0** — ассеты и архитектура, **1** — физический
  движок, **2** — CV-конвейер, **3** — 3D-визуализация, **4** — интерактивный редактор (Video What-If).
- **Запрещён переход к этапу N+1, пока этап N не прошёл 100% автоматических и функциональных проверок
  Stop-Gate.** При блокирующем несоответствии — прекратить новый функционал и устранить дефект.
- Гейт — беспристрастный: нельзя ослаблять проверки, скрывать падения, записывать PASS по
  несуществующему отчёту (JaCoCo, Perfetto, замер FPS на устройстве) или подменять факт «ожиданием».
- Не трогать чужие WIP-файлы и не коммитить/пушить без явной команды пользователя.

## Адаптация стека docs/1 → этот репозиторий

| docs/1 (Android-native)                                 | В репозитории                                                                                                                                                                                                                     | Примечание                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kotlin/JVM `:core:biomechanics-engine`                  | TS-модули `src/engines/biomechanics/*.ts` (39 production-файлов, включая `video-whatif.ts`, `poses.ts`, `full-body.ts`, `clip-edit.ts`, `hmr-retarget.ts`, `cv-rep-analysis.ts`, `rom-reference.ts`, `muscle-source-registry.ts`) | Чистое ядро без DOM/React; 32 упражнения; 35 суставов/107 пучков; HMR-ретаргет (48 aim-костей, 24 из 35 суставов, 11 не поддержаны; итерация 17 — пальцы/пояс приближённо)                                                                                                                                                                                                                                 |
| Gradle `./gradlew assembleRelease` / `./gradlew test`   | `npm run type-check` + `npm run test:biomechanics` + `npm run build`; **APK — только CI** `.github/workflows/android-apk.yml`                                                                                                     | Локально APK не собираем (AGENTS): Java 21 есть, Gradle CLI в PATH нет, `android/gradlew.bat` есть, Android SDK/NDK/CMake на диске `C:\Users\thods\AppData\Local\Android\Sdk`, `ANDROID_HOME` не задан — это не повод нарушать правило «APK только через CI»                                                                                                                                               |
| `detekt` + `ktlint` + JaCoCo ≥85%                       | `tsgo --noEmit` (`npm run type-check`), Prettier, Vitest (`test:biomechanics`), Rust-guard                                                                                                                                        | Покрытие 85% в формате JaCoCo не настроено; итерация 17 — `test:biomechanics:coverage` (`@vitest/coverage-v8`): движок 89.04% statements/lines (branches 78.56%, functions 91.92%), полный набор 87.78% (branches 77.7%, functions 77.34%; замер до WS-D); итоговый прогон 33/640 — 88.09% statements/lines, branches 78.3%, functions 78.18% — statements/lines ≥85% PASS, branches/functions <85% честно |
| Google Filament / SceneView MCP                         | Three.js 0.160.1 WebGL2 PBR (`Biomechanics3DView`, `BiomechanicsOpenAnatomy3D`, `BiomechanicsFullBody3D`, `BiomechanicsTalkToFit3D`)                                                                                              | `biomechanics-3d-pipeline`; SceneView MCP отсутствует → браузерный QA + тесты + guard                                                                                                                                                                                                                                                                                                                      |
| MediaPipe Tasks Android (GPU/NNAPI)                     | `@mediapipe/tasks-vision@1.0.1` WASM + GPU→CPU fallback; локальные `public/mediapipe`                                                                                                                                             | `biomechanics-cv-video`                                                                                                                                                                                                                                                                                                                                                                                    |
| ADB + Perfetto / GPU Profiler                           | `adb` не в PATH (platform-tools в SDK есть), Perfetto нет; замеры FPS/RAM на Android не выполнялись                                                                                                                               | Браузерный QA 390×844/1440×900; эмулятор — по навыку `android-emulator` (если доступен); FPS/RAM на устройстве — честно «не измерено»                                                                                                                                                                                                                                                                      |
| `@gltf-transform/cli` + `gltf-validator`                | не установлены; `glb.ts` + Rust `he-verify biomechanics`                                                                                                                                                                          | `biomechanics-3d-pipeline`                                                                                                                                                                                                                                                                                                                                                                                 |
| Android Scoped Storage (`takePersistableUriPermission`) | Web File API + objectURL (web) / Capacitor (APK); в `export.ts` — `shareBiomechFile`/`saveTextFileApk`                                                                                                                            | На устройстве persistable URI не проверялся — помечать честно                                                                                                                                                                                                                                                                                                                                              |
| android-quality-stopgate                                | **этот навык** `biomechanics-stopgate`                                                                                                                                                                                            | Остальные навыки: `biomechanics-engine`, `biomechanics-cv-video`, `biomechanics-3d-pipeline`, `biomechanics-whatif-editor`                                                                                                                                                                                                                                                                                 |

## 5 этапов Stop-Gate: что проверяется

### Этап 0 — Ассеты и архитектура

- Контракт `anatomy_rig_manifest.json`: 35 костей / 107 пучков / 33 MediaPipe; `anatomy_athlete.glb`
  (35/107/109 sub-mesh, 109 PBR с `normalTexture`, 0 primitive), `equipment_atlas.glb` (`equip_barbell`);
  HQ `open-anatomy-{male,female}.glb` (147 структур/41 группа, Meshopt/quantization, CC BY 4.0,
  `OPEN_ANATOMY_ATTRIBUTION.md`); TalkToFit (MIT) офлайн; каталог ≥24 (факт 32); 0 Python.
- Отчёт/план ведёт lead (`docs/biomechanics_integration_plan.md`, `docs/biomechanics-execution-report.md`,
  `docs/BIOMECHANICS-AGENT-SKILLS-MAP-2026-12-25.md`); worker их не трогает.
- Проверки: `npm run verify:biomechanics`, `npm run test:biomechanics` (в т.ч. `full-body-rig.test.ts`,
  `biomechanics-open-anatomy.test.tsx`), `npm run type-check`, `npx prettier --check`.

### Этап 1 — Физическое ядро

- de Leva 1996 M/F (`anthropometry.ts`), Top-Down Newton–Euler (`inverse-dynamics.ts`), инвариант
  L4–L5 к нижним сегментам (DoD-9), 10 суставных комплексов, активация пучков (`muscles.ts`,
  `computeMuscleActivations`), Σ `relativeSharePct` = 100.0% (±0.1) в What-If-слое, geometry_modifiers,
  единый `error_rules`, дисциплины ББ/ПЛ/ТА (`disciplines.ts`, `vbt.ts`, `scoring.ts`), синтетические
  треки (`synthetic-tracks.ts`), детерминизм.
- Честность: полная физика моментов — 7 legacy-суставов/34 пучка; слой полного тела `full-body.ts` —
  кинематико-нормированная оценка 35 суставов/107 пучков (не Ньютоны); `video-whatif.ts` — статические
  моменты силы тяжести (не полная обратная динамика).
- Проверки: `core.test.ts`, `engine.test.ts`, `extras.test.ts`, `review-fixes.test.ts`,
  `full-body.test.ts`, `poses.test.ts`, `clip-edit.test.ts`, `video-whatif.test.ts` (после добавления);
  `verify:biomechanics`.

### Этап 2 — CV-конвейер

- MediaPipe Pose 33 точки + `world_landmarks`, `detectForVideo` с монотонным PTS; PTS/VFR (запрет `1/30`);
  One Euro + Savitzky–Golay; гибридный трекер Hough/1-Tap + Lucas–Kanade + ZNCC + Kalman + wrist
  fallback; калибровка `45.0 / Diameter_px` (350/400/450 мм) и по росту; Subject Lock/ROI; окклюзия
  `visibility < 0.5` (кубический сплайн, без ложных штрафов); матрица валидности ракурсов; Side+Front;
  Smart Set Detector; Live VBT + ThermalGuard 30→20 FPS; CSV/JSON телеметрия.
- Честность: `smartSetDetector` экспортирован и покрыт тестом, но в `BiomechanicsVideoPanel` не
  подключён; тест VFR допускает vy <15%/ay <20% при цели ≤1.5%; реальная камера/ThermalGuard на
  Android не проверялись; RAM ≤250 МБ на устройстве не измерялась.
- Проверки: `cv.test.ts`, `extras.test.ts`, `review-fixes.test.ts`, `biomechanics-video-studio.test.tsx`.

### Этап 3 — 3D-визуализация

- Three.js WebGL2 PBR, один WebGL на экран; риг 35/107, HQ 147/41; слои «кожа → поверхностные →
  глубокие → скелет»; Heatmap 5 порогов (`HEATMAP_STOPS`: 0.2 `#334155`, 0.45 `#0EA5E9`, 0.7 `#F59E0B`,
  0.85 `#F97316`, 1.0 `#EF4444`); raycast по пучкам/группам; Ghost Compare; ретаргетинг Two-Bone IK
  - pole vectors + ROM Clamping + SLERP; 0 primitive-мешей; dispose GL/текстур/PMREM/rAF; бюджет
    `.glb ≤ 35 МБ` (факт 2.44 + 7.61 + 8.13 + 0.04 МБ).
- Честность: FPS ≥55–60 и RAM ≤350–400 МБ на Android/WebView не измерялись; HQ-анатомия статична
  (без рига); blendshapes/деформация брюшка не реализованы.
- Проверки: `full-body-rig.test.ts`, `biomechanics-open-anatomy.test.tsx`,
  `biomechanics-motion-sim.test.tsx`, `biomechanics-talktofit*.test.tsx`,
  `biomechanics-clip-editor.test.tsx`, `biomechanics-lab-hub.test.tsx`; визуальный QA
  390×844/1440×900; `verify:biomechanics`, `verify:apk-design`.

### Этап 4 — Интерактивный редактор (Video What-If Studio)

- `src/engines/biomechanics/video-whatif.ts` (API — `biomechanics-whatif-editor`): 2-слойная модель
  `OriginalTrack` + `VideoWhatIfEdits`, `clampVideoWhatIfEdits`, `temporalWeight`/`effectiveEditsAt`
  (Gaussian, σ = 0.25·T_phase; `frame`/`phase`/`set`), `sampleBarPathNodes` (3–5 узлов, Catmull–Rom),
  `computeVideoWhatIf` (ROM clamp, `romClamped`, статические моменты de Leva M/F, 32 пучка
  `WHATIF_MUSCLES`, `relativeSharePct` Σ = 100.0%, `topMuscles` топ-4, ErrorDiff 9 кодов по
  `WHATIF_ERROR_RULES`), пресеты (`whatIfPresets`/`applyWhatIfPreset`), JSON `biomechanics.whatif.v1`
  (`buildWhatIfTargetCueJson`/`parseWhatIfTargetCueJson`).
- UI: действие «Править технику (What-If)» поверх Overlay/Split-Screen, манипуляторы, Ghost,
  панель «Факт → Правка» (`MuscleDeltaList`), ErrorDiff, «Сохранить как целевой ориентир», Undo/Redo,
  сброс; ≤16 мс на `onDrag` (60 FPS).
- Статус на входе итерации 11: движок создан (`video-whatif.ts`), UI-интеграция и тесты
  `video-whatif.test.ts` добавляются lead; **до зелёных тестов и бенчмарка onDrag этап 4 = BLOCKED /
  «в работе»**, не PASS.
- Обязательные тесты (DoD-11): жим (локти 80° → 50°), присед (Butt Wink/вальгус/пятка), тяга
  (локти/грудной отдел), неизменность `OriginalTrack`, плавность Gaussian (≤1 мм между кадрами),
  детерминизм, 0 нарушений ROM, бенчмарк 100 drag ≤16 мс/кадр, round-trip target cue JSON.

## Обязательные автоматические проверки (команды этого репо)

```bash
npm run type-check                 # tsgo --noEmit; fallback: npm run type-check:tsc
npm run type-check:tests           # tsgo -p tsconfig.tests.json — известные чужие ошибки arm-WIP (не биомеханика),
                                   # фиксировать отдельно и НЕ приписывать биомеханике
npm run test:biomechanics          # Vitest threads: 34 файла / 698 тестов на 28.12.2026 (итерация 17; 17 движок/383 + 17 UI/315)
                                   # брать фактический вывод прогона; счётчики сверять при изменении набора
npm run test:biomechanics:coverage # @vitest/coverage-v8, text-summary: движок 89.04% statements/lines (branches 78.56%, functions 91.92%); полный набор 87.78% (branches 77.7%, functions 77.34%; замер до WS-D)
npm run verify:biomechanics        # Rust he-verify biomechanics: 0 Python; 67 prod-файлов без TODO/FIXME/
                                   # NotImplementedError/Math.random(; каталог 32; манифест 35/107; GLB; HQ 147/41
npm run verify:apk-design          # Rust he-verify apk-design — при UI/APK-правках
npm run verify:apk-ci              # Rust he-verify apk-ci — проверка workflow APK (при правках .github/workflows/android-apk.yml)
cargo test --manifest-path tools/he-verify/Cargo.toml  # unit-тесты Rust-guard (если менялся guard)
npm run build                      # sync-скрипты + vite build (долгий; exit 0 — при изменениях бандла)
npx prettier --check <изменённые файлы>   # или ".opencode/**"
git diff --check
```

Дополнительно вручную:

- **0 Python** (эквивалент `find` из docs/1): `Get-ChildItem -Recurse -Force -File -Include *.py,*.pyc,*.pyd,*.ipynb`
  с исключением `node_modules/.git/dist/android/app/build` (guard делает это сам и печатает `0 Python files`).
- **Чистота production-кода:** guard ловит `TODO`, `FIXME`, `NotImplementedError`, `Math.random(` в
  production-модуле (включая буквальный `Math.random(` в комментариях); не оставлять заглушек и пустых
  `catch`; `Date.now()` допустим только для метаданных/ID, не для физики.
- **Браузерный QA** (обязателен для UI-этапов): `npm run dev` (`http://127.0.0.1:3000`, `BROWSER=none`),
  viewport **390×844** и **1440×900**, скриншоты в `%TEMP%`; проверять светлую/тёмную/AMOLED-темы,
  `prefers-reduced-motion`, реальные данные/пустые состояния/ошибки; инструменты — `chrome-devtools`,
  Playwright / `agent-browser` (см. `biomechanics-testing-qa`).
- **Android APK — только CI** `.github/workflows/android-apk.yml` (`workflow_dispatch` или тег `v*`;
  debug-APK + опциональный GitHub Release). Локально `npm run build:native`/`cap sync android` не
  подменяют CI-сборку; локальный `adb`/эмулятор — только если реально доступен (`android-emulator`).
- **`npm run build:biomechanics-assets`** — при изменении каталогов/генераторов GLB/манифеста/упражнений.

## Лимиты и бюджеты (проверять/фиксировать)

| Метрика                                             | Цель / лимит                                         | Факт на 27.12.2026 / статус                                                    |
| --------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------ |
| 3D-пак `.glb`                                       | ≤ 35 МБ (36 700 160 Б; `budget.maxModelBytes`)       | anatomy 2.44 МБ + open-anatomy 7.61/8.13 МБ + equipment 0.04 МБ — PASS (guard) |
| RAM 3D-сцены                                        | ≤ 350–400 МБ (`budget.maxRuntimeMemMB: 400`)         | на Android/WebView не измерялось                                               |
| RAM CV-декодера                                     | ≤ 250 МБ                                             | на устройстве не измерялось (браузерный QA/логика кэша)                        |
| FPS 3D                                              | ≥ 55–60 FPS                                          | на Android не измерялось; браузерный QA — без стабильного замера               |
| `onDrag` What-If                                    | ≤ 16 мс/кадр (60 FPS)                                | бенчмарк-тест добавляется в итерации 11                                        |
| Скорость CV (15 с 1080p@30 → 450 кадров)            | ≤ 15–25 с                                            | на устройстве не измерялось (DoD-5)                                            |
| Точность VBT на VFR                                 | ≤ 1.5%                                               | тест 30/120/60 FPS допускает vy <15% / ay <20% — цель не закрыта               |
| Каталог упражнений                                  | ≥ 24 (docs/1)                                        | 32 — PASS                                                                      |
| Пучки/кости/структуры                               | 107 пучков / 35 костей / 147 структур / 41 группа HQ | PASS (guard + тесты)                                                           |
| Primitive-меши в теле                               | 0                                                    | PASS (guard + тесты)                                                           |
| Python-файлы                                        | 0                                                    | PASS (guard)                                                                   |
| `TODO`/`FIXME`/`NotImplementedError`/`Math.random(` | 0 в production-модуле                                | PASS (guard: 67 prod-файлов)                                                   |

## Матрица DoD-1..DoD-11 (со статусами на 27.12.2026, итерация 11)

| ID         | Критерий docs/1                                                                                                                                                                                       | Реальные проверки в репо                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Статус                                                                                          |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **DoD-1**  | Автономность Offline-First (100% в «В самолёте»)                                                                                                                                                      | Ассеты локальны (`public/models`, `public/mediapipe`, `public/biomechanics`), сеть — только опциональный `sync.ts`; браузерный QA; полный полётный прогон на устройстве не выполнялся                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | **PASS (архитектурно/локально)**; полётный тест на устройстве — не проводился                   |
| **DoD-2**  | 0 файлов Python                                                                                                                                                                                       | `npm run verify:biomechanics` → `0 Python files`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | **PASS**                                                                                        |
| **DoD-3**  | Целостность сборки APK (`./gradlew assembleRelease` + `test`)                                                                                                                                         | Заменено: `npm run type-check` + `npm run test:biomechanics` + `npm run build`; APK — CI `.github/workflows/android-apk.yml` (`verify:apk-ci`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | **Не применимо локально (Gradle/NDK-стек)**; эквивалент в TS — PASS при зелёных; APK — **в CI** |
| **DoD-4**  | 3D: ≥55–60 FPS, `.glb ≤ 35 МБ`, RAM ≤350–400 МБ, 0 примитивов, raycast                                                                                                                                | guard (≤35 МБ, 0 primitive, 109 PBR, 107 `muscle_*`), тесты raycast/слоёв/dispose, визуальный QA; FPS/RAM на устройстве не измерялись                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | **Частично** (ассеты/primitive/raycast — PASS; FPS/RAM Android — не измерено)                   |
| **DoD-5**  | CV: 15 с 1080p@30 (450 кадров) ≤ 15–25 с                                                                                                                                                              | Бенчмарк MediaPipe на устройстве не проводился; есть браузерный fake-camera QA и лимиты сэмплера (`maxDim 640`, `targetFps 15`, `maxFrames 180`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | **Не измерено / не применимо локально**                                                         |
| **DoD-6**  | Точность ядра: покрытие ≥85%, погрешность моментов ≤1.5%, Σ `RelativeSharePct` = 100% (±0.1%), кривые Bottom→Top, перерасчёт ≤16 мс                                                                   | Движок: 351 тест (итерация 17: clip-edit/core 21/cv-rep-analysis 12/cv 23/engine 35/motion-specs 6/extras/full-body 54/full-body-rig/hmr-retarget 18/human-muscle-rig 11/muscle-source-registry/rom-reference 23/poses/review-fixes/video-whatif); L4–L5 инвариантность; Σ=100% в `video-whatif.ts` (тест есть); coverage итерации 17 (`test:biomechanics:coverage`): движок 89.04% statements/lines (branches 78.56%, functions 91.92%), полный набор 87.78% (branches 77.7%, functions 77.34%; замер до WS-D) — statements/lines ≥85% PASS, branches/functions <85% честно; ОД полного тела — GRF/CoP + моменты 13 строк (12 суставов + голова MIDLINE) с инерцией (итерации 12/15, de Leva Table 4), 28 суставов каталога без инерционных моментов; ≤16 мс — бенчмарк итераций 11–12 (медиана); ROM 44/65 DOF (26 суставов, 85 направлений, 27 источников; итерация 17) — справочно; HMR-ретаргет приближённый (48 aim-костей, 24/35 суставов, 11 не поддержаны) | **Частично** (statements/lines ≥85% PASS; branches/functions <85%)                              |
| **DoD-7**  | Профили ББ/ПЛ/ТА, тросы/блоки, IK-солвер — 100% unit-тестов без сети                                                                                                                                  | `disciplines.ts`, `vbt.ts`, `scoring.ts`, `engine.test.ts`, `extras.test.ts`, `review-fixes.test.ts` (LVP, IK приседа, кабельные векторы); офлайн                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | **PASS (по unit-тестам)**                                                                       |
| **DoD-8**  | Устойчивость CV в зале (30°, окклюзия, Subject Lock, гибридный трекер), Scoped Storage, RAM ≤250 МБ                                                                                                   | `cv.test.ts` (диагональ 30°, окклюзия, Subject Lock, трекер, VFR), `extras.test.ts`, `review-fixes.test.ts`; RAM/Scoped Storage на устройстве не проверялись (web File API)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | **Частично** (синтетика — PASS; память/Scoped Storage на устройстве — открыто)                  |
| **DoD-9**  | Top-Down Newton–Euler (L4–L5 инвариантен к голени/стопе), PTS/VFR ≤1.5%, ручная правка, CSV/JSON, 0 TODO/FIXME/NotImplementedError/Math.random                                                        | `engine.test.ts`/`review-fixes.test.ts` (L4–L5, ручная правка, CSV/JSON); guard → 0 маркеров; VBT VFR тест допускает 15%/20% (цель 1.5% не закрыта)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | **Частично** (инвариант/чистота/экспорт — PASS; VFR ≤1.5% — открыто)                            |
| **DoD-10** | 3D Retargeting (Two-Bone IK + ROM Clamping + SLERP, 0 вывернутых суставов), импортёр `.glb`/манифест, geometry_modifiers, Bilateral Asymmetry L/R, CoP, Matchmaker, Smart Set Detector, Thermal Guard | `full-body-rig.test.ts` (манифест/GLB/импортёр), `extras.test.ts` (ретаргетинг/ROM clamp, Thermal Guard, Smart Set), `review-fixes.test.ts` (асимметрия, CoP, geometry), `engine.test.ts`/`extras` (Matchmaker); реальный Android ThermalGuard не проверялся                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | **PASS (по тестам)**; Android ThermalGuard — не проверен на устройстве                          |
| **DoD-11** | Video What-If Studio: правка всех отделов, onDrag ≤16 мс, неизменность `OriginalTrack`, Gaussian blending, 0 нарушений ROM, MuscleDeltaList/ErrorDiff, Σ=100%                                         | `video-whatif.ts` создан (итерация 11); обязательные тесты и UI-панель — добавить; бенчмарк onDrag — обязателен                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | **В работе (итерация 11)** — до зелёных тестов/бенчмарка/UI = BLOCKED                           |

> Статусы — снимок на 27.12.2026. После каждого прогона обновлять по фактическому выводу команд; не
> переносить PASS «по памяти». `type-check:tests` может быть красным из-за чужих ошибок в arm-тестах —
> это отдельная строка отчёта, не аргумент за/против биомеханики.

## Таблица «требование docs/1 → чем закрыто в репо / статус»

| Требование docs/1 (раздел/ID)                                                                                                                                           | Чем закрыто в репозитории                                                                                                                                                                                                                                                          | Статус                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| §2.0: 5 навыков (`biomechanics-physics-engine`, `interactive-video-pose-editor`, `filament-3d-anatomy-pipeline`, `android-ondevice-cv-vbt`, `android-quality-stopgate`) | `biomechanics-engine` (аддендум), `biomechanics-whatif-editor` (новый), `biomechanics-3d-pipeline` (новый), `biomechanics-cv-video` (аддендум), `biomechanics-stopgate` (новый) в `.opencode/skills/`; карта — `docs/BIOMECHANICS-AGENT-SKILLS-MAP-2026-12-25.md` (обновляет lead) | **PASS (созданы/обновлены)**                                                    |
| §2.0 / R1: полный запрет Python                                                                                                                                         | guard `verify:biomechanics` → 0 Python; генераторы/тесты/guard — Node/TS/Rust                                                                                                                                                                                                      | PASS                                                                            |
| §2.0: GitHub MCP/`gh`, Context7 MCP                                                                                                                                     | `gh` 2.92.0 в PATH; MCP `context7`/`pubmed`/`openalex`/`chrome-devtools`/`supabase`/`github` в `opencode.json`                                                                                                                                                                     | PASS (доступно)                                                                 |
| §2.0: SceneView MCP / Filament                                                                                                                                          | отсутствуют → Three.js WebGL2 PBR + браузерный QA + тесты + guard                                                                                                                                                                                                                  | **Заменено (честно)**                                                           |
| §2.0: `@gltf-transform/cli` + `gltf-validator`                                                                                                                          | не установлены → `glb.ts` + Rust `he-verify biomechanics`                                                                                                                                                                                                                          | **Заменено**                                                                    |
| §2.0: `matc`/`cmgen`/`toktx`                                                                                                                                            | отсутствуют → `MeshStandardMaterial` + emissive Heatmap, `RoomEnvironment`/PMREM, встроенные текстуры                                                                                                                                                                              | **Заменено**                                                                    |
| §2.0: Android SDK/NDK/CMake/Gradle, ADB/Perfetto                                                                                                                        | SDK/NDK/CMake на диске; Gradle CLI/ADB/Perfetto недоступны; APK только CI                                                                                                                                                                                                          | **Частично / в CI**                                                             |
| §2.0: `detekt`/`ktlint`/JaCoCo                                                                                                                                          | tsgo, Prettier, Vitest, Rust-guard; итерация 17 — `test:biomechanics:coverage` (`@vitest/coverage-v8`): 89.04% (замер до WS-D: 15/331 и 32/606)/87.78% statements/lines, branches/functions <85% (честно); JaCoCo-формат не используется                                           | **Заменено частично**                                                           |
| §1.3 R2: Offline-First                                                                                                                                                  | локальные ассеты (`public/models`, `public/mediapipe`, `public/biomechanics`), сеть — опциональный `sync.ts`                                                                                                                                                                       | PASS (архитектурно)                                                             |
| §1.3 R3: запрет заглушек/`Math.random()`/примитивов                                                                                                                     | guard (67 prod-файлов), `glb.ts` `PRIMITIVE_RE`, тесты                                                                                                                                                                                                                             | PASS                                                                            |
| §1.3 R4: безопасная интеграция                                                                                                                                          | `verify:apk-design`, существующие маршруты/тесты, изоляция ядра                                                                                                                                                                                                                    | PASS                                                                            |
| §1.3 R5: production 3D + реальные `.glb`                                                                                                                                | `anatomy_athlete.glb` 35/107, HQ `open-anatomy-*` 147/41, TalkToFit MIT, `biomechanics-3d-pipeline`                                                                                                                                                                                | PASS                                                                            |
| §4: 3D-движок/анимация/слои/Heatmap 5 порогов/Ghost/raycast                                                                                                             | Three.js WebGL2, `HEATMAP_STOPS`, слои 0–3, raycast, Ghost, риг 35/107, HQ 147/41                                                                                                                                                                                                  | PASS (кроме FPS/RAM на Android)                                                 |
| §5: CV/VBT (B1–B23)                                                                                                                                                     | `cv-pipeline.ts`, `cv-bar-tracker.ts`, `live.ts`, `video-capture.ts`, `filters.ts`, `dtw.ts`, `synthetic-tracks.ts`, `pose-engine.ts`                                                                                                                                              | PASS по тестам; часть — не измерено на устройстве (см. `biomechanics-cv-video`) |
| §5.2 п.9: запрет шага 1/30, PTS/VFR                                                                                                                                     | `dt_i = PTS_i − PTS_{i−1}`, `frameTimestampsMode: 'PTS_VFR'`, `tMs` сэмплера                                                                                                                                                                                                       | PASS (VFR-точность ≤1.5% открыта)                                               |
| §5.2 п.8: RAM ≤250 МБ / Scoped Storage                                                                                                                                  | браузерный File API/objectURL; на Android не проверялось                                                                                                                                                                                                                           | **Не проверено на устройстве**                                                  |
| §5.7 / DoD-11: Video What-If Studio                                                                                                                                     | `video-whatif.ts` (API 14 функций, `biomechanics.whatif.v1`), UI/тесты — итерация 11                                                                                                                                                                                               | **В работе**                                                                    |
| §6: мат-ядро (de Leva M/F, Top-Down RNEA, L4–L5, PFJ, пучки, scoring, ББ/ПЛ/ТА)                                                                                         | `anthropometry.ts`, `inverse-dynamics.ts`, `muscles.ts`, `scoring.ts`, `vbt.ts`, `disciplines.ts`, `full-body.ts`; полная ОД 35 суставов — нет                                                                                                                                     | **Частично** (7 legacy физика + 35/107 кинематика/норм. оценка)                 |
| §7 (F1–F19): VBT, дефекты, What-If, утомление, дневник, экспорт, Safe Zone, Closed-Loop, 2-фото, Matchmaker                                                             | `vbt.ts`, `scoring.ts`, `whatif.ts`, `store.ts`, `export.ts`, `safe-zone.ts`, `closed-loop.ts`, `archetype.ts`, `matchmaker.ts`                                                                                                                                                    | PASS по тестам; Side-by-Side видеоэкспорт — не реализован (см. аддендум)        |
| §8: offline-first схема данных / OTA / JSON-схема                                                                                                                       | localStorage-схемы `store.ts`, `sync.ts` (SHA-256, 30 КБ, откат), JSON `exercises.json`                                                                                                                                                                                            | PASS (Room/SQLite → localStorage; это осознанная замена)                        |
| §9.2 DoD-1..DoD-11                                                                                                                                                      | см. матрицу выше; `biomechanics-stopgate` (этот навык)                                                                                                                                                                                                                             | смешанный (см. матрицу)                                                         |
| §10 (G1–G4): ББ/ПЛ/ТА профили                                                                                                                                           | `disciplines.ts`, `vbt.ts`, `scoring.ts`, `exercises.json` (`bb_profile`/`pl_profile`/`wl_profile`/`rehab_safe_limits`)                                                                                                                                                            | PASS по unit-тестам; часть метрик — эвристики/не измерено на устройстве         |

## Формат итогового вердикта

При успешном прохождении этапа:

```markdown
### STOP-GATE VERIFICATION: PASSED (Stage X)

| DoD   | Проверка        | Результат |
| ----- | --------------- | --------- |
| DoD-… | команда → вывод | PASS      |
```

При сбое:

```markdown
### STOP-GATE VERIFICATION: BLOCKED (Stage X)

Причины блокировки:

1. <несоответствие> — <команда/файл:строка> — <что сделать>.

План устранения: …
```

Требования к отчёту:

- В заголовке — точный этап `0..4`; ниже — таблица DoD/проверок с фактическими командами и выводами
  (ключевые строки, не пересказ), отдельно — «не измерено / не применимо локально / в CI / чужие
  падения (`type-check:tests` arm-WIP)».
- Не писать PASS там, где проверка не запускалась или не применима; для неприменимых — честная
  пометка и замена (например, APK — CI).
- Перед отчётом: `git status` — убедиться, что изменены только разрешённые файлы; ничего не
  коммитить.

## Проверки (шпаргалка)

```bash
npm run type-check
npm run type-check:tests || true          # чужие arm-WIP ошибки — отдельно
npm run test:biomechanics
npm run verify:biomechanics
npm run verify:apk-design                 # при UI/APK-правках
cargo test --manifest-path tools/he-verify/Cargo.toml
npm run build
npx prettier --check <изменённые файлы>
git diff --check
```

Ссылки: `.opencode/skills/biomechanics-testing-qa/SKILL.md`, `.opencode/skills/biomechanics-engine/SKILL.md`,
`.opencode/skills/biomechanics-cv-video/SKILL.md`, `.opencode/skills/biomechanics-3d-pipeline/SKILL.md`,
`.opencode/skills/biomechanics-whatif-editor/SKILL.md`, `.opencode/skills/biomechanics-safety-medical/SKILL.md`,
`docs/BIOMECHANICS-TZ-ADDENDUM-2026-12-27.md`, `AGENTS.md`.

## Итерация 18 (29.12.2026)

- **DoD-факты итерации 18:** `type-check` exit 0; `test:biomechanics` 34 файла / 698 тестов; coverage 90.29% / 80.28% / 85.76% (functions ≥85%, branches <85% честно); `verify:biomechanics` OK (67 prod); `verify:apk-design` OK; clean worktree `%TEMP%\bbh-it18-build` build exit 0 (`✓ built in 1m 46s` промежуточная; финальная `✓ built in 11m 42s` при загруженной машине, PWA 393 entries / 98316.35 KiB); Chrome-QA 390×844/1440×900 RU+EN — `QA_ISSUES=0`; debug APK — см. `docs/biomechanics-execution-report.md` §2; reviewer — ship (P0–P2 нет, P3 исправлены); verifier — PASS (см. §2).
- **Счётчики/проверки итерации 18:** `test:biomechanics` — **34 файла / 698 тестов** (движок 17/383 + UI 17/315), `npm run type-check` — exit 0, `verify:biomechanics` — **67 prod-файлов** (без изменений), `verify:apk-design` — OK, `test:biomechanics:coverage` — Statements/Lines **90.29%** (51533/57073), Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0 (функции ≥85%; branches <85% честно, без `v8 ignore`); build clean worktree — `✓ built in 1m 46s` промежуточная и финальная `✓ built in 11m 42s` при загруженной машине (PWA 393 entries / 98316.35 KiB); Chrome-QA RU/EN 390×844/1440×900 — `QA_ISSUES=0` (см. `docs/biomechanics-execution-report.md` §2).
