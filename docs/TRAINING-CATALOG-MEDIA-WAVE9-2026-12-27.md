# Медиа основного каталога — волна 9 (дожим `variant`-остатка; вес не критичен)

Дата: 27.12.2026 (запуск 20:15 Asia/Vladivostok) · Вход: `assets-src/exercise-catalog-media/manifest.json` —
681 упражнение, 773 ассета, 202.22 MiB, 41 `variant: true` (из них 10 целевых).

## Итог

- **1 точная замена** вместо базовой демонстрации: `double_pause_jerk` (сняты `variant`/`note`/`noteEn`).
- **2 апгрейда качества/ориентации**: `hollow_rock` 852×480 → **1920×1080**; `jerk_support` вертикальный
  1080×1920 → горизонтальный **1280×720** (остаётся `variant: true` с уточнённым note).
- **Ассеты: 773** (было 773; +2 новых clip, −2 неиспользуемых: `clip/hollow_rock_bili.mp4`,
  `clip/jerk_support_bili.mp4`).
- **Бандл: 773 файла / 204.96 MiB** (было 202.22 MiB; +2.74 MiB — вес не критичен, взято лучшее качество).
- **Вариантов осталось 40** (было 41; целевых — 9).

## Что изменено

| catalogId | Было | Стало | Источник |
|---|---|---|---|
| `double_pause_jerk` | TalkToFit `split-jerk` (variant: толчок в ножницы без пауз) | **точно**: `clip/double_pause_jerk_rt.mp4` 1280×720, 10.6 с (вариант снят) | Rutube `824d507c9de14b448b46389995365636` — Евгений Богачёв \| evotraining, «Толчок с груди с паузой в подседе и ножницах» @ 1.2–11.8 с: пауза в подседе → выталкивание → пауза в ножницах (~2–3 с); watermark/баннер CrossFit Sitges сохранён |
| `hollow_rock` | Bilibili clip 852×480 | `clip/hollow_rock_rt.mp4` **1920×1080**, 6.8 с | Rutube `3b0c6afb453c2d5ead729aa81b54b19a` — Спортивные Достижения, «Paradiso CrossFit - Hollow Rock Demo» (6.8 с, 25 fps) |
| `jerk_support` | Bilibili clip 1080×1920 верт. (variant) | `clip/double_pause_jerk_rt.mp4` **1280×720** (общий ассет; variant) | тот же ролик Богачёва: удержание в ножницах ~2–3 с; note: «пауза в ножницах в толчке ~2–3 с (база для изометрического удержания)» / EN |

Все клипы: H.264 (`libx264` CRF 22 для 720p; 1080p-демо без перекодирования), `+faststart`, без звука; внешние
логотипы/атрибуция сохранены.

## Что искали по оставшимся 10 целям (и почему не заменено)

Площадки/подходы: Yandex Video (выдача по RU/EN/ZH-запросам), Rutube API (поиск + перечисление каналов
Семилетов «Тренировки для совершенства» 500 видео, Trenda Coach, Евгений Богачёв), Bilibili search (~40
RU/EN/ZH-запросов: «暂停半挺», «停顿半挺», «架上支撑», «抓举 提铃至膝», «预蹲抓举», «双停顿 分腿挺», «暂停分腿蹲»,
«接铃 抓举», «侧向跳深», «空心摇摆», «吊环L支撑», «宽距哑铃卧推», «MAG 高位下拉» и др.), Odysee (lighthouse +
claim_search + resolve), Dailymotion API, OK.ru, VK, Vimeo, Piped/Invidious/cobalt.

| catalogId | Что найдено | Почему осталось |
|---|---|---|
| `lat_pulldown_mag` | **Odysee** `@genkiworkout` «Lat pulldown using MAG grip» (720×900 верт., 31 с, 34 МБ) — точное MAG-демо | odycdn не отдаёт файл (401/429/ECONNRESET на `player.odycdn.com/v6/streams/...` и по подписанной `$/download`-ссылке) — не скачано; Rutube «Вертикальная тяга блока нейтральным хватом» (1080p) — без MAG-рукояти |
| `bench_wide_db` | Rutube: «Жим гантелями лёжа: 3 варианта» (ТВОЙ ТРЕНЕР), «узким/нейтральным хватом»; YouTube «Dumbbell Wide Grip Bench Press» | точного широкого хвата гантелей ≥480p нет; YouTube недоступен |
| `depth_jump_lateral` | Rutube «Латеральный прыжок с 1 на 2 ноги» (640×360), «Прыжки в глубину», «Латеральный серийный прыжок» (верт. 808×1440); YouTube ALPHA/TRI This Fitness | нет спрыгивания с тумбы вбок ≥480p |
| `push_jerk_pause` | VK: Семилетов «Толчок с паузой с груди [ENG SUB]/ Pause jerk» (3:08, точный), Руслан Склезь «5 Push press + 1 Pause Jerk» (15 с); YouTube Catalyst «Pause Power Jerk» | VK не отдаёт воспроизведение без входа (m.vkvideo → login error 11300, video_ext → JS-шелл без mp4); оставлен текущий горизонтальный push jerk (variant, note) |
| `jerk_support` | апгрейд сделан (см. выше); VK «Jerk support 230 kg» (15 с) | у VK-ролика автор ограничил доступ; отдельного точного isometric jerk support ≥480p нет |
| `snatch_liftoff` | Vimeo `19571411` OlyAthlete «Snatch Lift Off» (15 с); VK CF92 «Smith — CrossFit LiftOff Snatch 300» (соревнование); YouTube Catalyst/Naturally Fit | Vimeo 401/403; VK без потока; Rutube/Bilibili точного отрыва до колена нет |
| `dip_snatch` | YouTube Catalyst «Dip Snatch»; VK/Rutube «Рывок в сед с места подрыва: нюансы и техника» (12:47, туториал) | точного dip snatch ≥480p нет |
| `double_pause_jerk` | **закрыто** (см. выше) | — |
| `split_pause` | Rutube `c20a4a5b…` «Barbell Split Squat (isometric emphasis 0-5-0)» (4 с, **640×360**), «Сплит-присед со штангой на спине» (20 с, без паузы); YouTube «Barbell Pause Split Squat» | exact с паузой ниже порога 480p; YouTube недоступен |
| `catch_series_ta` | Rutube/Яндекс «серия приема штанга», Bilibili «接铃 抓举» — обучающие ролики без серии приёмов | точной серии приёмов нет |
| `l_sit_rings` (апгрейд) | Rutube «L-SIT (Hold 1 min)» (1080p, но на перекладине/станке, не кольца), «уголок на кольцах» (640×360 / верт. 1080×1920); Odysee «L-Sit Ring Holds are AMAZING» (608×1080 верт.) | горизонтального ≥720p L-sit на кольцах нет; текущий верт. 720×1280 оставлен |

Ограничения среды: YouTube/Piped/Invidious/cobalt — не отвечают (403/410/401/fetch failed); Vimeo — 401/403;
VK — плеер только после входа; OK.ru поиск недоступен (только по найденным через Yandex ссылкам); Dzen — JS-шелл;
Odysee CDN — 401/429/ECONNRESET.

## Изменённые файлы

- `assets-src/exercise-catalog-media/manifest.json` — +2 clip-ассета, обновлены 3 упражнения, удалены 2
  неиспользуемых ассета.
- `assets-src/exercise-catalog-media/SHA256SUMS` — перегенерирован (773 строки).
- Новые файлы: `assets-src/exercise-catalog-media/clip/hollow_rock_rt.mp4`,
  `assets-src/exercise-catalog-media/clip/double_pause_jerk_rt.mp4`.
- Удалены: `assets-src/exercise-catalog-media/clip/hollow_rock_bili.mp4`,
  `assets-src/exercise-catalog-media/clip/jerk_support_bili.mp4`.
- `src/data/exercise-catalog-media.ts` — перегенерирован (773 ассета, 681 упражнение).
- `src/data/__tests__/exercise-media-manifest.test.ts` — `byKind` fallback-38: `{ talktofit: 10, clip: 21,
  musclewiki: 3, photos: 3, brick: 1 }` (`double_pause_jerk` talktofit → clip).
- `docs/TRAINING-CATALOG-MEDIA-WAVE9-2026-12-27.md` — этот отчёт.

## Проверки

```text
node scripts/build-exercise-catalog-media-data.mjs --check
  → check OK: SHA256SUMS + src/data/exercise-catalog-media.ts соответствуют manifest.json (773 ассетов, 681 упражнений)
node scripts/sync-exercise-catalog-media.mjs --from-repo
  → from-repo OK: бандл 773 файлов, скопировано 773, 204.96 MiB → public/exercise-catalog-media
node scripts/sync-exercise-catalog-media.mjs --check
  → check OK: 681 упражнений, бандл 773 файлов 204.96 MiB, внешних URL в UI-данных 0, TS/SHA синхронны
npx vitest run src/data/__tests__/exercise-catalog-media.test.ts \
  src/ui/screens/TrainingScreen_parts/__tests__/bb-exercise-media.test.tsx \
  src/data/__tests__/exercise-media-manifest.test.ts \
  src/ui/screens/strength-sport/__tests__/ss-exercise-media-fallback-2026-12-27.test.tsx
  → Test Files 4 passed (4), Tests 40 passed (40)
npm run type-check → tsgo --noEmit, exit 0
npx prettier --check (изменённые TS/MD) → All matched files use Prettier code style!
```

## Замечание о рабочем дереве

В основном рабочем дереве на момент волны 9 остаются незакоммиченные чужие WIP-правки других сессий (54 файла
в `assets-src/exercise-catalog-media` — перекодированные `musclewiki/*.mp4`, правки `note` без обновления
`sha256`, правки `ExerciseMedia.tsx`/тестов/биомеханики/десктопа и др.). Они не откатывались, не коммитились и
не смешивались с этой волной: коммит собран в отдельном чистом worktree от HEAD `f2ea29553`. Из-за чужих
`musclewiki/*.mp4` локальный `sync --check` в основном дереве падает (106 ошибок sha256) — к файлам волны 9
отношения не имеет.
