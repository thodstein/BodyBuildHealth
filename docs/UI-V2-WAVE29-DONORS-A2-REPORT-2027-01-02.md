# UI v2 · Волна 29 — доноры D-A2 (D-06…D-10)

Дата: 2027-01-02. Ветка `main`. Закрыты доноры D-06 (recovery-baseline «unstrap»),
D-07 (фото прогресса: 3 ракурса, календарь, сравнение, time-lapse), D-08 (пресеты
таймеров), D-09 (недельный meal-plan + список покупок), D-10 (плеер рутин мобильности).

## D-06 — recovery-baseline «unstrap» + Readiness v2

- `src/engines/studios/recovery-baseline.engine.ts` (новый, чистый, без React):
  - baseline = медиана + 1.4826·MAD по окну до 60 ночей (минимум 7 значений), полы MAD:
    HRV (ln) 0.05, RHR 2, дыхание 0.5, кожа 0.15, SpO2 0.5;
  - dead zone `z_eff = sign(z)·max(0, |z| − 0.5)`;
    `score = 100 / (1 + exp(−(1.19·z_eff + ln 4)))` (z = 0 → 80);
  - фазы обучения по числу ночей: 0–6 (данных мало), 7–13 (стабилизация), 14–27
    (калибровка), 28+ (полная);
  - sleep balance: 14 дней, затухание 0.906 на ночь, кэп ±2 ч, score 0–100;
  - SRI (Sleep Regularity Index): минутные слоты 12:00–12:00, 8 дней, порог 120 ч пар,
    полосы Windred 2024 — только при наличии минутных стадий (иначе честно `null`);
  - Energy 0–100 (упрощённая эвристика, помечена «wellness-эвристика, не диагноз»).
- `src/engines/readiness.engine.ts`: добавлена `computeReadinessV2` — веса HRV 30 /
  RHR 22 / сон 16 / sleep balance 12 / темп 6 / дыхание 4 / нагрузка 4 / SpO2 3 (нормировка
  по доступным), red-flag cap `min(score, 30)`, Alert при ≤ 54. Существующая `calcReadiness`
  не изменена.
- UI: `StudioRecoveryMetabolicSection.tsx` — лист «Восстановление против твоего обычного»
  (сборка из `he_hrv_log`/`he_wearable_history_v1`/`he_sleep_diary`); `StudioWeeklyExtras.tsx`
  — `RecoveryBaselineCard` (строки z/фаза, Readiness v2, Energy, SRI, раскрывающийся
  «Почему так?» с формулами и Phillips 2017 / Windred 2024, дисклеймер).
- Ограничения: SRI в UI честно `— (нет минутных стадий сна)` — в локальных источниках
  минутных стадий нет; температура/дыхание/SpO2/нагрузка в Readiness v2 из UI пока `null`
  (веса нормируются по доступным HRV/RHR/сон/sleep balance).
- Тесты: `recovery-baseline.engine.test.ts` (41), `readiness.engine.test.ts` (9).

## D-07 — фото прогресса: 3 ракурса, календарь, сравнение, time-lapse

- `src/engines/studios/photo-store.ts`: слот `front | back | side` в `StudioPhoto` /
  `StudioPhotoInput` (опционален — легаси без слота читается), `STUDIO_PHOTO_MAX_BYTES =
  700 КБ` + `estimatePhotoDataUrlBytes` (отказ до записи при > 700 КБ), сохранены
  `he_body_photos_v1`, лимит 60, очередь и контракт `{ ok: false, photos }`.
- `src/engines/studios/photo-progress.ts` (новый): `listPhotosBySlot`, `listPhotoDays`,
  `findStudioPhoto`, `compareStudioPhotos`, `buildTimeLapseFrames`,
  `buildPhotoCalendarMonth`, `listPhotoMonths`, подписи RU.
- UI: `StudioRecoveryMetabolicSection.tsx` — выбор слота для загрузки; `StudioWeeklyExtras.tsx`
  — расширенный `PhotoTimeline` (табы слотов, календарь по месяцам, чипы дат + два фото
  рядом, time-lapse Play/Пауза; при `prefers-reduced-motion` — ручной шаг без автопрокрутки;
  пустые состояния). `StudioWeeklyExtras.css` — scoped-классы `.tstudio-weekly-recovery-*`,
  календаря/чипов/сравнения/time-lapse на токенах `--ts-*`, 44px, без новых hex/rgb/
  градиентов/`!important`.
- `ProfileScreen_v2/diaries/WeightDiary/PhotoTimeline.tsx` не трогался.
- Тесты: `photo-progress.test.ts` (16), `recovery-photo-progress.test.tsx` (12).

## D-08 — пресеты таймеров

- `src/engines/studios/timer-presets.engine.ts` (новый): `TimerPreset` / `TimerStage`
  (`id, name, stages[{ label, durationSec, color?, kind? }], workSec, restSec, rounds?,
  sound?, vibrate?, updatedAt`), `listTimerPresets`, `saveTimerPreset` (upsert, имя
  непустое, длительности 1–3600 с, раунды 1–100, лимит 20, честная ошибка записи),
  `deleteTimerPreset`, `exportTimerPresetsJson` / `importTimerPresetsJson` (конверт
  `he_timer_presets` v1, round-trip, ошибки на битый JSON/чужой формат/невалидный пресет/
  превышение лимита без частичной записи), `buildTimerStages` (work/rest по раундам без
  хвостового отдыха), `timerPresetTotalSec`; хранение `he_timer_presets_v1`.
- UI `TimersTab.tsx`: секция «Мои пресеты» — сохранить текущий (имя), список с подписями/
  цветами этапов (токены), загрузить, удалить, textarea экспорт/импорт JSON, переключатели
  звук/вибрация (`aria-pressed`, 44px, без select/checkbox); `speak/beep/vibrate` реально
  учитывают переключатели; лимит/ошибки — `role="alert"`.
- `cardio-interval-presets.engine.ts` и `core/db.ts` не менялись (HIIT-протоколы — другой
  домен; хранение — localStorage с try/catch и честными ошибками записи).
- Тесты: `timer-presets.engine.test.ts`, `timers-presets-ui.test.tsx`.

## D-09 — недельный meal-plan + список покупок

- `IndividualPlan/meal-plan-engine.ts`: поля `recipe_scale`/`scale` в `MealItem`; модель
  недельного шаблона (`WeeklyPlanTemplate` / `WeeklyPlanDay` / `WeeklyPlanStore`),
  валидация дат/дней/позиций, read/write с read-back, CRUD
  (`create/update/delete/setActiveWeeklyPlanTemplate`), инвариант «не более одного
  активного», `getActiveWeeklyPlanTemplateForDate`, `resolveWeeklyPlanDayIndex`, чистая
  `buildWeeklyPlanDiaryAutofill` (включая `nextDay`); хранение `he_meal_plan_week_v1`.
- `planner-day-reconciler.ts`: `recipe_scale` в `ReconItem`; `normalizeRecipeScale`,
  `getRecipeScale`, `scaleRecipeMacros`, `applyRecipeScale` (идемпотентный абсолютный
  масштаб, по умолчанию 1); `rescaleItem` пропорционально обновляет `recipe_scale`;
  откаты кандидатов в `reconcileDay` восстанавливают и `recipe_scale` (без дрейфа).
- `planner-grocery-smart.ts`: экспортирован `AISLE_ORDER`; `mergeGroceryIngredients`
  (нормализация имён, г↔кг / мл↔л, несовместимые единицы — отдельными строками,
  `recipe_scale`/`scale`), `groupGroceryBySection`, `summarizeMergedGrocery`.
- `src/engines/shopping-list.engine.ts`: `shoppingUnitFamily`, `areShoppingUnitsCompatible`,
  `convertShoppingQty`; объединение совместимых единиц в `addShoppingItem`/
  `updateShoppingItem`/`importShoppingItems`; `mergeCompatibleShoppingItems`; JSON
  `exportShoppingListJson` / `parseShoppingListJson` / `importShoppingListJson`.
- UI `ShoppingListPanel.tsx`: JSON в экспорте/импорте (превью, валидация, пустой JSON),
  секции-сводка (`section-chip`, `data-section`/`section-label`), кнопка «Объединить
  одинаковые» (`merge-duplicates`), кнопки-чекбоксы 44px, без нативных checkbox/select.
- Тесты: `weekly-plan-template.test.ts`, `planner-grocery-merge.test.ts`,
  `shopping-list-merge-json.test.ts`, `shopping-list-sections-merge.test.tsx`.

## D-10 — плеер рутин мобильности/растяжки

- `src/engines/stretch-session.engine.ts`: слой рутин — `RoutineStep` (строго `time` XOR
  `reps`, валидация), `MobilityRoutine`, CRUD (`he_mobility_routines_v1`, лимит 30, 60
  шагов), `exportRoutineCsv` / `importRoutineCsv` (кавычки/переносы, ошибки с номером
  строки), `buildDefaultMobilityRoutine`, streak (`he_mobility_streak_v1`,
  `computeMobilityStreak`, `markRoutineDone`, `mobilityRoutineStreak`), чистая машина
  состояний плеера (`create/start/stop/pause/resume/toggle`, `tickRoutinePlayer`,
  `incrementRoutineReps`, `completeRoutineStep`, `nextRoutineStep`).
- UI: `WorkoutTimersPanel.tsx` — `MobilityRoutinePlayer` (выбор/загрузка рутины, текущий
  шаг/инструкция, обратный отсчёт или счётчик повторов +1/−1, старт/пауза/следующий/
  сделано/стоп, TTS `speechSynthesis` с тихим фолбэком и звуком ВЫКЛ по умолчанию,
  streak-бейдж, CSV импорт/экспорт), новая вкладка `routine`; плеер смонтирован в
  `StudioJointsExtras.tsx` (секция библиотеки протоколов).
- Тесты: дополнен `stretch-session.test.ts`, новый `workout-routine-player.test.tsx`.

## Файлы

- Новые: `recovery-baseline.engine.ts`, `photo-progress.ts`, `timer-presets.engine.ts`,
  тесты (см. выше).
- Изменены: `readiness.engine.ts`, `photo-store.ts`, `stretch-session.engine.ts`,
  `StudioRecoveryMetabolicSection.tsx`, `StudioWeeklyExtras.tsx/.css`, `TimersTab.tsx`,
  `WorkoutTimersPanel.tsx`, `StudioJointsExtras.tsx`, `IndividualPlan/meal-plan-engine.ts`,
  `planner-day-reconciler.ts`, `planner-grocery-smart.ts`, `shopping-list.engine.ts`,
  `ShoppingListPanel.tsx`.

## Проверки

| Команда | Результат |
|---|---|
| vitest (батчи волны 29, 12 файлов) | `B3: 4 files / 78 tests`, `B4: 4 files / 66 tests`, `B5: 4 files / 33 tests` — все passed (177 тестов) |
| регресс воркеров (sleep/hrv/readiness/photo-store, timers, routine, planner/shopping) | зелёные (см. отчёты воркеров: 168, 104, 169, 202) |
| `npx tsgo --noEmit -p tsconfig.json` | ошибок в файлах волны 29 нет (в прогоне были только: незавершённый на тот момент `src/core/reminders.ts` воркера D-13 и чужая WIP-ошибка `ProfileScreen_v2/ToolScreenShell.tsx(36,50)`) |
| `npm run verify:apk-design` | `OK: all APK design markers in place` |
| prettier `--check` (55 файлов волн 28–29) | `All matched files use Prettier code style!` |

## Остатки и риски

- Браузерный визуальный QA новых блоков (RecoveryBaselineCard, PhotoTimeline-слоты,
  пресеты таймеров, плеер рутин, секции списка покупок) не проводился в этой волне —
  jsdom-тесты + `verify:apk-design`; визуальный свип этих блоков входит в финальную волну 33.
- D-06: SRI=null без минутных стадий (источников нет); часть метрик Readiness v2 без
  источников в payload; `StudioExplainSheet` не расширялся (раскрывающийся блок «Почему так?»).
- D-07: `PhotoTimeline` в WeightDiary не менялся (слоты/календарь — в студийной ленте).
- D-09: `GroceryIngredientInput.amount` трактуется как база на 1× и умножается на
  `recipe_scale`; `MealItem.amount` — фактическая порция. `importShoppingListJson` по
  умолчанию переименовывает список в имя из JSON, если оно не занято (`applyName: false`
  отключает).
- D-10: TTS зависит от `speechSynthesis` (в jsdom/без API — тихий фолбэк); визуальный QA
  плеера не проводился (только jsdom).
