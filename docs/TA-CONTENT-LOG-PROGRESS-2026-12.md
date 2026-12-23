# Log Progress — прогресс по журналу сессий ТА/стронга (2026-12, волна 8)

> Цель: дать сводку прогресса по локальному журналу `he_ss_session_log_v1` без открытия
> раннера тренировки — на уже существующих движках `sessionLogAnalytics`, `cycleReport`,
> `sessionSummary` и `estimateE1RM` (формула Эпли). Новых порогов/формул/PMID нет.
> Волна 10 расширила отчёт недельной динамикой и итогом «план vs факт» на существующих
> `buildWeekProgress` (`strength-sport-plan-history.engine.ts`) и `estimateE1RM`.
> Волна 11 добавила недельную динамику по каждому лифту (`byWeek`: попытки/засчитано/лучший
> e1RM/лучший вес по неделям, из уникальных сетов `uniquePlanLogsByWeek` + `estimateE1RM`).
> Волна 12 вывела в отчёт/UI личные рекорды (PR-события по e1RM) по существующему критерию
> `cycleReport` (`prevWeekMaxE1rmMap`/`collectPrHits` → новый экспорт `cyclePrEvents`, без
> изменения `cycleReport`) и добавила кнопку «📋 Копировать отчёт» (`formatLogProgressText`)
> с честным статусом.
> Монтаж в `StrengthSportPlanView.tsx` (рядом с `StrengthTrendsCard`) выполняет лид.

## 1. Файлы

- `src/engines/strength-sport/strength-sport-session-runner.engine.ts` — новый экспорт
  `CyclePrEvent`/`cyclePrEvents` (существующие `cycleReport`/`sessionSummary`/`sessionLogAnalytics`/
  `bandForPct`/`plannedPctForLogEntry` не менялись).
- `src/engines/strength-sport/strength-sport-log-progress.engine.ts` — чистый движок
  `buildLogProgress(plan, logs?, opts?)`, `formatLogProgressText(report)`.
- `src/ui/screens/strength-sport/StrengthLogProgressCard.tsx` — карточка `data-ss="log-progress"`.
- `src/engines/strength-sport/__tests__/ta-log-progress-2026-12.test.ts` — движковые тесты (волны 8–12).
- `src/ui/screens/strength-sport/__tests__/ta-log-progress-ui-2026-12.test.tsx` — UI-тесты (волны 8–12).
- `docs/TA-CONTENT-LOG-PROGRESS-2026-12.md` — этот документ.

## 2. Контракт движка

```ts
LogLiftWeekProgress { week; attempts; made; bestE1rmKg; bestWeightKg }
LogLiftProgress extends SessionAnalyticsExercise { bestE1rmKg; bestWeightKg; byWeek: LogLiftWeekProgress[] }
LogSessionProgress { week; day; date; sessionTag; plannedSets; loggedSets; madeSets; missedSets;
  madePct; completionPct; volumeKg }
LogWeekProgress extends SSWeekProgress { bestE1rmKg; bestWeightKg }
LogProgressTotals { plannedSets; doneSets; madeSets; donePct; madePct;
  tonnagePlannedKg; tonnageDoneKg }
CyclePrEvent { week; exerciseId; exerciseName; e1rmKg; prevBestKg } // round1 (0.1)
LogProgressReport { planId; hasLogs; analytics: SessionLogAnalytics; cycle: CycleReport;
  lifts: LogLiftProgress[]; bands: SessionAnalyticsBand[]; sessions: LogSessionProgress[];
  weeks: LogWeekProgress[]; totals: LogProgressTotals;
  totalPrs; prEvents: CyclePrEvent[]; warnings: string[]; note: string }
cyclePrEvents(plan: StrengthSportPlan, log: SSessionSetLog[]): CyclePrEvent[]
buildLogProgress(plan, logs?, opts?: { nowMs?; sessionLimit? }): LogProgressReport | null
formatLogProgressText(report): string
```

- `cyclePrEvents` (волна 12, `strength-sport-session-runner.engine.ts`): PR-события по e1RM по тому же
  критерию, что `cycleReport.weeks[].prs` — лог плана (`planId === plan.id`) с e1RM выше лучшего e1RM того
  же упражнения в строго более ранних неделях (`prevWeekMaxE1rmMap` + `collectPrHits`); только недели из
  `plan.weeksData`. Первая неделя (нет истории) — база, не PR. Поля: `week`, `exerciseId`, `exerciseName`,
  `e1rmKg`/`prevBestKg` (round 0.1). Порядок: неделя ↑, `e1rmKg` ↓, `exerciseId`; вход не мутируется;
  сырые записи журнала без дедупа (как в `cycleReport`). `cycleReport` не изменён.
- `prEvents` (волна 12): `cyclePrEvents(plan, list)` в `buildLogProgress`; `totalPrs` оставлен как сумма
  `cycle.weeks[].prs`; на нормальном плане `prEvents.length === totalPrs`. PR-события — существующий критерий,
  не новый «рекорд».

- `plan == null` → `null`; иначе всё считается по логам с `planId === plan.id` (фильтр внутри
  `sessionLogAnalytics`/`cycleReport`/`sessionSummary`).
- `lifts` (волна 11): строятся по УНИКАЛЬНЫМ сетам (`uniquePlanLogsByWeek` из plan-history; дубль того же
  сета с другим id/нагрузкой и логи с невалидной неделей не входят): `exerciseId`, `exerciseName`,
  `attempts`/`made`/`makePct` (round 0.1) по уникальным сетам, `bestE1rmKg` = максимум
  `estimateE1RM(actualWeightKg, actualReps)` (та же формула `estimateE1RM` в session-runner; округление
  до 0.1) и `bestWeightKg` = максимум `actualWeightKg`. Сырая аналитика журнала (все записи, включая дубли)
  остаётся отдельно в `report.analytics` (`sessionLogAnalytics`). PR по лифтам НЕ вводится отдельным
  критерием — общий `totalPrs` берётся как сумма `cycleReport.weeks[].prs`.
- `byWeek` (волна 11): у каждого лифта — только недели, где у него есть уникальные логи
  (`uniquePlanLogsByWeek(plan, logs)`, тот же дедуп, `exerciseId === ex.exerciseId`; недели без логов
  лифта не включаются). Порядок — недели плана в порядке `plan.weeksData`, затем прочие (вне плана) по
  номеру по возрастанию. В строке: `attempts` = число уникальных логов лифта за неделю, `made` = сколько из
  них `made === true`, `bestE1rmKg` = максимум `estimateE1RM(actualWeightKg, actualReps)` по ним
  (округление до 0.1; 0 — нет валидных), `bestWeightKg` = максимум `actualWeightKg` (округление до 0.1;
  0 — нет данных). Дубль того же сета (разные id/нагрузка) не завышает `byWeek`; чужой `planId` не влияет;
  логи с невалидной неделей (NaN/∞) не входят в `lifts`/`weeks`/`byWeek` (остаются в сырой `analytics`);
  вход не мутируется; пустой журнал → `lifts` пуст, как раньше.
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
  Волна 11: после строки лифта при `byWeek.length > 0` добавляется вторая строка
  «  по неделям: нед N — {bestE1rmKg > 0 ? `{bestE1rmKg} кг` : `—`}» (все недели `byWeek` через ` · `;
  при 0 e1RM — честное «—», без ложного «0 кг»).
  Волна 12: после строки «PR по неделям (cycleReport): X», если `report.prEvents.length > 0`, добавляется
  блок:
  ```
  PR (e1RM выше лучшего в более ранних неделях):
  - нед {week} · {exerciseName}: e1RM {e1rmKg} кг (было {prevBestKg > 0 ? `{prevBestKg} кг` : `—`})
  ```
  Если `prEvents` пуст — блок не выводится (строка итога остаётся). Без PMID/http.

## 3. UI

`StrengthLogProgressCard` props `{ plan, logs?, onOpenRunner?, defaultOpen? }`.
Если `logs` не переданы, карточка читает `loadSessionLog()` (в `try/catch`) и перечитывает по кнопке
«🔄 Обновить» (`data-ss="log-progress-refresh"`); `onOpenRunner` показывает кнопку «🏋 К тренировке»
(`data-ss="log-progress-open-runner"`). `SectionCard` с `collapsible`, `lazyBody`, `defaultOpen=undefined→false`;
корень `data-ss="log-progress"`, summary `${сетов} сетов · make ${pct}%` / `журнал пуст`.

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

Волна 11 (внутри `log-progress-lift[data-ex]`): строка лифта показывает «Лучший e1RM: {x} кг (Эпли) · лучший
вес: {y} кг», а при 0 — честно «—» (без ложных «0 кг»); при `l.byWeek.length > 0` рендерится
`log-progress-lift-weeks` (подпись «По неделям: ») со спанами `log-progress-lift-week[data-week]` (по одному
на неделю `byWeek`) с текстом «нед {week} — {bestE1rmKg > 0 ? `{bestE1rmKg} кг` : `—`}», разделители ` · `.
В `StrengthSportPlanView` карточка получает `logs={sessionLogs}` (пересчёт по `logTick` — факт обновляется
после записи сета в раннере); при прямом использовании без `logs` читает `loadSessionLog()` и «Обновить».
Прежние блоки/кнопки/`lazyBody`/44px не меняются.

Волна 12:
- PR-блок (в непустом состоянии, после `log-progress-lifts` и до `log-progress-sessions`): если
  `report.prEvents.length > 0` рендерится `log-progress-prs` с подзаголовком «Личные рекорды (e1RM)» и
  элементами `log-progress-pr[data-week][data-ex]` (уникальный ключ
  `${week}:${exerciseId}:${e1rmKg}:${i}`, стиль `entryStyle`) с текстом
  «Нед {week} · {exerciseName}: e1RM {e1rmKg} кг (было {prevBestKg > 0 ? `{prevBestKg} кг` : `—`})». При пустом `prEvents` блок не
  рендерится.
- Кнопка «📋 Копировать отчёт» (`data-ss="log-progress-copy"`, `type="button"`, `minHeight: 44`) в панели
  кнопок рядом с «🔄 Обновить»/«🏋 К тренировке» — доступна и при пустом журнале (копируется честный текст
  «Журнал сессий пуст…»). Использует `copyText` из `./clipboard` и `formatLogProgressText(report)`;
  устаревший ответ не перетирает свежий (`copySeqRef`).
- Статус копирования: `log-progress-copy-status[data-copy-ok="ok"|"fail"]` (`role="status"`,
  `aria-live="polite"`): ok — «Скопировано: отчёт прогресса» (`#30D158`), fail — «Не удалось скопировать —
  буфер недоступен» (`#FF9F0A`). В исходнике карточки нет `navigator.clipboard`/`clipboard.writeText`/
  `window.open`/`a.download`/`URL.createObjectURL`/`<select>`/checkbox.

## 4. Честные границы

- Только журнал `he_ss_session_log_v1` (локально на устройстве); пустой журнал — честное пустое
  состояние, без демо-чисел.
- e1RM — оценка Эпли (`w*(1+r/30)`), ориентир, не результат; PR — существующий критерий недель
  `cycleReport`, не новый «рекорд».
- Волна 12: `prevBestKg === 0` (в более ранних неделях были только нулевые/невалидные логи) выводится как
  «(было —)», а не ложное «0 кг»; критерий и `totalPrs` при этом не меняются. Несколько хитов одной недели и
  сырые дубли записей дают несколько событий — как в `cycleReport`; `prEvents.length === totalPrs` на плане
  с уникальными номерами недель (дубли `weeksData[].week` отклоняются импортом JSON).
- Волна 12: `prEvents` — ровно существующий критерий `cycleReport` (e1RM лога выше лучшего в строго более
  ранних неделях того же упражнения; первая неделя — база, не PR; сырые записи журнала, без дедупа, как в
  `cycleReport`). PR-события не являются новым медицинским/спортивным порогом и не меняют `cycleReport`.
- Копирование отчёта — только через `copyText` (единый честный слой выдачи, на APK — native Share/clipboard/
  fallback); статус «Скопировано» показывается только при подтверждённом копировании.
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
- Волна 11 (движок): `lifts`/`byWeek` по уникальным сетам (дубль того же сета не завышает
  `attempts`/`made`/`bestE1rmKg`/`bestWeightKg`); `lifts[0].byWeek` содержит недели по возрастанию,
  `bestE1rmKg` = максимум `estimateE1RM` по уникальным сетам лифта за неделю (round 0.1); сортировка
  проверяется логами 2-й недели раньше 1-й, неделя вне плана идёт после недель плана; чужой `planId`
  (200 кг) не влияет; лифт с логом невалидной недели (NaN) не входит в `lifts`, но остаётся в сырой
  `analytics.byExercise`; пустой журнал → `lifts: []`; вход не мутирован; `formatLogProgressText` содержит
  «по неделям: нед 1 — …», «—» для 0 e1RM и «лучший e1RM —; лучший вес —» для нулевого лифта, без PMID/http.
- Волна 11 (UI): в карточке с логами в 2 недели рендерятся `log-progress-lift-weeks` и спаны
  `log-progress-lift-week[data-week="1"]`/`["2"]` с текстом «нед 1 — X кг» / «нед 2 — Y кг»; для недели
  без валидного e1RM — «—» и без «0 кг»; лифт с нулевым e1RM/весом показывает «Лучший e1RM: — · лучший вес: —»
  без «0 кг»; прежние кейсы (пустое состояние, план vs факт, недели, свёрнутая summary, обновление, 44px,
  hostile-API) остаются зелёными.
- Волна 12 (движок): `cyclePrEvents` напрямую — первая/единственная неделя без истории → пусто; неделя 1
  e1RM 88 (80×3), неделя 2 90×3 (e1RM 99) → одно событие
  `{week:2, exerciseId:'snatch', exerciseName:'Рывок', e1rmKg:99, prevBestKg:88}`; лог ниже/равный рекорду —
  не событие; чужой `planId` и неделя вне плана — не события; сортировка (неделя ↑, e1rmKg ↓, exerciseId);
  вход не мутирован. В `buildLogProgress`: `prEvents.length === totalPrs`, `cycle` по-прежнему совпадает с
  `cycleReport`; `formatLogProgressText` содержит строку «PR (e1RM выше лучшего в более ранних неделях):» и
  «- нед 2 · Рывок: e1RM 99 кг (было 88 кг)»; без PR — строки нет; без PMID/http.
- Волна 12 (UI): при логах в 2 неделях рендерятся `log-progress-prs` и
  `log-progress-pr[data-week="2"][data-ex="snatch"]` с текстом «Нед 2 · Рывок: e1RM 99 кг (было 88 кг)»;
  без PR блок отсутствует; кнопка `log-progress-copy` (`type="button"`, `minHeight ≥ 44`) при моке
  `navigator.clipboard.writeText` → `log-progress-copy-status[data-copy-ok="ok"]` (`role="status"`, текст
  «Скопировано: отчёт прогресса», в `writeText` — текст с «Прогресс по журналу»); при reject —
  `data-copy-ok="fail"` и «Не удалось скопировать — буфер недоступен»; кнопка работает и при пустом журнале;
  прежние кейсы (пустое состояние, план vs факт, недели, лифты, обновление, `lazyBody`, 44px/hostile-API)
  остаются зелёными.
