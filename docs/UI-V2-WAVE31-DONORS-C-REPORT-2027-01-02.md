# UI v2 · Волна 31 — доноры D-C (D-21…D-32)

Дата: 2027-01-02. Ветка `main`. Закрыты доноры D-21…D-32: OCR табличных бланков
(Tesseract + табличная реконструкция + бенчмарк + решение), медиа-пакеты упражнений
(каталог/CLI/бюджет), axe-core + Lighthouse QA/CI, иконки (D-24), архив бланков анализов,
Health Connect+ (стадии сна → SRI, TRIMP), временные ограничения (отпуск/болезнь),
шаринг программ, локальный RAG, таймлайн плазмы, AI-коуч BYOK/Ollama, watchlist (D-32).

## D-21 — OCR табличных лабораторных бланков

- `src/core/ocr-table-layout.ts` (новый): `OcrWord`, `OcrTableRow`, `LabTableLine`;
  `reconstructTableRows` (фильтр шума/уверенности/дублей, кластеризация по y-перекрытию,
  ячейки по горизонтальным зазорам), `mapTableRowsToLabLines` (имя/значение/единица/
  референс, запятая/пробелы, многострочные названия, без выдумывания значений),
  `wordsToLabLines`, `labTableLinesToTabText`, `extractOcrWordsFromTesseract` (tesseract.js 7
  `blocks` + плоский `data.words`).
- `src/core/ocr-engine.ts`: для `purpose='labs'` — `recognize(blob, {}, { text, blocks })`,
  `recognizeImageLayoutOffline` (`{ text, words }`), `recognizeImageTextOffline` сохранён;
  `parseLabTextAllWays(..., words?)` ставит табличные результаты первыми, сырой текст —
  fallback; слова пробрасываются в обе оффлайн-ветки; минимальный фикс окна `openOcrWorker`.
- `src/core/lab-auto-parser.ts`: `labTableTextFromWords`, `parseLabTextFromWords` (табличные
  кандидаты проходят существующий `parseLabText`).
- `scripts/bench-ocr-tables.mjs`: 3 фикстуры + эталон; результат **PASS**: строки 100.0 %,
  поля 100.0 %, детерминизм да; 0.13–0.34 мс на прогон (3 кол. 8/8/8, 4 кол. 11/11/11,
  многострочные 8/8/8).
- `scripts/ocr-table-prototype.mjs` (Python-код встроен строкой, запуск через `python -`; 0 `.py`-файлов в репо — правило R1 guard): проверка `rapidocr_onnxruntime`/`rapidocr`/`paddleocr`,
  прогон по изображению; в локальном Python 3.14.5 `rapidocr_onnxruntime 1.2.3` доступен
  (13.19 МиБ) + `onnxruntime 1.32.0` (52.48 МиБ) + `numpy` (31.43 МиБ) + `pillow` (15.49 МиБ);
  кириллица китайской PP-OCRv3 искажается (`noko3a`, `KpeaTИHWH`); без модулей — честная
  инструкция.
- `docs/OCR-TABLE-PIPELINE-DECISION-2027-01-02.md`: фактические размеры `public/tesseract`
  (48.12 МиБ, 15 файлов), сравнение вариантов, решение — Tesseract + табличная реконструкция
  в TS для APK/PWA; PaddleOCR/RapidOCR — внешний/desktop-инструмент, не в APK.
- Тесты: `ocr-table-layout.test.ts` (22), `ocr-table-integration.test.ts` (6) + регресс
  OCR/lab-сьютов — 351 тест зелёный.

## D-22 — медиа-пакеты упражнений (опциональные, lazy)

- `src/data/exercise-media-packs.ts` (новый): 5 доноров (`exercisedb`, `hasaneyldrm`, `repdb`,
  `workout-motions`, `workout-guide`) с `donorRepo`, `license`, `licenseNote`, `format`,
  `approxSizeMb` (пометка «оценка»), `itemsCount`, `attributionText`, `policy`
  (`selective`/`desktop-only`), `status: 'metadata-only'`.
- `src/engines/studios/exercise-media-packs.engine.ts` (новый): `listExerciseMediaPacks`,
  `getExerciseMediaPack`, `PACK_BUDGET_LIMITS = { apkMaxMb: 4 }`, `packBudgetReport`,
  `packFolderPath`, `shouldLoadPackMedia` (по умолчанию false), `parseExerciseMediaPackIndex`
  (строгая проверка: уникальные id, пути без `..`, расширения `gif/png/jpg/webp/glb/json`,
  лимит 20 000), `buildPackAttributionText`.
- `scripts/sync-exercise-media-pack.mjs` (новый, Node ESM без зависимостей): `--list`,
  `--dry-run <id>`, `--fetch <id> [--limit N] [--max-mb M]`, `--help`; временная папка →
  перенос, `index.json` + `ATTRIBUTION.md`, отказ до сети для `desktop-only`/бюджета.
  Факт `--list`: все 5 паков — `denied` для APK (2 desktop-only, 3 > 4 МБ); `--fetch`
  отказывает до сети.
- `vite.config.ts`: в `VitePWA.workbox.globIgnores` добавлен `'exercise-media/**'` —
  `public/exercise-media/**` не попадает в precache.
- `docs/EXERCISE-MEDIA-PACKS-2027-01-02.md`: таблица доноров/лицензий, политика §8.7,
  команды, атрибуция, риски; решение — по умолчанию паки НЕ подключены.
- Тесты: `exercise-media-packs.test.ts` (26) + существующие `exercise-media*` — 146 (15 файлов).

## D-23 — axe-core + Lighthouse в QA/CI

- `axe-core@4.14.1` в devDependencies (package.json + package-lock.json).
- `e2e/a11y-axe-audit.mjs` (новый): Playwright chromium 390×844, инъекция
  `axe-core/axe.min.js`, `axe.run` по тегам `wcag2a/wcag2aa/wcag21a/wcag21aa` на экранах
  home/training/nutrition/labs/support, отчёт `a11y-axe-report.json`, exit 1 при
  serious/critical; отключено только `label-content-name-mismatch` (ложное срабатывание на
  `.lx-bar__search`, задокументировано).
- `e2e/perf-lighthouse.mjs` (новый): Web Vitals через `PerformanceObserver`
  (FCP/LCP/CLS/TBT-прокси, TTFB/DCL/load), гейт LCP > 4000 мс / CLS > 0.25, опциональный
  Lighthouse CLI (при отсутствии — `unavailable` в отчёте), `perf-lighthouse-report.json`.
- `.github/workflows/qa-a11y.yml` (новый): PR/ручной запуск, `npm ci`, playwright chromium,
  `npm run build`, `vite preview`, `qa:a11y` + `qa:perf`, артефакты отчётов.
- `package.json`: `qa:a11y`, `qa:perf`.
- Проверено: на фикстуре axe нашёл 3 нарушения (critical 2 / serious 1: `button-name`,
  `color-contrast`, `image-alt`), exit 1; на собранном приложении 5 экранов — только
  `meta-viewport` (moderate, `index.html` вне области); perf: тёплый прогон LCP 1312–1816 мс,
  CLS 0, холодный — 6192 мс (exit 1); фикстуры CLS 0.7 / LCP 4356 мс — гейт сработал.
- `docs/QA-ACCESSIBILITY-LIGHTHOUSE-2027-01-02.md`.

## D-24 — иконки

- Проверено: `lucide`/`lucide-react` в зависимостях и упоминаниях нет; собственный
  `src/ui/native/NativeIcons.tsx` — 84 пути (`NATIVE_ICON_PATHS`) + обёртка
  `src/ui/kit/Icon.tsx`. Изменений кода не требовалось (см. `WATCHLIST-DECISIONS`).

## D-25 — архив бланков анализов (paperless-ngx-подобный)

- `src/engines/lab-archive.engine.ts` (новый): `LabArchiveEntry`, `he_lab_archive_v1`
  (лимит 200, OCR-текст ≤ 20 000 символов, read-back → `quota`), CRUD, детерминированный id,
  `searchLabArchive` (регистр/ё→е, все слова, фильтры lab/даты/тег; сортировка date desc →
  createdAt desc → id asc), `labArchiveStats`, `exportLabArchiveJson`/`parseLabArchiveJson`
  (коды `invalid_json|wrong_format|bad_entry|empty`), `mergeLabArchive`, `buildLabArchiveCsv`;
  даты только через `core/local-date`.
- `src/ui/screens/LabsScreen_parts/LabArchivePanel.tsx` + `.css` (scoped `.lab-arch-*`, токены,
  44px): аккордеон «Архив бланков (OCR)» — форма (дата/лаборатория/название/метки/маркеры/
  текст/файл `.txt/.md/.csv`), поиск, чипы лабораторий, диапазон дат, раскрытие текста,
  удаление в 2 шага, экспорт (`saveTextFileApk` + fallback `copyOrShareText`), импорт JSON,
  пустые состояния. Смонтирован в `LabDiaryTab.tsx`.
- Тесты: `lab-archive.test.ts` (24), `lab-archive-panel.test.tsx` (16) + регресс (51 в 4 файлах).

## D-26 — Health Connect / Apple Health — расширение

- `src/core/health-telemetry-bridge.ts`: новые опциональные поля `WearableTelemetryPayload` —
  `sleepStages` (HC-коды 1 awake, 2 sleeping→light, 3 out_of_bed→wake, 4 light, 5 deep,
  6 rem, 0 пропуск; сессии HC или плоские сегменты/минутные массивы; капы 14 ночей / 420
  сегментов), `workouts` (30 дней / 90 шт.), `maxHR`; парсинг JSON/CSV (`maxhr`, `stages`,
  `minutes`, `workouts`) и нативных веток HC/HealthKit/capgo/generic; `saveWearableDaily`
  санитизирует и прунит новые поля в истории; старые записи не трогаются.
- `src/engines/studios/sleep-stages-adapter.ts` (новый): `sriNightsFromWearableDaily` →
  `SriNight[]` (через `extractSleepStageMinutes`, окна 12:00–12:00, только полные шкалы;
  без стадий → `[]`).
- `src/engines/studios/trimp.engine.ts` (новый): Banister TRIMP
  (`HRr=(avgHr−hrRest)/(hrMax−hrRest)`, `TRIMP=durationMin×HRr×k×e^(b·HRr)`; муж. k=0.64,
  b=1.92; жен. k=0.86, b=1.67; Banister 1991 / Morton et al. 1990; те же коэффициенты в
  `lms/cardio-physiology.engine.ts`), клампы (длительность 0–600, HR 30–250, `HRr` 0..1),
  `trimpFromWorkout`, `dailyTrimpSummary`, `averageTrimpBaseline`, `strainScoreFromTrimp`
  (эвристика TRIMP / личная средняя × 50).
- `daily-scores.engine.ts`: `resolveStrain` — при отсутствии `strainLoadAU`/sRPE за дату
  используется TRIMP-фолбэк (0–100, без базы → null); приоритет sRPE не изменён.
- Тесты: `health-telemetry-sleep-stages.test.ts` (19), `trimp.test.ts` (12),
  `sleep-stages-adapter.test.ts` (8), `daily-scores.engine.test.ts` (+6) + регресс.

## D-27 — временные ограничения (отпуск/болезнь)

- `src/engines/studios/temporary-constraints.engine.ts` (новый): `TemporaryConstraint`
  (`vacation|illness|travel|deload`, даты включительно, `he_temp_constraints_v1`, лимит 10,
  валидация дат через `core/local-date`, ±365 дней), `activeConstraintOn` (приоритет
  illness > vacation > travel > deload, внутри вида — новейшее createdAt), `daysRemaining`,
  `adjustRecommendationForConstraint` (illness: объём 0/сессии 0–1 по самочувствию;
  vacation/travel: 60 %/100 %; deload: 60 %/85 %; «не медицинская рекомендация»),
  `applyConstraintToWeeklyReview`/`decorateWeeklyReviewWithConstraint`, событие изменения.
- UI: `CheckInSheet.tsx` — блок `data-temp-constraint` (чипы вида, даты, заметка,
  «Сохранить ограничение», активный бейдж «Осталось N дн.», «Снять», список прочих),
  флаг в `CheckInSummaryCard`; `StudioLoadExtras.tsx` (`WeeklyReviewCard`) — баннер
  `data-temp-constraint-banner` + «Снять», живое обновление; markdown/JSON-экспорт с
  активным ограничением дополняется полями.
- Тесты: движок (32), UI (13) + существующие weekly-review/checkin/load-extras (104 в 5 файлах).

## D-28 — шаринг программ (workout-cool) + deep-link-импорт

- `src/engines/studios/program-share.engine.ts` (новый): `PROGRAM_SHARE_VERSION = 1`,
  ссылка `#bb-program=v1.<base64url(payload)>.<fnv1a32hex>` (payload ≤ 8 КБ JSON, иначе
  `too_large`), `buildProgramShareLink/Code/Text`, `tryBuildProgramShare`,
  `parseProgramShareInput` (код/URL/query/hash/JSON; ошибки `empty|bad_format|bad_version|
  bad_checksum|bad_payload|too_large`), `importSharedProgram` (новый `imp_` id, суффикс
  ` (2)` при конфликте имён, точная копия → `replaced`), `readProgramShareFromLocation`,
  `shareBaseUrlFromLocation`.
- UI: `PeriodizationHub.tsx` — кнопка «Поделиться программой» (`data-program-share`) через
  `copyOrShareText`, блок «Импорт по ссылке/коду» (`data-program-import`: разбор, предпросмотр,
  «Добавить программу» через существующий `trySaveUserProgram`, ошибки `role="alert"`),
  deep-link `#bb-program=…`/`?bb-program=…` читается на монтировании хаба; `QualityHub.tsx` —
  кнопка «Поделиться программой» + статус.
- Ограничение: картинка-превью не добавлялась (`bb-share-image.engine.ts` работает по форме
  `BBPlan`, а не `UserProgram`); достаточно текста + существующего файлового экспорта.
- Тесты: `program-share.engine.test.ts` (25), `program-share-ui.test.tsx` (13) + регресс (150).

## D-29 — локальный RAG по своим данным

- `src/engines/studios/local-rag.engine.ts` (новый, офлайн, без сети):
  `collectLocalRagDocs` читает реальные ключи `he_workout_log_v2`, `he_srpe_sessions`,
  `he_food_log`, `he_body_comp`, `he_weight_log`, `he_lab_diary`, `he_lab_archive_v1`,
  `he_daily_metrics`, `he_checkin_latest`, `he_health_diary`, `he_coach_notes` (капы 1500
  документов / 400 символов; битый JSON и PIN-заблокированные/удалённые заметки
  пропускаются), `buildLocalRagIndex` (BM25: k1=1.5, b=0.75), `searchLocalRag` (фильтр kinds,
  лимит, сортировка score desc → date desc → id asc, сниппет ≤160), `buildRagContext`
  (`[1] …`, ≤2000 символов), `answerWithLocalRag` («По локальным данным (офлайн):», ссылки
  `[n]`, «Источники», честный отказ, дисклеймер), `ragStats`.
- `ai-coach.engine.ts`: опциональное `localRag?: string` в контексте — блок «Локальные данные
  пользователя (офлайн): …» в пределах 6000 символов; без поля промпт байт-в-байт прежний.
- `StudioHealthAssistantWorksheet.tsx`: блок `data-local-rag` — вопрос + «Спросить по моим
  данным», ответ, счётчик, цитаты ≤5, пустое состояние, дисклеймер; только локально.
- Тесты: `local-rag.engine.test.ts` + `health-assistant-rag.test.tsx` + обновлён
  `ai-coach.engine.test.ts` (118 в 7 файлах вместе с существующими).

## D-30 — таймлайн плазмы по периоду полувыведения

- `src/engines/studios/plasma-timeline.engine.ts` (новый): `buildPlasmaTimeline` —
  суперпозиция повторных доз по кинетике первого порядка (`e^(−ln2·Δt/T½)`), относительные
  единицы (1 = концентрация сразу после одной дозы, без Vd), клэмпы T½ 0.25–720 ч, интервал
  0.25–720, дозы 1–60, длительность 1–1680 ч, ≤400 точек, `peakAtHours`, `troughLevel`,
  `steadyStateHours = 5·T½`, `cmaxCminRatio`; `resolveHalfLifeHours` / `listPlasmaSubstances`
  — T½ из `PHARMA_DB` (`pk.halfLifeHours`, 51 вещество, приоритет) и `DRUG_DB` (фолбэк),
  дни ×24; нет T½ → `null`; `PLASMA_DISCLAIMER`.
- `SupportTimingPlanner.tsx`: блок `[data-plasma-timeline]` — поиск, чипы веществ (51),
  поля интервал/дозы/длительность с валидацией, SVG-график (`role="img"`, оси, линия, пик/
  спад, тики доз, отметка 5·T½), подписи, дисклеймер «не дозирование».
- Тесты: `plasma-timeline.test.ts` (29), `support-plasma-timeline.test.tsx` (7),
  `support-plasma-timeline-empty.test.tsx` (1) + регресс Support (37 в 3 файлах).

## D-31 — AI-коуч: BYOK + Ollama

- `src/engines/studios/ai-coach-providers.ts` (новый): конфиг провайдеров
  (`heuristic|ollama|openai`, `he_ai_coach_byok_v1`, валидация URL, маска ключа),
  `probeOllama` (`/api/tags`, таймаут 1500 мс, ≤50 моделей), `askOllama` (`/api/chat`,
  30 с), `askOpenAiCompatible` (`/chat/completions`, Bearer, RU-ошибки 401/404/429/5xx),
  `probeOpenAiCompatible`, `askAiCoach` (heuristic/ошибка → `{ ok:false, fallback:true }`);
  ключи не логируются и не попадают в ошибки.
- `ai-coach.engine.ts`: детерминированный `buildOfflineAiCoachAnswer`/`AI_COACH_OFFLINE_LABEL`,
  `question` в контексте (`role: 'assistant'` расширен); существующее поведение сохранено.
- `AiCoachSheet.tsx`: сворачиваемая секция `data-ai-byok` (чипы провайдера, baseUrl/model/
  apiKey-пароль, «Найти локальный Ollama» только по клику, выбор модели, «Проверить
  соединение», «Сохранить», «Очистить», предупреждение о локальном хранении ключа),
  вопрос AI-коучу; при ошибке/таймауте LLM — откат на офлайн-ответ с пометкой.
- Подтверждение изменений: ответ модели — только текст, механизма «Применить» в шите нет
  (это явно указано в UI и закреплено тестом); при будущих предложениях изменений —
  обязательное подтверждение.
- Follow-up лида: `he_ai_coach_byok_v1` добавлен в `RESTORE_PRESERVED_KEYS` в
  `src/core/data-backup.ts` (+ тест в `data-backup-review-fixes.test.ts`) — ключ не уезжает
  в бэкап и не перетирается restore-ом.
- Тесты: `ai-coach-providers.test.ts` (32), `ai-coach.engine.test.ts` (+3 → 23),
  `ai-coach-byok.test.tsx` (10) + существующие (128 в 8 файлах).

## D-32 — watchlist

- Решение зафиксировано в `docs/WATCHLIST-DECISIONS-2027-01-02.md`: `uPlot`, `opencap-core`,
  `Dexie/idb/localForage`, `llama.cpp/transformers.js`, `recharts` — не подключаются
  (проверено: в `package.json` отсутствуют; графики — `chart.js 4.5.1`, своё `core/db.ts`).

## Файлы волны 31

- Новые: `src/core/ocr-table-layout.ts`, `src/engines/lab-archive.engine.ts`,
  `src/engines/studios/{sleep-stages-adapter,trimp,temporary-constraints.engine,
  exercise-media-packs.engine,program-share.engine,local-rag.engine,plasma-timeline.engine,
  ai-coach-providers}.ts`, `src/data/exercise-media-packs.ts`,
  `src/ui/screens/LabsScreen_parts/{LabArchivePanel.tsx,LabArchivePanel.css}`,
  `e2e/{a11y-axe-audit,perf-lighthouse}.mjs`, `.github/workflows/qa-a11y.yml`,
  `scripts/{bench-ocr-tables.mjs,ocr-table-prototype.mjs,sync-exercise-media-pack.mjs}`,
  `docs/{OCR-TABLE-PIPELINE-DECISION,EXERCISE-MEDIA-PACKS,QA-ACCESSIBILITY-LIGHTHOUSE,
  WATCHLIST-DECISIONS}-2027-01-02.md` + тесты.
- Изменены: `package.json`, `package-lock.json`, `vite.config.ts`,
  `src/core/{ocr-engine.ts,lab-auto-parser.ts,health-telemetry-bridge.ts,data-backup.ts}`,
  `src/engines/studios/{ai-coach.engine.ts,daily-scores.engine.ts}`,
  `LabsScreen_parts/LabDiaryTab.tsx`, `SupportScreen_parts/SupportTimingPlanner.tsx`,
  `TrainingScreen_parts/{AiCoachSheet,CheckInSheet,PeriodizationHub,QualityHub,
  StudioHealthAssistantWorksheet,StudioLoadExtras}.tsx`, тесты.

## Проверки

| Команда | Результат |
|---|---|
| vitest (8 батчей волны 31, 30 файлов) | 59, 40, 75, 104, 38, 128, 37, 26 — **507 тестов passed** |
| регресс воркеров (OCR/lab, support, weekly-review/checkin/load-extras, program-export, exercise-media) | зелёные (351, 146, 150, 92+21, 104 — см. отчёты воркеров) |
| `npx tsgo --noEmit -p tsconfig.json` | exit 0 (34 с), полный проект |
| `npm run verify:apk-design` | `[check-apk-markers] OK: all APK design markers in place` |
| prettier `--check` (61 файл волны 31) | `All matched files use Prettier code style!` |
| `node scripts/bench-ocr-tables.mjs` | PASS: строки 100 %, поля 100 %, детерминизм да |
| `node scripts/sync-exercise-media-pack.mjs --list` | 5 паков, все `denied` для APK |
| `node e2e/a11y-axe-audit.mjs` (собранное приложение) | 5 экранов, только `meta-viewport` (moderate), exit 0 |
| `node e2e/perf-lighthouse.mjs` (тёплый прогон) | LCP 1312–1816 мс, CLS 0, exit 0 |

## Остатки и риски (честно)

- **D-21**: бенчмарк синтетический (идеальные боксы) — на реальных сканах нужна калибровка
  `columnGapFactor`/`minConfidence`; PaddleOCR-ветка Python-прототипа не исполнялась (пакет не
  ставился), ветка `rapidocr_onnxruntime` проверена на синтетической PNG (кириллица PP-OCRv3
  искажается).
- **D-22**: `--fetch` на реальной сети не запускался (по условию); реальные загрузки/лимиты на
  ответах GitHub не проверялись; все 5 паков `metadata-only` и `denied` для APK.
- **D-23**: `meta-viewport` (`maximum-scale=1.0, user-scalable=no` в `index.html`) — реальное
  замечание WCAG 1.4.4, `index.html` не менялся; `label-content-name-mismatch` отключён как
  ложное срабатывание; холодный прогон perf дал LCP 6192 мс (>4000, exit 1) — на CI возможен
  красный первый прогон; workflow в CI не запускался; `lighthouse` не устанавливался
  (опциональная ветка проверена заглушкой).
- **D-25**: браузерный визуальный QA панели архива не проводился (jsdom-тесты + `apk-design`).
- **D-26**: UI SRI/Sleep-stages и Energy на TRIMP не подключены (UI-файлы вне зоны воркера:
  `StudioRecoveryMetabolicSection`/`StudioWeeklyExtras`); адаптер и движок готовы; `sleepStages`
  в истории ограничены 14 ночами.
- **D-27**: верхний вердикт «одного сигнала» (`UnifiedIntelligenceHub`) не менялся — флаг виден
  в `CheckInSummaryCard`, чек-ине и баннере недельного обзора.
- **D-28**: `App.tsx` не тронут — deep-link `#bb-program=` читается при открытии хаба
  «Периодизация»; картинка-превью не добавлялась.
- **D-29**: BM25 без стемминга (словоформы не совпадают); индексируется живой ключ
  `he_workout_log_v2`, легаси-ключи не читаются.
- **D-30**: T½ — из внутренних справочных данных (`PHARMA_DB`/`DRUG_DB`), PMID в `pk` нет;
  `trough` — левый предел в конце окна (задокументировано); относительные единицы без Vd.
- **D-31**: ключ BYOK хранится локально как есть (пароль-поле, маска, без логов; риск XSS/
  устройства остаётся); нативный APK WebView блокирует `http://localhost` — Ollama-поиск
  работает в браузере/через https-прокси; подтверждения «Применить» нет, т.к. ответ — текст
  (явно указано и закреплено тестом).
- **D-32**: watchlist — только документ-решение, кода нет (по плану «не сейчас»).
- **Визуальный браузерный QA** новых блоков волны 31 (архив бланков, таймлайн плазмы, BYOK,
  RAG-блок, временные ограничения, шаринг программ) не проводился — jsdom-тесты + axe на
  общих экранах; визуальный свип — в финальной волне 33.
- **Полный `npm test`** не гонялся (батчи по волне + регрессы воркеров); `tsgo` полного
  проекта — exit 0.
