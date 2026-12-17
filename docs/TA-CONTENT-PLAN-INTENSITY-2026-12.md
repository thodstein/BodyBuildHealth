# Профиль интенсивности плана ТА/стронга (2026-12, волна 10)

> Цель: показать распределение плановых рабочих сетов (`workSets[].pct`) по %-зонам
> аналитики журнала и средний/максимальный % ПМ по неделям плана — без новых числовых
> порогов, PMID и URL. Карточка смонтирована в `StrengthSportPlanView` (`data-ss="plan-intensity-host"`,
> свёрнута, `lazyBody`), source-guard в `ss-wiring`; CI-шаг включает 2 новых тест-файла волны 10.

## 1. Файлы

- `src/engines/strength-sport/strength-sport-session-runner.engine.ts` — только `export`
  у существующей `bandForPct` (поведение не менялось).
- `src/engines/strength-sport/strength-sport-plan-intensity.engine.ts` — новый чистый движок
  `buildPlanIntensity(plan)` и `formatPlanIntensityText(report)` (без DOM/storage, вход не мутируется).
- `src/ui/screens/strength-sport/StrengthPlanIntensityCard.tsx` — карточка `data-ss="plan-intensity"`
  (`SectionCard`: `collapsible`, `lazyBody`, `defaultOpen`).
- `src/engines/strength-sport/__tests__/ta-plan-intensity-2026-12.test.ts` — движковые тесты.
- `src/ui/screens/strength-sport/__tests__/ta-plan-intensity-ui-2026-12.test.tsx` — UI-тесты.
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

## 4. UI-карточка

- Props: `{ plan: StrengthSportPlan | null | undefined; defaultOpen?: boolean }`.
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
- Только kit/`div`/`span`/обычные `button` (`type="button"`, `minHeight >= 44`). Без hostile-API:
  `<select>`, checkbox, `window.confirm/open/print`, `a.download`, `navigator.clipboard`,
  `URL.createObjectURL`.

## 5. Честные границы

- Новых числовых порогов/формул/PMID/URL нет: пороги зон — только `bandForPct`, проценты —
  плановые `workSets[].pct` из билдера.
- Это ориентир методики, а не норматив: распределение отражает то, что запланировано в плане,
  а не фактические результаты тренировок (факт — в аналитике журнала).
- Отсутствующие/невалидные `pct` не выдумываются: они честно попадают в `unknown`, а при
  `sets > 0` недели показываются даже с нулём валидных процентов.
- Если в плане вообще нет workSets (`totals.sets === 0`) или плана нет — показывается пустое
  состояние.

## 6. Тесты и проверки

- Движок (`ta-plan-intensity-2026-12.test.ts`): экспорт и границы `bandForPct`;
  `buildPlanIntensity(null)` → `null`; план из `buildStrengthSportPlan` (`weightlifting`, 3 нед,
  2 дн/нед, `intermediate`, `male`, 80 кг, ПМ `snatch 80 / cleanJerk 100 / backSquat 140 /
  frontSquat 120 / deadlift 180 / overheadPress 70`, даты `2026-03-01` / `2026-04-15`) сверяется
  с ручным расчётом по `weeksData`; сумма `byBand === sets`; детерминизм; отсутствие мутаций
  входа; ручной план `65/75/85/95` + без `pct` → `{<70:1, 70-80:1, 80-90:1, >=90:1, unknown:1}`;
  битые массивы/невалидные `pct`; текст `formatPlanIntensityText` и отсутствие `PMID`/`http`/`doi.org`.
- UI (`ta-plan-intensity-ui-2026-12.test.tsx`): root/недели/`data-week`/зоны/`note`/summary,
  `plan={null}` и пустой план → `[data-ss="plan-intensity-empty"][role="status"]`,
  `defaultOpen=false` + `lazyBody` (тела нет до клика по `.ss-sec-head`), честный показ недель
  с одними `unknown`, тап-цели ≥44px/`type="button"`, отсутствие hostile-API в исходнике и DOM.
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
