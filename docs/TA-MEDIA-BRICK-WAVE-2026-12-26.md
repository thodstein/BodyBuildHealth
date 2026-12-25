# ТА/стронгмен медиа — волна Brick: все 121 упражнение без 2-кадровых заглушек (26.12.2026)

**План:** `docs/TA-SM-PLANNER-LONG-TERM-HORIZON-2026-12-26.md` (§1).
**Задача пользователя:** «Делай комит и пуш, а потом ищи качественный контент 3д либо видео для покрытия ими
всех 121».
**Контекст:** после второй волны (28 namnq + 61 movekit + 4 gymvisual + 28 motion) оставались 28 motion-заглушек
(2 кадра LibreFit, 720×476), 61 водяной MoveKit-превью 480p и 4 gymvisual 180×180.

## Что сделано

### 1. Новый источник — Brick (brickgym.app)

- Каталог `https://brickgym.app/en/exercises/<slug>/` (807 упражнений) отдаёт **чистые 3D-анимации 720×720**
  (H.264 yuv420p, 30 fps, без звука, 0.9–7.5 с, 29–173 КБ, тёмный фон + подсветка мышц, **без watermark**) по
  прямым URL `https://brickgym.app/media/ex/<name>.mp4`.
- Скачаны 50 уникальных клипов (4.5 МБ) + отревьюены контакт-листы 5 кадров на клип (`ffmpeg`/`opencv`):
  соответствие упражнению подтверждено, артефактов/логотипов нет.
- Обработка: remux `ffmpeg -an -c copy -movflags +faststart -map_metadata -1`, постер — кадр 35% длительности
  (≤1.2 с) 480×480 WebP q75.

### 2. Итоговое покрытие 121/121 (локальный MP4 + постер)

| kind      | упражнений | уникальных клипов | что это                                                                                          |
| --------- | ---------- | ----------------- | ------------------------------------------------------------------------------------------------ |
| `namnq`   | 28         | 27                | CC0-1.0 AI-синтетические видео-демо 1280×720, без watermark (без изменений)                       |
| `brick`   | 78         | 50                | 3D-анимации Brick 720×720, без watermark; 45 — `variant`-базы с RU/EN-пояснением                 |
| `movekit` | 15         | 8                 | 3D MoveKit 480p с watermark — только олимпийские движения, которых нет в Brick, + overhead carry/viking press |

- Из бандла **выведены**: 28 `motion` (LibreFit 2 кадра), 4 `gymvisual` (180×180), 34 неиспользуемых
  `movekit`-клипа, кадры `librefit/` (136 файлов удалено).
- **Стронгмен-снаряды** закрыты ближайшими Brick-базами с честными пояснениями: `atlas_stone_*`/`stone_lift`/
  `natural_stone_shoulder` → `atlas_stones`; `log_press` → `log_lift`; `yoke_walk` → `yoke_walk`;
  `sandbag_*`/`keg_*` → `sandbag_load`; `tire_flip` → `tire_flip`; `rope_climb` → `rope_climb`;
  `sled_drag`/`truck_pull` → `sled_drag_harness`; `sled_push*` → `sled_push`; `car_deadlift_*` →
  `trap_bar_deadlift`; `frame_carry`/`shield_carry` → `farmers_walk`; `conan_wheel`/`husafell_carry` →
  `dumbbell_suitcase_carry`; `circus_db_medley` → `dumbbell_clean`; `circus_db_press` →
  `dumbbell_one_arm_shoulder_press`.
- **MoveKit-остатки (15):** `clean_and_jerk`, `hang_clean`, `power_clean`, `muscle_clean`, `pause_clean`,
  `muscle_snatch`, `push_jerk`, `split_jerk`, `jerk_recovery`, `pause_jerk`, `jerk_dip`, `block_clean`,
  `low_block_clean`, `overhead_carry`, `viking_press` (8 уникальных slug: `barbell-clean-and-jerk`,
  `hang-clean`, `power-clean`, `barbell-muscle-snatch`, `push-jerk`, `split-jerk`, `overhead-hold-with-load`,
  `machine-front-military-press`).
- **Не взято:** реальные клипы стронгмена (Rutube/Dailymotion: шумный поиск, телевизионные логотипы/титры,
  403 на HLS Dailymotion), GymVisual (только PNG-превью, анимации платно), WorkoutMotions (CDN без нужных
  slug), Wikimedia Commons (320×240 2009 / удаление), wger (медленный CDN), YouTube/Pexels/Pixabay
  (недоступны с машины).

### 3. Манифест, скрипты, UI, тесты, e2e

- `assets-src/exercise-media/`: `namnq/*.mp4` (27), `brick/<name>.mp4|.webp` (50+50),
  `movekit/<slug>.mp4|.webp` (8+8), `posters/*.webp` (28), `manifest.json` v2 (171 ассет, kind
  `namnq|brick|movekit|poster`, sources `namnq|brick|movekit`), `SHA256SUMS`; 18.97 MiB (было 22.20 MiB).
- `scripts/sync-exercise-media.mjs`: `EXPECTED_KIND_COUNTS = { namnq: 28, brick: 78, movekit: 15 }`,
  `ASSET_KINDS`, `SAFE_REL` (`brick/`), пути `brick/${ref}.mp4|.webp`, убраны ветки motion/gymvisual/librefit,
  `--pull-upstream` только для namnq; `--from-repo` чистит устаревшее (120 файлов).
- `scripts/build-exercise-media-data.mjs`: TS-типы `namnq | brick | movekit | poster` (без `frames`),
  комментарии и заголовок карты обновлены; `SHA256SUMS` + 3 TS-файла пересобраны.
- `src/data/exercise-media-*.ts`: 171 метаданные ассетов, 121 упражнение, 171 bundle-путь (85 видео + 86 постеров),
  внешних URL нет; 59 variant-пояснений RU+EN.
- `src/ui/screens/strength-sport/ExerciseMedia.tsx`: убраны ветки motion/`data-frames`; подписи/`aria-label`:
  «Видео-демонстрация» (namnq) / «3D-анимация упражнения» (brick/movekit); Brick-атрибуция «Brick —
  brickgym.app (3D exercise animation; no watermark)».
- Тесты: `src/data/__tests__/exercise-media-manifest.test.ts` (4 теста: 28/78/15, 85 видео/86 постеров/171
  бандл, brick 720×720/480×480, movekit 8 клипов, отсутствие motion/gymvisual/librefit);
  `src/ui/screens/strength-sport/__tests__/ss-exercise-media-ui-2026-12-26.test.tsx` (9 тестов: namnq, brick
  `pin_press`, movekit `split_jerk`, variant RU/EN, fallback, lazy IO, reduced-motion, библиотека).
- `e2e/ta-planner-smoke.mjs`: проверки brick `yoke_walk`/`squat`/`pin_press`, brick-variant `conan_wheel`,
  namnq `back_squat`, movekit `split_jerk`.
- Документы/навык: `docs/TA-SM-PLANNER-LONG-TERM-HORIZON-2026-12-26.md` (§1, проверки, риски),
  `.opencode/skills/biomechanics-video-content/SKILL.md` (Brick в таблице источников, новые счётчики/UI-правила).

## Проверки

| Проверка                                                                 | Результат                                                                                     |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `node scripts/build-exercise-media-data.mjs --check`                     | OK: SHA256SUMS + 3 TS-файла соответствуют manifest.json (171 ассет, 121 упражнение)            |
| `node scripts/sync-exercise-media.mjs --check`                           | OK: 121 (namnq 28 / brick 78 / movekit 15), видео 85 уник., бандл 171 / 18.97 MiB, TS/SHA ок    |
| `node scripts/sync-exercise-media.mjs --from-repo`                       | бандл 171, скопировано 100, без изменений 71, удалено 120, 18.97 MiB → public/exercise-media    |
| `npx vitest run` (7 TA/media-файлов)                                     | 46 passed (media-manifest 4, media-ui 9 + library engine/UI, plan-continue, w23-two-paths, guard) |
| `npm run type-check`                                                     | ошибок в файлах волны нет; 6 ошибок в чужих WIP-файлах combat (не трогались)                    |
| `npm run verify:apk-design`                                              | OK (`all APK design markers in place`)                                                        |
| `node e2e/ta-planner-smoke.mjs`                                          | OK (vite dev): TA plan flow passed, 0 page/React errors                                       |
| `npx prettier --check` (изменённые файлы)                                | All matched files use Prettier code style                                                     |

## Остаточное / риски

- `brick` — лицензия на сайте не заявлена; используются в личном приложении (решение пользователя
  26.12.2026), атрибуция в манифесте/подписи сохранена. Короткие циклы (`yoke_walk` 0.9 с,
  `sled_push`/`sled_drag_harness` 1.0 с, `farmers_walk`/`dumbbell_suitcase_carry` 1.3 с).
- 45 Brick-баз помечены `variant: true` — для стронгмен-снарядов это ближайшая база, а не точная копия
  (бочка/колесо Конана/цирковая гантель/автодедлифт/тяга грузовика).
- Реальные клипы стронгмена не добавлялись; при желании — отдельная волна с ручной модерацией Rutube/
  Dailymotion-источников.
- `motion`/`gymvisual`/`librefit` удалены из манифеста и схемы; `scripts/render-exercise-videos.mjs` и
  `package.json`-скрипт `render:exercise-videos` оставлены как legacy-инструмент (не используется).
- Полный `npm run build`/APK-замер не выполнялся; бандл 18.97 MiB (−3.23 MiB).
