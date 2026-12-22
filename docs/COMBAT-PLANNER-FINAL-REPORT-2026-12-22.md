# Планировщик единоборств — финальный отчёт волны 22.12.2026 (закрытие backlog без остатков)

**Дата:** 22.12.2026 · **Репозиторий:** `D:\BodyBuildHealth` · **Ветка:** `main`
**Связанные документы:** [`COMBAT-PLANNER-TOP-PLAN-2026-12-21.md`](COMBAT-PLANNER-TOP-PLAN-2026-12-21.md) (§9 backlog, §10 границы, §11 проверки), [`COMBAT-PLANNER-RESEARCH-2026-12-21.md`](COMBAT-PLANNER-RESEARCH-2026-12-21.md) (75 источников).

## 0. Короткий итог

Закрыты все пункты backlog **C-P1-1…C-P1-7** и **C-P2-1…C-P2-6** (C-P2-2 — осознанно зафиксированная граница: валидированной метрики ударной нагрузки нет, impact budget остаётся личным ориентиром без гейтов). Новые поля `CombatInput` опциональны: без них планы, id и поведение прежние (проверено тестами идентичности).

## 1. Что сделано по пунктам backlog

### C-P1-1 — Faithful-тела готовых программ + provenance
- `combat-ready-programs.ts`: `weeksPreview` — недельный скелет шаблона (неделя → фаза из `phaseForCombatWeekATR` → тренировочные слоты сплита с тегами/характером; без выдуманных упражнений), `diffCombatReadyProgram(id, athlete)` — построчный diff faithful↔adapted; `applyCombatReadyProgram` кладёт `patch.sourceTemplate {id, mode, notes}`.
- `combat.types.ts`: `CombatSourceTemplate`, `CombatPlanSource`; `CombatPlan.source`.
- `combat-builder.engine.ts`: `sourceTemplate` → `plan.source` (имя/автор из `combat-cycle-library`, режим, заметки) + строка rationale; входит в `combatPlanId` только при заданном `sourceTemplate`.
- UI: `cb-ready-library.tsx` показывает `weeksPreview` в «Подробнее»; `CombatPlanView` показывает блок `data-cb="plan-source"` (шаблон/автор/режим/заметки); provenance есть в печати/CSV/XLSX/JSON.

### C-P1-2 — PED-пикер, фаза курса, rationale, гейты
- `CombatInput.pedPhase` (`on|cruise|pct|off`): `pct/off` отключают PED-надбавку объёма, `cruise` не применяет `courseIntensity`; логика одинакова в `combatWeeklySetBudget` и `buildCombatPlan`.
- `combat-builder.engine.ts`: rationale-строка `PED-контекст: классы … · фаза … · множитель объёма ×… (в пределах дисциплинарного капа; образовательная поправка, не назначение)` без мг/дозировок; женское предупреждение; **hard error при возрасте <18 и веществах** (builder + finalize → `isCombatPlanBlocked`).
- UI `cb-ped-picker.tsx`: классы `aas/gh/insulin/mgf/igf1`, дозы как пользовательские данные (без рекомендаций), фаза, гейт <18 (disabled + предупреждение), женское предупреждение, дисклеймер; без нативных контролов. `CbPedContextCard` и группа «ПЕД / фарма-контекст» в пояснениях сохранены.
- `courseIntensity` в UI блокируется при фазе ПКТ/вне курса.

### C-P1-3 — Библиотека биомеханики/инструкций упражнений
- `combat-exercise-library.ts`: 86 curated-записей (why/how/muscles/risks/alternatives/evidence/caveat) по всем id пулов/кондиции; честный fallback для неизвестных id с пометкой; `validateCombatExerciseLibrary`, `coverageForIds`.
- `combat-explanations.ts` `combatExerciseWhy`: добавлены строки `Мышцы`, `Биомеханика` (если отличается от техники), `Риски`, `Доказательность`; UI `CbExerciseWhy` рендерит их в карточке упражнения.
- Доказательные формулировки честные: шея — повышает силу, но не доказанная защита от сотрясения (S21/S29); общие принципы — ACSM S12; «прямых RCT по переносу в удар нет».

### C-P1-4 — Объёмные цели/рампа/волна и лимит времени сессии
- `CombatInput`: `volumeGoal (mev|mav|mrv)`, `volumeRamp (off|linear|step)`, `volumeWave (off|weekly|biweekly)`, `maxSessionMinutes`.
- `combat-volume-strategy.ts`: `volumeGoalBase` (сумма выбранного ориентира + 4 core-буфера, с учётом калибровки), `weekVolumeScale`/`effectiveWeekBudget` (масштаб ≤1, делод/тапер/сезон не масштабируются), `deloadTypeRules`, `progressionStrategyRule`.
- `combat-builder.engine.ts`: недельный бюджет масштабируется рампой/волной, трим по `weekBudget`; `maxSessionMinutes` режет сеты (accessory-first, пол 2 сета) до лимита в builder и повторно в finalize (после prehab/readiness, кроме тестовой сессии); rationale + warning при недостижимом лимите.
- UI: `cb-advanced-controls.tsx` `CbVolumeAdvancedCard` в режиме Про (`CbSec «⚙ Объём, прогрессия и разгрузка»`), поля в `proRows`; дефолты UI не пишутся в input (id/план прежние).

### C-P1-5 — Дисциплина-специфичные стили и тесты
- `combat-discipline-variants.ts`: 8 вариантов (`kickboxing_full/light/point`, `muay_thai`, `wrestling_freestyle/greco`, `bjj_gi/nogi`) с фокусом, rationale, `conditioningBias`, `testIds`, честными caveat/evidence.
- `combat-builder.engine.ts`: `styleVariant` → rationale + bias для `conditioningMode='auto'`; входит в id при задании.
- `combat-measurements.engine.ts` / `combat-test-battery.ts`: `COMBAT_VARIANT_TEST_BATTERY` — `field_sjft` (оговорка: нормативы SJFT для дзюдо, мужчины, S57) и `field_tkd_kick` (оговорка: тест описан для тхэквондо, S58); подключаются к батарее только при соответствующем `styleVariant`, дефолтная батарея из 7 тестов не изменилась.
- UI: чипы «Вариант стиля» в шаге «Дисциплина и цель» (только для кикбоксинга/борьбы), сброс при смене дисциплины/ready-патче.

### C-P1-6 — MEV-калибровка, ре-план остатка, поездки по неделям, JSON-бэкап
- `combat-mev-calibration.ts`: storage `he_combat_mev_calibration_v1`, `sanitize`, `calibrateCombatMevFromPlans` (фактор 0.8–1.2 от наблюдаемого объёма прошлых планов; планировочная калибровка, не норма), load/save/clear; `mevCalibration` входит в бюджет и id.
- `combat-replan.ts`: `replanCombatRemainder(plan, {fromWeek, patch, startDate})` — недели `< fromWeek` заморожены (JSON-equal), остаток пересобран с перенумерацией и сдвигом старта, source сохранён, validation пересчитана; ошибки честные (нет снимка/неверная неделя/остаток >12 нед).
- `travelWeeks` в `CombatInput`: выбранные недели получают пул отеля и объём ×0.9 (если глобальный `travelMode` не `hotel`), rationale; UI `CbTravelWeeks` в шаге «Атлет».
- `combat-storage.ts`: `buildCombatPlanJson` (schema `combat-plan-backup-v1`, plan + source + `explanationSummary`, детерминированно), `parseCombatPlanJson` (raw/wrapper, shape/дисциплина/недели, миграция, без записи), `importCombatPlanJson` (сохраняет в историю). UI: кнопка `🧾 JSON плана` и импорт через textarea в экспорте конструктора + JSON в экспорте PlanView.

### C-P1-7 — Визуальный QA и скриншоты
- Playwright (Chromium headless) на dev-сервере: 390×844 и 1440×900; состояния params/presets, Про-объём/прогрессия/делод, PED-пикер (до/после выбора класса), ready weeks preview, plan-source, why-панель, fight-journal, plan-export. Overflow 0, app-ошибок 0, новые тапы ≥44px; единственные мелкие по ширине — 2 существующие иконки PlanView 38/41×44 (P3, не из этой волны). Скриншоты в `%TEMP%/opencode/combat-qa-p1p2/` (не в репозитории).

### C-P2-1 — Стратегии прогрессии и типы разгрузки
- `CombatInput.progressionStrategy (standard|double|wave|block)`, `deloadType (standard|pump|neural|full_rest|mini)`.
- `double` — без временного +2%/2нед бампа (только факт дневника), `wave` — чередование недельного бампа от базы, `block` — вес постоянен внутри фазы, бамп на переходе фаз; `standard`/undefined — прежнее поведение байт-в-байт.
- `deloadType` меняет разгрузочные недели (сеты/пол RIR/вес; правила `DELOAD_TYPE_RULES`, планировочные пресеты, не мед. нормы); rationale + предупреждения о shortfall; UI в Про-карточке.

### C-P2-2 — Impact-метрика
- Валидированной кумулятивной метрики ударной нагрузки по-прежнему нет: `impactLoad` — сводка, impact budget — личный ориентир без гейтов; новых порогов не вводилось (осознанная граница, не «остаток»).

### C-P2-3 — Иерархия текста/токены
- `CombatUI.tsx`: `TEXT_1 #FFFFFF`, `TEXT_2 rgba(255,255,255,0.86)`, `TEXT_3 rgba(255,255,255,0.64)` (как в BB-auto), добавлены `SURFACE_1/SURFACE_2/BORDER_SUBTLE`; существующий вид не ломался.

### C-P2-4 — Объяснения в экспорте и rationale
- `combat-print.engine.ts`: HTML-секции «Источник программы» и «Почему так (пояснения)» (`combatExplanationSummary`), CSV — секции `# Источник программы` / `# Почему так (пояснения)` с экранированием; `combat-xlsx.engine.ts` — HTML и бинарный XLSX («Мета»); `combat-integration.engine.ts` — `meta.combatSource`; `CombatPlanView` — кнопка `🧠 Объяснения`; JSON-бэкап включает `explanationSummary`; `plan.rationale` дополнен строками PED/объём/прогрессия/делод/вариант/источник/калибровка/поездки.

### C-P2-5 — Пресеты оборудования/плит и методик
- `combat-presets.ts`: `COMBAT_EQUIPMENT_PRESETS`, `COMBAT_PLATE_PRESETS`, `COMBAT_METHOD_PRESETS`, apply-функции, `validateCombatPresets`, `getCombatPresetCatalog`; честная пометка «пресет — стартовая точка, не диагноз». UI `cb-presets.tsx` `CbPresetsCard` в шаге «Параметры» (14 кнопок: оборудование/плиты/методики).

### C-P2-6 — Журнал боёв/соревнований и напоминания
- `combat-fight-journal.ts`: storage `he_combat_fight_journal_v1`, CRUD с валидацией ISO-даты/имени, детерминированный id, дедуп, cap 50; `syncCombatFightsToAnnual` (merge в `AnnualCB`, ручные бои сохраняются); `upcomingCombatReminders` (бои журнала/плана, тапер, взвешивание, тестовые недели; прошедшее отсекается, без старта — честный текст без даты).
- UI `cb-fight-journal-card.tsx` в `CombatPlanView`: напоминания, список, добавление/удаление, синхронизация с годом, без нативных контролов и `window.confirm`.

## 2. Файлы волны

**Новые движки:** `combat-volume-strategy.ts`, `combat-discipline-variants.ts`, `combat-exercise-library.ts`, `combat-presets.ts`, `combat-replan.ts`, `combat-mev-calibration.ts`, `combat-fight-journal.ts`.
**Изменённые движки:** `combat.types.ts`, `combat-builder.engine.ts`, `combat-finalize.engine.ts`, `combat-explanations.ts`, `combat-ready-programs.ts`, `combat-storage.ts`, `combat-print.engine.ts`, `combat-xlsx.engine.ts`, `combat-integration.engine.ts`, `combat-measurements.engine.ts`, `combat-test-battery.ts`, `combat-test-week.ts`, `combat-ped-adaptation.ts`.
**UI:** новые `cb-ped-picker.tsx`, `cb-advanced-controls.tsx`, `cb-presets.tsx`, `cb-fight-journal-card.tsx`; изменены `useCombatWizard.ts`, `CombatConstructor.tsx`, `CombatPlanView.tsx`, `CombatUI.tsx`, `cb-ready-library.tsx`.
**Стили/guard:** `src/styles-native.css` (раздел `125. COMBAT P1/P2 CONTROLS`), `scripts/check-apk-markers.mjs` (4 новых UI-файла в скане нативных контролов), `combat-e3-a11y.test.ts` (список исходников).
**Тесты:** 10 новых файлов в `src/engines/combat/__tests__` + 2 новых UI-теста (`combat-p1-p2-constructor.test.tsx`, `combat-p1-p2-planview.test.tsx`), обновлён `combat-ready-programs.test.ts`.

## 3. Проверки

| Проверка | Команда | Результат |
|---|---|---|
| Движок combat целиком | `node --max-old-space-size=6144 ./node_modules/vitest/vitest.mjs run src/engines/combat/__tests__ --reporter=dot` | **116 файлов / 1622 теста passed** |
| UI combat целиком | `npx vitest run src/ui/screens/combat/__tests__ --reporter=dot` | **36 файлов / 346 тестов passed** |
| Типы | `node --max-old-space-size=6144 ./node_modules/typescript/bin/tsc --noEmit --pretty false` | **exit 0, без диагностик** |
| APK-маркеры | `npm run verify:apk-design` | `[check-apk-markers] OK: all APK design markers in place.` |
| Формат | `npx prettier --check <файлы волны>` | `All matched files use Prettier code style!` (добавленный блок §125 проверен отдельно; весь большой `styles-native.css` исторически не prettier-clean) |
| Whitespace | `git diff --check` | exit 0 (только CRLF-предупреждения чужих файлов) |
| Визуальный QA | Playwright 390×844 / 1440×900 | overflow 0, app-ошибок 0, новые тапы ≥44px; скриншоты `%TEMP%/opencode/combat-qa-p1p2/` |
| Ревью | `reviewer` (read-only) | вердикт **fix-first**: 1 BLOCKER + 8 MAJOR + 5 MINOR; все BLOCKER/MAJOR и ключевые MINOR исправлены (см. §3.1), повторные полные сьюты зелёные |

### 3.1. Исправлено по итогам ревью

**BLOCKER**
- PED-гейт <18 теперь срабатывает по **сырым** веществам и ключам `pedDoses` до подавления фазой `pct/off`; `combatPedContext` возвращает `rawPeds`, гейт и rationale используют его; в `combat-ped-adaptation.ts` убраны выдуманные дефолтные дозы (500 мг/4 IU/10 IU и бонусы MGF/IGF без дозы) — класс без дозы даёт ×1.00 («доза не указана»).

**MAJOR**
- `volumeWave: 'biweekly'` — настоящие двухнедельные блоки (недели 1–2 ×0.9, 3–4 ×1.0, …), отличные от `weekly`.
- Replan: маппинг недельных входов (`autoDeloadWeek/Applied`, `autoDeloadReasons`, `travelWeeks`, `testWeekOffset` для `testWeekEvery`), обратный маппинг в `mergedSnapshot`, пересчёт `impactLoad` и слияние `conditioning.sessions` до полной длины плана.
- Гидратация всех новых P1/P2 полей при загрузке плана и `undo`; `sourceTemplate` сохраняется при «Применить»; one-click сборка по программе очищает stale-поля (стиль/поездки/объём/прогрессия/делод/калибровка/фаза/вещества) и берёт provenance из патча.
- Строгий JSON-импорт: усилен `isCombatPlanShape` (week→session→exercise), `parseCombatPlanJson` перепроверяет `validateCombatPlan` и сырой minor-PED гейт, отклоняет подделанные `validation.errors: []` и битые сессии.
- PED-пикер: снятие класса удаляет его дозу; в input уходят только классы с положительной дозой (без утечки старых доз); подсказка «без дозы класс не влияет».
- Напоминания журнала: дата тестовой недели считается по канону батареи (понедельник старта + день тестовой сессии, +7 если раньше старта).
- Синхронизация журнала с годом проверяет фактическую запись (`loadAnnualCB`), сообщает ошибку при неудаче и обновляет annual-состояние через `onAnnualRefresh`.

**MINOR**
- Предупреждения о shortfall считаются от того же масштабированного недельного бюджета (рампа/волна/поездки), что и трим.
- MEV-калибровка явно ограничена суммарным недельным бюджетом (групповые пороги финализатора — базовые ориентиры уровня), значения санитизируются с техническим клампом [0,40].
- Пояснения прогрессии/делода генерируются из `PROGRESSION_STRATEGY_RULES`/`DELOAD_TYPE_RULES` и совпадают с поведением билдера.
- Replan-кнопка: копия «Прожитые и текущая недели сохраняются; пересборка — со следующей недели», расчёт недели через UTC-дни (без DST).

## 4. Честные границы и остаточные риски

- **Нет валидированной метрики ударной нагрузки** — impact budget остаётся личным ориентиром (C-P2-2).
- **Faithful-тело программы** — недельный скелет шаблона (фазы + слоты сплита) и provenance, а не внешний опубликованный текст тренировочной программы; фактические упражнения строит движок по параметрам шаблона.
- **SJFT/TKD-тесты** — нормативы/протоколы опубликованы для дзюдо/тхэквондо (S57/S58); для других дисциплин это ориентир, не норма (оговорки в UI/батарее/пояснениях).
- **ПЕД** — только образовательный контекст и предупреждения; дозы в UI — пользовательские данные без рекомендаций; класс без указанной дозы не даёт надбавки (планировщик не подставляет дозы); планировщик не назначает схемы/ПКТ; WADA/врач — вне планировщика; <18 — hard block (включая `pedDoses`-only и фазу off/pct).
- **MEV-калибровка** — персональная планировочная поправка суммарного недельного бюджета по прошлым планам; групповые пороги финализатора (шея/хват/кор/плио) остаются базовыми ориентирами уровня, это не медицинская норма.
- **Типы делода/стратегии прогрессии/объёмные пресеты** — планировочные правила и пресеты, не медицинские нормы.
- **APK на устройстве** — локально проверены маркеры/типы/тесты/веб-скриншоты; сборка APK — только через workflow.
- **Чужие WIP** — в рабочем дереве есть незакоммиченные изменения других зон (arm, support, nutrition и др.); они не входили в коммиты и не изменялись. В общем `src/styles-native.css` в коммит берётся только наш §125 (посторонние hunks остаются в рабочем дереве).
- **Prettier на всём `styles-native.css`** — файл исторически не отформатирован целиком (смешанная кодировка/стиль); наш блок §125 — Prettier-clean.

## 5. Повторный `/max`-проход 23.12.2026 (закрытие остаточных дефектов)

После волны 22.12 проведён повторный аудит (`reviewer` + `explore`, read-only): **11 MAJOR + 11 MINOR** и дополнительные хвосты (мёртвые экспорты/неиспользуемые поля, незакрытые UI-пути, устаревшие доки/маркеры). Все дефекты исправлены, проверки прогнаны заново до зелёного.

### 5.1. Движок

- **`combat-builder.engine.ts`:** `travelWeeks` клампится к `1..weeks`; непустой список недель отеля авторитетнее глобального `travelMode` (пул/бюджет/rationale/id/снимок; глобальный `travelMode` подавляется в id при наличии списка); невалидный `styleVariant` выбрасывается из снимка; канонический id MEV-калибровки считается только по валидным группам.
- **`combat-volume-strategy.ts` / `combat-mev-calibration.ts`:** `COMBAT_MEV_CALIBRATION_MAX_SETS`, `calibrationSetValue` клампится в `[0,40]`, `validCalibrationEntries`; односторонние упражнения (`lunge`/`legs`) маппятся корректно, in-season планы пропускаются.
- **`combat-ped-adaptation.ts` / `combat-limits.ts` / `combat-test-week.ts`:** единый предикат `combatPedOnCourse(input)` = фаза не `pct/off` И (есть вещества или положительные `pedDoses`); `courseIntensity` применяется только при реальном ПЕД-контексте (класс без дозы и пустой контекст — ×1.00).
- **`combat-female-travel.engine.ts`:** пул `HOTEL_POOL`/`travelPoolFilter` — только `bodyweight`/`band`.
- **`combat-annual.ts`:** `AnnualPlanBuildOptions`/опции блоков пробрасывают `styleVariant`, `volumeGoal`, `volumeRamp`, `volumeWave`, `maxSessionMinutes`, `progressionStrategy`, `deloadType`, `pedPhase`, `mevCalibration`, `travelWeeks`, `courseIntensity`.
- **`combat-replan.ts`:** опция `today` и UTC-семантика дат старта/финиша (будущий старт → с недели 1, завершённый план → ошибка, явный `fromWeek` переопределяет); rationale/validation warnings/errors ремапятся из координат остатка в полные недели/длину плана; `readiness` удалён из remainder-входа и merged snapshot; замороженный префикс и обратно замапленные `travelWeeks` объединяются; прошедшие `travelWeeks`/`autoDeloadWeek` отбрасываются; явный falsy `sourceTemplate` очищает provenance.
- **`combat-storage.ts`:** строгий `isCombatPlanShape` (недели → сессии → упражнения → `workSets`), санитизация `plan.source`/wrapper `source` в `migrateCombatPlan`; `parseCombatPlanJson` не доверяет сохранённому `validation` — пересобирает авторитетные гейты через `finalizeCombatPlan(buildCombatPlan(inputSnapshot))`, структурно валидирует, отклоняет errors и объединяет warnings.
- **`combat-fight-journal.ts`:** `validateCombatFightEntry`, `addCombatFightDetailed` + константы ошибок (различие «валидация»/«хранилище»); `syncCombatFightsToAnnual(annual, fights, fallbackDiscipline?)` удаляет устаревшие `fight_*` (reconciliation), сохраняя ручные соревнования, и использует дисциплину плана как fallback; `addCombatFight` оставлен null-обёрткой.
- **`combat-test-battery.ts` / `combat-measurements.engine.ts`:** расписание и строки батареи учитывают активный валидный `styleVariant`; `combatFieldBatteryFor` проверяет `parent === discipline`; `testBattery(plan?, scope?, variant?, discipline?)` добавляет variant-тесты.
- **`combat-explanations.ts`:** ПЕД-объяснения только по дозам (doses-only), `pedNone` — только при пустом контексте, честный текст `maxSessionMinutes` (режутся только сеты, пол 2/упр), `styleVariant` объясняется только при совпадении parent-дисциплины.
- **`combat-presets.ts`:** все методические пресеты явно несут `maxSessionMinutes` (сброс `null`; `minimal_time` = 45), чтобы пресет не наследовал чужой лимит сессии.

### 5.2. UI

- **`CombatConstructor.tsx` / `useCombatWizard.ts`:** программные сеттеры очищают `sourceTemplate` при ручной правке (гидратация/ready ставят provenance после сеттеров); `hydrateP1P2FromPlan` восстанавливает и базовые параметры плана (дисциплина/цель/уровень/недели/дни/сплит/периодизация/методика/DUP/техника/кондиция/стиль боя/вес/пол/возраст/оборудование/травмы/мобильность), и companion-поля `travelMode`/`courseIntensity`; `syncReadyPatch` и ready one-click сбрасывают stale-методики/опции/PED/weight-cut/калибровку/поездки; ready-сборка передаёт `travelMode: undefined` и `courseIntensity: undefined`; `handleReplanRemainder` получает актуальный патч визарда (`buildCurrentWizardPatch`), старт/финиш/`fromWeek` и ошибки; annual-опции получают новые поля, эффективный PED-пикер и `courseIntensity`; смена класса ПЕД фильтрует дозы; подключён `handlePedClear`; MEV-индикатор и сброс видны в статусной строке вне режима Про.
- **`cb-ready-library.tsx`:** `diffCombatReadyProgram` выведен в UI — в развёрнутой карточке блок «Отличия faithful → adapted» (или «Отличий нет»).
- **`cb-ped-picker.tsx`:** кнопка «Очистить ПЕД-контекст» (доступна и при <18), `onClear`.
- **`cb-advanced-controls.tsx`:** проверка boolean-возврата `saveCombatMevCalibration` (честное сообщение при недоступном/переполненном хранилище), hint travel-недель.
- **`cb-fight-journal-card.tsx`:** `addCombatFightDetailed` с честными сообщениями ошибок; ранний отказ при пустом журнале без записи/`onSynced`; проверка persisted-результата; запись боя и синхронизация передают `plan.discipline`.
- **`cb-camp-measurements.tsx`:** пикер и строки батареи используют активную батарею плана (variant-тесты доступны для записи/отображения; mismatch-пикер).
- **`CombatUI.tsx`:** удалены мёртвые `SURFACE_1`/`SURFACE_2`/`BORDER_SUBTLE`.

### 5.3. Guard/доки

- `scripts/check-apk-markers.mjs`: обязательные заголовки `124. COMBAT TWO-PATH, MODES, WHY & READY LIBRARY` и `125. COMBAT P1/P2 CONTROLS`; скан нативных контролов расширен файлами `cb-fight-week.tsx`, `cb-gym-inventory.tsx`, `cb-plan-fact.tsx`, `combat-readiness-card.tsx`; `combat-e3-a11y.test.ts` включает `cb-fight-journal-card.tsx`.
- `docs/COMBAT-PLANNER-TOP-PLAN-2026-12-21.md`: число модулей 65, §2.2/§5/§6 приведены к фактическому состоянию (закрытые P1/P2, новые поля, контракт `testWeekOffset`, `details` адаптера намеренно не печатается), §11 дополнен строкой 23.12.

### 5.4. Проверки 23.12.2026

| Проверка | Команда | Результат |
|---|---|---|
| Движок combat | `node --max-old-space-size=6144 ./node_modules/vitest/vitest.mjs run src/engines/combat/__tests__ --reporter=dot` | **117 файлов / 1658 тестов passed** |
| UI combat | `npx vitest run src/ui/screens/combat/__tests__ --reporter=dot` | **39 файлов / 373 теста passed** |
| Типы | `node --max-old-space-size=6144 ./node_modules/typescript/bin/tsc --noEmit --pretty false` | **exit 0, без диагностик** |
| APK-маркеры | `npm run verify:apk-design` | `[check-apk-markers] OK: all APK design markers in place.` |
| Формат | `npx prettier --check <изменённые файлы волны>` | `All matched files use Prettier code style!` |
| Whitespace | `git diff --check` | exit 0 (без ошибок в наших файлах) |

Новые тесты 23.12: `combat-discipline-variants.test.ts`, `combat-p2-cleanup.test.ts` (banned API по 7 UI-файлам), `combat-p3-final-polish.test.tsx` (diff faithful↔adapted, гидратация/сброс ready, MEV-индикатор, пресеты, дисциплина журнала), `combat-p1-p2-journal-battery.test.tsx` (variant-батарея UI, пустая синхронизация, ошибки хранилища/валидации); обновлены 11 движковых и UI-спек.
