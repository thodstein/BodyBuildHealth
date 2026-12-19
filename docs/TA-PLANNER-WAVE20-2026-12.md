# Планировщик ТА/стронга — волна 20: модель лога v3 (`skipped` + `occurrence`), полный экспорт/импорт истории, UI-интеракции (2026-12-19)

> Цель: после волны 19 (`docs/TA-PLANNER-WAVE19-2026-12.md`) закрыть вторую группу backlog
> (`docs/TA-PLANNER-BACKLOG-2026-12.md`): B-3 (персистентный `skipped`-флаг пропусков по всем движкам + UI),
> B-4 (`occurrence` дублей `exerciseId` в слотах журнала), F-4 (полный экспорт истории CSV + JSON-бэкап и импорт JSON),
> B-17 (группировка/фильтр `copy-exercise-panel`), F-12 (выбор источника «из другой сессии»), B-25 (replan-статус по
> факту журнала), реакция PlanView на импорт журнала (`he-ss-session-log-updated`/`storage`/`focus`).
> Источники: существующие движки/справочники репозитория; новых медчисел/внешних фактов не добавлялось.
> Коммит/пуш не выполнялись (по отдельной просьбе).

## 1. Что сделано

### 1.1. WS W20-A — модель лога v3: `skipped` и `occurrence` (B-3, B-4)

- `strength-sport-session-runner.engine.ts`: `SSessionSetLog.skipped?/occurrence?`; `makeSkippedSetLog`; режимы
  `skipped`/`occurrence` в `makeSetLog`; слот-ключ/`id` с `#occ` при `occurrence > 0`; `suggestNextWeight(..., occurrence?)`
  (без skipped/чужого occurrence); `sessionSummary`/`cycleReport`/`cyclePrEvents`/`prevWeekMaxE1rmMap`/`sessionLogAnalytics`/
  `plannedPctForLogEntry`/форматтеры: skipped закрывает слот (`loggedSets`/`completionPct`), но исключён из попыток/made/
  makePct/тоннажа/e1RM/PR/advisory; `skippedSets` аддитивно; дубли по occurrence не смешиваются.
- `strength-sport-plan-history.engine.ts`: `normalizeLogOccurrence`/`isSkippedLog`, ключ слота `...#occ` (только occ>0),
  `canonicalPlanLogs`: ранг «не-skipped > skipped» (среди не-skipped как раньше: валидная нагрузка > ts > позиция;
  skipped vs skipped — ts > позиция); `buildWeekProgress`: `skippedSets`, `doneSets`/`donePct` включают skipped,
  `madePct` = made/(done−skipped), тоннаж без skipped.
- `strength-sport-runner-history.engine.ts`: occurrence в слотах/missing; skipped закрывает слот (`total === logged +
  missing.length`), но не past values; `lastActualForSlot`/`previousValuesForExercise` матчат occurrence (0/undefined ↔
  legacy/0) и игнорируют skipped; дубли больше не `ambiguous` (поля сохранены для совместимости: `ambiguous:false`,
  `ambiguousSlots:[]`, `warnings:[]`).
- `strength-sport-log-progress.engine.ts`: skipped исключён из `attempts/made/e1RM/вес/тоннаж/adherence`; добавлены
  `skipped` у лифтов/недель и `skippedSets` у totals/sessions/недель; `hasLogs = attempts>0 || skippedSets>0`; `madePct`
  по попыткам; `formatLogProgressText` дописывает «пропущено N» только при skipped>0.
- `strength-sport-replan.engine.ts`: skipped исключён из прожитых недель и факта e1RM; `strength-sport-pm-calibration.engine.ts`:
  skipped не кандидат/basis; `strength-sport-closed-loop.engine.ts`: `noLogs` учитывает `skippedSets`, advisories по
  skipped не срабатывают.
- `StrengthSessionRunner.tsx`: кнопка `skip-missed-set` («⏭ Пропустить», ≥44px, `aria-label`) в `missing-sets` через общий
  путь `recordSet(..., 'skip')` (квота/pending/undo/`onLogChange`); `occurrence` вычисляется по `exIdx` и передаётся в
  `makeSetLog`/`makeSkippedSetLog`/`upsert`/`latestLogForSet`/`loggedIdx`/`missingInfo`/`prevValues`/`suggestNextWeight`;
  статус `skipped` в сетке; снято исключение дублей (`fill-previous-ex` и missing работают по occurrence);
  сводка/цикл/аналитика показывают «пропущено N» при >0; аналитика не пустая при skipped-only.
- **Политика (для доков/backlog):**
  * skipped: `skipped:true`, `actualWeightKg:0`, `actualReps:0`, `missedReps:0`, `made:false`, цель из плана, валидные
    id/planId/week/day/exerciseId/setIndex/ts; закрывает плановый слот (не `missing`, входит в `loggedSets`/`doneSets`/
    `completionPct`/`donePct`), но не попытка: вне `attempts`/`made`/`makePct`/`missedSets`/`missedReps`/тоннажа/объёма/
    e1RM/PR/advisory/факта replan/калибровки/closed-loop/«след. вес»/прошлых значений; `madePct = made / (закрытые −
    skipped)`; в canonical реальная запись слота всегда побеждает skipped (даже с большим ts), skipped vs skipped —
    ts > позиция; upsert/append: skipped и реальная запись одного слота заменяют друг друга.
  * occurrence: 0-based вхождение `exerciseId` в порядке упражнений сессии (счётчик растёт и для упражнений с 0 сетов);
    0/undefined не пишется, ключ слота/id без суффикса (legacy = первое вхождение, миграция не нужна), при >0 ключ слота
    `...#occ`, id `exerciseId#occ`; `canonicalPlanLogs`/upsert/append/missing/previous/lastActual/suggestNextWeight/
    plannedPct матчат occurrence строго; дубли считаются отдельными слотами (`plannedSets` — сумма карточек), canonical
    сохраняет обе записи occ 0 и occ 1.
  * Новые поля отчёта (аддитивно): `SessionSummary.skippedSets`, `CycleWeekReport/CycleReport.skippedSets`,
    `SessionLogAnalytics.skippedSets`, `SSWeekProgress.skippedSets`, `LogProgressTotals.skippedSets`,
    `LogProgress.sessions[].skippedSets`, `LogLiftProgress.skipped`, `LogLiftWeekProgress.skipped`,
    `PlannedSessionSlot/MissingPlannedSlot.occurrence`.
- Тесты: `ss-wave20-log-model.test.ts` (25), `ss-wave20-runner-log-model.test.tsx` (6); осознанно обновлены
  `ss-wave18-runner-history.test.ts`, `ss-wave18-runner-history-ui.test.tsx`, `ta-log-progress-2026-12.test.ts`,
  `ta-plan-history-2026-12.test.ts`, `ss-wave16-audit-misc.test.ts` (аддитивные поля).
- **Фикс лида при интеграции:** `strength-sport-plan-intensity.engine.ts` — `buildPlanIntensityFact` пропускает
  `isSkippedLog(entry)` (skipped не попытка, согласовано с `sessionLogAnalytics.byBand`); `ss-wave19-replan-cloud`
  guard — `he_ss_session_log_backup` добавлен в `SS_CLOUD_SYNC_EXCLUDED_KEYS` (маркер kind JSON-бэкапа журнала, не
  storage-ключ; литерал из `strength-sport-log-io.engine.ts`).

### 1.2. WS W20-B — полный экспорт/импорт истории журнала (F-4)

- Новый чистый `strength-sport-log-io.engine.ts`:
  - `buildSessionLogCsv(logs)` — `;`/`\n`, экранирование `escCsv` (формулы/кавычки/`\r`/`\n`), `made`/`skipped` → `1/0`,
    русская подпись `sessionTagRu` с fallback, колонки `SESSION_LOG_CSV_COLUMNS`: `id;planId;date;week;day;sessionTag;
    exerciseId;exerciseName;setIndex;targetWeightKg;targetReps;actualWeightKg;actualReps;missedReps;made;rpe;note;ts;
    skipped;occurrence`, порядок `date→week→day→exerciseId→setIndex→occurrence→ts→id→planId`, пустой журнал → `''`,
    вход не мутируется.
  - `buildSessionLogBackupJson(logs)` — `{ version: 1, kind: 'he_ss_session_log_backup', exportedCount, logs }`, 2 пробела,
    без часов/random, записи копируются как есть (вкл. `skipped`/`occurrence`), пустой → `''`, >5000 экспортируются все.
  - `parseSessionLogImportJson(text)` — конверт или массив; строгая валидация (week 1…1000, day 1…100, setIndex 0…1000,
    конечные ≥0 веса/целые повторы, строки, `made` boolean или производный `!(skipped===true) && actualReps>=targetReps`,
    `ts` отсутствует → 0, `rpe` 0<rpe≤10 иначе снять, `note` ≤500 с обрезкой, `id` отсутствует → детерминированный
    `planId|date|wN|dM|ex|sK` как в `makeSetLog`, опциональные `skipped`/`occurrence` только валидного типа); невалидные
    записи → русские warnings с номером; пустой/битый JSON/структура/нет валидных → `ok:false, error`.
  - `mergeSessionLogImport(current, incoming)` — upsert по слоту (политика раннера + `occurrence` по умолчанию 0),
    идентичная запись → `skipped` (идемпотентность), лимит `SESSION_LOG_CAP = 5000` с честным warning (`сохранены
    последние 5000, отброшено старых — N`), вход не мутируется.
  - `importSessionLogJson(text, { save?, current? })` — parse+merge+`saveSessionLog` (default save), возвращает
    `{ ok, logs, added, updated, skipped, invalid, warnings, saved, error? }`; ошибка сохранения → `ok:false`, журнал не тронут.
  - Обёртки выдачи: `exportSessionLogCsv(logs)` → `saveCsvApk('strength_session_log_history.csv', csv)`;
    `exportSessionLogJson(logs)` → `saveTextFileApk('strength_session_log_backup.json', json, 'application/json;charset=utf-8')`;
    пустой → `false` без вызова, failed/reject → `false`.
- `StrengthLogProgressCard.tsx`: секция `data-ss="log-progress-history"` — кнопки `log-progress-history-csv` («⤓ Вся
  история CSV»), `log-progress-history-json` («⤓ Бэкап журнала JSON») (disabled + `title="Журнал пуст — нечего
  экспортировать"` при пустом `loadSessionLog()`, данные — весь журнал из `loadSessionLog()`, не только `logs` prop),
  `log-progress-import-open` (`aria-expanded`); inline-панель `log-progress-import-panel` с
  `<textarea data-ss="log-progress-import-text">`, `log-progress-import-apply`/`log-progress-import-cancel`; отдельный
  `log-progress-history-status` (`role=status aria-live=polite`, `data-history-ok`, тексты «CSV истории сохранён»/
  «Бэкап сохранён»/«Не удалось сохранить…»/`Импортировано N запись/записи/записей (обновлено M, пропущено K)` через
  `ruCount`, warnings-блок `log-progress-history-warnings`); после успеха — очистка/закрытие панели, `setTick`,
  `window.dispatchEvent(new Event('he-ss-session-log-updated'))`; при ошибке текст остаётся; существующие `data-ss`/
  статусы/`lazyBody`/`exportSeqRef`/`copySeqRef` и правки волны 19 сохранены.
- Тесты: `ss-wave20-log-io.test.ts` (25), `ss-wave20-log-io-ui.test.tsx` (10).

### 1.3. WS W20-C — PlanView/Constructor: панель копирования, replan-факт, импорт журнала (B-17, F-12, B-25)

- `StrengthSportPlanView.tsx`:
  - B-17: цели/источники `copy-exercise-panel` сгруппированы по неделям (`copy-exercise-week`, «Нед W · фаза»),
    фильтр `copy-exercise-filter` (нед/день/тег, RU/EN) с flex-wrap-чипами, `copy-exercise-empty`, счётчик «Показано
    N из M» при фильтре и подсказка при >12 сессий; сброс фильтра при закрытии/копировании/`plan.id`.
  - F-12: переключатель `copy-exercise-source-open` (`aria-expanded`) → список сессий-источников
    (`copy-exercise-source-session`, исключена текущая) → чипы упражнений (`copy-exercise-source`, схема + «дубль N» по
    occurrence) → цели с шапкой «Выбрано: … → цель», общий `runCopyExercise`, кнопки «К списку сессий»/«Сбросить
    источник», сброс выбора при закрытии/`plan.id`, undo/статус как раньше.
  - B-25: `planLogsFactSig` (канонические логи плана: число записей + max ts + хэш состава), `factSig` хранится в
    `replanInfo`; при изменении факта статус рендерится как warn «Факт журнала изменился после пересборки — можно
    пересобрать остаток ещё раз.» (`data-stale="true"`), старые warnings скрываются, кнопка остаётся доступной; ручные
    правки/undo/redo/внешнее изменение по-прежнему вызывают `clearReplanInfo`.
  - Подписка на `he-ss-session-log-updated`, `storage` (`key === SESSION_LOG_KEY`) и `focus` перечитывает журнал
    (`logTick`) и дергает `onLogChange` (обновление CoachCard), cleanup снимает слушатели.
- Тесты: `ss-wave20-planview-interactions.test.tsx` (8); прогон 11 затронутых файлов — 149/149, 4 файла — 58/58.

### 1.4. Проверки волны 20

- Воркеры: W20-A 141/141 целевых + engine-сьют (194 passed, 1 fail — guard B-26 из-за `he_ss_session_log_backup` от
  W20-B, закрыт лидом) + UI-сьют 97 файлов / 859; W20-B 86/86 + 37/37 + 11/11; W20-C 8/8 + 149/149 + 58/58; APK-маркеры OK;
  Prettier clean.
- После интеграционных фиксов лида (guard-ключ + `buildPlanIntensityFact` skip): `type-check` — **exit 0**, 0 ошибок
  (лог `wave20-tsc.log`); целевой прогон 7 файлов (guard, `ss-wave20-*`, `ta-plan-intensity-2026-12`) — 95/95.
- Полный интеграционный прогон и финальные числа — в `TA-PLANNER-WAVE21-2026-12.md`.
