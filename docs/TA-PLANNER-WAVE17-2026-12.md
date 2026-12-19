# Планировщик ТА/стронга — волна 17: добавление упражнений из каталога, работающий safety-контур, честное оборудование, техника и аудит-фиксы (2026-12-19)

> Цель: после коммита волны 16 (`4599f2b0e`) продолжить доведение планировщика до топ-уровня:
> «＋ Упражнение из каталога» в сессию плана, действующий и реактивный safety-контур (гейт калибровки ПМ/пересборки
> остатка + видимые build-warnings), честный профиль «В поездке / минимум» и единая семантика спецснарядов,
> измеренный 0/10 боли, tempo плана и печать справочных блоков в карточке техники, а также исправление находок
> свежего explore-аудита (пересчёт проекционных mock-карточек, fallback гейта мезоцикла, единая политика
> planned sets/тоннажа, текст отчёта с нулевыми лифтами, edge-фиксы батч-правок).
>
> Источники: существующие движки/константы/справочники репозитория (без новых медицинских чисел/PMID).
> Интернет-обзор рынка 2026 (websearch/webfetch, доступ 2026-12-19, маркетинг вендоров — только ориентир по фичам):
> Boostcamp Program Builder (дублирование недели/дня, копирование упражнений из другого дня, порядок дней,
> названия фаз, повторяющиеся/периодизированные недели), Gript (разминочная лесенка как warm-up, калькулятор
> блинов, e1RM, RPE/RIR, progression suggestions), Ægir Iron (стронг-ивенты в собственных единицах — дистанция/время
> как первоклассные PR, цели в единицах ивента, ACWR без time/distance), Catalyst Athletics / Olympic Lifting AI
> (проценты привязаны к 1ПМ соревновательного лифта), Garage Gym Reviews/BarBend (обзоры приложений 2026).

## 1. Что сделано

### 1.1. «＋ Упражнение из каталога» в сессию плана (WS-A)

- `strength-sport-plan-edit.engine.ts`:
  - `searchAddableExercisesSS(query, limit?)` — детерминированный поиск по существующему каталогу SS
    (`listInstructionIds()`/`SS_EX_META`, имена/`exerciseWhy`/алиасы `EXERCISE_ALIAS_MAP`/`EXERCISE_ID_MAP`),
    пустой запрос — первые N по стабильному порядку (limit 12);
  - `addExerciseToSession(plan, loc, exerciseId)` — immutable-добавление упражнения в сессию в формате плана
    (`role: 'accessory'`; reps/rir/pct/tempo/rest через существующие `repsForSS/pctForSS/tempoForSS/restForSS/`
    `rirForWeek`; вес — через `resolveStrengthSportWeight` только при реальном ПМ (`basePmFallbackKey === null`),
    bodyweight — 0/pct 0, иначе вес 0 + честный warning «ПМ не задан — задай вес вручную»; `EVENT_META` для
    strongman-carry; `recomputeWeekTotals` + `refreshStrengthSportDerived`; дубль/неизвестный id/нет сессии → `error`;
    в `PlanEditResult` добавлены опциональные `exerciseName`/`added`). Вход не мутируется, без Date/random.
  - Edge-фиксы батч-правок: warning при fallback на первую сессию (день не найден в неделе); отдельное
    «Позже недель нет» для `scope='later'` на последней неделе; нормализованное глубокое сравнение no-op без учёта
    порядка ключей; `error` при дубле id в исходной сессии + обновление всех вхождений в целевой; warning
    «веса скопированы как есть (включая deload/taper)» при копировании в deload/taper-неделю.
- `StrengthSportPlanView.tsx`: блок `session-add` — кнопка `add-exercise` («＋ Упражнение», `type="button"`, ≥44px,
  `aria-label`, `aria-expanded`), панель `add-exercise-panel` (kit-input `add-exercise-search`, до 12 чипов
  `add-exercise-option` с именем и id, `add-exercise-close`, `add-exercise-empty`), статус
  `add-exercise-status role="status"` (ok/warn/err), undo через `rememberBeforeEdit`/`commitWholePlan`, сброс
  состояния при смене `plan.id`, взаимное закрытие с удалением/заменой; ключ карточки упражнения
  `${ex.id}-${exIdx}` (дубли id больше не коллизируют).
- Тесты: `ss-wave17-plan-edit-catalog.test.ts` (13), `ss-wave17-planview-safety-edit.test.tsx` (9).

### 1.2. Safety-контур, build-warnings и реактивность (WS-A, WS-C2)

- `StrengthSportPlanView.tsx`: блок `plan-build-warnings` («Предупреждения сборки/финализации», снимок
  `plan.buildWarnings`, дедуп с live по точному тексту, cap 6 + «ещё K», hint «снимок на момент сборки/правок;
  live-проверка — ниже») выше `plan-validation`; пустой снимок не рендерится.
- `StrengthPainAdvisoryCard.tsx` после успешного сохранения/сброса замера отправляет
  `window.dispatchEvent(new Event('he-ss-pain-updated'))`; PlanView подписан на `he-ss-pain-updated`,
  `storage` (ключ `SS_PAIN_LOG_KEY`) и `focus` с cleanup, `painTick` входит в зависимости memo `closedLoop`.
- При safety-блокерах (`safety_stop`/`safety_caution`) кнопки повышения `pm-calibration-apply` и `replan-run`
  дизейблятся с честным hint; осознанный inline-override `safety-override` → `safety-override-confirm`
  (`safety-override-ok`/`safety-override-cancel`) разблокирует действия; override сбрасывается при смене
  safety-блокеров/`plan.id`. Не-safety блокеры (низкий make и т.п.) действия не гейтят.
- `StrengthPainAdvisoryCard.tsx`: kit-кнопки `pain-during-zero`/`pain-morning-zero` («0 — боли нет», 44px,
  `aria-label`, `aria-pressed`) + фиксация значения при первом `onPointerDown`/`onKeyDown` слайдера из `null` —
  измеренный 0/10 достижим из «не заполнено» (ранее клик по левому краю при `value=0` не менял состояние);
  формат `SS_PAIN_LOG_KEY` не изменён.
- Тесты: `ss-wave17-planview-safety-edit.test.tsx`, `ss-wave17-pain-technique-ui.test.tsx`.

### 1.3. Честное оборудование и профили зала (WS-C1)

- `strength-sport-gym-profiles.engine.ts`: travel-пресет «В поездке / минимум» = `['dumbbell']` (без `'other'`,
  который означает спецснаряды); документирована семантика 5 чипов UI; `LEGACY_EQUIPMENT_ALIASES`
  (`specialty/sled/kettlebell/plate/band/suspension/smith/rope/strongman → other`, `db/dumbbells → dumbbell`) в
  `normalizeGymEquipment`; `gymProfileMatchesEquipment` сравнивает канонические наборы (`['barbell']` ≠
  `['barbell','specialty']`).
- `strength-sport-pool.engine.ts`: экспортированы `SS_SPECIALTY_EQUIPMENT` и `hasSpecialtyEquipment` (пустой/null —
  «доступно всё»); используется в `filterPool`/`resolveStrengthSportWeight`; без спецснарядов strong-упражнения
  проверяются по реальному снаряду каталога.
- `strength-sport-builder.engine.ts`: единый `hasSpecEquip = hasSpecialtyEquipment(input.equipment)` (починен
  `:1712` для `'specialty'`), гейт контест-инъекций спец-ивентов; `cond_day` без спецснарядов — `box_jump` с
  пометкой «без спецснаряда» (finalize не инжектит сани/покрышку).
- `StrengthUI.tsx`: подпись чипа «Прочее (спецснаряды: йок/камни/лог…)».
- Тесты: `ss-wave17-equipment-semantics.test.ts` (10), обновлён `ss-wave16-gym-profiles.test.ts` (legacy-алиасы,
  travel × дисциплины — нет немаркированных спец-ивентов).

### 1.4. Техника: tempo плана и печать справочных блоков (WS-C2)

- `StrengthTechniqueCard.tsx`: `PlanExerciseItem.tempo` (из `ex.tempo`, fallback — первый непустой `workSets[].tempo`),
  `resolvePlanInstruction` передаёт `{ restSeconds, tempo }`, `resolveFixedInstruction` принимает opts; строка
  `technique-plan-tempo` «Темп: …»; профильный `technique-tempo` получает темп плана.
- `strength-sport-exercise-instructions.engine.ts`: `formatExerciseInstruction` печатает «Отдых: N с» (если передан
  валидный rest) и секции «Биомеханика (справочник)» / «Целевая мышца (справочник)» по непустым полям в
  детерминированном порядке (только существующие данные справочников, без новых чисел/медданных).
- Тесты: `ss-wave17-technique-format.test.ts`, `ss-wave17-pain-technique-ui.test.tsx`.

### 1.5. Движковые фиксы аудита (WS-B)

- `strength-sport-derived.engine.ts`: прогноз пересчитывается до mock-карточек; проекционные `mockMeet` (без `week`)
  и `strongmanMock` (без `week`) пересобираются от нового `attemptMax` с сохранением strategy/entryTotalKg/
  eventIds/заметки и разминки при том же opener; неизменившаяся проекция не пересоздаётся; явная mock-неделя
  (`week != null`) работает как раньше — после калибровки ПМ/undo карточки «Mock-старт» согласованы с ПМ.
- `strength-sport-mesocycle.ts`: гейт учитывает `buildWarnings` только непустым массивом; пустой/битый →
  fallback на `validation.warnings`.
- `strength-sport-aggregates.ts` + `strength-sport-plan-history.engine.ts` + `strength-sport-log-progress.engine.ts`:
  общие `plannedSetsForExerciseSS`/`plannedTonnageForExerciseSS` (валидные workSets `weight>0, reps>0`, legacy-фолбэк
  `sets*reps*weight`, иначе 0); `recomputeWeekTotals`, `weekPlannedStats` и planned-агрегация используют их —
  единая политика planned sets/тоннажа; `formatLogProgressText` добавляет к строке лифта
  `план N сетов · тоннаж T кг · adherence P%` (включая zero-lift с `0%`).
- Тесты: `ss-wave17-engine-fixes.test.ts` (10); осознанно обновлён `ss-wave14-planview-integration.test.tsx`
  (`totalSets=0 ≠ пересчёт 2` — пересчёт недели идёт по `workSets`).

### 1.6. Ревью-раунд (P1/P2/P3 закрыты)

- **P1 finalize-спецснаряды:** `strength-sport-finalize.engine.ts` — `hasSpecEquip = hasSpecialtyEquipment(plan.inputSnapshot?.equipment)`:
  QL-инъекция `sandbag_carry` и cond-инъекции (`sled_push_sprint`/`tire_flip`) выполняются только при спецснарядах
  (без них — только рекомендация `condNote`, без захардкоженных весов 40/32); тем же гейтом закрыт grip-prehab
  (`plate_pinch` вес 5/dead_hang при хват-сетах > 12 в стронге) — без спецснарядов не инжектится, со спецснарядами —
  как раньше. Тесты: travel + `weeks:4/6`, QL, cond, grip-prehab.
- **P2 stale mock:** `strength-sport-derived.engine.ts` — при `mockMeetFromExplicitWeek → null` очищаются
  `mockMeetWarnings` и mock-rationale-строка (по префиксу; чужие строки не трогаются), аналогично для `strongmanMock`;
  явная mock-неделя предпочитает свежую разминку `next.snatchWarmup`/`next.cleanJerkWarmup`, старая переносится только
  при совпадении opener (P3).
- **P2 дубли `exerciseId`:** `PlanEditLoc.occurrence?: number` (0-based среди дублей id в сессии) в `plan-edit.engine.ts`;
  `StrengthSportPlanView.tsx` вычисляет occurrence карточки и передаёт в `applyExerciseToWeeks`/`removeExerciseFromPlan`;
  ключ подтверждения удаления `removeKey` разведён по occurrence (`replaceKey`/`data-replace-for` не менялись);
  без occurrence при дублях — прежняя ошибка «неоднозначна». Тесты: импорт-подобная сессия с двумя `back_squat` —
  удаление/применение со второй карточки работает (UI + движок).
- **P3 агрегаты:** `plannedTonnageForExerciseSS` — если `workSets` массив (в т.ч. `[]`), тоннаж только по нему (`[] → 0`),
  legacy-фолбэк `sets*reps*weight` только без массива; согласовано с `plannedSetsForExerciseSS`.
- **P3 EVENT_META:** `addExerciseToSession` заполняет `distanceM`/`timeCapS` из `EVENT_META` для любого event-упражнения
  (как builder), не только carry (`tire_flip`/`conan_wheel`/`atlas_stone_load` — тест против builder-эталона).
- **P3 боль/сброс:** «Сбросить замер» в `StrengthPainAdvisoryCard.tsx` больше не шлёт `he-ss-pain-updated` и не трогает
  сохранённую запись до «Сохранить отметку» (+ hint `pain-reset-note`); событие — только после успешного сохранения.
- **P3 legacy-оборудование:** `StrengthSportConstructor.tsx` нормализует гидратируемое оборудование (план/снапшот/профиль/
  boot-персист) через `normalizeGymEquipment` (пустой канон — исходный список сохраняется, `['bodyweight']` не затирается),
  `strength-sport-split-patterns.ts` использует `hasSpecialtyEquipment` (без цикла импортов).
- Тесты: `ss-wave17-review-fixes.test.ts` (16), `ss-wave17-split-patterns.test.ts`, `ss-wave17-pain-reset-equipment.test.tsx`;
  осознанно обновлены `ss-wave16-planview-edit.test.tsx` (дубли id), `ss-wave17-pain-technique-ui.test.tsx` (событие при reset).

### 1.7. Тесты, CI, e2e, документация

- Новых тест-файлов волны 17 — 9 (`ss-wave17-*.test.ts(x)`: 6 движковых + 3 UI); CI-шаг «Run TA/Strong planner
  regression tests» расширен с 74 до **83** файлов; `e2e/ta-planner-smoke.mjs` — новая проверка панели
  «＋ Упражнение» (кнопка, поиск «присед», варианты каталога, закрытие без правки плана).
- Прогоны: полный `npm run test:ta` — **272 файла / 3346 тестов passed**, exit 0 (движковых тест-файлов 185, UI — 87).

## 2. Проверки (финальный снапшот волны 17)

- `npm run test:ta` — **272 файла / 3346 тестов passed**, exit 0.
- `npm run type-check` — **exit 0**, 0 ошибок (в зоне strength-sport 0 ошибок; в ходе работы чужие незакоммиченные правки
  другой сессии в `src/ui/screens/TrainingScreen_parts/*` периодически давали exit 2 — к финалу исправлены другой сессией,
  на снапшоте `verifier` снова exit 0).
- `npm run verify:apk-design` — `[check-apk-markers] OK: all APK design markers in place.`
- `node scripts/check-apk-workflow.mjs` — `[check-apk-workflow] OK: гейты по env, пути keystore совпадают с gradle.`
- `node e2e/ta-planner-smoke.mjs` (vite dev) — `OK (vite dev): TA plan flow ... passed, 0 page/React errors.`, exit 0
  (включая интерактив панели «＋ Упражнение»).
- Prettier по 36 изменённым/новым файлам зоны и доков — `All matched files use Prettier code style!`; `git diff --check`
  по зоне и докам — 0.
- Независимый `reviewer`: 1 P1 (finalize-инъекции спец-упражнений без спецснарядов), 2 P2 (stale `mockMeetWarnings`/
  rationale; дубли `exerciseId` в импортированной сессии) и 5 P3 — все закрыты ревью-раундом (§1.6). Независимый `verifier`:
  **PASS** — зона 36 файлов соблюдена, решающие гейты воспроизведены (`test:ta` лог 272/3346/EXIT 0, `type-check` exit 0,
  APK/workflow/e2e OK, Prettier 36 clean), независимый прогон 9 новых `ss-wave17-*` — **77/77 passed**, счётчики 174/185/34/87
  сходятся с доками.

## 3. Осталось / осознанные ограничения

- Вне объёма волны 17 (осознанно, как и ранее): i18n (RU-only как BB-Auto); официальные данные федераций/Robi/
  BVDG/рекорды — «нет данных»; CV/облако-коучинг/LLM; дублирование целой недели/дня и копирование упражнения из
  другого дня (идеи Boostcamp — кандидаты следующих волн); «повторить тренировку» в раннере; экспорт «план vs факт»
  CSV/HTML.
- `addExerciseToSession` добавляет упражнение как `accessory` и считает вес параметрическим резолвером builder;
  при отсутствии реального ПМ — вес 0 + warning «ПМ не задан — задай вес вручную» (без выдуманных чисел).
- Локальные проверки `other/specialty` унифицированы в pool/builder/finalize/split-patterns (`hasSpecialtyEquipment`);
  в `strength-sport-season-planner.engine.ts`/`strength-sport-ss-selector.engine.ts`/`strength-sport-exercise-replace.engine.ts`
  остались собственные проверки токенов (замены нормализуют `other → specialty` — поведение согласовано). Финализатор:
  `cond_day` в no-specialty — `box_jump`; QL/cond/grip-prehab инъекции гейтятся `hasSpecEquip` (P1 ревью-раунда).
- В weightlifting/hybrid с `['dumbbell']` существующий P1-фолбэк пула по-прежнему возвращает штанговые олимпийские
  движения ради непустых сессий (сохранено поведение теста `ss-wave15`); strongman-часть честно режется/заменяется.
- `refreshStrengthSportDerived` по-прежнему мутирует переданный `plan` (как и было), не трогая `weeksData`/`workMax`;
  проекция при неполных ПМ остаётся прежней.
- `collectPlanExercises` в карточке техники берёт первое вхождение id — tempo более позднего дубля того же
  упражнения не подхватывается; панель замены упражнения на дублях id использует `replaceKey=week:day:id` (общая на
  оба вхождения; «Удалить»/«В недели» occurrence-адресуются) — известное ограничение; `plan-build-warnings` — снимок
  на момент сборки/правок (после ручных правок гейт мезоцикла использует его до пересборки/финализации — live-проверка
  показывается рядом); снятая stale mock-rationale строка не восстанавливается сама при возврате веса (mockMeet при этом
  возвращается; `mockMeetWeek` сохранён).
- Калибровка ПМ/закрытый цикл — advisory (не пересчитывает веса недель); `safety.caution` консервативно блокирует;
  MeetDay reload не вычитает простой; ACWR `null` при <7 активных днях; e2e только vite dev.
- Предсуществующие чужие падения BB source-guard (`bb-auto-audit-2026-10-p0`, `bb-taper-pro3-e6/e8/e9/e12b`) на
  неизменённых файлах HEAD — не наша зона; чужие незакоммиченные правки других сессий в `TrainingScreen_parts/*`
  временно давали exit 2 общему `npm run type-check` (к финалу исправлены, итог exit 0; в зоне strength-sport 0 ошибок).
- Волна 17 закоммичена — `a668a4da7` (36 файлов, +5267/−258; пуш не выполнялся). Волна 18 — изменения в рабочем
  дереве, см. `docs/TA-PLANNER-WAVE18-2026-12.md` (дублирование недели/дня и копирование упражнения, прошлые значения
  в раннере и пропущенные сеты, экспорт «план vs факт» CSV/HTML, `planTempo` отдельно от методического cue,
  occurrence для всех правок, реальный индекс недели, safety с критериями возврата, гейт `hammer_curl`, погасание
  проекционных mock-карточек при нулевых ПМ).
