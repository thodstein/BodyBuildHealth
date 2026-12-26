# ТА/стронгмен планировщик — долгосрочный горизонт W27 (26.12.2026)

> Закрытие долгосрочного горизонта из `docs/TA-SM-PLANNER-TOP-DEVELOPMENT-PLAN-2026-12-25.md`:
> видео для **всех 121 упражнений**, фильтры инвентаря/здоровья, быстрое продолжение сохранённого плана.
> Второй проход (26.12.2026, вечер): по решению пользователя «личное приложение — лицензия не обязательна»
> подключены 3D-анимации MoveKit и © Gym visual, число motion-заглушек сокращено 93 → 28.
> Третий проход (26.12.2026, волна Brick): 28 motion-заглушек, 4 gymvisual и большинство MoveKit заменены
> чистыми 3D-анимациями Brick 720×720 без watermark; покрытие 121/121 — уже без 2-кадровых анимаций
> (подробно: `docs/TA-MEDIA-BRICK-WAVE-2026-12-26.md`).
> Четвёртый проход (26.12.2026, волна TalkToFit + реальные клипы): все 15 MoveKit заменены 3D-анимациями
> TalkToFit (MIT, локальный рендер 720×720, без watermark), 4 Brick-базы заменены точными упражнениями
> TalkToFit, 8 стронгмен-упражнений получили реальные видеофрагменты Rutube 480p (Conan's Wheel,
> цирковая гантель, автодедлифт, тяга грузовика, atlas stone) с атрибуцией; бочка осталась Brick-базой
> (подробно: `docs/TA-MEDIA-TALKTOFIT-CLIPS-WAVE-2026-12-26.md`).

## Что сделано

### 1. Видео/анимация для всех 121 упражнения ТА/стронга

- **Покрытие 121/121 (локальный MP4 + постер), волна TalkToFit + clip:**
  - **28 упражнений — `namnq`**: CC0-1.0 AI-синтетические видео-демо `namnq/workout-free-videos` v2.2.0
    (27 уникальных MP4 1280×720, отревьюено автором, без watermark; без изменений);
  - **66 упражнений — `brick`**: 44 уникальных 3D-анимации Brick (`brickgym.app`, 720×720, 30 fps,
    0.9–7.5 с, без звука и watermark, тёмный фон/подсветка мышц) — стронгмен-снаряды и движения, которых
    нет в TalkToFit: `atlas_stones` (`atlas_stone_over_bar`, `natural_stone_shoulder`), `log_lift`
    (`log_press`), `yoke_walk`, `sandbag_load` (`keg_*`, `sandbag_*`), `tire_flip`, `rope_climb`,
    `sled_drag_harness` (`sled_drag`), `sled_push`, `barbell_squat`, `barbell_pause_squat`,
    `barbell_front_squat`, `barbell_deadlift`, `barbell_romanian_deadlift`, `barbell_sumo_deadlift`,
    `barbell_deficit_deadlift`, `barbell_snatch`, `barbell_hang_snatch`, `barbell_power_snatch`,
    `barbell_snatch_balance`, `barbell_snatch_pull`, `barbell_snatch_grip_deadlift` (`snatch_deadlift`),
    `clean_pull`, `clean_deadlift`, `barbell_deadlift_high_pull`, `barbell_push_press`,
    `barbell_shoulder_press` (`ohp_seated`), `standing_barbell_press_behind_neck`, `barbell_pin_press`,
    `barbell_overhead_squat`, `zercher_squats`, `kettlebell_swing`, `box_jump`, `dead_hang`,
    `hanging_leg_raise`, `scapular_pull_up`, `plank`, `bear_crawl`, `plate_pinch`, `dumbbell_farmers_hold`,
    `farmers_walk` (`shield_carry`), `dumbbell_suitcase_carry` (`husafell_carry`), `alternating_renegade_row`,
    `single_arm_cable_row`, `band_pull_apart` и др. 34 Brick-базы помечены `variant: true` + `note`/`noteEn`
    (например, `keg_load` → `sandbag_load` — база; `natural_stone_shoulder` → `atlas_stones` — база);
  - **19 упражнений — `talktofit`**: 12 уникальных 3D-анимаций TalkToFit (`cihataykas/talktofit-3d-exercises`,
    **MIT**, 720×720, 30 fps, фон `#0b1120`, акцент `0x03d173`, male-модель, без watermark; локальный рендер
    из motion-данных их web-плеером через Playwright + ffmpeg) — олимпийские движения и точные замены:
    `barbell-clean-and-jerk` (`clean_and_jerk`), `hang-clean` (`hang_clean`, база для
    `block_clean`/`low_block_clean`), `power-clean-no-overhead-press` (`power_clean`, база для
    `muscle_clean`/`pause_clean`), `barbell-muscle-snatch` (`muscle_snatch`), `push-jerk`, `split-jerk`
    (`split_jerk`, база для `jerk_recovery`/`pause_jerk`/`jerk_dip`), `overhead-hold-with-load`
    (`overhead_carry`), `machine-plate-loaded-front-military-press` (`viking_press`),
    `single-leg-step-down` (`step_down`), `barbell-split-squat` (`split_squat`), `trap-bar-carry`
    (`frame_carry`), `single-arm-landmine-press` (`landmine_press_standing`). 9 вариантов — с `note`/`noteEn`;
  - **8 упражнений — `clip`**: 6 уникальных реальных видеофрагментов Rutube 480p, 30 fps, 6.5–8.5 с, без
    звука, логотипы/титры сохранены, атрибуция «Rutube: «название» — канал (реальный фрагмент X–Y с, без
    звука)»: `conan_wheel_esm` → `conan_wheel` (Europe's Strongest Man 2023, 21.5–29.5 с);
    `circus_db_romanchuk` → `circus_db_press` + `circus_db_medley` (демо Сергея Романчука, 8.5–16.5 с,
    watermark «Wild Train»; medley — `variant`); `truck_pull_tula` → `truck_pull` («Первый Тульский»,
    6.5–14.5 с, TV-баг «ТУЛЬСКИЙ»); `atlas_stone_stoltman` → `atlas_stone_load` + `stone_lift` (Tom Stoltman
    602 lb, 6.2–14.7 с, логотипы ROGUE); `car_deadlift_scl` → `car_deadlift_18` (18–26 с) и
    `car_deadlift_side_scl` → `car_deadlift_side` (37.5–45.5 с) — SCL «Богатыри мира» Петрозаводск;
  - **удалены из бандла:** 15 `movekit` (480p watermark) — заменены на TalkToFit; 6 неиспользуемых
    brick-медиа (12 файлов) и все прежние `motion`/`gymvisual`/`librefit`.
- **Хранение (источник правды):** `assets-src/exercise-media/` — `namnq/*.mp4` (27), `brick/*.mp4` +
  `*.webp` (44+44), `talktofit/*.mp4` + `*.webp` (12+12), `clip/*.mp4` + `*.webp` (6+6), `posters/*.webp`
  (28 — namnq), `manifest.json` (179 ассетов; `version: 2`, kind `namnq|brick|talktofit|clip|poster`) и
  `SHA256SUMS`. `public/exercise-media/` (в `.gitignore`) генерируется `scripts/sync-exercise-media.mjs`;
  `scripts/build-exercise-media-data.mjs` пишет `SHA256SUMS` + 3 TS-файла из манифеста (`--check`/`--refresh`).
- **Бандл:** 179 файлов = 89 уникальных видео (27 namnq + 44 brick + 12 talktofit + 6 clip) + 90 постеров;
  **27.30 MiB** (было 171 файл / 18.97 MiB; +8.33 MiB — 6 реальных клипов 7.65 MiB). Всего в `assets-src` —
  179 файлов, 27.30 MiB.
- **TS-данные (без внешних URL):** `exercise-media-map.ts` (121 запись; 49 variant-пояснений RU+EN),
  `exercise-media-manifest.ts` (179 записей), `exercise-media-bundle.ts` (179 путей, 89 видео, 90 постеров).
- **UI (`ExerciseMedia.tsx`):** одно `<video>` на упражнение с постером, ленивым монтажом
  (`IntersectionObserver`), `prefers-reduced-motion`, fallback по id упражнения, `aria-label` по типу:
  «Видео-демонстрация» (namnq), «3D-анимация упражнения» (brick/talktofit), «Видеофрагмент (реальная
  съёмка)» (clip). Подписи указывают источник (Brick/TalkToFit/namnq/Rutube с названием, каналом и
  отрезком), AI-синтетику namnq, базовую демонстрацию (`variant`) и «не эталон техники».
- **Поиск источников (26.12.2026):** TalkToFit (`cihataykas/talktofit-3d-exercises`, MIT, 680 упражнений,
  motion-данные + web-плеер), Brick (`brickgym.app`, 807 упражнений, 720×720, без watermark), Rutube
  (реальные фрагменты: ESM Conan's Wheel, демо Романчука, «Первый Тульский», Tom Stoltman, SCL
  Петрозаводск), MoveKit заменён; Dailymotion CDN 403/E030, SCL-копия 144p, портретные 206×426/310×640,
  `atlas-overbar` перекрыт толпой, бочка — чистого 480p+ источника нет. Решение пользователя: личное
  приложение, лицензия не обязательна; атрибуция Brick/TalkToFit/Rutube/namnq в манифесте и подписи,
  логотипы/watermark источников не удаляются.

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

## Проверки (волна TalkToFit + clip, 26.12.2026)

- `node scripts/build-exercise-media-data.mjs --check` → `OK: SHA256SUMS + 3 TS-файла соответствуют
  manifest.json (179 ассетов, 121 упражнений)`.
- `node scripts/sync-exercise-media.mjs --check` → `OK: 121 упражнений (namnq 28 / brick 66 / clip 8 /
  talktofit 19), видео 89 уник., бандл 179 файлов 27.30 MiB, всего 179 ассетов 27.30 MiB, внешних URL в
  UI-данных 0, TS/SHA синхронны`.
- `node scripts/sync-exercise-media.mjs --from-repo` → `бандл 179 файлов … 27.30 MiB → public/exercise-media`.
- `npx vitest run` (7 файлов: media-manifest, media-ui, library engine/UI, plan-continue, w23-two-paths,
  hub guard) → **47 passed** (медиа-тесты: 4 + 10).
- `npm run type-check` (`tsgo --noEmit`) → **exit 0, 0 ошибок**.
- `npm run verify:apk-design` → OK (`all APK design markers in place`).
- `node e2e/ta-planner-smoke.mjs` → `OK (vite dev): TA plan flow … 0 page/React errors` (brick `yoke_walk`,
  `squat`, `pin_press`, brick-variant `keg_load`, namnq `back_squat`, talktofit `split_jerk`, clip
  `conan_wheel`, MP4 `ftyp`/content-type, постер WebP, подписи, muted/loop/playsInline, overflow 390×844).
- `npx prettier --check` по изменённым файлам → clean; `node scripts/build-exercise-media-data.mjs` →
  SHA256SUMS + 3 TS-файла пересобраны (179 ассетов, 121 упражнение).

## Остаточное / риски

- `brick` — 44 чистых 3D-клипа 720×720 (0.9–7.5 с, без watermark); лицензия на brickgym.app не заявлена,
  используются в личном приложении (решение пользователя 26.12.2026), атрибуция «Brick — brickgym.app»
  в манифесте и подписи. Короткие клипы (`yoke_walk` 0.9 с, `sled_push`/`sled_drag_harness` 1.0 с,
  `farmers_walk`/`dumbbell_suitcase_carry` 1.3 с) быстро зациклены — как на сайте-источнике.
- `talktofit` (19 упражнений, 12 клипов 720×720) — MIT (`cihataykas/talktofit-3d-exercises`), локальный
  рендер из motion-данных их web-плеером (Three.js/Playwright), male-модель, фон `#0b1120`; 9 базовых
  вариантов с `note`/`noteEn`; заменил все 15 MoveKit (watermark) и 4 Brick-базы (`step_down`,
  `split_squat`, `frame_carry`, `landmine_press_standing`).
- `clip` (8 упражнений, 6 реальных фрагментов 480p, без звука): Conan's Wheel (ESM 2023), цирковая
  гантель (демо Романчука), тяга грузовика («Первый Тульский»), atlas stone (Tom Stoltman, 602 lb),
  автодедлифт 18″ и боковой (SCL Петрозаводск). Логотипы/титры источников сохранены (ТУЛЬСКИЙ, Wild Train,
  ROGUE, табло ESM/SCL), атрибуция с названием, каналом, отрезком и ссылкой — в манифесте и подписи;
  `circus_db_medley` — `variant` (жим одной рукой как база серии).
- Бочка (`keg_load`, `keg_over_bar`, `keg_toss`) — чистого источника 480p+ не найдено (Rutube-поиск
  шумный, Dailymotion CDN 403/E030, SCL-копия 144p, портретные 206×426/310×640 низкие, `atlas-overbar`
  перекрыт толпой) → остались Brick-базы `sandbag_load` (`variant`); `atlas_stone_over_bar` и
  `natural_stone_shoulder` — Brick-базы `atlas_stones` (`variant`).
- 49 variant-пояснений RU+EN: brick 34, talktofit 9, clip 1, namnq 5.
- `namnq` (28 упражнений, 27 AI-синтетических демо CC0) без изменений; `movekit`/`motion`/`gymvisual`/
  `librefit` полностью выведены из бандла и схемы (kind `namnq|brick|talktofit|clip` + `poster`).
- Бандл 27.30 MiB (+8.33 MiB к волне Brick — 6 реальных клипов 7.65 MiB); полный `npm run build`/APK-замер
  не выполнялся.
- `public/exercise-media` в `.gitignore` — в git только `assets-src` + скрипты + TS-данные.
