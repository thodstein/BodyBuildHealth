# Полный аудит и план исправлений ПЛ-авто (Пауэрлифтинг — авто-планировщик)

**Дата:** 2026-11-29  
**Статус:** На согласовании у пользователя (код не изменён до подтверждения плана)  
**Охват:** `src/ui/screens/SRCBBScreen.tsx`, `src/ui/screens/SRCBBScreen_parts/*`, `src/ui/screens/TrainingScreen_parts/PlannerPlAuto.tsx`, `src/ui/screens/TrainingScreen_parts/planner-bridge.ts`, `src/engines/lms/*`

---

## 1. Ключевой инвариант пользователя

> **«Любое изменение плана тренировок / авторского цикла должно происходить ТОЛЬКО по явному согласованию с пользователем. Никаких скрытых авто-модификаций, тихих подмен весов/объёма/упражнений или обхода гейта согласия. Багов быть не должно: ни одной неработающей или неправильно работающей функции.»**

В движке `buildLMSPlan` (`src/engines/lms/lms-builder.engine.ts:2601-2636`) уже заложен архитектурный гейт `needsSourceMutation` (`requireSourceChangeConsent` + `sourceChangeConsent` + `blockedSourceChanges`), однако проведённый аудит показал, что **UI и обёртки сезона/межсоревновательного блока принудительно обходят этот гейт**, передавая `sourceChangeConsent: true, requireSourceChangeConsent: true`, а внешние мосты (`planner-bridge`), фоновые данные профиля и режимы авторегуляции мутируют план без запроса подтверждения. Кроме того, выявлен ряд критических функциональных багов (`P0`/`P1`/`P2`).

---

## 2. Реестр найденных проблем (по приоритетам P0 → P1 → P2)

### Блок A. Нарушения правила «Изменение плана — только по согласованию с пользователем» (Consent Violations)

#### [P0-C1] Принудительный обход гейта `sourceChangeConsent` во всех точках сборки ПЛ-авто
- **Где:**
  - `src/ui/screens/SRCBBScreen.tsx:1049-1050` (`buildSrc`: `sourceChangeConsent: true, requireSourceChangeConsent: true`)
  - `src/ui/screens/SRCBBScreen.tsx:1149-1150` (`buildSrcMacrocycle`: `sourceChangeConsent: true, requireSourceChangeConsent: true`)
  - `src/engines/lms/lms-season.engine.ts:242-243` (`buildSeasonPlan`: `sourceChangeConsent: true, requireSourceChangeConsent: true`)
  - `src/engines/lms/lms-comp-gap.engine.ts:207-208` (`buildCompGapPlan`: `sourceChangeConsent: true, requireSourceChangeConsent: true`)
- **Суть проблемы:**  
  В `lms-builder.engine.ts:2601-2636` проверка `const allowSourceMutation = !input.requireSourceChangeConsent || Boolean(input.sourceChangeConsent)` создана специально для того, чтобы без явного согласия пользователя авторский цикл строился **строго по оригинальной таблице автора (`strictSource`)**, а все запрошенные модификации возвращались в `out.blockedSourceChanges` для показа и подтверждения. Из-за хардкода `sourceChangeConsent: true` во всех 4 точках вызова гейт полностью отключён, и `blockedSourceChanges` всегда пуст.
- **Воспроизведение:**  
  Выбрать любой авторский цикл в ПЛ-авто и нажать «Построить тренировочный план» — цикл сразу модифицируется без единого вопроса о согласии.
- **Как исправляем:**  
  1. Ввести явное состояние согласия пользователя на модификацию исходного цикла (`sourceChangeConsent: boolean`, по умолчанию `false`, либо гранулярное согласие на список предложенных изменений).
  2. Передавать `requireSourceChangeConsent: true, sourceChangeConsent` в `buildLMSPlan`, `buildSeasonPlan`, `buildCompGapPlan`.
  3. Когда `out.blockedSourceChanges.length > 0` (или когда пользователь включает модификаторы, требующие мутации авторского цикла), показывать явный баннер/модалку согласования **«Согласование изменений авторского плана»** с полным перечнем изменений (`blockedSourceChanges`: какие недели/упражнения/проценты/объём будут изменены и почему) и кнопками:
     - **«Оставить авторский план без изменений»** (строгий оригинал)
     - **«Согласовать и применить изменения»** (пересборка с `sourceChangeConsent: true`).

---

#### [P0-C2] Скрытая авто-инъекция модификаторов из профиля, ACWR, готовности и слабых мест в `buildSrc` и `seasonBuildOpts`
- **Где:**
  - `src/ui/screens/SRCBBScreen.tsx:246-247` (`weakPoints` инициализируется из `_profPL.weakPoints` при загрузке экрана)
  - `src/ui/screens/SRCBBScreen.tsx:1048, 1052, 1068-1071` (`buildSrc` молча передаёт `weakPoints`, `currentReadiness: linked.readiness?.recovery`, `acwrZone: acwrData.zone !== 'optimal' ? acwrData.zone : undefined`, `recovery`, `nutrition`, `equipment`, `focusLift`, `volumeGoal`)
  - `src/ui/screens/SRCBBScreen.tsx:2639-2648` (`seasonBuildOpts` молча передаёт `weakPoints`, `plWeakPoints`, `equipment`, `recovery`, `nutrition`, `currentReadiness`, `acwrZone`)
- **Суть проблемы:**  
  Даже если пользователь ничего не трогал в настройках и просто выбрал цикл и нажал «Построить», в `buildLMSPlan` автоматически улетают:
  1. `weakPoints` из старого профиля → в дни автора вставляются дополнительные упражнения (`[Слабое место]`).
  2. `acwrData.zone` из фонового `sRPE` дневника → если зона `danger`/`caution`/`underload`, все веса и подходы цикла умножаются на коэффициенты ACWR.
  3. `linked.readiness?.recovery` → если утренняя готовность `< 60`, веса и объём всего многонедельного цикла режутся при сборке.
  4. `recovery` / `nutrition` / `equipment` / `focusLift` / `volumeGoal` → меняют подходы, проценты или заменяют соревновательные движения (например, при `equipment.rack === false` присед заменяется на жим ногами во всём цикле!).
- **Воспроизведение:**  
  Иметь в профиле сохранённую слабую группу или `sRPE` в зоне `caution`, открыть ПЛ-авто и собрать цикл Шейко / Верхошанского — план сразу содержит чужие упражнения и изменённые веса без ведома пользователя.
- **Как исправляем:**  
  1. Разделить сборку на **«Чистый авторский цикл»** (по умолчанию при сборке без согласованных модификаций) и **«Адаптации плана (требуют согласования)»**.
  2. Фоновые метрики (`acwrZone`, `currentReadiness` на уровне сборки всего цикла, `weakPoints` из профиля) **не применяются автоматически** к сборке цикла без явного включения и согласования пользователем.
  3. Любая активная адаптация перед применением к плану проходит через диалог/панель согласования с показом точного списка того, что изменится в плане.

---

#### [P0-C3] Безусловное изменение и пересборка плана через `planner-bridge` (`applyExternal`) без согласия пользователя
- **Где:**
  - `src/ui/screens/SRCBBScreen.tsx:1688-1703` (`useEffect` на `subscribePlannerApply` + `consumePendingApply` при монтировании)
  - `src/ui/screens/SRCBBScreen.tsx:2086-2314` (`applyExternal(p: PlannerApplyPayload)`)
- **Суть проблемы:**  
  Любой клик в калькуляторах «Интеллект тренировки» (`LiftMasterCard`, `DiagnosticsHub`, `UnifiedIntelligenceHub`, `QualityHub`, `JointMasterCard`, `PeriodizationDesignerTab`, `DeloadSchedulerTab`, `PeakingCommandCenterTab`, `AttemptStrategyTab`) вызывает `applyToPlanner(payload)`.  
  В `SRCBBScreen.tsx` функция `applyExternal` **мгновенно и без подтверждения**:
  - меняет `pmSquat` / `pmBench` / `pmDead` / `exercisePMs` и вызывает `buildLMSPlan` (`kind: 'pm'`);
  - добавляет слабые точки/лимитеры/диагностику/блокировку ортопедических паттернов и сразу пересобирает `builtSrc` (`kind: 'weakpoints'`, `'limiter'`);
  - включает оверлеи `priAdjust`, `tempoAdjust`, `rirShiftAdjust`, `peakAdjust` (`kind: 'pri'`, `'tempo'`, `'rir'`, `'peak'`);
  - мутирует недели плана через `applyDeloadToPLPlan` (`kind: 'deload'`);
  - переключает `selectedCycleId` и полностью перезаписывает `builtSrc` новым циклом (`kind: 'cycle'`).
  Более того, если пользователь нажал кнопку в калькуляторе на другой вкладке, при переходе в ПЛ-авто `consumePendingApply()` молча перестраивает его текущий план!
- **Воспроизведение:**  
  Нажать любую кнопку «Применить в план» в `LiftMasterCard` или `DiagnosticsHub` — план в ПЛ-авто молча пересобирается или меняет цикл без показа превью изменений и без подтверждения в самом плане.
- **Как исправляем:**  
  Перевести приём внешних команд `planner-bridge` в двухшаговый режим с обязательным согласованием (`pendingExternalPayload`):
  1. При приходе `PlannerApplyPayload` план **не мутируется сразу**.
  2. В ПЛ-авто открывается заметная карточка согласования **«Запрос на изменение плана из инструмента: {p.label}»** с точным описанием: что именно изменится (какие ПМ, какие упражнения добавятся/заменятся, какие недели станут разгрузочными, какой множитель объёма/RIR применится или на какой цикл сменится текущий план).
  3. Только после нажатия пользователем **«Подтвердить и изменить план»** изменение применяется; по кнопке **«Отклонить»** план остаётся нетронутым.

---

#### [P0-C4] Автоматическая мутация плана в режимах `autoRegMode === 'diary'` и `pmAutoRegMode !== 'off'` без подтверждения
- **Где:**
  - `src/ui/screens/SRCBBScreen.tsx:397-413` (`effectiveSrc`: `diary: autoRegMode === 'diary' ? diaryAutoreg.byKey : null`)
  - `src/ui/screens/SRCBBScreen.tsx:898-910` (`effSet`: применение `diaryAutoreg.byKey` в обход `appliedAutoReg`)
  - `src/ui/screens/SRCBBScreen.tsx:1072` (`buildSrc`: `pmAutoRegMode` в `'auto'` или `'diary'` передаёт `diarySessions` в `buildLMSPlan`, где `autoRegulatePMs` меняет ПМ от недели к неделе и пересчитывает все веса цикла)
  - `src/ui/screens/SRCBBScreen_parts/AutoRegModeSwitch.tsx:14-60`
- **Суть проблемы:**  
  - Для режима `autoRegMode === 'auto'` в `PLPlanView.tsx:2225-2258` уже был сделан гейт `appliedAutoReg` (кнопка «Применить к плану»), чтобы план не менялся сам по себе от фоновой готовности.
  - Но в режиме `autoRegMode === 'diary'` (`📊 По дневнику`) `diaryAutoreg` применяется к `effectiveSrc` и `effSet` **мгновенно и безусловно** при любой новой записи в дневнике, меняя веса, подходы и RIR без кнопки подтверждения.
  - Аналогично, `pmAutoRegMode` (`'auto'` / `'diary'`) внутри `buildLMSPlan` меняет ПМ по неделям без показа пользователю расчёта новых ПМ и без запроса согласия на изменение весов по неделям.
- **Как исправляем:**  
  1. Распространить принцип явного подтверждения (snapshot-consent) и на `autoRegMode === 'diary'`, и на `pmAutoRegMode`: показывать рассчитанную сводку коррекций («Предлагаемая коррекция по дневнику / ПМ по неделям: присед +2.5 кг, жим −5% объёма…») и применять к плану только по явному клику **«Применить коррекцию к плану»** (`appliedDiaryAutoreg`, `appliedPmAutoreg`).

---

#### [P1-C5] Прямые мутации плана из внутренних карточек (`PLToolsCard`, `TaperCoachCard`, `MacrocyclePanel`) без превью и подтверждения
- **Где:**
  - `src/ui/screens/SRCBBScreen.tsx:3630-3644` (`PLToolsCard` `onApplyFrequency` — перезаписывает `weakPoints` и `weakGroupDayMap`, а если план ещё не собран — сразу запускает `buildSrc()`)
  - `src/ui/screens/SRCBBScreen.tsx:1433-1441` (`applyTaperRecommendation` — меняет `taperMode`, `taperWeeks`, `weightGoal`, `includeMockMeet`, `postMeetRecovery` и, если `taperApplied === true`, сразу мутирует план)
  - `src/ui/screens/SRCBBScreen.tsx:4081-4092` (`MacrocyclePanel` кнопка «Авто по профилю» — сразу перезаписывает параметры тапера)
- **Как исправляем:**  
  Перед мутацией собранного плана (`builtSrc`) показывать превью изменений с явным подтверждением пользователя (или перевод в `pendingPlanChange` с кнопками «Применить к плану» / «Отмена»).

---

### Блок B. Критические функциональные баги и неработающие функции

#### [P0-B1] Изменение ПМ приседа, жима и тяги (`pmSquat`, `pmBench`, `pmDead`) ИГНОРИРУЕТСЯ при сборке плана!
- **Где:**
  - `src/ui/screens/SRCBBScreen.tsx:194-213` (`initExercisePMs` записывает стартовые значения в `exercisePMs['Присед']`, `exercisePMs['Жим лежа']`, `exercisePMs['Становая тяга']`)
  - `src/ui/screens/SRCBBScreen.tsx:969-993` (`extractExercises` при выборе нового цикла заполняет `exercisePMs` для всех упражнений цикла, включая соревновательную тройку)
  - `src/ui/screens/SRCBBScreen.tsx:1034-1037` (`buildSrc`):
    ```ts
    const pms: Record<string, number> = {
      Присед: pmSquat,
      'Жим лежа': pmBench,
      'Становая тяга': pmDead,
      ...exercisePMs, // <-- ПЕРЕЗАПИСЫВАЕТ Присед / Жим лежа / Становая тяга старыми значениями из exercisePMs!
    };
    const sq = pms['Присед'] || pmSquat;
    const bn = pms['Жим лежа'] || pmBench;
    const dl = pms['Становая тяга'] || pmDead;
    ```
  - `src/ui/screens/SRCBBScreen.tsx:1112-1117` (`buildSrcMacrocycle` — та же ошибка)
  - `src/ui/screens/SRCBBScreen.tsx:2625-2630` (`seasonBuildOpts` — та же ошибка)
  - `src/ui/screens/SRCBBScreen.tsx:1009-1030` (`calibratePmFromDiary` обновляет `setPmSquat`/`setPmBench`/`setPmDead`, но НЕ обновляет `exercisePMs['Присед' | 'Жим лежа' | 'Становая тяга']`)
  - `src/ui/screens/SRCBBScreen.tsx:2715-2727` (`PopupNumber` для Приседа/Жима/Тяги обновляет только `setPmSquat`/`setPmBench`/`setPmDead`, но НЕ `exercisePMs`)
- **Суть проблемы:**  
  Так как `...exercisePMs` идёт **после** `Присед: pmSquat, 'Жим лежа': pmBench, 'Становая тяга': pmDead`, ключи `'Присед'`, `'Жим лежа'`, `'Становая тяга'` из `exercisePMs` затирают `pmSquat`, `pmBench`, `pmDead`!  
  В результате:
  1. Пользователь меняет ПМ Приседа с 140 кг на 200 кг в главных полях ввода «Присед / Жим / Тяга».
  2. Нажимает «Построить тренировочный план».
  3. План строится **со старым ПМ 140 кг**, потому что в `exercisePMs['Присед']` осталось 140 кг!
  4. Точно так же не работает кнопка «Авто из дневника (e1RM)» (`calibratePmFromDiary`) для базовой тройки.
- **Воспроизведение:**  
  Открыть ПЛ-авто, изменить ПМ Приседа в верхнем блоке «1ПМ (кг): Присед / Жим / Тяга», нажать «Построить тренировочный план» — рабочие веса приседа в таблице остаются рассчитанными от старого ПМ.
- **Как исправляем:**  
  1. При любом изменении `pmSquat`, `pmBench`, `pmDead` (в `PopupNumber`, `calibratePmFromDiary`, `applyPmFromCycle`, `applyExternal(kind: 'pm')`) синхронно обновлять соответствующие ключи в `exercisePMs` (`'Присед'`, `'Жим лежа'`, `'Жим лёжа'`, `'Становая тяга'`).
  2. В `buildSrc`, `buildSrcMacrocycle` и `seasonBuildOpts` ставить базовую тройку (`pmSquat`, `pmBench`, `pmDead`) **после** `...exercisePMs` (или явно синхронизировать их как единый источник правды), чтобы главные поля ПМ никогда не затирались устаревшим кешем `exercisePMs`.

---

#### [P0-B2] Двойное применение оверлеев (`effectiveSrc` + `effSet`) в `PLPlanView`: веса, подходы и RIR искажаются дважды!
- **Где:**
  - `src/ui/screens/SRCBBScreen.tsx:397-413` (`effectiveSrc = applyPLEffectiveOverlay(builtSrc, ...)`)
  - `src/ui/screens/SRCBBScreen.tsx:879-918` (`effSet(w, d, e, s, ws)`)
  - `src/ui/screens/SRCBBScreen.tsx:3398` (`<PLPlanView builtSrc={builtSrc} effectiveSrc={effectiveSrc} ... />`)
  - `src/ui/screens/SRCBBScreen_parts/PLPlanView.tsx:2182` (`const plan = editMode ? builtSrc : (effectiveSrc ?? builtSrc);`)
  - `src/ui/screens/SRCBBScreen_parts/PLPlanView.tsx:2491` (`const es = effSet(viewWeek, di, ei, si, ws);`)
- **Суть проблемы:**  
  Когда `editMode === false` (основной режим просмотра плана), `PLPlanView` берёт `plan = effectiveSrc`.  
  В `effectiveSrc` функция `applyPLEffectiveOverlay` **уже применила**:
  - ручные правки `srcEdits`;
  - `diaryAutoreg` (множитель весов, подходов и RIR);
  - `volumeMultiplier` (`priAdjust` × `deloadAdjust` × `peakAdjust`);
  - `rirShift` (`priAdjust` + `deloadAdjust` + `rirShiftAdjust`);
  - `rirTarget` (`peakAdjust`);
  - `tempo` (`tempoAdjust`).  
  Затем при рендере каждого подхода `PLPlanView.tsx:2491` вызывает `effSet(viewWeek, di, ei, si, ws)` на подходе `ws` из `effectiveSrc`! И `effSet` **повторно применяет поверх уже изменённого `ws`**:
  - `diaryAutoreg` (`weight` и `sets` масштабируются во второй раз!);
  - `bridgeMult` (`priAdjust` × `deloadAdjust` × `peakAdjust` — количество подходов умножается во второй раз, например `0.5 × 0.5 = 0.25`!);
  - `bridgeRir` (сдвиг RIR прибавляется во второй раз!);
  - кроме того, если `srcEdits[k].sets` изменил число подходов, `applyPLEffectiveOverlay` уже размножил или урезал массив `workSets` (сбросив `ws.sets = 1` у элементов), а `effSet` снова подставляет `ed.sets ?? ws.sets`, из-за чего каждый из размноженных чипов показывает `×N` вместо `×1`!
- **Воспроизведение:**  
  1. Собрать план, включить редактирование, изменить число подходов у упражнения с 1 на 4, выключить редактирование: вместо 4 подходов по 1 (`100кг × 5 × 1`) отображается 4 чипа, в каждом из которых написано `× 4` (итого визуально 16 подходов!).
  2. При активном `deloadAdjust` (множитель объёма `0.6`) `effectiveSrc` уменьшает подходы на `0.6`, а `effSet` умножает их ещё на `0.6` (`0.36`).
- **Как исправляем:**  
  Устранить двойное наложение оверлеев:
  - Когда `editMode === false` и рендерится `effectiveSrc`, подходы в `effectiveSrc` уже содержат все применённые правки и согласованные оверлеи (`srcEdits`, `appliedAutoReg`, `appliedDiaryAutoreg`, `bridgeMult`, `bridgeRir`, `tempoAdjust`) — `effSet` не должен повторно применять их поверх `effectiveSrc`.
  - В режиме `editMode === true` (где рендерится `builtSrc`) `effSet` должен накладывать только сырые `srcEdits[k]` для редактирования конкретной ячейки.
  - Перенести `appliedAutoReg` (`topSetPctMultiplier`, `volumeMultiplier`, `rirShift`) внутрь `applyPLEffectiveOverlay`, чтобы `effectiveSrc` (и все графики, метрики тоннажа/КПШ, экспорт, печать и `SessionPlayer`) видели **абсолютно идентичные** числа с таблицей `PLPlanView`.

---

#### [P0-B3] Дублирование добавленных пользователем упражнений (`srcAdditions`) в таблице `PLPlanView`
- **Где:**
  - `src/engines/lms/lms-effective-plan.ts:169-186` (`applyPLEffectiveOverlay` добавляет все упражнения из `opts.additions[dk]` в конец `day.exercises` внутри `effectiveSrc`)
  - `src/ui/screens/SRCBBScreen_parts/PLPlanView.tsx:2474` (`d.exercises.map(...)` рендерит все упражнения дня из `plan`, включая уже вшитые туда `srcAdditions` при `editMode === false`)
  - `src/ui/screens/SRCBBScreen_parts/PLPlanView.tsx:2660-2707` (`(srcAdditions[dk] || []).map(...)` рендерит `srcAdditions[dk]` **второй раз** отдельными строками под таблицей дня!)
- **Суть проблемы:**  
  Каждое добавленное пользователем упражнение (`+ Добавить упражнение в этот день`) в режиме просмотра (`editMode === false`) отображается в дне **ДВАЖДЫ**: один раз как последнее упражнение `d.exercises` из `effectiveSrc`, и второй раз в блоке `(srcAdditions[dk] || []).map(...)` с бейджем `ДОБАВЛЕНО`.
- **Воспроизведение:**  
  Собрать план, нажать «✏️ Редактировать план», нажать «+ Добавить упражнение в этот день», добавить любое упражнение, нажать «✓ Готово» (`editMode = false`). Упражнение отображается в этом дне два раза подряд.
- **Как исправляем:**  
  В `PLPlanView.tsx` рендерить блок `(srcAdditions[dk] || [])` с кнопкой удаления `✕` только при `editMode === true` (когда базой рендера служит `builtSrc`, не содержащий `srcAdditions`), либо помечать добавленные упражнения флагом `addedUid` в `applyPLEffectiveOverlay` и рендерить их единожды в общем списке `d.exercises` (с кнопкой удаления в `editMode`).

---

#### [P1-B4] Рассинхрон `effectiveSrc` и `effSet` по `appliedAutoReg`: экспорт, печать, графики и `SessionPlayer` не видят применённую авторегуляцию
- **Где:**
  - `src/ui/screens/SRCBBScreen.tsx:397-413` (`effectiveSrc` вызывается с `applyPLEffectiveOverlay(builtSrc, { edits: srcEdits, additions: srcAdditions, ... })` **БЕЗ** `autoReg: appliedAutoReg`)
  - `src/ui/screens/SRCBBScreen.tsx:884-896` (`effSet` применяет `appliedAutoReg.topSetPctMultiplier`, `volumeMultiplier`, `rirShift` только визуально в таблице `PLPlanView`)
- **Суть проблемы:**  
  Когда пользователь нажимает «Применить к плану» в баннере авторегуляции (`setAppliedAutoReg(autoRegResult)`), веса и подходы меняются только в `effSet` (в ячейках таблицы `PLPlanView`).  
  Но `effectiveSrc` **не получает `autoReg: appliedAutoReg`**! Из-за этого:
  - при нажатии «▶ Начать тренировку» в `SessionPlayer` передаётся `effectiveSrc ?? builtSrc` со старыми (не скорректированными) весами и подходами;
  - графики тоннажа/КПШ/УОИ, тепловая карта мышц и экспорт (TXT/CSV/JSON/PDF) показывают старые данные без применённой авторегуляции.
- **Как исправляем:**  
  Передавать `autoReg: appliedAutoReg` в `applyPLEffectiveOverlay` при расчёте `effectiveSrc` в `SRCBBScreen.tsx:397-413`.

---

#### [P1-B5] Неполный сброс состояния в `resetBuild` («Начать заново») оставляет скрытые мутации и оверлеи
- **Где:**
  - `src/ui/screens/SRCBBScreen.tsx:2605-2621` (`resetBuild`)
- **Суть проблемы:**  
  При нажатии «Сбросить / Начать заново» `resetBuild` сбрасывает только базовую часть стейтов, но **забывает сбросить**:
  - `plDeloadCfg` (`he_pl_deload_cfg_v1` остаётся в `sessionStorage` и применяется к следующему собранному плану!);
  - `priAdjust`, `tempoAdjust`, `rirShiftAdjust`, `deloadAdjust`, `peakAdjust`;
  - `appliedAutoReg`, `autoRegMode`, `pmAutoRegMode`;
  - `plWeakPoints`, `weakGroupDayMap`, `plWeakPointDayMap`, `weakGroupExerciseMap`, `plWeakPointExerciseMap`;
  - `diagnosticExerciseMap`, `diagnosticDayMap`, `diagnosticWeakSide`;
  - `limiterExerciseMap`, `limiterProtocolMap`, `limiterDayMap`, `orthopedicBlockedPatterns`;
  - `seasonNotes`, `seasonSegments`, `macroEditCtx`.
- **Как исправляем:**  
  В `resetBuild` полностью очищать все перечисленные состояния и ключи `sessionStorage`, возвращая ПЛ-авто к чистому исходному состоянию.

---

#### [P1-B6] Недоступная кнопка сохранения правок блока в годовой макроцикл для ПЛ (`saveMacroEdit` — мёртвый код для ПЛ)
- **Где:**
  - `src/ui/screens/SRCBBScreen.tsx:1313-1341` (`saveMacroEdit` имеет полноценную ветку `else` для ПЛ-авто: сохраняет `selectedCycleId`, `cycleWeeks`, `daysPerWeek`, `pmSquat`, `pmBench`, `pmDead`, `weakPoints` обратно в блок `MacrocyclePlan`)
  - `src/ui/screens/SRCBBScreen.tsx:1385` (`renderMacroEditBanner`: `{ctx.isBB && <button onClick={saveMacroEdit}>💾 Сохранить в годовой план</button>}`)
- **Суть проблемы:**  
  В `renderMacroEditBanner` кнопка `💾 Сохранить в годовой план` рендерится только при `ctx.isBB === true`! Когда пользователь открывает блок из `MacrocyclePanel` в режиме ПЛ-авто (`ctx.isBB === false`), баннер «Редактирование блока годового плана» показывается, но кнопки «Сохранить в годовой план» на нём нет (только «✕ Закрыть»). Вся ПЛ-ветка `saveMacroEdit` (`строки 1313-1341`) оказывается недостижимой.
- **Как исправляем:**  
  Убрать условие `ctx.isBB &&` у кнопки `💾 Сохранить в годовой план` в `renderMacroEditBanner` (`SRCBBScreen.tsx:1385`), чтобы сохранение блока в годовой план работало и в ББ-авто, и в ПЛ-авто.

---

#### [P1-B7] Рассинхрон состояния при сборке плана из `PLSeasonBuilder` (`onBuilt`)
- **Где:**
  - `src/ui/screens/SRCBBScreen.tsx:3306-3312` (`PLSeasonBuilder` `onBuilt={(out, notes, segments) => ...}`)
- **Суть проблемы:**  
  Когда пользователь собирает план через «Сезон (несколько циклов)» или «Между стартами», колбэк `onBuilt` устанавливает `builtSrc`, `seasonNotes`, `seasonSegments`, `taperApplied`, но:
  - НЕ очищает старые `srcEdits` и `srcAdditions` от предыдущего одиночного цикла (они накладываются по индексам `w-d-e-s` на совершенно другие недели и упражнения сезона!);
  - НЕ сбрасывает `plDeloadCfg` и `appliedAutoReg`;
  - НЕ синхронизирует `cycleWeeks` с `out.weeks.length`.
- **Как исправляем:**  
  В `onBuilt` очищать устаревшие `srcEdits`, `srcAdditions`, `plDeloadCfg`, `appliedAutoReg` и синхронизировать `cycleWeeks` с `out.weeks.length`.

---

#### [P2-B8] Округление весов в `applyPLEffectiveOverlay` и `effSet` не учитывает настройку шага гантелей/штанги (`roundingStep`)
- **Где:**
  - `src/engines/lms/lms-effective-plan.ts:87` (`Math.round(weight * 2) / 2` — захардкожен шаг `0.5 кг` при авторегуляции)
  - `src/ui/screens/SRCBBScreen.tsx:890` (`Math.round(weight * topMult / 2.5) * 2.5` — захардкожен шаг `2.5 кг`)
- **Суть проблемы:**  
  Пользователь может выбрать шаг округления `roundingStep` (`1`, `2.5`, `5` кг) в настройках ПЛ-авто, но оверлеи округляют веса по захардкоженным формулам (`0.5` в `lms-effective-plan.ts` и `2.5` в `effSet`).
- **Как исправляем:**  
  Передавать `roundingStep` в `applyPLEffectiveOverlay` и использовать единую функцию округления по выбранному шагу пользователя.

---

#### [P2-B9] Дублирование `PLSeasonBuilder` в двух местах (`tab === 'competition'` и основной экран `tab === 'plan'`)
- **Где:**
  - `src/ui/screens/SRCBBScreen.tsx:2803-2822` (первый экземпляр `PLSeasonBuilder` внутри `tab === 'competition'`)
  - `src/ui/screens/SRCBBScreen.tsx:3302-3322` (второй экземпляр `PLSeasonBuilder` внутри основной вкладки плана)
- **Суть проблемы:**  
  Оба экземпляра `PLSeasonBuilder` имеют собственное локальное состояние (`slots`, `gapDays`, `consentBySlot`, `gapConsent`), которое не синхронизируется между вкладками «План» и «Соревнования», а колбэки `onBuilt` у них отличаются (первый на строке `2809` даже не устанавливает `setTaperApplied(hasMeet)`!).
- **Как исправляем:**  
  Унифицировать обработчик `handleSeasonBuilt` для обоих мест и синхронизировать состояние слотов сезона через `sessionStorage` (`he_pl_season_state_v1`), чтобы переключение между вкладками «План» и «Старт/Пик» не теряло настроенные слоты сезона и флаги согласия.

---

## 3. Пофазный план исправлений (для согласования)

### Фаза 1. Архитектура явного согласия пользователя (Consent Gate) — `P0-C1..C5`
1. **Честный гейт изменения авторского цикла (`P0-C1`, `P0-C2`):**
   - Убрать хардкод `sourceChangeConsent: true` в `buildSrc`, `buildSrcMacrocycle`, `buildSeasonPlan`, `buildCompGapPlan`.
   - По умолчанию строить цикл без скрытых фоновых модификаторов (`acwrZone`, `currentReadiness`, авто-подтянутых из профиля `weakPoints`).
   - Если пользователь включил модификации (растяжение/сжатие недель, изменение дней в неделю, слабые места, лимитеры, замена оборудования, DUP/схема прогрессии, модификаторы восстановления/питания), передавать `requireSourceChangeConsent: true` и показывать **карточку согласования изменений авторского плана** со списком всех изменений (`blockedSourceChanges`) и кнопками:
     - `✅ Согласовать и применить к плану`
     - `🔒 Оставить авторский оригинал без изменений`.
2. **Обязательное подтверждение внешних команд `planner-bridge` (`P0-C3`):**
   - Заменить немедленную мутацию в `applyExternal` на буфер `pendingExternalApply: PlannerApplyPayload | null`.
   - Рендерить в верхней части ПЛ-авто баннер согласования с подробным превью («Инструмент X предлагает изменить план: …») и кнопками `✅ Применить к плану` / `✕ Отклонить`.
3. **Явное подтверждение для `autoRegMode === 'diary'` и `pmAutoRegMode` (`P0-C4`) и внутренних карточек (`P1-C5`):**
   - Добавить snapshot-подтверждение (`appliedDiaryAutoreg`) по аналогии с `appliedAutoReg` — дневниковая авторегуляция показывает превью коррекций и применяется к плану только после нажатия пользователем «Применить к плану».
   - Для `pmAutoRegMode` и `PLToolsCard` (`onApplyFrequency`) / `TaperCoachCard` показывать явное подтверждение перед пересборкой существующего плана.

### Фаза 2. Устранение критических багов расчёта и отображения плана — `P0-B1..B3`, `P1-B4`
1. **Синхронизация ПМ базовой тройки и `exercisePMs` (`P0-B1`):**
   - В `buildSrc`, `buildSrcMacrocycle`, `seasonBuildOpts` гарантировать приоритет `pmSquat`, `pmBench`, `pmDead` для соревновательной тройки.
   - При любом изменении `pmSquat` / `pmBench` / `pmDead` синхронно обновлять `exercisePMs`.
2. **Устранение двойного применения оверлеев (`P0-B2`) и рассинхрона `appliedAutoReg` (`P1-B4`):**
   - Включить `autoReg: appliedAutoReg` и `roundingStep` в `applyPLEffectiveOverlay` (`src/engines/lms/lms-effective-plan.ts`).
   - В `PLPlanView` при `editMode === false` рендерить подходы из `effectiveSrc` напрямую без повторного умножения весов/подходов/RIR в `effSet`.
3. **Устранение дублирования `srcAdditions` (`P0-B3`):**
   - Исключить двойной рендер `srcAdditions` при `editMode === false` в `PLPlanView.tsx`, сохранив возможность добавления и удаления дополнительных упражнений.

### Фаза 3. Целостность жизненного цикла плана (`resetBuild`, `saveMacroEdit`, `PLSeasonBuilder`) — `P1-B5..B7`, `P2-B8..B9`
1. **Полный сброс в `resetBuild` (`P1-B5`):** очистка всех оверлеев, `plDeloadCfg`, карт слабых мест/диагностики/лимитеров и заметок сезона.
2. **Включение кнопки `💾 Сохранить в годовой план` для ПЛ (`P1-B6`):** исправление условия в `renderMacroEditBanner`.
3. **Единый `handleSeasonBuilt` и синхронизация `PLSeasonBuilder` (`P1-B7`, `P2-B9`):** очистка старых правок `srcEdits`/`srcAdditions` при сборке сезона, синхронизация `cycleWeeks` и состояния слотов сезона между вкладками.

### Фаза 4. Тестирование и верификация до зелёного
1. Написать новые unit/integration-тесты в `src/engines/lms/__tests__/` и `src/ui/screens/SRCBBScreen_parts/__tests__/`:
   - тест приоритета `pmSquat`/`pmBench`/`pmDead` над `exercisePMs`;
   - тест отсутствия двойного наложения оверлеев (`effectiveSrc` vs `PLPlanView`);
   - тест отсутствия дублирования `srcAdditions`;
   - тест гейта согласия пользователя (`requireSourceChangeConsent`, `blockedSourceChanges`, `pendingExternalApply`).
2. Запустить полный набор проверок:
   - `npm run type-check`
   - `npx vitest run src/engines/lms src/ui/screens/SRCBBScreen_parts`
   - `npm run verify:apk-design`
   - `quality.domain_guards` / `project_verify`.
