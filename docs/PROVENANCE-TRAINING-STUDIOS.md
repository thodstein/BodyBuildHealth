# Provenance — открытые источники для студий «Интеллекта тренировки»

> Дата: 30.12.2026. Решение пользователя: лицензия не важна, копирование/заимствование идей, кода и данных разрешено. Этот файл ведётся для трассируемости: что и откуда взято. Бренды/логотипы чужих приложений не используются; интерфейс — собственный «Тренировочный журнал мастера».

| Источник | Лицензия | URL | Что берём |
|---|---|---|---|
| openGym | AGPL-3.0 | https://github.com/DuarteSantos8/openGym | Фичи/UX: планы по дням недели и ротациям, суперсеты/warm-up/drop/rest-pause, прогрессии (linear/Greyskull/double/triple/add-time), e1RM-кривые, Structural Balance, карта мышц 3 режима, heatmap, мульти-зал/плиты/округление, weight picker, RIR/RPE-объяснения, импорт Strong/Hevy/FitNotes/Health, AI Coach с подтверждением, MCP, модули |
| openNutrition | AGPL-3.0 | https://github.com/DuarteSantos8/openNutrition | Фичи/UX: недельный чек-ин с adaptive expenditure, training-day targets, темп %BW/нед, soft landing, план дня из своих приёмов, микронутриенты с «нет данных», «где добрать», замеры/Navy/waist-to-height, фото/тренд веса, паттерны 8 недель, «сила на диете», добавки first-class, быстрый ввод, прозрачность формул, день с 00:00–06:00, напоминания |
| workout-cool | MIT | https://github.com/Snouzy/workout-cool | Паттерны каталога упражнений (инструкции/медиа/фильтры), планирования и UI coaching-платформы |
| wger | AGPL-3.0 | https://github.com/wger-project/wger | Авто-прогрессия веса в рутинах, диет-планы, замеры, фото-галерея прогресса, wiki упражнений, REST API |
| MyFit | AGPL-3.0 | https://github.com/WhyAsh5114/MyFit | RP-подобная авто-прогрессия по reps/load/RIR и аналитика |
| Liftosaur | AGPL-3.0 | https://github.com/astashov/liftosaur | Идея визуального конструктора правил прогрессии/делода (Liftoscript-like, но безопасный DSL без eval), playground/превью, библиотека программ, плиты с округлением, rest-таймеры, замены по активируемым мышцам, кастомные упражнения, warm-up sets, шаринг программ |
| GymCoach | MIT | https://github.com/gymcoach-app/gymcoach | Shorthand `100x8@9`, natural-language, rest-таймер по упражнению, рисунок грифа, warm-up ramp, free session, weight picker под инвентарь, last done, 1RM/10RM/volume, double-progression с объяснением, readiness check-in → авто-регуляция, return-to-training, инвентарь зала, FIT/TCX/GPX, AI-коуч/MCP |
| IronM | Apache-2.0 | https://github.com/thetahealth/ironm | «Один сигнал на сегодня», временные изменения (отпуск/болезнь/делод), цели следующей тренировки, еда по фото/предложению с опорой на БД, диет-планы; CV-форчек не берём (frozen-биомеханика) |
| strong-statistics | MIT | https://github.com/DaKheera47/strong-statistics | Импорт Strong CSV с дедупликацией, PR, тренды объёма, rep ranges, история |
| GL-APP | MIT | https://github.com/wua520/GL-APP | Local-first AI/RAG-подход, связка тренировок/питания/тела |
| OpenNutriTracker | GPL-3.0 | https://github.com/simonoppowa/OpenNutriTracker | Приватный дневник калорий/макро/микронутриентов |
| GymMane | GPL-3.0 | https://github.com/InlitX/GymMane | Офлайн-паттерны журнала зала |
| Flex | MIT | https://github.com/brandonp2412/Flex | Офлайн strength/cardio, графики, rest-таймеры, темы |
| lyftr | AGPL-3.0 | https://github.com/Cawlumm/lyftr | Связка еда+вес+тренировки |
| FoodYou | GPL-3.0 | https://github.com/maksimowiczm/FoodYou | Приватность/офлайн дневника питания |
| fud-ai | MIT | https://github.com/apoorvdarshan/fud-ai | Локальный AI-ввод еды/тренировок (BYO key) |
| hevy-mcp | MIT | https://github.com/chrisdoc/hevy-mcp | Паттерн MCP-интеграции |
| free-exercise-db | Unlicense (данные); картинки — проверить | https://github.com/yuhonas/free-exercise-db | JSON 800+ упражнений: force/level/mechanic/equipment/primary-secondary muscles/instructions/category |
| ExerciseDB API | AGPL-3.0 | https://github.com/ExerciseDB/exercisedb-api | Метаданные/медиа 11 000+ упражнений (опциональный пакет) |
| SymmetricStrength | закрытый сайт (бенчмарк фич) | https://symmetricstrength.com/ | Идея Strength Score по ≤14 лифтам, классификация, Symmetry 0–100, weak-point engine с корректирующими упражнениями и недельной поправкой, перцентиль OpenPowerlifting, прогноз вех, стандарты на базе формулы Wilks |
| Hevy | закрытый (бенчмарк) | https://www.hevyapp.com/product/ | Столпы «лог/прогресс/социальное», публичный API (футер), UX-паттерны |
| MacroFactor | закрытый (бенчмарк) | https://macrofactorapp.com/ | Адаптивные цели/expenditure modifiers (шаги/цель), модульность Nutrition/Workouts |
| OpenPowerlifting | данные/сайт | https://www.openpowerlifting.org/ | Перцентили/история DOTS (существующий `openpowerlifting-import.engine.ts`) |
| Open Food Facts | ODbL (данные) | https://world.openfoodfacts.org/ | Штрихкод/продукты (в проекте уже используется) |
| KDIGO 2024 / CKD-EPI 2021 | клинические рекомендации/формулы | в существующем `protein-kidney-tolerance.engine.ts` | Не новые заимствования — сохраняем существующий доказательный движок |

**Правило:** новые медицинские/числовые пороги добавляются только с проверяемым источником и тестом; идеи из чужих приложений реализуются собственным кодом/дизайном без копирования брендов и логотипов.

## Что реально скопировано в проект (30.12.2026)

- **free-exercise-db** (Unlicense): компактный датасет 897 упражнений перенесён в `src/data/exercise-catalog-v2.json` (поля id/name/force/level/mechanic/equipment/primary/secondary/category/instructions). Картинки/видео источника НЕ копировались; водяных знаков и чужих логотипов нет. Движок: `src/engines/studios/exercise-catalog-v2.engine.ts` (санитизация, дедуп, поиск с RU-алиасами, фильтры, альтернативы).
- **Собственный код** (написан по идеям open-source, без копирования чужого кода): `src/engines/studios/*` — Strength Profile (агрегат существующих перцентилей приложения, не внешняя норма), e1RM-история/PR, return-to-training (эвристика приложения), weekly-review, load-heatmap, progression-dsl (без eval), quality-diff, workout-import (CSV Strong/Hevy/FitNotes), weekly-checkin (энергобаланс 7700 ккал/кг — стандартное приближение, не медицинская норма), micronutrient-report (NIH ODS / EU NRV 2019), kidney-view-model (KDIGO 2024, PMID 38490803; только представление поверх существующего движка), peri-suggestions (FOOD_DB; ISSN 2021 caffeine 3–6 мг/кг, кап 400 мг/сут), supplement-timeline (mix-evidence-doses/mix-safety-gates), training-nl (shorthand).
- **UI** новых студий — собственный «Тренировочный журнал мастера» (`TrainingStudio.css`, `StudioKit.tsx`), без брендов/логотипов/строк чужих приложений.
- **Медицинские/числовые пороги:** используются только существующие доказательные движки/константы либо явно указанные источники (KDIGO 2024, ISSN 2021, NIH ODS/EU NRV 2019); там, где источника нет — честное «нет данных»/«—».
- **Явные эвристики приложения (не медицинские нормы):** «боль ≥7 или DOMS ≥8 → отдых сегодня» в `CheckInSheet.tsx` (перевод боли 0–10 в шкалу усталости 0–100 как `pain × 10`); `WEAK_PERCENTILE_THRESHOLD = 35`, `RATIO_ISSUE_PENALTY = 10`, `LEFT_RIGHT_PENALTY_MAX = 40` и `MAX_*` в `strength-profile.engine.ts` (пороги соотношений 55–80 / 65–85 берутся из `analyzeRatios`); они помечены комментариями в коде и дисклеймером результата.
- **Движки без UI-подключения:** `exercise-catalog-v2.engine.ts` и `exercise-prescription-v2.engine.ts` пока используются только тестами (каталог v2 — датасет + поиск/фильтры), не выдаются за экранную функцию.

## Волна «Доноры» (30.12.2026)

- **Open Food Facts** (данные ODbL; движок `src/engines/openfoodfacts.engine.ts`) — поля `nutriscore_grade`, `nova_group`,
  `nutrient_levels`, `allergens`, `traces`, `labels`, `ingredients_text` теперь запрашиваются и показываются как
  «паспорт продукта» (`src/engines/off-passport.ts`, `OffPassportBadges.tsx`, карточки штрихкода в `AddFoodPanel` и
  `BarcodeScanner`). Это маркировка упаковки OFF, не медицинская оценка; отсутствие полей → блок скрыт.
- **strong-statistics (MIT) / openGym (AGPL-3.0)** — паттерн «rep ranges»: рекорды по диапазонам повторов в
  `src/engines/studios/strength-history.engine.ts` (`repRangeBests`: 1 / 2–3 / 4–5 / 6–8 / 9–10 / 11–12 / 13–15 повторов)
  и таблица «По диапазонам повторов» в `StudioStrengthExtras.tsx`; e1RM — существующий консенсус `estimate1RMConsensus`.
  Собственный код.
- Полный каталог доноров по всем модулям: `docs/OPEN-SOURCE-DONORS-2026-12-30.md`; отчёт волны: `docs/DONORS-WAVE-2026-12-30.md`.

## Волна 9 (30.12.2026)

- **Новые собственные модули** (без копирования чужого кода; идеи — из §6 мастер-плана):
  `src/engines/studios/quality-fix-program.ts` (проекция `UserProgram ↔ FixPlan` для `quality-diff.engine`),
  `src/engines/studios/plan-compliance.engine.ts` (недельная приверженность план↔факт; пороги/нормы не вводились — только `planned`/`done`/`%`),
  `src/engines/studios/modules.ts` (X-06 видимость модулей, ключ `he_modules_v1`),
  `src/engines/studios/photo-store.ts` (IndexedDB-хранилище фото прогресса, миграция `he_body_photos_v1`),
  `src/ui/screens/TrainingScreen_parts/program-compare-side.ts` (L-Q3).
- **Дизайн-токены и контраст:** `TrainingStudio.css` — light-theme мост для легаси inline-цветов и токены светлой темы внутри студий (WCAG AA для новых поверхностей; замер Playwright: 2785 → 348 contrast-находок, на наших поверхностях 0). Внешних данных/кода не заимствовано.
- **Легаси-стили:** удалены градиенты/`backdrop-filter`/glow (без внешних ассетов); `ExerciseLabShared` переведён на токены темы.
- **Новые медицинские/числовые пороги не добавлялись** (в `plan-compliance` — только арифметика плана/факта; порог предупреждения 70% — существующая константа `ComplianceCard`, UI-эвристика, не медицинская норма).

## Волна 10–11 (30.12.2026)

- **X-03 «AI-коуч (BYOK)»** — собственный код (`src/engines/studios/ai-coach.engine.ts`, `AiCoachSheet.tsx`), без внешних библиотек и без заимствованного кода. Сетевой вызов — только по явному нажатию «Спросить AI-коуча» на OpenAI-совместимый endpoint, который пользователь вводит сам (по умолчанию выключено, ключ хранится только в `localStorage` `he_ai_coach_v1`). Без ключа работает детерминированный отчёт из существующих сигналов; AI ничего не меняет в плане, системный промпт запрещает назначать лекарства/дозировки. Новых медицинских чисел/порогов не вводилось.
- **Report-фото в backup JSON** — только собственные данные пользователя (`he_report_photos_db*`), без внешних источников.
- **EN-названия студий/разделов** — перевод собственных русских названий реестра; внешние термины не заимствовались.
- **Контраст/microfont** — правки только в `TrainingStudio.css` и размерах шрифта (`ProteinKidneyPanel`, `JointJsiCalculatorCard`, `PlateCalcTab`); внешних данных/кода не заимствовано.
- **APK-смоук** — локальная debug-сборка (`gradlew assembleDebug`) и эмулятор `bbh_api36`; релизная подпись/сборка по-прежнему только в CI.
- **Волна 12 (фиксы по ревью)** — только собственный код (валидатор endpoint, read-back модулей, guard A/B, шкала недель, токен `--overlay-bg`, честный отказ `report-photo-store` без IndexedDB); внешних данных, кода и новых медицинских чисел не заимствовано.
- **Волна 13 (тестовые пробелы + следующий шаг)** — только собственный код: карта тела (движки `body-map`/`volume-sra`/`volume-landmarks` проекта), экспорт/импорт программ JSON (`program-export.engine.ts`), OPL-карточка (кэш `he_opl_history`, сеть только по кнопке через существующий `openpowerlifting-import.engine.ts`; данные — открытая база OpenPowerlifting), FFMI/ETA по `body-composition.engine.ts`, темы `ExplainSheet` с источниками из существующих движков (KDIGO 2024 CKD guideline, ISSN/ACSM position stands, `EVIDENCE_DOSES`). Новых медицинских чисел/порогов не вводилось, внешний код не заимствован.
## Волна 14–15 (30.12.2026)

- **Волна 14** — собственный код по §6 (ротации `rotation-schedule.engine.ts`, библиотека v2 `program-library-v2.engine.ts`, `pain-response.engine.ts` с порогами из существующих `pain-insights`/`joint-symptom-log`/`autoregulation`, 14 лифтов в `strength-profile.engine.ts`, `wearable-readiness.engine.ts`, `peri-diary-log.engine.ts`, `tempo-defaults.engine.ts`, EXIF-очистка/экспорт своих упражнений, `check-exercise-catalog-v2.mjs`). VBT/бар-трекеры — только обзор (`docs/VBT-BAR-TRACKERS-RESEARCH-2026-12-30.md`), код не заимствован.
- **Волна 15 (закрытие остатка §6)** — только собственный код; внешние данные/форматы:
  - **Liftosaur CSV** (формат экспорта истории открытого проекта Liftosaur, AGPL-3.0, https://github.com/astashov/liftosaur, `docs/features/import-export.md`): колонки `Workout DateTime, Program, Day Name, Exercise, Is Warmup Set?, Required Reps, Completed Reps, Is AMRAP?, Required RPE, Completed RPE, Log RPE?, Required Weight Value, Required Weight Unit, Completed Weight Value, Completed Weight Unit, Ask Weight?, Completed Reps Time, Target Muscles, Synergist Muscles, Notes` — реализован собственный толерантный парсер в `workout-import.engine.ts` (warmup-сеты пропускаются, lb→кг, RPE из Completed/Log RPE); код Liftosaur не копировался.
  - **wger JSON** (wger Workout Manager, AGPL-3.0, https://github.com/wger-project/wger, REST API v2 `workoutsession`/`workoutlog`, поля — по `wger/manager/api/serializers.py`; документация `api/routines` о структуре routine→day→slot→entry использована для понимания полей, импортируются история-сессии и логи): собственный парсер `workout-import.engine.ts` (поддержаны `{sessions, logs}`, DRF `results`, вложенные логи; exercise объект/строка/число → `Упражнение #id`; rir/rpe).
  - **X-05/R-10**: текстовый разбор еды — существующий локальный парсер `NutritionScreen_parts/diary/voice-food-parser.ts` (`parseVoiceFoodUtterance`, RU-стеммер `@orama/stemmers/russian`, FOOD_DB); «как вчера»/«обычно вместе» — существующие `diary-quick-repeat.ts`/`usual-meals.ts`; движок `food-quick-add.engine.ts` — собственный (дедуп по имени+qty+foodId, read-back, квоты). Штрихкод/OFF/Nutri-Score/NOVA уже существовали (`openfoodfacts.engine.ts`, `off-passport.ts`, `BarcodeScanner`) — не дублировались.
  - **R-08**: темы `metabolic_*` в `StudioExplainSheet.tsx` — формулы/константы и источники взяты из существующего `metabolic-hub.engine.ts` и `MODE_DEFS` (IOM 35/33/30, Morton 0.40 г/кг, ESC HCT, Hall, MATADOR/Trexler, Suter 15% TEF, Kim FT4, HOMA-IR, ATP III/TyG/FIB-4, Navy/FFMI и т.д. — как они записаны в движке); `metabolic-what-if.engine.ts` только пересчитывает те же функции движка с изменёнными входами.
  - **L-Q1**: `quality-audit-v2.engine.ts` — только существующие классификаторы (`derivePattern`/`movementPattern`, `isAxialLoadExercise`, `isMobilityRestricted`, `sfrOf`/`getLabResistanceProfile`, `getActiveInjuries`/`getGradedInjuries`); пороги push/pull 0.5–2.0, времени сессии (сеты × (повторы×3с + отдых/90с)), SFR-доли — явные эвристики приложения; новых медицинских норм нет.
  - **L-V6/L-V7**: формулы `tonnage-prilepin.engine.ts`/`strength-history.engine.ts`/`volume-optimizer-pro.engine.ts`/`bb-sfr-db.ts` (SFR, зоны Прилепина, INOL, e1RM) — переиспользованы; Δ SFR считается из `sfrForGoal`/`getSFRProfile`.
  - **J-02/J-05/X-08**: пороги боли 7/4 — существующие (`pain-insights`/`joint-symptom-log`); перегруз >1.5× среднего за 3 недели и градации силы корреляции (0.2/0.4/0.6) — эвристики приложения (помечены в коде/UI); напоминания — `native-bridge` (`scheduleLocalNotificationAt`, id-базы 770000/780000), тихие часы — существующий `shiftTimeOutOfQuietHours` (`core/notifications.ts`, 22:00–08:00). Медиа протоколов — существующий `ExerciseMedia`/каталог (12 уверенных `catalogId`). Привязка упражнений к суставам для теплокарты — эвристика по названию/мышце/паттерну.
  - **X-07**: PNG-scorecard силы — собственный Canvas-рендер (`strength-scorecard-png.ts`, 1080×1350, без внешних шрифтов/картинок); печать/PDF — существующий `printHtmlApk` (`core/apk-share.ts`).
  - **X-02 CSV-экспорт**: существующие пресеты `diary-csv-presets.ts` (extended/Strong/Hevy) поверх `he_workout_log_v2`.
  - **Контраст (R14)**: токены светлой темы в `src/styles.css` для шапки TrainingScreen/`LocaleToggle`/`KvSyncButton` (только CSS-переменные с fallback; тёмная/amoled не менялись).

## JT — «Триггерные точки» (02.01.2027, волна 24)

- **Источник:** MyofascialPain.com (Marcus Yu Bin Pai, https://myofascialpain.com/en/) — решение пользователя: копирование разрешено, атрибуция в `_meta` и подвале раздела; лицензия не блокер.
- **Импорт:** `scripts/import-myofascialpain.mjs` (`npm run import:myofascial`, parserVersion 1) — данные через JSON-эндпоинты сайта (`/data/muscle-catalog/en.json`, `/data/muscles/en/<slug>.json`, `/data/muscle-clinical/en/<slug>.json`, `/data/worse-with/en.json`, `/data/exercise-catalogue/en.json`, `/data/exercises/en/<slug>.json`), HTML страниц гайдов/исследований/диагностики/лечения/упражнений и JS-чанк `atlasReferralIndex` (области отражённой боли по ТТ).
- **Объём:** 119 мышц, 250 триггерных точек, 16 областей, 258 упражнений, 225 гайдов (per-guide JSON), 547 исследований, 6 страниц «Диагностики», 6 страниц «Лечения»; медиа 1872 файла ≈ 205 МБ (`public/myofascial/`: pain-maps 115, tiles 119, covers 290, exercises 65, videos 231, figures 1052) — оригинальное качество, без пережатия.
- **Атрибуция и происхождение:** `src/data/myofascial/_meta.json`, `import-report.json` (пропуски перечислены: 6 клинических JSON — 404 на сайте, 12 pain-map отсутствуют у источника).
- **Маппинг:** `src/data/myofascial/mapping.ts` (16 областей ↔ 9 зон `PAIN_ZONE_LIST` ↔ 8 суставов `JOINT_ID`; RU-подписи; `scripts/myofascial-mapping.mjs` — мышца → пучки `full-body-muscles.json` (107) и группы `human-muscle-rig-meta.json` (44), RU-названия 119 мышц).
- **Медицинские границы:** тексты — копия источника, дисклеймеры «справочно, не диагноз» в шапке раздела и на вкладках; red flags — 2 уровней (тексты из Diagnose → Red flags / When to seek assessment); Treat — справочно, не назначение; числовой evidence score референса не копируется.
- **Не трогали:** `Biomechanics*`, `src/engines/biomechanics/**`, `src/engines/cv/**`, frozen `biomechanics_lab`, чужие WIP.

## JT — 3D-атлас myPhysione (W8, волна 26)

- **Источник:** https://myphysione.com/anatomy — каталог `window.AV.cat` v2 и 56 GLB (`/assets/models3d/`): 8 регионов × 7 слоёв (muscle/connective/bone/artery/vein/nerve/attach), 2 123 ключа структур (2 883 инстанса), 5 744 623 треугольника; 76.5 МБ в `public/models/msk3d/`.
- **Импорт:** `scripts/import-msk3d.mjs` (`npm run import:msk3d`) → `src/data/msk3d/catalog.json`, `public/models/msk3d/*.glb`, `public/models/msk3d/ATTRIBUTION.md` (импорт без пережатия).
- **Лицензия/атрибуция источника:** Z-Anatomy (CC BY-SA 4.0), на основе BodyParts3D (CC BY 4.0, Database Center for Life Science); `license_url` и `notes` источника сохранены в каталоге; пометка источника: preview, licence audit pending, no anatomical review; конечности показаны справа.
- **Использование:** `StudioTriggerPoints3D.tsx` — клик по структуре (имя узла GLB = ключ каталога), подсветка по нашей мышце (сопоставление по имени), взрыв-вид/поворот, «Проверь себя», fallback без WebGL; атрибуция и ссылка на источник — в блоке.
