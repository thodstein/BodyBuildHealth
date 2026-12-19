# Планировщик ТА/стронга — волна 19: баги/честность/техдолг по backlog (2026-12-19)

> Цель: после волны 18 (`08c51b990`) и `docs/TA-PLANNER-BACKLOG-2026-12.md` закрыть первую группу backlog —
> P2/P3 баги и честностные дыры (B-1, B-2*, B-6*, B-9*, B-10, B-11, B-15, B-16, B-21, B-24, B-26) и техдолг T-1;
> (*B-2/B-6/B-9 отнесены к волнам 20–21 — см. `TA-PLANNER-WAVE20/21` и обновлённый статус в backlog).
> Источники: существующие движки/справочники репозитория; новых медчисел/внешних фактов не добавлялось.
>
> Коммит/пуш не выполнялись (по отдельной просьбе).

## 1. Что сделано

### 1.1. WS W19-A — карточка техники, каталог/добавление упражнения (B-1, B-22, B-10, T-1)

- `StrengthTechniqueCard.tsx` (B-1): `collectPlanExercises` ключует вхождения полным ключом
  `week|day|exIdx|occurrence|id`; схлопываются только полностью одинаковые по отображаемым plan-полям варианты
  (id/name/rest/tempo); дубли с разным `tempo`/`rest` — отдельные чипы с подписью «(2)»/`data-ss-ex-key`;
  выбор плана/поиска разделён (`selectedKey`/`selectedSearchId`), `aria-pressed` по ключу; при
  `planTempo === profileTempo` в копию не передаётся `planTempo` (нет дубля строки «Темп плана»); сброс copy-статуса
  при смене ключа/tempo/rest.
- `strength-sport-pool.engine.ts` (B-10): `getExerciseMeta` — fallback на `EXERCISE_CATALOG_FULL` (через
  `getExerciseByIdFull`) и `EXERCISE_ALIAS_MAP` (алиас → catalog id) для id вне `SS_EX_META`; неизвестный id остаётся
  честным generic `pattern:'unknown'`.
- `strength-sport-plan-edit.engine.ts` (B-10): `resolveAddableExerciseMetaSS` (SS_EX_META → каталог/алиасы → generic);
  warning при весе 0 разделён: нет реального ПМ → «ПМ не задан — задай вес вручную» (+ ключ фолбэка), реальный ПМ есть,
  но резолвер вернул 0 → «Вес не рассчитан по ПМ — задай вес вручную».
- B-22: UI-тест копирования техники — секции «Техника/Cue/Ошибки/профиль/Отдых/Темп плана/Биомеханика (справочник)/
  Целевая мышца (справочник)», значение планового темпа один раз, отсутствие дубля при `planTempo == guidance`, пустые
  данные — без пустых секций.
- T-1 (часть): `ss-wave17-plan-edit-catalog.test.ts` — к самосогласованным проверкам `next.validation` добавлены
  конкретные ожидания (errors до/после, отсутствие новых warnings по неделе/упражнению, ожидаемый placeholder-warning
  по `overheadPress` без ПМ, отсутствие bodyweight/placeholder warnings для `plank`, `weight > 0`/`role`/
  `isCompetitionLift` для `yoke_walk`, пересчёт `totalSets`).
- Новые тесты: `ss-wave19-technique-card.test.tsx`, `ss-wave19-add-meta.test.ts`.

### 1.2. WS W19-B — PlanView: длина плана, лимит 16, «Показать все», календарь (B-11, B-20, B-21, B-28)

- `StrengthSportPlanView.tsx`:
  - B-11: `canReplanRemainder` и `title` считают `weeksCount` = длина `weeksData` (fallback `plan.weeks`), а не
    `plan.weeks` — план с устаревшим `plan.weeks` больше не блокирует `replan-run`.
  - B-20: кнопка `duplicate-week` при `weeksCount >= 16` — `disabled`, `aria-disabled`, `title`/сообщение «Лимит плана —
    16 недель», opacity/cursor, ранний guard в `duplicateWeek`; мастер-слайдер Constructor по-прежнему клампит импортированный
    >16 с честным msg.
  - B-21: state `buildWarningsExpanded`/`validationExpanded` (сброс в `useEffect` по `plan.id`), кнопки
    `plan-build-warnings-toggle`/`plan-validation-toggle` (`type="button"`, 44px, `aria-expanded`, «Показать все (N)» ↔
    «Свернуть»); при раскрытии — все пункты, при сворачивании прежние 6 + «ещё K» (существующие `data-ss` сохранены).
- B-28: баг календаря не найден (`StrengthCalendarCard`/`buildSSReminderPlan`/`buildStrengthIcs` читают `weeksData`);
  закреплён регрессионный тест: `duplicateWeekInPlan` 4→5 → календарь показывает неделю 5/новые даты, напоминания/ICS
  согласованы. `StrengthSportConstructor.tsx`/`StrengthCalendarCard.tsx` не изменялись.
- Тесты: `ss-wave19-planview-fixes.test.tsx` (9); осознанно обновлён `ss-wave18-planview-duplicate.test.tsx`
  (16-недельный план → disabled `duplicate-week`, клик не вызывает commit/engine).

### 1.3. WS W19-C — экспорт «план vs факт»: подписи, исход печати, `escCsv` (B-15, B-14, B-16)

- Новый чистый `src/engines/strength-sport/strength-sport-labels.ts` — `SESSION_TAG_RU` (вкл. `cond_day`/`mock_meet`/
  `jerk_day`) и `sessionTagRu(tag)` с fallback на сырой тег (без React/DOM); `StrengthUI.tsx` реэкспортирует карту,
  `StrengthLogProgressCard.tsx` использует `sessionTagRu`.
- `strength-sport-log-export.engine.ts`: CSV/HTML печатают русскую подпись через `sessionTagRu`; экспортирован единый
  `escCsv`; `LogProgressPrintOutcome` += `'shared'`, `printLogProgressHtml` различает `'shared'` и `'copied'` (native
  `printHtmlApk` даёт `saved`/`failed`, `shared` — защитная ветка fallback-пути `copyOrShareText`, задокументировано).
- `strength-sport-export.ts`: локальный дубль `escCsv` удалён — импортируется единый из log-export (с `\r` в классе
  обёртки); `CSV_FORMULA` оставлен для XLSX-защиты.
- `StrengthLogProgressCard.tsx`: для `outcome === 'shared'` статус «Печать не открыта — отчёт передан через
  „Поделиться“» (`data-export-ok="ok"`).
- Тесты: `ss-wave19-log-export.test.ts` (B-15/B-16), осознанно обновлены `ss-wave18-log-export.test.ts`
  (ожидание `sessionTag` → русская подпись, кейс `shared`) и `ss-wave18-log-export-ui.test.tsx` (UI-кейс `shared`).

### 1.4. WS W19-D — replan/аудиты, облачный синк, переписывание слабых тестов (B-24, B-26, T-1)

- B-24: `refreshStrengthSportDerived` уже пересчитывал `inolAudit`/`volumeAudit` после `replanRemainder`; добавлена
  независимая регрессия (`ss-wave19-replan-cloud.test.ts`): 3 недели рывка, факт 110×2 при плане 100×2 → ×1.1 → 120 кг/90%,
  независимые ожидания `avgPct [80,90,90]`, `compInol [0.2,0.4,0.4]`, совпадение с `auditInol`/`auditVolumeAndIntensity`,
  прожитая неделя 1 не изменена, идемпотентность повторного replan, rationale — только маркер (старые маркеры заменяются,
  прочие строки не правятся). Логика движка не менялась (только док-комментарии).
- B-26: `strength-sport-storage.ts` — в `SS_CLOUD_SYNC_KEYS` добавлен `he_ss_demo_ack_v1`; добавлен экспортируемый
  `SS_CLOUD_SYNC_EXCLUDED_KEYS: Record<string,string>` с причинами для 10 общих/служебных ключей
  (`he_strength_sport_migrated_v3`, `he_strength_annual_sync_v1`, `he_annual_training_plan_v1`, `he_workout_log_v2`,
  `he_srpe_sessions`, `he_training_log`, `he_sleep_diary`, `he_profile_v2`, `he_training_profile`, `he_planner_apply`).
  Source-guard-тест в `ss-wave19-replan-cloud.test.ts` сканирует `src/engines/strength-sport/**` и
  `src/ui/screens/strength-sport/**` (без тестов, с вырезанием комментариев), собирает все `'he_*'`-литералы и требует
  вхождения в `SS_CLOUD_SYNC_KEYS` ∪ `SS_CLOUD_SYNC_EXCLUDED_KEYS` (+ санити: непустой скан, нет пересечений/пустых причин).
  Осознанно обновлён `ss-wave14-io-cloud-misc.test.ts` (`REQUIRED_KEYS` += `he_ss_demo_ack_v1`).
- T-1 (остальные 4 файла): `ss-wave17-equipment-semantics.test.ts` — явный список 10 токенов + сверка константы;
  `ss-wave17-review-fixes.test.ts` — ручные суммы (`0/4/2` сета, `0/960/440` кг; «грязные» 999/999999 → 6/1400) вместо
  самосогласованности; `ss-wave17-technique-format.test.ts` — безусловный порядок секций (deadlift без opts: нет
  «Отдых:»/«Темп плана:»; с opts — строгий порядок + неизменность кэша); `ss-wave17-pain-reset-equipment.test.tsx` —
  семантика `hasSpecialtyEquipment(['bodyweight']) === false`, `['kettlebell'] === true` и builder-warning для
  `['bodyweight']`.

### 1.5. Тесты и проверки волны 19

- Итоги прогонов воркеров: W19-A 100/100 + 114/114 + 26/26; W19-B 9/9 + 122/122 + 66/66; W19-C 74/74 + 174/174 + 75/75;
  W19-D 102/102 + 112/112 + 30/30; `npm run verify:apk-design` OK; Prettier clean; `git diff --check` 0.
- Интеграционная проверка после волны 19: `npm run type-check` — **exit 0**, 0 ошибок (лог `wave19-tsc.log`).
- Новых тест-файлов волны 19 — 5 (`ss-wave19-*`); новый чистый модуль `strength-sport-labels.ts`; полный интеграционный
  прогон и финальные числа — в `TA-PLANNER-WAVE21-2026-12.md` (итоговый снапшот всех трёх волн).
