# Plan-aware Coach — коуч-подсказки по уже собранному плану ТА/стронга (Волна 8, 2026-12)

> **Цель:** дать планировщику ТА/стронга верхнеуровневую карточку «Коуч по плану», которая собирает
> подсказки из **уже существующих** полей плана и журнала сессий: что проверить в текущем плане
> (данные · объём · тейпер · старт/заявки · здоровье/скрининг · журнал). Никакой автоправки весов
> и никаких новых чисел, порогов, PMID или медицинских рекомендаций.
>
> **Честная рамка:** все тексты — готовые поля/строки существующих движков либо короткие
> формулировки-обёртки без новых порогов. Часть параметров — эвристики/методика приложения;
> РКИ в соревновательной ТА по большинству тем отсутствуют (дисклеймер в отчёте и карточке).
> Монтаж карточки в `StrengthSportConstructor.tsx` / `StrengthSportPlanView.tsx` выполняет лид
> отдельно — в этом проходе существующие экраны не менялись.

## 1. Что добавлено

| Слой | Файл | Назначение |
|---|---|---|
| Движок | `src/engines/strength-sport/strength-sport-plan-coach.engine.ts` | `buildPlanCoach(plan, opts)` → `PlanCoachReport`; чистый движок без DOM/localStorage, не мутирует plan/logs |
| UI | `src/ui/screens/strength-sport/StrengthPlanCoachCard.tsx` | `StrengthPlanCoachCard` в `SectionCard` (`icon="🧠"`, `collapsible`, `lazyBody`), статус/пустое состояние/список подсказок/оговорка |
| Тесты движка | `src/engines/strength-sport/__tests__/ta-plan-coach-2026-12.test.ts` | 23 теста: правила, сортировка, counts/summary, детерминизм, иммутабельность, отсутствие PMID/http и новых порогов |
| Тесты UI | `src/ui/screens/strength-sport/__tests__/ta-plan-coach-ui-2026-12.test.tsx` | 10 тестов: рендер с фикстурой/без плана, lazyBody-свёртка, действия, пустое состояние, fallback localStorage, 44px, без hostile-API |
| Док | `docs/TA-CONTENT-PLAN-COACH-2026-12.md` | этот документ |

## 2. Схема и API

```ts
type PlanCoachSeverity = 'warn' | 'info';
type PlanCoachSection = 'data' | 'plan' | 'volume' | 'taper' | 'meet' | 'health' | 'log';
type PlanCoachStep = 'params' | 'athlete' | 'quality' | 'plan';

interface PlanCoachAction {
  kind: 'step';
  step: PlanCoachStep;
  label: string;
}

interface PlanCoachTip {
  id: string;
  severity: PlanCoachSeverity;
  priority: number;          // порядок показа: меньше = выше
  section: PlanCoachSection;
  title: string;
  text: string;              // дословное поле движка или короткая обёртка без новых порогов
  source: string;            // поле плана + движок path:line из репозитория
  action?: PlanCoachAction;  // шаг мастера для перехода (если есть)
}

interface PlanCoachReport {
  tips: PlanCoachTip[];                 // отсортированы по priority, затем по id
  counts: { warn: number; info: number };
  summary: string;
  disclaimer: string;
  hasLogs: boolean;                     // analytics.totalSets > 0 по записям этого плана
}

interface PlanCoachOptions {
  logs?: SSessionSetLog[];  // по умолчанию [] (UI передаёт loadSessionLog())
  checkins?: unknown[];     // последний чек-ин (UI передаёт loadCheckins())
  nowMs?: number;           // фиксируемое «сейчас» для window 7/14 д в sessionLogAnalytics
}

function buildPlanCoach(plan: StrengthSportPlan | null | undefined, opts?: PlanCoachOptions): PlanCoachReport;
```

- `plan == null` → `{ tips: [], counts: { warn: 0, info: 0 }, summary: 'Плана нет — подсказки появятся после сборки',
  disclaimer, hasLogs: false }`.
- Пустой `tips` при существующем плане → `summary = 'План без замечаний — критичных подсказок нет'`.
- Иначе `summary = '<N> подсказок: <warn> важных · <info> к сведению'`.
- `disclaimer`:
  `'Подсказки собраны из полей плана и журнала приложения (не автоправка весов, не медицинская рекомендация); часть параметров — эвристики/методика, РКИ в соревновательной ТА по большинству тем отсутствуют.'`
- Импортируются существующие движки: `sessionLogAnalytics` (`strength-sport-session-runner.engine.ts`),
  `weeklyLoadVolatility` и `buildRecoveryTrends` (`strength-sport-trends.engine.ts`),
  `scoreCheckin` (`strength-sport-planner-pro.engine.ts`),
  `checkStrengthSportPlanLive` (`strength-sport-plan-validate.engine.ts`). Их константы и пороги не копируются.

## 3. Таблица правил

Приоритеты: validation 5 → placeholder 10 → autoreg 15/22 → checkin 70 → ratio 20 → dates 25 →
strongman 26 → mock/meet 28 → inol session 30 → volatility 35 → volume high/low 40/41 →
inol week 42/43 → forecast 44 → attempt basis 45 → peaking no date 50 → readiness 55 →
masters 60 → female 62 → log advisories 85 → log empty 90. Внутри равного priority — по `id`.

| id | Триггер (поле плана / журнала) | Текст | Severity · section · action | Источник (`path:line`) |
|---|---|---|---|---|
| `coach_validation_errors` | `checkStrengthSportPlanLive(plan).errors.length > 0` (живая проверка; снимок `plan.validation` игнорируется) | `Ошибки валидации плана: <errors.join(' · ')>` | warn · data · `params` «К параметрам» | `checkStrengthSportPlanLive(plan).errors; strength-sport-plan-validate.engine.ts:72-391` |
| `coach_placeholder` | `plan.usedPlaceholderWorkMax?.length > 0` | формулировка builder: `ПМ не заданы/некорректны (<keys>) — веса считаются от placeholder-базы 60/80/100/120 (демо), а не от ваших максимумов; план не персональный.` | warn · data · `params` «К ПМ» | `strength-sport-builder.engine.ts:1693-1700 · strength-sport.types.ts:486` |
| `coach_autoregulation` | `plan.autoregulation` и (`flags`/`advice` непусты или `level !== 'ok'`) | `Флаги: … . ↳ <advice> <note>`; `note` и `flags`/`advice` — поля движка | warn при `level==='high'` или `dangerous` в flags (priority 15), иначе info (22) · health · — | `strength-sport-ta-autoregulation.engine.ts:29-94 · strength-sport.types.ts:421-429,526` |
| `coach_checkin` | `snap.checkinScore` конечен и `scoreCheckin` даёт `suggestDeload`, **или** последний `opts.checkins` даёт `suggestDeload` (балл дублируется в 5 шкал — та же эвристика planner-pro) | дословный warning `buildRecoveryTrends`: `Последний чек-ин в зоне «предложить делод» (5 шкал, эвристика приложения) — обсудите с тренером.` | warn · health · — (priority 70) | `strength-sport-planner-pro.engine.ts:135-140 · strength-sport-trends.engine.ts:207-209` |
| `coach_ratio_<id>` | каждый `plan.ratioWarnings[]` | `r.text` дословно (включая `r.source` в `source` подсказки) | warn · data · `params` «К параметрам» | `strength-sport-ta-ratios.engine.ts:54-70 · r.source` |
| `coach_dates_order` | `snap.startDate && snap.competitionDate && startDate > competitionDate` | `Дата старта позже даты соревнования — тейпер не построится` (дословно wizard-nav) | warn · taper · `athlete` «К атлету» | `strength-sport-wizard-nav.ts:630-641` |
| `coach_strongman_no_contest` | `plan.mode === 'strongman' && !(snap.contest?.events?.length)` | `Контест не задан — будет базовый силовой блок` (дословно wizard-nav) | warn · plan · `params` «К параметрам» | `strength-sport-wizard-nav.ts:654-661` |
| `coach_mock_or_meet_rules_mock_<i>` | `plan.mockMeetWarnings` или `plan.mockMeet?.warnings[]` | warning дословно, без дублей по тексту | warn · meet · — | `strength-sport-derived.engine.ts:269,319,359 · strength-sport.types.ts:513` |
| `coach_mock_or_meet_rules_rule_<i>` | `plan.wlMeetPlan?.rulesWarnings[]` | warning дословно, без дублей | warn · meet · — | `strength-sport-attempts.engine.ts:296-314` |
| `coach_mock_or_meet_rules_entry` | `plan.wlMeetPlan?.entryRuleWarning` (если текст не повторяет `rulesWarnings`) | warning дословно | warn · meet · — | `strength-sport-attempts.engine.ts:220-223,314` |
| `coach_inol_session_<w>_<day>` (при >1 warning: `_<idx>`) | `inolAudit.weeks[].sessions[].warnings[]` | warning сессии дословно | warn · volume · — | `strength-sport-ta-inol.engine.ts:152-158` |
| `coach_weekly_volatility` | `weeklyLoadVolatility(plan.weeksData).warning` | warning дословно | warn · volume · — | `strength-sport-trends.engine.ts:347-377 · strength-sport.types.ts:464` |
| `coach_volume_high` | `volumeAudit.highWeeks.length > 0` | `High-недели объёма: нед <weeks> — <volume.note>` | warn · volume · — | `strength-sport-ta-volume-audit.engine.ts:154-170 · strength-sport.types.ts:491` |
| `coach_volume_low` | `volumeAudit.lowWeeks.length > 0` | `Low-недели объёма: нед <weeks> — <volume.note>` | info · volume · — | `strength-sport-ta-volume-audit.engine.ts:154-170 · strength-sport.types.ts:491` |
| `coach_inol_week_<w>` | `inolAudit.weeks[].status === 'high'` (warn) или `'low'` (info) | `Нед <w> (<phase>): Comp INOL <compInol>[, цель a–b] — статус <status>. <inol.note>` | warn/info · volume · — | `strength-sport-ta-inol.engine.ts:170-185 · strength-sport.types.ts:492` |
| `coach_forecast` | `plan.forecast` есть | `Прогноз пика: рывок … · толчок … · присед … · тотал <a>–<b> кг (шумовая полоса ±<noisePct>%). <forecast.note>` | info · data · — | `strength-sport-ta-forecast.engine.ts:93-100 · strength-sport.types.ts:493` |
| `coach_attempt_basis` | `plan.attemptBasis === 'projected' && plan.forecast` | `Заявки от прогноза пика (attemptBasis = projected) — не от текущего ПМ.` | info · meet · — | `strength-sport-builder.engine.ts:1823-1825,1951 · strength-sport.types.ts:527` |
| `coach_peaking_no_date` | `(snap.goal==='peaking' \|\| plan.goal==='peaking' \|\| weeksData.some(w=>w.phase==='peaking')) && !snap.competitionDate` | `Цель/фаза пика без даты старта: тейпер не привязан к дате старта` | info · taper · `athlete` «К атлету» | `strength-sport-wizard-nav.ts:630-652 · strength-sport.types.ts:460,464,529` |
| `coach_readiness` | `plan.readiness` и (`assessed===false` → info ИЛИ `stage==='power_only'` → warn) | `readiness.note` + `Не отмечено: <missing>.` (если есть) | info/warn · health · — | `strength-sport-ta-readiness.engine.ts:23-54 · strength-sport.types.ts:58-64,494` |
| `coach_masters` | `plan.masters` — фактическая макс. частота (`max sessions/нед`, иначе `snap.daysPerWeek`) > `frequencyCap` → warn, иначе info | warn: builder-warning `Masters <group>: <N> сессий/нед > ориентира <cap>/нед (IMWA/Huebner) — план превышает частотный ориентир.` + note/periodizationNote; info: `частота в плане <N>/нед (ориентир ≤<cap>/нед).` + note/periodizationNote | warn/info · health · — | `strength-sport-builder.engine.ts:1702-1708 · strength-sport-ta-masters.engine.ts:43-83 · strength-sport.types.ts:495` |
| `coach_female` | `plan.female?.flags?.length > 0` | `Флаги: …` + `prompts.slice(0,6)` + `phasePolicy`/`ironPrompt`/`contraceptionNote` (при наличии) + `female.note` («скрининг, не диагноз») | **info** (осознанно: скрининг-подсказка, не диагноз) · health · — | `strength-sport-ta-female.engine.ts:147-175 · strength-sport.types.ts:74-85,496` |
| `coach_log_empty` | журнал по плану пуст (`sessionLogAnalytics(...).totalSets === 0`) | `Журнал сессий пуст — отметьте подходы в «Тренировке» (журнал хранится локально на устройстве), и коуч разберёт make/miss и объём.` | info · log · — | `strength-sport-session-runner.engine.ts:116-127,1025-1041` |
| `coach_log_<advisory.id>` | `sessionLogAnalytics(plan, logs, { nowMs }).advisories[]` (`backoff_*`, `top_band`, `volume_drop`) | `advisory.text` дословно | warn · log · — (priority 85) | `strength-sport-session-runner.engine.ts:1102-1124` |

Решения по неоднозначностям:

- **`coach_female` — всегда `info`** с заголовком «Женский скрининг: подсказка, не диагноз»: флаги — это
  скрининг-подсказки, а не диагноз и не автоматическое ограничение плана.
- **`coach_masters`** сравнивает `frequencyCap` с фактическим максимумом сессий в `weeksData`
  (как builder в `strength-sport-builder.engine.ts:1702-1708`), а при пустых неделях — с `inputSnapshot.daysPerWeek`.
  Если builder уже ужал частоту под кап, ложного warn нет.
- **`coach_checkin`**: `scoreCheckin` в `planner-pro.engine.ts` принимает 5 шкал 1–5 и считает
  `suggestDeload = score <= 2`; для скалярного `snap.checkinScore` балл дублируется в 5 шкал
  (среднее = тот же балл), новых порогов не вводится. Текст берётся у `buildRecoveryTrends`
  (`trends.engine.ts`), а не копируется.
- **`coach_mock_or_meet_rules`** выдаёт по одной подсказке на каждое уникальное предупреждение
  (`mockMeetWarnings` приоритетнее `mockMeet.warnings`; `entryRuleWarning` не дублирует первый
  `rulesWarnings`), id с префиксом `coach_mock_or_meet_rules_*`, чтобы не было коллизий.
- **`coach_log_*`**: если записи журнала не относятся к `plan.id`, `sessionLogAnalytics` вернёт
  `totalSets = 0` → честный `coach_log_empty` и `hasLogs: false`.

## 4. UI-контракт `StrengthPlanCoachCard`

```ts
interface StrengthPlanCoachCardProps {
  plan: StrengthSportPlan | null | undefined;
  logs?: SSessionSetLog[];        // undefined → loadSessionLog() (try/catch); [] — явно пусто
  checkins?: unknown[];           // undefined → loadCheckins() (try/catch); [] — явно пусто
  refreshTick?: number;           // опциональный тик: при undefined logs/checkins перечитывает localStorage
  onOpenStep?: (step: 'params' | 'athlete' | 'quality' | 'plan') => void;
  defaultOpen?: boolean;          // по умолчанию true
}
```

- Корень: `data-ss="plan-coach"`; `SectionCard` с `icon="🧠"`, `title="Коуч по плану"`,
  `subtitle="что проверить в текущем плане · данные · объём · тейпер · журнал"`, `collapsible`, `lazyBody`.
- `summary` (в свёрнутом виде): `<N> подсказок: <warn> важных · <info> к сведению`; при пустом списке —
  `Критичных подсказок нет — план выглядит согласованным`; без плана — `Плана нет — подсказки появятся после сборки`.
- Внутри (body не монтируется до первого раскрытия благодаря `lazyBody`):
  - `data-ss="plan-coach-status"` `role="status"` `aria-live="polite"` — `<N> подсказок: <X> важных · <Y> к сведению`;
  - `data-ss="plan-coach-empty"` `role="status"` — при `tips.length === 0`:
    - план есть: `Критичных подсказок нет — план выглядит согласованным; проверьте свежим взглядом и подтвердите ПМ.`
    - плана нет: `Пока нет плана — соберите план, и коуч разберёт его.`
  - `data-ss="plan-coach-list"` → записи `data-ss="plan-coach-tip"` с `data-coach-tip={id}`,
    `data-coach-severity={warn|info}`, `data-coach-section={section}`: бейдж `важно`/`к сведению`
    (warn `#ff9f0a`, info `#38bdf8`), `title`, `text`, `data-ss="plan-coach-source"` («Источник: …»);
  - кнопка действия рисуется **только** если `tip.action && onOpenStep`:
    `type="button"`, `data-ss="plan-coach-action"`, `data-coach-action={step}`, `aria-label={label}`,
    `style={{ ...BTN_SMALL, minHeight: 44 }}`;
  - `data-ss="plan-coach-disclaimer"` = `report.disclaimer`.
- В UI нет `<select>`, checkbox, инпутов, `window.confirm/open/print`, `a.download`,
  `navigator.clipboard.writeText`, `URL.createObjectURL`; строки Russian-first.
- Карточка работает без пропсов `logs`/`checkins` (читает `loadSessionLog()` / `loadCheckins()` в `useMemo`
  через `try/catch`), поэтому лид может смонтировать её в `StrengthSportConstructor` / `StrengthSportPlanView`
  без дополнительной проводки; `onOpenStep` можно связать с переходами шагов мастера.

## 5. Что движок НЕ делает

- **Не автоправка:** не меняет веса, сеты, ПМ, даты и не мутирует `plan`/`logs`/`checkins` (проверено тестом).
- **Не добавляет новых чисел/порогов/PMID/URL:** в исходнике движка нет `PMID`, `http(s)://`, `www.`,
  `doi.org` и новых дробных порогов (проверено тестом); тексты — поля движков дословно или обёртки без порогов.
- **Не медицинская рекомендация и не диагноз:** женский скрининг явно помечен «подсказка, не диагноз»;
  всё остальное — организационно-методические подсказки приложения (часть — эвристики/методика,
  РКИ в соревновательной ТА по большинству тем отсутствуют).
- **Не заменяет карточки аудита:** не дублирует расчёты — читает уже посчитанные `ratioWarnings`,
  `volumeAudit`, `inolAudit`, `forecast`, `wlMeetPlan`, `mockMeetWarnings`, `autoregulation` и т. д.
- **Не читает storage:** движок чистый; localStorage читает только UI-карточка при отсутствии пропсов.
- **Не монтируется в существующие экраны в этом проходе** — монтаж выполняет лид.

## 6. Тесты

- `src/engines/strength-sport/__tests__/ta-plan-coach-2026-12.test.ts` (**23 теста**):
  - `null`/`undefined` → пустой отчёт, точные `summary`/`disclaimer`/`hasLogs=false`;
  - чистый план + валидный сет → пустой `tips`, `summary` «План без замечаний», `hasLogs=true`;
  - журнал чужого плана → `coach_log_empty`, `hasLogs=false`;
  - `buildStrengthSportPlan` + `finalizeStrengthSportPlan` с пустыми ПМ → `coach_placeholder` (ключи, 60/80/100/120,
    «план не персональный», action `params` «К ПМ»);
  - `ratioWarnings` → `coach_ratio_<id>` с дословным `text` и `r.source` в `source` + action `params`;
  - `volumeAudit` high/low; `inolAudit` недели high/low + предупреждения сессий дословно;
  - `forecast`/`attemptBasis=projected` (и отсутствие подсказок без forecast);
  - peaking без даты (goal/phase) и с датой; `startDate > competitionDate`; strongman без контеста/с ивентами;
  - живые validation errors (`checkStrengthSportPlanLive`, priority 5 первый; снимок `plan.validation` игнорируется),
    readiness (`assessed=false` info / `power_only` warn),
    masters (в пределах капа info / выше капа warn builder), female flags (info, prompts slice 0..6, policy/iron/contraception),
    mock/meet warnings без дублей, autoregulation (high → warn, caution → info, ok → нет),
    checkin (низкий балл плана/последнего чек-ина → warn с текстом trends; высокий → нет),
    `weeklyLoadVolatility.warning` дословно;
  - журнал (канонические записи session-runner: несколько попыток одного упражнения задаются разными
    `occurrence`): пустой → `coach_log_empty`; промахи → advisories `coach_log_backoff_*`/`coach_log_top_band`
    дословно; падение объёма → `coach_log_volume_drop`;
  - сортировка по `priority` + `id`, согласованность `counts`/`summary`, `source` с `path:line`,
    детерминизм повторного вызова, отсутствие мутации `plan`/`logs`;
  - исходник движка без `PMID`/`http`/`www.`/`doi.org` и новых дробных порогов.
- `src/ui/screens/strength-sport/__tests__/ta-plan-coach-ui-2026-12.test.tsx` (**10 тестов**):
  - план `null` → root/подзаголовок, status с `role="status"`, пустое состояние «Пока нет плана», дисклеймер;
  - богатая фикстура (`logs=[]`) → status/счётчики, все tips с `data-coach-tip`/`severity`/`section`,
    бейджи `важно`/`к сведению`, `Источник:`, пустого состояния нет;
  - чистый план + валидный сет → «Критичных подсказок нет…»;
  - кнопки действий только при `onOpenStep`, `type="button"`, `aria-label`, `minHeight ≥ 44`, клик даёт
    `'athlete'`/`'params'`; без `onOpenStep` кнопок нет;
  - `defaultOpen={false}` + `lazyBody`: body отсутствует до клика, `summary` в `.ss-sec-sum`, после клика появляется;
  - fallback localStorage: `loadSessionLog()` (пусто → `coach_log_empty`, seed промахов → `coach_log_backoff_snatch`),
    явный `logs=[]` игнорирует storage; `loadCheckins()` (seed низкого чек-ина → `coach_checkin`),
    явный `checkins=[]` игнорирует storage;
  - source-guard: нет `<select>`, checkbox, `window.confirm/open/print`, `a.download`, `navigator.clipboard`,
    `clipboard.writeText`, `URL.createObjectURL`; DOM без select/checkbox/input; все кнопки ≥ 44px.
- Прогон (локально): `npx vitest run` новых тестов + смежных карточек/guard'ов —
  `ta-glossary-pro-ui-2026-12`, `ta-sm-cue-pack-ui-2026-12`, `ta-methodology-guide-ui-2026-12`,
  `ss-apk-controls.test.ts`, `ss-wiring.test.ts` — зелёный; `node scripts/check-apk-markers.mjs` — OK;
  `npx prettier --check` по новым файлам — OK; scoped `tsc` по engine+tsx — exit 0.
