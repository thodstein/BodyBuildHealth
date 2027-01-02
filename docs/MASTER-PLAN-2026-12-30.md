# Единый мастер-план BodyBuildHealth — 30.12.2026 (волны 16+)

> **Статус:** единственный план-источник для следующих волн (составлен 30.12.2026, Asia/Vladivostok).
> **Что объединено:** остатки и риски волн 0–15 «Интеллекта тренировки» · остатки плана ·
> план по VBT/бар-трекерам · **полный** донорский каталог (`OPEN-SOURCE-DONORS-2026-12-30.md`, 39 репозиториев,
> 12 стратегий) + волна 2 (`OPEN-SOURCE-DONORS-WAVE2-2026-12-30.md`, 105 репозиториев) · полный редизайн
> «Студии диагностики» · **7-я студия «Здоровье»** (Health Studio) · **студия «Суставы»: «Триггерные точки» +
> «Движение»** (Joints trigger points) · глобальный редизайн **всех** вкладок приложения и новая система навигации.
> **Не входит (не трогать):** студия «Биомеханика» (`Biomechanics*`, `src/engines/biomechanics/**`, `src/engines/cv/**`,
> `public/mediapipe`, существующие `public/models/*`, `public/biomechanics`; новый `public/models/msk3d/**` по JT §7 — можно),
> кроме окна биомеханики для пунктов VBT (V-01…V-05);
> Windows-десктоп (`desktop/**`, `src/ui/desktop/**`, `src/styles-desktop.css`, `isDesktopApp()`-ветки в `App.tsx`,
> `src/core/desktop-*.ts`) — оформление делает другой агент; медицинские факты — только с источником.
> **Дубли/архив:** старые плановые документы помечены баннером «АРХИВ/ДУБЛЬ» (§10). Задачи из них не брать —
> только из этого файла. Файлы не удалены: на них ссылаются скиллы/гарды (см. §10).
> **Правила:** max-delivery (без заглушек/TODO/«MVP», тесты на изменённую логику, ноль остатков); каждая волна —
> отдельные коммиты с зелёными проверками; существующие движки, ключи `localStorage`, экспортные контракты,
> `data-*` хуки и APK-маркеры не ломаем; визуальные волны — с QA 390×844/1440×900 × dark/light/amoled (+apk-light),
> контраст-аудитом и скриншотами.

---

## 0. Снимок состояния (30.12.2026)

| Область | Статус | Источник |
|---|---|---|
| Студии «Интеллект тренировки» (волны 0–15) | ✅ старый мастер-план §6 закрыт полностью: 6 студий / 12 разделов (2 frozen: диагностика, биомеханика), все L-*/E-*/J-*/R-*/X-*; контраст 0 на всей странице, QA 102/0, `verifier` PASS | `TRAINING-STUDIOS-IMPLEMENTATION-REPORT-2026-12-30.md` (архив-отчёт) |
| Доноры, волна 1 (полный каталог) | Внедрено: OFF-паспорт (Nutri-Score/NOVA/аллергены), рекорды по диапазонам повторов, `tools/bb-mcp`, `modules.ts`, `ai-coach.engine.ts`, `health-telemetry-bridge.ts` и др. | `DONORS-WAVE-2026-12-30.md` (архив-отчёт) |
| Доноры, волна 2 | Внедрено: каталог v2 + прескрипция в студии «Упражнение», `ProgramCompare`, `tools/bb-mcp` | `DONORS-WAVE2-2026-12-30.md` (архив-отчёт) |
| Студия диагностики | Волны 1–5 выполнены (Blackline Lab, 6 хабов). **Размораживается для полного редизайна** (§5) | `DIAGNOSTIC-STUDIO-*` (архив) |
| VBT/бар-трекеры | Разбор сделан, код не менялся (frozen CV/biomechanics); план — §4 | `VBT-BAR-TRACKERS-RESEARCH-2026-12-30.md` (архив) |
| Глобальный дизайн и навигация | Сосуществуют 6+ визуальных языков (Athletic Precision, Training Ledger, Blackline Lab, Profile V2, Support, legacy-inline); 7 нижних табов из 14 корневых; дубли входов (Риски в Labs и отдельный таб; Метаболика в Питании и в студии) | `src/App.tsx`, `styles*.css`, `design-overhaul` skill |
| Студия здоровья (7-я) и Студия суставов (триггерные точки + движение) | Планы включены в §6 (HS-серия: 8 разделов, MVP 5) и §7 (JT-серия: `trigger_points` 7 вкладок + раздел `movement`, волны W0–W13, SX-01…SX-20). Исходные untracked-документы — WIP другого агента: не редактировать | untracked docs `HEALTH-STUDIO-*`, `JOINTS-STUDIO-TRIGGER-POINTS-MASTER-PLAN` |

---

## 1. Остатки и риски (R-серия) — закрыть небольшими волнами

### 1.1. Задачи

| ID | Что сделать | Файлы | Приёмка | P |
|---|---|---|---|---|
| **R-01** | **Тихие часы для легаси-каналов напоминаний.** Сейчас `shiftTimeOutOfQuietHours`/`quietShiftNoResurrect` применяются только к заметкам/задачам (`core/notifications.ts`), новым studio/protocol-напоминаниям и недельному дайджесту. Добавить сдвиг из тихих часов при планировании для: daily params 42000+ (`core/reminders.ts`), фарма 41000+ (`PharmaScreen_parts/pharma-reminders.ts`), БАДы 43000+ (`core/support-reminders.ts`), BB 650000+ (`engines/bb/bb-reminders.engine.ts`), SS 640000+ (`engines/strength-sport/strength-sport-reminders.engine.ts`), combat 660000+ (`engines/combat/combat-reminders.ts`), diagnostic retests 760000+ (`TrainingScreen_parts/diagnostic-studio-reminders.ts`); UI-превью времени — фактическое; `rescheduleStoredReminderAlarms` не ломать | перечисленные файлы + их тесты (`core/__tests__/reminders.test.ts`, `support-reminders.test.ts`, `diagnostic-studio-reminders.test.ts`, …) | unit-тесты сдвига/границ окна (в т.ч. переход через сутки), существующие тесты напоминаний зелёные; web-ветки без ложных обещаний | P1 |
| **R-02** | **Аудит ключей волн 13–15** в `data-space` / `data-backup` / `profile-reset`: `he_studio_reminders_v1`, `he_studio_reminder_ids_v1`, `he_protocol_reminders_v1`, `he_protocol_reminder_ids_v1` уже добавлены в device-level/restore-preserved (`core/data-space.ts`, `core/data-backup.ts`) — **добавить в `ProfileScreen_v2/profile-reset.ts`**; проверить таблицей все новые ключи (`he_studio_tempo_defaults_v1`, `he_pain_response_v1`, `he_studio_rotation_v1`, `he_volume_hub_rows_v1`, `he_exercise_lab_v1`, `he_studio_checkin_v1`, `he_wearable_daily`, `he_metabolic_snapshot_v6`, `he_metabolic_scenarios_v1`, `he_custom_exercises_v1`, …) на попадание в reset/space/backup; `he_combat_reminder_ids_v1` → `DEVICE_LEVEL_KEYS` (сейчас только restore-preserved) | `src/core/data-space.ts`, `src/core/data-backup.ts`, `ProfileScreen_v2/profile-reset.ts`, тесты | таблица «ключ × space/backup/reset» в отчёте; тесты `data-space`, `data-backup-restore-replace`, `profile-reset` зелёные | P1 |
| **R-03** | **`verify:exercise-catalog-v2` → Rust `he-verify`** (сейчас node-скрипт `scripts/check-exercise-catalog-v2.mjs`; правило проекта — guard-скрипты на Rust CLI) | `tools/he-verify/src/*`, `package.json`, `scripts/check-exercise-catalog-v2.mjs` (оставить alias) | `npm run verify:exercise-catalog-v2` идёт через `he-verify`; те же проверки/код выхода/вывод | P2 |
| **R-04** | **CI release APK на `main`** (workflow релизной сборки/подписи; локально APK не собираем — `apk-release` skill) + **R-07** локальный/CI debug-смоук после волн 13–15 | `.github/workflows/android-apk.yml` (+ skill `apk-release`) | workflow зелёный, артефакт APK; смоук-отчёт (эмулятор/скриншоты/лог) | P2 |
| **R-05** | `VolumeOptimizerTab.tsx` — полный Prettier-проход отдельным коммитом (только формат, diff зафиксировать) и убрать 2 `any` (`upd(..., val: any, opts?)` → `keyof`/generic; `(cur as any)[field]` → типизированный helper) | `VolumeOptimizerTab.tsx`, `volume-ledger-v2.test.tsx` | `npx prettier --check` clean; тесты volume-* зелёные; diff — только формат + типы | P3 |
| **R-06** | `StudioGymSummaryCard` и `QualityHub` («Зал и инвентарь») — общий хук/функция вместо дублирования (P3-9 волны 14) | `StudioGymSummaryCard.tsx`, `QualityHub.tsx`, `quality-hub-gym.test.tsx`, `studio-gym-summary.test.tsx` | один источник, оба теста зелёные | P3 |
| **R-08** | После закрытия R-01…R-07 — обновить `PROVENANCE`/отчёт (документация, без нового плана) | docs | — | P3 |

### 1.2. Принятые риски (не задачи; фиксируем, чтобы не переоткрывать)

- **Клинический ревьюер-человек** не заменяется агентом: пороги/формулировки — только из существующих движков/источников, спорное — «нет данных» (студии, диагностика, VBT).
- **QA без реального устройства:** визуальный QA в chromium + эмуляция `html.app-native` и `data-apk-theme`; реальное устройство — по возможности, не блокер.
- **Протоколы в ББ-плане** — limiter-мост не добавляет упражнения в ББ (честный отказ «перенесите вручную»); в ПЛ добавляются по датам (недели/дни).
- **`StudioRemindersCard`** — все группы по умолчанию выключены (осознанный opt-in).
- **`StudioRemindersCard`/протоколы** не входят в `profile-reset` до R-02.
- **Liftosaur CSV / wger JSON:** импортируется история (CSV Liftosaur, sessions+logs wger), живой wger API не дёргается; ISO-даты с `T/Z` — дата источника до `T` (документировано в `workout-import.engine.ts`).
- **Эвристики помечены:** паттерн/SFR-оценка каталога v2, push/pull 0.5–2.0, оценка времени сессии, перегруз 1.5×, градации корреляции 0.2/0.4/0.6, маппинг упражнение→суставы, `volumePct` травм — `skipped`.
- **`he_combat_reminder_ids_v1`** не в `DEVICE_LEVEL_KEYS` — закрывается в R-02.
- **`SRCBBScreen.tsx`** (4975 строк, не смонтирован как вкладка; части используются плеером) — технический долг, см. S-04.

---

## 2. Остатки плана (S-серия)

| ID | Что | Как | Приёмка |
|---|---|---|---|
| **S-01** | Устаревшие шапки старых планов («код ещё не менялся» и т.п.) | закрыто баннерами «АРХИВ/ДУБЛЬ» (§10) | баннеры на месте, скиллы/гарды зелёные |
| **S-02** | **Health Studio (7-я студия «Здоровье») и Joints Studio (`trigger_points` + `movement`)** | планы включены в §6 и §7; исходные untracked-доки — WIP другого агента, не редактировать/не удалять; реализовывать волнами HS/JT; инвариант «6 студий/12 разделов» обновлять осознанно вместе с `training-studios.ts`, `training-studios.test.ts`, дашбордом (счётчики — §6.3) | реестр/тесты/дашборд/QA зелёные; ничего из планов HS/JT не потеряно |
| **S-03** | **Дубли входов:** «Риски и индексы» в `LabsScreen` (`MAIN_LAB_TABS`) и отдельная вкладка `risks`; «Метаболика/Белок и почки/Миксы» в Питании и в студии «Восстановление» | после UI-W1/W4/W5: один канонический вход (Риски — в хабе «Здоровье»; Метаболика — в студии «Восстановление»), в старом месте — ссылка-переход; функции не удалять, `data-tab`/алиасы сохранить | ни одна функция не потеряна; тесты deep-link зелёные; дублей в навигации нет |
| **S-04** | `SRCBBScreen.tsx` — инвентаризация использований (SessionPlayer и др.) и план поэтапного выноса/архивации (не удалять в первой волне) | отчёт (`docs/S-04-SRCBB-INVENTORY-2027-01-02.md`) + этап 1 выполнен (волна 35: Rust-гард `verify:srcbb`, маркеры 14 файлов, `import type PlayerDay`; §7 отчёта); этапы 2–3 — отдельные PR | ни одного сломанного импорта; размер бандла не растёт |
| **S-05** | Указатель на этот план в `AGENTS.md`/профильных skills (одной строкой, без дублей текста) | после первых волн UI/R-серии | ссылка есть, старые ссылки живы |
| **S-06** | Бейзлайн полного `npm test` (наши/предсуществующие падения) перед первой UI-волной | прогнать, зафиксировать в отчёте волны | список падений разделён |

---

## 3. Донорский план (D-серия) — по **полному** каталогу + волне 2

> Источники (архив-каталоги, не редактировать): `docs/OPEN-SOURCE-DONORS-2026-12-30.md` — **полный каталог**:
> 39 репозиториев в 12 категориях (§1–§12), внедрено §13, «Кандидаты следующих волн» §14;
> `docs/OPEN-SOURCE-DONORS-WAVE2-2026-12-30.md` — 105 репозиториев, §12 разбор 5 доноров, §13 топ-10 + второй эшелон.
> Ниже — **весь остаток обоих документов** (статусы сверены с кодом 30.12.2026). Правило: новые числа — только с
> источником; wellness-эвристики помечать «не медицинская оценка»; бренды/логотипы чужие не использовать;
> AGPL-код не копировать (своя реализация).

### 3.1. Что уже закрыто (не тащить в план)

- Волна 1: OFF-паспорт (`off-passport.ts`, `OffPassportBadges.tsx`, поля OFF v2 в `openfoodfacts.engine.ts`, карточки в `AddFoodPanel.tsx`/`BarcodeScanner.tsx`); рекорды по диапазонам повторов (`strength-history.engine.ts`, `StudioStrengthExtras.tsx`); `tools/bb-mcp` (5 read-only инструментов); `modules.ts`; `ai-coach.engine.ts` (движок BYOK/Ollama-endpoint); `health-telemetry-bridge.ts`; `progression-dsl`; `training-nl`; `return-to-training`; `ImportWizard`; `weekly-review`; `openpowerlifting-import`; `pl-points`; `cardio-pmc`; `support-hub-aas-timing`; `bb-share-image`; `program-export`; free-exercise-db (897).
- Волна 2: `StudioExerciseV2` (каталог v2 + прескрипция), `ExerciseLabMerged` (мостик), `ProgramCompare` в `QualityActions.tsx`/`quality-hub-helpers.ts`.
- Донорские идеи, уже покрытые ранее: OpenNutrition (чек-ин, паттерны, микронутриенты, «как вчера», quick-add), openGym (студии), Liftosaur (DSL), GymCoach (NL-ввод, возврат после перерыва), IronM (недельный разбор, чек-ин), MyFit (авто-прогрессия), Strong-statistics (e1RM/PR), Flex/GymMane/FoodYou (офлайн/бэкапы), fud-ai (OCR/голос еды), GoldenCheetah/FitTrackee (PMC/импорт), openpowerlifting/openlifter (DOTS/Wilks/IPF GL), Open Food Facts (штрихкод/паспорт), workbox/vite-plugin-pwa, playwright/vitest, Motion, `docs/2`-спека (использована в CV).

### 3.2. Волна D-A — топ-10 волны 2 (высокая/средняя польза; все ⏳)

- **D-01. Напоминания добавок «как medTimer»** (W2 §13 №1; §12.4). Расширить `SupReminderSettings` (`src/core/support-reminders.ts`): остаток (`amount/threshold/unit`), срок годности, weekend mode (дни + окно `[weekendStart, weekendEnd)` → сдвиг на конец окна), окно-интервал (с/по + каждые N ч), snooze; чистые декораторы `applyWeekendShift`, `needsRefill`, `windowedSlots`, `expirationScheduling`; детерминированный `SchedulingSimulator` в Vitest (фейковое время). UI: `SupportScreen_parts/SupportDiaryView.tsx`, `SupplementComplianceCard.tsx`, `support-diary-logic.ts` — поля настроек, бейджи «заканчивается»/«истёк срок», календарь/таблица доз, CSV-экспорт истории и JSON-бэкап через `core/data-backup.ts`. Не копировать геолокацию/alarm-тип. **Приёмка:** unit-тесты декораторов и симулятора; интеграция с `supplement-timeline.engine.ts`; `apk-share` только через `apk-share.ts`.
- **D-02. Аллергены «мои» + предупреждения** (W2 §13 №3; §12.2 п.1). Пересечение `off-passport.ts` (`allergens/traces`) × `he_food_allergens` (`unified-profile.ts:402`, `planner-restrictions.ts`): нормализация lower-case, 15 общих + свои; бейдж в `diary/OffPassportBadges.tsx` и строках дневника; «Sync Allergens» для сохранённых продуктов OFF — только по кнопке. **Приёмка:** тесты пересечения/пустых тегов/мусора; без ложных бейджей.
- **D-03. OFF-теги vegan/vegetarian/palm-oil, добавки, Eco-Score + «подходит мне»** (W2 §13 №4; §12.5). `openfoodfacts.engine.ts:65-67` (`PRODUCT_FIELDS`: `ingredients_analysis_tags, additives_tags, additives_n, ecoscore_grade`), tri-state поля в `off-passport.ts` (`vegan/vegetarian/palmOilFree/ecoScore/additives`; мусор → `unknown`, бейдж не рисуем), чистая `off-match` (mandatory = жёсткий фильтр, веса 1/2; результат `match/unknown/no-match`; без «здоровье-рейтинга с потолка»), UI `OffPassportBadges.tsx`, `AddFoodPanel.tsx`, `BarcodeScanner.tsx`; значения тегов сверить на живом продукте. **Приёмка:** тесты парсинга/матчинга; паспорт в обеих ветках штрихкода.
- **D-04. Импорт рецепта из JSON-LD/HTML (schema.org)** (W2 §13 №5; §12.3). Новый `src/engines/studios/recipe-import.engine.ts` (только клиент, без сети): `<script type="application/ld+json">` / `@graph`, `@type=Recipe`, `name`, `recipeIngredient[]`, `recipeInstructions` (строка / `HowToStep` / `HowToSection`), `recipeYield`, ISO-8601 `prepTime/cookTime`, `nutrition` (11 полей), `image`. UI: `NutritionScreen_parts/diary/RecipeCreateModal.tsx` — «Вставить из JSON-LD/HTML», предпросмотр, правка; сохранение в рецепты (`RecipesTabModern.tsx`), КБЖУ на порцию через `recipe-engine.ts`/`recipe-to-diary.ts`. **Приёмка:** тесты на фикстурах schema.org, мусор → честная ошибка, без сети.
- **D-05. Рендер «Пищевая ценность» + авто-КБЖУ из вставленной этикетки** (W2 §13 №9; §10). Новый компонент в `NutritionScreen_parts/diary/` (своя вёрстка таблицы, без внешних библиотек), `diary/LabelNutritionPanel.tsx`, `nutrition-label-parser.ts`. **Приёмка:** тесты рендера/пустых полей; нумерация/единицы по этикетке.
- **D-06. Recovery-baseline «unstrap»** (W2 §13 №2; §12.1 — самый крупный пункт, M–L). Новый чистый `src/engines/studios/recovery-baseline.engine.ts`: baseline = медиана + 1.4826·MAD с полами (HRV ln 0.05; RHR 2; дыхание 0.5; кожа 0.15; SpO2 0.5), окно 60 ночей от 7 значений; dead zone `z_eff = sign(z)·max(0,|z|−0.5)`; `score = 100/(1+e^−(1.19·z_eff+ln 4))`; фазы обучения 0–6 / 7–13 / 14–27 / 28+; sleep balance 14 дней с затуханием 0.906 и кэпом 2 ч; SRI (минутные слоты 12:00–12:00, 8 дней, порог 120 ч пар, полосы UK Biobank/Windred 2024 — только при наличии минутных стадий); Readiness v2-функция в `readiness.engine.ts` (веса HRV 30 / RHR 22 / сон 16 / sleep balance 12 / темп 6 / дыхание 4 / нагрузка 4 / SpO2 3; red-flag cap score+30, Alert ≤54) — **не ломая `calcReadiness`**; Energy 0–100 (упрощённо, эвристика); UI: `StudioRecoveryMetabolicSection.tsx`, `StudioWeeklyExtras.tsx` — строками «против твоего обычного», «почему» через `StudioExplainSheet`. **Приёмка:** `__tests__/recovery-baseline.engine.test.ts` (границы фаз, dead zone, z→score, SRI, sleep balance), регресс `readiness`/`sleep-facts`/`hrv-baseline`; пометка «wellness-эвристика, не диагноз» + ссылки Phillips 2017 / Windred 2024.
- **D-07. Фото прогресса: 3 ракурса, календарь, сравнение, time-lapse** (W2 §13 №6; §12.2 п.2). Слоты Front/Back/Side, календарь дней с фото, Compare двух дат, Time-lapse слота; `StudioRecoveryMetabolicSection.tsx` (`he_body_photos_v1`/`photo-store.ts`), `StudioWeeklyExtras.tsx` (`PhotoTimeline`), `ProfileScreen_v2/diaries/WeightDiary/PhotoTimeline.tsx`. **Приёмка:** тесты слотов/сравнения/пустых состояний/лимитов фото (700 КБ, квота) — не ломать.
- **D-08. Пресеты таймеров** (W2 §13 №7; §8). Save/load своих пресетов, экспорт/импорт, подписи упражнений, цвета, звук/вибро перехода; `WorkoutTimersPanel.tsx`, `TimersTab.tsx`, `src/core/db.ts` (persist), `src/engines/lms/cardio-interval-presets.engine.ts`. **Приёмка:** round-trip JSON, лимиты, тесты; APK-safe контролы.
- **D-09. Недельный meal-plan + список покупок** (W2 §13 №8; §12.3 п.3; §12.2 п.5). Недельный шаблон (дата начала/конца, «активный») с автозаполнением дневника (`IndividualPlan/meal-plan-engine.ts`, `planner-day-reconciler.ts`); `recipe_scale` у позиции + объединение одинаковых ингредиентов + секции/лейблы (`shopping-list.engine.ts`, `ShoppingListPanel.tsx`, `planner-grocery-smart.ts`). **Приёмка:** тесты шаблона/масштаба/объединения; пустые состояния.
- **D-10. Плеер рутин мобильности/растяжки** (W2 §13 №10; §7). Шаги «время/повторы» (никогда оба), TTS (Web Speech + graceful fallback), CSV-импорт/экспорт, streak; `stretch-session.engine.ts`, `mobility-protocol.engine.ts`, `StudioJointsExtras.tsx`, `WorkoutTimersPanel.tsx`. **Приёмка:** тесты шагов/CSV/streak; звук off by default.

### 3.3. Волна D-B — второй эшелон волны 2

- **D-11. Мини-склад Grocy**: остаток/срок годности → список покупок, «заканчивается», быстрый ввод дат (`+1m`, `MMDD`); `shopping-list.engine.ts`/`ShoppingListPanel.tsx`/`food-availability.ts` (проверить существующее). P — средняя.
- **D-12. bloodboy: сохранённые фильтры таблицы анализов + «сильные колебания» в `lab-trend.engine.ts` + PDF-бланк рядом с результатами**; `LabsScreen_parts/*`, `lab-trend.engine.ts`. P — средняя.
- **D-13. Вода: напоминание по интервалу + серия дней** — `core/reminders.ts` (сейчас вес/еда/тренировка), `water-target.ts`; + R-01 тихие часы. P — средняя.
- **D-14. Сон/HRV: умное окно пробуждения (somn), импорт Whoop-экспорта (pulse), HRV pNN50/LF/HF/Пуанкаре, минуты стадий сна Health Connect** — `evening-sleep.engine.ts`, `SleepDiary`, `lms/cardio-import.engine.ts`, `pro/hrv-baseline.engine.ts` (числа — только с первоисточниками), связка с D-06 (SRI). P — средняя/низкая.
- **D-15. Осанка/ЛФК: напоминание «сядь ровно» (без камеры) в «Суставах» + 4-недельный шаблон ЛФК** — `StudioJointsExtras.tsx`, `joint-report.engine.ts`. P — средняя; CV-камера — нельзя (frozen).
- **D-16. Таймеры: голосовые счёты (TTS) + «собрать тренировку из таймеров»** — `TimersTab.tsx`, `WorkoutTimersPanel.tsx` (частично есть). P — низкая.
- **D-17. Тело: конфигурируемые метрики + мультипрофиль (BodyTrack)** — `body-composition.engine.ts` (не менять формулы — только чтение), `StudioWeeklyExtras.tsx`. P — низкая.
- **D-18. SparkyFitness-остатки**: Daily scores (3 кольца: Recovery/Strain/Sleep), Health Score (локальный Nutri-Score 2023 — только с первоисточником), Year in Review, share cards, праздничные эффекты с `prefers-reduced-motion`, травмы рядом с графиками («не диагностирует»), per-result range UI в `LabsResults.tsx` (`lab-diary.engine.ts` уже хранит `refLow/refHigh/inRange`). P — средняя/низкая.
- **D-19. Мелкие идеи волны 2**: open-prices (цена в списке покупок — поле уже есть, дотянуть UI); guest mode (liftcut) — оценить приватность; блок калистеники/bodyweight-прогрессий; справочник E-номеров; «лестница биодоступности» + 3×8-полоса; «рейтинг важности» стека (`supplement-timeline`); one-question адаптация (`next-set-coach.engine.ts` уже есть); `dicegainz` «брось кости»; `workout-guide` 302 иллюстрации — **только после проверки лицензий/бюджета APK** (см. D-23). P — низкая.
- **D-20. Отложенное/frozen**: Monte-Carlo attempt planner (`attempt-planner`, `ara1713`) и `oly-companion` make rate — только в окно разморозки `strength-sport-attempts*`; OpenWeightlifting — история ТА (вне frozen); ARM `ready-go` аудио-сигналы (вне frozen `arm/**`). P — отложено.

### 3.4. Волна D-C — отложенные кандидаты **полного** каталога (§14) + платформа

- **D-21. PaddleOCR / RapidOCR — табличные лабораторные бланки** (полный §5:75-76; §14.3): прототип OCR-пайплайна (Tesseract сейчас) + бенчмарк на фикстурах, решение по весу APK; интеграция в `lab-ocr`/`lab-import` (файлы OCR-пайплайна — проверить актуальные). P — средняя.
- **D-22. Медиа-пакеты упражнений (опциональные, lazy)**: ExerciseDB (11k, AGPL — данные), `hasaneyldrm/exercises-dataset` (1324 GIF), `RepDB/exercise-dataset` (708 JSON + 512px), `Workout-Motions/3d-exercise-db` (1500+ 3D), `bryllim/workout-guide` (302 иллюстрации) (полный §1:44, §12:147-149, §14.5; W2 §13:289). Только через `asset-sync`, бюджет APK/PWA, без раздувания precache; лицензии проверить. P — средняя.
- **D-23. Lighthouse + axe-core в QA-скрипты/CI** (полный §11:138-139, §14.6): `axe-core` в devDeps + автоматический прогон доступности и Lighthouse-метрик (performance/a11y/best-practices) для ключевых экранов; сейчас только самописный `e2e/support-a11y-audit.mjs`. P — средняя.
- **D-24. Иконки**: `lucide` (полный §8:111) — **не тянуть зависимость**: собственный SVG-набор `Icon` (см. §8.2) на базе 64 существующих `NativeIcons.tsx`; lucide — референс начертания. P — входит в UI-волны.
- **D-25. paperless-ngx-архив бланков анализов** (полный §5:77): локальный архив (IndexedDB/файлы) с OCR-текстом, поиск, привязка к дате/лаборатории, экспорт; без сервера. P — средняя/низкая.
- **D-26. Health Connect / Apple Health — расширение** (полный §14.4; W2 §13:289): минуты стадий сна → SRI/sleep balance (D-06/D-14); тренировки/пульс → TRIMP/Energy; база уже есть (`health-telemetry-bridge.ts`, `he_wearable_daily`). P — средняя.
- **D-27. IronM: временные ограничения (отпуск/болезнь)** в «одном сигнале»/недельном обзоре (полный §1:32): временный флаг + пересчёт рекомендаций; `unified-profile`/`weekly-review`/`CheckInSheet`. P — средняя.
- **D-28. workout-cool: публичный шаринг программ** (полный §1:28): ссылка-описание/файл/картинка (без сервера; export уже есть в `program-export.engine.ts`/`bb-share-image`); deep-link-импорт. P — средняя.
- **D-29. GL-APP: локальный RAG по своим данным** (полный §1:35): офлайн-индекс по дневникам/планам/аналитике (без сети; поверх существующего `ai-coach.engine.ts` / детерминированных движков). P — низкая.
- **D-30. Фарма: визуальный таймлайн «плазма/полувыведение»** (полный §7:99) — частично в `support-hub-aas-timing.engine.ts`: график концентрации по полупериодам (только формула полураспада с PMID/лейблом; без выдуманных чисел). P — средняя/низкая.
- **D-31. AI-коуч: UI-подключение BYOK/Ollama** (полный §1:31, §10:128, §14.1): движок `ai-coach.engine.ts` есть — проверить, что UI (`AiCoachSheet`) реально вызывает его в проде (а не только тесты), добавить автопоиск локального Ollama (`localhost:11434`) с согласием, подтверждение изменений. P — средняя.
- **D-32. Watchlist (не сейчас)**: `uPlot` (полный §8:110, §14.7 — W2: «не нужен, пока chart.js тянет»); `opencap-core` (полный §6:86 — вне объёма/biomechanics); `Dexie/idb/localForage` — свой `core/db.ts`; `llama.cpp/transformers.js` — справочно; `recharts` — второй график-стек не тянем.

### 3.5. Замороженное/координация

- `arm/**`, `strength-sport/**` — frozen до отдельного окна (D-20).
- `engines/biomechanics/**`, `engines/cv/**`, `Biomechanics*` — не трогаем; VBT-план (§4) выполняется в окне биомеханики (`docs/biomechanics_integration_plan.md` + скиллы `biomechanics-*`).
- `NutritionScreen.tsx` — структура/маршрутизация: в UI-W4 меняется **только** в рамках согласованного редизайна (§8.4) с сохранением всех вкладок/алиасов.

---

## 4. VBT-план (V-серия) — из `VBT-BAR-TRACKERS-RESEARCH-2026-12-30.md`

> Всё ниже — в **окно биомеханики** (файлы `src/engines/biomechanics/**`, `src/engines/cv/**` сейчас frozen; ведёт волна биомеханики).
> V-06 (`VBTCalcTab.tsx`) можно сделать раньше — в студии «Нагрузка». Ориентиры из OSS — эвристики авторов (velocity-lift, powerpath), не физиология; помечать.

| ID | Что | Файлы / числа | Приёмка |
|---|---|---|---|
| **V-01** | **Quality-gate трекинга и калибровки** (S–M): `scaleFromDisc` по массиву радиусов → медиана, IQR-разброс, диапазон мм/px, опц. кросс-чек по 50 мм рукаву; калибровка по нескольким первым кадрам; лимит пропусков → реп `unanalyzed`; warning при detection rate <0.7; блок `trackQuality {detectionRate, occludedPct, meanConfidence, spreadPct, sourceMix, gapCount}` в `CvAnalysisResult`/`VbtSummary` + предупреждения в UI. Ориентиры: 0.5–3.0 мм/px, кросс-чек ≤20%, ≤5 кадров пропуска, медиана по ~30 кадрам, spread ≤12%, ≥5 сэмплов | `biomechanics/cv-bar-tracker.ts` (`scaleFromDisc` :354, `trackBarHybrid` :473), `biomechanics/cv-pipeline.ts` (:315–331, :950–987), `biomechanics/vbt.ts`, `CvAnalysisResult` | unit-тесты медианы/IQR/порогов; регресс `cv.test.ts`/`engine.test.ts`; UI-предупреждения; предсуществующие golden-числа — осознанно обновить с объяснением |
| **V-02** | **Единый скоростной слой: MPV + один реестр MVT + скоростной e1RM** (M): `mpvMps` на реп и сет (средняя скорость до первого `a<−9.81` после пика); `mvtForLift` из `pro/vbt.engine.ts` (убрать дубль `minVelocityThresholdFor` в `vbt.ts:92-96`); одиночную оценку считать по `LOAD_VELOCITY_PROFILE` (не якорь 0.7 м/с→60%); `video-hub-bridge.ts` + `strength-history.engine.ts` — `e1rmVelocityKg` с методом `LVP`/`VELOCITY_SINGLE` и r² рядом с формульным (не перетирая); `VBTCalcTab.tsx` — подписи источника; таблицу vbtcoach — «ориентир», канон — `pro/vbt.engine.ts` | `biomechanics/vbt.ts` (:92-96, :427-453), `cv/video-hub-bridge.ts`, `engines/studios/strength-history.engine.ts`, `VBTCalcTab.tsx` (:145, :357) | тесты MPV/MVT/оценки; сохранение формульных e1RM; golden-обновления объяснены |
| **V-03** | **Устойчивая сегментация репов** (S–M): merge CONC-интервалов через паузу/реверс <0.15–0.20 с; min ROM по slug (bench 0.15 / squat 0.25 / deadlift 0.30 м); дамп `<−2.5 м/с` ≥3 сэмпла → флаг; опц. prominence-детектор (0.6×min_disp, 20/40 см, −250 см/с, ≥0.5 с между пиками) | `biomechanics/vbt.ts` (:159 порог 0.03, :206-209 фильтр <80 мс/<3 см) | тесты на синтетике (стопор/дамп/шум); golden-числа `engine.test.ts`/`cv.test.ts` — только осознанно |
| **V-04** | **Set-level VBT-отчёт в видео-хаб и ПЛ-студию** (S–M): `VideoHubSyncedResult` + `mpvMps`, `e1rmKg+e1rmMethod`, `trackQuality`, `tempoLabel`, `vlByMcvPct` (primary) + `vlByPeakPct` (отдельно); в `cv-rep-analysis.ts` разделить peak-VL/MCV-VL; `VBTCalcTab.tsx` — «последний видео-разбор»; `pl-vbt-loop.engine.ts` — принимать VL только с флагом качества; профиль жима в `video-analysis-profiles.json` (правила только с источником: пауза ≥500 мс, скорость паузы ≤0.02 м/с — `docs/BIOMECHANICS-TZ-ADDENDUM-2026-12-27.md`) | `cv/video-hub-bridge.ts`, `biomechanics/cv-rep-analysis.ts` (:924-944, :976), `src/data/video-analysis-profiles.json` (4 профиля), `lms/pl-vbt-loop.engine.ts`, `VBTCalcTab.tsx` | тесты полей/подписей; UI-подписи «VL по MCV / по пику»; профиль жима валидируется |
| **V-05** | **Drop test + эталонные сценарии CV-стека** (S): скрипт/тест «падающий блин → a≈9.81±5%», «50 см → ROM ±2 см», «5 репов = 5», «MCV убывает по сету»; реальный видео-ассет вне APK | `biomechanics/__tests__/*`, `src/engines/cv/__tests__/*` | тесты/скрипт зелёные; ассет не в APK |
| **V-06** | **`VBTCalcTab.tsx` (студия «Нагрузка»)**: подписи источника MPV/e1RM, блок «последний видео-разбор» из `video-hub-bridge`/`he_video_*`, дисклеймер ориентира | `TrainingScreen_parts/VBTCalcTab.tsx` (dirty-before — точечно) | тесты вкладки; без изменения расчётов; можно в UI-W3 |

**Риски VBT:** сдвиг golden-чисел в `engine.test.ts`/`cv.test.ts`; MVT-таблица vbtcoach не доказательна без первоисточников (Gonzalez-Badillo/Jovanovic) — хранить как ориентир; Metric Lift закрыт; прошивки vbt-bar нет; новые числа — только с источником.

---

## 5. Студия диагностики — полный редизайн (DG-серия)

> **Решение пользователя (30.12.2026):** «Студия диагностики» **размораживается** и получает полный редизайн —
> полностью переделать оформление под новое глобальное направление (§8). «Биомеханика» остаётся frozen.
> Волны 1–5 (Blackline Lab) выполнены — функционал/движки/адаптеры сохраняем.

### 5.1. Что есть сейчас (карта)

- **Оболочка:** `DiagnosticStudioHub.tsx` (700 стр., root `.diag-studio`, 8 подвкладок: Маршрут · Кейсы · ББ · ПЛ·Движение · ТА · Стронг · Арм · Армлифтинг), `diagnostic-studio-model.ts` (380; `DIAG_STAGES` 6 с эмодзи, `DIAG_STUDIO_TABS` 8, `DIAG_DIRECTIONS` 6, ключ `he_diag_studio_last_v1`), `DiagnosticStageRail.tsx` (63), `DiagnosticStagePanel.tsx` (683), `DiagnosticCasesPanel.tsx` (895).
- **CSS:** `DiagnosticStudio.css` (834 стр., `--ds-*`, 6 градиентов, 3 `!important`, 7 hex-fallback), `DiagnosticLab.css` (670, `--dl-*`, 5 градиентов, 28 `!important`, перекрытие inline `[style*='rgb(...)']`), `DiagnosticStudioStages.css` (1124, 3 градиента).
- **6 хабов (внутренние экраны, основная масса inline-стилей):**
  - ББ — `BBDiagnosticsHub.tsx` (2050) + `bb-hub-*-tab.tsx` (409/525/353/80/90/240) + `bb-hub-controls.tsx` (224) + `bb-hub-next-actions-card.tsx` (101) + `bb-hub-pose-card.tsx` (549) + `bb-hub-export.ts` + `bb-hub-lab.css` (1310; 116 `!important`, `main:has` z-index-хак).
  - ПЛ·Движение — `DiagnosticsHub.tsx` (137) + `LiftMasterCard.tsx` (4181; ~560 inline, 15 градиентов, ~97 эмодзи) + `movement-diag-lab.css` (782; 73 `!important`).
  - ТА — `WLDiagnosticsHub.tsx` (2497; ~410 inline, ~81 эмодзи) + `wl-diag-lab.css` (452; 77 `!important`, `[style*='color: rgb(...)']`).
  - Стронг — `StrongmanDiagnosticsHub.tsx` (2439; ~258 inline, 3 градиента, ~93 эмодзи) + `strongman-diag-lab.css` (799; 85 `!important`).
  - Арм — `ArmDiagnosticsHub.tsx` (4272) + `arm-hub-tabs1.tsx` (1001) + `arm-hub-tabs2.tsx` (1738) + `arm-hub-panels.tsx` (1212) + `arm-hub-correction-tab.tsx` (469) + `arm-hub-pick.tsx` (104) + `arm-diag-lab.css` (1412; 109 `!important`; `arm-design.css`/`arm-design-v2.css` — не трогать, перекрытия только в `arm-diag-lab.css`).
  - Армлифтинг — `ArmliftingDiagnosticsHub.tsx` (3493; ~40 inline, 3 градиента, ~44 эмодзи; `arm-diag-lab.css`).
- **Итого:** 8 CSS ≈ 7 100 строк, ~491 `!important`, ~21 градиент, ~1,9 тыс. inline-`style={{}}` в хабах, ~300 эмодзи.
- **Не трогать (логика/движки/контракты):** `diagnostic-studio-stages.ts`, `diagnostic-studio-case.ts`/`-case-sync.ts`, `diagnostic-studio-adapters.ts` (25) + 6 `adapter-*.ts` (~6,6 тыс. строк), `diagnostic-studio-evidence.ts`, `-explain.ts`, `-i18n.ts` (RU/EN, `useDiagT`), `-links.ts`, `-reminders.ts`, `-report.ts` (логика; печатную тему — можно обновить), все `data-diag-*`/`data-case-*`/`data-arm`/`data-bb`/`data-wl`/`data-sm`/`data-lift` хуки, ключи `localStorage` (`he_diag_studio_last_v1`, `he_bb_diagnostics_hub_v1`, `he_lift_master_v1`, `he_wl_diagnostics_hub_v1`, `he_strongman_diagnostics_hub_v1`, `he_arm_diagnostics_hub_v4`, `he_armlifting_diag_v1`, …), deep-link алиасы (`diagnostic_studio`, `diagnostics_hub`, `bb_diagnostics`, `wl_diagnostics_hub`, `strongman_diagnostics_hub`, `arm_diagnostics_hub`, `arm_lifting_diagnostics`).

### 5.2. Задачи

- **DG-01. Дизайн-система v2 на оболочке студии.** Заменить Blackline Lab (`.ds-*`/`.dl-*`, `--ds-*`, `--dl-*`) на глобальные токены v2 (§8.2) и новые классы/примитивы: hub-masthead (display-сериф + линейка показаний), 8 вкладок — glass SegmentedRail, stage rail — вертикальный/горизонтальный рельс-степпер, карточки этапов/фактов/гипотез/коррекций/серий/ретестов — Ledger-строки/таблицы, `<details>` доказательности/объяснения — раскрытия в новом стиле, стекло/свет — только на chrome (bar/rail/sheets). Эмодзи → `Icon` (§7.2). 44px, focus, reduced-motion, 4 темы (dark/light/amoled/apk-light). Файлы: `DiagnosticStudioHub.tsx`, `DiagnosticStageRail.tsx`, `DiagnosticStagePanel.tsx`, `DiagnosticCasesPanel.tsx`, `DiagnosticStudio.css`, `DiagnosticStudioStages.css`, `DiagnosticLab.css`, `diagnostic-studio-model.ts` (иконки как данные). **Приёмка:** визуальный QA 390/1440 × 4 темы; контраст 0; микрошрифт 0; overflow 0; все `data-diag-*` хуки на месте; тесты оболочки зелёные.
- **DG-02. 6 хабов — полный ре-скин (параллельные воркеры, непересекающиеся файлы).** Каждый хаб: убрать inline-`style` (→ классы/токены; синхронно чистить `[style*='rgb(...)']`-перекрытия), `!important` → каскад/скоуп, градиенты → световые токены v2 (в chrome-слоях), эмодзи → `Icon`/текст, типографика/отступы/радиусы по v2, glass-панели только на липких/навигационных слоях, таблицы/строки — Ledger-паттерн, тач-цели 44px, клавиатура/ARIA. Сохранить все `data-*`, ключи, логику, экспорт через `apk-share`, `HUB_SECTIONS`/`'sec-13'` в `LiftMasterCard` и обязательные вызовы `printHtmlApk/saveTextFileApk/saveCsvApk/shareOutcomeLabel` в WL/Strongman (`verify:apk-design`). Файлы по хабам — из §5.1; `arm-design.css`/`arm-design-v2.css` не менять. **Приёмка:** профильные тесты хаба зелёные (`bb-diagnostics-hub*`, `wl-diagnostics-*`, `strongman-diagnostics-*`, `arm-diagnostics-hub`, `armlifting-*`, `movement-*`, `diagnostics-hub-limiter`, `hub-diagnostics`, `rest-hooks-native`), скриншоты до/после, `verify:apk-design`.
- **DG-03. Навигация студии в новой оболочке (§8.3).** Карточка студии в реестре/дашборде (v2), рельс/крошки, deep-link алиасы и режимы без изменений; переход «Студия → этап → кейс»; возврат; `initialMode/initialStage/requestId/movementProps` — контракт `DiagnosticStudioHubProps` сохранить.
- **DG-04. Остатки функционала/риски диагностики:** EN-локализация встроенных хабов (новые поверхности студии — RU/EN; хабы — минимум заголовки/табы); уверенность «ПЛ·Движение» — остаётся «не рассчитана движком, ориентир по фактам» (не выдумывать); deep-link в «Биомеханику» — оставить как есть (Biomechanics frozen) до окна биомеханики; 3D-слой студии — опционально после (не в этой волне); R-01 quiet hours для `diagnostic-studio-reminders.ts`; печатная тема отчёта (`diagnostic-studio-report.ts:236-254`) — под v2 (светлая/тёмная печать).
- **DG-05. Гарды и тесты (обязательно осознанно переписать):**
  - `diagnostic-lab-redesign.test.ts` (требует `.dl-hero/.dl-tabs/.ds-*`, отсутствие градиентов) → новый `diagnostic-studio-design-v2.test.ts` (контракт v2: `.diag-studio`/v2-классы, скоуп, запрет raw-hex/эмодзи в заголовках, допустимые glass-классы, `--ds-*`/`--dl-*` удалены).
  - `strongman-diagnostics-corrective.test.tsx` (source-guard `dl-hero/dl-tabs/dl-panel`) → обновить под новые классы.
  - `studio-legacy-style-guard.test.ts` — включить `Diagnostic*` CSS/TSX в запрет `gradient(`/`backdrop` (chrome-стекло — через разрешённые v2-классы, не через сырой `backdrop-filter` в файлах).
  - `verify:apk-design` (hostile-скан WL/Strongman, обязательные вызовы apk-share, `<HeroImg` где нужно, `html.app-native` в native CSS) — зелёный.
  - Все 18 `diagnostic-studio-*.test.*` + `duignostic-studio-stages-ui.test.tsx` + `arm-lifting-nav.test.tsx` + `training-studios.test.ts`/`training-studio-routing.test.tsx` — зелёные; при изменении подписей тесты обновлять осознанно.
- **DG-06. Порядок и параллелизм:** DG-A (оболочка/токены/примитивы) → DG-B (6 хабов параллельно; каждый — отдельный файл-сет) → DG-C (тесты/гарды/EN/печать/QA/доки). Оценка: DG-A S–M, DG-B M–L (6 воркеров), DG-C S.

---

## 6. Студия здоровья — 7-я студия «Здоровье» (HS-серия)

> Источники (untracked WIP-документы другого агента; **не редактировать/не удалять** — план включён сюда):
> `docs/HEALTH-STUDIO-FEATURES-V2-2026-12-30.md` (основной, v2), `docs/HEALTH-STUDIO-STRUCTURE-PLAN-2026-12-30.md`,
> `docs/HEALTH-STUDIO-DONORS-RESEARCH-REPORT-2026-12-30.md`. Решения: 7-я студия «Здоровье» в зоне «Интеллект
> тренировки» (после «Восстановления»), вход «Анализы» в нижней навигации остаётся; полная 2D-карта тела; AGPL —
> только идеи (clean-room), MIT/Apache/CC — код/данные с атрибуцией; триггерные точки — отдельный раздел студии
> «Суставы» (JT, §7), не дублировать.

### 6.1. Суть, реестр и структура

- **Карточка студии:** `id: 'health'`, `tab: 'health_studio'`, title «Студия здоровья», 7-я в зоне (после
  «Восстановления»), `typeLine` «Анализы → тело и боль → БАД → профилактика → устройства: что происходит и что
  делать», линза ААС (Натурал · На курсе · ПКТ · После курса) из существующих данных
  (`pharma.currentSubstances`, `monthsSinceLastCourse`, `onCycle`/`onCycleRange`).
- **Три петли:** **Понять** (3D-организм + статусы систем + индекс здоровья + «что изменилось») → **Разобраться**
  (панели анализов, тренды с разметкой событий, связи анализ↔препарат/БАД↔симптом↔тренировка, скоры
  PREVENT/SCORE2/FIB-4/eGFR/HCT/HPG, корреляции, «спроси почему») → **Сделать** (действия
  «сдать/пересдать/проверить/обсудить», календарь профилактики, подбор БАД, подготовка к визиту, напоминания,
  отчёт за период).
- **Разделы (v2, 8):** `pulse` Пульт (обзор) · `labs` Анализы · `body` Тело и боль · `supps` БАД и препараты ·
  `prevention` Профилактика · `dynamics` Динамика · `visit` Визит и документы · `devices` Устройства.
  **MVP (волна 1) = первые 5**; волна 2 — `dynamics`, `visit`, `devices`. Канон id — по v2 (`pulse`, `supps`,
  `visit`; в structure-plan ранее `summary`/`supplements`/`visits` — не использовать, алиасы при необходимости).
- **Реестр/оболочка (чек-лист):** `training-studios.ts` (`StudioId += 'health'`, `NewStudioTab += 'health_studio'`,
  `HEALTH_SECTIONS`, `STUDIOS.push`, `legacyModes`, `STUDIO_SECTION_COUNT` 12→17 (MVP) → 20 (волна 2)), `shared.ts`
  (`TrainingTab += 'health_studio'`), `nav.ts` (подзаголовок зоны), `TrainingStudioHub.tsx` (lazy-секции, `case`,
  `hasOverview`/`resolveInitialSection` для `health`, `readings`), `TrainingIntelligenceDashboard.tsx`
  (алиасы/счётчик/поиск/фильтры), `modules.ts` (`TOGGLEABLE_STUDIO_IDS += 'health'`, `health:*`), `App.tsx`
  (`onNavigate` в `TrainingScreen`, `NAV_TARGETS` для `labs*`/`support-calculator`), `TrainingScreen.tsx`
  (прокинуть `onNavigate`). Тесты 6→7 / 12→17 обновить осознанно (`training-studios`, `training-studio-hub`,
  `training-studio-dashboard`, `training-studio-recovery`, `training-native`, `modules`).
- **Перенос без дублей:** `labs` → `LabsScreen` с новым `embedded`-пропом (не переписывать; 5 подвкладок
  остаются; вход «Анализы» в нижней навигации остаётся, опц. алиас на студию позже; deep-link алиасы `labs*` →
  `health_studio/labs`); `supps` → `SupportCalcToolsHub` (6 режимов) переносится в секцию, дублирующие входы в
  Support → редирект; главный калькулятор (`AutoCalculator`) остаётся в Support, кнопка «Главный калькулятор
  поддержки →» через `onNavigate` (`support` → `generator` → `calculator`, `initialSubTab='calculator'`); `body` →
  `HealthDiary` монтируется/линкуется (общие ключи `he_health_diary`/`he_neuro_diary`), не копия.

### 6.2. Фичи HS (каталог по ID; волна в скобках)

- **Пульт:** **P1** 3D-организм «Системы» (`TZRisk3DModel`: 34/39 органов, `risk-anatomy-{male,female}.glb`
  CC BY 4.0; статусы 8 систем → 6 цветов; лениво; `health-system-status.engine.ts`) (1) · **P2** Индекс здоровья
  2.0 (кольцо 0–100, 6 подшкал, тренд 7/30/90, «3 что тянут вниз»; `health-score-v2.engine.ts` + v3-обёртка) (1) ·
  **P3** «Что изменилось» (лента: выход/возврат из нормы, шаг >30–50%, монотонный тренд 3+ точки, новый симптом,
  скачок веса, падение HRV, просрочка; фильтр 7/30/90; `health-watch.engine.ts`, `he_health_watch_v1`) (1) ·
  **P4** «Что делать» (3–5 карточек-действий с приоритетом; `health-actions.engine.ts`, `he_health_actions_v1`) (1) ·
  **P5** Линза ААС (бейдж + `onCycleRange` рядом с диапазонами; `health-lens.ts`) (1) · **P6** Дайджест недели (2).
- **Анализы 2.0:** **L1** Панели со статусом и дельтой (`labs-panels.engine.ts`; 12+ групп: ОАК/липиды/печень/
  почки/щитовидка/гормоны-HPG/железо/воспаление/углеводы/витамины/моча/коагуляция; «N из M в норме», дельта,
  «что это значит» + источник) (1) · **L2** Диапазоны без вранья (лаба/приложение/на курсе рядом, конфликт явно;
  `lab-reference-conflict.ts`) (1) · **L3** Тренд с разметкой событий (курс/инъекции/БАД/болезнь/визит;
  `health-annotations.ts`, `LabTrendAnnotated.tsx`) (1) · **L4** Сравнение «до/после» (2) · **L5** План добора
  анализов (`labs-gap-plan.ts`; `REQUIRED_LABS_PER_PHASE`, `DRUG_LAB_TRIGGERS`, tier) (1) · **L6** Очередь импорта
  OCR/ИИ → проверь → подтверждено (`lab-import-queue.ts`) (1) · **L7** Скоры и индексы карточками (HOMA-IR, TyG,
  FIB-4, eGFR+UACR KDIGO, HCT-ступени, HPG, PREVENT/SCORE2; `HealthScoreCards.tsx`) (1) · **L8** «Спроси почему»
  (`health-explain.engine.ts`, `HealthExplainSheet.tsx`; правила, не LLM) (2) · **L9** Отчёт по анализам PDF/CSV (2).
- **Тело и боль 2.0:** **B1** Полная 2D-карта (M/F, спереди/сзади, ~70–106 зон со сторонами; heat 0–10; лог:
  сила/тип/триггеры/заметка; слои сейчас/7д/30д; `health-body-map.engine.ts`, `BodyMap2D.tsx`; миграция 9→полные
  без потерь) (1) · **B2** 3D-боль (`hulk.glb`, ~40–60 якорей, лениво; сейчас 13) (1–2) · **B3** Динамика зоны
  (спарклайн, «боль переезжает», средняя/пик) (1) · **B4** Связь с тренировками (`pain-correlation.engine.ts`) (2) ·
  **B5** Триггерные точки — **не дублировать: ссылка/слой на раздел `trigger_points` студии «Суставы» (JT, §7)**
  (3) · **B6** Карта врачу (печать) (2) · **B7** Дневник здоровья — `HealthDiary` `embedded` (1) · **B8**
  Нейро/психика (2).
- **БАД и препараты 2.0:** **S1** Подбор БАД — UI для готовых `supplement-finder.engine.ts` и
  `supplement-optimizer.engine.ts` (0 использований в UI!) (`StudioHealthSuppsFinder.tsx`) (2; вопрос — не в волну
  ли 1) · **S2** Мой стек (доза/время/приверженность/стоимость; утро–день–вечер–ночь–натощак; «просрочено/
  заканчивается») (2) · **S3** Конфликты и синергии 2.0 (матрица «мой стек × стек», стеки эффектов; herb-drug
  dataset MIT 592 + DDInter/OpenMRS DDI — проверить лицензии) (2) · **S4** Покрытие дефицитов (матрица «дефицит ×
  что закрывает в стеке»; `SuppCoverageMatrix.tsx`) (2) · **S5** Точечные расчёты — перенос `SupportCalcToolsHub` +
  handoff (1) · **S6** Точечно по анализам (только `tier`-рекомендации, safe wording) (2).
- **Профилактика 2.0:** **Pr1** Календарь «сдать/пройти» (4 состояния: просрочено/сейчас/скоро/план;
  `prevention-due.engine.ts`) (1) · **Pr2** Риск-скоры (PREVENT 10/30, SCORE2/SCORE2-DM, FIB-4, eGFR/UACR KDIGO,
  HCT, HPG; `ClinicalRiskScores`) (1) · **Pr3** Скрининг «натурала» (только с РФ-источниками; нет источника —
  «нет данных») (2) · **Pr4** Ретейст-часы (`retestFrequency` из `blood-stack-macro`; `.ics`) (1) · **Pr5**
  Напоминания (локальные, `core/notifications.ts`; правила health) (2) · **Pr6** What-if риска (слайдеры
  LDL/САД/HbA1c/вес/курение → PREVENT/SCORE2 до/после; «модель, не прогноз») (2).
- **Динамика 2.0:** **D1** Единый таймлайн (`health-timeline.engine.ts`, `HealthTimeline.tsx`) (2) · **D2**
  Сравнение периодов (2) · **D3** Отчёт за период 30/90 (2) · **D4** Эпизоды (3).
- **Визит и документы 2.0:** **V1** Подготовка к визиту (одностраничник, печать/PDF; `health-visit-report.ts`,
  `VisitPrepSheet.tsx`) (2) · **V2** Вопросы и «открытое» (2) · **V3** Документы (PDF/фото → OCR → проверка →
  привязка; `health-documents.ts`) (2).
- **Устройства 2.0:** **W1** Центр устройств (Health Connect/Apple Health статус, синк, импорт файлов, карточки
  сна/HRV/пульса/шагов/АД/веса; `StudioHealthDevicesSection.tsx`) (2) · **W2** Корреляции (scatter + r + n + 4
  лага, «корреляция ≠ причина»; `health-correlations.engine.ts`) (3) · **W3** Сон/HRV baseline (карточки;
  `computePersonalHrvBaseline`/`sleep-facts`) (2).
- **Сквозные:** **X1** Напоминания (2) · **X2** Экспорт/бэкап JSON health-среза, PDF, CSV (1) · **X3**
  Стрики/бейджи (3) · **X4** AI-ассистент опционально (только ответы из данных, BYOK/локально) (3).

### 6.3. Волны, приёмка, anti-scope, риски

- **HS-волна 0 (подготовка):** спека модели событий (`lab/symptom/dose/injection/visit/document` с источником и
  статусом `manual|ocr_ai|confirmed`), маппинг на ключи `localStorage`, единый event-проектор (не плодить 5-ю копию
  хранилища), список разделов/алиасов, макет в Training Ledger.
- **Счётчики реестра (согласовать одним изменением):** база 12 + HS 5 (MVP) + JT `trigger_points` 1 + JT `movement` 1
  - HS волна 2 (3) → итог 17 (HS-1+JT W0) → 20 (HS-2) → 22 (все). `STUDIO_SECTION_COUNT`, `studioZoneSummary`,
    `training-studios.test.ts` и др. обновляются вместе с волной, которая добавляет разделы.
- **HS-волна 1 (MVP, 5 разделов):** P1–P5, L1–L3, L5–L7, B1, B3, B7, S5, Pr1, Pr2, Pr4 (+X2). **DoD:** 7-я студия
  открывается; 3D-организм кликабелен на реальных данных; «что изменилось»/«что делать» работают на локальных
  данных; панели с дельтой; 2D-карта с полной миграцией 9→полные; хаб перенесён и handoff живой; календарь
  профилактики и ретейст-часы; `tsgo` 0; профильные vitest; `verify:apk-design` OK; QA 390×844 / 1440×900 ×
  dark/light/amoled (+apk-light); все мед. числа — со ссылкой или «нет данных».
- **HS-волна 2:** P6, L4, L8, L9, B2, B4, B6, B8, S1–S4, S6, Pr3, Pr5, Pr6, D1–D3, V1–V3, W1, W3, X1 (+ разделы
  `dynamics`, `visit`, `devices` → 20 разделов).
- **HS-волна 3:** B5 (ссылка на JT), D4, W2, X3, X4.
- **Anti-scope:** DICOM/КТ/МРТ-вьюер; свой brain-атлас; ИИ-диагнозы/LLM-извлечение без ревью; ААС-дозирование в
  хабе БАДов; дублирование Recovery/Joints/Labs/Biomechanics (только агрегация/ссылки/новые механики).
- **Риски/проверить до кода:** медбезопасность (источники); тесты-«сторожа» 6/12 → 7/17/20; `s`-state-bag
  `SupportScreen` (`UnifiedSynergyCalculator`, `SupportEffectiveDose`) на новом месте; `LabsScreen` 3108 строк —
  `embedded`/`initialMode` минимально, не переписывать; кросс-переход «БАД-расчёты → главный калькулятор» требует
  `onNavigate`; 3D (`PainZone3D`/Three.js) — только лениво, `open-anatomy` (7.8 МБ) не тащить; миграция зон
  9→полные; лицензии (AGPL — идеи, MIT/Apache — код/данные с атрибуцией).
- **Открытые вопросы (из v2):** S1 — волна 1 или 2; 3D-организм в MVP?; скрининг-гайдлайны РФ (нужны источники)
  или только «анализ-ориентированные» ретейсты; триггерные точки — решено: отдельный раздел JT (§7).

---

## 7. Студия суставов: «Триггерные точки» + «Движение» (JT-серия)

> Источник (untracked WIP-документ другого агента; **не редактировать/не удалять** — план включён сюда):
> `docs/JOINTS-STUDIO-TRIGGER-POINTS-MASTER-PLAN-2026-12-30.md` (ред. 4). Решения пользователя: лицензия не важна,
> всё в свои файлы; PWA-билд исключён из проекта → медиа в оригинальном качестве, precache/PWA-бюджет не
> учитываем, ленивая загрузка — только для отзывчивости; медчестность сохраняется.

### 7.1. Структура и реестр

- `joints_studio`: сейчас 1 раздел `joints` → после **W0** `['joints','trigger_points']` (13 разделов в зоне),
  после **W10** `['joints','trigger_points','movement']` (14 разделов).
- `JointsSectionId += 'trigger_points' | 'movement'`; `JOINTS_SECTIONS +=` «Триггерные точки» (`label`, `icon`,
  `desc`, `keywords`: триггерная точка/триггер/миофасциальный/отражённая боль/спазм/зажим/«где болит»/trigger
  point/myofascial; `badgeKeys: ['trigger_points']`, `legacyModes: { trigger_points: {} }`) и «Движение»
  (`keywords`: анализ движения/походка/приседание/прыжок/симметрия/углы/gait/squat/jump/video/opencap;
  `legacyModes: { movement: {} }`).
- `TrainingStudioHub.tsx`: lazy `StudioTriggerPoints`/`StudioMovement`, `case` для разделов; оглавление/табы
  появятся сами (как 2-раздельная `exercise`); deep-link `joints_studio/trigger_points`/`movement` через
  `resolveStudioHub`/`resolveStudioTarget`.
- Тесты-замки: 12→13 (W0) →14 (W10): `training-studios.test.ts` (`sectionsOfStudio('joints')`,
  `studioZoneSummary`), `training-studio-hub.test.tsx`, `training-studio-recovery.test.tsx`,
  `training-studio-dashboard.test.tsx`, `training-native.test.tsx`. `STUDIO_SECTION_COUNT` 12 → 13 → 14 (и 17/20
  после HS — согласовать в одной волне реестра).
- Точечно: `JointMasterCard.tsx` — 1 строка-ссылка «Искать мышечный источник боли → Триггерные точки», в W5 —
  «Записать в дневник симптомов» → `saveJointSymptomEntry`; `package.json` — `import:myofascial` (и при
  необходимости `build:myofascial-*`); `docs/PROVENANCE-TRAINING-STUDIOS.md` — атрибуция.
- Не трогать: `biomechanics_lab`/`Biomechanics*`/`src/engines/cv/**` (только read-only импорт), `Diagnostic*`,
  `NutritionScreen.tsx`, `TrainingTimelineCard.tsx`, чужие WIP; не переписывать `JointMasterCard`; Prettier по
  легаси-монолитам не гонять.

### 7.2. Раздел `trigger_points` — 7 вкладок (`SegTextTabs`)

Шапка: заголовок, дисклеймер «Справочно, не диагноз», чипы-счётчики (области / мышцы / точки / исследования);
данные локальные, сеть не нужна.

1. **«Где болит» (Pain Locator)** — силуэт спереди/сзади, **16 областей**; тап/список ≥44px → карточки мышц-
   кандидатов (имя, 1–2 строки паттерна, чипы ТТ, переход в досье); порядок из референса + подпись «Порядок — не
   вероятность. Паттерны индивидуальны»; поиск по фразе (`searchTerms`), `Ctrl/⌘+K`; пустое состояние «Для этой
   области нет данных».
2. **«Мышцы» (Atlas: 119 мышц, 250 ТТ)** — список/фильтр по 16 областям, «12 самых частых», pain-map (front/side)
   из `public/myofascial/pain-maps/`; досье: Trigger points, How It Feels, Muscle Anatomy, How to find, When to
   seek assessment (red flags), Test it at home, Practical first steps / Release / Self-care (доза/частота),
   Exercises for [muscle], Day to day, Symptoms, Causes, Clinical reference, Indexed studies, Related muscles;
   ссылки «каталог 897», «в прехаб/план», «Открыть в Биомеханике → Анатомия»; 3D-подсветка — W8 (без выдуманных
   координат).
3. **«Проверка» — 4 шага** — (1) 1–3 области; (2) характер/что усиливает/длительность (чипы); (3) вопросы,
   **сначала red-flag скрин 2 уровней** («срочно сегодня» / «к врачу в течение дней»); (4) результат: мышцы-
   кандидаты + «обсудите с врачом/тренером» + ссылки (досье, Диагностика, Биомеханика-Анатомия); при red flag —
   стоп-экран, мышцы не показываются.
4. **«Лечение и упражнения»** — 259 упражнений (название, шаги, доза duration/frequency, мышца/область, постер,
   ссылка на оригинал; поиск/фильтры; сшивка с каталогом 897; «взять в прехаб/план»; `<video preload="none">`
   локально); Treat — self-care/manual therapy/needling/обзоры с дисклеймером «справочно, не назначение», без
   дозировок в формате инструкции.
5. **«Гайды» (221)** — список/поиск/категории; страница — очищенный HTML → markdown; ленивая загрузка (индекс +
   per-guide JSON).
6. **«Наука» (547)** — карточки (название, авторы, год, журнал, тип дизайна, категория, DOI/ссылка, теги, мышца),
   поиск/фильтры; числовой evidence score референса не копируем (тип дизайна + год); опц. библиография 300
   записей (CC BY 4.0, DOI 10.5281/zenodo.25021754).
7. **«Дневник» (Tracker)** — запись (дата, области 16, боль 0–10, мышца-кандидат, что помогло, заметка ≤500) →
   `he_trigger_point_log_v1` (валидация/upsert как `joint-symptom-log.engine.ts`); тренд 14д, Δ7, «частая
   область», heatmap («Моя карта боли»), экспорт JSON/текст «сводка для врача/тренера» с дисклеймером; связки
   `saveJointSymptomEntry`, `notifyIntelUpdated()`; `he_pain_diary` не дублировать.

### 7.3. Раздел `movement` — «Движение · 3D-анализ по видео» (W10, OpenCap-подход)

- Источник: галерея/камера (APK — нативное видео, web — file input); подсказки съёмки (сбоку/спереди, дистанция,
  свет, 30 FPS, человек в кадре целиком).
- 5 режимов: Приседание · Приседание на одной ноге · Ходьба · Прыжок · Свободный
  (`src/data/studios/movement-profiles.ts`).
- On-device: MediaPipe Pose (33 точки + `world_landmarks`; read-only импорт `src/engines/cv/pose-*`,
  `video-frame-sampler`, `video-overlay-renderer`) → углы (ТБС, колено, голеностоп, наклон туловища; фронтально:
  проекция колена/вальгус-тренд, наклон таза, L/R-асимметрия), повторы/фазы/ROM/пиковые углы/темп;
  `movement-analysis.engine.ts`.
- Визуал: 3D-скелет (Three.js) + 2D-оверлей; графики углов; таймлайн с фазами; сводка L/R и симметрия
  (`BarChart`); «Сохранить результат» (JSON/в дневник), «в прехаб/протокол», ссылки «Биомеханика → видео/CV»,
  «связать с ТТ/мышцей».
- Честность: одна камера ≠ OpenCap; углы — эвристика по позе; кинетику/силы не обещаем (максимум модельная
  оценка с пометкой); дисклеймер «не диагноз»; плохое качество → «не удалось оценить».
- **DoD:** `joints_studio` = 3 раздела, счётчик 14; движковые тесты на синтетических landmarks
  (углы/повторы/симметрия/детерминизм); UI (fallback без камеры/WebGL, 44px, дисклеймер, jsdom-fallback); QA
  390×844; `verify:apk-design`.

### 7.4. Волны JT (жёсткий порядок W0→W13; каждая оставляет репозиторий зелёным)

| Волна   | Что                                                                                                                                                                                                                                                                                        | Файлы                                                                                                                             | DoD                                                                                                                                                 |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **W0**  | Реестр+каркас: `JointsSectionId`, `JOINTS_SECTIONS` (+1), lazy `StudioTriggerPoints`, заглушка с шапкой/дисклеймером, тесты 12→13                                                                                                                                                          | `training-studios.ts`, `TrainingStudioHub.tsx`, `StudioTriggerPoints.tsx`, 4 теста                                                | студийные vitest + `training-native`, `tsgo`, `verify:apk-design`                                                                                   |
| **W1**  | Импорт-пайплайн: `scripts/import-myofascialpain.mjs` (`npm run import:myofascial`) → JSON + медиа в оригинальном качестве + `import-report.json`; идемпотентность                                                                                                                          | скрипт, `src/data/myofascial/**`, `public/myofascial/**`                                                                          | `import-report.json` (111/119 мышц, 250 ТТ, 16 областей, 259 упр., 221 гайд, 547 иссл.; видео/картинки; пропуски перечислены); повтор = те же файлы |
| **W2**  | Данные/маппинг/RU: `mapping.ts`, `*Ru`-поля, движки `trigger-point-{locator,screening,log,evidence}.engine.ts` + валидационные тесты                                                                                                                                                       | `src/data/myofascial/mapping.ts`, `src/engines/studios/trigger-point-*.ts`, тесты                                                 | vitest движков/данных; `tsgo`                                                                                                                       |
| **W3**  | UI «Где болит» (16 областей, поиск, ⌘K; SX-09 ситуации/паттерны/пути) + «Мышцы» (119, фильтры, досье, pain-map)                                                                                                                                                                            | `StudioTriggerPoints.tsx`, `...Map.tsx`, `...Muscle.tsx`, тесты                                                                   | UI-тесты, пустые состояния, 44px/клавиатура, дисклеймер; скриншоты 390×844                                                                          |
| **W4**  | «Проверка» 4 шага + 2-уровневый red-flag стоп-экран + результат                                                                                                                                                                                                                            | `...Check.tsx`                                                                                                                    | UI-тесты веток urgent/clinician/self-care; без «вероятностей»; дисклеймер                                                                           |
| **W5**  | «Дневник»: запись/список/тренд/heatmap/экспорт JSON+текст; ссылка из `JointMasterCard`, «в дневник сустава»                                                                                                                                                                                | `...Diary.tsx`, движок log, `JointMasterCard.tsx`                                                                                 | тесты движка (валидация/upsert), UI; экспорт с дисклеймером                                                                                         |
| **W6**  | «Наука» (547) + «Гайды» (221): поиск/фильтры, ленивая загрузка, атрибуция                                                                                                                                                                                                                  | `...Studies.tsx`, `...Guides.tsx`                                                                                                 | тесты поиска/фильтров/lazy; `build` exit 0                                                                                                          |
| **W7**  | «Упражнения» (259) + «Лечение» (Treat): карточки, шаги, постеры, связка с 897/прехабом; дисклеймеры                                                                                                                                                                                        | `...Exercises.tsx`                                                                                                                | тесты карточек/поиска; «в план недели»; дисклеймер у Treat                                                                                          |
| **W8**  | 3D-атлас: (а) подсветка групп HMR/Open Anatomy; (б) **myPhysione 3D** (8 регионов × 7 слоёв = 56 GLB, 2 883 структуры, 5.74 млн треуг.; клик по структуре, origin/insertion, нервы/сосуды, exploded view, слайдер движения, «Test yourself»); fallback без WebGL; загрузка по региону/слою | `...3D.tsx`, `scripts/import-msk3d.mjs`, `public/models/msk3d/**`, `src/data/msk3d/catalog.json`                                  | jsdom-fallback; dispose/DPR/IntersectionObserver; reduced-motion; визуальный QA                                                                     |
| **W9**  | RU/EN-словарь, кросс-ссылки (Биомеханика/Диагностика), QA-волна, provenance, память                                                                                                                                                                                                        | `trigger-points-i18n.ts`, тесты, docs                                                                                             | EN-тесты без кириллицы; QA 390×844/1440×900 × темы; `verify:apk-design`; prettier                                                                   |
| **W10** | «Движение» — третий раздел (OpenCap-подход): см. §7.3                                                                                                                                                                                                                                      | `training-studios.ts`, `TrainingStudioHub.tsx`, `StudioMovement*.tsx/.css`, `movement-analysis.engine.ts`, `movement-profiles.ts` | см. §7.3                                                                                                                                            |
| **W11** | Интеграции: дашборд студии (SX-01), единый поиск ⌘K (SX-02), шаринг PNG/PDF (SX-11), связь с Диагностикой (SX-12), напоминания (SX-14), бэкап/восстановление (SX-15), избранное/недавние (SX-16)                                                                                           | `StudioJointsDashboard.tsx`, `studio-search.ts`                                                                                   | тесты поиска/дашборда/бэкапа; скриншоты; `verify:apk-design`                                                                                        |
| **W12** | Движение-2: импорт OpenCap CSV/JSON/TRC/MOT (SX-03), экспорт OpenSim (SX-04), сравнение сессий (SX-05), live-камера (SX-06), корреляции с нагрузкой/сном (SX-13)                                                                                                                           | `movement-import.ts`, `movement-export.ts`, `StudioMovementCompare.tsx`                                                           | тесты фикстур/форматов/сравнения; битые файлы → честная ошибка                                                                                      |
| **W13** | Контент-расширения: ортопед-тесты (SX-07), «Мои триггерные точки» (SX-08), мини-квиз (SX-10), 3D-маркеры ТТ (SX-17, только после калибровки), глоссарий/мифы (SX-20), голосовой ввод (SX-18), онбординг (SX-19)                                                                            | `ortho-tests.ts`, `StudioTriggerQuiz.tsx`, `glossary.json`                                                                        | тесты контента/ссылок; 3D-маркеры только после калибровки                                                                                           |

### 7.5. Данные, источники, лицензии, риски

- **MyofascialPain.com** (бесплатно, без аккаунта; автор Marcus Yu Bin Pai): 119 мышц, 250 ТТ, 16 областей,
  4-шаговый Symptom Checker, 221 гайд, 547 исследований, 259 упражнений, медиа/видео; 12 частых мышц; red flags
  2 уровней. Импорт: `fetch` + JSDOM (jsdom уже в devDeps), sitemap `613 URL`, исследования со страницы
  библиотеки; медиа в оригинальном качестве. Модель: `BodyPainRegionId` (16), `TriggerPointDef`,
  `TriggerMuscleDef` (`bundleIds` из `full-body-muscles.json` 107, `hmrGroupIds` 44, `studyIds`,
  `relatedMuscleIds`, `searchTerms`), `StudyDef`; ленивые `muscles.json`/`studies.json`/per-guide JSON. Маппинг 16
  областей ↔ 9 зон `PAIN_ZONE_LIST` ↔ 8 суставов `JOINTS`.
- **myPhysione** (`myphysione.com`): 8 регионов × 7 слоёв = 56 GLB, 2 883 структуры, `window.AV.cat` v2; Svitylo
  1.2.0 / Z-Anatomy CC BY-SA 4.0 / BodyParts3D CC BY 4.0; пометка «preview / license audit pending / no anatomical
  review», конечности справа; грузим по региону/слою.
- **OpenCap** (Stanford/Utah; `opencap-core` Apache-2.0, статья Uhlrich et al. 2022 PLoS Comput Biol doi
  10.1371/journal.pcbi.1011462): берём продуктовую модель «видео → 3D-скелет → углы → симметрия → экспорт» на
  MediaPipe Pose + Three.js, on-device; Python/OpenSim/OpenPose/облако не переносим.
- **Лицензии:** MyofascialPain.com — копирование разрешено (атрибуция в `_meta`/подвале), bibliography CC BY 4.0
  (Zenodo DOI 10.5281/zenodo.25021754), free-exercise-db Unlicense, `aicuc/trigger-point-atlas` MIT (44 ТТ;
  координаты — только после калибровки), OpenCap/OpenSim/ExRx — идеи/цитирование.
- **Риски:** объём контента большой (медиа не пережимаем, PWA-бюджет не учитываем — решение пользователя);
  парсинг вёрстки может меняться (проверки пропусков, `import-report.json`, ручная сверка контрольных полей:
  trapezius 6 ТТ/TrP1, QL 4, piriformis 4); RU-перевод большого объёма (приоритет UI/мышцы/чекер; EN рядом,
  перевод помечать); медграницы («не диагноз/не лечение», Treat справочно, red flags → стоп, никаких новых
  доз/порогов без источника); 3D myPhysione — preview; одна камера — эвристика, кинетику не обещаем;
  `src/engines/cv/**` только read-only; тесты-замки 12→13→14; frozen `biomechanics_lab` не трогать.
- **Anti-scope:** не создавать отдельную студию под триггерные точки (HS — 7-я студия «Здоровье», §6; триггерные
  точки — раздел студии «Суставы»); не править `Biomechanics*`/`Diagnostic*`/`engines/cv/**`; не брать
  Python/OpenSim/OpenPose/облако; не считать кинетику; не копировать числовой evidence score; не дублировать
  `he_pain_diary`; не переписывать `JointMasterCard`; не гонять Prettier по легаси-монолитам.

---
## 8. Глобальный редизайн всех вкладок и новая навигация (UI-серия)

> **Решение пользователя (30.12.2026):** полный редизайн **всех** вкладок приложения на топ-уровень, единый
> качественный стиль; можно добавить **стекло и свет**; продумать **более удобную систему навигации/расположения
> вкладок** (не «обычная»); «Студию диагностики» — тоже полностью под новое оформление; **«Биомеханику» не трогаем**;
> **Windows-десктоп** (оформление) — другой агент, не лезем. Работать по skill `design-overhaul` (+ `app-design-quality`,
> `ui-design`, `opencode-design-*`).

### 8.1. Видение и сигнатура (одно, решительное)

**«Lumen Ledger» — световой журнал** (эволюция «Тренировочного журнала мастера» на всё приложение):

- **Идея:** «приборная панель мастера в стекле и свете»: глубокий графитовый холст (не чёрный) с 1–2 мягкими
  световыми полями (aurora) на экран; серифные заголовки-обложки + чистый sans; тонкие 1px-линейки; табличные
  цифры; стеклянные **только** слои навигации/оверлеев (верхний контекст-бар, нижний док/рейл, палитра команд,
  шиты, липкие сегмент-рейлы, тосты). На светлой теме — «фарфор/перламутр»: молочно-белые поверхности, мягкие
  тени, тёмные чернила; AMOLED — истинный чёрный + тонкие световые кромки; APK-light — те же токены.
- **Сигнатура:** (1) **световая линза** — активный пункт дока/рейла/сегмента подсвечен мягким aurora-свечением
  изнутри стекла; (2) **линейка показаний** под заголовком экрана (3–5 ключевых чисел `tabular-nums` с
  подписями-оверлайнами); (3) **стеклянный док-капсула** с центральной «＋» и плавным «магнитом» к активной
  вкладке; (4) **серифная обложка** экрана (display 30–34px) + оверлайн 11px uppercase.
- **Не делаем (анти-слоп):** фиолетовые градиенты «без причины», одинаковые скруглённые карточки на всё,
  glow/пульсации на каждом элементе, стекло на контентных карточках, тени-«облака», неон-рейнбоу, анимацию
  каждого чиха. Свет и стекло — дозированно (chrome + 1–2 акцента на экран), контент — спокойные solid/tinted
  поверхности.
- **Три темы + APK-light:** `:root` (dark-графит), `[data-theme='light']` (фарфор), `html.app-native` +
  `data-apk-theme` (`amoled` = #000 + кромки, `light` = те же light-токены); `data-apk-accent` сохраняется.
  Контраст AA: 4.5:1 текст, 3:1 крупный/UI, проверять расчётом до кода и аудитом после.

### 8.2. Дизайн-система v2 (эволюция существующих токенов, не второй словарь)

- **Где живёт:** токены — в `src/styles.css` новым номерным разделом `/* === DESIGN V2 (Lumen Ledger) === */`
  (переопределяет/дополняет семантические роли в `:root`, `[data-theme='light']`, `html.app-native`, amoled-блоки)
  и в `src/styles-native.css` (номерной раздел, селекторы только `html.app-native`); `styles-athletic.css` — алиасы;
  **папку `design-system/` не создавать** (запрет skill). Примитивы — `src/ui/kit/` (`Icon`, `AppBar`, `Dock`, `Rail`,
  `SegmentedRail`, `GlassSheet`, `HubGrid`, `ScreenHeader`, `StatRuler`, `CommandPalette`, `QuickSheet`), поверх
  `StudioKit` остаётся для студий. Старые имена (`--text`, `--surface-1/2`, `--accent*`, `--ss-*`, `--pf-*`, `--ts-*`)
  маппятся на новые роли — существующие экраны получают новую палитру без переписывания.
- **Токены (роли):** `--bg/--surface-1..3/--surface-glass`, `--ink/--ink-dim/--ink-faint`, `--rule/--rule-strong`,
  `--accent/--accent-soft/--accent-contrast` (плюс семантика `--ok/--warn/--danger/--info` + `-soft`),
  `--glass-bg/--glass-bg-strong/--glass-border/--glass-blur` (12–18px), `--aurora-1/2/3` (только фоновые световые
  поля hero/chrome), `--elev-1/--elev-2`, `--focus-ring`, `--radius-s/m/l` (10/14/20), `--font-display`
  (`'Palatino Linotype','Book Antiqua',Georgia,serif`), `--font-ui` (`Inter/Aptos/system-ui`), `--motion-fast 140ms`,
  `--motion-base 220ms`, `--motion-slow 320ms`, `--ease-out cubic-bezier(.2,.7,.2,1)`.
  Fallback-значения — только `var(--x, #hex)`; raw-hex вне fallback в новых файлах запрещён.
- **Типографика:** Display 34/28/24 (serif) · Title 20 · Lead 16 · Body 15/14 · Label 13 · Overline 11 (uppercase,
  tracking) · основной текст ≥12px, микрошрифт 0; `font-variant-numeric: tabular-nums` для чисел.
- **Стекло/свет — правила:** `backdrop-filter` только в chrome-классах (`.lx-glass`, `.lx-dock`, `.lx-bar`, `.lx-sheet`,
  `.lx-palette`, `.lx-rail`); не более 2 размытых слоёв одновременно; `@supports not (backdrop-filter)` → solid
  fallback; `prefers-reduced-transparency` (если поддержан) → solid; `prefers-reduced-motion` → без переходов/параллакса;
  aurora-поля — 1–2 на экран, через `--aurora-*`-токены, не на каждый блок.
- **Иконки:** свой `Icon` (24-сетка, stroke 1.6, `currentColor`, `aria-hidden`/`aria-label`) на базе 64 существующих
  `ui/native/NativeIcons.tsx` + добор; эмодзи в заголовках/кнопках/табах заменяются по волнам (смысловые — SVG).
  Без новых зависимостей (lucide — только референс).
- **Движение:** press-scale 0.98, подсветка активного пункта дока, появление шитов 220ms; всё отключаемо
  `prefers-reduced-motion`.
- **Совместимость:** старые токены/классы продолжают работать (алиасы), старые CSS-переменные `--ds-*`/`--dl-*`
  выводятся из обихода только в DG-волне диагностики.

### 8.3. Новая навигация и расположение вкладок

**Проблема сейчас:** 14 корневых табов, из них 7 в нижнем баре (Главная, Тренинг, Питание, Анализы, Риски, Фарма,
БАДы); Профиль/Статьи/Магазин — только с главной, Тренер — угловая кнопка, Календарь/Заметки/Журнал — только FAB;
дубли входов (Риски в Labs и отдельный таб; Метаболика в Питании и в студии); Nutrition — 25 подвкладок с эмодзи
и 4 секции + 6 «сирот»; Risk — до 4 уровней вложенности; Support — секции×вьюхи; `data-tab` используется тестами.

**Целевая модель (рекомендуется):**

1. **5 пунктов нижнего дока** (mobile/APK/web-mobile) + центральная стеклянная «＋»:
   **Сегодня** (`home`) · **Тренировка** (`training`) · **＋** · **Здоровье** (hub: `labs`/`risks`/`pharma`/`support`
   как сегменты внутри) · **Питание** (`nutrition`).
   **Профиль** — аватар в правом верхнем углу ContextBar (и в Quick Sheet). Вторичные (Календарь, Заметки, Журнал,
   Тренер, Статьи, Магазин) — из Quick Sheet («＋») и Command Palette; deep links сохранены.
   *Альтернатива (если пользователь захочет):* 5-й слот — Профиль, Здоровье — из Сегодня/палитры. Решение фиксируется
   на старте UI-W1 одной строкой и не меняется в волне.
2. **Desktop web (≥1180px, не Windows-приложение):** левый стеклянный **Rail** (те же 5 + вторичные + Профиль внизу),
   ContextBar сверху. Windows-десктоп (`isDesktopApp()`) остаётся на `DesktopChrome` — **не трогаем**.
3. **ContextBar (стеклянный верх):** назад (история) · крошки (`Тренировка / Студия нагрузки / Сила`) · display-заголовок ·
   действия экрана · поиск (⌘K) · синк · язык · аватар→Профиль. Сворачивается при скролле; safe-area в APK.
4. **Command Palette (⌘K / Ctrl+K / кнопка поиска / `/`):** единый индекс: вкладки и экраны · зоны/студии/разделы
   (`searchStudioIndex`) · калькуляторы · упражнения (каталог v2 + `EXERCISE_CATALOG`) · действия («добавить еду»,
   «записать тренировку», «замер», «отчёт») · недавние/закреплённые; группы, fuzzy, клавиатура, `aria-activedescendant`;
   переход через `resolveNavTarget` / `training-open-tab` / `resolveStudioTarget`. Это «верхний уровень» навигации:
   любой экран/раздел — в 2 нажатия.
5. **SegmentedRail (единый компонент под-навигации):** липкая стеклянная лента с underline-индикатором, скроллом,
   roving focus, `role=tablist`; заменяет `.tp-tabs-*`, эмодзи-пилюли Nutrition/Support/Labs/Risk и прочие
   самодельные табы; сохраняет `data-tab`/`data-tab-id` (там, где на них опираются тесты, — оставить/обновить осознанно).
6. **Quick Sheet («＋»):** быстрые действия (еда, вода, тренировка, замер, заметка, событие) + переходы (Календарь,
   Заметки, Журнал, Тренер, Статьи, Магазин, Профиль). Заменяет/дополняет `NativeFab` (сохранить `<NativeFab` в
   `App.tsx` или осознанно обновить `apk_markers.rs` — маркер проверяет наличие).
7. **Hub-паттерн:** «Здоровье» — страница-хаб (4 карточки-раздела с живыми показаниями: Анализы, Риски, Фарма, БАДы);
   «Тренировка» — hero-зоны (5) → студии; «Сегодня» — дашборд-обзор (чек-ин, тренировка, питание, здоровье, серия).
8. **Совместимость/контракты:** `Tab` union и все старые id/алиасы остаются валидными; `NAV_TARGETS`/`resolveNavTarget`
   работают; `data-tab`/`data-badge`/`aria-current` на пунктах дока/рейла/хаба; свайп между primary (APK) — по 5;
   prefetch, бейджи, haptics — сохранить; `he_sup_nav_v1` и др. ключи не ломать.
9. **Реестр навигации:** `src/ui/nav-registry.ts` — единый источник: destinations (id, label RU/EN, icon, badge key,
   screen, legacy Tab ids, deep-link aliases, hub segments), вторичные, quick actions; `App.tsx` рендерит док/рейл/
   палитру из реестра. Тесты: `nav-registry.test.ts` (уникальность, покрытие всех `Tab`, алиасы, deep links).
10. **Миграция тестов:** `training-native` (5 `.training-hero-zone`), `training-studio-routing` (нет `.tp-tabs-cats`),
    `apk-top-pack`, `swipe-tabs-native`, `desktop-*` (не трогать), `labs-risk-native`, `nutrition-native`,
    `pharma-support-native`, `home-profile-shop-native` и др. — обновлять осознанно в своих волнах, не удаляя проверки.

### 8.4. Волны редизайна и область

| Волна | Что | Ключевые файлы | Приёмка |
|---|---|---|---|
| **UI-W0 «Фундамент»** | Токены v2 (dark/light/amoled/apk-light), типографика, стекло/свет, движение, `Icon` + базовые примитивы `src/ui/kit/`, обновление QA/контраст-скриптов на все экраны, `docs/DESIGN-V2.md` (правила, токены, паттерны), до/после-скриншоты эталонных экранов | `styles.css` (новый раздел), `styles-native.css` (номерной раздел), `src/ui/kit/*`, QA-скрипты в `%TEMP%` | токены AA в 4 темах (тест), `verify:apk-design` OK, QA-скрипт считает весь app, скриншоты |
| **UI-W1 «Оболочка и навигация»** | `nav-registry.ts`, `App.tsx` (док/рейл/ContextBar/аватар/Quick Sheet/Command Palette), шелл «Здоровье» (7-я студия «Здоровье» §6 / переходные сегменты `labs`/`risks`/`pharma`/`support`), свайпы/бейджи/prefetch, обновление тестов навигации; контент экранов пока в старом оформлении | `App.tsx`, `src/ui/kit/*`, `src/ui/nav-registry.ts`, `src/ui/kit/CommandPalette.tsx`, `QuickSheet.tsx`, `HealthHub.tsx` | все deep links работают (тесты), палитра ищет по разделам/упражнениям/действиям, `data-tab`-контракты, QA 390/1440 × 4 темы, клавиатура |
| **UI-W2 «Сегодня · Профиль · вторичные»** | ✅ **W2a (волна 18, 31.12.2026)**: «Сегодня» web/TG — hero-обложка + `ScreenHeader`, `StatRuler`, 4 секции (чек-ин/тренировка/питание/здоровье), Quick Sheet-плитки, degraded/error, RU/EN; APK PRO-лендинг на токенах v2/`Icon`/канон питания v2; Профиль hero + subnav на v2. **W2b (инкременты 1–2 ✅, 31.12.2026, `UI-V2-W2B-REPORT-2026-12-31.md`)**: токен-слой светлой темы для вкладок `User`/`Diaries`/`Reports`/`Settings` (web+APK, инлайн-белый/легаси-акценты → AA-токены), v2-поверхности аккордеонов/серифные заголовки, AA-кнопки экспорта отчётов; эмодзи→`NativeIcon` в 42 файлах контента (словарь `profile-i18n` без эмодзи, явный тип тостов, aria-label у иконочных кнопок, секции отчёта/снимок/печать без эмодзи, гард `profile-w2b-emoji-free`), 24 тестовых файла; QA 4 вкладок: web 16 / native 24 скриншота, контраст 0. **W2c ✅** (Заметки/Планер/Тренер, `UI-V2-W2C-REPORT-2026-12-31.md`): эмодзи-фри весь `ProfileScreen_v2` (гард расширен), `shareOutcomeText` без эмодзи, светлая тема `.tool-screen` (§127.17), key-warning заметок, 3 теста планера исправлены, полный `ProfileScreen_v2` 164 файла / 2114 passed, QA W2c web 24 / native 36 скриншотов, контраст 0. Дальше: W2d (Calendar/Notes/Journal/Coach/Articles/Marketplace — ToolScreenShell/ридеры/магазин) и глубокая переверстка диарей/отчётов под Ledger | `DashboardScreen*.tsx`, `ProfileScreen_v2/*`, `CalendarScreen.tsx`/`NotesScreen.tsx`/`JournalScreen.tsx`/`CoachScreen.tsx`/`ToolScreenShell*`, `ArticlesScreen.tsx`, `MarketplaceScreen.tsx`, `profile-*` CSS | каждый экран — v2-классы/токены, эмодзи→Icon, 44px, пустые/загрузка/ошибка, QA+контраст 0, профильные тесты зелёные; отчёт волны 18 — `docs/UI-V2-WAVE18-REPORT-2026-12-31.md` |
| **UI-W3 «Тренировка»** | **W3a инкременты 1–2 ✅ (01.01.2027, `UI-V2-WAVE19-REPORT-2027-01-01.md`)**: `TrainingScreen` hero (5 зон) + окно «Планирование» на v2-классах/токенах (`styles.css` §127.18, `styles-native.css` §127.17), hero — тёмная обложка, planning ниже ContextBar, QA hero/planning контраст 0 web+APK; затем шапка вкладок `.tp-tabs-head`, поднавигация/категории/пилюли, readiness-карточка, fallback и chrome конструктора (`styles.css` §127.19, `styles-native.css` §127.18; тесты `manual-exit-guard`/`training-v2`/guards 6 файлов / 58 passed). **W3b + W3c-1 ✅ (коммит `6b32937ff`)**: Ledger-студии на токенах v2 и сброс градиентных `h1/h2`; Библиотека — `--lz-*` → v2, light pink/violet/amber (web+APK), AA-фазовые цвета, `NativeIcon`-звёзды, APK-оверрайды §127.19; QA library/intellect 0 web+APK. **W3c-2**: проведение тренировки — `--heat-0…4`, активный масштаб `--accent/--accent-contrast`; Pulse Console hero — один градиент и AA; дневник — `diary-tokens`/`TrainingDiaryHub` на `--chart-1…12`, слой светлой темы §127.20, APK-поверхности §127.20; APK light accent `#366b00`; QA `qa-training-w3c.mjs` web 28 / native 42 скриншота — контраст 0. Хвост: режимы дневника/ExerciseLab/VBT без отдельных кадров (W7-свип), эмодзи в `TAB_LABELS`/`LibraryZone`; «Суставы» получают разделы `joints`/`trigger_points`/`movement` по JT (§7; W0/W10 — в своих волнах) | `TrainingScreen.tsx`, `TrainingScreen_parts/*` (кроме `Biomechanics*`/`Diagnostic*`), `TrainingStudio.css`, `library-zone.css`, `Studio*.css` | все 5 зон и студии в одном языке; `data-zone`/`data-studio`/`[data-studio-row]`; QA/контраст 0; тесты `training-native`, `training-studio-*`, `lab-*`, `rest-hooks-native` |
| **UI-W4 «Питание»** | ✅ **W4a-1 (01.01.2027, `UI-V2-WAVE20-REPORT-2027-01-01.md`)**: `NutritionScreen` hero на классах/токенах v2 (тёмная обложка, 4 карточки разделов, `NativeIcon`), ряд быстрых вкладок → `SegmentedRail` из 4 разделов, карта 25 вкладок сохранена (19 в `SECTION_TABS` + 6 «сирот» `EXTRA_SECTION_TABS`), `styles.css`/`styles-native.css` §127.21; QA hero 0 контраста web. ✅ **W4b–W4c-1 (инкремент 2)**: слой §127.22 (843 строки: текстовые литералы → токены v2 без привязки к теме + APK-light дубли, чёрное семейство → light ink, контейнеры с акцентной заливкой → `--accent-contrast`, solid-фоны light → семантические токены; `.nd-voice-cta`, APK-light `.plan-glass`/`.plan-tabbar` → `--surface-1` + blur off в `styles-native.css` §127.22, `.modern-pill[data-active]` → `--accent-contrast`, `--info: #1e40af` в light «Питания»), `--chart-10/#9a3412`, `--chart-11/#155e75` (light), микрокегль <9→9 в 13 файлах, активный режим КБЖУ — токен-цвет; QA web 20 / native 30 скриншотов (4 раздела × 2 вьюпорта × темы) — **контраст 0, microfont 0**; тесты 41 файл / 387 passed. ✅ **W4b-2/W4c-2 (инкремент 3)**: QA-обход **всех 25 вкладок** (`.tmp/qa/qa-nutrition-all.mjs`, меню ☰ → чип): web 100 скриншотов (25 × 2 вьюпорта × dark/light) — 0; APK native 150 (× dark/amoled/light) + light-перепрогоны — 0; исправлены: инвентарь §127.22 (все строковые литералы, +35 оттенков, black-family до `#242428`, `background: var(--accent)`, APK-light дубли бейджей), hero «Рецепты BB-PP» (тёмная обложка + пере-bind тёмной палитры), звезда-скрим → `--surface-1`, бейдж «BB» → `#6d28d9`, плитки графиков → `#1d4ed8/#6d28d9`, `mh`-кит dark `.35–.45` → `--ink-dim`, `--mh-success/#0f6a2f`/`--mh-warning/#92400e`, APK-light `.card/.glass-card` → `--surface-1`, `--accent-soft/0.08`, `--ok/#0f6a2f`, boot-loader без `#fff`; **S-03 (Питание)**: `NutritionStudioLink` (канон-вход в студию «Восстановление») в `metabolic`/`proteinkidney` + мост `he-open-training-tab` (`training-open-tab.ts` → `App.tsx`) + `styles.css` §127.23 + тест `nutrition-s03-canon-link.test.tsx`; тесты 47 файлов / 485 passed | `NutritionScreen.tsx` (структура — только по §7.4 и с сохранением функций/алиасов), `NutritionScreen_parts/*`, `NutritionScreen_parts/diary/*`, `styles.css` §127.22–23, `styles-native.css` §127.22, `training-open-tab.ts`, `App.tsx` (мост), `index.html` (boot-loader), тесты nutrition-* | все 25 вкладок доступны (маппинг в отчёте), функции не потеряны, QA/контраст 0, тесты nutrition-* зелёные |
| **UI-W5 «Здоровье» + HS-1** | ✅ **HS-волна 1 (01.01.2027, `UI-V2-WAVE21-REPORT-2027-01-01.md`)**: 7-я студия «Здоровье» — `health`/`health_studio`, разделы `pulse`/`labs`/`body`/`supps`/`prevention` (P1 статусы 8 систем в таблице, P2 индекс 2.0, P3 лента «Что изменилось», P4 «Что делать», P5 линза ААС, B1/B3/B7 2D-карта на 9 зонах дневника, S5 `SupportCalcToolsHub` → `supps` + handoff `support-calculator`, Pr1/Pr4 календарь 4 состояний, Pr2 `ClinicalRiskScores`, X2 экспорт JSON), реестр 7 студий / 17 разделов (14 алиасов), `LabsScreen` встроен обёрткой (`initialSubTab=current`, `.health-labs-embed`), `onNavigate` в `TrainingScreen` + `NAV_TARGETS['support-calculator']`, модули `health`/`health:*`, палитра `health: 'cross'`, стили `.tstudio [data-studio='health']` + `health-*`/`.hbm-*`; тесты `health-engine` 17 + `health-studio` 7 + обновлены 7 файлов счётчиков 7/17. ✅ **HS-1b (L1)**: `labs-panels.engine.ts` — 12 панелей анализов («N из M в норме», отклонения/критические, сортировка alert→watch→normal), сводка в `StudioHealthLabsSection` (метрики + чипы панелей/маркеров + «не сдано N из 12»); QA web 20 / native 20 — контраст 0; тесты 44 passed. ✅ **HS-1d**: P1 3D-организм (`HealthOrgan3D` + `health-3d-map`), B1 полная 2D-карта 95 зон + миграция 9→полные + быстрый лог, ✅ **HS-1c (L7)**: `health-score-cards.engine.ts` (HOMA-IR, FIB-4, eGFR CKD-EPI, ступени HCT, ИМТ) + сетка карточек в `StudioHealthLabsSection` (QA web 20 / native light 5 — 0; тесты 47 passed). ✅ **L2/L3/L5/L6** (`lab-reference-conflict`, `health-annotations` + `HealthTrendAnnotated`, `labs-gap-plan`, `lab-import-queue` + очередь в `StudioHealthLabsSection`); тесты 4 файла / 50 passed, QA web 20 / native light 5 — 0. ✅ **HS-волны 2–3 (волна 23, `UI-V2-WAVE23-REPORT-2027-01-01.md`)**: 8 разделов «Здоровья» (20 всего) — `dynamics` (D1–D4), `visit` (V1–V3), `devices` (W1–W3, включая корреляции W2), плюс P6/X3, L4/L8/L9, B2/B4/B6/B8, S1–S4/S6, Pr3/Pr5/X1/Pr6; 30 новых тест-файлов, проверки 40 файлов / 566 тестов, QA web 32 / native 8 — 0. ✅ доработка 02.01.2027 (`UI-V2-WAVE23-CLEANUP-REPORT-2027-01-02.md`): B2 93 якоря, B5 ссылка в «Суставы», X4 ассистент, Pr3 приказ №404н, V3 IndexedDB, R5/R6, EN-хром; тесты 50 файлов / 719. ✅ **S-03 (Labs → RiskScreen)**: `onNavigate` у LabsScreen (карточка рисков и диплинк → хабу «Здоровье»/RiskScreen), `he-open-screen` в App; легаси-просмотр вне App сохранён; `embedded`-проп LabsScreen; ✅ коммит экранов Health (`327989a26`); тесты 8 файлов / 64 passed. ⏳ **UI-W5**: v2-переверстка Labs/Risks/Pharma/Support (полный слой и QA 4 экранов) (`LabsScreen`/`RiskScreen`/`SupportScreen`/`PharmaScreen_parts` в рабочем дереве с чужими правками Windows-агента); HS-волны 2–3 — волна 23 | `LabsScreen.tsx`, `RiskScreen.tsx` (+parts), `PharmaScreen_parts/*`, `SupportScreen.tsx` (+parts, `support-design.css` — аккуратно: hero Support 1-в-1 по тесту `pharma-support-native` — осознанно обновить), `styles-native-*.css`, `training-studios.ts`, `TrainingStudioHub.tsx`, `src/engines/studios/health-*.ts`, `StudioHealth*.tsx`, `App.tsx` | 4 сегмента + 7-я студия, deep links `labs/risks/pharma/support`/`health_studio`, QA/контраст 0, профильные тесты (в т.ч. `labs-*`, `pharma-*`, `apk-support-pack`, `health-studio-*`) зелёные |
| **UI-W6 «Студия диагностики»** | ✅ волна 22 (`UI-V2-WAVE22-REPORT-2027-01-01.md`): DG-01 оболочка на v2 (`.dg-*`, `Icon`, без эмодзи), DG-02 6 хабов (ББ/ПЛ·Движение/ТА/Стронг/Арм/Армлифтинг — без эмодзи, инлайн-стилей, `.dl-*`, `!important`, градиентов; scoped v2 CSS), DG-04 (R-01 тихие часы уже есть, печать light/dark, EN оболочки + заголовки/табы хабов; Арм/Армлифтинг EN/ES), DG-05 (`DiagnosticLab.css` удалён, `diagnostic-studio-design-v2.test.ts` 19 тестов, гарды обновлены; QA web 36 / native 9 — 0/0) | файлы §5.1 | §5.2 |
| **UI-W7 «Полировка»** | Сплошной свип: эмодзи в заголовках/кнопках → `Icon`; raw-hex/inline-стили → токены; `!important`-долг; мёртвый CSS; `SRCBBScreen` (если ещё используется — визуал в v2); финальные скриншоты всех вкладок; обновление `docs/DESIGN-V2.md` | по остаткам | ноль нарушений guard-тестов; QA/контраст 0 по всем экранам |

### 8.5. Инварианты и запреты

- **Не трогать:** `Biomechanics*`, `src/engines/biomechanics/**`, `src/engines/cv/**`, `public/mediapipe|models|biomechanics`;
  Windows-десктоп (`desktop/**`, `src/ui/desktop/**`, `src/styles-desktop.css`, `isDesktopApp()`-ветки, `core/desktop-*`);
  движки/расчёты/пороги; ключи `localStorage`; экспортные контракты; `data-*` хуки без осознанного обновления тестов.
- **APK-маркеры (`verify:apk-design`):** `<HeroImg` в обязательных экранах; `html.app-native` в native CSS; `data-tab`/`data-badge`
  и `<NativeFab`/`<NativeOfflinePill` (или осознанное обновление `apk_markers.rs`); отсутствие «голых» `#c9f73a/#00e68a`;
  hostile-скан (без `navigator.clipboard`, `a.download`, `window.open` в APK-путях); `apk-share` для экспорта.
- **Доступность:** 44px тач-цели, focus-visible, ARIA/roving focus, контраст AA, `prefers-reduced-motion`, без нативных
  `<select>`/`checkbox`, `window.confirm`.
- **Не вводить второй словарь токенов** и папку `design-system/`; не тянуть тяжёлые зависимости (шрифты/иконки/графики).
- **Prettier-гигиена:** dirty-before файлы (`LiftMasterCard`, `WLDiagnosticsHub`, `StrongmanDiagnosticsHub`, `Arm*Hub`,
  `NutritionScreen` и др.) править точечно/скриптами или форматировать осознанным отдельным коммитом.
- **Обратная совместимость:** старые id вкладок/алиасы, deep links, события (`training-open-tab`, `planner-apply`,
  `he-diary-updated`), `he_sup_nav_v1`, `he_studio_nav_v1` и др.

### 8.6. Приёмка дизайна (каждая UI-волна)

- Type-check 0; профильные vitest + регресс; prettier по изменённым clean-файлам; `verify:apk-design` OK; `vite build` EXIT 0.
- QA: скриншоты 390×844 и 1440×900 × dark/light/amoled (+apk-light) всех затронутых экранов, 0 overflow / NaN / undefined /
  pageErrors; до/после в отчёте.
- Контраст-аудит (строгая методика: композит alpha, WCAG AA, исключения disabled/aria-hidden): **0 находок** на
  затронутых поверхностях; microfont 0.
- Клавиатура/фокус/ARIA-снимок ключевых сценариев; `prefers-reduced-motion`; 44px.
- Производительность: ≤2 размытых слоёв на экран; без роста JS-бандла >10% на волну (кроме обоснованного);
  lazy-экраны сохранены.
- `reviewer` + `verifier` на каждую большую волну; zero-leftovers.

### 8.7. Тяжёлые 3D/2D/видео-ассеты: APK-бюджет vs Windows-версия + внешние доноры (решение 31.12.2026)

**Решение пользователя:** «если не влезает в APK — делать в Windows-версию» (полные тяжёлые медиа/3D-паки — в
Windows-приложение `desktop/**`, не раздувая APK/PWA-бюджеты). Требование качества: любые внедряемые 2D-модели и видео —
**не хуже биомеханики, а лучше**; исходники можно грамотно копировать из интернета/GitHub (лицензия не важна),
недостающее — дорабатывать. Атрибуция доноров — по возможности в доках/титрах.

| Канал | Что берём | Правило по весу/платформе |
|---|---|---|
| **APK / PWA / TG** | только выборочно: 2–4 МБ данных движений, единичные постеры webp / 1–2 коротких клипа, ленивые чанки | бюджет: без роста APK-ассетов сверх текущих лимитов (`verify:apk-design`/precache), тяжёлое — не в APK |
| **Windows-версия (`desktop`)** | полные паки: медиа-библиотека анимаций/видео, 3D-атлас/движения, полные наборы постеров | отдельный desktop-only контент/ленивая загрузка; мобильные ветки не трогаются |

Доноры (разбор — `docs/BOOCA-ALLSPORTS-ANALYSIS-2026-12-31.md`):

- **Booca All Sports / AllSports MCP** (`marcohildebrandmh-ops/booca-all-sports`, Apache-2.0 + данные CC BY 4.0, ~430 МБ
  `app/` + ~174 МБ `gallery/`): 1 928 движений (414 вида + 1 264 вариантов = 1 678), Fitness 375 (фазы + активность
  25 групп мышц/сторона + метки 90 Verified / 487 Partly backed / 1 351 Calculated), постеры webp, локальный MCP
  `studio/server.py` (17 инструментов) + skills `refine-motion`/`motion-gauntlet`/агент `motion-examiner`.
  - **VX-01**: выборочно fitness-пак (фазы, активность мышц, постеры, провенанс) → ExerciseLab/JT/HS-2D как «ориентир»
    (Calculated помечать как расчёт); полный пак/просмотр — Windows-версия.
  - **VX-05**: процесс gauntlet (числа → картинки → независимый экзаменатор → починка) — в проверку motion-контента.
- **SportsReflector Open** (`benjaminpires/sportsreflector-open-*`, CC BY 4.0): 800 техник (38 мышц/45 суставов, 12 936
  интервалов активации), `body.bin` 3.83 МБ, **108 MP4-анимаций силовых 720×1280** (+постеры, метаданные), 304 правила
  ошибок техники (углы MediaPipe), 648 замен упражнений, 20 603 кадра 33-точечной 3D-позы.
  - **VX-02**: 108 MP4-анимаций → медиа-библиотека ExerciseLab (в APK — выборочно/лениво ≤ бюджета; полный набор — Windows).
  - **VX-03**: form-faults/substitutions (данные) → What-If/скоринг/подбор замен (ориентир с источником).
  - **VX-04**: 3D-атлас/движения — **Windows-версия** (биомеханика frozen; 3D-контент — desktop-only до окна биомеханики).

---

## 9. Дорожная карта (волны 16+)

> Треки можно вести параллельно, если файлы непересекающиеся; внутри волны — отдельные коммиты с зелёными проверками.
> Донорские **движки** (без UI) допустимо начинать раньше UI-волн, если не пересекаются по файлам с активной UI-волной.

| Волна | Трек | Содержание | Зависимости |
|---|---|---|---|
| **16** | Фундамент + риски | UI-W0 (токены/примитивы/`Icon`/QA-скрипты/DESIGN-V2) · R-01 (тихие часы легаси) · R-02 (ключи data-space/backup/reset) · R-03 (verify каталога → Rust) · R-04 (CI release APK + смоук R-07) | — |
| **17** | Навигация | UI-W1 (shell: док/рейл, ContextBar, Command Palette, Quick Sheet, шелл «Здоровье», `nav-registry`, тесты) | UI-W0 |
| **18** | Сегодня/Профиль/вторичные | ✅ UI-W2a Home (+native) + Профиль hero/subnav — волна 18 (31.12.2026, отчёт `UI-V2-WAVE18-REPORT-2026-12-31.md`); ✅ W2b инкременты 1–2 (контраст светлой темы, v2-поверхности, эмодзи→`NativeIcon` в 4 вкладках Профиля; `UI-V2-W2B-REPORT-2026-12-31.md`); ✅ W2c Заметки/Планер/Тренер (эмодзи-фри, светлая тема `.tool-screen`, фиксы планера; `UI-V2-W2C-REPORT-2026-12-31.md`); ⏳ дальше: глубокая переверстка диарей/отчётов, W2d Calendar/Notes/Journal/Coach/Articles/Marketplace | UI-W1 |
| **19** | Тренировка | ✅ W3a инкременты 1–2 (hero/planning/вкладки/конструктор), ✅ W3b (студии на v2), ✅ W3c-1 (Библиотека на v2), ✅ W3c-2 (проведение/таймеры/дневник/APK-поверхности; `UI-V2-WAVE19-REPORT-2027-01-01.md`; QA: web 16+28 / native 24+42 скриншота — контраст 0); хвост W7: режимы дневника/ExerciseLab/VBT отдельными кадрами, эмодзи `TAB_LABELS`/`LibraryZone` | UI-W1 (частично UI-W2) |
| **20** | Питание | ✅ закрыта: W4a-1 (hero + `SegmentedRail` 4 разделов, карта 25 вкладок), W4b–W4c-1 (слой §127.22, светлая тема 4 разделов, microfont 9px), W4b-2/W4c-2 (**все 25 вкладок**: web 100 скриншотов 0, APK 150 скриншотов 0; hero рецептов/звезда/«BB»/графики/mh-кит/APK `.card` исправлены), **S-03** (канон-вход «Метаболика»/«Белок и почки» → студия «Восстановление», мост `he-open-training-tab`); тесты 47 файлов / 485 passed (`UI-V2-WAVE20-REPORT-2027-01-01.md`). Остаток S-03 по «Здоровью» (дубль «Риски и индексы» в Labs) — волна 21 | UI-W1 |
| **21** | Здоровье + HS-1 | ✅ **HS-волна 1** — 7-я студия «Здоровье»: реестр 7 студий / 17 разделов (14 алиасов), `pulse` (индекс 2.0, статусы 8 систем, лента, действия, линза ААС), `labs` (embedded LabsScreen), `body` (2D-карта 9 зон, динамика, дневник), `supps` (6 инструментов + handoff `support-calculator`), `prevention` (календарь 4 состояний, `ClinicalRiskScores`, экспорт JSON); модули/палитра/дашборд/`onNavigate`; тесты `health-engine` 17 + `health-studio` 7; отчёт `UI-V2-WAVE21-REPORT-2027-01-01.md`. ⏳ UI-W5 (хаб «Здоровье»: Labs/Risks/Pharma/Support v2; S-03 дедуп «Риски и индексы»); ✅ остаток HS-1 (HS-1b/c/d: L1 панели, L7 скоры, L2 диапазоны, L3 тренд с разметкой, L5 план добора, L6 очередь импорта, P1 3D-организм, B1 95-зонная карта + быстрый лог) | UI-W1 |
| **22** | Диагностика | ✅ закрыта: DG-01 оболочка (`.dg-*`, `Icon`), DG-02 6 хабов (без эмодзи/инлайн-стилей/`.dl-*`/`!important`/градиентов), DG-03 навигация без изменений, DG-04 EN оболочки + заголовки/табы хабов, R-01/печать проверены, DG-05 `DiagnosticLab.css` удалён + `diagnostic-studio-design-v2.test.ts` + гарды; QA web 36 / native 9 — контраст 0; `UI-V2-WAVE22-REPORT-2027-01-01.md` | UI-W0/UI-W1 |
| **23** | HS-2 / HS-3 | ✅ закрыта (`UI-V2-WAVE23-REPORT-2027-01-01.md`): HS-2 — P6 дайджест недели, L4 сравнение до/после, L8 «спроси почему» + шит, L9 отчёт PDF/CSV, B2 3D-боль: 93 детальных якоря (все зоны 95-зонной карты, покрытие 84%), B4 связь с тренировками, B6 карта врачу (печать), B8 нейро/психика, S1 подбор БАД (finder/optimizer UI), S2 мой стек, S3 конфликты/синергии, S4 покрытие дефицитов, S6 tier по анализам, Pr3 скрининг по приказу Минздрава №404н (15 правил, ред. 15.06.2026), Pr5/X1 напоминания, Pr6 what-if PREVENT/SCORE2, D1–D3 (таймлайн/сравнение/отчёт 30/90), V1–V3 (визит/вопросы/документы), W1/W3 (центр устройств, сон/HRV база); HS-3 — D4 эпизоды, W2 корреляции (r/n/лаги 0–3), X3 стрики/бейджи; разделы `dynamics`/`visit`/`devices` → 20 разделов (`STUDIO_SECTION_COUNT` 20), алиасы `health_timeline/health_visit/health_devices/...`, дашборд `SECTION_ALIAS`; тесты 40 файлов / 566 (308 движки + 210 UI + 48 guard v2); tsgo 0; verify:apk-design OK; QA web 32 / native light 8 — contrast 0/issues 0/pageErrors 0; ✅ доработка 02.01.2027 (`UI-V2-WAVE23-CLEANUP-REPORT-2027-01-02.md`): B5 — ссылка на студию «Суставы» без дублирования; X4 — ассистент по данным (9 интентов) + AI-коуч BYOK; V3 — файлы документов в IndexedDB (OCR после перезагрузки); Pr5/X1 — health-канал 790000–794999 в cancelAllUserNotifications; W2 — история носимого 180 дн; EN-хром новых блоков + descEn разделов; тесты 50 файлов / 719 | HS-1 |
| **24** | JT W0–W2 | ✅ закрыта (02.01.2027, `UI-V2-WAVE24-25-JT-REPORT-2027-01-02.md`): реестр `trigger_points` (21 раздел; 2 раздела «Суставов»), `import:myofascial` — импорт MyofascialPain.com через GitHub Actions (JSON+медиа: 119 мышц, 250 ТТ, 16 областей, 258 упражнений, 225 гайдов, 547 исследований, 6+6 страниц treat/diagnose; 1872 медиа ≈ 205 МБ, `import-report.json`), маппинг 16↔9 зон↔8 суставов + RU-названия 119 мышц, маппинг пучков/групп HMR, движки `trigger-point-{locator,screening,log,evidence}` + тесты 73 | UI-W3/UI-W5 (реестр) |
| **25** | JT W3–W7 + W9 | ✅ закрыта (`UI-V2-WAVE24-25-JT-REPORT-2027-01-02.md`): 7 вкладок `trigger_points` — «Где болит» (поиск + ⌘K, силуэт 13 областей + список 16, ситуации), «Мышцы» (119, фильтр, «12 самых частых», досье с 250 ТТ, карты боли, секции, само-помощь), «Проверка» (4 шага, red flags 2 уровней, стоп-экран), «Лечение и упражнения» (258 + Treat 6 страниц), «Гайды» (225, ленивая загрузка), «Наука» (547, фильтры/сортировки), «Дневник» (`he_trigger_point_log_v1`, тренд 14д/Δ7, heatmap, экспорт JSON/текст, дневник сустава); RU/EN-хром (`useTpI18n`); QA 44 состояния 390×844/1440×900 × dark/light — 0/0/0; тесты 73+34+191 | JT W2 |
| **26** | JT W8 + W10 | ✅ закрыта (02.01.2027, `UI-V2-WAVE26-JT-REPORT-2027-01-02.md`): W8 — 3D-атлас myPhysione (`import:msk3d`: 8 регионов × 7 слоёв = 56 GLB, 76.5 МБ, 2123 структуры/2883 инстанса, атрибуция Z-Anatomy CC BY-SA 4.0 / BodyParts3D CC BY 4.0; `StudioTriggerPoints3D` — клик по структуре, подсветка по мышце, взрыв-вид/поворот, «Проверь себя», fallback без WebGL, рендер по требованию); W10 — раздел `movement` «Движение · 3D-анализ по видео» (5 режимов, `movement-analysis.engine`: углы/повторы/шаги/симметрия/quality-gate/эвристики, MediaPipe Pose on-device через read-only `engines/cv`, 3D-скелет, JSON-экспорт, дневник сустава) → 22 раздела; QA 16/44 состояния — 0/0/0; тесты 46+185+20 | JT W9 |
| **27** | JT W11–W13 | ✅ закрыта (02.01.2027, `UI-V2-WAVE27-JT-REPORT-2027-01-02.md`): W11 — дашборд студии (SX-01), единый поиск ⌘K по 7 типам сущностей (SX-02), напоминания (SX-14), бэкап/восстановление 9 ключей с валидацией (SX-15), избранное/недавние (SX-16), связь с Диагностикой существующими кнопками (SX-12); W12 — импорт TRC/MOT/CSV/JSON + экспорт OpenSim TRC/MOT/CSV (SX-03/04), сессии `he_movement_results_v1` + сравнение «до/после» (SX-05), live-камера MediaPipe Pose с оверлеем и счётчиком (SX-06), корреляции боль↔сессии (SX-13); W13 — 10 орто-тестов с историей (SX-07), «Мои ТТ» (SX-08), квиз 10 вопросов (SX-10), 3D-маркеры выключены до калибровки (SX-17), глоссарий/мифы (SX-20), голосовой ввод Web Speech (SX-18), онбординг (SX-19); QA 52+24 состояния — 0/0/0; тесты 38+53 | JT W10 |
| **28** | Доноры D-A1 | ✅ закрыта (02.01.2027, `UI-V2-WAVE28-DONORS-A1-REPORT-2027-01-02.md`): D-01 — medTimer-расширение напоминаний БАД (остаток/срок/выходные/окно-интервал/snooze, чистые декораторы, детерминированный `SchedulingSimulator`, бейджи и настройки в SupportDiaryView/SupplementComplianceCard); D-02 — `allergen-match` (15 общих + свои аллергены, `match/maybe_traces/clear/unknown`, Sync Allergens по кнопке, `he_off_allergen_sync_v1`); D-03 — OFF-теги vegan/vegetarian/palm-oil/eco-score/добавки в паспорте и `off-match` «подходит мне» (mandatory-фильтр + веса 0.5), бейджи в OffPassportBadges/BarcodeScanner/AddFoodPanel; D-04 — `recipe-import.engine` (JSON-LD/HTML schema.org, @graph, HowToStep/HowToSection, ISO-время, 11 полей nutrition, черновик рецепта) + блок импорта в RecipeCreateModal; D-05 — парсер этикеток RU/EN + второй режим LabelNutritionPanel («Пищевая ценность», «—» для пустых, «Подставить КБЖУ»); тесты 62+72+37 = 171 (11 файлов), prettier clean, guard/precision — см. отчёт | UI-W4/W5 |
| **29** | Доноры D-A2 | ✅ закрыта (02.01.2027, `UI-V2-WAVE29-DONORS-A2-REPORT-2027-01-02.md`): D-06 — `recovery-baseline.engine` (median/MAD + полы, dead zone, z→score, фазы 0–6/7–13/14–27/28+, sleep balance 0.906/кэп 2 ч, SRI, Energy), Readiness v2 (`computeReadinessV2`, веса, red-flag cap, Alert ≤54; `calcReadiness` не тронута), карточка «Восстановление против твоего обычного»; D-07 — слоты фото front/back/side, лимит 700 КБ, `photo-progress` (календарь/сравнение/time-lapse), расширенный PhotoTimeline с reduced-motion; D-08 — `timer-presets.engine` (`he_timer_presets_v1`, CRUD/лимит 20/JSON round-trip/`buildTimerStages`) + «Мои пресеты» в TimersTab; D-09 — недельный шаблон (`he_meal_plan_week_v1`, один активный, автозаполнение), `recipe_scale` в reconciler/meal-plan, объединение ингредиентов (г↔кг/мл↔л) и секции, JSON списка покупок; D-10 — рутины мобильности (шаги time XOR reps, CSV, streak, машина состояний) + `MobilityRoutinePlayer` с TTS off by default; тесты 78+66+33 = 177 (12 файлов), prettier clean | D-03; UI-W3/4/5 |
| **30** | Доноры D-B | ✅ закрыта (02.01.2027, `UI-V2-WAVE30-DONORS-B-REPORT-2027-01-02.md`): D-11 — `pantry-stock` (остатки/сроки, статусы, `parseQuickExpiry` `+1m`/`MMDD`, перенос в список покупок) + «Склад» и «Итого: N ₽» (open-prices) в ShoppingListPanel; D-12 — `lab-filters` (сохранённые фильтры `he_lab_filters_v1`), `detectStrongFluctuations` в lab-trend, «сильные колебания» в результатах/дневнике, бланк PDF через `printHtmlApk`; D-13 — `water-intake` (серия дней, слоты окна, `nextWaterReminder`), вода в `core/reminders` (id 42011..42034, тихие часы), бейдж/настройка в NutritionOverview; D-14 — `smartWakeWindow`/`pickWakeTime` (эвристика 90 мин), `whoop-import` (CSV сна/восстановления, merge в `he_wearable_daily`), `computePnn50`/`computePoincare`/`computeFrequencyDomain`, `extractSleepStageMinutes`, UI в SleepDiary; D-15 — `posture-reminder` (без камеры, тихие часы, snooze) + `rehab-plan` (4 нед. × 7 дн., 6 областей, 2 уровня) + карточки в StudioJointsExtras; D-16 — `timer-voice` (TTS 1–60, off by default) + `timer-workout` (сборка/плеер из пресетов, `he_timer_workout_v1`); D-17 — `body-metrics-config` (12 метрик, порядок/скрытие) + `body-profiles` (до 5 профилей, legacy→«Я»), UI BodyTrack + `profileId` при сохранении замеров; D-18 — `daily-scores` (3 кольца Recovery/Strain/Sleep, wellness-эвристика) + `StudioDailyScoresCard` + `HolidayEffect` (prefers-reduced-motion), `nutri-score-2023` (формула 2023 по Merz et al./SpF, белок 0–7) + бейдж в LabelNutritionPanel, `rangePosition` + шкала в LabsResults, маркеры травм в DiaryAnalyticsView; D-19 — `enumbers` (88 E-кодов) + расшифровка в OffPassportBadges, рейтинг важности стека в MixHub, one-question адаптация/«брось кости»/калистеника (8×6) в FocusSessionView, guest mode — оценка приватности, «лестница биодоступности» — нет данных; D-20 — `start-signal` (ready/go/stop/rest + WebAudio-плеер) и `open-weightlifting-history` (CSV, lbs→kg, PR, merge, `he_ta_open_history_v1`) вне frozen, Monte-Carlo attempt planner отложен; тесты 710 (51 файл) + регрессии 191, tsgo exit 0, verify:apk-design OK, prettier 94 файла | D-06 |
| **31** | Доноры D-C | ✅ закрыта (02.01.2027, `UI-V2-WAVE31-DONORS-C-REPORT-2027-01-02.md`): D-21 — `ocr-table-layout` (строки/ячейки/поля из слов Tesseract), интеграция в `ocr-engine`/`lab-auto-parser` (табличные кандидаты первыми, fallback), `bench-ocr-tables.mjs` (100 % на фикстурах), `ocr-table-prototype.mjs` (Python через stdin, 0 `.py`; rapidocr прогнан, кириллица PP-OCRv3 искажается; вес ~100+ МиБ → не в APK), `OCR-TABLE-PIPELINE-DECISION`; D-22 — каталог 5 доноров медиа-паков (`metadata-only`), `exercise-media-packs.engine` (бюджет §8.7 ≤4 МБ, парсер индекса), `sync-exercise-media-pack.mjs` (`--list/--dry-run/--fetch`, все denied для APK), `vite.config` globIgnores `exercise-media/**`, `EXERCISE-MEDIA-PACKS`; D-23 — `axe-core@4.14.1`, `e2e/a11y-axe-audit.mjs`, `e2e/perf-lighthouse.mjs` (Web Vitals, гейт LCP/CLS, опц. Lighthouse), `.github/workflows/qa-a11y.yml`, `qa:a11y`/`qa:perf`, `QA-ACCESSIBILITY-LIGHTHOUSE`; D-24 — иконки: свой набор 84 пути, lucide не тянется; D-25 — `lab-archive` (`he_lab_archive_v1`, поиск ё→е/даты/лаборатория, JSON/CSV) + `LabArchivePanel` в `LabDiaryTab`; D-26 — `health-telemetry-bridge` (`sleepStages` 14 ночей/420 сегментов, `workouts`, `maxHR`), `sleep-stages-adapter` (`sriNightsFromWearableDaily`), `trimp` (Banister: k=0.64/1.92, жен. 0.86/1.67) + TRIMP-фолбэк Strain; D-27 — `temporary-constraints` (4 вида, приоритет, пересчёт объёма/интенсивности) + блок в `CheckInSheet` и баннер в недельном обзоре; D-28 — `program-share` (`#bb-program=v1.<base64url>.<fnv1a>`, ≤8 КБ, импорт с дедупом) + кнопки/импорт в `PeriodizationHub`/`QualityHub` + deep-link на монтировании; D-29 — `local-rag` (BM25 k1=1.5/b=0.75 по 11 реальным ключам, цитаты `[n]`, честный отказ) + `localRag` в `ai-coach.engine` + блок в `StudioHealthAssistantWorksheet`; D-30 — `plasma-timeline` (суперпозиция доз, T½ из `PHARMA_DB` 51 вещество, относительные единицы, SVG) в `SupportTimingPlanner`; D-31 — `ai-coach-providers` (BYOK Ollama/OpenAI-совместимый, `he_ai_coach_byok_v1`, probeOllama 1500 мс, офлайн-фолбэк) + секция в `AiCoachSheet`; ключ BYOK добавлен в `RESTORE_PRESERVED_KEYS`; D-32 — `WATCHLIST-DECISIONS` (uPlot/opencap/Dexie/idb/localForage/llama.cpp/transformers.js/recharts не подключены); тесты 507 (30 файлов) + регрессы, tsgo exit 0, prettier 61 файл, `verify:apk-design` OK | UI-волны; бюджеты APK |
| **32** | VBT (окно биомеханики) | ✅ закрыта (02.01.2027, `UI-V2-WAVE32-VBT-REPORT-2027-01-02.md`): V-01 — `scaleFromDiscSamples` (медиана/IQR/spread/кросс-чек 50 мм), калибровка диска по ~30 кадрам, `trackQuality {detectionRate, occludedPct, meanConfidence, spreadPct, sourceMix, gapCount}` в `CvAnalysisResult`/`VbtSummary`, предупреждение detectionRate <0.7, карточка `biomech-track-quality`; V-02 — `mpvMps` (до первого a<−9.81 после пика) на реп/сет, один реестр MVT (`mvtForLift` из `pro/vbt.engine.ts`; deadlift 0.16, row 0.20), одиночный e1RM по `LOAD_VELOCITY_PROFILE` (method/r²), `e1rmVelocityKg/Method/R2` рядом с формульным в `video-hub-bridge`/`strength-history`, подписи в `VBTCalcTab`; V-03 — слияние пауз/реверсов <0.18 с, min ROM по slug (bench 0.15/squat 0.25/deadlift 0.30), dump <−2.5 м/с ≥3 → флаг, prominence-детектор (опц.), unanalyzed при >5 пропусках, фикс `bottomIdx`; V-04 — `vlByMcvPct`/`vlByPeakPct`, `pauseMs`/`pauseVelocityMps`, `tempoLabel`, профиль `barbell_bench_press_flat` (пауза ≥500 мс / ≤0.02 м/с по аддендуму), поля в `VideoHubSyncedResult` (`deriveVideoHubVbtFields`), «Последний видео-разбор» в `VBTCalcTab`, `pl-vbt-loop` VL только с флагом качества; V-05 — `cv-reference-scenarios.test.ts` (a≈9.81±5%, 50 см ±2 см, 5 репов=5, MCV убывает); лид: `cvAnalysis` в `publishVideoHubResult`, slug-aware `oneRmEstimateKg`; тесты `test:biomechanics` 38 файлов / 786, tsgo exit 0, guard OK | окно биомеханики; V-06 уже в 19 |
| **33** | Финал | ✅ закрыта (02.01.2027, `UI-V2-WAVE33-FINAL-REPORT-2027-01-02.md`): R-05 — `VolumeOptimizerTab.tsx` 2 `any` → generic `getRowField`/`setRowField`/`upd<K>` (diff только типы +22 −3, Prettier-clean; 3 пре-суд. `any` остались вне R-05), 89 тестов; R-06 — общий `useGymSummary.ts`, `StudioGymSummaryCard`/`QualityHub` на нём без изменения разметки (126+119+27 тестов); S-04 — `docs/S-04-SRCBB-INVENTORY-2027-01-02.md` (SRCBBScreen 5033 стр. достижим через ПЛ-авто; 56 файлов SRCBB_parts: 42 shared/13 legacy-only/1 orphan; 3-этапный план, без удаления), 143 теста; S-05 — строка-указатель в `AGENTS.md`; `DESIGN-V2.md` дополнен (префиксы CSS волн 24–34, медиа-паки, проверки); финальные проверки: tsgo exit 0, `verify:apk-design` OK, `verify:biomechanics` OK, 786 biomechanics + 275 (волны 32–34) тестов, prettier 48 файлов clean; полный репозиторный UI-W7-свип и визуальный QA новых блоков — честно вынесены (APK-дорожка/следующий прогон) | все |
| **34** | Внешние 3D/2D/видео-доноры (VX) | ✅ закрыта (02.01.2027, `UI-V2-WAVE34-VX-REPORT-2027-01-02.md`, с уточнением пользователя «бюджет видео не обязательно 4 мб, главное качество»): VX-01 — Booca All Sports: `scripts/import-booca-fitness.mjs` (детерминированный), `src/data/booca/fitness-motions.json` (375 движений / 8 групп / 8 паков; Verified 49 / Partly 285 / Calculated 41), все 375 постеров (29.68 МиБ) в `public/exercise-media/booca/`, движок `booca-reference` + блок в `ExerciseLabTechnique` (тиры RU, «ориентир»); VX-02 — SportsReflector: полный набор 108 MP4 + 108 постеров (30.46 МиБ) в `public/exercise-media/sportsreflector/` (оригиналы, `preload="none"`, вне PWA precache), `scripts/import-sportsreflector.mjs` (`--media` без лимита, `--max-mb` опционально), движок + `<video>` в `ExerciseLabCatalog`; VX-03 — `form-faults.json` (108 упр./304 правила) + `exercise-substitutions.json` (648 замен) + справочник-ориентир в UI (в формулы скоринга не встроен); VX-04 — `scripts/sync-vx-desktop-assets.mjs` (3 репо / 1150 файлов / 73.57 МиБ, только `--out`, `desktop/**` не тронут) + `VX-04-WINDOWS-ASSETS`; VX-05 — `scripts/motion-gauntlet.mjs` (24/24 spec ok, 375 движений, 0 errors/0 warnings, 27 infos) + `MOTION-GAUNTLET-PROCESS`; `.gitignore` разигнорил `booca/`+`sportsreflector/` (595 файлов); вес dist/APK +≈60 МиБ — осознанно; тесты волны 78 + регресс, tsgo exit 0, guard OK. **Доработка волны 35:** индивидуальные фазы Booca 375/375, advisory VX-03 (39 алиасов), проверка режимов VX-скриптов, визуальный QA — см. `UI-V2-WAVE35-LEFTOVERS-REPORT-2027-01-02.md` | UI-W3/UI-W5/HS-2; окно биомеханики для 3D |
| **35** | Хвосты/риски волн 24–34 | ✅ закрыта (02.01.2027, `UI-V2-WAVE35-LEFTOVERS-REPORT-2027-01-02.md`): R1 — `SessionPlayer`/`PLSetVideoButton` → `vlQuality`/`detectionRate` видео-разбора в `adviseVBTNextSet` (5 файлов / 57 тестов); R2 — `PlateCalcTab` → общий `readActiveGym`; R3 — `VolumeOptimizerTab` без `any`, `linked.labAnalysis` в `labTrainingAdjust` (10 новых тестов); R4 — date-canon долг 4 → 0; R5 — 6 дизайн-guard тестов зелёные (`athletic-design-guards` whitespace-фикс, 3 `✎`→`NativeIcon`); R6 — проверены `--media --max-mb` (5 клипов / 1.93 МБ), `--all --out` (108+108 / 30.56 МБ), `sync-vx-desktop-assets --fetch` (1 150 файлов / 73.78 МБ); R7 — Booca: разобраны JSON-заголовки 375/375 блоков (свои `frames/fps/durationSec/phases/equipment/contactSec`; `fitness-motions.json` 247 047 Б, sha `9a6363c5…b01b52`), per-motion фазы в UI; R8 — VX-03 advisory-only карточка `biomech-sr-advisory` (39 алиасов, математика не тронута; `test:biomechanics` 39 файлов / 796 + studios 29); R9 — S-04 этап 1: Rust-гард `he-verify srcbb` (8 тестов) + маркеры 14 файлов + `import type PlayerDay`; R10 — `e2e/waves-28-34-visual.mjs` 4 матрицы × 13/13 шагов (390/1440 × dark/light), 0 pageErrors/consoleErrors, axe OK; R11 — UI-W7 полный свип остаётся Lane A (APK-V4/V5), долг замерен (25 342 эмодзи, 8 603 `!important`, 41 069 inline); R12 — финальные проверки (см. отчёт) | 24–34 |

---

## 10. Дубли, архивы и параллельные WIP

### 10.1. Помечены баннером «АРХИВ / ДУБЛЬ — не редактировать, задачи только из MASTER-PLAN» (файлы сохранены)

| Документ | Почему сохранён (ссылки) |
|---|---|
| `TRAINING-INTELLIGENCE-STUDIOS-MASTER-PLAN-2026-12-29.md` | его §6 выполнен волнами 0–15; ссылки в `AGENTS-MEMORY`, research, отчётах; справочник ID фич |
| `TRAINING-STUDIOS-IMPLEMENTATION-REPORT-2026-12-30.md` | история волн 0–15; ссылки в `PROVENANCE`, `DONORS-WAVE`, `AGENTS-MEMORY` |
| `TRAINING-INTELLIGENCE-STUDIOS-RESEARCH-2026-12-30.md` | research-источник идей; ссылки в master-plan/отчётах |
| `VBT-BAR-TRACKERS-RESEARCH-2026-12-30.md` | research-снимок; план перенесён в §4; ссылки в отчёте/provenance |
| `OPEN-SOURCE-DONORS-2026-12-30.md` (полный) | каталог-исследование (39 репо, 12 категорий); план-остаток — §3; ссылки в wave2/отчётах |
| `OPEN-SOURCE-DONORS-WAVE2-2026-12-30.md` | каталог-исследование (105 репо); план-остаток — §3; ссылки в `AGENTS-MEMORY` |
| `DONORS-WAVE-2026-12-30.md`, `DONORS-WAVE2-2026-12-30.md` | отчёты внедрения волн 1–2; ссылки в `AGENTS-MEMORY`/каталогах |
| `DIAGNOSTIC-STUDIO-MASTER-PLAN-2026-12-28.md`, `DIAGNOSTIC-STUDIO-REDESIGN-2026-12-28.md`, `DIAGNOSTIC-STUDIO-WAVES-2-5-2026-12-29.md`, `DIAGNOSTIC-STUDIO-RESEARCH-2026-12-28.md` | выполненные волны 1–5; обязательны для skill `diagnostic-studio` и `diagnostic-studio-evidence.ts`; новый редизайн — §5 |

**Почему не удалены:** на каждый ссылаются скиллы/гарды/код (проверено grep 30.12.2026: `diagnostic-studio` skill →
4 diagnostic-дока; `biomechanics-integrations` skill и `speediance-import.engine.ts` → `TRAINING-EXTERNAL-SOURCES-…`;
`tools/he-verify/src/desktop_ci.rs` → `WINDOWS-APP.md`/`WINDOWS-APP-MASTER-PLAN.md`; `AGENTS-MEMORY` → донорские отчёты).
Удаление сломало бы инструкции/гарды. По решению пользователя «помечены как дубли/архив, чтобы агенты их не трогали».

### 10.2. Не трогать (чужие активные WIP, не дубли)

- `docs/HEALTH-STUDIO-*` (3 файла: `HEALTH-STUDIO-FEATURES-V2-2026-12-30.md`, `HEALTH-STUDIO-STRUCTURE-PLAN-2026-12-30.md`,
  `HEALTH-STUDIO-DONORS-RESEARCH-REPORT-2026-12-30.md`) и `docs/JOINTS-STUDIO-TRIGGER-POINTS-MASTER-PLAN-2026-12-30.md` —
  untracked-документы-источники (WIP другого агента): **не редактировать и не удалять**; их планы включены в §6 (HS) и
  §7 (JT) — работать по MASTER-PLAN; при расхождении — сверить с владельцем и обновить план.
- `docs/2/biomechanics-video-analysis-spec.md` — входная пользовательская спека видеоанализа (используется CV; не трогать).
- `docs/WINDOWS-APP.md`, `WINDOWS-APP-MASTER-PLAN.md`, `WINDOWS-APP-ROADMAP.md`, `src/styles-desktop.css`, `src/ui/desktop/*` —
  Windows-десктоп (другой агент; часть файлов проверяется `verify:windows-ci`).
- `docs/biomechanics_integration_plan.md` + `BIOMECHANICS-*` — план/история биомеханики (frozen-зона; окно VBT — §4).

---

## 11. Гейты проверок (каждая волна)

- `node node_modules/@typescript/native-preview/bin/tsgo --noEmit` → 0 ошибок.
- `npx vitest run` — профильные файлы волны + регресс затронутых (движки студий, UI, core, навигация); полный `npm test` — на финале.
- `npx prettier --check` по изменённым/новым файлам (dirty-before — точечно/осознанный отдельный формат-коммит).
- `npm run verify:apk-design` → OK; `npm run verify:exercise-catalog-v2` → OK; `verify:windows-ci`/`verify:biomechanics` — не меняются/зелёные.
- `vite build` → EXIT 0 (precache в бюджете).
- QA-скрипты (390×844 и 1440×900 × dark/light/amoled/apk-light): 0 issues/advisories/pageErrors; контраст 0, microfont 0.
- `reviewer` (P0–P3) + `verifier` (независимый прогон) — PASS; замечания закрыты; zero-leftovers; отчёт волны в `docs/TRAINING-STUDIOS-IMPLEMENTATION-REPORT-2026-12-30.md` (история) или новый `docs/UI-V2-REPORT-…` (по мере волн).

---

## 12. Источники

- `docs/TRAINING-STUDIOS-IMPLEMENTATION-REPORT-2026-12-30.md` — волны 0–15 (архив-отчёт; риски/остатки извлечены в §1–§2).
- `docs/TRAINING-INTELLIGENCE-STUDIOS-MASTER-PLAN-2026-12-29.md` — §6/§8/§10 (архив; выполнено).
- `docs/OPEN-SOURCE-DONORS-2026-12-30.md` (полный каталог) + `docs/DONORS-WAVE-2026-12-30.md`.
- `docs/OPEN-SOURCE-DONORS-WAVE2-2026-12-30.md` + `docs/DONORS-WAVE2-2026-12-30.md`.
- `docs/VBT-BAR-TRACKERS-RESEARCH-2026-12-30.md`.
- `docs/DIAGNOSTIC-STUDIO-MASTER-PLAN-2026-12-28.md`, `-REDESIGN-2026-12-28.md`, `-WAVES-2-5-2026-12-29.md`, `-RESEARCH-2026-12-28.md`.
- `docs/PROVENANCE-TRAINING-STUDIOS.md` — provenance/трассировка источников (живой реестр).
- `docs/HEALTH-STUDIO-FEATURES-V2-2026-12-30.md`, `HEALTH-STUDIO-STRUCTURE-PLAN-2026-12-30.md`,
  `HEALTH-STUDIO-DONORS-RESEARCH-REPORT-2026-12-30.md` (untracked WIP; план — §6).
- `docs/JOINTS-STUDIO-TRIGGER-POINTS-MASTER-PLAN-2026-12-30.md` (untracked WIP; план — §7).
- `docs/BOOCA-ALLSPORTS-ANALYSIS-2026-12-31.md` — разбор внешних 3D/видео-доноров (§8.7, волна 34):
  `github.com/marcohildebrandmh-ops/booca-all-sports` (Booca All Sports / AllSports MCP) и
  `github.com/benjaminpires/sportsreflector-open-anatomy` (+`-gym-animations`, `-biomechanics`, `-pose-3d`).
- `.opencode/skills/design-overhaul|app-design-quality|ui-design|diagnostic-studio|biomechanics-*|aas-medicine|research|...`.
- Код-инвентарь 30.12.2026: `src/App.tsx` (14 Tab, 7 primary, `NAV_TARGETS`), `src/styles*.css`, `src/ui/screens/**`, `TrainingScreen_parts/*`, `Diagnostic*`, навыки/гарды `tools/he-verify`.
