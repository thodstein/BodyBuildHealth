# Полный аудит ББ-Авто и план доработки до «нуля багов» (2026-11-28)

Повторный сквозной аудит **ББ-Авто** после коммита `29785e767` (статический аудит движка `src/engines/bb/*`, `cycle-to-plan.ts`, воркера, сохранений/экспорта, всех 7 шагов UI + живой эмпирический прогон). Выявлено **29 реальных дефектов** (**10 P0**, **16 P1**, **3 P2**).

---

## 1. Реестр выявленных дефектов

### Критические (`P0` — 10)

1. **P0-1 (`bb-autocoach.engine.ts:1039-1053`):** Зигзагообразные веса на добавленных подходах (`57.5 → 47.5 → 57.5`) при росте сетов на неделях 2..N во всех стратегиях прогрессии (`prevWs = prevEx?.workSets?.[si] || prevEx?.workSets?.[0]` откатывается на топ-сет `[0]` вместо последнего подхода).
2. **P0-2 (`bb-step-weights.tsx:36-39`):** Нарушение Rules of Hooks — `useMemo` (`diaryTopWeights`) вызывается после раннего `if (!builtPlan) return null;`.
3. **P0-3 (`bb-selector.engine.ts:482-484`, `BbAutoConstructor.tsx:2091-2097, 2639-2642`):** Конструктор кастомного сплита Шага 3 сломан в 3 местах (`splitFitWarnings` не знает о `custom_*`, эффект синхронизации мгновенно сбрасывает выбор на `bestSplit`, а `buildBb` блокирует сборку по `!SPLIT_PATTERNS.some(...)`).
4. **P0-4 (`BbAutoConstructor.tsx:4750-4751`, `bb-step-params.tsx:231-253, 533`):** В `BbParamsStep` передаются сырые `pedDoses` (где `GH: 4` по умолчанию) вместо `effectivePedDoses`/`bbOnCourse` — это ложно включает `jointGuardActive()`, скрывает `FST-7` и искажает превью лимитов.
5. **P0-5 (`bb-builder.engine.ts:402, 4009-4065`, `cycle-to-plan.ts:2498-2501, 2759-2767`, `BbAutoConstructor.tsx:416-454`):** Фазы фармы `pedPhase: 'off' | 'pct' | 'cruise' | 'on'`: `'off'` игнорируется; в `bb-builder` `volumeRegime`/`peds`/`pedDoses` утекают в `computeMrvMult` при `'pct'`; в `cycle-to-plan` не работает `onCourse: false`/`'off'` и не реализован `'cruise'` (`×0.85`, `RIR+1`); при автосинхронизации курса `effectivePeds` игнорируют ручной `'off'`/`'pct'`.
6. **P0-6 (`bb-builder.engine.ts:3957-3971, 4088, 4610, 4917`, `cycle-to-plan.ts:1357, 1438`):** Per-week даты травм (`to`) не работают без явного `planStartWeek` (все недели проверяются по `today`), а `jointSyndrome` срабатывает даже на уже истёкшие (`to < baseStart`) травмы.
7. **P0-7 (`cycle-to-plan.ts`, `bb-mobility.engine.ts:13-19`):** В `programToBBPlan` не подключены фильтры суставных синдромов; в `MOBILITY_PATTERNS` `lower_back` пропускает гиперэкстензию/ССБ/фронт-присед, `knee_patellar` пропускает разгибание ног/сисси-присед, а `wrist` ошибочно банит щадящий `EZ-гриф` и пропускает жим штанги лёжа.
8. **P0-8 (`bb-gym-profiles.engine.ts:54-231`):** `adaptWeekForTravel` записывает английский ID (`pushup_decline`, `dips_chest`) в `exerciseName`, оставляет старый `equipment`, трогает `warmupActivator`, допускает турник/брусья на `travel_minimal`, игнорирует травмы, склеивает старый штанговый комментарий и неидемпотентно умножает веса на `×0.7` при повторном вызове.
9. **P0-9 (`bb-replan.engine.ts:133-143`, `bb-mev-calibration.engine.ts:278, 284-287`):** Незаполненный RIR в дневнике (`{ rir: 0, rirMissing: true }`) трактуется как отказ `RIR 0`, вызывая ложное снижение MRV на `-15%`, срез объёма `×0.92` и заниженный e1RM.
10. **P0-10 (`bb-replan.engine.ts:190-263`):** In-place пересборка `Programs / Cycles` в `replanBBMesoFromFact` пересчитывает `baseWorkMax` и `factRecoveryMult` и пишет их в `changes`/`inputSnapshot`, но не обновляет веса и сеты оставшихся недель `workingPlan.weeks[current-1..]`.

---

### Серьёзные функциональные, паритетные и UX-дефекты (`P1` — 16)

11. **P1-1 (`bb-fatigue.engine.ts:129-206`, `bb-report.engine.ts:51, 204-209`, `bb-plan-snapshot.engine.ts:242`, `bb-validator.engine.ts:191, 208`):** `applySupersetPairsToSession` спаривает тяжёлые `primary`/осевые движения, ставит `restSeconds = 0` (нарушая `HIT >= 180с`), не ставит пару рядом в сессии, а длительность и отчёт не учитывают суперсеты.
12. **P1-2 (`bb-builder.engine.ts:6750-6802`, `bb-validator.engine.ts:219-226`, `bb-quality-weekly.engine.ts:217-223, 441-452`):** `smh_lengthened` не синхронизирует `ws.tempo`; `myo_rep_match` не поднимает `ws.reps` и пропускает кабельные/машинные изоляции; `hit_heavy_duty` с 1 сетом даёт ложный `single_work_set`; `resensitization` (×0.65) получает ложные `below_mev_floor`.
13. **P1-3 (`cycle-to-plan.ts:832-844, 1949-1988, 2273-2281, 3451-3508, 3600-3624`):** Опции `mesoTemplate`, `volumeRamp`, `volumeWave`, `pedPhaseOverride`, `estradiolPgMl`, `previousPlans`, `cooldownHistory` не исполняются в `programToBBPlan`; нет поздних проходов `hit_heavy_duty`/`smh_lengthened`/`myo_rep_match` и 3-ступенчатого `maxSessionMinutes`; неполный `inputSnapshot`.
14. **P1-4 (`bb-step-plan.tsx:154-195`, `BbAutoConstructor.tsx:4351-4369`):** Мастер «Травма / пропуск» проверяет календарную `currentWeek` вместо выбранной `wk.week` и отправляет неканонические `'shoulder'`/`'knee'`/`'elbow'` без `jointSyndrome` и `from`.
15. **P1-5 (`bb-replan.engine.ts:166-176, 208-228, 296-305, 405-407, 438-446`):** `skipWeek` ломает 1-сетовые упражнения и дважды режет делод; теряется авто-`specializationSchedule?.blocks`; перезаписываются `opts.overrides`; `factRecoveryMult` накапливается при повторных репланах; травма `shoulders` пропускает `delt_*`.
16. **P1-6 (`bb-mev-calibration.engine.ts:266, 279-292, 345-356`):** Сравнение e1RM между *разными* упражнениями, `weeksObserved = ordered.length / 3` и потеря откалиброванных `mrv`/`mav` при сохранении.
17. **P1-7 (`bb-step-ex-swap.tsx:41, 53-67, 81-84`, `BbAutoConstructor.tsx:4022-4064, 5541`):** `BbExSwapModal` не нормализует `'bands' → 'band'`, не фильтрует по `injuredMuscles`, считает будущие травмы активными, не сбрасывает `showAllMuscle`, а замена штанги на bodyweight ставит `70 кг` и оставляет штанговую разминку.
18. **P1-8 (`BbAutoConstructor.tsx:713-721, 2747, 2818, 3303`):** `startDateInput` игнорируется при сборке (`localIsoDate()`) и не синхронизируется с `he_pl_runtime` (`source: 'bb_auto'`).
19. **P1-9 (`BbAutoConstructor.tsx:2131, 2710, 2847, 3219-3241`):** Передача сырых `courseIntensity`/`bbMethodology` вместо `effectiveCourseIntensity`/`effectiveMethodology`.
20. **P1-10 (`bb-plans-store.ts:125-197`, `BbAutoConstructor.tsx:1422-1463, 2226-2293, 3768-4021`):** Потеря новых методик, `'auto'`-техники, `tempoProfile`, `mesoTemplate`, `maxSessionMinutes`, `rehabWeekStart`, `manualPedPhase`, `customPattern`, `autoSyncCourse`, `bbSource`, `bbAdaptMode` при сохранении/перезагрузке; missing `splitTouched.current = true`.
21. **P1-11 (`BbAutoConstructor.tsx:3354-3355, 3455, 4393-4418`, `bb-step-plan.tsx:861-862, 885-895`):** Рассинхрон сравнения `tempoChanged`/`restChanged`, сохранение устаревших `exerciseEdits` после суперсетов/командировки, и тяжёлый `finalizeBBPlan` (`ensureMinimumVolume`) на каждом инлайн-вводе.
22. **P1-12 (`bb-step-plan.tsx:654-704`):** Вложенный `<button>` внутри `<button>` в заголовке дня.
23. **P1-13 (`bb-step-plan.tsx:909-910`, `training-ui.tsx:91-101` + UI шаги):** Невалидный CSS `'var(--text, #fff)1f'` в `Chip`, остатки `#fff`/`#18181b` на светлой теме и модалки `namePrompt`/`resetAsk` без `Portal`.
24. **P1-14 (`bb-report.engine.ts:74, 193-209, 253-260`, `PlanExportCard.tsx:141-177, 391, 404-406`):** Английские названия новых фаз/методик, пропуск суперсетов и `workSets[0].tempo`/`restSeconds` в отчётах/экспорте, мутация `.sort()` при рендере.
25. **P1-15 (`bb-split-patterns.ts:590-621, 678-705`):** Кастомный сплит с 0 тренировок / `rotationDays: 0` / коллизией ID вызывает `NaN` или пустой план.
26. **P1-16 (`bb-build-async.ts:253-262`):** При таймауте воркера остальные `pending`-запросы в очереди зависают на 30с.

---

### Второстепенные (`P2` — 3)

27. **P2-1 (`BbAutoConstructor.tsx:192-221`):** Гидратация `prepCat` затирает сохранённые `prepAccent`/`prepMinimal`/`prepSplit`.
28. **P2-2 (`bb-quality-report.engine.ts:215`, `BbAutoConstructor.tsx:4646-4675`, `bb-step-adjust.tsx:251`):** `totalWorkingSets: 0` вместо fallback и шрифты `< 10px`.
29. **P2-3 (`src/engines/bb/__tests__/`, UI `__tests__/`):** Пропущенные `bb-cycle-audit-*` и отсутствие жёсткого регрессионного сьюта по всем 29 дефектам.

---

## 2. План выполнения (4 волны)

- [x] **Волна 1** — Ядро расчётов, безопасность, травмы/синдромы, суперсеты и командировки (`bb-autocoach`, `bb-mobility`, `bb-builder`, `bb-fatigue`, `bb-validator`, `bb-quality-weekly`, `bb-plan-snapshot`, `bb-gym-profiles`).
- [x] **Волна 2** — Паритет `Programs/Cycles`, пересборка, калибровка MEV, кастомные сплиты, воркер и отчёты (`cycle-to-plan`, `bb-replan`, `bb-mev-calibration`, `bb-split-patterns`, `bb-selector`, `bb-build-async`, `bb-report`, `bb-quality-report`).
- [x] **Волна 3** — UI Шагов 1–7, проводка состояния, сохранения, экспорт, порталы, светлая тема и APK (`bb-step-weights`, `bb-plans-store`, `BbAutoConstructor`, `bb-step-plan`, `bb-step-ex-swap`, `bb-auto-injections`, `bb-step-split`, `training-ui`, `PlanExportCard`, `bb-step-params`, `bb-step-adjust`, `bb-auto-constructor-shared`).
- [x] **Волна 4** — Регрессионные сьюты по всем 29 дефектам (`bb-zero-defects-audit-2026-11.test.ts` + `bb-zero-defects-ui-2026-11.test.tsx`).
- [ ] **Финальная верификация** — полный зелёный прогон `src/engines/bb/__tests__`, всех UI-сьютов `bb-*`, `tsc --noEmit`, `verify:apk-design`, `vite build` и чистый `git status --short`.

> **Синхронизация 2026-12-21:** волны 1–4 закрыты коммитом `a132cac85` (29 дефектов + регрессионные тесты `bb-zero-defects-audit-2026-11.test.ts` / `ui`); чекбоксы отмечены по факту наличия коммита и тестов.
