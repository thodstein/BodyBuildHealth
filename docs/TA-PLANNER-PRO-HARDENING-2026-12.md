# Планировщик ТА/стронга — волна 13: аудит и устранение багов/недоделок (2026-12-18)

> Цель: устранить найденные аудитом баги и недоделки силового планировщика (ТА/стронг) и довести
> его до уровня топ-приложений: честность статусов, корректность методики/расчётов, целостность
> импорта-экспорта/календаря, APK/kit-контракт. Аудит выполнен двумя read-only разведками (движки и
> UI/монтаж) + независимым `reviewer`; исправления — 4 воркстрима + раунд 2 по находкам ревью.
> Новых медицинских чисел/порогов/PMID/URL не вводилось; все источники — существующие движки,
> константы и данные репозитория.

> **Обновление 2026-12-19 (волна 14):** остаточные ограничения §4 закрыты — см.
> `docs/TA-PLANNER-WAVE14-2026-12.md`: единая политика дедупа/PR (`canonicalPlanLogs`), полнота
> `convertPlanWeights`, полный `SS_CLOUD_SYNC_KEYS`, plan-level `demo-workmax-banner`, `ta-mvt`
> (`mvt: null` вместо NaN), невырожденный `bombProof`, TA/SM ICS на `isIsoDate`, подключены
> `formatSessionAnalyticsText`/`methodologyGuideAsText`/`smCuePackConditioningAsText`; дополнительно —
> целостность каталога (661 запись, 0 дублей, 99/99 SS-id и техник), умные альтернативы замены,
> пересборка остатка по журналу (`replanRemainder`), блок валидации в PlanView. Финальный прогон
> зоны: **247 файлов / 2984 теста passed**, `npm run type-check` exit 0, `verify:apk-design` OK,
> e2e dev OK.
>
> **Обновление 2026-12-19 (волна 15):** аудит багов + паритетные движки (боль/флаги/возврат, живая валидация,
> калибровка ПМ, closed-loop, adherence), дневник v2/ACWR, режим↔цикл, черновики чисел/раннер/кит — см.
> `docs/TA-PLANNER-WAVE15-2026-12.md`; финальный прогон зоны **254 файла / 3174 теста passed**, `type-check` exit 0.

## 1. Исправленные P1-баги

1. **Чек-ин рапортовал успех при отказе хранилища.** `saveCheckins` (`strength-sport-planner-pro.engine.ts`)
   теперь возвращает `boolean`; Constructor показывает «⚠ Чек-ин не сохранён (квота/приватный режим)» и не
   пишет success при отказе.
2. **Plan Coach не обновлялся после тренировки в раннере.** `StrengthPlanCoachCard` получил `refreshTick`
   (перечитывает `loadSessionLog()`/`loadCheckins()` при изменении), `StrengthSportPlanView` — опциональный
   `onLogChange`, Constructor передаёт тик при записи сета.
3. **Раннер применял несOC-сохранённый сет и терял предыдущий.** При `saveSessionLog === false`
   `StrengthSessionRunner` не вызывает `setLogs`/отдых/`onLogChange`, держит запись в `pendingRef` (следующий
   успешный сет досохраняет pending + новый), pending участвует в undo и очищается при смене `planId`;
   баннер честно сообщает, что запись не сохранена и пропадёт при закрытии. Тост отмены сета —
   «↩ Сет отменён» (раньше при undo показывалось «Сет записан…»).
4. **Засеянные демо-ПМ выдавались за реальные.** В мастере отслеживается происхождение ПМ по ключам
   (`userWorkMaxKeys`): readiness показывает warn со списком демо-ключей и «введите свои на шаге «1 Параметры»»
   вместо «ПМ заданы полностью (5/6)»/ложного `ok`; ключи обновляются при ручном вводе, импорте/библиотеке,
   `applyPlanSnapshot`, «Из профиля»; производный `frontSquat` учитывается согласованно.
5. **Тейпер без даты не соответствовал `WL_TAPER`/`WINWOOD_TAPER`/`toro4`, особенно на финальной
   deload-неделе.** Введены `clampTaperWeeks` (0..2), `resolveTaperPlan`/`resolveDateTaperPlan`
   (`strength-sport-taper.engine.ts`); builder и `ss-cycle-to-plan` используют единую ветку тейпера
   (включая `taper && deload`) с множителями/RIR по режиму и toro4-оверрайдом 0.65/0.65; дат-тейпер не
   применяется на `phase === 'deload'` (паритет путей); `buildTaperRationale` печатает фактические
   множители для планов любой длины (гейт `weeks >= 8` убран), без W-3/«×0.45» при несоответствии.
6. **Дневник попыток терял `snatchWins`/`cleanJerkWins`.** `updateAttemptEntry` принимает wins (нормализация
   длины 3, пересчёт `made`), сохраняет старые wins без патча; `importAttemptLog` парсит wins — round-trip
   export→import сохраняет `byAttempt`-статистику.
7. **Сохранение импортированного плана стирало другие планы из библиотеки.** Дедуп по `inputSnapshot` в
   `saveStrengthSportPlan` применяется только к полным builder-снимкам; транзакционная запись `LIST_KEY`/`KEY`
   с откатом при квоте (и откат в `renameSavedSSPlan`); миграция localStorage синтезирует `workSets` legacy-плана
   (`legacyWorkSets`), не обнуляя `sets`.
8. **`replaceExerciseInPlan` не совпадал с builder по весу.** Вынесен общий чистый резолвер
   `resolveStrengthSportWeight` (`strength-sport-pool.engine.ts`): `variantPmFactor`, `pmForWeek`, faithful/adapt
   циклы (`tmFactor`/`ex.base`/`baseMult` по `inputSnapshot`), strongman-фолбэк ×0.73, female-коэффициенты,
   `gentleFactor` травм, округление 2.5 кг; builder и замена используют его; после замены пересчитываются
   недельные суммы; при сохранённом весе (placeholder/bodyweight/unknown) `pct` очищается.

## 2. Исправленные P2- и ключевые P3-недоделки

- **Инъекции коррекций:** убран глобальный `refreshPctFromWeights`; вставленный сет получает протокольный
  `pct` и вес от той же базы, чужие `pct` плана/faithful-цикла (`tmFactor`) не пересчитываются
  (`ta-injection`, `sm-injection`).
- **Volume-audit:** `setPct` предпочитает конечный `ws.pct > 0` (fallback — прежний расчёт вес/база).
- **Plan Coach Masters:** частота сравнивается с фактическим максимумом сессий в `weeksData`
  (fallback — `snap.daysPerWeek`), без ложных/пропущенных предупреждений.
- **Годовой план:** `buildAnnualMultiPeak` не падает на пустых `plans`/`competitions`, генерирует уникальные
  `block.id` при переиспользовании плана; `buildAnnualWithTaper` пересчитывает `totalWeeks` и предупреждает о
  невалидной дате без молчаливого тейпера; `validateAnnualSSPhases` синхронизирован с WL_TAPER/Winwood;
  date-хелперы (`weeksUntilCompetition`, `taperDaysOutFor`, `isoDayMs`) возвращают `null`/отклоняют
  несуществующие даты вместо `NaN`.
- **Medley per-event:** добавлено поле `StrengthSportInput.medleyEvents` (типы — лид), builder и
  `ss-cycle-to-plan` применяют per-event `distanceM`/`timeCapS` через общий `applyStrongmanMedleyOverrides`
  в едином порядке contest → `medleyPreview` → `medleyEvents` с пересчётом carry-`reps` и итогового
  комментария `Medley:`/`Contest Medley:`; Constructor передаёт `medleyEvents`, а `handleMedleyChange` —
  чистый updater + `saveStrengthSportPlan` с честным сообщением, синхронизирует `inputSnapshot` и состояние
  `medleyPreview` и обновляет комментарий (включая stone-cap).
- **Импорт/экспорт/хранилище:** CSV-импорт читает `Дист`/`ВремяCap`; JSON-валидация/миграция генерирует
  отсутствующий `id`, валидирует/дефолтит `goal`/`level`/`patternId`, `session.day/week`, приводит числовые
  строки, согласует `weeks` с `weeksData.length`; печать ищет taper-неделю по номеру, а не по индексу.
- **ICS:** `DTSTAMP` в UTC-Z и RFC-5545 экранирование в `buildStrengthIcs`, `sessionDateIso` учитывает
  `startDateOverride`, TA-ICS использует `w.week - 1`, сезонный ICS проверяет реальные ISO-даты (`isIsoDate`).
- **Напоминания:** `syncSSReminders` при нуле будущих напоминаний отменяет ранее запланированные;
  `cancelSSReminders` не удаляет ключ, если отмена не удалась.
- **Импорт плана/сезон:** `handleImportPlanFile` и `handleOpenSeasonBlock` вызывают `applyPlanSnapshot`,
  переходят на шаг плана, показывают warnings; `applyPlanSnapshot` заменяет `workMax` целиком и сбрасывает
  отсутствующие опциональные поля; сезоны `handleBuildSeason`/`handleBuildMultiMeet` сохраняют год до синка
  и учитывают результат синка; «Сезон 2 пика» валидирует даты/зазор.
- **Log Progress:** «🔄 Обновить» при controlled `logs` вызывает `onRefresh` (PlanView передаёт
  `setLogTick`), обновляя `sessionLogs`.
- **«⟡ Из профиля»:** читает профиль безопасно (`loadTrainingProfile`/проверка ключа), показывает
  «профиль не найден/ошибка»/«ПМ подтянуты», кнопка `type="button"`.
- **Раунды 2–3 по ревью:** тейпер на финальной deload-неделе — единая ветка WL_TAPER/WINWOOD_TAPER/toro4 с
  `clampTaperWeeks` (0..2) и `resolveSessionDateTaper` (пол +1 д, WL technique/cessation, Winwood с toro4;
  одинаково в builder/cycle); `replaceExerciseInPlan` использует общий `resolveStrengthSportWeight` (паритет с
  builder: strong fallback, травмы, пол, faithful/adapt циклы, 2.5 кг; bodyweight → вес 0); medley per-row:
  дефолтные слайдеры больше не перетирают контест (`medleyTouched`/dirty-поля → в input только тронутые поля),
  `handleMedleyChange` пересчитывает комментарий по фактическим workSets группы (`recomputeMedleyComment`),
  пишет `inputSnapshot.medleyEvents` без дефолтов; `userWorkMaxKeys` сохраняется в `inputSnapshot` (demo-ключи
  не становятся «пользовательскими» после reload), `taperWeeks` клампится в UI 0..2; `isSSWarnMsg` ловит
  `⚠/⛔` в любом месте строки и фразы ошибок замены; тесты medley приведены к фактическим именам упражнений плана.
- **Тон сообщений:** `InfoBanner` в PlanView получает `warn` для `⚠`/`⛔` и валидационных/ошибочных фраз
  (`Вес…`, `RIR…`, `Повторы…`, `Дистанция…`, `Лимит…`, `Ошибка`, `Не удалось`), валидационные сообщения
  помечаются `⚠ `; исправлен текст про «Тапер»; `clearMsgLater` использует единый `timerRef`; `updateSet`
  сообщает о клампе/отклонении.
- **APK/kit/a11y:** `type="button"` у `ChipToggle`/`SectionNav` и всех кнопок Constructor/PlanView;
  `aria-label` у слайдеров/инпутов (EventCard, дата пика, LVP, outside/чек-ин слайдеры, GPP/переход и др.);
  тап-цели `set-row`/сезонного «Открыть» подняты до 44px; `lazyBody` у тяжёлых свёрнутых карточек
  (Glossary, Cue, Calendar, PlansLibrary, TaAuditCards); `TaAuditCards` — импорт дневника попыток через
  textarea вместо `navigator.clipboard.readText`, `SS_HOSTILE`-guard блокирует `navigator.clipboard`
  (read/write) в strength-sport UI; inline-подтверждение удаления плана и «Отмена»/Enter в переименовании;
  `role=status`/`aria-live` у сообщений календаря/дневника попыток; убран дублирующий live-region `msg`
  в `StrengthExportActions`.

## 3. Тесты и проверки

- Движки: `vitest run src/engines/strength-sport/__tests__` — **165 файлов / 2258 тестов passed**, exit 0
  (снапшот раунда 2; после раунда 3 добавлены тесты дат-тейпера/замены — в общем прогоне ниже).
- UI: `vitest run src/ui/screens/strength-sport/__tests__` — **75 файлов / 617 тестов passed**, exit 0
  (снапшот раунда 2; после раунда 3 — в общем прогоне ниже).
- Полный прогон зоны (после всех правок, раунды 1–3): `vitest run src/engines/strength-sport
  src/ui/screens/strength-sport` — **240 файлов / 2907 тестов passed**, exit 0.
- CI-шаг «Run TA/Strong planner regression tests»: добавлен `ss-wave13-constructor-planview-fixes.test.tsx`
  (51 уникальный тест-файл).
- `npm run verify:apk-design` — OK; `node scripts/check-apk-workflow.mjs` — OK; `e2e/ta-planner-smoke.mjs`
  (vite dev) — OK, 0 page/React errors (смоук раскрывает `plans-library` с `lazyBody` перед проверкой списка);
  Prettier по 77 изменённым файлам зоны — clean; `git diff --check` — 0.
- `npm run type-check`: в зоне strength-sport ошибок нет; единственная диагностика общего прогона —
  чужие незакоммиченные правки другой сессии (`src/engines/arm/arm-waf.engine.ts(385,68) TS2339`).

## 4. Осталось / известные ограничения (честно)

> **Статус 2026-12-19 (волна 14):** пункты ниже про единый дедуп/PR, `convertPlanWeights`, `syncStrengthSportToCloud`,
> засеянные демо-ПМ (plan-level `demo-workmax-banner`), `bombProof`/`ta-mvt`, TA/SM ICS и подключение форматтеров
> закрыты; см. `docs/TA-PLANNER-WAVE14-2026-12.md` (§3 — актуальные остаточные ограничения: `replanRemainder` не
> пересчитывает `inolAudit/volumeAudit/forecast`, блок валидации показывает 6+«ещё K», legacy-формат
> `src/core/exercise-catalog*.ts`).

- **Единая политика дедупа/PR в журнале не унифицирована:** `sessionLogAnalytics`/`cycleReport`/`sessionSummary`
  работают по сырым записям, а `buildWeekProgress`/`log-progress` — по уникальным сетам (`uniquePlanLogsByWeek`).
  При дублях одного слота с разными датами счётчики в «аналитике» и «неделях/лифтах» могут расходиться;
  `cycleReport.weeks[].prs` считает каждый сырой PR-хит, а текстовый отчёт сессии дедуплицирует до
  упражнения/недели. Требует отдельного продуктового решения и сквозного рефакторинга — вынесено в следующий шаг.
- **`convertPlanWeights` (kg↔lb)** конвертирует не все поля (`inputSnapshot.wlCategoryKg`, `entryTotalKg`,
  `weightCut*`, `forecast.projectedMax`, `mockMeet` и т.п.) — единицы внутри файла разнородны.
- **`syncStrengthSportToCloud`** (ручной список ключей) покрывает не все SS-ключи; авто-синк по `he_*` работает.
- **Засеянные демо-ПМ** остаются предзаполненными (теперь честно помечаются как демо по ключам в
  «Готовности к сборке»); план, собранный на демо-ПМ без правки, не включает plan-level `demo-banner`
  (placeholder-механизм включается только для незаданных ПМ).
- **Мелочи:** `ta-meet-strategy.bombProof` вырожден (всегда true при непустом входе); `ta-mvt` возвращает
  `NaN` в ветке `valid:false`; часть экспортов-форматтеров (`formatSessionAnalyticsText`,
  `methodologyGuideAsText`, `smCuePackConditioningAsText`, `downloadTAIcs/downloadSMIcs`, обёртка
  `validateStrengthSportPlan`) не подключена к UI/оставлена для API-совместимости; TA/SM ICS валидируют дату
  regex-ом (сезонный ICS — строго `isIsoDate`).
- **Вне объёма:** i18n (RU-only как BB-Auto), внешние данные федераций/Robi/BVDG/официальные рекорды —
  «нет данных», расширение каталога сверх 99 id, реальный Android-эмулятор и `E2E_USE_DIST=1` (проверяются CI).
