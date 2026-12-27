# Тренировочный каталог — финальное закрытие остатков (медиа 681/681, описания, интеграция, биомеханика)

Дата: 27.12.2026 · Вход: 27.12.2026 09:00 (`/max`): закрыть остаток медиа основного каталога (512/681 на старте),
поднять описания, интегрировать упражнения в планировщик и Лабораторию упражнений, добавить вкладки
«Армрестлинг» и «Армлифтинг» в биомеханику, затем закрыть все оставшиеся хвосты (кроме смешения чужих
файлов в уже запушенном коммите — история не переписывалась).

## Итог

| Область | Факт |
|---|---|
| Медиа основного каталога | **681/681** упражнений, **773** ассета, **204.72 MiB** (старт: 512/681) |
| Вариантов (`variant: true` + `note`/`noteEn`) | **39** (было 51; 8 точных замен в волне 7, 2 — в волне 8, 1 — в волне 9, 1 — в волне 10; апгрейды качества/ориентации) |
| Описания FULL (681) | `technique` min **101**, avg **184.7**, `<100` — **0**, дублей — 0, пустых `comments` — 0 (avg 124.6) |
| Описания ARM (167) | `technique` min **100**, avg **187.3**, `<100` — **0**, дублей — 0, пустых `comments` — 0 (avg 130.3) |
| Exercise Lab | **843** упражнения = 681 основной + 162 ARM-only (ARM 167, пересечение 5 id), фильтр источника, бейдж ARM |
| ТА/SS-планировщик | библиотека **159** (было 121), медиа-паритет **159/159** (121 SS-карта + 38 fallback на основной каталог) |
| Биомеханика | **9** секций: добавлены «🤼 Армрестлинг» и «🏋️ Армлифтинг» |
| Сборка | `npm run build` exit 0, `dist` 2008 файлов / 537.57 MiB, precache 384 записи / 94.99 MiB (медиа в precache — 0) |
| Браузерный QA | `REPORT_OK=true` на 390×844 и 1440×900 (каталог 843/681/162, ARM-карточки, 10 медиа-проверок, overflow/console — 0) |

## 1. Медиа основного каталога (681/681)

Распределение по видам (упражнений): namnq 108, oed 15, photos 140, talktofit 264, brick 13, clip 80, musclewiki 54,
jefit 5, wger 2 → **681**.

Волны и коммиты:

- **b17d6c847** (волна 5): 512 → **647/681** (+135), новые kind `musclewiki` (45), `wger` (2), `jefit` (4), `oed` (15),
  `clip` (59 фрагментов 6–10 с без звука) + `keg_over_bar`; 10 упражнений — variant/base с `note`+`noteEn`.
- **9e9628bce** (волна 6): 647 → **681/681** (+34): 8 `clip`, 8 `musclewiki`, 2 `jefit`, 5 `talktofit`, 1 `brick`
  переиспользован; 20 упражнений закрыты базовой демонстрацией с `variant: true` и честными RU/EN-примечаниями.
  (В этот коммит попали и уже застейдженные файлы другой параллельной сессии — история не переписывалась.)
- **5f3721b79** (вес бандла): wger-оригиналы 1920×1080/60 fps (2 файла, 25.64 MiB) перекодированы локально в
  **1280×720 H.264 30 fps без звука** (9.97 MiB, −15.67 MiB); бандл 210.37 → **194.23 MiB**. В манифесте
  `transcoded: true`; `--check` его валидирует, `--pull-upstream` такие ассеты не докачивает. Дополнение в
  `docs/TRAINING-CATALOG-MEDIA-WAVE6-2026-12-27.md`.
- **4e8275192** (волна 7): 8 из 20 `variant`-целей заменены на **точные** демонстрации (сняты `variant`/`note`):
  `kroc_row` (Bilibili/Bodybuilding.com, 1280×720), `chinup_weighted` (MuscleWiki 1607, 1280×720),
  `bent_arm_pullover_delt` (Bilibili, 852×480), `l_sit_rings` (Bilibili, 720×1280 верт.), `hollow_rock` (Bilibili,
  852×480), `clean_segment` (Bilibili/CrossFit 中国, 1280×720), `batwing_row` (Bilibili/OPEX, 1280×720),
  `bear_complex` (Bilibili/Mike Rashid, 1280×720). Удалены 2 неиспользуемых ассета (`jefit/90.gif`,
  `talktofit/barbell-clean-and-press.mp4`); ассетов **772**, бандл **199.96 MiB**. Отчёт:
  `docs/TRAINING-CATALOG-MEDIA-WAVE7-2026-12-27.md`.
- **bde56b2be** (волна 8): **2 точные замены** — `bottom_up_carry` (Rutube/Trenda Coach, 1280×720, 8.63 с) и
  `nofeet_snatch` (Rutube/Алексей Семилетов, 1280×720, 6.6 с), сняты `variant`/`note`; **апгрейд** `bent_arm_pullover_delt`
  852×480 → **1280×720** (Rutube/FitProSport, 10.47 с); **апгрейд ориентации** `push_jerk_pause` — вертикальный
  720×1280 → горизонтальный **1280×720** (Rutube/Trenda Coach, 9.0 с, остаётся `variant` + note без «вертикального»);
  +4 clip, −3 неиспользуемых ассета → **773 ассета / 202.22 MiB**, вариантов **41**. Отчёт:
  `docs/TRAINING-CATALOG-MEDIA-WAVE8-2026-12-27.md`.
- **волна 9** (27.12 20:15): **1 точная замена** — `double_pause_jerk` (Rutube/Евгений Богачёв, «Толчок с груди с
  паузой в подседе и ножницах», 1280×720, 10.6 с; сняты `variant`/`note`); **апгрейды** — `hollow_rock` 852×480 →
  **1920×1080** (Rutube/Paradiso CrossFit, 6.8 с), `jerk_support` верт. 1080×1920 → гориз. **1280×720** (общий
  ассет, variant с уточнённым note); +2 clip, −2 неиспользуемых → **773 ассета / 204.96 MiB**, вариантов **40**.
  Отчёт: `docs/TRAINING-CATALOG-MEDIA-WAVE9-2026-12-27.md`.
- **волна 10** (28.12 00:15, запуск 27.12 20:15): **1 точная замена** — `lat_pulldown_mag` (Odysee @genkiworkout,
  «Lat pulldown using MAG grip», 720×900 верт., 10.07 с; снят `variant`, оставлен `note` про вертикальное видео);
  −1 неиспользуемый `musclewiki/machine-neutral-pulldown-front.mp4`, +1 clip → **773 ассета / 204.72 MiB**,
  вариантов **39**, MuscleWiki 54 → 53. Отчёт: `docs/TRAINING-CATALOG-MEDIA-WAVE10-2026-12-27.md`.

Оставшиеся 8 целевых `variant: true` (честные базовые демонстрации с `note`/`noteEn`, точных ≥480p не найдено):
`bench_wide_db`, `depth_jump_lateral`, `push_jerk_pause` (точный pause jerk есть только в VK без анонимного
плеера), `jerk_support`, `snatch_liftoff`, `dip_snatch`, `split_pause`, `catch_series_ta` (плюс 31 вариант прошлых
волн = 39) — что именно искали и почему не заменили, см. таблицы в `TRAINING-CATALOG-MEDIA-WAVE7/8/9-2026-12-27.md`.

## 2. Описания упражнений

- **668aeb23c**: 329 коротких `technique` в `src/core/exercise-catalog.ts` (54–99 → 133–208 симв.) и 68 в ARM
  (`exercise-catalog-arm.ts` 14 + `arm-exercise-expansion.ts` 54) переписаны на 2–3 предложения (setup → движение →
  коучинговый акцент/безопасность); заполнены 13 пустых `comments`, усилены слабые. Терминология армрестлинга/
  армлифтинга сохранена, литерал `<=120` в `wrist_curl_belt` и `(DOH)` в `rolling_thunder` оставлены (на них
  опираются тесты).
- **3e1083668**: 9 оставшихся коротких `technique` (62–98 симв.) в `exercise-catalog-ta-supplement.ts` (TA/SS
  supplement) переписаны → FULL min **101**, `<100` — **0**, дублей нет.
- Медицинских цифр/дозировок не добавлялось.

## 3. Интеграция в планировщик и Лабораторию упражнений

- **Exercise Lab** (`fc1716eba`): новый чистый модуль `src/core/exercise-catalog-lab.ts` —
  `EXERCISE_LAB_CATALOG` = `EXERCISE_CATALOG_FULL` (681) + ARM-only (162) = **843**, дедуп по id (приоритет
  основного каталога; пересечение 5 id: `wrist_curl_db`, `wrist_roller`, `zottman_curl`, `hub_pinch`,
  `reverse_curl_cable`), `getLabExerciseById`, `getLabSubstitutes`, `canLabReplace`, `isArmOnlyLabExercise`.
  `ExerciseLabCatalog/Merged/Technique/Prescription/ProSubstitute/Compare/Pro/Shared` переведены на объединённый
  каталог: фильтр источника «Все (843) / Основной каталог (681) / Армрестлинг и армлифтинг (ARM-only) (162)»
  (chips 44 px, `aria-pressed`), бейдж «🤼 ARM», русские подписи ARM-паттернов (`cupping`, `pronation`, `side_press`,
  `grip_crush` и др.), замены ARM строятся из ARM-каталога; выбранное ARM-упражнение работает в шагах 1–4,
  автогенератор плана остаётся на пуле FULL (681). `EXERCISE_CATALOG_FULL` и медиа-карта (681/681) не менялись.
- **ТА/SS медиа-паритет** (`6d41e7026`): после расширения библиотеки 121 → **159** 38 новых упражнений не имели
  SS-медиа; `src/ui/screens/strength-sport/ExerciseMedia.tsx` получил fallback на `EXERCISE_CATALOG_MEDIA_MAP`
  (35 видео + 3 пары фото `photos`; 14 variant с `note`/`noteEn`, `data-fallback="catalog"`), паритетный тест
  обновлён: 121 SS-карта + 38 fallback = 159/159. Поведение 121 прежних упражнений не изменено.
- **Поиск «＋ Упражнение»** (`6326a062c`): ранжирование точных/префиксных совпадений выше подстрок — при 159
  упражнениях запрос «snatch» больше не выпадает за лимит 12 (раньше `snatch` стоял 14-м после `*_snatch`).
- **ARM-лист замен** (волна 5): все 167 ARM-упражнений в листе замен; **алиасы +6** (`exercise-alias-map.ts`):
  «Присед ТА», «Прыжки на box», «Выпрыгивания», «Сгибание/Сгибания обратным хватом», «Жим-разводка» → PL-whitelist
  нерезолвленных имён сократился 8 → 2 («Опциональная тяга», «Опциональная тяга (см. инстр)»); тесты
  `pl-path-hygiene` и `pl-second-path` обновлены (нерезолвленный кейс — на `cycle-07`, `golovinsky-8` теперь
  резолвится и ловит запрещённый паттерн `squat`).
- **Биомеханика** (волна 5): в `BiomechanicsLabHub` добавлены ленивые секции **«🤼 Армрестлинг»** (8 векторов,
  техники hook/toproll/press, рычаги, слабые точки `ARM_BIOMECH`, чек-лист плечевой кости, профилактика) и
  **«🏋️ Армлифтинг»** (17 дисциплин/снарядов, хваты/мышцы, калькуляторы 1ПМ/%WR/попыток/кривой удержания,
  антропометрия кисти, условия замера, правила/фолы) на `src/data/arm-biomechanics-wrestling.ts` /
  `arm-biomechanics-armlift.ts` и ARM-движках; секций 7 → 9.

## 4. Финальные проверки (после всех изменений)

```text
npm run type-check                                   → CI (GitHub, чистое дерево): exit 0 в CI Pipeline
  (52057071452, 52057863698, 52066234175). Локально — 3 ошибки только в чужом untracked
  WIP-файле src/engines/biomechanics/clip-edit.ts (не в git, к нашим файлам отношения нет)
node scripts/build-exercise-catalog-media-data.mjs --check
  → check OK: SHA256SUMS + src/data/exercise-catalog-media.ts соответствуют manifest.json (773 ассетов, 681 упражнений)
node scripts/sync-exercise-catalog-media.mjs --check
  → check OK: 681 упражнений, бандл 773 файлов 202.22 MiB, внешних URL в UI-данных 0, TS/SHA синхронны
node scripts/sync-exercise-catalog-media.mjs --pull-upstream
  → докачано 0, уже на месте 772 (на волне 7), ошибок 0
npx vitest run src/data/__tests__/exercise-catalog-media.test.ts \
  src/ui/screens/TrainingScreen_parts/__tests__/bb-exercise-media.test.tsx → 2 files, 26 passed
npx vitest run (медиа после волны 8: exercise-catalog-media, bb-exercise-media, exercise-media-manifest,
  ss-exercise-media-fallback) → 4 files, 40 passed
npx vitest run <14 файлов Exercise Lab: exercise-lab-*, lab-*, training-library-*, lib-filter-toggle,
  manual-full-catalog-parity, rest-hooks-native>                       → 14 files, 176 passed
npx vitest run src/engines/strength-sport/__tests__ src/ui/screens/strength-sport/__tests__
  → 343 files, 4296 passed
npx vitest run src/engines/bb/__tests__/bb-catalog-consistency.test.ts src/engines/strength-sport/__tests__ \
  exercise-lab-full-parity / exercise-lab-arm-catalog / manual-full-catalog-parity → 226 files, 3222 passed
npm run test:biomechanics                            → 15 files, 314 passed
npm run verify:biomechanics                          → OK (52 prod-файла, 32 упражнения, 35 костей / 107 пучков, ...)
npm run verify:apk-design                            → OK: all APK design markers in place
npm run verify:apk-ci                                → OK: гейты по env, пути keystore совпадают с gradle
npx vitest run src/engines/bb/__tests__                 → 339 passed | 4 skipped (343),
  3909 passed | 20 skipped, 0 failed
npx vitest run src/engines/lms/__tests__                → 98 files / 1704 passed
npx vitest run src/engines/arm/__tests__                → 193 files / 2776 passed
npm run build                                        → exit 0; dist 2008 файлов / 537.57 MiB (до волны 8);
  dist/exercise-catalog-media 772 файла / 199.96 MiB; precache 384 записи / 94.99 MiB (медиа в sw.js — 0)
zip -Optimal dist                                    → 390.78 MiB (до волны 8)
CI Pipeline (GitHub)                                  → success: dbbe399ad (52057071452), ac88c2a9c (52057863698),
  bde56b2be / волна 8 (52066234175) — verify, type-check, BB/TA/Combat-тесты, Build, Playwright E2E smokes, bundle
android-apk workflow_dispatch (52066923952, publish=false — релиз не публиковался, publish job skipped):
  release job ✓ → he-release-apk artifact 431 133 279 Б (411.16 MiB zip) ~ APK ≈ 432–433 MiB (коэфф. v3.0.54);
  he-release-aab 431 391 277 Б; he-web-bundle 411 741 395 Б (392.67 MiB zip);
  build (debug APK) ✗ — Assemble debug APK упал на Maven Central 429 (kotlin-stdlib-jdk8 2.2.0), инфраструктурный сбой
```

Браузерный QA (`%TEMP%\opencode\catalog-media\qa-final2\qa-catalog-arm-media.cjs`, Playwright 1.62 + Chrome 159
headless, `vite preview` из `dist`): `REPORT_OK=true` на 390×844 и 1440×900.

- Каталог: чипы источника `Все (843)`, `Основной каталог (681)`, `Армрестлинг и армлифтинг (ARM-only) (162)`;
  ARM-only — 162 карточки, у всех бейдж «🤼 ARM», карточка раскрывается (техника/комментарии, 996 симв.);
  основной каталог — 0 ARM-бейджей; поиск ARM-упражнения «Сгибание кисти через ремень» находит и раскрывает его.
- Медиа (10 упражнений): `kroc_row` (clip 1280×720), `chinup_weighted` (musclewiki 1280×720),
  `l_sit_rings` (clip 720×1280), `batwing_row` (clip 1280×720), `clean_segment` (clip 1280×720),
  `leg_press_wide` (wger 1280×720), `ab_rollout_feet` (oed WebP 512×384), `keg_toss` (clip 1280×720),
  `squat` (namnq 1280×720), `band_pull_apart_overhead` (musclewiki 1280×720, variant-помета «базовая
  демонстрация» — есть только у него). Подписи с атрибуцией и «не эталон техники», fallback не показывался.
- Overflow: `documentElement.scrollWidth == innerWidth` (390/390, 1440/1440), нарушений нет; pageerror 0,
  console error 0 (внешний шум telegram/supabase отфильтрован — по 2 на вьюпорт); mediaFailed 0
  (1 `net::ERR_ABORTED` на wger — штатный разрыв range-запроса при размонтировании карточки).
- Артефакты: `%TEMP%\opencode\catalog-media\qa-final2\` (`qa-report.json`, `qa-run.log`, скриншоты обоих вьюпортов).

## 5. Что осталось / риски

- **39 `variant: true`** всего, из них **8 целевых** после волны 10 (`bench_wide_db`, `depth_jump_lateral`,
  `push_jerk_pause`, `jerk_support`, `snatch_liftoff`, `dip_snatch`, `split_pause`, `catch_series_ta`) — честные
  базовые демонстрации с RU/EN-`note`, не 1:1; точных видео ≥480p не нашлось (Bilibili/Rutube/OK/Dailymotion/
  Internet Archive/Vimeo/VK/Odysee/Yandex Video; YouTube и Piped/Invidious/cobalt из среды недоступны —
  подробности в `TRAINING-CATALOG-MEDIA-WAVE8/9-2026-12-27.md`).
- `l_sit_rings` (верт. 720×1280) — в допуске ≥480p, `note` про вертикальное видео; `hollow_rock` обновлён до
  1920×1080, `bent_arm_pullover_delt` — до 1280×720, `lat_pulldown_mag` — точное MAG-демо 720×900. Логотипы/титры
  источников сохранены.
- **APK измерен в CI** (`android-apk.yml` workflow_dispatch, publish=false, run 52106929464, 27.12 22:14):
  prepare ✓, build (debug APK) ✓ — Maven 429 на этот раз не повторился, release ✓, publish skipped. Артефакты:
  `he-release-apk` 434 045 740 Б (413.94 MiB zip) → сам APK ≈ **436 MiB** (по коэффициенту v3.0.54 290.25 МБ APK /
  275.82 МБ артефакт), `he-release-aab` 434 303 754 Б, `he-debug-apk` 447 547 117 Б, `he-web-bundle` 414 677 891 Б;
  рост к v3.0.54 (276.80 MiB) ≈ **+57%** из-за медиа-бандла ~205 MiB; релиз не публиковался (v3.0.54 — latest).
  Локально APK не собрать (нет java/gradle/ANDROID_HOME); `android/app/src/main/assets/public` (gitignored) обновляет
  CI через `npm run build:native`.
- Prettier: 5 legacy-файлов Exercise Lab и `exercise-catalog-ta-supplement.ts` отформатированы (`ac88c2a9c`,
  только форматирование; тесты 191 passed) — теперь prettier-clean; `manifest.json` — кастомный 1-пробельный JSON
  (пишется скриптами, не prettier).
- В коммит `9e9628bce` (волна 6) попали уже застейдженные файлы другой параллельной сессии (risk/labs/support/ui);
  коммит `ec83e9e5c` включал и prettier-переформатирование двух bb-тестов из рабочего дерева. История не
  переписывалась.
- Чужие незакоммиченные изменения в рабочем дереве (risk/clinical, manual-планировщик, mediapipe и др.) не
  трогались.

## 6. Коммиты этой сессии

`b17d6c847` (волна 5: медиа 647/681, описания, интеграция, биомеханика) · `9e9628bce` (волна 6: 681/681 +
чужие staged-файлы) · `5f3721b79` (wger transcode, 194.23 MiB) · `668aeb23c` (397 technique) · `6d41e7026`
(SS media fallback 159/159 + LMS-тесты) · `fc1716eba` (ARM → Exercise Lab, 843) · `4e8275192` (волна 7: 8 точных
замен, 772 файла / 199.96 MiB) · `ec83e9e5c` (bb-тесты: P2-7 на push_pull_2, мок isDesktopApp) · `6326a062c`
(ранжирование поиска add-exercise) · `3e1083668` (9 TA/SS supplement technique) · `dbbe399ad` (CI fix: byKind
SS-fallback после волны 7) · `ac88c2a9c` (prettier Exercise Lab + supplement) · `bde56b2be` (волна 8: 2 точные
замены + 2 апгрейда, 773 файла / 202.22 MiB) · `ad20aecf2` (этот отчёт) · `109cbdad7` (волна 9: точный
double_pause_jerk + 2 апгрейда, 204.96 MiB, вариант 40).
