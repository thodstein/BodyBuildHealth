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
- «Как назвать сустав/мышцу/пучок/дефект по-английски», «почему `name_en` не используется».
- «Склонение числительных», «1 повторение / 2 повторения / 5 повторений», «как форматировать числа/углы/единицы».
- «Локализация экспорта/PDF/CSV подписей», «EN-тесты/словарь», «`aria-label` и `<html lang>`».

## Текущее состояние (as is, 2026-12-25; обновлено итерациями 13–15 — 28.12.2026)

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
    (замкнутая цепь и `whatif-ik-info`, «Факт → Правка» → «Fact → Edit», охваты, группы/таблицы, основные кнопки действий,
    `JOINT_RU/SIDE_RU/QUICK_NUDGES`; статические подсказки-абзацы, подписи/aria слайдеров 26 параметров, пресеты,
    `result.summaryRu/noteRu` и `e.labelRu`/`thresholdRu` из движка — RU-only), `BiomechanicsMediaLibrary` (поиск/фильтры/
    типы/избранное/сравнение/пустые состояния, `MB/KB/s`; названия упражнений — данные). RU по умолчанию байт-в-байт прежний; тест
    `biomechanics-i18n.test.tsx` (13: полнота словаря ≥100 ключей/непустой EN/≠RU/без кириллицы, `biomechT`/`useBiomechT`,
    живое переключение `setLocale(«en») → «ru»` на MotionSim/MediaLibrary/LabHub, вкл. вкладку «Пучки» без RU-утечек
    role/region/mode). Честно: это частичный EN — см. список RU-only ниже.
  - **EN остатка панелей (итерация 15, `L(ru, en)` с явным EN, общий словарь 399 не менялся):** `BiomechanicsVideoStage.tsx` + `BiomechanicsVideoOverlay.ts` (`computeOverlayAngles(..., locale)`/`drawPoseOverlay`, `OVERLAY_WAITING_TEXT_EN/HINT_EN`) и `BiomechanicsVideoPanel.tsx` (locale в Live VBT/burn-in canvas); `BiomechanicsPosesPanel.tsx` (82 `L`) + UI-словарь `biomechanics-poses-en.ts` (63 записи; экспорт JSON/CSV — RU); `BiomechanicsClipEditor.tsx` (81 `L`) + `biomechanics-clip-en.ts` (45 ключей, `clipEnHudValue`; canvas-overlay локаль); `BiomechanicsArmliftingPanel.tsx` (85 `L`) + `BiomechanicsArmPanelShared.tsx`; `Biomechanics3DView.tsx`, `BiomechanicsFullBody3D.tsx`, `BiomechanicsTalkToFit3D.tsx` (`talkToFitMatchNote(entry, locale)`); `BiomechanicsAnatomyPanel.tsx` (HQ-строки `open-anatomy-map` и `BUNDLE_COVERAGE_TEXT` остаются RU; live-режим в EN полностью латиница; кнопка HQ — «HQ-анатомия · 147 структур»). Остаётся RU: движковые `verdict`/`noteRu`/`message`/`cue`/`nameRu`, экспорт «Поз» JSON/CSV, HQ-подписи `open-anatomy-map`, внешние ARM-строки Armlifting, глубокие легаси-блоки MotionSim/LabHub.
  - **EN CV-студии (итерация 14, `BiomechanicsVideoPanel.tsx`):** словарь 263 → 399 ключей (+136); переведены шапка/тулбар/демо/статусы, 6 табов инспектора, Оценка/Дефекты/Метрики/3D Split-Screen/What-If/Данные, таймлайн, Live VBT, dual Side+Front, экспорт-кнопки, ручная правка, карточка `biomech-cv-full-body` (`н/д` → `n/a`), дисклеймер; `useBiomechT()` с `L`/`locale` в зависимостях; RU по умолчанию байт-в-байт. Остаётся RU: движковые `verdict`/`warnings`/`noteRu`/defect `message`/`cue`/`nameRu`, `BiomechanicsVideoStage`/`Overlay`/`3DView` и прочие панели. Тесты: `biomechanics-video-studio.test.tsx` 25 → 27 (+2: EN-оболочка/результат + возврат RU; движковые строки RU).
  - `src/data/biomechanics/exercises.json`: у всех 32 упражнений есть `name_ru` и `name_en`
    (32/32; `name_en?` в `ExerciseBiomechanicsConfig`, `types.ts`). UI при этом использует только `name_ru`.
  - `archetype.ts`: карточка архетипа содержит `titleRu` и `titleEn` (5 архетипов), но `summary` и
    `recommendations` — только RU; `BiomechanicsLabHub` показывает `titleRu`.
  - `createCustomExercise` (`exercises.ts`): `name_ru` из ввода, `name_en = name_ru` (fallback, не перевод).
- **Что RU-only:**
  - `BiomechanicsLabHub.tsx`: EN-слой итерации 13 покрывает 10 секций/дисциплины BB/PL/WL/шапку/режимы sim и видео-подрежимы;
    зоны Safe Zone, кнопки/статусы и дата `toLocaleDateString('ru-RU')` — RU-only.
  - `BiomechanicsVideoStage.tsx` + `BiomechanicsVideoOverlay.ts` (VideoPanel — EN-слой итерации 14; движковые строки результата RU): подписи/статусы/
    ошибки и `aria-label` («Рабочий вес кг», «Кадр телеметрии», «Сдвиг грифа влево/вправо/вверх/вниз»), заглушка
    «Поза не распознана…», подписи углов Колено/ТБС/Голеностоп/Локоть/Плечо.
  - Motion Studio/«Анатомия»/«Позы»: `BiomechanicsMotionSim.tsx` (EN-слой итерации 13: табы/сводки/таймлайн/футер/aria; инспектор,
    «Методика», график и панели суставов/пучков/кривых остаются RU-only),
    `BiomechanicsOpenAnatomy3D.tsx`/`BiomechanicsAnatomyPanel.tsx` (`OPEN_ANATOMY_ATTRIBUTION_RU`,
    `OPEN_ANATOMY_DISCLAIMER_RU`, русские подписи 41 группы, систем и 12 категорий —
    `ANATOMY_SYSTEM_LABELS_RU`/`ANATOMY_CATEGORY_LABELS_RU`/`anatomyCategoryRu` — в `open-anatomy-map.ts`; чип
    «статичная поза», fallback «3D-сцена отключена; … список мышц и карточка»), `BiomechanicsPosesPanel.tsx`
    и `poses.ts` (`labelRu`/критерии/подсказки, «Угол не рассчитан — проверьте кадр и видимость точек…» при
    `valueDeg === null`, 9 поз: русские названия/пометки «Ориентиры не калиброваны; только измерения, без
    оценки»/«Измерения позы (без вердикта)» для 6 measure-поз, пометка переноса порогов у `double_biceps_back`,
    подписи экспорта `bp-export` и статусов (в APK — «Файл … передан/сохранён (APK)»/ошибка, на web —
    «Скачивание … начато локально»/ошибка), подсказки ракурса выбранной позы `viewHintRu`/`poseViewHintRu`
    (спереди/сзади/сбоку/произвольный — в no_person tips, статусах, пустой сцене, «Как снять кадр»),
    дисклеймер «не судейская оценка и не медицинская диагностика»;
    имена файлов `biomech-pose-result.json/.csv` и поля JSON-ключей — неизменяемые ID),
    `BiomechanicsFullBody3D`-подписи; EN-локализации этих панелей пока нет. Новые инструменты итерации 7
    (9 поз, экспорт JSON/CSV, подсказки ракурса) и полировки P3 — RU-only, EN-словарь не добавлялся.
    `BiomechanicsVideoStage.tsx`,
    `BiomechanicsVideoOverlay.ts`, `BiomechanicsClipEditor.tsx`, `Biomechanics3DView.tsx`, `BiomechanicsOpenAnatomy3D.tsx`,
    `BiomechanicsAnatomyPanel.tsx`, `BiomechanicsPosesPanel.tsx`, `BiomechanicsTalkToFit3D.tsx`, `BiomechanicsArm*` — RU-only.
  - Тексты движка: `scoring.ts` (`message`, `cue`, `verdict`, `recommendations`), `disciplines.ts`
    (`label`, `disciplineLabel`), `whatif.ts` (`recommendation`), `safe-zone.ts` (`message`, `advice`),
    `matchmaker.ts` (`note`, `machineSeatHint`, `preset.note`), `archetype.ts` (`summary`, рекомендации),
    `export.ts` (заголовок «Биомеханический разбор», дефолтная дисциплина «Бодибилдинг»), `closed-loop.ts`
    (`note`, подписи payload).
  - Отдельного RU/EN-глоссария биомеханики (суставы/мышцы/DOF/дефекты) в коде нет; `MUSCLE_CATALOG`
    (`muscles.ts`) хранит только `nameRu`; `name_en` в `src/ui` не используется (0 вхождений).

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
  возвращают RU-строки — чтобы не ломать 547 существующих тестов (28 файлов), добавляй EN-словарь/форматтер поверх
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

- UI-тесты биомеханики (14 файлов / 232 теста): `src/ui/screens/TrainingScreen_parts/__tests__/`
  `biomechanics-3dview-en.test.tsx` (4), `biomechanics-clip-editor.test.tsx` (14), `biomechanics-i18n.test.tsx` (13), `biomechanics-lab-hub.test.tsx` (21),
  `biomechanics-live-anatomy.test.tsx` (10), `biomechanics-media-library.test.tsx` (8), `biomechanics-motion-sim.test.tsx` (35),
  `biomechanics-open-anatomy.test.tsx` (16), `biomechanics-poses-panel.test.tsx` (50), `biomechanics-talktofit.test.tsx` (9),
  `biomechanics-talktofit-player.test.tsx` (7), `biomechanics-video-studio.test.tsx` (32), `biomechanics-video-whatif.test.tsx` (9),
  `video-lab-hub.test.tsx` (4). История: 6/89 → 9/129 → 13/189 → 13/218 → 13/243 → 13/273 → 13/287 → 14/301 → 15/309 → 17/343 → 21/393 → 21/417 → 23/450 → 23/460 → 28/547
  (движок 14/315 + UI 14/232).
- Визуальный QA: 390×844 и 1440×900, RU и EN, light/dark/amoled — overflow/консоль/контраст.
- Не коммить и не пушь без явной просьбы; не трогай чужие WIP-файлы и не переводи чужие экраны вне задачи.
