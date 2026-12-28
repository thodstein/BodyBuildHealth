# Биомеханика в «Интеллектуальных тренировках»: карта навыков агентов и чего не хватает (25.12.2026)

**Контекст:** запрос — расширить навык симуляции движения на всё тело, вписать его в работу агентов
вместе с 3D-навыком и проанализировать, какие ещё навыки/скилы нужны для качественного инструмента
биомеханики в «Интеллектуальных тренировках» (`biomechanics_lab` / `BiomechanicsLabHub`).
**Репозиторий:** `D:\BodyBuildHealth`, HEAD `a386a34b2`; модуль `src/engines/biomechanics/**` и
`public/models/anatomy_athlete.glb` — untracked WIP другой сессии (не изменялись).
**Статус:** анализ + доработки навыков (см. §1); **11 профильных навыков `biomechanics-*` созданы**,
маршрутизация агентов обновлена. **Итерация 3 (25.12.2026):** вертикальный срез полного тела реализован —
`full-body.ts` (35 суставов/107 пучков: детерминированная кинематика + нормированная модельная оценка),
3D-риг 35 костей/107 `muscle_*` (2.44 МБ) + **HQ-анатомия Open Anatomy 3D** (2 модели 7.61/8.13 МБ, 147 структур,
41 группа мышц, ~1.03M треуг.), Motion Studio (HQ по умолчанию + «Кинематика» + SVG-фолбэк), вкладки «Позы» и «Анатомия»,
видео-студия с чётким оверлеем live/burn-in в `BiomechanicsLabHub`. **Итерация 6 (26.12.2026):** исправления по
read-only ревью (P0 нет; P1 «Позы» — аспект-коррекция углов и гонка запуска камеры; P2 «Видео-студия» — отмена
анализа/burn-in при `active=false`, ленивый Split-Screen 3D, `jumpToDefect`; P3 — Open Anatomy ЦМ/маппинг/категории/pan,
Motion Studio `tensionNorm`, Hub таймер/immersive/2-фото скан), тесты на тот момент — 13 файлов / 218 (история).
**Итерация 7 (26.12.2026):** guard расширен до **43 prod-файлов** (`BiomechanicsVideoOverlay.ts` +
`open-anatomy-map.ts`; в итерации 10 — 49: +4 файла `talktofit-player/`, `BiomechanicsTalkToFit3D.tsx`,
`scripts/build-biomechanics-talktofit.mjs`) и валидирует HQ-анатомию (GLB 128/133 мешей, Meshopt/quantization; каталог 147/41;
атрибуция CC BY 4.0); «Позы» расширены до **9 поз** (2 reference + 6 measure без вердикта + free) с экспортом
результата JSON/CSV; 2 файловых теста HQ; на тот момент тесты **13 файлов / 273 теста**; `npm run build` exit 0 (3m 11s после
полировки P3, PWA v1.0.3 precache 353 entries, 94618.85 KiB). **Полировка P3 (26.12.2026, после reviewer/verifier):**
подсказки ракурса `viewHintRu`/`poseViewHintRu(poseId)` (спереди/сзади/сбоку/произвольный — в no_person tips,
статусах, пустой сцене, «Как снять кадр»), экспорт «Поз» native `saveTextFileApk` + web `Blob`/`<a download>`/
отложенный `revokeObjectURL` (`setTimeout(..., 0)`), guard `buf.len() >= 20` + JSON-чанк `0x4E4F534A` в обеих
GLB-секциях (состав/вывод прежние — 57 prod + HQ), на тот момент тесты 273 (движок 8/162: poses 49; UI 5/111: poses-panel 46).
**Итерация 8 (26.12.2026):** сводка полного тела по 8 регионам `summarizeFullBodyFrame` + `motion-region-summary`
(на тот момент тесты 273: full-body 25, motion-sim 20).
**Итерация 9 (26.12.2026):** гравитационная сводка `summarizeFullBodyGravity` (12 суставов, Н·м/Дж, de Leva 1996;
`motion-gravity-summary`, проп `anthropometry` из LabHub), покрытие 107 пучков в HQ-анатомии
(`OPEN_ANATOMY_BUNDLE_COVERAGE` 92/15, `bundleIdsForAnatomyKey`, `anatomy-selected-bundles`/`anatomy-bundle-coverage`),
негативные тесты Rust-guard (17 `cargo test`, `TempRoot`), Android-эмулятор WebView CDP (webgl-hq ready, 12 строк Н·м,
41 мышца/покрытие, 9 поз, 0 ошибок; визуальный кадр headless не перерисовывается), тесты **13 файлов / 287 тестов**
(движок 8/169: full-body 32; UI 5/118: motion-sim 22, open-anatomy 15), `npm run build` exit 0 (6m 45s и 7m 44s — 95098.33 KiB, финально 8m 34s —
PWA 364 entries, 95235.63 KiB), QA `biomech-wave9-qa` (exit 0, `QA_ISSUES=[]`), `cargo test` 17 passed,
`verify:biomechanics` OK.
**Итерация 10 (27.12.2026):** 3D-анимация TalkToFit (MIT, офлайн) — плеер `src/engines/biomechanics/talktofit-player/`
(asset/paint/skin/index, three.js, динамический import), 29 клипов/2 рига/скин/33 оборудования = 104 файла / 15.03 MiB
(`assets-src/biomechanics/talktofit/` → `scripts/build-biomechanics-talktofit.mjs` → `public/biomechanics/talktofit/` +
`src/data/biomechanics/talktofit-map.json`, 32 slug-маппинга: 24 exact + 8 close), UI `BiomechanicsTalkToFit3D.tsx/.css`
`(talktofit-canvas, ошибки формы compare, подсветка мышц select, синхрон с фазой, fallback/unavailable, атрибуция),
переключатель источника 3D `biomech-3d-source-own|talktofit` в LabHub (один WebGL); кинематические метрики
`summarizeFullBodyKinematics` + карточка `motion-kinematics-summary` (min/max/размах/фаза пика, L/R-симметрия);
тесты (на тот момент; итерация 11 — 21 файл / 393 теста, итерация 12 — 21 файл / 417 тестов, итерация 13 — 23 файла / 450 тестов, итерация 14 — 23 файла / 460 тестов, итерация 15 — 28 файлов / 547 тестов, guard 64 prod-файла) **15 файлов / 309 тестов** (движок 8/174: full-body 37; UI 7/135: lab-hub 12, motion-sim 24, video-studio 24,
poses-panel 46, open-anatomy 15, talktofit 7, talktofit-player 7); guard **49 prod-файлов**; `npm run build` exit 0 (`✓ built in 7m 25s`, PWA 366 entries, 95853.81 KiB), QA `biomech-wave10-qa`
(exit 0, `QA_ISSUES=[]`).
**Ревью итерации 10 (fix-first → исправлено):** статусы `unsupported`/`error` + «Повторить» в TalkToFit-панели,
`slug` и `active` в зависимостях эффекта (общий клип high/low bar, неактивная секция не грузит ассеты), подпись
«3D-анимация TalkToFit», сброс `immersive` при переходе на TalkToFit; идемпотентный `dispose()` плеера (снятие
слушателей, `ResizeObserver` guard, очистка текстур скинов, ранний выход `seek`); guard-валидации сборки
(`rigHash`, обязательные лицензии, атомарная подмена, JSON 2 пробела); порог |angle| ≤ 3600° в
`summarizeFullBodyKinematics`; правило PWA TalkToFit выше `images`; тесты `biomechanics-talktofit-player.test.tsx` (7),
пересчёт SHA-256/`rigHash`, `pretest:biomechanics`. После правок — **15 файлов / 309 тестов** (на тот момент; сейчас 32 файла / 606 тестов).
**Итерация 11 (27.12.2026):** docs/1 → аддендум `docs/BIOMECHANICS-TZ-ADDENDUM-2026-12-27.md` (только дополняет,
не урезает) + §12 основного ТЗ; новые навыки `biomechanics-whatif-editor`, `biomechanics-3d-pipeline`,
`biomechanics-stopgate`, дополнены `biomechanics-engine` и `biomechanics-cv-video` (16 `biomechanics-*` + `body-map`).
Video What-If Studio: движок `video-whatif.ts` (OriginalTrack + EditedTrackDelta, 2D-повороты/ROM Clamping, Gaussian
σ=0.25·T_phase, моменты Н·м и MuscleDeltaList по 32 пучкам Σ=100%, ErrorDiff по `WHATIF_ERROR_RULES`, сплайн грифа,
11 пресетов, JSON `biomechanics.whatif.v1`; 28 тестов) + UI (вкладка «Правка (What-If)», панель
`BiomechanicsVideoWhatIfPanel`, ghost/6 drag-хэндлов в `BiomechanicsVideoStage`, 7 UI-тестов). Единый видеохаб:
3 подрежима `video` (CV-студия / `VideoLabHub embedded` / `BiomechanicsMediaLibrary`), `video_lab_hub` →
`BiomechanicsLabHub initialSection="video" initialVideoMode="lab"`. Тесты **21 файл / 393 теста** (движок 10/222:
clip-edit 15, core 17, cv 15, engine 24, extras 8, full-body 42, full-body-rig 4, poses 49, review-fixes 20,
video-whatif 28; UI 11/171: clip-editor 8, lab-hub 21, media-library 8, motion-sim 24, open-anatomy 15, poses-panel 46,
talktofit 7, talktofit-player 7, video-studio 24, video-whatif 7, video-lab-hub 4); guard **57 prod-файлов**;
`type-check` 0; `verify:biomechanics` OK; `verify:apk-design` OK; `cargo test` 26 passed (17 biomechanics guard + 9 прочих, вкл. `desktop_ci`); `npm run build` exit 0
и QA `biomech-wave11-qa` — см. план §6. **Итерация 14 (28.12.2026):** селектор библиотеки 5 MovementSimSpec в Motion Studio (`motion-spec-select`, дефолт `straight_punch_right`, переключение пересчитывает кадры/фазы/пучки/сводки; EN `titleEn`), CV-метрики `fullbody_*_deg` в CSV/JSON-строках (`CvTelemetryRow`, 6 колонок в хвосте, null → пустая ячейка), RU/EN для `BiomechanicsVideoPanel` (словарь 263 → 399 ключей; движковые строки RU). Итого **23 файла / 460 тестов** (движок 11/266 + UI 12/194), guard 58 prod (+0: prod-файлы не добавлялись).
**Итерация 15 (28.12.2026):** антропометрия de Leva 1996 Table 4 (M/F, 3 радиуса, `segmentInertia3DKgM2`, `DE_LEVA_TRUNK_PARTS` как источник), срединная строка головы `CRANIO_CERVICAL` (12 → 13 строк gravity/dynamics, `sideLabel` срединная/midline), ROM-справочник 33/65 DOF (18 источников; `rom-reference.ts`, колонка «ROM-ориентир», не норматив), реестр PCSA/Fmax/Lopt 58/73 proposed-пучков (289 значений, 14 источников; `muscle-source-registry.ts`; 15 `NOT_FOUND`), живой риг `human-muscle-rig` v1.2.0 (LBS, 118 суставов, 8 клипов, 28/28 групп движка / 102/107 пучков; `BiomechanicsLiveAnatomy3D` + `anatomy-mode-live` в AnatomyPanel; guard `check_human_muscle_rig` (`extensionsRequired`, слои-материалы, >35 МБ; +11 Rust-тестов)), RU/EN панелей (VideoStage/Overlay/VideoPanel canvas, Poses + `biomechanics-poses-en.ts` 63, ClipEditor + `biomechanics-clip-en.ts` 47/`clipEnWarning` + Armlifting/`biomechanics-armlifting-en.ts` 276 + ArmPanelShared, 3DView/FullBody3D/TalkToFit, AnatomyPanel HQ EN + live; MotionSim `noteEn`). Итого **28 файлов / 547 тестов** (движок 14/315 + UI 14/232), guard **64 prod-файла**, `cargo test` 37 passed (28 + 9 `desktop_ci`).

**Итерация 16 (28.12.2026):** приближённый aim-ретаргет 35-суставных фаз полного тела на живой риг HMR (`src/engines/biomechanics/hmr-retarget.ts`: 22 aim-кости, 16 из 35 суставов задают цели, 19 не поддержаны; rest-позиции HMR CC BY 4.0 (robin38n/human-muscle-rig) вшиты — JSON в репо не входит; координаты `(x,y,z) → HMR (−z,y,x)`; позвоночник — 5 сегментов, шея/рука/нога — цепями; `pelvisPosition` ±0.4 м; мышцы/Heatmap не ретаргетятся — LBS-скиннинг HMR; `retargetFullBodyFrameToHmr`/`retargetHmrForMotionSpec`, `HMR_RETARGET_NOTE_RU/_EN`, `quatAngleDeg`, `HmrExternalPose`; `BiomechanicsLiveAnatomy3D` `externalPose`/`data-pose-source` (`poseSource` удалён; атрибут из фактического состояния: motion/clip/rest) motion > clip > rest; `BiomechanicsAnatomyPanel` `live-anatomy-pose-controls` — тумблер, 5 FULL_BODY-спек, фаза 0–100, reset, note RU/EN), PCSA/Fmax/Lopt в Motion Studio справочно (`biomechanics-muscle-source.ts`, блок `motion-muscle-source` в `motion-selected-muscle`: статусы `SOURCED`/`NOT_FOUND`/`NOT_IN_REGISTRY`, 58/73, 289 значений, 14 источников, existing → `NOT_IN_REGISTRY`, «справочно — не используется в активации и скоринге»), ROM-справочник 35/65 DOF (22 сустава, 66 направлений, 20 источников: `yamada2025` L4–L5 2 направления, `tani2023` КПС; 30 DOF без проверенных данных; `rom-reference.ts` не менялся, реестр заморожен), EN движковых сообщений LabHub (`biomechanics-labhub-en.ts`: `translateDefect*`/`translateCoachVerdict`/`translateRecommendations*`/`translateSafeZone*`/`translateWhatIf*`/`translateArchetype*`/`translateMatchmaker*`, `LABHUB_EN_DICT`, `BUNDLE_NAME_EN`/`BUNDLE_INFO_EN` 34, `exerciseDisplayName`; RU → байт-в-байт, неизвестное → RU-fallback; `data-testid="biomech-sim-verdict"`), EN Video What-If (`biomechanics-video-whatif-en.ts`: 72 ключа, 32 пучка, 15 групп, 9 ошибок, 8 порогов, 11 пресетов; движок `video-whatif.ts` не менялся — RU-поля/JSON `biomechanics.whatif.v1` RU by design), EN VideoPanel (`videoCalibrationNoteEn`/`videoOcclusionMessageEn`/`videoGuardReasonEn`/`videoDualSummaryEn`, `nameLatin`, вердикт/дефекты/Safe Zone через `translateCoachVerdict`/`translateDefectMessage`/`translateDefectCue`/`translateSafeZone`, вкл. `jumpToDefect`), provenance σ в `anthropometry.ts` (значение `MUSCLE_SPECIFIC_TENSION_N_PER_CM2 = 30` не менялось: Erskine 2009 30±5 Н/см²; разброс 15–61; реестр PCSA к активации не подключён). Итого **32 файла / 606 тестов** (движок 15/331 + UI 17/275; новые `hmr-retarget` 14, `biomechanics-labhub-en` 20, `biomechanics-muscle-source` 8, `biomechanics-video-whatif-en` 6; `rom-reference` 20→22, `biomechanics-live-anatomy` 10→15, `biomechanics-motion-sim` 35→37, `biomechanics-video-studio` 32→34), guard **66 prod-файлов** (38 TS движка + 4 data `.ts` + 20 UI + 3 скрипта + `thermal-native.ts`), `cargo test` 37 passed (28 + 9 `desktop_ci`).
Остатки (после итерации 16): 19 неподдержанных суставов aim-ретаргета на HMR и 5 HMR unmapped пучков; объединение с 147-структурным HQ (органы/сосуды/нервы); 28 суставов без инерционных строк и полный 3D-тензор; moment arms из `.osim` (OpenSim runtime) и 15 `NOT_FOUND`; подключение реестра PCSA/Fmax/Lopt к активации (выбор σ/валидация); пороговые CV-метрики/скоринг 28 суставов; физический Android/камера/60 FPS; остаток RU (движковые `noteRu`/`summaryRu` полного тела, warnings cv-pipeline и voice/live cue, `name_ru` упражнений, экспорт CSV/JSON/PDF/SVG, скрытые панели, неизвестные шаблоны → RU-fallback, экспорт «Поз» JSON/CSV, HQ-подписи `open-anatomy-map`); расширение библиотеки спек.
Остатки (после итерации 15; история): 28 суставов без инерционных строк (позвоночник/таз/кисть/стопа/ВНЧС; нужны landmark-точки XYPH/OMPH и цепь с двусторонними руками), полный 3D-тензор инерции (есть диагональ 3 осей), moment arms из `.osim` (OpenSim runtime) и подключение реестра PCSA к активации (σ/валидация), ретаргет 35-кривых на HMR + объединение с 147-структурным HQ, 5 пучков без структур HMR, пороговые CV-метрики/скоринг 28 суставов (нужны источники), физический Android/камера/60 FPS, остаток RU/EN (движковые verdict/noteRu/message/nameRu, экспорт «Поз» JSON/CSV, HQ-подписи `open-anatomy-map`, глубокие легаси-блоки MotionSim/LabHub, внешние ARM-строки Armlifting), расширение библиотеки спек.

Остатки (полная физика ОД/GRF и момент в суставе, живой риг открытой HQ-анатомии (open-anatomy) — статична;
3D-анимация TalkToFit даёт живой риг для упражнений, физический Android/камера/60 FPS, i18n, P1) — см. §5–6.

**Итерация 12 (28.12.2026) — P1-закрытие:** замкнутая цепь Two-Bone IK в What-If (`closedChainIk`, `solveTwoBoneIk2D`,
кисти — своё запястье + сдвиг грифа (хват сохраняется)/стопы на полу, невязка/кламп; UI-тумблер `whatif-closed-chain` + `whatif-ik-info`;
`video-whatif.test.ts` 39, `biomechanics-video-whatif.test.tsx` 9); обратная динамика полного тела `summarizeFullBodyDynamics` (14 сегментов
de Leva 1996, конечные разности, `grfN`, CoP, моменты 12 суставов с инерцией, `noteRu`; карточка
`motion-dynamics-summary` в Motion Studio; `full-body.test.ts` 50, `biomechanics-motion-sim.test.tsx` 26); Closed-Loop
на 28 группах (`closed-loop.ts`, `extras.test.ts` 9). Итого **21 файл / 417 тестов** (движок 10/242 + UI 11/175), guard 57.

**Итерация 13 (28.12.2026) — честный P1-слой полного тела:** `evaluateFullBodySafeZone` (`safe-zone.ts`: только суставы с заданными лимитами — колено/голеностоп/L4–L5/PFJ, остальные `unassessedJoints`, не PASS; `assessedJoints` 35 id каталога) + `TechniqueSample.jointAngles`/`targetJointForJoint` (`scoring.ts`); CV-метрики полного тела `computeCvFullBodyMetrics`/`summarizeCvFullBodyMetrics` (`CvAnalysisResult.fullBodyMetrics`, `buildAnalysisTelemetryJson`, карточка `biomech-cv-full-body` — описательно, без порогов); RU/EN-слой `BiomechanicsI18n.ts` (263 ключа, `biomechT`/`useBiomechT`, RU-fallback, RU по умолчанию не изменился; LabHub/MotionSim/WhatIfPanel/MediaLibrary); библиотека MovementSimSpec +3 FULL_BODY-спеки (`barbell-back-squat`, `barbell-bench-press`, `barbell-deadlift`; всего 5, CLI OK) + `motion-specs.test.ts` 6. Итого **23 файла / 450 тестов** (движок 11/265 + UI 12/185), guard 58 prod (+`BiomechanicsI18n.ts`).
Остаётся P1: живой риг HQ-анатомии (нужен риггованный GLB/LBS), 35-суставная ОД (23 сустава без инерционных моментов; нужны источники sub-trunk de Leva), 3D-тензор инерции, moment arms/PCSA 73 proposed (нужны источники), Heatmap-меши 4 групп, пороговые CV-метрики/скоринг 28 суставов (нужны источники), физический Android/устройство, остаток RU/EN (глубокие легаси-блоки, VideoPanel/Stage/Overlay, Poses, Anatomy, ClipEditor, 3DView, FullBody3D, TalkToFit, OpenAnatomy3D), UI-селектор спеки в Motion Studio.
Остаётся P1: живой риг HQ-анатомии (нужен риггованный GLB/LBS), 35-суставная ОД (23 сустава без инерционных моментов),
3D-тензор инерции, moment arms/PCSA 73 proposed, Heatmap-меши 4 групп, физический Android/устройство, RU/EN.

---

## 1. Что уже сделано в этой задаче

| Изменение | Файлы |
| --- | --- |
| **Созданы 11 профильных навыков:** `biomechanics-engine`, `biomechanics-cv-video`, `biomechanics-anatomy-content`, `biomechanics-scoring-rehab`, `biomechanics-testing-qa`, `biomechanics-data-export`, `biomechanics-3d-ui`, `biomechanics-safety-medical`, `biomechanics-integrations`, `biomechanics-i18n`, `biomechanics-video-content` — каждый с триггерами, картой файлов, инвариантами, процедурой и командами проверок | `.opencode/skills/biomechanics-*/SKILL.md` |
| `biomechanics-motion-sim` расширен на полное тело: каталог **35 суставов/DOF-групп в 8 регионах** (`head_neck, trunk, pelvis, shoulder_girdle, upper_limb, hand, lower_limb, foot`), **107 пучков** (34 существующих + 73 предложенных), `modelScope: FULL_BODY`, `bodyCoverage`, `kineticChain`, `contacts`, `joints[].dof` | `.opencode/skills/biomechanics-motion-sim/references/full-body-joints.json`, `full-body-muscles.json`, `references/spec-schema.md`, `SKILL.md` |
| Валидатор проверяет полное тело: DOF из каталога, `FULL_BODY` = 8/8 регионов, primary DOF движка vs `requiresEngineExtension`, объявление новых суставов/DOF/пучков в `engineExtensions.{joints,dofs,muscleBundles}`, мышцы только `PULL`/`NONNEGATIVE` | `.opencode/skills/biomechanics-motion-sim/scripts/validate-motion-spec.mjs` |
| Пример «прямой удар» переписан как полная кинематическая цепь: 20 суставов/DOF (7 поддерживаемых), 31 мышца, все 8 регионов, 11 суставов + 2 DOF + 18 новых пучков как extension | `.opencode/skills/biomechanics-motion-sim/examples/straight-punch.spec.json` |
| 3D-навык `body-map` доработан под 3D-анатомию и совместную работу: 2D `js-rich-body-highlighter` + 3D-риг `anatomy_athlete.glb` (35 костей/107 `muscle_*`) + HQ Open Anatomy 3D (147 структур/41 группа мышц/слои/атрибуция CC BY 4.0), лицензии, слои, тесты, ограничения; связка с `biomechanics-motion-sim` | `.opencode/skills/body-map/SKILL.md`, `.opencode/skills/body-map/references/3d-anatomy-rig.md` |
| Правило для агентов: биомеханика/3D/симуляция → загружать **оба** навыка, валидировать спеку до кода | `AGENTS.md` (auto-selection + список навыков), `.opencode/plugins/task-router.ts` (новый домен `biomechanics-3d`), `.opencode/agents/{lead,worker,designer}.md` |

Проверено: валидатор на полном примере (`OK: straight_punch_right — FULL_BODY, тело 8/8, 6 фаз,
20 суставов/DOF (поддерживаемых 7), 31 мышц, 1.6s, pullOnly=true` + 31 extension), негативные кейсы,
`plugin-syntax-check`, Prettier, `npm run verify:biomechanics` (см. отчёт сессии).

---

## 2. Фактическая база инструмента (что есть)

| Слой | Факты | Где |
| --- | --- | --- |
| Ядро | 38 production TS-файлов (вкл. `clip-edit.ts`, `video-whatif.ts`, `rom-reference.ts`, `muscle-source-registry.ts`, `hmr-retarget.ts`, 4 файла `talktofit-player/`): `types` (`JointKey` 35 = `FullBodyJointKey`, `LEGACY_JOINT_KEYS` 7), `anthropometry`, `kinematics`, `inverse-dynamics`, `muscles` (34 пучка), `exercises` (32), `simulator`, **`full-body.ts`** (35/107), **`poses.ts`** (9 поз бодибилдинга: 2 reference + 6 measure + free; реэкспорт в `index.ts`), `scoring`, `disciplines`, `whatif`, `safe-zone`, `archetype`, `matchmaker`, `closed-loop`, `glb`, `store`, `sync`, `export`, `hmr-retarget` (приближённый aim-ретаргет кадра полного тела на HMR: 22 aim-кости, 16/35 суставов, 19 не поддержаны), CV (`cv-bar-tracker`, `cv-pipeline`, `live`, `video-capture`, `synthetic-tracks`) | `src/engines/biomechanics/` |
| 3D | **HQ Open Anatomy 3D**: `public/models/open-anatomy-male.glb` 7.61 МБ / `open-anatomy-female.glb` 8.13 МБ (147 структур, 7 систем, 128 (male) / 133 (female) мешей, 41 группа мышц, ~1.03M треуг., glTF2+Meshopt, CC BY 4.0 BodyParts3D/HuBMAP/MakeHuman, атрибуция), `open-anatomy-catalog.json` + `open-anatomy-map.ts` (русские подписи/маппинг групп; GLB, каталог и атрибуция проверяются guard и 2 файловыми тестами `biomechanics-open-anatomy.test.tsx`); кинематический риг `anatomy_athlete.glb` 2.44 МБ (109 sub-mesh, 35 костей, 107 `muscle_*`, 109 PBR-материалов, 0 primitive), `equipment_atlas.glb` 0.04 МБ, манифест 35/107, Three.js 0.160.1 + `MeshoptDecoder` | `docs/biomechanics-execution-report.md`, `docs/biomechanics_integration_plan.md` |
| UI | **10 секций** (`sim, video, clip, poses, anatomy, diary, optimize, match, wrestling, armlift`; `video` — подрежимы `cv/lab/media`): `BiomechanicsLabHub.tsx` (+ переключатель источника 3D упражнения `biomech-3d-source-own|talktofit`, итерация 10: `BiomechanicsTalkToFit3D.tsx/.css`, `talktofit-player/`); `BiomechanicsMotionSim.tsx` + `.css` (5 табов; HQ Open Anatomy 3D по умолчанию / «Кинематика» на риггированном `anatomy_athlete.glb` / SVG-фолбэк; инспектор/график/комбобокс без `<select>`/таймлайн/футер); `BiomechanicsOpenAnatomy3D.tsx` + `.css`; `BiomechanicsFullBody3D.tsx`; `BiomechanicsAnatomyPanel.tsx` + `.css` (пол M/F, слои, 41 русская мышца); `BiomechanicsPosesPanel.tsx` + `.css` (9 поз, `bp-measure-note`/`bp-criteria`, экспорт JSON/CSV `bp-export-json`/`bp-export-csv`) + `public/biomechanics/poses/demo_double_biceps.jpg`; `BiomechanicsVideoPanel.tsx` + `BiomechanicsVideoStage.tsx` + `BiomechanicsVideoOverlay.ts` + `BiomechanicsVideoStudio.css` (сцена/таймлайн/6 табов (Правка What-If)/демо/burn-in 960×540 с чёткими 2-слойными линиями); `Biomechanics3DView.tsx` (HUD/`selectedBundleId`, Split-Screen в видео); итерация 16: `BiomechanicsLiveAnatomy3D` `externalPose`/`data-pose-source` (`poseSource` удалён; атрибут из фактического состояния: motion/clip/rest), `BiomechanicsAnatomyPanel` `live-anatomy-pose-controls` (5 FULL_BODY-спек/фаза/reset), `BiomechanicsMotionSim` блок `motion-muscle-source`, EN-модули `biomechanics-labhub-en.ts`, `biomechanics-muscle-source.ts`, `biomechanics-video-whatif-en.ts` | `src/ui/screens/TrainingScreen_parts/` |
| Каталог движения | 35 суставов/DOF-групп (8 регионов), 107 пучков (34 existing + 73 proposed); JSON лежат в `src/data/biomechanics/full-body-{joints,muscles}.json` (копии skill-каталога) и используются `full-body.ts`; legacy-физика (обратная динамика) — 7 основных DOF/34 пучка, слой полного тела — кинематика 35 + нормированная модельная оценка 107 | `.opencode/skills/biomechanics-motion-sim/references/full-body-*.json`, `src/data/biomechanics/` |
| Проверки | `npm run type-check` (tsgo) exit 0; `npm run type-check:tests` — все файлы биомеханики чистые (0 ошибок, вкл. исправленные `biomechanics-clip-editor.test.tsx`/`biomechanics-talktofit-player.test.tsx`), exit 1 только из-за чужих тестов вне биомеханики (7 файлов / 12 диагностик на 28.12.2026: `cloud-kv-pull-timeout`, `clinical-risk-scores`, `risk-course-drug`, `manual-audit-export-volume-2026-12-27`, `wake-lock-native`, `exercise-lab-arm-catalog-2026-12-27`, `video-capture-card-desktop`; состав чужих тестов может меняться); `npm run test:biomechanics` (**32 файла / 606 тестов**); `npm run verify:biomechanics` (Rust `he-verify`: 0 Python, **66 prod-файлов** без заглушек/`Math.random`/TODO/FIXME — 38 TS движка + 4 data `.ts` + 20 UI + 3 скрипта + `thermal-native.ts`; lowercase `biomechanics-*.ts` guard-регексом `Biomechanics[A-Za-z0-9]*` не считаются; 32 упражнения, ≥107 пучков, ≥35 костей, ≥107 `muscle_*`, ≥35 скинов, GLB/bind/normal, 0 primitive, `buf.len() >= 20` + JSON-чанк `0x4E4F534A`; HQ-валидация: `open-anatomy-male/female.glb` 128/133 мешей Meshopt/quantization ≤35 МБ, каталог ≥147/`muscles` ≥41/уникальные ключи, атрибуция CC BY 4.0/BodyParts3D/MakeHuman; HMR-валидация: `human-muscle-rig*.glb` ≤35 МБ, 4/4 примитива-слоя muscles/bones/connective/shell, skin ≥1/joints ≥100, `extensionsUsed`+`extensionsRequired` Meshopt+quantization); `cargo test --manifest-path tools/he-verify/Cargo.toml` → `37 passed` (28 `biomechanics` + 9 `desktop_ci`; негативные unit-тесты `biomechanics`: битые GLB/каталог/атрибуция/HMR-слои/required/size; итерации 9/11/15); `verify:apk-design` OK; `npm run build` exit 0 (итерация 9: `✓ built in 8m 34s`, `PWA v1.0.3 generateSW precache 364 entries (95235.63 KiB)`, sync-скрипты OK; ранее 6m 45s / 7m 44s — 95098.33 KiB; итерация 7, на тот момент: `✓ built in 3m 11s`, 353 entries, 94618.85 KiB); прямой Vite build exit 0; `npx prettier --check` OK; валидатор спеки (5/5 OK: straight-punch, step-up, barbell-back-squat, barbell-bench-press, barbell-deadlift, итерация 13); QA итерации 15: `biomech-wave15-qa` (390×844/1440×900, `QA_ISSUES=[]` — live rig HMR ready, 28 групп, 13 строк gravity/dynamics + голова MIDLINE, ROM-колонка/подсказка, EN; build 5m 46s / PWA 390 entries / 97945.93 KiB); QA итерации 9: `biomech-wave9-qa` (390×844/1440×900, exit 0, `QA_ISSUES=[]` — гравитационная сводка 12 строк (на тот момент), покрытие 92/107); Android-эмулятор (WebView CDP, итерация 9): 10 секций, `webgl-hq` ready, 12 строк Н·м, 41 мышца/покрытие, 9 поз, 0 ошибок (visible-кадр headless не перерисовывается); QA итерации 7: `biomech-wave7-qa` перезапущен на сборке после полировки P3 (exit 0, `QA_ISSUES=[]`), `biomech-realvideo-qa` — до полировки P3 (VFR + burn-in webm 143 КБ, errors `[]`; код видео не менялся) | `scripts/he-verify.mjs`, `scripts/build-biomechanics-assets.mjs`, `package.json` |

**Разрыв «полного тела» (статус на итерацию 3):** вертикальный срез закрыт — движок `full-body.ts`
принимает спеку `FULL_BODY`, отдаёт все 35 суставов/107 пучков на кадр и валидирует её; 3D-риг
содержит 35 костей и 107 `muscle_*`; UI показывает таймлайн/фазы/HUD/тягу. Остаётся: полная
физика (моменты/GRF) для 28 новых суставов, 3D-поза/ретаргетинг полного тела из спеки,
реальные PCSA/плечи/ROM для proposed-пучков с источниками (сейчас — нормированная модельная оценка),
P1-слой (скоринг/rehab/CV/данные для новых суставов), RU/EN.

---

## 3. Какие навыки уже покрывают биомеханику (не дублировать)

| Навык | Что уже покрывает | Чего не хватает |
| --- | --- | --- |
| `biomechanics-motion-sim` (есть) | Спека движения (полное тело), валидатор, пайплайн «текст → симуляция», таймлайн/HUD/тяга, связка с 3D | Инварианты изменения самого движка/CV/GLB, контент-наполнение с источниками, scoring/rehab |
| `body-map` (доработан) | 2D-карта `js-rich-body-highlighter`, 3D-риг/GLB/слои/лицензии, связка с motion-sim | Живая риггованная HQ-анимация (HQ статична; движение — в «Кинематике» на процедурном риге 35/107), WebGL-производительность на устройстве |
| `strength-sports` | Планы ББ/ПЛ/ТА/арм/стронгмен, RIR/RPE, e1RM, соревнования, safety gates | Специфика биомеханических углов/моментов/техники как отдельного слоя |
| `research` | PubMed/Europe PMC/OpenAlex, уровни доказательности, «нет источника — нет числа» | Готовые протоколы поиска анатомических параметров (ROM, moment arms, PCSA, fiber length) |
| `ui-design`, `design-overhaul`, `app-design-quality` | Токены, APK-маркеры, доступность, визуальный QA | Специфичные паттерны 3D-вьюера/таймлайна/WebGL-памяти |
| `asset-sync` | Синхронизация генерируемых `public/` ассетов | GLB-риг и манифест биомеханики (сейчас покрыто в `body-map/references/3d-anatomy-rig.md`) |
| `testing-workflow`, `professional-quality` | Vitest-сьюты, jsdom, качество/релизные гейты | GLTFLoader-парсинг, синтетические позы/видео, WebGL/эмуляторные прогоны |
| `aas-medicine` | Вещества/дозы/ПКТ/safety, медицинские границы | Травмы/реабилитация/красные флаги в контексте биомеханики (пока общие правила) |
| `orchestration`, `self-learning` | Волны субагентов, проверки до зелёного, память/навыки | — |

---

## 4. Какие навыки/скилы нужны дополнительно (приоритеты)

> **Статус на 25.12.2026:** все перечисленные ниже 11 навыков **созданы** в `.opencode/skills/<id>/SKILL.md` и
> подключены в `AGENTS.md`, `task-router` (`biomechanics-3d`) и агентах. Ниже — зачем они и что покрывают;
> незакрытым остаётся только продуктовый слой (реализация полного тела в движке/3D-риге и наполнение
> реальными данными — см. §5).

### P0 — без этого «качественный инструмент» не собрать

| # | Навык / скил | Зачем | Что должен содержать | Формат |
| --- | --- | --- | --- | --- |
| 1 | **`biomechanics-engine`** | Любая правка `src/engines/biomechanics/**` требует инженерных инвариантов, а не только спеки движения | Карта 38 production-файлов (включая `poses.ts`, `hmr-retarget.ts` и barrel `index.ts`) и потоков данных (`types → exercises → simulator → dynamics/muscles → scoring/whatif/safe-zone → store/sync/export/glb/cv`); R1–R5 и guard; детерминизм (без RNG/времени); единицы/оси/кватернионы/ROM clamp; формат `SimulationFrame`/`SimulationCurve`; правила расширения `JointKey`/`MUSCLE_CATALOG`/каталога; lifecycle тестов/сборки; запрет primitive-мешей и fake physics | Новый навык (аналог `bb-engine`), ~150–250 строк + ссылки на файлы |
| 2 | **`biomechanics-cv-video`** | «Моё видео»/CV — половина инструмента: импорт MP4/MOV, pose 33 точки, трекер грифа, VBT, дефекты, Split-Screen, Live VBT | Пайплайн `video-capture → pose-engine → cv-bar-tracker → cv-pipeline (One Euro/SG/DTW/occlusion/VBT) → live (ThermalGuard) → `BiomechanicsVideoPanel` → export`; калибровка px→см, VFR/PTS, dual projection, ручные правки, safety/private/offline; синтетические треки и пороги точности | Новый навык, P0 если видеоанализ входит в MVP; иначе P1 |
| 3 | **`biomechanics-anatomy-content`** | Полное тело требует реальных ROM/плеч/активаций/прикреплений, а не 35 ID-заглушек; текущий каталог 32 упражнения | Протокол наполнения `full-body-joints/muscles.json` → движок: источники (PubMed/OpenAlex, Terminologia Anatomica/OpenSim-модели, BIOMECH-данные), проверка moment arm/PCSA/fiber length/length-tension, ROM по суставам/полу, правила «нет источника — нет числа», ревью-чек-лист, версионирование каталога | Навык + справочник источников; пересекается с `research`, но нужен отдельный контент-пайплайн |
| 4 | **3D-риг/HQ-анатомия полного тела (скил/ассет)** | Кинематический риг `anatomy_athlete.glb`: 35 костей/107 `muscle_*` (2.44 МБ); HQ Open Anatomy 3D подключена (`open-anatomy-*.glb`, 147 структур/41 группа, статична, CC BY 4.0); остаётся живое движение HQ-модели (риг/LBS) и качество proposed-форм | Источник: Z-Anatomy/BodyParts3D или OpenAnatomy (CC BY 4.0) — уже подключён Open Anatomy 3D; правила имён костей/мешей, bind-поза, L/R-стороны, веса скина, бюджет ≤35 МБ, LOD/KTX2/Draco при необходимости; генератор `build-biomechanics-assets.mjs` + `glb.ts`-валидатор | Расширить `body-map/references/3d-anatomy-rig.md` + ассет-пайплайн; новый HD-пак — отдельным PR |

### P1 — для полноты и качества продукта

| # | Навык / скил | Зачем | Содержание |
| --- | --- | --- | --- |
| 5 | **`biomechanics-scoring-rehab`** | Оценка техники 0–100, дефекты (Butt Wink/Good Morning/валгус/наклон/отрыв пятки/bar loop), What-If, Safe Zone/Rehab | Формулы/веса `scoring.ts`, `disciplines.ts` (BB/PL/WL, судья ПЛ, SMH/LVP), `whatif.ts`, `safe-zone.ts`; evidence-порог только из `research`; красные флаги/направление к врачу; честные границы «скрининг, не диагноз» |
| 6 | **`biomechanics-testing-qa`** (или расширение `testing-workflow`) | Canvas/WebGL/GLB/видео плохо ловятся обычными jsdom-тестами | `test:biomechanics` 32 файла / 606 тестов (на момент плана было 6 — история); Node+`GLTFLoader` парсинг и `validateGlbBufferLayout`; файловые тесты HQ GLB/каталога/атрибуции; синтетические треки; скриншоты 390×844/1440×900, эмулятор/реальное устройство, FPS/RAM, `dispose()`, утечки rAF; визуальные baseline |
| 7 | **`biomechanics-data-export`** | Данные/бэкапы/синк/экспорт — критичный слой для доверия | `store.ts` (localStorage-схемы, Golden Reference, дневник), `sync.ts` (OTA SHA-256, 30 КБ UTF-8), лимиты `pose_track_json` (≤720/96 КБ), `export.ts` (CSV/JSON/SVG/PDF/PNG/burn-in), `glb.ts`, APK share; импорт/восстановление с валидацией и откатом |
| 8 | **`biomechanics-3d-ui`** (или раздел в `body-map`/`ui-design`) | 3D-вьюер/таймлайн — собственный UX и производительность | Пресеты камер, слои/Heatmap/raycast/векторы/Ghost, HUD углов и фаз, клавиатурный таймлайн, 44px/контраст/safe-area/reduced-motion, тёмная/светлая/AMOLED, WebGL2 в WebView, ленивая загрузка/пауза/`dispose`, FPS/RAM-бюджеты |
| 9 | **`biomechanics-safety-medical`** (или протокол в `aas-medicine`) | Границы «не диагностика/не лечение», травмы/реабилитация/боль | Red-flag скрининг, rehab-ограничения (`safe-zone.ts`: ACL/L4–L5/плечо и т.п.), формулировки дисклеймеров RU/EN, запрет дозировок/лечения без врача; связка с `aas-medicine` и `research` |

### P2 — позже / по запросу

- **`biomechanics-integrations`** — импорт/экспорт из внешних устройств и приложений (Speediance/силовые
  тренажёры, FIT/TCX/GPX, CSV/JSON), API/облако (при включённом тумблере), MCP-инструменты для агентов
  (см. отдельный анализ внешних источников `docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md`).
- **`biomechanics-i18n`** — RU/EN-локализация названий упражнений, суставов/мышц, объяснений и карточек
  (сейчас RU-only в каталоге/biomechanics UI; см. ограничения `BB-AUTO-EXECUTION-REPORT-2026-12-21.md`).
- **`biomechanics-video-content`** — генерация/выбор эталонных видео-демонстраций (у LibreFit только
  2 кадра; это отдельный дорогой проект с лицензиями).

### 4.1 Не навыки, а нужные «скилы»/возможности (инструменты и данные)

- **Реальные данные моторики:** moment arms, PCSA, fiber length/pennation, force-length curves, ROM по
  суставам, антропометрия (Winter/de Leva уже в коде) — с источниками и тестами.
- **CV на физическом устройстве:** камера/MediaPipe/GPU, ThermalGuard, замер FPS/RAM (эмулятор
  SwiftShader ~9 FPS не показатель; в отчёте 59–61 FPS в лёгких сценах).
- **Живая HQ-анимация/риг:** OpenAnatomy (CC BY 4.0) уже подключена статично (`open-anatomy-{male,female}.glb`
  7.61/8.13 МБ, 147 структур/41 группа мышц, 128 (male)/133 (female) мешей); GLB, каталог и атрибуция проверяются
  guard (66 prod; + `human-muscle-rig` live-риг LBS) и файловыми тестами `biomechanics-open-anatomy.test.tsx`/`human-muscle-rig.test.ts`; живой риг добавлен в итерации 15 (`anatomy-mode-live`), в итерации 16 — приближённый aim-ретаргет 35-суставных фаз на HMR (`hmr-retarget.ts`: 16/35 суставов, 22 aim-кости, 19 не поддержаны; мышцы/Heatmap не ретаргетятся), остаётся 19 суставов и объединение с 147-структурным HQ;
  Z-Anatomy/BodyParts3D (CC BY-SA 4.0), контроль веса/LOD, KTX2/Draco при >35 МБ.
- **3D/анимационные ассеты:** анимационный HD-пак/текстуры/LOD-слои поверх рига полного тела
  (`anatomy_athlete.glb` 35 костей/107 `muscle_*` уже есть); без primitive-мешей.
- **Видео/датчики:** опционально multi-angle/IMU/force plate; пока 2D/3D pose + ручные правки.
- **QA-инфраструктура:** headless-WebGL/эмулятор, скриншоты/контраст/overflow, GLB-валидатор,
  синтетические треки движений и полные спеки (пример `straight-punch`).
- **Данные-каталог:** 32 конфигурации упражнений → полное тело/сотни упражнений с кривыми и
  объяснениями; пайплайн `build-biomechanics-exercises.mjs`.

---

## 5. Порядок загрузки навыков и следующие продуктовые шаги

1. **Навыки созданы (25.12.2026):** `biomechanics-engine`, `biomechanics-cv-video`,
   `biomechanics-anatomy-content`, `biomechanics-scoring-rehab`, `biomechanics-testing-qa`,
   `biomechanics-data-export`, `biomechanics-3d-ui`, `biomechanics-safety-medical`,
   `biomechanics-integrations`, `biomechanics-i18n`, `biomechanics-video-content` (плюс базовые
   `biomechanics-motion-sim` + `body-map`). Загружай по вопросу; для 3D-задач — обязательно
   `biomechanics-motion-sim` + `body-map`.
2. **P0 — вертикальный срез полного тела (итерация 3, 25.12.2026):** реализовано в `full-body.ts`
   (каталоги 35/107 в `src/data`, `JointKey` 35, детерминированная симуляция/валидатор), 3D-риге
   (`anatomy_athlete.glb` 2.44 МБ/35 костей/107 `muscle_*`, guard ≥107/≥35) и UI
   (`BiomechanicsMotionSim` в секции `sim`); тесты на тот момент 6 файлов / 89, валидатор/guard зелёные. Дополнительно (итерации 4–5):
   видео-студия и чёткий оверлей live/burn-in, вкладка «Позы» (MediaPipe, русский UI), HQ-анатомия Open Anatomy 3D +
   вкладка «Анатомия»; 10 секций; `type-check`=tsgo; остаток — в `docs/biomechanics_integration_plan.md`.
   **Итерация 6 (26.12.2026):** исправления по read-only ревью — «Позы» (аспект-коррекция углов `PoseFrameSize`,
   гонка запуска камеры, честные подсказки при `valueDeg === null`), «Видео-студия» (отмена анализа/burn-in при
   `active=false`, ленивый Split-Screen 3D, `jumpToDefect` с `frames[0].tMs`, очистка `AudioContext`/`srcObject`,
   сброс `input.value`, гонка burn-in), Open Anatomy (ЦМ `comToOpenAnatomyPosition`, `shoulder: []`, русские
   категории, `key={sex}`, pan/`resetDir`), Motion Studio (`tensionNorm`-окраска), Hub (таймер фазы только в `sim`,
   `changeSimMode` сбрасывает `immersive`, 2-фото скан с таймаутом 10 с/`AbortSignal`/очисткой objectURL).
   Остаток P0: полная обратная динамика/GRF для новых суставов, 3D-поза/ретаргетинг полного тела в exercise-вьюере
   (`fullBodyFrame` — опциональный проп без вызова из Hub), живая риггованная HQ-анимация (HQ статична; движение — в
   «Кинематике» на процедурном риге 35/107).
   **Итерация 7 (26.12.2026):** guard 57 prod-файла (+`BiomechanicsVideoOverlay.ts`, `open-anatomy-map.ts`) и
   HQ-валидация `open-anatomy-male/female.glb` (128/133 мешей, Meshopt/quantization, ≤35 МБ), каталога 147/41
   (уникальные ключи) и атрибуции CC BY 4.0; «Позы» — 9 поз (`double_biceps_front/back` — пороги прототипа, у
   `double_biceps_back` явно перенесены с переднего; 6 measure — `neutral`, `criteria: []`, Δ>15° только
   предупреждение; `free`) и экспорт JSON/CSV (`biomech-pose-result.json/.csv`, локально, BOM/RFC-4180);
   `biomechanics-open-anatomy.test.tsx` 10 (+2 файловых теста); на тот момент тесты 13 файлов / 268 (сейчас 606; до
   полировки итерации 7 — 243; история 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417 → 23/450 → 23/460 → 28/547 → 32/606); `npm run build` exit 0
   (`✓ built in 3m 11s`, PWA v1.0.3 precache 353 entries, 94618.85 KiB — после полировки P3; было 2m 19s).
   **Полировка P3:** `viewHintRu`/`poseViewHintRu(poseId)` (ракурс выбранной позы в no_person tips/статусах/пустой
   сцене/«Как снять кадр»), экспорт «Поз» native `saveTextFileApk` + web `Blob`/`<a download>` + отложенный
   `revokeObjectURL` через `setTimeout(..., 0)` (не синхронно), guard `buf.len() >= 20` (было 12 — паника на
   усечённом GLB) + JSON-чанк `0x4E4F534A` в обеих GLB-секциях (legacy/HQ); `biomech-wave7-qa` перезапущен на
   сборке после полировки — exit 0, `QA_ISSUES=[]`; `biomech-realvideo-qa` выполнялся до полировки P3 (код видео
   не менялся).
3. **Затем (P1):** CV/видео на реальном устройстве (`biomechanics-cv-video`), скоринг/реабилитация
   (`biomechanics-scoring-rehab`), 3D UI/производительность (`biomechanics-3d-ui`), данные/экспорт,
   RU/EN (`biomechanics-i18n`).
4. **P2:** интеграции/MCP (`biomechanics-integrations`), RU/EN (`biomechanics-i18n`), видео-контент
   (`biomechanics-video-content`).

**Критерии готовности «качественного инструмента биомеханики» (когда все P0/P1 закрыты):**

- Полное тело: 35 суставов/DOF и ≥107 пучков реально поддержаны движком и 3D-ригом (не только
  каталог), HD-пак ≤35 МБ с атрибуцией, `verify:biomechanics` зелёный.
- Любая спека движения проходит `validate-motion-spec`; каждый кадр детерминирован; мышцы только
  `PULL` (натяжение ≥ 0); нет выдуманных ROM/сил без источника.
- Видео/CV: импорт MP4/MOV, pose 33 точки, трекер/калибровка/VBT/дефекты/Split-Screen работают
  офлайн, проверены на синтетике и реальном устройстве; Live-режим с ThermalGuard.
- UI: таймлайн/пауза/перемотка/HUD углов/Heatmap/слои/камеры на 390×844 и 1440×900, клавиатура,
  контраст AA, 44px, safe-area, RU/EN; `verify:apk-design` и визуальный QA зелёные.
- Данные: store/sync/backup/export с валидацией и откатом; лимиты соблюдены; приватность/офлайн.
- Безопасность: дисклеймер «не диагноз», red-flag гейты, rehab-ограничения; медицинские числа —
  только с проверяемым источником.
- Тесты: unit/движок/GLB/CV/UI/визуальные, guard R1/R3/R5; отсутствие TODO/FIXME/заглушек/фейковой
  физики.

---

## 6. Итерация 3 — фактический результат (25.12.2026)

| Что | Факт |
| --- | --- |
| Движок полного тела | `src/engines/biomechanics/full-body.ts` (~1700 строк, re-export в `index.ts`); каталоги `src/data/biomechanics/full-body-{joints,muscles}.json` (35 суставов/8 регионов, 107 пучков = 34 existing + 73 proposed); `types.ts`: `JointKey` = 35 `FullBodyJointKey`, `LEGACY_JOINT_KEYS` = 7 legacy. API: `FULL_BODY_*`, `getFullBodyCatalogStats`, `evaluateFullBodyCurve` (start/bottom/end + keys), `validateFullBodyMotionSpec`, `simulateFullBodyMotion`, `simulateFullBodyCurve`. Кадр: 35 суставов (заявленные + нулевые `specified:false`), 107 пучков (незаявленные `idle`/0), ЦМ, контакты, `modelNote`; только `PULL` (`tensionNorm`/`activationNorm` ∈ [0,1]); existing — через `MUSCLE_CATALOG`, proposed — «нормированная модельная оценка» без Ньютонов |
| 3D-риг | `anatomy_athlete.glb` 2.44 МБ, 109 sub-mesh (кожа + скелет + 107 `muscle_*`), 35 костей (17 прежних + 18 новых: `Pelvis`, `Jaw`, `Left/RightClavicle`, `Left/RightScapula`, `Left/RightFootArch`, `Left/RightToe`, `Left/RightThumb1/2`, `Left/RightFingers1/2`), 109 PBR-материалов (normalTexture у всех), 3 текстуры, 0 primitive; манифест 35/107; guard ≥107 пучков/≥35 костей/≥107 `muscle_*`/≥35 skin joints |
| UI | `BiomechanicsLabHub.tsx` — **10 секций** (`sim, video, clip, poses, anatomy, diary, optimize, match, wrestling, armlift`; `video` — подрежимы `cv/lab/media`); `sim`: «Полное тело · Motion Studio» / «Упражнение · 3D-симулятор» (один WebGL); Motion Studio: 5 табов, HQ Open Anatomy 3D по умолчанию (`webgl-hq`), «Кинематика» (`webgl-3d`, риг 35/107), SVG-фолбэк; инспектор/график/таймлайн/футер; вкладка «Анатомия» (`open-anatomy-male/female.glb` 7.61/8.13 МБ, 147 структур/41 группа мышц, слои, русский список, M/F, атрибуция); вкладка «Позы» (`poses.ts` + panel); `BiomechanicsVideoPanel`/`VideoStage`/`VideoOverlay` (6 табов инспектора, таймлайн, чёткие 2-слойные линии/углы live и burn-in 960×540); каталог 32 и «Точки настройки» в обоих режимах |
| Тесты | **32 файла / 606 тестов**: движок 15 файлов / 331 (`clip-edit` 15, `core` 21, `cv` 23, `engine` 34, `extras` 9, `full-body` 51, `full-body-rig` 4, `hmr-retarget` 14, `human-muscle-rig` 11, `motion-specs` 6, `muscle-source-registry` 13, `poses` 49, `review-fixes` 20, `rom-reference` 22, `video-whatif` 39), UI 17 файлов / 275 (`biomechanics-3dview-en` 4, `biomechanics-clip-editor` 14, `biomechanics-i18n` 13, `biomechanics-lab-hub` 21, `biomechanics-labhub-en` 20, `biomechanics-live-anatomy` 15, `biomechanics-media-library` 8, `biomechanics-motion-sim` 37, `biomechanics-muscle-source` 8, `biomechanics-open-anatomy` 16, `biomechanics-poses-panel` 50, `biomechanics-talktofit` 9, `biomechanics-talktofit-player` 7, `biomechanics-video-studio` 34, `biomechanics-video-whatif` 9, `biomechanics-video-whatif-en` 6, `video-lab-hub` 4) — все зелёные; guard 66 prod; `cargo test` 37 (28 + 9 `desktop_ci`). История: 6/89 → … → 23/450 → 23/460 → 28/547 → 32/606 |
| HQ-анатомия и видео-камера (итерации 4–5) | Open Anatomy 3D (BodyParts3D/HuBMAP/MakeHuman, CC BY 4.0; ~1.03M треуг., Meshopt, 128 (male)/133 (female) мешей; GLB/каталог/атрибуция проверяются guard и 2 файловыми тестами) статична (анатомическая поза), Heatmap по 41 группе из `FullBodyFrame`, выбор пучка/мыши; `BiomechanicsVideoOverlay.ts` — `drawPoseOverlay` (14 пар, cyan/amber, капсулы углов), burn-in 960×540 30 FPS с оверлеем; fake-camera QA: live-canvas, заглушка без позы; `detectForVideo` для кадров; **не проверено** на физическом Android-устройстве; полная физика 35 суставов не реализована; `docs/BIOMECHANICS-REFERENCES-QUALITY-AUDIT-2026-12-25.md` (DeekWeb — не видео; poses-репо — прототип; workout-free отклонён) |
| Итерация 6 — исправления по ревью (26.12.2026) | «Позы»: `PoseFrameSize` (3-й опциональный аргумент `evaluateBodybuildingPose`/`angleDeg`, `{width,height}`/`{aspect}`, дефолт 1:1) — аспект-коррекция углов; панель передаёт реальные `videoWidth/Height`/`naturalWidth/Height`; гонка запуска камеры (`cameraStartingRef`/`cameraSessionRef`/`activeRef`, guard до `await getUserMedia`, остановка устаревших потоков, инвалидация при фото/демо/повторе/скрытии/unmount); честные подсказки при `valueDeg === null`. «Видео-студия»: отмена анализа файла/второй проекции и burn-in при `active=false` (`abortRef`/`frontAbortRef`/`burnAbortRef`, сброс `busy/progress/status`, поздние промисы игнорируются, objectURL сохраняются); `Biomechanics3DView` только при `activeTab === 'scene3d'`; `jumpToDefect` с `frames[0].tMs` и «+{мс} мс от начала разбора»; очистка `AudioContext`/`srcObject` при отказе live-камеры; сброс `input.value`; защита гонки burn-in. Open Anatomy: ЦМ `comToOpenAnatomyPosition`, `shoulder: []`, русские категории (`ANATOMY_CATEGORY_LABELS_RU`/`anatomyCategoryRu`), `chooseSex`/сброс статусов/`key={sex}`, «статичная поза», pan (`resetDir`). Motion Studio: `tensionNorm`-окраска. Hub: таймер фазы только в `sim`, `changeSimMode` сбрасывает `immersive`/fullscreen, 2-фото скан (`loadImageWithTimeout` 10 с + `AbortSignal` + `mountedRef`/`photoScanSeqRef` + очистка objectURL), `runWhatIf` чистит таймер, сброс `input.value`. Прогоны (на момент итерации 6): `test:biomechanics` 218 passed, `type-check` exit 0, `verify:biomechanics` OK (41 файл), `verify:apk-design` OK, `npx prettier --check` 81 файл OK, `npm run build` exit 0 (`✓ built in 1m 12s`, PWA 353 entries); `type-check:tests` — 3 чужие arm-ошибки (наши файлы 0); браузерный QA после итерации 6 не перезапускался |
| Итерация 7 — остаток и следующий шаг (26.12.2026) | Guard 57 prod-файла (35 TS движка (вкл. 4 файла `talktofit-player/`, `clip-edit.ts`, `video-whatif.ts`) включая `poses.ts`/`index.ts` + 16 `Biomechanics*.tsx` + `BiomechanicsVideoOverlay.ts` + `open-anatomy-map.ts` + `thermal-native.ts` + 3 build-скрипта) + HQ-валидация: `open-anatomy-male/female.glb` (≤35 МБ, glTF 2.0, JSON-чанк, `meshes ≥120` — 128/133, `extensionsUsed`: `EXT_meshopt_compression`, `KHR_mesh_quantization`), `open-anatomy-catalog.json` (≥147, `muscles` ≥41, непустые уникальные `key`), `OPEN_ANATOMY_ATTRIBUTION.md` (CC BY 4.0, BodyParts3D, MakeHuman). «Позы» — 9 (`BodybuildingPoseId`): 2 reference (`double_biceps_front`, `double_biceps_back` с явной пометкой переноса порогов с переднего ракурса), 6 measure (`side_chest`, `triceps_side`, `lat_spread_front`, `lat_spread_back`, `abs_thigh`, `most_muscular`: `verdict: 'neutral'`, `criteria: []`, Δ>15° — предупреждение, без порогов), `free`; UI `bp-pose-<id>`, `bp-measure-note`/`bp-criteria`, колени/ТБС у measure; экспорт `bp-export` → `bp-export-json`/`bp-export-csv` (фиксированные `biomech-pose-result.json/.csv`, JSON-поля с `sourceNoteRu`/`disclaimerRu`/`disclaimerSubRu`, CSV BOM `\uFEFF` + RFC-4180 + CRLF; в полировке P3 — подсказки ракурса `viewHintRu`/`poseViewHintRu`, native `saveTextFileApk`, web `Blob`/`<a download>` + отложенный `revokeObjectURL` через `setTimeout(..., 0)`, честные статусы ошибок). Файловые тесты HQ +2 (`biomechanics-open-anatomy.test.tsx` 10). Полировка P3: guard без изменения состава/вывода (57 prod + HQ) — legacy-GLB `buf.len() >= 20` (было 12 — паника на усечённом файле) + JSON-чанк `0x4E4F534A` в обеих GLB-секциях (legacy/HQ). Прогоны после полировки P3 (на тот момент; сейчас 23 файла / 460 тестов): `test:biomechanics` 273 passed (движок 8/162: poses 49; UI 5/111: poses-panel 46, open-anatomy 10), `type-check` exit 0, `verify:biomechanics` OK (57 prod + HQ), `verify:apk-design` OK, Prettier OK, `npm run build` exit 0 (`✓ built in 3m 11s`, PWA v1.0.3 precache 353 entries, 94618.85 KiB); `type-check:tests` — 3 чужие arm-ошибки; браузерный QA итерации 7: `biomech-wave7-qa` перезапущен на сборке после полировки P3 (390×844/1440×900, exit 0, `QA_ISSUES=[]`: HQ `webgl-hq` / «Кинематика» `webgl-3d` / упражнение canvas / видео-студия демо / 9 поз + measure + back + экспорт JSON+CSV / «Анатомия» 41 + CC BY 4.0 / темы overflow 0 / errors 0), `biomech-realvideo-qa` (реальный MP4 `barbell-back-squat.mp4`: `result: true`, VFR-статус, burn-in webm 143 КБ 7.9 с 960×540 30 FPS, cyan 10 750 / amber 720, errors `[]`) выполнялся до полировки P3 — код видео не менялся. На первичном отчёте итерации 7 (до полировки) — 243 теста, `build` 2m 19s / 94659.86 KiB (история) |
| Итерация 15 — de Leva Table 4 + срединная голова, ROM-справочник, реестр PCSA/Fmax, живой риг HMR, RU/EN панелей | `DE_LEVA_BODY` = Table 4 (M/F, 3 радиуса; `segmentInertia3DKgM2`; `DE_LEVA_TRUNK_PARTS`), 13 строк gravity/dynamics + `CRANIO_CERVICAL` MIDLINE, `rom-reference.ts` (33/65 DOF, 18 источников, колонка «ROM-ориентир»), `muscle-source-registry.ts` (58/73 proposed, 289 значений, 15 `NOT_FOUND`), `human-muscle-rig` v1.2.0 (2.17/2.19 МБ M/F, 118 суставов, 8 клипов, 28/28 групп, 102/107 пучков, `BiomechanicsLiveAnatomy3D` + `anatomy-mode-live`), guard `check_human_muscle_rig`; RU/EN VideoStage/Overlay/VideoPanel-canvas, Poses, ClipEditor, Armlifting, 3DView/FullBody3D/TalkToFit, AnatomyPanel live |
| Итерация 16 — HMR-ретаргет, PCSA в UI, ROM 35/65, EN движка/What-If/Video, σ provenance | `hmr-retarget.ts` (22 aim-кости, 16/35 суставов, 19 не поддержаны; `retargetFullBodyFrameToHmr`/`retargetHmrForMotionSpec`, `HMR_RETARGET_NOTE_RU/_EN`, rest-позиции HMR CC BY 4.0 вшиты; `BiomechanicsLiveAnatomy3D` `externalPose`/`data-pose-source` (`poseSource` удалён; атрибут из фактического состояния: motion/clip/rest) motion > clip > rest; `BiomechanicsAnatomyPanel` `live-anatomy-pose-controls` — тумблер, 5 FULL_BODY-спек, фаза 0–100, reset, note RU/EN; мышцы/Heatmap не ретаргетятся — LBS-скиннинг HMR); `biomechanics-muscle-source.ts` + блок `motion-muscle-source` (58/73, 289 значений, 14 источников; `SOURCED`/`NOT_FOUND`/`NOT_IN_REGISTRY`; existing → `NOT_IN_REGISTRY`; справочно, не в активации/скоринге); ROM 35/65 DOF (22 сустава, 66 направлений, 20 источников; `yamada2025` L4–L5 2 направления, `tani2023` КПС; 30 DOF без проверенных данных; `rom-reference.ts` не менялся, реестр заморожен); EN `biomechanics-labhub-en.ts` (`translateCoachVerdict`/`translateDefect*`/`translateSafeZone*`/`translateWhatIf*`/`translateArchetype*`/`translateMatchmaker*`, `LABHUB_EN_DICT`, `BUNDLE_NAME_EN`/`BUNDLE_INFO_EN` 34, `exerciseDisplayName`; `data-testid="biomech-sim-verdict"`), `biomechanics-video-whatif-en.ts` (72 ключа, 32 пучка, 15 групп, 9 ошибок, 8 порогов, 11 пресетов; движок `video-whatif.ts` не менялся — RU-поля/JSON RU by design), VideoPanel (`videoCalibrationNoteEn`/`videoOcclusionMessageEn`/`videoGuardReasonEn`/`videoDualSummaryEn`, `nameLatin`, вердикт/дефекты/Safe Zone через `translateCoachVerdict`/`translateDefectMessage`/`translateDefectCue`/`translateSafeZone`); `anthropometry.ts` — provenance σ (30 Н/см² не менялось; Erskine 2009 30±5; разброс 15–61; реестр PCSA к активации не подключён); `package.json` `test:biomechanics` +3 UI-файла; **32 файла / 606 тестов** (15/331 + 17/275), guard **66 prod-файлов** (38 TS движка + 4 data `.ts` + 20 UI + 3 скрипта + `thermal-native.ts`), `cargo test` 37 passed (28 + 9 `desktop_ci`) |
| Честные границы | `full-body.ts` — кинематико-нормированный слой (не полная обратная динамика для 28 новых суставов/73 proposed) + статическая гравитационная сводка `summarizeFullBodyGravity` (итерация 9: только сила тяжести дистальных сегментов тела, Н·м/Дж, сагиттальная проекция; без инерции/GRF/внешней нагрузки и не «момент в суставе»); HQ Open Anatomy 3D статична (без рига/анимации), движение полного тела показывается в опциональном режиме «Кинематика» на процедурном риге `anatomy_athlete.glb` (35/107; фазы меняют Heatmap 41 группы/выбор пучка; покрытие 107 пучков раскрыто в UI в итерации 9: 92 на 41 группе, 15 честно без меша); `fullBodyFrame` в `Biomechanics3DView` из Hub не передаётся; proposed-меши — параметрические loft-приближения; вкладка «Позы» — 9 поз: 2 reference с ориентирами прототипа (у `double_biceps_back` пороги перенесены с переднего ракурса — не судейская оценка), 6 measure без вердикта и без порогов, `free`; HQ GLB/каталог/атрибуция проверяются guard и файловыми тестами, но HQ остаётся статичной; P1 (скоринг/rehab/CV/данные новых суставов, RU/EN) — следующий шаг; негативные тесты Rust-guard — 17 `cargo test` (итерация 9); физический Android/камера/60 FPS не проверялись (эмулятор: WebView CDP DOM + PSS 164 569 КБ); **итерация 16:** HMR-ретаргет приближённый (aim-кости, 16/35 суставов, 19 не поддержаны; мышцы/Heatmap не ретаргетятся); ROM 35/65 DOF (30 DOF без проверенных данных); PCSA/Fmax в UI — справочно, к активации не подключён; σ = 30 Н/см² с provenance-комментарием (разброс 15–61 Н/см²); moment arms из `.osim` — только статьи (20 значений), 15 `NOT_FOUND`; EN покрывает движковые сообщения LabHub/Video What-If/VideoPanel, но RU-остатки — `noteRu`/`summaryRu` полного тела, warnings cv-pipeline и voice/live cue, `name_ru` упражнений, экспорт CSV/JSON/PDF/SVG, скрытые панели, неизвестные шаблоны → RU-fallback, экспорт «Поз» JSON/CSV, HQ-подписи `open-anatomy-map` |
