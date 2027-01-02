# UI v2 · Волна 34 — внешние 3D/2D/видео-доноры (VX-01…VX-05)

Дата: 2027-01-02. Ветка `main`. Закрыты VX-01 (Booca All Sports: fitness-пак как «ориентир»),
VX-02 (SportsReflector Open: 108 MP4-анимаций + постеры), VX-03 (form-faults / substitutions),
VX-04 (3D-атлас/движения — Windows-версия, скрипт+док), VX-05 (gauntlet-процесс).

> **Уточнение пользователя:** «бюджет видео не обязательно 4 мб, главное качество!!!» —
> ограничение 4 МБ снято: взяты полные наборы SportsReflector (108 MP4 + 108 постеров) и все
> 375 постеров Booca (оригиналы, без пережатия).

## VX-01 — Booca All Sports (fitness-пак, ориентир)

- `scripts/import-booca-fitness.mjs` (`--list`, `--dry-run`, `--fetch [--posters-max-mb M]
  [--generated-at YYYY-MM-DD]`): парсит `gallery/fitness*.md` (tier Verified/Partly backed/Calculated),
  `app/a/pakete/index.json` и JSON-шапки 8 `fitness_*.bin` (4-байтовый LE length + JSON: `n`, `fps`,
  `phasen`, `ding`, `frei`/`fest`; бинарные кадры не берутся), постеры webp — по умолчанию ВСЕ
  (оригиналы; мягкий предел 60 МБ не сработал).
- `src/data/booca/fitness-motions.json` (84 315 Б, детерминированный; sha256 `93071fa7…` совпал на
  повторном прогоне): **375 движений / 8 групп / 8 паков** (Verified 49, Partly 285, Calculated 41),
  `source` (провенанс: `marcohildebrandmh-ops/booca-all-sports`, Apache-2.0 + CC BY 4.0).
- `public/exercise-media/booca/` — `img/` **375 постеров (31 119 290 Б ≈ 29.68 МиБ)**,
  `index.json` (`downloadedAll: true`), `ATTRIBUTION.md`.
- `src/engines/studios/booca-reference.engine.ts`: `listBoocaMotions` (group/tier/query,
  нормализация регистр/ё→е), `boocaTierLabel` RU (Проверено / Частично подтверждено / Расчётная
  оценка), `boocaStats` (375/49/285/41/8), `boocaPhasesForPack`, `BOOCA_PROVENANCE`,
  `BOOCA_DISCLAIMER`.
- UI `ExerciseLabTechnique.tsx`: блок `data-booca-reference` — поиск, чипы тира/группы (44px,
  `aria-pressed`), карточки (до 24 + «Показано N из M») с `loading="lazy"`, паки с фазами/fps/
  кадрами/оборудованием, дисклеймер «ориентир; Calculated — расчётная оценка».
- Документ: `docs/VX-01-BOOCA-2027-01-02.md`.

## VX-02 — SportsReflector Open: 108 MP4 + постеры (полный набор)

- `scripts/import-sportsreflector.mjs` (`--data`, `--media [--max-mb M]`, `--all --out <dir>`,
  `--list`): по умолчанию `--media` качает **весь набор** (108 MP4 + 108 постеров, лимита нет;
  `--max-mb` — опциональный selective-режим); проверяет `ftyp`/`FFD8`; `--all --out` — для Windows.
- `public/exercise-media/sportsreflector/`: `videos/*.mp4` (108), `posters/*.jpg` (108),
  `index.json` (108 записей), `ATTRIBUTION.md` — **218 файлов, 31 944 098 Б ≈ 30.46 МиБ**
  (видео 26.22 МиБ, постеры 4.15 МиБ); slug сматчилось 108/108.
- `vite.config.ts`: `workbox.globIgnores` содержит `exercise-media/**` (вне PWA precache).
- `src/engines/studios/sportsreflector-reference.engine.ts`: `listSportsReflectorMedia`,
  `getSportsReflectorMedia`, `sportsReflectorMediaFor`; в UI `ExerciseLabCatalog.tsx`
  (`data-sr-reference`) — `<video preload="none" poster controls muted loop playsInline>` без
  автоплея, fallback-постер `loading="lazy"`.

## VX-03 — form-faults / substitutions (ориентир с источником)

- `src/data/sportsreflector/`: `form-faults.json` (**108 упражнений, 304 правила ошибок** с
  `detection_rule`, `coaching_fix`, `regression_slug`, `golden_rom_deg`), `exercise-substitutions.json`
  (**648 замен** с `similarity_score`/`biomechanical_rom_similarity`/`muscle_overlap_score`/`swap_tags`),
  `media-index.json`; `docs/sportsreflector/{CREDIT.md,LICENSE,README.md}` (CC BY 4.0).
- `src/engines/studios/sportsreflector-reference.engine.ts`: `listSportsReflectorExercises`,
  `getSportsReflectorExercise/Faults/Substitutions` (limit 5 по умолчанию, фильтр `swapTag`),
  `searchSportsReflector`, `movementPatterns`, `sportsReflectorStats`, `SPORTSREFLECTOR_PROVENANCE`.
- UI `ExerciseLabCatalog.tsx` (`data-sr-reference`): поиск по 108, выбор кнопками (44px), golden ROM
  (сустав → min–max, ROM°), ошибки (правило/коррекция/«Зона риска (ориентир)»/регрессия), до 5 замен
  со сходством и тегами, медиа, дисклеймер «Ориентир SportsReflector Open (CC BY 4.0); не диагноз и
  не автоматическая оценка техники».
- В скоринг/What-If данные **не встроены** как расчёт (только справочник-ориентир): golden ROM и
  правила — эвристики донора (MediaPipe), не физиология; подмена нашей оценки исключена.
- Документ: `docs/VX-02-03-SPORTSREFLECTOR-2027-01-02.md`.

## VX-04 — 3D-атлас/движения (Windows-версия)

- `scripts/sync-vx-desktop-assets.mjs` (`--list`, `--fetch [--out <dir>] [--max-mb M]`): 3 репозитория
  (`sportsreflector-open-pose-3d` 116 файлов/25.43 MiB, `open-anatomy` 812/17.56 MiB,
  `open-gym-animations` 222/30.58 MiB — всего 1150 файлов / 73.57 MiB); `--fetch` пишет только в
  разрешённую папку (по умолчанию `.tmp/vx-desktop-assets/`, `desktop/**`/`public/**`/`src/**`
  запрещены), атомарная загрузка + `manifest.json` (bytes/sha256) + `ATTRIBUTION.md`.
- Документ: `docs/VX-04-WINDOWS-ASSETS-2027-01-02.md` — подключение к Windows-приложению
  (`desktop/**`) за владельцем Windows-дорожки; `desktop/**` не тронут; полный `--fetch` не
  запускался (проверены `--list`, отказы при `--max-mb 10` и запрещённом `--out`).

## VX-05 — gauntlet-процесс

- `scripts/motion-gauntlet.mjs` (`--json`, `--report <path>`): все `src/data/biomechanics/motion-sim/*.spec.json`
  через `validate-motion-spec.mjs` + независимые проверки (фазы 0..100 без разрывов, кривые в
  `minDeg..maxDeg`, `lineOfAction === 'PULL'`, FULL_BODY 8/8, Booca-паки: `start<end`, в пределах
  duration = frames/fps, покрытие без разрывов), exit 1 только при `error`.
- Прогон: **24/24 spec ok, 375 движений, 8 групп, 8 паков; errors 0, warnings 0, infos 27** (info:
  визуальная проверка/независимый экзаменатор — не автоматизированы).
- Документ: `docs/MOTION-GAUNTLET-PROCESS-2027-01-02.md`.

## Гигиена репозитория

- `.gitignore`: `public/exercise-media/*` + `!public/exercise-media/booca/` и
  `!public/exercise-media/sportsreflector/` — новые медиа-паки (595 файлов: 377 booca + 218
  sportsreflector) коммитятся, прочие `public/exercise-media/*` остаются игнорируемыми.
- `vite.config.ts`: `globIgnores: ['mediapipe/wasm/**', 'exercise-media/**']` — PWA precache не растёт.
- **Вес `dist`/APK вырос на ≈60 МиБ** (Booca постеры 29.68 МиБ + SportsReflector 30.46 МиБ) —
  осознанное решение пользователя «главное качество»; медиа вне precache, ленивая загрузка
  (`loading="lazy"`, `preload="none"`).

## Проверки

| Команда | Результат |
|---|---|
| `node scripts/import-booca-fitness.mjs --fetch` | 375 движений / 8 групп / 8 паков; постеров 375/375 = 29.68 МБ; детерминированный sha256 |
| `node scripts/import-sportsreflector.mjs --data` / `--media` | 108 упражнений / 304 faults / 648 замен; 108 клипов + 108 постеров = 30.46 МБ; `ftyp`/`FFD8` 108/108 |
| `node scripts/sync-vx-desktop-assets.mjs --list` | 3 репо, 1150 файлов, 73.57 МБ |
| `node scripts/motion-gauntlet.mjs --json` | `ok: true`, 24/24 spec, errors 0, warnings 0, infos 27 |
| vitest волна 34 (6 файлов) | 78 тестов passed (`booca-reference` 21, `motion-gauntlet` 10, `exercise-lab-booca` 7, `sportsreflector-reference` 19, `exercise-lab-sportsreflector` 6, `lab-exercise-ui` 15 + прочие) |
| `npx tsgo --noEmit -p tsconfig.json` | exit 0 (39 с) |
| `he-verify.exe biomechanics` / `apk-design` | OK / OK |
| prettier `--check` (48 файлов волн 32–34) | clean |

## Остатки и риски (честно)

> **Доработка 02.01.2027 (волна 35, `UI-V2-WAVE35-LEFTOVERS-REPORT-2027-01-02.md`):** Booca — разобраны
> индивидуальные JSON-заголовки 375/375 блоков движений (свои `frames/fps/durationSec/phases/equipment/contactSec`,
> 375/375 с фазами; `fitness-motions.json` 247 047 Б); VX-03 — добавлена advisory-only карточка SportsReflector
> в «Дефектах»/What-If (39 алиасов, математика не менялась); проверены режимы скриптов `--media --max-mb`
> (5 клипов / 1.93 МБ), `--all --out` (108+108 / 30.56 МБ), `sync-vx-desktop-assets --fetch` (1 150 файлов /
> 73.78 МБ; `desktop/**` не тронут); визуальный QA новых блоков — 4 матрицы × 13/13 шагов, 0 ошибок.

- Booca: `phases` — общий цикл пака из JSON-шапки (не индивидуальные фазы каждого движения);
  `framesFree`/`framesFixed` — длины наборов индексов суставов `frei`/`fest` (66 значений), не кадры;
  бинарные кадры паков (≈19.84 МиБ), 3D-модель и Python-MCP не брались; `Calculated` (41) и
  `Partly backed` (285) — модельные/частичные оценки (везде «ориентир»); имена движений — EN.
- VX-02: видео 108 — оригинальные файлы донора (~26 МиБ); рост `dist`/APK ≈60 МиБ суммарно с Booca
  (осознанно); `--all --out` и `sync-vx-desktop-assets --fetch` (73.57 МиБ) не запускались.
- VX-03: данные — справочник-ориентир; в формулы скоринга/What-If не встроены (правила донора —
  эвристики, не физиология).
- VX-04: подключение 3D-атласа/движений в Windows-приложение — за владельцем Windows-дорожки
  (`desktop/**` не трогали).
- VX-05: визуальная часть («картинки») и независимый человек-экзаменатор не автоматизированы
  (info-findings); процесс описан.
- Визуальный браузерный QA новых блоков ExerciseLab (Booca / SportsReflector) не проводился —
  jsdom-тесты + guard.
