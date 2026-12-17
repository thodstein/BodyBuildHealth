# Log Progress — прогресс по журналу сессий ТА/стронга (2026-12, волна 8)

> Цель: дать сводку прогресса по локальному журналу `he_ss_session_log_v1` без открытия
> раннера тренировки — на уже существующих движках `sessionLogAnalytics`, `cycleReport`,
> `sessionSummary` и `estimateE1RM` (формула Эпли). Новых порогов/формул/PMID нет.
> Волна 10 расширила отчёт недельной динамикой и итогом «план vs факт» на существующих
> `buildWeekProgress` (`strength-sport-plan-history.engine.ts`) и `estimateE1RM`.
> Монтаж в `StrengthSportPlanView.tsx` (рядом с `StrengthTrendsCard`) выполняет лид.

## 1. Файлы

- `src/engines/strength-sport/strength-sport-log-progress.engine.ts` — чистый движок
  `buildLogProgress(plan, logs?, opts?)`, `formatLogProgressText(report)`.
- `src/ui/screens/strength-sport/StrengthLogProgressCard.tsx` — карточка `data-ss="log-progress"`.
- `src/engines/strength-sport/__tests__/ta-log-progress-2026-12.test.ts` — 9 движковых тестов.
- `src/ui/screens/strength-sport/__tests__/ta-log-progress-ui-2026-12.test.tsx` — 7 UI-тестов.
- `docs/TA-CONTENT-LOG-PROGRESS-2026-12.md` — этот документ.

## 2. Контракт движка

```ts
LogLiftProgress extends SessionAnalyticsExercise { bestE1rmKg; bestWeightKg }
LogSessionProgress { week; day; date; sessionTag; plannedSets; loggedSets; madeSets; missedSets;
  madePct; completionPct; volumeKg }
LogWeekProgress extends SSWeekProgress { bestE1rmKg; bestWeightKg }
LogProgressTotals { plannedSets; doneSets; madeSets; donePct; madePct;
  tonnagePlannedKg; tonnageDoneKg }
LogProgressReport { planId; hasLogs; analytics: SessionLogAnalytics; cycle: CycleReport;
  lifts: LogLiftProgress[]; bands: SessionAnalyticsBand[]; sessions: LogSessionProgress[];
  weeks: LogWeekProgress[]; totals: LogProgressTotals;
  totalPrs; warnings: string[]; note: string }
buildLogProgress(plan, logs?, opts?: { nowMs?; sessionLimit? }): LogProgressReport | null
formatLogProgressText(report): string
```

- `plan == null` → `null`; иначе всё считается по логам с `planId === plan.id` (фильтр внутри
  `sessionLogAnalytics`/`cycleReport`/`sessionSummary`).
- `lifts`: `analytics.byExercise` + `bestE1rmKg` = максимум `estimateE1RM(actualWeightKg, actualReps)`
  (та же формула, что в `sessionSummary:150-155,272`; округление до 0.1), `bestWeightKg` = максимум
  `actualWeightKg`; считаются по уникальным сетам (`uniquePlanLogsByWeek` из plan-history — дубль того же
  сета с другим id/нагрузкой не завышает лучший вес/e1RM); PR по лифтам НЕ вводится отдельным критерием —
  общий `totalPrs` берётся как сумма `cycleReport.weeks[].prs`.
- `sessions`: группировка логов плана по `week+day`, свежесть по `ts`/`date`, последние
  `sessionLimit` (по умолчанию 8); метрики — через `sessionSummary` (planned/logged/made/volume/completion),
  `madePct = round(madeSets/loggedSets*1000)/10`.
- `bands`: `analytics.byBand` (`<70/70-80/80-90/>=90/unknown` из `strength-sport-session-runner.engine.ts:503-568`);
  `warnings`: `analytics.advisories.map(a => a.text)` (пороги `backoff_*`, `top_band`, `volume_drop` —
  уже существующие `session-runner.engine.ts:646-668`).
- `weeks` (волна 10): база — `buildWeekProgress(plan, logs)` (дедуп/фильтр `planId`/недельный план и
  факт берутся оттуда без копирования формул); поверх — `bestE1rmKg` = максимум
  `estimateE1RM(actualWeightKg, actualReps)` и `bestWeightKg` = максимум `actualWeightKg` по тем же
  уникальным сетам недели (`uniquePlanLogsByWeek(plan, logs)`, округление до 0.1; 0 — нет валидных/данных;
  дубли не завышают). Пустые недели плана присутствуют с нулевыми фактическими метриками.
- `totals` (волна 10): суммы по `weeks` (`plannedSets/doneSets/madeSets/tonnagePlannedKg/tonnageDoneKg`,
  тоннаж round до 0.1); `donePct = plannedSets > 0 ? min(100, round(doneSets/plannedSets*100)) : 0`,
  `madePct = doneSets > 0 ? min(100, round(madeSets/doneSets*100)) : 0` — та же семантика `clampPct`,
  что в `buildWeekProgress`.
- `note`: `analytics.note` + «e1RM — оценка Эпли (ориентир, не результат); данные только на устройстве;
  не медицинская рекомендация.»
- `formatLogProgressText` (непустой отчёт): добавлены строка итога
  «План vs факт: сеты X/Y (Z%) · тоннаж A/B кг · сделано M (K%)» и строки недель
  «- нед N: X/Y сетов (Z%) · тоннаж A/B кг · лучший e1RM B кг (Эпли)»; пустая неделя (без записей) —
  «- нед N: 0/Y сетов · нет записей в журнале» (без ложных 0% и e1RM 0); прежние строки сохранены.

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

Волна 10 (непустое состояние, после `log-progress-total`):
- `log-progress-plan-fact` — текст «План vs факт: сеты {doneSets}/{plannedSets} ({donePct}%) ·
  тоннаж {tonnageDoneKg}/{tonnagePlannedKg} кг · сделано {madeSets} ({madePct}%)» из `report.totals`.
- `log-progress-weeks` со строками `log-progress-week[data-week]` (по одной на неделю `report.weeks`):
  внутри `role="progressbar"` `aria-label="Выполнение недели N"` `aria-valuemin=0` `aria-valuemax=100`
  `aria-valuenow=donePct` (полоса 8px, ширина `min(100, max(0, donePct))%`, заливка `ACCENT`) и текст
  «Нед N: {doneSets}/{plannedSets} сетов ({donePct}%) · make {madePct}% · тоннаж
  {tonnageDoneKg}/{tonnagePlannedKg} кг · e1RM {bestE1rmKg} кг» (при `bestE1rmKg === 0` — «—»); пустая
  неделя без записей — «Нед N: 0/{plannedSets} сетов · нет записей в журнале» (без ложных «make 0%»).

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
- Волна 10 (движок): `weeks`/`totals` совпадают с `buildWeekProgress` и суммами; `bestE1rmKg` = максимум
  `estimateE1RM` по неделе (round 0.1), `bestWeightKg`; чужой `planId` не влияет; вход не мутируется;
  пустой журнал → фактические нули недель и `totals` (план сохранён); дубль того же сета (разные id/нагрузка)
  не завышает e1RM/лучший вес недели и лифтов (`uniquePlanLogsByWeek`); `formatLogProgressText` содержит
  «План vs факт» и строки недель (пустая неделя — «нет записей в журнале»), без PMID/http.
- Волна 10 (UI): рендерятся `log-progress-plan-fact` и `log-progress-week` (число = числу недель
  плана) со значениями из `buildLogProgress`; у progressbar есть `aria-valuenow`/`aria-valuemin`/
  `aria-valuemax`/`aria-label`; существующие кейсы (пустое состояние, свёрнутая summary, обновление из
  localStorage, 44px/type=button, hostile-API) остаются зелёными.
