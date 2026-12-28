---
name: Biomechanics Integrations (импорт/экспорт, внешние источники, MCP, устройства)
description: 'Интеграции и обмен данными в BodyBuildHealth: кардио-импорт (FIT/TCX/GPX/Apple Health/CSV/JSON/ZIP), импорт/экспорт силового дневника (CSV extended/Hevy/Strong/StrongLifts/FitNotes), бэкапы дневника и биомеханики, Closed-Loop с планировщиком, Speediance MCP (внешний, не встраивать) и внешние медиа-источники. Используй, когда просят «импорт тренировок/кардио», «FIT/TCX/GPX/Apple Health», «Hevy/Strong», «бэкап/восстановление», «экспорт», «Speediance», «синк с устройством», «MCP для тренировок» или правят `cardio-import.engine.ts`, `diary-csv-presets.ts`, `diary-backup-v2.ts`, `closed-loop.ts`.'
---

# Biomechanics Integrations: импорт, экспорт и внешние источники

Навык описывает существующие форматы обмена, их ограничения и правила приватности/офлайна. Для
биомеханики сначала загрузи `biomechanics-motion-sim` + `body-map`; для устройства `store.ts`/`sync.ts`/
`export.ts` — `biomechanics-data-export`; для парсеров/OCR — `data-import`; для UI импорта — `ui-design`.
Факты по внешним источникам — только из `docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md`
и `docs/biomechanics-execution-report.md`; не додумывай лицензии, API и лимиты.

## Когда применять

- «Добавь/почини импорт кардио», «почему FIT/Apple Health не распознался», «CSV из Huawei/Samsung/Garmin».
- «Импорт Hevy/Strong/Mesomorph/StrongLifts/FitNotes», «экспорт дневника», «бэкап/восстановление».
- «Speediance», «MCP для тренировок», «импорт с тренажёра», «синк с внешним приложением».
- «Экспорт биомеханики в планировщик» (`closed-loop.ts`), «OTA/бэкап биомеханики» (см. `biomechanics-data-export`).

## Кардио-импорт (`src/engines/cardio-import.engine.ts`)

- Канонические форматы: `CARDIO_IMPORT_FORMATS = ['gpx','tcx','apple_health','csv','json','fit','zip','unknown']`;
  подписи — `CARDIO_IMPORT_FORMAT_LABELS` и `cardioImportFormatLabel(format)` (неизвестный id → честный
  `неизвестный (<id>)`). UI не должен собирать свои подписи — только из движка.
- `detectCardioFormat(fileName, content)`:
  - ZIP — расширение `.zip` или сигнатура `PK\x03\x04/05/07`;
  - FIT — `.fit` или ASCII `.FIT` в байтах 8..11;
  - TCX — `.tcx`, `<TrainingCenterDatabase` или `<Activity` + `<Lap`;
  - GPX — `.gpx`, `<gpx` или `<trk>`;
  - Apple Health — `<HealthData` или `<Workout` + `workoutActivityType` (по содержимому, а не только по имени);
  - JSON — `.json` или объект/массив с `workouts/activities/data`;
  - CSV — fallback при наличии `,`/`;`/таба.
- Точки входа: `parseCardioImport(fileName, content)` (sync), `parseCardioZipAsync(buffer)`,
  `parseCardioFitAsync(buffer)`; парсеры `parseCardioCsv`, `parseCardioTcx`, `parseCardioGpx`,
  `parseAppleHealthXml`, `parseCardioJson`, `parseCardioFit`, `parseCardioZip`.
- Нормализация: дата → локальная ISO `YYYY-MM-DD` (`parseDateFlexible`: ISO/EU/US); длительность в минутах
  1–600 (если не указана — 30 мин с warning); дистанция в км, > 200 обрезается; пульс 20–260;
  калории из файла, иначе `estimateCardioEntryKcal`; `sport` — через `sanitizeCardioSport`,
  `type` — через `mapActivityToCardioType` (`hiit`/`recovery`/`miss`/`zone2`, дефолт `zone2`).
  CSV: авто-детект разделителя и заголовков RU/EN, отдельная колонка `discipline` приоритетнее столбца
  типа, дедуп по `date|type|durationMin|distanceKm`. TCX: `Activity Sport` (Biking/Other), `Lap`,
  `AverageHeartRateBpm`/`HeartRateBpm`. GPX: длительность по первому/последнему `<time>`, дистанция
  haversine, пульс из `<hr>`. Apple: `Workout`/`WorkoutStatistics` (мили→км, метры→км).
  FIT: `fit-file-parser`, сессии/лапы, эвристика единиц дистанции; плюс `fitDecoupling`,
  `fitHrZoneHistogram`, `fitSecondHalfDrop`.
- Все записи получают `source: 'import'`; ошибки и пропуски возвращаются в `warnings`, парсеры не бросают
  исключений наружу. `id` генерируется в `genId()` (`Date.now`/`Math.random`) — это допустимо только для
  идентификаторов импорта, не для расчётного пути движка биомеханики (R3).

## Дневник: CSV, импорт силовых и бэкапы

- `src/engines/diary-csv-presets.ts`: форматы `WorkoutCsvFormat = 'extended' | 'legacy' | 'hevy' |
'strong' | 'stronglifts' | 'fitnotes' | 'unknown'`, подписи `WORKOUT_CSV_FORMAT_LABEL_RU`,
  экспорт `exportWorkoutsExtendedCsv` и пресеты Strong/Hevy (`exportWorkoutsHevyStyleCsv`),
  импорт `parseWorkoutCsvImport` (RPE→RIR, lbs→кг, заметки, warmup/normal).
- UI: `CsvImportTab.tsx` (вход импорта), `DiaryDataCenter.tsx` (пресеты экспорта, `diary_strong_*.csv`,
  `diary_hevy_*.csv`, `diary_extended_*.csv`), `TrainingDiaryHub.tsx`, `DiaryToolsView.tsx`.
- Модель данных: `src/core/types.ts` — `WorkoutLog` и `StrengthLogEntry` с `source?`, `provenanceSource?`,
  `planSnapshotId?`, `plannedSessionId?`, `mesocycleId?`, `rirMissing?`; отсутствующий RIR не выдумывать
  (`rirMissing: true`), происхождение импорта сохранять.
- `src/engines/diary-backup-v2.ts`: схема `he.diary.backup`, белый список только пользовательских разделов
  (без токенов/паролей/auth-ключей/PIN), checksum sha256 по каноническому JSON, импорт
  `validate → dry-run (added/updated/skipped/conflicts) → apply` с авто-снимком для отката; при ошибке
  квоты/валидации — откат и честный результат, не «успех»; v1 читается с пометкой неполноты; ZIP-выгрузка
  «всё сразу» через `fflate`.
- Импорт силового с тренажёров: на 2026-12-25 в коде есть только кардио + CSV/JSON дневника; офлайн-импорт
  Speediance — планируемый P1-3 (см. ниже), отдельного `speediance-import.engine.ts` ещё нет.

## Биомеханика: экспорт, бэкап, синк, Closed-Loop

- `export.ts`: JSON телеметрии `schema: 'biomechanics.telemetry.v1'` (`buildAnalysisTelemetryJson`),
  CSV (`buildTelemetryCsv`), сводка/отчёт SVG/PDF/PNG с реальными размерами JPEG, burn-in видео.
  В `BiomechanicsLabHub` экспорт идёт через `shareBiomechFile`: `biomech_backup.json`,
  `biomech_exercises_catalog.json`; в `BiomechanicsVideoPanel` — CSV/JSON/SVG/PDF/PNG/burn-in.
- `store.ts`: ключи `he_biomech_*`, `BIOMECH_SCHEMA_VERSION = 2`; `exportBiomechBackup()` →
  `{schemaVersion, exportedAt, anthropometry, sessions, reps, diary, golden, exerciseConfigs}`;
  `importBiomechBackup(json)` валидирует форму/массивы, отклоняет будущую `schemaVersion`, применяет
  атомарно с откатом при ошибке/квоте. `pose_track_json` прореживается (≤ 720 точек, ≤ 96 КБ).
- `sync.ts`: онлайн-слой по умолчанию выключен (`enabled:false`, `videoBackupEnabled:false`,
  `wifiOnlyVideo:true`); офлайн/выключенный тумблер — сеть не инициализируется. OTA-манифест проверяется
  по SHA-256 (64 hex) с откатом при ошибке записи; push отправляет только JSON-метаданные ≤ 30 КБ
  **в UTF-8 байтах**, видео не выгружается (`video_uploaded:false`, `videoBackupEnabled` — отдельное согласие).
  Подробности и тесты — в `biomechanics-data-export`.
- `closed-loop.ts`: локальный контракт `he_biomech_closed_loop_v1` (`schemaVersion: 1`); тоннаж по пучкам
  → группы планировщика (`BUNDLE_GROUP_TO_PLANNER_MUSCLE`) → эквивалентные сеты (эвристика: недельная цель
  60 сетов, 4–18 на группу); VBT-авторегуляция по Velocity Loss (порог > 30% → объём ×0.85, RIR +1;
  > 22% → ×0.92, RIR +1; > 15% → ×1; > 0% → ×1.05, RIR −1; средний балл < 65 → RIR +1, объём ≤ 0.95).
  > Payload'ы planner-bridge: `buildAutoregApplyPayload` (`kind:'pri'`), `buildVolumeApplyPayload`
  > (`kind:'volume'`, при пустом распределении — `null`). Числа — эвристика кода, не медицинская норма;
  > менять только с источником (`research`) и тестом.

## Speediance MCP и внешние источники (только из плана)

- `labatt/speediance-mcp` (MIT, Python ≥ 3.10, commit `8956b013105edf0eac3e9565261c1b6aad6636e5`):
  неофициальный приватный API (`api2.speediance.com` / `euapi.speediance.com`), Token + App_user_id,
  **пароль по умолчанию в открытом виде** в `credentials.json`, одна живая сессия на тип клиента
  (выбивает устройство слота), лимит 1 запрос/с без 429-бэкоффа, ToS/санкции не описаны (нет данных);
  нет RPE/RIR по силовым сетам, нет per-rep power/resistance, нет записи на тренажёр;
  `get_exercise_history` — только недельные бакеты, `get_strength_profile` ≤ 10 сессий,
  `get_muscle_balance` ≤ 40 сессий.
- **Решение:** не встраивать в APK/web (Python-рантайм, облако, секреты, нестабильный API, ToS);
  никакого live-синка. Внешний MCP/CLI — снаружи, по документации: `pipx install git+https://github.com/labatt/speediance-mcp`,
  `speediance-mcp login --no-remember`, client type `bike`/`nano`, stdio в OpenCode/Claude.
- Офлайн-импорт JSON в наш дневник (P1-3 плана, в коде ещё не реализован): силовые →
  `WorkoutLog` + `StrengthLogEntry[]` (`source:'import'`, `provenanceSource:'speediance'`, внешний id =
  `trainingId`, дедуп; RIR/RPE не выдумывать → `rirMissing:true`; `timed/level/side` — пометки;
  неизвестные — в `unmatched`); гребля/кардио → `CardioLogEntry` (`sport:'row'`, `durationMin`,
  `distanceKm`, `avgHr`, `calories`, `avgPowerWatts`, интервалы из `blocks`); юниты из логина не
  конвертировать молча, а явно указывать; недельные бакеты и отсутствие per-rep отражать честно.
  Импорт не требует аккаунта/сети; тесты — на синтетических фикстурах с сохранением копирайта MIT.
- Внешние медиа-источники тренировок (`docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md`):
  `namnq/workout-free-videos` (CC0-1.0, 143 MP4 1280×720, 59.4 МиБ, без watermark, ru-текстов нет),
  `LibreFitOrg/LibreFit` (920 упражнений, 1 844 WebP 30,93 МБ; изображения AI-generated, декларация в
  README; код GPL не берём, бренд не используем), `yuhonas/free-exercise-db` (The Unlicense, JSON/инструкции;
  фото не берём); `hasaneyldrm` (© Gym visual) — только резерв P2 web-only с атрибуцией.
  Источник правды — `assets-src/exercise-media/` + `manifest.json` + `SHA256SUMS`, в UI-данных нет
  внешних URL, `--check` в CI сверяет sha256; видео в APK — только core-набор (25–30 упражнений ≈ 12–13 МБ),
  остальное web lazy. Биомеханика (32 упражнения, 3D) — не дубль: отдельный «видео-хаб» не создаём.

## Инварианты и приватность

- **R1:** 0 Python в репозитории; импорт/парсинг — только TS/Node.
- **R2:** offline-first; импорт/бэкап/экспорт работают без сети; сеть — только явный опт-ин тумблер
  и отдельное согласие на видео; при выключенном тумблере сетевой клиент не инициализируется.
- Секреты (пароли, Token, OAuth, `credentials.json`) не попадают в APK/web/репозиторий/бэкапы; бэкап
  дневника читает только whitelist; внешние приватные API — только внешний MCP, не наш рантайм.
- Не выдумывать поля: RIR/RPE без данных → `rirMissing`/пометка; неизвестные упражнения — `unmatched`,
  не подменять чужим id; не конвертировать единицы молча; warnings важнее «красивого» результата.
- Импорт всегда возвращает `format` из канонического списка и `warnings`; UI показывает подпись через
  `cardioImportFormatLabel`, а не сырой id.
- Лицензии/атрибуция внешних данных — в манифесте/доках/кредитах; watermark-ассеты и неясные права не берём.

## Проверки

```bash
npm run type-check
npx vitest run src/engines/__tests__/cardio-import.test.ts src/engines/__tests__/cardio-import-fuzz.test.ts
npx vitest run src/engines/lms/__tests__/cardio-import-provenance.test.ts src/engines/lms/__tests__/cardio-import-apple-zip.test.ts
npx vitest run src/engines/__tests__/diary-csv-presets.test.ts src/engines/__tests__/workout-logger-import.test.ts
npx vitest run src/ui/screens/TrainingScreen_parts/__tests__/cardio-import-fit-pro.test.tsx src/ui/screens/TrainingScreen_parts/__tests__/cardio-import-panel-sport.test.tsx
npx vitest run src/ui/screens/TrainingScreen_parts/__tests__/diary-data-center.test.tsx src/ui/screens/TrainingScreen_parts/__tests__/diary-entry-helpers.test.tsx
npm run test:biomechanics && npm run verify:biomechanics   # итерация 17: 34 файла / 698 тестов, guard 67 prod-файлов; coverage — test:biomechanics:coverage (89.04% (замер до WS-D: 15/331 и 32/606)/87.78% statements/lines; branches/functions <85%)
npm run verify:apk-design && npm run build   # при UI/APK-правках
npx prettier --check <изменённые файлы>
git diff --check
```

- Для новых импортов/фикстур — только синтетические данные без персональных данных и секретов; проверять
  дедуп по внешнему id, сохранность `provenanceSource`, отсутствие выдуманных RIR/RPE, офлайн-прогон.
- При изменении workflow/бэкапов — `npm run verify:apk-ci`; при изменении внешних источников — сверить
  коммит/тег/лицензию и обновить `docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md` осознанно.
- Не коммить и не пушь без явной просьбы; не трогай чужие WIP-файлы.

## Итерация 18 (29.12.2026)

- В итерации 18 интеграции/импорт/backup не менялись; LabHub-дневник/сравнение в EN использует `name_en` каталога (fallback сохранённое имя).
- **Счётчики/проверки итерации 18:** `test:biomechanics` — **34 файла / 698 тестов** (движок 17/383 + UI 17/315), `npm run type-check` — exit 0, `verify:biomechanics` — **67 prod-файлов** (без изменений), `verify:apk-design` — OK, `test:biomechanics:coverage` — Statements/Lines **90.29%** (51533/57073), Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0 (функции ≥85%; branches <85% честно, без `v8 ignore`); build clean worktree — `✓ built in 1m 46s` промежуточная и финальная `✓ built in 11m 42s` при загруженной машине (PWA 393 entries / 98316.35 KiB); Chrome-QA RU/EN 390×844/1440×900 — `QA_ISSUES=0` (см. `docs/biomechanics-execution-report.md` §2).
