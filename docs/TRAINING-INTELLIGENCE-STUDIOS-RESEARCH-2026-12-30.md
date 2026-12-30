# Студии «Интеллекта тренировки» — исследование open-source, интернет-ресурсов и фич-бенчмарков

> ⚠️ **АРХИВ / ДУБЛЬ (30.12.2026). Не редактировать и не брать задачи отсюда:** research-источник идей; планирование — в MASTER-PLAN.
> Единственный актуальный план — [`docs/MASTER-PLAN-2026-12-30.md`](MASTER-PLAN-2026-12-30.md) (на него переведены остатки, риски, VBT, диагностика, доноры, редизайн и навигация).
> Файл сохранён как история/источник — на него ссылаются скиллы, гарды и память репозитория.

> **Дата:** 30.12.2026 · **Статус:** исследование для ревизии 4 мастер-плана `docs/TRAINING-INTELLIGENCE-STUDIOS-MASTER-PLAN-2026-12-29.md`
> **Задача:** изучить открытый код GitHub и интернет-ресурсы, собрать максимум фич/UX-паттернов и обосновать функциональный апгрейд 4 новых студий («Нагрузка», «Упражнение», «Суставы», «Восстановление»). «Студия диагностики» и «Биомеханика» остаются `frozen` (их не трогаем).
> **Позиция пользователя:** лицензия не важна, копирование/заимствование разрешено; приоритет — топовый уровень функционала и оформления. Ниже всё равно фиксируем лицензии и источники (для трассируемости и честности; код пишем в стиле проекта, без брендов/логотипов чужих продуктов).
> **Метод:** GitHub Search API + README/raw-документация репозиториев (29–30.12.2026), официальные страницы продуктов (SymmetricStrength, Hevy, MacroFactor), анализ собственного кода (`src/engines/**`, `src/ui/screens/TrainingScreen_parts/**`, `NutritionScreen_parts/**`).

---

## 1. Ключевые open-source проекты

Звёзды/лицензии — на момент запроса (29–30.12.2026).

| Репозиторий | ★ | Лицензия | Стек | Что это | Что берём (фичи/паттерны) |
|---|---:|---|---|---|---|
| [DuarteSantos8/openGym](https://github.com/DuarteSantos8/openGym) | 28 087 | AGPL-3.0 | JS/PWA + Android/iOS/Apple Watch | Локальный/селф-хостед трекер зала и тела: 5 600+ упражнений с анимациями, планы, прогресс, импорт Strong/Hevy/FitNotes, MCP, AI-коуч, Health Connect/Apple Health | **Главный источник фич**: планирование (день недели / ротация A-B-C, перенос сессии, суперсеты, warm-up/drop/rest-pause, timed, per-side, пирамида), прогрессия (linear, Greyskull, double, triple, add-time) с объяснением, e1RM-кривые, Structural Balance (Poliquin/Thibaudeau/ATG), карта мышц в 3 режимах (volume / recovering / untrained), percentage of BW, lifetime total, мульти-зал (плиты/грифы/гантели/стек тренажёров), плит-матч с округлением, RIR/RPE с расшифровкой, heatmap активности, фото прогресса, импорт/экспорт, AI Coach с подтверждением каждого изменения, MCP, модули вкл/выкл |
| [DuarteSantos8/openNutrition](https://github.com/DuarteSantos8/openNutrition) | 392 | AGPL-3.0 | PWA + Android/iOS | «Кухонная» сестра openGym: еда, добавки, вес, нутриенты | **Главный источник для «Восстановления»**: недельный чек-ин с adaptive expenditure (энергобаланс по тренду веса), цели по дням тренировок/дням недели, темп в % массы/нед + soft landing, макро-пресеты, план дня из своих приёмов пищи, микронутриенты с «нет данных» вместо ложного дефицита, «где добрать железо» из обычных продуктов, измерения тела + Navy + waist-to-height, фото/тренд веса, паттерны за 8 недель, «сила на диете» (e1RM топ-3 упражнений рядом с энергобалансом), добавки first-class, 1 тап «Eat again», «Repeat yesterday», мультивыбор, описание приёма текстом, штрихкод + Open Food Facts + Nutri-Score/NOVA, AI-фото еды (подтверждение), прозрачность формул, день с 00:00–06:00, напоминания/тихие часы |
| [Snouzy/workout-cool](https://github.com/Snouzy/workout-cool) | 8 774 | MIT | Next.js/TS, Radix/shadcn, PostgreSQL | Современная фитнес-платформа: планы, прогресс, большая база упражнений с инструкциями и видео | Паттерны каталога упражнений (инструкции/медиа/фильтры), планирование и шаринг программ, UI-паттерны coaching-платформы |
| [wger-project/wger](https://github.com/wger-project/wger) | 7 483 | AGPL-3.0 | Python/Django + Flutter | Self-hosted workout/nutrition/weight-трекер | Рутины с авто-прогрессией веса, диет-планы, вес/замеры, питание из Open Food Facts, галерея фото прогресса, wiki упражнений, REST API, мульти-пользователи/залы |
| [WhyAsh5114/MyFit](https://github.com/WhyAsh5114/MyFit) | 144 | AGPL-3.0 | SvelteKit/TS | Трекер, вдохновлённый RP Hypertrophy App | Авто-прогрессивная перегрузка по reps/load/RIR за недели, детальная аналитика; ориентир для правил прогрессии |
| [astashov/liftosaur](https://github.com/astashov/liftosaur) | 824 | AGPL-3.0 | Preact/TS PWA | «Трекер для программистов» с Liftoscript | **Конструктор правил прогрессии/делода** (простой и продвинутый редактор, playground/превью), встроенные программы (5/3/1, GZCLP, Starting Strength и др.), плиты и округление под инвентарь, rest-таймеры per-exercise, настраиваемые графики, карта мышц, замены по активируемым мышцам, кастомные упражнения, warm-up sets, шаринг программ, корреляция веса тела с лифтами |
| [gymcoach-app/gymcoach](https://github.com/gymcoach-app/gymcoach) | 217 | MIT | TS/Next.js, self-hosted | Трекер + AI-коуч (BYOK Claude/OpenRouter/локальная модель), PWA | **Источник UX-паттернов зала**: shorthand `100x8@9`, натуральный язык, rest-таймер по упражнению в фоне, рисунок грифа с блинами, warm-up ramp, free session, weight picker с нагрузками вашего оборудования и превью грифа, «last done N дней назад», метрики таблицы 1RM/10RM/volume, double-progression с объяснением, суперсеты A1/A2, редактируемые подходы, лента упражнений сессии, замена/добавление/удаление упражнения на лету, readiness check-in → авто-регуляция нагрузки, return-to-training калибровка после простоя, инвентарь зала с привязкой к упражнениям, импорт FIT/TCX/GPX, AI-коуч, MCP |
| [thetahealth/ironm](https://github.com/thetahealth/ironm) | 717 | Apache-2.0 | Python/TS, локальный AI | AI-коуч, который «видит все данные»: тренировки, еда, сон, форма | «Один сигнал на сегодня» (сон/пульс/чек-апы), временные изменения (отпуск/болезнь/делод) с возвратом плана, цели на следующую тренировку из истории, кардио «по калориям», еда по фото/предложению с опорой на БД, библиотека диет-планов, план под цель; CV-form-check не берём — это зона frozen-биомеханики |
| [DaKheera47/strong-statistics](https://github.com/DaKheera47/strong-statistics) | 27 | MIT | TS/SQLite | Аналитика импорта Strong CSV | Импорт Strong CSV с дедупликацией, PR, тренды объёма, rep ranges, история тренировок |
| [wua520/GL-APP](https://github.com/wua520/GL-APP) | 102 | MIT | Kotlin/Spring | Local-first AI fitness assistant (RAG, мульти-агенты) | Local-first AI/RAG-подход, связка тренировки+питание+метрики тела |
| [simonoppowa/OpenNutriTracker](https://github.com/simonoppowa/OpenNutriTracker) | 3 324 | GPL-3.0 | Flutter | Приватный дневник калорий/макро/микронутриентов | Простой приватный дневник + микронутриенты как ориентир для «Восстановления» |
| [InlitX/GymMane](https://github.com/InlitX/GymMane) | 2 772 | GPL-3.0 | Android | Офлайн-журнал зала без аккаунта/рекламы | Офлайн-паттерны, минималистичный логгер |
| [brandonp2412/Flex](https://github.com/brandonp2412/Flex) | 472 | MIT | Flutter | Офлайн strength/cardio трекер с графиками и rest-таймерами | Графики прогресса, темы, rest-таймеры |
| [Cawlumm/lyftr](https://github.com/Cawlumm/lyftr) | 390 | AGPL-3.0 | self-hosted web/Android | Лифтинг + еда + вес тела | Связка «еда+вес+тренировки» в одном месте |
| [maksimowiczm/FoodYou](https://github.com/maksimowiczm/FoodYou) | 647 | GPL-3.0 | Android | Приватный food diary | Приватность/офлайн-паттерны питания |
| [apoorvdarshan/fud-ai](https://github.com/apoorvdarshan/fud-ai) | 631 | MIT | локальный AI | AI calorie & workout tracker (BYO key) | Локальный AI-ввод еды/тренировок |
| [chrisdoc/hevy-mcp](https://github.com/chrisdoc/hevy-mcp) | 569 | MIT | TS MCP | MCP-сервер для Hevy | Паттерн MCP-интеграции для внешних ассистентов |
| [yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db) | 2 313 | Unlicense (данные; картинки — проверить) | JSON + фронтенд | 800+ упражнений, JSON Schema: `force`, `level`, `mechanic`, `equipment`, `primaryMuscles`, `secondaryMuscles`, `instructions`, `category`, `images` | **Датасет для каталога упражнений**: метаданные/инструкции/мышцы; картинки — по README не считать public domain без проверки |
| [ExerciseDB/exercisedb-api](https://github.com/ExerciseDB/exercisedb-api) | 801 | AGPL-3.0 | API | 11 000+ упражнений: части тела, оборудование, видео/GIF/изображения, шаги | Дополнительный источник метаданных/медиа для каталога (опциональный пакет) |

### Коммерческие/закрытые бенчмарки (только фичи, без кода)

| Источник | Что известно | Что берём |
|---|---|---|
| [SymmetricStrength](https://symmetricstrength.com/) | Общий Strength Score по до 14 лифтам, классификация Subpar→World Class, Symmetry Score 0–100, weak-point engine с корректирующими упражнениями и недельной поправкой, перцентиль против OpenPowerlifting (при достаточных данных), прогноз вех, стандарты из формулы Wilks | **Strength Score + Symmetry + Weak Points + прогноз вех + шарируемый scorecard** в «Силе» |
| [Hevy](https://www.hevyapp.com/product/) | Три столпа: лог тренировок, прогресс, социальное; публичный API (футер сайта); импорт из Strong/Hevy/Anneal/openGym | UX-паттерны логгера/прогресса; публичный API/экспорт |
| [MacroFactor](https://macrofactorapp.com/) | Отдельные Nutrition и Workouts apps, Knowledge Base, expenditure modifiers (шаги/цель), адаптивные цели | Адаптивный расход/чек-ины как эталон; модульность |

---

## 2. Что уже есть в BodyBuildHealth (чтобы не дублировать)

Инвентаризация движков/UI показала: значительная часть «сильных фич» уже написана в движках, но **не выведена в студии или не связана между собой** — отсюда ощущение «сырости»:

| Уже есть (файлы) | Что умеет | Где не хватает в студии |
|---|---|---|
| `src/engines/pro/training-load.engine.ts`, `intelligence-load-alt/forecast/wellness/cmj`, `srpe-store`, `autoregulation(-pro)`, `predictive.engine.ts`, `recovery-optimization.engine.ts`, `intelligence-coach-report.engine.ts` | sRPE, ACWR, Banister, monotony/strain, HRV, readiness, PRI, RIR-калибровка, RPE↔вес, Holt-прогноз, What-If, отчёт тренера | Нет единого чек-ина «до тренировки» → авто-регуляция; нет return-to-training калибровки; Health/wearable слой; «один сигнал» |
| `src/engines/pro/relative-strength.engine.ts`, `performance-analytics.engine.ts`, `StrengthAnalyticsCard.tsx`, `StrengthLevelCard.tsx`, `StandardForecastCard.tsx`, `openpowerlifting-import.engine.ts`, `pro/strength-export.engine.ts`, `pro/vbt.engine.ts`, `pro/estimate1rm.engine.ts`, `e1rm.ts`, `pro/rpe-table.engine.ts` | DOTS/Wilks/IPF GL/Sinclair, процентили и уровни, соотношения и их анализ, прогноз норм, импорт OpenPowerlifting (DOTS-история), 1RM/VBT/таблицы RPE, экспорт | Нет общего Strength Score/Symmetry 0–100, weak-point двигателя с упражнениями, e1RM-графика по каждому упражнению и PR-ленты; OpenPowerlifting-импорт не в студии |
| `src/engines/volume-optimizer-pro.engine.ts`, `volume-landmarks.engine.ts`, `volume-canonical.engine.ts`, `volume-sra.engine.ts`, `volume-hub-conveyor.engine.ts`, `body-map.engine.ts`, `BodyMuscleMap.tsx`, `frequency-planner.engine.ts` | MEV/MAV/MRV, SFR, частота, SRA, карта мышц (2D SVG) | Нет дробного объёма (primary/secondary), карты в 3 режимах (volume/recovering/untrained), связи с картой тела в студии |
| `src/engines/gym-profile.engine.ts` + `GymProfileSheet.tsx` | Мульти-зал: блины, грифы, гантели, шаг тренажёра, расчёт блинов, округление | Используется в SessionPlayer/StrengthSport, но не в `PlateCalcTab`/VolumeHub/Exercise/Periodization |
| `src/engines/complete-program-library.engine.ts` (10 программ), `periodization-designer.engine.ts`, `block-templates.engine.ts`, `progression-rules.engine.ts`, `program-progression.engine.ts`, `pro/mesocycle-progression.engine.ts`, `pro/taper.engine.ts`, `progression-pro.engine.ts` | 10 полных программ, шаблоны блоков, прогрессия, тейпер | Нет визуального редактора правил (Liftoscript-like), ротаций A/B/C, переноса сессий, шаринга программ, «playground» правил |
| `src/engines/exercise-selector.engine.ts`, `exercise-substitution.engine.ts`, `exercise-pattern.engine.ts`, `movement-engines.ts`, `lab-exercise-*`, `ExerciseLab*` | Подбор/замены/паттерны/биомеханика/техника/audit | Каталог ~600 без расширенных метаданных; нет страницы упражнения с историей/PR/last done/медиа; нет кастомных упражнений с медиа; подбор веса под инвентарь |
| `src/engines/rep-tempo.engine.ts`, `tempo-canon.engine.ts`, `TempoTab.tsx` | Темп, пресеты, TUT, паттерны, pacer с AudioContext+vibrate | Pacer уже есть; нет фазовых аудио-подсказок/метронома по фазам, единого per-exercise дефолта, истории |
| `src/engines/pro/joint-jsi.engine.ts`, `joint-load-master.engine.ts`, `ortho-screen.engine.ts`, `pain-insights.engine.ts`, `pain-support-mapping.ts`, `mobility-assessment.engine.ts`, `mobility-protocol.engine.ts`, `JointMasterCard.tsx` | JSI, нагрузка, анатомия, геометрия, прехаб, FMS, тренд боли | Нет полноценного дневника симптомов/ROM L/R, протоколов с расписанием/выполнением, ретестов, отчёта врачу/тренеру, pain-contingent авто-регуляции как действия |
| `src/engines/metabolic-hub.engine.ts` (Adaptive v3 rolling-28 EMA, adherence/confidence, AT, REE, water, sweat, EA, MetS, TyG, thyroid и др.), `body-composition.engine.ts`, `nutrition-quality`, `nutrient-gap-filler.engine.ts`, `protein-timing.engine.ts`, `hydration.engine.ts`, `protein-kidney-tolerance.engine.ts` (CKD-EPI 2021, цистатин C, KDIGO 2024, RSL, переносимость) | Огромная расчётная база | Adaptive TDEE уже в MetabolicHub, но нет недельного чек-ина с авто-обновлением целей/днями тренировок/soft landing; body-composition (замеры/фото) — в Profile/WeightDiary, не в «Восстановлении»; нутриент-гэпы не собраны в отчёт; KDIGO-сетка/тренды/What-If белка и воды — только расчёт, не визуализация; protein-timing не связан с дневником в студии |
| `src/engines/nutrition-periworkout.engine.ts`, `PeriWorkoutCard.tsx`, `TrainingMixTab`, `mix-safety-gates.engine.ts`, `mix-evidence-doses.engine.ts`, `training-mix-scoring.engine.ts`, `planner-supplement-timing.engine.ts` | Peri pre/intra/post, миксы, скоринг, safety gates, дозировки, тайминг добавок | Нет пары «до/после» (план), подсказок приёмов пищи под цели, таймлайна добавок, кофеина/полураспада, интеграции с дневником |
| `src/engines/cardio-import.engine.ts`, `diary-csv-presets.ts`, `diary-backup-v2.ts`, `recipes`, `nutrition-ocr` | Импорт FIT/TCX/GPX, CSV-пресеты (Hevy/Strong и др.), OCR, бэкапы | Нет единого импорта Strong/Hevy/FitNotes/Liftosaur/Apple Health/Health Connect с дедупликацией и undo в студии |
| `src/engines/pro/intel-signals.engine.ts`, `TrainingIntelligenceDashboard.tsx` | KPI/бейджи, умные действия, отчёты | Нет чек-ина недели, паттернов, AI-коуча/MCP, модулей вкл/выкл |

Вывод: **P0-функционал = вывести существующие движки в новые экраны и связать их в сценарии** (чек-ин → рекомендация → план → трекер), **P1 = новые фичи из open-source** (score/symmetry, rule builder, adaptive weekly check-in actions, micronutrients, KDIGO heatmap/trends, peri suggestions, joint diary/protocols, library enrichment), **P2 = AI/MCP/импорт-экспорт/шаринг**.

---

## 3. UX и дизайн-паттерны из open-source (встраиваем в §5 плана)

- **«Тихий экран тренировки»** (openGym): одна меню-точка на упражнение и на подход, список/карточки, ничего лишнего; крупные цели 44px; RIR/RPE с цветом **и** текстовым объяснением уровня (не только цвет).
- **«Один сигнал на сегодня»** (gymcoach/IronM): на «Пульте» — один главный вывод + 2–3 действия, а не стена метрик; остальное — по раскрытию.
- **Inline-редактирование** (openGym/gymcoach): подходы/повторы/вес/строки объёма правятся на месте, без отдельных модалок; Undo; черновик не теряется.
- **Weight picker под оборудование** (gymcoach/openGym): колесо/список только достижимых весов из инвентаря зала, превью грифа с блинами; «применить» отдельно.
- **Прозрачность формул** (openNutrition): экран «как посчитано» с подставленными значениями и ссылками на источники; при отсутствии данных — «нет данных», не 0 и не «норма».
- **Чек-ин недели с объяснением** (openNutrition): что изменилось, почему цель сдвинулась на X, что делать; кнопка «применить/оставить».
- **Reason chips** (gymcoach/MyFit/openGym): у каждого предложения веса/RIR/объёма — 1 строка «почему» (прошлые результаты, RIR, пропуск, боль).
- **Плавный/модульный интерфейс** (openGym modules): второстепенные блоки можно скрыть, чтобы экран не превращался в 1000 настроек; «quiet»-режим для логгера.
- **Паттерны в предложениях** (openNutrition): «по выходным перебор», «завтрак без белка», «плато 3 недели» — простыми фразами, без графиков-простыней.
- **Шаринг/отчёт** (openGym/SymmetricStrength/openNutrition): scorecard/PDF/JSON-ссылка для тренера/врача; печать; share-карточка.
- **No-slop/наш Training Ledger**: всё это упаковываем в уже принятое направление (серифные заголовки, линейка показаний, оглавление, листы-`Worksheet`), без стекла/неона/пилюль; новые элементы — `InlineSheet`, `ExplainSheet`, `CheckInSheet`, `BodyMapStage`, `WeightPickerSheet`, `Scorecard`, `HeatmapStage`.

---

## 4. Данные и лицензии (решение пользователя: лицензия не важна)

- Разрешено брать код/идеи/данные из AGPL/GPL/MIT/Unlicense-проектов; юридических ограничений не ставим.
- Для порядка ведём `docs/PROVENANCE-TRAINING-STUDIOS.md`: репозиторий, URL, лицензия, что взято (идея/алгоритм/датасет), дата. Бренды/логотипы чужих приложений не используем; интерфейс — собственный «Тренировочный журнал».
- **Данные упражнений:** `free-exercise-db` JSON — Unlicense (картинки по README не гарантированно public domain — решаем по готовности); `ExerciseDB` — AGPL, 11k упражнений; `wger`/`workout-cool`/`openGym` — свои каталоги. В офлайн-пакет кладём компактные метаданные (id, name_ru/en, мышцы, оборудование, паттерн, уровень, инструкция) в `src/data/` + постеры/мини-медиа по бюджету; тяжёлые медиа — опциональный пакет через `asset-sync` (не раздувать APK).
- **Числа/медицина:** новые пороги/формулы (Strength Score, Symmetry, KFRE и т.п.) добавляем только с проверяемым источником и тестами; существующие медицинские движки (`protein-kidney-tolerance`, `KDIGO 2024`, `CKD-EPI 2021`) не переписываем; дисклеймеры сохраняем.
- **AI/MCP — строго опционально и локально-first:** без ключа всё работает детерминированно; изменения плана/целей — только после явного подтверждения пользователя.

---

## 5. Что берём в каждую студию (сводка)

| Студия | Главные заимствования |
|---|---|
| **Нагрузка** | openGym (прогрессии, карта мышц 3 режима, мульти-зал, импорт, heatmap, структурный баланс, RIR/RPE), MyFit/Liftosaur (правила прогрессии/делода, шаблоны программ, playground), gymcoach (readiness check-in, return-to-training, weight picker, warm-up ramp, rest-timer, double progression с объяснением), SymmetricStrength (Strength Score/Symmetry/Weak Points/прогноз), openNutrition (недельный чек-ин «сила ↔ вес ↔ еда», прозрачность формул) |
| **Упражнение** | free-exercise-db/ExerciseDB/openGym/workout-cool/wger (каталог, метаданные, медиа, кастомные упражнения), gymcoach (прескрипция/weight picker/«последний раз»), Liftosaur/openGym (замены по мышцам/паттерну, backup-упражнение), existing TempoTab pacer + фазовые подсказки |
| **Суставы** | openGym/wger (дневник, замеры, фото, отчёты), gymcoach/IronM (чек-ины, «один сигнал», временные ограничения), существующие JSI/pain-insights/mobility-движки; протоколы с расписанием и выполнением |
| **Восстановление** | openNutrition (adaptive expenditure-чек-ин, дни тренировок, soft landing, микронутриенты, замеры/Navy, «сила на диете», паттерны, добавки), MacroFactor (эталон адаптивных целей), openGym/wger (фото прогресса, замеры), IronM (еда по предложению, диет-планы), существующие adaptive v3/body-comp/protein-kidney/peri/mix-движки |
| **Платформа** | openGym/gymcoach/GL-APP/fud-ai (AI-коуч BYOK + approval, MCP, импорт Strong/Hevy/FitNotes/Health, модули, natural language), Strong-statistics (CSV dedupe/PR/rep ranges), Hevy MCP |

Детальный функциональный план с ID, приоритетами, экранами и критериями приёмки — в ревизии 4 мастер-плана (`docs/TRAINING-INTELLIGENCE-STUDIOS-MASTER-PLAN-2026-12-29.md`, §6–§8).
