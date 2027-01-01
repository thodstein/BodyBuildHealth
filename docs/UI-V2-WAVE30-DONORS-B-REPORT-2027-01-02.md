# UI v2 · Волна 30 — доноры D-B (D-11…D-20)

Дата: 2027-01-02. Ветка `main`. Закрыты доноры D-11…D-20: мини-склад Grocy + цены в списке
покупок, bloodboy (фильтры анализов, «сильные колебания», PDF-бланк), вода (напоминание по
интервалу + серия дней), сон/HRV (умное окно пробуждения, Whoop-импорт, pNN50/LF/HF/Пуанкаре,
минуты стадий), осанка/ЛФК (напоминание «сядь ровно» без камеры + 4-недельный шаблон),
таймеры (голосовые счёты TTS + «тренировка из таймеров»), BodyTrack (конфигурируемые метрики
+ мультипрофиль), SparkyFitness-остатки (Daily scores 3 кольца, праздничный эффект,
Nutri-Score 2023, шкала референса, травмы у графиков), мелкие идеи (E-номера, рейтинг
важности стека, one-question адаптация, «брось кости», калистеника), D-20 вне frozen
(ready-go аудио-сигналы, история ТА OpenWeightlifting).

## D-11 — мини-склад Grocy + D-19 open-prices

- `src/engines/studios/pantry-stock.engine.ts` (новый): `PantryItem`, `he_pantry_stock_v1`
  (безопасный парсинг, лимит 200, запись с read-back → `quota`), CRUD, `consumePantryItem`
  (qty < 0 → ошибка, клэмп к 0), `pantryStatus` (`out > expired > expiring ≤3 дн > low
  (порог, деф. 1) > ok`), `pantrySummary`, `pantryToShoppingItems` (low/out/expired, qty
  недостающее/остаток/1, заметки «склад: …», дедуп по имени+единице), `parseQuickExpiry`
  (`+1m/+2w/+3d/+1y`, `MMDD`, `DD.MM`, `DD.MM.YYYY`, ISO; зажим дня месяца 31.01+1m→28/29.02,
  прошедшая дата → следующий год; только `core/local-date`).
- UI `ShoppingListPanel.tsx`: блок «Склад» (`data-pantry`: форма, единицы-чипы, быстрый срок,
  бейджи статусов, «−1»/«Списать»/«Удалить», «Добавить заканчивающееся в список покупок» без
  дублей, пустое состояние); строка «Итого: N ₽» (`data-shopping="total-line"`, частичные
  цены «цены у N из M», без цен — «Итого: цены не указаны»); редактирование цены (запятая/
  точка, пусто → удаляет `price`). Дополнительно добиты недостающие `merge-duplicates` и
  JSON-экспорт/импорт из волны 29.

## D-12 — bloodboy: фильтры анализов, «сильные колебания», PDF-бланк

- `src/engines/lab-filters.engine.ts` (новый): `LabFilter`, `he_lab_filters_v1` (лимит 20),
  `listLabFilters` (безопасный парсинг, дедуп), `saveLabFilter` (upsert, непустое имя, ошибки
  записи), `deleteLabFilter`, `applyLabFilter` (поиск по имени/коду, категории,
  `onlyAbnormal`/флаги, диапазон дат, `flagOf`/`categoryOf`), `resolveLabRowFlag`,
  реэкспорт `LABS_SYSTEM_GROUPS`/`getLabsSystem`.
- `lab-trend.engine.ts`: `detectStrongFluctuations(series, opts)` — порог ≥30 % по умолчанию,
  переход референса/флага, настраиваемый `thresholdPct`/`includeReferenceCrossing`,
  детерминированная сортировка, обрезанные значения без %; `STRONG_FLUCTUATION_NOTE`.
- UI: `LabsResults.tsx` — поиск, даты, «Только отклонения», система, имя + «Сохранить фильтр»,
  сохранённые (загрузка/удаление), блок «Сильные колебания», кнопка «Бланк PDF/печать» через
  существующий `printHtmlApk` (`buildLabsBlankHtml`/`buildLabsBlankText`, экранирование,
  дисклеймер «Это не диагноз…», фолбэк-текст); `LabsUI.tsx` — `LabsFluctuationsCard`;
  `LabDiaryTab.tsx` — блок «Сильные колебания» в обзоре.

## D-13 — вода: напоминание по интервалу + серия дней

- `src/engines/water-intake.engine.ts` (новый): `computeWaterStreak` (сегодня не рвёт серию,
  разрыв, лучшая), `readWaterLogDays` (`he_water_log`: массив, legacy-одиночка, карта дат),
  `waterReminderSlots` (окно, шаг 1–6 ч, ≤24 слота, окно через полночь), `nextWaterReminder`,
  дефолты/нормализация.
- `src/core/reminders.ts`: тип `WaterReminder` + поле `water` в `ReminderPrefs` (дефолт выкл,
  2 ч, 09:00–21:00), id `42011..42034`, тихие часы через `shiftDailyTime`, дедуп,
  `allWaterReminderIds`, `syncWaterReminderAlarms` (нативные ежедневные слоты, без
  `setInterval`).
- UI: `NutritionOverview.tsx` — бейдж «Серия: N дн.», настройка напоминания (switch-кнопка,
  интервал ±, окно ±, 44px, только токены), следующее время; `water-target.ts` — реэкспорт.

## D-14 — сон/HRV

- `evening-sleep.engine.ts`: `smartWakeWindow`/`pickWakeTime` (эвристика циклов 90 мин и окна
  30 мин, помечено «не медицинская рекомендация»), `extractSleepStageMinutes` (плоские
  сегменты и сессии Health Connect, нормализация стадий к `wake|light|deep|rem`,
  `minuteTimeline` для SRI 12:00–12:00).
- `src/engines/whoop-import.engine.ts` (новый): `WhoopImportError` (`empty`/`not-whoop-csv`),
  `parseWhoopSleepCsv`, `parseWhoopRecoveryCsv`, `detectWhoopCsvKind`, `parseWhoopCsv`,
  `mergeWhoopRecords`, `mergeWhoopIntoWearableDaily` (существующие значения не перезаписывает,
  Whoop-детали в необязательном `whoop`, cap 180 дней, схема бриджа не тронута).
- `pro/hrv-baseline.engine.ts`: добавлены `computePnn50` (|ΔRR| > 50 мс), `computePoincare`
  (SD1/SD2, Brennan 2001), `computeFrequencyDomain` (интерполяция 4 Гц + окно Ханна +
  периодограмма; LF 0.04–0.15 Гц / HF 0.15–0.4 Гц; < 120 с → `null`).
- UI `SleepDiary.tsx`: цель «Время подъёма», строка «Окно пробуждения: HH:MM–HH:MM (эвристика
  90-мин циклов)», блок «Импорт Whoop CSV» (file input, предпросмотр, alert-ошибки,
  «Применить импорт» с откатом).

## D-15 — осанка/ЛФК

- `src/engines/studios/posture-reminder.ts` (новый): `PostureReminderSettings`, ключ
  `he_joints_posture_reminder_v1`, клэмп `everyMin` 15–120 (деф. 45), тихие часы HH:MM с
  переходом через полночь, `nextPostureReminderAt`, `shouldShowPostureReminder`,
  `snoozePostureReminder` (5–60, деф. 10). `core/reminders.ts` не тронут.
- `src/engines/studios/rehab-plan.engine.ts` (новый): `buildRehabPlan4Week` (4 нед. × 7 дн.,
  тренировки 1/3/5, 6 областей, 2 уровня, плавная прогрессия week1→week4, cautions «при
  усилении боли прекратить и обратиться к врачу» + «не диагноз»), `rehabPlanDayDate`,
  `rehabPlanToText`, `rehabPlanToCsv`; без лекарств/дозировок.
- UI `StudioJointsExtras.tsx` + `StudioJointsExtras.css`: `PostureReminderCard`
  (`data-joints-posture`: toggle, интервалы 15/30/45/60/90/120, тихие часы, «Проверить
  сейчас», баннер `data-posture-banner`, `setInterval` 30 с с visibility-гейтом и очисткой) и
  `RehabPlanBlock` (`data-rehab-plan`: чипы уровня/области, дата старта `localIsoDate()`,
  аккордеон 4 недель, «Скопировать текст» через `copyOrShareText`, дисклеймер).

## D-16 — таймеры: TTS + «собрать тренировку из таймеров»

- `src/engines/studios/timer-voice.engine.ts` (новый): `buildCountPhrase` (1…60 словами:
  «раз», «два», …; >60 числом), `buildPhaseAnnouncement` (work/rest/prepare/cooldown/next/
  done, опции подписи/раунда), настройки `he_timer_voice_v1` — **по умолчанию всё выключено**.
- `src/engines/studios/timer-workout.engine.ts` (новый): `TimerWorkout`/блоки,
  `buildWorkoutFromPresets`, `timerWorkoutTotalSec`, `timerWorkoutBlockAt`, CRUD
  `he_timer_workout_v1` (лимит 10, битые записи пропускаются, честные ошибки записи).
- UI: `TimersTab.tsx` — «Голосовые счёты» (`aria-pressed`, 44px), озвучка фаз/раундов
  (`speechSynthesis`, `ru-RU`, отмена предыдущей речи, тихий фолбэк), кнопка «+ в тренировку»,
  секция `data-timer-workout` (порядок, имя, «Собрать» → предпросмотр, сохранённые,
  `TimerWorkoutPlayer`: Старт/Пауза/Пропустить/Стоп, прогресс, таймер, голос, `setInterval` с
  очисткой); `WorkoutTimersPanel.tsx` — общий блок голоса, голос в `RestTimerPill`,
  `IntervalTimer` и `MobilityRoutinePlayer` (без дублей).

## D-17 — BodyTrack: конфигурируемые метрики + мультипрофиль

- `src/engines/studios/body-metrics-config.ts` (новый): `BODY_METRICS` (12 метрик: вес, талия,
  бёдра, грудь, шея, рука, бедро, голень, % жира, жировая/тощая масса, ИМТ), конфиг
  `{ order, hidden }` (`he_body_metrics_config_v1`), `visible/hiddenBodyMetrics`,
  `moveBodyMetric`, `toggleBodyMetric` (минимум 1 видимая), `showAllBodyMetrics`,
  `latestBodyMetricReadings` (формулы `body-composition.engine.ts` не менялись).
- `src/engines/studios/body-profiles.ts` (новый): до 5 профилей (`he_body_profiles_v1`,
  активный `he_body_profiles_active_v1`), ленивый дефолт «Я» (`p_1`) без записи,
  детерминированные id `p_<n>`, цвета-токены, CRUD (`delete` переключает активный, последний
  удалить нельзя), `measurementsForProfile` (legacy без `profileId` → первый профиль),
  `tagMeasurementWithProfile`.
- UI `StudioWeeklyExtras.tsx` + `.css`: `[data-bodytrack]` (чипы профилей, инлайн «+ Профиль»,
  переименование/удаление без prompt/confirm) и `[data-body-metrics]` (видимые метрики с
  последним значением/«—», скрыть/показать `aria-pressed`, выше/ниже, «Показать все»,
  пустое состояние «Замеров для профиля пока нет»).
- Follow-up: `StudioRecoveryMetabolicSection.tsx` сохраняет новые замеры с `profileId`
  активного профиля (`tagMeasurementWithProfile`), список в `MeasurementsDiary` фильтруется
  по профилю.
- Ограничение: `he_body_comp` ключуется по дате — замер второго профиля на ту же дату
  перезапишет запись даты (формат хранилища не менялся).

## D-18 — SparkyFitness-остатки

- **Daily scores** (`src/engines/studios/daily-scores.engine.ts`): `computeDailyScores` —
  3 кольца 0–100: Recovery (из `computeReadinessV2` + личная база median/MAD, сон за ночь,
  sleep balance), Sleep (`sleepDurationScore` + качество), Strain (Σ `sessionLoad(sRPE,
  durationMin)` из `he_srpe_sessions`; относительная шкала при ≥3 активных днях за 7 дней,
  иначе фикс-шкала 1000 AU; wellness-эвристика); нет данных → `null` + `missing`;
  `loadDailyScores`, `buildDailyScoresShareText` с дисклеймером.
- UI `StudioDailyScoresCard.tsx` + `.css` (3 SVG-кольца `role="img"`, «—»/«нет данных»,
  «Поделиться» через `copyOrShareText`, дисклеймер), смонтирована в `StudioHealthBodyExtras.tsx`
  (блок B4 «Связь с тренировками»).
- **Праздничный эффект** `src/ui/components/HolidayEffect.tsx` + `.css`: 31.12–07.01, 23.02,
  08.03, 12.04, 01.05, 09.05; 14 детерминированных CSS-частиц (без `Math.random`/canvas),
  закрытие на сезон `he_holiday_effect_dismissed_v1`, `prefers-reduced-motion` (CSS +
  `data-reduced-motion`), `aria-hidden` декора, 44px кнопка.
- **Nutri-Score 2023** (`src/engines/nutri-score-2023.engine.ts`): опубликованная формула для
  общих продуктов (Santé publique France 2023, Table 5/6; Merz et al., Nature Food 2024,
  doi:10.1038/s43016-024-00920-3): энергия 0–10, сахара 0–15, насыщ. жиры 0–10, соль 0–20,
  белок **0–7** (по первоисточнику; в ТЗ было 0–6 — исправлено по источнику), клетчатка 0–5,
  фрукты/овощи/бобовые 0/1/2/5; N≥11 → белок не считается; A ≤0, B 1–2, C 3–10, D 11–18,
  E ≥19; нехватка полей → `grade: null` + `missing`; `official: false`.
  Парсер этикетки + `fiber`/`fruitsVegNutsPct`; бейдж «Nutri-Score (ориентир)» в
  `LabelNutritionPanel` (только при basis=100g; цвета на токенах).
- **Шкала референса** в `LabsResults.tsx`: `rangePosition(value, refLow?, refHigh?)` в
  `lab-filters.engine.ts` (0–100 %/края, one-sided, `null` без границ) + мини-шкала
  `data-lab-range` с `role="img"`/aria-label («выше/ниже/в диапазоне»).
- **Травмы у графиков** `DiaryAnalyticsView.tsx`: чтение травм из профиля
  (`he_profile_v2.settings.health.injuries`, `settings.training`/legacy `he_training_profile`),
  окно 8 недель, полоса `data-injury-markers` под графиком «Объём по неделям (сеты)» +
  доступный список дат/названий + подпись «Отмечены травмы. Это не диагностика — при боли
  обратитесь к врачу»; без травм полоса не рисуется.

## D-19 — мелкие идеи

- **E-номера**: `src/data/enumbers.ts` (88 распространённых E-кодов: код, RU-название,
  категория), `src/engines/enumbers.engine.ts` (`normalizeEnumberTag` `en:e330` → `E330`,
  `lookupEnumber`, `extractEnumbers`, `describeAdditives`, `additivesSummary`; неизвестные —
  только кодом, без выдуманных названий); расшифровка в `OffPassportBadges.tsx`
  (`data-off="additives-decoded"`, ≤8 + «ещё N»).
- **Рейтинг важности стека**: в `supplement-timeline.engine.ts` — `he_supp_stack_importance_v1`
  (1–5), `getStackImportance`, `setStackImportance`, `rankStack` (tie-break по исходному
  порядку, вход не мутируется), `stackImportanceSummary`; блок `data-stack-importance` в
  `MixHub.tsx` (кнопки 1–5, `aria-pressed`, 44px, без select/checkbox).
- **One-question адаптация**: `next-set-coach.engine.ts` — `buildAdaptationQuestion`,
  `adaptNextSetFromAnswer` (easy/ok/hard, детерминированные правила с клэмпами); UI в
  `FocusSessionView.tsx` (`data-next-set-question`, итог следующего подхода, «Сбросить»).
- **«Брось кости»**: `src/engines/studios/dice-picker.engine.ts` (`rollDice` с инъектируемым
  rng, `pickExercisesByDice` без повторов, `buildDiceWorkout`), UI `[data-dice-roll]` в
  `FocusSessionView.tsx`.
- **Калистеника**: `src/data/studios/calisthenics-progressions.ts` (8 движений × 6 шагов,
  тренировочные критерии без медицинских норм), `src/engines/studios/calisthenics.engine.ts`
  (`he_calisthenics_progress_v1`, load/mark/reset/clamp/summary), компонент
  `CalisthenicsProgressionsBlock.tsx` (`data-calisthenics`, прогресс-бар, «Освоил», сброс),
  смонтирован в `FocusSessionView.tsx`.
- **Биодоступность («лестница»)**: не реализована — в `support-db`/каталоге нет
  структурированной шкалы (только свободный текст и `best: boolean`); выдумывать числа
  запрещено, зафиксировано как «нет данных».
- **Guest mode (liftcut) — оценка приватности**: аккаунтов/облака в приложении нет, все данные
  хранятся локально (localStorage/IndexedDB); отдельный «гостевой» режим не добавлялся, т.к.
  приватность уже локальная, а гостевой namespace потребовал бы изоляции всех ключей и
  исключения из backup/export; рекомендация на будущее — отдельный namespace профиля с
  исключением из `joints-backup`/`diary-backup`.

## D-20 — отложенное/frozen (вне frozen-путей)

- `src/engines/studios/start-signal.engine.ts`: `StartSignalCommand = ready|go|stop|rest`,
  `buildStartSignalTones` (ready 1×880/150 мс; go 2×1100/120; stop 1×300/350; rest 3×660/100),
  `SIGNAL_LABELS`/`signalLabel` (RU), клэмпы (частота 100–2000 Гц, длительность 40–1000 мс,
  пауза 0–1000 мс, ≤6 тонов), детерминизм.
- `src/engines/studios/start-signal-player.ts`: `playStartSignal(command, { volume?, muted? })`
  → `Promise<boolean>` (WebAudio, переиспользуемый контекст, огибающая атака/релиз; без
  AudioContext → `false` без исключений; ошибки → `false`), `isStartSignalSupported`,
  `clampSignalVolume`, `closeStartSignalContext`. UI-интеграция ARM не делалась — UI
  армрестлинга frozen.
- `src/engines/studios/open-weightlifting-history.ts`: `TaOpenHistoryEntry`,
  `TaOpenHistoryError` (`empty|no-header|no-rows|bad-row`), `parseOpenWeightliftingCsv`
  (`,`/`;`, RFC 4180 кавычки/переносы, RU/EN-алиасы заголовков, lbs→kg 0.45359237, даты
  ISO → DD.MM.YYYY → MM/DD/YYYY, битые строки → `skipped` + причины с номером строки),
  `summarizeOpenHistory` (PR = макс. вес → больше повторов → раньше дата), `mergeOpenHistory`
  (дедуп, лимит 5000, сортировка), `he_ta_open_history_v1` (`loadOpenHistory`/`saveOpenHistory`
  с read-back).
- Monte-Carlo attempt planner (`attempt-planner`, `ara1713`) и `oly-companion` make rate —
  НЕ реализованы: frozen-зона `strength-sport-attempts*`/`arm/**`, отложены до окна разморозки.

## Файлы

- Новые движки: `pantry-stock.engine.ts`, `lab-filters.engine.ts`, `water-intake.engine.ts`,
  `whoop-import.engine.ts`, `posture-reminder.ts`, `rehab-plan.engine.ts`,
  `timer-voice.engine.ts`, `timer-workout.engine.ts`, `body-metrics-config.ts`,
  `body-profiles.ts`, `daily-scores.engine.ts`, `nutri-score-2023.engine.ts`,
  `enumbers.engine.ts`, `dice-picker.engine.ts`, `calisthenics.engine.ts`,
  `start-signal.engine.ts`, `start-signal-player.ts`, `open-weightlifting-history.ts`,
  `src/data/enumbers.ts`, `src/data/studios/calisthenics-progressions.ts`.
- Новые UI: `HolidayEffect.tsx/.css`, `StudioDailyScoresCard.tsx/.css`,
  `CalisthenicsProgressionsBlock.tsx`.
- Изменены: `core/reminders.ts`, `lab-trend.engine.ts`, `evening-sleep.engine.ts`,
  `pro/hrv-baseline.engine.ts`, `supplement-timeline.engine.ts`, `next-set-coach.engine.ts`,
  `LabsUI.tsx`, `LabsResults.tsx`, `LabDiaryTab.tsx`, `NutritionOverview.tsx`, `water-target.ts`,
  `LabelNutritionPanel.tsx`, `nutrition-label-parser.ts`, `OffPassportBadges.tsx`,
  `SleepDiary.tsx`, `ShoppingListPanel.tsx`, `FocusSessionView.tsx`, `DiaryAnalyticsView.tsx`,
  `MixHub.tsx`, `StudioHealthBodyExtras.tsx`, `StudioJointsExtras.tsx/.css`,
  `StudioRecoveryMetabolicSection.tsx`, `StudioWeeklyExtras.tsx/.css`, `TimersTab.tsx`,
  `WorkoutTimersPanel.tsx`, `studio-weekly-extras.test.tsx`, `lab-trend-visuals.test.tsx`,
  `evening-sleep.test.ts`, `next-set-coach.test.ts`.

## Проверки

| Команда | Результат |
|---|---|
| vitest (7 батчей волны 30) | 9/107, 4/52, 7/89, 7/90, 9/99, 8/158, 7/115 — **51 файл, 710 тестов passed** |
| vitest регрессии (`studio-joints-extras`, `training-studio-recovery`, `focus-player`, `mix-hub-shell`) | 4 файла / 47 тестов passed |
| vitest регрессии (`rest-hooks-native`, `workout-exec-pro`, `session-widgets-pack`) | 3 файла / 144 теста passed |
| `npx tsgo --noEmit -p tsconfig.json` | exit 0 (21 с) |
| `npm run verify:apk-design` | `[check-apk-markers] OK: all APK design markers in place` |
| prettier `--check` (94 файла волны 30) | `All matched files use Prettier code style!` |
| `date-canon-census.test.ts` | долг 4 — только в чужих файлах (`lab-import-queue.ts`, `CustomExerciseSheet.tsx`, `diagnostic-studio-report.ts`, `DiagnosticCasesPanel.tsx`); в файлах волны 30 новых мест нет |

## Остатки и риски (честно)

- **D-19**: «лестница биодоступности» не реализована (нет структурированных данных); guest mode
  — только оценка приватности (см. выше); `workout-guide` 302 иллюстрации не тянулись (бюджет
  и лицензии — в D-22).
- **D-14**: HRV-UI (pNN50/LF/HF/SD1/SD2) не добавлен — в хранилище нет RR-массивов (только
  RMSSD); UI минут стадий Health Connect не добавлен — мост не хранит сегменты стадий
  (движки готовы).
- **D-11**: у `ShoppingListPanel` после волны 29 не хватало части UI (`merge-duplicates`,
  JSON) — добрано в этой волне, тесты `shopping-list-sections-merge` зелёные.
- **D-13**: web/TG-напоминание воды работает при открытом приложении (одноразовый таймер);
  APK/desktop — нативные ежедневные слоты; `rescheduleStoredReminderAlarms` не переставляет
  воду при снятии `allReminderIds()` (пересборка при входе в обзор питания/смене настроек).
- **D-15**: напоминание «сядь ровно» — локальное в студии суставов (без Notification API и без
  `core/reminders.ts`); ЛФК — общеизвестные упражнения, «не диагноз».
- **D-17**: `he_body_comp` ключуется по дате — замер второго профиля на ту же дату перезапишет
  запись даты.
- **D-18**: Strain — wellness-эвристика (относительная шкала/1000 AU), не физиологическая
  норма; Nutri-Score — «ориентир» (официальный PDF SpF отдавал 403, использованы FAQ SpF и
  Merz et al. 2024); травмы — только чтение из профиля.
- **D-20**: UI для ready-go (arm) и истории ТА не добавлен — соответствующие UI-зоны frozen;
  Monte-Carlo attempt planner отложен.
- **Визуальный браузерный QA** новых блоков волны 30 (склад, фильтры/шкала анализов,
  карточка воды, Whoop-импорт, осанка/ЛФК, TTS-таймеры, BodyTrack, Daily scores, праздник,
  Nutri-Score, MixHub-важность стека, Focus-блоки) в этой волне не проводился — jsdom-тесты
  710 шт. + `verify:apk-design`; визуальный свип этих блоков — в финальной волне 33.
- **date-canon-census**: 4 места долга в файлах других агентов (не наши) — не трогались.
