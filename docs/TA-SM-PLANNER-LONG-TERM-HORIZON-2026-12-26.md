# ТА/стронгмен планировщик — долгосрочный горизонт W27 (26.12.2026)

> **Обновлено 27.12.2026 (волна 6):** любительский вертикальный Odysee-клип `keg_toss_odysee` заменён на реальный конкурсный WSM 2010 (VK Video, 1280×720, 9.08 с); `keg_over_bar` теперь точный (не variant), `keg_load` — variant. Подробности: `docs/TA-MEDIA-KEG-VK-720P-2026-12-27.md`. Информация об Odysee ниже — историческая.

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
> Пятый проход (26.12.2026, волна 5): бочка, камень через планку и камень на плечо закрыты реальными
> клипами (Odysee + Internet Archive), Brick `atlas_stones` удалён; аудит 91 видео — 0 проблем; собран
> полный `npm run build` (840 файлов / 348.43 MiB) и локальный debug APK (252.35 MiB, 183/183 медиа-ассета
> совпали с манифестом по sha256) (подробно: `docs/TA-MEDIA-KEG-STONE-CLIPS-2026-12-26.md`).
> Релиз (26.12.2026, вечер): собран и опубликован `v3.0.50` (release/debug APK, web-bundle OTA, unsigned
> IPA); release APK проверен на AVD `bbh_api36` (TA-планировщик, библиотека, воспроизведение `keg_toss`).
> Фикс boot-watchdog и релиз `v3.0.54`: стартовый cloud pull ограничен 3с (таймаут отменяет pull, правки
> трекаются, retry/авто-интервал переинициализирует синк), watchdog сбрасывается на шагах bootstrap и
> снимается после рендера; Google Play-services AVD `bbh_verify36` проверен — `docs/BOOT-WATCHDOG-AUTH-FIX-2026-12-26.md`.

## Что сделано

### 1. Видео/анимация для всех 121 упражнения ТА/стронга

- **Покрытие 121/121 (локальный MP4 + постер), итог волн 4–5 (TalkToFit + все реальные клипы):**
  - **28 упражнений — `namnq`**: CC0-1.0 AI-синтетические видео-демо `namnq/workout-free-videos` v2.2.0
    (27 уникальных MP4 1280×720, отревьюено автором, без watermark; без изменений);
  - **61 упражнение — `brick`**: 43 уникальных 3D-анимации Brick (`brickgym.app`, 720×720, 30 fps,
    0.9–7.5 с, без звука и watermark, тёмный фон/подсветка мышц) — стронгмен-снаряды и движения, которых
    нет в TalkToFit: `log_lift` (`log_press`), `yoke_walk`, `sandbag_load` (`sandbag_*`), `tire_flip`,
    `rope_climb`, `sled_drag_harness` (`sled_drag`), `sled_push`, `barbell_squat`, `barbell_pause_squat`,
    `barbell_front_squat`, `barbell_deadlift`, `barbell_romanian_deadlift`, `barbell_sumo_deadlift`,
    `barbell_deficit_deadlift`, `barbell_snatch`, `barbell_hang_snatch`, `barbell_power_snatch`,
    `barbell_snatch_balance`, `barbell_snatch_pull`, `barbell_snatch_grip_deadlift` (`snatch_deadlift`),
    `clean_pull`, `clean_deadlift`, `barbell_deadlift_high_pull`, `barbell_push_press`,
    `barbell_shoulder_press` (`ohp_seated`), `standing_barbell_press_behind_neck`, `barbell_pin_press`,
    `barbell_overhead_squat`, `zercher_squats`, `kettlebell_swing`, `box_jump`, `dead_hang`,
    `hanging_leg_raise`, `scapular_pull_up`, `plank`, `bear_crawl`, `plate_pinch`, `dumbbell_farmers_hold`,
    `farmers_walk` (`shield_carry`), `dumbbell_suitcase_carry` (`husafell_carry`), `alternating_renegade_row`,
    `single_arm_cable_row`, `band_pull_apart` и др. 29 Brick-баз помечены `variant: true` + `note`/`noteEn`
    (например, `axle_deadlift` → `barbell_deadlift` — база; `sandbag_shoulder` → `sandbag_load` — база);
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
  - **13 упражнений — `clip`**: 9 уникальных реальных видеофрагментов 480p+ (6.2–8.6 с, без звука,
    логотипы/подписи сохранены, атрибуция «Rutube/Odysee/Internet Archive: «название» — канал/источник
    (реальный фрагмент X–Y с, без звука)»):
    - Rutube (6): `conan_wheel_esm` → `conan_wheel` (Europe's Strongest Man 2023, 21.5–29.5 с);
      `circus_db_romanchuk` → `circus_db_press` + `circus_db_medley` (демо Сергея Романчука, 8.5–16.5 с,
      watermark «Wild Train»; medley — `variant`); `truck_pull_tula` → `truck_pull` («Первый Тульский»,
      6.5–14.5 с, TV-баг «ТУЛЬСКИЙ»); `atlas_stone_stoltman` → `atlas_stone_load` + `stone_lift` (Tom
      Stoltman 602 lb, 6.2–14.7 с, логотипы ROGUE); `car_deadlift_scl` → `car_deadlift_18` (18–26 с) и
      `car_deadlift_side_scl` → `car_deadlift_side` (37.5–45.5 с) — SCL «Богатыри мира» Петрозаводск;
    - Odysee (1): `keg_toss_odysee` → `keg_toss` (точно) + `keg_over_bar`/`keg_load` (`variant`: база —
      бросок кеги вверх) — @GreenHornMotorSports, 3.2–9.4 с, 608×1080 60 fps, запечённая подпись «Keg toss
      for conditioning» сохранена;
    - Internet Archive (2): `manhood_stone_overbar_ia` → `atlas_stone_over_bar` (2017 Arnold Strongman
      Classic / Rogue Record Breakers, Manhood Stone 560 lb через 4-футовую перекладину, 35.5–42.5 с
      исходника, 1280×540); `stone_shoulder_asc_ia` → `natural_stone_shoulder` (2024 Arnold Strongman
      Classic Day 2, Event 5 Stone Medley, камень на плечо, 5:16:27–5:16:36 стрима, 960×540);
  - **удалены из бандла:** Brick `atlas_stones.mp4|.webp` (2 файла — после перевода `atlas_stone_over_bar`
    и `natural_stone_shoulder` в клипы не используется); ранее — 15 `movekit`, 6 неиспользуемых brick-медиа,
    все `motion`/`gymvisual`/`librefit`.
- **Хранение (источник правды):** `assets-src/exercise-media/` — `namnq/*.mp4` (27), `brick/*.mp4` +
  `*.webp` (43+43), `talktofit/*.mp4` + `*.webp` (12+12), `clip/*.mp4` + `*.webp` (9+9), `posters/*.webp`
  (28 — namnq), `manifest.json` (183 ассета; `version: 2`, kind `namnq|brick|talktofit|clip|poster`) и
  `SHA256SUMS`. `public/exercise-media/` (в `.gitignore`) генерируется `scripts/sync-exercise-media.mjs`;
  `scripts/build-exercise-media-data.mjs` пишет `SHA256SUMS` + 3 TS-файла из манифеста (`--check`/`--refresh`).
- **Бандл:** 183 файла = 91 уникальное видео (27 namnq + 43 brick + 12 talktofit + 9 clip) + 92 постера;
  **31.49 MiB** (было 179 файлов / 27.30 MiB; +4.19 MiB — 3 новых клипа и удаление `atlas_stones`). Всего в
  `assets-src` — 183 файла, 31.49 MiB.
- **TS-данные (без внешних URL):** `exercise-media-map.ts` (121 запись; 46 variant-пояснений RU+EN),
  `exercise-media-manifest.ts` (183 записи), `exercise-media-bundle.ts` (183 пути, 91 видео, 92 постера).
- **UI (`ExerciseMedia.tsx`):** одно `<video>` на упражнение с постером, ленивым монтажом
  (`IntersectionObserver`), `prefers-reduced-motion`, fallback по id упражнения, `aria-label` по типу:
  «Видео-демонстрация» (namnq), «3D-анимация упражнения» (brick/talktofit), «Видеофрагмент (реальная
  съёмка)» (clip). Подписи указывают источник (Brick/TalkToFit/namnq/Rutube/Odysee/Internet Archive с
  названием, каналом/источником и отрезком), AI-синтетику namnq, базовую демонстрацию (`variant`) и
  «не эталон техники». Постеры: max-сторона 480 (вертикальный клип — 270×480, 1280×540 — 480×202).
- **Поиск источников (26.12.2026):** TalkToFit (`cihataykas/talktofit-3d-exercises`, MIT, 680 упражнений,
  motion-данные + web-плеер), Brick (`brickgym.app`, 807 упражнений, 720×720, без watermark), Rutube
  (ESM Conan's Wheel, демо Романчука, «Первый Тульский», Tom Stoltman, SCL Петрозаводск), Odysee
  (@GreenHornMotorSports — keg toss), Internet Archive (2017 ASC Manhood Stone, 2024 ASC Day 2 Stone
  Medley). Отклонено: Dailymotion CDN 403/E030 (geo) + embed 403, Rutube-поиск бочки — шум, SCL-копия
  144p, портретные 206×426/310×640, `atlas-overbar` перекрыт толпой (заменён на IA Manhood Stone),
  Rumble/Vimeo/OK/VK/Bilibili/Reddit — капча/403/412/418. Решение пользователя: личное приложение,
  лицензия не обязательна; атрибуция Brick/TalkToFit/Rutube/Odysee/Internet Archive/namnq в манифесте и
  подписи, логотипы/watermark/подписи источников не удаляются.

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

## Проверки (волна 5 — бочка и камни, 26.12.2026)

- `node scripts/build-exercise-media-data.mjs --check` → `OK: SHA256SUMS + 3 TS-файла соответствуют
  manifest.json (183 ассета, 121 упражнение)`.
- `node scripts/sync-exercise-media.mjs --check` → `OK: 121 упражнений (namnq 28 / brick 61 / clip 13 /
  talktofit 19), видео 91 уник., бандл 183 файлов 31.49 MiB, всего 183 ассетов 31.49 MiB, внешних URL в
  UI-данных 0, TS/SHA синхронны`.
- `node scripts/sync-exercise-media.mjs --from-repo` → `бандл 183 файлов, скопировано 6, без изменений 177,
  удалено устаревших 2, 31.49 MiB → public/exercise-media`.
- Аудит всех 91 видео (`ffprobe` + 3 кадра 5%/35%/70%): **0 проблем** (h264/yuv420p, без аудио,
  размеры/длительность совпадают с манифестом, чёрных/пустых кадров нет).
- `npx vitest run` (7 файлов: media-manifest, media-ui, library engine/UI, plan-continue, w23-two-paths,
  hub guard) → **49 passed** (медиа-тесты: 5 + 11; добавлены проверки платформ clip ↔ `sourceUrl`,
  вертикального `keg_toss` 608×1080 и широкого IA-клипа `atlas_stone_over_bar` 1280×540).
- `scripts/sync-exercise-media.mjs` дополнительно проверяет платформу clip по `sourceUrl` ↔ префиксу
  attribution (Rutube/Odysee/Internet Archive), «личное использование» в лицензии, «реальный фрагмент» и
  «без звука» в подписи, соответствие kind каталогу файла.
- `npm run type-check` (`tsgo --noEmit`) → **exit 0, 0 ошибок**.
- `npm run verify:apk-design` → OK (`all APK design markers in place`).
- `node e2e/ta-planner-smoke.mjs` → `OK (vite dev): TA plan flow … 0 page/React errors` (brick `yoke_walk`,
  `squat`, `pin_press`, namnq `back_squat`, talktofit `split_jerk`, clip `conan_wheel`, clip-variant
  `keg_load`, MP4 `ftyp`/content-type, постер WebP, подписи, muted/loop/playsInline, overflow 390×844).
- `vite build` (после `sync:exercise-media`) → **exit 0** (2m31s): `dist` 842 файла / 348.43 MiB;
  `dist/exercise-media` 183 файла / 31.49 MiB; `dist/assets` 358 файлов / 50.51 MiB;
  `dist/exercise-catalog-media` 211 файлов / 44.39 MiB; PWA precache 366 entries / 92.59 MiB.
- Полный `npm run build` (26.12.2026) → **exit 0** (238.9s): `sync-ocr-assets` 0 copied / 16 up-to-date,
  `sync-mediapipe` wasm copied=1 / model up-to-date, `exercise-media` 183 / 31.49 MiB, `exercise-catalog-media`
  211 / 44.39 MiB; vite 3m32s; `dist` 840 файлов / 348.43 MiB; `dist/exercise-media` 183 файла / 31.49 MiB;
  `dist/assets` 356 файлов / 50.51 MiB; PWA precache 364 entries / 92.60 MiB.
- `npx cap sync android` + `android/gradlew.bat assembleDebug` → **BUILD SUCCESSFUL** (5m30s):
  `app-debug.apk` 264 606 365 байт (252.35 MiB), sha256 `c2d2b67e…f877c3`, `apksigner verify` OK (v2),
  `zipalign -c 4` OK, `versionCode 7` / `versionName 3.0.5`, `targetSdk 36`; 1999 записей, **183/183**
  `exercise-media` совпали с манифестом по bytes + sha256 (missing 0 / mismatch 0 / extra 0), 3 новых клипа
  на месте, `brick/atlas_stones.mp4` отсутствует, `exercise-media` в APK = 31.49 MiB.
- CI `android-apk.yml` (`publish=false`, run `51896122508`, HEAD `977e2b246`) → **success**
  (prepare/build/release; publish skipped): debug APK 268.19 MiB, release APK 257.36 MiB, AAB 244.36 MiB,
  web-bundle 225.29 MiB; `apksigner` v2 OK, `zipalign -c 4` OK, `versionName 3.0.50` / `versionCode 3000050`;
  183/183 `exercise-media` совпали с манифестом в debug, release, AAB и web-bundle.
- Финальный конфиг `org.gradle.jvmargs=-Xmx4096m` (коммит `7069e1e00`) → CI `android-apk.yml`
  (`publish=false`, run `51903111684`) → **success** (prepare/build/release, publish skipped).
- `bundleRelease` OOM fix: первый CI run `51894648697` упал в `AabFlinger` при `-Xmx1536m`; в
  `android/gradle.properties` установлено `org.gradle.jvmargs=-Xmx4096m` (коммиты `977e2b246` →
  `7069e1e00`); локальный `gradlew bundleRelease assembleRelease` — BUILD SUCCESSFUL (4m), AAB 255.29 MiB /
  release APK 268.3 MiB; финальный конфиг подтверждён CI run `51903111684`.
- `npx prettier --check` по изменённым коду/тестам/скриптам/навыку → clean (`docs/` в `.prettierignore`);
  `git diff --check` → clean.
- Релиз `v3.0.50` (коммит `92f0ad759`, тег `v3.0.50`) → CI `android-apk.yml` run `51935814478`
  (`publish=true`) → **success** (prepare/release/build/publish, 8m30s); GitHub Release `v3.0.50`
  опубликован (10:46:52Z): `app-release.apk` 275.33 MiB (sha256 `d129d434…a56b0f`), `app-debug.apk`
  287.94 MiB (sha256 `51e62f6a…b1446b0`), `web-bundle-v3.0.50.zip` 243.24 MiB, `HealthEngine-3.0.50-ios-unsigned.ipa`
  251.81 MiB; release APK v2 signed, zipalign OK, `versionCode 3000050` / `versionName 3.0.50`, 183/183
  `exercise-media` в APK и web-bundle; CI Pipeline run `51935810465` (verify/deploy) и iOS run `51935814512`
  — success.
- AVD `bbh_api36` (headless): release APK v3.0.50 установлен/запущен (`versionCode=3000050`, cold start
  2045 ms), Стронг+TA → Библиотека (121 упражнение) → поиск «keg» (3) → `keg_toss` воспроизводится
  (`MediaCodec video/avc`, кадр сменился), fatal-ошибок в logcat нет; эмулятор остановлен.
- Boot-watchdog fix `17cbc7f6f` + релиз `v3.0.54` (`05655fa4d`, тег `v3.0.54`): CI Pipeline `51960272117` /
  `51960344170` → success; `android-apk` run `51960348940` → **success** (7m38s); GitHub Release `v3.0.54`
  (14:28:16Z): `app-release.apk` 276.80 MiB sha256 `c4f8fff9…ee08`, `app-debug.apk` 289.44 MiB, web-bundle
  244.72 MiB; v2 signed, zipalign OK, 183/183 медиа, `versionCode 3000054` / `versionName 3.0.54`.
- Google AVD `bbh_verify36` (`google_apis`, GMS/Play Store, online): до фикса `v3.0.50` — `#he-boot-watchdog`
  на `auth-start`; после `v3.0.54` — home отрисован, `FATAL EXCEPTION` нет, cold start 4700 ms; cloud-kv
  тесты 9 файлов/114 passed (`cloud-kv-pull-timeout` 2: трекинг правок и retry), `auth-module-sync` 4 (порядок
  `sync → login`), e2e TA OK (`docs/BOOT-WATCHDOG-AUTH-FIX-2026-12-26.md`).

## Остаточное / риски

- `brick` — 43 чистых 3D-клипа 720×720 (0.9–7.5 с, без watermark); лицензия на brickgym.app не заявлена,
  используются в личном приложении (решение пользователя 26.12.2026), атрибуция «Brick — brickgym.app»
  в манифесте и подписи. Короткие клипы (`yoke_walk` 0.9 с, `sled_push`/`sled_drag_harness` 1.0 с,
  `farmers_walk`/`dumbbell_suitcase_carry` 1.3 с) быстро зациклены — как на сайте-источнике.
- `talktofit` (19 упражнений, 12 клипов 720×720) — MIT (`cihataykas/talktofit-3d-exercises`), локальный
  рендер из motion-данных их web-плеером (Three.js/Playwright), male-модель, фон `#0b1120`; 9 базовых
  вариантов с `note`/`noteEn`; заменил все 15 MoveKit (watermark) и 4 Brick-базы (`step_down`,
  `split_squat`, `frame_carry`, `landmine_press_standing`).
- `clip` (13 упражнений, 9 реальных фрагментов 480p+, без звука):
  - Rutube (6): Conan's Wheel (ESM 2023), цирковая гантель (демо Романчука, watermark «Wild Train»), тяга
    грузовика («Первый Тульский», TV-баг «ТУЛЬСКИЙ»), atlas stone (Tom Stoltman, 602 lb, логотипы ROGUE),
    автодедлифт 18″ и боковой (SCL Петрозаводск);
  - Odysee (1): бросок настоящей металлической кеги (@GreenHornMotorSports, 608×1080 вертикально 60 fps,
    запечённая красная подпись «Keg toss for conditioning» сохранена); `keg_toss` — точно,
    `keg_over_bar`/`keg_load` — `variant` (база — бросок кеги вверх без планки/платформы);
  - Internet Archive (2): `atlas_stone_over_bar` — Manhood Stone 560 lb через 4-футовую перекладину (2017
    ASC / Rogue Record Breakers, 1280×540, 7.0 с, без угловых watermark, брендинг ROGUE в кадре);
    `natural_stone_shoulder` — 2024 ASC Day 2 Event 5 Stone Medley, камень 410 lb на плечо (960×540, 8.6 с,
    мелкие угловые логотипы IRON GAME/ROGUE сохранены).
- `brick/atlas_stones` удалён (не используется); `circus_db_medley`, `keg_over_bar`, `keg_load` — `variant`.
- 46 variant-пояснений RU+EN: brick 29, talktofit 9, clip 3, namnq 5.
- `namnq` (28 упражнений, 27 AI-синтетических демо CC0) без изменений; `movekit`/`motion`/`gymvisual`/
  `librefit` полностью выведены из бандла и схемы (kind `namnq|brick|talktofit|clip` + `poster`).
- Бандл 31.49 MiB (+4.19 MiB к волне 4 — 3 новых клипа и удаление `atlas_stones`); полный `npm run build`
  и локальный debug APK проверены (26.12.2026): `dist` 840 файлов / 348.43 MiB, APK 252.35 MiB (1999
  записей), 183/183 медиа-ассета совпали с манифестом по sha256. Старый локальный debug APK (25.12.2026,
  141.69 MiB; бэкап в `%TEMP%`, не релизный ассет) не содержал `exercise-media`; прирост +110.66 MiB — весь
  текущий ассетный набор (медиа 31.49 + каталог
  44.39 + mediapipe wasm/модели и др.). APK собран локально из рабочего дерева с чужими
  незакоммиченными изменениями (временный Maven-init для `play-services-basement-18.3.0.aar` в `%TEMP%`);
  релизный APK опубликован в CI (`android-apk.yml`, тег `v3.0.50`, run `51935814478`, `publish=true`:
  `app-release.apk` 275.33 MiB, `app-debug.apk` 287.94 MiB, web-bundle 243.24 MiB, unsigned IPA 251.81 MiB;
  183/183 медиа; 10:46:52Z). При `org.gradle.jvmargs=-Xmx1536m` `bundleRelease` падал с OOM в `AabFlinger`;
  в `android/gradle.properties` установлено `org.gradle.jvmargs=-Xmx4096m` (CI runs `51903111684` и
  релизный `51935814478` зелёные). AVD-проверка пройдена: `bbh_api36`, release APK v3.0.50 установлен и
  запущен, `keg_toss` воспроизводится, fatal-ошибок нет; Google Play-services AVD `bbh_verify36` проверен
  после фикса boot-watchdog (release v3.0.54, home открывается); физическое устройство не проверялось.
- `public/exercise-media` в `.gitignore` — в git только `assets-src` + скрипты + TS-данные.
