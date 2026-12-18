# Планировщик ТА/стронга — волна 14: единая политика журнала, целостность каталога, умные замены, пересборка остатка (2026-12-19)

> Цель: закрыть остаточные ограничения волны 13 и ключевые пробелы паритета с BB-Auto, найденные
> read-only разведкой (`explore`): единая политика дедупа журнала, полнота `convertPlanWeights`/облачной
> синхронизации, честные `ta-mvt`/`bombProof`, plan-level баннер засеянных демо-ПМ, целостность общего
> каталога упражнений, умные альтернативы замены, пересборка остатка плана по факту журнала и вывод
> валидации плана в UI.
>
> Источники: существующие движки/константы/данные репозитория; интернет-сверка терминологии —
> Wikipedia «Snatch (weightlifting)», «Clean and jerk», «Squat (exercise)» (доступ 2026-12-19; описания
> движений/вариантов, без новых медицинских чисел/PMID); `web_search`/поисковые движки в среде
> отдавали пустую выдачу/таймауты (Catalyst Athletics — timeout, `iwf.sport` — 403 ранее), поэтому
> новых медицинских фактов/коэффициентов не вводилось; все числовые правила — существующие константы
> движков либо явно помеченные эвристики приложения.

## 1. Что сделано

### 1.1. Единая политика дедупликации журнала (WS-A)

- `strength-sport-plan-history.engine.ts`: экспортирован `canonicalPlanLogs<T>(plan, logs)` — фильтр по
  `planId` (при наличии id плана), отброс не-объектов/массивов, дедуп по `sessionLogUniqueKey`
  (`planId|week|day|exerciseId|setIndex` или `id`), приоритет записи с валидной нагрузкой (finite
  `actualWeightKg` и `actualReps`), затем большего конечного `ts`, затем более поздней позиции; записи без
  ключа сохраняются; порядок стабилен по позиции победителя; вход не мутируется.
- На канонические логи переведены: `uniquePlanLogsByWeek` и `buildWeekProgress`
  (`strength-sport-plan-history.engine.ts`), `sessionSummary` (включая `prevBest` для PR), `cycleReport`
  (недели и `weeks[].prs` = число уникальных PR-событий упражнений недели), `cyclePrEvents` (одно событие
  на `(week, exerciseId)` с лучшим e1RM и детерминированным tie-break), `buildSessionReportText`,
  `sessionLogAnalytics` (все метрики/7д-окна), `strength-sport-log-progress.engine.ts` и
  `buildPlanIntensityFact` (`strength-sport-plan-intensity.engine.ts`). Счётчики «аналитики»/недель/PR
  согласованы между карточками и отчётами; дубли слота больше не завышают объём/попытки/PR.
- Тест политики и сквозных сценариев — `ss-wave14-unified-log-policy.test.ts`; кейсы дублей добавлены в
  `ta-plan-intensity-2026-12.test.ts`; один старый тест `ta-log-progress-2026-12.test.ts` осознанно
  обновлён под одно PR-событие на упражнение/неделю.

### 1.2. Полнота IO/облака/ICS/MVT/стратегии старта (WS-B)

- `convertPlanWeights` (`strength-sport-plan-io.engine.ts`) конвертирует все кг-поля плана/снапшота:
  `weeksData[].totalTonnage`, `workMax`, `workSets/warmupSets/weight`, `inputSnapshot.bodyweight/leanMass/
  workMax/wlCategoryKg/entryTotalKg/weightCutKg/weightCutProtocolSS/weightCutProtocol`, `contest` (веса ивентов и
  `ladderWeights`), `wlMeetPlan`, `forecast.projectedMax/totalRange`, `mockMeet`, `strongmanMock`,
  план-уровневый `weightCutProtocol`; строки/проценты не трогаются, вход не мутируется, roundtrip
  kg→lb→kg и `exportPlanJson('lb') → importPlanJson` без двойной конвертации покрыты тестом.
- `SS_CLOUD_SYNC_KEYS` (`strength-sport-storage.ts`) — экспортируемый полный список ключей данных ТА/стронга
  (план/библиотека, годовой план/overlay `he_ta_annual_sync_v1`/`he_sm_annual_sync_v1`, чек-ины, логи,
  попытки, напоминания, сезон, история OHS/фаз/прогресса/тяги/хвата, LVP-калибровка, split-jerk история,
  черновики/состояния мастера, хабы `he_wl_diagnostics_hub_v1`/`he_strongman_diagnostics_hub_v1`,
  SM-коррекции, `he_last_strength_program` и др.); `syncStrengthSportToCloud` передаёт его в `touchKvKeys`;
  чисто sync-meta ключи (`he_strength_annual_sync_v1`, `he_strength_sport_migrated_v3`) не включены.
- `strength-sport-ta-ics.engine.ts` и `strength-sport-sm-ics.engine.ts`: валидация `startDate` переведена
  на строгий `isIsoDate` (несуществующие даты `2026-02-31` отклоняются → `now`); в SM-ICS fallback номера
  недели для невалидного `week` — индекс (как в TA-ICS), недели не слипаются в один понедельник.
- `strength-sport-ta-mvt.engine.ts`: `IndividualMVT.mvt: number | null` — в invalid-ветке `null` вместо
  `NaN`; `shrinkMVT`/`predict1RMFromProfile` совместимы (guard на `null`).
- `strength-sport-ta-meet-strategy.engine.ts`: `bombProof` больше не вырожден — `true` только при обоих
  заданных ПМ, обоих опенерах >0 и опенере ≤ ПМ (баланс 92%); иначе `false` и note с причиной по лифту.

### 1.3. UI: происхождение демо-ПМ и копирование целых отчётов (WS-C)

- `StrengthSportPlanView.tsx`: неблокирующий `data-ss="demo-workmax-banner"` — ключи ПМ, совпадающие с
  засеянным демо-набором и не входящие в `inputSnapshot.userWorkMaxKeys`, с фильтром по режиму
  (weightlifting/strongman/hybrid) и без дублирования placeholder-баннера. Теперь засеянные демо-ПМ
  видны и на уровне плана, а не только в «Готовности к сборке».
- Подключены неиспользуемые ранее форматтеры: `formatSessionAnalyticsText` (кнопка
  `data-ss="log-progress-copy-analytics"` в `StrengthLogProgressCard`), `methodologyGuideAsText` (кнопка
  `data-ss="methodology-guide-copy-all"` в `StrengthMethodologyGuideCard`), `smCuePackConditioningAsText`
  (кнопка `data-ss="sm-cue-pack-copy-conditioning"` в `StrengthSmCuePackCard`) — честные статусы
  копирования в существующих/единых live-region, без hostile-API, тапы ≥44px, `type="button"`.
- Тесты — `ss-wave14-planview-demo-copy.test.tsx` (11 тестов).

### 1.4. Целостность каталога упражнений (WS-D, P1-1)

- `src/core/exercise-catalog-ta-supplement.ts` стал чистым модулем данных (мёртвый `require`-сайд-эффект
  удалён): `TA_CATALOG_SUPPLEMENT` (58 записей; удалены 3 мёртвых дубля id `muscle_snatch`/`jerk_dip`/
  `clean_pull`, `overhead_squat_v2` оставлен — нужен после дедупа имён в основном каталоге; техника
  добавлена всем 38 записям без неё) и новый `SS_CATALOG_SUPPLEMENT` (27 недостающих SS-id).
- `src/core/exercise-catalog.ts` — минимальная правка (+24 строки): статический импорт дополнений; они
  подключены в отдельный `EXERCISE_CATALOG_FULL` (576 основных + 58 TA + 27 SS = **661 запись, 0 дублей
  id/имён**) и `getExerciseByIdFull`; основной `EXERCISE_CATALOG` (576, для BB-Auto-генератора и его
  source-guard'ов) НЕ изменяется — иначе BB-планы начинали выбирать ТА/стронг-аксессуары без lab-записи
  (регрессия `bb-instructions-source.test.ts`). SS-движки (`strength-sport-pool/load-model/ss-cycle-to-plan`)
  используют `getExerciseByIdFull`; Exercise Lab (`ExerciseLabCatalog.tsx`) — `EXERCISE_CATALOG_FULL`;
  `getExerciseById` оставлен для BB/общих вызовов. `back_squat` переименован в «… (бэк-присед)», чтобы не
  совпасть с `squat`; `rope_climb` получил `equipment: 'bodyweight'` в согласовании с `loadModel`.
- `strength-sport-pool.engine.ts`: 12 why-only id (`good_morning`, `ohp_seated`, `db_shrug`, `hammer_curl`,
  `tricep_pushdown`, `rope_climb`, `ab_rollout`, `plank`, `plank_walkout`, `hanging_leg_raise`,
  `kettlebell_swing`, `box_jump`) добавлены в `SS_EX_META` (99 ключей); 14 техник добавлены в
  `SS_TECHNIQUE` (99/99); `getExerciseMeta` нормализует массивный `equipment`.
- `isBodyweightExerciseSS` теперь возвращает `true` для bodyweight-упражнений каталога (plank,
  plank_walkout, ab_rollout, hanging_leg_raise, box_jump, rope_climb и др.); Exercise Lab видит все id
  FULL-каталога.
- Гард-тест `ss-wave14-catalog-integrity.test.ts` расширен (полнота supplement, техника, уникальность,
  изоляция BB-каталога); `exercise-lab-catalog-groups.test.tsx` считает группы по `EXERCISE_CATALOG_FULL`.
  Правка NULL-бюджета в `bb-catalog-consistency.test.ts` откатана (не нужна без вливания в основной
  каталог). Пройдены каталог-чувствительные тесты BB/ARM, включая `bb-instructions-source.test.ts`.

### 1.5. Умные альтернативы замены (WS-E, P1-2)

- `strength-sport-exercise-replace.engine.ts`: `ExerciseAlternative` расширен `reason`/`priority`;
  `suggestExerciseAlternatives(ex, opts?)` учитывает `equipment`, `excludedExercises`, травмы
  (`exclude:true`/строки, консервативное сопоставление с тегами/группами + `gentleFactor`), bodyweight/
  `bodyweightCapability`, forbidden-пары паттернов, `max` (1..24); `isBodyweightExerciseSS` (каталог) имеет
  приоритет над hint-картой оборудования (`rope_climb` — bodyweight, не specialty); неизвестное оборудование
  не отбрасывается, а понижается с предупреждением; одноаргументный вызов обратно совместим.
- Добавлен `suggestExerciseAlternativesForPlan(plan, exercise, opts?)` — читает `inputSnapshot`
  (оборудование/травмы/исключения/bodyweight), вход не мутирует.
- Тесты — `ss-wave14-smart-alternatives.test.ts` (10 тестов); существующие `ta-cue-replace`/`ta-review-fixes`
  не менялись и проходят.

### 1.6. Пересборка остатка плана по факту журнала (WS-F, P1-3)

- Новый чистый движок `strength-sport-replan.engine.ts`: `replanRemainder(plan, logs, opts?)`.
  Прожитые недели (≤ `completedThroughWeek`, по умолчанию — максимум по валидным записям журнала плана)
  не изменяются (deep-equal); журнал берётся через каноническую политику `canonicalPlanLogs` (плюс
  позитивно-валидная канонизация факта: нулевой/NaN-вес не перебивает валидную запись); для упражнений,
  встречающихся и в факте, и в будущих неделях, коэффициент
  = фактический лучший e1RM / плановый лучший e1RM прожитых недель (кламп эвристики приложения
  0.85..1.15, ±0.005 — no-op); масштабируются `workSets[].weight`, `exercise.weight`, `warmupSets[].weight`
  с округлением до 2.5 кг; `pct` пересчитывается пропорционально только при `oldPct > 0`; изменённые
  недели пересчитываются `recomputeWeekTotals`; в `rationale` добавляется строка-итог/маркер (повторный
  вызов с той же `completedThroughWeek` — no-op). Вход не мутируется, детерминизм (без Date/random),
  `ok:false` + error при отсутствии валидного журнала/входа.
- Тесты — `ss-wave14-replan.test.ts` (14 тестов: ±10% факт, клампы ±40%, pct/warmup/bodyweight/no-fact,
  no-op, вывод недели по журналу, ошибки входа, неизменность входа; дубли слота — канонические/валидные
  записи не завышают коэффициент).

### 1.7. Интеграция в PlanView (WS-G)

- `StrengthSportPlanView.tsx`:
  - список замен использует `suggestExerciseAlternativesForPlan(plan, ex)`, показывает видимую причину
    (`reason`/`note`), `data-replace-priority`, пометку «сменит паттерн: old → new» и честную строку
    `data-ss="replace-empty"` при пустом списке;
  - блок `data-ss="plan-validation"` выводит `validateStrengthSportPlan(plan)` как «Проверка плана (при сборке)»
    (ошибки ⛔ / предупреждения ⚠, первые 6 + «ещё K») с пояснением `plan-validation-note`, что после ручных
    правок/замены/пересборки список может устареть — пересоберите план для полной проверки; старые дублирующие
    `InfoBanner` warnings убраны;
  - блок `data-ss="replan-remainder"` в «Сводке плана»: кнопка `replan-run` (disabled при `weeks < 2` или
    отсутствии логов плана), честные статусы/warnings, undo через `rememberBeforeEdit`/`commitWholePlan`,
    предупреждение при отказе сохранения, пояснение про эвристику и заморозку прожитых недель; статус последнего
    replan сбрасывается при undo/redo/ручной правке/замене/внешнем изменении плана (свой результат replan не сбрасывается).
- Тесты — `ss-wave14-planview-integration.test.tsx` (14 тестов: валидация/пояснение, replan+undo/сброс
  статуса после правок, замены с причинами, отказ сохранения); существующие UI-тесты PlanView зелёные.

### 1.8. Тесты, CI, документация

- Новых тест-файлов — 7; CI-шаг «Run TA/Strong planner regression tests» расширен с 51 до **58** файлов.
- Итог зоны: движковых модулей **168** (было 167; + `strength-sport-replan.engine.ts`), engine-тестов
  **170**, UI-файлов **33** (28 `.tsx` + 5 `.ts`), UI-тестов **77**; полный прогон зоны
  **247 файлов / 2984 тестов passed**.
- Каталог: `EXERCISE_CATALOG_FULL` 661 запись (0 дублей id/имён; основной `EXERCISE_CATALOG` 576 для
  BB-Auto не изменён).

## 2. Проверки (финальный снапшот волны 14)

- `npm run test:ta` (`vitest run src/engines/strength-sport src/ui/screens/strength-sport --pool=forks
  --poolOptions.forks.maxForks=1 --poolOptions.forks.minForks=1`) — **247 файлов / 2984 тестов passed**,
  exit 0.
- Финальный прогон после изоляции каталога (`EXERCISE_CATALOG_FULL`, основной `EXERCISE_CATALOG` для BB не
  изменён) и ревью-раунда: `npm run test:ta` — **247 файлов / 2984 теста passed**, exit 0; каталог-чувствительные
  (9 файлов / 103 теста, вкл. `bb-instructions-source.test.ts`) — passed.
- `npm run type-check` (`tsc --noEmit`, heap 4096) — **exit 0**, диагностик нет.
- `npm run verify:apk-design` — `[check-apk-markers] OK: all APK design markers in place.`
- `node scripts/check-apk-workflow.mjs` — `OK: гейты по env, пути keystore совпадают с gradle.`
- `node e2e/ta-planner-smoke.mjs` (vite dev) — OK, 0 page/React errors (см. отчёт волны).
- Каталог-чувствительные: `src/engines/bb/__tests__/bb-catalog-consistency.test.ts`,
  `bb-exercise-count-benchmark.test.ts`, `bb-exercise-instructions`, `bb-exercise-levels`,
  `bb-equipment-normalize`, `bb-focus-phase`, `bb-hub-catalog-limit.test.tsx` — passed;
  `src/engines/arm/__tests__/arm-content-methodology.test.ts` — 30/30 passed. Полный `vitest run src/engines/bb`
  (338 файлов; `--maxForks=2`, ~10.5 мин): **328 passed / 6 failed / 4 skipped**, тесты — **3819 passed /
  6 failed / 20 skipped**. Из 6 падений 1 (`bb-instructions-source.test.ts`: BB-планы выбирали ТА/стронг-аксессуар
  `overhead_hold` после вливания supplement в основной каталог) был вызван нашей правкой и закрыт изоляцией
  (`EXERCISE_CATALOG_FULL`; после фикса файл зелёный); 5 — предсуществующие source-guard'ы BB на неизменённых
  файлах (HEAD): `bb-auto-audit-2026-10-p0.test.ts` (однострочный гард в `bb-finalize.engine.ts` разбит
  Prettier), `bb-taper-pro3-e6/e8/e9/e12b.test.ts` (ожидания `visualAdjust: { visual: liveVisual`,
  `activePostShowCurve(prepP…`, `menstrualFlag: prepPlan…`, `data-bb="peak-prime"` в
  `bb-contest-prep-sections.tsx` не совпадают с текущим кодом).
- Prettier по изменённым `.ts/.tsx/.mjs/.yml` файлам зоны (33 файла движков/UI/CI + `ExerciseLabCatalog.tsx`
  и его тест; без legacy-формата `src/core/exercise-catalog*.ts`) — clean; `git diff --check` — 0. Два файла
  `src/core/exercise-catalog*.ts` сохранены в компактном исходном стиле ради минимального диффа (+24 строки
  в основном каталоге, supplement 100 строк), их `prettier --check` не проходил и до волны (pre-existing).
- Независимый `reviewer`: P1 нет; 5 P2/P3 закрыты (канонический дедуп в `replanRemainder`; `leanMass` в
  `convertPlanWeights`; SM-ICS fallback недели — индекс; `rope_climb` bodyweight-приоритет в заменах;
  «Проверка плана (при сборке)» + пояснение и сброс устаревшего статуса replan; чистка 3 мёртвых
  id-дублей supplement и техника всем 38 записям; `he_last_strength_program` в синке).

## 3. Осталось / осознанные ограничения

- `replanRemainder` пересчитывает недельные `totalSets/totalTonnage` и веса/`pct`, но не пересчитывает
  план-уровневые производные снимки (`inolAudit`, `volumeAudit`, `forecast`) — они остаются от исходной
  сборки до следующей полной пересборки/правки; повторная пересборка после другой `completedThroughWeek`
  считается от текущих весов прожитых недель (baseline-снимка в типах нет).
- Блок валидации в PlanView показывает первые 6 пунктов + «ещё K» (полный список — в `plan.validation`) и
  честно помечен «при сборке» (после ручных правок/замены/replan список может устареть до пересборки плана).
- В `TA_CATALOG_SUPPLEMENT` удалены 3 мёртвых id-дубля; `overhead_squat_v2` оставлен, т.к. в основном
  каталоге запись с тем же именем вытесняется нормализацией по имени (иначе id не резолвился бы).
- Предсуществующие (не наши) падения BB source-guard-тестов на неизменённых файлах HEAD:
  `bb-auto-audit-2026-10-p0.test.ts` (однострочный гард в `bb-finalize.engine.ts`), `bb-taper-pro3-e6/e8/e9/e12b.test.ts`
  (ожидания к `bb-contest-prep-sections.tsx`: `visualAdjust: { visual: liveVisual`, `activePostShowCurve`,
  `menstrualFlag`, `data-bb="peak-prime"`). К волне 14 отношения не имеют; не чинились (отдельная сессия BB).
- `downloadTAIcs`/`downloadSMIcs` оставлены API-совместимыми; хабы используют `buildTAIcs/buildSMIcs` +
  `saveTextFileApk` напрямую (эквивалент, без Blob/`<a download>`).
- i18n RU-only (как BB-Auto); официальные таблицы федераций/Robi/Q Points/BVDG/рекорды — «нет данных»
  (P2-9); CV/видео-анализ/облако-коучинг/LLM — осознанно вне; расширение курируемого SS-каталога сверх
  99 id (общий каталог теперь резолвит все id) — опционально на будущее.
- E2E проверен на `vite dev`; `E2E_USE_DIST=1` и Android-эмулятор не запускались (CI).
- Волна 14 закоммичена — `7205e5043` (42 файла, +6186/−347); пуш не выполнялся. Волна 15 — см.
  `docs/TA-PLANNER-WAVE15-2026-12.md`.
