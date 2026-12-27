# Медиа основного каталога — волна 10 (MAG grip pulldown; закрытие Odysee-кандидата)

Дата: 28.12.2026 00:15 (Asia/Vladivostok; запуск волны — 27.12 20:15) · Вход: `assets-src/exercise-catalog-media/manifest.json` —
681 упражнение, 773 ассета, 204.96 MiB, 40 `variant: true` (9 целевых).

## Итог

- **1 точная замена**: `lat_pulldown_mag` → `clip/lat_pulldown_mag_ody.mp4` (720×900 верт., 10.07 с),
  снят `variant` (оставлен `note`/`noteEn` про вертикальное видео 720×900).
- **Ассеты: 773** (без изменения количества: +1 новый clip, −1 неиспользуемый `musclewiki/machine-neutral-pulldown-front.mp4`).
- **Бандл: 773 файла / 204.72 MiB** (было 204.96 MiB; −0.24 MiB).
- **Вариантов осталось 39** (было 40; целевых — 8).

## Что изменено

| catalogId | Было | Стало | Источник |
|---|---|---|---|
| `lat_pulldown_mag` | MuscleWiki `machine-neutral-pulldown-front` 1280×720 (variant: нейтральный хват двумя ручками) | **точно**: `clip/lat_pulldown_mag_ody.mp4` 720×900 (верт.), 10.07 с | Odysee `@genkiworkout` — «Lat pulldown using MAG grip» (описание: «I'm doing lat pulldowns using a grip called MAG»), claimId `d8205c08497f613436c5e23bdf9bc149b5aef987`, исходник 31.1 с, фрагмент 4.5–14.5 с: тяга верхнего блока сидя с MAG-рукоятью (нейтральный хват), 2 полных повтора; логотип MAG на рукояти и брендинг тренажёра сохранены |

Клип: H.264 (`libx264` CRF 22, yuv420p, 30 fps), `+faststart`, без звука; полный декод `ffmpeg -f null -` без ошибок;
кадры проверены (рукоять MAG, подтягивание к груди, контрольный возврат).

## Остальные 8 целевых `variant` (без изменений)

`bench_wide_db`, `depth_jump_lateral`, `push_jerk_pause`, `jerk_support`, `snatch_liftoff`, `dip_snatch`,
`split_pause`, `catch_series_ta` — точных ≥480p в доступных источниках не найдено (детали поиска — в
`docs/TRAINING-CATALOG-MEDIA-WAVE9-2026-12-27.md`; см. также ограничения площадок там же: YouTube/Piped/Invidious/
cobalt недоступны, Vimeo 401/403, VK — плеер только после входа, OK.ru поиск недоступен, Dzen — JS-шелл).
Субагенты-воркеры для дополнительного поиска в этом запуске не смогли стартовать (ошибка провайдера
«This workspace doesn't have OpenCode Go»), поэтому волна 10 выполнена вручную.

## Изменённые файлы

- `assets-src/exercise-catalog-media/manifest.json` — +1 clip-ассет (`clip/lat_pulldown_mag_ody.mp4`), обновлено
  упражнение `lat_pulldown_mag`, удалён неиспользуемый ассет `musclewiki/machine-neutral-pulldown-front.mp4`.
- `assets-src/exercise-catalog-media/SHA256SUMS` — перегенерирован (773 строки).
- Новый файл: `assets-src/exercise-catalog-media/clip/lat_pulldown_mag_ody.mp4`.
- Удалён: `assets-src/exercise-catalog-media/musclewiki/machine-neutral-pulldown-front.mp4` (использовался только
  `lat_pulldown_mag`).
- `src/data/exercise-catalog-media.ts` — перегенерирован (773 ассета, 681 упражнение).
- `src/data/__tests__/exercise-catalog-media.test.ts` — MuscleWiki `54 → 53` (заголовок и проверка).
- `docs/TRAINING-CATALOG-MEDIA-WAVE10-2026-12-27.md` — этот отчёт; `docs/TRAINING-CATALOG-FINAL-2026-12-27.md` —
  обновлены сводные числа (204.72 MiB, вариант 39, целевых 8).

## Проверки

```text
node scripts/build-exercise-catalog-media-data.mjs --check
  → check OK: SHA256SUMS + src/data/exercise-catalog-media.ts соответствуют manifest.json (773 ассетов, 681 упражнений)
node scripts/sync-exercise-catalog-media.mjs --from-repo
  → from-repo OK: бандл 773 файлов, скопировано 1, без изменений 772, удалено устаревших 1, 204.72 MiB
node scripts/sync-exercise-catalog-media.mjs --check
  → check OK: 681 упражнений, бандл 773 файлов 204.72 MiB, внешних URL в UI-данных 0, TS/SHA синхронны
npx vitest run (4 медиа-файла: exercise-catalog-media, bb-exercise-media, exercise-media-manifest,
  ss-exercise-media-fallback) → 4 files, 40 passed
npm run type-check → tsgo --noEmit, exit 0
npm run verify:apk-design → OK: all APK design markers in place
npx prettier --check (изменённые TS/MD) → All matched files use Prettier code style!
CI (GitHub): CI Pipeline для предыдущего коммита волны 9 (109cbdad7) — success (run 52105644336);
  android-apk.yml (workflow_dispatch, publish=false) run 52106929464 — success (prepare/build/release ✓,
  publish skipped; he-release-apk 434 045 740 Б, he-release-aab 434 303 754 Б, he-debug-apk 447 547 117 Б,
  he-web-bundle 414 677 891 Б); релиз не создавался (последний — v3.0.54).
```
