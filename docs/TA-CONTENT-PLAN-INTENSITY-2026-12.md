# Профиль интенсивности плана ТА/стронга (2026-12, волны 10–12)

> Цель: показать распределение плановых рабочих сетов (`workSets[].pct`) по %-зонам
> аналитики журнала и средний/максимальный % ПМ по неделям плана (волна 10), а в волне 11 —
> слой ФАКТА по локальному журналу сессий: попытки/засчитано/make% по тем же %-зонам и по
> неделям плана — без новых числовых порогов, PMID и URL. В волне 12 добавлена кнопка
> «📋 Копировать профиль» (`plan-intensity-copy`) с честным статусом `plan-intensity-copy-status`:
> копируется `formatPlanIntensityText` и при наличии логов `formatPlanIntensityFactText`.
> Карточка смонтирована в `StrengthSportPlanView` (`data-ss="plan-intensity-host"`, свёрнута,
> `lazyBody`), source-guard в `ss-wiring`; CI-шаг включает 2 новых тест-файла волны 10.

## 1. Файлы

- `src/engines/strength-sport/strength-sport-session-runner.engine.ts` — только `export`
  у существующих `bandForPct` (волна 10) и `plannedPctForLogEntry` (волна 11; поведение не менялось); там же
  волной 12 добавлены `CyclePrEvent`/`cyclePrEvents` (PR-события для Log Progress — см.
  `docs/TA-CONTENT-LOG-PROGRESS-2026-12.md`).
- `src/engines/strength-sport/strength-sport-plan-intensity.engine.ts` — новый чистый движок
  `buildPlanIntensity(plan)` / `formatPlanIntensityText(report)` (волна 10) и слой факта
  `buildPlanIntensityFact(plan, logs)` / `formatPlanIntensityFactText(fact)` (волна 11;
  без DOM/storage, вход не мутируется).
- `src/ui/screens/strength-sport/StrengthPlanIntensityCard.tsx` — карточка `data-ss="plan-intensity"`
  (`SectionCard`: `collapsible`, `lazyBody`, `defaultOpen`), в волне 11 — блоки факта по журналу,
  в волне 12 — кнопка `plan-intensity-copy` («📋 Копировать профиль») и статус
  `plan-intensity-copy-status` (копирование через `copyText` из `./clipboard`).
- `src/engines/strength-sport/__tests__/ta-plan-intensity-2026-12.test.ts` — движковые тесты
  (план + факт).
- `src/ui/screens/strength-sport/__tests__/ta-plan-intensity-ui-2026-12.test.tsx` — UI-тесты
  (план + факт + копирование).
- `docs/TA-CONTENT-PLAN-INTENSITY-2026-12.md` — этот документ.

## 2. Контракт движка

```ts
import type { StrengthSportPlan } from './strength-sport.types';
import { bandForPct, type SessionAnalyticsBandId } from './strength-sport-session-runner.engine';

export interface PlanIntensityWeek {
  week: number;
  phase: string;
  deload: boolean;
  taper: boolean;
  sets: number;
  setsWithPct: number;
  avgPct: number | null;
  maxPct: number | null;
  byBand: Record<SessionAnalyticsBandId, number>;
}
export interface PlanIntensityTotals {
  sets: number;
  setsWithPct: number;
  avgPct: number | null;
  maxPct: number | null;
  byBand: Record<SessionAnalyticsBandId, number>;
}
export interface PlanIntensityReport {
  weeks: PlanIntensityWeek[];
  totals: PlanIntensityTotals;
  note: string;
}
export function buildPlanIntensity(plan: StrengthSportPlan | null | undefined): PlanIntensityReport | null;
export function formatPlanIntensityText(report: PlanIntensityReport | null | undefined): string;
```

Правила расчёта:

- `plan == null` или не объект → `null`.
- Проход `plan.weeksData` → `sessions` → `exercises` → `workSets` (пустые/битые массивы
  безопасны). Для каждого workSet `pct = Number(ws?.pct)`; валидный — конечное число `> 0`.
- Валидный `pct`: `setsWithPct++`, зона через импортированную `bandForPct(pct)` (пороги не
  дублируются), участие в `avgPct` (среднее арифметическое, округление до 0.1:
  `Math.round(x * 10) / 10`) и `maxPct` (максимум).
- Невалидный/отсутствующий `pct`: зона `unknown` (`bandForPct(null)`) — сумма `byBand` всегда
  равна `sets`. `byBand` всегда содержит все 5 ключей (`'<70'`, `'70-80'`, `'80-90'`, `'>=90'`,
  `'unknown'`). `avgPct`/`maxPct` — `null`, если валидных `pct` нет.
- `week: Number(wk.week)`, `phase: String(wk.phase ?? '')`, `deload: !!wk.deload`,
  `taper: !!(wk as any).taper`.
- `totals` — суммы по всем workSets плана (`sets`, `setsWithPct`, `byBand`), `avgPct` по всем
  валидным `pct` (округление 0.1), `maxPct` — максимум.
- `note`: «Плановые % ПМ (workSets[].pct) по зонам аналитики журнала (<70/70–80/80–90/≥90;
  workSets без pct — unknown). Ориентир методики, не норматив.»

`formatPlanIntensityText`:

- `null` → «Профиль интенсивности недоступен — нет плана.»
- иначе заголовок «Профиль интенсивности плана», строки недель
  `Нед N (phase[, разгрузка][, тапер]): X сетов · ср. % A · max B% · <70 n · 70–80 n · 80–90 n · ≥90 n [· unknown n]`,
  строка «Итого: …» и `note`. При отсутствии валидных `pct` — «ср. % нет данных», «max —».

## 3. Зоны и источник данных

- Зоны — **существующие зоны аналитики журнала** из
  `strength-sport-session-runner.engine.ts`: `bandForPct` (`<70`, `70-80`, `80-90`, `>=90`,
  `unknown`) и тип `SessionAnalyticsBandId`. Единый источник порогов — `bandForPct`; в движке
  профиля пороги не повторяются.
- `workSets[].pct` — плановый % ПМ, который кладёт в план `buildStrengthSportPlan`
  (`StrengthSportSet.pct` в `strength-sport.types.ts`). Новые поля плана не вводятся.

## 3a. Контракт факта по журналу (волна 11)

```ts
import {
  bandForPct,
  plannedPctForLogEntry,
  type SessionAnalyticsBandId,
  type SSessionSetLog,
} from './strength-sport-session-runner.engine';

export interface PlanIntensityFactBand {
  attempts: number;
  made: number;
  makePct: number | null;
}
export interface PlanIntensityFactWeek {
  week: number;
  attempts: number;
  made: number;
  makePct: number | null;
  byBand: Record<SessionAnalyticsBandId, PlanIntensityFactBand>;
}
export interface PlanIntensityFact {
  hasLogs: boolean;
  attempts: number;
  made: number;
  makePct: number | null;
  byBand: Record<SessionAnalyticsBandId, PlanIntensityFactBand>;
  weeks: PlanIntensityFactWeek[];
  note: string;
}
export function buildPlanIntensityFact(
  plan: StrengthSportPlan | null | undefined,
  logs?: Array<Partial<SSessionSetLog>> | null,
): PlanIntensityFact | null;
export function formatPlanIntensityFactText(fact: PlanIntensityFact | null | undefined): string;
```

Правила расчёта:

- `plan == null` или не объект → `null`. Логи — массив; фильтр
  `l && typeof l === 'object' && (plan?.id ? l.planId === plan.id : true)` — ровно как в
  `sessionLogAnalytics` (при пустом `plan.id` логи не фильтруются по `planId`). Чужие `planId`
  игнорируются (для непустого `plan.id`), вход не мутируется.
- Для каждой записи: `band = bandForPct(plannedPctForLogEntry(plan, entry as SSessionSetLog))`,
  `attempts++`, `made++` при `entry.made === true`. Сырые записи журнала, **без дедупа** — поэтому
  итоговый `byBand` совпадает с `sessionLogAnalytics(plan, logs).byBand` (attempts/made/makePct)
  для того же плана и логов.
- `byBand` всегда содержит все 5 ключей (`'<70'`, `'70-80'`, `'80-90'`, `'>=90'`, `'unknown'`);
  `makePct` — `attempts > 0 ? Math.round((made / attempts) * 1000) / 10 : null` (та же формула,
  что `makePctOf` в session-runner). Пороги зон не дублируются — только `bandForPct`.
- Несуществующие `exerciseId`/`setIndex` или сет без валидного `pct` дают `plannedPctForLogEntry → null`
  и честно попадают в зону `unknown`.
- `weeks` — по строке на валидную неделю `plan.weeksData` в порядке плана (`week: Number(wk.week)`;
  `null`/не-объекты пропускаются), с нулями для недель без логов. Нормализация недели записи — как в
  `plannedPctForLogEntry`/`findWeek`: `Math.trunc(Number(entry.week))`, точное совпадение номера недели,
  иначе fallback по индексу (`trunc − 1`). Логи с неделями вне плана (или с невалидной неделей) входят в
  `totals`, но не в `weeks` — `sum(weeks[].attempts)` может быть меньше `attempts`.
- `hasLogs = attempts > 0`; `note`: «Факт — из локального журнала сессий: попытки по
  запланированному % ПМ сета (workSets[setIndex].pct), зона как в аналитике журнала; эвристика
  приложения, не норматив.» Без PMID/http/doi.org.

`formatPlanIntensityFactText`:

- `null` → «Факт по журналу недоступен — нет плана.»
- Без логов: «Факт по журналу: нет записей в журнале», недели `Нед N: нет записей`, затем `note`.
- С логами: итог
  `Факт по журналу: M/N сетов · make K% · <70 m/n · 70–80 m/n · 80–90 m/n · ≥90 m/n [· unknown m/n]`
  (make% «—» при `null`; `unknown` — только если попытки есть), строки недель
  `Нед N: M/N · make K% · <70 m/n · …` (по ненулевым зонам; «Нед N: нет записей» без логов),
  затем `note`. Без PMID/http/doi.org.

## 4. UI-карточка

- Props: `{ plan: StrengthSportPlan | null | undefined; logs?: Array<Partial<SSessionSetLog>> | null; defaultOpen?: boolean }`.
  Если `logs === undefined` — `loadSessionLog()` в try/catch через `React.useMemo` (зависимости
  `[plan, logs]`); переданный массив/`null` используется как есть. `StrengthSportPlanView` передаёт
  `logs={sessionLogs}` (пересчёт по `logTick` — факт обновляется после записи сета в раннере и при смене
  плана).
- Root `<div data-ss="plan-intensity">`; `SectionCard` (`StrengthUI`) с `icon="🎚️"`,
  `title="Профиль интенсивности плана"`,
  `subtitle="план % ПМ по зонам · ср./max по неделям · workSets[].pct"`, `collapsible`,
  `lazyBody`, `defaultOpen={defaultOpen ?? false}`.
- `summary`: при данных `${weeks.length} нед · ср. % ${totals.avgPct ?? '—'} · max ${totals.maxPct ?? '—'}%`,
  иначе `'нет данных'`.
- Пустое состояние (`report == null` или `totals.sets === 0`):
  `data-ss="plan-intensity-empty" role="status"` — «Нет данных о плановых % ПМ — соберите план.»
- Непустое: `data-ss="plan-intensity-total"` (ср./max/сеты + зоны по ненулевым),
  `data-ss="plan-intensity-week" data-week={w.week}` на неделю (заголовок с phase/разгрузка/тапер,
  сеты/ср./max, зоны по ненулевым), `data-ss="plan-intensity-note"` с `report.note`.
- Зоны: `data-ss="plan-intensity-band" data-band={b}` с текстом `{b}: {n}`.
- Факт (волна 11, в непустом состоянии):
  - `data-ss="plan-intensity-fact-total"`: при `fact.hasLogs` —
    «Факт по журналу: {made}/{attempts} сетов · make {makePct}%», иначе —
    «Факт по журналу: нет записей в журнале»;
  - факт-зоны (только `attempts > 0`, порядок `BAND_ORDER`):
    `data-ss="plan-intensity-fact-band" data-band={b}` с текстом
    `{b}: {made}/{attempts}` + ` · {makePct}%` (если `makePct != null`);
  - внутри каждой `data-ss="plan-intensity-week"` — `data-ss="plan-intensity-week-fact"`:
    «Факт: нет записей в журнале» при `attempts === 0`, иначе
    «Факт: {made}/{attempts} · make {makePct}% · {b}: {made}/{attempts} …» по ненулевым зонам
    (null `makePct` → «—»);
  - при `fact?.hasLogs` — `data-ss="plan-intensity-fact-note"` с `fact.note` (шрифт `TEXT_3`);
    `data-ss="plan-intensity-note"` с `report.note` остаётся.
- Копирование (волна 12, только в непустом состоянии после `plan-intensity-note`/`plan-intensity-fact-note`):
  - кнопка `data-ss="plan-intensity-copy"` — «📋 Копировать профиль», `type="button"`, `BTN_SMALL`
    с `minHeight: 44`; в пустом состоянии (`report == null` или `totals.sets === 0`) кнопки нет;
  - текст: `formatPlanIntensityText(report)`, а при `fact?.hasLogs` — плюс `\n\n` и
    `formatPlanIntensityFactText(fact)`; копирование идёт через `copyText` из `./clipboard`
    (общий слой `core/apk-share`), без прямого `navigator.clipboard`;
  - статус `data-ss="plan-intensity-copy-status"` (`data-copy-ok="ok|fail"`, `role="status"`,
    `aria-live="polite"`), условный рендер после клика: «Скопировано: профиль интенсивности» либо
    «Не удалось скопировать — буфер недоступен»; устаревший ответ отбрасывается через `copySeqRef`.
- Только kit/`div`/`span`/обычные `button` (`type="button"`, `minHeight >= 44`). Без прямых hostile-API:
  `<select>`, checkbox, `window.confirm/open/print`, `a.download`, `navigator.clipboard`,
  `URL.createObjectURL`; копирование — только через `copyText` из `./clipboard`.

## 5. Честные границы

- Новых числовых порогов/формул/PMID/URL нет: пороги зон — только `bandForPct`, проценты —
  плановые `workSets[].pct` из билдера.
- Это ориентир методики, а не норматив: распределение отражает то, что запланировано в плане,
  а не фактические результаты тренировок (факт — в аналитике журнала).
- Отсутствующие/невалидные `pct` не выдумываются: они честно попадают в `unknown`, а при
  `sets > 0` недели показываются даже с нулём валидных процентов.
- Если в плане вообще нет workSets (`totals.sets === 0`) или плана нет — показывается пустое
  состояние.
- Факт — сырые записи локального журнала сессий (без дедупа), привязанные к плану по `planId`
  (при пустом `plan.id` — без фильтра, как в `sessionLogAnalytics`); это не норматив и не автоправка
  веса. Итоговый `byBand` факта совпадает с `sessionLogAnalytics(plan, logs).byBand` для того же
  плана/логов (включая пустой `plan.id`).
- Логи с неделями вне плана (и с невалидной/дробной неделей) входят в `totals`, но не в недельные строки
  `weeks` (дробная неделя нормализуется `Math.trunc` как в `findWeek`). Записи с несуществующим
  `exerciseId`/`setIndex`/невалидным `pct` попадают в `unknown`.
- Пустой журнал честно показывается как «нет записей в журнале»: нули не выдаются за результат.
- Копирование честное: успех показывается только при подтверждённом `copyText` (буфер/APK-share),
  reject даёт «Не удалось скопировать — буфер недоступен»; в пустом состоянии кнопка не показывается.

## 6. Тесты и проверки

- Движок (`ta-plan-intensity-2026-12.test.ts`): экспорт и границы `bandForPct`;
  `buildPlanIntensity(null)` → `null`; план из `buildStrengthSportPlan` (`weightlifting`, 3 нед,
  2 дн/нед, `intermediate`, `male`, 80 кг, ПМ `snatch 80 / cleanJerk 100 / backSquat 140 /
  frontSquat 120 / deadlift 180 / overheadPress 70`, даты `2026-03-01` / `2026-04-15`) сверяется
  с ручным расчётом по `weeksData`; сумма `byBand === sets`; детерминизм; отсутствие мутаций
  входа; ручной план `65/75/85/95` + без `pct` → `{<70:1, 70-80:1, 80-90:1, >=90:1, unknown:1}`;
  битые массивы/невалидные `pct`; текст `formatPlanIntensityText` и отсутствие `PMID`/`http`/`doi.org`.
- Движок, факт (волна 11): экспорт `plannedPctForLogEntry`; `buildPlanIntensityFact(null)` → `null`;
  пустой журнал → `hasLogs=false`, нули, `byBand` все 5 зон, `weeks.length === plan.weeksData.length`
  с нулями; ручной план `65/75/85/95` + логи на разные `setIndex` (`made: true/false`) + чужой
  `planId` + несуществующие `exerciseId`/`setIndex` → `unknown`; `totals.byBand` совпадает с
  `sessionLogAnalytics(plan, logs).byBand` (attempts/made/makePct); недельные строки по неделям
  плана (логи вне плана — только в totals); округление `makePct` (1 из 3 → `33.3`); вход не
  мутирован; `formatPlanIntensityFactText` (null/пусто/с логами; без `PMID`/`http`/`doi.org`).
- UI (`ta-plan-intensity-ui-2026-12.test.tsx`): root/недели/`data-week`/зоны/`note`/summary,
  `plan={null}` и пустой план → `[data-ss="plan-intensity-empty"][role="status"]`,
  `defaultOpen=false` + `lazyBody` (тела нет до клика по `.ss-sec-head`), честный показ недель
  с одними `unknown`, тап-цели ≥44px/`type="button"`, отсутствие hostile-API в исходнике и DOM;
  в волне 11 — рендер с `logs` (2 недели, логи в неделе 1): `plan-intensity-fact-total`,
  `plan-intensity-fact-band[data-band]`, `plan-intensity-week-fact` в неделе 1 с фактом и в
  неделе 2 с «нет записей», `plan-intensity-fact-note`; `logs={[]}` / без `logs` при пустом
  `localStorage` → «нет записей в журнале» и отсутствие факт-нота; чтение `loadSessionLog()`
  из `localStorage` при `logs === undefined`.
  В волне 12 — копирование с моком `navigator.clipboard.writeText`: кнопка
  `[data-ss="plan-intensity-copy"]` (`type="button"`, `minHeight >= 44`) без логов копирует
  «Профиль интенсивности плана» без факта, с логами — профиль и «Факт по журналу»; статус
  `[data-ss="plan-intensity-copy-status"]` (`data-copy-ok="ok"`, `role="status"`,
  `aria-live="polite"`) → «Скопировано: профиль интенсивности»; reject →
  `data-copy-ok="fail"` и «Не удалось скопировать — буфер недоступен»; в пустом состоянии
  (`plan={null}` / без workSets) кнопки и статуса нет; в свёрнутой карточке (`lazyBody`) кнопки
  нет до клика по `.ss-sec-head`.
- Команды:

```bash
node ./node_modules/vitest/vitest.mjs run \
  src/engines/strength-sport/__tests__/ta-plan-intensity-2026-12.test.ts \
  src/ui/screens/strength-sport/__tests__/ta-plan-intensity-ui-2026-12.test.tsx \
  src/engines/strength-sport/__tests__/ta-session-analytics-2026-12.test.ts \
  src/ui/screens/strength-sport/__tests__/ta-runner-analytics-ui-2026-12.test.tsx \
  --pool=forks --poolOptions.forks.maxForks=1 --poolOptions.forks.minForks=1
npm run type-check
```
