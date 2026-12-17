# Plan Coach — план-осознанный коуч ТА/стронга (2026-12, волна 8)

> Цель: дать пользователю сводку «что проверить в текущем плане» без новых
> числовых порогов, формул и медицинских рекомендаций — только из существующих
> полей `StrengthSportPlan` и проверенных движков/текстов приложения.
> Монтаж в `StrengthSportConstructor.tsx` (шаг «План») выполняет лид.

## 1. Файлы

- `src/engines/strength-sport/strength-sport-plan-coach.engine.ts` — чистый движок
  `buildPlanCoach(plan, opts?)` (без DOM/storage и мутаций входа).
- `src/ui/screens/strength-sport/StrengthPlanCoachCard.tsx` — карточка `data-ss="plan-coach"`
  (`SectionCard` с `collapsible`, `lazyBody`, `defaultOpen`), поиск не требуется.
- `src/engines/strength-sport/__tests__/ta-plan-coach-2026-12.test.ts` — 8 движковых тестов.
- `src/ui/screens/strength-sport/__tests__/ta-plan-coach-ui-2026-12.test.tsx` — 6 UI-тестов.
- `docs/TA-CONTENT-PLAN-COACH-2026-12.md` — этот документ.

## 2. Контракт

```ts
PlanCoachTip { id; severity: 'warn'|'info'; priority; section;
  title; text; source; action?: { kind:'step'; step:'params'|'athlete'|'quality'|'plan'; label } }
PlanCoachReport { tips; counts:{warn,info}; summary; disclaimer; hasLogs }
PlanCoachOptions { logs?: SSessionSetLog[]; checkins?: unknown[]; nowMs?: number }
```

`StrengthPlanCoachCard` props: `{ plan, logs?, checkins?, onOpenStep?, defaultOpen? }`.
Если `logs`/`checkins` не переданы, карточка читает `loadSessionLog()` / `loadCheckins()`
в `try/catch`; при `onOpenStep` у подсказок с действием появляется кнопка ≥44px
(`data-ss="plan-coach-action"`, `data-coach-action="<step>"`).

## 3. Правила (только существующие поля/тексты/пороги)

| id | Триггер (поле плана/опции) | Текст/источник | Действие |
|---|---|---|---|
| `coach_validation_errors` | `plan.validation.errors.length > 0` | ошибки дословно; `finalize.engine.ts:1332-1333` | params |
| `coach_placeholder` | `plan.usedPlaceholderWorkMax?.length > 0` | ключи + placeholder-база 60/80/100/120; `pool.engine.ts:627-645`, `builder.engine.ts:1728-1735` | params «К ПМ» |
| `coach_ratio_<id>` | каждый `plan.ratioWarnings[]` | `r.text` + значение/коридор; `ta-ratios.engine.ts:66-69` | params |
| `coach_autoregulation` | `plan.autoregulation.flags/advice` | `flags + advice + note`; severity high→warn, иначе info; `ta-autoregulation.engine.ts:43-94` | — |
| `coach_meet_rules` | `mockMeetWarnings`/`mockMeet.warnings`/`wlMeetPlan.entryRuleWarning`/`rulesWarnings` | предупреждения дословно; `attempts.engine.ts:296-314`, `builder:1884` | — |
| `coach_dates_order` | `startDate > competitionDate` | «Дата старта позже даты соревнования — тейпер не построится»; `wizard-nav.ts:250-261` | athlete |
| `coach_strongman_no_contest` | `mode==='strongman'` и нет `inputSnapshot.contest.events` | «Контест не задан — будет базовый силовой блок»; `wizard-nav.ts:274-281`, `builder:690-697` | params |
| `coach_peaking_no_date` | goal/фаза `peaking` без `competitionDate` | «тейпер не привязан к дате соревнования»; `builder:1646-1663` | athlete |
| `coach_weekly_volatility` | `weeklyLoadVolatility(weeksData).warning` | warning дословно; `trends.engine.ts:327,347-377` | — |
| `coach_readiness_power_only` / `_not_assessed` | `plan.readiness.stage==='power_only'` / `assessed===false` | `note`/`missing`; `ta-readiness.engine.ts:23-53` | — |
| `coach_masters(_frequency)` | `plan.masters`; превышение `frequencyCap` | `note`/`periodizationNote`; кап из поля; `ta-masters.engine.ts:43-82` | — |
| `coach_female_flags` | `plan.female.flags.length > 0` | `prompts` (до 6) + `note`/политики; `ta-female.engine.ts:147-170` | — |
| `coach_volume_high` / `_low` | `volumeAudit.highWeeks/lowWeeks` | недели + `volume.note`; `ta-volume-audit.engine.ts:160-163,169` | — |
| `coach_inol_week_<w>` / `coach_inol_session_<w>_<d>` | `inolAudit` status high/low, session warnings | `compInol`/`target`/`note`, warnings дословно; `ta-inol.engine.ts:90-102,152-158,170-177` | — |
| `coach_forecast` / `coach_attempt_basis` | `plan.forecast`, `attemptBasis==='projected'` | `forecast.note`, `totalRange`, `noisePct`; `builder:1860-1863` | — |
| `coach_checkin` | последний `checkins[]` → `scoreCheckin().suggestDeload` | score/совет; `planner-pro.engine.ts:102-106` | — |
| `coach_log_empty` / `coach_log_<advisory>` | `sessionLogAnalytics(plan, logs)` | пустой журнал / `advisories[].text` дословно; `session-runner.engine.ts:646-668` | — |

Сортировка: `priority` (меньше = выше), затем `id`; `counts`/`summary` считаются из tips.
`disclaimer`: «Подсказки собраны из полей плана и журнала приложения (не автоправка весов,
не медицинская рекомендация); часть параметров — эвристики/методика, РКИ в соревновательной ТА
по большинству тем отсутствуют.»

## 4. Честные границы

- Новых числовых порогов/формул нет: используются готовые `ratioWarnings`, `volumeAudit`,
  `inolAudit`, `forecast`, `readiness`, `masters`, `female`, `mockMeetWarnings`, `autoregulation`,
  `weeklyLoadVolatility`, `sessionLogAnalytics` и `scoreCheckin`.
- Новых PMID/URL/доз/диагнозов нет; женский скрининг — подсказки, не диагноз; при боли — к специалисту.
- Коуч ничего не меняет в плане и не пересчитывает веса; действия — только переход на шаг.

## 5. Тесты и проверки

- Движок: `null`-план; placeholder/ratio/validation; volume/inol/forecast/attemptBasis;
  даты/контест/пик; readiness/masters/female/mock/autoregulation; `weeklyLoadVolatility` +
  `scoreCheckin`; логи пустые/промахи ≥6 (advisory `backoff_*`); сортировка/counts/summary;
  отсутствие PMID/http и мутаций plan/logs.
- UI: структура/статус/подсказки/источники, действия только с `onOpenStep` (вызов с шагом),
  `defaultOpen=false` + `lazyBody`, `plan=null` → пустое состояние, fallback `loadSessionLog()`
  из localStorage, тап-цели ≥44px/type=button, отсутствие hostile-API/select/checkbox.
