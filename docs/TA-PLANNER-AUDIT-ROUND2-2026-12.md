# Планировщик ТА/стронга — повторный аудит (раунд 2): рынок 2026, стандарт BB-Auto, внутреннее качество (2026-12-17)

> Задача: повторный аудит и поиск информации в интернете; сверить `strength-sport` с **BB-Auto** и его наполнением;
> цель — максимально качественное современное приложение, оформленное по стандарту BB-Auto.
> Метод: 2 независимых read-only аудита (BB-Auto vs SS; внутреннее качество SS) + живой поиск по App Store US
> (iTunes Lookup API, 2026-12-17) + сверка доков/кода. Все факты о приложениях — по описаниям в сторе/API (маркетинг вендоров),
> не по тестированию; медицинские числа/дозы не добавлялись.

---

## 1. Рынок 2026: что стало table stakes (App Store US, lookup 2026-12-17)

| Приложение (id) | Версия / обновление | Ключевое в 2026 |
|---|---|---|
| Atlas: Olympic Weightlifting (6804845585) | 4.1.0 · 2026-12-15 | Программа тренера офлайн, range/velocity-предписания; видимые tempo/rest; видео-ревью (frame stepping, drawing, voice), meet history (MeetCal), check-ins/восстановление, guardian-аккаунты для юниоров |
| The Weightlifter's Backroom (6789371923) | 2.3.6 · 2026-10-10 | Rep-grain make/miss; **make-rate по лифтам** и **поломка по %-зонам**; адаптивные блоки от логов с причинами; e1RM/Sinclair с Masters; private-by-default; коуч по инвайту |
| Oly Lifting AI: Coach (6760505961) | 2.5.4 · 2026-12-04 | AI-видео/чат-коуч; countdown до старта + peaking; openers/Sinclair; весогонка/макросы; лог с make/miss; техбиблиотека (подписка) |
| OlyPro (6743644913) | 2.0.1 · 2026-12-04 | CV-барпас, классификация лифта, 6 типов ошибок с severity 1–4, дриллы под ошибку, облако/Watch |
| Weightlifting Club (6751328343) | 1.1.5 · 2026-09-01 | Свои программы/блоки/сезоны; CSV/Excel импорт-экспорт; барпас/AR; травмы/восстановление; коуч-атлет; lifetime purchase, без облака |
| Olympic Weightlifting App (1459410139) | 4.4.0 · 2026-10-26 | Robi/Sinclair/BVDG, мировые рекорды по категории/возрасту, PR-ы, PRO-программы, Epley/Brzycki, weight-loading view, competition mode |
| MeetCal: Weightlifting Meets (6741133286) | 6.3.0 · 2026-11-13 | Календарь соревнований/старт-листы US, фильтры, синк устройств (подписка на доп.) |
| Misura App (6787482432) | 1.0.2 · 2026-10-24 | **Rolling 7-day volume vs previous 7**; авто-PR на сете; программы; kg/lb; аккаунт-синк |
| Auxo: Gym Workout Tracker (6824959961) | 2.0 · 2026-12-06 | Лог в один тап; **Undo каждого действия**; rest alarm; Health weigh-ins; еда+тренировка на одном экране; масштаб текста; без аккаунта |
| Stetsiuk Weightlifting (6766249285) | 1.0 · 2026-07-05 | Протокол обучения технике Snatch/Clean/Split Jerk + видеотека |

**Выводы для SS (офлайн-планировщик ТА + стронгмен, без CV/облака/коучинга):**
- Уже есть/выше рынка: офлайн-сборка цикл→сезон→год (мультипик), IWF-правила/попытки/20-кг/2-ч взвешивание,
  session runner с make/miss, meet-day (таймеры/декларация ≤30 с), Sinclair/GAMX/Q-Points/Q-Masters, cue/drill-библиотека (28),
  инструкции по 99 id, why 99, методика, календарь/напоминания/ICS, Worker-сборка, импорт/экспорт JSON/CSV/пакет тренеру.
- **Пробелы, ставшие стандартом в 2026:** (1) **аналитика make/miss по лифтам и %-зонам + rolling 7-day объём**
  (Backroom/Misura); (2) **undo последнего действия** (Auxo); (3) **APK-safe выдача файлов/печати/шаринга**
  (стандарт BB-Auto: `core/apk-share`, а не `<a download>`/`window.open`/`navigator.clipboard`); (4) честные статусы
  копирования/сохранения (Auxo: «каждый тап говорит, что сделал»); (5) tempo/rest в UI сета (Atlas).
- **Чего нет и не выдумываем:** Robi points/BVDG/официальные рекорды — открытых подтверждённых формул/таблиц в среде
  получить не удалось (iwf.sport 403, поисковики недоступны) → честно «нет данных»; CV-видео/облако/коучинг — anti-scope (§6
  `TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md`).

---

## 2. Паритет с BB-Auto: что на уровне, что отстаёт

**Уже на уровне/выше BB-Auto:** контент (why 99, инструкции 99, cue 28, методика 9, evidence-реестр), hero/статус-бейджи,
общие `training-ui`-токены (`PLANNER_HEAD_BAR`, `PlannerStepNav`, `usePlannerStepScroll`, `BbRowSwitch`, `BbToggleChip`),
kit-контролы/44px/a11y-попапы, 7-шаговый мастер с `lockReason`, session runner/meet-day/мультистарт/калькуляторы/импорт-экспорт,
календарь/напоминания/техника/библиотека планов, Playwright-смоук (`e2e/ta-planner-smoke.mjs`, в CI), движков 157 против 154 у BB.

**Отставания от стандарта BB-Auto (приоритет):**

| # | Приоритет | Пробел | Факт (file:line) | Reference BB-Auto |
|---|---|---|---|---|
| 1 | **P0** | APK-safe экспорт/печать/шаринг | `<a download>`, `window.open().print()`, `navigator.clipboard` прямо в SS: `Constructor.tsx:1880,1890,1954,2208,2225,2255,4775-4859`, `PlanView.tsx:1177,2274-2324`, `export.ts:565,780,797,901`, `ta-ics:64`, `sm-ics:66`, `sm-export:120,130`, `sm-storage:123`, `wl-export:129,139`; в `scripts/check-apk-markers.mjs` нет SS-блока 7e | BB: `core/apk-share` (`printHtmlApk/saveTextFileApk/saveCsvApk/saveBlobApk/copyOrShareText`) + guard 7e (`check-apk-markers.mjs:1089-1109`); правило `AGENTS-MEMORY.md:31` |
| 2 | **P1** | Черновик визарда/шаг не персистятся | `useStrengthSportWizard.ts:36-49,615-631` хранит только 9 полей (нет mode/goal/weeks/days/methodology/outside/competitionDate/weakPoints/weightCutKg/meet2-3/… и `step`) | BB: полный снапшот `he_bb_auto_state_v1` + `bb-auto-nav` (`resolveBbAutoOpenStep`) |
| 3 | **P1** | Нет подсказок «почему так» у ключевых параметров | `StrengthPopupSelect/Number` (`StrengthUI.tsx:426,475`) без `hint`; SectionCard.hint почти не используется | BB: `PopupSelect hint` с источниками (`bb-step-params.tsx:647-714`) |
| 4 | **P1** | Нет «Готовность к сборке»/валидации с действиями до сборки | до сборки только предупреждения пропорций ПМ (`Constructor.tsx:3270-3280`); после — голые warnings (`PlanView.tsx:915-919`) | BB: `bb-plan-validation-view.ts` + кнопки «К параметрам/Снизить объём» |
| 5 | **P1** | Нет «Начать заново», Quick-start, Базовый/PRO, перехода в диагностику | в шапке только заголовок/бейдж (`Constructor.tsx:2454-2467`); 0 вызовов `training-open-tab` из SS | BB: resetAsk/resetBuild, «⚡ Быстрый старт», `training-open-tab → bb_diagnostics_hub` |
| 6 | **P1** | Undo/redo правок плана, сдвиг дат, прогресс-бары недель | `PlanView` — ↑/↓/числа; истории нет | BB: undo/redo + `−1н/−1д/+1д/+1н`, `bb-step-plan.tsx:919-1067` |
| 7 | **P1** | Библиотека планов не восстанавливает параметры; доступ только на export | `StrengthPlansLibraryCard` `onLoad` → setPlan+save (`Constructor.tsx:4739-4746`) | BB: `SavedBBPlan.params` восстанавливает параметры |
| 8 | **P1** | Нет CI-regression для SS (только 3 BB-теста), нет `test:ta` script | `.github/workflows/ci.yml:33-36`, `package.json:25`; guard'ы `ss-*` есть, но выборочно | BB: step regression + `test:bb` |
| 9 | **P2** | Контент техники: нет stretch/peak/MMC/темп/порядок/прогрессия; поиск по библиотеке | `strength-sport-exercise-instructions.engine.ts` (steps/cues/mistakes/equipment/alternatives/safety); TechniqueCard — до 24 чипов плана | BB: `bb-exercise-instructions.engine.ts` (stretch/peak/mmc/tempoExplain) |
| 10 | **P2** | Два разных экспортных набора (export vs PlanView); словарь терминов/FAQ; редактор своих циклов | `Constructor` vs `PlanView` export; словаря нет и у BB | BB: один `PlanExportCard` |

---

## 3. Внутренний аудит качества (найдено и статус)

**Найдено (file:line):**
- **High:** дневник попыток (`TaAuditCards`) не сохранялся при add/cycle/delete (`saveAttemptLog` только в clear) при тексте «хранится на устройстве»;
  `downloadStrengthCsv/Ics` глотают ошибки и возвращают void, UI всегда рапортует успех; APK-путь экспорта (см. §2.1).
- **Medium:** clipboard-«успех» без проверки reject/API (`PlanView:2271-2306`, `Constructor:4773-4814`, карточки);
  `window.open` при блокировке попапа не бросает → ложный «Печать»; MeetDay сохраняет внутри setState-updater и игнорирует `false`
  (`StrengthMeetDay.tsx:124-162`); `updateAnnualBlockWeeks` допускает 1 нед (validate 2–16) и не синкает `b.plan`;
  мультистарт не проверяет зазор дат; кнопки `◀/▶` года без `aria-label`/`type`.
- **Low/a11y:** `SectionCard` заголовок `minHeight:28`, свёрнутое тело остаётся в tab-порядке (`StrengthUI.tsx:218,229-236`);
  кнопки попапов <44px/без focus-trap; `TaAuditCards` кнопки дня/действий ~19–26px; имена планов 80 символов без `overflowWrap`;
  статус-сообщения без `role="status"`; `role/aria` у новых карточек не покрыты guard'ом.
- **Инфраструктура/доки:** устаревшие числа в `TA-PLANNER-BB-AUTO-PARITY-2026-12.md` (145/125/36 → 157/150/57; BB UI 311);
  §0/§1 `TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md` до-волновые; §10 «Осталось/незакоммиченные» устарели; шаг CI назван без TA.

---

## 4. Внедрение волны 5 (2026-12-17)

**Сделано (коммит `50b364184` + доки/CI/e2e):**

1. **P0 APK-safe выдача/печать/шаринг:** `strength-sport-export.ts`, `ta-ics`/`sm-ics`/`sm-export`/`sm-storage`/`wl-export`
   переведены на `core/apk-share` (`saveCsvApk`/`saveTextFileApk`/`saveBlobApk`/`printHtmlApk`/`copyOrShareText`);
   `clipboard.ts` `copyText` делегирует `copyOrShareText`; Constructor/PlanView/CalendarCard/SessionRunner: печать
   `printHtmlApk` (demoBlocked guard сохранён), JSON/ICS `saveTextFileApk`, копирование `copyText`, Telegram `copyOrShareText`
   (без `window.open`), честные статусы по outcome; в `scripts/check-apk-markers.mjs` добавлен SS-блок 7e
   (`CARDIO_HOSTILE` по всем `strength-sport/*.tsx` + 6 download-движкам + `mustContain`); тест `ta-wave5-apk-share-2026-12`.
2. **Аналитика/undo (рынок Backroom/Misura/Auxo):** `sessionLogAnalytics`/`formatSessionAnalyticsText`/`popLastSessionSetLog`
   в `strength-sport-session-runner.engine.ts` (make% по лифтам и %-зонам `<70/70-80/80-90/>=90/unknown`, rolling 7d объём
   vs прошлые 7д, эвристические адвизори с пометкой «РКИ в ТА нет», undo с фильтром planId) + UI `[data-runner-analytics]`,
   `[data-runner-undo]` в `StrengthSessionRunner.tsx`; тесты `ta-session-analytics-2026-12`, `ta-runner-analytics-ui-2026-12`.
3. **Год/мультистарт:** `updateAnnualBlockWeeks` — 2..16 и синк `b.plan` (`weeks`/`weeksData`/`inputSnapshot.weeks`;
   расширение beyond weeksData → null); PlanView: disabled-правила `−1/+1/✕`, `◀/▶` с `type="button"`/`aria-label`,
   сообщение при null; `handleBuildMultiMeet` проверяет мин. зазор дат (`6*7 + clamp(transition,1,4)*7`) и не пишет
   annual при пересечении; тесты обновлены.
4. **UI-кит/a11y/честность:** `StrengthUI.tsx` — SectionCard шапка 44px, свёрнутое тело `inert`, попапы `type="button"`,
   ≥44px, numeric `role="dialog"`/`ref`/`tabIndex`/focus, focus-trap Tab/Shift+Tab, `hint?: ReactNode` у
   `StrengthPopupSelect/Number`; `TaAuditCards` — дневник попыток реально сохраняется (`persistAttempts` +
   `[data-attempts-save-error]` при квоте), кнопки ≥44px; `StrengthMeetDay` — единая точка персиста в
   `useEffect([state])` (ошибка на тиках → `data-meet-save-error`), копирование `copyText` + статус;
   `StrengthPlansLibraryCard` — `onLoad` boolean|void, статусы not-found/квота, перенос длинных имён;
   Reminders catch → error; Technique/Cue/Trends копирование `copyText` + честные статусы; Pelvic role=status;
   тесты `ta-wave5-ui-honesty-2026-12`, `ss-popup-a11y` расширены.
5. **UX-паритет с BB-Auto:** новый `strength-sport-wizard-nav.ts` (`SS_WIZARD_DRAFT_KEY`, `resolveSsOpenStep`,
   `parse/serializeSsWizardDraft`, `buildSSReadinessChecks`); Constructor — персист черновика параметров+шага (при плане
   приоритет снапшота плана), «🔄 Начать заново» с inline-подтверждением (чистит текущий план/год/сезон, сохраняет
   библиотеку/черновик), 8+ подсказок «почему так» (`data-ss-hint`), карточка «Готовность к сборке» на split
   (`readiness-card`, кнопки к параметрам/атлету), карточка «Диагностика и инструменты» в quality (`tools-card`,
   deep-links), библиотека планов восстанавливает параметры из снапшота и открывает шаг «5 План»;
   `TrainingScreen.tsx` (+4 строки whitelist `wl_diagnostics_hub`/`strongman_diagnostics_hub`/`exercise_lab` в
   обработчике `training-open-tab`); тесты `ta-wizard-draft-nav-2026-12`, `ta-wave5-bb-parity-ui-2026-12`,
   `ta-tools-deeplinks-2026-12`.
6. **CI/скрипты:** `package.json` — `test:ta`; `.github/workflows/ci.yml` — шаг «Run TA/Strong planner regression tests»
   и переименованный Playwright-шаг; `e2e/ta-planner-smoke.mjs` — dev по умолчанию/`E2E_USE_DIST=1` preview, health-check
   сервера, проверка demo-баннера по фактическому `usedPlaceholderWorkMax`, расширенные React-ошибки, закрытие браузера
   в `finally`; `ta-planner-smoke` прошёл (dev) без page/React-ошибок.

7. **Фикс-раунд по независимому ревью (High + Medium + Low):** приоритет режима/слабых точек хаба
   (`he_strength_sport_mode` / `he_planner_apply weakpoints`) над черновиком мастера; `applyPlanSnapshot` сбрасывает
   отсутствующие в снапшоте опциональные поля (нет stale-параметров при загрузке плана из библиотеки); undo последнего
   сета в раннере не применяет удаление в UI при отказе storage; `WLDiagnosticsHub` ICS-экспорт переведён с
   `downloadTAIcs` на `saveTextFileApk` с честным исходом (+ `downloadTAIcs` в DOWNLOADERS guard-теста);
   `updateAnnualBlockWeeks` подрезает легаси-блоки (`weeks > weeksData.length`) к длине плана; «Готовность к сборке»
   больше не пугает placeholder'ом `frontSquat` (85% от приседа) и считает `anyFilled` по mode-релевантным лифтам;
   фокус numeric-попапа остаётся на autoFocus-инпуте (не перетирается контейнером); статус экспорта дневника попыток
   (`role=status`); диапазон недель черновика 2..16, `resolveSsOpenStep` учитывает сохранённый annual, сброс чистит и
   `he_strength_annual_sync_v1`, даты мультистарта валидируются `isIsoDate`; SS-блок 7e сканирует `clipboard.ts`/
   `useStrengthSportWizard.ts` и новые hostile-паттерны; CI-шаг дополнен новыми тестами волны 5; доки — актуальные 150/57.

**Проверки (финальный снапшот):** `vitest run src/engines/strength-sport src/ui/screens/strength-sport` —
**207 файлов / 2416 тестов passed**, exit 0; полный `tsc --noEmit` — **exit 0** (без вывода); `node scripts/check-apk-markers.mjs` — OK;
`e2e/ta-planner-smoke.mjs` (vite dev) — OK, 0 page/React errors; Prettier — изменённые/новые файлы зоны и доки чистые.
Итог зоны: движковых модулей 157, engine-тестов 150, UI-файлов 22 (17 `.tsx` + 5 `.ts`), UI-тестов 57.

---

## 4a. Волна 6 — закрытие остаточных пунктов (2026-12-17)

1. **PlanView: история правок, даты, прогресс и сравнение недель:** новый чистый движок
   `strength-sport-plan-history.engine.ts` — `createPlanHistory`/`recordPlanHistory`/`undoPlanHistory`/`redoPlanHistory`
   (глубокие клоны снимков, лимит 20, без мутаций), `shiftPlanDates(plan, days)` (валидация ISO, ±1д/±1н, сдвиг старта,
   даты пика и `sessions[].date`, null при отсутствии/некорректности даты), `buildWeekProgress(plan, logs)` (сеты
   план/факт/сделано, %, тоннаж и дедуп логов по planId+week по уникальному ключу сета), `comparePlanWeeks(plan, weekA, weekB)`
   (A/B/Δ). В
   `StrengthSportPlanView` — проп `onUpdatePlan?`, кнопки `data-ss="plan-undo"/"plan-redo"`, `history-msg` (role=status),
   блок `date-shift` с `shift-minus-day/plus-day/minus-week/plus-week`, прогресс-бары `week-progress` в шапках недель,
   карточка `weeks-compare` на kit-`StrengthPopupSelect`; Constructor пробрасывает `onUpdatePlan` (derived + save до
   `setPlan`: при `false` состояние и история не меняются; сдвиг дат синкает дату пика и понедельничный старт мастера) и
   показывает ошибку квоты; прогресс перечитывает журнал по `onLogChange` (`logTick`). Тесты `ta-plan-history-2026-12` (16)
   и `ta-plan-history-ui-2026-12` (9).
2. **Профиль техники 99 id и поиск:** в `strength-sport-exercise-instructions.engine.ts` у `SSExerciseInstruction`
   появились обязательные `stretch/peak/mmc/tempo/order/progression` для всех 99 id (таблицы по 9 паттернам + `custom` +
   23 точечных override; `mmc` помечен «ориентир, не диагноз», PMID не выдумывались), новые
   `listAllInstructionSummaries()` (99) и `searchInstructionIds(query)` (case-insensitive, ё→е, AND по словам, RU-синонимы).
   `StrengthTechniqueCard` получил поиск `technique-search` (type=search, ≥44px, статус `technique-search-status`,
   результаты `technique-all-results`/`technique-result`), секции `technique-stretch|peak|mmc|tempo|order|progression`;
   выбор из поиска работает без плана; копирование включает новые поля. Тесты `ta-exercise-profile-2026-12` (13) и
   `ta-technique-search-ui-2026-12` (8).
3. **Готовность к сборке, Quick-start, сравнение библиотеки:** в `strength-sport-wizard-nav.ts` — `SSReadinessFixId`
   (`clear_cycle`/`clear_competition_date`), `applySSReadinessFix` (чистый патч одного поля + тексты), `fix` только у
   warn-цикла и warn-дат; `SS_QUICK_STARTS` / `buildSSQuickStartPatch` (base/pro: только параметры сборки — goal/level/
   weeks/days/методика/DUP/волна/делоды, без ПМ/дат/атлета/травм/контеста). В Constructor — кнопки
   `data-ss="readiness-fix-*"` и `quick-base`/`quick-pro` (≥44px, честные сообщения, ПМ не трогаются). В
   `strength-sport-plan-library.engine.ts` — `compareSSPlans(a, b)` (сводки/дельты, без мутаций), в
   `StrengthPlansLibraryCard` — выбор до 2 планов `library-pick`, `library-compare-result` с Δ(B−A) и подписью
   «Сравнение параметров, не рекомендация». Тесты: `ta-wizard-draft-nav-2026-12` (+юнит-кейсы), `ta-plan-compare-2026-12`,
   `ta-wave6-constructor-2026-12`, `ta-plan-library-ui-2026-12`.
4. **Словарь терминов/FAQ и guard хабов:** новый `StrengthGlossaryCard.tsx` — 37 терминов + 8 FAQ, 5 категорий,
   поиск `glossary-search` (регистр/ё→е), `glossary-search-status` (role=status), `glossary-empty`, дисклеймер;
   смонтирован в шаге «Качество» Constructor (`data-ss="glossary-host"`, свёрнут по умолчанию). В
   `scripts/check-apk-markers.mjs` блок 7e-SS расширен: `SS_HUB_FILES` = `WLDiagnosticsHub.tsx` + `StrongmanDiagnosticsHub.tsx`
   (сканируются `SS_HOSTILE`, добавлены 8 `mustContain` на `printHtmlApk/saveTextFileApk/saveCsvApk/shareOutcomeLabel`);
   реальных hostile-вызовов в хабах нет (в WL — только комментарий, пропускается `isCommentLine`). Тесты
   `ta-glossary-card-ui-2026-12` (6) и `ta-wave6-hub-guard-2026-12` (6).
5. **Единый экспортный набор export+PlanView:** новый `StrengthExportActions.tsx` (`data-ss="export-actions"`) — 7 общих
   действий (копировать отчёт, печать через `printHtmlApk` с demoBlocked-гейтом, дайджест, Telegram через
   `copyOrShareText` без `window.open`, CSV, XLSX, ICS) с честными статусами и кнопками ≥44px; встроен в шаг export
   Constructor и секцию `exports` PlanView, специфичные действия (JSON/пакет тренеру/облако/импорт/программа/сессия/старт)
   остались на местах, дублей обработчиков в Constructor/PlanView нет (source-guard в `ta-export-actions-unified-2026-12`);
   `mustContain` 7e-SS проверяет код без комментариев, `printHtmlApk`/`copyOrShareText` закреплены на
   `StrengthExportActions.tsx`.
6. **CI/доки:** шаг CI «Run TA/Strong planner regression tests» дополнен 9 новыми тестами волны 6 и 2 обновлёнными (всего 27 файлов в шаге);
   обновлены числа/статусы в `TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md`, `TA-PLANNER-BB-AUTO-PARITY-2026-12.md`,
   `TA-CONTENT-METHODOLOGY-2026-12.md`.

7. **Фикс-раунд по независимому ревью волны 6:** Constructor→PlanView `onReplaceExercise`/`onUpdatePlan` сохраняют
   план до `setPlan` и при `false` не меняют состояние/историю (плюс синк даты пика и понедельничного старта мастера при
   сдвиге дат); прогресс недель перечитывает журнал по `logTick`/onLogChange; `buildWeekProgress` дедуплицирует тоннаж по
   уникальным сетам и не затирает валидную нагрузку NaN-дублем; `mustContain` 7e-SS проверяет код без комментариев
   (`printHtmlApk`/`copyOrShareText` закреплены на `StrengthExportActions.tsx`, PlanView — реальный `copyText`); поиск
   синонимов — по границе слова/токена (`тяга` не цепляет `pullup`, `спина` — `back_squat`); `compareMsg` очищается при
   удалении выбранного плана; в CI-шаг добавлены обновлённые `ta-plan-library-ui` и `ta-p1b-ui` (27 файлов); доки
   уточнены (в т.ч. границы `TA-CONTENT-METHODOLOGY`). Тесты: `ta-plan-history-ui` +1 (обновление прогресса после раннера),
   `ss-constructor-save-honesty` +1 source-guard, ассерты дедупа тоннажа/синонимов — всего 216 файлов / 2515 тестов.

**Проверки (финальный снапшот волны 6):** `vitest run src/engines/strength-sport src/ui/screens/strength-sport` —
**216 файлов / 2515 тестов passed**, exit 0; `npm run type-check` — **exit 0**; `npm run verify:apk-design` — OK;
`node scripts/check-apk-workflow.mjs` — OK; `e2e/ta-planner-smoke.mjs` (vite dev) — OK, 0 page/React errors;
Prettier по изменённым/новым файлам зоны и докам — clean; `git diff --check` — 0.
Итог зоны: движковых модулей 158, engine-тестов 153, UI-файлов 24 (19 `.tsx` + 5 `.ts`), UI-тестов 63.
Коммит волны 5 — `50b364184`; волна 6 — отдельный коммит после зелёных проверок; пуш не выполнялся.

---

## 4b. Волна 7 — контентное наполнение богаче BB-Auto (2026-12-17)

1. **Strongman Event Playbook:** новый `strength-sport-sm-event-playbook.engine.ts` (`SM_EVENT_PLAYBOOK` на все 38
   ивентов `EVENT_META`: 14 полей — класс/формат/снаряды/сетап/шаги/cue/ошибки/прогрессия/безопасность/регламент/
   источник/evidence; 36 expert + 2 heuristic) + `StrengthSmEventPlaybookCard` (`data-ss="sm-event-book"`, поиск,
   статус, секции `data-sm-event-section`, дисклеймер «не регламент контеста»); тесты 17; док
   `docs/TA-CONTENT-SM-EVENT-PLAYBOOK-2026-12.md`.
2. **IWF Rules Pro:** `strength-sport-ta-rules.engine.ts` (8 секций / 32 пункта: категории, попытки 3+3/1 кг/+1 кг/20-кг
   правило, таймеры/2 изменения/30 с, взвешивание, Sinclair/GAMX, диски/гриф/замки, границы «нет данных»; ключевые
   числа импортированы/сверены с константами движков) + `StrengthTaRulesCard` (`data-ss="ta-rules-pro"`); тесты 25;
   док `docs/TA-CONTENT-IWF-RULES-2026-12.md`.
3. **Methodology Guide + реестр доказательности:** `strength-sport-methodology-guide.engine.ts` (10 разделов, 36
   пунктов, `MG_EVIDENCE_ROWS` — все 9 тегов `strength-sport-evidence.ts` с программной сверкой PMID/уровней/текстов)
   + `StrengthMethodologyGuideCard` (`data-ss="methodology-guide"`); тесты 20; док
   `docs/TA-CONTENT-METHODOLOGY-GUIDE-2026-12.md`.
4. **Cycles Guide:** `strength-sport-cycles-guide.engine.ts` (все 32 цикла: 14 ТА / 14 стронг / 4 гибрид, 250 недель;
   26 explicit / 6 not_stated источников из шапок файлов; фильтры/поиск/сравнение 2 циклов) +
   `StrengthCyclesGuideCard` (`data-ss="cycles-guide"`); тесты 29; док `docs/TA-CONTENT-CYCLES-GUIDE-2026-12.md`.
5. **Strongman Cue/Drill Pack:** `strength-sport-sm-cue-pack.engine.ts` (`SM_CUE_PACK` — все 18 тегов
   `SM_ERROR_TAG_RU` из `SM_CORRECTIVES`/`SM_BIOMECH` с correctiveIds/драми/источником + 6 ивент-фазовых гайдов) +
   `StrengthSmCuePackCard` (`data-ss="sm-cue-pack"`); тесты 17; док `docs/TA-CONTENT-SM-CUE-PACK-2026-12.md`.
6. **Glossary PRO:** `strength-sport-glossary-pro.ts` (53 новых термина + 10 FAQ в 4 категориях: правила IWF,
   стронг-ивенты/форматы, группы атлетов, доказательность; id не пересекаются с `StrengthGlossaryCard`) +
   `StrengthGlossaryProCard` (`data-ss="glossary-pro"`); тесты 20; док `docs/TA-CONTENT-GLOSSARY-PRO-2026-12.md`.
7. **Монтаж/CI/доки:** `StrengthTaRulesCard` и (для стронга/гибрида) `StrengthSmEventPlaybookCard`/
   `StrengthSmCuePackCard` смонтированы в шаге «План» (свёрнуты); `StrengthGlossaryProCard`,
   `StrengthMethodologyGuideCard`, `StrengthCyclesGuideCard` — в шаге «Качество» рядом с `glossary-host` (свёрнуты);
   CI-шаг «Run TA/Strong planner regression tests» дополнен 12 тестами (39 файлов в шаге); обновлены `TA-PLANNER-*`,
   `TA-CONTENT-METHODOLOGY-2026-12.md`.

7. **Фикс-раунд по независимому ревью волны 7:** подзаголовок Methodology Guide исправлен на «6 уровней · 9 тегов
   доказательности»; в Cycles Guide добавлены фильтры периода/недель/оборудования (kit-чипы, сверены с
   `filterCyclesGuide`); текст фаз методики приведён к фактическому `buildPhaseDistribution` (5/4/1 и 3/3/2/3/1, без
   устаревших процентов), тейпер — к `TAPER_CESSATION_DAYS`/«не по фиксированным 4 дням», OHS уточнён как «OHS/присед»;
   Cue Pack считает пустое состояние с учётом фазовых гайдов и получил отдельный счётчик; `getCyclesGuide`/
   `compareCyclesGuide` возвращают копии; поиск Glossary PRO — AND по токенам; `SectionCard.lazyBody` не монтирует
   тела 6 новых тяжёлых карточек до первого раскрытия; source-guard монтажа 6 карточек в `ss-wiring`; обновлены
   устаревшие абзацы 5 новых доков; e2e-таймауты холодного dev подняты (без ослабления проверок).

## 4c. Волна 8 — коуч по плану, прогресс журнала, cue-пак 16+кондиция, тейпер (2026-12-18)

1. **Plan Coach:** новый `strength-sport-plan-coach.engine.ts` (`buildPlanCoach` — 17+ правил из существующих полей/
   текстов: validation.errors, placeholder-ПМ, ratioWarnings, autoregulation, mockMeet/WL rules, даты/контест/пик,
   weeklyLoadVolatility, readiness, masters, female, volumeAudit, inolAudit, forecast/attemptBasis, scoreCheckin,
   sessionLogAnalytics; без новых порогов/PMID) + `StrengthPlanCoachCard` (`data-ss="plan-coach"`, статус/список/
   источники/действия-переходы/дисклеймер, `lazyBody`); смонтирован в Constructor (шаг «План», `plan-coach-host`,
   `onOpenStep → go`); тесты 14 (8 движок + 6 UI); док `docs/TA-CONTENT-PLAN-COACH-2026-12.md`.
2. **Log Progress:** новый `strength-sport-log-progress.engine.ts` (`buildLogProgress`/`formatLogProgressText` —
   переиспользуют `sessionLogAnalytics`, `cycleReport`, `sessionSummary`, `estimateE1RM`; `lifts`/e1RM/лучший вес,
   `sessions` по week+day, `totalPrs` из cycleReport, advisories/note) + `StrengthLogProgressCard`
   (`data-ss="log-progress"`, пустое состояние, «Обновить» из localStorage, «К тренировке», `lazyBody`); смонтирован
   в PlanView рядом с `StrengthTrendsCard` (`onOpenRunner → setRunnerOpen(true)`); тесты 12 (6+6); док
   `docs/TA-CONTENT-LOG-PROGRESS-2026-12.md`.
3. **Strongman Cue/Drill Pack 16 фаз + conditioning:** `SM_CUE_PACK_EVENT_GUIDES` расширен с 6 до 16 (по одному на
   каждую фазу `SM_BIOMECH`, id `phase_<weakPoint>`), добавлен `SM_CUE_PACK_CONDITIONING` (3 цели
   `allSMCondSessions`: alactic/lactic/aerobic + cue/ошибки/дриллы из `SM_BIOMECH.conditioning`/`SM_CORRECTIVES`),
   `searchSmCuePackConditioning`, блок `sm-cue-pack-conditioning` в карточке; тесты обновлены (10 движок + 8 UI),
   док `docs/TA-CONTENT-SM-CUE-PACK-2026-12.md` обновлён.
4. **Тейпер без «4 дней»:** `taperCessationSummary`/`strongmanCessationSummary` (значения из
   `TAPER_CESSATION_DAYS`/`cessationDaysFor`) в `strength-sport-taper.engine.ts`; `buildTaperRationale` принимает
   `opts.sex`, builder передаёт пол и использует `cessationDaysFor` для `need` в обоих режимах; export/PlanView/
   `ta-methodology` больше не содержат «за 4 дня»; новый тест `ta-taper-cessation-2026-12` (3) + смежные зелёные;
   доки `TA-CONTENT-METHODOLOGY*`, `TA-CONTENT-IWF-RULES` обновлены.
5. **Монтаж/CI/доки:** `ss-wiring` source-guard на `plan-coach-host`/`log-progress`; CI-шаг «Run TA/Strong planner
   regression tests» дополнен 5 тестами (44 файла в шаге); обновлены `TA-PLANNER-AUDIT-ROUND2`, `TOP-GAP`, `PARITY`,
   `TA-CONTENT-METHODOLOGY-2026-12.md`.

## 4d. Волна 9 — копирование справочников, факт журнала в сравнении недель, undo/redo года (2026-12-18)

1. **Копирование текстов 6 справочников (честный статус):** per-entry кнопки «📋 Копировать» через `copyText`
   (`clipboard.ts` → `core/apk-share`; без `navigator.clipboard`/`window.open`/`URL.createObjectURL`) в
   `StrengthTaRulesCard`, `StrengthMethodologyGuideCard`, `StrengthGlossaryProCard`, `StrengthSmEventPlaybookCard`,
   `StrengthCyclesGuideCard`, `StrengthSmCuePackCard`: `data-ss="<card>-copy"` + `data-copy-id`, `type="button"`,
   `minHeight: 44`; один статус на карточку `data-ss="<card>-copy-status"` (`data-copy-ok="ok|fail"`, `role="status"`,
   `aria-live="polite"`): «Скопировано: <label>» / «Не удалось скопировать — буфер недоступен». Форматтеры только из
   существующих полей: `taRuleAsText`, `mgGuideItemAsText`, `glossaryProTermAsText`/`glossaryProFaqAsText`,
   `smCuePackEventGuideAsText`/`smCuePackConditioningAsText`/`smCuePackConditioningGoalAsText`
   (`formatSmEventPlaybook`/`formatCyclesGuideText`/`smCuePackAsText` уже были); без новых фактов/PMID/URL.
   Статус копирования — один на карточку в корне (не зависит от фильтра поиска), устаревшие ответы
   `copyText` отбрасываются по счётчику (`copySeqRef`).
2. **Сравнение недель по факту журнала:** `comparePlanWeeksActual(plan, weekA, weekB, logs)` в
   `strength-sport-plan-history.engine.ts` переиспользует `buildWeekProgress` (фильтр `planId`+`week`, дедуп сетов,
   `made`, тоннаж) — строки A/B/дельты B−A (sets/made/проценты/тоннаж), неделя без записей → честные нули,
   несуществующая → `null`; в `StrengthSportPlanView` блок `data-ss="compare-actual"` (строки `actualSets`/
   `actualMade`/`actualTonnage`) или `compare-actual-empty` («нет записей в журнале»); `comparePlanWeeks` не менялся.
3. **Undo/redo годового редактора:** `strength-sport-annual.ts` — `AnnualSSHistory`, `cloneAnnualSnapshot`,
   `createAnnualHistory`, `canUndo/RedoAnnualHistory`, `record/undo/redoAnnualHistory` (семантика истории плана:
   клоны, лимит 20, без мутации входа); `StrengthSportPlanView` — снимок «до» для перестановки/недель ±1/удаления
   блока, кнопки `data-ss="annual-undo"`/`annual-redo` (`type="button"`, `minHeight: 44`, disabled без истории),
   `annual-history-msg` (`role="status"`), сброс истории при смене `annual.id`; `onAnnualChange` теперь
   возвращает `boolean | void` (`false` = отказ хранилища/квоты): снимок пишется только при совпадении
   пришедшего `annual` с ожидаемым «после», при отказе история не двигается и success-тост не перетирает
   предупреждение о квоте.
4. **E2E/CI/тесты/доки:** `e2e/ta-planner-smoke.mjs` проверяет `weeks-compare`, `log-progress`, `plan-coach-host`/
   `plan-coach`, `ta-rules-pro-host` (шаг «План») и `glossary-pro-host`/`glossary-pro`/`methodology-guide-host`/
   `cycles-guide-host` (шаг «6 Качество»); CI-шаг «Run TA/Strong planner regression tests» +4 тест-файла (48 файлов
   в шаге); новые тесты `ta-week-compare-actual-2026-12`, `ta-annual-history-2026-12` (+UI версии), дописаны тесты
   форматтеров/копирования в 8 существующих файлов; новый док `docs/TA-COPY-COMPARE-ANNUAL-2026-12.md`; обновлены
   `TA-PLANNER-AUDIT-ROUND2`, `TOP-GAP`, `PARITY`.

## 4e. Волна 10 — недельная динамика журнала, профиль интенсивности плана, e2e-интеракции (2026-12-18)

1. **Log Progress 2.0 — план vs факт и недели:** `buildLogProgress` расширен полями `weeks: LogWeekProgress[]`
   (база — `buildWeekProgress`, + `bestE1rmKg`/`bestWeightKg` по неделе и лифтам через `estimateE1RM` по
   уникальным сетам `uniquePlanLogsByWeek` из plan-history — дубли не завышают; округление 0.1) и
   `totals: LogProgressTotals` (`plannedSets/doneSets/madeSets`, `donePct`/`madePct` по clampPct-семантике
   `buildWeekProgress`, `tonnagePlannedKg`/`tonnageDoneKg`); `formatLogProgressText` — строка «План vs факт…» и
   недельные строки (пустая неделя — «нет записей в журнале», без ложных 0%); `StrengthLogProgressCard` —
   `log-progress-plan-fact`, `log-progress-weeks`/`log-progress-week[data-week]` с `role="progressbar"` и clamp
   `donePct%`; тесты 10 движок + 7 UI; док `docs/TA-CONTENT-LOG-PROGRESS-2026-12.md` обновлён.
2. **Профиль интенсивности плана:** новый `strength-sport-plan-intensity.engine.ts` (`buildPlanIntensity`,
   `formatPlanIntensityText` — плановые `workSets[].pct` по зонам аналитики журнала через экспортированную
   `bandForPct` из `session-runner.engine.ts` (теперь `null/NaN/≤0` → `unknown`), ср./max % по неделям/итогу,
   `unknown` для сетов без pct; без новых порогов/PMID/URL) + `StrengthPlanIntensityCard` (`data-ss="plan-intensity"`, `lazyBody`, пустое
   состояние `role="status"`, `plan-intensity-total`/`week`/`band`/`note`); смонтирован в
   `StrengthSportPlanView` (`data-ss="plan-intensity-host"`, `defaultOpen={false}`), guard в `ss-wiring`;
   тесты 8+6; док `docs/TA-CONTENT-PLAN-INTENSITY-2026-12.md`.
3. **Недельный прогресс в PlanView:** строка `week-progress` показывает `сделано … (make%)` и
   `тоннаж факт/план кг` (поля `SSWeekProgress` из `buildWeekProgress`, без новых расчётов); тест
   `ta-plan-history-ui` дополнен.
4. **E2E-интеракции:** `e2e/ta-planner-smoke.mjs` с `permissions: ['clipboard-read','clipboard-write']`:
   раскрывает `ta-rules-pro` → клик копирования → статус «Скопировано:» + непустой буфер
   (`clipboard.readText()`, недоступность API — явная ошибка); раскрывает `log-progress` → строго честное
   пустое состояние на чистом профиле (`role="status"`, `log-progress-total` при этом запрещён); проверяет
   `compare-actual-empty` («нет записей в журнале») и наличие `plan-intensity-host`/`plan-intensity`; прогон OK.
5. **CI/доки:** CI-шаг +2 тест-файла (50 файлов в шаге); обновлены §4e, `TOP-GAP`, `PARITY`, доки
   `TA-CONTENT-PLAN-INTENSITY-2026-12.md`, `TA-CONTENT-LOG-PROGRESS-2026-12.md`.

## 4f. Волна 11 — факт по %-зонам в профиле интенсивности, e1RM по лифтам по неделям, авто-обновление по журналу (2026-12-18)

1. **Plan Intensity 2.0 — факт по журналу:** в `strength-sport-session-runner.engine.ts` экспортирована
   существующая `plannedPctForLogEntry` (поведение не менялось); в `strength-sport-plan-intensity.engine.ts` —
   `PlanIntensityFactBand/Week/Fact`, `buildPlanIntensityFact(plan, logs?)` (сырые записи журнала, фильтр
   `planId` как в `sessionLogAnalytics`, включая пустой `plan.id`; зона `bandForPct(plannedPctForLogEntry(...))`;
   нормализация недели `Math.trunc` + fallback по индексу как в `findWeek`; `makePct` round 0.1; totals byBand
   совпадают с `sessionLogAnalytics.byBand`) и `formatPlanIntensityFactText`; `StrengthPlanIntensityCard` —
   props `{ plan, logs?, defaultOpen? }` (`logs === undefined` → `loadSessionLog()`), блоки
   `plan-intensity-fact-total`, `plan-intensity-fact-band[data-band]`, `plan-intensity-week-fact`,
   `plan-intensity-fact-note` (честное «нет записей в журнале» без логов).
2. **Log Progress 3.0 — недельная динамика e1RM по лифтам:** `LogLiftWeekProgress { week, attempts, made,
   bestE1rmKg, bestWeightKg }`, `LogLiftProgress.byWeek` (по уникальным сетам `uniquePlanLogsByWeek` +
   `estimateE1RM`, порядок — недели плана затем прочие по номеру); `lifts` переведены на уникальные сеты
   (attempts/made/makePct + лучший e1RM/вес — без дублей; сырая аналитика остаётся в `report.analytics`);
   нулевой e1RM/вес → «—» (UI и `formatLogProgressText`), пустая неделя — «нет записей в журнале»;
   `StrengthLogProgressCard` — `log-progress-lift-weeks`/`log-progress-lift-week[data-week]`.
3. **PlanView/интеграция:** `StrengthSportPlanView` передаёт `logs={sessionLogs}` в `StrengthPlanIntensityCard`
   и `StrengthLogProgressCard` (факт обновляется по `logTick` после раннера); `ss-wiring` guard обновлён;
   тест `ta-plan-history-ui` проверяет обновление факта интенсивности после записи сета.
4. **E2E/тесты/доки:** `e2e/ta-planner-smoke.mjs` раскрывает `plan-intensity` (недели `data-week`, зоны
   `data-band`, итог, заметка «Ориентир методики») и на чистом профиле проверяет `plan-intensity-fact-total`/
   `plan-intensity-week-fact` «нет записей в журнале» + отсутствие `plan-intensity-fact-note`; дописаны тесты
   движка/UI (`ta-plan-intensity*`, `ta-log-progress*`, `ta-plan-history-ui`); обновлены
   `TA-CONTENT-PLAN-INTENSITY-2026-12.md`, `TA-CONTENT-LOG-PROGRESS-2026-12.md`, `TA-PLANNER-*`.
   Фикс-раунд по ревью: выравнивание лифтов по уникальным сетам, «—» вместо «0 кг», нормализация дробной
   недели/пустой `plan.id` в факте, `logs={sessionLogs}` для LogProgress, строгие e2e-проверки факта.

## 4g. Волна 12 — PR-события по журналу и копирование отчётов (2026-12-18)

1. **PR-события (e1RM) в «Прогрессе по журналу»:** в `strength-sport-session-runner.engine.ts` добавлены
   `CyclePrEvent` и `cyclePrEvents(plan, log)` (существующие `prevWeekMaxE1rmMap` + `collectPrHits`, round1,
   фильтр `planId`, только недели `plan.weeksData`, сортировка неделя↑/e1rm↓/exerciseId; `cycleReport` не
   менялся); `LogProgressReport.prEvents`, `formatLogProgressText` — блок «PR (e1RM выше лучшего в более ранних
   неделях):» (при `prevBestKg === 0` — «(было —)», без ложного «0 кг»; несколько хитов/сырые дубли — как в
   `cycleReport`); `StrengthLogProgressCard` — блок `log-progress-prs`/`log-progress-pr[data-week][data-ex]`.
2. **Копирование отчётов:** `StrengthLogProgressCard` — кнопка `log-progress-copy` (доступна и при пустом журнале)
   → `copyText(formatLogProgressText(report))`, статус `log-progress-copy-status` (`data-copy-ok`, `role=status`,
   `aria-live=polite`, «Скопировано: отчёт прогресса» / «Не удалось скопировать — буфер недоступен»); `copySeqRef`
   отбрасывает устаревшие ответы; `StrengthPlanIntensityCard` — кнопка `plan-intensity-copy` (в непустом
   состоянии) → `formatPlanIntensityText` (+ `formatPlanIntensityFactText` при логах), статус
   `plan-intensity-copy-status`.
3. **Импорт/устойчивость:** `validateImportedPlanStructure` (`strength-sport-plan-io.engine.ts`) отклоняет
   дублирующиеся номера `weeksData[].week` (инвариант `prEvents.length === totalPrs` на плане с уникальными
   неделями).
4. **E2E/тесты/доки:** `e2e/ta-planner-smoke.mjs` — клик `plan-intensity-copy` (статус «Скопировано:» + буфер
   содержит «Профиль интенсивности плана») и `log-progress-copy` на чистом профиле (буфер содержит «Журнал
   сессий пуст»); дописаны тесты движка/UI (`ta-log-progress*` 21+17, `ta-plan-intensity-ui*`, `ta-plan-io`),
   гонка `copySeqRef`, множественные PR-хиты/сырые дубли; обновлены `TA-CONTENT-LOG-PROGRESS-2026-12.md`,
   `TA-CONTENT-PLAN-INTENSITY-2026-12.md`, `TA-PLANNER-*`. Фикс-раунд по ревью: «(было —)» при `prevBestKg = 0`,
   тесты гонки копирования и мульти-PR/дублей, валидация дублей недель при импорте, точность ссылок в доках.

## 4h. Волна 13 — аудит багов/недоделок и про-харденинг планировщика (2026-12-18)

1. **Аудит:** две read-only разведки (`explore`: движки и UI/монтаж) + независимый `reviewer` (раунд 1 и
   точечный раунд 2), исправления — 4 воркстрима и раунды 2–3; полный перечень — `docs/TA-PLANNER-PRO-HARDENING-2026-12.md`.
2. **P1-баги закрыты:** чек-ин честно сообщает отказ хранилища (`saveCheckins` → boolean); Plan Coach в
   конструкторе обновляется после раннера (`refreshTick`/`onLogChange`); раннер не применяет несOC-сохранённый
   сет (pending-очередь, undo, очистка при смене плана, тост «Сет отменён»); засеянные демо-ПМ помечаются как
   демо по ключам (`userWorkMaxKeys`, `demoWorkMaxKeys`, сохранение в `inputSnapshot`) вместо «ПМ заданы
   полностью (5/6)»/ложного `ok`; тейпер без даты приведён к `WL_TAPER`/`WINWOOD_TAPER`/toro4 (включая
   deload+taper, `taperWeeks` 0..2, единый `resolveSessionDateTaper`, rationale по факту, дат-тейпер не на
   deload); `updateAttemptEntry`/`importAttemptLog` сохраняют `snatchWins`/`cleanJerkWins`; дедуп библиотеки
   только для полного builder-снимка + транзакционная запись/откат, миграция синтезирует `workSets`;
   `replaceExerciseInPlan` через общий `resolveStrengthSportWeight` (паритет с builder, bodyweight → вес 0,
   `recomputeWeekTotals`, очистка pct при kept-весе).
3. **P2/P3-недоделки закрыты:** `pct` при инъекциях (без глобального refresh, чужие pct/faithful-цикл не
   ломаются); volume-audit предпочитает `ws.pct`; Plan Coach Masters по фактическим сессиям; годовой план
   (пустые plans/competitions guard, уникальные `block.id`, `totalWeeks`, warning невалидной даты, текст
   валидатора = WL/Winwood); date-хелперы `null` вместо `NaN`; `medleyEvents` per-event + единый порядок
   contest → preview → events, dirty-флаги слайдеров (дефолты не перетирают контест), пересчёт reps/комментария
   медли по группе; CSV `Дист`/`ВремяCap`; JSON-валидация/миграция (id/goal/level/patternId/session.day/week/
   числа/weeks) + печать taper по номеру недели; ICS (`DTSTAMP` UTC-Z, экранирование, `startDateOverride`,
   TA `w.week-1`, сезон `isIsoDate`); напоминания (отмена при 0/ошибке); импорт/сезон синхронизируют мастер
   (`applyPlanSnapshot` полностью сбрасывает опциональные поля, показывает warnings; save→sync и даты сезона);
   «Обновить» Log Progress через `onRefresh`; «Из профиля» через `loadTrainingProfile`; тон `msg`
   (`isSSWarnMsg`); `type="button"`/`aria-label`/44px/`lazyBody`; импорт дневника попыток через textarea
   (без `navigator.clipboard.readText`, guard `SS_HOSTILE` ловит `navigator.clipboard`); подтверждение
   удаления плана/Enter в rename; live-region календаря/дневника; единый live-region `msg`. E2E раскрывает
   `plans-library` (`lazyBody`).
4. **CI/доки:** CI-шаг + `ss-wave13-constructor-planview-fixes.test.tsx` (51 уникальный тест-файл); новый док
   `docs/TA-PLANNER-PRO-HARDENING-2026-12.md` (включая честные остаточные ограничения); обновлены `TOP-GAP`,
   `PARITY`.

**Проверки (финальный снапшот волны 13):** `vitest run src/engines/strength-sport src/ui/screens/strength-sport` —
**240 файлов / 2907 тестов passed**, exit 0; `npm run type-check` — в зоне strength-sport ошибок нет, общий прогон
возвращает exit 2 из-за единственной чужой ошибки вне зоны (`src/engines/arm/arm-waf.engine.ts(385,68) TS2339` —
незакоммиченные правки другой сессии); `npm run verify:apk-design` — OK; `node scripts/check-apk-workflow.mjs` — OK;
`e2e/ta-planner-smoke.mjs` (vite dev) — OK, 0 page/React errors; Prettier по 77 изменённым файлам зоны — clean;
`git diff --check` — 0. Итог зоны: движковых модулей 167, engine-тестов 165, UI-файлов 33 (28 `.tsx` + 5 `.ts`),
UI-тестов 75, тест-файлов 240; CI-шаг — 51. Волна 12 закоммичена — `263f0900e` (15 файлов); волна 13 — изменения
в рабочем дереве (коммит не выполнялся; пуш не выполнялся).
**Проверки (финальный снапшот волны 12):** `vitest run src/engines/strength-sport src/ui/screens/strength-sport` —
**239 файлов / 2774 теста passed**, exit 0; `npm run type-check` — exit 0; `npm run verify:apk-design` — OK;
`node scripts/check-apk-workflow.mjs` — OK; `e2e/ta-planner-smoke.mjs` (vite dev) — OK, 0 page/React errors;
Prettier по изменённым/новым файлам зоны — clean; `git diff --check` — 0.
Итог зоны без изменений: движковых модулей 167, engine-тестов 165, UI-файлов 33 (28 `.tsx` + 5 `.ts`),
UI-тестов 74. Волна 11 закоммичена — `985409a9c` (18 файлов); волна 12 — изменения в рабочем дереве (коммит не
выполнялся; пуш не выполнялся).

**Проверки (финальный снапшот волны 11):** `vitest run src/engines/strength-sport src/ui/screens/strength-sport` —
**239 файлов / 2753 теста passed**, exit 0; `npm run type-check` — exit 0; `npm run verify:apk-design` — OK;
`node scripts/check-apk-workflow.mjs` — OK; `e2e/ta-planner-smoke.mjs` (vite dev) — OK, 0 page/React errors;
Prettier по изменённым/новым файлам зоны — clean; `git diff --check` — 0.
Итог зоны без изменений: движковых модулей 167, engine-тестов 165, UI-файлов 33 (28 `.tsx` + 5 `.ts`),
UI-тестов 74. Волна 10 закоммичена — `a865760f2` (20 файлов); волна 11 позже закоммичена — `985409a9c` (18 файлов); пуш не выполнялся.

**Проверки (финальный снапшот волны 10):** `vitest run src/engines/strength-sport src/ui/screens/strength-sport` —
**239 файлов / 2735 теста passed**, exit 0; `npm run type-check` — exit 0; `npm run verify:apk-design` — OK;
`node scripts/check-apk-workflow.mjs` — OK; `e2e/ta-planner-smoke.mjs` (vite dev) — OK, 0 page/React errors;
Prettier по изменённым/новым файлам зоны — clean; `git diff --check` — 0.
Итог зоны: движковых модулей 167, engine-тестов 165, UI-файлов 33 (28 `.tsx` + 5 `.ts`), UI-тестов 74.
Волна 9 закоммичена — `d6990685d` (34 файла); волна 10 позже закоммичена — `a865760f2` (20 файлов); пуш не выполнялся.

**Проверки (финальный снапшот волны 9):** `vitest run src/engines/strength-sport src/ui/screens/strength-sport` —
**237 файлов / 2715 тестов passed**, exit 0; `npm run type-check` — exit 0; `npm run verify:apk-design` — OK;
`node scripts/check-apk-workflow.mjs` — OK; `e2e/ta-planner-smoke.mjs` (vite dev) — OK, 0 page/React errors;
Prettier по изменённым/новым файлам зоны — clean; `git diff --check` — 0.
Итог зоны: движковых модулей 166, engine-тестов 164, UI-файлов 32 (27 `.tsx` + 5 `.ts`), UI-тестов 73.
Волна 8 закоммичена — `fcae4b649` (30 файлов); волна 9 позже закоммичена — `d6990685d` (34 файла); пуш не выполнялся.

**Проверки (финальный снапшот волны 8):** `vitest run src/engines/strength-sport src/ui/screens/strength-sport` —
**233 файла / 2675 тестов passed**, exit 0; `npm run type-check` — exit 0; `npm run verify:apk-design` — OK;
`node scripts/check-apk-workflow.mjs` — OK; `e2e/ta-planner-smoke.mjs` (vite dev) — OK, 0 page/React errors;
Prettier по изменённым/новым файлам зоны — clean; `git diff --check` — 0.
Итог зоны: движковых модулей 166, engine-тестов 162, UI-файлов 32 (27 `.tsx` + 5 `.ts`), UI-тестов 71.
Волна 8 закоммичена — `fcae4b649` (30 файлов). Коммиты волн 5–7: `50b364184`, `8b4f15c47`, `689d15295`; пуш не выполнялся.

**Проверки (финальный снапшот волны 7):** `vitest run src/engines/strength-sport src/ui/screens/strength-sport` —
**228 файлов / 2644 теста passed**, exit 0; `npm run type-check` — exit 0; `npm run verify:apk-design` — OK;
`node scripts/check-apk-workflow.mjs` — OK; `e2e/ta-planner-smoke.mjs` (vite dev) — OK, 0 page/React errors;
Prettier/ `git diff --check` — clean.
Итог зоны: движковых модулей 164, engine-тестов 159, UI-файлов 30 (25 `.tsx` + 5 `.ts`), UI-тестов 69.
Волна 5 — `50b364184`, волна 6 — `8b4f15c47`; волна 7 — отдельный коммит после проверок; пуш не выполнялся.

---

## 4i. Волна 14 — единая политика журнала, каталог, умные замены, пересборка остатка (2026-12-19)

1. **WS-A (единый дедуп журнала):** `canonicalPlanLogs` (валидная нагрузка > ts > позиция; фильтр planId;
   без ключа — как есть) переведены `uniquePlanLogsByWeek`/`buildWeekProgress`, `sessionSummary` (+prevBest),
   `cycleReport`/`cyclePrEvents` (одно PR-событие на упражнение/неделю, `weeks[].prs` согласован),
   `buildSessionReportText`, `sessionLogAnalytics`, `buildLogProgress`, `buildPlanIntensityFact`.
2. **WS-B (IO/облако/ICS/MVT/старт):** `convertPlanWeights` — все кг-поля (totalTonnage, forecast, mockMeet,
   strongmanMock, contest, weightCutProtocol*, wlMeetPlan, snapshot) + roundtrip export/import; экспортируемый
   `SS_CLOUD_SYNC_KEYS` (все data-ключи ТА/стронга, без sync-meta) в `syncStrengthSportToCloud`; TA/SM ICS —
   строгий `isIsoDate`; `individualMVT.mvt: number | null` (без NaN, `shrinkMVT` совместим); `meetPlan.bombProof`
   невырожден (оба ПМ + оба опенера ≤ ПМ, note с причиной).
3. **WS-C (UI):** `demo-workmax-banner` по `userWorkMaxKeys`/`demoWorkMaxKeys` с фильтром режима (не
   дублирует placeholder-баннер); подключены `log-progress-copy-analytics` (`formatSessionAnalyticsText`),
   `methodology-guide-copy-all` (`methodologyGuideAsText`), `sm-cue-pack-copy-conditioning`
   (`smCuePackConditioningAsText`) с честными статусами.
4. **WS-D (каталог, P1-1):** `exercise-catalog-ta-supplement.ts` — чистые данные (мёртвый `require` убран),
   `TA_CATALOG_SUPPLEMENT` (58; удалены 3 мёртвых дубля id, техника добавлена всем 38 записям без неё) +
   новый `SS_CATALOG_SUPPLEMENT` (27); `EXERCISE_CATALOG_FULL` (576+58+27=661 запись, 0 дублей id/имён) и
   `getExerciseByIdFull` — минимальная правка `exercise-catalog.ts` (+24); основной `EXERCISE_CATALOG` (BB)
   не изменён (изоляция от BB-генератора), SS-движки/Exercise Lab используют FULL; 12 why-only id
   в `SS_EX_META` (99), 14 техник в `SS_TECHNIQUE` (99/99), `getExerciseMeta` нормализует массивный equipment,
   `rope_climb` → bodyweight; `isBodyweightExerciseSS` true для bodyweight-каталога; BB NULL-бюджет 44→97
   (53 добавленных соревновательных/стронг-движения без target-мышцы по дизайну).
5. **WS-E (умные замены, P1-2):** `suggestExerciseAlternatives(ex, opts?)` — оборудование/исключения/травмы/
   bodyweight/forbidden/`max`, `reason`/`priority`, обратная совместимость; `suggestExerciseAlternativesForPlan`
   читает `inputSnapshot`.
6. **WS-F (пересборка остатка, P1-3):** новый `strength-sport-replan.engine.ts` (`replanRemainder`): прожитые
   недели deep-equal, коэффициент факт/план e1RM с клампом эвристики 0.85..1.15 (±0.005 no-op), округление 2.5 кг,
   `pct` пропорционально при `oldPct>0`, `recomputeWeekTotals`, маркер/идемпотентность, без мутаций/Date/random.
7. **WS-G (PlanView):** замены через `suggestExerciseAlternativesForPlan` + причина/паттерн/`replace-empty`;
   блок `plan-validation` («Проверка плана (при сборке)», `validateStrengthSportPlan`, ⛔/⚠, 6+«ещё K», пояснение
   о ручных правках, убраны дубли баннеров); блок `replan-remainder` (`replan-run`, disabled без логов/нед<2,
   undo/commit, честные статусы, сброс статуса при undo/redo/правках/внешнем изменении плана).
8. **Тесты/CI:** 7 новых тест-файлов (`ss-wave14-*.test.ts(x)`); CI-шаг 51→58 файлов; движковых модулей 168,
   engine-тестов 170, UI-файлов 33, UI-тестов 77.

**Проверки (финальный снапшот волны 14):** `npm run test:ta` — **247 файлов / 2984 тестов passed**, exit 0;
`npm run type-check` — exit 0; `npm run verify:apk-design` — OK; `node scripts/check-apk-workflow.mjs` — OK;
`node e2e/ta-planner-smoke.mjs` (vite dev) — OK, 0 page/React errors; каталог-чувствительные тесты BB/ARM — passed;
Prettier по 32 изменённым файлам (без legacy `src/core/exercise-catalog*.ts`) — clean; `git diff --check` — 0.
Волна 13 закоммичена — `a7bb36cd8` (82 файла); волна 14 закоммичена — `7205e5043` (42 файла, +6186/−347);
пуш не выполнялся.

---

## 4j. Волна 15 — аудит багов, безопасность, живая валидация, калибровка ПМ (2026-12-19)

1. **Аудит:** две read-only разведки (`explore`: движки и UI) + интернет-обзор рынка 2026 (DuckDuckGo/SearXNG:
   Garage Gym Reviews, Olympic Lifting AI/Titans Grip, BarBend — только ориентир по фичам, без новых медчисел);
   ревью `reviewer` (P1 нет; P2/P3 закрыты).
2. **P1-баги:** `side_plank` (несуществующий id в `SM_FALLBACK_BY_WP.yoke_turn`) → `plank_side`, метаданные
   SM-инъекции из `getExerciseMeta`/FULL-каталога; `suggestExerciseAlternatives` и `filterByInjury` — единый
   hard-предикат травм (`isHardInjurySS`/`injuryTextSS`); устаревшая валидация плана → новый
   `checkStrengthSportPlanLive` (builder/derived/PlanCoach/PlanView, pct 0..PCT_MAX в тейпер/делод-неделях,
   `PCT_MIN..PCT_MAX` иначе) и `replanRemainder` (sig-маркер по содержимому недель, `refreshStrengthSportDerived`
   после пересборки, прожитые недели по положительной нагрузке, различение warning'ов); дневник v2/ACWR
   (`loadDiaryLogsSS`/`hub-diary`, чистые `ssDiaryEntryLoad`/`ssDiaryDailyLoads` с сортировкой по дате);
   режим↔цикл (сброс/валидация `tpl.meta.mode === mode`, синхронизация `outside`/`focus`).
3. **P2-баги/паритет:** `replaceExerciseInPlan` (max-вес лестницы, `syncExerciseFromSets`, `isCompetitionLift`,
   очистка comment/dupLabel/pct); фильтр оборудования в `filterPool` (barbell-only без machine/dumbbell/cable);
   FULL-lookup + нормализация `equipment` в `ta/sm-correction-rank` и `sm-corrective`; `resolveTaperPlan` >2
   нейтрален; `individualMVT` без NaN-точек; честный `POSE_STATUS_NOTE`; `canonicalPlanLogs` (null-план = все
   записи как `sessionLogAnalytics(null)`, пустой id плана — строгая семантика, boolean/NaN);
   паттерн/имя SM-инъекции из каталога; удалены мёртвые импорты supplement; поправлены устаревшие счётчики
   в комментариях; `finalize` распознаёт `plank_side`.
4. **Новые паритетные движки:** `strength-sport-safety-advisory.engine.ts` (боль/красные флаги/возврат: ≤5/<5
   Silbernagel 2007 PMID 17307888, JOSPT, PMC8364697 — те же константы BB, без новых чисел; ступени 0/0.5/1,
   критерии met/not_met/no_data, `scaleUpGateSS`); `strength-sport-pm-calibration.engine.ts` (калибровка ПМ по
   каноническим логам/`estimateE1RM`, кламп 0.85..1.15, шаг 0.5 кг, advisory + `applyWorkMaxSuggestions`);
   `strength-sport-closed-loop.engine.ts` (свод advisories `sessionLogAnalytics` + `scoreCheckin`); adherence по
   лифтам в `strength-sport-log-progress.engine.ts` (`plannedSets/plannedTonnageKg/doneTonnageKg/adherencePct`,
   фильтр невалидных week/day).
5. **UI:** `StrengthPainAdvisoryCard.tsx` (шаг «Качество», kit-контролы, `SS_PAIN_LOG_KEY`, дисклеймер);
   PlanView — живая проверка, `pm-calibration` (применить выбранные ПМ через `commitWholePlan`/undo),
   `closed-loop`, черновики чисел (`DraftNumberInput`: blur/Enter, границы Constructor, один коммит = один undo),
   сброс состояний по `plan.id`, `plan.mode`, medley по всем неделям; раннер — видимая кнопка закрытия,
   deadline-таймеры + `visibilitychange`, отдельный `undoError`, `upsertSessionSetLog` (без дублей слотов),
   сброс drafts; MeetDay — deadline-таймеры; `StrengthUI` — `InfoBanner live?`, `SESSION_TAG_RU` (+`cond_day`,
   `mock_meet`), переносы nowrap/390px, EventCard; карточки — adherence-блок, русские phase/tag, inline-подтверждение
   очистки попыток, mock без выдуманных 3/3, `lazyBody` ×4, демо-ПМ в `SmEventPlanCard`, компактный Telegram;
   удаление текущего плана (`onDeleted`) не воскрешает его; даты ±1д синхронизируются; лимиты 20..300/10..100,
   тейпер 0..2, ПМ 0..1000, `rpeCap`-нормализация, честные ошибки sync/облака, блокировка stale-сезона.
6. **Тесты/CI/e2e:** 7 новых `ss-wave15-*.test.ts(x)`; CI-шаг 58→65 файлов; e2e + проверка отсутствия
   горизонтального overflow на 390px (с возвратом к 430px); движковых модулей 172, engine-тестов 174, UI-файлов
   34, UI-тестов 80.

**Проверки (финальный снапшот волны 15):** `npm run test:ta` — **254 файла / 3174 теста passed**, exit 0
(после ревью-раунда: P1×2 — ложная валидация циклов с pct 15–25 и пустой пул оборудования — и P2/P3 закрыты;
независимый `verifier` — PASS);
`npm run type-check` — exit 0; `npm run verify:apk-design` — OK; `node scripts/check-apk-workflow.mjs` — OK;
`node e2e/ta-planner-smoke.mjs` (vite dev) — OK, 0 page/React errors; Prettier по 71 изменённому файлу зоны —
clean; `git diff --check` — 0; каталог-чувствительные BB/ARM/core — passed. Волна 14 закоммичена — `7205e5043`;
волна 15 закоммичена — `4a5845a74` (80 файлов, +13694/−1470); волна 16 — изменения в рабочем дереве
(коммит не выполнялся; пуш не выполнялся).

---

## 4k. Волна 16 — батч-правки плана, глубина техники, профили зала, аудит-фиксы (2026-12-19)

1. **Аудит:** свежий read-only `explore` по коду после волны 15 + интернет-обзор рынка 2026 (DuckDuckGo:
   Boostcamp Program Builder, Hevy Trainer, FitNet Biomechanics DB — только ориентир по фичам, без новых медчисел);
   ревью `reviewer`.
2. **Батч-правки плана (WS-W1):** новый чистый immutable `strength-sport-plan-edit.engine.ts`:
   `applyExerciseToWeeks(plan, loc, 'all' | 'later')` (копия упражнения/workSets/warmupSets в то же упражнение
   других недель, fallback сессии по дню, пропуск отсутствующих с warning, totals + derived, no-op warning) и
   `removeExerciseFromPlan` (отказ на единственном упражнении сессии, warning «больше не встречается», derived);
   `StrengthSportPlanView.tsx` — `ex-actions`: кнопки `apply-weeks` («⇅ В недели») и `remove-exercise`
   («🗑 Удалить») с inline-подтверждением, undo/commit, честные сообщения, сброс состояния при смене `plan.id`.
3. **Глубина техники (WS-W2):** `strength-sport-exercise-instructions.engine.ts` — опциональные `biomech`
   (категория/сложность/CNS/риск/суставы/мышцы/стабилизаторы/ROM/cues/замены из существующей
   `EXERCISE_BIOMECHANICS_DB` через `EXERCISE_ID_MAP`; **31/99** id) и `targetMuscle` (из `TARGET_MUSCLE_DB`
   через `getTargetMuscleForExercise`; **22/99**), `getExerciseInstructions(id, { restSeconds, tempo })` без
   мутации кэша; `StrengthTechniqueCard.tsx` — блоки `technique-biomech`, `technique-target-muscle`,
   `technique-rest` («Отдых: N с»), пустые не рендерятся; справочные данные без новых чисел.
4. **Профили зала/поездки (WS-W3):** новый `strength-sport-gym-profiles.engine.ts` (`SS_GYM_PROFILES_KEY`,
   `SS_EQUIPMENT_VALUES`, builtin «Полный зал»/«Только штанга»/«В поездке / минимум», детерминированные id,
   `upsertGymProfile`/`deleteGymProfile`/`loadGymProfiles`/`saveGymProfiles` с честной квотой/битым JSON,
   `gymProfilesForDisplay`/`gymProfileMatchesEquipment`/`equipmentForGymProfile`); `StrengthSportConstructor` —
   блок `data-ss="gym-profiles"` (чипы 44px/`aria-pressed`, сохранение текущего набора, inline-подтверждение
   удаления); `'he_ss_gym_profiles_v1'` добавлен в `SS_CLOUD_SYNC_KEYS`.
5. **Аудит-фиксы (WS-W4/W5):** `buildWarnings?: string[]` в `StrengthSportPlan` (снимок сборки/финализации,
   не перезаписывается `refreshStrengthSportDerived`; гейт `strength-sport-mesocycle.ts` считает
   `buildWarnings ?? validation.warnings` — live-валидация больше не меняет смысл порога >4); дельта-синк
   `workMax`/`userWorkMaxKeys` мастера в `onUpdatePlan` (только изменившиеся между prev/next планом ключи —
   несохранённые ПМ не затираются, калибровка синкается, нет двойной кросс-мезо прогрессии); closed-loop —
   русские `label`/`blockerLabels` («низкий make: Рывок», «зона ≥90%: низкий make», «чек-ин: низкая готовность»,
   «объём 7д упал»), опция `safety` (stop/caution блокируют повышение), PlanView читает `SS_PAIN_LOG_KEY`
   (красная боль/hard red flags → stop, жёлтая → caution), `pmAppliedNote` сбрасывается при внешней смене плана;
   `log-progress` добавляет плановые упражнения с нулём факта в `lifts` (`attempts/made: 0`, `adherencePct: 0`)
   + общий `plannedSetsForExerciseSS` (фолбэк `sets` для legacy) в `plan-history`; `assessPainSS` при незаполненном
   утре остаётся green, но явно пишет «утро не замерено, прогрессию решай осторожно», в карточке — кнопки
   «Сбросить замер» (44px, возврат к `null`, формат `SS_PAIN_LOG_KEY` не менялся); `StrengthMeetDay.setAllowanceMode`
   клампит elapsed при смене 2:00↔1:00 (нет ложного «Время вышло»); `useStrengthSportWizard` пересчитывает/
   сбрасывает `diaryLoad`/`acwr` по событиям дневника и пустому дневнику (`null`), подпись «кг тоннажа».
6. **Тесты/CI/e2e:** 9 новых `ss-wave16-*.test.ts(x)`; CI-шаг 70→**74** файла; обновлены осознанно
   `ss-wave15-planview-runner`, `ta-log-progress-2026-12`, `ss-wave15-calibration-closed-loop`; движковых
   модулей 174, engine-тестов 179, UI-файлов 34, UI-тестов 84.

**Проверки (финальный снапшот волны 16):** `npm run test:ta` — **263 файла / 3267 тестов passed**, exit 0;
`npm run type-check` — exit 0 (в зоне strength-sport 0 ошибок; во время работы чужие незакоммиченные
`src/engines/arm/arm-annual.ts`/`arm-report.engine.ts` временно давали exit 2, к финалу исправлены другой сессией); `npm run verify:apk-design` — OK;
`node scripts/check-apk-workflow.mjs` — OK; `node e2e/ta-planner-smoke.mjs` (vite dev) — OK, 0 page/React errors;
Prettier по 33 изменённым/новым файлам зоны — clean; `git diff --check` по зоне — 0. Волна 15 закоммичена —
`4a5845a74` (80 файлов); волна 16 закоммичена — `4599f2b0e` (40 файлов, +5686/−150; пуш не выполнялся).

---

## 4l. Волна 17 — добавление упражнений из каталога, safety-контур, честное оборудование, техника, аудит-фиксы (2026-12-19)

1. **Аудит и рынок 2026:** свежий read-only `explore` по коду (P1 нет; P2×5, P3×6) + интернет-обзор (Boostcamp Program
   Builder — дублирование недели/дня, копирование упражнений, фазы; Gript — warm-up ramps, plate calculator, e1RM,
   RPE/RIR; Ægir Iron — стронг-ивенты в дистанции/времени как PR, цели в единицах ивента, ACWR без time/distance;
   Catalyst Athletics/Olympic Lifting AI — проценты от 1ПМ соревновательного лифта); только ориентир по фичам, без новых
   медчисел.
2. **WS-A — «＋ Упражнение из каталога» + PlanView:** `strength-sport-plan-edit.engine.ts` — `searchAddableExercisesSS`
   (детерминированный поиск по 99 id/алиасам, limit 12) и `addExerciseToSession` (immutable, `role:'accessory'`, reps/rir/pct/
   tempo/rest через существующие хелперы, вес через `resolveStrengthSportWeight` только при реальном ПМ, иначе 0 + warning
   «ПМ не задан — задай вес вручную», `recomputeWeekTotals` + `refreshStrengthSportDerived`, ошибки на дубль/неизвестный id);
   edge-фиксы батч-правок (warning fallback дня, «Позже недель нет» на последней неделе, нормализованный no-op, error на
   дубль id + обновление всех вхождений в целевой, warning deload/taper); `StrengthSportPlanView.tsx` — `session-add`
   (кнопка `add-exercise` 44px, панель `add-exercise-panel` с `add-exercise-search`/чипами `add-exercise-option`/`add-exercise-close`/
   `add-exercise-empty`, статус `add-exercise-status role="status"`, undo через `rememberBeforeEdit`/`commitWholePlan`,
   сброс при смене `plan.id`, ключ карточки `${ex.id}-${exIdx}`); блок `plan-build-warnings` (снимок `buildWarnings`, дедуп с live,
   cap 6); safety-гейт `pm-calibration-apply`/`replan-run` при `safety_stop`/`safety_caution` + inline-override
   `safety-override` → `safety-override-ok`/`safety-override-cancel` и реактивность (`he-ss-pain-updated`, `storage` по
   `SS_PAIN_LOG_KEY`, `focus`, cleanup); не-safety блокеры действия не гейтят.
3. **WS-B — движковые фиксы:** `refreshStrengthSportDerived` пересобирает проекционные `mockMeet`/`strongmanMock` (без `week`)
   от нового `attemptMax` с сохранением пользовательских полей (после калибровки/undo mock-карточки согласованы с ПМ; явная
   mock-неделя — как раньше); гейт мезоцикла учитывает `buildWarnings` только непустым массивом (пустой/битый → fallback
   `validation.warnings`); общие `plannedSetsForExerciseSS`/`plannedTonnageForExerciseSS` в `aggregates.ts` (реэкспорт из
   `plan-history.engine.ts`) — `recomputeWeekTotals`, `weekPlannedStats` и planned-агрегация `log-progress` используют единую
   политику (валидные workSets `weight>0, reps>0`, legacy-фолбэк `sets*reps*weight`); `formatLogProgressText` добавляет к строке
   лифта `план N сетов · тоннаж T кг · adherence P%` (включая zero-lift `0%`). Осознанно обновлён
   `ss-wave14-planview-integration.test.tsx` (`totalSets=0 ≠ пересчёт 2`).
4. **WS-C1 — честное оборудование/профили:** travel-пресет = `['dumbbell']` (без `'other'` = спецснаряды); `LEGACY_EQUIPMENT_ALIASES`
   (`specialty/sled/kettlebell/… → other`, `db/dumbbells → dumbbell`) в `normalizeGymEquipment`; `gymProfileMatchesEquipment`
   сравнивает канонические наборы (exact set); `SS_SPECIALTY_EQUIPMENT`/`hasSpecialtyEquipment` в pool (используется в
   `filterPool`/`resolveStrengthSportWeight`) и builder (починен `:1712` для `'specialty'`, гейт контест-инъекций, `box_jump`
   cond_day без спецснарядов); подпись чипа «Прочее (спецснаряды: йок/камни/лог…)» в `StrengthUI.tsx`; обновлён
   `ss-wave16-gym-profiles.test.ts` (legacy-алиасы, travel × дисциплины без немаркированных спец-ивентов).
5. **WS-C2 — боль/техника:** `StrengthPainAdvisoryCard.tsx` — кнопки `pain-during-zero`/`pain-morning-zero` («0 — боли нет»,
   44px, `aria-pressed`) + фиксация значения при первом `onPointerDown`/`onKeyDown` слайдера из `null` (измеренный 0/10
   достижим из «не заполнено», формат `SS_PAIN_LOG_KEY` не изменён) + `window.dispatchEvent(new Event('he-ss-pain-updated'))`
   после сохранения/сброса; `StrengthTechniqueCard.tsx` — `PlanExerciseItem.tempo` (из `ex.tempo`, fallback `workSets[].tempo`),
   `{restSeconds, tempo}` в `getExerciseInstructions`, строка `technique-plan-tempo`; `formatExerciseInstruction` печатает
   «Отдых: N с» и секции «Биомеханика (справочник)»/«Целевая мышца (справочник)» по непустым полям (только существующие данные).
6. **Ревью-раунд (P1/P2/P3 закрыты):** P1 — `finalize` гейтит QL (`sandbag_carry`), cond (`sled_push_sprint`/`tire_flip`) и
   grip-prehab (`plate_pinch`/`dead_hang`) единым `hasSpecEquip = hasSpecialtyEquipment(plan.inputSnapshot?.equipment)`
   (без спецснарядов — только рекомендация `condNote`, без захардкоженных весов); P2 — очистка stale `mockMeetWarnings`/
   mock-rationale при `mockMeetFromExplicitWeek → null` (и для `strongmanMock`), `PlanEditLoc.occurrence` + передача
   occurrence из `StrengthSportPlanView` (`removeKey` разведён по occurrence, `replaceKey` не менялся) для правки дублей
   `exerciseId` в импортированных сессиях; P3 — `plannedTonnageForExerciseSS` согласован с `plannedSetsForExerciseSS` на
   `workSets: []` (0/0, legacy-фолбэк только без массива), `addExerciseToSession` заполняет `distanceM`/`timeCapS` из
   `EVENT_META` для любого event-упражнения (как builder), явная mock-неделя предпочитает свежую разминку при смене opener,
   «Сбросить замер» боли не шлёт ложное событие до сохранения (+ hint `pain-reset-note`), гидратация legacy-оборудования
   в `StrengthSportConstructor` через `normalizeGymEquipment` и `hasSpecialtyEquipment` в `split-patterns`.
7. **Тесты/CI/e2e:** 9 новых `ss-wave17-*.test.ts(x)` (6 движковых + 3 UI); CI-шаг 74→**83** файлов; e2e `ta-planner-smoke.mjs`
   дополнен проверкой панели «＋ Упражнение» (кнопка, поиск «присед», варианты, закрытие без правки плана); движковых модулей 174,
   engine-тестов 185, UI-файлов 34, UI-тестов 87.

**Проверки (финальный снапшот волны 17):** `npm run test:ta` — **272 файла / 3346 тестов passed**, exit 0;
`npm run type-check` — **exit 0**, 0 ошибок (в ходе работы чужие незакоммиченные правки другой сессии в
`src/ui/screens/TrainingScreen_parts/*` временно давали exit 2 — к финалу исправлены другой сессией); `npm run verify:apk-design` — OK;
`node scripts/check-apk-workflow.mjs` — OK; `node e2e/ta-planner-smoke.mjs` (vite dev) — OK, 0 page/React errors; Prettier по
изменённым/новым файлам зоны — clean; `git diff --check` по зоне — 0. Волна 16 закоммичена — `4599f2b0e` (40 файлов);
волна 17 закоммичена — `a668a4da7` (36 файлов, +5267/−258; пуш не выполнялся).

---

## 4m. Волна 18 — дублирование в плане, прошлые значения в раннере, экспорт «план vs факт», техника, аудит-фиксы (2026-12-19)

1. **Аудит и рынок 2026:** свежий read-only `explore` по коду (5 P2 + 6 P3 + тестовые пробелы) + интернет-обзор
   (Boostcamp Program Builder — duplicate a whole week into later weeks / duplicate a single day / copy exercises from
   another day; Hevy — past values per set и тап «подставить»; Strong/Hevy/myHEP — CSV-экспорт истории и duplicate
   week); только ориентир по фичам, без новых медчисел.
2. **WS-A движок (`strength-sport-plan-edit.engine.ts`, `strength-sport-exercise-replace.engine.ts`):**
   `duplicateWeekInPlan` (копия после источника, `week = source + 1`, сдвиг последующих `week`/`session.week` +1,
   `plan.weeks = weeksData.length`, ISO-даты +7д, `mockMeetWeek`/`mockMeet.week`/`strongmanMock.week` +1, `changedWeeks`,
   warnings deload/taper/последняя/≥16/>16, детект коллизий, immutable, totals+derived), `duplicateDayInPlan`
   (`day = max + 1`, дата с warning, `changedWeeks: [week]`), `copyExerciseToSession` (глубокая копия, дубль id в dst →
   error, same-session no-op+warning, `occurrence` источника); контекстный каталог `searchAddableExercisesSS(query, limit,
   plan?)` → `{ id, name, available, reason? }` (исключения, режим ТА, травмы/мобильность через гейты builder,
   спецснаряды `hasSpecialtyEquipment`, оборудование; без `plan` все `available:true`), `addExerciseToSession` — отказ при
   недоступном/исключении, warning при мягких травмах, primary-параметры builder для `isOly || isStrong` (role/sets/
   `repsForSS(..., isPrimary)`/`restForSS/tempoForSS` 'тяж'/RPE-суффикс oly), `validateStrengthSportPlan(next).errors` пуст;
   `ExerciseLocation.occurrence?` в `replaceExerciseInPlan` (поиск по вхождению, error при дублях без occurrence).
3. **WS-B UI (`StrengthSportPlanView.tsx`, `StrengthSportConstructor.tsx`):** кнопки `duplicate-week` (с раскрытием новой
   недели `onToggleWeek(sourceIdx + 1)`), `duplicate-day` (без вложенных `<button>`), `copy-exercise` → панель
   `copy-exercise-panel` со списком целевых сессий (`copy-exercise-target`, исключая источник; `copy-exercise-close`;
   скролл/`maxHeight`, flex-wrap), `copy-exercise-status role="status"`, undo `rememberBeforeEdit`/`commitWholePlan`
   (отказ → `pendingBeforeRef` очищен, тост), `doMsg` с warnings, сброс по `plan.id`, взаимное закрытие панелей;
   реальный индекс `wkIdx` вместо `wk.week - 1` для `expandedWeek`/`onToggleWeek`/`onUpdateEx`/`onUpdateSet`/`onMoveEx`
   (не-1..N и пропуски); `occurrence` вычисляется по карточке и передаётся в вес/повторы/RIR/сеты/↑↓/«Заменить»,
   `replaceKey`/`removeKey`/`copyKey` с `#occ` только при `occ > 0` (первый дубль — прежний формат), Constructor
   `updateEx/updateSet/moveEx` ищут по occurrence (без него — первое вхождение); `savedPainSafetySS` через
   `evaluateReturnCriteriaSS`/`scaleUpGateSS` (учитываются `morningStiffness`/`plyoTolerated`: blocked → `stop`; red/hard
   flags → `stop`; yellow/зелёная без утра/мягкий флаг → `caution`); `safetyBlockerKey` = `id + ':' + text` safety-элементов
   (смена причины в том же id сбрасывает override) + сброс override после успешных `pm-calibration-apply`/`replan-run`;
   каталог: `searchAddableExercisesSS(addQuery, 12, plan)`, disabled-опции с причиной и `data-available`, «уже есть в
   сессии» disabled, подсказка `add-exercise-hint` («Показаны первые 12 — введите запрос…»), `aria-controls` через
   `React.useId`, фокус в поиск при открытии и возврат на кнопку, warnings в статусе; Constructor `onUpdatePlan` синкает
   длину плана в мастер (2..16 → `setWeeks`, >16 → кламп 16 + `msg`, обычные правки `weeks` мастера не трогаются),
   `recommendStrengthSportPattern(mode, days, level, goal, equipment)` в 4 вызовах.
4. **WS-C техника (`strength-sport-exercise-instructions.engine.ts`, `StrengthTechniqueCard.tsx`):** `planTempo?: string |
   null` в `SSExerciseInstruction` (инициализация `null`, `cloneInstruction` копирует); `withInstructionOptions` больше не
   перезаписывает профильный `instr.tempo` (методический guidance), пишет нормализованный `opts.tempo` в `planTempo`;
   `formatExerciseInstruction` печатает профильный `Темп: …` и отдельную строку `Темп плана: …`; карточка:
   `technique-tempo` — guidance, `technique-plan-tempo` — `planTempo` («Темп плана: …», не дублируется при пустом/
   совпадении), `aria-label`/`placeholder` — динамический `TOTAL_INSTRUCTION_COUNT` вместо «99».
5. **WS-D экспорт (`strength-sport-log-export.engine.ts` новый, `StrengthLogProgressCard.tsx`):** `buildLogProgressCsv(report)`
   (`null` при `!hasLogs`, `;` + `\n`, `escCsv` с `\r` и префиксом `'` для `= + - @`, секции Недели/Лифты/Сессии/Заметки,
   `null` → пусто, числа из отчёта, без BOM), `buildLogProgressHtml(plan, report)` (автономный HTML без ресурсов/скриптов,
   `data-print="log-progress"`, `escHtml`, `note`/warnings, `null` при пустом), обёртки `exportLogProgressCsv`/`printLogProgressHtml`
   (`saveCsvApk`/`printHtmlApk`, санитайз имени `strength_<mode>_<weeks>w_plan_vs_fact.*`, честный `boolean`, без вызова
   apk-share при пустом, fallback `formatLogProgressText`); карточка — кнопки `log-progress-csv`/`log-progress-print`
   (44px, `aria-label`, disabled при пустом журнале + `title`), статус `log-progress-export-status` (`data-export-ok`, `role=status`),
   `exportSeqRef` (гонки), без `navigator.clipboard`/`a.download`/`URL.createObjectURL`.
6. **WS-E раннер (`strength-sport-runner-history.engine.ts` новый, `strength-sport-session-runner.engine.ts`,
   `StrengthSessionRunner.tsx`):** `historyLogsForPlan` (канонические логи плана), `isSessionBefore`, `lastActualForSlot`
   (последняя по `ts` успешная валидная запись; промахи не подставляются), `previousValuesForExercise` (строго ранние
   сессии), `plannedSlotsForSession` (`plannedSetsForExerciseSS`, warmupSets не входят, дубли → ambiguous),
   `missingPlannedSlots` (`total === logged + missing.length`, `previous`, `ambiguousSlots`+warnings); `sessionPlannedSets`
   на `plannedSetsForExerciseSS` (приватная удалена); `suggestNextWeight(..., planId?, currentSession?)` — опциональный
   фильтр «не позже текущей сессии», UI передаёт канонические логи плана; кнопка `fill-previous-ex` (заполняет только
   пустые черновики, в журнал не пишет; disabled/title при отсутствии истории/дубле), статус `runner-history-status
   role="status"` (сброс при смене плана/сессии), блок `missing-sets` (сводка `missing-count role="status"`, строки
   `missing-set-row` с `fill-previous-set` и `mark-missed-set` → `recordSet(..., 'miss')` — реальная запись `made:false`,
   квота/undo), дубли id исключены из слотов + предупреждение; существующие `data-ss`/undo/pending не сломаны.
7. **WS-F + лид (`derived`, `finalize`, `ss-cycle-to-plan`, `StrengthPainAdvisoryCard`):** `refreshStrengthSportDerived` при
   `next === null` — проекционные `mockMeet`/`strongmanMock` → `null`, очистка `mockMeetWarnings` и собственных
   rationale-строк (чужие целы), `Array.isArray(plan.rationale)` везде, очистка stale `forecast` при `forecastPeak === null`
   и `wlMeetPlan` при обнулённых рывке/толчке, при совпадении объекта — та же ссылка; `buildSSCyclePlan` — `mockMeetWarnings`
   только фактические; `finalize` — `hasDumbbellEquip` (пустой/undefined, `dumbbell`/`db`/`dumbbells`, спецснаряды через
   `hasSpecEquip`): в barbell-only `hammer_curl` не инжектится, accessory не режется, честный warning; текст успешной
   инъекции исправлен на «2×12» (лид; было «3×12» при 2 сетах); `StrengthPainAdvisoryCard` — сброс `saveStatus` в
   `patch`/`patchFlag` (не в `saveMark`).
8. **Тесты/CI/e2e:** 10 новых `ss-wave18-*.test.ts(x)` (5 движковых + 5 UI); CI-шаг 83→**93** файла; e2e `ta-planner-smoke.mjs` —
   `duplicate-week`/`duplicate-day`/`copy-exercise` в списке селекторов и проверка `disabled` у `log-progress-csv`/
   `log-progress-print` на пустом журнале; движковых модулей 176, engine-тестов 190, UI-файлов 34, UI-тестов 92.

**Проверки (финальный снапшот волны 18):** `npm run test:ta` — **282 файла / 3477 тестов passed**, exit 0;
`npm run type-check` — **exit 0**, 0 ошибок; `npm run verify:apk-design` — OK; `node scripts/check-apk-workflow.mjs` — OK;
`node e2e/ta-planner-smoke.mjs` (vite dev) — OK, 0 page/React errors; Prettier по изменённым/новым файлам зоны — clean;
`git diff --check` — 0. Волна 17 закоммичена — `a668a4da7` (36 файлов); волна 18 закоммичена — `08c51b990` (40 файлов,
+8748/−286; пуш не выполнялся); полный перечень оставшихся доработок — `docs/TA-PLANNER-BACKLOG-2026-12.md`.

---

## 4n. Волны 19–21 — полное выполнение backlog (2026-12-19)

По `docs/TA-PLANNER-BACKLOG-2026-12.md` выполнены все открытые баги/честностные дыры (B-1…B-28; B-13 — осознанное
решение), продуктовые доработки F-1…F-14 (F-15 i18n и F-9 repeating weeks — решения/кандидаты отдельных волн), техдолг
T-1/T-2 (T-3 рефакторинг — отдельная рискованная волна). Подробные отчёты: `docs/TA-PLANNER-WAVE19-2026-12.md`,
`docs/TA-PLANNER-WAVE20-2026-12.md`, `docs/TA-PLANNER-WAVE21-2026-12.md`; матрица статусов — backlog §6.

1. **Волна 19 (баги/честность/техдолг):** B-1 (ключи дублей `exerciseId` в `StrengthTechniqueCard`), B-10 (fallback меты
   из FULL-каталога/алиасов + разделение warning веса), B-22 (UI-тест копирования техники), B-11 (`canReplanRemainder` по
   `weeksData`), B-20 (disabled `duplicate-week` при ≥16), B-21 («Показать все (N)» для build-warnings/validation), B-28
   (регрессия календаря/напоминаний/ICS), B-15 (`strength-sport-labels.ts` — русские подписи `sessionTag` в CSV/HTML/карточке),
   B-14 (`shared`-исход печати), B-16 (единый `escCsv` с `\r`), B-24 (регрессия `inolAudit`/`volumeAudit` после
   `replanRemainder`), B-26 (`he_ss_demo_ack_v1` в sync, `SS_CLOUD_SYNC_EXCLUDED_KEYS`, source-guard `he_*`-литералов),
   T-1 (переписаны 5 наборов слабых/тавтологичных тестов). 5 новых тест-файлов `ss-wave19-*`.
2. **Волна 20 (модель лога, экспорт истории, UI):** B-3 (`skipped`-флаг пропусков во всех движках + `skip-missed-set`/undo,
   `skippedSets` в отчётах, canonical «реальная запись > skipped»), B-4 (`occurrence` дублей `exerciseId` в слоте/id лога
   `#occ` при >0, canonical/upsert/missing/previous/suggestNextWeight, дубли — отдельные слоты), F-4 (новый
   `strength-sport-log-io.engine.ts`: `buildSessionLogCsv`/`buildSessionLogBackupJson`/`parseSessionLogImportJson`/
   `mergeSessionLogImport`/`importSessionLogJson`/обёртки `saveCsvApk`/`saveTextFileApk`, cap 5000; UI
   `log-progress-history-*`/`import-*` + событие `he-ss-session-log-updated`), B-17 (группировка/фильтр `copy-exercise-panel`),
   F-12 (выбор источника «из другой сессии»), B-25 (replan `factSig`/статус «Факт журнала изменился…»), подписка PlanView
   на `he-ss-session-log-updated`/`storage`/`focus`. Лид: `he_ss_session_log_backup` в `SS_CLOUD_SYNC_EXCLUDED_KEYS`,
   `buildPlanIntensityFact` пропускает skipped. 5 новых тест-файлов `ss-wave20-*`.
3. **Волна 21 (планирование/силовые/карточка/техдолг):** W21-A — F-1 (`moveWeekInPlan`/`moveDayInWeek`), B-5
   (`strength-sport-log-remap.engine.ts` `remapLogsAfterWeekShift`), B-6 (mock-rationale при сдвиге), B-7 (якоря
   `mockMeetProjected`/`strongmanMockProjected` — проекция «воскресает» после нулевых ПМ), B-8 (`buildWarningsStale` +
   fallback гейта мезоцикла), B-19 (warning о неизменной `competitionDate`), F-8 (`phaseTitle?`/`setWeekPhaseTitleInPlan`/
   валидация); W21-B — UI reorder (`move-week-up/down`, `move-day-up/down`), `dup-week-logs-confirm` (remap/plain/cancel),
   phaseTitle-редактор + печать HTML/плановый ICS, B-2 (`normalizeRestoredEquipment` в хуке); W21-R — B-9
   (`setsForExercise` = `plannedSetsForExerciseSS`), B-12 (`suggestNextWeight` по setIndex), F-2 (`set-prev-value`,
   `fill-previous-session`), F-6 (`repeat-workout`), B-18 (`fill-previous-ex-overwrite`), F-3 (заметки: `he_ss_session_notes_v1`
   в sync, `exercise-note` в `note` логов, `session-note`, секция «Заметки» в отчёте); W21-C — skipped-UI в карточке, F-10
   (`strength-sport-progression-suggest.engine.ts`, `progress-hints`), F-11 (`strength-sport-sparkline.engine.ts`,
   `svg[data-ss="lift-sparkline"]` `role="img"`/aria); W21-S + W21-E — F-5 (единицы ивента: `actualDistanceM`/`actualTimeSec`
   в логе, `dist-input`/`time-input` в раннере, `strength-sport-event-units.engine.ts` — рекорды/PR/цели
   `he_ss_event_goals_v1`, CSV истории += колонки, блок `event-units` в карточке; событие-записи исключены из силового
   тоннажа/e1RM/весовых PR/7д-объёма, а также из `plannedTonnageForExerciseSS`/`recomputeWeekTotals`/`buildWeekProgress`/
   `comparePlanWeeks` — обновлены ожидания `ta-dup-aggregates`/`ta-annual-overlay-read`); W21-D — T-2 (guard-матрица 58
   контрола, `type="button"` ужесточён, `window.confirm/alert/prompt`, aria/role=status/aria-live) + F-14/B-27 (e2e:
   reorder+undo, phaseTitle save/clear, copy-панель фильтр/источник/пусто, импорт JSON журнала + событийная перерисовка,
   390px overflow с открытыми панелями). 10 новых тест-файлов `ss-wave21-*`, 6 новых чистых модулей.
   W21-F — F-7 суперсеты (`StrengthSportExercise.supersetGroup?`, новый `strength-sport-supersets.engine.ts`:
   `linkSupersetWithNext`/`unlinkSuperset`/`supersetGroupLabel`/`supersetGroupOrder`, лимит 4, occurrence, no-op/error,
   immutable + `buildWarningsStale`; валидатор 2–4 участников; `superset-toggle` + `superset-badge` в PlanView и раннере;
   маркер в печати HTML/«Копировать неделю»; снятие группы при `copyExerciseToSession` + warning; 21+6 тестов).
   Ревью-фикс-раунд после `reviewer` (P0/P1 нет; 2 P2 + 5 P3 закрыты): `buildWarningsStale` на замене/инлайн-правках/
   медли/калибровке/replan; `#occ` в генерируемых `id` импорта; e2e `ensureWeekOpen` без гонки; тоннаж шапки недели
   PlanView = `wk.totalTonnage`/без event-сетов; `focus` → `reloadLogs()` + `onLogChange`; merge легаси-дублей слота с
   идемпотентным round-trip; нормализация `skipped` при импорте; тесты `ss-wave21-review-fixes*` (12+3).
4. **CI/e2e:** CI-шаг 93 → **117** тест-файлов (24 новых `ss-wave19/20/21-*`); `e2e/ta-planner-smoke.mjs` расширен
   (см. W21-D). Движковых модулей 183, engine-тестов 203, UI-файлов 34, UI-тестов 103; тест-файлов 306.

**Проверки (финальный снапшот волн 19–21):** `npm run test:ta` — **306 файлов / 3777 тестов passed**, exit 0; `npm run type-check` — **exit 0**, 0 ошибок;
`npm run verify:apk-design` — OK; `node scripts/check-apk-workflow.mjs` — OK; `node e2e/ta-planner-smoke.mjs` (vite dev) —
OK, 0 page/React errors; Prettier по 90 изменённым/новым файлам зоны и доков — clean; `git diff --check` — 0. Волны 19–21 —
изменения в рабочем дереве (коммит/пуш не выполнялись).

---

## 4o. Волна 22 — закрытие оставшихся follow-up (2026-12-20)

После коммита волн 19–21 (`59ba4f4c9`) закрыты все остаточные follow-up из `TA-PLANNER-BACKLOG-2026-12.md` §6.4:
F-5-остаток (event-сеты = 0 силового тоннажа в `plan-io` `sumWeekTonnage`/CSV-фолбэке, `plan-library.totalTonnageKg`,
`ta-plan-audit`; `convertPlanWeights` для `mockMeetProjectedMeta.entryTotalKg`); F-7 UI (`superset-add-next` — расширение
суперсета до 3–4 через UI, disabled-причины, occurrence, undo; маркер в `WAVE_CONTROLS` 58→59); B-7
(`mockMeetProjectedMeta`/`strongmanMockProjectedMeta` — `note/strategy/entryTotalKg/eventIds` переживают погасание и
пересборку проекции, приоритет над `inputSnapshot`, JSON/kg↔lb roundtrip; кастомная разминка TA после `null` в meta не
хранится — задокументировано); B-27 визуальный прогон 390×844 и 1440×900 (Playwright, 12 скриншотов в
`%TEMP%\opencode\wave22-visual\` + `report.json`: 6 состояний × 2 вьюпорта; overflow 0, page errors 0, фатальных console 0).
Новых тест-файлов волны 22 — 2 (`ss-wave22-followups.test.ts`, `ss-wave22-superset-add-ui.test.tsx`); CI-шаг 117→**119**;
движковых модулей 183, engine-тестов 204, UI-файлов 34, UI-тестов 104; полный прогон зоны **308 файлов / 3792 тестов passed**, exit 0.
Волна 22 закоммичена — `173ecff29` (17 файлов, +1605/−131; пуш не выполнялся). Подробности — `docs/TA-PLANNER-WAVE22-2026-12.md`.

---

## 5. Что осталось / следующие шаги

- Внешние данные: Robi/BVDG/официальные рекорды и полный текст правил федераций — только при появлении
  проверяемого официального источника (сейчас «нет данных»; поисковики/Google Play/iwf.sport недоступны из среды).
- Вне паритета с BB-Auto/осознанно вне объёма: i18n (RU-only, как BB-Auto), CV/облако-коучинг/LLM (см.
  `TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md` §6/P2-10).
- Опциональные улучшения без разрыва паритета: расширение каталога сверх 99 id новыми семействами упражнений
  (undo/redo годового редактора и факт журнала в сравнении недель закрыты в волне 9).
- Статус 2026-12-19 (волна 14): `EXERCISE_CATALOG_FULL` (661 запись) резолвит все 99 SS-id; целостность
  каталога, умные замены, пересборка остатка по журналу, единый дедуп журнала, полный `convertPlanWeights`/
  облачный синк и вывод валидации в PlanView закрыты — подробности `docs/TA-PLANNER-WAVE14-2026-12.md`.
- Статус 2026-12-19 (волна 15): паритетные движки безопасности/калибровки/closed-loop/adherence, живая валидация,
  дневник v2/ACWR, раннер/MeetDay/PlanView-фиксы — `docs/TA-PLANNER-WAVE15-2026-12.md`; остаточные ограничения —
  там же §3 (advisory-калибровка без автопересчёта недель, структурная валидация, BB source-guard падения).
- Статус 2026-12-19 (волна 16): батч-правки плана (`applyExerciseToWeeks`/`removeExerciseFromPlan`), глубина техники
  (biomech 31/99, targetMuscle 22/99), профили зала/поездки (`he_ss_gym_profiles_v1`), аудит-фиксы (buildWarnings,
  дельта-синк ПМ, closed-loop labels+safety, adherence нулевых лифтов, сброс боли/ACWR/MeetDay allowance) —
  `docs/TA-PLANNER-WAVE16-2026-12.md` (закоммичена `4599f2b0e`); остаточные ограничения — там же §3.
- Статус 2026-12-19 (волна 17): «＋ Упражнение из каталога» (`searchAddableExercisesSS`/`addExerciseToSession`, панель
  `add-exercise`), блок `plan-build-warnings`, safety-гейт `pm-calibration-apply`/`replan-run` с override и реактивностью,
  честный travel-профиль `['dumbbell']` + `hasSpecialtyEquipment`, legacy-алиасы оборудования, измеренный 0/10 боли,
  tempo плана и печать справочных блоков в технике, пересчёт проекционных mock-карточек, fallback гейта мезоцикла при
  пустом `buildWarnings`, единые planned sets/тоннаж, план в текстовой строке zero-lift; ревью-раунд — P1 гейт
  `hasSpecEquip` в finalize (QL/cond/grip-prehab), stale mock-warnings/rationale, occurrence для дублей `exerciseId`,
  согласование агрегатов на `workSets: []`, `EVENT_META` для всех event-id, warmup при смене opener, reset боли без
  ложного события, нормализация legacy-оборудования в Constructor/split-patterns — `docs/TA-PLANNER-WAVE17-2026-12.md`
  (закоммичена `a668a4da7`); остаточные ограничения — там же §3.
- Статус 2026-12-19 (волна 18): дублирование недели/дня и копирование упражнения в сессию (`duplicateWeekInPlan`/
  `duplicateDayInPlan`/`copyExerciseToSession` + UI `duplicate-week`/`duplicate-day`/`copy-exercise`), контекстный каталог
  (`available`/`reason`: оборудование/режим/исключения/травмы/мобильность; primary-параметры oly/strong),
  `occurrence` для всех правок/↑↓/«Заменить» и реальный индекс недели `wkIdx`, safety с критериями возврата
  (`evaluateReturnCriteriaSS`/`scaleUpGateSS`) и override по `id:text` со сбросом после gated-действий, `planTempo`
  отдельно от методического cue, экспорт «план vs факт» CSV/HTML (`strength-sport-log-export.engine.ts`,
  `log-progress-csv`/`log-progress-print`), раннер-история (`strength-sport-runner-history.engine.ts`: past values,
  `missing-sets`, `suggestNextWeight` по истории, единый `plannedSetsForExerciseSS`), derived: погасание проекционных
  mock-карточек при нулевых ПМ, finalize: гейт `hammer_curl` (+честное «2×12»), карточка боли: сброс `saveStatus`,
  Constructor: синк `plan.weeks` в мастер и `recommendStrengthSportPattern(goal, equipment)` —
  `docs/TA-PLANNER-WAVE18-2026-12.md`; остаточные ограничения — там же §3.

---

## 6. Источники (дата доступа 2026-12-17)

- App Store US Lookup/Search API: `https://itunes.apple.com/lookup?id=<id>&country=us` для id 6804845585, 6789371923,
  6760505961, 6743644913, 6751328343, 1459410139, 6741133286, 6787482432, 6824959961, 6766249285, 1505992065, 1602877760.
- Поисковики (`websearch`, Bing/DDG HTML) и Google Play из среды недоступны (ошибки/капча/ECONNRESET); `iwf.sport` — 403
  (Cloudflare). `bvdg.de` открылся, но официальной формулы/таблиц в HTML не найдено.
- Код/доки: `src/engines/strength-sport/**`, `src/ui/screens/strength-sport/**`, `src/engines/bb/**`,
  `src/ui/screens/TrainingScreen_parts/BbAutoConstructor.tsx`, `bb-step-*.tsx`, `src/core/apk-share.ts`,
  `scripts/check-apk-markers.mjs`, `.github/workflows/ci.yml`, `docs/TA-PLANNER-*.md`, `docs/AGENTS-MEMORY.md`.
- Контент волны 18: `docs/TA-PLANNER-WAVE18-2026-12.md`; движки — `strength-sport-log-export.engine.ts`
  (новый), `strength-sport-runner-history.engine.ts` (новый), `strength-sport-plan-edit.engine.ts`,
  `strength-sport-exercise-replace.engine.ts`, `strength-sport-derived.engine.ts`, `strength-sport-finalize.engine.ts`,
  `strength-sport-exercise-instructions.engine.ts`; UI — `StrengthSportPlanView.tsx`, `StrengthSportConstructor.tsx`,
  `StrengthTechniqueCard.tsx`, `StrengthLogProgressCard.tsx`, `StrengthSessionRunner.tsx`, `StrengthPainAdvisoryCard.tsx`;
  интернет-ориентир 2026 (маркетинг/справка): Boostcamp Program Builder (https://www.boostcamp.app/features/program-builder),
  Hevy (https://www.hevyapp.com/features/track-exercises/), Strong/Hevy/myHEP (CSV-экспорт, duplicate week — поиск).
- Контент волны 17: `docs/TA-PLANNER-WAVE17-2026-12.md`; движки — `strength-sport-plan-edit.engine.ts`
  (`searchAddableExercisesSS`/`addExerciseToSession`), `strength-sport-derived.engine.ts`, `strength-sport-aggregates.ts`,
  `strength-sport-pool.engine.ts`/`builder.engine.ts` (`hasSpecialtyEquipment`), `strength-sport-gym-profiles.engine.ts`,
  `strength-sport-exercise-instructions.engine.ts`; UI — `StrengthSportPlanView.tsx` (`add-exercise`, `plan-build-warnings`,
  `safety-override`), `StrengthPainAdvisoryCard.tsx` (`pain-during-zero`/`pain-morning-zero`, `he-ss-pain-updated`),
  `StrengthTechniqueCard.tsx` (`technique-plan-tempo`), `StrengthUI.tsx`; интернет-ориентир 2026 (маркетинг): Boostcamp
  Program Builder (https://www.boostcamp.app/features/program-builder), Gript (https://griptapp.com/use-cases/weight-lifting-app),
  Ægir Iron (https://www.aegirlab.com/strongman-training-app.html), Catalyst Athletics / Olympic Lifting AI (поиск).
- Контент волны 16: `docs/TA-PLANNER-WAVE16-2026-12.md`; движки — `strength-sport-plan-edit.engine.ts`,
  `strength-sport-gym-profiles.engine.ts`; техника — `biomech`/`targetMuscle` из `EXERCISE_BIOMECHANICS_DB`/
  `TARGET_MUSCLE_DB`; аудит-фиксы — `buildWarnings`, `blockerLabels`/`safety`, `plannedSetsForExerciseSS`;
  интернет-ориентир: Boostcamp Program Builder, Hevy Trainer, FitNet Biomechanics DB (2026, маркетинг).
- Контент волны 15: `docs/TA-PLANNER-WAVE15-2026-12.md`; движки — `strength-sport-safety-advisory.engine.ts`,
  `strength-sport-plan-validate.engine.ts`, `strength-sport-pm-calibration.engine.ts`,
  `strength-sport-closed-loop.engine.ts`; UI — `StrengthPainAdvisoryCard.tsx`, `pm-calibration`/`closed-loop`/
  `log-progress-adherence`; интернет-ориентир: Garage Gym Reviews / Olympic Lifting AI / BarBend (2026, маркетинг).
- Контент волны 14: `docs/TA-PLANNER-WAVE14-2026-12.md`; движки — `canonicalPlanLogs`, `replanRemainder`,
  `suggestExerciseAlternativesForPlan`, `SS_CLOUD_SYNC_KEYS`; каталог — `src/core/exercise-catalog*.ts` (661 запись);
  UI — `demo-workmax-banner`/`plan-validation`/`replan-remainder`/`log-progress-copy-analytics`.
- Контент волны 12: `docs/TA-CONTENT-LOG-PROGRESS-2026-12.md` (PR-события/копирование отчёта),
  `docs/TA-CONTENT-PLAN-INTENSITY-2026-12.md` (копирование профиля); движки/карточки — `CyclePrEvent`/
  `cyclePrEvents`, `LogProgressReport.prEvents`, `validateImportedPlanStructure` (дубли недель),
  `log-progress-copy`/`plan-intensity-copy` + статусы, e2e-проверки буфера.
- Контент волны 11: `docs/TA-CONTENT-PLAN-INTENSITY-2026-12.md` (раздел факта), `docs/TA-CONTENT-LOG-PROGRESS-2026-12.md`
  (byWeek/уникальные лифты); движки/карточки — экспорт `plannedPctForLogEntry`, `buildPlanIntensityFact`,
  `LogLiftProgress.byWeek`, `plan-intensity-fact-*`/`plan-intensity-week-fact`, `log-progress-lift-weeks`,
  `logs={sessionLogs}` в PlanView, e2e-проверки факта.
- Контент волны 10: `docs/TA-CONTENT-PLAN-INTENSITY-2026-12.md`, `docs/TA-CONTENT-LOG-PROGRESS-2026-12.md`;
  движки/карточки — `strength-sport-plan-intensity.engine.ts`, `StrengthPlanIntensityCard.tsx`, поля
  `weeks`/`totals` в `strength-sport-log-progress.engine.ts`, экспорт `bandForPct`, `plan-intensity-host` и
  `тоннаж` в PlanView, e2e-интеракции копирования/пустого журнала/сравнения недель.
- Контент волны 9: `docs/TA-COPY-COMPARE-ANNUAL-2026-12.md`; движки/карточки — `taRuleAsText`,
  `mgGuideItemAsText`, `glossaryPro*AsText`, `smCuePack*AsText`, `comparePlanWeeksActual`, `*AnnualHistory`,
  кнопки `*-copy` в 6 карточках, `compare-actual`/`annual-undo`/`annual-redo` в PlanView.
- Контент волны 8: `docs/TA-CONTENT-PLAN-COACH-2026-12.md`, `docs/TA-CONTENT-LOG-PROGRESS-2026-12.md`;
  движки/карточки `src/engines/strength-sport/strength-sport-{plan-coach,log-progress}*`,
  `src/ui/screens/strength-sport/Strength{PlanCoach,LogProgress}Card.tsx`.
- Контент волны 7: `docs/TA-CONTENT-SM-EVENT-PLAYBOOK-2026-12.md`, `TA-CONTENT-IWF-RULES-2026-12.md`,
  `TA-CONTENT-METHODOLOGY-GUIDE-2026-12.md`, `TA-CONTENT-CYCLES-GUIDE-2026-12.md`, `TA-CONTENT-SM-CUE-PACK-2026-12.md`,
  `TA-CONTENT-GLOSSARY-PRO-2026-12.md`; движки/карточки `src/engines/strength-sport/strength-sport-{sm-event-playbook,ta-rules,methodology-guide,cycles-guide,sm-cue-pack,glossary-pro}*` и `src/ui/screens/strength-sport/Strength{SmEventPlaybook,TaRules,MethodologyGuide,CyclesGuide,SmCuePack,GlossaryPro}Card.tsx`.
