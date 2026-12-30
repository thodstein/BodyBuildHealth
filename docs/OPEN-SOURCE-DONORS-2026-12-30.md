# Открытые доноры BodyBuildHealth — каталог по всем модулям (30.12.2026)

> ⚠️ **АРХИВ / ДУБЛЬ (30.12.2026). Не редактировать и не брать задачи отсюда:** каталог-исследование (полный, волна 1); план-остаток перенесён в MASTER-PLAN §3 (D-серия).
> Единственный актуальный план — [`docs/MASTER-PLAN-2026-12-30.md`](MASTER-PLAN-2026-12-30.md) (на него переведены остатки, риски, VBT, диагностика, доноры, редизайн и навигация).
> Файл сохранён как история/источник — на него ссылаются скиллы, гарды и память репозитория.

> **Задача:** составить список доноров (open-source приложения/сервисы/библиотеки/данные),
> проанализировать открытый код и взять максимум фич, оформления и функционала.
> **Позиция пользователя:** копирование/заимствование разрешено, лицензия не барьер.
> Лицензии и источники всё равно фиксируем — для атрибуции и трассируемости; бренды/логотипы
> чужих продуктов в UI не используем.
> **Метод:** GitHub API `repos/{owner}/{repo}` + GitHub Search API (30.12.2026, звёзды/лицензии
> на дату запроса), анализ собственного кода (`rg`/`read`), сверка с
> `docs/TRAINING-INTELLIGENCE-STUDIOS-RESEARCH-2026-12-30.md` (19 тренировочных доноров, 29–30.12)
> и `docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md` (медиа/данные упражнений).
> **Что внедрено в этой волне:** см. §13 и отчёт `docs/DONORS-WAVE-2026-12-30.md`.
> **Продолжение (волна 2, 30.12.2026):** каталог новых доноров и разбор открытого кода —
> `docs/OPEN-SOURCE-DONORS-WAVE2-2026-12-30.md`; внедрённое — `docs/DONORS-WAVE2-2026-12-30.md`
> (каталог v2 + прескрипция в студии «Упражнение», `ProgramCompare` для снимков качества,
> локальный MCP-сервер `tools/bb-mcp`).

## 1. Тренировки, планирование, сила, питание (трекеры/планировщики)

Звёзды/лицензии — из `docs/TRAINING-INTELLIGENCE-STUDIOS-RESEARCH-2026-12-30.md` (проверено 29–30.12.2026).
Почти все ключевые фичи этих доноров уже внедрены волнами 0–7 «Студий интеллекта тренировки»
(`docs/TRAINING-STUDIOS-IMPLEMENTATION-REPORT-2026-12-30.md`, `docs/PROVENANCE-TRAINING-STUDIOS.md`).

| Донор | Лиц. | ★ | Что это | Что уже есть у нас | Что берём / статус |
|---|---|---:|---|---|---|
| [DuarteSantos8/openGym](https://github.com/DuarteSantos8/openGym) | AGPL-3.0 | 28 087 | Локальный/self-hosted трекер зала и тела | Студии «Нагрузка/Упражнение/Суставы/Восстановление»: прогрессии, карта мышц, мульти-зал, дробный объём, RIR/RPE, heatmap, структурный баланс (`src/engines/studios/*`, `Studio*Extras.tsx`) | Взято (волны 0–7). Кандидат: модули вкл/выкл, AI-коуч с подтверждением |
| [DuarteSantos8/openNutrition](https://github.com/DuarteSantos8/openNutrition) | AGPL-3.0 | 392 | «Кухонная» сестра openGym: еда, добавки, вес | Дневник питания v2, `plan-day-targets.ts`, `eating-window.ts`, `nutrient-limits.ts`, `water-target.ts`, недельный чек-ин (`weekly-checkin.engine.ts`), микронутриенты (`micronutrient-report.engine.ts`), добавки (`supplement-timeline.engine.ts`), «как вчера» (`diary-quick-repeat.ts`), паттерны (`patterns.engine.ts`) | Взято (дек. 2026). Кандидат: фото прогресса в «Восстановлении» |
| [Snouzy/workout-cool](https://github.com/Snouzy/workout-cool) | MIT | 8 774 | Фитнес-платформа Next.js/TS | Каталог упражнений v2 (`exercise-catalog-v2.engine.ts`, 897 записей), конструктор программ, шаринг/экспорт | Взято частично (каталог/UX). Кандидат: публичный шаринг программ |
| [wger-project/wger](https://github.com/wger-project/wger) | AGPL-3.0 | 7 483 | Self-hosted workout/nutrition/weight трекер | Планировщики BB/PL/TA/ARM, дневник веса (`WeightDiary`), замеры тела, питание | Идеи взяты; код не копировался |
| [astashov/liftosaur](https://github.com/astashov/liftosaur) | AGPL-3.0 | 824 | «Трекер для программистов» с Liftoscript | `progression-dsl.engine.ts` (DSL без eval), `StudioPeriodizationExtras`, плиты/округление (`gym-profile.engine.ts`) | Взято (волна 3/6) |
| [gymcoach-app/gymcoach](https://github.com/gymcoach-app/gymcoach) | MIT | 217 | Трекер + AI-коуч (BYOK), PWA | `training-nl.engine.ts` (shorthand `100x8@9`), `return-to-training.engine.ts`, `ImportWizard` (Strong/Hevy/FitNotes), `TempoPacerV2`, rest-таймеры | Взято (волны 2/6). Кандидат: BYOK AI-коуч |
| [thetahealth/ironm](https://github.com/thetahealth/ironm) | Apache-2.0 | 717 | AI-коуч, «видит все данные» | `weekly-review.engine.ts`, `CheckInSheet`, «один сигнал» на дашборде студий | Взято (волна 2). Кандидат: временные ограничения (отпуск/болезнь) |
| [WhyAsh5114/MyFit](https://github.com/WhyAsh5114/MyFit) | AGPL-3.0 | 144 | Авто-прогрессия в духе RP Hypertrophy | `progression-dsl`, `autoregulation(-pro)`, правила прогрессии/делода | Идеи взяты |
| [DaKheera47/strong-statistics](https://github.com/DaKheera47/strong-statistics) | MIT | 27 | Аналитика Strong CSV | `strength-history.engine.ts` (e1RM, PR-лента, вехи, тоннаж), импорт Strong | Взято (волна 2). **Эта волна:** рекорды по диапазонам повторов (`repRangeBests`) |
| [wua520/GL-APP](https://github.com/wua520/GL-APP) | MIT | 102 | Local-first AI/RAG фитнес-ассистент | Локальный детерминированный контур (`srpe-store`, `intelligence-*`) | Кандидат: локальный RAG по своим данным |
| [simonoppowa/OpenNutriTracker](https://github.com/simonoppowa/OpenNutriTracker) | GPL-3.0 | 3 324 | Приватный дневник калорий/макро/микро | `NutritionDiary.tsx`, `micronutrient-report.engine.ts`, `nutrient-limits.ts` | Идеи взяты |
| [brandonp2412/Flex](https://github.com/brandonp2412/Flex) | MIT | 472 | Офлайн strength/cardio трекер | Кардио-движки (`lms/cardio*.ts`), rest-таймеры (`WorkoutTimersPanel`) | Идеи взяты |
| [InlitX/GymMane](https://github.com/InlitX/GymMane) | GPL-3.0 | 2 772 | Офлайн-журнал зала | Офлайн-first (`src/core/db.ts`, PWA precache) | Идеи взяты |
| [Cawlumm/lyftr](https://github.com/Cawlumm/lyftr) | AGPL-3.0 | 390 | Лифтинг + еда + вес | Связка дневник/вес/тренировки (`WeightDiary`, `NutritionDiary`, `TrainingDiaryHub`) | Идеи взяты |
| [maksimowiczm/FoodYou](https://github.com/maksimowiczm/FoodYou) | GPL-3.0 | 647 | Приватный food diary | Приватность/офлайн, `data-space`, бэкапы | Идеи взяты |
| [apoorvdarshan/fud-ai](https://github.com/apoorvdarshan/fud-ai) | MIT | 631 | Локальный AI-ввод еды | `nutrition-ocr-parser.ts`, `voice-food-parser.ts`, `VoiceFoodPanel` | Идеи взяты |
| [chrisdoc/hevy-mcp](https://github.com/chrisdoc/hevy-mcp) | MIT | 569 | MCP-сервер для Hevy | — | Кандидат: MCP для своих данных |
| [yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db) | Unlicense | 2 313 | 800+ упражнений (JSON, инструкции, мышцы, оборудование) | **Данные взяты:** `src/data/exercise-catalog-v2.json` (897 записей, волна 4) | Взято (данные) |
| [ExerciseDB/exercisedb-api](https://github.com/ExerciseDB/exercisedb-api) | AGPL-3.0 | 801 | 11 000+ упражнений (видео/GIF) | — | Кандидат (опциональный пакет, вес APK) |

## 2. Питание, состав продуктов, калории

| Донор | Лиц. | ★ | Что это | Что уже есть у нас | Что берём / статус |
|---|---|---:|---|---|---|
| [openfoodfacts/openfoodfacts-server](https://github.com/openfoodfacts/openfoodfacts-server) | AGPL-3.0 (данные — ODbL) | 1 237 | Открытая база продуктов OFF + API | Штрихкод/поиск (`src/engines/openfoodfacts.engine.ts`), кэш OFF, цепочка `barcode-lookup.engine.ts` | **Эта волна:** «паспорт продукта» — Nutri-Score, NOVA, nutrient_levels, аллергены/следы/метки, состав (`off-passport.ts`, `OffPassportBadges.tsx`) |
| USDA FoodData Central | Public domain (US GOV) | — | Состав продуктов США | `src/data/usda-foods.ts` (база уже в репо) | Взято ранее |
| Open Food Facts (data) | ODbL | — | Разметка Nutri-Score/NOVA/ALLERGENS | — | **Эта волна:** отображение в карточке штрихкода (AddFoodPanel + BarcodeScanner) |

## 3. Кардио / выносливость

| Донор | Лиц. | ★ | Что это | Что уже есть у нас | Что берём / статус |
|---|---|---:|---|---|---|
| [samr1/FitTrackee](https://github.com/samr1/FitTrackee) | AGPL-3.0 | 1 182 | Self-hosted трекер активностей | `cardio-import.engine.ts` (FIT/TCX/GPX), `cardio-diary.engine.ts`, `cardio-personal-zones.engine.ts`, `cardio-records.engine.ts` | Идеи/форматы взяты |
| [OpenTracksApp/OpenTracks](https://github.com/OpenTracksApp/OpenTracks) | Apache-2.0 | 1 403 | Приватный GPS-трекер (код на Codeberg) | GPX/FIT импорт | Идеи взяты |
| FitoTrack | GPL-3.0 | — | Открытый GPS/activity-логгер (Codeberg; зеркало `russok/FitoTrack`) | GPX-импорт | Идеи взяты |
| [GoldenCheetah/GoldenCheetah](https://github.com/GoldenCheetah/GoldenCheetah) | GPL-3.0 | 2 282 | Аналитика выносливости (PMC, TSS) | `src/engines/lms/cardio-pmc.engine.ts` (Banister CTL/ATL/TSB, HR-drift), `cardio-physiology.engine.ts` | Взято ранее |

## 4. Пауэрлифтинг / силовые нормативы

| Донор | Лиц. | ★ | Что это | Что уже есть у нас | Что берём / статус |
|---|---|---:|---|---|---|
| [sstangl/openpowerlifting](https://github.com/sstangl/openpowerlifting) | AGPL-3.0 | 91 | Зеркало OpenPowerlifting (данные соревнований — открытые) | `openpowerlifting-import.engine.ts` (DOTS-история), `relative-strength.engine.ts` | Взято ранее |
| [openpowerlifting/openlifter-release](https://github.com/openpowerlifting/openlifter-release) | AGPL-3.0 | 2 | Open-source ПО соревнований PL | `pl-points.engine.ts` (DOTS/Wilks/IPF GL/Sinclair), `periodization-meet-pct.engine.ts` | Идеи нормативов взяты |

## 5. Лаборатория, OCR, документы

| Донор | Лиц. | ★ | Что это | Что уже есть у нас | Что берём / статус |
|---|---|---:|---|---|---|
| [tesseract-ocr/tesseract](https://github.com/tesseract-ocr/tesseract) | Apache-2.0 | 78 158 | OCR-движок | `tesseract.js` v7 (`package.json`), `src/core/ocr-engine.ts`, офлайн-ассеты | Взято (зависимость) |
| [PaddlePaddle/PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) | Apache-2.0 | 95 149 | OCR документов/таблиц | — | Кандидат: распознавание лабораторных бланков-таблиц |
| [RapidAI/RapidOCR](https://github.com/RapidAI/RapidOCR) | Apache-2.0 | 8 952 | Лёгкий ONNX-OCR | — | Кандидат (альтернатива Tesseract для APK-размера) |
| [paperless-ngx/paperless-ngx](https://github.com/paperless-ngx/paperless-ngx) | GPL-3.0 | 50 072 | Архив документов с OCR | Бэкапы/экспорт (`src/core/data-backup.ts`, `DiaryDataCenter.tsx`) | Кандидат: архив бланков анализов |

## 6. Биомеханика, CV, 3D (модуль `frozen` в этой волне — не трогаем)

| Донор | Лиц. | ★ | Что это | Что уже есть у нас | Что берём / статус |
|---|---|---:|---|---|---|
| [google-ai-edge/mediapipe](https://github.com/google-ai-edge/mediapipe) | Apache-2.0 | 38 435 | Поза/трекинг в браузере | `@mediapipe/tasks-vision` (в `package.json`), `src/engines/cv/pose-engine.ts`, `public/mediapipe/*` | Взято (зависимость) |
| [CMU-Perceptual-Computing-Lab/openpose](https://github.com/CMU-Perceptual-Computing-Lab/openpose) | NOASSERTION (академическая) | 34 685 | Multi-person pose | MediaPipe Pose 33 точки | Справочно |
| [opensim-org/opensim-core](https://github.com/opensim-org/opensim-core) | Apache-2.0 | 1 196 | Мышечно-скелетная симуляция | `src/engines/biomechanics/**` (кинематика, inverse dynamics, ROM, PCSA/Fmax/Lopt, 35 суставов/107 пучков) | Справочно (модели/ROM/PCSA) |
| [stanfordnmbl/opencap-core](https://github.com/stanfordnmbl/opencap-core) | Apache-2.0 | 410 | Маркер-less 3D-кинематика | 2D/3D оценка позы, `hmr-retarget.ts` (приближённый ретаргет) | Кандидат (вне текущего объёма) |
| [MyoHub/myosuite](https://github.com/MyoHub/myosuite) | Apache-2.0 | 1 342 | Musculoskeletal RL-среды | — | Справочно |
| [perfanalytics/Pose2Sim](https://github.com/perfanalytics/Pose2Sim) | BSD-3-Clause | 1 053 | 2D pose → 3D OpenSim | — | Справочно |
| [ultralytics/ultralytics](https://github.com/ultralytics/ultralytics) | AGPL-3.0 | 64 621 | YOLO-детекция | Hough/LK/ZNCC трекер грифа | Справочно |

## 7. Фарма / ААС / БАДы (честно)

- **Открытых качественных доноров почти нет:** GitHub Search (`steroid calculator`, `half-life calculator steroid`,
  `PCT calculator`) даёт единичные репозитории с 0–1★ без лицензий (например `xvxzbz/steroid-calculator` — без лицензии,
  0★; осмысленных «PCT/half-life» репо не найдено). Использовать их как источник медицинских фактов нельзя.
- **У нас уже есть** (собственные движки, факты — только из первоисточников DailyMed/PubMed/лейблов):
  `src/engines/support-plan/**` (дозы/титрации/расписание), `support-hub-aas-timing.engine.ts` (тайминг/полувыведение),
  `support-phase-labs.engine.ts`, `therapeutic-classes.ts`, `risk-engine-v7*`, `symptom-solver.data-*.ts`.
- **Кандидат (идея, не факт):** визуальный таймлайн «плазма/полувыведение» — уже частично в `support-hub-aas-timing`.
  Любые новые числа — только с PMID/DOI/лейблом (`evidence`-правило проекта).

## 8. Дизайн / UI / графики

| Донор | Лиц. | ★ | Что это | Что уже есть у нас | Что берём / статус |
|---|---|---:|---|---|---|
| [shadcn-ui/ui](https://github.com/shadcn-ui/ui) | MIT | 131 968 | Компоненты (copy-paste) | Собственный Training Ledger (`StudioKit.tsx`, `TrainingStudio.css`), токены темы | Паттерны доступности/состояний |
| [radix-ui/primitives](https://github.com/radix-ui/primitives) | MIT | 19 937 | Доступные примитивы | Собственные `EditorPopup`, `StudioExplainSheet`, `CheckInSheet` | Паттерны ARIA/фокуса |
| [tremorlabs/tremor](https://github.com/tremorlabs/tremor) | Apache-2.0 | 3 807 | Дашборд-компоненты | `StudioKit` (`BarChart`, `LedgerTable`, `MetricRow`) | Идеи визуализаций |
| [recharts/recharts](https://github.com/recharts/recharts) | MIT | 27 993 | React-графики | `chart.js` + `react-chartjs-2` (в `package.json`) | Не тянем второй график-стек |
| [leeoniya/uPlot](https://github.com/leeoniya/uPlot) | MIT | 10 778 | Лёгкий time-series график | chart.js | Кандидат: тяжёлые таймлайны |
| [lucide-icons/lucide](https://github.com/lucide-icons/lucide) | NOASSERTION на GitHub API (по репо — ISC) | 26 845 | Иконки | Эмодзи/собственные SVG | Кандидат |

## 9. PWA / офлайн / инфраструктура

| Донор | Лиц. | ★ | Что это | Что уже есть у нас | Что берём / статус |
|---|---|---:|---|---|---|
| [GoogleChrome/workbox](https://github.com/GoogleChrome/workbox) | MIT | 13 095 | Service Worker/кэш | `vite-plugin-pwa` (Workbox под капотом, `dist/sw.js`) | Взято (транзитивно) |
| [vite-pwa/vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa) | MIT | 4 337 | PWA для Vite | `vite-plugin-pwa` 1.0 (devDeps), precache 461 файл (сборка 30.12.2026) | Взято (зависимость) |
| [jakearchibald/idb](https://github.com/jakearchibald/idb) | ISC | 7 460 | Promise-обёртка IndexedDB | Собственный `src/core/db.ts` | Не тянем (свой слой) |
| [dexie/Dexie.js](https://github.com/dexie/Dexie.js) | Apache-2.0 | 14 729 | Обёртка IndexedDB | `src/core/db.ts` | Справочно |
| [localForage/localForage](https://github.com/localForage/localForage) | Apache-2.0 | — | Ключ-значение | `src/core/db.ts` + localStorage-кэши | Справочно |

## 10. AI / MCP / локальные модели

| Донор | Лиц. | ★ | Что это | Что уже есть у нас | Что берём / статус |
|---|---|---:|---|---|---|
| [modelcontextprotocol/typescript-sdk](https://github.com/modelcontextprotocol/typescript-sdk) | NOASSERTION на GitHub API (спецификация MCP открытая) | 14 024 | SDK MCP | — | Кандидат: локальный MCP-сервер для своих данных |
| [ollama/ollama](https://github.com/ollama/ollama) | MIT | 191 848 | Локальный LLM-сервер | Локальные детерминированные движки; Windows tinyasr (диктовка) | Кандидат: локальный AI-коуч через Ollama |
| [ggerganov/llama.cpp](https://github.com/ggerganov/llama.cpp) | MIT | 141 174 | LLM-инференс | — | Справочно |
| [huggingface/transformers.js](https://github.com/huggingface/transformers.js) | Apache-2.0 | 16 541 | ML в браузере | MediaPipe/tesseract | Справочно |

## 11. Тестирование / качество

| Донор | Лиц. | ★ | Что это | Что уже есть у нас | Что берём / статус |
|---|---|---:|---|---|---|
| [microsoft/playwright](https://github.com/microsoft/playwright) | Apache-2.0 | 103 813 | Браузерная автоматизация | `playwright` 1.62 (devDeps), `e2e/*.mjs` | Взято (зависимость) |
| [vitest-dev/vitest](https://github.com/vitest-dev/vitest) | MIT | 17 696 | Тест-раннер | `vitest` 1.6.1 | Взято (зависимость) |
| [dequelabs/axe-core](https://github.com/dequelabs/axe-core) | MPL-2.0 | 8 098 | Авто-доступность | Ручные ARIA/контраст-проверки, `verify:apk-design` | Кандидат |
| [GoogleChrome/lighthouse](https://github.com/GoogleChrome/lighthouse) | Apache-2.0 | 31 458 | Аудит web | Chrome-QA скрипты | Кандидат |

## 12. Медиа и данные упражнений (вне магистральных студий)

| Донор | Лиц. | ★ | Что уже есть у нас | Статус |
|---|---|---:|---|---|
| [namnq/workout-free-videos](https://github.com/namnq/workout-free-videos) | CC0-1.0 | 77 | Видео-демонстрации (`public/*`, `scripts/sync-exercise-media.mjs`) | Взято ранее |
| [LibreFitOrg/LibreFit](https://github.com/LibreFitOrg/LibreFit) | GPL-3.0 | 270 | Изображения/метаданные упражнений | Взято ранее |
| [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) | NOASSERTION | 24 697 | 1 324 упражнения (GIF, превью, группы мышц, оборудование) | Кандидат (данные/медиа) |
| [RepDB/exercise-dataset](https://github.com/RepDB/exercise-dataset) | NOASSERTION | 222 | 708 упражнений JSON + 512px изображения | Кандидат |
| [Workout-Motions/3d-exercise-db](https://github.com/Workout-Motions/3d-exercise-db) | NOASSERTION | 3 | 1 500+ 3D-анимаций упражнений | Кандидат (3D, бюджет APK) |

## 13. Донор → что взято в этой волне (30.12.2026)

| Донор | Что взято | Где внедрено | Проверка |
|---|---|---|---|
| **Open Food Facts** (ODbL; `openfoodfacts/openfoodfacts-server`, AGPL-3.0) | «Паспорт продукта»: Nutri-Score (A–E), NOVA (1–4), nutrient_levels (жиры/насыщ. жиры/сахара/соль; `moderate`→`medium`), аллергены/следы/метки, состав; запрос полей v2 + нормализация + бейджи в карточке штрихкода (полной и incomplete) | `src/engines/off-passport.ts` (новый, типы + `offPassport` + парсеры), `src/engines/openfoodfacts.engine.ts` (поля v2, `normalizeProduct`, ре-экспорт), `src/ui/screens/NutritionScreen_parts/diary/OffPassportBadges.tsx` (новый), `AddFoodPanel.tsx` (карточка штрихкода), `src/ui/components/BarcodeScanner.tsx` | `openfoodfacts.passport.test.ts` (15), `off-passport-badges.test.tsx` (6), `addfood-off-passport.test.tsx` (2), `barcode-scanner-off-passport.test.tsx` (3), регресс `openfoodfacts.engine.test.ts` (22)/`addfood-barcode-typing.test.tsx` |
| **strong-statistics** (MIT) + **openGym** (AGPL-3.0) | «Рекорды по диапазонам повторов»: лучший подход в каждом диапазоне (1 / 2–3 / 4–5 / 6–8 / 9–10 / 11–12 / 13–15 повторов) с e1RM и датой; таблица в «Истории и рекордах» | `src/engines/studios/strength-history.engine.ts` (`STRENGTH_REP_RANGES`, `RepRangeBest`, `ExerciseHistorySummary.repRangeBests`), `src/ui/screens/TrainingScreen_parts/StudioStrengthExtras.tsx` (Worksheet «По диапазонам повторов») | `strength-history.rep-ranges.test.ts` (15, вкл. `loadStrengthHistoryFromStorage`), регресс `strength-history.engine.test.ts` (16), `studio-rep-range-prs.test.tsx` (3), `studio-strength-extras.test.tsx` |

## 14. Кандидаты следующих волн (по ценности)

1. **AI-коуч BYOK / локальный Ollama** (gymcoach/IronM/GL-APP/openGym) — опционально, офлайн-first, с подтверждением изменений.
2. **MCP-сервер своих данных** (hevy-mcp / MCP TS SDK) — чтение дневника/планов внешними ассистентами.
   **✅ Сделано (волна 2, 30.12.2026):** `tools/bb-mcp` (read-only stdio MCP: `bbh_diary_summary`, `bbh_list_workouts`,
   `bbh_weight_trend`, `bbh_list_measurements`, `bbh_search_exercises`; бэкап `he.diary.backup` v2 и каталог v2) —
   см. `docs/DONORS-WAVE2-2026-12-30.md`.
3. **PaddleOCR/RapidOCR** — табличные лабораторные бланки (дополнение к Tesseract).
4. **Health Connect / Apple Health** расширенный импорт (openGym/gymcoach).
5. **ExerciseDB / exercises-dataset / 3d-exercise-db** — опциональные медиа-пакеты (по budget `asset-sync`).
6. **Lighthouse/axe-core** — автоматизация a11y/производительности в QA-скриптах.
7. **uPlot** — тяжёлые time-series (если chart.js станет узким местом).
