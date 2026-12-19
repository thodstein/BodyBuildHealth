# Планировщик ТА/стронга — волна 16: батч-правки плана, глубина техники, профили зала, аудит-фиксы (2026-12-19)

> Цель: после коммита волны 15 (`4a5845a74`) продолжить доведение планировщика до топ-уровня:
> батч-редактирование плана (применить упражнение к другим неделям, удалить упражнение), глубина
> карточки техники из существующих справочников (`EXERCISE_BIOMECHANICS_DB`/`TARGET_MUSCLE_DB`),
> профили зала/поездки (именованные наборы оборудования + синк-ключ), плюс исправление находок свежего
> аудита (build-warnings для гейта мезоцикла, дельта-синк ПМ мастера, читаемый closed-loop с учётом
> боли/флагов, adherence с пропущенными упражнениями, честный зелёный без замера утра, MeetDay allowance,
> сброс/пересчёт ACWR).
>
> Источники: существующие движки/константы/данные репозитория; справочные значения биомеханики/мышц — только
> копируются из уже существующих `src/data/exercise-biomechanics-db.ts`/`src/data/target-muscle-db.ts` и их
> маппинга `src/data/exercise-id-mapping.ts` (без новых чисел/PMID). Интернет-обзор рынка 2026 (поиск
> DuckDuckGo, доступ 2026-12-19): Boostcamp Program Builder (многонедельные/повторяющиеся программы, RPE/%1RM,
> суперсеты), Hevy Trainer (план от целей/расписания/оборудования), FitNet Exercise Biomechanics Database
> (суставные нагрузки/EMG/cues как справочник) — только ориентир по фичам (маркетинг вендоров); часть поиска
> лимитировалась.

## 1. Что сделано

### 1.1. Батч-редактирование плана (WS-W1)

- Новый чистый immutable-движок `strength-sport-plan-edit.engine.ts`:
  - `applyExerciseToWeeks(plan, loc, scope: 'all' | 'later')` — копирует исходное упражнение (все поля и
    `workSets`/`warmupSets`: вес/pct/reps/RIR/tempo/restSeconds/comment/dupLabel/character) в то же упражнение
    (`exerciseId`) в соответствующих сессиях других недель (scope `later` — недели > исходной, `all` — все
    остальные); ищет сессию того же `day` (fallback — первая сессия недели); отсутствующие в неделе упражнения
    пропускает с warning (новых упражнений не создаёт); `recomputeWeekTotals` только изменённых недель +
    `refreshStrengthSportDerived`; no-op с warning при совпадении; `changedWeeks`, `warnings`, `error`;
    вход не мутируется, без Date/random.
  - `removeExerciseFromPlan(plan, loc)` — удаляет упражнение из сессии; отказ, если это единственное упражнение
    сессии; warning, если упражнение больше не встречается в плане; пересчёт totals + derived; immutable.
- `StrengthSportPlanView.tsx`: блок действий упражнения `data-ss="ex-actions"` (flex-wrap) — кнопки
  `apply-weeks` («⇅ В недели», 44px, `aria-label`) и `remove-exercise` («🗑 Удалить») с inline-подтверждением
  (`remove-exercise-confirm` → `remove-exercise-ok` / `remove-exercise-cancel`, без `window.confirm`),
  undo через `rememberBeforeEdit`/`commitWholePlan`, честные сообщения (успех/повтор/no-op/квота/ошибка),
  взаимное закрытие панели замены и сброс подтверждения при смене `plan.id`.
- Тесты: `ss-wave16-plan-edit.test.ts` (8 тестов движка), `ss-wave16-planview-edit.test.tsx` (6 UI-тестов).

### 1.2. Глубина карточки техники (WS-W2)

- `strength-sport-exercise-instructions.engine.ts`: в `SSExerciseInstruction` добавлены опциональные
  `biomech` (категория, сложность, CNS, риск, нагрузка на суставы, первичные/вторичные мышцы, стабилизаторы,
  ROM, techniqueCues, substitutions — копия существующей записи `EXERCISE_BIOMECHANICS_DB` через
  `EXERCISE_ID_MAP`) и `targetMuscle` (название, группа, MMC, cues, ошибки — через существующий
  `getTargetMuscleForExercise`); покрытие — **31/99** id с биомеханикой и **22/99** с целевой мышцей,
  остальные — честный `null`. `getExerciseInstructions(id, opts?: { restSeconds?: number; tempo?: string })`
  — опциональные rest/tempo из плана (без opts поведение байт-в-байт), кэш/вход не мутируются;
  `formatExerciseInstruction` не расширялся.
- `StrengthTechniqueCard.tsx`: блоки `data-ss="technique-biomech"` («Биомеханика (справочник)»: категория/
  сложность/CNS/риск, суставы >0 `колено 7/10 · …`, мышцы, стабилизаторы, ROM, до 4 cues, замены, пометка
  «справочник приложения, ориентир»), `data-ss="technique-target-muscle"` (MMC, до 3 cues, до 2 ошибок) и
  `data-ss="technique-rest"` («Отдых: N с»); пустые блоки не рендерятся.
- Тесты: `ss-wave16-technique-depth.test.ts` (новый, точное совпадение со справочниками, 99-id инварианты,
  opts/кэш/иммутабельность), +4 UI-теста в `ta-technique-search-ui-2026-12.test.tsx`.

### 1.3. Профили зала и поездки (WS-W3)

- Новый движок `strength-sport-gym-profiles.engine.ts`: `SS_GYM_PROFILES_KEY = 'he_ss_gym_profiles_v1'`,
  `SS_EQUIPMENT_VALUES` (barbell/dumbbell/machine/cable/other), встроенные пресеты «Полный зал»,
  «Только штанга», «В поездке / минимум» (dumbbell+other), детерминированные id `gp_<hash(name)>_<n>`;
  чистые `sanitizeGymProfileName`, `normalizeGymEquipment`, `upsertGymProfile` (защита builtin id/имён,
  лимит 20, дубли/пустое оборудование), `deleteGymProfile`, `loadGymProfiles`/`saveGymProfiles` (битый JSON →
  [], квота → честный `false`), `gymProfilesForDisplay`, `gymProfileMatchesEquipment`, `equipmentForGymProfile`.
- `StrengthSportConstructor.tsx`: блок `data-ss="gym-profiles"` в карточке «Оборудование и здоровье» —
  чипы профилей (`type=button`, `aria-pressed`, 44px), применение к equipment-состоянию (попадает в сборку),
  «Сохранить текущий набор» (kit-input с `aria-label`, maxLength 40) с честным статусом квоты, удаление
  пользовательских с inline-подтверждением («Удалить?» → «Да»/«Отмена»).
- `strength-sport-storage.ts`: `'he_ss_gym_profiles_v1'` добавлен в `SS_CLOUD_SYNC_KEYS`; тест
  `ss-wave14-io-cloud-misc.test.ts` обновлён.
- Тесты: `ss-wave16-gym-profiles.test.ts` (22 теста движка, включая сборку планов для всех встроенных профилей
  в weightlifting/strongman/hybrid с непустыми сессиями), `ss-wave16-gym-profiles.test.tsx` (5 UI-тестов).

### 1.4. Фиксы свежего аудита (WS-W4, WS-W5)

- **Build-warnings и гейт мезоцикла:** в `StrengthSportPlan` добавлено `buildWarnings?: string[]` (снимок
  предупреждений сборки/финализации, не перезаписываемый live-валидацией); `builder` сохраняет снимок,
  `finalize` мержит/обновляет без дублей, `derived` не трогает; `strength-sport-mesocycle.ts` гейтит прогрессию
  по `buildWarnings ?? validation.warnings` (порог >4 и fallback старых планов прежние) — live-валидация больше
  не меняет смысл гейта.
- **Дельта-синк ПМ мастера:** `StrengthSportConstructor.onUpdatePlan` синхронизирует `workMax`/`userWorkMaxKeys`
  мастера только по ключам, изменившимся между предыдущим `plan.workMax` и новым планом — несохранённые ПМ
  с шага «Параметры» не затираются, калибровка ПМ синкается, кросс-мезо прогрессия не даёт двойного прогресса.
- **Closed-loop честность:** `strength-sport-closed-loop.engine.ts` — `label` у элементов и `blockerLabels`
  (русские подписи: «низкий make: Рывок», «зона ≥90%: низкий make», «объём 7д упал», «чек-ин: низкая
  готовность»), опция `safety` (stop → блокирует и «Стоп по безопасности/боли…»; caution → warn и консервативно
  блокирует; ok/null — без изменений). `StrengthSportPlanView` читает сохранённую отметку боли
  (`SS_PAIN_LOG_KEY`, плоский формат и `{input, flags}`): красная боль/hard red flags → stop, жёлтая → caution;
  в UI выводятся `blockerLabels` вместо сырых id; `pmAppliedNote` сбрасывается при внешней смене плана.
- **Adherence с пропущенными упражнениями:** `log-progress.engine.ts` добавляет в `lifts` плановые упражнения
  с `plannedSets > 0` и нулём факта (`attempts/made: 0`, `makePct: null`, `plannedSets/plannedTonnageKg`,
  `adherencePct: 0`, `byWeek: []`), детерминированная сортировка; общий `plannedSetsForExerciseSS`
  (фолбэк `sets` при отсутствии `workSets`) для `weekPlannedStats` и planned-агрегации (legacy-паритет).
- **Боль без замера утра:** `assessPainSS` при `during ≤5` и незаполненном утре остаётся `green`, но текст/
  совет явно говорят «утро не замерено, прогрессию решай осторожно»; в `StrengthPainAdvisoryCard` у каждого
  слайдера кнопка «Сбросить замер» (44px) возвращает `null` («не заполнено»), формат `SS_PAIN_LOG_KEY` не изменён.
- **MeetDay allowance:** `setAllowanceMode` при смене 2:00↔1:00 клампит `timerElapsedSec` (если `elapsed` больше
  или равен новому лимиту — база сбрасывается в 0 и таймер стартует новый лимит; иначе дедлайн пересчитывается
  под новый лимит) — нет ложного «Время вышло» и «Старт» работает (уточнено в ревью-раунде для running, §1.5).
- **ACWR/дневник:** `useStrengthSportWizard` пересчитывает/сбрасывает `diaryLoad`/`acwr` при событиях дневника
  (`he-workout-finished`, `he-workout-log-updated`, `storage` по ключам дневника/sRPE/HRV) и при пустом
  дневнике честно отдаёт `null` (без залипших старых значений); подпись в конструкторе — «кг тоннажа».
- Тесты: `ss-wave16-build-warnings-closed-loop.test.ts`, `ss-wave16-constructor-planview-audit.test.tsx`,
  `ss-wave16-audit-misc.test.ts`, `ss-wave16-misc-ui.test.tsx` (новые); обновлены осознанно
  `ss-wave15-planview-runner.test.tsx`, `ta-log-progress-2026-12.test.ts`, `ss-wave14-io-cloud-misc.test.ts`,
  `ss-wave15-safety-advisory.test.ts`, `use-strength-sport-wizard.test.tsx`.

### 1.5. Ревью-раунд (P2/P3 закрыты)

- **P2 MeetDay running-allowance:** `setAllowanceMode` в ветке `timerRunning` при `elapsed >= allowance` сбрасывает
  базу в 0 и перезапускает лимит (`base = elapsed >= allowance ? 0 : elapsed; now + (allowance - base)*1000`) —
  смена 2:00→1:00 на ходу при elapsed 90с не даёт ложного «Время вышло»; тест.
- **P3 closed-loop safety:** `savedPainSafetySS` в PlanView маппит зелёную боль без замера утра (`nextMorning010`
  не задан) и мягкий красный флаг (`assessRedFlagsSS().active`, напр. `jointClickPain`) в `caution` («утро не
  замерено…» / «красный флаг: …»); red-боль/hard-флаги — `stop`; полностью зелёная с утром без флагов — без
  изменений; UI-тесты.
- **P3 `assessPainSS`:** `weeksRising` включён в `tested` — ввод только `{weeksRising:true}` даёт `yellow` «боль
  растёт от недели к неделе» (ранее `not_tested`); тесты.
- **P3 stale HRV:** `useStrengthSportWizard` сбрасывает `hrv` в `null` при отсутствии `he_hrv_log`, <7 значений,
  не-массиве/битом JSON; валидный отчёт ставится как раньше; тест.
- **P3 provenance ПМ при калибровке:** `onUpdatePlan` объединяет ключи мастера ∪ `snapKeys` ∪ `changedKeys`
  (`userWorkMaxKeysOf(merged, union)`), не теряя несохранённые пользовательские ключи; тест.
- **P3 гейт мезоцикла/миграция:** гейт использует только массивы (`Array.isArray(buildWarnings)` → fallback
  `validation.warnings` → `[]`), `migratePlan` сбрасывает не-массивный `buildWarnings` в `undefined`; тесты.
- **P3 облачный синк:** `he_ss_pain_log_v1` добавлен в `SS_CLOUD_SYNC_KEYS` и `REQUIRED_KEYS`-гард; тест.

### 1.6. Тесты, CI, e2e, документация

- Новых тест-файлов волны 16 — 9 (`ss-wave16-*.test.ts(x)`); CI-шаг «Run TA/Strong planner regression tests»
  расширен с 65 до **74** файлов.
- Итог зоны: движковых модулей **174** (+2: plan-edit, gym-profiles), engine-тестов **179**, UI-файлов **34**
  (29 `.tsx` + 5 `.ts`), UI-тестов **84**; полный прогон зоны **263 файла / 3267 тестов passed**.
- e2e `e2e/ta-planner-smoke.mjs` — прогон vite dev OK, 0 page/React errors (с 390px-проверкой overflow).

## 2. Проверки (финальный снапшот волны 16)

- `npm run test:ta` — **263 файла / 3267 тестов passed**, exit 0.
- `npm run type-check` — **exit 0**, диагностик нет (в зоне strength-sport 0 ошибок; на финальном снапшоте
  чужие arm-ошибки также отсутствуют).
- `npm run verify:apk-design` — `[check-apk-markers] OK: all APK design markers in place.`
- `node scripts/check-apk-workflow.mjs` — `OK: гейты по env, пути keystore совпадают с gradle.`
- `node e2e/ta-planner-smoke.mjs` (vite dev) — `OK (vite dev): TA plan flow ... passed, 0 page/React errors.`
- Prettier по 35 изменённым/новым `.ts/.tsx/.mjs/.yml` файлам зоны — clean; `git diff --check` по зоне — 0.
- Независимый `verifier`: **PASS** — зона 40 файлов (28 tracked + 12 новых), все гейты воспроизведены, независимый
  прогон 9 новых `ss-wave16-*` файлов — 86/86 passed; 2 косметические неточности доки исправлены.
- Независимый `reviewer`: P1 нет; 1 P2 (MeetDay running-allowance) и 6 P3 (closed-loop safety для зелёной
  без утра/мягкого флага, `weeksRising` в `tested`, stale HRV, provenance ПМ при калибровке, тип `buildWarnings`
  в гейте/миграции, `he_ss_pain_log_v1` в синке) закрыты ревью-раундом (§1.5).

## 3. Осталось / осознанные ограничения

- `npm run type-check` на финальном снапшоте — **exit 0**; в зоне strength-sport ошибок нет (чужие незакоммиченные
  правки других сессий в `src/engines/arm/*` в ходе работы периодически ломали общий tsc — не наша зона).
- Предсуществующие (не наши) падения BB source-guard-тестов на неизменённых файлах HEAD:
  `bb-auto-audit-2026-10-p0.test.ts`, `bb-taper-pro3-e6/e8/e9/e12b.test.ts` (не чинились).
- Калибровка ПМ/закрытый цикл — advisory: `applyWorkMaxSuggestions` обновляет ПМ/`userWorkMaxKeys` (и мастер),
  но не пересчитывает веса недель; `safety.caution` (жёлтая боль/флаги) консервативно блокирует повышение;
  отметка боли читается PlanView при пересчёте memo `[plan, sessionLogs]` (после сохранения в карточке на другом
  шаге обновится при возврате/ремаунте/смене плана).
- `getExerciseInstructions` с `opts` не меняет `formatExerciseInstruction` (копирование текста без
  справочных блоков); биомеханика/мышцы — только существующие данные репозитория (31/99 и 22/99, остальные
  честно `null`), не медицинские нормы.
- Профили зала: `normalizeGymEquipment` знает 5 значений чипов UI (`barbell/dumbbell/machine/cable/other`);
  импортированные планы с иными значениями оборудования (`specialty`/`sled`/`bodyweight`) при применении
  профиля получают набор профиля.
- Пакетные правки: apply-to-weeks копирует и deload/taper-недели без отдельной оговорки (явное действие
  пользователя, undo доступен); «добавить упражнение из каталога» в UI не входило (замена/циклы/ручная правка).
- Живая валидация `plan.validation` — структурная; build/finalize предупреждения теперь отдельно в
  `buildWarnings` (гейт мезоцикла использует их; в UI-блоке «Проверка плана» показывается live-структура).
- MeetDay после reload продолжает с сохранённого elapsed (время простоя вне страницы не вычитается); ACWR
  `null` при <7 активных днях в 28-дневном окне; i18n RU-only; официальные данные федераций/Robi/BVDG/рекорды —
  «нет данных»; CV/облако-коучинг/LLM — вне объёма; e2e только vite dev.
- Волна 16 закоммичена — `4599f2b0e` (40 файлов, +5686/−150; пуш не выполнялся). Волна 17 — изменения в рабочем
  дереве, см. `docs/TA-PLANNER-WAVE17-2026-12.md` (добавление упражнения из каталога, работающий safety-контур,
  честное оборудование, tempo/печать техники, движковые фиксы аудита).
