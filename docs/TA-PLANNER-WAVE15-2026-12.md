# Планировщик ТА/стронга — волна 15: аудит багов, безопасность, живая валидация, калибровка ПМ и паритет UI (2026-12-19)

> Цель: устранить баги/недоделки после волны 14 и довести планировщик до топ-уровня: дневник v2/ACWR,
> режим↔цикл, сдвиг дат, числовой ввод PlanView, раннер/MeetDay, живая валидация плана, безопасный
> lookup каталога в коррекциях, `replaceExerciseInPlan`, фильтр оборудования пула, паритетные движки
> (боль/красные флаги/возврат, калибровка ПМ по журналу, закрытый цикл, adherence по лифтам), карточка
> безопасности, калибровка ПМ/closed-loop в PlanView, честность UI/вёрстка/a11y.
>
> Источники: существующие движки/константы/данные репозитория (включая перенесённые без изменений
> константы/ссылки BB `bb-pain-monitor`/`bb-return-to`/`bb-red-flags`: Silbernagel 2007 PMID 17307888,
> JOSPT, PMC8364697). Интернет-обзор рынка 2026 (поиск DuckDuckGo/SearXNG, доступ 2026-12-19):
> Garage Gym Reviews «Best Weightlifting Apps (2026)», Olympic Lifting AI / Titans Grip (App Store: technique
> library с cue по фазам, video scoring, voice logging, reactive drills), BarBend «Best Weightlifting Apps» —
> использованы только как ориентир по фичам (маркетинг вендоров), новых медицинских чисел/PMID/порогов
> не вводилось; часть поисковых запросов лимитировалась (429/пустая выдача).

## 1. Что сделано

### 1.1. Безопасность: боль / красные флаги / возврат (WS-E1)

- Новый чистый движок `strength-sport-safety-advisory.engine.ts` (экспорт: `SS_PAIN_LOG_KEY`,
  `assessPainSS`, `assessRedFlagsSS`, `buildReturnToPlanSS`, `evaluateReturnCriteriaSS`, `scaleUpGateSS`):
  структурный перенос правил BB без новых чисел — боль 0–10 (≤5 во время; <5 на утро — Silbernagel 2007
  PMID 17307888; рост по неделям — жёлтый; ночная/резкая — красный), красные флаги (острая боль/отёк/онемение —
  stop; щелчки с болью — caution), 3 ступени возврата (0% → 50% → 100% объёма, RIR+3 на ступени 2, только
  ручной переход), измеримые критерии выхода (`met`/`not_met`/`no_data`), `scaleUpGateSS` (ok/caution/stop;
  при отсутствии данных — caution, не ложное ok). Оговорки «скрининг/правило нагрузки, не диагноз».
- UI: новый `StrengthPainAdvisoryCard.tsx` (kit-контролы: `StrengthPopupSelect`, range-слайдеры 0–10 с
  `aria-label`, `ChipToggle`; выводы всех функций баннерами; список критериев/ступеней; дисклеймер/источник;
  сохранение последней отметки в `SS_PAIN_LOG_KEY` с честным `role="status"`), смонтирован в шаге «Качество»
  конструктора; `InfoBanner live={false}` для статических выводов.
- Тесты — `ss-wave15-safety-advisory.test.ts` (53 теста).

### 1.2. Живая валидация плана + доводка `replanRemainder` (WS-E2a)

- Новый `strength-sport-plan-validate.engine.ts`: `checkStrengthSportPlanLive(plan)` → `{ ok, errors, warnings,
  live: true }` по ТЕКУЩЕМУ плану (weeksData/недели/сессии/упражнения, `sets === workSets.length`, числа/вес/
  reps/RIR, `pct` в `PCT_MIN..PCT_MAX` с сентинелом 0 и допуском 0..PCT_MAX в тейпер/делод-неделях, bodyweight
  с внешней нагрузкой — warning, дубли id/week, `totalSets/totalTonnage` по клону, placeholder-ПМ, legacy).
  Вход не мутируется, без Date/random.
- `validateStrengthSportPlan` (`builder.engine.ts`) теперь возвращает живую проверку; `refreshStrengthSportDerived`
  обновляет `plan.validation` в конце; `plan-coach.engine.ts` читает живые ошибки (игнорирует устаревший снимок);
  обновлены устаревшие ссылки на строки в source-текстах.
- `replanRemainder`: маркер в rationale привязан к сигнатуре содержимого недель (FNV-1a `[sig:xxxxxxxx]`) — no-op
  только при той же `completedThroughWeek` и том же sig; старые маркеры без sig не блокируют и заменяются одним
  актуальным (повторная пересборка после ручной правки снова работает). После изменений вызывается
  `refreshStrengthSportDerived(copy)` — обновляются `inolAudit`/`volumeAudit`/`forecast`/`wlMeetPlan`/`mockMeet`/
  `usedPlaceholderWorkMax`/`validation`. Прожитые недели/`completedThroughWeek` по журналу — только по
  положительной нагрузке (`weight>0 && reps>0`); различаются warning «нет ненулевых весов» и «не изменилось
  после округления 2.5 кг».
- Тесты — `ss-wave15-live-validation-replan.test.ts` (24 теста, включая pct тейпера), обновлены
  `ss-wave14-replan.test.ts` и `ta-plan-coach-2026-12.test.ts`.

### 1.3. Каталог/коррекции/замены/пул и мелкие баги движков (WS-E2b)

- **`side_plank` (P1):** `SM_FALLBACK_BY_WP.yoke_turn` → существующий `plank_side`; `sm-injection.engine.ts`
  собирает `name/group/pattern/equipment` из `getExerciseMeta`/`SS_EX_META`/FULL-каталога (а не эвристикой по
  подстрокам); удалены мёртвые side-effect импорты supplement в `ta-injection`/`sm-injection`;
  поправлены устаревшие счётчики в комментариях (58 записей supplement, 96 SM-коррекций, 86 TA-коррекций);
  `finalize.engine.ts` распознаёт `plank_side` в QL-правиле.
- **Единый lookup коррекций:** `ta-correction-rank`, `sm-correction-rank`, `sm-corrective` используют
  `getExerciseByIdFull`/`EXERCISE_CATALOG_FULL` (видят `SS_CATALOG_SUPPLEMENT`, `farmers_walk_heavy` и др.) и
  нормализацию `equipment` (`equipmentPrimarySS`, массивы после дедупа имён больше не ломают фильтр).
  Guard-тест: все id `WL_WEAKPOINT_CORRECTION`/`SM_WEAKPOINT_CORRECTION`/`SM_FALLBACK_BY_WP`/`SM_CORR_EXID*`
  резолвятся в FULL и имеют нормализованное оборудование.
- **Травмы:** общий предикат `isHardInjurySS`/`injuryTextSS` (`selection.ts`) используется и в `filterByInjury`,
  и в `suggestExerciseAlternatives` (`severity:'high'`, `mode:'exclude'`, `type:'exclude'`, `exclude:true`,
  строка с «исключ/exclude/⛔» — hard; строка-локация вроде `'knee'` — мягкая с предупреждением).
- **`replaceExerciseInPlan`:** `weight = max(workSets[].weight)` (лестница 70/80/90 → 90), `syncExerciseFromSets`
  для `reps/rir/sets/weight`, `isCompetitionLift` по новому id (`isOly || isStrong`), старые `comment`/`dupLabel`
  очищаются, `pct` при весе 0 очищается, предупреждение при смене роли/паттерна.
- **Оборудование пула:** `filterPool` при непустом `input.equipment` фильтрует не-стронг кандидатов по
  `getExerciseMeta(id).equipment` (bodyweight всегда; barbell — только если в списке; specialty/other — как
  раньше; неизвестное не режется); поведение без `equipment` и strongman-логика сохранены.
- **Мелкие баги:** `resolveTaperPlan` при `weekFromEnd > 2` нейтрален; `individualMVT` фильтрует точки с
  невалидными `pct`/`velocity` (без «макс NaN%»); `POSE_STATUS_NOTE` честно говорит про офлайн-углы и CDN
  для pose-модели, CDN-загрузчики помечены `@deprecated`; удалена неиспользуемая переменная в `attempts`;
  `canonicalPlanLogs`: строковое сравнение planId для непустого id, строгая семантика для object-плана с
  пустым id, `plan == null` — все записи (как `sessionLogAnalytics(null)`), boolean не считается нагрузкой,
  невалидная неделя не склеивает разные записи.
- Тесты — `ss-wave15-engine-fixes.test.ts` (26 тестов); обновлены `ta-cue-replace`, `ta-pool-safety`,
  `strongman-audit`, `ss-wave14-*` под осознанные изменения семантики.

### 1.4. Adherence по лифтам, калибровка ПМ по журналу, закрытый цикл (WS-E3)

- `strength-sport-log-progress.engine.ts`: фильтр невалидных `week`/`day`; в `LogLiftWeekProgress`/`LogLiftProgress`
  добавлены `plannedSets`, `plannedTonnageKg`, `doneTonnageKg`, `adherencePct` (план — по `plan.weeksData`:
  `workSets.length`/`sets`, тоннаж `weight*reps`; adherence `null` без плана; по неделям — недели факта, итоги —
  по всему плану).
- Новый `strength-sport-pm-calibration.engine.ts`: `calibrateWorkMaxFromLogs(plan, logs)` — по `canonicalPlanLogs`,
  `made === true`, `weight>0`, `reps>0`, `estimateE1RM`; маппинг exerciseId→workMax; кламп эвристики 0.85..1.15
  (как `replanRemainder`), шаг 0.5 кг, предложения только при изменении ≥0.5 кг; `applyWorkMaxSuggestions(plan,
  suggestions)` — клон, обновляет `plan.workMax` + `inputSnapshot.workMax` + `userWorkMaxKeys`, веса недель не
  пересчитывает (честное пояснение в UI/note).
- Новый `strength-sport-closed-loop.engine.ts`: `buildClosedLoopAdvice(plan, logs, opts?)` — сводит advisories
  существующей `sessionLogAnalytics` (`backoff_*` → warn/replan, `top_band` → warn/technique, `volume_drop` →
  info без блокировки) и `scoreCheckin` (`suggestDeload` → warn/deload, блокирует scale-up); пороги не новые;
  note «эвристики приложения, не медрекомендация».
- Тесты — `ss-wave15-calibration-closed-loop.test.ts` (13 тестов), обновлён `ta-log-progress-2026-12.test.ts`.

### 1.5. Конструктор/мастер: дневник v2, режим↔цикл, даты, честность (WS-U1)

- **Дневник v2/ACWR (P1):** `StrengthSportConstructor.tsx` и `useStrengthSportWizard.ts` читают дневник через
  `loadDiaryLogsSS()`/`loadHubDiaryFlatEntries()` (современный `he_workout_log_v2` с фолбэком на sRPE), а не
  только легаси-ключи; хронология ACWR вынесена в чистые `ssDiaryEntryLoad`/`ssDiaryDailyLoads`
  (`strength-sport-wizard-nav.ts`, сортировка по дате). Авторегуляция/ACWR снова работают на обычных тренировках.
- **Режим↔цикл (P1):** при смене режима несовместимый `cycleId` сбрасывается/блокируется, `cycleTpl` фильтруется
  по режиму, `build()` проверяет `tpl.meta.mode === mode` (не строит план старого режима); синхронизируются
  `outside` и совместимость `focus`.
- **Удаление текущего плана:** `StrengthPlansLibraryCard` получил `onDeleted?: (id) => void`; конструктор при
  удалении текущего плана сбрасывает `plan`/`demoAckId`/spec-state/`planEditDirty` — план не «воскресает».
- **Даты:** `onUpdatePlan` синхронизирует `startDate` безусловно (включая не-понедельник после сдвига ±1д);
  `applyPlanSnapshot` сохраняет дату импортированного/сдвинутого плана; нормализация к понедельнику осталась
  только для свежей сборки.
- **Лимиты/мелочи:** вес/возраст в `StrengthPopupNumber` 20..300 / 10..100 (как в hook/snapshot); опция тейпера
  `0..2` всегда доступна; ПМ клампятся/валидируются 0..1000; `rpeCap` нормализуется по `RPE_CAP_OPTIONS`
  (не 0/«Выбрать…»); ошибки `syncStrengthAnnualToGeneral` показываются warn-ом (в т.ч. в `onAnnualChange`),
  sync-исключения локализованы; устаревший `seasonPlan` блокирует «Собрать сезон» с причиной; облако различает
  `reason === 'error'`; `StrengthPainAdvisoryCard` смонтирован в шаге «Качество».
- Тесты: обновлены `ta-diary-trend-ui-2026-11`, `use-strength-sport-wizard`, `ta-plan-library-ui-2026-12`,
  `strongman-audit-2026-10-ui` (ACWR-хронология в helper); новый `ss-wave15-constructor-fixes.test.tsx` (8 тестов).

### 1.6. PlanView/раннер/MeetDay/kit (WS-U2)

- **Живая валидация в PlanView:** заголовок «Проверка плана: ошибок N · предупреждений M» и пояснение
  «Проверяется текущий план (после ручных правок, замены и пересборки остатка)…»; блок обновляется от живого
  движка; статические баннеры — `live={false}`.
- **Калибровка ПМ:** блок `data-ss="pm-calibration"` (чипы выбора ключей с `aria-pressed`, «Применить выбранные
  ПМ» → `applyWorkMaxSuggestions` → undo/commit, отказ → warn, note про непересчёт недель).
- **Закрытый цикл:** блок `data-ss="closed-loop"` — список сигналов (warn/info) и строка `canScaleUp`/note.
- **Числовой ввод PlanView (P2):** локальные черновики `DraftNumberInput`/`DraftRepsInput` (стереть и
  перенабрать можно; коммит на blur/Enter, невалидное откатывается с сообщением; границы как в Constructor:
  вес сета 0–600 / вес упражнения 0–500 / RIR 0–5 / повторы 1–20 и диапазон `3-5` / дистанция 5–100 / cap 10–300;
  один коммит = один шаг undo); сброс `replaceFor`/`collapsed*` при смене `plan.id`; стили/логика по `plan.mode`.
- **Раннер/MeetDay:** видимая кнопка `close-runner-header` (44px, `aria-label`), автопрокрутка/фокус при открытии
  из LogProgress; deadline-таймеры (`endsAt`, пересчёт по `Date.now()`, `visibilitychange`, cleanup) в раннере и
  MeetDay; отдельный `undoError` для отказа отмены сета (не путается с «сет в памяти»); `upsertSessionSetLog`
  (новая чистая функция в `session-runner.engine.ts`) — повторное «Сделано/Промах» заменяет слот, не плодит дубли;
  сброс drafts/выбранной недели/дня при смене `planId`; русские теги через `SESSION_TAG_RU`.
- **Kit/EventCard:** `InfoBanner live?: boolean` (default true); `SESSION_TAG_RU` + `cond_day`/`mock_meet`;
  снят жёсткий `nowrap` у кнопок/бейджей/Highlight (перенос длинных строк на 390px); `EventCard` — `medleyCap`
  как максимум по ивентам и согласованная подпись перехода; medley-события PlanView собираются по всем неделям
  (первая неделя с событием, дедуп); убраны мёртвые импорты PlanView; русские подписи phase/strategy/format.
- Тесты — `ss-wave15-planview-runner.test.tsx` (23 теста); обновлены `ss-wave14-planview-integration`,
  `ss-wiring`, `ta-runner-analytics-ui`.

### 1.7. Карточки: adherence, подписи, lazyBody, честность (WS-U3)

- `StrengthLogProgressCard`: блок `data-ss="log-progress-adherence"` — план/факт по лифтам (сеты/тоннаж/
  adherence; «—» вместо NaN/0 без плана), компактные план/факт в неделях лифта; `sessionTag` через карту
  (`cond_day`/`mock_meet` и др. не печатаются сырыми).
- `StrengthPlanIntensityCard`/`TaAuditCards`: `phase` через `PHASE_RU`/`ruLabel`.
- `TaAuditCards`: inline-подтверждение «Очистить дневник попыток?» (Очистить/Отмена, `role=status`, 44px);
  «Взять из mock» больше не ставит выдуманные 3/3 (mockMeet не хранит отметки зачёта — переключатели пустые
  и честная подсказка).
- `lazyBody` добавлен свёрнутым карточкам `StrengthTechniqueCard`, `StrengthTrendsCard`, `StrengthPelvicFloorCard`,
  `StrengthRemindersCard`.
- `SmEventPlanCard`: placeholder-ПМ ивентов помечаются `data-demo-pm="1"` и «(демо-ПМ)».
- `StrengthExportActions`: компактная переносимая кнопка Telegram (не ломает сетку 390px, тап 44px).
- Тесты — `ss-wave15-cards.test.tsx` (16 тестов); обновлены `ta-log-progress-ui`, `ta-plan-intensity-ui`,
  `ta-p1a-ui`.

### 1.8. Ревью-раунд (P1/P2/P3 закрыты)

- **P1 live-валидация циклов:** `0 < pct < PCT_MIN` в обычной неделе → warning (не error; легитимные
  аксессуары циклов `ss-sm-base-12`/`ss-sm-trio-12` имеют pct 15–25); `pct < 0` или `> PCT_MAX` → error;
  тейпер/делод — без нижней границы; тесты live-валидации на этих циклах (`ok: true`, errors пуст).
- **P1 пустой пул оборудования:** `filterPool` при непустом `equipment` и пустом результате
  equipment-фильтра откатывается к кандидатам без equipment-фильтра (safety/strongman-логика повторно) —
  сессии не остаются пустыми для `['dumbbell']`/`['machine']`/`['cable']`/`['other']` (weightlifting/hybrid).
- **P2 replan pct:** `replanRemainder` клампит `pct` в `[min(oldPct, PCT_MIN), PCT_MAX]` — не ломает
  live-валидацию после пересборки (102×1.15→110, 30×0.85→30).
- **P2 устойчивость валидации:** `recomputeWeekTotals` (`strength-sport-aggregates.ts`) устойчив к
  `sessions:[null]`, `exercises:[null]`, `workSets:{}`/`[null]`; валидатор не вызывает пересчёт для
  структурно битых недель — возвращает `ok:false` + errors без исключения.
- **P2 калибровка ПМ:** расширен маппинг `exerciseId → workMax` на реальные id ТА/стронга/жимов
  (`log_press`, `bench_bar`, `yoke_walk`, `farmers_walk_heavy`, `atlas_stone_load`, `sandbag_load`, `keg_toss`,
  `car_deadlift_18`, `axle_press`, `circus_db_press`, `ohp_seated` и др.); `warnings` калибровки показываются в
  PlanView (`data-ss="pm-calibration-warnings"`), пустые suggestions с warnings — честный блок.
- **P2 дневник/ACWR:** календарное 28-дневное окно с нулями для пропусков (`ssDiaryCalendarWindow`), ACWR только
  при ≥7 активных днях; убран абсолютный порог `diaryLoad > 30` — «высоко»/warn по `acwr.zone` (caution/dangerous),
  иначе «мало данных для ACWR».
- **P2 MeetDay reload:** при гидратации с `timerRunning:true` дедлайн восстанавливается как
  `now + (allowance − timerElapsedSec)*1000`; «Пауза»/«Старт» работают после reload (время простоя вне страницы
  не учитывается — честное ограничение).
- **P2 демо-веса:** единый ack `localStorage['he_ss_demo_ack_v1'] = plan.id` для Constructor↔PlanView —
  подтверждение в PlanView разблокирует «В программу» и наоборот.
- **P2 SM-инъекция bodyweight:** для `isBodyweightExerciseSS(corrId)` (`plank_side`) — `weight 0` / `pct 0`;
  замена bodyweight → штанга без `% ПМ` даёт честный warning «вес не пересчитан — задайте вручную».
- **P2 e2e 390px:** проверка переписана на реальные выходящие за viewport видимые элементы внутри
  `[data-ss="root"]` + `root.scrollWidth/clientWidth` (html `overflow:hidden` больше не маскирует вылет),
  намеренные `overflow-x: auto/scroll`-контейнеры игнорируются.
- **P3:** closed-loop без журнала — нейтральное «Нет данных журнала для оценки» (не зелёное «Можно повышать»),
  `checkinScore` из `inputSnapshot` передаётся; карточка боли показывает блок возврата только при
  флагах/red-боли/blocked (`pain-return-idle` иначе); после применения калибровки ПМ синхронизируются с мастером
  (`workMax`/`userWorkMaxKeys`) + строка `pm-calibration-applied`.

### 1.9. Тесты, CI, e2e, документация

- Новых тест-файлов — 7 (`ss-wave15-*.test.ts(x)`); CI-шаг «Run TA/Strong planner regression tests» расширен
  с 58 до **65** файлов.
- Итог зоны: движковых модулей **172** (+4 новых), engine-тестов **174**, UI-файлов **34** (29 `.tsx` + 5 `.ts`,
  + `StrengthPainAdvisoryCard.tsx`), UI-тестов **80**; полный прогон зоны **254 файла / 3174 теста passed**
  (после ревью-раунда; до него — 254/3152).
- e2e `e2e/ta-planner-smoke.mjs`: добавлена проверка отсутствия горизонтального переполнения на 390px на
  экране плана (возврат к 430px далее); прогон vite dev — OK, 0 page/React errors.

## 2. Проверки (финальный снапшот волны 15)

- `npm run test:ta` (`vitest run src/engines/strength-sport src/ui/screens/strength-sport --pool=forks
  --poolOptions.forks.maxForks=1 --poolOptions.forks.minForks=1`) — **254 файла / 3174 теста passed**, exit 0
  (после ревью-раунда; до него 254/3152).
- `npm run type-check` (`tsc --noEmit`, heap 4096) — **exit 0**, диагностик нет.
- `npm run verify:apk-design` — `[check-apk-markers] OK: all APK design markers in place.`
- `node scripts/check-apk-workflow.mjs` — `OK: гейты по env, пути keystore совпадают с gradle.`
- `node e2e/ta-planner-smoke.mjs` (vite dev) — `OK (vite dev): TA plan flow ... passed, 0 page/React errors.` (exit 0).
- Prettier по 71 изменённому `.ts/.tsx/.mjs/.yml` файлу зоны — clean (formatting 7 файлов доведён до Prettier);
  `git diff --check` — 0.
- Каталог-чувствительные тесты BB/ARM/core (включая `bb-instructions-source`, `bb-catalog-consistency`,
  `exercise-lab-*`, `arm-content-methodology`) — passed (в т.ч. после изоляции `EXERCISE_CATALOG_FULL`).
- Независимый `reviewer`: P1×2 и P2/P3 закрыты ревью-раундом (§1.8); из P3 осознанно оставлено:
  после `refreshStrengthSportDerived` `plan.validation` содержит живую структурную проверку, а build/finalize
  предупреждения сборки остаются в `rationale`/аудитах/Plan Coach (отдельного поля для снимка build-warnings нет).
- Независимый `verifier`: **PASS** (scope/type-check/APK/e2e/prettier/лог прогона/контракты движков/CI/доки;
  замечание по числу тестов в доке исправлено).

## 3. Осталось / осознанные ограничения

- Предсуществующие (не наши) падения BB source-guard-тестов на неизменённых файлах HEAD:
  `bb-auto-audit-2026-10-p0.test.ts`, `bb-taper-pro3-e6/e8/e9/e12b.test.ts` (ожидания к `bb-finalize.engine.ts`/
  `bb-contest-prep-sections.tsx`; отдельная BB-сессия). В волне 15 не чинились.
- Калибровка ПМ (`calibrateWorkMaxFromLogs`) — advisory: `applyWorkMaxSuggestions` обновляет ПМ и
  `userWorkMaxKeys` (и синхронизирует мастер), но НЕ пересчитывает веса недель (для остатка есть «Пересобрать
  остаток», для всех недель — пересборка плана); шаг округления 0.5 кг и кламп 0.85..1.15 — эвристики
  приложения (помечены в коде/UI). Варианты упражнений маппятся на родительский ключ без `VARIANT_PM_FACTOR`
  (advisory, кламп защищает); `tire`/`sled` — масса снаряда.
- После `refreshStrengthSportDerived` поле `plan.validation` — живая структурная проверка; предупреждения
  сборки/финализации (ratio/volume/taper/спец-снаряды и т.п.) остаются в `rationale`, аудитах и Plan Coach
  (отдельный снимок build-warnings не хранится) — сознательный компромисс против устаревших «ошибок».
- MeetDay после reload продолжает таймер с сохранённого `timerElapsedSec` (остаток = allowance − elapsed на
  момент закрытия); время простоя вне страницы не вычитается (wall-clock старта не персистится).
- В `filterPool` при непустом `equipment` и пустом результате есть fallback без equipment-фильтра; если же все
  кандидаты отсеяны safety-гейтами (травмы/мобильность) или `excludedExercises` в builder, сессия теоретически
  может остаться без упражнений — крайний случай, не покрытый отдельным fallback в builder.
- `scaleUpGateSS` без явных данных возвращает `caution` (не ложное ok); карточка боли сохраняет последнюю
  отметку локально (`SS_PAIN_LOG_KEY`), не является диагнозом/лечением; авто-переход ступеней возврата не
  делается (только ручной, как в BB).
- Живая валидация проверяет структурные инварианты и placeholder/pct (0..PCT_MAX в тейпер/делод-неделях,
  PCT_MIN..PCT_MAX в обычных); бизнес-предупреждения сборки (ratio/volume/taper и т.п.) остаются в `rationale`
  и аудитах, а не в `plan.validation` (снимок сборки заменён живым структурным списком).
- `replanRemainder` не пересчитывает `rationale`-тексты аудитов (только rationale-маркер) и не пересчитывает
  веса за пределами будущих недель; повторная пересборка после другой `completedThroughWeek` считается от
  текущих весов прожитых недель (baseline-снимка в типах нет).
- i18n RU-only (как BB-Auto); официальные таблицы федераций/Robi/Q Points/BVDG/рекорды — «нет данных» (P2-9);
  CV/видео-анализ/облако-коучинг/LLM — осознанно вне; курируемый SS-каталог — 99 id (FULL-каталог 661 резолвит
  все); e2e проверен на vite dev (без `E2E_USE_DIST=1`/Android-эмулятора).
- Волна 15 закоммичена — `4a5845a74` (80 файлов, +13694/−1470); пуш не выполнялся. Волна 16 — см.
  `docs/TA-PLANNER-WAVE16-2026-12.md`.
