# Планировщик ТА/стронга — волны 19–21: закрытие backlog (баги, фичи рынка 2026, единицы ивента, техдолг) (2026-12-19)

> Цель: после волны 18 (`08c51b990`) выполнить полностью `docs/TA-PLANNER-BACKLOG-2026-12.md` — волны 19, 20, 21:
> закрыть все открытые баги/честностные дыры (B-1…B-28), реализовать продуктовые доработки (F-1…F-14; F-15 i18n —
> продуктовое решение вне паритета), техдолг (T-1, T-2; T-3 — отдельное решение), оформить доки и провести проверки.
> Источники: существующие движки/справочники репозитория; интернет-идеи рынка 2026 (Boostcamp, Hevy, Strong, myHEP,
> Ægir Iron, Gript — только фичи, без новых медчисел/PMID).
>
> **Волны 19–21 закоммичены — `59ba4f4c9` (90 файлов, +23230/−716; пуш не выполнялся).** Волна 18 закоммичена — `08c51b990`.

## 1. Что сделано

### 1.1. Движки плана (W21-A, W21-E, лид)

- **F-1 · `moveWeekInPlan(plan, { week, dir: -1 | 1 })` / `moveDayInWeek(plan, { week, day, dir: -1 | 1 })`**
  (`strength-sport-plan-edit.engine.ts`): обмен по массиву, перенумерация прежним отсортированным набором номеров
  (включая пропуски `[1,3,5]`), дубли/битые номера → `error`; mock-ссылки (`mockMeetWeek`/`mockMeet.week`/
  `strongmanMock.week`) и mock-rationale переносятся с контентом; даты как есть + warnings о календаре и журнале;
  `recomputeWeekTotals` + `refreshStrengthSportDerived`; immutable; no-op на краях с warning; `changedWeeks`; `buildWarningsStale = true`.
- **B-5 · `strength-sport-log-remap.engine.ts` (новый)** — `remapLogsAfterWeekShift(logs, { planId, sourceWeek, delta? })`:
  для записей своего плана `week > sourceWeek` сдвигает `week += delta`, пересобирает `id` через `makeSetLog`-схему
  (`planId|date|w{week}|d{day}|exId[#occ]|s{setIndex}`), сохраняет прочие поля/порядок; чужие планы и `week <= sourceWeek`
  не тронуты; аномалии и конфликты слотов → warnings без потери данных.
- **B-6 · mock-rationale при сдвиге номера mock-недели:** `renameMockWeekRefsSS`/`renameMockRationaleLinesSS` в
  `duplicateWeekInPlan` — при сдвиге `oldN → oldN+1` обновляются `mockMeetWeek`/`mockMeet.week`/`strongmanMock.week` и
  rationale-строки `🏁 Mock-неделя N` (regex `^(🏁 Mock-неделя\s+)(\d+)`).
- **B-7 · якорь проекционных mock-карточек:** `StrengthSportPlan.mockMeetProjected?`/`strongmanMockProjected?` (builder
  и `buildSSCyclePlan` ставят `true` только для проекционного mock без недели). `derived`: при `null` (ПМ обнулены) —
  карточка гаснет с очисткой warnings/rationale, якорь сохраняется; при возврате валидных ПМ проекция пересобирается
  `buildMockMeet(attemptMax, contestStrategy/strategy, entryTotalKg)` / `buildStrongmanMock(attemptMax, eventIds, strategy)`
  (eventIds как у builder; rationale `🏁 Mock-старт …` возвращается при наличии `competitionDate`); цепочка 0→ПМ→0→ПМ
  работает; явная mock-неделя не затронута. Пользовательские переопределения карточки после погасания невосстановимы
  (задокументировано в derived).
- **B-8 · `buildWarningsStale?: boolean`:** все успешные ручные правки в plan-edit (`applyExerciseToWeeks`,
  `removeExerciseFromPlan`, `addExerciseToSession`, `duplicateWeekInPlan`, `duplicateDayInPlan`, `copyExerciseToSession`,
  `moveWeekInPlan`, `moveDayInWeek`, `setWeekPhaseTitleInPlan`) ставят `buildWarningsStale = true` (снимок `buildWarnings`
  не затирают; no-op/error не помечают). `finalize` сбрасывает `buildWarningsStale = undefined`; `builder` — свежий снимок.
  `strength-sport-mesocycle.ts`: гейт прогрессии при `buildWarningsStale === true` игнорирует устаревший снимок и берёт
  живые `validation.warnings` (как при пустом `buildWarnings`).
- **B-19 · предупреждение о датах:** `duplicateWeekInPlan` при валидной ISO `inputSnapshot.competitionDate` добавляет
  «Дата соревнований не изменена при дублировании недели — проверьте календарь.» (без даты/невалидной — нет).
- **F-8 · `phaseTitle?` (движок):** `StrengthSportWeek.phaseTitle?: string`; `setWeekPhaseTitleInPlan(plan, { week, title })`
  (trim, пустая/`null` → удаление поля, no-op, error недели, `refreshStrengthSportDerived` + `buildWarningsStale = true`);
  валидация `validateStrengthSportPlan`: warning `phaseTitle не строка` / `phaseTitle длиннее 60 символов`; поле
  переносится `duplicateWeekInPlan`/`moveWeekInPlan`/JSON-export-import.
- **F-5 follow-up (W21-E, aggregates/plan-history):** `plannedTonnageForExerciseSS` (`aggregates.ts`) не учитывает
  workSet с конечными `distanceM > 0` / `timeCapS > 0` (legacy-фолбэк — 0 при event-полях у упражнения);
  `plannedSetsForExerciseSS` не тронут; `recomputeWeekTotals.totalTonnage` — только силовой тоннаж. `plan-history`:
  `buildWeekProgress` — event-логи (`actualDistanceM > 0 || actualTimeSec > 0`) не входят в `tonnageDoneKg` (остаются в
  `doneSets`/`madeSets`/`skippedSets`); `comparePlanWeeks`/`buildWeekCompareRow` `tonnageKg` без event-workSets;
  `comparePlanWeeksActual` наследует. Локальные предикаты без импорта event-units (нет цикла). Осознанно обновлены
  ожидания `ta-dup-aggregates-2026-11` (переноска: `totalTonnage` 3×105 → 0, `totalSets` 3) и
  `ta-annual-overlay-read-2026-12` (`totalTonnage = sum − eventSum`, 11730 → 7905, event 3825).
- **B-2 · нормализация boot-оборудования (хук):** `normalizeRestoredEquipment` экспортирован из
  `strength-sport-gym-profiles.engine.ts` (пустой канон → исходный список, `['bodyweight']` сохраняется) и применён в
  инициализаторе `useStrengthSportWizard` (первый рендер уже на каноне: `['kettlebell'] → ['other']`,
  `['barbell','sled'] → ['barbell','other']`); Constructor использует общий хелпер (локальный дубль удалён).

### 1.2. UI PlanView / Constructor / hook (W21-B)

- **F-1 UI:** кнопки `move-week-up`/`move-week-down` (в шапке недели), `move-day-up`/`move-day-down` (в шапке дня, без
  вложенных `<button>`), 44px/aria/disabled на краях; undo `rememberBeforeEdit`/`commitWholePlan`, отказ квоты →
  `pendingBeforeRef` очищается; после перемещения недели раскрывается её новый индекс (`onToggleWeek(newIndexOfWeek)`),
  день — `expandedWeek` не меняется; safety не гейтит.
- **B-5 UI:** при логах плана `week > source` клик `duplicate-week` открывает inline-confirm `dup-week-logs-confirm`
  («Продублировать и сдвинуть логи недель > N» `dup-week-logs-remap` / «Оставить логи как есть» `dup-week-logs-plain` /
  «Отмена» `dup-week-logs-cancel`); remap читает весь журнал `loadSessionLog()`, вызывает
  `remapLogsAfterWeekShift(allLogs, { planId, sourceWeek, delta: 1 })`, сохраняет `saveSessionLog(res.logs)` (квота →
  честное сообщение «План продублирован, но журнал не сохранён — логи не перенумерованы»), при `moved > 0` диспатчит
  `he-ss-session-log-updated`; plain — прежнее поведение с warning; без логов `week > source` — дубль сразу.
- **F-8 UI:** `phaseTitle` в заголовке недели (`week-phase-title`, рядом с фазой), в «Копировать неделю»; inline-редактор
  `phase-title-open` → `phase-title-editor` (`phase-title-input` maxLength 60, `phase-title-save`/`phase-title-clear`/
  `phase-title-cancel`, Enter/Escape, 44px, aria, квота, сброс при смене плана/недели); `phaseTitle` в печати HTML
  (`strength-sport-export.ts`: summary/строки/medley) и в `SUMMARY` планового ICS (`buildStrengthIcs`) только при
  непустом поле; CSV/XLSX 16 колонок не тронуты (roundtrip CSV); JSON export/import сохраняет.
- **B-11/B-20/B-21/B-28** (волна 19): `canReplanRemainder` по фактической длине `weeksData`; `duplicate-week` disabled
  при ≥16 неделях с причиной + guard; `plan-build-warnings-toggle`/`plan-validation-toggle` («Показать все (N)» ↔
  «Свернуть», сброс при `plan.id`); регрессия календаря/напоминаний/ICS после дубля недели.

### 1.3. Раннер (W21-R)

- **B-9 · `setsForExercise` = политика `plannedSetsForExerciseSS`:** `workSets: []` → 0 слотов (секция
  `exercise-no-sets`), legacy без `workSets` → целое `sets`; согласовано с missing/summary/историей.
- **B-12 · `suggestNextWeight` по сету:** сначала последняя запись того же `setIndex` (с учётом occurrence/planId/
  `currentSession`, без skipped), иначе fallback на последнюю запись упражнения того же occurrence по `ts`.
- **F-2/F-6 · прошлые значения:** инлайн-кнопка `set-prev-value` в строке сета (текст «нед W · вес×повт», клик →
  заполнение пустого черновика, статус `Подставлено из нед … · дн …`; без истории не рендерится);
  `fill-previous-session` («↺ Все прошлые значения», по слотам, статус с источниками/«из разных сессий»);
  `repeat-workout` («⟳ Повторить тренировку» — одна последняя по `max ts` сессия плана строго раньше текущей с хотя бы
  одной успешной записью, только успешные `made:true`, не skipped, заполняет только пустые черновики; статус
  «Повторено из нед N · дн M: K слотов» / «Нет предыдущей тренировки для повтора»); в журнал ничего не пишется.
- **B-18 · `fill-previous-ex-overwrite`** («↺ Перезаписать из прошлого» — при наличии истории и занятых черновиков;
  заменяет черновики всех слотов с прошлой записью; обычная `fill-previous-ex` занятые не трогает).
- **F-3 · заметки:** `he_ss_session_notes_v1` в `SS_CLOUD_SYNC_KEYS` (`SESSION_NOTES_KEY`, cap 200, maxLen 280,
  `loadSessionNotes`/`loadSessionNote`/`saveSessionNote` — trim, пустая удаляет, quota → `false`); `exercise-note`
  (text, 200, 44px, предзаполнение из последней записи упражнения; `recordSet` пишет trimmed `note` для made/miss/skip,
  пустая → поле не добавляется); `session-note` (textarea, 280, `session-note-error` при квоте); `buildSessionReportText(plan,
  log, opts?)` — секция `Заметки:` (дедуп; `Заметка сессии: нед W · дн D — текст`; 2-аргументные вызовы совместимы;
  метрики не меняются).

### 1.4. Карточка «Прогресс по журналу» (W21-C)

- **B-3 UI:** `skipped`-отображение — «· пропущено N» в totals/plan-fact/summary при >0; `log-progress-week-skipped`/
  `log-progress-session-skipped`/`log-progress-lift-skipped`/`log-progress-lift-week-skipped`; skipped-only неделя —
  «нет попыток» (не «make 0%»), skipped-only лифт — «Попыток не было · пропущено N» (не «Сделано: 0/0»); без skipped
  тексты байт-в-байт прежние.
- **F-10 · `strength-sport-progression-suggest.engine.ts` (новый):** `suggestAccessoryProgression(plan, report)` —
  advisory-подсказки только для аксессуаров (`role === 'accessory'`, fallback `isCompetitionLift === false`), когда в
  последней неделе с попытками `made === attempts > 0`, `attempts >= plannedSets > 0`, нет skipped → «Все подходы
  выполнены (N/N) — можно повысить вес на следующей неделе»; нет данных/промах/недобор → нет подсказки. Шаг прибавки и
  шаг стека тренажёров не выдумываются (нет настройки — задокументировано в шапке). UI: блок `progress-hints` (≤5 строк +
  `progress-hints-more`, заголовок «Подсказки по аксессуарам (advisory)»), только при наличии подсказок.
- **F-11 · `strength-sport-sparkline.engine.ts` (новый):** `buildSparkline(values, { width?, height?, pad? })` →
  `{ d, points, min, max } | null` (дефолт 64×20, pad 2; фильтр null/NaN/≤0; <2 точек → `null`; x по исходному индексу;
  равные значения — горизонталь; `d` с 2 знаками, детерминирован), `sparklineAriaLabel`. UI: в строке лифта
  `lift-sparkline-row` с `svg[data-ss="lift-sparkline"]` (`role="img"`, aria-label «Динамика {name}: {from} → {to} кг…»,
  `path` `stroke="currentColor"`), приоритет e1RM → вес (≥2 недель), лимит 8 (`lift-sparklines-more`), при <2 точках SVG нет.

### 1.5. Стронг: единицы ивента — дистанция/время (W21-S, F-5)

- `SSessionSetLog.actualDistanceM?/actualTimeSec?` (конечные >0; `makeSetLog` валидирует; skip без метрик).
- `StrengthSessionRunner.tsx`: для event-сетов (`workSet.distanceM > 0`/`timeCapS > 0`) — подпись `set-event-target`
  («дистанция N м · лимит N с»), kit-инпуты `dist-input`/`time-input` (`inputMode=decimal`, 44px, aria; запятая
  допускается; пустые/0 не пишутся), факт в `set-status` (`data-event-fact`).
- **Политика учёта:** event-запись (не-skipped с `actualDistanceM/actualTimeSec > 0`) — полноценная попытка слота
  (loggedSets/doneSets/attempts/made/makePct/adherence/закрытие missing; skipped-логика прежняя; `byBand` остаётся),
  НО исключена из силовых метрик: `volumeKg`/тоннаж (факт и план), `e1rmByExercise`/`bestE1rmKg`, `prevBestKg`,
  `prs`/`cyclePrEvents`/`prevWeekMaxE1rmMap`, `bestWeightKg` лифтов, 7д-объёма. Вес снаряда — только в event-рекордах/
  целях. Силовой тоннаж в плане/неделях — см. §1.1 (F-5 follow-up).
- `strength-sport-event-units.engine.ts` (новый): `isEventUnitLog`/`isEventWorkSet`/`isEventExercise`/`eventSetMetricsFor`,
  `plannedStrengthTonnageForExercise`, `buildEventUnitRecords` (дальше = max distance; быстрее = min time в бакете
  `actualDistanceM`+`actualWeightKg`, без дистанции — отдельный бакет; тяжелее = max weight; тай-брейки: вес/
  дистанция ↓, ранняя запись), `buildEventUnitPrEvents` (строгое улучшение; первая запись — база как `cyclePrEvents`),
  `formatEventUnitRecordText`/`formatEventUnitPrText`; цели: `EVENT_GOALS_KEY = 'he_ss_event_goals_v1'` (cap 200),
  `loadEventGoals`/`saveEventGoal`/`removeEventGoal`/`evaluateEventGoal(s)` — достигнута при существовании одной
  не-skipped записи, одновременно удовлетворяющей всем заданным условиям (`distanceM ≥`, `timeSec ≤`, `weightKg ≥`).
  Ключ добавлен в `SS_CLOUD_SYNC_KEYS`.
- `strength-sport-log-progress.engine.ts`: `LogProgressReport.eventRecords/eventPrEvents`; лифты/недели/totals без
  event-тоннажа/e1RM/веса; `formatLogProgressText` печатает ивенты/PR ивентов.
- `strength-sport-log-io.engine.ts`: CSV истории += колонки `actualDistanceM;actualTimeSec`; JSON parse/merge/sameLogEntry
  поддерживают новые поля (валидные >0, иначе снято с warning).
- `StrengthLogProgressCard.tsx`: блок `data-ss="event-units"` — записи `event-record`, PR `event-pr`, цели: чипы
  `event-goal-ex` (`aria-pressed`), поля `event-goal-dist`/`event-goal-time`/`event-goal-weight`, `event-goal-save`/
  `event-goal-remove`, статус `event-goal-status role="status"`, `event-goal-item[data-achieved]`; локальный tick;
  существующие `progress-hints`/`lift-sparkline`/история/CSV/импорт не тронуты.

### 1.6. Guard-тесты и e2e (W21-D, T-2, F-14, B-27)

- **T-2 `ss-apk-controls.test.ts`:** хелперы `openingTagFor`/`styleTokensMinHeight44`/`hasMinHeight44`; `type="button"`
  ужесточён (все `<button>`), guard `window.confirm/alert/prompt`, матрица `WAVE_CONTROLS` из 58 интерактивных маркеров
  (48 кнопок + 10 полей)
  (add-exercise*, copy-exercise*, duplicate-*, move-week/day-*, phase-title-*, dup-week-logs-*, plan-*-toggle,
  safety-override*, log-progress-csv/print/history/import*, event-goal-*, fill-previous-*, repeat-workout, set-prev-value,
  mark/skip-missed-set, exercise/session-note, dist/time-input, pain-*-zero) — тег `<button>`/`<input>`/`<textarea>`,
  `type="button"`/`type=`, `aria-label`, minHeight ≥44 (инлайн или через стилевую константу), запрет checkbox/radio.
- **T-2 `ss-a11y-dialogs.test.ts`:** source-guard `aria-expanded` (8 переключателей: 7 PlanView + 1 LogProgress), `aria-pressed` (event-goal-ex,
  pain-*-zero, pm-calibration-item), `role="status"` у 16 статус-маркеров + `aria-live="polite"` у 9 ключевых,
  `aria-label` у 51 иконочной кнопки/поля; существующие диалоги/Escape/aria-modal не тронуты.
- **F-14/B-27 `e2e/ta-planner-smoke.mjs`:** `assertNoMobileOverflow` переиспользуемый; `readStoredPlan`,
  `weekFingerprint`, `waitPlanWeeksFingerprints`, `ensureWeekOpen`; в attached-список + `move-week-up/down`,
  `move-day-up/down`, `phase-title-open`. Новые интеракции в шаге «План»: (1) `move-week-up` disabled у первой недели →
  `move-week-down` → перестановка контента/номеров 1..N в localStorage → `plan-undo` возвращает отпечатки недель,
  `plan-undo` снова disabled; (2) `phase-title-open` → «E2E блок» → `phase-title-save` → `phaseTitle` в localStorage +
  `week-phase-title` в DOM → `phase-title-clear` → поле снято; (3) `copy-exercise` → фильтр `zzzz` → `copy-exercise-empty`
  → сброс → `copy-exercise-target`/`copy-exercise-week` → `copy-exercise-source-open` →
  `copy-exercise-source-session` → закрытие без копирования; (4) 390×844 с открытыми `add-exercise-panel`,
  `copy-exercise-panel` (+режим источника), `log-progress-import-panel`, `phase-title-editor` → overflow-критерий на
  каждом, возврат 430×932; (5) импорт минимального валидного JSON журнала через `log-progress-import-*` →
  статус «Импортировано»/`data-history-ok=ok`, запись в `he_ss_session_log_v1`, исчезновение `log-progress-empty`,
  включение `log-progress-csv/print`/`log-progress-history-csv/json`, появление `log-progress-total` (W20-интеграция
  события `he-ss-session-log-updated`).

### 1.7. Волна 19 (закрыта ранее, см. `TA-PLANNER-WAVE19-2026-12.md`) и волна 20 (`TA-PLANNER-WAVE20-2026-12.md`)

- Волна 19: B-1 (ключи дублей в `StrengthTechniqueCard`), B-10 (fallback меты + разделение warning веса), B-22
  (UI-тест копирования техники), B-11 (`canReplanRemainder` по `weeksData`), B-20 (disabled `duplicate-week` на 16),
  B-21 («Показать все» build-warnings/validation), B-28 (регрессия календаря/напоминаний/ICS), B-15 (русские подписи
  `sessionTag` — `strength-sport-labels.ts`), B-14 (`shared`-исход печати), B-16 (единый `escCsv` с `\r`),
  B-24 (регрессия `inolAudit`/`volumeAudit` после replan), B-26 (`SS_CLOUD_SYNC_KEYS` + `SS_CLOUD_SYNC_EXCLUDED_KEYS`
  + source-guard), T-1 (переписаны 5 слабых/тавтологичных тестов-наборов).
- Волна 20: B-3 (`skipped`-флаг пропусков + «Пропустить» в раннере), B-4 (`occurrence` дублей `exerciseId` в слотах
  журнала), F-4 (`strength-sport-log-io.engine.ts`: полный CSV истории + JSON-бэкап/импорт, merge/cap 5000, UI
  `log-progress-history-*`/`log-progress-import-*`, событие `he-ss-session-log-updated`), B-17 (группировка/фильтр
  `copy-exercise-panel`), F-12 (выбор источника «из другой сессии» — `copy-exercise-source-*`), B-25 (replan-статус по
  факту журнала `factSig`/`data-stale`), подписка PlanView на `he-ss-session-log-updated`/`storage`/`focus`.

### 1.8. F-7 · Суперсеты/связки упражнений (W21-F)

- `strength-sport.types.ts`: `StrengthSportExercise.supersetGroup?: string` (идентификатор группы в пределах сессии;
  пусто/нет = не в суперсете; поле переносится дублями/копиями/JSON, на totals не влияет).
- Новый `strength-sport-supersets.engine.ts` (чистый/immutable): `SUPERSET_MIN_MEMBERS = 2`, `SUPERSET_MAX_MEMBERS = 4`,
  `normalizeSupersetGroup`, `supersetGroupOrder`/`sessionSupersetMembers`/`supersetGroupLabel` (буквенные метки A/B/C…
  по порядку первых вхождений группы в сессии), `linkSupersetWithNext(plan, { week, day, exerciseId, occurrence? })` —
  связывает упражнение со следующим в сессии (no-op «Уже в одном суперсете»; error «Следующее упражнение уже в другом
  суперсете» без объединения; расширение существующей группы; новый детерминированный id `sg{n}`; лимит 4 → error;
  occurrence-дубли; `refreshStrengthSportDerived` + `buildWarningsStale = true`; `changedWeeks:[week]`), `unlinkSuperset` —
  снимает группу у выбранного, при остатке 1 участника снимает и у него, no-op для не-группы.
- `strength-sport-plan-edit.engine.ts`: `copyExerciseToSession` снимает `supersetGroup` копии в другую сессию + warning
  «Суперсет не копируется между сессиями»; дубли недели/дня и `applyExerciseToWeeks` переносят поле.
- `strength-sport-plan-validate.engine.ts`: warnings по группам сессии — `supersetGroup не строка`, «содержит менее 2
  упражнений», «содержит больше 4 упражнений» (пустые/пробельные/null игнорируются; метка A/B локально).
- `StrengthSportPlanView.tsx`: кнопка `superset-toggle` (`type="button"`, `aria-label`, `minHeight: 44`; «⛓ В суперсет» /
  «⛓ Разъединить»; disabled + title у последнего упражнения без группы), бейдж `superset-badge` («⛓ Суперсет A»,
  `aria-label`, flex-wrap), маркер `⛓ суперсет A:` в «Копировать неделю»; undo/`commitWholePlan`/квота/doMsg; occurrence-дубли.
- `StrengthSessionRunner.tsx`: бейдж `superset-badge` с меткой по сессии (`aria-label`); отдых/таймер не тронуты.
- `strength-sport-export.ts`: `StrengthExportRow.supersetLabel?`, пометка `⛓ суперсет A` в `buildStrengthPrintHtml` (CSV
  16 колонок и XLSX не изменены).
- Guard-тесты `ss-apk-controls`/`ss-a11y-dialogs`: `superset-toggle` добавлен в матрицу кнопок/aria-label.
- Тесты: `ss-wave21-supersets.test.ts` (21), `ss-wave21-supersets-ui.test.tsx` (6); engine-сьют 202 файла / 2835 тестов,
  UI-сьют 102 файла / 927 тестов.

### 1.9. Ревью-фикс-раунд (P2×2 + P3×5 закрыты)

- **P2 · `buildWarningsStale` при всех ручных правках (B-8):** `replaceExerciseInPlan` (успешная замена, ошибки/no-op не
  помечают), `applyWorkMaxSuggestions` (только при `appliedKeys.length > 0`), `replanRemainder` (только при
  `changedWeeks.length > 0`), `StrengthSportConstructor` (`updateEx`/`updateSet`/`moveEx`/`handleMedleyChange` —
  на новом/сохраняемом плане без мутации входа); `applyCalibration`/`handleReplanRemainder` сохраняют флаг через
  `commitWholePlan`; гейт мезоцикла при stale смотрит live `validation.warnings`.
- **P2 · `log-io` id с `#occ`:** `generatedLogId` учитывает `occurrence` (`exerciseId#occ` при >0 — байт-в-байт как
  `makeSetLog`); импорт записи без `id` с `occurrence: 1` получает уникальный id (occ 0 и occ 1 не дедуплицируются
  `appendSessionSetLog`).
- **P3 · e2e `ensureWeekOpen`:** убран `waitForTimeout(250)`-гоночный паттерн — после клика `waitForFunction` на
  открытие `targetWeek` (`phase-title-open` aria-label), повторный клик только если неделя реально не открыта, затем одна
  повторная попытка и явная ошибка.
- **P3 · тоннаж шапки недели PlanView:** используется `wk.totalTonnage` (finite), иначе fallback через
  `plannedTonnageForExerciseSS` (event-сеты `distanceM`/`timeCapS` исключены, legacy без `workSets` учтён) —
  согласовано с `recomputeWeekTotals`/`buildWeekProgress` (yoke_walk не даёт «1т», обычный присед даёт).
- **P3 · `focus`-обработчик PlanView:** вызывает `reloadLogs()` (перечитывание журнала + `onLogChangeRef.current?.()`),
  как `he-ss-session-log-updated`/`storage`.
- **P3 · `log-io` merge легаси-дублей слота / идемпотентность round-trip:** входящая запись, идентичная любой живой
  записи слота → `skipped` без удаления остальных; тот же `id` → обновляется только эта запись; одиночная базовая
  запись с другим `id` — прежний upsert; при нескольких живых записях/дублях внутри импорта/пустом журнале новый `id`
  добавляется без потери легаси-дублей (round-trip бэкапа идемпотентен: `added=0, updated=0, skipped=logs.length`).
- **P3 · нормализация `skipped` при импорте:** `skipped:true` → `made=false`, `actualWeightKg/actualReps/missedReps=0`,
  снятие `rpe`/`actualDistanceM`/`actualTimeSec` + warning только при реальном исправлении; цель/`note`/`ts`/`occurrence`/`id`
  сохраняются.
- Тесты ревью-фикс-раунда: `ss-wave21-review-fixes.test.ts` (12), `ss-wave21-review-fixes-ui.test.tsx` (3); осознанно
  обновлён `ss-wave20-log-io.test.ts` (skipped-нормализация/rpe); engine-сьют 203 файла / 2847 тестов, UI-сьют 103 файла /
  930 тестов; e2e OK; APK/Prettier/diff-check OK.

### 1.10. Тесты, CI, документация

- Новых тест-файлов волн 19–21 — **24**: волна 19 — 5 (`ss-wave19-technique-card.test.tsx`, `ss-wave19-add-meta.test.ts`,
  `ss-wave19-planview-fixes.test.tsx`, `ss-wave19-log-export.test.ts`, `ss-wave19-replan-cloud.test.ts`); волна 20 — 5
  (`ss-wave20-log-model.test.ts`, `ss-wave20-runner-log-model.test.tsx`, `ss-wave20-log-io.test.ts`,
  `ss-wave20-log-io-ui.test.tsx`, `ss-wave20-planview-interactions.test.tsx`); волна 21 — 14
  (`ss-wave21-plan-engine.test.ts`, `ss-wave21-runner-plus.test.ts`, `ss-wave21-runner-plus-ui.test.tsx`,
  `ss-wave21-progress-hints-sparkline.test.ts`, `ss-wave21-log-card-plus-ui.test.tsx`, `ss-wave21-phase-title.test.ts`,
  `ss-wave21-planview-edit-ui.test.tsx`, `ss-wave21-event-units.test.ts`, `ss-wave21-event-units-ui.test.tsx`,
  `ss-wave21-event-tonnage.test.ts`, `ss-wave21-supersets.test.ts`, `ss-wave21-supersets-ui.test.tsx`,
  `ss-wave21-review-fixes.test.ts`, `ss-wave21-review-fixes-ui.test.tsx`).
- CI-шаг «Run TA/Strong planner regression tests» расширен с 93 до **117** файлов (все пути существуют; 24 добавленных).
- Итог зоны: движковых модулей **183** (+7: labels, log-io, log-remap, progression-suggest, sparkline, event-units,
  supersets), engine-тестов **203**, UI-файлов **34** (29 `.tsx` + 5 `.ts`), UI-тестов **103**; полный прогон зоны — 306 файлов.
- Новые чистые модули: `strength-sport-labels.ts`, `strength-sport-log-io.engine.ts`, `strength-sport-log-remap.engine.ts`,
  `strength-sport-progression-suggest.engine.ts`, `strength-sport-sparkline.engine.ts`, `strength-sport-event-units.engine.ts`,
  `strength-sport-supersets.engine.ts`.
- Осознанно обновлены существующие тесты (волны 19–21, 20 изменённых tracked test-файлов): `ss-wave14-io-cloud-misc`
  (новые sync-ключи `he_ss_demo_ack_v1`/`he_ss_session_notes_v1`/`he_ss_event_goals_v1`), `ss-wave16-audit-misc`
  (skipped-поля), `ss-wave16-build-warnings-closed-loop` (stale-кейсы), `ss-wave17-equipment-semantics`/`ss-wave17-review-fixes`/
  `ss-wave17-technique-format`/`ss-wave17-plan-edit-catalog` (T-1/формат/конкретные ожидания), `ss-wave17-pain-reset-equipment`
  (семантика `['bodyweight']`), `ss-wave18-log-export`/`ss-wave18-log-export-ui` (русская подпись/`shared`/колонки истории),
  `ss-wave18-planview-duplicate` (B-5 confirm), `ss-wave18-runner-history`/`ss-wave18-runner-history-ui` (occurrence/
  suggestNextWeight/дубли), `ta-log-progress-2026-12`, `ta-plan-history-2026-12`, `ta-dup-aggregates-2026-11`,
  `ta-annual-overlay-read-2026-12` (event-тоннаж), `ss-apk-controls`/`ss-a11y-dialogs` (T-2 матрица/списки),
  `use-strength-sport-wizard` (B-2). (Файлы `ss-wave17-pain-technique-ui`, `ss-wave16-technique-depth`,
  `ta-technique-search-ui-2026-12`, `ta-session-runner-2026-12` обновлялись ранее — в коммитах волн 17–18, в волнах 19–21
  не менялись.)

## 2. Проверки (финальный снапшот волн 19–21)

- `npm run test:ta` — **306 файлов / 3777 тестов passed**, exit 0 (лог `wave21-ta-final3.log`, после всех волн 19–21, F-7 и
  ревью-фикс-раунда).
- `npm run type-check` — **exit 0**, 0 ошибок (лог `wave21-tsc2.log`).
- `npm run verify:apk-design` — `[check-apk-markers] OK: all APK design markers in place.`
- `node scripts/check-apk-workflow.mjs` — `[check-apk-workflow] OK: гейты по env, пути keystore совпадают с gradle.`
- `node e2e/ta-planner-smoke.mjs` (vite dev) — `OK (vite dev): TA plan flow ... passed, 0 page/React errors.`, exit 0
  (включая новые интеракции/390px-проверку/импорт журнала).
- Prettier по **90** изменённым/новым файлам зоны и доков (волны 19–21) — `All matched files use Prettier code style!`;
  `git diff --check` — 0.
- Независимый `reviewer` (волны 19–21): P0/P1 нет; 2 P2 (`buildWarningsStale` при замене/инлайн-правках/калибровке/replan;
  `#occ` в генерируемых `id` импорта) и 5 P3 (гонка `ensureWeekOpen`, тоннаж шапки недели без event-сетов, `onLogChange`
  на `focus`, merge легаси-дублей слота/идемпотентность round-trip, нормализация `skipped` при импорте) — все закрыты
  ревью-фикс-раундом (§1.9). Независимый `verifier`: **PASS по существу** — зона 90 файлов (56 tracked + 34 новых)
  соблюдена, `git diff --check` 0, Prettier по 90 clean, `type-check` exit 0, APK/workflow OK, лог `test:ta` 306/3777/EXIT 0,
  e2e OK, независимый прогон 24 новых `ss-wave19/20/21-*` + 2 guard-файлов — **26 файлов / 306 тестов passed**, счётчики
  183/203/34/103/306 и CI 117 сходятся; единственное замечание — 5 второстепенных неточностей в тексте доков (числа
  «51»→58 маркеров, 7→8 `aria-expanded`, 87→90 Prettier, 22→24 новых тест-файла, лишние 4 файла в списке обновлённых),
  исправлены после отчёта (этой правкой).

## 3. Осталось / осознанные ограничения

- **Осознанные решения/вне объёма:** F-15 i18n RU/EN — продуктовое решение (как BB-Auto, RU-only); F-9 repeating weeks —
  крупный дизайн поверх periodized-модели (оценка ROI — кандидат отдельной волны); T-3 рефакторинг крупных файлов
  (`StrengthSportConstructor` ~7000+ строк и др.) — рискованная отдельная волна с полным `test:ta` до/после;
  E-1 Robi/BVDG/официальные рекорды — только при проверяемом источнике («нет данных»); E-2 CV/облако/LLM, E-3
  глубокие wearable, E-4 подписки/«AI»-ярлыки, E-5 симулятор стронга — anti-scope/эвристика.
- **Остаточные ограничения реализации:**
  * F-5: собственные формулы тоннажа в `strength-sport-plan-io.engine.ts` (`sumWeekTonnage` — фолбэк импорта без
    `totalTonnage`), `strength-sport-plan-library.engine.ts` (`totalTonnageKg`), `strength-sport-ta-plan-audit.engine.ts`
    (тоннаж по workSets) ещё суммируют event-workSets; в `buildLogProgress`/`buildWeekProgress`/`recomputeWeekTotals`/
    `comparePlanWeeks` — уже исключены. ACWR из дневника (внешние логи) event-единицы не использует.
  * B-7: после погасания проекционной mock-карточки пользовательские переопределения (заметка/ручная разминка/
    кастомная заметка) невосстановимы — проекция пересобирается по `inputSnapshot`/текущим неделям; якорь ставится
    только если проекция была создана при сборке (ПМ были нулевыми уже в builder — карточка появится после пересборки).
  * B-8: `buildWarningsStale` в JSON переносится как обычное поле; `migratePlan` не санитайзит его тип (булево
    опционально; при отсутствии — false-семантика).
  * F-5 UI: блок `event-units` показывается и при отсутствии event-логов, если в плане есть event-упражнения (чтобы
    можно было задать цель); записи/PR только при наличии event-логов.
  * F-3: `he_ss_session_notes_v1` — отдельный ключ (заметка сессии не конфликтует с `note` упражнения), ключ
    `planId|date|week|day` (date — пустая строка, если план без дат).
  * B-25: маркер `[sig:…]` движка по-прежнему зависит только от содержимого плана; при новом логе в уже прожитую
    неделю повторный клик replan даёт честный no-op note движка; UI-статус «Факт журнала изменился…» честно отражает
    устаревание до клика.
  * B-27: выполнена программная overflow-проверка 390×844 с открытыми панелями в e2e; визуальные скриншоты
    390×844/1440×900 через chrome-devtools в `%TEMP%` не снимались (отдельная визуальная задача).
  * F-7: UI-кнопка `superset-toggle` у упражнения в группе предлагает только «Разъединить» (расширение существующей
    группы до 3+ — движковый путь `linkSupersetWithNext` для current-in-group + next-ungrouped есть и покрыт
    engine-тестом; через UI доступно связывание пары соседних упражнений). Печать/ICS для суперсетов — только маркер в
    `buildStrengthPrintHtml` и «Копировать неделю».
  * T-1: переписаны 5 наборов слабых тестов (equipment-semantics, review-fixes, technique-format, pain-reset-equipment,
    plan-edit-catalog); `ss-wave17-technique-format`/`review-fixes` и др. — см. WAVE19.
  * Предсуществующие чужие падения BB source-guard (`bb-auto-audit-2026-10-p0`, `bb-taper-pro3-e6/e8/e9/e12b`) на
    неизменённых файлах HEAD — не наша зона; чужие WIP-правки других сессий в ходе работы могли влиять на общие
    `tsc`/нагрузку; untracked `tsc-out.txt` в корне — чужой.
- Волны 19–21 закоммичены — `59ba4f4c9` (90 файлов, +23230/−716; пуш не выполнялся). Оставшиеся follow-up (F-5-остаток,
  F-7 UI-расширение, B-7 meta проекции, B-27 визуальные скриншоты) закрыты волной 22 — см. `docs/TA-PLANNER-WAVE22-2026-12.md`.
