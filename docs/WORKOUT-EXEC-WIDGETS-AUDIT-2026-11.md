# Аудит и доработка: проведение тренировки + все виджеты тренировок

> Дата: 2026-11-28. Область: `src/ui/screens/SRCBBScreen_parts/SessionPlayer.tsx`,
> `src/ui/screens/TrainingScreen_parts/{ExecutionZone,TrainingDiaryHub,WorkoutSessionWidgets,SessionWidgetsDock}.tsx`,
> `src/ui/native/widget-sync.ts`, `src/core/{widget-bridge,plan-day-selection}.ts`,
> `android/app/src/main/java/com/healthengine/app/widgets/*`, `android/app/src/main/res/{layout,xml}/*`.

## 1. Жалобы пользователя и подтверждённые причины

| # | Жалоба | Где подтверждено | Причина |
|---|--------|------------------|---------|
| 1 | Проведение тренировки «ужасно тормозит» | `SessionPlayer.tsx:5150-5240` | Ввод веса/повторов вызывает `setActual` на верхнем уровне SessionPlayer — каждый символ перерисовывает всё дерево плеера (~7.4k строк, все упражнения/подходы/историю). |
| 1a | То же | `SessionPlayer.tsx:608-798, 800-812` | Таймер отдыха и таймер сессии тикают `setTimerSec`/`setSessionTimerSec` раз в секунду в верхнем компоненте — полный ререндер дерева каждую секунду. |
| 1b | То же | `SessionPlayer.tsx:1632-1649` | Состояние таймера отдыха пишется в `localStorage` **каждую секунду** (синхронная запись + сериализация). |
| 2 | В приложении и в виджете разные тренировки | `widget-sync.ts:149-222` vs `1002-1039` | Виджет «Тренировка» без живой сессии показывал ПОСЛЕДНЮЮ завершённую тренировку, а виджет «Проведение» — план сегодняшнего дня по графику профиля. Два разных источника + два разных правила выбора дня. |
| 2a | То же в приложении | `TrainingDiaryHub.tsx:1233-1253` | Дневник брал `trainingOutput.plan[(getDay()+6)%7]` — третье правило, не связанное с `he_pl_runtime`, который исполняет плеер. |
| 2b | Ручной выбор дня не доходил до виджета | `SessionPlayer.tsx:2699-2714` | Выбор дня жил только в `useState(dayIdx)`; никуда не сохранялся, виджет о нём не знал. |
| 3 | В виджете без прокрутки не видно всех упражнений | `WorkoutWidgetProvider.java:43-60, 202-249`, `widget_workout.xml` | Пять фиксированных строк `w_wo_row1..5`, лимит `WORKOUT_WIDGET_ROWS = 5` в снапшоте. |
| 3a | То же в in-app виджетах | `WorkoutSessionWidgets.tsx:148-191, 318, 350-355` | `exercise.slice(0, 6)` в пульте и `DAY_CARD_LIMIT = 4` в карточке дня, без скролл-контейнера. |
| 4 | Непонятно, что за «техника 3/4/5» | `activity_widget_quick_add.xml:538-578` | Чипы называются «Техника 3/4/5» без легенды; смысл (5 — чисто, 3 — заметные ошибки) нигде не объяснён. |
| 5 | В проведении нельзя выбрать день и начать его | `ExecutionZone.tsx:144-158, 352-407` | При наличии `he_pl_runtime` карточка «Начать по плану» сразу открывала плеер; выбора дня в карточке не было, `initialPlanDay` считался один раз и игнорировал ручной выбор. |

## 2. Решения (инварианты)

1. **Один выбор дня.** `src/core/plan-day-selection.ts` — единственное место, где хранится
   явный выбор пользователя на дату (`he_plan_day_selected` — `{date, dayIndex, updatedAt}`).
   Нет выбора — день считает `training-day.engine.pickPlanDayIndex`, как раньше.
   Выбор «одноразовый на день»: вчерашняя запись не переезжает на сегодня.
   Индекс клампится по длине плана; битая запись = «выбора нет», а не «день 0».
2. **Один источник дня для всех поверхностей.** Плеер, ExecutionZone, дневник,
   in-app виджеты и оба homescreen-виджета читают `he_pl_runtime` и применяют
   `planDayWithSelection`. Виджет «Тренировка» без живой сессии показывает план
   сегодняшнего дня (тот же, что виджет «Проведение»), а не последнюю тренировку.
3. **Скролл вместо обрезки.** Нативный виджет «Проведение» — `ListView` через
   `RemoteViewsService` (по образцу `NutritionItemsWidgetService`), in-app списки —
   прокручиваемый контейнер. Лимиты 4/5/6 упражнений удалены (страховочный кап 40).
4. **Честные значения.** Нет плана и нет живой сессии — честное пустое состояние,
   без выдуманных упражнений/подходов. RIR показывается только назначенный.
   Оценка техники остаётся числом 3/4/5 в payload (контракт дневника), меняется
   только подпись/легенда.
5. **Производительность.** Ввод подхода не обновляет состояние всего плеера на
   каждый символ; тиканье таймеров не перерисовывает дерево и не пишет в
   `localStorage` каждую секунду.

### 2.1 Дополнительно найденное разведкой (в той же зоне)

- **Четыре «тренировочные» поверхности, а не две:** `TrainingWidgetProvider` (`training_json`),
  `WorkoutWidgetProvider` (`workout_json`), `TodayWidgetProvider`/`WeekWidgetProvider` (алиасы
  календаря, `calendar_json`, свой `planLabelForDate`) и in-app пульт. В «Тренировке» вообще не было
  чтения `he_pl_runtime`.
- **Разный индекс дня:** `resolveWorkoutPlan` фильтрует дни без `exercises` и передаёт
  `sessionsThisWeek` в `pickPlanDayIndex`, а `ExecutionZone` брал сырую длину без `sessionsThisWeek`.
  На плане без `startDate` виджет после завершённой сессии уходил на следующий день, приложение — нет.
- **Разные лимиты:** снапшот 5 (`WORKOUT_WIDGET_ROWS`), мост `syncWorkoutWidget` — 6, in-app пульт — 6,
  карточка дня — 4, резолвер плана — 12. Поэтому «все упражнения» не совпадали ни на одной поверхности.
- **Нативные оптимистичные правки** (`optimisticStart/Finish/Set`) меняли только `workout_json`;
  `training_json` оставался старым — два виджета расходились сразу после тапа.
- **Завершение в приложении не пушило виджеты:** `finish()` сохранял дневник, но виджеты могли
  показывать «● Идёт» до следующего full-sync/visibility.
- **`pushWorkoutWidget` не делал trailing-пуш:** при совпадении вызовов последний подход мог вообще
  не доехать до виджета (в отличие от `pushTrainingWidget` с коалесценцией).
- **`techniqueScore` 3/4/5** — внутренняя оценка качества техники подхода; она терялась при правке
  уже записанного подхода из плеера (`logOne` не переносил поле). Шкалы в движках расходятся
  (`autoregulation` трактует как /10, `autoregulation-engine` как 0–1) — это отдельный долг,
  в этой задаче исправлен только round-trip и UI-легенда.

## 3. Что изменено

### 3.1 Один выбор дня

- `src/core/plan-day-selection.ts` (+ `src/core/__tests__/plan-day-selection.test.ts`): ключ
  `he_plan_day_selected`, `selectedPlanDayFor` / `planDayWithSelection` / `writePlanDaySelection`,
  событие `he-plan-day-selected`, защита от вчерашней/битой записи и индекса вне плана.
- `ExecutionZone.tsx`: фильтр слотов как у виджета, `sessionsThisWeek`, `planDayWithSelection`;
  компактная полоса дней в карточке плана (`aria-label="Выбрать день плана: …"`), CTA
  «Начать день N · label», ленивое монтирование плеера (не сканирует историю, пока закрыт).
- `SessionPlayer.tsx`: выбор дня пишется в общий ключ, «Сегодня» — снимок `initialDayIndex`,
  подпись старта содержит `день N/M`, смена дня пушит виджеты.
- `TrainingDiaryHub.tsx`: подпись старта из `he_pl_runtime` (тот же день, что откроет плеер),
  fallback на weekday-план только если runtime-плана нет.
- `PLPlanView.tsx`: «Начать работу по циклу» после записи плана шлёт `he-workout-open`, поэтому
  карточка проведения раскрывается сразу.

### 3.2 Виджеты

- `widget-sync.ts`: `collectTraining` без живой сессии показывает сегодняшний день плана (а не
  последнюю тренировку); `collectWorkout` — все упражнения дня (кап 40), `dayLabel`/`planDays`;
  `resolveWorkoutPlan` применяет выбор дня; `pushWorkoutWidget` коалесцирует с trailing-проходом;
  `set_add` хранит фактический вес отдельно от планового; календарь для сегодняшнего дня тоже
  учитывает выбор.
- `widget-bridge.ts`: новые поля снапшотов, кап списка 6 → 40.
- Android: `WorkoutWidgetProvider` + новый `WorkoutItemsWidgetService` — `ListView` через
  `RemoteViewsService`, строки скроллятся, «День N/M · label», optimistic start/finish/set
  зеркалятся в `training_json`; `widget_workout.xml` переписан на `ListView` + пустое состояние,
  новый `widget_workout_item.xml` (48dp «＋»), сервис зарегистрирован в манифесте;
  `TrainingWidgetProvider` показывает тот же «День N/M»; `WidgetBridgePlugin` сохраняет
  `dayLabel/dayIndex/planDays`; `WidgetQuickAddActivity` — чипы «5 · чисто / 4 · мелкие /
  3 · заметные» и легенда (payload 3/4/5 не изменён).
- `scripts/check-apk-markers.mjs`: гейт 48dp перенесён с удалённых `w_wo_add1..5` на
  `widget_workout_item.xml`, добавлена проверка ListView/RemoteViewsService/манифеста и запрет
  возврата фиксированных строк.
- In-app: `WorkoutSessionWidgets.tsx` — план дня вместо последней сессии, без срезов 4/6
  (кап 40), scroll-бокс `[data-widget-scroll]`, чипы выбора дня, «День N/M» в пульте/карточке/BIG;
  `SessionWidgetsDock.tsx` — под-табы «Пульт | День», карточка дня доступна в зале.
- `ExecutionZone.tsx`: сетка «Прогресс по упражнениям дня» больше не режет список до 6 —
  при раскрытии показывает все упражнения дня (при закрытой панели не считает ничего).

### 3.3 Производительность и техника

- `SessionPlayer.tsx`: `SetNumberField` (локальный черновик, commit на blur/Enter), таймеры отдыха,
  сессии и перехода между упражнениями вынесены в листовые компоненты (`session-player/clock.ts`,
  `RestTimerViews.tsx`, `SessionClockViews.tsx`), persist отдыха только на переходах,
  `he_timer_settings` читается через `useMemo`, длительность sRPE — из часов сессии; после
  `finish()` оба виджета пушатся.
- Техника: `SessionSetValue.techniqueScore`, чипы 3/4/5 с легендой в редакторе подхода, оценка
  переносится при правке веса/повторов и не теряется при resume.
- Живая сессия держит свой день: `resolveWorkoutPlanForSession` сопоставляет `ActiveSession`
  с днём плана, поэтому «＋»/подписи виджетов не переключаются на выбранный в карточке день,
  пока тренировка идёт; чипы дня в карточке/доке на это время скрыты.
- P2-фиксы из ревью: восстановление отдыха учитывает `savedAt` (а не запускает полный остаток
  заново), предупреждение 5…1 уважает «голос/вибрацию», `planned*` берутся из предписания
  СВОЕГО подхода (80→90, 82.5→85), дробный вес 12.5 не превращается в 12 в нативном «＋»,
  пустой слот плана на виджете говорит «День отдыха», кнопки «Пропустить» в таймерах — 44px.

## 4. Чем подтверждено

- Изолированный git-worktree на HEAD + только файлы этой задачи (общий worktree был занят чужим
  BB-WIP, который на момент проверки давал duplicate-функции в `src/engines/bb/*`):
  `node ./node_modules/typescript/bin/tsc --noEmit --pretty false` → **`TSC_EXIT=0`**.
- Там же целевые vitest (31 файл) — **542 теста passed**:
  `session-clock-store`, `session-player-{initial-day,hardening,save-honesty,widget-offplan,perf,day-start}`,
  `workout-exec-pro`, `workout-honesty-contract`, `session-widgets-{fixes,pack}`,
  `execution-day-start`, `training-diary-start` (оба), `training-runtime-day-default`,
  `week-buckets-and-today-index`, `training-widget-open`, `workout-widgets-scroll-day`,
  `workout-widget-parity`, `workout-widget-native`, `active-plan-day`, `plan-day-selection`,
  `widget-bridge`, `widget-sync-serial`, `widget-workout-integrity`, `analytics-engine`,
  `intelligence-autoregulation-core`, `training-compact-blocks`, `training-readiness-collapse`,
  `diary-hub-tabs-smoke`, `bb-technique-display`.
- `npm run verify:apk-design` → `[check-apk-markers] OK`.
- `npm run verify:apk-ci` → `[check-apk-workflow] OK`.
- `git diff --check` → чисто; новые файлы проходят `prettier --check` (у `SessionPlayer.tsx`
  остаётся дрейф форматирования, который был в HEAD и до задачи).
- В общем worktree на момент отчёта полный `npm run type-check` красный ТОЛЬКО в чужих
  незакоммиченных `src/engines/bb/*` (duplicate functions); файлы этой задачи там не меняются
  параллельным потоком. Это причина проверять в изолированном worktree.

## 4.1. Второй проход: закрытые остатки

- **Readiness в снапшоте.** `resolveWorkoutPlan` применяет `readPLCheckin` + `applyReadinessToDay`
  для своей даты (жёлтая/красная зона), `plannedSets` — из скорректированных подходов.
- **Отдельная очередь тренировки.** Нативно `workout_queue` (`WidgetStore.enqueueWorkout`,
  `drainWorkoutQueue`, plugin-метод); JS `drainWidgetQueue` сливает питание + тренировку и
  переживает старую сборку без метода. Подходы больше не вытесняются 50-элементной очередью еды.
- **Push при правке плана.** `watchNutritionForWidgets` подписан на `onPlRuntimeSaved` через
  тот же дебаунс, что дневник/цели питания.
- **Точный день живой сессии.** `src/core/active-plan-day.ts` (`he_active_plan_day_v1`,
  `sessionId → dayIndex`); пишется в `startMain`/resume/нативном старте/первом `set_add`,
  читается `resolveWorkoutPlanForSession` до эвристики по именам, чистится на finish/archive.
- **Строка виджета.** Нативный row-intent несёт `day_index` + `exercise`, `MainActivity`
  сохраняет one-shot метаданные, `consumeWidgetLaunch` отдаёт их JS; App/Dashboard фиксируют
  день и `he:focus-exercise`, плеер раскрывает упражнение при входе в `main`, а событие
  `he-workout-focus-exercise` — и если плеер уже в `main`.
- **Календарь.** Today/Week получают `sessionsThisWeek`, явный выбор дня и readiness-коррекцию
  для сегодняшней даты — счётчики подходов совпадают с плеером/виджетом «Проведение».
- **Bodyweight 0.** Снапшот отдаёт `bodyweight`, нативный «＋» разрешает 0 только для него,
  очередь несёт `bodyweight:true`, JS принимает флаг как авторитетный.
- **Ввод и таймеры.** RIR/RPE/скорость — `SetOptionalNumberField` (черновик, commit на blur/Enter),
  разминка/заминка — `ItemCountdownTimer`; parent не тикает раз в секунду. `finish` всегда берёт
  длительность из часов сессии (пауза не раздувает нагрузку).
- **Техника.** Тап по чипу у уже записанного подхода пишет сразу через `logOne` (0 снимает оценку);
  `techniqueScore` 3..5 нормализован в `analytics` (`/5`), `autoregulation` меняет упражнение
  только при 3 (4 приемлемо) и печатает `/5`; UI-маппинги больше не теряют поле.
- **P3 из ревью:** relay виджета несёт `bodyweight` (off-plan 0 кг не отклоняется и не стирается
  автосейвом), переименование упражнения в нативном диалоге снимает bodyweight-флаг; отметка
  пункта разминки/заминки гасит его таймер; retro-подход получает `startTime` из своей метки;
  `active-plan-day` хранит отпечаток плана (`planDays/planAnchor`) и не переключает день после
  пересборки; очередь снимается `commit()` (без повторной доставки после kill), счётчик очереди
  суммирует питание и тренировку; `diary-insights` игнорирует легаси 0..1; неделя сессии без
  плана — `1`, а не ISO-неделя года.

### 4.2. Третий проход: надёжность и зал

- **ACK очереди.** Элементы `workout_queue` получают UUID; `drainWorkoutQueue` читает без
  удаления (старым элементам без id выдаёт id и сохраняет); JS применяет → пишет
  `he_widget_applied_ids` → `ackWorkoutQueue(ids)`; native снимает только подтверждённые.
  Kill между drain и применением больше не теряет подход; повторный drain не задваивает
  уже применённые id. Очередь питания осталась со своим `takeQueue`.
- **Check-in push.** `watchNutritionForWidgets` слушает `PL_CHECKIN_EVENT`: сохранение
  утреннего чек-ина сразу пересобирает снапшоты.
- **Пауза тренировки.** `data-act="session-pause"` останавливает часы сессии, отдых и переход,
  сохраняя остатки; время паузы не входит в длительность; баннер «Тренировка на паузе».
  Часы и пауза пишутся в `he_workout_clock_v1` (`src/core/session-clock-store.ts`) и после
  перезапуска приложения/завершения с виджета дают ту же длительность, а не wall-clock с паузой;
  ночной простой не начисляется (отрезок `runningSince` учитывается только внутри текущего дня,
  вчерашний черновик продолжает с накопленного `baseSec`), а вручную остановленный таймер после
  reopen остаётся стоять. Продолжение всегда сбрасывает минуты/RPE прошлого «Итога»;
  `effectiveSessionDur` ограничен `MAX_SESSION_DURATION_MIN`, чтобы sRPE не считался по
  неограниченным минутам.
- **Удаление подхода.** Кнопка `delete-set` у записанного подхода удаляет ровно его
  (`withoutSetNumber`), сохраняет `plannedSetsTotal`, чистит `actual`/черновики, пересчитывает
  агрегаты упражнения (`recomputeExerciseTotals`) и сессии (`recomputeSessionTotals`) и сразу
  пушит виджет (без 5-секундного троттлинга) — дневник и виджет не хранят объём удалённого подхода.
- **Заметка к подходу.** `SetNoteField` (локальный черновик, 200 символов); `logOne` пишет
  заметку, при правке веса сохраняет уже записанную (в т.ч. с виджета).
- **Фоновый отдых.** `scheduleLocalNotificationAt`/`cancelLocalNotification` в native-bridge;
  SessionPlayer ставит уведомление 8801 на конец отдыха, переставляет на «+15»/resume/восстановлении
  после перезапуска, снимает на skip/complete/pause/finish/close.
- **Очередь без потерь.** `pushToQueue` пишет через `commit()`, очередь тренировки держит до 200
  элементов (ACK-протокол позволяет длинную очередь; прежние 50 молча теряли самый старый подход).
  Все read-modify-write очередей (`push`, `take`, `drain`, `ack`) сериализованы одним статическим
  локом: виджет пишет с main thread, плагин Capacitor — со своего HandlerThread, иначе ack мог
  перезаписать только что добавленный подход.
- **Виджет.** «✓ Завершить» открывает `WidgetFinishConfirmActivity` (подтверждение, 48dp);
  полночь — `AlarmManager` + `WIDGET_WORKOUT_MIDNIGHT`; статический `widget_workout_preview.xml`
  как `previewLayout`; content descriptions.

## 5. Риски и ограничения

- Локально нет `java`/`gradle`/`ANDROID_HOME`: Java/XML проверены структурными тестами,
  `verify:apk-design`/`verify:apk-ci` и ручной сверкой с рабочим образцом
  `NutritionItemsWidgetService`; компиляция — только GitHub-workflow `android-apk`.
  Первый APK после этих изменений нужно собрать в CI и проверить виджет на устройстве.
- Реальная задержка на устройстве не измерялась приборно (нет сборки APK). Подтверждение —
  контрактные тесты: ввод веса/RIR/RPE/скорости не коммитит состояние родителя на каждый символ,
  таймеры (отдых/сессия/переход/разминка/заминка) тикают в листьях, persist — на переходах.
- Readiness в снапшоте ограничен cap 20 подходов на упражнение (как и остальной виджетный
  `planExerciseFromRuntime`); у плана с >20 подходами плеер скорректирует больше, чем виджет.
- Новая APK-сборка и JS должны выкатываться вместе: старый JS не знает `drainWorkoutQueue`
  и не заберёт `workout_queue` (питание при этом продолжит работать).
- Пауза переживает перезапуск (часы в `he_workout_clock_v1`), но **остаток отдыха** — нет:
  после reopen отдых восстанавливается из `he_workout_rest_timer_v1`, а если ключ потерян —
  таймер начинается заново. Уведомление 8801 при восстановлении отдыха ставится заново.
- `WidgetStore` не пробрасывает `false` от `commit()` в оптимистичный снапшот виджета: при
  переполненном диске тап «＋» уже нарисован на виджете, а запись в очередь могла не лечь —
  повтор появится только после следующего синка (потеря видна как «подход не доехал»).
- Уведомление об отдыхе — только APK; exact-alarm разрешение не запрашивается, Android 12+
  может доставить сигнал с задержкой Doze.
- Сессия, реально перешедшая полночь: отрезок от `runningSince` прошлого дня не начисляется
  до ближайшей записи часов (лог/переход/пауза) — длительность может недосчитать минуты после
  00:00, но не раздувается до 360. Вчерашний черновик, продолженный сегодня, сохраняет
  накопленный `baseSec` (время реальной работы), а не «часы сна».
- Узкое окно: kill строго между `applyWidgetQueue` и записью `he_widget_applied_ids` может
  повторить один живой подход; потери нет (ack ещё не отправлен).
- Общий worktree может быть занят чужим BB-WIP: полный `npm run type-check` тогда падает в
  `src/engines/bb/*`; для этой задачи проверка выполнена в изолированном worktree на HEAD.
- Смысл оценки техники 3/4/5 — внутренняя шкала приложения (средняя «/5» в
  `diary-insights`), не медицинский факт; UI получил легенду, значения не менялись.
  `autoregulation` согласован (3 = замена, 4 = норма, подпись `/5`), `analytics` нормализует
  `/5`; `autoregulation-engine` — отдельная 0..1 модель готовности, её не трогали.
- У `SessionPlayer.tsx` остаётся дрейф форматирования, который был в HEAD до задачи;
  массовый `prettier --write` по файлу не делался, чтобы не смешивать диффы.
