# Медиа основного каталога — волна 6 (закрытие остатка 681/681)

Дата: 27.12.2026 · Вход: `assets-src/exercise-catalog-media/manifest.json` (647/681, 743 ассета, 186.03 MiB).

## Итог

- **Покрытие: 681/681** (было 647/681; +34 упражнения, непокрытых не осталось).
- **Ассеты: 766** (было 743; +23 файла: 8 clip, 8 musclewiki, 2 jefit GIF, 5 talktofit).
- **Бандл: 766 файлов / 210.37 MiB** (было 743 / 186.03 MiB; +24.34 MiB). `public/exercise-catalog-media` синхронизирован (`--from-repo`), 23 новых файла скопированы.
- **Варианты:** 51 упражнение с `variant: true` + `note`/`noteEn` (было 31; +20 честных базовых демонстраций там, где точного видео/анимации нет).
- **Форматы/UI не менялись:** использованы существующие `kind` (`brick`, `musclewiki`, `jefit`, `clip`, `talktofit`), `ExerciseMedia.tsx` не требовал правок. `build-exercise-catalog-media-data.mjs` / `sync-exercise-catalog-media.mjs` не менялись.
- Тест порогов обновлён: покрытие `681`, MuscleWiki `53` упражнения (51 ассет, часть переиспользуется), JEFIT `6` (6 GIF).

## Распределение по видам

| kind | упражнений было → стало | ассетов было → стало |
|---|---:|---:|
| namnq | 108 → 108 | 107 → 107 |
| oed | 15 → 15 | 15 → 15 |
| photos (LibreFit) | 140 → 140 | 278 → 278 |
| talktofit | 256 → 271 (+15) | 220 → 225 (+5) |
| brick | 12 → 13 (+1, переиспользован ассет) | 10 → 10 |
| clip | 65 → 73 (+8) | 64 → 72 (+8) |
| musclewiki | 45 → 53 (+8) | 43 → 51 (+8) |
| jefit | 4 → 6 (+2) | 4 → 6 (+2) |
| wger | 2 → 2 | 2 → 2 |

## Что добавлено (34 непокрытых catalogId)

### Точные/прямые соответствия (реальные фрагменты и GIF/видео)

| catalogId | Источник | Файл | Прим. |
|---|---|---|---|
| `curl_21s` | Bilibili `BV1K8411i7tE` @ 52–62 с (штанга, 21-е сгибание) | `clip/curl_21s_bili.mp4` | 1016×720 |
| `pullup_typewriter` | Rutube `e4b7e05e4f71b97d150f2b4dbadb6546` @ 8–17 с | `clip/pullup_typewriter_rt.mp4` | 1920×1080 |
| `front_lever_tuck` | Rutube `2af471ebcc8ce21778f4cbb225f1dec8` @ 18–27 с | `clip/front_lever_tuck_rt.mp4` | 1920×1080 |
| `segment_snatch` | Bilibili `BV1UN4y1x7M8` @ 0.6–7.6 с (Клоков, pause snatch 200 кг) | `clip/segment_snatch_bili.mp4` | 720×1142, верт. |
| `wall_jump` | Bilibili `BV1Mb421J7VZ` @ 0.8–6.5 с (вертикальный прыжок с касанием стены) | `clip/wall_jump_bili.mp4` | 720×1280, верт. |
| `clap_pushup` | MuscleWiki 1136 Bodyweight Clapping Push Up | `musclewiki/bodyweight-bodyweight-clapping-push-up-front.mp4` | 1280×720 |
| `ring_pullup` | MuscleWiki 1790 Ring Pull Up | `musclewiki/bodyweight-ring-pull-up-front.mp4` | 1280×720 |
| `ring_fly` | MuscleWiki 1551 Ring Standing Chest Fly | `musclewiki/bodyweight-ring-standing-chest-fly-front.mp4` | 1280×720 |
| `cable_tricep_kickback` | MuscleWiki 969 Cable Tricep Kickback | `musclewiki/cables-cable-tricep-kickback-front.mp4` | 1280×720 |
| `situp_weighted` | MuscleWiki 541 Plate Situp | `musclewiki/plate-situp-front.mp4` | 1280×720 |
| `tricep_extension_bar` | JEFIT 226 Cable Lying Triceps Extension | `jefit/226.gif` | 960×540, 4 кадра |
| `hub_pinch` | Brick `brick/plate-pinch-hold.mp4` (уже был в каталоге для `fat_grip_hold`) | переиспользован | 720×720 |
| `band_tricep` | MuscleWiki 2211 Mini Band Tricep Pushdown | `musclewiki/band-mini-band-tricep-pushdown-side.mp4` | 1280×720 |
| `cable_rotation` | TalkToFit `cable-standing-low-to-high-wood-chopper` (локальный рендер) | `talktofit/cable-standing-low-to-high-wood-chopper.mp4` | 720×720, MIT |

### Базовые демонстрации с честным `variant: true` + note RU/EN

| catalogId | Источник | Что показано / отличие |
|---|---|---|
| `lat_pulldown_mag` | MuscleWiki 826 Neutral Pulldown | нейтральный хват двумя ручками (MAG grip — нейтральная рукоять) |
| `bench_wide_db` | MuscleWiki 377 Dumbbell Bench Press | стандартный хват (в каталоге — шире) |
| `kroc_row` | JEFIT 90 Dumbbell One Arm Row | тяга одной рукой с опорой на скамью (база; без читинга) |
| `depth_jump_lateral` | Bilibili `BV1cXNBeSE2Y` @ 6–14 с (Human Kinetics, 1280×720) | латеральные прыжки на тумбу одной ногой (у каталога — спрыгивание вбок) |
| `push_jerk_pause` | Bilibili `BV1WeNDenEV9` @ 5–13 с | push jerk без паузы в подседе (в каталоге — с паузой), верт. 720×1280 |
| `jerk_support` | Bilibili `BV1NZ4F6mEdy` @ 0.4–6.8 с | pause jerk с удержанием в ножницах (база для стойки), верт. 1080×1920 |
| `chinup_weighted` | TalkToFit `weighted-pull-ups` (переиспользован) | подтягивания с весом прямым хватом (в каталоге — обратный) |
| `bent_arm_pullover_delt` | TalkToFit `dumbbell-pullover` (переиспользован) | пуловер с гантелью лёжа (база под акцент на согнутые руки/дельты) |
| `l_sit_rings` | TalkToFit `l-sit-hold-parallel-bars` (переиспользован) | L-сит на брусьях (в каталоге — кольца) |
| `hollow_rock` | TalkToFit `hollow-body-hold` (переиспользован) | статическая «лодочка» (в каталоге — с качанием) |
| `bottom_up_carry` | TalkToFit `kettlebell-farmers-carry` (новый рендер) | переноска двух гирь в опущенных руках (база; без переворота донышком вверх) |
| `bear_complex` | TalkToFit `barbell-clean-and-press` (новый рендер) | взятие + жим (база; комплекс «Медведь» включает становую, фронт/задний присед и жимы) |
| `batwing_row` | TalkToFit `seal-row` (переиспользован) | seal row лёжа грудью на скамье (в каталоге — наклонная скамья + изометрия вверху) |
| `snatch_liftoff` | TalkToFit `snatch-pull` (переиспользован) | полная рывковая тяга с пола (в каталоге — только отрыв до колена) |
| `nofeet_snatch` | TalkToFit `barbell-snatch` (новый рендер) | рывок с обычной работой ног (в каталоге — без отрыва пяток) |
| `dip_snatch` | TalkToFit `barbell-snatch` (тот же рендер) | рывок с пола (в каталоге — из подседа/dip, без удара бёдрами) |
| `clean_segment` | TalkToFit `hang-clean` (переиспользован) | взятие с виса (в каталоге — сегментное взятие с паузами) |
| `double_pause_jerk` | TalkToFit `split-jerk` (переиспользован) | толчок в ножницы без пауз (база) |
| `split_pause` | TalkToFit `barbell-split-squat` (переиспользован) | сплит-присед со штангой (база; в каталоге — пауза 2 с внизу) |
| `catch_series_ta` | TalkToFit `barbell-clean-and-jerk` (готовый рендер из `media-w26/clips/ttf-out`, добавлен в каталог) | взятие и толчок (база для серии приёмов) |

## Что не вышло / отклонено

- **brickgym.app (Brick):** сервер обрывает отдачу на ~17–25 КБ на соединение (проверены curl GET/HEAD, Range (игнорируется, 200), HTTP/2 через `node:http2` — ECONNRESET на ~16 КБ, оба A-адреса Cloudflare, IPv6, `translate.goog`, публичные CORS-прокси). Ранее скачанные в `%TEMP%\opencode\catalog-expand\brick-dl` файлы (13 шт.) оказались обрезанными: `ffprobe`/полный декод дают `Invalid NAL unit size` / `partial file`; для `front_lever_hold.mp4` декод без ошибок, но размер 19.7 КБ при Content-Length 64 485 Б. Все обрезанные файлы отбракованы, в манифест не попали. `hub_pinch` закрыт переиспользованием полного `brick/plate-pinch-hold.mp4` (уже был в каталоге).
- **MuscleWiki CDN для части файлов:** `435 Dumbbell Laying Incline Row`, `456/457 Dumbbell Single Arm Row` после ~18 КБ перестают отдаваться (curl timeout 45 с, 17–19 КБ из 295/420 КБ). Поэтому `batwing_row` закрыт TalkToFit `seal-row`, `kroc_row` — JEFIT 90 (обе — честные варианты с note).
- **OK.ru `2027818618` (Mohamed Ehab, no-feet snatch 150 кг):** единственный доступный поток — 252×144 (18 с, 276 КБ), ниже порога качества; отклонён в пользу 720p TalkToFit-базы `barbell-snatch` с variant-note.
- **Bilibili:** после серии поисковых запросов поиск стал отдавать HTTP 412 (rate-limit); уже найденные `BV`-идентификаторы скачаны напрямую через `view`/`playurl` (6 клипов). Ролик «21响礼炮」 `BV1aY4y167er` (68 с, вертикальное видео) оказался говорящей головой без чистого демо — заменён на `BV1K8411i7tE` (реальные сгибания со штангой). `BV1C1421Q7Aj` (14 с) — скриншоты чатов, не движение, отклонён.
- **Точных отдельных клипов не найдено** для `bottom_up_carry`, `bear_complex`, `split_pause`, `double_pause_jerk`, `clean_segment`, `nofeet_snatch`, `dip_snatch`, `snatch_liftoff`, `catch_series_ta`, `hollow_rock`, `l_sit_rings`, `chinup_weighted`, `bent_arm_pullover_delt`, `batwing_row`, `kroc_row` — они закрыты базовыми демонстрациями с `variant: true` и явным отличием в `note`/`noteEn` (RU/EN). Спорных «похожих» без пометки нет.

## Проверки

```text
node scripts/build-exercise-catalog-media-data.mjs --check
  [build-exercise-catalog-media-data] check OK: SHA256SUMS + src/data/exercise-catalog-media.ts соответствуют manifest.json (766 ассетов, 681 упражнений)

node scripts/sync-exercise-catalog-media.mjs --from-repo
  [exercise-catalog-media] from-repo OK: бандл 766 файлов, скопировано 23, без изменений 743, удалено устаревших 0, 210.37 MiB → public/exercise-catalog-media

node scripts/sync-exercise-catalog-media.mjs --check
  [exercise-catalog-media] check OK: 681 упражнений, бандл 766 файлов 210.37 MiB, всего 766 ассетов 210.37 MiB, внешних URL в UI-данных 0, TS/SHA синхронны

npx vitest run src/data/__tests__/exercise-catalog-media.test.ts src/ui/screens/TrainingScreen_parts/__tests__/bb-exercise-media.test.tsx
  Test Files  2 passed (2)
  Tests       26 passed (26)

npm run type-check
  tsgo --noEmit — exit 0 (без ошибок)

npx prettier --check src/data/exercise-catalog-media.ts src/data/__tests__/exercise-catalog-media.test.ts assets-src/exercise-catalog-media/manifest.json
  TS/тест — OK; manifest.json — предсуществующее предупреждение (кастомный 1-пробельный JSON; исходный manifest из HEAD также не проходит prettier)

git diff --check -- <изменённые файлы> — чисто
```

## Изменённые файлы

- `assets-src/exercise-catalog-media/manifest.json` — +23 ассета с bytes/sha256/width/height/durationSec/sourceUrl/sourceRef/license/attribution; +34 упражнения (kind/ref/video|image, variant/note/noteEn).
- `assets-src/exercise-catalog-media/SHA256SUMS` — перегенерирован (766 строк).
- `src/data/exercise-catalog-media.ts` — перегенерирован (766 ассетов, 681 упражнение).
- `src/data/__tests__/exercise-catalog-media.test.ts` — порог покрытия 681, счётчики MuscleWiki 53 / JEFIT 6.
- Новые файлы в `assets-src/exercise-catalog-media/`:
  - `clip/curl_21s_bili.mp4`, `clip/pullup_typewriter_rt.mp4`, `clip/front_lever_tuck_rt.mp4`, `clip/segment_snatch_bili.mp4`, `clip/wall_jump_bili.mp4`, `clip/depth_jump_lateral_bili.mp4`, `clip/push_jerk_pause_bili.mp4`, `clip/jerk_support_bili.mp4`;
  - `musclewiki/bodyweight-bodyweight-clapping-push-up-front.mp4`, `musclewiki/bodyweight-ring-pull-up-front.mp4`, `musclewiki/bodyweight-ring-standing-chest-fly-front.mp4`, `musclewiki/cables-cable-tricep-kickback-front.mp4`, `musclewiki/plate-situp-front.mp4`, `musclewiki/band-mini-band-tricep-pushdown-side.mp4`, `musclewiki/machine-neutral-pulldown-front.mp4`, `musclewiki/dumbbell-bench-press-front.mp4`;
  - `jefit/226.gif`, `jefit/90.gif`;
  - `talktofit/kettlebell-farmers-carry.mp4`, `talktofit/cable-standing-low-to-high-wood-chopper.mp4`, `talktofit/barbell-clean-and-press.mp4`, `talktofit/barbell-snatch.mp4`, `talktofit/barbell-clean-and-jerk.mp4`.
- `docs/TRAINING-CATALOG-MEDIA-WAVE6-2026-12-27.md` — этот отчёт.
- Сгенерировано скриптом (не коммитится): `public/exercise-catalog-media/` (766 файлов, 210.37 MiB).

## Дополнение (27.12, после волны 6): вес бандла и wger-транскод

- wger-оригиналы (2 файла, 1920×1080, 60 fps, 25.64 MiB) перекодированы локально в **1280×720 H.264 30 fps без звука**: `leg-presses-wide.mp4` 13 174 519 → 5 439 541 Б, `reverse-nordic-curl.mp4` 13 720 259 → 4 531 717 Б (итого 25.64 → 9.97 MiB, **−15.67 MiB**).
- **Бандл: 766 файлов / 194.23 MiB** (было 210.37 MiB). Покрытие по-прежнему **681/681**.
- В манифесте у обоих ассетов `transcoded: true`, обновлены `bytes`/`sha256`/`width`/`height`/`durationSec`, `sources.wger.note`; лицензия (CC BY-SA 4.0, Goulart), атрибуция и `sourceUrl` сохранены.
- `sync-exercise-catalog-media.mjs`: `--check` валидирует `transcoded === true`; `--pull-upstream` не докачивает transcoded-ассеты (как `clip`/`talktofit`) — при отсутствии файла просит положить его в `assets-src`.
- Тесты: `exercise-catalog-media.test.ts` (wger 1280×720, `transcoded: true`, файл < 8 MiB), `bb-exercise-media.test.tsx` (width/height 1280×720) — 26/26 passed.
- Проверки: `build-exercise-catalog-media-data --check` OK (766 ассетов, 681 упражнений), `sync --check` OK (766 файлов 194.23 MiB, внешних URL 0, TS/SHA синхронны), `--pull-upstream` → `докачано 0, уже на месте 766, ошибок 0`, `npm run type-check` exit 0, prettier OK.
- Изменённые файлы: `assets-src/exercise-catalog-media/manifest.json`, `SHA256SUMS`, `wger/*.mp4`, `src/data/exercise-catalog-media.ts`, `scripts/sync-exercise-catalog-media.mjs`, `src/data/__tests__/exercise-catalog-media.test.ts`, `src/ui/screens/TrainingScreen_parts/__tests__/bb-exercise-media.test.tsx`.
