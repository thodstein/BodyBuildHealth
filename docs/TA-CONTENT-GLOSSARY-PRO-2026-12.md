# Контент-слой ТА/стронга: глоссарий PRO (2026-12-17, Волна 7)

> Цель: расширить образовательный словарь ТА/стронга (паритет с BB-Auto по контенту) —
> правила IWF, форматы/ивенты стронгмена, группы атлетов и уровни доказательности —
> **новыми категориями** поверх существующего глоссария (37 терминов + 8 FAQ в
> `StrengthGlossaryCard.tsx`, не редактировался). Все факты — из существующих движков и
> документов репозитория; внешние PMID/URL/DOI не добавлялись, медицинских рекомендаций
> и дозировок нет.

## 1. Что добавлено

| Файл | Роль |
|---|---|
| `src/engines/strength-sport/strength-sport-glossary-pro.ts` | Чистые данные/поиск: 4 новые категории, 53 термина, 10 FAQ, `searchGlossaryPro(query)` |
| `src/ui/screens/strength-sport/StrengthGlossaryProCard.tsx` | Карточка `StrengthGlossaryProCard` (`data-ss="glossary-pro"`), поиск/статус/пустое состояние, дисклеймер |
| `src/engines/strength-sport/__tests__/ta-glossary-pro-2026-12.test.ts` | 13 тестов: структура, отсутствие коллизий id, ключевые факты, «нет данных», честность текста, поиск |
| `src/ui/screens/strength-sport/__tests__/ta-glossary-pro-ui-2026-12.test.tsx` | 7 тестов: рендер, категории/записи, поиск, пустое состояние, дисклеймер, APK-контракт |
| `docs/TA-CONTENT-GLOSSARY-PRO-2026-12.md` | Этот отчёт |

### Категории и объём

| id категории | label | Термины | FAQ | Примеры id |
|---|---|---:|---:|---|
| `rules` | Правила IWF | 15 | 3 | `rules_20kg`, `rules_card_timers`, `rules_sinclair`, `rules_gamx`, `rules_la28` |
| `sm_events` | Стронг: ивенты и форматы | 16 | 2 | `sm_format_medley`, `sm_format_loading_race`, `sm_events_carries`, `sm_rules_unified` |
| `athletes` | Группы атлетов | 8 | 2 | `athletes_female_screening`, `athletes_masters`, `athletes_youth`, `athletes_weight_cut` |
| `evidence` | Доказательность | 14 | 3 | `ev_high`…`ev_heuristic`, `ev_vbt`, `ev_acwr`, `ev_fed_unavailable`, `ev_no_data` |
| **Итого** | | **53** | **10** | |

Экспорты движка: `GLOSSARY_PRO_CATEGORIES`, `GLOSSARY_PRO_TERMS`, `GLOSSARY_PRO_FAQ`,
`GLOSSARY_PRO_COUNTS`, `searchGlossaryPro(query)` (регистр не важен, `ё→е`, пустой запрос —
всё; ищет по `term`/`question`, `definition`, `note`, `categoryLabel`). Типы:
`GlossaryProTerm`, `GlossaryProFaq`, `GlossaryProCategory`, `GlossaryProSearchResult`.
Новые id с префиксами `rules_` / `sm_` / `athletes_` / `ev_` / `faq_`; пересечений с id
старого глоссария нет (проверено тестом).

### UI-контракт `StrengthGlossaryProCard`

- `export const StrengthGlossaryProCard: React.FC<{ defaultOpen?: boolean }>` (по умолчанию
  `defaultOpen = true`); корень `data-ss="glossary-pro"`; `SectionCard` (icon `📖`, title
  «Глоссарий PRO: правила, стронг, атлеты, доказательность», subtitle «IWF · форматы/ивенты
  стронга · женщины/Masters/youth · уровни доказательности», `collapsible`, summary
  `53 терминов · 10 вопросов FAQ`).
- Поиск: `input[type=search][data-ss="glossary-pro-search"]`, `aria-label="Поиск по глоссарию PRO"`,
  `minHeight: 44`, `fontSize: 16`, ширина 100% (`INPUT` из `StrengthUI`).
- Статус: `data-ss="glossary-pro-status" role="status" aria-live="polite"` —
  «Показано N из 53 терминов и K из 10 вопросов FAQ».
- Пусто: `data-ss="glossary-pro-empty" role="status"` — «Ничего не найдено — попробуйте другое
  слово или откройте FAQ.».
- Группы: `data-glossary-pro-category="<id>"` + заголовок `data-glossary-pro-category-heading`.
- Записи: термины `data-glossary-pro-term="<id>"`, FAQ `data-glossary-pro-faq="<id>"`,
  у обеих `data-glossary-pro-kind="term|faq"` и `data-glossary-pro-entry-category="<category>"`;
  выводятся `term`/`question`, `definition`, `note` (если есть), `source` (с префиксом «Источник:»).
- Дисклеймер `data-ss="glossary-pro-disclaimer"`: «Образовательный словарь приложения, не
  официальный документ федерации и не медицинская рекомендация; регламент конкретных
  соревнований задаёт организатор; при боли/травме — к специалисту.».
- Только kit-инпут и обычная кнопка-шапка `SectionCard` (≥44px); нет `<select>`, checkbox,
  `window.confirm/open/print`, `a.download`, `clipboard.writeText`.

Карточка смонтирована в волне 7: `StrengthSportConstructor.tsx`, шаг «Качество», `glossary-pro-host`,
`defaultOpen={false}`; CI-шаг дополнен тестом.

## 2. Тема → источник в репозитории

| Тема в глоссарии | Термины/FAQ (примеры id) | Источник (`path:line` / §) |
|---|---|---|
| 20-кг правило, 3+3, opener/2-я/3-я, шаг 1 кг и +1 кг, 10-мин перерыв, зачёт тотала, минимум штанги M26/W21 | `rules_20kg`, `rules_attempts_opener`, `rules_min_increment`, `rules_total_break`, `rules_min_bar`, `faq_opener_20kg` | `src/engines/strength-sport/strength-sport-attempts.engine.ts:11-32, 189-202, 230-271, 291-301`; `docs/TA-PLANNER-AUDIT-2026-11.md §6.6, §6.9` |
| Карточка и таймеры (1/2 мин, final call 30 с, 2 изменения, 30-с декларация) | `rules_card_timers`, `rules_weight_changes`, `faq_weight_changes_timers` | `src/engines/strength-sport/strength-sport-ta-card.engine.ts:22-27, 57-100`; `docs/TA-PLANNER-AUDIT-2026-11.md §6.9` |
| Взвешивание за 2 ч, длится 1 ч; весогонка — образовательно/предупреждения | `rules_weigh_in`, `athletes_weight_cut`, `faq_weight_cut_2h` | `src/engines/strength-sport/strength-sport-weight-cut.engine.ts:12-14, 32-55, 174-183, 185-199`; `docs/TA-PLANNER-AUDIT-2026-11.md §6.9`; `docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1-4.2` |
| Гриф 20/15, замки 2×2.5, диски, остаток/минимум грифа | `rules_bar_plates` | `src/engines/strength-sport/strength-sport-plates.engine.ts:1-18, 45-104`; `docs/TA-SM-PLANNER-PRO-2026-12.md §9д` |
| Категории с 01.08.2026, LA28 (6 категорий на пол), youth 13–17 | `rules_categories_2026`, `rules_la28`, `athletes_youth` | `src/engines/strength-sport/strength-sport-finalize.engine.ts:62-87`; `src/engines/strength-sport/strength-sport-attempts.engine.ts:127-180`; `docs/TA-PLANNER-AUDIT-2026-11.md §6.9` |
| Sinclair 2025–2028, Q-Points, Q-Masters, Q-youth (нет коэффициентов) | `rules_sinclair`, `rules_q_points`, `rules_q_masters` | `src/engines/strength-sport/strength-sport-ta-progress.engine.ts:19-62, 147-238`; `src/engines/strength-sport/strength-sport-finalize.engine.ts:18-48`; `src/engines/strength-sport/strength-sport-calc.engine.ts:46-96` |
| GAMX (IWF с 22.04.2026), GAMX-A/U/M | `rules_gamx`, `faq_sinclair_gamx_q` | `src/engines/strength-sport/strength-sport-gamx.engine.ts:2-33, 189-256`; `src/ui/screens/strength-sport/TaReferencePanel.tsx:24-48` |
| Форматы стронга (9), классы/ивенты EVENT_META (7/38), пресеты (8), валидация ladder ≥3 весов | `sm_event_classes`, `sm_format_*`, `sm_events_*`, `sm_contest_presets`, `sm_format_medley` | `src/engines/strength-sport/strength-sport-contest.types.ts:6-39, 41-138`; `src/engines/strength-sport/strength-sport-event-types.ts:7-59`; `docs/TA-SM-PLANNER-PRO-2026-12.md §9д` |
| Вес машины/снаряда (VEHICLE_WEIGHT_EVENTS), «нет данных» симулятора | `sm_events_pull_push`, `sm_rules_unified`, `faq_sm_unified_rules` | `src/engines/strength-sport/strength-sport-event-types.ts:67-78`; `src/engines/strength-sport/strength-sport-contest-simulator.engine.ts:24, 61, 220`; `docs/TA-SM-PLANNER-PRO-2026-12.md §9в` |
| Безопасность стронга: осевая нагрузка/спина, дистальный бицепс, mixed-grip, 3 паттерна хвата | `sm_safety_axial`, `sm_safety_biceps_grip` | `src/engines/strength-sport/strength-sport-sm-safety.engine.ts:25-96`; `src/engines/strength-sport/strength-sport-sm-biomechanics.engine.ts:178-190, 192-233, 234-261, 305-344` |
| Женщины: скрининг, ферритин <40 µg/L, RED-S, фазы/симптомы, ПФМТ | `athletes_female_screening`, `athletes_female_iron_reds`, `athletes_female_cycle`, `athletes_pelvic_floor` | `src/engines/strength-sport/strength-sport-ta-female.engine.ts:1-60, 98-174`; `docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1-4.2`; `docs/TA-PLANNER-AUDIT-2026-11.md §6.7` |
| Masters 35+: 5-летние группы, практика/часы, тейпер, две точки результата (40/60), без экстраполяции >60 | `athletes_masters`, `athletes_masters_result`, `faq_youth_masters` | `src/engines/strength-sport/strength-sport-ta-masters.engine.ts:1-82`; `docs/TA-PLANNER-AUDIT-2026-11.md §6.7, §6.9`; `docs/TA-SM-PLANNER-PRO-2026-12.md §9б` |
| 6 уровней `EVIDENCE_LEVEL_RU`; VBT 20%, ACWR, HRV, e1RM; РКИ в ТА — пробел; источник из репозитория | `ev_high`…`ev_heuristic`, `ev_vbt`, `ev_acwr`, `ev_hrv`, `ev_e1rm`, `ev_rct_gap`, `ev_source_ref`, `faq_heuristic_expert` | `src/engines/strength-sport/strength-sport-evidence.ts:1-6, 13-20, 28-93`; `docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.1-4.2`; `docs/TA-PLANNER-AUDIT-2026-11.md §6.8` |
| Robi/BVDG/рекорды и нормативы — «нет данных»; доступные калькуляторы | `ev_fed_unavailable`, `ev_no_data`, `faq_robi_bvdg_records`, `faq_no_medical_advice` | `src/engines/strength-sport/strength-sport-calc.engine.ts:12-16, 46-96`; `src/engines/strength-sport/strength-sport-finalize.engine.ts:36-61`; `src/ui/screens/strength-sport/TaReferencePanel.tsx:38-44`; `docs/TA-PLANNER-TOP-GAP-ANALYSIS-2026-12.md §4.2` |

## 3. Честные границы

- **Единый регламент стронга** — «нет данных»: в репозитории нет официального свода; формат,
  ивенты, вес, дистанция, time cap и зачёт задаются организатором; 9 форматов / 38 ивентов /
  8 пресетов описаны как таксономия и примеры приложения.
- **Robi points** — официальная формула не опубликована/не подтверждена в репозитории;
  упрощённая `calcRobi` помечена `@deprecated` и не используется. **BVDG** — официальных
  открытых таблиц/формулы нет. **Мировые рекорды и квалификационные нормативы** — нет
  проверяемого справочника с датой. Везде явно «нет данных», цифры не выдумывались.
- **LA28** — в репозитории есть только состав категорий (6 на пол, бюллетень IWF 03.11.2025);
  квоты и условия отбора — «нет данных».
- **Q-youth** — публичных коэффициентов в приложении нет: используется база Q-Points с
  оговоркой о сравнении внутри возраста.
- **Masters** — таблиц `%1RM`/сетов/тейпера по возрастным группам в источниках нет; есть
  практические диапазоны (сессии/часы, тейпер 5–9 дней, −40–45%) и две точки возрастного
  ориентира (40 и 60 лет); после 60 лет не экстраполируется.
- **Медицина** — только образовательные формулировки и скрининг-ориентиры («не диагноз»,
  «лечебные решения — только врач»): без лечения, дозировок и назначений; весогонка/ферритин/
  RED-S/тазовое дно сопровождаются направлением к врачу/специалисту. Доз воды/соли/углеводов
  глоссарий не содержит.
- **Источники** — только существующие файлы/разделы репозитория; PMID, URL и DOI в тексты
  глоссария не добавлялись (тест-гард). Старый глоссарий (37 терминов + 8 FAQ) и его id не
  изменялись и не дублируются.

## 4. Проверки

| Команда | Результат |
|---|---|
| `npx vitest run` 6 файлов (`ta-glossary-pro-2026-12`, `ta-glossary-pro-ui-2026-12`, `ta-glossary-card-ui-2026-12`, `ta-technique-search-ui-2026-12`, `ss-apk-controls.test.ts`, `ss-wiring.test.ts`) с `--pool=forks --poolOptions.forks.maxForks=1 --poolOptions.forks.minForks=1` | 6 файлов, 50 тестов — pass |
| `node scripts/check-apk-markers.mjs` | OK: all APK design markers in place |
| `npx prettier --check` по новым `.ts/.tsx` (и этому `.md`) | All matched files use Prettier code style |
| Scoped `tsc --noEmit` (temp-tsconfig: только `strength-sport-glossary-pro.ts`, `StrengthGlossaryProCard.tsx`, `src/vite-env.d.ts`) | exit 0, без ошибок |
| Полный `npm run type-check` | не запускался по инструкции (RAM); scoped tsc зелёный |
