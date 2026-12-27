# Медиа основного каталога — волна 8 (дожим `variant`-остатка и качества)

Дата: 27.12.2026 · Вход: `assets-src/exercise-catalog-media/manifest.json` — 681 упражнение, 772 ассета, 199.96 MiB,
43 `variant: true`.

## Итог

- **2 упражнения закрыты точными демонстрациями** вместо базовых: `bottom_up_carry`, `nofeet_snatch` (сняты
  `variant`/`note`/`noteEn`).
- **1 апгрейд качества**: `bent_arm_pullover_delt` 852×480 → **1280×720**.
- **1 апгрейд ориентации/качества**: `push_jerk_pause` — вертикальный Bilibili 720×1280 → горизонтальный
  **1280×720** Rutube (остаётся `variant: true`: push jerk без паузы в подседе).
- **Ассеты: 773** (было 772; +4 новых clip, −3 неиспользуемых: `talktofit/kettlebell-farmers-carry.mp4`,
  `clip/bent_arm_pullover_bili.mp4`, `clip/push_jerk_pause_bili.mp4`).
- **Бандл: 773 файла / 202.22 MiB** (было 199.96 MiB; +2.26 MiB). `public/exercise-catalog-media` синхронизирован
  (`--from-repo`: скопировано 4, удалено устаревших 3).
- **Вариантов осталось 41** (было 43).

## Что изменено

| catalogId | Было | Стало | Источник |
|---|---|---|---|
| `bottom_up_carry` | TalkToFit `kettlebell-farmers-carry` (variant) | **точно**: `clip/bottom_up_carry_rt.mp4` 1280×720, 8.63 с | Rutube `94ca7d3c16b1144cae5e0aa2e79c79f0` — Trenda Coach «Ходьба с гирей над головой дном вверх/ OH bottom up KB walk» @ 0.2–8.8 с (1920×1080 исходник, ffprobe + кадры: гиря донышком вверх над головой, ходьба; совпадает с техникой) |
| `nofeet_snatch` | TalkToFit `barbell-snatch` (variant) | **точно**: `clip/nofeet_snatch_rt.mp4` 1280×720, 6.6 с | Rutube `61b9ae7498758ada2b9ce161a09f1f2d` — Тренировки для совершенства (Алексей Семилетов) «Рывок без разброса ног ENG SUB/ Snatch without moving feet» @ 53.4–60.0 с (1080p; кадры: подрыв с пола и приём над головой без движения ног) |
| `bent_arm_pullover_delt` | Bilibili clip 852×480 | `clip/bent_arm_pullover_fps.mp4` **1280×720**, 10.47 с | Rutube `8c13ceb65a21e80beae8bc0fbc86f27d` — «Bent-Arm Dumbbell Pullover | FitProSport» @ 1.2–11.6 с (1080p; логотип FitProSport сохранён) |
| `push_jerk_pause` | Bilibili clip 720×1280 верт. (variant) | `clip/push_jerk_rt.mp4` **1280×720**, 9.0 с (variant) | Rutube `136dda3ae164b89850770ee35fa98aaf` — Trenda Coach «Толчковый швунг со штангой/ Push Jerk» @ 0.15–9.15 с; note/noteEn обновлены: «push jerk без паузы в подседе (у нас с паузой)» |

Все клипы: H.264 (`libx264` CRF 23, yuv420p, `+faststart`), 30 fps, без звука; внешние логотипы/атрибуция сохранены.

## Что осталось `variant` (41, из целевых 12) — что искали и почему не заменили

| catalogId | Что искали (Yandex Video / Rutube API / канал Trenda Coach / Vimeo / VK / Piped-Invidious) | Почему осталось |
|---|---|---|
| `lat_pulldown_mag` | Rutube «Вертикальная тяга блока нейтральным хватом» (94481560…, 1080p) — нейтральный хват, но без MAG-рукояти; «MAG grip pulldown» — только YouTube (Kevin Hoare Fitness, Kathryn Alexander) и обзор рукоятей | нет видео именно с MAG-рукоятью; оставлен MuscleWiki Neutral Pulldown |
| `bench_wide_db` | Rutube «Жим гантелями лёжа: техника/3 варианта» (длинные, не подтверждён exact-сегмент), Trenda «узким хватом», YouTube «Dumbbell Wide Grip Bench Press» | точного широкого хвата гантелей ≥480p не скачано |
| `depth_jump_lateral` | Rutube «Латеральный прыжок с 1 на 2 ноги», «Прыжки в глубину», «Латеральный серийный прыжок» (верт. 808×1440); YouTube ALPHA/Hockey Training/TRI This Fitness | нет спрыгивания с тумбы вбок с приземлением на одну ногу; YouTube недоступен |
| `push_jerk_pause` (пауза) | Trenda «Толчковый швунг со штангой» и «без пауз» — без паузы; YouTube Catalyst «Pause Power Jerk», Seán Brown «Pause Push Jerk» | пауза в подседе не показана; заменён только на горизонтальный 720p (см. выше) |
| `jerk_support` | VK `395909_169499912` «Jerk support 230 kg»; YouTube Catalyst «Jerk Rack Support»; Rutube — только «Приседания в ножницы» | VK не отдаёт поток без авторизации; Rutube/YouTube аналогов нет |
| `snatch_liftoff` | Vimeo `19571411` OlyAthlete «Snatch Lift Off» (401), VK «Рывковая тяга до колен», YouTube Catalyst/Naturally Fit | Vimeo закрыт, VK без потока, YouTube недоступен |
| `dip_snatch` | VK «Рывок в сед с места подрыва», «Рывок штанги в подсед без вставания»; YouTube Catalyst «Dip Snatch» | точной демонстрации ≥480p в доступных источниках нет |
| `double_pause_jerk` | YouTube Eugene Kim «double pause power jerks»; Rutube/Яндекс — только обычные толчки и посторонние ролики | точного нет |
| `split_pause` | Rutube `c20a4a5b…` «Barbell Split Squat (isometric emphasis 0-5-0)» — 640×360 (ниже 480p); Trenda «Сплит приседания» — без паузы | точное с паузой ниже порога качества |
| `catch_series_ta` | Rutube/Яндекс «серия приема штанга», «catch series» — только обучающие ролики Torokhtiy и посторонние | серии приёмов нет |
| `hollow_rock` (апгрейд) | Rutube «Hollow rock - Tonic CrossFit», «CrossFit DHP Gymnastics Series: Hollow Rock» — 640×360; Vimeo 164592825 (403); Rutube 1080p «Как правильно делать лодочку» — туториал с говорящей головой | HD-демонстрации нет; текущий 852×480 оставлен |
| `l_sit_rings` (апгрейд) | Rutube «уголок на кольцах» — 640×360 или верт. 1080×1920; VK/Rutube HD горизонтальных нет | горизонтального ≥720p нет; текущий верт. 720×1280 оставлен |

Недоступность YouTube: Piped/Invidious инстансы (`pipedapi.kavin.rocks` 403, `pipedapi.adminforge.de` 410,
`inv.nadeko.net`/`yewtu.be`/`iv.melmac.space`/`yt.oelrichsgarcia.de`/`invidious.materialio.us` — fetch failed,
`invidious.nerdvpn.de` 401), `cobalt`/dl-API зеркала и `youtube.com` из среды не отвечают.

## Изменённые файлы

- `assets-src/exercise-catalog-media/manifest.json` — +4 clip-ассета, обновлены 4 упражнения, удалены 3 неиспользуемых
  ассета.
- `assets-src/exercise-catalog-media/SHA256SUMS` — перегенерирован (773 строки).
- Новые файлы: `clip/bottom_up_carry_rt.mp4`, `clip/bent_arm_pullover_fps.mp4`, `clip/nofeet_snatch_rt.mp4`,
  `clip/push_jerk_rt.mp4`.
- Удалены: `talktofit/kettlebell-farmers-carry.mp4`, `clip/bent_arm_pullover_bili.mp4`,
  `clip/push_jerk_pause_bili.mp4`.
- `src/data/exercise-catalog-media.ts` — перегенерирован (773 ассета, 681 упражнение).
- `src/data/__tests__/exercise-media-manifest.test.ts` — `byKind` fallback-38: `{ talktofit: 11, clip: 20, musclewiki: 3,
  photos: 3, brick: 1 }` (`nofeet_snatch` talktofit → clip).
- `src/ui/screens/strength-sport/__tests__/ss-exercise-media-fallback-2026-12-27.test.tsx` — `push_jerk_pause` теперь
  `clip/push_jerk_rt.mp4` 1280×720, подпись `Rutube:`, EN-note без «vertical video».
- `docs/TRAINING-CATALOG-MEDIA-WAVE8-2026-12-27.md` — этот отчёт.

## Проверки

```text
node scripts/build-exercise-catalog-media-data.mjs --check
  → check OK: SHA256SUMS + src/data/exercise-catalog-media.ts соответствуют manifest.json (773 ассетов, 681 упражнений)
node scripts/sync-exercise-catalog-media.mjs --from-repo
  → from-repo OK: бандл 773 файлов, скопировано 4, без изменений 769, удалено устаревших 3, 202.22 MiB
node scripts/sync-exercise-catalog-media.mjs --check
  → check OK: 681 упражнений, бандл 773 файлов 202.22 MiB, внешних URL в UI-данных 0, TS/SHA синхронны
npx vitest run src/data/__tests__/exercise-catalog-media.test.ts \
  src/ui/screens/TrainingScreen_parts/__tests__/bb-exercise-media.test.tsx \
  src/data/__tests__/exercise-media-manifest.test.ts \
  src/ui/screens/strength-sport/__tests__/ss-exercise-media-fallback-2026-12-27.test.tsx
  → Test Files 4 passed (4), Tests 40 passed (40)
npm run type-check → tsgo --noEmit, exit 0
npx prettier --check (изменённые TS) → All matched files use Prettier code style!
```
