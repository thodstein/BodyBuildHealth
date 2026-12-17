# Волна 9 — копирование текстов справочников, факт журнала в сравнении недель, undo/redo года (2026-12)

> Цель: довести верхний слой ТА/стронг-планировщика до топ-уровня без новых медицинских фактов:
> честное копирование текста в 6 справочных карточках, факт журнала в сравнении недель и
> undo/redo правок годового плана. Новых порогов/формул/PMID нет — только существующие
> движки/поля (`buildWeekProgress`, `formatSmEventPlaybook`, `formatCyclesGuideText`,
> `smCuePackAsText`, `copyText` → `core/apk-share`).

## 1. Файлы

**Копирование текста (6 карточек, per-entry):**
- движки/форматтеры: `strength-sport-ta-rules.engine.ts` (`taRuleAsText`),
  `strength-sport-methodology-guide.engine.ts` (`mgGuideItemAsText`),
  `strength-sport-glossary-pro.ts` (`glossaryProTermAsText`, `glossaryProFaqAsText`),
  `strength-sport-sm-cue-pack.engine.ts` (`smCuePackEventGuideAsText`, `smCuePackConditioningAsText`,
  `smCuePackConditioningGoalAsText`); `formatSmEventPlaybook` и `formatCyclesGuideText` уже были.
- карточки: `StrengthTaRulesCard.tsx`, `StrengthMethodologyGuideCard.tsx`, `StrengthGlossaryProCard.tsx`,
  `StrengthSmEventPlaybookCard.tsx`, `StrengthCyclesGuideCard.tsx`, `StrengthSmCuePackCard.tsx`.

**Сравнение недель по факту журнала:**
- `strength-sport-plan-history.engine.ts` — `comparePlanWeeksActual(plan, weekA, weekB, logs)` +
  типы `SSWeekCompareActualDeltas`/`SSWeekCompareActualResult`.
- `StrengthSportPlanView.tsx` — блок `data-ss="compare-actual"` в «Сравнении недель».

**Undo/redo годового редактора:**
- `strength-sport-annual.ts` — `AnnualSSHistory`, `cloneAnnualSnapshot`, `createAnnualHistory`,
  `canUndoAnnualHistory`, `canRedoAnnualHistory`, `recordAnnualHistory`, `undoAnnualHistory`, `redoAnnualHistory`.
- `StrengthSportPlanView.tsx` — кнопки `data-ss="annual-undo"` / `annual-redo`, `annual-history-msg`.

**E2E/CI/тесты:**
- `e2e/ta-planner-smoke.mjs` — селекторы карточек волн 7–8 в шагах «План»/«6 Качество».
- `.github/workflows/ci.yml` — CI-шаг +4 новых тест-файла волны 9.
- Новые тесты: `ta-week-compare-actual-2026-12.test.ts`, `ta-annual-history-2026-12.test.ts`,
  `ta-week-compare-actual-ui-2026-12.test.tsx`, `ta-annual-history-ui-2026-12.test.tsx`.
- Дописаны тесты в существующие файлы: `ta-rules-pro-*`, `ta-methodology-guide-*`, `ta-glossary-pro-*`,
  `ta-sm-event-playbook-ui-*`, `ta-cycles-guide-ui-*`, `ta-sm-cue-pack*` (форматтеры + копирование).

## 2. Копирование: контракт

- Только `copyText` из `clipboard.ts` (обёртка `core/apk-share`: Clipboard API → textarea-fallback, на native —
  Share/clipboard; `false` при отказе/недоступности — тогда честный статус `fail`); без
  `navigator.clipboard`/`URL.createObjectURL`/`window.open`. На native Share исход `shared` считается
  успешной выдачей текста («Скопировано»), `failed` — ошибкой.
- На каждую запись — кнопка `type="button"` с `data-ss="<card>-copy"` и `data-copy-id="<id>"`,
  `minHeight: 44` (`{...BTN_SMALL, minHeight: 44}`), `aria-label="Скопировать: <label>"`.
- Один статус на карточку в корне (не зависит от фильтра поиска): `data-ss="<card>-copy-status"`,
  `data-copy-ok="ok|fail"`, `role="status"`, `aria-live="polite"`; текст «Скопировано: <label>» или
  «Не удалось скопировать — буфер недоступен». До первого клика статуса нет; устаревшие async-ответы
  отбрасываются по `copySeqRef` (быстрый клик A→B не перетирает статус B).
- `<card>`: `ta-rules-pro`, `methodology-guide`, `glossary-pro`, `sm-event-book`, `cycles-guide`, `sm-cue-pack`.
  Cue Pack копирует: тег (`smCuePackAsText`), фазовый гайд (`smCuePackEventGuideAsText`), цель кондиции
  (`smCuePackConditioningGoalAsText`).

## 3. Сравнение недель по факту журнала

- `comparePlanWeeksActual` переиспользует `buildWeekProgress` (фильтр `planId` + `week`, дедуп сетов по
  композитному ключу, `made`, тоннаж) — никаких новых формул/порогов.
- Строки A/B: `doneSets/plannedSets`, `madeSets · madePct%`, `tonnageDoneKg`; дельты B−A: `doneSets`,
  `madeSets`, `donePct`, `madePct`, `tonnageDoneKg` (округление 0.1).
- Неделя есть в плане без записей → строка с нулями (честный 0); несуществующая/невалидная неделя → `null`,
  дельты `null`.
- UI: `data-ss="compare-row" data-metric="actualSets" | "actualMade" | "actualTonnage"` (4 ячейки как у
  плановых строк); при отсутствии записей за обе недели — `data-ss="compare-actual-empty"` с заметкой
  «За эти недели записей в журнале нет — факт появится после отметки подходов в „Тренировке“».
  Плановые строки (`sets`/`tonnage`/`topWeight`/`phase`) и `comparePlanWeeks` не менялись.

## 4. Undo/redo годового редактора

- Семантика та же, что у истории плана: снимки `AnnualSS` глубоко клонируются, вход не мутируется,
  лимит 20, `future` очищается новой веткой, пустая история/невалидный вход → `annual: null`.
- PlanView: перед правками годового редактора (перестановка блоков ◀/▶, недели ±1, удаление блока)
  запоминается снимок «до»; effect на `annual` фиксирует его в истории; смена `annual.id` (внешняя
  пересборка) сбрасывает историю и сообщение. Кнопки `annual-undo`/`annual-redo` —
  `type="button"`, `minHeight: 44`, `disabled` без истории; сообщение `annual-history-msg` (`role="status"`):
  «↶ Годовая правка отменена» / «↷ Годовая правка повторена». `onAnnualChange` возвращает `boolean | void`
  (`false` = отказ хранилища/квоты): снимок «до» пишется в историю только если пришедший `annual` совпал с
  ожидаемым «после» (отказ/внешнее изменение → снимок отбрасывается), при отказе undo/redo история не
  двигается, а success-тост не перетирает сообщение родителя о квоте.

## 5. Честные границы

- e1RM/факт/PR — из существующих движков; при отсутствии логов показывается «нет записей», не демо-числа.
- Копирование уважает факт отказа буфера (статус `fail`), не показывает ложное «Скопировано».
- i18n RU-only как BB-Auto; официальные данные федераций/Robi/BVDG — по-прежнему «нет данных».
