# ТА/стронгмен медиа — волна 5: реальные клипы бочки и камней (26.12.2026)

**Предыдущая волна:** `docs/TA-MEDIA-TALKTOFIT-CLIPS-WAVE-2026-12-26.md` (TalkToFit + первые 6 реальных
клипов Rutube).
**Задача:** закрыть остаток — реальные клипы для бочки (`keg_load`, `keg_over_bar`, `keg_toss`) и
камней (`atlas_stone_over_bar`, `natural_stone_shoulder`), проверить техническую корректность всего
контента и собрать `dist` с замером веса.

## Что сделано

### 1. Новые реальные клипы (kind `clip`)

| ref                     | источник / площадка                                                                                                   | отрезок                                   | упражнения                                                              | файл / параметры                                |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------- |
| `keg_toss_odysee`       | Odysee `@GreenHornMotorSports`: «some keg toss for conditioning after a strongman day #shorts #kegtoss…», claim `5cfbafaa…` | 3.2–9.4 с (6.2 с)                         | `keg_toss` (точно), `keg_over_bar` (`variant`: база — бросок без планки), `keg_load` (`variant`: база — подъём и бросок) | 608×1080 (вертикально, 60 fps), 2.19 MiB, постер 270×480; запечённая красная подпись «Keg toss for conditioning» сохранена |
| `manhood_stone_overbar_ia` | Internet Archive `2017ArnoldStrongmanClassicWeightOverBar4K` (Rogue Record Breakers 2017, Manhood Stone 560 lb через 4-футовую перекладину) | 35.5–42.5 с исходника (7.0 с)             | `atlas_stone_over_bar` (точно)                                          | 1280×540 (23.976 fps), 1.00 MiB, постер 480×202; угловых watermark нет, брендинг ROGUE в кадре |
| `stone_shoulder_asc_ia` | Internet Archive `2024-03-02-10-25-22` («2024 ARNOLD STRONGMAN CLASSIC DAY 2 FULL EVENT», Event 5 Stone Medley, камень 410 lb на плечо) | 5:16:27–5:16:36 (18987–18996 с стрима, 8.6 с) | `natural_stone_shoulder` (точно)                                        | 960×540 (30 fps), 1.12 MiB, постер 480×270; мелкие угловые логотипы IRON GAME/ROGUE и LED-арена сохранены |

- Все клипы перекодированы в H.264 yuv420p CRF 23 faststart, **без звука**, с атрибуцией в манифесте
  и подписи: «Odysee: «…» — @GreenHornMotorSports» / «Internet Archive: «…» — Internet Archive
  (archive.org/details/…) (реальный фрагмент …, без звука; атрибуция сохранена)».
- **Удалён неиспользуемый Brick-файл:** `brick/atlas_stones.mp4|.webp` — после перевода
  `atlas_stone_over_bar` и `natural_stone_shoulder` в реальные клипы (а `atlas_stone_load`/`stone_lift`
  уже были клипом Stoltman) он больше не используется.
- **Почему не взято:** Dailymotion «The Mountain breaks keg toss world record» (USA Today Sports, 2015) —
  CDN отдаёт 403/E030 (geo), embed тоже 403; Rutube-поиск по бочке — шум (пивоварение/игры);
  Rumble/Vimeo/OK/VK/Bilibili/Reddit — капча/418/403/412; Odysee claim_search — только этот шорт;
  IA-поиск по keg toss/WSM — подходящих keg-видео нет; `2017 Weight Over Bar` Hafthor — это мешок
  (bag over bar), не кега; SCL-копия 144p и портретные 206×426/310×640 отбракованы по качеству.

### 2. Техническая корректность контента

- **Аудит всех 91 видео** (`ffprobe` + 3 кадра 5%/35%/70%): h264/yuv420p, один видеопоток, аудио-потоков
  нет, размеры/длительность совпадают с манифестом, чёрных/пустых кадров нет — **0 проблем**.
- **Уточнены variant-пояснения RU+EN** (без изменения состава): `high_hang_snatch` — «рывок с виса (база
  для высокого виса)», `deficit_snatch` — «тяга рывковым хватом (база для рывка с дефицита)»,
  `circus_db_medley` — «цирковая гантель: жим одной рукой (база для серии жимов)».
- **Totals:** 121 упражнение = 28 `namnq` (27 видео) + 61 `brick` (43 видео) + 19 `talktofit` (12 видео) +
  13 `clip` (9 видео); 183 ассета (91 уникальное видео + 92 постера), все `bundle=true`;
  **31.49 MiB** (было 179 файлов / 27.30 MiB; +4.19 MiB). Variant-пояснений: 46 (brick 29, talktofit 9,
  clip 3, namnq 5).
- **Код/тесты/доки:** `scripts/sync-exercise-media.mjs` (`EXPECTED_KIND_COUNTS = { namnq: 28, brick: 61,
  talktofit: 19, clip: 13 }`, пути `clip/`, платформа clip по `sourceUrl` ↔ префиксу attribution,
  «личное использование» в лицензии, «реальный фрагмент»/«без звука» в подписи, kind ↔ каталогу),
  `src/data/exercise-media-{manifest,map,bundle}.ts` пересобраны, `sources.clip` в манифесте
  платформенно-нейтральный (ссылка `sourceUrl` — только в `manifest.json`), `ExerciseMedia.tsx`
  (комментарий), `exercise-media-manifest.test.ts` (5 тестов: 183/91/92, 13 clip ← 9 клипов,
  вертикальный/широкоформатный постер-аспект, лицензии/атрибуция платформ, attribution ↔ `sourceUrl` и
  счётчики Rutube 6/8, Odysee 1/3, Internet Archive 2/2), `ss-exercise-media-ui-2026-12-26.test.tsx`
  (11 тестов: + вертикальный `keg_toss` 608×1080 и широкий IA-клип `atlas_stone_over_bar` 1280×540),
  `e2e/ta-planner-smoke.mjs` (keg_load — clip-variant Odysee, atlas_stone_over_bar — IA-клип),
  `SKILL.md`, этот отчёт и `docs/TA-SM-PLANNER-LONG-TERM-HORIZON-2026-12-26.md`.

## Проверки

| Проверка                                             | Результат                                                                                                |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `node scripts/build-exercise-media-data.mjs --check` | OK: SHA256SUMS + 3 TS-файла соответствуют manifest.json (183 ассета, 121 упражнение)                      |
| `node scripts/sync-exercise-media.mjs --check`       | OK: 121 (namnq 28 / brick 61 / clip 13 / talktofit 19), видео 91 уник., бандл 183 / 31.49 MiB, TS/SHA ок |
| `node scripts/sync-exercise-media.mjs --from-repo`   | бандл 183 файлов, скопировано 6, без изменений 177, удалено устаревших 2, 31.49 MiB → public/exercise-media |
| Аудит 91 видео (ffprobe + кадры)                     | 0 проблем (кодеки/размеры/длительности/без звука/нет чёрных кадров)                                      |
| `npx vitest run` (медиа-тесты)                       | 16 passed (media-manifest 5 + media-ui 11)                                                               |
| `npx vitest run` (7 TA/media-файлов)                 | 49 passed (7 files)                                                                                      |
| `npm run type-check`                                 | exit 0, 0 ошибок                                                                                         |
| `npm run verify:apk-design`                          | OK (`all APK design markers in place`)                                                                   |
| `node e2e/ta-planner-smoke.mjs`                      | OK (vite dev): TA plan flow passed, 0 page/React errors                                                  |
| `vite build` + замер `dist`                          | exit 0 (2m31s): `dist` 842 файла / 348.43 MiB; `dist/exercise-media` 183 / 31.49 MiB; `dist/assets` 358 / 50.51 MiB; PWA precache 366 entries / 92.59 MiB |
| `npx prettier --check` (изменённые файлы)            | clean                                                                                                    |

## Остаточное / риски

- `keg_toss_odysee` — любительское вертикальное видео 608×1080 (60 fps) с запечённой красной подписью
  «Keg toss for conditioning» (не удаляем) и лицензией, не указанной в claim; атрибуция @GreenHornMotorSports.
  Это единственный доступный реальный бросок металлической кеги; конкурсный keg toss (Hafthor и т.п.) с
  этой машины недоступен (YouTube/Dailymotion заблокированы).
- `manhood_stone_overbar_ia`, `stone_shoulder_asc_ia` — Internet Archive (лицензия не указана, personal
  use), 540p, с сохранёнными мелкими логотипами вещания/брендингом события; в `atlas_stone_over_bar`
  кульминация (камень над перекладиной) — в последние ~0.5 с клипа.
- `clip` остаётся 480p+ (854/848/960/1280×540, один вертикальный 608×1080); `brick` и `talktofit` — 720×720.
- Бандл 31.49 MiB (+4.19 MiB); `vite build` прошёл (exit 0, 2m31s): `dist` 842 файла / 348.43 MiB,
  `dist/exercise-media` 183 файла / 31.49 MiB, `dist/assets` 358 / 50.51 MiB, PWA precache 366 entries /
  92.59 MiB. Полный `npm run build` с `sync-mediapipe-assets`/`sync-ocr-assets` не запускался, чтобы не
  перезаписать чужие WIP-файлы `public/mediapipe/wasm/*`; проверялся эквивалентный шаг `vite build` после
  `sync:exercise-media`.
- APK-сборка локально недоступна (нет Android SDK/Gradle) — только через
  `.github/workflows/android-apk.yml`.
