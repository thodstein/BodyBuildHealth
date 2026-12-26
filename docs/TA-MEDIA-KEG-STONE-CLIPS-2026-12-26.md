# ТА/стронгмен медиа — волна 5: реальные клипы бочки и камней (26.12.2026)

> **Обновлено 27.12.2026 (волна 6):** любительский вертикальный Odysee-клип `keg_toss_odysee` заменён на реальный конкурсный WSM 2010 (VK Video, 1280×720, 9.08 с); `keg_over_bar` теперь точный (не variant), `keg_load` — variant. Подробности: `docs/TA-MEDIA-KEG-VK-720P-2026-12-27.md`. Информация об Odysee ниже — историческая.

**Предыдущая волна:** `docs/TA-MEDIA-TALKTOFIT-CLIPS-WAVE-2026-12-26.md` (TalkToFit + первые 6 реальных
клипов Rutube).
**Задача:** закрыть остаток — реальные клипы для бочки (`keg_load`, `keg_over_bar`, `keg_toss`) и
камней (`atlas_stone_over_bar`, `natural_stone_shoulder`), проверить техническую корректность всего
контента, собрать `dist` и локальный debug APK с замером веса и сверкой содержимого.

## Что сделано

### 1. Новые реальные клипы (kind `clip`)

| ref                     | источник / площадка                                                                                                   | отрезок                                   | упражнения                                                              | файл / параметры                                |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------- |
| `keg_toss_odysee`       | Odysee `@GreenHornMotorSports`: «some keg toss for conditioning after a strongman day #shorts #kegtoss…», claim `5cfbafaa…` | 3.2–9.4 с (6.2 с)                         | `keg_toss` (точно), `keg_over_bar` (`variant`: база — бросок без планки), `keg_load` (`variant`: база — подъём и бросок) | 608×1080 (вертикально, 60 fps), 2.18 MiB, постер 270×480; запечённая красная подпись «Keg toss for conditioning» сохранена |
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
| `npm run build` (полный цикл, 26.12.2026)            | exit 0 (238.9s): `sync-ocr-assets` 0 copied / 16 up-to-date, `sync-mediapipe` wasm copied=1 / model up-to-date, `exercise-media` 183 / 31.49 MiB, `exercise-catalog-media` 211 / 44.39 MiB; vite 3m32s; `dist` 840 файлов / 348.43 MiB; `dist/exercise-media` 183 / 31.49 MiB; `dist/assets` 356 / 50.51 MiB; PWA precache 364 entries / 92.60 MiB (94 827.64 KiB) |
| `npx cap sync android` + `gradlew assembleDebug`     | `cap sync` OK (183 файла / 31.49 MiB в `android/app/src/main/assets/public/exercise-media`); `assembleDebug` **BUILD SUCCESSFUL** (5m30s); `app-debug.apk` 264 606 365 байт (252.35 MiB), sha256 `c2d2b67e…f877c3`; `apksigner verify` OK (v2, `CN=Health Engine`), `zipalign -c 4` OK, `versionCode 7` / `versionName 3.0.5`, `targetSdk 36` |
| Сверка APK с манифестом (zip + sha256)               | 1999 записей, 183/183 `exercise-media` совпали по bytes + sha256, missing 0 / mismatch 0 / extra 0; 3 новых клипа на месте, `brick/atlas_stones.mp4` отсутствует; 33 020 287 байт (31.49 MiB) |
| CI `android-apk.yml` (run `51896122508`, `publish=false`) | **success**: prepare/build/release OK, publish skipped (`977e2b246`, промежуточно `-Xmx4096m -XX:MaxMetaspaceSize=512m`); debug APK 281 213 586 байт (268.19 MiB), release APK 269 860 015 (257.36 MiB), AAB 256 227 790 (244.36 MiB), web-bundle 236 228 743 (225.29 MiB); оба APK подписаны v2 (`CN=Health Engine`), `zipalign -c 4` OK, `versionCode 3000050` / `versionName 3.0.50`; 183/183 `exercise-media` совпали по bytes + sha256 в debug, release, AAB и web-bundle |
| CI `android-apk.yml` (финальный конфиг, run `51903111684`, `publish=false`) | **success** (`7069e1e00`, `org.gradle.jvmargs=-Xmx4096m`): prepare/build/release OK, publish skipped; debug APK + signed release APK + AAB + web-bundle собраны, шаги `apksigner` в CI зелёные |
| Первый CI-прогон `51894648697` | `build` OK, `release` — **fail**: `java.lang.OutOfMemoryError: Java heap space` в `bundleRelease` (`AabFlinger`) при `org.gradle.jvmargs=-Xmx1536m`; фикс `android/gradle.properties` → `org.gradle.jvmargs=-Xmx4096m` (коммиты `977e2b246` → `7069e1e00`), локально `bundleRelease assembleRelease` — BUILD SUCCESSFUL (4m), AAB 255.29 MiB / release APK 268.3 MiB, 183/183; повторные CI run зелёные |
| Релиз `v3.0.50` (тег→CI run `51935814478`, `publish=true`) | **success**: prepare/release/build/publish OK (8m30s); GitHub Release `v3.0.50` (10:46:52Z): `app-release.apk` 288 699 890 Б (275.33 MiB) sha256 `d129d434…a56b0f`, `app-debug.apk` 301 926 137 Б (287.94 MiB) sha256 `51e62f6a…b1446b0`, `web-bundle-v3.0.50.zip` 255 058 451 Б (243.24 MiB) sha256 `592e1c8e…ddae6a6`, `HealthEngine-3.0.50-ios-unsigned.ipa` 264 035 711 Б; release APK v2 signed (`CN=Health Engine`), `zipalign -c 4` OK, `versionCode 3000050` / `versionName 3.0.50`, `targetSdk 36`; 183/183 `exercise-media` в debug/release APK и web-bundle; iOS run `51935814512` success |
| AVD-проверка (`bbh_api36`, headless)                 | release APK v3.0.50 установлен (`adb install -r -t -g` Success, `versionCode=3000050` / `versionName=3.0.50`), cold start 2045 ms; Тренировки → Планировщик → Стронг+TA → Библиотека (121 упражнение): поиск «keg» → 3 результата, открыт `keg_toss` → постер и воспроизведение (`MediaCodec video/avc`, кадр сменился, запечённая подпись видна); `FATAL EXCEPTION`/`AndroidRuntime` в logcat нет; скриншоты `%TEMP%\opencode\android\bbh-v3050-release-*.png` |
| `npx prettier --check` (код/тесты/скрипты/навык)     | clean (`docs/` в `.prettierignore`); `git diff --check` — exit 0                                         |

## Остаточное / риски

- `keg_toss_odysee` — любительское вертикальное видео 608×1080 (60 fps) с запечённой красной подписью
  «Keg toss for conditioning» (не удаляем) и лицензией, не указанной в claim; атрибуция @GreenHornMotorSports.
  Это единственный доступный реальный бросок металлической кеги; конкурсный keg toss (Hafthor и т.п.) с
  этой машины недоступен (YouTube/Dailymotion заблокированы).
- `manhood_stone_overbar_ia`, `stone_shoulder_asc_ia` — Internet Archive (лицензия не указана, personal
  use), 540p, с сохранёнными мелкими логотипами вещания/брендингом события; в `atlas_stone_over_bar`
  кульминация (камень над перекладиной) — в последние ~0.5 с клипа.
- `clip` остаётся 480p+ (854/848/960/1280×540, один вертикальный 608×1080); `brick` и `talktofit` — 720×720.
- Бандл 31.49 MiB (+4.19 MiB). Полный `npm run build` (26.12.2026) прошёл: exit 0 (238.9s), `dist` 840
  файлов / 348.43 MiB, `dist/exercise-media` 183 файла / 31.49 MiB, `dist/assets` 356 / 50.51 MiB, PWA
  precache 364 entries / 92.60 MiB. На момент запуска `public/mediapipe/wasm/*` уже совпадали с
  `node_modules` (0 отличий), `sync-ocr-assets` — 0 copied; чужие WIP-файлы не изменены.
- Debug APK собран локально (временный Maven-репозиторий в `%TEMP%` для `play-services-basement-18.3.0.aar`
  из-за сетевого SSL к `dl.google.com`; файлы репозитория не менялись): 252.35 MiB, 1999 записей, все 183
  медиа-ассета совпали с манифестом по sha256. Старый локальный debug APK (25.12.2026, 141.69 MiB; бэкап в
  `%TEMP%`, не релизный ассет) не содержал
  `exercise-media` вовсе; прирост +110.66 MiB — это весь текущий ассетный набор (наши 31.49 MiB + каталог
  44.39 MiB + mediapipe wasm/модели и др.), а не только волна 5. APK собран из рабочего дерева с чужими
  незакоммиченными изменениями на момент сборки; релизный APK опубликован в CI: тег `v3.0.50`, run
  `51935814478` (`publish=true`) — release/debug APK, web-bundle и unsigned IPA в GitHub Release (см. таблицу).
- `bundleRelease` с медиа-паком: при `org.gradle.jvmargs=-Xmx1536m` CI run `51894648697` падал с
  `OutOfMemoryError` в `AabFlinger`; в `android/gradle.properties` — `org.gradle.jvmargs=-Xmx4096m`
  (коммиты `977e2b246` → `7069e1e00`), с ним CI run `51903111684` и релизный `51935814478` зелёные.
- AVD-проверка выполнена (см. таблицу): release APK v3.0.50 установлен и запущен на `bbh_api36`, медиа
  `keg_toss` воспроизводится; Google Play-services AVD `bbh_verify36` проверен после фикса boot-watchdog
  (release v3.0.54: home открывается, см. `docs/BOOT-WATCHDOG-AUTH-FIX-2026-12-26.md`); физическое
  устройство и лицензионные ограничения контента — вне этого прогона.
