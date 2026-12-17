# Log Progress — прогресс по журналу сессий ТА/стронга (2026-12, волна 8)

> Цель: дать сводку прогресса по локальному журналу `he_ss_session_log_v1` без открытия
> раннера тренировки — на уже существующих движках `sessionLogAnalytics`, `cycleReport`,
> `sessionSummary` и `estimateE1RM` (формула Эпли). Новых порогов/формул/PMID нет.
> Монтаж в `StrengthSportPlanView.tsx` (рядом с `StrengthTrendsCard`) выполняет лид.

## 1. Файлы

- `src/engines/strength-sport/strength-sport-log-progress.engine.ts` — чистый движок
  `buildLogProgress(plan, logs?, opts?)`, `formatLogProgressText(report)`.
- `src/ui/screens/strength-sport/StrengthLogProgressCard.tsx` — карточка `data-ss="log-progress"`.
- `src/engines/strength-sport/__tests__/ta-log-progress-2026-12.test.ts` — 6 движковых тестов.
- `src/ui/screens/strength-sport/__tests__/ta-log-progress-ui-2026-12.test.tsx` — 6 UI-тестов.
- `docs/TA-CONTENT-LOG-PROGRESS-2026-12.md` — этот документ.

## 2. Контракт движка

```ts
LogLiftProgress extends SessionAnalyticsExercise { bestE1rmKg; bestWeightKg }
LogSessionProgress { week; day; date; sessionTag; plannedSets; loggedSets; madeSets; missedSets;
  madePct; completionPct; volumeKg }
LogProgressReport { planId; hasLogs; analytics: SessionLogAnalytics; cycle: CycleReport;
  lifts: LogLiftProgress[]; bands: SessionAnalyticsBand[]; sessions: LogSessionProgress[];
  totalPrs; warnings: string[]; note: string }
buildLogProgress(plan, logs?, opts?: { nowMs?; sessionLimit? }): LogProgressReport | null
formatLogProgressText(report): string
```

- `plan == null` → `null`; иначе всё считается по логам с `planId === plan.id` (фильтр внутри
  `sessionLogAnalytics`/`cycleReport`/`sessionSummary`).
- `lifts`: `analytics.byExercise` + `bestE1rmKg` = максимум `estimateE1RM(actualWeightKg, actualReps)`
  (та же формула, что в `sessionSummary:150-155,272`; округление до 0.1), `bestWeightKg` = максимум
  `actualWeightKg`; PR по лифтам НЕ вводится отдельным критерием — общий `totalPrs` берётся как сумма
  `cycleReport.weeks[].prs`.
- `sessions`: группировка логов плана по `week+day`, свежесть по `ts`/`date`, последние
  `sessionLimit` (по умолчанию 8); метрики — через `sessionSummary` (planned/logged/made/volume/completion),
  `madePct = round(madeSets/loggedSets*1000)/10`.
- `bands`: `analytics.byBand` (`<70/70-80/80-90/>=90/unknown` из `strength-sport-session-runner.engine.ts:503-568`);
  `warnings`: `analytics.advisories.map(a => a.text)` (пороги `backoff_*`, `top_band`, `volume_drop` —
  уже существующие `session-runner.engine.ts:646-668`).
- `note`: `analytics.note` + «e1RM — оценка Эпли (ориентир, не результат); данные только на устройстве;
  не медицинская рекомендация.»

## 3. UI

`StrengthLogProgressCard` props `{ plan, logs?, onOpenRunner?, defaultOpen? }`.
Если `logs` не переданы, карточка читает `loadSessionLog()` (в `try/catch`) и перечитывает по кнопке
«🔄 Обновить» (`data-ss="log-progress-refresh"`); `onOpenRunner` показывает кнопку «🏋 К тренировке»
(`data-ss="log-progress-open-runner"`). `SectionCard` с `collapsible`, `lazyBody`, `defaultOpen=undefined→false`;
корень `data-ss="log-progress"`, summary `${сетов} сетов · make ${%}` / `журнал пуст`.

Блоки: `log-progress-empty` (`role=status`), `log-progress-total` (`role=status`), `log-progress-7d`,
`log-progress-bands`/`log-progress-band[data-band]`, `log-progress-lifts`/`log-progress-lift[data-ex]`,
`log-progress-sessions`/`log-progress-session[data-week][data-day]`, `log-progress-advisories` (`role=status`)/
`log-progress-advisory`, `log-progress-note`. Только kit/обычные `button`/`div`, `type="button"`,
`minHeight ≥44px`; без `<select>`, checkbox, `window.confirm/open/print`, `a.download`,
`navigator.clipboard`, `URL.createObjectURL`.

## 4. Честные границы

- Только журнал `he_ss_session_log_v1` (локально на устройстве); пустой журнал — честное пустое
  состояние, без демо-чисел.
- e1RM — оценка Эпли (`w*(1+r/30)`), ориентир, не результат; PR — существующий критерий недель
  `cycleReport`, не новый «рекорд».
- Новых порогов/формул/PMID/медицинских рекомендаций нет; advisories — эвристики приложения
  (РКИ в ТА нет), не автоправка веса.

## 5. Тесты/проверки

- Движок: `null`-план; пустой журнал (`hasLogs=false`, note с Эпли); фильтр `planId`;
  совпадение `analytics`/`cycle` с существующими движками, `totalPrs` = сумме `cycle.weeks[].prs`,
  `bestE1rmKg`/`bestWeightKg`; сессии (группировка/сортировка/`sessionLimit`/`volumeKg`);
  advisories при ≥6 промахах (текст `sessionLogAnalytics`); `formatLogProgressText`; без PMID/http;
  вход не мутируется.
- UI: пустое состояние (`role=status`), summary «журнал пуст» в свёрнутом виде, данные с логами
  (total/7d/bands/лифты/сессии/note), «Обновить» перечитывает localStorage, `onOpenRunner`,
  `defaultOpen=false` + `lazyBody`, 44px/type=button, без hostile-API/select/checkbox.
