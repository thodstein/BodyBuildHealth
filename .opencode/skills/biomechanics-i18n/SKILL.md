---
name: Biomechanics i18n (RU/EN-локализация биомеханики)
description: 'Локализация модуля биомеханики BodyBuildHealth (RU/EN): что уже есть RU/EN и что RU-only, локальный store `he_locale_v1` (`getLocale`/`useLocale`/`pick`), термины суставов/мышц/DOF и `name_ru`/`name_en`, плюрализация `ru-plural`, форматирование чисел/углов/единиц, неизменяемые бренды/ID/ключи, доступность/контраст и тесты. Используй, когда просят «перевести/локализовать биомеханику», «RU/EN», «английские названия упражнений/мышц», «склонения/плюрализация», «формат чисел/единиц», «EN-словарь», «aria-label на английском» или правят `BiomechanicsLabHub.tsx`, `BiomechanicsVideoPanel.tsx`, `scoring.ts`/`safe-zone.ts`/`whatif.ts` тексты, `ru-plural.ts`, `support-calc-i18n.ts`.'
---

# Biomechanics i18n: RU/EN-локализация

Навык фиксирует фактическое состояние RU/EN в биомеханике, правила терминов и форматирования и порядок
добавления EN без порчи расчётов и существующих RU-тестов. Для задач биомеханики сначала загрузи
`biomechanics-motion-sim` + `body-map`; для UI/доступности — `ui-design`; для движка — `biomechanics-engine`.

## Когда применять

- «Добавь английский в биомеханику / переведи экран / кнопки / подсказки / отчёты».
- «Как назвать сустав/мышцу/пучок/дефект по-английски», «когда `name_en` упражнений используется в UI (итерация 16, `exerciseDisplayName`)».
- «Склонение числительных», «1 повторение / 2 повторения / 5 повторений», «как форматировать числа/углы/единицы».
- «Локализация экспорта/PDF/CSV подписей», «EN-тесты/словарь», «`aria-label` и `<html lang>`».

## Текущее состояние (as is, 2026-12-25; обновлено итерациями 13–16 — 28.12.2026)

- **Инфраструктура locale** — `src/data/interactions-labels.ts`: `Locale` (`'ru' | 'en'`), ключ
  `localStorage` `he_locale_v1`, RU по умолчанию; `setLocale()` сохраняет локаль, синхронизирует
  `<html lang>` и шлёт событие `he-locale`; `getLocale()`, `useLocale()`, `pick(locale, ru, en)`.
- **Словари-образцы:** `src/ui/screens/support-calc-i18n.ts` (`CALC_EN_DICT`), `src/ui/screens/strength-sport/
strength-sport-i18n.ts` (`SS_EN_DICT`), `support-diary-i18n.ts`: ключ — русская строка, неизвестная строка →
  честный RU-fallback (EN не выдумывается). `docs/BB-AUTO-EXECUTION-REPORT-2026-12-21.md` фиксирует, что
  EN-локализация legacy-блоков ББ-авто исключалась пользователем — не выдавай RU-only код за RU/EN.
- **Что уже RU/EN в биомеханике:**
  - **EN-словарь (итерации 13–14; `src/ui/screens/TrainingScreen_parts/BiomechanicsI18n.ts` — prod-файл guard):**
    `BIOMECH_EN_DICT` (399 ключей: 263 итерации 13 + 136 итерации 14 (CV-студия); ключ = точная RU-строка), `biomechT(locale, ru)` (RU → ru; EN → `BIOMECH_EN_DICT[ru] ?? ru` —
    неизвестное остаётся RU), `useBiomechT()` → `{ locale, L(ru, en?) }`; реэкспорт `getLocale`/`pick`/`setLocale`/`useLocale`/`Locale`.
    Подключено: `BiomechanicsLabHub` (10 секций, дисциплины `BB/PL/WL`, шапка, режимы sim/видео-подрежимы, `⚙ Точки настройки`),
    `BiomechanicsMotionSim` (табы + `locale` в зависимостях `useMemo`, шапка/чипы, 4 сводки — заголовки/шапки таблиц/aria,
    сцена/ракурсы/тумблеры/зум, таймлайн, футер, `REGION_RU/ROLE_RU/MODE_RU` → EN и в таблицах, и в списке пучков/инспекторе;
    движковые `noteRu`/`gravitySummary.noteRu`/`dynamicsSummary.noteRu` остаются RU), `BiomechanicsVideoWhatIfPanel`
    (итерация 16: все статические строки/подсказки/пресеты/muscle rows/summary/note/error labels — через
    `whatifUiEn`/`biomechanics-video-whatif-en.ts`; движковые `result.summaryRu/noteRu` и `e.labelRu`/`thresholdRu` —
    RU by design), `BiomechanicsMediaLibrary` (поиск/фильтры/
    типы/избранное/сравнение/пустые состояния, `MB/KB/s`; названия упражнений — данные). RU по умолчанию байт-в-байт прежний; тест
    `biomechanics-i18n.test.tsx` (13: полнота словаря ≥100 ключей/непустой EN/≠RU/без кириллицы, `biomechT`/`useBiomechT`,
    живое переключение `setLocale(«en») → «ru»` на MotionSim/MediaLibrary/LabHub, вкл. вкладку «Пучки» без RU-утечек
    role/region/mode). Честно: это частичный EN — см. список RU-only ниже.
  - **EN остатка панелей (итерация 15, `L(ru, en)` с явным EN, общий словарь 399 не менялся):** `BiomechanicsVideoStage.tsx` + `BiomechanicsVideoOverlay.ts` (`computeOverlayAngles(..., locale)`/`drawPoseOverlay`, `OVERLAY_WAITING_TEXT_EN/HINT_EN`) и `BiomechanicsVideoPanel.tsx` (locale в Live VBT/burn-in canvas); `BiomechanicsPosesPanel.tsx` (82 `L`) + UI-словарь `biomechanics-poses-en.ts` (63 записи; экспорт JSON/CSV — RU); `BiomechanicsClipEditor.tsx` (81 `L`) + `biomechanics-clip-en.ts` (45 ключей, `clipEnHudValue`; canvas-overlay локаль); `BiomechanicsArmliftingPanel.tsx` (85 `L`) + `BiomechanicsArmPanelShared.tsx`; `Biomechanics3DView.tsx`, `BiomechanicsFullBody3D.tsx`, `BiomechanicsTalkToFit3D.tsx` (`talkToFitMatchNote(entry, locale)`); `BiomechanicsAnatomyPanel.tsx` (HQ-режим: `BUNDLE_COVERAGE_TEXT_EN`/`ANATOMY_SYSTEM_LABELS_EN`/`anatomyLabelEn` для систем/покрытия, русские подписи 41 группы `open-anatomy-map` остаются RU; live-режим в EN полностью латиница; кнопка HQ — «HQ-анатомия · 147 структур»).
  - **EN движковых сообщений и What-If (итерация 16, новые модули):**
    - `biomechanics-labhub-en.ts` — `translateDefect`/`translateDefectMessage`/`translateDefectCue`/`translateDefects`,
      `translateCoachVerdict` (=`translateScoringVerdict`; учитывает нижний регистр cue в `loss` через
      `SCRIPTED_CUE_LOWER_EN`), `translateRecommendations`/`translateRecommendationLine`,
      `translateSafeZone` (+message/flags/advice/noteRu полного тела), `translateWhatIfRecommendation`/`translateWhatIfMessage`,
      `translateArchetype`/`translateArchetypeMessage`, `translateMatchmaker`/`translateMatchmakerItem`/`translateMatchmakerString`,
      `translatePlannerLabel`, `translateLoopMessage`/`translateLabhubMessage`, `LABHUB_EN_DICT`,
      `BUNDLE_NAME_EN`/`BUNDLE_INFO_EN` (34 пучка), `bundleDisplayName`/`bundleDisplayInfo`, `exerciseDisplayName`
      (использует `name_en` упражнений), `labhubUnit`, `labhubT`; RU → исходная строка байт-в-байт, неизвестное → честный
      RU-fallback. Подключено в `BiomechanicsLabHub` (EN-ветка секций sim/optimize/match/diary, `data-testid="biomech-sim-verdict"`).
    - `biomechanics-video-whatif-en.ts` — `WHATIF_UI_EN` (72 ключа: охваты, 26 параметров, группы, быстрые суставы,
      подсказки, единицы, 11 пресетов label+description, `parameters.noteRu`), `WHATIF_MUSCLE_NAME_EN` (32),
      `WHATIF_GROUP_EN` (15), `WHATIF_ERROR_LABEL_EN` (9), `WHATIF_ERROR_THRESHOLD_EN` (8), `whatifSummaryEn`,
      `whatifNoteEn`, `whatifParamsNoteEn`, `whatifMuscleNameEn`, `whatifGroupEn`, `whatifErrorLabelEn`,
      `whatifErrorThresholdEn`, `whatifUiEn`. `BiomechanicsVideoWhatIfPanel` использует их для всех статических строк;
      движок `video-whatif.ts` не менялся (RU-поля/JSON `biomechanics.whatif.v1` — RU by design).
    - `BiomechanicsVideoPanel.tsx` — экспортируемые `videoCalibrationNoteEn` (диск/рост/отрезок), `videoOcclusionMessageEn`
      (3 варианта), `videoGuardReasonEn` (4 варианта, суффикс низкого заряда), `videoDualSummaryEn`
      (`analyzeDualProjection().summary`), EN-имена пучков через `nameLatin`, вердикт/дефекты/Safe Zone через общие
      трансляторы `labhub-en` (`translateCoachVerdict`, `translateDefectMessage`, `translateDefectCue`, `translateSafeZone`,
      вкл. `jumpToDefect`).
    - `biomechanics-muscle-source.ts` — справочный блок PCSA/Fmax/Lopt RU/EN (`formatMuscleSourceBlock`; «справочно — не
      используется в активации и скоринге»).
    - Честный RU-остаток итерации 16 (история итерации 16): движковые `noteRu`/`summaryRu` полного тела, warnings cv-pipeline и voice/live cue,
      `name_ru` упражнений (данные-контент), экспорт CSV/JSON/PDF/SVG, скрытые панели, неизвестные шаблоны → RU-fallback,
      экспорт «Поз» JSON/CSV, HQ-подписи `open-anatomy-map`, глубокие легаси-блоки MotionSim/LabHub.
  - **EN видео-студии и Motion Studio (итерация 17, новые модули):**
    - `biomechanics-cv-en.ts` — `CV_FULL_BODY_NOTE_EN`, `cvFullBodyNoteEn`, `cvOcclusionMessageEn` (общий хелпер occlusion),
      `translateCvWarning` (11 шаблонов warnings `cv-pipeline`: обрезка сета, PTS non-mono, VFR, massLoss-окклюзия,
      Subject Lock, приближённая калибровка, диск не найден, fallback трека запястий, повторы не распознаны, CoP
      «клевок на носки», Safe Zone (видео) через `translateSafeZoneFlagMessage`), `translateLiveCue` (spoken `0.49 — stop!`,
      summary, depth labels, «Отсечка по Velocity Loss N% на повторе M», «Целевой порог Velocity Loss не достигнут —
      продолжай подход», «Нет повторений для озвучки.», «Глубина норматива достигнута», «Глубже»), `liveCueSpeakLang`
      (`en-US`/`ru-RU`); RU passthrough, неизвестное → RU-fallback. Подключено в `BiomechanicsVideoPanel.tsx` (статус
      `res.warnings[0]`, `.bv-warn`, note полного тела `biomech-cv-full-body-note`, live `cueText`/`liveInfo.cue` HUD и TTS);
      `live.ts` аддитивно `speakCueQueue(texts, opts?: { lang?: string })` (дефолт `'ru-RU'`); `data-testid`/RU-строки не менялись.
    - `biomechanics-motion-en.ts` — `MOTION_EN_DICT` (38 ключей), `motionEn`/`motionText`/`motionListEn` (RU passthrough,
      EN без кириллицы, fallback RU). EN-поля `full-body.ts` (аддитивно: `FullBodyMotionPhase.labelEn?`,
      `FullBodyMotionSpec.{sourceTextEn?,assumptionsEn?,limitationsEn?}`, `FullBodyFrame.{phaseLabelEn?,modelNoteEn?}`,
      `resolvePhaseLabelEn`; RU `phaseLabel`/`modelNote` не изменены) и 5 JSON-спек: 31 `phases[].labelEn`, 5 `sourceTextEn`,
      19 `assumptionsEn`, 14 `limitationsEn` (длины/порядок = RU; RU-поля байт-в-байт). EN в `BiomechanicsMotionSim.tsx`:
      «Методика» (5 абзацев «Границы модели», 4 секции, карточка движка, бейджи регионов через `regionLabel`),
      `modelNote` (панель+футер `motion-model-note`), фазы (`phaseLabelEn`/`labelEn` в HUD `motion-phase`, таймлайне,
      кнопках, `aria-valuetext`, карточке фазы), `assumptions`/`limitations`/`sourceText`/`contacts`/`kineticChain`,
      «Заявленных пучков» (заголовок, счётчик, инвариант, aria, активация/режим/PULL/суставы), график кривой
      (aria/title/оси/статистика/пустое состояние/hint), сцена (кикер, `sceneNote`, легенды, SVG `<title>`/CoM/empty,
      tooltip ракурсов), футер. `BiomechanicsI18n.ts` не менялся. Тесты: `full-body.test.ts` 51→54,
      `biomechanics-motion-sim.test.tsx` 37→40, `biomechanics-i18n.test.tsx` 13→18; `biomechanics-video-studio.test.tsx`
      34→40 (+ EN-демо без кириллицы, RU-возврат ноты, все 11 шаблонов warnings/note/live-куи, UI warnings EN/RU).
    - Карточка повторов `biomech-rep-analysis` (итерация 17) — строки RU/EN через `L(ru,en)`; данные движка
      (`cv-rep-analysis.ts`) дают cue EN «<Action>: <fact>, aim for <target>» / RU «…, цель — …»; профили
      `video-analysis-profiles.json` — noteRu/En «пороги иллюстративные, не норматив».
    - Защиты после ревью итерации 17: `motionEn`/`translateCvWarning` ищут только собственные ключи словарей
      (`constructor`/`__proto__`/`toString` → RU-fallback строкой, не функция); `validateFullBodyMotionSpec`
      проверяет типы `sourceTextEn`/`phases[].labelEn` и длину `assumptionsEn`/`limitationsEn` = RU (пустая
      строка = честный RU-fallback); `speakCueQueue(…, { lang })` покрыт тестом web-фолбэка (`ru-RU` по умолчанию, `en-US`).
  - **EN CV-студии (итерация 14, `BiomechanicsVideoPanel.tsx`):** словарь 263 → 399 ключей (+136); переведены шапка/тулбар/демо/статусы, 6 табов инспектора, Оценка/Дефекты/Метрики/3D Split-Screen/What-If/Данные, таймлайн, Live VBT, dual Side+Front, экспорт-кнопки, ручная правка, карточка `biomech-cv-full-body` (`н/д` → `n/a`), дисклеймер; `useBiomechT()` с `L`/`locale` в зависимостях; RU по умолчанию байт-в-байт. Остаётся RU: движковые `verdict`/`warnings`/`noteRu`/defect `message`/`cue`/`nameRu`, `BiomechanicsVideoStage`/`Overlay`/`3DView` и прочие панели. Тесты: `biomechanics-video-studio.test.tsx` 25 → 27 (+2: EN-оболочка/результат + возврат RU; движковые строки RU). (Граница итерации 14; в итерации 16 движковые `verdict`/defect `message`/`cue`/Safe Zone переведены `biomechanics-labhub-en.ts`, `warnings`/`noteRu`/`name_ru` — остаются RU; см. раздел итерации 16 выше.)
  - `src/data/biomechanics/exercises.json`: у всех 32 упражнений есть `name_ru` и `name_en`
    (32/32; `name_en?` в `ExerciseBiomechanicsConfig`, `types.ts`). UI: RU-ветка — `name_ru`; EN-ветка —
    `exerciseDisplayName(locale, exercise)` (`biomechanics-labhub-en.ts`, итерация 16): `name_en` с fallback на `name_ru`.
  - `archetype.ts`: карточка архетипа содержит `titleRu` и `titleEn` (5 архетипов), `summary` и
    `recommendations` — RU-поля движка; в EN-ветке UI `BiomechanicsLabHub` показывает `titleEn` и переводит
    `summary`/`recommendations` через `translateArchetype` (`biomechanics-labhub-en.ts`, итерация 16).
  - `createCustomExercise` (`exercises.ts`): `name_ru` из ввода, `name_en = name_ru` (fallback, не перевод).
- **Что RU-only (актуально после итераций 15–17):**
  - `BiomechanicsLabHub.tsx`: EN-ветка секций sim/optimize/match/diary через `biomechanics-labhub-en.ts` (итерация 16);
    зоны Safe Zone/кнопки/статусы, дата `toLocaleDateString('ru-RU')` и глубокие легаси-блоки — RU-only.
  - Тексты движка (RU by design): `scoring.ts` (`message`, `cue`, `verdict`, `recommendations`), `disciplines.ts`
    (`label`, `disciplineLabel`), `whatif.ts` (`recommendation`), `safe-zone.ts` (`message`, `advice`),
    `matchmaker.ts` (`note`, `machineSeatHint`, `preset.note`), `archetype.ts` (`summary`, рекомендации),
    `export.ts` (заголовок «Биомеханический разбор», дефолтная дисциплина «Бодибилдинг»), `closed-loop.ts`
    (`note`, подписи payload), `video-whatif.ts` (RU-поля и JSON `biomechanics.whatif.v1`), `full-body.ts`
    (`noteRu`/`summaryRu` полного тела; `modelNote`/`phaseLabel` RU-ветка; аддитивные EN-поля — итерация 17),
    `cv-pipeline.ts` (`warnings` — с итерации 17 переводятся `translateCvWarning`), voice/live cue (с итерации 17 —
    `translateLiveCue`/`liveCueSpeakLang`).
  - Тексты движка в UI переводятся EN-трансляторами (`biomechanics-labhub-en.ts`, `biomechanics-video-whatif-en.ts`,
    `biomechanics-cv-en.ts`, `biomechanics-motion-en.ts`, `videoCalibrationNoteEn`/`videoOcclusionMessageEn`/
    `videoGuardReasonEn`/`videoDualSummaryEn`); неизвестные/непокрытые шаблоны → честный RU-fallback.
  - **Остаётся RU в EN (после итерации 17):** VideoPanel — `e.message` движка в catch-статусах, экспортные отчёты
    CSV/JSON/SVG/PDF/PNG, `exercise.name_ru` (данные-контент), неизвестные шаблоны → RU-fallback; MotionSim —
    `selectedMuscle.note` (данные спек `muscles[].note`), `simulation.error` (валидатор движка при невалидной спеке),
    fallback-пути (`titleRu` без `titleEn`, `frame.phaseLabel`/`modelNote` без EN-полей — движок/спеки их дают);
    скрытые панели/Stage вне итерации.
  - Данные-контент и экспорт: `name_ru` упражнений (данные), экспорт CSV/JSON/PDF/SVG — RU-подписи; экспорт «Поз»
    JSON/CSV (`biomech-pose-result.json/.csv`, `poseLabelRu`/`headlineRu`/`summaryRu` и др.) — RU; HQ-подписи
    `open-anatomy-map` (`OPEN_ANATOMY_ATTRIBUTION_RU`, `OPEN_ANATOMY_DISCLAIMER_RU`, русские подписи 41 группы, систем
    и 12 категорий) — RU; скрытые панели; глубокие легаси-блоки MotionSim/LabHub. HQ/AnatomyPanel live и EN-путь
    Motion Studio/видео-студии — полны (итерации 15–17).
  - `archetype.ts`: `summary`/`recommendations` — RU (у карточки есть `titleRu`/`titleEn`); `createCustomExercise` —
    `name_en = name_ru`.
  - Отдельного RU/EN-глоссария биомеханики (суставы/мышцы/DOF/дефекты) в коде нет; `MUSCLE_CATALOG`
    (`muscles.ts`) хранит `nameRu`/`nameLatin` (EN-имена 34 пучков LabHub — `BUNDLE_NAME_EN` в
    `biomechanics-labhub-en.ts`); `name_en` упражнений в `src/ui` используется с итерации 16 через
    `exerciseDisplayName` (RU — `name_ru`).

## Правила терминов

- **Единый источник терминов.** При добавлении EN веди один RU↔EN-словарь биомеханики (отдельный модуль
  i18n по образцу `CALC_EN_DICT`/`SS_EN_DICT` или расширение существующего) — не дублируй переводы по
  экранам. Ключи — коды (`JointKey`, `bundle_id`, `DefectCode`, `DisciplineProfile`), значения — пары ru/en.
- **Суставы/DOF (`JointKey`):** коды (`ANKLE`, `KNEE`, `HIP`, `LUMBAR_L4_L5`, `SHOULDER`, `ELBOW`, `WRIST`,
  DOF из `full-body-joints.json`) не переводятся и остаются ключами. Подписи: `ANKLE` → «Голеностоп» / Ankle,
  `KNEE` → «Колено» / Knee, `HIP` → «Тазобедренный сустав» / Hip, `LUMBAR_L4_L5` → «Поясница L4–L5» /
  Lumbar L4–L5, `SHOULDER` → «Плечо» / Shoulder, `ELBOW` → «Локоть» / Elbow, `WRIST` → «Запястье» / Wrist.
  Названия степеней свободы — анатомические термины (сгибание/разгибание → flexion/extension и т.д.), не
  выдумывать новые суставы/DOF.
- **Мышцы и пучки:** `bundle_id`/`group_id` (`vastus_lateralis`, `gluteus_maximus_superior`, `quadriceps`)
  не переводятся; для отображения нужен словарь `bundle_id → {ru, en}` (сейчас `nameRu` в `MUSCLE_CATALOG`
  есть, EN нет — добавляй поле/словарь и тест полноты, а не машинный перевод на лету).
- **Упражнения:** при `locale === 'en'` бери `name_en` с честным fallback на `name_ru` (если EN нет);
  `name_ru` обязателен (`exercises.ts` валидация). Пользовательские упражнения не переводить: их
  `name_ru`/`name_en` — то, что ввёл пользователь (сейчас `name_en = name_ru`).
- **Устоявшиеся термины/аббревиатуры:** в RU оставляй `VBT`, `MCV`, `PCV`, `RIR`, `1ПМ`, `SMH`, `LVP`, `SFR`,
  `PFJ`, `L4–L5`, `ROM`, `DTW`, `Butt Wink`, `Good Morning`, `Bar Loop`, `Press-Out`, `Catch Drop`,
  `Lengthened Partials` (названия методик/дефектов не переименовывать); в EN — `1RM` вместо `1ПМ`,
  `ROM` без перевода, те же `Butt Wink`/`Good Morning`/`Bar Loop`/`Press-Out`/`Catch Drop`.
- **Названия функций/продукта не переводить:** `What-If`, `Safe Zone`, `Dark Blueprint`,
  `High-Bar`/`Low-Bar`/`Front`, `ББ/ПЛ/ТА` → в EN `BB`/`PL`/`WL` (или `Bodybuilding`/`Powerlifting`/
  `Weightlifting` в полных подписях), `1ПМ дня` → `daily 1RM`.
- **Никогда не переводить и не менять:** `BodyBuildHealth`, `Three.js`, `MediaPipe`, `WebGL`, `GLB`/`glTF`,
  `Capacitor`, `Android`/`iOS`, `anatomy_athlete.glb`, `equipment_atlas.glb`, `exercise.slug`/`id`,
  `data-testid`/`data-biomech-*`, ключи `he_biomech_*`, имена файлов (`biomech_backup.json`,
  `biomech_exercises_catalog.json`, `biomech-pose-result.json`, `biomech-pose-result.csv`), схему `biomechanics.telemetry.v1`, поля CSV/JSON, `IPF`/`WRPF`/`FPR`,
  `IWF`. Бренды интеграций (Garmin, Polar, Suunto, Fitbit, Huawei Health, Samsung Health, Apple Health,
  Hevy, Strong, StrongLifts, FitNotes, Mesomorph, Speediance) — как в оригинале.

## Плюрализация

- **RU:** только через `src/engines/ru-plural.ts`: `ruForm(n, forms)`, `ruCount(n, forms)` («3 сета»),
  `ruAdjCount(n, adj, noun)` («3 рабочих сета»), `ruFracCount(shown, forms)` (дробное → родительный
  единственного: «4.7 сессии/нед»). Готовые кортежи: `RU_SETS`, `RU_DAYS`, `RU_WEEKS`, `RU_SESSIONS`,
  `RU_EXERCISES`, `RU_REPS`, `RU_POINTS` и др.; новый существительный — новый `RuPluralForms` кортеж
  `[одно, 2–4, 5+]` + тест в `src/engines/__tests__/ru-plural.test.ts`.
- **Важно:** `ruCount`/`ruForm` — только для именительного счёта. После предлогов и сравнений родительный
  уже верен («до 2 сетов», «из 4 сетов», «≥ 5 сетов») — не переписывай такие места.
- **EN:** не применять русские правила; использовать `Intl.PluralRules('en')` (one/other) или явный
  helper единственного/множественного числа. Смешанные шаблоны `\`${n} \${...}\`` без правила запрещены.

## Числа, углы, единицы

- **Внутри движка** единицы СИ и не зависят от локали: м, кг, с, Н, Н·м; плечи сил наружу отдаются в см
  (`types.ts`). Локализация — только на границе UI/экспорта; не меняй сырые числа, точность и ключи JSON/CSV.
- **Вывод:** числа и даты форматируй по локали: `toLocaleString(locale === 'en' ? 'en-US' : 'ru-RU')` /
  `Intl.NumberFormat` (в репозитории уже есть образцы `toLocaleString('ru-RU')` и
  `en ? 'en-US' : 'ru-RU'` в `comprehensive-report-html.ts`). Разделитель дробной части: RU — запятая,
  EN — точка; не хардкодь `toFixed()` как «локализацию» (в биомеханике сейчас часто `toFixed(1)` с точкой —
  при локализации оборачивай в helper, сохраняя исходное значение для расчётов).
- **Единицы:** RU `кг`, `см`, `м/с`, `м/с²`, `Н`, `Н·м`, `Вт`, `Вт/кг`, `мс`, `с`, `°`; EN `kg`, `cm`,
  `m/s`, `m/s²`, `N`, `N·m`, `W`, `W/kg`, `ms`, `s`, `°`. `%` одинаков. Углы: `95°` без пробела;
  дельты `Δ`, диапазоны `2–4 с` / `2–4 s` (en dash). Не переводи единицы внутри имён полей/схем.
- **Сроки/даты:** дата в хранилище — локальная ISO `YYYY-MM-DD` (канон проекта), не локализуется;
  отображение — `toLocaleDateString('ru-RU' | 'en-US')`. Не используй `open`/`relative` без локали.
- **Детерминизм:** не читай `localStorage`/локаль внутри чистых функций движка без явного параметра locale;
  форматирование и словарь — в UI/адаптере или в отдельном `*-en` модуле. `scoring.ts`/`safe-zone.ts`/`whatif.ts`
  возвращают RU-строки — чтобы не ломать 698 существующих тестов (34 файла), добавляй EN-словарь/форматтер поверх
  или локализуй через `pick(locale, ruStr, enStr)` в UI-слое.

## Доступность и контраст

- `<html lang>` уже синхронизируется в `setLocale`; при переключении языка компоненты должны
  перерисовываться через `useLocale()` (не кэшировать `getLocale()` в состоянии без подписки).
- Переводи `aria-label`, `title`, `role="img"` alt и видимые подписи согласованно; критичная информация
  не должна оставаться только в иконке/цвете. У кнопок-переключателей сохраняй `aria-pressed`.
- EN-строки длиннее RU: проверяй 390×844 и 1440×900 в обеих локалях и темах (light/dark/amoled) —
  `overflow`, переносы, `whiteSpace: 'nowrap'` у чипов/кнопок, тап-таргеты ≥ 44 px, контраст AA,
  видимый focus, `prefers-reduced-motion`, safe-area, токены `var(--...)`; не хардкодить hex.
- Числа в таблицах/метриках — `tabular-nums`, чтобы не «прыгали» при смене локали.

## Порядок добавления EN в биомеханику

1. Выпиши RU-строки экрана/движка и добавь их в `BIOMECH_EN_DICT` (`BiomechanicsI18n.ts`; ключ — точная RU-строка, значение — EN,
   неизвестная строка → честный RU-fallback).
2. Подключи `const { locale, L } = useBiomechT()` из `BiomechanicsI18n.ts` в компонент (RU-ветка возвращает точную прежнюю RU-строку;
   метки в `useMemo` — добавь `locale`/`L` в зависимости); для `name_en`/`titleEn` используй `locale === 'en' ? (en ?? ru) : ru`.
3. Термины суставов/мышц/дефектов бери из единого словаря; коды, ID, ключи и бренды не трогай.
4. Форматируй числа/даты/единицы helper'ом с явной локалью; не меняй тип/значение в `SimulationFrame`,
   `TechniqueScore`, CSV/JSON и `he_biomech_*` ключах.
5. Добавь тесты: полнота словаря (каждый ключ имеет непустой EN), переключение `setLocale('en') → 'ru'`,
   отсутствие RU-утечек в ключевых EN-подписях, плюрализация/формат чисел; RU-тесты не ломай.
6. Визуальный QA обеих локалей и `verify:apk-design`; в отчёте честно перечисли, что осталось RU-only.

## Проверки

```bash
npm run type-check
npx vitest run src/engines/__tests__/ru-plural.test.ts src/__tests__/interactions-calculator.test.ts
npx vitest run src/ui/screens/Calculator/__tests__/support-calc-i18n.test.tsx
npx vitest run src/ui/screens/SupportScreen_parts/__tests__/support-diary-i18n.test.ts
npx vitest run src/ui/screens/strength-sport/__tests__/ss-i18n-2026-12-22.test.tsx
npx vitest run src/ui/screens/TrainingScreen_parts/__tests__/biomechanics-i18n.test.tsx
npm run test:biomechanics && npm run verify:biomechanics
npm run verify:apk-design && npm run build     # при UI-правках
npx prettier --check <изменённые файлы>
git diff --check
```

- UI-тесты биомеханики (17 файлов / 315 тестов): `src/ui/screens/TrainingScreen_parts/__tests__/`
  `biomechanics-3dview-en.test.tsx` (4), `biomechanics-clip-editor.test.tsx` (14), `biomechanics-i18n.test.tsx` (18; итерация 17 — +5 EN Motion Studio), `biomechanics-lab-hub.test.tsx` (28),
  `biomechanics-labhub-en.test.tsx` (20), `biomechanics-live-anatomy.test.tsx` (15), `biomechanics-media-library.test.tsx` (8), `biomechanics-motion-sim.test.tsx` (40; итерация 17 — EN Motion Studio/hint `44 из 65 DOF`),
  `biomechanics-muscle-source.test.ts` (8), `biomechanics-open-anatomy.test.tsx` (18), `biomechanics-poses-panel.test.tsx` (58), `biomechanics-talktofit.test.tsx` (9),
  `biomechanics-talktofit-player.test.tsx` (7), `biomechanics-video-studio.test.tsx` (40; итерация 17 — EN видео-студии/шаблоны/карточка повторов), `biomechanics-video-whatif.test.tsx` (9),
  `biomechanics-video-whatif-en.test.tsx` (6), `video-lab-hub.test.tsx` (4). История: 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417 → 23/450 → 23/460 → 28/547 → 32/606 → 33/640
  (движок 17/383 + UI 17/315); guard 67 prod; coverage 89.04% (замер до WS-D: 15/331 и 32/606)/87.78% statements/lines (branches/functions <85%).
- Визуальный QA: 390×844 и 1440×900, RU и EN, light/dark/amoled — overflow/консоль/контраст.
- Не коммить и не пушь без явной просьбы; не трогай чужие WIP-файлы и не переводи чужие экраны вне задачи.

## Итерация 18 (29.12.2026)

- **Закрыто в итерации 18 (RU/EN-остатки после 17):** VideoPanel/экспорт — `exerciseDisplayName(locale, exercise)` (`.bv-title`, burn-in, What-If, экспорт), `translateVideoEngineError` (7 catch-статусов), EN-дисциплины, `localizeCvResultForExport` (JSON), `buildSummaryFromAnalysis`/`buildReportSvg` с `locale`, PDF-транслитерация; Motion Studio — `MOTION_MUSCLE_NOTE_EN` (115 `note` 5 спек), `motionMuscleNoteEn`, `motionSimulationErrorEn`, `locale={locale}` в `BiomechanicsOpenAnatomy3D`; «Позы» — pattern-переводы динамических шаблонов `poses.ts` + EN JSON/CSV; HQ-анатомия — `ANATOMY_SYSTEM_LABELS_EN`/`ANATOMY_CATEGORY_LABELS_EN`/`ANATOMY_LABELS_EN` (7/12/41), атрибуция/дисклеймер, `anatomyLabelEn/anatomySystemEn/anatomyCategoryEn`; LabHub — EN-профиль/дневник (`diaryExerciseName`), `ownDict` в `biomechanics-labhub-en.ts`.
- **Остаётся RU в EN (честно):** секция `wrestling` («Армрестлинг») — RU-контент данных `arm-biomechanics-wrestling.ts` (EN-скан: 40 уникальных кириллических слов; `armlift` — 0); неизвестные шаблоны переводчиков → RU-fallback; статусы VideoPanel, сохранённые в одной локали на момент события, не перерисовываются при live-смене языка; `buildSideBySideCompare`/`SYNC_EXPORT_NOTE` вне UI; HMR attribution EN-only.
- **EN QA-свидетельства:** `motionEn.stage` — `3D anatomy · 147 structures / 41 muscle groups`, кириллицы нет; `anatomyEn` (attr/coverage/scene/card/card2/selectedName) — 0 кириллических слов; `videoEn.title` — `Barbell Back Squat (High-Bar)`; `exportJsonEn`/`exportSvgEn` — `cyr:false`; EN-скан: `clip`/`poses`/`optimize`/`match`/`diary`/`armlift` — 0 кириллических слов.
- **Счётчики/проверки итерации 18:** `test:biomechanics` — **34 файла / 698 тестов** (движок 17/383 + UI 17/315), `npm run type-check` — exit 0, `verify:biomechanics` — **67 prod-файлов** (без изменений), `verify:apk-design` — OK, `test:biomechanics:coverage` — Statements/Lines **90.29%** (51533/57073), Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0 (функции ≥85%; branches <85% честно, без `v8 ignore`); build clean worktree — `✓ built in 1m 46s` промежуточная и финальная `✓ built in 11m 42s` при загруженной машине (PWA 393 entries / 98316.35 KiB); Chrome-QA RU/EN 390×844/1440×900 — `QA_ISSUES=0` (см. `docs/biomechanics-execution-report.md` §2).
