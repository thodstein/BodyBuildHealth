# ТА/стронгмен планировщик — долгосрочный горизонт W27 (26.12.2026)

> Закрытие долгосрочного горизонта из `docs/TA-SM-PLANNER-TOP-DEVELOPMENT-PLAN-2026-12-25.md`:
> видео для **всех 121 упражнений**, фильтры инвентаря/здоровья, быстрое продолжение сохранённого плана.
> Второй проход (26.12.2026, вечер): по решению пользователя «личное приложение — лицензия не обязательна»
> подключены 3D-анимации MoveKit и © Gym visual, число motion-заглушек сокращено 93 → 28.

## Что сделано

### 1. Видео/анимация для всех 121 упражнения ТА/стронга

- **Покрытие 121/121 (локальный MP4 + постер):**
  - **28 упражнений — `namnq`**: CC0-1.0 AI-синтетические видео-демо `namnq/workout-free-videos` v2.2.0
    (27 уникальных MP4 1280×720, отревьюено автором, без watermark);
  - **61 упражнение — `movekit`**: 42 уникальные 3D-анимации MoveKit (`previews.movekit.com`, 480p:
    866/854/864×480, 30 fps, 2–10 с, водяной знак MoveKit.com сохранён) — олимпийские движения и вариации:
    `barbell-snatch`, `barbell-clean-and-jerk`, `hang-clean`, `hang-snatch`, `power-clean`, `push-jerk`,
    `split-jerk`, `barbell-power-snatch`, `barbell-muscle-snatch`, `snatch-pull`, `snatch-grip-deadlift`,
    `snatch-grip-high-pull`, `barbell-squat`, `front-squat`, `barbell-romanian-deadlift`, `sumo-deadlift`,
    `deficit-deadlift`, `seated-barbell-military-press`, `behind-the-neck-press`, `dead-hang`,
    `hanging-leg-raise`, `scapular-pull-up`, `box-jump`, `kettlebell-swing`, `single-arm-landmine-press`,
    `plate-pinch`, `front-plank`, `sled-push`, `sled-pull`, `zercher-squat`, `barbell-split-squat`,
    `bear-crawl`, `cable-seated-single-arm-row`, переноски (farmer/suitcase/overhead/trap-bar) и др.;
  - **4 упражнения — `gymvisual`**: 3D-анимации © Gym visual (180×180, MP4-зеркало
    `HayeMonie/exercises-assets` по данным `hasaneyldrm/exercises-dataset`): `overhead_squat_v2` (0069),
    `pin_press` (1751), `rope_climb` (0680), `tire_flip` (2459);
  - **28 упражнений — `motion`**: локальные видео-анимации по 2 кадрам LibreFit (720×476, 3.3 с) — то, чего
    нет в MoveKit/Gym visual: стронгмен-снаряды (`atlas_stone_*`, `stone_lift`, `natural_stone_shoulder`,
    `keg_*`, `sandbag_*`, `log_press`, `conan_wheel`, `circus_db_*`, `car_deadlift_*`, `yoke_walk`,
    `truck_pull`), `block_clean`/`block_snatch`/`low_block_clean`, `clean_pull`/`pause_pull`, `jerk_dip`,
    `snatch_balance`, `band_pull_apart_overhead`.
- **Хранение (источник правды):** `assets-src/exercise-media/` — `namnq/*.mp4` (27), `movekit/*.mp4` +
  `*.webp` (42+42), `gymvisual/*.mp4` + `*.webp` (4+4), `motion/*.mp4` (28), `posters/*.webp` (28 —
  namnq), `librefit/<Ref>/*.webp` (32 = 16×`0.webp` + 16×`1.webp`, `1.webp` вне бандла), `manifest.json`
  (207 ассетов; `version: 2`, kind `namnq|movekit|gymvisual|motion`) и `SHA256SUMS`.
  `public/exercise-media/` (в `.gitignore`) генерируется `scripts/sync-exercise-media.mjs`;
  `scripts/build-exercise-media-data.mjs` пишет `SHA256SUMS` + 3 TS-файла из манифеста (`--check`/`--refresh`).
- **Бандл:** 191 файл = 101 уникальное видео (27 namnq + 42 movekit + 4 gymvisual + 28 motion) + 90 постеров;
  **22.20 MiB** (прошлый коммит: 212 файлов, 20.54 MiB; +1.66 MiB). Всего в `assets-src` — 207 файлов,
  22.37 MiB.
- **TS-данные (без внешних URL):** `exercise-media-map.ts` (121 запись; 57 variant-пояснений RU+EN),
  `exercise-media-manifest.ts` (207 записей), `exercise-media-bundle.ts` (191 путь, 101 видео, 90 постеров).
- **UI (`ExerciseMedia.tsx`):** одно `<video>` на упражнение с постером, ленивым монтажом
  (`IntersectionObserver`), `prefers-reduced-motion`, fallback по id упражнения, `aria-label` по типу:
  «Видео-демонстрация» (namnq), «3D-анимация упражнения» (movekit/gymvisual), «Видео-анимация (не съёмка
  выполнения)» (motion). Подписи указывают источник, водяной знак MoveKit.com, AI-синтетику namnq и
  «не эталон техники».
- **Поиск источников (26.12.2026):** MoveKit (`movekit/exercise-database`, 711 упражнений, preview-URL;
  скачивание chunked HTTP Range), Gymvisual (MP4-зеркало `HayeMonie`), Wikimedia Commons (Your Move —
  deletion request; Evd-pesas 320×240 2009 — низкое качество), wger (CDN ~0.5 КБ/с), YouTube (SSL
  handshake timeout), HF `webbrain-one` (нет имён), `exercisedb-pro`/Workout-Motions (платно).
  Решение пользователя: личное приложение, лицензия не обязательна; watermark MoveKit сохранён,
  атрибуция Gymvisual/MoveKit в манифесте и подписи.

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
  manifest.json (207 ассетов, 121 упражнений)`.
- `node scripts/sync-exercise-media.mjs --check` → `OK: 121 упражнений (namnq 28 / movekit 61 / motion 28 /
  gymvisual 4), видео 101 уник., бандл 191 файлов 22.20 MiB, всего 207 ассетов 22.37 MiB, внешних URL в
  UI-данных 0, TS/SHA синхронны`.
- `node scripts/sync-exercise-media.mjs --from-repo` → `бандл 191 файлов … 22.20 MiB → public/exercise-media`.
- `npx vitest run` (6 файлов: media-manifest, media-ui, library engine/UI, plan-continue, w23-two-paths) →
  **41 passed**.
- `npm run type-check` (`tsgo --noEmit`) → без ошибок.
- `npm run verify:apk-design` → OK.
- `node e2e/ta-planner-smoke.mjs` → `OK (vite dev): TA plan flow … 0 page/React errors` (motion `yoke_walk`,
  namnq `back_squat`, movekit `squat`, gymvisual `pin_press`, MP4 `ftyp`/content-type, постер WebP, подписи,
  muted/loop/playsInline, overflow 390×844).

## Остаточное / риски

- `movekit` — 3D-анимация 480p с водяным знаком MoveKit.com (сохранён); `gymvisual` — 180×180;
  `namnq` — AI-синтетические демо (CC0); `motion` (28 упражнений) — анимация по 2 кадрам LibreFit
  (AI-изображения), не съёмка выполнения. Подпись «не эталон техники» и раскрытие типа — в UI.
- Лицензии: namnq CC0; MoveKit и © Gym visual используются в личном приложении без оформления прав
  (решение пользователя 26.12.2026), watermark не удалялся, атрибуция сохранена.
- Бандл 22.20 MiB (+1.66 MiB к прошлому коммиту); полный `npm run build`/APK-замер не выполнялся.
- `public/exercise-media` в `.gitignore` — в git только `assets-src` + скрипты + TS-данные.
