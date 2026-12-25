# ТА/стронгмен планировщик — долгосрочный горизонт W27 (26.12.2026)

> Закрытие долгосрочного горизонта из `docs/TA-SM-PLANNER-TOP-DEVELOPMENT-PLAN-2026-12-25.md`:
> видео для **всех 121 упражнений**, фильтры инвентаря/здоровья, быстрое продолжение сохранённого плана.

## Что сделано

### 1. Видео для всех 121 упражнения ТА/стронга (второй проход, 26.12.2026)

- **Итог покрытия: 121/121 упражнений имеют локальный MP4 + постер** (вместо 27 видео + 127 статичных WebP):
  - **28 упражнений — `namnq`**: реальные видео CC0-1.0 `namnq/workout-free-videos` v2.2.0 (27 уникальных
    MP4 1280×720, без водяных знаков; `deadlift_max` переиспользует `deadlifts`);
  - **93 упражнения — `motion`**: локальная видео-анимация из кадров LibreFit (90 клипов по 2 кадрам —
    3.3 с цикл: плавный зум 1.00→1.04 + слайд-переход «старт → финиш → старт»; 3 клипа по 1 кадру
    `Suitcase_Carry` — 4.0 с зум туда-обратно). 720×476 для стандартных кадров (81 клип); 12 клипов
    сохраняют пропорции источника: `box_jump`, `split_squat` 318×476; `landmine_press_standing` 314×476;
    `dead_hang`, `hanging_leg_raise`, `toes_to_bar`, `scapular_pullup` 852×476; `kettlebell_swing`,
    `renegade_row` 710×476; `husafell_carry`, `overhead_carry`, `shield_carry` 714×476. 93 клипа = 6.45 MiB
    (30 fps, H.264 CRF 26, faststart, без звука). Сборка — `scripts/render-exercise-videos.mjs` (ffmpeg +
    ffprobe; `--force/--only/--posters/--dry-run`, атомарная запись, метка версии рендера в MP4).
- **Wikimedia Commons отклонён:** у файла `Barbell back squat exercise demonstration.webm` (Your Move)
  активный deletion request (ноябрь 2026: нет подтверждения CC-лицензии на первоисточнике) — по правилу
  «неясные права → не добавляем» не включён; `squat` закрыт motion-анимацией по кадрам `Barbell_Squat`.
- **Хранение (источник правды):** `assets-src/exercise-media/` — `namnq/*.mp4` (27), `motion/<id>.mp4` (93),
  `posters/<id>.webp` (28 — кадр видео для namnq), `librefit/<Ref>/<i>.webp` (127 = 64×`0.webp` + 63×`1.webp`;
  `0.webp` постеры в бандле, `1.webp` остаётся в репо вне бандла для пересборки), `manifest.json` v2
  (275 ассетов: bytes, sha256, bundle, license, attribution, width/height, durationSec, sourceUrl),
  `SHA256SUMS`. `public/exercise-media/` (в `.gitignore`) генерируется `scripts/sync-exercise-media.mjs`
  (`--from-repo` копирует только `bundle=true`, чистит устаревшее, не следует симлинкам; `--check`
  проверяет map, sha256/bytes, сигнатуры MP4 `ftyp`/WebP `RIFF/WEBP`, аспект и длительность motion
  относительно кадров LibreFit, сирот, дубликаты SHA256SUMS, 0 URL и синхронность TS-данных;
  `--pull-upstream` — только namnq/librefit с таймаутом и лимитом размера).
- **Генератор/восстановление:** `scripts/build-exercise-media-data.mjs` пишет `SHA256SUMS` и три TS-файла из
  `manifest.json` (`--check` — сверка без записи; `--refresh` — пересчёт bytes/sha256/width/height/
  durationSec по файлам через ffprobe и затем перезапись). `render-exercise-videos.mjs --posters`
  пересобирает постеры namnq. Внешних URL в TS-данных нет.
- **Бандл:** 212 файлов = 120 уникальных видео (27 namnq-файлов + 93 motion) + 92 постера (28 posters +
  64 librefit `0.webp`); **20.54 MiB** (было 154 файла / 14.75 MiB: +5.8 MiB). Всего в `assets-src` — 275
  файлов, 21.57 MiB.
- **TS-данные:** `src/data/exercise-media-map.ts` (121 запись: kind/ref/video/poster/frames/variant/
  note/noteEn; 58 variant-пояснений RU+EN), `exercise-media-manifest.ts` (275 записей),
  `exercise-media-bundle.ts` (212 путей, 120 видео, 92 постера).
- **UI (`ExerciseMedia.tsx`):** одно `<video>` на упражнение с `poster`, `muted/loop/playsInline/controls`,
  `preload="metadata"`, `width/height` и аспектом из метаданных; ленивое монтирование через
  `IntersectionObserver`; `prefers-reduced-motion` отключает автозапуск; fallback при ошибке привязан к
  id упражнения (переключение сбрасывает), `<video key={exerciseId}>`; `aria-label` различает
  «Видео-демонстрация» (namnq) и «Видео-анимация (не съёмка выполнения)» (motion). Подписи:
  - namnq: «Видео-демонстрация · namnq/workout-free-videos v2.2.0 (CC0-1.0, AI-генерация, без водяных
    знаков) [· базовая демонстрация: <note>] · не эталон техники»;
  - motion: «Видео-анимация по 2 кадрам (старт → финиш), не съёмка выполнения» / «по 1 кадру (зум)» +
    атрибуция LibreFit + скрипт сборки + variant-note (RU/EN) + «не эталон техники».
  - Встроено в карточку библиотеки (`StrengthExerciseLibraryScreen`), изображения-кадры из UI убраны.
- **Лицензии/атрибуция:** namnq — CC0-1.0 (AI-генерация, отревьюено автором); LibreFit — README-декларация
  (AI-изображения, «provided without restriction / as is»; код/бренд не копировались); motion — производное
  от LibreFit, собрано локально.
- **Поиск источников (26.12.2026):** проверены GitHub (namnq, wger, exercises-dataset/Gymvisual,
  RepDB, MoveKit/exercisedb-pro, opengym3d, stick-motion), HuggingFace (webbrain-one/gym-exercises —
  proprietary; Mayank022 — без лицензии; QEVD — research), Wikimedia Commons (категория
  «Videos of people demonstrating strength training exercises», 31 файл), Internet Archive, wger (178
  видео CC-BY-SA 4.0: нет ТА/стронга, отдача ~20 КБ/мин — не подключён). Gymvisual/ExerciseDB/MoveKit —
  платные/проприетарные; серия FitnessScape на Commons — впечатанные плашки; Your Move (back squat) —
  открытый deletion request. Реального свободного видео для олимпийских вариаций и стронгмен-снарядов
  (блоки/дефицит/пауза/камень/мешок/бочка/йок/сани/рама/щит/хусафелл и т.п.) в открытых источниках нет →
  закрыто motion-анимацией по проверенным кадрам LibreFit с честной подписью (решение пользователя
  «смонтируй сам видео»).

### 2. Фильтры библиотеки
инвентарь (штанга/гантели/гиря/блок/тренажёр/эспандер/вес тела/стронг-снаряд/прочее), здоровье по
существующей карте `isMobilityRestricted` (колено/плечо/поясница/бедро/запястье) и «без осевой нагрузки»
(`isAxialLoadExerciseSS`) — с подписью «ориентир, не диагноз».

### 3. Продолжить сохранённый план
на шаге «Параметры» при сохранённом плане показывается карточка `plan-continue-card` с кнопкой
`continue-plan` (≥44px, aria-label) → открывает шаг «План» (недели).

### 4. Скрипты/сборка/CI
`package.json`: `sync:exercise-media`, `check:exercise-media`, `render:exercise-videos`; `build`/
`vercel-build` запускают `sync:exercise-media`. CI TA/Strong-список дополнен тестами
`exercise-media-manifest`, `ss-exercise-media-ui-2026-12-26`, `ss-plan-continue-2026-12-26`.

## Проверки

- `node scripts/build-exercise-media-data.mjs --check` → `OK: SHA256SUMS + 3 TS-файла соответствуют
  manifest.json (275 ассетов, 121 упражнений)`.
- `node scripts/sync-exercise-media.mjs --check` → `OK: 121 упражнений (namnq 28 / motion 93), видео 120
  уник., бандл 212 файлов 20.54 MiB, всего 275 ассетов 21.57 MiB, внешних URL в UI-данных 0, TS/SHA синхронны`.
- `node scripts/sync-exercise-media.mjs --from-repo` → `бандл 212 файлов … 20.54 MiB → public/exercise-media`.
- `node scripts/sync-exercise-media.mjs --pull-upstream` → `докачано 0, уже на месте 275, ошибок 0`.
- `node scripts/render-exercise-videos.mjs --ffmpeg <ffmpeg> --ffprobe <ffprobe> --force` → `целей 93 …
  собрано 93, ошибок 0, 6.45 MiB → assets-src/exercise-media`; длительность 2-кадровых 3.30 с, 1-кадровых
  4.00 с; аспекты 12 нестандартных клипов (318/314/852/710/714×476) совпадают с кадрами LibreFit.
- `npx vitest run` (6 файлов: media-manifest, media-ui, library engine/UI, plan-continue, w23-two-paths) →
  **40 passed**.
- `npm run type-check` (`tsgo --noEmit`) → без ошибок (EXIT=0).
- `npm run verify:apk-design` → OK.
- `node e2e/ta-planner-smoke.mjs` → `OK (vite dev): TA plan flow … 0 page/React errors` (проверки видео
  motion `yoke_walk`/`squat`, namnq `back_squat`, MP4 `ftyp`/content-type, постер WebP, подписи,
  muted/loop/playsInline).
- Визуальный QA 390×844 и 1280×900 (Playwright, скриншоты в `%TEMP%`): карточки видео отображаются,
  горизонтального overflow нет (root scrollWidth == clientWidth), pageerror 0.

## Остаточное / риски

- `motion`-клипы — анимация по кадрам LibreFit (не съёмка выполнения) и AI-изображения: подпись в UI
  обязательна; для реальной съёмки олимпийских вариаций/стронгмена нужен лицензированный видеоконтент.
- Бандл вырос до 20.54 MiB (+5.8 MiB к волне 27); полный `npm run build`/APK-замер не выполнялся в этом
  проходе (проверено `--check`, `type-check`, целевые тесты, e2e, визуальный QA).
- `public/exercise-media` в `.gitignore` — в git только `assets-src` + скрипты + TS-данные.
