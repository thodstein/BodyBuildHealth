---
name: Biomechanics Video Content (эталонные видео и медиа-демонстрации техники)
description: 'Правила работы с видео и 3D-анимациями техники для BodyBuildHealth: источники и атрибуция (namnq CC0-1.0 AI-синтетика, Brick 3D-анимации 720×720 без watermark, TalkToFit 3D Exercises MIT 720×720, реальные видеофрагменты Rutube/VK Video/Internet Archive, LibreFit AI-изображения «without restriction / as is», free-exercise-db Unlicense), решение пользователя «личное приложение — лицензия не обязательна», watermark/логотипы источников сохраняются, вес и бюджет APK/PWA/офлайн, хранение public/ только через скрипт и asset-sync, валидация и запрет выдавать видео/анимацию за эталон. Используй при добавлении/обновлении видео- и медиа-демонстраций упражнений, маппинге медиа к каталогу и проверке лицензий/веса.'
---

# Эталонные видео и медиа-демонстрации техники

> **Волна 6 (27.12.2026):** клип кеги заменён на реальный WSM 2010 Keg Toss (Mikhail Koklyaev, VK Video, 1280×720, 9.08 с, ref `koklyaev_keg_toss_vk`); `keg_over_bar` стал точным (не variant), `keg_load` остался variant; `CLIP_PLATFORMS` включает VK Video (`VK Video:`), бандл `exercise-media` — 183 файла / 32.12 MiB (13 clip = 9 уникальных, вертикального клипа и Odysee больше нет). Старые цифры/строки про Odysee ниже — исторические; актуально: `docs/TA-MEDIA-KEG-VK-720P-2026-12-27.md`.

Навык — про **контент-медиа для техники** (короткие демонстрации движения в каталоге/плане
тренировок), а не про интерактивный 3D-разбор (`biomechanics-motion-sim`/`body-map`) и не про
CV-анализ пользовательского видео (`biomechanics-cv-video`). Статус на 26.12.2026 (волна
TalkToFit + реальные клипы, включая бочку и камни): медиа-слой каталога ТА/стронга закрыт —
**у всех 121 упражнений есть MP4 + постер**: 28 `namnq` (CC0-1.0 AI-синтетические демо, без
watermark) + 61 `brick` (3D-анимации Brick, 43 уникальных клипа 720×720, без watermark) +
19 `talktofit` (3D-анимации TalkToFit, MIT, 12 уникальных клипов 720×720, без watermark,
локальный рендер из motion-данных) + 13 `clip` (реальные видеофрагменты Rutube/VK Video/Internet
Archive: 9 уникальных клипов 480p+, без звука, логотипы и атрибуция сохранены). 2-кадровые
`motion`-заглушки LibreFit, `gymvisual` 180×180 и водяные превью MoveKit полностью выведены
(см. `docs/TA-SM-PLANNER-LONG-TERM-HORIZON-2026-12-26.md`, `docs/TA-MEDIA-BRICK-WAVE-2026-12-26.md`,
`docs/TA-MEDIA-TALKTOFIT-CLIPS-WAVE-2026-12-26.md`, `docs/TA-MEDIA-KEG-STONE-CLIPS-2026-12-26.md`).

### TalkToFit 3D Exercises — живая 3D-анимация биомеханики (итерация 10, 27.12.2026)

- В биомеханику интегрирован оригинальный web-плеер `web/src/player` (MIT): `src/engines/biomechanics/talktofit-player/`
  (`asset.ts`, `paint.ts`, `skin.ts`, `index.ts`; MIT-заголовок, `OrbitControls` из `three/examples/jsm`, только
  относительные пути, динамический `import()`). Отобраны 29 клипов (`male`, 5.30 МБ) под все 32 упражнения каталога
  биомеханики (24 exact + 8 close), 2 рига, скин `male.jpg`, 33 единицы оборудования (+ `gym3d-LICENSE.txt`) — 104 файла /
  15.03 MiB: `assets-src/biomechanics/talktofit/` → `scripts/build-biomechanics-talktofit.mjs` →
  `public/biomechanics/talktofit/` (gitignored; `manifest.json`, `SHA256SUMS`, `LICENSE`, `PROVENANCE.md`, `FORMAT.md`) +
  `src/data/biomechanics/talktofit-map.json`. UI — `BiomechanicsTalkToFit3D.tsx` (в `sim → Упражнение` переключатель
  `biomech-3d-source-own|talktofit`): живая анимация по фазам, ошибки формы (`compare`), подсветка мышц (`select`), честные
  подписи; это 3D-анимация по ключевым позам (не видео/не motion capture, не эталон техники и не диагноз).
- Видео-пак `public/exercise-media/talktofit/*.mp4` (рендер того же репозитория 720×720 для карточек упражнений) остаётся
  отдельным медиа-слоем; живой 3D используется только в биомеханике.

## Когда применять

- «Добавь видео/фото/2 кадра для упражнений», «эталонная демонстрация техники», «медиа в каталог».
- Правки/ревью `scripts/sync-exercise-media.mjs`, `scripts/build-exercise-media-data.mjs`,
  `assets-src/exercise-media/`, манифестов `exercise-media-*`, `ExerciseMedia.tsx` и карточек
  `ExerciseLabTechnique`/`ExerciseLabCatalog`/`bb-step-plan`/`bb-hub-exercise-tab`.
- Проверка лицензий/атрибуции (с учётом решения о личном использовании), веса APK/`dist`/precache и качества.

## Источники: что берём и на каких условиях

| Источник                                                                                                                                    | Что                                                                                                                                                                                                                                                               | Статус/лицензия                                                                                                                                                                                                                                                           | Правила                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `namnq/workout-free-videos` v2.2.0                                                                                                          | 143 MP4 1280×720 H.264 faststart, 3–12.7 с, без звука; `exercises.json`, `SHA256SUMS`                                                                                                                                                                             | **CC0-1.0**, без watermark; **AI-синтетика** («Synthetic (AI-generated) media»), вручную отревьюена автором                                                                                                                                                               | Приоритет №1 для базовых залов (28 упражнений, 27 файлов); не называть «реальной съёмкой» — в подписи attribution содержит «AI-generated demo»; спорные cues не копировать                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `Brick` — brickgym.app (`/en/exercises/<slug>/` → `/media/ex/<name>.mp4`)                                                                   | 3D-анимации 720×720, 30 fps, H.264 yuv420p, без звука, 0.9–7.5 с, 29–173 КБ; тёмный фон, подсветка мышц, без watermark; каталог 807 страниц                                                                                                                       | Лицензия на сайте не указана; **решение пользователя 26.12.2026: личное приложение, лицензия не обязательна; атрибуция «Brick — brickgym.app (3D exercise animation; no watermark)» сохраняется**                                                                         | **Стронгмен-снаряды и движения, которых нет в TalkToFit (61 упражнение ← 49 файлов)**: `log_lift` (`log_press`), `yoke_walk`, `sandbag_load` (`sandbag_*`), `tire_flip`, `rope_climb`, `sled_drag_harness` (`sled_drag`), `sled_push`, `barbell_squat`, `pause_squat`, `front_squat`, `barbell_deadlift`, `rdl`, `sumo_deadlift`, `deficit_deadlift`, `snatch`, `hang_snatch`, `power_snatch`, `snatch_pull`, `snatch_balance`, `snatch_deadlift`, `clean_pull`, `clean_deadlift`, `barbell_push_press`, `barbell_pin_press`, `barbell_overhead_squat`, `barbell_shoulder_press`, `standing_barbell_press_behind_neck`, `farmers_walk`, `dumbbell_suitcase_carry`, `dumbbell_farmers_hold`, `plate_pinch`, `kettlebell_swing`, `box_jump`, `dead_hang`, `hanging_leg_raise`, `scapular_pull_up`, `plank`, `bear_crawl`, `alternating_renegade_row`, `single_arm_cable_row` и др. Постер — кадр 35% длительности (≤1.2 с), 480×480 WebP q75; remux `-an -c copy -movflags +faststart -map_metadata -1`                                                                                                                                                                                                                    |
| `TalkToFit 3D Exercises` — github.com/cihataykas/talktofit-3d-exercises (680 упражнений, motion-данные `data/clips/<id>-male.bin`, ~160 КБ) | **MIT License** (код/данные; модели — собственные, сгенерированы через Tripo по PROVENANCE); рендер нашим пайплайном через их web-player (`ExercisePlayer`, Three.js) в Playwright: 720×720, 30 fps, фон `#0b1120`, акцент `0x03d173`, male-модель, без watermark | **MIT**; клипы рендерятся локально из motion-данных, исходные .bin в репозитории не коммитим                                                                                                                                                                              | **Олимпийские движения и точные замены (19 упражнений ← 12 клипов)**: `barbell-clean-and-jerk` (`clean_and_jerk`), `hang-clean` (`hang_clean`, база для `block_clean`/`low_block_clean`), `power-clean-no-overhead-press` (`power_clean`, база для `muscle_clean`/`pause_clean`), `barbell-muscle-snatch` (`muscle_snatch`), `push-jerk`, `split-jerk` (`split_jerk`, база для `jerk_recovery`/`pause_jerk`/`jerk_dip`), `overhead-hold-with-load` (`overhead_carry`), `machine-plate-loaded-front-military-press` (`viking_press`), `single-leg-step-down` (`step_down`), `barbell-split-squat` (`split_squat`), `trap-bar-carry` (`frame_carry`), `single-arm-landmine-press` (`landmine_press_standing`). Рендер-пайплайн: sparse-checkout `web/ data/rigs data/skins data/equipment data/catalog.json` + нужные `data/clips/*-male.bin`, `npm install`, Vite dev, Playwright (headless chromium + swiftshader, `prefers-reduced-motion`), `player.pause()/seek(frame)`, скриншоты canvas 720×720, ffmpeg H.264 CRF 23 yuv420p faststart `-an`, постер 35% (480×480 WebP q75). Подпись: «TalkToFit 3D Exercises — github.com/cihataykas/talktofit-3d-exercises (MIT; 3D motion data, rendered locally; no watermark)» |
| **clip (Rutube / VK Video / Internet Archive)** — реальные видеофрагменты соревнований/демонстраций                                         | 9 уникальных клипов 6.2–9.1 с, 480p+ (1280×720, 1280×540, 960×540, 854/848/640×480; без вертикальных), H.264 CRF 23, **без звука**, постер с max-стороной 480 WebP; логотипы/титры источника сохраняются (не вырезаем)                                            | **Личное использование** (решение пользователя 26.12.2026; лицензии площадок не указаны); атрибуция в манифесте/подписи: «Rutube/VK Video/Internet Archive: «название» — канал/источник (реальный фрагмент X–Y с, без звука; атрибуция сохранена)» + ссылка в `sourceUrl` | Rutube: `conan_wheel_esm` → `conan_wheel` (ESM 2023, cf0a3eff…, 21.5–29.5 с); `circus_db_romanchuk` → `circus_db_press` + `circus_db_medley` (демо Сергея Романчука, 1ffee405…, 8.5–16.5 с, watermark «Wild Train»); `truck_pull_tula` → `truck_pull` («Первый Тульский», f60df6d8…, 6.5–14.5 с, TV-баг «ТУЛЬСКИЙ»); `atlas_stone_stoltman` → `atlas_stone_load` + `stone_lift` (Tom Stoltman 602 lb, 04eb0725…, 6.2–14.7 с, логотипы ROGUE); `car_deadlift_scl` / `car_deadlift_side_scl` → `car_deadlift_18` / `car_deadlift_side` (SCL Петрозаводск, 188432fd…, 18–26 / 37.5–45.5 с). VK Video: `koklyaev_keg_toss_vk` → `keg_toss` + `keg_over_bar` (точно), `keg_load` (`variant`), Gevorg Vardanyan, 56.0–65.05 с исходника (9.08 с), 1280×720, WSM 2010 Keg Toss (Mikhail Koklyaev, WSM'10 в углу кадра). Internet Archive: `manhood_stone_overbar_ia` → `atlas_stone_over_bar` (Manhood Stone 560 lb, 35.5–42.5 с исходника, 1280×540); `stone_shoulder_asc_ia` → `natural_stone_shoulder` (2024 ASC Day 2, Stone Medley, 5:16:27–5:16:36, 960×540). `variant: true` у `circus_db_medley`, `keg_load`                                                                                                            |
| `© Gym visual` (gymvisual.com; зеркала `hasaneyldrm`, `HayeMonie`)                                                                          | 3D-анимации 180×180, 10 fps, 3 с                                                                                                                                                                                                                                  | **© Gym visual**                                                                                                                                                                                                                                                          | Выведен из бандла (волна Brick заменила 4 клипа на 720×720)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `LibreFitOrg/LibreFit` @ `d89aecaa953344da56f3dc5bc04a97770b307054`                                                                         | 2 кадра «старт/финиш» WebP на упражнение                                                                                                                                                                                                                          | README: изображения AI-generated, «provided without restriction / as is»; код GPL-3.0-or-later, бренд не используем                                                                                                                                                       | Выведен из бандла (28 motion-заглушек и кадры `librefit/` удалены). `scripts/render-exercise-videos.mjs` — legacy-инструмент, kind `motion` в схеме больше не поддерживается                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `MoveKit` previews (`previews.movekit.com`)                                                                                                 | 480p 3D-анимации с водяным знаком MoveKit.com                                                                                                                                                                                                                     | Метаданные CC-BY-4.0; preview с watermark                                                                                                                                                                                                                                 | **Выведен из бандла** (волна TalkToFit заменила все 15 упражнений на MIT-клипы без watermark)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `yuhonas/free-exercise-db`                                                                                                                  | JSON/инструкции (первоисточник LibreFit)                                                                                                                                                                                                                          | The Unlicense (данные); фото не берём                                                                                                                                                                                                                                     | Только метаданные/EN-инструкции                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

- **Отклонено/недоступно (26.12.2026; обновлено 27.12.2026):** Dailymotion «The Mountain breaks keg toss world record» — CDN
  403/E030 (geo), embed 403; Rutube-поиск по бочке — шум (WSM 2006/2010 эпизоды 480p с ТВ-логотипами; в 2006
  эпизоде keg toss не показан); Rumble/Vimeo/OK/Bilibili/Reddit — капча/418/403/412; YouTube/Pexels/Pixabay —
  недоступны (TLS-блок); Odysee claim_search — шорт @GreenHornMotorSports (заменён волной 6); Internet Archive —
  подходящих keg-видео нет (2017 Weight Over Bar Hafthor — мешок, не кега; 2024 ASC Bay 2 — без кеги); SCL-копия
  144p и портретные 206×426/310×640 отбракованы; Wikimedia Commons (низкое качество/429); wger (медленный CDN);
  GymVisual (только PNG). **Решение (волна 6):** VK Video `video216800283_456242496` (WSM 2010 Keg Toss, Mikhail
  Koklyaev, 1280×720) получен через Playwright headed: VK-плеер отдаёт DASH `.mpd`/`.m4s` на `vkvd*.okcdn.ru`,
  ffmpeg собирает 720p-поток.
- **Watermark/логотипы/подписи:** `namnq`, `brick`, `talktofit` — без watermark; `clip` — логотипы/титры
  источника (телебаг «ТУЛЬСКИЙ», ROGUE, Wild Train, табло ESM/SCL, брендинг Arnold Strongman Classic, WSM'10 в углу кадра) сохраняются как есть, платформа и источник указаны в
  подписи; ничего не вырезаем и не замазываем.
- Наши инструкции (`technique`, `comments`) — первичны; медицинские цифры/дозировки не переносить.

## Лицензии и атрибуция в манифесте

- `manifest.json` v2, `assets`: `bytes`, `sha256`, `kind` (`namnq|brick|talktofit|clip|poster`),
  `bundle=true`, `sourceRef`/`sourceFile`, `sourceUrl` (только JSON), `license`, `attribution`,
  `width`/`height`, `durationSec`. `exercises`: `kind`, `ref`, `video`, `poster`, `variant?`, `note?`,
  `noteEn?`.
- TS-данные и `SHA256SUMS` генерируются `scripts/build-exercise-media-data.mjs` из `manifest.json`
  (`--check` сверяет, `--refresh` пересчитывает bytes/sha256/width/height/durationSec по файлам через ffprobe);
  внешних URL в UI-данных нет. `sync-exercise-media.mjs --check` дополнительно сверяет платформу clip по
  `sourceUrl` ↔ префиксу attribution (`Rutube:` / `VK Video:` / `Internet Archive:`), «личное использование»
  в лицензии, «реальный фрагмент»/«без звука» в подписи и соответствие `kind` каталогу файла.
- Решение пользователя 26.12.2026: приложение личное — лицензия не обязательна; поэтому Brick (сайт не
  публикует лицензию — честный статус «personal use»), TalkToFit (MIT) и реальные фрагменты
  Rutube/VK Video/Internet Archive (personal use, лицензии площадок не указаны) включены с атрибуцией в
  манифесте и подписи. Спорные medical-факты/дозировки из внешних источников всё равно не переносим.

## Хранилище, вес и офлайн

- **Источник правды:** `assets-src/exercise-media/`: `namnq/*.mp4` (27), `brick/<name>.mp4|.webp`
  (43+43), `talktofit/<id>.mp4|.webp` (12+12), `clip/<key>.mp4|.webp` (9+9), `posters/<id>.webp` (28 —
  namnq), `manifest.json`, `SHA256SUMS`. TS: `src/data/exercise-media-manifest.ts` (183 ассета, без URL),
  `exercise-media-map.ts` (121 упражнение; 46 variant-пояснений RU+EN), `exercise-media-bundle.ts`
  (183 bundle-файла: 91 уникальное видео + 92 постера).
- **`public/exercise-media/...` руками не править** — генерируется `scripts/sync-exercise-media.mjs`
  (`--from-repo` | `--check` | `--pull-upstream`; копирует только `bundle=true`, чистит устаревшее, не
  следует симлинкам; проверяет sha256/bytes, сигнатуры MP4 `ftyp` / WebP `RIFF/WEBP`, отсутствие
  сирот/дублей SHA, 0 URL в TS и синхронность TS через `build-exercise-media-data.mjs --check`).
  `--pull-upstream` качает только `namnq`; `brick`/`talktofit`/`clip` и постеры — пересобрать вручную по
  `sourceUrl` (brick: remux + постер 480×480; talktofit: рендер + постер 480×480; clip: ffmpeg-обрезка
  `-i src -ss start -t dur -an -c:v libx264 -crf 23 -pix_fmt yuv420p -movflags +faststart`, постер с
  max-стороной 480 WebP — для вертикального клипа 270×480, для 1280×540 — 480×202) и
  `build-exercise-media-data.mjs --refresh`.
- **Бюджет (26.12.2026, волна 5):** `public/exercise-media` = 183 файла, **31.49 MiB** (было 179 / 27.30;
  +4.19 MiB — 3 новых клипа: бочка 2.18 (+постер 0.03), Manhood Stone 1.00 (+0.01), Stone Medley 1.12
  (+0.01); удалён brick `atlas_stones` 0.17 (mp4+постер), итого 4.36 − 0.17 ≈ +4.19); `assets-src/exercise-media`
  = 183 файла, 31.49 MiB. По группам: namnq 12.80 +
  постеры 0.37, brick 3.61 + 0.21, talktofit 2.37 + 0.07, clip 11.90 + 0.16. Полный `npm run build`
  (26.12.2026) измерен: exit 0 (238.9s), `dist` 840 файлов / 348.43 MiB, `dist/exercise-media` = 183 файла
  / 31.49 MiB, `dist/assets` 356 / 50.51 MiB, PWA precache 364 entries / 92.60 MiB. Локальный debug APK
  (`npx cap sync android` + `gradlew assembleDebug`): 252.35 MiB (264 606 365 байт), 1999 записей, **183/183**
  `exercise-media` совпали с манифестом по bytes + sha256, `apksigner verify` / `zipalign -c 4` OK;
  `exercise-media` = 31.49 MiB, остальной вес — каталог, mediapipe, модели и 4 ABI. Старый локальный debug APK
  (25.12.2026, 141.69 MiB; не релиз v3.0.49) не содержал `exercise-media`. Проверять `npm run build` (ассеты в `dist/exercise-media`) и
  вес APK; «всё в APK» — решение пользователя; релизный APK — только через CI. CI `android-apk.yml`
  (`publish=false`, run `51896122508`) проверен: debug APK 268.19 MiB, release APK 257.36 MiB, AAB
  244.36 MiB, web-bundle 225.29 MiB; 183/183 `exercise-media` в debug/release/AAB/web-bundle. Для
  `bundleRelease`: при `org.gradle.jvmargs=-Xmx1536m` — OOM в `AabFlinger`; в `android/gradle.properties`
  стоит `org.gradle.jvmargs=-Xmx4096m` (финальный CI run `51903111684` зелёный). Релиз `v3.0.50`
  опубликован (run `51935814478`): `app-release.apk` 275.33 MiB, `app-debug.apk` 287.94 MiB,
  `web-bundle-v3.0.50.zip` 243.24 MiB, `HealthEngine-3.0.50-ios-unsigned.ipa` 251.81 MiB; release APK
  проверен на AVD `bbh_api36` (Стронг+TA → Библиотека, `keg_toss` воспроизводится).

## Валидация контента

- **Мануальный review:** соответствие упражнению/фазе (контакт-листы кадров на каждый клип), отсутствие
  явных артефактов, watermark/логотипы учтены в подписи. `variant: true` (45 упражнений: brick 29,
  talktofit 9, clip 2, namnq 5; note/noteEn) — базовая/вариантная демонстрация, а не точная копия
  (например, `keg_load` → clip-бросок кеги через планку, `circus_db_medley` → clip-жим одной рукой,
  `viking_press` → TalkToFit machine press, `overhead_carry` → TalkToFit overhead hold,
  `axle_deadlift` → Brick `barbell_deadlift`).
- **Технически:** sha256/bytes совпадают; map не ссылается на отсутствующие/сиротские файлы; каждый
  `video` — `.mp4` (`ftyp`, durationSec 0.5–15 с), `poster` — `.webp` (`RIFF/WEBP`); brick и talktofit
  720×720 (постеры 480×480); clip 480p+ (min-сторона ≥480: 1280×720, 1280×540, 960×540, 854/848/640×480;
  постеры с max-стороной 480); аудит всех 91 видео — 0 проблем (h264/yuv420p,
  без аудио, размеры/длительность совпадают, нет чёрных кадров); ничего не выдаётся за съёмку, кроме
  `clip` (и там указано «реальный фрагмент/реальная съёмка»); namnq помечен как AI-синтетика в attribution.
- **UI-правила:** одно видео на упражнение (`kind`: `namnq | brick | talktofit | clip`) + постер;
  `<video muted loop playsInline controls preload="metadata" poster key={exerciseId}>` монтируется лениво
  (IntersectionObserver, `rootMargin` 120px), `autoPlay` отключается при `prefers-reduced-motion`; постеры —
  `posters/<id>.webp` (namnq), `brick/<name>.webp`, `talktofit/<id>.webp`, `clip/<key>.webp`; аспект из
  `width/height` (без CLS); ошибка → fallback, привязанный к id упражнения; `aria-label`:
  «Видео-демонстрация» (namnq) / «3D-анимация упражнения» (brick/talktofit) / «Видеофрагмент (реальная
  съёмка)» (clip); тап-цели ≥44px; 0 overflow/console; 32 биомеханика-упражнения ведут в 3D-разбор
  (`biomechanics_lab`). Не создавать отдельный «видео-хаб», не трогать `VideoLabHub`/`UnifiedIntelligenceHub`.
- Подпись: `Видео-демонстрация` (namnq) / `3D-анимация упражнения` (brick/talktofit) / `Видеофрагмент
(реальная съёмка)` (clip) + `attribution` из манифеста + `не эталон техники`; variant → `базовая
демонстрация: <note|noteEn>`.

## Чего не делаем

- Не удаляем watermark/логотипы источников (MoveKit, Wild Train, ROGUE, TV-баги); не заявляем CC-лицензию
  там, где её нет (в манифесте — честный статус «personal use»); namnq не называем «реальной съёмкой»
  (AI-синтетика); для Brick/TalkToFit/clip указываем фактические лицензии/статус.
- Не выдаём 2-кадровые анимации/AI-видео за съёмку/эталон и не возвращаем motion-заглушки/MoveKit без
  причины; не генерируем AI-видео техники; не покупаем платные пакеты без запроса пользователя.
- Не копируем спорные cues/инструкции, медицинские цифры/дозировки; не переносим Kotlin/Compose/Room-код
  и UI LibreFit 1:1, не используем бренд/логотип, не встраиваем `speediance-mcp`.
- Не дублируем биомеханику: у неё интерактивный 3D/силы/ROM/CV, у медиа — короткая демонстрация движения.

## Проверки

```bash
node scripts/build-exercise-media-data.mjs --check     # SHA256SUMS + TS синхронны manifest.json
node scripts/sync-exercise-media.mjs --from-repo       # public/exercise-media из bundle=true
node scripts/sync-exercise-media.mjs --check           # манифест/ассеты/сигнатуры/TS
npm run type-check
npx vitest run src/data/__tests__/exercise-media-manifest.test.ts \
  src/ui/screens/strength-sport/__tests__/ss-exercise-media-ui-2026-12-26.test.tsx
npm run verify:apk-design
node e2e/ta-planner-smoke.mjs                          # brick/namnq/talktofit/clip/variant в библиотеке
npm run build
npx prettier --check <изменённые файлы>
git diff --check
```

- **Итерация 17 (28.12.2026):** контент-медиа/ассеты не менялись; изменения биомеханики — HMR-ретаргет пальцы/пояс (48 aim-костей, 24/35, 11 не поддержаны), ROM 44/65, EN видео-студии (`biomechanics-cv-en.ts`) и Motion Studio (`biomechanics-motion-en.ts`), адаптация docs/2 — дополнение (профили, `cv-rep-analysis.ts`, карточка повторов, HUD, `showNumbers`; T-Bar Row — профиль видеоанализа, не 33-е упражнение каталога; What-If/нагрузка/мышцы сохранены), coverage (`test:biomechanics:coverage` — 89.04% (замер до WS-D: 15/331 и 32/606)/87.78% statements/lines; branches/functions <85%). Набор `test:biomechanics` — 34 файла / 698 тестов (17/383 + 17/315), guard 67 prod-файлов.
- Ручной/визуальный QA: fallback, lazy IO, reduced-motion, логотипы clip, вес `public/exercise-media`.
- Ревью-чеклист: [ ] у каждого файла источник/статус/атрибуция/sha256; [ ] нет внешних URL в UI-данных;
  [ ] brick/talktofit без watermark 720×720; [ ] clip 480p+ с сохранёнными логотипами/подписью и
  атрибуцией платформы (Rutube/VK Video/Internet Archive);
  [ ] namnq указан как AI-синтетика; [ ] variant-пояснения RU+EN честно называют базу; [ ] `public/`
  сгенерирован скриптом; [ ] вес в лимите; [ ] тесты/e2e зелёные.

## Основной каталог (Exercise Lab / BB) — расширение 26.12.2026 (13:00)

- `assets-src/exercise-catalog-media/` теперь **501/681 упражнение**, 603 ассета, **73.05 MiB**:
  `talktofit` 253 записи / 218 уникальных 3D-клипов 720×720 (MIT, локальный рендер Three.js/headless,
  без watermark, 27.42 МБ), `librefit` 140 записей / 278 WebP 560px (1.62 МБ), `namnq` 108 записей /
  107 MP4 (CC0, 44.01 МБ). Остальные 180 — SVG-фолбэк (нет точного совпадения; «похожие» видео не добавлять).
- Пайплайн: `scripts/sync-exercise-catalog-media.mjs` + `build-exercise-catalog-media-data.mjs` поддерживают
  kind `talktofit` (валидация `talktofit/<ref>.mp4`, MIT-атрибуция; `--pull-upstream` не перекачивает
  локально отрендеренные клипы). UI `TrainingScreen_parts/ExerciseMedia.tsx`: видео namnq/talktofit
  (подписи CC0/MIT + «не эталон техники»), 2 фото LibreFit, fallback SVG; `data-kind`.
- P1-2: чипы групп мышц + reduced-motion в `ExerciseLabCatalog.tsx`/`library-zone.css`.
  P1-3: `src/engines/speediance-import.engine.ts` + 25 тестов (офлайн JSON, `rirMissing`, `unmatched`, дедуп).
- Проверки: `sync-exercise-catalog-media --check` OK (501 упр., 603 файла, 73.05 MiB);
  `build-exercise-catalog-media-data --check` OK; media/UI/Speediance/каталог vitest 83 + 45 passed;
  `type-check` exit 0; `verify:apk-design` OK; `npm run build` exit 0 (1m43s, PWA 364 entries, 94981.43 KiB).
  Отчёт: `docs/TRAINING-CATALOG-MEDIA-EXPANSION-2026-12-26.md`.

## Итерация 18 (29.12.2026)

- Контент-медиа/ассеты в итерации 18 не менялись; EN-заголовок видео-студии берёт `name_en` упражнения каталога (`exerciseDisplayName`): QA EN `Barbell Back Squat (High-Bar)`, RU — `Приседания со штангой на спине (High-Bar)`.
- **Счётчики/проверки итерации 18:** `test:biomechanics` — **34 файла / 698 тестов** (движок 17/383 + UI 17/315), `npm run type-check` — exit 0, `verify:biomechanics` — **67 prod-файлов** (без изменений), `verify:apk-design` — OK, `test:biomechanics:coverage` — Statements/Lines **90.29%** (51533/57073), Branches **80.28%** (10235/12749), Functions **85.76%** (1380/1609), exit 0 (функции ≥85%; branches <85% честно, без `v8 ignore`); build clean worktree — `✓ built in 1m 46s` промежуточная и финальная `✓ built in 11m 42s` при загруженной машине (PWA 393 entries / 98316.35 KiB); Chrome-QA RU/EN 390×844/1440×900 — `QA_ISSUES=0` (см. `docs/biomechanics-execution-report.md` §2).
