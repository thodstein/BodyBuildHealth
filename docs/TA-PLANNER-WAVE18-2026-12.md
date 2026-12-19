# Планировщик ТА/стронга — волна 18: дублирование недель/дней, прошлые значения в раннере, экспорт «план vs факт», техника и аудит-фиксы (2026-12-19)

> Цель: после коммита волны 17 (`a668a4da7`) продолжить доведение планировщика до топ-уровня по свежему
> explore-аудиту и ориентирам рынка 2026: дублирование недели/дня и копирование упражнения в другую сессию
> (Boostcamp: duplicate a whole week into later weeks / duplicate a single day / copy exercises from another day),
> «прошлые значения» и пропущенные плановые сеты в раннере (Hevy: past values per set и тап «подставить»),
> экспорт «план vs факт» CSV/печатный HTML (Strong/Hevy: CSV-экспорт истории как базовая ожидаемая функция), а также
> закрытие P2/P3 аудита волн 16–17 (occurrence для всех правок, реальный индекс недели, safety с критериями возврата,
> override по причине/сбросом, контекстный каталог, `planTempo` отдельно от методического cue, погасание проекционных
> mock-карточек при нулевых ПМ, единая политика плановых сетов в раннере, гейт `hammer_curl`).
>
> Источники: существующие движки/константы/справочники репозитория (без новых медицинских чисел/PMID/URL).
> Интернет-обзор рынка 2026 (websearch/webfetch, доступ 2026-12-19, маркетинг/справка вендоров — только ориентир по
> фичам): Boostcamp Program Builder (https://www.boostcamp.app/features/program-builder — «duplicate a whole week into
> later weeks», «duplicate a single day», «copy exercises from another day», reorder days, phase titles); Hevy
> (https://www.hevyapp.com/features/track-exercises/ — прошлые значения веса/повторов рядом с сетом и подстановка тапом);
> Strong/Hevy справка/обзоры (CSV-экспорт истории тренировок); myHEP (duplicate week / move week).

## 1. Что сделано

### 1.1. Дублирование в плане (WS-A движок, WS-B UI)

- `strength-sport-plan-edit.engine.ts`:
  - `duplicateWeekInPlan(plan, { week })` — глубокая копия недели сразу после источника; копия получает
    `week = source + 1`, все недели `> source` сдвигаются `week`/`session.week` +1 (при коллизии номеров — `error`
    без плана); `plan.weeks = weeksData.length`; валидные ISO-даты копии и сдвинутых недель сдвигаются на +7 дней
    (невалидные/отсутствующие не трогаются); `mockMeetWeek`/`mockMeet.week`/`strongmanMock.week` (>source, число)
    +1; `changedWeeks` — отсортированные номера копии и сдвинутых; warnings: deload/taper-источник, дубль последней
    недели, длина ≥16/>16; `rationale`/`inputSnapshot` не меняются; `recomputeWeekTotals` + `refreshStrengthSportDerived`.
  - `duplicateDayInPlan(plan, { week, day })` — копия сессии в конец недели с `day = max + 1`, `session.week = week`,
    дата остаётся исходной (+ честный warning), warnings deload/taper и mock/taper, `changedWeeks: [week]`.
  - `copyExerciseToSession(plan, src: PlanEditLoc, dst: { week, day })` — глубокая копия упражнения (все поля:
    `workSets`/`warmupSets`/`tempo`/`restSeconds`/`comment`/`dupLabel`/`distanceM`/`timeCapS` …) в целевую сессию;
    та же сессия → `ok:true, changedWeeks:[]` + warning; дубль id в целевой сессии → `ok:false` error;
    `occurrence` источника; warnings deload/taper и «характер сессии другой».
- `StrengthSportPlanView.tsx`: кнопки `duplicate-week` («⧉ Дублировать неделю», в шапке недели; после успеха
  раскрывается новая неделя `onToggleWeek(sourceIdx + 1)`), `duplicate-day` («⧉ День», в шапке дня; без вложенных
  `<button>`), `copy-exercise` («⧉ В сессию…» в `ex-actions`) → панель `copy-exercise-panel` со списком целевых
  сессий (`copy-exercise-target` по неделям, исключая источник; `copy-exercise-close`, `maxHeight`/скролл, flex-wrap);
  undo через `rememberBeforeEdit()`/`commitWholePlan` (отказ родителя → `pendingBeforeRef` очищается, честный тост),
  `doMsg` с warnings, сброс по `plan.id`, взаимное закрытие с add/remove/replace, `copy-exercise-status role="status"`.
  Все кнопки `type="button"`, ≥44px, `aria-label`.

### 1.2. Контекстный каталог, `occurrence` для всех правок и индекс недель (WS-A, WS-B)

- `searchAddableExercisesSS(query, limit?, plan?)` → `AddableExerciseOptionSS { id, name, available, reason? }`:
  доступность по существующим данным плана/каталога — `excludedExercises` → «исключено в настройках»; сильные
  стронг-ивенты в ТА-плане → «недоступно для ТА»; жёсткие травмы/мобильность (`filterByInjury`/`isMobilityRestricted`,
  те же гейты builder) → «ограничение по травме/мобильности»; спецснаряды без `hasSpecialtyEquipment` → «нужны
  спецснаряды»; недоступное оборудование → «нужно оборудование: …» (пустой `equipment` = «доступно всё»); без
  `plan`/`null` — все `available: true` (back-compat); недоступные опции не отфильтровываются (возвращаются с флагом).
- `addExerciseToSession`: отказ (`ok:false`, понятная ошибка) при недоступном по контексту плана упражнении/исключении;
  при мягких травмах (`inputSnapshot.injuries` без жёсткого блока) — warning «Ограничения/травмы не проверены
  автоматически — убедитесь, что упражнение допустимо»; для `isOly || isStrong` параметры primary как в builder
  (`role`, `sets`, `repsForSS(..., isPrimary)`, `restForSS/tempoForSS` с `'тяж'`, `character` в deload, суффикс
  ` · RPE ${10 - rir}` в `workSets[].tempo` для oly как builder) — `validateStrengthSportPlan(next).errors` пуст.
- `strength-sport-exercise-replace.engine.ts`: `ExerciseLocation.occurrence?` (0-based среди вхождений `exerciseId`
  в сессии), поиск по вхождению, при дублях без occurrence — понятная ошибка «встречается несколько раз — правка
  неоднозначна»; без дублей поведение байт-в-байт; экспортированы `replacementEquipment`/`normalizeEquipmentToken`.
- `StrengthSportPlanView.tsx`: реальный индекс недели `wkIdx` (вместо `wk.week - 1`) для `expandedWeek`/`onToggleWeek`
  и всех `onUpdateEx/onUpdateSet/onMoveEx/...` — редактирование/раскрытие работает на импортированных планах с
  нумерацией не 1..N/с пропусками; `occurrence` вычисляется для каждой карточки и передаётся в правки веса/повторов/
  RIR/подходов, ↑/↓ и «Заменить»; `replaceKey`/`removeKey`/`copyKey` получают `#occ` только для `occ > 0` (первый
  дубль сохраняет прежний формат `1:1:back_squat`).
- `StrengthSportConstructor.tsx`: `occurrence?` в `updateEx/updateSet/moveEx` (без него — первое вхождение, как
  раньше); `onUpdatePlan` синкает длину плана в мастер: `next.weeks` в 2..16 → `setWeeks`, >16 → кламп 16 + честный
  `msg` «План длиннее 16 недель — мастер ограничен 16»; обычные правки `weeks` мастера не трогают (дельта-принцип
  волны 16); `recommendStrengthSportPattern(mode, days, level, goal, equipment)` во всех 4 вызовах.
- UI каталога: `searchAddableExercisesSS(addQuery, 12, plan)`; недоступные опции — disabled-чип с `title`/причиной и
  `data-available="false"`; уже присутствующие в целевой сессии id — disabled «уже есть в сессии»; подсказка
  `add-exercise-hint` «Показаны первые 12 — введите запрос, чтобы найти нужное»; `aria-controls` (через `React.useId`),
  фокус в `add-exercise-search` при открытии и возврат на кнопку при закрытии; предупреждения `addExerciseToSession`
  в статусе.

### 1.3. Техника: `planTempo` отдельно от методического cue (WS-C)

- `strength-sport-exercise-instructions.engine.ts`: в `SSExerciseInstruction` добавлено `planTempo?: string | null`
  (инициализируется `null` в `buildForKnownId`/`genericInstruction`, копируется `cloneInstruction`); `withInstructionOptions`
  больше не перезаписывает профильный `instr.tempo` (методический guidance), а пишет нормализованный `opts.tempo`
  (trim, пустой → `null`) в `planTempo`; `formatExerciseInstruction` печатает профильный `Темп: …` и отдельную строку
  `Темп плана: …` (только непустые).
- `StrengthTechniqueCard.tsx`: `technique-tempo` — профильный guidance; `technique-plan-tempo` — `instr.planTempo`
  («Темп плана: …»), не рендерится при пустом/совпадающем с профильным; `aria-label`/`placeholder` используют
  динамический `TOTAL_INSTRUCTION_COUNT = listInstructionIds().length` (без захардкоженного «99»).

### 1.4. Экспорт «план vs факт» CSV + печатный HTML (WS-D)

- Новый чистый движок `strength-sport-log-export.engine.ts`:
  - `buildLogProgressCsv(report) → string | null` — `null` при `!report.hasLogs`/`null`; `;` + `\n`; локальный `escCsv`
    (префикс `'` для `= + - @`, `""`, обёртка при `[",\n;\r]`); секции «Недели» / «Лифты» / «Сессии» / «Заметки»
    (warnings + note), `null` → пустое поле, числа ровно из отчёта (включая zero-lift `adherencePct: 0`), без BOM
    (BOM добавляет `saveCsvApk`).
  - `buildLogProgressHtml(plan, report) → string | null` — автономный HTML без внешних ресурсов/скриптов,
    `data-print="log-progress"`, шапка (mode/weeks/planId), сводка план vs факт, таблицы недель/лифтов/сессий,
    `warnings`/`note` (оговорка Эпли), весь динамический текст через `escHtml`; `null` при пустом журнале/нет плана.
  - Обёртки `exportLogProgressCsv(plan, report)` → `saveCsvApk('strength_<mode>_<weeks>w_plan_vs_fact.csv', csv)`;
    `printLogProgressHtml(plan, report, fallbackText?)` → `printHtmlApk(html, '…plan_vs_fact.html', fallbackText ??
    formatLogProgressText(report))`; не бросают, честный `boolean`, имя санитизировано (`mode` только `[a-z0-9_-]`,
    `weeks` целое), при пустом журнале — `false` без вызова apk-share. APK-safe: без `navigator.clipboard`,
    `a.download`, `URL.createObjectURL`.
- `StrengthLogProgressCard.tsx`: кнопки `log-progress-csv` («⤓ CSV план vs факт») и `log-progress-print`
  («⎙ Печать/PDF план vs факт») — `type="button"`, `minHeight: 44`, `aria-label`, `disabled` при пустом журнале +
  `title="Журнал пуст — нет факта для отчёта"`; статус `log-progress-export-status` (`data-export-ok="ok|fail"`,
  `role="status"`, `aria-live="polite"`) с честными текстами; гонки — `exportSeqRef`; существующие кнопки/`lazyBody`/
  `copyStatus` не тронуты.

### 1.5. Раннер: прошлые значения и пропущенные плановые сеты (WS-E)

- Новый чистый `strength-sport-runner-history.engine.ts` (без Date.now/random/DOM, вход не мутирует; без циклов
  импортов: `aggregates ← plan-history ← runner-history`):
  - `historyLogsForPlan(plan, logs)` — `canonicalPlanLogs` (planId + канонический дедуп);
  - `isSessionBefore(a, b)` — строго раньше (`week < effWeek || (week === effWeek && day < effDay)`);
  - `lastActualForSlot(history, { exerciseId, setIndex })` — последняя по конечному `ts` (тай-брейк — порядок)
    УСПЕШНАЯ запись (`made === true`, конечные `actualWeightKg >= 0`, `actualReps > 0`; промахи не подставляются) →
    `{ weightKg, reps, rpe, week, day, setIndex } | null`;
  - `previousValuesForExercise(plan, logs, { week, day, exerciseId, setCount })` — слоты из строго более ранних сессий;
  - `plannedSlotsForSession(plan, { week, day })` — `plannedSetsForExerciseSS` (workSets.length, иначе целое sets;
    `workSets: [] → 0`), warmupSets не входят, дубли `exerciseId` → `ambiguous: true`;
  - `missingPlannedSlots(plan, logs, { week, day })` — `{ total, logged, missing, ambiguousSlots, warnings }`,
    `total === logged + missing.length`, у missing есть `previous`; дубли — в `ambiguousSlots` + warnings.
- `strength-sport-session-runner.engine.ts`: приватная `plannedSetsForExercise` удалена, `sessionPlannedSets` на
  `plannedSetsForExerciseSS` (единая политика); `suggestNextWeight(..., planId?, currentSession?)` — обратносовместимый
  опциональный фильтр «не позже текущей сессии».
- `StrengthSessionRunner.tsx`: `planLogs` (канонические логи плана), `suggestNextWeight` с историей прошлых недель;
  кнопка `fill-previous-ex` («↺ Прошлые значения», в шапке упражнения) заполняет ТОЛЬКО пустые черновики (занятые не
  трогает; в журнал ничего не пишет), disabled + `title` «Нет прошлых записей по этому упражнению» / при дубле id;
  статус `runner-history-status role="status"` («Подставлено из нед N · дн M: 80×3, …»), сброс при смене плана/сессии;
  блок `missing-sets` (при `total > 0`): сводка `missing-count role="status"` («В журнале отмечено M из N плановых
  сетов · не отмечено K»), строки `missing-set-row` с `fill-previous-set` («↺ Прошлое») и `mark-missed-set`
  («✕ Промах» — через существующий путь `recordSet(..., 'miss')`: реальная запись `made:false`, квота, undo), дубли
  id исключены из слотов + предупреждение; все кнопки `type="button"`, ≥44px, `aria-label`; существующие `data-ss`
  (`made-btn`/`miss-btn`/`set-row`/`next-weight`/`runner-undo`/`copy-report`/`close-runner`) и undo/pending не сломаны.

### 1.6. Derived/finalize/боль и прочие фиксы аудита (WS-F + лид)

- `strength-sport-derived.engine.ts`: при `next === null` проекционные `mockMeet`/`strongmanMock` (без `week`) →
  `null`, очищаются `mockMeetWarnings` и собственные rationale-строки (по префиксам; чужие строки целы); при
  `forecastPeak === null` очищается stale `forecast`; при обнулённых рывке/толчке очищается stale `wlMeetPlan`;
  `Array.isArray(plan.rationale)` во всех обращениях; при совпадении проекции объект не пересоздаётся.
  `strength-sport-ss-cycle-to-plan.engine.ts`: `mockMeetWarnings` = только фактические warnings нового `mockMeet`
  (старые не залипают).
- `strength-sport-finalize.engine.ts`: `hasDumbbellEquip` (пустой/undefined equipment, `dumbbell`/`db`/`dumbbells`, либо
  спецснаряды через `hasSpecEquip`) — в строгом barbell-only `hammer_curl` (12 кг) не инжектится, accessory под него
  не режется, честный warning «prehab hammer curl пропущен: нет гантелей…»; текст успешной инъекции исправлен на
  «2×12» (было «3×12» при 2 сетах); QL/cond/grip-prehab гейты волны 17 сохранены.
- `StrengthPainAdvisoryCard.tsx`: `patch`/`patchFlag` сбрасывают `saveStatus` (не «Отметка сохранена» после правки/
  сброса/0-кнопок/pointer/keydown), `saveMark` статус выставляет как раньше; формат `SS_PAIN_LOG_KEY`, `pain-reset-note`,
  событие `he-ss-pain-updated` только после успешного save — без изменений.
- `StrengthSportPlanView.tsx`: `savedPainSafetySS` переиспользует `evaluateReturnCriteriaSS`/`scaleUpGateSS` из
  `strength-sport-safety-advisory.engine.ts` — учитываются `morningStiffness`/`plyoTolerated` (критерии возврата
  заблокированы → `stop`), red-боль/hard red flags → `stop`, yellow/зелёная без утра/мягкий флаг → `caution`;
  `safetyBlockerKey` строится из `id + text` safety-элементов (смена причины внутри того же `id` требует нового
  подтверждения); `safetyOverride` сбрасывается после успешных `pm-calibration-apply`/`replan-run` и при `plan.id`.

### 1.7. Ревью-раунд (P2/P3 закрыты)

- **P2 — длина плана после reload/гидратации:** `duplicateWeekInPlan` синхронизирует `inputSnapshot.weeks` с
  `weeksData.length` (только если `inputSnapshot` — объект, через `cloneValue`, вход не мутируется);
  `StrengthSportConstructor.applyPlanSnapshot` отдаёт приоритет валидному конечному `planObj.weeks >= 2` над
  `s.weeks`/`fallback.weeks` — после reload/загрузки из библиотеки слайдер мастера сохраняет дублированную длину
  (5 при 4+дубль). Обновлён контрактный тест `inputSnapshot.weeks` + кейс reload/гидратации.
- **P2 — предупреждение о журнале при сдвиге недель:** в `StrengthSportPlanView.duplicateWeek` при наличии канонических
  логов плана (`canonicalPlanLogs(plan, sessionLogs)`) с `Number(l.week) > week` к тосту добавляется
  «⚠ В журнале есть записи для недель > N — их номера не сдвинуты: проверьте прогресс или не дублируйте прожитые
  недели.» (4000 мс); без таких логов предупреждения нет (логи исходной недели/чужого `planId` не считаются).
- **P2 — каталог ложно блокировал `farmers_walk_heavy`:** `assessExerciseAvailabilitySS` не требует `specialty` для
  канонического fallback-переноски (семантика `pool.equipmentAllows`: `hasOther || id === 'farmers_walk_heavy'`), поэтому
  в стронг-плане с `['barbell']`/`['dumbbell']` опция `available:true` и `addExerciseToSession` проходит без ошибок
  валидатора; `yoke_walk` без спецснарядов по-прежнему `available:false`; ТА-план — без изменений.
- **P3 — статус печати при fallback-копировании:** `printLogProgressHtml` возвращает `{ ok, outcome: 'printed' |
  'copied' | 'failed' }` (`saved` → `printed`, `copied`/fallback `shared` → `copied`, `failed`/исключение/пустой журнал →
  `ok:false, failed`); `StrengthLogProgressCard` различает исход: `copied` → «Печать не открыта — отчёт скопирован в
  буфер» (`data-export-ok="ok"`, не ошибка), `printed` → «Печать открыта», `failed` → «Не удалось открыть печать».
- Тесты ревью-раунда: обновлены/добавлены кейсы в `ss-wave18-plan-duplicate-ctx`, `ss-wave18-log-export`,
  `ss-wave18-planview-duplicate`, `ss-wave18-log-export-ui` (8 целевых файлов — 124/124; engine-сьют 190/2658, UI-сьют
  92/819).

### 1.8. Тесты, CI, e2e, документация

- Новых тест-файлов волны 18 — 10 (`ss-wave18-*.test.ts(x)`: 5 движковых + 5 UI); CI-шаг «Run TA/Strong planner
  regression tests» расширен с 83 до **93** файлов; `e2e/ta-planner-smoke.mjs` дополнен: `duplicate-week`/
  `duplicate-day`/`copy-exercise` в списке селекторов плана; на пустом журнале `log-progress-csv`/`log-progress-print`
  присутствуют и честно `disabled`.
- Итог зоны: движковых модулей **176** (+2: log-export, runner-history), engine-тестов **190**, UI-файлов **34**
  (29 `.tsx` + 5 `.ts`), UI-тестов **92**; полный прогон зоны — см. §2.
- Осознанно обновлены существующие тесты: `ss-wave17-pain-technique-ui` (план tempo vs guidance), `ss-wave16-technique-depth`,
  `ss-wave17-technique-format`, `ta-technique-search-ui-2026-12` (динамическое «99»),
  `ss-wave17-engine-fixes` (погасание проекции при нулевых ПМ), `ta-session-runner` (`plannedSets` политика),
  `ss-wave17-planview-safety-edit` (snatch primary/disabled-дубль), `ss-wiring` (occurrence в `onMoveEx`).

## 2. Проверки (финальный снапшот волны 18)

- `npm run test:ta` — **282 файла / 3477 тестов passed**, exit 0 (после всех фиксов ревью-раунда).
- `npm run type-check` — **exit 0**, `ERR_LINES=0`.
- `npm run verify:apk-design` — `[check-apk-markers] OK: all APK design markers in place.`
- `node scripts/check-apk-workflow.mjs` — `[check-apk-workflow] OK: гейты по env, пути keystore совпадают с gradle.`
- `node e2e/ta-planner-smoke.mjs` (vite dev) — `OK (vite dev): TA plan flow ... passed, 0 page/React errors.`, exit 0.
- Prettier по 40 файлам зоны и доков (35 `.ts/.tsx/.mjs/.yml` + 5 доков) — `All matched files use Prettier code style!`;
  `git diff --check` по зоне и докам — 0.
- Независимый `reviewer` (повторный запуск после лимита провайдера): P1 нет; 3 P2 + 1 P3 (гидратация `inputSnapshot.weeks`/
  приоритет `plan.weeks`; предупреждение о журнале при сдвиге недель; ложно блокируемый `farmers_walk_heavy`; статус печати
  при `copied`) — все закрыты ревью-раундом (§1.7). Независимый `verifier`: **PASS по существу** — зона 40 файлов
  (35 кода/конфига + 5 доков) соблюдена, решающие гейты воспроизведены (`test:ta` лог 282/3477/EXIT 0, `type-check` exit 0,
  APK/workflow/e2e OK, Prettier 40 clean, `git diff --check` 0), независимый прогон 10 новых `ss-wave18-*` — **129/129 passed**,
  счётчики 176/190/34/92 и CI 93 сходятся с доками; единственное замечание — незаполненная строка-заглушка в §2
  (закрыта этой правкой).

## 3. Осталось / осознанные ограничения

- Вне объёма волны 18 (осознанно, как и ранее): i18n (RU-only как BB-Auto); официальные данные федераций/Robi/BVDG/
  рекорды — «нет данных»; CV/облако-коучинг/LLM; `skipped`-флаг для персистентной пометки пропусков (сейчас
  «✕ Промах» пишет реальный `made:false`, пропущенный слот навсегда закрывается промахом); reorder дней/недель
  drag&drop; повтор упражнения «из другого дня» отдельной кнопкой (есть копирование в выбранную сессию).
- `duplicateWeekInPlan`/`duplicateDayInPlan`: дата копии дня остаётся исходной (warning), даты копии недели и сдвинутых
  недель +7 дней только для валидных ISO; `startDate`/`competitionDate` не меняются; копия последней/deload/taper
  недели и длина >16 — предупреждениями; записи журнала привязаны к номерам недель — при сдвиге недель логи для
  `week > source` формально «уедут» на следующую неделю (UI показывает предупреждение в тосте при наличии таких логов;
  прожитые недели не дублируйте); `inputSnapshot.weeks` синкается с длиной плана, при гидратации приоритет у
  `plan.weeks` (>=2); `rationale`-строки старой mock-недели при сдвиге номера могут остаться со старым номером (сами
  `mockMeetWeek`/`mockMeet.week`/`strongmanMock.week` корректны).
- `addExerciseToSession`: при мягких травмах — warning (жёсткие травмы/мобильность/исключения/оборудование/режим
  блокируются); параметры primary для oly/strong следуют builder, для остальных — аксессуар; `resolveStrengthSportWeight`
  для известного лифта с реальным ПМ может вернуть 0 → warning «ПМ не задан» (формулировка общая).
- Панель замены упражнения на дублях `exerciseId` использует `replaceKey = week:day:id#occ` (как `removeKey`/`copyKey`);
  `collectPlanExercises` в карточке техники по-прежнему берёт первое вхождение id для tempo.
- Экспорт «план vs факт»: CSV/HTML содержат сырой `sessionTag` (русская подпись — забота UI-карточки/`SESSION_TAG_RU`);
  в печатном HTML намеренно нет `<script>`; `buildLogProgressCsv`/`Html` возвращают `null` при пустом журнале (кнопки
  disabled); печать на web идёт через `printHtmlApk`, исход различается в статусе (`printed` / `copied` — «Печать не
  открыта — отчёт скопирован в буфер» / `failed`); исход `shared` из fallback трактуется как `copied`.
- Раннер: `suggestNextWeight` в движке по-прежнему смотрит последнюю запись упражнения по `ts` (в UI ограничено
  «не позже текущей сессии»); для вырожденных legacy-планов с `workSets: []` и `sets > 0` `plannedSetsForExerciseSS`
  даёт 0 (UI-рендерер рисует `sets` слотов — блок `missing-sets` для них пуст); дубли `exerciseId` в сессии полностью
  исключены из `missing-sets`/`fill-previous-ex` (предупреждение в карточке упражнения); кнопка «Прошлые значения»
  не перезаписывает слот, если в черновике уже задано любое поле.
- Проекционная mock-карточка после фактического `= null` не «воскресает» при повторном вводе ПМ без предварительного
  обнуления (у проекции нет поля-якоря вроде `mockMeetWeek`; явная mock-неделя восстанавливается как раньше); при
  новом ПМ до обнуления проекция пересчитывается.
- Калибровка ПМ/закрытый цикл — advisory; `safety.caution` консервативно блокирует; MeetDay reload не вычитает
  простой; ACWR `null` при <7 активных днях; e2e только vite dev; предсуществующие 5 BB source-guard падений на
  неизменённых файлах HEAD — не наша зона.
- Волна 18 закоммичена — `08c51b990` (40 файлов, +8748/−286; пуш не выполнялся). Полный перечень оставшихся доработок и
  багов — `docs/TA-PLANNER-BACKLOG-2026-12.md`.
