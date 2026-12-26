# Планировщик единоборств — исследование, анализ и план развития до топ-уровня (25.12.2026)

**Дата:** 25.12.2026 (волна 14:05, Asia/Vladivostok) · **Репозиторий:** `D:\BodyBuildHealth` · **Ветка:** `main`
**Точка отсчёта:** коммит `a386a34b2` (топ-проход 25.12.2026, отчёт [`COMBAT-PLANNER-TOP-TIER-2026-12-25.md`](COMBAT-PLANNER-TOP-TIER-2026-12-25.md)).
**Связанные документы:** [`COMBAT-PLANNER-TOP-PLAN-2026-12-21.md`](COMBAT-PLANNER-TOP-PLAN-2026-12-21.md), [`COMBAT-PLANNER-RESEARCH-2026-12-21.md`](COMBAT-PLANNER-RESEARCH-2026-12-21.md), [`COMBAT-PLANNER-FINAL-REPORT-2026-12-22.md`](COMBAT-PLANNER-FINAL-REPORT-2026-12-22.md), [`COMBAT-GYM-PLANNING-GAPS-2026-12.md`](COMBAT-GYM-PLANNING-GAPS-2026-12.md), [`COMBAT-PLANNER-PRO-4-AUDIT-2026-12.md`](COMBAT-PLANNER-PRO-4-AUDIT-2026-12.md), [`COMBAT-PLANNER-P1-P2-REPORT-2026-12-26.md`](COMBAT-PLANNER-P1-P2-REPORT-2026-12-26.md).

---

## 0. Короткий вывод

Планировщик единоборств уже **сильнее ББ-авто по движку и честности** (периодизация, тапер/боевая неделя, весогонка ISSN 2025, гейты безопасности, готовность, ACWR/HRV, план vs факт, 25 готовых программ, 86 упражнений с биомеханикой, 19 принципов с доказательными уровнями, 50 терминов, 8 вариантов стиля, печать/CSV/XLSX/ICS/JSON, плеер, 118 движковых + 40 UI тест-файлов). После волны 25.12 закрыт продуктовый слой: главная с прогрессом и пресетами, библиотека упражнений, база знаний, RU-подписи, HUD, «недели раньше аналитики», e2e/визуальный QA.

До уровня **топ-планировщика рынка** (Fight Camp Training, FightTrainer, Fight Werx, Titans Grip, StrikePanel, Boxing Science) не хватает не «ещё одной формулы», а **замкнутого ежедневного цикла бойца и зрелости продукта**:
1) «Сегодня» на главной: обратный отсчёт до боя, следующая тренировка и одна кнопка «Начать» + чек-ин готовности;
2) доверие к контенту: faithful-тела готовых программ по неделям/сессиям (сейчас недельный скелет фаз/слотов) и расширение библиотеки до 40+ программ;
3) APK/устройство и CI: маркеры/веб-визуал есть, реального APK-прогона и e2e в CI нет;
4) локализация EN, уведомления/календарь, прогресс e1RM/HRV/весогонки в одном месте, drag&drop с клавиатурной альтернативой, интеграция библиотеки с планом;
5) производительность/код-сплит и защита от регрессий.

План ниже разбит на **P0 (0–2 недели), P1 (2–6 недель), P2 (6+ недель)** с критериями приёмки, файлами, командами проверок и рисками. Всё, что нельзя делать честно (медицинские назначения, ПЕД-дозировки, валидированные пороги ударной нагрузки, «AI-предсказания»), вынесено в §6 «Осознанно не делаем».

### Статус исполнения волны 25.12.2026 15:05–15:50

| Пункт | Статус | Комментарий |
|---|---|---|
| **P0-1 «Сегодня» на главной** | ✅ **Выполнено** | `nextCombatSession` в `combat-plan-progress.ts` (календарная арифметика как в plan-fact, закрытые даты журнала пропускаются); блок `data-cb="home-today"` в `cb-top-home.tsx`: countdown до боя, следующая/сегодняшняя сессия, `▶ Начать тренировку` (`startSession` → `publishCombatSession`), `☑ Чек-ин` (переход к готовности), статус «План завершён»/«старт позже». Тесты: `combat-today-2026-12-25.test.ts` (5), `combat-today-origin-2026-12-25.test.tsx` (7). |
| **P0-2 origin-сессия → возврат в план** | ✅ **Выполнено** | `readCombatSessionOrigin`/`clearCombatSessionOrigin` в `combat-start-session.ts` (валидация формы, битый origin → null); `loadCombatPlanIntoEditor` читает origin и выставляет `focusWeek`; `CombatPlanView` получил `initialWeek` (раскрывает нужную неделю); на главной — «Последняя сессия · Вернуться в план». Тесты в `combat-today-origin-2026-12-25.test.tsx`. |
| **P0-3 faithful-тела программ 40+** | ✅ **Выполнено (честный объём)** | Библиотека расширена `25 → 40`: 25 авторских шаблонов без изменений + 15 планировочных пресетов (`cb-preset-*`, автор — «Пресет планировщика · …», без выдуманных чужих школ); `weeksPreview` (faithful-скелет фаз/слотов) уже строится движком и показывается в «Подробнее» с diff faithful↔adapted. Счётчики главной вынесены в `combat-content-counts.ts` (40/86/19/50) и проверяются тестом синхронности. Тесты `combat-cycle-library` (40, 9/8/9/7/7), `combat-ready-programs`, `combat-top-tier-2026-12-25`. |
| **P0-4 `test:combat` / `e2e:combat` / CI / APK** | ✅ **Выполнено (кроме APK-эмулятора)** | `package.json`: `test:combat` (engine+UI single-fork), `e2e:combat`; `.github/workflows/ci.yml`: шаг «Run Combat planner regression tests» и `E2E_USE_DIST=1 npm run e2e:combat` в Playwright-смоуках; `npm run build` теперь зелёный (после чужих правок vite PWA limit 25MB), e2e smoke/visual прогнаны на свежем `dist` (`E2E_USE_DIST=1`). Локальный APK-эмулятор не запускался (в окружении нет Gradle/сборки APK) — проверены маркеры/CI-guard/типы/build/веб-визуал; APK-прогон остаётся внешним шагом. |
| **P0-5 код-сплит/бюджет** | ✅ **Выполнено** | `CbExerciseLibrary` и `CbCombatKnowledgeHub` — `React.lazy` + Suspense (`data-cb="view-loading"`), счётчики вынесены в `combat-content-counts.ts`; `npm run build`: `CombatConstructor` **463.40 → 428.99 kB** (gzip **134.53 → 124.53**), отдельные чанки `cb-exercise-library` 6.70 kB, `cb-knowledge-hub` 6.04 kB, `combat-knowledge` 30.91 kB; e2e/UI-тесты lazy-экранов зелёные. |
| **P1-1 EN-локализация** | ✅ **Выполнено (EN-слой ключевых поверхностей)** | `combat-i18n.ts` (общий locale-store `he_locale_v1`, `useCombatI18n`, `combatStepLabel`) + переключатель RU/EN `data-cb="locale-toggle"` в шапке; EN для главной/«Сегодня», библиотеки упражнений (хром/фильтры/детали-подписи), методики/глоссария (хром), HUD/сводки плана, путей/режимов/шагов мастера. Честная граница: глубокие легаси-блоки мастера и содержательные тексты принципов/глоссария/библиотеки остаются RU-fallback (в EN-режиме есть явная пометка `knowledge-en-note`). Тесты: `combat-p1-2026-12-26.test.tsx` (RU→EN→RU, `he_locale_v1`). **26.12 P3:** EN-слой расширен на P1-поверхности — `cb-round-timer.tsx` (Start/Pause/Reset, фазы, пресеты/статусы), `cb-variants.tsx` (заголовок/кнопки/таблицы A/B и сводная/группы/направления), `cb-fight-journal-card.tsx` (заголовок, окна напоминаний, кнопки/статусы/поля/aria), `combat-readiness-card.tsx` (поля/вердикт/кнопки), `cb-progress-hub.tsx` (заголовок, секции, пустые состояния, подписи графиков/тренда); движковые строки (note/reasons/advice/тексты событий) остаются RU-fallback. Тесты: `combat-p3-i18n-2026-12-26.test.tsx` (9), `combat-progress-hub-i18n-2026-12-26.test.tsx` (4). |
| **P1-2 Напоминания/календарь** | ✅ **Выполнено** | `combat-reminders.ts`: окна 7/3/1/день/выкл, дедуп `sourceId@date`, подавление дубля plan_fight/журнал, прошедшие отсекаются, RU-тексты, RFC 5545 ICS с VALARM, storage `he_combat_reminder_*`, `syncCombatReminders` (APK — локальные уведомления через `core/native-bridge`, web — честный `preview` + ICS). UI в `cb-fight-journal-card.tsx`: чипы окон, кнопки «Запланировать/Обновить», «Скачать .ics», честный статус (`data-cb="fight-reminder-*"`). Тесты: `combat-reminders-2026-12-26.test.ts` (17), `combat-reminders-ui-2026-12-26.test.tsx` (7). **26.12 P3:** канал встроен в авто-пересборку ядра — `rescheduleStoredReminderAlarms()` (шаг 5: native + мастер вкл + tracked id `he_combat_reminder_ids_v1` или сохранённое enabled-расписание `he_combat_reminder_schedule_v1` → `resyncCombatRemindersFromStored()`, результат `RescheduleStoredRemindersResult.combat`); `resync` гейтится расписанием/tracked id (восстанавливается после master OFF→ON и неудачной попытки); `syncCombatReminders` уважает мастер (`isMasterEnabled?`, статус `master-off`, mid-race guard); диапазон 660000+ добавлен в `cancelUserNotificationAlarms` (cancel-only, ключ сохраняется) и `cancelAllUserNotifications` (мастер off снимает будильники и чистит tracked-ключ), `he_combat_reminder_ids_v1` в `RESTORE_PRESERVED_KEYS` (backup-restore). Тесты: `combat-reminders-resync-2026-12-26.test.ts` (18), `src/core/__tests__/notifications.test.ts` (+11, всего 113), `native-bridge-rest-alarm.test.ts` (10), `profile-notifications-settings.test.tsx` (49), `reminders-card-reschedule-2026-12-26.test.tsx` (3), `data-backup-restore-replace.test.ts` (13). |
| **P1-3 Экран «Прогресс»** | ✅ **Выполнено** | `combat-progress-hub.ts` (чистый `buildCombatProgressHub`: plan/fact+adherence, e1RM Epley/тренд, вес/весогонка/отклонение/совет, готовность строго на сегодня, HRV/lnRMSSD, ACWR) + `cb-progress-hub.tsx` (карточки, SVG-спарклайны только при ≥2 точках, пустые состояния, события обновления, 44px) + `.css`; вход «📈 Прогресс» на главной (`data-cb="home-progress"`) и в tool-строке, lazy-экран в `CombatConstructor`. Тесты: `combat-progress-hub-2026-12-26.test.ts` (20), `...test.tsx` (10), интеграционный тест входа в `combat-p1-2026-12-26.test.tsx`. **26.12 P3:** история чек-инов готовности `he_combat_readiness_history_v1` (дата · балл · зона, дедуп по дате, хвост ≤60; общий чистый `normalizeCombatReadinessHistory` для loader и hub; пишется best-effort из `saveCombatReadiness` в тот же storage, `clearCombatReadiness` историю не стирает) + `loadCombatReadinessHistory`; в `buildCombatProgressHub` — чистая `readiness.history` (`points/count/average7d` окно [today−6..today] / `trend` (up / down / flat / null при <2 точках) / `note`, при пустом 7-дневном окне note не обещает среднее), `hasAnyData` учитывает историю; в `cb-progress-hub.tsx` — спарклайн `progress-readiness-spark`, среднее за 7 дн., `progress-readiness-trend`, честные пустые состояния. Тесты: `combat-readiness-history-2026-12-26.test.ts` (10), `combat-progress-hub-history-2026-12-26.test.tsx` (14). |
| **P1-4 Библиотека ↔ план** | ✅ **Выполнено** | `combat-exercise-links.ts` (`combatExerciseUsage`, контекст ограничений, выбор спорта видео); `cb-exercise-library.tsx`: строка «В плане: Нед/Д» / «не используется», фильтр «✓ Доступно при моих ограничениях» (`admitCombatExercise`), фокус `focusId` из плана; `CombatPlanView`: кнопка «📚 В библиотеку упражнений» (`data-cb="cb-ex-library"`) + обработчик в `CombatConstructor`. Тесты: `combat-p1-2026-12-26.test.tsx` (usage/фильтр/фокус/переход). |
| **P1-5 Drag&drop** | ✅ **Выполнено** | `CombatPlanView`: HTML5 drag&drop упражнений внутри сессии (`data-cb="ex-drag"`, `draggable`, `onDragStart/Over/Drop`, `aria-grabbed`), кнопки ↑/↓ и aria-label остаются клавиатурной/кнопочной альтернативой (WCAG 2.5.7); `CombatConstructor.reorderEx`: одна запись истории, пересчёт агрегатов/impact/validation, сохранение плана. Тесты: `combat-p1-2026-12-26.test.tsx` (spy onReorderEx + реальная перестановка в Constructor). |
| **P1-6 Round-timer / режим перчаток** | ✅ **Выполнено** | `combat-round-timer.ts` (чистый планировщик/редьюсер: раунды/отдых/EMOM/prep/warning, `combatFightSimFromPlan`, пресеты, формат mm:ss, отказ на мусор/0 минут, бюджет без молчаливой обрезки) + `cb-round-timer.tsx` (Старт/Пауза/Сброс, пресеты, звук WebAudio/вибрация с guard, «режим перчаток», wake-lock, aria-live, 44/72px, очистка таймера) + `.css`; кнопка «⏱ Таймер раунда» в `CombatPlanView` (`data-cb="plan-round-timer"`) открывает таймер с `fightSim` из плана. Тесты: `combat-round-timer-2026-12-26.test.ts` (29), `...ui.test.tsx` (9), интеграция в `combat-p1-2026-12-26.test.tsx`. |
| **P1-7 Сравнение вариантов** | ✅ **Выполнено** | `compareCombatVariantMetrics(a,b)` в `combat-variants.ts`: недели/сессии/сеты/тоннаж, % недель по фазам, разгрузки/таперы, impact load, старт/бой, стиль/дисциплина/цель/уровень, `direction/delta/changed/missing`, «—»/null без данных; `cb-variants.tsx`: таблица метрик A/B (`variant-metrics`), подсветка изменений, сводка всех вариантов относительно базы (`variant-metrics-all`) и кнопка «⚖ Сравнить метрики A/B» (44px). Тесты: `combat-variants-metrics-2026-12-26.test.ts` (13), `combat-variants-ui-2026-12-26.test.tsx` (4), старый `combat-e6-graphs-variants` зелёный. |
| **P1-8 Меню продуктами** | ✅ **Выполнено** | `cb-weight-cut-menu.tsx`: для плана с весогонкой и КБЖУ (масса/тощая масса из профиля или честная пометка «верхняя оценка») лениво вызывает существующий продукт-ориентированный `buildDayPlan` (`NutritionScreen_parts/IndividualPlan/meal-plan-engine`) и показывает блюда/граммы/ккал; без протокола/массы блок не рисуется, ошибки генератора — честный статус. Тесты: `combat-p1-2026-12-26.test.tsx` (mock генератора, «Овсянка 80 г», пусто без весогонки). |
| **P2-1 Облако/Health** | ✅ **Выполнено на платформенном уровне** | Все ключи combat (`he_combat_plan_v1/plans/archive/variants/fight_journal/readiness/mev_calibration/inventory/1rm_journal/reminder_schedule`) не в `EXCLUDED_KEYS` и синкаются существующим `core/cloud-kv`; HRV читается из общего `he_hrv_log`/`he_hrv_history`/дневника/профиля (Health/дневник → combat). Тест: `combat-platform-2026-12-26.test.ts`; отдельный облачный сервер/Health-устройство не требуются (внешний hardware-прогон не выполнялся). |
| **P2-2 Тренерский ростер** | ✅ **Выполнено (read-only поверх data-space)** | `combat-coach-roster.ts` читает пространства атлетов из существующей модели `data-space` (сортировка по последнему открытию, активный флаг); карточка `data-cb="coach-roster"` на главной показывает список и честную подсказку, что переключение/PIN — в существующем Профиль → Тренер (без дублирования coach-mode). Тест: `combat-platform-2026-12-26.test.ts`. |
| **P2-3 Видео/биомеханика** | ✅ **Выполнено** | В карточке библиотеки упражнений кнопка «🎥 Видео-лаборатория (техника)» (`data-cb="exercise-video"`) открывает существующий `VideoLabHub` через `openVideoLabHub` с контекстом упражнения и выбором спорта (`pl` для squat/hinge/oly/lunge, иначе `bb`); автоматическая оценка удара не обещается. Тест: `combat-p1-2026-12-26.test.tsx` (контекст `he_video_hub_context_v1`). |
| **P2-4 Impact-load research watch** | ✅ **Зафиксировано** | Код не менялся: валидированной кумулятивной метрики ударной нагрузки по-прежнему нет, `impactLoad` — сводка, impact budget — личный ориентир без гейтов; никаких выдуманных порогов не добавлялось (честная граница в §6 и UI-подписях). |
| **P2-5 Полировка/печать** | ✅ **Выполнено** | EN-слой ключевых поверхностей, токены/focus-visible/reduced-motion/44px в новых компонентах, печать/XLSX/ICS/JSON не сломаны. **PNG-карточка дня:** `combat-day-card.engine.ts` — `buildCombatDayCardModel` (реальные поля сессии, лимит 12 строк + «+ ещё N»), детерминированная отрисовка `drawCombatDayCard` на canvas 1080px, `renderCombatDayCardToDataUrl`, имя `combat-card-<дисциплина>-w<нед>d<день>.png`, сохранение через существующий `saveBlobApk` (web-`<a download>` / APK-share). **QR/ссылка:** читаемый `buildCombatDayCardQrPayload` (≤220 символов, без выдуманных доменов) + локальный PNG-QR динамическим `import('qrcode')` (отдельный lazy-чанк `browser-*.js`, без сети/внешних QR-API); в `CombatPlanView` — кнопки «🖼 PNG-карточка» (`data-cb="cb-plan-png-card"`) и «🔗 QR дня» (`data-cb="cb-plan-qr-card"`), панель `cb-plan-qr-panel` (картинка, текст, копирование; без QR — честная пометка «QR недоступен»). **Печать «карточки на день» с QR:** `printCombatSessionPlan(plan, week, day, qr?)` / `buildCombatSessionPrintHtml(..., qr?)` вставляют QR-блок только для `data:image/png;base64,...` (иной dataUrl игнорируется), без QR HTML прежний. Тесты: `combat-day-card-2026-12-26.test.ts` (14), `combat-p2-polish-2026-12-26.test.tsx` (6), обновлён source-guard `combat-g12-ui-guards.test.tsx`. |
| **P2-6 Контент 60+/120+** | ✅ **Выполнено** | `combat-cycle-library.ts`: +20 пресетов `cb-preset2-*` (итого **60**: бокс 13, борьба 12, ММА 13, кикбоксинг 11, общая 11; compact-стиль сохранён); `combat-exercise-library.ts`: +34 осмысленные записи (итого **120** уникальных id, все alternatives валидны, evidence через существующие EV-ключи, шея с caveat); `combat-content-counts.ts` 60/120; тесты `combat-cycle-library` (13/12/13/11/11=60), `combat-exercise-library` (120), `combat-today` синхронность счётчиков. |
| **APK-эмулятор** | ⏳ **Внешний блокер** | Локально нет Gradle/Android SDK/AVD для сборки и установки APK; проверены `verify:apk-design`, `verify:apk-ci`, `tsgo`, production build, e2e/визуальный QA на web/WebView-стилях. |

**Проверки волны 15:05–15:50 (вторая часть):** `npm run type-check` — EXIT 0; `npm run test:combat` — **160 файлов / 2062 теста passed**; `npm run build` — EXIT 0 (`✓ built in 1m`, precache 361 entries); `E2E_USE_DIST=1 npm run e2e:combat` — PASS (home/exercises/knowledge/ready/plan-analytics/preset); визуальный QA — PASS, 54 скриншота в `C:\Users\thods\AppData\Local\Temp\combat-visual-2026-12-25-XTW9zr\`; `verify:apk-design` / `verify:apk-ci` — OK; `prettier --check` — clean; `git diff --check` по combat-файлам — clean. Коммит/push не выполнялись (по условию задачи). Локальный APK-прогон не выполнялся (нет Gradle/сборки APK в окружении) — внешний шаг.

---

## 1. Что уже есть (факт на `a386a34b2`)

- **Движок:** 68 `.ts`-модулей в `src/engines/combat` (включая 3 новых 25.12), **118 тест-файлов / 1667 тестов**.
- **UI:** 27 файлов в `src/ui/screens/combat` (включая 3 новых экрана 25.12), **40 тест-файлов / 382 теста**.
- **Контент:** 60 готовых шаблонов (25 авторских + 15 пресетов P0-3 25.12 + 20 пресетов P2-6 26.12; `COMBAT_READY_PROGRAMS`, `combat-cycle-library.ts`), 120 упражнений (`combat-exercise-library.ts`), 19 принципов + 50 терминов (`combat-knowledge.ts`), 8 вариантов стиля (`combat-discipline-variants.ts`), 7-тестовая батарея + SJFT/TKD-варианты (`combat-test-battery.ts`).
- **Пути и режимы:** «Готовые программы» / «Генерация по данным»; Быстрый / Обычный / Про; главная с 8 пресетами в 1 клик, «Мой план» с прогрессом по дате, библиотека упражнений, методика/глоссарий.
- **План:** ATR/linear/conjugate/camp_8, DUP, методы порядка, интенсив-техники, объёмные цели MEV/MAV/MRV, рампа/волна, лимит сессии, стратегии прогрессии, типы делода, авто-делод по триггерам, PED-контекст (только образовательная поправка, <18 hard block), MEV-калибровка, ре-план остатка, поездки по неделям, %1RM/тест-неделя/1ПМ-журнал, готовность, ACWR/HRV, план vs факт, варианты A/B, весогонка ISSN 2025 с протоколом боевой недели, спарринг-нагрузка, impact load/lowImpactMode (без порогов), годовой ATR с боями/таперами.
- **Выполнение:** «▶ Выполнить» из плана → публикация `he_pl_runtime` → плеер (холды/разминка/техника/раунды), возврат в план, дневник.
- **Экспорт:** печать плана/сессии/года, CSV/XLSX (HTML+бинарный), ICS, JSON-бэкап с импортом и перепроверкой гейтов, «в программу», мост питания/кардио.
- **QA:** `e2e/combat-planner-smoke.mjs`, `e2e/combat-planner-visual.mjs` (390×844/1440×900 × dark/light/amoled, 54 скриншота, overflow 0/console 0/тапы ≥24px), `npm run type-check`, `tsc -p tsconfig.tests.json`, `verify:apk-design`, `verify:apk-ci`, `npm run build`.
- **Интеграции:** профиль (`he_profile_v2`), дневник (`he_workout_log_v2`, `he_srpe_sessions`), 1ПМ-журнал, HRV, замеры лагеря/весогонки, журнал боёв, годовой план, календарь/виджет-события, `core/apk-share`.

---

## 2. Исследование рынка и доказательной базы (25.12.2026)

**Метод:** веб-поиск по продуктам и методикам, чтение страниц продуктов и обзоров; медицинские/методические утверждения — из проверенной базы репозитория (`COMBAT-PLANNER-RESEARCH-2026-12-21.md`, S1–S75; `combat-science.ts`) и PubMed/PMC-первоисточников. PubMed MCP в 14:05 отдал таймаут соединения — новые медицинские цифры не вводились; использованы PMID, уже проверенные в репозитории, и открытые PMC/PubMed-страницы (например, мета-анализ SJFT, PMC6723689).

### 2.1 Что делают топовые планировщики единоборств

| Продукт / источник | Что реально предлагает | Что берём / что не берём |
|---|---|---|
| **Fight Camp Training** (App Store v1.03, 08.08.2026, https://apps.apple.com/us/app/fight-camp-training/id6767876080) | «Tell it your fight date, weight class, and experience, and it builds a periodized week-by-week plan…»; Today с countdown/readiness и one-tap «Start today's session»; недельный планер; трекер весогонки с safe-cut pace; round timer; лог тренировок/спаррингов с RPE; game plan на соперника; графики/бенчмарки; AI Insights (свой API-ключ); coach dashboard; Apple Health/облако | Берём: **«Сегодня» с countdown/readiness/Start session**, безопасный темп сгонки, недельный обзор, графики/бенчмарки. Не берём в ядро: AI на внешнем ключе, облако/Health как обязательные |
| **FightTrainer** (https://www.fighttrainer.app/) | «Tailored programmes that learn and adapt to how you fight»; 5 дисциплин, 100+ упражнений; readiness 6.4 (SLP/ENR), CAMP T-3 дня, 80.0→78.0 кг; S&C + session logging + mobility + fight camp; ML-адаптация | Берём: **readiness/вес/дни до боя на первом экране**, «NEXT UP» и START SESSION, мобильная лента тренировки. ML-адаптацию подаём как **прозрачные правила + факт дневника**, не чёрный ящик |
| **Fight Werx** (https://www.fightwerx.com/features, сниппет; страница отдала 429) | S&C для бойцов: conjugate-сила, энергосистемная кондиция, автоматическая периодизация 8–12-нед лагеря + 9-нед off-camp для MMA/бокса/муай-тай/борьбы/БЖЖ | Берём: явные режимы «лагерь/вне лагеря» и фазы на первом экране, библиотека шаблонов под дисциплину/стиль |
| **Titans Grip — Fight Camp Planner** (https://www.titans-grip.com/tools/fight-camp-planner/, сниппет) | Понедельный лагерь: skill / sparring / conditioning / strength / taper / recovery для 6 дисциплин | Берём: блочная раскладка лагеря и восстановление как первоклассные блоки (частично уже есть в фазах/боевой неделе) |
| **Fight Plan Pro — MMA Training** (https://fightplanpro.com/features/mma-training, сниппет) | Расписание лагеря, AI-стратегия/анализ соперника, таймер раундов, логи, трекинг | Берём: таймер/логи/трекинг; AI-стратегию соперника не обещаем (нет данных/офлайн-ядро) |
| **StrikePanel / обзор 7 приложений для тренеров** (https://www.strikepanel.uk/blog/best-apps-for-boxing-coaches, 10.06.2026) | Readiness scoring, fight-camp planning, weight-cut timelines; WHOOP — HRV/recovery; FightCamp — домашние тренировки; My Combat App — self-tracking нагрузки | Берём: связка **readiness + camp + weight-cut timeline** в одном месте; учин: не притворяться биллингом/CRM |
| **Boxing Science — The Taper** (https://boxingscience.co.uk/programming-for-boxing-the-taper/) | Тейпер критичен: разные стратегии для кондиции и силы, потому что стимулы и скорость восстановления разные; плохой тейпер «разваливает» лагерь | Берём: раздельные акценты тейпера для силы/кондиции и явные пояснения; остаёмся на честной пометке «экстраполяция практики/общих MA» |
| **Boxing Science — Amateur Boxing S&C / Elite** (https://boxingscience.co.uk/product/amateur-boxing-program/, https://boxingscience.co.uk/product/amateur-boxing-strength-and-conditioning-program/) | Сезонная система S&C для любителей: сила, мощность, кондиция, пик к соревнованиям; барьеры зала/времени/групп | Берём: шаблоны «сезон/любитель/новичок», ограничение времени сессии; не копируем чужие программы как свои |
| **Sweet Science of Fighting — Boxing S&C Guide** (https://sweetscienceoffighting.com/boxing/strength-conditioning) | Полный гид: энергосистемы, мощность удара, специфическая кондиция | Используем как ориентир тем для методики/глоссария, не как источник цифр без PMID |
| **TrainHeroic / TeamBuildr** (https://www.trainheroic.com/ , https://www.teambuildr.com/ , https://www.teambuildr.com/build) | Маркетплейс программ и билдер, доставка тренировок, wellness-трекинг, отчёты для тренеров | Берём: понятный билдер/пресеты/библиотека и тренерский контур (P1/P2); не уходим в SaaS-CRM |
| **Доказательная база репозитория** (S1–S75 + PMID) | Issurin 2016 (PMID 26573916) — блоковая периодизация; Bosquet 2007 (S59), Wang 2023 (S60) — тейпер; ISSN 2025 (S22), Brechney 2022 (S24), Zhong 2024 (S25) — весогонка; Amsterdam 2023 (S28), Eliason 2023 (S29), Hrysomallis 2016 (S21) — сотрясения/шея; Cid-Calfucura 2023 (S10), Park 2025 (S13), Vasconcelos 2020 (S14) — сила/плио/HIIT; Grgic 2020 (S54), Claudino 2017 (S56), Sterkowicz 2019 (S57, PMC6723689) — тесты | Все новые фичи маркируем уровнями Г/SR-MA/RCT/К/Э; где прямых RCT в единоборствах нет — пишем «практика/экстраполяция» |

### 2.2 UX/доступность (стандарты, а не вкусовщина)

- WCAG 2.2: цели ≥24×24 CSS px (AA 2.5.8), важные ≥44×44 (2.5.5), reflow 320–390 px, видимый фокус, контраст ≥4.5:1, reduced-motion — https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html , https://www.w3.org/WAI/WCAG22/Understanding/reflow.html .
- Прогрессивное раскрытие и мастера: сначала обзор/«Сегодня»/быстрый старт, детали — по запросу; ошибки/обратимость (undo, подтверждения); defaults честные и видимые (NN/g S70–S73).
- Мобильный APK/WebView: никаких `<select>`/checkbox/`window.confirm`, 44 px тапы, файлы/печать через `core/apk-share`, тёмная/светлая/AMOLED на токенах.

---

## 3. Gap-анализ: текущее состояние vs топ-рынок и ББ-авто

| # | Разрыв | Почему это важно | Приоритет |
|---|---|---|---|
| G1 | На главной нет «Сегодня»: нет обратного отсчёта/следующей тренировки/одной кнопки запуска и чек-ина готовности (есть только «Мой план» со статичной сводкой) | Именно это — главный экран Fight Camp Training/FightTrainer; без него путь «открыл → потренировался» длиннее, чем у конкурентов | **P0** |
| G2 | Замкнутый цикл выполнения не возвращает контекст «неделя/день» после тренировки: `he_combat_session_origin_v1` пишется, но не читается; возврат в план работает только по `he_plan_day_selected`/кнопке | Потеря контекста после сессии ломает ежедневный ритуал и «план vs факт» | **P0** |
| G3 | Готовые программы — недельный скелет фаз/слотов, а не faithful-тело каждой тренировки (документировано в FINAL-REPORT §4); 25 шаблонов уже, чем 40–64 у ARM/конкурентов | Доверие к «готовым программам» и сравнение с топ-рынком | **P0** |
| G4 | Нет реального APK/эмуляторного QA и e2e единоборств в CI/`package.json` (есть только локальные `node e2e/combat-*.mjs`; проверены маркеры, не WebView-поведение) | Правила репозитория требуют APK-готовности; без CI-шага регрессии незаметны | **P0** |
| G5 | Нет `test:combat`/CI-джоба для 158 файлов combat-тестов; проверка только вручную | Защита от регрессий при следующих волнах | **P0** |
| G6 | UI/контент только RU (планировщик, принципы, глоссарий, план, экспорт) | ББ/ТА уже RU/EN; топ-приложение обязано уметь EN | **P1** |
| G7 | Напоминания о боях/тапере/взвешивании/тестах считаются в `upcomingCombatReminders`, но не уходят в системные/web-уведомления и не ставятся в календарь автоматически | Пропущенный тапер/взвешивание — критичный сценарий; у конкурентов есть push/календарь | **P1** |
| G8 | Прогресс по факту разрознен: 1ПМ-журнал, HRV, весогонка, ACWR, readiness, adherence есть в разных карточках; нет единого «Прогресс/Динамика» экрана с графиками e1RM/веса/готовности | Топ-приложения показывают тренды и бенчмарки на одном экране | **P1** |
| G9 | Библиотека упражнений не связана с планом (нельзя «где используется», «подобрать замену из библиотеки» с фильтрами по оборудованию/травмам) | Связка контент ↔ действие — то, чего нет даже у многих лидеров | **P1** |
| G10 | Нет drag&drop в плане/вариантах с клавиатурной/кнопочной альтернативой; перестановка только стрелками | UX-планка (WCAG 2.5.7 Dragging Movements) | **P1** |
| G11 | Нет быстрого round-timer/«glove mode» в плеере боевой кондиции (есть структурный бой/раунды без таймера-интерфейса) | Fight Camp/Fight Plan Pro/StrikePanel делают таймер ядром | **P1** |
| G12 | Нет сравнения сценариев «что если» по метрикам (варианты A/B сохраняются, но diff ограничен) | Прозрачный выбор между планами | **P1** |
| G13 | Генерация меню продуктами из КБЖУ весогонки не подключена (есть только раскладка макросов по приёмам) | Замкнутый контур весогонки; зависит от генератора питания | **P1/P2** |
| G14 | Производительность: `CombatConstructor` чанк 463 kB (gzip 134.5 kB), словари/библиотеки в основном чанке; нет lazy для экранов библиотеки/методики | Мобильный APK/слабые устройства | **P2** |
| G15 | Нет облачной синхронизации/Health-импорта (сон/HRV/вес) — данные только локально (JSON-бэкап вручную) | Удобство, но не должно ломать offline-first и приватность | **P2** |
| G16 | Нет тренерского дашборда/ростера поверх coach-mode (есть быстрое переключение атлета) | Тренерский сегмент как у TeamBuildr/StrikePanel | **P2** |
| G17 | Нет видео/биомеханического разбора удара/техники в контуре плана (в репо есть VideoLabHub/Biomechanics-модули других зон) | Дифференциатор, но интеграция — отдельная большая волна | **P2** |
| G18 | Impact budget без валидированных порогов; тейпер/боевая неделя — экстраполяция; ПЕД — только образовательный контекст | Честные границы, нельзя «дорисовать» пороги | **Навсегда / research watch** |

---

## 4. План развития

### P0 — 0–2 недели: закрыть разрыв «топ-цикла» и зрелости поставки

#### P0-1. «Сегодня» на главной: countdown, следующая сессия, one-tap Start, чек-ин готовности
- **Эффект:** главный экран становится рабочим центром бойца (как Today у Fight Camp Training/FightTrainer): до боя N дней/недель, ближайшая тренировка из плана по дате (`combatPlanProgress` + `weeksData`), кнопка «▶ Начать тренировку» (публикация `publishCombatSession` → плеер), кнопка/чип «Чек-ин готовности» (`CombatReadinessCard`/`readCombatReadiness`), весогонка-темп (текущий вес → цель, если есть), adherence-полоска.
- **Критерии приёмки:**
  - на главной при сохранённом плане: `data-cb="home-today"` с countdown (если есть `fightDate`), следующей сессией (неделя/день/название) и рабочей кнопкой запуска (DOM-тест + e2e smoke);
  - если тренировка на сегодня уже в журнале — статус «выполнено», следующая — завтра/следующая по плану; если дата старта в будущем — «старт через N дней»;
  - без плана блок показывает «С чего начать», не выдумывает цифры;
  - чек-ин сохраняется в `he_combat_readiness_v1`, влияет на план после «Собрать/Пересобрать» (существующий движок), тапы ≥44px, 390/1440, темы dark/light/amoled.
- **Файлы/модули:** `src/engines/combat/combat-plan-progress.ts` (добавить `nextCombatSession(plan, todayIso)`/`combatTodayPlan`), `src/ui/screens/combat/cb-top-home.tsx`, `CombatConstructor.tsx`, `combat-start-session.ts`, `combat-readiness-card.tsx`, `combat-plan-fact.engine.ts` (чтение журнала для «выполнено»), `src/core/plan-day-selection.ts`/`pl-runtime-events`.
- **Проверки:** unit `combat-plan-progress.test.ts` (сегодня/завтра/до старта/без старта/бой вчера/нет плана), UI-тест `home-today`, `node e2e/combat-planner-smoke.mjs`, визуальный QA 390/1440 × темы, `npm run type-check`.
- **Риски:** не дублировать логику дат — использовать UTC-дни из `combat-plan-progress`; не показывать «сегодня» для завершённого плана; не запускать сессию при `isCombatPlanBlocked`.

#### P0-2. Замкнутый цикл выполнения: origin-сессия читается, возврат в план с контекстом
- **Эффект:** после завершения/выхода из плеера пользователь возвращается в свой план на той же неделе/дне; `he_combat_session_origin_v1` перестаёт быть write-only; «План vs факт» сразу обновляется.
- **Критерии приёмки:**
  - добавить `readCombatSessionOrigin()`/`clearCombatSessionOrigin()` в `combat-start-session.ts` (валидация формы, TTL/план существует);
  - в `CombatPlanView`/`CombatConstructor` при монтировании/возврате из плеера читать origin: если `planId` совпадает — открыть `expandedWeek = week-1`, раскрыть нужную сессию/день; если плана нет в сохранённых — честное сообщение и fallback на `savedPlansList[0]`/план из `he_combat_plan_v1`;
  - обрабатывать `he_workout-finished`/`he-pl-runtime` события без утечек; после возврата origin можно очищать (или помечать использованным);
  - тесты: round-trip `publishCombatSession` → `readCombatSessionOrigin` → загрузка в редактор; e2e: план → «Выполнить» → выход → план открыт на нужной неделе.
- **Файлы:** `combat-start-session.ts`, `CombatConstructor.tsx` (loadCombatPlanIntoEditor/эффекты), `CombatPlanView.tsx` (props `initialWeek`), `src/core/pl-runtime-events.ts`, `TrainingScreen.tsx` не трогать без необходимости (чужая зона) — использовать существующие события/хуки.
- **Проверки:** `combat-start-session.test.tsx`, новый `combat-return-context.test.tsx`, e2e smoke, `npm run type-check`.
- **Риски:** чужие WIP в `TrainingScreen.tsx`; интеграцию делать через `combat/`-модули и события, не переписывая чужие файлы.

#### P0-3. Faithful-тела готовых программ и расширение библиотеки до 40+
- **Эффект:** «Готовая программа» перестаёт быть только набором параметров: у каждой программы есть понедельное/посессионное тело (сессии/слоты/упражнения-паттерны) с явным provenance; библиотека расширяется до 40+ программ по дисциплинам/стилям (бокс любитель/про, кикбоксинг full/light/point, муай-тай, борьба вольная/греко, БЖЖ gi/no-gi, ММА лагерь/вне лагеря, общая).
- **Критерии приёмки:**
  - `CombatReadyProgram` содержит `weeksBody` (или `sessionsByWeek`) с детерминированными слотами/паттернами/тегами (без выдуманных «авторских» упражнений, provenance-пометка «скелет по шаблону» честная); `applyCombatReadyProgram('faithful')` воспроизводит тело без изменений; `diff` faithful↔adapted показывает построчные отличия;
  - ≥40 валидных шаблонов (`validateCombatReadyPrograms()` 0 ошибок), фильтры/сравнение/поиск работают, UI показывает тело недели в «Подробнее»; печать/JSON несут provenance;
  - тесты: unit на 2+ шаблона + валидатор; UI: «Подробнее» показывает недельное тело; e2e: сборка faithful-плана и проверка сессий/упражнений.
- **Файлы:** `src/engines/combat/combat-ready-programs.ts`, `combat-cycle-library.ts` (+ новые шаблоны), `cb-ready-library.tsx`, `combat-explanations.ts` (почему), `combat-storage.ts` (JSON).
- **Проверки:** `combat-ready-programs.test.ts`, `combat-two-paths-modes.test.tsx`, `combat-json-backup.test.ts`, `node e2e/combat-planner-smoke.mjs`, `npm run type-check`.
- **Риски:** не выдавать шаблон за опубликованную чужую программу; автор/школа — только из существующей библиотеки/открытых источников; следить за размером контента (код-сплит).

#### P0-4. CI и APK-зрелость единоборств: `test:combat`, `e2e:combat`, эмулятор/WebView
- **Эффект:** регрессии единоборств ловятся в CI; APK-поведение (попапы, скролл, share/печать, safe-area, темы) проверено на устройстве/эмуляторе, а не только маркерами.
- **Критерии приёмки:**
  - в `package.json` (согласованно с текущими чужими правками — не перезаписывать их) появляются `test:combat` (vitest single-fork по `src/engines/combat` + `src/ui/screens/combat` + релевантные `TrainingScreen_parts`/`user-program` тесты) и `e2e:combat` (`node e2e/combat-planner-smoke.mjs`); оба зелёные локально;
  - в `.github/workflows/ci.yml` — шаг с combat-тестами и e2e smoke (по образцу TA/manual/support строк; аккуратно слить с текущими изменениями CI);
  - локальный/CI APK-прогон: `npm run build:native` + сборка/установка на AVD (если окружение доступно) или чек-лист ручного APK QA с фактическими результатами; проверены: попапы выбора, scroll шагов, library/knowledge/home, сохранение плана, скачивание/шаринг CSV/XLSX/JSON/печать, светлая/тёмная/AMOLED, 390px/safe-area, консоль без ошибок;
  - `verify:apk-design`, `verify:apk-ci` зелёные; отчёт с командами/скриншотами в `%TEMP%` (не в repo).
- **Файлы:** `package.json`, `.github/workflows/ci.yml`, `e2e/combat-planner-smoke.mjs`, `e2e/combat-planner-visual.mjs`, `scripts/check-apk-markers.mjs`, `docs/COMBAT-*`.
- **Проверки:** `npm run test:combat`, `npm run e2e:combat`, CI dry-run локально, APK-прогон.
- **Риски:** `package.json`/`ci.yml` могут содержать чужие незакоммиченные правки — интегрировать минимальным diff, не откатывать чужое; если Android SDK/AVD недоступен — честно зафиксировать блокер и оставить чек-лист.

#### P0-5. Бюджет производительности и код-сплит combat-экранов
- **Эффект:** быстрый старт на слабых устройствах/APK: библиотека (86 упражнений), методика (19+50) и готовые программы не обязаны грузиться в основном чанке конструктора.
- **Критерии приёмки:**
  - `CbExerciseLibrary`, `CbCombatKnowledgeHub`, `cb-ready-library` — ленивые (`React.lazy` + Suspense fallback) или вынесены в отдельные чанки; данные знаний/упражнений не тянутся до открытия экрана;
  - замер до/после: `CombatConstructor-*.js`/gzip и время до интерактива на 390px (dev/prod preview, Playwright trace/`performance.mark`), цель — не хуже текущих 463 kB/gzip 134.5 kB, по возможности <450 kB;
  - нет регрессий тестов/визуала, lazy-fallback с `aria-busy`/текстом загрузки.
- **Файлы:** `CombatConstructor.tsx`, `cb-top-home.tsx`, `cb-exercise-library.tsx`, `cb-knowledge-hub.tsx`, `vite.config.*` (если нужны manualChunks; осторожно с чужими правками), `e2e/combat-planner-visual.mjs` (замер).
- **Риски:** ленивый импорт может ломать синхронные DOM-тесты — добавить ожидание/`findBy*` в тестах, не ослабляя проверки.

### P1 — 2–6 недель: продуктовый паритет и удобство

#### P1-1. EN-локализация и переключатель языка
- **Эффект:** RU/EN для конструктора, плана, библиотеки, методики, глоссария, экспорта; паритет с ББ/ТА.
- **Критерии приёмки:** все видимые строки combat-UI через словарь (`ru/en`), Intl для дат/чисел, переключатель языка в шапке/настройках, EN e2e-сценарий, тесты на отсутствие ключей/сырых id; печать/CSV/XLSX/ICS поддерживают выбранный язык.
- **Файлы:** `src/ui/screens/combat/**`, `combat-explanations.ts`, `combat-print.engine.ts`, `combat-xlsx.engine.ts`, `combat-knowledge.ts` (EN-поля).
- **Проверки:** `type-check`, UI-тесты, `e2e:combat` в EN.
- **Риски:** большой объём строк (27 файлов); не ломать существующие RU-guard'ы — вводить слой словарей постепенно по экранам.

#### P1-2. Напоминания и календарь: системные/web-уведомления + подписка на календарь
- **Эффект:** `upcomingCombatReminders` (бой, тапер, взвешивание, тестовая неделя) реально напоминают, а не только отображаются в карточке.
- **Критерии приёмки:** планирование локальных уведомлений через `core/notifications` (APK) / web-push или fallback in-app при открытии; дедупликация по id/дате; настройка окна (за 7/3/1 день, день события); кнопка «Добавить в календарь» (ICS уже есть); тесты на планирование/отмену/прошедшие даты; e2e/юнит-тест.
- **Файлы:** `combat-fight-journal.ts`, `cb-fight-journal-card.tsx`, `src/core/notifications.ts`, `src/core/reminders.ts`, `combat-print.engine.ts` (ICS).
- **Проверки:** unit + UI-тест, `verify:apk-design`, APK-эмулятор (если доступен).
- **Риски:** платформенные разрешения/фоновые ограничения; без разрешения — честный fallback, не обещать доставку.

#### P1-3. Единый экран «Прогресс»: e1RM, готовность, весогонка, adherence, ACWR
- **Эффект:** пользователь видит динамику в одном месте (как Progress/benchmarks у Fight Camp Training): графики e1RM по упражнениям из 1ПМ-журнала/дневника, тренд веса и темпа сгонки, HRV/readiness, ACWR, adherence.
- **Критерии приёмки:** новые чистые селекторы/агрегаторы в движке, экран/вкладка с графиками на токенах, пустые состояния «пока нет данных» без фиктивных точек, экспорт PNG/CSV не требуется в первой версии; тесты агрегаций + UI.
- **Файлы:** `combat-1rm-journal.ts`, `combat-monitoring.engine.ts`, `combat-plan-fact.engine.ts`, `combat-measurements.engine.ts`, `CombatPlanView.tsx` / новый `cb-progress-hub.tsx`.
- **Проверки:** unit (граничные даты, пропуски, 1 замер ≠ тренд), UI, визуальный QA dark/light/amoled.
- **Риски:** не выдавать HRV/ACWR за медицинский прогноз — сохранить подписи «ориентир».

#### P1-4. Библиотека упражнений ↔ план: фильтры по инвентарю/травмам, «используется в плане», замена из библиотеки
- **Эффект:** из карточки упражнения видно, где оно в плане, какие есть альтернативы с учётом оборудования/травм/исключений; из упражнения в плане — «Подробнее в библиотеке»; единый источник `combat-exercise-library`.
- **Критерии приёмки:** связь по `id` с планом и `admitCombatExercise`-контекстом; поиск/фильтры по оборудованию (`COMBAT_EQUIPMENT`/инвентарь) и группам; тесты на согласованность id (нет битых ссылок), UI-тест перехода.
- **Файлы:** `cb-exercise-library.tsx`, `CombatPlanView.tsx`, `combat-exercise-library.ts`, `combat-equipment.ts`, `combat-selection.ts`.
- **Проверки:** `combat-exercise-library.test.ts`, UI-тест, `e2e:combat`.
- **Риски:** не подменять рекомендацию замены — только кандидаты с правилами `admitCombatExercise` и честным «недоступно при ограничении».

#### P1-5. Drag&drop в плане/вариантах + клавиатурная/кнопочная альтернатива
- **Эффект:** быстрое перетаскивание упражнений/дней с сохранением текущих кнопок ↑/↓; WCAG 2.5.7 (dragging movements имеют альтернативу).
- **Критерии приёмки:** touch/pointer DnD в PlanView/редакторе с порогом, отмена/undo работает; кнопки ↑/↓ и клавиатура остаются; тест перестановки + e2e drag.
- **Файлы:** `CombatPlanView.tsx` (onMoveEx), `combat-edit-guard.ts` (валидация/история), CSS.
- **Проверки:** unit/UI-тесты, вручную/Playwright на 390px, визуальный QA.
- **Риски:** сложность touch-DnD в WebView; fallback-кнопки обязательны.

#### P1-6. Round timer / «режим перчаток» для боевой кондиции и структурного боя
- **Эффект:** плеер получает таймер раундов (work/rest, предупреждающие сигналы, EMOM), синхронизированный с `combat-fight-sim`/`fightMinutes`, крупные кнопки, wake-lock/haptics; как у Fight Camp Training/Fight Plan Pro/StrikePanel.
- **Критерии приёмки:** таймер стартует из сессии/боевой кондиции, раунды соответствуют плану, звук/вибрация опциональны, пауза/сброс, доступность, тесты таймера с fake timers.
- **Файлы:** `combat-fight-sim.engine.ts`, `CombatPlanView.tsx`/`combat-start-session.ts`, `SRCBBScreen_parts/session-player/**` (если интеграция в плеере — согласовать с владельцем зоны), новый `cb-round-timer.tsx`.
- **Проверки:** unit (расписание раундов), UI-тест, e2e, APK-эмулятор.
- **Риски:** плеер — общая зона; держать таймер изолированным компонентом и не ломать существующие тесты плеера.

#### P1-7. Сравнение вариантов/сценариев «что если» по метрикам
- **Эффект:** сохранять A/B и сравнивать не только по строкам, а по сводным метрикам: недели/сессии/сеты/тоннаж/распределение фаз/impact load/спарринг/оборудование; кнопка «пересобрать остаток по варианту».
- **Критерии приёмки:** чистая `diffCombatVariants(a,b)` в движке + UI-таблица с подсветкой изменений, тесты, честные «нет данных» для отсутствующих полей.
- **Файлы:** `combat-variants.ts`, `cb-variants.tsx`, `combat-plan-progress.ts`.
- **Проверки:** unit + UI + визуальный QA.
- **Риски:** не ломать существующий формат `CombatVariant`/localStorage.

#### P1-8. Генерация меню продуктами из КБЖУ весогонки (при наличии генератора в nutrition-зоне)
- **Эффект:** замкнуть весогонку: из КБЖУ/БЖУ недели — реальные блюда/продукты, а не только макросы по приёмам.
- **Критерии приёмки:** использовать существующий генератор/БД питания без дублирования; если генератора нет — честно оставить макросы и не создавать «меню-заглушку».
- **Файлы:** `combat-weight-cut.engine.ts`, `combat-meal-schedule.ts`, `NutritionScreen_parts` (чужой владелец — координировать), `combat-integration.engine.ts`.
- **Проверки:** интеграционный тест, UI-тест, визуальный QA.
- **Риски:** внешний блокер (нет `generateMealPlan`/владелец зоны) — зафиксировать и не трогать чужой WIP.

### P2 — 6+ недель: расширение и дифференциация

- **P2-1. Облако/мультиустройство и Health-импорт (P2):** опциональная синхронизация JSON-бэкапа через существующий cloud-kv/Supabase, импорт сна/HRV/веса из Health/wearable с явным согласием и privacy-чойсами; offline-first сохраняется, без аккаунта всё работает локально. Риски: приватность, внешние сервисы, миграции.
- **P2-2. Тренерский режим/ростер (P2):** список атлетов, заметки тренера, недельная сводка/отчёт PDF; опираться на существующий `coach-mode`/`ProfileCoachTab`, не дублировать модели.
- **P2-3. Видео/биомеханика техники (P2):** связать план с существующими VideoLabHub/Biomechanics-модулями (без процедурных заглушек и без Python — правила репозитория), выдавать ссылки на разбор техники из карточки упражнения; не обещать автоматическую оценку удара без валидированной модели.
- **P2-4. Аналитика impact load / ACWR research watch (P2):** следить за валидированными метриками ударной нагрузки/сотрясений; до появления — только личный ориентир и честные подписи, никаких гейтов.
- **P2-5. Полировка и интернационализация (P2):** дополнительные языки, расширенные темы/контраст, экспорт PNG-карточек плана, печать «карточки на день» с QR/ссылкой.
- **P2-6. Углубление библиотеки контента (P2):** 60+ готовых программ, 120+ упражнений с видео-ссылками/иллюстрациями (офлайн SVG), дисциплина-специфичные тесты (SJFT/TKD с оговорками), глоссарий 100+ терминов.

---

## 5. Приоритетный порядок исполнения (волны)

1. **Волна 1 (P0-1, P0-2):** «Сегодня» на главной + чтение origin/возврат в план с контекстом; тесты/e2e. Даёт максимальный продуктовый скачок при малом риске.
2. **Волна 2 (P0-3):** faithful-тела готовых программ + расширение библиотеки до 40+; UI «Подробнее» с недельным телом.
3. **Волна 3 (P0-4, P0-5):** CI/e2e/APK-прогон, `test:combat`, код-сплит/бюджет размера.
4. **Волна 4 (P1-1…P1-4):** EN-локализация, уведомления/календарь, экран «Прогресс», интеграция библиотеки с планом.
5. **Волна 5 (P1-5…P1-8):** DnD, round-timer, сравнение сценариев, меню продуктами (если разблокировано).
6. **Волна 6 (P2):** облако/Health, тренерский контур, видео/биомеханика, контент-расширение.

После каждой волны: `npm run type-check`, `tsc -p tsconfig.tests.json`, `test:combat`/целевые vitest, `verify:apk-design`, `verify:apk-ci`, `npm run build`, `e2e:combat`, визуальный QA 390/1440 × dark/light/amoled, `prettier --check` по своим файлам, `git diff --check`, обновление `docs/COMBAT-*`. Коммит/пуш — только явным списком файлов, не захватывая чужие WIP.

---

## 6. Осознанно не делаем (и почему)

1. **Не назначаем медицинские дозы/схемы/ПКТ и не оцениваем «допуск» к соревнованиям** — только образовательные поправки/предупреждения/дисклеймеры, WADA/TUE/врач вне планировщика (S39–S44).
2. **Не вводим пороги ударной нагрузки/сотрясений «из головы»** — валидированной кумулятивной метрики нет; impact load остаётся сводкой/личным ориентиром.
3. **Не обещаем «доказанный» тейпер/боевую неделю именно в единоборствах** — прямых RCT нет; маркируем как экстраполяцию общих MA + практику.
4. **Не делаем чёрноящичный AI-коучинг/скаутинг соперника** — нет проверяемых данных в офлайн-ядре; прозрачные правила + факт дневника понятнее и честнее.
5. **Не добавляем облако/Health как обязательную зависимость** — offline-first обязателен; возможны только опциональные интеграции с graceful fallback (P2-1).
6. **Не копируем чужие авторские программы и не выдаём скелет за «точный текст»** — provenance/оговорки обязательны.
7. **Не используем Python/процедурные 3D-заглушки** (правила репозитория для смежных модулей) — для видео/биомеханики только нативный стек и реальные ассеты (P2-3).
8. **Не превращаем планировщик в CRM/биллинг** — фокус на подготовке бойца/тренера, а не на администрировании зала.

---

## 7. Definition of Done для «топ-уровня»

- **Функционально:** P0 закрыт полностью; «Сегодня» → старт сессии → плеер → возврат в план/факт работает без ручных обходов; faithful-программы реально разворачиваются в тренировки; библиотека ≥40 программ/86+ упражнений с честным provenance.
- **Качество:** `type-check` 0, `tsc -p tsconfig.tests.json` 0, combat-тесты (engine+UI) зелёные, e2e smoke/visual зелёные, build зелёный, APK-маркеры/CI-гейты зелёные, проверка на APK-эмуляторе/устройстве (или зафиксированный внешний блокер), prettier/git diff clean.
- **Доступность/UX:** 44px тапы, контраст, reflow 320–390px, focus-visible, reduced-motion, отсутствие нативных `<select>`/checkbox/`window.confirm`, темы dark/light/amoled, отсутствие overflow/console-ошибок.
- **Честность:** все спорные утверждения с уровнем/ссылкой; «нет данных» вместо выдуманных цифр; никаких TODO/заглушек/мёртвых ключей.
- **Документация:** обновлены COMBAT-отчёты/индекс/план, зафиксированы проверки и внешние блокеры.

---

## 8. Источники (для развития и проверки утверждений)

**Продукты/UX:**
- Fight Camp Training (App Store, v1.03 08.08.2026) — https://apps.apple.com/us/app/fight-camp-training/id6767876080
- FightTrainer — https://www.fighttrainer.app/
- Fight Werx — https://www.fightwerx.com/features (сниппет; страница 429 на 25.12.2026)
- Titans Grip Fight Camp Planner — https://www.titans-grip.com/tools/fight-camp-planner/ (сниппет/таймаут открытия)
- Fight Plan Pro MMA Training — https://fightplanpro.com/features/mma-training (сниппет; страница не открылась)
- StrikePanel обзор приложений для тренеров (10.06.2026) — https://www.strikepanel.uk/blog/best-apps-for-boxing-coaches
- Boxing Science: The Taper — https://boxingscience.co.uk/programming-for-boxing-the-taper/ ; Amateur Boxing S&C — https://boxingscience.co.uk/product/amateur-boxing-strength-and-conditioning-program/ ; Elite — https://boxingscience.co.uk/product/amateur-boxing-program/
- Sweet Science of Fighting — https://sweetscienceoffighting.com/boxing/strength-conditioning
- TrainHeroic — https://www.trainheroic.com/ ; TeamBuildr — https://www.teambuildr.com/ , https://www.teambuildr.com/build
- WCAG 2.2: target size — https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html ; reflow — https://www.w3.org/WAI/WCAG22/Understanding/reflow.html

**Научная база (проверено в репозитории, `COMBAT-PLANNER-RESEARCH-2026-12-21.md` S1–S75):**
- Issurin 2016, блоковая периодизация — PMID 26573916; ACSM 2009 — PMID 19204579 (S12); NSCA 2023 — PMID 36952649 (S11); Cid-Calfucura 2023 — PMID 36834211 (S10); Park 2025 — PMID 40910931 (S13); Vasconcelos 2020 — PMID 31904713 (S14); Franchini 2019 — PMID 30431531 (S15); Kons 2020 — PMID 31843442 (S17); Rodríguez-Perea 2023 — PMID 37867742 (S18); Zhang 2025 — PMID 40755806 (S19); Cronin 2017 — PMID 28820854 (S20); Hrysomallis 2016 — PMID 26861960 (S21); Lauersen 2014 — PMID 24100287 (S36); Emery 2015 — PMID 26084526 (S37).
- Весогонка/REDs: Ricci 2025 ISSN — PMID 40059405 (S22); Mountjoy 2023 IOC REDs — PMID 37752011 (S23); Brechney 2022 — PMID 35523423 (S24); Zhong 2024 — PMID 38613083 (S25); JSCR 2025 (>5%) — PMID 40266645.
- Сотрясения/готовность/мониторинг: Amsterdam 2023 — PMID 37316210 (S28); Eliason 2023 — PMID 37316182 (S29); deWeber 2024 — PMID 37559553 (S30); Saw 2016 — PMID 26423706 (S47); Slimani 2017 — PMID 28933715 (S48); Zourdos 2016 — PMID 26049792 (S49); Robinson 2024 — PMID 38970765 (S50); Hickmott 2022 — PMID 35038063 (S51); Zhang 2021 — PMID 33776802 (S52); Impellizzeri 2020 (ACWR) — PMID 32502973 (S46); HRV — PMID 34639599 (S64); сон — PMID 33144349 (S45).
- Тейпер/делод/тесты: Bosquet 2007 — PMID 17762369 (S59); Wang 2023 — PMID 37163550 (S60); Rogerson 2024 — PMID 38499934 (S61); Coleman 2024 — PMID 38274324 (S62); Grgic 2020 — PMID 32681399 (S54); Warneke 2023 — PMID 36873661 (S55); Claudino 2017 — PMID 27663764 (S56); Sterkowicz-Przybycień 2019 SJFT — PMID 31426342 (S57), PMC6723689; Apollaro 2024 TKD — PMID 39453244 (S58).
- Женщины/подростки/ПЕД: McNulty 2020 — PMID 32661839 (S68); Sims 2023 — PMID 37221858 (S69); Lloyd 2014 — PMID 24055781 (S65); Bergeron 2015 — PMID 26084524 (S66); CPS/AAP 2012 — PMID 23277756 (S67); Pope 2014 — PMID 24423981 (S39); Warrier 2024 — PMID 37688400 (S40); Maughan 2018 — PMID 29589768 (S41); WADA — https://www.wada-ama.org/en/prohibited-list (S42–S44).

**Честные ограничения этого исследования:** страницы Fight Werx/Titans Grip/FightPlan Pro частично не открылись (429/таймаут) — использованы только поисковые сниппеты без цитирования цифр; PubMed MCP в 14:05 дал таймаут — медицинские числа не менялись и взяты из ранее проверенной базы репозитория; все «цифры» тейпера/делода/ACWR — перенос из общей S&C/обзоров, не RCT именно в единоборствах.
