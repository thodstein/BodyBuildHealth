# Планировщик единоборств — отчёт волны P1/P2 (26.12.2026, /max)

**Дата:** 26.12.2026 · **Репозиторий:** `D:\BodyBuildHealth` · **Ветка:** `main`
**План-источник:** [`COMBAT-PLANNER-TOP-DEVELOPMENT-PLAN-2026-12-25.md`](COMBAT-PLANNER-TOP-DEVELOPMENT-PLAN-2026-12-25.md) (§4, P1-1…P1-8, P2-1…P2-6)
**Предыдущая волна:** [`COMBAT-PLANNER-TOP-TIER-2026-12-25.md`](COMBAT-PLANNER-TOP-TIER-2026-12-25.md) (P0-1…P0-5)

## 0. Короткий итог

Выполнены **все P1-пункты** и **все P2-пункты** плана: EN-слой ключевых поверхностей с переключателем RU/EN, реальные напоминания (окна 7/3/1/день, локальные уведомления APK + ICS), единый экран «Прогресс» (adherence, e1RM, вес/весогонка, готовность, HRV, ACWR), связка библиотеки упражнений с планом (usage, фильтр по ограничениям, фокус, видео-лаборатория), drag&drop перестановка с кнопочной альтернативой, round-timer/режим перчаток, сравнение метрик A/B-вариантов, меню продуктами из КБЖУ весогонки через существующий генератор питания, облачная синхронизация/HRV на платформенном уровне, тренерский ростер поверх data-space, контент **60 шаблонов / 120 упражнений**, **PNG-карточка дня** и **QR/печать карточки дня** (локальный QR, без сети). Честные границы зафиксированы в §3.

## 1. Что сделано

### P1-1. EN-локализация (RU/EN)
- `src/ui/screens/combat/combat-i18n.ts` — слой поверх общего locale-store `he_locale_v1` (`useCombatI18n`, `combatStepLabel`, `COMBAT_STEP_LABELS`), RU по умолчанию; переключатель `data-cb="locale-toggle"` (44px) в шапке планировщика.
- EN переведены: главная/«Сегодня»/«Мой план»/пресеты, библиотека упражнений (хром, фильтры, подписи деталей), методика/глоссарий (хром + пометка `knowledge-en-note`, что содержательный текст RU-first), сводка/HUD/аналитика плана, пути/режимы/шаги мастера, кнопки библиотеки/таймера/меню.
- **Честная граница:** глубокие легаси-блоки мастера (5k строк) и содержательные тексты принципов/глоссария/библиотеки остаются RU-fallback; EN не выдумывает переводы. Тест: `combat-p1-2026-12-26.test.tsx` (RU→EN→RU, `he_locale_v1`).

### P1-2. Напоминания и календарь
- `src/engines/combat/combat-reminders.ts` — `planCombatReminders` на базе `upcomingCombatReminders`: окна 7/3/1/день/выкл, дедуп `sourceId@date`, подавление дубля `plan_fight`/журнал, отсечение прошедших/недатированных, RU-формат, RFC 5545 `.ics` с `VALARM`, storage `he_combat_reminder_schedule_v1`/`settings`/`ids`, `syncCombatReminders` (APK — локальные уведомления через `core/native-bridge`, web — честный `preview` + ICS), `cancelCombatReminders`.
- `cb-fight-journal-card.tsx` — блок настроек `data-cb="fight-reminder-settings"`: чипы окон, кнопки «Запланировать/Обновить» (`fight-reminder-schedule`), «Скачать .ics» (`fight-reminder-ics`), честный статус (`fight-reminder-status`), подсказка/сохранённое расписание.
- Тесты: `combat-reminders-2026-12-26.test.ts` (17), `combat-reminders-ui-2026-12-26.test.tsx` (7); старые тесты карточки/журнала зелёные.
- **Честная граница:** фоновая пересборка уведомлений запускается кнопкой карточки (в `core/notifications` не встраивались); веб/Telegram не имеют фоновой доставки — `preview` + `.ics`; реальная доставка на APK-устройстве не проверялась.

### P1-3. Единый экран «Прогресс»
- `src/engines/combat/combat-progress-hub.ts` — чистый `buildCombatProgressHub`: plan/fact+adherence, e1RM (Epley, лучший/последний/тренд, 1 замер → тренд null), вес/весогонка (`buildWeightSeries`/`weighTrajectory`/`cutDeviation`/`cutWeightAdvice`), готовность строго на сегодня (`evaluateCombatReadiness`), HRV/lnRMSSD/SWC, ACWR 7/28; без `Date.now`/RNG/localStorage.
- `src/ui/screens/combat/cb-progress-hub.tsx` + `combat-progress-hub.css` — карточки/SVG-спарклайны (только при ≥2 точках), полоса adherence только при реальном pct, пустые состояния «Пока нет…»/«План не выбран»/«Чек-ина на сегодня нет», обновление по событиям (`he-workout-finished`, `he-combat-updated`, `he-combat-weighin`, `he-combat-tests-updated`, `pl-runtime-events`, `storage`), 44px, токены, reduced-motion.
- Вход: `data-cb="home-progress"` на главной, `data-cb="top-progress"` в tool-строке, lazy-экран `combatView='progress'` в `CombatConstructor`.
- Тесты: `combat-progress-hub-2026-12-26.test.ts` (20), `combat-progress-hub-2026-12-26.test.tsx` (10), интеграционный вход в `combat-p1-2026-12-26.test.tsx`.
- **Граница:** история чек-инов не хранится (в storage только сегодня) — готовность на сегодня без тренда; HRV-тренд из `loadHrvHistory`.

### P1-4. Библиотека упражнений ↔ план
- `src/engines/combat/combat-exercise-links.ts` — `combatExerciseUsage(plan, id)` (недели/дни/сеты), `combatAdmitContextFromPlan`, `combatExerciseVideoSport`.
- `cb-exercise-library.tsx` — строка `data-cb="exercise-usage"` («В плане: Нед/Д» / «не используется»), фильтр `data-cb="exercise-admitted"` («✓ Доступно при моих ограничениях» через `admitCombatExercise`), фокус `focusId` из карточки плана (раскрывает и скроллит к упражнению), `id="cb-ex-..."`.
- `CombatPlanView.tsx` — кнопка `data-cb="cb-ex-library"` «📚 В библиотеку упражнений» в карточке упражнения; `CombatConstructor` передаёт `onOpenExerciseLibrary` → `libraryFocusId` + `combatView='exercises'`.
- Тесты: `combat-p1-2026-12-26.test.tsx` (usage/фильтр/фокус/переход).

### P1-5. Drag&drop в плане
- `CombatPlanView.tsx` — HTML5 drag&drop упражнений внутри сессии (`data-cb="ex-drag"`, `draggable`, `aria-grabbed`, `onDragStart/Over/Drop`, подсветка пунктиром), кнопки ↑/↓ с `aria-label` сохранены как клавиатурная/кнопочная альтернатива (WCAG 2.5.7).
- `CombatConstructor.tsx` — `reorderEx(wkIdx, day, fromId, toId)`: одна запись истории, корректная вставка (вниз — после цели, вверх — перед), пересчёт агрегатов/impact/validation, сохранение плана; обработчик проброшен в `CombatPlanView`.
- Тесты: `combat-p1-2026-12-26.test.tsx` (spy `onReorderEx` + реальная перестановка в Constructor).

### P1-6. Round-timer / «режим перчаток»
- `src/engines/combat/combat-round-timer.ts` — чистый планировщик/редьюсер: `buildCombatRoundPlan` (раунды/отдых/EMOM/prep/warning, 0 минут/NaN/EMOM>60с → честный отказ, превышение бюджета → `fitsBudget:false` без молчаливой обрезки), `combatFightSimFromPlan`, пресеты из канона, `formatCombatClock`, редьюсер старт/пауза/сброс/tick (без `Date.now`).
- `cb-round-timer.tsx` + `combat-round-timer.css` — крупные кнопки Старт/Пауза/Сброс, пресеты, звук WebAudio и вибрация с guard, «режим перчаток» (44/72px), прогрессбар, `aria-live`, wake-lock, очистка интервала/visibility.
- Интеграция: кнопка `data-cb="plan-round-timer"` в `CombatPlanView`, lazy-загрузка `CbRoundTimer` через Suspense, `fightSim` берётся из плана.
- Тесты: `combat-round-timer-2026-12-26.test.ts` (29), `combat-round-timer-ui-2026-12-26.test.tsx` (9), интеграция в `combat-p1-2026-12-26.test.tsx`.

### P1-7. Сравнение вариантов «что если»
- `src/engines/combat/combat-variants.ts` — `compareCombatVariantMetrics(a,b)`: недели/сессии/сеты/тоннаж, % недель по фазам, разгрузки/таперы, `impactLoad` (`jumpSets`/`plyoSets`/`hardSparSessions`), старт/бой, стиль/дисциплина/цель/уровень; `direction/delta/changed/missing`, отсутствие данных → `null`/«—»; контракт `CombatVariant`/load/save сохранён.
- `cb-variants.tsx` — таблица `data-cb="variant-metrics"` с группами/подсветкой/направлением, сводка всех вариантов относительно базы `data-cb="variant-metrics-all"`, кнопка «⚖ Сравнить метрики A/B» (44px).
- Тесты: `combat-variants-metrics-2026-12-26.test.ts` (13), `combat-variants-ui-2026-12-26.test.tsx` (4), `combat-e6-graphs-variants` зелёный.

### P1-8. Меню продуктами из КБЖУ весогонки
- `cb-weight-cut-menu.tsx` — для плана с протоколом весогонки и КБЖУ лениво импортирует существующий `buildDayPlan` (`NutritionScreen_parts/IndividualPlan/meal-plan-engine`) и показывает блюда/граммы/ккал; тощая масса из профиля (bodyFat) или честная пометка «верхняя оценка»; без протокола/массы блок не рисуется; ошибки генератора — честный статус; lazy-загрузка в `CombatPlanView` (`data-cb="wc-menu"`).
- Тест: `combat-p1-2026-12-26.test.tsx` (mock генератора: «Овсянка 80 г», «Курица 180 г», пусто без весогонки).

### P2-1. Облако/Health (платформенный уровень)
- Подтверждено тестом `combat-platform-2026-12-26.test.ts`: все ключи combat (`he_combat_plan_v1`, `plans`, `archive`, `variants`, `fight_journal`, `readiness`, `mev_calibration`, `inventory`, `1rm_journal`, `reminder_schedule`) не в `EXCLUDED_KEYS` и синкаются существующим `core/cloud-kv`; HRV читается из общего `he_hrv_log`/`he_hrv_history`/дневника/профиля. Отдельный облачный сервер/Health-hardware не требовался.

### P2-2. Тренерский ростер
- `src/engines/combat/combat-coach-roster.ts` — read-only список пространств атлетов из `core/data-space` (`athleteSpacesByRecent`, активный флаг), ошибки хранилища → `[]`.
- `cb-top-home.tsx` — карточка `data-cb="coach-roster"` со списком и подсказкой, что переключение/PIN живут в существующем Профиль → Тренер (без дублирования coach-mode).
- Тест: `combat-platform-2026-12-26.test.ts`.

### P2-3. Видео/биомеханика
- `cb-exercise-library.tsx` — кнопка `data-cb="exercise-video"` «🎥 Видео-лаборатория (техника)» открывает существующий `VideoLabHub` через `openVideoLabHub` с контекстом упражнения; спорт `pl` для squat/hinge/oly/lunge, иначе `bb`; автоматическая оценка удара не обещается. Тест в `combat-p1-2026-12-26.test.tsx` (контекст `he_video_hub_context_v1`).

### P2-4. Impact-load research watch
- Код не менялся: валидированной кумулятивной метрики нет, `impactLoad` — сводка, impact budget — личный ориентир без гейтов; выдуманных порогов не добавлялось.

### P2-5. Полировка, PNG-карточка дня и QR/печать
- EN-слой ключевых поверхностей, токены/focus-visible/reduced-motion/44px в новых компонентах, существующие печать/XLSX/ICS/JSON/экспорт не сломаны.
- `src/engines/combat/combat-day-card.engine.ts` — `buildCombatDayCardModel` (только реальные поля сессии; нет недели/дня → `null`; лимит 12 строк + «+ ещё N упр.»), `drawCombatDayCard` (детерминированно на 2D-canvas 1080px, без внешних ресурсов), `renderCombatDayCardToDataUrl` (null вне DOM/без canvas), `buildCombatDayCardFilename` (безопасные символы), `buildCombatDayCardQrPayload` (читаемый текст ≤220 символов: дисциплина/нед/день/тег/характер/до 4 упражнений; без выдуманных ссылок и доменов), `buildCombatDayCardQrDataUrl` (локальный PNG-QR через динамический `import('qrcode')`; нет библиотеки — `''`).
- `CombatPlanView.tsx` — в карточке открытой сессии кнопки 44px: «🖼 PNG-карточка» (`data-cb="cb-plan-png-card"`) → canvas → `dataUrlToFile` → существующий `saveBlobApk` (web `<a download>` / APK Documents+Share), имя `combat-card-<дисциплина>-w<нед>d<день>.png`; «🔗 QR дня» (`data-cb="cb-plan-qr-card"`) → панель `data-cb="cb-plan-qr-panel"` (PNG-QR 140px, текст `cb-plan-qr-payload`, кнопка копирования; если QR не отрисовался — честная пометка «QR недоступен — используйте текст»). Кнопки уважают `blocked`.
- Печать «карточки на день»: `buildCombatSessionPrintHtml(plan, week, day, qr?)` и `printCombatSessionPlan(plan, week, day, qr?)` — опциональный QR-блок `data-cb-qr` (только `data:image/png;base64,...`; `javascript:`/`<script>` не вставляются), при печати из `CombatPlanView` QR строится заранее; без QR HTML прежний.
- QR-библиотека остаётся ленивой (общий чанк `dist/assets/browser-*.js`), сеть/внешние QR-API не используются.
- Тесты: `combat-day-card-2026-12-26.test.ts` (14), `combat-p2-polish-2026-12-26.test.tsx` (6), обновлён source-guard `combat-g12-ui-guards.test.tsx`.

### P2-6. Контент 60+/120+
- `combat-cycle-library.ts` — +20 пресетов `cb-preset2-*` (итого **60**: бокс 13, борьба 12, ММА 13, кикбоксинг 11, общая 11), существующие 40 не изменены; compact-стиль сохранён.
- `combat-exercise-library.ts` — +34 записи (итого **120** уникальных id, все alternatives валидны, evidence через существующие EV-ключи, шея — `EV.neck` + `NECK_CAVEAT`).
- `combat-content-counts.ts` — `programs: 60, exercises: 120` (тест синхронности с массивами).
- Тесты: `combat-cycle-library.test.ts` (13/12/13/11/11=60), `combat-exercise-library.test.ts` (120), `combat-today-2026-12-25.test.ts`.

### Прочее (P0-остаток из 25.12, вошёл в этот же коммит)
- P0-1 «Сегодня» (`nextCombatSession`, блок `home-today`), P0-2 origin (`read/clearCombatSessionOrigin`, `initialWeek`, `focusWeek`), P0-4 (`test:combat`/`e2e:combat`, CI-шаги), P0-5 lazy-код-сплит (`CbExerciseLibrary`/`CbCombatKnowledgeHub`/`CbProgressHub` + `CbRoundTimer`/`CbWeightCutMenu` lazy), счётчики `combat-content-counts.ts`, `docs/COMBAT-PLANNER-TOP-DEVELOPMENT-PLAN-2026-12-25.md` статусы.

## 2. Проверки

| Проверка | Команда | Результат |
|---|---|---|
| Типы | `npm run type-check` (`tsgo --noEmit`) | **EXIT 0** |
| Типы тестов | `npm run type-check:tests` (`tsgo --noEmit -p tsconfig.tests.json`) | **в combat-файлах 0 ошибок** (включая новые P2-5 тесты — после исправления типов моков); глобально 5 ошибок в чужих WIP-файлах других сессий (`exercise-media-manifest.test.ts`, `arm-variants.test.ts`, `arm-top-tier-residuals-2026-12-26.test.tsx` ×2, `bb-exercise-media.test.tsx`) — не наши файлы, не трогались. `tsc`-фолбэк не завершён (прерван рестартом сервера; по AGENTS.md рутинный type-check — `tsgo`). |
| Combat-сьюты | `npm run test:combat` | **172 файла / 2204 теста passed** (205.2 с) — финальный прогон после P2-5 (до P2-5: 170 / 2184, 258.1 с) |
| APK-маркеры | `npm run verify:apk-design` | `[check-apk-markers] OK: all APK design markers in place.` (и после P2-5) |
| APK CI guard | `npm run verify:apk-ci` | `[check-apk-workflow] OK: гейты по env, пути keystore совпадают с gradle.` (и после P2-5) |
| Build | `npm run build` | **EXIT 0**, `✓ built in 1m 1s`, precache 362 entries (94804.88 KiB); `CombatConstructor-Bjb2nRZ6.js` 488.64 kB (gzip 143.40), lazy-чанки: `cb-progress-hub` 24.13 kB, `cb-round-timer` 10.20 kB, `cb-weight-cut-menu` 5.82 kB, `cb-exercise-library` 10.48 kB, `cb-knowledge-hub` 6.76 kB, `combat-knowledge` 30.91 kB, QR-библиотека `qrcode` — ленивые `browser-Db9nfymO.js` 25.90 kB и `browser-_tcFbrfo.js` 16.06 kB (общие с ручным экспортом) |
| E2E smoke | `E2E_USE_DIST=1 npm run e2e:combat` | `[e2e:combat] PASS: home/exercises/knowledge/ready/plan-analytics/preset` (на свежем `dist` после P2-5) |
| Визуальный QA | `node e2e/combat-planner-visual.mjs` | `PASS: overflow/console/tap checks OK`, 54 скриншота: `C:\Users\thods\AppData\Local\Temp\combat-visual-2026-12-25-WXtgFi\` (на свежем `dist` после P2-5) |
| Формат | `prettier --check` по новым/изменённым (кроме legacy-компактных) | clean |
| Whitespace | `git diff --check` по combat-файлам | clean |

## 3. Что осталось / риски / внешние блокеры

- **P2-5:** PNG-карточка дня и QR строятся локально; QR — читаемый текст ≤220 символов (без ссылки на домен/облако), PNG выгружается через существующий `saveBlobApk`. На реальном APK-устройстве выгрузка PNG/печать с QR не проверялись (нет эмулятора) — проверены canvas-мок/АПК-слой в jsdom, сборка и веб-визуал.
- **EN:** глубокие легаси-блоки мастера и содержательные тексты принципов/глоссария/библиотеки — RU-fallback; интерфейс EN переключает ключевые поверхности.
- **Напоминания:** фоновая пересборка локальных уведомлений — кнопкой карточки (не встроена в `core/notifications`); веб/Telegram — `preview` + `.ics`; доставка на APK-устройстве не проверялась.
- **APK-эмулятор:** локально нет Gradle/Android SDK/AVD — внешний блокер; проверены маркеры/CI-guard/типы/build/веб-визуал.
- **«Прогресс»:** история чек-инов не хранится (готовность на сегодня), HRV-тренд — из `loadHrvHistory`.
- **Облако/Health:** используется платформенный `cloud-kv` и общие HRV-ключи; реальный Health-девайс/аккаунт не проверялись.
- Чужие WIP-файлы других сессий не изменялись и не коммитились.

## 4. Коммиты и пуш

- `e0a2a6e3c` — `feat(combat): P1/P2 top-tier wave - Today/origin, EN layer, reminders, progress hub, library links, DnD, round timer, variant metrics, weight-cut menu, coach roster, content 60/120` (45 файлов: движки/UI/тесты combat, `package.json` (`test:combat`, `e2e:combat`), `.github/workflows/ci.yml` (combat-шаги), docs).
- `915c5e1e2` — `feat(combat): P2-5 PNG day card, QR payload/panel and print card with QR` (8 файлов: `combat-day-card.engine.ts`, `combat-print.engine.ts`, `CombatPlanView.tsx`, 2 новых теста + обновлённый guard, план/отчёт).
- Оба коммита запушены в `origin/main` без force (fast-forward); индексировались только свои пути (`git commit --only --pathspec-from-file`), чужие WIP-файлы других сессий и их staged-изменения в коммиты не попадали.
