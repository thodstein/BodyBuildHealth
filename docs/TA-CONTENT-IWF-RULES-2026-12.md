# IWF Rules Pro — справочная карточка правил соревнований ТА (волна 7, 2026-12)

> Цель: закрыть паритет с BB-Auto по контент-наполнению — помимо короткого `TaReferencePanel`
> дать планировщику ТА развёрнутый справочник правил IWF с проверяемыми источниками
> `path:line`/§, честными «нет данных» и поиском. Только факты репозитория: выдержки IWF TCRR 2025
> (`docs/TA-PLANNER-AUDIT-2026-11.md` §6.9, проверены 28.11.2026), константы существующих
> движков и `docs/TA-SM-PLANNER-PRO-2026-12.md` §9д. Новых медицинских/федерационных чисел нет.
> Карточка смонтирована в волне 7: `StrengthSportConstructor.tsx`, шаг «План», `ta-rules-pro-host`, `defaultOpen={false}`; CI-шаг дополнен тестом.

## 1. Файлы

| Файл | Назначение |
|---|---|
| `src/engines/strength-sport/strength-sport-ta-rules.engine.ts` | Чистый движок-справочник: `TA_RULES_SECTIONS`, `TA_RULES_ROWS`, `getTaRule`, `searchTaRules`, `taRulesAsText`, `TA_RULES_VERSION_NOTE`, `taRuleEvidenceLabel` / `TA_RULE_EVIDENCE_LABEL`. Без DOM/storage, чужие константы не мутируются. |
| `src/ui/screens/strength-sport/StrengthTaRulesCard.tsx` | Карточка `StrengthTaRulesCard` (`defaultOpen?`, по умолчанию `true`): `SectionCard` «📜 Правила соревнований ТА — PRO», поиск `type="search"` ≥44px/fontSize 16, статус, пустое состояние, группы по секциям, source + evidence-подпись, version note + дисклеймер. |
| `src/engines/strength-sport/__tests__/ta-rules-pro-2026-12.test.ts` | 19 тестов: секции/id/порядок, синхронизация чисел с константами движков, честные границы Robi/BVDG/рекордов, отсутствие PMID/http, поиск, `taRulesAsText`. |
| `src/ui/screens/strength-sport/__tests__/ta-rules-pro-ui-2026-12.test.tsx` | 6 тестов: структура/секции/записи, источник и evidence, version note/дисклеймер, поиск и статус/пустое состояние, APK-контракт (без hostile-API, ≥44px). |
| `docs/TA-CONTENT-IWF-RULES-2026-12.md` | Этот документ. |

## 2. Секции и пункты (8 разделов, 32 пункта)

| # | Секция (`id`) | Пунктов | Что внутри |
|---|---|---|---|
| 1 | `categories` — Весовые категории | 6 | Сеньоры М/Ж с 01.08.2026; устаревший набор 2025–2026; Youth 13–17; LA28 (6 категорий на пол + честно «квалификационные условия — нет данных»); Masters 35+ / 5-летние группы / Q-Masters IMWA |
| 2 | `attempts` — Попытки и заявки | 7 | 3 + 3; шаг 1 кг и запрет снижения; +1 кг после успеха; 20-кг правило; мин. вес штанги M 26 / W 21; ≥1 рывок + ≥1 толчок в тотале; стратегия 92/97/102 — эвристика приложения |
| 3 | `timers` — Таймеры и карточка попытки | 4 | 60 с / 120 с при двух подходах подряд; последний вызов 30 с; 2 изменения в карточке (и потеря в 2-мин ситуации без декларации в 30 с); уменьшение только до старта таймера |
| 4 | `weigh_in` — Взвешивание и весогонка | 2 | Взвешивание за 2 ч, окно 1 ч; режим приложения `same_day_2h`; весогонка — образовательно, не медицинская рекомендация (`WEIGHT_CUT_DISCLAIMER`) |
| 5 | `scoring` — Очки и рейтинги | 4 | Sinclair 2025–2028 (A/b из движка); GAMX (IWF с 22.04.2026, без дублирования таблиц); Q-Points/Q-Masters (описание, формулы в калькуляторах); Robi/BVDG/рекорды — **нет данных** |
| 6 | `equipment` — Оборудование и диски | 3 | Гриф M 20 / W 15 кг; замки 2×2.5 кг; диски 25/20/15/10/5/2.5/1.5/1/0.5 кг; оговорки `platesFor` (без замков для лёгких весов, остаток) |
| 7 | `taper_and_meet` — Тейпер и день старта | 3 | Тейпер/cessation — методика приложения (не правило IWF); разминка 60→45→35→25→18→10→5 мин до выхода (ориентир практики); перерыв 10 минут после рывка |
| 8 | `limits` — Границы справочника | 3 | Недоступность первоисточника (iwf.sport 403); что не включено (форма/жюри/дисквалификации/заявки/рекорды); помост/экипировка/квалификация LA28 — нет данных |

Стабильный порядок: `TA_RULES_SECTIONS` → `TA_RULES_ROWS` (строки сгруппированы по секциям, `sectionTitle` берётся из секции).
`TA_RULES_VERSION_NOTE`: «По выдержкам IWF TCRR 2025 в репозитории (проверены 28.11.2026); первоисточник iwf.sport
в среде недоступен; Robi/BVDG/рекорды — нет данных. Приложение — образовательный справочник, не официальный
документ федерации.»

## 3. API движка и UI-хуки

- `TA_RULES_SECTIONS`: `{ id, title, subtitle }[]` (8 секций).
- `TA_RULES_ROWS`: `TaRuleRow[]` (`id`, `section`, `sectionTitle`, `title`, `body`, `detail?`, `source`, `evidence`).
- `getTaRule(id)` → строка или `undefined`.
- `searchTaRules(query, { limit? })`: case-insensitive, `ё→е`, AND по словам, ищет по `title/body/detail/sectionTitle`; пустой запрос → `[]`; `limit` обрезает выдачу.
- `taRulesAsText()`: текст для копирования/печати (version note, секции, пункты, evidence-подпись, источники).
- `taRuleEvidenceLabel(evidence)`: `official` → «официальное правило (выдержка репо)», `repo` → «факт/методика приложения (репо)», `no_data` → «нет данных».
- UI: корень `data-ss="ta-rules-pro"`; поиск `data-ss="ta-rules-pro-search"` (`type="search"`, `aria-label="Поиск по правилам соревнований ТА"`, `minHeight: 44`, `fontSize: 16`, ширина 100%); статус `data-ss="ta-rules-pro-status"` (`role="status"`, `aria-live="polite"`, «Показано N из 32 пунктов»); пусто `data-ss="ta-rules-pro-empty"` (`role="status"`); группы `data-ta-rules-section="<id>"` и `data-ta-rules-section-heading="<id>"`; запись `data-ta-rule-id="<id>"` + `data-ta-rule-evidence`; источник `data-ta-rule-source`; подпись evidence `data-ta-rule-evidence-label`; примечание `data-ss="ta-rules-pro-note"` (version note + «Образовательный справочник, не официальный документ федерации; регламент конкретных соревнований — у организаторов.»); summary `32 пунктов · 8 разделов`.
- Hostile-API отсутствуют: нет `<select>`, `type="checkbox"`, `window.confirm/open/print`, `a.download`, `navigator.clipboard`/`clipboard.writeText`. Кнопки/инпут — minHeight ≥44px.

## 4. Факт → источник (`path:line` / §)

| Факт / константа | Где в коде/доке |
|---|---|
| Категории с 01.08.2026: М 60/65/70/75/85/95/110/+110; Ж 49/53/57/61/69/77/86/+86; старый набор; Youth 13–17; LA28 6 категорий; Masters 35+ / 5-летние группы / Q-Masters IMWA | `docs/TA-PLANNER-AUDIT-2026-11.md` §6.9 (L193–197, L207–208); `strength-sport-finalize.engine.ts:62-86` (`getIWFCategory`, `getIWFCategoryForAge`); `strength-sport-ta-masters.engine.ts:4-5, 78-80` |
| 3 + 3 попытки; шаг 1 кг; после успеха +1 кг; 20-кг правило; запрет снижения | `docs/TA-PLANNER-AUDIT-2026-11.md` §6.6 (L171), §6.9 (L202–206); `strength-sport-attempts.engine.ts:11-20` (`WL_STRATEGY_PCT`, `IWF_MIN_INCREMENT_KG`, `IWF_ENTRY_TOTAL_MARGIN_KG`), `199-202` (`nextAttemptAfterMake`), `230-271` (`validateAttemptSequence`), `291-301`; `strength-sport-ta-meet-day.engine.ts:384-388` (`meetTotalKg`) |
| Мин. вес штанги M 26 / W 21 кг; ≥1 успешный рывок + ≥1 толчок; 10-мин перерыв после рывка; взвешивание за 2 ч / 1 ч | `docs/TA-PLANNER-AUDIT-2026-11.md` §6.9 (L202–206) |
| Таймеры: 60 с / 120 с (два подхода подряд); последний вызов 30 с; 2 изменения; потеря изменений без декларации в 30 с; уменьшение только до старта таймера; сигналы 30/90 с; строка карточки | `strength-sport-ta-card.engine.ts:22-27` (`IWF_TIME_ALLOWANCE_SEC`, `IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC`, `IWF_FINAL_CALL_SEC`, `IWF_MAX_WEIGHT_CHANGES`, `IWF_CARD_SOURCE`), `57-100` (`buildAttemptCardGuide`), `102-108` (`attemptCardLine`); `docs/TA-PLANNER-AUDIT-2026-11.md` §6.9; тест `ta-card-rules-2026-11.test.ts` |
| Взвешивание за 2 ч (`same_day_2h`) для ТА; дисклеймер весогонки | `strength-sport-weight-cut.engine.ts:12-14` (`WEIGHT_CUT_DISCLAIMER`), `42-53` (`getWeighInTypeForDisciplineSS`); `docs/TA-PLANNER-AUDIT-2026-11.md` §6.9 (L203); `docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md` §4.3, §5.1 (P0-1) |
| Sinclair 2025–2028: M A=0.700767819, b=201.159; W A=0.674107991, b=163.918; при BW > b коэффициент = 1 | `strength-sport-ta-progress.engine.ts:19-28` (`SINCLAIR_CURRENT_CYCLE`, `SINCLAIR_2528_MEN`, `SINCLAIR_2528_WOMEN`); `docs/TA-PLANNER-AUDIT-2026-11.md` §6.9 (L198–201); M. Poretti «Sinclair Coefficients 2025–2028» Rev 1.0 |
| GAMX — официальная система IWF с 22.04.2026 (BCCG, 1000 = медиана, senior total, OWLCMS GAMX2 / NPOSL-3.0); варианты GAMX-A/U17/M; вариант выбирает организатор | `TaReferencePanel.tsx:29-32`; `strength-sport-gamx.engine.ts:1-16, 30-33`; `TaGamxCard.tsx:131-166`; `docs/TA-PLANNER-AUDIT-2026-11.md` §6.9 (L200–201) |
| Q-Points (MSSE 2023, USAW Best Lifter с 2025) и Q-Masters (Q-Points × возрастной коэффициент; IMWA 2025; M 30–95 / F 30–90; <30 не применяется) | `strength-sport-ta-progress.engine.ts:147-230` (`qPoints`, `qMasterFactor`, `qMasters`); `strength-sport-calc.engine.ts:61-74`; `docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md` §9.3 |
| Robi points / BVDG / рекорды и квалификационные нормативы — нет данных | `strength-sport-calc.engine.ts:76-96` (`TA_CALC_AVAILABILITY`: `unavailable`); `TaReferencePanel.tsx:38-44`; `docs/TA-PLANNER-AUDIT-2026-11.md` §6.9 (L210–217) |
| Оборудование: гриф M 20 / W 15 кг; замки 2×2.5 кг; диски 25/20/15/10/5/2.5/1.5/1/0.5 кг; `platesFor` (без замков для веса меньше «гриф + замки», остаток) | `strength-sport-plates.engine.ts:7, 15-18` (`BAR_MALE_KG`, `BAR_FEMALE_KG`, `COLLAR_KG`, `IWF_PLATES_KG`), `45-98` (`platesFor`); `docs/TA-SM-PLANNER-PRO-2026-12.md` §9д (L366–370) |
| Тейпер/cessation: `taperLengthDaysFor` 8 д ♂ / 5 д ♀; `WL_TAPER` W-1 0.60/0.90, W-2 0.70/0.92; рывок/толчок 5 д, фронт/бэк-присед 6 д, `cessationDaysFor('male')` +1 д — методика, не правило IWF | `strength-sport-taper.engine.ts:20-70` (`TAPER_CESSATION_DAYS`), `79-83` (`taperLengthDaysFor`), `106-121` (`WL_TAPER`), `149-153` (`cessationDaysFor`); `docs/TA-PLANNER-AUDIT-2026-11.md` §6.5 (L161–167) |
| Разминка 60→45→35→25→18→10→5 мин до выхода, 90–95% opener, окно ≈1 мин/атлет (оценка) | `strength-sport-ta-meet-day.engine.ts:50-58` (`STEPS`), `75-92` (`buildMeetDayPlan`); Catalyst Athletics, USAW, Takano, OlyLiftPlan 2026 |
| Версия/границы: выдержки TCRR 2025 в репо (28.11.2026); iwf.sport 403; Robi/BVDG/рекорды — нет данных | `docs/TA-PLANNER-AUDIT-2026-11.md` §6.9 (L188–217); `docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md` §1 (L69–70) |

### Импортированные константы/функции (без дублирования чисел)

- `strength-sport-attempts.engine.ts`: `IWF_MIN_INCREMENT_KG`, `IWF_ENTRY_TOTAL_MARGIN_KG`, `WL_STRATEGY_PCT_LABEL`, `nextAttemptAfterMake`.
- `strength-sport-ta-card.engine.ts`: `IWF_TIME_ALLOWANCE_SEC`, `IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC`, `IWF_FINAL_CALL_SEC`, `IWF_MAX_WEIGHT_CHANGES`, `IWF_CARD_SOURCE`, `attemptCardLine`, `buildAttemptCardGuide`.
- `strength-sport-plates.engine.ts`: `BAR_MALE_KG`, `BAR_FEMALE_KG`, `COLLAR_KG`, `IWF_PLATES_KG`.
- `strength-sport-ta-progress.engine.ts`: `SINCLAIR_CURRENT_CYCLE`, `SINCLAIR_2528_MEN`, `SINCLAIR_2528_WOMEN`.
- `strength-sport-taper.engine.ts`: `TAPER_CESSATION_DAYS`, `WL_TAPER`, `taperLengthDaysFor`.
- `strength-sport-weight-cut.engine.ts`: `WEIGHT_CUT_DISCLAIMER`, `getWeighInTypeForDisciplineSS`.
- `strength-sport-ta-meet-day.engine.ts`: `buildMeetDayPlan` (таймлайн разминки в строке).

## 5. Честные границы (что не включено и почему)

- **Robi points, BVDG, официальные рекорды и квалификационные нормативы федераций** — только строка «нет данных»
  (официальная формула/таблицы не подтверждены в репозитории; `TA_CALC_AVAILABILITY` помечает `unavailable`;
  `calcRobi` — `@deprecated`-оценка, не используется; коэффициенты не приводятся; тело строки без цифр).
- **Квалификационные условия LA28, помост, экипировка (форма/обувь/бинты/пояс), сертификация оборудования** —
  «нет данных в проверенных материалах репозитория»; по LA28 включён только состав 6 категорий на пол из §6.9.
- **Форма заявки и документы, жюри/судейство, дисквалификации, порядок подачи заявок** — не реализовано/не
  подтверждено в репозитории, честно вынесено в секцию `limits` («нет данных»).
- **Первоисточник iwf.sport** отдаёт 403 автоматическим запросам (см. `docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md` §1);
  использованы выдержки TCRR 2025 и зеркала, зафиксированные в репозитории 28.11.2026. Приложение — образовательный
  справочник, не официальный документ федерации; регламент конкретных соревнований — у организаторов.
- В движке и строках нет `PMID` и `http(s)`-ссылок; источники — только `path:line`, §§ TCRR, названия документов/IWF-бюллетеней.
- Известное расхождение репозитория (не дублируется в карточке как отдельное правило): в `buildTaperRationale` есть
  общая фраза «Cessation ТА … за 4 дня», тогда как таблица `TAPER_CESSATION_DAYS` даёт 5 д (рывок/толчок) и 6 д
  (приседы) + 1 д для мужчин; строка `taper_cessation` показывает значения таблицы и помечена как методика.

## 6. Проверки

| Команда | Результат |
|---|---|
| `npx vitest run src/engines/strength-sport/__tests__/ta-rules-pro-2026-12.test.ts src/ui/screens/strength-sport/__tests__/ta-rules-pro-ui-2026-12.test.tsx --pool=forks --poolOptions.forks.maxForks=1 --poolOptions.forks.minForks=1` | 2 файла / **25 тестов** (engine 19, UI 6) — все pass |
| `npx vitest run` смежных (`ta-glossary-card-ui-2026-12`, `ta-p1b-ui-2026-12`, `ta-attempts-auto-ui-2026-11`, `ss-apk-controls`, `ss-wiring`, `ta-card-rules-2026-11`) с теми же флагами | 6 файлов / **46 тестов** — все pass |
| `node scripts/check-apk-markers.mjs` | `OK: all APK design markers in place.` |
| `npx prettier --check` по 4 новым `.ts/.tsx` (+ этот док) | pass |
| Scoped `tsc --ignoreConfig --noEmit … src/vite-env.d.ts src/engines/strength-sport/strength-sport-ta-rules.engine.ts src/ui/screens/strength-sport/StrengthTaRulesCard.tsx` | exit 0 (полный `tsc --noEmit` не запускался — по ограничению RAM; scoped не включает тесты) |

## 7. Что осталось / риски

- `StrengthTaRulesCard` смонтирована в шаге «План» `StrengthSportConstructor.tsx` (`ta-rules-pro-host`, `defaultOpen={false}`).
- `taRulesAsText` готов для копирования/печати, но кнопка не добавлялась (чтобы не вводить clipboard/download в UI вне задания).
- При обновлении TCRR/категорий/коэффициентов нужно править источники в движке и тест синхронизации; намеренно нет
  дублирования Sinclair/дисков/таймеров — они импортируются из существующих движков.
- Robi/BVDG/рекорды/квалификация LA28/экипировка остаются «нет данных» до появления проверяемого официального источника.
