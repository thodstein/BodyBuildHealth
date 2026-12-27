# Медиа основного каталога — волна 7 (замена части variant-заглушек на точные демонстрации)

Дата: 27.12.2026 · Вход: `assets-src/exercise-catalog-media/manifest.json` (681 упражнение, 766 ассетов, 194.23 MiB, 51 `variant: true`).

## Итог

- **Точных замен: 8 из 20** целевых `variant`-упражнений (`kroc_row`, `chinup_weighted`, `bent_arm_pullover_delt`, `l_sit_rings`, `hollow_rock`, `clean_segment`, `batwing_row`, `bear_complex`).
- **Вариантов осталось: 43** (было 51; −8). Остальные 12 целей оставлены честными `variant: true` + `note`/`noteEn`.
- **Ассеты: 772** (было 766; +8 новых файлов: 7 `clip` + 1 `musclewiki`; −2 неиспользуемых: `jefit/90.gif`, `talktofit/barbell-clean-and-press.mp4`).
- **Бандл: 772 файла / 199.96 MiB** (было 766 / 194.23 MiB; +5.73 MiB). `public/exercise-catalog-media` синхронизирован (`--from-repo`: скопировано 8, удалено устаревших 2).
- Форматы/UI не менялись; `ExerciseMedia.tsx`, `build-exercise-catalog-media-data.mjs`, `sync-exercise-catalog-media.mjs` не трогались.

## Точные замены (8)

| catalogId | Источник | Файл | Размер | Длит. | Прим. |
|---|---|---|---|---|---|
| `kroc_row` | Bilibili `BV1afhy68EGf` @ 628–634 с («【Bodybuilding.com】Kroc划船发明者教你练背», --XHJ--) | `clip/kroc_row_bili.mp4` | 1280×720 | 6.01 с | Мэтт Крок, тяга 225 lb одной рукой (Kroc Row); watermark Bodybuilding.com + субтитры |
| `chinup_weighted` | MuscleWiki 1607 Weighted Chin Ups (`plate-weighted-chin-ups-front`) | `musclewiki/plate-weighted-chin-ups-front.mp4` | 1280×720 | 8.72 с | подтягивания обратным хватом с блином; watermark MUSCLEWIKI |
| `bent_arm_pullover_delt` | Bilibili `BV1dr4y1K7E2` @ 13.5–22.5 с («哑铃仰卧屈臂上拉», 教练陈小超) | `clip/bent_arm_pullover_bili.mp4` | 852×480 | 8.96 с | пуловер с гантелью на согнутых руках (акцент 100–110° в локтях), зелёная галочка «верно» |
| `l_sit_rings` | Bilibili `BV11Z3NzME3d` @ 4–13 с («吊环L支撑。吊环锻炼核心力量！», 健身的美发师Edward) | `clip/l_sit_rings_bili.mp4` | 720×1280 (верт.) | 9.00 с | L-сит на кольцах; `note` про вертикальное видео; watermark bilibili |
| `hollow_rock` | Bilibili `BV1ys411574F` @ 19–27 с («crossfit官方动作分解 自制字幕38 hollow rock», 嬉皮笑恋) | `clip/hollow_rock_bili.mp4` | 852×480 | 8.00 с | официальная демонстрация CrossFit «The Hollow Rock» (качание «лодочки»), логотип CrossFit, англ./кит. титры |
| `clean_segment` | Bilibili `BV1dU4y1m7LC` @ 93.2–101 с («翻站、实力翻站、翻站组合、三阶段翻站-教学视频», 大力士终结版) | `clip/clean_segment_bili.mp4` | 1280×720 | 7.77 с | CrossFit 中国 «3-Position Clean»: паузы на колене и бедре → взятие; логотип CrossFit 中国 |
| `batwing_row` | Bilibili `BV1kC5VzhEKB` @ 0.6–11.2 с («上斜板哑铃划船 Chest Supported Incline Dumbbell Row», 春红体能教练) | `clip/batwing_row_bili.mp4` | 1280×720 | 10.59 с | OPEX Exercise Library: тяга гантелей лёжа грудью на наклонной скамье с паузой вверху |
| `bear_complex` | Bilibili `BV1Qc41187wu` @ 338–348 с («4种杠铃复合训练 增肌燃脂皆可用 | 中文字幕 | MikeRashid | DYGREAT», DYGREAT) | `clip/bear_complex_bili.mp4` | 1280×720 | 10.01 с | секция «BEAR COMPLEX»: становая/взятие → фронт-присед → жим → задний присед → жим; watermark DYGREAT |

Все клипы: H.264 `libx264` CRF 23, `yuv420p`, `+faststart`, без звука (`-an`), метаданные источника сохранены (логотипы/титры не вырезались). Атрибуция и `sourceUrl` — в `manifest.json`.

## Осталось `variant: true` (12) — что искали и почему не заменили

| catalogId | Текущая база | Что искали / найдено | Почему осталось |
|---|---|---|---|
| `lat_pulldown_mag` | MuscleWiki 826 Neutral Pulldown | Bilibili («MAG高位下拉», «MAG 对握下拉», «对握高位下拉» — обычные neutral-рукояти/промо MAG Grips `BV1ZY4y1L7xA`), Rutube (`c23a9277…` Lat Machine with MAG Grip Medium Grip **Pronate** 854×480), MuscleWiki/JEFIT | точного **нейтрального** MAG-grip пулдауна нет; pronate-вариант MAG не соответствует «нейтральным хватом» в технике |
| `bench_wide_db` | MuscleWiki 377 Dumbbell Bench Press | Bilibili («宽握/宽距哑铃卧推» — только стандартный/узкий/нейтральный хват, широкий жим штанги), Rutube/OK/Dailymotion | точного жима гантелей широким хватом нет |
| `depth_jump_lateral` | Bilibili `BV1cXNBeSE2Y` (прыжки НА тумбу) | Bilibili («侧向跳深», «侧向落地跳», «横向跳深», LiamPerformance `BV1ZV41197Yg` — только линейные drop/depth jump), Rutube/OK/DM/IA | спрыгивания с тумбы вбок с приземлением на одну ногу и отскоком нет |
| `push_jerk_pause` | Bilibili `BV1WeNDenEV9` (push jerk без паузы) | Bilibili («暂停借力推», «半挺 停顿», «paused push jerk»; туториалы `BV1r2gpz1EZk`, `BV1pTC9zJEd4`, CrossFit-варианты `BV1b5411m7fp`) | все найденные push jerk — без паузы в подседе |
| `jerk_support` | Bilibili `BV1NZ4F6mEdy` (pause jerk в ножницах, верт.) | Bilibili («挺举支撑» NewBe `BV1Q3411w7rT` 480p — туториал с нарезкой/титрами; «架上支撑» `BV1Z32VzNEyJ` — вертикальные overhead squats, не изометрия), Rutube | чистого удержания в ножницах/полуседе без режущихся титров нет; текущая база не хуже |
| `bottom_up_carry` | TalkToFit `kettlebell-farmers-carry` | Bilibili («壶铃底部朝上行走», «壶铃底朝上», «bottom-up 壶铃» — только suitcase/goblet/low-rack carries `BV1PA411c7oZ` и др.), Rutube/OK (только bottom-up press/hold, не переноска), MuscleWiki | переноски/прогулки с гирей донышком вверх нет |
| `snatch_liftoff` | TalkToFit `snatch-pull` | Bilibili («抓举提铃至膝», «抓举 第一拉»: `BV1fE411C7fX` 480×360 лекция; Catalyst «慢速提铃抓举练习» `BV1F24y1b7Ab` 640×360/480p — титры+скринкаст телефона; `BV1Wz4y127NF` анализ), Rutube/OK/DM | чистого видео отрыва до колена ≥480p нет |
| `nofeet_snatch` | TalkToFit `barbell-snatch` | Bilibili («无脚抓举», «不抬脚抓举», «no foot snatch»), OK.ru `2027818618` (Mohamed Ehab 150 кг без движения ног), Rutube/DM | единственное точное видео — OK.ru 252×144 (ниже 480p) |
| `dip_snatch` | TalkToFit `barbell-snatch` | Bilibili («dip snatch», «预蹲抓举», «借力抓举», «下蹲抓举» — обычные squat snatch), Rutube/OK/DM/IA | демонстрации рывка из подседа/dip без удара бёдрами нет |
| `double_pause_jerk` | TalkToFit `split-jerk` | Bilibili («双停顿挺举», «pause jerk 教学», «分腿挺 停顿» — шум или split jerk без пауз), Rutube/DM | толчка с двумя паузами нет |
| `split_pause` | TalkToFit `barbell-split-squat` | Bilibili («暂停分腿蹲», «分腿蹲 停顿» — обычные split squat `BV1fs4y1k7BP`, `BV1Lq6FBbE2z`; pause squat не split), Rutube (`1a8c7ded…` Split Squat 91 с, `1f2eb0d1…` 14 с — без паузы/без штанги), MuscleWiki/JEFIT | паузы 2 с в нижней точке сплит-приседа со штангой нет |
| `catch_series_ta` | TalkToFit `barbell-clean-and-jerk` | Bilibili («抓举接铃», «接杠练习», «连续抓举» — только переводы Catalyst про постановку кисти `BV1Jg411Z7bh`/`BV1qmeyzZE2c`, «接杠支撑» `BV1bX4y1G78U`), Rutube/OK | серии приёмов рывка/взятия на усталости нет |

## Распределение по видам

| kind | упражнений было → стало | ассетов было → стало |
|---|---:|---:|
| namnq | 108 → 108 | 107 → 107 |
| oed | 15 → 15 | 15 → 15 |
| photos (LibreFit) | 140 → 140 | 278 → 278 |
| talktofit | 271 → 264 (−7; 6 перешли на clip/musclewiki, `barbell-clean-and-press` удалён как неиспользуемый) | 225 → 224 (−1) |
| brick | 13 → 13 | 10 → 10 |
| clip | 73 → 80 (+7) | 72 → 79 (+7) |
| musclewiki | 53 → 54 (+1) | 51 → 52 (+1) |
| jefit | 6 → 5 (−1; `90.gif` удалён) | 6 → 5 (−1) |
| wger | 2 → 2 | 2 → 2 |

## Изменённые файлы

- `assets-src/exercise-catalog-media/manifest.json` — +8 ассетов, обновлены 8 упражнений (сняты `variant`/`note`/`noteEn`, у `l_sit_rings` оставлен `note` про вертикальное видео), удалены `jefit/90.gif` и `talktofit/barbell-clean-and-press.mp4`.
- `assets-src/exercise-catalog-media/SHA256SUMS` — перегенерирован (772 строки).
- Новые файлы: `assets-src/exercise-catalog-media/clip/{kroc_row,bent_arm_pullover,l_sit_rings,hollow_rock,clean_segment,batwing_row,bear_complex}_bili.mp4`, `assets-src/exercise-catalog-media/musclewiki/plate-weighted-chin-ups-front.mp4`.
- Удалены: `assets-src/exercise-catalog-media/jefit/90.gif`, `assets-src/exercise-catalog-media/talktofit/barbell-clean-and-press.mp4`.
- `src/data/exercise-catalog-media.ts` — перегенерирован (772 ассета, 681 упражнение).
- `src/data/__tests__/exercise-catalog-media.test.ts` — пороги: MuscleWiki `53 → 54`, JEFIT `6 → 5` (заголовок теста и проверки exercises/assets).
- `docs/TRAINING-CATALOG-MEDIA-WAVE7-2026-12-27.md` — этот отчёт.
- Сгенерировано скриптом (вне git): `public/exercise-catalog-media/` (772 файла, 199.96 MiB).

## Проверки

```text
node scripts/build-exercise-catalog-media-data.mjs --check
  [build-exercise-catalog-media-data] check OK: SHA256SUMS + src/data/exercise-catalog-media.ts соответствуют manifest.json (772 ассетов, 681 упражнений)

node scripts/sync-exercise-catalog-media.mjs --from-repo
  [exercise-catalog-media] from-repo OK: бандл 772 файлов, скопировано 8, без изменений 764, удалено устаревших 2, 199.96 MiB → public/exercise-catalog-media

node scripts/sync-exercise-catalog-media.mjs --check
  [exercise-catalog-media] check OK: 681 упражнений, бандл 772 файлов 199.96 MiB, всего 772 ассетов 199.96 MiB, внешних URL в UI-данных 0, TS/SHA синхронны

npx vitest run src/data/__tests__/exercise-catalog-media.test.ts src/ui/screens/TrainingScreen_parts/__tests__/bb-exercise-media.test.tsx
  Test Files  2 passed (2)
       Tests  26 passed (26)

npm run type-check
  tsgo --noEmit → exit 0

npx prettier --check src/data/exercise-catalog-media.ts src/data/__tests__/exercise-catalog-media.test.ts
  All matched files use Prettier code style!

git diff --check -- <изменённые файлы>
  exit 0
```

## Риски / замечания

- 3 клипа 480p (`bent_arm_pullover_bili`, `hollow_rock_bili` — 852×480) — в пределах допустимого ≥480p; `l_sit_rings_bili` вертикальный 720×1280 с `note`.
- На клипах сохранены исходные титры/логотипы (Bodybuilding.com, CrossFit/CrossFit 中国, OPEX Exercise Library, DYGREAT, bilibili-watermark) — не вырезались, платформа и источник указаны в attribution.
- `bear_complex_bili` — 10-секундный фрагмент секции «BEAR COMPLEX» из ролика Mike Rashid (DYGREAT) с монтажными склейками; показывает связку взятие/присед/жим, но не является эталонной съёмкой соревнования.
- `batwing_row_bili` — OPEX «Chest Supported Incline Dumbbell Row» (то же движение: грудь на наклонной скамье, тяга к рёбрам, пауза вверху).
- Поиск: Bilibili (поиск периодически отдавал 412 — выдерживались паузы; 480p-потоки забирались через DASH + Range-запросы, `Range: bytes=0-` даёт 403), Rutube API, OK.ru, Dailymotion, Internet Archive, MuscleWiki API, JEFIT, TalkToFit-каталог, Brick (brickgym.app отдаёт обрезанные ~20 КБ файлы). Рабочие скрипты и контакт-листы — в `%TEMP%\opencode\wave7\` (вне репозитория).
- Параллельные воркеры: файлы `src/core/exercise-catalog*.ts`, `ExerciseLab*.tsx` и т.п. не затрагивались; `npm run type-check` на момент прогона — exit 0.
