# ТА/стронгмен медиа — волна TalkToFit + реальные клипы Rutube (26.12.2026)

> **Обновлено 27.12.2026 (волна 6):** любительский вертикальный Odysee-клип `keg_toss_odysee` заменён на реальный конкурсный WSM 2010 (VK Video, 1280×720, 9.08 с); `keg_over_bar` теперь точный (не variant), `keg_load` — variant. Подробности: `docs/TA-MEDIA-KEG-VK-720P-2026-12-27.md`. Информация об Odysee ниже — историческая.

**План:** `docs/TA-SM-PLANNER-LONG-TERM-HORIZON-2026-12-26.md` (§1).
**Задача пользователя:** выполнить предложение — добавить реальные видео стронгмен-событий (колесо
Конана, цирковая гантель, автодедлифт, тяга грузовика, бочка), а также проверить и подключить
`https://github.com/cihataykas/talktofit-3d-exercises`.
**Контекст:** после волны Brick (коммит `b64e95bae`) было 28 `namnq` + 78 `brick` + 15 `movekit`
(водяные превью MoveKit); оставались Brick-базы для стронгмен-снарядов и отсутствие реальных фрагментов.
**Продолжение (волна 5):** остаток закрыт — `docs/TA-MEDIA-KEG-STONE-CLIPS-2026-12-26.md` (реальные
клипы бочки и камней, 183 ассета / 31.49 MiB; актуальные числа и проверки — там и в
`docs/TA-SM-PLANNER-LONG-TERM-HORIZON-2026-12-26.md`).

## Что сделано

### 1. TalkToFit 3D Exercises (MIT) — замена MoveKit и точных Brick-баз

- Репозиторий `cihataykas/talktofit-3d-exercises` (680 упражнений, MIT): движения описаны кодом и
  лежат в `data/clips/<id>-male.bin` (~130–530 КБ), рисуются их web-плеером (`ExercisePlayer`, Three.js).
- **Рендер-пайплайн (локально):** sparse-checkout `web/ data/rigs data/skins data/equipment data/catalog.json`
  + нужные `*.bin`; `npm install`; Vite dev; Playwright headless Chromium (`--use-angle=swiftshader`,
  `reducedMotion: reduce`), `player.pause()/seek(frame)`, скриншоты canvas 720×720; ffmpeg H.264
  `-preset medium -crf 23 -pix_fmt yuv420p -movflags +faststart -an`; постер — кадр 35% (480×480 WebP q75).
  Тема рендера: фон `#0b1120`, акцент `0x03d173` (в тон Brick/UI), male-модель.
- **19 упражнений ← 12 клипов** (`kind: talktofit`, `talktofit/<id>.mp4|.webp`):
  - точные олимпийские движения (бывшие MoveKit): `clean_and_jerk` ← `barbell-clean-and-jerk`,
    `hang_clean` ← `hang-clean`, `power_clean` ← `power-clean-no-overhead-press`,
    `muscle_snatch` ← `barbell-muscle-snatch`, `push_jerk` ← `push-jerk`, `split_jerk` ← `split-jerk`;
  - базы (бывшие MoveKit, `variant` RU+EN): `muscle_clean`/`pause_clean` ← `power-clean-no-overhead-press`,
    `jerk_recovery`/`pause_jerk`/`jerk_dip` ← `split-jerk`, `block_clean`/`low_block_clean` ← `hang-clean`,
    `overhead_carry` ← `overhead-hold-with-load`, `viking_press` ← `machine-plate-loaded-front-military-press`;
  - точные замены Brick-баз: `step_down` ← `single-leg-step-down`, `split_squat` ← `barbell-split-squat`,
    `frame_carry` ← `trap-bar-carry`, `landmine_press_standing` ← `single-arm-landmine-press`.
- Все 15 клипов MoveKit (480p, watermark) удалены из бандла; MoveKit как kind выведен.

### 2. Реальные видеофрагменты стронгмена (Rutube) — новый kind `clip`

- 6 уникальных клипов (8 упражнений), 6.5–8.5 с, 480p (854/848/640×480), H.264 CRF 23, 30 fps, **без звука**,
  постеры 480×270/272/360 WebP; исходные логотипы/титры сохранены, атрибуция в манифесте и подписи:

| ref                      | Rutube id / канал                                                     | отрезок     | упражнения                                    | примечание                                                         |
| ------------------------ | --------------------------------------------------------------------- | ----------- | --------------------------------------------- | ------------------------------------------------------------------ |
| `conan_wheel_esm`        | `cf0a3eff80535cd5b2ea52124b8fd815` / «Абстрактные Эхо»                | 21.5–29.5 с | `conan_wheel`                                 | Europe's Strongest Man 2023, Conan's Wheel (табло/логотипы сохранены) |
| `circus_db_romanchuk`    | `1ffee405cda54a79fcff9a68d9b8d5ea` / «Ежедневные упражнения…»         | 8.5–16.5 с  | `circus_db_press`, `circus_db_medley`         | демо Сергея Романчука (стронгмэн-гантель), watermark «Wild Train»; medley — `variant` |
| `truck_pull_tula`        | `f60df6d8a18b0b621dbacefc220370f0` / «Первый Тульский»                | 6.5–14.5 с  | `truck_pull`                                  | силач тянет 15-тонную фуру в упряжи, TV-баг «ТУЛЬСКИЙ» сохранён    |
| `atlas_stone_stoltman`   | `04eb07257838ff6181e73db6ff661715` / The Wisdom Wonderland            | 6.2–14.7 с  | `atlas_stone_load`, `stone_lift`              | Tom Stoltman, 602 lb atlas stone на Arnold Classic 2020, логотипы ROGUE сохранены |
| `car_deadlift_scl`       | `188432fd3eb0bdeab153b24aaa19093f` / «Смартфоны для всех»             | 18–26 с     | `car_deadlift_18`                             | Strongman Champion League «Богатыри мира», Петрозаводск (зелёная машина) |
| `car_deadlift_side_scl`  | `188432fd3eb0bdeab153b24aaa19093f` / «Смартфоны для всех»             | 37.5–45.5 с | `car_deadlift_side`                           | тот же этап, крупный боковой план                                   |

- **Бочка (`keg_load`, `keg_over_bar`, `keg_toss`)** — на момент волны 4 чистого источника 480p+ не найдено
  (Rutube-поиск шумный; Dailymotion CDN `x3hhzmx` «The Mountain breaks keg toss world record» отдаёт 403/E030
  на m3u8; копия SCL 144p; портретные 206×426 и 310×640 слишком низкие; `atlas-overbar` перекрыт толпой) →
  оставались Brick-базы `sandbag_load` с `variant`; **закрыто в волне 5**: `keg_toss` (Odysee-клип),
  `keg_over_bar`/`keg_load` — `variant` (см. `docs/TA-MEDIA-KEG-STONE-CLIPS-2026-12-26.md`).
- **Не взято:** `car_deadlift` из SCL-копии 144p (заменено на 480p-копию `188432fd…`), `natural_stone_shoulder`
  (портретное 206×426), `atlas_stone_over_bar` (толпа перекрывает снаряд), `log_press` (Brick `log_lift`
  уже точный 3D-клип 720×720), клипы с наложенными титрами без возможности чистого кадра.

### 3. Итоговое покрытие 121/121

| kind        | упражнений | уникальных клипов | что это                                                                                   |
| ----------- | ---------- | ----------------- | ----------------------------------------------------------------------------------------- |
| `namnq`     | 28         | 27                | CC0-1.0 AI-синтетические видео-демо 1280×720, без watermark (без изменений)                |
| `brick`     | 66         | 44                | 3D-анимации Brick 720×720, без watermark (стронгмен-снаряды и то, чего нет в TalkToFit)    |
| `talktofit` | 19         | 12                | 3D-анимации TalkToFit 720×720, MIT, без watermark, локальный рендер                        |
| `clip`      | 8          | 6                 | реальные видеофрагменты Rutube 480p, без звука, с атрибуцией                               |

- **Ассеты:** 179 файлов (89 уникальных видео + 90 постеров), `bundle=true` у всех, **27.30 MiB**
  (было 171 файл / 18.97 MiB; +8.33 MiB — 6 реальных клипов 7.65 MiB). `assets-src/exercise-media/`:
  `namnq/*.mp4` (27), `brick/*.mp4|.webp` (44+44), `talktofit/*.mp4|.webp` (12+12), `clip/*.mp4|.webp`
  (6+6), `posters/*.webp` (28); `manifest.json` v2 (sources `namnq|brick|talktofit|clip`, 179 ассетов),
  `SHA256SUMS`. Удалено: `movekit/` (8+8), 6 неиспользуемых brick-медиа (12 файлов).
- **Варианты:** 49 (`variant: true`, RU+EN): brick 34, talktofit 9, clip 1, namnq 5.
- **Скрипты:** `scripts/sync-exercise-media.mjs` — `EXPECTED_KIND_COUNTS = { namnq: 28, brick: 66,
  talktofit: 19, clip: 8 }`, `SAFE_REL` (`talktofit/`, `clip/`), проверки путей/kind, `--pull-upstream`
  только namnq; `scripts/build-exercise-media-data.mjs` — TS-типы `namnq | brick | talktofit | clip | poster`.
- **UI (`ExerciseMedia.tsx`):** подписи/`aria-label`: «Видео-демонстрация» (namnq), «3D-анимация упражнения»
  (brick/talktofit), «Видеофрагмент (реальная съёмка)» (clip); `data-kind` = kind; Brick/TalkToFit без
  watermark, clip с атрибуцией Rutube; «не эталон техники» во всех подписях.
- **Тесты/e2e:** `exercise-media-manifest.test.ts` (4 теста: 28/66/19/8, 89 видео/90 постеров/179 бандл,
  talktofit 12×720×720, clip 6×480p, license/attribution по kind); `ss-exercise-media-ui-2026-12-26.test.tsx`
  (10 тестов: namnq, brick, talktofit, clip, variant RU/EN, fallback, lazy IO, reduced-motion, библиотека);
  `e2e/ta-planner-smoke.mjs` — brick `yoke_walk`/`squat`/`pin_press`/`keg_load` (variant), namnq `back_squat`,
  talktofit `split_jerk`, clip `conan_wheel`.
- **Документы/навык:** `docs/TA-SM-PLANNER-LONG-TERM-HORIZON-2026-12-26.md` (§1, проверки, риски),
  `.opencode/skills/biomechanics-video-content/SKILL.md` (TalkToFit, clip, новые счётчики/правила).

## Проверки

| Проверка                                              | Результат                                                                                          |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `node scripts/build-exercise-media-data.mjs --check`  | OK: SHA256SUMS + 3 TS-файла соответствуют manifest.json (179 ассетов, 121 упражнений)              |
| `node scripts/sync-exercise-media.mjs --check`        | OK: 121 (namnq 28 / brick 66 / clip 8 / talktofit 19), видео 89 уник., бандл 179 / 27.30 MiB        |
| `node scripts/sync-exercise-media.mjs --from-repo`    | бандл 179 файлов, 27.30 MiB → public/exercise-media                                                |
| `npx vitest run` (7 TA/media-файлов)                  | 47 passed (media-manifest 4 + media-ui 10 + library/plan/guard)                                     |
| `npm run type-check`                                  | exit 0, 0 ошибок                                                                                    |
| `npm run verify:apk-design`                           | OK (`all APK design markers in place`)                                                              |
| `node e2e/ta-planner-smoke.mjs`                       | OK (vite dev): TA plan flow passed, 0 page/React errors                                             |
| `npx prettier --check` (изменённые файлы)             | clean                                                                                               |

## Остаточное / риски

- `clip` — реальные телевизионные/соревновательные фрагменты 480p с сохранёнными логотипами/титрами
  (ТУЛЬСКИЙ, Wild Train, ROGUE, табло ESM/SCL), без звука; используются в личном приложении (решение
  пользователя 26.12.2026), атрибуция с названием, каналом/источником и отрезком — в манифесте и подписи,
  ссылка (sourceUrl) — только в manifest.json.
- `brick` — лицензия на сайте не заявлена (personal use), атрибуция сохранена; `talktofit` — MIT (модели
  и motion-данные из репозитория, рендер локальный); `namnq` — CC0 AI-синтетика.
- Бочка закрыта в волне 5 (`keg_toss` — точный Odysee-клип, `keg_over_bar`/`keg_load` — `variant`); см.
  `docs/TA-MEDIA-KEG-STONE-CLIPS-2026-12-26.md`.
- Бандл 27.30 MiB (+8.33 MiB к волне Brick); полный `npm run build`/APK-замер не выполнялся (выполнены в
  волне 5: `docs/TA-MEDIA-KEG-STONE-CLIPS-2026-12-26.md`).
- `scripts/render-exercise-videos.mjs` и `render:exercise-videos` — legacy (kind `motion` в схеме нет).
