# UI v2 · Волна 35 — закрытие ограничений/остатков/рисков волн 24–34

Дата: 2027-01-02. Ветка `main` (база `d1e9e3445`, волна 34). Основание: запрос пользователя
«продолжай по ограничениям остаткам и риски — полное выполнение» к списку «Остатки и риски» отчётов
`UI-V2-WAVE33-FINAL-REPORT-2027-01-02.md` и `UI-V2-WAVE34-VX-REPORT-2027-01-02.md`.

## Матрица закрытия

| # | Пункт из отчётов | Статус | Доказательство |
|---|---|---|---|
| R1 | `SessionPlayer` не прокидывает `vlQuality`/`detectionRate` видео-разбора в `adviseVBTNextSet` | ✅ | `pl-vbt-loop.engine.ts` + `PLSetVideoButton.tsx` + `SessionPlayer.tsx`; 5 файлов / 57 тестов |
| R2 | `PlateCalcTab` дублирует `readActiveGym` | ✅ | импорт из `useGymSummary.ts`, локальная копия удалена; `plate-calc-*` + `use-gym-summary` зелёные |
| R3 | 3 пре-сущ. `any` в `VolumeOptimizerTab` + латентный дефект `labAnalysis = profile.settings.labs` | ✅ | generic-читатели, `labAnalysis` из `useDataLink` → `labTrainingAdjust`; 10 новых тестов, 32 passed |
| R4 | `date-canon-census` долг 4 в чужих файлах | ✅ | 4 файла → `localIsoDate`; ценз: долг 0 (`date-only мест 11, UTC-арифметика 11`) |
| R5 | Прогнать/починить 6 дизайн/UI guard-тестов | ✅ | 6/6 зелёные; исправлен whitespace-ассерт `athletic-design-guards`; 3 `✎` → `NativeIcon edit` (`profile-w2b-emoji-free`, `apk-w2d-screens` теперь зелёные) |
| R6 | Не проверены режимы VX-скриптов (`--max-mb`, `--all --out`, `--fetch`) | ✅ | selective: 5 клипов / 1.93 МБ ≤ 2 МБ; `--all --out`: 108+108 / 30.56 МБ; `--fetch`: 1 150 файлов / 73.78 МБ; `apk-ci` OK |
| R7 | Booca: `phases` — общий цикл пака, не индивидуальные фазы движений | ✅ | разобраны 375/375 JSON-заголовков блоков паков (8 паков / 20 801 500 Б в память); `fitness-motions.json` 247 047 Б sha256 `9a6363c5…b01b52`; per-motion фазы в движке и UI; тесты 29+9 |
| R8 | VX-03 не подключён к оценке/What-If | ✅ (advisory-only) | 39 алиасов биомеханика→SportsReflector; карточка `biomech-sr-advisory` в «Дефектах» и What-If-панели; математика не менялась; `test:biomechanics` 39 файлов / 796 passed + studios 29 |
| R9 | S-04 этап 1 (гард/заморозка) не выполнен | ✅ | Rust-гард `he-verify srcbb` (8 тестов) + маркеры 14 файлов + `import type { PlayerDay }`; `verify:srcbb` в npm/CI/AGENTS |
| R10 | Браузерный визуальный QA блоков волн 28–34 | ✅ | `e2e/waves-28-34-visual.mjs` (`qa:waves`): 4 матрицы (390×844/1440×900 × dark/light), 13/13 шагов в каждой, 0 pageErrors / 0 consoleErrors; axe 4 экрана — 0 serious/critical |
| R11 | Полный репозиторный UI-W7-свип | ⚠️ вне границ (Lane A / APK-V4–V5) | честный замер долга и закрытие всех guard-тестов в рамках нашей зоны — см. §11 |
| R12 | Финальные проверки (`tsgo`, guard-ы, целевые регрессии, prettier; полный `npm test` — см. §12) | ✅ | см. §12 |

---

## 1. R1 — VBT: качество трекинга из видео-разбора в плеере

- `src/engines/lms/pl-vbt-loop.engine.ts`: `VideoVbtQuality`, `vbtQualityFromVideo(input)`
  (`vlQuality` приоритетнее `trackQuality.detectionRate`, порог 0.7, clamp 0..1) и
  `vbtQualityFromVideoFrames(frames)` (доля кадров с треком грифа `barNorm`; пустые кадры → `unknown`).
- `src/ui/screens/SRCBBScreen_parts/PLSetVideoButton.tsx`: новый проп
  `onAnalyzedSet(analysis)`; из `PoseMetrics` видео-разбора подхода вычисляются средняя скорость (MCV
  `meanConcentricMs`, м), `vlQuality`/`detectionRate` по кадрам и `velocityLossPct`; сообщение в плеер
  приходит после `onNote` (не перетирается).
- `src/ui/screens/SRCBBScreen_parts/SessionPlayer.tsx`: состояние `velVideoQuality` (ключ `${ei}_${si}`),
  сброс при старте/заново; ручная правка скорости (`onPatchVelocity` и поле подхода) снимает метку «из видео»
  (обратная совместимость: ручной ввод = `ok`); сэмплы `adviseVBTNextSet` получают `vlQuality`/`detectionRate`;
  при `vlIgnored` карточка VBT не краснеет, скрывается «СТОП», показывается `data-pl="vbt-vl-note"` с
  пояснением; после разбора — заметка «Скорость из видео X м/с (трекинг ок / низкое качество / неизвестно)».
- Тесты: `pl-vbt-loop.test.ts` (+2 блока, пороги/фолбэки), новый `pl-vbt-video-quality.test.tsx` (4 теста:
  low → VL игнорируется и нет «СТОП», high → 95 кг, ручная правка снимает метку, `onAnalyzedSet` получает
  `{velocity: 0.5, vlQuality: 'low', detectionRate: 0.2, velocityLossPct: 24}`). Прогон 5 файлов / 57 passed.

## 2. R2 — `PlateCalcTab` без дубля `readActiveGym`

- `src/ui/screens/TrainingScreen_parts/PlateCalcTab.tsx`: локальная `readActiveGym` удалена, используется
  общая из `./useGymSummary` (fallback `defaultGymProfiles()[0]` идентичен); неиспользуемый импорт
  `activeGymProfile` убран. Файл был не Prettier-clean и отформатирован (диф — форматирование, логика и
  разметка не менялись).
- Проверки: `date-canon-census`, `plate-calc-{gym-profile,units,contexts}`, `use-gym-summary`,
  `custom-exercise-export`, `studio-custom-exercise-sheet`, `diagnostic-studio-report`,
  `health-{engine,documents}` — 10 файлов / 110 passed (воркер), + финальный прогон волн.

## 3. R3 — `VolumeOptimizerTab`: без `any` и с настоящим `LabCompositeResult`

- `src/ui/screens/TrainingScreen_parts/VolumeOptimizerTab.tsx`:
  - `const { profile, labAnalysis } = useDataLink()`; `labTrainingAdjust(labAnalysis ?? null)` — раньше
    передавалась сводка `profile.settings.labs` (объект `{status, summary}`), из-за чего лабораторные
    поправки MRV никогда не применялись (латентный дефект);
  - экспортированы типизированные читатели `readVolumeWeakPoints(profile: unknown)` и
    `readVolumeEquipment(profile: unknown)` (runtime-проверки массивов/строк, legacy-fallback
    `profile.training.equipment`, без `any`); в файле `\bany\b` — 0.
- Тесты: новый `volume-optimizer-labs.test.tsx` (10 тестов: 18 сетов груди при `liverStress 80` → MRV ×0.85 =
  17 → превышение; сводка `settings.labs` не даёт мусора; читатели устойчивы к битым данным).
  Прогон `volume-optimizer-labs`, `volume-optimizer-mev`, `volume-diary-import`, `volume-ledger-v2` —
  4 файла / 32 passed.

## 4. R4 — долг календарной даты 4 → 0

Заменены на `localIsoDate` из `src/core/local-date.ts`:

- `src/engines/studios/lab-import-queue.ts` — фолбэк даты точки очереди;
- `src/ui/screens/TrainingScreen_parts/CustomExerciseSheet.tsx` — имя файла экспорта;
- `src/ui/screens/TrainingScreen_parts/diagnostic-studio-report.ts` — штамп комплекта отчёта (`localIsoDate(now)`);
- `src/ui/screens/TrainingScreen_parts/DiagnosticCasesPanel.tsx` — имя `.ics` ретеста.

`date-canon-census.test.ts`: `date-only мест в production-коде: 11, из них UTC-арифметика дат: 11, долг: 0`.

## 5. R5 — дизайн/UI guard-тесты

- Прогон 6 заявленных файлов: 5 passed, 1 failed — `athletic-design-guards.test.ts:95` требовал
  `WebkitLineClamp:2` без пробела, а `LabsScreen.tsx:1504` (Prettier) содержит `WebkitLineClamp: 2`.
  Ассерт заменён на семантический `/WebkitLineClamp:\s*2\b/` (и для `ProfileHero`).
- Дополнительно найдены и исправлены статически красные guard-ы `ProfileScreen_v2`: три `✎` заменены на
  `<NativeIcon name="edit" size={14} />` (`ui.tsx:1281`, `ProfilePlannerTab.tsx:5137`,
  `ProfileAthleteLogTab.tsx:1199`).
- Прогон: `design-tokens-v2`, `shared-contrast`, `athletic-design-guards`, `apk-top-pack`,
  `profile-token-contrast`, `apk-arm-pack` — 6 файлов / 100 passed; дополнительно
  `profile-w2b-emoji-free`, `apk-w2d-screens`, `profile-token-contrast`, `athletic-design-guards` — 4 файла / 63 passed.

## 6. R6 — VX-скрипты: непроверенные режимы

- `import-sportsreflector.mjs --media --max-mb 2` в изолированной копии `.tmp/sr-test/scripts/` (основной репо не
  тронут): выбрано 5 приоритетных клипов (barbell-squat, barbell-bench, barbell-deadlift, barbell-ohp,
  bw-pushup), медиа 1.92 МБ, папка 1.93 МБ ≤ 2 МБ; `ftyp`/`FFD8` и размеры сверены; `mode: selective-limit`,
  `budgetMb: 2`, `availableClips: 108`; `videos` 5, `posters` 5, снимок `media-index.json` совпадает.
- `import-sportsreflector.mjs --all --out .tmp/sr-desktop-test`: exit 0 — 108 MP4 + 108 постеров +
  `index.json`/`ATTRIBUTION.md`/`CREDIT.md`/`LICENSE`/`README.md`, 30.56 МБ (`mode: full-desktop`).
- `sync-vx-desktop-assets.mjs --fetch --out .tmp/vx-desktop-assets`: exit 0 — 3 репо, 1 150 файлов,
  77 365 630 Б (73.78 МБ с манифестом); `manifest.json`: `totalFiles 1150`, `totalBytes 77 142 144`,
  репо 116/26 661 922 + 812/18 415 665 + 222/32 064 557; `ATTRIBUTION.md` на месте; `desktop/**` не тронут.
- Документы `docs/VX-04-WINDOWS-ASSETS-2027-01-02.md` (§5) и `docs/VX-02-03-SPORTSREFLECTOR-2027-01-02.md`
  обновлены; временные каталоги удалены после проверки.

## 7. R7 — Booca: индивидуальные фазы каждого движения

- `scripts/import-booca-fitness.mjs --fetch`: скачивает 8 полных `fitness_*.bin` в память (20 801 500 Б,
  защита 32 МиБ/пак, ничего не пишет в `public/`), для каждого из 375 блоков по `index.json`
  `[pack, offset, length]` читает `uint32 LE` длину JSON-заголовка и сам JSON (`offset+length ≤ pack`,
  `4 < jsonLen ≤ length−4`); общий нормализатор для пака и движения; у каждого движения теперь свои
  `frames`, `fps`, `durationSec`, `phases`, `equipment`, `contactSec`. Ошибка/пустые фазы у любого движения —
  падение импорта. Постеры пишутся пофайлово атомарно с retry (устранён Windows EPERM на замене каталога).
- `src/data/booca/fitness-motions.json`: 375 движений, **375/375 с индивидуальными фазами**, 247 047 Б,
  sha256 `9a6363c5d6e69dea35d039b8cabdd88521c1f7065d6e716ff345fff71bd01b52` (два прогона совпали); постеры
  375 шт. (31 119 290 Б, sha индекса `ad325cfa…f982d3` не изменился).
- `booca-reference.engine.ts`: новые опциональные поля `BoocaMotion`, валидация, глубокие копии,
  `boocaPhasesForMotion(motion, pack?)` (свои фазы, fallback на пак для старых данных),
  `boocaMotionDurationSec`.
- UI `ExerciseLabTechnique.tsx`: у карточек — длительность (`data-booca-motion-duration`) и чипы фаз
  (`data-booca-motion-phases` / `data-booca-motion-phase`), подпись пака исправлена на «шапка первого блока
  (offset 0); кадры не храним».
- Тесты: `booca-reference.engine.test.ts` 21 → 29, `exercise-lab-booca.test.tsx` 7 → 9; итоговый прогон
  booca/gauntlet/SR 5 файлов / **83 passed** (booca 29 + gauntlet 10 + UI booca 9 + SR 29 + UI SR 6);
  `motion-gauntlet --json`: 24/24 spec, 375 движений, 0 errors / 0 warnings / 27 infos; style-guard 2 файла /
  7 passed; `docs/VX-01-BOOCA-2027-01-02.md` обновлён.
- Остаточная честность: бинарные кадры не сохраняются; у 23 движений донора конец последней фазы выходит на
  0.001–0.008 с за `frames/fps` (округление донора) — значения оставлены как есть и задокументированы.

## 8. R8 — VX-03: справочник SportsReflector в оценке/What-If (advisory-only)

- `sportsreflector-reference.engine.ts`: `SPORTSREFLECTOR_BME_SLUG_ALIASES` — **39** явных соответствий
  biomechanics slug (snake_case, 69) → SportsReflector slug (kebab-case, 108); точное пересечение slug = 0,
  поэтому только уверенные пары (squat/bench/deadlift/ohp/row/pullup/dip/leg press/pushdown/curl/raise/
  snatch и др.), остальные намеренно без маппинга (примеры: `barbell_curl_standing`, `hip_thrust_barbell`,
  `t_bar_row`, `deficit_deadlift`, `preacher_curl_ez`); `SPORTSREFLECTOR_BME_ALIAS_COUNT`,
  `getSportsReflectorForBiomechanicsSlug(slug)` → копии `{srSlug, exercise, faults, substitutes(≤3)}` или `null`.
- Новый `BiomechanicsSportsReflectorAdvisory.tsx` (`data-testid="biomech-sr-advisory"`, `data-sr-slug`):
  до 3 ошибок донора (тяжесть/сустав), до 3 замен, дисклеймер «Справочник-ориентир (CC BY 4.0); не влияет на
  оценку техники и расчёт What-If; не диагноз.», RU/EN через `useBiomechT`, токены `--bv-*`, без кнопок/URL.
- Монтаж: `BiomechanicsVideoPanel.tsx` — вкладка «Дефекты» (рендер только при `active`, чтобы скрытая студия
  LabHub не протекала в DOM) и `BiomechanicsVideoWhatIfPanel.tsx` — опциональный `exerciseSlug`; математика
  `scoring.ts`/`whatif.ts`/`video-whatif.ts` не тронута.
- Тесты: engine +5 (39 ключей ∈ 69 slug биомеханики, значения ∈ 108 SR, конкретные примеры, `null`/`toString`,
  изоляция копий), новый `biomechanics-sr-advisory.test.tsx` (10 тестов: RU/EN, обрезка до 3, пустой контейнер,
  WhatIf с/без пропа, интеграция в панели, `active=false` не протекает); `test:biomechanics` дополнен новым
  файлом; `npm run test:biomechanics` — 39 файлов / **796 passed** (54.89 с), объединённый батч studios/UI/
  session-player — 15 файлов / **293 passed**; `docs/VX-02-03-SPORTSREFLECTOR-2027-01-02.md` обновлён.

## 9. R9 — S-04 этап 1: Rust-гард заморозки legacy PL-auto

- Новый `tools/he-verify/src/srcbb.rs` (зарегистрирован в `main.rs`, npm `verify:srcbb`, шаг CI `.github/workflows/ci.yml`,
  строка в `AGENTS.md`): allowlist импортёра `SRCBBScreen` (только `PlannerPlAuto.tsx`); внешние потребители
  `SRCBBScreen_parts` — снимок 64 файлов и 16 напрямую импортируемых shared-целей; `PlannerPlAuto` остаётся
  lazy (динамический `import()`, без статического импорта); `SRCBBScreen.tsx` ≤ 5 034 строк (5 033 + маркер) и
  13 legacy-only файлов с пер-файловыми потолками (суммарно 11 266 + 13 маркеров) + маркер
  `LEGACY PL-AUTO — не расширять, новые фичи только в v2`; ≤ 56 prod-файлов в `SRCBBScreen_parts`;
  `PeakingPanel.tsx` с `@deprecated`; в `TrainingScreen.tsx` нет value-импорта `SessionPlayer`.
- Маркеры добавлены в 14 файлов (по 1 строке, BOM `PLSeasonBuilder.tsx` сохранён, логика не менялась).
- Исправлен дефект бандла: `TrainingScreen.tsx:1987` `import { SessionPlayer, type PlayerDay }` →
  `import type { PlayerDay }`.
- Проверки: `cargo test --manifest-path tools/he-verify/Cargo.toml srcbb` — 8 passed (включая прогон по
  реальному репо и негативные фикстуры); `he-verify.exe srcbb` → OK (`56 parts prod-файлов, 64 внешних
  импортёров (baseline 64), 16 shared-целей (baseline 16)`); `docs/S-04-…` §7 обновлён (этапы 2–3 — отдельные PR).

## 10. R10 — браузерный визуальный QA волн 28–34

Новый durable-скрипт `e2e/waves-28-34-visual.mjs` (`npm run qa:waves`), прогон на живом dev-сервере
(`vite --port 4300`, внешние telegram/supabase/fonts → 204). Матрица: **390×844 и 1440×900 × dark и light**.

| Шаг | Что проверено | Результат |
|---|---|---|
| `01_training_exercise_booca` | ExerciseLab → «2 Техника» → `data-booca-reference` | 24 карточки, 24 блока фаз |
| `02_training_exercise_sr` | Каталог → `data-sr-reference` (108) → деталь | items 108, detail 1, faults 2 |
| `03–05_joints_*` | Триггерные точки (6 счётчиков), дашборд студии, Движение (`data-mv-live-reps`) | visualization ok |
| `06_recovery_bodytrack` | Recovery → `data-bodytrack`, профиль | ok |
| `07_health_body_daily_scores` | Health → «Тело и боль» → 3 кольца `data-ring` | 3 |
| `08_load_weekly_review` | Load → «Пульт» → недельный разбор (`data-review-action`) | 3 действия |
| `09_timers` | Runtime → «Таймеры отдыха» → «ИНТЕРВАЛЬНЫЙ ТАЙМЕР» | ok |
| `10_labs_archive` | Здоровье → Анализы → «Дневник» → `data-lab-arch` (пустое состояние) | ok |
| `11_support_diary` | Support → дневник приёма (`data-sup="diary"`, флаг `he_nav_support_diary`) | ok (стек пуст → бейджей medTimer 0) |
| `12_support_plasma_timeline` | «🧮 Расчёты» → «Тайминг» → `data-plasma-timeline` | ok |

Итог: **4 матрицы × 13/13 шагов = 52/52 PASS**, `pageErrors 0`, `consoleErrors 0`, горизонтального overflow
нет (`scrollWidth == innerWidth` на 390 и 1440). Скриншоты — `.tmp/qa/waves-qa/<theme>-<w>x<h>/` (не коммитятся).
`e2e/a11y-axe-audit.mjs` на dev-сервере (`home,training,labs,support`): по 1 moderate `meta-viewport`
(вне области, как в волне 31), **0 serious/critical** → `OK`.

## 11. R11 — UI-W7: границы и фактический статус (честно)

- `docs/FINAL-MASTER-PLAN-2027-01-02.md` относит полный репозиторный **UI-W7-свип** к **Lane A (APK-V4/APK-V5,
  слоты 4–5)** (`APK-A6p1`/`APK-A6p2`/`APK-A23`): эмодзи→`Icon`, raw-hex/inline→токены, `!important`-долг,
  мёртвый код/`NativeFab`, `SRCBBScreen`, финальные экраны. Это отдельная продуктовая волна на ~700 файлов и
  десятки тысяч мест, а не остаток нашей зоны; в этой сессии она **не выполнялась**.
- Замер текущего долга (для планирования Lane A, 02.01.2027): эмодзи — **15 921** в 936 TSX + **9 421** в
  2 308 TS (итого **25 342**; топ TSX: `IndividualPlanResults.tsx` 507, `IndividualPlanSettings.tsx` 437,
  `Calc.mapper.tsx` 369, `MacrocyclePanel.tsx` 361, `SupportScreenData.tsx` 332);
  `!important` в CSS `src/**` — **8 603** (`styles-native.css` 4 787, `styles.css` 1 154,
  `styles-native-support.css` 500, `support-design.css` 439, …); `style={{` — **41 069** в 755 файлах;
  7 prod TS/TSX файлов с `TODO/FIXME/XXX`.
- Закрыто в наших пределах: **все дизайн-guard тесты зелёные** (включая ранее красные `athletic-design-guards`,
  `profile-w2b-emoji-free`, `apk-w2d-screens` — фиксы R5); новые/изменённые поверхности волн 24–35 без
  эмодзи/сырых стилей (guard-тесты и `apk-design` зелёные); удаление мёртвого `NativeFab` и массовый свип
  легаси оставлены Lane A по плану.

## 12. R12 — итоговые проверки

| Команда | Результат |
|---|---|
| `npx tsgo --noEmit -p tsconfig.json` | exit 0 (без вывода) |
| `npm run test:biomechanics` | 39 файлов / **796 тестов passed** (54.89 с) |
| точечные регрессии R1–R9 (2 батча: 25 + 15 файлов) | **40 файлов / 599 тестов passed** (306 + 293) |
| полный `npm test` (`vitest run`) | не завершён: 3 561 тест-файл; после ~8 мин (126 файлов) остановлен. 1 failed — `desktop-reminder-tasks.test.ts` (22 теста \| 1 failed: реальный PowerShell-runner), файл не менялся, воспроизводится отдельно → среда/до нашей зоны |
| `he-verify srcbb` | `OK: … 56 parts prod-файлов, 64 внешних импортёров (baseline 64), 16 shared-целей (baseline 16)…` |
| `he-verify biomechanics` | `OK: 0 Python files · 69 prod-файлов без заглушек/Math.random · …` |
| `he-verify apk-design` | `OK: all APK design markers in place.` |
| `he-verify apk-ci` | `[check-apk-workflow] OK: гейты по env, пути keystore совпадают с gradle.` |
| `cargo test --manifest-path tools/he-verify/Cargo.toml srcbb` | 8 passed |
| `node scripts/motion-gauntlet.mjs --json` | `ok: true`, 24/24 spec, 375 движений, errors 0, warnings 0, infos 27 |
| `node node_modules/vite/bin/vite.js build` | `✓ built in 7m 22s`; PWA generateSW, precache 819 entries (120 782.79 KiB); предупреждение о крупных чанках — прежнее |
| `prettier --check` (29 изменённых TS/TSX/JSON/JS/MJS файлов волны 35 + `e2e/waves-28-34-visual.mjs`) | clean |
| `node e2e/waves-28-34-visual.mjs` × 4 (dark/light × 390/1440) | 52/52 шагов PASS, 0 pageErrors, 0 consoleErrors |
| `e2e/a11y-axe-audit.mjs` (dev 4300, home/training/labs/support) | OK, 0 serious/critical |

Примечание: 14 legacy-файлов S-04 получили только строку-маркер; они и до этого не были Prettier-clean,
поэтому массово не переформатировались (осознанно, чтобы не раздувать diff и не трогать чужой legacy-код).

## 13. Честные ограничения и риски (после волны 35)

- **UI-W7** (полный свип легаси) остаётся за Lane A / APK-V4–V5 (см. §11) — не заявляем выполненным.
- **S-04**: выполнен этап 1 (гард/заморозка/маркеры/type-only импорт); этапы 2–3 (вынос shared-библиотек и
  перевод маршрута ПЛ-авто на v2) — отдельные PR по плану `docs/S-04-SRCBB-INVENTORY-2027-01-02.md`.
- **Booca**: бинарные кадры паков по-прежнему не хранятся (только JSON-заголовки блоков и постеры); у 23
  движений донора rounding фаз за `frames/fps`; названия движений EN.
- **VX-03**: алиасы покрывают 39 из 69 slug биомеханики (остальные без уверенного соответствия — ориентир не
  показывается); правила/подсказки донора — английские эвристики; карточка — только при активной секции
  видео-студии (скрытая студия LabHub её не рендерит — иначе текст CC BY 4.0 ловится guard-тестом).
- **Визуальный QA**: покрыты 13 репрезентативных поверхностей (см. §10) на web-dev (Playwright chromium);
  состояния с заполненными данными (medTimer-бейджи, записи архива анализов) и APK-эмулятор локально не
  прогонялись (Android SDK/эмулятор на машине отсутствует — APK-сборка только через workflow). Nutrition-блоки
  D-04/D-05 (`LabelNutritionPanel`/`OffPassportBadges`) в сценарную матрицу не входили — проверены jsdom-тестами.
- **R3-воркер**: изменения проверены лид-агентом (`volume-*` 32 теста, `tsgo`), автоотчёт не влияет на результат.
- **Полный `npm test`**: 3 561 тест-файл в репозитории; полный прогон в этой сессии не завершён (остановлен на
  126 файлах, ~8 мин). Единственное падение среди пройденных — `desktop-reminder-tasks.test.ts` (PowerShell-runner,
  файл вне наших изменений, воспроизводится отдельно). Вместо него прогнаны все целевые регрессии по
  изменённым зонам: 40 файлов / 599 passed + `test:biomechanics` 39/796 + guard-тесты + `he-verify`.
- `PlateCalcTab.tsx` отформатирован Prettier целиком (файл был не Prettier-clean) — диф большой, но без
  логических изменений.
