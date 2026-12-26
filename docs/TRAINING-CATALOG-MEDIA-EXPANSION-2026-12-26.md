# Основной каталог тренировок — расширение проверенного медиа-пака (26.12.2026, 13:00)

**Связь:** `docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md` (P1-1/P1-2/P1-3),
`docs/TRAINING-CATALOG-MEDIA-REPORT-2026-12-26.md` (P0-база 159 упражнений).

## Итог

- **Покрытие основного каталога (Exercise Lab / BB-план): 501 из 681 упражнения (73.6%)** с проверенным медиа
  (было 159 / 681). Остальные 180 не получили медиа **осознанно**: для них нет точного соответствия в проверенных
  источниках (другое оборудование/положение/вариант движения); они остаются на честном SVG-фолбэке
  `BbExerciseIllustration`, без «похожих» или случайных видео.
- **Состав пака:** 603 ассета, **73.05 MiB** (было 211 ассетов / 44.39 MiB):
  - **253 записи** → видео **TalkToFit 3D** (MIT, `cihataykas/talktofit-3d-exercises`, 218 уникальных клипов
    720×720 H.264, локальный рендер `ttf-render` через Three.js/headless, 27.42 МБ);
  - **140 записей** → фото-пары **LibreFit** (72 уникальных исходника, 278 WebP-файлов 560px q72, 1.62 МБ);
  - **108 записей** → видео **namnq** (CC0-1.0, 107 уникальных MP4 1280×720, 44.01 МБ; из них 2 новых:
    `bodyweight-standing-calf-raise.mp4` и переиспользовано `curtsy-lunge.mp4`).
- **Пайплайн:** `scripts/sync-exercise-catalog-media.mjs` и `scripts/build-exercise-catalog-media-data.mjs`
  расширены kind `talktofit` (валидация `talktofit/<ref>.mp4`, MIT-атрибуция, `--pull-upstream` не пытается
  перекачать локально отрендеренные клипы); `src/data/exercise-catalog-media.ts` регенерирован;
  `public/exercise-catalog-media` синхронизирован (603 файла, 73.05 MiB).
- **UI:** `ExerciseMedia.tsx` показывает `talktofit`-видео с подписью «3D-анимация · TalkToFit 3D Exercises (MIT) ·
  720×720 · не эталон техники»; `data-kind="talktofit"`; aria-label «3D-анимация: …».
- **P1-2 (UX):** `ExerciseLabCatalog.tsx` — горизонтальные чипы групп мышц (live-apply, `aria-pressed`,
  `minHeight:44`, синхронизация с PopupSelect/сбросом) + reduced-motion в `library-zone.css`.
- **P1-3 (Speediance):** `src/engines/speediance-import.engine.ts` — офлайн-парсер JSON Speediance
  (`parseSpeedianceExport` / `importSpeedianceToDiary`): силовые `WorkoutLog` + `StrengthLogEntry[]`
  (`source:'import'`, `provenanceSource:'speediance'`, `rirMissing:true` без выдуманных RIR/RPE),
  кардио/гребля `CardioLogEntry`, `unmatched`, дедупликация, `kg/lb/unknown`, без сети/`Date.now`/`Math.random`;
  25 тестов в `src/engines/__tests__/speediance-import.test.ts` (UI-кнопка импорта в дневник — не добавлялась).

## Проверка корректности маппинга

- Соответствия собраны вручную/полуавтоматически по группам (chest+shoulders, back+arms, legs, core) с правилом
  «только то же движение + то же оборудование/положение/вариант»; сомнительные пары исключены
  (например, SSB-присед, олимпийские варианты без точных клипов, «хаб-пинч» без точного ассета, машины vs
  свободные веса). Спорные пары с приемлемым совпадением помечены в `reason` при отборе.
- **TalkToFit (218 клипов):** 720×720, длительность 0.57–10 с (исходные клипы 12–120 кадров, 30 FPS,
  H.264 CRF 23, `+faststart`, без звука); все 218 постеров 480×480 WebP проверены на непустое изображение
  (не чёрные, есть яркие пиксели), размеры и `durationSec` сняты ffprobe.
- **LibreFit (278 файлов):** все WebP валидны (RIFF/WEBP), max-side 560, q72, размеры ≥180; sha256/bytes в
  манифесте; источник — `LibreFitOrg/LibreFit@d89aecaa`.
- **namnq (107 MP4):** ftyp/1280×720, sha256/bytes; источник `namnq/workout-free-videos@v2.2.0` (CC0-1.0).
- **TA/стронгмен (121 упражнение, отдельный пак):** без изменений — 183 файла / 31.49 MiB
  (`sync-exercise-media --check` OK: 91 уникальное видео: 28 namnq / 61 brick / 19 talktofit / 13 clip).

## Проверки

| Проверка | Результат |
| --- | --- |
| `node scripts/sync-exercise-catalog-media.mjs --check` | OK: 501 упражнение, бандл 603 файла, 73.05 MiB, внешних URL 0, TS/SHA синхронны |
| `node scripts/build-exercise-catalog-media-data.mjs --check` | OK: 603 ассета, 501 упражнение |
| `node scripts/sync-exercise-media.mjs --check` / `build-exercise-media-data.mjs --check` | OK (TA-пак: 121 упражнение, 183 файла, 31.49 MiB) |
| Vitest (media/UI/Speediance/каталог) | 83 теста в 7 файлах + 45 в 4 файлах — passed; отдельно `exercise-catalog-media` + `bb-exercise-media` + `speediance-import` + `exercise-lab-catalog-groups` → 45 passed |
| `npm run type-check` | exit 0 |
| `npm run verify:apk-design` | OK (`all APK design markers in place`) |
| `npx prettier --check` (изменённые исходники/тесты) | OK |
| `npm run build` | exit 0 (`✓ built in 1m 43s`, PWA 364 entries, 94981.43 KiB) |

## Осталось

- 180 упражнений каталога без медиа: нет точного соответствия в TalkToFit/LibreFit/namnq (список — в отчёте
  маппинга `%TEMP%\opencode\catalog-expand\unmatched.txt`); для них остаётся SVG-фолбэк. Для добавления видео
  нужны новые проверенные источники с точным совпадением упражнения (не «похожие» ролики).
- P1-3: UI-кнопка «Импорт из Speediance» в дневнике (движок/тесты готовы), ручное подключение к `saveWorkoutLog`.
- P2: GIF-резерв hasaneyldrm, MCP-инструменты, curated memory, полный перевод EN-инструкций.
