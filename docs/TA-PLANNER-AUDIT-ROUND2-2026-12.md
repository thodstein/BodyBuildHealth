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

**Сделано (незакоммиченные изменения зоны + доки/CI/e2e):**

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

## 5. Что осталось / следующие шаги

- Undo/redo правок плана в PlanView (в раннере undo последнего сета уже есть), сдвиг дат ±1д/±1н, прогресс-бары и
  сравнение недель (BB `bb-step-plan`).
- «Готовность к сборке» с autofix-действиями (снизить объём и т.п.) и перенос экспортного набора в один компонент
  для export+PlanView; Quick-start/Базовый-PRO; сравнение вариантов в библиотеке.
- Расширение профиля техники (stretch/peak/MMC/tempo/order/progression) и поиск по 99 id в карточке техники.
- Словарь терминов/FAQ ТА/стронга (RU); паритет guard'а на сами хабы (`WLDiagnosticsHub`/`StrongmanDiagnosticsHub`).
- Внешние данные: Robi/BVDG/официальные рекорды — только при появлении проверяемого официального источника.

---

## 6. Источники (дата доступа 2026-12-17)

- App Store US Lookup/Search API: `https://itunes.apple.com/lookup?id=<id>&country=us` для id 6804845585, 6789371923,
  6760505961, 6743644913, 6751328343, 1459410139, 6741133286, 6787482432, 6824959961, 6766249285, 1505992065, 1602877760.
- Поисковики (`websearch`, Bing/DDG HTML) и Google Play из среды недоступны (ошибки/капча/ECONNRESET); `iwf.sport` — 403
  (Cloudflare). `bvdg.de` открылся, но официальной формулы/таблиц в HTML не найдено.
- Код/доки: `src/engines/strength-sport/**`, `src/ui/screens/strength-sport/**`, `src/engines/bb/**`,
  `src/ui/screens/TrainingScreen_parts/BbAutoConstructor.tsx`, `bb-step-*.tsx`, `src/core/apk-share.ts`,
  `scripts/check-apk-markers.mjs`, `.github/workflows/ci.yml`, `docs/TA-PLANNER-*.md`, `docs/AGENTS-MEMORY.md`.
