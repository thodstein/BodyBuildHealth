# Основной каталог тренировок — волна 3: реальные клипы + Brick 3D (26.12.2026)

> **Обновлено 27.12.2026 (волна 6):** любительский вертикальный Odysee-клип `keg_toss_odysee` заменён на реальный конкурсный WSM 2010 (VK Video, 1280×720, 9.08 с); `keg_over_bar` теперь точный (не variant), `keg_load` — variant. Подробности: `docs/TA-MEDIA-KEG-VK-720P-2026-12-27.md`. Информация об Odysee ниже — историческая.

**Связь:** `docs/TRAINING-EXTERNAL-SOURCES-ANALYSIS-PLAN-2026-12-25.md` (P1-1 медиа),
`docs/TRAINING-CATALOG-MEDIA-EXPANSION-2026-12-26.md` (501 упражнение), `docs/TRAINING-CATALOG-MEDIA-REPORT-2026-12-26.md`.

## Итог

- **Покрытие: 512 / 681 упражнений (75.2 %)** — было 501; +5 реальных клипов и +6 Brick 3D-клипов.
- **Новые kind в пайплайне основного каталога:** `clip` (реальные видеофрагменты Rutube/Odysee/IA, без звука,
  атрибуция источника в подписи) и `brick` (3D-анимации 720×720 `brickgym.app`, без watermark);
  поддержаны `variant` + `note`/`noteEn` («базовая демонстрация: …» в подписи `ExerciseMedia`).
  Расширены `scripts/sync-exercise-catalog-media.mjs` (`--check`/`--from-repo`/`--pull-upstream`),
  `scripts/build-exercise-catalog-media-data.mjs`, `src/ui/screens/TrainingScreen_parts/ExerciseMedia.tsx`, тесты.
- **+5 реальных клипов (kind `clip`, exact, из ТА/стронгмен-пака `assets-src/exercise-media/clip/`, sha256 сверены):**
  `atlas_stone_over_bar` ← `manhood_stone_overbar_ia` (IA), `car_deadlift_side` ← `car_deadlift_side_scl` (Rutube),
  `keg_toss` ← `keg_toss_odysee` (Odysee), `natural_stone_shoulder` ← `stone_shoulder_asc_ia` (IA),
  `truck_pull` ← `truck_pull_tula` (Rutube). В `public/exercise-catalog-media/clip/` только видео (без постеров —
  основной каталог постеры не использует), подпись = атрибуция источника + «не эталон техники».
- **+6 Brick 3D (`brick/`, 720×720, 30 fps, без звука, faststart, sha256/bytes в манифесте, 29–109 КБ):**
  `renegade_row` ← `kettlebell-alternating-renegade-row` (variant: с гирями попеременно),
  `farmers_walk_heavy` ← `dumbbell-farmers-walk` (variant: база), `clean_pull_v2` ← `barbell-clean-pull`,
  `pin_press` ← `barbell-pin-press`, `pin_press_high` ← `barbell-pin-press` (variant: высота упоров),
  `farmer_hold` ← `dumbbell-farmers-hold`. Файлы взяты из уже скачанного ТА-пака (`assets-src/exercise-media/brick/`,
  сверка sha256 при копировании) — оригинал `brickgym.app` сейчас отдаёт медиа на ~0.4–0.5 КБ/с.

## Как искали (Brick 807 упражнений)

- Автоматические кандидаты по 180 непокрытым упражнениям → ручной разбор + проверка страниц
  `brickgym.app/en/exercises/<slug>/` и `VideoObject contentUrl` (JSON-LD): **24 кандидата**,
  из них **принято 19** (11 точных + 8 честных «базовых» вариантов с RU/EN-пояснением), отклонено 5
  (не то движение/снаряд: `hub_pinch`≈plate pinch, `pullup_typewriter`≠side-to-side, `bent_arm_pullover_delt`≈dumbbell pullover,
  `cable_rotation`≈woodchop; `atlas_stone_over_bar` уже закрыт точным clip).
- Применено 6 (см. выше). **13 принятых Brick-клипов не скачаны**: origin `brickgym.app/media/ex/*` жёстко
  троттлит (~17 КБ за 40 с на соединение; 13 параллельных — ~0.5 КБ/с суммарно; частичные файлы 16–20 КБ лежат в
  `%TEMP%\opencode\catalog-expand\brick-dl/`). Кандидаты и скрипт докачки:
  `%TEMP%\opencode\catalog-expand\brick-accepted.json`, `brick-dl-parallel.mjs` (запустить при нормальной сети):
  `curl_21s`←barbell-21s-curl, `chinup_weighted`←weighted-chin-up, `situp_weighted`←weighted-sit-up,
  `clap_pushup`←plyometric-push-up, `hollow_rock`←hollow-rock, `ring_pullup`←ring-pull-up,
  `cable_tricep_kickback`←cable-triceps-kickback, `band_tricep`←band-triceps-pushdown,
  `front_lever_tuck`←front-lever-hold (variant), `l_sit_rings`←l-sit (variant), `ring_fly`←suspension-chest-fly (variant),
  `tricep_extension_bar`←cable-lying-low-pulley-triceps-extension (variant),
  `lat_pulldown_mag`←cable-close-grip-lat-pulldown (variant).

## Что осталось без медиа (169 – 13 = 156)

- Нет точного проверенного соответствия в просмотренных каталогах (TalkToFit 680, Brick 807, namnq 143,
  LibreFit фото): олимпийские варианты (паузы/дефицит/вис/блоки рывка и взятия, швунги/толчки),
  стронгмен-базы без точных клипов (sandbag/keg/shield/husafell/circus db/overhead carry/viking press),
  мобилити (couch stretch, pancake stretch, banded distraction), редкие варианты тренажёров/поясов.
  Список — `%TEMP%\opencode\catalog-expand\brick-unmatched.json` (156 id; без 13 Brick-кандидатов).
- Вариант на будущее: GymVisual GIF 180×180 (© Gym visual, как в TA-паке `gymvisual`) — низкое качество;
  реальные фрагменты Rutube/Odysee/IA для стронгмена; рендер TalkToFit при появлении новых клипов.

## Проверки

| Проверка | Результат |
| --- | --- |
| `node scripts/build-exercise-catalog-media-data.mjs --check` | OK (613 ассетов, 512 упражнений) |
| `node scripts/sync-exercise-catalog-media.mjs --check` | `OK: 512 упражнений, бандл 613 файлов 80.75 MiB, внешних URL 0, TS/SHA синхронны` |
| `node scripts/sync-exercise-catalog-media.mjs --from-repo` | OK (`613 файлов → public/exercise-catalog-media`) |
| Vitest `exercise-catalog-media.test.ts` + `bb-exercise-media.test.tsx` | **14 тестов passed** (5 + 9; добавлены clip/brick/variant-проверки) |
| `npm run type-check` / `npm run verify:apk-design` / Prettier | exit 0 / OK / OK |
| Коммит/пуш | `aadc9b2a0 feat(training-media): clip/brick kinds, 5 real strongman clips + 6 Brick 3D clips (512 exercises) with variant notes and tests` |
