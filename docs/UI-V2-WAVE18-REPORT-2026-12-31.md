# Волна 18 — UI-W2a «Сегодня» и Профиль (hero + subnav) на Lumen Ledger v2 (31.12.2026)

Отчёт о выполнении волны UI-W2a из `docs/MASTER-PLAN-2026-12-30.md` §8.4 / §9 (волна 18) поверх оболочки
волны 17 (UI-W1) и дизайн-системы волны 16 (UI-W0). Закрыто: экран «Сегодня» (web/TG — новая v2-лента;
APK — PRO-лендинг на токенах v2), Профиль — hero-обложка и поднавигация (вкладки W2b–W2c — следующие подволны).
Все проверки — в §3; QA/контраст — в §4.

## 1. Зафиксированные решения

- **Веб/TG «Сегодня» — новая v2-лента в потоке `.lx-shell-content`** (раньше корень был `position: fixed; inset: 0`
  и верх уходил под фиксированный ContextBar). Состав: hero-обложка (`HeroImg` + градиентный скрим + `ScreenHeader`,
  всегда тёмная полоса в обеих темах), `StatRuler` (3–5 показаний: тренировки, ккал, вода, симптомы, приверженность —
  последняя только при активных назначениях), 4 секции **чек-ин / тренировка / питание / здоровье** и плитки быстрых
  действий (те же 6, что в Quick Sheet «＋») + переходы Профиль · Магазин · Статьи.
- **Данные — только из `dashboard-today-model.ts`** (строго read-only): чек-ин `he_daily_metrics` (+ подтяжка
  сон/вес/пульс из дневников через `getTodayMetric`), тренировки `he_workout_log_v2` + живая сессия
  `he_workout_active_v1`, питание — **канон `nutrition_diary_v2`** с read-only фолбэками `nutrition_diary` и
  `he_food_log` (миграция дневника дашбордом НЕ запускается), вода `he_water_log`, цели
  `he_plan_kbju_targets` → `custom_targets_v1` → профиль (вода — через единый `resolveWaterTargetMl`), здоровье —
  `readHealthHubReadings` + симптомы/приверженность/взаимодействия (`he_drug_warnings`). Нет данных → `null` /
  `hasData=false` (честные пустые состояния), сбой источника → `degraded[]`.
- **Обновление без перезапуска**: слушаем `DASHBOARD_TODAY_EVENTS` (`he-diary-updated`, `he-water-updated`,
  `he-workout-finished`, `he-workout-close`, `he-active-session-changed`, `he-weight-updated`, события тренера,
  `storage`), `focus` и `visibilitychange`.
- **Ошибка/пустота**: `role="alert"` при полном сбое чтения с кнопкой «Повторить»; баннер «Часть данных недоступна»
  со списком источников при `degraded`; пустые состояния секций с подсказкой. Загрузка экрана — штатный `Suspense`
  оболочки (чтение localStorage синхронное, поэтому внутреннего спиннера нет — честно, без имитации).
- **APK (PRO-лендинг)**: структура и контракты (`dashboard-native`, `dashboard-first-run`, `workout-exec-pro`,
  `athletic-design-guards`) сохранены: обложка `contain` сверху, 3 статистики дня, умная CTA, карусель 8 разделов,
  трио, алерты, PTR, виджет-диплинки. Изменено: `Icon` (kit v2) вместо `NativeIcon`, реактивная локаль `useLocale` +
  `pick`, **`kcalToday` из канона `nutrition_diary_v2`** (раньше только legacy `he_food_log` после миграции давал
  ложные «0 ккал» и «Записать питание»), v2-токены вместо navy-стекла (тёмная/amoled/светлая темы, карточки
  `--surface-1`, чернила `--ink`, скрим по теме).
- **Профиль (hero + subnav)**: `Icon` вместо `NativeIcon`, эмодзи `✨` и текстовые стрелки `→` заменены на
  `chevronRight`/`chevronLeft`; подписи на скриме подняты до 0.72 alpha; hero-обложка остаётся тёмной во всех темах
  (исправлен светлый режим: имя профиля было тёмным `--pf-text` на тёмной обложке), карточки/поднавигация — v2
  поверхности, pill-CTA, фокус-кольца `--focus-ring`, подписи быстрых переходов в 2 строки. Все инлайн-хуки и
  data-атрибуты, которые читают профильные тесты, сохранены.
- **Оболочка**: `NAV_TARGETS.health = { tab: 'health' }` — кнопка «Открыть здоровье» ведёт в хаб (раньше
  `resolveNavTarget('health')` падал в `home`). P3-хвосты волны 17: `PaletteLoading` закрывается по Esc/клику по
  фону; тест mount-эффекта `pendingV2Id` (`exercise-lab-v2-bridge`).

## 2. Изменения по файлам (R1…R10)

| R# | Что | Файлы |
| --- | --- | --- |
| R1 | Аудит волны 17: скан на заглушки/TODO/пустые catch/console.log по правкам волны (чисто; легаси `any`/`console.error` в `ProfileHero`/`ProfileScreen_v2` — до волны), P3-фиксы `PaletteLoading` (Esc/клик) и тест `pendingV2Id` | `src/ui/shell/AppChrome.tsx`, `src/ui/screens/TrainingScreen_parts/__tests__/exercise-lab-v2-bridge.test.tsx` |
| R2 | Web/TG «Сегодня» на v2: обложка `HeroImg` + `ScreenHeader`, `StatRuler`, 4 секции (чек-ин/тренировка/питание/здоровье), алерт критических взаимодействий, degraded/error-состояния, плитки Quick Sheet (6) + разделы (3), вода +250 мл через `logQuickWater`, живые обновления, RU/EN | `src/ui/screens/DashboardScreen.tsx` |
| R3 | Модель «Сегодня»: read-only показания (чек-ин, тренировки/живая сессия, питание v2 + legacy-фолбэки, вода, цели, здоровье) и `degraded` по источникам | `src/ui/dashboard-today-model.ts` |
| R4 | APK PRO-лендинг: `Icon`, `useLocale`/`pick`, канон питания v2, v2-скрим; контракты и deep-link логика сохранены | `src/ui/screens/DashboardScreen.native.tsx` |
| R5 | Профиль: hero + subnav — `Icon`, без эмодзи/стрелок текстом, контраст подписей; тесты 15 файлов/170 зелёные без правки | `src/ui/screens/ProfileScreen_v2/ProfileHero.tsx`, `src/ui/screens/ProfileScreen_v2/ProfileScreen_v2.tsx` |
| R6 | CSS v2: `styles.css` §127.16 (+§127.16.2 полировка) — `.lx-home*`, профиль (hero/карточки/subnav/фокус); `styles-native.css` §127.16 — `.native-home*`, профиль, токены `--lx-hero-*`/`--lx-home-shade` (все селекторы `html.app-native`, без raw-акцентов; blur не добавлен) | `src/styles.css`, `src/styles-native.css` |
| R7 | `NAV_TARGETS.health` (хаб «Здоровье») | `src/App.tsx` |
| R8 | Тесты: новые `dashboard-today-model` (22), `dashboard-today-model-degraded` (1), `dashboard-v2` (9), `dashboard-v2-states` (2); осознанно обновлена web-ветка `dashboard-native` (+ тест приверженности без отметок), `design-tokens-v2` (+ guard native solid-поверхностей); существующие dashboard/profile/workout-exec-pro/guards зелёные | `src/ui/__tests__/dashboard-today-model.test.ts`, `dashboard-today-model-degraded.test.ts`, `dashboard-v2.test.tsx`, `dashboard-v2-states.test.tsx`, `dashboard-native.test.tsx`, `src/ui/kit/__tests__/design-tokens-v2.test.ts` |
| R9 | Проверки (см. §3–4) | — |
| R10 | Документация: этот отчёт + `docs/DESIGN-V2.md` (§6 QA, §7 волны) + анализ Booca AllSports (§7) | `docs/DESIGN-V2.md`, `docs/UI-V2-WAVE18-REPORT-2026-12-31.md`, `docs/BOOCA-ALLSPORTS-ANALYSIS-2026-12-31.md` |

### 2.1. Раунд исправлений по ревью (P1/P2/P3)

- **P1 — битый JSON/недоступное хранилище молча становились «пусто»**: `readJsonState` различает «ключа нет» и
  «ошибка чтения/парсинга»; `readDashboardToday` помечает в `degraded` источники `checkin` (`he_daily_metrics`,
  дневники веса/сна/АД), `training` (`he_workout_log_v2`, `he_workout_active_v1`), `nutrition`
  (`nutrition_diary_v2`/`nutrition_diary`/`he_food_log`), `water` (`he_water_log`) и `health` (ключи хаба, симптомы,
  взаимодействия). Тесты на битый JSON обновлены и расширены; баннер «Часть данных недоступна» теперь достижим
  в реальном приложении.
- **P1 — выдуманная «Приверженность 100%» без отметок**: модель считает приверженность по фактическим отметкам
  приёма активных назначений за 7 дней (`readAdherenceSummary`); нет отметок — `adherence7d: null` (показание и
  строка в секции скрыты). В APK `readHomeAlerts.adherence: number | null`, `small` алерта собирается из
  `symptomMeta` (▲/▼ без «приверженность», если данных нет). Тесты: без назначений / активное без отметок /
  50% / 100% / native-алерт.
- **P2 — цели воды и КБЖУ не совпадали с дневником**: `readTargets(today)` использует `readPlanForDiary()` +
  `resolveDayTargetsForDate({date, plan, flatTargets, customTargets})` (дневная цель активного плана, рефид,
  алиасы `p/f/c/fat`) и передаёт план в `resolveWaterTargetMl` (приоритет `waterCalc` плана). Тест: активный план
  (2300/170/3.1 л) важнее плоских и своих целей.
- **P2 — «Сохранён» при пустой карточке чек-ина**: `hasData` считается только по отображаемым полям; в секции
  добавлена «Крепатура»; при `savedToday && !hasData` показывается «Чек-ин сохранён» с подсказкой. Тесты модели
  и экрана.
- **P2 — `.screen h2` перебивал заголовки секций**: §127.16.3 поднимает специфичность
  (`.lx-home .lx-home-sec__title`, `.lx-home .lx-home__section-title`, `!important` для цвета против
  `styles-athletic`), теперь 19/18px serif/margin 0 реально применяются.
- **P2 — старый blur на v2-поверхностях APK**: §127.16 добавляет `backdrop-filter: none !important` для
  `.native-home-stat/-rail-item/-alert/-tile` и карточек Профиля; guard в `design-tokens-v2.test.ts` проверяет
  solid-правила.
- **P3 — 5-е показание линейки на 390px**: `StatRuler` получил `tabIndex={0}` (фокусируемая скролл-область,
  стрелки прокручивают к «Приверженности»), фокус-кольцо в §127.16.3, тест на 5 показаний + `tabindex="0"`.
- **P3 — тяжёлое чтение модели на APK-лендинге**: `readHomeDayCounts()` читает только сессии и ккал (без
  здоровья/хаба/целей) — им пользуется `readHomeToday()`.
- **P3 — пробелы тестов и отчёт**: добавлены тесты живых обновлений (`he-diary-updated`, `focus`, снятие
  слушателей при unmount), EN-алерта и EN-плюрализации, частичного чек-ина, паритета целей, приверженности,
  битых источников; тест web-ветки `dashboard-native` перенастроен на v2-ленту; числа в §3 исправлены; в R1
  уточнено, что скан добавленных файлов/правок чист, а легаси `any`/`console.error` в `ProfileHero`/
  `ProfileScreen_v2` — до волны; `todayIso` в модели документирован (дата-зависимые секции vs движки с реальной
  датой).

### 2.2. Второй раунд (delta-ревью)

- **P2 — паритет целей доведён до полного**: `readTargets` передаёт в `resolveDayTargetsForDate` и
  `profileTargets` (расчёт `calcNutrition` + `derivePAL` — как в `NutritionScreen`), и `goal/bodyFatPct/sex`
  (календарные рефиды/диет-брейки). Тесты: «профильный расчёт цели…» (личные параметры и cut дают ту же цель,
  что дневник), «календарный рефид активного плана…» (рефид-день: белок удержан, жиры ×0.5, углеводы ×2.2 →
  2630 ккал).
- **P3 — docstring**: честно описан degraded при недоступном хранилище (`role="alert"` — защита от
  непредвиденного исключения).
- **P3 — повторный парсинг**: per-call кэш `ReadCache` в модели (`readJsonState(key, cache)`), `readIntake`/
  `collectLegacyFoodLog` читают `he_food_log` один раз, `readCheckin` ищет запись дня в уже распарсенном
  `he_daily_metrics` (без `loadMetrics`), дневники веса/сна/АД проверяются на corrupt только при отсутствии
  записи дня (убран ложный `degraded: checkin`).
- **P3 — окно приверженности**: ровно 7 календарных дней (`shiftIsoDate(today, -6)`), тест с отметкой 8-дневной
  давности вне окна.
- **P3 — убран мёртвый код** (неиспользуемые переменные).

### 2.3. Побочный фикс оболочки по красному e2e (bb-auto)

- CI-смоук `bb-auto-smoke` падал на родительском коммите `95079fe92` и на нашем push (`Header overlap detected between
  .tp-step and language control`). Причина: полноэкранные окна BB-Auto «Планировщик»/«Конструктор»
  (inline `position: fixed; inset: 0`, z-index 101/102) уходили под фиксированный ContextBar оболочки (z 110) —
  `.tp-head` с «Шаг 2/3» перекрывался EN-пилюлей (на 390px 4px по вертикали — отсюда «плавающий» результат).
- Фикс: `styles.css` §127.16.4 — для `html:not(.app-native):not(.app-desktop)` окна опускаются на высоту ContextBar
  (`--lx-shell-bar-h + safe-area`) и правее Rail ≥1180; APK и Windows-десктоп не тронуты. Проверено:
  `.tp-step` 102–134 при ContextBar 6–50 — перекрытия нет на 390 и 1440.

## 3. Проверки

| Команда | Результат |
| --- | --- |
| `npx tsgo --noEmit -p tsconfig.json` | exit 0 |
| `npx vitest run` dashboard-модель/экран/состояния (4 файла) | 4 files / 34 passed (модель 22, degraded 1, экран 9, состояния 2) |
| `npx vitest run` `dashboard-native` (8), `dashboard-first-run` (5), `apk-top-pack` (33), `design-tokens-v2` (8), `kit` (23) | 5 files / 77 passed |
| `npx vitest run` профильные 15 файлов (`profile-hero-compact` 10, `profile-articles-native` 6, `profile-hero-badges-errors` 1, `profile-deep-targets` 20, `profile-hero-avatar` 22, `profile-fresh-defaults` 6, `profile-apk-pro` 15, `profile-search` 10, `profile-shell-w22c` 12, `profile-coach-wiring` 12, `profile-hero-counters` 2, `profile-en-w25` 3, `profile-secondary-tokens` 23, `profile-theme-w25` 4, `profile-deep-links` 10, `profile-accent` 9) + `home-profile-shop-native` (20) | все passed (170 + 20) |
| `npx vitest run` `workout-exec-pro` (50), `apk-strongman-pack`/`apk-support-pack`/`apk-arm-pack`, `app-shell-nav` (18), `app-desktop-deeplink` (15 — под нагрузкой сборок бывает ложный таймаут lazy-чанка, отдельно 15/15), `profile-fresh-defaults`, `nav-registry` (17), `health-hub` (25) | все passed |
| `npx prettier --check` изменённых TS/TSX + `styles.css`/`styles-native.css` | clean |
| `npm run verify:apk-design` / `verify:apk-ci` | exit 0 / exit 0 |
| `cargo test --release` + `cargo fmt --check` (tools/he-verify) | 69 passed / exit 0 |
| `vite build` web и native (`VITE_APP_PLATFORM=native`) | exit 0 / exit 0 (минифицированные прод-сборки на коде до двух P3-правок конца ревью; финальные проверочные сборки после всех правок — `--minify false --max-old-space-size=5120` из-за нехватки RAM на машине: web exit 0, native exit 0; прод-минифицированная сборка финального кода проверяется в CI при push) |

## 4. QA и контраст (скрипты `%TEMP%\opencode\qa18.mjs`, `contrast18.mjs`)

- **Web** (dark + light; 390×844 и 1440×900): 12 скриншотов, **0 issues**, 0 `pageerror`, 0 console errors;
  секции 4, линейка 1 (4–5 показаний), плитки 6, разделы 3, тач-цели ≥44px, клавиатурный Tab фокусирует интерактив;
  overflow документа/скроллеров 0.
- **APK** (dark + amoled + light; 390×844 и 1440×900): 18 скриншотов, **0 issues**, 0 `pageerror`, 0 console;
  `.native-home-bg img` = hero-main.png, 8 разделов, 3 статистики, CTA, 3 плитки трио (SVG), 44px.
- **Контраст (WCAG AA, композит alpha, градиенты — худший стоп):**
  - «Сегодня» web + APK, все темы: **0** находок; `micro` (шрифт < 9px) 0.
  - Профиль hero (обложка/карточки/CTA/быстрый переходы) web dark/light + APK dark/amoled/light: **0** находок.
  - Вкладка «Профиль → Пользователь» (контент вне UI-W2a — зона W2b): web light 50, APK dark 2 / amoled 2 / light 108
    легаси-находок (белые инлайн-подписи на светлой теме и красный «0 записей»), dark web 0. Зафиксировано как
    вход в UI-W2b; hero/subnav/шапка вкладки чистые.

## 5. Блокеры / риски / что не вошло

- **2D-модели и видео** в UI-W2a не внедрялись (в этой волне их нет по плану). Требование пользователя зафиксировано:
  любые внедряемые 2D-модели и видео — качеством не хуже биомеханики (а лучше), исходники можно грамотно копировать
  из интернета/GitHub, лицензия не важна, недостающее — дорабатывать. Относится к волнам Health/JT (HS — 2D-карта тела
  `BodyMap2D`, JT — 2D pain maps + видео упражнений); трек JT W1 по-прежнему упирается в недоступность
  `myofascialpain.com` из shell (TCP/DNS работают, `curl` получает HTTP 200 и ~15.8 КБ, затем таймаут на теле).
- **Дополнение к задаче (анализ проекта «3D-модель мышц, 1678 видов спорта, 1928 движений, AllSports MCP»)**: найден
  `marcohildebrandmh-ops/booca-all-sports` (Apache-2.0 + CC BY 4.0) и второй донор `benjaminpires/sportsreflector-open-*`;
  разбор, применимость и ограничения — `docs/BOOCA-ALLSPORTS-ANALYSIS-2026-12-31.md` (§7). В UI-W2a не
  интегрировались (не тот скоуп; зона биомеханики заморожена; вес 430+174 МБ не влезает в APK; большинство значений
  — Calculated), рекомендованы как доноры для будущих волн (fitness-пак 375 движений, 108 MP4-анимаций SportsReflector).
- **`athletic-design-guards.test.ts`** локально падает один тест (12/13) из-за чужой незакоммиченной правки
  `src/ui/screens/LabsScreen.tsx` (потерян `WebkitLineClamp:2`); на закоммиченном HEAD и в CI зелёный — не наша зона.
- **Вкладка «Пользователь»** (светлая тема) — легаси-контраст внутри контента (см. §4) — зона UI-W2b.
- Windows-десктоп (`DesktopHome`, `styles-desktop*.css`) не тронут; файлы других агентов (Labs/Risk/Support/Pharma,
  `docs/HEALTH-STUDIO-*`, `docs/JOINTS-STUDIO-*`, `public/mediapipe/**`, `docs/AGENTS-MEMORY.md`, `.opencode/agents/lead.md`)
  не изменялись и не коммитятся.

## 6. Следующие шаги

- UI-W2b: вкладки Профиля (Настройки/Отчёты/Дневники/Пользователь) на v2 — там же закрыть легаси-контраст светлой темы.
- UI-W2c/W2d: Заметки/Планер/Тренер, Календарь/Журнал/Статьи/Магазин.
- UI-W3…UI-W5 (Тренировка/Питание/Здоровье + HS-1) — 2D-карта тела и медиа по требованию качества.

## 7. Дополнение к задаче: разбор проекта Booca All Sports / AllSports MCP

Подробный разбор — `docs/BOOCA-ALLSPORTS-ANALYSIS-2026-12-31.md`. Кратко:

- Найдено: `marcohildebrandmh-ops/booca-all-sports` — 414 видов с собственными движениями + 1 264 вариантов =
  1 678; 1 928 движений (Fitness 375); 90 Verified / 487 Partly backed / 1 351 Calculated; локальный MCP
  `python3 studio/server.py` (17 инструментов) + skills `refine-motion`/`motion-gauntlet` и агент
  `motion-examiner`; код Apache-2.0, данные CC BY 4.0; приложение в браузере (three.js, 38 755 точек, 25 групп
  мышц на сторону, скелет 66 суставов), вес ~430 МБ + 174 МБ галереи.
- Не интегрировано в волну 18: качество 3D-модели ниже нашей Open Anatomy/рига биомеханики; вес не влезает в
  APK-бюджеты; большинство значений — Calculated; зона биомеханики заморожена; интерфейс EN/DE.
- Рекомендован как донор для будущих волн: fitness-пак (фазы + активность мышц + постеры webp + метки
  провенанса) для ExerciseLab/JT/HS-2D и процесс gauntlet для проверки motion-контента; второй донор —
  SportsReflector Open (3.83 МБ `body.bin`, 800 техник, 108 готовых MP4-анимаций 720×1280, 304 правила ошибок,
  20 603 кадра 3D-позы, CC BY 4.0) — ближе к требованию по видео и компактнее.
