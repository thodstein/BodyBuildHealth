# ТА/стронгмен планировщик — долгосрочный горизонт W27 (26.12.2026)

> Закрытие долгосрочного горизонта из `docs/TA-SM-PLANNER-TOP-DEVELOPMENT-PLAN-2026-12-25.md`:
> видео для **всех 121 упражнений**, фильтры инвентаря/здоровья, быстрое продолжение сохранённого плана.
> Второй проход (26.12.2026, вечер): по решению пользователя «личное приложение — лицензия не обязательна»
> подключены 3D-анимации MoveKit и © Gym visual, число motion-заглушек сокращено 93 → 28.
> Третий проход (26.12.2026, волна Brick): 28 motion-заглушек, 4 gymvisual и большинство MoveKit заменены
> чистыми 3D-анимациями Brick 720×720 без watermark; покрытие 121/121 — уже без 2-кадровых анимаций
> (подробно: `docs/TA-MEDIA-BRICK-WAVE-2026-12-26.md`).

## Что сделано

### 1. Видео/анимация для всех 121 упражнения ТА/стронга

- **Покрытие 121/121 (локальный MP4 + постер), волна Brick:**
  - **28 упражнений — `namnq`**: CC0-1.0 AI-синтетические видео-демо `namnq/workout-free-videos` v2.2.0
    (27 уникальных MP4 1280×720, отревьюено автором, без watermark);
  - **78 упражнений — `brick`**: 50 уникальных 3D-анимаций Brick (`brickgym.app`, 720×720, 30 fps,
    0.9–7.5 с, без звука и watermark, тёмный фон/подсветка мышц) — олимпийские базы и стронгмен-снаряды:
    `atlas_stones` (`atlas_stone_load`, `atlas_stone_over_bar`, `stone_lift`, `natural_stone_shoulder`),
    `log_lift` (`log_press`), `yoke_walk`, `sandbag_load` (`sandbag_*`, `keg_*`), `tire_flip`, `rope_climb`,
    `sled_drag_harness` (`sled_drag`, `truck_pull`), `sled_push`, `trap_bar_deadlift` (`car_deadlift_*`),
    `farmers_walk` (`frame_carry`, `shield_carry`), `dumbbell_suitcase_carry` (`conan_wheel`, `husafell_carry`),
    `dumbbell_clean`/`dumbbell_one_arm_shoulder_press` (`circus_db_*`), `barbell_squat`, `barbell_front_squat`,
    `barbell_pause_squat`, `barbell_deadlift`, `barbell_romanian_deadlift`, `barbell_sumo_deadlift`,
    `barbell_deficit_deadlift`, `barbell_snatch`, `barbell_hang_snatch`, `barbell_power_snatch`,
    `barbell_snatch_balance`, `barbell_snatch_pull`, `barbell_snatch_grip_deadlift` (`snatch_deadlift`),
    `clean_pull`, `clean_deadlift`, `barbell_deadlift_high_pull`, `barbell_push_press`,
    `barbell_shoulder_press` (`ohp_seated`), `standing_barbell_press_behind_neck`, `barbell_pin_press`,
    `barbell_overhead_squat`, `landmine_linear_jammer`, `zercher_squats`, `kettlebell_swing`, `box_jump`,
    `dead_hang`, `hanging_leg_raise`, `scapular_pull_up`, `plank`, `bear_crawl`, `plate_pinch`,
    `dumbbell_farmers_hold`, `dumbbell_step_up` (`step_down`), `bulgarian_split_squat` (`split_squat`),
    `alternating_renegade_row`, `single_arm_cable_row`, `band_pull_apart` и др. Для 45 упражнений Brick-база
    честно помечена `variant: true` + `note`/`noteEn` (например, `keg_load` → `sandbag_load` — база;
    `car_deadlift_18` → `trap_bar_deadlift` — база; `truck_pull` → `sled_drag_harness` — база);
  - **15 упражнений — `movekit`**: 8 уникальных 3D-анимаций MoveKit 480p с водяным знаком MoveKit.com
    (сохранён) — только олимпийские движения, которых нет в Brick: `barbell-clean-and-jerk`, `hang-clean`,
    `power-clean`, `barbell-muscle-snatch`, `push-jerk`, `split-jerk`, `overhead-hold-with-load`,
    `machine-front-military-press` (`clean_and_jerk`, `hang_clean`, `power_clean`, `muscle_clean`,
    `pause_clean`, `muscle_snatch`, `push_jerk`, `split_jerk`, `jerk_recovery`, `pause_jerk`, `jerk_dip`,
    `block_clean`, `low_block_clean`, `overhead_carry`, `viking_press`);
  - **удалены из бандла:** 28 `motion` (LibreFit 2 кадра), 4 `gymvisual` (180×180), 34 неиспользуемых
    `movekit`-клипа и кадры `librefit/`.
- **Хранение (источник правды):** `assets-src/exercise-media/` — `namnq/*.mp4` (27), `brick/*.mp4` +
  `*.webp` (50+50), `movekit/*.mp4` + `*.webp` (8+8), `posters/*.webp` (28 — namnq), `manifest.json`
  (171 ассет; `version: 2`, kind `namnq|brick|movekit|poster`) и `SHA256SUMS`.
  `public/exercise-media/` (в `.gitignore`) генерируется `scripts/sync-exercise-media.mjs`;
  `scripts/build-exercise-media-data.mjs` пишет `SHA256SUMS` + 3 TS-файла из манифеста (`--check`/`--refresh`).
- **Бандл:** 171 файл = 85 уникальных видео (27 namnq + 50 brick + 8 movekit) + 86 постеров;
  **18.97 MiB** (было 191 файл / 22.20 MiB; −3.23 MiB). Всего в `assets-src` — 171 файл, 18.97 MiB.
- **TS-данные (без внешних URL):** `exercise-media-map.ts` (121 запись; 59 variant-пояснений RU+EN),
  `exercise-media-manifest.ts` (171 запись), `exercise-media-bundle.ts` (171 путь, 85 видео, 86 постеров).
- **UI (`ExerciseMedia.tsx`):** одно `<video>` на упражнение с постером, ленивым монтажом
  (`IntersectionObserver`), `prefers-reduced-motion`, fallback по id упражнения, `aria-label` по типу:
  «Видео-демонстрация» (namnq), «3D-анимация упражнения» (brick/movekit). Подписи указывают источник
  (Brick/MoveKit/namnq), водяной знак MoveKit.com (если есть), AI-синтетику namnq, базовую демонстрацию
  (`variant`) и «не эталон техники».
- **Поиск источников (26.12.2026):** Brick (`brickgym.app/en/exercises/<slug>/` → `/media/ex/<name>.mp4`,
  807 упражнений, 720×720, без watermark), MoveKit (`movekit/exercise-database`, 711 упражнений,
  preview-URL, chunked HTTP Range), Gymvisual (только PNG-превью, анимации платно), WorkoutMotions (CDN без
  нужных slug), Rutube/Dailymotion (шумный поиск, телевизионные логотипы/титры, 403 на HLS Dailymotion),
  Wikimedia Commons (низкое качество/удаление), wger (медленный CDN), YouTube/Pexels/Pixabay (недоступны).
  Решение пользователя: личное приложение, лицензия не обязательна; watermark MoveKit сохранён,
  атрибуция Brick/MoveKit/namnq в манифесте и подписи.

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

## Проверки (волна Brick, 26.12.2026)

- `node scripts/build-exercise-media-data.mjs --check` → `OK: SHA256SUMS + 3 TS-файла соответствуют
  manifest.json (171 ассетов, 121 упражнений)`.
- `node scripts/sync-exercise-media.mjs --check` → `OK: 121 упражнений (namnq 28 / brick 78 / movekit 15),
  видео 85 уник., бандл 171 файлов 18.97 MiB, всего 171 ассетов 18.97 MiB, внешних URL в UI-данных 0,
  TS/SHA синхронны`.
- `node scripts/sync-exercise-media.mjs --from-repo` → `бандл 171 файлов, скопировано 100, без изменений 71,
  удалено устаревших 120, 18.97 MiB → public/exercise-media`.
- `npx vitest run` (7 файлов: media-manifest, media-ui, library engine/UI, plan-continue, w23-two-paths,
  hub guard) → **46 passed** (медиа-тесты: 4 + 9).
- `npm run type-check` (`tsgo --noEmit`) → ошибок в файлах медиа-волны нет; остаются только ошибки чужого
  WIP в `src/engines/combat/combat-reminders.ts`, `combat-variants.ts`,
  `src/ui/screens/combat/cb-weight-cut-menu.tsx` (вне этой волны, файлы не трогались).
- `npm run verify:apk-design` → OK (`all APK design markers in place`).
- `node e2e/ta-planner-smoke.mjs` → `OK (vite dev): TA plan flow … 0 page/React errors` (brick `yoke_walk`,
  `squat`, `pin_press`, brick-variant `conan_wheel`, namnq `back_squat`, movekit `split_jerk`, MP4
  `ftyp`/content-type, постер WebP, подписи, muted/loop/playsInline, overflow 390×844).
- `npx prettier --check` по изменённым файлам → clean; `node scripts/build-exercise-media-data.mjs` →
  SHA256SUMS + 3 TS-файла пересобраны (171 ассет, 121 упражнение).

## Остаточное / риски

- `brick` — 50 чистых 3D-клипов 720×720 (0.9–7.5 с, без watermark); лицензия на brickgym.app не заявлена,
  используются в личном приложении (решение пользователя 26.12.2026), атрибуция «Brick — brickgym.app»
  в манифесте и подписи. Короткие клипы (`yoke_walk` 0.9 с, `sled_push`/`sled_drag_harness` 1.0 с,
  `farmers_walk`/`dumbbell_suitcase_carry` 1.3 с) быстро зациклены — как на сайте-источнике.
- `movekit` (15 упражнений, 8 уникальных клипов 480p) — только олимпийские движения, которых нет в Brick
  (`clean_and_jerk`, `hang_clean`, `power_clean`, `muscle_clean`, `pause_clean`, `muscle_snatch`, `push_jerk`,
  `split_jerk`, `jerk_recovery`, `pause_jerk`, `jerk_dip`, `block_clean`, `low_block_clean`), плюс
  `overhead_carry` и `viking_press`; watermark MoveKit.com сохранён.
- 45 brick-base-вариантов (`variant: true`, RU+EN note) для стронгмен-снарядов, которых нет в 3D-источниках:
  `keg_*` → `sandbag_load`, `car_deadlift_*` → `trap_bar_deadlift`, `conan_wheel`/`husafell_carry` →
  `dumbbell_suitcase_carry`, `truck_pull` → `sled_drag_harness`, `circus_db_*` → `dumbbell_clean` /
  `dumbbell_one_arm_shoulder_press`, `block_clean`/`low_block_clean` → MoveKit `hang-clean` и др. Реальные
  клипы стронгмена (Rutube/Dailymotion) не взяты: шумный поиск, телевизионные логотипы/титры, 403 на HLS
  Dailymotion; при желании можно вернуться к ним отдельной волной.
- `namnq` (28 упражнений, 27 AI-синтетических демо CC0) без изменений; `motion`/`gymvisual`/`librefit`
  полностью выведены из бандла и схемы (kind `namnq|brick|movekit`).
- Бандл 18.97 MiB (−3.23 MiB к прошлой волне); полный `npm run build`/APK-замер не выполнялся.
- `public/exercise-media` в `.gitignore` — в git только `assets-src` + скрипты + TS-данные.
