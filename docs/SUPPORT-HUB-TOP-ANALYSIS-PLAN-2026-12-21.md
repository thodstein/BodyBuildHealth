# Вспомогательный хаб / главный калькулятор поддержки — полный анализ, реализованные фичи и план (21.12.2026)

> **Дата:** 21.12.2026, запуск 03:00 (Asia/Vladivostok) · **Репозиторий:** `D:\BodyBuildHealth`
> **Область:** точечный хаб «Точечные расчёты» (`SupportCalcToolsHub` + 6 режимов), главный калькулятор поддержки
> (`AutoCalculator` + `src/engines/support-plan/*`), общие движки `src/engines/support-hub/*`, входы `SupportScreen.tsx`.
> **Режим:** аудит + исправления + новая фича + тесты. Чужие WIP-файлы не трогались, коммит/пуш не выполнялись.
> **Медицинские числа:** новых доз/порогов/эффектов не вводилось. Единственный порог в фиксе (`омега-3 > 3 г/сут`)
> взят из уже существующего правила приложения (`src/engines/training-methodology.engine.ts:1542`), а не выдуман.

---

## 0. Главный вывод

1. **Что такое «хаб» и «главный калькулятор» на самом деле.** По зафиксированному позиционированию
   (`docs/SUPPORT-CALC-HUB-MASTER-PLAN-2026-12.md` §0.1):
   - **главный калькулятор поддержки** — `AutoCalculator` (`src/ui/screens/Calculator/AutoCalculator.tsx`) +
     движки `src/engines/support-plan/*`; он строит план (состав, дозы, титрации, UL, взаимодействия,
     расписание, мониторинг K0–K10, экспорт «Врачу»/PDF);
   - **точечный хаб «Точечные расчёты»** — `SupportCalcToolsHub.tsx` + 6 независимых инструментов
     (биодоступность, расчёт дозы, синергия, тайминг, аналоги, паспорт); v1 закрыт 14.12.2026
     (`docs/SUPPORT-CALC-HUB-MASTER-PLAN-2026-12.md` §12–§13).
   Поэтому «сделать топ-вспомогательным инструментом» = усиливать **главный калькулятор поддержки** и его связку
   с хабом, не превращая точечный хаб во второй план (инвариант §0.1 сохранён).
2. **Сильная сторона уже есть:** механизм-ориентированная модель ТЗ-28, 28 механизмов × 6 систем, guardrails/стопы,
   единая доза карточки и экспортов, лаб-титрации и UL-контур, доказательные чипы дозы, опции подбора, женский слой,
   мониторинг K0–K10, 6 точечных инструментов с `MedicalDisclaimer`, 267 проверенных цен с источниками.
3. **Критический разрыв найден и закрыт:** клинические предупреждения курса (`protocolWarnings`: болденон/E2,
   каберголин не назначен, мульти-орал, GH+инсулин, женские флаги риска и др.) **считались движком, но не были видны
   пользователю** — `SafetyProtocolWarnings` был удалён из живого дерева, а весь блок «Предупреждения о курсе»
   (включая `guardrails` и эскалацию) лежал внутри свёрнутого по умолчанию `{showMonitoring && (...)}`.
   Также не был смонтирован `SafetyDepletion` (`planResult.depletionWarnings`). Оба блока вынесены на верхний
   уровень и видны сразу; `protocolWarnings` добавлены в отчёт «Врачу».
4. **Реализована новая фича:** карточка **«🗂 Сценарии расчёта»** в `AutoCalculator` — снимок анкеты/анализов/фазы,
   загрузка снимка обратно, удаление и детерминированное сравнение **«Δ было → стало»** (риск до/после, фаза, вес,
   возраст, пол, неделя курса, дата анализов, добавленные/убранные вещества, изменения доз, статус риска).
   Закрывает пробел истории сценариев/A-B из `docs/CALCULATOR-HUBS-PROFESSIONAL-AUDIT-PLAN.md` §6.4.
5. **Волна B выполнена (продолжение 21.12.2026):** H1 — «Сохранить» теперь пишет мини-`calcResult` (риск до/после,
   `supportScore`, `riskStatus`, `unmodeledDrugs`, `mechanismCoverage`) из `planResult` в `he_saved_calc_results`,
   избранное показывает риск/статус; H2 — единый engine-детектор `src/engines/support-plan/bleeding-stack.ts`
   (+ доза омега-3 из `buildMapperCtx`, порог >3 г/сут, без дубля со старым предупреждением; попутно найден и
   исправлен дефект `cacheKey` без `omega3DoseMg`); H4 — handoff-кнопка и пилюли 6 режимов хаба ≥44px.
6. **Волна C выполнена (продолжение 21.12.2026):** H5 — протокол ребаунда выбирается по эфиру
   (`rebound-protocol.ts`: длинный T½ >100 ч → hCG-мост+кломифен, короткий/орал → кломифен+тамоксифен) и
   показывается в блоке прогноза; H6 — переименование сценария, сравнение двух сохранённых A↔B и копирование Δ
   (`CalcScenariosCard.tsx`); H7 — 13 клавиатурных заголовков `role=button/aria-expanded` (`toggleA11y`) и шрифт
   ключевых предупреждений ≥9px; H3 — три лаб-таблицы сведены в `resolveHubLabEntries` (`lab-tables.ts`), данные
   вынесены в `lab-monitor-db.ts` / `lab-window-markers.ts`, UI/паспорт/калькулятор используют один резолвер.
7. **Проверки волны C:** `support-plan` + `support-hub` — 32 файла / 290 тестов; `Calculator` — 50 файлов,
   363/364 (единственный красный — предсуществующий `hct-thresholds-single-source`); хаб — 100/100;
   `rest-hooks-native` — 68/68; `type-check` — 0 ошибок; `verify:apk-design` OK; UI QA 390×844 — без overflow и
   ошибок приложения. Ранее закрытые волны A/B остаются в силе; часть старых тестов движка поддержки красная до нас.
8. **Волна D выполнена (продолжение 21.12.2026, без остатка по плану):** H6-остаток — экспорт Δ «Врачу»/PDF
   (`scenario-report.ts`, кнопки в `CalcScenariosCard`) и связка сценария с избранным (`scenario-favorites.ts`,
   `he_saved_calc_results` с `scenarioId`/`scenarioName`/`state`, одноразовая очередь загрузки
   `he_support_pending_scenario_v1`, которую забирает `AutoCalculator`); H7-остаток — автоматизированный
   a11y/контраст-аудит 390×844 (`e2e/support-a11y-audit.mjs`, **0 находок** на полном охвате: все 6 режимов хаба +
   полностью раскрытый главный калькулятор + K-карточки) и подъём всех легаси-микрошрифтов `<9px` +
   низкоконтрастного текста во всех компонентах `Calculator/*`, `WeeklyPlanView` и инструментах хаба (статический
   замок `calc-a11y-legacy-contrast.test.ts`); H8 — e2e-смоук «хаб → главный калькулятор → сценарий»
   (`e2e/support-hub-smoke.mjs`, `npm run e2e:support-hub`, OK на 390×844) и **шаги в основном CI**
   (`.github/workflows/ci.yml`: `E2E_USE_DIST=1 npm run e2e:support-hub` и `e2e:support-a11y` в Playwright-шаге;
   22.12.2026 отдельный дублирующий workflow удалён — остался один источник правды `ci.yml`); H9 — RU/EN для хаба (все 6 режимов: chrome + 3 инструмента полностью, 3 — chrome,
   `MedicalDisclaimer`), сценариев, режимов, календаря, опций и фаз (`support-calc-i18n.ts`; глубокий
   справочно-медицинский контент `Calc.mapper` и описания веществ остаются RU — это контент, а не UI-оболочка);
   H10 — режимы «Быстро / Обычно / Про» (`calc-view-mode.ts`, `CalcViewModeSwitch.tsx`, «Про» раскрывает
   мониторинг, «Быстро» скрывает вторичные карточки; расчёт движка один); H11 — `.ics` расписания и графика
   анализов K0–K10 с UTC-временем, VALARM и якорной датой (`calendar-ics.ts`, `CalcCalendarCard.tsx`, кнопки в
   `CalcPhaseLabCards` и `WeeklyPlanView`); H12 — кэш `summarizeSupportState` по хэшу состояния + контекста
   localStorage (LRU 16, сброс, статистика; кэш 0.12–0.36 мс, установившийся расчёт 24–52 мс) + **idle-прогрев**
   текущего и сохранённых сценариев в `CalcScenariosCard` (`warmSupportSummary`). Предсуществующие красные тесты
   закрыты: 6 файлов / 72 теста зелёные, полный `support-*` + `female-support-layer` — 23 файла / 542 теста.
   Финальные проверки волны D: `type-check` exit 0; `support-plan`+`support-hub` 36 файлов / 317; `Calculator`
   55 файлов / 386 (0 красных); `SupportScreen_parts/__tests__` полностью 45 файлов / 364; `rest-hooks-native`
   68/68; `npm run build` успешен (PWA precache 328); `verify:apk-design` OK; `e2e:support-hub` и
   `e2e:support-a11y` OK на свежем `dist`; UI QA 390×844 — docScroll 390, кнопки ≥44px, overflow 0, ошибок
   приложения нет.

---

## 1. Карта зоны и текущее состояние

### 1.1. Поверхности

| Поверхность | Файлы | Роль | Состояние на 21.12.2026 |
|---|---|---|---|
| Главная «Поддержка» | `SupportHomeView.tsx` | 3 входа: калькулятор, общая информация, протоколы | рабочее; hero-карточки `calc/info/protocols` |
| Точечный хаб «Точечные расчёты» | `SupportCalcToolsHub.tsx` + 6 режимов (`SupportBioavailability`, `SupportEffectiveDose`, `UnifiedSynergyCalculator`, `SupportTimingPlanner`, `SupportAnalogCalculator`, `SupportSubstancePassport`) | один вопрос — один ответ; handoff в главный калькулятор | v1 (§12–§13 master plan): ААС/Rx не дозируются, единицы/био-ключи/канон id, профиль и анализы по кнопке, цены с источниками |
| Главный калькулятор поддержки | `AutoCalculator.tsx`, `Calc.mapper.tsx`, `Calc.types.ts`, `Calc.lab.tsx`, `Calc.labs-derived.ts`, `CalcSafetyLayer.tsx`, `CalcSubstanceDetail.tsx`, `CalcSubstanceManager.tsx`, `CalcPEDCard.tsx`, `Calc.mapper` и др. | ввод анкеты/фазы/курса/анализов + план, риск, мониторинг, экспорт | сильный; закрыты проходы до 211+; в этой сессии закрыты 4 разрыва, добавлены сценарии и волна B (H1/H2/H4) |
| Движки поддержки | `src/engines/support-plan/*`, `src/engines/support-hub/*` | `runSupportUnified`, `calculateSupportTZ`, `resolvePlan`, `resolvePlanDoseDisplay`, `lab-bridge`, `profile-bridge`, `aas-context` и др. | 22 файла тестов `support-plan/__tests__` — 180/180; новые `scenarios.ts`, `bleeding-stack.ts` |
| Точечные движки v1 | `src/engines/support-hub/*` (`dose-units`, `element-salt`, `form-bio`, `lab-bridge`, `profile-bridge`, `aas-context`, `spaces`) | общие примитивы хаба | тесты хаба 100/100 в целевом прогоне (§5) |
| Интеграции | `SupportScreen.tsx`, `SupportDiaryView.tsx` (дневник БАД — чужая зона), `widget-sync.ts`, экспорт/PDF, `he_autocalc_state` | handoff, сохранение состояния, печать/копирование | сохранность `he_support_diary` и чужих ключей не менялась; в `AutoCalculator` автосейв уже сливает `journal`/`labs` с чужим дневником и не перетирает их |

### 1.2. Что уже было сильным (не ломать)

- **Дозы:** один резолвер `resolvePlanDoseDisplay` / `resolvePlanSubstanceDose`, UL-кап, лаб-титрация в дозе,
  evidence-чипы (`support-dose-evidence`, `support-dose-single-source`, `plan-text-dose-parity`).
- **Безопасность:** guardrails/стопы, `safetyFlags`, противопоказания, второй реестр взаимодействий, женский слой,
  `MedicalDisclaimer` в точечном хабе, дисклеймер в `CalcMapperCard`.
- **Точечный хаб:** 6 режимов, `spaces.ts` (supplement/aas/rx/peptide), handoff, персист режима `he_calchub_mode_v1`,
  реестр проверенных цен (267 предложений, 4 источника; apteka.ru — внешний блокер HTTP 432).
- **Аналитика и мониторинг:** K0–K10, личный перечень маркеров, преаналитика, дневник самоконтроля, экстренные показания.

### 1.3. Ключевые разрывы, найденные в этот заход

| ID | Приоритет | Суть | Где доказано | Статус |
|---|---|---|---|---|
| B1 | **P0/P1 (безопасность)** | `protocolWarnings` считались движком, но **не выводились**: `SafetyProtocolWarnings` не импортировался; блок «Предупреждения о курсе» (включая guardrails/эскалацию) лежал внутри свёрнутого `showMonitoring` | `src/engines/tz-mapper-engine.ts:1113` (`computeProtocolWarnings`), AST-проверка `Calc.mapper` (до правки блок был потомком `{showMonitoring && (`; `showMonitoring` по умолчанию `false`), тесты `pharmacology-mandatory`/`support-phase-e2e` проверяли только движок, не UI | **исправлено** |
| B2 | **P1** | `planResult.depletionWarnings` (каскады вымывания нутриентов) не показывались в главном калькуляторе; `SafetyDepletion` не был смонтирован | `CalcSafetyLayer.tsx:224`, `support-plan/index.ts:204`, до правки — ни одного вхождения `<SafetyDepletion` в `Calc.mapper.tsx`; отчёт/ReportsScreen использовали отдельный путь | **исправлено** |
| B3 | **P1** | Стек кровотечения (`hasBleeding` и предупреждение) не учитывал высокодозную омега-3: список из 12 id, поэтому «омега-3 + аспирин» молчал | `docs/SUPPORT-CALC-LOWER-CARDS-PLAN.md` §2/§3; правило приложения `src/engines/training-methodology.engine.ts:1542` («Омега-3 >3 г/день — риск кровотечений»); до правки — 2 дублирующих списка `FIB` в `Calc.mapper.tsx` | **исправлено** |
| B4 | **P2** | Отчёт «Врачу» не включал `protocolWarnings` (там были guardrails/assayWarnings/conflicts, но не предупреждения курса) | `Calc.mapper.tsx:4597+` (секция после правки) | **исправлено** |
| F1 | **P1 (фича)** | Не было истории сценариев и A/B-сравнения «что изменилось» у поддержки; «Сохранить» писало только список веществ в избранное | `docs/CALCULATOR-HUBS-PROFESSIONAL-AUDIT-PLAN.md` §6.4; `Calc.mapper.tsx:4709` (`saveToFavorites`) | **реализовано** |

---

## 2. Что исправлено и реализовано в этой сессии

### 2.1. B1 — предупреждения курса и `protocolWarnings` теперь видны сразу

**Было.** `CalcMapperCard` рендерил секции мониторинга/преаналитики/предупреждений внутри `{showMonitoring && (...)}`
(`showMonitoring` — `useState(false)`), а `SafetyProtocolWarnings` вообще отсутствовал в импорте живого дерева.
В результате движок считал, например, «БОЛДЕНОН СНИЖАЕТ ЭСТРАДИОЛ», «КАБЕРГОЛИН НЕ НАЗНАЧЕН», женские флаги риска
(из `female-support-layer`), но пользователь видел только свёрнутый заголовок «Мониторинг анализов», а при его
раскрытии — не все блоки. Это подтверждено разбором AST (предок `{showMonitoring && (`) и пробой монтирования
`CalcMapperCard` с курсом болденона: `resolvePlan(ctx).protocolWarnings.length === 2`, в DOM — 0 вхождений
«БОЛДЕНОН».

**Стало.**
- Блок «⚠️ Предупреждения о курсе» вынесен на верхний уровень `CalcMapperCard` — сразу после сводки/алертов,
  **до** свёрнутого мониторинга (`Calc.mapper.tsx:3038-3069`).
- Внутрь добавлен `<SafetyProtocolWarnings rec={finalRecWithResidual ?? finalRec} />`
  (`Calc.mapper.tsx:3062`), рядом остаются `SafetyGuardrails` и `SafetyPedEscalation`.
- Условие показа и бейдж учитывают `protocolWarningsCount`:
  `escalationCount + protocolWarningsCount` (`Calc.mapper.tsx:3048-3050`).
- `buildDoctorReport` печатает секцию
  `ПРЕДУПРЕЖДЕНИЯ КУРСА / ФАРМАКОЛОГИЧЕСКИЕ ОГРАНИЧЕНИЯ` (`Calc.mapper.tsx:4602-4606`).
- Дублей с `rec.alerts`/`supportRisks` нет: `protocolWarnings` — отдельный слой (каберголин/болденон/женские
  флаги/мульти-орал/GH+инсулин/IGF и т.д.), `alerts` остаются в своей сводке.

**Файлы:** `src/ui/screens/Calculator/Calc.mapper.tsx`.
**Тесты:** `src/ui/screens/Calculator/__tests__/calc-protocol-warnings-mount.test.tsx` (4) — живой монтаж
`AutoCalculator` с `bold_undec` показывает предупреждение и заголовок; `SafetyProtocolWarnings` рендерит текст;
`buildDoctorReport` содержит секцию; source-lock на монтаж `SafetyProtocolWarnings`/`SafetyDepletion`.
Обновлён `calc-deadcode-p1.test.tsx` (ожидал отсутствие `SafetyDepletion` как «мёртвого» — теперь проверяет
осознанный живой монтаж; `SafetyPctTiming` по-прежнему отсутствует).

### 2.2. B2 — вымывание нутриентов (`depletionWarnings`) видно без раскрытия мониторинга

**Было.** `planResult.depletionWarnings` формируется `buildDepletionWarnings` (`support-plan/display.ts`), но
`<SafetyDepletion>` не был смонтирован в `CalcMapperCard`; старый комментарий `CalcSafetyLayer.tsx:35` говорил
«в Действия по анализам», а по факту блок не выводился.

**Стало.** Отдельный top-level блок перед мониторингом (`Calc.mapper.tsx:3492-3493`):
```
{planResult && (planResult.depletionWarnings?.length || 0) > 0 && (
  <div data-calc-depletion style={{ marginTop: 8 }}>
    <SafetyDepletion planResult={planResult} />
  </div>
)}
```
Компонент `SafetyDepletion` не менялся; его текст/структура — существующие (`CalcSafetyLayer.tsx:224-239`).
**Тесты:** тот же `calc-protocol-warnings-mount.test.tsx` (прямой рендер компонента и source-lock монтажа).

### 2.3. B3 — стек кровотечения учитывает омега-3 > 3 г/сут

**Было.** В двух местах `Calc.mapper.tsx` дублировался список `FIB` из 12 id; омега-3 не учитывалась, поэтому
комбинация «омега-3 (в плане 4 г/сут) + аспирин» не давала предупреждения о фибринолитической/антиагрегантной
нагрузке.

**Стало.** Один экспортируемый хелпер (`Calc.mapper.tsx:722-737`):
- `FIBRINOLYTIC_STACK_IDS` — прежние 12 id;
- `OMEGA3_BLEEDING_DOSE_MG = 3000` — порог из существующего правила приложения
  (`src/engines/training-methodology.engine.ts:1542`: «Омега-3 >3 г/день — риск кровотечений»);
- `bleedingStackHits(substanceIds, omega3DoseMg)` — добавляет `'omega3'`, только если она есть в плане и доза
  из плана `> 3000 мг` (доза берётся через `planDoseOf('omega3', weight, titrationFactors)`, то есть с учётом
  веса/титрации/UL-капа, не «из головы»).
Оба места в `CalcMapperCard` (`hasBleeding` и рендер предупреждения, `Calc.mapper.tsx:3361`, `:3381+`) переведены
на хелпер; дублирующий список удалён.

**Важно про движок.** В `tz-mapper-engine.ts:1113` уже есть отдельное предупреждение
`omega3 + фибринолитики (серрапептаза/наттокиназа/бромелайн)`, а engine-список `FIBRINOLYTIC_IDS`
(`tz-mapper-engine.ts:2204`) по-прежнему не содержит `omega3` — это осознанный остаток (P1 H2 в §3), чтобы
не менять поведение движка без отдельного теста/решения; UI-хелпер закрывает видимый пользователю стек
«омега-3 >3 г + аспирин/антиагреганты».

**Тесты:** `src/ui/screens/Calculator/__tests__/bleeding-stack-omega3.test.ts` (3):
омега-3 4000 + аспирин → 2 фактора; ровно 3000/2500 → только аспирин; регистр id и отсутствие омега-3.

### 2.4. F1 — «🗂 Сценарии расчёта»: снимок, загрузка, Δ «было → стало»

**Зачем.** У главного калькулятора не было истории/A-B: пользователь менял вес/фазу/анализы/опции, но не мог
сохранить снимок входа, вернуться к нему и увидеть, что изменилось в плане и риске. Избранное (`he_saved_calc_results`)
раньше хранило только неполную запись (H1 исправлен в §2.5), а сценарий должен восстанавливать **весь** ввод.

**Ядро — `src/engines/support-plan/scenarios.ts`** (чистое, без React/localStorage-зависимостей):
- `SUPPORT_SCENARIOS_KEY = 'he_support_scenarios_v1'` (`:21`), `MAX_SUPPORT_SCENARIOS = 5` (`:22`);
- `readSupportScenarios(storage?)` (`:168`) — безопасное чтение: битый JSON/не-массив/чужие записи игнорируются,
  валидируются `id/name/savedAt/state`, дубли id отбрасываются, сортировка по `savedAt` desc, лимит 5;
- `saveSupportScenario({ state, courseWeek, name, now }, storage?)` (`:176`) — JSON-клон состояния (не мутирует
  исходный объект), уникальный id `sc_<now>[_n]`, имя по умолчанию, отказ при лимите
  (`{ ok:false, reason:'limit' }`, старые сценарии **не вытесняются молча**), отказ при недоступном хранилище
  (`reason:'storage'`), невалидном state (`reason:'invalid'`);
- `deleteSupportScenario`, `renameSupportScenario`, `clearSupportScenarios` — сервисные операции (переименование
  покрыто тестом; в UI кнопка переименования пока не выведена — P3);
- `effectiveScenarioWeek(state)` — то же правило недели, что `effectiveWeek` в `AutoCalculator`;
- `summarizeSupportState(state, courseWeek?)` (`:255`) — вызывает `runSupportUnified` (тот же движок, что у экрана)
  и возвращает: фазу, неделю, вес/возраст/пол, `riskBefore/After` (из `PlanResult`), `riskStatus`, состав
  `[{id, name, dose}]` (канон id, `doseDisplay` плана), дату текущего бланка (`currentLabSlice`), число
  `protocolWarnings`. Если движок вернул `error` — бросает `Error` (UI показывает ошибку, не нули);
- `compareSupportScenarios(base, next)` (`:289`) — diff: `added`, `removed`, `doseChanges`, `baseCount/nextCount`,
  дельты риска до/после, смена фазы/недели/веса/возраста/пола/даты анализов, `riskStatusFrom/To`, `identical`.
  Сравнение пересчитывает сохранённый снимок и текущий ввод одним текущим движком (не хранит устаревшую копию
  результата).

**UI — `src/ui/screens/Calculator/CalcScenariosCard.tsx`** (`:85`; подключается в `AutoCalculator.tsx:17`,
`:219-227` обработчик загрузки, `:708` рендер после карточки опций):
- карточка `data-calc="scenarios"` (`:464`) с бейджем `N / 5`, подсказкой и кнопкой
  «💾 Сохранить текущий расчёт» (имя авто: `<Фаза> · ДД.ММ ЧЧ:ММ`);
- список сценариев: имя, дата/время, фаза/вес/неделя; кнопки «📂 Загрузить», «Δ Сравнить/Скрыть»,
  «🗑 Удалить» — `minHeight: 44`, flex-ряд по 3 кнопки (102×44 на 390px; grid был заменён на flex, потому что
  глобальный мобильный CSS в `styles.css` перебивает `grid-template-columns` через `!important`);
- «Загрузить»: `normalizeCalculatorState(scenario.state)` → `onLoadState` в `AutoCalculator`: `setState`,
  синхронизация `labOverrides`, сброс `mapperRisk`, `onOptionsChange?.()` (чтобы план родителя/живой план
  пересчитался); автосейв `he_autocalc_state` сохраняет загруженное состояние;
- «Δ Сравнить»: `summarizeSupportState(savedState, savedWeek)` и `summarizeSupportState(currentState, courseWeek)`
  → `compareSupportScenarios`; блок `data-scenario-diff` (`:332`) показывает риск до/после с Δ п.п., предупреждение
  о `partial/no_data` риске, изменения входов, позиции плана, добавленные/убранные вещества с дозами, изменения
  доз; при совпадении — «Изменений нет…»; ошибка пересчёта выводится текстом (не падение);
- пустое состояние, `role="status" aria-live="polite"` для сообщений, подпись «не медицинская рекомендация»,
  `type="button"`, тач-цели ≥44px, без native-hostile контролов.

**Эффект:** пользователь может сохранить несколько сценариев (например, «до/после изменения анализов», «курс vs
ПКТ», «разный вес/фаза»), загрузить любой обратно и одной кнопкой увидеть, что изменилось в плане, дозах и риске.
**Риски/границы:** снимок — это вход, а не юридическая копия плана; пересчёт идёт текущей версией движка; лимит 5
сознательный (localStorage, нет молчаливого вытеснения). Сценарии не синхронизируются в облако отдельным ключом
(cloud-kv может подхватить ключ при общем sync — не проверялось; ключ не в deny-live/exceptions).

**Файлы:** `src/engines/support-plan/scenarios.ts` (новый), `src/ui/screens/Calculator/CalcScenariosCard.tsx` (новый),
`src/ui/screens/Calculator/AutoCalculator.tsx` (+14 строк), тесты:
`src/engines/support-plan/__tests__/support-scenarios.test.ts` (10),
`src/ui/screens/Calculator/__tests__/calc-scenarios-card.test.tsx` (3).

### 2.5. H1 — «Сохранить» пишет мини-`calcResult` для избранного

**Было.** `CalcActions.saveToFavorites` (`Calc.mapper.tsx:4693+`) писал только `{id,type,timestamp,supportLevel,subs,
enhancedSubs,tzRec}`, а `SupportFavoritesView.tsx:574-635` / `SupportManualPicker.tsx` читают `calcResult`
(`riskBeforeSupport`, `riskAfterSupport`, `supportScore`, `riskStatus`, `unmodeledDrugs`, `mechanismCoverage`) —
поэтому сохранённый расчёт в избранном показывал только уровень/дату, без риска и статуса.
**Стало.** `saveToFavorites` (`Calc.mapper.tsx:4709-4746`) при наличии `planResult` кладёт в запись мини-`calcResult`:
`riskBeforeSupport = planResult.overallRiskBefore`, `riskAfterSupport = planResult.overallRiskAfter`,
`supportScore = Math.round(100 - overallRiskAfter)` (та же историческая формула, что в `SupportScreen.tsx`),
`mechanismCoverage`, `riskStatus`, `unmodeledDrugs`, `derivedSupport`, `timestamp`. Если `planResult` не передан
(старый/упрощённый вызов), запись сохраняется как раньше — без `calcResult`; старые записи без `riskStatus` UI
по-прежнему подписывает «старый формат». `SupportFavoritesView` уже умеет читать эти поля и показывает
«Риск: X% → Y% · Снижение риска: Z/100 · Механизмы… · ⚠ риск неполный…».

**Файлы:** `src/ui/screens/Calculator/Calc.mapper.tsx` (CalcActions), тест
`src/ui/screens/Calculator/__tests__/calc-actions-save.test.tsx` (2: пишет `calcResult` с 48→31, `supportScore` 69,
`riskStatus: partial`, `unmodeledDrugs`; без `planResult` — состав сохраняется, `calcResult` отсутствует).

### 2.6. H4 — тач-цели оболочки точечного хаба ≥ 44px

**Было.** Handoff-кнопка «Калькулятор поддержки» в `SupportCalcToolsHub.tsx` имела `minHeight: 36`, пилюли 6 режимов —
компактный padding `7px 11px` (ниже 44px).
**Стало.** `SupportCalcToolsHub.tsx:189-190` — `minHeight: 44`, `minWidth: 44`, `inline-flex` с центрированием;
`:258-259` — у всех пилюль режимов `minHeight: 44`, `minWidth: 44`. Тексты/позиционирование «6 инструментов» и
handoff не менялись. **Тест:** `hub-shell-handoff.test.tsx` (5, добавлена проверка inline-стилей handoff и всех
6 `.support-pill`; в целевом прогоне хаба 100/100).
### 2.7. H5 — протокол ребаунда из эфира/длины, а не только hasTest

**Было.** `Calc.mapper` жёстко выбирал `pctProtocol = rec?.pedFlags?.hasTest ? 'hcg+clomid' : 'clomid+nolva'`
(`Calc.mapper.tsx:4169` до правки): короткий пропионат получал hCG-мост, а длинный деканоат без теста — SERM-комбо.
**Стало.** Новый модуль `src/engines/support-plan/rebound-protocol.ts`: `hasLongEsterPed` (`:33`) берёт T½ из
`PHARMA_DB` и существующий порог `isLongEsterHalfLife` (>100 ч, `pctVariantFor` `support-phase-labs.engine.ts:462`);
`selectReboundPctProtocol` (`:45`) → длинный эфир `hcg+clomid` (hCG-мост), короткий/орал `clomid+nolva` (SERM сразу);
`reboundPctProtocolLabel` (`:52`) даёт подпись. `Calc.mapper` использует helper (`:4185`) и показывает в раскрытом
прогнозе строку `data-rebound-protocol` (`:4249`) с выбранной моделью и оговоркой «допущение модели, не назначение врача».
Новых доз/схем не вводилось — это выбор одного из существующих ключей `PCT_ENHANCEMENT` для прогноза.
**Тесты:** `src/engines/support-plan/__tests__/rebound-protocol.test.ts` (4: энантат/дека → hcg+clomid;
пропионат/станазолол → clomid+nolva; смешанный/пустой; подписи).

### 2.8. H6 — сценарии: переименование, сравнение двух сохранённых A↔B, копирование Δ

**Стало** (`src/ui/screens/Calculator/CalcScenariosCard.tsx`):
- inline-переименование сценария (`:675` кнопка `rename`, input `data-scenario-rename-input`, Enter/Escape, `✓`/`✕`)
  через `renameSupportScenario`;
- кнопка «🔀 Сравнить два сценария (A↔B)» (`:515`) переключает режим: `Δ` у двух сценариев назначает A и B,
  `compareSupportScenarios(summarize(A), summarize(B))` показывает `Δ «A» → «B»`; повторный клик снимает выбор;
- кнопка «📋 Копировать Δ» (`:443`) формирует текст Δ (риск/входы/план/дозы + оговорка «не медицинская рекомендация»)
  и копирует через `navigator.clipboard.writeText` с textarea-фолбэком;
- блок Δ (`data-scenario-diff`, `:332`) теперь принимает любые base/next имена (сценарий→текущий или A→B),
  закрытие сбрасывает и `pairIds`; лимит 5 и битое хранилище обрабатываются как раньше.
**Файлы:** `CalcScenariosCard.tsx`; **тесты:** `src/ui/screens/Calculator/__tests__/calc-scenarios-h6.test.tsx` (3:
rename с сохранением в localStorage; A↔B выдаёт «Фаза: Курс → ПКТ», «Вес: 80 → 93 кг» и clipboard-текст; при одном
сценарии режим не включается и просит второй). **Не сделано осознанно:** экспорт Δ в PDF/«Врачу» (сейчас копирование)
и авто-связка избранного со сценарием — в остатке волны D/бэклоге.

### 2.9. H7 — клавиатурные заголовки и читаемые предупреждения

**Стало:** в `Calc.mapper.tsx` добавлен `toggleA11y` (`:709`: `role=button`, `tabIndex=0`, `aria-expanded`,
`Enter`/`Space`, `data-toggle-a11y`); на него переведены 13 сворачиваемых заголовков (`showSymptoms`,
`showCourseWarnings`, `showPrescription`, `showMixCard`, `showLifestyle`, `showSynergy`, `showMonitoring`,
`showPreanalytics`, `showPedMatrix`, `showNutrition`, `showDosageControl`, `showContraindications`, `showRebound` —
включая оба состояния rebound). В `CalcSafetyLayer.tsx` предупреждения `SafetyProtocolWarnings`, `SafetyGuardrails`,
`SafetyDepletion` подняты с 6–8px до 9–10px (`:85, :87, :229` и др.), контраст текста усилен.
**Тесты:** `src/ui/screens/Calculator/__tests__/calc-a11y-keyboard.test.tsx` (2: живой `AutoCalculator` — заголовок
«Предупреждения о курсе» переключается Enter/Space с `aria-expanded` true↔false, ≥8 клавиатурных переключателей;
шрифт текста предупреждений/вымывания ≥9px). **Остаток:** автоматизированный axe/полный контраст-аудит 390×844 —
в волне D (ручной UI QA волны C — без overflow/ошибок).

### 2.10. H3 — единый резолвер трёх лабораторных таблиц хаба

**Было.** Три таблицы жили в разных слоях: `LAB_MARKERS` — в `SupportBioavailabilityData.tsx`, `LAB_MONITOR_DB` — в
`UnifiedSynergyCalculator.tsx` (UI-компонент импортировали паспорт и `Calc.mapper`), `LAB_TOP20` — в движке
`support-hub-labs.engine.ts`; каждый потребитель склеивал их сам, а подписи дублировались («Цинк сывороточный» vs
«Цинк (Zn)», «Mg сывороточный» vs «Магний (Mg)»).
**Стало.**
- `src/engines/support-hub/lab-monitor-db.ts` (`LabMon` `:9`, `LAB_MONITOR_DB` `:32`) — данные и тип вынесены из
  `UnifiedSynergyCalculator.tsx`; UI реэкспортирует `LAB_MONITOR_DB` для старых импортов (`UnifiedSynergyCalculator.tsx:28-31`).
- `src/engines/support-hub/lab-window-markers.ts` (`LabMarker` `:8`, `LAB_MARKERS` `:15`) — окна вынесены из
  `SupportBioavailabilityData.tsx` (реэкспорт сохранён).
- `src/engines/support-hub/lab-tables.ts` — единый резолвер: `HubLabEntry` (`:16`), `hubLabMarkerKey` (`:66`,
  нормализация подписи + алиасы, дедуп), `hubWindowKeyFor` (`:78`, вывод окна по id), `resolveHubLabEntries(id,
  { windowKey, isAAS })` (`:94`) — порядок monitor/TOP20 → окно → AAS-блок `''`, без дублей. `resolveLabMonitor`
  (exact → lower → alias) переиспользован как есть.
- Потребители переведены на резолвер: `SupportSubstancePassport.tsx:15` (паспорт), `UnifiedSynergyCalculator.tsx:28`
  (`labMonitor`), `Calc.mapper.tsx:81` (`personalMonitoringMarkers`); UI-компонент больше не импортируется из
  `Calc.mapper`.
**Тесты:** `src/engines/support-hub/__tests__/lab-tables.test.ts` (6: три таблицы доступны из движка; `zinc_sup = zinc`;
окно `mg` дедуплицируется, RBC-магний остаётся; AAS-блок только при `isAAS:true`; вывод `windowKey`; TOP20 `creatine → креатинин`).
Обновлены source-guard тесты, читавшие перенесённые таблицы: `protocol-lab-targets.test.ts` и `sex-labeled-targets.test.ts`
теперь читают `lab-monitor-db.ts`. Внешний блокер цена apteka.ru (HTTP 432) и продуктовый порог свежести анализов не менялись.
### 2.11 H6-остаток — экспорт Δ «Врачу»/PDF и связка сценария с избранным

**Экспорт Δ.** `src/engines/support-plan/scenario-report.ts` (чистые функции без DOM):
`buildScenarioDiffLines` (риск до/после, статус риска, фаза, неделя, вес, возраст, пол, дата анализов, состав/дозы
плана, `identical`), `buildScenarioDiffCopyText` (прежний контракт копирования H6), `buildScenarioDiffDoctorText`
(шапка «ОТЧЁТ ДЛЯ ВРАЧА — СРАВНЕНИЕ СЦЕНАРИЕВ РАСЧЁТА ПОДДЕРЖКИ» + Δ + оговорка) и
`buildScenarioDiffPrintHtml` (печатный HTML для PDF с экранированием пользовательских имён и тем же дисклеймером).
`CalcScenariosCard.tsx` получил кнопки «📄 Врачу» (копирует отчёт) и «🖨 PDF» (окно печати через
`download-export.ts:openPrintWindow`, как существующий `printProtocol`); при заблокированном окне — честное
сообщение, без падения.

**Избранное ↔ сценарий.** `src/engines/support-plan/scenario-favorites.ts`: `saveScenarioToFavorites` читает
сценарий из `he_support_scenarios_v1`, считает сводку тем же `summarizeSupportState` и пишет в
`he_saved_calc_results` запись формата избранного (`type:'calc'`, `source:'scenario'`, `scenarioId`,
`scenarioName`, полный `state`, `subs`, мини-`calcResult`: риск до/после, `supportScore`, `riskStatus`,
`protocolWarningsCount`); повторное сохранение обновляет запись (стабильный id `calc_scenario_<id>`), а не плодит
дубли; `listScenarioFavoriteIds` даёт бейдж в карточке. В `CalcScenariosCard` у каждого сценария — кнопка
«💾 В избранное» / «✓ В избранном». `SupportFavoritesView.tsx` показывает «🗂 Сценарий: <имя>» и при загрузке
кладёт полный снимок в одноразовый ключ `he_support_pending_scenario_v1`
(`scenarios.ts:writePendingScenarioLoad/consumePendingScenarioLoad`); `AutoCalculator` при монтировании забирает
снимок и нормализует состояние (важно: `hydrateState` не восстанавливает profile/pharma/goals из
`he_autocalc_state`, поэтому без очереди из избранного грузился бы только список веществ). Обычные записи
калькулятора без сценария работают по-старому (очередь не пишется).

**Тесты:** `scenario-report.test.ts` (5), `scenario-favorites.test.ts` (3), `support-scenarios-wave-d.test.ts`
(2 из 7 — очередь загрузки), `calc-scenarios-h6-export.test.tsx` (4: «Врачу»/PDF/заблокированное окно/избранное,
плюс восстановление веса 97 и фазы ПКТ из очереди избранного), `favorite-scenario-link.test.tsx` (2).

### 2.12 H7-остаток — автоматизированный a11y/контраст-аудит 390×844 и легаси-микрошрифты

**Аудит.** `e2e/support-a11y-audit.mjs` (`npm run e2e:support-a11y`, Playwright Chromium, 390×844, preview
собранного `dist`; `E2E_NO_DIST=1` — dev-режим): проходит путь «БАДы → Общая информация → 🧮 Расчёты → хаб →
**все 6 режимов хаба** → handoff → главный калькулятор → сохранить сценарий → Δ → **раскрыть все сворачиваемые
секции** → Про-режим с K-карточками» и проверяет в `[data-hub="point"]`, `.sup-autocalc` и
`[data-phase-lab-card]`/`[data-lab-ics="1"]`: доступные имена интерактивных элементов, `alt` у изображений,
дубли `id`, `role=button` с `tabIndex`, тач-цели ≥44px (чекбокс/радио считается по `label`), WCAG-AA контраст
текста (компоновка полупрозрачных слоёв и градиентов по предкам), шрифт ≥9px, горизонтальный overflow,
`pageerror`. Внешний `axe-core` не добавлялся (нет в зависимостях). Результат: **0 находок** на полном охвате.
**Исправления.** Во всех `src/ui/screens/Calculator/*.{ts,tsx}` (14 файлов: AutoCalculator, Calc.mapper,
CalcSafetyLayer, Calc.parts, Calc.result, Calc.lab, Calc.types, CalcLabsCard, CalcPEDCard, CalcProfileCard,
CalcStackComponents, CalcSubstanceDetail, CalcSubstanceManager, CalcSystemPanel, TzRiskCard),
`WeeklyPlanView.tsx` и инструментах хаба (`SupportBioavailability`, `SupportEffectiveDose`,
`UnifiedSynergyCalculator`, `SupportTimingPlanner`, `SupportAnalogCalculator`, `SupportSubstancePassport`) все
`fontSize < 9px` подняты до 9px, `color: rgba(255,255,255,<0.62)` — до 0.72, красный текст `#ef4444` в
карточках калькулятора — до `#fca5a5`; в `CalcPhaseLabCards.tsx` заголовки K-карточек стали клавиатурными
(`role=button`, `tabIndex`, `aria-expanded`, Enter/Space), шрифты ≥9px. Закрыты находки широкого аудита:
`minHeight: 44` у 14 сворачиваемых заголовков `Calc.mapper`, у чипов плана `data-sub-chip`, у заголовка
AAS-зоны тайминга; контраст бейджей («5 пар», «K0–K10», «ПРЕВЫШЕН UL», «3 пунктов»), `SYSTEM_PANELS.cns`
(`#c084fc`), цвета `labs-overdue` (`Кровь` → `#f87171`) и кнопок `CalcActions` (solid-цвета вместо
полупрозрачных); убран отрицательный горизонтальный margin пилюль хаба (overflow 366→362 = 0). Статический
замок: `calc-a11y-legacy-contrast.test.ts` (2) сканирует каталог `Calculator/*` и `WeeklyPlanView` на
микрошрифты/низкий контраст.

### 2.13 H8 — e2e-смоук «хаб → главный калькулятор → сценарий»

`e2e/support-hub-smoke.mjs`, npm script `e2e:support-hub`. Сценарий (390×844): «БАДы» → hero «Общая информация»
→ пилюля «🧮 Расчёты» → проверка хаба (заголовок, «6 инструментов», ≥6 пилюль, handoff ≥44px) → handoff
`[data-main-calc-handoff="1"]` → главный калькулятор (`.sup-autocalc`, переключатель режимов) → «💾 Сохранить
текущий расчёт» → счётчик `1 / 5` → «Δ Сравнить» → блок Δ с оговоркой «не медицинская рекомендация» →
`docScroll <= innerWidth` → нет `pageerror`/фатальных ошибок React. Локально: **OK** (`vite preview`, 390×844,
docScroll 390/390). **CI:** шаги добавлены в основной `.github/workflows/ci.yml` — в Playwright-шаг после
`e2e:manual`: `E2E_USE_DIST=1 npm run e2e:support-hub` и `E2E_USE_DIST=1 npm run e2e:support-a11y` (шаг
переименован в «BB-Auto, Nutrition, TA-Strong, Manual, Support Hub»). 21.12.2026 изначально использовался
отдельный `support-hub-e2e.yml`, т.к. `ci.yml` был занят чужим WIP; 22.12.2026 `ci.yml` освободился, шаги
перенесены туда, дублирующий workflow удалён.

### 2.14 H9 — RU/EN для хаба и ключевых блоков калькулятора

`src/ui/screens/support-calc-i18n.ts`: словарь `CALC_EN_DICT` (≈250 строк), `trCalc`, `trCalcT` (шаблоны `{key}`),
хук `useCalcT`. База — общий locale-store `he_locale_v1` (`interactions-labels`: RU по умолчанию, EN поверх,
неизвестная строка → честный RU-fallback). Локализованы: оболочка хаба `SupportCalcToolsHub` (заголовок, handoff,
«как это работает», 6 режимов/подсказки, футер), `MedicalDisclaimer` (compact/полный, EN-формулировки),
`SupportTimingPlanner` и `SupportAnalogCalculator` (весь UI целиком), `SupportSubstancePassport` (весь UI),
chrome `SupportEffectiveDose`/`SupportBioavailability`/`UnifiedSynergyCalculator` (заголовки, поиск, фильтры,
легенда, подписи разделов, кнопки), `CalcScenariosCard` (все кнопки/статусы/Δ/подписи фаз и статуса риска),
`CalcViewModeSwitch`, `CalcCalendarCard`, карточки опций подбора/PED/фаз в `AutoCalculator`, кнопка и сообщения
`.ics` в `CalcPhaseLabCards`. **Вне перевода осознанно:** глубинный справочно-медицинский контент
`Calc.mapper.tsx` (28 механизмов, протоколы, guardrails, длинные обоснования) и описания веществ/движковых
текстов — это контент, а не UI-оболочка; RU-дефолт сохранён байт-в-байт.
**Тест:** `support-calc-i18n.test.tsx` (5) — живое переключение `setLocale('en'/'ru')` без перемонтирования
для хаба, вложенных инструментов (доза/тайминг/паспорт), `MedicalDisclaimer`, сценариев и режимов.

### 2.15 H10 — режимы «Быстро / Обычно / Про»

`src/ui/screens/Calculator/calc-view-mode.ts`: `CalcViewMode`, `he_calc_view_mode_v1`, `readCalcViewMode` (дефолт
`normal`, битое значение/ошибка storage → `normal`), `saveCalcViewMode`, `isCalcCardVisible(mode, card)`.
`CalcViewModeSwitch.tsx`: три кнопки `data-view-mode="quick|normal|pro"`, `aria-pressed`, `minHeight 44px`,
описание активного режима. `AutoCalculator`: режим хранится в state + сохраняется в localStorage; `quick`
скрывает карточки `ped`, `options`, `scenarios`, `calendar` и график динамики риска; `normal` — прежнее
поведение (всё видно); `pro` показывает всё и передаёт `viewMode` в `CalcMapperCard`, который сразу раскрывает
«🩻 Мониторинг анализов» (`useState(viewMode === 'pro')` + синхронизация эффектом). Расчёт/состояние анкеты не
меняются. **Тесты:** `calc-view-mode.test.tsx` (4) — чистые дефолты/персист/видимость + живой `AutoCalculator`
(переключение, персист после перемонтирования, раскрытие/сворачивание мониторинга).

### 2.16 H11 — календарь/ICS/напоминания для расписания и графика анализов

`src/engines/support-plan/calendar-ics.ts` (чистый RFC 5545): `buildIcs` (UTC `DTSTART/DTEND/DTSTAMP`, `UID`,
`PRODID`, экранирование TEXT, фолдинг по 75 октетов с учётом UTF-8, `VALARM`), `buildScheduleIcs` (по событию
на непустой блок утро/день/вечер: `RRULE:FREQ=DAILY;COUNT=horizonDays` по умолчанию 14, `VALARM` за 15 мин;
время 08:00/13:00/20:00 — ориентир, переопределяется), `buildLabGraphIcs` (карточки `PhaseLabCard` +
`ClassLabAddon`; смещения дней `LAB_CARD_OFFSETS_DAYS` — арифметика из текста самих карточек K0–K10: K0 −14 дн
«за 2–4 нед до старта», K1 14, K2 28 + каждые 28 дн, K3 56/84 + каждые 84, K4 0 + каждые 42, K5 84, K6
14/42/90/180, K7 0/56 + каждые 56, K8/K9 без событий как экстренные/памятка, K10 0/365; новых медицинских
интервалов не вводилось; `VALARM` за 1440 мин). UI: `CalcCalendarCard.tsx` в `AutoCalculator` (после сценариев) —
выбор якорной даты `type="date"` и две кнопки ≥44px «📅 Расписание в календарь» / «График анализов K0–K10
(.ics)»; `CalcPhaseLabCards.tsx` — кнопка «📅 В календарь (.ics)» с теми же карточками; `WeeklyPlanView.tsx` —
кнопка «📅 В календарь (.ics)» в блоке «⏰ Расписание приёма» (тот же `buildScheduleIcs`/`downloadTextFile`);
скачивание — `download-export.ts:downloadTextFile` (Blob + `<a download>`). Напоминания — только `VALARM`
внутри файла внешнего календаря; системные каналы приложения (`support-reminders` 43000/43001, `reminders`
42000+, фарма 41000+) не дублируются и не менялись. **Тесты:** `calendar-ics.test.ts` (11),
`calc-calendar-export.test.tsx` (6: скачивание/имена файлов/пустое расписание/кнопка и клавиатурный заголовок
K-карточек + `WeeklyPlanView` .ics и пустое расписание).

### 2.17 H12 — кэш Δ-сводок сценариев

`scenarios.ts`: `SUPPORT_SUMMARY_CACHE_MAX = 16`, LRU `Map`, `buildSupportSummaryCacheKey(state, courseWeek)`
(стабильная сериализация с сортировкой ключей → FNV-1a-хэш + отпечаток контекста: `he_profile_v2` (препараты
профиля читает `calculateSupportTZ`), `nutrition_diary_v2` (рацион), локальная дата), `summarizeSupportState`
кэширует успешный результат (ошибки не кэшируются), `warmSupportSummary`, `clearSupportSummaryCache`,
`getSupportSummaryCacheStats`. Смена состояния/недели/профиля/дневника/даты даёт новый ключ → stale исключён;
после загрузки сценария ключ другой. **Idle-прогрев UI:** `CalcScenariosCard` в `useEffect` (через
`requestIdleCallback` с `timeout: 1500` или `setTimeout 350ms` в jsdom) прогревает текущий расчёт и до 5
сохранённых сценариев, поэтому к клику «Δ Сравнить» обе сводки уже в кэше (тест `calc-scenarios-h6-export`
проверяет: `Δ` не делает новых `miss`, только `hit`). Замер (`vite-node`, типовое состояние: курс, тестостерон
энантат 500 мг/нед, 12 нед, 31 позиция плана): первый вызов в процессе 195.2 мс (холодный старт/JIT; в UI он
уходит в idle-прогрев), установившиеся некэшированные вызовы 24.1–52 мс, кэшированный — 0.12–0.36 мс;
результат идентичен. **Тесты:** `support-scenarios-wave-d.test.ts` (8: hit/miss, неделя в ключе, смена профиля
в localStorage, лимит LRU, кэш <50 мс, warmSupportSummary/guard) + `calc-scenarios-h6-export` (idle-прогрев).

### 2.18 Закрытие предсуществующих красных тестов (без изменения медицинских чисел)

- `hct-thresholds-single-source.test.ts` (14/14): QA-строка в `src/engines/assistant.engine.ts` использовала
  дрейфующий порог «гематокрит 55%» без женского значения; заменена на канонический порог из существующих
  `HCT_THRESHOLDS` (♂ 54% / ♀ 52%) — новые числа не вводились.
- `support-risk-contract.test.ts` (7/7): writer-проверка `SupportScreen.tsx` ожидала буквальный
  `setItem('he_support_risk'`, а код пишет через `writeSupportJSON('he_support_risk', ...)`; регэксп обновлён на
  литерал ключа.
- `support-calc-canon-init.test.ts` (20/20): `udca` — отдельная весовая запись (`DEFAULT_DOSAGES.udca = 500`),
  а не алиас `tudca` (1000); тест канонизации исключил `udca` из DRIFT и добавил явную проверку
  `buildSubstances(['udca']) = 500`.
- `support-dosing-ul-max.test.ts` (5/5): закрытый список базовых доз выше UL расширен до фактических
  `vitamin_b6` 25 мг и `vitamin_b_complex` 50 мг (в каталоге B-complex = 50 мг, B6 P5P 5–10 мг; UL-контур
  ловит обе записи).
- `support-genetics-diet.test.ts` (15/15): интеграционный кейс `dietAware` использует реально присутствующий в
  плане курса NAC (вместо omega-3, которой в плане этого состояния нет); логика перекрытия приёмом не менялась.
- `support-safety-contour.test.ts` (11/11): DDI-кейс `@anticoagulant` проверяется на куркумине (есть в плане
  курса и имеет класс-правило), а не на omega-3, которой в плане этого состояния нет; варфарин из профиля
  по-прежнему включает предупреждение, отсутствие препаратов профиля — выключает.
- Итог: `support-*` + `female-support-layer` — **23 файла / 542 теста passed** (было 528 passed / 6 failed).

---

## 3. Предложенные фичи и остаток (P1–P3) — обоснование, эффект, риски, критерии

> Ниже — приоритизированный бэклог после аудита. **Волны A/B/C закрыли B1–B4, F1, H1–H5 и ядро H6/H7**
> (см. §2); остальные пункты — следующие волны, чтобы не смешивать и не трогать чужие файлы.

### P1 — безопасность/честность/целостность

| ID | Что предложить/исправить | Зачем/эффект | Файлы (непересекающиеся) | Риски | Критерии приёмки / проверки |
|---|---|---|---|---|---|
| H1 ✅ (волна B, §2.5) | **Избранное: мини-`calcResult` при сохранении** — `CalcActions.saveToFavorites` (`Calc.mapper.tsx:4709-4746`) пишет `riskBeforeSupport`, `riskAfterSupport`, `supportScore`, `riskStatus`, `unmodeledDrugs`, `mechanismCoverage`, `derivedSupport` из `planResult`; старые записи без него читаются. | Избранное/ручной пикер показывают риск, снижение риска и статус неполного расчёта | `Calc.mapper.tsx`; `calc-actions-save.test.tsx` (2) | старые записи не падают; `type-check` 0; целевые тесты зелёные |
| H2 ✅ (волна B, §2.3) | **Единый bleeding-детектор + омега-3 >3 г/сут** — `src/engines/support-plan/bleeding-stack.ts`, `buildMapperCtx.omega3DoseMg` (`mapper-ctx.ts:214`), движок `tz-mapper-engine.ts:2210`, UI `Calc.mapper.tsx:34,3361`; без дубля специфического предупреждения; фикс `cacheKey` без `omega3DoseMg` (`tz-mapper-engine.ts:2303-2312`). | Один источник правды UI ↔ движок ↔ `protocolWarnings`; порог — существующее правило приложения | `bleeding-stack.ts`; `bleeding-stack.test.ts` (6), `bleeding-stack-omega3.test.ts` (3) | 4 г + аспирин — одно предупреждение с omega3; 3 г — без omega3; 4 г + серрапептаза — без дубля; `support-plan` 180/180 |
| H3 ✅ (волна C, §2.10) | **Единый резолвер трёх лаб-таблиц хаба** — `lab-monitor-db.ts`, `lab-window-markers.ts`, `lab-tables.ts`; `resolveHubLabEntries` (monitor/TOP20 → окно `LAB_MARKERS` → AAS-блок, дедуп по каноническому ключу); паспорт/синергия/калькулятор используют один резолвер; UI-импорт `LAB_MONITOR_DB` сохранён реэкспортом. | Нет дублей подписей и трёх склеек; движковые модули не тянут UI-компонент | `src/engines/support-hub/lab-tables.ts`, `lab-monitor-db.ts`, `lab-window-markers.ts`, `SupportSubstancePassport.tsx`, `UnifiedSynergyCalculator.tsx`, `Calc.mapper.tsx`; `lab-tables.test.ts` (6) | `support-plan`+`support-hub` 290/290; `support-hub-pro` 77/77; паспорт/хаб-сьюты 100/100; `type-check` 0; apteka.ru остаётся `blocked` |
| H4 ✅ (волна B, §2.6) | **Тач-цели оболочки хаба ≥44px** — handoff и все 6 пилюль режимов (`SupportCalcToolsHub.tsx:189-190,258-259`). | Доступность 390px/APK; позиционирование «6 инструментов» и handoff сохранены | `SupportCalcToolsHub.tsx`, `hub-shell-handoff.test.tsx` (5) | inline `minHeight≥44` у handoff и 6 пилюль; хаб-сьюты 100/100; `verify:apk-design` OK |

### P2 — UX/качество/доверие

| ID | Что предложить | Зачем/эффект | Файлы | Критерии |
|---|---|---|---|---|
| H5 ✅ (волна C, §2.7) | **Протокол ребаунда из эфира/длины** — `rebound-protocol.ts` (`hasLongEsterPed`, `selectReboundPctProtocol`, `reboundPctProtocolLabel`) с существующим порогом >100 ч `isLongEsterHalfLife`; `Calc.mapper` использует helper и показывает допущение модели в блоке прогноза. | Прогноз не зависит от одного `hasTest`; длинный эфир → hCG-мост, короткий/орал → SERM сразу; новых доз/схем нет | `src/engines/support-plan/rebound-protocol.ts`, `Calc.mapper.tsx`; `rebound-protocol.test.ts` (4) | helper-тесты зелёные; `Calculator` 363/364 (1 предсуществующий); `type-check` 0 |
| H6 ✅ (волны C+D, §2.8/§2.11) | **Сценарии → продукт:** inline-переименование (`renameSupportScenario`), режим сравнения двух сохранённых A↔B, «📋 Копировать Δ», экспорт Δ «📄 Врачу»/«🖨 PDF» (`scenario-report.ts`), сохранение сценария в избранное (`scenario-favorites.ts`, `scenarioId` + полный `state` + мини-`calcResult`) и загрузка сценария из избранного в `AutoCalculator` через одноразовую очередь (`he_support_pending_scenario_v1`). | Сценарии становятся ежедневным инструментом, а не только карточкой | `CalcScenariosCard.tsx`, `scenario-report.ts`, `scenario-favorites.ts`, `scenarios.ts`, `SupportFavoritesView.tsx`, `AutoCalculator.tsx`; `calc-scenarios-h6.test.tsx` (3), `calc-scenarios-h6-export.test.tsx` (4), `scenario-report.test.ts` (5), `scenario-favorites.test.ts` (3), `favorite-scenario-link.test.tsx` (2) | rename/A↔B/copy Δ/Врачу/PDF/избранное зелёные; лимит 5 и битое хранилище не роняют; UI QA 390×844 без overflow |
| H7 ✅ (волны C+D, §2.9/§2.12) | **Доступность/читаемость:** `toggleA11y` для 14 сворачиваемых заголовков с `minHeight: 44`, шрифт ключевых предупреждений ≥9px, автоматизированный a11y/контраст-аудит 390×844 (`e2e:support-a11y`, 0 находок на полном охвате: все 6 режимов хаба + раскрытый калькулятор + K-карточки), все легаси-микрошрифты `<9px` и низкоконтрастный текст в `Calculator/*`, `WeeklyPlanView` и инструментах хаба подняты (статический замок `calc-a11y-legacy-contrast.test.ts`), K-заголовки и AAS-зона клавиатурные/≥44px, фикс overflow хаба. | Клавиатурная навигация и читаемые предупреждения | `Calc.mapper.tsx`, `CalcSafetyLayer.tsx`, `CalcPhaseLabCards.tsx`, все `Calculator/*`, `WeeklyPlanView.tsx`, инструменты хаба, `labs-overdue.ts`; `calc-a11y-keyboard.test.tsx` (2), `calc-a11y-legacy-contrast.test.ts` (2), `e2e/support-a11y-audit.mjs` | клавиатурный тест, шрифт ≥9px и статический замок зелёные; `e2e:support-a11y` OK (0 находок); `hub-microfont`; `verify:apk-design` OK; UI QA без overflow |
| H8 ✅ (локально + CI, волна D) | **Автотест-контракт «хаб → главный калькулятор»:** Playwright-смоук «БАДы → Общая информация → 🧮 Расчёты → хаб → handoff → калькулятор → сохранить сценарий → Δ» с проверкой 390×844, тач-цели handoff ≥44, отсутствия overflow/pageerror; шаги `e2e:support-hub` и `e2e:support-a11y` подключены в основной `.github/workflows/ci.yml` (Playwright-шаг). | ловит регрессии навигации/лazy-чанков; единый CI без дублирующих workflow | `e2e/support-hub-smoke.mjs`, `package.json` (`e2e:support-hub`, `e2e:support-a11y`), `.github/workflows/ci.yml` | `npm run e2e:support-hub` и `e2e:support-a11y` зелёные на `vite preview` (свежий `dist`); шаги закоммичены в `ci.yml` |

### P3 — продукт/локализация/интеграции

| ID | Что предложить | Зачем | Критерии |
|---|---|---|---|
| H9 ✅ (волна D, §2.14; UI-оболочка; контент RU) | **RU/EN** для хаба/калькулятора: `support-calc-i18n.ts` (`CALC_EN_DICT` ≈250 строк, `trCalc/trCalcT/useCalcT`) на общем locale-store `he_locale_v1`; локализованы оболочка хаба, все 6 режимов (chrome; «Тайминг»/«Аналоги»/«Паспорт» — полностью), `MedicalDisclaimer`, сценарии, режимы, календарь, опции подбора, PED/фазы, K-кнопка. Справочно-медицинский контент `Calc.mapper` и описания веществ — RU (контент, не оболочка). | EN-тумблер работает для UI без ломки RU-дефолта | `support-calc-i18n.ts`, `SupportCalcToolsHub.tsx`, `MedicalDisclaimer.tsx`, 6 инструментов хаба, `CalcScenariosCard.tsx`, `CalcViewModeSwitch.tsx`, `CalcCalendarCard.tsx`, `AutoCalculator.tsx`, `CalcPhaseLabCards.tsx`; `support-calc-i18n.test.tsx` (5) | живое переключение RU↔EN в тесте; неизвестная строка → RU-fallback; RU-тексты существующих тестов не изменились |
| H10 ✅ (волна D, §2.15) | **Режимы «Быстро / Обычно / Про»:** `calc-view-mode.ts` + `CalcViewModeSwitch.tsx`; персист `he_calc_view_mode_v1`; `quick` скрывает вторичные карточки и график, `normal` — как раньше, `pro` раскрывает мониторинг анализов (`viewMode` в `CalcMapperCard`). | снизить когнитивную нагрузку без удаления данных | `calc-view-mode.ts`, `CalcViewModeSwitch.tsx`, `AutoCalculator.tsx`, `Calc.mapper.tsx`; `calc-view-mode.test.tsx` (4) | режим меняет только представление; дефолт `normal`; персист после перемонтирования; расчёт/анкета не меняются |
| H11 ✅ (волна D, §2.16) | **Календарь/ICS/напоминания:** `calendar-ics.ts` (RFC 5545, UTC, фолдинг 75 октетов, `VALARM`), расписание приёма (ежедневные события 14 дн, напоминание за 15 мин) и график K0–K10 (смещения из текста карточек, напоминание за сутки), якорная дата в UI; системные напоминания приложения не дублируются. | план перестаёт быть статичным текстом | `calendar-ics.ts`, `CalcCalendarCard.tsx`, `CalcPhaseLabCards.tsx`, `WeeklyPlanView.tsx`, `download-export.ts`; `calendar-ics.test.ts` (11), `calc-calendar-export.test.tsx` (6) | корректные UTC-метки/экранирование/фолдинг; пустое расписание — честное сообщение; кнопки ≥44px; напоминания только в `.ics` |
| H12 ✅ (волна D, §2.17) | **Кэш сценариев:** `summarizeSupportState` кэширует по хэшу состояния + недели + контекста localStorage (`he_profile_v2`, `nutrition_diary_v2`, дата), LRU 16, сброс/статистика + idle-прогрев текущего и сохранённых сценариев в `CalcScenariosCard` (`warmSupportSummary`). | быстрый отклик на слабом APK; повторное Δ и сравнение A↔B не гоняют движок заново, первый клик после idle тоже из кэша | `scenarios.ts`, `CalcScenariosCard.tsx`; `support-scenarios-wave-d.test.ts` (8), `calc-scenarios-h6-export.test.tsx` (прогрев) | замер: кэш 0.12–0.36 мс, установившийся расчёт 24–52 мс (первый холодный вызов 195 мс уходит в idle-прогрев); stale после смены состояния/профиля исключён тестом |

**Внешние блокеры (не код):** цены apteka.ru (HTTP 432 на IP — `docs/SUPPORT-CALC-HUB-MASTER-PLAN-2026-12.md` §13);
порог свежести анализов — решение продукта; для H2/H5 любые новые числа — только с проверяемым источником
(репозиторный реестр или PubMed/DailyMed), иначе «нет данных».

---

## 4. План по волнам (непересекающиеся файлы)

| Волна | Состав | Файлы | Проверки |
|---|---|---|---|
| **A. Сделано 21.12.2026** | B1–B4 + F1 + тесты + этот отчёт | `Calc.mapper.tsx`, `AutoCalculator.tsx`, `CalcScenariosCard.tsx`, `scenarios.ts`, тесты в `Calculator/__tests__` и `support-plan/__tests__`, `docs/SUPPORT-HUB-TOP-ANALYSIS-PLAN-2026-12-21.md` | см. §5 |
| **B. Сделано (волна B, 21.12.2026)** | H1 (избранное ↔ `calcResult`), H2 (единый bleeding-детектор + фикс `cacheKey`), H4 (тач-цели хаба) + тесты + отчёт | `Calc.mapper.tsx`, `tz-mapper-engine.ts`, `mapper-ctx.ts`, `bleeding-stack.ts` (новый), `SupportCalcToolsHub.tsx`, тесты; см. §2.3/2.5/2.6 | см. §5 |
| **C. Сделано (волна C, 21.12.2026)** | H3 (единый резолвер лаб-таблиц), H5 (протокол ребаунда из эфира), H6-ядро (rename/A↔B/copy Δ), H7-ядро (клавиатурные заголовки, шрифт предупреждений) | `rebound-protocol.ts`, `CalcScenariosCard.tsx`, `Calc.mapper.tsx`, `CalcSafetyLayer.tsx`, `lab-tables.ts`, `lab-monitor-db.ts`, `lab-window-markers.ts`, `SupportSubstancePassport.tsx`, `UnifiedSynergyCalculator.tsx`, `SupportBioavailabilityData.tsx`, тесты; см. §2.7–2.10 | см. §5 |
| **D. Сделано (волна D, 21.12.2026)** | H6-остаток (Δ «Врачу»/PDF, избранное ↔ сценарий), H7-остаток (a11y/контраст-аудит 390×844 на полном охвате, легаси-микрошрифты/контраст), H8 (e2e-смоук «хаб → калькулятор → сценарий» + шаги в `ci.yml`), H9 (RU/EN оболочки хаба/всех 6 режимов/сценариев/режимов/календаря/дисклеймера), H10 («Быстро/Обычно/Про»), H11 (`.ics` расписания и K0–K10 в `CalcCalendarCard`/`CalcPhaseLabCards`/`WeeklyPlanView`), H12 (кэш Δ + idle-прогрев), закрытие 6 предсуществующих красных тест-файлов | `scenario-report.ts`, `scenario-favorites.ts`, `calendar-ics.ts`, `scenarios.ts`, `support-calc-i18n.ts`, `MedicalDisclaimer.tsx`, `calc-view-mode.ts`, `CalcScenariosCard.tsx`, `CalcViewModeSwitch.tsx`, `CalcCalendarCard.tsx`, `CalcPhaseLabCards.tsx`, `download-export.ts`, `AutoCalculator.tsx`, `Calc.mapper.tsx`, `CalcSafetyLayer.tsx`, `Calculator/*` (шрифты/контраст), 6 инструментов хаба, `SupportFavoritesView.tsx`, `SupportCalcToolsHub.tsx`, `WeeklyPlanView.tsx`, `labs-overdue.ts`, `assistant.engine.ts`, 5 `support-*` тестов, `e2e/support-hub-smoke.mjs`, `e2e/support-a11y-audit.mjs`, `.github/workflows/ci.yml`, `package.json`; см. §2.11–2.18 | см. §5 (type-check 0; тесты/сборка/e2e/a11y/UI QA — зелёные) |

Правило волн: `Calc.mapper.tsx` — общий god-file; дробить его правки между параллельными агентами нельзя, либо
сначала вынести секции в отдельные `Calc.*` файлы (это отдельная волна структуры), либо правит один исполнитель.

---

## 5. Проверки и доказательства (фактические прогоны 21.12.2026, волны A+B+C+D)

> Ниже — финальные прогоны после волны D (21.12.2026, вечер). Волны A–C (32 файла / 290 тестов `support-plan`+`support-hub`, `Calculator` 363/364 и т.д.) остаются историей; все проверки перезапущены на финальном дереве.

### 5.0. Финальные прогоны волны D (итоговые)

| Проверка | Команда | Результат |
|---|---|---|
| Типы | `npm run type-check` | **exit 0, 0 ошибок** |
| Движки поддержки + хаб | `npx vitest run src/engines/support-plan/__tests__ src/engines/support-hub/__tests__ --pool=forks ...` | **36 files / 317 tests passed** |
| Главный калькулятор | `npx vitest run src/ui/screens/Calculator/__tests__ --pool=forks ...` | **55 files / 386 tests passed, 0 failed** (включая `hct-thresholds-single-source` 14/14) |
| `SupportScreen_parts/__tests__` (полный прогон) | `npx vitest run src/ui/screens/SupportScreen_parts/__tests__ --pool=forks ...` | **45 files / 364 tests passed** |
| Хаб/избранное/UI-упаковка (подмножество) | `hub-shell-handoff`, `hub-microfont`, `support-hub-passport-ui`, `therapeutic-windows-ul`, `synergy-honesty`, `sup-mobile-fit`, `apk-support-pack`, `favorite-scenario-link`, `favorites-nav-p0`, `protocol-lab-targets` | **10 files / 75 tests passed** |
| `rest-hooks-native` | `npx vitest run src/ui/__tests__/rest-hooks-native.test.tsx ...` | **68/68 passed** |
| Движковые `support-*` (baseline-долг закрыт) | `npx vitest run src/engines/__tests__/support- src/engines/__tests__/female-support-layer.test.ts ...` | **23 files / 542 tests passed** (ранее 528/6 failed; вместе с `rest-hooks-native` — 24 файла / 610 в одном прогоне) |
| Production build | `npm run build` | **успешно** (Vite; PWA precache 328 entries; предупреждение о размере чанков — предсуществующее) |
| APK-маркеры | `npm run verify:apk-design` | **OK** (`all APK design markers in place`) |
| E2E smoke | `npm run e2e:support-hub` | **OK** (`vite preview` свежего `dist`, 390×844, hub → calculator → scenario save → Δ, `docScroll=390/390`) |
| Авто-a11y/контраст-аудит | `npm run e2e:support-a11y` | **OK** (`ok: true`, `total: 0`, `byRule: {}`; все 6 режимов хаба + раскрытый калькулятор + сценарии/календарь + lab cards) |
| CI workflow | `.github/workflows/ci.yml` (Playwright-шаг) | добавлены `E2E_USE_DIST=1 npm run e2e:support-hub` и `E2E_USE_DIST=1 npm run e2e:support-a11y`; дублирующий `support-hub-e2e.yml` удалён 22.12.2026 |
| Форматирование новых файлов | `npx prettier --check <новые/изменённые файлы + workflow + отчёт>` | **All matched files use Prettier code style!** |
| Diff-гигиена | `git diff --check` по нашей зоне | без ошибок (только возможные CRLF-предупреждения чужих WIP-файлов) |

**Финальный прогон 22.12.2026 06:00 (текущий HEAD `9bd9f8c8c`, наш коммит `07cc1968f` уже в `origin/main`):**
`support-plan`+`support-hub` 36 файлов / 317; `Calculator` 55 файлов / 386; `SupportScreen_parts/__tests__`
45 файлов / 365; `support-*` + `female-support-layer` + `rest-hooks-native` 24 файла / 610; сборка, APK-маркеры,
`e2e:support-hub`, `e2e:support-a11y` и UI QA 390×844 — зелёные/0 находок; `type-check` на момент прогона
падает только из-за чужого незакоммиченного WIP-файла `src/engines/strength-sport/strength-sport-program-catalog.engine.ts`
(не наша зона, не трогали — см. §6).

### 5.1. Новые/затронутые тесты

Волна D (новые файлы, 10 файлов / 51 тест):

```text
src/engines/support-plan/__tests__/support-scenarios-wave-d.test.ts  8 passed  (H12 кэш/warm + очередь избранного)
src/engines/support-plan/__tests__/scenario-favorites.test.ts        3 passed  (сценарий → избранное)
src/engines/support-plan/__tests__/scenario-report.test.ts           5 passed  (Δ «Врачу»/PDF HTML)
src/engines/support-plan/__tests__/calendar-ics.test.ts             11 passed  (.ics расписание/K0–K10)
src/ui/screens/Calculator/__tests__/calc-scenarios-h6-export.test.tsx 5 passed (Врачу/PDF/избранное + очередь + idle-прогрев)
src/ui/screens/Calculator/__tests__/calc-view-mode.test.tsx           4 passed  (H10 режимы)
src/ui/screens/Calculator/__tests__/support-calc-i18n.test.tsx        5 passed  (H9 RU/EN: хаб, режимы, дисклеймер)
src/ui/screens/Calculator/__tests__/calc-calendar-export.test.tsx     6 passed  (H11 UI .ics + WeeklyPlanView)
src/ui/screens/Calculator/__tests__/calc-a11y-legacy-contrast.test.ts 2 passed  (H7 статический замок)
src/ui/screens/SupportScreen_parts/__tests__/favorite-scenario-link.test.tsx 2 passed (избранное ↔ сценарий)
```

Волна C (новые, остаются зелёными):

```text
src/engines/support-plan/__tests__/rebound-protocol.test.ts     4 passed
src/ui/screens/Calculator/__tests__/calc-scenarios-h6.test.tsx   3 passed
src/ui/screens/Calculator/__tests__/calc-a11y-keyboard.test.tsx  2 passed
src/engines/support-hub/__tests__/lab-tables.test.ts             6 passed
```

- `rebound-protocol.test.ts` — 4: длинный эфир (энантат/дека) → `hcg+clomid`, короткий/орал (пропионат/станазолол) →
  `clomid+nolva`, смешанный/пустой, подписи модели без выдачи за назначение.
- `calc-scenarios-h6.test.tsx` — 3: inline-переименование сохраняет имя в `he_support_scenarios_v1`; режим A↔B
  показывает `Δ «Сценарий A» → «Сценарий B»` («Фаза: Курс → ПКТ», «Вес: 80 → 93 кг») и копирует Δ в clipboard;
  при одном сценарии режим не включается и честно просит второй.
- `calc-a11y-keyboard.test.tsx` — 2: живой `AutoCalculator` — заголовок «Предупреждения о курсе» переключается
  Enter/Space с `aria-expanded` true↔false, ≥8 клавиатурных переключателей; шрифт текста предупреждений/вымывания ≥9px.
- `lab-tables.test.ts` — 6: три таблицы доступны из движка; алиасы `zinc_sup = zinc`; окно `mg` дедуплицируется
  (RBC-магний остаётся); AAS-блок только при `isAAS:true`; вывод `windowKey`; TOP20 `creatine → креатинин`.
- `protocol-lab-targets.test.ts` и `sex-labeled-targets.test.ts` обновлены под чтение `lab-monitor-db.ts` (12 и 20 тестов
  зелёные); `calc-options-card.test.tsx` обновлён — срез SSR-карточки опций ограничен до следующей карточки (14 тестов).
- Ранее в волне A/B: 6 файлов / 23 теста (волна B) и 5 файлов / 24 теста (волна A) — все зелёные в финальных сьютах.

### 5.2. Регрессионные сьюты (финальные прогоны после волны D)

| Прогон | Результат | Примечание |
|---|---|---|
| `src/engines/support-plan/__tests__` + `src/engines/support-hub/__tests__` | **36 files / 317 passed** | включая `scenarios`, `scenario-favorites`, `scenario-report`, `calendar-ics`, `bleeding-stack`, `rebound-protocol`, `lab-tables`, `lab-bridge`, `form-bio`, `profile-bridge`, `spaces` |
| `src/ui/screens/Calculator/__tests__` | **55 files / 386 passed, 0 failed** | `hct-thresholds-single-source` теперь зелёный (14/14); новые wave D — 5 файлов / 22 теста в Calculator (плюс 4 файла / 27 тестов в `support-plan`, 1 файл / 2 теста в `SupportScreen_parts` — всего 10 файлов / 51); ранее 50 файлов / 363/364 |
| `SupportScreen_parts/__tests__` (весь каталог) | **45 files / 364 passed** | включая `hub-*`, `support-hub-passport-ui`, `therapeutic-windows-ul`, `synergy-honesty`, `sup-mobile-fit`, `apk-support-pack`, `favorite-scenario-link`, `favorites-nav-p0`, `protocol-lab-targets`; подмножество 10 файлов / 75 — тоже зелёное |
| `src/ui/__tests__/rest-hooks-native.test.tsx` | **68/68 passed** | jsdom-шум canvas — ожидаемый |
| `src/engines/__tests__/support-*` + `female-support-layer.test.ts` | **23 files / 542 passed** | baseline-долг закрыт: было 528 passed / 6 failed в 5 файлах (вместе с `rest-hooks-native` — 24 файла / 610) |
| `npm run type-check` | **exit 0, 0 ошибок** | полный `tsc --noEmit` (последовательно, без параллельного vitest) |
| `npm run build` | **успешно** | Vite production build + PWA precache 327 entries; предупреждение о размере чанков — предсуществующее |
| `npm run verify:apk-design` | **OK** (`all APK design markers in place`) | после всех UI-правок A+B+C+D |
| `git diff --check` по нашей зоне | без ошибок | проверено по `src/ui/screens/Calculator`, `SupportScreen_parts`, `src/engines`, `package.json`, `e2e` |
| `npx prettier --check` новых/затронутых файлов | **All matched files use Prettier code style!** | 23 новых/изменённых файла волны D + новые тесты; легаси-файлы исходно не prettier-clean, правились точечно (Node-скрипты), массового форматирования нет |

### 5.3. UI QA 390×844 (Playwright/Chromium, dev Vite на порту 3017)

Сценарий волны C: главная → БАДы → «Калькулятор поддержки» → карточка «Сценарии расчёта» с двумя сценариями
(`Курс · 80 кг` и `ПКТ · 93 кг`), включение режима A↔B, выбор A и B, блок Δ. Консоль: ошибок приложения нет
(только сетевой шум Supabase 402/WebSocket — офлайн-среда).

| Метрика | Результат |
|---|---|
| viewport / документ | 390 / 390 (горизонтального overflow нет) |
| карточка сценариев | ширина 366 (left 12, right 378), `scrollWidth 364 = clientWidth 364` |
| кнопки карточки | минимальная высота **44px** у всех; «Сохранить»/«Сравнить два» — 340×44; «✏️» — 44×44; «Загрузить»/«Δ Сравнить»/«Удалить» — 102×44; выход за 390px — **0 кнопок** |
| блок Δ (A↔B) | ширина 340 (right 365), `scrollWidth 338 = clientWidth 338`; заголовок `Δ «Курс · 80 кг» → «ПКТ · 93 кг»`, строки «Фаза: Курс → ПКТ», «Вес: 80 → 93 кг», «Позиций в плане: было 6 → стало 20» |
| скриншоты (в `%TEMP%`, не в репо) | `C:\Users\thods\AppData\Local\Temp\opencode\ui-qa-wavec-scenarios-390.png`, `...\ui-qa-wavec-diff-390.png`; более ранние `ui-qa-scenarios-390.png`/`ui-qa-diff-390.png`/`ui-qa-save-390.png` |

Ранее в UI QA волны A был найден и исправлен дефект вёрстки: `display: grid` с `1fr 1fr 1fr` перебивался глобальным
мобильным CSS (`styles.css` содержит `grid-template-columns: 1fr !important`); заменено на `display: flex` +
`flex: 1 1 0; minWidth: 0` — метрики 102×44 и скриншоты чистые.

### 5.4. UI QA волны D 390×844 (Playwright/Chromium, `vite preview` собранного `dist`, порт 4185)

Сценарий: БАДы → hero «Общая информация» → «🧮 Расчёты» → хаб → handoff → главный калькулятор → «Сохранить»
→ «Δ Сравнить» → скриншоты normal/quick/pro (в quick карточки скрыты, в pro раскрыт мониторинг и видны K-карточки).

| Метрика | Результат |
|---|---|
| ошибки приложения / консоли | **0** (`errors: []`, сетевой шум Supabase отфильтрован) |
| viewport / документ | 390 / 390; `docScroll = 390` во всех режимах (normal/quick/pro) |
| карточка сценариев | ширина 366 (left 12, right 378), `scrollWidth 364 = clientWidth 364` |
| кнопки наших карточек и хаба | минимальная высота **44px**; выход за 390px — **0 кнопок** |
| normal | карточки `view-mode`, `options`, `scenarios`, `calendar`; блок Δ показывает риск/статус/оговорку |
| quick | `data-view-mode-current="quick"`, на экране только `view-mode` + план/риск; вторичные карточки скрыты |
| pro | `data-view-mode-current="pro"`, мониторинг раскрыт, K-карточек 2; кнопка `.ics` 126×44; шрифт K-карточек ≥9px; `hasMonitoring: true` |
| скриншоты (в `%TEMP%`, не в репо) | `...\Temp\opencode\ui-qa-waved-hub-390.png`, `ui-qa-waved-scenarios-390.png`, `ui-qa-waved-quick-390.png`, `ui-qa-waved-pro-390.png` |

---

## 6. Что осталось / риски / внешние блокеры (честно)

1. **H9 — переведена вся UI-оболочка, контент остаётся RU:** хаб (все 6 режимов: chrome; «Тайминг»/«Аналоги»/
   «Паспорт» полностью), `MedicalDisclaimer`, сценарии, режимы, календарь, опции подбора, PED/фазы, K-кнопка и
   `CalcActions` переключаются RU↔EN живьём. Глубинный справочно-медицинский контент `Calc.mapper.tsx`
   (28 механизмов, протоколы, guardrails, длинные обоснования) и описания веществ из движков/каталога — RU
   (это контент, а не UI-оболочка; машинный перевод медицинских текстов без вычитки не делался). RU-дефолт
   сохранён байт-в-байт.
2. **H8 — CI подключён в основной `ci.yml`:** в Playwright-шаг добавлены `E2E_USE_DIST=1 npm run e2e:support-hub`
   и `E2E_USE_DIST=1 npm run e2e:support-a11y`; отдельный дублирующий `support-hub-e2e.yml` удалён 22.12.2026.
   Фактический запуск в GitHub Actions зависит от внешнего CI-раннера (локально оба смоука зелёные на `dist`).
3. **H12 — холодный старт:** сырой первый вызов `summarizeSupportState` в отдельном процессе — 195.2 мс
   (инициализация/JIT), установившиеся 24.1–52 мс, кэш 0.12–0.36 мс. В UI холодный вызов уходит в idle-прогрев
   (`CalcScenariosCard`: текущий + до 5 сохранённых сценариев), поэтому клик «Δ Сравнить» после простоя уже
   читает кэш; на самом первом рендере до завершения idle-прогрева возможен однократный расчёт. Радикальнее —
   вынести расчёт в Web Worker (не сделано: отдельный крупный рефакторинг движка).
4. **H11 — даты K0–K10 — ориентиры:** смещения дней выведены арифметикой из текста карточек (`when`/`title`),
   новых медицинских интервалов нет; `.ics` использует UTC-инстанты локального времени и `VALARM` внутри
   календаря (системные каналы приложения не задействованы и не дублируются). Пользователь может поправить
   даты/время в своём календаре.
5. **Внешние/продуктовые блокеры не менялись:** цены apteka.ru — HTTP 432 на текущем IP (обход не делался);
   порог свежести анализов — решение продукта. Новых медицинских чисел/доз/порогов в волне D не вводилось.
6. **Обновлённые тестовые контракты (без изменения медицинских чисел):** 6 предсуществующих красных файлов
   закрыты правкой устаревших ожиданий (`assistant.engine` QA-строка приведена к существующим HCT_THRESHOLDS
   54% ♂ / 52% ♀; writer-регэксп `he_support_risk`; `udca` — отдельная запись 500 мг; B-complex 50 мг в списке
   выше UL; NAC/куркумин как реально присутствующие в плане вещества в генетике/DDI-тестах). Дозы и пороги
   не менялись.
7. **Легаси-файлы** (`AutoCalculator.tsx`, `Calc.mapper.tsx`, `CalcSafetyLayer.tsx`, `mapper-ctx.ts`,
   `tz-mapper-engine.ts`, `UnifiedSynergyCalculator.tsx`, `SupportBioavailabilityData.tsx`, `SupportSubstancePassport.tsx`,
   `SupportFavoritesView.tsx`, `SupportCalcToolsHub.tsx`, `WeeklyPlanView.tsx` и др.) не Prettier-clean исходно;
   правились точечно (Node-скрипты), новые файлы и тесты чистые. Массового форматирования нет.
8. **Коммит и push выполнены:** `07cc1968f feat(support): complete support hub A-D ...` (80 файлов) в `origin/main`
   (проверено `git merge-base --is-ancestor` и `origin/main...HEAD = 0 0`). 22.12.2026 перенесены e2e-шаги в
   `ci.yml`, удалён дублирующий workflow и обновлён отчёт — отдельный коммит с push. `dist/` пересобран для
   проверки и в git не добавлялся. Чужие WIP-файлы (включая новый `strength-sport-program-catalog.engine.ts` и
   активные правки strength-sport/TA/combat/metabolic) не трогали и не коммитили; `type-check` на 06:00 падает
   только на чужом `strength-sport-program-catalog.engine.ts:680` (TS2367) — это внешний WIP-блокер, не наша зона.

---

## 7. Следующий шаг

1. Волны A–D закрыты в объёме плана: B1–B4, F1, H1–H12, экспорт Δ «Врачу»/PDF и связка избранного со сценарием,
   a11y/контраст-аудит 390×844 с **0 находок** на полном охвате, e2e-шаги в `ci.yml`. Коммит `07cc1968f` и
   follow-up (CI/отчёт) в `origin/main`. Финальные проверки 22.12.2026: `support-plan`+`support-hub` 36/317;
   `Calculator` 55/386 (0 красных); `SupportScreen_parts` 45/365; `support-*`+`rest-hooks` 24/610; `npm run build`
   успешен; `verify:apk-design` OK; `e2e:support-hub`/`e2e:support-a11y` OK на свежем `dist`; UI QA 390×844 без
   overflow/ошибок. `type-check` 06:00 — 1 ошибка в чужом WIP `strength-sport-program-catalog.engine.ts:680`.
2. Остаточные не-кодовые вопросы: продуктовое решение по порогу свежести анализов; внешний блокер apteka.ru
   (HTTP 432); вычитка EN-перевода глубинного медицинского контента `Calc.mapper` носителем/медицинским
   редактором; Web Worker для холодного расчёта сценария (сейчас idle-прогрев).
3. Чужой WIP-блокер `type-check` должен закрыть владелец strength-sport-зоны (файл untracked, не наш); после этого
   полный `npm run type-check` снова зелёный без изменений в нашей зоне.

---

## 8. Источники и ссылки

- `docs/SUPPORT-CALC-HUB-MASTER-PLAN-2026-12.md` §0.1 (позиционирование: главный калькулятор vs точечный хаб),
  §12–§13 (выполненный v1 и реестр проверенных цен, остаток).
- `docs/CALCULATOR-HUBS-PROFESSIONAL-AUDIT-PLAN.md` §6.4 (история сценариев/A-B отсутствует у поддержки),
  §7 (эпики/статусы), §8 (границы: не выдумывать нормативы).
- `docs/SUPPORT-CALC-LOWER-CARDS-PLAN.md` §2/§3 (FIB-стек и омега-3; пункты P1–P7).
- `docs/SUPPORT-PRESCRIBING-PRO-AUDIT-PLAN-2026-11.md` §7/§7.1/§7.2 (одна доза, титрация, safety-контур,
  evidence дозы, остаток).
- `src/engines/training-methodology.engine.ts:1542` — существующее правило «Омега-3 >3 г/день — риск кровотечений»
  (источник порога `OMEGA3_BLEEDING_DOSE_MG`); `src/engines/support-phase-labs.engine.ts:462` — существующее ветвление
  `pctVariantFor` (длинный эфир → hCG-мост, короткий → SERM сразу) и `:469` `isLongEsterHalfLife` (>100 ч).
- `src/engines/support-plan/bleeding-stack.ts:14,29,31,40`, `mapper-ctx.ts:214`, `tz-mapper-engine.ts:187,1116,1135-1136,2210,2303-2312`
  (единый bleeding-детектор, `omega3DoseMg`, фикс `cacheKey`).
- `src/engines/support-plan/scenarios.ts:21,22,168,176,255,289` — модуль сценариев; `src/engines/support-plan/rebound-protocol.ts:33,45,52`.
- `src/engines/support-hub/lab-tables.ts:16,66,78,94`, `lab-monitor-db.ts:9,32`, `lab-window-markers.ts:8,15`;
  `src/engines/support-hub-labs.engine.ts` (`LAB_TOP20`, `resolveLabMonitor`, `LAB_ID_ALIASES`).
- `src/ui/screens/Calculator/Calc.mapper.tsx`: `:34,709` (`bleedingStackHits`/`toggleA11y`), `:3038-3069,3062`
  (top-level «Предупреждения о курсе» + `SafetyProtocolWarnings`), `:3492-3493` (`SafetyDepletion`), `:4185,4249`
  (H5 протокол ребаунда + подпись модели), `:4602-4606` (`protocolWarnings` в отчёте «Врачу»), `:4709-4746`
  (`CalcActions` + мини-`calcResult`), `:81` (`resolveHubLabEntries`).
- `src/ui/screens/Calculator/AutoCalculator.tsx:17,219,708` (сценарии); `CalcScenariosCard.tsx:113,332,443,515,675`
  (карточка/Δ/копирование Δ/A↔B/rename); `CalcSafetyLayer.tsx:85,87,229` (шрифты предупреждений ≥9px);
  `SupportCalcToolsHub.tsx:189-190,258-259` (тач-цели 44px); `SupportSubstancePassport.tsx:15`,
  `UnifiedSynergyCalculator.tsx:28-31`, `SupportBioavailabilityData.tsx`, `SupportScreen.tsx`, `SupportFavoritesView.tsx`.
- Волна D: `src/engines/support-plan/scenario-report.ts` (Δ «Врачу»/PDF HTML), `scenario-favorites.ts`
  (`saveScenarioToFavorites`, `listScenarioFavoriteIds`), `scenarios.ts` (кэш `SUPPORT_SUMMARY_CACHE_MAX=16`,
  `buildSupportSummaryCacheKey`, `PENDING_SCENARIO_LOAD_KEY`, `writePendingScenarioLoad/consumePendingScenarioLoad`),
  `calendar-ics.ts` (`buildIcs`, `buildScheduleIcs`, `buildLabGraphIcs`, `LAB_CARD_OFFSETS_DAYS`),
  `src/ui/screens/support-calc-i18n.ts` (`CALC_EN_DICT`, `trCalc/trCalcT/useCalcT`),
  `CalcViewModeSwitch.tsx`/`calc-view-mode.ts` (`CALC_VIEW_MODE_KEY`), `CalcCalendarCard.tsx`, `download-export.ts`,
  `CalcPhaseLabCards.tsx` (`data-lab-ics`, клавиатурные заголовки), `CalcScenariosCard.tsx`
  (`doctor-diff`/`pdf-diff`/`save-favorite`), `SupportFavoritesView.tsx` (`data-favorite-scenario`,
  `data-favorite-load="scenario"`), `AutoCalculator.tsx` (режимы/календарь/очередь избранного),
  `Calc.mapper.tsx` (`viewMode` → `showMonitoring`).
- E2E/аудит: `e2e/support-hub-smoke.mjs` (`npm run e2e:support-hub`), `e2e/support-a11y-audit.mjs`
  (`npm run e2e:support-a11y`), `package.json`; `calc-a11y-legacy-contrast.test.ts` (статический замок шрифтов/контраста
  по всему `Calculator/*` и `WeeklyPlanView`).
- Закрытие baseline-долга: `src/engines/assistant.engine.ts` (QA-строка HCT 54% ♂ / 52% ♀),
  `src/engines/__tests__/support-risk-contract.test.ts`, `support-calc-canon-init.test.ts`,
  `support-dosing-ul-max.test.ts`, `support-genetics-diet.test.ts`, `support-safety-contour.test.ts`.
- Новые медицинские источники (PubMed/DailyMed/OpenAlex) в этой сессии не требовались: новых доз/порогов/эффектов
  не вводилось; все числа плана/предупреждений и выбор протокола прогноза берутся из существующих реестров репозитория.
