# Паритет ТА-планировщика с BB-Auto (анализ и план) — 2026-12-15

> *Историческое на дату 2026-12-15/20; после цикла W1–W9 (21–22.12.2026) актуальные числа и статус — в `docs/TA-PLANNER-INDEX-2026-12-21.md` §9 и `docs/TA-PLANNER-EXECUTION-REPORT-2026-12-22.md`.*
>
> **Обновление 2026-12-20 (после волн P0–P22; актуальные цифры и статус — здесь, таблицы ниже исторические на 15.12):**
> движковых модулей SS **183** (BB 154), engine-тестов **204** (BB 340), UI-файлов strength-sport **34** (29 `.tsx` + 5 `.ts`),
> UI-тестов **104** (BB TrainingScreen_parts 311, из них bb-* 54), полный прогон зоны **308 файлов / 3792 тестов**,
> `npm run type-check` — в зоне strength-sport 0 ошибок,
> Playwright-смоук `e2e/ta-planner-smoke.mjs` в CI, `test:ta` + CI-шаг «Run TA/Strong planner
> regression tests» (119 файлов). Закрыты: APK-safe выдача через `core/apk-share` + SS-блок 7e в `check-apk-markers.mjs`; контент
> техники/why/методики/cue (99/99/9/28) и инструкции 99 id; черновик+шаг визарда и `resolveSsOpenStep`; «🔄 Начать заново»,
> 8+ подсказок «почему так», «Готовность к сборке» (split), «Диагностика и инструменты» (deep-links в хабы, whitelist
> в `TrainingScreen.tsx`), восстановление параметров из библиотеки планов; кит 44px/inert/focus-trap; аналитика
> make/miss по лифтам и %-зонам + rolling 7d объём + undo последнего сета; честные boolean-статусы экспорта/копирования,
> сохранение дневника попыток и MeetDay-персист вне updater. Подробный разбор рынка 2026 и паритета —
> `docs/TA-PLANNER-AUDIT-ROUND2-2026-12.md` (§4a). Волна 6 закрыла остаток аудита-раунда 2: undo/redo правок плана в
> PlanView, сдвиг дат ±1д/±1н, прогресс-бары и сравнение недель; autofix готовности, Quick-start/Базовый-PRO, сравнение
> вариантов в библиотеке; stretch/peak/MMC/tempo/order/progression и поиск по 99 id в карточке техники; единый
> `StrengthExportActions` для export+PlanView; словарь терминов/FAQ (37+8); guard 7e-SS на сами хабы. Волна 7 —
> контентное наполнение богаче BB-Auto: Strongman Event Playbook (38 ивентов), IWF Rules Pro (8 секций/32 пункта),
> Methodology Guide (36 пунктов + все 9 evidence-тегов), Cycles Guide (32 цикла/источники/сравнение), Strongman
> Cue/Drill Pack (18 тегов + 16 фазовых гайдов + conditioning-блок в волне 8), Glossary PRO (53 термина + 10 FAQ); 8 новых доков
> `docs/TA-CONTENT-*-2026-12.md`. Волна 8 (топ-уровень): Plan Coach (17+ правил по существующим полям + карточка в шаге
> «План»), Log Progress (make/miss, e1RM Эпли, PR cycleReport, 7д объём, последние сессии в PlanView), тейпер на
> `taperCessationSummary`/cessationDaysFor без «4 дней». Волна 9: копирование текста в 6 справочных карточках с честным статусом
> (`copyText`, `data-ss="<card>-copy"`), факт журнала в сравнении недель (`comparePlanWeeksActual`), undo/redo годового
> редактора (`annual-undo`/`annual-redo`), e2e-смоук расширен, CI-шаг 48 файлов. Волна 10: Log Progress 2.0 (план vs факт +
> недельная динамика, `log-progress-week`), «Профиль интенсивности плана» (`buildPlanIntensity` по `workSets[].pct` и зонам
> `bandForPct`, карточка в PlanView), недельный прогресс с тоннажем факт/план, e2e-интеракции копирования/пустого журнала,
> CI-шаг 50 файлов. Волна 11: факт по %-зонам в «Профиле интенсивности» (`buildPlanIntensityFact`, план vs факт по
> неделям), e1RM по лифтам по неделям (`LogLiftProgress.byWeek`, лифты по уникальным сетам), `logs={sessionLogs}` в
> обеих карточках PlanView, e2e-проверки факта. Волна 12: PR-события по журналу (`cyclePrEvents`/UI `log-progress-prs`),
> копирование отчётов прогресса и профиля интенсивности с честным статусом, валидация дублей недель при импорте JSON,
> e2e-проверки копирования с чтением буфера. Волна 13 (аудит багов/недоделок): честный saveCheckins/Plan Coach-тик,
> pending-раннер, демо-ПМ по ключам, тейпер deload+taper/toro4+дат-тейпер, паритет веса замены/bodyweight, medley
> per-event+dirty-слайдеры, библиотека/JSON/CSV/ICS/напоминания/дневник попыток, kit/a11y/`lazyBody`, e2e `plans-library`;
> `EXERCISE_CATALOG_FULL` 661 запись (0 дублей, все 99 SS-id резолвятся, 99/99 техник, bodyweight-распознавание;
> основной `EXERCISE_CATALOG` 576 для BB-Auto не изменён);
> умные альтернативы замены (`reason`/`priority`, оборудование/травмы/исключения/bodyweight); `replanRemainder`
> (пересборка остатка по факту, прожитые недели не тронуты); PlanView: `demo-workmax-banner` по ключам,
> `plan-validation`, `replan-remainder`, подключены `formatSessionAnalyticsText`/`methodologyGuideAsText`/
> `smCuePackConditioningAsText`; подробности — `docs/TA-PLANNER-WAVE14-2026-12.md`. Волна 15 (аудит багов, безопасность,
> живая валидация, калибровка): дневник v2/ACWR, режим↔цикл, удаление текущего плана, даты ±1д, лимиты 20..300/10..100,
> тейпер 0..2, RPE-cap, честный sync/облако, stale-сезон; `plank_side`/FULL-lookup в коррекциях, единые травмы
> builder↔замены, `replaceExerciseInPlan` (max-вес/sync/классика), фильтр оборудования пула, taper/MVT/POSE/`canonicalPlanLogs`;
> живая валидация `checkStrengthSportPlanLive` + `replanRemainder` (sig-маркер, derived-пересчёт); новые движки
> `safety-advisory` (боль/флаги/возврат), `pm-calibration`, `closed-loop`, adherence по лифтам; карточка боли; PlanView
> (живая проверка, калибровка ПМ, closed-loop, черновики чисел, `plan.mode`); раннер/MeetDay (видимое закрытие,
> deadline-таймеры, `undoError`, upsert, сброс drafts); kit/cards (live-опция InfoBanner, русские теги/фазы, 390px-переносы,
> adherence-блок, lazyBody ×4, демо-ПМ SmEventPlan, компактный Telegram); e2e + 390px-overflow; CI 65 файлов;
> подробности — `docs/TA-PLANNER-WAVE15-2026-12.md`. Волна 16 (батч-правки, техника, профили зала, аудит-фиксы):
> `applyExerciseToWeeks`/`removeExerciseFromPlan` + кнопки PlanView; `biomech` 31/99 и `targetMuscle` 22/99 в карточке
> техники (из существующих `EXERCISE_BIOMECHANICS_DB`/`TARGET_MUSCLE_DB`); профили зала/поездки (`he_ss_gym_profiles_v1`);
> `buildWarnings`/гейт мезоцикла, дельта-синк ПМ мастера, closed-loop с русскими подписями и учётом боли/флагов,
> adherence с пропущенными упражнениями плана, сброс замера боли, MeetDay allowance, ACWR по событиям дневника;
> 9 новых `ss-wave16-*.test.ts`; CI 74 файла; подробности — `docs/TA-PLANNER-WAVE16-2026-12.md` (закоммичена `4599f2b0e`).
> Волна 17: «＋ Упражнение из каталога» в сессию (`searchAddableExercisesSS`/`addExerciseToSession`, панель `add-exercise`
> с поиском/undo), блок `plan-build-warnings`, действующий safety-гейт `pm-calibration-apply`/`replan-run` с override и
> реактивностью (`he-ss-pain-updated`/`storage`/`focus`), честный travel-профиль `['dumbbell']` + `hasSpecialtyEquipment`
> (pool/builder), legacy-алиасы оборудования и подпись «Прочее (спецснаряды…)», измеренный 0/10 боли из «не заполнено»,
> tempo плана в карточке техники и печать отдыха/биомеханики/целевой мышцы, пересчёт проекционных mock-карточек после
> калибровки/undo, fallback гейта мезоцикла при пустом `buildWarnings`, единые `plannedSetsForExerciseSS`/
> `plannedTonnageForExerciseSS`, план в текстовой строке zero-lift, edge-фиксы батч-правок; ревью-раунд — P1 гейт
> `hasSpecEquip` для QL/cond/grip-prehab инъекций finalize, очистка stale mock-warnings/rationale, `occurrence` для дублей
> `exerciseId`, агрегаты на `workSets: []`, `EVENT_META` для всех event-id, warmup при смене opener, reset боли без ложного события,
> нормализация legacy-оборудования в Constructor/split-patterns; 9 новых `ss-wave17-*.test.ts(x)`; CI 83 файла; подробности —
> `docs/TA-PLANNER-WAVE17-2026-12.md` (закоммичена `a668a4da7`).
> Волна 18: дублирование в плане (`duplicateWeekInPlan`/`duplicateDayInPlan`/`copyExerciseToSession` + кнопки
> `duplicate-week`/`duplicate-day`/`copy-exercise` и панель выбора сессии, undo), контекстный каталог
> (`searchAddableExercisesSS(query, limit, plan)` с `available`/`reason`: оборудование/режим/исключения/травмы/мобильность;
> `addExerciseToSession` — primary-параметры builder для oly/strong), `occurrence` для всех правок/↑↓/«Заменить»
> (`replaceExerciseInPlan`, Constructor `updateEx/updateSet/moveEx`), реальный индекс недели `wkIdx` вместо `wk.week - 1`
> (не-1..N/пропуски), `savedPainSafetySS` через `evaluateReturnCriteriaSS`/`scaleUpGateSS` (критерии возврата),
> override по `id:text` + сброс после gated-действий, `planTempo` отдельно от методического guidance (`technique-plan-tempo`,
> печать обоих, динамическое «99»), экспорт «план vs факт» (`strength-sport-log-export.engine.ts`: CSV/HTML, `null` без логов,
> экранирование; кнопки `log-progress-csv`/`log-progress-print`), раннер-история (`strength-sport-runner-history.engine.ts`:
> прошлые успешные значения из канонических логов, блок `missing-sets`, `fill-previous-ex`/`fill-previous-set`/`mark-missed-set`,
> `suggestNextWeight` по истории, единый `plannedSetsForExerciseSS`), derived: погасание проекционных mock-карточек при
> нулевых ПМ (+`Array.isArray(rationale)`, очистка `forecast`/`wlMeetPlan`, stale `mockMeetWarnings` в cycle-to-plan),
> finalize: гейт `hammer_curl` по доступности гантелей (+честное «2×12»), карточка боли: сброс `saveStatus` при правке,
> Constructor: синк `plan.weeks` в мастер (2..16/>16-кламп) и `recommendStrengthSportPattern(goal, equipment)`;
> 10 новых `ss-wave18-*.test.ts(x)`; CI 93 файла; подробности — `docs/TA-PLANNER-WAVE18-2026-12.md` (закоммичена
> `08c51b990`); полный backlog оставшегося — `docs/TA-PLANNER-BACKLOG-2026-12.md` (волны 19–21 его выполнили: §6).
> Волны 19–21 (2026-12-19, закрытие backlog): модель лога v3 — `skipped`-флаг пропусков во всех движках (+ «Пропустить»
> в раннере, `skippedSets`, canonical «реальная запись > skipped») и `occurrence` дублей `exerciseId` в слоте/id (`#occ`);
> полный экспорт истории CSV + JSON-бэкап/импорт (`strength-sport-log-io.engine.ts`, merge/cap 5000, событие
> `he-ss-session-log-updated`); plan engines — `moveWeekInPlan`/`moveDayInWeek` (reorder + undo/перенумерация/mock-ссылки),
> `strength-sport-log-remap.engine.ts` + UI-confirm `dup-week-logs-confirm` (remap/plain/cancel), якоря проекционных
> mock-карточек, `buildWarningsStale` + fallback гейта мезоцикла, `phaseTitle` (поле/редактор/печать HTML/плановый ICS),
> `supersetGroup?` + `strength-sport-supersets.engine.ts` (`linkSupersetWithNext`/`unlinkSuperset`, валидация 2–4,
> `superset-toggle`/`superset-badge` в PlanView/раннере, маркер в печати); F-5 — стронг-единицы ивента
> (`actualDistanceM`/`actualTimeSec`, `dist-input`/`time-input`, `strength-sport-event-units.engine.ts` — рекорды/PR/цели
> `he_ss_event_goals_v1`, CSV += колонки, блок `event-units`; event-записи исключены из силового тоннажа/e1RM/весовых PR/
> 7д-объёма и из `plannedTonnageForExerciseSS`/`recomputeWeekTotals`/`buildWeekProgress`/`comparePlanWeeks` при сохранении
> attempts/made/adherence); раннер — `set-prev-value`, `fill-previous-session`, `repeat-workout`, `fill-previous-ex-overwrite`,
> `suggestNextWeight` по setIndex, `setsForExercise` = `plannedSetsForExerciseSS`, заметки упражнения/сессии
> (`he_ss_session_notes_v1` в sync, секция «Заметки» в отчёте); карточка — skipped-UI, F-10 `suggestAccessoryProgression`
> (`progress-hints`), F-11 `buildSparkline` (`svg[data-ss="lift-sparkline"]` `role=img`/aria, ≤8); T-2 guard-матрица 58
> контрола + `ss-a11y-dialogs`; e2e F-14/B-27 (reorder+`plan-undo`, phaseTitle save/clear, copy-панель фильтр/источник/пусто,
> 390px overflow открытых панелей, импорт JSON журнала + событийная перерисовка); ревью-фикс-раунд (P0/P1 нет; 2 P2 + 5 P3
> закрыты: `buildWarningsStale` при всех ручных правках, `#occ` в id импорта, e2e `ensureWeekOpen` без гонки, тоннаж шапки
> недели без event-сетов, `focus`→`onLogChange`, merge легаси-дублей слота, нормализация `skipped`); 24 новых
> `ss-wave19/20/21-*` тест-файла; CI 93→117 файлов; волны 19–21 закоммичены `59ba4f4c9`; подробности —
> `docs/TA-PLANNER-WAVE19-2026-12.md`, `WAVE20`, `WAVE21`, `AUDIT-ROUND2` §4n, `BACKLOG` §6. Волна 22 (2026-12-20, в
> рабочем дереве): F-5-остаток (`plan-io`/`plan-library`/`ta-plan-audit` — event-сеты 0 тоннажа), `superset-add-next`
> (расширение группы до 3–4 через UI), B-7 meta проекции (`mockMeetProjectedMeta`/`strongmanMockProjectedMeta`),
> B-27 визуальный прогон 390×844/1440×900 (12 скриншотов, overflow 0, page errors 0); 2 новых `ss-wave22-*` тест-файла;
> CI 119 файлов; подробности — `docs/TA-PLANNER-WAVE22-2026-12.md`.
> Вне паритета/по источнику: `i18n` — как и BB-Auto (RU-only); Robi/BVDG/официальные
> рекорды — «нет данных»; CV/облако-коучинг/LLM — осознанно вне.

## 1. Метод и цифры (на 2026-12-15, исторические)

Сравнение `src/engines/strength-sport` + `src/ui/screens/strength-sport` с BB-Auto
(`src/engines/bb`, `TrainingScreen_parts/BbAutoConstructor.tsx` и его guard-тестами).

| Метрика | BB-Auto | ТА/стронг |
|---|---|---|
| Engine-модулей (.ts) | 154 | 183 (на 2026-12-20; на 15.12 было 145) |
| Engine-тестов (файлов) | 340 | 204 (на 2026-12-20; было 125) |
| UI-тестов TrainingScreen_parts (файлов) | 311 (bb-* 54; было 264) | 104 (в strength-sport; было 36) |
| Доков-аудитов | 27 (BB-AUTO-*, BB-*) | 10 TA-* + STRONG_TA_* (было 3) |
| APK-controls guard | `bb-auto-apk-controls.test.ts` | не было → добавлен `ss-apk-controls.test.ts` |

## 2. Найденные расхождения (баги/пробелы)

1. **Голый `<select>` в конструкторе ТА** — «Время сессий» (`StrengthSportConstructor.tsx`).
   В BB-Auto голые select/checkbox запрещены guard-ом: только kit-контролы (PopupSelect/
   BbRowSwitch/BbToggleChip, цели ≥44px). Исправлено: `StrengthPopupSelect label="Время сессий"`.
2. **Голый `<input type="checkbox">` в дневнике попыток** (`TaAuditCards.tsx`, 6 тумблеров
   opener/2-я/3-я). Исправлено: `ChipToggle` (role=button, `aria-pressed`, цель ~44px) с
   новым `ariaLabel`-пропом; `aria-label` сохранён для тестов и скринридеров.
3. **Нет APK-controls guard для ТА/стронга.** Добавлен `ss-apk-controls.test.ts`:
   запрет голых `<select>`/`type="checkbox"` во всех UI-файлах strength-sport, проверка
   kit-контролов, a11y-атрибутов, `BTN_SMALL.minHeight: 44` и `CHIP` (padding 11×18).
4. **Разрыв в объёме тестов.** BB-Auto: 340 engine-файлов и 264 UI-файла; SS: 125 и 36
   (было 122 и 24). По модулям покрытие плотное (125 engine-файлов на 145 модулей; ключевые инварианты —
   `sets === workSets.length`, детерминизм, делод/тейпер, бюджет — покрыты), но
   fixture-heavy UI-тестов и wiring-guard'ов меньше. Это главный долг по «уровню BB-Auto».
   (На 2026-12-17: SS — 150 engine-тестов и 57 UI-тестов; см. баннер выше и аудит-раунд 2.)
5. **Wiring-guard конструктора.** BB-Auto держит guard на пост-обработку (`revalidateEditedPlan`,
   синк `workSets` при `adjustVolume`). У SS инвариант `workSets` теперь проверяется тестами
   движка, а проводка контролов — source-guard'ами (волна, фаза, категория, дневник,
   по-блочные цели, APK-controls); отдельного «полного» wiring-guard'а нет.
6. **Контент-анализ не делался.** У BB-Auto есть `bb-exercise-instructions.engine.ts`
   (паттерн, cues, ошибки, порядок, прогрессия, источник; 14 тестов) и показ инструкций в плане.
   У ТА/стронга не было ни «что/зачем/почему» упражнений, ни типовых ошибок, ни порядка/прогрессии,
   ни карточки методики; 14 из 99 id циклов вообще без техники. Разбор и закрытие —
   `docs/TA-CONTENT-METHODOLOGY-2026-12.md`: `strength-sport-exercise-why.ts` (99/99 id),
   `strength-sport-ta-methodology.ts` (9 принципов с источниками), UI-блоки `ex-why-short`/`ex-why`/
   `methodology`, секции печати, движковый и UI-тесты.

## 3. План (по приоритету)

Сделано в этом проходе:
- [x] P1: заменить голый `<select>` на PopupSelect, checkbox'ы — на ChipToggle (a11y-проп).
- [x] P1: добавить `ss-apk-controls.test.ts` (паритет APK-контролов).
- [x] P1: калькулятор дисков на штангу (IWF-оборудование) — `strength-sport-plates.engine.ts` + карточка старта (закрыт пробел против топ-приложений).
- [x] P2: по-попыточная модель (opener/2/3) и точный Beta-ДИ — закрыты ранее.
- [x] P2: контент-слой — описания упражнений «что/зачем/почему» (техника, ошибка, порядок, прогрессия,
  источник), 100% покрытие 99 id, 14 добитых техник, методика тренинга (9 принципов), UI и печать
  (`docs/TA-CONTENT-METHODOLOGY-2026-12.md`).
- [x] P2: a11y попапов (Escape + возврат фокуса на триггер, фокус в диалог Select), guard
  `ss-a11y-dialogs.test.ts` и поведенческий jsdom-тест `ss-popup-a11y.test.tsx`.
- [x] P2: wiring-guard `ss-wiring.test.ts` и SSR-смок `ss-smoke.test.tsx`.
- [x] P2: сквозные fixture-heavy e2e-тесты с моками браузерных API/хранилища:
  `ss-e2e-profile-plan-export-2026-12.test.tsx` (5 тестов: профиль/ПМ/цикл → план → правка сета →
  ремаунт → экспорт: печать/clipboard/дайджест/CSV/XLSX/ICS) и
  `ss-e2e-season-strongman-2026-12.test.tsx` (3 теста: сезон → год → UI плана → ремаунт;
  «Год из циклов»; стронг-ветка: методика/why/печать).
- [x] P2: ещё три fixture-heavy e2e: `ss-e2e-plan-editing-hybrid-2026-12.test.tsx` (7 тестов:
  правка упражнения/сета, перемещение ↑/↓, сворачивание дня/недели, гибрид + печать),
  `ss-e2e-quality-athlete-effects-2026-12.test.tsx` (6 тестов: слабые точки кап 2, оборудование,
  травма/щадящий, чек-ин, женщина 47 / Masters, дата пика → тейпер), `ss-e2e-strongman-contest-annual-2026-12.test.tsx`
  (6 тестов: пресет USS → ивенты → вес → план → печать, «Год из циклов», перемещение блока года с ремаунтом).
- [x] P2: по ходу e2e исправлены три реальных дефекта: (1) `moveAnnualBlock`/`updateAnnualBlockWeeks`/
  `removeAnnualBlock` больше не мутируют `startWeek` у общих объектов входного `AnnualSS`, `updateAnnualBlockWeeks`
  отклоняет `NaN`/0/17 (тест `ta-annual-immutable-2026-12.test.ts`); (2) `SectionCard` показывает `summary`
  и у несворачиваемых карточек (и при `hideDupTitle`) — «Выбрано: N/2» у «Слабых точек» и др.
  (тест `ss-section-summary-2026-12.test.tsx`); (3) тост-таймеры конструктора/PlanView чистятся при unmount
  (`clearMsgLater`/`msgTimersRef`) — ушёл unhandled `window is not defined` после teardown тестовой среды.
- [x] P3: настоящий бинарный XLSX (SheetJS `xlsx` из devDependencies — как в combat/bb):
  `buildStrengthXlsxBuffer` — листы «План» (16 колонок), «Упражнения» (что/зачем/почему),
  «Методика» (по режиму), формульная защита `= + - @` (числа остаются числами), ширины колонок;
  `downloadStrengthXlsx` возвращает `'xlsx' | 'xls' | false`: пишет `.xlsx` (MIME spreadsheetml),
  при сбое — HTML-XLS `.xls`, UI-тост честный («XLSX» / «XLS (HTML)» / «XLSX не удалось»);
  тест `ta-xlsx-export-2026-12.test.ts` парсит книгу, проверяет формульную защиту (`= + - @`,
  отрицательные числа), Дист/ВремяCap, скачивание `.xlsx` и фолбэк `.xls`; UI-подписи
  «CSV/XLS» → «CSV/XLSX», e2e проверяет MIME/имя Blob.

Остаётся (следующие итерации):
- [ ] P2: дальнейшее наращивание fixture-heavy UI-тестов до плотности BB-Auto (36 против 264 UI-файлов).
- [ ] P3: видео-анализ и облако — вне планировщика (медиа/бэкенд); официальные таблицы очков
  федераций — открытых данных нет.
- [ ] P3: APK-визуал новых контролов/карточек — нужен CI-APK (локальной сборки нет).

## 4. Источники

- BB-Auto guard-файлы: `src/ui/screens/TrainingScreen_parts/__tests__/bb-auto-wiring.test.ts`,
  `bb-auto-apk-controls.test.ts`, `bb-auto-nav.test.ts`, `bb-a11y-dialogs.test.ts`.
- IWF TCRR 2025 — оборудование (гриф 20/15 кг, диски 25…0.5 кг, замки 2.5 кг) для калькулятора дисков.
- Внешний поиск в этой среде недоступен (EPMC abort, PubMed 429) — новых медицинских чисел не добавлялось.
