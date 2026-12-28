---
name: biomechanics-data-export
description: 'Хранение, синхронизация и экспорт модуля биомеханики BodyBuildHealth: store.ts (localStorage-схемы, Golden Reference, дневник, backup/restore, лимиты pose_track_json ≤720 точек/≤96 000 символов), sync.ts (опциональный OTA SHA-256 с откатом, лимит 30 КБ UTF-8, приватность без видео), export.ts (CSV/JSON/SVG/PDF/PNG/burn-in, APK-share), экспорт результата «Поз» JSON/CSV в BiomechanicsPosesPanel (в APK — saveTextFileApk, на web — Blob + <a download> + отложенный revokeObjectURL через setTimeout(...,0), фиксированные имена biomech-pose-result.json/.csv), glb.ts. Используй при правках localStorage-записей, бэкапа/восстановления, синхронизации/OTA, экспорта отчётов и файлов, валидации GLB или разборе квот/атомарности/офлайна.'
---

# Biomechanics Data & Export: офлайн-хранилище, OTA-синк, экспорт и APK-share

Навык про слой **данных и выдачи** модуля биомеханики: `store.ts`, `sync.ts`, `export.ts`, `glb.ts`
в `src/engines/biomechanics/`, плюс мост `src/core/apk-share.ts`. Правила: Offline-First (R2),
атомарность записей, валидация входов, отсутствие сети по умолчанию и честная деградация.

> **27.12.2026 — экспорт 3D-клипа:** `BiomechanicsClipEditor` (секция `clip`) экспортирует проект JSON
> (`buildClipProjectJson` → `biomech-clip-<slug>.json`, схема `biomechanics.clip.v1`), PNG-кадр 1280×720 и видео
> 1280×720 / 30 FPS через `recordBurnInVideo` (canvas.captureStream + MediaRecorder, mp4→webm) + `shareBiomechFile`;
> `drawClipOverlay`/`drawClipExportFrame` рисуют HUD на 2D-композите. Без WebGL/MediaRecorder — честные сообщения,
> файл не подменяется. Контракт/лимиты — навык `biomechanics-clip-editor`.

## Когда применять

- Меняешь localStorage-ключи/записи, `saveAnalysisSession`, дневник, Golden Reference, backup/restore.
- Правки `sync.ts`: настройки, OTA-манифест/SHA-256, `pushPendingReports`, лимит 30 КБ, откат.
- Правки `export.ts`/`BiomechanicsVideoPanel`: CSV/JSON/SVG/PDF/PNG, burn-in, «До/После», share; экспорт
  результата «Поз» JSON/CSV в `BiomechanicsPosesPanel` (`bp-export-json`/`bp-export-csv`).
- Работаешь с `glb.ts` (`validateAnatomyGlb`, `validateGlbBufferLayout`, импорт `.glb`) или
  разбираешь квоту localStorage / откат записи / приватность синхронизации.

## `store.ts` — Offline-First хранилище

Ключи localStorage (`STORE_KEYS`, схема `BIOMECH_SCHEMA_VERSION = 2`):

| Ключ                                  | Назначение                                                                                                                                                                                                                                                           |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `he_biomech_athlete_anthropometry_v1` | `AnthropometryRecord[]`: антропометрия, `mobility_limits_json`, `rehab_restrictions_json`, `ape_index`, `archetype_summary_json`                                                                                                                                     |
| `he_biomech_exercise_configs_v1`      | `ExerciseConfigRecord[]`: `json_payload`, `version`, `is_bundled`, `is_custom_user_preset` (сюда пишет OTA)                                                                                                                                                          |
| `he_biomech_video_sessions_v1`        | `VideoAnalysisSessionRecord[]`: `pose_track_json`, `frame_timestamps_mode: 'PTS_VFR'`, `sync_status`, `is_golden_reference`, `sub_scores_json`, `vbt_summary_json`, `muscle_load_summary_json`, `bilateral_asymmetry_json`, `cop_balance_json`, `coach_verdict_json` |
| `he_biomech_rep_metrics_v1`           | `RepMetricRecord[]`: `mcv_mps`, `pcv_mps`, `rom_deg`, `smh_index`, `momentum_ratio`, `bar_drift_cm`, `judge_verdict`, `rep_score`                                                                                                                                    |
| `he_biomech_golden_reference_v1`      | `{ sessionId, setAt }` — одна эталонная сессия                                                                                                                                                                                                                       |
| `he_biomech_diary_v1`                 | `BiomechDiaryEntry[]` — дневник (сортировка по `createdAt` desc)                                                                                                                                                                                                     |
| `he_biomech_schema_version`           | текущая версия схемы (2)                                                                                                                                                                                                                                             |
| `he_biomech_migration_backup_v0`      | снимок v0 перед первой миграцией (антропометрия/сессии/повторы)                                                                                                                                                                                                      |

Смежные ключи модуля: `he_biomech_custom_exercises_v1` (пользовательские пресеты, `exercises.ts`),
`he_biomech_closed_loop_v1` (`closed-loop.ts`), `he_biomech_sync_settings_v1` и
`he_biomech_sync_last_v1` (`sync.ts`).

- **Схема и миграция:** `migrateBiomechStore()` идемпотентна; при `current === 0` снимает backup в
  `migrationBackup`, гарантирует массивы sessions/reps, пишет версию 2. `saveAnalysisSession`
  вызывает миграцию.
- **Чтение/запись:** `readJson`/`writeJson` безопасны в Node (`typeof localStorage === 'undefined'`)
  и при битом JSON/квоте; `saveAnthropometryRecord` бросает понятную ошибку, если запись не удалась.
- **Атомарность сессии:** `saveAnalysisSession` снимает прежние raw sessions/reps, пишет обе таблицы
  и при исключении (квота) откатывает их, затем бросает ошибку; только после успеха добавляет
  дневник и при `golden` ставит Golden Reference.
- **`pose_track_json` (важно):** `serializePoseTrack` прореживает кадры до **≤720 точек**
  (`maxPoints = 720`, stride `ceil(frames/720)`), округляет `t`, `barX/barY` и углы до 0.1 и
  увеличивает stride, пока `JSON.stringify(...).length > 96_000` (`maxChars = 96_000`). Лимит
  считается в символах JS-строки (числовой ASCII-JSON ≈ 96 КБ); тест `review-fixes.test.ts`
  проверяет `pose_track_json.length <= 96_000` и `<= 720` точек на 5000 кадрах.
- **Golden Reference:** `setGoldenReference` выставляет `is_golden_reference = 1` ровно одной сессии
  и пишет `{sessionId, setAt}`; `getGoldenReference` сверяет сессию и падает обратно на флаг сессии;
  `clearGoldenReference` сбрасывает и ключ, и флаги; `deleteSession` чистит сессию, повторы, дневник
  и Golden Reference.
- **Дневник:** `BiomechDiaryEntry` (`id: diary_<sessionId>`, `grade` по порогам 90/80/65, `meanMcv`,
  `velocityLossPct`, `barDriftMaxCm`, `golden`, `verdict`); запись заменяется по `sessionId`.
- **Closed-Loop агрегаты:** `computeWeeklyBundleTonnage`, `computeVbtAutoregulation`,
  `buildLoopSummary`, `compareSessions`; контракт для планировщика — в `closed-loop.ts`
  (`buildClosedLoopContract`, payload `pri`/`volume` через planner-bridge, в UI-тесте —
  `he_planner_apply`).
- **Backup/restore:** `exportBiomechBackup()` → JSON `{ schemaVersion, exportedAt, anthropometry,
sessions, reps, diary, golden, exerciseConfigs }`. `importBiomechBackup(json)`:
  - отклоняет не-объект/массив, `schemaVersion` из будущего (> 2), отсутствие известных полей;
  - валидирует форму каждой записи (антропометрия: строковый `user_id`, конечные `height_cm`/
    `body_weight_kg`; сессия: `id`, `exercise_id`, `created_at`, строковый `pose_track_json`;
    повторы: `id`, `session_id`; дневник: `id`, `sessionId`; golden: `sessionId`; конфиги: `id`,
    `slug`, `json_payload`);
  - пишет атомарно: снимает снимки всех затрагиваемых ключей и откатывает их при первом сбое
    записи, возвращая `false`. При успехе — `true`.
  - В бэкап **не входят** `he_biomech_sync_settings_v1`, `he_biomech_closed_loop_v1` и
    `he_biomech_custom_exercises_v1` (кастомные пресеты попадают только если сохранены в таблицу
    `exerciseConfigs`).

## `sync.ts` — опциональный онлайн-слой (по умолчанию выключен)

- `DEFAULT_SYNC_SETTINGS`: `enabled: false`, `videoBackupEnabled: false`, `wifiOnlyVideo: true`,
  `manifestUrl: '/api/v1/biomechanics/manifest.json'`, `apiBaseUrl: '/api/v1/biomechanics'`.
  Транспорт создаётся лениво и только при `enabled` и онлайне; при выключенном тумблере/офлайне
  сетевые методы возвращают `{ ok: false, skipped: 'disabled' | 'offline' }` без исключений.
- **SHA-256:** `sha256Hex`/`verifySha256` — собственная синхронная реализация (без зависимостей);
  тест-вектор `sha256Hex('abc') === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'`.
- **OTA-манифест:** `validateOtaManifest` требует `version >= 1`; у каждого `exercises[i]` —
  `slug`, `url`, `sha256` (64 hex). `applyOtaExercises`: скачать → `verifySha256` → JSON →
  `validateExerciseConfig` → пропустить, если сохранённая/указанная версия не ниже → накопить
  `staged` → атомарно записать в `exerciseConfigs`; при сбое записи (квота/хранилище) таблица
  откатывается к прежнему raw, `applied = []`, записи попадают в `failed`. Ошибки HTTP/SHA/валидации
  не применяются.
- **Отправка метаданных:** `pushPendingReports` берёт сессии со `sync_status !== 'SYNCED'`, шлёт
  JSON метаданных (без видео) `video_uploaded: false`; при `videoBackupEnabled` ставит только маркер
  `video_backup_requested: true` (передача файла — отдельным потоком). Лимит **30 КБ = 30×1024 =
  30 720 байт UTF-8** (`TextEncoder`, кириллица = 2 байта); превышение → `skippedTooLarge`, сессия
  не отправляется и статус не меняется. Успех → `SYNCED`, ошибка/HTTP не-ok → `PENDING_SYNC`.
  Офлайн → `skippedOffline`; `syncAll()` возвращает статус без сети.
- **Приватность:** исходное видео по умолчанию не выгружается; синхронизируются только лёгкие
  JSON-метаданные сессии (`SYNC_EXPORT_NOTE`: «≤30 КБ»). Бэкап видео — только при явном согласии.

## `export.ts` — CSV/JSON/SVG/PDF/PNG/burn-in и APK-share

- **JSON:** `buildAnalysisTelemetryJson(result)` — `schema: 'biomechanics.telemetry.v1'`, метаданные
  (`frameTimestampsMode`, `calibration`, `planeView`, `cameraAzimuthDeg`, `detectedSide`, длительность,
  fps), `score`, `defects`, `verdict`, `vbt` (повторы, MCV/PCV, VL, 1ПМ, RIR, работа), `bilateral`,
  `cop`, `occlusion`, `warnings`, `frames` (`telemetryRows`).
- **CSV:** `buildTelemetryCsv(result)` → `telemetryRowsToCsv(result.telemetryRows)`.
- **Сводка:** `buildSummaryFromAnalysis(result, exercise, disciplineLabel)` — оценка, компоненты,
  вердикт, VBT, дефекты, топ-8 пучков Heatmap, `generatedAt`.
- **SVG:** `buildReportSvg(summary)` — автономная тёмная инфографика 800×480 (радар 5 компонентов,
  Heatmap-бары, вердикт, дефекты, подпись Offline); текст экранируется.
- **PNG:** `svgToPngDataUrl(svg, 800, 480)` — через canvas в браузере; в Node/jsdom без canvas
  возвращает `null` (честный fallback); PNG кадра — в `BiomechanicsVideoPanel`.
- **PDF:** `buildBiomechanicsPdf(summary, jpegBytes?)` — собственный векторный PDF 1.4 без библиотек:
  Helvetica/WinAnsi, кириллица транслитерируется (`transliterate`, неподдерживаемые символы → `?`),
  радар/Heatmap/строки/дефекты; JPEG встраивается как XObject `DCTDecode` с реальными `Width/Height`
  из SOF-маркера (`parseJpegInfo`) и вписывается в бокс 280×210 с сохранением пропорций.
- **Burn-in:** `preferredVideoMime()` перебирает `video/mp4;codecs=avc1...` → `video/mp4` →
  `video/webm;codecs=vp9/opus` → `vp8` → `video/webm`; `recordBurnInVideo(canvas, drawFrame, opts)` —
  `canvas.captureStream(fps)` + `MediaRecorder`, рисует кадры через rAF (или таймер), останавливает
  только собственные видеодорожки canvas (внешние `audioTracks` не трогает), чистит rAF/таймер;
  если `MediaRecorder`/`captureStream` недоступны — возвращает `null`. `drawTelemetryOverlay` рисует
  HUD (PTS, скорость, углы, L4–L5, shear, PFJ, мощность) на кадре.
  В видео-студии (`BiomechanicsVideoPanel`) используется `recordBurnInCanvas` (скрытый canvas 960×540,
  30 FPS, гибрид rAF+interval, MIME mp4→webm с проверкой blob, `AbortController`/отмена при `active=false`
  и unmount, без `MediaRecorder` — честное сообщение без подмены файла); кадр — `<video>` по `currentTime`
  или синтетическая сцена + `drawPoseOverlay` (чёткие двухслойные линии/капсулы углов, `uiScale`).
  Гонка двух burn-in запусков: UI (`exportMsg`/`burning`) и refs обновляет только актуальный `ctrl`
  (`isCurrent = () => burnAbortRef.current === ctrl`), поздний share старого запуска не перетирает новый;
  при `active=false` незавершённый анализ файла/второй проекции и burn-in отменяются, objectURL видео
  сохраняются для возврата во вкладку.
  QA: fake-camera Chrome 960×540, burn-in синтетика `video/webm` ~540 КБ / 4.2 с; реальная Android-камера не проверялась.
- **«До/После»:** `buildSideBySideCompare` — оценка/MCV/дрейф/вес и дельты, пометка о DTW-выравнивании.
- **Экспорт результата «Поз» (в панели `BiomechanicsPosesPanel.tsx`, без сети и без записи в store; итерация 7 + полировка P3):** карточка `bp-export` с
  кнопками `bp-export-json` / `bp-export-csv` (disabled без результата). Фиксированные имена
  `biomech-pose-result.json` / `biomech-pose-result.csv` (без `Date.now`), MIME `application/json;charset=utf-8` /
  `text/csv;charset=utf-8`. Ветка native (`isNativeApp()`): `saveTextFileApk(filename, text, mime)`
  (Filesystem Documents + системный Share; успех `'saved' | 'shared' | 'copied'` → статус «Файл … передан/
  сохранён (APK), без сети», иначе/исключение → честная ошибка, без падения). Ветка web: `Blob` +
  `URL.createObjectURL` + `<a download>` (+ `rel="noopener"`, ссылка удаляется из DOM), `revokeObjectURL`
  **отложен** через `setTimeout(..., 0)` (не синхронно, чтобы WebView успел забрать Blob), статус «Скачивание …
  начато локально»; ошибки Blob/object URL (`Blob`/`URL.createObjectURL`/`document` недоступны) → честный статус,
  без падения.
  JSON: `poseId`, `poseLabelRu`, `personFound`, `visibilityOk`, `verdict`, `headlineRu`, `summaryRu`, `angles`,
  `symmetry`, `criteria`, `warningsRu`, `tipsRu`, `sourceNoteRu`, `disclaimerRu`, `disclaimerSubRu`.
  CSV: BOM `\uFEFF`, RFC-4180-экранирование (кавычки/запятые/переносы), кириллица, разделитель строк CRLF,
  завершающий `\r\n`; строки включают позу, вердикт, углы, симметрию, критерии/предупреждения, источник и дисклеймеры.
  Тесты (`biomechanics-poses-panel.test.tsx`): native JSON/CSV — имя/MIME/кириллица/BOM/CRLF, отказ и исключение
  `saveTextFileApk`; web — отложенный revoke (не синхронно), BOM/RFC-4180, ошибка `createObjectURL`.
- **APK-share:** `shareBiomechFile(filename, content, mime)` → `saveTextFileApk`/`saveBlobApk` из
  `src/core/apk-share.ts`: на native — Filesystem Documents + Share, на web — скачивание; успех только
  при `'saved' | 'shared'` для blob и `'saved' | 'shared' | 'copied'` для текста; исключений наружу
  не бросает (при ошибке `false`). `saveTextFileApk` добавляет UTF-8 BOM, кроме `.json`/`.ics`
  (идемпотентно снимает существующий BOM) — CSV корректно открывается в Excel.

## `glb.ts` — валидатор GLB и манифеста

- `readGlbSummary`, `readGlbJson`, `isGlbBytes`, `validateGlbBufferLayout`, `validateAnatomyGlb`,
  `validateRigManifest`, `importUserGlb` — без сторонних зависимостей (свой разбор чанков/JSON/BIN).
- `validateAnatomyGlb`: glTF 2.0; `skinCount ≥ 1`, `jointCount ≥ 14` (фактически 35); `JOINTS_0/WEIGHTS_0`;
  PBR ≥ 1 и normal maps ≥ 1; встроенные текстуры ≥ 1; `primitiveNames` пуст (`PRIMITIVE_RE`:
  sphere/cylinder/capsule/box/cube/cone/plane/oval/ellipsoid/primitive/icosphere...); все
  `bufferView` в границах BIN, все `accessors` помещаются в свой `bufferView` с учётом
  `componentType`/`type`/`byteStride`; размер ≤ `manifest.budget.maxModelBytes` (по умолчанию
  35×1024×1024 байт); все `muscleBundles` из манифеста найдены; все кости рига присутствуют.
- `validateRigManifest`: ≥14 костей, уникальные имена, `mpFrom/mpTo` в `0..32`, родитель существует,
  `rig.root` присутствует; ≥20 пучков (сейчас 107), уникальные `bundleId`/`mesh`, слой
  `SUPERFICIAL|DEEP`; `mediapipeMapping` ≥33 ключей.
- `importUserGlb` возвращает `importable: valid && summary.validContainer`.
- Манифест и ассеты генерируются `scripts/build-biomechanics-assets.mjs`; бюджет в манифесте:
  `maxModelBytes: 35 МБ`, `maxRuntimeMemMB: 400`. Руками `.glb`/манифест не редактируем.

## Правила (чек-лист)

1. **Валидация до записи:** проверяй форму записей/манифеста/конфига (`validateExerciseConfig`
   перед OTA, `validateOtaManifest`, проверки `importBiomechBackup`) и отклоняй целиком, а не частично.
2. **Атомарность:** любая запись в несколько ключей/таблиц — со снимком предыдущих значений и
   откатом при квоте/исключении (`saveAnalysisSession`, `importBiomechBackup`, `applyOtaExercises`).
3. **Offline-First:** сеть не инициализируется при `enabled: false` или офлайне; все методы синка
   возвращают graceful-результат; ядро и экспорт работают без сети.
4. **Приватность:** видео не отправляется по умолчанию; только метаданные ≤30 720 байт UTF-8;
   `videoBackupEnabled` по умолчанию `false`.
5. **Квоты:** длинные треки прореживаются (`pose_track_json` ≤720 точек / ≤96 000 символов);
   при переполнении localStorage — откат и понятная ошибка/`false`, UI не должен падать.
6. **Честные fallback-и:** `recordBurnInVideo`/`svgToPngDataUrl`/`shareBiomechFile` возвращают
   `null`/`false` при неподдерживаемой платформе, не имитируют успех.
7. **Совместимость:** не ломать `STORE_KEYS` и `BIOMECH_SCHEMA_VERSION` без миграции; будущая
   версия схемы в бэкапе отклоняется.

## Ссылки и проверки

- Документы: `docs/biomechanics-execution-report.md` (§ «Хранилище/сеть/экспорт», риски),
  `docs/biomechanics_integration_plan.md` (§4, §6), `biomechanics-motion-sim`,
  `body-map/references/3d-anatomy-rig.md` (GLB-контракт), `testing-workflow` (jsdom/локальное
  хранилище).
- Ключевые тесты: `engine.test.ts` (store/closed-loop/sync/export/GLB), `extras.test.ts`
  (Closed-Loop contract), `review-fixes.test.ts` (P2: pose_track_json, backup validation, 30 КБ UTF-8,
  OTA-откат, JPEG-размеры, GLB buffer layout), `biomechanics-lab-hub.test.tsx` (экспорт CSV/PDF,
  сохранение в дневник), `biomechanics-poses-panel.test.tsx` (50: экспорт JSON/CSV —
  `bp-export-json`/`bp-export-csv`, фиксированные имена `biomech-pose-result.json/.csv`, JSON-поля,
  CSV BOM/RFC-4180/кириллица/CRLF, native APK `saveTextFileApk` (имя/MIME/кириллица/BOM/CRLF, отказ/исключение),
  web — отложенный `revokeObjectURL` через `setTimeout(..., 0)` + ошибка `createObjectURL`, подсказки ракурсов).
  - Итерации 13–14: `buildAnalysisTelemetryJson` включает `fullBodyMetrics` (`CvFullBodySummary`: `frames`, `meanAbs`, `maxAbs`, `noteRu`),
    а `CvTelemetryRow` несёт 6 покадровых полей `fullbody_*_deg` (number | null) — CSV-заголовок/строки: 15 прежних колонок + 6 в хвосте
    (null → пустая ячейка), JSON `frames: telemetryRows` — те же поля; объективные метрики полного тела без порогов и вердикта.
    Набор `test:biomechanics` — 34 файла / 698 тестов (движок 17/383 + UI 17/315; итерация 17 — `cv-rep-analysis` 12, `hmr-retarget` 18, `rom-reference` 23, `full-body` 54, `biomechanics-motion-sim` 40, `biomechanics-i18n` 18, `biomechanics-video-studio` 40; история итерации 16 — `hmr-retarget` 14, `biomechanics-labhub-en` 20, `biomechanics-muscle-source` 8, `biomechanics-video-whatif-en` 6, `rom-reference` 22, `biomechanics-live-anatomy` 15, `biomechanics-motion-sim` 37, `biomechanics-video-studio` 34).
    Экспорт/хранение итерации 17: `export.ts`, `store.ts` не менялись; новые поля `identification`/`repAnalysis`/`hipXCm`/`hipYCm` — аддитивные в `CvAnalysisResult`/`CvTelemetryFrame`; экспортные отчёты CSV/JSON/SVG/PDF/PNG остаются RU (EN-остаток); JSON-экспорт What-If `biomechanics.whatif.v1` не менялся.

```bash
npm run type-check
npm run test:biomechanics          # 34 файла / 698 тестов (движок 17/383 + UI 17/315)
npm run test:biomechanics:coverage # итерация 17: движок 89.04% (замер до WS-D: 15/331 и 32/606) statements/lines; полный набор 87.78% (branches/functions <85%)
npm run verify:biomechanics        # Rust CLI tools/he-verify: 67 prod-файлов + HQ-валидация + HMR (GLB 128/133, каталог 147/41, атрибуция, buf ≥20 + JSON-чанк 0x4E4F534A)
npm run build:biomechanics-assets
npx prettier --check <изменённые файлы>
git diff --check
```

Ограничения: серверных эндпоинтов `/api/v1/biomechanics/*` в репозитории нет (синк проверяется с
mock-транспортом и по умолчанию выключен); `importBiomechBackup` не включает sync-настройки и
кастомные пресеты вне таблицы `exerciseConfigs`; `pose_track_json` ограничен символами строки, а не
байтами `Blob`.

## Итерация 18 (29.12.2026)

- `export.ts`: `buildSummaryFromAnalysis(result, exercise, discipline, locale='ru')` и `buildReportSvg(summary, locale='ru')` — EN title `Biomechanics analysis · <name_en>`, EN-подписи/единицы; RU-дефолт байт-в-байт (тест default = явный `ru`); PDF-транслитерация расширена (`°`→` deg`, `±`, `−`, `→`, `²`, `³`, кавычки, `…`).
- `biomechanics-export-en.ts` (новый): `localizeCvResultForExport` для JSON-телеметрии (RU → тот же объект, EN без кириллицы; partial-guards).
- LabHub EN-экспорт (профиль SVG/PDF, `diaryExerciseName`), «Позы» EN JSON/CSV (`section,parameter,value`, `passed/failed`, BOM+CRLF); QA подтвердил EN JSON/SVG `cyr:false`, RU — кириллицу.
- **Счётчики/проверки итерации 18:** `test:biomechanics` — **34 файла / 698 тестов** (движок 17/383 + UI 17/315), `npm run type-check` — exit 0, `verify:biomechanics` — **67 prod-файлов** (без изменений), `verify:apk-design` — OK, `test:biomechanics:coverage` — Statements/Lines **90.29%** (51533/57073), Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0 (функции ≥85%; branches <85% честно, без `v8 ignore`); build clean worktree — `✓ built in 1m 46s` промежуточная и финальная `✓ built in 11m 42s` при загруженной машине (PWA 393 entries / 98316.35 KiB); Chrome-QA RU/EN 390×844/1440×900 — `QA_ISSUES=0` (см. `docs/biomechanics-execution-report.md` §2).
